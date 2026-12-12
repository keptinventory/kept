/**
 * Choosing the label stock (D44): the rolls a label printer takes, label-maker tape (#303) and
 * the office sheets, as radio cards. Sizes follow the digit setting (D143), in millimetres or, when
 * the person's Units setting is imperial, in inches (#385); the names are the app's own words,
 * never a maker's logo (D172). The last stock used is remembered on this
 * browser, since a household has one printer.
 *
 * The account's own sheet templates (#389) follow the built-in stocks, by their own names, with a
 * link to where they are made and changed.
 */
import {
  hasQr,
  isCustomStockKey,
  isSheet,
  isTape,
  LABEL_STOCKS,
  type LabelStock,
  labelSize,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { ChoiceCards } from '@/components/ui/segmented';
import { TickBox } from '@/components/ui/tick-box';
import { useFormat } from '@/lib/format';
import { useUnitSystem } from '@/lib/units';
import { setPrintPlace, usePrintPlace } from './print-place';
import { type QrContent, setQrContent, useQrContent } from './qr';

const STOCK_KEY = 'kept.labels.stock';
export const DEFAULT_STOCK = 'a4_24_70x37';

/** The stock last used on this browser: a built-in, or one of the account's own (`custom_…`,
 * which the caller checks against the account's templates once they load). */
export function rememberedStock(): string {
  try {
    const key = localStorage.getItem(STOCK_KEY);
    if (key && (LABEL_STOCKS.some((s) => s.key === key) || isCustomStockKey(key))) return key;
  } catch {
    // Storage blocked: the default.
  }
  return DEFAULT_STOCK;
}

export function rememberStock(key: string) {
  try {
    localStorage.setItem(STOCK_KEY, key);
  } catch {
    // Nothing to keep it in.
  }
}

/** A stock's name and one line about it, in the person's language and digits. */
export function useStockText() {
  const { t } = useLingui();
  const fmt = useFormat();
  const units = useUnitSystem();
  const imperial = units === 'imperial';
  const size = (w: number, h: number) => {
    const a = fmt.num(labelSize(w, units));
    const b = fmt.num(labelSize(h, units));
    return imperial ? t`${a} × ${b} in` : t`${a} × ${b} mm`;
  };
  return (stock: LabelStock): { title: string; detail: string } => {
    const cell = size(stock.cell.w, stock.cell.h);
    if (isTape(stock)) {
      const width = fmt.num(imperial ? labelSize(stock.cell.h, units) : stock.cell.h);
      // The language's own separator (#459), named in the message: no catalogue writes a dot.
      const separator = fmt.sep;
      return {
        title: imperial ? t`${width} in tape` : t`${width} mm tape`,
        detail: hasQr(stock)
          ? t`Label maker${separator}QR code, short ID and name`
          : t`Label maker${separator}short ID large, and the name`,
      };
    }
    if (isCustomStockKey(stock.key)) {
      const cols = fmt.num(stock.cols);
      const rows = fmt.num(stock.rows);
      const grid = t`${cols} × ${rows}, each ${cell}`;
      const what =
        stock.content === 'code'
          ? t`the short ID only`
          : stock.content === 'compact'
            ? t`QR code and short ID`
            : t`QR code, short ID, name and place`;
      return { title: stock.names.en, detail: [grid, what].join(fmt.sep) };
    }
    if (!isSheet(stock))
      return { title: t`${cell} roll`, detail: t`Label printer, one label per thing` };
    const n = stock.cols * stock.rows;
    const count = plural(n, { one: '# label', other: '# labels' });
    const paper = stock.key.startsWith('letter') ? 'Letter' : 'A4';
    const cols = fmt.num(stock.cols);
    const rows = fmt.num(stock.rows);
    return {
      title: t`${paper} sheet, ${count}`,
      detail:
        stock.content === 'compact'
          ? t`${cols} × ${rows}, each ${cell}, QR and code only`
          : t`${cols} × ${rows}, each ${cell}, any office printer`,
    };
  };
}

export function StockPicker({
  value,
  onChange,
  stocks = LABEL_STOCKS,
  accountId,
}: {
  value: string;
  onChange: (key: string) => void;
  /** The built-in stocks and the account's own sheet templates (stocks.ts). */
  stocks?: readonly LabelStock[];
  /** The account whose sheet templates these are: the link to make and change them. */
  accountId?: string;
}) {
  const { t } = useLingui();
  const text = useStockText();
  return (
    <div className="grid gap-2">
      <ChoiceCards
        label={t`Label stock`}
        value={value}
        onChange={(key) => {
          rememberStock(key);
          onChange(key);
        }}
        options={stocks.map((s) => {
          const { title, detail } = text(s);
          return { id: s.key, title, body: detail };
        })}
      />
      {accountId ? (
        <Link
          to="/settings/account/labels"
          search={{ account: accountId }}
          className="justify-self-start font-semibold text-small text-ink underline underline-offset-2 outline-none focus-visible:outline-2 focus-visible:outline-info"
        >
          <Trans>Your own sheets and printers</Trans>
        </Link>
      ) : null}
    </div>
  );
}

/** What the QR holds (qr.ts): the link any phone camera opens, or the code alone, smaller. */
export function QrContentPicker() {
  const { t } = useLingui();
  return (
    <ChoiceCards<QrContent>
      label={t`The QR code holds`}
      value={useQrContent()}
      onChange={setQrContent}
      options={[
        { id: 'link', title: t`The link`, body: t`Any phone camera opens it.` },
        {
          id: 'code',
          title: t`The code only`,
          body: t`A smaller QR code. Scan it with Kept's scanner.`,
        },
      ]}
    />
  );
}

/** "Print the place" (print-place.ts, #695): on by default, off for things that move around. */
export function PrintPlaceChoice() {
  const { t } = useLingui();
  return (
    <TickBox
      isSelected={usePrintPlace()}
      onChange={setPrintPlace}
      description={t`Leave it off for things that move around. Scanning the label shows where a thing is now.`}
    >
      <Trans>Print the place</Trans>
    </TickBox>
  );
}
