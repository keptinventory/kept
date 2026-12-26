/**
 * The region dates, numbers and money are written for, apart from the language (#500). Someone
 * who reads Kept in English and lives in Germany picks Germany and gets 10.11.2026 and 1.234,50,
 * while the words (month names, "3 days ago", the app itself) stay English.
 *
 * A region is a BCP 47 region subtag (`DE`, or `419` for Latin America). The person's is stored on their profile
 * (`user_profiles.region`) so mail, reminders and PDFs follow it; none stored means their
 * language's usual region (`usualRegion`), which writes exactly what Kept wrote before. Names come
 * from `Intl.DisplayNames` in the reader's language, never from a hand-written list.
 *
 * Two tags come out of a language and a region (`regionTags`):
 * - `words`, for anything with words in it (a month's name, a weekday, "in 5 days"): the language
 *   as written in that region where Intl has it (`en-DE`), else the language;
 * - `numbers`, for numbers, money and all-digit dates: the way the region itself writes them, so
 *   its own language there (`de-DE`; for a region written in another script with Latin digits and
 *   the Gregorian calendar, `uk-UA-u-ca-gregory-nu-latn`), or the reader's own language there when
 *   that is one of the region's (`fr-CA`).
 * Arabic keeps its own rules everywhere (D143): its digit setting decides the digits, and the
 * region picks Arabic's own variant for it (`ar-MA`).
 */
import type { Digits } from './money.js';

/**
 * The regions offered, by subtag. Every launch language's usual region is here. A curated list,
 * not every territory Intl knows: the places people write to us from and their neighbours, and
 * every Spanish-speaking country on its own, so a browser there keeps its own way (#474).
 */
export const REGIONS = [
  '419',
  'AE',
  'AR',
  'AT',
  'AU',
  'BE',
  'BG',
  'BH',
  'BO',
  'BR',
  'CA',
  'CH',
  'CL',
  'CN',
  'CO',
  'CR',
  'CU',
  'CY',
  'CZ',
  'DE',
  'DK',
  'DO',
  'DZ',
  'EC',
  'EE',
  'EG',
  'ES',
  'FI',
  'FR',
  'GB',
  'GR',
  'GT',
  'HK',
  'HN',
  'HR',
  'HU',
  'ID',
  'IE',
  'IL',
  'IN',
  'IQ',
  'IS',
  'IT',
  'JO',
  'JP',
  'KE',
  'KR',
  'KW',
  'LB',
  'LT',
  'LU',
  'LV',
  'LY',
  'MA',
  'MT',
  'MX',
  'MY',
  'NG',
  'NI',
  'NL',
  'NO',
  'NZ',
  'OM',
  'PA',
  'PE',
  'PH',
  'PK',
  'PL',
  'PR',
  'PS',
  'PT',
  'PY',
  'QA',
  'RO',
  'RS',
  'RU',
  'SA',
  'SE',
  'SG',
  'SI',
  'SK',
  'SV',
  'SY',
  'TH',
  'TN',
  'TR',
  'TW',
  'UA',
  'US',
  'UY',
  'VE',
  'VN',
  'YE',
  'ZA',
] as const;

export type Region = (typeof REGIONS)[number];

export function isRegion(value: unknown): value is Region {
  return typeof value === 'string' && (REGIONS as readonly string[]).includes(value);
}

/**
 * Kept's languages that are also a region's own beside its first one, so a reader of them there
 * keeps their own way of writing numbers: French in Canada writes 1 234,5, not Canada's English
 * 1,234.5. Only the launch languages, only where Intl has them for that region.
 */
const ALSO_SPOKEN: Readonly<Partial<Record<Region, readonly string[]>>> = {
  BE: ['de', 'fr'],
  CA: ['fr'],
  CH: ['fr', 'it'],
  LU: ['de', 'fr'],
  MT: ['en'],
  PH: ['en'],
  KE: ['en'],
  US: ['es'],
};

function maximize(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag).maximize();
  } catch {
    return null;
  }
}

/** The bare language of a tag (`en-GB` → `en`), lower case; `en` for anything unreadable. */
function languageOf(tag: string): string {
  const language = tag.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return /^[a-z]{2,3}$/.test(language) ? language : 'en';
}

/** The region a language is usually written for (`en` → `US`, `ar` → `EG`), from Intl. */
export function usualRegion(language: string): Region {
  const region = maximize(languageOf(language))?.region;
  return isRegion(region) ? region : 'US';
}

/** The region subtag a tag carries (`en-DE` → `DE`), or null. */
export function regionOfTag(tag: string | null | undefined): Region | null {
  if (!tag) return null;
  try {
    const region = new Intl.Locale(tag.replace('_', '-')).region;
    return isRegion(region) ? region : null;
  } catch {
    return null;
  }
}

/** A language tag with the region after it (`en` + `DE` → `en-DE`); the tag itself without one. */
export function tagWithRegion(locale: string, region: string | null | undefined): string {
  return isRegion(region) ? `${languageOf(locale)}-${region}` : locale;
}

/**
 * The region a profile writes for: the one chosen, else the one its language tag carries (a
 * profile locale of `en-GB` from before #500 stays day-first), else null (the language's usual).
 */
export function profileRegion(
  region: string | null | undefined,
  locale: string | null | undefined,
): Region | null {
  return isRegion(region) ? region : regionOfTag(locale);
}

export type RegionTags = {
  /** For text with words in it: month and weekday names, relative times. */
  words: string;
  /** For numbers, money and dates written in digits alone. */
  numbers: string;
};

/**
 * The Intl tags for a reader of `language` in `region` (null: the language's usual region), with
 * `digits` deciding Arabic's digits (D143; every other language writes 0–9).
 */
export function regionTags(
  language: string,
  region: string | null | undefined,
  digits: Digits = 'western',
): RegionTags {
  const lang = languageOf(language);
  const usual = usualRegion(lang);
  const r: Region = isRegion(region) ? region : usual;
  if (lang === 'ar') {
    const tag = `${r === usual ? 'ar' : `ar-${r}`}-u-nu-${digits === 'eastern' ? 'arab' : 'latn'}`;
    return { words: tag, numbers: tag };
  }
  if (r === usual) return { words: lang, numbers: lang };
  // The reader's own script, where the region would change it: Simplified Chinese for Taiwan is
  // zh-Hans-TW, never the Traditional characters zh-TW means.
  const script = maximize(lang)?.script;
  const words =
    script && maximize(`${lang}-${r}`)?.script !== script
      ? `${lang}-${script}-${r}`
      : `${lang}-${r}`;
  const own = maximize(`und-${r}`);
  if (!own || own.language === lang || ALSO_SPOKEN[r]?.includes(lang))
    return { words, numbers: words };
  if (own.script === 'Latn') return { words, numbers: `${own.language}-${r}` };
  // A region written in another script (Ukraine, Japan, Egypt): its own way with Latin digits and
  // the Gregorian calendar, since `en-UA` and the like have no data of their own and would write
  // plain English (#500). Numbers and all-digit dates only; the words stay the reader's.
  return { words, numbers: `${own.language}-${r}-u-ca-gregory-nu-latn` };
}
