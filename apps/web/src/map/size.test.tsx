import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keys } from '@/api/queries';
import type { Me } from '@/api/types';
import { setDigits, setLocale } from '@/lib/prefs';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { SizeFields } from './size';

// #240, #241: a sized shape's numbers on its card while arranging. A cube shelf by its cubes
// across and up (turned on its side by swapping them); a bookcase by its width, depth and height
// in centimetres and its levels. Each change is a new model for the shape, its numbers in it.

afterEach(() => {
  setLocale('en');
  setDigits('eastern');
});

const value = (name: string) => (screen.getByRole('textbox', { name }) as HTMLInputElement).value;

describe('SizeFields: a cube shelf (#240)', () => {
  it('shows its grid and its outside size, 2 × 2 at first', async () => {
    await renderUI(<SizeFields model="cube_grid" onModel={vi.fn()} />);
    expect(value('Cubes across')).toBe('2');
    expect(value('Cubes up')).toBe('2');
    expect(screen.getByText('77 × 39 × 77 cm')).toBeTruthy();
    // A square grid is the same on its side.
    expect(screen.queryByRole('button', { name: 'Turn on its side' })).toBeNull();
    expectLogicalOnly();
  });

  it('adds and takes away cubes with the arrow keys, the buttons and typing', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(<SizeFields model="cube_grid" onModel={onModel} />);
    await user.click(screen.getByRole('textbox', { name: 'Cubes across' }));
    await user.keyboard('{ArrowUp}');
    expect(onModel).toHaveBeenLastCalledWith('cube_grid_3x2');
    const up = screen.getByRole('textbox', { name: 'Cubes up' });
    await user.clear(up);
    await user.type(up, '4{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('cube_grid_2x4');
    // No more than eight, no fewer than one.
    await user.clear(up);
    await user.type(up, '12{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('cube_grid_2x8');
  });

  it('turns a standing one on its side, and reads back what it wrote', async () => {
    const onModel = vi.fn();
    const { user, unmount } = await renderUI(
      <SizeFields model="cube_grid_1x4" onModel={onModel} />,
    );
    expect(screen.getByText('42 × 39 × 147 cm')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Turn on its side' }));
    expect(onModel).toHaveBeenLastCalledWith('cube_grid_4x1');
    unmount();
    await renderUI(<SizeFields model="cube_grid_4x1" onModel={onModel} />);
    expect(value('Cubes across')).toBe('4');
    expect(value('Cubes up')).toBe('1');
    expect(screen.getByText('147 × 39 × 42 cm')).toBeTruthy();
  });
});

describe('SizeFields: a bookcase (#241)', () => {
  it('shows its size in centimetres and its levels, 80 × 28 × 202 with 6 at first', async () => {
    await renderUI(<SizeFields model="bookcase" onModel={vi.fn()} />);
    expect(value('Width')).toBe('80 cm');
    expect(value('Depth')).toBe('28 cm');
    expect(value('Height')).toBe('202 cm');
    expect(value('Levels')).toBe('6');
    expectLogicalOnly();
  });

  it('changes its size and its levels, and keeps the levels to what its height fits', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(<SizeFields model="bookcase" onModel={onModel} />);
    const width = screen.getByRole('textbox', { name: 'Width' });
    await user.clear(width);
    await user.type(width, '40{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('bookcase_40x28x202_6');
    await user.click(screen.getByRole('textbox', { name: 'Levels' }));
    await user.keyboard('{ArrowDown}');
    expect(onModel).toHaveBeenLastCalledWith('bookcase_80x28x202_5');
    // A 60 cm high bookcase holds four levels at most.
    const height = screen.getByRole('textbox', { name: 'Height' });
    await user.clear(height);
    await user.type(height, '60{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('bookcase_80x28x60_4');
  });

  it('says nothing for a shape with one size', async () => {
    const { container } = await renderUI(<SizeFields model="bookshelf" onModel={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('reads in Arabic, right to left, in Arabic digits', async () => {
    setLocale('ar');
    await renderUI(<SizeFields model="cube_grid_1x4" onModel={vi.fn()} />, { locale: 'ar' });
    const across = screen.getAllByRole('textbox')[0] as HTMLInputElement;
    expect(across.value).toBe('١');
    expectLogicalOnly();
  });

  it.each([
    ['eastern', '40'],
    ['western', '٤٠'],
  ] as const)(
    'in Arabic with %s digits, takes the other keyboard’s digits too',
    async (d, typed) => {
      setLocale('ar');
      setDigits(d);
      const onModel = vi.fn();
      const { user } = await renderUI(<SizeFields model="bookcase" onModel={onModel} />, {
        locale: 'ar',
      });
      const width = screen.getAllByRole('textbox')[0] as HTMLInputElement;
      await user.clear(width);
      await user.type(width, `${typed}{Enter}`);
      expect(onModel).toHaveBeenLastCalledWith('bookcase_40x28x202_6');
    },
  );

  it('says what isn’t a whole number, and keeps the size it has', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(<SizeFields model="bookcase" onModel={onModel} />);
    const width = screen.getByRole('textbox', { name: 'Width' });
    for (const typed of ['1e3', '-2', '40,5', '40.0', '40,0']) {
      await user.clear(width);
      await user.type(width, `${typed}{Enter}`);
      expect(width).toHaveValue(typed);
      expect(width.getAttribute('aria-invalid')).toBe('true');
    }
    expect(screen.getByText('Enter a whole number.')).toBeTruthy();
    expect(onModel).not.toHaveBeenCalled();
  });
});

describe('SizeFields: a shelving unit (#485)', () => {
  it('shows its size in centimetres and its shelves, 90 × 50 × 180 with 4 at first', async () => {
    await renderUI(<SizeFields model="shelving_unit" onModel={vi.fn()} />);
    expect(value('Width')).toBe('90 cm');
    expect(value('Depth')).toBe('50 cm');
    expect(value('Height')).toBe('180 cm');
    expect(value('Shelves')).toBe('4');
    expect(screen.queryByRole('textbox', { name: 'Levels' })).toBeNull();
    expectLogicalOnly();
  });

  it('changes its size and its shelves, two at least and what its height fits', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(<SizeFields model="shelving_unit" onModel={onModel} />);
    const depth = screen.getByRole('textbox', { name: 'Depth' });
    await user.clear(depth);
    await user.type(depth, '80{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('shelving_unit_90x80x180_4');
    const shelves = screen.getByRole('textbox', { name: 'Shelves' });
    await user.clear(shelves);
    await user.type(shelves, '1{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('shelving_unit_90x50x180_2');
    // A 60 cm high one holds four shelves at most.
    const height = screen.getByRole('textbox', { name: 'Height' });
    await user.clear(height);
    await user.type(height, '60{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('shelving_unit_90x50x60_4');
  });
});

describe('SizeFields: a kitchen island (#569)', () => {
  it('shows its size in centimetres, 180 × 90 × 90 at first, and no count', async () => {
    await renderUI(<SizeFields model="kitchen_island" onModel={vi.fn()} />);
    expect(value('Width')).toBe('180 cm');
    expect(value('Depth')).toBe('90 cm');
    expect(value('Height')).toBe('90 cm');
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expectLogicalOnly();
  });

  it('changes its width, depth and height, kept to an island’s', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(<SizeFields model="kitchen_island" onModel={onModel} />);
    const width = screen.getByRole('textbox', { name: 'Width' });
    await user.clear(width);
    await user.type(width, '240{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('kitchen_island_240x90x90');
    const height = screen.getByRole('textbox', { name: 'Height' });
    await user.clear(height);
    await user.type(height, '200{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('kitchen_island_180x90x110');
    const depth = screen.getByRole('textbox', { name: 'Depth' });
    await user.clear(depth);
    await user.type(depth, '20{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('kitchen_island_180x50x90');
  });
});

// #385: in imperial a bookcase is sized in whole inches and a cube shelf's outside size in inches,
// kept in centimetres as before.
function inImperial(ui: ReactElement) {
  const qc = new QueryClient();
  qc.setQueryData(keys.me, { profile: { units: 'imperial' } } as Me);
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('SizeFields in imperial (#385)', () => {
  it('shows a bookcase in inches and saves centimetres', async () => {
    const onModel = vi.fn();
    const { user } = await renderUI(inImperial(<SizeFields model="bookcase" onModel={onModel} />));
    expect(value('Width')).toBe('31 in');
    expect(value('Depth')).toBe('11 in');
    expect(value('Height')).toBe('80 in');
    const width = screen.getByRole('textbox', { name: 'Width' });
    await user.clear(width);
    await user.type(width, '30{Enter}');
    expect(onModel).toHaveBeenLastCalledWith('bookcase_76x28x202_6');
    await user.clear(width);
    await user.type(width, `2'6"{Enter}`);
    expect(onModel).toHaveBeenLastCalledWith('bookcase_76x28x202_6');
    // An inch a step.
    await user.keyboard('{ArrowUp}');
    expect(onModel).toHaveBeenLastCalledWith('bookcase_81x28x202_6');
  });

  it('says what isn’t a size in inches', async () => {
    const { user } = await renderUI(inImperial(<SizeFields model="bookcase" onModel={vi.fn()} />));
    const width = screen.getByRole('textbox', { name: 'Width' });
    await user.clear(width);
    await user.type(width, 'wide{Enter}');
    expect(screen.getByText('Enter inches, like 30 in.')).toBeTruthy();
  });

  it('gives a cube shelf’s outside size in inches', async () => {
    await renderUI(inImperial(<SizeFields model="cube_grid" onModel={vi.fn()} />));
    expect(screen.getByText('30 × 15 × 30 in')).toBeTruthy();
  });
});
