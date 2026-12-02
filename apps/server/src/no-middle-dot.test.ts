import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// The text the server writes for people (#633): emails, the PDFs and their templates, reminders
// (email, push and the calendar feed), labels, condition reports, exports, the assistant's and the
// MCP server's own words, the claim pack and the seed's account list. Never the middle dot between
// parts: a comma (Arabic "، ", Chinese "，"), or separate items. Tests may hold it as input; these
// files hold none at all, comments included.
const src = import.meta.dirname;
const MIDDLE_DOT = '·';
const TEXT = [
  'mail',
  'reports',
  'notify',
  'reminders',
  'calendar',
  'labels',
  'condition',
  'exports',
  'incidents',
  'seed',
  'assistant',
  'mcp',
];

/** The source files and Typst templates under `dir`, tests left out. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|typ)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** `file:line` for every line holding a middle dot. */
function dots(path: string): string[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .flatMap((line, i) => (line.includes(MIDDLE_DOT) ? [`${relative(src, path)}:${i + 1}`] : []));
}

describe('the middle dot', () => {
  it.each(TEXT)('is nowhere in %s/', (dir) => {
    const found = files(join(src, dir));
    expect(found.length).toBeGreaterThan(0);
    expect(found.flatMap(dots)).toEqual([]);
  });

  it('is in no report template', () => {
    expect(files(join(src, 'reports/template')).some((f) => f.endsWith('.typ'))).toBe(true);
  });
});
