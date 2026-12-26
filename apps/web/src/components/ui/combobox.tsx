/**
 * Combobox: the only picker Kept uses. Never a native <select> or an OS picker (the maintainer's
 * no-native-controls rule): those can't be searched, styled, or translated consistently.
 *
 * A click anywhere in the box opens the whole list (#549); typing filters it. From the keyboard,
 * ArrowDown opens it, ArrowUp/ArrowDown move, Enter chooses and Escape closes; tabbing past the box
 * opens nothing. The popover aligns to the field's inline start, so it follows the reading direction.
 *
 *   <Combobox label="Currency" items={[{ id: 'EGP', label: 'Egyptian pound' }]}
 *             selectedKey={code} onSelectionChange={setCode} />
 *
 * With `onClear` (#575) a clear (×) shows while the box holds something: it calls `onClear` (the
 * owner empties its choice), empties the text, keeps the focus in the box and opens the whole list,
 * so the next keystrokes search for a new choice.
 *
 * With `selectionMode="multiple"` the list stays open while several are chosen, and choosing a row
 * again takes it off. Only a click, or Enter on a highlighted row, does that: Tab leaves the choices
 * as they are, and Enter after typing only ever adds (#820).
 */
import { useLingui } from '@lingui/react/macro';
import { type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';
import {
  Button as ButtonPrimitive,
  ComboBox as ComboBoxPrimitive,
  type ComboBoxProps as ComboBoxPrimitiveProps,
  ComboBoxStateContext,
  ComboBoxValue,
  composeRenderProps,
  Group,
  Input,
  type InputProps,
  type Key,
  ListBox,
  ListBoxItem,
  type ListBoxItemProps,
  Popover,
  useLocale,
} from 'react-aria-components';
import { CheckIcon, ChevronDownIcon, XIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Description, type FieldChrome, FieldError, inputClass, Label } from './field';

export type ComboboxOption = {
  id: Key;
  label: string;
  /** A second line, e.g. "Cairo, 12 things". Wraps; never cut off. */
  description?: string;
  /**
   * A row Kept adds rather than a real choice: Add “…”, New type, No type, None. Enter never takes
   * it for what was typed unless the text is its exact label, so nothing is made by accident.
   */
  synthetic?: boolean;
};

type SelectionMode = 'single' | 'multiple';

export type ComboboxProps<T extends ComboboxOption, M extends SelectionMode = 'single'> = Omit<
  ComboBoxPrimitiveProps<T, M>,
  'children' | 'items' | 'defaultItems'
> &
  FieldChrome & {
    items: Iterable<T>;
    placeholder?: string;
    /** Shown when nothing matches what was typed. */
    emptyText?: ReactNode;
    children?: (item: T) => ReactNode;
    /** Decorative, at the box's inline start: the current choice's flag. 21 px wide at most. */
    leading?: ReactNode;
    /**
     * The field holds a choice rather than a blank: focus selects the text, so the first keystroke
     * replaces it, and Enter chooses the first match for what was typed. On unless the box takes
     * free text (`allowsCustomValue`), where what is typed is kept as typed.
     */
    showsChoice?: boolean;
    inputProps?: { lang?: string; className?: string | undefined };
    /** What a `selectionMode="multiple"` box has chosen, shown below it; describes the box. */
    renderValue?: (selected: T[]) => ReactNode;
    /** A clear (×) in the box (#575): empty the choice here; the box empties and opens. */
    onClear?: () => void;
    /** The clear's accessible name ("Clear the place"); required with `onClear`. */
    clearLabel?: string;
  };

/** How long after a tap into the box a scroll counts as the keyboard coming up. */
const KEYBOARD_SETTLES_MS = 700;
/** A close this soon after a scroll was caused by it, not by a choice or Escape. */
const CLOSED_BY_SCROLL_MS = 100;

/**
 * The Combobox's text box. A click into it opens the whole list, as a picker does (#549). React
 * Aria opens it only from the arrow, from ArrowDown or on typing, and `menuTrigger="focus"` would
 * also open it on every Tab through a form. With `showsChoice`, see that prop.
 */
function BoxInput({
  showsChoice,
  synthetic,
  ...props
}: InputProps & { showsChoice: boolean; synthetic: ReadonlySet<Key> }) {
  const state = useContext(ComboBoxStateContext);
  const { locale } = useLocale();
  // The same comparison as React Aria's filter: case and accents ignored.
  const collator = useMemo(
    () => new Intl.Collator(locale, { usage: 'search', sensitivity: 'base' }),
    [locale],
  );
  // Focus selected the choice; a click right after it selects it again (see onClick).
  const freshFocus = useRef(false);
  const focused = useRef<{ input: HTMLInputElement; at: number } | null>(null);
  const scrolledAt = useRef(Number.NEGATIVE_INFINITY);
  const wasOpen = useRef(false);
  const isOpen = !!state?.isOpen;
  useEffect(() => {
    if (!isOpen) return;
    const note = () => {
      scrolledAt.current = performance.now();
    };
    window.addEventListener('scroll', note, true);
    return () => window.removeEventListener('scroll', note, true);
  }, [isOpen]);
  // A tap brings up the keyboard and the browser scrolls the box clear of it, and React Aria closes
  // this kind of popover on any scroll around it, so the list would vanish as it opens. Only that
  // close is undone: an open list hides the page from screen readers, so one that came back after
  // a choice or Escape would leave the page unreadable.
  useEffect(() => {
    const justClosed = wasOpen.current && !isOpen;
    wasOpen.current = isOpen;
    if (!justClosed || !focused.current) return;
    const { input, at } = focused.current;
    const now = performance.now();
    if (
      document.activeElement === input &&
      now - at < KEYBOARD_SETTLES_MS &&
      now - scrolledAt.current < CLOSED_BY_SCROLL_MS
    )
      state?.open(null, 'manual');
  });
  return (
    <Input
      {...props}
      onFocus={(e) => {
        // React Aria also fires focus at the box each time the list's highlight moves or clears.
        if (state?.isFocused) return;
        if (showsChoice) e.currentTarget.select();
        freshFocus.current = showsChoice;
        if (window.matchMedia?.('(pointer: coarse)').matches)
          focused.current = { input: e.currentTarget, at: performance.now() };
      }}
      onBlur={() => {
        freshFocus.current = false;
      }}
      onKeyDownCapture={(e) => {
        freshFocus.current = false;
        // Escape with nothing chosen: a box whose text its owner holds keeps it, and React Aria
        // takes the text for new typing and opens the list again.
        if (showsChoice && e.key === 'Escape' && state?.isOpen && state.selectedKey == null)
          state.setInputValue('');
        const several = state?.selectionManager.selectionMode === 'multiple';
        // React Aria's Tab chooses the highlighted row on the way out. Among several choices that
        // would take off the one just chosen, or add one the pointer only passed over.
        if (several && e.key === 'Tab' && state.isOpen) state.selectionManager.setFocusedKey(null);
        // Before React Aria reads Enter: with nothing highlighted it would only close the list and
        // put the old text back. The whole list, opened by a click, has nothing typed to match.
        if (!showsChoice) return;
        if (e.key !== 'Enter' || !state?.isOpen || state.selectionManager.focusedKey != null)
          return;
        // An input method's Enter accepts its letters; React Aria leaves that one alone too.
        if (e.nativeEvent.isComposing) return;
        const typed = state.inputValue.trim();
        if (typed === '' || (!several && typed === state.selectedItem?.textValue)) return;
        // The row named exactly what was typed, else the first real one. Never a made-up row
        // (Add “…”, New type) for a partial or mistyped name: Enter would make one by accident.
        const rows = [...state.collection].filter((n) => n.type === 'item');
        const exact =
          rows.find((n) => n.textValue === typed) ??
          rows.find((n) => collator.compare(n.textValue, typed) === 0);
        // Several choices: the first match not chosen yet, chosen here, since React Aria would leave
        // it highlighted and the next Enter would take it off again. Nothing to add: the text stays,
        // unless it names one that is chosen already.
        if (several) {
          e.preventDefault();
          e.stopPropagation();
          const { selectionManager } = state;
          const isFree = (n: (typeof rows)[number]) =>
            selectionManager.canSelectItem(n.key) && !selectionManager.isSelected(n.key);
          const add = exact ?? rows.find((n) => !synthetic.has(n.key) && isFree(n));
          if (!add) return;
          if (isFree(add)) selectionManager.toggleSelection(add.key);
          else if (!selectionManager.isSelected(add.key)) return;
          state.setInputValue('');
          return;
        }
        const pick = exact ?? rows.find((n) => !synthetic.has(n.key));
        if (pick) state.selectionManager.setFocusedKey(pick.key);
      }}
      onClick={(e) => {
        const fresh = freshFocus.current;
        freshFocus.current = false;
        if (!state || e.currentTarget.readOnly) return;
        // Again here: Safari's mouse-up undoes what focus selected. A box that opens on focus is
        // already open by now, and its first keystroke should still replace the choice.
        if (state.isOpen) {
          if (fresh) e.currentTarget.select();
          return;
        }
        if (showsChoice) e.currentTarget.select();
        state.open(null, 'manual');
      }}
    />
  );
}

/**
 * The clear (×), while the box holds text. A plain button, not React Aria's: inside the ComboBox a
 * React Aria Button would take the trigger's slot and open the list instead.
 */
function ClearButton({ label, onClear }: { label: string; onClear: () => void }) {
  const state = useContext(ComboBoxStateContext);
  if (!state || (state.inputValue === '' && state.selectedKey == null)) return null;
  return (
    <button
      type="button"
      aria-label={label}
      data-slot="combobox-clear"
      // Keep the focus where it is: the box takes it back below.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        const input = e.currentTarget.parentElement?.querySelector('input');
        onClear();
        state.setInputValue('');
        input?.focus();
        state.open(null, 'manual');
      }}
      className="absolute inset-y-0 end-11 grid w-9 cursor-pointer place-items-center text-ink-3 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info"
    >
      <XIcon className="size-4" />
    </button>
  );
}

export function Combobox<T extends ComboboxOption, M extends SelectionMode = 'single'>({
  label,
  description,
  errorMessage,
  items,
  placeholder,
  emptyText,
  children,
  leading,
  allowsCustomValue,
  showsChoice = !allowsCustomValue,
  inputProps,
  renderValue,
  onClear,
  clearLabel,
  className,
  ...props
}: ComboboxProps<T, M>) {
  const { t } = useLingui();
  const synthetic = new Set<Key>();
  for (const item of items) if (item.synthetic) synthetic.add(item.id);
  return (
    <ComboBoxPrimitive<T, M>
      data-slot="combobox"
      defaultItems={items}
      // Keep the popover open with a "No matches" line rather than silently closing.
      allowsEmptyCollection
      allowsCustomValue={allowsCustomValue}
      className={composeRenderProps(className, (cls) => cn('grid gap-1', cls))}
      {...props}
    >
      {label ? <Label>{label}</Label> : null}
      <Group className="group/box relative flex">
        {leading ? (
          <span className="pointer-events-none absolute inset-y-0 start-3 grid place-items-center">
            {leading}
          </span>
        ) : null}
        <BoxInput
          {...inputProps}
          showsChoice={showsChoice}
          synthetic={synthetic}
          className={cn(
            inputClass,
            // Room for the clear only while it shows: a hidden one would cut the placeholder short.
            'pe-11 group-has-[[data-slot=combobox-clear]]/box:pe-20',
            leading && 'ps-[41px]',
            inputProps?.className,
          )}
          placeholder={placeholder}
        />
        {onClear && !props.isDisabled ? (
          <ClearButton label={clearLabel ?? t`Clear`} onClear={onClear} />
        ) : null}
        <ButtonPrimitive
          data-slot="combobox-trigger"
          className="absolute inset-y-0 end-0 grid w-11 cursor-pointer place-items-center rounded-e-lg text-ink-2 outline-none data-hovered:text-ink"
        >
          <ChevronDownIcon />
        </ButtonPrimitive>
      </Group>
      {renderValue ? (
        <ComboBoxValue<T> className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 empty:hidden">
          {({ selectedItems }) => renderValue(selectedItems.filter((i): i is T => i != null))}
        </ComboBoxValue>
      ) : null}
      {description ? <Description>{description}</Description> : null}
      <FieldError>{errorMessage}</FieldError>
      <Popover
        data-slot="combobox-popover"
        offset={6}
        className="z-50 max-h-72 w-(--trigger-width) min-w-48 overflow-y-auto rounded-[10px] border border-line bg-surface text-ink shadow-[0_10px_30px_rgba(0,0,0,.14)] outline-none"
      >
        <ListBox<T>
          className="grid gap-px p-1 outline-none"
          renderEmptyState={() => (
            <div className="px-3 py-2.5 text-small text-ink-3">{emptyText ?? t`No matches`}</div>
          )}
        >
          {children ?? ((item: T) => <ComboboxItem item={item} />)}
        </ListBox>
      </Popover>
    </ComboBoxPrimitive>
  );
}

export function ComboboxItem<T extends ComboboxOption>({
  item,
  content,
  className,
  ...props
}: Omit<ListBoxItemProps<T>, 'id' | 'value' | 'textValue' | 'children'> & {
  item: T;
  /** Drawn in place of the label, e.g. a flag beside a name. The label stays its text value. */
  content?: ReactNode;
}) {
  return (
    <ListBoxItem
      id={item.id}
      value={item}
      textValue={item.label}
      data-slot="combobox-item"
      className={composeRenderProps(className, (cls) =>
        cn(
          'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-[15px] leading-snug outline-none data-focused:bg-sunken data-disabled:cursor-not-allowed data-disabled:opacity-50',
          cls,
        ),
      )}
      {...props}
    >
      {({ isSelected }) => (
        <>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="[overflow-wrap:anywhere]">{content ?? item.label}</span>
            {item.description ? (
              <span className="text-small text-ink-3 [overflow-wrap:anywhere]">
                {item.description}
              </span>
            ) : null}
          </span>
          <span className="grid size-5 shrink-0 place-items-center text-ok">
            {isSelected ? <CheckIcon /> : null}
          </span>
        </>
      )}
    </ListBoxItem>
  );
}
