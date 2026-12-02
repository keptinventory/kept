import {
  type Box,
  CUBE_GRID,
  compartmentInside,
  cubeShelfOutside,
  type FitAnswer,
  type FurnitureShape,
  mapModel,
  parseBox,
  readSize,
  SIDES,
  SIZE_MM,
  type Size,
  shapeOfLayout,
  sizedOf,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { invalid } from '../http/errors.js';
import { layoutOf } from '../templates/furniture-view.js';

// Real sizes as readers see them (#484, packages/shared sizes.ts): the shapes the views answer
// with, and a place's inside, its own or the one its furniture gives it.
//
// A compartment's inside, when nobody gave it one, comes from its furniture's outside: the
// furniture's own size, else the size its map shape is drawn at (a cube shelf, a bookcase or a
// shelving unit with its numbers), else, for a grid with no shape stored, the cube shelf the map
// draws for it. Any other shape (a chest drawn from the catalogue, a wardrobe) gives none: its
// catalogue size is a stand-in, not the furniture's.

/** One box of a size (#484): width, depth and height in whole millimetres, all three. */
const SizeBox = z.strictObject({
  w: z.number().int().min(SIZE_MM.min).max(SIZE_MM.max),
  d: z.number().int().min(SIZE_MM.min).max(SIZE_MM.max),
  h: z.number().int().min(SIZE_MM.min).max(SIZE_MM.max),
});

/**
 * A real size as a thing or place takes it (#484, packages/shared sizes.ts): its `outside` and
 * its `inside`, each all three sides or none. A size with neither is no size: stored as null.
 */
export const SizeBody = z
  .strictObject({ outside: SizeBox.optional(), inside: SizeBox.optional() })
  .nullable()
  .transform((s) => (s && (s.outside || s.inside) ? s : null));

export const BoxSchema = z.object({
  w: z.number().int(),
  d: z.number().int(),
  h: z.number().int(),
});

export const SizeSchema = z.object({
  outside: BoxSchema.optional(),
  inside: BoxSchema.optional(),
});

const Over = z.object({
  w: z.number().int().optional(),
  d: z.number().int().optional(),
  h: z.number().int().optional(),
});

/** fitOf's answer as the API carries it. */
export const FitSchema = z.union([
  z.object({ fits: z.literal(true), turned: z.boolean() }),
  z.object({ fits: z.literal(false), turned: z.boolean(), over: Over }),
]);

/** A place's inside and where it came from: its own, or its furniture's outside. */
export const PlaceInsideSchema = z.object({
  box: BoxSchema,
  from: z.enum(['own', 'furniture']),
  /** The furniture it came from, when it did. */
  furniture: z.object({ id: z.uuid(), name: z.string() }).nullable(),
});
export type PlaceInside = z.infer<typeof PlaceInsideSchema>;

/** A stored size for a view (null: none). */
export const sizeForView = (raw: unknown): Size | null => readSize(raw);

/** FitAnswer, with `over` keeping only the sides that are too big. */
export function fitForView(a: FitAnswer | null): z.infer<typeof FitSchema> | null {
  if (!a) return null;
  if (a.fits) return a;
  const over: Partial<Record<(typeof SIDES)[number], number>> = {};
  for (const s of SIDES) if (a.over[s] !== undefined) over[s] = a.over[s];
  return { fits: false, turned: a.turned, over };
}

/** The outside a map shape is drawn at, when it carries the furniture's own numbers. */
function shapeOutside(model: string | null, grid: { columns: number; rows: number } | null) {
  if (model) {
    if (!sizedOf(model)) return null;
    const m = mapModel(model as Parameters<typeof mapModel>[0]);
    return parseBox({
      w: Math.round(m.w * 1000),
      d: Math.round(m.d * 1000),
      h: Math.round((m.h ?? 0) * 1000),
    });
  }
  if (!grid || grid.columns > CUBE_GRID.max || grid.rows > CUBE_GRID.max) return null;
  return cubeShelfOutside(grid.columns, grid.rows);
}

type FurnitureRow = {
  size: unknown;
  cell: unknown;
  f_id: string | null;
  f_name: string | null;
  f_layout: unknown;
  f_size: unknown;
  f_model: string | null;
  f_node: boolean;
};

/**
 * Where a furniture's outside comes from, and its compartments' grid: its own size, else its map
 * shape's numbers. Null when it has neither.
 */
export function furnitureOutside(
  layout: unknown,
  size: unknown,
  model: string | null,
  hasNode: boolean,
): {
  outside: Box;
  layout: NonNullable<ReturnType<typeof layoutOf>>;
  shape: FurnitureShape;
} | null {
  const l = layoutOf(layout);
  if (!l) return null;
  // Measured as the shape it is drawn as: its stored sized shape, else the one the map picks.
  const base = hasNode && model ? sizedOf(model)?.base : undefined;
  const shape: FurnitureShape =
    base === 'cube_grid' || base === 'bookcase' || base === 'shelving_unit'
      ? base
      : shapeOfLayout(l.kind);
  const own = readSize(size)?.outside;
  if (own) return { outside: own, layout: l, shape };
  const grid =
    l.kind === 'grid'
      ? l.orientation === 'side'
        ? { columns: l.up, rows: l.across }
        : { columns: l.across, rows: l.up }
      : null;
  // A stored shape is the one drawn; with none, a grid is drawn as a cube shelf.
  const outside = shapeOutside(hasNode ? model : null, hasNode && model ? null : grid);
  return outside ? { outside, layout: l, shape } : null;
}

/** A place's inside: its own, else, for a compartment, the one its furniture gives it. */
export async function insideOfPlace(
  client: pg.ClientBase,
  placeId: string,
): Promise<PlaceInside | null> {
  const { rows } = await client.query<FurnitureRow>(
    `SELECT p.size, p.cell, f.id AS f_id, f.name AS f_name, f.layout AS f_layout, f.size AS f_size,
            n.model AS f_model, n.id IS NOT NULL AS f_node
       FROM public.places p
       LEFT JOIN public.places f
         ON f.id = p.parent_id AND p.cell IS NOT NULL AND f.layout IS NOT NULL
        AND f.deleted_at IS NULL
       LEFT JOIN LATERAL (SELECT m.id, m.model FROM public.map_nodes m
                           WHERE m.place_id = f.id LIMIT 1) n ON true
      WHERE p.id = $1`,
    [placeId],
  );
  const r = rows[0];
  if (!r) return null;
  const own = readSize(r.size)?.inside;
  if (own) return { box: own, from: 'own', furniture: null };
  if (!r.f_id) return null;
  const f = furnitureOutside(r.f_layout, r.f_size, r.f_model, r.f_node);
  if (!f) return null;
  const cell = (r.cell ?? {}) as { row?: unknown; rows?: unknown; cols?: unknown };
  const span = {
    ...(typeof cell.row === 'number' ? { row: cell.row } : {}),
    ...(typeof cell.rows === 'number' ? { rows: cell.rows } : {}),
    ...(typeof cell.cols === 'number' ? { cols: cell.cols } : {}),
  };
  const box = compartmentInside(f.layout, f.outside, span, f.shape);
  return box ? { box, from: 'furniture', furniture: { id: r.f_id, name: r.f_name ?? '' } } : null;
}

/** A container's inside: what its own size gives. */
export async function insideOfContainer(
  client: pg.ClientBase,
  thingId: string,
): Promise<Box | null> {
  const { rows } = await client.query<{ size: unknown }>(
    'SELECT size FROM public.things WHERE id = $1',
    [thingId],
  );
  return readSize(rows[0]?.size)?.inside ?? null;
}

/**
 * A size as a tool sent it (add_thing, update_thing: `size` and `inside`; update_place: `inside`
 * and `outside`), each `[w, d, h]` in millimetres and null to clear it, over the size it has now:
 * a box left out stays as it is. Checked as the app's forms are. Undefined: nothing sent.
 */
export function sizeFromTool(
  sent: { outside?: number[] | null | undefined; inside?: number[] | null | undefined },
  current: Size | null = null,
): z.infer<typeof SizeBody> | undefined {
  if (sent.outside === undefined && sent.inside === undefined) return undefined;
  // Exactly three numbers: a fourth is a mistake, not something to drop.
  if ([sent.outside, sent.inside].some((v) => Array.isArray(v) && v.length !== 3)) {
    throw invalid('Check the size: [w, d, h] in whole millimetres from 1 to 50000, all three.');
  }
  const box = (v: number[] | null | undefined, now: Box | undefined) =>
    v === undefined ? now : v === null ? undefined : { w: v[0], d: v[1], h: v[2] };
  const outside = box(sent.outside, current?.outside);
  const inside = box(sent.inside, current?.inside);
  const p = SizeBody.safeParse({
    ...(outside ? { outside } : {}),
    ...(inside ? { inside } : {}),
  });
  if (!p.success) {
    throw invalid('Check the size: [w, d, h] in whole millimetres from 1 to 50000, all three.');
  }
  return p.data;
}

/** A size as get_thing answers it: `size` (outside) and `inside`, each `[w, d, h]` in
 * millimetres, as the tools take them. */
export function sizeForTool(s: Size): { size?: number[]; inside?: number[] } {
  return {
    ...(s.outside ? { size: [s.outside.w, s.outside.d, s.outside.h] } : {}),
    ...(s.inside ? { inside: [s.inside.w, s.inside.d, s.inside.h] } : {}),
  };
}

/** The size a thing or place has now, for a tool's change to one of its boxes. */
export async function currentSize(
  client: pg.ClientBase,
  table: 'things' | 'places',
  id: string,
): Promise<Size | null> {
  const { rows } = await client.query<{ size: unknown }>(
    `SELECT size FROM public.${table} WHERE id = $1`,
    [id],
  );
  return readSize(rows[0]?.size);
}
