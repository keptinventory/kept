/**
 * Step-3 fetchers, query keys and hooks, over the contract in ./types.ts and the paths in
 * ./paths.ts. Keys are factories under one prefix per area (`captureKeys.inbox.*`,
 * `captureKeys.ai.*`, …) so a mutation invalidates by prefix. Lists follow the list standard:
 * `useInfiniteQuery` over `next_cursor`.
 *
 * Writes are fetchers on `captureApi` for the screens to wrap in `useMutation`; an undoable one
 * answers `undo: {eventId, until}` for T31's `useUndo`. The undo route itself, hints and mark
 * seen are step 2's (`inventoryApi`, `inventoryPaths`).
 */
import {
  isErrorCode,
  type SnapshotPage,
  type SyncOpsRequest,
  type SyncOpsResponse,
} from '@kept/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiError, api, ifMatch, written } from '../client';
import { qs } from '../inventory/paths';
import { nextCursor } from '../inventory/queries';
import type { FileView } from '../inventory/types';
import { capturePaths as p } from './paths';
import type {
  AccountTemplate,
  AccountTemplatesResponse,
  AiCall,
  AiCallDetail,
  AiCallParams,
  AiCap,
  AiCapsParams,
  AiCapsResponse,
  AiExplain,
  AiModelListing,
  AiPrice,
  AiPricePrefill,
  AiPricesResponse,
  AiProvider,
  AiProvidersResponse,
  AiScope,
  AiStatus,
  AiTestResult,
  AiUsage,
  AiUsageParams,
  BarcodeLookup,
  BatchUndoResult,
  BoxCheckBody,
  BoxCheckResult,
  BoxCheckSummary,
  CaptureBatch,
  CaptureBatchParams,
  CaptureResult,
  ClaimBody,
  ClaimResult,
  CreateCaptureBody,
  CreateImportBody,
  CreateLabelBatchBody,
  CreateLabelBatchResult,
  CreateTemplateBody,
  DryRunResult,
  ExtractBody,
  ExtractionState,
  ExtractionsResponse,
  ExtractResult,
  ImportRun,
  InboxAcceptBody,
  InboxActionResult,
  InboxBulkBody,
  InboxBulkResult,
  InboxCandidates,
  InboxCurrencyBody,
  InboxMergeBody,
  InboxPage,
  InboxParams,
  InboxReadingBody,
  InboxReceiptBody,
  InboxRestoreResult,
  LabelBatch,
  LabelBatchPreview,
  LabelSummary,
  LabelTemplate,
  LabelTemplateBody,
  LabelTemplateListParams,
  Page,
  PauseAiBody,
  PrinterProfile,
  PrinterProfileBody,
  PrinterProfileListParams,
  ProviderScope,
  PutAiCapBody,
  PutAiPriceBody,
  PutAiProviderBody,
  RecostBody,
  RecostResult,
  ResumeAiBody,
  ResumeAiResult,
  SaveAsTemplateBody,
  ScanOutcome,
  ScanResolveBatchBody,
  ScanResolveBatchResult,
  ScanResolveBody,
  ScanSessionView,
  SnapshotParams,
  TemplatesResponse,
  UndoableResponse,
  UpdateTemplateBody,
} from './types';

export const captureKeys = {
  captures: {
    all: ['captures'] as const,
    batches: (params: CaptureBatchParams = {}) => ['captures', 'batches', params] as const,
  },
  extractions: (thingId: string) => ['extractions', thingId] as const,
  inbox: {
    all: ['inbox'] as const,
    list: (params: InboxParams = {}) => ['inbox', 'list', params] as const,
    candidates: (id: string, line?: number) => ['inbox', 'candidates', id, line ?? null] as const,
  },
  labels: {
    all: ['labels'] as const,
    batches: (locationId?: string) => ['labels', 'batches', locationId ?? null] as const,
    batch: (id: string) => ['labels', 'batch', id] as const,
    summary: (locationId?: string) => ['labels', 'summary', locationId ?? null] as const,
    /** An account's sheet templates and printer profiles (#389): not under `all`, so printing
     * a batch never refetches them. */
    templates: (accountId: string) => ['label-setup', 'templates', accountId] as const,
    printers: (accountId: string) => ['label-setup', 'printers', accountId] as const,
  },
  barcode: (code: string) => ['barcode', code] as const,
  boxChecks: (thingId: string) => ['box-checks', thingId] as const,
  imports: {
    all: ['imports'] as const,
    list: (locationId?: string) => ['imports', 'list', locationId ?? null] as const,
    run: (id: string) => ['imports', 'run', id] as const,
  },
  templates: {
    all: ['templates'] as const,
    usable: (locationId: string) => ['templates', 'usable', locationId] as const,
    account: (accountId: string) => ['templates', 'account', accountId] as const,
  },
  undoable: (thingId: string) => ['undoable', thingId] as const,
  ai: {
    all: ['ai'] as const,
    status: (locationId: string | null) => ['ai', 'status', locationId] as const,
    providers: ['ai', 'providers'] as const,
    models: (providerId: string) => ['ai', 'models', providerId] as const,
    explain: (scope: AiScope, locationId?: string) =>
      ['ai', 'explain', scope, locationId ?? null] as const,
    caps: (params: AiCapsParams) => ['ai', 'caps', params] as const,
    prices: (history = false) => ['ai', 'prices', { history }] as const,
    usage: (params: AiUsageParams) => ['ai', 'usage', params] as const,
    calls: (params: AiCallParams) => ['ai', 'calls', params] as const,
    call: (id: string) => ['ai', 'call', id] as const,
  },
};
const k = captureKeys;

/** The error an upload that isn't JSON-in answers with (the client's own shape). */
async function uploadError(res: Response): Promise<ApiError> {
  let body: { error?: unknown; code?: unknown; hint?: unknown } = {};
  try {
    body = await res.json();
  } catch {
    // Not JSON: the status says enough.
  }
  const code = typeof body.code === 'string' && isErrorCode(body.code) ? body.code : 'internal';
  return new ApiError(
    res.status,
    code,
    typeof body.error === 'string' ? body.error : `HTTP ${res.status}`,
    typeof body.hint === 'string' ? { hint: body.hint } : {},
  );
}

// ----- fetchers --------------------------------------------------------------------------------

export const captureApi = {
  // sync
  snapshot: (params: SnapshotParams = {}) => api.get<SnapshotPage>(p.syncSnapshot + qs(params)),
  syncOps: (body: SyncOpsRequest) => api.post<SyncOpsResponse>(p.syncOps, body),

  // capture
  capture: (body: CreateCaptureBody, idempotencyKey: string) =>
    api.post<CaptureResult>(p.captures, body, { 'idempotency-key': idempotencyKey }),
  batches: (params: CaptureBatchParams = {}) =>
    api.get<Page<CaptureBatch>>(
      p.captureBatches +
        qs({ ...params, mine: params.mine === undefined ? undefined : params.mine ? 1 : 0 }),
    ),
  undoBatch: (batchId: string) => api.post<BatchUndoResult>(p.captureBatchUndo(batchId)),
  /** The phone-made display JPEG (D34, D36): raw bytes with their SHA-256. */
  putDisplay: async (fileId: string, jpeg: Blob, sha256: string): Promise<FileView> => {
    let res: Response;
    try {
      res = await fetch(p.fileDisplay(fileId), {
        method: 'PUT',
        credentials: 'include',
        headers: { 'content-type': 'image/jpeg', 'x-kept-sha256': sha256 },
        body: jpeg,
      });
    } catch {
      throw new ApiError(0, 'offline', 'Needs a connection');
    }
    if (!res.ok) throw await uploadError(res);
    return (await res.json()) as FileView;
  },

  // extraction
  extract: (thingId: string, body: ExtractBody = {}) =>
    api.post<ExtractResult>(p.thingExtract(thingId), body),
  extractions: (thingId: string) => api.get<ExtractionsResponse>(p.thingExtractions(thingId)),

  // inbox
  inbox: (params: InboxParams = {}) =>
    api.get<InboxPage>(
      p.inbox +
        qs({ ...params, mine: params.mine === undefined ? undefined : params.mine ? 1 : 0 }),
    ),
  /** Undoable (D150): one bulk event, in X-Kept-Audit-Event and as `undo`. */
  inboxBulk: (body: InboxBulkBody) => written.post<InboxBulkResult>(p.inboxBulk, body),
  inboxCandidates: (id: string, line?: number) =>
    api.get<InboxCandidates>(p.inboxCandidates(id) + qs({ line })),
  inboxAccept: (id: string, body: InboxAcceptBody, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxAccept(id), body, ifMatch(rowVersion)),
  inboxReceipt: (id: string, body: InboxReceiptBody, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxReceipt(id), body, ifMatch(rowVersion)),
  inboxCurrency: (id: string, body: InboxCurrencyBody, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxCurrency(id), body, ifMatch(rowVersion)),
  inboxMerge: (id: string, body: InboxMergeBody, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxMerge(id), body, ifMatch(rowVersion)),
  inboxNotDuplicate: (id: string, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxNotDuplicate(id), {}, ifMatch(rowVersion)),
  inboxReading: (id: string, body: InboxReadingBody, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxReading(id), body, ifMatch(rowVersion)),
  inboxRestore: (id: string, rowVersion: number) =>
    api.post<InboxRestoreResult>(p.inboxRestore(id), {}, ifMatch(rowVersion)),
  inboxDismiss: (id: string, rowVersion: number) =>
    api.post<InboxActionResult>(p.inboxDismiss(id), {}, ifMatch(rowVersion)),
  /** Undoable (D150): the draft's trash, in X-Kept-Audit-Event and as `undo`. */
  inboxDiscard: (id: string, rowVersion: number) =>
    written.post<InboxActionResult>(p.inboxDiscard(id), {}, ifMatch(rowVersion)),
  // A room capture's card (#194).
  roomPlaces: (id: string, indexes: number[], rowVersion: number) =>
    api.post<{ placeIds: string[] }>(p.inboxRoomPlaces(id), { indexes }, ifMatch(rowVersion)),
  roomSeen: (id: string, thingIds: string[], rowVersion: number) =>
    api.post<Record<string, never>>(p.inboxRoomSeen(id), { thingIds }, ifMatch(rowVersion)),
  /** `cover` (#435): one of the card's photos, kept as the room's (or the box's) cover. */
  roomDone: (id: string, rowVersion: number, cover?: string) =>
    api.post<{ photosKept: boolean }>(
      p.inboxRoomDone(id),
      cover ? { cover } : {},
      ifMatch(rowVersion),
    ),
  roomDiscard: (id: string, rowVersion: number) =>
    api.post<{ photosKept: boolean }>(p.inboxRoomDiscard(id), {}, ifMatch(rowVersion)),
  roomRetry: (id: string, rowVersion: number) =>
    api.post<Record<string, never>>(p.inboxRoomRetry(id), {}, ifMatch(rowVersion)),

  // labels
  createLabelBatch: (body: CreateLabelBatchBody) =>
    api.post<CreateLabelBatchResult>(p.labelBatches, body),
  /** The builder's preview: the same call with `dryRun`, no batch saved, no blank allocated. */
  previewLabelBatch: (body: CreateLabelBatchBody) =>
    api.post<LabelBatchPreview>(p.labelBatches, { ...body, dryRun: true }),
  labelBatches: (locationId?: string, cursor?: string) =>
    api.get<Page<LabelBatch>>(p.labelBatches + qs({ locationId, cursor })),
  labelBatch: (id: string) => api.get<LabelBatch>(p.labelBatch(id)),
  labelBatchPrinted: (id: string) => api.post<LabelBatch>(p.labelBatchPrinted(id)),
  labelBatchDismiss: (id: string) => api.post<LabelBatch>(p.labelBatchDismiss(id)),
  labelSummary: (locationId?: string, placeId?: string) =>
    api.get<LabelSummary>(p.labelSummary + qs({ locationId, placeId })),
  claim: (code: string, body: ClaimBody) => api.post<ClaimResult>(p.codeClaim(code), body),
  /** A page of the account's sheet templates; without a cursor and at the largest page, all of
   * them (an account keeps at most 100). */
  labelTemplates: (accountId: string, params: LabelTemplateListParams = {}) =>
    api.get<Page<LabelTemplate>>(
      p.accountLabelTemplates(accountId) + qs({ limit: 200, ...params }),
    ),
  createLabelTemplate: (accountId: string, body: LabelTemplateBody) =>
    api.post<LabelTemplate>(p.accountLabelTemplates(accountId), body),
  updateLabelTemplate: (id: string, rowVersion: number, body: Partial<LabelTemplateBody>) =>
    api.patch<LabelTemplate>(p.labelTemplate(id), body, ifMatch(rowVersion)),
  deleteLabelTemplate: (id: string) => api.del(p.labelTemplate(id)),
  printerProfiles: (accountId: string, params: PrinterProfileListParams = {}) =>
    api.get<Page<PrinterProfile>>(
      p.accountPrinterProfiles(accountId) + qs({ limit: 200, ...params }),
    ),
  createPrinterProfile: (accountId: string, body: PrinterProfileBody) =>
    api.post<PrinterProfile>(p.accountPrinterProfiles(accountId), body),
  updatePrinterProfile: (id: string, rowVersion: number, body: Partial<PrinterProfileBody>) =>
    api.patch<PrinterProfile>(p.printerProfile(id), body, ifMatch(rowVersion)),
  deletePrinterProfile: (id: string) => api.del(p.printerProfile(id)),

  // scan, barcodes, box checks
  resolveScan: (body: ScanResolveBody) => api.post<ScanOutcome>(p.scanResolve, body),
  resolveScanBatch: (body: ScanResolveBatchBody) =>
    api.post<ScanResolveBatchResult>(p.scanResolveBatch, body),
  scanSession: (id: string) => api.get<ScanSessionView>(p.scanSession(id)),
  barcode: (code: string) => api.get<BarcodeLookup>(p.barcode(code)),
  boxCheck: (containerId: string, body: BoxCheckBody) =>
    api.post<BoxCheckResult>(p.thingBoxCheck(containerId), body),
  boxChecks: (containerId: string, cursor?: string) =>
    api.get<Page<BoxCheckSummary>>(p.thingBoxChecks(containerId) + qs({ cursor })),

  // CSV import
  createImport: (body: CreateImportBody) => api.post<ImportRun>(p.importsCsv, body),
  dryRun: (id: string) => api.post<DryRunResult>(p.importDryRun(id)),
  runImport: (id: string) => api.post<ImportRun>(p.importStart(id)),
  cancelImport: (id: string) => api.post<ImportRun>(p.importCancel(id)),
  importRun: (id: string) => api.get<ImportRun>(p.importRun(id)),
  imports: (locationId?: string) => api.get<Page<ImportRun>>(p.imports + qs({ locationId })),

  // templates
  templates: (locationId: string) => api.get<TemplatesResponse>(p.templates + qs({ locationId })),
  accountTemplates: (accountId: string) =>
    api.get<AccountTemplatesResponse>(p.accountTemplates(accountId)),
  createTemplate: (accountId: string, body: CreateTemplateBody) =>
    api.post<AccountTemplate>(p.accountTemplates(accountId), body),
  updateTemplate: (id: string, body: UpdateTemplateBody, rowVersion: number) =>
    api.patch<AccountTemplate>(p.template(id), body, ifMatch(rowVersion)),
  deleteTemplate: (id: string) => api.del(p.template(id)),
  saveAsTemplate: (thingId: string, body: SaveAsTemplateBody) =>
    api.post<AccountTemplate>(p.thingSaveAsTemplate(thingId), body),

  // undo; the undo itself is inventoryApi's POST /audit/:eventId/undo
  undoable: (thingId: string) => api.get<UndoableResponse>(p.thingUndoable(thingId)),

  // AI
  aiStatus: (locationId: string | null) =>
    api.get<AiStatus>(p.aiStatus + qs({ locationId: locationId ?? undefined })),
  aiProviders: () => api.get<AiProvidersResponse>(p.aiProviders),
  putAiProvider: (scope: ProviderScope, body: PutAiProviderBody, rowVersion?: number) =>
    api.put<AiProvider>(p.aiProvider(scope), body, ifMatch(rowVersion)),
  testAiProvider: (id: string) => api.post<AiTestResult>(p.aiProviderTest(id)),
  aiModels: (id: string, refresh = false) =>
    api.get<AiModelListing>(p.aiProviderModels(id) + qs({ refresh: refresh ? 1 : undefined })),
  deleteAiProvider: (id: string) => api.del(p.aiProvider(id)),
  aiExplain: (scope: AiScope, locationId?: string) =>
    api.get<AiExplain>(p.aiExplain + qs({ scope, locationId })),
  aiCaps: (params: AiCapsParams) => api.get<AiCapsResponse>(p.aiCaps + qs(params)),
  putAiCap: (body: PutAiCapBody, rowVersion?: number) =>
    api.put<AiCap>(p.aiCaps, body, ifMatch(rowVersion)),
  deleteAiCap: (id: string) => api.del(p.aiCap(id)),
  resumeAi: (capId: string, body: ResumeAiBody = {}) =>
    api.post<ResumeAiResult>(p.aiCapResume(capId), body),
  pauseAi: (body: PauseAiBody) => api.post<AiCap>(p.aiPause, body),
  aiPrices: (history = false) =>
    api.get<AiPricesResponse>(p.aiPrices + qs({ history: history ? 1 : undefined })),
  addAiPrice: (body: PutAiPriceBody) => api.post<AiPrice>(p.adminAiPrices, body),
  prefillAiPrices: (providerId: string) =>
    api.post<AiPricePrefill>(p.adminAiPricesPrefill, { providerId }),
  deleteAiPrice: (providerKind: string, model: string) =>
    api.del(p.adminAiPrice(providerKind, model)),
  recostAi: (body: RecostBody) => api.post<RecostResult>(p.adminAiPricesRecost, body),
  aiUsage: (params: AiUsageParams) => api.get<AiUsage>(p.aiUsage + qs(params)),
  aiCalls: (params: AiCallParams) => api.get<Page<AiCall>>(p.aiCalls + qs(params)),
  aiCall: (id: string) => api.get<AiCallDetail>(p.aiCall(id)),
  /** The CSV download's URL for the same filters (a link, not a fetch). */
  aiCallsCsvUrl: (params: AiCallParams) => p.aiCallsCsv + qs(params),
};

// ----- hooks -----------------------------------------------------------------------------------

export const useCaptureBatches = (params: CaptureBatchParams = {}) =>
  useInfiniteQuery({
    queryKey: k.captures.batches(params),
    queryFn: ({ pageParam }) =>
      captureApi.batches({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });

/** How often a page looks again while a photo is being named. */
export const NAMING_POLL_MS = 3000;

/**
 * A provider wait ending further away than this has no end: the server's longest finite wait is
 * an hour (ai/breaker.ts MAX_TRIP_MS), and a browser timer past 2^31-1 ms overflows and fires at
 * once, which would poll without pause.
 */
const LONGEST_WAIT_MS = 24 * 3_600_000;

/** Waits the server never ends on its own: a person connects a provider or replaces the key. */
const ENDLESS_WAITS = new Set(['auth', 'no_provider']);

/** What the poll reads: an attempt, or an inbox item's `extraction`. */
export type ExtractionLike = {
  /** The attempt's id: how long it has stood still is kept by it. */
  id?: string;
  status: ExtractionState;
  statusReason?: string | null;
  pausedUntil?: string | null;
};

/** The slowest a page looks again at an attempt that isn't moving. */
const SLOWEST_POLL_MS = 60_000;

/**
 * How often to look at an attempt that has stood still for `stillMs`: every `NAMING_POLL_MS` at
 * first (a naming takes seconds), then a tenth of the time it has stood still, at most once a
 * minute. A row nothing moves any more (its re-sent job found it gone and stopped,
 * extraction/job.ts `claim`) is looked at once a minute, not every 3 s while the page is open.
 */
const backOff = (stillMs: number) =>
  Math.round(Math.min(SLOWEST_POLL_MS, Math.max(NAMING_POLL_MS, stillMs / 10)));

/**
 * A gap between two looks longer than this means the page wasn't watching (closed, left, a hidden
 * tab skipping its ticks): a page that is polls at least every `SLOWEST_POLL_MS`.
 */
const UNWATCHED_MS = 2 * SLOWEST_POLL_MS;

/**
 * When this page first saw each attempt (by id) in the state it is in now, and when it last
 * looked. Not the attempt's `createdAt`: the server claims a waiting or paused attempt straight to
 * `running` with the createdAt it was made with (extraction/job.ts `claim`), so an hour's wait
 * would make a fresh naming look old; and an inbox item's `extraction` carries no time at all.
 */
const seen = new Map<string, { status: ExtractionState; since: number; lastSeen: number }>();

/** For tests: forget every attempt's clock, so one case's looks don't carry into the next. */
export function resetNamingClock(): void {
  seen.clear();
}

/**
 * How long this attempt has been in its state while this page watched (0 without an id). A new
 * state, or a look after the page wasn't watching, starts the clock again: what happened unseen
 * (a whole wait, then running again) is not the attempt standing still.
 */
function stillFor(latest: ExtractionLike, now: number): number {
  if (!latest.id) return 0;
  const was = seen.get(latest.id);
  if (was?.status === latest.status && now - was.lastSeen <= UNWATCHED_MS) {
    was.lastSeen = Math.max(was.lastSeen, now);
    return Math.max(0, now - was.since);
  }
  seen.set(latest.id, { status: latest.status, since: now, lastSeen: now });
  return 0;
}

/**
 * How often a page should look at an extraction again (#650), or `false` for never:
 * - queued or running: every `NAMING_POLL_MS`, the name is about to arrive; the longer it stands
 *   still, the less often (`backOff`), at most once a minute;
 * - waiting for a provider with an end (a rate limit, a quota, the provider down): the server
 *   re-sends the attempt itself when the wait ends (extraction/job.ts `sendLater`), so once then,
 *   never sooner than `NAMING_POLL_MS`; an end already past backs off from the end, one it can't
 *   read from when the page first saw the wait;
 * - waiting with no end (`auth`, `no_provider`, Postgres `infinity`): never, a person acts;
 * - paused by a cap, done, failed, superseded, or no attempt: never. The paused banner and the
 *   waiting line have their own handling.
 */
export function extractionPollInterval(
  latest: ExtractionLike | undefined,
  now = Date.now(),
): number | false {
  if (!latest) return false;
  switch (latest.status) {
    case 'queued':
    case 'running':
      return backOff(stillFor(latest, now));
    case 'waiting_provider': {
      if (latest.statusReason && ENDLESS_WAITS.has(latest.statusReason)) break;
      // The server writes an endless wait as the word (extraction/routes.ts `iso`).
      if (latest.pausedUntil === 'infinity') break;
      // First, so the move into the wait is recorded: the running the page saw before it must
      // not count the wait as standing still when the re-sent attempt runs again.
      const still = stillFor(latest, now);
      const wait = latest.pausedUntil ? Date.parse(latest.pausedUntil) - now : Number.NaN;
      if (wait > LONGEST_WAIT_MS) break;
      if (wait > 0) return Math.max(NAMING_POLL_MS, wait);
      return backOff(Number.isNaN(wait) ? still : -wait);
    }
  }
  if (latest.id) seen.delete(latest.id);
  return false;
}

/** Whether a page will look at this extraction again on its own: it is still on its way. */
export const extractionIsPending = (latest: ExtractionLike | undefined, now = Date.now()) =>
  extractionPollInterval(latest, now) !== false;

export const useExtractions = (thingId: string) =>
  useQuery({
    queryKey: k.extractions(thingId),
    queryFn: () => captureApi.extractions(thingId),
    enabled: !!thingId,
    // "Naming…" on the thing's page turns into the name without a reload (#650), as the inbox does.
    refetchInterval: (q) => extractionPollInterval(q.state.data?.items[0]),
    // A hidden tab skips its poll ticks and the app doesn't refetch on focus (createQueryClient):
    // coming back while it is still on its way looks again at once, fresh or not, rather than a
    // whole interval later (up to an hour for a breaker trip that ended meanwhile).
    refetchOnWindowFocus: (q) => (extractionIsPending(q.state.data?.items[0]) ? 'always' : false),
  });

/** The soonest any item on these pages should be looked at again, or `false` for never. */
export function inboxPollInterval(
  pages: readonly { items: readonly { extraction?: ExtractionLike }[] }[] | undefined,
  now = Date.now(),
): number | false {
  let soonest: number | false = false;
  for (const pg of pages ?? [])
    for (const i of pg.items) {
      const ms = extractionPollInterval(i.extraction, now);
      if (ms !== false && (soonest === false || ms < soonest)) soonest = ms;
    }
  return soonest;
}

export const useInbox = (params: InboxParams = {}, enabled = true) =>
  useInfiniteQuery({
    queryKey: k.inbox.list(params),
    enabled,
    queryFn: ({ pageParam }) =>
      captureApi.inbox({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    // "Naming…" turns into the name without leaving the page (a phone, 2026-10-07: photos named
    // on the server still read "Unnamed" until the inbox was opened again), and a provider wait
    // the server re-sends is looked at again when it ends (#650).
    refetchInterval: (q) => inboxPollInterval(q.state.data?.pages),
    // And at once on coming back to the tab while any item is on its way, as the thing page.
    refetchOnWindowFocus: (q) =>
      inboxPollInterval(q.state.data?.pages) !== false ? 'always' : false,
  });
/** A receipt's candidates, ranked for one of its lines when `line` is given. */
export const useInboxCandidates = (
  id: string,
  { line, enabled = true }: { line?: number; enabled?: boolean } = {},
) =>
  useQuery({
    queryKey: k.inbox.candidates(id, line),
    queryFn: () => captureApi.inboxCandidates(id, line),
    enabled: enabled && !!id,
  });

export const useLabelBatches = (locationId?: string) =>
  useInfiniteQuery({
    queryKey: k.labels.batches(locationId),
    queryFn: ({ pageParam }) => captureApi.labelBatches(locationId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });
export const useLabelBatch = (id: string) =>
  useQuery({ queryKey: k.labels.batch(id), queryFn: () => captureApi.labelBatch(id) });
export const useLabelSummary = (locationId?: string) =>
  useQuery({
    queryKey: k.labels.summary(locationId),
    queryFn: () => captureApi.labelSummary(locationId),
  });

/** An account's sheet templates (#389); nothing while no account is known. */
export const useLabelTemplates = (accountId: string | undefined) =>
  useQuery({
    queryKey: k.labels.templates(accountId ?? ''),
    queryFn: () => captureApi.labelTemplates(accountId ?? ''),
    enabled: !!accountId,
    staleTime: 60_000,
  });
/** The settings screen's list of sheet templates (the list standard: search, filters, grouping,
 * sort, pages). Under the templates' key, so a write refreshes it with the rest. */
export const useLabelTemplatePages = (accountId: string, params: LabelTemplateListParams) =>
  useInfiniteQuery({
    queryKey: [...k.labels.templates(accountId), 'pages', params],
    queryFn: ({ pageParam }) =>
      captureApi.labelTemplates(accountId, { ...params, limit: 50, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });
/** The settings screen's list of printers. */
export const usePrinterProfilePages = (accountId: string, params: PrinterProfileListParams) =>
  useInfiniteQuery({
    queryKey: [...k.labels.printers(accountId), 'pages', params],
    queryFn: ({ pageParam }) =>
      captureApi.printerProfiles(accountId, { ...params, limit: 50, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });
/** An account's printer profiles (#389). */
export const usePrinterProfiles = (accountId: string | undefined) =>
  useQuery({
    queryKey: k.labels.printers(accountId ?? ''),
    queryFn: () => captureApi.printerProfiles(accountId ?? ''),
    enabled: !!accountId,
    staleTime: 60_000,
  });

/** A barcode's lookup (D126): a separate call, only when the scan read a product barcode. */
export const useBarcode = (code: string | null) =>
  useQuery({
    queryKey: k.barcode(code ?? ''),
    queryFn: () => captureApi.barcode(code ?? ''),
    enabled: !!code,
  });
export const useBoxChecks = (containerId: string) =>
  useInfiniteQuery({
    queryKey: k.boxChecks(containerId),
    queryFn: ({ pageParam }) => captureApi.boxChecks(containerId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });

export const useImportRuns = (locationId?: string) =>
  useQuery({ queryKey: k.imports.list(locationId), queryFn: () => captureApi.imports(locationId) });
export const useImportRun = (id: string, refetchInterval: number | false = false) =>
  useQuery({
    queryKey: k.imports.run(id),
    queryFn: () => captureApi.importRun(id),
    enabled: !!id,
    refetchInterval,
  });

export const useTemplates = (locationId: string) =>
  useQuery({
    queryKey: k.templates.usable(locationId),
    queryFn: () => captureApi.templates(locationId),
    enabled: !!locationId,
  });
export const useAccountTemplates = (accountId: string) =>
  useQuery({
    queryKey: k.templates.account(accountId),
    queryFn: () => captureApi.accountTemplates(accountId),
    enabled: !!accountId,
  });

export const useUndoable = (thingId: string) =>
  useQuery({
    queryKey: k.undoable(thingId),
    queryFn: () => captureApi.undoable(thingId),
    enabled: !!thingId,
  });

/** `GET /ai/status` for a location, or with none (the account-wide line). */
export const useAiStatus = (locationId: string | null) =>
  useQuery({ queryKey: k.ai.status(locationId), queryFn: () => captureApi.aiStatus(locationId) });
export const useAiProviders = () =>
  useQuery({ queryKey: k.ai.providers, queryFn: captureApi.aiProviders });
export const useAiModels = (providerId: string | null) =>
  useQuery({
    queryKey: k.ai.models(providerId ?? ''),
    queryFn: () => captureApi.aiModels(providerId ?? ''),
    enabled: !!providerId,
    // Live each time the picker opens; the server keeps a ten-minute copy.
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
export const useAiExplain = (scope: AiScope, locationId?: string) =>
  useQuery({
    queryKey: k.ai.explain(scope, locationId),
    queryFn: () => captureApi.aiExplain(scope, locationId),
  });
export const useAiCaps = (params: AiCapsParams) =>
  useQuery({ queryKey: k.ai.caps(params), queryFn: () => captureApi.aiCaps(params) });
export const useAiPrices = (history = false) =>
  useQuery({ queryKey: k.ai.prices(history), queryFn: () => captureApi.aiPrices(history) });
export const useAiUsage = (params: AiUsageParams) =>
  useQuery({ queryKey: k.ai.usage(params), queryFn: () => captureApi.aiUsage(params) });
export const useAiCalls = (params: AiCallParams) =>
  useInfiniteQuery({
    queryKey: k.ai.calls(params),
    queryFn: ({ pageParam }) =>
      captureApi.aiCalls({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });
export const useAiCall = (id: string) =>
  useQuery({ queryKey: k.ai.call(id), queryFn: () => captureApi.aiCall(id), enabled: !!id });
