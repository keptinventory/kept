import {
  gearAbove,
  parseRack,
  RACK_LIMITS,
  RACK_MOUNTS,
  RACK_NUMBERINGS,
  type RackLayout,
  rackOfShape,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { undoRefused } from '../audit/undo.js';
import { AppError, conflict, invalid } from '../http/errors.js';
import { gearRows } from './rack-view.js';

// A rack after it was made (#484). PATCH /api/v1/places/:id takes `rack`:
//
// - on a rack, it changes its units, numbering, width or mount. Gear keeps its stored position
//   (counted from the bottom), so a new numbering never moves it; fewer units are refused while
//   gear would end above the new top (409 `rack.reason = 'gear_above'`, the highest piece in
//   `rack.by`; the sentence names it by id only, so a name, which people wrote, never reaches an
//   AI client's error hint).
// - on a place with no layout (one drawn on the map as a rack shape, or any place that isn't
//   furniture with compartments or a compartment), it sets the place up as a rack: units and
//   mount from the shape it is drawn as unless given (400 when there is neither), 19-inch,
//   numbered from the bottom. The things already in it become its gear, not placed yet; a
//   position kept from an earlier time it was a rack still counts, so it is checked as fewer
//   units are (gear_above).
// - furniture with compartments is never a rack (409).
//
// The layout is part of `place.update`'s image (places/service.ts), so its Undo puts it back,
// refused (`undo_refused`, reason `rack_gear`) when gear has gone above the top it goes back to,
// or, undoing a set-up, when gear has been placed in it since (rackUndoProblem).

export const RackBody = z.strictObject({
  units: z.number().int().min(1).max(RACK_LIMITS.units).optional(),
  numbering: z.enum(RACK_NUMBERINGS).optional(),
  width: z.union([z.literal(19), z.literal(10)]).optional(),
  mount: z.enum(RACK_MOUNTS).optional(),
});
export type RackBody = z.infer<typeof RackBody>;

/** The rack the map draws a place as (#171's fixed rack shapes), or null. */
export async function drawnRackOf(
  client: pg.ClientBase,
  placeId: string,
): Promise<{ units: number; mount: 'floor' | 'wall' } | null> {
  const { rows } = await client.query<{ model: string | null }>(
    `SELECT n.model FROM public.map_nodes n
      WHERE n.place_id = $1 AND n.model IS NOT NULL ORDER BY n.id LIMIT 1`,
    [placeId],
  );
  const shape = rackOfShape(rows[0]?.model);
  return shape ? { units: shape.units, mount: shape.mount } : null;
}

/** What a place view says about setting it up (#484): the rack its map shape stands for, while
 * it has no layout and isn't a compartment; else null. */
export async function drawnAsRack(
  client: pg.ClientBase,
  placeId: string,
): Promise<{ units: number; mount: 'floor' | 'wall' } | null> {
  const { rows } = await client.query<{ bare: boolean }>(
    'SELECT layout IS NULL AND cell IS NULL AS bare FROM public.places WHERE id = $1',
    [placeId],
  );
  return rows[0]?.bare ? drawnRackOf(client, placeId) : null;
}

/** The gear of `rackId` that would end above a top of `units`, highest first, or null. */
async function highestAbove(client: pg.ClientBase, rackId: string, units: number) {
  const gear = await gearRows(client, rackId);
  const [first] = gearAbove(units, gear);
  return first ? (gear.find((g) => g.id === first) ?? null) : null;
}

/** 409 `gear_above`: the highest piece that would end past a top of `units`. */
async function refuseAbove(client: pg.ClientBase, rackId: string, units: number): Promise<void> {
  const above = await highestAbove(client, rackId, units);
  if (!above) return;
  throw new AppError(
    'conflict',
    409,
    `Gear (id ${above.id}) is above U${units}: move it lower first.`,
    { rack: { reason: 'gear_above', top: units, by: { id: above.id, name: above.name } } },
  );
}

/**
 * The layout a place takes for PATCH's `rack`, checked: a rack's change, or a place set up as
 * one. Run under the location's tree lock (updatePlace takes it).
 */
export async function rackLayoutFor(
  client: pg.ClientBase,
  place: { id: string; layout: unknown; isUnplaced: boolean },
  body: RackBody,
): Promise<RackLayout & { templateId?: string }> {
  const now = parseRack(place.layout);
  if (!now) {
    if (place.layout !== null && place.layout !== undefined) {
      throw conflict('Furniture with compartments can’t be a rack.');
    }
    const { rows } = await client.query<{ cell: unknown }>(
      'SELECT cell FROM public.places WHERE id = $1',
      [place.id],
    );
    if (place.isUnplaced || rows[0]?.cell) {
      throw conflict('A compartment or the Unplaced area can’t be a rack.');
    }
    const shape = await drawnRackOf(client, place.id);
    const units = body.units ?? shape?.units;
    if (units === undefined) throw invalid('Check body.rack.units: how many units high it is.');
    await refuseAbove(client, place.id, units);
    return {
      kind: 'rack',
      units,
      width: body.width ?? 19,
      numbering: body.numbering ?? 'bottom',
      mount: body.mount ?? shape?.mount ?? 'floor',
    };
  }
  const next: RackLayout = {
    kind: 'rack',
    units: body.units ?? now.units,
    width: body.width ?? now.width,
    numbering: body.numbering ?? now.numbering,
    mount: body.mount ?? now.mount,
  };
  if (next.units < now.units) await refuseAbove(client, place.id, next.units);
  // Made from one of the account's templates, it keeps naming it (its picture, #432).
  const templateId = (place.layout as { templateId?: unknown }).templateId;
  return typeof templateId === 'string' ? { ...next, templateId } : next;
}

/**
 * Why a place's layout can't go back to `was` (an Undo), as the refusal to throw, or null: a rack
 * going back to fewer units than its gear needs, or a set-up undone after gear was placed in it.
 */
export async function rackUndoProblem(
  client: pg.ClientBase,
  placeId: string,
  was: unknown,
): Promise<AppError | null> {
  const rack = parseRack(was);
  if (rack) {
    const above = await highestAbove(client, placeId, rack.units);
    return above
      ? undoRefused('rack_gear', `Can't undo: gear (id ${above.id}) is above U${rack.units} now.`, {
          top: rack.units,
        })
      : null;
  }
  const placed = (await gearRows(client, placeId)).find((g) => g.at !== null);
  return placed
    ? undoRefused('rack_gear', `Can't undo: gear (id ${placed.id}) has been placed in it since.`)
    : null;
}
