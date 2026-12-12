import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderUI } from '@/test/render';
import { NfcShortcutSetting, WriteNfcTag } from './write-nfc-tag';

afterEach(() => {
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

  it('passes the canonical record URL as text, including under Home Assistant ingress', async () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<meta name="kept-ingress" content="1"><meta name="kept-public-url" content="https://kept.example">',
    );
    localStorage.setItem('kept.labels.nfc-shortcut', '1');
    const paths = ['/l/98APHP', '/p/place-id', '/loc/location-id'] as const;
    await renderUI(
      <div>
        {paths.map((path) => (
          <WriteNfcTag key={path} path={path} />
        ))}
      </div>,
    );

    for (const [index, link] of screen.getAllByRole('link', { name: 'Write NFC tag' }).entries()) {
      const href = new URL(link.getAttribute('href') ?? '');
      expect(href.protocol).toBe('shortcuts:');
      expect(href.hostname).toBe('run-shortcut');
      expect(href.search).toContain('name=Prepare%20Kept%20NFC%20Tag&');
      expect(href.searchParams.get('name')).toBe('Prepare Kept NFC Tag');
      expect(href.searchParams.get('input')).toBe('text');
      expect(href.searchParams.get('text')).toBe(`https://kept.example${paths[index]}`);
    }
  });
});
