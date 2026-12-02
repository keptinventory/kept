/**
 * A printer profile's form (#389): its name, how far to move the print across and down, and,
 * if it needs it, how much to scale it. The figures come from the test page: printed on plain
 * paper and held against a label sheet in front of a light, it shows how far the crosshairs sit
 * from the labels' centres, and its rulers how long 100 mm prints.
 */
import { CALIBRATION_LIMITS } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { type FormEvent, useState } from 'react';
import type { PrinterProfileBody } from '@/api/capture/types';
import { Notice } from '@/components/page';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { useLengths } from '@/lib/units';
import { FigureField, showFigure } from './number-input';

export type PrinterDraft = {
  name: string;
  offsetX: number | null;
  offsetY: number | null;
  scaleX: number | null;
  scaleY: number | null;
};

export const EMPTY_PRINTER: PrinterDraft = {
  name: '',
  offsetX: 0,
  offsetY: 0,
  scaleX: 100,
  scaleY: 100,
};

const { offset, scaleMin, scaleMax } = CALIBRATION_LIMITS;

/** The draft as a body, or null while a figure is missing or out of range. */
export function printerOfDraft(d: PrinterDraft): PrinterProfileBody | null {
  const { offsetX: ox, offsetY: oy, scaleX: sx, scaleY: sy } = d;
  const ok = (v: number | null, min: number, max: number): v is number =>
    v !== null && Number.isFinite(v) && v >= min && v <= max;
  if (!d.name.trim()) return null;
  if (!ok(ox, -offset, offset) || !ok(oy, -offset, offset)) return null;
  if (!ok(sx, scaleMin, scaleMax) || !ok(sy, scaleMin, scaleMax)) return null;
  return { name: d.name.trim(), offsetX: ox, offsetY: oy, scaleX: sx, scaleY: sy };
}

export function PrinterEditor({
  initial,
  onSave,
  onCancel,
  saving,
  error,
}: {
  initial: PrinterDraft;
  onSave: (body: PrinterProfileBody) => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}) {
  const { t } = useLingui();
  const { tag, imperial } = useLengths();
  const [d, setD] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<PrinterDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const unit = imperial ? t`in` : t`mm`;
  const most = `${showFigure(offset, tag, 'mm', imperial)} ${unit}`;
  const low = showFigure(scaleMin, tag, 'percent', false);
  const high = showFigure(scaleMax, tag, 'percent', false);

  const offsetError = (v: number | null) =>
    tried && !(v !== null && Number.isFinite(v) && Math.abs(v) <= offset)
      ? t`From −${most} to ${most}.`
      : undefined;
  const scaleError = (v: number | null) =>
    tried && !(v !== null && Number.isFinite(v) && v >= scaleMin && v <= scaleMax)
      ? t`From ${low} to ${high} %.`
      : undefined;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const body = printerOfDraft(d);
    if (body) onSave(body);
  };

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4">
      <TextField
        label={t`Name`}
        description={t`The printer, as the household knows it.`}
        value={d.name}
        onChange={(name) => set({ name })}
        isRequired
        maxLength={80}
        isInvalid={tried && !d.name.trim()}
        errorMessage={tried && !d.name.trim() ? t`Give it a name.` : undefined}
      />
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Print the test page on plain paper, hold it against a label sheet in front of a light, and
          see how far the crosshairs sit from the middle of the labels. If they print 1 mm too far
          right, move the print −1 mm across.
        </Trans>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <FigureField
          label={t`Move across`}
          description={t`More moves it right.`}
          signed
          unit={unit}
          value={d.offsetX}
          onChange={(offsetX) => set({ offsetX })}
          error={offsetError(d.offsetX)}
        />
        <FigureField
          label={t`Move down`}
          description={t`More moves it down.`}
          signed
          unit={unit}
          value={d.offsetY}
          onChange={(offsetY) => set({ offsetY })}
          error={offsetError(d.offsetY)}
        />
        <FigureField
          label={t`Scale across`}
          kind="percent"
          unit="%"
          value={d.scaleX}
          onChange={(scaleX) => set({ scaleX })}
          error={scaleError(d.scaleX)}
        />
        <FigureField
          label={t`Scale down`}
          kind="percent"
          unit="%"
          value={d.scaleY}
          onChange={(scaleY) => set({ scaleY })}
          error={scaleError(d.scaleY)}
        />
      </div>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Leave the scale at 100 % unless the test page's 100 mm ruler measures otherwise: if it
          measures 99 mm, enter 101 %.
        </Trans>
      </p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" isPending={saving}>
          <Trans>Save</Trans>
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          <Trans>Cancel</Trans>
        </Button>
      </div>
    </form>
  );
}
