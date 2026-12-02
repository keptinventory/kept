import { describe, expect, it } from 'vitest';
import { LANGS, langOf, localePath, numberTag, pick } from './i18n';
import { locales } from './locales.mjs';

describe('the site languages', () => {
  it('are the ones in locales.mjs, in alphabetical order', () => {
    expect(LANGS).toEqual(Object.keys(locales).map((code) => (code === 'root' ? 'en' : code)));
    expect(LANGS).toEqual([...LANGS].sort());
  });

  it('are the folder codes, with each page tag in locales.mjs read back to its code', () => {
    for (const [code, { lang }] of Object.entries(locales)) {
      expect(langOf(lang)).toBe(code === 'root' ? 'en' : code);
    }
    expect(locales.zh.lang).toBe('zh-CN');
    expect(langOf('zh-CN')).toBe('zh');
    expect(langOf('zh')).toBe('zh');
  });

  it('read a page language, and treat an unknown one as English', () => {
    expect(langOf('uk')).toBe('uk');
    expect(langOf('es')).toBe('es');
    expect(langOf('xx')).toBe('en');
    expect(langOf(undefined)).toBe('en');
  });

  it('fall back to English for a language with no words', () => {
    const words = { en: 'Docs', fr: 'Docs fr' };
    expect(pick(words, 'fr')).toBe('Docs fr');
    expect(pick(words, 'vi')).toBe('Docs');
  });

  it('put a page under its own locale, English at the root', () => {
    expect(localePath(undefined, '/integrations/')).toBe('/integrations/');
    expect(localePath('root', '/integrations/')).toBe('/integrations/');
    expect(localePath('ar', '/integrations/')).toBe('/ar/integrations/');
    expect(localePath('fr', '/install/compose/')).toBe('/fr/install/compose/');
  });

  it('write numbers in the language, Arabic with the app’s Eastern digits', () => {
    expect(numberTag('ar')).toBe('ar-EG-u-nu-arab');
    expect(numberTag('en')).toBe('en');
    expect(new Intl.NumberFormat(numberTag('de')).format(1234.5)).toBe('1.234,5');
  });
});
