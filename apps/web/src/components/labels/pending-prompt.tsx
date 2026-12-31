/**
 * "Print pending labels (N)": things captured offline on this phone have no code
 * until they sync (D112); when the sync engine records the code the server allocated, the thing
 * joins this phone's pending list (offline meta `printPending`). This lists their codes and
 * opens the batch builder for them, one location at a time (a batch belongs to one location). A
 * location where Labels & QR is off is left out; its things wait on the list in case it is turned
 * on. However many there are, it names a few per location and counts the rest.
 * A confirmed print ("Printed OK?") takes them off the list, and so does the sync that brings a
 * printed label for them: a pre-printed blank claimed onto one, or a print from another phone
 * (dexie-store.ts `applySnapshot`). "Dismiss" takes what is shown off the list and marks nothing
 * printed (#725): the next thing captured shows it again.
 */
import type { SnapThing } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAllLocations } from '@/api/queries';
import type { LocationDetail } from '@/api/types';
import { UNDO_TOAST_MS } from '@/components/history/undo';
import { PrinterIcon } from '@/components/icons';
import { IdChip } from '@/components/id-chip';
import { LinkButton } from '@/components/page';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import type { Offline } from '@/offline/open';
import { useOffline, useSyncStatus } from '@/offline/provider';

/** How many things a location names before "N more". */
const SHOWN = 3;
/** The most things one batch takes. More wouldn't fit its address, and none would open (#871): the
 * rest stay in the reminder until the first ones are printed. */
const BATCH = 500;

const labelsOn = (l: LocationDetail) => (l.effectiveModules ?? l.modules).includes('labels');

/** Takes printed things off this phone's pending list, and updates the count. */
export async function forgetPrintPending(offline: Offline | null, thingIds: readonly string[]) {
  if (!offline || thingIds.length === 0) return;
  const changed = await offline.store.changePrintPending((list) =>
    list.filter((id) => !thingIds.includes(id)),
  );
  if (changed) await offline.engine.refresh();
}

/** "Dismiss", undone: the things go back on this phone's pending list. */
async function restorePrintPending(offline: Offline, thingIds: readonly string[]) {
  await offline.store.changePrintPending((list) => [...new Set([...list, ...thingIds])]);
  await offline.engine.refresh();
}

export function PendingPrompt() {
  const { t } = useLingui();
  const fmt = useFormat();
  const offline = useOffline();
  const status = useSyncStatus();
  const locationName = useLocationName();
  const locations = useAllLocations();
  const ids = status?.printPending ?? [];
  const things = useQuery({
    // The ids, not how many: one sync can add a thing and take another off.
    queryKey: ['labels', 'pending', ids],
    queryFn: async () => {
      if (!offline) return [];
      const rows = await Promise.all(ids.map((id) => offline.store.thing(id)));
      return rows.filter((r): r is SnapThing => !!r?.shortCode);
    },
    enabled: ids.length > 0 && !!offline,
    placeholderData: keepPreviousData,
  });
  const pending = new Set(ids);
  const rows = (things.data ?? []).filter((r) => pending.has(r.id));
  const groups = (locations.data ?? []).filter(labelsOn).flatMap((location) => {
    const list = rows.filter((r) => r.locationId === location.id);
    return list.length > 0 ? [{ location, list }] : [];
  });
  const shown = groups.flatMap((g) => g.list.map((r) => r.id));
  if (!offline || shown.length === 0) return null;
  const n = fmt.num(shown.length);
  const dismiss = async () => {
    await forgetPrintPending(offline, shown);
    toast(
      {
        title: t`Print reminder dismissed`,
        description: t`Nothing was marked as printed. You can still print these labels from Labels.`,
        action: { label: t`Undo`, onAction: () => void restorePrintPending(offline, shown) },
      },
      { timeout: UNDO_TOAST_MS },
    );
  };
  return (
    <section
      aria-labelledby="print-pending"
      className="grid gap-3 rounded-[10px] border border-line bg-surface p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="print-pending" className="m-0 flex items-center gap-2 font-semibold text-[15px]">
          <PrinterIcon className="size-5 shrink-0 text-ink-2" />
          <Trans>Print pending labels ({n})</Trans>
        </h2>
        {/* Up here, since it is for every location below. */}
        <Button variant="secondary" size="small" onPress={() => void dismiss()}>
          <Trans>Dismiss</Trans>
        </Button>
      </div>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Things captured on this phone got their IDs when it synced. Print their labels now.
        </Trans>
      </p>
      {groups.map(({ location, list }) => (
        <PendingIn
          key={location.id}
          locationId={location.id}
          name={groups.length > 1 ? locationName(location) : null}
          list={list}
        />
      ))}
    </section>
  );
}

/** One location's pending things: the first few by name, and a batch of all of them. */
function PendingIn({
  locationId,
  name,
  list,
}: {
  locationId: string;
  /** The location's name, when more than one is listed. */
  name: string | null;
  list: readonly SnapThing[];
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const more = list.length - SHOWN;
  const first = fmt.num(BATCH);
  return (
    <div className="grid min-w-0 gap-2">
      {name === null ? null : (
        <div className="text-small font-semibold [overflow-wrap:anywhere]">{name}</div>
      )}
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {list.slice(0, SHOWN).map((r) => (
          <li key={r.id} className="flex min-w-0 items-center gap-1.5 text-small">
            <IdChip code={r.shortCode} variant="quiet" />
            <bdi className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">
              {r.name ?? t`Unnamed`}
            </bdi>
          </li>
        ))}
        {more > 0 ? (
          <li className="text-small text-ink-2">
            {plural(more, { one: '# more', other: '# more' })}
          </li>
        ) : null}
      </ul>
      <LinkButton
        to="/labels"
        search={{
          loc: locationId,
          things: list
            .slice(0, BATCH)
            .map((r) => r.id)
            .join(','),
        }}
        size="small"
        className="justify-self-start"
      >
        <Trans>Print these</Trans>
      </LinkButton>
      {list.length > BATCH ? (
        <p className="m-0 text-small text-ink-2">
          <Trans>
            The first {first} open together. The rest stay here until those are printed.
          </Trans>
        </p>
      ) : null}
    </div>
  );
}
