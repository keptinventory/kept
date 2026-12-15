import { type Compartment, compartmentOf, coverageProblem, gridOf, parseCell } from '@kept/shared';
import type pg from 'pg';
import { layoutOf } from '../templates/furniture-view.js';

// A compartment back from the trash (Restore, or Undo of its trash) takes its cell in the grid
// again only when the cell is still free there (#436). Its cell moves with the unit while it is in
// the trash (templates/furniture.ts), but a trash recorded before that, or anything else that
// changed the grid meanwhile, can leave it outside the grid or under another compartment, and
// then every Turn, Merge, Split and Change layout would refuse the furniture. Such a compartment
// comes back without its cell: a plain place inside the furniture, as one a layout change took
// out comes back.

/**
 * Clears the cell of each of `placeIds` (places just brought back) that is outside its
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
  }>(
    `SELECT p.id, p.name, p.cell, p.parent_id, f.layout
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
