# shellcheck shell=bash
# Stage 7 of scripts/release.sh (sourced): the chart as an OCI artifact beside the image (D87),
# as version X.Y.Z with appVersion X.Y.Z (the chart's version is the release's: set here
# at package time; the committed Chart.yaml stays 0.0.0-dev and is never edited by a release),
# and the image pinned by the signed digest, signed by its PUSHED digest
# (re-packaging changes the digest); an unsigned release (KEPT_RELEASE_UNSIGNED=1)
# pushes it unsigned. Sets chart_ref, chart_digest, chart_version.
#
# A push the registry fails is tried again, and with `resume` set (a run that carries on after an
# earlier one stopped: release.sh stage 1, scripts/publish-chart.sh) a chart that is already there is
# kept, once it is seen to be the very one this commit makes: it is signed with the release key.

chart_plain() { if [[ -n $http_registry ]]; then echo --plain-http; fi; }

# Is this chart version in the registry? With `strict`, "not found" must be the answer three times in
# a row (GHCR once gave it for what it held), and any other failure stops the run: a push over a
# chart that couldn't be read would replace a published one.
chart_exists() { # [strict]
  local out look looks=1
  [[ -z ${1:-} ]] || looks=3
  for ((look = 1; look <= looks; look++)); do
    ((look == 1)) || sleep "${KEPT_RELEASE_RETRY_DELAY:-15}"
    out=$("$helm" show chart "oci://$chart_repo/kept" --version "$chart_version" $(chart_plain) 2>&1) && return 0
    [[ -z ${1:-} || $out == *"not found"* ]] ||
      die "can't tell whether chart $chart_version is published at $chart_repo/kept: $out"
  done
  return 1
}

# The packaged chart must render the signed image (`helm template` takes no --app-version, so this
# renders the package itself).
chart_renders_image() { # <package>
  local out
  out=$("$helm" template kept "$1" --set publicUrl=https://kept.example.org \
    --set roles.existingSecret=x --set postgres.superuserSecret=y 2>&1) || {
    echo "$out" >&2
    die "the packaged chart does not render"
  }
  grep -qF "image: $registry:$version@$index_digest" <<<"$out" ||
    die "chart $chart_version does not render $registry:$version@$index_digest"
  note "the packaged chart renders $registry:$version@$index_digest"
}

# The chart the registry already holds: its digest, once its files are the same as our package's. It
# gets the release's signature, so an image line that matches is not enough.
chart_published() { # <our package>
  local dir=$work/chart-published out
  rm -rf "$dir"
  mkdir -p "$dir/theirs" "$dir/ours"
  out=$("$helm" pull "oci://$chart_repo/kept" --version "$chart_version" --destination "$dir" $(chart_plain) 2>&1) || {
    echo "$out" >&2
    die "helm pull failed for the published chart $chart_version"
  }
  chart_digest=$(sed -n 's/^Digest: *//p' <<<"$out" | head -n 1)
  [[ $chart_digest =~ ^sha256:[0-9a-f]{64}$ ]] || die "helm pull printed no digest: $out"
  tar -xzf "$dir/kept-$chart_version.tgz" -C "$dir/theirs"
  tar -xzf "$1" -C "$dir/ours"
  diff -r "$dir/ours" "$dir/theirs" >&2 ||
    die "the published chart $chart_version ($chart_digest) is not the one this commit makes: not signed, nothing changed"
}

# Up to 4 tries: on 1.14.16 the registry answered "not found" for the manifest it had just taken, and
# the release stopped with its images out and no chart. A try can also fail after the chart went in
# (a lost answer), so look before pushing again.
chart_push() { # <package>
  local pkg=$1 out try delay=${KEPT_RELEASE_RETRY_DELAY:-15}
  for try in 1 2 3 4; do
    if out=$("$helm" push "$pkg" "oci://$chart_repo" $(chart_plain) 2>&1); then
      chart_digest=$(sed -n 's/^Digest: *//p' <<<"$out" | head -n 1)
      [[ $chart_digest =~ ^sha256:[0-9a-f]{64}$ ]] || die "helm push printed no digest: $out"
      return 0
    fi
    echo "$out" >&2
    if chart_exists; then
      note "the push reported an error, but chart $chart_version is in the registry"
      chart_published "$pkg"
      return 0
    fi
    ((try < 4)) || die "helm push failed $try times"
    note "helm push failed (try $try of 4); again in $((delay * try)) s"
    sleep $((delay * try))
  done
}

release_chart() {
  local stage=$work/chart pkg
  chart_version=$version
  chart_ref=$chart_repo/kept:$chart_version
  say "7. the chart $chart_version (appVersion $version) to oci://$chart_repo"
  rm -rf "$stage"
  mkdir -p "$stage"
  cp -R "$work/src/charts/kept" "$stage/kept"
  # The release's image, by digest, as the packaged chart's default.
  node -e '
    const fs = require("fs");
    const [file, repo, digest] = process.argv.slice(1);
    let text = fs.readFileSync(file, "utf8");
    const swap = (from, to) => {
      const n = text.split(from).length - 1;
      if (n !== 1) throw new Error(`values.yaml: expected one "${from.trim()}", found ${n}`);
      text = text.replace(from, to);
    };
    swap("\n  repository: ghcr.io/keptinventory/kept\n", `\n  repository: ${repo}\n`);
    swap("\n  digest: \"\"\n", `\n  digest: "${digest}"\n`);
    fs.writeFileSync(file, text);
  ' "$stage/kept/values.yaml" "$registry" "$index_digest"

  # Strict for release.yml's publish job as for a run that carries on: a chart that can't be read
  # must not be pushed over.
  local there=
  if chart_exists "${resume:-}${publish:-}"; then
    [[ -n ${resume:-} ]] ||
      die "chart $chart_version is already published at $chart_repo/kept: release a newer version"
    there=1
  fi
  "$helm" package "$stage/kept" --version "$chart_version" --app-version "$version" --destination "$work" >/dev/null
  pkg=$work/kept-$chart_version.tgz
  [[ -f $pkg ]] || die "helm package wrote no $pkg"
  chart_renders_image "$pkg"
  if [[ -n $there ]]; then
    chart_published "$pkg"
    note "$chart_ref is already published ($chart_digest), the same as this commit's: kept as it is"
  else
    chart_push "$pkg"
    note "pushed $chart_ref ($chart_digest)"
  fi
  if [[ -n ${unsigned:-} ]]; then
    note "the chart is not signed (KEPT_RELEASE_UNSIGNED=1)"
  else
    release_ensure_signed "$chart_repo/kept@$chart_digest"
  fi
}
