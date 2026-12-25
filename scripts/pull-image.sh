#!/usr/bin/env bash
# Downloads a pinned Docker Hub image, from a mirror when Docker Hub refuses.
#
#   bash scripts/pull-image.sh <owner/name:tag@sha256:…>
#
# Without an account Docker Hub allows 100 downloads an hour from one address, and a GitHub runner
# can start on an address that has none left. Asking again a minute later is refused again, so the
# second try goes to mirror.gcr.io, Google's public copy of Docker Hub. The digest is the same on
# both and Docker checks it, so the mirror can only hand over the identical image. It is then
# tagged with the Docker Hub name, which is the one compose.yaml and the smoke scripts ask for.
set -euo pipefail

ref=${1:?usage: pull-image.sh <owner/name:tag@sha256:…>}
if [[ ! $ref =~ ^[a-z0-9_-]+/[a-z0-9._-]+:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$ ]]; then
  echo "pull-image: '$ref' is not a Docker Hub image pinned as owner/name:tag@sha256:…" >&2
  exit 2
fi
tagged=${ref%@*}
copy=mirror.gcr.io/${tagged%:*}@${ref##*@}

here() { docker image inspect "$ref" >/dev/null 2>&1; }

if here; then exit 0; fi
for wait in 0 15 45; do
  if ((wait > 0)); then sleep "$wait"; fi
  if docker pull --quiet "$ref" >/dev/null; then exit 0; fi
  echo "pull-image: could not get $tagged from Docker Hub, trying mirror.gcr.io" >&2
  if docker pull --quiet "$copy" >/dev/null && docker tag "$copy" "$tagged" && here; then
    echo "pull-image: $tagged came from mirror.gcr.io"
    exit 0
  fi
done
echo "pull-image: could not download $ref" >&2
exit 1
