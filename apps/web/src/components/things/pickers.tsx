/**
 * The pickers the thing sheets share. All are the app's Combobox (never a native select):
 * type (with its icon), brand, vendor, currency, and "where" (a place or a container, in this or
 * another location you can write to).
 *
 * Which account's registries a location uses: the server doesn't send a location's owner
 * account yet (a contract question for task 11/13). Until it does, `useLocationAccountId` takes
 * `ownerAccountId` when present, else your own account for a location you own, else the one
 * other account you can see.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type Ref, useContext, useEffect, useRef, useState } from 'react';
import {
  ComboBoxStateContext,
  composeRenderProps,
  type Key,
  ListBoxItem,
} from 'react-aria-components';
import { inventoryApi, useAccounts, useCurrencies, useTypes } from '@/api/inventory/queries';
import type { MoveTarget, ThingRow, TypeNode } from '@/api/inventory/types';
import { useAllLocations } from '@/api/queries';
import type { LocationDetail, LocationSummary } from '@/api/types';
import { CheckIcon, QrIcon } from '@/components/icons';
import { useErrorText } from '@/components/page';
import {
  MAX_CONTAINER_PAGES,
  useBoxSearch,
  usePlaceTree,
  useThingsQuery,
} from '@/components/places/api';
import { placeIcon, usePlaceName } from '@/components/places/labels';
import { boxOptions } from '@/components/places/move-picker';
import { treeEntries } from '@/components/places/tree';
import { type BrandOption, BrandOptionItem } from '@/components/registries/brand-mark';
import { TypeIcon } from '@/components/type-icon';
import { Button } from '@/components/ui/button';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { toast } from '@/components/ui/toast';
import { useLocationName } from '@/lib/labels';
import { useChosenAtOpen } from '@/lib/personal-name';
import { withoutCustomised } from '@/lib/type-list';
import { cn } from '@/lib/utils';
import { useTypeName } from './names';

export function useLocationAccountId(location: LocationSummary | LocationDetail | undefined) {
  const accounts = useAccounts();
  if (!location) return '';
  const explicit = (location as { ownerAccountId?: string }).ownerAccountId;
  if (explicit) return explicit;
  const list = accounts.data?.accounts ?? [];
  const own = list.find((a) => a.isOwn);
  if (location.role === 'owner' || location.kind === 'personal') return own?.id ?? '';
  const others = list.filter((a) => !a.isOwn);
  return others.length === 1 ? (others[0]?.id ?? '') : (own?.id ?? '');
}

type IconOption = ComboboxOption & { icon?: string | null };

function IconItem({ item }: { item: IconOption }) {
  return (
    <ListBoxItem
      id={item.id}
      textValue={item.label}
      className={composeRenderProps('', () =>
        cn(
          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[15px] leading-snug outline-none data-focused:bg-sunken',
        ),
      )}
    >
      {({ isSelected }) => (
        <>
          <TypeIcon icon={item.icon} className="size-[18px] text-ink-2" />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="[overflow-wrap:anywhere]">{item.label}</span>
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

type WhereOption = IconOption & {
  /** Its level in the location's tree. Without one, the row always shows its path. */
  depth?: number;
};

/** The deepest indent in the tree: a phone's list has room for a name beside no more. */
const MAX_INDENT = 5;

const withoutDepth = ({ depth: _, ...option }: WhereOption): WhereOption => option;

/** A place or a box, one of the list's `total`. */
function WhereItem({ item, total }: { item: WhereOption; total: number }) {
  return (
    <ListBoxItem
      id={item.id}
      textValue={item.label}
      className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[15px] leading-snug outline-none data-focused:bg-sunken"
    >
      {({ isSelected }) => (
        <>
          <WhereContent item={item} total={total} />
          <span className="grid size-5 shrink-0 place-items-center text-ok">
            {isSelected ? <CheckIcon /> : null}
          </span>
        </>
      )}
    </ListBoxItem>
  );
}

/**
 * While the whole list shows, it is the location's tree: each row indented under the one it is in,
 * its path left to screen readers. Once typing narrows the list the rows around it are gone, so
 * each match says its path instead.
 *
 * Its own component: React Aria renders an item's content, not the item, inside the box's state.
 */
function WhereContent({ item, total }: { item: WhereOption; total: number }) {
  const state = useContext(ComboBoxStateContext);
  const isTree = item.depth !== undefined && state?.collection.size === total;
  return (
    <span
      data-slot="where"
      className="flex min-w-0 flex-1 items-center gap-2.5"
      style={
        isTree
          ? { paddingInlineStart: `${Math.min(item.depth ?? 0, MAX_INDENT) * 1.25}rem` }
          : undefined
      }
    >
      <TypeIcon icon={item.icon} className="size-[18px] text-ink-2" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="[overflow-wrap:anywhere]">
          <bdi>{item.label}</bdi>
        </span>
        {item.description ? (
          <span className={isTree ? 'sr-only' : 'text-small text-ink-3 [overflow-wrap:anywhere]'}>
            {item.description}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** Types a thing can have: no field groups, nothing archived. */
export function useTypeOptions(accountId: string) {
  const types = useTypes(accountId);
  const typeName = useTypeName();
  // A customised built-in shows once: the account's copy (#357).
  const list = withoutCustomised(types.data?.types ?? []).filter(
    (t) => !t.isFieldGroup && !t.archivedAt,
  );
  const byId = new Map(list.map((t) => [t.id, t]));
  const options: IconOption[] = list
    .map((t) => {
      const parent = t.parentId ? byId.get(t.parentId) : undefined;
      return {
        id: t.id,
        label: typeName(t),
        icon: t.icon,
        ...(parent ? { description: typeName(parent) } : {}),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return { options, byId, isPending: types.isPending };
}

export function TypePicker({
  accountId,
  value,
  onChange,
  label,
  errorMessage,
  exclude,
}: {
  accountId: string;
  value: string | null;
  onChange: (id: string | null, type: TypeNode | undefined) => void;
  label: ReactNode;
  errorMessage?: string;
  exclude?: string;
}) {
  const { t } = useLingui();
  const { options, byId } = useTypeOptions(accountId);
  return (
    <Combobox<IconOption>
      label={label}
      items={options.filter((o) => o.id !== exclude)}
      selectedKey={value}
      onSelectionChange={(k: Key | null) =>
        onChange(k ? String(k) : null, k ? byId.get(String(k)) : undefined)
      }
      placeholder={t`Search types`}
      {...(errorMessage ? { errorMessage, isInvalid: true } : {})}
    >
      {(item) => <IconItem item={item} />}
    </Combobox>
  );
}

function useRegistry(kind: 'brands' | 'vendors', accountId: string) {
  return useQuery({
    queryKey: ['registry', kind, accountId, { limit: 200 }],
    queryFn: () => inventoryApi.registry(kind, accountId, { limit: 200 }),
    enabled: !!accountId,
  });
}

/**
 * What a brand or shop box holds that is no choice yet, for its form to wait on: a name typed but
 * neither picked nor added, or one being added.
 */
export type OpenName = 'typed' | 'adding' | null;

/** A save refused for an `OpenName` goes to the box that says why: it may be out of view. */
export const goToOpenName = (form: Element | null) =>
  form?.querySelector<HTMLElement>('[role="combobox"][aria-invalid="true"]')?.focus();

/** The "Add “…”" option's key: never an id. */
const ADD = '__add__';

const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;

/** The account's shop of that name, or a new one. Looked for first: the picker lists only 200. */
async function shopByName(accountId: string, name: string) {
  const { items } = await inventoryApi.registry('vendors', accountId, { q: name, limit: 200 });
  const item =
    items.find((v) => sameName(v.name, name)) ??
    (await inventoryApi.createRegistry('vendors', accountId, { name, kind: 'store' })).item;
  return { item };
}

/**
 * A brand or shop of the account. With `addIn` (a location you edit things in), one that isn't
 * there yet can be typed: "Add “…”" finds or makes it, as capture and the assistant do, and picks
 * it (a brand by POST /locations/:id/brands, #349).
 */
export function RegistryPicker({
  kind,
  accountId,
  value,
  onChange,
  label,
  addIn,
  onOpenName,
}: {
  kind: 'brands' | 'vendors';
  accountId: string;
  value: string | null;
  onChange: (id: string | null) => void;
  label: ReactNode;
  addIn?: string;
  /** Told when `OpenName` changes: a form saves nothing while it isn't null. */
  onOpenName?: (open: OpenName) => void;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const q = useRegistry(kind, accountId);
  // A brand's logo version rides along, for the mark beside its name (#556).
  const listed: BrandOption[] = (q.data?.items ?? []).map((x) => ({
    id: x.id,
    label: x.name,
    ...('logoVersion' in x && x.logoVersion ? { logoVersion: x.logoVersion } : {}),
  }));
  // The one added here stays an option when the list, read again, stops before it (200).
  const [added, setAdded] = useState<BrandOption | null>(null);
  const items =
    added && added.id === value && !listed.some((i) => i.id === added.id)
      ? [...listed, added]
      : listed;
  const chosen = items.find((i) => i.id === value)?.label ?? '';
  const [input, setInput] = useState(chosen);
  // The chosen name fills the box once it is known, and again when the value changes.
  useEffect(() => setInput(chosen), [chosen]);
  const typed = input.trim();
  // The box was left with a name that is no choice: it says so, and the name stays.
  const [left, setLeft] = useState(false);
  const leaving = useRef(false);
  const adding = useRef(false);
  const canAdd = !!addIn && typed !== '' && !items.some((i) => sameName(i.label, typed));
  const add = useMutation({
    mutationFn: (name: string): Promise<{ item: { id: string; name: string } }> =>
      kind === 'brands'
        ? inventoryApi.brandByName(addIn as string, name)
        : shopByName(accountId, name),
    onSuccess: ({ item }) => {
      qc.setQueryData(['registry', kind, accountId, { limit: 200 }], (old: typeof q.data) =>
        old && !old.items.some((x) => x.id === item.id)
          ? { ...old, items: [...old.items, item] }
          : old,
      );
      void qc.invalidateQueries({ queryKey: ['registry', kind] });
      setAdded({ id: item.id, label: item.name });
      setInput(item.name);
      onChange(item.id);
    },
    onError: (e) => {
      setLeft(true);
      toast({ title: errorText(e), tone: 'danger' });
    },
    onSettled: () => {
      adding.current = false;
    },
  });
  const openName: OpenName = add.isPending
    ? 'adding'
    : typed !== '' && typed !== chosen.trim()
      ? 'typed'
      : null;
  useEffect(() => {
    onOpenName?.(openName);
    // Gone from the form, it holds nothing up.
    return () => onOpenName?.(null);
  }, [onOpenName, openName]);
  return (
    <Combobox
      label={label}
      {...(left && openName === 'typed'
        ? {
            errorMessage: t`“${typed}” isn't saved yet. Choose it in the list, or clear the box.`,
            isInvalid: true,
          }
        : {})}
      items={canAdd ? [...items, { id: ADD, label: t`Add “${typed}”`, synthetic: true }] : items}
      selectedKey={value}
      inputValue={input}
      onInputChange={(text) => {
        setInput(text);
        setLeft(false);
        // Emptying the box takes the choice away: React Aria leaves that to us here. Not a choice
        // the box couldn't show (past the 200 listed): nobody saw it go.
        if (text === '' && value && chosen) onChange(null);
      }}
      onSelectionChange={(k) => {
        // Leaving the box, React Aria says the choice again; onBlur has seen to what was typed.
        // While a name is being added nothing else is chosen: after a phone's Done the list is still
        // open then, and a second tap on Add would send it again.
        if (leaving.current || adding.current) return;
        if (k === ADD) {
          adding.current = true;
          add.mutate(typed);
          return;
        }
        // The name goes in with the choice: a moment later, React Aria takes it for typing and
        // opens the list again, over the fields below.
        const picked = items.find((i) => i.id === k);
        if (picked) setInput(picked.label);
        onChange(k ? String(k) : null);
      }}
      onFocus={() => {
        leaving.current = false;
      }}
      onBlur={() => {
        leaving.current = true;
        // The box is also left when adding turns it off.
        if (adding.current || openName !== 'typed') return;
        // A whole name typed is that one chosen; any other is no choice, and must not look saved.
        const named = items.find((i) => sameName(i.label, typed));
        if (named) {
          setInput(named.label);
          onChange(String(named.id));
        } else setLeft(true);
      }}
      isDisabled={add.isPending}
      placeholder={kind === 'brands' ? t`Search brands` : t`Search shops`}
    >
      {(item) => <BrandOptionItem item={item} />}
    </Combobox>
  );
}

export function CurrencyPicker({
  value,
  onChange,
  label,
}: {
  value: string | null;
  onChange: (code: string | null) => void;
  label: ReactNode;
}) {
  const q = useCurrencies();
  const items = (q.data?.currencies ?? [])
    .filter((c) => c.enabled)
    .map((c) => ({ id: c.code, label: c.code, description: c.name }));
  return (
    <Combobox
      label={label}
      items={items}
      selectedKey={value}
      onSelectionChange={(k) => onChange(k ? String(k) : null)}
    />
  );
}

export type WhereValue = { locationId: string; target: MoveTarget };

const keyOf = (t: MoveTarget) => ('placeId' in t ? `p:${t.placeId}` : `c:${t.containerId}`);
const isBoxKey = (k: Key) => String(k).startsWith('c:');
const targetOf = (k: string): MoveTarget =>
  isBoxKey(k) ? { containerId: k.slice(2) } : { placeId: k.slice(2) };

/**
 * Where a thing goes: a location you can write to, then a room, spot or container in it, listed
 * as the location's tree with each box under its place, and by path once you search.
 * `exclude` leaves a thing (and so a move into itself) out of the containers. With `clearable`
 * (the move sheet, #575) each box has a clear (×) that empties it and opens its list; emptying
 * the location empties the place too. `onScan` puts a "Scan a label" button beside the place.
 */
export function WherePicker({
  value,
  onChange,
  allowOtherLocations = true,
  exclude,
  label,
  clearable = false,
  onScan,
  scanRef,
}: {
  value: WhereValue;
  onChange: (v: WhereValue) => void;
  allowOtherLocations?: boolean;
  exclude?: string;
  label?: ReactNode;
  clearable?: boolean;
  onScan?: () => void;
  /** The Scan a label button, so the sheet can put the focus back on it after a scan. */
  scanRef?: Ref<HTMLButtonElement>;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const nameOf = usePlaceName();
  const locationName = useLocationName();
  const locations = useAllLocations();
  const [typed, setTyped] = useState('');
  /** The option chosen here: a box the server found leaves the list with the words that found it. */
  const [picked, setPicked] = useState<WhereOption | null>(null);
  const atOpen = useChosenAtOpen([value.locationId]);
  // A hidden Personal (#392) only for a thing already in it, even once another is chosen (#459).
  const writable = (locations.data ?? []).filter(
    (l) => l.role !== 'viewer' && (!l.hidden || l.id === value.locationId || atOpen.includes(l.id)),
  );
  // Nothing is asked for while the location is cleared (#575).
  const places = usePlaceTree(value.locationId);
  // The location's containers, every page: the server's container filter, so a box is offered
  // however many other things the location has.
  const things = useThingsQuery(
    { locationId: value.locationId, container: 1, limit: 200 },
    !!value.locationId,
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = things;
  const pages = things.data?.pages.length ?? 0;
  // Past what the picker reads, the server finds a box by what is typed. After a page that didn't
  // load too: asked for again at once, it would be asked for without end (#869).
  const isCut = hasNextPage && (pages >= MAX_CONTAINER_PAGES || things.isError);
  const isReadingMore = hasNextPage && !isCut;
  const { isError } = things;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError && pages < MAX_CONTAINER_PAGES)
      void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage, pages]);
  const found = useBoxSearch(isCut ? [value.locationId] : [], typed);

  const tree = places.data?.places ?? [];
  const byPlace = new Map(tree.map((p) => [p.id, p]));
  const pathOf = (id: string | null): string[] => {
    const out: string[] = [];
    let cur = id ? byPlace.get(id) : undefined;
    while (cur) {
      out.unshift(nameOf(cur));
      cur = cur.parentId ? byPlace.get(cur.parentId) : undefined;
    }
    return out;
  };
  const listed = things.data?.pages.flatMap((pg) => pg.items) ?? [];
  const listedIds = new Set(listed.map((th) => th.id));
  const containers = [...listed, ...found.rows.filter((th) => !listedIds.has(th.id))].filter(
    (th) => th.id !== exclude && !th.path.some((s) => s.id === exclude) && th.isContainer,
  );
  const containerOption = (th: ThingRow): WhereOption => ({
    id: `c:${th.id}`,
    label: th.name ?? t`Untitled`,
    icon: th.type?.icon ?? 'lucide:package',
    description: th.path.map(nameOf).join(' › '),
  });
  const containerById = new Map(containers.map((th) => [th.id, th]));
  const treeOptions = treeEntries(tree, boxOptions(containers, null, nameOf)).flatMap(
    (row): WhereOption[] => {
      if (row.kind === 'more') return [];
      if (row.kind === 'box') {
        const th = containerById.get(row.box.id);
        if (!th) return [];
        const option = containerOption(th);
        // In a box that isn't listed (past the read's cap), its indent would hide that: it says its
        // path.
        const isUnderItsBox = row.box.level === row.box.inside.length;
        return [isUnderItsBox ? { ...option, depth: row.depth + row.box.level } : option];
      }
      const p = row.place;
      return [
        {
          id: `p:${p.id}`,
          label: nameOf(p),
          icon: placeIcon(p),
          depth: row.depth,
          ...(p.parentId ? { description: pathOf(p.parentId).join(' › ') } : {}),
        },
      ];
    },
  );
  // A box whose place the tree doesn't have (added since it was read) is still offered, last.
  const inTree = new Set(treeOptions.map((o) => o.id));
  const listedOptions = [
    ...treeOptions,
    ...containers.map(containerOption).filter((o) => !inTree.has(o.id)),
  ];

  const targetKey = 'placeId' in value.target && !value.target.placeId ? null : keyOf(value.target);
  const inOrder =
    picked && picked.id === targetKey && !listedOptions.some((o) => o.id === targetKey)
      ? // Out of its place in the tree, so it says its path.
        [...listedOptions, withoutDepth(picked)]
      : listedOptions;
  // Once you search, rooms and spots come before boxes: Enter takes the first match, and "Kit" is
  // the Kitchen, not a box called Kitchen stuff in a room above it. That is no longer the tree, so
  // each says its path.
  const search = typed.trim();
  const isSearching = search !== '' && search !== inOrder.find((o) => o.id === targetKey)?.label;
  const options = isSearching
    ? [...inOrder].sort((a, b) => Number(isBoxKey(a.id)) - Number(isBoxKey(b.id))).map(withoutDepth)
    : inOrder;

  return (
    <div className="grid gap-3">
      {allowOtherLocations && writable.length > 1 ? (
        <Combobox
          label={t`Location`}
          items={writable.map((l) => ({ id: l.id, label: locationName(l) }))}
          selectedKey={value.locationId || null}
          onSelectionChange={(k) => {
            if (!k || String(k) === value.locationId) return;
            onChange({ locationId: String(k), target: { placeId: '' } });
          }}
          {...(clearable
            ? {
                onClear: () => onChange({ locationId: '', target: { placeId: '' } }),
                clearLabel: t`Clear the location`,
              }
            : {})}
        />
      ) : null}
      <div className="flex items-end gap-2">
        <Combobox<WhereOption>
          className="min-w-0 flex-1"
          label={label ?? t`Room, spot or box`}
          items={options}
          selectedKey={targetKey}
          onSelectionChange={(k) => {
            if (!k) return;
            setPicked(options.find((o) => o.id === k) ?? null);
            onChange({ locationId: value.locationId, target: targetOf(String(k)) });
          }}
          onInputChange={setTyped}
          // The current place's name fills the box once its option arrives; typing before that
          // would be mixed into it.
          // The boxes past the first page would land between the rows of an open list.
          isDisabled={places.isPending || things.isPending || isReadingMore}
          // Beside Scan a label the box is narrower: at 375 px the long hint was cut short, in
          // English too. Its label already says what to search for.
          placeholder={onScan ? t`Search` : t`Search rooms, spots and boxes`}
          {...(clearable
            ? {
                onClear: () => onChange({ locationId: value.locationId, target: { placeId: '' } }),
                clearLabel: t`Clear the place`,
              }
            : {})}
        >
          {(item) => <WhereItem item={item} total={options.length} />}
        </Combobox>
        {onScan ? (
          <Button
            ref={scanRef}
            variant="secondary"
            size="icon"
            aria-label={t`Scan a label`}
            onPress={onScan}
          >
            <QrIcon />
          </Button>
        ) : null}
      </div>
      {found.error ? (
        <p className="m-0 text-small font-medium text-danger">{errorText(found.error)}</p>
      ) : isCut ? (
        <p className="m-0 text-small text-ink-2">
          <Trans>Not every box is listed. Search by name to find the others.</Trans>
        </p>
      ) : null}
    </div>
  );
}

/** A target that has been chosen (a location switch leaves it empty until a place is picked). */
export const isChosen = (t: MoveTarget) => ('placeId' in t ? !!t.placeId : !!t.containerId);
