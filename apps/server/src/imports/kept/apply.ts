import {
  type ExportEntity,
  type ImportEntityType,
  MODULE_IDS,
  type ModuleId,
  sheetCheck,
} from '@kept/shared';
import type pg from 'pg';
import { type EntityDef, entityDef, type Field, fieldsOf } from '../../exports/registry.js';
import { MAX_PER_ACCOUNT } from '../../labels/sheets.js';
import { adoptCode, type CodeOutcome, type ImportedCode } from './codes.js';
import { type IdMap, importedId, isUuid } from './ids.js';

// Writing a Kept export's rows into the new location.
//
// The rows are the export registry's (exports/registry.ts): each entity is one table, its fields
// that table's own columns. So one writer serves every entity, steps 4–6 included, and a column
// the registry adds is written without a change here:
// - the table and the columns come from the registry, never from the archive (D157);
// - every id is remapped (ids.ts): a row's own id to its new one, a reference to the new id of
//   what it names when the export holds that row, else to nothing (null), or, for a reference
//   that can't be null, the row is left out; ids inside JSON (a custom field naming a person, a
//   template's payload) are remapped the same way;
// - `location_id` is the new location, `owner_account_id` its account; the users of the old
//   server are not this one's, so `created_by` (and `logged_by`, `checked_by`) is the importing
//   person, and `created_via` is `import`;
// - each row is inserted as the importing person, under row-level security and every check and
//   guard the table has, `ON CONFLICT DO NOTHING`: a resumed chunk meets its own rows and moves on.
//
// The account's registries (types and their fields, place kinds, brands, vendors, people, tags,
// templates) are matched before they are made: a built-in type by its key, the rest by
// normalised name (kept.normalize, the CSV import's rule), so importing into an account that
// already has "Bosch" or "Bike" uses those. A matched person keeps their own contact details.
//
// Rows of the entities that need it are put in order first (sortRows): a parent place before its
// children, a container before what it holds, a type before its sub-types, a document before the
// one that supersedes it.

/** The order rows are applied in: whatever a row names comes before it. */
export const APPLY_ORDER: readonly ExportEntity[] = [
  'location',
  'place-kinds',
  'types',
  'type-fields',
  'brands',
  'vendors',
  'people',
  'person-contacts',
  'tags',
  'templates',
  'template-locations',
  'fx-rates',
  'places',
  'files',
  'purchases',
  'purchase-lines',
  'things',
  'codes',
  'legacy-codes',
  'thing-tags',
  'thing-links',
  'meters',
  'readings',
  'meter-events',
  'stock-rules',
  'box-checks',
  'box-check-lines',
  'warranties',
  'incidents',
  'claims',
  // 1.14: a loan's hand-over before the loan.
  'handovers',
  'loans',
  'valuations',
  'incident-things',
  'expiring-documents',
  'schedules',
  'service-records',
  'service-lines',
  'service-completions',
  'fuel-entries',
  // Before the attachments, which name their rooms; a finished report is written open and
  // finished after its photos (finishReport, D238).
  'condition-reports',
  'condition-report-rooms',
  'attachments',
  'secret-field-policies',
  // After the things and their codes: a numbering location numbers new things only (0046).
  'own-code-settings',
  // 1.x (D237): the map's layout, after every place and thing it names.
  'map-nodes',
  // Version 4 (D251): the moves, then their boxes (after the things that are the boxes and the
  // places they go to); a done move is written open and done again after its boxes (finishMove).
  'moves',
  'move-boxes',
  // Version 6 (1.14, #170): kits, after the things that are kits and their parts.
  'kits',
  'kit-parts',
  // #389: the account's label sheets and printers, matched by name.
  'label-templates',
  'printer-profiles',
];

/**
 * Entities written by match-or-make: cheap, and run again in full when a job resumes, since the
 * id map's matches live in memory.
 */
export const REGISTRY_ENTITIES: ReadonlySet<ExportEntity> = new Set([
  'location',
  'place-kinds',
  'types',
  'type-fields',
  'brands',
  'vendors',
  'people',
  'person-contacts',
  'tags',
  'templates',
  'template-locations',
  'fx-rates',
  'label-templates',
  'printer-profiles',
]);

/** Not written: own_code_counters moves only through kept.next_own_code(), which skips a number
 * already taken, so a numbering location goes on without colliding with the imported codes. */
export const NOT_APPLIED: ReadonlySet<ExportEntity> = new Set(['own-code-counters', 'history']);

/** What import_source_ids calls an entity, where it names it. */
export const SOURCE_ID_TYPES: Partial<Record<ExportEntity, ImportEntityType>> = {
  places: 'place',
  things: 'thing',
  purchases: 'purchase',
  attachments: 'attachment',
  files: 'file',
  tags: 'tag',
  types: 'type',
  'type-fields': 'type_field',
  brands: 'brand',
  vendors: 'vendor',
  people: 'person',
  templates: 'template',
  meters: 'meter',
  readings: 'reading',
  'box-checks': 'box_check',
  'stock-rules': 'stock_rule',
  warranties: 'warranty',
  'service-records': 'service_record',
  schedules: 'schedule',
  loans: 'loan',
  claims: 'claim',
  incidents: 'incident',
  valuations: 'valuation',
  'expiring-documents': 'expiring_document',
  'fuel-entries': 'fuel_entry',
  'service-lines': 'service_line',
};

export type Row = Record<string, unknown>;

/** The old ids the import holds, and those whose row couldn't be written. */
export class Known {
  private readonly ids = new Set<string>();

  add(id: unknown): void {
    if (isUuid(id)) this.ids.add(id.toLowerCase());
  }

  has(id: string): boolean {
    return this.ids.has(id.toLowerCase());
  }

  /** A row that couldn't be written: what names it gets nothing instead. */
  drop(id: unknown): void {
    if (isUuid(id)) this.ids.delete(id.toLowerCase());
  }

  get size(): number {
    return this.ids.size;
  }
}

/** `generated`: a generated column (warranties.effective_ends_on) is the table's to compute;
 * the export carries its value, and writing it is an error. */
type ColumnInfo = { name: string; nullable: boolean; hasDefault: boolean; generated: boolean };

export type ApplyCtx = {
  client: pg.ClientBase;
  runId: string;
  locationId: string;
  accountId: string;
  ids: IdMap;
  known: Known;
  /** The new location's Unplaced area (D118): the old one's place, and a thing's when its
   * container isn't here. */
  unplacedId: string;
  /** Table columns as kept_app sees them, by table (columnsOf). */
  columns: Map<string, ColumnInfo[]>;
};

export type Applied =
  | { status: 'inserted' | 'matched' | 'existing'; newId: string | null; code?: CodeOutcome }
  | { status: 'skipped'; reason: string };

const USER_COLUMNS = ['created_by', 'logged_by', 'checked_by'] as const;

/** A table's columns, read once per job from the catalogue (only what kept_app may see). */
export async function columnsOf(
  client: pg.ClientBase,
  cache: Map<string, ColumnInfo[]>,
  table: string,
): Promise<ColumnInfo[]> {
  const hit = cache.get(table);
  if (hit) return hit;
  const { rows } = await client.query<{
    name: string;
    nullable: boolean;
    has_default: boolean;
    generated: boolean;
  }>(
    `SELECT column_name AS name, is_nullable = 'YES' AS nullable,
            column_default IS NOT NULL AS has_default, is_generated <> 'NEVER' AS generated
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1`,
    [table],
  );
  const cols = rows.map((r) => ({
    name: r.name,
    nullable: r.nullable,
    hasDefault: r.has_default,
    generated: r.generated,
  }));
  cache.set(table, cols);
  return cols;
}

/** Old ids anywhere in a JSON value, remapped where the import holds them. */
export function remapJson(value: unknown, ids: IdMap, known: Known): unknown {
  if (typeof value === 'string') return isUuid(value) && known.has(value) ? ids.of(value) : value;
  if (Array.isArray(value)) return value.map((v) => remapJson(v, ids, known));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = remapJson(v, ids, known);
    return out;
  }
  return value;
}

/** The value written for one field, or `undefined` to leave the column to its default. */
function fieldValue(f: Field, row: Row, c: ApplyCtx): unknown {
  if (!(f.name in row)) return undefined;
  const v = row[f.name];
  if (v === null || v === undefined) return null;
  switch (f.kind) {
    case 'uuid':
      if (f.column === 'id') return c.ids.of(String(v));
      return typeof v === 'string' && c.known.has(v) ? c.ids.of(v) : null;
    case 'uuids':
      return Array.isArray(v)
        ? v
            .filter((x): x is string => typeof x === 'string' && c.known.has(x))
            .map((x) => c.ids.of(x))
        : null;
    case 'json':
      return JSON.stringify(remapJson(v, c.ids, c.known));
    default:
      return v;
  }
}

/** The row's columns and values for its table, with the location, account and person filled. */
async function columnsAndValues(
  def: EntityDef,
  row: Row,
  c: ApplyCtx,
  override: Record<string, unknown> = {},
): Promise<{ cols: string[]; vals: unknown[]; refsMissing: string[] }> {
  const info = await columnsOf(c.client, c.columns, def.table);
  const has = new Set(info.filter((i) => !i.generated).map((i) => i.name));
  const nullable = new Map(info.map((i) => [i.name, i.nullable]));
  const cols: string[] = [];
  const vals: unknown[] = [];
  const refsMissing: string[] = [];
  const set = (col: string, val: unknown) => {
    const at = cols.indexOf(col);
    if (at >= 0) vals[at] = val;
    else {
      cols.push(col);
      vals.push(val);
    }
  };
  for (const f of fieldsOf(def)) {
    if (!has.has(f.column)) continue;
    const v = fieldValue(f, row, c);
    if (v === undefined) continue;
    if (
      f.kind === 'uuid' &&
      f.column !== 'id' &&
      v === null &&
      row[f.name] != null &&
      nullable.get(f.column) === false
    ) {
      refsMissing.push(f.column);
    }
    set(f.column, v);
  }
  if (has.has('location_id') && def.scope !== 'self') set('location_id', c.locationId);
  if (has.has('owner_account_id')) set('owner_account_id', c.accountId);
  if (has.has('created_via')) set('created_via', 'import');
  for (const u of USER_COLUMNS) if (has.has(u)) set(u, { sql: 'kept.current_user_id()' });
  // A trashed row comes as trashed, in one batch of the run's (its undo is the run's).
  if (has.has('trash_batch_id') && row.deletedAt) {
    set('trash_batch_id', importedId(c.runId, c.runId, 0));
  }
  for (const [k, v] of Object.entries(override)) if (has.has(k)) set(k, v);
  return { cols, vals, refsMissing };
}

/** INSERT … ON CONFLICT DO NOTHING; true when a row was written. */
async function insertRow(
  c: ApplyCtx,
  table: string,
  cols: string[],
  vals: unknown[],
): Promise<boolean> {
  const params: unknown[] = [];
  const places = vals.map((v) => {
    if (v && typeof v === 'object' && 'sql' in (v as object)) return (v as { sql: string }).sql;
    params.push(v);
    return `$${params.length}`;
  });
  const { rowCount } = await c.client.query(
    `INSERT INTO public."${table}" (${cols.map((x) => `"${x}"`).join(', ')})
     VALUES (${places.join(', ')})
     ON CONFLICT DO NOTHING`,
    params,
  );
  return (rowCount ?? 0) > 0;
}

/** The generic write: the row as its table's row, inserted. */
async function writeGeneric(
  c: ApplyCtx,
  def: EntityDef,
  row: Row,
  override: Record<string, unknown> = {},
): Promise<Applied> {
  const { cols, vals, refsMissing } = await columnsAndValues(def, row, c, override);
  if (refsMissing.length > 0) {
    return { status: 'skipped', reason: `names something not imported (${refsMissing[0]})` };
  }
  const newId = typeof row.id === 'string' ? c.ids.of(row.id) : null;
  const inserted = await insertRow(c, def.table, cols, vals);
  return { status: inserted ? 'inserted' : 'existing', newId };
}

// ---------------------------------------------------------------------------------------------
// Registries: match, else make
// ---------------------------------------------------------------------------------------------

/** An existing row of the account by normalised name (or another key), or null. */
async function findInAccount(c: ApplyCtx, sql: string, values: unknown[]): Promise<string | null> {
  const { rows } = await c.client.query<{ id: string }>(sql, values);
  return rows[0]?.id ?? null;
}

/** Whether row `id` (already this server's) exists in `table`. */
async function exists(c: ApplyCtx, table: string, id: string): Promise<boolean> {
  const { rowCount } = await c.client.query(`SELECT 1 FROM public."${table}" WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}

async function matchOrMake(
  c: ApplyCtx,
  def: EntityDef,
  row: Row,
  find: () => Promise<string | null>,
  /** Why a row that matched nothing can't be made here, or null when it can. */
  refuse?: () => Promise<string | null>,
): Promise<Applied> {
  const oldId = String(row.id);
  const mine = c.ids.of(oldId);
  if (!c.ids.isMatched(oldId) && (await exists(c, def.table, mine))) {
    return { status: 'existing', newId: mine };
  }
  const found = await find();
  if (found) {
    c.ids.match(oldId, found);
    return { status: 'matched', newId: found };
  }
  const reason = refuse ? await refuse() : null;
  if (reason) return { status: 'skipped', reason };
  return writeGeneric(c, def, row);
}

const byName = (table: string, column = 'name') =>
  `SELECT id FROM public."${table}"
    WHERE owner_account_id = $1 AND kept.normalize(${column}) = kept.normalize($2)
    ORDER BY id LIMIT 1`;

async function applyType(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  if (row.builtin === true || (row.builtinKey && row.builtin !== false)) {
    const found = await findInAccount(
      c,
      'SELECT id FROM public.types WHERE owner_account_id IS NULL AND builtin_key = $1',
      [row.builtinKey],
    );
    if (found) {
      c.ids.match(String(row.id), found);
      return { status: 'matched', newId: found };
    }
    // A built-in this server doesn't have (an older Kept): the account gets it as its own.
    return matchOrMake(c, def, { ...row, builtinKey: null }, () =>
      findInAccount(c, byName('types'), [c.accountId, row.name]),
    );
  }
  return matchOrMake(c, def, { ...row, builtinKey: null }, () =>
    findInAccount(c, byName('types'), [c.accountId, row.name]),
  );
}

async function applyTypeField(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  const typeOld = typeof row.typeId === 'string' ? row.typeId : null;
  const kindOld = typeof row.placeKindId === 'string' ? row.placeKindId : null;
  const parentOld = typeOld ?? kindOld;
  if (!parentOld || !c.known.has(parentOld)) {
    return { status: 'skipped', reason: 'its type is not imported' };
  }
  const parent = c.ids.of(parentOld);
  const column = typeOld ? 'type_id' : 'place_kind_id';
  const found = await findInAccount(
    c,
    `SELECT id FROM public.type_fields WHERE ${column} = $1 AND key = $2 ORDER BY id LIMIT 1`,
    [parent, row.key],
  );
  if (found) {
    c.ids.match(String(row.id), found);
    return { status: 'matched', newId: found };
  }
  // A field can't be added to a built-in type: its values stay in each thing's custom data.
  const { rows } = await c.client.query<{ builtin: boolean }>(
    `SELECT owner_account_id IS NULL AS builtin FROM public.${typeOld ? 'types' : 'place_kinds'}
      WHERE id = $1`,
    [parent],
  );
  if (rows[0]?.builtin) return { status: 'skipped', reason: 'a built-in type keeps its fields' };
  return writeGeneric(c, def, row);
}

async function applyPlaceKind(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  return matchOrMake(c, def, row, () =>
    findInAccount(
      c,
      `SELECT id FROM public.place_kinds
        WHERE (owner_account_id = $1 OR owner_account_id IS NULL) AND key = $2
        ORDER BY owner_account_id NULLS LAST LIMIT 1`,
      [c.accountId, row.key],
    ),
  );
}

async function applyPersonContact(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  const person = typeof row.personId === 'string' ? row.personId : null;
  if (!person || !c.known.has(person)) return { status: 'skipped', reason: 'no such person' };
  // A person matched to one already here keeps their own details.
  if (c.ids.isMatched(person)) return { status: 'matched', newId: null };
  return writeGeneric(c, def, row);
}

/** An icon reference, as locations_icon_chk takes it (#393). */
const ICON_REF = /^(lucide|tabler|kept):[a-z0-9-]+$/;

/** Modules added after exports began, before exports named the modules they knew (#506). */
const MODULES_SINCE_EXPORTS_KNEW: readonly ModuleId[] = ['counts'];

/** The location row: its settings onto the new location (what kept_app may change), and its
 * modules (the row's `modules`). Name, kind, timezone and currency were chosen with the target. */
async function applyLocation(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  c.ids.match(String(row.id), c.locationId);
  const settable = [
    'address',
    'latitude',
    'longitude',
    'suggest_radius_m',
    'money_visible_to_viewers',
    'require_2fa',
    'long_unseen_months',
    'keep_room_photos',
    'languages',
    'icon',
  ];
  const fields = fieldsOf(def).filter((f) => settable.includes(f.column) && f.name in row);
  const { rows } = await c.client.query<{ col: string }>(
    `SELECT col FROM unnest($1::text[]) col
      WHERE has_column_privilege('public.locations', col, 'UPDATE')`,
    [fields.map((f) => f.column)],
  );
  const allowed = new Set(rows.map((r) => r.col));
  const sets: string[] = [];
  const vals: unknown[] = [c.locationId];
  for (const f of fields) {
    if (!allowed.has(f.column)) continue;
    const v = row[f.name];
    if (f.column === 'languages' && (!Array.isArray(v) || v.length === 0)) continue;
    // #393: an icon the CHECK would refuse is left out, and the location keeps its own.
    if (
      f.column === 'icon' &&
      v !== null &&
      !(typeof v === 'string' && v.length <= 80 && ICON_REF.test(v))
    ) {
      continue;
    }
    vals.push(f.kind === 'json' ? JSON.stringify(v) : v);
    sets.push(`"${f.column}" = $${vals.length}`);
  }
  if (sets.length > 0) {
    await c.client.query(`UPDATE public.locations SET ${sets.join(', ')} WHERE id = $1`, vals);
  }
  const ours = (list: unknown[]) =>
    list.filter((m): m is string => (MODULE_IDS as readonly string[]).includes(String(m)));
  const modules = Array.isArray(row.modules) ? ours(row.modules) : null;
  // Only the modules the export knew about are set (#506): one it never heard of keeps the
  // target's own switch (or its preset). An export made before `modulesKnown` knew every module
  // but Counts.
  const known = Array.isArray(row.modulesKnown)
    ? ours(row.modulesKnown)
    : MODULE_IDS.filter((m) => !MODULES_SINCE_EXPORTS_KNEW.includes(m));
  if (modules) {
    await c.client.query(
      `INSERT INTO public.location_modules (location_id, module, enabled, enabled_at)
       SELECT $1, m, m = ANY($3::text[]), CASE WHEN m = ANY($3::text[]) THEN now() END
         FROM unnest($2::text[]) AS m
       ON CONFLICT (location_id, module) DO UPDATE
         SET enabled = excluded.enabled,
             enabled_at = CASE WHEN excluded.enabled AND NOT location_modules.enabled THEN now()
                               WHEN excluded.enabled THEN location_modules.enabled_at END
       WHERE location_modules.enabled IS DISTINCT FROM excluded.enabled`,
      [c.locationId, known, modules],
    );
  }
  return { status: 'matched', newId: c.locationId };
}

// ---------------------------------------------------------------------------------------------
// Location rows that need a rule of their own
// ---------------------------------------------------------------------------------------------

/**
 * A merged compartment's cell with each part's place as an id of this import. A part's place is in
 * the trash, so an export without the trash doesn't hold it: its id still becomes a new one, of no
 * place, and a split makes the place again (#425). No id of the old server stays in the cell.
 */
export function cellImported(cell: unknown, ids: IdMap): unknown {
  const parts = (cell as { parts?: unknown } | null)?.parts;
  if (!Array.isArray(parts)) return cell;
  return {
    ...(cell as object),
    parts: parts.map((p) =>
      isUuid((p as { placeId?: unknown } | null)?.placeId)
        ? { ...p, placeId: ids.of(p.placeId) }
        : p,
    ),
  };
}

async function applyPlace(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  if (row.isUnplaced === true) {
    c.ids.match(String(row.id), c.unplacedId);
    return { status: 'matched', newId: c.unplacedId };
  }
  return writeGeneric(c, def, { ...row, cell: cellImported(row.cell, c.ids) });
}

async function applyThing(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  const container = typeof row.containerId === 'string' && c.known.has(row.containerId);
  const place = typeof row.placeId === 'string' && c.known.has(row.placeId);
  // Exactly one parent (things_one_parent_chk): a container not here leaves it in Unplaced.
  const override = container
    ? { place_id: null }
    : { container_id: null, place_id: place ? c.ids.of(row.placeId as string) : c.unplacedId };
  return writeGeneric(c, def, row, override);
}

async function applyCode(c: ApplyCtx, row: Row): Promise<Applied> {
  const code = typeof row.code === 'string' ? row.code.trim().toUpperCase() : '';
  // Already here (a resumed chunk): ours, so nothing to do.
  const { rowCount } = await c.client.query(
    'SELECT 1 FROM public.short_ids WHERE code = $1 AND location_id = $2',
    [code, c.locationId],
  );
  if ((rowCount ?? 0) > 0) return { status: 'existing', newId: null };
  const ref = (v: unknown) => (typeof v === 'string' && c.known.has(v) ? c.ids.of(v) : null);
  const state = row.state === 'blank' || row.state === 'retired' ? row.state : 'assigned';
  const thingId = ref(row.thingId);
  const placeId = thingId ? null : ref(row.placeId);
  const imported: ImportedCode = {
    code,
    state: state === 'assigned' && !thingId && !placeId ? 'retired' : state,
    thingId,
    placeId,
    isPrimary: row.isPrimary === true,
    printedAt: typeof row.printedAt === 'string' ? row.printedAt : null,
  };
  const outcome = await adoptCode(c.client, c.runId, c.locationId, imported);
  if (outcome === 'dropped') return { status: 'skipped', reason: 'code_taken' };
  return { status: 'inserted', newId: null, code: outcome };
}

// ---------------------------------------------------------------------------------------------
// Condition reports (D238)
// ---------------------------------------------------------------------------------------------
//
// A finished report is locked (0125: no policy lets kept_app add, change or remove its rooms, and
// a trigger refuses its photos), so the importer writes it as a request would: open, as the
// importing person (app_insert allows no other), then its rooms, then its photos with the other
// attachments, and last finishReport() stamps the exported `finishedAt` (app_update: once, by the
// person, who becomes its `finished_by` as they are every row's `created_by`). No policy,
// grant or trigger changes for this, so nothing can reopen or edit a finished report.

/** A report row, written open: finishReport() finishes it after its rooms and photos. */
async function applyConditionReport(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  return writeGeneric(c, def, row, { finished_at: null });
}

/**
 * Finishes imported report `oldId` at `finishedAt`, as the importing person; true when it did.
 * Only an open report changes (the policy and the WHERE), so a resumed job finishes nothing twice.
 */
export async function finishReport(
  c: Pick<ApplyCtx, 'client' | 'ids'>,
  oldId: string,
  finishedAt: string,
): Promise<boolean> {
  const { rowCount } = await c.client.query(
    `UPDATE public.condition_reports
        SET finished_at = $2, finished_by = kept.current_user_id()
      WHERE id = $1 AND finished_at IS NULL`,
    [c.ids.of(oldId), finishedAt],
  );
  return (rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------
// Moves (D251)
// ---------------------------------------------------------------------------------------------
//
// Boxes go only into an open move (0137's app_insert), so a done move is written open, as the
// importing person, its boxes added, and last finishMove() marks it done at the exported time
// (app_update), as a person reopening and closing it would. A move to another location names a
// location the export doesn't hold: it comes in as a move within the new location (no
// `to_location_id`), and its boxes' rooms, places of that other location, as not chosen yet.
// Who last changed a box's state (`state_by`) is the importing person, as for every
// imported row's maker; when it changed (`state_at`) is the exported time, so a late offline
// change on the new server is still ordered against it (D112).

/** A move, written open: finishMove() marks a done one done after its boxes. */
async function applyMove(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  return writeGeneric(c, def, row, { status: 'active', finished_at: null });
}

/** A box row: its move and its container must be in the import (else it is left out). */
async function applyMoveBox(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  const move = typeof row.moveId === 'string' && c.known.has(row.moveId);
  const box = typeof row.containerId === 'string' && c.known.has(row.containerId);
  if (!move || !box) return { status: 'skipped', reason: 'its move or its box is not imported' };
  return writeGeneric(c, def, row, { state_by: { sql: 'kept.current_user_id()' } });
}

/**
 * Marks imported move `oldId` done at `finishedAt`; true when it did. Only a move still open
 * changes (the WHERE), so a resumed job marks nothing twice.
 */
export async function finishMove(
  c: Pick<ApplyCtx, 'client' | 'ids'>,
  oldId: string,
  finishedAt: string,
): Promise<boolean> {
  const { rowCount } = await c.client.query(
    `UPDATE public.moves SET status = 'done', finished_at = $2
      WHERE id = $1 AND status = 'active'`,
    [c.ids.of(oldId), finishedAt],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * The Inbox items the imported drafts wait on (#730). An export carries a thing's and a
 * purchase's `review_state`, not the Inbox's open decisions (registry.ts), so a draft would come
 * in with nothing to accept it by: each draft thing not in the trash gets an open `draft` item
 * (naming its purchase when that is a draft too, as `draft_thing`'s do, so Accept confirms it), and
 * each draft purchase no such thing holds (a receipt capture's) an open `receipt` item. A capture's
 * draft and a connection's are the same rows; the item's source (a token of the old server) and
 * an extraction's suggestions don't travel. All in one batch, the run's, created by the importing
 * person. `ON CONFLICT DO NOTHING` (inbox_open_subject_uq): a resumed run opens nothing twice.
 * A draft in the trash gets its item too, as a discard leaves it (inbox/service.ts): the Inbox
 * hides it while the draft is in the trash and shows it again once restored; and its draft
 * purchase is that draft's, not a receipt to review.
 * Answers how many it opened.
 */
export async function openImportedDrafts(
  client: pg.ClientBase,
  locationId: string,
  batchId: string,
): Promise<number> {
  const drafts = await client.query(
    `INSERT INTO public.inbox_items (location_id, kind, thing_id, purchase_id, batch_id, created_by)
     SELECT t.location_id, 'draft', t.id, p.id, $2, kept.current_user_id()
       FROM public.things t
       LEFT JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id
       LEFT JOIN public.purchases p ON p.id = pl.purchase_id AND p.review_state = 'draft'
      WHERE t.location_id = $1 AND t.review_state = 'draft'
      ORDER BY t.created_at, t.id
     ON CONFLICT DO NOTHING`,
    [locationId, batchId],
  );
  const receipts = await client.query(
    `INSERT INTO public.inbox_items (location_id, kind, purchase_id, batch_id, created_by)
     SELECT p.location_id, 'receipt', p.id, $2, kept.current_user_id()
       FROM public.purchases p
      WHERE p.location_id = $1 AND p.review_state = 'draft'
        AND NOT EXISTS (
          SELECT 1 FROM public.purchase_lines pl
            JOIN public.things t ON t.purchase_line_id = pl.id
           WHERE pl.purchase_id = p.id AND t.review_state = 'draft')
      ORDER BY p.created_at, p.id
     ON CONFLICT DO NOTHING`,
    [locationId, batchId],
  );
  return (drafts.rowCount ?? 0) + (receipts.rowCount ?? 0);
}

/** Why a sheet template or printer profile of the export can't be made in the account, or
 * null. */
async function refuseLabelSetup(
  c: ApplyCtx,
  entity: 'label-templates' | 'printer-profiles',
  table: string,
  row: Row,
): Promise<string | null> {
  const { rows } = await c.client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public."${table}" WHERE owner_account_id = $1`,
    [c.accountId],
  );
  if ((rows[0]?.n ?? 0) >= MAX_PER_ACCOUNT) {
    return `the account keeps at most ${MAX_PER_ACCOUNT} of these`;
  }
  if (entity === 'printer-profiles') return null;
  const n = (k: string) => (typeof row[k] === 'number' ? (row[k] as number) : Number.NaN);
  const check = sheetCheck({
    name: String(row.name ?? ''),
    page: { w: n('pageW'), h: n('pageH') },
    cols: n('cols'),
    rows: n('rows'),
    cell: { w: n('cellW'), h: n('cellH') },
    gap: { x: n('gapX'), y: n('gapY') },
    margin: {
      top: n('marginTop'),
      bottom: n('marginBottom'),
      left: n('marginLeft'),
      right: n('marginRight'),
    },
  });
  return check.ok ? null : `its figures don't add up to its page (${check.problems.join(', ')})`;
}

/**
 * Writes one row of `entity`. Throws when the database refuses it (the caller rolls the row's
 * savepoint back and reports it).
 */
export async function applyRow(c: ApplyCtx, entity: ExportEntity, row: Row): Promise<Applied> {
  const def = entityDef(entity);
  if (!def) return { status: 'skipped', reason: 'not an entity this server writes' };
  switch (entity) {
    case 'location':
      return applyLocation(c, def, row);
    case 'types':
      return applyType(c, def, row);
    case 'type-fields':
      return applyTypeField(c, def, row);
    case 'place-kinds':
      return applyPlaceKind(c, def, row);
    case 'brands':
    case 'vendors':
    case 'tags':
      return matchOrMake(c, def, row, () =>
        findInAccount(c, byName(def.table), [c.accountId, row.name]),
      );
    case 'templates':
      // A thing template and a place template may share a name (an export before 1.14 has
      // only thing templates).
      return matchOrMake(c, def, row, () =>
        findInAccount(
          c,
          `SELECT id FROM public.templates
            WHERE owner_account_id = $1 AND kept.normalize(name) = kept.normalize($2)
              AND applies_to = $3
            ORDER BY id LIMIT 1`,
          [c.accountId, row.name, row.appliesTo === 'place' ? 'place' : 'thing'],
        ),
      );
    case 'label-templates':
    case 'printer-profiles':
      // Matched by name, like the account's other registries: importing into an account that
      // already has "Hall laser printer" keeps its own calibration. One that matches nothing is
      // made only under the account's cap, and a sheet only when its figures add up, as the
      // routes require (labels/sheets.ts).
      return matchOrMake(
        c,
        def,
        row,
        () => findInAccount(c, byName(def.table), [c.accountId, row.name]),
        () => refuseLabelSetup(c, entity, def.table, row),
      );
    case 'people':
      return matchOrMake(c, def, row, () =>
        findInAccount(c, byName('people', 'display_name'), [c.accountId, row.displayName]),
      );
    case 'person-contacts':
      return applyPersonContact(c, def, row);
    case 'places':
      return applyPlace(c, def, row);
    case 'things':
      return applyThing(c, def, row);
    case 'codes':
      return applyCode(c, row);
    case 'condition-reports':
      return applyConditionReport(c, def, row);
    case 'attachments':
      // #432: a template's picture comes only with a template this import made. A template it
      // matched to one already here keeps its own picture: changing that is for the admins of
      // every location it is shared with (D177, D399), not for whoever imports.
      if (typeof row.placeTemplateId === 'string' && c.ids.isMatched(row.placeTemplateId)) {
        return { status: 'skipped', reason: 'the picture of a template already here' };
      }
      return writeGeneric(c, def, row);
    case 'map-nodes':
      return applyMapNode(c, def, row);
    case 'moves':
      return applyMove(c, def, row);
    case 'move-boxes':
      return applyMoveBox(c, def, row);
    default:
      return writeGeneric(c, def, row);
  }
}

/** A map layout row (1.x, D237): only for a room, place or thing the import holds; standing on
 * something the import left out, it stands on the floor. */
async function applyMapNode(c: ApplyCtx, def: EntityDef, row: Row): Promise<Applied> {
  const subject = [row.placeId, row.thingId].find((v): v is string => typeof v === 'string');
  if (!subject || !c.known.has(subject)) {
    return { status: 'skipped', reason: 'its place or thing is not imported' };
  }
  const host = typeof row.hostId === 'string' && c.known.has(row.hostId) ? row.hostId : null;
  return writeGeneric(c, def, { ...row, hostId: host });
}

/** Remembers what a source id became (import_source_ids), where that table names the entity. */
export async function rememberSourceId(
  c: ApplyCtx,
  entity: ExportEntity,
  oldId: string,
  newId: string,
): Promise<void> {
  const type = SOURCE_ID_TYPES[entity];
  if (!type) return;
  await c.client.query(
    `INSERT INTO public.import_source_ids (location_id, source, source_id, entity_type, entity_id,
                                           run_id)
     VALUES ($1, 'kept_zip', $2, $3, $4, $5)
     ON CONFLICT DO NOTHING`,
    [c.locationId, oldId.toLowerCase(), type, newId, c.runId],
  );
}

// ---------------------------------------------------------------------------------------------
// Order
// ---------------------------------------------------------------------------------------------

/** The fields of an entity's rows that name rows of the same entity. */
const SELF_REFS: Partial<Record<ExportEntity, readonly string[]>> = {
  places: ['parentId'],
  things: ['containerId', 'splitFromId', 'mergedIntoId'],
  types: ['parentId', 'copiedFromId'],
  'expiring-documents': ['supersededById'],
};

export const needsOrder = (entity: ExportEntity): boolean =>
  entity in SELF_REFS || entity === 'codes';

/** A thing's or place's primary code first, so a secondary adopted before it never becomes the
 * primary (the adopt door makes the first assigned code of a target its primary). */
const primaryFirst = (r: Row): number => (r.isPrimary === true && r.state === 'assigned' ? 0 : 1);

/**
 * Rows in an order where each row comes after the rows of its own entity it names, otherwise as
 * they came (stable). A cycle (which the database refuses anyway) is broken where it is found.
 */
export function sortRows(entity: ExportEntity, rows: Row[]): Row[] {
  if (entity === 'codes') return [...rows].sort((x, y) => primaryFirst(x) - primaryFirst(y));
  const refs = SELF_REFS[entity];
  if (!refs) return rows;
  const byId = new Map<string, Row>();
  for (const r of rows) if (typeof r.id === 'string') byId.set(r.id.toLowerCase(), r);
  const out: Row[] = [];
  const state = new Map<Row, 1 | 2>();
  for (const start of rows) {
    if (state.get(start) === 2) continue;
    // Iterative depth-first: a row's references first.
    const stack: { row: Row; next: number }[] = [{ row: start, next: 0 }];
    state.set(start, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1] as { row: Row; next: number };
      if (top.next < refs.length) {
        const ref = top.row[refs[top.next] as string];
        top.next += 1;
        const dep = typeof ref === 'string' ? byId.get(ref.toLowerCase()) : undefined;
        if (dep && !state.has(dep)) {
          state.set(dep, 1);
          stack.push({ row: dep, next: 0 });
        }
        continue;
      }
      state.set(top.row, 2);
      out.push(top.row);
      stack.pop();
    }
  }
  return out;
}
