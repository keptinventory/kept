import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { composeBody } from './release/compose-notes.mjs';
import { partsOf, post } from './release/discord-post.mjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const composer = path.join(scripts, 'release', 'compose-notes.mjs');

// A CHANGELOG section as changelog.mjs writes it, with invented handles.
const section = `## 1.4.0 (2026-10-21)

### Highlights

- **Passkeys in Settings.** Add, rename and remove them (#239).
- **Labels print what you see.** The preview is the sheet.

### Features

- **auth:** passkeys in Settings (#239, closes #226, reported by @talia) (c000004)
- **mail:** a logo in every email (#244) (c000002)

### Fixes

- **labels:** the preview is the print (#246) (c000001)

### Documentation

- **readme:** the chat server (#242) (c000005)

### Behind the scenes

- **e2e:** room for eleven test servers (#245) (c000003)

### Contributors

@bruce, @louis, @talia
`;

// The release record as scripts/release/notes.sh writes it (shortened).
const record = `# Kept 1.4.0

Built 2026-10-21 from commit \`0123456789abcdef0123456789abcdef01234567\` by \`scripts/release.sh\`.

## The image

\`ghcr.io/keptinventory/kept@sha256:aaaa\`, for linux/amd64 and linux/arm64.

| Platform | Manifest |
|---|---|
| linux/amd64 | \`sha256:bbbb\` |

## Verify

\`\`\`sh
cosign verify --key cosign.pub ghcr.io/keptinventory/kept:1.4.0
\`\`\`
`;

const base = {
  version: '1.4.0',
  previous: 'v1.3.0',
  section,
  record,
  migrations: true,
  image: 'ghcr.io/keptinventory/kept',
  mirror: 'docker.io/keptinventory/kept',
  chart: 'oci://ghcr.io/keptinventory/charts/kept',
  repoUrl: 'https://github.com/keptinventory/kept',
};

describe('composeBody', () => {
  const body = composeBody(base);

  it('shows each highlight’s picture, a clip’s still, from the release’s own tag', () => {
    const folder =
      'https://github.com/keptinventory/kept/raw/refs/tags/v1.4.0/apps/web/public/whats-new/1.4.0';
    const withMedia = section
      .replace('(#239).\n', '(#239).\n  <!-- whats-new ![settings](passkeys.mp4) -->\n')
      .replace('is the sheet.\n', 'is the sheet.\n  <!-- whats-new ![labels](sheet.webp) -->\n');
    const page = composeBody({ ...base, section: withMedia });
    expect(page).toContain(
      `(#239).\n\n  <img src="${folder}/passkeys.webp" alt="Passkeys in Settings" width="720">\n\n- **Labels`,
    );
    expect(page).toContain(
      `\n\n  <img src="${folder}/sheet.webp" alt="Labels print what you see" width="720">\n`,
    );
    expect(page).not.toMatch(/<!--|\.mp4/);
    expect(body).not.toContain('<img');
  });

  it('lays the page out in order: highlights, changes, upgrade, contributors, link, record', () => {
    const order = [
      '## Highlights\n',
      "## What's changed\n",
      '<details><summary>Documentation and behind the scenes</summary>',
      '## Upgrade\n',
      '## Contributors\n\n@bruce, @louis, @talia\n',
      '**Full changelog**: https://github.com/keptinventory/kept/compare/v1.3.0...v1.4.0',
      '<details><summary>Image, chart and how to verify</summary>',
    ].map((s) => body.indexOf(s));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body.startsWith('## Highlights\n\n- **Passkeys in Settings.**')).toBe(true);
    expect(body).not.toContain('## 1.4.0');
  });

  it('keeps the user-facing groups open and folds documentation and internal work away', () => {
    const open = body.slice(body.indexOf("## What's changed"), body.indexOf('<details>'));
    expect(open).toContain(
      '### Features\n\n- **auth:** passkeys in Settings (#239, closes #226, reported by @talia)',
    );
    expect(open).toContain('### Fixes\n\n- **labels:** the preview is the print');
    expect(open).not.toContain('readme');
    const folded = body.slice(body.indexOf('<details>'), body.indexOf('</details>'));
    expect(folded).toContain('### Documentation\n\n- **readme:** the chat server');
    expect(folded).toContain('### Behind the scenes\n\n- **e2e:** room for eleven test servers');
  });

  it('says how to upgrade, with both registries and the database changes', () => {
    const upgrade = body.slice(body.indexOf('## Upgrade'), body.indexOf('## Contributors'));
    expect(upgrade).toContain(
      '`ghcr.io/keptinventory/kept:1.4.0` or `docker.io/keptinventory/kept:1.4.0`',
    );
    expect(upgrade).toContain('set `KEPT_IMAGE`');
    expect(upgrade).toContain('`docker compose pull && docker compose up -d`');
    expect(upgrade).toContain('`oci://ghcr.io/keptinventory/charts/kept`, version `1.4.0`');
    expect(upgrade).toMatch(/Database changes:\*\* yes \(migrations run on start;/);
    const none = composeBody({ ...base, migrations: false });
    expect(none).toMatch(/Database changes:\*\* none\./);
    const unmirrored = composeBody({ ...base, mirror: '' });
    expect(unmirrored).not.toContain('docker.io');
  });

  it('holds the whole release record, untouched but its title, in the last fold', () => {
    const fold = body.slice(body.lastIndexOf('<details>'));
    expect(fold).toContain(record.split('\n').slice(1).join('\n').trim());
    expect(fold).not.toContain('# Kept 1.4.0');
    expect(fold.trimEnd().endsWith('</details>')).toBe(true);
  });

  it('leaves out what the section does not have, and says so when nothing user-facing changed', () => {
    const bare = composeBody({
      ...base,
      section: '## 1.4.1 (2026-10-22)\n\nNo user-facing changes.\n',
      version: '1.4.1',
      previous: 'v1.4.0',
    });
    expect(bare).not.toContain('## Highlights');
    expect(bare).not.toContain('## Contributors');
    expect(bare).not.toContain('Documentation and behind the scenes');
    expect(bare).toContain("## What's changed\n\nNo user-facing changes.");
    // The first release has nothing to compare with.
    expect(composeBody({ ...base, previous: '' })).not.toContain('Full changelog');
  });

  it('passes the attribution check', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kept-notes-'));
    try {
      const file = path.join(dir, 'body.md');
      writeFileSync(file, body);
      const r = spawnSync('bash', [path.join(scripts, 'check-attribution.sh'), file], {
        encoding: 'utf8',
      });
      expect(r.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('compose-notes.mjs over a fixture history', () => {
  let dir;
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Fixture',
        GIT_AUTHOR_EMAIL: 'fixture@kept.invalid',
        GIT_COMMITTER_NAME: 'Fixture',
        GIT_COMMITTER_EMAIL: 'fixture@kept.invalid',
      },
    });
  const put = (file, text) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
    git('add', file);
    git('commit', '-q', '-m', `add ${file}`);
  };
  const compose = (...args) =>
    spawnSync(
      'node',
      [composer, '--version', '1.4.0', '--section', 'section.md', '--record', 'record.md', ...args],
      { cwd: dir, encoding: 'utf8' },
    );

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'kept-compose-'));
    git('init', '-q', '-b', 'main');
    writeFileSync(path.join(dir, 'section.md'), section);
    writeFileSync(path.join(dir, 'record.md'), record);
    put('README.md', 'Kept\n');
    git('tag', 'v1.2.0');
    put('apps/server/migrations/0001_things.sql', 'create table t ();\n');
    git('tag', 'v1.3.0');
    put('apps/server/migrations/meta/_journal.json', '{}\n');
    put('README.md', 'Kept, again\n');
    git('tag', 'v1.4.0');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('says the database changes when a migration was added between the tags', () => {
    const r = compose('--from', 'v1.2.0', '--to', 'v1.3.0');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Database changes:\*\* yes/);
    expect(r.stdout).toContain('compare/v1.2.0...v1.4.0');
  });

  it('says none when only migration metadata or other files changed', () => {
    const r = compose('--from', 'v1.3.0', '--to', 'v1.4.0');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Database changes:\*\* none/);
  });

  it('writes the body to --out', () => {
    const r = compose('--from', 'v1.3.0', '--to', 'v1.4.0', '--out', 'body.md');
    expect(r.status).toBe(0);
    expect(readFileSync(path.join(dir, 'body.md'), 'utf8')).toMatch(/^## Highlights\n/);
  });
});

describe('the Discord post', () => {
  const release = {
    name: 'Kept 1.4.0',
    url: 'https://github.com/keptinventory/kept/releases/tag/v1.4.0',
    isPrerelease: false,
  };
  const changelog = (body) =>
    `# Changelog\n\n## 1.4.0 (2026-10-21)\n\n${body}\n## 1.3.0 (2026-10-20)\n\n### Highlights\n\n- **Older.** Not this one.\n`;
  const highlights = changelog(`### Highlights

- **Passkeys in Settings.** Add, rename and remove them (#239, thanks @talia). And more words here.
  <!-- whats-new ![settings](passkeys.mp4) -->
- **Labels print what you see.** The preview is the sheet.
  <!-- whats-new ![labels](sheet.webp) -->
- **Smaller things and fixes.** A fuel fill can be edited (#740). Dates show the year (#1, #2).

### Features

- **auth:** passkeys in Settings (#239) (c000004)
`);
  const build = (over = {}) =>
    post({
      version: '1.4.0',
      changelog: highlights,
      release,
      role: '42',
      usable: () => true,
      ...over,
    });
  const card = (p) => p.message.components[1].components;
  const words = (p) =>
    card(p)
      .filter((c) => c.type === 10)
      .map((c) => c.content);

  it('is a title and a sentence for each highlight, its media under it, and the link', () => {
    const p = build();
    expect(card(p)).toEqual([
      { type: 10, content: `# [Kept 1.4.0](${release.url})` },
      { type: 14 },
      { type: 10, content: '## Passkeys in Settings\nAdd, rename and remove them.' },
      {
        type: 12,
        items: [
          { media: { url: 'attachment://passkeys.mp4' }, description: 'Passkeys in Settings' },
        ],
      },
      { type: 14 },
      { type: 10, content: '## Labels print what you see\nThe preview is the sheet.' },
      {
        type: 12,
        items: [
          { media: { url: 'attachment://sheet.webp' }, description: 'Labels print what you see' },
        ],
      },
      { type: 14 },
      {
        type: 10,
        content: '## Smaller things and fixes\n- A fuel fill can be edited\n- Dates show the year',
      },
      { type: 14 },
      { type: 10, content: `[Full release notes](${release.url})` },
    ]);
    expect(p.files).toEqual(['passkeys.mp4', 'sheet.webp']);
    expect(p.message.attachments).toEqual([
      { id: 0, filename: 'passkeys.mp4' },
      { id: 1, filename: 'sheet.webp' },
    ]);
    // Discord refuses a message of components that also has these.
    expect(p.message).not.toHaveProperty('content');
    expect(p.message).not.toHaveProperty('embeds');
    expect(p.message.flags).toBe(32768);
  });

  it('pings the role for a final release and nobody for a prerelease', () => {
    const final = build().message;
    expect(final.components[0].content).toBe('<@&42> a new Kept release is out!');
    expect(final.allowed_mentions).toEqual({ parse: [], roles: ['42'] });
    const pre = build({ release: { ...release, isPrerelease: true } }).message;
    expect(pre.components[0].content).not.toContain('<@');
    expect(pre.allowed_mentions).toEqual({ parse: [], roles: [] });
  });

  it('has a prerelease’s own words', () => {
    const early = highlights.replace('## 1.4.0 ', '## 1.4.0-rc.1 ');
    expect(partsOf(early, '1.4.0-rc.1')).toEqual(partsOf(highlights, '1.4.0'));
    expect(partsOf(early, '1.4.0-rc.1')).not.toEqual([]);
  });

  it('leaves out a file it cannot send, and names none', () => {
    const p = build({ usable: (f) => f === 'sheet.webp' });
    expect(p.files).toEqual(['sheet.webp']);
    expect(JSON.stringify(p.message)).not.toContain('passkeys.mp4');
    const none = build({ usable: () => false }).message;
    expect(none).not.toHaveProperty('attachments');
    expect(JSON.stringify(none)).not.toContain('attachment://');
  });

  it('lists what changed when the release has no highlights, without the internal work', () => {
    const p = build({
      changelog: changelog(section.replace(/^## 1\.4[\s\S]*?(?=### F)/, '')),
    });
    expect(words(p).slice(1, -1)).toEqual([
      '## Features\n- **auth:** passkeys in Settings\n- **mail:** a logo in every email',
      '## Fixes\n- **labels:** the preview is the print',
    ]);
  });

  it('stays inside what Discord takes, however long the release', () => {
    const p = build({
      changelog: changelog(
        `### Highlights\n\n${Array.from({ length: 30 }, (_, i) => `- **Thing ${i}.** ${'words '.repeat(120)}end.\n  <!-- whats-new ![a](f${i}.webp) -->`).join('\n')}\n`,
      ),
    });
    const all = p.message.components.flatMap((c) => [c, ...(c.components ?? [])]);
    expect(all.length).toBeLessThanOrEqual(40);
    expect(p.files.length).toBeLessThanOrEqual(10);
    expect(all.reduce((n, c) => n + (c.content?.length ?? 0), 0)).toBeLessThanOrEqual(4000);
    expect(words(p).at(-1)).toContain('Full release notes');
  });

  it('is only the link when the changelog has no such version', () => {
    expect(words(build({ version: '9.9.9' }))).toHaveLength(2);
  });

  it('makes a post of every release in the changelog, at most one line a highlight', () => {
    const real = readFileSync(path.join(scripts, '..', 'CHANGELOG.md'), 'utf8');
    const versions = [...real.matchAll(/^## (\d+\.\d+\.\d+) /gm)].map((m) => m[1]);
    expect(versions.length).toBeGreaterThan(10);
    for (const version of versions) {
      const text = partsOf(real, version)
        .map((p) => p.words)
        .join('\n');
      expect(text, version).not.toMatch(/<!--|!\[|\(#\d|closes #/);
    }
  });
});

// discord.yml's last step, run as the workflow runs it, with a curl that answers what a test says.
describe("discord.yml's posting step", () => {
  const workflow = readFileSync(path.join(scripts, '..', '.github/workflows/discord.yml'), 'utf8');
  const step = workflow
    .slice(workflow.indexOf('- name: Post the release to Discord'))
    .split('        run: |\n')[1]
    ?.replace(/^ {10}/gm, '');
  const run = (
    statuses,
    { files = ['a.mp4', 'b.webp'], webhook = 'https://hook.invalid/x' } = {},
  ) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kept-discord-'));
    try {
      mkdirSync(path.join(dir, 'post'));
      mkdirSync(path.join(dir, 'bin'));
      writeFileSync(path.join(dir, 'post/files.txt'), files.map((f) => `tag/${f}\n`).join(''));
      writeFileSync(path.join(dir, 'statuses'), statuses.map((s) => `${s}\n`).join(''));
      writeFileSync(
        path.join(dir, 'bin/curl'),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >>calls
echo '{"message":"the reason"}' >answer.json
head -n "$(wc -l <calls)" statuses | tail -n 1 | tr -d '\\n'
`,
      );
      chmodSync(path.join(dir, 'bin/curl'), 0o755);
      writeFileSync(path.join(dir, 'bin/sleep'), '#!/bin/sh\n', { mode: 0o755 });
      const r = spawnSync('bash', ['-e', '-c', step], {
        cwd: dir,
        encoding: 'utf8',
        env: { PATH: `${dir}/bin:${process.env.PATH}`, WEBHOOK: webhook, TAG: 'v1.4.0' },
      });
      const calls = path.join(dir, 'calls');
      return {
        status: r.status,
        out: r.stdout + r.stderr,
        calls: existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [],
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('sends the card with its files, numbered as the message names them', () => {
    const r = run([200]);
    expect(r).toMatchObject({ status: 0, out: 'posted v1.4.0\n' });
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]).toContain('payload_json=<post/post.json;type=application/json');
    expect(r.calls[0]).toContain('-F files[0]=@tag/a.mp4 -F files[1]=@tag/b.webp');
    expect(r.calls[0]).toContain('?wait=true&with_components=true');
  });

  it('sends the words alone when Discord refuses the files', () => {
    const r = run([413, 200]);
    expect(r.status).toBe(0);
    expect(r.calls).toHaveLength(2);
    expect(r.calls[1]).toContain('post/text.json');
    expect(r.calls[1]).not.toContain('files[');
    expect(r.out).toContain('::warning::Discord answered 413');
  });

  it('fails, and never posts twice, when it cannot know whether the post went out', () => {
    const r = run([502, 200]);
    expect(r.status).toBe(1);
    expect(r.calls).toHaveLength(1);
    expect(run([400, 400]).status).toBe(1);
    expect(run([400], { files: [] })).toMatchObject({ status: 1, calls: [expect.any(String)] });
    // curl would send a timeout or a 5xx again by itself.
    expect(r.calls[0]).not.toContain('--retry');
  });

  it('sends the same post again when Discord says to slow down: it took nothing', () => {
    const r = run([429, 429, 200]);
    expect(r).toMatchObject({ status: 0, out: 'posted v1.4.0\n' });
    expect(r.calls).toHaveLength(3);
    expect(new Set(r.calls).size).toBe(1);
  });

  it('posts nothing without the webhook, and never prints it', () => {
    expect(run([200], { webhook: '' })).toMatchObject({ status: 0, calls: [] });
    expect(run([400, 400]).out).not.toContain('hook.invalid');
  });
});
