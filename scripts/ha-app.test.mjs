import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bumpChangelog, bumpConfig } from './release/ha-app.mjs';

// The release PR bumps the Home Assistant app's version with Kept's (D272): the app's version is
// always Kept's, and its changelog names each release's highlights.

const ROOT_CHANGELOG = `# Changelog

## 1.15.0 (2026-11-02)

### Highlights

- **Kept in Home Assistant.** Install it from Settings → Apps.
- **Faster search.** Results while you type (#400).

### Features

- **web:** a thing (#1)

## 1.14.1 (2026-10-28)

### Highlights

- **Older.** Not this one.
`;

describe('bumpConfig()', () => {
  it('sets the version line and nothing else', () => {
    const yaml = '# a comment\nname: Kept\nversion: "1.14.1"\nslug: kept\n';
    expect(bumpConfig(yaml, '1.15.0')).toBe(
      '# a comment\nname: Kept\nversion: "1.15.0"\nslug: kept\n',
    );
  });

  it('refuses a config with no version line, or a version that is not X.Y.Z', () => {
    expect(() => bumpConfig('name: Kept\n', '1.15.0')).toThrow(/version/);
    expect(() => bumpConfig('version: "1.14.1"\n', 'v1.15')).toThrow(/X\.Y\.Z/);
  });
});

describe('bumpChangelog()', () => {
  const app = '# Changelog\n\nIntro.\n\n## 1.14.2\n\n- Kept 1.14.2.\n';

  it('puts the release on top with its highlights, as plain lines', () => {
    expect(bumpChangelog(app, '1.15.0', ROOT_CHANGELOG)).toBe(
      '# Changelog\n\nIntro.\n\n## 1.15.0\n\n- Kept in Home Assistant. Install it from Settings → Apps.\n- Faster search. Results while you type (#400).\n\n## 1.14.2\n\n- Kept 1.14.2.\n',
    );
  });

  it('names the release when it has no highlights', () => {
    expect(bumpChangelog(app, '1.15.1', ROOT_CHANGELOG)).toContain('## 1.15.1\n\n- Kept 1.15.1.\n');
  });

  it('turns the unreleased first section into the release, once', () => {
    const first = '# Changelog\n\nIntro.\n\n## Unreleased\n\n- The first version of the app.\n';
    expect(bumpChangelog(first, '1.15.0', ROOT_CHANGELOG)).toBe(
      '# Changelog\n\nIntro.\n\n## 1.15.0\n\n- The first version of the app.\n',
    );
  });

  it('leaves a changelog that already has the release alone', () => {
    const done = bumpChangelog(app, '1.15.0', ROOT_CHANGELOG);
    expect(bumpChangelog(done, '1.15.0', ROOT_CHANGELOG)).toBe(done);
  });
});

describe('the Dockerfile', () => {
  it('keeps the kept image as its last stage, so a build without --target is unchanged', async () => {
    const { readFileSync } = await import('node:fs');
    const stages = [
      ...readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8').matchAll(
        /^FROM\s+\S+\s+AS\s+(\S+)/gm,
      ),
    ].map((m) => m[1]);
    expect(stages.at(-1)).toBe('runtime');
    expect(stages).toContain('ha');
    expect(stages).toContain('unraid');
  });
});

// homeassistant/kept/apparmor.txt (#778): a native module is mapped as code, which `/app/** r` alone
// refuses, so each one Kept ships needs a rule with `m`. Both CPU types are checked here; the smoke
// test (scripts/smoke-ha-image.sh) loads every module in the image with the profile enforced.
describe('the AppArmor profile', () => {
  const profile = readFileSync(
    new URL('../homeassistant/kept/apparmor.txt', import.meta.url),
    'utf8',
  );
  const lock = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');

  /** An AppArmor path as a regular expression: `**` crosses folders, `*` doesn't, `{a,b}` is either. */
  const matcher = (glob) =>
    new RegExp(
      `^${glob
        .replace(/[.+^$()|[\]\\]/g, '\\$&')
        .replace(/\{([^}]*)\}/g, (_, names) => `(?:${names.replaceAll(',', '|')})`)
        .replace(/\*\*|\*/g, (stars) => (stars === '**' ? '.*' : '[^/]*'))}$`,
    );
  /** The rules that let a file be mapped as code: `m`, or `ix`, which AppArmor reads as `m` too. */
  const mappedBy = (text) =>
    [...text.matchAll(/^\s*(?:(?:audit|allow|owner)\s+)*"?(\/[^"\s]*)"?\s+(\w+)\s*,/gm)]
      .filter(([, , permissions]) => /m|ix/i.test(permissions))
      .map(([, glob]) => matcher(glob));
  const mapped = mappedBy(profile);

  it.each([
    ['photos', '@img/sharp-linux-%', (cpu, version) => `lib/sharp-linux-${cpu}-${version}.node`],
    ['photos (libvips)', '@img/sharp-libvips-linux-%', () => 'lib/libvips-cpp.so.8.18.7'],
    [
      'reports and other PDFs',
      '@myriaddreamin/typst-ts-node-compiler-linux-%-gnu',
      (cpu) => `typst-ts-node-compiler.linux-${cpu}-gnu.node`,
    ],
    ['pictures of PDFs', '@napi-rs/canvas-linux-%-gnu', (cpu) => `skia.linux-${cpu}-gnu.node`],
  ])('lets Kept load the library for %s', (_, name, file) => {
    for (const cpu of ['x64', 'arm64']) {
      const pkg = name.replace('%', cpu);
      const version = new RegExp(`^ {2}'${pkg}@([^']+)':$`, 'm').exec(lock)?.[1];
      expect(version, `${pkg} is in the lockfile`).toBeTruthy();
      const path = `/app/node_modules/.pnpm/${pkg.replace('/', '+')}@${version}/node_modules/${pkg}/${file(cpu, version)}`;
      expect(
        mapped.some((rule) => rule.test(path)),
        path,
      ).toBe(true);
    }
  });

  const others = [
    '/app/apps/server/dist/main.js',
    '/app/node_modules/.pnpm/zod@4.6.6/node_modules/zod/x.node',
  ];

  it('lets nothing else in /app be mapped as code', () => {
    for (const path of others)
      expect(
        mapped.some((rule) => rule.test(path)),
        path,
      ).toBe(false);
  });

  it.each([
    '/app/** mr,',
    '/app/** rix,',
    'owner /app/** mr,',
    '/app/** mr, # note',
    '"/app/**" rm,',
  ])('would see a rule that lets everything in /app be mapped: %s', (rule) => {
    const rules = mappedBy(`${profile}\n  ${rule}\n`);
    for (const path of others)
      expect(
        rules.some((r) => r.test(path)),
        path,
      ).toBe(true);
  });
});

// docker/one-container.sh, the steps the Home Assistant app's start (docker/ha/kept-ha-start, D272)
// and the Unraid image's (docker/unraid/kept-unraid-start) share: what Postgres starts
// with. Postgres's processes never inherit a secret the start put in the environment, and it asks
// for no huge pages: an anonymous MAP_HUGETLB attempt is what AppArmor logged as a mapping named
// "/" (homeassistant/kept/apparmor.txt).
describe('the one-container start', () => {
  const read = async (path) => {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  };

  it('starts Postgres, and initdb, through PG_ENV_UNSET and without huge pages', async () => {
    const lib = await read('docker/one-container.sh');
    // The command that starts the server, joined across its continuation lines.
    const joined = lib.replace(/\\\n\s*/g, ' ');
    const server = joined.split('\n').find((l) => /"\$PGBIN\/postgres" -D/.test(l)) ?? '';
    const initdb = joined.split('\n').find((l) => /"\$PGBIN\/initdb"/.test(l)) ?? '';
    expect(server).toMatch(/-c huge_pages=off/);
    expect(initdb).toMatch(/-c huge_pages=off/);
    // Every way Postgres's binaries are run goes through it.
    expect(server).toMatch(/env "\$\{PG_ENV_UNSET\[@\]\}"/);
    expect(lib).toMatch(/as_postgres\(\) \{ env "\$\{PG_ENV_UNSET\[@\]\}" setpriv/);
    expect(initdb).toMatch(/^\s*as_postgres /);
    // The dump at stop too: pg_dump needs none of Kept's secrets.
    expect(lib).toContain('env "${PG_ENV_UNSET[@]}" "$BACKUP"');
  });

  it('the Home Assistant app leaves out the options’ secrets', async () => {
    const { SECRET_VARIABLES } = await import('../docker/ha/options.mjs');
    const start = await read('docker/ha/kept-ha-start');
    expect(start).toContain('. /usr/local/lib/kept-ha/one-container.sh');
    expect(SECRET_VARIABLES).toEqual(
      expect.arrayContaining([
        'KEPT_SMTP_URL',
        'KEPT_OIDC_CLIENT_SECRET',
        'KEPT_GOOGLE_CLIENT_SECRET',
        'KEPT_APPRISE_URL',
      ]),
    );
    const unset = /^PG_ENV_UNSET=\(([^)]*)\)/m.exec(start)?.[1] ?? '';
    for (const name of SECRET_VARIABLES) expect(unset.split(/\s+/), name).toContain(name);
    // Set before the first step that runs Postgres's binaries.
    expect(start.indexOf('PG_ENV_UNSET=(')).toBeLessThan(start.indexOf('\nmake_database'));
  });

  it('the Unraid image leaves out every variable but the few a process needs', async () => {
    const start = await read('docker/unraid/kept-unraid-start');
    expect(start).toContain('. /usr/local/lib/kept-unraid/one-container.sh');
    expect(start).toMatch(/PG_ENV_UNSET=\(\)\nwhile IFS= read -r name; do/);
    expect(start).toMatch(
      /PATH \| HOME \| LANG \| LC_\* \| TZ \| PWD \| SHLVL \| HOSTNAME \| TERM\) ;;/,
    );
    expect(start).toMatch(/\*\) PG_ENV_UNSET\+=\(-u "\$name"\) ;;/);
    expect(start).toContain('done < <(compgen -e)');
    expect(start.indexOf('done < <(compgen -e)')).toBeLessThan(start.indexOf('\nmake_database'));
    // The serving process never gets the owner login, and is never the Home Assistant app.
    expect(start).toMatch(/unset KEPT_ROLE KEPT_HA KEPT_HA_TRUST_GROUPS KEPT_HA_LINK_SECRET_FILE/);
    expect(start).toContain('KEPT_OWNER_DATABASE_URL');
  });

  it('both images ship the library where their start reads it', async () => {
    const dockerfile = await read('Dockerfile');
    expect(dockerfile).toContain(
      'COPY --chmod=0644 docker/one-container.sh /usr/local/lib/kept-ha/one-container.sh',
    );
    expect(dockerfile).toContain(
      'COPY --chmod=0644 docker/one-container.sh /usr/local/lib/kept-unraid/one-container.sh',
    );
  });
});

// docker/ha/kept-ha-start and the `ssl` option (#667): Kept runs as its own user, and the Let's
// Encrypt app writes the key root:root 0600. The start script, still root, copies the certificate
// and key into a folder only Kept's user can read, at every start, and points KEPT_TLS_* at the
// copies; /ssl is left as it is. This runs the script's own function in bash, with the test
// machine's user standing in for `kept` (the smoke test, scripts/smoke-ha-image.sh, runs it as
// root in the image, with a root-only key).
describe('kept-ha-start: the certificate and key for ssl', () => {
  const CERT = '-----BEGIN CERTIFICATE-----\nnot-a-real-certificate\n-----END CERTIFICATE-----\n';
  const KEY = '-----BEGIN PRIVATE KEY-----\nnot-a-real-key-a1b2c3\n-----END PRIVATE KEY-----\n';

  /** The script's private_tls function and every line that calls it. */
  async function script() {
    const start = readFileSync(new URL('../docker/ha/kept-ha-start', import.meta.url), 'utf8');
    const fn = /^private_tls\(\) \{\n[\s\S]*?\n\}$/m.exec(start)?.[0];
    expect(fn, 'kept-ha-start has a private_tls function').toBeTruthy();
    return { start, fn: fn ?? '' };
  }

  /** Runs private_tls in bash as the start script would, with `env` as the options set it. */
  async function run(env, { tlsDir, before = '', after = '' } = {}) {
    const { fn } = await script();
    const group = execFileSync('id', ['-gn'], { encoding: 'utf8' }).trim();
    const lines = [
      'set -euo pipefail',
      'umask 077',
      'log() { printf \'app: %s\\n\' "$*"; }',
      `KEPT_USER='${userInfo().username}'`,
      `TLS_DIR='${tlsDir}'`,
      `SSL_DIR='${join(tlsDir, '..', '..', 'ssl')}'`,
      // No group here is named after the user, as `kept`'s is in the image: -g gets the user's
      // own group, and every owner and group asked for is written down for the test to check.
      `install() { local a=(); while (($# > 0)); do case $1 in -o|-g) printf '%s %s\\n' "$1" "$2" >>'${tlsDir}.owners'; a+=("$1" "$( [[ $1 == -g ]] && echo '${group}' || echo "$2")"); shift 2 ;; *) a+=("$1"); shift ;; esac; done; command install "\${a[@]}"; }`,
      fn,
      ...Object.entries(env).map(([k, v]) => `export ${k}='${v}'`),
      before,
      'private_tls',
      after,
      // What Kept's process gets: exported values only.
      'printf "%s\\n%s\\n" "$(printenv KEPT_TLS_CERT_FILE)" "$(printenv KEPT_TLS_KEY_FILE)"',
    ];
    try {
      const out = execFileSync('bash', ['-c', lines.join('\n')], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, out };
    } catch (err) {
      return { code: err.status, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
    }
  }

  async function fixture() {
    const root = mkdtempSync(join(tmpdir(), 'kept-ha-tls-'));
    const ssl = join(root, 'ssl');
    mkdirSync(ssl);
    writeFileSync(join(ssl, 'fullchain.pem'), CERT, { mode: 0o644 });
    writeFileSync(join(ssl, 'privkey.pem'), KEY, { mode: 0o600 });
    return { root, ssl, tlsDir: join(root, 'run', 'kept-tls') };
  }

  it('copies them where only Kept reads them, points Kept at the copies, and leaves /ssl alone', async () => {
    const { root, ssl, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      const { code, out } = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`, KEPT_TLS_KEY_FILE: `${ssl}/privkey.pem` },
        { tlsDir },
      );
      expect(code, out).toBe(0);
      const [cert, key] = out.trim().split('\n');
      expect(cert).toBe(`${tlsDir}/cert.pem`);
      expect(key).toBe(`${tlsDir}/key.pem`);
      expect(readFileSync(cert, 'utf8')).toBe(CERT);
      expect(readFileSync(key, 'utf8')).toBe(KEY);
      // Kept's user owns the folder and both copies; nobody else may even list it.
      const uid = process.getuid?.();
      expect(statSync(tlsDir).mode & 0o777).toBe(0o700);
      expect(statSync(key).mode & 0o777).toBe(0o400);
      expect(statSync(cert).mode & 0o777).toBe(0o400);
      for (const p of [tlsDir, cert, key]) expect(statSync(p).uid).toBe(uid);
      const owners = readFileSync(`${tlsDir}.owners`, 'utf8').trim().split('\n');
      const user = userInfo().username;
      expect(new Set(owners)).toEqual(new Set([`-o ${user}`, `-g ${user}`]));
      // The originals are untouched: same content, same mode.
      expect(statSync(`${ssl}/privkey.pem`).mode & 0o777).toBe(0o600);
      expect(readFileSync(`${ssl}/privkey.pem`, 'utf8')).toBe(KEY);
      // Nothing it prints holds the key.
      expect(out).not.toMatch(/PRIVATE KEY|a1b2c3/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('copies them again at every start, so a renewed certificate is picked up on restart', async () => {
    const { root, ssl, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      const env = {
        KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`,
        KEPT_TLS_KEY_FILE: `${ssl}/privkey.pem`,
      };
      expect((await run(env, { tlsDir })).code).toBe(0);
      const renewed = CERT.replace('not-a-real', 'renewed');
      writeFileSync(`${ssl}/fullchain.pem`, renewed);
      writeFileSync(`${ssl}/privkey.pem`, KEY.replace('a1b2c3', 'd4e5f6'));
      const { code, out } = await run(env, { tlsDir });
      expect(code, out).toBe(0);
      expect(readFileSync(`${tlsDir}/cert.pem`, 'utf8')).toBe(renewed);
      expect(readFileSync(`${tlsDir}/key.pem`, 'utf8')).toMatch(/d4e5f6/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('stops with the option and the path when a file is missing or empty', async () => {
    const { root, ssl, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      const missingKey = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`, KEPT_TLS_KEY_FILE: `${ssl}/nope.pem` },
        { tlsDir },
      );
      expect(missingKey.code).not.toBe(0);
      expect(missingKey.out).toContain('keyfile');
      expect(missingKey.out).toContain(`${ssl}/nope.pem`);
      expect(existsSync(`${tlsDir}/key.pem`)).toBe(false);

      writeFileSync(`${ssl}/empty.pem`, '');
      const emptyCert = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/empty.pem`, KEPT_TLS_KEY_FILE: `${ssl}/privkey.pem` },
        { tlsDir },
      );
      expect(emptyCert.code).not.toBe(0);
      expect(emptyCert.out).toContain('certfile');
      expect(emptyCert.out).toContain(`${ssl}/empty.pem`);
      expect(emptyCert.out).not.toMatch(/PRIVATE KEY|a1b2c3/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses a name in /ssl that links outside it, and follows one that stays inside', async () => {
    const { root, ssl, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      mkdirSync(join(root, 'owner'));
      writeFileSync(join(root, 'owner', 'kept_owner'), 'owner-password-x9y8', { mode: 0o600 });
      symlinkSync(join(root, 'owner', 'kept_owner'), join(ssl, 'outside.pem'));
      const outside = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`, KEPT_TLS_KEY_FILE: `${ssl}/outside.pem` },
        { tlsDir },
      );
      expect(outside.code).not.toBe(0);
      expect(outside.out).toContain('keyfile');
      expect(outside.out).toContain(`${ssl}/outside.pem`);
      expect(outside.out).not.toMatch(/x9y8/);
      expect(existsSync(`${tlsDir}/key.pem`)).toBe(false);

      symlinkSync('privkey.pem', join(ssl, 'inside.pem'));
      const inside = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`, KEPT_TLS_KEY_FILE: `${ssl}/inside.pem` },
        { tlsDir },
      );
      expect(inside.code, inside.out).toBe(0);
      expect(readFileSync(`${tlsDir}/key.pem`, 'utf8')).toBe(KEY);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('removes the copies on the way out, a failed start included', async () => {
    const { start } = await script();
    const trap = start.split('\n').find((l) => /^trap .*TLS_DIR.* EXIT$/.test(l));
    expect(trap, 'kept-ha-start removes the copies in an EXIT trap').toBeTruthy();
    const { root, ssl, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      const { code } = await run(
        { KEPT_TLS_CERT_FILE: `${ssl}/fullchain.pem`, KEPT_TLS_KEY_FILE: `${ssl}/privkey.pem` },
        { tlsDir, after: `${trap}\ntest -s '${tlsDir}/key.pem'\nexit 3` },
      );
      expect(code).toBe(3);
      expect(existsSync(tlsDir)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('does nothing with ssl off', async () => {
    const { root, tlsDir } = await fixture();
    try {
      mkdirSync(join(root, 'run'));
      const { code, out } = await run({}, { tlsDir });
      expect(code, out).toBe(0);
      expect(out.trim()).toBe('');
      expect(existsSync(tlsDir)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('removes a copy a killed start left behind, ssl off included', async () => {
    const { root, tlsDir } = await fixture();
    try {
      mkdirSync(tlsDir, { recursive: true });
      writeFileSync(join(tlsDir, 'key.pem'), KEY, { mode: 0o400 });
      const { code, out } = await run({}, { tlsDir });
      expect(code, out).toBe(0);
      expect(existsSync(tlsDir)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('sets the EXIT trap before copying, so a copy that fails half way is removed too', async () => {
    const { start } = await script();
    const lines = start.split('\n');
    const trap = lines.findIndex((l) => /^trap .*TLS_DIR.* EXIT$/.test(l));
    const called = lines.findIndex((l) => /^private_tls$/.test(l));
    expect(trap).toBeGreaterThan(-1);
    expect(called).toBeGreaterThan(trap);
  });

  it('runs right after the options are read, before anything runs as Kept’s user', async () => {
    const { start } = await script();
    const lines = start.split('\n');
    const at = (re) => lines.findIndex((l) => re.test(l));
    const sourced = at(/^\. \/run\/kept-ha\/env$/);
    const called = at(/^private_tls$/);
    expect(sourced).toBeGreaterThan(-1);
    expect(called).toBeGreaterThan(sourced);
    // The steps docker/one-container.sh runs as Kept's user, and the ones that hand it anything.
    for (const re of [/^own_data$/, /^bootstrap_logins$/, /^run_migrate$/, /^start_kept$/]) {
      const later = at(re);
      expect(later, String(re)).toBeGreaterThan(called);
    }
    expect(start).toMatch(/^TLS_DIR=\/run\/kept-tls$/m);
  });
});
