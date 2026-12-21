/**
 * #362: English (UK) and a date format; #500: a region for every language. The region changes
 * the Intl tags; the format changes `day`, `dateTime` and the year-always `date` (purchase and
 * warranty dates).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFormatter } from './format';
import {
  DATE_FORMAT_KEY,
  formatLocale,
  numberLocale,
  REGION_KEY,
  regionOf,
  setDateFormat,
  setRegion,
  storedDateFormat,
  storedRegion,
} from './prefs';

const nbsp = (s: string) => s.replace(/ /g, ' ');
// Noon, so the day is the same in every time zone a test runs in.
const LAST_YEAR = `${new Date().getFullYear() - 1}-10-29T12:00:00Z`;
const THIS_YEAR = `${new Date().getFullYear()}-10-29T12:00:00Z`;
const year = new Date().getFullYear();

afterEach(() => {
  vi.unstubAllGlobals();
  setRegion(null);
  setDateFormat('auto');
  localStorage.clear();
});

describe('English (UK)', () => {
  it('gives English its region, and every other language its own (#500)', () => {
    expect(formatLocale('en', 'western', 'GB')).toBe('en-GB');
    expect(formatLocale('en', 'western', 'US')).toBe('en');
    expect(formatLocale('fr', 'western', 'GB')).toBe('fr-GB');
    expect(formatLocale('fr', 'western', 'FR')).toBe('fr');
    expect(formatLocale('ar', 'eastern', 'EG')).toBe('ar-u-nu-arab');
  });

  it('writes the day before the month', () => {
    expect(nbsp(makeFormatter('en-GB').day(THIS_YEAR))).toBe('29 Oct');
    expect(nbsp(makeFormatter('en').day(THIS_YEAR))).toBe('Oct 29');
  });

  it('is remembered on the device, and starts from a British browser', () => {
    vi.stubGlobal('navigator', { language: 'en-GB' });
    expect(storedRegion()).toBeNull();
    expect(regionOf('en', null)).toBe('GB');
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(regionOf('en', null)).toBe('US');
    setRegion('GB');
    expect(localStorage.getItem(REGION_KEY)).toBe('GB');
    expect(storedRegion()).toBe('GB');
    // Chosen before 1.14.9 as `gb` or `us`: still the same region.
    localStorage.setItem(REGION_KEY, 'gb');
    expect(storedRegion()).toBe('GB');
    localStorage.setItem(REGION_KEY, 'us');
    expect(storedRegion()).toBe('US');
  });
});

describe('a region apart from the language (#500)', () => {
  it('writes English for Germany: 10.11.2026 and 1.234,50, the month still English', () => {
    const f = makeFormatter({
      words: formatLocale('en', 'western', 'DE'),
      numbers: numberLocale('en', 'western', 'DE'),
    });
    const numeric = makeFormatter(
      { words: formatLocale('en', 'western', 'DE'), numbers: numberLocale('en', 'western', 'DE') },
      'numeric',
    );
    expect(numeric.date('2026-11-10')).toBe('10.11.2026');
    expect(f.num(1234.5)).toBe('1.234,5');
    expect(nbsp(f.date('2026-11-10'))).toBe('10 Nov 2026');
    expect(
      new Intl.NumberFormat(numberLocale('en', 'western', 'DE'), {
        minimumFractionDigits: 2,
      }).format(1234.5),
    ).toBe('1.234,50');
  });

  it('writes English for Egypt day-first in plain digits, with no right-to-left marks', () => {
    const f = makeFormatter(
      { words: formatLocale('en', 'western', 'EG'), numbers: numberLocale('en', 'western', 'EG') },
      'numeric',
    );
    expect(f.date('2026-11-10')).toBe('10/11/2026');
    expect(
      makeFormatter(
        {
          words: formatLocale('en', 'western', 'EG'),
          numbers: numberLocale('en', 'western', 'EG'),
        },
        'iso',
      ).date('2026-11-10'),
    ).toBe('2026-11-10');
  });

  it('each language starts in its usual region, or the browser’s in that language', () => {
    vi.stubGlobal('navigator', { language: 'pt-BR' });
    expect(
      ['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi'].map((l) =>
        regionOf(l as never, null),
      ),
    ).toEqual(['EG', 'DE', 'US', 'ES', 'FR', 'IT', 'PL', 'RU', 'UA', 'VN']);
    vi.stubGlobal('navigator', { language: 'de-AT' });
    expect(regionOf('de', null)).toBe('AT');
    expect(regionOf('fr', null)).toBe('FR');
    // A region chosen wins over both.
    expect(regionOf('de', 'CH')).toBe('CH');
  });
});

describe('date format', () => {
  it('auto: the short form, with the year only for another year', () => {
    const f = makeFormatter('en-GB');
    expect(nbsp(f.day(THIS_YEAR))).toBe('29 Oct');
    expect(nbsp(f.day(LAST_YEAR))).toBe(`29 Oct ${year - 1}`);
  });

  it('medium, numeric and ISO', () => {
    expect(nbsp(makeFormatter('en-GB', 'medium').day(THIS_YEAR))).toBe(`29 Oct ${year}`);
    expect(makeFormatter('en-GB', 'numeric').day(THIS_YEAR)).toBe(`29/10/${year}`);
    expect(makeFormatter('en', 'numeric').day(THIS_YEAR)).toBe(`10/29/${year}`);
    expect(makeFormatter('de', 'numeric').day(THIS_YEAR)).toBe(`29.10.${year}`);
    expect(makeFormatter('en-GB', 'iso').day(THIS_YEAR)).toBe(`${year}-10-29`);
    expect(makeFormatter('fr', 'iso').day(LAST_YEAR)).toBe(`${year - 1}-10-29`);
  });

  it('ISO in Arabic keeps the reader’s digits, held left to right', () => {
    expect(makeFormatter('ar-u-nu-latn', 'iso').day('2026-10-29T12:00:00Z')).toBe('⁦2026-10-29⁩');
    expect(makeFormatter('ar-u-nu-arab', 'iso').day('2026-10-29T12:00:00Z')).toBe('⁦٢٠٢٦-١٠-٢٩⁩');
  });

  it('purchase and warranty dates always carry the year', () => {
    expect(nbsp(makeFormatter('en-GB').date(THIS_YEAR))).toBe(`29 Oct ${year}`);
    expect(nbsp(makeFormatter('en').date(THIS_YEAR))).toBe(`Oct 29, ${year}`);
    expect(makeFormatter('en-GB', 'numeric').date(THIS_YEAR)).toBe(`29/10/${year}`);
    expect(makeFormatter('en-GB', 'iso').date(THIS_YEAR)).toBe(`${year}-10-29`);
  });

  it('a date and time follows it too', () => {
    const at = '2026-06-15T06:12:00Z'; // 09:12 in Cairo (tests pin TZ=Africa/Cairo)
    expect(makeFormatter('en-GB', 'iso').dateTime(at)).toBe('2026-06-15 09:12');
    expect(makeFormatter('en-GB', 'numeric').dateTime(at)).toBe('15/06/2026, 09:12');
    expect(makeFormatter('en-GB', 'medium').dateTime(at)).toBe('15 Jun 2026, 09:12');
  });

  it('a date and time in another year carries the year, as a day does; this year’s doesn’t', () => {
    // An old fill on the assistant's card (#746): "Mar 5, 10:00" alone reads as this March.
    const old = '2023-03-05T08:00:00Z'; // 10:00 in Cairo
    expect(makeFormatter('en-GB').dateTime(old)).toBe('5 Mar 2023, 10:00');
    expect(makeFormatter('en').dateTime(old)).toBe('Mar 5, 2023, 10:00');
    expect(makeFormatter('ar-u-nu-arab').dateTime(old)).toContain('٢٠٢٣');
    expect(makeFormatter('ar-u-nu-arab').dateTime(old)).toContain('١٠:٠٠');
    const now = `${year}-06-15T06:12:00Z`;
    expect(makeFormatter('en-GB').dateTime(now)).toBe('15 Jun, 09:12');
    expect(makeFormatter('ar-u-nu-arab').dateTime(now)).not.toMatch(/[٠-٩]{4}/);
  });

  it('is remembered on the device; auto forgets the choice', () => {
    setDateFormat('iso');
    expect(localStorage.getItem(DATE_FORMAT_KEY)).toBe('iso');
    expect(storedDateFormat()).toBe('iso');
    setDateFormat('auto');
    expect(localStorage.getItem(DATE_FORMAT_KEY)).toBeNull();
    localStorage.setItem(DATE_FORMAT_KEY, 'bogus');
    expect(storedDateFormat()).toBe('auto');
  });
});

// The suite runs in Cairo (vitest.config.ts), east of UTC, where reading a bare date as midnight
// UTC still lands on the right day. West of UTC it lands on the day before (#417).
describe('a date with no time', () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });

  it.each(['America/Toronto', 'Pacific/Honolulu', 'Africa/Cairo', 'Pacific/Auckland'])(
    'is that day in %s, in every format and across a new year',
    (tz) => {
      process.env.TZ = tz;
      const f = makeFormatter('en-GB');
      expect(nbsp(f.date('2023-11-25'))).toBe('25 Nov 2023');
      expect(nbsp(f.day('2023-11-25'))).toBe('25 Nov 2023');
      expect(nbsp(f.date('2024-01-01'))).toBe('1 Jan 2024');
      expect(f.longDay('2023-11-25')).toContain('25 Nov 2023');
      expect(makeFormatter('en-GB', 'iso').date('2023-11-25')).toBe('2023-11-25');
      expect(makeFormatter('en-GB', 'numeric').date('2023-11-25')).toBe('25/11/2023');
      expect(nbsp(makeFormatter('en-GB', 'medium').day('2023-11-25'))).toBe('25 Nov 2023');
    },
  );

  it('counts whole days from the same day, wherever it is read', () => {
    process.env.TZ = 'America/Toronto';
    const f = makeFormatter('en-GB');
    expect(f.relative('2023-11-25', new Date(2023, 10, 23, 12))).toBe('in 2 days');
  });

  it('leaves a real moment in time alone', () => {
    process.env.TZ = 'America/Toronto';
    const f = makeFormatter('en-GB');
    expect(nbsp(f.date('2023-11-25T00:00:00Z'))).toBe('24 Nov 2023');
  });
});
