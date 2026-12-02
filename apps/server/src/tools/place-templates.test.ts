import {
  byteLength,
  type Envelope,
  envelopeSchema,
  isToolError,
  OUTPUT_LIMIT_BYTES,
  TOOL_DEFS,
  type ToolName,
} from '@kept/mcp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { type TestFiles, testFiles, uniqueJpeg, upload } from '../../test/files.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, type Loc, ok, own } from '../../test/things.js';
import { registerPlaceTemplateUndo } from '../templates/place-templates.js';
import { runTool, toolsFor } from './context.js';
import type { ToolContext, ToolVia } from './types.js';

// The furniture template tools (#432): list_place_templates, create_place_template (a copy with
// `from`), update_place_template, and create_place taking a template by name. The app's
// Settings → Account → Templates → Furniture with its fields and rules: owners and admins of
// every location a template is shared with make and change one, as account-level, undoable
// `template.create` / `.update`; a member lists and uses them; a viewer and a read-only
// connection make none. Ibrahim owns Home and Garage (MCP and the assistant on); Bruce is an
// admin of Home, Louis a member, Talia a viewer. Alfred owns بيت العائلة.

let db: TestDb;
let t: TestApp;
let files: TestFiles;
let ibrahim: Person;
let bruce: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
let garage: Loc;
let family: Loc;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;

let seq = 0;
const ctx = (
  who: Person,
  { scope = 'write', via = 'mcp' }: { scope?: 'read' | 'write'; via?: ToolVia } = {},
): ToolContext => {
  seq += 1;
  return {
    deps: {
      pools: db.pools,
      jobs: null,
      files,
      providerResolved: async () => true,
      baseUrl: 'https://kept.example',
    },
    principal: { userId: who.userId, mfa: false, scope },
    locale: 'en',
    requestId: `place-template-tool-${seq}`,
    via,
  };
};

async function tool(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = (await runTool('deps' in who ? who : ctx(who), name, args)) as Envelope<Answer>;
  const parsed = envelopeSchema(TOOL_DEFS[name].output).safeParse(env);
  expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(
    true,
  );
  expect(byteLength(env)).toBeLessThanOrEqual(OUTPUT_LIMIT_BYTES);
  return env;
}

async function data(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (isToolError(env)) throw new Error(`${name}: ${env.error} (${env.hint})`);
  return env.data;
}

async function refused(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (!isToolError(env)) throw new Error(`${name} answered ${JSON.stringify(env.data)}`);
  return { error: env.error, hint: env.hint ?? '' };
}

const ALEX = {
  name: 'Alex, 9 drawers',
  layout: { kind: 'drawers', count: 9 },
  compartment_kind: 'drawer',
  compartment_name: 'S{n:02}',
  code_pattern: '{parent}-S{n:02}',
  product_url: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
  outer_size: { width_cm: 36, depth_cm: 58, height_cm: 70 },
};

const templateRow = async (id: string) =>
  (
    await own<{ name: string; payload: Record<string, unknown>; product_url: string | null }>(
      db,
      'SELECT name, payload, product_url FROM public.templates WHERE id = $1',
      [id],
    )
  )[0];

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  files = await testFiles();
  t = await peopleApp(db, { files });
  registerPlaceTemplateUndo();
  ibrahim = await person(t, db, 'ibrahim');
  bruce = await person(t, db, 'bruce');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  garage = await createLocation(t, db, ibrahim, 'complete', 'Garage');
  family = await createLocation(t, db, alfred, 'complete', 'بيت العائلة');
  await join(db, home.id, bruce.userId, 'admin');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t?.app.close();
  await files?.cleanup();
});

describe('create_place_template', () => {
  it('makes a template with the form’s fields, one undoable template.create, and a picture link', async () => {
    const made = await data(ibrahim, 'create_place_template', { location_id: home.id, ...ALEX });
    expect(made.template).toMatchObject({
      builtin: false,
      layout: { kind: 'drawers', count: 9 },
      kind: 'furniture',
      compartment_kind: 'drawer',
      outer_size: { width_cm: 36, depth_cm: 58, height_cm: 70 },
      has_picture: false,
      shared_with: [home.id],
      can_edit: true,
      untrusted: {
        name: 'Alex, 9 drawers',
        compartment_name: 'S{n:02}',
        code_pattern: '{parent}-S{n:02}',
        product_url: ALEX.product_url,
      },
    });
    expect(made.undo_until).toEqual(expect.any(String));
    const [event] = await own<{ action: string; undoable_until: Date | null; request_id: string }>(
      db,
      `SELECT action, undoable_until, request_id FROM public.audit_events WHERE id = $1`,
      [made.audit_event_id],
    );
    expect(event?.action).toBe('template.create');
    expect(event?.undoable_until).not.toBeNull();
    expect(made.attach_link).toBe(
      `https://kept.example/settings/account/templates?for=places&account=${home.accountId}&edit=${made.template.id}`,
    );
    // The app's Undo takes it back (a connection never undoes an account change, D180).
    const undone = await call(t, `/api/v1/audit/${made.audit_event_id}/undo`, {
      as: ibrahim,
      body: {},
    });
    expect(undone.statusCode, undone.body).toBe(200);
    expect(await templateRow(made.template.id)).toBeUndefined();
  });

  it('copies a template with `from`: only what differs, the picture too', async () => {
    const up = await upload(t, ibrahim, home.id, await uniqueJpeg());
    expect(up.statusCode, up.body).toBe(201);
    const fileId = (up.json() as { id: string }).id;
    const source = ok(
      await call(t, `/api/v1/accounts/${home.accountId}/place-templates`, {
        as: ibrahim,
        body: {
          name: 'Alex, 5 drawers',
          layout: { kind: 'drawers', count: 5 },
          kindKey: 'furniture',
          compartmentKindKey: 'drawer',
          compartmentName: 'S{n:02}',
          codePattern: '{parent}-S{n:02}',
          outerSize: { widthCm: 36, heightCm: 70 },
          pictureFileId: fileId,
          locationIds: [home.id],
        },
      }),
      201,
    ) as unknown as { id: string };
    const copy = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      from: 'alex, 5 DRAWERS',
      layout: { kind: 'drawers', count: 9 },
    });
    expect(copy.template).toMatchObject({
      layout: { kind: 'drawers', count: 9 },
      compartment_kind: 'drawer',
      outer_size: { width_cm: 36, height_cm: 70 },
      has_picture: true,
      untrusted: {
        name: 'Alex, 5 drawers (copy)',
        compartment_name: 'S{n:02}',
        code_pattern: '{parent}-S{n:02}',
      },
    });
    expect(copy.template.id).not.toBe(source.id);
    // A built-in one is a starting point too.
    const fromBuiltin = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      from: 'cube_2x4',
      name: 'Kallax 2 × 4',
      code_pattern: '{parent}-F{row:02}{col:02}',
    });
    expect(fromBuiltin.template).toMatchObject({
      layout: { kind: 'grid', across: 2, up: 4 },
      compartment_kind: 'cube',
      untrusted: { name: 'Kallax 2 × 4', compartment_name: 'Cube {n}' },
    });
    // #484: a built-in rack copies as a rack template, with no compartments.
    const fromRack = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      from: 'rack_19_42',
    });
    expect(fromRack.template).toMatchObject({
      layout: { kind: 'rack', units: 42, width: 19 },
      compartment_kind: null,
      untrusted: { name: '19-inch rack, 42U (copy)' },
    });
  });

  it('is refused to members, viewers, read-only connections and other households; never offered to the assistant', async () => {
    expect(
      (await refused(louis, 'create_place_template', { location_id: home.id, ...ALEX })).error,
    ).toBe('forbidden');
    expect(
      (await refused(talia, 'create_place_template', { location_id: home.id, ...ALEX })).error,
    ).toBe('forbidden');
    expect(
      (
        await refused(ctx(ibrahim, { scope: 'read' }), 'create_place_template', {
          location_id: home.id,
          ...ALEX,
        })
      ).error,
    ).toBe('token_scope');
    expect(
      (await refused(alfred, 'create_place_template', { location_id: home.id, ...ALEX })).error,
    ).toBe('tool_unavailable');
    // Bruce administers Home only: he can't share into the Garage.
    expect(
      (
        await refused(bruce, 'create_place_template', {
          location_id: home.id,
          ...ALEX,
          name: 'Both',
          shared_with: [home.id, garage.id],
        })
      ).error,
    ).toMatch(/forbidden|not_found/);
    // A field the form refuses is refused here, naming the tool's field.
    const bad = await refused(ibrahim, 'create_place_template', {
      location_id: home.id,
      ...ALEX,
      product_url: 'javascript:alert(1)',
    });
    expect(bad.error).toBe('validation');
    expect(bad.hint).toContain('product_url');
    const forLouis = (await toolsFor(ctx(louis), [home.id]))[0]?.tools ?? [];
    expect(forLouis).toContain('list_place_templates');
    expect(forLouis).not.toContain('create_place_template');
    const assistant =
      (await toolsFor(ctx(ibrahim, { via: 'assistant' }), [home.id]))[0]?.tools ?? [];
    expect(assistant).toContain('list_place_templates');
    expect(assistant).not.toContain('create_place_template');
    expect(assistant).not.toContain('update_place_template');
    const mcp = (await toolsFor(ctx(ibrahim), [home.id]))[0]?.tools ?? [];
    expect(mcp).toEqual(expect.arrayContaining(['create_place_template', 'update_place_template']));
    expect(family.id).toBeTruthy();
  });
});

describe('update_place_template', () => {
  it('changes a template by name, as its form does: one undoable template.update', async () => {
    const made = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      ...ALEX,
      name: 'Billy',
      layout: { kind: 'levels', count: 6 },
      compartment_kind: 'shelf',
      compartment_name: 'Shelf {n}',
      code_pattern: null,
    });
    const changed = await data(bruce, 'update_place_template', {
      location_id: home.id,
      template: 'billy',
      fields: { layout: { kind: 'levels', count: 5 }, product_url: null, remove_picture: true },
    });
    expect(changed.changed_fields.sort()).toEqual(['layout', 'product_url', 'remove_picture']);
    expect(changed.template).toMatchObject({
      layout: { kind: 'levels', count: 5 },
      untrusted: { product_url: null },
    });
    expect((await templateRow(made.template.id))?.payload).toMatchObject({
      layout: { kind: 'levels', count: 5 },
    });
    const [event] = await own<{ action: string; undoable_until: Date | null }>(
      db,
      'SELECT action, undoable_until FROM public.audit_events WHERE id = $1',
      [changed.audit_event_id],
    );
    expect(event).toMatchObject({ action: 'template.update', undoable_until: expect.any(Date) });
    // A member can't; nor can anyone change a template they can't see.
    expect(
      (
        await refused(louis, 'update_place_template', {
          location_id: home.id,
          template: made.template.id,
          fields: { name: 'Mine' },
        })
      ).error,
    ).toMatch(/forbidden|not_found|validation/);
    expect((await templateRow(made.template.id))?.name).toBe('Billy');
  });
});

describe('list_place_templates and create_place by name', () => {
  it('lists built-in and own templates usable here, and makes furniture from one by name', async () => {
    await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      ...ALEX,
      name: 'Samla box shelf',
      layout: { kind: 'grid', across: 2, up: 2 },
      compartment_kind: 'cube',
      compartment_name: '{parent}-F{row:02}{col:02}',
      code_pattern: null,
    });
    const listed = await data(louis, 'list_place_templates', { location_id: home.id });
    const names = listed.items.map((i: Answer) => i.untrusted.name);
    expect(names).toEqual(
      expect.arrayContaining(['Samla box shelf', 'Bookcase', 'Cube shelf 2 × 4']),
    );
    const samla = listed.items.find((i: Answer) => i.untrusted.name === 'Samla box shelf');
    // A member sees no other locations and can't change it.
    expect(samla).toMatchObject({ builtin: false, can_edit: false, shared_with: [] });
    const rack = listed.items.find((i: Answer) => i.id === 'rack_19_42');
    expect(rack).toMatchObject({ builtin: true, layout: { kind: 'rack', units: 42 } });
    const searched = await data(louis, 'list_place_templates', {
      location_id: home.id,
      query: 'samla',
    });
    expect(searched.items.map((i: Answer) => i.untrusted.name)).toEqual(['Samla box shelf']);
    // Not in the Garage, where it isn't shared.
    const inGarage = await data(ibrahim, 'list_place_templates', { location_id: garage.id });
    expect(
      inGarage.items.find((i: Answer) => i.untrusted.name === 'Samla box shelf'),
    ).toMatchObject({
      can_edit: true,
    });

    const made = await data(louis, 'create_place', {
      location_id: home.id,
      name: 'Samla by the door',
      template: 'Samla Box Shelf',
      code: 'HH-SB01',
    });
    expect(made.compartments).toBe(4);
    const names2 = await own<{ name: string }>(
      db,
      'SELECT name FROM public.places WHERE parent_id = $1 ORDER BY sort',
      [made.place.id],
    );
    expect(names2.map((r) => r.name)).toEqual([
      'HH-SB01-F0101',
      'HH-SB01-F0102',
      'HH-SB01-F0201',
      'HH-SB01-F0202',
    ]);
  });

  it('asks which when two templates share a name, and says when none has it', async () => {
    for (const across of [2, 4]) {
      await data(ibrahim, 'create_place_template', {
        location_id: home.id,
        name: 'Kallax',
        layout: { kind: 'grid', across, up: 2 },
      });
    }
    const two = await refused(louis, 'create_place', {
      location_id: home.id,
      name: 'Which Kallax',
      template: 'Kallax',
    });
    expect(two.error).toBe('validation');
    expect(two.hint).toMatch(/2 × 2 cubes/);
    expect(two.hint).toMatch(/4 × 2 cubes/);
    const none = await refused(louis, 'create_place', {
      location_id: home.id,
      name: 'Nothing',
      template: 'Hemnes',
    });
    expect(none.error).toBe('validation');
    expect(none.hint).toContain('list_place_templates');
  });

  it('takes a name only from the templates usable here, not an admin’s others', async () => {
    // Two "Hemnes": one shared with Home, one only with the Garage. Ibrahim may change both.
    const inHome = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      name: 'Hemnes',
      layout: { kind: 'drawers', count: 3 },
    });
    await data(ibrahim, 'create_place_template', {
      location_id: garage.id,
      name: 'Hemnes',
      layout: { kind: 'drawers', count: 8 },
    });
    const made = await data(ibrahim, 'create_place', {
      location_id: home.id,
      name: 'Hemnes in the hall',
      template: 'Hemnes',
    });
    expect(made.compartments).toBe(3);
    const [row] = await own<{ layout: { templateId?: string } }>(
      db,
      'SELECT layout FROM public.places WHERE id = $1',
      [made.place.id],
    );
    expect(row?.layout.templateId).toBe(inHome.template.id);
    // One shared only with Home is no template of the Garage's: not found by name there.
    await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      name: 'Brimnes',
      layout: { kind: 'drawers', count: 4 },
    });
    const elsewhere = await refused(ibrahim, 'create_place', {
      location_id: garage.id,
      name: 'Brimnes in the garage',
      template: 'Brimnes',
    });
    expect(elsewhere.error).toBe('validation');
    expect(elsewhere.hint).toContain('list_place_templates');
  });
});
