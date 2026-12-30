import { describe, expect, it } from 'vitest';
import {
  hasUnspaced,
  insideEntries,
  matchSpans,
  normalize,
  queryWords,
  searchMatches,
  searchVariants,
  searchWords,
  splitQuery,
  stripPrefixes,
  tsQuery,
} from './normalize.js';
import vectors from './normalize.vectors.json' with { type: 'json' };

type Vector = { in: string; normalized: string; stripped: string; note?: string };
const VECTORS = vectors as Vector[];

describe('normalize.vectors.json (the shared contract with kept.normalize)', () => {
  it('has at least 60 rows, each with in/normalized/stripped strings', () => {
    expect(VECTORS.length).toBeGreaterThanOrEqual(60);
    for (const v of VECTORS) {
      expect(typeof v.in).toBe('string');
      expect(typeof v.normalized).toBe('string');
      expect(typeof v.stripped).toBe('string');
    }
  });

  it('has no duplicate inputs', () => {
    expect(new Set(VECTORS.map((v) => v.in)).size).toBe(VECTORS.length);
  });

  it.each(VECTORS.map((v) => [v.in, v] as const))('normalize(%j)', (_, v) => {
    expect(normalize(v.in)).toBe(v.normalized);
  });

  it.each(VECTORS.map((v) => [v.in, v] as const))('stripPrefixes(normalize(%j))', (_, v) => {
    expect(stripPrefixes(normalize(v.in))).toBe(v.stripped);
  });

  it('normalize is idempotent over every vector', () => {
    for (const v of VECTORS) expect(normalize(v.normalized)).toBe(v.normalized);
  });
});

describe('searchVariants', () => {
  it('returns the normalised and stripped forms, deduplicated', () => {
    expect(searchVariants('الكابل')).toEqual(['الكابل', 'كابل']);
    expect(searchVariants('ورق')).toEqual(['ورق']);
    expect(searchVariants('Café')).toEqual(['cafe']);
  });
});

describe('tsQuery', () => {
  it('prefix-matches every word, with both variants when stripping changes it', () => {
    expect(tsQuery('الكابل HDMI')).toBe('(الكابل:* | كابل:*) & hdmi:*');
    expect(tsQuery('ثلاجة')).toBe('ثلاجه:*');
  });

  it('keeps tsquery syntax unreachable from input', () => {
    expect(tsQuery("a & b | !c:* <-> 'd' (e)")).toBe('a:* & b:* & c:* & d:* & e:*');
    expect(tsQuery('foo\\bar')).toBe('foo:* & bar:*');
  });

  it('folds before splitting, so Eastern digits and diacritics match', () => {
    expect(tsQuery('غرفة ٣')).toBe('غرفه:* & 3:*');
    expect(tsQuery('Crème')).toBe('creme:*');
  });

  it('returns null when no word is left', () => {
    expect(tsQuery('')).toBeNull();
    expect(tsQuery('  &|!:*() ')).toBeNull();
    expect(tsQuery('ـــ')).toBeNull();
  });
});

describe('scripts written without spaces (#861)', () => {
  const NAME = '小米磁吸充电宝5000 7.5W';

  it('tsQuery: a run is a phrase of its letters, and a new word starts where the script changes', () => {
    expect(tsQuery('充电宝')).toBe('((充 <-> 电 <-> 宝) | 充电宝:*)');
    expect(tsQuery('宝')).toBe('(宝)');
    expect(tsQuery('充电宝5000')).toBe('((充 <-> 电 <-> 宝) | 充电宝:*) & 5000:*');
    expect(tsQuery('USB充电')).toBe('usb:* & ((充 <-> 电) | 充电:*)');
    expect(tsQuery('二〇二六')).toBe('(二) & 0:* & ((二 <-> 六) | 二六:*)');
  });

  it('tsQuery: marks stay with their letter, and the last letter may still get one', () => {
    expect(tsQuery('ชาร์จ')).toBe('((ช <-> า <-> ร์ <-> จ:*) | ชาร์จ:*)');
    expect(tsQuery('ガス')).toBe('((ガ <-> ス) | ガス:*)');
  });

  it('tsQuery: a run too long for one word of Postgres is a phrase alone', () => {
    expect(tsQuery('电'.repeat(680))).toContain(' | ');
    expect(tsQuery('电'.repeat(681))).not.toContain(' | ');
  });

  it('tsQuery: no operator typed among the letters gets through', () => {
    expect(tsQuery("充 <-> 电 | !宝:* '")).toBe('(充) & (电) & (宝)');
  });

  it.each([
    ['充电宝', true],
    ['宝', true],
    ['小米', true],
    ['充电宝5000', true],
    ['充电宝 7.5W', true],
    ['5000 磁吸', true],
    ['宝电充', false],
    ['充宝', false],
    ['充电器', false],
    ['充电宝6000', false],
    ['000', false],
    ['', false],
  ])('searchMatches: %s in the name: %s', (q, hit) => {
    expect(searchMatches(NAME, q)).toBe(hit);
  });

  it.each([
    ['ノートパソコン', 'パソコン', true],
    ['ノートパソコン', 'ハソコン', false],
    ['เครื่องชาร์จไร้สาย', 'ชาร์จ', true],
    ['ສາຍສາກໂທລະສັບ', 'ໂທລະສັບ', true],
    ['ខ្សែសាកទូរស័ព្ទ', 'ទូរស័ព្ទ', true],
    ['ဖုန်းအားသွင်းကြိုး', 'အားသွင်း', true],
    ['HDMI cable', 'able', false],
    ['شاحن الكابل', 'كابل', true],
    ['شاحن الكابل', 'ابل', false],
  ])('searchMatches: %s ~ %s: %s', (name, q, hit) => {
    expect(searchMatches(name, q)).toBe(hit);
  });

  it('leaves the text of every other script as it was', () => {
    for (const v of VECTORS.filter((x) => !hasUnspaced(x.in))) {
      expect(insideEntries(v.in)).toEqual([]);
      expect(splitQuery(v.in)).toEqual({ inside: null, rest: v.in });
      const words = v.normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
      expect(searchWords(v.in)).toEqual(words);
      expect(queryWords(v.in)).toEqual(words.map((w) => searchVariants(w)));
    }
  });

  it('splitQuery leaves the rest for the parser that reads 7.5 as one number', () => {
    const { inside, rest } = splitQuery('充电宝 7.5W');
    expect(inside).toBe('((充 <-> 电 <-> 宝) | 充电宝:*)');
    expect(rest.trim()).toBe('7.5w');
    expect(splitQuery('充电宝').rest.trim()).toBe('');
  });

  it('matchSpans marks the part that matched, and whole words elsewhere', () => {
    const parts = (text: string, q: string) =>
      matchSpans(text, queryWords(q).flat()).map(([a, b]) => text.slice(a, b));
    expect(parts('小米磁吸充电宝5000', '充电宝')).toEqual(['充电宝']);
    expect(parts('小米磁吸充电宝5000', '充电宝5000')).toEqual(['充电宝5000']);
    expect(parts('ｿﾆｰﾊﾟｿｺﾝ', 'パソコン')).toEqual(['ﾊﾟｿｺﾝ']);
    expect(parts('充电宝，充电', '充电')).toEqual(['充电', '充电']);
    expect(parts('USB充电', 'SB')).toEqual([]);
    expect(parts('小米磁吸充电宝5000', '000')).toEqual([]);
    expect(parts('Charger', 'char')).toEqual(['Charger']);
    expect(parts('Charger', 'harger')).toEqual([]);
  });
});
