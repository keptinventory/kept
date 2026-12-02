/**
 * The stocks a location prints on (#389): the built-in ones, then its account's own sheet
 * templates, keyed `custom_<id>` as a batch names them. A key no stock has any more (a template
 * deleted since a batch was made) resolves to nothing, so the caller can say so rather than
 * print on the wrong paper. The printer profile chosen to print with is remembered on this
 * browser, as the stock is: a household prints from the same device to the same printer.
 */
import {
  LABEL_STOCKS,
  type LabelStock,
  NO_CALIBRATION,
  type PrinterCalibration,
  stockFromTemplate,
} from '@kept/shared';
import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  captureApi,
  captureKeys,
  useLabelTemplates,
  usePrinterProfiles,
} from '@/api/capture/queries';
import type { LabelTemplate, PrinterProfile } from '@/api/capture/types';
import { useAllLocations } from '@/api/queries';

export const stockOfTemplate = (t: LabelTemplate): LabelStock => stockFromTemplate(t.id, t);

export type LabelStocks = {
  /** Built-ins first, then the account's own, by name. */
  stocks: readonly LabelStock[];
  /** The account's own templates, by stock key. */
  templates: ReadonlyMap<string, LabelTemplate>;
  resolve: (key: string) => LabelStock | null;
  isPending: boolean;
};

export function stocksWith(templates: readonly LabelTemplate[]): Omit<LabelStocks, 'isPending'> {
  const own = templates.map((t) => [stockOfTemplate(t), t] as const);
  const byKey = new Map(own.map(([s, t]) => [s.key, t]));
  const stocks = [...LABEL_STOCKS, ...own.map(([s]) => s)];
  return {
    stocks,
    templates: byKey,
    resolve: (key) => stocks.find((s) => s.key === key) ?? null,
  };
}

export function useLabelStocks(accountId: string | undefined): LabelStocks {
  const q = useLabelTemplates(accountId);
  const items = q.data?.items;
  const out = useMemo(() => stocksWith(items ?? []), [items]);
  return { ...out, isPending: !!accountId && q.isPending };
}

/** The account a location belongs to, from the locations the session can see. */
export function useLocationAccount(locationId: string | undefined): string | undefined {
  return useLocationAccountState(locationId).accountId;
}

/** The same, and whether it is still being looked up (the locations not loaded yet). */
export function useLocationAccountState(locationId: string | undefined): {
  accountId: string | undefined;
  isPending: boolean;
} {
  const locations = useAllLocations();
  return {
    accountId: locations.data?.find((l) => l.id === locationId)?.ownerAccountId,
    isPending: !!locationId && locations.isPending,
  };
}

/**
 * A resolver over the sheet templates of several accounts at once (the labels screen's recent
 * batches come from every location the person sees).
 */
export function useStockResolver(
  accountIds: readonly string[],
): (key: string) => LabelStock | null {
  const unique = [...new Set(accountIds)].sort();
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: captureKeys.labels.templates(id),
      queryFn: () => captureApi.labelTemplates(id),
      staleTime: 60_000,
    })),
  });
  const items = results.flatMap((r) => r.data?.items ?? []);
  const key = items.map((t) => `${t.id}:${t.rowVersion}`).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the templates
  return useMemo(() => stocksWith(items).resolve, [key]);
}

const PRINTER_KEY = 'kept.labels.printer';

/** The printer profile last printed with on this browser, or null (no calibration). */
export function rememberedPrinter(): string | null {
  try {
    return localStorage.getItem(PRINTER_KEY);
  } catch {
    return null;
  }
}

export function rememberPrinter(id: string | null) {
  try {
    if (id) localStorage.setItem(PRINTER_KEY, id);
    else localStorage.removeItem(PRINTER_KEY);
  } catch {
    // Nothing to keep it in.
  }
}

export const calibrationOf = (p: PrinterProfile | null | undefined): PrinterCalibration =>
  p
    ? { offsetX: p.offsetX, offsetY: p.offsetY, scaleX: p.scaleX, scaleY: p.scaleY }
    : NO_CALIBRATION;

export { usePrinterProfiles };
