/**
 * The edit form's model, kept pure so the D156 merge can be tested without a screen.
 *
 * A thing's editable values live in "form space": text as strings (numbers too, as typed, so
 * "٢" and "2" are both fine until Save), booleans, string lists for repeatable fields, money as
 * `{amount, currency}`, and `null` for an empty date or choice. The three-way merge
 * (lib/three-way.ts) runs in form space: `base` is what the edit started from, `mine` the form,
 * `theirs` the latest version read after a 412. `toPatch(from, to)` turns the difference into
 * the PATCH body, converting back to wire types.
 */
import { AmountError, decimalCommaAsPoint, decimalMark, parseDecimal } from '@kept/shared';
import type { Condition, ResolvedField, ThingView, UpdateThingBody } from '@/api/inventory/types';
import { amountText, readAmount } from '@/lib/amount';
import { currentFormatLocale } from '@/lib/prefs';

export type Money = { amount: string; currency: string };
export type FormValue = string | boolean | string[] | Money | null;
export type FormValues = {
  name: string;
  /** Its type (#366): changing it re-types the thing, as Change the type does (D92). */
  typeId: string | null;
  quantity: string;
  brandId: string | null;
  model: string;
  serial: string;
  barcode: string;
  colour: string;
  condition: Condition | null;
  notes: string;
  manualUrl: string;
  expiresOn: string | null;
  custom: Record<string, FormValue>;
};

export const BUILTIN_KEYS = [
  'name',
  'typeId',
  'quantity',
  'brandId',
  'model',
  'serial',
  'barcode',
  'colour',
  'condition',
  'notes',
  'manualUrl',
  'expiresOn',
] as const satisfies readonly (keyof FormValues)[];

/** The kinds the step-2 form edits; person, vendor and file fields are shown read-only. */
const EDITABLE_KINDS = new Set([
  'text',
  'number',
  'date',
  'select',
  'multi_select',
  'boolean',
  'url',
  'money',
]);

/** The type's fields the form offers: not secret (those have their own store), not archived, and
 * not a list of amounts or of yes-or-no answers, which only the API can make. */
export function editableFields(fields: readonly ResolvedField[]): ResolvedField[] {
  return [...fields]
    .filter((f) => !f.secret && !f.archivedAt && EDITABLE_KINDS.has(f.kind))
    .filter((f) => !(f.repeatable && (f.kind === 'money' || f.kind === 'boolean')))
    .sort((a, b) => a.sort - b.sort);
}

/** The merge's field list: the built-in keys, then `custom.<key>` for each editable field. */
export function mergeFields(fields: readonly ResolvedField[]): string[] {
  return [...BUILTIN_KEYS, ...editableFields(fields).map((f) => `custom.${f.key}`)];
}

/** A custom field's stored value in form space: a thing's, a place's or a template's. */
export function customToForm(
  field: ResolvedField,
  raw: unknown,
  locale: string = currentFormatLocale(),
): FormValue {
  if (raw === undefined || raw === null) {
    if (field.kind === 'boolean') return false;
    if (field.kind === 'multi_select' || field.repeatable) return [];
    if (field.kind === 'date' || field.kind === 'select' || field.kind === 'money') return null;
    return '';
  }
  // A number is shown the way the reader types it, and read back by parseNumber: "1,875" in German.
  // A value of another shape than the field's: a list is its values in one text, the rest has none.
  const shown = (x: unknown): string => {
    if (Array.isArray(x)) return x.map(shown).filter(Boolean).join(', ');
    if (typeof x === 'object') return '';
    return field.kind === 'number' ? numberText(x, locale) : String(x);
  };
  if (field.kind === 'multi_select' || field.repeatable)
    return (Array.isArray(raw) ? raw : [raw]).map(shown);
  if (field.kind === 'boolean') return raw === true;
  if (field.kind === 'money' && typeof raw === 'object') {
    // Shown the way the reader types it (#474): "1234,5" in German, read back by readAmount.
    const money = raw as Money;
    return typeof money.amount === 'string'
      ? { amount: amountText(money.amount, locale), currency: money.currency }
      : money;
  }
  return shown(raw);
}

/** A thing's values in form space. `locale` is the reader's number locale (`numberLocale`):
 * numbers are shown as they are typed there. */
export function formValues(thing: ThingView, locale: string = currentFormatLocale()): FormValues {
  const custom: Record<string, FormValue> = {};
  for (const f of editableFields(thing.fields))
    custom[f.key] = customToForm(f, thing.custom[f.key], locale);
  return {
    name: thing.name ?? '',
    typeId: thing.type?.id ?? null,
    quantity: numberText(thing.quantity, locale),
    brandId: thing.brand?.id ?? null,
    model: thing.model ?? '',
    serial: thing.serial ?? '',
    barcode: thing.barcode ?? '',
    colour: thing.colour ?? '',
    condition: thing.condition,
    notes: thing.notes ?? '',
    manualUrl: thing.manualUrl ?? '',
    expiresOn: thing.expiresOn,
    custom,
  };
}

const LOCAL_DIGITS = /[٠-٩۰-۹]/g;
const westernDigits = (s: string): string =>
  s.replace(LOCAL_DIGITS, (d) => {
    const c = d.charCodeAt(0);
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
  });

/** Eastern Arabic and Persian digits to 0–9, `٫` and a decimal comma to `.` (D172), and grouping
 * marks dropped. Commas (`,` or `٬`) that are neither grouping in threes nor a decimal comma are
 * kept, so the result isn't a number, as the importer's `plainNumber` does. Not by the reader's
 * language: a number typed in a form is read with `parseNumber`. */
export function westernNumber(s: string): string {
  const western = westernDigits(s.trim()).replace(/٫/g, '.');
  // `٬` groups as `,` does and is never a decimal mark, so it is turned into one after the
  // decimal comma is read: `١٢٬٣٤` is no number, not 1234.
  const point = decimalCommaAsPoint(western).replace(/٬/g, ',');
  if (point.includes(',') && !/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(point)) return point;
  return point.replace(/,/g, '');
}

/**
 * A number typed in a form (a number field, a quantity, a count): null for nothing, NaN for what
 * isn't a number (the field's "Enter a number." error), else the number.
 *
 * It is read by the reader's number locale (`numberLocale`; left out, this device's), with the
 * rule every amount field follows (`parseDecimal`, `parseAmount`, #474):
 * - Where the language writes a decimal comma (de, es, fr, it, uk, vi, and English for a region
 *   that does), the comma is the decimal mark. Points (or spaces) are grouping only where they
 *   group in threes before it: `1,875` is 1.875, `1.875` and `1.000` are 1875 and 1000,
 *   `1.234,5` is 1234.5. A point that can't be grouping is a decimal point (`12.5`); one that
 *   could be either (`0.125`, `1234.567`) is refused, never guessed.
 * - Where it writes a decimal point (en, zh, Arabic with Western digits), the point is the decimal
 *   mark and commas group in threes: `1,875` is 1875, `1.875` is 1.875. A comma that can't be
 *   grouping (`2,5`, `0,125`, `1.234,5`) is a decimal comma (D172); `1234,567` is refused.
 * - Arabic digits (٠–٩, ۰–۹) are read in every language, with `٫` as the decimal mark and `٬` as a
 *   grouping mark that groups in threes as `,` does: `١٬٢٣٤٫٥` is 1234.5, `١٢٬٣٤` is refused.
 * - One leading minus is allowed: `-2,25` in German is −2.25.
 * `numberText` writes a number the way this reads it back.
 */
export function parseNumber(s: string, locale: string = currentFormatLocale()): number | null {
  if (s.trim() === '') return null;
  const canonical = parseDecimal(s, { locale });
  return canonical === null ? Number.NaN : Number(canonical);
}

/** A non-negative decimal as typed, read the way `parseNumber` reads a number field (the reader's
 * number `locale`, #677: "45.210" is 45210 in German, Eastern digits everywhere), as a canonical
 * string ("45210.5"); `''` for nothing; `null` when it isn't one, or is below zero. */
export function decimalOf(s: string, locale: string = currentFormatLocale()): string | null {
  if (s.trim() === '') return '';
  const d = parseDecimal(s, { locale });
  return d === null || d.startsWith('-') ? null : d;
}

const BIDI_MARKS = /[\u200e\u200f\u061c]/g;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i;

/** A number as a number field shows it, for `locale`: the reader's decimal mark and digits, no
 * grouping, every decimal kept, so `parseNumber` with the same locale reads it back unchanged
 * (`1.875` is "1,875" in German, "١٫٨٧٥" in Arabic). `''` for none; anything that isn't a number
 * is shown as it is. */
export function numberText(value: unknown, locale: string = currentFormatLocale()): string {
  if (value === null || value === undefined || value === '') return '';
  const s = String(value);
  if (!PLAIN_NUMBER.test(s)) return s;
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 })
    .format(s as Intl.StringNumericLiteral)
    .replace(BIDI_MARKS, '');
}

const SEPARATOR = /[,،]/;
/** A comma that separates where the comma is also the decimal mark: not between two digits. */
const SEPARATOR_BESIDE_DECIMAL_COMMA = /،|(?<!\d),|,(?!\d)/;

/**
 * A repeatable field's text as its values (#664): split at a comma or an Arabic comma, each
 * trimmed, empty ones dropped. `numberLocale` is the reader's number locale, given for a number
 * field: where it writes a decimal comma (German, French, …), a comma between two digits is the
 * decimal mark, so "2,5, 3" is 2,5 and 3. Elsewhere every comma separates.
 */
export function splitValues(text: string, numberLocale?: string): string[] {
  const separator =
    numberLocale && decimalMark(numberLocale) === ',' ? SEPARATOR_BESIDE_DECIMAL_COMMA : SEPARATOR;
  return text
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
}

export type FieldErrors = Record<string, string>;

/** What a custom field's error says (`useCustomMessages`). */
export type CustomMessages = {
  nameRequired: string;
  number: string;
  url: string;
  amount: string;
  currency: string;
  date: string;
  noLongerAChoice: (value: string) => string;
};
export type Messages = CustomMessages & {
  tooLong: (max: number) => string;
  quantity: string;
};

function differs(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
}

/** No value (#862): nothing, text of only spaces, a list of those, or a currency with no amount.
 * A yes-or-no field always has one. */
export function isBlank(v: FormValue | undefined): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'boolean') return false;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.every((x) => x.trim() === '');
  return String(v.amount ?? '').trim() === '';
}

/** Whether an edit changed a custom field's value; from no value to no value it didn't. */
export const customChanged = (from: FormValue | undefined, to: FormValue | undefined): boolean =>
  differs(from, to) && !(isBlank(from) && isBlank(to));

/** One of several dates, typed: "2026-03-14", its digits in the reader's script; null when it
 * isn't a day. */
function dayOf(typed: string): string | null {
  const day = westernDigits(typed.trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}

/** What is wrong with a custom field this edit changed, or null (D172: "required" applies to new
 * edits only, so to a field this edit left without a value). */
export function customProblem(
  field: ResolvedField,
  from: FormValue | undefined,
  to: FormValue | undefined,
  m: CustomMessages,
  locale: string = currentFormatLocale(),
): string | null {
  if (!differs(from, to)) return null;
  // An amount typed and taken out again, or only its currency picked: there was none, and is none.
  if (field.kind === 'money' && !customChanged(from, to)) return null;
  if (isBlank(to)) return field.required ? m.nameRequired : null;
  if (to && typeof to === 'object' && !Array.isArray(to)) {
    try {
      readAmount(to.amount, locale);
    } catch (err) {
      if (err instanceof AmountError) return m.amount;
      throw err;
    }
    return to.currency ? null : m.currency;
  }
  // A repeatable field holds a list: each value is checked like a single one.
  const values = (Array.isArray(to) ? to : typeof to === 'string' ? [to] : []).filter(
    (x) => !isBlank(x),
  );
  const { options } = field;
  if ((field.kind === 'multi_select' || field.kind === 'select') && options?.length) {
    const gone = values.find((x) => !options.includes(x));
    if (gone !== undefined) return m.noLongerAChoice(gone);
  }
  if (field.kind === 'number' && values.some((x) => Number.isNaN(parseNumber(x, locale) ?? 0)))
    return m.number;
  if (field.kind === 'url' && values.some((x) => !/^https?:\/\/\S+$/i.test(x.trim()))) return m.url;
  if (field.kind === 'date' && values.some((x) => dayOf(x) === null)) return m.date;
  return null;
}

/** Errors for the fields that changed (D172: "required" applies to new edits only). */
export function validate(
  from: FormValues,
  to: FormValues,
  fields: readonly ResolvedField[],
  m: Messages,
  locale: string = currentFormatLocale(),
): FieldErrors {
  const e: FieldErrors = {};
  if (to.name.trim() === '') e.name = m.nameRequired;
  else if (to.name.trim().length > 200) e.name = m.tooLong(200);
  const q = parseNumber(to.quantity, locale);
  if (
    differs(from.quantity, to.quantity) &&
    (q === null || Number.isNaN(q) || q < 0 || !Number.isInteger(q))
  )
    e.quantity = m.quantity;
  if (to.notes.length > 5000) e.notes = m.tooLong(5000);
  if (to.serial.length > 100) e.serial = m.tooLong(100);
  if (
    to.manualUrl &&
    differs(from.manualUrl, to.manualUrl) &&
    !/^https?:\/\/\S+$/i.test(to.manualUrl.trim())
  )
    e.manualUrl = m.url;
  for (const f of editableFields(fields)) {
    const problem = customProblem(f, from.custom[f.key], to.custom[f.key], m, locale);
    if (problem) e[`custom.${f.key}`] = problem;
  }
  return e;
}

const blankToNull = (s: string) => (s.trim() === '' ? null : s.trim());

/** A custom field's form value as the API takes it, once `customProblem` finds nothing wrong: null
 * where there is no value, which removes it. */
export function customToWire(
  field: ResolvedField,
  v: FormValue | undefined,
  locale: string = currentFormatLocale(),
): unknown {
  if (v === undefined || isBlank(v)) return null;
  const one = (x: string) =>
    field.kind === 'number'
      ? parseNumber(x, locale)
      : field.kind === 'date'
        ? (dayOf(x) ?? x)
        : x.trim();
  if (Array.isArray(v)) {
    const values = v.filter((x) => !isBlank(x)).map(one);
    // Several choices are each chosen once, typed ones too.
    return field.kind === 'multi_select' ? [...new Set(values)] : values;
  }
  if (typeof v === 'string') return one(v);
  if (v !== null && typeof v === 'object')
    return { amount: readAmount(v.amount, locale), currency: v.currency };
  return v;
}

/** The PATCH body that turns `from` into `to`: only what changed, in wire types, numbers read
 * by the reader's number `locale`. */
export function toPatch(
  from: FormValues,
  to: FormValues,
  fields: readonly ResolvedField[],
  locale: string = currentFormatLocale(),
): UpdateThingBody {
  const b: UpdateThingBody = {};
  if (differs(from.name, to.name)) b.name = to.name.trim();
  // A new type re-types the thing on the server (D92): what the new type has carries over, the
  // rest is archived. The old type's fields aren't edited in the same save (the form hides them).
  const retyped = differs(from.typeId, to.typeId);
  if (retyped) b.typeId = to.typeId;
  if (differs(from.quantity, to.quantity)) b.quantity = parseNumber(to.quantity, locale) ?? 0;
  if (differs(from.brandId, to.brandId)) b.brandId = to.brandId;
  if (differs(from.model, to.model)) b.model = blankToNull(to.model);
  if (differs(from.serial, to.serial)) b.serial = blankToNull(to.serial);
  if (differs(from.barcode, to.barcode)) b.barcode = blankToNull(to.barcode);
  if (differs(from.colour, to.colour)) b.colour = blankToNull(to.colour);
  if (differs(from.condition, to.condition)) b.condition = to.condition;
  if (differs(from.notes, to.notes)) b.notes = blankToNull(to.notes);
  if (differs(from.manualUrl, to.manualUrl)) b.manualUrl = blankToNull(to.manualUrl);
  if (differs(from.expiresOn, to.expiresOn)) b.expiresOn = to.expiresOn;
  const custom: Record<string, unknown> = {};
  for (const f of editableFields(fields)) {
    const v = to.custom[f.key];
    if (customChanged(from.custom[f.key], v)) custom[f.key] = customToWire(f, v, locale);
  }
  if (Object.keys(custom).length && !retyped) b.custom = custom;
  return b;
}

export const isEmptyPatch = (b: UpdateThingBody) => Object.keys(b).length === 0;
