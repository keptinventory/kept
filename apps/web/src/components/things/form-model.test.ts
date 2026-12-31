import { describe, expect, it } from 'vitest';
import type { ResolvedField, ThingView } from '@/api/inventory/types';
import { merge } from '@/lib/three-way';
import {
  customToForm,
  editableFields,
  type FormValue,
  formValues,
  mergeFields,
  numberText,
  parseNumber,
  splitValues,
  toPatch,
  validate,
  westernNumber,
} from './form-model';

const field = (
  key: string,
  kind: ResolvedField['kind'],
  extra: Partial<ResolvedField> = {},
): ResolvedField => ({
  id: key,
  key,
  label: null,
  labelKey: key,
  kind,
  unit: null,
  options: null,
  repeatable: false,
  required: false,
  secret: false,
  sort: 0,
  archivedAt: null,
  source: { typeId: 't', via: 'own' },
  rowVersion: 1,
  ...extra,
});

const fields = [
  field('length', 'number', { unit: 'm' }),
  field('mac_address', 'text', { repeatable: true }),
  field('complete', 'boolean'),
  field('price', 'money'),
  field('linked_account', 'text', { secret: true }),
  field('old', 'text', { archivedAt: '2026-01-01' }),
];

const thing = {
  name: 'Cable',
  quantity: 3,
  brand: null,
  model: null,
  serial: null,
  barcode: null,
  colour: null,
  condition: null,
  notes: null,
  manualUrl: null,
  expiresOn: null,
  fields,
  custom: { length: 2, mac_address: ['a', 'b'], complete: true },
} as unknown as ThingView;

const messages = {
  nameRequired: 'required',
  tooLong: (n: number) => `max ${n}`,
  number: 'number',
  quantity: 'quantity',
  url: 'url',
  amount: 'amount',
  currency: 'currency',
  date: 'date',
  noLongerAChoice: (value: string) => `gone ${value}`,
};

describe('form model', () => {
  it('offers neither secret nor archived fields', () => {
    expect(editableFields(fields).map((f) => f.key)).toEqual([
      'length',
      'mac_address',
      'complete',
      'price',
    ]);
    expect(mergeFields(fields)).toContain('custom.length');
    expect(mergeFields(fields)).not.toContain('custom.linked_account');
  });

  it('reads Eastern Arabic and Persian digits and the Arabic decimal separator', () => {
    expect(westernNumber('١٬٢٠٠٫٥')).toBe('1200.5');
    expect(westernNumber('1,234')).toBe('1234');
    expect(westernNumber('1.234,5')).toBe('1234.5');
    expect(parseNumber('2,5')).toBe(2.5);
    expect(parseNumber('0,125')).toBe(0.125);
    expect(parseNumber('-2,5')).toBe(-2.5);
    expect(parseNumber('۴۲')).toBe(42);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNaN();
  });

  it('refuses commas that are neither grouping in threes nor a decimal comma', () => {
    expect(parseNumber('1,234,567.5')).toBe(1234567.5);
    expect(parseNumber('1234,567')).toBeNaN();
    expect(parseNumber('1,2,3')).toBeNaN();
    expect(parseNumber('12,3456')).toBeNaN();
  });

  it('turns only the changed values back into wire types', () => {
    const base = formValues(thing);
    expect(base.quantity).toBe('3');
    expect(base.custom.length).toBe('2');
    const mine = {
      ...base,
      quantity: '٤',
      model: '  X1 ',
      custom: {
        ...base.custom,
        length: '٢٫٥',
        complete: false,
        price: { amount: '١٢٠٠', currency: 'EGP' },
      },
    };
    expect(toPatch(base, mine, fields)).toEqual({
      quantity: 4,
      model: 'X1',
      custom: { length: 2.5, complete: false, price: { amount: '1200', currency: 'EGP' } },
    });
  });

  it("a new type is sent as typeId, without the old type's fields (#366)", () => {
    const base = formValues(thing);
    const mine = {
      ...base,
      typeId: 'new-type',
      name: 'Renamed',
      custom: { ...base.custom, length: '9' },
    };
    expect(toPatch(base, mine, fields)).toEqual({ name: 'Renamed', typeId: 'new-type' });
    // No type: a type of its own is all it sends.
    const none = { ...base, typeId: null };
    expect(toPatch(none, { ...none, typeId: 'new-type' }, fields)).toEqual({ typeId: 'new-type' });
  });

  it('clearing a value sends null, which removes it', () => {
    const base = formValues(thing);
    expect(toPatch(base, { ...base, custom: { ...base.custom, mac_address: [] } }, fields)).toEqual(
      {
        custom: { mac_address: null },
      },
    );
  });

  it('validates the changed fields only', () => {
    const base = formValues(thing);
    expect(validate(base, { ...base, name: ' ' }, fields, messages)).toEqual({ name: 'required' });
    expect(validate(base, { ...base, quantity: '1.5' }, fields, messages)).toEqual({
      quantity: 'quantity',
    });
    expect(
      validate(base, { ...base, custom: { ...base.custom, length: 'long' } }, fields, messages),
    ).toEqual({ 'custom.length': 'number' });
  });

  it('several choices: a value the type no longer offers is refused, once the field changes', () => {
    const ports = [field('ports', 'multi_select', { options: ['USB-C', 'HDMI'] })];
    const base = formValues({
      ...thing,
      fields: ports,
      custom: { ports: ['SCART'] },
    } as unknown as ThingView);
    const edit = (to: string[]) =>
      validate(base, { ...base, custom: { ports: to } }, ports, messages);
    expect(edit(['SCART'])).toEqual({});
    expect(edit(['SCART', 'HDMI'])).toEqual({ 'custom.ports': 'gone SCART' });
    expect(edit(['HDMI'])).toEqual({});
  });

  it('validates every value of a repeatable number or url field', () => {
    const listFields = [
      field('widths', 'number', { repeatable: true }),
      field('links', 'url', { repeatable: true }),
    ];
    const listThing = {
      ...thing,
      fields: listFields,
      custom: { widths: [1], links: [] },
    } as unknown as ThingView;
    const base = formValues(listThing);
    const edit = (custom: Record<string, string[]>) =>
      validate(base, { ...base, custom: { ...base.custom, ...custom } }, listFields, messages);
    expect(edit({ widths: ['1', 'wide'] })).toEqual({ 'custom.widths': 'number' });
    expect(edit({ links: ['https://example.com', 'example.com'] })).toEqual({
      'custom.links': 'url',
    });
    expect(edit({ widths: ['1', '2.5'], links: ['https://example.com'] })).toEqual({});
  });

  it('spaces, an empty list and an amount left empty are no value (#862)', () => {
    const one = [
      field('shelf', 'text', { required: true }),
      field('notes_2', 'text'),
      field('tags', 'text', { repeatable: true, required: true }),
      field('price', 'money', { required: true }),
    ];
    const base = formValues({
      ...thing,
      fields: one,
      custom: { shelf: 'B', tags: ['a'], price: { amount: '12', currency: 'EGP' } },
    } as unknown as ThingView);
    const to = (custom: Record<string, FormValue>) => ({
      ...base,
      custom: { ...base.custom, ...custom },
    });
    const none = { shelf: '  ', tags: [], price: { amount: ' ', currency: 'EGP' } };
    expect(validate(base, to(none), one, messages)).toEqual({
      'custom.shelf': 'required',
      'custom.tags': 'required',
      'custom.price': 'required',
    });
    // Not required: removed, never sent as spaces.
    const free = one.map((f) => ({ ...f, required: false }));
    expect(validate(base, to(none), free, messages)).toEqual({});
    expect(toPatch(base, to({ ...none, notes_2: '  ' }), free)).toEqual({
      custom: { shelf: null, tags: null, price: null },
    });
  });

  it('an amount needs a currency, and each of several dates has to be one (#862)', () => {
    const one = [field('price', 'money'), field('checks', 'date', { repeatable: true })];
    const base = formValues({ ...thing, fields: one, custom: {} } as unknown as ThingView);
    const to = (custom: Record<string, FormValue>) => ({
      ...base,
      custom: { ...base.custom, ...custom },
    });
    expect(validate(base, to({ price: { amount: '5', currency: '' } }), one, messages)).toEqual({
      'custom.price': 'currency',
    });
    for (const bad of ['tomorrow', '2026-02-30', '14/03/2026'])
      expect(validate(base, to({ checks: ['2026-03-14', bad] }), one, messages)).toEqual({
        'custom.checks': 'date',
      });
    const good = to({ checks: ['2026-03-14', '٢٠٢٦-٠٩-١٤'] });
    expect(validate(base, good, one, messages)).toEqual({});
    expect(toPatch(base, good, one)).toEqual({
      custom: { checks: ['2026-03-14', '2026-09-14'] },
    });
  });

  it('an amount that was never there may stay out of a required field (#862)', () => {
    const worth = field('worth', 'money', { required: true });
    const none = formValues({ ...thing, fields: [worth], custom: {} } as unknown as ThingView);
    expect(none.custom.worth).toBeNull();
    const typedAndCleared = { ...none, custom: { worth: { amount: '', currency: 'EGP' } } };
    expect(validate(none, typedAndCleared, [worth], messages)).toEqual({});
    expect(toPatch(none, typedAndCleared, [worth])).toEqual({});
    const had = { ...none, custom: { worth: { amount: '5', currency: 'EGP' } } };
    expect(validate(had, typedAndCleared, [worth], messages)).toHaveProperty('custom.worth');
  });

  it('a list in a field that takes one value now shows them all', () => {
    expect(customToForm(field('pipe', 'text'), ['Copper', 'PEX'])).toBe('Copper, PEX');
    expect(customToForm(field('size', 'number'), [1.5, 2], 'de')).toBe('1,5, 2');
    expect(customToForm(field('pipe', 'text'), { amount: '5', currency: 'EGP' })).toBe('');
  });

  it('merges per custom key, so different fields never conflict', () => {
    const base = formValues(thing);
    const mine = { ...base, custom: { ...base.custom, length: '3' } };
    const theirs = { ...base, custom: { ...base.custom, complete: false } };
    const { merged, conflicts } = merge(base, mine, theirs, mergeFields(fields));
    expect(conflicts).toEqual([]);
    expect(merged.custom).toMatchObject({ length: '3', complete: false });
    expect(toPatch(theirs, merged, fields)).toEqual({ custom: { length: 3 } });
  });
});

describe('a repeatable field’s text as its values (#664)', () => {
  it('splits at a comma or an Arabic comma, trims, and drops empty parts', () => {
    expect(splitValues('Vitamin D3 25 mcg, Magnesium 200 mg')).toEqual([
      'Vitamin D3 25 mcg',
      'Magnesium 200 mg',
    ]);
    expect(splitValues(' a ,, b ،c , ')).toEqual(['a', 'b', 'c']);
    expect(splitValues('')).toEqual([]);
  });

  // Where the reader writes a decimal comma, a comma between two digits is the decimal mark, so
  // "2,5" stays one value; a comma before a space or a non-digit still separates.
  it.each(['de', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi'])(
    'keeps a decimal comma in a number field in %s',
    (locale) => {
      expect(splitValues('2,5, 3,75', locale)).toEqual(['2,5', '3,75']);
      expect(splitValues('2,5, 3,75', locale).map((x) => parseNumber(x, locale))).toEqual([
        2.5, 3.75,
      ]);
      expect(splitValues('0,5,', locale)).toEqual(['0,5']);
      expect(splitValues('2, 5', locale)).toEqual(['2', '5']);
      expect(splitValues('1.234,5 ، 7', locale).map((x) => parseNumber(x, locale))).toEqual([
        1234.5, 7,
      ]);
    },
  );

  it('splits at every comma where the decimal mark is a point (guards: en, zh, Arabic)', () => {
    expect(splitValues('2.5, 3', 'en')).toEqual(['2.5', '3']);
    expect(splitValues('1,5', 'en')).toEqual(['1', '5']);
    expect(splitValues('1,5', 'zh')).toEqual(['1', '5']);
    expect(
      splitValues('٢٫٥، ٣', 'ar-u-nu-arab').map((x) => parseNumber(x, 'ar-u-nu-arab')),
    ).toEqual([2.5, 3]);
    expect(splitValues('1,5', 'ar-u-nu-latn')).toEqual(['1', '5']);
  });
});

// A number field is read the way its reader writes numbers (the same rule as amount fields, #474):
// "1,875" is one and seven eighths in German and one thousand eight hundred and seventy-five in
// English. Read the other way, it is a silent 1000× error.
describe('a number read in the reader’s language', () => {
  const COMMA_DECIMAL = ['de', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'en-DE'];

  it.each(COMMA_DECIMAL)('%s: the comma is the decimal mark, points group', (locale) => {
    expect(parseNumber('1,875', locale)).toBe(1.875);
    expect(parseNumber('1.875', locale)).toBe(1875);
    expect(parseNumber('1.000', locale)).toBe(1000);
    expect(parseNumber('1.234,5', locale)).toBe(1234.5);
    expect(parseNumber('0,5', locale)).toBe(0.5);
    expect(parseNumber('-2,25', locale)).toBe(-2.25);
    expect(parseNumber('12,3456', locale)).toBe(12.3456);
    expect(parseNumber('', locale)).toBeNull();
  });

  it.each(COMMA_DECIMAL)('%s: what can’t be told apart is not a number', (locale) => {
    expect(parseNumber('0.125', locale)).toBeNaN();
    expect(parseNumber('1234.567', locale)).toBeNaN();
    expect(parseNumber('1,234,567', locale)).toBeNaN();
    expect(parseNumber('1,234.5', locale)).toBeNaN();
    expect(parseNumber('2-1', locale)).toBeNaN();
    expect(parseNumber('abc', locale)).toBeNaN();
  });

  it.each(['en', 'zh', 'ar-u-nu-latn'])(
    '%s: the point is the decimal mark, commas group',
    (locale) => {
      expect(parseNumber('1,875', locale)).toBe(1875);
      expect(parseNumber('1.875', locale)).toBe(1.875);
      expect(parseNumber('1.000', locale)).toBe(1);
      expect(parseNumber('1,234.5', locale)).toBe(1234.5);
      // A comma that can't be grouping is a decimal comma, as in every amount field (D172).
      expect(parseNumber('1.234,5', locale)).toBe(1234.5);
      expect(parseNumber('0,5', locale)).toBe(0.5);
      expect(parseNumber('-2,25', locale)).toBe(-2.25);
      expect(parseNumber('1234,567', locale)).toBeNaN();
    },
  );

  it('Arabic with Eastern digits: ٫ is the decimal mark, ٬ groups in threes only', () => {
    const ar = 'ar-u-nu-arab';
    expect(parseNumber('١٫٨٧٥', ar)).toBe(1.875);
    expect(parseNumber('١٬٨٧٥', ar)).toBe(1875);
    expect(parseNumber('١٬٠٠٠', ar)).toBe(1000);
    expect(parseNumber('١٬٢٣٤٫٥', ar)).toBe(1234.5);
    expect(parseNumber('٠٫٥', ar)).toBe(0.5);
    expect(parseNumber('-٢٫٢٥', ar)).toBe(-2.25);
    expect(parseNumber('١٢٬٣٤', ar)).toBeNaN();
    expect(parseNumber('١٬٥', ar)).toBeNaN();
  });

  it('٬ groups as a comma does, in every language', () => {
    for (const locale of ['de', 'en', 'ar-u-nu-arab', 'ar-u-nu-latn']) {
      expect([locale, parseNumber('١٢٬٣٤', locale)]).toEqual([locale, Number.NaN]);
      expect([locale, parseNumber('١٢٬٣٤٥', locale)]).toEqual([locale, 12345]);
    }
    expect(Number(westernNumber('١٢٬٣٤'))).toBeNaN();
  });

  it('a number field shows a number the way it reads it back, in every language', () => {
    const tags = [
      'ar-u-nu-arab',
      'ar-u-nu-latn',
      'de',
      'en',
      'en-DE',
      'es',
      'fr',
      'it',
      'pl',
      'uk',
      'vi',
      'zh',
      'sv',
    ];
    const values = [0, 0.5, 1.875, 1000, 1234.5, -2.25, 12345.6789, 1.23456789, 1e-7, 2e12];
    for (const tag of tags) {
      for (const n of values) {
        expect([tag, n, parseNumber(numberText(n, tag), tag)]).toEqual([tag, n, n]);
      }
    }
    expect(numberText(1.875, 'de')).toBe('1,875');
    expect(numberText(1234.5, 'de')).toBe('1234,5');
    expect(numberText(-2.25, 'ar-u-nu-arab')).toBe('-٢٫٢٥');
    expect(numberText('1.875', 'en')).toBe('1.875');
    expect(numberText(null, 'de')).toBe('');
    expect(numberText('not a number', 'de')).toBe('not a number');
  });

  it('the edit form shows a thing’s numbers that way, and saving it unchanged sends nothing', () => {
    const typed = {
      ...thing,
      quantity: 1000,
      fields: [...fields, field('lengths', 'number', { repeatable: true })],
      custom: { length: 1.875, lengths: [1.875, 2] },
    } as unknown as ThingView;
    const base = formValues(typed, 'de');
    expect(base.quantity).toBe('1000');
    expect(base.custom.length).toBe('1,875');
    expect(base.custom.lengths).toEqual(['1,875', '2']);
    expect(toPatch(base, { ...base }, typed.fields, 'de')).toEqual({});
    const mine = { ...base, custom: { ...base.custom, lengths: ['1,875', '2', '3,5'] } };
    expect(toPatch(base, mine, typed.fields, 'de')).toEqual({
      custom: { lengths: [1.875, 2, 3.5] },
    });
  });
});
