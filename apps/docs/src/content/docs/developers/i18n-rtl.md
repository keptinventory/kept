---
title: Languages and right-to-left
description: How strings are translated with Lingui, what the catalogue checks enforce, and the rules that keep Arabic correct.
---

Kept ships in Arabic, English, French, German, Italian (D204), Polish, Simplified Chinese,
Spanish, Ukrainian and Vietnamese.
Arabic is right-to-left, so every screen has to mirror without per-screen overrides. The web app
uses [Lingui](https://lingui.dev/) with PO catalogues (D96); the server has its own small typed
tables for mail and reports.

## Lingui in the web app

`apps/web/lingui.config.ts` sets the source locale `en`, the locales `ar`, `de`, `en`, `es`, `fr`, `it`,
`pl`, `uk`, `vi`, `zh`, and one catalogue per locale at `apps/web/src/locales/<locale>/messages.po`, extracted from
`src` (tests and `routeTree.gen.ts` excluded). Catalogues have no line numbers, so they don't
churn on every edit.

`apps/web/src/i18n/i18n.ts` loads the catalogue of the language in use on demand: each `.po` is
compiled by `@lingui/vite-plugin` into its own chunk, `assets/locales/<locale>-<hash>.js`, cached
by the service worker on first use, and a new release's as its worker installs. `activateLocale`
also passes the digit choice into Lingui, so a plural's `#` shows ٣ or 3 as the reader chose.

In components, write strings with the macros:

```tsx title="apps/web/src/components/oidc-sign-in.tsx"
<Trans>Sign in with <bdi>{name}</bdi></Trans>
```

```ts
const { t } = useLingui();
t`Needs a connection`;
```

## Adding a string

1. Write it with `` t`…` `` or `<Trans>`.
2. Run `pnpm --filter @kept/web i18n:extract`. It runs `lingui extract --clean`
   (through `scripts/i18n-extract.mjs`, in the `en_US.UTF-8` locale), which adds the new message
   to **every** catalogue, drops messages the source no longer uses and writes each catalogue in
   its own order. The locale is pinned because Lingui sorts each message's `#:` references in the
   machine's locale: under Czech or Lithuanian the same source would write another order.
3. Write its `msgstr` in each language but English.
4. Commit the catalogues as the extract wrote them. Don't reorder, merge or append entries by
   hand: the `catalogues` check fails when a catalogue differs from what the extract writes.
5. Run the checks below.

## After a merge or rebase that touched the catalogues

Don't resolve a catalogue conflict by keeping both sides. A message both branches touched is then
in the file twice, Lingui's PO reader keeps only one copy, the extract writes that one, and every
check passes: the other side's translation is gone without a word.

Merge the catalogues message by message instead. `scripts/po-merge.mjs` is a three-way merge of
one catalogue: for each message (its `msgctxt` and `msgid`) it takes your translation if you
changed it, otherwise theirs. It compares what a person writes (every `msgstr`, flags such as
`fuzzy`, translator comments) and merges the header the same way. It keeps messages either side
added, drops one a side removed and the other left alone, and keeps one a side removed and the
other changed (the extract drops it if the source no longer uses it). When both sides changed the
same message differently it keeps yours, lists each one (base, yours, theirs) and exits 1. A
catalogue it can't read message by message falls back to git's line merge, with conflict markers.
"Yours" is git's: in a rebase it is the branch being rebased onto (main), and "theirs" is your
own commit. Turn it on once per clone as a git merge driver:

```sh
git config merge.kept-po.name "Kept catalogue merge"
git config merge.kept-po.driver "node scripts/po-merge.mjs %O %A %B"
```

`.gitattributes` already names it for `apps/web/src/locales/*/messages.po`; git runs a driver only
where it is configured, so without these two lines git merges the catalogues as text, as before.
After the merge, run `pnpm --filter @kept/web i18n:extract` (the merge doesn't write the extract's
order) and commit what it writes.

Without the driver, by hand:

1. Take main's catalogues: `git checkout origin/main -- apps/web/src/locales`.
2. Run `pnpm --filter @kept/web i18n:extract`.
3. Write the `msgstr` of your own messages again, in every language.
4. Check that `git diff origin/main -- apps/web/src/locales` shows only your messages.

A plural in Arabic carries every form, as the existing entries do:

```text title="apps/web/src/locales/ar/messages.po"
msgid "{0, plural, =0 {no fields} one {# field} other {# fields}}"
msgstr "{0, plural, =0 {بلا حقول} zero {بلا حقول} one {حقل واحد} two {حقلان} few {# حقول} many {# حقلًا} other {# حقل}}"
```

## What the checks enforce

| Check | Runs in | Fails when |
|---|---|---|
| `scripts/check-i18n.mjs` | `pnpm lint` | A message in the source is missing from any catalogue; a non-English translation is empty; a launch locale is missing from the config; a translation's shape differs from its source (different placeholders, numbered tags, or number of plural/select arguments) |
| `scripts/check-i18n-extract.mjs` | ci-local's `catalogues` step | The real `lingui extract --clean` CLI, run the way `i18n:extract` runs it (same flags, same locale) into a scratch copy under `.tmp/`, adds an id the committed catalogues don't hold; a committed non-English catalogue has an empty translation; or the extract's output differs from the committed catalogue in any way (an obsolete entry, the order, moved `#:` references) |
| `scripts/check-logical-css.mjs` | `pnpm lint` | A physical side in CSS, a style object or a Tailwind class (below) |

A message missing from a catalogue matters: the macro strips the source text in a production
build, so a missing message renders as its hashed id, not as English. Obsolete entries and moved
`#:` references are harmless at runtime, but the extract gate fails on them too, so that anyone's
extract shows only their own change.

:::note[Arabic house style]
Arabic is written natively, not translated word for word, with every plural form and Eastern
Arabic digits where the reader chose them. The scripts check that each Arabic message exists, is
not empty and keeps its source's shape; whether it reads well, and carries the full set of plural
forms, is checked in review.
:::

## Digits, numbers and dates

The reader picks Eastern (٠١٢٣) or Western digits for Arabic (D143); other languages are always
Western. `formatLocale` in `apps/web/src/lib/prefs.ts` turns that into `ar-u-nu-arab` or
`ar-u-nu-latn`. Format numbers and dates through `useFormat()` in `apps/web/src/lib/format.ts`
(`fmt.num`, `fmt.day`, `fmt.longDay`, `fmt.dateTime`, `fmt.relative`), and sizes with
`useBytes()`, never with a bare `toLocaleString`.

Short IDs, codes, serials, usernames and URLs never go through the formatter. They stay as printed
on the label, Western and left-to-right, inside the `.ltr` class (`apps/web/src/styles/index.css`:
`direction: ltr; unicode-bidi: isolate`).

## Right-to-left rules

**Logical CSS only.** `scripts/check-logical-css.mjs` fails on `margin-left`, `padding-right`,
`left:`, `text-align: right`, their camelCase forms in style objects, and Tailwind's `ml-`, `pr-`,
`left-`, `border-l`, `rounded-r`, `text-left` and friends. Use `margin-inline-start` / `ms-`,
`padding-inline-end` / `pe-`, `inset-inline-start` / `start-`, `border-s`, `rounded-e`,
`text-start`. A line that genuinely needs a physical side (a chart axis) can end with the comment
`logical-css-ignore` and a reason.

**Names inside sentences are isolated.** A Latin name in an Arabic sentence, or an Arabic one in
French, must keep its own direction without turning the sentence around it:

- in JSX, wrap the name in `<bdi>`;
- in a string (a toast, an `aria-label`, a title built with `t`), use `isolate()` from
  `apps/web/src/lib/bidi.ts`, which wraps it in Unicode's first-strong isolate marks:

```ts title="apps/web/src/components/registries/convert-field-sheet.household.tsx"
t`Make ${isolate(label)} secret?`
```

`bidi()` in the same file gives a `<bdi>` element for a name inside a `<Trans>` placeholder, and
`plainText()` strips the marks for comparisons.

**Separators come from the formatter.** Never write a separator between a line's parts by hand,
and never the middle dot. Use `fmt.sep` (from `useFormat()`) or `sep()` from
`apps/web/src/lib/format.ts`: a comma, and in Arabic the Arabic comma `"، "`. Or make the parts
separate elements. A message writes its language's own comma (`", "`, Arabic `"، "`, Chinese
`"，"`), or a full stop where the second part is a sentence.
`apps/web/src/lib/separator.test.ts` checks every message in every language, and every line built
in code.

```tsx title="apps/web/src/components/vehicles/recent-services.tsx"
{i > 0 ? fmt.sep : null}
```

**Empty fields.** User text fields use `dir="auto"`. While a placeholder shows, the field takes the
page's direction (a rule in `index.css`), so an Arabic placeholder isn't laid out left-to-right.

Check every screen in Arabic at 375 px and 1280 px, in light and dark. See [UI kit](/developers/ui-kit/).

## Server-side text

The server doesn't use Lingui:

- **Mail** (`apps/server/src/mail/`): a typed table per language, keyed by the recipient's
  profile locale. English and Arabic are in `messages.ts`; every other language in
  `messages-<locale>.ts`. A mail kind missing from a language is a type error, and `mail.test.ts` renders every
  kind in each.
  Each language's chrome sets `dir`.
- **Reminders** (`apps/server/src/notify/words.ts`): one wording shared by the email, the push
  payload and the calendar feed.
- **The PDFs** (`apps/server/src/reports/words/`): the inventory, insurance, condition and
  vehicle reports, a move's contents sheets, the readable copy and the claim pack's report, in
  every language Kept speaks. One table per language (`words/<locale>.ts`), gathered in
  `words/index.ts` as a `Record` over `REPORT_LOCALES`, so a missing language or key is a type
  error; `languages.test.ts` checks each has every key English has and renders each kind in each
  language with the report font alone. Each table follows the web catalogue's wording for terms
  the app already uses. How each language writes what isn't a word (its Intl locale, Arabic's
  Eastern digits and right to left, the separator, French's space before a colon, plural forms)
  is in `reports/locale.ts`. Add a language there and in `words/`.
