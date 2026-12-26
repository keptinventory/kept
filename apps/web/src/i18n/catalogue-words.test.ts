/**
 * Words a catalogue got wrong once, read from the catalogues themselves: the layout switch's
 * "Table" is no piece of furniture, Spanish says one word for a passkey, German one word for a
 * thing, and Chinese tells the Complete preset from a finished schedule.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const catalogue = (locale: string) =>
  readFileSync(path.join(import.meta.dirname, `../locales/${locale}/messages.po`), 'utf8');

/** Each message's translation, by its source. */
const entries = (locale: string) =>
  new Map(
    [...catalogue(locale).matchAll(/^msgid "(.*)"\nmsgstr "(.*)"$/gm)].map(
      (m) => [m[1] as string, m[2] as string] as const,
    ),
  );

/** Each message's translation, by its context and source (Lingui's key: context\u0004source). */
const contextual = (locale: string) =>
  new Map(
    [...catalogue(locale).matchAll(/^(?:msgctxt "(.*)"\n)?msgid "(.*)"\nmsgstr "(.*)"$/gm)].map(
      (m) =>
        [m[1] === undefined ? (m[2] as string) : `${m[1]}\u0004${m[2]}`, m[3] as string] as const,
    ),
  );

describe('the catalogues', () => {
  it('give the Complete preset its own Chinese word, apart from a finished schedule or kit', () => {
    const zh = contextual('zh');
    expect(zh.get('preset\u0004Complete')).toBe('完整模式');
    expect(zh.get('schedule action\u0004Complete')).toBe('完成');
    expect(zh.get('Complete')).toBe('完成');
  });

  it('give Spanish the adjective for the preset and a full kit, the verb for the schedule button', () => {
    const es = contextual('es');
    expect(es.get('preset\u0004Complete')).toBe('Completo');
    expect(es.get('Complete')).toBe('Completo');
    expect(es.get('schedule action\u0004Complete')).toBe('Completar');
  });

  it.each([
    ['es', 'Tabla', 'Enlace del manual'],
    ['pl', 'Tabela', 'Link do instrukcji'],
    ['ru', 'Таблица', 'Ссылка на инструкцию'],
    ['uk', 'Таблиця', 'Посилання на інструкцію'],
    ['vi', 'Bảng', 'Liên kết sách hướng dẫn'],
    ['zh', '表格', '说明书链接'],
  ])('%s writes the layout and the manual link for what they are', (locale, table, manual) => {
    const words = entries(locale);
    expect(words.get('Table')).toBe(table);
    expect(words.get('Manual link')).toBe(manual);
  });

  it('keep Ukrainian Capture apart from Scan', () => {
    const uk = entries('uk');
    expect(uk.get('Capture')).toBe('Додавання');
    for (const [id, text] of uk)
      if (/^Captur/.test(id)) expect(text.toLowerCase(), id).not.toContain('скан');
  });

  it('say llave de acceso for a passkey in Spanish, every time', () => {
    for (const [id, text] of entries('es')) {
      expect(text.toLowerCase(), id).not.toContain('passkey');
      if (/passkey/i.test(id)) expect(text.toLowerCase(), id).toContain('llave');
    }
    // An S3 access key is something else, and keeps its word.
    expect(entries('es').get('Secret access key')).toBe('Clave de acceso secreta');
  });

  it('call a thing a Gegenstand in German, never a Ding or a Sache', () => {
    const de = contextual('de');
    for (const [id, text] of de) expect(text, id).not.toMatch(/\b(Ding(e|en|es|s)?|Sachen?)\b/);
    expect(de.get('Thing')).toBe('Gegenstand');
    expect(de.get('Find a thing in {0}')).toBe('Einen Gegenstand in {0} finden');
    expect(de.get('Small thing')).toBe('Kleiner Gegenstand');
  });

  it('call Kept and its sections by name in Spanish', () => {
    const es = entries('es');
    expect(es.get('Settings')).toBe('Configuración');
    expect(es.get('Allow private addresses in Admin → Settings')).toContain(
      'Administrador → Configuración',
    );
    expect(es.get('Also in Paperwork')).toBe(`También en ${es.get('Paperwork')}`);
    expect(es.get('{cell} roll')).toBe('Rollo {cell}');
    expect(es.get('Graph')).toBe('Grafo');
    expect(es.get('Borrowed in')).not.toBe('Prestado en');
    expect(es.get('{0, plural, one {Kept # file} other {Kept # files}}')).not.toContain('Kept');
  });
});

/**
 * A path such as "Admin → Settings" names what the screen shows: the Admin section in the settings
 * tabs, then the instance admin tab, each in the catalogue's own word for it. After #763 renamed
 * the Settings tab, several catalogues still wrote another word in their paths.
 */
describe('paths to the instance admin tabs', () => {
  /** The tabs' source labels, by the key Lingui files them under. */
  const tabs: Record<string, string> = {
    Users: 'Users',
    Admins: 'instance admins tab\u0004Admins',
    Status: 'Status',
    Backups: 'Backups',
    'Failed jobs': 'Failed jobs',
    Alerts: 'Alerts',
    Settings: 'Settings',
    Currencies: 'Currencies',
    AI: 'AI',
  };
  const tabPath = new RegExp(`Admin → (${Object.keys(tabs).join('|')})\\b`, 'g');

  it.each(['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh'])(
    'use the words %s shows for Admin and the tab',
    (locale) => {
      const words = contextual(locale);
      const arrow = locale === 'ar' ? '←' : '→';
      const admin = words.get('settings section\u0004Admin');
      const settings = words.get('Settings');
      let paths = 0;
      for (const [id, text] of words) {
        for (const [, tab] of id.matchAll(tabPath)) {
          paths += 1;
          expect(text, id).toContain(
            `${admin} ${arrow} ${words.get(tabs[tab as string] as string)}`,
          );
        }
        if (id.includes('Settings → Admin')) {
          paths += 1;
          expect(text, id).toContain(`${settings} ${arrow} ${admin}`);
        }
      }
      expect(paths).toBeGreaterThan(0);
    },
  );
});

/**
 * The middle dot is not a separator Kept uses (#633): a comma in each language's own form (", ",
 * Arabic "، ", Chinese "，"), or two elements, says it. No message and no translation writes it.
 */
describe('middle dots in messages', () => {
  it.each(['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh'])(
    'are none in %s',
    (locale) => {
      const dotted = [...entries(locale)].filter(
        ([source, text]) => source.includes('·') || text.includes('·'),
      );
      expect(dotted).toEqual([]);
    },
  );
});
