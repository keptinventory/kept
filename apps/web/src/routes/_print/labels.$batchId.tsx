/**
 * A label batch as print-styled sheets (D44, D97, D185): no app shell, one sheet per
 * page at the stock's `@page` size, and a screen-only bar with Print and "Share as images" (one
 * PNG per label, made on the phone, for label-printer apps). Where the browser shares files the
 * PNGs are made as the page opens, so the press opens the share sheet at once: iOS refuses a
 * share that waited on them, and an installed iPhone app can't download them instead
 * (lib/files.ts). Print opens the browser's dialog,
 * then "Printed OK?" records the print date for this batch; until it is answered yes, a bar on
 * this page keeps asking (only after a print here, so opening an old batch never invites
 * confirming the wrong sheet). Arriving from the builder (`?print=1`) opens the dialog by itself
 * once the QR encoder and the label faces are ready (the names are fitted in those faces); a
 * reload doesn't. The `@page` rule names the paper with no margin, so the dialog's defaults print
 * every label in its cell.
 *
 * Reprinting a batch prints the same codes (D45). `?stock=` and `?start=` print it on another
 * stock or from another cell without changing the batch.
 *
 * #389: the stock may be one of the account's own sheet templates; one deleted since prints on
 * the default sheet, and the page says so. A printer profile, chosen here and remembered on this
 * browser, moves and scales the print by its calibration; it is never stored on the batch.
 *
 * #695: "Print the place" sits beside the printer, where the stock prints a place, so a batch
 * reprinted or opened on another browser can leave the place out here too. Like the printer it is
 * remembered on this browser (print-place.ts), never stored on the batch.
 */
import { isCustomStockKey, isSheet, LABEL_STOCKS, labelStock } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useLabelBatch } from '@/api/capture/queries';
import { ChevronStartIcon, PrinterIcon, ShareIcon } from '@/components/icons';
import { useLabelMeasure } from '@/components/labels/fit';
import { cellMetrics, perPage } from '@/components/labels/layout';
import { labelPngs, shareOrDownload } from '@/components/labels/png';
import { usePrintPlace } from '@/components/labels/print-place';
import { NotConfirmedBar, PrintedOkDialog } from '@/components/labels/printed-ok';
import { useQrContent, useQrEncoder } from '@/components/labels/qr';
import { LabelSheets } from '@/components/labels/sheet';
import { DEFAULT_STOCK, PrintPlaceChoice, useStockText } from '@/components/labels/stock-picker';
import {
  calibrationOf,
  rememberedPrinter,
  rememberPrinter,
  useLabelStocks,
  useLocationAccountState,
  usePrinterProfiles,
} from '@/components/labels/stocks';
import { ErrorState, LoadingRows, Notice, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Select, SelectItem } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { canShareType } from '@/lib/files';
import { useFormat } from '@/lib/format';

type PrintSearch = { print?: 1; stock?: string; start?: number };

/** The printer picker's "no correction". */
const NO_PRINTER = 'none';

export const Route = createFileRoute('/_print/labels/$batchId')({
  validateSearch: (s: Record<string, unknown>): PrintSearch => {
    const out: PrintSearch = {};
    if (s.print === 1 || s.print === '1') out.print = 1;
    if (
      typeof s.stock === 'string' &&
      (LABEL_STOCKS.some((x) => x.key === s.stock) || isCustomStockKey(s.stock))
    )
      out.stock = s.stock;
    const start = Number(s.start);
    if (Number.isInteger(start) && start > 0) out.start = start;
    return out;
  },
  component: PrintLabelsPage,
});

function PrintLabelsPage() {
  const { t } = useLingui();
  const { batchId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const fmt = useFormat();
  const errorText = useErrorText();
  const stockText = useStockText();
  const batch = useLabelBatch(batchId);
  const encode = useQrEncoder();
  const qr = useQrContent();
  const place = usePrintPlace();
  const { measure, ready } = useLabelMeasure();
  const [asking, setAsking] = useState(false);
  const [printedHere, setPrintedHere] = useState(false);
  const autoPrinted = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const data = batch.data;
  const account = useLocationAccountState(data?.locationId);
  const accountId = account.accountId;
  const own = useLabelStocks(accountId);
  const printers = usePrinterProfiles(accountId);
  const [printerId, setPrinterId] = useState(rememberedPrinter);
  const printer = printers.data?.items.find((p) => p.id === printerId) ?? null;
  const wanted = search.stock ?? data?.stock ?? DEFAULT_STOCK;
  const resolved = own.resolve(wanted);
  // A sheet template deleted since (or one this build doesn't know): the default, said so below.
  const stock = resolved ?? labelStock(DEFAULT_STOCK);
  // Until the account's templates are known, a custom stock can't be told from a deleted one.
  const stocksPending = account.isPending || own.isPending;
  const lost = !!data && !stocksPending && !resolved;
  const startCell = isSheet(stock)
    ? Math.min(search.start ?? (search.stock ? 1 : (data?.startCell ?? 1)), perPage(stock))
    : 1;

  const print = () => {
    window.print();
    // print() returns once the dialog closes (or at once, on iOS): then ask.
    setPrintedHere(true);
    setAsking(true);
  };

  // From the builder: open the dialog once, when the QR and the faces are ready.
  useEffect(() => {
    if (!search.print || !data || !encode || !ready || stocksPending || autoPrinted.current) return;
    autoPrinted.current = true;
    void navigate({
      to: '/labels/$batchId',
      params: { batchId },
      search: (prev) => ({ ...prev, print: undefined }),
      replace: true,
    });
    void (async () => {
      await document.fonts?.ready;
      print();
    })();
  });

  // Where the share sheet takes PNGs, they're made ahead, so a press shares in its own turn.
  const [shareable] = useState(() => canShareType('kept-label.png', 'image/png'));
  const prepared = useQuery({
    // What the QR holds is in the key, so a new choice makes new PNGs.
    queryKey: ['labels', 'pngs', batchId, stock.key, qr, place, batch.dataUpdatedAt],
    queryFn: () => labelPngs(stock, data?.labels ?? []),
    enabled: shareable && !!data && data.labels.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
  const [sharing, setSharing] = useState(false);
  const shareImages = async () => {
    setSharing(true);
    try {
      const files = prepared.data ?? (await labelPngs(stock, data?.labels ?? []));
      const how = await shareOrDownload(files, t`Kept labels`);
      if (how === 'downloaded') toast({ title: t`Saved the label images`, tone: 'ok' });
      if (how === 'refused')
        toast({ title: t`Couldn't share the label images. Try again.`, tone: 'danger' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setSharing(false);
    }
  };

  if (batch.isPending || stocksPending) return <LoadingRows />;
  if (batch.isError || !data)
    return (
      <div className="mx-auto max-w-lg p-4">
        <ErrorState error={batch.error} onRetry={() => batch.refetch()} />
      </div>
    );

  const count = data.labels.length;
  const title =
    data.kind === 'blank'
      ? plural(count, { one: '# blank label', other: '# blank labels' })
      : plural(count, { one: '# label', other: '# labels' });
  const stockTitle = stockText(stock).title;
  const printedOn = data.printedConfirmedAt ? fmt.day(data.printedConfirmedAt) : null;
  const hasPrinters = !!printers.data && printers.data.items.length > 0;
  const placeChoice = cellMetrics(stock).place && data.kind !== 'blank';

  return (
    <>
      <header className="sticky top-0 z-20 grid gap-2 border-b border-line bg-paper px-3 py-2 print:hidden md:px-6">
        {/* Phones: the title and its stock full width, the actions on their own row below
            (Print first, the primary), so the title is never squeezed into a column beside two
            buttons. From md: one row, the actions at the end with Print last. */}
        <div className="grid gap-2 md:flex md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link
              to="/labels"
              aria-label={t`Back to labels`}
              className="grid size-11 shrink-0 place-items-center rounded-[10px] text-ink-2 outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:outline-info"
            >
              <ChevronStartIcon />
            </Link>
            <div className="grid min-w-0 flex-1">
              <h1 ref={titleRef} className="m-0 font-semibold text-title text-ink">
                {title}
              </h1>
              <span className="text-small text-ink-2">{stockTitle}</span>
            </div>
          </div>
          <div
            data-slot="label-actions"
            className="grid grid-cols-2 gap-2 md:flex md:shrink-0 md:flex-row-reverse"
          >
            <Button onPress={print} isDisabled={count === 0 || !encode || !ready}>
              <PrinterIcon className="size-5" />
              <Trans>Print</Trans>
            </Button>
            <Button
              variant="secondary"
              onPress={() => void shareImages()}
              isPending={sharing || prepared.isFetching}
              isDisabled={count === 0}
            >
              <ShareIcon className="size-5" />
              <Trans>Share as images</Trans>
            </Button>
          </div>
        </div>
        {printedOn ? (
          <Notice tone="ok">
            <Trans>Printed on {printedOn}. Reprinting prints the same codes.</Trans>
          </Notice>
        ) : null}
        {printedHere && !asking && !data.printedConfirmedAt ? (
          <NotConfirmedBar batch={data} />
        ) : null}
        {lost ? (
          <Notice tone="warn">
            <Trans>
              The sheet this batch was made for was deleted. It prints on {stockTitle} instead.
            </Trans>
          </Notice>
        ) : null}
        {hasPrinters || placeChoice ? (
          <div className="grid gap-x-6 gap-y-2 sm:flex sm:flex-wrap sm:items-start">
            {hasPrinters ? (
              <div className="grid gap-1 sm:max-w-sm sm:flex-1">
                <Select
                  label={t`Printer`}
                  items={[
                    { id: NO_PRINTER, title: t`No correction` },
                    ...(printers.data?.items ?? []).map((p) => ({ id: p.id, title: p.name })),
                  ]}
                  selectedKey={printer?.id ?? NO_PRINTER}
                  onSelectionChange={(key) => {
                    const id = key === NO_PRINTER ? null : String(key);
                    rememberPrinter(id);
                    setPrinterId(id);
                  }}
                >
                  {(item) => (
                    <SelectItem id={item.id} textValue={item.title}>
                      <bdi>{item.title}</bdi>
                    </SelectItem>
                  )}
                </Select>
              </div>
            ) : null}
            {/* Only where this stock prints a place, and there are names to print it under. */}
            {placeChoice ? (
              <div className="sm:max-w-sm sm:flex-1">
                <PrintPlaceChoice />
              </div>
            ) : null}
          </div>
        ) : null}
        <p className="m-0 text-small text-ink-2">
          {isSheet(stock) ? (
            <Trans>
              The page is already {stockTitle} with no margins: keep the print dialog's defaults and
              scale 100%, so each label lands in its cell.
            </Trans>
          ) : (
            <Trans>In the print dialog choose your label printer and this label size.</Trans>
          )}
        </p>
      </header>
      <LabelSheets
        stock={stock}
        labels={data.labels}
        startCell={startCell}
        encode={encode}
        measure={measure}
        calibration={calibrationOf(printer)}
      />
      <PrintedOkDialog
        batch={data}
        isOpen={asking}
        onClose={() => setAsking(false)}
        hintAnchor={titleRef}
      />
    </>
  );
}
