import type { PlaceRef, ThingRef, ToolInput, ToolOutput } from '@kept/mcp';
import {
  AmountError,
  BUILTIN_PLACE_TEMPLATE_KEYS,
  BUILTIN_RACK_TEMPLATE_KEYS,
  type ModuleId,
  newId,
  normalize,
  parseAmount,
  RACK_LIMITS,
  type RackPosition,
  startFromShown,
  unitsOf,
} from '@kept/shared';
import { undoableEventIds } from '../../audit/audited.js';
import { undoableUntil } from '../../audit/undo.js';
import { deleteStockRule, putStockRule } from '../../consumables/service.js';
import { AppError, invalid, notFound } from '../../http/errors.js';
import { insertDraft } from '../../inbox/drafts.js';
import { personFor } from '../../lending/service.js';
import { createReading } from '../../meters/service.js';
import { createPlace } from '../../places/service.js';
import { currentSize, sizeFromTool } from '../../places/sizes.js';
import { unplacedOf } from '../../places/view.js';
import { createPurchase, updatePurchase } from '../../purchases/service.js';
import { lineRows, type PatchBody } from '../../purchases/view.js';
import { todayIn } from '../../schedules/service.js';
import { vendorFor } from '../../schedules/services.js';
import { createFromTemplate, FromTemplateBody } from '../../templates/place-templates.js';
import { thingRackOf } from '../../templates/rack-view.js';
import { moveThings } from '../../things/move.js';
import {
  type CreateInput,
  insertThing,
  liveThing,
  markSeen,
  setLifecycle,
  updateThing,
} from '../../things/service.js';
import {
  type LifecycleBody,
  RackPositionBody,
  RackUnitsBody,
  type UpdateBody,
} from '../../things/validate.js';
import { viewOf } from '../../things/view.js';
import { placePath, placeRefOf, thingPath, thingRefOf } from '../output.js';
import {
  brandEnsured,
  locationOfRef,
  personOf,
  placeIn,
  tagsNamed,
  targetIn,
  thingIn,
  typeNamed,
  vendorNamed,
} from '../resolve.js';
import type { Handler, Op } from '../types.js';
import { templateRefOf } from './place-templates.js';
import { ensureTags } from './tags.js';

// The write tools (D58, D124). Each calls the route's own operation, which checks the
// role, the money gate and the row's version and writes the audit row. What a tool writes is
// undoable for 7 days: the moves and edits already are; a tool's creates (things, places,
// readings) pass `undoable` so they are too (undo/registry.ts has their handlers). The answer
// names the audit event(s) and how long they can be undone.

/** A module the field needs is on where the tool runs, else `module_off` (`tool_unavailable` to
 * the caller, as a module that is off always answers). */
function requireModule(loc: { modules: ReadonlySet<ModuleId> }, module: ModuleId) {
  if (!loc.modules.has(module)) throw new AppError('module_off', 409);
}

const locationOf = (op: Op) => {
  if (!op.location) throw new Error('a write tool always runs in one location');
  return op.location;
};

/** The newest audit event this call wrote about an entity (a write that isn't undoable still
 * answers its event, so the person can find it in the history). */
async function lastEvent(op: Op, entityType: string, entityId: string) {
  const { rows } = await op.client.query<{ id: string; undoable_until: Date | null }>(
    `SELECT id, undoable_until FROM public.audit_events
      WHERE request_id = $1 AND entity_type = $2 AND entity_id = $3
      ORDER BY id DESC LIMIT 1`,
    [op.requestId, entityType, entityId],
  );
  const r = rows[0];
  if (!r) throw new Error(`no audit event for ${entityType} ${entityId}`);
  return { audit_event_id: r.id, undo_until: r.undoable_until?.toISOString() ?? null };
}

/** The newest event this request wrote, whatever it is about; none means nothing changed. */
async function requestEvent(op: Op) {
  const { rows } = await op.client.query<{ id: string; undoable_until: Date | null }>(
    'SELECT id, undoable_until FROM public.audit_events WHERE request_id = $1 ORDER BY id DESC LIMIT 1',
    [op.requestId],
  );
  const r = rows[0];
  if (!r) throw invalid('Nothing changed: the thing and its purchase already read that.');
  return { audit_event_id: r.id, undo_until: r.undoable_until?.toISOString() ?? null };
}

/** The write's result: its first undoable event, else the newest event about the entity. */
export async function writeResult(op: Op, entityType: string, entityId: string) {
  const ids = undoableEventIds(op.tx);
  if (ids.length === 0) return lastEvent(op, entityType, entityId);
  const { rows } = await op.client.query<{ undoable_until: Date | null }>(
    'SELECT undoable_until FROM public.audit_events WHERE id = $1',
    [ids[0]],
  );
  return {
    audit_event_id: ids[0] as string,
    undo_until: rows[0]?.undoable_until?.toISOString() ?? null,
  };
}

async function thingRef(op: Op, id: string): Promise<ThingRef> {
  const v = await viewOf(op.tx, op.client, op.scope, null, id);
  return thingRefOf(v, locationOf(op).name);
}

/** The place kind a tool gives a new place when it names none: a room (D33's built-ins). */
export const DEFAULT_PLACE_KIND = 'room';

/** A live place with that name under that parent, so a name said twice is one place. */
async function existingPlace(
  op: Op,
  locationId: string,
  parentId: string | null,
  name: string,
): Promise<string | null> {
  const { rows } = await op.client.query<{ id: string }>(
    `SELECT id FROM public.places
      WHERE location_id = $1 AND parent_id IS NOT DISTINCT FROM $2::uuid AND deleted_at IS NULL
        AND NOT is_unplaced AND kept.normalize(name) = kept.normalize($3)
      ORDER BY id LIMIT 1`,
    [locationId, parentId, name],
  );
  return rows[0]?.id ?? null;
}

// ---------------------------------------------------------------------------------------------
// add_thing (D213): every item of a spoken list in one call, one transaction; each thing (and
// each new place) is its own undoable event, and the web's one Undo undoes them all in reverse
// (components/history/undo.ts undoEvents()).
// ---------------------------------------------------------------------------------------------

export const addThing: Handler<'add_thing'> = {
  action: 'things.edit',
  run: async (op, input) => {
    const loc = locationOf(op);
    const until = undoableUntil();
    const newPlaces = new Map<string, string>();
    const places: PlaceRef[] = [];
    const placeIndex = new Map<string, number>();
    const thingIds: string[] = [];
    const placed: {
      item: number;
      status: 'found' | 'created' | 'unplaced';
      place: number | null;
      container_id?: string;
    }[] = [];
    const notSet: NonNullable<ToolOutput<'add_thing'>['not_set']> = [];
    let unplaced: string | null = null;

    // Every distinct place involved, first use first, so a `new_place` that matched an
    // existing place still carries its id. Unplaced items point nowhere: their bucket is the
    // location's default, not a place they named.
    const rememberPlace = async (placeId: string) => {
      const at = placeIndex.get(placeId);
      if (at !== undefined) return at;
      places.push(await placeRefOf(op.client, placeId));
      placeIndex.set(placeId, places.length - 1);
      return places.length - 1;
    };

    for (const [i, item] of input.items.entries()) {
      let target: { placeId: string } | { containerId: string };
      if (item.place_id) {
        // `place_id` is an id or a short ID, of a place or a container: report what it resolved
        // to, never the raw input (a short ID isn't a uuid, a container isn't a place).
        target = await targetIn(op.client, loc.id, item.place_id);
        placed.push(
          'placeId' in target
            ? { item: i, status: 'found', place: await rememberPlace(target.placeId) }
            : { item: i, status: 'found', place: null, container_id: target.containerId },
        );
      } else if (item.new_place) {
        const np = item.new_place;
        const parentId = np.parent_id ? await placeIn(op.client, loc.id, np.parent_id) : null;
        const key = `${parentId ?? ''}|${normalize(np.name)}`;
        let placeId = newPlaces.get(key) ?? (await existingPlace(op, loc.id, parentId, np.name));
        if (!placeId) {
          const created = await createPlace(
            op,
            loc.id,
            { name: np.name, kindKey: np.kind ?? DEFAULT_PLACE_KIND, parentId },
            { undoable: true },
          );
          placeId = created.id;
          placed.push({ item: i, status: 'created', place: await rememberPlace(placeId) });
        } else {
          placed.push({ item: i, status: 'found', place: await rememberPlace(placeId) });
        }
        newPlaces.set(key, placeId);
        target = { placeId };
      } else {
        unplaced ??= await unplacedOf(op.client, loc.id);
        target = { placeId: unplaced };
        placed.push({ item: i, status: 'unplaced', place: null });
      }
      const id = await insertThing(
        op,
        {
          locationId: loc.id,
          ...target,
          ...(await itemFields(op, loc.id, i, item, notSet, { draft: false })),
        },
        { audit: { action: 'thing.create', undoableUntil: until } },
      );
      if (item.keep_at_least !== undefined) {
        requireModule(loc, 'consumables');
        await putStockRule(op, id, undefined, item.keep_at_least);
      }
      thingIds.push(id);
    }

    const ids = undoableEventIds(op.tx);
    const things = [];
    for (const id of thingIds) things.push(await thingRef(op, id));
    return {
      data: {
        audit_event_id: ids[0] as string,
        undo_until: until.toISOString(),
        audit_event_ids: ids,
        things,
        places,
        placed,
        ...(notSet.length > 0 ? { not_set: notSet } : {}),
      },
    };
  },
};

/** add_thing's and draft_thing's `not_set`: a type, brand, tag or person an item named that
 * wasn't set. */
type NotSet = {
  item: number;
  field: 'type' | 'brand' | 'tag' | 'new_place' | 'belongs_to';
  untrusted: { value: string };
}[];

/**
 * An item's own fields as insertThing() takes them, its place aside: the type and the person by
 * name, the brand and the shop made if new (as the create sheet does), the tags and the person
 * (made where the role may, unless `draft` is on: a draft makes neither), and the purchase. A type,
 * tag or (for a draft) person that isn't there goes to `notSet`.
 */
async function itemFields(
  op: Op,
  locationId: string,
  i: number,
  item: ToolInput<'draft_thing'>['items'][number],
  notSet: NotSet,
  opts: { draft: boolean },
): Promise<
  Omit<CreateInput, 'locationId' | 'placeId' | 'containerId' | 'name'> & { name: string }
> {
  const typeId =
    item.type_id ?? (item.type ? await typeNamed(op.client, locationId, item.type) : null);
  if (item.type && !typeId)
    notSet.push({ item: i, field: 'type', untrusted: { value: item.type } });
  const brandId = item.brand?.trim() ? await brandEnsured(op, locationId, item.brand) : null;
  // A tag no tag has yet is made where the role may (#209); else it is reported, not set.
  const tags = item.tags?.length
    ? opts.draft
      ? await tagsNamed(op.client, locationId, item.tags)
      : await ensureTags(op, locationId, item.tags)
    : null;
  for (const value of tags?.missing ?? [])
    notSet.push({ item: i, field: 'tag', untrusted: { value } });
  // A person a draft names is one Kept has: a name nobody goes by is reported, not made (a person
  // made from a connection's text would stay behind after a Discard).
  const person = item.belongs_to ? await personOf(op.client, locationId, item.belongs_to) : null;
  if (item.belongs_to && person && opts.draft && 'name' in person)
    notSet.push({ item: i, field: 'belongs_to', untrusted: { value: item.belongs_to } });
  const belongsTo =
    person && !(opts.draft && 'name' in person) ? await personFor(op, locationId, person) : null;
  const p = item.purchase;
  const vendorId = p?.shop
    ? ((await vendorNamed(op.client, locationId, p.shop)) ??
      (await vendorFor(op, locationId, { name: p.shop }, 'store')))
    : null;
  return {
    name: item.name,
    ...(item.quantity !== undefined ? { quantity: item.quantity } : {}),
    ...(typeId ? { typeId } : {}),
    ...(brandId ? { brandId } : {}),
    ...(item.model ? { model: item.model } : {}),
    ...(item.serial ? { serial: item.serial } : {}),
    ...(item.barcode ? { barcode: item.barcode } : {}),
    ...(item.colour ? { colour: item.colour } : {}),
    ...(item.condition ? { condition: item.condition } : {}),
    ...(item.notes ? { notes: item.notes } : {}),
    ...(item.aliases?.length ? { aliases: aliasesByLanguage(op.locale, item.aliases) } : {}),
    ...(tags?.ids.length ? { tagIds: tags.ids } : {}),
    ...(belongsTo ? { belongsToPersonId: belongsTo } : {}),
    ...(item.manual_url ? { manualUrl: item.manual_url } : {}),
    ...(item.expires_on ? { expiresOn: item.expires_on } : {}),
    ...(item.expiry_lead_days !== undefined ? { expiryLeadDays: item.expiry_lead_days } : {}),
    ...(item.acquired_from?.trim() ? { acquiredFrom: item.acquired_from.trim() } : {}),
    ...(item.custom ? { custom: item.custom } : {}),
    ...(item.size || item.inside
      ? { size: sizeFromTool({ outside: item.size, inside: item.inside }) ?? null }
      : {}),
    ...(p
      ? {
          purchase: {
            purchasedOn: p.purchased_on ?? (await todayIn(op.client, locationId)),
            // A price comes with its currency (the tool's schema checks), or neither.
            ...(p.price !== undefined && p.currency !== undefined
              ? { currency: p.currency, price: parseAmount(p.price) }
              : {}),
            ...(vendorId ? { vendorId } : {}),
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// draft_thing (#501, D412): add_thing's items saved as drafts that wait in the Inbox, as a capture
// without a name does (inbox/drafts.ts). No place, tag or person is made for a draft: an item
// waits in the place or container it names, else Unplaced; a `new_place`, a tag and a `belongs_to`
// person Kept hasn't got are left out and reported in `not_set`, so the client learns of each.
// Each draft is its own undoable `thing.capture`; one call's drafts are one batch in the Inbox.
// ---------------------------------------------------------------------------------------------

export const draftThing: Handler<'draft_thing'> = {
  action: 'things.edit',
  run: async (op, input) => {
    const loc = locationOf(op);
    const until = undoableUntil();
    const batchId = newId();
    const places: PlaceRef[] = [];
    const placeIndex = new Map<string, number>();
    const placed: ToolOutput<'draft_thing'>['placed'] = [];
    const notSet: NotSet = [];
    const thingIds: string[] = [];
    let unplaced: string | null = null;
    for (const [i, item] of input.items.entries()) {
      let target: { placeId: string } | { containerId: string };
      if (item.place_id) {
        target = await targetIn(op.client, loc.id, item.place_id);
        if ('placeId' in target) {
          let at = placeIndex.get(target.placeId);
          if (at === undefined) {
            places.push(await placeRefOf(op.client, target.placeId));
            at = places.length - 1;
            placeIndex.set(target.placeId, at);
          }
          placed.push({ item: i, status: 'found', place: at });
        } else {
          placed.push({ item: i, status: 'found', place: null, container_id: target.containerId });
        }
      } else {
        unplaced ??= await unplacedOf(op.client, loc.id);
        target = { placeId: unplaced };
        placed.push({ item: i, status: 'unplaced', place: null });
      }
      if (item.new_place) {
        notSet.push({ item: i, field: 'new_place', untrusted: { value: item.new_place.name } });
      }
      const made = await insertDraft(
        op,
        {
          locationId: loc.id,
          ...target,
          ...(await itemFields(op, loc.id, i, item, notSet, { draft: true })),
        },
        { batchId, until },
      );
      if (item.keep_at_least !== undefined) {
        requireModule(loc, 'consumables');
        await putStockRule(op, made.thingId, undefined, item.keep_at_least);
      }
      thingIds.push(made.thingId);
    }
    const ids = undoableEventIds(op.tx);
    const things = [];
    for (const id of thingIds) things.push(await thingRef(op, id));
    return {
      data: {
        audit_event_id: ids[0] as string,
        undo_until: until.toISOString(),
        audit_event_ids: ids,
        things,
        inbox_url: op.link('/inbox'),
        placed,
        places,
        ...(notSet.length > 0
          ? {
              not_set: notSet.filter(
                (
                  n,
                ): n is NotSet[number] & {
                  field: 'type' | 'tag' | 'new_place' | 'belongs_to';
                } => n.field !== 'brand',
              ),
            }
          : {}),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------

/** The language an alias list is stored under: the question's interface language. */
const aliasLanguage = (locale: string) => {
  const lang = locale.slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(lang) ? lang : 'en';
};

const ARABIC = /\p{Script=Arabic}/u;

/**
 * The aliases a tool was given, by language (D214): Arabic-script words are Arabic, the rest the
 * caller's language (English where that is Arabic). MCP always runs in English, so without this an
 * Arabic alias landed in the English list and replaced it. Only the languages given are replaced;
 * an empty list clears the caller's.
 */
function aliasesByLanguage(locale: string, aliases: readonly string[]): Record<string, string[]> {
  const own = aliasLanguage(locale);
  const latin = own === 'ar' ? 'en' : own;
  if (aliases.length === 0) return { [own]: [] };
  const out: Record<string, string[]> = {};
  for (const a of aliases) {
    const lang = ARABIC.test(a) ? 'ar' : latin;
    out[lang] = [...(out[lang] ?? []), a];
  }
  return out;
}

/**
 * `rack_at` as stored, from the rack's own numbering the tools speak (#499): get_thing's `rack.u`
 * sent back leaves the gear where it is. The height is the one this update gives, else the
 * thing's own. Not in a rack: as given, for the route's own refusal.
 */
async function rackAtStored(
  op: Op,
  id: string,
  at: RackPosition,
  rackUnits: number | null | undefined,
): Promise<RackPosition> {
  const { rows } = await op.client.query<{
    place_id: string | null;
    container_id: string | null;
    rack_at: unknown;
    units: number | null;
  }>(
    `SELECT place_id, container_id, rack_at, rack_units::float8 AS units
       FROM public.things WHERE id = $1`,
    [id],
  );
  const thing = rows[0];
  const rack = thing ? await thingRackOf(op.client, thing) : null;
  if (!rack) return at;
  const units = unitsOf({ units: rackUnits !== undefined ? rackUnits : (thing?.units ?? null) });
  return { ...at, u: startFromShown(rack, at.u, units) };
}

/**
 * A rack height and unit in range, as the route's own schemas have them (the tools' schema leaves
 * the ranges out: the assistant's tools have a size budget), so a height past them is a sentence,
 * not the database's refusal.
 */
function checkRack(units: number | null | undefined, at: RackPosition | null | undefined): void {
  if (units !== undefined && units !== null && !RackUnitsBody.safeParse(units).success) {
    throw invalid(
      `Check body.rackUnits: a height of 0 to ${RACK_LIMITS.gear} units, like 1, 1.5 or 2.`,
    );
  }
  if (at && !RackPositionBody.safeParse(at).success) {
    throw invalid(`Check body.rackAt.u: a unit from 1 to ${RACK_LIMITS.units}.`);
  }
}

/**
 * The route's "U12 is taken by <its name>" (templates/racks.ts) as a tool says it (#547): the gear
 * there by id, since a name is people's words and a tool's hint never carries them (D179).
 */
function rackRefusal(err: unknown): unknown {
  if (!(err instanceof AppError) || err.code !== 'conflict') return err;
  const rack = err.extra?.rack as
    | { reason?: string; u?: number; face?: string; by?: { id?: string } }
    | undefined;
  if (rack?.reason !== 'taken') return err;
  return new AppError(
    'conflict',
    409,
    `Check body.rackAt.u: U${rack.u} (${rack.face}) is taken by gear (id ${rack.by?.id}).`,
    { rack: { reason: 'taken', u: rack.u, face: rack.face, by: { id: rack.by?.id } } },
  );
}

export const updateThingTool: Handler<'update_thing'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const f = input.fields;
    const body: UpdateBody = {};
    if (f.name !== undefined) body.name = f.name;
    if (f.quantity !== undefined) body.quantity = f.quantity;
    if (f.notes !== undefined) body.notes = f.notes;
    if (f.model !== undefined) body.model = f.model;
    if (f.serial !== undefined) body.serial = f.serial;
    if (f.barcode !== undefined) body.barcode = f.barcode;
    if (f.colour !== undefined) body.colour = f.colour;
    if (f.condition !== undefined) body.condition = f.condition;
    if (f.manual_url !== undefined) body.manualUrl = f.manual_url;
    if (f.expires_on !== undefined) body.expiresOn = f.expires_on;
    if (f.expiry_lead_days !== undefined) body.expiryLeadDays = f.expiry_lead_days;
    if (f.acquired_from !== undefined) body.acquiredFrom = f.acquired_from;
    if (f.provenance_notes !== undefined) body.provenanceNotes = f.provenance_notes;
    if (f.custom !== undefined) body.custom = f.custom;
    // #484: its outside and inside, each over the one it has now.
    if (f.size !== undefined || f.inside !== undefined) {
      body.size = sizeFromTool(
        { outside: f.size, inside: f.inside },
        await currentSize(op.client, 'things', id),
      );
    }
    // #373: gear in a rack, checked as the app's position sheet is.
    checkRack(f.rack_units, f.rack_at);
    if (f.rack_units !== undefined) body.rackUnits = f.rack_units;
    if (f.rack_at !== undefined) {
      body.rackAt = f.rack_at === null ? null : await rackAtStored(op, id, f.rack_at, f.rack_units);
    }
    if (f.type_id !== undefined) body.typeId = f.type_id;
    else if (f.type !== undefined) {
      const typeId = f.type === null ? null : await typeNamed(op.client, loc.id, f.type);
      if (f.type !== null && !typeId)
        throw invalid('There is no type with that name here; leave type out or name another.');
      body.typeId = typeId;
    }
    if (f.tags !== undefined) {
      const tags = await ensureTags(op, loc.id, f.tags);
      if (tags.missing.length)
        throw invalid('There is no tag with that name here, and your role may not make one.');
      body.tagIds = tags.ids;
    }
    if (f.belongs_to !== undefined) {
      body.belongsToPersonId =
        f.belongs_to === null
          ? null
          : await personFor(op, loc.id, await personOf(op.client, loc.id, f.belongs_to));
    }
    if (f.aliases !== undefined) {
      const v = await viewOf(op.tx, op.client, op.scope, null, id);
      body.aliases = { ...(v.aliases ?? {}), ...aliasesByLanguage(op.locale, f.aliases) };
    }
    if (f.brand !== undefined) {
      body.brandId =
        f.brand === null || !f.brand.trim() ? null : await brandEnsured(op, loc.id, f.brand);
    }
    const expected = op.ifMatch ?? (await liveThing(op.client, id)).row_version;
    // The route's operation: secret keys in `custom` are refused (they have their own route,
    // D116), a money value where the gate hides money is `module_off`, and a changed row
    // since the proposal is 412 (D156).
    if (Object.keys(body).length > 0) {
      await updateThing(op, id, expected, body).catch((err: unknown) => {
        throw rackRefusal(err);
      });
    }
    const purchaseId =
      f.purchase !== undefined ? await setPurchase(op, loc.id, id, f.purchase) : null;
    if (f.keep_at_least !== undefined) {
      requireModule(loc, 'consumables');
      const { rows } = await op.client.query<{ row_version: number }>(
        'SELECT row_version FROM public.stock_rules WHERE thing_id = $1',
        [id],
      );
      const rule = rows[0];
      if (f.keep_at_least === null) {
        if (rule) await deleteStockRule(op, id, rule.row_version);
      } else await putStockRule(op, id, rule?.row_version, f.keep_at_least);
    }
    // Only the purchase changed: its event is the answer's (the thing's own row is untouched),
    // or its line's when only the receipt's line changed (what it's called, its price).
    const result = await writeResult(op, 'thing', id).catch((err) => {
      if (!purchaseId) throw err;
      return writeResult(op, 'purchase', purchaseId).catch(() => requestEvent(op));
    });
    return {
      data: {
        ...result,
        thing: await thingRef(op, id),
        changed_fields: Object.keys(f),
      },
    };
  },
};

/** `amount × quantity`, exact to 4 decimals (half up): a one-line purchase's total. */
function lineTotal(amount: string, quantity: number): string {
  const [int = '0', frac = ''] = amount.split('.');
  const scaled = BigInt(int) * 10_000n + BigInt(frac.padEnd(4, '0').slice(0, 4) || '0');
  const total = (scaled * BigInt(Math.round((quantity > 0 ? quantity : 1) * 1000)) + 500n) / 1000n;
  const rest = (total % 10_000n).toString().padStart(4, '0').replace(/0+$/, '');
  return rest ? `${total / 10_000n}.${rest}` : `${total / 10_000n}`;
}

type PurchaseFields = NonNullable<ToolInput<'update_thing'>['fields']['purchase']>;

/**
 * update_thing's `purchase` (#348, #215): what the thing page's purchase sheet does, through the
 * purchase service (its access, money gate and audit). With no purchase it records one, one line
 * for the thing; else it changes the purchase and this thing's line, the other lines kept.
 */
async function setPurchase(
  op: Op,
  locationId: string,
  thingId: string,
  p: PurchaseFields,
): Promise<string> {
  const ctx = {
    tx: op.tx,
    client: op.client,
    scope: op.scope,
    requestId: op.requestId,
    files: op.files,
  };
  const vendorId =
    p.shop === undefined
      ? undefined
      : p.shop === null
        ? null
        : ((await vendorNamed(op.client, locationId, p.shop)) ??
          (await vendorFor(op, locationId, { name: p.shop }, 'store')));
  let price: string | null | undefined;
  try {
    price = p.price === undefined ? undefined : p.price === null ? null : parseAmount(p.price);
  } catch (err) {
    if (!(err instanceof AmountError)) throw err;
    throw invalid('Check purchase.price: a decimal amount, e.g. 1250.50.');
  }
  const { rows } = await op.client.query<{ line: string | null; name: string; quantity: string }>(
    'SELECT purchase_line_id AS line, name, quantity::text AS quantity FROM public.things WHERE id = $1',
    [thingId],
  );
  const thing = rows[0];
  if (!thing) throw notFound();
  if (!thing.line && Object.values(p).every((v) => v === undefined)) {
    // As the app's sheet: a new purchase says at least when, where or for how much.
    throw invalid('Check purchase: give at least purchased_on, shop or price.');
  }
  // A price with no currency takes the location's, as the app's purchase sheet starts with it.
  const homeCurrency = async () =>
    (
      await op.client.query<{ currency: string | null }>(
        'SELECT currency FROM public.locations WHERE id = $1',
        [locationId],
      )
    ).rows[0]?.currency ?? undefined;
  if (!thing.line) {
    const quantity = Number(thing.quantity) > 0 ? Number(thing.quantity) : 1;
    const currency = p.currency ?? (price ? await homeCurrency() : undefined);
    const made = await createPurchase(ctx, {
      locationId,
      purchasedOn: p.purchased_on ?? (await todayIn(op.client, locationId)),
      ...(vendorId ? { vendorId } : {}),
      ...(currency ? { currency } : {}),
      ...(price ? { total: lineTotal(price, quantity) } : {}),
      ...(p.notes ? { notes: p.notes } : {}),
      lines: [
        {
          description: p.on_receipt ?? thing.name,
          quantity,
          ...(price ? { unitPrice: price } : {}),
          thingId,
        },
      ],
    });
    return made.id;
  }
  const { rows: found } = await op.client.query<{
    id: string;
    row_version: number;
    currency: string | null;
  }>(
    `SELECT p.id, p.row_version, p.currency FROM public.purchase_lines pl
       JOIN public.purchases p ON p.id = pl.purchase_id WHERE pl.id = $1`,
    [thing.line],
  );
  const purchase = found[0];
  if (!purchase) throw invalid('Its purchase is kept in another location; change it there.');
  const lines = await lineRows(op.client, purchase.id);
  const body: PatchBody = {};
  if (p.purchased_on !== undefined) body.purchasedOn = p.purchased_on;
  if (vendorId !== undefined) body.vendorId = vendorId;
  if (p.notes !== undefined) body.notes = p.notes;
  if (p.currency !== undefined) body.currency = p.currency;
  else if (price && !purchase.currency) {
    const home = await homeCurrency();
    if (home) body.currency = home;
  }
  if (price !== undefined || p.on_receipt !== undefined) {
    body.lines = lines.map((l) =>
      l.id === thing.line
        ? {
            id: l.id,
            ...(price !== undefined ? { unitPrice: price } : {}),
            ...(p.on_receipt !== undefined ? { description: p.on_receipt } : {}),
          }
        : { id: l.id },
    );
    const mine = lines.find((l) => l.id === thing.line);
    if (price !== undefined && lines.length === 1 && mine)
      body.total = price === null ? null : lineTotal(price, Number(mine.quantity));
  }
  if (Object.keys(body).length > 0)
    await updatePurchase(ctx, purchase.id, purchase.row_version, body);
  return purchase.id;
}

export const moveThing: Handler<'move_thing'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const raw = input.to_place_id ?? input.to_container_id;
    if (!raw || (input.to_place_id && input.to_container_id)) {
      throw invalid('Give exactly one of to_place_id and to_container_id.');
    }
    const to = await targetIn(op.client, loc.id, raw);
    checkRack(input.rack_units, input.rack_at);
    const { moved } = await moveThings(
      op,
      { thingIds: [id], to, ...(input.quantity !== undefined ? { quantity: input.quantity } : {}) },
      op.ifMatch ?? null,
    );
    const movedId = moved[0] as string;
    // The move's undoable events, before the rack's own (one per entity: a move across
    // locations writes the same change in both, and either undoes it).
    const events = undoableEventIds(op.tx);
    // #547: into a rack at a unit, in the same transaction: the position sheet's own update
    // (updateThing, undoable `thing.update`) on the thing that moved, the split-off part when a
    // quantity moved. A refused unit refuses the whole call, so nothing moves. Its event is
    // listed beside the move's, so one Undo (the batch undo, newest first) reverses both.
    if (input.rack_units !== undefined || input.rack_at !== undefined) {
      const body: UpdateBody = {};
      if (input.rack_units !== undefined) body.rackUnits = input.rack_units;
      if (input.rack_at !== undefined) {
        body.rackAt = await rackAtStored(op, movedId, input.rack_at, input.rack_units);
      }
      const { row_version } = await liveThing(op.client, movedId);
      await updateThing(op, movedId, row_version, body).catch((err: unknown) => {
        throw rackRefusal(err);
      });
      const { rows } = await op.client.query<{ id: string }>(
        `SELECT id FROM public.audit_events
          WHERE request_id = $1 AND entity_type = 'thing' AND entity_id = $2
            AND action = 'thing.update' AND undoable_until IS NOT NULL
          ORDER BY id DESC LIMIT 1`,
        [op.requestId, movedId],
      );
      if (rows[0]) events.push(rows[0].id);
    }
    return {
      data: {
        ...(await writeResult(op, 'thing', movedId)),
        ...(events.length > 1 ? { audit_event_ids: events } : {}),
        thing: await thingRef(op, movedId),
        ...(movedId !== id ? { split_from: id } : {}),
      },
    };
  },
};

export const markSeenTool: Handler<'mark_seen'> = {
  action: 'things.mark-seen',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const { lastSeenAt } = await markSeen(op, id);
    return {
      data: {
        ...(await writeResult(op, 'thing', id)),
        thing: await thingRef(op, id),
        last_seen_at: lastSeenAt,
      },
    };
  },
};

/**
 * change_lifecycle: POST /things/:id/lifecycle's own operation, so the role, the money gate (an
 * ended price where money is hidden is `module_off`), the row's version and the undoable
 * `thing.lifecycle` event are the route's. Back in use (`in_use`) clears the ended details, so
 * one sent with it is refused rather than dropped.
 */
export const changeLifecycleTool: Handler<'change_lifecycle'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const ended = (['ended_on', 'ended_to', 'ended_notes', 'ended_price'] as const).filter(
      (k) => input[k] !== undefined,
    );
    if (input.lifecycle === 'in_use' && ended.length > 0) {
      throw invalid(`Leave out ${ended.join(', ')}: back in use clears the ended details.`);
    }
    // The shared money schema takes a minus; the route's amount doesn't, nor does the database.
    if (input.ended_price?.amount.startsWith('-')) {
      throw invalid('ended_price.amount is 0 or more.');
    }
    const body: LifecycleBody = { lifecycle: input.lifecycle };
    if (input.ended_on !== undefined) body.endedOn = input.ended_on;
    if (input.ended_to !== undefined) body.endedTo = input.ended_to;
    if (input.ended_notes !== undefined) body.endedNotes = input.ended_notes;
    if (input.ended_price !== undefined) {
      body.endedPrice = input.ended_price.amount;
      body.endedCurrency = input.ended_price.currency;
    }
    const expected = op.ifMatch ?? (await liveThing(op.client, id)).row_version;
    await setLifecycle(op, id, expected, body);
    return {
      data: {
        ...(await writeResult(op, 'thing', id)),
        thing: await thingRef(op, id),
        lifecycle: input.lifecycle,
      },
    };
  },
};

export const createPlaceTool: Handler<'create_place'> = {
  action: 'things.edit',
  subjectLocation: (client, input) => locationOfRef(client, input.parent_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    const parentId = input.parent_id ? await placeIn(op.client, loc.id, input.parent_id) : null;
    if (input.template !== undefined && (input.width_cm ?? input.length_cm) !== undefined) {
      throw invalid('Check width_cm and length_cm: only a room has a size, not furniture.');
    }
    if (input.template !== undefined) {
      // #238: furniture and its compartments, as the app's "Furniture with compartments" makes
      // them, with its one undoable event.
      // #432: a built-in key, an id, or one of the account's templates by name (a name two
      // share is refused with their ids, so the caller asks which).
      const template = await templateRefOf(op, loc.id, input.template);
      const body = FromTemplateBody.safeParse({
        template,
        name: input.name,
        parentId,
        ...(input.orientation ? { orientation: input.orientation } : {}),
        ...(input.count !== undefined ? { count: input.count } : {}),
        ...(input.units !== undefined ? { units: input.units } : {}),
        ...(input.numbering !== undefined ? { numbering: input.numbering } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.code_pattern !== undefined ? { codePattern: input.code_pattern } : {}),
      });
      if (!body.success) {
        throw invalid(
          `Check template: one of ${[...BUILTIN_PLACE_TEMPLATE_KEYS, ...BUILTIN_RACK_TEMPLATE_KEYS].join(', ')}, or a template's id or name; and code_pattern's placeholders.`,
        );
      }
      const made = await createFromTemplate(op, loc.id, body.data);
      return {
        data: {
          ...(await writeResult(op, 'place', made.place.id)),
          place: await placeRefOf(op.client, made.place.id),
          compartments: made.compartments.length,
        },
      };
    }
    // #372: a room's real size goes on the map with it, as the app's Add a room does.
    if ((input.width_cm === undefined) !== (input.length_cm === undefined)) {
      throw invalid('Check width_cm and length_cm: give both, or neither.');
    }
    const map =
      input.width_cm !== undefined && input.length_cm !== undefined
        ? { w: input.width_cm, d: input.length_cm }
        : undefined;
    const created = await createPlace(
      op,
      loc.id,
      { name: input.name, kindKey: input.kind ?? DEFAULT_PLACE_KIND, parentId, map },
      { undoable: true },
    );
    return {
      data: {
        ...(await writeResult(op, 'place', created.id)),
        place: await placeRefOf(op.client, created.id),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// attach_link (D63): no file over MCP; a link into Kept where the person adds it themself.
// ---------------------------------------------------------------------------------------------

/**
 * Where a person adds a photo or document to a thing or place: the thing's Paperwork tab
 * (routes/_app/t.$id.tsx `tab`), the place's page. A place's photo (#435) opens the page on its
 * cover's sheet (`?cover=add`: camera, gallery, or one of its photos), since a place's photo is its
 * cover. The web has no capture target for "attach to this thing" yet (the plan's
 * `/capture?attach=`; capture's `into` means "capture new things into this box"); when T19/T21
 * add one, it changes here only.
 */
export function attachPath(
  subject: { type: 'thing' | 'place'; id: string; short_code: string | null },
  role?: string,
) {
  if (subject.type === 'thing') return `${thingPath(subject)}?tab=paperwork`;
  return role === 'photo' ? `${placePath(subject)}?cover=add` : placePath(subject);
}

export const attachLink: Handler<'attach_link'> = {
  action: 'attachments.add',
  subjectLocation: (client, input) => locationOfRef(client, input.subject_id),
  run: async (op, input) => {
    const loc = locationOf(op);
    if (input.subject_type === 'thing') {
      const id = await thingIn(op.client, loc.id, input.subject_id);
      const ref = await thingRef(op, id);
      return {
        data: { url: op.link(attachPath({ type: 'thing', id, short_code: ref.short_code })) },
      };
    }
    const id = await placeIn(op.client, loc.id, input.subject_id);
    const ref = await placeRefOf(op.client, id);
    return {
      data: {
        url: op.link(attachPath({ type: 'place', id, short_code: ref.short_code }, input.role)),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// log_reading: step 2's readings operation, as the sync op logs one (D112): a misfit is kept
// for review in the Inbox, never refused and never silently accepted.
// ---------------------------------------------------------------------------------------------

type MeterRow = { id: string; location_id: string; unit: string };

async function meterOf(
  op: Op,
  locationId: string,
  input: { thing_id?: string | undefined; meter_id?: string | undefined },
): Promise<MeterRow> {
  if (input.meter_id) {
    const { rows } = await op.client.query<MeterRow>(
      'SELECT id, location_id, unit FROM public.meters WHERE id = $1',
      [input.meter_id.toLowerCase()],
    );
    const m = rows[0];
    if (!m || m.location_id !== locationId) throw notFound();
    return m;
  }
  if (!input.thing_id) throw invalid('Give thing_id or meter_id.');
  const thingId = await thingIn(op.client, locationId, input.thing_id);
  const { rows } = await op.client.query<MeterRow>(
    `SELECT id, location_id, unit FROM public.meters
      WHERE thing_id = $1 ORDER BY created_at, id`,
    [thingId],
  );
  if (rows.length === 0) throw invalid('This thing has no meter.');
  if (rows.length > 1) {
    throw invalid(`It has ${rows.length} meters; pass meter_id (get_thing lists them).`);
  }
  return rows[0] as MeterRow;
}

export const logReading: Handler<'log_reading'> = {
  action: 'logs.add',
  subjectLocation: async (client, input) => {
    if (input.meter_id) {
      const { rows } = await client.query<{ location_id: string }>(
        'SELECT location_id FROM public.meters WHERE id = $1',
        [input.meter_id.toLowerCase()],
      );
      return rows[0]?.location_id ?? null;
    }
    return locationOfRef(client, input.thing_id);
  },
  run: async (op, input) => {
    const loc = locationOf(op);
    const meter = await meterOf(op, loc.id, input);
    const res = await createReading(
      op,
      meter.id,
      { value: String(input.value), takenAt: input.taken_at ?? new Date().toISOString() },
      'manual',
      { via: 'op', undoable: true },
    );
    return {
      data: {
        ...(await writeResult(op, 'meter_reading', res.reading.id)),
        reading: {
          id: res.reading.id,
          meter_id: meter.id,
          value: Number(res.reading.value),
          unit: meter.unit,
          taken_at: res.reading.takenAt,
        },
        to_inbox: res.state === 'needs_review',
      },
    };
  },
};
