/**
 * Furniture's compartments on its page (#238, 1.14.4): the grid as it stands, Turn it (which way,
 * then Renumber or Keep the codes, asked every time), Merge or split, each one Undo. Against the
 * mock server, which runs the same rules (packages/shared compartments.ts).
 */
import { cellsOf } from '@kept/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StoredPlace } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { plainText } from '@/lib/bidi';
import { findHeading, renderApp } from '@/test/app';

const region = () => screen.getByRole('region', { name: 'Notifications' });
/** A toast's sentence, its names' isolate marks aside. */
const said = (sentence: string) => (content: string) => plainText(content) === sentence;

/** A 2 × 4 cube shelf in the office, upright, coded KX01-F{col}{row}. */
function withShelf() {
  const state = ownerScenario();
  const office = state.inventory.places.find((x) => x.id === INV_IDS.place.office) as StoredPlace;
  const blank = (over: Partial<StoredPlace>): StoredPlace => ({
    id: '',
    locationId: office.locationId,
    parentId: office.id,
    name: '',
    kindKey: 'cube',
    icon: null,
    isUnplaced: false,
    shortCode: null,
    fields: [],
    custom: {},
    secrets: [],
    rowVersion: 1,
    sort: 0,
    deletedAt: null,
    trashBatchId: null,
    deletedBy: null,
    ...over,
  });
  const id = '01970000-0000-7000-8000-00000000f001';
  state.inventory.places.push(
    blank({
      id,
      name: 'Cube shelf 01',
      kindKey: 'furniture',
      childOrder: 'custom',
      layout: {
        kind: 'grid',
        across: 2,
        up: 4,
        orientation: 'upright',
        compartmentName: 'Cube {n}',
        codePattern: '{parent}-F{col:02}{row:02}',
      },
      ownCodes: ['KX01'],
    }),
    ...cellsOf({ kind: 'grid', across: 2, up: 4 }).map((c) =>
      blank({
        id: `01970000-0000-7000-8000-00000000f1${String(c.n).padStart(2, '0')}`,
        parentId: id,
        name: `Cube ${c.n}`,
        sort: c.n - 1,
        cell: { row: c.row, col: c.col, n: c.n },
        ownCodes: [`KX01-F0${c.col}0${c.row}`],
      }),
    ),
  );
  return { state, id };
}

const grid = () => {
  const list = screen.getByRole('list', { name: 'Compartments' });
  return within(list)
    .getAllByRole('listitem')
    .map(
      (li) =>
        `${li.textContent}@${li.style.gridRow.split(' ')[0]},${li.style.gridColumn.split(' ')[0]}`,
    );
};

describe('a furniture place’s compartments', () => {
  it('shows them as it stands, numbered top left first', async () => {
    const { state, id } = withShelf();
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    expect(
      await screen.findByText('2 across, 4 up, counted from the top left, row by row'),
    ).toBeVisible();
    expect(grid()).toEqual([
      '1KX01-F0101@1,1',
      '2KX01-F0201@1,2',
      '3KX01-F0102@2,1',
      '4KX01-F0202@2,2',
      '5KX01-F0103@3,1',
      '6KX01-F0203@3,2',
      '7KX01-F0104@4,1',
      '8KX01-F0204@4,2',
    ]);
    // A compartment opens its own page.
    const list = screen.getByRole('list', { name: 'Compartments' });
    expect(within(list).getByRole('link', { name: 'Cube 3' })).toHaveAttribute(
      'href',
      expect.stringContaining('/p/01970000-0000-7000-8000-00000000f103'),
    );
  });

  it('asks which way it turned and whether to renumber, every time, then one Undo', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    await user.click(await screen.findByRole('button', { name: 'Turn it…' }));
    const sheet = await screen.findByRole('dialog', { name: /^Turn/ });
    const go = within(sheet).getByRole('button', { name: 'Turn' });
    // Nothing is chosen for them: both choices are explicit.
    expect(go).toBeDisabled();
    await user.click(within(sheet).getByRole('radio', { name: 'To the right' }));
    expect(go).toBeDisabled();
    // The preview counts the grid as it will stand.
    expect(
      within(sheet).getByText('4 across, 2 up, counted from the top left, row by row'),
    ).toBeVisible();
    await user.click(within(sheet).getByRole('radio', { name: /^Renumber/ }));
    expect(go).toBeEnabled();
    await user.click(go);

    expect(await within(region()).findByText(said('Turned Cube shelf 01'))).toBeVisible();
    expect(mock.lastCall('POST', p.placeTurn(id))?.body).toEqual({
      direction: 'right',
      renumber: true,
    });
    await waitFor(() =>
      expect(
        screen.getByText('4 across, 2 up, counted from the top left, row by row'),
      ).toBeVisible(),
    );
    // Renumbered as it now stands: the old Cube 7 (bottom left upright) is the top left.
    const seven = mock.state.inventory.places.find((x) => x.id.endsWith('f107'));
    expect(seven).toMatchObject({ name: 'Cube 1', cell: { row: 1, col: 1, n: 1 } });
    expect(seven?.ownCodes).toContain('KX01-F0101');

    await user.click(within(region()).getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(mock.state.inventory.places.find((x) => x.id.endsWith('f107'))?.name).toBe('Cube 7'),
    );
  });

  it('Keep the codes changes only how it stands', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    await user.click(await screen.findByRole('button', { name: 'Turn it…' }));
    const sheet = await screen.findByRole('dialog', { name: /^Turn/ });
    await user.click(within(sheet).getByRole('radio', { name: 'To the left' }));
    await user.click(within(sheet).getByRole('radio', { name: /^Keep the codes/ }));
    await user.click(within(sheet).getByRole('button', { name: 'Turn' }));
    expect(
      await within(region()).findByText('The numbers and codes are as they were.'),
    ).toBeVisible();
    const one = mock.state.inventory.places.find((x) => x.id.endsWith('f101'));
    // The top went left: the old top left is the bottom left now, still Cube 1.
    expect(one).toMatchObject({ name: 'Cube 1', cell: { row: 2, col: 1, n: 1 } });
  });

  it('merges compartments side by side into the top left one, and splits them back', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    await user.click(await screen.findByRole('button', { name: 'Merge or split…' }));
    const merge = screen.getByRole('button', { name: 'Merge' });
    expect(merge).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cube 2' }));
    await user.click(screen.getByRole('button', { name: 'Cube 1' }));
    expect(screen.getByRole('button', { name: 'Cube 1' })).toHaveAttribute('aria-pressed', 'true');
    // Cube 1 and Cube 4 aren't side by side: no merge.
    await user.click(screen.getByRole('button', { name: 'Cube 2' }));
    await user.click(screen.getByRole('button', { name: 'Cube 4' }));
    expect(merge).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cube 4' }));
    await user.click(screen.getByRole('button', { name: 'Cube 2' }));
    expect(merge).toBeEnabled();
    await user.click(merge);

    expect(await within(region()).findByText(said('Merged into Cube 1'))).toBeVisible();
    expect(mock.lastCall('POST', p.placeMergeCompartments(id))?.body).toEqual({
      compartmentIds: [
        '01970000-0000-7000-8000-00000000f101',
        '01970000-0000-7000-8000-00000000f102',
      ],
    });
    await waitFor(() => expect(grid()).toHaveLength(7));
    expect(grid()[0]).toBe('1KX01-F0101@1,1');

    // Split the merged one again.
    await user.click(screen.getByRole('button', { name: 'Merge or split…' }));
    await user.click(screen.getByRole('button', { name: 'Cube 1' }));
    await user.click(screen.getByRole('button', { name: 'Split' }));
    expect(await within(region()).findByText(said('Split Cube 1'))).toBeVisible();
    await waitFor(() => expect(grid()).toHaveLength(8));
  });

  it('prints their labels in counting order', async () => {
    const { state, id } = withShelf();
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const link = await screen.findByRole('link', { name: 'Print their labels' });
    expect(link.getAttribute('href')).toContain('f101%2C01970000-0000-7000-8000-00000000f102');
  });

  it('offers a viewer no labels to print, as the Label card doesn’t', async () => {
    const { state, id } = withShelf();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (!home) throw new Error('fixture');
    home.role = 'viewer';
    await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    expect(await screen.findByRole('list', { name: 'Compartments' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Print their labels' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Merge or split…' })).toBeNull();
  });

  it('turns, merges and splits only with a connection', async () => {
    const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    try {
      const { state, id } = withShelf();
      const { user } = await renderApp(`/p/${id}`, { state, digits: 'western' });
      await findHeading('Cube shelf 01');
      expect(await screen.findByRole('button', { name: 'Turn it…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Merge or split…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Change layout…' })).toBeDisabled();
      // Back online with compartments picked, then offline again: Merge and Split wait.
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
      window.dispatchEvent(new Event('online'));
      await user.click(await screen.findByRole('button', { name: 'Merge or split…' }));
      await user.click(screen.getByRole('button', { name: 'Cube 1' }));
      await user.click(screen.getByRole('button', { name: 'Cube 2' }));
      expect(screen.getByRole('button', { name: 'Merge' })).toBeEnabled();
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      window.dispatchEvent(new Event('offline'));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled());
      expect(screen.getByRole('button', { name: 'Split' })).toBeDisabled();
    } finally {
      if (original) Object.defineProperty(navigator, 'onLine', original);
      else Reflect.deleteProperty(navigator, 'onLine');
      // Online again for the tests after this one: the last event said offline.
      window.dispatchEvent(new Event('online'));
    }
  });
});

describe('changing the layout (#436)', () => {
  const openSheet = async (user: Awaited<ReturnType<typeof renderApp>>['user']) => {
    await user.click(await screen.findByRole('button', { name: 'Change layout…' }));
    return screen.findByRole('dialog', { name: /^Change the layout of/ });
  };
  const thingIn = (state: ReturnType<typeof withShelf>['state'], placeId: string, name: string) => {
    const base = state.inventory.things.find((x) => x.id === INV_IDS.thing.tv);
    if (!base) throw new Error('fixture');
    state.inventory.things.push({
      ...base,
      id: `01970000-0000-7000-8000-00000000f3${String(state.inventory.things.length).padStart(2, '0')}`,
      shortCode: null,
      name,
      placeId,
      containerId: null,
    });
  };

  it('adds a row at the bottom, keeping the codes, previews it, then one Undo', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await openSheet(user);
    const apply = within(sheet).getByRole('button', { name: 'Apply' });
    expect(within(sheet).getByRole('radio', { name: 'Cubes' })).toBeChecked();
    // Nothing changed yet, and Renumber or Keep the codes is asked every time.
    expect(apply).toBeDisabled();
    const up = within(sheet).getByRole('textbox', { name: 'Up' });
    await user.clear(up);
    await user.type(up, '5');
    expect(apply).toBeDisabled();
    await user.click(within(sheet).getByRole('radio', { name: /^Keep the codes/ }));
    expect(apply).toBeEnabled();
    // The preview: two new compartments at the bottom, numbered after the others.
    expect(
      within(sheet).getByText('2 across, 5 up, counted from the top left, row by row'),
    ).toBeVisible();
    const preview = within(sheet).getByRole('list', { name: 'Compartments after the change' });
    expect(within(preview).getAllByRole('listitem')).toHaveLength(10);
    expect(within(preview).getAllByText('New')).toHaveLength(2);
    expect(within(sheet).queryByText(/^Taken out/)).toBeNull();
    await user.click(apply);

    expect(
      await within(region()).findByText(said('Changed the layout of Cube shelf 01')),
    ).toBeVisible();
    expect(mock.lastCall('POST', p.placeChangeLayout(id))?.body).toEqual({
      from: { columns: 2, rows: 4 },
      kind: 'grid',
      rows: [1, 2, 3, 4, null],
      cols: [1, 2],
      renumber: false,
    });
    await waitFor(() => expect(grid()).toHaveLength(10));
    expect(grid()[8]).toBe('9KX01-F0105@5,1');

    await user.click(within(region()).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(grid()).toHaveLength(8));
  });

  it('numbers a new one after one in the trash, in the preview and once applied', async () => {
    const { state, id } = withShelf();
    const last = state.inventory.places.find((x) => x.id.endsWith('f108')) as StoredPlace;
    last.deletedAt = new Date().toISOString();
    const { user } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await openSheet(user);
    const up = within(sheet).getByRole('textbox', { name: 'Up' });
    await user.clear(up);
    await user.type(up, '5');
    await user.click(within(sheet).getByRole('radio', { name: 'At the top' }));
    await user.click(within(sheet).getByRole('radio', { name: /^Keep the codes/ }));
    const after = within(sheet).getByRole('list', { name: 'Compartments after the change' });
    expect(
      within(after)
        .getAllByText('New')
        .map((x) => x.parentElement?.textContent),
    ).toEqual(['9New', '10New']);
    await user.click(within(sheet).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(grid()).toHaveLength(9));
    expect(grid().some((x) => x.startsWith('8KX01'))).toBe(false);
    // Its hole went down with its row.
    const now = state.inventory.places.find((x) => x.id === last.id);
    expect(now?.cell).toMatchObject({ row: 5, col: 2 });
  });

  it('takes the top row out: says what each holds, and where it goes', async () => {
    const { state, id } = withShelf();
    thingIn(state, '01970000-0000-7000-8000-00000000f101', 'Board games');
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await openSheet(user);
    const up = within(sheet).getByRole('textbox', { name: 'Up' });
    await user.clear(up);
    await user.type(up, '3');
    await user.click(within(sheet).getByRole('radio', { name: 'At the top' }));
    await user.click(within(sheet).getByRole('radio', { name: /^Renumber/ }));
    const out = within(sheet).getByRole('list', { name: 'Taken out' });
    expect(
      within(out)
        .getAllByRole('listitem')
        .map((li) => plainText(li.textContent ?? '')),
    ).toEqual(['Cube 1: 1 thing', 'Cube 2: empty']);
    expect(
      within(sheet).getByText('Nothing is put in the trash but the empty compartments.'),
    ).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: /What is in them goes to/ }));
    await user.click(await screen.findByRole('option', { name: 'Cube 3' }));
    await user.click(within(sheet).getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.placeChangeLayout(id))?.body).toEqual({
        from: { columns: 2, rows: 4 },
        kind: 'grid',
        rows: [2, 3, 4],
        cols: [1, 2],
        renumber: true,
        contentsTo: '01970000-0000-7000-8000-00000000f103',
      }),
    );
    const games = mock.state.inventory.things.find((x) => x.name === 'Board games');
    expect(games?.placeId).toBe('01970000-0000-7000-8000-00000000f103');
  });

  it('turns cubes into drawers, one column, named in its own words', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('radio', { name: 'Drawers' }));
    expect(within(sheet).getByRole('textbox', { name: 'Drawers' })).toHaveValue('4');
    await user.click(within(sheet).getByRole('radio', { name: 'At the left' }));
    await user.click(within(sheet).getByRole('radio', { name: /^Keep the codes/ }));
    // The right column stays; the left one is taken out.
    const out = within(sheet).getByRole('list', { name: 'Taken out' });
    expect(within(out).getAllByRole('listitem')).toHaveLength(4);
    await user.click(within(sheet).getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.placeChangeLayout(id))?.body).toEqual({
        from: { columns: 2, rows: 4 },
        kind: 'drawers',
        rows: [1, 2, 3, 4],
        cols: [2],
        renumber: false,
        compartmentName: 'Drawer {n}',
      }),
    );
    const two = mock.state.inventory.places.find((x) => x.id.endsWith('f102'));
    expect(two).toMatchObject({ name: 'Drawer 2', kindKey: 'drawer' });
  });

  it('won’t cut through a merged compartment, and says how', async () => {
    const { state, id } = withShelf();
    const one = state.inventory.places.find((x) => x.id.endsWith('f101')) as StoredPlace;
    one.cell = {
      row: 1,
      col: 1,
      rows: 2,
      n: 1,
      parts: [
        {
          row: 2,
          col: 1,
          n: 3,
          placeId: '01970000-0000-7000-8000-00000000f103',
          name: 'Cube 3',
          codes: [],
          shortIds: [],
        },
      ],
    };
    const three = state.inventory.places.find((x) => x.id.endsWith('f103')) as StoredPlace;
    three.deletedAt = '2026-12-01T10:00:00.000Z';
    three.cell = undefined;
    const { user } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await openSheet(user);
    const up = within(sheet).getByRole('textbox', { name: 'Up' });
    await user.clear(up);
    await user.type(up, '3');
    await user.click(within(sheet).getByRole('radio', { name: 'At the top' }));
    await user.click(within(sheet).getByRole('radio', { name: /^Keep the codes/ }));
    expect(
      within(sheet).getByText(said('Split Cube 1 first, or keep all its rows and columns.')),
    ).toBeVisible();
    expect(within(sheet).getByRole('button', { name: 'Apply' })).toBeDisabled();
  });
});

describe('trashing furniture (#445)', () => {
  const trashSheet = async (user: Awaited<ReturnType<typeof renderApp>>['user']) => {
    await user.click(screen.getByRole('button', { name: /^Move to trash/ }));
    return screen.findByRole('alertdialog', { name: 'Move Cube shelf 01 to the trash?' });
  };

  it('asks nothing when its compartments are empty: they go with it', async () => {
    const { state, id } = withShelf();
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await trashSheet(user);
    expect(
      within(sheet).getByText(
        'Its 8 compartments go to the trash with it, and come back with it on Restore.',
      ),
    ).toBeVisible();
    expect(within(sheet).queryByRole('radiogroup')).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Move to trash' }));
    await waitFor(() => expect(mock.lastCall('POST', p.placeTrash(id))?.body).toEqual({}));
  });

  it('asks only about what is in it and its compartments, and moves it to the room', async () => {
    const { state, id } = withShelf();
    const base = state.inventory.things.find((x) => x.id === INV_IDS.thing.tv);
    if (!base) throw new Error('fixture');
    const cube = '01970000-0000-7000-8000-00000000f103';
    state.inventory.things.push({
      ...base,
      id: '01970000-0000-7000-8000-00000000f201',
      shortCode: null,
      name: 'Board games',
      placeId: cube,
      containerId: null,
    });
    const tray = state.inventory.places.find((x) => x.id === cube) as StoredPlace;
    state.inventory.places.push({
      ...tray,
      id: '01970000-0000-7000-8000-00000000f202',
      parentId: id,
      name: 'Top tray',
      kindKey: 'zone',
      cell: undefined,
      ownCodes: [],
    });
    const { user, mock } = await renderApp(`/p/${id}`, { state, digits: 'western' });
    await findHeading('Cube shelf 01');
    const sheet = await trashSheet(user);
    expect(
      within(sheet).getByText(
        'Its 8 compartments go to the trash with it, and come back with it on Restore.',
      ),
    ).toBeVisible();
    expect(
      within(sheet).getByText(
        (_, el) =>
          el?.tagName === 'P' &&
          plainText(el.textContent ?? '') ===
            'Cube shelf 01 and its compartments hold 1 place and 1 thing. What should happen to them?',
      ),
    ).toBeVisible();
    const move = within(sheet).getByRole('radio', { name: /Move them to Office/ });
    expect(move).toBeChecked();
    expect(
      within(sheet).getByText('Only Cube shelf 01 and its compartments go to the trash.'),
    ).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Move to trash' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.placeTrash(id))?.body).toEqual({
        contents: 'move',
        moveTo: { placeId: INV_IDS.place.office },
      }),
    );
  });
});
