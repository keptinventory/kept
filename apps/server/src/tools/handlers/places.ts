import type { PlaceRef, ToolOutput } from '@kept/mcp';
import {
  BUILTIN_PLACE_TEMPLATE_KEYS,
  changeMap,
  PLACE_LAYOUT_LIMITS,
  RACK_LIMITS,
} from '@kept/shared';
import { undoableEventIds } from '../../audit/audited.js';
import { conflict, invalid, pgErrorOf } from '../../http/errors.js';
import {
  convertChildren,
  ICON,
  reorderChild,
  reorderFloors,
  TOP_IS_A_TO_Z,
  type UpdatePlaceBody,
  updatePlace,
} from '../../places/service.js';
import { currentSize, sizeFromTool } from '../../places/sizes.js';
import { requirePlace } from '../../places/view.js';
import {
  AddCompartmentsBody,
  addCompartments,
  ChangeLayoutBody,
  changeFurnitureLayout,
  turnFurniture,
} from '../../templates/furniture.js';
import { furnitureViewOf } from '../../templates/furniture-view.js';
import { RackBody } from '../../templates/rack-setup.js';
import { viewOf } from '../../things/view.js';
import { placeRefOf, thingRefOf } from '../output.js';
import { locationOfRef, placeIn } from '../resolve.js';
import type { Handler, Op } from '../types.js';
import { templateRefOf } from './place-templates.js';
import { writeResult } from './write.js';

// The place tools (#313): update_place is the app's place form (Rename: name, kind and icon; Move: the
// place it is inside; its fields; Order of the places here: A to Z or Custom, and Move up / Move
// down; a floor at the top of a location, the location's Order of the floors, #694) and
// turn_into_boxes is "Turn places into boxes". Each calls the route's own operation
// (places/service.ts), which checks the role and the row's version and writes the app's audit
// rows: `place.update` and `place.move` undoable for 7 days, `place.reorder` and
// `location.floor_order` not (the opposite step is its undo, as in the app), and one undoable
// `place.convert_to_container` per box, which the app's one Undo (POST /api/v1/audit/undo) turns
// back together. `turn` is furniture's Turn it (#238, templates/furniture.ts): one undoable
// `place.turn`; `template` is its Add compartments (#436): one undoable
// `place.add_compartments`; `layout` is its Change layout (#436): one undoable
// `place.change_layout`, its rows and columns read from counts and which end new ones go (shared
// changeMap). A change that takes compartments out is refused: no tool puts anything in the
// Trash. Merging and splitting compartments stay in the app: no tool merges (packages/mcp
// tools.test.ts), and a split alone only undoes one.

const locationOf = (op: Op) => {
  if (!op.location) throw new Error('a place tool always runs in one location');
  return op.location;
};

/** The trigger's refusal of a place moved under itself, said as the route says it. */
function loopRefusal(err: unknown): never {
  if (pgErrorOf(err)?.constraint === 'places_no_loop') {
    throw conflict("A place can't go inside itself or a place inside it.");
  }
  throw err;
}

type LayoutInput = NonNullable<Parameters<Handler<'update_place'>['run']>[1]['layout']>;

/**
 * update_place's `layout`, applied to the furniture as it stands now (whatever grid the model
 * last saw), through the route's operation. No tool puts anything in the Trash: a change that
 * would take compartments out is refused there, naming them, before anything is written.
 */
async function changeLayout(op: Op, id: string, l: LayoutInput, renumber: boolean): Promise<void> {
  const view = await furnitureViewOf(op.client, id);
  if (!view) throw conflict('This place has no compartments, so it has no layout to change.');
  // The tool leaves its ranges to here (the assistant's size budget, prompt.test.ts).
  const tooMany = (n: number | undefined, most: number) => n !== undefined && (n < 1 || n > most);
  if (tooMany(l.rows, PLACE_LAYOUT_LIMITS.count) || tooMany(l.columns, PLACE_LAYOUT_LIMITS.side)) {
    throw invalid(
      `Check layout: rows 1 to ${PLACE_LAYOUT_LIMITS.count}, columns 1 to ${PLACE_LAYOUT_LIMITS.side}.`,
    );
  }
  const kind = l.kind ?? view.layout.kind;
  const addAt = l.add_at ?? 'end';
  const body = ChangeLayoutBody.safeParse({
    from: { columns: view.columns, rows: view.rows },
    kind,
    rows: changeMap({ from: view.rows, to: l.rows, addAt }),
    // Levels and drawers are one column: from more, that takes columns out, which is refused.
    cols: changeMap({
      from: view.columns,
      to: l.columns ?? (kind === 'grid' ? undefined : 1),
      addAt,
    }),
    renumber,
    ...(l.compartment_name ? { compartmentName: l.compartment_name } : {}),
  });
  if (!body.success) {
    throw invalid(`Check layout: ${body.error.issues[0]?.message ?? 'it can’t be read.'}`);
  }
  await changeFurnitureLayout(op, id, body.data);
}

type TemplateInput = {
  template: string;
  orientation: 'upright' | 'side' | undefined;
  count: number | undefined;
  code_pattern: string | null | undefined;
};

/**
 * update_place's `template`: compartments added to a plain place through the route's operation,
 * the template found as create_place finds it (a built-in key, an id, or the account's by name; a
 * name two share is refused with their ids). The route's own refusals (a place that has
 * compartments, a floor, a rack, a code already taken) come through as they are.
 */
async function addCompartmentsFrom(op: Op, id: string, t: TemplateInput): Promise<void> {
  const template = await templateRefOf(op, locationOf(op).id, t.template);
  const body = AddCompartmentsBody.safeParse({
    template,
    ...(t.orientation ? { orientation: t.orientation } : {}),
    ...(t.count !== undefined ? { count: t.count } : {}),
    ...(t.code_pattern !== undefined ? { codePattern: t.code_pattern } : {}),
  });
  if (!body.success) {
    // The hint names the field the first issue points at, never the value sent.
    const field = body.error.issues[0]?.path[0];
    const why =
      field === 'count'
        ? 'count is a whole number, 1 or more.'
        : field === 'codePattern'
          ? 'code_pattern is a pattern with the placeholders a template’s codes use, or null for none.'
          : `template is one of ${BUILTIN_PLACE_TEMPLATE_KEYS.join(', ')}, or a template's id or name.`;
    throw invalid(`Check template: ${why}`);
  }
  await addCompartments(op, id, body.data);
}

export const updatePlaceTool: Handler<'update_place'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.place_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await placeIn(op.client, loc.id, input.place_id);
    const f = input.fields ?? {};
    // Each change answers with its own Undo: a turn or a step goes in a call of its own, so an
    // undo never puts back half of what the call did.
    const asked = [
      Object.keys(f).length > 0,
      input.turn !== undefined,
      input.layout !== undefined,
      input.template !== undefined,
      input.move !== undefined,
    ];
    if (asked.filter(Boolean).length > 1) {
      throw invalid(
        'Send fields, turn, layout, template and move as separate update_place calls, one each.',
      );
    }
    const body: UpdatePlaceBody = {};
    if (f.name !== undefined) body.name = f.name;
    if (f.kind !== undefined) body.kindKey = f.kind;
    if (f.icon !== undefined) {
      const icon = ICON.nullable().safeParse(f.icon);
      if (!icon.success) {
        throw invalid('Check icon: `lucide:` and an icon’s name, like lucide:bed-double, or null.');
      }
      body.icon = icon.data;
    }
    if (f.child_order !== undefined) body.childOrder = f.child_order;
    if (f.custom !== undefined) body.custom = f.custom;
    // #484: its inside, and furniture's or a rack's outside, each over the one it has now.
    if (f.inside !== undefined || f.outside !== undefined) {
      body.size = sizeFromTool(
        { outside: f.outside, inside: f.inside },
        await currentSize(op.client, 'places', id),
      );
    }
    // #484: a rack set up or changed, as the rack's page does.
    if (f.rack !== undefined) {
      const rack = RackBody.safeParse(f.rack);
      if (!rack.success) {
        throw invalid(
          `Check rack: units 1 to ${RACK_LIMITS.units}, width 19 or 10, mount floor or wall.`,
        );
      }
      body.rack = rack.data;
    }
    if (f.parent_id !== undefined) {
      body.parentId = f.parent_id === null ? null : await placeIn(op.client, loc.id, f.parent_id);
    }
    if (Object.keys(body).length > 0) {
      // A confirmed card's If-Match is the place's version when it was proposed (D156).
      const expected = op.ifMatch ?? (await requirePlace(op.client, id)).rowVersion;
      await updatePlace(op, id, expected, body).catch(loopRefusal);
    }
    // #238: furniture turned, as the app's Turn it (one undoable `place.turn`).
    if (input.turn) {
      await turnFurniture(op, id, { direction: input.turn, renumber: input.renumber === true });
    }
    // #436: its layout changed, as the app's Change layout (one undoable `place.change_layout`).
    if (input.layout) {
      await changeLayout(op, id, input.layout, input.renumber === true);
    }
    // #436: compartments added to a plain place, as the app's Add compartments (one undoable
    // `place.add_compartments`).
    if (input.template !== undefined) {
      await addCompartmentsFrom(op, id, {
        template: input.template,
        orientation: input.orientation,
        count: input.count,
        code_pattern: input.code_pattern,
      });
    }
    let order: string[] | undefined;
    // What the step is audited on: the parent place, or the location for a floor at the top.
    let orderedOn: { type: 'place' | 'location'; id: string } | null = null;
    if (input.move) {
      const moving = await requirePlace(op.client, id);
      if (moving.parentId) {
        orderedOn = { type: 'place', id: moving.parentId };
        order = (await reorderChild(op, moving.parentId, { placeId: id, direction: input.move }))
          .order;
      } else {
        // #694: the floors at the top have their order (Order of the floors); the rest is A to Z.
        if (moving.kindKey !== 'floor' || moving.isUnplaced) {
          throw conflict(
            `${TOP_IS_A_TO_Z} Only floors there, and the places inside a place in Custom order, move up or down.`,
          );
        }
        orderedOn = { type: 'location', id: loc.id };
        order = (await reorderFloors(op, loc.id, { placeId: id, direction: input.move })).order;
      }
      // At an edge the operation writes nothing: there was no step to take.
      const { rowCount } = await op.client.query(
        `SELECT 1 FROM public.audit_events
          WHERE request_id = $1 AND entity_id = $2
            AND action IN ('place.reorder', 'location.floor_order')`,
        [op.requestId, orderedOn.id],
      );
      if (!rowCount) {
        throw conflict(
          input.move === 'up' ? 'It is already the first there.' : 'It is already the last there.',
        );
      }
    }
    // A field change answers its own undoable event; a step alone, the parent's reorder (or the
    // location's, for a floor at the top).
    const event =
      Object.keys(body).length > 0 || input.turn || input.layout || input.template || !orderedOn
        ? await writeResult(op, 'place', id)
        : await writeResult(op, orderedOn.type, orderedOn.id);
    return {
      data: {
        ...event,
        place: await placeRefOf(op.client, id),
        changed_fields: Object.keys(f),
        ...(order ? { order } : {}),
      },
    };
  },
};

type Refused = ToolOutput<'turn_into_boxes'>['refused'][number];

export const turnIntoBoxesTool: Handler<'turn_into_boxes'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.place_ids[0]),
  run: async (op, input) => {
    const loc = locationOf(op);
    // Each place as it is now (a refused one is answered as the place it stays), grouped by the
    // place it is inside: the app turns the places inside one place into boxes in one step.
    const refs = new Map<string, PlaceRef>();
    const byParent = new Map<string | null, string[]>();
    for (const raw of input.place_ids) {
      const id = await placeIn(op.client, loc.id, raw);
      if (refs.has(id)) continue;
      refs.set(id, await placeRefOf(op.client, id));
      const parent = (await requirePlace(op.client, id)).parentId;
      byParent.set(parent, [...(byParent.get(parent) ?? []), id]);
    }
    const converted = new Set<string>();
    const reasons = new Map<string, Refused['reason']>();
    for (const [parentId, placeIds] of byParent) {
      // A place at the top of the location has no place to turn it in: the app's single
      // conversion does that, and it has no Undo, so a tool leaves it to the person.
      if (parentId === null) {
        for (const id of placeIds) reasons.set(id, 'top_level');
        continue;
      }
      const { results } = await convertChildren(op, parentId, { placeIds });
      for (const r of results) {
        if (r.status === 'converted') converted.add(r.placeId);
        else reasons.set(r.placeId, r.reason);
      }
    }
    if (converted.size === 0) {
      const why = new Set(reasons.values());
      throw conflict(
        why.has('has_places') && why.size === 1
          ? 'None of them can become a box: each has places inside, and a box holds things only.'
          : 'None of them can become a box: a place at the top of a location, or one with places inside, stays a place.',
      );
    }
    const boxes = [];
    const refused: Refused[] = [];
    for (const [id, ref] of refs) {
      if (converted.has(id)) {
        boxes.push(thingRefOf(await viewOf(op.tx, op.client, op.scope, null, id), loc.name));
      } else refused.push({ place: ref, reason: reasons.get(id) ?? 'not_here' });
    }
    const first = [...converted][0] as string;
    return {
      data: {
        ...(await writeResult(op, 'place', first)),
        audit_event_ids: undoableEventIds(op.tx),
        boxes,
        refused,
      },
    };
  },
};
