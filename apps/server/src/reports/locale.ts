import { type Digits, regionTags } from '@kept/shared';

// The languages Kept's PDFs are written in (#465): every language Kept speaks, the mail's too
// (mail/messages.ts). What each says lives in words/<locale>.ts; this file holds how each one
// writes what isn't a word: its Intl locale, digits, direction and punctuation.

export const REPORT_LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'uk', 'vi', 'zh'] as const;
export type ReportLocale = (typeof REPORT_LOCALES)[number];

/** The report language for a BCP 47 tag (`ar-EG` → `ar`, `fr-CA` → `fr`); English for anything
 * else. */
export function reportLocaleOf(tag: string | null | undefined): ReportLocale {
  const language = (tag ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return (REPORT_LOCALES as readonly string[]).includes(language)
    ? (language as ReportLocale)
    : 'en';
}

/** A `regionTags` tag without its digits (the views pass `numberingOf` themselves); Arabic as
 * Egyptian Arabic and Chinese as zh-CN, as before. */
const bare = (tag: string): string => {
  const t = tag.replace(/-u-nu-[a-z]+$/, '');
  return t === 'ar' ? 'ar-EG' : t === 'zh' ? 'zh-CN' : t;
};

/**
 * The Intl locale words in dates are written in (month and weekday names): the language, as
 * written in the reader's region when one is chosen (#500: `en-DE`); none is the language's usual
 * region (English's is the United States).
 */
export const intlLocaleOf = (locale: ReportLocale, region?: string | null): string =>
  bare(regionTags(locale, region ?? null).words);

/** The Intl locale numbers, money and all-digit dates are written in: the region's way (#500:
 * German for Germany, 1.234,5), the language's own without one. */
export const numbersLocaleOf = (locale: ReportLocale, region?: string | null): string =>
  bare(regionTags(locale, region ?? null).numbers);

/** Eastern digits only in Arabic, when the reader asked for them (D143). */
export const numberingOf = (locale: ReportLocale, digits: Digits): 'latn' | 'arab' =>
  locale === 'ar' && digits === 'eastern' ? 'arab' : 'latn';

export const dirOf = (locale: ReportLocale): 'ltr' | 'rtl' => (locale === 'ar' ? 'rtl' : 'ltr');

/** Between a line's parts: a comma, the Arabic comma in Arabic, the fullwidth comma (its own space)
 * in Chinese; never the middle dot (#459). */
export const sepOf = (locale: ReportLocale): string =>
  locale === 'ar' ? '، ' : locale === 'zh' ? '，' : ', ';

/** Between a path's steps, pointing from the outer place to the inner one. */
export const pathSeparatorOf = (locale: ReportLocale): '›' | '‹' => (locale === 'ar' ? '‹' : '›');

/** After a label ("Serial number: …"): French puts a no-break space before the colon, Chinese uses
 * its fullwidth colon. */
export const colonOf = (locale: ReportLocale): string =>
  locale === 'fr' ? ' : ' : locale === 'zh' ? '：' : ': ';

/** The plural form `n` takes in `locale` (Arabic's six, Ukrainian's four, one in Vietnamese). */
export const pluralOf = (locale: ReportLocale, n: number): Intl.LDMLPluralRule =>
  new Intl.PluralRules(locale).select(n);
