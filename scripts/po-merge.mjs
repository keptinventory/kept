#!/usr/bin/env node
// A three-way merge of one Lingui catalogue, entry by entry (#682).
//
// Git merges a .po file line by line. Two branches that each add or translate messages near each
// other conflict, and "keep both sides" leaves the same message twice: Lingui's PO reader keeps
// only one copy (scripts/check-i18n-extract.mjs then passes), so the other side's translation is
// lost without a word. This merges by message instead. Each entry's key is its msgctxt and msgid
// (Lingui's own key); for every key:
//   - ours changed its translation since the base: ours;
//   - otherwise: theirs (their change, or the base's own text when neither changed it);
//   - both changed it to the same text: that text; to different texts: a conflict;
//   - added on one side: kept; added on both with different translations: a conflict;
//   - removed on one side and unchanged on the other: removed; removed on one side and changed
//     on the other: a conflict.
// A translation is the msgstr (every msgstr[n] of a gettext plural) and msgid_plural. The result,
// written into OURS, keeps ours' header and order with theirs' new entries after the entry they
// follow in theirs. Run `pnpm --filter @kept/web i18n:extract` after it: the extract writes the
// final order and `#:` references, and scripts/check-i18n-extract.mjs fails until it has.
//
// On a conflict the result holds ours' entry for that key (theirs' when ours removed it), each
// conflict is printed (key, base, ours, theirs), and the exit status is 1, so git leaves the file
// unmerged. Exit 2: bad
// arguments or a catalogue that holds the same key twice (nothing is written).
//
//   node scripts/po-merge.mjs BASE OURS THEIRS
//
// As a git merge driver (git passes %O base, %A ours, %B theirs and reads the result from %A):
//   git config merge.kept-po.name "Kept catalogue merge"
//   git config merge.kept-po.driver "node scripts/po-merge.mjs %O %A %B"
// .gitattributes names the driver for apps/web/src/locales/*/messages.po. Git runs it only where
// it is configured; without it, the line does nothing and git merges the file as text.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));

// The PO reader and writer `lingui extract` itself uses: @lingui/format-po's parsePoFile, and the
// pofile-ts stringifyPo it writes with (no folding, as the web config's formatter).
const requireWeb = createRequire(join(repo, 'apps/web/package.json'));
const formatPoPath = requireWeb.resolve('@lingui/format-po');
const { parsePoFile } = await import(pathToFileURL(formatPoPath).href);
const { stringifyPo } = createRequire(formatPoPath)('pofile-ts');

/** An entry's key: Lingui's, msgctxt and msgid joined by U+0004 (msgid alone with no context). */
export const keyOf = (item) =>
  item.msgctxt === null || item.msgctxt === undefined
    ? item.msgid
    : `${item.msgctxt}\u0004${item.msgid}`;

/** What a merge compares: an entry's translation (every msgstr[n]) and plural id. */
const translationOf = (item) =>
  item ? JSON.stringify([item.msgstr, item.msgid_plural ?? null, !!item.obsolete]) : null;

const show = (key) => JSON.stringify(key.replace('\u0004', ' [context] '));
const showValue = (item) => (item ? JSON.stringify(item.msgstr) : '(absent)');

/** A catalogue's entries by key, in order; throws on a key held twice. */
function entries(po, name) {
  const map = new Map();
  for (const item of po.items) {
    const key = keyOf(item);
    if (map.has(key)) throw new Error(`${name} holds ${show(key)} twice`);
    map.set(key, item);
  }
  return map;
}

/**
 * Merges three catalogue texts. Returns `{ text, conflicts }`: the merged catalogue, and one
 * `{ key, base, ours, theirs }` (items or null) per key both sides changed differently.
 */
export function mergePo(baseText, oursText, theirsText) {
  const parse = (t) => parsePoFile(t ?? '');
  const ours = parse(oursText);
  const base = entries(parse(baseText), 'the base');
  const mine = entries(ours, 'ours');
  const theirs = entries(parse(theirsText), 'theirs');

  const conflicts = [];
  /** The merged entry for a key, or null when it is removed. */
  const pick = (key) => {
    const b = base.get(key) ?? null;
    const o = mine.get(key) ?? null;
    const t = theirs.get(key) ?? null;
    const tb = translationOf(b);
    const to = translationOf(o);
    const tt = translationOf(t);
    if (to === tt) return o ?? t; // the same on both sides (or gone from both)
    if (to === tb) return t; // only theirs changed it (or removed it)
    if (tt === tb) return o; // only ours changed it (or removed it)
    conflicts.push({ key, base: b, ours: o, theirs: t });
    return o ?? t;
  };

  // Ours' order, then each of theirs' new keys after the key it follows in theirs.
  const order = [...mine.keys()];
  const placed = new Set(order);
  let anchor = -1;
  for (const key of theirs.keys()) {
    if (placed.has(key)) {
      anchor = order.indexOf(key);
      continue;
    }
    order.splice(anchor + 1, 0, key);
    placed.add(key);
    anchor += 1;
  }
  const items = [];
  for (const key of order) {
    const item = pick(key);
    if (item) items.push(item);
  }

  // The header as Lingui writes it: ours' own header fields, in ours' order.
  const headers = Object.fromEntries(
    ours.headerOrder.filter((k) => k in ours.headers).map((k) => [k, ours.headers[k]]),
  );
  const text = stringifyPo({ ...ours, headers, items }, { foldLength: 0 });
  return { text, conflicts };
}

function main(argv) {
  if (argv.length !== 3) {
    console.error(
      'usage: node scripts/po-merge.mjs BASE OURS THEIRS   (the result is written into OURS)',
    );
    return 2;
  }
  const [basePath, oursPath, theirsPath] = argv;
  const read = (p) => readFileSync(p, 'utf8');
  let merged;
  try {
    merged = mergePo(read(basePath), read(oursPath), read(theirsPath));
  } catch (err) {
    console.error(`po-merge: ${err.message}; nothing written.`);
    return 2;
  }
  // Written beside OURS and renamed into place, so OURS is never half-written.
  const tmp = join(dirname(oursPath), `.${basename(oursPath)}.po-merge-${process.pid}`);
  writeFileSync(tmp, merged.text);
  renameSync(tmp, oursPath);
  if (merged.conflicts.length > 0) {
    console.error(
      `po-merge: ${merged.conflicts.length} message(s) changed differently on both sides; the file keeps ours for each (theirs where ours removed it):`,
    );
    for (const c of merged.conflicts) {
      console.error(`  ${show(c.key)}`);
      console.error(`    base:   ${showValue(c.base)}`);
      console.error(`    ours:   ${showValue(c.ours)}`);
      console.error(`    theirs: ${showValue(c.theirs)}`);
    }
    console.error(
      'po-merge: pick each translation in the file, then run `pnpm --filter @kept/web i18n:extract`.',
    );
    return 1;
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
