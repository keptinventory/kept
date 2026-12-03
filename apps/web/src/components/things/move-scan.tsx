/**
 * "Scan a label" in the move sheet (#575): the camera, or "Type the code", reads where the thing
 * goes. A place's label, or a box's (a thing that holds things), fills the target and Move here
 * is ready. Anything else says why and leaves the fields as they were:
 *
 * - a thing that holds nothing, or the thing itself or something inside it;
 * - a label in another location than the one chosen (choose that location first, or clear
 *   Location: with it cleared, the scan fills the location too, if you may move things there);
 * - a code that isn't a place or a box in your Kept.
 *
 * The scan is read as the scanner reads it (scan/resolve.ts): the phone's copy first, then the
 * server. Nothing is moved until Move here.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { inventoryApi } from '@/api/inventory/queries';
import type { MoveTarget } from '@/api/inventory/types';
import { appDetect } from '@/camera/scanner';
import { Notice } from '@/components/page';
import { ManualCode } from '@/components/scan/manual-code';
import { type Read, resolveScan } from '@/components/scan/resolve';
import { ScannerView } from '@/components/scan/scanner-view';
import { useScanStore } from '@/components/scan/use-scan-store';
import { Button } from '@/components/ui/button';
import { useOnline } from '@/lib/online';

/** Where a scan says the thing goes, or why it can't. */
export type ScanPick =
  | { ok: true; locationId: string; target: MoveTarget }
  | { ok: false; why: 'not-a-holder' | 'itself' | 'other-location' | 'not-allowed' | 'unknown' };

/** What a scanned label is, for the move sheet. */
type Scanned =
  | { kind: 'place'; id: string; locationId: string }
  | {
      kind: 'thing';
      id: string;
      locationId: string;
      isContainer: boolean;
      /** The ids it sits inside, outermost first. */
      within: readonly string[];
    }
  | null;

/**
 * The pure rule: `chosen` is the Location field ('' when cleared), `writable` the locations the
 * person may move things into, `moving` the thing being moved.
 */
export function pickFromScan(
  scanned: Scanned,
  { chosen, writable, moving }: { chosen: string; writable: readonly string[]; moving: string },
): ScanPick {
  if (!scanned) return { ok: false, why: 'unknown' };
  if (scanned.kind === 'thing') {
    if (scanned.id === moving || scanned.within.includes(moving))
      return { ok: false, why: 'itself' };
    if (!scanned.isContainer) return { ok: false, why: 'not-a-holder' };
  }
  if (chosen && scanned.locationId !== chosen) return { ok: false, why: 'other-location' };
  if (!writable.includes(scanned.locationId)) return { ok: false, why: 'not-allowed' };
  return {
    ok: true,
    locationId: scanned.locationId,
    target: scanned.kind === 'place' ? { placeId: scanned.id } : { containerId: scanned.id },
  };
}

export function MoveScan({
  chosen,
  writable,
  moving,
  onPick,
  onClose,
}: {
  chosen: string;
  writable: readonly string[];
  moving: string;
  onPick: (locationId: string, target: MoveTarget) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const store = useScanStore();
  const online = useOnline();
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<Exclude<ScanPick, { ok: true }>['why'] | null>(null);

  const said: Record<Exclude<ScanPick, { ok: true }>['why'], string> = {
    'not-a-holder': t`That's a thing, not a place or a box.`,
    itself: t`A thing can't go inside itself.`,
    'other-location': t`That label is in another location. Choose that location first, or clear Location.`,
    'not-allowed': t`You can't move things into that location.`,
    unknown: t`That label isn't a place or a box in your Kept.`,
  };

  const scannedOf = async (read: Read): Promise<Scanned> => {
    const res = await resolveScan(read, { store, online }).catch(() => null);
    if (res?.outcome !== 'open') return null;
    const { kind, id, locationId } = res.target;
    if (kind === 'place') return { kind, id, locationId };
    const view = online ? await inventoryApi.thing(id).catch(() => null) : null;
    if (view)
      return {
        kind,
        id,
        locationId: view.locationId,
        isContainer: view.isContainer,
        within: view.path.map((s) => s.id),
      };
    const snap = store ? await store.thing(id) : undefined;
    if (!snap) return null;
    return {
      kind,
      id,
      locationId: snap.locationId,
      isContainer: snap.isContainer,
      within: snap.containerId ? [snap.containerId] : [],
    };
  };

  const onRead = async (read: Read) => {
    if (busy) return;
    setBusy(true);
    setWhy(null);
    try {
      const pick = pickFromScan(await scannedOf(read), { chosen, writable, moving });
      if (pick.ok) onPick(pick.locationId, pick.target);
      else setWhy(pick.why);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2.5">
      {typing ? (
        <ManualCode
          onCode={(code) => void onRead({ text: code })}
          onCancel={() => setTyping(false)}
        />
      ) : (
        <div className="relative h-56 overflow-hidden rounded-xl bg-[#1C1A17]">
          <ScannerView
            detect={appDetect()}
            paused={busy}
            onRead={(r) => void onRead(r)}
            onProblem={() => setTyping(true)}
          />
        </div>
      )}
      {why ? <Notice tone="warn" title={said[why]} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {typing ? null : (
          <Button variant="ghost" size="small" onPress={() => setTyping(true)}>
            <Trans>Type the code</Trans>
          </Button>
        )}
        <Button variant="secondary" size="small" onPress={onClose}>
          <Trans>Stop scanning</Trans>
        </Button>
      </div>
    </div>
  );
}
