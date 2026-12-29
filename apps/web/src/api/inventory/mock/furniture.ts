/**
 * Mock handlers for furniture's compartments (#238, 1.14.4; apps/server/src/templates/
 * furniture.ts): turning the unit, merging and splitting compartments, and changing its layout
 * (#436), through the same rules the server uses (packages/shared compartments.ts), each one
 * undoable event. Short IDs aren't moved here; the demo's labels don't need them to.
 */
import {
  BUILTIN_PLACE_TEMPLATE_KEYS,
  BUILTIN_RACK_TEMPLATE_KEYS,
  builtinPlaceTemplate,
  type Compartment,
  canTurn,
  cellsOf,
  codesHeld,
  DEFAULT_COMPARTMENT_NAMES,
  fillPattern,
  gridOf,
  layoutProblem,
  mergeCompartments,
  mergeProblem,
  type PlaceLayout,
  positionCode,
  relayoutCompartments,
  relayoutProblem,
  type StoredCell,
  splitCompartment,
  storedCellOf,
  type TrashedMove,
  turnCompartments,
  usesParent,
  withCount,
} from '@kept/shared';
import type { MockState } from '../../mock/fixtures';
import { err, forbidden, type MockRoute, notFound, reply, route } from '../../mock/kit';
import { inventoryPaths as p } from '../paths';
import type { AddCompartmentsBody, ChangeLayoutBody, TurnBody } from '../types';
import {
  accessOf,
  addCompartmentsOffer,
  compartmentsOf,
  livePlace,
  newId,
  placeViewOf,
  recordEvent,
  type StoredPlace,
} from './db';
import { mockPlaceTemplates } from './place-templates';

const GENERIC = {
  validation: 'The request is not valid.',
  conflict: 'That conflicts with the current state.',
} as const;

/** The server's refusal: its generic message, the sentence in `hint`, `failed` beside them. */
const refuse = (
  status: 400 | 409,
  code: keyof typeof GENERIC,
  hint?: string,
  extra?: Record<string, unknown>,
) => err(status, code, GENERIC[code], hint, extra);

/** Every built-in a body may name: furniture's and racks' (the server's schema enum). */
const BUILTIN_KEYS = new Set<string>([
  ...BUILTIN_PLACE_TEMPLATE_KEYS,
  ...BUILTIN_RACK_TEMPLATE_KEYS,
]);

/** What only a place's own settings or a rack may carry: Add compartments refuses them (400). */
const NOT_ITS_OWN = ['id', 'parentId', 'name', 'code', 'units', 'numbering'] as const;

export function furnitureRoutes(state: MockState): MockRoute[] {
  const inv = () => state.inventory;
  const access = () => accessOf(state);
  const me = () => ({ id: state.me.user.id, displayName: state.me.user.displayName });

  /** The furniture, writable by the caller, or the reply that says why not. */
  const furnitureOf = (id: string) => {
    const f = livePlace(inv(), id);
    if (!f || !access().visible(f.locationId)) return { no: notFound() } as const;
    if (!access().canWrite(f.locationId)) return { no: forbidden() } as const;
    if (!f.layout) return { no: err(409, 'conflict', 'This place has no compartments.') } as const;
    const grid = gridOf(f.layout);
    const list = compartmentsOf(inv(), f.id, grid);
    const trashed = compartmentsOf(inv(), f.id, grid, true).map((x) => x.c);
    return { f, grid, list, trashed } as const;
  };

  /** Everything the change may touch, copied, and an undo that puts it back. */
  const snapshot = (ids: readonly string[], things: readonly string[] = []) => {
    const places = inv()
      .places.filter((x) => ids.includes(x.id))
      .map((x) => structuredClone(x));
    const where = inv()
      .things.filter((x) => things.includes(x.id))
      .map((x) => ({ id: x.id, placeId: x.placeId }));
    const made = new Set<string>();
    const undo = () => {
      for (const was of places) {
        const i = inv().places.findIndex((x) => x.id === was.id);
        if (i >= 0) inv().places[i] = structuredClone(was);
      }
      inv().places = inv().places.filter((x) => !made.has(x.id));
      for (const w of where) {
        const t = inv().things.find((x) => x.id === w.id);
        if (t) t.placeId = w.placeId;
      }
    };
    return { undo, made };
  };

  /** Writes the rules' compartments back onto the stored places. */
  const write = (list: readonly Compartment[], renumber: boolean) => {
    for (const c of list) {
      const place = livePlace(inv(), c.id);
      if (!place) continue;
      place.name = c.name;
      place.cell = storedCellOf(c);
      if (renumber) place.sort = c.n - 1;
      place.ownCodes = [...c.codes, ...c.parts.flatMap((x) => x.codes)].sort();
    }
  };

  /** A compartment in the trash goes where its hole went, or has no cell any more. */
  const moveHoles = (moves: readonly TrashedMove[]) => {
    for (const m of moves) {
      const place = inv().places.find((x) => x.id === m.id);
      if (place) place.cell = m.to ? storedCellOf(m.to) : undefined;
    }
  };

  const done = (f: StoredPlace, action: string, undo: () => void) => {
    recordEvent(inv(), me(), {
      action,
      entity: { type: 'place', id: f.id },
      locationId: f.locationId,
      name: f.name,
      undo,
    });
    return reply(200, { place: placeViewOf(inv(), f) });
  };

  return [
    // #436: a plain place made into furniture, with the same compartments, names and codes
    // from-template makes, after the last live child; one undoable event.
    route('POST', p.placeAddCompartments(':id'), ({ params, body }) => {
      // The server's order: the body's schema (400, before anything is looked up: a built-in key
      // is one of BOTH lists, rack keys included), who may and whether the place can take them
      // (404, 403, 409), the template (400 no such built-in, 404 not the caller's), then the plan
      // and the codes. The sentence of a refusal is the error's `hint`, as the server sends it.
      // The location's code format rule (400 `reason: 'rule'`) is deliberately not modelled
      // here: a test that needs it answers this route with `mock.on`.
      const b = (body ?? {}) as AddCompartmentsBody;
      const t = b.template as { builtin?: unknown; id?: unknown } | undefined;
      const templateOk =
        !!t &&
        typeof t === 'object' &&
        (typeof t.id === 'string' ||
          (typeof t.builtin === 'string' && BUILTIN_KEYS.has(t.builtin)));
      const named = NOT_ITS_OWN.some((k) => k in (b as object));
      if (!templateOk || named)
        return refuse(
          400,
          'validation',
          // Zod puts `unrecognized_keys` (path: the body) after the shape's own issues.
          `Check ${[...(templateOk ? [] : ['body.template']), ...(named ? ['body'] : [])].join(', ')}.`,
        );
      const place = livePlace(inv(), params.id ?? '');
      if (!place || !access().visible(place.locationId)) return notFound();
      if (!access().canWrite(place.locationId)) return forbidden();
      const offer = addCompartmentsOffer(inv(), place);
      if (!offer.ok) return refuse(409, 'conflict', offer.problem, { problem: offer.key });
      // `builtinPlaceTemplate` knows furniture only: a rack's key is "no such built-in" here.
      if ('builtin' in b.template && !builtinPlaceTemplate(b.template.builtin))
        return refuse(
          400,
          'validation',
          'Check body.template: there is no such built-in template.',
        );
      const own =
        'id' in b.template
          ? mockPlaceTemplates(inv())
              .filter((x) => x.locations.some((l) => l.id === place.locationId))
              .find((x) => x.id === (b.template as { id: string }).id)
          : undefined;
      const rackKey = 'builtin' in b.template ? b.template.builtin : null;
      if (own && own.layout.kind === 'rack')
        return refuse(
          400,
          'validation',
          'Check body.template: racks have units, not compartments.',
          {
            problem: 'rack_template',
          },
        );
      const source = own ?? (rackKey ? builtinPlaceTemplate(rackKey) : null);
      if (!source) return notFound();
      const base = source.layout as PlaceLayout;
      if (b.count !== undefined && base.kind === 'grid') return refuse(400, 'validation');
      const layout = withCount(base, b.count);
      if (layoutProblem(layout) || (b.orientation === 'side' && !canTurn(layout)))
        return refuse(400, 'validation');
      const pattern =
        b.compartmentName ?? own?.compartmentName ?? DEFAULT_COMPARTMENT_NAMES[layout.kind];
      const codePattern = b.codePattern !== undefined ? b.codePattern : (own?.codePattern ?? null);
      const orientation = b.orientation ?? 'upright';
      const cells = cellsOf(layout, orientation);
      const parents = { parent: offer.parentCode, parentName: place.name };
      const codeAt = (cell: (typeof cells)[number]) =>
        codePattern ? fillPattern(codePattern, { ...cell, ...parents }).toUpperCase() : null;
      // The plan's refusals (templates/compartment-plan.ts), before anything is written.
      if (
        (codePattern && usesParent(codePattern) && !offer.parentCode) ||
        (usesParent(pattern) && !offer.parentCode)
      )
        return refuse(
          400,
          'validation',
          codePattern && usesParent(codePattern) && !offer.parentCode
            ? 'Give the furniture its own code: the compartments’ codes start with it.'
            : 'Give the furniture its own code: the compartments’ names use it.',
          {
            problem:
              codePattern && usesParent(codePattern) && !offer.parentCode
                ? 'codes_need_parent_code'
                : 'names_need_parent_code',
          },
        );
      const names = cells.map((cell) => fillPattern(pattern, { ...cell, ...parents }).trim());
      if (names.some((n) => n.length === 0 || n.length > 120))
        return refuse(
          400,
          'validation',
          'Check body.compartmentName: each name is 1 to 120 characters.',
          { problem: 'compartment_name_length' },
        );
      const codes = cells.flatMap((cell) => codeAt(cell) ?? []);
      const twice = codes.find((c, i) => codes.indexOf(c) !== i);
      if (twice)
        return refuse(
          400,
          'validation',
          `${twice} would be on two places here. Change the code pattern.`,
          { failed: { code: twice, reason: 'duplicate' } },
        );
      // Taken by something else in the location: an own code on a live place, or any code the
      // codes mock holds (the server reads legacy_codes).
      const held = new Set([
        ...inv()
          .places.filter((x) => x.locationId === place.locationId && !x.deletedAt)
          .flatMap((x) => x.ownCodes ?? []),
        ...state.capture.legacyCodes
          .filter((c) => c.locationId === place.locationId)
          .map((c) => c.code),
      ]);
      const taken = codes.find((c) => held.has(c));
      if (taken)
        return refuse(409, 'conflict', `${taken} is already on something else here.`, {
          failed: { code: taken, reason: 'taken' },
        });
      // A child in the trash that still has a cell (an old row) loses it, as on the server.
      for (const x of inv().places) {
        if (x.parentId === place.id && x.deletedAt && x.cell) delete x.cell;
      }
      // After the last live child in Custom order; A to Z counts from 0 and is left as it is.
      const live = inv().places.filter((x) => x.parentId === place.id && !x.deletedAt);
      const basis =
        place.childOrder === 'custom' ? live.reduce((m, x) => Math.max(m, x.sort + 1), 0) : 0;
      const kids: StoredPlace[] = cells.map((cell, i) => {
        const code = codeAt(cell);
        return {
          id: newId(),
          locationId: place.locationId,
          parentId: place.id,
          name: names[i] as string,
          kindKey: source.compartmentKindKey ?? 'shelf',
          icon: null,
          isUnplaced: false,
          shortCode: null,
          fields: [],
          custom: {},
          secrets: [],
          rowVersion: 1,
          sort: basis + cell.n - 1,
          cell: { row: cell.row, col: cell.col, n: cell.n },
          deletedAt: null,
          trashBatchId: null,
          deletedBy: null,
          ...(code ? { ownCodes: [code] } : {}),
        };
      });
      place.layout = {
        ...layout,
        orientation,
        compartmentName: pattern,
        codePattern: codePattern ?? null,
        ...(own ? { templateId: own.id } : {}),
      };
      inv().places.push(...kids);
      const ids = new Set(kids.map((k) => k.id));
      const undo = () => {
        place.layout = undefined;
        for (const k of inv().places)
          if (ids.has(k.id)) {
            k.deletedAt = new Date().toISOString();
            k.cell = undefined;
            k.ownCodes = [];
          }
      };
      return done(place, 'place.add_compartments', undo);
    }),

    route('POST', p.placeTurn(':id'), ({ params, body }) => {
      const got = furnitureOf(params.id ?? '');
      if ('no' in got) return got.no;
      const { f, list, trashed } = got;
      const layout = f.layout;
      if (!layout || !canTurn(layout))
        return err(409, 'conflict', 'Only a grid that isn’t square can stand on its side.');
      const b = body as TurnBody;
      const { undo } = snapshot([f.id, ...[...list.map((x) => x.c), ...trashed].map((x) => x.id)]);
      const parent = f.ownCodes?.[0] ?? null;
      const out = turnCompartments(
        list.map((x) => x.c),
        layout,
        b.direction,
        b.renumber,
        { name: layout.compartmentName, code: layout.codePattern, parent },
        trashed,
      );
      f.layout = { ...layout, orientation: out.orientation };
      write(out.compartments, b.renumber);
      moveHoles(out.trashed);
      return done(f, 'place.turn', undo);
    }),

    route('POST', p.placeMergeCompartments(':id'), ({ params, body }) => {
      const got = furnitureOf(params.id ?? '');
      if ('no' in got) return got.no;
      const { f, list } = got;
      const ids = (body as { compartmentIds: string[] }).compartmentIds ?? [];
      const all = list.map((x) => x.c);
      if (mergeProblem(all, ids))
        return err(400, 'validation', 'Choose compartments side by side that make a rectangle.');
      const { survivor, absorbed } = mergeCompartments(all, ids);
      const gone = absorbed.map((x) => x.id);
      const things = inv()
        .things.filter((x) => x.placeId && gone.includes(x.placeId) && !x.deletedAt)
        .map((x) => x.id);
      const { undo } = snapshot([survivor.id, ...gone], things);
      write([survivor], false);
      for (const x of absorbed) {
        const place = livePlace(inv(), x.id);
        if (!place) continue;
        place.deletedAt = new Date().toISOString();
        place.cell = undefined;
        place.ownCodes = [];
      }
      for (const t of inv().things) if (things.includes(t.id)) t.placeId = survivor.id;
      return done(f, 'place.merge_compartments', undo);
    }),

    route('POST', p.placeSplitCompartment(':id'), ({ params, body }) => {
      const got = furnitureOf(params.id ?? '');
      if ('no' in got) return got.no;
      const { f, grid, list } = got;
      const id = (body as { compartmentId: string }).compartmentId;
      const one = list.find((x) => x.c.id === id)?.c;
      if (!one) return notFound();
      if (one.rows * one.cols < 2)
        return err(409, 'conflict', 'This compartment is one cell already.');
      const { survivor, pieces } = splitCompartment(one, grid);
      const back = pieces.flatMap((x) => (x.part ? [x.part.placeId] : []));
      const { undo, made } = snapshot([one.id, ...back]);
      write([survivor], false);
      const held = codesHeld(list.map((x) => x.c));
      const kind = livePlace(inv(), one.id)?.kindKey ?? 'cube';
      const name = f.layout?.compartmentName ?? 'Cube {n}';
      for (const piece of pieces) {
        const cell: StoredCell = { row: piece.row, col: piece.col, n: piece.part?.n ?? piece.n };
        const codes =
          piece.part?.codes ??
          [
            positionCode(
              { name, code: f.layout?.codePattern ?? null, parent: f.ownCodes?.[0] ?? null },
              piece,
            ),
          ].filter((c): c is string => !!c && !held.has(c));
        const trashed = piece.part
          ? inv().places.find((x) => x.id === piece.part?.placeId && x.deletedAt)
          : undefined;
        if (trashed) {
          trashed.deletedAt = null;
          trashed.cell = cell;
          trashed.ownCodes = codes;
          continue;
        }
        const placeId = newId();
        made.add(placeId);
        inv().places.push({
          id: placeId,
          locationId: f.locationId,
          parentId: f.id,
          name: piece.part?.name || fillPattern(name, piece),
          kindKey: kind,
          icon: null,
          isUnplaced: false,
          shortCode: null,
          fields: [],
          custom: {},
          secrets: [],
          rowVersion: 1,
          sort: piece.n - 1,
          deletedAt: null,
          trashBatchId: null,
          deletedBy: null,
          cell,
          ownCodes: codes,
        });
      }
      return done(f, 'place.split', undo);
    }),

    route('POST', p.placeChangeLayout(':id'), ({ params, body }) => {
      const got = furnitureOf(params.id ?? '');
      if ('no' in got) return got.no;
      const { f, grid, list, trashed } = got;
      const layout = f.layout;
      if (!layout) return notFound();
      const b = body as ChangeLayoutBody;
      if (b.from.columns !== grid.columns || b.from.rows !== grid.rows)
        return err(409, 'conflict', 'It changed meanwhile: look at its compartments again.');
      const all = list.map((x) => x.c);
      const change = {
        kind: b.kind,
        rows: b.rows,
        cols: b.cols,
        ...(b.compartmentName ? { compartmentName: b.compartmentName } : {}),
        ...(b.compartmentKind ? { compartmentKind: b.compartmentKind } : {}),
        kinds: Object.fromEntries(list.map((x) => [x.c.id, x.place.kindKey])),
      };
      // The furniture itself is where contents go anyway: naming it is the default.
      const dest = b.contentsTo === f.id ? undefined : b.contentsTo;
      const problem = relayoutProblem(all, layout, change, dest ?? null);
      if (problem) return err(400, 'validation', `This layout can’t be made (${problem.reason}).`);
      const patterns = {
        name: layout.compartmentName,
        code: layout.codePattern,
        parent: f.ownCodes?.[0] ?? null,
      };
      const out = relayoutCompartments(all, layout, change, b.renumber, patterns, trashed);
      const removed = out.removed.map((x) => x.id);
      const things = inv()
        .things.filter((x) => x.placeId && removed.includes(x.placeId) && !x.deletedAt)
        .map((x) => x.id);
      const children = inv()
        .places.filter((x) => x.parentId && removed.includes(x.parentId) && !x.deletedAt)
        .map((x) => x.id);
      const { undo, made } = snapshot(
        [f.id, ...[...all, ...trashed].map((x) => x.id), ...children],
        things,
      );
      const switched = b.kind !== layout.kind;
      const { compartmentName, codePattern, templateId } = layout;
      f.layout = {
        ...out.layout,
        compartmentName: switched || b.compartmentName ? out.namePattern : compartmentName,
        codePattern,
        ...(templateId ? { templateId } : {}),
      };
      write(out.kept, b.renumber);
      moveHoles(out.trashed);
      for (const c of out.kept) {
        const place = livePlace(inv(), c.id);
        const kind = out.kinds[c.id];
        if (place && kind) place.kindKey = kind;
      }
      const to = dest ?? f.id;
      for (const x of inv().things) if (things.includes(x.id)) x.placeId = to;
      for (const x of inv().places) if (children.includes(x.id)) x.parentId = to;
      const batch = newId();
      for (const id of removed) {
        const place = livePlace(inv(), id);
        if (!place) continue;
        place.deletedAt = new Date().toISOString();
        place.trashBatchId = batch;
        place.cell = undefined;
        place.ownCodes = [];
      }
      for (const c of out.made) {
        made.add(c.id);
        inv().places.push({
          id: c.id,
          locationId: f.locationId,
          parentId: f.id,
          name: c.name,
          kindKey: out.kinds[c.id] ?? 'cube',
          icon: null,
          isUnplaced: false,
          shortCode: null,
          fields: [],
          custom: {},
          secrets: [],
          rowVersion: 1,
          sort: c.n - 1,
          deletedAt: null,
          trashBatchId: null,
          deletedBy: null,
          cell: storedCellOf(c),
          ownCodes: [...c.codes],
        });
      }
      return done(f, 'place.change_layout', undo);
    }),
  ];
}
