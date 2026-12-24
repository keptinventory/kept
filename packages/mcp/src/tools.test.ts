import { MODULE_IDS, PLACE_LAYOUT_LIMITS } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  FORBIDDEN_TOOL_NAME,
  idOrCode,
  isToolName,
  parseRef,
  TOOL_DEFS,
  TOOL_NAMES,
  type ToolDef,
} from './tools.js';

const defs = Object.entries(TOOL_DEFS) as [string, ToolDef][];

/** The tool table. */
const TABLE: Record<
  string,
  [scope: 'read' | 'write', module: string | null, since: number | '1.x']
> = {
  capabilities: ['read', null, 6],
  list_locations: ['read', null, 6],
  search_things: ['read', null, 6],
  where_is: ['read', null, 6],
  get_thing: ['read', null, 6],
  list_contents: ['read', null, 6],
  thing_history: ['read', null, 6],
  find_documents: ['read', null, 6],
  upcoming: ['read', 'schedules', 4],
  add_thing: ['write', null, 6],
  update_thing: ['write', null, 6],
  move_thing: ['write', null, 6],
  mark_seen: ['write', null, 6],
  create_place: ['write', null, 6],
  attach_link: ['write', null, 6],
  log_reading: ['write', null, 6],
  lend_thing: ['write', 'lending', 4],
  return_thing: ['write', 'lending', 4],
  borrow_thing: ['write', 'lending', 4],
  complete_schedule: ['write', 'schedules', 4],
  snooze_schedule: ['write', 'schedules', 4],
  add_warranty: ['write', 'warranties', 4],
  open_claim: ['write', 'warranties', 4],
  update_claim: ['write', 'warranties', 4],
  log_service: ['write', null, 5],
  log_fuel: ['write', 'fuel', 5],
  adjust_stock: ['write', 'consumables', 7],
  // Moving mode (1.x), MCP only.
  list_moves: ['read', 'moving', '1.x'],
  get_move: ['read', 'moving', '1.x'],
  start_move: ['write', 'moving', '1.x'],
  add_box: ['write', 'moving', '1.x'],
  pack_into_box: ['write', 'moving', '1.x'],
  set_box_status: ['write', 'moving', '1.x'],
  unpack_box: ['write', 'moving', '1.x'],
  // Tags (1.x, #209).
  list_tags: ['read', null, '1.x'],
  tag_things: ['write', null, '1.x'],
  // Places (1.x, #313): the app's place form, and Turn places into boxes.
  update_place: ['write', null, '1.x'],
  turn_into_boxes: ['write', null, '1.x'],
  // A thing's lifecycle (1.x): sold, given away, put away, and back in use. MCP only.
  change_lifecycle: ['write', null, '1.x'],
  // Furniture templates (1.x, #432): listed at both doors; made and changed over MCP only.
  list_place_templates: ['read', null, '1.x'],
  create_place_template: ['write', null, '1.x'],
  update_place_template: ['write', null, '1.x'],
  // Thing links (1.x, #631): the thing page's Links, MCP only.
  link_things: ['write', null, '1.x'],
  unlink_things: ['write', null, '1.x'],
  // Schedules (1.x, #620): the schedule sheet's New schedule and Edit, MCP only.
  create_schedule: ['write', 'schedules', '1.x'],
  update_schedule: ['write', 'schedules', '1.x'],
  // Things as drafts for the Inbox (1.x, #501), MCP only.
  draft_thing: ['write', null, '1.x'],
};

const MCP_ONLY = [
  'list_moves',
  'get_move',
  'start_move',
  'add_box',
  'pack_into_box',
  'set_box_status',
  'unpack_box',
  'change_lifecycle',
  'create_place_template',
  'update_place_template',
  'link_things',
  'unlink_things',
  'create_schedule',
  'update_schedule',
  'draft_thing',
];

describe('TOOL_DEFS', () => {
  it('is exactly the plan’s table: scope, module and step', () => {
    expect(Object.keys(TOOL_DEFS).sort()).toEqual(Object.keys(TABLE).sort());
    for (const [name, d] of defs) expect([d.scope, d.module, d.since]).toEqual(TABLE[name]);
    expect(TOOL_NAMES).toHaveLength(47);
  });

  it('offers every tool at both doors but Moving mode’s, change_lifecycle, the template writes, thing links, the schedule writes and draft_thing, which only MCP is offered', () => {
    for (const [name, d] of defs) {
      expect([...d.doors].sort(), name).toEqual(
        MCP_ONLY.includes(name) ? ['mcp'] : ['assistant', 'mcp'],
      );
      expect(Object.isFrozen(d.doors)).toBe(true);
    }
  });

  it('draft_thing takes add_thing’s items; a new place is read only to say it was left out', () => {
    const add = Object.keys(TOOL_DEFS.add_thing.input.shape.items.element.shape).sort();
    const draft = Object.keys(TOOL_DEFS.draft_thing.input.shape.items.element.shape).sort();
    expect(draft).toEqual(add);
    const input = TOOL_DEFS.draft_thing.input;
    const item = { name: 'Kettle', purchase: { shop: 'Ace', price: '39.99', currency: 'EUR' } };
    expect(input.safeParse({ items: [item] }).success).toBe(true);
    // Kept to be reported in not_set, never made: the schema the model reads says so.
    const parsed = input.parse({ items: [{ ...item, new_place: { name: 'Attic' } }] }) as {
      items: Record<string, unknown>[];
    };
    expect(parsed.items[0]?.new_place).toEqual({ name: 'Attic' });
    expect(TOOL_DEFS.draft_thing.input.shape.items.element.shape.new_place.description).toMatch(
      /not_set/,
    );
    const notSet = TOOL_DEFS.draft_thing.output.shape.not_set.unwrap().element;
    expect(
      notSet.parse({ item: 0, field: 'new_place', untrusted: { value: 'Attic' } }),
    ).toBeTruthy();
    expect(
      notSet.parse({ item: 0, field: 'belongs_to', untrusted: { value: 'Murdock' } }),
    ).toBeTruthy();
    // A draft makes no tag and no person: the descriptions the model reads say so, not add_thing's.
    const shape = TOOL_DEFS.draft_thing.input.shape.items.element.shape;
    for (const field of ['tags', 'belongs_to'] as const) {
      expect(shape[field].description, field).toMatch(/not_set/);
      expect(shape[field].description, field).not.toMatch(/makes one/);
    }
    expect(input.safeParse({ items: [] }).success).toBe(false);
    expect(TOOL_DEFS.draft_thing.annotations.destructiveHint).toBe(false);
  });

  it('moving: a box status is packed or in transit (unpacking is unpack_box), or a room', () => {
    const input = TOOL_DEFS.set_box_status.input;
    const base = { move_id: '0192a1b2-0000-7000-8000-000000000001', box_id: 'K7D2QX' };
    expect(input.safeParse({ ...base, state: 'in_transit' }).success).toBe(true);
    expect(input.safeParse({ ...base, destination_place_id: 'H4M9TR' }).success).toBe(true);
    expect(input.safeParse({ ...base, state: 'unpacked' }).success).toBe(false);
    expect(input.safeParse(base).success).toBe(false);
    const pack = TOOL_DEFS.pack_into_box.input;
    expect(pack.safeParse({ ...base, thing_ids: [] }).success).toBe(false);
    expect(pack.safeParse({ ...base, thing_ids: Array(21).fill('K7D2QX') }).success).toBe(false);
    expect(TOOL_DEFS.get_move.output.shape.items.element.shape.untrusted.shape).toHaveProperty(
      'name',
    );
  });

  it('change_lifecycle: a lifecycle, never the trash; an ended price is an amount and its currency', () => {
    const input = TOOL_DEFS.change_lifecycle.input;
    const base = { thing_id: 'K7D2QX' };
    for (const lifecycle of ['archived', 'sold', 'given_away', 'lost', 'disposed', 'in_use'])
      expect(input.safeParse({ ...base, lifecycle }).success, lifecycle).toBe(true);
    expect(input.safeParse({ ...base, lifecycle: 'trashed' }).success).toBe(false);
    expect(input.safeParse({ ...base, lifecycle: 'deleted' }).success).toBe(false);
    expect(input.safeParse(base).success).toBe(false);
    const sold = {
      ...base,
      lifecycle: 'sold',
      ended_on: '2026-10-01',
      ended_to: 'Murdock',
      ended_notes: 'Collected in person',
      ended_price: { amount: '120.00', currency: 'EGP' },
    };
    expect(input.safeParse(sold).success).toBe(true);
    expect(input.safeParse({ ...sold, ended_price: { amount: '120.00' } }).success).toBe(false);
    expect(input.safeParse({ ...sold, ended_on: '1 October' }).success).toBe(false);
    expect(TOOL_DEFS.change_lifecycle.annotations.destructiveHint).toBe(false);
  });

  it('move_thing (#547): a rack position as update_thing takes it, optional', () => {
    const input = TOOL_DEFS.move_thing.input;
    const base = { thing_id: 'K7D2QX', to_place_id: 'H4M9TR' };
    expect(input.safeParse(base).success).toBe(true);
    expect(
      input.safeParse({
        ...base,
        rack_units: 1,
        rack_at: { u: 12, face: 'front', full: true },
      }).success,
    ).toBe(true);
    expect(input.safeParse({ ...base, rack_at: { u: 12, face: 'side', full: true } }).success).toBe(
      false,
    );
    expect(input.safeParse({ ...base, rack_at: { u: 12 } }).success).toBe(false);
    const update = TOOL_DEFS.update_thing.input.shape.fields.shape;
    expect(Object.keys(input.shape)).toEqual(
      expect.arrayContaining(Object.keys(update).filter((k) => k.startsWith('rack_'))),
    );
  });

  it('thing links (#631): two things and a kind; an unlink names the link or all three', () => {
    const link = TOOL_DEFS.link_things.input;
    const base = { thing_id: 'K7D2QX', to_thing_id: 'H4M9TR' };
    for (const kind of [
      'accessory_of',
      'spare_part_for',
      'consumable_for',
      'bundled_with',
      'replaces',
      'related',
    ])
      expect(link.safeParse({ ...base, kind }).success, kind).toBe(true);
    expect(link.safeParse({ ...base, kind: 'paperless' }).success).toBe(false);
    expect(link.safeParse({ thing_id: 'K7D2QX', kind: 'related' }).success).toBe(false);
    const unlink = TOOL_DEFS.unlink_things.input;
    expect(unlink.safeParse({ link_id: '0192a1b2-0000-7000-8000-000000000001' }).success).toBe(
      true,
    );
    expect(unlink.safeParse({ ...base, kind: 'related' }).success).toBe(true);
    expect(unlink.safeParse(base).success).toBe(false);
    expect(unlink.safeParse({}).success).toBe(false);
    expect(TOOL_DEFS.unlink_things.annotations.destructiveHint).toBe(false);
  });

  it('schedules (#620): a thing or a place, the sheet’s fields; an edit turns one off, never deletes', () => {
    const create = TOOL_DEFS.create_schedule.input;
    const base = { name: 'Oil change', every_months: 12 };
    expect(create.safeParse({ ...base, thing_id: 'K7D2QX' }).success).toBe(true);
    expect(create.safeParse({ ...base, place_id: 'H4M9TR', kind: 'count' }).success).toBe(true);
    // One subject, never none or both.
    expect(create.safeParse(base).success).toBe(false);
    expect(create.safeParse({ ...base, thing_id: 'K7D2QX', place_id: 'H4M9TR' }).success).toBe(
      false,
    );
    const full = {
      thing_id: 'K7D2QX',
      name: 'Oil change',
      every_months: 12,
      every_units: 10000,
      meter_id: '0192a1b2-0000-7000-8000-000000000001',
      lead_days: 30,
      lead_units: 500,
      anchor_on: '2026-11-01',
      anchor_value: 42150.5,
    };
    expect(create.safeParse(full).success).toBe(true);
    expect(create.safeParse({ ...full, every_units: 0 }).success).toBe(false);
    expect(create.safeParse({ ...full, every_units: 1.2345 }).success).toBe(false);
    expect(create.safeParse({ ...full, lead_days: 366 }).success).toBe(false);
    expect(create.safeParse({ ...full, kind: 'reminder' }).success).toBe(false);
    expect(create.safeParse({ ...full, name: '' }).success).toBe(false);

    const update = TOOL_DEFS.update_schedule.input;
    const id = '0192a1b2-0000-7000-8000-000000000002';
    expect(update.safeParse({ schedule_id: id, fields: { active: false } }).success).toBe(true);
    expect(
      update.safeParse({ schedule_id: id, fields: { every_units: null, meter_id: null } }).success,
    ).toBe(true);
    expect(update.safeParse({ schedule_id: id, fields: {} }).success).toBe(false);
    // A short ID names a thing or a place, never a schedule.
    expect(update.safeParse({ schedule_id: 'K7D2QX', fields: { active: true } }).success).toBe(
      false,
    );
    expect(TOOL_DEFS.update_schedule.annotations.destructiveHint).toBe(false);
  });

  it('has no tool that trashes, deletes, merges, transfers, reveals, uploads or runs SQL', () => {
    for (const name of TOOL_NAMES) expect(name).not.toMatch(FORBIDDEN_TOOL_NAME);
    expect('trash_thing').toMatch(FORBIDDEN_TOOL_NAME);
    expect('reveal_secret').toMatch(FORBIDDEN_TOOL_NAME);
  });

  it('keys each entry by its own name, snake_case, frozen', () => {
    expect(Object.isFrozen(TOOL_DEFS)).toBe(true);
    for (const [key, d] of defs) {
      expect(d.name).toBe(key);
      expect(key).toMatch(/^[a-z][a-z_]{2,40}$/);
      expect(Object.isFrozen(d)).toBe(true);
      expect(isToolName(key)).toBe(true);
    }
    expect(isToolName('toString')).toBe(false);
  });

  it('names a real module or none', () => {
    for (const [, d] of defs) if (d.module) expect(MODULE_IDS).toContain(d.module);
  });

  it('annotates reads read-only and nothing destructive or open-world', () => {
    for (const [, d] of defs) {
      expect(d.annotations.readOnlyHint).toBe(d.scope === 'read');
      expect(d.annotations.destructiveHint).toBe(false);
      expect(d.annotations.openWorldHint).toBe(false);
      if (d.scope === 'read') expect(d.annotations.idempotentHint).toBe(true);
    }
    expect(TOOL_DEFS.mark_seen.annotations.idempotentHint).toBe(true);
    expect(TOOL_DEFS.move_thing.annotations.idempotentHint).toBe(false);
  });

  it('describes each tool in English, as the question it answers', () => {
    for (const [, d] of defs) {
      expect(d.title.length).toBeGreaterThan(2);
      expect(d.description).toMatch(/^[A-Z].{15,200}[.?]$/);
    }
  });

  it('takes an optional location_id on every tool but the location-free ones', () => {
    for (const [name, d] of defs) {
      const shape = (d.input as z.ZodObject).shape;
      if (name === 'capabilities' || name === 'list_locations') expect(shape).toEqual({});
      else expect(shape.location_id?.safeParse(undefined).success).toBe(true);
    }
  });

  it('turns every input and output into JSON Schema (what MCP and the model are sent)', () => {
    for (const [, d] of defs) {
      expect(() => z.toJSONSchema(d.input, { io: 'input' })).not.toThrow();
      expect(() => z.toJSONSchema(d.output)).not.toThrow();
    }
  });

  it('tells a client that a thing’s notes take Markdown, in every tool that sets them (#613)', () => {
    for (const name of ['add_thing', 'update_thing', 'draft_thing'] as const) {
      const json = JSON.stringify(z.toJSONSchema(TOOL_DEFS[name].input, { io: 'input' }));
      expect(json, name).toMatch(/"notes":\{[^}]*Markdown works/);
    }
  });

  it('takes notes as long as the app does: 5000 characters, in every tool that sets them', () => {
    const loc = '01926f00-0000-7000-8000-000000000001';
    const long = 'n'.repeat(5000);
    const items = (notes: string) => ({ location_id: loc, items: [{ name: 'Drill', notes }] });
    for (const name of ['add_thing', 'draft_thing'] as const) {
      expect(TOOL_DEFS[name].input.safeParse(items(long)).success, name).toBe(true);
      expect(TOOL_DEFS[name].input.safeParse(items(`${long}n`)).success, name).toBe(false);
    }
    const update = (fields: Record<string, unknown>) =>
      TOOL_DEFS.update_thing.input.safeParse({ location_id: loc, thing_id: 'K7D2QX', fields });
    expect(update({ notes: long }).success).toBe(true);
    expect(update({ notes: `${long}n` }).success).toBe(false);
    // The thing page's other notes: where it came from, and its purchase's.
    expect(update({ provenance_notes: long }).success).toBe(true);
    expect(update({ purchase: { notes: long } }).success).toBe(true);
  });

  it('keeps user-written names under untrusted in outputs', () => {
    const json = JSON.stringify(z.toJSONSchema(TOOL_DEFS.where_is.output));
    expect(json).toContain('"untrusted"');
    const thing = TOOL_DEFS.get_thing.output.shape.thing.shape;
    expect(Object.keys(thing)).not.toContain('name');
    expect(Object.keys(thing.untrusted.shape)).toEqual(
      expect.arrayContaining(['name', 'path', 'notes']),
    );
  });

  it('adds a spoken list in one call: 1 to 20 items, a new place allowed', () => {
    const input = TOOL_DEFS.add_thing.input;
    const three = {
      items: [
        { name: 'Drill', new_place: { name: 'Garage' } },
        { name: 'Ladder' },
        { name: 'Paint can', quantity: 2 },
      ],
    };
    expect(input.safeParse(three).success).toBe(true);
    expect(input.safeParse({ items: [] }).success).toBe(false);
    expect(input.safeParse({ items: Array(21).fill({ name: 'x' }) }).success).toBe(false);
  });

  it('log_service lines may use stock: a consumable, and how much only with one', () => {
    const input = TOOL_DEFS.log_service.input;
    const base = { thing_id: 'K7D2QX', serviced_on: '2026-10-01' };
    const line = (l: object) => ({ ...base, lines: [{ description: 'Oil change', ...l }] });
    expect(
      input.safeParse(line({ consumable_thing_id: 'H4M9TR', consumed_quantity: 4.5 })).success,
    ).toBe(true);
    expect(input.safeParse(line({ consumable_thing_id: 'H4M9TR' })).success).toBe(true);
    expect(input.safeParse(line({ consumed_quantity: 2 })).success).toBe(false);
    expect(
      input.safeParse(line({ consumable_thing_id: 'H4M9TR', consumed_quantity: 0 })).success,
    ).toBe(false);
    expect(
      input.safeParse(line({ consumable_thing_id: 'H4M9TR', consumed_quantity: 1.2345 })).success,
    ).toBe(false);
  });

  it('log_fuel takes the fill form’s station, time and missed fill, each optional (#745, #746)', () => {
    const input = TOOL_DEFS.log_fuel.input;
    const base = { thing_id: 'K7D2QX', amount: 40, unit: 'L' };
    const parse = (v: object) => input.safeParse({ ...base, ...v });
    expect(parse({}).success).toBe(true);
    const all = parse({
      vendor: 'Wataniya Heliopolis',
      taken_at: '2026-12-10T08:15:00+02:00',
      missed_before: true,
    });
    expect(all.success && all.data).toMatchObject({
      vendor: 'Wataniya Heliopolis',
      taken_at: '2026-12-10T08:15:00+02:00',
      missed_before: true,
    });
    expect(parse({ taken_at: '2026-12-10T06:15:00Z' }).success).toBe(true);
    // As log_reading's taken_at: an instant with its offset, never a bare day or local time.
    expect(parse({ taken_at: '2026-12-10' }).success).toBe(false);
    expect(parse({ taken_at: '2026-12-10T08:15:00' }).success).toBe(false);
    // As log_service's vendor: up to 120 characters.
    expect(parse({ vendor: 'x'.repeat(120) }).success).toBe(true);
    expect(parse({ vendor: 'x'.repeat(121) }).success).toBe(false);
    expect(parse({ missed_before: 'yes' }).success).toBe(false);
    // Trimmed before the limit, as the route's Station is.
    const padded = parse({ vendor: `  ${'x'.repeat(120)} ` });
    expect(padded.success && padded.data.vendor).toBe('x'.repeat(120));
  });

  it('log_fuel takes the fill form’s note: 500 characters, trimmed, as the route does', () => {
    const input = TOOL_DEFS.log_fuel.input;
    const parse = (note: string) =>
      input.safeParse({ thing_id: 'K7D2QX', amount: 40, unit: 'L', note });
    const ok = parse('  Receipt from the glovebox ');
    expect(ok.success && ok.data.note).toBe('Receipt from the glovebox');
    expect(parse('n'.repeat(500)).success).toBe(true);
    expect(parse('n'.repeat(501)).success).toBe(false);
  });

  it('update_place: the place form’s fields, a step up or down, never nothing', () => {
    const input = TOOL_DEFS.update_place.input;
    const ok = (v: object) => input.safeParse({ place_id: 'H4M9TR', ...v }).success;
    expect(ok({ fields: { name: 'Shelf A', kind: 'closet' } })).toBe(true);
    expect(ok({ fields: { icon: 'lucide:sofa' } })).toBe(true);
    expect(ok({ fields: { icon: null } })).toBe(true);
    for (const icon of ['sofa', 'lucide:Sofa Bed', 'https://example.com/a.svg'])
      expect(ok({ fields: { icon } })).toBe(false);
    expect(ok({ fields: { parent_id: null } })).toBe(true);
    expect(ok({ fields: { parent_id: 'K7D2QX', child_order: 'custom' } })).toBe(true);
    expect(ok({ fields: { custom: { width_cm: 80, colour: null } } })).toBe(true);
    expect(ok({ move: 'up' })).toBe(true);
    expect(ok({ fields: { child_order: 'custom' }, move: 'down' })).toBe(true);
    expect(ok({})).toBe(false);
    expect(ok({ fields: {} })).toBe(false);
    expect(ok({ move: 'left' })).toBe(false);
    expect(ok({ fields: { child_order: 'newest' } })).toBe(false);
    expect(ok({ fields: { name: '' } })).toBe(false);
    expect(ok({ fields: { name: 'x'.repeat(121) } })).toBe(false);
    // A step is not idempotent: asked twice, it moves twice.
    expect(TOOL_DEFS.update_place.annotations.idempotentHint).toBe(false);
  });

  it('update_place: `layout` adds rows or columns or switches the kind, with `renumber` asked', () => {
    const input = TOOL_DEFS.update_place.input;
    const ok = (v: object) => input.safeParse({ place_id: 'H4M9TR', ...v }).success;
    expect(ok({ layout: { rows: 5 }, renumber: false })).toBe(true);
    expect(ok({ layout: { kind: 'drawers', rows: 4 }, renumber: true })).toBe(true);
    expect(ok({ layout: { columns: 3, add_at: 'start' }, renumber: false })).toBe(true);
    expect(
      ok({ layout: { compartment_name: 'Drawer {n}', kind: 'drawers' }, renumber: false }),
    ).toBe(true);
    // Renumbering is asked every time, as for a turn.
    expect(ok({ layout: { rows: 5 } })).toBe(false);
    expect(ok({ turn: 'right' })).toBe(false);
    expect(ok({ renumber: true, fields: { name: 'Shelf' } })).toBe(false);
    // A kind or a count to change; its ranges are the service's (the assistant's size budget),
    // which refuses rows 0 or 41 and any change that takes compartments out
    // (apps/server/src/tools/places.test.ts).
    expect(ok({ layout: {}, renumber: false })).toBe(false);
    expect(ok({ layout: { compartment_name: 'Box {n}' }, renumber: false })).toBe(false);
    expect(ok({ layout: { add_at: 'middle', rows: 2 }, renumber: false })).toBe(false);
    // Nothing that names compartments to take out, or where their contents go.
    const layout = TOOL_DEFS.update_place.input.shape.layout.unwrap();
    expect(Object.keys(layout.shape)).toEqual([
      'kind',
      'rows',
      'columns',
      'add_at',
      'compartment_name',
    ]);
  });

  it('update_place: `template` adds compartments from a template, flat like create_place', () => {
    const input = TOOL_DEFS.update_place.input;
    const ok = (v: object) => input.safeParse({ place_id: 'H4M9TR', ...v }).success;
    expect(ok({ template: 'cube_2x4' })).toBe(true);
    expect(
      ok({
        template: 'Wide cube shelf',
        orientation: 'side',
        count: 5,
        code_pattern: '{parent}-F{col:02}{row:02}',
      }),
    ).toBe(true);
    expect(ok({ template: 'cube_2x4', code_pattern: null })).toBe(true);
    // The template is a name, not an object, and not empty.
    expect(ok({ template: '' })).toBe(false);
    expect(ok({ template: { from: 'cube_2x4' } })).toBe(false);
    expect(ok({ template: 'cube_2x4', orientation: 'diagonal' })).toBe(false);
    // The same ranges as create_place's: a count is 1 to the layout limit.
    expect(ok({ template: 'cube_2x4', count: 0 })).toBe(false);
    expect(ok({ template: 'cube_2x4', count: PLACE_LAYOUT_LIMITS.count + 1 })).toBe(false);
    expect(ok({ template: 'cube_2x4', count: PLACE_LAYOUT_LIMITS.count })).toBe(true);
    // `orientation`, `count` and `code_pattern` go with `template`, and only then.
    for (const alone of [{ orientation: 'upright' }, { count: 3 }, { code_pattern: null }]) {
      const res = input.safeParse({ place_id: 'H4M9TR', fields: { name: 'X' }, ...alone });
      expect(res.success).toBe(false);
      expect(res.error?.issues[0]).toMatchObject({
        path: ['template'],
        message: '`orientation`, `count` and `code_pattern` go with `template`, and only then',
      });
    }
    // One kind of change per call: `renumber` stays with `turn` and `layout`.
    expect(ok({ template: 'cube_2x4', renumber: false })).toBe(false);
    // The fields sit beside the template under create_place's names, as a flat form.
    const flat = ['template', 'orientation', 'count', 'code_pattern'];
    expect(Object.keys(TOOL_DEFS.update_place.input.shape).filter((k) => flat.includes(k))).toEqual(
      flat,
    );
    // No new tool, and the table above holds: update_place is still write, no module, 1.x.
    expect(TOOL_NAMES).not.toContain('add_compartments');
  });

  it('list_contents: a piece of furniture answers its size, in a few words', () => {
    const f = TOOL_DEFS.list_contents.output.shape.furniture;
    expect(f.safeParse(undefined).success).toBe(true);
    expect(f.safeParse({ kind: 'grid', columns: 2, rows: 2 }).success).toBe(true);
  });

  it('turn_into_boxes: 1 to 50 places, each answered: a box, or why it stays a place', () => {
    const input = TOOL_DEFS.turn_into_boxes.input;
    expect(input.safeParse({ place_ids: ['H4M9TR'] }).success).toBe(true);
    expect(input.safeParse({ place_ids: [] }).success).toBe(false);
    expect(input.safeParse({ place_ids: Array(51).fill('H4M9TR') }).success).toBe(false);
    const refused = TOOL_DEFS.turn_into_boxes.output.shape.refused.element.shape;
    expect(refused.reason.options).toEqual(['has_places', 'top_level', 'not_here']);
    expect(Object.keys(refused.place.shape.untrusted.shape)).toEqual(['name', 'path']);
  });

  // #432: the app's furniture template form over MCP, the same fields; a copy with `from`.
  it('place templates: the form’s fields, a copy with from, names under untrusted, a picture by link', () => {
    const create = TOOL_DEFS.create_place_template.input;
    const alex = {
      name: 'Alex, 9 drawers',
      layout: { kind: 'drawers', count: 9 },
      compartment_kind: 'drawer',
      compartment_name: 'S{n:02}',
      code_pattern: '{parent}-S{n:02}',
      product_url: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
      outer_size: { width_cm: 36, depth_cm: 58, height_cm: 70 },
    };
    expect(create.safeParse(alex).success).toBe(true);
    // A copy needs only what differs; a new one needs a name and a layout.
    expect(
      create.safeParse({ from: 'Alex, 9 drawers', layout: { kind: 'drawers', count: 5 } }).success,
    ).toBe(true);
    expect(create.safeParse({ name: 'No layout' }).success).toBe(false);
    expect(create.safeParse({ layout: { kind: 'drawers', count: 5 } }).success).toBe(false);
    expect(create.safeParse({ ...alex, outer_size: {} }).success).toBe(false);
    expect(create.safeParse({ ...alex, layout: { kind: 'grid', across: 2 } }).success).toBe(false);
    const update = TOOL_DEFS.update_place_template.input;
    expect(
      update.safeParse({ template: 'Alex, 9 drawers', fields: { name: 'Alex' } }).success,
    ).toBe(true);
    expect(update.safeParse({ template: 'Alex', fields: {} }).success).toBe(false);
    expect(
      update.safeParse({ template: 'Alex', fields: { remove_picture: true, product_url: null } })
        .success,
    ).toBe(true);
    const item = TOOL_DEFS.list_place_templates.output.shape.items.element.shape;
    expect(Object.keys(item)).not.toContain('name');
    expect(Object.keys(item.untrusted.shape)).toEqual(
      expect.arrayContaining(['name', 'compartment_name', 'code_pattern', 'product_url']),
    );
    expect(TOOL_DEFS.create_place_template.output.shape).toHaveProperty('attach_link');
    expect(TOOL_DEFS.create_place.input.shape.template.description).toMatch(/name/);
  });

  it('refuses an empty update and a zero stock delta', () => {
    expect(TOOL_DEFS.update_thing.input.safeParse({ thing_id: 'K7D2QX', fields: {} }).success).toBe(
      false,
    );
    expect(TOOL_DEFS.adjust_stock.input.safeParse({ thing_id: 'K7D2QX', delta: 0 }).success).toBe(
      false,
    );
  });
});

describe('idOrCode and parseRef', () => {
  it.each([
    [
      '0192a1b2-0000-7000-8000-000000000001',
      { kind: 'id', id: '0192a1b2-0000-7000-8000-000000000001' },
    ],
    [
      '0192A1B2-0000-7000-8000-00000000000A',
      { kind: 'id', id: '0192a1b2-0000-7000-8000-00000000000a' },
    ],
    ['K7D2QX', { kind: 'code', code: 'K7D2QX' }],
    ['k7d-2qx', { kind: 'code', code: 'K7D2QX' }],
    ['k7d‑2qx', { kind: 'code', code: 'K7D2QX' }],
    ['ko1l2q', { kind: 'code', code: 'K0112Q' }],
    ['drill', null],
    ['K7D2Q', null],
    ['', null],
  ])('%s', (input, expected) => {
    expect(parseRef(input)).toEqual(expected);
    expect(idOrCode.safeParse(input).success).toBe(expected !== null);
  });
});
