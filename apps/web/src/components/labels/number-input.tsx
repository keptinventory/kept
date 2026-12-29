/**
 * A sheet template's and a printer's figures (#389): millimetres, or inches when the person's
 * Units setting is imperial (#385), a per cent, or a whole count. The value is always kept in
 * millimetres (or per cent, or the count); only what is shown and typed follows the setting.
 * Typing is read by @kept/shared's `readLength` (Western and Eastern Arabic digits, ".", "," or
 * "٫" as the decimal mark); an offset may start with a minus. What isn't a number is NaN for the
 * caller to say so, never changed into another figure (the 1.14.4 review's rule). Arrow keys step.
 */
import { readLength } from '@kept/shared';
import { Group, Input, TextField } from 'react-aria-components';
import { Description, FieldError, inputClass, Label } from '@/components/ui/field';
import { useTypedNumber } from '@/components/ui/typed-number';
import { useLengths } from '@/lib/units';
import { cn } from '@/lib/utils';

export type NumberKind = 'mm' | 'percent' | 'count';

const MM_PER_INCH = 25.4;

/** Typed text as a value in `kind`'s stored unit; null when empty, false when not a number. */
export function readFigure(
  text: string,
  tag: string,
  kind: NumberKind,
  imperial: boolean,
  signed: boolean,
): number | null | false {
  let s = text.trim();
  let sign = 1;
  if (signed && /^[-−‐–]/.test(s)) {
    sign = -1;
    s = s.slice(1);
  }
  const v = readLength(s, tag, null, { whole: kind === 'count' });
  if (v === null || v === false) return v === null && sign === -1 ? false : v;
  const n = sign * v;
  return kind === 'mm' && imperial ? n * MM_PER_INCH : n;
}

/** A stored value as the field shows it. */
export function showFigure(value: number, tag: string, kind: NumberKind, imperial: boolean) {
  const inches = kind === 'mm' && imperial;
  const shown = inches ? value / MM_PER_INCH : value;
  return new Intl.NumberFormat(tag, {
    maximumFractionDigits: kind === 'count' ? 0 : inches ? 3 : 2,
    useGrouping: false,
  }).format(shown);
}

export function FigureField({
  label,
  value,
  onChange,
  kind = 'mm',
  signed = false,
  description,
  error,
  unit,
}: {
  label: string;
  /** Stored value; null for empty, NaN for what didn't read. */
  value: number | null;
  onChange: (value: number | null) => void;
  kind?: NumberKind;
  signed?: boolean;
  description?: string;
  error?: string;
  /** The unit shown after the field ("mm", "in", "%"); none for a count. */
  unit?: string;
}) {
  const { tag, imperial } = useLengths();
  const stepSize = kind === 'count' ? 1 : kind === 'mm' && imperial ? 0.254 : 0.1;
  const field = useTypedNumber({
    value,
    show: (v) => showFigure(v, tag, kind, imperial),
    read: (text) => readFigure(text, tag, kind, imperial, signed),
    onCommit: (v) => onChange(v === false ? Number.NaN : v),
    step: (from, dir) => {
      const next = Math.round(((from ?? 0) + dir * stepSize) * 1000) / 1000;
      return !signed && next < 0 ? null : next;
    },
  });
  return (
    <TextField
      className="grid min-w-0 content-start gap-1"
      value={field.text}
      onChange={field.onChange}
      onBlur={field.onBlur}
      onKeyDown={field.onKeyDown}
      isInvalid={!!error}
      autoComplete="off"
    >
      <Label>{label}</Label>
      <Group className="flex min-w-0 items-center gap-1.5">
        <Input
          className={cn(inputClass, 'min-w-0 tabular-nums')}
          dir="ltr"
          inputMode={signed ? 'text' : 'decimal'}
          spellCheck={false}
        />
        {unit ? <span className="shrink-0 text-small text-ink-2">{unit}</span> : null}
      </Group>
      {description ? <Description>{description}</Description> : null}
      <FieldError>{error}</FieldError>
    </TextField>
  );
}
