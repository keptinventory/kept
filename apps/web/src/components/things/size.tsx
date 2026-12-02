/**
 * Real sizes (#484; packages/shared sizes.ts): a thing's outside and inside, a place's inside and
 * furniture's outside, shown and typed in the reader's units (Settings → Units), stored in whole
 * millimetres. One sheet for both: three fields a box, width, depth and height, all three or none
 * ("Give all three, or none."), each Change one Undo.
 *
 * And the plain answer when a thing goes somewhere with a size: "Fits", "Fits turned", or "Too
 * wide by 4 cm" (each side that is too big, by how much, for the way round that comes closest).
 * Never laid on its side; never blocking: a soft box squashes, a lid comes off.
 */
import {
  type Box,
  type FitAnswer,
  fitOf,
  formatBox,
  formatOver,
  formatSide,
  fromUnits,
  readLength,
  SIZE_MM,
  type Size,
  sizeUnit,
  toUnits,
} from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { inventoryApi, inventoryKeys } from '@/api/inventory/queries';
import type { MoveTarget } from '@/api/inventory/types';
import { Notice, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { TextField } from '@/components/ui/text-field';
import { useOnline } from '@/lib/online';
import { usePrefs } from '@/lib/prefs';
import { useLengths } from '@/lib/units';
import { Sheet } from './sheet';

/** Sizes and answers in the reader's units and digits. */
export function useSizeText() {
  const { t } = useLingui();
  const { tag, system } = useLengths();
  const { locale } = usePrefs();
  return {
    /** "33 × 39 × 33 cm". */
    box: (b: Box) => formatBox(b, tag, system),
    /** "Fits", "Fits turned", "Too wide by 4 cm and too high by 2 cm". */
    fit: (a: FitAnswer): string => {
      if (a.fits) return a.turned ? t`Fits turned` : t`Fits`;
      const len = (mm: number) => formatOver(mm, tag, system);
      // The first side starts the sentence; the others follow it, joined by the language's "and".
      const parts: string[] = [];
      const side = (
        mm: number | undefined,
        first: (by: string) => string,
        then: (by: string) => string,
      ) => {
        if (mm === undefined) return;
        const by = len(mm);
        parts.push(parts.length === 0 ? first(by) : then(by));
      };
      side(
        a.over.w,
        (by) => t`Too wide by ${by}`,
        (by) =>
          t({
            message: `too wide by ${by}`,
            comment: 'After another side: Too deep by 1 cm and too wide by 4 cm',
          }),
      );
      side(
        a.over.d,
        (by) => t`Too deep by ${by}`,
        (by) =>
          t({
            message: `too deep by ${by}`,
            comment: 'After another side: Too wide by 4 cm and too deep by 1 cm',
          }),
      );
      side(
        a.over.h,
        (by) => t`Too high by ${by}`,
        (by) =>
          t({
            message: `too high by ${by}`,
            comment: 'After another side: Too wide by 4 cm and too high by 2 cm',
          }),
      );
      return new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts);
    },
  };
}

/** The answer as a quiet line: green when it fits, amber when it doesn't. */
export function FitLine({ answer, className }: { answer: FitAnswer; className?: string }) {
  const text = useSizeText();
  return (
    <span
      className={`text-[12.5px] ${answer.fits ? 'text-ok' : 'text-warn'} ${className ?? ''}`}
      data-fit={answer.fits ? 'fits' : 'no'}
    >
      {text.fit(answer)}
    </span>
  );
}

type Which = 'outside' | 'inside';
type Texts = { w: string; d: string; h: string };
const SIDES = ['w', 'd', 'h'] as const;

/** A box's fields as typed, or `{}` for none. */
function textsOf(b: Box | undefined, system: 'metric' | 'imperial', tag: string): Texts {
  if (!b) return { w: '', d: '', h: '' };
  const f = new Intl.NumberFormat(tag, { maximumFractionDigits: 2, useGrouping: false });
  return {
    w: f.format(toUnits(b.w, system)),
    d: f.format(toUnits(b.d, system)),
    h: f.format(toUnits(b.h, system)),
  };
}

type Read = { box: Box | null; problem: 'partial' | 'number' | 'range' | null };

/** What three fields say: a box, none, or why not. */
function readBox(
  texts: Texts,
  tag: string,
  system: 'metric' | 'imperial',
): Read & { bad: Set<string> } {
  const bad = new Set<string>();
  const empty = SIDES.filter((s) => texts[s].trim() === '');
  if (empty.length === 3) return { box: null, problem: null, bad };
  if (empty.length > 0) {
    for (const s of empty) bad.add(s);
    return { box: null, problem: 'partial', bad };
  }
  const out: Partial<Box> = {};
  let problem: Read['problem'] = null;
  for (const s of SIDES) {
    const v = readLength(texts[s], tag, sizeUnit(system));
    if (typeof v !== 'number') {
      bad.add(s);
      problem = 'number';
      continue;
    }
    const mm = fromUnits(v, system);
    if (mm < SIZE_MM.min || mm > SIZE_MM.max) {
      bad.add(s);
      problem = problem ?? 'range';
      continue;
    }
    out[s] = mm;
  }
  return problem ? { box: null, problem, bad } : { box: out as Box, problem: null, bad };
}

export type SizeSheetProps = {
  title: string;
  value: Size | null;
  /** The boxes asked for, in order: a thing's outside then inside, a place's inside, … */
  boxes: readonly { which: Which; label: string; description: string }[];
  onSave: (size: Size | null) => Promise<void>;
  onClose: () => void;
};

/** Size: three fields a box, in the reader's units; Save sends the whole size. */
export function SizeSheet({ title, value, boxes, onSave, onClose }: SizeSheetProps) {
  const { t } = useLingui();
  const online = useOnline();
  const errorText = useErrorText();
  const { tag, system } = useLengths();
  const [texts, setTexts] = useState<Record<Which, Texts>>(() => ({
    outside: textsOf(value?.outside, system, tag),
    inside: textsOf(value?.inside, system, tag),
  }));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const read = Object.fromEntries(
    boxes.map((b) => [b.which, readBox(texts[b.which], tag, system)]),
  ) as Partial<Record<Which, ReturnType<typeof readBox>>>;
  const anyProblem = boxes.some((b) => read[b.which]?.problem);
  const max = formatSide(SIZE_MM.max, tag, system);
  const unitWord = system === 'imperial' ? t`In inches.` : t`In centimetres.`;
  const problemText = (p: Read['problem']) =>
    p === 'partial'
      ? t`Give all three, or none.`
      : p === 'number'
        ? t`Enter a number.`
        : p === 'range'
          ? t`Enter a number above 0, up to ${max}.`
          : undefined;

  const save = async () => {
    setTried(true);
    if (anyProblem) return;
    const next: Size = {};
    // A box the sheet doesn't show, or one nobody touched, is kept as it was: shown in inches to
    // the quarter and read back, 335 mm would come back as 337.
    for (const which of ['outside', 'inside'] as const) {
      const shown = boxes.some((b) => b.which === which);
      const start = textsOf(value?.[which], system, tag);
      const untouched = SIDES.every((s) => texts[which][s] === start[s]);
      const box = shown && !untouched ? read[which]?.box : value?.[which];
      if (box) next[which] = box;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(next.outside || next.inside ? next : null);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const labels = { w: t`Width`, d: t`Depth`, h: t`Height` };
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={title}>
      {({ close }) => (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p className="m-0 text-small text-ink-3">{unitWord}</p>
          {boxes.map((b) => {
            const r = read[b.which];
            const shown = tried || r?.problem === 'number' || r?.problem === 'range';
            return (
              <fieldset key={b.which} className="m-0 grid gap-2 border-0 p-0">
                <legend className="mb-1 p-0 text-small font-semibold text-ink">{b.label}</legend>
                <p className="m-0 text-small text-ink-3">{b.description}</p>
                <div className="grid grid-cols-3 gap-2">
                  {SIDES.map((s) => (
                    <TextField
                      key={s}
                      label={labels[s]}
                      value={texts[b.which][s]}
                      onChange={(v) =>
                        setTexts((cur) => ({ ...cur, [b.which]: { ...cur[b.which], [s]: v } }))
                      }
                      isInvalid={shown && !!r?.bad.has(s)}
                      inputProps={{ inputMode: 'decimal', autoComplete: 'off' }}
                    />
                  ))}
                </div>
                {shown && r?.problem ? (
                  <p role="alert" className="m-0 text-small text-danger">
                    {problemText(r.problem)}
                  </p>
                ) : null}
              </fieldset>
            );
          })}
          {error ? <Notice tone="danger">{errorText(error)}</Notice> : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
            <Button type="submit" isDisabled={!online} isPending={busy}>
              <Trans>Save</Trans>
            </Button>
          </DialogFooter>
        </form>
      )}
    </Sheet>
  );
}

/**
 * Whether a thing with this outside fits where it is going (#484): a place's inside (its own or
 * its furniture's) or a container's. Null when either size is unknown, or the target hasn't
 * loaded (offline, say): then nothing is said.
 */
export function useFitHere(outside: Box | undefined, target: MoveTarget | null): FitAnswer | null {
  const placeId = target && 'placeId' in target ? target.placeId : '';
  const containerId = target && 'containerId' in target ? target.containerId : '';
  const place = useQuery({
    queryKey: inventoryKeys.places.detail(placeId),
    queryFn: () => inventoryApi.place(placeId),
    enabled: !!outside && !!placeId,
    retry: false,
  });
  const box = useQuery({
    queryKey: inventoryKeys.things.detail(containerId),
    queryFn: () => inventoryApi.thing(containerId),
    enabled: !!outside && !!containerId,
    retry: false,
  });
  if (!outside) return null;
  const inside = placeId
    ? (place.data?.inside?.box ?? null)
    : containerId
      ? (box.data?.size?.inside ?? null)
      : null;
  return inside ? fitOf(outside, inside) : null;
}
