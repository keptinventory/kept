/**
 * Mock handlers for the sync protocol (T12, T14): the snapshot as one complete page built from
 * the inventory (no money, secrets, documents or contact details, D36, D159), and the ops
 * endpoint with the payload-version window (D148, Q3) and idempotent replays. The ops apply the
 * common cases (create a thing, move, mark seen, not here); a move into a trashed place is
 * `dropped` / `target_trashed` with a notice, and opens a `sync_drop` inbox item (D35).
 */
import {
  MIN_PAYLOAD_VERSION,
  PAYLOAD_VERSION,
  parseOpPayload,
  payloadVersionStatus,
  type ScanSessionLine,
  type SnapshotPage,
  type SyncOpResult,
  type SyncOpsRequest,
  upgradePayload,
} from '@kept/shared';
import { countTarget, recordCount, whereNow } from '../../counts/mock';
import { accessOf, liveThing, newId, now, type StoredThing } from '../../inventory/mock/db';
import { contentsTemplate } from '../../inventory/mock/places';
import type { MockState } from '../../mock/fixtures';
import { err, type MockRoute, route, sessionGate } from '../../mock/kit';
import { capturePaths as p } from '../paths';
import type { ScanSessionView } from '../types';
import { allocateCode } from './capture';
import { makeRoom } from './room';

/** "Suggest where I am" radius when a location sets none (D153). */
const SUGGEST_RADIUS_M = 150;

export function syncRoutes(state: MockState): MockRoute[] {
  const inv = () => state.inventory;
  const cap = () => state.capture;
  const access = () => accessOf(state);

  const snapshot = (): SnapshotPage => {
    const visible = access().visibleIds();
    cap().snapshotPass += 1;
    return {
      asOf: now(),
      payloadVersion: PAYLOAD_VERSION,
      minPayloadVersion: MIN_PAYLOAD_VERSION,
      locations: state.locations.map((l) => ({
        id: l.id,
        name: l.name,
        kind: l.kind,
        timezone: l.timezone,
        languages: l.languages ?? ['en'],
        role: l.role,
        effectiveModules: l.modules,
        unplacedPlaceId:
          inv().places.find((pl) => pl.locationId === l.id && pl.isUnplaced)?.id ?? '',
        suggestRadiusM: SUGGEST_RADIUS_M,
      })),
      types: {
        hash: `types-${inv().types.length}`,
        items: inv().types.map((t) => ({
          id: t.id,
          builtinKey: t.builtinKey,
          name: t.name ?? t.builtinKey ?? '',
          icon: t.icon,
          isContainer: t.resolvedCapabilities.includes('container'),
        })),
      },
      changes: {
        places: inv()
          .places.filter((pl) => visible.has(pl.locationId))
          .map((pl) => ({
            id: pl.id,
            locationId: pl.locationId,
            parentId: pl.parentId,
            name: pl.name,
            kindKey: pl.kindKey,
            icon: pl.icon,
            isUnplaced: pl.isUnplaced,
            sort: pl.sort,
            deleted: pl.deletedAt !== null,
          })),
        things: inv()
          .things.filter((t) => visible.has(t.locationId))
          .map((t) => ({
            id: t.id,
            locationId: t.locationId,
            shortCode: t.shortCode,
            name: t.name,
            typeId: t.type?.id ?? null,
            placeId: t.placeId,
            containerId: t.containerId,
            quantity: String(t.quantity),
            aliases: t.aliases,
            lifecycle: t.lifecycle,
            reviewState: t.reviewState,
            locationUncertain: t.locationUncertain,
            lastSeenAt: t.lastSeenAt,
            coverFileId: t.photos[0]?.file?.id ?? null,
            isContainer: t.isContainer,
            ...(t.barcode ? { barcode: t.barcode } : {}),
            meters: t.meters.map((m) => ({
              id: m.id,
              kind: m.kind,
              unit: m.unit,
              label: m.label,
            })),
            deleted: t.deletedAt !== null,
          })),
        codes: cap()
          .codes.filter((c) => visible.has(c.locationId))
          .map((c) => ({
            code: c.code,
            locationId: c.locationId,
            thingId: c.target?.kind === 'thing' ? c.target.id : null,
            placeId: c.target?.kind === 'place' ? c.target.id : null,
            state: c.state,
            isPrimary: c.state === 'assigned',
          })),
        legacyCodes: cap()
          .legacyCodes.filter((c) => visible.has(c.locationId))
          .map((c) => ({
            locationId: c.locationId,
            source: c.source,
            sourceCollection: '',
            code: c.code,
            thingId: c.target.kind === 'thing' ? c.target.id : null,
            placeId: c.target.kind === 'place' ? c.target.id : null,
          })),
      },
      removed: [],
      revokedLocationIds: [],
      nextCursor: `pass-${cap().snapshotPass}`,
      complete: true,
    };
  };

  const apply = (item: SyncOpsRequest['ops'][number]): SyncOpResult => {
    const base = { clientId: item.clientId, idempotencyKey: item.idempotencyKey };
    const drop = (reason: string): SyncOpResult => ({ ...base, outcome: 'dropped', reason });
    if (!access().canWrite(item.locationId)) return drop('not_permitted');
    const parsed = parseOpPayload(
      item.op,
      upgradePayload(item.op, item.payloadVersion, item.payload),
    );
    if (!parsed.success) return drop('invalid');
    const payload = parsed.data as Record<string, unknown>;
    switch (item.op) {
      case 'create_thing': {
        const b = payload as {
          id: string;
          name?: string;
          mode: string;
          attachToThingId?: string;
          pageOf?: string;
          claimCode?: string;
          target: { placeId?: string; containerId?: string; unplaced?: true };
        };
        // "+ photo" adds files to a thing (or pages to a receipt) that exists already; a receipt
        // or a reading opens a draft purchase or reading, not a thing (as POST /captures does).
        if (b.mode === 'room') {
          const r = payload as { batchId: string; files: unknown[] };
          const unplacedRoom =
            !b.target.containerId &&
            (!b.target.placeId ||
              inv().places.some((x) => x.id === b.target.placeId && x.isUnplaced));
          if (unplacedRoom) return drop('invalid');
          makeRoom(state, {
            id: b.id,
            locationId: item.locationId,
            batchId: r.batchId,
            placeId: b.target.placeId ?? null,
            containerId: b.target.containerId ?? null,
            photos: Math.max(1, r.files.length),
          });
          return { ...base, outcome: 'applied' };
        }
        if (b.attachToThingId) {
          const target = liveThing(inv(), b.attachToThingId);
          if (!target) return drop('target_missing');
          return { ...base, outcome: 'applied', entity: { type: 'thing', id: target.id } };
        }
        if (b.pageOf || (b.mode !== 'thing' && b.mode !== 'label'))
          return { ...base, outcome: 'applied' };
        const unplaced = inv().places.find((x) => x.locationId === item.locationId && x.isUnplaced);
        // A scanned blank becomes the thing's code; one that can't be claimed says nothing here.
        const blank = cap().codes.find(
          (c) => c.code === b.claimCode && c.locationId === item.locationId && c.state === 'blank',
        );
        const t = {
          ...contentsTemplate(),
          id: b.id,
          locationId: item.locationId,
          shortCode:
            blank?.code ??
            allocateCode(
              (code) =>
                inv().things.some((x) => x.shortCode === code) ||
                cap().codes.some((c) => c.code === code),
            ),
          labelPrinted: !!blank,
          name: b.name ?? null,
          type: null,
          placeId: b.target.placeId ?? (b.target.unplaced ? (unplaced?.id ?? null) : null),
          containerId: b.target.containerId ?? null,
          isContainer: false,
          reviewState: b.name ? 'confirmed' : 'draft',
        } as StoredThing;
        inv().things.push(t);
        if (blank) {
          blank.state = 'assigned';
          blank.target = { kind: 'thing', id: t.id, name: t.name ?? '' };
          blank.printedAt ??= now();
        }
        // The batch, as POST /captures records it: "Undo this batch" and the inbox's grouping.
        const batchId = (payload as { batchId: string }).batchId;
        let batch = cap().batches.find((x) => x.batchId === batchId);
        if (!batch) {
          batch = {
            batchId,
            locationId: item.locationId,
            placeId: t.placeId ?? '',
            capturedAt: now(),
            createdById: state.me.user.id,
            thingIds: [],
          };
          cap().batches.unshift(batch);
        }
        batch.thingIds.push(t.id);
        return {
          ...base,
          outcome: 'applied',
          entity: { type: 'thing', id: t.id, shortCode: t.shortCode },
        };
      }
      case 'move': {
        const b = payload as { thingIds: string[]; to: { placeId?: string; containerId?: string } };
        const place = b.to.placeId ? inv().places.find((x) => x.id === b.to.placeId) : undefined;
        if (place?.deletedAt) {
          const inboxItemId = newId();
          cap().inbox.unshift({
            id: inboxItemId,
            kind: 'sync_drop',
            locationId: item.locationId,
            createdAt: now(),
            createdById: state.me.user.id,
            createdByName: null,
            rowVersion: 1,
            batchId: null,
            syncDrop: {
              op: { op: item.op, payload },
              reason: 'target_trashed',
              entity: { type: 'place', id: place.id, name: place.name },
            },
            resolvedAt: null,
            resolution: null,
          });
          return {
            ...drop('target_trashed'),
            // "<name> was trashed by <by>": what was trashed, the place it was going to (T14).
            notice: { name: place.name, by: { displayName: 'Alfred' }, action: 'trashed' },
            inboxItemId,
          };
        }
        for (const id of b.thingIds) {
          const t = liveThing(inv(), id);
          if (!t) continue;
          t.placeId = b.to.placeId ?? null;
          t.containerId = b.to.containerId ?? null;
        }
        return { ...base, outcome: 'applied' };
      }
      case 'mark_seen':
      case 'not_here': {
        const t = liveThing(inv(), (payload as { thingId: string }).thingId);
        if (!t) return drop('target_missing');
        if (item.op === 'mark_seen') {
          t.lastSeenAt = now();
          t.locationUncertain = false;
        } else t.locationUncertain = true;
        return { ...base, outcome: 'applied', entity: { type: 'thing', id: t.id } };
      }
      // 1.12: a scan session's lines are kept; its finish applies them, as the server does.
      case 'scan_session_lines': {
        const b = payload as {
          session: {
            id: string;
            mode: string;
            target: Parameters<typeof countTarget>[1];
            startedAt: string;
            countedPlaceIds?: string[];
          };
          lines: ScanSessionLine[];
        };
        cap().scanLines ??= {};
        const by = { id: state.me.user.id, displayName: state.me.user.displayName };
        const held = cap().scanLines?.[b.session.id] ?? {
          mode: b.session.mode,
          locationId: item.locationId,
          lines: [],
          target: countTarget(state, b.session.target),
          startedAt: b.session.startedAt,
          by,
          counted: [],
        };
        if (held.finished) return drop('invalid');
        held.counted = [
          ...new Set([...(held.counted ?? []), ...(b.session.countedPlaceIds ?? [])]),
        ];
        const have = new Set(held.lines.map((l) => l.thingId));
        held.lines.push(
          ...b.lines
            .filter((l) => !have.has(l.thingId))
            .map((l) => ({ ...l, by, was: whereNow(state, l.thingId) })),
        );
        (cap().scanLines as Record<string, typeof held>)[b.session.id] = held;
        return { ...base, outcome: 'applied', entity: { type: 'scan_session', id: b.session.id } };
      }
      case 'scan_session_finish': {
        const b = payload as { sessionId: string; expected?: number };
        const held = cap().scanLines?.[b.sessionId];
        if (!held) return drop('target_missing');
        let seen = 0;
        let notHere = 0;
        let moved = 0;
        let skipped = 0;
        for (const l of held.lines) {
          // A count's other results are kept, never applied.
          if (l.action !== 'seen' && l.action !== 'not_here' && l.action !== 'move') continue;
          const t = liveThing(inv(), l.thingId);
          if (!t) {
            skipped += 1;
            continue;
          }
          if (l.action === 'move' && l.to) {
            t.placeId = 'placeId' in l.to ? l.to.placeId : null;
            t.containerId = 'containerId' in l.to ? l.to.containerId : null;
            t.lastSeenAt = now();
            moved += 1;
          } else if (l.action === 'seen') {
            t.lastSeenAt = l.readAt;
            t.locationUncertain = false;
            seen += 1;
          } else {
            t.locationUncertain = true;
            notHere += 1;
          }
        }
        recordCount(state, b.sessionId, b.expected ?? null, { seen, notHere, moved, skipped });
        cap().scanSessions ??= {};
        (cap().scanSessions as Record<string, ScanSessionView>)[b.sessionId] = {
          id: b.sessionId,
          mode: held.mode as ScanSessionView['mode'],
          locationId: held.locationId,
          startedAt: now(),
          finishedAt: now(),
          expected: b.expected ?? null,
          seen,
          notHere,
          moved,
          skipped,
        };
        return { ...base, outcome: 'applied', entity: { type: 'scan_session', id: b.sessionId } };
      }
      default:
        return { ...base, outcome: 'applied' };
    }
  };

  return [
    route('GET', p.syncSnapshot, () => sessionGate(state) ?? snapshot()),

    route('POST', p.syncOps, ({ body }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const b = body as SyncOpsRequest;
      // D148: the whole batch is refused, nothing applied, and the phone keeps its queue.
      for (const op of b.ops) {
        const status = payloadVersionStatus(op.payloadVersion);
        if (status === 'client_outdated')
          return err(409, 'client_outdated', 'Update Kept to finish syncing.', undefined, {
            minPayloadVersion: MIN_PAYLOAD_VERSION,
          });
        if (status === 'server_outdated')
          return err(
            409,
            'server_outdated',
            'Kept on the server is older than this app; ask your admin.',
          );
      }
      const results = b.ops.map((op) => {
        const stored = cap().syncOps[op.idempotencyKey];
        if (stored) return stored;
        const failedParent = (op.dependsOn ?? []).some(
          (k) => cap().syncOps[k]?.outcome === 'dropped',
        );
        const result = failedParent
          ? {
              clientId: op.clientId,
              idempotencyKey: op.idempotencyKey,
              outcome: 'dropped' as const,
              reason: 'parent_dropped',
            }
          : apply(op);
        cap().syncOps[op.idempotencyKey] = result;
        return result;
      });
      return { results };
    }),
  ];
}
