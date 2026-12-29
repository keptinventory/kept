#!/usr/bin/env node
// The Home Assistant app's options as Kept's environment (D272; the app spec's §5.4 and §7).
//
// Home Assistant writes the options a person sets (homeassistant/kept/config.yaml `schema`) to
// /data/options.json. kept-ha-start runs this as root before anything else and sources what it
// prints: `export NAME='value'` lines, each value quoted for the shell. Lines for the person go to
// stderr, which is the app's Log tab; no value of a secret option is ever in one.
//
// Kept's address (KEPT_PUBLIC_URL) is the `public_url` option, or, when that is empty,
// `http://<Home Assistant's host name>.local:<the app's host port>` from the Supervisor (`GET /info`
// and `GET /addons/self/info`, which every app may call without extra permissions). The guess
// assumes mDNS works on the network; the option is the fix when it doesn't.
//
// It also tells Home Assistant that Kept is here (#376), the Supervisor's discovery
// (POST /discovery, for the `kept` integration this app's config.yaml lists under `discovery`):
// Kept's address on Home Assistant's internal network and the app's link secret, made once into
// /data/config/home-assistant-link. Only Home Assistant Core reads a discovery message. The
// secret lets the Kept integration ask to be linked; a person signed in to Kept approves it
// (apps/server/src/homeassistant/link.ts). A failed send is said in the log, and Kept still starts.
//
//   node options.mjs [--options /data/options.json] [--link-secret /data/config/home-assistant-link]
import { randomBytes } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];
const CONTAINER_PORT = '8080/tcp';
const SSL_DIR = '/ssl';
/** A file name inside /ssl: no directory part, no dot-dot. */
const SSL_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** The variables this writes that hold a secret (a password, a client secret, a login in a URL).
 * kept-ha-start starts Postgres without them (its PG_ENV_UNSET; scripts/ha-app.test.mjs). */
export const SECRET_VARIABLES = [
  'KEPT_SMTP_URL',
  'KEPT_OIDC_CLIENT_SECRET',
  'KEPT_GOOGLE_CLIENT_SECRET',
  'KEPT_APPRISE_URL',
];

/** Kept's bounds for KEPT_MAX_FILE_MB (apps/server/src/config/env.ts). */
const MAX_FILE_MB = [1, 2048];
const HTTP_SIGN_IN_DAYS = [1, 30];
/** The OIDC options: any of them set without a working issuer and client id is said in the log. */
const OIDC_OPTIONS = [
  'oidc_issuer',
  'oidc_client_id',
  'oidc_client_secret',
  'oidc_name',
  'oidc_autoprovision_domains',
  'oidc_autoprovision_groups',
  'oidc_groups_claim',
  'oidc_scopes',
];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** An http(s) origin with no path, query or fragment, without a trailing slash; else null. */
function originOnly(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** One entry of KEPT_EXTRA_ADDRESSES as Kept reads it, or null for what Kept would refuse
 * (apps/server/src/auth/addresses.ts; scripts/ha-options.test.mjs holds the two together). */
function extraAddress(value) {
  if (!/^https?:\/\/[^\s%*?#\\/]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    // After parsing too: IDNA maps forms such as U+FF0A to `*`, and U+FF0C to `,`.
    if (!url.hostname || url.hostname.endsWith('.') || /[*?,]/.test(url.origin)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** The first Supervisor that removes a client's X-Remote-User-Groups and sets its own
 * (home-assistant/supervisor #7398): setup without the code trusts that header. */
export const TRUSTED_GROUPS_SUPERVISOR = [2026, 10, 4];

/** Whether `version` (`YYYY.M.P`, maybe with a suffix) is at least `min`; false when unreadable. */
export function atLeast(version, min) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(typeof version === 'string' ? version : '');
  if (!m) return false;
  for (let i = 0; i < 3; i++) {
    const a = Number(m[i + 1]);
    if (a !== min[i]) return a > min[i];
  }
  return true;
}

/**
 * The environment Kept gets from the options, and the lines to log.
 * `info` is the Supervisor's `/info` data (host name, and the Supervisor's own version), `self` its
 * `/addons/self/info` data; either may be null (the Supervisor didn't answer): then the defaults
 * hold. Both are open to every app; `/supervisor/info` would need `hassio_api`.
 */
export function appEnv({ options, info, self }) {
  const opts = options ?? {};
  const env = {};
  const lines = [];

  let ssl = opts.ssl === true;
  if (ssl) {
    const cert = text(opts.certfile) || 'fullchain.pem';
    const key = text(opts.keyfile) || 'privkey.pem';
    if (SSL_FILE.test(cert) && SSL_FILE.test(key) && !cert.includes('..') && !key.includes('..')) {
      // The files in /ssl: kept-ha-start copies them for Kept's user and points these at the
      // copies (#667), since the key is often root's alone.
      env.KEPT_TLS_CERT_FILE = `${SSL_DIR}/${cert}`;
      env.KEPT_TLS_KEY_FILE = `${SSL_DIR}/${key}`;
    } else {
      ssl = false;
      lines.push(
        'https is off: certfile and keyfile are file names in /ssl, like fullchain.pem and privkey.pem.',
      );
    }
  }

  const ports = self && typeof self.network === 'object' ? self.network : null;
  const hostPort = ports ? ports[CONTAINER_PORT] : 8080;
  const portOff = ports !== null && (hostPort === null || hostPort === undefined);
  const host = text(info?.hostname) || 'homeassistant';
  const derived = `${ssl ? 'https' : 'http'}://${host}.local:${portOff ? 8080 : hostPort}`;

  const asked = text(opts.public_url);
  const given = asked ? originOnly(asked) : null;
  if (asked && !given) {
    lines.push(
      `Kept's address "${asked}" is ignored: it must be http(s)://host[:port], with no path.`,
    );
  }
  env.KEPT_PUBLIC_URL = given ?? derived;
  lines.unshift(
    given
      ? `Kept is at ${env.KEPT_PUBLIC_URL}`
      : `Kept is at ${env.KEPT_PUBLIC_URL} (change it in Configuration: "Kept's address")`,
  );
  if (portOff) {
    lines.push(
      "Kept's port is off (Configuration → Network): labels, phones and mail links need it. Inside Home Assistant, Kept still opens from the sidebar.",
    );
  }

  if (atLeast(info?.supervisor, TRUSTED_GROUPS_SUPERVISOR)) {
    env.KEPT_HA_TRUST_GROUPS = '1';
  } else {
    // Always written, so a value the container was started with never gets through.
    env.KEPT_HA_TRUST_GROUPS = '0';
    lines.push(
      `Setup without the code for a Home Assistant administrator needs Supervisor ${TRUSTED_GROUPS_SUPERVISOR.join('.')} or later (this one: ${info?.supervisor || 'unknown'}); the setup code is needed.`,
    );
  }

  env.KEPT_LOG_LEVEL = LOG_LEVELS.includes(opts.log_level) ? opts.log_level : 'info';
  const smtpUrl = text(opts.smtp_url);
  if (smtpUrl) env.KEPT_SMTP_URL = smtpUrl;
  const smtpFrom = text(opts.smtp_from);
  if (smtpFrom) env.KEPT_SMTP_FROM = smtpFrom;

  signIn(opts, env, lines);

  // Apprise channels (D232) go through this Apprise API server; unset, nobody can add one. It may
  // carry a login, so its value is never in a log line.
  const apprise = text(opts.apprise_url);
  if (apprise && httpUrl(apprise)) {
    env.KEPT_APPRISE_URL = apprise;
  } else if (apprise) {
    lines.push(
      'The Apprise server is ignored: it must be an http(s) URL, like http://apprise:8000.',
    );
  }

  // Unset: Admin → Settings decides; set, it locks sign-up open or closed.
  const signup = String(opts.signup_open ?? '').trim();
  if (signup === 'true' || signup === 'false') env.KEPT_SIGNUP_OPEN = signup;

  // HSTS (#403): Kept on https here shares Home Assistant's host name, and a browser applies HSTS
  // to every port on it, 8123 included. off sends max-age=0; unset, Kept's default (on) holds.
  const hsts = opts.hsts === true ? 'on' : opts.hsts === false ? 'off' : text(opts.hsts);
  if (hsts === 'on' || hsts === 'off') env.KEPT_HSTS = hsts;

  // Sign-in length over plain http (#404). Most app installs are on http://<host>.local:<port>.
  const signInDays = opts.http_sign_in_days;
  if (signInDays !== undefined && signInDays !== null && signInDays !== '') {
    const days = Number(signInDays);
    if (Number.isInteger(days) && days >= HTTP_SIGN_IN_DAYS[0] && days <= HTTP_SIGN_IN_DAYS[1]) {
      env.KEPT_HTTP_SIGN_IN_DAYS = String(days);
    } else {
      lines.push(
        `The sign-in length is ignored: a whole number of days from ${HTTP_SIGN_IN_DAYS[0]} to ${HTTP_SIGN_IN_DAYS[1]}. Kept's default (12 hours over http) holds.`,
      );
    }
  }

  // More than one address (#405): Kept stops at startup on a bad one or a mix of http and https,
  // so each is left out and said in the Log tab, by its place in the list, never its text: a value
  // this wrong may hold half a password. A login may hold a comma, so it's looked for before
  // anything splits the value (`@`, and the forms IDNA maps to it).
  const extraList = text(opts.extra_addresses);
  if (/[@＠﹫]/.test(extraList)) {
    lines.push(
      'Extra addresses are ignored: one has a login. Write each address alone, with no user or password.',
    );
  } else if (extraList) {
    const extras = [];
    const main = new URL(env.KEPT_PUBLIC_URL);
    const entries = extraList
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    for (const [i, entry] of entries.entries()) {
      const origin = extraAddress(entry);
      const shown = `Extra address ${i + 1}`;
      if (!origin) {
        lines.push(
          `${shown} is ignored: it must be exactly http(s)://host[:port], with no wildcard or path.`,
        );
      } else if (new URL(origin).protocol !== main.protocol) {
        lines.push(`${shown} is ignored: every address uses ${main.protocol}//, as Kept's does.`);
      } else if (origin !== main.origin && !extras.includes(origin)) {
        extras.push(origin);
      }
    }
    if (extras.length > 0) {
      env.KEPT_EXTRA_ADDRESSES = extras.join(',');
      lines.push(`Kept also answers at ${extras.join(', ')}`);
    }
  }

  const maxFile = opts.max_file_mb;
  if (maxFile !== undefined && maxFile !== null && maxFile !== '') {
    const mb = Number(maxFile);
    if (Number.isInteger(mb) && mb >= MAX_FILE_MB[0] && mb <= MAX_FILE_MB[1]) {
      env.KEPT_MAX_FILE_MB = String(mb);
    } else {
      lines.push(
        `The upload limit is ignored: a whole number of MB from ${MAX_FILE_MB[0]} to ${MAX_FILE_MB[1]}. Kept's default (25 MB) holds.`,
      );
    }
  }
  return { env, lines };
}

/**
 * OIDC and Google sign-in, under Kept's own rules (apps/server/src/config/env.ts): OIDC needs an
 * http(s) issuer and a client id, Google its client id and secret together, the provider's name is
 * at most 60 characters. What Kept would refuse at boot is left out and said in the log, so the app
 * still starts, with that sign-in off. Empty is unset. No log line holds a client secret.
 *
 * The provider sends people back to Kept's own address, never to ingress: the line that says a
 * sign-in is on names the redirect URL to register (apps/server/src/auth/oidc.ts, google.ts).
 */
function signIn(opts, env, lines) {
  const issuer = text(opts.oidc_issuer);
  const clientId = text(opts.oidc_client_id);
  const anyOidc = OIDC_OPTIONS.some((name) => text(opts[name]));
  if (issuer && clientId && httpUrl(issuer)) {
    env.KEPT_OIDC_ISSUER = issuer;
    env.KEPT_OIDC_CLIENT_ID = clientId;
    const secret = text(opts.oidc_client_secret);
    if (secret) env.KEPT_OIDC_CLIENT_SECRET = secret;
    const name = text(opts.oidc_name);
    if (name.length > 60) {
      lines.push('The OIDC sign-in name is ignored: 60 characters at most. "OIDC" holds.');
    } else if (name) {
      env.KEPT_OIDC_NAME = name;
    }
    const passed = {
      oidc_autoprovision_domains: 'KEPT_OIDC_AUTOPROVISION_DOMAINS',
      oidc_autoprovision_groups: 'KEPT_OIDC_AUTOPROVISION_GROUPS',
      oidc_groups_claim: 'KEPT_OIDC_GROUPS_CLAIM',
      oidc_scopes: 'KEPT_OIDC_SCOPES',
    };
    for (const [option, variable] of Object.entries(passed)) {
      const value = text(opts[option]);
      if (value) env[variable] = value;
    }
    lines.push(`OIDC sign-in is configured. Redirect URL to register: ${callbackUrl(env, 'oidc')}`);
  } else if (issuer && clientId) {
    lines.push(
      'OIDC sign-in is off: the issuer must be an http(s) URL, as its discovery document states it.',
    );
  } else if (anyOidc) {
    lines.push('OIDC sign-in is off: it needs both the issuer and the client id.');
  }

  const googleId = text(opts.google_client_id);
  const googleSecret = text(opts.google_client_secret);
  if (googleId && googleSecret) {
    env.KEPT_GOOGLE_CLIENT_ID = googleId;
    env.KEPT_GOOGLE_CLIENT_SECRET = googleSecret;
    lines.push(
      `Google sign-in is configured. Redirect URL to register: ${callbackUrl(env, 'google')}`,
    );
    if (!googleAccepts(env.KEPT_PUBLIC_URL)) {
      lines.push(
        'Google refuses this redirect URL: it needs Kept\'s address on https with a public domain name, not http, a .local name or an IP address. Set "Kept\'s address" to one (for example a DuckDNS name, with "https on Kept\'s port").',
      );
    }
  } else if (googleId || googleSecret) {
    lines.push('Google sign-in is off: it needs both the client id and the client secret.');
  }
}

/** Kept's callback for a provider (Better Auth's `/callback/<provider id>` under AUTH_BASE_PATH). */
const callbackUrl = (env, provider) =>
  new URL(`/api/v1/auth/callback/${provider}`, env.KEPT_PUBLIC_URL).toString();

/**
 * Whether Google takes `<address>/api/v1/auth/callback/google` as a redirect URI: https, and a
 * host that is a domain name, not `.local` or an IP address (Google's OAuth 2.0 web server
 * guide's redirect URI rules; localhost aside, which no Home Assistant address is).
 */
function googleAccepts(address) {
  try {
    const { protocol, hostname } = new URL(address);
    if (protocol !== 'https:') return false;
    const host = hostname.toLowerCase();
    if (host.endsWith('.local') || host.startsWith('[')) return false;
    return !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  } catch {
    return false;
  }
}

/** Whether `value` is an http(s) URL as Kept's own check takes one (zod's `z.url()` with an
 * http(s) protocol): the scheme and `//`, so `http:foo` is refused here, not by a Kept that then
 * won't start. */
function httpUrl(value) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** `export NAME='value'` lines, each value single-quoted for a POSIX shell. */
export function shellExports(env) {
  let out = '';
  for (const [name, value] of Object.entries(env)) {
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) throw new Error(`not a variable name: ${name}`);
    out += `export ${name}='${String(value).replaceAll("'", "'\\''")}'\n`;
  }
  return out;
}

/** The integration's domain: what config.yaml's `discovery` lists and the message names. */
export const DISCOVERY_SERVICE = 'kept';
/** The port Kept listens on inside the container: Home Assistant reaches it there on its internal
 * network, whatever host port (or none) the person mapped. */
const INTERNAL_PORT = 8080;
/** A link secret as this script writes it: 32 random bytes, base64url. */
const LINK_SECRET = /^[A-Za-z0-9_-]{43}$/;

/** The secret in `text` when it is one this script wrote, else null. */
export function readLinkSecret(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  return LINK_SECRET.test(value) ? value : null;
}

export const newLinkSecret = () => randomBytes(32).toString('base64url');

/**
 * The discovery message for the Kept integration, or null without the app's host name. `host` is
 * the app's name on Home Assistant's internal network (`/addons/self/info`'s `hostname`), `ssl`
 * whether Kept serves https on its port (the `ssl` option; the certificate names Kept's address,
 * not this host name).
 */
export function discoveryMessage({ self, ssl, linkSecret }) {
  const host = text(self?.hostname);
  if (!host || !readLinkSecret(linkSecret)) return null;
  return {
    service: DISCOVERY_SERVICE,
    config: { host, port: INTERNAL_PORT, ssl: ssl === true, link_secret: linkSecret },
  };
}

/** The app's link secret, made on the first start and kept in `file` (root's until the start
 * script hands /data/config to Kept's user). */
async function linkSecretAt(file) {
  try {
    const kept = readLinkSecret(await readFile(file, 'utf8'));
    if (kept) return kept;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const made = newLinkSecret();
  await writeFile(`${file}.tmp`, `${made}\n`, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
  return made;
}

/** POST a JSON body to a Supervisor endpoint; its `data`, or null on any failure. */
async function supervisorPost(path, body) {
  return supervisor(path, { method: 'POST', body: JSON.stringify(body) });
}

/** GET a Supervisor endpoint's `data`, or null (no token, no answer, an error). */
async function supervisor(path, init = {}) {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`http://supervisor${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body && typeof body.data === 'object' ? body.data : null;
  } catch {
    return null;
  }
}

async function main() {
  const at = process.argv.indexOf('--options');
  const file = at > 0 ? process.argv[at + 1] : '/data/options.json';
  let options = {};
  try {
    options = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error(`${file} is not valid JSON`);
  }
  const [info, self] = await Promise.all([supervisor('/info'), supervisor('/addons/self/info')]);
  const { env, lines } = appEnv({ options, info, self });
  const linkAt = process.argv.indexOf('--link-secret');
  if (linkAt > 0) {
    // A secret that can't be read or written turns linking off; Kept still starts.
    const linkSecret = await linkSecretAt(process.argv[linkAt + 1]).catch(() => null);
    const message = discoveryMessage({ self, ssl: Boolean(env.KEPT_TLS_CERT_FILE), linkSecret });
    const sent = message ? await supervisorPost('/discovery', message) : null;
    lines.push(
      sent
        ? 'Home Assistant knows Kept is here: add the Kept integration from Settings → Devices & services.'
        : "Home Assistant couldn't be told Kept is here: set up the Kept integration with Kept's address and a token.",
    );
  }
  for (const line of lines) process.stderr.write(`app: ${line}\n`);
  process.stdout.write(shellExports(env));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    process.stderr.write(`app: ${err.message}\n`);
    process.exit(1);
  });
}
