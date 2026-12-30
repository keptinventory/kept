import { readFileSync } from 'node:fs';
import path from 'node:path';
import { newId, tsQuery } from '@kept/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { testDb } from '../../test/db.js';
import { asOwner, seedTenant, type Tenant } from '../../test/tenancy.js';
import { migrationsFolder } from './migrate.js';

// 0197 (#861) on a database that already has things, a document's text and conversations, written
// with the search text of the releases before it: afterwards each is found by a word in the middle
// of a Chinese name, and nothing else about any row changed, so no phone syncs again, no list
// changes its order and nothing is in the activity. In a transaction rolled back, so the shared
// test database is left as it was.

const db = await testDb();

const statements = readFileSync(
  path.join(migrationsFolder, '0197_search_inside_unspaced.sql'),
  'utf8',
).split('--> statement-breakpoint');

let tenant: Tenant;

beforeAll(async () => {
  await db.reset();
  tenant = await seedTenant(db, 'migrate');
});

describe('0197 on existing rows', () => {
  it('finds a word in the middle of their text, and changes nothing else', async () => {
    await asOwner(db, async (c) => {
      await c.query('BEGIN');
      try {
        // kept.search_text() as 0012 made it.
        await c.query('DROP FUNCTION kept.split_unspaced(text)');
        await c.query(`CREATE OR REPLACE FUNCTION kept.search_text(t text) RETURNS text
          LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
            SELECT coalesce(kept.normalize(t) || ' ' || kept.strip_prefixes(kept.normalize(t)), '')
          $$`);
        const { locationId: loc, unplacedId, userId } = tenant;
        const file = newId();
        await c.query(
          `INSERT INTO public.things (location_id, place_id, name, notes, deleted_at)
           VALUES ($1, $2, '小米磁吸充电宝5000', NULL, NULL),
                  ($1, $2, '旧充电宝', NULL, now()),
                  ($1, $2, 'Lamp', '充电宝旁边', NULL),
                  ($1, $2, 'Shelf', $3, NULL),
                  ($1, $2, 'الكابل HDMI', NULL, NULL)`,
          // A run of 2 KB or more, which Postgres leaves out of the document as one word.
          [loc, unplacedId, `${'产品安装与使用方法说明'.repeat(80)}充电宝`],
        );
        await c.query(
          `INSERT INTO public.files (id, location_id, storage_key, sha256, bytes, mime, class,
                                     derivative_state, created_by)
           VALUES ($1, $2, $3, $4, 10, 'application/pdf', 'document', 'ready', $5)`,
          [file, loc, `f/${loc}/${file}`, 'a'.repeat(64), userId],
        );
        await c.query(
          `INSERT INTO public.file_text (file_id, location_id, source, text)
           VALUES ($1, $2, 'pdf', '小米充电宝说明书')`,
          [file, loc],
        );
        await c.query(
          `INSERT INTO public.assistant_threads (user_id, title, locale)
           VALUES ($1, '我的充电宝在哪里', 'zh'), ($1, 'Where is the lamp', 'en')`,
          [userId],
        );
        // Last used some days ago: now() doesn't move in a transaction, so a change would hide.
        await c.query('ALTER TABLE public.assistant_threads DISABLE TRIGGER touch_row');
        await c.query(`UPDATE public.assistant_threads SET updated_at = now() - interval '3 days'`);
        await c.query('ALTER TABLE public.assistant_threads ENABLE TRIGGER touch_row');

        const TABLES = [
          ['things', 'search_tsv', 'name'],
          ['file_text', 'tsv', 'text'],
          ['assistant_threads', 'search_tsv', 'title'],
        ] as const;
        const rest = async () => {
          const out: unknown[] = [];
          for (const [table, tsv, key] of TABLES)
            out.push(
              (
                await c.query(
                  `SELECT to_jsonb(r) - $1::text AS row FROM public.${table} r ORDER BY ${key}`,
                  [tsv],
                )
              ).rows,
            );
          out.push((await c.query('SELECT last_value FROM kept.change_seq')).rows);
          out.push((await c.query('SELECT count(*) FROM public.audit_events')).rows);
          return out;
        };
        const found = async (tsq: string) => {
          const out: string[][] = [];
          for (const [table, tsv, key] of TABLES) {
            const { rows } = await c.query<{ k: string }>(
              `SELECT ${key} AS k FROM public.${table}
                WHERE ${tsv} @@ to_tsquery('simple', $1) ORDER BY 1`,
              [tsq],
            );
            out.push(rows.map((r) => r.k).sort());
          }
          return out;
        };
        const inside = tsQuery('充电宝') as string;
        const others = `SELECT search_tsv::text AS doc FROM public.things WHERE name LIKE '%HDMI'`;
        const before = await rest();
        const otherDoc = (await c.query(others)).rows;
        // By its beginning only, as in the release before: the lamp's note starts with it.
        expect(await found(inside)).toEqual([['Lamp'], [], []]);

        for (const sql of statements) await c.query(sql);

        expect(await found(inside)).toEqual([
          ['Lamp', 'Shelf', '小米磁吸充电宝5000', '旧充电宝'],
          ['小米充电宝说明书'],
          ['我的充电宝在哪里'],
        ]);
        expect(await rest()).toEqual(before);
        expect((await c.query(others)).rows).toEqual(otherDoc);
        // The release before asks for the start of a word, during the update or rolled back to.
        expect((await found('小米:*'))[0]).toEqual(['小米磁吸充电宝5000']);
        // The trigger that orders the conversations is on again.
        const { rows } = await c.query(
          `SELECT tgenabled FROM pg_trigger
            WHERE tgrelid = 'public.assistant_threads'::regclass AND tgname = 'touch_row'`,
        );
        expect(rows).toEqual([{ tgenabled: 'O' }]);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });
});
