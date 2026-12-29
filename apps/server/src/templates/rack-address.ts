import { gearAtUnit, parseRack, parseRackAddress } from '@kept/shared';
import type pg from 'pg';
import { gearRows } from './rack-view.js';

// Unit addresses (#484): a rack with a code has an address for each of its units, its code then
// the unit as the rack numbers it, `RACK1-U12`, the way the rails print it. Addresses are worked
// out, never stored: a scan (scan/resolve.ts) and a search (search/service.ts) that find nothing
// else read the text as an address, find the rack by its own code (D208), and
// answer with the gear in that unit (the front first) or, when the unit is free, the rack at that
// unit. Only after every real code has missed, so an address never shadows a code. Every lookup
// runs as the caller under RLS: another household's rack is never found.

export type RackAddressHit = {
  rackId: string;
  locationId: string;
  /** The unit as the rack numbers it. */
  unit: number;
  /** The gear in that unit, or null when it is free. */
  gearId: string | null;
};

/**
 * Every rack, unit and gear an address names among the racks the caller sees (#484). An own code
 * is unique within a location, not across them: the same `DUP1` in Home and in the Garage is two
 * racks, so both are answered (in location, then rack order), and the caller asks which. Empty
 * when the text isn't the address of a unit of a rack the caller sees.
 */
export async function resolveRackAddress(
  client: pg.ClientBase,
  text: string,
): Promise<RackAddressHit[]> {
  const address = parseRackAddress(text);
  if (!address || address.code.length > 100) return [];
  const { rows } = await client.query<{ id: string; location_id: string; layout: unknown }>(
    `SELECT p.id, p.location_id, p.layout
       FROM public.places p
      WHERE p.deleted_at IS NULL AND p.layout ->> 'kind' = 'rack'
        AND p.id IN (SELECT g.place_id FROM public.legacy_codes g
                      WHERE g.code = $1 AND g.source = 'own' AND g.place_id IS NOT NULL)
      ORDER BY p.location_id, p.id
      LIMIT 20`,
    [address.code],
  );
  const hits: RackAddressHit[] = [];
  for (const row of rows) {
    const rack = parseRack(row.layout);
    if (!rack || address.unit > rack.units) continue;
    const gear = await gearRows(client, row.id);
    hits.push({
      rackId: row.id,
      locationId: row.location_id,
      unit: address.unit,
      gearId: gearAtUnit(rack, gear, address.unit),
    });
  }
  return hits;
}

/**
 * Whether `text` is already a real code here (#484, D403): a short ID, a legacy or own code, or a
 * thing's serial number or barcode the caller sees. A search then leaves the address alone, as a
 * scan does by trying the address last.
 */
export async function isRealCode(
  client: pg.ClientBase,
  text: string,
  short: string | null,
  legacy: string | null,
): Promise<boolean> {
  const { rows } = await client.query<{ hit: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM public.short_ids s WHERE s.code = $1 AND s.state = 'assigned')
         OR EXISTS (SELECT 1 FROM public.legacy_codes g WHERE g.code = $2)
         OR EXISTS (SELECT 1 FROM public.things t
                     WHERE (t.serial = $3 OR t.barcode = $3) AND t.deleted_at IS NULL) AS hit`,
    [short, legacy, text],
  );
  return rows[0]?.hit === true;
}
