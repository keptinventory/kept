/**
 * The web app's languages (apps/web/lingui.config.ts): what a person may choose, and so what a
 * request may name. The server's own tables (mail, reminders, PDFs) can trail this list: a
 * language without its table yet is accepted and written in English there (`mailLocale`,
 * `reportLocaleOf`), never refused.
 */
export const APP_LOCALES = [
  'ar',
  'de',
  'en',
  'es',
  'fr',
  'it',
  'pl',
  'ru',
  'uk',
  'vi',
  'zh',
] as const;
export type AppLocale = (typeof APP_LOCALES)[number];
