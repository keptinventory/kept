import type pg from 'pg';

// A trashed place gives up its own codes (#436, point 4): its own, and those of every place
// trashed with it in the same batch (what was inside it, a piece of furniture's compartments), so
// the same code can go on something else at once instead of after the Trash purges it.
//
// The place's `place.trash` event records what was freed:
// - `own_codes`: every code freed, sorted, before → [] (the line History shows, as a `place.codes`
//   change does);
// - `freed_codes`: the same codes by place, `{ [placeId]: string[] }` in `after` (hidden in
//   History), which Restore (service.ts restorePlace) and Undo (undo.ts undoPlaceTrash) read to
//   take each code back to its place.
// A code someone has used since (on a thing, a place, or as another source's code here) stays
// where it is; the answer names it. A trash recorded before this (1.14.15 and before) has neither
// field: its codes never left the place, and nothing is taken back.
//
// A layout change (#436, templates/furniture.ts) takes compartments out the same way: its
// `place.change_layout` event records the batch they went to the trash in (`removed_batch`) and
// their codes (`freed_codes`), so a Restore from the Trash takes them back as it does a trash's.
// So does the undo of Add compartments (`place.add_compartments`), of a layout change, and of a
// split (`place.split`), for the compartments they made.
//
// Things are not affected: a trashed thing keeps its codes, and has a delete for good.

/** Codes by place id. */
export type FreedCodes = Record<string, string[]>;

/** Deletes the own codes of `placeIds` and returns them by place (places with none left out). */
export async function freeOwnCodes(
  client: pg.ClientBase,
  placeIds: readonly string[],
): Promise<FreedCodes> {
  if (placeIds.length === 0) return {};
  const { rows } = await client.query<{ place_id: string; code: string }>(
    `DELETE FROM public.legacy_codes
      WHERE place_id = ANY ($1::uuid[]) AND source = 'own' AND source_collection = ''
      RETURNING place_id, code`,
    [placeIds],
  );
  const out: FreedCodes = {};
  for (const r of rows) out[r.place_id] = [...(out[r.place_id] ?? []), r.code];
  for (const codes of Object.values(out)) codes.sort();
  return out;
}

/** Every code in `freed`, sorted. */
export const allCodes = (freed: FreedCodes): string[] => Object.values(freed).flat().sort();

/** The audit fields of a trash that freed `freed` (none when nothing was freed). */
export function freedFields(freed: FreedCodes): {
  before: { own_codes?: string[] };
  after: { own_codes?: string[]; freed_codes?: FreedCodes };
} {
  const codes = allCodes(freed);
  if (codes.length === 0) return { before: {}, after: {} };
  return { before: { own_codes: codes }, after: { own_codes: [], freed_codes: freed } };
}

/** `freed_codes` as a trash event recorded it; {} for an event without it or a malformed one. */
export function freedCodesOf(value: unknown): FreedCodes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: FreedCodes = {};
  for (const [id, codes] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(codes)) continue;
    const list = codes.filter((c): c is string => typeof c === 'string' && c.length > 0);
    if (list.length > 0) out[id] = list;
  }
  return out;
}

/**
 * The `freed_codes` of the event that stamped `batch` in `locationId` ({} without one): a trash
 * (`trash_batch_id`), or a layout change, or the undo of Add compartments, of a layout change or
 * of a split, that took compartments out (`removed_batch`, #436).
 * Written in the same transaction as the places' `deleted_at`, so at the same instant (as
 * trash/service.ts finds who trashed a batch).
 */
export async function freedByBatch(
  client: pg.ClientBase,
  locationId: string,
  batch: string | null,
  deletedAt: Date | null,
): Promise<FreedCodes> {
  if (!batch || !deletedAt) return {};
  const { rows } = await client.query<{ freed: unknown }>(
    `SELECT e.diff->'freed_codes'->'after' AS freed FROM public.audit_events e
      WHERE e.location_id = $1
        AND e.at BETWEEN $3::timestamptz - interval '1 second'
                     AND $3::timestamptz + interval '1 second'
        AND ((e.action = 'place.trash' AND e.diff->'trash_batch_id'->>'after' = $2::text)
          OR (e.action IN ('place.change_layout', 'place.add_compartments', 'place.split')
              AND e.diff->'removed_batch'->>'after' = $2::text))
      ORDER BY e.at DESC LIMIT 1`,
    [locationId, batch, deletedAt],
  );
  return freedCodesOf(rows[0]?.freed);
}

/**
 * Takes back each freed code to its place, when the place is live in `locationId` again and the
 * location has no code like it now, whatever its source. Answers what went back, and what
 * something else holds now (`notTakenBack`). The code of a place that is gone (deleted for good
 * since) or still in the trash is neither: it is left out without a word.
 */
export async function takeBackCodes(
  client: pg.ClientBase,
  locationId: string,
  freed: FreedCodes,
): Promise<{ takenBack: string[]; notTakenBack: string[] }> {
  const pairs = Object.entries(freed).flatMap(([place, codes]) =>
    codes.map((code) => ({ place, code })),
  );
  if (pairs.length === 0) return { takenBack: [], notTakenBack: [] };
  const { rows } = await client.query<{ code: string }>(
    `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
     SELECT $1, 'own', '', f.code, f.place
       FROM jsonb_to_recordset($2::jsonb) AS f(place uuid, code text)
      WHERE EXISTS (SELECT 1 FROM public.places p
                     WHERE p.id = f.place AND p.location_id = $1 AND p.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM public.legacy_codes g
                         WHERE g.location_id = $1 AND g.code = f.code)
     ON CONFLICT DO NOTHING
     RETURNING code`,
    [locationId, JSON.stringify(pairs)],
  );
  const back = new Set(rows.map((r) => r.code));
  const missed = pairs.filter((p) => !back.has(p.code));
  const { rows: held } =
    missed.length > 0
      ? await client.query<{ code: string }>(
          `SELECT f.code FROM jsonb_to_recordset($2::jsonb) AS f(place uuid, code text)
            WHERE EXISTS (SELECT 1 FROM public.places p
                           WHERE p.id = f.place AND p.location_id = $1 AND p.deleted_at IS NULL)
              AND EXISTS (SELECT 1 FROM public.legacy_codes g
                           WHERE g.location_id = $1 AND g.code = f.code)`,
          [locationId, JSON.stringify(missed)],
        )
      : { rows: [] };
  return {
    takenBack: [...back].sort(),
    notTakenBack: held.map((r) => r.code).sort(),
  };
}
