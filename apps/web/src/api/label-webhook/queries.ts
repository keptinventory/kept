/**
 * The label webhook's fetchers, keys and hooks (kept#624) over ./types.ts and ./paths.ts.
 *
 * A failed print is an `ApiError` with code `webhook_failed` (502): `details.reason` says why
 * (`http_500`, `timeout`, `network`, …), `hint` is the sentence for the person. A 409
 * `label_code_pending` (no short code yet) and a 400 `private_address` come back as the same
 * kind of error.
 */
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { api, isApiError } from '../client';
import { labelWebhookPaths as p } from './paths';
import type {
  LabelWebhook,
  LabelWebhookInput,
  LabelWebhookResponse,
  LabelWebhookStatus,
  LabelWebhookTestResult,
  PrintFailureDetails,
  PrintLabelBody,
  PrintResult,
} from './types';

export const labelWebhookKeys = {
  all: ['label-webhook'] as const,
  config: (locationId: string) => ['label-webhook', 'config', locationId] as const,
  status: (locationId: string) => ['label-webhook', 'status', locationId] as const,
};

export const IDEMPOTENCY_KEY = 'idempotency-key';

/** A fresh key for one print click. */
export const newPrintKey = (): string => crypto.randomUUID();

export const labelWebhookApi = {
  config: (locationId: string) => api.get<LabelWebhookResponse>(p.config(locationId)),
  save: (locationId: string, body: LabelWebhookInput) =>
    api.put<{ webhook: LabelWebhook }>(p.config(locationId), body),
  remove: (locationId: string) => api.del(p.config(locationId)),
  status: (locationId: string) => api.get<LabelWebhookStatus>(p.status(locationId)),
  test: (locationId: string) => api.post<LabelWebhookTestResult>(p.test(locationId)),
  /** The same `idempotencyKey` on a retry: a label that already went out is answered, not resent. */
  print: (locationId: string, body: PrintLabelBody, idempotencyKey: string) =>
    api.post<PrintResult>(p.print(locationId), body, { [IDEMPOTENCY_KEY]: idempotencyKey }),
};

/** The configuration, for owners and admins only (the server answers anyone else 403). */
export function useLabelWebhook(locationId: string, enabled = true) {
  return useQuery({
    queryKey: labelWebhookKeys.config(locationId),
    queryFn: () => labelWebhookApi.config(locationId),
    enabled,
    retry: false,
  });
}

/** Whether printing to the webhook is set up here: every member may ask. */
export function useLabelWebhookStatus(locationId: string, enabled = true) {
  return useQuery({
    queryKey: labelWebhookKeys.status(locationId),
    queryFn: () => labelWebhookApi.status(locationId),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

const refresh = (qc: QueryClient, locationId: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: labelWebhookKeys.config(locationId) }),
    qc.invalidateQueries({ queryKey: labelWebhookKeys.status(locationId) }),
  ]);

export function useSaveLabelWebhook(locationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LabelWebhookInput) => labelWebhookApi.save(locationId, body),
    onSuccess: () => refresh(qc, locationId),
  });
}

export function useRemoveLabelWebhook(locationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => labelWebhookApi.remove(locationId),
    onSuccess: () => refresh(qc, locationId),
  });
}

export function useTestLabelWebhook(locationId: string) {
  return useMutation({ mutationFn: () => labelWebhookApi.test(locationId) });
}

/** The request a key belongs to: a key is only reused for the very same request. */
const fingerprint = (body: PrintLabelBody) =>
  JSON.stringify([body.target.kind, body.target.id, body.copies ?? 1]);

/**
 * Print a label. One click is one Idempotency-Key. The same key is sent again only when the
 * request got no answer at all (`offline`: it may have reached the server, so a repeat must not
 * print twice) and for the very same label and copies. Any answer ends the click: the server
 * stores a 502 under its key and replays it, so "Try again" after a refusal needs a new key.
 */
export function usePrintLabel(locationId: string) {
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation<PrintResult, Error, PrintLabelBody>({
    mutationFn: (body) => {
      const f = fingerprint(body);
      if (last.current?.fingerprint !== f) last.current = { fingerprint: f, key: newPrintKey() };
      return labelWebhookApi.print(locationId, body, last.current.key);
    },
    onSuccess: () => {
      last.current = null;
    },
    onError: (e) => {
      // An answer (even a refusal) is stored under its key by the server: the next try is a new click.
      if (!(isApiError(e) && e.code === 'offline')) last.current = null;
    },
  });
}

/** A print's failure details, or null when the error is not a delivery failure. */
export function printFailure(details: Record<string, unknown>): PrintFailureDetails | null {
  return typeof details.reason === 'string'
    ? {
        reason: details.reason,
        ...(typeof details.status === 'number' ? { status: details.status } : {}),
      }
    : null;
}
