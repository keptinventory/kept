import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compare, imageTags, newest, refusal, unsignedRefusal } from './release/version.mjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));

describe('versions and tags', () => {
  it('orders by semver precedence, prereleases before their release', () => {
    expect(compare('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
    expect(compare('1.0.0-rc.2', '1.0.0-rc.10')).toBeLessThan(0);
    expect(compare('1.0.0-alpha', '1.0.0-alpha.1')).toBeLessThan(0);
    expect(compare('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(newest(['v1.0.0', 'v1.2.0-rc.1', 'v1.1.5', 'not-a-tag'])).toBe('1.2.0-rc.1');
  });

  it('refuses a malformed version and one not newer than the last tag', () => {
    expect(refusal('v1.0.0', [])).toMatch(/not a release version/);
    expect(refusal('1.0.0+build.1', [])).toMatch(/not a release version/);
    expect(refusal('1.0', [])).toMatch(/not a release version/);
    expect(refusal('1.1.0', ['v1.2.0'])).toBe('1.1.0 is not newer than v1.2.0');
    expect(refusal('1.2.0', ['v1.2.0'])).toMatch(/not newer/);
    expect(refusal('1.2.0', ['v1.2.0-rc.1'])).toBeNull();
    expect(refusal('0.1.0', [])).toBeNull();
  });

  it('tags X.Y and X only for the newest final release of each line; never latest', () => {
    expect(imageTags('1.0.0', [])).toEqual(['1.0.0', '1.0', '1']);
    expect(imageTags('1.2.3', ['v1.2.2', 'v1.1.0'])).toEqual(['1.2.3', '1.2', '1']);
    expect(imageTags('1.1.4', ['v1.2.0', 'v1.1.3'])).toEqual(['1.1.4', '1.1']);
    expect(imageTags('1.0.0-rc.1', [])).toEqual(['1.0.0-rc.1']);
    expect(imageTags('2.0.0', ['v3.0.0-rc.1', 'v1.9.0'])).toEqual(['2.0.0', '2.0', '2']);
    for (const tags of [imageTags('1.0.0', []), imageTags('9.9.9', ['v1.0.0'])]) {
      expect(tags).not.toContain('latest');
    }
  });

  it('allows an unsigned release below 1.0.0 and for prereleases only', () => {
    expect(unsignedRefusal('0.9.0')).toBeNull();
    expect(unsignedRefusal('0.9.1-rc.1')).toBeNull();
    expect(unsignedRefusal('1.0.0-rc.1')).toBeNull();
    expect(unsignedRefusal('1.0.0')).toMatch(/1\.0\.0 must be signed/);
    expect(unsignedRefusal('1.2.3')).toMatch(/must be signed/);
    expect(unsignedRefusal('2.0.0')).toMatch(/must be signed/);
    expect(unsignedRefusal('v0.9.0')).toMatch(/not a version/);
  });
});

// release.sh's preconditions, in a scratch repository holding a copy of the scripts. Each case
// fails before anything needs Docker, cosign or Helm.
// Each test runs release.sh in a scratch repository: a few seconds on a laptop, 7–8 s on a
// hosted runner (2026-10-07), past vitest's 5 s default.
describe('release.sh refuses', { timeout: 30_000 }, () => {
  let dir;
  const {
    KEPT_COSIGN_KEY: _key,
    COSIGN_PASSWORD: _password,
    KEPT_RELEASE_UNSIGNED: _unsigned,
    KEPT_RELEASE_REGISTRY: _registry,
    // The ci workflow runs these tests inside GitHub Actions: each test that wants it sets it.
    GITHUB_ACTIONS: _actions,
    ...inherited
  } = process.env;
  const env = {
    ...inherited,
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@kept.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@kept.invalid',
    KEPT_RELEASE_MIN_FREE_GB: '0',
  };
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' });
  const release = (...args) => releaseWith({}, ...args);
  const releaseWith = (extra, ...args) => {
    const r = spawnSync('bash', ['scripts/release.sh', ...args], {
      cwd: dir,
      env: { ...env, ...extra },
      encoding: 'utf8',
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  // A passing gate record for HEAD, so a run reaches the checks after the gate.
  const passGate = (version) => {
    const gate = path.join(dir, `.tmp/release/${version}/gate.txt`);
    mkdirSync(path.dirname(gate), { recursive: true });
    writeFileSync(gate, `commit=${git('rev-parse', 'HEAD').trim()}\nexit=0\n`);
  };

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'kept-release-'));
    mkdirSync(path.join(dir, 'scripts'));
    for (const f of [
      'release.sh',
      'tools.sh',
      'changelog.mjs',
      'check-attribution.sh',
      'release',
    ]) {
      cpSync(path.join(scripts, f), path.join(dir, 'scripts', f), { recursive: true });
    }
    writeFileSync(path.join(dir, '.gitignore'), '.tmp/\n');
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'feat: the scripts');
    git('tag', 'v1.2.0');
    // A commit after the last release, with a quick start that installs the versions these tests
    // release (the preflight refuses one it doesn't, and a tag on v1.2.0's commit).
    const versions = ['0.9.0', '1.1.0', '1.3.0'];
    writeFileSync(
      path.join(dir, 'README.md'),
      versions.map((v) => `curl -fsSLO https://x/o/kept/v${v}/compose.yaml\n`).join(''),
    );
    writeFileSync(
      path.join(dir, 'compose.yaml'),
      versions.map((v) => `image: \${KEPT_IMAGE:-ghcr.io/o/kept:${v}}\n`).join(''),
    );
    git('add', 'README.md', 'compose.yaml');
    git('commit', '-q', '-m', 'docs: the quick start');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("release.yml's split outside the workflow, or used wrongly", () => {
    let r = release('1.3.0', '--arch', 'amd64');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("--arch and --publish are release.yml's split of --ci");

    const ci = { GITHUB_ACTIONS: 'true' };
    r = releaseWith(ci, '1.3.0', '--ci', '--arch', 'riscv64');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("--arch is amd64 or arm64, not 'riscv64'");

    r = releaseWith(ci, '1.3.0', '--ci', '--arch', 'arm64', '--publish');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('one or the other');
  });

  it("a tag on the last release's commit, and a version the README doesn't install", () => {
    git('tag', 'v1.2.1');
    let r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("is v1.2.1's commit");
    git('tag', '-d', 'v1.2.1');
    r = release('1.4.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("README.md's quick start doesn't install 1.4.0");
  });

  it('not a Home Assistant app version: the record bumps that, after the image is out (D272)', () => {
    mkdirSync(path.join(dir, 'homeassistant/kept'), { recursive: true });
    writeFileSync(
      path.join(dir, 'homeassistant/kept/config.yaml'),
      'name: Kept\nversion: "1.2.0"\n',
    );
    git('add', 'homeassistant');
    git('commit', '-q', '-m', 'feat: the app');
    const r = release('1.3.0');
    expect(r.out).not.toContain('homeassistant/kept/config.yaml');
    // Past every version check (it stops later, at the gate).
    expect(r.out).toContain('no gate record');
  });

  it('a dirty tree', () => {
    writeFileSync(path.join(dir, 'stray.txt'), 'x');
    const r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('the working tree is not clean');
  });

  it('a version that is not newer than the last tag', () => {
    const r = release('1.1.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('1.1.0 is not newer than v1.2.0');
  });

  it('a branch other than main', () => {
    git('switch', '-q', '-c', 'topic');
    const r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("HEAD is on 'topic'");
  });

  it('a missing gate record, and one for another commit or a failed run', () => {
    let r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('no gate record for 1.3.0');

    const gate = path.join(dir, '.tmp/release/1.3.0/gate.txt');
    mkdirSync(path.dirname(gate), { recursive: true });
    writeFileSync(gate, 'commit=0000000000000000000000000000000000000000\nexit=0\n');
    r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('is not a pass for');

    writeFileSync(gate, `commit=${git('rev-parse', 'HEAD').trim()}\nexit=1\n`);
    r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('is not a pass for');
  });

  it('--ci outside GitHub Actions, or mixed with another mode', () => {
    let r = release('1.3.0', '--ci');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('--ci is for .github/workflows/release.yml');
    r = release('1.3.0', '--ci', '--dry-run');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('no --dry-run, no --run-gate');
  });

  it('--ci without the tag at HEAD, or with its commit off main', () => {
    const ci = (...args) => {
      const r = spawnSync('bash', ['scripts/release.sh', ...args], {
        cwd: dir,
        env: { ...env, GITHUB_ACTIONS: 'true' },
        encoding: 'utf8',
      });
      return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };
    let r = ci('1.3.0', '--ci');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('no tag v1.3.0');

    git('tag', 'v1.3.0');
    writeFileSync(path.join(dir, 'later.txt'), 'x');
    git('add', 'later.txt');
    git('commit', '-q', '-m', 'feat: later');
    r = ci('1.3.0', '--ci');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('is not the commit tag v1.3.0 names');

    // At the tag, but no origin/main holds it.
    git('switch', '-q', '--detach', 'v1.3.0');
    r = ci('1.3.0', '--ci');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('is not on origin/main');
  });

  it('a signed release without its key, its password or cosign.pub', () => {
    passGate('1.3.0');
    let r = release('1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('KEPT_COSIGN_KEY must name the cosign private key file');

    const key = path.join(dir, '.tmp/cosign.key');
    writeFileSync(key, 'not a real key');
    r = releaseWith({ KEPT_COSIGN_KEY: key }, '1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('COSIGN_PASSWORD must be set');

    r = releaseWith({ KEPT_COSIGN_KEY: key, COSIGN_PASSWORD: '' }, '1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('cosign.pub is not committed');
  });

  it('an unsigned release of 1.0.0 or later, or a KEPT_RELEASE_UNSIGNED that is not 1', () => {
    passGate('1.3.0');
    let r = releaseWith({ KEPT_RELEASE_UNSIGNED: '1' }, '1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('1.3.0 must be signed');
    expect(r.out).not.toContain('UNSIGNED release');

    r = releaseWith({ KEPT_RELEASE_UNSIGNED: 'yes' }, '1.3.0');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("KEPT_RELEASE_UNSIGNED is 1 or unset, not 'yes'");
  });

  it('but lets 0.9.0 go out unsigned with no key, password or cosign.pub', () => {
    git('tag', '-d', 'v1.2.0');
    passGate('0.9.0');
    // An invalid registry and an empty tools directory: the run must stop before anything leaves
    // the machine, whatever docker or helm this machine has.
    const tools = path.join(dir, '.tmp/no-tools');
    mkdirSync(tools, { recursive: true });
    const r = releaseWith(
      {
        KEPT_RELEASE_UNSIGNED: '1',
        KEPT_RELEASE_REGISTRY: 'NOT/A/REGISTRY',
        KEPT_TOOLS_DIR: tools,
      },
      '0.9.0',
    );
    expect(r.out).toContain('UNSIGNED release (KEPT_RELEASE_UNSIGNED=1)');
    expect(r.out).not.toContain('must be signed');
    expect(r.out).not.toContain('KEPT_COSIGN_KEY');
    expect(r.out).not.toContain('COSIGN_PASSWORD');
    expect(r.out).not.toContain('cosign.pub');
    // Past the key checks; an unsigned release needs no cosign binary either. It stops at docker,
    // helm or the registry path, all before any build or push.
    expect(r.out).not.toMatch(/cosign v[\d.]+ not found/);
    expect(r.out).toMatch(/docker is not on PATH|helm v[\d.]+ not found|is not an image path/);
    expect(r.status).not.toBe(0);
  });

  it('a dry run aimed at a real registry', () => {
    const r = release('1.3.0', '--dry-run', '--registry', 'ghcr.io/someone/kept');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('takes no --registry');
  });
});

describe("the chart stage (release/chart.sh: the chart's version is the release's)", () => {
  let dir;
  const repoRoot = path.dirname(scripts);
  const digest = `sha256:${'a'.repeat(64)}`;
  const publishedDigest = `sha256:${'b'.repeat(64)}`;
  // A stand-in helm: logs its arguments, answers `show` from $FAKE_PUBLISHED (exit 0 = the chart
  // version is already published) with $FAKE_SHOW_ERROR as its complaint (the first
  // $FAKE_SHOW_MISSES say "not found" all the same), packs the chart, renders the pinned image and
  // prints a push digest. `pull` gives back what `package` made, with one more template if
  // $FAKE_EXTRA is set. The first $FAKE_PUSH_FAILS pushes fail as GHCR's did on 1.14.16; with
  // $FAKE_PUSH_LANDS the chart went in all the same.
  const fakeHelm = `#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
case $1 in
  show)
    if (($(grep -c '^show ' "$FAKE_LOG") > \${FAKE_SHOW_MISSES:-0})); then
      [[ -n \${FAKE_PUBLISHED:-} || -e $FAKE_LOG.landed ]] && exit 0
    fi
    echo "Error: \${FAKE_SHOW_ERROR:-not found}" >&2
    exit 1 ;;
  pull)
    while (($#)); do [[ $1 != --destination ]] || d=$2; shift; done
    t=$(mktemp -d)
    tar -xzf "$work/kept-1.3.0.tgz" -C "$t"
    [[ -z \${FAKE_EXTRA:-} ]] || echo 'kind: Job' >"$t/kept/templates/extra.yaml"
    tar -czf "$d/kept-1.3.0.tgz" -C "$t" kept
    rm -rf "$t"
    echo "Digest: ${publishedDigest}" ;;
  package)
    from=$(dirname "$2")
    while (($#)); do case $1 in --version) v=$2 ;; --destination) d=$2 ;; esac; shift; done
    tar -czf "$d/kept-$v.tgz" -C "$from" kept ;;
  template) echo "        image: $FAKE_IMAGE" ;;
  push)
    if (($(grep -c '^push ' "$FAKE_LOG") <= \${FAKE_PUSH_FAILS:-0})); then
      [[ -z \${FAKE_PUSH_LANDS:-} ]] || : >"$FAKE_LOG.landed"
      echo 'Error: failed to perform "Tag" on destination: ${digest}: not found' >&2
      exit 1
    fi
    echo "Digest: ${digest}" ;;
esac
`;
  const runChart = (extra = {}) => {
    const work = path.join(dir, 'work');
    const r = spawnSync(
      'bash',
      [
        '-c',
        `set -euo pipefail
say() { echo "$*"; }; note() { echo "$*"; }; die() { echo "$*" >&2; exit 1; }
release_ensure_signed() { echo "sign $*"; }
source "$1"
release_chart
echo "chart_ref=$chart_ref chart_digest=$chart_digest"`,
        'chart-test',
        path.join(scripts, 'release/chart.sh'),
      ],
      {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          FAKE_LOG: path.join(dir, 'helm.log'),
          FAKE_IMAGE: `ghcr.io/someone/kept:1.3.0@${digest}`,
          ...extra,
        },
      },
    );
    return { status: r.status, out: `${r.stdout}${r.stderr}`, work };
  };

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'kept-chart-'));
    const work = path.join(dir, 'work');
    cpSync(path.join(repoRoot, 'charts/kept'), path.join(work, 'src/charts/kept'), {
      recursive: true,
    });
    writeFileSync(path.join(dir, 'helm'), fakeHelm, { mode: 0o755 });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  // The shell variables release.sh sets before it sources chart.sh, passed through the
  // environment (bash reads each as a variable). Unsigned, so nothing calls cosign.
  const withVars = (d, extra = {}) => ({
    work: path.join(d, 'work'),
    helm: path.join(d, 'helm'),
    version: '1.3.0',
    registry: 'ghcr.io/someone/kept',
    chart_repo: 'ghcr.io/someone/charts',
    index_digest: digest,
    http_registry: '',
    dry: '',
    unsigned: '1',
    KEPT_RELEASE_RETRY_DELAY: '0',
    ...extra,
  });
  const helmLog = () => readFileSync(path.join(dir, 'helm.log'), 'utf8');
  const pushes = () => helmLog().match(/^push /gm)?.length ?? 0;

  it('packages the chart as version X.Y.Z with appVersion X.Y.Z, leaving Chart.yaml alone', () => {
    const r = runChart(withVars(dir));
    expect(r.out).toContain('chart_ref=ghcr.io/someone/charts/kept:1.3.0');
    expect(r.status).toBe(0);
    const log = execFileSync('cat', [path.join(dir, 'helm.log')], { encoding: 'utf8' });
    expect(log).toMatch(/^show chart oci:\/\/ghcr\.io\/someone\/charts\/kept --version 1\.3\.0$/m);
    expect(log).toMatch(/^package .* --version 1\.3\.0 --app-version 1\.3\.0 /m);
    const chartYaml = execFileSync(
      'sed',
      ['-n', 's/^version: *//p', path.join(r.work, 'src/charts/kept/Chart.yaml')],
      { encoding: 'utf8' },
    );
    expect(chartYaml.trim()).toBe('0.0.0-dev');
  });

  it('refuses a chart version already published, before it packages anything', () => {
    const r = runChart(withVars(dir, { FAKE_PUBLISHED: '1' }));
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('chart 1.3.0 is already published at ghcr.io/someone/charts/kept');
    const log = execFileSync('cat', [path.join(dir, 'helm.log')], { encoding: 'utf8' });
    expect(log).not.toMatch(/^package /m);
  });

  it("publishing for the first time, never pushes over a chart the registry can't read", () => {
    const publish = '1';
    const odd = runChart(withVars(dir, { publish, FAKE_SHOW_ERROR: 'i/o timeout' }));
    expect(odd.status).not.toBe(0);
    expect(odd.out).toContain("can't tell whether chart 1.3.0 is published");
    rmSync(path.join(dir, 'helm.log'));
    const denied = runChart(withVars(dir, { publish, FAKE_PUBLISHED: '1', FAKE_SHOW_MISSES: '2' }));
    expect(denied.status).not.toBe(0);
    expect(denied.out).toContain('is already published');
    expect(pushes()).toBe(0);
  });

  it('pushes again when the registry fails the push', () => {
    const r = runChart(withVars(dir, { FAKE_PUSH_FAILS: '2', unsigned: '' }));
    expect(r.status).toBe(0);
    expect(pushes()).toBe(3);
    expect(r.out).toContain('helm push failed (try 2 of 4)');
    expect(r.out).toContain(`sign ghcr.io/someone/charts/kept@${digest}`);
  });

  it('stops after four failed pushes', () => {
    const r = runChart(withVars(dir, { FAKE_PUSH_FAILS: '9', unsigned: '' }));
    expect(r.status).not.toBe(0);
    expect(pushes()).toBe(4);
    expect(r.out).toContain('helm push failed 4 times');
    expect(r.out).not.toContain('sign ');
  });

  it('does not push over a chart that went in although the push reported an error', () => {
    const r = runChart(withVars(dir, { FAKE_PUSH_FAILS: '1', FAKE_PUSH_LANDS: '1', unsigned: '' }));
    expect(r.status).toBe(0);
    expect(pushes()).toBe(1);
    expect(r.out).toContain(`sign ghcr.io/someone/charts/kept@${publishedDigest}`);
  });

  it('resuming, keeps a published chart that is the same as ours, and makes sure it is signed', () => {
    const r = runChart(withVars(dir, { resume: '1', FAKE_PUBLISHED: '1', unsigned: '' }));
    expect(r.status, r.out).toBe(0);
    expect(pushes()).toBe(0);
    expect(r.out).toContain(`sign ghcr.io/someone/charts/kept@${publishedDigest}`);
  });

  it('never signs a published chart that is not ours, even with the right image in it', () => {
    const extra = { FAKE_EXTRA: '1', unsigned: '' };
    for (const how of [
      { resume: '1', FAKE_PUBLISHED: '1' },
      { FAKE_PUSH_FAILS: '1', FAKE_PUSH_LANDS: '1' },
    ]) {
      const r = runChart(withVars(dir, { ...extra, ...how }));
      expect(r.status).not.toBe(0);
      expect(r.out).toContain('is not the one this commit makes');
      expect(r.out).toContain('extra.yaml');
      expect(r.out).not.toContain('sign ghcr.io');
      rmSync(path.join(dir, 'helm.log'));
    }
  });

  it('resuming, does not push over a published chart the registry denies having at first', () => {
    const r = runChart(
      withVars(dir, { resume: '1', FAKE_PUBLISHED: '1', FAKE_SHOW_MISSES: '2', unsigned: '' }),
    );
    expect(r.status, r.out).toBe(0);
    expect(pushes()).toBe(0);
  });

  it("resuming, stops when the registry can't say whether the chart is there", () => {
    const r = runChart(withVars(dir, { resume: '1', FAKE_SHOW_ERROR: 'i/o timeout' }));
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("can't tell whether chart 1.3.0 is published");
    expect(pushes()).toBe(0);
  });
});

// The publish job run again after it stopped past the image's tags (1.14.16 stopped at the chart),
// with stand-ins for docker, helm and cosign: nothing reaches a registry.
describe('the publish job run again', { timeout: 30_000 }, () => {
  const sha = (text) => `sha256:${createHash('sha256').update(text).digest('hex')}`;
  const manifest = { amd64: `sha256:${'1'.repeat(64)}`, arm64: `sha256:${'2'.repeat(64)}` };
  const index = JSON.stringify({
    manifests: Object.entries(manifest).map(([architecture, digest]) => ({
      digest,
      platform: { os: 'linux', architecture },
    })),
  });
  // Every image is `index`, but the published 1.3.0 is $FAKE_PUBLISHED_INDEX when it is set.
  const docker = `#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_LOG"
case "$*" in
  *'imagetools create --dry-run'*) printf '%s\\n' "$FAKE_INDEX" ;;
  *'inspect --raw ghcr.io/keptinventory/kept:1.3.0') printf '%s' "\${FAKE_PUBLISHED_INDEX:-$FAKE_INDEX}" ;;
  *'inspect --raw'*) printf '%s' "$FAKE_INDEX" ;;
  *'--format {{json .Image}}'*)
    label="{\\"config\\":{\\"Labels\\":{\\"org.opencontainers.image.revision\\":\\"\${FAKE_REVISION:-$(git rev-parse v1.3.0)}\\"}}}"
    echo "{\\"linux/amd64\\":$label,\\"linux/arm64\\":$label}" ;;
  *'--format {{json .Manifest}}'*) printf '{"digest":"%s"}' "$FAKE_INDEX_DIGEST" ;;
  'create '*) echo container ;;
  'cp '*) echo notices >"\${*: -1}" ;;
esac
`;
  const helm = `#!/usr/bin/env bash
echo "helm $*" >>"$FAKE_LOG"
case $1 in
  version) printf v4.3.0 ;;
  show) echo 'Error: not found' >&2; exit 1 ;;
  package) : >"\${*: -1}/kept-1.3.0.tgz" ;;
  template) echo "        image: ghcr.io/keptinventory/kept:1.3.0@$FAKE_INDEX_DIGEST" ;;
  push) echo "Digest: sha256:${'c'.repeat(64)}" ;;
esac
`;
  const cosign = `#!/usr/bin/env bash
echo "cosign $*" >>"$FAKE_LOG"
[[ $1 != version ]] || echo '{ "gitVersion": "v3.1.3" }'
if [[ $1 == verify && $* == *charts/kept* ]]; then
  [[ -e $FAKE_LOG.chart ]] || exit 1
  echo x >>"$FAKE_LOG.verified"
  (($(grep -c x "$FAKE_LOG.verified") > \${FAKE_VERIFY_MISSES:-0})) || exit 1
fi
[[ $1 != verify || -z \${FAKE_UNSIGNED:-} ]] || exit 1
[[ $1 != sign || $* != *charts/kept* ]] || : >"$FAKE_LOG.chart"
`;
  let dir;
  const run = (extra = {}, script = ['release.sh', '1.3.0', '--ci', '--publish']) => {
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=F', '-c', 'user.email=f@kept.invalid', ...args], {
        cwd: dir,
      });
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'feat: the release');
    git('tag', 'v1.3.0');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    const r = spawnSync('bash', [`scripts/${script[0]}`, ...script.slice(1)], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${path.join(dir, '.tmp/bin')}:${process.env.PATH}`,
        GITHUB_ACTIONS: 'true',
        GITHUB_OUTPUT: path.join(dir, '.tmp/outputs'),
        FAKE_LOG: path.join(dir, '.tmp/log'),
        FAKE_INDEX: index,
        FAKE_INDEX_DIGEST: sha(index),
        KEPT_COSIGN_KEY: path.join(dir, '.tmp/key'),
        COSIGN_PASSWORD: 'x',
        KEPT_RELEASE_UNSIGNED: '',
        KEPT_RELEASE_REGISTRY: '',
        KEPT_RELEASE_SOURCE: 'https://github.com/keptinventory/kept',
        KEPT_RELEASE_MIN_FREE_GB: '0',
        KEPT_RELEASE_RETRY_DELAY: '0',
        ...Object.fromEntries(
          ['AMD64', 'ARM64'].flatMap((a) => [
            [`KEPT_RELEASE_${a}_INDEX`, `sha256:${'3'.repeat(64)}`],
            [`KEPT_RELEASE_${a}_MANIFEST`, manifest[a.toLowerCase()]],
          ]),
        ),
        ...extra,
      },
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const log = () => readFileSync(path.join(dir, '.tmp/log'), 'utf8');

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'kept-resume-'));
    for (const f of [
      'release.sh',
      'publish-chart.sh',
      'tools.sh',
      'check-attribution.sh',
      'release',
    ]) {
      cpSync(path.join(scripts, f), path.join(dir, 'scripts', f), { recursive: true });
    }
    cpSync(path.join(path.dirname(scripts), 'charts/kept'), path.join(dir, 'charts/kept'), {
      recursive: true,
    });
    mkdirSync(path.join(dir, '.tmp/bin'), { recursive: true });
    for (const [name, text] of Object.entries({ docker, helm, cosign })) {
      writeFileSync(path.join(dir, '.tmp/bin', name), text, { mode: 0o755 });
    }
    writeFileSync(path.join(dir, '.tmp/key'), 'not a key');
    writeFileSync(path.join(dir, 'cosign.pub'), 'not a key');
    writeFileSync(path.join(dir, '.gitignore'), '.tmp/\n');
    writeFileSync(path.join(dir, 'README.md'), '/kept/v1.3.0/compose.yaml\n');
    writeFileSync(path.join(dir, 'compose.yaml'), '/kept:1.3.0}\n');
    writeFileSync(path.join(dir, 'CHANGELOG.md'), '## 1.3.0 (2026-01-01)\n\n- One change.\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps the published images and does the chart and the record', () => {
    const r = run();
    expect(r.out).toContain('kept:1.3.0 is already published by an earlier run');
    expect(r.status, r.out).toBe(0);
    // The images were signed before their tags: only the chart is signed now.
    expect(log().match(/^cosign sign .*$/gm)).toEqual([
      expect.stringContaining(`ghcr.io/keptinventory/charts/kept@sha256:${'c'.repeat(64)}`),
    ]);
    expect(readFileSync(path.join(dir, '.tmp/outputs'), 'utf8')).toContain(
      `index_digest=${sha(index)}`,
    );
  });

  it("moves Unraid's X.Y and X last, once the release is out, on a run again too", () => {
    const r = run();
    expect(r.status, r.out).toBe(0);
    const lines = log().split('\n');
    const tagged = lines.flatMap((line, at) =>
      line.includes('imagetools create') && !line.includes('--dry-run')
        ? [...line.matchAll(/-t (\S+)/g)].map((m) => ({ at, tag: m[1] }))
        : [],
    );
    const unraid = tagged.filter((t) => t.tag.includes('/kept-unraid:'));
    // The earlier run published 1.3.0 and stopped somewhere after it.
    expect(unraid.map((t) => t.tag)).toEqual([
      'ghcr.io/keptinventory/kept-unraid:1.3',
      'ghcr.io/keptinventory/kept-unraid:1',
    ]);
    const main = tagged.find((t) => t.tag === 'ghcr.io/keptinventory/kept:1');
    expect(main?.at).toBeLessThan(unraid[0].at);
    expect(lines.findIndex((line) => line.startsWith('helm push '))).toBeLessThan(unraid[0].at);
  });

  it('stops when the published image is not the one its build jobs made', () => {
    const r = run({ FAKE_PUBLISHED_INDEX: '{"manifests":[]}' });
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("not as this run's");
    expect(log()).not.toMatch(/^helm push /m);
    expect(log()).not.toMatch(/^cosign sign /m);
  });

  const publishChart = (extra) => run(extra, ['publish-chart.sh', '1.3.0']);
  const chart = `ghcr.io/keptinventory/charts/kept@sha256:${'c'.repeat(64)}`;

  it("publish-chart.sh publishes and signs only the chart, from the release's tag", () => {
    const r = publishChart({ FAKE_VERIFY_MISSES: '2' });
    expect(r.status, r.out).toBe(0);
    expect(log().match(/^helm push /gm)).toHaveLength(1);
    expect(log().match(/^cosign sign .*$/gm)).toEqual([expect.stringContaining(chart)]);
    // The signature the registry didn't show at first was asked for again.
    expect(r.out).toContain(`signed and verified: ${chart}`);
    expect(log()).not.toMatch(/^docker .*imagetools create/m);
  });

  it('publish-chart.sh refuses an image whose signature does not verify', () => {
    const r = publishChart({ FAKE_UNSIGNED: '1' });
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('cosign verify failed for ghcr.io/keptinventory/kept@');
    expect(log()).not.toMatch(/^(helm push|cosign sign) /m);
  });

  it('publish-chart.sh refuses an image built from another commit', () => {
    const r = publishChart({ FAKE_REVISION: 'f'.repeat(40) });
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('was built from');
    expect(log()).not.toMatch(/^(helm push|cosign sign) /m);
  });
});
