#!/usr/bin/env bash
# Smoke test for the Home Assistant app's image (D272; the app spec's §13.1).
#
#   bash scripts/smoke-ha-image.sh <image>        e.g. kept-ha:dev
#   bash scripts/smoke-image.sh <image> --ha      the same
#
# Runs the image as the Supervisor does (Docker's init, a private /data with an options.json, no
# extra privileges), with no Supervisor to ask, and asserts:
#   1. the image declares no VOLUME and carries io.hass.version, io.hass.type=app, io.hass.arch;
#   2. first start: /readyz answers 200; the log has exactly one `KEPT SETUP CODE` line and the
#      `Kept is at …` line; GET /api/v1/setup says it is the Home Assistant app;
#   3. Postgres listens on 127.0.0.1 only, runs as `postgres`; Kept runs as 10001 and holds no
#      SUPERVISOR_TOKEN; the link secret (#376) is Kept's own file, and a wrong one is refused;
#   4. the third-party notices name the Postgres server, pgvector and the web app's packages;
#   5. backup_pre writes /data/backup/kept.pgdump (owned by postgres), and it stays; Kept's user
#      can't read the owner login's password;
#   6. a stop writes a fresh dump, takes under 10 s and Postgres logs a clean shutdown; a second
#      start makes no new
#      database and prints no new setup code;
#   7. restore: with /data/postgres gone, /data owned by root (as a restore leaves it) and a dump in
#      /data/backup, the start restores it; a restore left unfinished (its marker) is done again;
#      /data/backup, the start restores it: the instance set up before is still set up;
#   8. ssl on (#667), with the key root:root 0600 in a read-only /ssl, as the Let's Encrypt app
#      writes it: Kept serves https from a copy only its user can read (/run/kept-tls), /ssl is left
#      as it was, no log line holds the key; with the key file missing, the start stops and says
#      which option and path.
#   9. the app's AppArmor profile (homeassistant/kept/apparmor.txt), enforced (#778): Kept's user
#      loads every native module in the image, makes a PDF as a report does, with Kept's fonts, and
#      draws that PDF's first page as a floor plan's is. Node and its children only: the start
#      script, Postgres and the backup run without the profile here. Needs a Docker with AppArmor
#      and root to load the profile (GitHub's runners; not Docker Desktop): without them it is
#      skipped, or fails with KEPT_SMOKE_APPARMOR=required (set on GitHub, by ci-local.sh and
#      release/verify.sh).
# BOOT_TIMEOUT (seconds, default 180) bounds each wait. Everything it creates is removed on exit.
set -euo pipefail

image=${1:?usage: smoke-ha-image.sh <image>}
export DOCKER_CONFIG=${DOCKER_CONFIG:-/tmp/kept-docker-config}
BOOT_TIMEOUT=${BOOT_TIMEOUT:-180}

run_id="kept-ha-smoke-$(date +%s)-$$"
app=$run_id
vol=$run_id-data
ssl_vol=$run_id-ssl
tls_tmp=
aa_profile=
aa_tmp=

cleanup() {
  local rc=$?
  if ((rc != 0)) && docker inspect "$app" >/dev/null 2>&1; then
    echo "--- app logs (last 60) ---" >&2
    docker logs --tail 60 "$app" >&2 2>&1 || true
  fi
  docker rm -f "$app" >/dev/null 2>&1 || true
  docker volume rm "$vol" "$ssl_vol" >/dev/null 2>&1 || true
  [[ -z $tls_tmp ]] || rm -rf "$tls_tmp"
  if [[ -n $aa_tmp ]]; then
    [[ -z $aa_profile ]] || sudo -n apparmor_parser -R "$aa_tmp/profile" >/dev/null 2>&1 || true
    rm -rf "$aa_tmp"
  fi
  if ((rc == 0)); then echo "smoke-ha: PASS ($image)"; else echo "smoke-ha: FAIL ($image)" >&2; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

fail() {
  echo "smoke-ha: $*" >&2
  exit 1
}
step() { printf '\n==> %s\n' "$*"; }
# A one-off container on the app's data (the image's own tools, as root).
on_data() { docker run --rm -v "$vol:/data" --entrypoint "$1" "$image" "${@:2}"; }

docker image inspect "$image" >/dev/null 2>&1 || fail "no local image '$image' (build it with --target ha --load)"

step "the image"
volumes=$(docker image inspect -f '{{json .Config.Volumes}}' "$image")
[[ $volumes == null || $volumes == '{}' ]] || fail "the image declares volumes: $volumes"
labels=$(docker image inspect -f '{{index .Config.Labels "io.hass.type"}} {{index .Config.Labels "io.hass.arch"}} {{index .Config.Labels "io.hass.version"}}' "$image")
read -r hass_type hass_arch hass_version <<<"$labels"
[[ $hass_type == app ]] || fail "io.hass.type is '$hass_type'"
[[ $hass_arch == aarch64 || $hass_arch == amd64 ]] || fail "io.hass.arch is '$hass_arch'"
[[ -n $hass_version ]] || fail "no io.hass.version"
echo "no volumes; io.hass.type=$hass_type io.hass.arch=$hass_arch io.hass.version=$hass_version"

step "the third-party notices"
notices=$(docker run --rm --entrypoint cat "$image" /app/THIRD-PARTY-NOTICES.txt)
grep -qE '^ +postgresql-18 ' <<<"$notices" || fail "the notices don't list postgresql-18"
grep -qE '^ +postgresql-18-pgvector ' <<<"$notices" || fail "the notices don't list pgvector"
grep -qE '^ +react-aria-components@' <<<"$notices" || fail "the notices don't list the web app's packages"
echo "lists postgresql-18, postgresql-18-pgvector and the web app's packages"

docker volume create "$vol" >/dev/null
on_data sh -c 'printf "%s\n" "{\"log_level\":\"info\",\"ssl\":false,\"certfile\":\"fullchain.pem\",\"keyfile\":\"privkey.pem\"}" >/data/options.json'

# http, or https with the ssl option (step 8); start_args adds /ssl for that step.
scheme=http
start_args=()
start() {
  # As the Supervisor runs an app: Docker's init, no capabilities added. SUPERVISOR_TOKEN is set
  # (to a value no Supervisor knows) so the check below proves Kept doesn't inherit it.
  docker run -d --name "$app" --init -v "$vol:/data" ${start_args[@]+"${start_args[@]}"} \
    -e SUPERVISOR_TOKEN=smoke-not-a-token \
    -e KEPT_HA_TRUST_GROUPS=1 \
    -p 127.0.0.1::8080 "$image" >/dev/null
  port=$(docker port "$app" 8080/tcp | sed -n '1s/.*://p')
  [[ -n $port ]] || fail "no published port"
  base="$scheme://127.0.0.1:$port"
  local t0=$SECONDS deadline=$((SECONDS + BOOT_TIMEOUT)) code=000
  while ((SECONDS < deadline)); do
    [[ $(docker inspect -f '{{.State.Running}}' "$app") == true ]] || fail "the app exited before /readyz answered"
    # -k: step 8's certificate is a throwaway one, signed by itself.
    code=$(curl -sk -o /dev/null -m 2 -w '%{http_code}' "$base/readyz" || true)
    if [[ $code == 200 ]]; then
      echo "/readyz 200 on $base after $((SECONDS - t0)) s"
      return 0
    fi
    sleep 0.5
  done
  fail "/readyz did not return 200 within ${BOOT_TIMEOUT}s (last: $code)"
}

stop() {
  local t0=$SECONDS
  docker stop -t 30 "$app" >/dev/null
  local took=$((SECONDS - t0))
  logs=$(docker logs "$app" 2>&1)
  docker rm "$app" >/dev/null
  # Kept stops, a dump for the next backup is written, Postgres stops.
  ((took < 10)) || fail "the stop took ${took}s (Postgres or Kept didn't stop on TERM)"
  grep -q '^app: database dumped for the backup' <<<"$logs" || fail "the stop wrote no dump"
  grep -q 'database system is shut down' <<<"$logs" || fail "Postgres did not log a clean shutdown"
  grep -q '^app: stopped$' <<<"$logs" || fail "the start script did not finish its stop"
  echo "stopped in ${took}s, Postgres shut down cleanly"
}

find_kept_pid() {
  docker exec "$app" node -e '
    const fs = require("node:fs");
    const pid = fs.readdirSync("/proc").find((p) => {
      try {
        return (
          /^\d+$/.test(p) &&
          p !== String(process.pid) &&
          fs.readFileSync(`/proc/${p}/cmdline`, "utf8").includes("dist/main.js")
        );
      } catch {
        return false;
      }
    });
    process.stdout.write(pid ?? "");
  '
}
# Kept's own environment, one variable a line: it changed its uid, so /proc/<pid>/environ needs
# root with ptrace's capability (--privileged on this one exec).
kept_env() { docker exec --privileged "$app" sh -c "tr '\0' '\n' </proc/$1/environ"; }

step "first start"
start
logs=$(docker logs "$app" 2>&1)
code_lines=$(grep -cE '^KEPT SETUP CODE: [0-9A-HJKMNP-TV-Z]{3}-[0-9A-HJKMNP-TV-Z]{3}$' <<<"$logs" || true)
[[ $code_lines == 1 ]] || fail "first start printed $code_lines setup code lines, expected 1"
code=$(grep -oE '^KEPT SETUP CODE: [0-9A-HJKMNP-TV-Z]{3}-[0-9A-HJKMNP-TV-Z]{3}$' <<<"$logs" | sed 's/.*: //')
grep -qF "app: Kept is at http://homeassistant.local:8080 (change it in Configuration" <<<"$logs" ||
  fail "no 'Kept is at …' line"
grep -q '^app: database created$' <<<"$logs" || fail "no 'database created' line"
setup=$(curl -fsS "$base/api/v1/setup")
[[ $setup == '{"needed":true,"homeAssistant":{"codeNeeded":true}}' ]] ||
  fail "GET /api/v1/setup: '$setup'"
echo "setup code printed once, the address line, $setup"

step "processes, listeners, the Supervisor token"
facts=$(docker exec "$app" node -e '
  const fs = require("node:fs");
  const out = { procs: [], listen: [] };
  for (const pid of fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p))) {
    try {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
      const uid = /^Uid:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))[1];
      // The whole command line: under emulation (amd64 on an arm64 host) an emulator comes first
      // and repeats the program path, so the first few words are not the program arguments.
      out.procs.push({ pid, uid, cmd: cmd.join(" ") });
    } catch {}
  }
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    for (const line of fs.readFileSync(f, "utf8").split("\n").slice(1)) {
      const c = line.trim().split(/\s+/);
      if (c[3] === "0A") out.listen.push(c[1]);
    }
  }
  process.stdout.write(JSON.stringify(out));
')
node -e '
  const f = JSON.parse(process.argv[1]);
  const fail = (m) => { console.error(m); process.exit(1); };
  const pg = f.procs.find((p) => /\/postgres -D/.test(p.cmd));
  if (!pg) fail("no postgres process");
  const kept = f.procs.find((p) => /dist\/main\.js|tracing\.js/.test(p.cmd));
  if (!kept) fail("no kept process");
  if (kept.uid !== "10001") fail(`kept runs as uid ${kept.uid}`);
  // Kept must be the very process the start script signals (no shell in between).
  const parent = f.procs.find((p) => p.pid === kept.pid);
  if (!parent) fail("no kept process");
  // 5432 = 0x1538; 127.0.0.1 = 0100007F in /proc/net/tcp.
  const pgListen = f.listen.filter((l) => l.endsWith(":1538"));
  if (pgListen.length === 0) fail("Postgres listens on no TCP port 5432");
  if (pgListen.some((l) => l !== "0100007F:1538")) fail(`Postgres listens on ${pgListen.join(", ")}`);
  console.log(`postgres uid ${pg.uid}, kept uid ${kept.uid} without SUPERVISOR_TOKEN, Postgres on 127.0.0.1:5432 only`);
' "$facts" || fail "process or listener check failed"
kept_pid=$(find_kept_pid)
[[ -n $kept_pid ]] || fail "no kept process"
kept_env "$kept_pid" >/tmp/kept-ha-smoke-env.$$ || fail "can't read Kept's environment"
if grep -q '^SUPERVISOR_TOKEN=' /tmp/kept-ha-smoke-env.$$; then rm -f /tmp/kept-ha-smoke-env.$$; fail "the kept process holds SUPERVISOR_TOKEN"; fi
grep -q '^KEPT_HA=1$' /tmp/kept-ha-smoke-env.$$ || { rm -f /tmp/kept-ha-smoke-env.$$; fail "the kept process has no KEPT_HA=1"; }
grep -q '^KEPT_TRUSTED_PROXIES=172.30.32.2$' /tmp/kept-ha-smoke-env.$$ || { rm -f /tmp/kept-ha-smoke-env.$$; fail "Kept trusts more than the Supervisor"; }
# No Supervisor here to say its version: setup without the code stays off, even though the
# container was started with KEPT_HA_TRUST_GROUPS=1 (see start()).
grep -q '^KEPT_HA_TRUST_GROUPS=0$' /tmp/kept-ha-smoke-env.$$ || { rm -f /tmp/kept-ha-smoke-env.$$; fail "KEPT_HA_TRUST_GROUPS isn't 0 without a Supervisor"; }
# #376: the link secret is made on the first start, Kept's own and nobody else's, and Kept is told
# where it is; with no Supervisor to send the discovery message to, the log says so.
grep -q '^KEPT_HA_LINK_SECRET_FILE=/data/config/home-assistant-link$' /tmp/kept-ha-smoke-env.$$ || { rm -f /tmp/kept-ha-smoke-env.$$; fail "Kept has no KEPT_HA_LINK_SECRET_FILE"; }
rm -f /tmp/kept-ha-smoke-env.$$
link=$(docker exec "$app" stat -c '%U %a %s' /data/config/home-assistant-link)
[[ $link == 'kept 600 44' ]] || fail "the link secret is '$link', expected Kept's own, 0600, 43 characters and a newline"
grep -qF "app: Home Assistant couldn't be told Kept is here" <<<"$logs" || fail "no line about the discovery message"
[[ $(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -d '{"linkSecret":"not-the-secret"}' "$base/api/v1/home-assistant/link-requests") == 403 ]] ||
  fail "a link request with a wrong secret wasn't refused"
# Kept is the start script's own child, and the start script is the init's (PID 1): TERM goes
# init → script → Kept and Postgres, with no subshell in between to swallow it.
chain=$(docker exec "$app" node -e '
  const ppid = (p) => /^PPid:\s+(\d+)/m.exec(require("node:fs").readFileSync(`/proc/${p}/status`, "utf8"))[1];
  const script = ppid(process.argv[1]);
  process.stdout.write(`${ppid(script)}`);
' "$kept_pid")
[[ $chain == 1 ]] || fail "Kept's parent is not the start script run by the init (its parent's parent is $chain)"
echo "Kept (pid $kept_pid) holds no SUPERVISOR_TOKEN, has KEPT_HA=1"
pg_user=$(docker exec "$app" sh -c 'stat -c %U /data/postgres')
[[ $pg_user == postgres ]] || fail "/data/postgres is owned by $pg_user"

step "set up the instance (the code from the log), so a restore has something to keep"
# Setup must come from Kept's own page (1.14.2): the Origin is Kept's address, as for sign-in below.
status=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -H 'origin: http://homeassistant.local:8080' \
  -d "{\"code\":\"$code\",\"email\":\"smoke@example.com\",\"password\":\"correct horse battery\",\"displayName\":\"Smoke\"}" \
  "$base/api/v1/setup")
[[ $status == 201 ]] || fail "setup answered $status"
[[ $(curl -fsS "$base/api/v1/setup") == '{"needed":false,"homeAssistant":{"codeNeeded":true}}' ]] ||
  fail "setup is still needed after POST"
echo "set up"

step "backup_pre, and the owner login out of Kept's reach"
docker exec "$app" /usr/local/bin/kept-ha-backup
docker exec "$app" test -s /data/backup/kept.pgdump || fail "no dump after backup_pre"
dump_owner=$(docker exec "$app" stat -c %U /data/backup/kept.pgdump)
[[ $dump_owner == postgres ]] || fail "the dump is owned by $dump_owner"
docker exec "$app" sh -c 'cp /data/backup/kept.pgdump /data/kept.pgdump.keep'
if docker exec --user 10001 "$app" cat /data/owner/kept_owner >/dev/null 2>&1; then
  fail "Kept's user can read the owner login's password"
fi
docker exec "$app" test ! -e /run/kept-owner || fail "migrate's copy of the owner password is still there"
echo "dumped (the dump stays); the owner login is root's alone"

step "stop, and a second start on the same /data"
stop
start
logs=$(docker logs "$app" 2>&1)
if grep -q 'KEPT SETUP CODE' <<<"$logs"; then fail "the second start printed a setup code"; fi
if grep -q '^app: database created$' <<<"$logs"; then fail "the second start made a new database"; fi
[[ $(curl -fsS "$base/api/v1/setup") == '{"needed":false,"homeAssistant":{"codeNeeded":true}}' ]] ||
  fail "the second start lost the setup"
echo "same database, no new code"
stop

step "restore: no database, a dump, everything owned by root"
on_data sh -c 'rm -rf /data/postgres && mv /data/kept.pgdump.keep /data/backup/kept.pgdump && chown -R root:root /data'
start
logs=$(docker logs "$app" 2>&1)
grep -q '^app: no database, but a backup brought one: restoring it$' <<<"$logs" || fail "no restore line"
grep -q '^app: database restored from the backup$' <<<"$logs" || fail "the restore didn't finish"
[[ $(curl -fsS "$base/api/v1/setup") == '{"needed":false,"homeAssistant":{"codeNeeded":true}}' ]] ||
  fail "the restored instance is not set up"
if grep -q 'KEPT SETUP CODE' <<<"$logs"; then fail "the restored instance printed a setup code"; fi
# Better Auth checks the Origin against Kept's address (KEPT_PUBLIC_URL, derived here).
status=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -H 'origin: http://homeassistant.local:8080' \
  -d '{"email":"smoke@example.com","password":"correct horse battery"}' "$base/api/v1/auth/sign-in/email")
[[ $status == 200 ]] || fail "sign-in after the restore answered $status"
echo "restored: set up, and the same password signs in"
stop

step "a restore that didn't finish is done again"
on_data sh -c 'touch /data/.restore-pending'
start
logs=$(docker logs "$app" 2>&1)
grep -q "^app: the last restore didn't finish: restoring again$" <<<"$logs" || fail "no retry line"
grep -q '^app: database restored from the backup$' <<<"$logs" || fail "the retried restore didn't finish"
on_data test ! -e /data/.restore-pending || fail "the marker is still there"
[[ $(curl -fsS "$base/api/v1/setup") == '{"needed":false,"homeAssistant":{"codeNeeded":true}}' ]] ||
  fail "the restored-again instance is not set up"
echo "restored again from the dump"
stop

step "ssl on, the key root's alone in a read-only /ssl, as the Let's Encrypt app writes it (#667)"
command -v openssl >/dev/null || fail "openssl is needed to make the step's throwaway certificate"
tls_tmp=$(mktemp -d)
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=homeassistant.local \
  -keyout "$tls_tmp/privkey.pem" -out "$tls_tmp/fullchain.pem" >/dev/null 2>&1 ||
  fail "openssl couldn't make the throwaway certificate"
docker volume create "$ssl_vol" >/dev/null
on_ssl() { docker run --rm -i -v "$ssl_vol:/ssl" --entrypoint sh "$image" -c "$1"; }
on_ssl 'cat >/ssl/fullchain.pem && chown root:root /ssl/fullchain.pem && chmod 0644 /ssl/fullchain.pem' <"$tls_tmp/fullchain.pem"
on_ssl 'cat >/ssl/privkey.pem && chown root:root /ssl/privkey.pem && chmod 0600 /ssl/privkey.pem' <"$tls_tmp/privkey.pem"
ssl_state() { on_ssl 'stat -c "%n %U:%G %a" /ssl/fullchain.pem /ssl/privkey.pem && sha256sum /ssl/fullchain.pem /ssl/privkey.pem' </dev/null; }
ssl_before=$(ssl_state)
grep -qF '/ssl/privkey.pem root:root 600' <<<"$ssl_before" || fail "the test key isn't root:root 0600: $ssl_before"
on_data sh -c 'printf "%s\n" "{\"log_level\":\"info\",\"ssl\":true,\"certfile\":\"fullchain.pem\",\"keyfile\":\"privkey.pem\"}" >/data/options.json'
# Read-only, as the Supervisor maps it (config.yaml `map: ssl`).
scheme=https start_args=(-v "$ssl_vol:/ssl:ro")
start
logs=$(docker logs "$app" 2>&1)
grep -qF 'app: Kept is at https://homeassistant.local:8080' <<<"$logs" || fail "no https 'Kept is at …' line"
copies=$(docker exec "$app" stat -c '%n %U:%G %a' /run/kept-tls /run/kept-tls/cert.pem /run/kept-tls/key.pem) ||
  fail "no private copy in /run/kept-tls"
[[ $copies == $'/run/kept-tls kept:kept 700\n/run/kept-tls/cert.pem kept:kept 400\n/run/kept-tls/key.pem kept:kept 400' ]] ||
  fail "the private copies are: $copies"
kept_pid=$(find_kept_pid)
[[ -n $kept_pid ]] || fail "no kept process"
tls_env=$(kept_env "$kept_pid" | grep '^KEPT_TLS_' | sort) || fail "can't read Kept's environment"
[[ $tls_env == $'KEPT_TLS_CERT_FILE=/run/kept-tls/cert.pem\nKEPT_TLS_KEY_FILE=/run/kept-tls/key.pem' ]] ||
  fail "Kept's TLS files are: $tls_env"
if grep -q 'PRIVATE KEY' <<<"$logs"; then fail "the log holds the private key"; fi
[[ $(ssl_state) == "$ssl_before" ]] || fail "/ssl changed: $(ssl_state)"
echo "https from Kept's own copies (kept:kept 0400 in a 0700 folder); /ssl untouched"
stop

step "ssl on, with the key file missing: the start stops and says which"
on_data sh -c 'printf "%s\n" "{\"log_level\":\"info\",\"ssl\":true,\"certfile\":\"fullchain.pem\",\"keyfile\":\"missing.pem\"}" >/data/options.json'
docker run -d --name "$app" --init -v "$vol:/data" -v "$ssl_vol:/ssl:ro" "$image" >/dev/null
deadline=$((SECONDS + BOOT_TIMEOUT))
while [[ $(docker inspect -f '{{.State.Running}}' "$app") == true ]]; do
  ((SECONDS < deadline)) || fail "the app is still running with the key file missing"
  sleep 0.5
done
exit_code=$(docker inspect -f '{{.State.ExitCode}}' "$app")
logs=$(docker logs "$app" 2>&1)
docker rm "$app" >/dev/null
[[ $exit_code != 0 ]] || fail "the app exited 0 with the key file missing"
grep -F 'keyfile' <<<"$logs" | grep -qF '/ssl/missing.pem' || fail "no line naming keyfile and /ssl/missing.pem"
echo "stopped (exit $exit_code): $(grep -F 'keyfile' <<<"$logs" | head -1)"

step "the AppArmor profile, enforced: native modules, a PDF, a PDF's picture (#778)"
under_apparmor() {
  aa_tmp=$(mktemp -d)
  # Its own name, so a real app on this host keeps its profile.
  sed "s/^profile kept /profile $run_id /" "$(dirname "$0")/../homeassistant/kept/apparmor.txt" >"$aa_tmp/profile"
  grep -q "^profile $run_id " "$aa_tmp/profile" || fail "apparmor.txt has no 'profile kept' line"
  # Set first: an interrupt while it loads still unloads it (cleanup).
  aa_profile=$run_id
  sudo -n apparmor_parser -r -K "$aa_tmp/profile" || fail "apparmor.txt doesn't load"
  cat >"$aa_tmp/check.cjs" <<'JS'
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const fail = (m) => {
  console.log(m);
  process.exit(1);
};
const confinement = fs.readFileSync('/proc/self/attr/current', 'utf8').trim();
if (!/^kept-ha-smoke-\S+ \(enforce\)$/.test(confinement)) fail(`not confined: ${confinement}`);

// Every native module the image ships, so a new one the profile has no rule for fails here too.
const store = '/app/node_modules/.pnpm';
// pnpm links a package from several folders: each file counts once.
const modules = [
  ...new Set(
    fs
      .readdirSync(store, { recursive: true })
      .filter((p) => p.endsWith('.node'))
      .map((p) => fs.realpathSync(path.join(store, p))),
  ),
];
if (modules.length < 3) fail(`only ${modules.length} native modules found: ${modules}`);
const refused = [];
for (const file of modules) {
  try {
    process.dlopen({ exports: {} }, file);
  } catch (e) {
    refused.push(`${path.basename(file)}: ${e.message}`);
  }
}
if (refused.length > 0) fail(`native modules that don't load: ${refused.join('; ')}`);

// Kept's own children: the report renderer with Kept's fonts, then the PDF reader on what it made.
const server = '/app/apps/server';
const dist = `${server}/dist`;
const dir = fs.mkdtempSync('/tmp/smoke-');
const run = (...args) => {
  try {
    return execFileSync(process.execPath, args, { stdio: 'pipe', encoding: 'utf8' });
  } catch (e) {
    return fail(`${path.basename(args[0])}: ${String(e.stderr).slice(0, 600)}`);
  }
};
fs.writeFileSync(`${dir}/data.json`, '{}');
fs.writeFileSync(`${dir}/smoke.typ`, '#set text(font: "IBM Plex Sans", fallback: false)\nKept');
run(`${dist}/reports/render/child.mjs`, dir, `${dir}/smoke.typ`, `${server}/assets/fonts`);
const pdf = fs.readFileSync(`${dir}/out.pdf`, 'latin1');
if (!pdf.startsWith('%PDF-')) fail('no PDF');
if (!pdf.includes('IBMPlexSans')) fail("the PDF doesn't use Kept's fonts");
const page = JSON.parse(
  run(`${dist}/files/pdf-worker.mjs`, '--render', `${dir}/out.pdf`, `${dir}/out.png`, '400', '1000'),
);
if (page.text !== 'Kept') fail(`the PDF reads '${page.text}'`);
if (fs.readFileSync(`${dir}/out.png`, 'latin1').slice(1, 4) !== 'PNG') fail('no picture');
console.log(`${modules.length} native modules load, a PDF and its picture are made`);
JS
  local out
  out=$(docker run --rm -i --user 10001 --security-opt "apparmor=$aa_profile" --entrypoint node \
    "$image" - <"$aa_tmp/check.cjs") || fail "under the AppArmor profile: $out"
  echo "$out"
}
# Docker's own word for it: a daemon in a VM or without root can lack what this host has.
if [[ $(docker info -f '{{.SecurityOptions}}' 2>/dev/null) == *name=apparmor* ]] &&
  command -v apparmor_parser >/dev/null && sudo -n true 2>/dev/null; then
  under_apparmor
elif [[ ${KEPT_SMOKE_APPARMOR:-} == required ]]; then
  fail "AppArmor can't be used on this host, and it is required"
else
  echo "skipped: Docker has no AppArmor here, or there is no root to load a profile with"
fi
