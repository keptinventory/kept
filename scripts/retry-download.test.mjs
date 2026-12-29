import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./retry-download.sh', import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kept-retry-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs a command that prints `messages[n]` and exits 7 on its nth run, and succeeds after them. */
function run(...messages) {
  const command = `
    n=$(cat "$0/runs" 2>/dev/null || echo 0); echo $((n + 1)) >"$0/runs"
    shift "$n"; [ $# -eq 0 ] && echo built && exit 0
    echo "$1" >&2; exit 7`;
  const { status, stdout, stderr } = spawnSync(
    'bash',
    [script, 'bash', '-c', command, dir, ...messages],
    { encoding: 'utf8', env: { ...process.env, KEPT_RETRY_WAITS: '0 0' } },
  );
  return { status, output: stdout + stderr, runs: Number(read(join(dir, 'runs'))) };
}

// As BuildKit wrote them when a check failed.
const wrong = 'ERROR: failed to solve: digest mismatch sha256:860c44f0: sha256:f4154156';
const slow = 'Get "https://github.com/restic/restic": net/http: TLS handshake timeout';
const cut = 'read tcp 10.1.0.120:44026->72.32.157.230:443: read: connection reset by peer';

describe('retry-download.sh', () => {
  it('runs a command that works once', () => {
    expect(run()).toMatchObject({ status: 0, runs: 1 });
  });

  it.each([wrong, slow, cut])('runs it again after: %s', (message) => {
    const result = run(message);
    expect(result).toMatchObject({ status: 0, runs: 2 });
    expect(result.output).toContain(message);
    expect(result.output).toContain('built');
  });

  it("gives up after three runs, with the command's own exit code", () => {
    expect(run(wrong, slow, cut, wrong)).toMatchObject({ status: 7, runs: 3 });
  });

  it('fails at once when no download failed', () => {
    expect(run('error TS2322: Type string is not assignable')).toMatchObject({
      status: 7,
      runs: 1,
    });
  });

  it('reads its patterns from a file with no empty line, which would match everything', () => {
    const lines = read('./download-errors.txt').split('\n');
    expect(lines.pop()).toBe('');
    expect(lines.every((line) => line.trim() !== '')).toBe(true);
  });

  it('is what builds the images in ci-local.sh, and a release retries on the same patterns', () => {
    const ci = read('./ci-local.sh');
    const inCi = ci.match(/if \[\[ -n \$\{CI:-\} \]\]; then\n {4}(.*docker buildx build.*)/)?.[1];
    expect(inCi).toMatch(/^bash scripts\/retry-download\.sh docker buildx build /);
    expect(ci).toMatch(/bash scripts\/retry-download\.sh docker buildx build .*--target ha /);
    expect(ci).toMatch(/bash scripts\/retry-download\.sh docker buildx build .*--target unraid /);
    expect(ci).toMatch(
      /bash scripts\/retry-download\.sh bash scripts\/release\/tarball\.sh build /,
    );
    // The `kept` image's loop and the Home Assistant image's.
    const release = read('./release/build.sh');
    expect(release.match(/for attempt in 1 2; do/g)).toHaveLength(2);
    expect(
      release.match(/grep -Eqf "\$repo\/scripts\/download-errors\.txt" "\$log"/g),
    ).toHaveLength(2);
  });
});
