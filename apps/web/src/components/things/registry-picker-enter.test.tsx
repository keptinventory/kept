/**
 * #549 review: Enter in a pick list takes what was typed when it names a row, else the first real
 * row, and never the "Add “…”" row by accident. A typo in Brand plus Enter adds no brand.
 * Picking a row closes the list.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderUI } from '@/test/render';
import { RegistryPicker } from './pickers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ACCOUNT = 'acct-1';
const brands = ['Brennan Audio', 'Bosch', 'Samsung'].map((name, i) => ({ id: `b${i}`, name }));

async function renderBrand() {
  const fetch = vi.fn(async () => new Response('{}', { status: 500 }));
  vi.stubGlobal('fetch', fetch);
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  qc.setQueryData(['registry', 'brands', ACCOUNT, { limit: 200 }], { items: brands });
  const onChange = vi.fn();
  function Brand() {
    const [value, setValue] = useState<string | null>(null);
    return (
      <RegistryPicker
        kind="brands"
        accountId={ACCOUNT}
        addIn="loc-1"
        label="Brand"
        value={value}
        onChange={(id) => {
          onChange(id);
          setValue(id);
        }}
      />
    );
  }
  const r = await renderUI(
    <QueryClientProvider client={qc}>
      <Brand />
    </QueryClientProvider>,
  );
  return { ...r, fetch, onChange, box: screen.getByRole('combobox', { name: 'Brand' }) };
}

const posts = (fetch: ReturnType<typeof vi.fn>) =>
  fetch.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST');

describe('Enter in the Brand picker', () => {
  it('adds no brand for a typo, where "Add “…”" is the only row', async () => {
    const { user, fetch, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('Brennan Audioo');
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Add “Brennan Audioo”']);
    await user.keyboard('{Enter}');
    expect(posts(fetch)).toEqual([]);
    // No brand is chosen: at most the empty choice is said again.
    expect(onChange.mock.calls.filter(([id]) => id !== null)).toEqual([]);
  });

  it('takes the first real brand over "Add “…”"', async () => {
    const { user, fetch, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('bo');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('b1');
    expect(box).toHaveValue('Bosch');
    expect(posts(fetch)).toEqual([]);
  });

  it('still adds one when "Add “…”" is chosen on purpose', async () => {
    const { user, fetch, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('Marantz');
    await user.click(screen.getByRole('option', { name: 'Add “Marantz”' }));
    expect(posts(fetch)).toHaveLength(1);
  });
});

describe('picking from the Brand list', () => {
  it('closes the list, and puts the whole name in the box', async () => {
    const { user, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('bo');
    await user.click(screen.getByRole('option', { name: 'Bosch' }));
    expect(onChange).toHaveBeenLastCalledWith('b1');
    expect(box).toHaveValue('Bosch');
    expect(screen.queryByRole('listbox')).toBeNull();
    // Another one, from the box that has a choice.
    await user.clear(box);
    await user.keyboard('sam');
    await user.click(screen.getByRole('option', { name: 'Samsung' }));
    expect(box).toHaveValue('Samsung');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('puts the name back when the one already chosen is picked again', async () => {
    const { user, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('bo');
    await user.click(screen.getByRole('option', { name: 'Bosch' }));
    await user.clear(box);
    await user.keyboard('bo');
    await user.click(screen.getByRole('option', { name: 'Bosch' }));
    expect(onChange).toHaveBeenLastCalledWith('b1');
    expect(box).toHaveValue('Bosch');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('emptying the box takes the choice away', async () => {
    const { user, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('bo');
    await user.click(screen.getByRole('option', { name: 'Bosch' }));
    await user.clear(box);
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(box).toHaveValue('');
  });
});
