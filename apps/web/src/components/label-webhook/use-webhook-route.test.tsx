/**
 * Where a "Print" goes when the browser has no connection (kept#624, the maintainer's offline
 * question): the status query is a normal read, but react-query's default `networkMode: 'online'`
 * pauses a query while the browser is offline, and a paused `fetchQuery` never settles. A press
 * would then do nothing at all. The press must fall back to the browser way, which works offline.
 */
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedLabelWebhook } from '@/api/label-webhook/mock';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { useWebhookRoute } from './use-webhook-route';

const L = IDS.home;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => onlineManager.setOnline(true));
afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe('useWebhookRoute without a connection', () => {
  it('a press with no connection falls back to the browser instead of doing nothing', async () => {
    // What a browser does with no connection: fetch rejects, it does not answer.
    const fetchSpy = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetchSpy);
    onlineManager.setOnline(false);
    const { result } = renderHook(() => useWebhookRoute(L), { wrapper });
    const webhook = vi.fn();
    const browser = vi.fn();
    result.current.decide(webhook, browser);
    await waitFor(() => expect(browser).toHaveBeenCalledTimes(1), { timeout: 2_000 });
    expect(webhook).not.toHaveBeenCalled();
    // The status was asked for (and failed), it was not skipped by a paused query.
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('with a connection the same press still goes to the webhook', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, L);
    vi.stubGlobal('fetch', createMockApi(state).fetch);
    const { result } = renderHook(() => useWebhookRoute(L), { wrapper });
    const webhook = vi.fn();
    const browser = vi.fn();
    result.current.decide(webhook, browser);
    await waitFor(() => expect(webhook).toHaveBeenCalledTimes(1), { timeout: 2_000 });
    expect(browser).not.toHaveBeenCalled();
  });
});
