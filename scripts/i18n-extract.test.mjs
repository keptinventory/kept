import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { EXTRACT_LOCALE, extractEnv } from './i18n-extract.mjs';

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
