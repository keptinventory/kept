/**
 * One printed label (D120, D134), the only way a label is drawn in HTML: the print sheet uses it
 * at its millimetre size, and the builder's sheet preview uses the same component, scaled down.
 * The QR of `<public-url>/l/<code>`, or of the code alone (qr.ts), with its quiet zone, the code large in Plex Mono, then the
 * name and where it lives. Always black on white, whatever the theme: it is paper. The code is
 * the chip's printed form (7KQ‑4MZ, a non-breaking hyphen) and stays left to right in every
 * language (D143); the name and place take their own direction (`dir=auto`) and the browser
 * shapes Arabic (D97). A compact stock prints the QR and code only; tape prints the code large and
 * the name, with a QR only where the tape is wide enough, the code in a column of its own where it
 * isn't (#303). The place prints only while the person's "Print the place" is on (#695), or
 * where a label webhook will print it (`printPlace`).
 *
 * The name and place are never cut: fit.ts wraps them into lines and steps the font down to the
 * readable minimum, and each line is set as its own block, so the preview, the print and the
 * phone PNGs break them in exactly the same places.
 *
 * Sizes are millimetres from `cellMetrics`, set through React's style prop (the CSSOM, which the
 * CSP allows; a `style` attribute in markup it would not).
 */
import { type LabelStock, printedCode } from '@kept/shared';
import { useMemo } from 'react';
import type { LabelCellContent } from '@/api/capture/types';
import { FIT_LINE_HEIGHT, type FittedText, fitLabel, type TextMeasure } from './fit';
import { CODE_TRACKING, cellMetrics, LABEL_MONO, LABEL_SANS, mm, PLACE_INK } from './layout';
import { usePrintPlace } from './print-place';
import { type Encode, qrMatrix, qrPath, qrValue, useQrContent } from './qr';

export function LabelCell({
  label,
  stock,
  encode,
  measure,
  printPlace,
}: {
  label: LabelCellContent;
  stock: LabelStock;
  /** The QR encoder; null while it loads (the square stays white until then). */
  encode: Encode | null;
  /** How the name and place are measured (`useLabelMeasure`). */
  measure: TextMeasure;
  /** Whether the place prints, when not the person's "Print the place" (a label webhook always sends it). */
  printPlace?: boolean;
}) {
  const m = cellMetrics(stock);
  const value = qrValue(label, useQrContent());
  // "Print the place" (print-place.ts): off, the name has the column to itself.
  const chosen = usePrintPlace();
  const place = printPlace ?? chosen;
  const qr = useMemo(() => {
    if (!encode || m.qr === 0) return null;
    const matrix = qrMatrix(encode, value);
    return { d: qrPath(matrix), n: matrix.length };
  }, [encode, value, m.qr]);
  const fit = useMemo(
    () => fitLabel(stock, { name: label.name, path: label.path }, measure, place),
    [stock, label.name, label.path, measure, place],
  );
  const code = (
    <bdi
      dir="ltr"
      data-slot="label-code"
      className="block font-semibold whitespace-nowrap"
      style={{
        fontFamily: LABEL_MONO,
        fontSize: mm(m.code),
        lineHeight: 1,
        letterSpacing: `${CODE_TRACKING}em`,
      }}
    >
      {printedCode(label.code)}
    </bdi>
  );
  return (
    <div
      dir="ltr"
      data-slot="label"
      data-fits={fit.fits ? undefined : 'false'}
      className="flex size-full items-center overflow-hidden bg-white text-black"
      style={{ padding: mm(m.pad), columnGap: mm(m.pad) }}
    >
      {m.qr > 0 ? (
        <svg
          aria-hidden="true"
          data-slot="label-qr"
          viewBox={qr ? `0 0 ${qr.n} ${qr.n}` : '0 0 1 1'}
          width={mm(m.qr)}
          height={mm(m.qr)}
          shapeRendering="crispEdges"
          className="shrink-0"
        >
          <rect width="100%" height="100%" fill="#FFFFFF" />
          {qr ? <path d={qr.d} fill="#000000" /> : null}
        </svg>
      ) : null}
      {m.codeColumn > 0 ? (
        // Narrow tape: the code in a column of its own, as large as the tape allows.
        <div className="shrink-0" style={{ inlineSize: mm(m.codeColumn) }}>
          {code}
        </div>
      ) : null}
      <div
        className="grid min-w-0 self-stretch"
        // `safe`: a label too long even at the smallest size overflows at the bottom, never
        // above the code.
        style={{ inlineSize: mm(m.text), rowGap: mm(m.pad * 0.6), alignContent: 'safe center' }}
      >
        {m.codeColumn > 0 ? null : code}
        {fit.name ? <Lines slot="label-name" part={fit.name} weight={600} color="#000000" /> : null}
        {fit.path ? (
          <Lines slot="label-place" part={fit.path} weight={400} color={PLACE_INK} />
        ) : null}
      </div>
    </div>
  );
}

/** A name or place as its fitted lines, one block each, so the browser never breaks them again. */
function Lines({
  slot,
  part,
  weight,
  color,
}: {
  slot: string;
  part: FittedText;
  weight: 400 | 600;
  color: string;
}) {
  return (
    <p
      dir="auto"
      data-slot={slot}
      className="m-0"
      style={{
        fontFamily: LABEL_SANS,
        fontSize: mm(part.size),
        fontWeight: weight,
        lineHeight: FIT_LINE_HEIGHT,
        color,
      }}
    >
      {part.lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line is its position
        <span key={i} className="block whitespace-nowrap">
          {line}
        </span>
      ))}
    </p>
  );
}
