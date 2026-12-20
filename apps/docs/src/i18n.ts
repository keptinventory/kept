/**
 * The site's languages for its own components (the words Starlight's JSON files in content/i18n
 * don't cover): which languages there are, which one a page is in, and a table of words that
 * falls back to English for a language it has no entry for. The list is src/locales.mjs.
 *
 * A language here is the site's code for it, the page's folder (`zh`), not its BCP-47 tag
 * (`zh-CN`, the page's `lang`): `langOf` turns one into the other.
 */
import { locales } from './locales.mjs';

export type Lang = 'ar' | 'de' | 'en' | 'es' | 'fr' | 'it' | 'pl' | 'uk' | 'vi' | 'zh';
/** The languages whose words are written out in the component tables. */
export type OtherLang = Exclude<Lang, 'en' | 'ar'>;

/** Every language, in the language menu's order. English is the root locale. */
export const LANGS = Object.keys(locales).map((code) => (code === 'root' ? 'en' : code)) as Lang[];

/** The BCP-47 tag of each language (`lang` in locales.mjs), by its code. */
const TAGS: Record<string, Lang> = Object.fromEntries(
  Object.entries(locales).map(([code, locale]) => [locale.lang, code === 'root' ? 'en' : code]),
);

/** A page's language: its code from its `lang` tag (or a code), or English for one this file does not know. */
export function langOf(code: string | undefined): Lang {
  if (code && Object.hasOwn(TAGS, code)) return TAGS[code] as Lang;
  return LANGS.includes(code as Lang) ? (code as Lang) : 'en';
}

/** Words per language; English is required, another language without an entry shows English. */
export type Words<T> = { en: T } & Partial<Record<Lang, T>>;

export function pick<T>(words: Words<T>, lang: Lang): T {
  return words[lang] ?? words.en;
}

/** A site path under a page's locale: `/ar/install/` for Arabic, the path itself for English. */
export function localePath(locale: string | undefined, href: string): string {
  return locale && locale !== 'root' ? `/${locale}${href}` : href;
}

/** The tag numbers are written with: Arabic uses the app's Eastern digits. */
export function numberTag(lang: Lang): string {
  return lang === 'ar' ? 'ar-EG-u-nu-arab' : lang;
}
