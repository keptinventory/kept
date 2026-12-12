/**
 * A note in Markdown (#613), drawn as React elements from lib/markdown/parse.ts's blocks: never
 * an HTML string, never dangerouslySetInnerHTML. React escapes every string, so HTML in a note
 * is the text it was typed as. Links are http, https or mailto only (the parser refuses the
 * rest); web links open in a new tab with rel="noopener noreferrer nofollow". An image is never
 * loaded: its alt text, linked to its address when that is http or https.
 *
 * Headings start at h3: the page has its h1 and the Notes section its h2. Each block takes its
 * own direction (`dir="auto"`), so an Arabic paragraph and an English one sit right in one note;
 * long words wrap rather than being cut.
 */
import { Trans } from '@lingui/react/macro';
import { Fragment, type ReactNode, useMemo } from 'react';
import { type Align, type Block, type Inline, parse } from '@/lib/markdown/parse';
import { cn } from '@/lib/utils';

const linkClass = 'text-info underline underline-offset-2 [overflow-wrap:anywhere]';

function Anchor({ href, children }: { href: string; children: ReactNode }) {
  // An email address opens the mail app; a web address a new tab that can't reach back.
  const web = !href.startsWith('mailto:');
  return (
    <a
      href={href}
      {...(web ? { target: '_blank' } : {})}
      rel="noopener noreferrer nofollow"
      className={linkClass}
    >
      {children}
    </a>
  );
}

/** The words of inline nodes, for comparing a link's label with where it goes. */
function wordsOf(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.text;
      if (n.type === 'image') return n.alt;
      if (n.type === 'break') return ' ';
      return 'children' in n ? wordsOf(n.children) : '';
    })
    .join('');
}

// What an address is written with, all of it. Words split at spaces only; a piece with anything
// else in it (an invisible or direction character, a letter of another script, `;`, `(`, a
// backslash) names nothing, so a label can't make one address read as another.
const ADDRESS = /^[a-z0-9.\-_~:/?#@!$&+=%]+$/;
// Only a plain space, tab or line break separates words. JavaScript's `\s` also takes spaces a
// reader can't see (U+FEFF, the hair and thin spaces), which would split one address in two.
const SPACE = /[ \t\n\r]+/;
// Brackets, quotes and sentence punctuation around an address are not part of it.
const OPEN = '([<"\'';
const CLOSE = ')]>"\'.,:;!?';

/** Each address written in the words, lower case, without what is around it. */
function addresses(words: string): string[] {
  const out: string[] = [];
  for (const piece of words.toLowerCase().split(SPACE)) {
    // A loop, not a regex: a run of dots costs no more than its length.
    let start = 0;
    let end = piece.length;
    while (start < end && OPEN.includes(piece.charAt(start))) start++;
    while (end > start && CLOSE.includes(piece.charAt(end - 1))) end--;
    const address = piece.slice(start, end);
    if (address && ADDRESS.test(address)) out.push(address);
  }
  return out;
}

/**
 * Whether the words name the web host on its own, read as a person reads an address: the host
 * is what comes before the first `/`, `?` or `#`, after `http://` or `https://` (only those:
 * `mybank.com://evil.co` names mybank.com, not evil.co). So `mybank.com/evil.co`,
 * `mybank.com?u=evil.co` and `support.apple.com` name mybank.com and support.apple.com, never
 * evil.co or le.com. An address with an `@` names no host: `mybank.com@evil.co` goes to evil.co.
 * One leading `www.` is the same site. `URL.host` is ASCII (punycode), so a label written with
 * lookalike letters never matches, and the host is shown.
 */
function namesHost(words: string, host: string): boolean {
  const site = host.replace(/^www\./, '');
  return addresses(words).some((a) => {
    const said = a.replace(/^https?:\/\//, '').split(/[/?#]/)[0] ?? '';
    return !said.includes('@') && said.replace(/^www\./, '') === site;
  });
}

/** Whether the words name the email address on its own (`mailto:` and a query aside). */
function namesAddress(words: string, address: string): boolean {
  return addresses(words).some((a) => a.replace(/^mailto:/, '').split('?')[0] === address);
}

/**
 * Where a link goes, said after it when its words don't (D416): a note written by a token or an
 * assistant can label a link "Open warranty" and send it anywhere, on the thing page and on a
 * public share page. The host for a web address, the address for an email link.
 */
function Destination({ href, words }: { href: string; words: string }) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const mail = url.protocol === 'mailto:';
  let where = url.host;
  if (mail) {
    // An address that doesn't decode is shown as it was written.
    try {
      where = decodeURIComponent(url.pathname);
    } catch {
      where = url.pathname;
    }
  }
  if (!where) return null;
  const lower = where.toLowerCase();
  if (mail ? namesAddress(words, lower) : namesHost(words, lower)) return null;
  return (
    <span className="text-ink-2">
      {' ('}
      <bdi dir="ltr">{where}</bdi>
      {')'}
    </span>
  );
}

function Inlines({ nodes }: { nodes: Inline[] }): ReactNode {
  return nodes.map((n, i) => {
    const key = `${n.type}${i}`;
    switch (n.type) {
      case 'text':
        return <Fragment key={key}>{n.text}</Fragment>;
      case 'break':
        return <br key={key} />;
      case 'strong':
        return (
          <strong key={key} className="font-semibold">
            <Inlines nodes={n.children} />
          </strong>
        );
      case 'em':
        return (
          <em key={key}>
            <Inlines nodes={n.children} />
          </em>
        );
      case 'del':
        return (
          <del key={key}>
            <Inlines nodes={n.children} />
          </del>
        );
      case 'code':
        return (
          <code key={key} className="rounded bg-sunken px-1 font-mono text-[0.9em]">
            {n.text}
          </code>
        );
      case 'link':
        return (
          <Fragment key={key}>
            <Anchor href={n.href}>
              <Inlines nodes={n.children} />
            </Anchor>
            <Destination href={n.href} words={wordsOf(n.children)} />
          </Fragment>
        );
      case 'image': {
        const words = n.alt || n.href || '';
        if (!n.href) return <Fragment key={key}>{words}</Fragment>;
        return (
          <Fragment key={key}>
            <Anchor href={n.href}>
              <Trans>
                Image: <bdi>{words}</bdi>
              </Trans>
            </Anchor>
            <Destination href={n.href} words={n.alt} />
          </Fragment>
        );
      }
    }
    return null;
  });
}

const alignClass = (a: Align) =>
  a === 'center' ? 'text-center' : a === 'end' ? 'text-end' : 'text-start';

const HEADING_CLASS = [
  'text-[18px] leading-snug',
  'text-[16px] leading-snug',
  'text-[15px]',
  'text-[15px]',
  'text-[15px]',
  'text-[15px]',
];

function Blocks({ blocks, tight = false }: { blocks: Block[]; tight?: boolean }): ReactNode {
  return blocks.map((b, i) => {
    const key = `${b.type}${i}`;
    switch (b.type) {
      case 'paragraph':
        // A tight list item's text sits in the item itself, as CommonMark draws it.
        return tight ? (
          <Fragment key={key}>
            <Inlines nodes={b.children} />
          </Fragment>
        ) : (
          <p key={key} dir="auto" className="m-0">
            <Inlines nodes={b.children} />
          </p>
        );
      case 'heading': {
        const Tag = `h${Math.min(6, b.level + 2)}` as 'h3' | 'h4' | 'h5' | 'h6';
        return (
          <Tag key={key} dir="auto" className={cn('m-0 font-semibold', HEADING_CLASS[b.level - 1])}>
            <Inlines nodes={b.children} />
          </Tag>
        );
      }
      case 'list': {
        const items = b.items.map((item, j) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a note's items have no identity beyond order
          <li key={j} className={cn('ps-0.5', !b.tight && 'grid gap-2')}>
            <Blocks blocks={item} tight={b.tight} />
          </li>
        ));
        return b.ordered ? (
          <ol
            key={key}
            dir="auto"
            {...(b.start !== 1 ? { start: b.start } : {})}
            className="m-0 grid list-decimal gap-1 ps-6"
          >
            {items}
          </ol>
        ) : (
          <ul key={key} dir="auto" className="m-0 grid list-disc gap-1 ps-6">
            {items}
          </ul>
        );
      }
      case 'quote':
        return (
          <blockquote
            key={key}
            dir="auto"
            className="m-0 grid gap-2 border-s-[3px] border-line ps-3 text-ink-2"
          >
            <Blocks blocks={b.children} />
          </blockquote>
        );
      case 'code':
        return (
          <pre
            key={key}
            dir="ltr"
            className="m-0 whitespace-pre-wrap rounded-lg bg-sunken p-2.5 font-mono text-[13px] [overflow-wrap:anywhere]"
          >
            <code>{b.text}</code>
          </pre>
        );
      case 'table':
        // Scrolls sideways on a phone when its columns don't fit: nothing in it is cut.
        return (
          <div key={key} className="max-w-full overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr>
                  {b.head.map((cell, j) => (
                    <th
                      // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity beyond order
                      key={j}
                      dir="auto"
                      className={cn(
                        'border border-line bg-sunken px-2 py-1.5 align-top font-semibold [overflow-wrap:anywhere]',
                        alignClass(b.align[j] ?? null),
                      )}
                    >
                      <Inlines nodes={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((row, r) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity beyond order
                  <tr key={r}>
                    {row.map((cell, j) => (
                      <td
                        // biome-ignore lint/suspicious/noArrayIndexKey: as above
                        key={j}
                        dir="auto"
                        className={cn(
                          'border border-line px-2 py-1.5 align-top [overflow-wrap:anywhere]',
                          alignClass(b.align[j] ?? null),
                        )}
                      >
                        <Inlines nodes={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'rule':
        return <hr key={key} className="m-0 w-full border-0 border-t border-line" />;
    }
    return null;
  });
}

/** A note's text, rendered. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => parse(text), [text]);
  return (
    <div className={cn('grid min-w-0 gap-2 [overflow-wrap:anywhere]', className)}>
      <Blocks blocks={blocks} />
    </div>
  );
}
