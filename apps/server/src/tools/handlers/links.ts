import type { ToolOutput } from '@kept/mcp';
import type { LinkKind } from '@kept/shared';
import { conflict, invalid, notFound } from '../../http/errors.js';
import { addLink, removeLink } from '../../things/service.js';
import { locationOfRef, thingIn } from '../resolve.js';
import type { Handler, Op } from '../types.js';
import { eventOf } from './household.js';

// #631 (part 2): the thing page's Links over MCP. Each calls the operation its route calls
// (things/service.ts addLink, removeLink: POST /things/:id/links, DELETE /thing-links/:linkId),
// so `things.edit`, both things live and in one location, the unique link and the audit are the
// route's own: `thing.link` / `thing.unlink`, undoable for 7 days (things/undo.ts). Paperless
// links are not here: adding one asks Paperless through the location's connection, which is the
// app's to use (D248).

const locationOf = (op: Op) => {
  if (!op.location) throw new Error('a write tool always runs in one location');
  return op.location;
};

type LinkOut = ToolOutput<'link_things'>['link'];

export const linkThingsTool: Handler<'link_things'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const from = await thingIn(op.client, loc.id, input.thing_id);
    const to = await thingIn(op.client, loc.id, input.to_thing_id);
    if (from === to) throw invalid('Check to_thing_id: a thing can’t be linked to itself.');
    // The route's 409 for the same link twice (thing_links_uq), said before the insert.
    const { rowCount } = await op.client.query(
      'SELECT 1 FROM public.thing_links WHERE from_thing_id = $1 AND to_thing_id = $2 AND kind = $3',
      [from, to, input.kind],
    );
    if (rowCount) throw conflict('These two things have this link already.');
    const link = await addLink(op, from, { toThingId: to, kind: input.kind });
    const out: LinkOut = {
      id: link.id,
      kind: input.kind,
      direction: 'from',
      from_thing_id: from,
      thing_id: link.thing.id,
      short_code: link.thing.shortCode ?? null,
      untrusted: { name: link.thing.name ?? '' },
    };
    return { data: { ...(await eventOf(op, 'thing_link', link.id)), link: out } };
  },
};

/** The kinds the thing page shows the same on both things (web things/labels.ts). */
const BOTH_WAYS: ReadonlySet<LinkKind> = new Set<LinkKind>(['bundled_with', 'related']);

/** The link a call names: by id, or by its two things and kind; in the call's location. */
async function linkIn(op: Op, input: Parameters<Handler<'unlink_things'>['run']>[1]) {
  const loc = locationOf(op);
  if (input.link_id) {
    const { rows } = await op.client.query<{ id: string }>(
      'SELECT id FROM public.thing_links WHERE id = $1 AND location_id = $2',
      [input.link_id.toLowerCase(), loc.id],
    );
    if (!rows[0]) throw notFound('Check link_id: no such link here (get_thing lists them).');
    return rows[0].id;
  }
  const from = await thingIn(op.client, loc.id, input.thing_id as string);
  const to = await thingIn(op.client, loc.id, input.to_thing_id as string);
  // A link reads the same from both things for these kinds, so either order finds it; the
  // order given wins when both links exist.
  const eitherWay = BOTH_WAYS.has(input.kind as LinkKind);
  const { rows } = await op.client.query<{ id: string }>(
    `SELECT id FROM public.thing_links
      WHERE kind = $3 AND location_id = $4
        AND ((from_thing_id = $1 AND to_thing_id = $2)
          OR ($5 AND from_thing_id = $2 AND to_thing_id = $1))
      ORDER BY (from_thing_id = $1) DESC LIMIT 1`,
    [from, to, input.kind, loc.id, eitherWay],
  );
  if (!rows[0]) throw notFound('No such link between these things (get_thing lists them).');
  return rows[0].id;
}

export const unlinkThingsTool: Handler<'unlink_things'> = {
  action: 'things.edit',
  subjectLocation: async (client, input) => {
    if (input.thing_id) return locationOfRef(client, input.thing_id);
    if (!input.link_id) return null;
    const { rows } = await client.query<{ location_id: string }>(
      'SELECT location_id FROM public.thing_links WHERE id = $1',
      [input.link_id.toLowerCase()],
    );
    return rows[0]?.location_id ?? null;
  },
  run: async (op, input) => {
    const id = await linkIn(op, input);
    await removeLink(op, id);
    return { data: { ...(await eventOf(op, 'thing_link', id)), link_id: id } };
  },
};
