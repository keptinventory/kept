import {
  BUILTIN_PLACE_TEMPLATE_KEYS,
  BUILTIN_RACK_TEMPLATE_KEYS,
  builtinPlaceTemplate,
  builtinRackTemplate,
  type CompartmentCell,
  canTurn,
  cellsOf,
  DEFAULT_COMPARTMENT_NAMES,
  FURNITURE_KIND,
  fillPattern,
  isRackLayout,
  layoutProblem,
  newId,
  OUTER_SIZE_MAX_CM,
  outerSizeProblem,
  PATTERN_MAX,
  PLACE_ORIENTATIONS,
  type PlaceLayout,
  type PlaceOrientation,
  PRODUCT_URL_MAX,
  patternProblem,
  productUrlProblem,
  RACK_LIMITS,
  RACK_MOUNTS,
  RACK_NUMBERINGS,
  type RackLayout,
  rackUnitsProblem,
  type TemplateLayout,
  templateLayoutProblem,
  usesParent,
  withCount,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { actorOf } from '../audit/actor.js';
import { audited } from '../audit/audited.js';
import {
  type AccountUndoArgs,
  changedSince,
  lastChangedBy,
  notUndoable,
  registerAccountUndo,
  type UndoArgs,
  undoableUntil,
  undoConflict,
} from '../audit/undo.js';
import { checkCodes } from '../codes/format-rule.js';
import { codeOf, ruleFor } from '../codes/service.js';
import { assertClientId, checkVersion } from '../http/conventions.js';
import { AppError, conflict, forbidden, invalid, notFound, pgErrorOf } from '../http/errors.js';
import { requireCan, requireMembership } from '../locations/access.js';
import { lastInCustomOrder } from '../places/order.js';
import {
  type Ctx,
  KIND_KEY,
  lockTree,
  NAME,
  requireKind,
  requireParent,
  UNDER_UNPLACED,
} from '../places/service.js';
import { type PlaceRow, requirePlace } from '../places/view.js';
import {
  auditRegistry,
  MANAGE_HINT,
  lastChangedBy as registryChangedBy,
  requireAccount,
  type WriteCtx,
} from '../registries/account.js';
import type { FileStorage } from '../storage/blob-store.js';
import { checkLocations, EDITABLE, locationsOf } from './service.js';
import {
  pictureFileOf,
  setTemplatePicture,
  type TemplatePicture,
  templatePictures,
} from './template-picture.js';

// Place templates (#238): storage furniture and a place for each of its compartments, made in
// one step. The layout, the counting order and the patterns are packages/shared
// place-templates.ts; this module stores the account's own templates and builds the places.
//
// The account's templates are rows of `templates` with `applies_to = 'place'`, shared into
// locations through `template_locations` under thing templates' rules and policies (0038, D177):
// members and above of a location use one shared with it; creating one is
// `registries-types.manage` in the account plus admin of each location it is shared into;
// changing or deleting it needs admin of every location it is shared with. The payload is
// `{layout, kindKey, compartmentKindKey, compartmentName, codePattern?}`. Built-in templates
// (cube shelves, a bookcase, a chest, a shelving unit) are code, not rows.
//
// Making furniture (POST /api/v1/locations/:locationId/places/from-template, `things.edit`, as
// a single place) creates the furniture and every compartment under one tree lock, each with its
// kind and name, numbered top left to bottom right on the grid as it stands, the furniture in
// Custom order so they show in that order. Own codes: the furniture's (`code`), and each
// compartment's from the code pattern with `{parent}` = the furniture's code, all checked
// against the location's format rule and for collisions before anything is written; the first
// that fails is named (`failed: {code, reason}`): 400 `rule`, 400 `duplicate` within the unit,
// 409 `taken` by something else here.
//
// Audit: one `place.create` on the furniture, undoable for 7 days, whose diff names the template,
// the layout and every compartment. Its Undo (undoFurnitureCreate, through undo/registry.ts's
// `place.create` handler) puts the furniture and its compartments in the trash as one batch and
// frees the own codes they were given, unless something was put in one, or any of them changed
// since. Template writes are account-level rows (`template.create`, `.update`, `.delete`); since
// #432 a place template's create and update are undoable for 7 days, by the account's owners and
// admins (registerPlaceTemplateUndo, below), as MCP's template tools are.
//
// #432 (1.14.9): a template also keeps an optional product link and outer size (columns
// `product_url`, `outer_size`) and a picture (template-picture.ts); furniture made from one of the
// account's templates names it in its layout (`templateId`), so its page can show the picture
// until it has a photo of its own. A compartment name may use `{parent}` (the furniture's code)
// and `{parent_name}` (its name), as a code pattern may.

const Whole = z.number().int();
export const LayoutSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('grid'), across: Whole, up: Whole }),
    z.strictObject({ kind: z.literal('levels'), count: Whole }),
    z.strictObject({ kind: z.literal('drawers'), count: Whole }),
    // #484: a rack in your own templates, as the built-in rack templates describe one.
    z.strictObject({
      kind: z.literal('rack'),
      units: Whole,
      width: z.union([z.literal(19), z.literal(10)]),
      numbering: z.enum(RACK_NUMBERINGS),
      mount: z.enum(RACK_MOUNTS),
    }),
  ])
  .superRefine((layout, ctx) => {
    const problem = templateLayoutProblem(layout);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

const PATTERN_HINTS: Record<string, string> = {
  unknown: 'A pattern uses {n}, {row}, {col}, {parent} (the furniture’s code) and {parent_name}.',
  braces: 'Check the braces: a placeholder is written like {n} or {col:02}.',
  empty: 'The pattern is empty.',
  indistinct: 'Use {n}, or {row} and {col}, so each compartment gets its own code.',
};

const patternHint = (pattern: string, code: boolean): string | null => {
  const problem = patternProblem(pattern, { code, distinct: code });
  return problem ? (PATTERN_HINTS[problem.reason] ?? 'Check the pattern.') : null;
};

const NamePattern = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .superRefine((p, ctx) => {
    const hint = patternHint(p, false);
    if (hint) ctx.addIssue({ code: 'custom', message: hint });
  });
const CodePattern = z
  .string()
  .trim()
  .min(1)
  .max(PATTERN_MAX)
  .superRefine((p, ctx) => {
    const hint = patternHint(p, true);
    if (hint) ctx.addIssue({ code: 'custom', message: hint });
  });

/** A product page (#432): a web link, up to 2,000 characters. */
const ProductUrl = z
  .string()
  .trim()
  .max(PRODUCT_URL_MAX)
  .refine((u) => !productUrlProblem(u), { message: 'A product link is a web page: https://…' });
const Side = z.number().int().min(1).max(OUTER_SIZE_MAX_CM);
/** The furniture's outside in whole centimetres (#432): any of the three, at least one. */
export const OuterSizeSchema = z
  .strictObject({ widthCm: Side.optional(), depthCm: Side.optional(), heightCm: Side.optional() })
  .refine((s) => !outerSizeProblem(s), { message: 'Give a width, depth or height.' });
export type OuterSizeBody = z.infer<typeof OuterSizeSchema>;

/**
 * A place template's payload as stored. Furniture names its compartments' kind and names; a rack
 * (#484) has no compartments, so it has neither, nor a code pattern. A rack template keeps this
 * shape (a rack layout, no compartment fields, no new key), so 1.14.8's strict reader, which
 * leaves out a payload it can't read, leaves out just that template.
 */
const PayloadShape = z.strictObject({
  layout: LayoutSchema,
  kindKey: KIND_KEY,
  compartmentKindKey: KIND_KEY.optional(),
  compartmentName: NamePattern.optional(),
  codePattern: CodePattern.nullable().optional(),
});

/** Compartment fields on furniture, none on a rack (#484). */
function compartmentsRule(
  p: {
    layout?: { kind: string } | undefined;
    compartmentKindKey?: string | undefined;
    compartmentName?: string | undefined;
    codePattern?: string | null | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (!p.layout) return;
  if (p.layout.kind === 'rack') {
    for (const key of ['compartmentKindKey', 'compartmentName', 'codePattern'] as const) {
      if (p[key] !== undefined && p[key] !== null) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'A rack has no compartments.' });
      }
    }
    return;
  }
  for (const key of ['compartmentKindKey', 'compartmentName'] as const) {
    if (p[key] === undefined) {
      ctx.addIssue({ code: 'custom', path: [key], message: 'Name the compartments.' });
    }
  }
}

export const PlaceTemplatePayload = PayloadShape.superRefine(compartmentsRule);
export type PlaceTemplatePayload = z.infer<typeof PayloadShape>;

const TemplateName = z.string().trim().min(1).max(80);
const LocationIds = z.array(z.uuid()).min(1, 'Share it with a location.').max(100);

export const CreatePlaceTemplateBody = PayloadShape.extend({
  id: z.uuid().optional(),
  name: TemplateName,
  locationIds: LocationIds,
  /** #432: the shop's page, the outside, and a picture (a photo uploaded to one of locationIds). */
  productUrl: ProductUrl.nullable().optional(),
  outerSize: OuterSizeSchema.nullable().optional(),
  pictureFileId: z.uuid().nullable().optional(),
}).superRefine(compartmentsRule);
export type CreatePlaceTemplateBody = z.infer<typeof CreatePlaceTemplateBody>;

export const UpdatePlaceTemplateBody = z
  .strictObject({
    name: TemplateName,
    layout: LayoutSchema,
    kindKey: KIND_KEY,
    compartmentKindKey: KIND_KEY,
    compartmentName: NamePattern,
    codePattern: CodePattern.nullable(),
    locationIds: LocationIds,
    productUrl: ProductUrl.nullable(),
    outerSize: OuterSizeSchema.nullable(),
    pictureFileId: z.uuid().nullable(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to change.' });
export type UpdatePlaceTemplateBody = z.infer<typeof UpdatePlaceTemplateBody>;

const LayoutOut = z.union([
  z.object({ kind: z.literal('grid'), across: z.number(), up: z.number() }),
  z.object({ kind: z.enum(['levels', 'drawers']), count: z.number() }),
  z.object({
    kind: z.literal('rack'),
    units: z.number(),
    width: z.union([z.literal(19), z.literal(10)]),
    numbering: z.enum(RACK_NUMBERINGS),
    mount: z.enum(RACK_MOUNTS),
  }),
]);
const OuterSizeOut = z.object({
  widthCm: z.number().optional(),
  depthCm: z.number().optional(),
  heightCm: z.number().optional(),
});
const PictureOut = z.object({
  fileId: z.uuid(),
  thumbUrl: z.string().nullable(),
  displayUrl: z.string().nullable(),
  /** Where its file is kept (the account view only: its editors). */
  locationId: z.uuid().optional(),
});
export const PlaceTemplateSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  layout: LayoutOut,
  kindKey: z.string(),
  /** Null for a rack (#484): it has no compartments. */
  compartmentKindKey: z.string().nullable(),
  compartmentName: z.string().nullable(),
  codePattern: z.string().nullable(),
  /** #432: the shop's page, the outside in centimetres, and its picture (or nulls). */
  productUrl: z.string().nullable(),
  outerSize: OuterSizeOut.nullable(),
  picture: PictureOut.nullable(),
});
export const AccountPlaceTemplateSchema = PlaceTemplateSchema.extend({
  locations: z.array(z.object({ id: z.uuid(), name: z.string() })),
  rowVersion: z.number().int(),
});
export type PlaceTemplate = z.infer<typeof PlaceTemplateSchema>;
export type AccountPlaceTemplate = z.infer<typeof AccountPlaceTemplateSchema>;

type Row = {
  id: string;
  owner_account_id: string;
  name: string;
  payload: Record<string, unknown>;
  product_url: string | null;
  outer_size: unknown;
  row_version: number;
};

const SELECT = `SELECT t.id, t.owner_account_id, t.name, t.payload, t.product_url, t.outer_size,
                       t.row_version
                  FROM public.templates t`;

/** A stored outer size read back, or null. */
function outerSizeOf(raw: unknown): OuterSizeBody | null {
  const p = OuterSizeSchema.safeParse(raw);
  return p.success ? p.data : null;
}

/** A stored payload as the API shows it, or null when it no longer reads as one (written by
 * hand or an import): such a row is left out rather than failing the list. */
function viewOf(
  r: Row,
  pictures: ReadonlyMap<string, TemplatePicture>,
  editor = false,
): PlaceTemplate | null {
  const parsed = PlaceTemplatePayload.safeParse(r.payload);
  if (!parsed.success) return null;
  const p = parsed.data;
  return {
    id: r.id,
    name: r.name,
    layout: p.layout,
    kindKey: p.kindKey,
    compartmentKindKey: p.compartmentKindKey ?? null,
    compartmentName: p.compartmentName ?? null,
    codePattern: p.codePattern ?? null,
    productUrl: r.product_url,
    outerSize: outerSizeOf(r.outer_size),
    picture: pictureView(pictures.get(r.id), editor),
  };
}

/** A picture as a list shows it: where its file is kept only to the template's editors. */
function pictureView(p: TemplatePicture | undefined, editor: boolean) {
  if (!p) return null;
  const { locationId, ...rest } = p;
  return editor ? { ...rest, locationId } : rest;
}

async function viewsOf(client: pg.ClientBase, files: FileStorage | null, rows: readonly Row[]) {
  const pictures = await templatePictures(
    client,
    files,
    rows.map((r) => r.id),
  );
  return rows.map((r) => viewOf(r, pictures)).filter((v): v is PlaceTemplate => v !== null);
}

async function accountViewsOf(
  client: pg.ClientBase,
  files: FileStorage | null,
  rows: readonly Row[],
) {
  const ids = rows.map((r) => r.id);
  const where = await locationsOf(client, ids);
  const pictures = await templatePictures(client, files, ids);
  const out: AccountPlaceTemplate[] = [];
  for (const r of rows) {
    const v = viewOf(r, pictures, true);
    if (v) out.push({ ...v, locations: where.get(r.id) ?? [], rowVersion: r.row_version });
  }
  return out;
}

/** GET /api/v1/place-templates?locationId: the account's place templates usable there (members
 * and above; anyone else, and a location they can't write in, gets none). */
export async function listUsable(
  client: pg.ClientBase,
  files: FileStorage | null,
  locationId: string,
) {
  const { rows } = await client.query<Row>(
    `${SELECT}
      WHERE t.archived_at IS NULL AND t.applies_to = 'place'
        AND EXISTS (SELECT 1 FROM public.template_locations tl
                     WHERE tl.template_id = t.id AND tl.location_id = $1
                       AND tl.location_id IN (SELECT kept.writable_location_ids()))
      ORDER BY t.name COLLATE "und-u-kn-true", t.id`,
    [locationId],
  );
  return viewsOf(client, files, rows);
}

/** GET /api/v1/accounts/:accountId/place-templates: those the caller can change. */
export async function listAccount(
  client: pg.ClientBase,
  files: FileStorage | null,
  accountId: string,
) {
  await requireAccount(client, accountId);
  const { rows } = await client.query<Row>(
    `${SELECT}
      WHERE t.owner_account_id = $1 AND t.archived_at IS NULL AND t.applies_to = 'place'
        AND ${EDITABLE}
      ORDER BY t.name COLLATE "und-u-kn-true", t.id`,
    [accountId],
  );
  return accountViewsOf(client, files, rows);
}

export async function accountView(
  client: pg.ClientBase,
  files: FileStorage | null,
  id: string,
): Promise<AccountPlaceTemplate> {
  const { rows } = await client.query<Row>(`${SELECT} WHERE t.id = $1`, [id]);
  const [view] = await accountViewsOf(client, files, rows);
  if (!view) throw notFound();
  return view;
}

/** The audited image of a place template. */
async function imageOf(client: pg.ClientBase, id: string): Promise<Record<string, unknown>> {
  const { rows } = await client.query<{
    name: string;
    payload: Record<string, unknown>;
    product_url: string | null;
    outer_size: unknown;
    location_ids: string[] | null;
  }>(
    `SELECT t.name, t.payload, t.product_url, t.outer_size,
            (SELECT array_agg(tl.location_id ORDER BY tl.location_id)
               FROM public.template_locations tl WHERE tl.template_id = t.id) AS location_ids
       FROM public.templates t WHERE t.id = $1`,
    [id],
  );
  const r = rows[0];
  if (!r) throw notFound();
  const picture = await pictureFileOf(client, id);
  return {
    applies_to: 'place',
    name: r.name,
    payload: r.payload,
    location_ids: r.location_ids ?? [],
    product_url: r.product_url,
    outer_size: r.outer_size ?? null,
    // `file_id`: the orphan purge holds a file an undoable event names (0107).
    picture: picture ? { file_id: picture.file_id } : null,
  };
}

/** 400 unless both kinds are offered in the account. */
async function checkKinds(
  client: pg.ClientBase,
  accountId: string,
  keys: readonly (string | undefined)[],
) {
  for (const key of new Set(keys)) if (key) await requireKind(client, accountId, key);
}

const payloadOf = (b: PlaceTemplatePayload): PlaceTemplatePayload => ({
  layout: b.layout,
  kindKey: b.kindKey,
  ...(b.compartmentKindKey ? { compartmentKindKey: b.compartmentKindKey } : {}),
  ...(b.compartmentName ? { compartmentName: b.compartmentName } : {}),
  ...(b.codePattern ? { codePattern: b.codePattern } : {}),
});

const sizeJson = (s: OuterSizeBody | null | undefined) => (s ? JSON.stringify(s) : null);

/** POST /api/v1/accounts/:accountId/place-templates → 201 AccountPlaceTemplate. */
export async function createPlaceTemplate(
  ctx: WriteCtx,
  files: FileStorage | null,
  accountId: string,
  body: CreatePlaceTemplateBody,
): Promise<AccountPlaceTemplate> {
  const { client } = ctx;
  await requireAccount(client, accountId, 'registries-types.manage', MANAGE_HINT);
  const id = body.id ? assertClientId(body.id) : newId();
  const locationIds = await checkLocations(client, accountId, body.locationIds);
  await checkKinds(client, accountId, [body.kindKey, body.compartmentKindKey]);
  await client.query(
    `INSERT INTO public.templates (id, owner_account_id, name, type_id, payload, applies_to,
                                   product_url, outer_size, created_by)
     VALUES ($1, $2, $3, NULL, $4, 'place', $5, $6, $7)`,
    [
      id,
      accountId,
      body.name,
      JSON.stringify(payloadOf(body)),
      body.productUrl ?? null,
      sizeJson(body.outerSize),
      ctx.userId,
    ],
  );
  await client.query(
    `INSERT INTO public.template_locations (template_id, owner_account_id, location_id)
     SELECT $1, $2, x FROM unnest($3::uuid[]) AS x`,
    [id, accountId, locationIds],
  );
  if (body.pictureFileId) {
    await setTemplatePicture(client, ctx.userId, id, body.pictureFileId, locationIds);
  }
  await auditRegistry(ctx.tx, {
    accountId,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'template.create',
    entity: { type: 'template', id },
    after: await imageOf(client, id),
    requestId: ctx.requestId,
    undoableUntil: undoableUntil(),
  });
  return accountView(client, files, id);
}

/** The place template, locked, once the caller may change it (404 when invisible or a thing
 * template, 403 when they don't administer every location it is shared with). */
async function editable(client: pg.ClientBase, id: string): Promise<Row> {
  const { rows } = await client.query<Row & { can_edit: boolean }>(
    `SELECT t.id, t.owner_account_id, t.name, t.payload, t.row_version, (${EDITABLE}) AS can_edit
       FROM public.templates t
      WHERE t.id = $1 AND t.archived_at IS NULL AND t.applies_to = 'place'`,
    [id],
  );
  const seen = rows[0];
  if (!seen) throw notFound();
  await requireAccount(client, seen.owner_account_id, 'registries-types.manage', MANAGE_HINT);
  if (!seen.can_edit)
    throw forbidden('Only admins of every location it is shared with can change it.');
  const { rows: locked } = await client.query<{ row_version: number }>(
    'SELECT row_version FROM public.templates WHERE id = $1 FOR UPDATE',
    [id],
  );
  if (!locked[0]) throw notFound();
  return { ...seen, row_version: locked[0].row_version };
}

/** PATCH /api/v1/place-templates/:id (If-Match) → AccountPlaceTemplate. */
export async function updatePlaceTemplate(
  ctx: WriteCtx,
  files: FileStorage | null,
  id: string,
  expected: number,
  body: UpdatePlaceTemplateBody,
): Promise<AccountPlaceTemplate> {
  const { client } = ctx;
  const row = await editable(client, id);
  if (row.row_version !== expected) {
    checkVersion(
      { rowVersion: row.row_version },
      expected,
      Object.keys(body),
      await registryChangedBy(client, 'template', id),
    );
  }
  const accountId = row.owner_account_id;
  const before = await imageOf(client, id);
  const stored = PlaceTemplatePayload.safeParse(row.payload);
  if (!stored.success) throw conflict('This template can’t be read. Delete it and make it again.');
  // #484: turned into a rack, it drops its compartments' fields; turned into furniture, the
  // change names them.
  const base =
    body.layout?.kind === 'rack'
      ? { layout: stored.data.layout, kindKey: stored.data.kindKey }
      : stored.data;
  const next: PlaceTemplatePayload = {
    ...base,
    ...(body.layout ? { layout: body.layout } : {}),
    ...(body.kindKey ? { kindKey: body.kindKey } : {}),
    ...(body.compartmentKindKey ? { compartmentKindKey: body.compartmentKindKey } : {}),
    ...(body.compartmentName ? { compartmentName: body.compartmentName } : {}),
    ...(body.codePattern !== undefined ? { codePattern: body.codePattern } : {}),
  };
  const checked = PlaceTemplatePayload.safeParse(next);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw invalid(`Check body.${String(issue?.path[0] ?? 'layout')}: ${issue?.message ?? ''}`);
  }
  if (body.kindKey || body.compartmentKindKey) {
    await checkKinds(client, accountId, [next.kindKey, next.compartmentKindKey]);
  }
  await client.query(
    `UPDATE public.templates
        SET name = coalesce($2, name), payload = $3,
            product_url = CASE WHEN $4 THEN $5 ELSE product_url END,
            outer_size = CASE WHEN $6 THEN $7::jsonb ELSE outer_size END
      WHERE id = $1`,
    [
      id,
      body.name ?? null,
      JSON.stringify(payloadOf(next)),
      body.productUrl !== undefined,
      body.productUrl ?? null,
      body.outerSize !== undefined,
      sizeJson(body.outerSize),
    ],
  );
  if (body.locationIds) {
    const locations = await checkLocations(client, accountId, body.locationIds);
    await shareWith(client, id, accountId, locations);
  }
  if (body.pictureFileId !== undefined) {
    await setTemplatePicture(
      client,
      ctx.userId,
      id,
      body.pictureFileId,
      await sharedWith(client, id),
    );
  }
  await auditRegistry(ctx.tx, {
    accountId,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'template.update',
    entity: { type: 'template', id },
    before,
    after: await imageOf(client, id),
    requestId: ctx.requestId,
    undoableUntil: undoableUntil(),
  });
  return accountView(client, files, id);
}

/** The locations the template is shared with now. */
async function sharedWith(client: pg.ClientBase, id: string): Promise<string[]> {
  const { rows } = await client.query<{ location_id: string }>(
    'SELECT location_id FROM public.template_locations WHERE template_id = $1',
    [id],
  );
  return rows.map((r) => r.location_id);
}

/** Shares the template with exactly these locations. */
async function shareWith(
  client: pg.ClientBase,
  id: string,
  accountId: string,
  locations: readonly string[],
): Promise<void> {
  // A picture whose location leaves goes with it (#432): it is shown only from a location the
  // template is shared with (0185).
  await client.query(
    `DELETE FROM public.attachments
      WHERE place_template_id = $1 AND NOT (location_id = ANY ($2::uuid[]))`,
    [id, locations],
  );
  await client.query(
    `DELETE FROM public.template_locations
      WHERE template_id = $1 AND NOT (location_id = ANY ($2::uuid[]))`,
    [id, locations],
  );
  await client.query(
    `INSERT INTO public.template_locations (template_id, owner_account_id, location_id)
     SELECT $1, $2, x FROM unnest($3::uuid[]) AS x
     ON CONFLICT (template_id, location_id) DO NOTHING`,
    [id, accountId, locations],
  );
}

/** DELETE /api/v1/place-templates/:id → 204. Furniture made from it stays as it is. */
export async function deletePlaceTemplate(ctx: WriteCtx, id: string): Promise<void> {
  const { client } = ctx;
  const row = await editable(client, id);
  const before = await imageOf(client, id);
  await client.query('DELETE FROM public.templates WHERE id = $1', [id]);
  await auditRegistry(ctx.tx, {
    accountId: row.owner_account_id,
    userId: ctx.userId,
    tokenId: ctx.tokenId,
    action: 'template.delete',
    entity: { type: 'template', id },
    before,
    requestId: ctx.requestId,
  });
}

// ---------------------------------------------------------------------------------------------
// Making furniture
// ---------------------------------------------------------------------------------------------

export const FromTemplateBody = z.strictObject({
  /** The furniture's id (the web makes it, as for a place). */
  id: z.uuid().optional(),
  parentId: z.uuid().nullable().optional(),
  template: z.union([
    z.strictObject({
      builtin: z.enum([...BUILTIN_PLACE_TEMPLATE_KEYS, ...BUILTIN_RACK_TEMPLATE_KEYS]),
    }),
    z.strictObject({ id: z.uuid() }),
  ]),
  name: NAME,
  /** How the unit stands; a grid that isn't square can lie on its side. */
  orientation: z.enum(PLACE_ORIENTATIONS).optional(),
  /** Levels or drawers: how many (the template's otherwise). */
  count: Whole.min(1).optional(),
  /** The compartments' names, e.g. "Cube {n}" (the template's, else the layout's default). */
  compartmentName: NamePattern.optional(),
  /** The furniture's own code, `{parent}` in the code pattern. */
  code: z.string().min(1).max(200).optional(),
  /** The compartments' codes (the template's when left out; null: none). */
  codePattern: CodePattern.nullable().optional(),
  /** A rack (#373): how many units high (the template's otherwise). */
  units: Whole.min(1).max(RACK_LIMITS.units).optional(),
  /** A rack: U1 at the bottom (the template's) or at the top. */
  numbering: z.enum(RACK_NUMBERINGS).optional(),
});
export type FromTemplateBody = z.infer<typeof FromTemplateBody>;

export const CompartmentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  n: z.number().int(),
  row: z.number().int(),
  col: z.number().int(),
  code: z.string().nullable(),
});
export type CompartmentOut = z.infer<typeof CompartmentSchema>;

type Source = {
  ref: string;
  /** One of the account's templates (#432: the furniture names it, for its picture). */
  templateId: string | null;
  layout: TemplateLayout;
  kindKey: string;
  compartmentKindKey: string | null;
  compartmentName: string | null;
  codePattern: string | null;
};

async function sourceOf(
  client: pg.ClientBase,
  locationId: string,
  template: FromTemplateBody['template'],
): Promise<Source> {
  if ('builtin' in template) {
    const b = builtinPlaceTemplate(template.builtin);
    if (!b) throw invalid('Check body.template: there is no such built-in template.');
    return {
      ref: b.key,
      templateId: null,
      layout: b.layout,
      kindKey: b.kindKey,
      compartmentKindKey: b.compartmentKindKey,
      compartmentName: null,
      codePattern: null,
    };
  }
  const id = template.id.toLowerCase();
  const { rows } = await client.query<Row>(
    `${SELECT}
      WHERE t.id = $1 AND t.archived_at IS NULL AND t.applies_to = 'place'
        AND EXISTS (SELECT 1 FROM public.template_locations tl
                     WHERE tl.template_id = t.id AND tl.location_id = $2
                       AND tl.location_id IN (SELECT kept.writable_location_ids()))`,
    [id, locationId],
  );
  const row = rows[0];
  const view = row ? viewOf(row, new Map()) : null;
  if (!view) throw notFound();
  return {
    ref: view.id,
    templateId: view.id,
    layout: view.layout,
    kindKey: view.kindKey,
    compartmentKindKey: view.compartmentKindKey,
    compartmentName: view.compartmentName,
    codePattern: view.codePattern,
  };
}

type Failed = { code: string; reason: 'rule' | 'duplicate' | 'taken' };

const refuse = (
  status: 400 | 409,
  hint: string,
  failed: Failed,
  extra: Record<string, unknown> = {},
) => new AppError(status === 400 ? 'validation' : 'conflict', status, hint, { failed, ...extra });

/**
 * The own codes in order (the furniture's first, if any), each as stored, checked against the
 * location's rule, against each other and against the location's codes: the first that fails
 * is refused by name: 400 `rule`, 400 `duplicate`, 409 `taken`.
 */
export async function checkAllCodes(
  client: pg.ClientBase,
  locationId: string,
  codes: readonly string[],
  /** Places whose own codes don't count as taken (furniture being renumbered, #238). */
  mine: readonly string[] = [],
): Promise<void> {
  if (codes.length === 0) return;
  const rule = await ruleFor(client, locationId);
  if (rule) {
    const verdicts = checkCodes(rule, codes);
    const i = verdicts.findIndex((v) => v !== 'ok');
    if (i >= 0) {
      const code = codes[i] as string;
      const why =
        verdicts[i] === 'slow' ? 'the format rule took too long to check it.' : rule.message;
      throw refuse(
        400,
        `${code}: ${why}`,
        { code, reason: 'rule' },
        { rule: { message: rule.message, example: rule.example } },
      );
    }
  }
  const seen = new Set<string>();
  for (const code of codes) {
    if (seen.has(code)) {
      throw refuse(400, `${code} would be on two places here. Change the code pattern.`, {
        code,
        reason: 'duplicate',
      });
    }
    seen.add(code);
  }
  const { rows } = await client.query<{ code: string }>(
    `SELECT code FROM public.legacy_codes
      WHERE location_id = $1 AND code = ANY ($2::text[])
        AND NOT (source = 'own' AND source_collection = ''
                 AND coalesce(place_id = ANY ($3::uuid[]), false))`,
    [locationId, codes, mine],
  );
  if (rows.length > 0) {
    const taken = new Set(rows.map((r) => r.code));
    const code = codes.find((c) => taken.has(c)) as string;
    throw refuse(409, `${code} is already on something else here.`, { code, reason: 'taken' });
  }
}

export type MadeFurniture = { place: PlaceRow; compartments: CompartmentOut[] };

/** POST /api/v1/locations/:locationId/places/from-template → the furniture and its compartments. */
export async function createFromTemplate(
  c: Ctx,
  locationId: string,
  body: FromTemplateBody,
): Promise<MadeFurniture> {
  const me = await requireMembership(c.client, locationId);
  requireCan(me.role, 'things.edit');
  const { rows: loc } = await c.client.query<{ owner_account_id: string }>(
    'SELECT owner_account_id FROM public.locations WHERE id = $1',
    [locationId],
  );
  const accountId = loc[0]?.owner_account_id;
  if (!accountId) throw notFound();
  const rack = 'builtin' in body.template ? builtinRackTemplate(body.template.builtin) : undefined;
  if (rack) return createRack(c, locationId, accountId, body, rack.key, rack.layout);
  const found = await sourceOf(c.client, locationId, body.template);
  // #484: one of the account's rack templates makes a rack, naming the template.
  if (isRackLayout(found.layout)) {
    return createRack(c, locationId, accountId, body, found.ref, found.layout, found.templateId);
  }
  if (body.units !== undefined || body.numbering !== undefined) {
    throw invalid('Check body.units: only a rack takes units and a numbering.');
  }
  // Furniture always names its compartments' kind (compartmentsRule).
  const source = {
    ...found,
    layout: found.layout as PlaceLayout,
    compartmentKindKey: found.compartmentKindKey as string,
  };

  if (body.count !== undefined && source.layout.kind === 'grid') {
    throw invalid('Check body.count: only levels and drawers take a count.');
  }
  const layout = withCount(source.layout, body.count);
  const problem = layoutProblem(layout);
  if (problem) throw invalid(`Check body.count: ${problem}`);
  const orientation: PlaceOrientation = body.orientation ?? 'upright';
  if (orientation === 'side' && !canTurn(layout)) {
    throw invalid('Check body.orientation: only a grid that isn’t square can lie on its side.');
  }
  const namePattern =
    body.compartmentName ?? source.compartmentName ?? DEFAULT_COMPARTMENT_NAMES[layout.kind];
  const codePattern = body.codePattern !== undefined ? body.codePattern : source.codePattern;
  const parentCode = body.code === undefined ? null : codeOf(body.code);
  if (codePattern && usesParent(codePattern) && !parentCode) {
    throw invalid('Give the furniture its own code: the compartments’ codes start with it.');
  }
  if (usesParent(namePattern) && !parentCode) {
    throw invalid('Give the furniture its own code: the compartments’ names use it.');
  }
  const parents = { parent: parentCode, parentName: body.name };
  await checkKinds(c.client, accountId, [source.kindKey, source.compartmentKindKey]);

  const id = body.id ? assertClientId(body.id) : newId();
  const parentId = body.parentId ? body.parentId.toLowerCase() : null;
  await lockTree(c.client, locationId);
  if (parentId) {
    const parent = await requireParent(c.client, locationId, parentId);
    if (parent.isUnplaced) throw conflict(UNDER_UNPLACED);
  }

  const cells: (CompartmentCell & { id: string; name: string; code: string | null })[] = cellsOf(
    layout,
    orientation,
  ).map((cell) => {
    const name = fillPattern(namePattern, { ...cell, ...parents }).trim();
    if (name.length === 0 || name.length > 120) {
      throw invalid('Check body.compartmentName: each name is 1 to 120 characters.');
    }
    const code = codePattern
      ? codeOf(fillPattern(codePattern, { ...cell, ...parents }), 'derived code')
      : null;
    return { ...cell, id: newId(), name, code };
  });
  const codes = [
    ...(parentCode ? [parentCode] : []),
    ...cells.flatMap((x) => (x.code ? [x.code] : [])),
  ];
  await checkAllCodes(c.client, locationId, codes);

  // What it was made with, so turning it later can renumber it the same way (#238 point 3).
  const stands: Record<string, unknown> = {
    ...layout,
    orientation,
    compartmentName: namePattern,
    codePattern: codePattern ?? null,
    ...(source.templateId ? { templateId: source.templateId } : {}),
  };
  await c.client.query(
    `INSERT INTO public.places (id, location_id, parent_id, name, kind_key, sort, child_order,
                                layout, created_by)
     VALUES ($1, $2, $3, $4, $5, 0, 'custom', $6, $7)`,
    [id, locationId, parentId, body.name, source.kindKey, JSON.stringify(stands), c.scope.userId],
  );
  await lastInCustomOrder(c.client, id);
  await c.client.query(
    `INSERT INTO public.places (id, location_id, parent_id, name, kind_key, sort, cell,
                                created_by)
     SELECT x.id, $1, $2, x.name, $3, x.sort, x.cell, $4
       FROM unnest($5::uuid[], $6::text[], $7::int[], $8::jsonb[]) AS x(id, name, sort, cell)`,
    [
      locationId,
      id,
      source.compartmentKindKey,
      c.scope.userId,
      cells.map((x) => x.id),
      cells.map((x) => x.name),
      cells.map((x) => x.n - 1),
      cells.map((x) => JSON.stringify({ row: x.row, col: x.col })),
    ],
  );
  const owned = [
    ...(parentCode ? [{ code: parentCode, placeId: id }] : []),
    ...cells.flatMap((x) => (x.code ? [{ code: x.code, placeId: x.id }] : [])),
  ];
  if (owned.length > 0) {
    await c.client.query('SAVEPOINT furniture_codes');
    try {
      await c.client.query(
        `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
         SELECT $1, 'own', '', x.code, x.place_id
           FROM unnest($2::text[], $3::uuid[]) AS x(code, place_id)`,
        [locationId, owned.map((o) => o.code), owned.map((o) => o.placeId)],
      );
      await c.client.query('RELEASE SAVEPOINT furniture_codes');
    } catch (err) {
      await c.client.query('ROLLBACK TO SAVEPOINT furniture_codes');
      if (pgErrorOf(err)?.code === '23505') {
        throw conflict('One of these codes was just given to something else here. Try again.');
      }
      throw err;
    }
  }

  const created = await requirePlace(c.client, id);
  await audited(c.tx, {
    locationId,
    actor: actorOf(c.scope),
    action: 'place.create',
    entity: { type: 'place', id },
    after: {
      name: created.name,
      parent_id: created.parentId,
      kind_key: created.kindKey,
      icon: created.icon,
      template: source.ref,
      layout: stands,
      compartments: cells.map((x) => x.id),
      own_codes: owned.map((o) => o.code),
    },
    requestId: c.requestId,
    undoableUntil: undoableUntil(),
  });
  return {
    place: created,
    compartments: cells.map((x) => ({
      id: x.id,
      name: x.name,
      n: x.n,
      row: x.row,
      col: x.col,
      code: x.code,
    })),
  };
}

/**
 * A rack from a rack template (#373): one furniture place whose layout is `{kind: 'rack', units,
 * width, numbering, mount}`, with no compartment places (what sits in which unit is on the gear,
 * racks.ts), and its own code if given. The same `place.create` audit and Undo as other furniture,
 * with no compartments.
 */
async function createRack(
  c: Ctx,
  locationId: string,
  accountId: string,
  body: FromTemplateBody,
  ref: string,
  base: RackLayout,
  templateId: string | null = null,
): Promise<MadeFurniture> {
  if (body.count !== undefined) throw invalid('Check body.count: a rack takes units.');
  if (body.orientation === 'side') throw invalid('Check body.orientation: a rack stands upright.');
  if (body.codePattern) throw invalid('Check body.codePattern: a rack has no compartments.');
  const layout: RackLayout = {
    ...base,
    units: body.units ?? base.units,
    numbering: body.numbering ?? base.numbering,
  };
  const problem = rackUnitsProblem(layout.units);
  if (problem) throw invalid(`Check body.units: ${problem}`);
  await checkKinds(c.client, accountId, [FURNITURE_KIND]);
  const id = body.id ? assertClientId(body.id) : newId();
  const parentId = body.parentId ? body.parentId.toLowerCase() : null;
  const code = body.code === undefined ? null : codeOf(body.code);
  await lockTree(c.client, locationId);
  if (parentId) {
    const parent = await requireParent(c.client, locationId, parentId);
    if (parent.isUnplaced) throw conflict(UNDER_UNPLACED);
  }
  await checkAllCodes(c.client, locationId, code ? [code] : []);
  await c.client.query(
    `INSERT INTO public.places (id, location_id, parent_id, name, kind_key, layout, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      locationId,
      parentId,
      body.name,
      FURNITURE_KIND,
      // #484: made from one of the account's templates, it names it (its picture, #432).
      JSON.stringify(templateId ? { ...layout, templateId } : layout),
      c.scope.userId,
    ],
  );
  await lastInCustomOrder(c.client, id);
  if (code) {
    await c.client.query('SAVEPOINT rack_code');
    try {
      await c.client.query(
        `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
         VALUES ($1, 'own', '', $2, $3)`,
        [locationId, code, id],
      );
      await c.client.query('RELEASE SAVEPOINT rack_code');
    } catch (err) {
      await c.client.query('ROLLBACK TO SAVEPOINT rack_code');
      if (pgErrorOf(err)?.code === '23505') {
        throw conflict('That code was just given to something else here. Try again.');
      }
      throw err;
    }
  }
  const created = await requirePlace(c.client, id);
  await audited(c.tx, {
    locationId,
    actor: actorOf(c.scope),
    action: 'place.create',
    entity: { type: 'place', id },
    after: {
      name: created.name,
      parent_id: created.parentId,
      kind_key: created.kindKey,
      icon: created.icon,
      template: ref,
      layout,
      compartments: [],
      own_codes: code ? [code] : [],
    },
    requestId: c.requestId,
    undoableUntil: undoableUntil(),
  });
  return { place: created, compartments: [] };
}

// ---------------------------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------------------------

/**
 * Undo of furniture made from a template (`place.create` naming `compartments`): the furniture
 * and its compartments go to the trash as one batch, so restoring the furniture brings them all
 * back, and the own codes they were given are freed, so the same codes can be used again.
 * Refused (409, nothing changed) while any of them holds a thing or a place it didn't come with,
 * is in the trash, or has an event after this one (renamed, moved, labelled, coded).
 */
export async function undoFurnitureCreate(args: UndoArgs): Promise<void> {
  const { client, event } = args;
  const id = event.entityId;
  const made = event.diff.compartments?.after;
  if (event.entityType !== 'place' || !id || !Array.isArray(made)) throw notUndoable();
  const ids = [id, ...made.filter((x): x is string => typeof x === 'string')];
  requireCan(args.role, 'things.edit');
  await lockTree(client, event.locationId);
  const { rows } = await client.query<{ id: string; deleted: boolean }>(
    `SELECT p.id, p.deleted_at IS NOT NULL AS deleted FROM public.places p
      WHERE p.id = ANY ($1::uuid[]) AND p.location_id = $2 FOR UPDATE OF p`,
    [ids, event.locationId],
  );
  if (rows.length !== ids.length)
    throw conflict("Can't undo: some of those places no longer exist.");
  if (rows.some((r) => r.deleted)) throw undoConflict(['deleted_at']);
  const { rows: holds } = await client.query<{ n: number }>(
    `SELECT ((SELECT count(*) FROM public.things t
               WHERE t.place_id = ANY ($1::uuid[]) AND t.deleted_at IS NULL)
           + (SELECT count(*) FROM public.places k
               WHERE k.parent_id = ANY ($1::uuid[]) AND k.deleted_at IS NULL
                 AND NOT (k.id = ANY ($1::uuid[]))))::int AS n`,
    [ids],
  );
  if ((holds[0]?.n ?? 0) > 0) throw undoConflict(['contents']);
  const { rows: later } = await client.query<{ entity_id: string }>(
    `SELECT e.entity_id FROM public.audit_events e
      WHERE e.location_id = $1 AND e.entity_type = 'place' AND e.entity_id = ANY ($2::uuid[])
        AND e.at > $3
      ORDER BY e.at LIMIT 1`,
    [event.locationId, ids, event.at],
  );
  const changed = later[0]?.entity_id;
  if (changed) {
    throw undoConflict(
      ['place'],
      await lastChangedBy(client, event.locationId, { type: 'place', id: changed }, event.at),
    );
  }
  const { rows: freed } = await client.query<{ code: string }>(
    `DELETE FROM public.legacy_codes
      WHERE place_id = ANY ($1::uuid[]) AND source = 'own' AND source_collection = ''
      RETURNING code`,
    [ids],
  );
  const trashBatchId = newId();
  await client.query(
    `UPDATE public.places SET deleted_at = now(), trash_batch_id = $2 WHERE id = ANY ($1::uuid[])`,
    [ids, trashBatchId],
  );
  const { rows: stamped } = await client.query<{ deleted_at: Date }>(
    'SELECT deleted_at FROM public.places WHERE id = $1',
    [id],
  );
  await args.audit({
    action: 'place.trash',
    entity: { type: 'place', id },
    before: { deleted_at: null, trash_batch_id: null, own_codes: freed.map((r) => r.code).sort() },
    after: {
      deleted_at: stamped[0]?.deleted_at ?? new Date(),
      trash_batch_id: trashBatchId,
      own_codes: [],
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Undo of a place template's create and update (#432): account-level, by the account's owners and
// admins within 7 days (audit/undo.ts registerAccountUndo), refused once it changed since.
// ---------------------------------------------------------------------------------------------

type Image = {
  name: string;
  payload: Record<string, unknown>;
  location_ids: string[];
  product_url: string | null;
  outer_size: unknown;
  picture: { file_id: string } | null;
};

/** Whether a later audit event names the template: then it changed since. */
async function changedAfter(args: AccountUndoArgs, id: string): Promise<boolean> {
  const { rows } = await args.client.query(
    `SELECT 1 FROM public.audit_events
      WHERE entity_type = 'template' AND entity_id = $1 AND at > $2 AND id <> $3 LIMIT 1`,
    [id, args.event.at, args.event.id],
  );
  return rows.length > 0;
}

/** Locked, and changeable by the caller (403 otherwise, as editable()). */
async function lockedForUndo(args: AccountUndoArgs, id: string): Promise<void> {
  await editable(args.client, id).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 404) {
      throw conflict("Can't undo: that template is gone.");
    }
    throw err;
  });
}

const isPlaceEvent = (args: AccountUndoArgs) =>
  args.event.entityType === 'template' &&
  !!args.event.entityId &&
  (args.event.diff.applies_to?.after ?? args.event.diff.applies_to?.before) === 'place';

/** Undo of `template.create`: the template goes (furniture made from it stays as it is). */
async function undoTemplateCreate(args: AccountUndoArgs): Promise<void> {
  const id = args.event.entityId;
  if (!id || !isPlaceEvent(args)) throw notUndoable();
  await lockedForUndo(args, id);
  if (await changedAfter(args, id)) throw undoConflict(['template']);
  const before = await imageOf(args.client, id);
  await args.client.query('DELETE FROM public.templates WHERE id = $1', [id]);
  await args.audit({
    action: 'template.delete',
    entity: { type: 'template', id },
    before,
    after: null,
  });
}

/** Undo of `template.update`: each field it changed goes back, if nothing changed it since. */
async function undoTemplateUpdate(args: AccountUndoArgs): Promise<void> {
  const { client, event } = args;
  const id = event.entityId;
  if (!id) throw notUndoable();
  await lockedForUndo(args, id);
  const now = await imageOf(client, id);
  if (now.applies_to !== 'place') throw notUndoable();
  const conflicts = changedSince(event.diff, now);
  if (conflicts.length > 0 || (await changedAfter(args, id))) {
    throw undoConflict(conflicts.length > 0 ? conflicts : ['template']);
  }
  const was = (field: keyof Image): unknown => event.diff[field]?.before;
  const changed = (field: keyof Image) => field in event.diff;
  const accountId = event.ownerAccountId;
  if (changed('name') || changed('payload') || changed('product_url') || changed('outer_size')) {
    await client.query(
      `UPDATE public.templates
          SET name = CASE WHEN $2 THEN $3 ELSE name END,
              payload = CASE WHEN $4 THEN $5::jsonb ELSE payload END,
              product_url = CASE WHEN $6 THEN $7 ELSE product_url END,
              outer_size = CASE WHEN $8 THEN $9::jsonb ELSE outer_size END
        WHERE id = $1`,
      [
        id,
        changed('name'),
        was('name') ?? null,
        changed('payload'),
        JSON.stringify(was('payload') ?? {}),
        changed('product_url'),
        was('product_url') ?? null,
        changed('outer_size'),
        was('outer_size') ? JSON.stringify(was('outer_size')) : null,
      ],
    );
  }
  if (changed('location_ids')) {
    const ids = was('location_ids');
    if (!Array.isArray(ids) || ids.length === 0) throw notUndoable();
    const locations = await checkLocations(client, accountId, ids as string[]);
    await shareWith(client, id, accountId, locations);
  }
  if (changed('picture')) {
    const picture = was('picture') as { file_id?: unknown } | null | undefined;
    const fileId = typeof picture?.file_id === 'string' ? picture.file_id : null;
    // The old picture's file is the uploader's to see once nothing holds it (0020): another
    // admin's undo can't put it back.
    await setTemplatePicture(
      client,
      args.scope.userId,
      id,
      fileId,
      await sharedWith(client, id),
    ).catch((err: unknown) => {
      if (err instanceof AppError && err.status === 400) {
        throw notUndoable('The old picture can’t be put back. Add it again.');
      }
      throw err;
    });
  }
  await args.audit({
    action: 'template.update',
    entity: { type: 'template', id },
    before: now,
    after: await imageOf(client, id),
  });
}

let registered = false;

/** Registers the place template undo handlers (idempotent; templates/routes.ts). */
export function registerPlaceTemplateUndo(): void {
  if (registered) return;
  registered = true;
  registerAccountUndo('template.create', undoTemplateCreate);
  registerAccountUndo('template.update', undoTemplateUpdate);
}
