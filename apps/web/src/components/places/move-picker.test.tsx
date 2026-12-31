/**
 * The bulk move's picker (#752) offers every box of a location, as a single thing's Move does: a
 * box inside another box, the ones past the 50 a place's tree shows, and by search the ones past
 * what the picker reads of a location.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { WherePicker, type WhereValue } from '@/components/things/pickers';
import { renderUI } from '@/test/render';
import { MoveThingsForm } from './move-picker';

const BOX = INV_IDS.thing.box3;
const newId = (n: number) => `01926f00-0000-7000-8000-0000009${String(n).padStart(5, '0')}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

type Fetch = typeof globalThis.fetch;

async function renderPicker(
  picker: ReactNode,
  add: (box: StoredThing, state: MockState) => StoredThing[],
  wrap: (fetch: Fetch) => Fetch = (f) => f,
) {
  const state = ownerScenario();
  const box = state.inventory.things.find((t) => t.id === BOX);
  if (!box) throw new Error('Box 3 is not in the fixtures');
  state.inventory.things.push(...add(box, state));
  vi.stubGlobal('fetch', vi.fn(wrap(createMockApi(state).fetch as Fetch)));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { user, unmount } = await renderUI(
    <QueryClientProvider client={qc}>{picker}</QueryClientProvider>,
  );
  return { state, user, unmount };
}

async function renderForm(
  add: (box: StoredThing, state: MockState) => StoredThing[],
  thingIds: string[] = [INV_IDS.thing.tv],
  wrap?: (fetch: Fetch) => Fetch,
) {
  const out = await renderPicker(
    <MoveThingsForm thingIds={thingIds} fromLocationId={IDS.home} onMoved={() => {}} />,
    add,
    wrap,
  );
  await screen.findByRole('radio', { name: /Cable box/ });
  return out;
}

/** Home has more boxes than a picker reads: its list never ends, and leaves `id` out. A search by
 * name answers as ever, or fails with `searchFails`. */
const neverEnds =
  (id: string, searchFails = false) =>
  (fetch: Fetch): Fetch =>
  async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://kept.test');
    const boxesOfHome =
      url.pathname.endsWith('/things') &&
      url.searchParams.get('container') === '1' &&
      url.searchParams.get('locationId') === IDS.home;
    if (!boxesOfHome) return fetch(input, init);
    if (url.searchParams.get('q'))
      return searchFails ? new Response('{}', { status: 500 }) : fetch(input, init);
    if (url.searchParams.get('cursor')) return Response.json({ items: [], next_cursor: 'more' });
    const page = (await (await fetch(input, init)).json()) as { items: { id: string }[] };
    return Response.json({
      ...page,
      items: page.items.filter((t) => t.id !== id),
      next_cursor: 'more',
    });
  };
const NOTE = 'Not every box is listed. Search by name to find the others.';

/** An empty box inside Box 3. */
const pouch = (box: StoredThing): StoredThing[] => [
  { ...box, id: newId(1), shortCode: 'P0VCH1', name: 'Pouch', placeId: null, containerId: BOX },
];

describe('the bulk move picker', () => {
  it('offers a box inside another box, says where it is, and moves into it', async () => {
    const { state, user } = await renderForm(pouch);
    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'Pouch');
    const option = await screen.findByRole('radio', { name: /Pouch/ });
    expect(option.closest('label')).toHaveTextContent(/Hallway closet › Box 3/);
    await user.click(option);
    await user.click(screen.getByRole('button', { name: 'Move here' }));
    await vi.waitFor(() =>
      expect(state.inventory.things.find((t) => t.id === INV_IDS.thing.tv)?.containerId).toBe(
        newId(1),
      ),
    );
  });

  it('leaves out a box being moved and the boxes inside it', async () => {
    await renderForm(pouch, [BOX]);
    expect(screen.queryByRole('radio', { name: /Box 3/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Pouch/ })).not.toBeInTheDocument();
  });

  it('offers every box of a place that has more than 50', async () => {
    const { user } = await renderForm((box) =>
      Array.from({ length: 60 }, (_, i) => ({
        ...box,
        id: newId(100 + i),
        shortCode: null,
        name: `Crate ${i + 1}`,
      })),
    );
    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'Crate 60');
    expect(await screen.findByRole('radio', { name: /Crate 60/ })).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it('says when a location has more boxes than it lists, finds one by name, and moves into it', async () => {
    const { state, user } = await renderForm(pouch, undefined, neverEnds(newId(1)));
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Pouch/ })).not.toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'Pouch');
    const option = await screen.findByRole('radio', { name: /Pouch/ });
    expect(option.closest('label')).toHaveTextContent(/Hallway closet › Box 3/);
    await user.click(option);
    await user.click(screen.getByRole('button', { name: 'Move here' }));
    await vi.waitFor(() =>
      expect(state.inventory.things.find((t) => t.id === INV_IDS.thing.tv)?.containerId).toBe(
        newId(1),
      ),
    );
  });

  it('never says nothing matches when that search failed', async () => {
    const { user } = await renderForm(pouch, undefined, neverEnds(newId(1), true));
    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'Pouch');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No place matches that.')).not.toBeInTheDocument();
  });

  it('names a box with no name, and the Unplaced area, on the way to a box', async () => {
    const { user } = await renderForm((box, state) => {
      // The area's stored name is never shown: it is Unplaced in the reader's language.
      const area = state.inventory.places.find((p) => p.id === INV_IDS.place.homeUnplaced);
      if (area) area.name = 'stored name';
      const unnamed = { ...box, id: newId(2), shortCode: null, name: null };
      return [
        unnamed,
        {
          ...box,
          id: newId(3),
          shortCode: null,
          name: 'Tin',
          placeId: null,
          containerId: newId(2),
        },
        { ...box, id: newId(4), shortCode: null, name: 'Tub', placeId: INV_IDS.place.homeUnplaced },
      ];
    });
    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'T');
    const tin = await screen.findByRole('radio', { name: /^Tin/ });
    expect(tin.closest('label')).toHaveTextContent(/Hallway closet › Untitled$/);
    const tub = screen.getByRole('radio', { name: /^Tub/ });
    expect(tub.closest('label')).toHaveTextContent(/Home › Unplaced$/);
  });
});

describe('the single Move’s picker', () => {
  const picker = (onChange: (v: unknown) => void) => (
    <WherePicker
      value={{ locationId: IDS.home, target: { placeId: '' } }}
      onChange={onChange}
      allowOtherLocations={false}
    />
  );

  it('finds a box past the ones it lists', async () => {
    const onChange = vi.fn();
    const { user } = await renderPicker(picker(onChange), pouch, neverEnds(newId(1)));
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    const box = screen.getByRole('combobox', { name: 'Room, spot or box' });
    await user.type(box, 'Pouch');
    await user.click(await screen.findByRole('option', { name: /Pouch/ }));
    expect(onChange).toHaveBeenLastCalledWith({
      locationId: IDS.home,
      target: { containerId: newId(1) },
    });
  });

  it('shows a box found by name again when other words are typed and left', async () => {
    function Where() {
      const [value, setValue] = useState<WhereValue>({
        locationId: IDS.home,
        target: { placeId: '' },
      });
      return <WherePicker value={value} onChange={setValue} allowOtherLocations={false} />;
    }
    const { user } = await renderPicker(<Where />, pouch, neverEnds(newId(1)));
    const box = screen.getByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.type(box, 'Pouch');
    await user.click(await screen.findByRole('option', { name: /Pouch/ }));
    expect(box).toHaveValue('Pouch');
    // These words don't find it, and the list never held it.
    await user.clear(box);
    await user.type(box, 'Cable');
    expect(await screen.findByRole('option', { name: /Cable box/ })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    await user.tab();
    expect(box).toHaveValue('Pouch');
  });

  it('names a box with no name on the way to another', async () => {
    const { user } = await renderPicker(picker(vi.fn()), (box) => [
      { ...box, id: newId(2), shortCode: null, name: null },
      { ...box, id: newId(3), shortCode: null, name: 'Tin', placeId: null, containerId: newId(2) },
    ]);
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.type(box, 'Tin');
    expect(await screen.findByRole('option', { name: /Tin/ })).toHaveTextContent(
      /Hallway closet › Untitled/,
    );
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it('lists the location as its tree, each box under its place, and by path once you search', async () => {
    const { user } = await renderPicker(picker(vi.fn()), (box) => [
      ...pouch(box),
      {
        ...box,
        id: newId(5),
        shortCode: null,
        name: 'Biscuit tin',
        placeId: INV_IDS.place.deskDrawer,
      },
    ]);
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.click(box);
    const padding = (option: HTMLElement) =>
      option.querySelector<HTMLElement>('[data-slot=where]')?.style.paddingInlineStart ?? '';
    const indent = (name: RegExp) =>
      Number.parseFloat(padding(screen.getByRole('option', { name })));
    await screen.findByRole('option', { name: /^Office/ });
    // Each level further in: a room, a spot in it, a box in that; and a box inside a box.
    expect(indent(/^Desk drawer/)).toBeGreaterThan(indent(/^Office/));
    expect(indent(/^Biscuit tin/)).toBeGreaterThan(indent(/^Desk drawer/));
    expect(indent(/^Box 3/)).toBeGreaterThan(indent(/^Hallway closet/));
    expect(indent(/^Pouch/)).toBeGreaterThan(indent(/^Box 3/));
    const names = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    const at = (name: string) => names.findIndex((n) => n.startsWith(name));
    expect(at('Biscuit tin')).toBe(at('Desk drawer') + 1);
    expect(at('Pouch')).toBe(at('Box 3') + 1);
    // The indent says it on screen; a screen reader still hears the path.
    const path = () => screen.getByText('Hallway closet › Box 3');
    expect(path()).toHaveClass('sr-only');

    await user.type(box, 'Pouch');
    await vi.waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    expect(path()).not.toHaveClass('sr-only');
    expect(padding(screen.getByRole('option'))).toBe('');

    await user.clear(box);
    await vi.waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(names.length));
    expect(path()).toHaveClass('sr-only');
  });

  it('stops indenting a deep tree, so a phone has room for the name (#874)', async () => {
    const DEEP = 9;
    const { user } = await renderPicker(picker(vi.fn()), (box) =>
      Array.from({ length: DEEP }, (_, i) => ({
        ...box,
        id: newId(20 + i),
        shortCode: null,
        name: `Nested ${i + 1}`,
        placeId: null,
        containerId: i === 0 ? BOX : newId(19 + i),
      })),
    );
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.click(box);
    const indent = (n: number) =>
      screen
        .getByRole('option', { name: new RegExp(`^Nested ${n}`) })
        .querySelector<HTMLElement>('[data-slot=where]')?.style.paddingInlineStart;
    await screen.findByRole('option', { name: /^Nested 9/ });
    expect(indent(1)).not.toBe(indent(2));
    expect(indent(DEEP)).toBe('6.25rem');
    expect(indent(DEEP - 1)).toBe('6.25rem');
  });

  // In the tree a box comes before the rooms after its own, and Enter takes the first match.
  it('takes the room on Enter, not a box in an earlier room whose name starts the same', async () => {
    for (const name of ['Kitchen stuff', 'Kitchen']) {
      const onChange = vi.fn();
      const { user, unmount } = await renderPicker(picker(onChange), (box) => [
        { ...box, id: newId(6), shortCode: null, name, placeId: INV_IDS.place.hallwayCloset },
      ]);
      const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
      await vi.waitFor(() => expect(box).toBeEnabled());
      await user.click(box);
      await user.keyboard('kit');
      await vi.waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2));
      await user.keyboard('{Enter}');
      expect(onChange).toHaveBeenLastCalledWith({
        locationId: IDS.home,
        target: { placeId: INV_IDS.place.kitchen },
      });
      unmount();
    }
  });

  // A search puts places first, so a box is no longer under its own: its path has to say where it
  // is, even when the search leaves every row in.
  it('says each match’s path while you search, even when everything matches', async () => {
    const { user } = await renderPicker(
      <WherePicker
        value={{ locationId: IDS.garage, target: { placeId: '' } }}
        onChange={vi.fn()}
        allowOtherLocations={false}
      />,
      (box) => [
        {
          ...box,
          id: newId(8),
          shortCode: null,
          locationId: IDS.garage,
          placeId: INV_IDS.place.shelves,
          name: 'Lights',
        },
      ],
    );
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.click(box);
    const all = (await screen.findAllByRole('option')).length;
    expect(all).toBeGreaterThan(2);
    const where = () => {
      const option = screen.getByRole('option', { name: /^Lights/ });
      return {
        indent: option.querySelector<HTMLElement>('[data-slot=where]')?.style.paddingInlineStart,
        path: within(option).getByText('Shelves'),
      };
    };
    expect(where().indent).not.toBe('');
    await user.type(box, 'l');
    await vi.waitFor(() => expect(where().indent).toBe(''));
    expect(screen.getAllByRole('option')).toHaveLength(all);
    expect(where().path).not.toHaveClass('sr-only');
  });

  it('asks once for a page of boxes that fails, opens, and finds a box by name (#869)', async () => {
    const asked = vi.fn();
    const secondFails =
      (fetch: Fetch): Fetch =>
      async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
          'http://kept.test',
        );
        if (url.searchParams.get('cursor') !== 'more')
          return neverEnds(newId(1))(fetch)(input, init);
        asked();
        return new Response('{}', { status: 500 });
      };
    const { user } = await renderPicker(picker(vi.fn()), pouch, secondFails);
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    const box = screen.getByRole('combobox', { name: 'Room, spot or box' });
    expect(box).toBeEnabled();
    await user.type(box, 'Pouch');
    expect(await screen.findByRole('option', { name: /Pouch/ })).toBeInTheDocument();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('waits for every page of boxes before it opens', async () => {
    let answer = () => {};
    const second = new Promise<void>((done) => {
      answer = done;
    });
    const twoPages =
      (fetch: Fetch): Fetch =>
      async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
          'http://kept.test',
        );
        if (!url.pathname.endsWith('/things') || url.searchParams.get('container') !== '1')
          return fetch(input, init);
        if (url.searchParams.get('cursor')) {
          await second;
          return Response.json({ items: [], next_cursor: null });
        }
        const page = (await (await fetch(input, init)).json()) as object;
        return Response.json({ ...page, next_cursor: 'more' });
      };
    await renderPicker(picker(vi.fn()), pouch, twoPages);
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    const asked = () =>
      vi
        .mocked(fetch)
        .mock.calls.some(([input]) =>
          String(input instanceof Request ? input.url : input).includes('cursor=more'),
        );
    await vi.waitFor(() => expect(asked()).toBe(true));
    expect(box).toBeDisabled();
    answer();
    await vi.waitFor(() => expect(box).toBeEnabled());
  });

  it('says the path of a box whose own box is not listed, even in the tree', async () => {
    const inPouch = (box: StoredThing) => [
      ...pouch(box),
      { ...box, id: newId(7), shortCode: null, name: 'Tin', placeId: null, containerId: newId(1) },
    ];
    const { user } = await renderPicker(picker(vi.fn()), inPouch, neverEnds(newId(1)));
    const box = await screen.findByRole('combobox', { name: 'Room, spot or box' });
    await vi.waitFor(() => expect(box).toBeEnabled());
    await user.click(box);
    await screen.findByRole('option', { name: /^Tin/ });
    expect(screen.getByText('Hallway closet › Box 3 › Pouch')).not.toHaveClass('sr-only');
  });
});
