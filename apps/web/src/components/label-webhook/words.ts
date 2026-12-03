/**
 * The label webhook's words: why a delivery failed (a test result's `error`), and the header-name
 * and address rules the form checks before the server does (`apps/server/src/label-webhook/config.ts`).
 */
import { useLingui } from '@lingui/react/macro';
import type { LabelWebhook } from '@/api/label-webhook/types';

const HEADER_RE = /^[A-Za-z][A-Za-z0-9-]{0,99}$/;
const BLOCKED = new Set([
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

/** Whether a header name can't be used (empty is fine: no header). */
export function headerNameProblem(raw: string): boolean {
  const name = raw.trim();
  if (name === '') return false;
  const lower = name.toLowerCase();
  return (
    !HEADER_RE.test(name) || BLOCKED.has(lower) || BLOCKED_PREFIXES.some((p) => lower.startsWith(p))
  );
}

const normalUrl = (raw: string): string => {
  try {
    return new URL(raw.trim()).toString();
  } catch {
    return raw.trim();
  }
};

/** Whether the typed address and header name are the saved ones (the secret stays with them). */
export function sameTarget(saved: LabelWebhook, url: string, headerName: string): boolean {
  return normalUrl(saved.url) === normalUrl(url) && (saved.headerName ?? '') === headerName.trim();
}

export function useReasonWords() {
  const { t } = useLingui();
  return (reason: string | undefined): string => {
    if (!reason) return t`The receiver didn't take the label.`;
    if (reason === 'timeout') return t`The receiver didn't answer in time.`;
    if (reason === 'network') return t`Kept couldn't reach the receiver.`;
    if (reason === 'private_address')
      return t`That address is on a private network. An instance admin can allow it in Admin → Settings.`;
    if (reason === 'redirect_refused')
      return t`The receiver answered with a redirect, which Kept doesn't follow. Use the address it leads to.`;
    const status = /^http_(\d+)$/.exec(reason)?.[1];
    if (status) return t`The receiver answered ${status} and refused the label.`;
    return t`The receiver didn't take the label.`;
  };
}

/**
 * The secret as the server takes it: printable ASCII, at most 512 characters, spaces only inside
 * (`Bearer abc` is fine, a space at either end or a tab is not).
 */
export const secretProblem = (raw: string): boolean =>
  raw.length > 512 || !/^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(raw);

/** What the server refuses about an address before it looks at the rest: a #fragment, over 500. */
export function urlProblem(raw: string): 'fragment' | 'long' | null {
  const url = raw.trim();
  if (url.includes('#')) return 'fragment';
  return url.length > 500 ? 'long' : null;
}
