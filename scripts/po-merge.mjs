#!/usr/bin/env node
// A three-way merge of one Lingui catalogue, entry by entry (#682).
//
// Git merges a .po file line by line. Two branches that each add or translate messages near each
// other conflict, and "keep both sides" leaves the same message twice: Lingui's PO reader keeps
// only one copy (scripts/check-i18n-extract.mjs then passes), so the other side's translation is
// lost without a word. This merges by message instead. Each entry's key is its msgctxt and msgid
// (Lingui's own key); for every key:
//   - ours changed it since the base: ours;
//   - otherwise: theirs (their change, or the base's own entry when neither changed it);
//   - both changed it the same way: that; differently: a conflict;
//   - added on one side: kept; added on both, differently: a conflict;
//   - removed on one side and unchanged on the other: removed;
//   - removed on one side and changed on the other: the changed entry is kept (the extract's
//     --clean drops it if the source no longer uses it).
// "Changed" compares what a person writes: the msgstr (every msgstr[n] of a gettext plural),
// msgid_plural, the flags (`#, fuzzy`) and the translator comments (`# ...`). `#:` references
// and `#.` comments are the extract's and are not compared. The header takes the same rule field
// by field (ours if ours changed the field, else theirs), and so do the file's top comments. The
// result, written into OURS, keeps ours' order with theirs' new entries after the entry they
// follow in theirs. Run `pnpm --filter @kept/web i18n:extract` after it: the extract writes the
// final order and `#:` references, and scripts/check-i18n-extract.mjs fails until it has.
//
// "Ours" is git's %A: in a merge, the branch you are on; in a rebase, the branch being rebased
// onto (main), and "theirs" is your own commit.
//
// On a conflict the result holds ours' entry for that key, each conflict is printed (key, base,
// ours, theirs), and the exit status is 1, so git leaves the file unmerged. When a catalogue
// can't be merged by message (it holds a key twice, or it isn't a readable catalogue) the merge
// falls back to `git merge-file`, which writes conflict markers into OURS, and exits 1. Exit 2:
// wrong arguments (nothing is written).
//
//   node scripts/po-merge.mjs BASE OURS THEIRS
//
// As a git merge driver (git passes %O base, %A ours, %B theirs and reads the result from %A):
//   git config merge.kept-po.name "Kept catalogue merge"
//   git config merge.kept-po.driver "node scripts/po-merge.mjs %O %A %B"
// .gitattributes names the driver for apps/web/src/locales/*/messages.po. Git runs it only where
// it is configured; without it, the line does nothing and git merges the file as text.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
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

/**
 * What a merge compares: what a person writes in an entry (every msgstr[n], the plural id, the
 * flags and the translator comments), not the extract's references and `#.` comments.
 */
const translationOf = (item) =>
  item
    ? JSON.stringify([
        item.msgstr,
        item.msgid_plural ?? null,
        !!item.obsolete,
        Object.keys(item.flags ?? {})
          .filter((f) => item.flags[f])
          .sort(),
        item.comments ?? [],
      ])
    : null;

/** Thrown when a catalogue can't be merged by message; the command falls back to merge-file. */
export class UnmergeableError extends Error {}

const show = (key) => JSON.stringify(key.replace('\u0004', ' [context] '));
const showValue = (item) => (item ? JSON.stringify(item.msgstr) : '(absent)');

/** A catalogue's entries by key, in order; throws on a key held twice. */
function entries(po, name) {
  const map = new Map();
  for (const item of po.items) {
    const key = keyOf(item);
    if (map.has(key)) throw new UnmergeableError(`${name} holds ${show(key)} twice`);
    map.set(key, item);
  }
  return map;
}

/** A catalogue text parsed; throws UnmergeableError on text that holds no catalogue at all. */
function parse(text, name) {
  const po = parsePoFile(text ?? '');
  if ((text ?? '').trim() !== '' && po.items.length === 0 && po.headerOrder.length === 0) {
    throw new UnmergeableError(`${name} is not a readable catalogue`);
  }
  return po;
}

/** One value three ways: ours if ours changed it since the base, else theirs. */
const threeWay = (b, o, t) => (JSON.stringify(o) !== JSON.stringify(b) ? o : t);

/** The header and top comments, merged field by field. */
function mergeHeader(base, ours, theirs) {
  const fields = (po) =>
    Object.fromEntries(
      po.headerOrder.filter((k) => k in po.headers).map((k) => [k, po.headers[k]]),
    );
  const [b, o, t] = [fields(base), fields(ours), fields(theirs)];
  const headers = {};
  for (const k of new Set([...Object.keys(o), ...Object.keys(t), ...Object.keys(b)])) {
    const v = threeWay(b[k], o[k], t[k]);
    if (v !== undefined) headers[k] = v;
  }
  const headerOrder = [...new Set([...ours.headerOrder, ...theirs.headerOrder])].filter(
    (k) => k in headers,
  );
  return {
    headers,
    headerOrder,
    comments: threeWay(base.comments, ours.comments, theirs.comments),
    extractedComments: threeWay(
      base.extractedComments,
      ours.extractedComments,
      theirs.extractedComments,
    ),
  };
}

/**
 * Merges three catalogue texts. Returns `{ text, conflicts, kept }`: the merged catalogue, one
 * `{ key, base, ours, theirs }` (items or null) per key both sides changed differently, and the
 * keys one side removed and the other changed (kept, changed). Throws UnmergeableError when a
 * catalogue holds a key twice or isn't a catalogue.
 */
export function mergePo(baseText, oursText, theirsText) {
  const basePo = parse(baseText, 'the base');
  const ours = parse(oursText, 'ours');
  const theirsPo = parse(theirsText, 'theirs');
  const base = entries(basePo, 'the base');
  const mine = entries(ours, 'ours');
  const theirs = entries(theirsPo, 'theirs');

  const conflicts = [];
  const kept = [];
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
    if (!o || !t) {
      // One side removed it, the other changed it: keep the change; --clean settles it.
      kept.push(key);
      return o ?? t;
    }
    conflicts.push({ key, base: b, ours: o, theirs: t });
    return o;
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

  const header = mergeHeader(basePo, ours, theirsPo);
  const text = stringifyPo({ ...ours, ...header, items }, { foldLength: 0 });
  return { text, conflicts, kept };
}

/** Writes `text` beside `path` and renames it into place, so `path` is never half-written. */
function writeInPlace(path, text) {
  const tmp = join(dirname(path), `.${basename(path)}.po-merge-${process.pid}`);
  writeFileSync(tmp, text);
  renameSync(tmp, path);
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
    // Not mergeable by message: git's own line merge, conflict markers and all, and a conflict.
    console.error(`po-merge: ${err.message}; merging it line by line instead (git merge-file).`);
    const run = spawnSync(
      'git',
      ['merge-file', '-L', 'ours', '-L', 'base', '-L', 'theirs', oursPath, basePath, theirsPath],
      { stdio: 'inherit' },
    );
    if (run.error || run.status === null || run.status < 0 || run.status > 127) {
      console.error('po-merge: git merge-file failed; OURS is unchanged.');
    }
    console.error('po-merge: resolve the file by hand, then run the extract.');
    return 1;
  }
  writeInPlace(oursPath, merged.text);
  if (merged.kept.length > 0) {
    console.error(
      `po-merge: ${merged.kept.length} message(s) one side removed and the other changed are kept; the extract drops any the source no longer uses.`,
    );
  }
  if (merged.conflicts.length > 0) {
    console.error(
      `po-merge: ${merged.conflicts.length} message(s) changed differently on both sides; the file keeps ours for each:`,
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

/**
 * True when this module is the script node was started with. Compared as real paths: started
 * through a symlink, argv[1] is the link while import.meta.url is the file it points to.
 */
export function isEntrypoint(moduleUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try {
    return pathToFileURL(realpathSync(argv1)).href === moduleUrl;
  } catch {
    return false;
  }
}

if (isEntrypoint(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
