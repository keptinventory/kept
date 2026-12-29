import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { problems, vitestSnapshots, webRolldown } from './check-one-vitest.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const VITE = '8.3.4(@types/node@26.6.3)(esbuild@0.28.2)(jiti@2.7.0)(tsx@4.23.15)(yaml@2.9.1)';
const VITE_DOCS = '8.4.1(@types/node@26.6.3)(esbuild@0.28.2)(jiti@2.7.0)(tsx@4.23.15)(yaml@2.9.1)';

// A lockfile shaped like the real one, cut to what the check reads: the web importer's vite and
// rolldown, both vite snapshots (the docs site's astro brings its own) and the vitest snapshots.
const lock = ({ webRolldownVersion = '1.2.14', viteRolldown = '1.2.14', vitests = [VITE] } = {}) =>
  `lockfileVersion: '9.0'

catalogs:
  default:
    rolldown:
      specifier: 1.2.14
      version: 1.2.14
    vite:
      specifier: 8.3.4
      version: 8.3.4

importers:

  .:
    devDependencies:
      vite:
        specifier: 'catalog:'
        version: ${VITE}

  apps/docs:
    dependencies:
      astro:
        specifier: 7.4.13
        version: 7.4.13(vite@${VITE_DOCS})

  apps/web:
    dependencies:
      react:
        specifier: 19.3.1
        version: 19.3.1
    devDependencies:
      rolldown:
        specifier: 'catalog:'
        version: ${webRolldownVersion}
      vite:
        specifier: 'catalog:'
        version: ${VITE}
      vitest:
        specifier: 5.0.3
        version: 5.0.3(vite@${VITE})

packages:

  rolldown@1.2.14:
    resolution: {integrity: sha512-a}

snapshots:

  rolldown@1.2.14:
    dependencies:
      '@oxc-project/types': 0.154.0

  rolldown@1.3.4:
    dependencies:
      '@oxc-project/types': 0.160.0

  vite@${VITE}:
    dependencies:
      lightningcss: 1.33.0
      rolldown: ${viteRolldown}
      tinyglobby: 0.2.17
    optionalDependencies:
      fsevents: 2.3.3

  vite@${VITE_DOCS}:
    dependencies:
      rolldown: 1.3.4

${vitests.map((v) => `  vitest@5.0.3(vite@${v}):\n    dependencies:\n      vite: ${v}\n`).join('\n')}
  vitefu@1.1.3(vite@${VITE_DOCS}):
    optionalDependencies:
      vite: ${VITE_DOCS}
`;

describe('one vitest, and the web build on vite’s own rolldown', () => {
  it('reads the vitest snapshots and the web app’s two rolldowns', () => {
    expect(vitestSnapshots(lock())).toEqual([`vitest@5.0.3(vite@${VITE})`]);
    expect(webRolldown(lock())).toEqual({ declared: '1.2.14', vite: VITE, viteDepends: '1.2.14' });
  });

  it('passes on a single vitest and a matching rolldown', () => {
    expect(problems(lock())).toEqual([]);
  });

  it('fails on two vitest snapshots (the web tests split across two vitest copies)', () => {
    const found = problems(lock({ vitests: [VITE, VITE_DOCS] }));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('2 vitest snapshots');
    expect(found[0]).toContain(`vitest@5.0.3(vite@${VITE_DOCS})`);
  });

  it('fails when the web app’s rolldown is not the one its vite depends on', () => {
    expect(problems(lock({ webRolldownVersion: '1.3.4' }))).toEqual([
      'apps/web declares rolldown 1.3.4, but its vite 8.3.4 depends on rolldown 1.2.14: set the catalog’s rolldown to 1.2.14',
    ]);
    expect(problems(lock({ viteRolldown: '1.2.19' }))).toEqual([
      'apps/web declares rolldown 1.2.14, but its vite 8.3.4 depends on rolldown 1.2.19: set the catalog’s rolldown to 1.2.19',
    ]);
  });

  it('fails when the web app no longer declares rolldown or vite', () => {
    const noRolldown = lock().replace(
      / {6}rolldown:\n {8}specifier: 'catalog:'\n {8}version: .*\n/,
      '',
    );
    expect(problems(noRolldown)).toEqual([
      'apps/web declares no rolldown: its build plugins would take whichever rolldown pnpm hoists, not its vite’s',
    ]);
    const noVite = lock().replace(
      / {6}vite:\n {8}specifier: 'catalog:'\n {8}version: .*\n(?= {6}vitest)/,
      '',
    );
    expect(problems(noVite)).toEqual(['apps/web declares no vite']);
  });

  it('passes on the repository’s own lockfile', () => {
    expect(problems(readFileSync(path.join(repo, 'pnpm-lock.yaml'), 'utf8'))).toEqual([]);
    const out = execFileSync('node', [path.join(repo, 'scripts/check-one-vitest.mjs')], {
      cwd: repo,
      encoding: 'utf8',
    });
    expect(out).toContain('check-one-vitest');
  });
});
