import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  catalogueDrift,
  EXTRACT_ARGS,
  emptyTranslations,
  newIds,
  parsePo,
} from './check-i18n-extract.mjs';

const PO = `msgid ""
msgstr ""
"Language: ar\\n"

#: src/a.tsx
msgid "Save"
msgstr "حفظ"

#: src/b.tsx
msgctxt "Display button"
msgid "Last seen"
msgstr ""

#: src/c.tsx
msgid ""
"A long "
"message"
msgstr ""
"رسالة "
"طويلة"

#~ msgid "Gone"
#~ msgstr "ذهب"
`;

describe('parsePo', () => {
  it('reads live entries, contexts and multi-line strings, and skips the header and obsolete ones', () => {
    const m = parsePo(PO);
    expect([...m.keys()]).toEqual(['Save', 'Display button\u0004Last seen', 'A long message']);
    expect(m.get('Save')).toBe('حفظ');
    expect(m.get('Display button\u0004Last seen')).toBe('');
    expect(m.get('A long message')).toBe('رسالة طويلة');
  });

  it('unescapes quotes and newlines', () => {
    const m = parsePo('msgid "Say \\"hi\\"\\n"\nmsgstr "قل \\"أهلا\\"\\n"\n');
    expect(m.get('Say "hi"\n')).toBe('قل "أهلا"\n');
  });
});

describe('newIds and emptyTranslations', () => {
  const committed = new Map([
    ['a', 'أ'],
    ['b', ''],
  ]);
  it('flags an id the extract adds', () => {
    expect(
      newIds(
        new Map([
          ['a', ''],
          ['c', ''],
        ]),
        committed,
      ),
    ).toEqual(['c']);
  });
  it('flags an empty translation only for ids the source still uses', () => {
    expect(
      emptyTranslations(
        new Map([
          ['a', ''],
          ['b', ''],
        ]),
        committed,
      ),
    ).toEqual(['b']);
    expect(emptyTranslations(new Map([['a', '']]), committed)).toEqual([]);
  });
});

// The committed catalogues are exactly what the extract writes (#682): any other text, an
// obsolete entry or a different order, is drift.
describe('catalogueDrift', () => {
  const head = 'msgid ""\nmsgstr ""\n"Language: fr\\n"\n\n';
  const save = '#: src/a.tsx\nmsgid "Save"\nmsgstr "Enregistrer"\n';
  const undo = '#: src/b.tsx\nmsgid "Undo"\nmsgstr "Annuler"\n';
  const gone = '#: src/c.tsx\nmsgid "Gone"\nmsgstr "Parti"\n';
  const extracted = `${head}${save}\n${undo}`;

  it('is null when the committed catalogue is the extract', () => {
    expect(catalogueDrift(extracted, extracted)).toBeNull();
  });
  it('flags a reorder, with the first line that differs', () => {
    expect(catalogueDrift(`${head}${undo}\n${save}`, extracted)).toEqual({
      obsolete: [],
      line: 5,
    });
  });
  it('flags an obsolete entry the extract drops', () => {
    expect(catalogueDrift(`${head}${save}\n${gone}\n${undo}`, extracted)).toEqual({
      obsolete: ['Gone'],
      line: 9,
    });
  });
  it('flags moved references with the same translations', () => {
    const moved = extracted.replace('#: src/b.tsx', '#: src/z.tsx');
    expect(catalogueDrift(moved, extracted)?.obsolete).toEqual([]);
  });
});

// The gate extracts the way a developer does, so a clean gate means their extract adds no noise.
describe('the extract the gate runs', () => {
  it("is apps/web's i18n:extract: the same wrapper, so the same flags and the same locale", () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../apps/web/package.json', import.meta.url), 'utf8'),
    );
    expect(pkg.scripts['i18n:extract']).toBe('node ../../scripts/i18n-extract.mjs');
    expect(EXTRACT_ARGS).toEqual(['extract', '--clean']);
  });
  it("uses the web config's own format (no override in the gate's scratch config)", () => {
    const gate = readFileSync(new URL('./check-i18n-extract.mjs', import.meta.url), 'utf8');
    expect(gate).not.toMatch(/\bformat:/);
    expect(gate).toMatch(/runExtract\(/);
  });
});

// Spanish sentences that once kept an English word.
describe('the Spanish catalogue', () => {
  const es = parsePo(
    readFileSync(new URL('../apps/web/src/locales/es/messages.po', import.meta.url), 'utf8'),
  );
  it.each([
    '{0, plural, one {# thing in {where}} other {# things in {where}}}',
    '{count, plural, one {Made labels for # thing} other {Made labels for # things}}',
    '{count, plural, one {Made labels for # place} other {Made labels for # places}}',
    '{count, plural, one {Made # blank label} other {Made # blank labels}}',
  ])('%s has no English left', (id) => {
    expect(es.get(id)).toBeTruthy();
    expect(es.get(id)).not.toMatch(/\b(in|for|Made|blank)\b/);
  });
});

// The committed catalogues themselves: no live entry has an empty translation in any
// non-English locale. An empty msgstr would show English in that language's UI.
describe('the committed catalogues', () => {
  for (const locale of ['ar', 'de', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh']) {
    it(`${locale}: every msgstr is written`, () => {
      const url = new URL(`../apps/web/src/locales/${locale}/messages.po`, import.meta.url);
      const entries = parsePo(readFileSync(url, 'utf8'));
      expect(entries.size).toBeGreaterThan(1000);
      const empty = [...entries].filter(([, t]) => t === '').map(([k]) => k);
      expect(empty).toEqual([]);
    });
  }
});
