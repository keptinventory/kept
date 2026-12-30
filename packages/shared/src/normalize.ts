/**
 * Search normalisation (D42, D172): the JavaScript twin of the IMMUTABLE SQL
 * `kept.normalize()` / `kept.strip_prefixes()`. Both are checked against
 * `normalize.vectors.json`; when they disagree, fix the twin, never the vector.
 *
 * `normalize(s)`, step by step:
 *  1. NFKC, then lower-case (full-width, ligatures, presentation forms, no-break spaces).
 *  2. Arabic alef forms `أ إ آ ٱ` → `ا`. This runs before decomposition so that hamza on waw and
 *     yeh (`ؤ ئ`) survive: D42 folds alef forms only, and the SQL twin never touches them.
 *  3. NFD, drop every non-spacing mark (Latin accents, harakat, the dagger alef) except the
 *     combining hamza and the marks that spell a word in Japanese, Thai, Lao, Khmer and Burmese
 *     (`が` is not `か`), recompose (NFC), then drop any combining hamza left unattached. This
 *     matches SQL's `unaccent` + removal of U+064B–U+0670.
 *  4. Tatweel removed; `ß æ œ ø đ ł þ` spelled out; `ى ی → ي`, `ة → ه`, `ک → ك`, `〇 → 0`.
 *  5. Eastern Arabic (٠–٩) and Persian (۰–۹) digits → 0–9.
 *  6. ASCII whitespace runs collapse to one space; one leading and trailing space trimmed.
 *
 * `stripPrefixes(s)` works on normalised text, per word: `(و|ب|ف|ك)?ال` + at least two letters
 * loses the prefix, then `لل` + at least two letters. A lone `و ب ف ك` is never stripped:
 * `ورق` and `بيت` stay whole. Search indexes and queries both forms, so recall never drops.
 *
 * **Scripts written without spaces** (#861): Chinese, Japanese, Thai, Lao, Khmer and Burmese put no
 * space between words, so a whole name is one word and the start of a word finds only its
 * beginning. Text in them is matched anywhere: the search document also holds each character on its
 * own (SQL `kept.split_unspaced()`), and such a run in a query is a phrase of its characters
 * (`充电宝` → `充 <-> 电 <-> 宝`). Where the script changes, a new word starts, as if a space stood
 * there: `充电宝5000` is `充电宝` and `5000`.
 */

/**
 * The letters of the scripts written without spaces, one character each: Han with `々 〆` and the
 * vertical and Hangzhou signs, kana, Thai, Lao, Burmese, Khmer. Digits are not among them. The
 * same ranges stand in SQL (kept.split_unspaced()); db/normalize.test.ts (@kept/server) compares
 * the two on every letter.
 */
const UNSPACED_LETTERS =
  '\\u3005\\u3006\\u3021-\\u3029\\u3031-\\u3035\\u303B\\u303C\\u3041-\\u3096\\u309D-\\u309F' +
  '\\u30A1-\\u30FA\\u30FC-\\u30FF\\u31F0-\\u31FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF' +
  '\\u{1B000}-\\u{1B16F}\\u{20000}-\\u{3FFFF}' +
  '\\u0E01-\\u0E30\\u0E32\\u0E33\\u0E40-\\u0E46' +
  '\\u0E81-\\u0EB0\\u0EB2\\u0EB3\\u0EBD-\\u0EC6\\u0EDC-\\u0EDF' +
  '\\u1000-\\u102A\\u103F\\u1050-\\u1055\\u105A-\\u105D\\u1061\\u1065\\u1066\\u106E-\\u1070' +
  '\\u1075-\\u1081\\u108E\\uA9E0-\\uA9E4\\uA9E6-\\uA9EF\\uA9FA-\\uA9FE\\uAA60-\\uAA76\\uAA7A' +
  '\\uAA7E\\uAA7F\\u1780-\\u17B3\\u17D7\\u17DC';
/** The marks written on those letters (vowels, tones, voicing): part of the letter before them. */
const UNSPACED_MARKS =
  '\\u302A-\\u302D\\u3099\\u309A\\u0E31\\u0E34-\\u0E3A\\u0E47-\\u0E4E\\u0EB1\\u0EB4-\\u0EBC\\u0EC8-\\u0ECE' +
  '\\u102B-\\u103E\\u1056-\\u1059\\u105E-\\u1060\\u1062-\\u1064\\u1067-\\u106D\\u1071-\\u1074' +
  '\\u1082-\\u108D\\u108F\\u109A-\\u109D\\uA9E5\\uAA7B-\\uAA7D\\u17B4-\\u17D3\\u17DD';

const MARK = /\p{Mn}/gu;
/** The combining hamza, and the marks above. */
const MARK_KEEP = new RegExp(`[\\u0654\\u0655${UNSPACED_MARKS}]`, 'u');
const HAMZA_LEFT = /[ٕٔ]/g;
const ALEF = /[أإآٱ]/g;
const TATWEEL = /ـ/g;
const WHITESPACE = /[\t\n\v\f\r ]+/g;

const LETTER_MAP: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ł: 'l',
  þ: 'th',
  ى: 'ي', // ى → ي
  ی: 'ي', // ی → ي
  ة: 'ه', // ة → ه
  ک: 'ك', // ک → ك
  〇: '0',
};
const LETTERS = new RegExp(`[${Object.keys(LETTER_MAP).join('')}]`, 'g');

const DIGITS = /[٠-٩۰-۹]/g;

function foldDigit(d: string): string {
  const c = d.charCodeAt(0);
  return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
}

/** The search form of `s` (D42). Idempotent; see the module comment for each step. */
export function normalize(s: string): string {
  const composed = s.normalize('NFKC').toLowerCase().replace(ALEF, 'ا');
  const unmarked = composed
    .normalize('NFD')
    .replace(MARK, (m) => (MARK_KEEP.test(m) ? m : ''))
    .normalize('NFC')
    .replace(HAMZA_LEFT, '');
  const folded = unmarked
    .replace(TATWEEL, '')
    .replace(LETTERS, (c) => LETTER_MAP[c] ?? c)
    .replace(DIGITS, foldDigit);
  return folded.replace(WHITESPACE, ' ').replace(/^ | $/g, '');
}

const ARTICLE = /(^|\s)(?:[وبفك])?ال(\S{2,})/gu;
const LAM_LAM = /(^|\s)لل(\S{2,})/gu;

/** Drop Arabic attached prefixes from each word of already-normalised text. */
export function stripPrefixes(s: string): string {
  return s.replace(ARTICLE, '$1$2').replace(LAM_LAM, '$1$2');
}

/** The forms of one word that search matches: normalised, and stripped when that differs. */
export function searchVariants(word: string): string[] {
  const normalized = normalize(word);
  const stripped = stripPrefixes(normalized);
  return stripped === normalized ? [normalized] : [normalized, stripped];
}

const UNSPACED = new RegExp(`[${UNSPACED_LETTERS}]`, 'u');
/** A letter of an unspaced script with its marks: what the search document splits it into. */
const CLUSTER = `[${UNSPACED_LETTERS}][${UNSPACED_MARKS}]*`;
const CLUSTERS = new RegExp(CLUSTER, 'gu');
/** A stretch of a word in every other script, and digits. */
const SPACED = `(?:(?![${UNSPACED_LETTERS}])[\\p{L}\\p{N}])+`;
/** A query's words: a run of an unspaced script, or a word (or a part of one) of any other. */
const RUNS = new RegExp(`(?:${CLUSTER})+|${SPACED}`, 'gu');
/** A text's: every letter of an unspaced script is a start of its own. */
const STARTS = new RegExp(`${CLUSTER}|${SPACED}`, 'gu');
const WORD = new RegExp(`[\\p{L}\\p{N}][\\p{L}\\p{N}${UNSPACED_MARKS}]*`, 'gu');
const NOT_WORD = new RegExp(`[^\\p{L}\\p{N}${UNSPACED_MARKS}]+`, 'gu');
/** One character as written, with its marks (a half-width kana's voicing is a letter of its own). */
const WRITTEN = /\P{M}[\p{M}\uFF9E\uFF9F]*|\p{M}/gu;
/** The marks a letter can take after it: typed halfway, `รื` must find `รื่`. */
const TAKES_MARKS = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\uA9E0-\uA9FF\uAA60-\uAA7F]/u;

/** Whether `s` holds a letter of a script written without spaces between words (#861). */
export function hasUnspaced(s: string): boolean {
  return UNSPACED.test(normalize(s));
}

/** The words of `s`, normalised: runs of letters and digits, whole whatever the script. */
export function searchWords(s: string): string[] {
  return normalize(s).match(WORD) ?? [];
}

/**
 * The words of a query, each as the forms search matches (`searchVariants`): a word matches when
 * one of its forms starts an entry of `searchEntries()`, and a query when every word does. A run of
 * an unspaced script is a word of its own (#861).
 */
export function queryWords(q: string): string[][] {
  return searchWords(q).flatMap((w) =>
    UNSPACED.test(w)
      ? (w.match(RUNS) ?? []).map((run) => searchVariants(run))
      : [searchVariants(w)],
  );
}

/**
 * What a query's words may start in `text`: its words in both forms and, where a script is written
 * without spaces, the text from each of its letters on, so any part of a name is a start (#861).
 * The JavaScript twin of the search document (`kept.search_text()`), for names, not long texts:
 * the entries of a run of n letters hold n²/2 characters.
 */
export function searchEntries(text: string): string[] {
  return [...searchWords(text).flatMap((w) => searchVariants(w)), ...insideEntries(text)];
}

/** The entries of `searchEntries()` that only an unspaced script has; none for any other text.
 * Spaces and punctuation don't count, as in the document: `小米 充电宝` holds `米充电`. */
export function insideEntries(text: string): string[] {
  const n = normalize(text);
  if (!UNSPACED.test(n)) return [];
  const starts = n.match(STARTS) ?? [];
  return starts.map((_, i) => starts.slice(i).join(''));
}

/** Whether `text` matches every word of `q`: the twin of `search document @@ tsQuery(q)`. */
export function searchMatches(text: string, q: string): boolean {
  const words = queryWords(q);
  if (words.length === 0) return false;
  const entries = searchEntries(text);
  return words.every((forms) => forms.some((f) => entries.some((e) => e.startsWith(f))));
}

/**
 * Where `text`, a word as it was written, matches one of `forms` (a query's words, in both forms):
 * `[start, end)` pairs in order, for marking a match and for an excerpt around it. A word of a
 * spaced script matches whole, when a form starts it; in an unspaced one only the letters found
 * count, wherever they stand (#861).
 */
export function matchSpans(text: string, forms: readonly string[]): [number, number][] {
  const n = normalize(text);
  if (!UNSPACED.test(n)) {
    const index = searchWords(n).flatMap((w) => searchVariants(w));
    return forms.some((f) => index.some((x) => x.startsWith(f))) ? [[0, text.length]] : [];
  }
  const compact = n.replace(NOT_WORD, '');
  const found = forms.filter((f) => f !== '' && compact.includes(f));
  if (found.length === 0) return [];
  // The same letters, each with where it was written; `opens` holds where a word can start: at any
  // unspaced letter, and where a stretch of another script begins.
  let letters = '';
  const at: [number, number][] = [];
  const opens = new Set<number>();
  let inWord = false;
  for (const m of text.matchAll(WRITTEN)) {
    const letter = normalize(m[0]).replace(NOT_WORD, '');
    if (!inWord) opens.add(letters.length);
    inWord = letter !== '' && !UNSPACED.test(letter);
    if (!inWord) opens.add(letters.length);
    letters += letter;
    for (let i = 0; i < letter.length; i++) at.push([m.index, m.index + m[0].length]);
  }
  const spans: [number, number][] = [];
  for (const f of found) {
    for (let i = letters.indexOf(f); i >= 0; i = letters.indexOf(f, i + 1)) {
      const start = at[i]?.[0];
      const end = at[i + f.length - 1]?.[1];
      if (opens.has(i) && start !== undefined && end !== undefined) spans.push([start, end]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [start, end] of spans) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** Postgres refuses a word of 2 KB, and a UTF-16 unit is 3 bytes of UTF-8 at most. */
const LONGEST_WORD = 680;

/**
 * A run of an unspaced script as a phrase of its letters. The last is matched as a start only
 * where a mark may follow it: anywhere else a letter is whole.
 *
 * Or as the start of a whole word. A phrase needs to know where each letter stands, and Postgres
 * notes only the first 255 places of a letter: a word late in a long document has none left. The
 * document holds its whole words too, so at the start of one the run is found however long it is.
 */
function inside(run: string): string {
  const letters = run.match(CLUSTERS) ?? [];
  const last = letters.at(-1) ?? '';
  const phrase = `(${letters.join(' <-> ')}${TAKES_MARKS.test(last) ? ':*' : ''})`;
  return letters.length > 1 && run.length <= LONGEST_WORD ? `(${phrase} | ${run}:*)` : phrase;
}

/**
 * A `to_tsquery('simple', …)` string for free-text input: every word prefix-matched, each word
 * `(normalised:* | stripped:*)`, words ANDed; a run of an unspaced script is a phrase of its
 * letters, or the start of a word (#861). Only letters and digits survive, so no tsquery operator can be injected. `null`
 * when the input has no word.
 */
export function tsQuery(q: string): string | null {
  const words = queryWords(q);
  if (words.length === 0) return null;
  const terms = words.map((forms) => {
    const [first = ''] = forms;
    if (UNSPACED.test(first)) return inside(first);
    const variants = forms.map((v) => `${v}:*`);
    return variants.length === 1 ? variants[0] : `(${variants.join(' | ')})`;
  });
  return terms.join(' & ');
}

/**
 * A query split for Postgres' own parser (search/query.ts): `rest`, the text without its runs of an
 * unspaced script, and `inside`, those runs as `tsQuery()` writes them, or null when it has none
 * (`rest` is then the query untouched).
 */
export function splitQuery(q: string): { inside: string | null; rest: string } {
  const n = normalize(q);
  if (!UNSPACED.test(n)) return { inside: null, rest: q };
  const runs = (n.match(RUNS) ?? []).filter((r) => UNSPACED.test(r));
  return { inside: tsQuery(runs.join(' ')), rest: n.replace(CLUSTERS, ' ') };
}
