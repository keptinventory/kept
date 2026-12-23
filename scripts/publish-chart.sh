#!/usr/bin/env bash
# Publish the chart of a release whose image is already out: the release run stopped at the chart
# (1.14.16: the registry failed the push), and its tag's scripts can't carry on. Nothing is built and
# no image or git tag changes. Run by .github/workflows/chart.yml.
#
#   bash scripts/publish-chart.sh <X.Y.Z[-pre]>
#
# The chart comes from the commit tag vX.Y.Z names, pinned to the digest the registry holds for
# X.Y.Z, whose signature and commit are checked first; then release/chart.sh, as in a release: push,
# with retries, and sign. A chart that is already there is kept if it is the same as this one, and
# signed if it wasn't; if it differs, the run stops.
#
# The registry login (docker and helm), KEPT_COSIGN_KEY, COSIGN_PASSWORD, KEPT_RELEASE_TLOG,
# KEPT_RELEASE_REGISTRY, KEPT_RELEASE_CHART_REPO and KEPT_RELEASE_RETRY_DELAY are as in
# scripts/release.sh. For a trial against a local registry: KEPT_CHART_PUB (the throwaway public
# key) and KEPT_CHART_HTTP=1.
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo"
# shellcheck source=tools.sh
source "$repo/scripts/tools.sh"

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
note() { echo "chart: $*"; }
die() {
  printf '\033[31mchart: %s\033[0m\n' "$*" >&2
  exit 1
}

version=${1:-}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] ||
  die "usage: publish-chart.sh <X.Y.Z[-pre]> (got '$version')"
registry=${KEPT_RELEASE_REGISTRY:-ghcr.io/keptinventory/kept}
chart_repo=${KEPT_RELEASE_CHART_REPO:-$(dirname "$registry")/charts}
http_registry=${KEPT_CHART_HTTP:-}
cosign_key=${KEPT_COSIGN_KEY:-}
cosign_pub=${KEPT_CHART_PUB:-$repo/cosign.pub}
unsigned=
resume=1 # a chart that is already published is kept (release/chart.sh)

[[ -n $cosign_key && -f $cosign_key ]] || die "KEPT_COSIGN_KEY must name the cosign private key file"
[[ -n ${COSIGN_PASSWORD+set} ]] || die "COSIGN_PASSWORD must be set in the environment (it is never printed)"
[[ -f $cosign_pub ]] || die "no public key at $cosign_pub"
commit=$(git rev-parse -q --verify "refs/tags/v$version^{commit}") || die "no tag v$version in this checkout"
git merge-base --is-ancestor "$commit" refs/remotes/origin/main 2>/dev/null ||
  die "v$version's commit ${commit:0:12} is not on origin/main"
cosign=$(tool_path cosign) || die "cosign $COSIGN_VERSION not found: bash scripts/tools.sh fetch cosign"
helm=$(tool_path helm) || die "helm $HELM_VERSION not found: bash scripts/tools.sh fetch helm"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# shellcheck source=release/build.sh
source scripts/release/build.sh
# shellcheck source=release/sign.sh
source scripts/release/sign.sh
# shellcheck source=release/chart.sh
source scripts/release/chart.sh

say "the published image $registry:$version"
docker buildx imagetools inspect --raw "$registry:$version" >"$work/index.json" ||
  die "$registry:$version is not published: this only adds the chart of a release that is out"
index_digest=$(manifest_digest "$work/index.json")
release_verify_signature "$registry@$index_digest"
revision=$(docker buildx imagetools inspect --format '{{json .Image}}' "$registry@$index_digest" | node -e '
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const image = JSON.parse(s);
    const all = image.config ? [image] : Object.values(image);
    const revs = new Set(all.map((i) => i.config?.Labels?.["org.opencontainers.image.revision"] ?? ""));
    process.stdout.write([...revs].join(" "));
  });')
[[ $revision == "$commit" ]] || die "$registry:$version was built from '$revision', not from v$version ($commit)"
note "$index_digest, signature verified, built from ${commit:0:12}"

release_export_src # the chart comes from the tag's commit
release_chart      # sets chart_ref, chart_digest

if [[ -n ${GITHUB_STEP_SUMMARY:-} ]]; then
  printf 'Published `oci://%s`, digest `%s`, signed.\n' "$chart_ref" "$chart_digest" >>"$GITHUB_STEP_SUMMARY"
fi
note "done: oci://$chart_ref ($chart_digest)"
