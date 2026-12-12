import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { EXPORT_PATHS, type ExportEntity, newId } from '@kept/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TestApp } from '../../../test/app.js';
import { type TestDb, testDb } from '../../../test/db.js';
import { type TestFiles, testFiles, uniqueJpeg, upload } from '../../../test/files.js';
import { act, draft, draftPurchase, type InboxPageJson, inbox } from '../../../test/inbox.js';
import { forgeKeptExport, stageKeptRun } from '../../../test/kept-export.js';
import { auditOf, call, join, type Person, peopleApp, person } from '../../../test/people.js';
import {
  builtinType,
  createLocation,
  createThing,
  type Loc,
  ok,
  own,
} from '../../../test/things.js';
import { forgeZip } from '../../../test/zip-forge.js';
import { open, type Sealed } from '../../crypto/envelope.js';
import { fixedSecretKeys, keyringOf } from '../../crypto/keyring.js';
import { withScope } from '../../db/scope.js';
import { AppError } from '../../http/errors.js';
import { ArchiveError } from '../../portability/zip/limits.js';
import { resolveScan } from '../../scan/resolve.js';
import { aadOf } from '../../secrets/service.js';
import { importArchiveKey } from '../../storage/blob-store.js';
import { runKeptImport } from './job.js';
import { keptDryRun } from './plan.js';
import { openKeptArchive, readManifest } from './read.js';
import { unlockSecrets } from './secrets.js';

// A Kept export imported into a new location, on the server it came from:
// every row remapped, labels re-issued with the old codes kept, files byte-identical, the
// secrets with the passphrase, history carried as `import` events, and a resumed run
// that makes nothing twice. The export is made with the registry's own readers
// (test/kept-export.ts); the round trip through the export job is test/portability.

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const PASSPHRASE = 'correct horse battery staple';
const keys = fixedSecretKeys(keyringOf({ version: 1, key: randomBytes(32), retired: new Map() }));

let db: TestDb;
let t: TestApp;
let files: TestFiles;
let ibrahim: Person;
let alfred: Person;
let bruce: Person;
let home: Loc;
let shelf: string;
const ids: Record<string, string> = {};

const scopeOf = (p: Person) => ({ userId: p.userId, mfa: true });
const deps = () => ({ pools: db.pools, files, keys, log: { info: () => {}, error: () => {} } });

const running = (runId: string, progress?: number) =>
  own(
    db,
    `UPDATE public.import_runs SET status = 'running', started_at = now(),
            progress = coalesce($2, progress) WHERE id = $1`,
    [runId, progress ?? null],
  );

const runOf = async (runId: string) =>
  (
    await own<{
      status: string;
      progress: number;
      total: number | null;
      error: string | null;
      key: Sealed | null;
    }>(
      db,
      `SELECT status, progress, total, error, secrets_key_ciphertext AS key
         FROM public.import_runs WHERE id = $1`,
      [runId],
    )
  )[0];

const count = async (sql: string, values: unknown[]) =>
  Number((await own<{ n: string }>(db, sql, values))[0]?.n ?? 0);

async function newTarget(name: string): Promise<Loc> {
  return createLocation(t, db, alfred, 'complete', name);
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  files = await testFiles();
  // Opening the secrets with the passphrase is https only (https-only-routes.test.ts).
  t = await peopleApp(db, { files, secretKeys: keys, publicUrl: 'https://kept.example' });
  ibrahim = await person(t, db, 'ibrahim');
  alfred = await person(t, db, 'alfred');
  bruce = await person(t, db, 'bruce');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  await join(db, home.id, bruce.userId, 'admin');
  await own(
    db,
    `INSERT INTO public.instance_settings (key, value)
     VALUES ('recovery_kit_acknowledged_at', to_jsonb(now())) ON CONFLICT (key) DO NOTHING`,
  );
  const shelfRes = await call(t, `/api/v1/locations/${home.id}/places`, {
    as: ibrahim,
    body: { parentId: null, name: 'Shelf', kindKey: 'room' },
  });
  shelf = ok(shelfRes, 201).id;
  const safeType = await builtinType(db, 'safe');
  const safe = await createThing(t, ibrahim, home, {
    name: 'Safe',
    typeId: safeType,
    placeId: shelf,
  });
  ids.safe = safe.id;
  const put = await call(t, `/api/v1/things/${safe.id}/secrets/combination`, {
    as: ibrahim,
    method: 'PUT',
    body: { value: '12-34-56' },
  });
  expect(put.statusCode, put.body).toBe(204);
  ids.passports = (
    await createThing(t, ibrahim, home, { name: 'Passports', containerId: safe.id })
  ).id;
  ids.drill = (
    await createThing(t, ibrahim, home, {
      name: 'Drill',
      typeId: await builtinType(db, 'power_tool'),
      purchase: { purchasedOn: '2026-01-10', currency: 'EGP', price: '1500' },
    })
  ).id;
  const up = await upload(t, ibrahim, home.id, await uniqueJpeg());
  expect(up.statusCode, up.body).toBe(201);
  ids.photo = (up.json() as { id: string }).id;
  const attach = await call(t, '/api/v1/attachments', {
    as: ibrahim,
    body: {
      locationId: home.id,
      fileId: ids.photo,
      subject: { thingId: ids.drill },
      role: 'photo',
    },
  });
  expect(attach.statusCode, attach.body).toBe(201);
  // The map (#138): the shelf as a room, the safe hung on its back wall at 1.75 m.
  await own(
    db,
    `INSERT INTO public.map_nodes (location_id, place_id, x_cm, z_cm, w_cm, d_cm, room_kind, surface)
     VALUES ($1, $2, 0, 0, 400, 300, 'room', 'wood')`,
    [home.id, shelf],
  );
  await own(
    db,
    `INSERT INTO public.map_nodes (location_id, thing_id, x_cm, z_cm, rot, model, height_cm)
     VALUES ($1, $2, 120, 10, 0, 'wall_cabinet', 175)`,
    [home.id, safe.id],
  );
});

afterAll(async () => {
  await t.app.close();
  await files.cleanup();
});

describe('a Kept export imported on the server it came from', () => {
  let target: Loc;
  let runId: string;
  let forged: Awaited<ReturnType<typeof forgeKeptExport>>;

  beforeAll(async () => {
    forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      keys,
      passphrase: PASSPHRASE,
    });
    target = await newTarget('Home, moved');
    runId = await stageKeptRun(db, files, forged, {
      userId: alfred.userId,
      locationId: target.id,
      status: 'checked',
    });
  });

  afterAll(() => forged.cleanup());

  it('dry-runs: re-issued labels, files, secrets and history, writing nothing', async () => {
    const report = await withScope(db.pools.app, scopeOf(alfred), async (_tx, client) => {
      const archive = await openKeptArchive(files.blobs, runId, forged.bytes);
      try {
        return await keptDryRun(client, archive, target.id);
      } finally {
        archive.close();
      }
    });
    expect(report.summary).toMatchObject({
      things: 3,
      places: 1,
      attachments: 1,
      files: 1,
      codesAdopted: 0,
      codesReissued: 3,
      secrets: 1,
      members: [{ name: 'Bruce', role: 'admin' }],
    });
    expect(report.summary.history).toBeGreaterThan(0);
    expect(report.rows.map((r) => r.issues[0]?.code)).toEqual([
      'code_taken',
      'code_taken',
      'code_taken',
    ]);
    expect(
      await count('SELECT count(*) AS n FROM public.things WHERE location_id = $1', [target.id]),
    ).toBe(0);
    expect(
      await count('SELECT count(*) AS n FROM public.short_ids WHERE location_id = $1', [target.id]),
    ).toBe(0);
  });

  it('checks the passphrase by decrypting, and seals the key onto the run', async () => {
    const wrong = await unlockSecrets(
      { pools: db.pools, files, keys },
      scopeOf(alfred),
      runId,
      'not the passphrase at all',
      'test',
    ).catch((e: unknown) => e);
    expect(wrong).toBeInstanceOf(AppError);
    expect((wrong as AppError).code).toBe('passphrase_wrong');
    expect((await runOf(runId))?.key).toBeNull();
    await unlockSecrets(
      { pools: db.pools, files, keys },
      scopeOf(alfred),
      runId,
      PASSPHRASE,
      'test',
    );
    expect((await runOf(runId))?.key).not.toBeNull();
  });

  it('imports every row, remapped, with labels, files, secrets and history', async () => {
    await running(runId);
    await runKeptImport(deps(), scopeOf(alfred), runId);
    const run = await runOf(runId);
    expect(run).toMatchObject({ status: 'done', error: null, key: null });
    expect(run?.progress).toBe(run?.total);
    expect(await files.blobs.exists(importArchiveKey(runId))).toBe(false);

    const map = new Map(
      (
        await own<{ source_id: string; entity_id: string }>(
          db,
          `SELECT source_id, entity_id FROM public.import_source_ids
            WHERE run_id = $1 AND entity_type IN ('thing', 'place', 'file')`,
          [runId],
        )
      ).map((r) => [r.source_id, r.entity_id]),
    );
    const safe = map.get(ids.safe as string) as string;
    const passports = map.get(ids.passports as string) as string;
    const drill = map.get(ids.drill as string) as string;
    expect([safe, passports, drill].every((x) => x && !Object.values(ids).includes(x))).toBe(true);
    const things = await own<{
      id: string;
      name: string;
      container_id: string | null;
      place_id: string | null;
      created_via: string;
    }>(
      db,
      `SELECT id, name, container_id, place_id, created_via FROM public.things
        WHERE location_id = $1 ORDER BY name`,
      [target.id],
    );
    expect(things.map((x) => x.name)).toEqual(['Drill', 'Passports', 'Safe']);
    expect(things.find((x) => x.id === passports)?.container_id).toBe(safe);
    expect(things.find((x) => x.id === safe)?.place_id).toBe(map.get(shelf));
    // The map travels too, a thing on a wall at its height (#138).
    const nodes = await own<{ thing_id: string | null; model: string | null; height_cm: number }>(
      db,
      `SELECT thing_id, model, height_cm FROM public.map_nodes
        WHERE location_id = $1 AND thing_id IS NOT NULL`,
      [target.id],
    );
    expect(nodes).toEqual([{ thing_id: safe, model: 'wall_cabinet', height_cm: 175 }]);
    expect(new Set(things.map((x) => x.created_via))).toEqual(new Set(['import']));

    // Same server: every code is taken, so each thing has a new one and its old one as `kept`.
    const old = await own<{ code: string; thing_id: string }>(
      db,
      `SELECT code, thing_id FROM public.short_ids WHERE location_id = $1 AND thing_id IS NOT NULL`,
      [home.id],
    );
    expect(old).toHaveLength(3);
    for (const o of old) {
      const now = map.get(o.thing_id) as string;
      const [legacy] = await own<{ thing_id: string }>(
        db,
        `SELECT thing_id FROM public.legacy_codes
          WHERE location_id = $1 AND source = 'kept' AND code = $2`,
        [target.id, o.code],
      );
      expect(legacy?.thing_id).toBe(now);
      expect(
        await count(
          `SELECT count(*) AS n FROM public.short_ids
            WHERE thing_id = $1 AND is_primary AND state = 'assigned'`,
          [now],
        ),
      ).toBe(1);
      const opened = await withScope(db.pools.app, scopeOf(alfred), (_tx, c) =>
        resolveScan(
          c,
          { text: `https://kept.old.example/l/${o.code}` },
          {
            lookupEnabled: async () => false,
          },
        ),
      );
      expect(opened).toEqual({
        outcome: 'open',
        target: { kind: 'thing', id: now, locationId: target.id },
      });
    }

    // The photo: the same bytes, attached to the new drill.
    const [photo] = await own<{ sha256: string; thing_id: string }>(
      db,
      `SELECT f.sha256, a.thing_id FROM public.attachments a JOIN public.files f ON f.id = a.file_id
        WHERE a.location_id = $1`,
      [target.id],
    );
    const [source] = await own<{ sha256: string }>(
      db,
      'SELECT sha256 FROM public.files WHERE id = $1',
      [ids.photo],
    );
    expect(photo).toEqual({ sha256: source?.sha256, thing_id: drill });

    // The purchase came with the drill.
    const [bought] = await own<{ total: string; currency: string }>(
      db,
      `SELECT p.total::text AS total, p.currency FROM public.things t
         JOIN public.purchase_lines l ON l.id = t.purchase_line_id
         JOIN public.purchases p ON p.id = l.purchase_id WHERE t.id = $1`,
      [drill],
    );
    expect(bought).toEqual({ total: '1500.0000', currency: 'EGP' });

    // The secret, sealed under this server's keyring for its new row.
    const [value] = await own<{ id: string; field_key: string; ciphertext: Sealed }>(
      db,
      `SELECT id, field_key, ciphertext FROM public.secret_values
        WHERE thing_id = $1 AND superseded_at IS NULL`,
      [safe],
    );
    expect(value?.field_key).toBe('combination');
    expect(
      open(
        keys.get().keyring,
        value?.ciphertext as Sealed,
        aadOf(value?.id as string, 'combination'),
      ).toString('utf8'),
    ).toBe('12-34-56');

    // History: carried as `import` events of the run, named for who did it before.
    const carried = await own<{
      action: string;
      actor_id: string;
      diff: Record<string, unknown> | null;
    }>(
      db,
      `SELECT action, actor_id, diff FROM public.audit_events
        WHERE location_id = $1 AND actor_type = 'import' ORDER BY at, id`,
      [target.id],
    );
    expect(carried.length).toBeGreaterThan(0);
    expect(carried.every((e) => e.actor_id === runId)).toBe(true);
    expect(carried.some((e) => e.action === 'thing.create')).toBe(true);
    expect(JSON.stringify(carried)).not.toContain('12-34-56');
    expect(await count('SELECT count(*) AS n FROM public.audit_events_default', [])).toBe(0);
  });

  it('does nothing when the job runs again for a done run', async () => {
    const before = await count(
      'SELECT count(*) AS n FROM public.audit_events WHERE location_id = $1',
      [target.id],
    );
    await runKeptImport(deps(), scopeOf(alfred), runId);
    expect(
      await count('SELECT count(*) AS n FROM public.audit_events WHERE location_id = $1', [
        target.id,
      ]),
    ).toBe(before);
  });
});

describe('POST /api/v1/imports/:id/passphrase', () => {
  // catalogue: POST /api/v1/imports/:id/passphrase
  it('checks the passphrase, answers the run unlocked, and audits import.passphrase', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      keys,
      passphrase: PASSPHRASE,
    });
    try {
      const target = await newTarget('Home, by the route');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
        status: 'checked',
      });
      await own(db, 'UPDATE public.import_runs SET inspect = $2 WHERE id = $1', [
        runId,
        JSON.stringify({ source: 'kept_zip', kept: { includesSecrets: true } }),
      ]);
      const url = `/api/v1/imports/${runId}/passphrase`;
      const wrong = await call(t, url, { as: alfred, body: { passphrase: 'not this one, no' } });
      expect(wrong.statusCode, wrong.body).toBe(400);
      expect(wrong.json()).toMatchObject({ code: 'passphrase_wrong' });
      expect((await call(t, url, { as: bruce, body: { passphrase: PASSPHRASE } })).statusCode).toBe(
        404,
      );
      const right = ok(await call(t, url, { as: alfred, body: { passphrase: PASSPHRASE } }));
      expect(right.secrets).toEqual({ present: true, unlocked: true });
      expect(JSON.stringify(right)).not.toContain(PASSPHRASE);
      const events = (await auditOf(db, target.id)).filter((e) => e.action === 'import.passphrase');
      expect(events).toHaveLength(1);
      expect(JSON.stringify(events)).not.toContain(PASSPHRASE);
    } finally {
      await forged.cleanup();
    }
  });
});

describe('resuming and refusing', () => {
  it('a resumed run makes nothing twice', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (m, entries) => {
        // No history: a resume from the start would carry it twice (a real resume never starts
        // before what it already wrote: the batch and its progress commit together).
        entries.set(EXPORT_PATHS.data('history'), Buffer.from(''));
        m.counts.history = 0;
      },
    });
    try {
      const target = await newTarget('Home, resumed');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      const tables = [
        'things',
        'places',
        'short_ids',
        'legacy_codes',
        'attachments',
        'files',
        'purchases',
      ];
      const counts = async () =>
        Promise.all(
          tables.map((x) =>
            count(`SELECT count(*) AS n FROM public.${x} WHERE location_id = $1`, [target.id]),
          ),
        );
      const first = await counts();
      await files.blobs.put(importArchiveKey(runId), forged.file, {
        contentType: 'application/zip',
        bytes: forged.bytes,
      });
      await running(runId, 2);
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect((await runOf(runId))?.status).toBe('done');
      expect(await counts()).toEqual(first);
      // The account's registries were matched, not made again.
      expect(
        await count(`SELECT count(*) AS n FROM public.types WHERE owner_account_id = $1`, [
          target.accountId,
        ]),
      ).toBe(0);
    } finally {
      await forged.cleanup();
    }
  });

  it('a file the export lacks is left out, and its thing imports without it', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (m, entries) => {
        for (const f of m.files) entries.delete(f.path);
      },
    });
    try {
      const target = await newTarget('Home, no photos');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect((await runOf(runId))?.status).toBe('done');
      expect(
        await count('SELECT count(*) AS n FROM public.things WHERE location_id = $1', [target.id]),
      ).toBe(3);
      expect(
        await count('SELECT count(*) AS n FROM public.attachments WHERE location_id = $1', [
          target.id,
        ]),
      ).toBe(0);
      const skipped = await own<{ after: unknown }>(
        db,
        `SELECT diff->'skipped_rows'->'after' AS after FROM public.audit_events
          WHERE location_id = $1 AND action = 'import.run' AND diff ? 'skipped_rows'`,
        [target.id],
      );
      expect(JSON.stringify(skipped)).toContain('file_missing');
    } finally {
      await forged.cleanup();
    }
  });

  it('without the passphrase the import runs and the secrets are left out', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      keys,
      passphrase: PASSPHRASE,
    });
    try {
      const target = await newTarget('Home, no secrets');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
        status: 'checked',
      });
      for (let i = 0; i < 3; i++) {
        await expect(
          unlockSecrets(
            { pools: db.pools, files, keys },
            scopeOf(alfred),
            runId,
            `wrong ${i} passphrase`,
            'test',
          ),
        ).rejects.toMatchObject({ code: 'passphrase_wrong' });
      }
      await running(runId);
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect((await runOf(runId))?.status).toBe('done');
      expect(
        await count('SELECT count(*) AS n FROM public.secret_values WHERE location_id = $1', [
          target.id,
        ]),
      ).toBe(0);
    } finally {
      await forged.cleanup();
    }
  });

  it('reads a version-1 export, without the entities and fields version 2 added', async () => {
    const strip = (entries: Map<string, Buffer | null>, entity: ExportEntity, keys: string[]) => {
      const name = EXPORT_PATHS.data(entity);
      const lines = (entries.get(name)?.toString('utf8') ?? '').split('\n').filter(Boolean);
      const out = lines.map((l) => {
        const row = JSON.parse(l) as Record<string, unknown>;
        for (const k of keys) delete row[k];
        return `${JSON.stringify(row)}\n`;
      });
      entries.set(name, Buffer.from(out.join('')));
    };
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (m, entries) => {
        // As Kept 1.0 to 1.5.0 wrote it: no condition reports, no counts for them, and the
        // attachments and service lines without the columns added since.
        m.version = 1;
        const counts = m.counts as Partial<Record<ExportEntity, number>>;
        for (const e of ['condition-reports', 'condition-report-rooms'] as const) {
          delete counts[e];
          entries.delete(EXPORT_PATHS.data(e));
        }
        strip(entries, 'attachments', ['conditionRoomId']);
        strip(entries, 'service-lines', ['consumableThingId', 'consumedQuantity']);
      },
    });
    try {
      const target = await newTarget('Home, from 1.4');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      const archive = await openKeptArchive(files.blobs, runId, forged.bytes);
      const manifest = await readManifest(archive);
      archive.close();
      expect(manifest.counts['condition-reports']).toBe(0);
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      expect(
        await count('SELECT count(*) AS n FROM public.things WHERE location_id = $1', [target.id]),
      ).toBe(3);
      expect(
        await count('SELECT count(*) AS n FROM public.attachments WHERE location_id = $1', [
          target.id,
        ]),
      ).toBe(1);
    } finally {
      await forged.cleanup();
    }
  });

  it('refuses a newer export, and a hostile archive', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (m) => {
        m.version = 99;
      },
    });
    try {
      const target = await newTarget('Home, from the future');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      const archive = await openKeptArchive(files.blobs, runId, forged.bytes);
      await expect(readManifest(archive)).rejects.toMatchObject({ reason: 'unsupported_version' });
      archive.close();
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({
        status: 'failed',
        error: 'archive_invalid:unsupported_version',
      });
      expect(
        await count('SELECT count(*) AS n FROM public.things WHERE location_id = $1', [target.id]),
      ).toBe(0);
    } finally {
      await forged.cleanup();
    }

    const hostile = forgeZip([
      { name: 'manifest.json', data: Buffer.from('{}') },
      {
        name: 'data/things.ndjson',
        data: Buffer.from('/etc/passwd'),
        madeBy: 3,
        unixMode: 0o120777,
      },
    ]);
    const file = `${files.dir}/hostile.zip`;
    await writeFile(file, hostile);
    const runId = await stageKeptRun(
      db,
      files,
      {
        file,
        bytes: hostile.length,
        sha256: '0'.repeat(64),
        manifest: { keptVersion: 'x' } as never,
      },
      { userId: alfred.userId, locationId: (await newTarget('Home, hostile')).id },
    );
    const refused = await openKeptArchive(files.blobs, runId, hostile.length).catch(
      (e: unknown) => e,
    );
    expect(refused).toBeInstanceOf(ArchiveError);
    expect((refused as ArchiveError).reason).toBe('symlink');
  });
});

describe('templates', () => {
  it('match by name and what they apply to, so a place template is not taken for a thing one', async () => {
    const target = await newTarget('Home, with furniture');
    // The export's account has a place template; the target account a thing template of the
    // same name.
    const furniture = newId();
    const theirs = newId();
    await own(
      db,
      `INSERT INTO public.templates (id, owner_account_id, name, payload, applies_to, created_by)
       VALUES ($1, $2, 'Cube shelf', $3, 'place', $4)`,
      [
        furniture,
        home.accountId,
        JSON.stringify({
          layout: { kind: 'grid', across: 2, up: 2 },
          kindKey: 'furniture',
          compartmentKindKey: 'cube',
          compartmentName: 'Cube {n}',
        }),
        ibrahim.userId,
      ],
    );
    await own(
      db,
      `INSERT INTO public.templates (id, owner_account_id, name, payload, created_by)
       VALUES ($1, $2, 'Cube shelf', '{}', $3)`,
      [theirs, target.accountId, alfred.userId],
    );
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      const made = await own<{ id: string; applies_to: string }>(
        db,
        `SELECT id, applies_to FROM public.templates
          WHERE owner_account_id = $1 AND name = 'Cube shelf' ORDER BY applies_to`,
        [target.accountId],
      );
      expect(made.map((m) => m.applies_to)).toEqual(['place', 'thing']);
      expect(made[1]?.id).toBe(theirs);
    } finally {
      await forged.cleanup();
      await own(db, 'DELETE FROM public.templates WHERE id = $1', [furniture]);
    }
  });
});

describe('a furniture template’s picture, link and size (#432)', () => {
  it('come along: the product link, the outer size, and the picture on the template', async () => {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Study');
    const up = await upload(t, ibrahim, source.id, await uniqueJpeg());
    expect(up.statusCode, up.body).toBe(201);
    const fileId = (up.json() as { id: string }).id;
    const made = await call(t, `/api/v1/accounts/${source.accountId}/place-templates`, {
      as: ibrahim,
      body: {
        name: 'Alex, 9 drawers',
        layout: { kind: 'drawers', count: 9 },
        kindKey: 'furniture',
        compartmentKindKey: 'drawer',
        compartmentName: 'S{n:02}',
        productUrl: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
        outerSize: { widthCm: 36, depthCm: 58, heightCm: 70 },
        pictureFileId: fileId,
        locationIds: [source.id],
      },
    });
    expect(made.statusCode, made.body).toBe(201);
    const target = await newTarget('Study, imported');
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      const [tpl] = await own<{ id: string; product_url: string; outer_size: unknown }>(
        db,
        `SELECT id, product_url, outer_size FROM public.templates
          WHERE owner_account_id = $1 AND name = 'Alex, 9 drawers'`,
        [target.accountId],
      );
      expect(tpl).toMatchObject({
        product_url: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
        outer_size: { widthCm: 36, depthCm: 58, heightCm: 70 },
      });
      const pictures = await own<{ sha256: string; location_id: string }>(
        db,
        `SELECT f.sha256, a.location_id FROM public.attachments a
           JOIN public.files f ON f.id = a.file_id
          WHERE a.place_template_id = $1`,
        [tpl?.id],
      );
      const [original] = await own<{ sha256: string }>(
        db,
        'SELECT sha256 FROM public.files WHERE id = $1',
        [fileId],
      );
      expect(pictures).toEqual([{ sha256: original?.sha256, location_id: target.id }]);
    } finally {
      await forged.cleanup();
    }
  });

  it('leave a template already in the target alone: its picture is not replaced', async () => {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Den');
    const up = await upload(t, ibrahim, source.id, await uniqueJpeg());
    expect(up.statusCode, up.body).toBe(201);
    const fileId = (up.json() as { id: string }).id;
    const body = {
      name: 'Kallax, matched',
      layout: { kind: 'grid', across: 2, up: 2 },
      kindKey: 'furniture',
      compartmentKindKey: 'cube',
      compartmentName: 'Cube {n}',
    };
    const made = await call(t, `/api/v1/accounts/${source.accountId}/place-templates`, {
      as: ibrahim,
      body: { ...body, pictureFileId: fileId, locationIds: [source.id] },
    });
    expect(made.statusCode, made.body).toBe(201);
    const target = await newTarget('Den, imported');
    const theirs = ok(
      await call(t, `/api/v1/accounts/${target.accountId}/place-templates`, {
        as: alfred,
        body: { ...body, locationIds: [target.id] },
      }),
      201,
    ) as unknown as { id: string };
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      expect(
        await own(db, 'SELECT 1 FROM public.attachments WHERE place_template_id = $1', [theirs.id]),
      ).toEqual([]);
    } finally {
      await forged.cleanup();
    }
  });
});

describe('furniture made from an own template, and sizes', () => {
  const alex = {
    name: 'Alex, office',
    layout: { kind: 'drawers', count: 5 },
    kindKey: 'furniture',
    compartmentKindKey: 'drawer',
    compartmentName: 'D{n}',
  };

  /** A location with a piece of furniture made from its account's own template, with a picture. */
  async function officeWithFurniture(name: string, template = alex) {
    const source = await createLocation(t, db, ibrahim, 'complete', name);
    const up = await upload(t, ibrahim, source.id, await uniqueJpeg());
    expect(up.statusCode, up.body).toBe(201);
    const made = ok(
      await call(t, `/api/v1/accounts/${source.accountId}/place-templates`, {
        as: ibrahim,
        body: {
          ...template,
          pictureFileId: (up.json() as { id: string }).id,
          locationIds: [source.id],
        },
      }),
      201,
    ) as unknown as { id: string };
    const room = ok(
      await call(t, `/api/v1/locations/${source.id}/places`, {
        as: ibrahim,
        body: { parentId: null, name: 'Office room', kindKey: 'room' },
      }),
      201,
    ).id as string;
    const furniture = ok(
      await call(t, `/api/v1/locations/${source.id}/places/from-template`, {
        as: ibrahim,
        body: { parentId: room, template: { id: made.id }, name: 'Alex 01' },
      }),
      201,
    ) as unknown as { place: { id: string } };
    const before = ok(await call(t, `/api/v1/places/${furniture.place.id}`, { as: ibrahim }));
    expect(before.templatePicture).toMatchObject({ templateId: made.id });
    return { source, templateId: made.id };
  }

  /** The source imported into `target` by Alfred: the imported furniture's layout and view. */
  async function importedFurniture(source: Loc, target: Loc) {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
    } finally {
      await forged.cleanup();
    }
    const [copy] = await own<{ id: string; layout: { templateId?: string } }>(
      db,
      `SELECT id, layout FROM public.places WHERE location_id = $1 AND name = 'Alex 01'`,
      [target.id],
    );
    const view = ok(await call(t, `/api/v1/places/${copy?.id}`, { as: alfred }));
    return { layout: copy?.layout, templatePicture: view.templatePicture };
  }

  it('the imported furniture names the imported template, so its picture comes along', async () => {
    const { source, templateId } = await officeWithFurniture('Office');
    const target = await newTarget('Office, imported');
    const copy = await importedFurniture(source, target);
    const [tpl] = await own<{ id: string }>(
      db,
      `SELECT id FROM public.templates WHERE owner_account_id = $1 AND name = 'Alex, office'`,
      [target.accountId],
    );
    expect(tpl?.id).toBeDefined();
    expect(tpl?.id).not.toBe(templateId);
    expect(copy.layout?.templateId).toBe(tpl?.id);
    expect(copy.templatePicture).toMatchObject({ templateId: tpl?.id });
  });

  it('names the target’s template when one of that name was matched', async () => {
    // A name of its own: every target is in Alfred's account, where the test above made one.
    const matched = { ...alex, name: 'Alex, matched' };
    const { source } = await officeWithFurniture('Office 2', matched);
    const target = await newTarget('Office 2, imported');
    const theirs = ok(
      await call(t, `/api/v1/accounts/${target.accountId}/place-templates`, {
        as: alfred,
        body: { ...matched, locationIds: [target.id] },
      }),
      201,
    ) as unknown as { id: string };
    const copy = await importedFurniture(source, target);
    expect(copy.layout?.templateId).toBe(theirs.id);
  });

  it('a thing’s and a place’s size survive export and import', async () => {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Pantry');
    const box = (w: number, d: number, h: number) => ({ w, d, h });
    const thingSize = { outside: box(330, 380, 300), inside: box(310, 360, 280) };
    const cupboardSize = { inside: box(900, 550, 2000) };
    const cupboard = ok(
      await call(t, `/api/v1/locations/${source.id}/places`, {
        as: ibrahim,
        body: { parentId: null, name: 'Tall cupboard', kindKey: 'closet' },
      }),
      201,
    ) as unknown as { id: string };
    const now = ok(await call(t, `/api/v1/places/${cupboard.id}`, { as: ibrahim })) as unknown as {
      rowVersion: number;
    };
    ok(
      await call(t, `/api/v1/places/${cupboard.id}`, {
        as: ibrahim,
        method: 'PATCH',
        headers: { 'if-match': String(now.rowVersion) },
        body: { size: cupboardSize },
      }),
    );
    await createThing(t, ibrahim, source, { name: 'Cool box', size: thingSize });
    const target = await newTarget('Pantry, imported');
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
    } finally {
      await forged.cleanup();
    }
    const [thing] = await own<{ id: string }>(
      db,
      `SELECT id FROM public.things WHERE location_id = $1 AND name = 'Cool box'`,
      [target.id],
    );
    const [place] = await own<{ id: string }>(
      db,
      `SELECT id FROM public.places WHERE location_id = $1 AND name = 'Tall cupboard'`,
      [target.id],
    );
    expect(ok(await call(t, `/api/v1/things/${thing?.id}`, { as: alfred })).size).toEqual(
      thingSize,
    );
    expect(ok(await call(t, `/api/v1/places/${place?.id}`, { as: alfred })).size).toEqual(
      cupboardSize,
    );
  });
});

describe('label sheets and printers (#389)', () => {
  it("come with the export, a printer of the same name keeping the target's own calibration", async () => {
    const target = await newTarget('Home, with a printer');
    const sheet = newId();
    const printer = newId();
    const theirs = newId();
    await own(
      db,
      `INSERT INTO public.label_templates (id, owner_account_id, created_by, name, page_w, page_h,
                                           cols, rows, cell_w, cell_h, gap_x, margin_top,
                                           margin_bottom, margin_left, margin_right)
       VALUES ($1, $2, $3, 'Hall cupboard sheet', 210, 297, 4, 12, 45.7, 21.2, 2.5, 21.3, 21.3,
               9.85, 9.85)`,
      [sheet, home.accountId, ibrahim.userId],
    );
    await own(
      db,
      `INSERT INTO public.printer_profiles (id, owner_account_id, created_by, name, offset_x,
                                            scale_y)
       VALUES ($1, $2, $3, 'Hall laser printer', -1.25, 99.5)`,
      [printer, home.accountId, ibrahim.userId],
    );
    await own(
      db,
      `INSERT INTO public.printer_profiles (id, owner_account_id, created_by, name, offset_y)
       VALUES ($1, $2, $3, 'Hall laser printer', 2)`,
      [theirs, target.accountId, alfred.userId],
    );
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      const sheets = await own<Record<string, unknown>>(
        db,
        `SELECT name, page_w, cols, rows, cell_w, cell_h, gap_x, margin_left, margin_right,
                created_by
           FROM public.label_templates WHERE owner_account_id = $1`,
        [target.accountId],
      );
      expect(sheets).toEqual([
        {
          name: 'Hall cupboard sheet',
          page_w: 210,
          cols: 4,
          rows: 12,
          cell_w: 45.7,
          cell_h: 21.2,
          gap_x: 2.5,
          margin_left: 9.85,
          margin_right: 9.85,
          created_by: alfred.userId,
        },
      ]);
      const printers = await own<{ id: string; offset_x: number; offset_y: number }>(
        db,
        'SELECT id, offset_x, offset_y FROM public.printer_profiles WHERE owner_account_id = $1',
        [target.accountId],
      );
      expect(printers).toEqual([{ id: theirs, offset_x: 0, offset_y: 2 }]);
    } finally {
      await forged.cleanup();
      await own(db, 'DELETE FROM public.label_templates WHERE id = $1', [sheet]);
      await own(db, 'DELETE FROM public.printer_profiles WHERE id = $1', [printer]);
    }
  });
});

describe('label sheets and printers the routes would refuse (#389)', () => {
  it('skips a sheet whose figures do not add up, and a printer past the account cap', async () => {
    const target = await newTarget('Home, full of printers');
    const bad = newId();
    const printer = newId();
    // Written past the routes (an export from elsewhere could hold it): 4 × 45.7 mm of labels
    // with 20 mm margins each side make 222.8 mm on a 210 mm page.
    await own(
      db,
      `INSERT INTO public.label_templates (id, owner_account_id, created_by, name, page_w, page_h,
                                           cols, rows, cell_w, cell_h, margin_top, margin_bottom,
                                           margin_left, margin_right)
       VALUES ($1, $2, $3, 'Too wide sheet', 210, 297, 4, 12, 45.7, 21.2, 21.3, 21.3, 20, 20)`,
      [bad, home.accountId, ibrahim.userId],
    );
    await own(
      db,
      `INSERT INTO public.printer_profiles (id, owner_account_id, created_by, name)
       VALUES ($1, $2, $3, 'One printer too many')`,
      [printer, home.accountId, ibrahim.userId],
    );
    // The target account already keeps the most printers it may (other tests here may have left
    // one in Alfred's account: fill it up to the cap).
    const printersOf = () =>
      count('SELECT count(*) AS n FROM public.printer_profiles WHERE owner_account_id = $1', [
        target.accountId,
      ]);
    await own(
      db,
      `INSERT INTO public.printer_profiles (owner_account_id, created_by, name)
       SELECT $1, $2, 'Printer ' || n FROM generate_series(1, $3::int) n`,
      [target.accountId, alfred.userId, 100 - (await printersOf())],
    );
    expect(await printersOf()).toBe(100);
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      expect(
        await count(
          `SELECT count(*) AS n FROM public.label_templates
            WHERE owner_account_id = $1 AND name = 'Too wide sheet'`,
          [target.accountId],
        ),
      ).toBe(0);
      expect(await printersOf()).toBe(100);
      expect(
        await count(
          `SELECT count(*) AS n FROM public.printer_profiles
            WHERE owner_account_id = $1 AND name = 'One printer too many'`,
          [target.accountId],
        ),
      ).toBe(0);
    } finally {
      await forged.cleanup();
      await own(db, 'DELETE FROM public.label_templates WHERE id = $1', [bad]);
      await own(db, 'DELETE FROM public.printer_profiles WHERE id = $1', [printer]);
    }
  });
});

describe('merged compartments (#425)', () => {
  type Cell = { cols?: number; parts?: { placeId: string; name: string; codes: string[] }[] };

  /** A shelf with its first two cubes merged. */
  async function mergedShelf() {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Workshop');
    const room = ok(
      await call(t, `/api/v1/locations/${source.id}/places`, {
        as: ibrahim,
        body: { parentId: null, name: 'Workshop room', kindKey: 'room' },
      }),
      201,
    ).id as string;
    const made = ok(
      await call(t, `/api/v1/locations/${source.id}/places/from-template`, {
        as: ibrahim,
        body: {
          parentId: room,
          template: { builtin: 'cube_2x2' },
          name: 'Cube shelf',
          code: 'WS01',
          codePattern: '{parent}-F{col:02}{row:02}',
        },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string; n: number }[] };
    const [a, b] = made.compartments.sort((x, y) => x.n - y.n);
    ok(
      await call(t, `/api/v1/places/${made.place.id}/merge-compartments`, {
        as: ibrahim,
        body: { compartmentIds: [a?.id, b?.id] },
      }),
    );
    return { source, absorbed: b?.id as string };
  }

  async function imported(source: Loc, trashed: boolean, name: string) {
    const target = await newTarget(name);
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
      trashed,
    });
    try {
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
    } finally {
      await forged.cleanup();
    }
    const [merged] = await own<{ id: string; parent_id: string; cell: Cell }>(
      db,
      `SELECT id, parent_id, cell FROM public.places
        WHERE location_id = $1 AND cell ? 'parts' AND deleted_at IS NULL`,
      [target.id],
    );
    if (!merged) throw new Error('the merged compartment was imported');
    return { target, merged };
  }

  const split = (furniture: string, compartmentId: string) =>
    call(t, `/api/v1/places/${furniture}/split-compartment`, {
      as: alfred,
      body: { compartmentId },
    });

  it('names no id of the old server when the trash stays behind, and splits', async () => {
    const { source, absorbed } = await mergedShelf();
    const { target, merged } = await imported(source, false, 'Workshop, no trash');
    expect(merged.cell.cols).toBe(2);
    const part = merged.cell.parts?.[0];
    expect(part?.name).toBe('Cube 2');
    expect(part?.placeId).not.toBe(absorbed);

    // The part's place isn't here: the split makes it again, with its name and its own code.
    ok(await split(merged.parent_id, merged.id));
    const pieces = await own<{ id: string; name: string }>(
      db,
      `SELECT p.id, p.name FROM public.places p JOIN public.legacy_codes c ON c.place_id = p.id
        WHERE c.code = $1 AND p.location_id = $2 AND p.deleted_at IS NULL`,
      [part?.codes[0], target.id],
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ name: 'Cube 2' });
    expect(pieces[0]?.id).not.toBe(merged.id);
  });

  it('points at the imported place when the trash comes along, and splits back to it', async () => {
    const { source, absorbed } = await mergedShelf();
    const { target, merged } = await imported(source, true, 'Workshop, with trash');
    const part = merged.cell.parts?.[0];
    expect(part?.placeId).not.toBe(absorbed);
    const [row] = await own<{ deleted: boolean }>(
      db,
      'SELECT deleted_at IS NOT NULL AS deleted FROM public.places WHERE id = $1 AND location_id = $2',
      [part?.placeId, target.id],
    );
    expect(row?.deleted).toBe(true);

    ok(await split(merged.parent_id, merged.id));
    const [back] = await own<{ deleted: boolean }>(
      db,
      'SELECT deleted_at IS NOT NULL AS deleted FROM public.places WHERE id = $1',
      [part?.placeId],
    );
    expect(back?.deleted).toBe(false);
  });
});

describe('modules (#506)', () => {
  const countsOn = async (locationId: string) =>
    (await own<{ on: boolean }>(db, `SELECT kept.module_on($1, 'counts') AS on`, [locationId]))[0]
      ?.on;
  const setCounts = (locationId: string, enabled: boolean) =>
    own(
      db,
      `INSERT INTO public.location_modules (location_id, module, enabled, enabled_at)
       VALUES ($1, 'counts', $2, CASE WHEN $2 THEN now() END)
       ON CONFLICT (location_id, module) DO UPDATE SET enabled = excluded.enabled`,
      [locationId, enabled],
    );
  const importInto = async (forged: Awaited<ReturnType<typeof forgeKeptExport>>, name: string) => {
    const target = await newTarget(name);
    return { target, run: () => runInto(forged, target) };
  };
  async function runInto(forged: Awaited<ReturnType<typeof forgeKeptExport>>, target: Loc) {
    const runId = await stageKeptRun(db, files, forged, {
      userId: alfred.userId,
      locationId: target.id,
    });
    await runKeptImport(deps(), scopeOf(alfred), runId);
    expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
  }

  it('carries Counts off, and Counts on, to the location it is imported into', async () => {
    await setCounts(home.id, false);
    try {
      const off = await forgeKeptExport(db, { userId: ibrahim.userId, locationId: home.id, files });
      try {
        const { target, run } = await importInto(off, 'Home, counts off');
        expect(await countsOn(target.id)).toBe(true);
        await run();
        expect(await countsOn(target.id)).toBe(false);
      } finally {
        await off.cleanup();
      }
    } finally {
      await setCounts(home.id, true);
    }
    const on = await forgeKeptExport(db, { userId: ibrahim.userId, locationId: home.id, files });
    try {
      const { target, run } = await importInto(on, 'Home, counts on');
      await setCounts(target.id, false);
      await run();
      expect(await countsOn(target.id)).toBe(true);
    } finally {
      await on.cleanup();
    }
  });

  it('leaves Counts as the target has it when the export was made before Counts was a module', async () => {
    // As Kept before #506 wrote it: the modules on, with no `counts` and no `modulesKnown`.
    const older = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (m, entries) => {
        m.location.modules = m.location.modules.filter((x) => x !== 'counts');
        const name = EXPORT_PATHS.data('location');
        const lines = (entries.get(name)?.toString('utf8') ?? '').split('\n').filter(Boolean);
        const out = lines.map((l) => {
          const row = JSON.parse(l) as { modules?: string[]; modulesKnown?: string[] };
          row.modules = (row.modules ?? []).filter((x) => x !== 'counts');
          delete row.modulesKnown;
          return `${JSON.stringify(row)}\n`;
        });
        entries.set(name, Buffer.from(out.join('')));
      },
    });
    try {
      const kept = await importInto(older, 'Home, before counts');
      await kept.run();
      expect(await countsOn(kept.target.id)).toBe(true);

      const off = await importInto(older, 'Home, before counts, off');
      await setCounts(off.target.id, false);
      await off.run();
      expect(await countsOn(off.target.id)).toBe(false);
      // The modules it did know about still come across: Money is on in the export.
      expect(
        (
          await own<{ on: boolean }>(db, `SELECT kept.module_on($1, 'money') AS on`, [
            kept.target.id,
          ])
        )[0]?.on,
      ).toBe(true);
    } finally {
      await older.cleanup();
    }
  });
});

// #393: a location's icon travels with its export, and importing it brings the icon back.
describe('the location icon (#393)', () => {
  const iconOf = async (locationId: string) =>
    (
      await own<{ icon: string | null }>(db, 'SELECT icon FROM public.locations WHERE id = $1', [
        locationId,
      ])
    )[0]?.icon;
  async function importInto(forged: Awaited<ReturnType<typeof forgeKeptExport>>, name: string) {
    const target = await newTarget(name);
    const runId = await stageKeptRun(db, files, forged, {
      userId: alfred.userId,
      locationId: target.id,
    });
    await runKeptImport(deps(), scopeOf(alfred), runId);
    expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
    return target;
  }

  it('carries the icon to the location it is imported into', async () => {
    await own(db, `UPDATE public.locations SET icon = 'lucide:warehouse' WHERE id = $1`, [home.id]);
    try {
      let written = '';
      const forged = await forgeKeptExport(db, {
        userId: ibrahim.userId,
        locationId: home.id,
        files,
        mutate: (_m, entries) => {
          written = entries.get(EXPORT_PATHS.data('location'))?.toString('utf8') ?? '';
        },
      });
      try {
        expect(JSON.parse(written.trim())).toMatchObject({ icon: 'lucide:warehouse' });
        const target = await importInto(forged, 'Home, with its icon');
        expect(await iconOf(target.id)).toBe('lucide:warehouse');
      } finally {
        await forged.cleanup();
      }
    } finally {
      await own(db, 'UPDATE public.locations SET icon = NULL WHERE id = $1', [home.id]);
    }
  });

  it('leaves out an icon that is not one, and imports the rest', async () => {
    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: home.id,
      files,
      mutate: (_m, entries) => {
        const name = EXPORT_PATHS.data('location');
        const lines = (entries.get(name)?.toString('utf8') ?? '').split('\n').filter(Boolean);
        const out = lines.map(
          (l) => `${JSON.stringify({ ...JSON.parse(l), icon: 'emoji:house' })}\n`,
        );
        entries.set(name, Buffer.from(out.join('')));
      },
    });
    try {
      const target = await importInto(forged, 'Home, odd icon');
      expect(await iconOf(target.id)).toBeNull();
    } finally {
      await forged.cleanup();
    }
  });
});

// #730: a draft waits in the Inbox, and its Inbox item doesn't travel (this server's open
// decisions); the importer opens it again, so the draft can still be accepted.
describe('drafts waiting in the Inbox (#730)', () => {
  it('arrive with a draft Inbox item each (its draft purchase named), and a draft receipt with a receipt item', async () => {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Drafts at home');
    // A connection's draft (#691): its purchase a draft too.
    const lamp = await draft(t, db, ibrahim, source, {
      name: 'Lamp',
      body: { purchase: { purchasedOn: '2026-11-02', currency: 'EGP', price: '900' } },
      payload: { source: { kind: 'connection', tokenId: newId() } },
    });
    const [line] = await own<{ purchase_id: string }>(
      db,
      `SELECT pl.purchase_id FROM public.things t
         JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id WHERE t.id = $1`,
      [lamp.thingId],
    );
    await own(db, `UPDATE public.purchases SET review_state = 'draft' WHERE id = $1`, [
      line?.purchase_id,
    ]);
    // A capture's draft, with no purchase; a thing already accepted; a draft receipt.
    const kettle = await draft(t, db, ibrahim, source, { name: 'Kettle' });
    const mixer = await createThing(t, ibrahim, source, { name: 'Mixer' });
    const receipt = await draftPurchase(db, source, [{ description: 'Batteries' }]);

    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
    });
    try {
      const target = await newTarget('Drafts, moved');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      const map = new Map(
        (
          await own<{ source_id: string; entity_id: string }>(
            db,
            `SELECT source_id, entity_id FROM public.import_source_ids
              WHERE run_id = $1 AND entity_type IN ('thing', 'purchase')`,
            [runId],
          )
        ).map((r) => [r.source_id, r.entity_id]),
      );
      const items = await own<{
        id: string;
        kind: string;
        thing_id: string | null;
        purchase_id: string | null;
        created_by: string;
        resolved_at: Date | null;
      }>(
        db,
        `SELECT id, kind, thing_id, purchase_id, created_by, resolved_at FROM public.inbox_items
          WHERE location_id = $1 ORDER BY kind, thing_id`,
        [target.id],
      );
      const newLamp = map.get(lamp.thingId);
      const newKettle = map.get(kettle.thingId);
      expect(newLamp && newKettle && map.get(mixer.id)).toBeTruthy();
      expect(
        items.map((i) => ({ kind: i.kind, thing: i.thing_id, purchase: i.purchase_id })),
      ).toEqual(
        expect.arrayContaining([
          { kind: 'draft', thing: newLamp, purchase: map.get(line?.purchase_id as string) },
          { kind: 'draft', thing: newKettle, purchase: null },
          { kind: 'receipt', thing: null, purchase: map.get(receipt) },
        ]),
      );
      expect(items).toHaveLength(3);
      expect(items.every((i) => i.created_by === alfred.userId && i.resolved_at === null)).toBe(
        true,
      );

      // A resumed run opens nothing twice.
      await files.blobs.put(importArchiveKey(runId), forged.file, {
        contentType: 'application/zip',
        bytes: forged.bytes,
      });
      await running(runId, 2);
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect((await runOf(runId))?.status).toBe('done');
      expect(
        await count('SELECT count(*) AS n FROM public.inbox_items WHERE location_id = $1', [
          target.id,
        ]),
      ).toBe(3);

      // Accepted, the draft joins the inventory and its purchase is confirmed.
      const lampItem = items.find((i) => i.thing_id === newLamp);
      const res = await act(t, alfred, lampItem?.id as string, 'accept', {});
      expect(res.statusCode, res.body).toBe(200);
      const [after] = await own<{ thing: string; purchase: string }>(
        db,
        `SELECT t.review_state AS thing, p.review_state AS purchase FROM public.things t
           JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id
           JOIN public.purchases p ON p.id = pl.purchase_id WHERE t.id = $1`,
        [newLamp],
      );
      expect(after).toEqual({ thing: 'confirmed', purchase: 'confirmed' });
    } finally {
      await forged.cleanup();
    }
  });

  it('a discarded draft exported with the trash keeps its item, hidden until it is restored, and its purchase opens no receipt', async () => {
    const source = await createLocation(t, db, ibrahim, 'complete', 'Discarded at home');
    const lamp = await draft(t, db, ibrahim, source, {
      name: 'Desk lamp',
      body: { purchase: { purchasedOn: '2026-11-03', currency: 'EGP', price: '450' } },
      payload: { source: { kind: 'connection', tokenId: newId() } },
    });
    const [line] = await own<{ purchase_id: string }>(
      db,
      `SELECT pl.purchase_id FROM public.things t
         JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id WHERE t.id = $1`,
      [lamp.thingId],
    );
    await own(db, `UPDATE public.purchases SET review_state = 'draft' WHERE id = $1`, [
      line?.purchase_id,
    ]);
    // Discarded: the draft goes to the trash, its item stays open behind it.
    const discarded = await act(t, ibrahim, lamp.itemId, 'discard', {});
    expect(discarded.statusCode, discarded.body).toBe(200);

    const forged = await forgeKeptExport(db, {
      userId: ibrahim.userId,
      locationId: source.id,
      files,
      trashed: true,
    });
    try {
      const target = await newTarget('Discarded, moved');
      const runId = await stageKeptRun(db, files, forged, {
        userId: alfred.userId,
        locationId: target.id,
      });
      await runKeptImport(deps(), scopeOf(alfred), runId);
      expect(await runOf(runId)).toMatchObject({ status: 'done', error: null });
      const [moved] = await own<{ entity_id: string }>(
        db,
        `SELECT entity_id FROM public.import_source_ids
          WHERE run_id = $1 AND entity_type = 'thing' AND source_id = $2`,
        [runId, lamp.thingId],
      );
      const newLamp = moved?.entity_id as string;
      const [row] = await own<{ review_state: string; trashed: boolean }>(
        db,
        `SELECT review_state, deleted_at IS NOT NULL AS trashed FROM public.things WHERE id = $1`,
        [newLamp],
      );
      expect(row).toEqual({ review_state: 'draft', trashed: true });
      const items = await own<{ kind: string; thing_id: string | null }>(
        db,
        'SELECT kind, thing_id FROM public.inbox_items WHERE location_id = $1',
        [target.id],
      );
      // One draft item, none for its purchase.
      expect(items).toEqual([{ kind: 'draft', thing_id: newLamp }]);
      const listed = async () =>
        ((await inbox(t, alfred, `locationId=${target.id}`)).json() as InboxPageJson).items.map(
          (i) => i.thing?.id,
        );
      expect(await listed()).not.toContain(newLamp);
      // Restored, its card is back.
      const restored = await call(t, `/api/v1/things/${newLamp}/restore`, { as: alfred, body: {} });
      expect(restored.statusCode, restored.body).toBe(200);
      expect(await listed()).toContain(newLamp);
    } finally {
      await forged.cleanup();
    }
  });
});
