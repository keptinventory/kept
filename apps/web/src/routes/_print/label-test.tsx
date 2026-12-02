/**
 * The printer test page (#389): one page of a stock on plain paper, each cell's outline and a
 * crosshair at its centre, printed through a printer profile's calibration, with a ruler across
 * and one down. Held against the label sheet in front of a light, it shows how far off the
 * printer is; the figures go into the printer's profile (Account settings → Labels), and the next
 * test page shows the correction. `?account=` is whose sheets and printers to offer, `?stock=`
 * and `?printer=` what is chosen; the bar above the page is the screen's only.
 */
import { labelStock } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ChevronStartIcon, PrinterIcon } from '@/components/icons';
import { CalibrationSheet } from '@/components/labels/sheet';
import { DEFAULT_STOCK, useStockText } from '@/components/labels/stock-picker';
import { calibrationOf, useLabelStocks, usePrinterProfiles } from '@/components/labels/stocks';
import { LabelTestRouteError } from '@/components/on-demand-route-error';
import { LoadingRows } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Select, SelectItem } from '@/components/ui/select';
import { useFormat } from '@/lib/format';

const NONE = 'none';

export const Route = createFileRoute('/_print/label-test')({
  validateSearch: z.catch(
    z.object({
      account: z.optional(z.string()),
      stock: z.optional(z.string()),
      printer: z.optional(z.string()),
    }),
    {},
  ),
  component: LabelTestPage,
  errorComponent: LabelTestRouteError,
});

function LabelTestPage() {
  const { t } = useLingui();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const stockText = useStockText();
  const fmt = useFormat();
  const own = useLabelStocks(search.account);
  const printers = usePrinterProfiles(search.account);
  if (own.isPending || (search.account && printers.isPending)) return <LoadingRows />;

  const stock = own.resolve(search.stock ?? '') ?? labelStock(DEFAULT_STOCK);
  const printer = printers.data?.items.find((p) => p.id === search.printer) ?? null;
  const stocks = own.stocks;
  const set = (patch: { stock?: string; printer?: string | undefined }) =>
    void navigate({
      to: '/label-test',
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
    });
  const stockTitle = stockText(stock).title;
  const caption = printer ? (
    <>
      {stockTitle}
      {fmt.sep}
      <bdi>{printer.name}</bdi>
    </>
  ) : (
    stockTitle
  );

  return (
    <>
      <header className="sticky top-0 z-20 grid gap-3 border-b border-line bg-paper px-3 py-2 print:hidden md:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            to="/settings/account/labels"
            search={search.account ? { account: search.account } : {}}
            aria-label={t`Back to sheets and printers`}
            className="grid size-11 shrink-0 place-items-center rounded-[10px] text-ink-2 outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:outline-info"
          >
            <ChevronStartIcon />
          </Link>
          <h1 className="m-0 min-w-0 flex-1 font-semibold text-title text-ink">
            <Trans>Test page</Trans>
          </h1>
          <Button onPress={() => window.print()}>
            <PrinterIcon className="size-5" />
            <Trans>Print</Trans>
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label={t`Label stock`}
            items={stocks.map((s) => ({ id: s.key, title: stockText(s).title }))}
            selectedKey={stock.key}
            onSelectionChange={(key) => set({ stock: String(key) })}
          >
            {(item) => (
              <SelectItem id={item.id} textValue={item.title}>
                {item.title}
              </SelectItem>
            )}
          </Select>
          <Select
            label={t`Printer`}
            items={[
              { id: NONE, title: t`No correction` },
              ...(printers.data?.items ?? []).map((p) => ({ id: p.id, title: p.name })),
            ]}
            selectedKey={printer?.id ?? NONE}
            onSelectionChange={(key) => set({ printer: key === NONE ? undefined : String(key) })}
          >
            {(item) => (
              <SelectItem id={item.id} textValue={item.title}>
                <bdi>{item.title}</bdi>
              </SelectItem>
            )}
          </Select>
        </div>
        <p className="m-0 text-small text-ink-2">
          <Trans>
            Print it on plain paper at scale 100%, hold it against the label sheet in front of a
            light, and see how far the crosshairs sit from the middle of the labels. Enter that in
            the printer's correction, then print the test page again.
          </Trans>
        </p>
      </header>
      <CalibrationSheet stock={stock} calibration={calibrationOf(printer)} caption={caption} />
    </>
  );
}
