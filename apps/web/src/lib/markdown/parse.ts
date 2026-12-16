/**
 * Notes in Markdown (#613): a small CommonMark and GitHub-flavoured subset, parsed to plain
 * objects that components/markdown.tsx draws as React elements. There is no HTML anywhere on
 * this path: no HTML is parsed (a tag is the text it was typed as), no HTML string is built, and
 * React escapes every string it is given.
 *
 * What it reads: ATX headings (`#` to `######`), paragraphs (each line break kept, as plain-text
 * notes always showed them), bulleted and numbered lists (nested by indentation), quotes, fenced
 * code, rules, GitHub tables, bold, italic, strikethrough (`~~`), code spans, backslash escapes,
 * links, angle-bracket links and bare web addresses.
 *
 * What it refuses, on purpose:
 * - A link to anything but http, https or mailto is the text it was typed as: no javascript:,
 *   data:, vbscript:, file:, and no relative links (an imported Homebox note's relative links
 *   point into Homebox, and a note is also shown on a public shared page). `safeHref` decides,
 *   on the address as the browser's own URL parser reads it.
 * - An image is never loaded (a remote image is a tracking pixel): it becomes its alt text,
 *   linked to its address when that is http or https, opened only by a click.
 * - No HTML entities are decoded, no reference links, no setext headings, no indented code
 *   (a plain-text note indented with spaces stays a paragraph).
 *
 * Pathological input stays cheap: nesting stops at MAX_DEPTH (deeper text stays text), and each
 * marker that finds no partner is text after one scan.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }
  /** Never loaded: its alt text, and its address only when it is http or https. */
  | { type: 'image'; alt: string; href: string | null }
  | { type: 'break' };

/** A table column's alignment, in logical terms (`:--` is the start of the line in RTL too). */
export type Align = 'start' | 'center' | 'end' | null;

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; tight: boolean; items: Block[][] }
  | { type: 'quote'; children: Block[] }
  | { type: 'code'; text: string }
  | { type: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: 'rule' };

/** How deep quotes, lists and inline markup nest before the rest is read as text. */
const MAX_DEPTH = 12;
/** A table's columns past this are dropped with their cells (a note has no use for more). */
const MAX_COLUMNS = 64;

const LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'] as const;
const IMAGE_PROTOCOLS = ['http:', 'https:'] as const;

/**
 * The address a link may have, or null. The browser's own URL parser reads it (so tabs and line
 * breaks inside a scheme, upper case and leading spaces read as the browser would), and only an
 * absolute http, https or mailto address passes, as the parser normalises it.
 */
export function safeHref(
  raw: string,
  protocols: readonly string[] = LINK_PROTOCOLS,
): string | null {
  const s = raw.trim();
  if (!s) return null;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (!protocols.includes(url.protocol)) return null;
  if (url.protocol !== 'mailto:' && !url.hostname) return null;
  // An email link goes to one address in plain sight: not none (`mailto:?to=…`), not several, not
  // one with a recipient hidden in the query (`?to=`, `?cc=`, `?bcc=`). A subject or body may stay.
  if (url.protocol === 'mailto:') {
    let address = url.pathname;
    try {
      address = decodeURIComponent(address);
    } catch {
      // Shown as written.
    }
    if (!ONE_ADDRESS.test(address)) return null;
    for (const key of url.searchParams.keys()) if (RECIPIENT.test(key)) return null;
  }
  return url.href;
}

// Plain ASCII only: an address is shown decoded after its link, and a lookalike letter in it
// (`help@myb%D0%B0nk.com`) would read as the real one.
const ONE_ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+$/;
const RECIPIENT = /^(to|cc|bcc)$/i;

// ---------------------------------------------------------------------------------------------
// Blocks

const FENCE = /^( {0,3})(`{3,}|~{3,})([^`]*)$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;
const DELIMITER_CELL = /^:?-+:?$/;

const isBlank = (line: string) => line.trim() === '';

/** Leading tabs count as four spaces, so indentation measures the same either way. */
const expandIndent = (line: string) => line.replace(/^[ \t]+/, (ws) => ws.replace(/\t/g, '    '));

const indentOf = (line: string) => line.length - line.trimStart().length;

type ItemStart = {
  ordered: boolean;
  /** The list's marker: `-`, `*`, `+`, or `.`/`)` after a number. Another marker is a new list. */
  marker: string;
  start: number;
  /** Where the item's content starts: its following lines are indented at least this far. */
  offset: number;
  first: string;
};

function itemStart(line: string): ItemStart | null {
  const m = LIST_ITEM.exec(line);
  if (!m) return null;
  const [, indent = '', marker = '', spaces = '', rest = ''] = m;
  const ordered = /\d/.test(marker);
  const width = indent.length + marker.length;
  // Five or more spaces after the marker: the content starts one space in (CommonMark).
  const gap = rest === '' ? 1 : spaces.length > 4 ? 1 : spaces.length;
  return {
    ordered,
    marker: ordered ? marker.slice(-1) : marker,
    start: ordered ? Number.parseInt(marker, 10) : 1,
    offset: width + gap,
    first: spaces.length > 4 && rest !== '' ? `${' '.repeat(spaces.length - 1)}${rest}` : rest,
  };
}

function splitCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (c === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

/** A table's alignments when `next` is the delimiter row under `line`, else null. */
function tableAlign(line: string, next: string | undefined): Align[] | null {
  if (next === undefined || !line.includes('|') || !next.includes('-')) return null;
  if (indentOf(line) > 3 || indentOf(next) > 3) return null;
  const cells = splitCells(next);
  if (!cells.every((c) => DELIMITER_CELL.test(c))) return null;
  if (cells.length !== splitCells(line).length) return null;
  return cells.slice(0, MAX_COLUMNS).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    return left && right ? 'center' : right ? 'end' : left ? 'start' : null;
  });
}

/** A line that starts a block of its own, ending the paragraph (or list item text) before it. */
function startsBlock(line: string, inParagraph: boolean): boolean {
  if (FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
  const item = itemStart(line);
  // CommonMark: a list interrupts a paragraph only with something in its first item, and a
  // numbered one only from 1, so "2019. Then" on its own line stays text.
  if (!item) return false;
  if (!inParagraph) return true;
  return item.first.trim() !== '' && (!item.ordered || item.start === 1);
}

function blocks(lines: string[], depth: number): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (isBlank(line)) {
      i++;
      continue;
    }
    if (depth >= MAX_DEPTH) {
      const rest = lines.slice(i).filter((l) => !isBlank(l));
      out.push({ type: 'paragraph', children: inline(rest.join('\n'), depth) });
      break;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const [, indent = '', marks = ''] = fence;
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const l = lines[i] ?? '';
        const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l);
        if (close?.[1] && close[1][0] === marks[0] && close[1].length >= marks.length) {
          i++;
          break;
        }
        body.push(l.slice(Math.min(indent.length, indentOf(l))));
        i++;
      }
      out.push({ type: 'code', text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const level = (heading[1] ?? '#').length as 1 | 2 | 3 | 4 | 5 | 6;
      out.push({ type: 'heading', level, children: inline(heading[2] ?? '', depth) });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      out.push({ type: 'rule' });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length) {
        const l = lines[i] ?? '';
        if (QUOTE.test(l)) inner.push(l.replace(QUOTE, ''));
        // A lazy line carries on the quote's paragraph.
        else if (
          !isBlank(l) &&
          inner.length &&
          !isBlank(inner.at(-1) ?? '') &&
          !startsBlock(l, true)
        )
          inner.push(l);
        else break;
        i++;
      }
      out.push({ type: 'quote', children: blocks(inner, depth + 1) });
      continue;
    }

    const item = itemStart(line);
    if (item) {
      const [list, next] = listAt(lines, i, item, depth);
      out.push(list);
      i = next;
      continue;
    }

    const align = tableAlign(line, lines[i + 1]);
    if (align) {
      const [table, next] = tableAt(lines, i, align, depth);
      out.push(table);
      i = next;
      continue;
    }

    const para: string[] = [line];
    i++;
    while (i < lines.length) {
      const l = lines[i] ?? '';
      if (isBlank(l) || startsBlock(l, true) || tableAlign(l, lines[i + 1])) break;
      para.push(l);
      i++;
    }
    out.push({ type: 'paragraph', children: inline(para.map((l) => l.trim()).join('\n'), depth) });
  }
  return out;
}

function tableAt(lines: string[], at: number, align: Align[], depth: number): [Block, number] {
  const width = align.length;
  const row = (line: string) => {
    const cells = splitCells(line).slice(0, width);
    while (cells.length < width) cells.push('');
    return cells.map((c) => (c === '' ? [] : inline(c, depth + 1)));
  };
  const head = row(lines[at] ?? '');
  const rows: Inline[][][] = [];
  let i = at + 2;
  while (i < lines.length) {
    const l = lines[i] ?? '';
    if (isBlank(l) || startsBlock(l, false)) break;
    rows.push(row(l));
    i++;
  }
  return [{ type: 'table', align, head, rows }, i];
}

function listAt(lines: string[], at: number, first: ItemStart, depth: number): [Block, number] {
  const items: Block[][] = [];
  let tight = true;
  let i = at;
  let item: ItemStart | null = first;
  while (item) {
    const body: string[] = [item.first];
    i++;
    let blankBefore = false;
    let next: ItemStart | null = null;
    while (i < lines.length) {
      const l = lines[i] ?? '';
      if (isBlank(l)) {
        blankBefore = true;
        body.push('');
        i++;
        continue;
      }
      if (indentOf(l) >= item.offset) {
        body.push(l.slice(item.offset));
        blankBefore = false;
        i++;
        continue;
      }
      const sibling = itemStart(l);
      if (sibling && sibling.ordered === item.ordered && sibling.marker === item.marker) {
        next = sibling;
        break;
      }
      // A lazy line carries on the item's text; anything else ends the list.
      if (!blankBefore && !startsBlock(l, true)) {
        body.push(l.trim());
        i++;
        continue;
      }
      break;
    }
    // Blank lines at the end belong to whatever comes next.
    while (body.length > 1 && isBlank(body.at(-1) ?? '')) body.pop();
    const content = blocks(body, depth + 1);
    if (body.some(isBlank) && content.length > 1) tight = false;
    if (next && blankBefore) tight = false;
    items.push(content);
    if (!next) break;
    item = next;
  }
  return [{ type: 'list', ordered: first.ordered, start: first.start, tight, items }, i];
}

/** CommonMark: a NUL character reads as U+FFFD. */
const NUL = String.fromCharCode(0);
const REPLACEMENT = String.fromCharCode(0xfffd);

/** A note's text as blocks. */
export function parse(source: string): Block[] {
  const lines = source
    .replace(/\r\n?/g, '\n')
    .replaceAll(NUL, REPLACEMENT)
    .split('\n')
    .map(expandIndent);
  return blocks(lines, 0);
}

// ---------------------------------------------------------------------------------------------
// Inline

const PUNCT = /[\p{P}\p{S}]/u;
const SPACE = /\s/u;
const ASCII_PUNCT = /[!-/:-@[-`{-~]/;
const isSpace = (c: string | undefined) => c === undefined || SPACE.test(c);
const isPunct = (c: string | undefined) => c !== undefined && PUNCT.test(c);
const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** CommonMark's left-flanking (`before`: the run may open) and right-flanking (`after`: it may
 * close) delimiter runs. */
type Flank = { before: boolean; after: boolean };
function flanking(prev: string | undefined, next: string | undefined): Flank {
  return {
    before: !isSpace(next) && (!isPunct(next) || isSpace(prev) || isPunct(prev)),
    after: !isSpace(prev) && (!isPunct(prev) || isSpace(next) || isPunct(next)),
  };
}

const runLength = (s: string, at: number, c: string) => {
  let n = 0;
  while (s[at + n] === c) n++;
  return n;
};

/** Where the code span opened by `n` backticks at `at` closes (the closing run's index), or -1. */
function codeClose(s: string, at: number, n: number): number {
  let from = at + n;
  for (;;) {
    const j = s.indexOf('`', from);
    if (j === -1) return -1;
    const m = runLength(s, j, '`');
    if (m === n) return j;
    from = j + m;
  }
}

/**
 * Where the closing run for an opener of `k` markers `c` starts, searching from `from`; -1 when
 * none. Code spans and escaped characters are skipped, and a run opened inside (`*a **b** c*`)
 * is closed before the opener's own closer is looked for.
 */
function emphasisClose(s: string, from: number, c: string, k: number): number {
  let i = from;
  let nested = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const n = runLength(s, i, '`');
      const close = codeClose(s, i, n);
      i = close === -1 ? i + n : close + n;
      continue;
    }
    if (ch !== c) {
      i++;
      continue;
    }
    const m = runLength(s, i, c);
    const prev = s[i - 1];
    const next = s[i + m];
    const f = flanking(prev, next);
    const closes = c === '_' ? f.after && (!f.before || isPunct(next)) : f.after;
    const opens = c === '_' ? f.before && (!f.after || isPunct(prev)) : f.before;
    if (closes && nested > 0) nested--;
    else if (closes && m >= k && (c !== '~' || m === 2) && i > from) return i;
    else if (opens) nested++;
    i += m;
  }
  return -1;
}

/** `[label](destination "title")` at `at` (the `[`): its parts and where it ends, or null. */
function linkAt(s: string, at: number): { label: string; dest: string; end: number } | null {
  let depth = 0;
  let i = at;
  for (; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') i++;
    else if (ch === '[') {
      depth++;
      if (depth > MAX_DEPTH) return null;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) break;
    }
  }
  if (depth !== 0 || s[i + 1] !== '(') return null;
  const label = s.slice(at + 1, i);
  let j = i + 2;
  while (s[j] === ' ' || s[j] === '\n') j++;
  let dest = '';
  if (s[j] === '<') {
    const close = s.indexOf('>', j);
    if (close === -1 || s.slice(j, close).includes('\n')) return null;
    dest = s.slice(j + 1, close);
    j = close + 1;
  } else {
    let parens = 0;
    const startDest = j;
    for (; j < s.length; j++) {
      const ch = s[j] ?? '';
      if (ch === '\\' && ASCII_PUNCT.test(s[j + 1] ?? '')) j++;
      else if (ch === '(') {
        parens++;
        if (parens > MAX_DEPTH) return null;
      } else if (ch === ')') {
        if (parens === 0) break;
        parens--;
      } else if (SPACE.test(ch) || ch.charCodeAt(0) < 0x20) break;
    }
    dest = s.slice(startDest, j);
  }
  while (s[j] === ' ' || s[j] === '\n') j++;
  // A title, which isn't shown.
  const quote = s[j];
  if (quote === '"' || quote === "'" || quote === '(') {
    const closeWith = quote === '(' ? ')' : quote;
    const close = s.indexOf(closeWith, j + 1);
    if (close === -1) return null;
    j = close + 1;
    while (s[j] === ' ' || s[j] === '\n') j++;
  }
  if (s[j] !== ')') return null;
  return { label, dest: dest.replace(/\\([!-/:-@[-`{-~])/g, '$1'), end: j + 1 };
}

const BARE_URL = /^https?:\/\/[^\s<>]+/i;

/** A bare web address at `at`, with trailing punctuation (and an unbalanced `)`) left off. */
function bareUrlAt(s: string, at: number): string | null {
  const m = BARE_URL.exec(s.slice(at, at + 2048));
  if (!m) return null;
  let url = m[0];
  for (;;) {
    const last = url.at(-1);
    if (last && '?!.,:;*_~\'"'.includes(last)) url = url.slice(0, -1);
    else if (last === ')' && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0))
      url = url.slice(0, -1);
    else break;
  }
  return url;
}

/** The plain text of inline nodes: an image's alt text, a link's words. */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) =>
      n.type === 'text' || n.type === 'code'
        ? n.text
        : n.type === 'image'
          ? n.alt
          : n.type === 'break'
            ? '\n'
            : inlineText(n.children),
    )
    .join('');
}

/** One paragraph's (or cell's, or heading's) inline content. */
export function inline(source: string, depth = 0, links = true): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ type: 'text', text: buf });
    buf = '';
  };
  const push = (node: Inline) => {
    flush();
    out.push(node);
  };
  if (depth >= MAX_DEPTH) return source ? [{ type: 'text', text: source }] : [];

  const s = source;
  let i = 0;
  while (i < s.length) {
    const ch = s[i] ?? '';

    if (ch === '\\') {
      const next = s[i + 1];
      if (next === '\n') {
        push({ type: 'break' });
        i += 2;
        continue;
      }
      if (next !== undefined && ASCII_PUNCT.test(next)) {
        buf += next;
        i += 2;
        continue;
      }
      buf += ch;
      i++;
      continue;
    }

    if (ch === '\n') {
      buf = buf.replace(/[ \t]+$/, '');
      push({ type: 'break' });
      i++;
      while (s[i] === ' ' || s[i] === '\t') i++;
      continue;
    }

    if (ch === '`') {
      const n = runLength(s, i, '`');
      const close = codeClose(s, i, n);
      if (close === -1) {
        buf += s.slice(i, i + n);
        i += n;
        continue;
      }
      let code = s.slice(i + n, close).replace(/\n/g, ' ');
      if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '')
        code = code.slice(1, -1);
      push({ type: 'code', text: code });
      i = close + n;
      continue;
    }

    if (ch === '<' && links) {
      const auto = /^<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*)>/.exec(s.slice(i, i + 2048));
      const email = /^<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/.exec(s.slice(i, i + 2048));
      const address = auto?.[1] ?? (email?.[1] ? `mailto:${email[1]}` : null);
      const href = address ? safeHref(address) : null;
      const whole = auto?.[0] ?? email?.[0];
      if (href && whole) {
        push({
          type: 'link',
          href,
          children: [{ type: 'text', text: auto?.[1] ?? email?.[1] ?? '' }],
        });
        i += whole.length;
        continue;
      }
    }

    if ((ch === '[' || (ch === '!' && s[i + 1] === '[')) && links) {
      const image = ch === '!';
      const link = linkAt(s, image ? i + 1 : i);
      if (link) {
        const whole = s.slice(i, link.end);
        if (image) {
          const alt = inlineText(inline(link.label, depth + 1, false));
          push({ type: 'image', alt, href: safeHref(link.dest, IMAGE_PROTOCOLS) });
        } else {
          const href = safeHref(link.dest);
          if (href) push({ type: 'link', href, children: inline(link.label, depth + 1, false) });
          // Not an address a note may link to: the text it was written as.
          else buf += whole;
        }
        i = link.end;
        continue;
      }
    }

    if ((ch === 'h' || ch === 'H') && links && !isWordChar(s[i - 1])) {
      const url = bareUrlAt(s, i);
      const href = url ? safeHref(url) : null;
      if (url && href) {
        push({ type: 'link', href, children: [{ type: 'text', text: url }] });
        i += url.length;
        continue;
      }
    }

    if (ch === '*' || ch === '_' || ch === '~') {
      const n = runLength(s, i, ch);
      const prev = s[i - 1];
      const next = s[i + n];
      const f = flanking(prev, next);
      const opens = ch === '_' ? f.before && (!f.after || isPunct(prev)) : f.before;
      if (opens && (ch !== '~' || n === 2)) {
        let done = false;
        for (let k = ch === '~' ? 2 : Math.min(n, 2); k >= 1 && !done; k--) {
          const close = emphasisClose(s, i + n, ch, k);
          if (close === -1) continue;
          const m = runLength(s, close, ch);
          // The opener's first k markers and the closer's last k; the rest stay inside.
          const inner = s.slice(i + k, close + (m - k));
          if (inner.trim() === '') continue;
          const children = inline(inner, depth + 1, links);
          push({ type: ch === '~' ? 'del' : k === 2 ? 'strong' : 'em', children });
          i = close + m;
          done = true;
        }
        if (done) continue;
      }
      buf += s.slice(i, i + n);
      i += n;
      continue;
    }

    buf += ch;
    i++;
  }
  flush();
  return out;
}
