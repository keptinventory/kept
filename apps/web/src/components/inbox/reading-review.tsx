/**
 * A reading that doesn't fit (D52, D112): "52,340 km is lower than 53,100 on
 * 12 Oct", checked against its neighbours and sent here rather than rejected. Keep it (`a`), Edit
 * (`e`) the value, Discard (`d`), or record that the meter was replaced, with the old meter's last
 * reading as the offset, so the later readings are valid.
 *
 * #385: when AI read the photo's unit and it isn't the odometer's (a dashboard in miles on an
 * odometer in km, or the other way round), the card says so, with the value in the odometer's unit
 * and a button to use it. Nothing is converted until the person chooses.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { captureApi } from '@/api/capture/queries';
import type { InboxReadingBody } from '@/api/capture/types';
import { Pill } from '@/components/page';
import { PathText } from '@/components/places/rows';
import { readingValueOf } from '@/components/readings/reading-field';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { useFormat } from '@/lib/format';
import { useMeterUnit, useTypedNumber } from '@/lib/units';
import { cn } from '@/lib/utils';
import { useInboxRun } from './actions';
import type { ItemProps } from './item-card';
import { OverflowActions } from './overflow-actions';
import { BlockedReason, ItemShell, useItemKeys } from './shell';

export function ReadingReview({ item, current, blocked }: ItemProps) {
  const { t } = useLingui();
  const fmt = useFormat();
  const unitOf = useMeterUnit();
  const typed = useTypedNumber();
  const { run, busy } = useInboxRun();
  const [mode, setMode] = useState<'view' | 'edit' | 'replaced'>('view');
  // Shown and read in the reader's format (#677): "52340,5" in German.
  const [value, setValue] = useState(() => typed(item.reading?.value ?? ''));
  const [offset, setOffset] = useState('');
  const r = item.reading;

  const send = (body: InboxReadingBody, done: string) =>
    void run(() => captureApi.inboxReading(item.id, body, item.rowVersion), { done }).then(
      (res) => {
        if (res) setMode('view');
      },
    );
  const keep = () => !blocked && send({ action: 'keep' }, t`Kept the reading`);
  const discard = () => !blocked && send({ action: 'discard' }, t`Discarded the reading`);
  useItemKeys(item.id, {
    accept: keep,
    edit: () => !blocked && setMode('edit'),
    drop: discard,
  });
  if (!r) return null;

  const unit = unitOf(r.meter.unit);
  const num = (v: string) => fmt.num(Number(v));
  // #385: the photo's unit, when it is the other distance unit.
  const meterUnit = r.meter.unit.trim().toLowerCase();
  const seen =
    (r.unitSeen === 'km' || r.unitSeen === 'mi') &&
    (meterUnit === 'km' || meterUnit === 'mi') &&
    r.unitSeen !== meterUnit
      ? r.unitSeen
      : null;
  const converted = seen ? inUnit(r.value, meterUnit) : null;
  const seenUnit = seen ? unitOf(seen) : '';
  const thingName = item.thing?.name ?? r.meter.label ?? t`Meter`;
  const meterName = r.meter.label ?? t`reading`;
  const before = r.neighbours.before;
  const after = r.neighbours.after;
  const summary =
    r.reason === 'lower_than_previous' && before
      ? t`${num(r.value)} ${unit} is lower than ${num(before.value)} on ${fmt.day(before.takenAt)}`
      : r.reason === 'higher_than_next' && after
        ? t`${num(r.value)} ${unit} is higher than ${num(after.value)} on ${fmt.day(after.takenAt)}`
        : t`${num(r.value)} ${unit} doesn't fit the readings around it`;
  const edited = readingValueOf(value);
  const offsetRead = readingValueOf(offset);
  const valid = !!edited;
  const offsetValid = !!offsetRead;

  return (
    <ItemShell
      item={item}
      label={t`${thingName}, ${meterName}`}
      current={current}
      photo={r.proofThumbUrl ? { fileId: '', thumbUrl: r.proofThumbUrl } : undefined}
      title={
        <Trans>
          <bdi>{thingName}</bdi>, {meterName}
        </Trans>
      }
      meta={
        <>
          {item.thing?.path.length ? <PathText path={item.thing.path} /> : null}
          <Pill tone="warn">
            <Trans>Reading doesn't fit</Trans>
          </Pill>
        </>
      }
      actions={
        mode === 'view' ? (
          <>
            <Button size="small" isDisabled={!!blocked} isPending={busy} onPress={keep}>
              <Trans>Keep it</Trans>
            </Button>
            <Button
              size="small"
              variant="secondary"
              isDisabled={!!blocked}
              onPress={() => setMode('edit')}
            >
              <Trans>Fix the reading</Trans>
            </Button>
            <OverflowActions
              title={t`${thingName}, ${meterName}`}
              isDisabled={!!blocked}
              actions={[
                { id: 'replaced', label: t`Meter replaced`, onAction: () => setMode('replaced') },
                { id: 'discard', label: t`Discard`, keys: 'D', danger: true, onAction: discard },
              ]}
            />
            <BlockedReason reason={blocked} />
          </>
        ) : null
      }
    >
      {seen && converted ? (
        <div className="grid gap-2 rounded-[10px] border border-warn p-3" role="note">
          <p className="m-0 text-[15px] text-ink">
            <Trans>
              The photo shows {seenUnit}, and this odometer counts {unit}. {num(r.value)} {seenUnit}{' '}
              is {num(converted)} {unit}.
            </Trans>
          </p>
          {mode === 'view' ? (
            <div>
              <Button
                size="small"
                isDisabled={!!blocked}
                isPending={busy}
                onPress={() => send({ action: 'edit', value: converted }, t`Fixed the reading`)}
              >
                <Trans>
                  Use {num(converted)} {unit}
                </Trans>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <p className="m-0 text-[15px] text-ink">{summary}</p>
      <ol aria-label={t`Readings around it`} className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {[
          before ? { ...before, bad: false } : null,
          { value: r.value, takenAt: r.takenAt, bad: true },
          after ? { ...after, bad: false } : null,
        ]
          .filter((x): x is { value: string; takenAt: string; bad: boolean } => !!x)
          .map((x) => (
            <li
              key={`${x.takenAt}-${x.value}`}
              className={cn(
                'grid gap-0.5 rounded-lg border px-2.5 py-2 text-small',
                x.bad ? 'border-warn text-ink' : 'border-line text-ink-2',
              )}
            >
              <span>{fmt.day(x.takenAt)}</span>
              <b className="font-semibold text-[15px] tabular-nums">
                {num(x.value)} {unit}
              </b>
              {x.bad ? (
                <span className="sr-only">
                  <Trans>(this one)</Trans>
                </span>
              ) : null}
            </li>
          ))}
      </ol>
      {mode === 'edit' ? (
        <form
          className="grid gap-3 rounded-[10px] border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (edited) send({ action: 'edit', value: edited }, t`Fixed the reading`);
          }}
        >
          <TextField
            label={t`Reading (${unit})`}
            value={value}
            onChange={setValue}
            inputMode="decimal"
            autoFocus
            {...(valid ? {} : { errorMessage: t`A number, like 52340.` })}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="small" isPending={busy} isDisabled={!valid}>
              <Trans>Save</Trans>
            </Button>
            <Button size="small" variant="secondary" onPress={() => setMode('view')}>
              <Trans>Cancel</Trans>
            </Button>
          </div>
        </form>
      ) : null}
      {mode === 'replaced' ? (
        <form
          className="grid gap-3 rounded-[10px] border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (offsetRead)
              send(
                { action: 'meter_replaced', offset: offsetRead, takenAt: r.takenAt },
                t`Recorded the new meter`,
              );
          }}
        >
          <TextField
            label={t`The old meter's last reading (${unit})`}
            description={t`Later readings count on from it, so this one fits.`}
            value={offset}
            onChange={setOffset}
            inputMode="decimal"
            autoFocus
            {...(offset && !offsetValid ? { errorMessage: t`A number, like 53100.` } : {})}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="small" isPending={busy} isDisabled={!offsetValid}>
              <Trans>Record the new meter</Trans>
            </Button>
            <Button size="small" variant="secondary" onPress={() => setMode('view')}>
              <Trans>Cancel</Trans>
            </Button>
          </div>
        </form>
      ) : null}
    </ItemShell>
  );
}

/** A distance read in the other unit, in `to` (km or mi), to the thousandth, as the server
 * converts (1 mi = 1.609344 km); a plain decimal string the reading's Edit takes. */
function inUnit(value: string, to: string): string {
  const v = Number(value);
  const out = to === 'km' ? v * 1.609344 : v / 1.609344;
  return String(Math.round(out * 1000) / 1000);
}
