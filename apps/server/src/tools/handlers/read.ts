import { pageSize, type ToolOutput } from '@kept/mcp';
import {
  DERIVED_STATES,
  type DerivedState,
  LIFECYCLES,
  type Lifecycle,
  shownStart,
} from '@kept/shared';
import { z } from 'zod';
import { listAttachments } from '../../files/attachments.js';
import { thingHistory } from '../../history/service.js';
import { decodeCursor } from '../../http/conventions.js';
import { invalid } from '../../http/errors.js';
import { kitView } from '../../kits/service.js';
import { listPaperwork } from '../../paperwork/library.js';
import { placeOrderSql } from '../../places/order.js';
import { sizeForTool } from '../../places/sizes.js';
import { SearchQuery } from '../../search/query.js';
import type { SemanticInput } from '../../search/semantic.js';
import { search } from '../../search/service.js';
import { gateFor } from '../../serialize/gates.js';
import { furnitureViewOf } from '../../templates/furniture-view.js';
import { listThings } from '../../things/service.js';
import { ListQuery } from '../../things/validate.js';
import { viewOf } from '../../things/view.js';
import { toolsIn } from '../context.js';
import {
  decodeToolCursor,
  encodeToolCursor,
  openLoansOf,
  placePath,
  placeRefOf,
  type RowLike,
  thingPath,
  thingRefOf,
  thingSummaryOf,
  typeNameOf,
} from '../output.js';
import { findRef, locationOfRef, targetIn, thingIn, typeNamed } from '../resolve.js';
import type { Handler, HandlerResult, Op } from '../types.js';

// The read tools (D63): each one calls the operation its route calls (search, the thing
// view, the contents lists, history, attachments), as the caller, and shapes the answer.

const namesOf = (op: Op) => new Map(op.locations.map((l) => [l.id, l.name]));

/** Pages over an operation's keyset pages: `c` the operation's cursor, `o` how many of that page
 * were answered already (fit() shortened it). */
export function paged<T>(
  cursor: string | undefined,
  run: (opCursor: string | undefined) => Promise<{ items: T[]; next: string | null }>,
) {
  const at = decodeToolCursor(cursor);
  return run(at.c ?? undefined).then(({ items, next }) => ({
    items: items.slice(at.o),
    nextCursor: next ? encodeToolCursor({ c: next, o: 0 }) : null,
    cursorAt: (kept: number) => encodeToolCursor({ c: at.c, o: at.o + kept }),
  }));
}

// ---------------------------------------------------------------------------------------------

export const capabilities: Handler<'capabilities'> = {
  action: 'content.view',
  global: true,
  run: async (op) => ({
    data: {
      scope: op.principal.scope,
      locations: op.locations.map((l) => ({
        id: l.id,
        role: l.role,
        time_zone: l.timeZone,
        untrusted: { name: l.name },
        modules: [...l.modules],
        tools: toolsIn(op.principal, op.via, l.role, l.modules),
      })),
    },
  }),
};

export const listLocations: Handler<'list_locations'> = {
  action: 'content.view',
  global: true,
  run: async (op) => ({
    data: {
      items: op.locations.map((l) => ({
        id: l.id,
        role: l.role,
        time_zone: l.timeZone,
        untrusted: { name: l.name },
      })),
    },
  }),
};

// ---------------------------------------------------------------------------------------------
// search_things and where_is: step 2's search (search/service.ts), with T14's semantic merge
// inside search() (reciprocal rank fusion, `matchedBy: 'meaning'`): each declares the text it
// searches by `meaning`, runTool embeds it before the transaction, and the vectors reach search()
// as `op.semantic`.
// ---------------------------------------------------------------------------------------------

/** How a row was found: keyword search today; T14's merged rows say `meaning`. */
const matchedByOf = (row: object): 'keyword' | 'meaning' =>
  (row as { matchedBy?: string }).matchedBy === 'meaning' ? 'meaning' : 'keyword';

type SearchMode = NonNullable<ToolOutput<'search_things'>['search_mode']>;

/** The fix for words-only search, in the words of the AI settings screen. */
const ADD_EMBEDDINGS =
  'To search by meaning, an owner chooses a Search model under Settings → AI → Advanced → Models; Groq has none, so that takes a key from a provider with one (OpenAI or Google, for example).';

/**
 * How a search matched (#368), from the query side's answer: absent when meaning didn't apply (no
 * query, a short code, one short word, a later page), so a reply never blames the settings for
 * a search that was by words anyway. Only the locations the call searched are named.
 */
export function searchModeOf(
  semantic: SemanticInput | null | undefined,
  searched: readonly string[],
): SearchMode | undefined {
  if (!semantic) return undefined;
  const within = new Set(searched);
  const keywordOnly = (semantic.keywordOnly ?? []).filter((id) => within.has(id));
  const state = semantic.state;
  if (!state) {
    if (keywordOnly.length === 0) return { meaning: true };
    return {
      meaning: true,
      keyword_only_location_ids: keywordOnly,
      note: `Matched by meaning, except in ${keywordOnly.length === 1 ? 'one location' : `${keywordOnly.length} locations`} with no embeddings model, searched by name only. ${ADD_EMBEDDINGS}`,
    };
  }
  const until = state.until ? ` until ${state.until}` : '';
  const note =
    state.state === 'keyword_only'
      ? `Searched by name only: no embeddings model is set in the AI settings, so a word with the same meaning doesn't match ("laptop" doesn't find "MacBook Pro"). ${ADD_EMBEDDINGS}`
      : state.state === 'off'
        ? 'Searched by name only: search by meaning is off on this server. An instance admin turns it on in Admin → Status → Search embeddings.'
        : state.state === 'paused'
          ? `Searched by name only: an AI spending limit paused search by meaning${until}. An owner can raise the limit under Settings → AI.`
          : `Searched by name only: the AI provider asked Kept to wait${until}; search by meaning comes back after that.`;
  return {
    meaning: false,
    reason: state.state,
    ...(state.until ? { until: state.until } : {}),
    ...(state.state === 'keyword_only' && keywordOnly.length > 0
      ? { keyword_only_location_ids: keywordOnly }
      : {}),
    note,
  };
}

const isDerived = (s: string): s is DerivedState =>
  (DERIVED_STATES as readonly string[]).includes(s);
const isLifecycle = (s: string): s is Lifecycle => (LIFECYCLES as readonly string[]).includes(s);

/** The ids of the tags of the locations' accounts with that name. */
async function tagIds(op: Op, name: string): Promise<string[]> {
  const { rows } = await op.client.query<{ id: string }>(
    `SELECT DISTINCT g.id FROM public.tags g
       JOIN public.locations l ON l.owner_account_id = g.owner_account_id
      WHERE l.id = ANY ($1::uuid[]) AND kept.normalize(g.name) = kept.normalize($2)`,
    [op.locations.map((l) => l.id), name],
  );
  return rows.map((r) => r.id);
}

/** The ids of the types with that name (built-in or the locations' accounts'). */
async function typeIds(op: Op, name: string): Promise<string[]> {
  const out = new Set<string>();
  for (const l of op.locations) {
    const id = await typeNamed(op.client, l.id, name);
    if (id) out.add(id);
  }
  return [...out];
}

async function summaries(op: Op, rows: RowLike[]) {
  const names = namesOf(op);
  const loans = await openLoansOf(
    op.client,
    rows
      .filter((r) => r.derivedState.includes('lent') || r.derivedState.includes('borrowed'))
      .map((r) => r.id),
  );
  return rows.map((r) => ({
    ...thingSummaryOf(r, names.get(r.locationId), loans),
    matched_by: matchedByOf(r),
  }));
}

export const searchThings: Handler<'search_things'> = {
  action: 'content.view',
  global: true,
  // Meaning fuses into the first page only: a later keyword page needs no query embedding.
  meaning: (input) => (decodeToolCursor(input.cursor).c ? undefined : input.query),
  run: async (op, input): Promise<HandlerResult<ToolOutput<'search_things'>>> => {
    const size = pageSize(input.limit);
    const locationIds = op.locations.map((l) => l.id);
    const f = input.filters ?? {};
    const empty = { data: { items: [] } };
    const typeId = f.type ? await typeIds(op, f.type) : undefined;
    if (typeId && typeId.length === 0) return empty;
    // One tag (`tag`) or several (`tags`), any or all of them (#209). A name no tag has matches
    // nothing: with `all`, nothing at all; with `any`, the other names still match.
    const names = [...new Set([...(f.tag ? [f.tag] : []), ...(f.tags ?? [])])];
    const allTags = f.tag_match === 'all' && names.length > 1;
    let tagId: string[] | undefined;
    if (names.length > 0) {
      const each = await Promise.all(names.map((n) => tagIds(op, n)));
      if (allTags && each.some((ids) => ids.length === 0)) return empty;
      tagId = [...new Set(each.flat())];
      if (tagId.length === 0) return empty;
    }
    const tagAll = allTags ? { all: ['tagId' as const] } : {};
    let placeId: string | undefined;
    if (f.place_id) {
      const found = await findRef(op.client, f.place_id);
      if (found?.kind !== 'place' || !locationIds.includes(found.locationId)) return empty;
      placeId = found.id;
    }
    const status = f.status;
    if (status && isLifecycle(status) && status !== 'in_use') {
      // An ended thing, by how it ended: the things list filters the stored lifecycle.
      const page = await paged(input.cursor, async (c) => {
        const q = ListQuery.parse({
          locationId: locationIds,
          lifecycle: status,
          ...(input.query ? { q: input.query } : {}),
          ...(placeId ? { placeId } : {}),
          ...(typeId ? { typeId } : {}),
          ...(tagId ? { tagId, ...tagAll } : {}),
          limit: size,
          ...(c ? { cursor: c } : {}),
        });
        const res = await listThings(op.client, null, q);
        return { items: res.items, next: res.next_cursor };
      });
      return { ...page, data: { items: await summaries(op, page.items) } };
    }
    const state =
      status === 'in_use'
        ? { state: ['ended' as const], not: ['state' as const] }
        : status && isDerived(status)
          ? { state: [status] }
          : {};
    const page = await paged(input.cursor, async (c) => {
      const q = SearchQuery.parse({
        ...(input.query ? { q: input.query } : {}),
        locationId: locationIds,
        kind: 'things',
        limit: size,
        ...(placeId ? { placeId: [placeId] } : {}),
        ...(typeId ? { typeId } : {}),
        ...(tagId ? { tagId, ...tagAll } : {}),
        ...state,
        ...(c ? { cursor: c } : {}),
      });
      const res = await search(op.tx, op.client, op.scope, null, q, op.semantic);
      return { items: res.things.items, next: res.things.next_cursor };
    });
    const mode = searchModeOf(op.semantic, locationIds);
    return {
      ...page,
      data: { items: await summaries(op, page.items), ...(mode ? { search_mode: mode } : {}) },
    };
  },
};

/** At most this many best matches (a question, not a list). */
export const WHERE_IS_LIMIT = 5;

export const whereIs: Handler<'where_is'> = {
  action: 'content.view',
  global: true,
  meaning: (input) => input.query,
  run: async (op, input) => {
    const q = SearchQuery.parse({
      q: input.query,
      locationId: op.locations.map((l) => l.id),
      kind: 'things',
      limit: WHERE_IS_LIMIT,
    });
    const res = await search(op.tx, op.client, op.scope, null, q, op.semantic);
    const items = await summaries(op, res.things.items);
    const mode = searchModeOf(
      op.semantic,
      op.locations.map((l) => l.id),
    );
    return {
      data: {
        items: items.map((t) => ({ ...t, uncertain: t.states.includes('uncertain') })),
        ...(mode ? { search_mode: mode } : {}),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------

/** The links get_thing lists, at most (a thing with more is rare; the app lists them all). */
const LINKS_SHOWN = 20;

export const getThing: Handler<'get_thing'> = {
  action: 'content.view',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = op.location as NonNullable<Op['location']>;
    const id = await thingIn(op.client, loc.id, input.thing_id);
    // The route's own view: money gated, secret values never in it (they have their own route).
    const v = await viewOf(op.tx, op.client, op.scope, null, id);
    const ref = thingRefOf(v, loc.name);
    const aliases = Object.values(v.aliases ?? {}).flat();
    const custom = Object.fromEntries(
      Object.entries(v.custom ?? {}).filter(([k]) => !v.secrets.some((s) => s.fieldKey === k)),
    );
    // A line starts out as the thing's name: said only where the receipt words it differently.
    const line = v.purchase?.lineDescription;
    const onReceipt = line && line !== v.name ? line : null;
    const purchase = v.purchase
      ? {
          purchased_on: v.purchase.purchasedOn,
          ...(v.purchase.unitPrice !== undefined && v.purchase.currency
            ? { price: { amount: v.purchase.unitPrice, currency: v.purchase.currency } }
            : {}),
          // The shop and the receipt's wording aren't money: the route shows them to every role,
          // and so does this.
          ...(v.purchase.vendor || onReceipt
            ? {
                untrusted: {
                  ...(v.purchase.vendor ? { shop: v.purchase.vendor.name } : {}),
                  ...(onReceipt ? { on_receipt: onReceipt } : {}),
                },
              }
            : {}),
        }
      : undefined;
    const loans = await openLoansOf(op.client, [id]);
    const loan = loans.get(id);
    // 1.x (D248): its Paperless-ngx links, as cached (Paperless is never called here); receipts
    // and invoices only where the gate shows money.
    const showMoney = (await gateFor(op.tx, loc.id, op.scope)).showMoney;
    const { rows: papers } = await op.client.query<{
      document_id: number;
      kind: 'receipt' | 'invoice' | 'manual' | 'warranty_doc' | 'document';
      created_on: string | null;
      copied: boolean;
      title: string;
      type_name: string | null;
    }>(
      `SELECT document_id, kind, created_on::text, copied_attachment_id IS NOT NULL AS copied,
              title, type_name
         FROM public.paperless_links WHERE thing_id = $1
        ORDER BY created_on DESC NULLS LAST, created_at DESC, id LIMIT 50`,
      [id],
    );
    const paperless = papers
      .filter((p) => showMoney || (p.kind !== 'receipt' && p.kind !== 'invoice'))
      .map((p) => ({
        document_id: p.document_id,
        kind: p.kind,
        date: p.created_on,
        copied: p.copied,
        untrusted: { title: p.title, type: p.type_name },
      }));
    // 1.14 (#170): its open hand-over line, and a kit's parts.
    const { rows: out } = await op.client.query<{
      handover_id: string;
      started_at: Date;
      due_on: string | null;
      person: string | null;
      in_box: string | null;
    }>(
      `SELECT o.handover_id, o.started_at, o.due_on::text AS due_on, pe.display_name AS person,
              hr.name AS in_box
         FROM public.loans o
         LEFT JOIN public.people pe ON pe.id = o.person_id
         LEFT JOIN public.handovers ho ON ho.id = o.handover_id
         LEFT JOIN public.things hr ON hr.id = ho.root_thing_id AND hr.id <> o.thing_id
        WHERE o.thing_id = $1 AND o.returned_at IS NULL AND o.direction = 'out' LIMIT 1`,
      [id],
    );
    const lent = out[0];
    const kit = await kitView(op.client, id);
    // #897: a consumable's minimum, where the location has Things you run out of on.
    const { rows: rules } = loc.modules.has('consumables')
      ? await op.client.query<{ min_quantity: string }>(
          'SELECT min_quantity::text AS min_quantity FROM public.stock_rules WHERE thing_id = $1',
          [id],
        )
      : { rows: [] };
    return {
      data: {
        thing: {
          ...ref,
          ...(lent
            ? {
                with: {
                  handover_id: lent.handover_id,
                  since: lent.started_at.toISOString(),
                  due_on: lent.due_on,
                  in_box: lent.in_box,
                  untrusted: { person: lent.person ?? '' },
                },
              }
            : {}),
          ...(kit
            ? {
                kit: {
                  complete: kit.summary.complete,
                  parts: kit.parts.map((p) => ({
                    thing_id: p.thing.id,
                    status: p.status,
                    untrusted: { name: p.thing.name },
                  })),
                },
              }
            : {}),
          // #373: gear in a rack, in the rack's numbering, as update_thing's rack_at takes it (#499).
          ...(v.rack
            ? {
                rack: {
                  place_id: v.rack.id,
                  units: v.rackUnits,
                  u: v.rack.at ? shownStart(v.rack, v.rack.at.u, v.rackUnits ?? 1) : null,
                  face: v.rack.at?.face ?? null,
                  full: v.rack.at?.full ?? null,
                  fit: v.rack.fit,
                },
              }
            : {}),
          // #484: its real size, in millimetres.
          ...(v.size ? sizeForTool(v.size) : {}),
          quantity: v.quantity,
          lifecycle: v.lifecycle as Lifecycle,
          states: v.derivedState,
          last_seen_at: v.lastSeenAt,
          ...(loan ? { loan } : {}),
          type_id: v.type?.id ?? null,
          condition: v.condition,
          container: v.isContainer,
          ...(v.tags.length > 0
            ? {
                tags: v.tags.map((g) => ({
                  id: g.id,
                  colour: g.colour,
                  untrusted: { name: g.name },
                })),
              }
            : {}),
          untrusted: {
            ...ref.untrusted,
            ...(aliases.length > 0 ? { aliases } : {}),
            type: typeNameOf(v.type),
            brand: v.brand?.name ?? null,
            model: v.model,
            serial: v.serial,
            barcode: v.barcode,
            colour: v.colour,
            notes: v.notes,
            ...(Object.keys(custom).length > 0 ? { fields: custom } : {}),
            ...(v.belongsTo ? { belongs_to: v.belongsTo.displayName } : {}),
            ...(v.manualUrl ? { manual_url: v.manualUrl } : {}),
            ...(v.acquiredFrom ? { acquired_from: v.acquiredFrom } : {}),
            ...(v.provenanceNotes ? { provenance_notes: v.provenanceNotes } : {}),
          },
          ...(v.expiresOn ? { expires_on: v.expiresOn } : {}),
          ...(v.expiryLeadDays !== null ? { expiry_lead_days: v.expiryLeadDays } : {}),
          ...(rules[0] ? { keep_at_least: Number(rules[0].min_quantity) } : {}),
          ...(purchase ? { purchase } : {}),
          ...(v.meters.length > 0
            ? {
                meters: v.meters.map((m) => ({
                  id: m.id,
                  unit: m.unit,
                  last_value: m.latest ? Number(m.latest.value) : null,
                  last_taken_at: m.latest?.takenAt ?? null,
                  untrusted: { name: m.label ?? m.kind },
                })),
              }
            : {}),
          ...(paperless.length > 0 ? { paperless_documents: paperless } : {}),
          // #631: its links to other things, with each link's id for unlink_things.
          ...(v.links.length > 0
            ? {
                links: v.links.slice(0, LINKS_SHOWN).map((l) => ({
                  id: l.id,
                  kind: l.kind,
                  direction: l.direction,
                  thing_id: l.thing.id,
                  short_code: l.thing.shortCode ?? null,
                  untrusted: { name: l.thing.name ?? '' },
                })),
                ...(v.links.length > LINKS_SHOWN ? { links_total: v.links.length } : {}),
              }
            : {}),
          url: op.link(thingPath(ref)),
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// list_contents: the contents operations (places/view.ts's tree, things/service.ts's list by
// place or container), walked 1–3 levels down. At most CONTENTS_CAP entries are walked; pages
// are cut from that walk.
// ---------------------------------------------------------------------------------------------

export const CONTENTS_CAP = 1000;

type Entry =
  | { depth: number; kind: 'place'; id: string }
  | { depth: number; kind: 'thing'; row: RowLike };

async function thingsIn(op: Op, filter: { placeId: string } | { containerId: string }) {
  const out: RowLike[] = [];
  let cursor: string | undefined;
  do {
    const q = ListQuery.parse({
      locationId: [(op.location as NonNullable<Op['location']>).id],
      ...filter,
      limit: 200,
      ...(cursor ? { cursor } : {}),
    });
    const page = await listThings(op.client, null, q);
    out.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor && out.length < CONTENTS_CAP);
  return out;
}

async function childPlaces(op: Op, placeId: string): Promise<string[]> {
  const { rows } = await op.client.query<{ id: string }>(
    `SELECT p.id FROM public.places p WHERE p.parent_id = $1 AND p.deleted_at IS NULL
      ORDER BY ${placeOrderSql('p')}`,
    [placeId],
  );
  return rows.map((r) => r.id);
}

export const listContents: Handler<'list_contents'> = {
  action: 'content.view',
  subjectLocation: (client, input) => locationOfRef(client, input.place_id ?? input.container_id),
  run: async (op, input) => {
    const loc = op.location as NonNullable<Op['location']>;
    const raw = input.place_id ?? input.container_id;
    if (!raw) throw invalid('Give place_id or container_id (search_things finds them).');
    const start = await targetIn(op.client, loc.id, raw);
    const depth = input.depth ?? 1;
    const entries: Entry[] = [];
    const walk = async (
      at: { placeId: string } | { containerId: string },
      level: number,
    ): Promise<void> => {
      if (level > depth || entries.length >= CONTENTS_CAP) return;
      if ('placeId' in at) {
        for (const id of await childPlaces(op, at.placeId)) {
          if (entries.length >= CONTENTS_CAP) return;
          entries.push({ depth: level, kind: 'place', id });
          await walk({ placeId: id }, level + 1);
        }
      }
      for (const row of await thingsIn(op, at)) {
        if (entries.length >= CONTENTS_CAP) return;
        entries.push({ depth: level, kind: 'thing', row });
        if ((row as { isContainer?: boolean }).isContainer)
          await walk({ containerId: row.id }, level + 1);
      }
    };
    await walk(start, 1);

    const at = decodeToolCursor(input.cursor);
    const size = pageSize(input.limit);
    const offset = at.o;
    const slice = entries.slice(offset, offset + size);
    const loans = await openLoansOf(
      op.client,
      slice.flatMap((e) => (e.kind === 'thing' ? [e.row.id] : [])),
    );
    const items = [];
    for (const e of slice) {
      if (e.kind === 'place')
        items.push({ depth: e.depth, place: await placeRefOf(op.client, e.id) });
      else items.push({ depth: e.depth, thing: thingSummaryOf(e.row, loc.name, loans) });
    }
    let parent: ToolOutput<'list_contents'>['parent'];
    let furniture: ToolOutput<'list_contents'>['furniture'];
    if ('placeId' in start) {
      parent = await placeRefOf(op.client, start.placeId);
      // #436: furniture's size as it stands, on the first page only, for update_place's layout
      // (its compartments are among the items).
      const f = offset === 0 ? await furnitureViewOf(op.client, start.placeId) : null;
      if (f) furniture = { kind: f.layout.kind, columns: f.columns, rows: f.rows };
    } else {
      const v = await viewOf(op.tx, op.client, op.scope, null, start.containerId);
      parent = thingRefOf(v, loc.name);
    }
    return {
      data: { parent, items, ...(furniture ? { furniture } : {}) },
      nextCursor:
        offset + size < entries.length ? encodeToolCursor({ c: null, o: offset + size }) : null,
      cursorAt: (kept) => encodeToolCursor({ c: null, o: offset + kept }),
    };
  },
};

// ---------------------------------------------------------------------------------------------

const ACTOR_TYPES = ['user', 'token', 'system'] as const;

export const thingHistoryTool: Handler<'thing_history'> = {
  action: 'content.view',
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const loc = op.location as NonNullable<Op['location']>;
    const id = await thingIn(op.client, loc.id, input.thing_id);
    const size = pageSize(input.limit);
    // The route's own rendering: renderAudit() redacts per the viewer (D110, D183) and the
    // summary never carries a value; the tool answers no diff at all.
    const page = await paged(input.cursor, async (c) => {
      const res = await thingHistory(op.tx, op.client, op.scope, id, {
        limit: size,
        ...(c ? { cursor: c } : {}),
      });
      return { items: res.items, next: res.next_cursor };
    });
    return {
      nextCursor: page.nextCursor,
      cursorAt: page.cursorAt,
      data: {
        items: page.items.map((e) => ({
          id: e.id,
          at: e.at,
          action: e.action,
          actor_type: (ACTOR_TYPES as readonly string[]).includes(e.actor.type)
            ? (e.actor.type as (typeof ACTOR_TYPES)[number])
            : 'system',
          untrusted: { actor: e.actor.displayName, summary: e.summary },
        })),
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// find_documents: a thing's attachments (files/attachments.ts), documents whose text matches
// (search's documents group), or the paperwork library (paperwork/library.ts). Never file bytes
// or signed URLs (D63): the subject's page in Kept instead.
// ---------------------------------------------------------------------------------------------

type DocRef = {
  attachmentId: string;
  role: ToolOutput<'find_documents'>['items'][number]['role'];
  subject: { type: ToolOutput<'find_documents'>['items'][number]['subject']['type']; id: string };
  subjectName: string;
};

const ListKey = z.tuple([z.number(), z.uuid()]);

function subjectLink(op: Op, s: DocRef['subject'], code: string | null): string {
  if (s.type === 'thing') return op.link(thingPath({ id: s.id, short_code: code }));
  if (s.type === 'place') return op.link(placePath({ id: s.id, short_code: code }));
  if (s.type === 'location') return op.link(`/loc/${s.id}`);
  if (s.type === 'incident') return op.link(`/incidents/${s.id}`);
  return op.link('/paperwork');
}

/** The answer's items: only attachments in the call's locations (a location whose door or
 * module is off is not among them, even where the operation reads all visible ones). */
async function documentsOf(op: Op, refs: DocRef[]) {
  if (refs.length === 0) return [];
  const { rows } = await op.client.query<{
    id: string;
    name: string | null;
    mime: string | null;
    bytes: string | null;
    created_at: Date;
  }>(
    `SELECT a.id, a.name, f.mime, f.bytes::text AS bytes, a.created_at
       FROM public.attachments a LEFT JOIN public.files f ON f.id = a.file_id
      WHERE a.id = ANY ($1::uuid[]) AND a.location_id = ANY ($2::uuid[])`,
    [refs.map((r) => r.attachmentId), op.locations.map((l) => l.id)],
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const { rows: codes } = await op.client.query<{ id: string; code: string }>(
    `SELECT coalesce(thing_id, place_id) AS id, code FROM public.short_ids
      WHERE coalesce(thing_id, place_id) = ANY ($1::uuid[]) AND is_primary AND state = 'assigned'`,
    [refs.map((r) => r.subject.id)],
  );
  const codeOf = new Map(codes.map((c) => [c.id, c.code]));
  return refs.flatMap((r) => {
    const a = byId.get(r.attachmentId);
    if (!a) return [];
    return [
      {
        attachment_id: r.attachmentId,
        role: r.role,
        subject: r.subject,
        // A link attachment (a URL, no file) says so by its type.
        mime: a.mime ?? 'text/uri-list',
        bytes: a.bytes === null ? 0 : Number(a.bytes),
        added_at: a.created_at.toISOString(),
        url: subjectLink(op, r.subject, codeOf.get(r.subject.id) ?? null),
        // Its name as people gave it (#183): written by people, so untrusted.
        untrusted: { title: a.name, subject: r.subjectName },
      },
    ];
  });
}

export const findDocuments: Handler<'find_documents'> = {
  action: 'content.view',
  global: true,
  subjectLocation: (client, input) => locationOfRef(client, input.thing_id),
  run: async (op, input) => {
    const size = pageSize(input.limit);
    const roles = input.roles && input.roles.length > 0 ? new Set(input.roles) : null;
    const keep = (role: string) => !roles || roles.has(role as never);

    if (input.thing_id) {
      const loc = op.location as NonNullable<Op['location']>;
      const id = await thingIn(op.client, loc.id, input.thing_id);
      const v = await viewOf(op.tx, op.client, op.scope, null, id);
      const page = await paged(input.cursor, async (c) => {
        let after: [number, string] | null = null;
        if (c) {
          const parsed = ListKey.safeParse(decodeCursor(c));
          if (!parsed.success) throw invalid('The cursor is not valid; start again without one.');
          after = parsed.data;
        }
        const res = await listAttachments(
          op.client,
          null,
          (locationId) => gateFor(op.tx, locationId, op.scope),
          'thing',
          id,
          { role: roles?.size === 1 ? [...roles][0] : undefined, limit: size, after },
        );
        return { items: res.items, next: res.next_cursor };
      });
      const refs = page.items
        .filter((a) => keep(a.role))
        .map((a) => ({
          attachmentId: a.id,
          role: a.role,
          subject: { type: 'thing' as const, id },
          subjectName: v.name ?? '',
        }));
      return { ...page, data: { items: await documentsOf(op, refs) } };
    }

    const locationIds = op.locations.map((l) => l.id);
    if (input.query) {
      // Search's documents group: text of files, money snippets only where the gate shows money
      // (the tool answers no snippet at all). One page of up to `size`.
      const q = SearchQuery.parse({
        q: input.query,
        locationId: locationIds,
        kind: 'documents',
        limit: size,
      });
      const res = await search(op.tx, op.client, op.scope, null, q);
      const refs = res.documents.items
        .filter((d) => keep(d.role))
        .map((d) => ({
          attachmentId: d.attachmentId,
          role: d.role,
          subject: { type: d.subject.kind, id: d.subject.id },
          subjectName: d.subject.name ?? '',
        }));
      return { data: { items: await documentsOf(op, refs) } };
    }

    // The paperwork library (its own module check is in its query: kept.module_on()).
    const page = await paged(input.cursor, async (c) => {
      const res = await listPaperwork(
        op.tx,
        op.client,
        null,
        op.scope,
        {
          ...(op.location ? { locationId: op.location.id } : {}),
          ...(roles?.size === 1 ? { role: [...roles][0] } : {}),
        },
        { limit: size, after: c ? decodeCursor(c) : null },
      );
      return { items: res.items, next: res.next_cursor };
    });
    const refs = page.items
      .filter((r) => keep(r.attachment.role))
      .map((r) => ({
        attachmentId: r.attachment.id,
        role: r.attachment.role,
        subject: { type: r.subject.type, id: r.subject.id },
        subjectName: r.subject.name,
      }));
    return { ...page, data: { items: await documentsOf(op, refs) } };
  },
};
