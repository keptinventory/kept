import type { Role } from '@kept/shared';
import type pg from 'pg';
import { audited } from '../audit/audited.js';
import { lastChangedBy } from '../audit/undo.js';
import { checkRoomOpen, checkRoomPhoto } from '../condition/service.js';
import type { Pools } from '../db/pools.js';
import { type Tx, withSystem } from '../db/scope.js';
import { checkVersion, pageOf } from '../http/conventions.js';
import { AppError, conflict, forbidden, invalid, notFound } from '../http/errors.js';
import { requireCan, requireMembership } from '../locations/access.js';
import type { Gate } from '../serialize/gates.js';
import type { FileStorage } from '../storage/blob-store.js';
import { lockBlobKeys } from './blob-locks.js';
import {
  ATTACHMENT_SELECT,
  type AttachmentRow,
  type AttachmentSubject,
  type AttachmentView,
  attachmentViews,
  isMoneyRole,
  LOCATION_OWN_SQL,
  MONEY_ROLES,
  SUBJECT_COLUMNS,
  type SubjectColumn,
} from './views.js';

// Attachments (D115, D128, D155, D162, D177): a file or a link on one subject (a thing, a
// place, a purchase, a meter reading, or the location itself). Everything is read and written as
// the request's user, so the policies decide visibility; the role rules are can()'s:
// - adding: `attachments.add` (members and above);
// - changing or removing your own: `attachments.delete-own`; anyone's: `attachments.delete-any`
//   (owners and admins).
// A URL attachment is stored as given and never fetched by the server (D128).
//
// Receipts and invoices are money (files/views.ts MONEY_ROLES; security review #10): where the
// caller's gate hides money they are left out of every list, and adding one, or making one by a
// PATCH of the role, is 409 `module_off`, as any money write there is. The caller passes its
// gates as `gateOf` (serialize/gates.ts gateFor, bound to the request).

/** The caller's gate in a location (gateFor bound to the request's transaction and scope). */
export type GateOf = (locationId: string) => Promise<Gate>;

async function refuseHiddenMoneyRole(gateOf: GateOf, locationId: string, role: string) {
  if (!isMoneyRole(role)) return;
  if (!(await gateOf(locationId)).showMoney) {
    throw new AppError(
      'module_off',
      409,
      'Receipts and invoices show money, which is hidden for you in this location.',
    );
  }
}

export type CreateAttachment = {
  id: string;
  locationId: string;
  fileId?: string | undefined;
  url?: string | undefined;
  subject: AttachmentSubject;
  role: string;
  sort?: number | undefined;
  /** #183: what it is, as people name it; the web sends a document's own file name. */
  name?: string | null | undefined;
};

type SubjectColumns = { [C in SubjectColumn]: string | null };

export function subjectColumns(subject: AttachmentSubject): SubjectColumns {
  const bag = subject as Record<string, unknown>;
  return Object.fromEntries(
    SUBJECT_COLUMNS.map(([column, key]) => {
      const id = bag[key];
      return [column, typeof id === 'string' ? id.toLowerCase() : null];
    }),
  ) as SubjectColumns;
}

/** Each subject's table (the existence check); things and places must not be in the trash. */
const SUBJECT_TABLES: Readonly<Record<SubjectColumn, string>> = {
  thing_id: 'public.things WHERE id = $1 AND location_id = $2 AND deleted_at IS NULL',
  place_id: 'public.places WHERE id = $1 AND location_id = $2 AND deleted_at IS NULL',
  purchase_id: 'public.purchases WHERE id = $1 AND location_id = $2',
  meter_reading_id: 'public.meter_readings WHERE id = $1 AND location_id = $2',
  warranty_id: 'public.warranties WHERE id = $1 AND location_id = $2',
  claim_id: 'public.claims WHERE id = $1 AND location_id = $2',
  loan_id: 'public.loans WHERE id = $1 AND location_id = $2',
  incident_id: 'public.incidents WHERE id = $1 AND location_id = $2',
  valuation_id: 'public.valuations WHERE id = $1 AND location_id = $2',
  service_record_id: 'public.service_records WHERE id = $1 AND location_id = $2',
  expiring_document_id: 'public.expiring_documents WHERE id = $1 AND location_id = $2',
  fuel_entry_id: 'public.fuel_entries WHERE id = $1 AND location_id = $2',
  condition_room_id: 'public.condition_report_rooms WHERE id = $1 AND location_id = $2',
  // A floor plan's upload is attached only by POST …/floor-plans, under review (D266): never here.
  floor_plan_id: 'public.floor_plans WHERE id = $1 AND location_id = $2 AND false',
};

/** The subject's table and id, for the existence check; null for the location itself. */
function subjectTable(s: SubjectColumns): { sql: string; id: string } | null {
  for (const [column] of SUBJECT_COLUMNS) {
    const id = s[column];
    if (id) return { sql: `SELECT 1 FROM ${SUBJECT_TABLES[column]}`, id };
  }
  return null;
}

/** 404 unless the subject is in `locationId` and the caller can see it. */
async function requireSubject(client: pg.ClientBase, locationId: string, s: SubjectColumns) {
  const table = subjectTable(s);
  if (!table) return;
  const { rowCount } = await client.query(table.sql, [table.id, locationId]);
  if (!rowCount) throw notFound();
}

/** For the audit: the thing an attachment belongs to, so the thing's history shows it (D45). */
const thingSubjects = (r: { thing_id: string | null }) => (r.thing_id ? [r.thing_id] : []);

async function readAttachment(
  client: pg.ClientBase,
  id: string,
  lock = false,
): Promise<AttachmentRow> {
  // A template's picture (#432) is changed through its template, never here.
  const { rows } = await client.query<AttachmentRow>(
    `${ATTACHMENT_SELECT} WHERE a.id = $1 AND a.place_template_id IS NULL${lock ? ' FOR UPDATE OF a' : ''}`,
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound();
  return row;
}

/** Members change and remove their own; owners and admins anyone's. */
function requireOwnOrAny(role: Role, row: AttachmentRow, userId: string): void {
  if (row.created_by === userId) {
    requireCan(
      role,
      'attachments.delete-own',
      'Viewers can look at attachments but not change them.',
    );
  } else {
    requireCan(
      role,
      'attachments.delete-any',
      'Only owners and admins can change what someone else attached.',
    );
  }
}

/** An attachment's audit image: role, sort, file or URL, and its one subject column (the others
 * are null, and stay out of the diff). */
const auditImage = (
  r:
    | AttachmentRow
    | (SubjectColumns & { role: string; sort: number; file_id: string | null; url: string | null }),
) => ({
  role: r.role,
  sort: r.sort,
  ...('name' in r && r.name ? { name: r.name } : {}),
  fileId: r.file_id,
  url: r.url,
  thingId: r.thing_id,
  placeId: r.place_id,
  purchaseId: r.purchase_id,
  meterReadingId: r.meter_reading_id,
  ...Object.fromEntries(
    SUBJECT_COLUMNS.slice(4).flatMap(([column, key]) => (r[column] ? [[key, r[column]]] : [])),
  ),
});

export async function createAttachment(
  tx: Tx,
  client: pg.ClientBase,
  files: FileStorage | null,
  gateOf: GateOf,
  userId: string,
  body: CreateAttachment,
  requestId: string,
): Promise<AttachmentView> {
  const locationId = body.locationId.toLowerCase();
  const me = await requireMembership(client, locationId);
  requireCan(me.role, 'attachments.add', 'Viewers can look at attachments but not add them.');
  await refuseHiddenMoneyRole(gateOf, locationId, body.role);
  const subject = subjectColumns(body.subject);
  // A loan's files are its condition photos, going out and coming back.
  if (subject.loan_id && body.role !== 'condition_out' && body.role !== 'condition_in') {
    throw invalid('Check body.role: a loan takes condition_out or condition_in photos.');
  }
  await requireSubject(client, locationId, subject);
  // 1.x (D235): a condition report's room takes photos, a dozen at most, while it is open.
  if (subject.condition_room_id) await checkRoomPhoto(client, subject.condition_room_id, body.role);
  const fileId = body.fileId?.toLowerCase() ?? null;
  if (fileId) {
    // The file must be one the caller can see, in this location (D177): someone else's
    // unattached upload, or a file of another location, is the same 404 as none at all.
    const { rowCount } = await client.query(
      'SELECT 1 FROM public.files WHERE id = $1 AND location_id = $2',
      [fileId, locationId],
    );
    if (!rowCount) throw notFound();
  }
  const columns = SUBJECT_COLUMNS.map(([c]) => c);
  // A thing's or a place's new photo goes after its others (#503, #435): once they have been
  // put in an order (0, 1, 2…), a default 0 would land it second, next to the cover.
  let sort = body.sort ?? 0;
  const owner = photoOwnerOf(subject);
  if (body.sort === undefined && owner && body.role === 'photo') {
    // The owner's row is locked first, as a reorder locks it, so the two can't interleave.
    await lockOwner(client, owner);
    sort = await nextPhotoSort(client, owner);
  }
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO public.attachments (id, location_id, file_id, url, ${columns.join(', ')}, role,
                                     sort, name, created_by)
     VALUES ($1, $2, $3, $4, ${columns.map((_, i) => `$${i + 5}`).join(', ')},
             $${columns.length + 5}, $${columns.length + 6}, $${columns.length + 7},
             kept.current_user_id())
     RETURNING id`,
    [
      body.id,
      locationId,
      fileId,
      body.url ?? null,
      ...columns.map((c) => subject[c]),
      body.role,
      sort,
      body.name ?? null,
    ],
  );
  const id = (rows[0] as { id: string }).id;
  const row = await readAttachment(client, id);
  await audited(tx, {
    locationId,
    actor: { type: 'user', id: userId },
    action: 'attachment.create',
    entity: { type: 'attachment', id },
    after: auditImage(row),
    subjects: thingSubjects(row),
    rootThingId: row.thing_id,
    requestId,
  });
  const [view] = await attachmentViews(client, files, [row]);
  return view as AttachmentView;
}

export async function updateAttachment(
  tx: Tx,
  client: pg.ClientBase,
  files: FileStorage | null,
  gateOf: GateOf,
  userId: string,
  id: string,
  expected: number,
  patch: { role?: string | undefined; sort?: number | undefined; name?: string | null | undefined },
  requestId: string,
): Promise<AttachmentView> {
  const seen = await readAttachment(client, id);
  const me = await requireMembership(client, seen.location_id);
  requireOwnOrAny(me.role, seen, userId);
  // A thing's photo is changed with the thing locked first, as a reorder locks it (D393): the
  // two take their locks in one order, the thing then the photo, so they can't deadlock.
  if (seen.thing_id) await lockThingRow(client, seen.thing_id);
  // Then locked (a FOR UPDATE a viewer's policies would answer as a 404, hence the read above)
  // while it is checked and changed: two PATCHes from one version can't both pass the If-Match
  // check and the second overwrite the first (security review #13).
  const before = await readAttachment(client, id, true);
  // The thing locked is the one the photo was on at the read above. Moved to another (or onto a
  // thing) while this waited for that lock, it is refused: the lock would be on the wrong thing.
  if (before.thing_id !== seen.thing_id) {
    throw conflict('This photo moved to another thing; reload to see where it is.');
  }
  if (before.condition_room_id) await checkRoomOpen(client, before.condition_room_id);
  // A hidden receipt is not the caller's to see, let alone change; nor is a new one theirs to make.
  await refuseHiddenMoneyRole(gateOf, before.location_id, before.role);
  if (patch.role !== undefined) await refuseHiddenMoneyRole(gateOf, before.location_id, patch.role);
  const fields = Object.keys(patch).filter((k) => patch[k as keyof typeof patch] !== undefined);
  if (before.row_version !== expected) {
    const by = await lastChangedBy(client, before.location_id, { type: 'attachment', id });
    checkVersion(
      { rowVersion: before.row_version },
      expected,
      fields,
      by ? { displayName: by } : null,
    );
  }
  // A name is set or cleared (null) only when the PATCH names it (#183).
  await client.query(
    `UPDATE public.attachments SET role = coalesce($2, role), sort = coalesce($3, sort),
            name = CASE WHEN $4 THEN $5 ELSE name END
      WHERE id = $1`,
    [id, patch.role ?? null, patch.sort ?? null, patch.name !== undefined, patch.name ?? null],
  );
  const after = await readAttachment(client, id);
  await audited(tx, {
    locationId: after.location_id,
    actor: { type: 'user', id: userId },
    action: 'attachment.update',
    entity: { type: 'attachment', id },
    before: { role: before.role, sort: before.sort, name: before.name },
    after: { role: after.role, sort: after.sort, name: after.name },
    subjects: thingSubjects(after),
    rootThingId: after.thing_id,
    requestId,
  });
  const [view] = await attachmentViews(client, files, [after]);
  return view as AttachmentView;
}

export async function deleteAttachment(
  tx: Tx,
  client: pg.ClientBase,
  userId: string,
  id: string,
  requestId: string,
): Promise<void> {
  const row = await readAttachment(client, id);
  const me = await requireMembership(client, row.location_id);
  requireOwnOrAny(me.role, row, userId);
  if (row.condition_room_id) await checkRoomOpen(client, row.condition_room_id);
  // The thing first, as a reorder locks it (D393): removing its cover changes the thing's row.
  if (row.thing_id) await lockThingRow(client, row.thing_id);
  await client.query('DELETE FROM public.attachments WHERE id = $1', [id]);
  await audited(tx, {
    locationId: row.location_id,
    actor: { type: 'user', id: userId },
    action: 'attachment.delete',
    entity: { type: 'attachment', id },
    before: auditImage(row),
    after: null,
    subjects: thingSubjects(row),
    rootThingId: row.thing_id,
    requestId,
  });
}

// ---------------------------------------------------------------------------------------------
// A thing's or a place's photo order (#503, #435):
// PUT /api/v1/{things|places}/:id/photo-order {order, expected?}
// ---------------------------------------------------------------------------------------------

/** Whose photos are ordered: a thing (D393) or a place (#435). The cover is the first photo. */
export type PhotoOwner = { kind: 'thing' | 'place'; id: string };

/** Each owner's table, its attachments' column and its audit action. */
const PHOTO_OWNERS = {
  thing: { table: 'public.things', column: 'thing_id', action: 'thing.photo_order' },
  place: { table: 'public.places', column: 'place_id', action: 'place.photo_order' },
} as const;

/** The owner a photo attachment's subject names, if it is one whose photos have an order. */
function photoOwnerOf(s: SubjectColumns): PhotoOwner | null {
  if (s.thing_id) return { kind: 'thing', id: s.thing_id };
  if (s.place_id) return { kind: 'place', id: s.place_id };
  return null;
}

/**
 * Locks a thing's or a place's row (FOR NO KEY UPDATE) while its photos are reordered or one is
 * added: a reorder and an upload, or two reorders, take turns, so neither numbers the photos from
 * a list the other is changing. 404 for one in the Trash, as adding a photo to one is.
 */
export async function lockOwner(client: pg.ClientBase, owner: PhotoOwner): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM ${PHOTO_OWNERS[owner.kind].table}
      WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE`,
    [owner.id],
  );
  if (!rowCount) throw notFound();
}

/**
 * Locks a thing's row (FOR NO KEY UPDATE) before one of its photos is changed or removed, the
 * lock a reorder takes first. A thing in the Trash is locked too: its photos can still go. A
 * place's photo needs none: a place has no cover column for a change to write (places/cover-sql.ts).
 */
export async function lockThingRow(client: pg.ClientBase, thingId: string): Promise<void> {
  await client.query('SELECT 1 FROM public.things WHERE id = $1 FOR NO KEY UPDATE', [thingId]);
}

/**
 * Locks a place's row (FOR NO KEY UPDATE) before photos are numbered onto it outside the photo
 * routes (a capture's attachFiles), the lock a place's reorder takes first (D396). No trash check,
 * as lockThingRow.
 */
export async function lockPlaceRow(client: pg.ClientBase, placeId: string): Promise<void> {
  await client.query('SELECT 1 FROM public.places WHERE id = $1 FOR NO KEY UPDATE', [placeId]);
}

/** The sort the owner's next photo takes: after every photo it has (the owner locked first). */
async function nextPhotoSort(client: pg.ClientBase, owner: PhotoOwner): Promise<number> {
  const { rows } = await client.query<{ next: number }>(
    `SELECT coalesce(max(sort) + 1, 0)::int AS next FROM public.attachments
      WHERE ${PHOTO_OWNERS[owner.kind].column} = $1 AND role = 'photo'`,
    [owner.id],
  );
  return rows[0]?.next ?? 0;
}

/**
 * The photos `order` names go first, in that order, and the owner's other photos after them, as
 * they were; the first is the cover (a thing's cover cache, 0147, follows `sort`; a place's cover
 * is read the same way, places/cover-sql.ts). "Make cover" is this with one photo. The photos are
 * numbered 0, 1, 2… and only the rows whose `sort` changes are written. D393 (a thing) and D396
 * (a place): the order and the cover are the owner's, not each photo's, so they go with
 * `things.edit` (a member reorders photos someone else added; places are edited with it too),
 * while changing or removing one photo stays `attachments.delete-own`/`-any`. The owner's row is
 * locked before its photos are read, so a concurrent reorder or upload waits. A photo that isn't
 * the owner's (any more), or an `expected` order (the one the caller saw, the first photos up to
 * all of them) that no longer starts the order, is a 409: the page reloads. The photos after it
 * keep their order, so an owner with more photos than its page shows still reorders the ones it
 * shows. Audited once on the owner, `thing.photo_order` or `place.photo_order`, with the order
 * before and after; not undoable (putting them back is the undo), like `place.reorder`. Closed to
 * personal tokens and the MCP tools (tokens/access.ts lists it nowhere; the app does it).
 */
export async function reorderPhotos(
  tx: Tx,
  client: pg.ClientBase,
  userId: string,
  owner: PhotoOwner,
  body: { order: readonly string[]; expected?: readonly string[] | undefined },
  requestId: string,
): Promise<{ order: string[] }> {
  const o = PHOTO_OWNERS[owner.kind];
  const { rows: found } = await client.query<{ location_id: string }>(
    `SELECT location_id FROM ${o.table} WHERE id = $1 AND deleted_at IS NULL`,
    [owner.id],
  );
  const locationId = found[0]?.location_id;
  if (!locationId) throw notFound();
  const me = await requireMembership(client, locationId);
  requireCan(me.role, 'things.edit', 'Viewers can look at photos but not change their order.');
  await lockOwner(client, owner);
  const { rows } = await client.query<{ id: string; sort: number; in_review: boolean }>(
    `SELECT id, sort, in_review FROM public.attachments
      WHERE ${o.column} = $1 AND role = 'photo'
      ORDER BY sort, created_at, id`,
    [owner.id],
  );
  const before = rows.map((r) => r.id);
  const wanted = body.order.map((id) => id.toLowerCase());
  const seen = body.expected?.map((id) => id.toLowerCase());
  // `expected` covers the start of the order: a page shows its first 50 photos, and a photo added
  // since goes after them. Those must still be where the caller saw them.
  const stale =
    wanted.some((id) => !before.includes(id)) ||
    (seen !== undefined && (seen.length > before.length || seen.some((id, n) => id !== before[n])));
  if (stale) {
    throw conflict(`A photo here changed since; reload the ${owner.kind} and try again.`);
  }
  const after = [...wanted, ...before.filter((id) => !wanted.includes(id))];
  // A room photo still under review is never a cover (0147): it can't become the first photo.
  // One already first (a fresh room capture's, numbered 0, 1, 2…) doesn't stop the others moving.
  // Closing its Room card with "Keep as cover" takes it out of review first (room/review.ts).
  if (after[0] !== before[0] && rows.find((r) => r.id === after[0])?.in_review) {
    throw conflict(
      'A room photo still under review can’t be the cover; close its Room card first.',
    );
  }
  const sortOf = new Map(rows.map((r) => [r.id, r.sort]));
  const changed = after.flatMap((id, n) => (sortOf.get(id) === n ? [] : [{ id, n }]));
  if (changed.length > 0) {
    await client.query(
      `UPDATE public.attachments a SET sort = x.n
         FROM unnest($1::uuid[], $2::int[]) AS x(id, n)
        WHERE a.id = x.id`,
      [changed.map((x) => x.id), changed.map((x) => x.n)],
    );
  }
  if (after.some((id, n) => id !== before[n])) {
    await audited(tx, {
      locationId,
      actor: { type: 'user', id: userId },
      action: o.action,
      entity: { type: owner.kind, id: owner.id },
      before: { order: before },
      after: { order: after },
      ...(owner.kind === 'thing' ? { subjects: [owner.id], rootThingId: owner.id } : {}),
      requestId,
    });
  }
  return { order: after };
}

// ---------------------------------------------------------------------------------------------
// Lists: GET /api/v1/{things|places|purchases|locations}/:id/attachments?role&cursor&limit
// ---------------------------------------------------------------------------------------------

export type AttachmentOwner = 'thing' | 'place' | 'purchase' | 'location';

/** `exists` answers the owner's location, as the caller sees it (none: a 404). */
const OWNER_SQL: Record<AttachmentOwner, { exists: string; where: string }> = {
  thing: {
    exists: 'SELECT location_id FROM public.things WHERE id = $1',
    where: 'a.thing_id = $1',
  },
  place: {
    exists: 'SELECT location_id FROM public.places WHERE id = $1',
    where: 'a.place_id = $1',
  },
  purchase: {
    exists: 'SELECT location_id FROM public.purchases WHERE id = $1',
    where: 'a.purchase_id = $1',
  },
  // The location's own attachments: those with no subject (D155).
  location: {
    exists: 'SELECT id AS location_id FROM public.locations WHERE id = $1',
    where: `a.location_id = $1 AND ${LOCATION_OWN_SQL}`,
  },
};

type ListKey = [number, string];

export async function listAttachments(
  client: pg.ClientBase,
  files: FileStorage | null,
  gateOf: GateOf,
  owner: AttachmentOwner,
  id: string,
  opts: { role?: string | undefined; limit: number; after: ListKey | null },
): Promise<{ items: AttachmentView[]; next_cursor: string | null }> {
  const q = OWNER_SQL[owner];
  const { rows: found } = await client.query<{ location_id: string }>(q.exists, [id]);
  const locationId = found[0]?.location_id;
  if (!locationId) throw notFound();
  // Every attachment of one owner is in the owner's location, so one gate filters the page.
  const hidden = (await gateOf(locationId)).showMoney ? [] : [...MONEY_ROLES];
  const after = opts.after;
  const { rows } = await client.query<AttachmentRow>(
    `${ATTACHMENT_SELECT}
      WHERE ${q.where}
        AND ($2::text IS NULL OR a.role = $2)
        AND ($3::int IS NULL OR (a.sort, a.id) > ($3::int, $4::uuid))
        AND a.role <> ALL ($6::text[])
      ORDER BY a.sort, a.id
      LIMIT $5`,
    [id, opts.role ?? null, after?.[0] ?? null, after?.[1] ?? null, opts.limit + 1, hidden],
  );
  const page = pageOf(rows, opts.limit, (r): ListKey => [r.sort, r.id]);
  return { items: await attachmentViews(client, files, page.items), next_cursor: page.next_cursor };
}

// ---------------------------------------------------------------------------------------------
// DELETE /api/v1/files/:id {reason}: "delete original" (D162)
// ---------------------------------------------------------------------------------------------

/** Removes a mistaken upload for good: the file row, with its attachments and derivatives by
 * cascade, audited with the admin's reason. Owners and admins only. Returns the storage keys the
 * rows named, for deleteUnreferencedBlobs() once the transaction has committed. */
export async function deleteOriginal(
  tx: Tx,
  client: pg.ClientBase,
  userId: string,
  fileId: string,
  reason: string,
  requestId: string,
): Promise<{ storageKeys: string[] }> {
  const { rows } = await client.query<{
    location_id: string;
    class: string;
    mime: string;
    bytes: string;
  }>('SELECT location_id, class, mime, bytes FROM public.files WHERE id = $1', [fileId]);
  const file = rows[0];
  if (!file) throw notFound();
  const me = await requireMembership(client, file.location_id);
  if (me.role !== 'owner' && me.role !== 'admin') {
    throw forbidden('Only owners and admins can delete an original.');
  }
  const { rows: on } = await client.query<{ thing_id: string }>(
    'SELECT DISTINCT thing_id FROM public.attachments WHERE file_id = $1 AND thing_id IS NOT NULL',
    [fileId],
  );
  const { rows: keys } = await client.query<{ key: string }>(
    `SELECT storage_key AS key FROM public.files WHERE id = $1
     UNION SELECT storage_key FROM public.file_derivatives WHERE file_id = $1`,
    [fileId],
  );
  const { rowCount } = await client.query('DELETE FROM public.files WHERE id = $1', [fileId]);
  if (!rowCount) throw notFound();
  await audited(tx, {
    locationId: file.location_id,
    actor: { type: 'user', id: userId },
    action: 'file.delete_original',
    entity: { type: 'file', id: fileId },
    before: { class: file.class, mime: file.mime, bytes: Number(file.bytes), reason: null },
    after: { reason },
    subjects: on.map((r) => r.thing_id),
    requestId,
  });
  return { storageKeys: keys.map((k) => k.key) };
}

/**
 * After "delete original" commits: deletes the blobs of `keys` that no file or derivative row
 * names any more (kept.unreferenced_storage_keys(), migration 0028, on kept_system). A copy made
 * by a cross-account move shares its source's blobs (D161), so those stay while the copy does.
 * Asked after the commit, never inside the transaction: a rollback must not lose a blob a row
 * still names. The check and the deletes happen under the keys' advisory locks (blob-locks.ts),
 * so an upload or a copy about to name one of them waits, then finds it gone and stores it again
 * (security review #16, #18). Also the clean-up of a failed upload. A blob that won't delete is
 * logged by key (its row is gone, so nothing else will find it again); the delete stands.
 */
export async function deleteUnreferencedBlobs(
  pools: Pick<Pools, 'system'>,
  files: FileStorage,
  keys: readonly string[],
  log: { error: (obj: object, msg: string) => void },
): Promise<number> {
  if (keys.length === 0) return 0;
  return withSystem(pools.system, async (_tx, c) => {
    await lockBlobKeys(c, keys);
    const { rows } = await c.query<{ key: string }>(
      'SELECT k AS key FROM kept.unreferenced_storage_keys($1::text[]) AS k',
      [keys],
    );
    let deleted = 0;
    for (const { key } of rows) {
      try {
        await files.blobs.delete(key);
        deleted += 1;
      } catch (err) {
        log.error({ err, key }, 'a blob no row names could not be deleted');
      }
    }
    return deleted;
  });
}
