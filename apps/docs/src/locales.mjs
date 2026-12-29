// The site's locales (plan Q19), in one place: astro.config.mjs hands them to Starlight, and
// the language menu (components/language/LanguageSelect.astro) lists them. `root` is English, at
// the site's root. The key is the page's folder and the site's own code for the language (i18n.ts);
// `lang` is the BCP-47 tag Starlight and the page's `lang` attribute use. Chinese is Simplified
// Chinese: `zh-CN`, the tag of Starlight's own Simplified Chinese words.
export const locales = {
  ar: { label: 'العربية', lang: 'ar', dir: 'rtl' },
  de: { label: 'Deutsch', lang: 'de' },
  root: { label: 'English', lang: 'en' },
  es: { label: 'Español', lang: 'es' },
  fr: { label: 'Français', lang: 'fr' },
  it: { label: 'Italiano', lang: 'it' },
  pl: { label: 'Polski', lang: 'pl' },
  uk: { label: 'Українська', lang: 'uk' },
  vi: { label: 'Tiếng Việt', lang: 'vi' },
  zh: { label: '简体中文', lang: 'zh-CN' },
};
