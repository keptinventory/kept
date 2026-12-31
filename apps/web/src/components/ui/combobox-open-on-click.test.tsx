/**
 * #549: a pick list opens when you click into it, not only on its arrow. Typing still filters,
 * ArrowDown opens it and Escape closes it from the keyboard, and tabbing through a form opens none,
 * except the free-text fields that open on focus by choice (a vendor, station or person name).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VendorField, type VendorValue } from '@/components/services/vendor-field';
import { Sheet } from '@/components/things/sheet';
import { renderUI } from '@/test/render';
import { Button } from './button';
import { Combobox, type ComboboxOption } from './combobox';

afterEach(() => {
  vi.unstubAllGlobals();
});

const conditions = [
  { id: 'new', label: 'New' },
  { id: 'good', label: 'Good' },
  { id: 'fair', label: 'Fair' },
  { id: 'poor', label: 'Poor' },
];

function Condition({ start = 'good' }: { start?: string | null }) {
  const [key, setKey] = useState<string | null>(start);
  return (
    <Combobox
      label="Condition"
      items={conditions}
      selectedKey={key}
      onSelectionChange={(k) => setKey(k ? String(k) : null)}
    />
  );
}

const optionNames = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('a pick list opens on a click into the box (#549)', () => {
  it('shows the whole list on a click in the text box, not only on the arrow', async () => {
    const { user } = await renderUI(<Condition />);
    await user.click(screen.getByRole('combobox', { name: 'Condition' }));
    expect(optionNames()).toEqual(['New', 'Good', 'Fair', 'Poor']);
  });

  it('chooses an option with the mouse after that click', async () => {
    const { user } = await renderUI(<Condition />);
    const box = screen.getByRole('combobox', { name: 'Condition' });
    await user.click(box);
    await user.click(screen.getByRole('option', { name: 'Poor' }));
    expect(box).toHaveValue('Poor');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('filters by what is typed after the click, replacing the current choice', async () => {
    const { user } = await renderUI(<Condition />);
    await user.click(screen.getByRole('combobox', { name: 'Condition' }));
    await user.keyboard('fa');
    expect(optionNames()).toEqual(['Fair']);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox')).toHaveValue('Fair');
  });

  it('closes with Escape, and a second click opens it again', async () => {
    const { user } = await renderUI(<Condition />);
    const box = screen.getByRole('combobox', { name: 'Condition' });
    await user.click(box);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveFocus();
    await user.click(box);
    expect(optionNames()).toHaveLength(4);
  });

  it('opens with ArrowDown from the keyboard and closes with Escape', async () => {
    const { user } = await renderUI(<Condition />);
    await user.tab();
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{ArrowDown}');
    expect(optionNames()).toHaveLength(4);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('keeps a free-text box free: the click opens the list, and a new name stays as typed', async () => {
    const onInputChange = vi.fn();
    const { user } = await renderUI(
      <Combobox
        label="Station"
        items={[{ id: 's1', label: 'Shell Zamalek' }]}
        allowsCustomValue
        defaultInputValue="Wataniya"
        onInputChange={onInputChange}
      />,
    );
    const box = screen.getByRole('combobox', { name: 'Station' });
    await user.click(box);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{End} Giza');
    expect(box).toHaveValue('Wataniya Giza');
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('Wataniya Giza');
  });

  it('opens no pick list on Tab, while a free-text field still opens on focus and on a click', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Form() {
      const [vendor, setVendor] = useState<VendorValue>({ id: null, text: '' });
      return (
        <QueryClientProvider client={qc}>
          <Condition />
          <VendorField accountId="" value={vendor} onChange={setVendor} />
          <Combobox label="Currency" items={[{ id: 'EGP', label: 'Egyptian pound' }]} />
          <button type="button">Save</button>
        </QueryClientProvider>
      );
    }
    const { user } = await renderUI(<Form />);
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Condition' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
    // The vendor field opens on focus, as it always has: it offers names to pick or a new one.
    await user.tab();
    const vendor = screen.getByRole('combobox', { name: 'Vendor' });
    expect(vendor).toHaveFocus();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(vendor);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('takes the exact match on Enter over a "New type" row that only contains it', async () => {
    // The Homebox type picker's order: No type, the new type being made, then the Kept types.
    const onSelectionChange = vi.fn();
    const { user } = await renderUI(
      <Combobox
        aria-label="Kept type for Item"
        items={[
          { id: 'none', label: 'No type', synthetic: true },
          { id: 'new:Lamps', label: 'New type "Lamps"', synthetic: true },
          { id: 'desk', label: 'Desk lamp' },
          { id: 'lamp', label: 'Lamp' },
        ]}
        defaultSelectedKey="new:Lamps"
        onSelectionChange={onSelectionChange}
      />,
    );
    await user.click(screen.getByRole('combobox'));
    await user.keyboard('lamp{Enter}');
    expect(onSelectionChange).toHaveBeenLastCalledWith('lamp');
    expect(screen.getByRole('combobox')).toHaveValue('Lamp');
  });

  it('takes the first real row on Enter, never a made-up one, when nothing matches exactly', async () => {
    const onSelectionChange = vi.fn();
    const { user } = await renderUI(
      <Combobox
        aria-label="Kept type for Item"
        items={[
          { id: 'none', label: 'No type', synthetic: true },
          { id: 'new:Lamps', label: 'New type "Lamps"', synthetic: true },
          { id: 'desk', label: 'Desk lamp' },
        ]}
        defaultSelectedKey="none"
        onSelectionChange={onSelectionChange}
      />,
    );
    await user.click(screen.getByRole('combobox'));
    await user.keyboard('lam{Enter}');
    expect(onSelectionChange).toHaveBeenLastCalledWith('desk');
  });

  // Safari's mouse-up undoes the selection focus made. A box that opens on focus is already open
  // by the click, and the click must still select the choice so the first keystroke replaces it.
  it('replaces the choice on the first keystroke in a box that opens on focus', async () => {
    const { user } = await renderUI(
      <Combobox label="Field" menuTrigger="focus" items={conditions} defaultSelectedKey="good" />,
    );
    const box = screen.getByRole('combobox', { name: 'Field' }) as HTMLInputElement;
    box.addEventListener('mouseup', () => box.setSelectionRange(2, 2));
    await user.click(box);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, 4]);
  });

  // The phone case the language picker already had (#450), now every pick list's: a tap brings
  // up the keyboard, the browser scrolls the box clear of it, and React Aria closes the list on
  // that scroll. That one close is undone.
  it('stays open on a phone when the keyboard coming up scrolls the page', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    const { user } = await renderUI(<Condition />);
    await user.click(screen.getByRole('combobox', { name: 'Condition' }));
    fireEvent.scroll(window);
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(optionNames()).toHaveLength(4);
  });
});

/**
 * A phone's keyboard has a key that only puts the keyboard away (iOS's ✓ or Done). It takes the
 * focus from the box and gives it to nothing, and the list has to survive that: behind the
 * keyboard is where most of it is.
 */
describe("a pick list on a phone when the keyboard's Done puts it away", () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
  });
  const done = (box: HTMLElement) => act(() => box.blur());

  async function searching(ui: ReactElement = <Condition />) {
    const { user } = await renderUI(
      <>
        {ui}
        <button type="button">Save</button>
        <p>Beside it</p>
      </>,
    );
    const box = screen.getByRole('combobox');
    await user.click(box);
    await user.keyboard('o');
    return { user, box };
  }

  it('keeps the list and what was typed, and a tap chooses', async () => {
    const { user, box } = await searching();
    expect(optionNames()).toEqual(['Good', 'Poor']);
    done(box);
    expect(box).not.toHaveFocus();
    expect(optionNames()).toEqual(['Good', 'Poor']);
    expect(box).toHaveValue('o');
    await user.click(screen.getByRole('option', { name: 'Poor' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Poor');
  });

  // iOS scrolls the page back as the keyboard goes, before it says the visible box has grown.
  it('keeps both when the page scrolls back as the keyboard goes', async () => {
    const { user, box } = await searching();
    done(box);
    fireEvent.scroll(window);
    expect(optionNames()).toEqual(['Good', 'Poor']);
    expect(box).toHaveValue('o');
    await user.click(screen.getByRole('option', { name: 'Poor' }));
    expect(box).toHaveValue('Poor');
  });

  it('keeps both when that scroll comes before the box loses the focus', async () => {
    const { box } = await searching();
    fireEvent.scroll(window);
    done(box);
    expect(optionNames()).toEqual(['Good', 'Poor']);
    expect(box).toHaveValue('o');
  });

  // A browser's own button can take the focus from the page: the box stays its active element.
  it('keeps both when the page loses the focus with the box', async () => {
    const { user, box } = await searching();
    fireEvent.blur(box);
    expect(box).toHaveFocus();
    expect(optionNames()).toEqual(['Good', 'Poor']);
    expect(box).toHaveValue('o');
    await user.click(screen.getByText('Beside it'));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
  });

  // Chrome on an iPhone: its button takes the focus from the whole page, and React Aria's modal puts
  // it on the dialog around the box at once. Recorded there: focusout from the box to the dialog.
  it('keeps both when the focus falls back to the dialog around the box', async () => {
    const { user, box } = await searching(
      <section aria-label="Move" tabIndex={-1}>
        <Condition />
        <span>In the dialog</span>
      </section>,
    );
    act(() => box.closest('section')?.focus());
    expect(box).not.toHaveFocus();
    expect(optionNames()).toEqual(['Good', 'Poor']);
    expect(box).toHaveValue('o');
    await user.click(screen.getByRole('option', { name: 'Poor' }));
    expect(box).toHaveValue('Poor');
    await user.click(box);
    await user.click(screen.getByText('In the dialog'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  // The focus is on the sheet by then, where the box hears no key.
  it('closes with Escape in a sheet, and the sheet with the next one', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderUI(
      <Sheet isOpen onOpenChange={onOpenChange} title="Move">
        <Condition />
      </Sheet>,
    );
    const box = screen.getByRole('combobox');
    await user.click(box);
    await user.keyboard('o');
    const sheet = box.closest<HTMLElement>('[role="dialog"]');
    act(() => sheet?.focus());
    expect(sheet).toHaveFocus();
    expect(optionNames()).toEqual(['Good', 'Poor']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('closes when a finger beside it scrolls the page', async () => {
    const { user, box } = await searching();
    await user.pointer({ keys: '[TouchA>]', target: screen.getByText('Beside it') });
    fireEvent.scroll(window);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
  });

  it('closes on a tap beside it, with the choice back in the box', async () => {
    const { user, box } = await searching();
    done(box);
    await user.click(screen.getByText('Beside it'));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
    // Not half left: the next tap opens the whole list again.
    await user.click(box);
    expect(optionNames()).toHaveLength(4);
  });

  it('closes when the focus goes to another control', async () => {
    const { box } = await searching();
    done(box);
    act(() => screen.getByText('Save').focus());
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
  });

  /** A form as the user sees it: what Save sends, and what its box shows. */
  async function saving(typed: string, items = conditions, disabledKeys: string[] = []) {
    const onSave = vi.fn();
    function Form() {
      const [key, setKey] = useState<string | null>('good');
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(key);
          }}
        >
          <Combobox
            label="Condition"
            items={items}
            disabledKeys={disabledKeys}
            selectedKey={key}
            onSelectionChange={(k) => setKey(k ? String(k) : null)}
          />
          <button type="submit">Save</button>
        </form>
      );
    }
    const { user } = await renderUI(<Form />);
    const box = screen.getByRole('combobox');
    await user.click(box);
    await user.keyboard(typed);
    return { user, box, onSave };
  }
  const save = () => screen.getByText('Save');

  it.each(['Fair', ' fair '])(
    'saves the choice whose name was typed: "%s" (#867)',
    async (typed) => {
      const { user, box, onSave } = await saving(typed);
      done(box);
      expect(box).toHaveValue(typed);
      await user.click(save());
      expect(onSave).toHaveBeenCalledExactlyOnceWith('fair');
      expect(box).toHaveValue('Fair');
      expect(screen.queryByRole('listbox')).toBeNull();
    },
  );

  it('saves it with the keyboard still up', async () => {
    const { user, box, onSave } = await saving('Fair');
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith('fair');
    expect(box).toHaveValue('Fair');
  });

  it.each(['up', 'away'])(
    'chooses it when the focus goes to another control, the keyboard %s',
    async (keyboard) => {
      const { box } = await saving('Fair');
      if (keyboard === 'away') done(box);
      act(() => save().focus());
      expect(box).toHaveValue('Fair');
      expect(screen.queryByRole('listbox')).toBeNull();
    },
  );

  it('shows the old choice again before it saves that one, when the text names none', async () => {
    const { user, box, onSave } = await saving('Fai');
    done(box);
    await user.pointer({ keys: '[TouchA>]', target: save() });
    expect(box).toHaveValue('Good');
    expect(onSave).not.toHaveBeenCalled();
    await user.pointer({ keys: '[/TouchA]', target: save() });
    await user.click(save());
    expect(onSave).toHaveBeenLastCalledWith('good');
  });

  it('chooses neither of two with the name that was typed', async () => {
    const { user, box, onSave } = await saving('Fair', [
      ...conditions,
      { id: 'fair2', label: 'Fair' },
    ]);
    done(box);
    // The first tap only shows the old choice again.
    await user.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(box).toHaveValue('Good');
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith('good');
  });

  it('keeps the old choice when the one that was typed is disabled', async () => {
    const { user, box, onSave } = await saving('Fair', conditions, ['fair']);
    done(box);
    // The first tap only shows the old choice again.
    await user.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(box).toHaveValue('Good');
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith('good');
  });

  it('chooses nothing on Escape', async () => {
    const { user, box, onSave } = await saving('Fair');
    done(box);
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('Good');
    await user.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith('good');
  });

  it('adds it to several choices, and takes none off', async () => {
    const chosen = vi.fn();
    const { user, box } = await searching(
      <Combobox
        label="Conditions"
        items={conditions}
        selectionMode="multiple"
        defaultValue={['good']}
        onChange={chosen}
      />,
    );
    await user.clear(box);
    await user.keyboard('Fair');
    done(box);
    await user.click(screen.getByText('Beside it'));
    expect(chosen).toHaveBeenLastCalledWith(['good', 'fair']);
    chosen.mockClear();
    await user.click(box);
    await user.keyboard('Good');
    done(box);
    await user.click(screen.getByText('Beside it'));
    expect(chosen).not.toHaveBeenCalledWith(['fair']);
  });

  it('goes on searching when the box is tapped again', async () => {
    const { user, box } = await searching();
    done(box);
    await user.click(box);
    await user.keyboard('{End}o');
    expect(box).toHaveValue('oo');
    expect(optionNames()).toEqual(['Good', 'Poor']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes on a tap beside it with the keyboard still up', async () => {
    const { user, box } = await searching();
    await user.click(screen.getByText('Beside it'));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Good');
  });

  it("tells the box's owner it was left once, when the list closes", async () => {
    const onBlur = vi.fn();
    const { user, box } = await searching(
      <Combobox label="Condition" items={conditions} onBlur={onBlur} />,
    );
    done(box);
    expect(onBlur).not.toHaveBeenCalled();
    await user.click(screen.getByText('Beside it'));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('closes a free-text box, whose text is an answer already', async () => {
    const { box } = await searching(
      <Combobox label="Station" items={conditions} allowsCustomValue />,
    );
    done(box);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('o');
  });

  it('closes with a mouse, where nothing covers the list', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { box } = await searching();
    done(box);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  describe('what is typed when the box is left (#867)', () => {
    const onSave = vi.fn();
    const form = async (typed: string, ui: ReactElement = <Condition />) => {
      onSave.mockReset();
      const { user } = await renderUI(
        <>
          {ui}
          <Button onPress={() => onSave(screen.getByRole<HTMLInputElement>('combobox').value)}>
            Save
          </Button>
          <input aria-label="Notes" />
        </>,
      );
      const box = screen.getByRole('combobox');
      await user.click(box);
      if (typed) await user.keyboard(typed);
      return { user, box, save: () => user.click(screen.getByText('Save')) };
    };

    it("is chosen when it is a choice's whole name, and Save takes it", async () => {
      const { box, save } = await form('poor');
      done(box);
      expect(box).toHaveValue('poor');
      await save();
      expect(onSave).toHaveBeenCalledExactlyOnceWith('Poor');
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('gives way to the old choice otherwise, and Save waits for another tap', async () => {
      const { box, save } = await form('oo');
      done(box);
      await save();
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(box).toHaveValue('Good');
      await save();
      expect(onSave).toHaveBeenCalledExactlyOnceWith('Good');
    });

    it('does the same with the keyboard still up', async () => {
      const { box, save } = await form('oo');
      await save();
      expect(onSave).not.toHaveBeenCalled();
      expect(box).toHaveValue('Good');
    });

    it('is chosen when the keyboard goes on to the next field', async () => {
      const { box } = await form('poor');
      act(() => screen.getByLabelText('Notes').focus());
      expect(box).toHaveValue('Poor');
    });

    it('is let go by Escape', async () => {
      const { user, box } = await form('poor');
      done(box);
      await user.keyboard('{Escape}');
      expect(box).toHaveValue('Good');
    });

    it('presses Save at once when nothing was typed', async () => {
      const { box, save } = await form('');
      done(box);
      await save();
      expect(onSave).toHaveBeenCalledExactlyOnceWith('Good');
    });

    it('is None typed in full, as Enter takes it, and no other row Kept adds', async () => {
      const onSelectionChange = vi.fn();
      const box = (items: ComboboxOption[]) => (
        <Combobox label="Condition" items={items} onSelectionChange={onSelectionChange} />
      );
      const none = await form(
        'none',
        box([...conditions, { id: 'none', label: 'None', synthetic: true }]),
      );
      await none.save();
      expect(onSelectionChange).toHaveBeenCalledExactlyOnceWith('none');
      cleanup();
      onSelectionChange.mockReset();
      const added = await form(
        'worn',
        box([...conditions, { id: 'add', label: 'Add “worn”', synthetic: true }]),
      );
      await added.save();
      expect(onSelectionChange).not.toHaveBeenCalled();
      expect(onSave).not.toHaveBeenCalled();
    });

    it("is chosen with the space a phone's keyboard adds, on leaving, by Tab and by Enter", async () => {
      const tapped = await form('poor ');
      expect(screen.getByText('No matches')).toBeInTheDocument();
      await tapped.save();
      expect(onSave).toHaveBeenCalledExactlyOnceWith('Poor');
      for (const key of ['{Tab}', '{Enter}']) {
        cleanup();
        const { user, box } = await form('poor ');
        await user.keyboard(key);
        expect(box).toHaveValue('Poor');
      }
    });

    it('is neither of two choices with that name: the person says which', async () => {
      const onSelectionChange = vi.fn();
      const shelves = (
        <Combobox
          label="Place"
          items={[
            { id: 'kitchen', label: 'Shelf 1', description: 'Kitchen' },
            { id: 'garage', label: 'Shelf 1', description: 'Garage' },
          ]}
          onSelectionChange={onSelectionChange}
        />
      );
      const { save } = await form('shelf 1', shelves);
      await save();
      expect(onSave).not.toHaveBeenCalled();
      cleanup();
      const { user } = await form('Shelf 1', shelves);
      await user.tab();
      cleanup();
      const next = await form('Shelf 1', shelves);
      act(() => screen.getByLabelText('Notes').focus());
      expect(next.box).toHaveValue('');
      expect(onSelectionChange.mock.calls.filter(([key]) => key != null)).toEqual([]);
    });

    it('is left alone in a box where a choice acts at once', async () => {
      const onSelectionChange = vi.fn();
      const person = (
        <Combobox
          label="Person"
          items={conditions}
          choosesOnLeave={false}
          onSelectionChange={onSelectionChange}
        />
      );
      const { save } = await form('poor', person);
      await save();
      expect(onSave).toHaveBeenCalledOnce();
      cleanup();
      const { user } = await form('poor', person);
      await user.tab();
      expect(onSelectionChange.mock.calls.filter(([key]) => key != null)).toEqual([]);
      cleanup();
      const again = await form('poor', person);
      await again.user.keyboard('{Enter}');
      expect(onSelectionChange).toHaveBeenLastCalledWith('poor');
    });

    it('is added to the choices of a box that takes several', async () => {
      const onChange = vi.fn();
      const { box, save } = await form(
        'poor',
        <Combobox
          label="Colours"
          items={conditions}
          selectionMode="multiple"
          onChange={onChange}
        />,
      );
      done(box);
      await save();
      expect(onChange).toHaveBeenCalledExactlyOnceWith(['poor']);
      expect(onSave).toHaveBeenCalledOnce();
    });

    it('is chosen by Tab and by a click beside the box with a mouse too', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      const { user, box, save } = await form('poor');
      await user.tab();
      expect(box).toHaveValue('Poor');
      await user.click(box);
      await user.keyboard('good');
      await save();
      expect(onSave).toHaveBeenCalledExactlyOnceWith('Good');
    });
  });
});

/** jsdom lays nothing out: rows of 40 px in a list that ends up 100 px high, at the given scroll. */
describe('a pick list opens at the chosen row (#868)', () => {
  const observers = new Set<(entries: unknown[]) => void>();
  beforeEach(() => {
    observers.clear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private run: (entries: unknown[]) => void) {}
        observe(target: Element) {
          if (target.matches('[data-slot="combobox-popover"]')) observers.add(this.run);
        }
        unobserve() {}
        disconnect() {
          observers.delete(this.run);
        }
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const rows = this.closest('[data-slot="combobox-popover"]');
      const nth = [...(rows?.querySelectorAll('[role="option"]') ?? [])].indexOf(this);
      const top = nth < 0 ? 0 : nth * 40 - (rows?.scrollTop ?? 0);
      return new DOMRect(0, top, 200, nth < 0 ? 100 : 40);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const measured = () =>
    act(() => {
      for (const run of [...observers]) run([]);
    });
  const listed = async (start: string) => {
    const { user } = await renderUI(<Condition start={start} />);
    await user.click(screen.getByRole('combobox'));
    const rows = screen
      .getByRole('listbox')
      .closest<HTMLElement>('[data-slot="combobox-popover"]') as HTMLElement;
    // React Aria measured the list at its full height, which scrolled it back.
    rows.scrollTop = 0;
    return { user, rows };
  };

  it('brings a chosen row near its end back into view after the list was measured', async () => {
    const { rows } = await listed('poor');
    measured();
    expect(rows.scrollTop).toBe(64);
    rows.scrollTop = 0;
    measured();
    expect(rows.scrollTop).toBe(64);
  });

  it('leaves the list alone when the chosen row is in view', async () => {
    const { rows } = await listed('good');
    measured();
    expect(rows.scrollTop).toBe(0);
  });

  it('leaves it to the person from the first key, finger or wheel on', async () => {
    const { rows } = await listed('poor');
    fireEvent.wheel(rows);
    measured();
    expect(rows.scrollTop).toBe(0);
  });
});
