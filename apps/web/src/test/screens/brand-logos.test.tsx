/**
 * A brand's logo wherever the brand shows (#556): the brands list's row, the Brand picker's
 * options, a thing's Brand row, the brand filter's options and the merge sheet. Each asks for
 * the logo only when the brand says it has one, at an address carrying its version; a brand
 * without one keeps its icon (the list) or shows its name alone. Beside the name the mark is
 * decorative (empty alt), so the option and row names stay the brand's name.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { householdPaths as hp } from '@/api/household/paths';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';
import { openFilters } from '@/test/filters';

const B = INV_IDS.brand;
const T = INV_IDS.thing;
const VERSION = 'a1b2c3d4e5f6';
const samsungLogo = `${hp.brandLogo(B.samsung)}?v=${VERSION}`;

/**
 * Samsung and Bosch are Ibrahim's account's own brands (a built-in has no logo); Samsung has a
 * logo, and every other brand says it has none.
 */
function withLogo() {
  const s = ownerScenario();
  for (const b of s.inventory.brands) {
    if (b.id === B.samsung || b.id === B.bosch) b.ownerAccountId = INV_IDS.account.ibrahim;
    Object.assign(
      b,
      b.id === B.samsung
        ? { hasLogo: true, logoVersion: VERSION }
        : { hasLogo: false, logoVersion: null },
    );
  }
  return s;
}

/** The logo images inside `el`: their addresses. */
const logosIn = (el: Element) =>
  [...el.querySelectorAll('img')]
    .map((i) => i.getAttribute('src') ?? '')
    .filter((src) => src.includes('/logo'));

describe("a brand's logo, wherever the brand shows (#556)", { timeout: 20_000 }, () => {
  it('the brands list: the logo in its row, the icon for the others, no other image asked for', async () => {
    await renderApp('/settings/account/brands', { state: withLogo() });
    const list = await screen.findByRole('list', { name: 'Brands' }, { timeout: 3000 });
    const samsung = within(list).getByRole('link', { name: /Samsung/ });
    expect(logosIn(samsung)).toEqual([samsungLogo]);
    expect(samsung.querySelector('img')?.getAttribute('alt')).toBe('');
    // One image in the whole list: brands without a logo ask for none.
    expect(logosIn(list)).toEqual([samsungLogo]);
    expect(within(list).getByRole('link', { name: /Bosch/ }).querySelector('svg')).not.toBeNull();
  });

  it('the brand page asks for the version the server sent', async () => {
    await renderApp(`/brands/${B.samsung}`, { state: withLogo() });
    await findHeading('Samsung');
    await waitFor(() =>
      expect(
        screen.getByRole('img', { name: 'Logo of Samsung', hidden: true }).getAttribute('src'),
      ).toBe(samsungLogo),
    );
  });

  it("a thing's Brand row shows the logo beside the name", async () => {
    await renderApp(`/t/${T.tv}`, { state: withLogo() });
    await findHeading('Samsung TV, 55″');
    const name = await screen.findByText('Samsung', { selector: 'dd *, dd' });
    const row = name.closest('dd') as HTMLElement;
    await waitFor(() => expect(logosIn(row)).toEqual([samsungLogo]));
    expect(row.querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it("the Brand picker's options carry the logo; the option's name stays the brand's", async () => {
    const { user } = await renderApp(`/t/${T.tv}`, { state: withLogo() });
    await findHeading('Samsung TV, 55″');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('form', { name: 'Edit Samsung TV, 55″' });
    const brand = within(form).getByRole('combobox', { name: 'Brand' });
    await waitFor(() => expect(brand).toHaveValue('Samsung'));
    await user.clear(brand);
    await user.type(brand, 's');
    const option = await screen.findByRole('option', { name: 'Samsung' });
    expect(logosIn(option)).toEqual([samsungLogo]);
    const bosch = screen.queryByRole('option', { name: 'Bosch' });
    if (bosch) expect(logosIn(bosch)).toEqual([]);
  });

  it("the brand filter's options carry the logo", async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`, { state: withLogo() });
    await screen.findByRole('list', { name: 'Contents of Home' }, { timeout: 3000 });
    const sheet = await openFilters(user, 'Brand');
    const grid = within(sheet).getByRole('grid', { name: 'Brand' });
    const samsung = await within(grid).findByRole('row', { name: /^Samsung/ });
    expect(logosIn(samsung)).toEqual([samsungLogo]);
    const bosch = within(grid).getByRole('row', { name: /^Bosch/ });
    expect(logosIn(bosch)).toEqual([]);
  });

  it('the merge sheet’s choices carry the logo', async () => {
    const { user } = await renderApp('/settings/account/brands', { state: withLogo() });
    await screen.findByRole('list', { name: 'Brands' }, { timeout: 3000 });
    await user.click(screen.getByRole('button', { name: 'Actions for Bosch' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Merge into…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge Bosch into…' });
    await user.click(within(dialog).getByRole('button', { name: /Show suggestions|Open/i }));
    const option = await screen.findByRole('option', { name: 'Samsung' });
    expect(logosIn(option)).toEqual([samsungLogo]);
  });
});
