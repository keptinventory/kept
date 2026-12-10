import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXTRACT_LOCALE, extractEnv, linguiBin } from './i18n-extract.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));

// Lingui sorts `#:` references with a bare localeCompare, which follows the ICU default locale
// (LC_ALL, LC_MESSAGES, LANG). Czech sorts "ch" after "h"; English doesn't.
const SORT = "console.log(JSON.stringify(['h','ch','c','i'].sort((a,b)=>a.localeCompare(b))))";
const sortUnder = (env) =>
  JSON.parse(spawnSync(process.execPath, ['-e', SORT], { env, encoding: 'utf8' }).stdout);
const czech = { ...process.env, LC_ALL: 'cs_CZ.UTF-8', LANG: 'cs_CZ.UTF-8' };

describe('the extract locale', () => {
  it('is pinned to en_US.UTF-8', () => {
    expect(EXTRACT_LOCALE).toBe('en_US.UTF-8');
    expect(extractEnv(czech)).toMatchObject({ LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' });
  });
  it('sorts the way the committed catalogues do on a machine set to Czech', () => {
    // Without the pin, this Node really does sort in Czech (the case the gate failed on).
    expect(sortUnder(czech)).toEqual(['c', 'h', 'ch', 'i']);
    expect(sortUnder(extractEnv(czech))).toEqual(['c', 'ch', 'h', 'i']);
  });
  it('wins over LC_MESSAGES too', () => {
    const env = extractEnv({ ...process.env, LC_MESSAGES: 'cs_CZ.UTF-8', LANG: 'cs_CZ.UTF-8' });
    expect(sortUnder(env)).toEqual(['c', 'ch', 'h', 'i']);
  });
  it('keeps the rest of the environment', () => {
    expect(extractEnv({ PATH: '/bin', X: '1' })).toMatchObject({ PATH: '/bin', X: '1' });
  });
});

describe('the lingui it runs', () => {
  it("is @lingui/cli's own bin script, run with node (no shell shim)", () => {
    const bin = linguiBin();
    expect(bin).toMatch(/@lingui[\\/]cli[\\/]dist[\\/]lingui\.js$/);
    expect(existsSync(bin)).toBe(true);
  });
  it('runs when started through a symlinked path', () => {
    mkdirSync(join(repo, '.tmp'), { recursive: true });
    const dir = mkdtempSync(join(repo, '.tmp/i18n-extract-test-'));
    try {
      const link = join(dir, 'i18n-extract-link.mjs');
      symlinkSync(join(repo, 'scripts/i18n-extract.mjs'), link);
      // --help prints lingui extract's usage and writes nothing; a skipped main() prints nothing.
      const run = spawnSync(process.execPath, [link, '--help'], { encoding: 'utf8' });
      expect(run.status).toBe(0);
      expect(run.stdout).toContain('Usage: lingui-extract');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
