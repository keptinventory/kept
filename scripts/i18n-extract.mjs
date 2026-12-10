#!/usr/bin/env node
// `lingui extract --clean` for apps/web, in one fixed locale.
//
// Lingui 6.8.0 sorts each message's `#:` references with `String.prototype.localeCompare` and no
// locale (@lingui/cli dist/api/catalog/extractFromFiles.js), so the order follows the ICU default
// locale, which Node takes from LC_ALL, then LC_MESSAGES, then LANG. Under cs_CZ "ch" sorts after
// "h", under lt_LT "y" sorts right after "i", so the same source wrote different catalogues on
// different machines, and the extract gate (scripts/check-i18n-extract.mjs) failed with no way
// out. This runs the CLI with LC_ALL and LANG pinned to en_US.UTF-8, the collation the committed
// catalogues are written in. LC_COLLATE alone does not move ICU's default; LC_ALL wins over the
// others.
//
// apps/web's `i18n:extract` script runs this, and so does the gate, so both write the same text.
//
//   node scripts/i18n-extract.mjs [more lingui flags, e.g. --config <file>]
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
export const web = join(repo, 'apps/web');

/** The flags every extract passes to `lingui`. */
export const EXTRACT_ARGS = ['extract', '--clean'];

/** The locale the extract runs in (the committed catalogues' collation). */
export const EXTRACT_LOCALE = 'en_US.UTF-8';

/** `env` with the locale variables ICU reads pinned to EXTRACT_LOCALE. */
export function extractEnv(env = process.env) {
  return { ...env, LC_ALL: EXTRACT_LOCALE, LANG: EXTRACT_LOCALE };
}

/** Runs `lingui extract --clean` in apps/web with the pinned locale; spawnSync's result. */
export function runExtract(extraArgs = [], options = {}) {
  return spawnSync(join(web, 'node_modules/.bin/lingui'), [...EXTRACT_ARGS, ...extraArgs], {
    cwd: web,
    ...options,
    env: extractEnv(options.env),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const run = runExtract(process.argv.slice(2), { stdio: 'inherit' });
  if (run.error) {
    console.error(`i18n-extract: ${run.error.message}`);
    process.exit(1);
  }
  process.exit(run.status ?? 1);
}
