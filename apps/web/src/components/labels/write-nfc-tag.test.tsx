import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderUI } from '@/test/render';
import { NfcShortcutSetting, WriteNfcTag } from './write-nfc-tag';

function device(userAgent: string, platform: string, maxTouchPoints: number) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: maxTouchPoints });
}

beforeEach(() => device('iPhone', 'iPhone', 5));

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
  localStorage.removeItem('kept.labels.nfc-shortcut');
  document.head.querySelectorAll('meta[name^="kept-"]').forEach((element) => {
    element.remove();
  });
});

describe('Write NFC tag', () => {
  it('is off by default and remembers the device setting', async () => {
    const view = (
      <>
        <NfcShortcutSetting />
        <WriteNfcTag path="/l/98APHP" />
      </>
    );
    const { user, unmount } = await renderUI(view);
    expect(screen.queryByRole('link', { name: 'Write NFC tag' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch'));
    expect(screen.getByRole('link', { name: 'Write NFC tag' })).toBeInTheDocument();
    unmount();

    const next = await renderUI(view);
    expect(screen.getByRole('link', { name: 'Write NFC tag' })).toBeInTheDocument();
    await next.user.click(screen.getByRole('switch'));
    expect(screen.queryByRole('link', { name: 'Write NFC tag' })).not.toBeInTheDocument();
  });

  it.each([
    ['Android', 'Linux', 5],
    ['Macintosh', 'MacIntel', 0],
    ['Windows', 'Win32', 10],
  ])('hides the entire setting and saved action on %s', async (ua, platform, touches) => {
    device(ua, platform, touches);
    localStorage.setItem('kept.labels.nfc-shortcut', '1');
    await renderUI(
      <>
        <NfcShortcutSetting />
        <WriteNfcTag path="/l/98APHP" />
      </>,
    );
    expect(screen.queryByText('NFC tags')).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([
    ['iPad', 'iPad'],
    ['Macintosh', 'MacIntel'],
  ])('offers the recipe on a touch %s', async (ua, platform) => {
    device(ua, platform, 5);
    await renderUI(<NfcShortcutSetting />);
    expect(screen.getByRole('switch')).not.toBeChecked();
    expect(screen.getByText('Prepare Kept NFC Tag')).toBeInTheDocument();
    expect(screen.getByText(`${location.origin}/l/`)).toBeInTheDocument();
  });

  it.each([
    '/l/',
    '/l/../admin',
    '/l/ABCIOU',
    '/l/98aphp',
    '/l/98APHP?x',
    '/l/98APHP/extra',
  ] as const)('rejects invalid label path %s', async (path) => {
    localStorage.setItem('kept.labels.nfc-shortcut', '1');
    await renderUI(<WriteNfcTag path={path} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('uses the public label prefix and URL under Home Assistant ingress', async () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<meta name="kept-ingress" content="1"><meta name="kept-public-url" content="https://kept.example">',
    );
    localStorage.setItem('kept.labels.nfc-shortcut', '1');
    const { user } = await renderUI(
      <>
        <NfcShortcutSetting />
        <WriteNfcTag path="/l/98APHP" />
      </>,
    );
    expect(screen.getByText('https://kept.example/l/')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Copy prefix' }));
    expect(await navigator.clipboard.readText()).toBe('https://kept.example/l/');
    const link = screen.getByRole('link', { name: 'Write NFC tag' });
    const href = new URL(link.getAttribute('href') ?? '');
    expect(href.protocol).toBe('shortcuts:');
    expect(href.hostname).toBe('run-shortcut');
    expect(href.search).toContain('name=Prepare%20Kept%20NFC%20Tag&');
    expect(href.searchParams.get('name')).toBe('Prepare Kept NFC Tag');
    expect(href.searchParams.get('input')).toBe('text');
    expect(href.searchParams.get('text')).toBe(`https://kept.example/l/98APHP`);
  });
});
