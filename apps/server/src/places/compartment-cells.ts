import {
  type Compartment,
  compartmentOf,
  coverageProblem,
  gridOf,
  numberAt,
  parseCell,
  type StoredCell,
} from '@kept/shared';
import type pg from 'pg';
import { layoutOf } from '../templates/furniture-view.js';

// A compartment back from the trash (Restore, or Undo of its trash) takes its cell in the grid
// again only when the cell is still free there (#436). Its cell moves with the unit while it is in
// the trash (templates/furniture.ts), but a trash recorded before that, or anything else that
// changed the grid meanwhile, can leave it outside the grid or under another compartment, and
// then every Turn, Merge, Split and Change layout would refuse the furniture. Such a compartment
// comes back without its cell: a plain place inside the furniture, as one a layout change took
// out comes back. So does a place that has a grid of its own by now (compartments added to it
// while it was out): it isn't a compartment of the furniture any more.
//
// A cell is a position in its own furniture's grid, so a compartment moved to another place leaves
// it behind (takeCells): kept, it would lie on one of the other furniture's compartments and refuse
// every change there. Undo of the move puts the cell back, through the same check.

/** A place's cell as stored, with its number: one stored without is counted from the columns its
 * furniture has now, which can be others when the cell is put back. Null without one. */
export async function numberedCell(
  client: pg.ClientBase,
  placeId: string,
): Promise<StoredCell | null> {
  const { rows } = await client.query<{ cell: unknown; layout: unknown }>(
    `SELECT p.cell, f.layout
       FROM public.places p LEFT JOIN public.places f ON f.id = p.parent_id
      WHERE p.id = $1`,
    [placeId],
  );
  const cell = parseCell(rows[0]?.cell);
  const layout = layoutOf(rows[0]?.layout ?? null);
  if (!cell || cell.n !== undefined || !layout) return cell;
  return { ...cell, n: numberAt(cell, gridOf(layout).columns) };
}

/** Clears the cells of places moved out of their furniture. */
export async function takeCells(client: pg.ClientBase, placeIds: readonly string[]) {
  if (placeIds.length === 0) return;
  await client.query(
    'UPDATE public.places SET cell = NULL WHERE id = ANY ($1::uuid[]) AND cell IS NOT NULL',
    [placeIds],
  );
}

/**
 * Clears the cell of each of `placeIds` (places just brought or put back) that is outside its
 * furniture's grid as it stands, or on a cell a live compartment covers. Places brought back
 * together are taken in their order, so the first keeps a cell two of them claim. Answers the
 * ones cleared.
 */
export async function freeStrandedCells(
  client: pg.ClientBase,
  placeIds: readonly string[],
): Promise<string[]> {
  if (placeIds.length === 0) return [];
  const { rows } = await client.query<{
    id: string;
    name: string;
    cell: unknown;
    parent_id: string;
    layout: unknown;
    own_layout: boolean;
  }>(
    `SELECT p.id, p.name, p.cell, p.parent_id, f.layout, p.layout IS NOT NULL AS own_layout
       FROM public.places p JOIN public.places f ON f.id = p.parent_id
      WHERE p.id = ANY ($1::uuid[]) AND p.deleted_at IS NULL AND p.cell IS NOT NULL
        AND f.deleted_at IS NULL
      ORDER BY p.parent_id, p.sort, p.id`,
    [placeIds],
  );
  if (rows.length === 0) return [];
  const back = new Set(placeIds);
  const cleared: string[] = [];
  const byParent = new Map<string, typeof rows>();
  for (const r of rows) byParent.set(r.parent_id, [...(byParent.get(r.parent_id) ?? []), r]);
  for (const [parent, mine] of byParent) {
    const layout = layoutOf(mine[0]?.layout ?? null);
    if (!layout) {
      cleared.push(...mine.map((r) => r.id));
      continue;
    }
    const grid = gridOf(layout);
    // The live compartments that were there already: the ones that didn't just come back.
    const { rows: others } = await client.query<{ id: string; name: string; cell: unknown }>(
      `SELECT id, name, cell FROM public.places
        WHERE parent_id = $1 AND deleted_at IS NULL AND cell IS NOT NULL`,
      [parent],
    );
    const placed: Compartment[] = others.flatMap((o) => {
      const cell = back.has(o.id) ? null : parseCell(o.cell);
      return cell ? [compartmentOf({ id: o.id, name: o.name, cell }, grid, [], [])] : [];
    });
    for (const r of mine) {
      // A place with a grid of its own (compartments added to it while it was out) is no
      // compartment here: it comes back as a plain place inside, whatever its cell was.
      if (r.own_layout) {
        cleared.push(r.id);
        continue;
      }
      const cell = parseCell(r.cell);
      const c = cell ? compartmentOf({ id: r.id, name: r.name, cell }, grid, [], []) : null;
      if (c && coverageProblem([...placed, c], grid) === null) placed.push(c);
      else cleared.push(r.id);
    }
  }
  if (cleared.length > 0) {
    await client.query('UPDATE public.places SET cell = NULL WHERE id = ANY ($1::uuid[])', [
      cleared,
    ]);
  }
  return cleared;
}
