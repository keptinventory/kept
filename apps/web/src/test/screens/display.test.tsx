/**
 * Settings → Me → Display and a location's languages: the searchable language
 * list with flags and each language's own name, the theme with System first, digits only in
 * Arabic, the content width, the sign-in pages' picker, and French, German and Italian screens.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signOut } from '@/api/auth';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, signedOutScenario } from '@/api/mock/fixtures';
import { paths } from '@/api/paths';
import { legacyRegionToSend } from '@/lib/prefs';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

vi.setConfig({ testTimeout: 20_000 });

/** No native picker is ever shown: React Aria's hidden <select> only serves autofill. */
function expectNoVisibleNativeSelect() {
  for (const select of document.querySelectorAll('select'))
    expect(select.closest('[aria-hidden="true"]'), 'a native <select> is visible').not.toBeNull();
}

// The day on which the sample TV was bought on 18 January 2025: its dates count from today.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T09:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Settings → Me → Display', () => {
  it('picks the interface language from a searchable list of flags and own names', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    expect(screen.getByRole('heading', { name: 'Display' })).toBeInTheDocument();
    const box = screen.getByRole('combobox', { name: 'Language' });
    expect(box).toHaveValue('English');
    expect(box).toHaveAttribute('lang', 'en');
    await user.click(box);
    const list = await screen.findByRole('listbox');
    const options = within(list).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'العربية',
      'Deutsch',
      'English',
      'Español',
      'Français',
      'Italiano',
      'Polski',
      'Русский',
      'Українська',
      'Tiếng Việt',
      '简体中文',
    ]);
    // A flag (SVG, never an emoji) beside every name, marked decorative.
    for (const o of options) {
      const flag = o.querySelector('svg[data-flag]');
      expect(flag).not.toBeNull();
      expect(flag).toHaveAttribute('aria-hidden', 'true');
    }
    expect(options[0]?.querySelector('[lang="ar"]')).toHaveAttribute('dir', 'rtl');
    await user.click(within(list).getByRole('option', { name: 'Français' }));
    await findHeading('Paramètres');
    expect(localStorage.getItem('kept.locale')).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dir).toBe('ltr');
    expectNoVisibleNativeSelect();
    expectLogicalOnly();
  });

  it('switches to German and Italian, and back to Arabic right to left', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Deutsch' }));
    await findHeading('Einstellungen');
    await user.click(screen.getByRole('combobox', { name: 'Sprache' }));
    await user.click(await screen.findByRole('option', { name: 'Italiano' }));
    await findHeading('Impostazioni');
    await user.click(screen.getByRole('combobox', { name: 'Lingua' }));
    await user.click(await screen.findByRole('option', { name: 'العربية' }));
    await findHeading('الإعدادات');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('finds a language by typing, and the screen re-renders only once one is chosen', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    const box = screen.getByRole('combobox', { name: 'Language' });
    await user.click(box);
    await user.keyboard('allemand');
    expect(screen.getByRole('option')).toHaveTextContent('No matches');
    await user.clear(box);
    await user.keyboard('german');
    expect(screen.getByRole('option')).toHaveTextContent('Deutsch');
    // Nothing has changed yet.
    expect(localStorage.getItem('kept.locale')).not.toBe('de');
    expect(document.documentElement.lang).toBe('en');
    await user.keyboard('{ArrowDown}{Enter}');
    await findHeading('Einstellungen');
    expect(localStorage.getItem('kept.locale')).toBe('de');
    // The interface's own words for a language now work too.
    const german = screen.getByRole('combobox', { name: 'Sprache' });
    expect(german).toHaveValue('Deutsch');
    await user.click(german);
    await user.keyboard('Französisch');
    expect(screen.getByRole('option')).toHaveTextContent('Français');
  });

  it('changes the language from a quick tap on a phone, and the page is there to read', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const { user } = await renderApp('/settings');
      await findHeading('Settings');
      await user.pointer({
        keys: '[TouchA]',
        target: screen.getByRole('combobox', { name: 'Language' }),
      });
      await user.pointer({
        keys: '[TouchA]',
        target: await screen.findByRole('option', { name: 'العربية' }),
      });
      // By role: an open list hides the rest of the page from screen readers, and from this.
      await findHeading('الإعدادات');
      expect(document.documentElement.dir).toBe('rtl');
      expect(localStorage.getItem('kept.locale')).toBe('ar');
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(screen.getByRole('heading', { name: 'الإعدادات' })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the interface language when the box is cleared and left', async () => {
    const { user } = await renderApp('/settings', { locale: 'fr' });
    await findHeading('Paramètres');
    const box = screen.getByRole('combobox', { name: 'Langue' });
    await user.click(box);
    await user.clear(box);
    await user.click(document.querySelector('h1') as HTMLElement);
    expect(box).toHaveValue('Français');
    expect(document.documentElement.lang).toBe('fr');
    await findHeading('Paramètres');
  });

  it('shows the digits choice only when the interface is Arabic', async () => {
    await renderApp('/settings', { locale: 'fr' });
    await findHeading('Paramètres');
    expect(screen.queryByRole('radio', { name: '0123' })).toBeNull();
    cleanup();
    await renderApp('/settings', { locale: 'ar' });
    await findHeading('الإعدادات');
    expect(screen.getByRole('radio', { name: '0123' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '٠١٢٣' })).toBeInTheDocument();
  });

  it('offers System, Light and Dark, with System the default', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    const theme = screen.getByRole('radiogroup', { name: 'Theme' });
    expect(
      within(theme)
        .getAllByRole('radio')
        .map((r) => r.closest('label')?.textContent),
    ).toEqual(['System', 'Light', 'Dark']);
    expect(within(theme).getByRole('radio', { name: 'System' })).toBeChecked();
    expect(screen.getByText('Follows this device’s light or dark setting.')).toBeInTheDocument();
    await user.click(within(theme).getByRole('radio', { name: 'Dark' }));
    expect(localStorage.getItem('kept.theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(within(theme).getByRole('radio', { name: 'System' }));
    expect(localStorage.getItem('kept.theme')).toBeNull();
  });

  it('writes dates the UK way, in the chosen format, and the year on a purchase (#362)', async () => {
    const { user, router, mock } = await renderApp('/settings');
    await findHeading('Settings');
    const region = screen.getByRole('combobox', { name: 'Region' });
    expect(region).toHaveValue('Automatic (United States)');
    await user.click(region);
    await user.keyboard('kingdom');
    await user.click(await screen.findByRole('option', { name: /^United Kingdom/ }));
    expect(region).toHaveValue('United Kingdom');
    // Kept on the account, not on this shared device.
    expect(localStorage.getItem('kept.region')).toBeNull();
    // #500: on the account too, so mail and PDFs follow it.
    await waitFor(() =>
      expect(
        mock.calls.some(
          (c) =>
            c.method === 'PATCH' &&
            c.path === paths.me &&
            (c.body as { region?: string }).region === 'GB',
        ),
      ).toBe(true),
    );
    const format = screen.getByRole('radiogroup', { name: 'Date format' });
    expect(within(format).getByRole('radio', { name: 'Default' })).toBeChecked();
    // Each choice is today's date written that way.
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const iso = `${now.getFullYear()}-${mm}-${dd}`;
    expect(
      within(format).getByRole('radio', { name: `${dd}/${mm}/${now.getFullYear()}` }),
    ).toBeInTheDocument();
    await user.click(within(format).getByRole('radio', { name: iso }));
    expect(localStorage.getItem('kept.dateFormat')).toBe('iso');
    await router.navigate({ to: '/t/$id', params: { id: INV_IDS.thing.tv } });
    await findHeading('Samsung TV, 55″');
    expect(screen.getByText('2025-01-18')).toBeInTheDocument();

    // Back to Default: the purchase date still carries its year, the UK way.
    await router.navigate({ to: '/settings' });
    await findHeading('Settings');
    const again = screen.getByRole('radiogroup', { name: 'Date format' });
    await user.click(within(again).getByRole('radio', { name: 'Default' }));
    expect(localStorage.getItem('kept.dateFormat')).toBeNull();
    await router.navigate({ to: '/t/$id', params: { id: INV_IDS.thing.tv } });
    await findHeading('Samsung TV, 55″');
    expect(screen.getByText('18 Jan 2025')).toBeInTheDocument();
  });

  it('writes English for Germany: 18.01.2025 and 28.999,00, the words still English (#500)', async () => {
    const { user, router } = await renderApp('/settings');
    await findHeading('Settings');
    const region = screen.getByRole('combobox', { name: 'Region' });
    await user.click(region);
    await user.keyboard('germ');
    // Each region shows how it writes a date and an amount.
    const germany = await screen.findByRole('option', { name: /^Germany/ });
    expect(germany).toHaveTextContent('1.234,50');
    await user.click(germany);
    expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue('Germany');
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Date format' })).getByRole('radio', {
        name: /\d{2}\.\d{2}\.\d{4}/,
      }),
    );
    await router.navigate({ to: '/t/$id', params: { id: INV_IDS.thing.tv } });
    await findHeading('Samsung TV, 55″');
    expect(screen.getByText('18.01.2025')).toBeInTheDocument();
    expect(screen.getAllByText(/28\.999,00/).length).toBeGreaterThan(0);
    // The page is still English.
    expect(screen.getByRole('heading', { name: 'Samsung TV, 55″' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('follows the region kept on the account, on any device (#500)', async () => {
    const { mock } = await renderApp('/settings', {
      setup: (m) => {
        m.state.me.profile = { ...m.state.me.profile, region: 'DE' };
      },
    });
    await findHeading('Settings');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue('Germany'),
    );
    // The account's region stays in memory: the next person on this device doesn't get it.
    expect(localStorage.getItem('kept.region')).toBeNull();
    // Nothing goes back to the account: it has its region already.
    expect(
      mock.calls.some(
        (c) => c.method === 'PATCH' && c.path === paths.me && 'region' in (c.body as object),
      ),
    ).toBe(false);
  });

  it('goes back to Automatic, which sends no region (#500)', async () => {
    const { user, mock } = await renderApp('/settings', {
      setup: (m) => {
        m.state.me.profile = { ...m.state.me.profile, region: 'DE' };
      },
    });
    await findHeading('Settings');
    const region = screen.getByRole('combobox', { name: 'Region' });
    await waitFor(() => expect(region).toHaveValue('Germany'));
    await user.click(region);
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options[0]).toHaveTextContent('Automatic (United States)');
    await user.click(options[0] as HTMLElement);
    await waitFor(() => expect(region).toHaveValue('Automatic (United States)'));
    expect(mock.lastCall('PATCH', paths.me)?.body).toEqual({ region: null });
  });

  it('puts no region on the account until one is picked, a British browser too (#500)', async () => {
    vi.stubGlobal('navigator', { ...navigator, language: 'en-GB' });
    try {
      const { mock } = await renderApp('/settings');
      await findHeading('Settings');
      // Shown the browser's way, never saved by itself.
      expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue(
        'Automatic (United Kingdom)',
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(
        mock.calls.some(
          (c) => c.method === 'PATCH' && c.path === paths.me && 'region' in (c.body as object),
        ),
      ).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('follows a new language’s usual region while Automatic (#500)', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue(
      'Automatic (United States)',
    );
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(await screen.findByRole('option', { name: 'Deutsch' }));
    await findHeading('Einstellungen');
    expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue(
      'Automatisch (Deutschland)',
    );
  });

  it('never puts one account’s region on the next account on a shared device (#500)', async () => {
    const first = await renderApp('/settings', {
      setup: (m) => {
        m.state.me.profile = { ...m.state.me.profile, region: 'DE' };
      },
    });
    await findHeading('Settings');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue('Germany'),
    );
    expect(first.mock.calls.length).toBeGreaterThan(0);
    // Signed out, nothing of that account is left to send for the next one.
    await signOut();
    expect(localStorage.getItem('kept.region')).toBeNull();
    expect(legacyRegionToSend(null)).toBeNull();
    cleanup();
    // Someone else signs in on the same browser; their account has no region.
    const { mock } = await renderApp('/settings');
    await findHeading('Settings');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue(
        'Automatic (United States)',
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      mock.calls.some(
        (c) => c.method === 'PATCH' && c.path === paths.me && 'region' in (c.body as object),
      ),
    ).toBe(false);
  });

  it('shows the regions in Chinese, the usual one China (#500)', async () => {
    const { user } = await renderApp('/settings', { locale: 'zh' });
    const box = await screen.findByRole('combobox', { name: '区域' });
    expect(box).toHaveValue('自动（中国）');
    await user.click(box);
    await user.keyboard('德国');
    expect(await screen.findByRole('option', { name: /^德国/ })).toBeInTheDocument();
  });

  it('lets every date format show whole on a phone, in Vietnamese too', async () => {
    await renderApp('/settings', { locale: 'vi' });
    const format = await screen.findByRole('radiogroup', { name: 'Định dạng ngày' });
    // Four options take two columns on a phone, and no label is kept to one line, where a long
    // one ("3 thg 11, 2026") would run past its cell and be cut off.
    const radios = within(format).getAllByRole('radio');
    expect(radios).toHaveLength(4);
    const grid = format.querySelector('.auto-cols-fr') as HTMLElement;
    expect(grid.className).toContain('max-sm:grid-cols-2');
    expect(
      format.querySelector('.whitespace-nowrap, .truncate, .text-ellipsis, [class*="nowrap"]'),
    ).toBeNull();
  });

  it('offers the region in every language, each named in it, the usual one first chosen (#500)', async () => {
    const { user } = await renderApp('/settings', { locale: 'fr' });
    await findHeading('Paramètres');
    const fr = screen.getByRole('combobox', { name: 'Région' });
    expect(fr).toHaveValue('Automatique (France)');
    await user.click(fr);
    await user.keyboard('allem');
    expect(await screen.findByRole('option', { name: /^Allemagne/ })).toBeInTheDocument();
    cleanup();
    await renderApp('/settings', { locale: 'ar' });
    await findHeading('الإعدادات');
    expect(screen.getByRole('combobox', { name: 'المنطقة' })).toHaveValue('تلقائي (مصر)');
    cleanup();
    await renderApp('/settings', { locale: 'de' });
    await findHeading('Einstellungen');
    expect(screen.getByRole('combobox', { name: 'Region' })).toHaveValue(
      'Automatisch (Deutschland)',
    );
    expectNoVisibleNativeSelect();
  });

  it('sets the content width for this device, Centered by default', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    const width = screen.getByRole('radiogroup', { name: 'Content width' });
    expect(within(width).getByRole('radio', { name: 'Centered' })).toBeChecked();
    await user.click(within(width).getByRole('radio', { name: 'Full width' }));
    expect(localStorage.getItem('kept.width')).toBe('full');
    expect(document.documentElement.dataset.width).toBe('full');
    // Me is one tab of Settings: it fills like Account and Admin, so the tabs keep one width.
    expect(document.querySelector('[data-slot="page-body"]')).toHaveClass('page-fill');
    await user.click(within(width).getByRole('radio', { name: 'Centered' }));
    expect(localStorage.getItem('kept.width')).toBeNull();
    expect(document.documentElement.dataset.width).toBe('centered');
  });

  it('keeps the place tree beside the page at any width, as a choice for this device (#505)', async () => {
    const { user } = await renderApp('/settings');
    await findHeading('Settings');
    const tree = screen.getByRole('radiogroup', { name: 'Place tree' });
    expect(within(tree).getByRole('radio', { name: 'On wide screens' })).toBeChecked();
    await user.click(within(tree).getByRole('radio', { name: 'Always beside' }));
    expect(localStorage.getItem('kept.placeTreeBeside')).toBe('always');
    await user.click(within(tree).getByRole('radio', { name: 'On wide screens' }));
    expect(localStorage.getItem('kept.placeTreeBeside')).toBeNull();
    expectLogicalOnly();
  });

  it('lets lists, search, activity and trash use the width; forms keep theirs', async () => {
    for (const path of ['/activity', '/search', '/trash', `/loc/${IDS.home}`]) {
      await renderApp(path);
      await waitFor(() =>
        expect(document.querySelector('[data-slot="page-body"]')).toHaveClass('page-fill'),
      );
      cleanup();
    }
    await renderApp('/settings/two-factor');
    await waitFor(() =>
      expect(document.querySelector('[data-slot="page-body"]')).not.toHaveClass('page-fill'),
    );
  });

  // Before, Me, Locations, AI, Connections, Import, Export and a location's settings kept the
  // centered column while Account and Admin filled, so under Full width the tab strip jumped
  // between a centered 720 px row and the whole width on every switch.
  it.each([
    ['/settings', 'Settings'],
    ['/settings/locations', 'Settings'],
    ['/settings/ai', 'Settings'],
    ['/settings/connections', 'Settings'],
    ['/settings/import', 'Settings'],
    ['/settings/export', 'Settings'],
    ['/settings/account/types', 'Account'],
    ['/admin/users', 'Instance admin'],
    [`/settings/location/${IDS.home}/general`, 'Location settings'],
    [`/settings/location/${IDS.home}/track`, 'Location settings'],
    [`/settings/location/${IDS.home}/webhooks`, 'Location settings'],
  ])('fills every tab of a tabbed section, so its tabs keep one width: %s', async (path, strip) => {
    await renderApp(path);
    const tabs = await screen.findByRole('navigation', { name: strip }, { timeout: 10_000 });
    const body = document.querySelector('[data-slot="page-body"]');
    expect(body).toContainElement(tabs);
    expect(body).toHaveClass('page-fill');
  });
});

describe('the sign-in pages', () => {
  it('pick the language from the same searchable list, in a small box', async () => {
    const { user } = await renderApp('/signin', { state: signedOutScenario() });
    await findHeading('Sign in to Kept');
    const box = await screen.findByRole('combobox', { name: 'Language' });
    await user.click(box);
    await user.keyboard('deutsch');
    await user.click(await screen.findByRole('option', { name: 'Deutsch' }));
    await waitFor(() => expect(document.documentElement.lang).toBe('de'));
    expect(localStorage.getItem('kept.locale')).toBe('de');
    expectNoVisibleNativeSelect();
  });
});

describe('Location settings → General: the name', () => {
  it('renames the location with If-Match, and the sidebar follows', async () => {
    const { user, mock } = await renderApp(`/settings/location/${IDS.home}/general`, {
      setup: (m) => {
        const loc = m.state.locations.find((l) => l.id === IDS.home);
        if (loc) loc.rowVersion = 3;
      },
    });
    await findHeading('General');
    const field = screen.getByRole('textbox', { name: 'Location name' });
    const rename = screen.getByRole('button', { name: 'Rename' });
    expect(rename).toBeDisabled();
    await user.clear(field);
    expect(rename).toBeDisabled();
    expect(screen.getByText('Give it a name.')).toBeInTheDocument();
    await user.type(field, '  Our flat ');
    await user.click(rename);
    await waitFor(() => expect(mock.lastCall('PATCH', paths.location(IDS.home))).toBeDefined());
    const call = mock.lastCall('PATCH', paths.location(IDS.home));
    expect(call?.body).toEqual({ name: 'Our flat' });
    expect(call?.headers['if-match']).toBe('3');
    expect(await screen.findByText('Renamed to Our flat')).toBeInTheDocument();
    expectLogicalOnly();
  });
});

describe('Location settings → General: languages', () => {
  it('chooses several languages with flags and saves them with If-Match', async () => {
    const { user, mock } = await renderApp(`/settings/location/${IDS.home}/general`, {
      setup: (m) => {
        const loc = m.state.locations.find((l) => l.id === IDS.home);
        if (loc) loc.rowVersion = 7;
      },
    });
    await findHeading('General');
    const box = screen.getByRole('combobox', { name: 'Languages spoken here' });
    await user.click(box);
    const list = await screen.findByRole('listbox');
    expect(list).toHaveAttribute('aria-multiselectable', 'true');
    await user.click(within(list).getByRole('option', { name: 'Français' }));
    await user.click(within(list).getByRole('option', { name: 'العربية' }));
    await user.keyboard('{Escape}');
    const chosen = box.closest('[data-slot="combobox"]') as HTMLElement;
    expect(within(chosen).getByText('Français')).toBeInTheDocument();
    expect(chosen.querySelectorAll('svg[data-flag]')).toHaveLength(2);
    // The languages' Save, the first on the page (own codes have their own below).
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0] as HTMLElement);
    await waitFor(() => expect(mock.lastCall('PATCH', paths.location(IDS.home))).toBeDefined());
    const call = mock.lastCall('PATCH', paths.location(IDS.home));
    expect(call?.body).toEqual({ languages: ['fr', 'ar'] });
    expect(call?.headers['if-match']).toBe('7');
    expectNoVisibleNativeSelect();
    expectLogicalOnly();
  });

  it('keeps a stored regional tag and tags outside the list', async () => {
    const { user, mock } = await renderApp(`/settings/location/${IDS.home}/general`, {
      setup: (m) => {
        const loc = m.state.locations.find((l) => l.id === IDS.home);
        if (loc) loc.languages = ['ar-EG', 'pt'];
      },
    });
    await findHeading('General');
    const box = screen.getByRole('combobox', { name: 'Languages spoken here' });
    expect(
      within(box.closest('[data-slot="combobox"]') as HTMLElement).getByText('العربية'),
    ).toBeInTheDocument();
    await user.click(box);
    await user.click(await screen.findByRole('option', { name: 'Italiano' }));
    await user.keyboard('{Escape}');
    // The languages' Save, the first on the page (own codes have their own below).
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0] as HTMLElement);
    await waitFor(() =>
      expect(mock.lastCall('PATCH', paths.location(IDS.home))?.body).toEqual({
        languages: ['ar-EG', 'pt', 'it'],
      }),
    );
  });
});

describe('French, German and Italian screens', () => {
  it('read in the chosen language, with built-in names translated', async () => {
    await renderApp('/', { locale: 'fr' });
    await findHeading('Accueil');
    cleanup();
    await renderApp('/', { locale: 'de' });
    await findHeading('Start');
    cleanup();
    await renderApp('/settings/account/types', { locale: 'it' });
    // A built-in type's name comes from @kept/shared's table, not the English.
    expect(await screen.findByText('Elettrodomestico', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('it');
  });
});
