import { fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { Combobox, type ComboboxOption } from './combobox';

const currencies = [
  { id: 'EGP', label: 'Egyptian pound' },
  { id: 'USD', label: 'US dollar' },
  { id: 'EUR', label: 'Euro' },
];

describe('Combobox', () => {
  it('renders a labelled combobox, never a native select', async () => {
    const { container } = await renderUI(<Combobox label="Currency" items={currencies} />);
    expect(screen.getByRole('combobox', { name: 'Currency' })).toBeInTheDocument();
    expect(container.querySelector('select')).toBeNull();
  });

  it('filters by typing and chooses with the keyboard', async () => {
    const onSelectionChange = vi.fn();
    const { user } = await renderUI(
      <Combobox label="Currency" items={currencies} onSelectionChange={onSelectionChange} />,
    );
    await user.tab();
    await user.keyboard('eur');
    const listbox = screen.getByRole('listbox');
    expect(
      within(listbox)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Euro']);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelectionChange).toHaveBeenLastCalledWith('EUR');
    expect(screen.getByRole('combobox')).toHaveValue('Euro');
  });

  it('opens with ArrowDown and closes with Escape', async () => {
    const { user } = await renderUI(<Combobox label="Currency" items={currencies} />);
    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('renders RTL with the translated empty state', async () => {
    const { user } = await renderUI(<Combobox label="العملة" items={currencies} />, {
      locale: 'ar',
    });
    await user.tab();
    await user.keyboard('zzz');
    expect(screen.getByText('لا توجد نتائج')).toBeInTheDocument();
    expectLogicalOnly();
  });
});

describe('Combobox with several choices', () => {
  const ports = ['USB-A', 'USB-C', 'HDMI'].map((id) => ({ id, label: id }));

  /** Chosen so far, as text beside the box; Enter with the list closed sends the form. */
  async function open(start: string[] = [], { items = ports, disabled = [] as string[] } = {}) {
    const onSubmit = vi.fn();
    function Form() {
      const [value, setValue] = useState<string[]>(start);
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <Combobox<ComboboxOption, 'multiple'>
            label="Ports"
            selectionMode="multiple"
            items={items}
            disabledKeys={disabled}
            value={value}
            onChange={(keys) => setValue(keys.map(String))}
          />
          <output>{value.join(' ')}</output>
          <button type="submit">Save</button>
        </form>
      );
    }
    const { user } = await renderUI(<Form />);
    const box = screen.getByRole('combobox', { name: 'Ports' });
    // An open list hides the rest of the page from screen readers.
    const chosen = () => screen.getByRole('status', { hidden: true }).textContent;
    return { user, box, onSubmit, chosen };
  }

  it('Tab leaves the box with its choices as they are', async () => {
    const { user, box, chosen } = await open(['USB-A']);
    await user.click(box);
    await user.click(screen.getByRole('option', { name: 'HDMI' }));
    expect(chosen()).toBe('USB-A HDMI');
    await user.tab();
    expect(chosen()).toBe('USB-A HDMI');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('Tab chooses nothing the pointer or the arrows only passed over', async () => {
    const { user, box, chosen } = await open(['USB-A']);
    await user.click(box);
    await user.hover(screen.getByRole('option', { name: 'USB-C' }));
    await user.tab();
    expect(chosen()).toBe('USB-A');
    await user.click(box);
    await user.keyboard('{ArrowDown}{ArrowDown}{Tab}');
    expect(chosen()).toBe('USB-A');
  });

  it('typing and Enter adds the first match not chosen yet, and never takes one off', async () => {
    const { user, box, chosen } = await open(['USB-A']);
    await user.click(box);
    await user.keyboard('usb{Enter}');
    expect(chosen()).toBe('USB-A USB-C');
    // Ready for the next one.
    expect(box).toHaveValue('');
    await user.keyboard('usb-c{Enter}');
    expect(chosen()).toBe('USB-A USB-C');
    expect(box).toHaveValue('');
  });

  it('Enter once more closes the list, and then sends the form', async () => {
    const { user, box, chosen, onSubmit } = await open();
    await user.click(box);
    await user.keyboard('hdmi{Enter}');
    expect(chosen()).toBe('HDMI');
    await user.keyboard('{Enter}');
    expect(chosen()).toBe('HDMI');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('Enter that accepts the letters of an input method adds nothing', async () => {
    const { user, box, chosen } = await open();
    await user.click(box);
    await user.keyboard('usb');
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    expect(chosen()).toBe('');
    expect(box).toHaveValue('usb');
    await user.keyboard('{Enter}');
    expect(chosen()).toBe('USB-A');
  });

  it('Enter passes over a row that is disabled', async () => {
    const { user, box, chosen } = await open([], { disabled: ['USB-A'] });
    await user.click(box);
    await user.keyboard('usb{Enter}');
    expect(chosen()).toBe('USB-C');
  });

  it('Enter tells two names apart that differ only in capitals', async () => {
    const items = ['USB-C', 'usb-c'].map((id) => ({ id, label: id }));
    const { user, box, chosen } = await open(['USB-C'], { items });
    await user.click(box);
    await user.keyboard('usb-c{Enter}');
    expect(chosen()).toBe('USB-C usb-c');
  });

  it('Enter with every match chosen keeps what was typed', async () => {
    const { user, box, chosen } = await open(['USB-A', 'USB-C']);
    await user.click(box);
    await user.keyboard('usb{Enter}');
    expect(chosen()).toBe('USB-A USB-C');
    expect(box).toHaveValue('usb');
  });

  it('Enter with no match keeps what was typed', async () => {
    const { user, box, chosen, onSubmit } = await open(['USB-A']);
    await user.click(box);
    await user.keyboard('USB-C, HDMI{Enter}');
    expect(box).toHaveValue('USB-C, HDMI');
    expect(screen.getByText('No matches')).toBeInTheDocument();
    expect(chosen()).toBe('USB-A');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
