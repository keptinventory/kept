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
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Loc, ok, own, place } from '../../test/things.js';
import { ADD_COMPARTMENTS_PROBLEMS } from '../templates/furniture-view.js';
import { runTool, toolsFor } from './context.js';
import type { ToolContext, ToolVia } from './types.js';

// The place tools (#313): update_place is the app's place form (Rename, Move, its fields, Order of
// the places here and Move up / Move down) and turn_into_boxes is "Turn places into boxes", each
// through its route's operation, so the same rules and the same Undo hold. Ibrahim owns Home
// (Complete: MCP and the assistant on) and Garage; Louis is a member of Home, Talia a viewer;
// Alfred owns بيت العائلة, which none of them can see.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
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
  {
    scope = 'write',
    via = 'mcp',
    ifMatch,
  }: { scope?: 'read' | 'write'; via?: ToolVia; ifMatch?: number } = {},
): ToolContext => {
  seq += 1;
  return {
    deps: {
      pools: db.pools,
      jobs: null,
      files: null,
      providerResolved: async () => true,
      baseUrl: 'https://kept.example',
    },
    principal: { userId: who.userId, mfa: false, scope },
    locale: 'en',
    requestId: `place-tool-${seq}`,
    via,
    ...(ifMatch !== undefined ? { ifMatch } : {}),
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

async function refusal(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (!isToolError(env)) throw new Error(`${name} answered ${JSON.stringify(env.data)}`);
  return env.error;
}

type Row = {
  name: string;
  kind_key: string;
  parent_id: string | null;
  child_order: string;
  sort: number;
  row_version: number;
};
const row = async (id: string) =>
  (
    await own<Row>(
      db,
      'SELECT name, kind_key, parent_id, child_order, sort, row_version FROM public.places WHERE id = $1',
      [id],
    )
  )[0];

const events = (requestLike: string) =>
  own<{ id: string; action: string; entity_id: string; undoable_until: Date | null }>(
    db,
    `SELECT id, action, entity_id, undoable_until FROM public.audit_events
      WHERE request_id LIKE $1 ORDER BY id`,
    [requestLike],
  );

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  garage = await createLocation(t, db, ibrahim, 'complete', 'Garage');
  family = await createLocation(t, db, alfred, 'complete', 'بيت العائلة');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t?.app.close();
});

describe('update_place', () => {
  it('renames a place and changes its kind, as the app’s Rename does: one undoable place.update', async () => {
    const study = await place(db, home, 'Study');
    const c = ctx(louis);
    const d = await data(c, 'update_place', {
      place_id: study,
      fields: { name: 'Office', kind: 'closet' },
    });
    expect(d.place).toMatchObject({ id: study, kind: 'closet', untrusted: { name: 'Office' } });
    expect(d.changed_fields).toEqual(['name', 'kind']);
    expect(await row(study)).toMatchObject({ name: 'Office', kind_key: 'closet' });
    const [event] = await events(c.requestId);
    expect(event).toMatchObject({ id: d.audit_event_id, action: 'place.update' });
    expect(d.undo_until).toBe(event?.undoable_until?.toISOString());
    // The app's Undo puts it back.
    ok(await call(t, `/api/v1/audit/${d.audit_event_id}/undo`, { as: louis, body: {} }));
    expect(await row(study)).toMatchObject({ name: 'Study', kind_key: 'room' });
  });

  it('moves a place into another, or to the top of the location (place.move, undoable)', async () => {
    const hall = await place(db, home, 'Hall');
    const cupboard = await place(db, home, 'Hall cupboard');
    const moved = await data(louis, 'update_place', {
      place_id: cupboard,
      fields: { parent_id: hall },
    });
    expect(moved.place.untrusted.path).toEqual(['Home', 'Hall', 'Hall cupboard']);
    expect((await row(cupboard))?.parent_id).toBe(hall);
    const [event] = await own<{ action: string }>(
      db,
      'SELECT action FROM public.audit_events WHERE id = $1',
      [moved.audit_event_id],
    );
    expect(event?.action).toBe('place.move');
    expect(moved.undo_until).not.toBeNull();
    // Never into itself or a place inside it, and never inside the Unplaced area.
    expect(
      await refusal(louis, 'update_place', { place_id: hall, fields: { parent_id: hall } }),
    ).toBe('conflict');
    expect(
      await refusal(louis, 'update_place', { place_id: hall, fields: { parent_id: cupboard } }),
    ).toBe('conflict');
    await data(louis, 'update_place', { place_id: cupboard, fields: { parent_id: null } });
    expect((await row(cupboard))?.parent_id).toBeNull();
    expect(
      await refusal(louis, 'update_place', {
        place_id: hall,
        fields: { parent_id: home.unplacedId },
      }),
    ).toBe('conflict');
  });

  it('sets Custom order, then Move up / Move down among the places beside it', async () => {
    const pantry = await place(db, home, 'Pantry');
    const a = await place(db, home, 'Shelf A', pantry);
    const b = await place(db, home, 'Shelf B', pantry);
    const c = await place(db, home, 'Shelf C', pantry);
    // Not in Custom order yet: the app's 409, said as it says it.
    expect(await refusal(louis, 'update_place', { place_id: c, move: 'up' })).toBe('conflict');
    const order = await data(louis, 'update_place', {
      place_id: pantry,
      fields: { child_order: 'custom' },
    });
    expect(order.changed_fields).toEqual(['child_order']);
    expect((await row(pantry))?.child_order).toBe('custom');
    const ctxUp = ctx(louis);
    const up = await data(ctxUp, 'update_place', { place_id: c, move: 'up' });
    expect(up.order).toEqual([a, c, b]);
    // The app's reorder: audited once on the parent, not undoable (the opposite move is the undo).
    const [event] = await events(ctxUp.requestId);
    expect(event).toMatchObject({ action: 'place.reorder', entity_id: pantry });
    expect(event?.undoable_until).toBeNull();
    expect(up).toMatchObject({ audit_event_id: event?.id, undo_until: null });
    expect((await data(louis, 'update_place', { place_id: c, move: 'down' })).order).toEqual([
      a,
      b,
      c,
    ]);
    // At the end there is no step to take: refused, nothing written.
    expect(await refusal(louis, 'update_place', { place_id: c, move: 'down' })).toBe('conflict');
    // The rest of the top of a location is always A to Z.
    expect(await refusal(louis, 'update_place', { place_id: pantry, move: 'up' })).toBe('conflict');
  });

  // #694: a floor at the top of a location moves as on the location's Order of the floors.
  it('moves a floor at the top of a location up or down, audited on the location', async () => {
    const floor = async (name: string) =>
      (
        await own<{ id: string }>(
          db,
          `INSERT INTO public.places (location_id, name, kind_key, sort)
           VALUES ($1, $2, 'floor', (SELECT coalesce(max(sort) + 1, 0) FROM public.places
                                      WHERE location_id = $1 AND parent_id IS NULL
                                        AND kind_key = 'floor'))
           RETURNING id`,
          [home.id, name],
        )
      )[0]?.id as string;
    const upstairs = await floor('Upstairs');
    const downstairs = await floor('Downstairs');
    const c = ctx(louis);
    const up = await data(c, 'update_place', { place_id: downstairs, move: 'up' });
    const order = up.order as string[];
    expect(order.indexOf(downstairs)).toBe(order.indexOf(upstairs) - 1);
    const [event] = await events(c.requestId);
    expect(event).toMatchObject({ action: 'location.floor_order', entity_id: home.id });
    expect(event?.undoable_until).toBeNull();
    expect(up).toMatchObject({ audit_event_id: event?.id, undo_until: null });
    // A viewer can't.
    expect(await refusal(talia, 'update_place', { place_id: upstairs, move: 'up' })).toBe(
      'forbidden',
    );
  });

  // #734: as the app's place form, a place at the top changed to a floor goes after the floors.
  it('a place at the top changed to a floor goes after the floors there', async () => {
    await own(
      db,
      `INSERT INTO public.places (location_id, name, kind_key, sort)
       VALUES ($1, 'Cellar', 'floor', (SELECT coalesce(max(sort) + 1, 0) FROM public.places
                                        WHERE location_id = $1 AND parent_id IS NULL
                                          AND kind_key = 'floor'))`,
      [home.id],
    );
    // Made by hand, so it holds `sort` 0.
    const den = await place(db, home, 'Den');
    await data(louis, 'update_place', { place_id: den, fields: { kind: 'floor' } });
    const [top] = await own<{ max: number }>(
      db,
      `SELECT max(sort)::int AS max FROM public.places
        WHERE location_id = $1 AND parent_id IS NULL AND kind_key = 'floor' AND id <> $2
          AND deleted_at IS NULL`,
      [home.id, den],
    );
    expect(top?.max).not.toBeNull();
    expect((await row(den))?.sort).toBe((top?.max as number) + 1);
  });

  it('gives a place an icon of its own, and null puts its kind’s back', async () => {
    const icon = async (id: string) =>
      (
        await own<{ icon: string | null }>(db, 'SELECT icon FROM public.places WHERE id = $1', [id])
      )[0]?.icon;
    const den = await place(db, home, 'Den');
    const c = ctx(louis);
    const d = await data(c, 'update_place', { place_id: den, fields: { icon: 'lucide:sofa' } });
    expect(d.changed_fields).toEqual(['icon']);
    expect(await icon(den)).toBe('lucide:sofa');
    expect((await events(c.requestId))[0]).toMatchObject({ action: 'place.update' });
    // The app's Undo takes it off again.
    ok(await call(t, `/api/v1/audit/${d.audit_event_id}/undo`, { as: louis, body: {} }));
    expect(await icon(den)).toBeNull();
    await data(ctx(louis), 'update_place', { place_id: den, fields: { icon: 'lucide:tv' } });
    await data(ctx(louis), 'update_place', { place_id: den, fields: { icon: null } });
    expect(await icon(den)).toBeNull();
  });

  it('refuses an icon that is no icon’s name, and writes nothing', async () => {
    const nook = await place(db, home, 'Nook');
    for (const icon of ['sofa', 'https://example.com/a.svg', 'lucide:Sofa Bed'])
      expect(await refusal(louis, 'update_place', { place_id: nook, fields: { icon } })).toBe(
        'validation',
      );
    expect((await row(nook))?.row_version).toBe(1);
  });

  it('refuses a field its kind doesn’t have, and a kind there is none of', async () => {
    const attic = await place(db, home, 'Attic');
    expect(
      await refusal(louis, 'update_place', { place_id: attic, fields: { custom: { nope: 1 } } }),
    ).toBe('validation');
    expect(
      await refusal(louis, 'update_place', { place_id: attic, fields: { kind: 'spaceship' } }),
    ).toBe('validation');
    expect((await row(attic))?.kind_key).toBe('room');
  });

  it('a confirmed card on a place changed since is precondition_failed, nothing written', async () => {
    const loft = await place(db, home, 'Loft');
    const was = (await row(loft))?.row_version as number;
    await data(ibrahim, 'update_place', { place_id: loft, fields: { name: 'Loft (big)' } });
    expect(
      await refusal(ctx(louis, { via: 'assistant', ifMatch: was }), 'update_place', {
        place_id: loft,
        fields: { name: 'Loft (small)' },
      }),
    ).toBe('precondition_failed');
    expect((await row(loft))?.name).toBe('Loft (big)');
  });

  it('a viewer and a read-only connection are refused, and never offered it', async () => {
    const den = await place(db, home, 'Den');
    expect(await refusal(talia, 'update_place', { place_id: den, fields: { name: 'Snug' } })).toBe(
      'forbidden',
    );
    expect(
      await refusal(ctx(louis, { scope: 'read' }), 'update_place', {
        place_id: den,
        fields: { name: 'Snug' },
      }),
    ).toBe('token_scope');
    expect((await row(den))?.name).toBe('Den');
    const forTalia = (await toolsFor(ctx(talia), [home.id]))[0]?.tools ?? [];
    expect(forTalia).not.toContain('update_place');
    expect(forTalia).not.toContain('turn_into_boxes');
    for (const via of ['mcp', 'assistant'] as const) {
      const forLouis = (await toolsFor(ctx(louis, { via }), [home.id]))[0]?.tools ?? [];
      expect(forLouis).toContain('update_place');
      expect(forLouis).toContain('turn_into_boxes');
    }
  });

  it('a place in another location, or one the caller can’t see, is not found', async () => {
    const bench = await place(db, garage, 'Workbench');
    const majlis = await place(db, family, 'المجلس');
    // Louis isn't in Garage: the place isn't there for him.
    expect(
      await refusal(louis, 'update_place', { place_id: bench, fields: { name: 'Bench' } }),
    ).toBe('not_found');
    // Named with Home as the location, Garage's place is not found.
    expect(
      await refusal(ibrahim, 'update_place', {
        location_id: home.id,
        place_id: bench,
        fields: { name: 'Bench' },
      }),
    ).toBe('not_found');
    // Nor may a place go inside one of another location.
    const shelf = await place(db, home, 'Shelf by the door');
    expect(
      await refusal(ibrahim, 'update_place', { place_id: shelf, fields: { parent_id: bench } }),
    ).toBe('not_found');
    expect(
      await refusal(ibrahim, 'update_place', {
        location_id: home.id,
        place_id: majlis,
        fields: { name: 'x' },
      }),
    ).toBe('not_found');
    // Asked in a location the caller can't reach: unavailable, as every tool answers.
    expect(
      await refusal(ibrahim, 'update_place', {
        location_id: family.id,
        place_id: majlis,
        fields: { name: 'x' },
      }),
    ).toBe('tool_unavailable');
    expect((await row(bench))?.name).toBe('Workbench');
  });

  it('turns furniture onto its side and renumbers it, as the app’s Turn it: one undoable place.turn', async () => {
    const study = await place(db, home, 'Den');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { parentId: study, template: { builtin: 'cube_1x4' }, name: 'Narrow cubes' },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string }[] };
    const c = ctx(louis);
    const d = await data(c, 'update_place', {
      place_id: made.place.id,
      turn: 'right',
      renumber: true,
    });
    const [event] = await events(c.requestId);
    expect(event).toMatchObject({ id: d.audit_event_id, action: 'place.turn' });
    // Cube 1 was the top; its top went right, so it is the rightmost now: Cube 4.
    const first = made.compartments[0]?.id as string;
    expect((await row(first))?.name).toBe('Cube 4');
    ok(await call(t, `/api/v1/audit/${d.audit_event_id}/undo`, { as: louis, body: {} }));
    expect((await row(first))?.name).toBe('Cube 1');
    // A place that isn't furniture can't be turned.
    expect(
      await refusal(louis, 'update_place', {
        place_id: study,
        turn: 'left',
        renumber: false,
      }),
    ).toBe('conflict');
    // A rename and a turn in one call would answer one Undo for two changes: refused, unwritten.
    const both = ctx(louis);
    expect(
      await refusal(both, 'update_place', {
        place_id: made.place.id,
        fields: { name: 'Tall cubes' },
        turn: 'left',
        renumber: true,
      }),
    ).toBe('validation');
    expect(await events(both.requestId)).toHaveLength(0);
    expect((await row(made.place.id))?.name).toBe('Narrow cubes');
  });

  it('changes furniture’s layout as the app’s Change layout: one undoable place.change_layout', async () => {
    const study = await place(db, home, 'Box room');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { parentId: study, template: { builtin: 'cube_2x2' }, name: 'Square cubes' },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string; n: number }[] };
    const [a, b] = [...made.compartments].sort((x, y) => x.n - y.n).map((x) => x.id);
    // list_contents shows the grid on its first page only, in a few words.
    const listed = await tool(louis, 'list_contents', { place_id: made.place.id, limit: 2 });
    if (isToolError(listed)) throw new Error(listed.hint);
    expect(listed.data.furniture).toEqual({ kind: 'grid', columns: 2, rows: 2 });
    const next = await data(louis, 'list_contents', {
      place_id: made.place.id,
      cursor: listed.next_cursor,
    });
    expect(next.furniture).toBeUndefined();
    // Any other place answers none.
    expect((await data(louis, 'list_contents', { place_id: study })).furniture).toBeUndefined();

    // A row more at the bottom, the codes kept: one event, two new compartments.
    const c = ctx(louis);
    const d = await data(c, 'update_place', {
      place_id: made.place.id,
      layout: { rows: 3 },
      renumber: false,
    });
    const written = await events(c.requestId);
    expect(written.map((x) => x.action)).toEqual(['place.change_layout']);
    expect(written[0]?.id).toBe(d.audit_event_id);
    const live = async () =>
      (
        await own<{ n: string }>(
          db,
          'SELECT count(*) AS n FROM public.places WHERE parent_id = $1 AND deleted_at IS NULL',
          [made.place.id],
        )
      )[0]?.n;
    expect(await live()).toBe('6');
    ok(await call(t, `/api/v1/audit/${d.audit_event_id}/undo`, { as: louis, body: {} }));
    expect(await live()).toBe('4');

    // No tool puts anything in the Trash: a change that takes compartments out is refused,
    // naming them, and nothing is written.
    const fewer = ctx(louis);
    const refused = await tool(fewer, 'update_place', {
      place_id: made.place.id,
      layout: { rows: 1 },
      renumber: false,
    });
    expect(isToolError(refused) && refused.error).toBe('validation');
    expect(isToolError(refused) && refused.hint).toBe(
      'Taking compartments out puts them in the Trash, so it is done on the furniture’s page in the app. This would take out Cube 3 and Cube 4.',
    );
    expect(await events(fewer.requestId)).toHaveLength(0);
    expect(await live()).toBe('4');
    // Drawers are one column: from two columns, that takes the second out.
    const drawers = await tool(louis, 'update_place', {
      place_id: made.place.id,
      layout: { kind: 'drawers' },
      renumber: true,
    });
    expect(isToolError(drawers) && drawers.hint).toContain(
      'This would take out Cube 2 and Cube 4.',
    );
    expect((await row(b as string))?.name).toBe('Cube 2');

    // A kind switch that loses no column works: a bookcase's shelves become drawers.
    const shelves = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { parentId: study, template: { builtin: 'bookcase' }, name: 'Tall bookcase' },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string; n: number }[] };
    const first = [...shelves.compartments].sort((x, y) => x.n - y.n)[0]?.id as string;
    await data(louis, 'update_place', {
      place_id: shelves.place.id,
      layout: { kind: 'drawers', rows: 7 },
      renumber: true,
    });
    expect((await row(first))?.kind_key).toBe('drawer');
    expect((await row(first))?.name).toBe('Drawer 1');
    expect((await row(a as string))?.name).toBe('Cube 1');

    // The tool leaves its ranges to the handler: a count of 0 or past the limit is refused, in
    // the tool's own words.
    for (const layout of [{ rows: 0 }, { rows: 41 }, { columns: 13 }]) {
      const out = await tool(louis, 'update_place', {
        place_id: made.place.id,
        layout,
        renumber: false,
      });
      expect(isToolError(out) && out.hint).toBe('Check layout: rows 1 to 40, columns 1 to 12.');
    }
    const mixed = ctx(louis);
    expect(
      await refusal(mixed, 'update_place', {
        place_id: made.place.id,
        fields: { name: 'Chest' },
        layout: { rows: 4 },
        renumber: false,
      }),
    ).toBe('validation');
    expect(await events(mixed.requestId)).toHaveLength(0);
    expect(
      await refusal(louis, 'update_place', { place_id: made.place.id, layout: { rows: 4 } }),
    ).toBe('validation');
    expect(
      await refusal(talia, 'update_place', {
        place_id: made.place.id,
        layout: { rows: 4 },
        renumber: false,
      }),
    ).toBe('forbidden');
  });
});

describe('update_place with a template (#436)', () => {
  const CUBES = { template: 'cube_2x4' };
  const ONE_KIND_PER_CALL =
    'Send fields, turn, layout, template and move as separate update_place calls, one each.';

  const give = (placeId: string, code: string) =>
    own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', $2, $3)`,
      [home.id, code, placeId],
    );
  /** A plain place that can take compartments: `place()` makes a Room, which can't. */
  const closet = async (loc: Loc, name: string) => {
    const id = await place(db, loc, name);
    await own(db, "UPDATE public.places SET kind_key = 'closet' WHERE id = $1", [id]);
    return id;
  };
  const live = async (id: string) =>
    Number(
      (
        await own<{ n: string }>(
          db,
          'SELECT count(*) AS n FROM public.places WHERE parent_id = $1 AND deleted_at IS NULL',
          [id],
        )
      )[0]?.n,
    );
  const ownTemplate = async (name: string, shared: Loc = home) =>
    ok(
      await call(t, `/api/v1/accounts/${home.accountId}/place-templates`, {
        as: ibrahim,
        body: {
          name,
          layout: { kind: 'grid', across: 3, up: 2 },
          kindKey: 'furniture',
          compartmentKindKey: 'cube',
          compartmentName: 'Fach {n}',
          codePattern: '{parent}-F{col:02}{row:02}',
          locationIds: [shared.id],
        },
      }),
      201,
    ).id as string;

  it('adds the compartments from a template: one undoable place.add_compartments event', async () => {
    const cupboard = await closet(home, 'Plain cupboard');
    await give(cupboard, 'PC1');
    const c = ctx(louis);
    const d = await data(c, 'update_place', {
      place_id: cupboard,
      ...CUBES,
      code_pattern: '{parent}-F{col:02}{row:02}',
    });
    const written = await events(c.requestId);
    expect(written.map((x) => x.action)).toEqual(['place.add_compartments']);
    expect(written[0]).toMatchObject({ id: d.audit_event_id, entity_id: cupboard });
    expect(written[0]?.undoable_until).not.toBeNull();
    expect(d.changed_fields).toEqual([]);
    expect(await live(cupboard)).toBe(8);
    ok(await call(t, `/api/v1/audit/${d.audit_event_id}/undo`, { as: louis, body: {} }));
    expect(await live(cupboard)).toBe(0);
  });

  it('takes a template by its name and refuses a name two templates share, listing their ids', async () => {
    const shelf = await closet(home, 'Named shelf');
    await give(shelf, 'NS1');
    const first = await ownTemplate('Wide cube shelf');
    await data(louis, 'update_place', { place_id: shelf, template: 'wide CUBE shelf' });
    expect(await live(shelf)).toBe(6);
    // A second template of the same name: the caller asks which, and passes an id.
    const second = await ownTemplate('Wide cube shelf');
    const other = await closet(home, 'Other shelf');
    await give(other, 'OS1');
    const out = await tool(louis, 'update_place', {
      place_id: other,
      template: 'Wide cube shelf',
    });
    expect(isToolError(out) && out.error).toBe('validation');
    expect(isToolError(out) && out.hint).toContain(first);
    expect(isToolError(out) && out.hint).toContain(second);
    expect(await live(other)).toBe(0);
    await data(louis, 'update_place', { place_id: other, template: second });
    expect(await live(other)).toBe(6);
  });

  it('refuses template together with fields, a move, a turn or a layout, and writes nothing', async () => {
    const plain = await closet(home, 'Mixed plain');
    await give(plain, 'MP1');
    const cases: [string, Record<string, unknown>][] = [
      ['fields', { fields: { name: 'Renamed' } }],
      ['move', { move: 'up' }],
      ['turn', { turn: 'left', renumber: false }],
      ['layout', { layout: { rows: 3 }, renumber: false }],
    ];
    for (const [label, extra] of cases) {
      const c = ctx(louis);
      const out = await tool(c, 'update_place', {
        place_id: plain,
        ...CUBES,
        ...extra,
      });
      expect(isToolError(out) && out.error, label).toBe('validation');
      expect(isToolError(out) && out.hint, label).toBe(ONE_KIND_PER_CALL);
      expect(await events(c.requestId), label).toHaveLength(0);
    }
    expect(await live(plain)).toBe(0);
    expect((await row(plain))?.name).toBe('Mixed plain');
  });

  it('refuses renumber with template: it stays with turn and layout', async () => {
    const cabinet = await closet(home, 'Renumber cabinet');
    await give(cabinet, 'RC1');
    for (const renumber of [true, false]) {
      expect(await refusal(louis, 'update_place', { place_id: cabinet, ...CUBES, renumber })).toBe(
        'validation',
      );
    }
    expect(await live(cabinet)).toBe(0);
  });

  it('refuses a place that has compartments with the route’s 409 sentence', async () => {
    const study = await place(db, home, 'Furnished study');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { parentId: study, template: { builtin: 'cube_2x2' }, name: 'Furnished cubes' },
      }),
      201,
    ) as unknown as { place: { id: string } };
    const viaRoute = await call(t, `/api/v1/places/${made.place.id}/add-compartments`, {
      as: louis,
      body: { template: { builtin: 'cube_2x4' } },
    });
    expect(viaRoute.statusCode).toBe(409);
    const c = ctx(louis);
    const out = await tool(c, 'update_place', { place_id: made.place.id, ...CUBES });
    expect(isToolError(out) && out.error).toBe('conflict');
    expect(isToolError(out) && out.hint).toContain(ADD_COMPARTMENTS_PROBLEMS.furniture);
    expect(await events(c.requestId)).toHaveLength(0);
    expect(await live(made.place.id)).toBe(4);
  });

  it('refuses a room with the route’s 409 sentence, until its kind is changed', async () => {
    const den = await place(db, home, 'Den with a cupboard');
    const c = ctx(louis);
    const out = await tool(c, 'update_place', { place_id: den, ...CUBES });
    expect(isToolError(out) && out.error).toBe('conflict');
    expect(isToolError(out) && out.hint).toContain(ADD_COMPARTMENTS_PROBLEMS.room);
    expect(await events(c.requestId)).toHaveLength(0);
    expect(await live(den)).toBe(0);
    // What the sentence says to do works, over MCP too.
    await data(louis, 'update_place', { place_id: den, fields: { kind: 'closet' } });
    await data(louis, 'update_place', { place_id: den, ...CUBES });
    expect(await live(den)).toBe(8);
  });

  it('refuses a count or an orientation the template can’t take, naming that field only', async () => {
    const shed = await closet(home, 'Hint shed');
    await give(shed, 'HS1');
    const hint = async (fields: Record<string, unknown>) => {
      const out = await tool(louis, 'update_place', { place_id: shed, ...fields });
      expect(isToolError(out) && out.error).toBe('validation');
      return isToolError(out) ? out.hint : '';
    };
    // A count outside 1 and the layout limit is the schema's to refuse, as create_place's is.
    expect(await hint({ ...CUBES, count: 0 })).toBe(
      'Check count: Too small: expected number to be >=1',
    );
    // Its own sentence for each field, and no value of the caller's in it.
    const codePatternHint =
      'Check template: code_pattern is a pattern with the placeholders a template’s codes use, or null for none.';
    expect(await hint({ ...CUBES, code_pattern: '{nope}' })).toBe(codePatternHint);
    // An empty pattern is refused too (null is how a caller asks for no codes), with the same sentence.
    expect(await hint({ ...CUBES, code_pattern: '' })).toBe(codePatternHint);
    // An orientation outside the two is the schema's to refuse, naming the field, before the handler.
    // Zod's exact message is pinned on purpose: it proves the answer is the schema's own and echoes
    // no value; adjust the sentence on a zod upgrade.
    expect(await hint({ ...CUBES, orientation: 'diagonal' })).toBe(
      'Check orientation: Invalid option: expected one of "upright"|"side"',
    );
    // An empty template name is the schema's to refuse too (a template has a name, id or key).
    expect(await hint({ template: '' })).toBe(
      'Check template: Too small: expected string to have >=1 characters',
    );
    // The fields beside it need a template: the schema's to refuse, naming `template`.
    expect(await hint({ fields: { name: 'X' }, count: 3 })).toBe(
      'Check template: `orientation`, `count` and `code_pattern` go with `template`, and only then',
    );
    expect(await live(shed)).toBe(0);
  });

  it('answers a template not shared with this location as not found, and a place of another location too', async () => {
    const elsewhere = await ownTemplate('Garage-only shelf', garage);
    const cabinet = await closet(home, 'Unshared cabinet');
    await give(cabinet, 'UC1');
    // By its id the template is not found; by its name nothing here has it (the tool's own words).
    for (const [from, error] of [
      [elsewhere, 'not_found'],
      ['Garage-only shelf', 'validation'],
    ] as const) {
      const c = ctx(louis);
      const out = await tool(c, 'update_place', { place_id: cabinet, template: from });
      expect(isToolError(out) && out.error, from).toBe(error);
      expect(await events(c.requestId), from).toHaveLength(0);
    }
    expect(await live(cabinet)).toBe(0);
  });

  it('refuses a place of another location and a read-only connection', async () => {
    const bench = await closet(garage, 'Garage bench');
    await own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', 'GB1', $2)`,
      [garage.id, bench],
    );
    // Asked with Home as the location, Garage's place is not there.
    const c = ctx(ibrahim);
    expect(
      await refusal(c, 'update_place', {
        location_id: home.id,
        place_id: bench,
        ...CUBES,
      }),
    ).toBe('not_found');
    expect(await events(c.requestId)).toHaveLength(0);
    // A read-only connection is refused before anything else, here or there.
    expect(
      await refusal(ctx(ibrahim, { scope: 'read' }), 'update_place', {
        location_id: garage.id,
        place_id: bench,
        ...CUBES,
      }),
    ).toBe('token_scope');
    expect(await live(bench)).toBe(0);
  });

  it('refuses a viewer and a read-only connection, and a template of the wrong kind', async () => {
    const hall = await closet(home, 'Viewer hall');
    await give(hall, 'VH1');
    expect(await refusal(talia, 'update_place', { place_id: hall, ...CUBES })).toBe('forbidden');
    expect(
      await refusal(ctx(louis, { scope: 'read' }), 'update_place', {
        place_id: hall,
        ...CUBES,
      }),
    ).toBe('token_scope');
    // A rack is not compartments, and `from` is required.
    expect(await refusal(louis, 'update_place', { place_id: hall, template: 'rack_42u' })).toBe(
      'validation',
    );
    expect(await refusal(louis, 'update_place', { place_id: hall, template: '' })).toBe(
      'validation',
    );
    expect(await live(hall)).toBe(0);
  });
});

describe('turn_into_boxes', () => {
  it('turns places into boxes as the app’s Turn places into boxes, one Undo for all', async () => {
    const closet = await place(db, home, 'Hall closet');
    const one = await place(db, home, 'Crate one', closet);
    const two = await place(db, home, 'Crate two', closet);
    const rack = await place(db, home, 'Rack', closet);
    await place(db, home, 'Rack top', rack);
    const kitchen = await place(db, home, 'Kitchen');
    const cable = await createThing(t, louis, home, { name: 'Extension lead', placeId: one });
    const c = ctx(louis);
    const d = await data(c, 'turn_into_boxes', { place_ids: [one, two, rack, kitchen] });
    expect((d.boxes as Answer[]).map((b) => b.id)).toEqual([one, two]);
    expect((d.boxes as Answer[])[0]).toMatchObject({
      untrusted: { name: 'Crate one', path: ['Home', 'Hall closet'] },
    });
    expect(
      (d.refused as Answer[]).map((r) => [r.place.id, r.reason, r.place.untrusted.name]),
    ).toEqual([
      [rack, 'has_places', 'Rack'],
      [kitchen, 'top_level', 'Kitchen'],
    ]);
    // The same id, now a thing, with what was in it inside it.
    const [box] = await own<{ id: string; place_id: string }>(
      db,
      'SELECT id, place_id FROM public.things WHERE id = $1',
      [one],
    );
    expect(box).toEqual({ id: one, place_id: closet });
    const [inside] = await own<{ container_id: string }>(
      db,
      'SELECT container_id FROM public.things WHERE id = $1',
      [cable.id],
    );
    expect(inside?.container_id).toBe(one);
    // The app's audit: one undoable place.convert_to_container per box.
    const written = await events(c.requestId);
    expect(written.map((e) => [e.action, e.entity_id])).toEqual([
      ['place.convert_to_container', one],
      ['place.convert_to_container', two],
    ]);
    expect(written.every((e) => e.undoable_until)).toBe(true);
    expect(d.audit_event_ids).toEqual(written.map((e) => e.id));
    expect(d.audit_event_id).toBe(written[0]?.id);
    // The app's one Undo, all or none: both are places again, the lead back in its place.
    ok(await call(t, '/api/v1/audit/undo', { as: louis, body: { eventIds: d.audit_event_ids } }));
    expect((await row(one))?.parent_id).toBe(closet);
    expect((await row(two))?.parent_id).toBe(closet);
    const [back] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [cable.id],
    );
    expect(back?.place_id).toBe(one);
  });

  it('places under different parents, in one call; nothing that can become a box is refused', async () => {
    const shed = await place(db, home, 'Shed');
    const loft = await place(db, home, 'Loft space');
    const tub = await place(db, home, 'Tub', shed);
    const bag = await place(db, home, 'Bag', loft);
    const d = await data(louis, 'turn_into_boxes', { place_ids: [tub, bag] });
    expect((d.boxes as Answer[]).map((b) => b.id)).toEqual([tub, bag]);
    expect(d.audit_event_ids).toHaveLength(2);
    expect(await refusal(louis, 'turn_into_boxes', { place_ids: [shed] })).toBe('conflict');
  });

  it('a viewer is refused; a place elsewhere is not found; nothing changes', async () => {
    const porch = await place(db, home, 'Porch');
    const crate = await place(db, home, 'Porch crate', porch);
    const bench = await place(db, garage, 'Garage shelf');
    const pegs = await place(db, garage, 'Pegs', bench);
    expect(await refusal(talia, 'turn_into_boxes', { place_ids: [crate] })).toBe('forbidden');
    expect(
      await refusal(ibrahim, 'turn_into_boxes', { location_id: home.id, place_ids: [crate, pegs] }),
    ).toBe('not_found');
    expect(await refusal(louis, 'turn_into_boxes', { place_ids: [pegs] })).toBe('not_found');
    expect(await row(crate)).toBeDefined();
    expect(await row(pegs)).toBeDefined();
  });
});
