/**
 * A batch as print-styled sheets (D44, D97, D185): one `<section>` per page at the
 * stock's exact size, each label absolutely placed in millimetres from the page's top-left
 * corner. The print view installs one `@page` rule for the stock, so the browser's own dialog
 * prints it at 100 % with no margin, Arabic shaped by the browser.
 *
 * The `@page` rule goes in through a constructed stylesheet: the CSP allows no inline `<style>`
 * (server http/csp-styles.ts), and a constructed sheet is the CSSOM, which CSP doesn't govern.
 * A browser without constructed sheets prints at its default size; the dialog then says so.
 *
 * A printer profile's calibration (#389) is a transform on each page's content, from the paper's
 * top-left corner (@kept/shared `calibrationTransform`): the labels move and scale together, the
 * page itself stays the paper. The test page (`CalibrationSheet`) draws each cell's outline and a
 * crosshair at its centre the same way, with two rulers to measure the scale by.
 */
import {
  calibrationTransform,
  cellsFor,
  type LabelStock,
  NO_CALIBRATION,
  type PrinterCalibration,
} from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import { type ReactNode, useEffect, useState } from 'react';
import type { LabelCellContent } from '@/api/capture/types';
import { useFormat } from '@/lib/format';
import type { TextMeasure } from './fit';
import { LabelCell } from './label-cell';
import { mm, PX_PER_MM, pageCss, placeLabels } from './layout';
import type { Encode } from './qr';

/** Installs `css` for as long as the caller is mounted. */
export function usePageRule(css: string) {
  useEffect(() => {
    let sheet: CSSStyleSheet;
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } catch {
      return; // No constructed stylesheets (an old browser, or jsdom).
    }
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    };
  }, [css]);
}

/**
 * On a screen narrower than the paper, the sheets are zoomed to fit (a phone at 375 px shows a
 * whole A4 page); printing always uses zoom 1.
 */
function useFitZoom(pageWidthMm: number): number {
  const fitted = () =>
    typeof window === 'undefined'
      ? 1
      : Math.min(1, (window.innerWidth - 32) / (pageWidthMm * PX_PER_MM));
  const [zoom, setZoom] = useState(fitted);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fitted reads only pageWidthMm
  useEffect(() => {
    const on = () => setZoom(fitted());
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [pageWidthMm]);
  return zoom;
}

export function LabelSheets({
  stock,
  labels,
  startCell,
  encode,
  measure,
  calibration = NO_CALIBRATION,
}: {
  stock: LabelStock;
  labels: readonly LabelCellContent[];
  startCell: number;
  encode: Encode | null;
  measure: TextMeasure;
  /** The printer profile's offset and scale; none by default. */
  calibration?: PrinterCalibration;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  usePageRule(pageCss(stock));
  const zoom = useFitZoom(stock.page.w);
  const pages = placeLabels(stock, labels, startCell);
  const total = fmt.num(pages.length);
  return (
    <div
      className="grid justify-center gap-4 py-4 print:block print:p-0 print:[zoom:1]!"
      style={{ zoom }}
    >
      {pages.map((page, i) => {
        const n = fmt.num(i + 1);
        return (
          <section
            // biome-ignore lint/suspicious/noArrayIndexKey: a page is its position
            key={i}
            aria-label={t`Sheet ${n} of ${total}`}
            dir="ltr"
            data-slot="sheet"
            className="relative overflow-hidden bg-white shadow-[0_8px_24px_rgba(0,0,0,.12)] not-first:break-before-page print:shadow-none"
            // A hair under the paper, so rounding never spills a sheet onto an extra page.
            style={{ inlineSize: mm(stock.page.w), blockSize: mm(stock.page.h - 0.1) }}
          >
            <PageContent calibration={calibration}>
              {page.map(({ label, cell }) => (
                <div
                  key={cell.cell}
                  data-cell={cell.cell + 1}
                  className="absolute"
                  style={{
                    insetInlineStart: mm(cell.x),
                    insetBlockStart: mm(cell.y),
                    inlineSize: mm(stock.cell.w),
                    blockSize: mm(stock.cell.h),
                  }}
                >
                  <LabelCell label={label} stock={stock} encode={encode} measure={measure} />
                </div>
              ))}
            </PageContent>
          </section>
        );
      })}
    </div>
  );
}

/** A page's content, moved and scaled by the printer's calibration from the top-left corner. */
function PageContent({
  calibration,
  children,
}: {
  calibration: PrinterCalibration;
  children: ReactNode;
}) {
  return (
    <div
      data-slot="sheet-content"
      className="absolute inset-0"
      style={{ transform: calibrationTransform(calibration), transformOrigin: '0 0' }}
    >
      {children}
    </div>
  );
}

/** The longest whole ten millimetres up to 100 that fits `room`, at least 10. */
const rulerLength = (room: number) => Math.max(10, Math.min(100, Math.floor(room / 10) * 10));

/**
 * The calibration test page (#389): one page of the stock on plain paper, each cell's outline and
 * a crosshair at its centre, where the labels would print with this calibration, and a ruler
 * across and one down (100 mm where the paper has room). Held against the label sheet in front
 * of a light, it shows how far the print is off, and the rulers measure the scale.
 */
export function CalibrationSheet({
  stock,
  calibration,
  caption,
}: {
  stock: LabelStock;
  calibration: PrinterCalibration;
  /** The sheet and the printer, printed in the corner. */
  caption: ReactNode;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  usePageRule(pageCss(stock));
  const zoom = useFitZoom(stock.page.w);
  const { cells } = cellsFor(stock, stock.cols * stock.rows);
  const arm = Math.max(1, Math.min(3, stock.cell.w / 4, stock.cell.h / 4));
  const across = rulerLength(stock.page.w - 20);
  const down = rulerLength(stock.page.h - 20);
  const line = '#000000';
  return (
    <div
      className="grid justify-center gap-4 py-4 print:block print:p-0 print:[zoom:1]!"
      style={{ zoom }}
    >
      <section
        aria-label={t`Test page`}
        dir="ltr"
        data-slot="sheet"
        className="relative overflow-hidden bg-white text-black shadow-[0_8px_24px_rgba(0,0,0,.12)] print:shadow-none"
        style={{ inlineSize: mm(stock.page.w), blockSize: mm(stock.page.h - 0.1) }}
      >
        <PageContent calibration={calibration}>
          {cells.map((cell) => (
            <div
              key={cell.cell}
              data-slot="test-cell"
              className="absolute"
              style={{
                insetInlineStart: mm(cell.x),
                insetBlockStart: mm(cell.y),
                inlineSize: mm(stock.cell.w),
                blockSize: mm(stock.cell.h),
                outline: `0.15mm solid ${line}`,
                outlineOffset: '-0.075mm',
              }}
            >
              <span
                data-slot="crosshair"
                aria-hidden="true"
                className="absolute"
                style={{
                  insetInlineStart: mm(stock.cell.w / 2 - arm),
                  insetBlockStart: mm(stock.cell.h / 2 - 0.075),
                  inlineSize: mm(arm * 2),
                  blockSize: '0.15mm',
                  background: line,
                }}
              />
              <span
                aria-hidden="true"
                className="absolute"
                style={{
                  insetInlineStart: mm(stock.cell.w / 2 - 0.075),
                  insetBlockStart: mm(stock.cell.h / 2 - arm),
                  inlineSize: '0.15mm',
                  blockSize: mm(arm * 2),
                  background: line,
                }}
              />
            </div>
          ))}
          <Ruler axis="x" length={across} label={t`${fmt.num(across)} mm`} />
          <Ruler axis="y" length={down} label={t`${fmt.num(down)} mm`} />
        </PageContent>
        <p
          className="absolute m-0 text-[2.6mm] leading-tight"
          style={{ insetInlineEnd: '3mm', insetBlockEnd: '2mm', color: '#222222' }}
        >
          {caption}
        </p>
      </section>
    </div>
  );
}

/** A ruler from 10 mm in from the corner, a tick every 10 mm, its length written beside it. */
function Ruler({ axis, length, label }: { axis: 'x' | 'y'; length: number; label: string }) {
  const x = axis === 'x';
  const ticks = Array.from({ length: length / 10 + 1 }, (_, i) => i * 10);
  return (
    <div
      data-slot="ruler"
      className="absolute"
      style={{
        insetInlineStart: '10mm',
        insetBlockStart: '10mm',
        inlineSize: x ? mm(length) : '0.2mm',
        blockSize: x ? '0.2mm' : mm(length),
        background: '#000000',
      }}
    >
      {ticks.map((n) => (
        <span
          key={n}
          aria-hidden="true"
          className="absolute"
          style={{
            insetInlineStart: x ? mm(n - 0.1) : '0',
            insetBlockStart: x ? '0' : mm(n - 0.1),
            inlineSize: x ? '0.2mm' : '2.5mm',
            blockSize: x ? '2.5mm' : '0.2mm',
            background: '#000000',
          }}
        />
      ))}
      <span
        className="absolute whitespace-nowrap text-[2.6mm] leading-none"
        style={{
          insetInlineStart: x ? mm(length / 2) : '3.5mm',
          insetBlockStart: x ? '3.5mm' : mm(length / 2),
          color: '#000000',
        }}
      >
        {label}
      </span>
    </div>
  );
}
