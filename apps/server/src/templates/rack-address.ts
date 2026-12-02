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

/** The rack, unit and gear an address names, or null when the text isn't the address of a unit
 * of a rack the caller sees. */
export async function resolveRackAddress(
  client: pg.ClientBase,
  text: string,
): Promise<RackAddressHit | null> {
  const address = parseRackAddress(text);
  if (!address || address.code.length > 100) return null;
  const { rows } = await client.query<{ id: string; location_id: string; layout: unknown }>(
    `SELECT p.id, p.location_id, p.layout
       FROM public.places p
      WHERE p.deleted_at IS NULL AND p.layout ->> 'kind' = 'rack'
        AND p.id IN (SELECT g.place_id FROM public.legacy_codes g
                      WHERE g.code = $1 AND g.source = 'own' AND g.place_id IS NOT NULL)
      ORDER BY p.id
      LIMIT 2`,
    [address.code],
  );
  for (const row of rows) {
    const rack = parseRack(row.layout);
    if (!rack || address.unit > rack.units) continue;
    const gear = await gearRows(client, row.id);
    return {
      rackId: row.id,
      locationId: row.location_id,
      unit: address.unit,
      gearId: gearAtUnit(rack, gear, address.unit),
    };
  }
  return null;
}
