import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./ci-docker-mirror.sh', import.meta.url));

const folder = new URL('../.github/workflows/', import.meta.url);

/** Every job, in any workflow, whose ci-local.sh steps download images: the dev services
 * (`compose`), the image builds (`images`, `ha`, `unraid`) and the Proxmox install (`proxmox`). */
const downloading = readdirSync(folder)
  .filter((file) => file.endsWith('.yml'))
  .flatMap((file) =>
    readFileSync(new URL(file, folder), 'utf8')
      .replace(/^\s*#.*$/gm, '')
      .split(/^ {2}(?=[a-z0-9-]+:$)/m)
      .map((job) => ({
        name: `${file} ${job.split(':')[0]}`,
        mirror: job.search(/run: bash scripts\/ci-docker-mirror\.sh$/m),
        download: job.search(
          /run: bash scripts\/ci-local\.sh --only (\S+,)?(compose|images|ha|unraid|proxmox)(,|\s|$)/m,
        ),
      }))
      .filter((job) => job.download > -1),
  );

describe('ci-docker-mirror.sh', () => {
  it('leaves Docker alone anywhere but on a CI runner', () => {
    const { CI: _, ...env } = process.env;
    const { status, stderr } = spawnSync('bash', [script], { env, encoding: 'utf8' });
    expect(status).toBe(2);
    expect(stderr).toContain('only on a CI runner');
  });

  it('finds every job that downloads images', () => {
    expect(downloading.map((job) => job.name)).toEqual([
      'ci.yml db-test',
      'ci.yml db-ops',
      'ci.yml e2e-shard',
      'ci.yml e2e-update',
      'ci.yml images-amd64',
      'ci.yml ha',
      'ci.yml unraid',
      'ci.yml proxmox',
      'ci.yml images-arm64',
      'ci.yml ha-arm64',
      'perf.yml perf',
    ]);
  });

  it.each(downloading)('runs before $name downloads anything', ({ mirror, download }) => {
    expect(mirror).toBeGreaterThan(-1);
    expect(mirror).toBeLessThan(download);
  });
});
