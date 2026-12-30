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
 *
 * On a phone, putting the keyboard away leaves the list open (#835): see KeptOpen and ListPopover.
 *
 * A choice's whole name typed is that choice, however the box is left; Escape alone goes back to the
 * old one (#867). Two choices of that name are neither: see useNamed.
 */
import { useLingui } from '@lingui/react/macro';
import {
  type FocusEvent,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Button as ButtonPrimitive,
  ComboBox as ComboBoxPrimitive,
  type ComboBoxProps as ComboBoxPrimitiveProps,
  ComboBoxStateContext,
  ComboBoxValue,
  composeRenderProps,
  Group,
  Input,
  InputContext,
  type InputProps,
  type Key,
  ListBox,
  ListBoxItem,
  type ListBoxItemProps,
  OverlayTriggerStateContext,
  Popover,
  PopoverContext,
  type PopoverProps,
  useLocale,
  useSlottedContext,
} from 'react-aria-components';
import { CheckIcon, ChevronDownIcon, XIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { visibleBox } from '@/lib/visual-viewport';
import { Description, type FieldChrome, FieldError, inputClass, Label } from './field';

export type ComboboxOption = {
  id: Key;
  label: string;
  /** A second line, e.g. "Cairo, 12 things". Wraps; never cut off. */
  description?: string;
  /**
   * A row Kept adds rather than a real choice: Add “…”, New type, No type, None. It is never taken
   * for what was typed unless the text is its exact label, so nothing is made by accident.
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
    /**
     * Off where a choice acts at once: it opens a sheet, goes to another page, or changes the app's
     * language. Leaving the box then never chooses what was typed; only a tap on a row or Enter does.
     */
    choosesOnLeave?: boolean;
    inputProps?: { lang?: string; className?: string | undefined };
    /** What a `selectionMode="multiple"` box has chosen, shown below it; describes the box. */
    renderValue?: (selected: T[]) => ReactNode;
    /** A clear (×) in the box (#575): empty the choice here; the box empties and opens. */
    onClear?: () => void;
    /** The clear's accessible name ("Clear the place"); required with `onClear`. */
    clearLabel?: string;
  };

/** A close this soon after a scroll was caused by it, not by a choice or Escape. */
const CLOSED_BY_SCROLL_MS = 100;

/** This long without a scroll, and the box is where it stays. */
const AT_REST_MS = 100;

/** What a box and its list both need to know, on a phone. */
type Touches = {
  /** The last tap was beside the box and its list. */
  outside: boolean;
  /** When something around the box last scrolled. */
  scrolledAt: number;
};

/** Whether `target` is what the box sits in, a sheet say, and so no other control. */
const isAround = (target: EventTarget | null, box: Element | null) =>
  target instanceof Node && target.contains(box);

const isTouch = () => !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * The rows whose name is `typed`: the same letters, else the same but for case and accents, as React
 * Aria's own filter compares them. Looked for in the whole list: a space that a phone's keyboard puts
 * after a word filters every row out.
 */
function useNamed() {
  const state = useContext(ComboBoxStateContext);
  const { locale } = useLocale();
  const collator = useMemo(
    () => new Intl.Collator(locale, { usage: 'search', sensitivity: 'base' }),
    [locale],
  );
  return (typed: string) => {
    const rows = [...(state?.selectionManager.collection ?? [])].filter((n) => n.type === 'item');
    const same = rows.filter((n) => n.textValue === typed);
    return same.length > 0 ? same : rows.filter((n) => collator.compare(n.textValue, typed) === 0);
  };
}

/** Keeps a tap from the button under it: from its press, and from the click that ends the tap. */
function swallowTap(e: PointerEvent) {
  e.stopPropagation();
  const stop = (click: Event) => {
    click.preventDefault();
    click.stopPropagation();
    over();
  };
  const over = () => {
    document.removeEventListener('click', stop, true);
    document.removeEventListener('pointercancel', over, true);
    document.removeEventListener('pointerdown', over, true);
  };
  document.addEventListener('click', stop, true);
  document.addEventListener('pointercancel', over, true);
  // After this one has gone by: the next tap is its own.
  setTimeout(() => document.addEventListener('pointerdown', over, true), 0);
}

/**
 * Around the text box: keeps the list open when a phone's keyboard is put away (#835). iOS's ✓
 * (Done), or the button Chrome has for it there, takes the focus from the box and gives it to
 * nothing (in a sheet, React Aria then puts it on the sheet), and React Aria closes the list and
 * drops what was typed on any loss of focus. That one blur is kept from React Aria until the box is
 * really left: a tap outside the box and its list, the focus going to another control, Escape, or
 * the list closing (a choice). Only for a box that holds a choice; free text is an answer already.
 *
 * What is typed when the box is left (#867), with `chooses`: a choice's whole name is that choice.
 * Anything else, a name that two choices have included, gives way to the old choice, and on a phone
 * the tap that does it presses no button: Save would take the old choice before anyone saw it back.
 */
function KeptOpen({
  isDisabled,
  showsChoice,
  chooses,
  touches,
  children,
}: {
  isDisabled: boolean;
  showsChoice: boolean;
  chooses: boolean;
  touches: RefObject<Touches>;
  children: ReactNode;
}) {
  const state = useContext(ComboBoxStateContext);
  const named = useNamed();
  const isOpen = !!state?.isOpen;
  // React Aria's own props for the input.
  const context = useContext(InputContext);
  const own = (context ?? {}) as InputProps;
  /** The blur React Aria hasn't been told of. */
  const kept = useRef<FocusEvent<HTMLInputElement> | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const leave = useRef(() => {});
  /** Chooses what is typed when it names one choice. False when it doesn't, and will be dropped. */
  const choose = useRef<() => boolean>(() => true);
  useEffect(() => {
    leave.current = () => {
      const blur = kept.current;
      kept.current = null;
      if (!blur) return;
      // A box that is turned off has no blur handler: its state is told, as the handler would.
      if (own.onBlur) own.onBlur(blur);
      else state?.setFocused(false);
    };
    choose.current = () => {
      if (!state?.isOpen || !chooses) return true;
      const { selectionManager } = state;
      const typed = state.inputValue.trim();
      const several = selectionManager.selectionMode === 'multiple';
      if (typed === '' || (!several && typed === state.selectedItem?.textValue)) return true;
      const [row, another] = named(typed);
      if (!row || another || !selectionManager.canSelectItem(row.key)) return false;
      if (selectionManager.isSelected(row.key)) return true;
      if (several) selectionManager.toggleSelection(row.key);
      else selectionManager.replaceSelection(row.key);
      return true;
    };
  });
  useEffect(() => {
    if (!isOpen) {
      leave.current();
      return;
    }
    const isOutside = (target: EventTarget | null) =>
      target instanceof Element &&
      !input.current?.parentElement?.contains(target) &&
      !target.closest('[data-slot="combobox-popover"]');
    const onPointerDown = (e: PointerEvent) => {
      touches.current.outside = isOutside(e.target);
      if (!touches.current.outside) return;
      const dropped = !choose.current();
      leave.current();
      if (dropped && isTouch() && (e.target as Element).closest('button, a, [role="button"]'))
        swallowTap(e);
    };
    const onFocusIn = (e: Event) => {
      // Without a blur kept back, onBlur has done both already.
      if (!kept.current || !isOutside(e.target) || isAround(e.target, input.current)) return;
      choose.current();
      leave.current();
    };
    // The focus is on the sheet or on nothing, so neither the box nor the list hears Escape, and the
    // sheet leaves it to the list on top. It closes the list here, and goes no further.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !kept.current || e.target === input.current) return;
      e.preventDefault();
      e.stopPropagation();
      leave.current();
    };
    const onScroll = () => {
      touches.current.scrolledAt = performance.now();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      touches.current.outside = false;
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [isOpen, touches]);
  // Turned off while its owner works on the choice (a shop being added): the list goes, as it does
  // for a box that has the focus, and the grey box says so.
  useEffect(() => {
    if (isDisabled) leave.current();
  }, [isDisabled]);
  const onFocus = (e: FocusEvent<HTMLInputElement>) => {
    input.current = e.currentTarget;
    kept.current = null;
    touches.current.outside = false;
    own.onFocus?.(e);
  };
  const onBlur = (e: FocusEvent<HTMLInputElement>) => {
    // React empties `currentTarget` once the event is over, and React Aria looks at it.
    const toNoControl = !e.relatedTarget || isAround(e.relatedTarget, e.currentTarget);
    if (showsChoice && isOpen && toNoControl && !touches.current.outside && isTouch())
      kept.current = Object.create(e, { currentTarget: { value: e.currentTarget } });
    else {
      // The keyboard's own way to the next field: no tap and no Tab key say so.
      if (!toNoControl) choose.current();
      own.onBlur?.(e);
    }
  };
  return (
    <InputContext.Provider value={{ ...context, onFocus, onBlur }}>
      {children}
    </InputContext.Provider>
  );
}

/** The list's own padding, kept beside a row that is scrolled to. */
const ROW_EDGE = 4;

/** Scrolls the list, and nothing around it, to its marked row: the first one chosen. */
function showChosen(rows: HTMLElement) {
  const row =
    rows.querySelector('[role="option"][data-focused]') ??
    rows.querySelector('[role="option"][aria-selected="true"]');
  if (!row) return;
  const box = rows.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  if (at.top < box.top) rows.scrollTop += at.top - box.top - ROW_EDGE;
  else if (at.bottom > box.bottom) rows.scrollTop += at.bottom - box.bottom + ROW_EDGE;
}

/**
 * The list's popover. React Aria closes this kind on any scroll around it, and puts the choice back
 * in the box as if it were left. A phone's browser scrolls by itself, to bring the box clear of the
 * keyboard and back again when it goes; only a finger beside the list scrolls the page away from
 * it. The browser's own scrolls close nothing: the list follows its box.
 *
 * React Aria places the list as the keyboard comes up, and only then scrolls the box into view in
 * its sheet, smoothly; it doesn't hear of a scroll inside the page. Nor does it follow the sheet
 * when a finger moves the visible box over the page with the keyboard up. So the list is placed
 * once more when the box has come to rest.
 *
 * It opens at the chosen row (#868). React Aria scrolls to that row while the list is still at its
 * full height, and then gives it the height there is room for, or measures it once more, which
 * scrolls it back. So the row is brought back into view each time the list's size changes, until a
 * key, a finger or the wheel takes over.
 */
function ListPopover({ touches, ...props }: PopoverProps & { touches: RefObject<Touches> }) {
  const state = useContext(OverlayTriggerStateContext);
  const box = useSlottedContext(PopoverContext)?.triggerRef;
  const isOpen = !!state?.isOpen;
  // React Aria places the list when this turns true again.
  const [isPlaced, setPlaced] = useState(true);
  // It makes the list taller for a moment to measure it, which scrolls one at its last rows back.
  const list = useRef<HTMLElement>(null);
  const rowsAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!isPlaced) {
      rowsAt.current = list.current?.scrollTop ?? null;
      setPlaced(true);
    } else if (rowsAt.current !== null) {
      if (list.current) list.current.scrollTop = rowsAt.current;
      rowsAt.current = null;
    }
  }, [isPlaced]);
  useEffect(() => {
    const rows = list.current;
    if (!isOpen || !rows || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => showChosen(rows));
    // After React Aria's own, which places the list: it was made first, and hears of a size first.
    observer.observe(rows);
    const stop = () => observer.disconnect();
    const byHand = ['keydown', 'pointerdown', 'touchmove', 'wheel'] as const;
    for (const type of byHand)
      document.addEventListener(type, stop, { capture: true, passive: true });
    return () => {
      stop();
      for (const type of byHand) document.removeEventListener(type, stop, { capture: true });
    };
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen || !isTouch()) return;
    const vv = window.visualViewport;
    let atRest: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      clearTimeout(atRest);
      atRest = setTimeout(() => setPlaced(false), AT_REST_MS);
    };
    const onScroll = (e: Event) => {
      // Not the list's own rows.
      if (isAround(e.target, box?.current ?? null)) moved();
    };
    const onVisibleScroll = () => {
      // Not a look around a page zoomed with two fingers: the sheet stays where it is then.
      if (visibleBox()) moved();
    };
    document.addEventListener('scroll', onScroll, true);
    vv?.addEventListener('scroll', onVisibleScroll);
    return () => {
      clearTimeout(atRest);
      document.removeEventListener('scroll', onScroll, true);
      vv?.removeEventListener('scroll', onVisibleScroll);
    };
  }, [isOpen, box]);
  const close = () => {
    const { outside, scrolledAt } = touches.current;
    if (isTouch() && !outside && performance.now() - scrolledAt < CLOSED_BY_SCROLL_MS) return;
    state?.close();
  };
  return (
    <OverlayTriggerStateContext.Provider value={state && { ...state, close }}>
      <Popover {...props} ref={list} shouldUpdatePosition={isPlaced} />
    </OverlayTriggerStateContext.Provider>
  );
}

/**
 * The Combobox's text box. A click into it opens the whole list, as a picker does (#549). React
 * Aria opens it only from the arrow, from ArrowDown or on typing, and `menuTrigger="focus"` would
 * also open it on every Tab through a form. With `showsChoice`, see that prop.
 */
function BoxInput({
  showsChoice,
  chooses,
  synthetic,
  ...props
}: InputProps & { showsChoice: boolean; chooses: boolean; synthetic: ReadonlySet<Key> }) {
  const state = useContext(ComboBoxStateContext);
  const named = useNamed();
  // Focus selected the choice; a click right after it selects it again (see onClick).
  const freshFocus = useRef(false);
  return (
    <Input
      {...props}
      onFocus={(e) => {
        // React Aria also fires focus at the box each time the list's highlight moves or clears.
        if (state?.isFocused) return;
        if (showsChoice) e.currentTarget.select();
        freshFocus.current = showsChoice;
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
        if (!state?.isOpen || state.selectionManager.focusedKey != null) return;
        // Tab leaves the box: a whole name typed is that choice.
        if (e.key === 'Tab' && chooses && !several && state.inputValue.trim()) {
          const [row, another] = named(state.inputValue.trim());
          if (row && !another) state.selectionManager.setFocusedKey(row.key);
        }
        if (e.key !== 'Enter') return;
        // An input method's Enter accepts its letters; React Aria leaves that one alone too.
        if (e.nativeEvent.isComposing) return;
        const typed = state.inputValue.trim();
        if (typed === '' || (!several && typed === state.selectedItem?.textValue)) return;
        // The row named exactly what was typed, else the first real one. Never a made-up row
        // (Add “…”, New type) for a partial or mistyped name: Enter would make one by accident.
        const rows = [...state.collection].filter((n) => n.type === 'item');
        const [exact] = named(typed);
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
  choosesOnLeave = true,
  inputProps,
  renderValue,
  onClear,
  clearLabel,
  className,
  ...props
}: ComboboxProps<T, M>) {
  const { t } = useLingui();
  const touches = useRef<Touches>({ outside: false, scrolledAt: Number.NEGATIVE_INFINITY });
  const synthetic = new Set<Key>();
  for (const item of items) if (item.synthetic) synthetic.add(item.id);
  // A box whose text its owner keeps is left as its owner says.
  const chooses = showsChoice && choosesOnLeave && props.inputValue === undefined;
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
        <KeptOpen
          isDisabled={!!props.isDisabled}
          showsChoice={showsChoice}
          chooses={chooses}
          touches={touches}
        >
          <BoxInput
            {...inputProps}
            showsChoice={showsChoice}
            chooses={chooses}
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
        </KeptOpen>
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
      <ListPopover
        touches={touches}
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
      </ListPopover>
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
