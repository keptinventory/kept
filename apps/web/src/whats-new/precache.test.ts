// @vitest-environment node
/**
 * What's new's pictures and clips (public/whats-new/<version>/) are fetched when the card opens,
 * never precached: a phone that installs Kept doesn't download a release's clips it may never open.
 * vite.config.ts leaves them out of Serwist's glob, and scripts/check-bundle.mjs fails a build that
 * precaches one anyway.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script, without types
import { checkPrecache, OFFLINE_FONTS } from '../../scripts/check-bundle.mjs';

const web = fileURLToPath(new URL('../../', import.meta.url));

const FONTS: string[] = OFFLINE_FONTS.map((font: string) => `${font}a.woff2`);

/** A built dist/ whose service worker precaches `urls`, `fonts` (and index.html). */
function dist(only: string[], fonts = FONTS, catalogues = ['assets/locales/en-a.js']) {
  const urls = [...fonts, ...catalogues, ...only];
  const dir = mkdtempSync(path.join(tmpdir(), 'kept-precache-'));
  const html = '<!doctype html><script type="module" src="/assets/index-a.js"></script>';
  writeFileSync(path.join(dir, 'index.html'), html);
  const md5 = createHash('md5').update(html).digest('hex');
  for (const u of urls) {
    mkdirSync(path.dirname(path.join(dir, u)), { recursive: true });
    writeFileSync(path.join(dir, u), 'x');
  }
  const manifest = [
    `{url:"index.html",revision:"${md5}"}`,
    ...urls.map((u) => `{url:"${u}",revision:null}`),
  ];
  writeFileSync(path.join(dir, 'sw.js'), `self.__SW_MANIFEST=[${manifest.join(',')}];`);
  return dir;
}

describe("What's new media and the precache", () => {
  it('fails a build that precaches a release’s picture or clip', () => {
    const dir = dist(['assets/index-a.js', 'whats-new/1.14.1/furniture.webp']);
    try {
      const { problems } = checkPrecache(dir);
      expect(problems).toEqual([
        "What's new media precached (loaded when the card opens): whats-new/1.14.1/furniture.webp",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes one without them', () => {
    const dir = dist(['assets/index-a.js']);
    try {
      expect(checkPrecache(dir).problems).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is left out of the service worker’s glob', () => {
    const config = readFileSync(path.join(web, 'vite.config.ts'), 'utf8');
    const ignores = config.slice(config.indexOf('globIgnores:'));
    expect(ignores.slice(0, ignores.indexOf(']'))).toContain("'whats-new/**'");
  });
});

describe('the fonts a language needs offline and the precache', () => {
  it('fails a build whose precache lost a Cyrillic weight', () => {
    const missing = 'assets/ibm-plex-sans-cyrillic-500-normal-';
    const dir = dist(
      ['assets/index-a.js'],
      FONTS.filter((f) => !f.startsWith(missing)),
    );
    try {
      expect(checkPrecache(dir).problems).toEqual([
        `font not precached, so it won't read right offline: ${missing}`,
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves Cyrillic out of the service worker’s font ignores, and ignores only what it doesn’t need', () => {
    const config = readFileSync(path.join(web, 'vite.config.ts'), 'utf8');
    const ignores = config.slice(config.indexOf('globIgnores:'));
    expect(ignores.slice(0, ignores.indexOf(']'))).toContain(
      "'assets/ibm-plex-*-{cyrillic-ext,greek}-*.woff2'",
    );
  });
});

describe('the catalogues and the precache', () => {
  it('lists them for the service worker, without counting them', () => {
    const dir = dist(['assets/index-a.js']);
    try {
      // index.html (its own md5 is checked), the fonts and the entry chunk.
      expect(checkPrecache(dir).entries).toBe(FONTS.length + 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails a build whose manifest lost them, or whose names don’t say the language', () => {
    for (const [catalogues, problem] of [
      [[], 'no catalogue in the manifest, so an update can lose the language in use'],
      [
        ['assets/locales/en-a.js', 'assets/locales/messages-a.js'],
        'catalogue precached (not assets/locales/<language>-<hash>.js): assets/locales/messages-a.js',
      ],
    ] as const) {
      const dir = dist(['assets/index-a.js'], FONTS, [...catalogues]);
      try {
        expect(checkPrecache(dir).problems).toEqual([problem]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
