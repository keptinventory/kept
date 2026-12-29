/**
 * A thing's label as it prints (#366): the print sheet's own cell (labels/label-cell.tsx) at the
 * stock last chosen on this device, with the QR, the code and the name, read from the builder's
 * dry run (POST /labels/batches with dryRun: nothing saved), so it is exactly what Print makes.
 * Print opens the batch builder for this one thing; Download saves the label as a PNG at 300 dpi
 * (labels/png.ts), through the share sheet where the browser shares files. The PNG is made
 * ahead, so a press shares in its own turn (iOS refuses a share that waited).
 *
 * With "Print the place" off (#695, labels/print-place.ts) the preview leaves the place out as the
 * print does, and a line under it says so, so the missing place is no mystery. With a label
 * webhook it keeps the place: the webhook always sends it (payload.ts).
 *
 * The thing page's Label card (from md) and its Label sheet (phones) show it. On demand
 * (vite.config.ts ON_DEMAND_ENTRIES): it reads the server only.
 */
import { labelStock } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { captureApi, captureKeys } from '@/api/capture/queries';
import type { CreateLabelBatchBody } from '@/api/capture/types';
import { PrinterIcon, ShareIcon } from '@/components/icons';
import { PrintToWebhookDialog } from '@/components/label-webhook/print-dialog';
import { useWebhookRoute } from '@/components/label-webhook/use-webhook-route';
import { useLabelMeasure } from '@/components/labels/fit';
import { LabelCell } from '@/components/labels/label-cell';
import { cellMetrics } from '@/components/labels/layout';
import { labelPngs, shareOrDownload } from '@/components/labels/png';
import { usePrintPlace } from '@/components/labels/print-place';
import { useQrContent, useQrEncoder } from '@/components/labels/qr';
import { DEFAULT_STOCK, rememberedStock, useStockText } from '@/components/labels/stock-picker';
import { useLabelStocks, useLocationAccount } from '@/components/labels/stocks';
import { LinkButton, LoadingRows, Notice, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { canShareType } from '@/lib/files';
import { useLocationName } from '@/lib/labels';
import { isPlainClick } from '@/lib/plain-click';
import { useThingCtx } from './context';

/** The preview's width on screen, in CSS pixels: the label is zoomed to it. */
const WIDTH = 260;

export default function LabelPreview() {
  const { thing, location } = useThingCtx();
  const navigate = useNavigate();
  const locationName = useLocationName()(location);
  // With a label webhook set up (every member may ask), Print sends there; else the batch builder.
  const route = useWebhookRoute(thing.locationId);
  const viaWebhook = route.configured;
  const [printing, setPrinting] = useState(false);
  const toBuilder = () =>
    void navigate({ to: '/labels', search: { loc: thing.locationId, things: thing.id } });
  const { t } = useLingui();
  const errorText = useErrorText();
  const stockText = useStockText();
  const encode = useQrEncoder();
  const qr = useQrContent();
  const place = usePrintPlace();
  const { measure } = useLabelMeasure();
  const [stockKey] = useState(rememberedStock);
  const own = useLabelStocks(useLocationAccount(thing.locationId));
  const stock = own.resolve(stockKey) ?? labelStock(DEFAULT_STOCK);
  const body: CreateLabelBatchBody = {
    locationId: thing.locationId,
    kind: 'things',
    thingIds: [thing.id],
    stock: stock.key,
    startCell: 1,
  };
  const preview = useQuery({
    // The builder's key: the stock and start cell don't change what prints.
    queryKey: [...captureKeys.labels.all, 'preview', { ...body, stock: null, startCell: null }],
    queryFn: () => captureApi.previewLabelBatch(body),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const label = preview.data?.labels[0];

  // Where the share sheet takes PNGs, they're made ahead, so a press shares in its own turn.
  const [shareable] = useState(() => canShareType('kept-label.png', 'image/png'));
  const prepared = useQuery({
    // What the QR holds is in the key, so a new choice makes new PNGs.
    queryKey: [
      'labels',
      'pngs',
      'thing',
      thing.id,
      stock.key,
      qr,
      place,
      label?.code,
      label?.name,
      label?.path,
    ],
    queryFn: () => labelPngs(stock, label ? [label] : []),
    enabled: shareable && !!label,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
  const [saving, setSaving] = useState(false);
  const download = async () => {
    if (!label) return;
    setSaving(true);
    try {
      const files = prepared.data ?? (await labelPngs(stock, [label]));
      const how = await shareOrDownload(files, t`Kept label`);
      if (how === 'downloaded') toast({ title: t`Saved the label image`, tone: 'ok' });
      if (how === 'refused')
        toast({ title: t`Couldn't save the label image. Try again.`, tone: 'danger' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  if (preview.isPending) return <LoadingRows rows={2} label={t`Loading the label`} />;
  if (preview.isError) return <Notice tone="danger">{errorText(preview.error)}</Notice>;
  if (!label)
    return (
      <p className="m-0 text-ink-2">
        <Trans>Its ID is still being made. Try again in a moment.</Trans>
      </p>
    );
  const zoom = WIDTH / ((stock.cell.w * 96) / 25.4);
  const { title } = stockText(stock);
  // The place this stock would print, left out by "Print the place". Not with a webhook: it
  // always sends the place, and the receiver's template decides (payload.ts).
  const placeLeftOut = !viaWebhook && !place && cellMetrics(stock).place && !!label.path?.trim();
  return (
    <div className="grid justify-items-start gap-3">
      <figure className="m-0 grid gap-1.5">
        <div
          // The label is paper: black on white in either theme, with the print sheet's cell.
          className="overflow-hidden rounded-md border border-line shadow-[0_8px_24px_rgba(0,0,0,.1)]"
          role="img"
          aria-label={t`The label as it prints: ${label.code}`}
        >
          <div style={{ zoom }}>
            <div style={{ inlineSize: `${stock.cell.w}mm`, blockSize: `${stock.cell.h}mm` }}>
              <LabelCell
                label={label}
                stock={stock}
                encode={encode}
                measure={measure}
                // A webhook sends the place whatever "Print the place" says: drawn as it prints.
                printPlace={viaWebhook || place}
              />
            </div>
          </div>
        </div>
        <figcaption className="grid text-small text-ink-2">
          <span>{title}</span>
          {placeLeftOut ? (
            <span data-slot="label-place-off">
              <Trans>The place is left out. Change this when you print.</Trans>
            </span>
          ) : null}
        </figcaption>
      </figure>
      <div className="flex flex-wrap gap-2">
        {viaWebhook ? (
          <Button size="small" variant="primary" onPress={() => setPrinting(true)}>
            <PrinterIcon className="size-4" />
            <Trans>Print</Trans>
          </Button>
        ) : (
          <LinkButton
            to="/labels"
            search={{ loc: thing.locationId, things: thing.id }}
            variant="primary"
            size="small"
            onClick={(e) => {
              // Pressed before the status arrived: wait for it, then go where it says.
              if (!route.pending || !isPlainClick(e)) return;
              e.preventDefault();
              route.decide(() => setPrinting(true), toBuilder);
            }}
          >
            <PrinterIcon className="size-4" />
            <Trans>Print</Trans>
          </LinkButton>
        )}
        <Button
          size="small"
          variant="secondary"
          onPress={() => void download()}
          isPending={saving || prepared.isFetching}
        >
          <ShareIcon className="size-4" />
          <Trans>Download</Trans>
        </Button>
      </div>
      {viaWebhook ? (
        <PrintToWebhookDialog
          locationId={thing.locationId}
          locationName={locationName}
          target={{ kind: 'thing', id: thing.id }}
          name={thing.name ?? ''}
          code={thing.shortCode}
          path={thing.path}
          isOpen={printing}
          onOpenChange={setPrinting}
          onPrintInBrowser={toBuilder}
        />
      ) : null}
    </div>
  );
}
