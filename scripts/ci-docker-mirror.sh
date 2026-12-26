#!/usr/bin/env bash
# On a GitHub runner: Docker asks Google's public copy of Docker Hub first, then Docker Hub.
#
#   bash scripts/ci-docker-mirror.sh        in a workflow, before anything downloads an image
#
# Without an account Docker Hub allows 100 downloads an hour from one address, and a runner can
# start on an address that has none left: the check then fails with nothing wrong in the image.
# What comes from mirror.gcr.io doesn't count, and Docker goes to Docker Hub for what it hasn't got.
# https://docs.cloud.google.com/artifact-registry/docs/pull-cached-dockerhub-images
# For the checks only, never a release: an image pinned by digest is the same from either place,
# but the Dockerfile's own syntax image is pinned by its tag.
set -euo pipefail

if [[ -z ${CI:-} || $(uname -s) != Linux ]]; then
  echo "ci-docker-mirror: only on a CI runner, because it changes Docker's settings and restarts it" >&2
  exit 2
fi

settings=/etc/docker/daemon.json
current='{}'
if [[ -s $settings ]]; then current=$(sudo cat "$settings"); fi
jq '. + {"registry-mirrors": ["https://mirror.gcr.io"]}' <<<"$current" | sudo tee "$settings" >/dev/null
sudo systemctl restart docker
mirrors=$(docker info --format '{{json .RegistryConfig.Mirrors}}')
if [[ $mirrors != *mirror.gcr.io* ]]; then
  echo "ci-docker-mirror: Docker restarted without the mirror (it has: $mirrors)" >&2
  exit 1
fi
echo "Docker Hub images come from mirror.gcr.io first"
