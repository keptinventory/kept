#!/usr/bin/env bash
# Runs a command, and again when it failed because a download did: up to three runs in all.
#
#   bash scripts/retry-download.sh <command> [argument...]
#
# For the image builds in ci-local.sh: GitHub now and then answers with something else than the file
# asked for ("digest mismatch"), or a connection breaks off, with nothing wrong in Kept. What counts
# as a failed download is in download-errors.txt, a pattern a line, which release/build.sh reads
# too. Any other failure ends at once with the command's own exit code. Another run relaxes nothing:
# Docker still refuses a file that isn't the one its checksum names.
set -uo pipefail

errors=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/download-errors.txt
log=$(mktemp)
trap 'rm -f "$log"' EXIT

run() {
  "$@" 2>&1 | tee "$log"
  return "${PIPESTATUS[0]}"
}

run "$@"
rc=$?
# Seconds before the second and the third run (the tests set 0).
for wait in ${KEPT_RETRY_WAITS:-20 60}; do
  if ((rc == 0)) || ! grep -Eqf "$errors" "$log"; then break; fi
  echo "retry-download: a download failed ($(grep -Eom1 -f "$errors" "$log")); running it again in ${wait}s" >&2
  sleep "$wait"
  run "$@"
  rc=$?
done
exit "$rc"
