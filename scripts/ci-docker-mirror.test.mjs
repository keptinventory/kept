import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./ci-docker-mirror.sh', import.meta.url));
const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

describe('ci-docker-mirror.sh', () => {
  it('leaves Docker alone anywhere but on a CI runner', () => {
    const { CI: _, ...env } = process.env;
    const { status, stderr } = spawnSync('bash', [script], { env, encoding: 'utf8' });
    expect(status).toBe(2);
    expect(stderr).toContain('only on a CI runner');
  });

  it('runs before the images are built, in every job of ci.yml that builds them', () => {
    const jobs = workflow.split(/^ {2}(?=[a-z0-9-]+:$)/m);
    const building = jobs.filter((job) => job.includes('ci-local.sh --only images'));
    expect(building.map((job) => job.split(':')[0])).toEqual(['images-amd64', 'images-arm64']);
    for (const job of building) {
      const mirror = job.indexOf('bash scripts/ci-docker-mirror.sh');
      expect(mirror).toBeGreaterThan(-1);
      expect(mirror).toBeLessThan(job.indexOf('ci-local.sh --only images'));
    }
  });
});
