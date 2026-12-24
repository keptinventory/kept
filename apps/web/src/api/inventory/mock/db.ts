/**
 * The inventory half of the mock server's state, and the helpers every area handler shares:
 * serialising a stored thing into a `ThingRow`/`ThingView` (paths and derived states computed
 * the way the server does), pagination over `next_cursor`, If-Match checks with the D156 412
 * body, and a small Arabic-aware fold for search. Test and demo data only.
 */
import {
  asItStands,
  type CompartmentsProblem,
  canTurn,
  compartmentInside,
  compartmentOf,
  cubeShelfOutside,
  type FurnitureLayout,
  gearAtUnit,
  gridOf,
  isAuditAction,
  naturalCompare,
  parseRackAddress,
  type RackLayout,
  rackFitOf,
  rackOfShape,
  type StoredCell,
  type StoredRackPosition,
} from '@kept/shared';
import type { LocationDetail } from '../../types';
import type {
  AccountSummary,
  AttachmentView,
  BoxNode,
  Brand,
  Currency,
  DerivedState,
  FileView,
  Hint,
  HistoryEvent,
  Page,
  PathStep,
  Person,
  PlaceKindNode,
  PlaceNode,
  PlaceView,
  PurchaseView,
  Reading,
  SavedView,
  SavedViewPrefs,
  Tag,
  ThingRow,
  ThingView,
  TypeDetail,
  Vendor,
} from '../types';

export type StoredPlace = Omit<
  PlaceView,
  | 'path'
  | 'counts'
  | 'attachments'
  | 'labelPrinted'
  | 'childOrder'
  | 'furniture'
  | 'addCompartments'
  | 'rack'
  | 'drawnAsRack'
> & {
  /** A rack (#373): its units, numbering and mount. */
  rackLayout?: RackLayout;
  /** #484: the shape the map draws it as (the map mock keeps it in step when a map is saved). */
  mapModel?: string | null;
  /** A label of it was confirmed printed (the labels mock sets it). */
  labelPrinted?: boolean;
  /** Furniture made from a place template (#238): its layout as it stands, and its patterns. */
  layout?: FurnitureLayout & {
    compartmentName: string | null;
    codePattern: string | null;
    /** #432: the account's template it was made from. */
    templateId?: string;
  };
  /** A compartment of furniture: where it sits (packages/shared compartments.ts). */
  cell?: StoredCell;
  /** Its own codes (the furniture mock keeps them; the codes mock has its own). */
  ownCodes?: string[];
  sort: number;
  /** Absent: A to Z. */
  childOrder?: PlaceView['childOrder'];
  deletedAt: string | null;
  trashBatchId: string | null;
  deletedBy: string | null;
};

/** A thing as the mock stores it: the view's own fields; `path` and counts are computed. */
export type StoredThing = Omit<
  ThingView,
  'path' | 'derivedState' | 'contentsCount' | 'links' | 'labelPrinted' | 'rack'
> & {
  /** Where it is mounted in a rack (#373), and the rack it was given in. */
  rackAt?: StoredRackPosition | null;
  /** A label of it was confirmed printed or claimed (the labels mock sets it). */
  labelPrinted?: boolean;
  links: { id: string; kind: ThingView['links'][number]['kind']; toThingId: string }[];
  deletedAt: string | null;
  trashBatchId: string | null;
  deletedBy: string | null;
  /** Merged into another thing (D36, T15's `things.merged_into_id`): its history is that one's too. */
  mergedIntoId?: string | null;
};

export type InventoryState = {
  accounts: AccountSummary[];
  /** Which owner account each location belongs to. */
  accountOf: Record<string, string>;
  types: TypeDetail[];
  placeKinds: Record<string, PlaceKindNode[]>;
  brands: Brand[];
  vendors: Vendor[];
  people: Person[];
  tags: Tag[];
  currencies: Currency[];
  places: StoredPlace[];
  things: StoredThing[];
  purchases: PurchaseView[];
  readings: Record<string, Reading[]>;
  files: Record<string, FileView>;
  attachments: (AttachmentView & { locationId: string })[];
  /** A file's text (a PDF's text layer, or a receipt's), by file id: document search. */
  fileText?: Record<string, string>;
  savedViews: SavedView[];
  /** Your default and pinned views, per list (D205). */
  savedViewPrefs: Record<string, SavedViewPrefs>;
  events: HistoryEvent[];
  hints: Hint[];
  /** The places you folded in each location's outline (#358), by location id. */
  placeFolds?: Record<string, string[]>;
  checklistDismissed: boolean;
  secrets: Record<string, string>;
  /**
   * Step 4's part of a thing and of an attachment, installed by api/household/mock when the mock
   * server is built (absent in a bare inventory state): the derived states lent, borrowed and in
   * repair, the view's loan line, repair vendor and current value, and the attachment subjects a
   * warranty, a claim and a loan add.
   */
  step4?: Step4Hooks;
};

export type Step4Hooks = {
  derived: (t: StoredThing) => DerivedState[];
  view: (t: StoredThing) => Pick<ThingView, 'currentValue' | 'repairAt' | 'loanLine'>;
  /** Files an attachment on a warranty, claim or loan; false when its subject isn't one. */
  attach: (a: AttachmentView) => boolean;
  /** Takes an attachment off its warranty, claim or loan; false when it wasn't on one. */
  detach: (a: AttachmentView) => boolean;
};

// ----- ids and time ----------------------------------------------------------------------------

let seq = 0;
/** A fresh UUIDv7-shaped id for rows the mock creates. */
export function newId(): string {
  seq += 1;
  return `01926f00-0000-7000-8000-${(0x9000000000 + seq).toString(16).padStart(12, '0')}`;
}
export const now = () => new Date().toISOString();

// ----- paths and rows --------------------------------------------------------------------------

export function livePlace(inv: InventoryState, id: string | null): StoredPlace | undefined {
  return inv.places.find((p) => p.id === id && !p.deletedAt);
}
export function liveThing(inv: InventoryState, id: string | null): StoredThing | undefined {
  return inv.things.find((t) => t.id === id && !t.deletedAt);
}

/** The place chain from the root down to (and including) `placeId`. */
export function placePath(inv: InventoryState, placeId: string | null): PathStep[] {
  const out: PathStep[] = [];
  let cur = inv.places.find((p) => p.id === placeId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift({
      id: cur.id,
      name: cur.name,
      kind: 'place',
      isUnplaced: cur.isUnplaced,
      shortCode: cur.shortCode,
    });
    cur = inv.places.find((p) => p.id === cur?.parentId);
  }
  return out;
}

/** Where a thing is: its place chain, then any containers, outermost first (not the thing). */
export function thingPath(inv: InventoryState, t: StoredThing): PathStep[] {
  const containers: PathStep[] = [];
  let cur: StoredThing | undefined = t;
  const seen = new Set<string>();
  while (cur?.containerId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const box = inv.things.find((x) => x.id === cur?.containerId);
    if (!box) break;
    // '' for a box with no name yet, as the server's paths have it.
    containers.unshift({
      id: box.id,
      name: box.name ?? '',
      kind: 'container',
      isUnplaced: false,
    });
    cur = box;
  }
  return [...placePath(inv, cur?.placeId ?? null), ...containers];
}

/** Step 2's states, then step 4's (lent, borrowed, in repair) when the household mock is in. */
export function derivedStateOf(t: StoredThing, inv?: InventoryState): DerivedState[] {
  const out: DerivedState[] = [];
  if (t.locationUncertain) out.push('uncertain');
  if (t.reviewState === 'draft') out.push('draft');
  if (t.lifecycle !== 'in_use') out.push('ended');
  if (inv?.step4) out.push(...inv.step4.derived(t));
  return out;
}

export function contentsOf(inv: InventoryState, id: string): StoredThing[] {
  return inv.things.filter((t) => t.containerId === id && !t.deletedAt);
}

export function rowOf(inv: InventoryState, t: StoredThing): ThingRow {
  const box = t.containerId ? inv.things.find((x) => x.id === t.containerId) : undefined;
  return {
    id: t.id,
    locationId: t.locationId,
    shortCode: t.shortCode,
    labelPrinted: t.labelPrinted === true,
    name: t.name,
    type: t.type,
    quantity: t.quantity,
    lifecycle: t.lifecycle,
    derivedState: derivedStateOf(t, inv),
    path: thingPath(inv, t),
    containerThumbUrl: box?.thumbUrl ?? null,
    thumbUrl: t.thumbUrl,
    lastSeenAt: t.lastSeenAt,
    isContainer: t.isContainer || contentsOf(inv, t.id).length > 0,
    tags: tagsOf(inv, t),
  };
}

/** A thing's tags as the server sends them: the tags' current names and colours, A to Z. */
export function tagsOf(inv: InventoryState, t: StoredThing): ThingRow['tags'] {
  return t.tags
    .map((g) => inv.tags.find((x) => x.id === g.id) ?? g)
    .map((g) => ({ id: g.id, name: g.name, colour: g.colour }))
    .sort(
      (a, b) =>
        a.name.toLocaleLowerCase().localeCompare(b.name.toLocaleLowerCase()) ||
        (a.id < b.id ? -1 : 1),
    );
}

/** A thing's brand with its logo's flag and version, as the server sends it (#556). */
function brandOf(inv: InventoryState, ref: ThingView['brand']): ThingView['brand'] {
  if (!ref) return null;
  const b = inv.brands.find((x) => x.id === ref.id);
  if (b?.hasLogo === undefined && b?.logoVersion === undefined) return ref;
  return { ...ref, hasLogo: !!b?.logoVersion, logoVersion: b?.logoVersion ?? null };
}

export function viewOf(inv: InventoryState, t: StoredThing): ThingView {
  const { deletedAt: _d, trashBatchId: _b, deletedBy: _by, links, rackAt: _r, ...own } = t;
  const contents = contentsOf(inv, t.id);
  const rackPlace = t.placeId && !t.containerId ? livePlace(inv, t.placeId) : undefined;
  return {
    ...own,
    rackUnits: t.rackUnits ?? null,
    rack: rackPlace?.rackLayout
      ? {
          id: rackPlace.id,
          name: rackPlace.name,
          units: rackPlace.rackLayout.units,
          numbering: rackPlace.rackLayout.numbering,
          at: rackAtOf(t),
          // #484: as the server answers it.
          fit: rackFitOf(t.size?.outside, rackPlace.rackLayout.width, rackPlace.size?.inside),
        }
      : null,
    size: t.size ?? null,
    archivedLabels: archivedLabelsOf(inv, t.archivedCustom),
    ...rowOf(inv, t),
    brand: brandOf(inv, t.brand),
    isContainer: t.isContainer || contents.length > 0,
    contentsCount: contents.length,
    links: links.flatMap((l) => {
      const other = inv.things.find((x) => x.id === l.toThingId);
      return other
        ? [{ id: l.id, kind: l.kind, direction: 'from' as const, thing: rowOf(inv, other) }]
        : [];
    }),
    ...inv.step4?.view(t),
  };
}

/**
 * Each archived value's name, as the server gives it (#709, things/view.ts): the one name every
 * type's field of that key carries (a label, or a built-in's key to translate), else none.
 */
function archivedLabelsOf(
  inv: InventoryState,
  archived: Record<string, unknown>,
): NonNullable<ThingView['archivedLabels']> {
  const out: NonNullable<ThingView['archivedLabels']> = {};
  for (const key of Object.keys(archived)) {
    const names = new Set(
      inv.types.flatMap((x) => x.fields.filter((f) => f.key === key).map((f) => f.label)),
    );
    const [only] = names;
    out[key] =
      names.size !== 1
        ? { label: null, labelKey: null }
        : only
          ? { label: only, labelKey: null }
          : { label: null, labelKey: key };
  }
  return out;
}

/** A place's photos in their order (#435), as the server orders them: by sort. */
export function placePhotosOf(inv: InventoryState, placeId: string) {
  return inv.attachments
    .filter((a) => 'placeId' in a.subject && a.subject.placeId === placeId && a.role === 'photo')
    .sort((a, b) => a.sort - b.sort);
}

/** A place's cover (#435): its first photo with a thumbnail (places/cover-sql.ts). */
export const placeCoverOf = (inv: InventoryState, placeId: string) =>
  placePhotosOf(inv, placeId).find((a) => a.file?.thumbUrl) ?? null;

/** Its kind's icon where the kind is the account's own (the server's places/kind-icon-sql.ts). */
export const kindIconOf = (inv: InventoryState, p: StoredPlace): string | null =>
  inv.placeKinds[inv.accountOf[p.locationId] ?? '']?.find(
    (k) => k.key === p.kindKey && k.ownerAccountId !== null,
  )?.icon ?? null;

export function placeNodeOf(inv: InventoryState, p: StoredPlace): PlaceNode {
  return {
    id: p.id,
    parentId: p.parentId,
    name: p.name,
    kindKey: p.kindKey,
    icon: p.icon,
    kindIcon: kindIconOf(inv, p),
    sort: p.sort,
    isUnplaced: p.isUnplaced,
    shortCode: p.shortCode,
    thingCount: inv.things.filter((t) => t.placeId === p.id && !t.deletedAt).length,
    childCount: inv.places.filter((c) => c.parentId === p.id && !c.deletedAt).length,
    createdAt: '',
    boxCount: boxesIn(inv, p.id).length,
    childOrder: p.childOrder ?? 'name',
    ...placeThumbOf(inv, p),
  };
}

/** A place's thumbnail (#435): its cover, else (#432) its template's picture, marked. */
export function placeThumbOf(
  inv: InventoryState,
  p: StoredPlace,
): { thumbUrl: string | null; thumbFromTemplate?: true } {
  const cover = placeCoverOf(inv, p.id)?.file?.thumbUrl ?? null;
  if (cover) return { thumbUrl: cover };
  const picture = placeholderOf(inv, p);
  return picture?.thumbUrl
    ? { thumbUrl: picture.thumbUrl, thumbFromTemplate: true }
    : { thumbUrl: null };
}

/** The live boxes directly in a place, A to Z, as the server's tree has them. */
function boxesIn(inv: InventoryState, placeId: string) {
  return inv.things
    .filter(
      (t) =>
        t.placeId === placeId &&
        !t.containerId &&
        !t.deletedAt &&
        (t.isContainer || contentsOf(inv, t.id).length > 0),
    )
    .sort(
      (a, b) =>
        naturalCompare((a.name ?? '').toLowerCase(), (b.name ?? '').toLowerCase()) ||
        (a.id < b.id ? -1 : 1),
    );
}

/** The tree's box leaves of a location: at most 50 per place. */
export function boxNodesOf(inv: InventoryState, locationId: string): BoxNode[] {
  return inv.places
    .filter((p) => p.locationId === locationId && !p.deletedAt)
    .flatMap((p) =>
      boxesIn(inv, p.id)
        .slice(0, 50)
        .map((t) => ({
          id: t.id,
          placeId: p.id,
          name: t.name,
          icon: null,
          shortCode: t.shortCode,
          contentCount: contentsOf(inv, t.id).filter((c) => !c.deletedAt).length,
        })),
    );
}

/** #432: how the mock finds a template's picture (set by the place templates' routes, which
 * this module can't import). */
export const templatePlaceholders = new WeakMap<
  InventoryState,
  (templateId: string) => PlaceView['templatePicture']
>();

export function placeViewOf(inv: InventoryState, p: StoredPlace): PlaceView {
  const {
    deletedAt: _d,
    trashBatchId: _b,
    deletedBy: _by,
    sort: _s,
    layout: _l,
    cell: _c,
    ownCodes: _o,
    rackLayout: _r,
    mapModel: _m,
    ...own
  } = p;
  const node = placeNodeOf(inv, p);
  return {
    ...own,
    kindIcon: node.kindIcon ?? null,
    labelPrinted: p.labelPrinted === true,
    childOrder: p.childOrder ?? 'name',
    path: placePath(inv, p.id),
    counts: { places: node.childCount, things: node.thingCount },
    attachments: inv.attachments
      .filter((a) => 'placeId' in a.subject && a.subject.placeId === p.id)
      .sort((a, b) => a.sort - b.sort),
    coverId: placeCoverOf(inv, p.id)?.id ?? null,
    furniture: furnitureOf(inv, p),
    addCompartments: addCompartmentsOf(inv, p),
    rack: rackOf(inv, p),
    size: p.size ?? null,
    inside: insideOf(inv, p),
    // #484: drawn as a rack shape, not set up yet (templates/rack-setup.ts drawnAsRack).
    drawnAsRack: p.rackLayout || p.layout || p.cell ? null : rackOfShape(p.mapModel),
    templatePicture: placeholderOf(inv, p),
  };
}

/** The sentences the server refuses Add compartments with (apps/server/src/templates/
 * furniture-view.ts ADD_COMPARTMENTS_PROBLEMS), word for word. */
export const ADD_COMPARTMENTS_PROBLEMS = {
  unplaced: 'The Unplaced area can’t take compartments: it is where things wait for a place.',
  floor: 'A floor can’t take compartments: add a room or a piece of furniture to it instead.',
  room: 'A room can’t take compartments: if this is furniture, change its kind first.',
  rack: 'This place is a rack: it has units, not compartments.',
  furniture: 'This place already has compartments: change its layout instead.',
  compartment:
    'A compartment can’t have compartments of its own: add them to the furniture or to a place inside it.',
  holdsCompartments:
    'This place holds compartments of another piece of furniture: move them out first.',
} as const;

/** Where the codes mock keeps a place's own codes (it registers itself; the furniture mock keeps
 * `ownCodes` on the place). */
export const placeOwnCodes = new WeakMap<InventoryState, (placeId: string) => string[]>();

/**
 * Whether a place can be made into furniture (#436), by the server's seven rules in the server's
 * order (templates/furniture-view.ts addCompartmentsOffer): not the Unplaced area, not a floor or
 * a room, not a rack or furniture (judged on the raw layout), not a compartment of furniture, not a place
 * holding another furniture's compartments. `parentCode` is its first own code, `{parent}`.
 */
export function addCompartmentsOffer(
  inv: InventoryState,
  p: StoredPlace,
):
  | { ok: true; parentCode: string | null }
  | { ok: false; problem: string; key: CompartmentsProblem } {
  const no = (k: keyof typeof ADD_COMPARTMENTS_PROBLEMS, key: CompartmentsProblem) =>
    ({ ok: false, problem: ADD_COMPARTMENTS_PROBLEMS[k], key }) as const;
  if (p.isUnplaced) return no('unplaced', 'unplaced');
  if (p.kindKey === 'floor') return no('floor', 'floor');
  if (p.kindKey === 'room') return no('room', 'room');
  if (p.rackLayout) return no('rack', 'rack');
  if (p.layout) return no('furniture', 'furniture');
  const parent = p.cell ? inv.places.find((x) => x.id === p.parentId) : undefined;
  if (parent?.layout) return no('compartment', 'compartment');
  if (inv.places.some((x) => x.parentId === p.id && !x.deletedAt && x.cell)) {
    return no('holdsCompartments', 'holds_compartments');
  }
  const codes = [...(placeOwnCodes.get(inv)?.(p.id) ?? []), ...(p.ownCodes ?? [])].sort();
  return { ok: true, parentCode: codes[0] ?? null };
}

function addCompartmentsOf(inv: InventoryState, p: StoredPlace): PlaceView['addCompartments'] {
  const offer = addCompartmentsOffer(inv, p);
  return offer.ok ? { parentCode: offer.parentCode } : null;
}

/** A place's inside (#484), as the server works it out (apps/server/src/places/sizes.ts): its
 * own, else, for a compartment, its furniture's outside shared out; a grid with no size is the
 * cube shelf the map draws for it. */
function insideOf(inv: InventoryState, p: StoredPlace): PlaceView['inside'] {
  const own = p.size?.inside;
  if (own) return { box: own, from: 'own', furniture: null };
  const f = p.cell && p.parentId ? inv.places.find((x) => x.id === p.parentId) : undefined;
  if (!f?.layout || !p.cell) return null;
  const grid = asItStands(f.layout, f.layout.orientation);
  const outside =
    f.size?.outside ??
    (f.layout.kind === 'grid' ? cubeShelfOutside(grid.columns, grid.rows) : null);
  if (!outside) return null;
  const box = compartmentInside(f.layout, outside, {
    row: p.cell.row,
    ...(p.cell.rows ? { rows: p.cell.rows } : {}),
    ...(p.cell.cols ? { cols: p.cell.cols } : {}),
  });
  return box ? { box, from: 'furniture', furniture: { id: f.id, name: f.name } } : null;
}

/** The template's picture on furniture made from it, while the furniture has no photo (#432). */
function placeholderOf(inv: InventoryState, p: StoredPlace): PlaceView['templatePicture'] {
  const templateId = p.layout?.templateId;
  if (!templateId) return null;
  // Only while it has no cover of its own (#435's rule): a real photo always wins.
  if (placeCoverOf(inv, p.id)) return null;
  return templatePlaceholders.get(inv)?.(templateId) ?? null;
}

/** A rack's gear as the server's place view has it (#373), or null. */
export function rackOf(inv: InventoryState, p: StoredPlace): PlaceView['rack'] {
  if (!p.rackLayout) return null;
  const { kind: _k, ...shape } = p.rackLayout;
  return {
    ...shape,
    gear: inv.things
      .filter((t) => t.placeId === p.id && !t.containerId && !t.deletedAt)
      .map((t) => ({
        id: t.id,
        name: t.name ?? '',
        shortCode: t.shortCode,
        units: t.rackUnits ?? null,
        at: rackAtOf(t),
        size: t.size?.outside ?? null,
        fit: rackFitOf(t.size?.outside, shape.width, p.size?.inside),
        rowVersion: t.rowVersion,
      })),
    inside: p.size?.inside ?? null,
  };
}

/**
 * A unit's address (#484) as the server reads it (templates/rack-address.ts): every rack with that
 * own code among the places `visible` (codes are unique per location, not across them), each with
 * the gear in the unit (the front first).
 */
export function rackAddressOf(
  inv: InventoryState,
  text: string,
  visible: (locationId: string) => boolean,
): { rack: StoredPlace; unit: number; gearId: string | null }[] {
  const address = parseRackAddress(text);
  if (!address) return [];
  return inv.places.flatMap((rack) => {
    const layout = rack.rackLayout;
    if (
      !layout ||
      rack.deletedAt ||
      !visible(rack.locationId) ||
      !(rack.ownCodes ?? []).includes(address.code) ||
      address.unit > layout.units
    )
      return [];
    const gear = inv.things
      .filter((t) => t.placeId === rack.id && !t.containerId && !t.deletedAt)
      .map((t) => ({ id: t.id, units: t.rackUnits ?? null, at: rackAtOf(t) }));
    return [{ rack, unit: address.unit, gearId: gearAtUnit(layout, gear, address.unit) }];
  });
}

/** A thing's position, while it is in the rack it was given in. */
export function rackAtOf(t: StoredThing) {
  const at = t.rackAt;
  return at && at.rackId === t.placeId && !t.containerId
    ? { u: at.u, face: at.face, full: at.full }
    : null;
}

/** Furniture's compartments as the server's place view has them (#238), or null. */
export function furnitureOf(inv: InventoryState, p: StoredPlace): PlaceView['furniture'] {
  if (!p.layout) return null;
  const grid = gridOf(p.layout);
  const compartments = compartmentsOf(inv, p.id, grid).map(({ place, c }) => ({
    id: c.id,
    name: c.name,
    n: c.n,
    row: c.row,
    col: c.col,
    rows: c.rows,
    cols: c.cols,
    shortCode: place.shortCode,
    code: c.codes[0] ?? null,
    things: inv.things.filter((t) => t.placeId === c.id && !t.deletedAt).length,
    places: inv.places.filter((x) => x.parentId === c.id && !x.deletedAt).length,
  }));
  const { compartmentName, codePattern, orientation, templateId: _t, ...size } = p.layout;
  return {
    layout: { ...size, orientation },
    columns: grid.columns,
    rows: grid.rows,
    canTurn: canTurn(p.layout),
    compartmentName,
    codePattern,
    compartments: compartments.sort((a, b) => a.n - b.n),
    trashed: compartmentsOf(inv, p.id, grid, true).map(({ c }) => ({
      id: c.id,
      n: Math.max(c.n, ...c.parts.map((x) => x.n)),
    })),
  };
}

/** Furniture's live compartments (or, `trashed`, those in the trash on their own, whose cells are
 * holes), with the rules' view of each. */
export function compartmentsOf(
  inv: InventoryState,
  furnitureId: string,
  grid: { columns: number; rows: number },
  trashed = false,
) {
  return inv.places
    .filter((k) => k.parentId === furnitureId && !!k.deletedAt === trashed && k.cell)
    .map((place) => ({
      place,
      c: compartmentOf(
        { id: place.id, name: place.name, cell: place.cell as StoredCell },
        grid,
        place.ownCodes ?? [],
        [],
      ),
    }));
}

// ----- lists -----------------------------------------------------------------------------------

/** `{items, next_cursor}` over an in-memory list. The cursor is an opaque offset. */
export function paginate<T>(items: T[], query: URLSearchParams, defaultLimit = 50): Page<T> {
  const limit = Math.min(Number(query.get('limit') ?? defaultLimit) || defaultLimit, 200);
  const start = Number(query.get('cursor') ?? 0) || 0;
  const slice = items.slice(start, start + limit);
  const more = start + limit < items.length;
  return { items: slice, next_cursor: more ? String(start + limit) : null };
}

/** A smaller stand-in for `kept.normalize` + the search prefix stripping (D42). */
export function fold(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .split(/\s+/)
    .map((w) => w.replace(/^[وبفك]?ال(\S{2,})$/u, '$1').replace(/^لل(\S{2,})$/u, '$1'))
    .join(' ')
    .trim();
}

/** Every word of `q` is a prefix of some word of `text` (after folding). */
export function matches(text: string, q: string): boolean {
  const words = fold(text).split(' ');
  return fold(q)
    .split(' ')
    .filter(Boolean)
    .every((w) => words.some((x) => x.startsWith(w)));
}

// ----- history summaries (the server's history/summary.ts) ----------------------------------

const SENTENCES: Record<string, (name: string) => string> = {
  'thing.create': (n) => `Added ${n}`,
  'thing.update': (n) => `Edited ${n}`,
  'thing.retype': (n) => `Changed the type of ${n}`,
  'thing.move': (n) => `Moved ${n}`,
  'thing.move.in': () => 'Moved in from another location',
  'thing.trash': (n) => `Trashed ${n}`,
  'thing.restore': (n) => `Restored ${n}`,
  'place.create': (n) => `Added ${n}`,
  'place.update': (n) => `Edited ${n}`,
  'place.move': (n) => `Moved ${n}`,
  'place.reorder': (n) => `Put the places in ${n} in a new order`,
  'thing.photo_order': (n) => `Put the photos of ${n} in a new order`,
  'place.photo_order': (n) => `Put the photos of ${n} in a new order`,
  'place.convert_to_container': (n) => `Turned ${n} into a box`,
  'place.trash': (n) => `Trashed ${n}`,
  undo: (n) => `Undid a change to ${n}`,
};

/**
 * `summaryKey`, `summaryParams` and the English `summary` of an event, as the server builds them
 * (`thing.lifecycle` also carries `lifecycle`; anything without a sentence is `event`).
 */
export function summaryOf(
  action: string,
  name: string,
  extra: Record<string, string> = {},
): { summaryKey: string; summaryParams: Record<string, string>; summary: string } {
  if (action === 'thing.lifecycle') {
    // The stored code, left out when the row shows no lifecycle change.
    const lifecycle = extra.lifecycle;
    return lifecycle
      ? {
          summaryKey: action,
          summaryParams: { name, lifecycle },
          summary: `Marked ${name} as ${lifecycle.replaceAll('_', ' ')}`,
        }
      : { summaryKey: action, summaryParams: { name }, summary: `Changed the status of ${name}` };
  }
  const sentence = SENTENCES[action];
  // #140: every action the server writes has a key of its own; `event` is for unknown ones.
  if (!sentence)
    return isAuditAction(action)
      ? { summaryKey: action, summaryParams: { name }, summary: action.replace('.', ' ') }
      : { summaryKey: 'event', summaryParams: { action }, summary: action.replace('.', ' ') };
  return {
    summaryKey: action,
    summaryParams: action === 'thing.move.in' ? {} : { name },
    summary: sentence(name),
  };
}

// ----- events written by the mock's own writes, and their undo (D150) --------------------------

const UNDO = new WeakMap<InventoryState, Map<string, () => void>>();

/**
 * Appends a history event for a write the mock just made. With `undo`, the event is undoable for
 * 7 days (the server's window) and `POST /audit/:eventId/undo` runs it once.
 */
export function recordEvent(
  inv: InventoryState,
  actor: { id: string; displayName: string },
  e: {
    action: string;
    entity: { type: 'thing' | 'place' | 'location'; id: string };
    locationId: string;
    name: string;
    diff?: HistoryEvent['diff'];
    undo?: () => void;
  },
): HistoryEvent {
  const event: HistoryEvent = {
    id: newId(),
    at: now(),
    location_id: e.locationId,
    action: e.action,
    actor: { type: 'user', id: actor.id, displayName: actor.displayName },
    entity: e.entity,
    root_thing_id: e.entity.type === 'thing' ? e.entity.id : null,
    diff: e.diff ?? null,
    undo_of: null,
    undoable_until: e.undo ? new Date(Date.now() + 7 * 86_400_000).toISOString() : null,
    ...summaryOf(e.action, e.name),
  };
  inv.events.push(event);
  if (e.undo) {
    const map = UNDO.get(inv) ?? new Map<string, () => void>();
    map.set(event.id, e.undo);
    UNDO.set(inv, map);
  }
  return event;
}

/** Runs an event's undo once; false when it has none, or it already ran. */
export function runUndo(inv: InventoryState, eventId: string): boolean {
  const fn = UNDO.get(inv)?.get(eventId);
  if (!fn) return false;
  UNDO.get(inv)?.delete(eventId);
  fn();
  return true;
}

// ----- versions (D156) -------------------------------------------------------------------------

/**
 * The server's If-Match rule: missing → 428-style precondition_failed; stale → 412 with the
 * fields that changed and who changed them. Returns the error body, or null when it matches.
 */
export function versionError(
  headers: Record<string, string>,
  row: { rowVersion: number },
  changed: string[] = [],
  changedBy = 'Alfred',
): { status: number; body: Record<string, unknown> } | null {
  const raw = headers['if-match'];
  if (raw === undefined)
    return {
      status: 428,
      body: {
        error: 'This changed since you opened it.',
        code: 'precondition_failed',
        hint: 'Send If-Match with the row_version you started from.',
      },
    };
  if (Number(raw) === row.rowVersion) return null;
  return {
    status: 412,
    body: {
      error: 'This changed since you opened it.',
      code: 'precondition_failed',
      hint: 'Reload to see the latest version.',
      conflicts: changed,
      row_version: row.rowVersion,
      changedBy: { displayName: changedBy },
    },
  };
}

/** The caller's role in a location, from the step-1 location list. */
export function roleIn(locations: LocationDetail[], locationId: string) {
  return locations.find((l) => l.id === locationId)?.role ?? null;
}

// ----- access (the server's RLS + can(), approximated from the step-1 location list) -----------

export type Access = {
  visible: (locationId: string) => boolean;
  /** Member and above (things.edit and friends). */
  canWrite: (locationId: string) => boolean;
  /** Owner or admin (registries, delete permanently, merge). */
  isAdmin: (locationId: string) => boolean;
  visibleIds: () => Set<string>;
};

export function accessOf(state: { locations: LocationDetail[] }): Access {
  const role = (id: string) => roleIn(state.locations, id);
  return {
    visible: (id) => role(id) !== null,
    canWrite: (id) => {
      const r = role(id);
      return r !== null && r !== 'viewer';
    },
    isAdmin: (id) => {
      const r = role(id);
      return r === 'owner' || r === 'admin';
    },
    visibleIds: () => new Set(state.locations.map((l) => l.id)),
  };
}

/** The key a list grouped by tag sorts a thing by (#209): its first tag A to Z, untagged last. */
export function tagGroupKey(inv: InventoryState, t: StoredThing): string {
  const first = tagsOf(inv, t)[0];
  return first ? `0${first.name.toLocaleLowerCase()} ${first.id}` : '1';
}
