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
 * Leaving the box there chooses what was typed if it names one choice; anything else goes back to
 * the choice (#867).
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

/** Whether `target` is something else than the box, its buttons and its list. */
const isBeside = (target: EventTarget | null, box: Element | null) =>
  target instanceof Element &&
  !box?.parentElement?.contains(target) &&
  !target.closest('[data-slot="combobox-popover"]');

/** The same comparison as React Aria's filter: case and accents ignored. */
function useNameCollator() {
  const { locale } = useLocale();
  return useMemo(
    () => new Intl.Collator(locale, { usage: 'search', sensitivity: 'base' }),
    [locale],
  );
}

/** The rows named exactly `typed`; without one, those that differ only in case or accents. */
function rowsNamed<T extends { textValue: string }>(
  rows: T[],
  typed: string,
  collator: Intl.Collator,
) {
  const exact = rows.filter((n) => n.textValue === typed);
  return exact.length ? exact : rows.filter((n) => collator.compare(n.textValue, typed) === 0);
}

const isTouch = () => !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * Around the text box: keeps the list open when a phone's keyboard is put away (#835). iOS's ✓
 * (Done), or the button Chrome has for it there, takes the focus from the box and gives it to
 * nothing (in a sheet, React Aria then puts it on the sheet), and React Aria closes the list and
 * drops what was typed on any loss of focus. That one blur is kept from React Aria until the box is really left: a tap outside the box and its list, the
 * focus going to another control, Escape, or the list closing (a choice). Only for a box that holds
 * a choice; free text is an answer already.
 *
 * Left by a tap or for another control, the box takes what was typed if that names one choice
 * (#867): React Aria only puts the old choice back, and a Save tapped then would save that one.
 */
function KeptOpen({
  showsChoice,
  touches,
  children,
}: {
  showsChoice: boolean;
  touches: RefObject<Touches>;
  children: ReactNode;
}) {
  const state = useContext(ComboBoxStateContext);
  const isOpen = !!state?.isOpen;
  const collator = useNameCollator();
  // React Aria's own props for the input.
  const context = useContext(InputContext);
  const own = (context ?? {}) as InputProps;
  /** The blur React Aria hasn't been told of. */
  const kept = useRef<FocusEvent<HTMLInputElement> | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const leave = useRef(() => {});
  const chooseTyped = useRef(() => {});
  useEffect(() => {
    leave.current = () => {
      const blur = kept.current;
      kept.current = null;
      if (blur) own.onBlur?.(blur);
    };
    chooseTyped.current = () => {
      if (!showsChoice || !state?.isOpen || !isTouch()) return;
      const typed = state.inputValue.trim();
      const { selectionManager } = state;
      // Every row: a space the keyboard put after the name leaves none in the filtered list.
      const rows = [...selectionManager.collection].filter((n) => n.type === 'item');
      const [named, ...others] = typed ? rowsNamed(rows, typed, collator) : [];
      // Two of one name: only a tap says which. And one chosen already is never taken off.
      if (!named || others.length || selectionManager.isSelected(named.key)) return;
      if (selectionManager.canSelectItem(named.key)) selectionManager.select(named.key);
    };
  });
  useEffect(() => {
    if (!isOpen) {
      leave.current();
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      touches.current.outside = isBeside(e.target, input.current);
      if (!touches.current.outside) return;
      // A blur held back goes first: with it React Aria says the old choice again.
      leave.current();
      chooseTyped.current();
    };
    const onFocusIn = (e: Event) => {
      if (!kept.current || !isBeside(e.target, input.current)) return;
      if (isAround(e.target, input.current)) return;
      leave.current();
      chooseTyped.current();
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
      own.onBlur?.(e);
      if (isBeside(e.relatedTarget, e.currentTarget)) chooseTyped.current();
    }
  };
  return (
    <InputContext.Provider value={{ ...context, onFocus, onBlur }}>
      {children}
    </InputContext.Provider>
  );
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
  synthetic,
  ...props
}: InputProps & { showsChoice: boolean; synthetic: ReadonlySet<Key> }) {
  const state = useContext(ComboBoxStateContext);
  const collator = useNameCollator();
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
        if (e.key !== 'Enter' || !state?.isOpen || state.selectionManager.focusedKey != null)
          return;
        // An input method's Enter accepts its letters; React Aria leaves that one alone too.
        if (e.nativeEvent.isComposing) return;
        const typed = state.inputValue.trim();
        if (typed === '' || (!several && typed === state.selectedItem?.textValue)) return;
        // The row named exactly what was typed, else the first real one. Never a made-up row
        // (Add “…”, New type) for a partial or mistyped name: Enter would make one by accident.
        const rows = [...state.collection].filter((n) => n.type === 'item');
        const [exact] = rowsNamed(rows, typed, collator);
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
  const touches = useRef<Touches>({ outside: false, scrolledAt: Number.NEGATIVE_INFINITY });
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
        <KeptOpen showsChoice={showsChoice} touches={touches}>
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
