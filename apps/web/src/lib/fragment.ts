/** What every token Kept mails or shows looks like: base64url or letters, never short. */
const TOKEN = /^[A-Za-z0-9_-]{6,}$/;

/**
 * Tokens in the URL fragment (D181): `#token=abc` (magic links) or a bare `#abc` (invites,
 * `/invite#<token>`). The fragment is never sent to the server. Either form must have a token's
 * shape: a link cut short (`#token=%E0%A4%A`) reads as incomplete here, not as a token the server
 * then calls invalid.
 */
export function tokenFromHash(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  let token: string;
  if (raw.includes('=')) {
    token = new URLSearchParams(raw).get('token')?.trim() ?? '';
  } else {
    try {
      token = decodeURIComponent(raw).trim();
    } catch {
      return null;
    }
  }
  return TOKEN.test(token) ? token : null;
}
