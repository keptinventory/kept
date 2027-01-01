import { type Preset, ROLES, type Role } from '@kept/shared';
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/scope.js';
import { gateOf } from '../serialize/gates.js';
import { type AppError, forbidden, notFound } from './errors.js';
import { moduleSetOf } from './modules.js';

// Who a stored answer may be repeated to (conventions.ts, withIdempotency()).
//
// A repeat with the same Idempotency-Key is answered from the store, so the route's own checks
// don't run again. The store therefore keeps, next to each answer, what the person could see when
// it was written: their locations, and in each their role and whether they see money. A repeat is
// answered only while they can still see at least that much. It covers every route the same way,
// without each one saying what its answer is about; the price is that losing one location also
// ends the repeats about another, which a client meets as any refusal and settles by reloading.

export type Access = {
  /** An instance admin. */
  admin: boolean;
  /** By location id. A token's are only the token's own (kept.visible_location_ids()). */
  locations: Record<string, { role: Role; money: boolean }>;
};

type LocationRow = {
  id: string;
  role: Role;
  preset: Preset;
  money_visible_to_viewers: boolean;
  modules: Record<string, boolean> | null;
};

/** What the caller can see now, read under their own policies in `tx`. */
export async function accessOf(tx: Tx): Promise<Access> {
  const { rows } = await tx.execute<{ admin: boolean; locations: LocationRow[] }>(sql`
    SELECT kept.is_instance_admin() AS admin,
           coalesce((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', l.id, 'role', m.role, 'preset', l.preset,
                      'money_visible_to_viewers', l.money_visible_to_viewers,
                      'modules', (SELECT jsonb_object_agg(lm.module, lm.enabled)
                                    FROM public.location_modules lm WHERE lm.location_id = l.id)))
               FROM public.memberships m
               JOIN public.locations l ON l.id = m.location_id
              WHERE m.user_id = kept.current_user_id()
                AND m.location_id IN (SELECT kept.visible_location_ids())
           ), '[]'::jsonb) AS locations`);
  const row = rows[0];
  const locations: Access['locations'] = {};
  for (const l of row?.locations ?? []) {
    const gate = gateOf({
      locationId: l.id,
      role: l.role,
      modules: moduleSetOf(l.preset, Object.entries(l.modules ?? {}), false),
      moneyVisibleToViewers: l.money_visible_to_viewers,
    });
    locations[l.id] = { role: l.role, money: gate.showMoney };
  }
  return { admin: row?.admin === true, locations };
}

const CHANGED =
  'Your access changed since this request was first answered. Reload, then try again.';

/** ROLES runs from the most to the least. */
const atLeast = (now: Role, then: Role) => ROLES.indexOf(now) <= ROLES.indexOf(then);

/**
 * Why an answer stored under `then` can't be repeated to someone who now has `now`, or null when
 * it can: 404 when a location is gone for them, as for anything they can't see, and 403 when they
 * are still in it with less. An answer with no record of its access is never repeated.
 */
export function replayRefusal(then: Access | undefined, now: Access): AppError | null {
  if (!then) return notFound(CHANGED);
  const was = Object.entries(then.locations);
  if (was.some(([id]) => !now.locations[id])) return notFound(CHANGED);
  const less = was.some(([id, before]) => {
    const after = now.locations[id];
    return !after || !atLeast(after.role, before.role) || (before.money && !after.money);
  });
  return less || (then.admin && !now.admin) ? forbidden(CHANGED) : null;
}
