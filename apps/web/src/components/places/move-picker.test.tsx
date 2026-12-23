/**
 * The bulk move's picker (#752) offers every box of a location, as a single thing's Move does: a
 * box inside another box, and the ones past the 50 a place's tree shows.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { renderUI } from '@/test/render';
import { MoveThingsForm } from './move-picker';

const BOX = INV_IDS.thing.box3;
const newId = (n: number) => `01926f00-0000-7000-8000-0000009${String(n).padStart(5, '0')}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderForm(
  add: (box: StoredThing) => StoredThing[],
  thingIds: string[] = [INV_IDS.thing.tv],
) {
  const state = ownerScenario();
  const box = state.inventory.things.find((t) => t.id === BOX);
  if (!box) throw new Error('Box 3 is not in the fixtures');
  state.inventory.things.push(...add(box));
  const fetch = vi.fn(createMockApi(state).fetch);
  vi.stubGlobal('fetch', fetch);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { user } = await renderUI(
    <QueryClientProvider client={qc}>
      <MoveThingsForm thingIds={thingIds} fromLocationId={IDS.home} onMoved={() => {}} />
    </QueryClientProvider>,
  );
  await screen.findByRole('radio', { name: /Cable box/ });
  return { state, user };
}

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
  });
});
