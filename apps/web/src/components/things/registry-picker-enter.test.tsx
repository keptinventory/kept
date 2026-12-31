/**
 * #549 review: Enter in a pick list takes what was typed when it names a row, else the first real
 * row, and never the "Add “…”" row by accident. A typo in Brand plus Enter adds no brand.
 * Picking a row closes the list. A shop that isn't listed can be added like a brand, and one
 * typed and not added stays in the box, which says it isn't saved.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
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

describe('a shop that is not in the list', () => {
  const amazon = { id: 'v0', name: 'Amazon.eg' };
  const UNSAVED = /Corner shop.* isn't saved yet\. Choose it in the list, or clear the box\./;

  /** The Shop box over a server whose search finds `found`; every request it gets, in order. */
  async function renderShop(
    found: { id: string; name: string }[] = [],
    made = 201,
    start: string | null = null,
  ) {
    const asked: { method: string; path: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        asked.push({ method, path: String(url), body });
        const answer =
          method === 'POST'
            ? { item: { id: 'v-new', ...body }, possibleDuplicates: [] }
            : { items: found, next_cursor: null };
        return new Response(JSON.stringify(answer), {
          status: method === 'POST' ? made : 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    qc.setQueryData(['registry', 'vendors', ACCOUNT, { limit: 200 }], { items: [amazon] });
    const onChange = vi.fn();
    const onOpenName = vi.fn();
    function Shop() {
      const [value, setValue] = useState<string | null>(start);
      return (
        <>
          <RegistryPicker
            kind="vendors"
            accountId={ACCOUNT}
            addIn="loc-1"
            label="Shop"
            value={value}
            onOpenName={onOpenName}
            onChange={(id) => {
              onChange(id);
              setValue(id);
            }}
          />
          <input aria-label="Price" />
        </>
      );
    }
    const r = await renderUI(
      <QueryClientProvider client={qc}>
        <Shop />
      </QueryClientProvider>,
    );
    return {
      ...r,
      asked,
      onChange,
      onOpenName,
      box: screen.getByRole('combobox', { name: 'Shop' }),
    };
  }

  it('is added by its name, as a store, and chosen', async () => {
    const { user, asked, onChange, box } = await renderShop();
    await user.click(box);
    await user.keyboard('Corner shop');
    await user.click(screen.getByRole('option', { name: 'Add “Corner shop”' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('v-new'));
    expect(asked.filter((a) => a.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: `/api/v1/accounts/${ACCOUNT}/vendors`,
        body: { name: 'Corner shop', kind: 'store' },
      },
    ]);
    expect(box).toHaveValue('Corner shop');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  // Done leaves the list open and the box without the focus, so nothing closes the list at the tap.
  it('is sent once when Add is tapped twice after the keyboard is put away', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    const { user, asked, onChange, box } = await renderShop();
    await user.click(box);
    await user.keyboard('Corner shop');
    act(() => box.blur());
    // The server takes its time, and both taps come before its answer.
    const server = globalThis.fetch;
    let answer = () => {};
    const slow = new Promise<void>((done) => {
      answer = done;
    });
    vi.stubGlobal('fetch', (...asking: Parameters<typeof server>) =>
      slow.then(() => server(...asking)),
    );
    await user.dblClick(screen.getByRole('option', { name: 'Add “Corner shop”' }));
    answer();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('v-new'));
    expect(asked.filter((a) => a.method === 'POST')).toHaveLength(1);
    expect(box).toHaveValue('Corner shop');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes the list a phone’s Done left open while it is being added (#874)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    const { user, onChange, box } = await renderShop();
    await user.click(box);
    await user.keyboard('Corner shop');
    act(() => box.blur());
    const server = globalThis.fetch;
    let answer = () => {};
    const slow = new Promise<void>((done) => {
      answer = done;
    });
    vi.stubGlobal('fetch', (...asking: Parameters<typeof server>) =>
      slow.then(() => server(...asking)),
    );
    await user.click(screen.getByRole('option', { name: 'Add “Corner shop”' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    // The box is grey with the name in it until the answer.
    expect(box).toBeDisabled();
    expect(box).toHaveValue('Corner shop');
    answer();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('v-new'));
    expect(box).toHaveValue('Corner shop');
  });

  it('is found, not added twice, when the account has it past the ones listed', async () => {
    const { user, asked, onChange, box } = await renderShop([
      { id: 'v-near', name: 'Corner shop Maadi' },
      { id: 'v-201', name: 'Corner Shop' },
    ]);
    await user.click(box);
    await user.keyboard('corner shop');
    await user.click(screen.getByRole('option', { name: 'Add “corner shop”' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('v-201'));
    expect(asked.filter((a) => a.method === 'POST')).toEqual([]);
    expect(box).toHaveValue('Corner Shop');
  });

  it('is not offered while a listed shop has that name', async () => {
    const { user, box } = await renderShop();
    await user.click(box);
    await user.keyboard('amazon.EG');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Amazon.eg']);
  });

  it('keeps a name typed and never added, and says it is not saved', async () => {
    const { user, asked, onChange, onOpenName, box } = await renderShop();
    await user.click(box);
    await user.keyboard('Corner shop');
    expect(onOpenName).toHaveBeenLastCalledWith('typed');
    expect(screen.queryByText(UNSAVED)).toBeNull();
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Price' })).toHaveFocus();
    expect(box).toHaveValue('Corner shop');
    expect(screen.getByText(UNSAVED)).toBeInTheDocument();
    expect(box).toBeInvalid();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange.mock.calls.filter(([id]) => id !== null)).toEqual([]);
    expect(asked.filter((a) => a.method === 'POST')).toEqual([]);
    // Back in the box, it can still be added.
    await user.click(box);
    await user.keyboard('Corner shop');
    expect(screen.queryByText(/isn't saved yet/)).toBeNull();
    await user.click(screen.getByRole('option', { name: 'Add “Corner shop”' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('v-new'));
    expect(onOpenName).toHaveBeenLastCalledWith(null);
  });

  it('is chosen when a listed one’s whole name was typed and the box left', async () => {
    const { user, onChange, onOpenName, box } = await renderShop();
    await user.click(box);
    await user.keyboard('amazon.EG');
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith('v0');
    expect(box).toHaveValue('Amazon.eg');
    expect(onOpenName).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText(/isn't saved yet/)).toBeNull();
  });

  it('is chosen once on a phone, by the tap that leaves the box (#867)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    const { user, onChange, onOpenName, box } = await renderShop();
    await user.click(box);
    await user.keyboard('amazon.EG');
    act(() => box.blur());
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('Price'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('v0');
    expect(box).toHaveValue('Amazon.eg');
    expect(onOpenName).toHaveBeenLastCalledWith(null);
  });

  it('Escape empties a name that is no choice, and the list closes', async () => {
    const { user, onChange, onOpenName, box } = await renderShop();
    await user.click(box);
    await user.keyboard('Corner shop');
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onOpenName).toHaveBeenLastCalledWith(null);
    expect(onChange.mock.calls.filter(([id]) => id !== null)).toEqual([]);
  });

  it('keeps the name when adding it fails', async () => {
    const { user, onOpenName, box } = await renderShop([], 500);
    await user.click(box);
    await user.keyboard('Corner shop');
    await user.click(screen.getByRole('option', { name: 'Add “Corner shop”' }));
    expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
    expect(box).toHaveValue('Corner shop');
    expect(onOpenName).toHaveBeenLastCalledWith('typed');
  });

  it('keeps a choice the list does not hold when the box is only passed through', async () => {
    const { user, onChange, box } = await renderShop([], 201, 'v-900');
    await user.click(box);
    await user.keyboard('x');
    await user.keyboard('{Backspace}');
    await user.tab();
    expect(onChange).not.toHaveBeenCalled();
  });
});
