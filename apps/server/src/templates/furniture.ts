import {
  type Compartment,
  canTurn,
  codesHeld,
  compartmentOf,
  coverageProblem,
  DEFAULT_COMPARTMENT_NAMES,
  fillPattern,
  gridOf,
  isRackLayout,
  type LayoutChange,
  mergeCompartments,
  mergeProblem,
  newId,
  type Patterns,
  PLACE_LAYOUT_KINDS,
  PLACE_LAYOUT_LIMITS,
  type PlaceLayout,
  parseCell,
  positionCode,
  type RelayoutProblem,
  relayoutCompartments,
  relayoutProblem,
  type ShortIdHold,
  type StoredCell,
  splitCompartment,
  storedCellOf,
  type TrashedMove,
  TURN_DIRECTIONS,
  turnCompartments,
  usesParent,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { actorOf } from '../audit/actor.js';
import { audited } from '../audit/audited.js';
import {
  lastChangedBy,
  notUndoable,
  type UndoArgs,
  undoableUntil,
  undoConflict,
} from '../audit/undo.js';
import { AppError, conflict, invalid, notFound } from '../http/errors.js';
import { legacyCodeOf } from '../imports/csv.js';
import { requireCan, requireMembership } from '../locations/access.js';
import type { FreedCodes } from '../places/freed-codes.js';
import { type Ctx, KIND_KEY, lockTree, requireKind } from '../places/service.js';
import { type PlaceRow, requirePlace } from '../places/view.js';
import { enqueueReindex } from '../search/jobs.js';
import {
  auditPlaceRelocations,
  auditRelocations,
  type PlaceRelocation,
  type Relocation,
} from '../things/relocate.js';
import { planCompartments, refusedPlan } from './compartment-plan.js';
import {
  type AddCompartmentsOffer,
  addCompartmentsOffer,
  layoutOf,
  ownCodes,
  type Stored,
} from './furniture-view.js';
import {
  checkAllCodes,
  checkKinds,
  FromTemplateBody,
  NamePattern,
  sourceOf,
} from './place-templates.js';

export {
  ADD_COMPARTMENTS_PROBLEMS,
  type AddCompartmentsOffer,
  addCompartmentsOffer,
} from './furniture-view.js';

// Furniture's compartments after it is made (#238, 1.14.4): turning the unit, merging and
// splitting compartments. The rules are packages/shared compartments.ts; this module reads the
// furniture and its compartments, works out what they become, and writes it, one undoable event
// each on the furniture:
//
// POST /api/v1/places/:id/turn {direction: 'right' | 'left', renumber}        → `place.turn`
// POST /api/v1/places/:id/merge-compartments {compartmentIds}                → `place.merge_compartments`
// POST /api/v1/places/:id/split-compartment {compartmentId}                  → `place.split`
// POST /api/v1/places/:id/change-layout {from, kind, rows, cols, renumber, …}  → `place.change_layout`
// POST /api/v1/places/:id/add-compartments {template, orientation?, count?, …} → `place.add_compartments`
//
// Each needs `things.edit` where the furniture is, under the place tree's lock. What it changes is
// held as an image of the furniture (`Image`): its layout, each compartment involved (name, sort,
// cell, live or in the trash), the own codes and short IDs they hold, and the things and places
// moved. The event's diff carries the image before and after (`furniture`); undo checks that
// everything is still as the event left it, then writes the image before back (applyImage), so
// one function writes every change and its undo.
//
// - Turning moves every compartment with the unit. Renumber also gives each the number, name and
//   code of where it now stands; an old position code resolves to the compartment now in the
//   position it named. Short IDs stay with their compartment: the printed label is on it. A new
//   code is checked against the location's rule and against codes elsewhere in the location.
// - Merging puts the other compartments in the trash (one batch, their cell cleared, so a restore
//   from the Trash brings back a plain place), moves their own codes and short IDs (not primary)
//   to the one at the top left, and their things and places into it (each one's move audited in
//   its own history). The merged compartment records each part: where it sat, the place it was,
//   its codes and short IDs.
// - Splitting brings each recorded part back: the same place out of the trash when it is still
//   there, else a new one named by the pattern, with the codes and short IDs it brought; a cell
//   nobody recorded gets the code its position gives, when that is free. Things stay where they
//   are.
// - Changing the layout (#436) maps each row and column as it stands (shared
//   relayoutCompartments): new compartments made, ones whose row or column goes taken out. What
//   those hold (things, places) moves first, to the furniture or one compartment that stays, each
//   with its own line; then they go to the trash as one batch, their cell cleared and their own
//   codes freed, which the event records (`removed_batch`, `freed_codes`) so a Restore from the
//   Trash takes the codes back (places/freed-codes.ts). Another kind gives every compartment its
//   kind: the image records kinds then (`kinds`).
// - A compartment in the trash on its own keeps its cell, a hole in the grid meanwhile (#436). A
//   turn moves its cell with the unit, and a layout change with its row and column, or clears it
//   when they go (it comes back as a plain place); the image records it as a place in the trash
//   (`live: false`), so the undo puts its cell back. Restore and Undo of its trash check the cell
//   against the grid as it is then (places/compartment-cells.ts).
// - Adding compartments (#436) makes a plain place furniture: its layout is set and its
//   compartments are made (planCompartments, the plan from-template shares), each with its own
//   code. The place keeps its kind, name, codes and contents, and so does everything inside it
//   already: places there stay where they are, as plain children. The image before has no
//   compartments and the layout as it was; the image after is what the write made, read back.
// Short IDs move through kept.move_compartment_short_ids() (0167): kept_app can't write a short
// ID's place itself.

const NOT_FURNITURE = 'This place has no compartments to turn, merge or split.';

export const TurnBody = z.strictObject({
  /** As you face it: its top went to the right (clockwise) or to the left. */
  direction: z.enum(TURN_DIRECTIONS),
  /** Renumber the compartments as the unit now stands, or keep their numbers and codes. */
  renumber: z.boolean(),
});
export type TurnBody = z.infer<typeof TurnBody>;

export const MergeCompartmentsBody = z.strictObject({
  compartmentIds: z.array(z.uuid()).min(2).max(100),
});
export type MergeCompartmentsBody = z.infer<typeof MergeCompartmentsBody>;

export const SplitCompartmentBody = z.strictObject({ compartmentId: z.uuid() });
export type SplitCompartmentBody = z.infer<typeof SplitCompartmentBody>;

const Index = z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.count);

export const ChangeLayoutBody = z.strictObject({
  /** The grid as the caller saw it, as it stands: 409 when it stands otherwise now. */
  from: z.strictObject({ columns: Index, rows: Index }),
  kind: z.enum(PLACE_LAYOUT_KINDS),
  /** Each row after, top to bottom, as it stands: the one it was (1-based), or null for a new
   * one; in their order, none twice. */
  rows: z.array(Index.nullable()).min(1).max(PLACE_LAYOUT_LIMITS.count),
  /** Each column after, left to right, the same way; levels and drawers have one. */
  cols: z.array(Index.nullable()).min(1).max(PLACE_LAYOUT_LIMITS.side),
  /** Renumber them as they now stand, or keep the numbers and codes. */
  renumber: z.boolean(),
  /** The compartments' names after ("Drawer {n}"); the same by default, or the new kind's. */
  compartmentName: NamePattern.optional(),
  /** The compartments' kind after (another kind: every one; else the new ones). */
  compartmentKind: KIND_KEY.optional(),
  /** Where what is in the compartments taken out goes: one that stays (the furniture itself
   * by default). */
  contentsTo: z.uuid().optional(),
});
export type ChangeLayoutBody = z.infer<typeof ChangeLayoutBody>;

/** What a plain place takes to become furniture: from-template's, without what is the place's own
 * (id, parent, name, code) and what only racks take. A strict object, as it is. */
export const AddCompartmentsBody = FromTemplateBody.omit({
  id: true,
  parentId: true,
  name: true,
  code: true,
  units: true,
  numbering: true,
});
export type AddCompartmentsBody = z.infer<typeof AddCompartmentsBody>;

type Furniture = {
  place: PlaceRow;
  raw: Record<string, unknown>;
  layout: Stored;
  compartments: Compartment[];
  /** Its compartments in the trash on their own, with their cell (holes in the grid). */
  trashed: Compartment[];
  kinds: Map<string, string>;
  /** The furniture's own codes, sorted: `{parent}`. */
  own: string[];
};

/** The furniture and its live compartments (409 when the place has no layout). */
async function readFurniture(client: pg.ClientBase, place: PlaceRow): Promise<Furniture> {
  const { rows: me } = await client.query<{ layout: Record<string, unknown> | null }>(
    'SELECT layout FROM public.places WHERE id = $1',
    [place.id],
  );
  const raw = me[0]?.layout ?? null;
  const layout = raw ? layoutOf(raw) : null;
  if (!raw || !layout) throw conflict(NOT_FURNITURE);
  const grid = gridOf(layout);
  const { rows } = await client.query<{
    id: string;
    name: string;
    kind_key: string;
    cell: unknown;
  }>(
    `SELECT id, name, kind_key, cell FROM public.places
      WHERE parent_id = $1 AND deleted_at IS NULL AND cell IS NOT NULL
      ORDER BY sort, id FOR UPDATE`,
    [place.id],
  );
  const ids = rows.map((r) => r.id);
  const codes = await ownCodes(client, ids);
  const shorts = await shortIdsOf(client, ids);
  const compartments: Compartment[] = [];
  const kinds = new Map<string, string>();
  for (const r of rows) {
    const cell = parseCell(r.cell);
    if (!cell) continue;
    kinds.set(r.id, r.kind_key);
    compartments.push(
      compartmentOf(
        { id: r.id, name: r.name, cell },
        grid,
        codes.get(r.id) ?? [],
        shorts.get(r.id) ?? [],
      ),
    );
  }
  // The ones in the trash with a cell: each moves with its hole, and keeps its number taken.
  const { rows: gone } = await client.query<{ id: string; name: string; cell: unknown }>(
    `SELECT id, name, cell FROM public.places
      WHERE parent_id = $1 AND deleted_at IS NOT NULL AND cell IS NOT NULL
      ORDER BY sort, id FOR UPDATE`,
    [place.id],
  );
  const trashed = gone.flatMap((r) => {
    const cell = parseCell(r.cell);
    return cell ? [compartmentOf({ id: r.id, name: r.name, cell }, grid, [], [])] : [];
  });
  const own = (await ownCodes(client, [place.id])).get(place.id) ?? [];
  return { place, raw, layout, compartments, trashed, kinds, own };
}

async function shortIdsOf(client: pg.ClientBase, ids: readonly string[]) {
  const { rows } = await client.query<{ code: string; place_id: string; is_primary: boolean }>(
    `SELECT code, place_id, is_primary FROM public.short_ids
      WHERE place_id = ANY ($1::uuid[]) AND state = 'assigned' ORDER BY code`,
    [ids],
  );
  const out = new Map<string, ShortIdHold[]>();
  for (const r of rows) {
    out.set(r.place_id, [...(out.get(r.place_id) ?? []), { code: r.code, primary: r.is_primary }]);
  }
  return out;
}

/** The patterns the furniture was named and coded with, and its own code for `{parent}`: the
 * one its compartments' codes were made from, else its first. */
function patternsOf(f: Furniture): Patterns {
  const name = f.layout.compartmentName ?? DEFAULT_COMPARTMENT_NAMES[f.layout.kind];
  const code = f.layout.codePattern;
  const norm = (c: string) => legacyCodeOf(c);
  // #432: a name may use the furniture's code {parent} and its name {parent_name} too.
  const parentName = f.place.name;
  if (!code || !usesParent(code)) {
    return { name, code, parent: f.own[0] ?? null, parentName, norm };
  }
  const held = new Set(f.compartments.flatMap((c) => c.codes));
  const used = f.own.find((parent) =>
    f.compartments.some((c) => {
      const mine = positionCode({ name, code, parent, norm }, c);
      return mine !== null && held.has(mine);
    }),
  );
  return { name, code, parent: used ?? f.own[0] ?? null, parentName, norm };
}

// ---------------------------------------------------------------------------------------------
// The image: what a change writes, and its undo writes back
// ---------------------------------------------------------------------------------------------

type ImagePlace = { name: string; sort: number; cell: StoredCell | null; live: boolean };

export type Image = {
  layout: Record<string, unknown>;
  places: Record<string, ImagePlace>;
  /** Own codes on those places: code → place. */
  codes: Record<string, string>;
  /** Short IDs on those places: code → {place, primary}. */
  short_ids: Record<string, { place: string; primary: boolean }>;
  /** Things moved: id → place. */
  things: Record<string, string>;
  /** Places (not compartments) moved: id → parent. */
  children: Record<string, string>;
  /** The places' kinds, when the change may switch them (a layout change, #436); not on an
   * ImagePlace, so the events from before still read the same. */
  kinds?: Record<string, string>;
};

/** The image of the furniture as it is now, for `places`, `things` and `children`. `holes`:
 * compartments in the trash whose cell a change moves, as places only (their codes and short IDs
 * aren't the change's). */
async function imageNow(
  client: pg.ClientBase,
  furnitureId: string,
  places: readonly string[],
  things: readonly string[] = [],
  children: readonly string[] = [],
  opts: { kinds?: boolean; holes?: readonly string[] } = {},
): Promise<Image> {
  const holes = new Set(opts.holes ?? []);
  const { rows: f } = await client.query<{ layout: Record<string, unknown> | null }>(
    'SELECT layout FROM public.places WHERE id = $1',
    [furnitureId],
  );
  const { rows: ps } = await client.query<{
    id: string;
    name: string;
    sort: number;
    cell: StoredCell | null;
    live: boolean;
    parent_id: string | null;
    kind_key: string;
  }>(
    `SELECT id, name, sort, cell, deleted_at IS NULL AS live, parent_id, kind_key
       FROM public.places
      WHERE id = ANY ($1::uuid[])`,
    [[...places, ...holes]],
  );
  const image: Image = {
    layout: f[0]?.layout ?? {},
    places: {},
    codes: {},
    short_ids: {},
    things: {},
    children: {},
    ...(opts.kinds ? { kinds: {} } : {}),
  };
  for (const p of ps) {
    if (p.parent_id !== furnitureId) continue;
    image.places[p.id] = { name: p.name, sort: p.sort, cell: p.cell, live: p.live };
    if (image.kinds) image.kinds[p.id] = p.kind_key;
  }
  const ids = Object.keys(image.places).filter((id) => !holes.has(id));
  for (const [place, codes] of await ownCodes(client, ids)) {
    for (const code of codes) image.codes[code] = place;
  }
  for (const [place, held] of await shortIdsOf(client, ids)) {
    for (const s of held) image.short_ids[s.code] = { place, primary: s.primary };
  }
  if (things.length > 0) {
    const { rows } = await client.query<{ id: string; place_id: string | null }>(
      'SELECT id, place_id FROM public.things WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL',
      [things],
    );
    for (const r of rows) if (r.place_id) image.things[r.id] = r.place_id;
  }
  if (children.length > 0) {
    const { rows } = await client.query<{ id: string; parent_id: string | null }>(
      'SELECT id, parent_id FROM public.places WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL',
      [children],
    );
    for (const r of rows) if (r.parent_id) image.children[r.id] = r.parent_id;
  }
  return image;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

type Writer = {
  client: pg.ClientBase;
  locationId: string;
  furnitureId: string;
  userId: string | null;
  /** The kind a place the image makes gets (a split's new compartment). */
  kindOf: (id: string) => string;
  /** The trash batch for the places the image takes away (a new one by default). */
  batch?: string;
};

/** What applyImage moved, for each one's own history line. */
type Moved = { things: Relocation[]; places: PlaceRelocation[] };

/**
 * Writes `target` over `now` (both images of the same furniture): places brought back or made
 * first, then things and places moved, then places put in the trash, then codes and short IDs.
 * Returns what it moved, for their `thing.move` and `place.move` rows.
 */
async function applyImage(w: Writer, now: Image, target: Image): Promise<Moved> {
  const { client } = w;
  // A place back from the trash that has compartments of its own by now is no compartment here: it
  // comes back as a plain place inside, as a Restore brings it back (freeStrandedCells, #436). The
  // target says so too, for the event the caller records.
  const returning = Object.entries(target.places)
    .filter(([id, p]) => p.live && p.cell && now.places[id]?.live === false)
    .map(([id]) => id);
  if (returning.length > 0) {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM public.places WHERE id = ANY ($1::uuid[]) AND layout IS NOT NULL',
      [returning],
    );
    for (const { id } of rows) {
      const p = target.places[id];
      if (p) target.places[id] = { ...p, cell: null };
    }
  }
  if (!same(now.layout, target.layout)) {
    // A layout without a key is no layout (#436): the place Add compartments made furniture goes
    // back to a plain place, whose `layout` is NULL, not `{}` (imageNow reads NULL as `{}`).
    await client.query('UPDATE public.places SET layout = $2 WHERE id = $1', [
      w.furnitureId,
      Object.keys(target.layout).length === 0 ? null : JSON.stringify(target.layout),
    ]);
  }
  // Places that are live in the target: made, brought back, or changed.
  for (const [id, p] of Object.entries(target.places)) {
    const was = now.places[id];
    if (!was) {
      await client.query(
        `INSERT INTO public.places (id, location_id, parent_id, name, kind_key, sort, cell,
                                    created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          w.locationId,
          w.furnitureId,
          p.name,
          target.kinds?.[id] ?? w.kindOf(id),
          p.sort,
          p.cell ? JSON.stringify(p.cell) : null,
          w.userId,
        ],
      );
      continue;
    }
    if (!p.live) continue;
    if (same(was, p)) continue;
    await client.query(
      `UPDATE public.places SET name = $2, sort = $3, cell = $4,
              deleted_at = NULL, trash_batch_id = NULL
        WHERE id = $1`,
      [id, p.name, p.sort, p.cell ? JSON.stringify(p.cell) : null],
    );
  }
  // Kinds switched (a layout change), live or in the trash.
  for (const [id, kind] of Object.entries(target.kinds ?? {})) {
    if (!now.places[id] || now.kinds?.[id] === kind) continue;
    await client.query('UPDATE public.places SET kind_key = $2 WHERE id = $1', [id, kind]);
  }
  // Things and places moved.
  const things: Relocation[] = [];
  const thingIds = Object.keys({ ...now.things, ...target.things });
  if (thingIds.length > 0) {
    const { rows } = await client.query<{
      id: string;
      place_id: string | null;
      container_id: string | null;
    }>(
      'SELECT id, place_id, container_id FROM public.things WHERE id = ANY ($1::uuid[]) FOR UPDATE',
      [thingIds],
    );
    for (const r of rows) {
      const to = target.things[r.id];
      if (!to || to === r.place_id) continue;
      await client.query('UPDATE public.things SET place_id = $2 WHERE id = $1', [r.id, to]);
      things.push({
        id: r.id,
        before: { place_id: r.place_id, container_id: r.container_id },
        after: { place_id: to, container_id: r.container_id },
      });
    }
  }
  const places: PlaceRelocation[] = [];
  for (const [id, parent] of Object.entries(target.children)) {
    if (now.children[id] === parent) continue;
    await client.query('UPDATE public.places SET parent_id = $2 WHERE id = $1', [id, parent]);
    places.push({ id, before: now.children[id] ?? null, after: parent });
  }
  // Places the target has in the trash, or not at all (made by what is undone): one batch.
  const away = [
    ...Object.entries(target.places)
      .filter(([id, p]) => !p.live && now.places[id]?.live)
      .map(([id]) => id),
    ...Object.keys(now.places).filter((id) => !target.places[id] && now.places[id]?.live),
  ];
  if (away.length > 0) {
    await client.query(
      `UPDATE public.places SET deleted_at = now(), trash_batch_id = $2, cell = NULL
        WHERE id = ANY ($1::uuid[])`,
      [away, w.batch ?? newId()],
    );
  }
  for (const [id, p] of Object.entries(target.places)) {
    const was = now.places[id];
    if (!was || p.live || was.live || same(was, p)) continue;
    await client.query('UPDATE public.places SET name = $2, sort = $3, cell = $4 WHERE id = $1', [
      id,
      p.name,
      p.sort,
      p.cell ? JSON.stringify(p.cell) : null,
    ]);
  }
  // Own codes: gone, moved or new.
  const gone = Object.keys(now.codes).filter((code) => !(code in target.codes));
  if (gone.length > 0) {
    await client.query(
      `DELETE FROM public.legacy_codes
        WHERE location_id = $1 AND source = 'own' AND source_collection = ''
          AND code = ANY ($2::text[])`,
      [w.locationId, gone],
    );
  }
  for (const [code, place] of Object.entries(target.codes)) {
    const was = now.codes[code];
    if (was === place) continue;
    if (was) {
      await client.query(
        `UPDATE public.legacy_codes SET place_id = $3
          WHERE location_id = $1 AND source = 'own' AND source_collection = '' AND code = $2`,
        [w.locationId, code, place],
      );
    } else {
      await client.query(
        `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
         VALUES ($1, 'own', '', $2, $3)`,
        [w.locationId, code, place],
      );
    }
  }
  // Short IDs, through their door.
  const shortMoves = Object.entries(target.short_ids)
    .filter(([code, s]) => !same(now.short_ids[code] ?? null, s))
    .map(([code, s]) => ({ code, place_id: s.place, is_primary: s.primary }));
  if (shortMoves.length > 0) {
    await client.query('SELECT kept.move_compartment_short_ids($1, $2::jsonb)', [
      w.furnitureId,
      JSON.stringify(shortMoves),
    ]);
  }
  return { things, places };
}

/** Each thing and place moved gets its own line in its history. */
async function auditMoved(tx: Ctx['tx'], at: Parameters<typeof auditRelocations>[1], moved: Moved) {
  await auditRelocations(tx, at, moved.things);
  await auditPlaceRelocations(tx, at, moved.places);
}

/** 409 unless the image now is still the one an event left (the furniture's undo). */
function changedFields(now: Image, left: Image): string[] {
  const fields: string[] = [];
  if (!same(now.layout, left.layout)) fields.push('layout');
  for (const [id, p] of Object.entries(left.places)) {
    if (!same(now.places[id] ?? null, p)) fields.push('compartments');
  }
  if (!same(now.codes, left.codes)) fields.push('codes');
  if (!same(now.short_ids, left.short_ids)) fields.push('labels');
  for (const [id, place] of Object.entries(left.things)) {
    if (now.things[id] !== place) fields.push('contents');
  }
  for (const [id, parent] of Object.entries(left.children)) {
    if (now.children[id] !== parent) fields.push('contents');
  }
  for (const [id, kind] of Object.entries(left.kinds ?? {})) {
    if (now.kinds?.[id] !== kind) fields.push('compartments');
  }
  return [...new Set(fields)];
}

// ---------------------------------------------------------------------------------------------
// The three changes
// ---------------------------------------------------------------------------------------------

type Action =
  | 'place.add_compartments'
  | 'place.turn'
  | 'place.merge_compartments'
  | 'place.split'
  | 'place.change_layout';

async function begin(c: Ctx, id: string) {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  await lockTree(c.client, seen.locationId);
  const place = await requirePlace(c.client, id, { lock: true });
  const f = await readFurniture(c.client, place);
  const problem = coverageProblem(f.compartments, gridOf(f.layout));
  if (problem) {
    throw conflict('Its compartments no longer fill its grid: check the places inside it.');
  }
  return f;
}

/** The image of `list` (compartments after a change) written over `now`. */
function imageAfter(now: Image, list: readonly Compartment[], renumber: boolean): Image {
  const target: Image = structuredClone(now);
  for (const c of list) {
    const was = now.places[c.id];
    if (!was) continue;
    target.places[c.id] = {
      name: c.name,
      sort: renumber ? c.n - 1 : was.sort,
      cell: storedCellOf(c),
      live: true,
    };
  }
  const held = codesHeld(list);
  for (const code of Object.keys(target.codes)) if (!held.has(code)) delete target.codes[code];
  for (const [code, place] of held) target.codes[code] = place;
  return target;
}

/** Each hole moved: its compartment's cell in the trash where the change takes it, or none. */
function moveHoles(now: Image, target: Image, moves: readonly TrashedMove[]) {
  for (const m of moves) {
    const was = now.places[m.id];
    if (!was) continue;
    target.places[m.id] = { ...was, cell: m.to ? storedCellOf(m.to) : null, live: false };
  }
}

async function record(
  c: Ctx,
  place: PlaceRow,
  action: Action,
  before: Image,
  after: Image,
  what: Record<string, unknown>,
  moved: Moved,
) {
  const actor = actorOf(c.scope);
  await auditMoved(c.tx, { locationId: place.locationId, actor, requestId: c.requestId }, moved);
  await audited(c.tx, {
    locationId: place.locationId,
    actor,
    action,
    entity: { type: 'place', id: place.id },
    before: { furniture: before },
    after: { furniture: after, ...what },
    ...(moved.things.length > 0 ? { subjects: moved.things.map((m) => m.id) } : {}),
    requestId: c.requestId,
    undoableUntil: undoableUntil(),
  });
}

const writer = (c: Ctx, f: Furniture, kind: string, batch?: string): Writer => ({
  client: c.client,
  locationId: f.place.locationId,
  furnitureId: f.place.id,
  userId: c.scope.userId,
  kindOf: (id) => f.kinds.get(id) ?? kind,
  ...(batch ? { batch } : {}),
});

/** POST /api/v1/places/:id/turn → the furniture. */
export async function turnFurniture(c: Ctx, id: string, body: TurnBody): Promise<PlaceRow> {
  const f = await begin(c, id);
  if (!canTurn(f.layout)) {
    throw conflict('Only a grid that isn’t square can stand on its side.');
  }
  const patterns = patternsOf(f);
  const out = turnCompartments(
    f.compartments,
    f.layout,
    body.direction,
    body.renumber,
    patterns,
    f.trashed,
  );
  const ids = f.compartments.map((x) => x.id);
  const now = await imageNow(c.client, f.place.id, ids, [], [], {
    holes: out.trashed.map((x) => x.id),
  });
  const target = imageAfter(now, out.compartments, body.renumber);
  moveHoles(now, target, out.trashed);
  target.layout = { ...f.raw, orientation: out.orientation };
  const fresh = Object.keys(target.codes).filter((code) => !(code in now.codes));
  await checkAllCodes(c.client, f.place.locationId, fresh, ids);
  const moved = await applyImage(writer(c, f, 'cube'), now, target);
  await record(
    c,
    f.place,
    'place.turn',
    now,
    target,
    { turned: body.direction, renumbered: body.renumber },
    moved,
  );
  // Compartments renamed or moved: the things in them search and read by the new path.
  await enqueueReindex(c.jobs, c.client, f.place.locationId);
  return requirePlace(c.client, f.place.id);
}

const MERGE_HINTS: Record<string, string> = {
  fewer: 'Choose two or more compartments to merge.',
  unknown: 'Choose compartments of this furniture.',
  not_rectangle: 'Choose compartments side by side that make a rectangle.',
};

/** POST /api/v1/places/:id/merge-compartments → the furniture. */
export async function mergeFurnitureCompartments(
  c: Ctx,
  id: string,
  body: MergeCompartmentsBody,
): Promise<PlaceRow> {
  const f = await begin(c, id);
  const ids = [...new Set(body.compartmentIds.map((x) => x.toLowerCase()))];
  const problem = mergeProblem(f.compartments, ids);
  if (problem) throw invalid(MERGE_HINTS[problem] ?? MERGE_HINTS.unknown);
  const { survivor, absorbed } = mergeCompartments(f.compartments, ids);
  const gone = absorbed.map((x) => x.id);
  const { rows: things } = await c.client.query<{ id: string }>(
    `SELECT id FROM public.things WHERE place_id = ANY ($1::uuid[]) AND deleted_at IS NULL
      ORDER BY id FOR UPDATE`,
    [gone],
  );
  const { rows: children } = await c.client.query<{ id: string }>(
    `SELECT id FROM public.places
      WHERE parent_id = ANY ($1::uuid[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
    [gone],
  );
  const now = await imageNow(
    c.client,
    f.place.id,
    [survivor.id, ...gone],
    things.map((r) => r.id),
    children.map((r) => r.id),
  );
  const target = imageAfter(now, [survivor], false);
  for (const x of absorbed) {
    const was = now.places[x.id] as ImagePlace;
    target.places[x.id] = { ...was, cell: null, live: false };
    for (const s of x.shortIds) target.short_ids[s.code] = { place: survivor.id, primary: false };
    for (const p of x.parts) {
      for (const s of p.shortIds) target.short_ids[s.code] = { place: survivor.id, primary: false };
    }
  }
  for (const t of things) target.things[t.id] = survivor.id;
  for (const k of children) target.children[k.id] = survivor.id;
  const moved = await applyImage(writer(c, f, 'cube'), now, target);
  await record(
    c,
    f.place,
    'place.merge_compartments',
    now,
    target,
    { merged: [survivor.id, ...gone] },
    moved,
  );
  // Compartments renamed or moved: the things in them search and read by the new path.
  await enqueueReindex(c.jobs, c.client, f.place.locationId);
  return requirePlace(c.client, f.place.id);
}

/** POST /api/v1/places/:id/split-compartment → the furniture. */
export async function splitFurnitureCompartment(
  c: Ctx,
  id: string,
  body: SplitCompartmentBody,
): Promise<PlaceRow> {
  const f = await begin(c, id);
  const cid = body.compartmentId.toLowerCase();
  const one = f.compartments.find((x) => x.id === cid);
  if (!one) throw notFound();
  if (one.rows * one.cols < 2) throw conflict('This compartment is one cell already.');
  const grid = gridOf(f.layout);
  const { survivor, pieces } = splitCompartment(one, grid);
  const patterns = patternsOf(f);
  // A recorded part comes back as the same place while it is still in the trash here, unless it
  // took compartments of its own since: then its cell gets a new compartment.
  const wanted = pieces.flatMap((p) => (p.part ? [p.part.placeId] : []));
  const { rows: trashed } = await c.client.query<{ id: string }>(
    `SELECT id FROM public.places
      WHERE id = ANY ($1::uuid[]) AND parent_id = $2 AND deleted_at IS NOT NULL
        AND layout IS NULL FOR UPDATE`,
    [wanted, f.place.id],
  );
  const back = new Set(trashed.map((r) => r.id));
  const now = await imageNow(c.client, f.place.id, [one.id, ...back]);
  const target = imageAfter(now, [survivor], false);
  // The survivor keeps its own codes and short IDs; each piece takes its own back.
  for (const code of one.parts.flatMap((p) => p.codes)) delete target.codes[code];
  const fresh: { code: string; placeId: string }[] = [];
  const made = new Set<string>();
  for (const piece of pieces) {
    const part = piece.part;
    const placeId = part && back.has(part.placeId) ? part.placeId : newId();
    if (!back.has(placeId)) made.add(placeId);
    const name =
      (part?.name ?? '').trim() ||
      fillPattern(patterns.name ?? 'Cube {n}', {
        ...piece,
        parent: patterns.parent,
        parentName: patterns.parentName ?? null,
      }).trim();
    target.places[placeId] = {
      name,
      sort: now.places[placeId]?.sort ?? piece.n - 1,
      cell: { row: piece.row, col: piece.col, n: part?.n ?? piece.n },
      live: true,
    };
    // What it brought, as far as the merged compartment still holds it (a code removed since, or
    // an import's new short IDs, stay where they are).
    for (const code of part?.codes ?? [])
      if (now.codes[code] === one.id) target.codes[code] = placeId;
    if (!part) {
      const code = positionCode(patterns, piece);
      if (code && !(code in target.codes)) fresh.push({ code, placeId });
    }
    const held = (part?.shortIds ?? []).filter((s) => now.short_ids[s.code]?.place === one.id);
    // A place back from the trash can have a primary of its own by now (restored, labelled and
    // trashed again): that one stays primary, and the one coming back opens it too (#425).
    const hasPrimary = Object.values(now.short_ids).some((s) => s.place === placeId && s.primary);
    held.forEach((s, i) => {
      target.short_ids[s.code] = {
        place: placeId,
        primary: back.has(placeId) ? s.primary && !hasPrimary : i === 0,
      };
    });
  }
  // A cell nobody recorded gets its position's code only when that is free here and follows
  // the rule; otherwise none.
  for (const { code, placeId } of fresh) {
    const ok = await checkAllCodes(c.client, f.place.locationId, [code], [one.id]).then(
      () => true,
      () => false,
    );
    if (ok) target.codes[code] = placeId;
  }
  const kind = f.kinds.get(one.id) ?? 'cube';
  const moved = await applyImage(writer(c, f, kind), now, target);
  await record(c, f.place, 'place.split', now, target, { split: one.id, made: [...made] }, moved);
  // Compartments renamed or moved: the things in them search and read by the new path.
  await enqueueReindex(c.jobs, c.client, f.place.locationId);
  return requirePlace(c.client, f.place.id);
}

/** What a layout change can't do, in words (relayoutProblem); `tool`: in update_place's own
 * field names, which send counts, not maps. */
function relayoutHint(p: RelayoutProblem, tool = false): string {
  switch (p.reason) {
    case 'map':
      return tool
        ? `Check layout.${p.axis === 'rows' ? 'rows' : 'columns'}: how many it has after, 1 or more.`
        : `Check body.${p.axis}: each is a ${p.axis === 'rows' ? 'row' : 'column'} it has, in order, once, or null for a new one.`;
    case 'one_column':
      return 'Levels and drawers are one column: keep one, or choose cubes.';
    case 'size':
      return p.message;
    case 'nothing':
      return 'Nothing to change: it already has this layout.';
    case 'cut':
      return `Split ${p.name} first, or keep all its rows and columns.`;
    case 'contents':
      return tool
        ? 'Check layout.contents_to: choose a compartment of this furniture that stays.'
        : 'Check body.contentsTo: choose a compartment of this furniture that stays.';
  }
}

/** POST /api/v1/places/:id/change-layout → the furniture. */
export async function changeFurnitureLayout(
  c: Ctx,
  id: string,
  body: ChangeLayoutBody,
  /** `allowRemoval`: only the app's own route sends it. Without it (update_place's `layout`, MCP,
   * the assistant) a change that takes compartments out is refused before anything is written,
   * naming them, and hints use update_place's words: no tool puts anything in the Trash. A token
   * never takes compartments out, whatever the flag says. */
  opts: { allowRemoval?: boolean } = {},
): Promise<PlaceRow> {
  const tool = !opts.allowRemoval;
  const mayRemove = opts.allowRemoval === true && c.scope.tokenId === undefined;
  const f = await begin(c, id);
  const was = gridOf(f.layout);
  if (was.columns !== body.from.columns || was.rows !== body.from.rows) {
    throw conflict('It changed meanwhile: look at its compartments again.');
  }
  // The furniture itself is where contents go anyway: naming it is the default, not an error.
  const named = body.contentsTo?.toLowerCase();
  const contentsTo = named === f.place.id ? undefined : named;
  const change: LayoutChange = {
    kind: body.kind,
    rows: body.rows,
    cols: body.cols,
    ...(body.compartmentName ? { compartmentName: body.compartmentName } : {}),
    ...(body.compartmentKind ? { compartmentKind: body.compartmentKind } : {}),
    kinds: Object.fromEntries(f.kinds),
  };
  const problem = relayoutProblem(f.compartments, f.layout, change, contentsTo);
  if (problem) throw invalid(relayoutHint(problem, tool));
  const patterns = patternsOf(f);
  const out = relayoutCompartments(
    f.compartments,
    f.layout,
    change,
    body.renumber,
    patterns,
    f.trashed,
  );
  if (!mayRemove && out.removed.length > 0) {
    const names = [...out.removed].sort((x, y) => x.n - y.n).map((x) => x.name);
    const listed =
      names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    throw invalid(
      `Taking compartments out puts them in the Trash, so it is done on the furniture’s page in the app. This would take out ${listed}.`,
    );
  }
  if (out.namePattern && usesParent(out.namePattern) && !patterns.parent) {
    throw invalid('Give the furniture its own code: the compartments’ names use it.');
  }
  for (const x of [...out.kept, ...out.made]) {
    if (x.name.length === 0 || x.name.length > 120) {
      throw invalid(
        tool
          ? 'Check layout.compartment_name: each name is 1 to 120 characters.'
          : 'Check body.compartmentName: each name is 1 to 120 characters.',
      );
    }
  }
  // A kind no compartment has yet must be one of the account's (or built in).
  const known = new Set(f.kinds.values());
  const wanted = [...new Set(Object.values(out.kinds))].filter((k) => !known.has(k));
  if (wanted.length > 0) {
    const { rows: loc } = await c.client.query<{ owner_account_id: string }>(
      'SELECT owner_account_id FROM public.locations WHERE id = $1',
      [f.place.locationId],
    );
    for (const k of wanted) {
      await requireKind(c.client, loc[0]?.owner_account_id as string, k).catch(() => {
        throw invalid(`Check body.compartmentKind: there is no place kind "${k}".`);
      });
    }
  }

  // What the compartments taken out hold moves first, locked as a merge locks it.
  const removed = out.removed.map((x) => x.id);
  const { rows: things } = await c.client.query<{ id: string }>(
    `SELECT id FROM public.things WHERE place_id = ANY ($1::uuid[]) AND deleted_at IS NULL
      ORDER BY id FOR UPDATE`,
    [removed],
  );
  const { rows: children } = await c.client.query<{ id: string }>(
    `SELECT id FROM public.places
      WHERE parent_id = ANY ($1::uuid[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
    [removed],
  );
  const ids = f.compartments.map((x) => x.id);
  const now = await imageNow(
    c.client,
    f.place.id,
    ids,
    things.map((r) => r.id),
    children.map((r) => r.id),
    { kinds: true, holes: out.trashed.map((x) => x.id) },
  );
  const target = imageAfter(now, out.kept, body.renumber);
  moveHoles(now, target, out.trashed);
  const switched = body.kind !== f.layout.kind;
  const { kind: _k, across: _a, up: _u, count: _n, orientation: _o, ...rest } = f.raw;
  target.layout = {
    ...rest,
    ...out.layout,
    ...(switched || body.compartmentName ? { compartmentName: out.namePattern } : {}),
  };
  for (const x of out.removed) {
    target.places[x.id] = { ...(now.places[x.id] as ImagePlace), cell: null, live: false };
  }
  const to = contentsTo ?? f.place.id;
  for (const r of things) target.things[r.id] = to;
  for (const r of children) target.children[r.id] = to;
  const lenient: { code: string; placeId: string }[] = [];
  for (const m of out.made) {
    target.places[m.id] = { name: m.name, sort: m.n - 1, cell: storedCellOf(m), live: true };
    for (const code of m.codes) {
      // Keep the codes: a new compartment's position code only when it is free here (as Split).
      if (body.renumber || now.codes[code]) target.codes[code] = m.id;
      else lenient.push({ code, placeId: m.id });
    }
  }
  target.kinds = { ...(now.kinds ?? {}), ...out.kinds };
  // Renumber: every new code is checked, and a conflict writes nothing.
  const fresh = Object.keys(target.codes).filter((code) => !(code in now.codes));
  await checkAllCodes(c.client, f.place.locationId, fresh, ids);
  for (const { code, placeId } of lenient) {
    const free = await checkAllCodes(c.client, f.place.locationId, [code], ids).then(
      () => true,
      () => false,
    );
    if (free) target.codes[code] = placeId;
  }
  // The codes the compartments taken out give up, for a Restore from the Trash (D418's way).
  const freed: FreedCodes = {};
  for (const [code, place] of Object.entries(now.codes)) {
    if (!removed.includes(place) || code in target.codes) continue;
    freed[place] = [...(freed[place] ?? []), code].sort();
  }
  const batch = newId();
  const kind = Object.values(out.kinds)[0] ?? 'cube';
  const moved = await applyImage(writer(c, f, kind, batch), now, target);
  await record(
    c,
    f.place,
    'place.change_layout',
    now,
    target,
    {
      layout_changed: { kind: body.kind, rows: out.grid.rows, cols: out.grid.columns },
      renumbered: body.renumber,
      made: out.made.map((x) => x.id),
      removed: [...removed].sort(),
      ...(removed.length > 0 ? { removed_batch: batch } : {}),
      ...(Object.keys(freed).length > 0 ? { freed_codes: freed } : {}),
      ...(contentsTo && removed.length > 0 ? { contents_to: contentsTo } : {}),
    },
    moved,
  );
  // Compartments made, renamed or taken out: the things in them search and read by the new path.
  await enqueueReindex(c.jobs, c.client, f.place.locationId);
  return requirePlace(c.client, f.place.id);
}

/**
 * The first steps of a change to a place that is not furniture yet: who may (a member and up,
 * `things.edit`, as `begin`). It takes no lock: a body that is invalid is refused before the
 * place tree's lock is taken, as from-template does.
 */
async function beginPlain(c: Ctx, id: string): Promise<PlaceRow> {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  return seen;
}

/**
 * POST /api/v1/places/:id/add-compartments → the place, now with compartments (#436).
 *
 * A plain place becomes furniture: `body.template` gives the layout, the compartments' kind and
 * default patterns; the place keeps its name, kind, codes and `child_order`, and what is in it. A
 * compartment's `{parent}` is the place's first own code. Compartments go after the last live
 * child in Custom order (so they sort after what is there), from 0 in A to Z. Nothing else is
 * adopted: places that were inside stay plain children.
 *
 * Checked before anything is written: who may; whether the place can take them (409 with the
 * offer's sentence); the template; the body (planCompartments); the compartments' kind; their
 * codes (400 rule or duplicate, 409 taken: nothing written).
 *
 * Unlike from-template, a code taken meanwhile by a writer outside the tree's lock is not caught
 * with a savepoint (applyImage doesn't, as for Turn and Change layout): the unique violation on
 * `legacy_codes`' primary key answers 404 (http/errors.ts maps a primary key to not found), and
 * nothing is written, as the transaction rolls back.
 */
export async function addCompartments(
  c: Ctx,
  id: string,
  body: AddCompartmentsBody,
): Promise<PlaceRow> {
  const seen = await beginPlain(c, id);
  const { locationId } = seen;
  const refuse = (offer: AddCompartmentsOffer) => {
    if (!offer.ok) throw new AppError('conflict', 409, offer.problem, { problem: offer.key });
    return offer.parentCode;
  };
  const parentCode = refuse(await addCompartmentsOffer(c.client, seen));
  const found = await sourceOf(c.client, locationId, body.template);
  if (isRackLayout(found.layout)) {
    throw refusedPlan('Check body.template: racks have units, not compartments.', 'rack_template');
  }
  // Furniture always names its compartments' kind (compartmentsRule).
  const source = {
    ...found,
    layout: found.layout as PlaceLayout,
    compartmentKindKey: found.compartmentKindKey as string,
  };
  const planFor = (parent: string | null, parentName: string) =>
    planCompartments({
      layout: source.layout,
      count: body.count,
      orientation: body.orientation,
      compartmentName: body.compartmentName,
      codePattern: body.codePattern,
      parent,
      parentName,
      defaults: { compartmentName: source.compartmentName, codePattern: source.codePattern },
    });
  const early = planFor(parentCode, seen.name);
  const { rows: loc } = await c.client.query<{ owner_account_id: string }>(
    'SELECT owner_account_id FROM public.locations WHERE id = $1',
    [locationId],
  );
  const accountId = loc[0]?.owner_account_id;
  if (!accountId) throw notFound();
  await checkKinds(c.client, accountId, [source.compartmentKindKey]);

  // Everything above is refused without the lock; under it the place is judged again, and
  // planned again if its first code or its name changed meanwhile (`{parent}` and
  // `{parent_name}` are read under the lock, and so is the 120-character check on the names).
  await lockTree(c.client, locationId);
  const place = await requirePlace(c.client, id, { lock: true });
  const parentNow = refuse(await addCompartmentsOffer(c.client, place));
  const plan =
    parentNow === parentCode && place.name === seen.name ? early : planFor(parentNow, place.name);

  const codes = plan.cells.flatMap((x) => (x.code ? [x.code] : []));
  await checkAllCodes(c.client, locationId, codes);

  // A child in the trash that still has a cell is one an older Move or merge left behind (#756
  // clears it now): read as a hole, it would sit in the new grid and count in its numbers. Its
  // cell is cleared; Undo doesn't put it back, as a Restore would give it none anyway. The
  // clearing is not part of the event's image or audit diff: the row is in the Trash and belongs
  // to other furniture.
  await c.client.query(
    `UPDATE public.places SET cell = NULL
      WHERE parent_id = $1 AND deleted_at IS NOT NULL AND cell IS NOT NULL`,
    [id],
  );

  // After the last live child in Custom order; A to Z counts from 0 and is left as it is.
  let basis = 0;
  if (place.childOrder === 'custom') {
    const { rows } = await c.client.query<{ basis: number | string }>(
      `SELECT coalesce(max(sort) + 1, 0) AS basis FROM public.places
        WHERE parent_id = $1 AND deleted_at IS NULL`,
      [id],
    );
    basis = Number(rows[0]?.basis ?? 0);
  }

  const ids = plan.cells.map((x) => x.id);
  const before = await imageNow(c.client, id, [], [], [], { kinds: true });
  const target: Image = structuredClone(before);
  target.layout = {
    ...plan.layout,
    orientation: plan.orientation,
    compartmentName: plan.namePattern,
    codePattern: plan.codePattern,
    ...(source.templateId ? { templateId: source.templateId } : {}),
  };
  target.kinds = {};
  for (const x of plan.cells) {
    target.places[x.id] = {
      name: x.name,
      sort: basis + x.n - 1,
      cell: { row: x.row, col: x.col },
      live: true,
    };
    target.kinds[x.id] = source.compartmentKindKey;
    if (x.code) target.codes[x.code] = x.id;
  }
  const moved = await applyImage(
    {
      client: c.client,
      locationId,
      furnitureId: id,
      userId: c.scope.userId,
      kindOf: () => source.compartmentKindKey,
    },
    before,
    target,
  );
  const after = await imageNow(c.client, id, ids, [], [], { kinds: true });
  await record(
    c,
    place,
    'place.add_compartments',
    before,
    after,
    { template: source.ref, compartments: ids, compartment_codes: codes },
    moved,
  );
  await enqueueReindex(c.jobs, c.client, locationId);
  return requirePlace(c.client, id);
}

// ---------------------------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------------------------

const isImage = (v: unknown): v is Image =>
  !!v &&
  typeof v === 'object' &&
  'places' in v &&
  'codes' in v &&
  'short_ids' in v &&
  'layout' in v;

/**
 * Undo of a turn, a merge, a split or a layout change: refused (409 `changed_since`) unless the
 * furniture, the compartments it changed (and their kinds, when it recorded them), their codes
 * and short IDs and the things it moved are all still as it left them, a code it freed is free
 * still, and a compartment it made holds nothing it didn't bring; then the image before is
 * written back, with the reverse audited under the same action. The places it made go to the
 * trash; the ones it took out come back with their codes and contents.
 */
export async function undoFurniture(
  args: UndoArgs,
  opts: {
    /** The compartments the undo puts in the trash give up their codes, which the undo's own
     * event records (`removed_batch`, `freed_codes`) so a Restore takes them back. */
    recordFreedCodes?: boolean;
    /** A check that runs before the image is compared, so its refusal names its own field. */
    first?: (client: pg.ClientBase) => Promise<void>;
    /** Further checks that run once the image has been compared, before anything is written. */
    check?: (client: pg.ClientBase) => Promise<void>;
  } = {},
): Promise<void> {
  const { client, event } = args;
  const id = event.entityId;
  const change = event.diff.furniture;
  if (event.entityType !== 'place' || !id || !change) throw notUndoable();
  const before = change.before;
  const after = change.after;
  if (!isImage(before) || !isImage(after)) throw notUndoable();
  requireCan(args.role, 'things.edit');
  await lockTree(client, event.locationId);
  const place = await requirePlace(client, id, { trashed: 'any', lock: true }).catch(() => null);
  if (!place || place.locationId !== event.locationId) {
    throw conflict("Can't undo: that furniture no longer exists.");
  }
  if (place.deletedAt) throw undoConflict(['deleted_at']);
  await opts.first?.(client);
  // A compartment in the trash both before and after is one whose hole the change moved: its
  // cell goes back, unless it is gone for good since (nothing to put back).
  const holes = Object.keys(after.places).filter(
    (x) => before.places[x]?.live === false && after.places[x]?.live === false,
  );
  const ids = [...new Set([...Object.keys(before.places), ...Object.keys(after.places)])].filter(
    (x) => !holes.includes(x),
  );
  const things = [...new Set([...Object.keys(before.things), ...Object.keys(after.things)])];
  const children = [...new Set([...Object.keys(before.children), ...Object.keys(after.children)])];
  const now = await imageNow(client, id, ids, things, children, {
    kinds: !!after.kinds,
    holes,
  });
  for (const x of holes) {
    if (now.places[x]) continue;
    delete before.places[x];
    delete after.places[x];
    if (before.kinds) delete before.kinds[x];
    if (after.kinds) delete after.kinds[x];
  }
  const changed = changedFields(now, after);
  if (changed.length > 0) {
    throw undoConflict(
      changed,
      await lastChangedBy(client, event.locationId, { type: 'place', id }, event.at),
    );
  }
  // What it put back must be free again: a code given to something else here since.
  const back = Object.keys(before.codes).filter((code) => !(code in now.codes));
  if (back.length > 0) {
    const { rows } = await client.query<{ code: string }>(
      `SELECT code FROM public.legacy_codes WHERE location_id = $1 AND code = ANY ($2::text[])`,
      [event.locationId, back],
    );
    if (rows.length > 0) throw undoConflict(['codes']);
  }
  // A place the undo puts in the trash must hold nothing it didn't bring: a thing or a place put
  // in a split's piece since would be left live inside the trash (as undoFurnitureCreate refuses).
  const away = ids.filter((x) => now.places[x]?.live && !before.places[x]?.live);
  if (away.length > 0) {
    const { rows: holds } = await client.query<{ n: number }>(
      `SELECT ((SELECT count(*) FROM public.things t
                 WHERE t.place_id = ANY ($1::uuid[]) AND t.deleted_at IS NULL
                   AND NOT (t.id = ANY ($2::uuid[])))
             + (SELECT count(*) FROM public.places k
                 WHERE k.parent_id = ANY ($1::uuid[]) AND k.deleted_at IS NULL
                   AND NOT (k.id = ANY ($1::uuid[])) AND NOT (k.id = ANY ($3::uuid[]))))::int AS n`,
      [away, Object.keys(before.things), Object.keys(before.children)],
    );
    if ((holds[0]?.n ?? 0) > 0) throw undoConflict(['contents']);
  }
  await opts.check?.(client);
  const { rows: kinds } = await client.query<{ id: string; kind_key: string }>(
    'SELECT id, kind_key FROM public.places WHERE id = ANY ($1::uuid[])',
    [ids],
  );
  const kindOf = new Map(kinds.map((k) => [k.id, k.kind_key]));
  // The codes of the compartments going to the trash, read before applyImage deletes them.
  // The same set applyImage deletes (`gone`: a code the target doesn't hold). `code in
  // before.codes` is not redundant for undoFurniture in general: a place that is in the trash in
  // `before` keeps a code `before` holds. For Add compartments `before` has no places, so it
  // never applies there.
  // Only when it takes something out: an undo that only brings compartments back records none.
  const batch = opts.recordFreedCodes && away.length > 0 ? newId() : undefined;
  const freed: FreedCodes = {};
  if (batch) {
    for (const [code, place] of Object.entries(now.codes)) {
      if (before.places[place]?.live || !now.places[place]?.live || code in before.codes) continue;
      freed[place] = [...(freed[place] ?? []), code].sort();
    }
  }
  const moved = await applyImage(
    {
      client,
      locationId: event.locationId,
      furnitureId: id,
      userId: args.scope.userId,
      kindOf: (x) => kindOf.get(x) ?? 'cube',
      ...(batch ? { batch } : {}),
    },
    now,
    before,
  );
  await auditMoved(
    args.tx,
    { locationId: event.locationId, actor: actorOf(args.scope), requestId: args.requestId },
    moved,
  );
  await args.audit({
    action: event.action,
    entity: { type: 'place', id },
    before: { furniture: now },
    after: {
      furniture: before,
      ...(batch ? { removed_batch: batch } : {}),
      ...(Object.keys(freed).length > 0 ? { freed_codes: freed } : {}),
    },
    ...(moved.things.length > 0 ? { subjects: moved.things.map((m) => m.id) } : {}),
  });
  await enqueueReindex(args.deps.jobs, client, event.locationId);
}

/**
 * Undo of Add compartments (#436): the compartments go to the trash, as one batch with their
 * cell cleared and their codes freed, and the layout goes back to none (NULL). Refused (409
 * `changed_since`) once anything about them changed: a thing or a place in one, a rename, a code,
 * a label, a new order, or the furniture turned, merged, split or given another layout
 * (undoFurniture's comparison, and the events for a change that was put back). The place, its
 * codes and what is in it stay, and renaming or moving the place doesn't count. A later event on
 * a compartment (an icon, a photo) is a change the image doesn't hold, so it refuses too, as
 * undoFurnitureCreate does.
 */
export async function undoAddCompartments(args: UndoArgs): Promise<void> {
  const made = args.event.diff.compartments?.after;
  if (!Array.isArray(made)) throw notUndoable();
  const ids = made.filter((x): x is string => typeof x === 'string');
  await undoFurniture(args, {
    recordFreedCodes: true,
    first: async (client) => {
      // The furniture turned, merged, split or given another layout since, even if it was put back
      // so the image looks as it did: the comparison can't see that, the events can.
      const { rows: reshaped } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.audit_events e
          WHERE e.location_id = $1 AND e.entity_type = 'place' AND e.entity_id = $2
            AND e.action IN ('place.turn', 'place.merge_compartments', 'place.split',
                             'place.change_layout')
            AND e.at > $3`,
        [args.event.locationId, args.event.entityId, args.event.at],
      );
      if ((reshaped[0]?.n ?? 0) > 0) {
        throw undoConflict(
          ['layout'],
          await lastChangedBy(
            client,
            args.event.locationId,
            { type: 'place', id: args.event.entityId as string },
            args.event.at,
          ),
        );
      }
    },
    check: async (client) => {
      const { rows: later } = await client.query<{ entity_id: string }>(
        `SELECT e.entity_id FROM public.audit_events e
          WHERE e.location_id = $1 AND e.entity_type = 'place'
            AND e.entity_id = ANY ($2::uuid[]) AND e.at > $3
          ORDER BY e.at DESC LIMIT 1`,
        [args.event.locationId, ids, args.event.at],
      );
      const changed = later[0]?.entity_id;
      if (changed) {
        throw undoConflict(
          ['compartments'],
          await lastChangedBy(
            client,
            args.event.locationId,
            { type: 'place', id: changed },
            args.event.at,
          ),
        );
      }
    },
  });
}
