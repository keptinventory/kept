/**
 * The PWA shell: the manifest, the worker's routing, the update prompt's gates,
 * the share target's hand-over and the diagnostics report.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inventoryPaths } from '@/api/inventory/paths';
import { inventoryKeys } from '@/api/inventory/queries';
import { ownerScenario } from '@/api/mock/fixtures';
import { createMockApi, type MockApi, MockReply } from '@/api/mock/server';
import { AppProviders } from '@/app-providers';
import { ShareArrival } from '@/components/capture/share-arrival';
import { toastQueue } from '@/components/ui/toast';
import { MemoryStore, type SharedInto } from '@/offline/store';
import { expectLogicalOnly, renderUI } from '@/test/render';
import manifestText from '../../public/manifest.webmanifest?raw';
import { DiagnosticsPanel } from './diagnostics';
import { HTTP_BANNER_HINT, InsecureBanner, insecureBannerKey } from './insecure-banner';
import { PROBE_KEYS, type ProbeKey, type ProbeResult, reportText } from './probes';
import { addUpdateGate, Updates, uploadIdle } from './register';
import { claimShare, SHARE_MAX_FILES, shareFromForm } from './share-target';
import {
  cataloguesToKeep,
  isAuthenticatedPath,
  isHouseholdChunk,
  isIconChunk,
  isLocaleChunk,
  NAVIGATE_FALLBACK_DENYLIST,
} from './sw-routes';
import { UpdatePrompt } from './update-prompt';

afterEach(() => {
  act(() => toastQueue.clear());
});

describe('manifest.webmanifest', () => {
  const manifest = JSON.parse(manifestText);
  const publicFiles = Object.keys(import.meta.glob('../../public/*')).map((k) =>
    k.replace('../../public', ''),
  );

  it('installs standalone at the root, in the paper colour', () => {
    expect(manifest).toMatchObject({
      name: 'Kept',
      short_name: 'Kept',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#F2F1EC',
      background_color: '#F2F1EC',
    });
  });

  it('lists the icons, maskable included, and each exists', () => {
    const purposes = manifest.icons.map((i: { purpose: string }) => i.purpose);
    expect(purposes).toContain('maskable');
    for (const icon of manifest.icons as { src: string }[]) expect(publicFiles).toContain(icon.src);
  });

  it('offers Scan and Scan session on the app icon (#577), each with a 96 px PNG that exists', () => {
    expect(manifest.shortcuts).toEqual([
      {
        name: 'Scan',
        short_name: 'Scan',
        url: '/scan',
        icons: [{ src: '/shortcut-scan-96.png', sizes: '96x96', type: 'image/png' }],
      },
      {
        name: 'Scan session',
        short_name: 'Scan session',
        url: '/scan-session',
        icons: [{ src: '/shortcut-scan-session-96.png', sizes: '96x96', type: 'image/png' }],
      },
    ]);
    for (const s of manifest.shortcuts as { icons: { src: string }[] }[])
      for (const icon of s.icons) {
        expect(publicFiles).toContain(icon.src);
        // The PNG's own header says 96 × 96 (width and height at bytes 16 and 20).
        const png = readFileSync(join(import.meta.dirname, '../../public', icon.src));
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([96, 96]);
      }
  });

  it('is a share target for images and PDFs, POSTed as multipart to /share', () => {
    expect(manifest.share_target).toEqual({
      action: '/share',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [{ name: 'files', accept: ['image/*', 'application/pdf', '.pdf'] }],
      },
    });
  });
});

describe('the service worker routes', () => {
  it('never caches the API or files: they are NetworkOnly', () => {
    for (const p of ['/api', '/api/v1/me', '/f/abc', '/f'])
      expect(isAuthenticatedPath(p)).toBe(true);
    for (const p of ['/', '/assets/index-abc.js', '/apiary', '/files', '/fish', '/share'])
      expect(isAuthenticatedPath(p)).toBe(false);
  });

  it('keeps icon chunks at runtime, and never answers /api, /f or /share with the shell', () => {
    expect(isIconChunk('/assets/icons/drill-abc.js')).toBe(true);
    expect(isIconChunk('/assets/icons/DynamicIcon-abc.js')).toBe(true);
    expect(isIconChunk('/assets/index-abc.js')).toBe(false);
    expect(isLocaleChunk('/assets/locales/en-abc.js')).toBe(true);
    expect(isLocaleChunk('/assets/en-abc.js')).toBe(false);
    expect(isHouseholdChunk('/assets/household/household-sections-abc.js')).toBe(true);
    expect(isHouseholdChunk('/assets/household-sections-abc.js')).toBe(false);
    const denied = (p: string) => NAVIGATE_FALLBACK_DENYLIST.some((r) => r.test(p));
    expect(['/api/v1/me', '/f/abc', '/share'].every(denied)).toBe(true);
    expect(['/', '/things/1', '/capture'].some(denied)).toBe(false);
  });

  it('keeps a new build’s catalogue in the languages in use, before the server drops it', () => {
    const build = [
      '/assets/locales/ar-new.js',
      '/assets/locales/de-new.js',
      '/assets/locales/en-new.js',
    ];
    expect(cataloguesToKeep(['/assets/locales/ar-old.js'], build)).toEqual([
      '/assets/locales/ar-new.js',
    ]);
    expect(
      cataloguesToKeep(
        ['/assets/locales/en-old.js', '/assets/locales/de-old.js', '/assets/locales/en-older.js'],
        build,
      ),
    ).toEqual(['/assets/locales/de-new.js', '/assets/locales/en-new.js']);
    // The first visit: the page loads its own.
    expect(cataloguesToKeep([], build)).toEqual([]);
    // Kept by a release whose files didn't say their language.
    expect(cataloguesToKeep(['/assets/locales/messages-old.js'], build)).toEqual([
      '/assets/locales/en-new.js',
    ]);
  });
});

describe('the update prompt', () => {
  it('waits while something uploads, then offers Reload, and hands over on Reload', async () => {
    const store = new MemoryStore();
    await store.enqueue(
      {
        clientId: '01926f00-0000-7000-8000-00000020001a',
        idempotencyKey: 'cap:1',
        op: 'create_thing',
        takenAt: '2026-09-27T11:05:00.000Z',
        locationId: '01926f00-0000-7000-8000-00000000b002',
        payload: {},
      },
      [],
    );
    const [entry] = await store.pending();
    if (entry) entry.state = 'uploading';
    const removeGate = addUpdateGate(uploadIdle(store));
    const messageSkipWaiting = vi.fn();
    const reload = vi.fn();
    const updates = new Updates({ messageSkipWaiting }, reload);
    try {
      const { user } = await renderUI(<UpdatePrompt updates={updates} recheckMs={20} />);
      act(() => updates.onWaiting());
      await new Promise((r) => setTimeout(r, 80));
      expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument();

      // The upload finishes: the next check shows the prompt.
      if (entry) entry.state = 'applied';
      expect(await screen.findByText('A new version is ready')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      await waitFor(() => expect(messageSkipWaiting).toHaveBeenCalledOnce());
      expect(reload).not.toHaveBeenCalled();
      updates.onControlling(true);
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      removeGate();
    }
  });

  it('never reloads mid-capture: Reload waits while a capture session holds updates', async () => {
    let capturing = false;
    const removeGate = addUpdateGate(() => !capturing);
    const messageSkipWaiting = vi.fn();
    const updates = new Updates({ messageSkipWaiting }, vi.fn());
    try {
      const { user } = await renderUI(<UpdatePrompt updates={updates} recheckMs={20} />);
      act(() => updates.onWaiting());
      expect(await screen.findByText('A new version is ready')).toBeInTheDocument();
      capturing = true;
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      await new Promise((r) => setTimeout(r, 60));
      expect(messageSkipWaiting).not.toHaveBeenCalled();
      capturing = false;
      expect(await screen.findByText('A new version is ready')).toBeInTheDocument();
    } finally {
      removeGate();
    }
  });

  it('a page another tab already updated reloads without messaging the worker', async () => {
    const messageSkipWaiting = vi.fn();
    const reload = vi.fn();
    const updates = new Updates({ messageSkipWaiting }, reload);
    updates.onControlling(true);
    expect(updates.getState()).toBe('stale');
    expect(await updates.apply()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(messageSkipWaiting).not.toHaveBeenCalled();
  });
});

describe('share into Kept', () => {
  const pdf = new File(['%PDF-1.7'], 'receipt.pdf', { type: 'application/pdf' });
  const jpg = new File(['jpeg'], 'drill.jpg', { type: 'image/jpeg' });

  it('reads the images and PDFs from the share-target form, at most 20', () => {
    const form = new FormData();
    form.append('title', '  Receipt from Carrefour ');
    form.append('files', pdf);
    form.append('files', jpg);
    form.append('files', new File(['x'], 'notes.txt', { type: 'text/plain' }));
    const share = shareFromForm(form, 'share-1', '2026-09-27T11:07:00.000Z');
    expect(share.title).toBe('Receipt from Carrefour');
    expect(share.text).toBeNull();
    expect(share.files.map((f) => f.name)).toEqual(['receipt.pdf', 'drill.jpg']);

    const many = new FormData();
    for (let i = 0; i < 25; i += 1) many.append('files', jpg);
    expect(shareFromForm(many, 's', 'now').files).toHaveLength(SHARE_MAX_FILES);
  });

  it('claims a share from the worker once, then from the store', async () => {
    const store = new MemoryStore();
    const share: SharedInto = { id: 's1', at: 'now', title: null, text: null, files: [] };
    const ask = vi.fn(async (id: string) => (id === 's1' ? share : null));
    expect(await claimShare('s1', store, ask)).toEqual(share);
    expect(await claimShare('s1', store, ask)).toEqual(share);
    expect(ask).toHaveBeenCalledOnce();
    expect(await claimShare('gone', store, ask)).toBeUndefined();
  });

  it('opens "Shared into Kept" with RECEIPT chosen; Discard drops the files', async () => {
    const store = new MemoryStore();
    const share: SharedInto = {
      id: 's2',
      at: 'now',
      title: null,
      text: null,
      files: [
        { name: 'receipt.pdf', type: 'application/pdf', blob: pdf },
        { name: 'drill.jpg', type: 'image/jpeg', blob: jpg },
      ],
    };
    const onDone = vi.fn();
    const { user } = await renderUI(
      <ShareArrival sharedId="s2" store={store} ask={async () => share} onDone={onDone} />,
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('receipt.pdf');
    expect(dialog).toHaveTextContent('drill.jpg');
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expectLogicalOnly(dialog);
    expect(await store.shared('s2')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(await store.shared('s2')).toBeUndefined();
  });

  it('explains a share the server answered because the worker was not running', async () => {
    await renderUI(<ShareArrival problem="unavailable" onDone={() => undefined} />);
    expect(screen.getByText('Open Kept once, then share again')).toBeInTheDocument();
  });
});

describe('plain HTTP', () => {
  const BRUCE = '01926f00-0000-7000-8000-00000000b001';
  const LOUIS = '01926f00-0000-7000-8000-00000000b002';

  /** The banner as the app shell has it: the person's hints come from the (mock) server. */
  async function banner(props: { insecure?: boolean; userId?: string }, mock: MockApi) {
    vi.stubGlobal('fetch', mock.fetch);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (p: typeof props) => (
      <QueryClientProvider client={client}>
        <InsecureBanner {...p} />
      </QueryClientProvider>
    );
    const result = await renderUI(ui(props));
    return {
      ...result,
      client,
      rerender: (p: typeof props) =>
        result.rerender(<AppProviders locale="en">{ui(p)}</AppProviders>),
    };
  }
  const hintsRead = (mock: MockApi) =>
    waitFor(() => expect(mock.lastCall('GET', inventoryPaths.hints)).toBeDefined());

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('shows what needs HTTPS, only on an insecure page', async () => {
    const mock = createMockApi(ownerScenario());
    const { rerender } = await banner({ insecure: true, userId: BRUCE }, mock);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Camera, offline capture and install need HTTPS.',
    );
    rerender({ insecure: false, userId: BRUCE });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a dismissal is the person’s, on every device: the http_banner hint (#321)', async () => {
    const state = ownerScenario();
    const mock = createMockApi(state);
    const first = await banner({ insecure: true, userId: BRUCE }, mock);
    await first.user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(mock.lastCall('PUT', inventoryPaths.hint(HTTP_BANNER_HINT))?.body).toEqual({
      dismissed: true,
    });
    first.unmount();

    // A new browser session, or another device: nothing on this one, the server remembers.
    localStorage.clear();
    const elsewhere = createMockApi(state);
    const again = await banner({ insecure: true, userId: BRUCE }, elsewhere);
    await hintsRead(elsewhere);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    again.unmount();

    // Someone else still sees it.
    await banner({ insecure: true, userId: LOUIS }, createMockApi(ownerScenario()));
    expect(await screen.findByRole('status')).toHaveTextContent('need HTTPS');
  });

  it('a dismissal kept on this device still hides it, and moves to the server once', async () => {
    localStorage.setItem(insecureBannerKey(BRUCE), '1');
    const mock = createMockApi(ownerScenario());
    await banner({ insecure: true, userId: BRUCE }, mock);
    await waitFor(() =>
      expect(mock.lastCall('PUT', inventoryPaths.hint(HTTP_BANNER_HINT))?.body).toEqual({
        dismissed: true,
      }),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows when the hints can’t be read (offline), and still dismisses', async () => {
    const mock = createMockApi(ownerScenario());
    mock.on(
      'GET',
      inventoryPaths.hints,
      () => new MockReply(503, { error: 'x', code: 'internal' }),
    );
    const { user, client } = await banner({ insecure: true, userId: BRUCE }, mock);
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // This device remembers it until the server can.
    expect(localStorage.getItem(insecureBannerKey(BRUCE))).toBe('1');
    // Nothing is sent, and the unknown hints stay unknown: a one-entry list in the cache would
    // say every other first-use hint is due.
    expect(mock.lastCall('PUT', inventoryPaths.hint(HTTP_BANNER_HINT))).toBeUndefined();
    expect(client.getQueryData(inventoryKeys.hints)).toBeUndefined();
    expect(client.getQueryState(inventoryKeys.hints)?.status).toBe('error');
  });

  it('shows, and dismisses for the page, when storage is unavailable', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      const { user } = await banner(
        { insecure: true, userId: BRUCE },
        createMockApi(ownerScenario()),
      );
      expect(await screen.findByRole('status')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});

describe('diagnostics', () => {
  it('runs nothing until asked, then lists every check and copies a text report', async () => {
    const run = vi.fn(
      async (key: ProbeKey): Promise<ProbeResult> =>
        key === 'heic'
          ? { key, status: 'fail', facts: ['error=EncodingError: decode failed'] }
          : { key, status: 'ok', facts: [`${key}=yes`] },
    );
    const { user } = await renderUI(<DiagnosticsPanel run={run} />);
    expect(run).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Run the checks' }));
    const list = await screen.findByRole('list', { name: 'Diagnostics results' });
    await waitFor(() => expect(list.querySelectorAll('li')).toHaveLength(PROBE_KEYS.length));
    expect(list).toHaveTextContent('iPhone photos (HEIC)');
    expect(screen.getByRole('button', { name: 'Copy report' })).toBeInTheDocument();
  });

  it('writes the report as plain lines with ✓ and ✗', () => {
    expect(
      reportText(
        ['Kept diagnostics'],
        [
          { label: 'Camera', result: { key: 'camera', status: 'ok', facts: ['best=1920x1080'] } },
          { label: 'HEIC', result: { key: 'heic', status: 'fail', facts: [] } },
        ],
      ),
    ).toBe('Kept diagnostics\n\n✓ Camera: best=1920x1080\n✗ HEIC');
  });
});
