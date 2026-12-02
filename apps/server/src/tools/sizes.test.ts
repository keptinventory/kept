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
import { join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, type Loc, own, place } from '../../test/things.js';
import { runTool } from './context.js';
import type { ToolContext } from './types.js';

// Real sizes over MCP and the assistant (#484, field parity #215): add_thing and update_thing take
// a thing's `size` (outside) and `inside`, update_place a place's `inside` and `outside`, each
// `[w, d, h]` in millimetres, checked as the app's forms are; get_thing gives them back.
// Ibrahim owns Home (Complete); Louis is a member.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let home: Loc;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;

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
    requestId: `size-tool-${seq}`,
    via: 'mcp',
  };
};

async function tool(who: Person, name: ToolName, args: Record<string, unknown>) {
  const env = (await runTool(ctx(who), name, args)) as Envelope<Answer>;
  const parsed = envelopeSchema(TOOL_DEFS[name].output).safeParse(env);
  expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(
    true,
  );
  expect(byteLength(env)).toBeLessThanOrEqual(OUTPUT_LIMIT_BYTES);
  return env;
}

async function data(who: Person, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (isToolError(env)) throw new Error(`${name}: ${env.error} (${env.hint})`);
  return env.data;
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  await join(db, home.id, louis.userId, 'member');
});

afterAll(async () => {
  await t?.app.close();
});

describe('sizes through the tools', () => {
  it('sets, changes one box of, refuses and reads back a thing’s size', async () => {
    const made = await data(louis, 'add_thing', {
      location_id: home.id,
      items: [{ name: 'Storage box', size: [330, 380, 300] }],
    });
    const id = made.things[0].id as string;
    const [row] = await own<{ size: unknown }>(db, 'SELECT size FROM public.things WHERE id = $1', [
      id,
    ]);
    expect(row?.size).toEqual({ outside: { w: 330, d: 380, h: 300 } });

    // Its inside, the outside left as it is.
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: id,
      fields: { inside: [310, 360, 280] },
    });
    const got = await data(louis, 'get_thing', { location_id: home.id, thing_id: id });
    expect(got.thing.size).toEqual([330, 380, 300]);
    expect(got.thing.inside).toEqual([310, 360, 280]);

    // Two sides, or a side past 50 m, are refused as the app refuses them.
    for (const size of [
      [330, 380],
      [330, 380, 60_000],
    ]) {
      const bad = await tool(louis, 'update_thing', {
        location_id: home.id,
        thing_id: id,
        fields: { size },
      });
      expect(isToolError(bad)).toBe(true);
    }

    // null clears one box; both cleared is no size.
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: id,
      fields: { size: null, inside: null },
    });
    const cleared = await data(louis, 'get_thing', { location_id: home.id, thing_id: id });
    expect(cleared.thing.size).toBeUndefined();
  });

  it('gives a place its inside', async () => {
    const [made] = await own<{ id: string }>(
      db,
      `INSERT INTO public.places (location_id, name, kind_key) VALUES ($1, 'Hall cupboard', 'closet')
       RETURNING id`,
      [home.id],
    );
    const hall = made?.id as string;
    // A fourth number is refused, not dropped.
    const four = await tool(louis, 'update_place', {
      location_id: home.id,
      place_id: hall,
      fields: { inside: [900, 550, 2000, 10] },
    });
    expect(isToolError(four)).toBe(true);
    // A room's size is its rectangle on the map.
    const roomId = await place(db, home, 'Den');
    const roomSize = await tool(louis, 'update_place', {
      location_id: home.id,
      place_id: roomId,
      fields: { inside: [4000, 3000, 2500] },
    });
    expect(isToolError(roomSize)).toBe(true);
    await data(louis, 'update_place', {
      location_id: home.id,
      place_id: hall,
      fields: { inside: [900, 550, 2000] },
    });
    const [row] = await own<{ size: unknown }>(db, 'SELECT size FROM public.places WHERE id = $1', [
      hall,
    ]);
    expect(row?.size).toEqual({ inside: { w: 900, d: 550, h: 2000 } });
  });
});
