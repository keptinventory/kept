#!/usr/bin/env node
// A release's post for the Discord server's #releases (.github/workflows/discord.yml sends it).
//
//   node scripts/release/discord-post.mjs --version X.Y.Z --changelog <file> --release <file>
//        --media <folder> --role <id> --out <folder>
//
// One card, short enough to read: each highlight's title and first sentence, the words the app's
// What's new card shows (apps/web/src/whats-new/highlights.ts), with its picture or clip under it.
// A highlight that gathers fixes is a list, a sentence a line. A release without highlights lists
// what changed. --changelog is the tag's CHANGELOG.md, --release `gh release view --json
// name,url,isPrerelease`, --media the tag's apps/web/public/whats-new/X.Y.Z (it may be missing).
//
// It writes to --out: post.json; files.txt, the files post.json shows, one a line in the order of
// their attachment ids; and text.json, the same post without them, for when Discord refuses them.
// A final release pings the Release pings role, a prerelease nobody.
//
// The card is Discord's "components" (docs.discord.com/developers/components/reference): the flag
// below, no `content` or `embeds`, at most 40 components and 4,000 characters of text in all.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  headingVersion,
  highlightEntries,
  slideText,
} from '../../apps/web/src/whats-new/highlights.ts';
import { FOLDED, parseSection } from './compose-notes.mjs';

const IS_COMPONENTS_V2 = 1 << 15;
const text = (content) => ({ type: 10, content });
const gallery = (file, description) => ({
  type: 12,
  items: [{ media: { url: `attachment://${file}` }, description }],
});
const LINE = { type: 14 };
const YELLOW = 15773754;

/** Discord's 4,000 with room for the title, the ping and the link. */
const MAX_TEXT = 3600;
/** A highlight is up to three components (line, words, picture); 40 is Discord's limit. */
const MAX_SECTIONS = 10;
const MAX_BULLETS = 6;
/** A webhook's files: ten, and 10 MB each on a server without boosts. */
const MAX_FILES = 10;
const MAX_BYTES = 10 * 1000 * 1000;

/** "(#436)", "(#661, thanks @someone; #677)", "(#760, closes #740)" and a commit's "(055eead)". */
const withoutRefs = (s) => s.replace(/\s*\((?:[^()]*#\d+[^()]*|[0-9a-f]{7,40})\)/g, '');
const sentences = (s) =>
  s
    .split(/(?<=[.?])\s+(?=["“]?[A-Z])/)
    .map((x) => x.trim().replace(/\.$/, ''))
    .filter(Boolean);
const bullets = (items) => {
  const shown = items.length > MAX_BULLETS + 1 ? items.slice(0, MAX_BULLETS) : items;
  const more = items.length - shown.length;
  return [...shown, ...(more ? [`and ${more} more in the full notes`] : [])]
    .map((x) => `- ${x}`)
    .join('\n');
};

/** The version's section of the changelog, its heading included; '' without one. */
export function sectionOf(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const from = lines.findIndex((l) => headingVersion(l) === version);
  if (from < 0) return '';
  const to = lines.findIndex((l, i) => i > from && l.startsWith('## '));
  return lines.slice(from, to < 0 ? undefined : to).join('\n');
}

/** The post's parts: `{ words, file, alt }` each. */
export function partsOf(changelog, version) {
  const highlights = highlightEntries(changelog, version).map((h) => {
    const words = withoutRefs(h.text);
    const { title, line } = slideText(words);
    // "Fixes.", "Smaller things and fixes.": many small things, not one with a first sentence.
    const list = /^(?:fixes|smaller)\b/i.test(title);
    const rest = list ? bullets(sentences(words.replace(/^\*\*[^*]+\*\*\s*/, ''))) : line;
    return { words: [`## ${title}`, rest].filter(Boolean).join('\n'), file: h.file, alt: title };
  });
  if (highlights.length) return highlights.slice(0, MAX_SECTIONS);
  return parseSection(sectionOf(changelog, version))
    .groups.filter(([title]) => ![...FOLDED, 'Highlights', 'Contributors'].includes(title))
    .map(([title, body]) => {
      const items = body.split('\n').filter((l) => l.startsWith('- '));
      return {
        words: `## ${title}\n${bullets(items.map((l) => withoutRefs(l.slice(2))))}`,
        file: null,
        alt: title,
      };
    })
    .slice(0, MAX_SECTIONS);
}

/** The webhook's message. `usable(file)` says whether a highlight's file can be sent. */
export function post({ version, changelog, release, role, usable = () => false }) {
  const files = [];
  const body = [text(`# [${release.name}](${release.url})`)];
  let room = MAX_TEXT;
  for (const part of partsOf(changelog, version)) {
    if (room < 80) break;
    const words = part.words.length > room ? `${part.words.slice(0, room - 1)}…` : part.words;
    room -= words.length;
    body.push(LINE, text(words));
    if (part.file && files.length < MAX_FILES && usable(part.file)) {
      body.push(gallery(part.file, part.alt));
      files.push(part.file);
    }
  }
  body.push(LINE, text(`[Full release notes](${release.url})`));
  const ping = !release.isPrerelease;
  return {
    files,
    message: {
      username: 'Kept Releases',
      flags: IS_COMPONENTS_V2,
      allowed_mentions: { parse: [], roles: ping ? [role] : [] },
      components: [
        text(ping ? `<@&${role}> a new Kept release is out!` : 'A Kept prerelease is out.'),
        { type: 17, accent_color: YELLOW, components: body },
      ],
      ...(files.length ? { attachments: files.map((filename, id) => ({ id, filename })) } : {}),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const argv = process.argv.slice(2);
    const arg = (name) => {
      const at = argv.indexOf(`--${name}`);
      if (at < 0 || !argv[at + 1]) throw new Error(`--${name} is required`);
      return argv[at + 1];
    };
    const [version, media, out] = [arg('version'), arg('media'), arg('out')];
    const input = {
      version,
      changelog: readFileSync(arg('changelog'), 'utf8'),
      release: JSON.parse(readFileSync(arg('release'), 'utf8')),
      role: arg('role'),
    };
    const usable = (file) => {
      const at = path.join(media, file);
      const ok = existsSync(at) && statSync(at).size <= MAX_BYTES;
      if (!ok) console.log(`::warning::${file} is missing or over 10 MB; posted without it`);
      return ok;
    };
    const full = post({ ...input, usable });
    const save = (name, content) => writeFileSync(path.join(out, name), content);
    mkdirSync(out, { recursive: true });
    save('post.json', JSON.stringify(full.message, null, 2));
    save('text.json', JSON.stringify(post(input).message, null, 2));
    save('files.txt', full.files.map((f) => `${path.join(media, f)}\n`).join(''));
    for (const c of full.message.components.flatMap((x) => x.components ?? [x]))
      console.log(c.content ?? c.items?.[0].media.url ?? '');
  } catch (err) {
    console.error(`discord-post: ${err.message}`);
    process.exit(1);
  }
}
