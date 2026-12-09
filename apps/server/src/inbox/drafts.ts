import type pg from 'pg';
import { undoableUntil } from '../audit/undo.js';
import { openInboxItem } from '../capture/service.js';
import { type CreateInput, type Ctx, insertThing } from '../things/service.js';

// Things added as drafts for the Inbox (#501, D411): the MCP tool `draft_thing` and its REST twin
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
