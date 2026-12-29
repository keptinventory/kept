/**
 * The `extract` tenant job (D19, D94, D121, D166, D206).
 * One per capture (a receipt's per purchase), sent by the capture service in
 * its own transaction with `{extractionId}` only, and run in the capturing person's scope: the
 * handler re-reads everything under row-level security (the rule in jobs/boss.ts), so a job
 * naming someone else's extraction finds nothing and ends.
 *
 * 1. **Claim** (one short transaction): the extraction, locked; gone or no longer writable → done.
 *    Only `queued`, `paused_budget`, `waiting_provider` (a re-sent pause) and a `running` one left
 *    behind by a crashed worker (untouched for the job's expiry, JOB_POLICIES.extract) run; anything else was
 *    superseded or replayed. AI capture must be effective in the location and allowed to the
 *    person (`ai.capture`), else `no_provider`: the capture stays an ordinary draft (D19). On, but
 *    with no provider resolving: `waiting_provider` / `no_provider` until one is connected. Then
 *    `running`, committed **before any AI work** (D166).
 * 2. **Parts** (image.ts, no transaction): GPS-free images, or a PDF receipt's text. A draft
 *    service record's invoice is a RECEIPT read with the service-invoice prompt
 *    and schema (each line's kind), from the record's `invoice` pages; apply.ts only suggests.
 * 3. **The call** (`extract()`, T8): the mode's prompt and wire schema, the ledger task
 *    `extract_<mode>`, the prompt version, the job id as the request id and the retry as the
 *    attempt, and the links (extraction, thing, attachments). Resolution, pacing, the budgets and
 *    the ledger row are callModel's (ai/call.ts), each door in its own short transaction.
 * 4. **The outcome**, in one transaction:
 *    - ok → checks.ts, apply.ts, duplicates.ts, and `succeeded` with `result`, `applied` and
 *      `llm_call_id`; a receipt's paper crop after it commits.
 *    - a cap → `paused_budget` until the cap's date, with the cap's reason, and the job is sent
 *      again for that time. A manual pause (`infinity`) waits for Resume, which re-sends it.
 *    - the provider → `waiting_provider` (never shown as paused, D206) until its reset,
 *      retry-after or breaker time, and sent again then. A rejected key waits for a new one.
 *    - Neither pause spends an attempt: the re-sent job starts its own retries.
 *    - a retryable failure → `queued` and a throw, so pg-boss retries (JOB_POLICIES.extract);
 *      after the last retry, `failed`.
 *    - a final failure → `failed` with the outcome as the reason (`truncated`, `schema_invalid`,
 *      `refused`…): the inbox shows "Couldn't read this photo" with Retry.
 *    - a THING answer whose every object was dropped → `failed`, `no_object` (D409, #649), with
 *      the dropped paths in `result`; an empty list from the model itself succeeds with nothing
 *      applied and `found: 0` ("AI found nothing in this photo").
 * 5. **Kept stopping** (#688, `stopping`): right after the claim, before the call, or during it
 *    (aborted and settled), the photo is handed back: `queued` (`interrupted`) and sent again for
 *    now in one transaction, for the next process to read at once. The job carries the attempts
 *    spent so far, so a hand-back gives no new ones, and the hand-back count: past
 *    MAX_HAND_BACKS (jobs/hand-back.ts) a stop is a retryable failure. Nothing of this run is
 *    written after it. A crash hands nothing back: the `running` row waits out the job's expiry (claim).
 *    A room's merge (room/finish.ts) is not cut short: pg-boss's stop timeout bounds it.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  type CaptureMode,
  can,
  type ExtractionMode,
  type PlanExtraction,
  type Role,
  type RoomExtraction,
} from '@kept/shared';
import type pg from 'pg';
import sharp from 'sharp';
import { FOREVER } from '../ai/breaker.js';
import { type CallResult, type ImageInput, INTERRUPTED, isInterrupted } from '../ai/call.js';
import { toDbTime } from '../ai/db-run.js';
import { type Extracted, extract } from '../ai/extract.js';
import type { AiDeps } from '../ai/routes.js';
import { actorOf } from '../audit/actor.js';
import { audited } from '../audit/audited.js';
import { aiCaptureState, NO_PROVIDER } from '../capture/service.js';
import { type ExtraObject, multiItemOn, splitDrafts } from '../capture/split.js';
import type { Pools } from '../db/pools.js';
import { type Scope, withScope } from '../db/scope.js';
import { lockBlobKeys } from '../files/blob-locks.js';
import { defineJob, type JobDefinition, type JobMeta } from '../jobs/boss.js';
import {
  attemptOf,
  type HandBackData,
  mayHandBack,
  nextHandBack,
  retriesLeft,
  withHandBacks,
} from '../jobs/hand-back.js';
import { heldTransactionSeconds, JOB_POLICIES } from '../jobs/policies.js';
import type { SystemJobDeps } from '../jobs/system.js';
import { endPlanRead, planTurnOf, renderPdfForPlan, writePlanRead } from '../map/floor-plans.js';
import { finishRoom } from '../room/finish.js';
import { checkRoom } from '../room/objects.js';
import { derivativeKey, type FileStorage, originalKey } from '../storage/blob-store.js';
import { LIMIT_INPUT_PIXELS, VARIANT_SIZES } from '../storage/derivatives.js';
import { type ApplyResult, apply, type ExtractionRow, typeNames } from './apply.js';
import { atModelIndex, type CheckContext, type Checked, check, keptObjects } from './checks.js';
import { openDuplicate } from './duplicates.js';
import { MAX_RECEIPT_PAGES, partsFor, type SourceFile } from './image.js';
import { PROMPT_VERSIONS, promptFor, THING_MANY_VERSION } from './prompts/index.js';
import {
  PROMPT_VERSION as SERVICE_INVOICE_VERSION,
  serviceInvoicePrompt,
} from './prompts/service-invoice.js';

export const EXTRACT_JOB = 'extract';

/** How long a `running` extraction is left alone: the job's expiry (JOB_POLICIES.extract). */
const STALE_RUNNING_SECONDS = JOB_POLICIES.extract.expireInSeconds;

export type ExtractionJobDeps = {
  pools: Pick<Pools, 'app' | 'system'>;
  ai: AiDeps | null;
  files: FileStorage | null;
  /** Sends `extract` again for `startAfter`, on the given scoped transaction (a pause or a
   * hand-back), with the hand-back count and attempts spent (#688) when there are any. */
  sendLater: (
    client: pg.ClientBase,
    extractionId: string,
    startAfter: Date,
    carry?: Required<HandBackData>,
  ) => Promise<void>;
  /** Aborted when Kept begins a graceful stop (#688): the photo is handed back (handBack). */
  stopping?: AbortSignal;
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };
  /** Re-crop a receipt's display to the paper the model outlined. Off in the worker: a
   * real run (Groq, 2026-09-29) outlined [0, 0, 0.7, 0.6] for a receipt filling the photo, which
   * would crop the display wrongly. On once the evaluation set shows bboxes are right. */
  cropToPaper?: boolean;
};

/** What a run ended as (the tests read it; the job logs it). */
export type RunOutcome =
  | { status: 'skipped'; why: 'missing' | 'not_runnable' }
  | { status: 'no_provider' }
  | { status: 'succeeded'; callId: string; result: ApplyResult; checked: Checked }
  /** A room photo read: its objects wait for the capture's other photos (room/finish.ts). */
  | { status: 'read'; callId: string; objects: number }
  | { status: 'paused_budget' | 'waiting_provider'; until: Date; reason: string; resent: boolean }
  | { status: 'failed'; reason: string }
  /** Kept is stopping (#688): back to `queued` and sent again for the next process. */
  | { status: 'handed_back' };

/** Waiting for a provider to be connected: no end of its own, and nothing is sent again. */
const waitingForProvider = (): RunOutcome => ({
  status: 'waiting_provider',
  until: FOREVER,
  reason: NO_PROVIDER,
  resent: false,
});

/** Thrown for pg-boss to retry the job; the extraction is back to `queued`. */
export class RetryExtraction extends Error {
  constructor(readonly reason: string) {
    super(`extraction will be retried: ${reason}`);
    this.name = 'RetryExtraction';
  }
}

const EXTRACTION_COLUMNS = `e.id, e.location_id, e.attachment_id, e.thing_id, e.purchase_id,
  e.meter_id, e.service_record_id, e.floor_plan_id, e.mode, e.attempt, e.status, e.requested_by,
  e.created_at`;

type Claimed = {
  ex: ExtractionRow;
  files: SourceFile[];
  texts: Map<string, string>;
  checkCtx: CheckContext;
  languages: string[];
  meter: { kind: string; unit: string } | null;
  thingId: string | null;
  /** THING (#209): the account's tags the model may pick from, most used first. */
  tags: string[];
  /** THING, ROOM (#785): the type names the model may pick from. */
  types: string[];
  /** PLAN (D266): the quarter turn the plan is read at. */
  planTurn: number;
};

async function roleIn(client: pg.ClientBase, locationId: string): Promise<Role | null> {
  const { rows } = await client.query<{ role: Role }>(
    `SELECT role FROM public.memberships
      WHERE location_id = $1 AND user_id = kept.current_user_id()
        AND (expires_at IS NULL OR expires_at > now())`,
    [locationId],
  );
  return rows[0]?.role ?? null;
}

/** The location's languages (D41): its own list, else its owner's locale, else the person's,
 * else English. Base codes only. */
export async function languagesOf(client: pg.ClientBase, locationId: string): Promise<string[]> {
  const { rows } = await client.query<{ languages: string[]; owner_locale: string | null }>(
    `SELECT l.languages,
            (SELECT up.locale FROM public.memberships m
               JOIN public.user_profiles up ON up.user_id = m.user_id
              WHERE m.location_id = l.id AND m.role = 'owner' LIMIT 1) AS owner_locale
       FROM public.locations l WHERE l.id = $1`,
    [locationId],
  );
  const r = rows[0];
  const base = (code: string) => code.toLowerCase().split('-')[0] as string;
  const own = [...new Set((r?.languages ?? []).map(base).filter((c) => /^[a-z]{2,3}$/.test(c)))];
  if (own.length > 0) return own;
  if (r?.owner_locale) return [base(r.owner_locale)];
  const { rows: me } = await client.query<{ locale: string }>(
    'SELECT locale FROM public.user_profiles WHERE user_id = kept.current_user_id()',
  );
  return [me[0]?.locale ? base(me[0].locale) : 'en'];
}

/** The attachments to send: the extraction's own, or its receipt's pages, that one first;
 * a service invoice's pages likewise. */
async function sourcesOf(client: pg.ClientBase, ex: ExtractionRow): Promise<SourceFile[]> {
  if (ex.mode === 'receipt' && ex.service_record_id !== null) {
    const { rows } = await client.query<{
      attachment_id: string;
      file_id: string;
      location_id: string;
      mime: string;
    }>(
      `SELECT a.id AS attachment_id, f.id AS file_id, f.location_id, f.mime
         FROM public.attachments a JOIN public.files f ON f.id = a.file_id
        WHERE a.service_record_id = $2 AND a.role = 'invoice'
        ORDER BY (a.id = $1) DESC, a.sort, a.created_at, a.id
        LIMIT ${MAX_RECEIPT_PAGES}`,
      [ex.attachment_id, ex.service_record_id],
    );
    return rows.map((r) => ({
      attachmentId: r.attachment_id,
      fileId: r.file_id,
      locationId: r.location_id,
      mime: r.mime,
    }));
  }
  const receipt = ex.mode === 'receipt' && ex.purchase_id !== null;
  const { rows } = await client.query<{
    attachment_id: string;
    file_id: string;
    location_id: string;
    mime: string;
  }>(
    receipt
      ? `SELECT a.id AS attachment_id, f.id AS file_id, f.location_id, f.mime
           FROM public.attachments a JOIN public.files f ON f.id = a.file_id
          WHERE a.purchase_id = $2 AND a.role = 'receipt'
          ORDER BY (a.id = $1) DESC, a.created_at, a.sort, a.id
          LIMIT ${MAX_RECEIPT_PAGES}`
      : `SELECT a.id AS attachment_id, f.id AS file_id, f.location_id, f.mime
           FROM public.attachments a JOIN public.files f ON f.id = a.file_id
          WHERE a.id = $1`,
    receipt ? [ex.attachment_id, ex.purchase_id] : [ex.attachment_id],
  );
  return rows.map((r) => ({
    attachmentId: r.attachment_id,
    fileId: r.file_id,
    locationId: r.location_id,
    mime: r.mime,
  }));
}

type StatusUpdate = {
  status: string;
  reason?: string | null;
  until?: Date | null;
  callId?: string | null;
  result?: unknown;
  applied?: unknown;
};

/** Sets the extraction's status (and what goes with it) unless a re-run superseded it. */
async function setStatus(client: pg.ClientBase, id: string, u: StatusUpdate): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE public.extractions
        SET status = $2, status_reason = $3, paused_until = $4::timestamptz,
            llm_call_id = coalesce($5::uuid, llm_call_id),
            result = coalesce($6::jsonb, result), applied = coalesce($7::jsonb, applied)
      WHERE id = $1 AND status <> 'superseded'`,
    [
      id,
      u.status,
      u.reason ? u.reason.slice(0, 60) : null,
      u.until ? toDbTime(u.until) : null,
      u.callId ?? null,
      u.result === undefined ? null : JSON.stringify(u.result),
      u.applied === undefined ? null : JSON.stringify(u.applied),
    ],
  );
  return (rowCount ?? 0) > 0;
}

/** The extraction, if it should run now, marked `running` and committed. */
async function claim(
  deps: ExtractionJobDeps,
  scope: Scope,
  extractionId: string,
): Promise<Claimed | RunOutcome> {
  return withScope(deps.pools.app, scope, async (tx, client) => {
    // FOR UPDATE passes only rows the UPDATE policy allows: a location the person can no longer
    // write in reads as missing, like one they never could.
    const { rows } = await client.query<ExtractionRow & { stale: boolean }>(
      `SELECT ${EXTRACTION_COLUMNS},
              e.updated_at < now() - make_interval(secs => $2) AS stale
         FROM public.extractions e WHERE e.id = $1 FOR UPDATE`,
      [extractionId, STALE_RUNNING_SECONDS],
    );
    const ex = rows[0];
    if (!ex) return { status: 'skipped', why: 'missing' } as const;
    const runnable =
      ['queued', 'paused_budget', 'waiting_provider'].includes(ex.status) ||
      (ex.status === 'running' && ex.stale);
    if (!runnable) return { status: 'skipped', why: 'not_runnable' } as const;

    // A capture undone into the trash before its photo was read (a waiting one, sent when a key
    // is saved) isn't read: the name would have nowhere to go. It ends as a plain draft, which
    // the inbox's "Name N unnamed photos" offers to name if the thing is restored.
    if (ex.thing_id) {
      const { rows: t } = await client.query<{ trashed: boolean }>(
        'SELECT deleted_at IS NOT NULL AS trashed FROM public.things WHERE id = $1',
        [ex.thing_id],
      );
      if (t[0]?.trashed) {
        await setStatus(client, ex.id, { status: 'no_provider' });
        return { status: 'no_provider' } as const;
      }
    }

    const role = await roleIn(client, ex.location_id);
    const state =
      role !== null && can(role, 'ai.capture') && deps.ai !== null
        ? await aiCaptureState(tx, client, ex.location_id, role)
        : 'off';
    if (state === 'waiting') {
      // AI capture is on here but no provider resolves (yet, or any more): it waits for one to
      // be connected, which sends it again (ai/api.ts), rather than ending as a plain draft.
      await setStatus(client, ex.id, { status: 'waiting_provider', reason: NO_PROVIDER });
      return waitingForProvider();
    }
    if (state === 'off') {
      await setStatus(client, ex.id, { status: 'no_provider' });
      return { status: 'no_provider' } as const;
    }
    await setStatus(client, ex.id, { status: 'running' });

    const files = await sourcesOf(client, ex);
    const texts = new Map<string, string>();
    const pdfs = files.filter((f) => f.mime === 'application/pdf').map((f) => f.fileId);
    if (pdfs.length > 0) {
      const { rows: t } = await client.query<{ file_id: string; text: string }>(
        'SELECT file_id, text FROM public.file_text WHERE file_id = ANY ($1::uuid[])',
        [pdfs],
      );
      for (const r of t) texts.set(r.file_id, r.text);
    }
    const { rows: loc } = await client.query<{ timezone: string }>(
      'SELECT timezone FROM public.locations WHERE id = $1',
      [ex.location_id],
    );
    const { rows: cur } = await client.query<{ code: string }>(
      'SELECT code FROM public.currencies WHERE enabled ORDER BY code',
    );
    let meter: Claimed['meter'] = null;
    let thingId = ex.thing_id;
    if (ex.meter_id) {
      const { rows: m } = await client.query<{ kind: string; unit: string; thing_id: string }>(
        'SELECT kind, unit, thing_id FROM public.meters WHERE id = $1',
        [ex.meter_id],
      );
      if (m[0]) {
        meter = { kind: m[0].kind, unit: m[0].unit };
        thingId ??= m[0].thing_id;
      }
    }
    if (ex.service_record_id) {
      const { rows: r } = await client.query<{ thing_id: string | null }>(
        'SELECT thing_id FROM public.service_records WHERE id = $1',
        [ex.service_record_id],
      );
      thingId ??= r[0]?.thing_id ?? null;
    }
    const languages = await languagesOf(client, ex.location_id);
    // #209: the household's tags a THING answer may pick from (never a new one), at most 100.
    const { rows: tags } =
      ex.mode === 'thing'
        ? await client.query<{ name: string }>(
            `SELECT g.name FROM public.tags g
               JOIN public.locations l ON l.owner_account_id = g.owner_account_id
              WHERE l.id = $1
              ORDER BY (SELECT count(*) FROM public.thing_tags x WHERE x.tag_id = g.id) DESC,
                       lower(g.name), g.id
              LIMIT 100`,
            [ex.location_id],
          )
        : { rows: [] };
    // #785: and the types, so a hint is a name the household has.
    const types =
      ex.mode === 'thing' || ex.mode === 'room' ? await typeNames(client, ex.location_id) : [];
    const planTurn = ex.floor_plan_id ? await planTurnOf(client, ex.floor_plan_id) : 0;
    return {
      ex,
      files,
      texts,
      languages,
      meter,
      thingId,
      planTurn,
      tags: tags.map((r) => r.name),
      types,
      checkCtx: {
        timezone: loc[0]?.timezone ?? 'UTC',
        languages,
        enabledCurrencies: cur.map((c) => c.code.trim()),
      },
    };
  });
}

/** Step 4 for a failure: back to `queued` and a throw while retries remain, else `failed`.
 * `result`: what the answer was, for a failure after an answer (`no_object`'s dropped paths). */
async function fail(
  deps: ExtractionJobDeps,
  scope: Scope,
  id: string,
  reason: string,
  retryable: boolean,
  job: JobMeta | undefined,
  callId: string | null,
  result?: unknown,
): Promise<RunOutcome> {
  const again = retryable && retriesLeft(job);
  await withScope(deps.pools.app, scope, (_tx, client) =>
    setStatus(client, id, { status: again ? 'queued' : 'failed', reason, callId, result }),
  );
  if (again) throw new RetryExtraction(reason);
  return { status: 'failed', reason };
}

/** What a pause's re-send keeps from earlier hand-backs (#688): the count and the attempts spent
 * before this job, as they came (the pause itself spends none). Nothing when there were none. */
const carried = (job: JobMeta | undefined): Required<HandBackData> | undefined =>
  (job?.handBacks ?? 0) > 0 || (job?.spent ?? 0) > 0
    ? { handBacks: job?.handBacks ?? 0, spent: job?.spent ?? 0 }
    : undefined;

/** Step 5: Kept is stopping. Back to `queued` and sent again for now, unless a re-run
 * superseded it meanwhile; the caller returns at once. */
async function handBack(
  deps: ExtractionJobDeps,
  scope: Scope,
  id: string,
  job: JobMeta | undefined,
): Promise<RunOutcome> {
  await withScope(deps.pools.app, scope, async (_tx, client) => {
    const ours = await setStatus(client, id, { status: 'queued', reason: INTERRUPTED });
    if (ours) await deps.sendLater(client, id, new Date(), nextHandBack(job));
  });
  return { status: 'handed_back' };
}

async function readBlob(files: FileStorage, key: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of await files.blobs.stream(key)) {
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

/**
 * The display and thumb made again from the original, upright and cropped to the paper
 * (the original itself stays byte-identical, D196). Best effort: the extraction has succeeded
 * whatever happens here.
 */
async function cropToPaper(
  deps: ExtractionJobDeps,
  scope: Scope,
  locationId: string,
  crop: NonNullable<ApplyResult['crop']>,
): Promise<void> {
  const files = deps.files;
  if (!files) return;
  const [x, y, w, h] = crop.bbox;
  if (w < 0.2 || h < 0.2 || (w > 0.97 && h > 0.97)) return; // nothing worth cropping
  const upright = await sharp(await readBlob(files, originalKey(locationId, crop.fileId)), {
    limitInputPixels: LIMIT_INPUT_PIXELS,
    autoOrient: true,
  }).toBuffer({ resolveWithObject: true });
  const W = upright.info.width;
  const H = upright.info.height;
  const left = Math.min(W - 1, Math.max(0, Math.floor(x * W)));
  const top = Math.min(H - 1, Math.max(0, Math.floor(y * H)));
  const width = Math.min(W - left, Math.ceil(w * W));
  const height = Math.min(H - top, Math.ceil(h * H));
  if (width < 16 || height < 16) return;
  const dir = await mkdtemp(path.join(files.tmpDir, 'crop-'));
  const variants: { variant: 'display' | 'thumb'; width: number; height: number; bytes: number }[] =
    [];
  try {
    for (const variant of ['display', 'thumb'] as const) {
      const side = VARIANT_SIZES[variant];
      const out = path.join(dir, `${variant}.jpg`);
      const info = await sharp(upright.data, { limitInputPixels: LIMIT_INPUT_PIXELS })
        .extract({ left, top, width, height })
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 82 })
        .toFile(out);
      await files.blobs.put(derivativeKey(crop.fileId, variant), out, {
        contentType: 'image/jpeg',
        bytes: info.size,
      });
      variants.push({ variant, width: info.width, height: info.height, bytes: info.size });
    }
    await withScope(deps.pools.app, scope, async (tx, client) => {
      await lockBlobKeys(client, [
        originalKey(locationId, crop.fileId),
        ...variants.map((v) => derivativeKey(crop.fileId, v.variant)),
      ]);
      await client.query('SELECT kept.set_file_display($1, $2)', [
        crop.fileId,
        JSON.stringify(variants),
      ]);
      await audited(tx, {
        locationId,
        actor: actorOf(scope),
        action: 'file.crop',
        entity: { type: 'file', id: crop.fileId },
        after: { bbox: crop.bbox, variants: variants.map((v) => v.variant) },
      });
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * One run of the job for `extractionId`, in `scope`. A room photo's run that ended (read, failed
 * for good, or with no provider) then tries to finish its room capture: the last photo to end
 * does (room/finish.ts).
 */
export async function runExtraction(
  deps: ExtractionJobDeps,
  scope: Scope,
  extractionId: string,
  job?: JobMeta,
): Promise<RunOutcome> {
  const outcome = await runOne(deps, scope, extractionId, job);
  if (outcome.status === 'failed' || outcome.status === 'no_provider') {
    // A floor plan whose read ended without a result says so on the map (D266).
    await withScope(deps.pools.app, scope, async (_tx, client) => {
      const { rows } = await client.query<{ floor_plan_id: string | null }>(
        'SELECT floor_plan_id FROM public.extractions WHERE id = $1',
        [extractionId],
      );
      const plan = rows[0]?.floor_plan_id;
      if (plan) await endPlanRead(client, plan, outcome.status === 'failed' ? 'failed' : 'off');
    });
  }
  if (['read', 'failed', 'no_provider'].includes(outcome.status)) {
    const room = await withScope(deps.pools.app, scope, async (_tx, client) => {
      const { rows } = await client.query<{ room_capture_id: string | null }>(
        'SELECT room_capture_id FROM public.extractions WHERE id = $1',
        [extractionId],
      );
      return rows[0]?.room_capture_id ?? null;
    });
    if (room) {
      try {
        await finishRoom(deps, scope, room, job);
      } catch (e) {
        deps.log.error({ err: e, roomCaptureId: room }, 'room capture could not be finished');
      }
    }
  }
  return outcome;
}

async function runOne(
  deps: ExtractionJobDeps,
  scope: Scope,
  extractionId: string,
  job?: JobMeta,
): Promise<RunOutcome> {
  const claimed = await claim(deps, scope, extractionId);
  if ('status' in claimed) return claimed;
  const { ex } = claimed;
  // Past MAX_HAND_BACKS a stop is an ordinary retryable failure (the cut call's `interrupted`).
  const handsBack = mayHandBack(job);
  // A stop before the parts are made (blob reads, a floor plan's page): nothing more is done.
  if (deps.stopping?.aborted && handsBack) return handBack(deps, scope, ex.id, job);
  const ai = deps.ai as AiDeps;
  const mode: ExtractionMode = ex.mode;
  const plan = mode === 'plan';
  // A draft service record's invoice, read on the RECEIPT path.
  const invoice = mode === 'receipt' && ex.service_record_id !== null;

  let result: CallResult<Extracted<ExtractionMode>> | { status: 'no_provider' };
  let sent: { attachmentIds: string[]; fromDisplay: boolean[] };
  // Several things in one THING photo (D230): asked for only when the admin turned it on.
  const many = mode === 'thing' && (await multiItemOn(deps.pools));
  let image: ImageInput | undefined;
  try {
    if (!deps.files) throw new Error('extraction: the worker has no file storage');
    const storage = deps.files;
    const parts = await partsFor(mode, claimed.files, {
      blobs: storage.blobs,
      textOf: async (fileId) => claimed.texts.get(fileId) ?? null,
      ...(plan
        ? {
            turn: claimed.planTurn,
            renderPdf: (fileId: string) => renderPdfForPlan(storage, ex.location_id, fileId),
          }
        : {}),
    });
    if (plan && parts.images.length === 0) {
      // A plan is read from its image: a PDF whose first page can't be drawn won't be on a retry.
      const pdf = claimed.files.some((f) => f.mime === 'application/pdf');
      return await fail(deps, scope, ex.id, pdf ? 'pdf_render' : 'no_image', false, job, null);
    }
    if (parts.images.length === 0 && parts.documentText === undefined) {
      // Nothing to send. A PDF whose text isn't read yet may have it on a retry.
      const pdfWaiting = claimed.files.some((f) => f.mime === 'application/pdf');
      return await fail(
        deps,
        scope,
        ex.id,
        pdfWaiting ? 'no_text' : 'no_image',
        pdfWaiting,
        job,
        null,
      );
    }
    sent = {
      attachmentIds: parts.images.flatMap((i) => (i.attachmentId ? [i.attachmentId] : [])),
      fromDisplay: parts.fromDisplay,
    };
    const promptCtx = {
      languages: claimed.languages,
      pages: parts.images.length,
      ...(parts.documentText !== undefined ? { documentText: parts.documentText } : {}),
      meter: claimed.meter,
      ...(mode === 'thing' && !many && claimed.tags.length > 0 ? { tags: claimed.tags } : {}),
      ...(claimed.types.length > 0 ? { types: claimed.types } : {}),
    };
    image = parts.images[0];
    const prompt = invoice
      ? serviceInvoicePrompt(promptCtx)
      : promptFor(mode, promptCtx, many ? THING_MANY_VERSION : undefined);
    // A stop while the parts were made: the photo isn't sent.
    if (deps.stopping?.aborted && handsBack) return await handBack(deps, scope, ex.id, job);
    const rt = await ai.runtime(scope);
    result = await extract(rt, {
      mode,
      images: parts.images,
      prompt,
      locationId: ex.location_id,
      userId: scope.userId,
      links: { extractionId: ex.id, ...(claimed.thingId ? { thingId: claimed.thingId } : {}) },
      requestId: (job?.id ?? `extract:${ex.id}`).slice(0, 64),
      attempt: attemptOf(job),
      jobId: job?.id ?? ex.id,
      ...(invoice ? { schema: 'service-invoice' as const } : {}),
      ...(many ? { schema: 'thing-many' as const } : {}),
      ...(deps.stopping ? { signal: deps.stopping } : {}),
    });
  } catch (e) {
    if (e instanceof RetryExtraction) throw e;
    deps.log.error({ err: e, extractionId: ex.id }, 'extraction failed before a result');
    // Back to `queued` for pg-boss's retry, or `failed` after the last one; then rethrow so the
    // job's failure is recorded either way.
    await fail(deps, scope, ex.id, 'internal', true, job, null).catch(() => {});
    throw e;
  }

  // Cut short by the stop: the call is settled, and the next process reads the photo again.
  if (isInterrupted(result) && handsBack) return handBack(deps, scope, ex.id, job);
  switch (result.status) {
    case 'no_provider':
      // The provider went between the claim and the call (removed, or its key rejected): the
      // photo waits for the next one, as a capture with none does (claim).
      await withScope(deps.pools.app, scope, (_tx, client) =>
        setStatus(client, ex.id, { status: 'waiting_provider', reason: NO_PROVIDER }),
      );
      return waitingForProvider();
    case 'paused': {
      const status = result.kind === 'cap' ? 'paused_budget' : 'waiting_provider';
      // A manual pause or a rejected key has no end: Resume or a new key re-sends it.
      const endless = result.until.getTime() >= FOREVER.getTime();
      const paused = result;
      await withScope(deps.pools.app, scope, async (_tx, client) => {
        const ours = await setStatus(client, ex.id, {
          status,
          reason: paused.reason,
          until: paused.until,
          callId: paused.callId ?? null,
        });
        if (ours && !endless) await deps.sendLater(client, ex.id, paused.until, carried(job));
      });
      return { status, until: result.until, reason: result.reason, resent: !endless };
    }
    case 'failed': {
      // A stop past MAX_HAND_BACKS says so, rather than the ledger's `timeout`.
      const reason = isInterrupted(result) ? INTERRUPTED : result.outcome;
      return fail(deps, scope, ex.id, reason, result.retryable, job, result.callId || null);
    }
    case 'ok':
      break;
  }

  const ok = result;
  if (plan) {
    const img = image;
    const stored = await withScope(deps.pools.app, scope, async (_tx, client) => {
      const { rows } = await client.query<{ status: string }>(
        'SELECT status FROM public.extractions WHERE id = $1 FOR UPDATE',
        [ex.id],
      );
      if (rows[0]?.status !== 'running' || !img || !ex.floor_plan_id) return null;
      const read = await writePlanRead(client, ex.floor_plan_id, {
        answer: ok.value.value as PlanExtraction,
        image: { w: img.width, h: img.height },
        dropped: ok.value.dropped,
        promptVersion: PROMPT_VERSIONS.plan,
      });
      await setStatus(client, ex.id, {
        status: 'succeeded',
        callId: ok.callId,
        result: {
          mode,
          promptVersion: PROMPT_VERSIONS.plan,
          attachmentIds: sent.attachmentIds,
          rooms: read.drafts.rooms.length,
          dropped: ok.value.dropped,
        },
      });
      return read;
    });
    if (!stored) return { status: 'skipped', why: 'not_runnable' };
    return { status: 'read', callId: ok.callId, objects: stored.drafts.rooms.length };
  }
  if (mode === 'room') {
    const read = checkRoom(ok.value.value as RoomExtraction, claimed.checkCtx, ok.value.dropped);
    const stored = await withScope(deps.pools.app, scope, async (_tx, client) => {
      const { rows } = await client.query<{ status: string }>(
        'SELECT status FROM public.extractions WHERE id = $1 FOR UPDATE',
        [ex.id],
      );
      if (rows[0]?.status !== 'running') return false;
      return setStatus(client, ex.id, {
        status: 'succeeded',
        callId: ok.callId,
        result: {
          mode,
          promptVersion: PROMPT_VERSIONS.room,
          attachmentIds: sent.attachmentIds,
          objects: read.objects,
          more: read.more,
          ...(read.skipped > 0 ? { skipped: read.skipped } : {}),
          dropped: ok.value.dropped,
        },
      });
    });
    if (!stored) return { status: 'skipped', why: 'not_runnable' };
    return { status: 'read', callId: ok.callId, objects: read.objects.length };
  }
  const promptVersion = invoice
    ? SERVICE_INVOICE_VERSION
    : many
      ? THING_MANY_VERSION
      : PROMPT_VERSIONS[mode];
  const value = ok.value.value as { objects?: { bbox?: ExtraObject['bbox'] }[] };
  // THING (D409): a box only tells several things apart; an answer that kept none of the things
  // it named fails, with the dropped paths, where an empty list from the model succeeds.
  const things =
    mode === 'thing' && Array.isArray(value.objects)
      ? keptObjects(value.objects, ok.value.dropped, many)
      : null;
  if (things?.none) {
    return fail(deps, scope, ex.id, 'no_object', false, job, ok.callId, {
      mode,
      promptVersion,
      attachmentIds: sent.attachmentIds,
      dropped: [
        ...ok.value.dropped.map((path) => ({ path, reason: 'schema' as const })),
        ...things.dropped,
      ],
    });
  }
  const done = await withScope(deps.pools.app, scope, async (tx, client) => {
    // A re-run may have superseded this attempt while the model was reading.
    const { rows } = await client.query<{ status: string }>(
      'SELECT status FROM public.extractions WHERE id = $1 FOR UPDATE',
      [ex.id],
    );
    if (rows[0]?.status !== 'running') return null;
    const objects = many && things ? things.objects : null;
    const checked = check(
      mode as Exclude<CaptureMode, 'room'>,
      (objects ? { objects: objects.slice(0, 1) } : value) as never,
      ok.value.dropped,
      claimed.checkCtx,
    );
    // The checks' own drops name the object they read by its index in the model's answer, as
    // the parse's do; the things dropped for want of a box go after the parse's.
    const schemaCount = ok.value.dropped.length;
    const first = things?.indexes[0];
    if (first !== undefined && first !== 0) {
      checked.dropped.splice(
        schemaCount,
        Number.POSITIVE_INFINITY,
        ...atModelIndex(checked.dropped.slice(schemaCount), first),
      );
    }
    checked.dropped.splice(schemaCount, 0, ...(things?.dropped ?? []));
    // The other objects, each checked as a capture of its own; split into drafts after commit.
    const extras: ExtraObject[] = (objects ?? []).slice(1).flatMap((o) => {
      const c = check('thing', { objects: [o] } as never, [], claimed.checkCtx);
      return c.mode === 'thing' && o.bbox ? [{ bbox: o.bbox, fields: c.fields }] : [];
    });
    const applyCtx = { tx, client, scope, requestId: job?.id ?? ex.id };
    const applied = await apply(applyCtx, ex, checked, sent);
    if ((checked.mode === 'thing' || checked.mode === 'label') && ex.thing_id) {
      const serial = applied.suggestions.find((s) => s.field === 'serial');
      const { rows: t } = await client.query<{ capture_batch_id: string | null }>(
        'SELECT capture_batch_id FROM public.things WHERE id = $1',
        [ex.thing_id],
      );
      const dup = await openDuplicate(
        client,
        { id: ex.thing_id, locationId: ex.location_id, batchId: t[0]?.capture_batch_id ?? null },
        ex.id,
        serial ? String(serial.value) : null,
      );
      if (dup) applied.inbox.push(dup);
    }
    await setStatus(client, ex.id, {
      status: 'succeeded',
      callId: ok.callId,
      result: {
        mode,
        promptVersion,
        // How many things the answer named, when not one: none found, or the split's count.
        ...(things?.objects.length === 0
          ? { found: 0 }
          : extras.length > 0
            ? { found: extras.length + 1 }
            : {}),
        attachmentIds: sent.attachmentIds,
        fields: checked.fields,
        dropped: checked.dropped,
        suggestions: applied.suggestions,
        ...(applied.flags ? { flags: applied.flags } : {}),
      },
      applied: applied.applied,
    });
    return { checked, applied, extras };
  });
  if (!done) return { status: 'skipped', why: 'not_runnable' };
  if (done.applied.crop && deps.cropToPaper) {
    try {
      await cropToPaper(deps, scope, ex.location_id, done.applied.crop);
    } catch (e) {
      deps.log.error({ err: e, extractionId: ex.id }, 'receipt crop failed');
    }
  }
  if (done.extras.length > 0 && image && ex.thing_id) {
    try {
      await splitDrafts(
        { pools: deps.pools, files: deps.files, log: deps.log },
        scope,
        { id: ex.id, location_id: ex.location_id, thing_id: ex.thing_id },
        done.extras,
        image,
      );
    } catch (e) {
      deps.log.error({ err: e, extractionId: ex.id }, 'multi-item split failed');
    }
  }
  return { status: 'succeeded', callId: ok.callId, result: done.applied, checked: done.checked };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The `extract` job. Aggregated by jobs/capture.ts; without `deps.ai` every extraction it runs
 * ends `no_provider`. */
export function extractionJobs(deps: SystemJobDeps): JobDefinition[] {
  return [
    defineJob({
      name: EXTRACT_JOB,
      kind: 'tenant',
      policy: JOB_POLICIES.extract,
      handler: async ({ data, scope, client, job }) => {
        const extractionId = (data as { extractionId?: unknown } | null)?.extractionId;
        if (typeof extractionId !== 'string' || !UUID.test(extractionId)) {
          throw new Error('extract job: data names no extraction');
        }
        const app = deps.pools.app;
        if (!app) throw new Error('extract job: the worker has no kept_app pool');
        // runJob() holds this scoped transaction open, unused, while each step commits on its
        // own connection; the model call waits as long as its provider says (#610).
        await client.query(
          `SET LOCAL idle_in_transaction_session_timeout = '${heldTransactionSeconds(EXTRACT_JOB)}s'`,
        );
        const send = deps.sendTenant;
        const outcome = await runExtraction(
          {
            pools: { app, system: deps.pools.system },
            ai: deps.ai ?? null,
            files: deps.files ?? null,
            sendLater: async (c, id, startAfter, carry) => {
              if (!send) throw new Error('extract job: the worker cannot send jobs');
              await send(c, EXTRACT_JOB, { extractionId: id, ...carry }, { startAfter });
            },
            log: deps.log,
            ...(deps.stopping ? { stopping: deps.stopping } : {}),
          },
          scope,
          extractionId.toLowerCase(),
          withHandBacks(job, data),
        );
        deps.log.info(
          {
            extractionId,
            outcome: outcome.status,
            ...(outcome.status === 'failed' ? { reason: outcome.reason } : {}),
          },
          'extraction ran',
        );
      },
    }),
  ];
}
