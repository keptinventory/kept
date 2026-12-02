/**
 * Mock handlers for scan resolution, barcode lookup and box checks (T17). Resolution starts from
 * @kept/shared's `parseScan`, like the server, and finds things by serial number and barcode as it
 * does; `not_in_your_kept` is the same answer for a
 * missing, forbidden or retired code and for another household's blank (D137). Opening doesn't
 * mark anything seen: the client calls `POST /things/:id/seen` afterwards (D40).
 */
import {
  isProductCode,
  parseScan,
  productCodeForms,
  SCAN_SESSION_LIMITS,
  serialsOf,
} from '@kept/shared';
import { storedCode } from '../../inventory/mock/codes';
import { accessOf, liveThing, newId, now, rackAddressOf } from '../../inventory/mock/db';
import type { MockState } from '../../mock/fixtures';
import { err, forbidden, type MockRoute, notFound, route, sessionGate } from '../../mock/kit';
import { capturePaths as p } from '../paths';
import type {
  BoxCheckBody,
  BoxCheckResult,
  ScanOutcome,
  ScanResolveBatchBody,
  ScanResolveBody,
} from '../types';

export function scanRoutes(state: MockState): MockRoute[] {
  const inv = () => state.inventory;
  const cap = () => state.capture;
  const access = () => accessOf(state);

  /** As the server: things you can see with the code as their serial (those win) or barcode;
   * one opens, several ask which. */
  const byThingCode = (
    barcodes: readonly string[],
    serials: readonly string[],
  ): ScanOutcome | null => {
    const live = inv().things.filter((x) => !x.deletedAt && access().visible(x.locationId));
    const bySerial = live.filter((x) => !!x.serial && serials.includes(x.serial));
    const on =
      bySerial.length > 0
        ? bySerial
        : live.filter((x) => !!x.barcode && barcodes.includes(x.barcode));
    const [one] = on;
    if (on.length === 1 && one)
      return { outcome: 'open', target: { kind: 'thing', id: one.id, locationId: one.locationId } };
    if (on.length > 1)
      return {
        outcome: 'legacy_ambiguous',
        candidates: on.map((x) => ({
          locationName: state.locations.find((l) => l.id === x.locationId)?.name ?? '',
          locationId: x.locationId,
          name: x.name ?? '',
          kind: 'thing' as const,
          id: x.id,
        })),
      };
    return null;
  };

  /** #484: a unit's address, after every real code missed: the gear there, else the rack; the
   * same code on racks in two locations asks which. */
  const byAddress = (text: string): ScanOutcome | null => {
    const hits = rackAddressOf(inv(), text, (l) => access().visible(l));
    const targetOf = (h: (typeof hits)[number]) =>
      h.gearId
        ? { kind: 'thing' as const, id: h.gearId, locationId: h.rack.locationId }
        : { kind: 'place' as const, id: h.rack.id, locationId: h.rack.locationId, unit: h.unit };
    const [only] = hits;
    if (!only) return null;
    if (hits.length === 1) return { outcome: 'open', target: targetOf(only) };
    return {
      outcome: 'legacy_ambiguous',
      candidates: hits.map((h) => {
        const target = targetOf(h);
        const name =
          target.kind === 'thing'
            ? (inv().things.find((x) => x.id === target.id)?.name ?? '')
            : h.rack.name;
        return {
          locationName: state.locations.find((l) => l.id === h.rack.locationId)?.name ?? '',
          locationId: h.rack.locationId,
          name,
          kind: target.kind,
          id: target.id,
          ...(target.kind === 'place' ? { unit: h.unit } : {}),
        };
      }),
    };
  };

  const resolveOne = (b: ScanResolveBody): ScanOutcome => {
    const scan = parseScan(b.text, b.format);
    const miss: ScanOutcome = { outcome: 'not_in_your_kept' };
    // As the server does before a miss: the text as typed among the CSV and own codes (T18,
    // D208), which resolve whatever the scan's kind. A short ID wins over a code of the same text.
    const typed = storedCode(b.text);
    const anyLegacy = (): ScanOutcome | null => {
      const hits = cap().legacyCodes.filter(
        (c) => c.source !== 'homebox' && c.code === typed && access().visible(c.locationId),
      );
      const live = hits.filter((h) =>
        h.target.kind === 'thing'
          ? !!liveThing(inv(), h.target.id)
          : inv().places.some((x) => x.id === h.target.id && !x.deletedAt),
      );
      const [only] = live;
      return live.length === 1 && only
        ? { outcome: 'open', target: { ...only.target, locationId: only.locationId } }
        : null;
    };
    if (scan.kind !== 'homebox') {
      const shortHit =
        scan.kind === 'kept' &&
        (inv().things.some((x) => x.shortCode === scan.code && !x.deletedAt) ||
          inv().places.some((x) => x.shortCode === scan.code && !x.deletedAt) ||
          cap().codes.some((c) => c.code === scan.code));
      const legacy = shortHit ? null : anyLegacy();
      if (legacy) return legacy;
    }
    switch (scan.kind) {
      case 'kept': {
        const t = inv().things.find((x) => x.shortCode === scan.code && !x.deletedAt);
        if (t && access().visible(t.locationId))
          return {
            outcome: 'open',
            target: { kind: 'thing', id: t.id, locationId: t.locationId },
          };
        const pl = inv().places.find((x) => x.shortCode === scan.code && !x.deletedAt);
        if (pl && access().visible(pl.locationId))
          return {
            outcome: 'open',
            target: { kind: 'place', id: pl.id, locationId: pl.locationId },
          };
        const code = cap().codes.find((c) => c.code === scan.code);
        if (code?.state === 'blank' && access().canWrite(code.locationId))
          return { outcome: 'claim', locationId: code.locationId };
        if (code?.state === 'assigned' && code.target && access().visible(code.locationId))
          return {
            outcome: 'open',
            target: { kind: code.target.kind, id: code.target.id, locationId: code.locationId },
          };
        return miss;
      }
      case 'homebox': {
        // D146: one visible match opens; the same asset ID in two collections asks which.
        const value = scan.assetId ?? scan.uuid;
        const hits = cap().legacyCodes.filter(
          (c) => c.source === 'homebox' && c.code === value && access().visible(c.locationId),
        );
        const live = hits.flatMap((h) => {
          const loc = state.locations.find((l) => l.id === h.locationId);
          if (h.target.kind === 'thing') {
            const t = liveThing(inv(), h.target.id);
            return t ? [{ h, name: t.name ?? '', locationName: loc?.name ?? '' }] : [];
          }
          const pl = inv().places.find((x) => x.id === h.target.id && !x.deletedAt);
          return pl ? [{ h, name: pl.name, locationName: loc?.name ?? '' }] : [];
        });
        const [only] = live;
        if (live.length === 1 && only)
          return {
            outcome: 'open',
            target: { ...only.h.target, locationId: only.h.locationId },
          };
        if (live.length > 1)
          return {
            outcome: 'legacy_ambiguous',
            candidates: live.map((x) => ({
              locationName: x.locationName,
              locationId: x.h.locationId,
              name: x.name,
              kind: x.h.target.kind,
              id: x.h.target.id,
            })),
          };
        return miss;
      }
      case 'barcode':
        return (
          byThingCode(
            isProductCode(scan) ? productCodeForms(scan.code, b.format) : [scan.code],
            serialsOf(scan),
          ) ??
          byAddress(b.text) ?? {
            outcome: 'barcode',
            barcode: { code: scan.code, lookupEnabled: cap().barcodeLookup },
          }
        );
      default:
        return (
          byThingCode([scan.text], [scan.text]) ??
          byAddress(b.text) ?? { outcome: 'not_kept', text: scan.text }
        );
    }
  };

  return [
    route('POST', p.scanResolve, ({ body }): unknown => {
      const gate = sessionGate(state);
      if (gate) return gate;
      return resolveOne(body as ScanResolveBody);
    }),

    // A scan session's reads the phone didn't know (#168): each as one resolve, in order.
    route('POST', p.scanResolveBatch, ({ body }): unknown => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const items = (body as ScanResolveBatchBody).items ?? [];
      if (items.length === 0 || items.length > SCAN_SESSION_LIMITS.resolveBatch)
        return err(400, 'validation', 'Send 1 to 100 codes.');
      return { results: items.map(resolveOne) };
    }),

    route('GET', p.scanSession(':id'), ({ params }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const saved = cap().scanSessions?.[params.id ?? ''];
      return saved ?? notFound();
    }),

    route('GET', p.barcode(':code'), ({ params }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      if (!cap().barcodeLookup) return { enabled: false };
      const product = cap().products[params.code ?? ''];
      return {
        enabled: true,
        found: !!product,
        ...(product ? { product } : {}),
        attribution: 'Open Food Facts (ODbL)',
      };
    }),

    route('POST', p.thingBoxCheck(':id'), ({ params, body }) => {
      const box = liveThing(inv(), params.id ?? null);
      if (!box || !access().visible(box.locationId)) return notFound();
      if (!access().canWrite(box.locationId)) return forbidden();
      const b = body as BoxCheckBody;
      const result: BoxCheckResult = {
        boxCheckId: b.id,
        seen: [],
        notHere: [],
        split: [],
        movedIn: [],
      };
      for (const line of b.lines) {
        const t = liveThing(inv(), line.thingId);
        if (!t || t.containerId !== box.id)
          return err(400, 'validation', 'Only what is directly in the box can be checked.');
        const found = Number(line.foundQty);
        const expected = Number(line.expectedQty);
        if (found >= expected) {
          t.lastSeenAt = now();
          t.locationUncertain = false;
          result.seen.push(t.id);
        } else if (found === 0) {
          t.locationUncertain = true;
          result.notHere.push(t.id);
        } else {
          // D10: the found part stays and is seen; the missing part becomes a row marked not here.
          const rest = { ...t, id: newId(), quantity: expected - found, locationUncertain: true };
          t.quantity = found;
          t.lastSeenAt = now();
          inv().things.push(rest);
          result.split.push({ originalId: t.id, newId: rest.id });
        }
      }
      for (const id of b.foundElsewhereIds ?? []) {
        const t = liveThing(inv(), id);
        if (!t || t.locationId !== box.locationId) continue;
        t.placeId = null;
        t.containerId = box.id;
        t.lastSeenAt = now();
        result.movedIn.push(t.id);
      }
      return result;
    }),

    route('GET', p.thingBoxChecks(':id'), ({ params }) => {
      const box = liveThing(inv(), params.id ?? null);
      if (!box || !access().visible(box.locationId)) return notFound();
      return { items: [], next_cursor: null };
    }),
  ];
}
