// @vitest-environment node
/**
 * What's new in Kept, at build time: a release's Highlights bullets from CHANGELOG.md (written by
 * scripts/changelog.mjs from .tmp/notes/highlights-X.Y.Z.md), for the version the app is built
 * as, through the `virtual:kept-whats-new` module (whats-new-plugin.ts). Bullets only, as plain
 * text with **bold** kept; links and code marks become their words.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHATS_NEW_PREFIX as SHARED_PREFIX } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { whatsNewPlugin } from '../../whats-new-plugin';
import {
  cardLine,
  cardOf,
  changelogVersions,
  compareVersions,
  earlierReleases,
  headingVersion,
  highlightEntries,
  highlightsOf,
  isListed,
  isReleaseVersion,
  mediaLine,
  missedSince,
  newerSeen,
  previousVersion,
  releaseBeyond,
  releaseNotesUrl,
  slideText,
  WHATS_NEW_PREFIX,
} from './highlights';

const CHANGELOG = fileURLToPath(new URL('../../../../CHANGELOG.md', import.meta.url));

const SAMPLE = `# Changelog

## 2.1.0 (2026-11-02)

### Highlights

- **Shelves.** A [shelf](https://example.org/x) has a \`code\` now (#12).
- **Small fixes.** Two of them.

Some words between that are not a bullet.

### Other

- Not a highlight (#13) (abc1234)

## 2.0.9 (2026-11-01)

### Other

- No highlights in this one (#11) (def5678)

## 2.0.8 (2026-10-30)

### Highlights

- **Older.** Not 2.1.0's.
`;

describe('highlightsOf', () => {
  it('takes the version’s Highlights bullets, plain text with bold kept', () => {
    expect(highlightsOf(SAMPLE, '2.1.0')).toEqual([
      '**Shelves.** A shelf has a code now (#12).',
      '**Small fixes.** Two of them.',
    ]);
    expect(highlightsOf(SAMPLE, '2.0.8')).toEqual(["**Older.** Not 2.1.0's."]);
  });

  it('has none for a version without Highlights, or one not in the changelog', () => {
    expect(highlightsOf(SAMPLE, '2.0.9')).toEqual([]);
    expect(highlightsOf(SAMPLE, '9.9.9')).toEqual([]);
    expect(highlightsOf(SAMPLE, '0.0.0-dev')).toEqual([]);
    // "2.1" is not "2.1.0".
    expect(highlightsOf(SAMPLE, '2.1')).toEqual([]);
  });

  it('reads the real CHANGELOG.md: 1.14.0’s seven, 1.13.0’s bullets but not its table', () => {
    const changelog = readFileSync(CHANGELOG, 'utf8');
    const v14 = highlightsOf(changelog, '1.14.0');
    expect(v14).toHaveLength(7);
    expect(v14[0]).toMatch(/^\*\*Graph view\.\*\* /);
    const v13 = highlightsOf(changelog, '1.13.0');
    expect(v13.length).toBeGreaterThan(0);
    for (const line of v13) expect(line).not.toMatch(/^\||\|$/);
  });
});

describe('cardLine', () => {
  it('keeps a highlight to its lead and first sentence, without issue numbers', () => {
    expect(
      cardLine(
        "**Graph view.** A location's floors as a graph, in 2D or 3D. Pick a node for its card (#207).",
      ),
    ).toBe("**Graph view.** A location's floors as a graph, in 2D or 3D.");
    expect(cardLine('**Move a room.** Drag it, and it moves (#301, #330).')).toBe(
      '**Move a room.** Drag it, and it moves.',
    );
    // A version number or "e.g." is not the end of a sentence.
    expect(cardLine('**Security.** better-auth 1.7.13 fixes it. Update soon.')).toBe(
      '**Security.** better-auth 1.7.13 fixes it.',
    );
    expect(cardLine('No lead. Second sentence.')).toBe('No lead.');
  });
});

/** The virtual module's code → its value. */
const releaseOf = (code: unknown) =>
  JSON.parse(
    String(code)
      .replace(/^export default /, '')
      .replace(/;\s*$/, ''),
  );

/** One of the plugin's two modules: the host's (`virtual:kept-whats-new`) or the card's. */
const moduleOf = async (plugin: ReturnType<typeof whatsNewPlugin>, id: string) =>
  releaseOf(await plugin.load(String(plugin.resolveId(id))));

/** Both modules as one value: the host's version, listed and fixesOnly, the card's words. */
const loadOf = async (plugin: ReturnType<typeof whatsNewPlugin>) => ({
  ...(await moduleOf(plugin, 'virtual:kept-whats-new')),
  ...(await moduleOf(plugin, 'virtual:kept-whats-new/card')),
});

describe('media lines', () => {
  it('reads `![icon](file)`, bare or in the changelog’s comment', () => {
    expect(mediaLine('  ![places](furniture.mp4)')).toEqual({
      icon: 'places',
      file: 'furniture.mp4',
    });
    expect(mediaLine('  <!-- whats-new ![](homebox.webp) -->')).toEqual({
      icon: null,
      file: 'homebox.webp',
    });
    expect(mediaLine('- **A bullet.** with ![x](y.webp) inside')).toBeNull();
    expect(mediaLine('![](../escape.webp)')).toBeNull();
    expect(mediaLine('![](clip.gif)')).toBeNull();
  });

  it('gives each highlight the media named under it, and none when nothing is', () => {
    const changelog = `## 3.0.0 (2026-12-01)

### Highlights

- **Shelves.** A shelf has a code now (#12).
  <!-- whats-new ![places](shelves.mp4) -->
- **Paperwork.** Linked documents sit with your files.
  ![paperwork](paperwork.webp)
- **Small fixes.** Two of them.

### Other

- x (abc1234)
`;
    expect(highlightEntries(changelog, '3.0.0')).toEqual([
      { text: '**Shelves.** A shelf has a code now (#12).', icon: 'places', file: 'shelves.mp4' },
      {
        text: '**Paperwork.** Linked documents sit with your files.',
        icon: 'paperwork',
        file: 'paperwork.webp',
      },
      { text: '**Small fixes.** Two of them.', icon: null, file: null },
    ]);
    // The old reader still sees the bullets alone.
    expect(highlightsOf(changelog, '3.0.0')).toHaveLength(3);
  });

  it('makes a slide’s bold title and its one plain line', () => {
    expect(
      slideText('**Furniture with compartments.** A bookcase in one step. With Undo (#238).'),
    ).toEqual({ title: 'Furniture with compartments', line: 'A bookcase in one step.' });
    expect(slideText('No lead here. Second.')).toEqual({ title: 'No lead here.', line: '' });
  });
});

describe('the virtual module', () => {
  /** A changelog and a public/whats-new folder for 3.0.0, in a scratch directory. */
  function fixture() {
    const dir = mkdtempSync(path.join(tmpdir(), 'kept-whats-new-'));
    const changelog = path.join(dir, 'CHANGELOG.md');
    writeFileSync(
      changelog,
      `# Changelog

## 3.0.0 (2026-12-01)

### Highlights

- **Shelves.** A shelf has a code now (#12). More words.
  <!-- whats-new ![places](shelves.mp4) -->
- **Paperwork.** Linked documents sit with your files.
  <!-- whats-new ![paperwork](paperwork.webp) -->
- **Gone.** Its clip was never recorded.
  <!-- whats-new ![](missing.mp4) -->
- **Small fixes.** Two of them.

## 2.9.0 (2026-11-01)

### Highlights

- **Older.** Not this one.
`,
    );
    const media = path.join(dir, 'whats-new');
    mkdirSync(path.join(media, '3.0.0'), { recursive: true });
    mkdirSync(path.join(media, '2.9.0'), { recursive: true });
    for (const f of ['shelves.mp4', 'shelves.webm', 'shelves.webp', 'paperwork.webp'])
      writeFileSync(path.join(media, '3.0.0', f), 'x');
    writeFileSync(path.join(media, '2.9.0', 'older.webp'), 'x');
    writeFileSync(
      path.join(media, '3.0.0', 'media.json'),
      JSON.stringify({
        'shelves.mp4': { width: 960, height: 600, poster: 'shelves.webp', webm: 'shelves.webm' },
        'paperwork.webp': { width: 960, height: 600 },
        'missing.mp4': { width: 960, height: 600, poster: 'missing.webp' },
      }),
    );
    return { dir, changelog, media };
  }

  it('holds only the built version’s slides: title, line, icon and its media', async () => {
    const { dir, changelog, media } = fixture();
    try {
      const release = await loadOf(whatsNewPlugin({ version: '3.0.0', changelog, media }));
      expect(release.slides).toEqual([
        {
          title: 'Shelves',
          line: 'A shelf has a code now.',
          icon: 'places',
          media: {
            kind: 'video',
            src: 'whats-new/3.0.0/shelves.mp4',
            webm: 'whats-new/3.0.0/shelves.webm',
            poster: 'whats-new/3.0.0/shelves.webp',
            width: 960,
            height: 600,
          },
        },
        {
          title: 'Paperwork',
          line: 'Linked documents sit with your files.',
          icon: 'paperwork',
          media: {
            kind: 'image',
            src: 'whats-new/3.0.0/paperwork.webp',
            width: 960,
            height: 600,
          },
        },
        // Named, but no file in the folder: the slide keeps its words and shows its icon.
        { title: 'Gone', line: 'Its clip was never recorded.', icon: null, media: null },
        { title: 'Small fixes', line: 'Two of them.', icon: null, media: null },
      ]);
      expect(release.version).toBe('3.0.0');
      // The release before it rides along as words and an icon, for someone who missed it.
      expect(release.earlier).toEqual([
        { version: '2.9.0', highlights: [{ title: 'Older', line: 'Not this one.', icon: null }] },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ships only this version’s media folder in a build', async () => {
    const { dir, changelog, media } = fixture();
    const out = path.join(dir, 'dist');
    const built = (v: string) => existsSync(path.join(out, 'whats-new', v));
    const make = () => {
      mkdirSync(path.join(out, 'whats-new', '3.0.0'), { recursive: true });
      mkdirSync(path.join(out, 'whats-new', '2.9.0'), { recursive: true });
    };
    try {
      make();
      const plugin = whatsNewPlugin({ version: '3.0.0', changelog, media });
      plugin.configResolved({ command: 'build', root: dir, build: { outDir: 'dist' } });
      plugin.closeBundle();
      expect(built('3.0.0')).toBe(true);
      expect(built('2.9.0')).toBe(false);
      // A development build ships none.
      const dev = whatsNewPlugin({ version: '0.0.0-dev', changelog, media });
      dev.configResolved({ command: 'build', root: dir, build: { outDir: 'dist' } });
      dev.closeBundle();
      expect(existsSync(path.join(out, 'whats-new'))).toBe(false);
      // The dev server and vitest build nothing: an earlier build's output stays as it is.
      make();
      const serve = whatsNewPlugin({ version: '0.0.0-dev', changelog, media });
      serve.configResolved({ command: 'serve', root: dir, build: { outDir: 'dist' } });
      serve.closeBundle();
      expect(built('3.0.0')).toBe(true);
      expect(built('2.9.0')).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails a release build whose highlight names media the folder doesn’t have', async () => {
    const { dir, changelog, media } = fixture();
    try {
      const strict = whatsNewPlugin({ version: '3.0.0', changelog, media, strict: true });
      strict.configResolved({ command: 'build', root: dir, build: { outDir: 'dist' } });
      await expect(async () =>
        strict.load(String(strict.resolveId('virtual:kept-whats-new/card'))),
      ).rejects.toThrow(/missing\.mp4/);
      // The dev server, a demo or a test build keeps the words and the icon.
      const serve = whatsNewPlugin({ version: '3.0.0', changelog, media, strict: true });
      serve.configResolved({ command: 'serve', root: dir, build: { outDir: 'dist' } });
      expect((await loadOf(serve)).slides[2].media).toBeNull();
      const lenient = whatsNewPlugin({ version: '3.0.0', changelog, media });
      lenient.configResolved({ command: 'build', root: dir, build: { outDir: 'dist' } });
      expect((await loadOf(lenient)).slides[2].media).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads the real CHANGELOG.md: 1.14.1’s seven slides, released without media', async () => {
    const release = await loadOf(whatsNewPlugin({ version: '1.14.1', changelog: CHANGELOG }));
    expect(release.version).toBe('1.14.1');
    expect(release.slides).toHaveLength(7);
    expect(release.slides[0].title).toBe('Furniture with compartments');
    for (const slide of release.slides) expect(slide.media, slide.title).toBeNull();
    // Nothing of other releases rides along in the slides: 1.14.0's are under `earlier`, as words.
    expect(JSON.stringify(release.slides)).not.toContain('Graph view');
    expect(release.earlier[0].version).toBe('1.14.0');
    expect(release.earlier[0].highlights[0].title).toBe('Graph view');
  });

  it('builds a changelog it can’t read with no slides, never a failed build', async () => {
    // A directory where the file should be: it exists, but reading it throws (EISDIR).
    const dir = mkdtempSync(path.join(tmpdir(), 'kept-whats-new-'));
    try {
      expect(await loadOf(whatsNewPlugin({ version: '1.14.0', changelog: dir }))).toEqual({
        version: '1.14.0',
        listed: false,
        fixesOnly: false,
        slides: [],
        earlier: [],
        beyond: null,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('builds a development version with no slides, and a missing changelog with none', async () => {
    expect(await loadOf(whatsNewPlugin({ version: '0.0.0-dev', changelog: CHANGELOG }))).toEqual({
      version: '0.0.0-dev',
      listed: false,
      fixesOnly: false,
      slides: [],
      earlier: [],
      beyond: null,
    });
    const none = whatsNewPlugin({ version: '1.14.0', changelog: '/nowhere/CHANGELOG.md' });
    expect((await loadOf(none)).slides).toEqual([]);
    expect((await loadOf(none)).earlier).toEqual([]);
    expect((await loadOf(none)).listed).toBe(false);
    expect(none.resolveId('something-else')).toBeNull();
  });

  it('marks a version without its own section unlisted: an image built before it has no card', async () => {
    const host = (version: string) =>
      moduleOf(whatsNewPlugin({ version, changelog: CHANGELOG }), 'virtual:kept-whats-new');
    // The host's module is only these three facts: no slides ride in the app shell.
    expect(await host('1.14.8')).toEqual({ version: '1.14.8', listed: true, fixesOnly: false });
    const unlisted = await host('1.99.0');
    expect(unlisted).toEqual({ version: '1.99.0', listed: false, fixesOnly: false });
    expect(cardOf(unlisted)).toBeNull();
    expect(cardOf(await host('1.14.8'))).toEqual({ version: '1.14.8', fixesOnly: false });
    expect(cardOf({ version: '0.0.0-dev', listed: true, fixesOnly: false })).toBeNull();
  });

  it('marks a listed release without Highlights fixes only', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kept-whats-new-'));
    const changelog = path.join(dir, 'CHANGELOG.md');
    writeFileSync(changelog, '## 3.0.1 (2026-12-02)\n\n### Fixes\n\n- one (abc1234)\n');
    try {
      const plugin = whatsNewPlugin({ version: '3.0.1', changelog });
      expect(await moduleOf(plugin, 'virtual:kept-whats-new')).toEqual({
        version: '3.0.1',
        listed: true,
        fixesOnly: true,
      });
      expect((await moduleOf(plugin, 'virtual:kept-whats-new/card')).slides).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the releases before this one', () => {
  const MANY = `# Changelog

## 2.0.0 (2026-12-09)

### Highlights

- **Now.** This one (#9).
  <!-- whats-new ![places](now.mp4) -->

## 1.9.0 (2026-12-08)

### Fixes

- only fixes (abc1234)

## 1.8.0 (2026-12-07)

### Highlights

- **Shelves.** A shelf has a code now (#12). More words.
  <!-- whats-new ![places](shelves.mp4) -->
- **Paperwork.** Linked documents sit with your files.

## 1.7.0 (2026-12-06)

### Highlights

- **Seven.** Seventh.

## 1.6.0 (2026-12-05)

### Highlights

- **Six.** Sixth.

## 1.5.0 (2026-12-04)

### Highlights

- **Five.** Fifth.

## 1.4.0 (2026-12-03)

### Highlights

- **Four.** Fourth.

## 1.3.0 (2026-12-02)

### Highlights

- **Three.** Too old to ride along.
`;

  it('are the last six before the version, newest first: titles, lines and icons, never media', () => {
    const earlier = earlierReleases(MANY, '2.0.0');
    expect(earlier.map((r) => r.version)).toEqual([
      '1.9.0',
      '1.8.0',
      '1.7.0',
      '1.6.0',
      '1.5.0',
      '1.4.0',
    ]);
    // A release without Highlights is there with none: fixes and small improvements.
    expect(earlier[0]).toEqual({ version: '1.9.0', highlights: [] });
    expect(earlier[1]).toEqual({
      version: '1.8.0',
      highlights: [
        { title: 'Shelves', line: 'A shelf has a code now.', icon: 'places' },
        { title: 'Paperwork', line: 'Linked documents sit with your files.', icon: null },
      ],
    });
    expect(JSON.stringify(earlier)).not.toContain('mp4');
    expect(earlierReleases(MANY, '2.0.0', 2).map((r) => r.version)).toEqual(['1.9.0', '1.8.0']);
  });

  it('name the release beyond the six, when there is one', () => {
    expect(releaseBeyond(MANY, '2.0.0')).toBe('1.3.0');
    expect(releaseBeyond(MANY, '1.9.0')).toBeNull();
    expect(releaseBeyond(MANY, '2.0.0', 2)).toBe('1.7.0');
  });

  it('read a heading with trailing spaces the same way everywhere', () => {
    const spaced =
      '## 4.0.0 (2026-12-10)   \n\n### Highlights\n\n- **Spaced.** Out.\n\n## 3.9.0  \n\n### Highlights\n\n- **Bare.** Heading.\n';
    expect(headingVersion('## 4.0.0 (2026-12-10)   ')).toBe('4.0.0');
    expect(headingVersion('## 3.9.0  ')).toBe('3.9.0');
    expect(headingVersion('## 3.9')).toBeNull();
    expect(headingVersion('### 3.9.0')).toBeNull();
    expect(changelogVersions(spaced)).toEqual(['4.0.0', '3.9.0']);
    expect(highlightsOf(spaced, '4.0.0')).toEqual(['**Spaced.** Out.']);
    expect(highlightsOf(spaced, '3.9.0')).toEqual(['**Bare.** Heading.']);
    expect(isListed(spaced, '3.9.0')).toBe(true);
  });

  it('reads a prerelease’s own section, and lists only finished releases', () => {
    const pre =
      '## 4.0.0-rc.1 (2026-12-10)\n\n### Highlights\n\n- **Early.** Try it.\n\n## 3.9.0\n\n### Highlights\n\n- **Bare.** Heading.\n';
    expect(highlightsOf(pre, '4.0.0-rc.1')).toEqual(['**Early.** Try it.']);
    expect(highlightsOf(pre, '4.0.0')).toEqual([]);
    expect(highlightsOf(pre, '3.9.0')).toEqual(['**Bare.** Heading.']);
    expect(changelogVersions(pre)).toEqual(['3.9.0']);
  });

  it('for a version not in the changelog yet, are the releases older than it', () => {
    expect(earlierReleases(MANY, '2.0.1').map((r) => r.version)[0]).toBe('2.0.0');
    expect(earlierReleases(MANY, '1.7.5').map((r) => r.version)).toEqual([
      '1.7.0',
      '1.6.0',
      '1.5.0',
      '1.4.0',
      '1.3.0',
    ]);
    expect(earlierReleases(MANY, '0.0.0-dev')).toEqual([]);
    expect(earlierReleases(MANY, '1.0.0')).toEqual([]);
  });

  it('are in the virtual module, from the real CHANGELOG.md: 1.14.8’s six before it', async () => {
    const release = await loadOf(whatsNewPlugin({ version: '1.14.8', changelog: CHANGELOG }));
    expect(release.earlier.map((r: { version: string }) => r.version)).toEqual([
      '1.14.7',
      '1.14.6',
      '1.14.5',
      '1.14.4',
      '1.14.3',
      '1.14.2',
    ]);
    expect(release.earlier[0].highlights[0].title).toBe('Home Assistant in one click');
    // And the release beyond them, for someone who came from before 1.14.2.
    expect(release.beyond).toBe('1.14.1');
    // Older releases' media stay out: their icons only.
    expect(JSON.stringify(release.earlier)).not.toMatch(/\.(mp4|webp|webm)/);
  });
});

describe('the version a person came from', () => {
  it('compares release versions by their numbers', () => {
    expect(compareVersions('1.14.10', '1.14.9')).toBeGreaterThan(0);
    expect(compareVersions('1.9.0', '1.14.0')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
  });

  it('is the highest earlier version among their whats_new hints', () => {
    const keys = [
      'help.tours.basics',
      'whats_new.1.14.6',
      'whats_new.1.14.8',
      'whats_new.1.14.7',
      // This version's own row, a later one (a downgrade) and a development build don't count.
      'whats_new.1.14.9',
      'whats_new.1.15.0',
      'whats_new.0.0.0-dev',
    ];
    expect(previousVersion(keys, '1.14.9')).toBe('1.14.8');
    expect(previousVersion(['whats_new.1.9.0', 'whats_new.1.14.0'], '1.14.1')).toBe('1.14.0');
  });

  it('reads the same key as the server stores', () => {
    expect(WHATS_NEW_PREFIX).toBe(SHARED_PREFIX);
  });

  it('knows a build older than a version the person already saw (a rollback)', () => {
    expect(newerSeen(['whats_new.1.14.9', 'help.tours.basics'], '1.14.8')).toBe(true);
    expect(newerSeen(['whats_new.1.14.8', 'whats_new.1.14.7'], '1.14.8')).toBe(false);
    expect(newerSeen(['whats_new.0.0.0-dev'], '1.14.8')).toBe(false);
  });

  it('is unknown with no earlier whats_new hint', () => {
    expect(previousVersion([], '1.14.9')).toBeNull();
    expect(previousVersion(['help.tours.basics', 'whats_new.1.14.9'], '1.14.9')).toBeNull();
  });

  it('gives the releases missed since then, oldest first', () => {
    const earlier = [
      { version: '1.14.8', highlights: [] },
      { version: '1.14.7', highlights: [] },
      { version: '1.14.6', highlights: [] },
    ];
    expect(missedSince(earlier, '1.14.6').map((r) => r.version)).toEqual(['1.14.7', '1.14.8']);
    expect(missedSince(earlier, '1.14.8')).toEqual([]);
    // From before the oldest the build knows: all it has.
    expect(missedSince(earlier, '1.13.0').map((r) => r.version)).toEqual([
      '1.14.6',
      '1.14.7',
      '1.14.8',
    ]);
    expect(missedSince(earlier, null)).toEqual([]);
  });
});

describe('helpers', () => {
  it('knows a release version and its notes on GitHub (tags are vX.Y.Z)', () => {
    expect(isReleaseVersion('1.14.1')).toBe(true);
    expect(isReleaseVersion('0.0.0-dev')).toBe(false);
    expect(isReleaseVersion('1.14')).toBe(false);
    expect(releaseNotesUrl('1.14.1')).toBe(
      'https://github.com/keptinventory/kept/releases/tag/v1.14.1',
    );
  });
});
