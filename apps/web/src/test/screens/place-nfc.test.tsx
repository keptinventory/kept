import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

async function openPlace(shortCode: string | null) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
  localStorage.setItem('kept.labels.nfc-shortcut', '1');
  const state = ownerScenario();
  const place = state.inventory.places.find((item) => item.id === INV_IDS.place.toolWall);
  if (!place) throw new Error('Missing Tool wall fixture');
  place.shortCode = shortCode;
  await renderApp(`/p/${place.id}`, { state });
  await findHeading('Tool wall');
}

describe('NFC on the place page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem('kept.labels.nfc-shortcut');
  });

  it('links to Shortcuts in its own list row for a coded place', async () => {
    await openPlace('98APHP');
    const link = await screen.findByRole('link', { name: 'Write NFC tag' });
    expect(link.matches('ul > li > a:only-child')).toBe(true);
    const url = new URL(link.getAttribute('href') ?? '');
    expect(url.protocol).toBe('shortcuts:');
    expect(url.searchParams.get('text')).toBe(`${location.origin}/l/98APHP`);
  });

  it('omits the NFC link until the place has a code', async () => {
    await openPlace(null);
    expect(await screen.findByText('Add a label code')).toBeVisible();
    expect(screen.queryByText('Write NFC tag')).not.toBeInTheDocument();
  });
});
