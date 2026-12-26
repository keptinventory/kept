import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./ci-docker-mirror.sh', import.meta.url));

/** A workflow's jobs whose ci-local.sh steps download images: the dev services (`compose`), and
 * the two image builds (`images`, `ha`). */
function downloading(file) {
  const workflow = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8');
  return workflow
    .split(/^ {2}(?=[a-z0-9-]+:$)/m)
    .map((job) => ({
      name: job.split(':')[0],
      mirror: job.indexOf('- run: bash scripts/ci-docker-mirror.sh'),
      download: job.search(/- run: bash scripts\/ci-local\.sh --only (compose|images|ha)\b/),
    }))
    .filter((job) => job.download > -1);
}

describe('ci-docker-mirror.sh', () => {
  it('leaves Docker alone anywhere but on a CI runner', () => {
    const { CI: _, ...env } = process.env;
    const { status, stderr } = spawnSync('bash', [script], { env, encoding: 'utf8' });
    expect(status).toBe(2);
    expect(stderr).toContain('only on a CI runner');
  });

  it('finds every job that downloads images', () => {
    expect(downloading('ci.yml').map((job) => job.name)).toEqual([
      'db-test',
      'db-ops',
      'e2e-shard',
      'e2e-update',
      'images-amd64',
      'ha',
      'images-arm64',
      'ha-arm64',
    ]);
    expect(downloading('perf.yml').map((job) => job.name)).toEqual(['perf']);
  });

  it.each([...downloading('ci.yml'), ...downloading('perf.yml')])(
    'runs before $name downloads anything',
    ({ mirror, download }) => {
      expect(mirror).toBeGreaterThan(-1);
      expect(mirror).toBeLessThan(download);
    },
  );
});
