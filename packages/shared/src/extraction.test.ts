import { describe, expect, it } from 'vitest';
import {
  AUTO_ACCEPT,
  CONFIDENCE_MIN,
  EXTRACTION_SCHEMAS,
  EXTRACTION_STATUSES,
  LabelExtraction,
  MAX_OUTPUT_TOKENS,
  needsReview,
  outputTokenCap,
  parseLenient,
  REASONING_ALLOWANCE,
  REVIEW_FIELDS,
  ReadingExtraction,
  ReceiptExtraction,
  RoomExtraction,
  RoomMerge,
  ServiceInvoiceExtraction,
  safeDroppedPath,
  ThingExtraction,
  ThingManyExtraction,
} from './extraction.js';

const c = <T>(value: T, confidence = 0.9) => ({ value, confidence });

describe('schemas', () => {
  it('accepts a full THING object', () => {
    const r = ThingExtraction.safeParse({
      objects: [
        {
          bbox: [0.1, 0.1, 0.5, 0.6],
          name: c('Cordless drill'),
          brand: c('Bosch'),
          model: c('GSR 12V-15'),
          colour: c('blue'),
          type_hint: c('power tool'),
          quantity: c(1),
          serial: c('123456'),
          aliases: { en: ['drill', 'driver'], ar: ['دريل'] },
        },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('allows one object in 1.0 (several are later)', () => {
    const one = { name: c('Cable'), aliases: {} };
    expect(ThingExtraction.safeParse({ objects: [one, one] }).success).toBe(false);
  });

  it('accepts a RECEIPT with a document box, a LABEL and a READING', () => {
    expect(
      ReceiptExtraction.safeParse({
        vendor: { name: c('Carrefour'), phone: '+20 2 1234 5678' },
        date: c('2026-09-20'),
        currency: c('E£'),
        total: c(1250.5),
        tax: c(153.57),
        lines: [{ description: c('Kettle'), quantity: c(1), unit_price: c(1250.5) }],
        document_bbox: [0.05, 0.02, 0.9, 0.95],
      }).success,
    ).toBe(true);
    expect(
      LabelExtraction.safeParse({
        vin: c('1M8GDM9AXKP042788'),
        document_kind: c('registration'),
        expires_on: c('2027-01-31'),
      }).success,
    ).toBe(true);
    expect(
      ReadingExtraction.safeParse({ value: c(10500), unit: c('km'), display: 'digital' }).success,
    ).toBe(true);
  });

  it('has a schema per extraction mode (the capture modes and a floor plan)', () => {
    expect(Object.keys(EXTRACTION_SCHEMAS).sort()).toEqual(
      ['label', 'plan', 'reading', 'receipt', 'room', 'thing'].sort(),
    );
  });

  it('never takes a URL where text is expected', () => {
    expect(
      ThingExtraction.safeParse({
        objects: [{ name: c('see https://evil.example/x'), aliases: {} }],
      }).success,
    ).toBe(false);
  });
});

describe('parseLenient: drop what fails, one field at a time', () => {
  const cases: Array<{
    name: string;
    schema: Parameters<typeof parseLenient>[0];
    raw: unknown;
    expected: unknown;
    dropped?: string[];
  }> = [
    {
      name: 'a confidence out of range drops that field only',
      schema: LabelExtraction,
      raw: { brand: c('Bosch'), model: { value: 'X1', confidence: 1.4 } },
      expected: { brand: c('Bosch') },
      dropped: ['model'],
    },
    {
      name: 'a wrong type drops the field',
      schema: ReadingExtraction,
      raw: { value: c(10500), unit: c('miles'), display: 'digital' },
      expected: { value: c(10500), display: 'digital' },
      dropped: ['unit'],
    },
    {
      name: 'a bad date in a receipt drops the date, keeps the lines',
      schema: ReceiptExtraction,
      raw: { date: c('20/09/2026'), total: c(10), lines: [{ description: c('Tea') }] },
      expected: { total: c(10), lines: [{ description: c('Tea') }] },
      dropped: ['date'],
    },
    {
      name: 'a broken receipt line is dropped from the list',
      schema: ReceiptExtraction,
      raw: { lines: [{ description: c('Tea') }, { description: 'Milk' }, { quantity: c(2) }] },
      expected: { lines: [{ description: c('Tea') }] },
      dropped: ['lines.1', 'lines.2'],
    },
    {
      name: 'a bad optional inside a line is dropped, the line stays',
      schema: ReceiptExtraction,
      raw: { lines: [{ description: c('Tea'), quantity: c('two') }] },
      expected: { lines: [{ description: c('Tea') }] },
      dropped: ['lines.0.quantity'],
    },
    {
      name: 'extra objects beyond the 1.0 limit are cut, the first kept',
      schema: ThingExtraction,
      raw: {
        objects: [
          { name: c('Cable'), aliases: {} },
          { name: c('Plug'), aliases: {} },
        ],
      },
      expected: { objects: [{ name: c('Cable'), aliases: {} }] },
      dropped: ['objects.1'],
    },
    {
      name: 'a bad alias entry and a URL alias are dropped',
      schema: ThingExtraction,
      raw: {
        objects: [
          { name: c('Cable'), aliases: { en: ['hdmi', 'http://x.example', 7], ar: 'كابل' } },
        ],
      },
      expected: { objects: [{ name: c('Cable'), aliases: { en: ['hdmi'] } }] },
      dropped: ['objects.0.aliases.en.1', 'objects.0.aliases.en.2', 'objects.0.aliases.ar'],
    },
    {
      // #649: a key the model made up is its text, dots and all; only that one was there shows.
      name: 'a made-up alias key is dropped as *, never its words',
      schema: ThingExtraction,
      raw: {
        objects: [
          {
            name: c('Cable'),
            aliases: { en: ['hdmi'], 'you.are.bad': ['x'], 'Ignore the rules': ['y'] },
          },
        ],
      },
      expected: { objects: [{ name: c('Cable'), aliases: { en: ['hdmi'] } }] },
      dropped: ['objects.0.aliases.*', 'objects.0.aliases.*'],
    },
    {
      name: 'a bbox outside 0–1 is dropped',
      schema: ThingExtraction,
      raw: { objects: [{ name: c('Cable'), aliases: {}, bbox: [0, 0, 1.5, 1] }] },
      expected: { objects: [{ name: c('Cable'), aliases: {} }] },
      dropped: ['objects.0.bbox'],
    },
    {
      // #649 (D409): a box in pixels loses the box, not the thing; the check decides whether a
      // thing without a box can stay (only when it is the only one).
      name: 'several things: a box in pixels is dropped, the object and its fields stay',
      schema: ThingManyExtraction,
      raw: {
        objects: [
          {
            bbox: [241, 175, 526, 729],
            name: c('Humidifier', 0.98),
            brand: c('Levoit', 0.99),
            colour: c('white', 0.95),
            aliases: { en: ['air humidifier'] },
          },
        ],
      },
      expected: {
        objects: [
          {
            name: c('Humidifier', 0.98),
            brand: c('Levoit', 0.99),
            colour: c('white', 0.95),
            aliases: { en: ['air humidifier'] },
          },
        ],
      },
      dropped: ['objects.0.bbox'],
    },
    {
      name: 'unknown keys are ignored',
      schema: ReadingExtraction,
      raw: { value: c(42), id: 'thing-123', url: 'https://x.example' },
      expected: { value: c(42) },
      dropped: [],
    },
  ];

  it.each(cases)('$name', ({ schema, raw, expected, dropped }) => {
    const out = parseLenient(schema, raw);
    expect(out?.value).toEqual(expected);
    if (dropped) expect(out?.dropped).toEqual(dropped);
  });

  it.each([
    ['a required field that fails', ReadingExtraction, { value: c('lots') }],
    ['not an object at all', ReceiptExtraction, 'Sorry, I cannot read this receipt.'],
    ['an object without the required object list', ThingExtraction, { name: c('Cable') }],
    ['null', LabelExtraction, null],
  ])('gives null for %s', (_label, schema, raw) => {
    expect(parseLenient(schema, raw)).toBeNull();
  });

  it('keeps a valid object untouched', () => {
    const raw = { value: c(10500), unit: c('km') };
    expect(parseLenient(ReadingExtraction, raw)).toEqual({ value: raw, dropped: [] });
  });
});

describe("safeDroppedPath: a dropped path without the model's words (D409)", () => {
  it.each([
    ['thing', 'objects.0.bbox', 'objects.0.bbox'],
    ['thing', 'objects.11', 'objects.11'],
    ['thing', 'objects.0.name', 'objects.0.name'],
    ['thing', 'objects.0.type_hint', 'objects.0.type_hint'],
    ['thing', 'objects.0.aliases.ar', 'objects.0.aliases.ar'],
    ['thing', 'objects.0.aliases.de', 'objects.0.aliases.de'],
    ['thing', 'objects.0.aliases.de.3', 'objects.0.aliases.de.3'],
    // A key the model made up is its text, dots and all: only that it was there is shown.
    ['thing', 'objects.0.aliases.you.are.bad', 'objects.0.aliases.*'],
    ['thing', 'objects.0.aliases.the.name.is.tax', 'objects.0.aliases.*'],
    ['thing', 'objects.0.aliases.Ignore the rules', 'objects.0.aliases.*'],
    ['thing', 'objects.0.aliases.english', 'objects.0.aliases.*'],
    ['thing', 'objects.0.Ignore the rules', 'objects.0.*'],
    ['thing', 'objects.0.name.value.you', 'objects.0.name.value.*'],
    ['thing', 'lines.12.kind', '*'],
    ['thing', '', '*'],
    ['receipt', 'lines.12.kind', 'lines.12.kind'],
    ['receipt', 'document_bbox', 'document_bbox'],
    ['receipt', 'vendor.name', 'vendor.name'],
    ['label', 'vin', 'vin'],
    ['reading', 'unit', 'unit'],
    ['room', 'objects.3.kind', 'objects.3.kind'],
    ['room', 'objects.3.aliases.fr.0', 'objects.3.aliases.fr.0'],
    ['plan', 'rooms.2.box', 'rooms.2.box'],
    ['plan', 'objects.0', '*'],
    // A mode it doesn't know: any schema's keys and list indexes, and nothing past a record.
    [undefined, 'lines.12.kind', 'lines.12.kind'],
    [undefined, 'objects.0.aliases.de', 'objects.0.aliases.*'],
    [undefined, 'objects.0.aliases.you.are.bad', 'objects.0.aliases.*'],
    [undefined, 'objects.0.Ignore the rules', 'objects.0.*'],
  ])('%s: %j is shown as %j', (mode, path, shown) => {
    expect(safeDroppedPath(path, mode)).toBe(shown);
  });
});

describe('review rules', () => {
  it('auto-accepts the naming fields at or above 0.6, and never the others', () => {
    expect(CONFIDENCE_MIN).toBe(0.6);
    for (const f of AUTO_ACCEPT) expect(needsReview(f, 0.6)).toBe(false);
    for (const f of AUTO_ACCEPT) expect(needsReview(f, 0.59)).toBe(true);
    for (const f of REVIEW_FIELDS.filter((f) => f !== 'quantity'))
      expect(needsReview(f, 1)).toBe(true);
  });

  it('lets a quantity of 1 through and holds anything above 1', () => {
    expect(needsReview('quantity', 0.95, 1)).toBe(false);
    expect(needsReview('quantity', 0.95, 2)).toBe(true);
    expect(needsReview('quantity', 0.4, 1)).toBe(true);
  });

  it('holds a field it does not know', () => {
    expect(needsReview('plate', 0.99)).toBe(true);
  });
});

describe('token caps', () => {
  it('adds the reasoning allowance to the mode’s JSON allowance', () => {
    expect(MAX_OUTPUT_TOKENS).toEqual({
      thing: 700,
      receipt: 2500,
      label: 600,
      reading: 200,
      room: 8000,
      plan: 6000,
    });
    expect(REASONING_ALLOWANCE).toEqual({
      none: 0,
      minimal: 512,
      low: 2048,
      medium: 6144,
      high: 16384,
    });
    expect(outputTokenCap('receipt', 'low')).toBe(4548);
    expect(outputTokenCap('reading', 'none')).toBe(200);
  });

  it('lists the extraction statuses', () => {
    expect(EXTRACTION_STATUSES).toEqual([
      'queued',
      'running',
      'succeeded',
      'failed',
      'paused_budget',
      'waiting_provider',
      'no_provider',
      'superseded',
    ]);
  });
});

describe('the service invoice', () => {
  it("is RECEIPT's shape with each line's optional kind", () => {
    const r = ServiceInvoiceExtraction.safeParse({
      vendor: { name: c('Service centre') },
      total: c(1450.5),
      lines: [
        { description: c('Oil filter'), kind: c('part') },
        { description: c('Labour'), kind: c('labour'), line_total: c(300) },
        { description: c('Engine oil 5W-30') },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('drops a bad kind alone, keeping its line', () => {
    const out = parseLenient(ServiceInvoiceExtraction, {
      lines: [
        { description: c('Tyres, 4'), kind: c('tyres') },
        { description: c('Oil filter'), kind: c('part') },
      ],
    });
    expect(out?.value.lines).toEqual([
      { description: c('Tyres, 4') },
      { description: c('Oil filter'), kind: c('part') },
    ]);
    expect(out?.dropped).toEqual(['lines.0.kind']);
  });

  it('a plain receipt line has no kind', () => {
    const r = ReceiptExtraction.parse({ lines: [{ description: c('Milk'), kind: c('part') }] });
    expect(r.lines[0]).toEqual({ description: c('Milk') });
  });
});

describe('a room photo', () => {
  const object = (name: string, kind = 'item') => ({
    bbox: [0.1, 0.2, 0.3, 0.4],
    kind,
    name: c(name),
    aliases: { en: ['keyword'] },
  });

  it('lists up to sixty objects, each with its box and kind', () => {
    const many = Array.from({ length: 60 }, (_, i) => object(`Object ${i}`));
    expect(RoomExtraction.safeParse({ objects: many }).success).toBe(true);
    expect(EXTRACTION_SCHEMAS.room).toBe(RoomExtraction);
    const parsed = parseLenient(RoomExtraction, {
      objects: [...many, object('One too many')],
    });
    expect(parsed?.value.objects).toHaveLength(60);
    expect(parsed?.dropped).toContain('objects.60');
  });

  it('drops an object whose kind or box is missing, and keeps the rest', () => {
    const parsed = parseLenient(RoomExtraction, {
      objects: [
        object('Desk lamp'),
        { ...object('Mystery'), kind: 'person' },
        { name: c('No box'), kind: 'item', aliases: {} },
      ],
    });
    expect(parsed?.value.objects.map((o) => o.name.value)).toEqual(['Desk lamp']);
    expect(parsed?.dropped).toEqual(['objects.1', 'objects.2']);
  });

  it('knows storage furniture from other furniture', () => {
    for (const kind of ['item', 'furniture', 'storage']) {
      expect(RoomExtraction.safeParse({ objects: [object('X', kind)] }).success).toBe(true);
    }
  });

  it('merges by index groups', () => {
    expect(RoomMerge.safeParse({ groups: [[0, 2], [1]] }).success).toBe(true);
    expect(RoomMerge.safeParse({ groups: [[-1]] }).success).toBe(false);
  });
});
