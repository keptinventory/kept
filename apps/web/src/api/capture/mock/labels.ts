import { contentForCell, type SheetTemplate, sheetCheck } from '@kept/shared';

/**
 * Mock handlers for label batches, blank sheets, "Printed OK?" and claims (T16). A thing without
 * a code (an offline capture not yet synced) can't be in a batch: it's counted as `pending`. A
 * claim of a code another phone claimed first is 409 `label_claimed` with the other target's
 * name; any code the caller can't claim is the same 404 as a random one (D137). A `dryRun`
 * create (the preview) answers the labels without saving a batch or allocating a blank (a place
 * with no code is given one, as by the server), and names
 * the newest unconfirmed batch holding exactly the same codes. "Not printed" (`dismiss`) sets an
 * unconfirmed batch aside; "Printed OK?" clears that.
 */

import {
  accessOf,
  liveThing,
  newId,
  now,
  paginate,
  placePath,
  type StoredThing,
  thingPath,
} from '../../inventory/mock/db';
import { contentsTemplate } from '../../inventory/mock/places';
import type { PathStep } from '../../inventory/types';
import type { MockState } from '../../mock/fixtures';
import {
  err,
  forbidden,
  type MockRoute,
  notFound,
  reply,
  route,
  sessionGate,
} from '../../mock/kit';
import { capturePaths as p } from '../paths';
import type {
  ClaimBody,
  CreateLabelBatchBody,
  LabelBatch,
  LabelBatchPreview,
  LabelCellContent,
  LabelTemplate,
  LabelTemplateBody,
  PrinterProfile,
  PrinterProfileBody,
} from '../types';
import { allocateCode } from './capture';
import { urlOf } from './state';

const BLANK_CAP = 1000;

/** "Garage › Shelf A": the label's path line (unplaced areas included, as the server names them). */
const pathText = (steps: PathStep[]) => steps.map((s) => s.name).join(' › ');

/** Every code on a printed label in the mock (see `printedCodes` below); Home's count uses it too.
 * Things only: a place's `labelPrinted` isn't read here, as the place fixtures' codes were never
 * printed in the labels' story (its tests print them). */
export function printedCodesOf(state: MockState): Set<string> {
  const out = new Set(state.capture.codes.filter((c) => c.printedAt).map((c) => c.code));
  for (const t of state.inventory.things) if (t.labelPrinted && t.shortCode) out.add(t.shortCode);
  return out;
}

export function labelsRoutes(state: MockState): MockRoute[] {
  const inv = () => state.inventory;
  const cap = () => state.capture;
  const access = () => accessOf(state);
  const codeTaken = (code: string) =>
    inv().things.some((t) => t.shortCode === code) ||
    inv().places.some((x) => x.shortCode === code) ||
    cap().codes.some((c) => c.code === code);
  const labelsOn = (locationId: string) =>
    state.locations.find((l) => l.id === locationId)?.modules.includes('labels') ?? false;
  /** The thing or place now carries a printed label (StoredThing/StoredPlace.labelPrinted). */
  const markLabelled = (target: { kind: 'thing' | 'place'; id: string }) => {
    const rows: { id: string; labelPrinted?: boolean }[] =
      target.kind === 'thing' ? inv().things : inv().places;
    const row = rows.find((x) => x.id === target.id);
    if (row) row.labelPrinted = true;
  };
  /** The codes on a printed label: a code confirmed printed, or the code of a thing the fixtures
   * say carries one (`labelPrinted`, what lists show as the tape). The server's rule is one table
   * (labels/printed-sql.ts); the mock keeps the two in step here. */
  const printedCodes = () => printedCodesOf(state);

  return [
    route('POST', p.labelBatches, ({ body }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const b = body as CreateLabelBatchBody;
      if (!access().visible(b.locationId)) return notFound();
      if (!access().canWrite(b.locationId)) return forbidden();
      if (!labelsOn(b.locationId))
        return err(409, 'module_off', 'Labels are off in this location.');
      const labels: LabelCellContent[] = [];
      // Excluded and counted, as the server does: `pending` when the caller can't see it at all
      // (an offline capture not synced yet looks the same), `other` when it is visible but can't
      // be labelled here (trashed, or in another location).
      let pending = 0;
      let other = 0;
      let blank = 0;
      if (b.kind === 'blank') {
        const count = b.blankCount ?? 0;
        const unclaimed = cap().codes.filter(
          (c) => c.locationId === b.locationId && c.state === 'blank',
        ).length;
        if (count < 1 || count > 500) return err(400, 'validation', 'Between 1 and 500 labels.');
        if (unclaimed + count > BLANK_CAP)
          return err(409, 'blank_cap_reached', 'This location already has 1,000 unclaimed labels.');
        blank = count;
        // A preview allocates nothing: the codes are made only when the batch is.
        for (let i = 0; i < (b.dryRun ? 0 : count); i++) {
          const code = allocateCode(codeTaken);
          cap().codes.push({
            code,
            locationId: b.locationId,
            state: 'blank',
            target: null,
            printedAt: null,
          });
          labels.push({ code, url: urlOf(code), kind: 'blank' });
        }
      } else if (b.kind === 'things') {
        const printed = printedCodes();
        const ids = b.unprinted
          ? inv()
              .things.filter(
                (t) =>
                  t.locationId === b.locationId &&
                  !t.deletedAt &&
                  !(t.shortCode && printed.has(t.shortCode)) &&
                  (!b.unprinted?.placeId ||
                    thingPath(inv(), t).some((s) => s.id === b.unprinted?.placeId)),
              )
              .map((t) => t.id)
          : (b.thingIds ?? []);
        for (const id of ids) {
          const t = liveThing(inv(), id);
          if (!t || t.locationId !== b.locationId) {
            const seen = inv().things.find((x) => x.id === id);
            if (seen && access().visible(seen.locationId)) other += 1;
            else pending += 1;
            continue;
          }
          if (!t.shortCode) {
            pending += 1;
            continue;
          }
          labels.push({
            code: t.shortCode,
            url: urlOf(t.shortCode),
            kind: 'thing',
            name: t.name ?? '',
            path: pathText(thingPath(inv(), t)),
            targetId: t.id,
          });
        }
      } else {
        const printed = printedCodes();
        const under = (placeId: string, root: string): boolean => {
          const pl = inv().places.find((x) => x.id === placeId);
          if (!pl) return false;
          return pl.id === root || (pl.parentId !== null && under(pl.parentId, root));
        };
        const root = b.unprinted?.placeId;
        if (root && !inv().places.some((x) => x.id === root && x.locationId === b.locationId))
          return notFound();
        const ids = b.unprinted
          ? inv()
              .places.filter(
                (x) =>
                  x.locationId === b.locationId &&
                  !x.deletedAt &&
                  !x.isUnplaced &&
                  !(x.shortCode && printed.has(x.shortCode)) &&
                  (!root || under(x.id, root)),
              )
              .sort((a, z) => a.name.localeCompare(z.name))
              .map((x) => x.id)
          : (b.placeIds ?? []);
        for (const id of ids) {
          const pl = inv().places.find((x) => x.id === id && !x.deletedAt);
          if (!pl || pl.locationId !== b.locationId) {
            const seen = inv().places.find((x) => x.id === id);
            if (seen && access().visible(seen.locationId)) other += 1;
            else pending += 1;
            continue;
          }
          // A place with no code is given one, on a dry run too, as the server does.
          if (!pl.shortCode) pl.shortCode = allocateCode(codeTaken);
          labels.push({
            code: pl.shortCode,
            url: urlOf(pl.shortCode),
            kind: 'place',
            name: pl.name,
            path: pathText(placePath(inv(), pl.parentId)),
            targetId: pl.id,
          });
        }
      }
      const excluded = { pending, other };
      if (b.dryRun) {
        const codes = new Set(labels.map((l) => l.code));
        const same =
          b.kind === 'blank' || codes.size === 0
            ? undefined
            : cap().labelBatches.find(
                (x) =>
                  x.locationId === b.locationId &&
                  x.kind === b.kind &&
                  !x.printedConfirmedAt &&
                  !x.dismissedAt &&
                  x.labels.length === codes.size &&
                  x.labels.every((l) => codes.has(l.code)),
              );
        const unconfirmed = same
          ? { id: same.id, createdAt: same.createdAt, stock: same.stock, count: same.labels.length }
          : null;
        return reply(200, { labels, blank, excluded, unconfirmed } satisfies LabelBatchPreview);
      }
      // A real batch with nothing to label (the preview was stale, or everything is pending).
      if (b.kind !== 'blank' && labels.length === 0)
        return err(
          400,
          'validation',
          'The request is not valid.',
          'Nothing here can be labelled yet: what is left is waiting to sync, or already printed.',
          { excluded },
        );
      const batch: LabelBatch = {
        id: b.id ?? newId(),
        locationId: b.locationId,
        kind: b.kind,
        stock: b.stock,
        startCell: b.startCell ?? 1,
        createdAt: now(),
        printedConfirmedAt: null,
        dismissedAt: null,
        labels,
      };
      cap().labelBatches.unshift(batch);
      return reply(201, { batch, excluded });
    }),

    route('GET', p.labelBatches, ({ query }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const locationId = query.get('locationId');
      const items = cap().labelBatches.filter(
        (b) => access().visible(b.locationId) && (!locationId || b.locationId === locationId),
      );
      return paginate(items, query);
    }),

    route('GET', p.labelBatch(':id'), ({ params }) => {
      const batch = cap().labelBatches.find((b) => b.id === params.id);
      return batch && access().visible(batch.locationId) ? batch : notFound();
    }),

    route('POST', p.labelBatchPrinted(':id'), ({ params }) => {
      const batch = cap().labelBatches.find((b) => b.id === params.id);
      if (!batch || !access().visible(batch.locationId)) return notFound();
      const at = now();
      batch.printedConfirmedAt ??= at;
      batch.dismissedAt = null;
      for (const l of batch.labels) {
        if (l.targetId && l.kind !== 'blank') markLabelled({ kind: l.kind, id: l.targetId });
        const c = cap().codes.find((x) => x.code === l.code);
        if (c) c.printedAt ??= at;
        else if (l.targetId && l.kind !== 'blank')
          // A thing's or place's own code, printed for the first time.
          cap().codes.push({
            code: l.code,
            locationId: batch.locationId,
            state: 'assigned',
            target: { kind: l.kind, id: l.targetId, name: l.name ?? '' },
            printedAt: at,
          });
      }
      return batch;
    }),

    route('POST', p.labelBatchDismiss(':id'), ({ params }) => {
      const batch = cap().labelBatches.find((b) => b.id === params.id);
      if (!batch || !access().visible(batch.locationId)) return notFound();
      if (!access().canWrite(batch.locationId)) return forbidden();
      if (batch.printedConfirmedAt)
        return err(
          400,
          'validation',
          'The request is not valid.',
          'This batch was confirmed printed.',
        );
      batch.dismissedAt ??= now();
      return batch;
    }),

    route('GET', p.labelSummary, ({ query }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const locationId = query.get('locationId');
      const inScope = (id: string) => access().visible(id) && (!locationId || id === locationId);
      const printed = printedCodes();
      // A count's label coverage: what is in a place and the places inside it, boxes included.
      const placeId = query.get('placeId');
      const under = new Set<string>(placeId ? [placeId] : []);
      for (let grew = !!placeId; grew; ) {
        grew = false;
        for (const pl of inv().places)
          if (pl.parentId && under.has(pl.parentId) && !under.has(pl.id)) {
            under.add(pl.id);
            grew = true;
          }
      }
      const placeOf = (t: {
        placeId: string | null;
        containerId: string | null;
      }): string | null => {
        let cur: { placeId: string | null; containerId: string | null } | undefined = t;
        for (let i = 0; cur && i < 20; i++) {
          if (cur.placeId) return cur.placeId;
          const box: string | null = cur.containerId;
          cur = inv().things.find((x) => x.id === box);
        }
        return null;
      };
      const coded = inv().things.filter(
        (t) =>
          !t.deletedAt &&
          inScope(t.locationId) &&
          t.shortCode &&
          (!placeId || under.has(placeOf(t) ?? '')),
      );
      return {
        unprinted: coded.filter((t) => !printed.has(t.shortCode as string)).length,
        blankUnclaimed: cap().codes.filter((c) => c.state === 'blank' && inScope(c.locationId))
          .length,
        things: coded.length,
      };
    }),

    route('POST', p.codeClaim(':code'), ({ params, body }) => {
      const gate = sessionGate(state);
      if (gate) return gate;
      const code = cap().codes.find((c) => c.code === params.code);
      if (!code || !access().canWrite(code.locationId)) return notFound();
      if (code.state === 'assigned' && code.target)
        return err(409, 'label_claimed', 'This label was already claimed.', undefined, {
          claimedFor: code.target,
        });
      const b = body as ClaimBody;
      let target: { kind: 'thing' | 'place'; id: string; name: string } | null = null;
      let at: string | null = null;
      if ('thingId' in b) {
        const t = liveThing(inv(), b.thingId);
        if (t && access().canWrite(t.locationId)) {
          target = { kind: 'thing', id: t.id, name: t.name ?? '' };
          at = t.locationId;
        }
      } else if ('placeId' in b) {
        const pl = inv().places.find((x) => x.id === b.placeId && !x.deletedAt);
        if (pl && access().canWrite(pl.locationId)) {
          target = { kind: 'place', id: pl.id, name: pl.name };
          at = pl.locationId;
        }
      } else {
        // D43 "New box here": the container is created and claimed in one step (T16).
        const nc = b.newContainer;
        const parent =
          'placeId' in nc
            ? inv().places.find((x) => x.id === nc.placeId && !x.deletedAt)
            : liveThing(inv(), nc.containerId);
        if (parent && access().canWrite(parent.locationId)) {
          inv().things.push({
            ...contentsTemplate(),
            id: nc.id,
            locationId: parent.locationId,
            shortCode: code.code,
            name: nc.name,
            type: null,
            placeId: 'placeId' in nc ? nc.placeId : null,
            containerId: 'containerId' in nc ? nc.containerId : null,
            isContainer: true,
            reviewState: 'confirmed',
          } as StoredThing);
          target = { kind: 'thing', id: nc.id, name: nc.name };
          at = parent.locationId;
        }
      }
      if (!target || !at) return notFound();
      code.locationId = at;
      code.state = 'assigned';
      code.target = target;
      // A claimed blank is a printed label: what it went to shows the tape.
      code.printedAt ??= now();
      markLabelled(target);
      return { outcome: 'claimed', target: { kind: target.kind, id: target.id } };
    }),
    ...labelSetupRoutes(state),
  ];
}

/**
 * Sheet templates and printer profiles (#389), as the server keeps them: an account's own, read
 * by whoever sees one of its locations, made and changed by owners, admins and members, deleted
 * by owners and admins; a template's figures must add up to its page.
 */
function labelSetupRoutes(state: MockState): MockRoute[] {
  const cap = () => state.capture;
  const templates = () => {
    cap().labelTemplates ??= [];
    return cap().labelTemplates as LabelTemplate[];
  };
  const printers = () => {
    cap().printerProfiles ??= [];
    return cap().printerProfiles as PrinterProfile[];
  };
  const roles = (accountId: string) =>
    state.locations.filter((l) => l.ownerAccountId === accountId).map((l) => l.role);
  const sees = (accountId: string) => roles(accountId).length > 0;
  const writes = (accountId: string) => roles(accountId).some((r) => r !== 'viewer');
  const manages = (accountId: string) =>
    roles(accountId).some((r) => r === 'owner' || r === 'admin');
  const mismatch = (t: SheetTemplate) => {
    const check = sheetCheck(t);
    return check.ok
      ? null
      : err(400, 'validation', "The sheet's figures don't add up to its page.", undefined, {
          problems: check.problems,
          across: Math.round(check.across * 100) / 100,
          down: Math.round(check.down * 100) / 100,
        });
  };
  const stamp = () => now();
  const named = (name: string, q: string | null) =>
    !q || name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase());
  const paperOf = (page: { w: number; h: number }) =>
    page.w === 210 && page.h === 297
      ? 'a4'
      : page.w === 215.9 && page.h === 279.4
        ? 'letter'
        : 'other';
  /** By name A to Z, or the newest change first, as the server sorts. */
  const sorted = <T extends { name: string; updatedAt: string }>(
    items: T[],
    sort: string | null,
    dir: string | null,
  ) => {
    const updated = sort === 'updated';
    const desc = dir ? dir === 'desc' : updated;
    const out = [...items].sort((a, b) =>
      updated ? a.updatedAt.localeCompare(b.updatedAt) : a.name.localeCompare(b.name),
    );
    return desc ? out.reverse() : out;
  };
  return [
    route('GET', p.accountLabelTemplates(':accountId'), ({ params, query }) => {
      const id = params.accountId ?? '';
      if (!sees(id)) return notFound();
      const content = query.getAll('content');
      const paper = query.getAll('page');
      const not = query.getAll('not');
      const pick = (want: string[], key: string, value: string) =>
        want.length === 0 || want.includes(value) !== not.includes(key);
      const items = templates().filter(
        (t) =>
          t.accountId === id &&
          named(t.name, query.get('q')) &&
          pick(content, 'content', contentForCell(t.cell)) &&
          pick(paper, 'page', paperOf(t.page)),
      );
      return { items: sorted(items, query.get('sort'), query.get('dir')), next_cursor: null };
    }),
    route('POST', p.accountLabelTemplates(':accountId'), ({ params, body }) => {
      const id = params.accountId ?? '';
      if (!sees(id)) return notFound();
      if (!writes(id)) return forbidden();
      const b = body as LabelTemplateBody;
      const bad = mismatch(b);
      if (bad) return bad;
      const made: LabelTemplate = {
        ...b,
        id: newId(),
        accountId: id,
        rowVersion: 1,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      templates().push(made);
      return reply(201, made);
    }),
    route('PATCH', p.labelTemplate(':id'), ({ params, body }) => {
      const t = templates().find((x) => x.id === params.id);
      if (!t || !sees(t.accountId)) return notFound();
      if (!writes(t.accountId)) return forbidden();
      const next = { ...t, ...(body as Partial<LabelTemplateBody>) };
      const bad = mismatch(next);
      if (bad) return bad;
      Object.assign(t, next, { rowVersion: t.rowVersion + 1, updatedAt: stamp() });
      return t;
    }),
    route('DELETE', p.labelTemplate(':id'), ({ params }) => {
      const at = templates().findIndex((x) => x.id === params.id);
      const t = templates()[at];
      if (!t || !sees(t.accountId)) return notFound();
      if (!manages(t.accountId)) return forbidden();
      templates().splice(at, 1);
      return reply(204);
    }),
    route('GET', p.accountPrinterProfiles(':accountId'), ({ params, query }) => {
      const id = params.accountId ?? '';
      if (!sees(id)) return notFound();
      const want = query.getAll('corrected');
      const not = query.getAll('not').includes('corrected');
      const items = printers().filter((x) => {
        const state =
          x.offsetX === 0 && x.offsetY === 0 && x.scaleX === 100 && x.scaleY === 100 ? 'no' : 'yes';
        return (
          x.accountId === id &&
          named(x.name, query.get('q')) &&
          (want.length === 0 || want.includes(state) !== not)
        );
      });
      return { items: sorted(items, query.get('sort'), query.get('dir')), next_cursor: null };
    }),
    route('POST', p.accountPrinterProfiles(':accountId'), ({ params, body }) => {
      const id = params.accountId ?? '';
      if (!sees(id)) return notFound();
      if (!writes(id)) return forbidden();
      const b = body as PrinterProfileBody;
      const made: PrinterProfile = {
        id: newId(),
        accountId: id,
        name: b.name,
        offsetX: b.offsetX ?? 0,
        offsetY: b.offsetY ?? 0,
        scaleX: b.scaleX ?? 100,
        scaleY: b.scaleY ?? 100,
        rowVersion: 1,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      printers().push(made);
      return reply(201, made);
    }),
    route('PATCH', p.printerProfile(':id'), ({ params, body }) => {
      const x = printers().find((y) => y.id === params.id);
      if (!x || !sees(x.accountId)) return notFound();
      if (!writes(x.accountId)) return forbidden();
      Object.assign(x, body as Partial<PrinterProfileBody>, {
        rowVersion: x.rowVersion + 1,
        updatedAt: stamp(),
      });
      return x;
    }),
    route('DELETE', p.printerProfile(':id'), ({ params }) => {
      const at = printers().findIndex((y) => y.id === params.id);
      const x = printers()[at];
      if (!x || !sees(x.accountId)) return notFound();
      if (!manages(x.accountId)) return forbidden();
      printers().splice(at, 1);
      return reply(204);
    }),
  ];
}
