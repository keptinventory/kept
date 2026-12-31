import { hasUnspaced, normalize, stripPrefixes, tsQuery } from '@kept/shared';
import vectors from '@kept/shared/normalize.vectors.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { testDb } from '../../test/db.js';

// kept.normalize() / kept.strip_prefixes() against the shared vectors. The
// JavaScript twin (packages/shared) is tested against the same file; a disagreement is fixed in
// the twin, never in the vector.

const db = await testDb();

type Vector = { in: string; normalized: string; stripped: string; note?: string };
const VECTORS = vectors as Vector[];

/** Every vector through SQL at once, as kept_app (the functions are invoker and need no scope). */
async function sqlForms(inputs: string[]) {
  const { rows } = await db.pools.app.query<{ n: string; s: string }>(
    `SELECT kept.normalize(x) AS n, kept.strip_prefixes(kept.normalize(x)) AS s
       FROM unnest($1::text[]) WITH ORDINALITY AS v(x, i) ORDER BY i`,
    [inputs],
  );
  return rows;
}

describe('kept.normalize() and kept.strip_prefixes() (the SQL twin)', () => {
  it('has the vectors to check', () => {
    expect(VECTORS.length).toBeGreaterThanOrEqual(60);
  });

  it('matches every vector, as kept_app', async () => {
    const rows = await sqlForms(VECTORS.map((v) => v.in));
    const mismatches = VECTORS.flatMap((v, i) => {
      const row = rows[i];
      return row?.n === v.normalized && row?.s === v.stripped
        ? []
        : [{ in: v.in, want: [v.normalized, v.stripped], got: [row?.n, row?.s] }];
    });
    expect(mismatches).toEqual([]);
  });

  it('agrees with the JavaScript twin on text beyond the vectors', async () => {
    const extra = [
      'أحمد إبراهيم آلة ٱلكتاب',
      'رئيس مؤسسة',
      'تلفزيون ٤٥ بوصة',
      '  Ü\tber   Ça  ',
      'ﷲ',
      'كِتَابٌ وَالْقَلَمُ',
      'Crème brûlée ٢٠٢٦',
    ];
    const rows = await sqlForms(extra);
    expect(rows.map((r) => [r.n, r.s])).toEqual(
      extra.map((x) => [normalize(x), stripPrefixes(normalize(x))]),
    );
  });

  it('builds search text from both forms, and empty text from NULL', async () => {
    const { rows } = await db.pools.app.query(
      `SELECT kept.search_text('الكابل') AS a, kept.search_text(NULL) AS b`,
    );
    expect(rows[0]).toEqual({ a: 'الكابل كابل', b: '' });
  });

  it('is IMMUTABLE, so expression indexes may use it', async () => {
    const { rows } = await db.pools.app.query(
      `SELECT proname, provolatile FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'kept' AND proname IN ('normalize', 'strip_prefixes', 'search_text')
        ORDER BY 1`,
    );
    expect(rows).toEqual([
      { proname: 'normalize', provolatile: 'i' },
      { proname: 'search_text', provolatile: 'i' },
      { proname: 'strip_prefixes', provolatile: 'i' },
    ]);
  });

  it('splits scripts written without spaces into letters, in front of the words (#861)', async () => {
    const { rows } = await db.pools.app.query(
      `SELECT kept.search_text('充电宝5000') AS zh, kept.split_unspaced('cable كابل') AS other,
              to_tsvector('simple', kept.search_text('充电宝-5000')) @@ '5000:*'::tsquery AS number`,
    );
    expect(rows[0].zh.trim().split(/ +/)).toEqual([
      '充',
      '电',
      '宝',
      '5000',
      '充电宝5000',
      '充电宝5000',
    ]);
    expect(rows[0].other).toBeNull();
    expect(rows[0].number).toBe(true);
  });

  it('knows the same letters and marks as the JavaScript twin, one by one', async () => {
    const chars: string[] = [];
    for (const [from, to] of [
      [0x0e00, 0x0eff], // Thai, Lao
      [0x1000, 0x109f], // Burmese
      [0x1780, 0x17ff], // Khmer
      [0x2e80, 0x2fdf], // radicals, which NFKC folds into Han
      [0x3000, 0x33ff], // signs, kana, enclosed and squared forms
      [0x3400, 0x4dbf],
      [0x4e00, 0x9fff], // Han
      [0xa9e0, 0xa9ff],
      [0xaa60, 0xaa7f], // Burmese, extended
      [0xf900, 0xfaff],
      [0xff00, 0xffef], // compatibility Han, half- and full-width forms
      [0x1b000, 0x1b16f],
      [0x20000, 0x200ff],
      [0x2f800, 0x2fa1f],
      [0x3ff00, 0x3ffff],
    ] as const)
      for (let c = from; c <= to; c++) chars.push(String.fromCodePoint(c));
    const { rows } = await db.pools.app.query<{ letter: boolean; mark: boolean; found: boolean }>(
      `SELECT kept.split_unspaced(kept.normalize(x)) IS NOT NULL AS letter,
              btrim(kept.split_unspaced(kept.normalize('ก' || x))) = kept.normalize('ก' || x) AS mark,
              q IS NULL OR to_tsvector('simple', kept.search_text('ก' || x || 'ก'))
                             @@ to_tsquery('simple', q) AS found
         FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS v(x, q, i) ORDER BY i`,
      [chars, chars.map((c) => tsQuery(c))],
    );
    const say = (r: { letter: boolean; mark: boolean; found: boolean } | undefined) =>
      `${r?.letter ? 'a letter' : 'no letter'}, ${r?.mark ? 'a mark' : 'no mark'}${r?.found ? '' : ', NOT FOUND'}`;
    const differ = chars.flatMap((c, i) => {
      const mark = tsQuery(`ก${c}`) === `(${normalize(`ก${c}`)}:*)`;
      const letter = hasUnspaced(c);
      const js = say({ letter, mark, found: true });
      // Found: every letter but two small kana (Unicode 15) that Postgres' parser doesn't know.
      const row = rows[i];
      const known = letter && c !== '\u{1b132}' && c !== '\u{1b155}';
      const sql = say(row && { ...row, found: row.found || !known });
      return js === sql ? [] : [`U+${c.codePointAt(0)?.toString(16)} ${c}: ${js}; SQL: ${sql}`];
    });
    expect(differ).toEqual([]);
  });

  it('the longest run a query matches as a word too is one Postgres still takes', async () => {
    // Three bytes a letter, and four for one that JavaScript counts as two.
    for (const run of ['电'.repeat(680), '\u{20000}'.repeat(340), '电'.repeat(5000)]) {
      const { rows } = await db.pools.app.query<{ found: boolean }>(
        `SELECT to_tsvector('simple', kept.search_text($1)) @@ to_tsquery('simple', $2) AS found`,
        [`${run} 1`, tsQuery(run)],
      );
      expect(rows).toEqual([{ found: run.length === 680 }]);
    }
  });
});
