import { pageSize, type ThingRef, type ToolOutput } from '@kept/mcp';
import { addDays } from '@kept/shared';
import type pg from 'pg';
import { LISTED_SOURCES, listAgenda } from '../../agenda/query.js';
import { undoableEventIds } from '../../audit/audited.js';
import { decodeCursor } from '../../http/conventions.js';
import { invalid, notFound } from '../../http/errors.js';
import { lend, returnHandover } from '../../lending/handovers.js';
import { returnLoan } from '../../lending/return.js';
import { borrow } from '../../lending/service.js';
import { unplacedOf } from '../../places/view.js';
import {
  createSchedule,
  type SubjectInput,
  snoozeSchedule,
  todayIn,
  type UpdateScheduleInput,
  updateSchedule,
} from '../../schedules/service.js';
import { completeSchedule } from '../../schedules/services.js';
import type { Schedule } from '../../schedules/view.js';
import { viewOf } from '../../things/view.js';
import { createClaim, updateClaim } from '../../warranties/claims.js';
import { createWarranty, defaultsFor } from '../../warranties/service.js';
import { decodeToolCursor, encodeToolCursor, thingRefOf } from '../output.js';
import { locationOfRef, memberOf, personOf, placeIn, targetIn, thingIn } from '../resolve.js';
import type { Handler, Op } from '../types.js';

// Step 4's tools (D124): lending, schedules, warranties and claims, and `upcoming` over the
// agenda. Each calls the operation step 4's route calls; the module gate is runTool's (and the
// operation's own, where it has one).

const locationOf = (op: Op) => {
  if (!op.location) throw new Error('this tool always runs in one location');
  return op.location;
};

async function thingRef(op: Op, id: string): Promise<ThingRef> {
  const v = await viewOf(op.tx, op.client, op.scope, null, id);
  return thingRefOf(v, locationOf(op).name);
}

/** The newest audit event this call wrote about an entity, and its undo window. */
export async function eventOf(op: Op, entityType: string, entityId: string) {
  const undoable = undoableEventIds(op.tx);
  const { rows } = await op.client.query<{ id: string; undoable_until: Date | null }>(
    `SELECT id, undoable_until FROM public.audit_events
      WHERE request_id = $1 AND entity_type = $2 AND entity_id = $3
      ORDER BY (id = ANY ($4::uuid[])) DESC, id DESC LIMIT 1`,
    [op.requestId, entityType, entityId, undoable],
  );
  const r = rows[0];
  if (!r) throw new Error(`no audit event for ${entityType} ${entityId}`);
  return { audit_event_id: r.id, undo_until: r.undoable_until?.toISOString() ?? null };
}

const scheduleLocation = async (client: pg.ClientBase, id: string) => {
  const { rows } = await client.query<{ location_id: string }>(
    'SELECT location_id FROM public.schedules WHERE id = $1',
    [id.toLowerCase()],
  );
  return rows[0]?.location_id ?? null;
};

async function scheduleIn(op: Op, id: string) {
  const { rows } = await op.client.query<{ location_id: string; row_version: number }>(
    'SELECT location_id, row_version FROM public.schedules WHERE id = $1',
    [id.toLowerCase()],
  );
  const r = rows[0];
  if (!r || r.location_id !== locationOf(op).id) throw notFound();
  return { id: id.toLowerCase(), version: op.ifMatch ?? r.row_version };
}

// ---------------------------------------------------------------------------------------------
// upcoming: the agenda (agenda/query.ts), as Home's attention panel reads it.
// ---------------------------------------------------------------------------------------------

type Kind = 'due' | 'overdue' | 'expiring' | 'low_stock' | 'loans';

export const upcoming: Handler<'upcoming'> = {
  action: 'content.view',
  global: true,
  run: async (op, input) => {
    const size = pageSize(input.limit);
    const within = input.within_days ?? 30;
    const anchor = op.location ?? op.locations[0];
    if (!anchor) return { data: { items: [] } };
    const to = addDays(await todayIn(op.client, anchor.id), within);
    const wanted = new Set<Kind>(
      input.kinds ?? ['due', 'overdue', 'expiring', 'loans', 'low_stock'],
    );
    const ids = new Set(op.locations.map((l) => l.id));
    const at = decodeToolCursor(input.cursor);
    const res = await listAgenda(
      op.client,
      {
        to,
        // Low stock is a source the agenda lists only when asked for (0104).
        sourceType: wanted.has('low_stock') ? [...LISTED_SOURCES, 'stock'] : [...LISTED_SOURCES],
        ...(op.location ? { locationId: op.location.id } : {}),
      },
      { limit: size, after: at.c ? decodeCursor(at.c) : null },
    );
    const items = res.items
      .filter((i) => ids.has(i.locationId))
      .map((i) => {
        // An expired document is past its date: overdue, in the contract's words.
        const kind: Kind =
          i.sourceType === 'stock'
            ? 'low_stock'
            : i.sourceType === 'loan'
              ? 'loans'
              : i.state === 'upcoming'
                ? 'due'
                : i.state === 'expired'
                  ? 'overdue'
                  : i.state;
        return { i, kind };
      })
      .filter(({ kind }) => wanted.has(kind))
      .slice(at.o)
      .map(({ i, kind }) => ({
        kind,
        source_type: i.sourceType,
        source_id: i.sourceId,
        due_on: i.dueOn,
        ...(i.subject.type === 'thing'
          ? {
              thing: {
                id: i.subject.id,
                short_code: i.subject.shortCode ?? null,
                location_id: i.locationId,
                // SubjectRef's path is "Home › Kitchen › Drawer"; its steps, then the thing.
                untrusted: {
                  name: i.subject.name,
                  path: i.subject.path ? i.subject.path.split(' › ') : [],
                },
              },
            }
          : {}),
        untrusted: { title: i.title },
      }));
    return {
      data: { items },
      nextCursor: res.next_cursor ? encodeToolCursor({ c: res.next_cursor, o: 0 }) : null,
      cursorAt: (kept) => encodeToolCursor({ c: at.c, o: at.o + kept }),
    };
  },
};

// ---------------------------------------------------------------------------------------------
// Lending (lending/service.ts, lending/return.ts)
// ---------------------------------------------------------------------------------------------

export const lendThing: Handler<'lend_thing'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    // A kit: its parts kept elsewhere go too, when asked.
    const parts = input.with_parts_elsewhere
      ? (
          await op.client.query<{ thing_id: string }>(
            'SELECT thing_id FROM public.kit_parts WHERE kit_id = $1',
            [id],
          )
        ).rows.map((r) => r.thing_id)
      : [];
    const res = await lend(op, id, {
      person: await personOf(op.client, loc.id, input.person),
      ...(input.due_on ? { dueOn: input.due_on } : {}),
      ...(input.quantity !== undefined ? { quantity: String(input.quantity) } : {}),
      ...(parts.length ? { alsoParts: parts } : {}),
    });
    return {
      data: {
        ...(await eventOf(op, 'thing', res.thing.id)),
        thing: await thingRef(op, res.thing.id),
        loan_id: res.loan.id,
        handover_id: res.handover.id,
        lines: res.handover.lines.length,
        left_behind: res.excluded.map((x) => ({ thing_id: x.thingId, reason: x.reason })),
      },
    };
  },
};

export const returnThing: Handler<'return_thing'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const { rows } = await op.client.query<{ id: string; row_version: number; quantity: string }>(
      `SELECT o.id, o.row_version, trim_scale(t.quantity)::text AS quantity
         FROM public.loans o JOIN public.things t ON t.id = o.thing_id
        WHERE o.thing_id = $1 AND o.returned_at IS NULL`,
      [id],
    );
    const loan = rows[0];
    if (!loan) throw invalid('It isn’t on loan.');
    if (input.quantity !== undefined && Number(input.quantity) > Number(loan.quantity)) {
      throw invalid(`Only ${loan.quantity} of it is out.`);
    }
    // #374: who took it back, a member of the location (the caller when left out).
    const takenBackBy = input.taken_back_by
      ? await memberOf(op.client, loc.id, input.taken_back_by)
      : undefined;
    if (takenBackBy === null) throw invalid('Check taken_back_by: a member of this location.');
    if (takenBackBy === 'ambiguous') {
      throw invalid('Check taken_back_by: two members go by that name; use their id.');
    }
    // A box or a kit that went as a hand-over brings back what is still out with it.
    const { rows: lines } = await op.client.query<{ id: string }>(
      `SELECT o.id FROM public.loans o JOIN public.handovers h ON h.id = o.handover_id
        WHERE h.root_thing_id = $1 AND o.returned_at IS NULL AND o.id <> $2
          AND o.handover_id = (SELECT handover_id FROM public.loans WHERE id = $2)`,
      [id, loan.id],
    );
    // The thing named is the one that came back damaged, with the note; the rest came back.
    const back = (loanId: string) => ({
      loanId,
      outcome: loanId === loan.id && input.damaged ? ('damaged' as const) : ('back' as const),
      ...(input.condition ? { conditionIn: input.condition } : {}),
      ...(loanId === loan.id && input.note !== undefined ? { notes: input.note } : {}),
    });
    let thingId = id;
    if (lines.length > 0) {
      const handoverId = (
        await op.client.query<{ handover_id: string }>(
          'SELECT handover_id FROM public.loans WHERE id = $1',
          [loan.id],
        )
      ).rows[0]?.handover_id as string;
      await returnHandover(op, handoverId, {
        ...(takenBackBy ? { takenBackBy } : {}),
        lines: [...lines.map((l) => back(l.id)), back(loan.id)],
      });
    } else {
      const res = await returnLoan(op, loan.id, op.ifMatch ?? loan.row_version, {
        ...(input.quantity !== undefined && String(input.quantity) !== loan.quantity
          ? { quantityBack: String(input.quantity) }
          : {}),
        ...(input.condition ? { conditionIn: input.condition } : {}),
        ...(input.damaged ? { damaged: true } : {}),
        ...(input.note !== undefined ? { notes: input.note } : {}),
        ...(takenBackBy ? { takenBackBy } : {}),
      });
      thingId = res.thing.id;
    }
    return {
      data: {
        ...(await eventOf(op, 'loan', loan.id)),
        thing: await thingRef(op, thingId),
        loan_id: loan.id,
        lines_returned: lines.length + 1,
      },
    };
  },
};

export const borrowThing: Handler<'borrow_thing'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.place_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const target = input.place_id
      ? await targetIn(op.client, loc.id, input.place_id)
      : { placeId: await unplacedOf(op.client, loc.id) };
    const res = await borrow(op, loc.id, {
      name: input.name,
      target,
      person: await personOf(op.client, loc.id, input.person),
      ...(input.due_on ? { dueOn: input.due_on } : {}),
    });
    return {
      data: {
        ...(await eventOf(op, 'loan', res.loan.id)),
        thing: await thingRef(op, res.thing.id),
        loan_id: res.loan.id,
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// Schedules (schedules/service.ts, schedules/services.ts)
// ---------------------------------------------------------------------------------------------

export const completeScheduleTool: Handler<'complete_schedule'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) => scheduleLocation(client, input.schedule_id),
  run: async (op, input) => {
    const s = await scheduleIn(op, input.schedule_id);
    const res = await completeSchedule(op, s.id, s.version, {
      ...(input.done_on ? { servicedOn: input.done_on } : {}),
      ...(input.value !== undefined ? { reading: { value: String(input.value) } } : {}),
    });
    return {
      data: {
        ...(await eventOf(op, 'service_record', res.serviceRecord.id)),
        schedule_id: s.id,
        next_due_on: res.schedule.next.dueOn,
      },
    };
  },
};

export const snoozeScheduleTool: Handler<'snooze_schedule'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) => scheduleLocation(client, input.schedule_id),
  run: async (op, input) => {
    const s = await scheduleIn(op, input.schedule_id);
    if (input.until_date && input.until_value !== undefined) {
      throw invalid('Give until_date or until_value, not both.');
    }
    await snoozeSchedule(
      op,
      s.id,
      s.version,
      input.until_date
        ? { untilDate: input.until_date }
        : input.until_value !== undefined
          ? { untilValue: String(input.until_value) }
          : {},
    );
    return { data: { ...(await eventOf(op, 'schedule', s.id)), schedule_id: s.id } };
  },
};

// #620: the schedule sheet's Add and Edit (createSchedule, updateSchedule, the operations behind
// POST /schedules and PATCH /schedules/:id): the service checks the role, the module, the rule
// and a planned count's limits, and audits `schedule.create` / `.update`, undoable for 7 days.

type ScheduleItem = ToolOutput<'create_schedule'>['schedule'];

const amount = (v: string | null): number | null => (v === null ? null : Number(v));
/** A tool's number as the route's decimal string; null stays null (it clears the field). */
const decimal = (v: number | null): string | null => (v === null ? null : String(v));

function scheduleItemOf(s: Schedule): ScheduleItem {
  return {
    id: s.id,
    location_id: s.locationId,
    kind: s.kind,
    subject: {
      type: s.subject.type === 'place' ? 'place' : 'thing',
      id: s.subject.id,
      short_code: s.subject.shortCode ?? null,
      untrusted: { name: s.subject.name },
    },
    every_months: s.everyMonths,
    every_units: amount(s.everyUnits),
    meter_id: s.meter?.id ?? null,
    due_on: s.dueOn,
    lead_days: s.leadDays,
    lead_units: amount(s.leadUnits),
    anchor_on: s.anchorOn,
    anchor_value: amount(s.anchorValue),
    active: s.active,
    next: { state: s.next.state, due_on: s.next.dueOn, due_value: amount(s.next.dueValue) },
    untrusted: { name: s.name },
  };
}

/** A thing's only meter, for `every_units` without `meter_id`; none when it has none (the rule's
 * own check then asks for one), and a refusal when it has several. */
async function onlyMeter(op: Op, thingId: string | null): Promise<string | undefined> {
  if (!thingId) return undefined;
  const { rows } = await op.client.query<{ id: string }>(
    'SELECT id FROM public.meters WHERE thing_id = $1 ORDER BY id LIMIT 2',
    [thingId],
  );
  if (rows.length > 1) {
    throw invalid('Check meter_id: this thing has more than one meter; get_thing lists them.');
  }
  return rows[0]?.id;
}

export const createScheduleTool: Handler<'create_schedule'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) =>
    locationOfRef(client, (input.thing_id ?? input.place_id) as string),
  run: async (op, input) => {
    const loc = locationOf(op);
    const subject: SubjectInput = input.thing_id
      ? { thingId: await thingIn(op.client, loc.id, input.thing_id) }
      : { placeId: await placeIn(op.client, loc.id, input.place_id as string) };
    const meterId =
      input.meter_id ??
      (input.every_units !== undefined && 'thingId' in subject
        ? await onlyMeter(op, subject.thingId)
        : undefined);
    const s = await createSchedule(
      op,
      {
        subject,
        name: input.name,
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.every_months !== undefined ? { everyMonths: input.every_months } : {}),
        ...(input.every_units !== undefined ? { everyUnits: String(input.every_units) } : {}),
        ...(meterId ? { meterId } : {}),
        ...(input.due_on ? { dueOn: input.due_on } : {}),
        ...(input.lead_days !== undefined ? { leadDays: input.lead_days } : {}),
        ...(input.lead_units !== undefined ? { leadUnits: String(input.lead_units) } : {}),
        ...(input.anchor_on ? { anchorOn: input.anchor_on } : {}),
        ...(input.anchor_value !== undefined ? { anchorValue: String(input.anchor_value) } : {}),
      },
      // The add is undoable for 7 days, as the route's is (#620).
      { undoable: true },
    );
    return {
      data: { ...(await eventOf(op, 'schedule', s.id)), schedule: scheduleItemOf(s) },
    };
  },
};

/** A schedule's column → the tool's field (`base_*` is what `anchor_*` sets, D162). */
const SCHEDULE_TOOL_FIELD: Readonly<Record<string, string>> = {
  name: 'name',
  every_months: 'every_months',
  every_units: 'every_units',
  meter_id: 'meter_id',
  due_on: 'due_on',
  lead_days: 'lead_days',
  lead_units: 'lead_units',
  base_on: 'anchor_on',
  base_value: 'anchor_value',
  active: 'active',
};

/** The tool fields an update changed, read from its event's diff: a meter the tool filled in
 * counts, a field sent as it was doesn't. */
async function changedFieldsOf(op: Op, eventId: string): Promise<string[]> {
  const { rows } = await op.client.query<{ diff: Record<string, unknown> }>(
    'SELECT diff FROM public.audit_events WHERE id = $1',
    [eventId],
  );
  return Object.keys(rows[0]?.diff ?? {})
    .map((k) => SCHEDULE_TOOL_FIELD[k])
    .filter((k): k is string => k !== undefined);
}

export const updateScheduleTool: Handler<'update_schedule'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) => scheduleLocation(client, input.schedule_id),
  run: async (op, input) => {
    const s = await scheduleIn(op, input.schedule_id);
    const f = input.fields;
    let meterId = f.meter_id;
    // No units, no meter: clearing every_units takes its meter off too, as the Edit sheet does,
    // unless the call says which meter.
    if (meterId === undefined && f.every_units === null) meterId = null;
    if (meterId === undefined && f.every_units !== undefined && f.every_units !== null) {
      // Units on a schedule with no meter yet: its thing's only one, as create_schedule.
      const { rows } = await op.client.query<{ thing_id: string | null; meter_id: string | null }>(
        'SELECT thing_id, meter_id FROM public.schedules WHERE id = $1',
        [s.id],
      );
      if (rows[0] && rows[0].meter_id === null) meterId = await onlyMeter(op, rows[0].thing_id);
    }
    const body: UpdateScheduleInput = {
      ...(f.name !== undefined ? { name: f.name } : {}),
      ...(f.every_months !== undefined ? { everyMonths: f.every_months } : {}),
      ...(f.every_units !== undefined ? { everyUnits: decimal(f.every_units) } : {}),
      ...(meterId !== undefined ? { meterId } : {}),
      ...(f.due_on !== undefined ? { dueOn: f.due_on } : {}),
      ...(f.lead_days !== undefined ? { leadDays: f.lead_days } : {}),
      ...(f.lead_units !== undefined ? { leadUnits: decimal(f.lead_units) } : {}),
      ...(f.anchor_on !== undefined ? { anchorOn: f.anchor_on } : {}),
      ...(f.anchor_value !== undefined ? { anchorValue: decimal(f.anchor_value) } : {}),
      ...(f.active !== undefined ? { active: f.active } : {}),
    };
    const after = await updateSchedule(op, s.id, s.version, body);
    const event = await eventOf(op, 'schedule', s.id);
    return {
      data: {
        ...event,
        schedule: scheduleItemOf(after),
        changed_fields: await changedFieldsOf(op, event.audit_event_id),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// Warranties and claims (warranties/service.ts, warranties/claims.ts)
// ---------------------------------------------------------------------------------------------

export const addWarranty: Handler<'add_warranty'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    if (input.ends_on && input.term_months !== undefined) {
      throw invalid('Give ends_on or term_months, not both.');
    }
    const defaults = await defaultsFor(op.client, id);
    const term = input.ends_on
      ? undefined
      : (input.term_months ?? defaults.termMonths ?? undefined);
    if (!input.ends_on && term === undefined) {
      throw invalid('Give ends_on or term_months: nothing here says how long it lasts.');
    }
    const w = await createWarranty(
      op,
      id,
      {
        kind: input.kind,
        startsOn: defaults.startsOn ?? (await todayIn(op.client, loc.id)),
        ...(input.ends_on ? { endsOn: input.ends_on } : { termMonths: term as number }),
        ...(input.provider ? { provider: input.provider } : {}),
      },
      { undoable: true },
    );
    return {
      data: {
        ...(await eventOf(op, 'warranty', w.id)),
        warranty_id: w.id,
        ends_on: w.effectiveEndsOn,
      },
    };
  },
};

export const openClaim: Handler<'open_claim'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const c = await createClaim(op, id, {
      openedOn: await todayIn(op.client, loc.id),
      ...(input.warranty_id ? { warrantyId: input.warranty_id } : {}),
      ...(input.reference ? { reference: input.reference } : {}),
    });
    return {
      data: { ...(await eventOf(op, 'claim', c.id)), claim_id: c.id, status: c.status },
    };
  },
};

export const updateClaimTool: Handler<'update_claim'> = {
  action: 'schedules-claims.manage',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    // The thing's claim: the newest still open (of that warranty, when one is named).
    const { rows } = await op.client.query<{ id: string; row_version: number }>(
      `SELECT id, row_version FROM public.claims
        WHERE thing_id = $1 AND status NOT IN ('resolved', 'rejected')
          AND ($2::uuid IS NULL OR warranty_id = $2::uuid)
        ORDER BY opened_on DESC, id DESC LIMIT 1`,
      [id, input.warranty_id ?? null],
    );
    const claim = rows[0];
    if (!claim) throw invalid('It has no open claim; open_claim opens one.');
    if (input.status === undefined && input.reference === undefined) {
      throw invalid('Give status or reference.');
    }
    const c = await updateClaim(op, claim.id, op.ifMatch ?? claim.row_version, {
      ...(input.status ? { status: input.status } : {}),
      ...(input.reference !== undefined ? { reference: input.reference } : {}),
    });
    return {
      data: { ...(await eventOf(op, 'claim', claim.id)), claim_id: claim.id, status: c.status },
    };
  },
};
