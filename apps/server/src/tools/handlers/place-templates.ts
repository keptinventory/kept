import type { ToolOutput } from '@kept/mcp';
import {
  BUILTIN_PLACE_TEMPLATES,
  BUILTIN_RACK_TEMPLATES,
  type BuiltinPlaceTemplate,
  builtinPlaceTemplate,
  builtinRackTemplate,
  DEFAULT_COMPARTMENT_NAMES,
  FURNITURE_KIND,
  normalize,
} from '@kept/shared';
import { invalid, notFound } from '../../http/errors.js';
import type { WriteCtx } from '../../registries/account.js';
import {
  type AccountPlaceTemplate,
  accountView,
  CreatePlaceTemplateBody,
  createPlaceTemplate,
  listAccount,
  listUsable,
  type PlaceTemplate,
  UpdatePlaceTemplateBody,
  updatePlaceTemplate,
} from '../../templates/place-templates.js';
import { usablePicture } from '../../templates/template-picture.js';
import type { Handler, Op } from '../types.js';
import { writeResult } from './write.js';

// The furniture template tools (#432): Settings → Account → Templates → Furniture over MCP, with
// the form's fields and its rules, through the same operations (place-templates.ts). Listing is
// the location's usable templates and the built-in ones; making and changing one needs the
// account's `registries-types.manage` (owners and admins) and admin of every location it is
// shared with, and writes the app's account-level `template.create` / `.update`, undoable in Kept
// for 7 days (a connection never undoes an account change, D180). `from` copies a template, its
// picture too when the caller may use it there. No tool uploads the picture: the answer's
// `attach_link` opens the template in Kept, where the person adds it.

type Item = ToolOutput<'list_place_templates'>['items'][number];

const locationOf = (op: Op) => {
  if (!op.location) throw new Error('a template tool always runs in one location');
  return op.location;
};

async function accountOf(op: Op, locationId: string): Promise<string> {
  const { rows } = await op.client.query<{ owner_account_id: string }>(
    'SELECT owner_account_id FROM public.locations WHERE id = $1',
    [locationId],
  );
  const id = rows[0]?.owner_account_id;
  if (!id) throw notFound();
  return id;
}

const writeOf = (op: Op): WriteCtx => ({
  tx: op.tx,
  client: op.client,
  userId: op.scope.userId,
  tokenId: op.scope.tokenId ?? null,
  requestId: op.requestId,
  jobs: op.jobs,
});

/** A built-in template's name, in English (the web names it in the reader's language). */
export function builtinName(b: BuiltinPlaceTemplate): string {
  if (b.layout.kind === 'grid') return `Cube shelf ${b.layout.across} × ${b.layout.up}`;
  if (b.key === 'bookcase') return 'Bookcase';
  if (b.key === 'chest') return 'Chest of drawers';
  return 'Shelving unit';
}

const outerSizeOut = (s: PlaceTemplate['outerSize']): Item['outer_size'] =>
  s
    ? {
        ...(s.widthCm !== undefined ? { width_cm: s.widthCm } : {}),
        ...(s.depthCm !== undefined ? { depth_cm: s.depthCm } : {}),
        ...(s.heightCm !== undefined ? { height_cm: s.heightCm } : {}),
      }
    : null;

const ownItem = (v: PlaceTemplate, editable: AccountPlaceTemplate | undefined): Item => ({
  id: v.id,
  builtin: false,
  layout: v.layout,
  kind: v.kindKey,
  compartment_kind: v.compartmentKindKey,
  outer_size: outerSizeOut(v.outerSize),
  has_picture: v.picture !== null,
  shared_with: editable ? editable.locations.map((l) => l.id) : [],
  can_edit: editable !== undefined,
  untrusted: {
    name: v.name,
    compartment_name: v.compartmentName,
    code_pattern: v.codePattern,
    product_url: v.productUrl,
  },
});

const builtinItems = (): Item[] => [
  ...BUILTIN_PLACE_TEMPLATES.map(
    (b): Item => ({
      id: b.key,
      builtin: true,
      layout: b.layout,
      kind: b.kindKey,
      compartment_kind: b.compartmentKindKey,
      outer_size: null,
      has_picture: false,
      shared_with: [],
      can_edit: false,
      untrusted: {
        name: builtinName(b),
        compartment_name: DEFAULT_COMPARTMENT_NAMES[b.layout.kind],
        code_pattern: null,
        product_url: null,
      },
    }),
  ),
  ...BUILTIN_RACK_TEMPLATES.map(
    (b): Item => ({
      id: b.key,
      builtin: true,
      layout: b.layout,
      kind: FURNITURE_KIND,
      compartment_kind: null,
      outer_size: null,
      has_picture: false,
      shared_with: [],
      can_edit: false,
      untrusted: {
        name: rackName(b),
        compartment_name: null,
        code_pattern: null,
        product_url: null,
      },
    }),
  ),
];

/** The account's templates the caller can see here: usable in the location, and those they
 * may change (an admin's, shared here or not). */
async function ownTemplates(op: Op, locationId: string, accountId: string) {
  const usable = await listUsable(op.client, op.files, locationId);
  const editable = await listAccount(op.client, op.files, accountId).catch(() => []);
  const byId = new Map(editable.map((e) => [e.id, e]));
  const out = new Map<
    string,
    { view: PlaceTemplate; editable: AccountPlaceTemplate | undefined; usable: boolean }
  >();
  for (const v of usable) out.set(v.id, { view: v, editable: byId.get(v.id), usable: true });
  for (const e of editable) {
    if (!out.has(e.id)) out.set(e.id, { view: e, editable: e, usable: false });
  }
  return [...out.values()];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const layoutWords = (v: PlaceTemplate) =>
  v.layout.kind === 'grid'
    ? `${v.layout.across} × ${v.layout.up} cubes`
    : v.layout.kind === 'rack'
      ? `a ${v.layout.units}U rack`
      : `${v.layout.count} ${v.layout.kind === 'levels' ? 'shelves' : 'drawers'}`;

/** A built-in rack template's name, in English. */
const rackName = (b: (typeof BUILTIN_RACK_TEMPLATES)[number]) =>
  `${b.layout.width}-inch rack, ${b.layout.units}U${b.layout.mount === 'wall' ? ' on a wall' : ''}`;

/**
 * One of the account's templates by id or name (normalised). A name two templates share is
 * refused with their ids and layouts, so the caller asks which; none is not found. `usable`:
 * only those usable in the location (to make furniture there), not an admin's others.
 */
export async function ownTemplateNamed(
  op: Op,
  locationId: string,
  ref: string,
  opts: { editable?: boolean; usable?: boolean } = {},
) {
  const accountId = await accountOf(op, locationId);
  const all = (await ownTemplates(op, locationId, accountId)).filter(
    (x) => (!opts.editable || x.editable) && (!opts.usable || x.usable),
  );
  if (UUID.test(ref)) {
    const found = all.find((x) => x.view.id === ref.toLowerCase());
    if (!found) throw notFound();
    return { ...found, accountId };
  }
  const want = normalize(ref);
  const named = all.filter((x) => normalize(x.view.name) === want);
  if (named.length === 0) {
    const keys = [...BUILTIN_PLACE_TEMPLATES, ...BUILTIN_RACK_TEMPLATES].map((b) => b.key);
    throw invalid(
      `No furniture template has that name here. Built in: ${keys.join(', ')}; list_place_templates lists them all.`,
    );
  }
  if (named.length > 1) {
    const which = named.map((x) => `${x.view.id} (${layoutWords(x.view)})`).join(', ');
    throw invalid(`Two or more templates have that name: ${which}. Ask which, and pass its id.`);
  }
  return { ...(named[0] as (typeof named)[number]), accountId };
}

/** create_place's `template`: a built-in key, an id, or (#432) one of the account's by name. */
export async function templateRefOf(
  op: Op,
  locationId: string,
  ref: string,
): Promise<{ builtin: string } | { id: string }> {
  if (builtinPlaceTemplate(ref) || builtinRackTemplate(ref)) return { builtin: ref };
  if (UUID.test(ref)) return { id: ref.toLowerCase() };
  const found = await ownTemplateNamed(op, locationId, ref, { usable: true });
  return { id: found.view.id };
}

/** Where the person adds or changes a template's picture: its form in Settings. */
const pictureLink = (op: Op, accountId: string, id: string) =>
  op.link(`/settings/account/templates?for=places&account=${accountId}&edit=${id}`);

export const listPlaceTemplatesTool: Handler<'list_place_templates'> = {
  action: 'content.view',
  run: async (op, input) => {
    const loc = locationOf(op);
    const accountId = await accountOf(op, loc.id);
    const own = (await ownTemplates(op, loc.id, accountId)).map((x) => ownItem(x.view, x.editable));
    const q = input.query ? normalize(input.query) : '';
    const items = [...own, ...builtinItems()].filter(
      (i) => !q || normalize(i.untrusted.name).includes(q),
    );
    return { data: { items } };
  },
};

type Fields = Partial<{
  name: string;
  /** Checked by the form's schema (the rack's width and units are the service's, #484). */
  layout: { kind: string };
  kind: string;
  compartment_kind: string;
  compartment_name: string;
  code_pattern: string | null;
  shared_with: string[];
  product_url: string | null;
  outer_size: { width_cm?: number; depth_cm?: number; height_cm?: number } | null;
}>;

const outerSizeIn = (s: Fields['outer_size']) =>
  s === undefined
    ? undefined
    : s === null
      ? null
      : {
          ...(s.width_cm !== undefined ? { widthCm: s.width_cm } : {}),
          ...(s.depth_cm !== undefined ? { depthCm: s.depth_cm } : {}),
          ...(s.height_cm !== undefined ? { heightCm: s.height_cm } : {}),
        };

/** The form's fields in the route's words, only those given. */
function bodyOf(f: Fields): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.name !== undefined) out.name = f.name;
  if (f.layout !== undefined) out.layout = f.layout;
  if (f.kind !== undefined) out.kindKey = f.kind;
  if (f.compartment_kind !== undefined) out.compartmentKindKey = f.compartment_kind;
  if (f.compartment_name !== undefined) out.compartmentName = f.compartment_name;
  if (f.code_pattern !== undefined) out.codePattern = f.code_pattern;
  if (f.shared_with !== undefined) out.locationIds = f.shared_with;
  if (f.product_url !== undefined) out.productUrl = f.product_url;
  if (f.outer_size !== undefined) out.outerSize = outerSizeIn(f.outer_size);
  return out;
}

/** A zod refusal as a hint naming the tool's own fields. */
function refusal(issues: readonly { path: PropertyKey[]; message: string }[]): never {
  const words: Record<string, string> = {
    kindKey: 'kind',
    compartmentKindKey: 'compartment_kind',
    compartmentName: 'compartment_name',
    codePattern: 'code_pattern',
    locationIds: 'shared_with',
    productUrl: 'product_url',
    outerSize: 'outer_size',
  };
  const first = issues[0];
  const field = first ? String(first.path[0] ?? '') : '';
  throw invalid(`Check ${words[field] ?? field}: ${first?.message ?? 'not valid'}`);
}

/** What `from` gives a copy: a built-in's layout and kinds, or an own template's fields. */
async function sourceOf(op: Op, locationId: string, ref: string) {
  const b = builtinPlaceTemplate(ref);
  if (b) {
    return {
      fields: {
        name: `${builtinName(b)} (copy)`,
        layout: b.layout,
        kindKey: b.kindKey,
        compartmentKindKey: b.compartmentKindKey,
        compartmentName: DEFAULT_COMPARTMENT_NAMES[b.layout.kind],
      } as Record<string, unknown>,
      pictureFileId: null,
    };
  }
  // #484: a built-in rack copies as one of the account's rack templates.
  const rack = builtinRackTemplate(ref);
  if (rack) {
    return {
      fields: {
        name: `${rackName(rack)} (copy)`,
        layout: rack.layout,
        kindKey: FURNITURE_KIND,
      } as Record<string, unknown>,
      pictureFileId: null,
    };
  }
  const { view } = await ownTemplateNamed(op, locationId, ref);
  return {
    fields: {
      name: `${view.name} (copy)`.slice(0, 80),
      layout: view.layout,
      kindKey: view.kindKey,
      compartmentKindKey: view.compartmentKindKey,
      compartmentName: view.compartmentName,
      codePattern: view.codePattern,
      productUrl: view.productUrl,
      outerSize: view.outerSize,
    } as Record<string, unknown>,
    pictureFileId: view.picture?.fileId ?? null,
  };
}

const itemOf = async (op: Op, id: string) => {
  const view = await accountView(op.client, op.files, id);
  return ownItem(view, view);
};

export const createPlaceTemplateTool: Handler<'create_place_template'> = {
  action: 'registries-types.manage',
  run: async (op, input) => {
    const loc = locationOf(op);
    const accountId = await accountOf(op, loc.id);
    const { location_id: _location, from, ...fields } = input;
    const source = from ? await sourceOf(op, loc.id, from) : null;
    const locationIds = fields.shared_with ?? [loc.id];
    const merged: Record<string, unknown> = {
      kindKey: FURNITURE_KIND,
      ...(source?.fields ?? {}),
      ...bodyOf(fields),
      locationIds,
    };
    const kind = (merged.layout as PlaceTemplate['layout'] | undefined)?.kind;
    if (kind === 'rack') {
      // #484: a rack has no compartments: a copy of furniture made a rack drops them, and only
      // the ones asked for here are kept, for the form's own refusal.
      const asked = bodyOf(fields);
      for (const key of ['compartmentKindKey', 'compartmentName', 'codePattern']) {
        if (!(key in asked)) delete merged[key];
      }
    } else if (kind) {
      if (merged.compartmentName === undefined || merged.compartmentName === null) {
        merged.compartmentName = DEFAULT_COMPARTMENT_NAMES[kind];
      }
      if (merged.compartmentKindKey === undefined || merged.compartmentKindKey === null) {
        merged.compartmentKindKey =
          kind === 'grid' ? 'cube' : kind === 'levels' ? 'shelf' : 'drawer';
      }
    }
    // A copy keeps the source's picture where the caller may use it for these locations.
    if (
      source?.pictureFileId &&
      (await usablePicture(op.client, source.pictureFileId, locationIds))
    ) {
      merged.pictureFileId = source.pictureFileId;
    }
    for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k];
    const body = CreatePlaceTemplateBody.safeParse(merged);
    if (!body.success) refusal(body.error.issues);
    const made = await createPlaceTemplate(writeOf(op), op.files, accountId, body.data);
    return {
      data: {
        ...(await writeResult(op, 'template', made.id)),
        template: await itemOf(op, made.id),
        attach_link: pictureLink(op, accountId, made.id),
      },
    };
  },
};

export const updatePlaceTemplateTool: Handler<'update_place_template'> = {
  action: 'registries-types.manage',
  run: async (op, input) => {
    const loc = locationOf(op);
    const found = await ownTemplateNamed(op, loc.id, input.template, { editable: true });
    const id = found.view.id;
    const { remove_picture, ...fields } = input.fields;
    const raw = { ...bodyOf(fields), ...(remove_picture ? { pictureFileId: null } : {}) };
    const body = UpdatePlaceTemplateBody.safeParse(raw);
    if (!body.success) refusal(body.error.issues);
    const expected = op.ifMatch ?? (found.editable as AccountPlaceTemplate).rowVersion;
    await updatePlaceTemplate(writeOf(op), op.files, id, expected, body.data);
    return {
      data: {
        ...(await writeResult(op, 'template', id)),
        template: await itemOf(op, id),
        changed_fields: Object.keys(input.fields),
        attach_link: pictureLink(op, found.accountId, id),
      },
    };
  },
};
