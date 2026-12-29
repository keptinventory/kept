/**
 * The label webhook's fetchers, keys and hooks (kept#624) over ./types.ts and ./paths.ts.
 *
 * A failed print is an `ApiError` with code `webhook_failed` (502): `details.reason` says why
 * (`http_500`, `timeout`, `network`, …), `hint` is the sentence for the person. A 409
 * `label_code_pending` (no short code yet) and a 400 `private_address` come back as the same
 * kind of error.
 */
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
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

/**
 * The body as it is sent: `copies` always set, so the server's request hash (over the body) and
 * this client's fingerprint describe the same request whether or not the caller named a count.
 */
const normalized = (body: PrintLabelBody): Required<PrintLabelBody> => ({
  target: { kind: body.target.kind, id: body.target.id },
  copies: body.copies ?? 1,
});

export const labelWebhookApi = {
  config: (locationId: string) => api.get<LabelWebhookResponse>(p.config(locationId)),
  save: (locationId: string, body: LabelWebhookInput) =>
    api.put<{ webhook: LabelWebhook }>(p.config(locationId), body),
  remove: (locationId: string) => api.del(p.config(locationId)),
  status: (locationId: string) => api.get<LabelWebhookStatus>(p.status(locationId)),
  test: (locationId: string) => api.post<LabelWebhookTestResult>(p.test(locationId)),
  /** The same `idempotencyKey` on a retry: a label that already went out is answered, not resent. */
  print: (locationId: string, body: PrintLabelBody, idempotencyKey: string) =>
    api.post<PrintResult>(p.print(locationId), normalized(body), {
      [IDEMPOTENCY_KEY]: idempotencyKey,
    }),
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

/**
 * The status is read even with no connection. react-query's default (`online`) pauses a query
 * while the browser is offline, and a paused one never settles: a press on "Print" waiting for
 * the answer would then do nothing, where the browser way works offline. Asked anyway, the read
 * fails at once and counts as "no webhook" (`useWebhookRoute`).
 */
export const STATUS_NETWORK_MODE = 'always' as const;

/** Whether printing to the webhook is set up here: every member may ask. */
export function useLabelWebhookStatus(locationId: string, enabled = true) {
  return useQuery({
    queryKey: labelWebhookKeys.status(locationId),
    queryFn: () => labelWebhookApi.status(locationId),
    enabled,
    staleTime: 60_000,
    retry: false,
    networkMode: STATUS_NETWORK_MODE,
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
    // The variables hold the secret just typed: drop the mutation (and them) as soon as it is
    // not observed, rather than keeping them for the cache's default five minutes.
    gcTime: 0,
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
 * Whether Kept itself answered (a 200, or an error with a Kept code such as 502 `webhook_failed`
 * or a 409), so the server has stored the reply under the key. No answer (`offline`), or a 5xx
 * that carries no Kept code (a proxy's 502/504 page, which maps to `internal`), says nothing about
 * whether the server sent the label: the key must be kept for the retry.
 */
export function keptAnswered(e: unknown): boolean {
  return isApiError(e) && e.status > 0 && e.code !== 'offline' && e.code !== 'internal';
}

export class PrintBusyError extends Error {
  constructor() {
    super('A label is already being sent.');
    this.name = 'PrintBusyError';
  }
}

/**
 * Print a label. One click is one Idempotency-Key. The same key is sent again only when Kept gave
 * no answer (`keptAnswered`: offline, or a proxy's 5xx; the label may have gone out, so a repeat
 * must not print twice) and for the very same label and copies. Any Kept answer ends the click:
 * the server stores a 502 under its key and replays it, so "Try again" after a refusal needs a
 * new key.
 *
 * One print at a time: while one is running, `mutate`/`mutateAsync` do nothing (the latter
 * rejects with `PrintBusyError`). The caller still has to disable its button while `isPending`;
 * this guard is for the double click that lands before React has re-rendered.
 *
 * `opts.onSuccess` runs with the answer and the body that was sent, even when the component has
 * unmounted meanwhile.
 */
export function usePrintLabel(
  locationId: string,
  opts: { onSuccess?: (result: PrintResult, body: PrintLabelBody) => void } = {},
) {
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  const busy = useRef(false);
  const m = useMutation<PrintResult, Error, PrintLabelBody>({
    // Never held back for a connection that comes back: a paused send would go out later, even
    // after "Print in browser instead", and the label would print twice. Offline fails at once.
    networkMode: 'always',
    mutationFn: (body) => {
      const f = fingerprint(body);
      if (last.current?.fingerprint !== f) last.current = { fingerprint: f, key: newPrintKey() };
      return labelWebhookApi.print(locationId, body, last.current.key);
    },
    // Options of the hook, not of one `mutate` call: they still run when the component that
    // asked has gone by the time Kept answers (a sheet closed while the label was sending).
    onSuccess: (result, body) => {
      last.current = null;
      opts.onSuccess?.(result, body);
    },
    onError: (e) => {
      if (keptAnswered(e)) last.current = null;
    },
    onSettled: () => {
      busy.current = false;
    },
  });
  const { mutate, mutateAsync } = m;
  // Stable between renders (react-query's own are), so an effect or a memo that lists them as a
  // dependency doesn't run again on every render.
  const guardedMutate = useCallback(
    ((body, options) => {
      if (busy.current) return;
      busy.current = true;
      mutate(body, options);
    }) as typeof mutate,
    [mutate],
  );
  const guardedMutateAsync = useCallback(
    ((body, options) => {
      if (busy.current) return Promise.reject(new PrintBusyError());
      busy.current = true;
      return mutateAsync(body, options);
    }) as typeof mutateAsync,
    [mutateAsync],
  );
  return { ...m, mutate: guardedMutate, mutateAsync: guardedMutateAsync };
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
