import { LABEL_WEBHOOK_MAX_COPIES, newId } from '@kept/shared';
import type { FastifyRequest } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { allowPrivateAddresses } from '../ai/runtime.js';
import { actorOf } from '../audit/actor.js';
import { audited } from '../audit/audited.js';
import { rateLimited, requireScope } from '../auth/http.js';
import { limiterKey, reserveInWindow } from '../auth/sign-in-limiter.js';
import type { SecretKeys } from '../crypto/keyring.js';
import { type Scope, withScope } from '../db/scope.js';
import type { KeptApp } from '../http/app.js';
import { hashRequest, storedResponse, withIdempotency } from '../http/conventions.js';
import { AppError, conflict, forbidden, notFound } from '../http/errors.js';
import type { InventoryDeps } from '../http/routes.js';
import { IDEMPOTENCY_HEADER, REPLAYED_HEADER, scopedRead, scopedWrite } from '../http/write.js';
import { requireCan, requireMembership } from '../locations/access.js';
import { checkWebhookUrl } from '../webhooks/service.js';
import {
  headerNameOf,
  type LabelWebhookConfig,
  LabelWebhookTargetMismatch,
  LabelWebhookUnreadable,
  labelWebhookUrl,
  paramsOf,
  sealLabelWebhookConfig,
  secretOf,
} from './config.js';
import { openLabelWebhook } from './connection.js';
import { LabelCodePendingError, labelPayload, labelPayloadSample } from './payload.js';
import { sendLabel } from './send.js';

// A location's label webhook (kept#624, kept#421's payload): one address that receives a label's
// data when someone prints it. The web's contract is its own api/label-webhook module.
//
// The configuration (owners and admins: `location.settings`; never a token):
// GET    /api/v1/locations/:id/label-webhook          → {webhook: View | null}
// PUT    /api/v1/locations/:id/label-webhook          {url, headerName?, secret?, params?} → {webhook}
// DELETE /api/v1/locations/:id/label-webhook          → 204
// POST   /api/v1/locations/:id/label-webhook/test     → {ok, status?, error?} (sends a sample now)
//
// Using it (every member with `labels.use`; module `labels`):
// GET    /api/v1/locations/:id/label-webhook/status   → {configured}  (no address, no header name)
// POST   /api/v1/locations/:id/label-webhook/print    {target: {kind, id}, copies?} → {ok, status}
//
// - Only url is required. `secret` omitted (or an empty field) keeps the saved one, `null` clears
//   it, text replaces it; with no secret there is no auth header and no signature. A changed address or
//   header name drops the saved secret unless a new one comes with it (SEC-1c): a stored secret
//   is never re-pointed at another receiver.
// - The target is sent to from the SEALED copy (connection.ts). The plain columns are the
//   settings page's; PUT writes both from the same normalised values.
// - The secret is never answered, logged or audited; the audit says what changed.
// - Printing: the access checks and the payload run as the caller (RLS: a thing they can't see
//   is a 404, however the id was guessed); the POST goes out before any write transaction opens,
//   and the audit is written afterwards, in its own transaction, whether or not the receiver
//   answered. A receiver that hangs holds no database connection.

export const TESTS_PER_MINUTE = 6;
export const PRINTS_PER_MINUTE = 30;
export const MAX_COPIES = LABEL_WEBHOOK_MAX_COPIES;

const IdParams = z.object({ id: z.uuid() });
const Iso = z.iso.datetime({ offset: true });

const View = z.object({
  url: z.string(),
  headerName: z.string().nullable(),
  params: z.record(z.string(), z.string()),
  hasSecret: z.boolean(),
  updatedAt: Iso,
});
type View = z.infer<typeof View>;

const PutBody = z
  .object({
    url: z.string().trim().min(1).max(500),
    headerName: z.string().nullable().optional(),
    secret: z.string().nullable().optional(),
    params: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

const PrintBody = z
  .object({
    target: z.object({ kind: z.enum(['thing', 'place']), id: z.uuid() }).strict(),
    copies: z.number().int().min(1).max(MAX_COPIES).optional(),
  })
  .strict();

const SendResult = z.object({
  ok: z.boolean(),
  status: z.number().int().optional(),
  error: z.string().optional(),
});

/** What the receiver's delivery code means to the person, never what it wrote back. */
const HINTS: Record<string, string> = {
  timeout: 'The receiver did not answer in time.',
  network: 'The receiver could not be reached.',
  private_address: 'The address is on a private network, which this server does not allow.',
  redirect_refused: 'The receiver answered with a redirect, which Kept does not follow.',
};
const hintOf = (error: string) =>
  HINTS[error] ?? (/^http_\d+$/.test(error) ? 'The receiver refused the label.' : undefined);

type Row = {
  id: string;
  url: string;
  header_name: string | null;
  updated_at: Date;
  row_version: string | number;
};

async function requireSettings(client: pg.ClientBase, locationId: string): Promise<void> {
  const { role } = await requireMembership(client, locationId);
  requireCan(role, 'location.settings');
}

/** The configuration is a person's to change in the app: closed to a token even if a route table
 * ever opened it (the hook in tokens/verify.ts says no first; RLS says no to the writes too). */
function requireNoToken(scope: Scope): void {
  if (scope.tokenId) throw forbidden('A token cannot read or change the label webhook.');
}

async function rowOf(client: pg.ClientBase, locationId: string): Promise<Row | null> {
  const { rows } = await client.query<Row>(
    `SELECT id, url, header_name, updated_at, row_version
       FROM public.label_webhooks WHERE location_id = $1`,
    [locationId],
  );
  return rows[0] ?? null;
}

/** The row as the write transaction holds it: locked (`FOR UPDATE`) until commit, so nothing that
 * is decided from it can go stale before the UPDATE. Waits for a writer that has it. */
async function heldRow(client: pg.ClientBase, locationId: string): Promise<Row | null> {
  const { rows } = await client.query<Row>(
    `SELECT id, url, header_name, updated_at, row_version
       FROM public.label_webhooks WHERE location_id = $1 FOR UPDATE`,
    [locationId],
  );
  return rows[0] ?? null;
}

/** Whether the row is still the one a save read before its address check. */
const sameState = (seen: Row, held: Row) =>
  seen.id === held.id &&
  seen.url === held.url &&
  seen.header_name === held.header_name &&
  String(seen.row_version) === String(held.row_version);

const staleSave = () =>
  conflict('The label webhook changed while you were saving. Reload and try again.');

/** A saved webhook whose columns no longer match its sealed copy is not sent to. */
const mismatch = () =>
  conflict('The saved webhook no longer matches its sealed copy. Save it again to repair it.');

/** A saved webhook this server can't open (a restore without the secret key, a lost or changed
 * KEPT_SECRET_KEY, a damaged value): the same way out as a mismatch, saving it again, or removing it. */
const unreadable = () =>
  conflict(
    "The saved webhook can't be opened with this server's secret key. Save it again to repair it, or remove it.",
  );

/** A save that asked to keep a secret that can no longer be read. */
const cannotKeep = () =>
  conflict(
    "The saved webhook can't be opened, so its secret can't be kept. Send the secret again, or null to save without one.",
  );

export async function labelWebhookRoutes(app: KeptApp, deps: InventoryDeps): Promise<void> {
  const { pools } = deps;
  const timeoutMs = deps.labelWebhookTimeoutMs ?? undefined;
  const inLocation = {
    module: 'labels' as const,
    // The location is the route's own `:id`; a malformed one is a plain 404 in the gate.
    moduleLocation: (req: FastifyRequest) =>
      (req.params as { id?: string } | undefined)?.id ?? null,
  };

  function keysOf(): SecretKeys {
    if (!deps.secretKeys) {
      throw new AppError('internal', 503, 'Secret values are not configured on this server.');
    }
    return deps.secretKeys;
  }

  /** The webhook opened, as kept_system, for a request that passed kept_app's checks. */
  async function openOf(locationId: string) {
    try {
      return await openLabelWebhook(pools.system, keysOf, locationId);
    } catch (e) {
      if (e instanceof LabelWebhookTargetMismatch) throw mismatch();
      if (e instanceof LabelWebhookUnreadable) throw unreadable();
      throw e;
    }
  }

  /** Whether a print could go out: the webhook opens and agrees with its columns. The member's
   * button must not offer a webhook that can only answer 409 until an admin repairs it. */
  async function usable(locationId: string): Promise<boolean> {
    try {
      return (await openLabelWebhook(pools.system, keysOf, locationId)) !== null;
    } catch (e) {
      if (e instanceof LabelWebhookTargetMismatch || e instanceof LabelWebhookUnreadable) {
        return false;
      }
      // No secret keys on this server: nothing sealed can be sent to.
      if (e instanceof AppError && e.status === 503) return false;
      throw e;
    }
  }

  const view = (row: Row, config: LabelWebhookConfig): View => ({
    url: row.url,
    headerName: row.header_name,
    params: config.params,
    hasSecret: config.secret !== null,
    updatedAt: row.updated_at.toISOString(),
  });

  // --- the configuration ----------------------------------------------------------------------

  app.get(
    '/api/v1/locations/:id/label-webhook',
    { schema: { params: IdParams, response: { 200: z.object({ webhook: View.nullable() }) } } },
    async (req) => {
      const locationId = req.params.id.toLowerCase();
      const row = await scopedRead(pools, req, async (_tx, client, scope) => {
        requireNoToken(scope);
        await requireSettings(client, locationId);
        return rowOf(client, locationId);
      });
      if (!row) return { webhook: null };
      const opened = await openOf(locationId);
      return { webhook: opened ? view(row, opened.config) : null };
    },
  );

  app.put(
    '/api/v1/locations/:id/label-webhook',
    { schema: { params: IdParams, body: PutBody, response: { 200: z.object({ webhook: View }) } } },
    async (req, reply) => {
      const locationId = req.params.id.toLowerCase();
      const existing = await scopedRead(pools, req, async (_tx, client, scope) => {
        requireNoToken(scope);
        await requireSettings(client, locationId);
        return rowOf(client, locationId);
      });
      // After the rights check: a caller who may not change the webhook is told 403 whether or
      // not this server has its secret keys, and never learns about the server's setup.
      const keys = keysOf().get();
      // The values as they will be saved: the column and the sealed copy get the same ones, or the
      // send would stop at a false mismatch.
      const body = req.body;
      const url = await checkWebhookUrl(
        labelWebhookUrl(body.url),
        await allowPrivateAddresses(pools),
        deps.labelWebhookResolve ?? undefined,
      );
      const headerName = headerNameOf(body.headerName);
      const params = paramsOf(body.params);
      // The secret as the caller sent it: text replaces, null clears, omitted or empty keeps (decided
      // below, against the row as it is when the write holds it).
      const sent: string | null | undefined =
        typeof body.secret === 'string' && body.secret !== ''
          ? secretOf(body.secret)
          : body.secret === null
            ? null
            : undefined;

      return scopedWrite(pools, req, reply, async (tx, client, scope) => {
        requireNoToken(scope);
        await requireSettings(client, locationId);
        // Everything that depends on what is saved is decided HERE, from the row this transaction
        // holds, not from the read before the address check. That check waits on DNS for as long as
        // the address's own host likes; a save that came in meanwhile would otherwise be judged
        // against a stale target, and the secret it set carried to the address read earlier.
        const held = await heldRow(client, locationId);
        if (existing) {
          if (!held) throw conflict('The label webhook was removed. Save it again.');
          if (!sameState(existing, held)) throw staleSave();
        } else if (held) {
          throw conflict('Someone else just set up the label webhook. Reload and try again.');
        }
        // The sealed copy that belongs to the held row: every writer takes the row's lock first, so
        // what kept_system reads here is the state the lock covers. A row that no longer matches
        // its sealed copy (edited behind Kept's back) or that this server can't open (no key, a
        // damaged value) is repaired by this save: it is sealed afresh, with no secret carried
        // over, and the old state is never needed.
        let cannotOpen = false;
        const prior = held
          ? await openLabelWebhook(pools.system, keysOf, locationId).catch((e: unknown) => {
              if (e instanceof LabelWebhookTargetMismatch) return null;
              if (e instanceof LabelWebhookUnreadable) {
                cannotOpen = true;
                return null;
              }
              throw e;
            })
          : null;
        const priorSecret = prior?.config.secret ?? null;
        const targetChanged = !held || held.url !== url || held.header_name !== headerName;
        // "Keep the saved secret" (omitted or empty) can't be honoured when the saved one can't be
        // read: say so rather than quietly saving without it. Text replaces and null clears, as
        // ever; a changed target drops the secret by rule anyway.
        if (cannotOpen && sent === undefined && !targetChanged) throw cannotKeep();
        // Omitted or an empty field: kept, unless the address or header moved (SEC-1c): then the
        // old one is dropped, not carried to another receiver.
        const secret: string | null =
          sent !== undefined ? sent : targetChanged ? null : priorSecret;
        const secretChanged = secret !== priorSecret;
        const config: LabelWebhookConfig = { secret, params, url, headerName };
        const changed = held
          ? [
              ...(held.url !== url ? ['url'] : []),
              ...(held.header_name !== headerName ? ['header_name'] : []),
              ...(JSON.stringify(prior?.config.params ?? null) !== JSON.stringify(params)
                ? ['params']
                : []),
            ]
          : ['url', ...(headerName ? ['header_name'] : []), ...(hasKeys(params) ? ['params'] : [])];
        const id = held?.id;
        const sealedId = id ?? newId();
        const sealed = JSON.stringify(sealLabelWebhookConfig(keys.current, sealedId, config));
        if (id) {
          const res = await client.query(
            `UPDATE public.label_webhooks
                SET url = $2, header_name = $3, config_ciphertext = $4::jsonb, key_version = $5
              WHERE id = $1`,
            [id, url, headerName, sealed, keys.current.keyVersion],
          );
          // The row is locked by this transaction: it cannot have gone since the check above.
          if (res.rowCount === 0) throw conflict('The label webhook was removed. Save it again.');
        } else {
          await client
            .query(
              `INSERT INTO public.label_webhooks (id, location_id, url, header_name,
                                                config_ciphertext, key_version, created_by)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6, kept.current_user_id())`,
              [sealedId, locationId, url, headerName, sealed, keys.current.keyVersion],
            )
            .catch((e: unknown) => {
              // Two first saves at once: the other one won the one-per-location row.
              if ((e as { code?: string }).code === '23505') {
                throw conflict('Someone else just set up the label webhook. Reload and try again.');
              }
              throw e;
            });
        }
        const row = (await rowOf(client, locationId)) as Row;
        // What changed, never a value: no address, no header, no parameter, no secret.
        await audited(tx, {
          locationId,
          actor: actorOf(scope),
          action: existing ? 'label_webhook.update' : 'label_webhook.connect',
          entity: { type: 'label_webhook', id: sealedId },
          after: {
            changed,
            ...(secretChanged ? { secret_changed: true } : {}),
          },
          requestId: req.id,
        });
        return { status: 200, body: { webhook: view(row, config) } };
      });
    },
  );

  app.delete(
    '/api/v1/locations/:id/label-webhook',
    { schema: { params: IdParams } },
    async (req, reply) => {
      const locationId = req.params.id.toLowerCase();
      return scopedWrite(pools, req, reply, async (tx, client, scope) => {
        requireNoToken(scope);
        await requireSettings(client, locationId);
        const row = await rowOf(client, locationId);
        if (!row) throw notFound();
        await client.query('DELETE FROM public.label_webhooks WHERE id = $1', [row.id]);
        await audited(tx, {
          locationId,
          actor: actorOf(scope),
          action: 'label_webhook.disconnect',
          entity: { type: 'label_webhook', id: row.id },
          before: { configured: true },
          requestId: req.id,
        });
        return { status: 204, body: undefined };
      });
    },
  );

  // A sample label to the saved receiver, now. No audit row: it changes nothing (route
  // catalogue allowlist); setting the webhook up and removing it are audited.
  app.post(
    '/api/v1/locations/:id/label-webhook/test',
    { schema: { params: IdParams, response: { 200: SendResult } } },
    async (req, reply) => {
      const locationId = req.params.id.toLowerCase();
      const scope = requireScope(req);
      await scopedRead(pools, req, async (_tx, client, s) => {
        requireNoToken(s);
        await requireSettings(client, locationId);
      });
      const decision = await reserveInWindow(
        pools.auth,
        limiterKey('label-webhook-test', scope.userId),
        TESTS_PER_MINUTE,
        60,
      );
      if (!decision.allowed) throw rateLimited(reply, decision.retryAfter);
      const opened = await openOf(locationId);
      if (!opened) throw notFound();
      const result = await sendLabel({
        url: opened.url,
        headerName: opened.headerName,
        config: opened.config,
        payload: labelPayloadSample(deps.env.KEPT_PUBLIC_URL, opened.config.params),
        allowPrivate: await allowPrivateAddresses(pools),
        ...(timeoutMs ? { timeoutMs } : {}),
      });
      return result.ok
        ? { ok: true, status: result.status }
        : {
            ok: false,
            ...(result.status !== undefined ? { status: result.status } : {}),
            error: result.error,
          };
    },
  );

  // --- using it --------------------------------------------------------------------------------

  app.get(
    '/api/v1/locations/:id/label-webhook/status',
    {
      config: inLocation,
      schema: { params: IdParams, response: { 200: z.object({ configured: z.boolean() }) } },
    },
    async (req) => {
      const locationId = req.params.id.toLowerCase();
      const configured = await scopedRead(pools, req, async (_tx, client, scope) => {
        requireNoToken(scope);
        const { role } = await requireMembership(client, locationId);
        requireCan(role, 'labels.use');
        // The door answers a boolean: no address, no header name, no parameter.
        const { rows } = await client.query<{ configured: boolean }>(
          'SELECT kept.label_webhook_configured($1) AS configured',
          [locationId],
        );
        return rows[0]?.configured === true;
      });
      // "Set up" means one that can be sent to: a row this server can't open is not, until an
      // admin saves it again or removes it (the print button then stays the browser's).
      return { configured: configured && (await usable(locationId)) };
    },
  );

  app.post(
    '/api/v1/locations/:id/label-webhook/print',
    {
      config: inLocation,
      schema: {
        params: IdParams,
        body: PrintBody,
        response: {
          200: z.object({
            ok: z.literal(true),
            status: z.number().int(),
            auditRecorded: z.literal(false).optional(),
          }),
        },
      },
    },
    async (req, reply) => {
      const locationId = req.params.id.toLowerCase();
      const scope = requireScope(req);
      const { target } = req.body;
      const copies = req.body.copies ?? 1;

      const keyHeader = req.headers[IDEMPOTENCY_HEADER];
      const key = (Array.isArray(keyHeader) ? keyHeader[0] : keyHeader)?.trim() || undefined;
      const requestHash = hashRequest(req.method, req.url, req.body);

      // 1. As the caller: may they print here, is a webhook set up, and did this very request
      //    (same Idempotency-Key) already go out? Then its answer is replayed: no second send,
      //    no second audit row.
      const replay = await scopedRead(pools, req, async (tx, client) => {
        const { role } = await requireMembership(client, locationId);
        requireCan(role, 'labels.use');
        const stored = key ? await storedResponse(tx, scope.userId, key, requestHash) : null;
        if (stored) return stored;
        const { rows } = await client.query<{ configured: boolean }>(
          'SELECT kept.label_webhook_configured($1) AS configured',
          [locationId],
        );
        if (rows[0]?.configured !== true) throw notFound();
        return null;
      });
      if (replay) {
        reply.header(REPLAYED_HEADER, 'true');
        reply.code(replay.status as 200); // a stored 502 replays as itself
        return replay.body as { ok: true; status: number };
      }
      // 2. The sealed target and parameters (kept_system, now that the checks have passed).
      const opened = await openOf(locationId);
      if (!opened) throw notFound();
      // 3. The label's data, read as the caller: an object they can't see, or one in another
      //    location, is a 404 whatever the id.
      const payload = await scopedRead(pools, req, async (_tx, client) => {
        // The object's location first: a label of another location is a 404 whatever else is
        // true of it (no short code yet, say), never a 409 that confirms it exists.
        const { rows } = await client.query<{ location_id: string }>(
          `SELECT location_id FROM public.${target.kind === 'place' ? 'places' : 'things'}
            WHERE id = $1 AND deleted_at IS NULL`,
          [target.id.toLowerCase()],
        );
        if (rows[0]?.location_id !== locationId) throw notFound();
        try {
          return await labelPayload(client, {
            target,
            copies,
            publicUrl: deps.env.KEPT_PUBLIC_URL,
            params: opened.config.params,
            now: new Date(),
          });
        } catch (e) {
          if (e instanceof LabelCodePendingError) {
            throw new AppError('label_code_pending', 409);
          }
          throw e;
        }
      });
      if (payload.location.id !== locationId) throw notFound();

      const decision = await reserveInWindow(
        pools.auth,
        limiterKey('label-webhook-print', locationId),
        PRINTS_PER_MINUTE,
        60,
      );
      if (!decision.allowed) throw rateLimited(reply, decision.retryAfter);

      // 4. The POST, with no database transaction of ours open.
      //    Known limits: two concurrent requests with the same Idempotency-Key both pass step 1
      //    (nothing is stored yet) and may both send; the key row is written only in step 5, so
      //    the second one then replays the first's answer but the label has gone out twice. And
      //    when the audit write fails (`auditRecorded: false` below) no key is stored, so a
      //    repeat with that key sends again. Both sends carry the same Kept-Delivery (derived
      //    from the key and the request), which is what lets the receiver drop the second.
      const result = await sendLabel({
        url: opened.url,
        headerName: opened.headerName,
        config: opened.config,
        payload,
        allowPrivate: await allowPrivateAddresses(pools),
        // The same key and request is the same delivery, so the receiver can drop a send it
        // already took when a repeat reaches it (see the known limits above).
        ...(key ? { deliveryKey: `${scope.userId}|${key}|${requestHash}` } : {}),
        ...(timeoutMs ? { timeoutMs } : {}),
      });

      // 5. The audit and the Idempotency-Key row, afterwards, in ONE transaction of their own,
      //    for a failure as much as for a success. Not scopedWrite: that would run the send inside
      //    it. Once this commits, a repeat with the key is answered from the stored row.
      const failure = result.ok
        ? null
        : new AppError('webhook_failed', 502, hintOf(result.error), {
            reason: result.error,
            ...(result.status !== undefined ? { status: result.status } : {}),
          });
      const answer = failure
        ? {
            status: 502,
            body: {
              ...failure.extra,
              error: failure.message,
              code: failure.code,
              ...(failure.hint !== undefined ? { hint: failure.hint } : {}),
            },
          }
        : { status: 200, body: { ok: true as const, status: result.ok ? result.status : 0 } };
      let auditRecorded = true;
      try {
        const written = await withScope(pools.app, scope, async (tx, client) => {
          const record = async () => {
            // A label the receiver took counts as printed, as "Printed OK?" on a batch makes it:
            // the first time is kept. A refusal or a timeout leaves it unprinted. Same transaction
            // as the audit and the key, so a repeat of this request never gets here again.
            if (result.ok) {
              await client.query(
                `UPDATE public.short_ids SET printed_at = coalesce(printed_at, now())
                  WHERE code = $1 AND location_id = $2 AND state = 'assigned'`,
                [payload.short_code, locationId],
              );
            }
            await audited(tx, {
              locationId,
              actor: actorOf(scope),
              action: 'label_webhook.print',
              entity: { type: 'label_webhook', id: opened.id },
              after: {
                kind: target.kind,
                id: target.id,
                copies,
                status: result.ok ? 'sent' : result.error,
              },
              requestId: req.id,
            });
            return answer;
          };
          return key ? withIdempotency(tx, scope.userId, key, requestHash, record) : record();
        });
        // A concurrent twin committed its answer first: this one is its replay.
        if ('replayed' in written && written.replayed) {
          reply.header(REPLAYED_HEADER, 'true');
          reply.code(written.status as 200);
          return written.body as { ok: true; status: number };
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        // The label has gone out and cannot be taken back: say so rather than 500, and keep the
        // reason in the log (never the secret). Nothing is stored for the key, so a repeat sends
        // again.
        auditRecorded = false;
        req.log.error({ err }, 'label webhook audit failed after the send');
      }

      if (failure) throw failure;
      return {
        ok: true as const,
        status: result.ok ? result.status : 0,
        ...(auditRecorded ? {} : { auditRecorded: false as const }),
      };
    },
  );
}

const hasKeys = (o: object) => Object.keys(o).length > 0;
