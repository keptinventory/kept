/**
 * The label webhook's web layer answers the server's contract through the real fetchers and hooks
 * (./queries.ts): every path in ./paths.ts has a mock handler; a member asks the status and never
 * sees the address; the configuration never carries the secret and follows the server's PUT rules
 * (omitted = empty, empty secret keeps, null clears, a moved address drops it); a failed print is
 * an ApiError with the server's `reason`; a print sends one Idempotency-Key per click, kept for a
 * retry only when Kept gave no answer (offline, a proxy's 5xx) and renewed after any Kept answer;
 * one print runs at a time; and save/remove refresh the configuration and the status.
 */
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiError, isApiError } from '../client';
import { IDS, type MockState, memberScenario, ownerScenario } from '../mock/fixtures';
import { createMockApi } from '../mock/server';
import { failLabelWebhook, labelsSent, labelWebhookMockRoutes, seedLabelWebhook } from './mock';
import { LABEL_WEBHOOK_METHODS, labelWebhookPaths } from './paths';
import {
  labelWebhookApi as api,
  keptAnswered,
  PrintBusyError,
  printFailure,
  usePrintLabel,
  useRemoveLabelWebhook,
  useSaveLabelWebhook,
} from './queries';

const THING = { kind: 'thing', id: '01926f00-0000-7000-8000-000000000001' } as const;
const L = IDS.home;

let calls: ReturnType<typeof createMockApi>['calls'];
const use = (state: MockState) => {
  const mock = createMockApi(state);
  calls = mock.calls;
  vi.stubGlobal('fetch', mock.fetch);
  return state;
};
beforeEach(() => use(ownerScenario()));
afterEach(() => {
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});

const fail = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  if (!isApiError(e)) throw new Error('expected an ApiError');
  return e as ApiError;
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);

describe('the label webhook mock', () => {
  it('has a handler for every path and method the web calls', () => {
    const routes = labelWebhookMockRoutes(ownerScenario());
    const matches = (template: string, path: string) =>
      new RegExp(
        `^${template
          .split('/')
          .map((part) => (part.startsWith('%3A') ? '[^/]+' : part))
          .join('/')}$`,
      ).test(path);
    const missing: string[] = [];
    for (const [key, methods] of Object.entries(LABEL_WEBHOOK_METHODS)) {
      const path = labelWebhookPaths[key as keyof typeof labelWebhookPaths]('a');
      for (const method of methods)
        if (!routes.some((r) => r.method === method && matches(r.template, path)))
          missing.push(`${method} ${path}`);
    }
    expect(missing).toEqual([]);
  });

  it('status_works_for_member_and_hides_url', async () => {
    const state = use(memberScenario());
    const home = state.locations.find((l) => l.role === 'member' && l.modules.includes('labels'));
    if (!home) throw new Error('the member scenario has no labels location');
    expect(await api.status(home.id)).toEqual({ configured: false });
    seedLabelWebhook(state, home.id, {
      url: 'https://labels.example.com/hook',
      headerName: 'X-Token',
      secret: 's3cret',
    });
    const status = await api.status(home.id);
    expect(status).toEqual({ configured: true });
    expect(JSON.stringify(status)).not.toMatch(/labels\.example|X-Token|s3cret/);
    // …and the configuration stays closed to a member.
    expect((await fail(api.config(home.id))).status).toBe(403);
  });

  it('config_hides_secret', async () => {
    expect(await api.config(L)).toEqual({ webhook: null });
    const saved = await api.save(L, {
      url: 'https://labels.example.com/hook',
      headerName: 'X-Token',
      secret: 'top-secret-value',
      params: { printer: 'front' },
    });
    expect(saved.webhook).toMatchObject({
      url: 'https://labels.example.com/hook',
      headerName: 'X-Token',
      params: { printer: 'front' },
      hasSecret: true,
    });
    const read = await api.config(L);
    expect(read.webhook?.hasSecret).toBe(true);
    expect(JSON.stringify([saved, read])).not.toContain('top-secret-value');
    expect(Object.keys(read.webhook ?? {}).sort()).toEqual([
      'hasSecret',
      'headerName',
      'params',
      'updatedAt',
      'url',
    ]);
  });

  it('follows the PUT rules for the secret', async () => {
    const url = 'https://labels.example.com/hook';
    await api.save(L, { url, headerName: 'X-Token', secret: 'one' });
    // An empty field keeps it …
    expect((await api.save(L, { url, headerName: 'X-Token', secret: '' })).webhook.hasSecret).toBe(
      true,
    );
    // … a moved address drops it (the form must say "enter the secret again") …
    expect(
      (await api.save(L, { url: 'https://other.example.com/x', headerName: 'X-Token', secret: '' }))
        .webhook.hasSecret,
    ).toBe(false);
    // … null clears it, and a left-out header name/params are saved as empty.
    await api.save(L, { url, headerName: 'X-Token', secret: 'two' });
    const cleared = await api.save(L, { url, headerName: 'X-Token', secret: null });
    expect(cleared.webhook.hasSecret).toBe(false);
    const bare = await api.save(L, { url });
    expect(bare.webhook).toMatchObject({ headerName: null, params: {} });
  });

  it('refuses a private address and removes the webhook', async () => {
    const e = await fail(api.save(L, { url: 'https://private.example/x' }));
    expect([e.status, e.code]).toEqual([400, 'private_address']);
    await api.save(L, { url: 'https://labels.example.com/hook' });
    await api.remove(L);
    expect(await api.config(L)).toEqual({ webhook: null });
    expect((await fail(api.remove(L))).status).toBe(404);
  });

  it('tests the receiver with a sample', async () => {
    const state = use(ownerScenario());
    expect((await fail(api.test(L))).status).toBe(404);
    seedLabelWebhook(state, L);
    expect(await api.test(L)).toEqual({ ok: true, status: 200 });
    failLabelWebhook(state, 'http_500');
    expect(await api.test(L)).toEqual({ ok: false, status: 500, error: 'http_500' });
  });

  it('print_error_exposes_code', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    failLabelWebhook(state, 'http_500');
    const refused = await fail(api.print(L, { target: THING }, 'k1'));
    expect([refused.status, refused.code]).toEqual([502, 'webhook_failed']);
    expect(refused.hint).toBe('The receiver refused the label.');
    expect(refused.details).toMatchObject({ reason: 'http_500', status: 500 });
    expect(printFailure(refused.details)).toEqual({ reason: 'http_500', status: 500 });

    failLabelWebhook(state, 'timeout');
    const slow = await fail(api.print(L, { target: THING }, 'k2'));
    expect(slow.details).toEqual({ reason: 'timeout' });
    expect(slow.hint).toBe('The receiver did not answer in time.');
    expect(printFailure(slow.details)).toEqual({ reason: 'timeout' });
    expect(printFailure({})).toBeNull();
    expect(labelsSent(state)).toEqual([]);
  });

  it('prints, bounds the copies and answers a repeated key from its first answer', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    expect(await api.print(L, { target: THING, copies: 2 }, 'same')).toEqual({
      ok: true,
      status: 200,
    });
    expect(await api.print(L, { target: THING, copies: 2 }, 'same')).toEqual({
      ok: true,
      status: 200,
    });
    expect(labelsSent(state)).toHaveLength(1);
    expect((await fail(api.print(L, { target: THING, copies: 3 }, 'same'))).code).toBe(
      'idempotency_mismatch',
    );
    expect((await fail(api.print(L, { target: THING, copies: 100 }, 'x'))).status).toBe(400);
    expect((await fail(api.print(L, { target: THING, copies: 0 }, 'y'))).status).toBe(400);
  });
});

describe('the label webhook hooks', () => {
  it('usePrintLabel hands out the same mutate functions on every render', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    vi.stubGlobal('fetch', createMockApi(state).fetch as typeof fetch);
    const { result, rerender } = renderHook(() => usePrintLabel(L), { wrapper });
    const { mutate, mutateAsync } = result.current;
    rerender();
    await act(async () => {
      await result.current.mutateAsync({ target: THING });
    });
    rerender();
    expect(result.current.mutate).toBe(mutate);
    expect(result.current.mutateAsync).toBe(mutateAsync);
  });

  it('a print with the connection gone fails at once and is never held back to send later', async () => {
    // The status was read while online (the sheet opened on it), then the connection dropped.
    // react-query's default network mode would pause the send ("Sending…" with no end) and send
    // it when the connection returns, even after "Print in browser instead": a label twice.
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    const mock = createMockApi(state);
    let printAttempts = 0;
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === labelWebhookPaths.print(L)) {
        printAttempts += 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return mock.fetch(input, init);
    }) as typeof fetch);
    const { result } = renderHook(() => usePrintLabel(L), { wrapper });
    onlineManager.setOnline(false);
    await act(async () => {
      await result.current.mutateAsync({ target: THING }).catch(() => undefined);
    });
    // The rejected press reaches the hook's state a render later; wait for it rather than race it.
    await waitFor(() => expect(result.current.error).toMatchObject({ code: 'offline' }));
    expect(result.current.isPaused).toBe(false);
    expect(printAttempts).toBe(1);
    // The connection coming back sends nothing: the press already ended.
    await act(async () => {
      onlineManager.setOnline(true);
    });
    expect(printAttempts).toBe(1);
    expect(labelsSent(state)).toHaveLength(0);
  });

  it('sends one Idempotency-Key per click, the same one only when no answer came', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    const mock = createMockApi(state);
    let offline = true;
    // Every attempt's key, including the one that never got an answer.
    const keys: string[] = [];
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (String(input) === labelWebhookPaths.print(L)) keys.push(headers['idempotency-key'] ?? '');
      return offline ? Promise.reject(new TypeError('Failed to fetch')) : mock.fetch(input, init);
    }) as typeof fetch);
    const { result } = renderHook(() => usePrintLabel(L), { wrapper });
    const click = async (body: Parameters<typeof result.current.mutateAsync>[0]) => {
      await act(async () => {
        await result.current.mutateAsync(body).catch(() => undefined);
      });
    };

    // No answer (offline): the retry of the same label is the same request, so the same key.
    await click({ target: THING });
    await waitFor(() => expect(result.current.error).toMatchObject({ code: 'offline' }));
    offline = false;
    await click({ target: THING });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(labelsSent(state)).toHaveLength(1);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);

    // A success ends the click: the next one is a new key, and so is another copy count.
    await click({ target: THING });
    await click({ target: THING, copies: 2 });
    // A refusal is an answer, stored under its key by the server: "Try again" is a new key.
    failLabelWebhook(state, 'http_500');
    await click({ target: THING });
    await click({ target: THING });
    expect(keys).toHaveLength(6);
    expect(new Set(keys).size).toBe(5);
  });

  it('keeps the key when a proxy answers 5xx without a Kept body, renews it after a Kept answer', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    const mock = createMockApi(state);
    let proxy = true;
    const keys: string[] = [];
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (String(input) === labelWebhookPaths.print(L)) keys.push(headers['idempotency-key'] ?? '');
      return proxy
        ? Promise.resolve(new Response('<html>Bad Gateway</html>', { status: 504 }))
        : mock.fetch(input, init);
    }) as typeof fetch);
    const { result } = renderHook(() => usePrintLabel(L), { wrapper });
    const click = async () => {
      await act(async () => {
        await result.current.mutateAsync({ target: THING }).catch(() => undefined);
      });
    };

    await click();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(keptAnswered(result.current.error)).toBe(false);
    await click(); // the proxy again: still the same key
    proxy = false;
    failLabelWebhook(state, 'http_500'); // now Kept answers, with a 502 webhook_failed
    await click();
    await waitFor(() => expect(result.current.error).toMatchObject({ code: 'webhook_failed' }));
    expect(keptAnswered(result.current.error)).toBe(true);
    await click(); // after Kept's own answer: a new key
    expect(keys).toHaveLength(4);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it("refuses a second print while one is running and keeps the first one's key", async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    const mock = createMockApi(state);
    const keys: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      keys.push(headers['idempotency-key'] ?? '');
      await gate;
      return mock.fetch(input, init);
    }) as typeof fetch);
    const { result } = renderHook(() => usePrintLabel(L), { wrapper });
    let first: Promise<unknown> = Promise.resolve();
    let second: unknown;
    await act(async () => {
      first = result.current.mutateAsync({ target: THING });
      // Same tick, before any re-render: another click, another label.
      second = await result.current
        .mutateAsync({ target: THING, copies: 5 })
        .catch((e: unknown) => e);
      result.current.mutate({ target: THING, copies: 6 });
      release();
      await first;
    });
    expect(second).toBeInstanceOf(PrintBusyError);
    expect(keys).toHaveLength(1);
    expect(labelsSent(state)).toEqual([{ locationId: L, body: { target: THING, copies: 1 } }]);
    // Free again once it settled.
    await act(async () => {
      await result.current.mutateAsync({ target: THING, copies: 2 });
    });
    expect(keys).toHaveLength(2);
  });

  it("sends copies always, so the body matches the key's fingerprint", async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    await api.print(L, { target: THING }, 'n1');
    expect(calls.find((c) => c.path === labelWebhookPaths.print(L))?.body).toEqual({
      target: THING,
      copies: 1,
    });
  });
});

describe('save and remove refresh what the screens read', () => {
  const clientWith = () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const spy = vi.spyOn(qc, 'invalidateQueries');
    const wrap = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return { qc, spy, wrap };
  };
  const invalidated = (spy: ReturnType<typeof clientWith>['spy']) =>
    spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey)).sort();
  const BOTH = [
    JSON.stringify(['label-webhook', 'config', L]),
    JSON.stringify(['label-webhook', 'status', L]),
  ].sort();

  it('save invalidates the configuration and the status', async () => {
    use(ownerScenario());
    const { spy, wrap } = clientWith();
    const { result } = renderHook(() => useSaveLabelWebhook(L), { wrapper: wrap });
    await act(async () => {
      await result.current.mutateAsync({ url: 'https://labels.example.com/hook' });
    });
    expect(invalidated(spy)).toEqual(BOTH);
  });

  it('remove invalidates the configuration and the status', async () => {
    const state = use(ownerScenario());
    seedLabelWebhook(state, L);
    const { spy, wrap } = clientWith();
    const { result } = renderHook(() => useRemoveLabelWebhook(L), { wrapper: wrap });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(invalidated(spy)).toEqual(BOTH);
    expect(await api.status(L)).toEqual({ configured: false });
  });

  it('does not keep the typed secret in the mutation cache', async () => {
    use(ownerScenario());
    const { qc, wrap } = clientWith();
    const { result, unmount } = renderHook(() => useSaveLabelWebhook(L), { wrapper: wrap });
    await act(async () => {
      await result.current.mutateAsync({ url: 'https://labels.example.com/hook', secret: 'typed' });
    });
    unmount();
    await waitFor(() => expect(qc.getMutationCache().getAll()).toHaveLength(0));
  });
});
