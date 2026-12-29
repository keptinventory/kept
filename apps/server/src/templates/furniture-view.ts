import {
  type CompartmentsProblem,
  canTurn,
  compartmentOf,
  type FurnitureLayout,
  gridOf,
  PLACE_LAYOUT_KINDS,
  PLACE_ORIENTATIONS,
  parseCell,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import type { PlaceRow } from '../places/view.js';

// What a furniture place's page shows of its compartments (#238; PlaceView.furniture), the
// stored layout read back, and which places are its compartments (a trash takes them, #445). Apart from furniture.ts, which writes them, so places/view.ts can use
// it without importing the places service back.

/** Furniture's layout as stored (place-templates.ts `stands`). */
export type Stored = FurnitureLayout & {
  compartmentName: string | null;
  codePattern: string | null;
};

const Layout = z
  .object({
    kind: z.enum(PLACE_LAYOUT_KINDS),
    across: z.number().int().optional(),
    up: z.number().int().optional(),
    count: z.number().int().optional(),
    orientation: z.enum(PLACE_ORIENTATIONS).optional(),
    compartmentName: z.string().nullable().optional(),
    codePattern: z.string().nullable().optional(),
  })
  .passthrough();

/** A stored layout read back, or null. */
export function layoutOf(raw: unknown): Stored | null {
  const p = Layout.safeParse(raw);
  if (!p.success) return null;
  const v = p.data;
  const orientation = v.orientation ?? 'upright';
  const names = { compartmentName: v.compartmentName ?? null, codePattern: v.codePattern ?? null };
  if (v.kind === 'grid') {
    if (!v.across || !v.up) return null;
    return { kind: 'grid', across: v.across, up: v.up, orientation, ...names };
  }
  if (!v.count) return null;
  return { kind: v.kind, count: v.count, orientation, ...names };
}

/**
 * The ids of a place's live compartments, as its page shows them (furnitureViewOf): its child
 * places with a cell, when it has a layout. A place added to the furniture by hand has no cell,
 * so it isn't one. Empty for a place that isn't furniture.
 */
export async function compartmentIdsOf(client: pg.ClientBase, placeId: string): Promise<string[]> {
  const { rows: me } = await client.query<{ layout: unknown }>(
    'SELECT layout FROM public.places WHERE id = $1',
    [placeId],
  );
  if (!layoutOf(me[0]?.layout ?? null)) return [];
  const { rows } = await client.query<{ id: string; cell: unknown }>(
    `SELECT id, cell FROM public.places
      WHERE parent_id = $1 AND deleted_at IS NULL AND cell IS NOT NULL`,
    [placeId],
  );
  return rows.filter((r) => parseCell(r.cell)).map((r) => r.id);
}

/** The own codes on these places, sorted, by place. */
export async function ownCodes(client: pg.ClientBase, ids: readonly string[]) {
  const { rows } = await client.query<{ code: string; place_id: string }>(
    `SELECT code, place_id FROM public.legacy_codes
      WHERE place_id = ANY ($1::uuid[]) AND source = 'own' AND source_collection = ''
      ORDER BY code`,
    [ids],
  );
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.place_id, [...(out.get(r.place_id) ?? []), r.code]);
  return out;
}

export const FurnitureViewSchema = z.object({
  layout: z.object({
    kind: z.enum(PLACE_LAYOUT_KINDS),
    across: z.number().int().optional(),
    up: z.number().int().optional(),
    count: z.number().int().optional(),
    orientation: z.enum(PLACE_ORIENTATIONS),
  }),
  /** The grid as it stands. */
  columns: z.number().int(),
  rows: z.number().int(),
  canTurn: z.boolean(),
  compartmentName: z.string().nullable(),
  codePattern: z.string().nullable(),
  compartments: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      n: z.number().int(),
      row: z.number().int(),
      col: z.number().int(),
      rows: z.number().int(),
      cols: z.number().int(),
      shortCode: z.string().nullable(),
      /** Its first own code, if any. */
      code: z.string().nullable(),
      things: z.number().int(),
      /** Its live child places (#436: what a layout change would move out of it). */
      places: z.number().int(),
    }),
  ),
  /** Its compartments in the trash on their own (#436): their numbers, which Keep the codes
   * numbers new ones after. */
  trashed: z.array(z.object({ id: z.uuid(), n: z.number().int() })),
});
export type FurnitureView = z.infer<typeof FurnitureViewSchema>;

/** A place's compartments as its page shows them, or null for a place with no layout. */
export async function furnitureViewOf(
  client: pg.ClientBase,
  placeId: string,
): Promise<FurnitureView | null> {
  const { rows: me } = await client.query<{ layout: unknown }>(
    'SELECT layout FROM public.places WHERE id = $1',
    [placeId],
  );
  const layout = layoutOf(me[0]?.layout ?? null);
  if (!layout) return null;
  const grid = gridOf(layout);
  const { rows } = await client.query<{
    id: string;
    name: string;
    cell: unknown;
    short_code: string | null;
    things: number;
    places: number;
  }>(
    `SELECT p.id, p.name, p.cell,
            (SELECT s.code FROM public.short_ids s
              WHERE s.place_id = p.id AND s.is_primary AND s.state = 'assigned' LIMIT 1)
              AS short_code,
            (SELECT count(*) FROM public.things t
              WHERE t.place_id = p.id AND t.deleted_at IS NULL)::int AS things,
            (SELECT count(*) FROM public.places k
              WHERE k.parent_id = p.id AND k.deleted_at IS NULL)::int AS places
       FROM public.places p
      WHERE p.parent_id = $1 AND p.deleted_at IS NULL AND p.cell IS NOT NULL
      ORDER BY p.sort, p.id`,
    [placeId],
  );
  const codes = await ownCodes(
    client,
    rows.map((r) => r.id),
  );
  const compartments: FurnitureView['compartments'] = [];
  for (const r of rows) {
    const cell = parseCell(r.cell);
    if (!cell) continue;
    const c = compartmentOf({ id: r.id, name: r.name, cell }, grid, codes.get(r.id) ?? [], []);
    compartments.push({
      id: r.id,
      name: r.name,
      n: c.n,
      row: c.row,
      col: c.col,
      rows: c.rows,
      cols: c.cols,
      shortCode: r.short_code,
      code: c.codes[0] ?? null,
      things: r.things,
      places: r.places,
    });
  }
  const { rows: gone } = await client.query<{ id: string; name: string; cell: unknown }>(
    `SELECT id, name, cell FROM public.places
      WHERE parent_id = $1 AND deleted_at IS NOT NULL AND cell IS NOT NULL
      ORDER BY sort, id`,
    [placeId],
  );
  const trashed = gone.flatMap((r) => {
    const cell = parseCell(r.cell);
    if (!cell) return [];
    const c = compartmentOf({ id: r.id, name: r.name, cell }, grid, [], []);
    return [{ id: r.id, n: Math.max(c.n, ...c.parts.map((p) => p.n)) }];
  });
  const { compartmentName, codePattern, orientation, ...size } = layout;
  return {
    layout: { ...size, orientation },
    columns: grid.columns,
    rows: grid.rows,
    canTurn: canTurn(layout),
    compartmentName,
    codePattern,
    compartments: compartments.sort((a, b) => a.n - b.n),
    trashed,
  };
}

export type AddCompartmentsOffer =
  | { ok: true; parentCode: string | null }
  /** `problem`: the sentence (the 409's `hint`); `key`: the same, stable (its `problem`, #759). */
  | { ok: false; problem: string; key: CompartmentsProblem };

/** Each refusal's stable key, the error body's `problem` (#759). */
const PROBLEM_KEYS = {
  unplaced: 'unplaced',
  floor: 'floor',
  room: 'room',
  rack: 'rack',
  furniture: 'furniture',
  compartment: 'compartment',
  holdsCompartments: 'holds_compartments',
} as const satisfies Record<keyof typeof ADD_COMPARTMENTS_PROBLEMS, CompartmentsProblem>;

/** Why a place can't take compartments, in the sentences the route answers with (409). */
export const ADD_COMPARTMENTS_PROBLEMS = {
  unplaced: 'The Unplaced area can’t take compartments: it is where things wait for a place.',
  floor: 'A floor can’t take compartments: add a room or a piece of furniture to it instead.',
  room: 'A room can’t take compartments: if this is furniture, change its kind first.',
  rack: 'This place is a rack: it has units, not compartments.',
  furniture: 'This place already has compartments: change its layout instead.',
  compartment:
    'A compartment can’t have compartments of its own: add them to the furniture or to a place inside it.',
  holdsCompartments:
    'This place holds compartments of another piece of furniture: move them out first.',
} as const;

/**
 * Whether a place can be made into furniture (#436): a plain place can; the Unplaced area, a floor,
 * a place of the kind Room, a rack, furniture, a compartment and a place that still holds another
 * furniture's compartments (one moved or merged in before #756, when a Move or merge kept the
 * cell) can't. `parentCode` is its first own code (`{parent}`).
 * Judged on the stored layout as it is, not `layoutOf`: that reads a rack as no layout.
 */
export async function addCompartmentsOffer(
  client: pg.ClientBase,
  place: Pick<PlaceRow, 'id' | 'isUnplaced' | 'kindKey'>,
): Promise<AddCompartmentsOffer> {
  const no = (problem: keyof typeof ADD_COMPARTMENTS_PROBLEMS): AddCompartmentsOffer => ({
    ok: false,
    problem: ADD_COMPARTMENTS_PROBLEMS[problem],
    key: PROBLEM_KEYS[problem],
  });
  if (place.isUnplaced) return no('unplaced');
  if (place.kindKey === 'floor') return no('floor');
  // By its kind only: the map draws every top-level place as a room, a cupboard included.
  if (place.kindKey === 'room') return no('room');
  // The layout is read again with what the place holds, in one statement: `place` may be from before
  // someone else added compartments, and those would pass for another furniture's.
  // `held`: a compartment moved or merged in before #756, when a Move or merge kept the cell, still
  // has it (a move clears it now, old rows are not cleaned up): it would overlap the new grid.
  const { rows } = await client.query<{
    layout: { kind?: unknown } | null;
    is_compartment: boolean;
    held: number;
  }>(
    `SELECT me.layout,
            (me.cell IS NOT NULL AND parent.layout IS NOT NULL) AS is_compartment,
            (SELECT count(*)::int FROM public.places child
              WHERE child.parent_id = me.id AND child.deleted_at IS NULL
                AND child.cell IS NOT NULL) AS held
       FROM public.places me
       LEFT JOIN public.places parent ON parent.id = me.parent_id
      WHERE me.id = $1`,
    [place.id],
  );
  const now = rows[0];
  if (now?.layout) return no(now.layout.kind === 'rack' ? 'rack' : 'furniture');
  if (now?.is_compartment) return no('compartment');
  if ((now?.held ?? 0) > 0) return no('holdsCompartments');
  return { ok: true, parentCode: (await ownCodes(client, [place.id])).get(place.id)?.[0] ?? null };
}
