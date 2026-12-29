import type { Proposal } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { rowsOf } from './confirm-rows';

const LOC = '0192f0c3-7c55-7000-8000-000000000001';
const CAR = '0192f0c3-7c55-7000-8000-000000000002';
const OIL = '0192f0c3-7c55-7000-8000-000000000003';

const proposal = (args: Record<string, unknown>, refs: Proposal['refs']): Proposal => ({
  id: 'p1',
  batchId: 'b1',
  turnId: 't1',
  locationId: LOC,
  tool: 'log_service',
  args,
  argsHash: '0',
  before: {},
  refs: { [LOC]: { kind: 'location', name: 'Home', path: [] }, ...refs },
  status: 'open',
  expiresAt: '2026-10-15T00:00:00Z',
});

describe('log_service rows', () => {
  it('names each line that takes stock: how much, 1 unless said, of what', () => {
    const [row] = rowsOf(
      proposal(
        {
          thing_id: CAR,
          serviced_on: '2026-10-14',
          lines: [
            { description: 'Oil change', consumable_thing_id: 'k7d-2qx', consumed_quantity: 4.5 },
            { description: 'Oil filter', consumable_thing_id: 'H4M9TR' },
            { description: 'Check-up' },
          ],
        },
        {
          [CAR]: { kind: 'thing', name: 'Corolla', path: [] },
          'k7d-2qx': { kind: 'thing', name: 'Engine oil', path: [] },
          [OIL]: { kind: 'thing', name: 'Engine oil', path: [] },
        },
      ),
    );
    expect(row?.verb).toBe('service');
    expect(row?.fields.filter((f) => f.key === 'stock').map((f) => f.after)).toEqual([
      { t: 'take', n: 4.5, name: 'Engine oil' },
      // Not in refs (not found when proposed): shown without a name, never the raw id.
      { t: 'take', n: 1 },
    ]);
    expect(row?.fields.find((f) => f.key === 'lines')?.after).toEqual({
      t: 'list',
      v: ['Oil change', 'Oil filter', 'Check-up'],
    });
  });

  it('shows the notes the service is logged with (#296)', () => {
    const [row] = rowsOf(
      proposal(
        { thing_id: CAR, serviced_on: '2026-10-14', notes: 'Wipers squeak in the rain.' },
        { [CAR]: { kind: 'thing', name: 'Corolla', path: [] } },
      ),
    );
    expect(row?.fields.find((f) => f.key === 'notes')?.after).toEqual({
      t: 'text',
      v: 'Wipers squeak in the rain.',
    });
  });
});

describe('log_fuel rows', () => {
  const fuel = (args: Record<string, unknown>) =>
    rowsOf({
      ...proposal(
        { thing_id: CAR, amount: 40, unit: 'L', ...args },
        { [CAR]: { kind: 'thing', name: 'Corolla', path: [] } },
      ),
      tool: 'log_fuel',
    })[0];

  it('shows the station, the time of the fill and a missed fill (#745, #746)', () => {
    const row = fuel({
      vendor: 'Wataniya Heliopolis',
      taken_at: '2026-12-10T08:15:00+02:00',
      missed_before: true,
    });
    expect(row?.verb).toBe('fuel');
    const field = (k: string) => row?.fields.find((f) => f.key === k)?.after;
    expect(field('vendor')).toEqual({ t: 'text', v: 'Wataniya Heliopolis' });
    expect(field('when')).toEqual({ t: 'at', v: '2026-12-10T08:15:00+02:00' });
    expect(field('missedBefore')).toEqual({ t: 'yes', v: true });
  });

  it('shows the fill’s note, as the form takes it', () => {
    const row = fuel({ note: 'Receipt from the glovebox' });
    expect(row?.fields.find((f) => f.key === 'notes')?.after).toEqual({
      t: 'text',
      v: 'Receipt from the glovebox',
    });
  });

  it('shows none of them when the fill leaves them out', () => {
    const keys = fuel({})?.fields.map((f) => f.key);
    expect(keys).toEqual(['amount']);
  });
});

describe('add_thing rows', () => {
  const SHELF = '0192f0c3-7c55-7000-8000-000000000004';
  const TYPE = '0192f0c3-7c55-7000-8000-000000000005';
  const add = (items: Record<string, unknown>[], refs: Proposal['refs'] = {}) =>
    rowsOf({ ...proposal({ items }, refs), tool: 'add_thing' });

  it('always says where: the place, a new place, or Unplaced in plain words', () => {
    const rows = add(
      [
        { name: 'Drill', place_id: SHELF },
        { name: 'Ladder', new_place: { name: 'Back wall' } },
        { name: 'Torch' },
      ],
      { [SHELF]: { kind: 'place', name: 'Shelf', path: ['Home'] } },
    );
    expect(rows.map((r) => r.fields.find((f) => f.key === 'where')?.after)).toEqual([
      { t: 'path', v: ['Home', 'Shelf'] },
      { t: 'path', v: ['Home', 'Back wall'], isNew: true },
      { t: 'unplaced' },
    ]);
    expect(rows.map((r) => r.editable?.where)).toEqual([
      { kind: 'place', id: SHELF },
      { kind: 'new' },
      { kind: 'unplaced' },
    ]);
  });

  it('shows the type Kept matched, else "not set" with the words the model used', () => {
    const rows = add(
      [{ name: 'Sofa', type: 'Furniture' }, { name: 'Drill', type: 'Drill' }, { name: 'Mug' }],
      { 'type:Furniture': { kind: 'type', id: TYPE, name: 'Furniture', path: [] } },
    );
    expect(rows.map((r) => r.fields.find((f) => f.key === 'type')?.after)).toEqual([
      { t: 'type', id: TYPE, name: 'Furniture' },
      { t: 'notSet', word: 'Drill' },
      { t: 'notSet' },
    ]);
    expect(rows.map((r) => r.editable?.typeId)).toEqual([TYPE, null, null]);
  });

  it('shows every field the item gets: colour, condition, purchase, owner, tags …', () => {
    const [row] = add([
      {
        name: 'Kettle',
        brand: 'Fieldbrand',
        model: 'FK-2',
        serial: 'FK-1',
        barcode: '501',
        colour: 'Blue',
        condition: 'good',
        notes: 'Spare lid',
        aliases: ['Travel kettle'],
        tags: ['Kitchen'],
        belongs_to: 'Murdock',
        manual_url: 'https://example.com/fk2',
        acquired_from: 'A gift from Alfred',
        expires_on: '2030-01-31',
        keep_at_least: 2,
        purchase: {
          purchased_on: '2026-09-01',
          price: '45.5',
          currency: 'EGP',
          shop: 'Corner shop',
        },
        custom: { voltage: 230 },
      },
    ]);
    const keys = row?.fields.map((f) => f.key);
    expect(keys).toEqual([
      'where',
      'type',
      'brand',
      'model',
      'serial',
      'barcode',
      'colour',
      'condition',
      'aliases',
      'tags',
      'owner',
      'bought',
      'price',
      'shop',
      'expires',
      'keepAtLeast',
      'manual',
      'acquiredFrom',
      'custom',
      'notes',
    ]);
    expect(row?.fields.find((f) => f.key === 'condition')?.after).toEqual({
      t: 'condition',
      v: 'good',
    });
    expect(row?.fields.find((f) => f.key === 'price')?.after).toEqual({
      t: 'money',
      amount: '45.5',
      currency: 'EGP',
    });
    expect(row?.fields.find((f) => f.key === 'acquiredFrom')?.after).toEqual({
      t: 'text',
      v: 'A gift from Alfred',
    });
    expect(row?.editable).toMatchObject({ colour: 'Blue', condition: 'good' });
  });

  it('shows a purchase with no price as its date and shop, with no price row', () => {
    const [row] = add([
      { name: 'Gift lamp', purchase: { purchased_on: '2026-08-15', shop: 'Souq' } },
    ]);
    const keys = row?.fields.map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['bought', 'shop']));
    expect(keys).not.toContain('price');
  });
});

describe('tag_things rows', () => {
  it('lists the tags added and taken off, and how many things', () => {
    const [row] = rowsOf({
      ...proposal({ thing_ids: [CAR, OIL], add: ['Camping'], remove: ['Old'] }, {}),
      tool: 'tag_things',
    });
    expect(row).toMatchObject({
      verb: 'change',
      target: null,
      count: { n: 2 },
      fields: [{ key: 'tags', after: { t: 'list', v: ['+ Camping', '− Old'] } }],
    });
  });
});

describe('create_place rows (#372)', () => {
  const HOME_ROOMS = '0192f0c3-7c55-7000-8000-000000000009';
  const make = (args: Record<string, unknown>) =>
    rowsOf({
      ...proposal(args, { [HOME_ROOMS]: { kind: 'place', name: 'Ground floor', path: ['Home'] } }),
      tool: 'create_place',
    });

  it('shows the size the room goes on the map at, with where it goes', () => {
    const [row] = make({
      location_id: LOC,
      parent_id: HOME_ROOMS,
      name: 'Balcony',
      width_cm: 80,
      length_cm: 358,
    });
    expect(row?.verb).toBe('newPlace');
    expect(row?.fields).toEqual([
      { key: 'under', after: { t: 'path', v: ['Home', 'Ground floor'] } },
      { key: 'size', after: { t: 'roomSize', w: 80, d: 358 } },
    ]);
  });

  it('shows no size where none was given', () => {
    const [row] = make({ location_id: LOC, parent_id: HOME_ROOMS, name: 'Hall' });
    expect(row?.fields.map((f) => f.key)).toEqual(['under']);
  });
});

describe('update_place rows (#313)', () => {
  const SHELF = '0192f0c3-7c55-7000-8000-000000000006';
  const HALL = '0192f0c3-7c55-7000-8000-000000000007';
  const STUDY = '0192f0c3-7c55-7000-8000-000000000008';
  const refs: Proposal['refs'] = {
    [SHELF]: { kind: 'place', name: 'Window shelf', path: ['Home', 'Study'] },
    [HALL]: { kind: 'place', name: 'Hall', path: ['Home'] },
    [STUDY]: { kind: 'place', name: 'Study', path: ['Home'] },
  };
  const change = (args: Record<string, unknown>, before: Record<string, unknown>) =>
    rowsOf({ ...proposal({ place_id: SHELF, ...args }, refs), tool: 'update_place', before });

  it('shows each field of the place form as it was and as it will be', () => {
    const [row] = change(
      {
        fields: {
          name: 'Book shelf',
          kind: 'closet',
          parent_id: HALL,
          child_order: 'custom',
          custom: { width_cm: 80 },
        },
      },
      { name: 'Window shelf', kind: 'room', parent_id: STUDY, child_order: 'name' },
    );
    expect(row).toMatchObject({
      verb: 'change',
      target: { kind: 'place', id: SHELF, name: 'Window shelf' },
    });
    expect(row?.fields).toEqual([
      {
        key: 'name',
        before: { t: 'text', v: 'Window shelf' },
        after: { t: 'text', v: 'Book shelf' },
      },
      {
        key: 'kind',
        before: { t: 'placeKind', v: 'room' },
        after: { t: 'placeKind', v: 'closet' },
      },
      {
        key: 'under',
        before: { t: 'path', v: ['Home', 'Study'] },
        after: { t: 'path', v: ['Home', 'Hall'] },
      },
      {
        key: 'order',
        before: { t: 'childOrder', v: 'name' },
        after: { t: 'childOrder', v: 'custom' },
      },
      { key: 'custom', after: { t: 'text', v: 'width_cm: 80' } },
    ]);
  });

  it('shows an icon as it was and as it will be, and going back to the kind’s', () => {
    const [set] = change({ fields: { icon: 'lucide:sofa' } }, { icon: 'lucide:tv' });
    expect(set?.fields).toEqual([
      {
        key: 'icon',
        before: { t: 'icon', v: 'lucide:tv' },
        after: { t: 'icon', v: 'lucide:sofa' },
      },
    ]);
    const [back] = change({ fields: { icon: null } }, { icon: null });
    expect(back?.fields).toEqual([{ key: 'icon', after: { t: 'icon', v: null } }]);
  });

  it('the top of the location is the location itself; a step up or down is its own row', () => {
    const [top] = change({ fields: { parent_id: null } }, { parent_id: STUDY });
    expect(top?.fields).toEqual([
      {
        key: 'under',
        before: { t: 'path', v: ['Home', 'Study'] },
        after: { t: 'path', v: ['Home'] },
      },
    ]);
    const [up] = change({ move: 'up' }, { parent_id: STUDY });
    expect(up?.fields).toEqual([{ key: 'step', after: { t: 'step', v: 'up' } }]);
    // Values Kept doesn't know are left out, never shown as the model wrote them.
    const [odd] = change({ move: 'sideways', fields: { child_order: 'newest' } }, {});
    expect(odd?.fields).toEqual([]);
  });

  it('shows a rack changed, each part as it was and as it will be (#484)', () => {
    const [row] = change(
      { fields: { rack: { units: 24, numbering: 'top', width: 10, mount: 'wall' } } },
      { rack: { units: 12, numbering: 'bottom', width: 19, mount: 'floor' } },
    );
    expect(row?.fields).toEqual([
      { key: 'rackUnits', before: { t: 'text', v: '12U' }, after: { t: 'text', v: '24U' } },
      {
        key: 'numbering',
        before: { t: 'numbering', v: 'bottom' },
        after: { t: 'numbering', v: 'top' },
      },
      { key: 'rackWidth', before: { t: 'rackWidth', v: 19 }, after: { t: 'rackWidth', v: 10 } },
      { key: 'mount', before: { t: 'mount', v: 'floor' }, after: { t: 'mount', v: 'wall' } },
    ]);
  });

  it('shows a layout change against the size it has, with where new ones go (#436)', () => {
    const drawers = { kind: 'drawers', columns: 1, rows: 3 };
    const [row] = change(
      { layout: { rows: 4, add_at: 'start' }, renumber: true },
      { layout: drawers },
    );
    expect(row?.fields).toEqual([
      {
        key: 'layout',
        before: { t: 'layout', ...drawers },
        after: {
          t: 'layout',
          kind: 'drawers',
          columns: 1,
          rows: 4,
          addAt: { axis: 'rows', at: 'start' },
          renumber: true,
        },
      },
    ]);
    // A column more on a grid goes at the right unless the model said otherwise.
    const [wider] = change(
      { layout: { columns: 3 }, renumber: false },
      { layout: { kind: 'grid', columns: 2, rows: 3 } },
    );
    expect(wider?.fields[0]?.after).toEqual({
      t: 'layout',
      kind: 'grid',
      columns: 3,
      rows: 3,
      addAt: { axis: 'cols', at: 'end' },
      renumber: false,
    });
    // Rows and columns both more: both ends are named.
    const [bigger] = change(
      { layout: { columns: 3, rows: 4, add_at: 'start' }, renumber: false },
      { layout: { kind: 'grid', columns: 2, rows: 3 } },
    );
    expect(bigger?.fields[0]?.after).toMatchObject({ addAt: { axis: 'both', at: 'start' } });
  });

  it('marks a layout that would take compartments out, never as harmless (#436)', () => {
    const [shelves] = change(
      { layout: { kind: 'levels' }, renumber: false },
      { layout: { kind: 'grid', columns: 2, rows: 2 } },
    );
    expect(shelves?.fields[0]?.after).toEqual({
      t: 'layout',
      kind: 'levels',
      columns: 1,
      rows: 2,
      fewer: true,
      renumber: false,
    });
    // A kind Kept doesn't know and a count that isn't one are left out.
    const [odd] = change({ layout: { kind: 'racks', columns: 'two' } }, {});
    expect(odd?.fields).toEqual([{ key: 'layout', after: { t: 'layout', renumber: false } }]);
  });

  it('shows the add-compartments row with the template as sent, and only what was given (#436)', () => {
    const [bare] = change({ template: 'bookcase' }, { has_layout: false });
    expect(bare?.verb).toBe('change');
    expect(bare?.fields).toEqual([
      { key: 'addCompartments', after: { t: 'addCompartments', from: 'bookcase' } },
    ]);
    const [full] = change(
      { template: 'My shelf', count: 4, orientation: 'side', code_pattern: '{parent}-{n}' },
      { has_layout: false },
    );
    expect(full?.fields).toEqual([
      {
        key: 'addCompartments',
        after: {
          t: 'addCompartments',
          from: 'My shelf',
          count: 4,
          orientation: 'side',
          codePattern: '{parent}-{n}',
        },
      },
    ]);
  });

  it('keeps a null code pattern as null, and a blank template name as a row (#436)', () => {
    const [none] = change({ template: 'chest', code_pattern: null }, { has_layout: false });
    expect(none?.fields[0]?.after).toEqual({
      t: 'addCompartments',
      from: 'chest',
      codePattern: null,
    });
    const [blank] = change({ template: '  ' }, { has_layout: false });
    expect(blank?.fields[0]?.after).toEqual({ t: 'addCompartments', from: '' });
  });

  it('marks the row when the place already has compartments (#436)', () => {
    const [row] = change({ template: 'chest' }, { has_layout: true });
    expect(row?.fields[0]?.after).toEqual({ t: 'addCompartments', from: 'chest', has: true });
  });

  it('shows a place set up as a rack with nothing before (#484)', () => {
    const [row] = change({ fields: { rack: { units: 6 } } }, { rack: null });
    expect(row?.fields).toEqual([{ key: 'rackUnits', after: { t: 'text', v: '6U' } }]);
  });
});

describe('turn_into_boxes rows (#313)', () => {
  const A = '0192f0c3-7c55-7000-8000-000000000009';
  const B = '0192f0c3-7c55-7000-8000-00000000000a';
  const refs: Proposal['refs'] = {
    [A]: { kind: 'place', name: 'Blue crate', path: ['Home', 'Landing'] },
    [B]: { kind: 'place', name: 'Red crate', path: ['Home', 'Landing'] },
  };
  const boxes = (ids: string[]) =>
    rowsOf({ ...proposal({ place_ids: ids }, refs), tool: 'turn_into_boxes' });

  it('one place: the place itself', () => {
    expect(boxes([A])[0]).toMatchObject({
      verb: 'box',
      target: { kind: 'place', id: A, name: 'Blue crate' },
      fields: [],
    });
  });

  it('several: how many, and each place by name', () => {
    expect(boxes([A, B])[0]).toMatchObject({
      verb: 'boxes',
      target: null,
      count: { n: 2 },
      fields: [{ key: 'places', after: { t: 'list', v: ['Blue crate', 'Red crate'] } }],
    });
  });
});

describe('update_thing rows', () => {
  it('shows each part of the purchase it changes, a cleared one as empty (#348)', () => {
    const [row] = rowsOf({
      ...proposal(
        {
          thing_id: CAR,
          fields: {
            purchase: {
              purchased_on: '2026-02-03',
              shop: null,
              on_receipt: 'Corolla 1.6',
              price: '650000',
              currency: 'EGP',
              notes: 'Bought used',
            },
          },
        },
        { [CAR]: { kind: 'thing', name: 'Corolla', path: [] } },
      ),
      tool: 'update_thing',
    });
    expect(row?.verb).toBe('change');
    expect(row?.fields.map((f) => [f.key, f.after])).toEqual([
      ['bought', { t: 'date', v: '2026-02-03' }],
      ['shop', { t: 'text', v: '' }],
      ['onReceipt', { t: 'text', v: 'Corolla 1.6' }],
      ['price', { t: 'money', amount: '650000', currency: 'EGP' }],
      ['purchaseNotes', { t: 'text', v: 'Bought used' }],
    ]);
  });

  it('shows a piece of gear’s height and where it is mounted in its rack (#373)', () => {
    const rows = (fields: Record<string, unknown>) =>
      rowsOf({
        ...proposal(
          { thing_id: CAR, fields },
          { [CAR]: { kind: 'thing', name: 'Switch', path: [] } },
        ),
        tool: 'update_thing',
      })[0]?.fields.map((f) => [f.key, f.after]);
    expect(rows({ rack_units: 1, rack_at: { u: 11, face: 'rear', full: false } })).toEqual([
      ['rackUnits', { t: 'text', v: '1U' }],
      ['rack', { t: 'rack', at: { u: 11, face: 'rear', full: false } }],
    ]);
    expect(rows({ rack_at: null })).toEqual([['rack', { t: 'rack', at: null }]]);
  });

  it('shows the unit gear moves into, as update_thing shows it (#547)', () => {
    const RACK = '0192f0c3-7c55-7000-8000-000000000009';
    const rows = (extra: Record<string, unknown>) =>
      rowsOf({
        ...proposal(
          { thing_id: CAR, to_place_id: RACK, ...extra },
          {
            [CAR]: { kind: 'thing', name: 'Switch', path: [] },
            [RACK]: { kind: 'place', name: 'Rack 1', path: ['Home', 'Office'] },
          },
        ),
        tool: 'move_thing',
      })[0]?.fields.map((f) => f.key);
    expect(rows({ rack_units: 2, rack_at: { u: 5, face: 'front', full: true } })).toEqual([
      'to',
      'rackUnits',
      'rack',
    ]);
    const [row] = rowsOf({
      ...proposal(
        { thing_id: CAR, to_place_id: RACK, rack_units: 2, rack_at: { u: 5, face: 'front' } },
        {
          [CAR]: { kind: 'thing', name: 'Switch', path: [] },
          [RACK]: { kind: 'place', name: 'Rack 1', path: ['Home', 'Office'] },
        },
      ),
      tool: 'move_thing',
    });
    expect(row?.fields.find((f) => f.key === 'rack')?.after).toEqual({
      t: 'rack',
      at: { u: 5, face: 'front', full: true },
    });
    expect(row?.fields.find((f) => f.key === 'rackUnits')?.after).toEqual({ t: 'text', v: '2U' });
    // Without a position, the card is as before.
    expect(rows({})).toEqual(['to']);
  });

  it('shows a real size in millimetres, and none when cleared (#484)', () => {
    const rows = (fields: Record<string, unknown>) =>
      rowsOf({
        ...proposal(
          { thing_id: CAR, fields },
          { [CAR]: { kind: 'thing', name: 'Storage box', path: [] } },
        ),
        tool: 'update_thing',
      })[0]?.fields.map((f) => [f.key, f.after]);
    expect(rows({ size: [330, 380, 300], inside: [310, 360, 280] })).toEqual([
      [
        'realSize',
        {
          t: 'realSize',
          outside: { w: 330, d: 380, h: 300 },
          inside: { w: 310, d: 360, h: 280 },
        },
      ],
    ]);
    // A cleared box is told from one not sent: only what changes shows.
    expect(rows({ size: null, inside: null })).toEqual([
      ['realSize', { t: 'realSize', outside: null, inside: null }],
    ]);
    expect(rows({ inside: null })).toEqual([['realSize', { t: 'realSize', inside: null }]]);
    expect(rows({ size: [330, 380, 300] })).toEqual([
      ['realSize', { t: 'realSize', outside: { w: 330, d: 380, h: 300 } }],
    ]);
  });
});

describe('return_thing rows', () => {
  it('shows how it came back and who took it back, as the return dialog does (#374)', () => {
    const [row] = rowsOf({
      ...proposal(
        {
          thing_id: CAR,
          quantity: 2,
          condition: 'broken',
          damaged: true,
          note: 'Chipped blade',
          taken_back_by: 'Bruce',
        },
        { [CAR]: { kind: 'thing', name: 'Jigsaw', path: [] } },
      ),
      tool: 'return_thing',
    });
    expect(row?.verb).toBe('return');
    expect(row?.count).toEqual({ n: 2 });
    expect(row?.fields).toEqual([
      { key: 'damaged', after: { t: 'yes', v: true } },
      { key: 'condition', after: { t: 'condition', v: 'broken' } },
      { key: 'notes', after: { t: 'text', v: 'Chipped blade' } },
      { key: 'takenBackBy', after: { t: 'text', v: 'Bruce' } },
    ]);
  });
});
