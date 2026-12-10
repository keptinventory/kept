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
// On native Windows, ICU takes its default locale from the OS, not from LC_ALL, so the pin may not
// hold there; Kept's tooling claims macOS and Linux (and WSL) only.
//
//   node scripts/i18n-extract.mjs [more lingui flags, e.g. --config <file>]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

/**
 * The `lingui` bin's script in apps/web's @lingui/cli (its package.json `bin.lingui`), run with
 * node itself rather than through the extensionless node_modules/.bin shim, which needs a shell
 * on Windows. The package's `exports` hide its package.json, so it is found from the main entry.
 */
export function linguiBin() {
  let dir = dirname(createRequire(join(web, 'package.json')).resolve('@lingui/cli'));
  for (;;) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg)) {
      const json = JSON.parse(readFileSync(pkg, 'utf8'));
      if (json.name === '@lingui/cli') {
        const bin = typeof json.bin === 'string' ? json.bin : json.bin?.lingui;
        if (!bin) throw new Error('@lingui/cli names no `lingui` bin');
        return join(dir, bin);
      }
    }
    const up = dirname(dir);
    if (up === dir) throw new Error("@lingui/cli's package.json not found");
    dir = up;
  }
}

/** Runs `lingui extract --clean` in apps/web with the pinned locale; spawnSync's result. */
export function runExtract(extraArgs = [], options = {}) {
  return spawnSync(process.execPath, [linguiBin(), ...EXTRACT_ARGS, ...extraArgs], {
    cwd: web,
    ...options,
    env: extractEnv(options.env),
  });
}

/**
 * True when this module is the script node was started with. Compared as real paths: started
 * through a symlink, argv[1] is the link while import.meta.url is the file it points to.
 */
export function isEntrypoint(moduleUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try {
    return pathToFileURL(realpathSync(argv1)).href === moduleUrl;
  } catch {
    return false;
  }
}

if (isEntrypoint(import.meta.url)) {
  const run = runExtract(process.argv.slice(2), { stdio: 'inherit' });
  if (run.error) {
    console.error(`i18n-extract: ${run.error.message}`);
    process.exit(1);
  }
  process.exit(run.status ?? 1);
}
