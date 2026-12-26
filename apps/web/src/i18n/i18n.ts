/**
 * Lingui (D96): ICU messages, PO catalogues in src/locales/<locale>/messages.po, compiled on
 * import by @lingui/vite-plugin. `pnpm --filter @kept/web i18n:extract` refreshes the catalogues.
 */
import { i18n, type Messages } from '@lingui/core';
import {
  type Digits,
  formatLocale,
  initialLocale,
  type Locale,
  settleStoredLocale,
  showLocale,
  storedDigits,
} from '@/lib/prefs';

const loaders: Record<Locale, () => Promise<{ messages: Messages }>> = {
  ar: () => import('../locales/ar/messages.po'),
  de: () => import('../locales/de/messages.po'),
  en: () => import('../locales/en/messages.po'),
  es: () => import('../locales/es/messages.po'),
  fr: () => import('../locales/fr/messages.po'),
  it: () => import('../locales/it/messages.po'),
  pl: () => import('../locales/pl/messages.po'),
  ru: () => import('../locales/ru/messages.po'),
  uk: () => import('../locales/uk/messages.po'),
  vi: () => import('../locales/vi/messages.po'),
  zh: () => import('../locales/zh/messages.po'),
};

/**
 * `locales` carries the digit choice (D143) into Lingui's own number, date and plural `#`
 * formatting, so `plural(n, …)` in Arabic shows ٣ or 3 as the person chose.
 */
export async function activateLocale(locale: Locale, digits: Digits = 'eastern'): Promise<void> {
  const { messages } = await loaders[locale]();
  i18n.loadAndActivate({
    locale,
    locales: [formatLocale(locale, digits)],
    messages,
  });
}

/**
 * The language a page starts in: the one picked on this device, else the browser's, shown and not
 * stored (#474): only a language the person picks is kept. Offline, a catalogue never loaded online
 * isn't cached (sw.ts): English, then no catalogue, so the shell still renders.
 */
export async function startLocale(): Promise<Locale> {
  settleStoredLocale();
  const locale = initialLocale();
  await activateLocale(locale, storedDigits()).catch(() =>
    activateLocale('en').catch(() => i18n.loadAndActivate({ locale: 'en', messages: {} })),
  );
  showLocale(locale);
  return locale;
}

export { i18n };
