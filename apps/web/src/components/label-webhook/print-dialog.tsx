/**
 * Print a label to the location's webhook (kept#624): a small sheet over the page, from the
 * bottom on a phone and a centred dialog from `md` up (the app's `Sheet`). It says what is
 * printed (name, code, where it is), asks for the copies (1 to 99), and sends.
 *
 * The send is `usePrintLabel`, so one click is one Idempotency-Key and a second click while it
 * runs does nothing; the button is locked and says "Sending…" besides. A success closes the sheet
 * and says so in a toast; a failure keeps the sheet open with Kept's words for what went wrong
 * (never the receiver's own answer, never its address) and "Try again". "Print in browser instead"
 * hands over to the caller's older way (the batch builder).
 *
 * The sheet only needs `labels.use`. Whether a webhook exists is the caller's question
 * (`useLabelWebhookStatus`, which every member may ask), not the settings'.
 */
import { LABEL_WEBHOOK_MAX_COPIES } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Fragment, useEffect, useState } from 'react';
import {
  Button as AriaButton,
  Group,
  I18nProvider,
  Input,
  Label,
  NumberField,
} from 'react-aria-components';
import { isApiError } from '@/api/client';
import { useInvalidateThing } from '@/api/inventory/thing-api';
import type { PathStep } from '@/api/inventory/types';
import { printFailure, usePrintLabel } from '@/api/label-webhook/queries';
import { ChevronEndIcon } from '@/components/icons';
import { IdChip } from '@/components/id-chip';
import { markJustPrinted } from '@/components/labels/just-printed';
import { useErrorText } from '@/components/page';
import { useInvalidateBrowse } from '@/components/places/api';
import { usePlaceName } from '@/components/places/labels';
import { Sheet } from '@/components/things/sheet';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { formatLocale, usePrefs } from '@/lib/prefs';
import { useReasonWords } from './words';

export type PrintTarget = { kind: 'thing' | 'place'; id: string };

const step =
  'grid size-11 cursor-pointer place-items-center rounded-[10px] text-[20px] text-ink outline-none transition-colors data-disabled:cursor-default data-disabled:text-ink-3 data-focus-visible:outline-2 data-focus-visible:outline-info data-pressed:bg-sunken [@media(hover:hover)]:data-hovered:bg-sunken';

/** What to say when a print did not go: a title and the sentence under it. */
function useFailureText() {
  const { t } = useLingui();
  const errorText = useErrorText();
  const reasonWords = useReasonWords();
  return (e: unknown): { title: string; body: string } => {
    if (isApiError(e) && (e.code === 'label_code_pending' || e.serverCode === 'label_code_pending'))
      return {
        title: t`The label wasn't sent`,
        body: t`Its ID is still being made. Try again in a moment.`,
      };
    if (isApiError(e) && (e.code === 'webhook_failed' || e.serverCode === 'webhook_failed'))
      return {
        title: t`The printer didn't take the label`,
        body: reasonWords(printFailure(e.details)?.reason),
      };
    return { title: t`The label wasn't sent`, body: errorText(e) };
  };
}

export function PrintToWebhookDialog({
  locationId,
  locationName,
  target,
  name,
  code,
  path,
  isOpen,
  onOpenChange,
  onPrintInBrowser,
}: {
  locationId: string;
  /** The first step of the "where": the location's name. */
  locationName?: string;
  target: PrintTarget;
  /** The name of what is printed (a place's, a thing's, a container's). */
  name: string;
  /** Its short ID, shown beside the name. */
  code?: string | null;
  /** The places and containers above it, outermost first. */
  path?: PathStep[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** The batch builder's way, offered under the button. */
  onPrintInBrowser: () => void;
}) {
  const { t } = useLingui();
  const failureText = useFailureText();
  const invalidateThing = useInvalidateThing();
  const invalidateBrowse = useInvalidateBrowse();
  const print = usePrintLabel(locationId, {
    // Here, not in a `mutate` call: it has to happen when the sheet was closed while sending.
    onSuccess: (_result, sent) => {
      // Kept now holds the label as printed: its page and lists show the amber tape.
      markJustPrinted([code]);
      if (target.kind === 'thing') void invalidateThing(target.id);
      void invalidateBrowse();
      toast({
        title: plural(sent.copies ?? 1, {
          one: '# label sent to the printer',
          other: '# labels sent to the printer',
        }),
        tone: 'ok',
      });
      onOpenChange(false);
    },
  });
  const [copies, setCopies] = useState(1);
  const { reset } = print;

  // Each opening starts fresh: one copy, no old failure.
  useEffect(() => {
    if (isOpen) {
      setCopies(1);
      reset();
    }
  }, [isOpen, reset]);

  const send = () => print.mutate({ target: { kind: target.kind, id: target.id }, copies });

  const failure = print.isError ? failureText(print.error) : null;
  const pending = print.isPending;
  const { locale, digits, region } = usePrefs();

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t`Print label`}
      className="data-entering:animate-[kept-sheet-in_200ms_cubic-bezier(0.23,1,0.32,1)] data-exiting:animate-[kept-sheet-out_150ms_ease-out_forwards]"
    >
      <div className="grid gap-3">
        <What name={name} code={code ?? null} path={path ?? []} locationName={locationName} />
        <p className="m-0 flex items-center gap-2 text-small text-ink-2">
          <span aria-hidden="true" className="size-2 flex-none rounded-full bg-ok" />
          <Trans>To the printer</Trans>
        </p>
        {/* The field formats its own digits: follow the person's digit setting like the rest. */}
        <I18nProvider locale={formatLocale(locale, digits, region)}>
          <NumberField
            value={copies}
            minValue={1}
            maxValue={LABEL_WEBHOOK_MAX_COPIES}
            step={1}
            isDisabled={pending}
            onChange={(n) => setCopies(Number.isFinite(n) ? Math.round(n) : 1)}
            className="flex items-center justify-between gap-3"
          >
            <Label className="text-[14px] font-semibold text-ink">
              <Trans>Copies</Trans>
            </Label>
            <Group className="inline-flex items-center rounded-[10px] border border-line bg-surface">
              <AriaButton slot="decrement" aria-label={t`Fewer`} className={step}>
                −
              </AriaButton>
              <Input className="w-12 bg-transparent text-center text-[16px] font-bold tabular-nums text-ink outline-none" />
              <AriaButton slot="increment" aria-label={t`More`} className={step}>
                +
              </AriaButton>
            </Group>
          </NumberField>
        </I18nProvider>
        {failure ? (
          <div
            role="alert"
            className="grid gap-1 rounded-[10px] border border-danger/45 bg-danger/10 px-3 py-2.5"
          >
            <b className="text-small text-danger">{failure.title}</b>
            <span className="text-small text-ink-2">{failure.body}</span>
          </div>
        ) : null}
        {/* The button first in the DOM, so Tab goes the way the eye does on a phone, where it sits
            above the link (flex-col). From md up the row is reversed: the link is on the left and
            the button on the right, and Tab reaches the button first (the main action, as in the
            other dialogs). */}
        <div className="flex flex-col gap-1 md:flex-row-reverse md:items-center md:justify-between">
          <Button
            variant="primary"
            isPending={pending}
            onPress={send}
            className="min-h-11 w-full transition-[color,background-color,filter,transform] duration-150 ease-out data-pressed:scale-[0.97] md:w-auto md:min-w-28"
          >
            {pending ? (
              <Trans>Sending…</Trans>
            ) : failure ? (
              <Trans>Try again</Trans>
            ) : (
              <Trans>Print</Trans>
            )}
          </Button>
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onPrintInBrowser();
            }}
            className="min-h-11 cursor-pointer self-center md:self-auto rounded-sm bg-transparent px-1 text-small text-ink-2 underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-info [@media(hover:hover)]:hover:text-ink"
          >
            <Trans>Print in browser instead</Trans>
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** What is printed: its name and code, and where it is. Names are user text: never cut, bidi-isolated. */
function What({
  name,
  code,
  path,
  locationName,
}: {
  name: string;
  code: string | null;
  path: PathStep[];
  locationName: string | undefined;
}) {
  const placeName = usePlaceName();
  const steps = [...(locationName ? [locationName] : []), ...path.map((p) => placeName(p))];
  return (
    <div className="grid gap-1 rounded-[10px] bg-sunken px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className="min-w-0 text-[14.5px] [overflow-wrap:anywhere]">
          <bdi>{name}</bdi>
        </b>
        <IdChip code={code} variant="quiet" />
      </div>
      {steps.length > 0 ? (
        <p className="m-0 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-small text-ink-3">
          {steps.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a path can repeat a name; the order is its identity
            <Fragment key={i}>
              {i > 0 ? <ChevronEndIcon aria-hidden="true" className="size-3" /> : null}
              <bdi className="[overflow-wrap:anywhere]">{s}</bdi>
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}
