import {
  CALIBRATION_LIMITS,
  customStockId,
  isCustomStockKey,
  LABEL_STOCKS,
  type LabelStock,
  SHEET_LIMITS,
  type SheetTemplate,
  sheetCheck,
  stockFromTemplate,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { checkVersion, encodeCursor, paginate, paginationQuery } from '../http/conventions.js';
import { AppError, invalid, notFound } from '../http/errors.js';
import { filterOf, manyOf, matchOf, notOf } from '../http/list-filters.js';
import {
  auditRegistry,
  lastChangedBy,
  requireAccount,
  type WriteCtx,
} from '../registries/account.js';

// Sheet templates and printer profiles (#389). The web contract is
// apps/web/src/api/capture/types.ts "label templates".
//
// GET    /api/v1/accounts/:accountId/label-templates    → {items: LabelTemplate[], next_cursor}
//        ?q&content&page&not&group&sort&dir&limit&cursor (the list standard)
// POST   /api/v1/accounts/:accountId/label-templates    → 201 LabelTemplate
// PATCH  /api/v1/label-templates/:id (If-Match)         → LabelTemplate
// DELETE /api/v1/label-templates/:id                    → 204
// GET    /api/v1/accounts/:accountId/printer-profiles   → {items: PrinterProfile[], next_cursor}
//        ?q&corrected&not&sort&dir&limit&cursor
// POST   /api/v1/accounts/:accountId/printer-profiles   → 201 PrinterProfile
// PATCH  /api/v1/printer-profiles/:id (If-Match)        → PrinterProfile
// DELETE /api/v1/printer-profiles/:id                   → 204
//
// Both belong to an owner account (0184): read by whoever sees a location of it (404 otherwise),
// made and changed by whoever may print labels in one (`labels.use`; a viewer is a 403), deleted
// by its owners and admins (`registries-types.manage`). Writes are audited at the account, as
// its registries are. A template's figures must add up to its page (sheetCheck): a 400 names
// the axis and the mismatch, so the form shows it rather than Kept changing a figure. A batch
// names a template by `custom_<id>` and prints only on one of its location's account. A
// printer profile is chosen when printing; nothing stores it on a batch.

/** At most this many of each per account (a create past it is a 400; an import skips it). */
export const MAX_PER_ACCOUNT = 100;

const DELETE_HINT = 'Only owners and admins delete sheet templates and printers.';
const WRITE_HINT = 'Viewers can’t change sheet templates or printers.';

const mm = (min: number, max: number) => z.number().finite().min(min).max(max);
const Name = z.string().trim().min(1).max(SHEET_LIMITS.name);
const Space = mm(SHEET_LIMITS.space.min, SHEET_LIMITS.space.max);

export const TemplateBody = z.strictObject({
  name: Name,
  page: z.strictObject({
    w: mm(SHEET_LIMITS.page.min, SHEET_LIMITS.page.max),
    h: mm(SHEET_LIMITS.page.min, SHEET_LIMITS.page.max),
  }),
  cols: z.number().int().min(1).max(SHEET_LIMITS.cols),
  rows: z.number().int().min(1).max(SHEET_LIMITS.rows),
  cell: z.strictObject({
    w: mm(SHEET_LIMITS.cell.min, SHEET_LIMITS.cell.max),
    h: mm(SHEET_LIMITS.cell.min, SHEET_LIMITS.cell.max),
  }),
  gap: z.strictObject({ x: Space, y: Space }),
  margin: z.strictObject({ top: Space, bottom: Space, left: Space, right: Space }),
});
export const TemplatePatch = TemplateBody.partial().refine(
  (b) => Object.keys(b).length > 0,
  'Nothing to change.',
);

export const LabelTemplateSchema = TemplateBody.extend({
  id: z.uuid(),
  accountId: z.uuid(),
  rowVersion: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LabelTemplate = z.infer<typeof LabelTemplateSchema>;

const Offset = mm(-CALIBRATION_LIMITS.offset, CALIBRATION_LIMITS.offset);
const Scale = mm(CALIBRATION_LIMITS.scaleMin, CALIBRATION_LIMITS.scaleMax);

export const PrinterBody = z.strictObject({
  name: Name,
  offsetX: Offset.optional(),
  offsetY: Offset.optional(),
  scaleX: Scale.optional(),
  scaleY: Scale.optional(),
});
export const PrinterPatch = PrinterBody.partial().refine(
  (b) => Object.keys(b).length > 0,
  'Nothing to change.',
);

export const PrinterProfileSchema = z.object({
  id: z.uuid(),
  accountId: z.uuid(),
  name: z.string(),
  offsetX: z.number(),
  offsetY: z.number(),
  scaleX: z.number(),
  scaleY: z.number(),
  rowVersion: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PrinterProfile = z.infer<typeof PrinterProfileSchema>;

/** Hundredths of a millimetre (or of a per cent) are as fine as a printer goes. */
const r2 = (n: number) => Math.round(n * 100) / 100;

type TemplateRow = {
  id: string;
  owner_account_id: string;
  name: string;
  page_w: number;
  page_h: number;
  cols: number;
  rows: number;
  cell_w: number;
  cell_h: number;
  gap_x: number;
  gap_y: number;
  margin_top: number;
  margin_bottom: number;
  margin_left: number;
  margin_right: number;
  row_version: number;
  created_at: Date;
  updated_at: Date;
};

type PrinterRow = {
  id: string;
  owner_account_id: string;
  name: string;
  offset_x: number;
  offset_y: number;
  scale_x: number;
  scale_y: number;
  row_version: number;
  created_at: Date;
  updated_at: Date;
};

const sheetOf = (r: TemplateRow): SheetTemplate => ({
  name: r.name,
  page: { w: r.page_w, h: r.page_h },
  cols: r.cols,
  rows: r.rows,
  cell: { w: r.cell_w, h: r.cell_h },
  gap: { x: r.gap_x, y: r.gap_y },
  margin: {
    top: r.margin_top,
    bottom: r.margin_bottom,
    left: r.margin_left,
    right: r.margin_right,
  },
});

const templateOf = (r: TemplateRow): LabelTemplate => ({
  id: r.id,
  accountId: r.owner_account_id,
  ...sheetOf(r),
  rowVersion: r.row_version,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const printerOf = (r: PrinterRow): PrinterProfile => ({
  id: r.id,
  accountId: r.owner_account_id,
  name: r.name,
  offsetX: r.offset_x,
  offsetY: r.offset_y,
  scaleX: r.scale_x,
  scaleY: r.scale_y,
  rowVersion: r.row_version,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

/** A template's columns, as the audit diff stores them (snake_case, no ids or bookkeeping). */
const templateImage = (r: TemplateRow) => ({
  name: r.name,
  page_w: r.page_w,
  page_h: r.page_h,
  cols: r.cols,
  rows: r.rows,
  cell_w: r.cell_w,
  cell_h: r.cell_h,
  gap_x: r.gap_x,
  gap_y: r.gap_y,
  margin_top: r.margin_top,
  margin_bottom: r.margin_bottom,
  margin_left: r.margin_left,
  margin_right: r.margin_right,
});

const printerImage = (r: PrinterRow) => ({
  name: r.name,
  offset_x: r.offset_x,
  offset_y: r.offset_y,
  scale_x: r.scale_x,
  scale_y: r.scale_y,
});

/** 400 unless the figures add up to the page (the mismatch in the details). */
function requireAddsUp(sheet: SheetTemplate) {
  const check = sheetCheck(sheet);
  if (check.ok) return;
  throw new AppError(
    'validation',
    400,
    "The sheet's figures don't add up to its page: check the margins, gaps and label size.",
    { problems: check.problems, across: r2(check.across), down: r2(check.down) },
  );
}

const roundSheet = (s: SheetTemplate): SheetTemplate => ({
  name: s.name.trim(),
  page: { w: r2(s.page.w), h: r2(s.page.h) },
  cols: s.cols,
  rows: s.rows,
  cell: { w: r2(s.cell.w), h: r2(s.cell.h) },
  gap: { x: r2(s.gap.x), y: r2(s.gap.y) },
  margin: {
    top: r2(s.margin.top),
    bottom: r2(s.margin.bottom),
    left: r2(s.margin.left),
    right: r2(s.margin.right),
  },
});

const sheetValues = (s: SheetTemplate) => [
  s.name,
  s.page.w,
  s.page.h,
  s.cols,
  s.rows,
  s.cell.w,
  s.cell.h,
  s.gap.x,
  s.gap.y,
  s.margin.top,
  s.margin.bottom,
  s.margin.left,
  s.margin.right,
];

/** 412: the row moved on between the version check and the write (the lock makes this a
 * backstop). */
const stale = (fields: string[]) =>
  new AppError('precondition_failed', 412, 'Reload to see the latest version.', {
    conflicts: fields,
  });

async function requireRoom(client: pg.ClientBase, table: string, accountId: string) {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.${table} WHERE owner_account_id = $1`,
    [accountId],
  );
  if ((rows[0]?.n ?? 0) >= MAX_PER_ACCOUNT) {
    throw invalid(`An account keeps at most ${MAX_PER_ACCOUNT} of these.`);
  }
}

// ---------------------------------------------------------------------------------------------
// Sheet templates
// ---------------------------------------------------------------------------------------------

/** What a label of a template prints, in SQL (label-templates.ts `contentForCell`). */
const CONTENT_SQL = `CASE WHEN least(t.cell_w, t.cell_h) < 15 THEN 'code'
                          WHEN t.cell_h < 25 OR t.cell_w < 45 THEN 'compact'
                          ELSE 'full' END`;
/** A template's paper, by name where it has one (layout.ts `pageSize`). */
const PAGE_SQL = `CASE WHEN t.page_w = 210 AND t.page_h = 297 THEN 'a4'
                       WHEN t.page_w = 215.9 AND t.page_h = 279.4 THEN 'letter'
                       ELSE 'other' END`;
/** A search by name: every account's lists are short, so a normalised substring will do. */
const NAME_SQL = `($2 = '' OR kept.normalize(t.name) LIKE '%' || kept.normalize($2) || '%')`;

export const TEMPLATE_CONTENTS = ['full', 'compact', 'code'] as const;
export const TEMPLATE_PAGES = ['a4', 'letter', 'other'] as const;
const LIST_SORTS = ['name', 'updated'] as const;

/** GET …/label-templates: the list standard's query (search, filters, grouping, sort, pages). */
export const TemplateListQuery = paginationQuery.extend({
  q: z.string().trim().max(200).optional(),
  content: manyOf(z.enum(TEMPLATE_CONTENTS)).optional(),
  page: manyOf(z.enum(TEMPLATE_PAGES)).optional(),
  not: notOf(['content', 'page'] as const).optional(),
  group: z.enum(['page', 'content']).optional(),
  sort: z.enum(LIST_SORTS).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
export type TemplateListQuery = z.infer<typeof TemplateListQuery>;

/** GET …/printer-profiles: search, with a correction or none, sort, pages. */
export const PrinterListQuery = paginationQuery.extend({
  q: z.string().trim().max(200).optional(),
  corrected: manyOf(z.enum(['yes', 'no'])).optional(),
  not: notOf(['corrected'] as const).optional(),
  sort: z.enum(LIST_SORTS).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
export type PrinterListQuery = z.infer<typeof PrinterListQuery>;

/** The ORDER BY of a list: the grouping's key first (so a group's rows are together), then the
 * sort (name A to Z, or the newest change first), then the id. */
function orderOf(group: string | null, sort: string | undefined, dir: string | undefined) {
  const updated = sort === 'updated';
  const desc = dir ? dir === 'desc' : updated;
  const by = updated ? 't.updated_at' : 't.name COLLATE "und-x-icu"';
  return `${group ? `${group}, ` : ''}${by} ${desc ? 'DESC' : 'ASC'}, t.id`;
}

/** The page's rows: at most a hundred a list, so an offset in the cursor pages it. */
function pageOfRows<T>(rows: T[], limit: number, offset: number) {
  return {
    items: rows.slice(0, limit),
    next_cursor: rows.length > limit ? encodeCursor(offset + limit) : null,
  };
}

const offsetOf = (after: unknown): number =>
  typeof after === 'number' && Number.isInteger(after) && after >= 0 ? after : 0;

export async function listTemplates(
  client: pg.ClientBase,
  accountId: string,
  query: TemplateListQuery,
): Promise<{ items: LabelTemplate[]; next_cursor: string | null }> {
  await requireAccount(client, accountId);
  const page = paginate(query);
  const offset = offsetOf(page.after);
  const content = filterOf(query.content, 'content', query.not);
  const paper = filterOf(query.page, 'page', query.not);
  const values: unknown[] = [accountId, query.q ?? '', page.limit + 1, offset];
  const where = ['t.owner_account_id = $1', NAME_SQL];
  if (content) {
    values.push(content.values);
    where.push(matchOf(`${CONTENT_SQL} = ANY ($${values.length}::text[])`, content.not));
  }
  if (paper) {
    values.push(paper.values);
    where.push(matchOf(`${PAGE_SQL} = ANY ($${values.length}::text[])`, paper.not));
  }
  const group =
    query.group === 'page' ? 't.page_w, t.page_h' : query.group === 'content' ? CONTENT_SQL : null;
  const { rows } = await client.query<TemplateRow>(
    `SELECT t.* FROM public.label_templates t
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderOf(group, query.sort, query.dir)}
      LIMIT $3 OFFSET $4`,
    values,
  );
  const out = pageOfRows(rows, page.limit, offset);
  return { items: out.items.map(templateOf), next_cursor: out.next_cursor };
}

export async function createTemplate(
  ctx: WriteCtx,
  accountId: string,
  body: z.infer<typeof TemplateBody>,
): Promise<LabelTemplate> {
  const { client } = ctx;
  await requireAccount(client, accountId, 'labels.use', WRITE_HINT);
  const sheet = roundSheet(body);
  requireAddsUp(sheet);
  await requireRoom(client, 'label_templates', accountId);
  const { rows } = await client.query<TemplateRow>(
    `INSERT INTO public.label_templates
       (owner_account_id, created_by, name, page_w, page_h, cols, rows, cell_w, cell_h, gap_x,
        gap_y, margin_top, margin_bottom, margin_left, margin_right)
     VALUES ($1, kept.current_user_id(), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [accountId, ...sheetValues(sheet)],
  );
  const row = rows[0] as TemplateRow;
  await auditRegistry(ctx.tx, {
    accountId,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'label_template.create',
    entity: { type: 'label_template', id: row.id },
    after: templateImage(row),
    requestId: ctx.requestId,
  });
  return templateOf(row);
}

/** The row the caller can see, or 404; `lock` takes it FOR UPDATE, so two writes to it wait
 * on each other and the second sees the first's row_version. */
async function templateRow(client: pg.ClientBase, id: string, lock = false): Promise<TemplateRow> {
  const { rows } = await client.query<TemplateRow>(
    `SELECT * FROM public.label_templates WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound();
  return row;
}

export async function updateTemplate(
  ctx: WriteCtx,
  id: string,
  expected: number,
  body: Partial<z.infer<typeof TemplateBody>>,
): Promise<LabelTemplate> {
  const { client } = ctx;
  const seen = await templateRow(client, id);
  await requireAccount(client, seen.owner_account_id, 'labels.use', WRITE_HINT);
  const before = await templateRow(client, id, true);
  if (before.row_version !== expected) {
    checkVersion(
      { rowVersion: before.row_version },
      expected,
      Object.keys(body),
      await lastChangedBy(client, 'label_template', id),
    );
  }
  const sheet = roundSheet({ ...sheetOf(before), ...body });
  requireAddsUp(sheet);
  const { rows } = await client.query<TemplateRow>(
    `UPDATE public.label_templates
        SET name = $2, page_w = $3, page_h = $4, cols = $5, rows = $6, cell_w = $7, cell_h = $8,
            gap_x = $9, gap_y = $10, margin_top = $11, margin_bottom = $12, margin_left = $13,
            margin_right = $14
      WHERE id = $1 AND row_version = $15 RETURNING *`,
    [id, ...sheetValues(sheet), expected],
  );
  const after = rows[0];
  if (!after) throw stale(Object.keys(body));
  await auditRegistry(ctx.tx, {
    accountId: before.owner_account_id,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'label_template.update',
    entity: { type: 'label_template', id },
    before: templateImage(before),
    after: templateImage(after),
    requestId: ctx.requestId,
  });
  return templateOf(after);
}

export async function deleteTemplate(ctx: WriteCtx, id: string): Promise<void> {
  const { client } = ctx;
  const seen = await templateRow(client, id);
  await requireAccount(client, seen.owner_account_id, 'registries-types.manage', DELETE_HINT);
  const before = await templateRow(client, id, true);
  const { rowCount } = await client.query('DELETE FROM public.label_templates WHERE id = $1', [id]);
  if (!rowCount) throw notFound();
  await auditRegistry(ctx.tx, {
    accountId: before.owner_account_id,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'label_template.delete',
    entity: { type: 'label_template', id },
    before: templateImage(before),
    requestId: ctx.requestId,
  });
}

/**
 * The stock a batch of `locationId` prints on: a built-in, or a template of the location's
 * account the caller can see. Anything else is a 400, the same for a template of another
 * household as for none at all.
 */
export async function stockForLocation(
  client: pg.ClientBase,
  locationId: string,
  key: string,
): Promise<LabelStock> {
  const builtin = LABEL_STOCKS.find((s) => s.key === key);
  if (builtin) return builtin;
  const id = isCustomStockKey(key) ? customStockId(key) : null;
  if (id) {
    const { rows } = await client.query<TemplateRow>(
      `SELECT t.* FROM public.label_templates t
         JOIN public.locations l ON l.owner_account_id = t.owner_account_id
        WHERE t.id = $1 AND l.id = $2`,
      [id, locationId],
    );
    const row = rows[0];
    if (row) return stockFromTemplate(row.id, sheetOf(row));
  }
  throw invalid('stock: an unknown stock.');
}

// ---------------------------------------------------------------------------------------------
// Printer profiles
// ---------------------------------------------------------------------------------------------

export async function listPrinters(
  client: pg.ClientBase,
  accountId: string,
  query: PrinterListQuery,
): Promise<{ items: PrinterProfile[]; next_cursor: string | null }> {
  await requireAccount(client, accountId);
  const page = paginate(query);
  const offset = offsetOf(page.after);
  const corrected = filterOf(query.corrected, 'corrected', query.not);
  const values: unknown[] = [accountId, query.q ?? '', page.limit + 1, offset];
  const where = ['t.owner_account_id = $1', NAME_SQL];
  if (corrected) {
    values.push(corrected.values);
    const state = `CASE WHEN t.offset_x = 0 AND t.offset_y = 0 AND t.scale_x = 100
                             AND t.scale_y = 100 THEN 'no' ELSE 'yes' END`;
    where.push(matchOf(`${state} = ANY ($${values.length}::text[])`, corrected.not));
  }
  const { rows } = await client.query<PrinterRow>(
    `SELECT t.* FROM public.printer_profiles t
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderOf(null, query.sort, query.dir)}
      LIMIT $3 OFFSET $4`,
    values,
  );
  const out = pageOfRows(rows, page.limit, offset);
  return { items: out.items.map(printerOf), next_cursor: out.next_cursor };
}

export async function createPrinter(
  ctx: WriteCtx,
  accountId: string,
  body: z.infer<typeof PrinterBody>,
): Promise<PrinterProfile> {
  const { client } = ctx;
  await requireAccount(client, accountId, 'labels.use', WRITE_HINT);
  await requireRoom(client, 'printer_profiles', accountId);
  const { rows } = await client.query<PrinterRow>(
    `INSERT INTO public.printer_profiles
       (owner_account_id, created_by, name, offset_x, offset_y, scale_x, scale_y)
     VALUES ($1, kept.current_user_id(), $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      accountId,
      body.name.trim(),
      r2(body.offsetX ?? 0),
      r2(body.offsetY ?? 0),
      r2(body.scaleX ?? 100),
      r2(body.scaleY ?? 100),
    ],
  );
  const row = rows[0] as PrinterRow;
  await auditRegistry(ctx.tx, {
    accountId,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'printer_profile.create',
    entity: { type: 'printer_profile', id: row.id },
    after: printerImage(row),
    requestId: ctx.requestId,
  });
  return printerOf(row);
}

/** The row the caller can see, or 404; `lock` takes it FOR UPDATE, so two writes to it wait
 * on each other and the second sees the first's row_version. */
async function printerRow(client: pg.ClientBase, id: string, lock = false): Promise<PrinterRow> {
  const { rows } = await client.query<PrinterRow>(
    `SELECT * FROM public.printer_profiles WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound();
  return row;
}

export async function updatePrinter(
  ctx: WriteCtx,
  id: string,
  expected: number,
  body: Partial<z.infer<typeof PrinterBody>>,
): Promise<PrinterProfile> {
  const { client } = ctx;
  const seen = await printerRow(client, id);
  await requireAccount(client, seen.owner_account_id, 'labels.use', WRITE_HINT);
  const before = await printerRow(client, id, true);
  if (before.row_version !== expected) {
    checkVersion(
      { rowVersion: before.row_version },
      expected,
      Object.keys(body),
      await lastChangedBy(client, 'printer_profile', id),
    );
  }
  const { rows } = await client.query<PrinterRow>(
    `UPDATE public.printer_profiles
        SET name = $2, offset_x = $3, offset_y = $4, scale_x = $5, scale_y = $6
      WHERE id = $1 AND row_version = $7 RETURNING *`,
    [
      id,
      body.name?.trim() ?? before.name,
      r2(body.offsetX ?? before.offset_x),
      r2(body.offsetY ?? before.offset_y),
      r2(body.scaleX ?? before.scale_x),
      r2(body.scaleY ?? before.scale_y),
      expected,
    ],
  );
  const after = rows[0];
  if (!after) throw stale(Object.keys(body));
  await auditRegistry(ctx.tx, {
    accountId: before.owner_account_id,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'printer_profile.update',
    entity: { type: 'printer_profile', id },
    before: printerImage(before),
    after: printerImage(after),
    requestId: ctx.requestId,
  });
  return printerOf(after);
}

export async function deletePrinter(ctx: WriteCtx, id: string): Promise<void> {
  const { client } = ctx;
  const seen = await printerRow(client, id);
  await requireAccount(client, seen.owner_account_id, 'registries-types.manage', DELETE_HINT);
  const before = await printerRow(client, id, true);
  const { rowCount } = await client.query('DELETE FROM public.printer_profiles WHERE id = $1', [
    id,
  ]);
  if (!rowCount) throw notFound();
  await auditRegistry(ctx.tx, {
    accountId: before.owner_account_id,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'printer_profile.delete',
    entity: { type: 'printer_profile', id },
    before: printerImage(before),
    requestId: ctx.requestId,
  });
}
