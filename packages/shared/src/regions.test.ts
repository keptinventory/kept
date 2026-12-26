import { describe, expect, it } from 'vitest';
import { formatMoney } from './money.js';
import {
  isRegion,
  profileRegion,
  REGIONS,
  regionOfTag,
  regionTags,
  usualRegion,
} from './regions.js';

const day = new Date('2026-11-10T12:00:00Z');
const numeric = (tag: string) =>
  new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(day);

describe('regions (#500)', () => {
  it('each language has its usual region', () => {
    expect(usualRegion('ar')).toBe('EG');
    expect(usualRegion('de')).toBe('DE');
    expect(usualRegion('en')).toBe('US');
    expect(usualRegion('es')).toBe('ES');
    expect(usualRegion('fr')).toBe('FR');
    expect(usualRegion('it')).toBe('IT');
    expect(usualRegion('pl')).toBe('PL');
    expect(usualRegion('ru')).toBe('RU');
    expect(usualRegion('uk')).toBe('UA');
    expect(usualRegion('vi')).toBe('VN');
    expect(usualRegion('zh')).toBe('CN');
    for (const l of ['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh'])
      expect(REGIONS, l).toContain(usualRegion(l));
  });

  it('the list is region subtags, each once, sorted', () => {
    expect(new Set(REGIONS).size).toBe(REGIONS.length);
    expect([...REGIONS].sort()).toEqual([...REGIONS]);
    for (const r of REGIONS) expect(r).toMatch(/^([A-Z]{2}|\d{3})$/);
    expect(isRegion('DE')).toBe(true);
    expect(isRegion('de')).toBe(false);
    expect(isRegion('XX')).toBe(false);
  });

  it('the usual region keeps the bare language tag, as before', () => {
    expect(regionTags('en', null)).toEqual({ words: 'en', numbers: 'en' });
    expect(regionTags('de', 'DE')).toEqual({ words: 'de', numbers: 'de' });
    expect(regionTags('ar', null, 'eastern')).toEqual({
      words: 'ar-u-nu-arab',
      numbers: 'ar-u-nu-arab',
    });
    expect(regionTags('ar', 'EG', 'western').numbers).toBe('ar-u-nu-latn');
  });

  it('English in Germany: 10.11.2026 and 1.234,50, the words still English', () => {
    const tags = regionTags('en', 'DE');
    expect(numeric(tags.numbers)).toBe('10.11.2026');
    expect(new Intl.NumberFormat(tags.numbers, { minimumFractionDigits: 2 }).format(1234.5)).toBe(
      '1.234,50',
    );
    expect(
      new Intl.DateTimeFormat(tags.words, { month: 'long', timeZone: 'UTC' }).format(day),
    ).toBe('November');
    expect(formatMoney('1234.5', 'EUR', { locale: 'en', region: 'DE' })).toContain('1.234,50');
    expect(formatMoney('1234.5', 'EGP', { locale: 'en', region: 'DE' })).toContain('EGP');
  });

  it('English in the United Kingdom writes 10/11/2026; in the US 11/10/2026', () => {
    expect(numeric(regionTags('en', 'GB').numbers)).toBe('10/11/2026');
    expect(numeric(regionTags('en', 'US').numbers)).toBe('11/10/2026');
  });

  it("a region's other language keeps its own rules (French in Canada)", () => {
    expect(regionTags('fr', 'CA').numbers).toBe('fr-CA');
    expect(regionTags('es', 'MX').numbers).toBe('es-MX');
    expect(regionTags('es', '419').numbers).toBe('es-419');
    expect(new Intl.NumberFormat(regionTags('es', '419').numbers).format(1234567.5)).toBe(
      '1,234,567.5',
    );
  });

  it('a region written in another script writes its own way, in Latin digits', () => {
    const eg = regionTags('en', 'EG');
    expect(eg).toEqual({ words: 'en-EG', numbers: 'ar-EG-u-ca-gregory-nu-latn' });
    expect(new Intl.NumberFormat(eg.numbers).format(1234.5)).toBe('1,234.5');
    // English for Ukraine: 10.11.2026 and 1 234,50, never plain English's 11/10/2026.
    const ua = regionTags('en', 'UA');
    expect(numeric(ua.numbers)).toBe('10.11.2026');
    expect(new Intl.NumberFormat(ua.numbers, { minimumFractionDigits: 2 }).format(1234.5)).toMatch(
      /^1\s234,50$/,
    );
    expect(new Intl.DateTimeFormat(ua.words, { month: 'long', timeZone: 'UTC' }).format(day)).toBe(
      'November',
    );
    // English for Japan: 2026/11/10, the Gregorian year.
    expect(numeric(regionTags('en', 'JP').numbers)).toBe('2026/11/10');
    expect(numeric(regionTags('en', 'SA').numbers)).toMatch(/^10\D*\/11\D*\/2026$/);
  });

  it('Arabic keeps its digit setting in any region', () => {
    expect(regionTags('ar', 'MA', 'western')).toEqual({
      words: 'ar-MA-u-nu-latn',
      numbers: 'ar-MA-u-nu-latn',
    });
    expect(regionTags('ar', 'DE', 'eastern').numbers).toBe('ar-DE-u-nu-arab');
  });

  it('keeps the reader’s script: Simplified Chinese in Taiwan or Hong Kong stays Simplified', () => {
    expect(regionTags('zh', null)).toEqual({ words: 'zh', numbers: 'zh' });
    expect(regionTags('zh', 'TW')).toEqual({ words: 'zh-Hans-TW', numbers: 'zh-Hans-TW' });
    expect(regionTags('zh', 'HK').words).toBe('zh-Hans-HK');
    expect(regionTags('zh-TW', null).words).toBe('zh');
    expect(regionTags('zh', profileRegion(null, 'zh-TW')).words).toBe('zh-Hans-TW');
    expect(regionTags('en', 'DE').words).toBe('en-DE');
  });

  it('Spanish browsers across Latin America keep their own format (#474)', () => {
    for (const r of ['DO', 'GT', 'HN', 'SV', 'PA', 'CU', 'NI', 'PR', 'VE', 'EC', 'BO', 'PY', 'CR'])
      expect(REGIONS, r).toContain(r);
    expect(new Intl.NumberFormat(regionTags('es', 'PR').numbers).format(1234.5)).toBe('1,234.5');
  });

  it("a profile's own regional tag counts when no region is chosen", () => {
    expect(profileRegion(null, 'en-GB')).toBe('GB');
    expect(profileRegion('DE', 'en-GB')).toBe('DE');
    expect(profileRegion(null, 'en')).toBeNull();
    expect(profileRegion(undefined, null)).toBeNull();
  });

  it('an unknown region is the language’s usual one', () => {
    expect(regionTags('en', 'XX')).toEqual({ words: 'en', numbers: 'en' });
  });

  it('reads the region out of a tag', () => {
    expect(regionOfTag('en-DE')).toBe('DE');
    expect(regionOfTag('es-419')).toBe('419');
    expect(regionOfTag('en')).toBeNull();
    expect(regionOfTag('ar-u-nu-arab')).toBeNull();
    expect(regionOfTag('not a tag')).toBeNull();
  });
});
