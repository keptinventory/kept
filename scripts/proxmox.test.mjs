import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The Proxmox VE install (deploy/proxmox/): what its two scripts pin must match the rest of the
// repository, so a release can't ship an installer that points at another release, another key
// or another Node than the image's. scripts/smoke-proxmox.sh runs them.

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(repo, file), 'utf8');

const host = read('deploy/proxmox/kept.sh');
const inside = read('deploy/proxmox/kept-install.sh');
const dockerfile = read('Dockerfile');

const value = (text, name) => new RegExp(`^${name}=(\\S+)$`, 'm').exec(text)?.[1];
const releaseKey = (text) => /^RELEASE_KEY='([\s\S]*?)'$/m.exec(text)?.[1];

describe('the Proxmox scripts', () => {
  it('install the release compose.yaml runs, and the one-liners name it', () => {
    const release = /ghcr\.io\/keptinventory\/kept:(\d+\.\d+\.\d+)\}/.exec(
      read('compose.yaml'),
    )?.[1];
    expect(release).toMatch(/^\d+\.\d+\.\d+$/);
    expect(value(host, 'KEPT_VERSION')).toBe(release);
    expect(value(inside, 'KEPT_VERSION')).toBe(release);
    for (const url of host.matchAll(
      /keptinventory\/kept\/(?:releases\/download\/)?v(\d+\.\d+\.\d+)\//g,
    )) {
      expect(url[1]).toBe(release);
    }
  });

  it('carry the release key, cosign.pub', () => {
    const key = read('cosign.pub').trim();
    expect(releaseKey(host)).toBe(key);
    expect(releaseKey(inside)).toBe(key);
  });

  it('install the image’s Node and restic, with the image’s restic checksums', () => {
    const node = /^ARG NODE_IMAGE=node:(\d+\.\d+\.\d+)-/m.exec(dockerfile)?.[1];
    expect(value(inside, 'NODE_VERSION')).toBe(node);
    const restic = /restic\/releases\/download\/v(\d+\.\d+\.\d+)\//.exec(dockerfile)?.[1];
    expect(value(inside, 'RESTIC_VERSION')).toBe(restic);
    for (const arch of ['amd64', 'arm64']) {
      const sum = new RegExp(
        `ADD --checksum=sha256:([0-9a-f]{64}) \\\\\\n\\s+\\S+restic_\\S+_linux_${arch}\\.bz2`,
      ).exec(dockerfile)?.[1];
      expect(sum, arch).toMatch(/^[0-9a-f]{64}$/);
      expect(inside).toContain(`${arch}) echo ${sum} ;;`);
    }
  });

  it('trust PostgreSQL’s repository key the image trusts, and its server and pgvector versions', () => {
    // The image copies the key from the repository (docker/pgdg-ACCC4CF8.asc); here it is downloaded.
    expect(dockerfile).toContain('docker/pgdg-ACCC4CF8.asc /usr/share/keyrings/pgdg.asc');
    const key = createHash('sha256').update(read('docker/pgdg-ACCC4CF8.asc')).digest('hex');
    expect(value(inside, 'PGDG_KEY_SHA256')).toBe(key);
    // The same upstream versions as the Home Assistant image (bookworm's builds there, trixie's here).
    const upstream = (pkg, text) => new RegExp(`${pkg}=([0-9.]+-\\d+)\\.pgdg`).exec(text)?.[1];
    for (const pkg of ['postgresql-18', 'postgresql-18-pgvector']) {
      expect(upstream(pkg, inside), pkg).toBe(upstream(pkg, dockerfile));
    }
    // postgresql-common needs postgresql-client-common at exactly its own version: with one of them
    // unpinned, apt takes the newest and stops ("held broken packages").
    const pinned = (pkg) => new RegExp(`^ *${pkg}=(\\S+)$`, 'm').exec(inside)?.[1];
    expect(pinned('postgresql-client-common')).toMatch(/^\d+\.pgdg13\+\d+$/);
    expect(pinned('postgresql-common')).toBe(pinned('postgresql-client-common'));
  });

  it('come back after PostgreSQL restarts, and stop when a step inside $(...) fails', () => {
    // A package upgrade stops the cluster, and Kept with it (Requires=); starting it again only
    // starts what is wanted by it.
    expect(inside).toContain('Requires=postgresql@18-$PG_CLUSTER.service');
    expect(inside).toContain('WantedBy=multi-user.target postgresql@18-$PG_CLUSTER.service');
    // Without it a tarball that didn't unpack counts as unpacked.
    expect(inside).toMatch(/^shopt -s inherit_errexit$/m);
  });

  it('download and unpack an update before anything stops, and roll back from then on', () => {
    const apply = /^cmd_apply\(\) \{\n([\s\S]*?)^\}/m.exec(inside)?.[1] ?? '';
    const order = [
      'need_space',
      'node_unpack',
      'dir=$(unpack_release "$target")',
      'install -m 0755 "$LIB/kept-install.sh" "$LIB/kept-install.sh.previous"',
      'trap rollback EXIT',
      'pg_packages',
      'systemctl stop kept.service',
      'wait_healthy',
      'trap - EXIT',
    ].map((step) => apply.indexOf(step));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Nothing interrupts the rollback itself, a closed `| tee log` included.
    expect(inside).toMatch(/^rollback\(\) \{\n(?: +#.*\n)* +trap '' HUP INT TERM PIPE\n/m);
    // An answer that never comes ends the wait too.
    expect(inside).toMatch(/^ask_kept\(\) [^}]*\bcurl -fsSk --max-time \d+ /m);
  });

  it('leave Kept’s own backups ready to set up in Admin → Backups, and never switch one on', () => {
    const env = /cat >"\$tmp" <<EOF\n([\s\S]*?)\nEOF/.exec(inside)?.[1] ?? '';
    expect(env).toContain('KEPT_OWNER_DATABASE_URL=postgres://kept_owner@127.0.0.1:5432/kept');
    expect(env).toContain('KEPT_DB_OWNER_PASSWORD_FILE=$CONFIG/database/kept_owner');
    expect(env).not.toMatch(/^KEPT_BACKUP_/m);
    // Beside Kept's files, never inside them: Kept refuses a backup folder in its data folder.
    const data = value(inside, 'DATA');
    const backups = value(inside, 'BACKUPS');
    expect(backups).toMatch(/^\/var\/lib\//);
    expect(`${backups}/`.startsWith(`${data}/`)).toBe(false);
    expect(inside).toMatch(/^ReadWritePaths=.*\$BACKUPS$/m);
  });

  it('create only an unprivileged container with nesting, and change nothing else on the host', () => {
    expect(host).toContain('--unprivileged 1 --features nesting=1,keyctl=0');
    // No repositories, packages, settings or timers on the host.
    for (const banned of ['apt-get', 'apt ', 'sysctl', 'systemctl', 'crontab', '/etc/apt']) {
      expect(host, banned).not.toContain(banned);
    }
  });

  it('never put a middle dot in what they print', () => {
    expect(host).not.toContain(String.fromCharCode(0xb7));
    expect(inside).not.toContain(String.fromCharCode(0xb7));
  });
});
