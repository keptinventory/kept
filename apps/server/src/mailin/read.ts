import { convert } from 'html-to-text';
import { Parser } from 'htmlparser2';
import { simpleParser } from 'mailparser';

// What an emailed receipt is made of (1.4, D231): its sender, subject and date, and either its
// receipt files (the photos and PDFs attached to it) or, when it has none, its body as text, which
// the job keeps as a one-page PDF (reports/template/email.typ). Nothing here trusts the mail: the
// From address is only a filter (it can be forged), the files are sniffed again when they are
// ingested, and the text reaches the model as data (the receipt prompt's rules).

/** The most files one message gives a receipt (a capture takes 20). */
export const MAX_FILES = 10;
/** An inline logo or a tracking pixel is not a receipt: images below this are skipped. */
export const MIN_IMAGE_BYTES = 4096;
/** The most body text kept as a page. */
export const MAX_TEXT = 20_000;
/** The most HTML looked at, in characters: only MAX_TEXT of its text is kept, and the parser's time
 * grows faster than the HTML does. A longer mail is read up to here. */
export const MAX_HTML = 500_000;
/** HTML nested deeper than this is not turned into text. The parser gets slower with every open
 * element, and real mail stays far below it. */
export const MAX_HTML_DEPTH = 1000;
/** A body shorter than this ("Sent from my phone") is not a receipt. */
export const MIN_TEXT = 40;

export type MailFile = { bytes: Buffer; contentType: string; filename: string | null };
export type Paragraph = { text: string; rtl: boolean };

export type ReadMail = {
  from: string | null;
  subject: string | null;
  date: Date | null;
  files: MailFile[];
  /** The body, when no file was attached; null when there is nothing worth keeping. */
  body: Paragraph[] | null;
};

const RECEIPT_TYPE = /^(image\/(jpeg|png|webp|heic|heif|avif|gif)|application\/pdf)$/;

/** Whether a paragraph reads right to left: its first strong letter is Arabic or Hebrew. */
export function isRtl(text: string): boolean {
  const m = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]|[֐-ࣿיִ-﷿ﹰ-﻿]/.exec(text);
  return !!m && /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(m[0]);
}

/** The body's text as paragraphs: blank lines split them, runs of spaces collapse. */
export function paragraphsOf(text: string): Paragraph[] {
  return text
    .slice(0, MAX_TEXT)
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean)
    .map((p) => ({ text: p, rtl: isRtl(p) }));
}

/** Whether HTML nests elements deeper than MAX_HTML_DEPTH, as the parser html-to-text uses sees
 * it. It stops at the limit; the caller bounds the length (MAX_HTML). */
export function nestedTooDeep(html: string): boolean {
  const tooDeep = new Error('nested too deep');
  let depth = 0;
  const parser = new Parser({
    onopentag() {
      depth += 1;
      if (depth > MAX_HTML_DEPTH) throw tooDeep;
    },
    onclosetag() {
      depth -= 1;
    },
  });
  try {
    parser.end(html);
    return false;
  } catch (e) {
    if (e === tooDeep) return true;
    throw e;
  }
}

/** HTML's text, in a time and a size the mail can't choose: '' when it nests too deep. */
function htmlText(html: string): string {
  const part = html.slice(0, MAX_HTML);
  if (nestedTooDeep(part)) return '';
  // Quotes and lists as plain blocks: html-to-text would put a mark on each of their lines for every
  // level around it, and the text would outgrow the mail.
  const block = { leadingLineBreaks: 1, trailingLineBreaks: 1 };
  return convert(part, {
    wordwrap: false,
    limits: { maxDepth: MAX_HTML_DEPTH },
    selectors: [
      { selector: 'img', format: 'skip' },
      { selector: 'a', options: { ignoreHref: true } },
      { selector: 'blockquote', format: 'block' },
      { selector: 'ul', format: 'block' },
      { selector: 'ol', format: 'block' },
      { selector: 'li', format: 'block', options: block },
    ],
  }).trim();
}

/** The body's text. A mail that offers its text and its HTML as alternatives says the same twice:
 * the text is taken, or the HTML when the text is too short to be the receipt. Otherwise they are
 * two parts (an HTML receipt and a mailing list's footer), and both are kept. */
function bodyText(raw: Buffer, text: string, html: string): string {
  if (!html) return text;
  const alternatives = /^content-type:\s*multipart\/alternative/im.test(raw.toString('latin1'));
  if (alternatives && text.length >= MIN_TEXT) return text;
  const fromHtml = htmlText(html);
  return alternatives ? fromHtml || text : [text, fromHtml].filter(Boolean).join('\n\n');
}

/** Whether the mailbox takes mail from this address: any, when it names none. */
export const senderAllowed = (from: string | null, allowed: readonly string[]): boolean =>
  allowed.length === 0 || (from !== null && allowed.includes(from));

const clip = (s: string | undefined | null, n: number) => {
  const t = s?.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, n) : null;
};

/** Reads one message. From a sender `allowed` leaves out, only what the page's recent mail shows
 * (who, subject, date): its files and body are never looked at. */
export async function readMail(raw: Buffer, allowed: readonly string[] = []): Promise<ReadMail> {
  // skipHtmlToText: mailparser would turn the HTML into text here, before the sender is known and
  // with a depth check that leaves out elements which do nest. `htmlText` does it, below.
  const mail = await simpleParser(raw, {
    skipHtmlToText: true,
    skipImageLinks: true,
    skipTextToHtml: true,
  });
  const from = mail.from?.value[0]?.address?.toLowerCase().slice(0, 254) ?? null;
  const head = {
    from,
    subject: clip(mail.subject, 200),
    date: mail.date && !Number.isNaN(mail.date.getTime()) ? mail.date : null,
  };
  if (!senderAllowed(from, allowed)) return { ...head, files: [], body: null };
  const files: MailFile[] = [];
  for (const a of mail.attachments) {
    if (files.length >= MAX_FILES) break;
    const type = a.contentType.toLowerCase();
    // A picture the HTML shows (a logo, a banner) is `related`, or named by a `cid:` in it; it
    // isn't the receipt.
    const cid = a.cid ?? a.contentId?.replace(/^<|>$/g, '');
    const shown = !!cid && typeof mail.html === 'string' && mail.html.includes(`cid:${cid}`);
    if (a.related || shown || !RECEIPT_TYPE.test(type)) continue;
    if (type.startsWith('image/') && a.size < MIN_IMAGE_BYTES) continue;
    files.push({ bytes: a.content, contentType: type, filename: clip(a.filename, 200) });
  }
  let body: Paragraph[] | null = null;
  if (files.length === 0) {
    const text = bodyText(raw, (mail.text ?? '').trim(), mail.html || '');
    if (text.length >= MIN_TEXT) body = paragraphsOf(text);
  }
  return { ...head, files, body: body && body.length > 0 ? body : null };
}
