import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrationsFolder } from './migrate.js';

// The migrations' order, read from the files alone (no database). drizzle's migrator
// (drizzle-orm pg-core dialect `migrate`) applies a journal entry only when its `when` is later
// than the `created_at` of the last migration the database applied, so an entry merged with an
// older `when` than one already shipped is skipped without a word on every database past it.
// Each snapshot's `prevId` names the snapshot before it, so two branches that each added the
// next migration show up here too.

type Entry = { idx: number; when: number; tag: string };
const meta = path.join(migrationsFolder, 'meta');
const entries = (
  JSON.parse(readFileSync(path.join(meta, '_journal.json'), 'utf8')) as { entries: Entry[] }
).entries;

describe('the migrations journal', () => {
  it('numbers its entries 0, 1, 2… in order, each tag with its own file', () => {
    expect(entries.length).toBeGreaterThan(0);
    entries.forEach((e, i) => {
      expect(e.idx, e.tag).toBe(i);
      expect(e.tag.startsWith(`${String(i).padStart(4, '0')}_`), e.tag).toBe(true);
      expect(existsSync(path.join(migrationsFolder, `${e.tag}.sql`)), e.tag).toBe(true);
    });
  });

  it('gives every entry a later `when` than the one before it', () => {
    for (let i = 1; i < entries.length; i++) {
      const [before, entry] = [entries[i - 1] as Entry, entries[i] as Entry];
      expect(
        entry.when,
        `${entry.tag} (${entry.when}) must come after ${before.tag} (${before.when})`,
      ).toBeGreaterThan(before.when);
    }
  });

  it("chains each snapshot's prevId to the snapshot before it", () => {
    const snapshots = entries.map((e) => {
      const file = path.join(meta, `${String(e.idx).padStart(4, '0')}_snapshot.json`);
      return JSON.parse(readFileSync(file, 'utf8')) as { id: string; prevId: string };
    });
    expect(new Set(snapshots.map((s) => s.id)).size).toBe(snapshots.length);
    for (let i = 1; i < snapshots.length; i++) {
      expect(snapshots[i]?.prevId, (entries[i] as Entry).tag).toBe(snapshots[i - 1]?.id);
    }
  });
});
