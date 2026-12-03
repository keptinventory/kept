import {
  byteLength,
  type Envelope,
  envelopeSchema,
  isToolError,
  OUTPUT_LIMIT_BYTES,
  TOOL_DEFS,
  type ToolName,
} from '@kept/mcp';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import {
  createLocation,
  createThing,
  eventsOf,
  type Json,
  type Loc,
  own,
} from '../../test/things.js';
import { registerThingUndo } from '../things/undo.js';
import { runTool } from './context.js';
import type { ToolContext, ToolVia } from './types.js';

// The thing link tools (#631, part 2): link_things and unlink_things, the thing page's Links
// (POST /things/:id/links, DELETE /thing-links/:linkId) over MCP, and get_thing listing a thing's
// links with their ids. `things.edit` (members and up), both things live and in one location,
// each change an undoable `thing.link` / `thing.unlink`. Paperless links are not among them
// (D248). Ibrahim owns Home; Louis is a member, Talia a viewer. Alfred owns بيت العائلة.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
let family: Loc;
let mower: Json;
let module: Json;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;

let seq = 0;
const ctx = (
  who: Person,
  { scope = 'write', via = 'mcp' }: { scope?: 'read' | 'write'; via?: ToolVia } = {},
): ToolContext => {
  seq += 1;
  return {
    deps: { pools: db.pools, jobs: null, files: null, providerResolved: async () => true },
    principal: { userId: who.userId, mfa: false, scope },
    locale: 'en',
    requestId: `thing-link-tool-${seq}`,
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

const links = async (thingId: string) =>
  own<{ id: string; from_thing_id: string; to_thing_id: string; kind: string }>(
    db,
    `SELECT id, from_thing_id, to_thing_id, kind FROM public.thing_links
      WHERE from_thing_id = $1 OR to_thing_id = $1 ORDER BY id`,
    [thingId],
  );

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  registerThingUndo();
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  family = await createLocation(t, db, alfred, 'complete', 'بيت العائلة');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
  mower = await createThing(t, ibrahim, home, { name: 'Robot mower' });
  module = await createThing(t, ibrahim, home, { name: 'Robonect module' });
});

afterAll(async () => {
  await t?.app.close();
});

describe('link_things', () => {
  it('links two things by id or short ID as one undoable thing.link, and get_thing lists it on both', async () => {
    const [code] = await own<{ code: string }>(
      db,
      `SELECT code FROM public.short_ids WHERE thing_id = $1 AND state = 'assigned'`,
      [mower.id],
    );
    expect(code?.code).toBeTruthy();
    const made = await data(louis, 'link_things', {
      thing_id: module.id,
      to_thing_id: code?.code,
      kind: 'accessory_of',
    });
    expect(made.link).toMatchObject({
      kind: 'accessory_of',
      direction: 'from',
      from_thing_id: module.id,
      thing_id: mower.id,
      untrusted: { name: 'Robot mower' },
    });
    expect(made.undo_until).toBeTruthy();
    const events = await eventsOf(db, home.id, made.link.id);
    expect(events).toEqual([
      expect.objectContaining({
        id: made.audit_event_id,
        action: 'thing.link',
        actor_id: louis.userId,
      }),
    ]);
    expect(events[0]?.undoable_until).not.toBeNull();

    const fromSide = await data(louis, 'get_thing', { thing_id: module.id });
    expect(fromSide.thing.links).toEqual([
      expect.objectContaining({
        id: made.link.id,
        kind: 'accessory_of',
        direction: 'from',
        thing_id: mower.id,
      }),
    ]);
    const toSide = await data(talia, 'get_thing', { thing_id: mower.id });
    expect(toSide.thing.links).toEqual([
      expect.objectContaining({ id: made.link.id, direction: 'to', thing_id: module.id }),
    ]);
  });

  it('meets the app’s checks: not to itself, not twice, not across locations', async () => {
    const blade = await createThing(t, ibrahim, home, { name: 'Spare blade' });
    expect(
      (
        await refused(ibrahim, 'link_things', {
          thing_id: blade.id,
          to_thing_id: blade.id,
          kind: 'related',
        })
      ).error,
    ).toBe('validation');
    await data(ibrahim, 'link_things', {
      thing_id: blade.id,
      to_thing_id: mower.id,
      kind: 'spare_part_for',
    });
    expect(
      (
        await refused(ibrahim, 'link_things', {
          thing_id: blade.id,
          to_thing_id: mower.id,
          kind: 'spare_part_for',
        })
      ).error,
    ).toBe('conflict');
    const elsewhere = await createThing(t, alfred, family, { name: 'Mower' });
    expect(
      (
        await refused(ibrahim, 'link_things', {
          thing_id: blade.id,
          to_thing_id: elsewhere.id,
          kind: 'spare_part_for',
        })
      ).error,
    ).toBe('not_found');
    expect((await links(blade.id)).length).toBe(1);
  });

  it('is refused to a viewer, a read-only connection, the assistant and another household', async () => {
    const args = { thing_id: module.id, to_thing_id: mower.id, kind: 'related' };
    expect((await refused(talia, 'link_things', args)).error).toBe('forbidden');
    expect((await refused(ctx(ibrahim, { scope: 'read' }), 'link_things', args)).error).toBe(
      'token_scope',
    );
    expect((await refused(ctx(ibrahim, { via: 'assistant' }), 'link_things', args)).error).toBe(
      'tool_unavailable',
    );
    expect((await refused(alfred, 'link_things', { ...args, location_id: family.id })).error).toBe(
      'not_found',
    );
    expect((await links(module.id)).filter((l) => l.kind === 'related')).toEqual([]);
  });
});

describe('undo of a link, and a long list of links', () => {
  it('refuses to undo a link a merge re-pointed since, and leaves it', async () => {
    const a = await createThing(t, ibrahim, home, { name: 'Old charger' });
    const b = await createThing(t, ibrahim, home, { name: 'Charger' });
    const made = await data(louis, 'link_things', {
      thing_id: a.id,
      to_thing_id: mower.id,
      kind: 'spare_part_for',
    });
    // What kept.merge_things() does to a merged thing's links: the same row, re-pointed, with no
    // event of the link's own (0042).
    await own(db, 'UPDATE public.thing_links SET from_thing_id = $2 WHERE id = $1', [
      made.link.id,
      b.id,
    ]);
    const res = await call(t, `/api/v1/audit/${made.audit_event_id}/undo`, {
      as: louis,
      body: {},
    });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ code: 'undo_refused', reason: 'changed_since' });
    expect(await links(b.id)).toEqual([
      { id: made.link.id, from_thing_id: b.id, to_thing_id: mower.id, kind: 'spare_part_for' },
    ]);
  });

  it('refuses to undo a link another removal takes while the undo waits, and records nothing', async () => {
    const strap = await createThing(t, ibrahim, home, { name: 'Shoulder strap' });
    const made = await data(louis, 'link_things', {
      thing_id: strap.id,
      to_thing_id: mower.id,
      kind: 'accessory_of',
    });
    // A removal in another transaction holds the row: the undo reads it (no lock), then its
    // DELETE waits, and finds nothing left once that removal commits.
    const other = new pg.Client({ connectionString: db.urls.owner });
    await other.connect();
    try {
      await other.query('BEGIN');
      await other.query('DELETE FROM public.thing_links WHERE id = $1', [made.link.id]);
      const { rows: me } = await other.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const undo = call(t, `/api/v1/audit/${made.audit_event_id}/undo`, { as: louis, body: {} });
      for (let i = 0; ; i += 1) {
        const [w] = await own<{ n: number }>(
          db,
          'SELECT count(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid))',
          [me[0]?.pid],
        );
        if ((w?.n ?? 0) > 0) break;
        if (i > 200) throw new Error('the undo never waited on the removal');
        await new Promise((r) => setTimeout(r, 25));
      }
      await other.query('COMMIT');
      const res = await undo;
      expect(res.statusCode, res.body).toBe(409);
      expect(res.body).toContain('that link is gone already');
    } finally {
      await other.end();
    }
    expect((await eventsOf(db, home.id, made.link.id)).map((e) => e.action)).toEqual([
      'thing.link',
    ]);
  });

  it('a removal that finds the link taken by another while it waits answers 404 and records nothing', async () => {
    const bag = await createThing(t, ibrahim, home, { name: 'Grass bag' });
    const made = await data(louis, 'link_things', {
      thing_id: bag.id,
      to_thing_id: mower.id,
      kind: 'accessory_of',
    });
    const other = new pg.Client({ connectionString: db.urls.owner });
    await other.connect();
    try {
      await other.query('BEGIN');
      await other.query('DELETE FROM public.thing_links WHERE id = $1', [made.link.id]);
      const { rows: me } = await other.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const removal = call(t, `/api/v1/thing-links/${made.link.id}`, {
        as: louis,
        method: 'DELETE',
      });
      for (let i = 0; ; i += 1) {
        const [w] = await own<{ n: number }>(
          db,
          'SELECT count(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid))',
          [me[0]?.pid],
        );
        if ((w?.n ?? 0) > 0) break;
        if (i > 200) throw new Error('the removal never waited on the other one');
        await new Promise((r) => setTimeout(r, 25));
      }
      await other.query('COMMIT');
      const res = await removal;
      expect(res.statusCode, res.body).toBe(404);
    } finally {
      await other.end();
    }
    expect((await eventsOf(db, home.id, made.link.id)).map((e) => e.action)).toEqual([
      'thing.link',
    ]);
  });

  it('get_thing says how many links there are when it lists only the first 20', async () => {
    const hub = await createThing(t, ibrahim, home, { name: 'USB hub' });
    for (let i = 0; i < 21; i += 1) {
      const cable = await createThing(t, ibrahim, home, { name: `Cable ${i + 1}` });
      await data(ibrahim, 'link_things', {
        thing_id: cable.id,
        to_thing_id: hub.id,
        kind: 'accessory_of',
      });
    }
    const got = await data(louis, 'get_thing', { thing_id: hub.id });
    expect(got.thing.links).toHaveLength(20);
    expect(got.thing.links_total).toBe(21);
    const few = await data(louis, 'get_thing', { thing_id: module.id });
    expect(few.thing.links_total).toBeUndefined();
  });
});

describe('unlink_things', () => {
  it('removes a link by its id or by its two things and kind, undoable thing.unlink, and the undo puts it back', async () => {
    const battery = await createThing(t, ibrahim, home, { name: 'Battery pack' });
    const first = await data(ibrahim, 'link_things', {
      thing_id: battery.id,
      to_thing_id: mower.id,
      kind: 'consumable_for',
    });
    const gone = await data(louis, 'unlink_things', { link_id: first.link.id });
    expect(gone.link_id).toBe(first.link.id);
    expect(gone.undo_until).toBeTruthy();
    expect(await links(battery.id)).toEqual([]);
    const events = await eventsOf(db, home.id, first.link.id);
    expect(events.map((e) => e.action)).toEqual(['thing.link', 'thing.unlink']);
    expect(events[1]?.undoable_until).not.toBeNull();

    // Undone in the app, as any connection's change is: the link is back with its id.
    const res = await call(t, `/api/v1/audit/${gone.audit_event_id}/undo`, {
      as: louis,
      body: {},
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(await links(battery.id)).toEqual([
      {
        id: first.link.id,
        from_thing_id: battery.id,
        to_thing_id: mower.id,
        kind: 'consumable_for',
      },
    ]);

    const byThings = await data(ibrahim, 'unlink_things', {
      thing_id: battery.id,
      to_thing_id: mower.id,
      kind: 'consumable_for',
    });
    expect(byThings.link_id).toBe(first.link.id);
    expect(await links(battery.id)).toEqual([]);
    expect(
      (
        await refused(ibrahim, 'unlink_things', {
          thing_id: battery.id,
          to_thing_id: mower.id,
          kind: 'consumable_for',
        })
      ).error,
    ).toBe('not_found');
  });

  it('finds a related or bundled link from either thing, and a one-way kind only as it was made', async () => {
    const case_ = await createThing(t, ibrahim, home, { name: 'Carry case' });
    const related = await data(ibrahim, 'link_things', {
      thing_id: case_.id,
      to_thing_id: mower.id,
      kind: 'related',
    });
    const reversed = await data(louis, 'unlink_things', {
      thing_id: mower.id,
      to_thing_id: case_.id,
      kind: 'related',
    });
    expect(reversed.link_id).toBe(related.link.id);
    expect(await links(case_.id)).toEqual([]);

    // Both directions made: each order removes its own link, not the other.
    const there = await data(ibrahim, 'link_things', {
      thing_id: case_.id,
      to_thing_id: mower.id,
      kind: 'related',
    });
    const back = await data(ibrahim, 'link_things', {
      thing_id: mower.id,
      to_thing_id: case_.id,
      kind: 'related',
    });
    const fromMower = await data(louis, 'unlink_things', {
      thing_id: mower.id,
      to_thing_id: case_.id,
      kind: 'related',
    });
    expect(fromMower.link_id).toBe(back.link.id);
    expect((await links(case_.id)).map((l) => l.id)).toEqual([there.link.id]);
    await data(ibrahim, 'link_things', {
      thing_id: mower.id,
      to_thing_id: case_.id,
      kind: 'related',
    });
    const fromCase = await data(louis, 'unlink_things', {
      thing_id: case_.id,
      to_thing_id: mower.id,
      kind: 'related',
    });
    expect(fromCase.link_id).toBe(there.link.id);
    expect((await links(case_.id)).map((l) => [l.from_thing_id, l.kind])).toEqual([
      [mower.id, 'related'],
    ]);
    await data(louis, 'unlink_things', {
      thing_id: case_.id,
      to_thing_id: mower.id,
      kind: 'related',
    });
    expect(await links(case_.id)).toEqual([]);

    const accessory = await data(ibrahim, 'link_things', {
      thing_id: case_.id,
      to_thing_id: mower.id,
      kind: 'accessory_of',
    });
    expect(
      (
        await refused(louis, 'unlink_things', {
          thing_id: mower.id,
          to_thing_id: case_.id,
          kind: 'accessory_of',
        })
      ).error,
    ).toBe('not_found');
    expect((await links(case_.id)).map((l) => l.id)).toEqual([accessory.link.id]);
  });

  it('is refused to a viewer and another household, and leaves the link', async () => {
    const made = await data(ibrahim, 'link_things', {
      thing_id: module.id,
      to_thing_id: mower.id,
      kind: 'bundled_with',
    });
    expect((await refused(talia, 'unlink_things', { link_id: made.link.id })).error).toBe(
      'forbidden',
    );
    expect(
      (await refused(alfred, 'unlink_things', { location_id: family.id, link_id: made.link.id }))
        .error,
    ).toBe('not_found');
    expect((await links(module.id)).map((l) => l.id)).toContain(made.link.id);
  });
});
