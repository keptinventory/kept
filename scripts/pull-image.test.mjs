import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./pull-image.sh', import.meta.url));
const digest = `sha256:${'a'.repeat(64)}`;
const ref = `someone/database:1.2-pg18@${digest}`;
const copy = `mirror.gcr.io/someone/database@${digest}`;

// Stands in for docker: `have` holds the names it can find, `calls` what it was asked to do.
const fakeDocker = `#!/usr/bin/env bash
echo "$*" >>"$FAKE_DIR/calls"
case "$1" in
  image) grep -qxF "$3" "$FAKE_DIR/have" 2>/dev/null ;;
  pull)
    if [[ $3 == mirror.gcr.io/* ]]; then left=mirror; else left=hub; fi
    n=$(cat "$FAKE_DIR/refuse-$left" 2>/dev/null || echo 0)
    if ((n > 0)); then
      echo $((n - 1)) >"$FAKE_DIR/refuse-$left"
      echo "You have reached your unauthenticated pull rate limit." >&2
      exit 1
    fi
    echo "$3" >>"$FAKE_DIR/have"
    ;;
  tag) echo "$3@\${2##*@}" >>"$FAKE_DIR/have" ;;
esac
`;

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pull-image-'));
  writeFileSync(join(dir, 'docker'), fakeDocker);
  writeFileSync(join(dir, 'sleep'), '#!/usr/bin/env bash\necho "sleep $1" >>"$FAKE_DIR/calls"\n');
  chmodSync(join(dir, 'docker'), 0o755);
  chmodSync(join(dir, 'sleep'), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the script; each registry refuses that many times before it answers. */
function pull(image, { hub = 0, mirror = 0, have = [] } = {}) {
  writeFileSync(join(dir, 'refuse-hub'), `${hub}\n`);
  writeFileSync(join(dir, 'refuse-mirror'), `${mirror}\n`);
  writeFileSync(join(dir, 'have'), have.map((name) => `${name}\n`).join(''));
  const { status, stderr } = spawnSync('bash', [script, image], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FAKE_DIR: dir },
    encoding: 'utf8',
  });
  const log = join(dir, 'calls');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  return { status, stderr, calls: calls.filter((call) => !call.startsWith('image inspect')) };
}

describe('pull-image.sh', () => {
  it('downloads nothing when the image is already here', () => {
    expect(pull(ref, { have: [ref] })).toMatchObject({ status: 0, calls: [] });
  });

  it('takes it from Docker Hub when Docker Hub answers', () => {
    expect(pull(ref)).toMatchObject({ status: 0, calls: [`pull --quiet ${ref}`] });
  });

  it('takes the same digest from the mirror when Docker Hub refuses, under the same name', () => {
    expect(pull(ref, { hub: 1 })).toMatchObject({
      status: 0,
      calls: [
        `pull --quiet ${ref}`,
        `pull --quiet ${copy}`,
        `tag ${copy} someone/database:1.2-pg18`,
      ],
    });
  });

  it('waits and asks both again when both refuse', () => {
    const { status, calls } = pull(ref, { hub: 2, mirror: 1 });
    expect(status).toBe(0);
    expect(calls.map((call) => call.split(' ')[0])).toEqual([
      'pull',
      'pull',
      'sleep',
      'pull',
      'pull',
      'tag',
    ]);
  });

  it('gives up in the end, and says which image', () => {
    const { status, stderr, calls } = pull(ref, { hub: 99, mirror: 99 });
    expect(status).toBe(1);
    expect(stderr).toContain(`could not download ${ref}`);
    expect(calls.filter((call) => call.startsWith('pull'))).toHaveLength(6);
  });

  it.each([
    ['no digest', 'someone/database:1.2-pg18'],
    ['another registry', `ghcr.io/someone/database:1.2@${digest}`],
  ])('refuses a name with %s', (_, image) => {
    expect(pull(image)).toMatchObject({ status: 2, calls: [] });
  });
});

describe('smoke-image.sh', () => {
  it('gets Postgres through pull-image.sh before it starts it', () => {
    const smoke = readFileSync(new URL('./smoke-image.sh', import.meta.url), 'utf8');
    const got = smoke.indexOf('scripts/pull-image.sh" "$PG_IMAGE"');
    expect(got).toBeGreaterThan(-1);
    expect(got).toBeLessThan(smoke.indexOf('docker run -d --name "$db"'));
  });
});
