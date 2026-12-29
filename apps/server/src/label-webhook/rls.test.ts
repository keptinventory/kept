import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from '../../test/db.js';
import {
  addMember,
  asOwner,
  ownerTx,
  pgError,
  seedTenant,
  seedUser,
  type Tenant,
} from '../../test/tenancy.js';
import { type Scope, withScope, withSystem } from '../db/scope.js';

// Print label to a webhook (kept#624): the table's row-level security and its two doors, straight
// on the database as kept_app and kept_system. The routes come later and rely on this.

const db = await testDb();

let home: Tenant; // its owner is "ivy"
let other: Tenant; // another location, another owner
let admin: string;
let member: string;
let viewer: string;
let webhookId: string;

beforeEach(async () => {
  await db.reset();
  home = await seedTenant(db, 'ivy');
  other = await seedTenant(db, 'otto');
  admin = await seedUser(db, 'ada');
  member = await seedUser(db, 'max');
  viewer = await seedUser(db, 'vic');
  await addMember(db, home.locationId, admin, 'admin');
  await addMember(db, home.locationId, member, 'member');
  await addMember(db, home.locationId, viewer, 'viewer');
  // The owner of Home has set a webhook up, with a sealed config.
  webhookId = await asOwner(
    db,
    async (c) =>
      (
        await c.query<{ id: string }>(
          `INSERT INTO public.label_webhooks (location_id, url, header_name, config_ciphertext,
                                              key_version, created_by)
           VALUES ($1, 'https://print.example.test/hook', 'X-Print-Key',
                   '{"v": 1, "c": "sealed"}', 1, $2) RETURNING id`,
          [home.locationId, home.userId],
        )
      ).rows[0]?.id as string,
  );
});

const as = (userId: string, tokenId?: string): Scope => ({ userId, mfa: true, tokenId });

/** One query as `scope` on kept_app. */
const q = <T extends pg.QueryResultRow = Record<string, unknown>>(
  scope: Scope,
  text: string,
  values: unknown[] = [],
) => withScope(db.pools.app, scope, async (_tx, c) => (await c.query<T>(text, values)).rows);

/** One statement as `scope` on kept_app; its affected row count. */
const n = (scope: Scope, text: string, values: unknown[] = []) =>
  withScope(db.pools.app, scope, async (_tx, c) => (await c.query(text, values)).rowCount ?? 0);

const insertFor = (scope: Scope, locationId: string, userId: string) =>
  q(
    scope,
    `INSERT INTO public.label_webhooks (location_id, url, config_ciphertext, key_version, created_by)
     VALUES ($1, 'https://other.example.test/', '{"v": 1, "c": "x"}', 1, $2) RETURNING id`,
    [locationId, userId],
  );

/** A personal read-write token of `userId` limited to `locationId`. */
async function writeToken(userId: string, locationId: string): Promise<string> {
  return ownerTx(db, async (c) => {
    const id = (
      await c.query<{ id: string }>(
        `INSERT INTO public.api_tokens (user_id, kind, name, lookup, hash, scope, created_with_mfa)
         VALUES ($1, 'personal', 'hook token', $2, $3, 'write', true) RETURNING id`,
        [userId, randomBytes(6).toString('hex').slice(0, 8), 'ab'.repeat(32)],
      )
    ).rows[0]?.id as string;
    await c.query('INSERT INTO public.token_locations (token_id, location_id) VALUES ($1, $2)', [
      id,
      locationId,
    ]);
    return id;
  });
}

describe('label_webhooks rows', () => {
  it('admin_reads_url_not_ciphertext', async () => {
    const rows = await q<{ url: string; header_name: string }>(
      as(admin),
      'SELECT url, header_name FROM public.label_webhooks',
    );
    expect(rows).toEqual([{ url: 'https://print.example.test/hook', header_name: 'X-Print-Key' }]);
    const denied = await pgError(
      q(as(admin), 'SELECT config_ciphertext FROM public.label_webhooks'),
    );
    expect(denied.code).toBe('42501');
    const star = await pgError(q(as(admin), 'SELECT * FROM public.label_webhooks'));
    expect(star.code).toBe('42501');
  });

  it('member_cannot_read_row', async () => {
    for (const who of [member, viewer, other.userId]) {
      expect(await q(as(who), 'SELECT id FROM public.label_webhooks'), who).toEqual([]);
    }
  });

  it('viewer_and_member_cannot_write', async () => {
    for (const who of [member, viewer]) {
      const insert = await pgError(insertFor(as(who), home.locationId, who));
      expect(insert.code, `insert ${who}`).toBe('42501');
      expect(
        await n(as(who), `UPDATE public.label_webhooks SET url = 'https://evil.example.test/'`),
        `update ${who}`,
      ).toBe(0);
      expect(await n(as(who), 'DELETE FROM public.label_webhooks'), `delete ${who}`).toBe(0);
    }
    const [row] = await q<{ url: string }>(
      as(home.userId),
      'SELECT url FROM public.label_webhooks',
    );
    expect(row?.url).toBe('https://print.example.test/hook');
  });

  it('admin_with_token_cannot_write', async () => {
    const token = await writeToken(admin, home.locationId);
    const scope = as(admin, token);
    // A token reads nothing of the row either (app_select).
    expect(await q(scope, 'SELECT id FROM public.label_webhooks')).toEqual([]);
    // No WHERE, so the update reaches the row and is refused by its WITH CHECK (the token).
    const update = await pgError(n(scope, 'UPDATE public.label_webhooks SET key_version = 2'));
    expect(update.code).toBe('42501');
    expect(await n(scope, 'DELETE FROM public.label_webhooks')).toBe(0);
    const [still] = await q<{ url: string }>(as(admin), 'SELECT url FROM public.label_webhooks');
    expect(still?.url).toBe('https://print.example.test/hook');
    await ownerTx(db, (c) => c.query('DELETE FROM public.label_webhooks'));
    const insert = await pgError(insertFor(scope, home.locationId, admin));
    expect(insert.code).toBe('42501');
  });

  it('admin_with_token_cannot_read_row', async () => {
    const token = await writeToken(admin, home.locationId);
    expect(await q(as(admin, token), 'SELECT url, header_name FROM public.label_webhooks')).toEqual(
      [],
    );
    expect(await q(as(admin), 'SELECT id FROM public.label_webhooks')).toHaveLength(1);
  });

  it('admin_without_token_writes', async () => {
    expect(
      await n(
        as(admin),
        `UPDATE public.label_webhooks SET url = 'https://moved.example.test/', header_name = NULL,
           config_ciphertext = '{"v": 1, "c": "resealed"}'`,
      ),
    ).toBe(1);
    const [row] = await q<{ url: string; header_name: string | null }>(
      as(admin),
      'SELECT url, header_name FROM public.label_webhooks',
    );
    expect(row).toEqual({ url: 'https://moved.example.test/', header_name: null });
    expect(await n(as(admin), 'DELETE FROM public.label_webhooks')).toBe(1);
    expect(await insertFor(as(admin), home.locationId, admin)).toHaveLength(1);
  });

  it('one_row_per_location', async () => {
    const dup = await pgError(insertFor(as(home.userId), home.locationId, home.userId));
    expect(dup.code).toBe('23505');
    expect(dup.constraint).toBe('label_webhooks_location_uq');
    // The location belongs to nobody else's admin: a stranger cannot add one to Home.
    const stranger = await pgError(insertFor(as(other.userId), home.locationId, other.userId));
    expect(stranger.code).toBe('42501');
  });

  it('target_changes_only_with_the_sealed_config', async () => {
    const change = (set: string, values: unknown[] = []) =>
      n(as(admin), `UPDATE public.label_webhooks SET ${set}`, values);
    // The target alone: refused, for the url and for the header name, as admin and as owner.
    for (const who of [admin, home.userId]) {
      const url = await pgError(
        n(as(who), `UPDATE public.label_webhooks SET url = 'https://evil.example.test/'`),
      );
      expect(url.constraint, who).toBe('label_webhooks_target_bound_chk');
      expect(url.code).toBe('23514');
      const header = await pgError(
        n(as(who), `UPDATE public.label_webhooks SET header_name = 'X-Other'`),
      );
      expect(header.constraint, who).toBe('label_webhooks_target_bound_chk');
    }
    // The same owner-level door: kept_owner is held to it too.
    const owner = await pgError(
      asOwner(db, (c) =>
        c.query(`UPDATE public.label_webhooks SET url = 'https://evil.example.test/'`),
      ),
    );
    expect(owner.constraint).toBe('label_webhooks_target_bound_chk');
    // The target together with a new sealed config: fine.
    expect(
      await change(
        `url = 'https://new.example.test/', header_name = 'X-New',
         config_ciphertext = '{"v": 1, "c": "resealed"}'::jsonb`,
      ),
    ).toBe(1);
    // Things that are not the target change freely.
    expect(await change('key_version = 2')).toBe(1);
    const [row] = await q<{ url: string; header_name: string }>(
      as(admin),
      'SELECT url, header_name FROM public.label_webhooks',
    );
    expect(row).toEqual({ url: 'https://new.example.test/', header_name: 'X-New' });
  });

  it('url_must_be_http_or_https', async () => {
    await ownerTx(db, (c) => c.query('DELETE FROM public.label_webhooks'));
    for (const url of [
      'ftp://x.example.test/',
      'javascript:alert(1)',
      'example.test/hook',
      ' https://x',
    ]) {
      const err = await pgError(
        asOwner(db, (c) =>
          c.query(
            `INSERT INTO public.label_webhooks (location_id, url, config_ciphertext, key_version,
                                                created_by)
             VALUES ($1, $2, '{}', 1, $3)`,
            [home.locationId, url, home.userId],
          ),
        ),
      );
      expect(err.constraint, url).toBe('label_webhooks_url_scheme_chk');
    }
    for (const url of ['http://x.example.test/', 'https://x.example.test/a?b=1']) {
      await ownerTx(db, (c) =>
        c.query(
          `INSERT INTO public.label_webhooks (location_id, url, config_ciphertext, key_version,
                                              created_by)
           VALUES ($1, $2, '{}', 1, $3)`,
          [home.locationId, url, home.userId],
        ),
      );
      await ownerTx(db, (c) => c.query('DELETE FROM public.label_webhooks'));
    }
  });

  it('checks_the_lengths', async () => {
    await ownerTx(db, (c) => c.query('DELETE FROM public.label_webhooks'));
    const bad = (url: string, header: string | null, kv = 1) =>
      pgError(
        asOwner(db, (c) =>
          c.query(
            `INSERT INTO public.label_webhooks (location_id, url, header_name, config_ciphertext,
                                                key_version, created_by)
             VALUES ($1, $2, $3, '{}', $4, $5)`,
            [home.locationId, url, header, kv, home.userId],
          ),
        ),
      );
    expect((await bad('', null)).constraint).toBe('label_webhooks_url_chk');
    expect((await bad('h'.repeat(501), null)).constraint).toBe('label_webhooks_url_chk');
    expect((await bad('https://x.example.test/', '')).constraint).toBe(
      'label_webhooks_header_name_chk',
    );
    expect((await bad('https://x.example.test/', 'h'.repeat(101))).constraint).toBe(
      'label_webhooks_header_name_chk',
    );
    expect((await bad('https://x.example.test/', null, 0)).constraint).toBe(
      'label_webhooks_key_version_chk',
    );
  });
});

describe('the doors', () => {
  it('config_function_system_only', async () => {
    const denied = await pgError(
      q(as(admin), 'SELECT * FROM kept.label_webhook_config($1)', [home.locationId]),
    );
    expect(denied.code).toBe('42501');
    expect(denied.message).toMatch(/permission denied/);
    const rows = await withSystem(
      db.pools.system,
      async (_tx, c) =>
        (
          await c.query<{
            id: string;
            url: string;
            header_name: string;
            config_ciphertext: unknown;
          }>('SELECT * FROM kept.label_webhook_config($1)', [home.locationId])
        ).rows,
    );
    expect(rows).toEqual([
      {
        id: webhookId,
        url: 'https://print.example.test/hook',
        header_name: 'X-Print-Key',
        config_ciphertext: { v: 1, c: 'sealed' },
      },
    ]);
    // kept_system has no table access of its own.
    const direct = await pgError(
      withSystem(db.pools.system, (_tx, c) => c.query('SELECT id FROM public.label_webhooks')),
    );
    expect(direct.code).toBe('42501');
  });

  it('configured_true_for_member_false_elsewhere', async () => {
    const configured = async (who: string, loc: string, token?: string) =>
      (
        await q<{ c: boolean }>(as(who, token), 'SELECT kept.label_webhook_configured($1) AS c', [
          loc,
        ])
      )[0]?.c;
    // Everyone with sight of Home learns it, whatever their role.
    for (const who of [home.userId, admin, member, viewer]) {
      expect(await configured(who, home.locationId), who).toBe(true);
    }
    // A member of another location (and no member of Home) learns nothing: false, not an error.
    expect(await configured(other.userId, home.locationId)).toBe(false);
    // A location without a row.
    expect(await configured(other.userId, other.locationId)).toBe(false);
    // A location that does not exist.
    expect(await configured(home.userId, '00000000-0000-7000-8000-000000000000')).toBe(false);
    // A token confined to another location, and a write token of Home itself.
    const otherToken = await writeToken(other.userId, other.locationId);
    expect(await configured(other.userId, home.locationId, otherToken)).toBe(false);
    const homeToken = await writeToken(admin, home.locationId);
    expect(await configured(admin, home.locationId, homeToken)).toBe(true);
    // No scope at all.
    const bare = await db.pools.app.query<{ c: boolean }>(
      'SELECT kept.label_webhook_configured($1) AS c',
      [home.locationId],
    );
    expect(bare.rows[0]?.c).toBe(false);
  });

  it('configured_is_not_callable_by_the_system_role', async () => {
    const denied = await pgError(
      withSystem(db.pools.system, (_tx, c) =>
        c.query('SELECT kept.label_webhook_configured($1)', [home.locationId]),
      ),
    );
    expect(denied.code).toBe('42501');
  });
});
