/** The separator between a line's parts (#459, #633): a comma, the Arabic comma in Arabic, the
 * fullwidth comma in Chinese, never the middle dot, in the catalogues and in lines built in code. In Arabic the
 * dot also read as the zero beside an Eastern digit (UI step-4 review L1). */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18n } from '@lingui/core';
import { afterEach, describe, expect, it } from 'vitest';
import { activateLocale } from '@/i18n/i18n';
import { makeFormatter, sep, separatorFor } from './format';
import { formatLocale, LOCALES } from './prefs';

const DOT = '·';

afterEach(async () => {
  await activateLocale('en');
});

describe('the separator', () => {
  it('is a comma, and the Arabic comma in Arabic, whatever the digits', () => {
    expect(separatorFor('en')).toBe(', ');
    expect(separatorFor('fr')).toBe(', ');
    expect(separatorFor('ar')).toBe('، ');
    expect(makeFormatter(formatLocale('ar', 'eastern')).sep).toBe('، ');
    expect(makeFormatter(formatLocale('ar', 'western')).sep).toBe('، ');
    expect(makeFormatter('de').sep).toBe(', ');
  });

  it('is the fullwidth comma in Chinese, with no space after it', () => {
    expect(separatorFor('zh')).toBe('，');
    expect(makeFormatter(formatLocale('zh', 'western')).sep).toBe('，');
  });

  it('follows the language being read, for lines built in code', async () => {
    expect(sep()).toBe(', ');
    await activateLocale('ar');
    expect(sep()).toBe('، ');
    await activateLocale('zh');
    expect(sep()).toBe('，');
  });

  it.each(LOCALES)('is in no message in %s', async (locale) => {
    await activateLocale(locale);
    expect(JSON.stringify(Object.values(i18n.messages))).not.toContain(DOT);
  });

  // A dot inside a word or a unit is no separator either: Ukrainian writes a unit with a hyphen
  // ("кВт-год", as the PDFs), never "кВт·год".
  it.each(LOCALES)('is never between two letters in the %s catalogue', (locale) => {
    const po = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), `../locales/${locale}/messages.po`),
      'utf8',
    );
    const glued = po
      .split('\n')
      .filter((line) => line.startsWith('msgstr') && /\p{L}·\p{L}/u.test(line));
    expect(glued).toEqual([]);
  });

  // The label maker's line and a loan's "overdue" name the separator in the message itself (the
  // #606 review): the formatter's, not a translator's.
  const NAMED = [
    'Label maker{separator}QR code, short ID and name',
    'Label maker{separator}short ID large, and the name',
    '{line}{separator}overdue',
  ];
  it.each(LOCALES)('names the separator in the label maker and overdue lines in %s', (locale) => {
    const po = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), `../locales/${locale}/messages.po`),
      'utf8',
    );
    for (const id of NAMED) {
      const at = po.indexOf(`msgid ${JSON.stringify(id)}\nmsgstr `);
      expect(at, id).toBeGreaterThan(-1);
      const msgstr = po.slice(at).split('\n')[1] ?? '';
      expect(msgstr, id).toContain('{separator}');
      expect(msgstr, id).not.toContain(DOT);
    }
  });
});

/**
 * A line built in code never writes the dot, in a catalogue message (`<Trans>`, `t`, `plural`…) or
 * outside one: a message writes a comma, other code `sep()` or the formatter's `sep`, or separate
 * elements. Comments may name it.
 */
describe('lines built in code', () => {
  type Node = { type: string; [key: string]: unknown };
  const { parseSync } = createRequire(import.meta.url)('@babel/core') as {
    parseSync: (code: string, options: object) => { program: Node } | null;
  };
  const src = join(dirname(fileURLToPath(import.meta.url)), '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith('.d.ts'))
        files.push(path);
    }
  };
  walk(src);
  const textOf = (n: Node): string => {
    if (n.type === 'StringLiteral' || n.type === 'JSXText') return n.value as string;
    if (n.type === 'TemplateElement') return (n.value as { raw: string }).raw;
    if (n.type === 'RegExpLiteral') return n.pattern as string;
    return '';
  };

  it('never writes the middle dot', () => {
    const found: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      if (!code.includes(DOT)) continue;
      const ast = parseSync(code, {
        filename: file,
        configFile: false,
        babelrc: false,
        parserOpts: { plugins: ['typescript', 'jsx'] },
      });
      const visit = (node: Node) => {
        if (textOf(node).includes(DOT)) {
          const { line } = (node.loc as { start: { line: number } }).start;
          found.push(`${relative(src, file)}:${line}`);
        }
        for (const [key, child] of Object.entries(node)) {
          if (key === 'loc' || key.endsWith('Comments')) continue;
          for (const c of Array.isArray(child) ? child : [child])
            if (c && typeof (c as Node).type === 'string') visit(c as Node);
        }
      };
      if (ast) visit(ast.program);
    }
    expect(found).toEqual([]);
  });
});
