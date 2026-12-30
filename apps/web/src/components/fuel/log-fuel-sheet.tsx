/**
 * Log fuel (D28, D170, D11): a fill or a
 * charge on a vehicle. In order: when (today and now by default, on Kept's own date and time
 * pickers), the unit (L, kWh, gal, remembered per vehicle as its latest fill's), the amount,
 * full or partial, "I missed a fill-up before this one" (D170: consumption skips the gap), the
 * cost and its currency (where money shows), the station (a vendor, created inline as a station,
 * D11), the odometer (optional, checked against its neighbours and refused at entry with the
 * reason, D112, with a photo-proof slot that joins the proof strip, D195), the pump receipt and a
 * note.
 *
 * Needs a connection: a fill carries money, which the phone never holds. Saving sends
 * `POST /things/:id/fuel` with an `Idempotency-Key`, then offers Undo (D150).
 *
 * **Edit the fill (#740).** Given a saved `fill`, the same form opens filled in, and Save sends
 * only what changed (`PATCH /fuel/:id`, If-Match), with Undo; nothing changed sends nothing. The
 * cost, the station and the note can be emptied; a fill keeps its odometer reading, so that one
 * asks for a number. As in a service's Edit, the odometer's photo stays as it was. Where money is
 * hidden, so are the cost and the receipt, and neither is sent.
 */
import { type FuelUnit, newId } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { householdKeys } from '@/api/household/queries';
import { inventoryApi } from '@/api/inventory/queries';
import type { ThingMeter } from '@/api/inventory/types';
import { useFuel, vehicleKeys, vehiclesApi } from '@/api/vehicles/queries';
import type { CreateFuelBody, FuelRow, UpdateFuelBody } from '@/api/vehicles/types';
import { useOfferUndo } from '@/components/history/undo';
import { CameraIcon } from '@/components/icons';
import { useErrorText } from '@/components/page';
import { accessOf } from '@/components/schedules/access';
import { amountOf, MoneyFields, sameNumber, useReadingRefusal } from '@/components/services/fields';
import { useThingCtx } from '@/components/things/context';
import { decimalOf } from '@/components/things/form-model';
import { useLocationAccountId } from '@/components/things/pickers';
import { Sheet } from '@/components/things/sheet';
import { putFile, useUploadErrorText } from '@/components/things/upload';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { DialogFooter } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import { TimeField } from '@/components/ui/time-field';
import { toast } from '@/components/ui/toast';
import { amountText } from '@/lib/amount';
import { useOnline } from '@/lib/online';
import { useMeterUnit, useTypedNumber, useUnitSystem } from '@/lib/units';
import { useFuelUnitNames } from './labels';

const pad = (n: number) => String(n).padStart(2, '0');
/** An instant (now, unless given) as the phone's own day and time: 'YYYY-MM-DD' and 'HH:MM'. */
function nowParts(d = new Date()): { day: string; time: string } {
  return {
    day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}
/** A local day and time as the instant the API takes. */
function instantOf(day: string, time: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, d, h, min).toISOString();
}

/** The odometer a fill reads: the thing's distance meter, else its first (a generator's hours). */
export function odometerOf(meters: readonly ThingMeter[]): ThingMeter | null {
  return meters.find((m) => m.kind === 'distance') ?? meters[0] ?? null;
}

type Upload = { key: string; name: string; fileId: string | null };

export function LogFuelSheet({
  open,
  fill = null,
  onClose,
}: {
  open: boolean;
  /** A saved fill to edit (the fill's Edit, #740). */
  fill?: FuelRow | null;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <Sheet
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      title={fill ? t`Edit the fill` : t`Log fuel`}
    >
      {open ? <LogFuelForm key={fill?.id ?? 'new'} edit={fill} onClose={onClose} /> : null}
    </Sheet>
  );
}

/** A station: one of the account's stations, or a new name the server adds as one (D11). */
type Station = { id: string | null; text: string };

function StationField({
  accountId,
  current,
  value,
  onChange,
}: {
  accountId: string;
  /** The edited fill's own station, offered even when the list doesn't hold it. */
  current?: FuelRow['vendor'];
  value: Station;
  onChange: (v: Station) => void;
}) {
  const { t } = useLingui();
  const vendors = useQuery({
    queryKey: ['registry', 'vendors', accountId, { limit: 200 }],
    queryFn: () => inventoryApi.registry('vendors', accountId, { limit: 200 }),
    enabled: !!accountId,
  });
  const items = (vendors.data?.items ?? [])
    .filter((x) => x.kind === 'station')
    .map((x) => ({ id: x.id, label: x.name }));
  if (current && !items.some((i) => i.id === current.id))
    items.unshift({ id: current.id, label: current.name });
  const isNew = !value.id && value.text.trim() !== '';
  return (
    <Combobox
      label={t`Station`}
      description={
        isNew
          ? t`A new station: it's added to your vendors when you save.`
          : t`Optional. Pick one, or type a new name.`
      }
      items={items}
      allowsCustomValue
      menuTrigger="focus"
      selectedKey={value.id}
      inputValue={value.text}
      onInputChange={(text) =>
        onChange({
          id: value.id && items.find((i) => i.id === value.id)?.label === text ? value.id : null,
          text,
        })
      }
      onSelectionChange={(k) => {
        if (k === null) return;
        const id = String(k);
        onChange({ id, text: items.find((i) => i.id === id)?.label ?? '' });
      }}
      placeholder={t`Search stations`}
      emptyText={t`No match: this name is added as a new station`}
    />
  );
}

/** A photo picked and uploaded to the location, for the odometer's proof or the receipt. */
function PhotoSlot({
  label,
  replaceLabel,
  value,
  onChange,
  locationId,
}: {
  label: string;
  replaceLabel: string;
  value: Upload | null;
  onChange: (u: Upload | null) => void;
  locationId: string;
}) {
  const { t } = useLingui();
  const uploadError = useUploadErrorText();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FileTrigger
        acceptedFileTypes={['image/*']}
        onSelect={(files) => {
          const file = files?.[0];
          if (!file) return;
          const key = newId();
          onChange({ key, name: file.name, fileId: null });
          void putFile({ file, locationId }).then(
            (f) => onChange({ key, name: file.name, fileId: f.id }),
            (e: unknown) => {
              onChange(null);
              toast({
                title: t`Couldn't upload ${file.name}`,
                description: uploadError(e),
                tone: 'danger',
              });
            },
          );
        }}
      >
        <Button variant="secondary" size="small">
          <CameraIcon className="size-4" />
          {value ? replaceLabel : label}
        </Button>
      </FileTrigger>
      {value ? (
        <span className="text-small text-ink-2 [overflow-wrap:anywhere]">
          {value.fileId ? <Trans>Photo added</Trans> : <Trans>Uploading…</Trans>}
        </span>
      ) : null}
    </div>
  );
}

function LogFuelForm({ edit, onClose }: { edit: FuelRow | null; onClose: () => void }) {
  const { t } = useLingui();
  const unitOf = useMeterUnit();
  const system = useUnitSystem();
  const asTyped = useTypedNumber();
  const { thing, location, refresh } = useThingCtx();
  const access = accessOf(location);
  const accountId = useLocationAccountId(location);
  const unitNames = useFuelUnitNames();
  const errorText = useErrorText();
  const refusal = useReadingRefusal();
  const offerUndo = useOfferUndo();
  const qc = useQueryClient();
  const online = useOnline();
  const latest = useFuel(thing.id, { limit: 1 }).data?.pages[0]?.items[0];
  const meter = odometerOf(thing.meters);
  const today = nowParts().day;

  const [start] = useState(() => nowParts(edit ? new Date(edit.takenAt) : new Date()));
  const [day, setDay] = useState<string | null>(start.day);
  const [time, setTime] = useState(start.time);
  const [unitChoice, setUnit] = useState<FuelUnit | null>(edit?.unit ?? null);
  // Remembered per vehicle: its latest fill's unit, until one is picked here. The first one is in
  // the reader's units (#859).
  const unit: FuelUnit = unitChoice ?? latest?.unit ?? (system === 'imperial' ? 'gal' : 'L');
  const [amount, setAmount] = useState(() => (edit ? asTyped(edit.amount) : ''));
  const [full, setFull] = useState<'full' | 'partial'>(edit?.isFull === false ? 'partial' : 'full');
  const [missed, setMissed] = useState(edit?.missedBefore ?? false);
  const [cost, setCost] = useState(() => amountText(edit?.cost));
  const [currency, setCurrency] = useState<string | null>(
    edit?.currency ?? location.currency ?? null,
  );
  const [station, setStation] = useState<Station>({
    id: edit?.vendor?.id ?? null,
    text: edit?.vendor?.name ?? '',
  });
  const [odometer, setOdometer] = useState(() =>
    edit?.reading ? asTyped(edit.reading.value) : '',
  );
  const [proof, setProof] = useState<Upload | null>(null);
  const [receiptAtStart] = useState<Upload | null>(() =>
    edit?.receipt
      ? { key: edit.receipt.attachmentId, name: '', fileId: edit.receipt.fileId }
      : null,
  );
  const [receipt, setReceipt] = useState(receiptAtStart);
  const [note, setNote] = useState(edit?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const clear = (key: string) => setErrors(({ [key]: _, ...rest }) => rest);
  const uploading = !!(proof && !proof.fileId) || !!(receipt && !receipt.fileId);

  const save = async () => {
    const next: Record<string, string> = {};
    if (!day) next.day = t`Pick the day.`;
    else if (day > today) next.day = t`Not in the future.`;
    const a = decimalOf(amount);
    if (!a || Number(a) <= 0 || !/^\d{1,7}(\.\d{1,3})?$/.test(a))
      next.amount = t`Enter how much, like 40 or 38.5.`;
    const c = access.money ? amountOf(cost) : '';
    if (c === null) next.cost = t`Enter an amount, like 1250 or 1250.50.`;
    else if (c && !currency) next.cost = t`A price needs a currency.`;
    const odo = meter ? decimalOf(odometer) : '';
    // A fill keeps its reading: an edit can change it, not take it away.
    if (odo === null || (!odo && meter && edit?.reading))
      next.odometer = t`Enter a number, like 52340.`;
    setErrors(next);
    if (Object.keys(next).length || !day || !a) return;
    const name = station.text.trim();
    const id = edit ? edit.id : newId();
    const body: CreateFuelBody = {
      id,
      takenAt: instantOf(day, time),
      amount: a,
      unit,
      isFull: full === 'full',
      ...(missed ? { missedBefore: true } : {}),
      ...(c ? { cost: c, ...(currency ? { currency } : {}) } : {}),
      ...(station.id ? { vendor: { id: station.id } } : name ? { vendor: { name } } : {}),
      ...(odo && meter
        ? {
            reading: {
              meterId: meter.id,
              value: odo,
              ...(proof?.fileId ? { proofFileId: proof.fileId } : {}),
            },
          }
        : {}),
      ...(receipt?.fileId ? { receiptFileId: receipt.fileId } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const changes = edit ? changesOf(edit, body) : null;
    if (changes && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      let readingState: string | undefined;
      let auditEvents: readonly string[];
      if (edit && changes) {
        const r = await vehiclesApi.updateFuel(edit.id, changes, edit.rowVersion);
        // Said only of a reading this edit placed again.
        if (changes.reading || changes.takenAt) readingState = r.body.reading?.state;
        auditEvents = r.auditEvents;
      } else {
        const r = await vehiclesApi.createFuel(thing.id, body, id);
        readingState = r.body.reading?.state;
        auditEvents = r.auditEvents;
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: householdKeys.thing(thing.id) }),
        qc.invalidateQueries({ queryKey: vehicleKeys.all }),
        ...(meter ? [qc.invalidateQueries({ queryKey: ['meters', meter.id] })] : []),
        refresh(),
      ]);
      offerUndo(
        {
          title: edit ? t`Fuel changed` : t`Fuel logged`,
          ...(readingState === 'needs_review'
            ? {
                description: t`The odometer reading looks off, so it waits in your Inbox for a look.`,
              }
            : {}),
        },
        auditEvents,
      );
      onClose();
    } catch (e) {
      const why = meter ? refusal(e, meter.unit) : null;
      if (why) setErrors({ odometer: why });
      else
        toast({
          title: edit ? t`Couldn't save it` : t`Couldn't log the fuel`,
          description: errorText(e),
          tone: 'danger',
        });
    } finally {
      setBusy(false);
    }
  };

  /** An edit's PATCH body: only the fields that differ from the fill (#740). */
  const changesOf = (was: FuelRow, now: CreateFuelBody): UpdateFuelBody => {
    const out: UpdateFuelBody = {};
    // The pickers hold minutes: an untouched time keeps the fill's own seconds.
    if (day !== start.day || time !== start.time) out.takenAt = now.takenAt;
    if (!sameNumber(now.amount, was.amount)) out.amount = now.amount;
    if (now.unit !== was.unit) out.unit = now.unit;
    if (now.isFull !== was.isFull) out.isFull = now.isFull;
    if (missed !== was.missedBefore) out.missedBefore = missed;
    if (access.money) {
      if (!sameNumber(now.cost ?? '', was.cost ?? '')) out.cost = now.cost ?? null;
      if (now.currency && now.currency !== was.currency) out.currency = now.currency;
      if (now.receiptFileId && now.receiptFileId !== was.receipt?.fileId)
        out.receiptFileId = now.receiptFileId;
    }
    const name = station.text.trim();
    if (station.id ? station.id !== was.vendor?.id : name !== (was.vendor?.name ?? ''))
      out.vendor = now.vendor ?? null;
    // Its reading stays on its meter; one it didn't have goes on the meter shown.
    if (now.reading && !sameNumber(now.reading.value, was.reading?.value ?? ''))
      out.reading = was.reading ? { value: now.reading.value } : now.reading;
    if (note.trim() !== (was.note ?? '')) out.note = note.trim() || null;
    return out;
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="m-0 font-semibold text-[15px] [overflow-wrap:anywhere]">
        <bdi>{thing.name}</bdi>
      </p>
      <div className="flex flex-wrap items-start gap-3">
        <DatePicker
          label={t`Date`}
          value={day}
          maxValue={today}
          onChange={(v) => {
            setDay(v);
            clear('day');
          }}
          {...(errors.day ? { errorMessage: errors.day } : {})}
        />
        <TimeField label={t`Time`} value={time} onChange={setTime} />
      </div>

      <Segmented<FuelUnit>
        label={t`Unit`}
        value={unit}
        onChange={setUnit}
        options={(['L', 'kWh', 'gal'] as const).map((u) => ({ id: u, label: unitNames[u] }))}
      />
      <TextField
        label={t`Amount, ${unitNames[unit]}`}
        value={amount}
        onChange={(v) => {
          setAmount(v);
          clear('amount');
        }}
        inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
        {...(errors.amount ? { errorMessage: errors.amount, isInvalid: true } : {})}
      />
      <Segmented<'full' | 'partial'>
        label={unit === 'kWh' ? t`Charge` : t`Fill`}
        value={full}
        onChange={setFull}
        options={[
          { id: 'full', label: unit === 'kWh' ? t`To full` : t`Full tank` },
          { id: 'partial', label: t`Partial` },
        ]}
        description={
          full === 'partial'
            ? t`Consumption is measured from one full fill to the next; this one counts in the next full's.`
            : undefined
        }
      />
      <div className="grid gap-1">
        <Switch isSelected={missed} onChange={setMissed}>
          <Trans>I missed a fill-up before this one</Trans>
        </Switch>
        <p className="m-0 text-small text-ink-2">
          <Trans>Consumption skips the gap, so it stays right.</Trans>
        </p>
      </div>

      {access.money ? (
        <MoneyFields
          label={t`Cost`}
          amount={cost}
          onAmount={(v) => {
            setCost(v);
            clear('cost');
          }}
          currency={currency}
          onCurrency={setCurrency}
          error={errors.cost}
        />
      ) : null}

      <StationField
        accountId={accountId}
        current={edit?.vendor}
        value={station}
        onChange={setStation}
      />

      {meter ? (
        <div className="grid gap-2">
          <TextField
            label={t`Odometer, ${unitOf(meter.unit)}`}
            // Not optional on a fill that has its reading.
            {...(edit?.reading
              ? {}
              : { description: t`Optional. Checked against the readings before and after it.` })}
            value={odometer}
            onChange={(v) => {
              setOdometer(v);
              clear('odometer');
            }}
            inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
            {...(errors.odometer ? { errorMessage: errors.odometer, isInvalid: true } : {})}
          />
          {/* An edit changes the reading's value only; its photo stays as it was. */}
          {edit ? null : (
            <PhotoSlot
              label={t`Photo of the odometer`}
              replaceLabel={t`Replace the photo`}
              value={proof}
              onChange={setProof}
              locationId={location.id}
            />
          )}
        </div>
      ) : null}

      {edit && !access.money ? null : (
        <PhotoSlot
          label={t`Pump receipt`}
          replaceLabel={t`Replace the receipt`}
          value={receipt}
          // A failed upload leaves the receipt the fill had.
          onChange={(u) => setReceipt(u ?? receiptAtStart)}
          locationId={location.id}
        />
      )}

      <TextField label={t`Note`} value={note} onChange={setNote} inputProps={{ dir: 'auto' }} />

      {!online ? (
        <p className="m-0 text-small text-ink-2">
          <Trans>Needs a connection: it has money. A reading alone can be logged offline.</Trans>
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" isPending={busy} isDisabled={!online || uploading}>
          <Trans>Save</Trans>
        </Button>
      </DialogFooter>
    </form>
  );
}
