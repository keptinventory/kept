/**
 * A sheet template's form (#389): the page, columns and rows, the label's size, the gaps and the
 * four margins, in millimetres or inches by the person's Units setting. The figures say more than
 * a layout needs, so the form checks that they add up to the page as they are typed
 * (@kept/shared `sheetCheck`) and says by how much they don't, axis by axis; it never changes a
 * figure to make them fit. A maker's rounding, half a millimetre per axis, passes. The preview
 * beside it draws the page and its cells from the same figures, so a margin typed wrong shows as
 * cells off the page. A new template can start from a built-in sheet's figures.
 */
import {
  ADD_UP_TOLERANCE,
  contentForCell,
  isSheet,
  LABEL_STOCKS,
  type SheetTemplate,
  sheetCheck,
  sheetFromStock,
} from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { type FormEvent, useState } from 'react';
import { Notice } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Select, SelectItem } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { useLengths } from '@/lib/units';
import { FigureField, showFigure } from './number-input';
import { useStockText } from './stock-picker';

/** The form's figures: a number, null where nothing is typed, NaN where it didn't read. */
export type SheetDraft = {
  name: string;
  pageW: number | null;
  pageH: number | null;
  cols: number | null;
  rows: number | null;
  cellW: number | null;
  cellH: number | null;
  gapX: number | null;
  gapY: number | null;
  top: number | null;
  bottom: number | null;
  left: number | null; // logical-css-ignore: the paper's own sides
  right: number | null; // logical-css-ignore: the paper's own sides
};

export const draftOf = (t: SheetTemplate): SheetDraft => ({
  name: t.name,
  pageW: t.page.w,
  pageH: t.page.h,
  cols: t.cols,
  rows: t.rows,
  cellW: t.cell.w,
  cellH: t.cell.h,
  gapX: t.gap.x,
  gapY: t.gap.y,
  top: t.margin.top,
  bottom: t.margin.bottom,
  left: t.margin.left, // logical-css-ignore: the paper's own sides
  right: t.margin.right, // logical-css-ignore: the paper's own sides
});

/** An empty A4 sheet: the page's size, nothing else yet. */
export const EMPTY_SHEET: SheetDraft = {
  name: '',
  pageW: 210,
  pageH: 297,
  cols: null,
  rows: null,
  cellW: null,
  cellH: null,
  gapX: 0,
  gapY: 0,
  top: null,
  bottom: null,
  left: null, // logical-css-ignore: the paper's own sides
  right: null, // logical-css-ignore: the paper's own sides
};

const num = (v: number | null): v is number => v !== null && Number.isFinite(v);

/** The draft as a template, once every figure is a number. */
export function sheetOfDraft(d: SheetDraft): SheetTemplate | null {
  const all = [
    d.pageW,
    d.pageH,
    d.cols,
    d.rows,
    d.cellW,
    d.cellH,
    d.gapX,
    d.gapY,
    d.top,
    d.bottom,
    d.left,
    d.right,
  ];
  if (!all.every(num)) return null;
  const [pageW, pageH, cols, rows, cellW, cellH, gapX, gapY, top, bottom, left, right] =
    all as number[];
  return {
    name: d.name.trim(),
    page: { w: pageW as number, h: pageH as number },
    cols: cols as number,
    rows: rows as number,
    cell: { w: cellW as number, h: cellH as number },
    gap: { x: gapX as number, y: gapY as number },
    margin: {
      top: top as number,
      bottom: bottom as number,
      left: left as number, // logical-css-ignore: the paper's own sides
      right: right as number, // logical-css-ignore: the paper's own sides
    },
  };
}

/** The built-in sheets a template can start from. */
const STARTERS = LABEL_STOCKS.filter(isSheet);

export function SheetEditor({
  initial,
  isNew,
  onSave,
  onCancel,
  saving,
  error,
}: {
  initial: SheetDraft;
  isNew: boolean;
  onSave: (sheet: SheetTemplate) => void;
  onCancel: () => void;
  saving: boolean;
  /** What the server said, when it refused the save. */
  error: string | null;
}) {
  const { t } = useLingui();
  const { tag, imperial } = useLengths();
  const stockText = useStockText();
  const [d, setD] = useState<SheetDraft>(initial);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<SheetDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const unit = imperial ? t`in` : t`mm`;
  const sheet = sheetOfDraft(d);
  const check = sheet ? sheetCheck(sheet) : null;
  const named = d.name.trim().length > 0;
  const length = (mm: number) => `${showFigure(mm, tag, 'mm', imperial)} ${unit}`;

  const missing = (v: number | null) =>
    tried && !num(v) ? (v === null ? t`Enter a figure.` : t`Enter a number.`) : undefined;
  const mm = (label: string, key: keyof SheetDraft, description?: string) => (
    <FigureField
      label={label}
      value={d[key] as number | null}
      onChange={(v) => set({ [key]: v })}
      unit={unit}
      error={missing(d[key] as number | null)}
      {...(description ? { description } : {})}
    />
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (sheet && check?.ok && named) onSave(sheet);
  };

  return (
    <form
      onSubmit={submit}
      className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,260px)] md:items-start"
    >
      <div className="grid min-w-0 gap-4">
        <TextField
          label={t`Name`}
          value={d.name}
          onChange={(name) => set({ name })}
          isRequired
          maxLength={80}
          errorMessage={tried && !named ? t`Give it a name.` : undefined}
          isInvalid={tried && !named}
        />
        {isNew ? (
          <Select
            label={t`Start from`}
            description={t`A built-in sheet's figures, to adjust to yours.`}
            items={STARTERS.map((s) => ({ id: s.key, title: stockText(s).title }))}
            placeholder={t`An empty A4 sheet`}
            onSelectionChange={(key) => {
              const stock = STARTERS.find((s) => s.key === key);
              if (stock) setD(draftOf(sheetFromStock(stock, d.name)));
            }}
          >
            {(item) => (
              <SelectItem id={item.id} textValue={item.title}>
                {item.title}
              </SelectItem>
            )}
          </Select>
        ) : null}
        <fieldset className="m-0 grid gap-3 border-0 p-0">
          <legend className="eyebrow mb-1">
            <Trans>Page</Trans>
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {mm(t`Page width`, 'pageW')}
            {mm(t`Page height`, 'pageH')}
          </div>
        </fieldset>
        <fieldset className="m-0 grid gap-3 border-0 p-0">
          <legend className="eyebrow mb-1">
            <Trans>Labels</Trans>
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <FigureField
              label={t`Columns`}
              kind="count"
              value={d.cols}
              onChange={(cols) => set({ cols })}
              error={missing(d.cols)}
            />
            <FigureField
              label={t`Rows`}
              kind="count"
              value={d.rows}
              onChange={(rows) => set({ rows })}
              error={missing(d.rows)}
            />
            {mm(t`Label width`, 'cellW')}
            {mm(t`Label height`, 'cellH')}
            {mm(t`Gap across`, 'gapX', t`Between two labels side by side.`)}
            {mm(t`Gap down`, 'gapY', t`Between a label and the one below.`)}
          </div>
        </fieldset>
        <fieldset className="m-0 grid gap-3 border-0 p-0">
          <legend className="eyebrow mb-1">
            <Trans>Margins</Trans>
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {mm(t`Top margin`, 'top')}
            {mm(t`Bottom margin`, 'bottom')}
            {mm(t`Left margin`, 'left')}
            {mm(t`Right margin`, 'right')}
          </div>
          <p className="m-0 text-small text-ink-2">
            <Trans>
              Left and right are the paper's own sides, whatever the language: hold the sheet as it
              goes into the printer.
            </Trans>
          </p>
        </fieldset>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {tried && sheet && !check?.ok ? (
          // Beside Save too: on a phone the check sits below the form.
          <Notice tone="warn">
            <Trans>The figures don't add up to the page. Check the one that is off.</Trans>
          </Notice>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" isPending={saving}>
            <Trans>Save</Trans>
          </Button>
          <Button variant="secondary" onPress={onCancel}>
            <Trans>Cancel</Trans>
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <span className="eyebrow">
          <Trans>Preview</Trans>
        </span>
        {sheet ? <SheetPreview sheet={sheet} /> : null}
        <AddUp sheet={sheet} length={length} />
      </div>
    </form>
  );
}

/** Whether the figures add up, axis by axis, in the person's units. */
function AddUp({ sheet, length }: { sheet: SheetTemplate | null; length: (mm: number) => string }) {
  const { t } = useLingui();
  if (!sheet) {
    return (
      <p className="m-0 text-small text-ink-2" data-slot="add-up">
        <Trans>Fill in every figure to check that they add up to the page.</Trans>
      </p>
    );
  }
  const check = sheetCheck(sheet);
  const lines: string[] = [];
  if (check.problems.includes('size')) lines.push(t`A figure is out of range.`);
  if (check.problems.includes('cells')) lines.push(t`A sheet holds at most 200 labels.`);
  const axis = (gap: number, page: number, across: boolean) => {
    const sum = length(page - gap);
    const size = length(page);
    return across
      ? t`Across, the margins, labels and gaps come to ${sum}; the page is ${size} wide.`
      : t`Down, the margins, labels and gaps come to ${sum}; the page is ${size} high.`;
  };
  if (check.problems.includes('across')) lines.push(axis(check.across, sheet.page.w, true));
  if (check.problems.includes('down')) lines.push(axis(check.down, sheet.page.h, false));
  if (lines.length > 0) {
    return (
      <div data-slot="add-up">
        <Notice tone="warn" title={t`The figures don't add up`}>
          {lines.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
          <span className="block">
            <Trans>Check the figure that is off; Kept won't change one to make them fit.</Trans>
          </span>
        </Notice>
      </div>
    );
  }
  const exact = Math.abs(check.across) < 0.005 && Math.abs(check.down) < 0.005;
  const half = length(ADD_UP_TOLERANCE);
  const what = contentForCell(sheet.cell);
  return (
    <div className="grid gap-2" data-slot="add-up">
      <Notice tone="ok">
        {exact ? (
          <Trans>The figures add up to the page.</Trans>
        ) : (
          <Trans>The figures come within {half} of the page: a maker's rounding.</Trans>
        )}
      </Notice>
      <p className="m-0 text-small text-ink-2">
        {what === 'code' ? (
          <Trans>Labels this small print the short ID only: a QR code wouldn't scan.</Trans>
        ) : what === 'compact' ? (
          <Trans>Labels this size print the QR code and the short ID.</Trans>
        ) : (
          <Trans>Labels this size print the QR code, the short ID, the name and the place.</Trans>
        )}
      </p>
    </div>
  );
}

/** The page and its cells, drawn from the figures: what the print would lay out. */
export function SheetPreview({ sheet }: { sheet: SheetTemplate }) {
  const { t } = useLingui();
  const { page, cols, rows, cell, gap, margin } = sheet;
  const right = margin.left + cols * cell.w + (cols - 1) * gap.x;
  const bottom = margin.top + rows * cell.h + (rows - 1) * gap.y;
  const w = Math.max(page.w, right);
  const h = Math.max(page.h, bottom);
  const over = right > page.w + ADD_UP_TOLERANCE || bottom > page.h + ADD_UP_TOLERANCE;
  const cells = cols * rows <= 400 ? Array.from({ length: cols * rows }, (_, i) => i) : [];
  return (
    <svg
      role="img"
      aria-label={t`Sheet preview`}
      viewBox={`-1 -1 ${w + 2} ${h + 2}`}
      className="w-full max-w-65 justify-self-center"
      data-slot="sheet-preview"
    >
      <rect
        x={0}
        y={0}
        width={page.w}
        height={page.h}
        fill="#FFFFFF"
        stroke="#8A8A8A"
        strokeWidth={0.6}
      />
      {cells.map((i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        return (
          <rect
            key={i}
            x={margin.left + col * (cell.w + gap.x)}
            y={margin.top + row * (cell.h + gap.y)}
            width={cell.w}
            height={cell.h}
            rx={Math.min(1.5, cell.w / 10, cell.h / 10)}
            fill={over ? '#FDECEA' : '#EEF3FB'}
            stroke={over ? '#B42318' : '#3B6BB5'}
            strokeWidth={0.35}
          />
        );
      })}
    </svg>
  );
}
