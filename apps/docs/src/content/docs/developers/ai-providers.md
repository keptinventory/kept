---
title: AI providers
head:
  - tag: title
    content: AI providers in the server | Kept
description: How the server talks to AI providers, how every call is paced, capped and recorded, and how to add a provider.
---

Kept uses AI for three tasks (`AI_TASKS` in `packages/shared/src/ai.ts`): **extraction** (reading a
capture photo), the **assistant** (chat with tool calls), and **embeddings** (semantic search). All
three go through one door in the server, so pacing, spend caps and the call ledger apply to every
call the same way. For the person-facing side, see [AI providers](/users/ai-providers/).

Code comments cite the decisions behind it as D19, D121, D167, D202 and D206
([decision labels](/maintainers/decisions/)).

## The SDK and the provider kinds

The server uses the [AI SDK](https://github.com/vercel/ai) (`ai` 7.x) with one provider package per
kind. `PROVIDER_KINDS` lists them:

| Kind | Package | Factory |
|---|---|---|
| `openai` | `@ai-sdk/openai` | `createOpenAI` |
| `anthropic` | `@ai-sdk/anthropic` | `createAnthropic` |
| `google` | `@ai-sdk/google` | `createGoogle` |
| `groq` | `@ai-sdk/groq` | `createGroq` |
| `openrouter` | `@openrouter/ai-sdk-provider` | `createOpenRouter` |
| `openai_compatible` | `@ai-sdk/openai-compatible` | `createOpenAICompatible` (any base URL, such as [Ollama](/admin/ollama/)) |

`apps/server/src/ai/providers.ts` turns a resolved provider into a model object (`modelFor`,
`embeddingModelFor`) and the call settings each kind needs (`callSettingsFor`). Two rules:

- **Always a model object, never a string id.** A plain string is routed by the `ai` package to a
  hosted gateway. `ModelObject` refuses strings.
- **Every factory gets an explicit `baseURL` and `apiKey`.** Left out, the packages read
  `ANTHROPIC_API_KEY`, `OPENAI_BASE_URL` and the like from the environment.

Structured output is `json_schema` with strict mode off everywhere. An `openai_compatible` server
that has no structured outputs gets the schema written into the prompt instead (`schemaInPrompt`).

## Where providers come from

Providers are rows in `ai_providers` (`apps/server/src/db/schema/ai.ts`), scoped `instance`,
`account` or `user`; there is no location scope. Each row holds the kind, an optional base URL,
a model per task (`{vision, chat, embeddings}`), a reasoning level, how long a call waits for an
answer (`wait_seconds`), and the key sealed as an envelope (`key_ciphertext`). People manage them in AI settings, through the routes in
`apps/server/src/ai/api.ts` (`/api/v1/ai/providers`, `/api/v1/ai/caps`, `/api/v1/ai/usage`,
`/api/v1/ai/calls`, and the admin price routes).

Which key pays is a cascade, run inside the database by `kept.ai_provider_for`, the only way
application code reaches a key; `apps/server/src/ai/resolve.ts` states the same order in TypeScript:

- a **Personal** location: its owner's user key, then their account key, then the instance key;
- any **other** location: its owner account's key, then the instance key;
- no location (a private thread): the asker's own key, then their account's, then the instance's.

Per task, the first scope with a model for that task wins: Groq has no embeddings model, so
embeddings fall through.

**Model lists** (`ai/models.ts`) are read live: `GET /api/v1/ai/providers/:id/models` asks the
provider each time the picker opens and reuses the answer for ten minutes (`?refresh=1` asks
again). It also writes `ai_providers.model_list`, which the price prefill, the status line's
"model missing" and Test's vision settlement read; the picker never does. OpenRouter's embeddings
models come from its second listing, `GET /api/v1/embeddings/models`, and `:free` models are
marked `free`. Any model id may be saved for any kind; one the listing doesn't name is kept in
`model_list` with `typed: true`, so it is never flagged as no longer offered. Every write of
`model_list` (a listing, a save, a Test) rebuilds it from the provider's row locked inside the
write, so what another of them committed meanwhile is kept. A listing whose provider changed base
URL or key while it was asking stores nothing and answers with the stored list. `model_list_at` is
when the provider was last asked; a save that only adds a typed model leaves it, and the price
prefill with it. A save or a Test clears this server process's ten-minute cache once committed, and a listing
that read the row before such a clear doesn't cache its answer. With several web replicas, another
replica's cache can stay stale until it expires; the stored `model_list` is right either way.

**Token estimates** (`estimateTextTokens` in `packages/shared/src/ai.ts`) count text the way a
byte-pair tokenizer splits it: a word of up to six ASCII letters is a token, digits three to a
token, punctuation three, other letters 2.6 characters a token. It was measured against OpenAI's
`o200k` tokenizer (gpt-oss and OpenAI's current models) on the samples in
`apps/server/test/fixtures/tokens/o200k.json`, made with tiktoken 0.12.0; `ai/estimate.test.ts`
keeps it 0–20% high on each. Kinds whose tokenizer wasn't measured (Anthropic, Google, OpenRouter,
an OpenAI-compatible server) get the higher of that and one token per 2.4 characters.

## One door: `callModel`

`apps/server/src/ai/call.ts` exports `callModel`, and **no other file may call the SDK's
generation functions**. `ai/no-direct-calls.test.ts` fails on any `generateText`, `streamText`,
`embed` or `embedMany` call elsewhere under `src/`. Each call:

1. checks images: JPEG, PNG or WebP with no EXIF;
2. is admitted by the pacer: the circuit breaker, the provider's own token window (from its
   rate-limit headers, `ai/pacing.ts`) and the key's concurrency (1 for Groq, 2 otherwise);
3. reserves its estimated cost against every budget bucket (`kept.ai_reserve`); a cap or a pause
   refuses with one `over_budget` ledger row;
4. runs `generateText` with `maxRetries: 0`, an output-token cap and the provider's wait for an
   answer (`callTimeoutMs`: `wait_seconds`, read through `kept.ai_provider_wait`, 80 s unless set,
   10 to 240 s by `AI_WAIT_SECONDS` in `@kept/shared`), with no database transaction open.
   Embeddings keep 80 s. The most, 240 s, stays inside the 5-minute key and payer leases the call
   holds. The job expiries (`jobs/policies.ts`) count, for each call, the pacer's sleeps in place
   (up to 3 × 10 s, step 2) before its wait: two calls for `extract` (a room photo's read and
   merge), one for `enrich-aliases`, and for `assistant-turn` a last step started just inside the
   turn's 180 s, its model call and then a query embedding for each of its at most four tool
   calls. pg-boss doesn't expire those jobs, and run them again, while such a call still waits. A
   search by meaning over locations paid by different providers embeds once for each provider,
   which that count leaves out;
5. maps the result to an outcome (`LEDGER_OUTCOMES`: `ok`, `refused`, `rate_limited`,
   `over_budget`, `provider_error`, `timeout`, `schema_invalid`, `truncated`);
6. settles: works out the cost (`ai/cost.ts`), writes one `llm_calls` row and releases its leases.

### When Kept stops

A deploy or restart sends SIGTERM, and `stop()` in `apps/server/src/main.ts` first has the worker
take no more jobs (`stopTakingJobs`, pg-boss `offWork`), then aborts the `stopping` signal the
jobs that wait on a model hold: `assistant-turn`, `extract` and `enrich-aliases`. Their call ends
at once (`signal` on `callModel`): it is settled and ledgered like any other, outcome `timeout`
with the error code `interrupted`, on the tokens the provider reported, and the breaker and the
provider's window are left alone. A call the stop reaches before it is sent is not sent and has no
row, including one sleeping in the pacer for the provider's window (up to `MAX_INLINE_SLEEPS`
times 10 s): the stop wakes it, and it holds no lease. Then the job hands its work back, as its
last write, and returns:

- an assistant turn goes back to `queued` (`status_reason` `interrupted`), its stored steps kept,
  and its job is sent again in the same transaction (`assistant/loop.ts` `handBack`). The next
  process claims a `queued` turn at once and resumes after the last stored step, so only the cut
  call is made again;
- a photo read goes back to `queued` (`interrupted`) and its job is sent again
  (`extraction/job.ts`), also when the stop comes right after the claim, before its files are
  read or a floor plan's page is drawn;
- an enrichment batch is sent again as it was (`enrich/job.ts`).

The re-sent job is new to pg-boss, so its data carries what the earlier jobs knew
(`jobs/hand-back.ts`): `handBacks`, the hand-backs so far, and `spent`, the attempts already
used. A hand-back spends no attempt and gives none back: the next job's ledger `attempt` and its
retries count on from `spent`. A pause's re-send (a cap, the provider's window) keeps both as they
came. After `MAX_HAND_BACKS` (3) a stop is an ordinary retryable failure
(the cut call's `interrupted`): pg-boss retries it with the job's own retries, or it ends
`failed`, so work stopped again and again can't loop for ever.

If pg-boss's stop timeout fails the job just before its hand-back commits, the job's retry must
not take the work from the job the hand-back sent. A turn claimed by a hand-back's job carries
`status_reason` `handback_<n>` while it runs (the API shows no reason for a running turn), and a
retry takes a `running` turn over at once only when its job's `handBacks` is at least `n`. An
enrichment run's state keeps `handBacks`, and a job of the chain with a lower count stops as
superseded. An extraction needs neither: its claim never takes over a `running` read before the
expiry.

With the RollingUpdate of a split or S3 install the new pod is already up and takes the work within
its polling interval; with one container it is taken when Kept starts again. pg-boss's graceful
stop still waits up to 30 s for whatever else is running: a turn's tool reads, a floor plan's PDF
page, a room photo's merge (not cut short: it would fall back to names). Past that, pg-boss fails
what is left, for its retry. The Compose files give the `kept` service `stop_grace_period: 40s`
for that 30 s and the HTTP drain after it, since Docker's default is 10 s. The chart gives a pod
`terminationGracePeriodSeconds: 45`, its 5 s `preStop` and then the same 40 s (the worker, with no
`preStop`, 40), not Kubernetes's 30. AI work is handed back within milliseconds either way, and
other work a kill cuts short waits for its job's expiry, as after a crash.

A crash hands nothing back. The row stays `running`, and the work is taken again only when its job
expires (`jobs/policies.ts`): a turn's claim treats a `running` turn as stale on pg-boss's retry
or after the expiry, an extraction's after the expiry.

## The ledger and spend

`llm_calls` is append-only, partitioned by month, and written only by the `kept.ai_*` database
doors: the application roles have no INSERT policy on it, so a row can't be forged from
application code. A row records the task (`LEDGER_TASKS`, such as `extract_receipt`,
`assistant_turn`, `embed_query`), who paid, tokens, cost and outcome. **It never holds a prompt,
an image, a reply or a key.** Caps and budgets live in `ai_budgets`; reaching 80% and 100% of a
cap sends a notice, and 100% pauses work until the cap resets or is raised. Prices are versioned
rows in `ai_model_prices`. The full table definitions are in `apps/server/src/db/schema/ai.ts`.

## Extraction

A capture enqueues one `extract` job (`apps/server/src/extraction/job.ts`), which runs in the
capturing person's scope:

1. **claim** the extraction and mark it `running`, committed before any AI work;
2. **prepare** the parts (`extraction/image.ts`): GPS-free images re-encoded on the server, or a
   PDF receipt's text;
3. **call** `extract()` (`ai/extract.ts`) with the mode's prompt (`extraction/prompts/`: `thing`,
   `receipt`, `label`, `reading`, `service-invoice`) and wire schema (`ai/wire.ts`);
4. **parse leniently** against `EXTRACTION_SCHEMAS`: a field that doesn't parse is dropped, not
   the whole answer;
5. **check** in code (`extraction/checks.ts`): receipt lines reconcile with the total, readings
   against their meter, no future dates, VIN checksums; then apply and look for duplicates.

A THING answer whose every object was dropped ends `failed` with the reason `no_object`; an empty
`objects` list from the model succeeds with nothing applied and `found: 0`. Under **Several things
in one photo** the box is optional in the parse (`ThingManyExtraction`; the wire still asks for it)
and needed only when the answer names more than one (`keptObjects`): a box out of 0–1 is dropped,
never rescaled.
The parse records a record key the schema refuses (an alias language that isn't one) as `*`, never
the key. `GET /api/v1/things/:id/extractions` lists each attempt's `dropped` paths with the rule each
failed (`schema` for the parse, `no_box`, `low_confidence`…), each path naming the object or the
receipt line by its index in the model's answer (`modelIndexes`), even after the parse dropped an
earlier one. The Inbox's view of a draft carries `found` too. Every path is walked against the
schema of the attempt's mode and ends in `*` at the first part that doesn't fit, so a key the model
made up is never shown, in rows stored before 1.14.12 too.

A cap pauses the extraction (`paused_budget`); a provider limit makes it `waiting_provider`
until the reset. Neither spends a retry. Fields below 0.6 confidence always wait for review.

## The assistant and tool calling

`apps/server/src/assistant/loop.ts` runs the loop itself. Every model step is one `callModel`:
one provider request, one reservation, one ledger row. The SDK is never allowed to loop: tools
carry no `execute`, and the stop condition is one step.

The tools are the MCP tool definitions (`TOOL_DEFS` from `@kept/mcp`), handled by
`apps/server/src/tools/registry.ts`. Read tools run at once as the person. **Write tools never
run**: each becomes a proposal card the person confirms. See [MCP](/developers/mcp/).

A step does not send every tool: `assistant/select.ts` picks the core (finding things, add, update,
move, mark seen) plus each topic the thread's last three questions name by keyword in each of the
app's languages, plus any tool the thread called. With a provider's per-minute limit known, the loop
tries that set, then the latest question's alone, then the core, before trimming the output
allowance and old tool results (`assistant/fit.ts`). `assistant/select.test.ts` checks the first
request with every module on stays under Groq's free 8,000 tokens a minute, and that every tool
the evaluation set's scripts call is offered for its question.

## Embeddings

The source is the instance setting `embeddings_source`, set at boot from `KEPT_EMBEDDINGS`
(`apps/server/src/embeddings/provider.ts`):

- `provider` (the default): each location's resolved embeddings model, through `embedValues` in
  `callModel`. A location with none is keyword-only. OpenAI and Google are asked for `EMBED_DIMS`
  (768); OpenRouter (`POST /api/v1/embeddings`) and OpenAI-compatible servers answer their
  model's own length, up to 2,000. `embedValues` refuses a response with vectors of another length
  than asked, or of two lengths (`vector_length`), so a model key never holds vectors search
  can't compare.
- `off`: no embedding jobs; keyword search only.
- `local` (an on-server model) is **not built in 1.0**: a trial of it failed on memory, so the server refuses `KEPT_EMBEDDINGS=local`.

Vectors are stored with pgvector and searched with an exact cosine scan inside a database door;
an HNSW index measured worse here.

## The mock provider

With `KEPT_AI_MOCK=1` every call answers from `apps/server/src/ai/mock.ts`, built on the SDK's
`MockLanguageModelV4` and `MockEmbeddingModelV4`. Tests, the e2e run and the evaluation runs in CI
use it; the server refuses it when `NODE_ENV=production`. It answers:

- by the SHA-256 of the first image, from `test/fixtures/eval/mock-answers.json`;
- otherwise with a schema-valid answer for the mode;
- for the assistant, from a script per question (`ai/mock-script.ts`,
  `test/fixtures/assistant/cases.json`).

An answer can act out failures: a `length` stop, invalid JSON, a 429 with `retry-after`, a 401, a
timeout. Real-provider tests in `ai/real-providers.test.ts` are skipped unless `KEPT_AI_SMOKE=1`.

## Evaluations

Three harnesses under `apps/server/eval/`, run from the repo root:

```sh
pnpm eval:extraction --dir apps/server/test/fixtures/eval   # the mock, no network
pnpm eval:assistant
pnpm eval:search
```

Each uses the mock unless `--provider` and `--model` are given. A real run reads its key only from
`KEPT_EVAL_API_KEY`, never prints it, and stops before `--max-calls` or `--max-cost`. Reports go to
`.tmp/evals/` (git-ignored) with numbers and case ids only. The harness README is
[`apps/server/eval/README.md`](https://github.com/keptinventory/kept/blob/main/apps/server/eval/README.md).

## Adding a provider kind

1. Add the kind to `PROVIDER_KINDS` in `packages/shared/src/ai.ts`, with its key prefix (if it has
   one) in `KEY_PREFIXES`, its `DEFAULT_MODELS` entry and its `DATA_USE_NOTE_KEYS` entry.
2. `ai_providers.kind` is checked against `PROVIDER_KINDS`, so the change needs a
   [migration](/developers/migrations/) for the check constraint.
3. In `apps/server/src/ai/providers.ts`: a default base URL, a case in `modelFor`,
   `callSettingsFor` and, if it has embeddings, `embeddingModelFor`.
4. Its model listing in `ai/models.ts` and its rate-limit headers in `ai/pacing.ts` (a provider
   without such headers is paced by Kept's budgets and the breaker only).
5. The web labels in `apps/web/src/components/ai/` and strings in every catalogue
   ([i18n](/developers/i18n-rtl/)).
6. Mock-backed tests for the new paths; a real smoke run is the maintainer's step.
