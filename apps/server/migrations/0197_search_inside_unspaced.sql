-- Custom SQL migration file, put your code below! --
-- Any part of a Chinese name finds the thing (#861).
--
-- Why: Chinese, Japanese, Thai, Lao, Khmer and Burmese put no space between words, so to_tsvector()
-- keeps a whole name as one word and a query, which matches the start of a word, finds only its
-- beginning: 充电宝 never found 小米磁吸充电宝5000.
--
-- 1. kept.split_unspaced(): normalised text with each letter of those scripts standing alone (its
--    vowel, tone and voicing marks stay with it); NULL when the text has none, so every other
--    language is left exactly as it was. Its JavaScript twin is `searchEntries()` in
--    packages/shared/src/normalize.ts, over the same ranges (src/db/normalize.test.ts compares them).
-- 2. kept.search_text() puts that in front of the two forms it already gave. A query's run of those
--    scripts is a phrase (`充 <-> 电 <-> 宝`, tsQuery() in the same file), which the positions of
--    the document answer: it stays in front because a tsvector counts no position past 16383, and
--    a long document's text must not use them up twice before its letters come.
--    The whole words stay in the document, so the release before finds what it found (D82).
-- 3. The rows that hold such letters get their document again: things (the trash too), files'
--    text, and the assistant's conversations. Only a cache column changes: for things touch_row()
--    treats it as quiet (row_version, updated_at and change_seq stay, so no phone syncs again) and
--    nothing writes an audit row. Places, people and suppliers are matched on their names as they
--    are read; they need no backfill.
-- No signature changes, and no function here is SECURITY DEFINER: the doors of 0030 and 0038 match
-- the same columns and apply the caller's visibility as before.

-- A hyphen or a plus becomes a space, or the parser reads a number after it as signed (`充电宝-5000`
-- would hold `-5000`, which `5000` doesn't start).
CREATE FUNCTION kept.split_unspaced(t text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT translate(nullif(regexp_replace(t,
    '['
    -- Han, 々 〆, the Hangzhou and vertical signs, kana
    '\u3005\u3006\u3021-\u3029\u3031-\u3035\u303B\u303C\u3041-\u3096\u309D-\u309F'
    '\u30A1-\u30FA\u30FC-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF'
    '\U0001B000-\U0001B16F\U00020000-\U0003FFFF'
    -- Thai, Lao
    '\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E81-\u0EB0\u0EB2\u0EB3\u0EBD-\u0EC6'
    '\u0EDC-\u0EDF'
    -- Burmese, Khmer
    '\u1000-\u102A\u103F\u1050-\u1055\u105A-\u105D\u1061\u1065\u1066\u106E-\u1070'
    '\u1075-\u1081\u108E\uA9E0-\uA9E4\uA9E6-\uA9EF\uA9FA-\uA9FE\uAA60-\uAA76\uAA7A\uAA7E'
    '\uAA7F\u1780-\u17B3\u17D7\u17DC'
    ']['
    -- the marks of each: tones, voicing; Thai, Lao; Burmese; Khmer
    '\u302A-\u302D\u3099\u309A\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE'
    '\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074'
    '\u1082-\u108D\u108F\u109A-\u109D\uA9E5\uAA7B-\uAA7D\u17B4-\u17D3\u17DD'
    ']*', ' \& ', 'g'), t), '-+', '  ')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kept.search_text(t text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(coalesce(kept.split_unspaced(n) || ' ', '')
                  || n || ' ' || kept.strip_prefixes(n), '')
    FROM kept.normalize(t) n
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.split_unspaced(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.split_unspaced(text) TO kept_app, kept_system;
--> statement-breakpoint

-- The document says which rows have such letters, but for a run of them over 2 KB, a word too long
-- for Postgres to have kept: a long text is looked at itself.
UPDATE public.things SET search_tsv = NULL
 WHERE kept.split_unspaced(search_tsv::text) IS NOT NULL
    OR kept.split_unspaced(notes) IS NOT NULL;
--> statement-breakpoint
-- The generated column is computed again when the column it reads is written.
UPDATE public.file_text SET text = text
 WHERE kept.split_unspaced(tsv::text) IS NOT NULL
    OR kept.split_unspaced(text) IS NOT NULL;
--> statement-breakpoint
-- touch_row() counts any change here as activity, and the list is in that order: off for this one.
ALTER TABLE public.assistant_threads DISABLE TRIGGER touch_row;
--> statement-breakpoint
UPDATE public.assistant_threads SET search_tsv = kept.assistant_thread_tsv(id, title)
 WHERE kept.split_unspaced(search_tsv::text) IS NOT NULL;
--> statement-breakpoint
ALTER TABLE public.assistant_threads ENABLE TRIGGER touch_row;
