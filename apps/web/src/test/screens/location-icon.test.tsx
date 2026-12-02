/** #393: an icon for each location, chosen in Location settings → General, shown wherever the
 * location is listed; with none, the kind's icon as before. */
import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { paths } from '@/api/paths';
import { KindIcon } from '@/components/kind-icon';
import { Glyph } from '@/graph/canvas';
import { buildTree } from '@/graph/tree';
import { findHeading, renderApp } from '@/test/app';

const withIcon = (icon: string) => {
  const s = ownerScenario();
  const home = s.locations.find((l) => l.id === IDS.home);
  if (!home) throw new Error('no Home in the fixtures');
  home.icon = icon;
  return s;
};

/** The chosen Lucide icon itself: its class is Lucide's own, which the kind icon standing in for
 * it never has. */
const iconIn = (el: Element | null, icon: string) =>
  el?.querySelector(`svg.lucide-${icon.replace(/^lucide:/, '')}[data-icon="${icon}"]`) ?? null;
const kindIn = (el: Element | null) => el?.querySelector('svg[data-kind-icon]') ?? null;

describe('the location icon', () => {
  it('is the kind icon with none chosen, and the chosen one otherwise', () => {
    const { container, rerender } = render(<KindIcon kind="garage" />);
    expect(container.querySelector('[data-icon]')).toBeNull();
    expect(kindIn(container)).toHaveAttribute('data-kind-icon', 'garage');
    rerender(<KindIcon kind="garage" icon="kept:safe" />);
    expect(container.querySelector('[data-icon="kept:safe"]')).not.toBeNull();
    expect(kindIn(container)).toBeNull();
  });

  it('shows a suggested icon at once, with nothing to load', () => {
    const { container } = render(<KindIcon kind="home" icon="lucide:warehouse" />);
    expect(iconIn(container, 'lucide:warehouse')).not.toBeNull();
    expect(kindIn(container)).toBeNull();
  });

  it('keeps the kind icon while any other icon loads, and for a name Lucide lacks', async () => {
    const { container, rerender } = render(<KindIcon kind="garage" icon="lucide:guitar" />);
    // Loading: the kind icon, never the generic box.
    expect(kindIn(container)).toHaveAttribute('data-kind-icon', 'garage');
    expect(container.querySelector('.lucide-box')).toBeNull();
    await waitFor(() => expect(iconIn(container, 'lucide:guitar')).not.toBeNull(), {
      timeout: 3000,
    });
    expect(kindIn(container)).toBeNull();
    rerender(<KindIcon kind="garage" icon="lucide:no-such-icon-anywhere" />);
    await waitFor(() => expect(kindIn(container)).not.toBeNull());
    expect(container.querySelector('.lucide-box')).toBeNull();
    rerender(<KindIcon kind="office" icon="tabler:not-a-real-icon" />);
    expect(kindIn(container)).toHaveAttribute('data-kind-icon', 'office');
    expect(container.querySelector('.lucide-box')).toBeNull();
  });

  it('is chosen in General, saved with If-Match, and can go back to the kind', async () => {
    const state = ownerScenario();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.rowVersion = 4;
    const { user, mock } = await renderApp(`/settings/location/${IDS.home}/general`, { state });
    const heading = await screen.findByRole('heading', { name: 'Icon' });
    const root = heading.closest('section')?.parentElement as HTMLElement;
    expect(within(root).queryByRole('button', { name: "Use the kind's icon" })).toBeNull();
    await user.click(within(root).getByRole('button', { name: 'Change icon' }));
    const icons = await screen.findByRole('listbox', { name: 'Icons' });
    // Buildings and places first, not the things' icons.
    expect(within(icons).getAllByRole('option')[0]).toHaveAccessibleName('house');
    await user.click(within(icons).getByRole('option', { name: 'warehouse' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', paths.location(IDS.home))?.body).toEqual({
        icon: 'lucide:warehouse',
      }),
    );
    expect(mock.lastCall('PATCH', paths.location(IDS.home))?.headers['if-match']).toBe('4');
    await user.click(await within(root).findByRole('button', { name: "Use the kind's icon" }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', paths.location(IDS.home))?.body).toEqual({ icon: null }),
    );
  });

  it('holds Change icon while a pick is being saved', async () => {
    const { user, mock } = await renderApp(`/settings/location/${IDS.home}/general`);
    mock.hang('PATCH', paths.location(':id'));
    const heading = await screen.findByRole('heading', { name: 'Icon' });
    const root = heading.closest('section')?.parentElement as HTMLElement;
    const change = within(root).getByRole('button', { name: 'Change icon' });
    await user.click(change);
    const icons = await screen.findByRole('listbox', { name: 'Icons' });
    await user.click(within(icons).getByRole('option', { name: 'warehouse' }));
    await waitFor(() => expect(change).toBeDisabled());
  });

  it('shows in the menu, on Home and on the location page', async () => {
    await renderApp('/', { state: withIcon('lucide:warehouse') });
    await findHeading('Home');
    const nav = screen.getByRole('navigation', { name: 'Locations' });
    await waitFor(() =>
      expect(
        iconIn(nav.querySelector(`[data-nav="loc:${IDS.home}"]`), 'lucide:warehouse'),
      ).not.toBeNull(),
    );
    // The Home card, a link to the location.
    await waitFor(() =>
      expect(iconIn(screen.getByRole('main'), 'lucide:warehouse')).not.toBeNull(),
    );
  });

  it('shows in More, in Settings → Locations and in the deleted list', async () => {
    const s = withIcon('lucide:warehouse');
    const gone = s.deletedLocations[0];
    if (gone) gone.icon = 'lucide:tree-palm';
    const more = await renderApp('/more', { state: s });
    await findHeading('More');
    await waitFor(() =>
      expect(iconIn(screen.getByRole('main'), 'lucide:warehouse')).not.toBeNull(),
    );
    more.unmount();
    await renderApp('/settings/locations', { state: s });
    await screen.findByText('Beach flat');
    await waitFor(() => {
      const main = screen.getByRole('main');
      expect(iconIn(main, 'lucide:warehouse')).not.toBeNull();
      expect(iconIn(main, 'lucide:tree-palm')).not.toBeNull();
    });
  });

  it('is the root of the graph', () => {
    const tree = buildTree(
      {
        locationId: IDS.home,
        places: [],
        things: [],
        counts: [],
        more: 0,
        attention: [],
        tags: [],
      },
      { id: IDS.home, name: 'Home', icon: 'lucide:warehouse' },
    );
    const { container } = render(<Glyph node={tree.root} short="" />);
    expect(iconIn(container, 'lucide:warehouse')).not.toBeNull();
  });
});
