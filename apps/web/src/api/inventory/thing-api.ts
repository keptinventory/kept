/**
 * The thing screen's own fetchers and hooks (task 26): everything the detail, create and edit
 * screens call that ./queries.ts doesn't already have. Kept in its own module so the parallel web
 * tasks never edit the same file; the paths still come from ./paths.ts only.
 */
import {
  type QueryClient,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { api, ifMatch, written } from '../client';
import { inventoryPaths as p, qs } from './paths';
import { inventoryKeys as keys, nextCursor, ownQueries } from './queries';
import type {
  AttachmentView,
  ConvertToPlaceBody,
  ConvertToPlaceResult,
  CreateLinkBody,
  CreatePurchaseBody,
  CreateThingBody,
  DuplicateBody,
  FileClass,
  FileView,
  MoveBody,
  MovePreview,
  MovePreviewBody,
  MoveResult,
  Page,
  PurchaseView,
  Reading,
  RetypeBody,
  RevealResult,
  ThingLink,
  ThingView,
  TrashBody,
  TypeDetail,
  UpdateAttachmentBody,
  UpdatePurchaseBody,
  UpdateReadingBody,
} from './types';

export const thingApi = {
  create: (body: CreateThingBody) => api.post<ThingView>(p.things, body),
  /** Undoable (D150): `thing.retype`'s event id, for the Undo toast. */
  retype: (id: string, body: RetypeBody, rowVersion: number) =>
    written.post<ThingView>(p.thingRetype(id), body, ifMatch(rowVersion)),
  duplicate: (id: string, body: DuplicateBody = {}) =>
    api.post<ThingView>(p.thingDuplicate(id), body),
  /** Undoable (D150, #631): `thing.link` / `thing.unlink`'s event id. */
  addLink: (id: string, body: CreateLinkBody) => written.post<ThingLink>(p.thingLinks(id), body),
  removeLink: (linkId: string) => written.del(p.thingLink(linkId)),
  /** Owners and admins, If-Match; a 409 `reason: 'discards'` lists what it would lose. */
  convertToPlace: (id: string, rowVersion: number, body: ConvertToPlaceBody = {}) =>
    api.post<ConvertToPlaceResult>(p.thingConvertToPlace(id), body, ifMatch(rowVersion)),
  /** Undoable (D150): `thing.trash`'s event id; its undo also puts moved contents back. */
  trash: (id: string, body: TrashBody = {}) =>
    written.post<{ trashed: string[]; moved: string[]; trashBatchId: string }>(
      p.thingTrash(id),
      body,
    ),
  restore: (id: string) => api.post<{ restored: string[] }>(p.thingRestore(id)),
  movePreview: (body: MovePreviewBody) => api.post<MovePreview>(p.movePreview, body),
  /**
   * A single thing's move may carry its version (If-Match); a bulk move never does. Undoable
   * (D150): the answer carries one audit event id per moved thing.
   */
  move: (body: MoveBody, rowVersion?: number) =>
    written.post<MoveResult>(
      p.move,
      body,
      body.thingIds.length === 1 ? ifMatch(rowVersion) : undefined,
    ),

  // secrets (task 19)
  setSecret: (id: string, fieldKey: string, value: string) =>
    api.put<void>(p.thingSecret(id, fieldKey), { value }),
  reveal: (id: string, fieldKey: string) =>
    api.post<RevealResult>(p.thingSecretReveal(id, fieldKey)),
  copied: (id: string, fieldKey: string) => api.post<void>(p.thingSecretCopied(id, fieldKey)),

  // readings (task 16)
  acceptReading: (id: string) => api.post<Reading>(p.readingAccept(id)),
  updateReading: (id: string, body: UpdateReadingBody, rowVersion?: number) =>
    api.patch<Reading>(p.reading(id), body, ifMatch(rowVersion)),
  deleteReading: (id: string) => api.del(p.reading(id)),

  // attachments (task 17)
  attachments: (id: string, params: { role?: string; cursor?: string } = {}) =>
    api.get<Page<AttachmentView>>(p.thingAttachments(id) + qs(params)),
  deleteAttachment: (id: string) => api.del(p.attachment(id)),
  /**
   * #503: the photos named go first, in that order, the others after them as they were; the
   * first is the cover ("Make cover" names one). With `expected`, the order the caller saw (the
   * thing's first 50 photos, as its page has them), a 409 when the order no longer starts with
   * it. Answers the whole order.
   */
  photoOrder: (id: string, order: readonly string[], expected?: readonly string[]) =>
    api.put<{ order: string[] }>(p.thingPhotoOrder(id), expected ? { order, expected } : { order }),
  // a thing's purchase (#348): the purchase routes, as the thing page uses them
  purchase: (id: string) => api.get<PurchaseView>(p.purchase(id)),
  createPurchase: (body: CreatePurchaseBody) => api.post<PurchaseView>(p.purchases, body),
  updatePurchase: (id: string, body: UpdatePurchaseBody, rowVersion: number) =>
    api.patch<PurchaseView>(p.purchase(id), body, ifMatch(rowVersion)),
  /** The purchase and its lines; its receipts go with it. */
  deletePurchase: (id: string) => api.del(p.purchase(id)),
  /** Takes one thing off a line (the line stays on the receipt). */
  unlinkLine: (lineId: string, thingId: string) =>
    api.del(p.purchaseLineLink(lineId) + qs({ thingId })),

  /** Rename (#183), re-role or re-sort one; If-Match. */
  updateAttachment: (id: string, body: UpdateAttachmentBody, rowVersion: number) =>
    api.patch<AttachmentView>(p.attachment(id), body, ifMatch(rowVersion)),
};

/** The upload URL: `PUT /files/:id?locationId=&class=` (task 17). */
export const fileUploadPath = (fileId: string, locationId: string, cls: FileClass) =>
  p.file(fileId) + qs({ locationId, class: cls });

export type UploadedFile = FileView;

// ----- hooks -----------------------------------------------------------------------------------

/** A thing's attachments, one role at a time or all (Paperwork, list standard). */
export const useThingAttachments = (id: string, role?: string) =>
  useInfiniteQuery({
    queryKey: [...keys.things.attachments(id), { role: role ?? null }],
    queryFn: ({ pageParam }) =>
      thingApi.attachments(id, {
        ...(role ? { role } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });

export const useReadings = (meterId: string) =>
  useInfiniteQuery({
    queryKey: keys.meters.readings(meterId),
    queryFn: ({ pageParam }) =>
      api.get<Page<Reading>>(p.meterReadings(meterId) + qs({ cursor: pageParam })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
  });

/** The detail of one type (its resolved fields), for re-type previews and the create sheet. */
export const useTypeDetail = (id: string | null) =>
  useQuery({
    queryKey: keys.types.detail(id ?? ''),
    queryFn: () => api.get<TypeDetail>(p.type(id ?? '')),
    enabled: !!id,
  });

/**
 * Everything a thing write can change: the thing, the lists, search and history. `gone` is a
 * thing the write ended (trashed, turned into a place): its own queries go stale without a refetch
 * (`ownQueries`), so the page can move on at once.
 */
function invalidateThing(qc: QueryClient, id?: string, gone?: string): Promise<unknown> {
  const own = gone ? ownQueries(gone) : () => false;
  const rest = (queryKey: readonly unknown[]) =>
    qc.invalidateQueries({ queryKey, predicate: (q) => !own(q) });
  return Promise.all([
    rest(keys.things.all),
    rest(keys.places.all),
    ...(gone ? [qc.invalidateQueries({ predicate: own, refetchType: 'none' })] : []),
    qc.invalidateQueries({ queryKey: ['search'] }),
    qc.invalidateQueries({ queryKey: keys.home }),
    qc.invalidateQueries({ queryKey: ['meters'] }),
    qc.invalidateQueries({ queryKey: ['activity'] }),
    // How many things each type and tag has, read again where it shows next (#865).
    qc.invalidateQueries({ queryKey: keys.types.all, refetchType: 'none' }),
    qc.invalidateQueries({ queryKey: keys.registry.all('tags'), refetchType: 'none' }),
    ...(id ? [qc.invalidateQueries({ queryKey: keys.things.history(id) })] : []),
  ]);
}

/** Invalidate everything a thing write can change: the thing, the lists, search and history. */
export function useInvalidateThing() {
  const qc = useQueryClient();
  return useCallback(
    async (id?: string) => {
      await invalidateThing(qc, id);
    },
    [qc],
  );
}

/**
 * After a write that ended the thing `id` (trashed, turned into a place): the lists refresh, and
 * the thing itself isn't asked for again, which could only answer 404 and put "Couldn't load
 * this" on its page before the next one opens (#336). Not awaited: navigate at once.
 */
export function useThingGone() {
  const qc = useQueryClient();
  return useCallback((id: string) => void invalidateThing(qc, undefined, id), [qc]);
}
