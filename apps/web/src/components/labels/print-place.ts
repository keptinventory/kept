/**
 * Whether a label prints its place (#695): the path under the name, "Garage › Shelf 2". On by
 * default; off for things that move around, where a printed place would soon be wrong (a scan
 * shows where a thing is now). Off, the place line is left out and the name has the whole text
 * column (fit.ts). The choice is the person's, remembered on this browser like the QR's content
 * and the stock (qr.ts, stock-picker.tsx), and every label drawn on the page follows it: the
 * builder's preview, the print sheet and the phone PNGs. Nothing is stored with a batch, and no
 * label already printed changes. The tick box is `PrintPlaceChoice` (stock-picker.tsx).
 */
import { useSyncExternalStore } from 'react';

const PLACE_KEY = 'kept.labels.place';
const listeners = new Set<() => void>();

/** The remembered choice; on when nothing (or nothing valid) is remembered. */
function remembered(): boolean {
  try {
    return localStorage.getItem(PLACE_KEY) !== 'off';
  } catch {
    // Storage blocked: on.
    return true;
  }
}

/** Picked on this page: followed even where storage can't keep it. */
let chosen: boolean | null = null;
const current = (): boolean => chosen ?? remembered();

export function setPrintPlace(on: boolean): void {
  chosen = on;
  try {
    localStorage.setItem(PLACE_KEY, on ? 'on' : 'off');
  } catch {
    // Nothing to keep it in: this page still follows `chosen`.
  }
  for (const l of listeners) l();
}

/** The choice, kept current across every label drawn on the page. */
export function usePrintPlace(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    current,
    () => true,
  );
}

/** The choice now, outside React (the phone PNGs). */
export const currentPrintPlace = current;

/** Forgets the choice made on this page (tests). */
export function resetPrintPlace(): void {
  chosen = null;
}
