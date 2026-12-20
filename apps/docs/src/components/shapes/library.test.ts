import { MAP_MODEL_KEYS, mapModel, SHAPE_GROUPS } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { THUMB_HEIGHTS_CM } from '../../../../web/src/map/thumbs/sprite';
import { shapeLibrary } from './library';

describe('the shape library (#171)', () => {
  const groups = shapeLibrary();
  const all = groups.flatMap((g) => g.shapes);

  it('lists every shape once, in the picker’s groups and order', () => {
    expect(all.map((s) => s.key).sort()).toEqual([...MAP_MODEL_KEYS].sort());
    expect(groups.map((g) => g.id)).toEqual(
      SHAPE_GROUPS.filter((g) => groups.some((x) => x.id === g)),
    );
    for (const g of groups) expect(g.label, g.id).toMatch(/\S/);
    const electronics = groups.find((g) => g.id === 'electronics')?.shapes.map((s) => s.key) ?? [];
    expect(electronics.indexOf('mini_pc')).toBeGreaterThan(electronics.indexOf('router'));
  });

  it('gives each its English name, its sprite cell and its size in centimetres', () => {
    const ups = all.find((s) => s.key === 'ups');
    expect(ups).toMatchObject({ name: 'UPS', size: { w: 10, d: 36, h: 24 } });
    expect(Number.isInteger(ups?.cell)).toBe(true);
    // A shape with no height in the catalogue takes the one it is drawn at.
    const tv = all.find((s) => s.key === 'tv');
    expect(mapModel('tv').h).toBeUndefined();
    expect(tv?.size.h).toBe(Math.round(THUMB_HEIGHTS_CM.tv));
    expect(tv?.size).toMatchObject({ w: 124, d: 26 });
    for (const s of all) for (const v of Object.values(s.size)) expect(v, s.key).toBeGreaterThan(0);
  });

  it('formats a size as w × d × h, small ones to the millimetre', () => {
    const sbc = all.find((s) => s.key === 'sbc');
    expect(sbc?.sizeText).toBe('9 × 6.5 × 3 cm');
    expect(all.find((s) => s.key === 'rack_42u')?.sizeText).toBe('60 × 100 × 200 cm');
  });

  it('lists the words in each language', () => {
    const ups = all.find((s) => s.key === 'ups');
    expect(ups?.words.map((w) => w.lang)).toEqual(['ar', 'de', 'en', 'es', 'fr', 'it', 'uk', 'vi']);
    expect(ups?.words.find((w) => w.lang === 'de')?.words).toContain('usv');
    // A language with no words of its own is left out, not shown empty.
    for (const s of all) for (const w of s.words) expect(w.words.length, s.key).toBeGreaterThan(0);
  });

  it('lists the Chinese name as the Chinese word, so a Chinese search finds the shape', () => {
    const dishwasher = all.find((s) => s.key === 'dishwasher');
    expect(dishwasher?.words.at(-1)).toEqual({
      lang: 'zh',
      label: 'Simplified Chinese',
      words: ['洗碗机'],
    });
    // Every shape whose Chinese name isn't its English one carries it.
    const withZh = all.filter((s) => s.words.some((w) => w.lang === 'zh'));
    expect(withZh.length).toBeGreaterThan(all.length / 2);
  });

  it('lists the Polish name as the Polish word, between Italian and Ukrainian', () => {
    const dishwasher = all.find((s) => s.key === 'dishwasher');
    expect(dishwasher?.words.find((w) => w.lang === 'pl')).toEqual({
      lang: 'pl',
      label: 'Polish',
      words: ['Zmywarka'],
    });
    const langs = dishwasher?.words.map((w) => w.lang) ?? [];
    expect(langs).toEqual([...langs].sort());
  });
});
