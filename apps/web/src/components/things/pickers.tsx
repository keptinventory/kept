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
import { useLingui } from '@lingui/react/macro';
import { useDebounced } from '@/components/filters/values';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { composeRenderProps, type Key, ListBoxItem } from 'react-aria-components';
import { inventoryApi, useAccounts, useCurrencies, useTypes } from '@/api/inventory/queries';
import type { MoveTarget, TypeNode } from '@/api/inventory/types';
import { useAllLocations } from '@/api/queries';
import type { LocationDetail, LocationSummary } from '@/api/types';
import { CheckIcon, QrIcon } from '@/components/icons';
import { useErrorText } from '@/components/page';
import { usePlaceTree, useThingsQuery } from '@/components/places/api';
import { flattenTree } from '@/components/places/tree';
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

function useRegistry(kind: 'brands' | 'vendors', accountId: string, q?: string) {
  const params = q ? { limit: 200, q } : { limit: 200 };
  return useQuery({
    queryKey: ['registry', kind, accountId, params],
    queryFn: () => inventoryApi.registry(kind, accountId, params),
    enabled: !!accountId,
    placeholderData: (prev) => prev,
  });
}

/** The "Add “…”" option's key: never an id. */
const ADD = '__add__';

const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;

/**
 * A brand or shop of the account. With `addIn` (a location you edit things in), a brand that
 * isn't there yet can be typed: "Add “…”" finds or makes it (POST /locations/:id/brands, #349),
 * as capture and the assistant do, and picks it.
 */
export function RegistryPicker({
  kind,
  accountId,
  value,
  onChange,
  label,
  addIn,
}: {
  kind: 'brands' | 'vendors';
  accountId: string;
  value: string | null;
  onChange: (id: string | null) => void;
  label: ReactNode;
  addIn?: string;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [input, setInput] = useState('');
  const [picked, setPicked] = useState<BrandOption | null>(null);
  const typed = input.trim();
  const pickedLabel = picked?.id === value ? picked.label : '';
  const rawSearch = typed && (!value || !sameName(typed, pickedLabel)) ? typed : undefined;
  const search = useDebounced(rawSearch, 200);
  const q = useRegistry(kind, accountId, search);
  // A brand's logo version rides along, for the mark beside its name (#556).
  const fetched: BrandOption[] = (q.data?.items ?? []).map((x) => ({
    id: x.id,
    label: x.name,
    ...('logoVersion' in x && x.logoVersion ? { logoVersion: x.logoVersion } : {}),
  }));
  const seen = value ? fetched.find((i) => i.id === value) : undefined;
  const items: BrandOption[] =
    picked && picked.id === value && !fetched.some((i) => i.id === picked.id)
      ? [picked, ...fetched]
      : fetched;
  const chosen = seen?.label ?? pickedLabel;
  // Remember the current value's label once seen, and sync the box when value changes.
  useEffect(() => {
    if (seen && picked?.id !== seen.id) {
      setPicked(seen);
    }
  }, [seen, picked?.id]);
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!value) {
      setPicked(null);
      setInput('');
      setSyncedFor(null);
    } else if (syncedFor !== value && chosen) {
      setInput(chosen);
      setSyncedFor(value);
    }
  }, [value, chosen, syncedFor]);
  const canAdd =
    kind === 'brands' && !!addIn && typed !== '' && !items.some((i) => sameName(i.label, typed));
  const add = useMutation({
    mutationFn: (name: string) => inventoryApi.brandByName(addIn as string, name),
    onSuccess: ({ item }) => {
      const option: BrandOption = {
        id: item.id,
        label: item.name,
        ...('logoVersion' in item && item.logoVersion ? { logoVersion: item.logoVersion } : {}),
      };
      setPicked(option);
      qc.setQueryData(['registry', kind, accountId, { limit: 200 }], (old: typeof q.data) =>
        old && !old.items.some((x) => x.id === item.id)
          ? { ...old, items: [...old.items, item] }
          : old,
      );
      void qc.invalidateQueries({ queryKey: ['registry', kind] });
      setInput(item.name);
      onChange(item.id);
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });
  return (
    <Combobox
      label={label}
      items={canAdd ? [...items, { id: ADD, label: t`Add “${typed}”`, synthetic: true }] : items}
      selectedKey={value}
      inputValue={input}
      onInputChange={setInput}
      onSelectionChange={(k) => {
        if (k === ADD) add.mutate(typed);
        else {
          const id = k ? String(k) : null;
          setPicked(id ? (items.find((i) => i.id === id) ?? null) : null);
          onChange(id);
        }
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

/** Containers the picker reads at most: 10 pages of 200. */
const MAX_CONTAINER_PAGES = 10;

const keyOf = (t: MoveTarget) => ('placeId' in t ? `p:${t.placeId}` : `c:${t.containerId}`);
const targetOf = (k: string): MoveTarget =>
  k.startsWith('p:') ? { placeId: k.slice(2) } : { containerId: k.slice(2) };

/**
 * Where a thing goes: a location you can write to, then a room, spot or container in it.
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
  const locationName = useLocationName();
  const locations = useAllLocations();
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
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && pages < MAX_CONTAINER_PAGES) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, pages]);

  const tree = places.data?.places ?? [];
  const byPlace = new Map(tree.map((p) => [p.id, p]));
  const pathOf = (id: string | null): string[] => {
    const out: string[] = [];
    let cur = id ? byPlace.get(id) : undefined;
    while (cur) {
      out.unshift(cur.name);
      cur = cur.parentId ? byPlace.get(cur.parentId) : undefined;
    }
    return out;
  };
  const placeOptions: IconOption[] = flattenTree(tree).map(({ place: p }) => ({
    id: `p:${p.id}`,
    label: p.isUnplaced ? t`Unplaced` : p.name,
    icon: p.icon ?? 'lucide:map-pin',
    ...(p.parentId ? { description: pathOf(p.parentId).join(' › ') } : {}),
  }));
  const containerOptions: IconOption[] = (things.data?.pages.flatMap((pg) => pg.items) ?? [])
    .filter((th) => th.id !== exclude && !th.path.some((s) => s.id === exclude) && th.isContainer)
    .map((th) => ({
      id: `c:${th.id}`,
      label: th.name ?? t`Untitled`,
      icon: th.type?.icon ?? 'lucide:package',
      description: th.path.map((s) => (s.isUnplaced ? t`Unplaced` : s.name)).join(' › '),
    }));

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
        <Combobox<IconOption>
          className="min-w-0 flex-1"
          label={label ?? t`Room, spot or box`}
          items={[...placeOptions, ...containerOptions]}
          selectedKey={
            'placeId' in value.target && !value.target.placeId ? null : keyOf(value.target)
          }
          onSelectionChange={(k) => {
            if (k) onChange({ locationId: value.locationId, target: targetOf(String(k)) });
          }}
          // The current place's name fills the box once its option arrives; typing before that
          // would be mixed into it.
          isDisabled={places.isPending || things.isPending}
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
          {(item) => <IconItem item={item} />}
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
    </div>
  );
}

/** A target that has been chosen (a location switch leaves it empty until a place is picked). */
export const isChosen = (t: MoveTarget) => ('placeId' in t ? !!t.placeId : !!t.containerId);
