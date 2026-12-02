import { eventId, postWebhook, type WebhookFetch, type WebhookResult } from '../notify/webhook.js';
import type { LabelWebhookConfig } from './config.js';
import type { LabelPayload } from './payload.js';

// One label's POST to a location's webhook (kept#624). The receiver gets the payload as the body
// (the shape kept#421 approved), `kept-event: label.print`, and a `kept-delivery` that is the same
// for the same object at the same time, so a receiver can drop a repeat.
//
// Authentication is optional and follows what the person set up:
// - a secret and a header name: the secret in that header, plus `Kept-Signature`;
// - a secret without a header name: `Kept-Signature` only;
// - no secret: no auth header and no signature, even when a header name is saved (a header with
//   nothing in it is never sent).
// The answer carries the delivery code and the HTTP status, never what the receiver wrote back
// (postWebhook doesn't read the body).

export type SendLabelArgs = {
  /** From the SEALED config (connection.ts), never the plain columns. */
  url: string;
  headerName: string | null;
  config: LabelWebhookConfig;
  payload: LabelPayload;
  allowPrivate: boolean;
  timeoutMs?: number;
  fetchFor?: WebhookFetch;
};

export function sendLabel(args: SendLabelArgs): Promise<WebhookResult> {
  const { config, payload } = args;
  return postWebhook({ url: args.url, secret: config.secret ?? '' }, payload, {
    allowPrivate: args.allowPrivate,
    unsigned: !config.secret,
    deliveryId: eventId('label', payload.id, payload.sent_at),
    ...(config.secret && args.headerName ? { headers: { [args.headerName]: config.secret } } : {}),
    ...(args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {}),
    ...(args.fetchFor ? { fetchFor: args.fetchFor } : {}),
  });
}
