/**
 * Mock handlers for uploads, signed URLs and attachments (task 17). An upload is accepted as
 * whatever body arrives; the checksum header is echoed. Task 26 extends these as it needs.
 */
import type { MockState } from '../../mock/fixtures';
import { err, forbidden, type MockRoute, notFound, reply, route } from '../../mock/kit';
import { inventoryPaths as p } from '../paths';
import type {
  AttachmentView,
  CreateAttachmentBody,
  FileClass,
  FileView,
  UpdateAttachmentBody,
} from '../types';
import { accessOf, newId, paginate, placePhotosOf, recordEvent, versionError } from './db';

/** A 1×1 amber PNG, for thumbs and display URLs in tests and the demo. */
export const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

/** Which location each uploaded file belongs to, for the per-location dedupe (D177). */
const fileLocations = new WeakMap<object, Map<string, string>>();

export function filesRoutes(state: MockState): MockRoute[] {
  const inv = () => state.inventory;
  const access = () => accessOf(state);
  const locOf = () => {
    let m = fileLocations.get(state);
    if (!m) {
      m = new Map();
      fileLocations.set(state, m);
    }
    return m;
  };

  return [
    route('PUT', p.file(':id'), ({ params, query, headers }) => {
      const locationId = query.get('locationId') ?? '';
      if (!access().visible(locationId)) return notFound();
      if (!access().canWrite(locationId)) return forbidden();
      const sha256 = headers['x-kept-sha256'] ?? '';
      if (!/^[0-9a-f]{64}$/.test(sha256))
        return err(400, 'validation', 'X-Kept-Sha256 is required.');
      // Task 26: a duplicate only within the same location (D177), and a replay of the same id.
      const replay = inv().files[params.id ?? ''];
      if (replay)
        return replay.sha256 === sha256
          ? replay
          : err(409, 'idempotency_mismatch', 'That file id was used for other bytes.');
      const existing = Object.values(inv().files).find(
        (f) => f.sha256 === sha256 && locOf().get(f.id) === locationId,
      );
      if (existing) return { ...existing, deduplicatedFrom: existing.id };
      const mime = headers['content-type'] ?? 'application/octet-stream';
      const heic = /hei[cf]/.test(mime);
      const image = mime.startsWith('image/');
      const file: FileView = {
        id: params.id ?? newId(),
        sha256,
        bytes: Number(headers['content-length'] ?? 0),
        mime,
        class: (query.get('class') as FileClass | null) ?? 'photo',
        hasGps: false,
        width: image ? 1 : null,
        height: image ? 1 : null,
        derivativeState: heic ? 'unavailable' : image ? 'ready' : 'not_applicable',
        thumbUrl: image && !heic ? PIXEL : null,
        displayUrl: image && !heic ? PIXEL : null,
      };
      inv().files[file.id] = file;
      locOf().set(file.id, locationId);
      return reply(201, file);
    }),

    route('POST', p.fileUrl(':id'), ({ params, body }) => {
      const file = inv().files[params.id ?? ''];
      if (!file) return notFound();
      const variant = (body as { variant: string }).variant;
      const loc = inv().attachments.find((a) => a.file?.id === file.id)?.locationId;
      if (variant === 'original' && loc && !access().canWrite(loc)) return forbidden();
      return { url: PIXEL, expiresAt: new Date(Date.now() + 300_000).toISOString() };
    }),

    route('POST', p.attachments, ({ body }) => {
      const b = body as CreateAttachmentBody;
      if (!access().visible(b.locationId)) return notFound();
      if (!access().canWrite(b.locationId)) return forbidden();
      const view: AttachmentView & { locationId: string } = {
        id: b.id ?? newId(),
        role: b.role,
        name: b.name?.trim() || null,
        // A place's new photo goes after its others (#435), as on the server.
        sort:
          b.sort ??
          ('placeId' in b.subject && b.role === 'photo'
            ? Math.max(-1, ...placePhotosOf(inv(), b.subject.placeId).map((a) => a.sort)) + 1
            : 0),
        file: b.fileId ? (inv().files[b.fileId] ?? null) : null,
        url: b.url ?? null,
        subject: b.subject,
        createdBy: { displayName: state.me.user.displayName },
        rowVersion: 1,
        locationId: b.locationId,
      };
      inv().attachments.push(view);
      // A warranty's or claim's document, a loan's condition photo (step 4, T20).
      inv().step4?.attach(view);
      if ('thingId' in b.subject) {
        const thingId = b.subject.thingId;
        const t = inv().things.find((x) => x.id === thingId);
        if (t) {
          t.attachmentsCount += 1;
          if (b.role === 'photo') {
            const { locationId: _l, ...plain } = view;
            t.photos.push(plain);
            t.thumbUrl ??= view.file?.thumbUrl ?? null;
          }
        }
      }
      // A purchase's receipt (#348): every thing bought on it shows it.
      if ('purchaseId' in b.subject) {
        const purchaseId = b.subject.purchaseId;
        const { locationId: _p, ...plain } = view;
        for (const th of inv().things)
          if (th.purchase?.purchaseId === purchaseId) th.purchase.receipts.push(plain);
      }
      const { locationId: _l, ...out } = view;
      return reply(201, out);
    }),

    // Rename (#183), re-role or re-sort; If-Match like the server.
    route('PATCH', p.attachment(':id'), ({ params, body, headers }) => {
      const a = inv().attachments.find((x) => x.id === params.id);
      if (!a || !access().visible(a.locationId)) return notFound();
      if (!access().canWrite(a.locationId)) return forbidden();
      const stale = versionError(headers, a, Object.keys(body as object));
      if (stale) return reply(stale.status, stale.body);
      const b = body as UpdateAttachmentBody;
      if (b.name !== undefined) {
        const name = b.name?.trim() ?? '';
        if (name.length > 200) return err(400, 'validation', 'At most 200 characters.');
        a.name = name === '' ? null : name;
      }
      if (b.role !== undefined) a.role = b.role;
      if (b.sort !== undefined) a.sort = b.sort;
      a.rowVersion += 1;
      const { locationId: _l, ...out } = a;
      return out;
    }),

    route('DELETE', p.attachment(':id'), ({ params }) => {
      const a = inv().attachments.find((x) => x.id === params.id);
      if (!a || !access().visible(a.locationId)) return notFound();
      if (!access().canWrite(a.locationId)) return forbidden();
      inv().attachments = inv().attachments.filter((x) => x.id !== params.id);
      inv().step4?.detach(a);
      // Task 26: the thing's photo strip and count follow.
      if ('thingId' in a.subject) {
        const thingId = a.subject.thingId;
        const t = inv().things.find((x) => x.id === thingId);
        if (t) {
          t.attachmentsCount = Math.max(0, t.attachmentsCount - 1);
          t.photos = t.photos.filter((ph) => ph.id !== a.id);
          t.thumbUrl = t.photos[0]?.file?.thumbUrl ?? null;
        }
      }
      return reply(204);
    }),

    // #503: the named photos first, the others after them as they were; the first is the cover.
    route('PUT', p.thingPhotoOrder(':id'), ({ params, body }) => {
      const t = inv().things.find((x) => x.id === params.id);
      if (!t || !access().visible(t.locationId)) return notFound();
      if (!access().canWrite(t.locationId)) return forbidden();
      const { order, expected } = body as { order?: unknown; expected?: unknown };
      if (
        !Array.isArray(order) ||
        order.length === 0 ||
        new Set(order).size !== order.length ||
        order.some((id) => typeof id !== 'string')
      )
        return err(400, 'validation', 'Check body.order: each photo once.');
      const before = t.photos.map((ph) => ph.id);
      // `expected` covers the start of the order, as on the server (a photo added since goes
      // after it).
      const stale =
        Array.isArray(expected) &&
        (expected.length > before.length || expected.some((id, n) => id !== before[n]));
      if (stale || order.some((id) => !before.includes(id)))
        return err(409, 'conflict', 'A photo here changed since; reload the thing and try again.');
      const after = [...order, ...before.filter((id) => !order.includes(id))] as string[];
      const byId = new Map(t.photos.map((ph) => [ph.id, ph]));
      t.photos = after.flatMap((id, n) => {
        const ph = byId.get(id);
        if (!ph) return [];
        ph.sort = n;
        const a = inv().attachments.find((x) => x.id === id);
        if (a) a.sort = n;
        return [ph];
      });
      t.thumbUrl = t.photos[0]?.file?.thumbUrl ?? null;
      if (after.some((id, n) => id !== before[n]))
        recordEvent(
          inv(),
          { id: state.me.user.id, displayName: state.me.user.displayName },
          {
            action: 'thing.photo_order',
            entity: { type: 'thing', id: t.id },
            locationId: t.locationId,
            name: t.name ?? '',
          },
        );
      return { order: after };
    }),

    // #435: a place's photos, the same way; the first with a thumbnail is its cover.
    route('PUT', p.placePhotoOrder(':id'), ({ params, body }) => {
      const pl = inv().places.find((x) => x.id === params.id && !x.deletedAt);
      if (!pl || !access().visible(pl.locationId)) return notFound();
      if (!access().canWrite(pl.locationId)) return forbidden();
      const { order, expected } = body as { order?: unknown; expected?: unknown };
      if (
        !Array.isArray(order) ||
        order.length === 0 ||
        new Set(order).size !== order.length ||
        order.some((id) => typeof id !== 'string')
      )
        return err(400, 'validation', 'Check body.order: each photo once.');
      const photos = placePhotosOf(inv(), pl.id);
      const before = photos.map((ph) => ph.id);
      const stale =
        Array.isArray(expected) &&
        (expected.length > before.length || expected.some((id, n) => id !== before[n]));
      if (stale || order.some((id) => !before.includes(id)))
        return err(409, 'conflict', 'A photo here changed since; reload the place and try again.');
      const after = [...order, ...before.filter((id) => !order.includes(id))] as string[];
      for (const [n, id] of after.entries()) {
        const a = photos.find((x) => x.id === id);
        if (a) a.sort = n;
      }
      if (after.some((id, n) => id !== before[n]))
        recordEvent(
          inv(),
          { id: state.me.user.id, displayName: state.me.user.displayName },
          {
            action: 'place.photo_order',
            entity: { type: 'place', id: pl.id },
            locationId: pl.locationId,
            name: pl.name,
          },
        );
      return { order: after };
    }),

    route('GET', p.thingAttachments(':id'), ({ params, query }) => {
      const role = query.get('role');
      const items = inv()
        .attachments.filter((a) => 'thingId' in a.subject && a.subject.thingId === params.id)
        .filter((a) => !role || a.role === role)
        .map(({ locationId: _l, ...a }) => a);
      return paginate(items, query);
    }),
  ];
}
