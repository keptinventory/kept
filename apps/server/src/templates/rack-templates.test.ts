import { type Envelope, envelopeSchema, isToolError, TOOL_DEFS, type ToolName } from '@kept/mcp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, type Loc, ok, own } from '../../test/things.js';
import { runTool } from '../tools/context.js';
import type { ToolContext } from '../tools/types.js';
import { registerPlaceTemplateUndo } from './place-templates.js';

// Racks in your own templates (#484, the last of it): a template can be a rack (units, numbering,
// width, mount) with no compartments; furniture made from it is that rack; the template form's
// rules hold over MCP too (owners and admins, write scope, audited, undoable), and `from` copies
// a rack template, built-in or own. A rack template's payload keeps the stored shape, with a rack
// layout and no compartment fields, so a 1.14.8 server's strict reader leaves out that one
// template and nothing else. Ibrahim owns Home; Bruce is an admin there and Louis a member.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let bruce: Person;
let louis: Person;
let home: Loc;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;
type Json = Record<string, unknown>;

let seq = 0;
const ctx = (who: Person): ToolContext => {
  seq += 1;
  return {
    deps: {
      pools: db.pools,
      jobs: null,
      files: null,
      providerResolved: async () => true,
      baseUrl: 'https://kept.example',
    },
    principal: { userId: who.userId, mfa: false, scope: 'write' },
    locale: 'en',
    requestId: `rack-template-${seq}`,
    via: 'mcp',
  };
};

async function tool(who: Person, name: ToolName, args: Json) {
  const env = (await runTool(ctx(who), name, args)) as Envelope<Answer>;
  const parsed = envelopeSchema(TOOL_DEFS[name].output).safeParse(env);
  expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(
    true,
  );
  return env;
}

async function data(who: Person, name: ToolName, args: Json) {
  const env = await tool(who, name, args);
  if (isToolError(env)) throw new Error(`${name}: ${env.error} (${env.hint})`);
  return env.data;
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  registerPlaceTemplateUndo();
  ibrahim = await person(t, db, 'ibrahim');
  bruce = await person(t, db, 'bruce');
  louis = await person(t, db, 'louis');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  await join(db, home.id, bruce.userId, 'admin');
  await join(db, home.id, louis.userId, 'member');
});

afterAll(async () => {
  await t?.app.close();
});

const RACK = { kind: 'rack', units: 24, width: 19, numbering: 'top', mount: 'floor' };

const createTemplate = (as: Person, body: Json) =>
  call(t, `/api/v1/accounts/${home.accountId}/place-templates`, {
    as,
    body: { kindKey: 'furniture', locationIds: [home.id], ...body },
  });

const payloadOf = async (id: string) =>
  (
    await own<{ payload: Record<string, unknown> }>(
      db,
      'SELECT payload FROM public.templates WHERE id = $1',
      [id],
    )
  )[0]?.payload;

async function room(name: string): Promise<string> {
  return ok(
    await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name, kindKey: 'room' },
    }),
    201,
  ).id as string;
}

describe('a rack template in the template form', () => {
  it('is made with its units, numbering, width and mount, and no compartments', async () => {
    const made = ok(await createTemplate(ibrahim, { name: 'Lab rack', layout: RACK }), 201);
    expect(made).toMatchObject({
      name: 'Lab rack',
      layout: RACK,
      kindKey: 'furniture',
      compartmentKindKey: null,
      compartmentName: null,
      codePattern: null,
    });
    // Stored with the payload's shape: a rack layout and no compartment fields.
    expect(await payloadOf(made.id)).toEqual({ layout: RACK, kindKey: 'furniture' });
    const listed = ok(
      await call(t, `/api/v1/place-templates?locationId=${home.id}`, { as: louis }),
    );
    expect((listed.items as Json[]).map((x) => x.name)).toContain('Lab rack');
  });

  it('refuses a rack past 60 units, and compartment fields on a rack', async () => {
    expect(
      (await createTemplate(ibrahim, { name: 'Too tall', layout: { ...RACK, units: 61 } }))
        .statusCode,
    ).toBe(400);
    const withNames = await createTemplate(ibrahim, {
      name: 'Named rack',
      layout: RACK,
      compartmentKindKey: 'shelf',
      compartmentName: 'U{n}',
    });
    expect(withNames.statusCode).toBe(400);
    // Furniture still needs its compartments' kind and names.
    const shelf = await createTemplate(ibrahim, {
      name: 'Bare shelf',
      layout: { kind: 'levels', count: 3 },
    });
    expect(shelf.statusCode).toBe(400);
  });

  it('leaves the other templates readable by a reader that only knows furniture', async () => {
    const furniture = ok(
      await createTemplate(ibrahim, {
        name: 'Plain shelf',
        layout: { kind: 'levels', count: 3 },
        compartmentKindKey: 'shelf',
        compartmentName: 'Shelf {n}',
      }),
      201,
    );
    const rack = ok(await createTemplate(ibrahim, { name: 'Wall rack', layout: RACK }), 201);
    // 1.14.8's reader (its PlaceTemplatePayload): furniture only, every field strict.
    const old = z.strictObject({
      layout: z.union([
        z.strictObject({ kind: z.literal('grid'), across: z.number(), up: z.number() }),
        z.strictObject({ kind: z.enum(['levels', 'drawers']), count: z.number() }),
      ]),
      kindKey: z.string(),
      compartmentKindKey: z.string(),
      compartmentName: z.string(),
      codePattern: z.string().nullable().optional(),
    });
    expect(old.safeParse(await payloadOf(furniture.id)).success).toBe(true);
    expect(old.safeParse(await payloadOf(rack.id)).success).toBe(false);
  });

  it('changes a rack template, and a change to furniture needs the compartments', async () => {
    const made = ok(await createTemplate(ibrahim, { name: 'Changing rack', layout: RACK }), 201);
    const patch = (body: Json) =>
      call(t, `/api/v1/place-templates/${made.id}`, {
        as: bruce,
        method: 'PATCH',
        headers: { 'if-match': String(made.rowVersion) },
        body,
      });
    expect((await patch({ layout: { kind: 'drawers', count: 4 } })).statusCode).toBe(400);
    const changed = ok(await patch({ layout: { ...RACK, units: 42, mount: 'wall' } }));
    expect(changed.layout).toEqual({ ...RACK, units: 42, mount: 'wall' });
  });

  it('makes a rack from it, with the template’s units and numbering unless given', async () => {
    const template = ok(
      await createTemplate(ibrahim, { name: 'Office rack', layout: { ...RACK, units: 12 } }),
      201,
    );
    const parentId = await room('Office');
    const res = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { template: { id: template.id }, name: 'Rack A', parentId, code: 'RA1' },
      }),
      201,
    );
    expect(res.compartments).toEqual([]);
    const id = (res.place as { id: string }).id;
    const view = ok(await call(t, `/api/v1/places/${id}`, { as: louis }));
    expect(view.rack).toMatchObject({ units: 12, numbering: 'top', width: 19, mount: 'floor' });
    expect(view.furniture).toBeNull();
    const overridden = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: {
          template: { id: template.id },
          name: 'Rack B',
          parentId,
          units: 20,
          numbering: 'bottom',
        },
      }),
      201,
    );
    const b = ok(
      await call(t, `/api/v1/places/${(overridden.place as { id: string }).id}`, { as: louis }),
    );
    expect(b.rack).toMatchObject({ units: 20, numbering: 'bottom' });
    // Changed after it is made, it keeps naming its template (its picture, #432).
    const [before] = await own<{ layout: Json; row_version: number }>(
      db,
      'SELECT layout, row_version FROM public.places WHERE id = $1',
      [id],
    );
    expect(before?.layout).toMatchObject({ templateId: template.id });
    ok(
      await call(t, `/api/v1/places/${id}`, {
        as: louis,
        method: 'PATCH',
        headers: { 'if-match': String(before?.row_version) },
        body: { rack: { units: 16 } },
      }),
    );
    const [after] = await own<{ layout: Json }>(
      db,
      'SELECT layout FROM public.places WHERE id = $1',
      [id],
    );
    expect(after?.layout).toMatchObject({ units: 16, templateId: template.id });
    // A rack made from a template has no compartment codes.
    const refused = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: louis,
      body: { template: { id: template.id }, name: 'Rack C', parentId, codePattern: '{n}' },
    });
    expect(refused.statusCode).toBe(400);
  });
});

describe('a rack template over MCP', () => {
  it('is made, copied from a built-in or an own rack, listed and used', async () => {
    const made = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      name: 'Mini rack',
      layout: { kind: 'rack', units: 8, width: 10, numbering: 'bottom', mount: 'floor' },
    });
    expect(made.template).toMatchObject({
      layout: { kind: 'rack', units: 8, width: 10, numbering: 'bottom', mount: 'floor' },
      compartment_kind: null,
      untrusted: { name: 'Mini rack', compartment_name: null, code_pattern: null },
    });
    // Audited, and undoable in Kept.
    expect(made.audit_event_id).toEqual(expect.any(String));
    expect(made.undo_until).toEqual(expect.any(String));
    const fromBuiltin = await data(ibrahim, 'create_place_template', {
      location_id: home.id,
      from: 'rack_19_42',
      name: 'Big rack',
    });
    expect(fromBuiltin.template.layout).toEqual({
      kind: 'rack',
      units: 42,
      width: 19,
      numbering: 'bottom',
      mount: 'floor',
    });
    const fromOwn = await data(bruce, 'create_place_template', {
      location_id: home.id,
      from: 'Mini rack',
      layout: { kind: 'rack', units: 6, width: 10, numbering: 'top', mount: 'wall' },
    });
    expect(fromOwn.template).toMatchObject({
      layout: { kind: 'rack', units: 6, numbering: 'top', mount: 'wall' },
      untrusted: { name: 'Mini rack (copy)' },
    });
    const changed = await data(ibrahim, 'update_place_template', {
      location_id: home.id,
      template: 'Big rack',
      fields: { layout: { kind: 'rack', units: 24, width: 19, numbering: 'top', mount: 'floor' } },
    });
    expect(changed.template.layout).toMatchObject({ units: 24, numbering: 'top' });
    const refused = await tool(ibrahim, 'create_place_template', {
      location_id: home.id,
      name: 'Rack with names',
      layout: { kind: 'rack', units: 8, width: 19, numbering: 'bottom', mount: 'floor' },
      compartment_name: 'U{n}',
    });
    expect(isToolError(refused)).toBe(true);
    // A member can't make one.
    expect(
      isToolError(
        await tool(louis, 'create_place_template', {
          location_id: home.id,
          from: 'rack_19_42',
          name: 'Not mine',
        }),
      ),
    ).toBe(true);
    const listed = await data(louis, 'list_place_templates', {
      location_id: home.id,
      query: 'mini rack',
    });
    expect(listed.items[0]).toMatchObject({
      layout: { kind: 'rack', units: 8, width: 10 },
      compartment_kind: null,
    });
    const office = await room('Server closet');
    const placed = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: office,
      name: 'Closet rack',
      template: 'Mini rack',
    });
    expect(placed.compartments).toBe(0);
    const [row] = await own<{ layout: Json }>(
      db,
      'SELECT layout FROM public.places WHERE id = $1',
      [placed.place.id],
    );
    expect(row?.layout).toMatchObject({ kind: 'rack', units: 8, width: 10 });
  });
});
