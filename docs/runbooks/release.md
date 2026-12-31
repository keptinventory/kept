# Cut a release

**Status (2026-10-07):** a pushed release tag starts `.github/workflows/release.yml`, which runs
`scripts/release.sh` split across three jobs on GitHub-hosted runners and creates the GitHub
release. `0.9.0` went out through it in one job (run 37606305438, 18 minutes); the split below is
new and the next release measures it. `scripts/release.sh` from the laptop is the fallback, and
`--dry-run` still rehearses the whole pipeline locally. **The gate is GitHub Actions (D222,
2026-10-09):** `ci.yml` runs every step of `scripts/ci-local.sh` except perf on each pull request
and on the push to main, its jobs are main's required checks, and `release.yml`'s preflight
refuses a tag whose commit has no successful `ci` run on main. No laptop run is needed;
`release.sh --run-gate` stays for a release cut from the laptop. `main` takes
changes only through pull requests once the repository is public (`docs/runbooks/repo-settings.md`),
so a release never pushes `main`: the changelog section and the record go in through pull requests,
and only the tag is pushed.

What a release publishes (D87, D186, D187, L100–L104): a multi-arch image (linux/amd64,
linux/arm64) with an SPDX SBOM and minimal provenance inside its index, pushed by digest, smoked on
both architectures and checked at `/version` **before any tag**, signed with cosign, then tagged
`X.Y.Z` (and `X.Y`, `X` when it is the newest final release of that line; a prerelease gets only
its exact tag; never `latest`); and the Helm chart as an OCI artifact beside it, its image pinned by
the signed digest, signed too. `docs/releases/X.Y.Z.md` records the digests and the verify commands.
A signed release also carries, on its GitHub release page, the tarballs for installs without
Docker (`deploy/proxmox/`): `kept-X.Y.Z-linux-x64.tar.gz` and `kept-X.Y.Z-linux-arm64.tar.gz`, with
`SHA256SUMS` (over both tarballs and the two Proxmox scripts, `kept.sh` and `kept-install.sh`) and
its signature, `SHA256SUMS.sigstore.json`, made with the release key. The Proxmox scripts refuse a
release without them.

## Push the tag; the workflow does the rest

`release.yml` runs **only** on a pushed tag in Kept's version format (`vX.Y.Z` or
`vX.Y.Z-<prerelease>`, checked exactly by `scripts/release/version.mjs`) and on a manual run for an
existing tag. Never on a branch push or a pull request, so Actions minutes go to releases only.
Three jobs make the release, and no emulation anywhere:

1. **preflight** (`ubuntu-24.04`, seconds) refuses before any build: a tag that isn't a release
   version, a half-done signing setup (one secret, or the secrets without `cosign.pub`), an
   unsigned `1.0.0` or later, a GitHub release that already exists.
2. **build**, two jobs in parallel, each on a runner of its own architecture (`ubuntu-24.04` for
   amd64, `ubuntu-24.04-arm` for arm64; both are standard runners for private repositories,
   2 vCPU, 8 GB, 14 GB disk, per GitHub's runner reference, read 2026-10-07). Each runs
   `release.sh X.Y.Z --ci --arch <arch>`: the preconditions (the tag at HEAD, its commit on
   `origin/main`, newer than every other `v*` tag, not already in the registry) and the changelog
   check, then builds its one platform natively with the SBOM and provenance, pushes it **by digest,
   with no tag**, pulls it back and smokes it natively (`smoke-image.sh`, `SMOKE_SCOPE=release`),
   and checks `/version`. Its two digests (the platform's index and its image manifest) are the
   job's outputs. If either architecture fails, the other is cancelled and nothing is published.
3. **publish** (`ubuntu-24.04-arm`) runs `release.sh X.Y.Z --ci --publish`: joins the two indexes
   into one multi-arch index with `docker buildx imagetools create`, pushed by its own digest with
   no tag. Nothing is rebuilt: the index's linux/amd64 and linux/arm64 manifests are byte for byte
   the ones the build jobs smoked, and `release.sh` refuses the join if they differ. The SBOMs come
   along. Then, as `release.sh` always has: sign the index and every manifest under it, tag
   `X.Y.Z` (`X.Y`, `X`), push and sign the chart, write the release record; and the job creates
   the GitHub release `vX.Y.Z` (its notes composed by `scripts/release/compose-notes.mjs`, below,
   `THIRD-PARTY-NOTICES.txt` and `X.Y.Z.md` attached, a prerelease for `X.Y.Z-…`).

Beside **publish**, for signed releases only, two **tarball** jobs (one per architecture) each build
their platform's tarball from the same commit (`scripts/release/tarball.sh build`, from the build
job's layer cache), smoke the Proxmox install on it (`scripts/smoke-proxmox.sh`), and keep it as a
workflow artifact for 7 days. Nothing waits for them but the **tarballs** job: after **publish** it
writes `SHA256SUMS`, signs it and attaches the four files to the GitHub release. If either fails, the
release is out without them: "When the tarballs job fails", below.

What the Dockerfile's `build` stage compiles (shared, mcp, server, the web bundle) is the same
JavaScript for every architecture and runs on the build platform (`--platform=$BUILDPLATFORM`); per
architecture only `prod-deps` (sharp's and Typst's binaries), the OS stage and the notices differ.
Split across two native runners, each job compiles its own copy in parallel: a shared compile job
before them would add its own minutes to the critical path instead of saving any.

**Time and minutes.** `0.9.0` (one arm64 job, amd64 under QEMU) took 18 minutes: the build of both
platforms 12.3 minutes, the smokes 4.9 (arm64 0.7 natively, amd64 3.9 under QEMU, each with an
18-second pull), the rest 0.5. The split is expected to take **about 8–9 minutes cold** (a changed
lockfile) and **about 6 warm**: preflight under a minute, then each build job about 1 minute of
setup, 3–6 minutes of native build, a minute of pull and smoke, then publish 1–2 minutes. That is
inferred from the 0.9.0 log (arm64's native smoke, the tag and chart timings) and not yet measured;
the build log of 0.9.0 has no per-stage times, so the native build figure is the least certain.
Billed minutes stay about the same (each job is rounded up to whole minutes, and amd64 now runs on
the x64 runner, $0.006 a minute against the arm64 runner's $0.005; a Pro account includes 3,000
minutes a month, both read from GitHub's billing docs on 2026-10-07). Re-pushing a published tag
costs a minute or two: the build jobs stop at "already published".

**The layer cache** is a registry cache per architecture in GHCR,
`ghcr.io/keptinventory/kept-cache:buildcache-amd64` and `…-arm64` (`mode=max`: every stage's
layers, not only the final image's). Every release reads the previous one's, so an unchanged
lockfile skips both installs, and an unchanged OS stage skips apt and restic. Actions' own cache
(`type=gha`, used for `0.9.0`) is scoped by ref, so a new tag could never read it. The first run
creates the `kept-cache` package with the workflow's token, private and linked to the repository
like `kept` (W3). Each release re-points the two tags and leaves the previous cache manifests
untagged; container storage on GHCR is free today (GitHub's Packages billing docs, read
2026-10-07), so they can stay, or be deleted in the package's settings. A missing or unreadable
cache is a warning, never a failure.

## Unsigned releases, until the key exists

The first release, `0.9.0`, goes out **unsigned**: no cosign key exists yet, and signing turns on
before the repository goes public. With **neither** secret set and **no** `cosign.pub` committed,
`release.yml` warns `unsigned release: …` and runs `release.sh` with `KEPT_RELEASE_UNSIGNED=1`.
Everything else runs as usual (both platforms pushed by digest and smoked, the tags, the chart, the
record); nothing is signed or verified, and the record and the GitHub release say at the top that
the release is unsigned, with a digest check in place of `cosign verify`. `release.sh` refuses
`KEPT_RELEASE_UNSIGNED=1` for `1.0.0` and every final release after it (a `1.0.0-rc.N` may still
go unsigned): **1.0 must be signed**, so W1 comes first. A dry run ignores it and signs with its
throwaway key, as always. From the laptop: `KEPT_RELEASE_UNSIGNED=1 bash scripts/release.sh 0.9.0`,
with no `KEPT_COSIGN_KEY` or `COSIGN_PASSWORD` (M2 and M3 still apply). Once W1 is done (both
secrets and `cosign.pub`), every run signs; half of W1 fails the preflight rather than ship
unsigned.

## Once: the maintainer's steps (W1–W4)

**W1. The cosign key pair, and its two repository secrets.** Off the repository, in a directory
only you can read:

```sh
bash scripts/tools.sh fetch cosign          # cosign v3.1.3, checksum-verified, into .tmp/tools/
COSIGN=$(bash scripts/tools.sh path cosign)
mkdir -p ~/kept-signing && chmod 700 ~/kept-signing && cd ~/kept-signing
"$COSIGN" generate-key-pair                 # asks for a password; writes cosign.key and cosign.pub
gh auth switch --user ibrahimroshdy
gh secret set COSIGN_PRIVATE_KEY -R keptinventory/kept < cosign.key
gh secret set COSIGN_PASSWORD -R keptinventory/kept       # prompts; type the key's password
```

Put `cosign.key` and its password in your password manager too. Copy `cosign.pub` to the
repository root and commit it (it is public by design; the docs' "Verifying a release" page names
it). `cosign.key` never enters the repository (`.gitignore` already ignores `*.key`). Signing is
key-based (D187), not keyless: keyless signing records the signer in the public transparency log,
which stays off while the repository is private.

**W2. The registry path.** `ghcr.io/keptinventory/kept` (and the chart at
`ghcr.io/keptinventory/charts/kept`) is **inferred** from the Dockerfile's `SOURCE` default
(`https://github.com/keptinventory/kept`), never confirmed. Confirm it, or set
`KEPT_RELEASE_REGISTRY` (and `KEPT_RELEASE_CHART_REPO`) in the release step's `env:` in
`release.yml`. The chart's own default (`charts/kept/values.yaml` `image.repository`) carries the
same path; a release rewrites it in the packaged chart to wherever it published.

**W3. The GHCR packages.** The workflow pushes with its own `GITHUB_TOKEN` (`packages: write`): no
token to create. The first run creates `kept`, `charts/kept` and `kept-cache` (the layer cache), private and
linked to the repository. On 2026-10-07 neither package existed (`gh api user/packages?package_type=container`).
If one is ever created another way first, give the repository the **Write** role in that package's
settings ("Manage Actions access"), or the push is refused. When the repository goes public, make
both packages public (the old M4); the run then signs into the public transparency log on its own
(`KEPT_RELEASE_TLOG=1` when the repository is public) and the release notes drop
`--insecure-ignore-tlog`.

**W3b. The Home Assistant app's package, and the launch (D272).** Every release from the one
that carries the `ha` target also pushes `ghcr.io/keptinventory/kept-ha`, by the same
`GITHUB_TOKEN`; GHCR makes a first push private. Make it public once (the package's settings →
Change visibility), or Home Assistant can't pull it: the Supervisor pulls without a login.

The launch is `repository.yaml` at the repository's root: without it the Supervisor doesn't load
the repository, so `homeassistant/kept/` can sit on `main` unlisted. It goes in with the first
release record (step 4 of "Each release") after `kept-ha:X.Y.Z` is published, made public, and
the Home Assistant OS sign-off passed, in the same pull request that bumps the app to X.Y.Z:

```yaml
name: Kept
url: https://github.com/keptinventory/kept
maintainer: Ibrahim Roshdy <22573766+ibrahimroshdy@users.noreply.github.com>
```

The same pull request removes the "Not available yet" cautions from `homeassistant/kept/DOCS.md`
and the docs site's `install/home-assistant.md`.

The app's AppArmor profile (`homeassistant/kept/apparmor.txt`) is enforced (since 1.14.3, after a
Home Assistant OS VM run with zero denials through setup, backups, an uninstall and restore, a
reboot, updates and photo uploads). CI and the release smoke load every native module and make a PDF
under it on both CPU types (`scripts/smoke-ha-image.sh`, #778); the start script, Postgres and the
backup run under it on Home Assistant OS only. A change that adds a feature touching files, processes or
capabilities is checked the same way before release: `journalctl _TRANSPORT="audit" -g
'apparmor="DENIED"'` empty for the app's profile. A denial is a missing rule: add the narrowest one
and run again.

**W3c. The Unraid image, the first time.** Every release from the one that carries the `unraid`
target also pushes `ghcr.io/keptinventory/kept-unraid`, and the dockerhub job copies it to
`docker.io/keptinventory/kept-unraid`. Before the first such release:

- **Docker Hub:** create the repository `keptinventory/kept-unraid` (Docker Hub, the
  `keptinventory` organisation, Create repository, public), so the copy has somewhere to go.
- **GHCR:** after that release, make `kept-unraid` public (the package's settings, Change
  visibility), as for `kept-ha`: Unraid pulls without a login, so a private package fails every
  install from the template (`unraid/kept.xml`).

**W4. Push `main`.** The tagged commit must be on `origin/main`, and a tag push runs the
`release.yml` **in the tagged commit**, so the commit that adds it must be pushed before the first
tag. Actions must stay enabled for the repository (it is, with "all actions" allowed: read
2026-10-07).

## Each release

`main` takes no direct push (a ruleset, `docs/runbooks/repo-settings.md`): the changelog section
goes in by a pull request, the tag goes on the merged commit, and the record follows in a second
pull request.

1. The changelog section and the README's quick start, by a pull request, squash-merged. Its title
   must be `chore(release): X.Y.Z` (a squash merge commits under the pull request's title, and a
   `chore` subject stays out of the next changelog). The preflight refuses a version README.md
   doesn't install, and a tag on the previous release's commit.

   First write the **highlights**: 2–4 bullets, each led by a bold sentence, with the pull request
   or issue it came from, in an ignored file (under `.tmp/`). They open the
   release page and the Discord post; without the file there is no Highlights section, and nothing
   is written for you. A release of fixes only may skip them: What's new then shows a short card,
   "Fixes and small improvements", with the notes (`.tmp/release/release-pr.sh` still asks for the
   file, so call `changelog.mjs` without `--highlights` for such a release). `gh` must be signed in (any account; read-only queries): it adds
   "closes #N, reported by @x" to each change's line and the Contributors line. Without it the
   section is still written, with a warning and neither.

   ```text
   - **Passkeys in Settings.** Add, rename and remove them; a code works only once (#239).
   - **Labels print what you see.** The preview is the sheet you print (#246).
   ```

   ```sh
   git switch main && git pull --ff-only
   git switch -c release-X.Y.Z
   node scripts/changelog.mjs --version X.Y.Z --from vPREVIOUS --highlights .tmp/highlights-X.Y.Z.md \
     --write CHANGELOG.md   # no --from for the first; run again to replace the section
   # The install pins: the tag in every download URL (the README and the docs in every language,
   # release-pins.test.ts), the two Compose files' default image (scripts/check-compose-files.mjs
   # fails when compose.full.yaml's differs) and the Proxmox scripts' release (proxmox.test.mjs).
   PINS="README.md compose.yaml compose.full.yaml deploy/proxmox/kept.sh deploy/proxmox/kept-install.sh $(git grep -lE 'keptinventory/kept/(releases/download/)?v[0-9]' -- apps/docs/src/content/docs | tr '\n' ' ')"
   for f in $(echo $PINS); do sed -i.bak -E -e 's#keptinventory/kept/(releases/download/)?v[0-9]+\.[0-9]+\.[0-9]+/#keptinventory/kept/\1vX.Y.Z/#g' \
     -e 's#(ghcr\.io/keptinventory/kept):[0-9]+\.[0-9]+\.[0-9]+\}#\1:X.Y.Z}#g' \
     -e 's#^KEPT_VERSION=[0-9]+\.[0-9]+\.[0-9]+$#KEPT_VERSION=X.Y.Z#' "$f" && rm "$f.bak"; done
   git commit -m "chore(release): X.Y.Z" -- CHANGELOG.md $PINS
   git push -u origin release-X.Y.Z
   gh pr create --base main --title "chore(release): X.Y.Z" --body "The X.Y.Z changelog section."
   gh pr merge --squash --delete-branch      # once the checks are green
   ```

2. Wait for `ci` on the merged commit to pass on main (the gate, D222):

   ```sh
   gh run watch "$(gh run list -R keptinventory/kept --workflow ci.yml --branch main --limit 1 --json databaseId --jq '.[0].databaseId')" -R keptinventory/kept --exit-status
   ```

   The release workflow's preflight checks it again and refuses the tag if it hasn't passed.

3. Push the tag, and only the tag. It starts the release, and `docs.yml` deploys the docs site
   from the same tag (a final release only), so the site follows the release, not `main`:

   ```sh
   git tag -a vX.Y.Z -m "Kept X.Y.Z" && git push origin vX.Y.Z
   gh run watch "$(gh run list -R keptinventory/kept --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')" -R keptinventory/kept
   ```

4. When it is green, the release record into the repository (it is also on the GitHub release), by
   a pull request:

   The same pull request moves the Home Assistant app to X.Y.Z (D272): Home Assistant reads `main`,
   so `homeassistant/kept/config.yaml` names a version only once its `kept-ha` image is published,
   which is now.

   ```sh
   git switch -c release-record-X.Y.Z
   gh release download vX.Y.Z -R keptinventory/kept -p 'X.Y.Z.md' -D docs/releases
   HA=
   if [ -f homeassistant/kept/config.yaml ]; then
     node scripts/release/ha-app.mjs bump X.Y.Z
     HA="homeassistant/kept/config.yaml homeassistant/kept/CHANGELOG.md homeassistant/.test/kept-demo/config.yaml"
   fi
   git add docs/releases/X.Y.Z.md $HA && git commit -m "docs(release): the X.Y.Z record"
   git push -u origin release-record-X.Y.Z
   gh pr create --fill --base main && gh pr merge --squash --delete-branch
   ```

5. Verify from outside, as a user would (the commands are in the record):

   ```sh
   cosign verify --key cosign.pub ghcr.io/keptinventory/kept:X.Y.Z
   docker buildx imagetools inspect ghcr.io/keptinventory/kept:X.Y.Z --format '{{ json .SBOM }}'
   ```

**The release page** (`scripts/release/compose-notes.mjs`, run by `release.yml`'s "The GitHub
release" step) is, in order: **Highlights** (from the section, each with its picture from the tag's
`apps/web/public/whats-new/X.Y.Z/`; a clip shows its still); **What's changed**, the
user-facing groups, then Documentation and Behind the scenes (features and fixes on an internal
scope: `e2e`, `test`, `ci`, `release`, `build`, `deps-dev`) folded in `<details>`; **Upgrade**, the
image on GHCR and Docker Hub, Compose, the chart, and whether the database changes (a migration
`.sql` added or changed since the previous tag); **Contributors**, the section's @handles, from which
GitHub draws the avatars; the **Full changelog** compare link; and the whole release record,
folded. `docs/releases/X.Y.Z.md` stays the record alone. `discord.yml` posts one
card (`scripts/release/discord-post.mjs`): each highlight's title and first sentence with its
picture or clip under it (or, without highlights, a short list of what changed), so **the first
sentence of a highlight has to say it all**. Preview the words before tagging; it posts nothing:

```sh
echo '{"name":"Kept X.Y.Z","url":"https://github.com/keptinventory/kept/releases","isPrerelease":false}' >.tmp/release.json
node scripts/release/discord-post.mjs --version X.Y.Z --changelog CHANGELOG.md --release .tmp/release.json \
  --media apps/web/public/whats-new/X.Y.Z --role 0 --out .tmp/discord
```

Preview the page before tagging:

```sh
node scripts/release/compose-notes.mjs --version X.Y.Z --from vPREVIOUS --section <(awk '/^## X.Y.Z /{on=1;print;next} on&&/^## /{exit} on' CHANGELOG.md) \
  --record docs/releases/PREVIOUS.md
```

(the record is any earlier one, as a stand-in: the real one exists only after the run).

A pushed tag is never moved. If the release needs a code fix, release the next version (or the
next `-rc.N`). If the run failed for a reason outside the code (a registry timeout, a slow smoke),
re-run it: "Re-run all jobs" on the run's page, or `gh workflow run release.yml -R
keptinventory/kept -f tag=vX.Y.Z`. Nothing is tagged until both architectures passed and the
signature verified, so a failed run leaves only untagged digests behind (GHCR's untagged versions;
delete them in the package settings if you like). After a failure in **publish** only, "Re-run
failed jobs" re-runs publish alone with the build jobs' digests: no rebuild. It keeps what the first
run already published (the images, their tags, the chart), after checking that it is the same image,
and does the rest. Don't use "Re-run all jobs" then: the build jobs refuse a published version.

A re-run uses the scripts of the release's own tag. If those can't finish it (1.14.16 and earlier
stop at "already published"), publish the missing chart with main's scripts, then do the rest by
hand:

```sh
gh workflow run chart.yml -R keptinventory/kept -f version=X.Y.Z      # the chart, signed
gh workflow run dockerhub.yml -R keptinventory/kept -f version=X.Y.Z  # the Docker Hub copy
```

Then the GitHub release: write the record from the run's log and the chart's digest (the previous
`docs/releases/*.md` is the model), compose the page with `compose-notes.mjs`, and `gh release
create` as in the table below. A release made by hand is announced by `discord.yml` itself.

The chart's version is the release's: release X.Y.Z publishes chart X.Y.Z with
appVersion X.Y.Z, set by `helm package --version --app-version` at package time
(`scripts/release/chart.sh`). Nothing is bumped by hand and no release edits the committed
`charts/kept/Chart.yaml`, which stays `0.0.0-dev` for both (`check-helm.sh` fails otherwise). Each
published chart pins one image digest, so every release needs a new chart version anyway; a chart
change ships with the next release. The release still refuses a chart version the registry already
holds, before it builds anything and again before the push (a publish job run again keeps it instead,
if its files are the ones this commit makes). Charts 0.1.0 and 0.2.0 (Kept 0.9.0 and
1.0.0) predate the rule; 1.0.0-rc.1 failed on exactly this, its chart version already taken.

## From the laptop (the fallback)

For when Actions can't run. The laptop needs credentials the workflow gets from GitHub:

- **M1**, the key file: `KEPT_COSIGN_KEY` names it and `COSIGN_PASSWORD` holds its password (W1's
  `~/kept-signing/cosign.key`).
- **M2**, the registry login: a GitHub token (classic) with `write:packages` (and
  `read:packages`), as `ibrahimroshdy`:

  ```sh
  echo "$GHCR_TOKEN" | docker login ghcr.io -u ibrahimroshdy --password-stdin
  echo "$GHCR_TOKEN" | "$(bash scripts/tools.sh path helm)" registry login ghcr.io -u ibrahimroshdy --password-stdin
  ```

  cosign reads Docker's login. Use the Docker config the release will use (`DOCKER_CONFIG`, or
  `~/.docker`), and make sure it has the `buildx` plugin (`docker buildx version`).
- **M3**, `gh` as an admin of the `keptinventory` organisation: `gh auth switch --user ibrahimroshdy`.

Then, on `main`, clean, at the commit to release, with the tools fetched
(`bash scripts/tools.sh fetch`) and 15 GB free:

```sh
bash scripts/release.sh X.Y.Z --run-gate
export KEPT_COSIGN_KEY=~/kept-signing/cosign.key
read -rs COSIGN_PASSWORD && export COSIGN_PASSWORD     # never echoed, never in shell history
bash scripts/release.sh X.Y.Z                          # about 30–45 minutes
```

It runs in one process, both platforms in one build (amd64 under emulation) and both smokes, and
stops at the first failing stage. At the end it prints the steps it never runs itself: the tag on
the built commit (only the tag is pushed), `gh release create` with the notices file and the record
(add `--prerelease` for `X.Y.Z-rc.N`), and the record (and `CHANGELOG.md`, if it wrote the section)
through a pull request. Pushing that tag starts `release.yml` too, when it is in the tagged commit:
its build jobs stop at "already published" in their first minutes, at the cost of those minutes. Builds reuse the `kept-release` buildx builder's cache
between releases; `docker buildx rm kept-release` drops it. Never prune it right before a release
(a cold build is much slower).

**No tarballs from the laptop.** `release.sh` without `--ci` builds no tarballs and no
`SHA256SUMS`, and the workflow's run stops at "already published" before its tarball step, so a
release cut from the laptop has none, and the Proxmox scripts refuse it. Add them by hand once the
GitHub release exists, as in "When the tarballs job fails", below.

## When the tarballs job fails

The release itself is published (the images, the chart, the GitHub release): only the four files
are missing. "Re-run failed jobs" runs the **tarball** or **tarballs** job that failed again, and
nothing of the release itself (the finished tarballs are kept 7 days). Otherwise, build them from the
tagged commit, with M1 (the key) and M3 (`gh`):

```sh
git switch --detach vX.Y.Z
out=.tmp/tarballs-X.Y.Z && rm -rf "$out"
bash scripts/release/tarball.sh build X.Y.Z amd64 "$out"     # amd64 is emulated on an arm64 laptop: slow
bash scripts/release/tarball.sh build X.Y.Z arm64 "$out"
bash scripts/smoke-proxmox.sh "$out"/kept-X.Y.Z-linux-arm64.tar.gz   # this machine's architecture
bash scripts/release/tarball.sh sums "$out"
export KEPT_COSIGN_KEY=~/kept-signing/cosign.key
read -rs COSIGN_PASSWORD && export COSIGN_PASSWORD
# The repository is public: the signature goes into the transparency log, as the workflow's does.
KEPT_RELEASE_TLOG=1 bash scripts/release/tarball.sh sign "$out"
gh release upload vX.Y.Z -R keptinventory/kept --clobber \
  "$out"/kept-X.Y.Z-linux-x64.tar.gz "$out"/kept-X.Y.Z-linux-arm64.tar.gz \
  "$out"/SHA256SUMS "$out"/SHA256SUMS.sigstore.json
git switch main
```

`sign` verifies the signature with cosign and the way the installer does (openssl against
`cosign.pub`) before anything is uploaded. Then check from outside: the release page lists the four
files, and on any Linux machine

```sh
curl -fsSLO https://github.com/keptinventory/kept/releases/download/vX.Y.Z/SHA256SUMS
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/vX.Y.Z/deploy/proxmox/kept.sh
sha256sum -c --ignore-missing SHA256SUMS
```

says `kept.sh: OK`.

## The dry run

```sh
bash scripts/release.sh 0.1.0 --dry-run
# or, as ci-local's opt-in step:
KEPT_RELEASE_DRY_RUN=1 bash scripts/ci-local.sh --from release-dry-run
```

Every stage runs except the gate (optional) and the maintainer's steps, against a `registry:3.1.2`
container on a spare port in 5150–5199 with a throwaway key pair in `.tmp/release/dry-*`. It ends
by verifying the signature on the version tag, then removes the registry, the builder, the pulled
images and the key; logs, the changelog and the release record stay in the work directory. It
needs no credential and publishes nothing outside the laptop. A dirty tree or another branch is a
warning, not a refusal: it builds HEAD from `git archive`, never the working tree. It is the
rehearsal for both paths: the workflow runs the same stages, split by platform. The split's own
step, joining two pushed digests into one index (`release_merge`), is not in the dry run; it was
tried on 2026-10-07 against a local registry with buildx v0.37.2 (two single-platform digests with
attestations joined, pushed by digest, no tag created).

The smoke is the commit's own `scripts/smoke-image.sh`, so a commit whose smoke is out of step with
its image fails the dry run, as it would fail a release (2026-10-07: HEAD's smoke still ran the
alpha backup, which restic's "no password, no backup" now refuses, until step 8 T15 lands). To
exercise the later stages meanwhile, a dry run (never a release) can smoke with another script:
`KEPT_RELEASE_SMOKE_SCRIPT=<path>`, copied over the export's `scripts/smoke-image.sh`.

## When a stage fails

| Stage | Usual cause | What to do |
|---|---|---|
| preflight (workflow) | signing half set up, an unsigned `1.0.0`+, the GitHub release exists | Finish W1 (or undo it, before 1.0); delete the stray release, or release the next version |
| preconditions | "already published", "not newer than", "not on origin/main" | Release the next version; push `main` before the tag (W4) |
| build | `ERR_PNPM_BROKEN_METADATA_JSON` / a registry timeout in an install (mostly the laptop's emulated amd64), or a download that breaks off or comes back wrong (`digest mismatch`) | Retried once automatically; else re-run the workflow (or, on the laptop, run again on a quieter machine) |
| build, push | `denied` / `permission_denied` from ghcr.io | W3: the package isn't linked to the repository; give it Write in "Manage Actions access" |
| verify | `/readyz` not 200 in time | The workflow allows 180 s (native); on the laptop, amd64 is emulated: `KEPT_RELEASE_BOOT_TIMEOUT=600`. The smoke's log is `smoke-<arch>.log` in the work directory (`.tmp/release/X.Y.Z/`); the build job prints its last 30 lines |
| publish, join | "the joined index has linux/… but the build job smoked …" | Never expected (imagetools copies manifests as they are). Re-run all jobs; if it repeats, release from the laptop and report it |
| sign | `COSIGN_PASSWORD` wrong, or no registry login for cosign | W1 (the secret), M1–M2 on the laptop |
| chart | "chart X.Y.Z is already published" | Release the next version (the chart's version is the release's; never bump `Chart.yaml`) |
| chart, sign | "helm push failed 4 times", "cosign verify failed" right after signing: the registry (1.14.16) | "Re-run failed jobs"; if the tag's scripts can't resume, `chart.yml` (above) |
| tarball, tarballs | a failed build or Proxmox smoke of a tarball, or the signing | The release is out without its tarballs: "Re-run failed jobs", then "When the tarballs job fails", above |
| GitHub release | the last step failed after everything was published | The notes are in that step's log: save them to a file, then `gh release create vX.Y.Z --verify-tag --title "Kept X.Y.Z" --notes-file <file>`, attaching `THIRD-PARTY-NOTICES.txt` (`docker run --rm --entrypoint cat ghcr.io/keptinventory/kept:X.Y.Z /app/THIRD-PARTY-NOTICES.txt`) |
