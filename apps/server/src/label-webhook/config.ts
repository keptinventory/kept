import {
  type Aad,
  type Keyring,
  type MasterKey,
  open,
  type Sealed,
  seal,
} from '../crypto/envelope.js';
import { invalid } from '../http/errors.js';
import { parseWebhookUrl } from '../webhooks/service.js';

// A location's label webhook (kept#624): the secret (optional), the free parameters and a bound
// copy of the target (url, header name), sealed together as `label_webhooks|<id>|config`. The
// plain `url` and `header_name` columns stay for the settings page; what is sent to comes from
// the sealed copy, and a column that no longer matches it stops the send
// (`resolveLabelWebhookTarget`). The secret is never answered, logged or audited.

export type LabelWebhookConfig = {
  secret: string | null;
  params: Record<string, string>;
  url: string;
  headerName: string | null;
};

const URL_MAX = 500;
export const MAX_SECRET_CHARS = 512;
export const MAX_PARAMS = 20;
export const MAX_PARAM_VALUE_CHARS = 200;

export const labelWebhookAad = (id: string): Aad => ({
  table: 'label_webhooks',
  rowId: id,
  fieldKey: 'config',
});

export function sealLabelWebhookConfig(
  master: MasterKey,
  id: string,
  config: LabelWebhookConfig,
): Sealed {
  return seal(master, JSON.stringify(config), labelWebhookAad(id));
}

/**
 * Thrown when a saved sealed configuration can't be opened: this server's keys don't open it (a
 * restore without the secret key, a changed or lost KEPT_SECRET_KEY) or its content is damaged.
 * The cause is left out on purpose: nothing of the sealed value goes into the message.
 */
export class LabelWebhookUnreadable extends Error {
  constructor(message = 'The sealed label webhook configuration cannot be opened.') {
    super(message);
    this.name = 'LabelWebhookUnreadable';
  }
}

export function openLabelWebhookConfig(
  keyring: Keyring,
  id: string,
  sealed: Sealed,
): LabelWebhookConfig {
  const bad = () =>
    new LabelWebhookUnreadable('The sealed label webhook configuration is malformed.');
  let plain: string;
  try {
    plain = open(keyring, sealed, labelWebhookAad(id)).toString('utf8');
  } catch {
    throw new LabelWebhookUnreadable();
  }
  // Not JSON at all is the same fault as JSON of the wrong shape, with the same fixed message
  // (a SyntaxError's own text could quote the opened content).
  let parsed: ReturnType<typeof JSON.parse>;
  try {
    parsed = JSON.parse(plain);
  } catch {
    throw bad();
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.url !== 'string') throw bad();
  const { secret, params, headerName } = parsed;
  if (secret !== null && typeof secret !== 'string') throw bad();
  if (headerName !== null && typeof headerName !== 'string') throw bad();
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw bad();
  for (const v of Object.values(params)) if (typeof v !== 'string') throw bad();
  return { secret, params: { ...params }, url: parsed.url, headerName };
}

/** Thrown when the plain url/header columns differ from the sealed copy. Carries no value. */
export class LabelWebhookTargetMismatch extends Error {
  constructor() {
    super('The label webhook target no longer matches its sealed configuration.');
    this.name = 'LabelWebhookTargetMismatch';
  }
}

/**
 * The target to send to, taken from the OPENED (sealed) config, never from the plain columns.
 * A row whose columns were changed without resealing (database access, a restore) fails here.
 */
export function resolveLabelWebhookTarget(
  row: { url: string; headerName: string | null },
  opened: LabelWebhookConfig,
): { url: string; headerName: string | null } {
  if (row.url !== opened.url || row.headerName !== opened.headerName) {
    throw new LabelWebhookTargetMismatch();
  }
  return { url: opened.url, headerName: opened.headerName };
}

/** The address as saved: http or https (any case), a host, no credentials, no #fragment. */
export function labelWebhookUrl(raw: string): string {
  // `https://x/#` parses with an empty hash and would keep the `#`; refuse any `#`.
  if (raw.includes('#')) throw invalid('url: no #fragment.');
  const url = parseWebhookUrl(raw);
  if (!url.hostname) throw invalid('url: an address with a host name.');
  // Normalising percent-encodes, so the stored form can be longer than what was typed; the
  // column's CHECK is on the stored form.
  const saved = url.toString();
  if (saved.length > URL_MAX) throw invalid(`url: at most ${URL_MAX} characters.`);
  return saved;
}

const HEADER_RE = /^[A-Za-z][A-Za-z0-9-]{0,99}$/;
const BLOCKED_HEADERS = new Set([
  'host',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'expect',
  'upgrade',
  'te',
  'trailer',
  'user-agent',
  'accept-encoding',
  'cookie',
]);
const BLOCKED_PREFIXES = ['content-', 'kept-', 'proxy-'];

/** The header the secret travels in; empty means none. Allowlist plus names Kept or HTTP own. */
export function headerNameOf(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim();
  if (name === '') return null;
  const lower = name.toLowerCase();
  if (
    !HEADER_RE.test(name) ||
    BLOCKED_HEADERS.has(lower) ||
    BLOCKED_PREFIXES.some((p) => lower.startsWith(p))
  ) {
    throw invalid('header name: letters, digits and hyphens, not one Kept or HTTP itself uses.');
  }
  return name;
}

/** Free parameters sent along in every payload: at most 20, short names and values. */
export function paramsOf(raw: unknown): Record<string, string> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw invalid('params: an object.');
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_PARAMS) throw invalid(`params: at most ${MAX_PARAMS}.`);
  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(key)) {
      throw invalid('params: names of letters, digits, _ . - (at most 64).');
    }
    if (typeof value !== 'string' || value.length > MAX_PARAM_VALUE_CHARS) {
      throw invalid(`params: values are text of at most ${MAX_PARAM_VALUE_CHARS} characters.`);
    }
    out[key] = value;
  }
  return out;
}

const SECRET_RE = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/;

/**
 * The secret as given: printable ASCII, at most 512 characters. Spaces inside are fine, so a value
 * like `Bearer abc` can be saved; none at the start or end. No tab and no line break (the value
 * travels in a header, so a CR or LF would inject one).
 */
export function secretOf(raw: string): string {
  if (!raw || raw.length > MAX_SECRET_CHARS || !SECRET_RE.test(raw)) {
    throw invalid(
      `secret: printable characters, no space at the start or end, at most ${MAX_SECRET_CHARS}.`,
    );
  }
  return raw;
}
