/**
 * #549 review: Enter in a pick list takes what was typed when it names a row, else the first real
 * row, and never the "Add “…”" row by accident. A typo in Brand plus Enter adds no brand.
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

async function renderBrand(extra: { id: string; name: string }[] = []) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if ((init?.method ?? 'GET') === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { name?: string };
      return new Response(JSON.stringify({ item: { id: 'b-new', name: body.name ?? 'New' } }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const all = q ? [...brands, ...extra].filter((b) => b.name.toLowerCase().includes(q)) : brands;
    return new Response(JSON.stringify({ items: all }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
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

  it('picks a brand that only server search returns', async () => {
    const { user, onChange, box } = await renderBrand([{ id: 'b201', name: 'Zebra Electronics' }]);
    await user.click(box);
    await user.keyboard('Zebra');
    await user.click(await screen.findByRole('option', { name: 'Zebra Electronics' }));
    expect(onChange).toHaveBeenLastCalledWith('b201');
    expect(box).toHaveValue('Zebra Electronics');
  });

  it('keeps a newly added brand selected when the refetched list omits it', async () => {
    const { user, onChange, box } = await renderBrand();
    await user.click(box);
    await user.keyboard('Zylophone Labs');
    await user.click(screen.getByRole('option', { name: 'Add “Zylophone Labs”' }));
    expect(onChange).toHaveBeenLastCalledWith('b-new');
    expect(box).toHaveValue('Zylophone Labs');
  });
});
