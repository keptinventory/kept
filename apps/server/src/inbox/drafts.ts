import type pg from 'pg';
import { undoableUntil } from '../audit/undo.js';
import { openInboxItem } from '../capture/service.js';
import { conflict } from '../http/errors.js';
import { type CreateInput, type Ctx, insertThing } from '../things/service.js';

// Things added as drafts for the Inbox (#501, D412): the MCP tool `draft_thing` and its REST twin
// POST /api/v1/inbox/drafts. A draft is what Capture makes when it has no name: a thing with
// `review_state = 'draft'` and an open `draft` inbox item, so the Inbox's own Accept (validation,
// `thing.update`, the field provenance) and Discard (the trash, undoable) finish it. Nothing new is
// invented for it:
//
// - its purchase, when it has one, is a draft purchase (things/service.ts insertThing), named on
//   the item (`purchase_id`) so that accepting the draft confirms that purchase and no other
//   (service.ts confirmDraftPurchase). Insights and spending leave it out until then.
// - made by a connection (a personal token or an OAuth grant), the item's payload says so,
//   `source: {kind: 'connection', tokenId}`; the Inbox names the connection (view.ts), as History
//   names a token, and the item is its creator's ("Mine").
// - one `thing.capture` event per draft, as the caller (the token), undoable for 7 days like a
//   capture: Recent changes by connections lists it. No `thing.created` webhook fires for a draft,
//   as for a capture.
// - the role and the location are the create's own: `things.edit` where the caller may write, and
//   for a token only in its locations (RLS on things and inbox_items).
// - a connection holds at most OPEN_DRAFTS_PER_CONNECTION open drafts in a location (D412), so a
//   client in a loop can't bury a person's Inbox: past that, 409 until someone reviews some.

/** The most open drafts one connection may have waiting in one location's Inbox (D412). */
export const OPEN_DRAFTS_PER_CONNECTION = 500;

export type DraftMade = { thingId: string; itemId: string | null; purchaseId: string | null };

/** The source an item records for a draft made by `ctx`'s caller. */
export function draftSource(ctx: Pick<Ctx, 'scope'>): Record<string, unknown> {
  return ctx.scope.tokenId
    ? { source: { kind: 'connection', tokenId: ctx.scope.tokenId.toLowerCase() } }
    : {};
}

/**
 * One draft: the thing (named, in its place, with every field the create takes), its draft
 * purchase, and its open inbox item in the call's batch, so one call's drafts group together.
 */
export async function insertDraft(
  ctx: Ctx,
  body: CreateInput & { name: string },
  opts: { batchId: string; until?: Date },
): Promise<DraftMade> {
  const until = opts.until ?? undoableUntil();
  await roomForDraft(ctx, body.locationId.toLowerCase());
  const thingId = await insertThing(ctx, body, {
    draft: true,
    captureBatchId: opts.batchId,
    audit: {
      action: 'thing.capture',
      after: { batch_id: opts.batchId, file_ids: [], draft: true },
      undoableUntil: until,
    },
  });
  const purchaseId = await purchaseOf(ctx.client, thingId);
  const itemId = await openInboxItem(ctx.client, {
    locationId: body.locationId.toLowerCase(),
    kind: 'draft',
    thingId,
    ...(purchaseId ? { purchaseId } : {}),
    batchId: opts.batchId,
    payload: draftSource(ctx),
  });
  return { thingId, itemId, purchaseId };
}

/**
 * Refuses a connection's draft past OPEN_DRAFTS_PER_CONNECTION open ones in the location: items
 * still open, naming this token as their source, whose thing isn't in the trash (a discarded
 * draft waits hidden behind it). Under a transaction lock per token and location, so two calls at
 * once can't both take the last one. A person's own drafts aren't counted.
 */
async function roomForDraft(ctx: Pick<Ctx, 'client' | 'scope'>, locationId: string): Promise<void> {
  const tokenId = ctx.scope.tokenId?.toLowerCase();
  if (!tokenId) return;
  await ctx.client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
    `inbox-drafts:${tokenId}`,
    locationId,
  ]);
  const { rows } = await ctx.client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.inbox_items i
       JOIN public.things t ON t.id = i.thing_id
      WHERE i.location_id = $1 AND i.kind = 'draft' AND i.resolved_at IS NULL
        AND t.deleted_at IS NULL
        AND i.payload -> 'source' ->> 'kind' = 'connection'
        AND i.payload -> 'source' ->> 'tokenId' = $2`,
    [locationId, tokenId],
  );
  if ((rows[0]?.n ?? 0) >= OPEN_DRAFTS_PER_CONNECTION) {
    throw conflict(
      `This connection already has ${OPEN_DRAFTS_PER_CONNECTION} drafts waiting in this location’s Inbox, the most it may have. A person must accept or discard some in Kept first.`,
    );
  }
}

/** The purchase a thing's purchase line belongs to, if it has one. */
async function purchaseOf(client: pg.ClientBase, thingId: string): Promise<string | null> {
  const { rows } = await client.query<{ purchase_id: string }>(
    `SELECT pl.purchase_id FROM public.things t
       JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id
      WHERE t.id = $1`,
    [thingId],
  );
  return rows[0]?.purchase_id ?? null;
}
