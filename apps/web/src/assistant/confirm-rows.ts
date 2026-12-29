/**
 * A confirmation card's rows, drawn from each proposal's `args`, `before` and `refs` (D22, D179).
 * Never from model text: the verb and every field label are
 * Kept's own words (./confirm-card.tsx translates the keys here), and each value is the
 * argument the tool will run with, or the target's value when it was proposed. Ids are named
 * through `refs`, which the server looked up when it stored the proposal; values that came from
 * the model (a new thing's name, a person, a note) are user-level text, shown isolated.
 *
 * `add_thing` (D213: a spoken list) gives one row per item, each its own tick. A row shows every
 * field the thing will get: always where it goes (a place, a new place, or Unplaced) and its type
 * (the one Kept matched to the model's words, or "not set"), then the rest the model gave. Its
 * name, how many, where, type, colour and condition can be edited before confirming.
 */
import type { Condition, Proposal, ProposalRef } from '@kept/shared';

export type Val =
  | { t: 'text'; v: string }
  | { t: 'path'; v: string[]; isNew?: boolean }
  | { t: 'num'; v: number; unit?: string }
  | { t: 'date'; v: string }
  /** An instant shown as its day and time (a fill's taken_at, #746). */
  | { t: 'at'; v: string }
  | { t: 'money'; amount: string; currency: string }
  | { t: 'yes'; v: boolean }
  | { t: 'list'; v: string[] }
  /** D236: what a service line takes off a consumable's shelf; no name when Kept can't name it. */
  | { t: 'take'; n: number; name?: string }
  /** add_thing: the location's Unplaced, in Kept's own words. */
  | { t: 'unplaced' }
  /** add_thing: the type Kept matched (its id, the model's words for it). */
  | { t: 'type'; id: string; name: string }
  /** add_thing: no type; `word` is what the model said when Kept knows no such type. */
  | { t: 'notSet'; word?: string }
  | { t: 'condition'; v: Condition }
  /** update_place (#313): a place kind's key (a built-in one is named in the reader's words). */
  | { t: 'placeKind'; v: string }
  /** update_place: its own icon (`lucide:bed-double`), or null: back to its kind's. */
  | { t: 'icon'; v: string | null }
  /** update_place: how the places inside it are listed. */
  | { t: 'childOrder'; v: 'name' | 'custom' }
  /** update_place: one step up or down in its parent's Custom order. */
  | { t: 'step'; v: 'up' | 'down' }
  /** update_place (#238): furniture turned, its top to the right or left, renumbered or not. */
  | { t: 'turn'; v: 'right' | 'left'; renumber: boolean }
  /** update_place (#436): furniture's size, as it is (`before`) or will be: its kind, columns
   * and rows; after, where new ones go, whether it would take compartments out (refused: that is
   * done on the furniture's page), and Renumber or Keep the codes. */
  | {
      t: 'layout';
      kind?: 'grid' | 'levels' | 'drawers';
      rows?: number;
      columns?: number;
      /** Where new ones go: rows (bottom, top), columns (right, left), or both when both grow. */
      addAt?: { axis: 'rows' | 'cols' | 'both'; at: 'end' | 'start' };
      fewer?: boolean;
      renumber?: boolean;
    }
  /** update_place (#436): compartments added from a template, as the model sent it (a key, an id
   * or a name) and only what it gave; `has` marks a place that has compartments already (Kept
   * will refuse it, so the card holds Confirm back). */
  | {
      t: 'addCompartments';
      from: string;
      count?: number;
      orientation?: 'upright' | 'side';
      codePattern?: string | null;
      has?: boolean;
    }
  /** create_place (#372): the room's width and length on the map, in whole centimetres. */
  | { t: 'roomSize'; w: number; d: number }
  /** update_thing (#373): where gear is mounted in its rack (its lowest unit as the rack numbers
   * them, #499), or null: off its unit. */
  | { t: 'rack'; at: { u: number; face: 'front' | 'rear'; full: boolean } | null }
  /** update_place (#484): a rack's numbering, width (inches) and mount. */
  | { t: 'numbering'; v: 'bottom' | 'top' }
  | { t: 'rackWidth'; v: 19 | 10 }
  | { t: 'mount'; v: 'floor' | 'wall' }
  /** add_thing, update_thing, update_place (#484): the boxes of a real size the call sets, in
   * millimetres: a box it clears is null, one it leaves alone is absent. */
  | { t: 'realSize'; outside?: SizeBox | null; inside?: SizeBox | null };

type SizeBox = { w: number; d: number; h: number };

/** A tool's size (#484): its outside and inside, each `[w, d, h]` in millimetres, null to clear
 * one, as a row's value showing only what changes; undefined when the tool sent neither. */
function realSize(outside: unknown, inside: unknown): Val | undefined {
  if (outside === undefined && inside === undefined) return undefined;
  const box = (b: unknown): SizeBox | null | undefined => {
    if (b === null) return null;
    return Array.isArray(b) && b.length === 3 && b.every((n) => typeof n === 'number')
      ? { w: b[0] as number, d: b[1] as number, h: b[2] as number }
      : undefined;
  };
  const o = box(outside);
  const i = box(inside);
  return {
    t: 'realSize',
    ...(o !== undefined ? { outside: o } : {}),
    ...(i !== undefined ? { inside: i } : {}),
  };
}

export type FieldKey =
  | 'from'
  | 'to'
  | 'place'
  | 'under'
  | 'type'
  | 'brand'
  | 'model'
  | 'notes'
  | 'name'
  | 'aliases'
  | 'condition'
  | 'custom'
  | 'reading'
  | 'when'
  | 'person'
  | 'due'
  | 'kind'
  | 'icon'
  | 'endsOn'
  | 'term'
  | 'provider'
  | 'reference'
  | 'status'
  | 'vendor'
  | 'total'
  | 'lines'
  | 'amount'
  | 'cost'
  | 'full'
  | 'missedBefore'
  | 'value'
  | 'until'
  | 'delta'
  | 'quantity'
  | 'stock'
  | 'where'
  | 'serial'
  | 'barcode'
  | 'colour'
  | 'tags'
  | 'owner'
  | 'bought'
  | 'price'
  | 'shop'
  | 'onReceipt'
  | 'currency'
  | 'purchaseNotes'
  | 'expires'
  | 'keepAtLeast'
  | 'manual'
  | 'acquiredFrom'
  | 'order'
  | 'step'
  | 'turn'
  | 'layout'
  | 'addCompartments'
  | 'size'
  | 'places'
  | 'rack'
  | 'rackUnits'
  | 'numbering'
  | 'rackWidth'
  | 'mount'
  | 'realSize'
  | 'damaged'
  | 'takenBackBy';

export type Field = { key: FieldKey; before?: Val; after: Val };

export type Verb =
  | 'move'
  | 'add'
  | 'change'
  | 'seen'
  | 'newPlace'
  | 'attach'
  | 'reading'
  | 'lend'
  | 'return'
  | 'borrow'
  | 'complete'
  | 'snooze'
  | 'warranty'
  | 'claim'
  | 'claimUpdate'
  | 'service'
  | 'fuel'
  | 'stock'
  | 'box'
  | 'boxes'
  | 'other';

export type Target =
  | { kind: 'thing' | 'place'; id: string; name: string }
  /** A thing or place the write creates: the name it will get. */
  | { kind: 'new'; name: string };

export type CardRow = {
  /** The proposal's id, or `<id>#<item>` for one item of an `add_thing`. */
  key: string;
  proposalId: string;
  /** The item's index in `args.items` (add_thing only). */
  item?: number;
  tool: string;
  verb: Verb;
  target: Target | null;
  /** "2 of 3 ×": how many, and of how many when only some move (move_thing). */
  count?: { n: number; of?: number };
  fields: Field[];
  /** The location the write happens in, and the destination's when a move crosses into another. */
  location: { from: string; to?: string };
  /** The location the write runs in (its places are what an add row may pick). */
  locationId: string;
  /** add_thing items: what the person may edit before confirming (D213), as proposed. */
  editable?: Editable;
};

/** Where an add_thing item goes, as proposed. */
export type Where =
  | { kind: 'place'; id: string }
  /** A place the write makes (`new_place`). */
  | { kind: 'new' }
  | { kind: 'unplaced' };

export type Editable = {
  name: string;
  quantity: number;
  where: Where;
  typeId: string | null;
  colour: string;
  condition: Condition | null;
};

const CONDITION_VALUES: readonly string[] = ['new', 'good', 'fair', 'poor', 'broken'];

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v : undefined;
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** A ref's full path: where it is, then its own name. */
const fullPath = (ref: ProposalRef | undefined): string[] | undefined =>
  ref ? [...ref.path, ref.name] : undefined;

function money(v: unknown): Val | undefined {
  const m = rec(v);
  const amount = typeof m.amount === 'number' ? String(m.amount) : str(m.amount);
  const currency = str(m.currency);
  return amount && currency ? { t: 'money', amount, currency } : undefined;
}

export function rowsOf(p: Proposal): CardRow[] {
  const a = rec(p.args);
  const b = rec(p.before);
  const refs = p.refs ?? {};
  const ref = (id: unknown) => (typeof id === 'string' ? refs[id] : undefined);
  const target = (id: unknown): Target | null => {
    const r = ref(id);
    return r && typeof id === 'string' && (r.kind === 'thing' || r.kind === 'place')
      ? { kind: r.kind, id, name: r.name }
      : null;
  };
  const here = refs[p.locationId]?.name ?? '';
  const base = {
    key: p.id,
    proposalId: p.id,
    tool: p.tool,
    locationId: p.locationId,
    location: { from: here },
  };
  const fields: Field[] = [];
  const push = (key: FieldKey, after: Val | undefined, before?: Val) => {
    if (after) fields.push(before ? { key, after, before } : { key, after });
  };
  /** Gear in a rack (#373): its height and where it is mounted, from update_thing's fields or
   * move_thing's arguments (#547), so the card shows what the call sets (D179). */
  const pushRack = (src: Record<string, unknown>) => {
    if ('rack_units' in src) {
      const n = src.rack_units;
      push('rackUnits', typeof n === 'number' ? { t: 'text', v: `${n}U` } : { t: 'text', v: '' });
    }
    if ('rack_at' in src) {
      const at = rec(src.rack_at);
      push('rack', {
        t: 'rack',
        at:
          typeof at.u === 'number' && (at.face === 'front' || at.face === 'rear')
            ? { u: at.u, face: at.face, full: at.full !== false }
            : null,
      });
    }
  };
  const text = (v: unknown): Val | undefined => {
    const s = str(v);
    return s ? { t: 'text', v: s } : undefined;
  };
  const date = (v: unknown): Val | undefined => {
    const s = str(v);
    return s ? { t: 'date', v: s } : undefined;
  };
  const pathOf = (id: unknown): Val | undefined => {
    const path = fullPath(ref(id));
    return path ? { t: 'path', v: path } : undefined;
  };

  switch (p.tool) {
    case 'add_thing': {
      const items = Array.isArray(a.items) ? a.items.map(rec) : [];
      return items.map((item, i): CardRow => {
        const own: Field[] = [];
        const add = (key: FieldKey, after: Val | undefined) => {
          if (after) own.push({ key, after });
        };
        const np = rec(item.new_place);
        const newName = str(np.name);
        const placeId = str(item.place_id);
        let where: Where = { kind: 'unplaced' };
        if (newName) {
          const parent = fullPath(ref(np.parent_id)) ?? (here ? [here] : []);
          add('where', { t: 'path', v: [...parent, newName], isNew: true });
          where = { kind: 'new' };
        } else if (placeId && ref(placeId)) {
          add('where', pathOf(placeId));
          const r = ref(placeId);
          where = { kind: 'place', id: r?.id ?? placeId };
        } else add('where', { t: 'unplaced' });
        const typeWord = str(item.type);
        const matched = typeWord ? refs[`type:${typeWord}`] : undefined;
        const typeId =
          str(item.type_id) ?? (matched?.kind === 'type' ? (matched.id ?? null) : null);
        add(
          'type',
          typeId
            ? { t: 'type', id: typeId, name: typeWord ?? '' }
            : typeWord
              ? { t: 'notSet', word: typeWord }
              : { t: 'notSet' },
        );
        add('brand', text(item.brand));
        add('model', text(item.model));
        add('serial', text(item.serial));
        add('barcode', text(item.barcode));
        add('colour', text(item.colour));
        const condition = str(item.condition);
        const cond =
          condition && CONDITION_VALUES.includes(condition) ? (condition as Condition) : null;
        if (cond) add('condition', { t: 'condition', v: cond });
        const list = (v: unknown): Val | undefined => {
          const xs = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
          return xs.length ? { t: 'list', v: xs } : undefined;
        };
        add('aliases', list(item.aliases));
        add('tags', list(item.tags));
        add('owner', text(item.belongs_to));
        const buy = rec(item.purchase);
        add('bought', date(buy.purchased_on));
        add('price', money({ amount: buy.price, currency: buy.currency }));
        add('shop', text(buy.shop));
        add('expires', date(item.expires_on));
        const min = num(item.keep_at_least);
        if (min !== undefined) add('keepAtLeast', { t: 'num', v: min });
        add('manual', text(item.manual_url));
        add('acquiredFrom', text(item.acquired_from));
        add('realSize', realSize(item.size, item.inside));
        const custom = Object.entries(rec(item.custom)).map(([k, v]) => `${k}: ${String(v)}`);
        add('custom', custom.length ? { t: 'list', v: custom } : undefined);
        add('notes', text(item.notes));
        const name = str(item.name) ?? '';
        const quantity = num(item.quantity) ?? 1;
        return {
          ...base,
          key: `${p.id}#${i}`,
          item: i,
          verb: 'add',
          target: { kind: 'new', name },
          ...(quantity > 1 ? { count: { n: quantity } } : {}),
          fields: own,
          editable: {
            name,
            quantity,
            where,
            typeId,
            colour: str(item.colour) ?? '',
            condition: cond,
          },
        };
      });
    }
    case 'move_thing': {
      const to = a.to_container_id ?? a.to_place_id;
      push('from', pathOf(b.container_id ?? b.place_id));
      push('to', pathOf(to));
      // #547: the unit it goes in at, when the move gives one.
      pushRack(a);
      const n = num(a.quantity);
      const of = num(b.quantity);
      const toLocation = ref(to)?.path[0];
      return [
        {
          ...base,
          verb: 'move',
          target: target(a.thing_id),
          ...(n ? { count: of && of > n ? { n, of } : { n } } : {}),
          fields,
          location:
            toLocation && toLocation !== here ? { from: here, to: toLocation } : base.location,
        },
      ];
    }
    case 'update_thing': {
      const f = rec(a.fields);
      const was = (k: string): Val | undefined => {
        const v = b[k];
        if (Array.isArray(v)) return { t: 'list', v: v.filter((x) => typeof x === 'string') };
        return text(v) ?? (v === null && k in b ? { t: 'text', v: '' } : undefined);
      };
      const setTo = (k: string): Val | undefined => {
        const v = f[k];
        if (Array.isArray(v)) return { t: 'list', v: v.filter((x) => typeof x === 'string') };
        if (v === null) return { t: 'text', v: '' };
        return text(v);
      };
      for (const [k, key] of [
        ['name', 'name'],
        ['aliases', 'aliases'],
        ['notes', 'notes'],
        ['brand', 'brand'],
        ['model', 'model'],
        ['condition', 'condition'],
      ] as const)
        if (k in f) push(key, setTo(k), was(k));
      const custom = rec(f.custom);
      for (const [k, v] of Object.entries(custom))
        push('custom', { t: 'text', v: `${k}: ${v === null ? '' : String(v)}` });
      // #484: its real size, outside and inside.
      push('realSize', realSize(f.size, f.inside));
      // #373: gear in a rack, its height and where it is mounted.
      pushRack(f);
      // #348: its purchase, each part it changes (null clears one).
      if ('purchase' in f) {
        const buy = rec(f.purchase);
        const cleared: Val = { t: 'text', v: '' };
        push('bought', date(buy.purchased_on));
        if ('shop' in buy) push('shop', buy.shop === null ? cleared : text(buy.shop));
        push('onReceipt', text(buy.on_receipt));
        if ('price' in buy)
          push(
            'price',
            buy.price === null
              ? cleared
              : (money({ amount: buy.price, currency: buy.currency }) ?? text(buy.price)),
          );
        else push('currency', text(buy.currency));
        if ('notes' in buy) push('purchaseNotes', buy.notes === null ? cleared : text(buy.notes));
      }
      return [{ ...base, verb: 'change', target: target(a.thing_id), fields }];
    }
    case 'update_place': {
      // #313: the place form's fields, each as it was (`before`) and as it will be.
      const f = rec(a.fields);
      const kind = (v: unknown): Val | undefined => {
        const s = str(v);
        return s ? { t: 'placeKind', v: s } : undefined;
      };
      const inside = (v: unknown): Val | undefined =>
        v === null ? (here ? { t: 'path', v: [here] } : undefined) : pathOf(v);
      const order = (v: unknown): Val | undefined =>
        v === 'name' || v === 'custom' ? { t: 'childOrder', v } : undefined;
      if ('name' in f) push('name', text(f.name), text(b.name));
      if ('kind' in f) push('kind', kind(f.kind), kind(b.kind));
      if ('icon' in f) {
        const own = str(b.icon);
        push(
          'icon',
          { t: 'icon', v: str(f.icon) ?? null },
          own ? { t: 'icon', v: own } : undefined,
        );
      }
      if ('parent_id' in f) push('under', inside(f.parent_id), inside(b.parent_id));
      if ('child_order' in f) push('order', order(f.child_order), order(b.child_order));
      for (const [k, v] of Object.entries(rec(f.custom)))
        push('custom', { t: 'text', v: `${k}: ${v === null ? '' : String(v)}` });
      push('realSize', realSize(f.outside, f.inside));
      // #484: a rack set up or changed, each part it sets as it was (nothing: not a rack yet).
      if ('rack' in f) {
        const r = rec(f.rack);
        const was = b.rack === null || b.rack === undefined ? null : rec(b.rack);
        const units = (v: unknown): Val | undefined =>
          typeof v === 'number' ? { t: 'text', v: `${v}U` } : undefined;
        const numbering = (v: unknown): Val | undefined =>
          v === 'bottom' || v === 'top' ? { t: 'numbering', v } : undefined;
        const width = (v: unknown): Val | undefined =>
          v === 19 || v === 10 ? { t: 'rackWidth', v } : undefined;
        const mount = (v: unknown): Val | undefined =>
          v === 'floor' || v === 'wall' ? { t: 'mount', v } : undefined;
        push('rackUnits', units(r.units), units(was?.units));
        push('numbering', numbering(r.numbering), numbering(was?.numbering));
        push('rackWidth', width(r.width), width(was?.width));
        push('mount', mount(r.mount), mount(was?.mount));
      }
      if (a.move === 'up' || a.move === 'down') push('step', { t: 'step', v: a.move });
      if (a.turn === 'right' || a.turn === 'left')
        push('turn', { t: 'turn', v: a.turn, renumber: a.renumber === true });
      // #436: the size it will have against the size it has (`before`), where new ones go, and
      // whether it would take compartments out, which no tool does (it is refused).
      if (a.layout && typeof a.layout === 'object') {
        const count = (v: unknown) =>
          typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined;
        type Kind = 'grid' | 'levels' | 'drawers';
        const kindOf = (v: unknown): Kind | undefined =>
          v === 'grid' || v === 'levels' || v === 'drawers' ? v : undefined;
        const l = rec(a.layout);
        const was = b.layout && typeof b.layout === 'object' ? rec(b.layout) : null;
        const before = was
          ? { kind: kindOf(was.kind), columns: count(was.columns), rows: count(was.rows) }
          : null;
        const kind = kindOf(l.kind) ?? before?.kind;
        const columns = count(l.columns) ?? (kind && kind !== 'grid' ? 1 : before?.columns);
        const rows = count(l.rows) ?? before?.rows;
        const at = l.add_at === 'end' || l.add_at === 'start' ? l.add_at : undefined;
        const more = (n: number | undefined, m: number | undefined) =>
          n !== undefined && m !== undefined && n > m;
        const fewer = (n: number | undefined, m: number | undefined) =>
          n !== undefined && m !== undefined && n < m;
        const grows = before
          ? { rows: more(rows, before.rows), cols: more(columns, before.columns) }
          : null;
        const axis = grows
          ? grows.rows && grows.cols
            ? 'both'
            : grows.rows
              ? 'rows'
              : grows.cols
                ? 'cols'
                : undefined
          : at
            ? l.columns !== undefined && l.rows === undefined
              ? 'cols'
              : 'rows'
            : undefined;
        const size = (k: Kind | undefined, c: number | undefined, r: number | undefined) => ({
          ...(k ? { kind: k } : {}),
          ...(c ? { columns: c } : {}),
          ...(r ? { rows: r } : {}),
        });
        push(
          'layout',
          {
            t: 'layout',
            ...size(kind, columns, rows),
            ...(axis ? { addAt: { axis, at: at ?? 'end' } } : {}),
            ...(before && (fewer(rows, before.rows) || fewer(columns, before.columns))
              ? { fewer: true }
              : {}),
            renumber: a.renumber === true,
          },
          before ? { t: 'layout', ...size(before.kind, before.columns, before.rows) } : undefined,
        );
      }
      // #436: Add compartments, the template as the model sent it with the fields beside it; the
      // card only knows whether the place has compartments already (the other refusals come from
      // the server on Confirm).
      if (typeof a.template === 'string') {
        // A name that isn't readable text still gets its row (the card says "No template").
        const from = str(a.template) ?? '';
        const count = num(a.count);
        const orientation =
          a.orientation === 'upright' || a.orientation === 'side' ? a.orientation : undefined;
        const pattern = a.code_pattern;
        push('addCompartments', {
          t: 'addCompartments',
          from,
          ...(count !== undefined ? { count } : {}),
          ...(orientation ? { orientation } : {}),
          ...(typeof pattern === 'string' || pattern === null ? { codePattern: pattern } : {}),
          ...(b.has_layout === true ? { has: true } : {}),
        });
      }
      return [{ ...base, verb: 'change', target: target(a.place_id), fields }];
    }
    case 'turn_into_boxes': {
      const ids = Array.isArray(a.place_ids)
        ? a.place_ids.filter((x): x is string => typeof x === 'string')
        : [];
      if (ids.length === 1) return [{ ...base, verb: 'box', target: target(ids[0]), fields }];
      const names = ids.flatMap((id) => {
        const r = ref(id);
        return r ? [r.name] : [];
      });
      if (names.length) push('places', { t: 'list', v: names });
      return [{ ...base, verb: 'boxes', target: null, count: { n: ids.length }, fields }];
    }
    case 'mark_seen':
      return [{ ...base, verb: 'seen', target: target(a.thing_id), fields }];
    case 'create_place': {
      push('under', pathOf(a.parent_id) ?? (here ? { t: 'path', v: [here] } : undefined));
      // The rectangle that goes on the map, as the room's card says it (0.8 × 3.58 m).
      const w = num(a.width_cm);
      const d = num(a.length_cm);
      if (w !== undefined && d !== undefined) push('size', { t: 'roomSize', w, d });
      return [
        {
          ...base,
          verb: 'newPlace',
          target: { kind: 'new', name: str(a.name) ?? '' },
          fields,
        },
      ];
    }
    case 'attach_link':
      return [{ ...base, verb: 'attach', target: target(a.subject_id), fields }];
    case 'log_reading': {
      const value = num(a.value);
      const unit = str(b.unit);
      const before = num(b.value);
      if (value !== undefined)
        push(
          'reading',
          { t: 'num', v: value, ...(unit ? { unit } : {}) },
          before !== undefined ? { t: 'num', v: before, ...(unit ? { unit } : {}) } : undefined,
        );
      push('when', date(a.taken_at));
      return [{ ...base, verb: 'reading', target: target(a.thing_id), fields }];
    }
    case 'lend_thing':
      push('person', text(a.person));
      push('due', date(a.due_on));
      return [
        {
          ...base,
          verb: 'lend',
          target: target(a.thing_id),
          ...(num(a.quantity) ? { count: { n: num(a.quantity) as number } } : {}),
          fields,
        },
      ];
    case 'return_thing': {
      // #374: how it came back and who took it back, the return dialog's fields.
      if (a.damaged === true) push('damaged', { t: 'yes', v: true });
      const condition = str(a.condition);
      if (condition && CONDITION_VALUES.includes(condition)) {
        push('condition', { t: 'condition', v: condition as Condition });
      }
      push('notes', text(a.note));
      push('takenBackBy', text(a.taken_back_by));
      return [
        {
          ...base,
          verb: 'return',
          target: target(a.thing_id),
          ...(num(a.quantity) ? { count: { n: num(a.quantity) as number } } : {}),
          fields,
        },
      ];
    }
    case 'borrow_thing':
      push('person', text(a.person));
      push('place', pathOf(a.place_id));
      push('due', date(a.due_on));
      return [
        { ...base, verb: 'borrow', target: { kind: 'new', name: str(a.name) ?? '' }, fields },
      ];
    case 'complete_schedule':
    case 'snooze_schedule': {
      const r = ref(a.schedule_id);
      if (p.tool === 'complete_schedule') {
        push('when', date(a.done_on));
        if (num(a.value) !== undefined) push('value', { t: 'num', v: num(a.value) as number });
      } else {
        push('until', date(a.until_date));
        if (num(a.until_value) !== undefined)
          push('until', { t: 'num', v: num(a.until_value) as number });
      }
      return [
        {
          ...base,
          verb: p.tool === 'complete_schedule' ? 'complete' : 'snooze',
          target: r ? { kind: 'new', name: r.name } : null,
          fields,
        },
      ];
    }
    case 'add_warranty':
      push('kind', text(a.kind));
      push('endsOn', date(a.ends_on));
      if (num(a.term_months) !== undefined)
        push('term', { t: 'num', v: num(a.term_months) as number });
      push('provider', text(a.provider));
      return [{ ...base, verb: 'warranty', target: target(a.thing_id), fields }];
    case 'open_claim':
    case 'update_claim':
      push('reference', text(a.reference));
      push('status', text(a.status), text(b.status));
      return [
        {
          ...base,
          verb: p.tool === 'open_claim' ? 'claim' : 'claimUpdate',
          target: target(a.thing_id),
          fields,
        },
      ];
    case 'log_service': {
      push('when', date(a.serviced_on));
      push('vendor', text(a.vendor));
      push('total', money(a.total));
      const lines = Array.isArray(a.lines)
        ? a.lines.map((l) => str(rec(l).description)).filter((x): x is string => !!x)
        : [];
      if (lines.length) push('lines', { t: 'list', v: lines });
      // D236: each line that uses stock, one row per line: how much (1 unless said) of what.
      for (const l of Array.isArray(a.lines) ? a.lines.map(rec) : []) {
        if (!str(l.consumable_thing_id)) continue;
        const name = ref(l.consumable_thing_id)?.name;
        push('stock', { t: 'take', n: num(l.consumed_quantity) ?? 1, ...(name ? { name } : {}) });
      }
      push('notes', text(a.notes));
      return [{ ...base, verb: 'service', target: target(a.thing_id ?? a.place_id), fields }];
    }
    case 'log_fuel': {
      // #746: when the fill happened, to the minute, when the call says (else it's now).
      const at = str(a.taken_at);
      if (at) push('when', { t: 'at', v: at });
      const amount = num(a.amount);
      if (amount !== undefined)
        push('amount', { t: 'num', v: amount, ...(str(a.unit) ? { unit: str(a.unit) } : {}) });
      push('cost', money(a.cost));
      if (typeof a.full === 'boolean') push('full', { t: 'yes', v: a.full });
      if (typeof a.missed_before === 'boolean')
        push('missedBefore', { t: 'yes', v: a.missed_before });
      // #745: the station, by the name the fill is logged with.
      push('vendor', text(a.vendor));
      if (num(a.reading) !== undefined) push('reading', { t: 'num', v: num(a.reading) as number });
      push('notes', text(a.note));
      return [{ ...base, verb: 'fuel', target: target(a.thing_id), fields }];
    }
    case 'tag_things': {
      // #209: the tags added (+) and taken off (−), on the things named.
      const names = (v: unknown) =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
      const ids = names(a.thing_ids);
      const list = [...names(a.add).map((n) => `+ ${n}`), ...names(a.remove).map((n) => `− ${n}`)];
      if (list.length) push('tags', { t: 'list', v: list });
      return [
        {
          ...base,
          verb: 'change',
          target: ids.length === 1 ? target(ids[0]) : null,
          ...(ids.length > 1 ? { count: { n: ids.length } } : {}),
          fields,
        },
      ];
    }
    case 'adjust_stock':
      if (num(a.delta) !== undefined) push('delta', { t: 'num', v: num(a.delta) as number });
      return [{ ...base, verb: 'stock', target: target(a.thing_id), fields }];
    default:
      return [{ ...base, verb: 'other', target: target(a.thing_id), fields }];
  }
}

/** A card's rows, in the order the proposals came. */
export function cardRows(proposals: readonly Proposal[]): CardRow[] {
  return proposals.flatMap(rowsOf);
}

/** When the card stops taking Confirm: the soonest expiry of its open proposals. */
export function cardExpiry(proposals: readonly Proposal[]): number | null {
  const open = proposals.filter((p) => p.status === 'open').map((p) => Date.parse(p.expiresAt));
  return open.length ? Math.min(...open) : null;
}
