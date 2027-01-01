/**
 * The tool set (D22, D63, D124, D172, D213). One registry serves the
 * assistant and MCP: this file holds each tool's contract, `apps/server/src/tools/` its handler.
 *
 * - `scope`: a `read` tool is offered to every principal; a `write` tool only where the principal
 *   may write (a write token, a member or better, D123).
 * - `module`: the tool is offered in a location only while that module is effective there
 *   (D113); `null` is the core.
 * - `since`: the step whose service backs the tool, or `1.x` for a tool added
 *   after the plan (Moving mode's, D251). The contract lands now; the handler lands with that
 *   step, and `capabilities` never lists a tool without one.
 * - `doors`: who is offered the tool, MCP and the assistant (D22) unless it says otherwise. The
 *   moving tools and `change_lifecycle` are MCP's only: the assistant's confirmation card has no
 *   rows for them (D124's amendment). The assistant offers each step the tools its question is
 *   about (apps/server/src/assistant/select.ts).
 * - `input` is what the model or the MCP client sends (snake_case). Ids are UUIDs or
 *   6-character short IDs (`idOrCode`), read through `normaliseInputCode`. `location_id` is
 *   optional where the principal has one location (D179).
 * - `output` is the shape of the envelope's `data` (output.ts). Every user-written string sits
 *   under an `untrusted` key (D179).
 * - Descriptions are the question a tool answers, in English only: the model reads them, the UI
 *   never shows them.
 *
 * No tool trashes, deletes, merges, transfers ownership, reveals a secret, uploads a file or runs
 * SQL (D58, D63, D124); `tools.test.ts` walks the names. A lifecycle change (`change_lifecycle`)
 * is none of those: the thing and its history stay, and its Undo puts it back.
 */

import {
  ATTACHMENT_ROLES,
  BOX_STATES,
  BUILTIN_PLACE_KINDS,
  BUILTIN_PLACE_TEMPLATE_KEYS,
  BUILTIN_RACK_TEMPLATE_KEYS,
  CHILD_ORDERS,
  CLAIM_STATUSES,
  CONDITIONS,
  COUNT_EVERY_MONTHS,
  DERIVED_STATES,
  isShortCode,
  LIFECYCLES,
  LINK_KINDS,
  MAP_LIMITS,
  MAX_BOX_PREFIX,
  MAX_MOVE_NAME,
  MODULE_IDS,
  MOVE_STATUSES,
  type ModuleId,
  normaliseInputCode,
  OUTER_SIZE_MAX_CM,
  PLACE_LAYOUT_KINDS,
  PLACE_LAYOUT_LIMITS,
  PLACE_ORIENTATIONS,
  RACK_FACES,
  RACK_MOUNTS,
  RACK_NUMBERINGS,
  ROLES,
  SCHEDULE_KINDS,
  SEMANTIC_STATES,
  TURN_DIRECTIONS,
  WARRANTY_KINDS,
} from '@kept/shared';
import { z } from 'zod';

export const TOOL_SCOPES = ['read', 'write'] as const;
export type ToolScope = (typeof TOOL_SCOPES)[number];

/** The steps whose services back a tool, and `1.x` for one added since. */
export const TOOL_SINCE = [4, 5, 6, 7, '1.x'] as const;
export type ToolSince = (typeof TOOL_SINCE)[number];

/** Who may be offered a tool: an MCP client, and the in-app assistant (D22, D63). */
export const TOOL_DOORS = ['mcp', 'assistant'] as const;
export type ToolDoor = (typeof TOOL_DOORS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A reference a person or a model typed: a UUID, or a short ID in any spelling a person uses. */
export type ParsedRef = { kind: 'id'; id: string } | { kind: 'code'; code: string };

/** Reads an `idOrCode` value: a UUID as is (lower case), otherwise a normalised short ID. */
export function parseRef(value: string): ParsedRef | null {
  const v = value.trim();
  if (UUID.test(v)) return { kind: 'id', id: v.toLowerCase() };
  const code = normaliseInputCode(v);
  return isShortCode(code) ? { kind: 'code', code } : null;
}

/** A thing, place or container: its UUID or its short ID. */
export const idOrCode = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((v) => parseRef(v) !== null, { message: 'a UUID or a 6-character short ID' })
  .describe('An id (UUID) or a 6-character short ID such as K7D2QX');

const uuid = z.uuid();
const isoDate = z.iso.date().describe('A date, YYYY-MM-DD, in the location’s time zone');
const isoDateTime = z.iso.datetime({ offset: true });
const locationId = uuid
  .optional()
  .describe('The location. Leave it out when you have access to one location only');
const cursor = z.string().min(1).max(2400).optional().describe('next_cursor from the last page');
const limit = z.number().int().min(1).max(200).optional().describe('Items per page: 20 unless set');
/** A decimal amount as a string ("450.00") and its ISO 4217 currency. */
const money = z.object({
  amount: z.string().regex(/^-?\d{1,12}(\.\d{1,4})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
const shortText = (max: number) => z.string().trim().min(1).max(max);
/** A count taken off a consumable (D236): more than 0, up to 3 decimals, as the stock holds. */
const stockQuantity = z
  .number()
  .positive()
  .max(999_999_999)
  .refine((n) => /^\d{1,9}(\.\d{1,3})?$/.test(String(n)), {
    message: 'at most 3 decimals, e.g. 4.5',
  });

// ---------------------------------------------------------------------------------------------
// Output building blocks. Kept's own words (ids, codes, enums, dates, numbers) sit beside
// `untrusted`, which holds only what people wrote (D179).

/** A thing as every output cites it: ids, and its name and place path as untrusted text. */
export const thingRef = z.object({
  id: uuid,
  short_code: z.string().nullable(),
  location_id: uuid,
  untrusted: z.object({
    name: z.string(),
    aliases: z.array(z.string()).optional(),
    /** Place names from the location down to the thing's container. */
    path: z.array(z.string()),
  }),
});
export type ThingRef = z.infer<typeof thingRef>;

export const placeRef = z.object({
  id: uuid,
  short_code: z.string().nullable(),
  location_id: uuid,
  kind: z.string(),
  untrusted: z.object({ name: z.string(), path: z.array(z.string()) }),
});
export type PlaceRef = z.infer<typeof placeRef>;

const locationRef = z.object({
  id: uuid,
  role: z.enum(ROLES),
  time_zone: z.string(),
  untrusted: z.object({ name: z.string() }),
});

const loan = z.object({
  direction: z.enum(['out', 'in']),
  due_on: z.string().nullable(),
  untrusted: z.object({ person: z.string() }),
});

const thingSummary = thingRef.extend({
  quantity: z.number(),
  lifecycle: z.enum(LIFECYCLES),
  states: z.array(z.enum(DERIVED_STATES)),
  last_seen_at: z.string().nullable(),
  loan: loan.optional(),
  matched_by: z.enum(['keyword', 'meaning']).optional(),
});

/**
 * How a search matched (#368): by meaning as well as by words, or by words only and why. Present
 * when the query was one meaning could apply to (not a short code or one short word) on its first
 * page. `note` is the sentence to pass on when it matters, such as when nothing was found: with
 * no embeddings model, "laptop" doesn't find "MacBook Pro".
 */
const searchMode = z.object({
  meaning: z.boolean().describe('true: matched by meaning as well as by words'),
  reason: z
    .enum(SEMANTIC_STATES)
    .optional()
    .describe(
      'Why words only: `keyword_only` no embeddings model in the AI settings, `off` the server has search by meaning off, `paused` an AI limit, `waiting` the provider asked to wait',
    ),
  until: z.string().optional(),
  keyword_only_location_ids: z
    .array(uuid)
    .optional()
    .describe('Locations searched by words only (no embeddings model) while others had meaning'),
  note: z.string().optional(),
});

/** What search_things and where_is answer: the things, and how they were matched. */
const searchList = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), search_mode: searchMode.optional() });

/** A tag as the tag tools cite it (#209): its name is people's words. */
const tagRef = z.object({
  id: uuid,
  colour: z.string().nullable(),
  untrusted: z.object({ name: z.string() }),
});

/** What every write answers: the audit event, and until when it can be undone (7 days, D58). */
const writeResult = z.object({
  audit_event_id: uuid,
  undo_until: z.string().nullable(),
});

const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });

// --- Schedules (#620) ----------------------------------------------------------------------

/** A meter interval, lead or reading: 0 or more, at most 3 decimals, as numeric(14,3) holds. */
const meterAmount = z
  .number()
  .nonnegative()
  .max(99_999_999_999)
  .refine((n) => /^\d{1,11}(\.\d{1,3})?$/.test(String(n)), {
    message: 'at most 3 decimals, e.g. 10000 or 2.5',
  });

/** A schedule's rule and reminder, as the app's schedule sheet sets them (POST /schedules). */
const scheduleFields = {
  name: shortText(120).describe('What is done, e.g. Oil change'),
  every_months: z
    .number()
    .int()
    .min(1)
    .max(600)
    .describe(
      `Repeats every so many months. A planned count: ${COUNT_EVERY_MONTHS.min} to ${COUNT_EVERY_MONTHS.max}`,
    ),
  every_units: meterAmount
    .refine((n) => n > 0, { message: 'more than 0' })
    .describe('Repeats every so many units of a meter (km, hours); whichever comes first'),
  meter_id: uuid.describe(
    'The thing’s meter every_units counts on (get_thing lists them); its only meter when left out',
  ),
  due_on: isoDate.describe('A one-off: the day it is due, with no interval'),
  lead_days: z
    .number()
    .int()
    .min(0)
    .max(365)
    .describe('Remind this many days before; 14 unless set'),
  lead_units: meterAmount.describe('Remind this many units before'),
  anchor_on: isoDate.describe('When it was last done (today unless set), not in the future'),
  anchor_value: meterAmount.describe('The meter’s reading when it was last done'),
};

/** A schedule as the schedule tools answer it. Its name and its subject's are people's words. */
const scheduleItem = z.object({
  id: uuid,
  location_id: uuid,
  kind: z.enum(SCHEDULE_KINDS),
  subject: z.object({
    type: z.enum(['thing', 'place']),
    id: uuid,
    short_code: z.string().nullable(),
    untrusted: z.object({ name: z.string() }),
  }),
  every_months: z.number().int().nullable(),
  every_units: z.number().nullable(),
  meter_id: uuid.nullable(),
  due_on: z.string().nullable(),
  lead_days: z.number().int(),
  lead_units: z.number().nullable(),
  anchor_on: z.string(),
  anchor_value: z.number().nullable(),
  active: z.boolean(),
  next: z.object({
    state: z.enum(['upcoming', 'due', 'overdue', 'done']),
    due_on: z.string().nullable(),
    due_value: z.number().nullable(),
  }),
  untrusted: z.object({ name: z.string() }),
});

// --- Thing links (#631) ----------------------------------------------------------------------

const linkKind = z
  .enum(LINK_KINDS)
  .describe(
    'How thing_id relates to to_thing_id: `accessory_of`, `spare_part_for`, `consumable_for` (thing_id is that for to_thing_id), `bundled_with`, `replaces` (thing_id replaces to_thing_id), `related`',
  );

/** A link as get_thing and link_things cite it: the other thing's name is people's words. */
const thingLink = z.object({
  id: uuid,
  kind: z.enum(LINK_KINDS),
  direction: z
    .enum(['from', 'to'])
    .describe('`from`: this thing is `kind` the other; `to`: the other is `kind` this one'),
  thing_id: uuid,
  short_code: z.string().nullable(),
  untrusted: z.object({ name: z.string() }),
});

// ---------------------------------------------------------------------------------------------

export type ToolAnnotations = {
  readOnlyHint: boolean;
  destructiveHint: false;
  idempotentHint: boolean;
  openWorldHint: false;
};

export type ToolDef<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> = {
  name: string;
  title: string;
  description: string;
  scope: ToolScope;
  module: ModuleId | null;
  since: ToolSince;
  /** Who is offered it: both unless the entry names fewer. */
  doors: readonly ToolDoor[];
  input: I;
  output: O;
  annotations: ToolAnnotations;
};

const tool = <I extends z.ZodType, O extends z.ZodType>(
  d: Omit<ToolDef<I, O>, 'annotations' | 'doors'> & {
    idempotent?: boolean;
    doors?: readonly ToolDoor[];
  },
): ToolDef<I, O> => {
  const { idempotent, doors, ...rest } = d;
  return Object.freeze({
    ...rest,
    doors: Object.freeze([...(doors ?? TOOL_DOORS)]),
    annotations: Object.freeze({
      readOnlyHint: d.scope === 'read',
      destructiveHint: false as const,
      idempotentHint: d.scope === 'read' || idempotent === true,
      openWorldHint: false as const,
    }),
  });
};

// --- Moving mode (1.x, D251) ------------------------------------------------------------------

const boxCounts = z.object({
  packed: z.number().int(),
  in_transit: z.number().int(),
  unpacked: z.number().int(),
  total: z.number().int(),
});

/** A move as the moving tools cite it. Its name and its destination's name are people's words. */
const moveRef = z.object({
  id: uuid,
  location_id: uuid.describe('The location being packed'),
  to_location_id: uuid
    .nullable()
    .describe('The location the boxes go to; null: rooms of the same location'),
  status: z.enum(MOVE_STATUSES),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  counts: boxCounts.describe('Boxes by state'),
  url: z.string().describe('The move’s board in Kept'),
  untrusted: z.object({
    name: z.string(),
    /** Null when it stays in one location, or you can't see the other one. */
    to_location: z.string().nullable(),
  }),
});

/** One box of a move: a container (a thing) with its number and where it is in the move. */
const moveBox = z.object({
  box_id: uuid.describe('The box’s container (a thing): pack into it, move it, open it'),
  short_code: z.string().nullable().describe('The short ID on its label'),
  number: z.number().int(),
  state: z.enum(BOX_STATES),
  state_at: z.string(),
  visible: z
    .boolean()
    .describe('False when it was unpacked into a location you can’t see: then no name or place'),
  location_id: uuid.nullable(),
  contents: z.number().int().describe('Things directly inside it'),
  destination: z
    .object({ place_id: uuid, location_id: uuid, untrusted: z.object({ name: z.string() }) })
    .nullable()
    .describe('The room it goes to, when one was chosen'),
  url: z.string().describe('The box in Kept'),
  untrusted: z.object({
    name: z.string().nullable(),
    /** Where it is now: places down to its own ("Kitchen › Shelf"). */
    where: z.string().nullable(),
  }),
});

const moveId = uuid.describe('The move (list_moves lists them)');
const boxId = idOrCode.describe('The box: its id, or the short ID on its label');

/** A real size (#484): `[width, depth, height]` in whole millimetres (the service checks them);
 * flat fields, as short as the assistant's tool budget allows. */
const mmBox = z.array(z.number().int()).length(3);

/** Whether a thing fits a space (#484): as it stands, or turned a quarter; else how many mm too
 * big on each side that is. */
const fit = z.object({
  fits: z.boolean(),
  turned: z.boolean(),
  over: z
    .object({ w: z.number().optional(), d: z.number().optional(), h: z.number().optional() })
    .optional()
    .describe('mm too wide, deep or high'),
});

/** A thing's own fields, as add_thing sets them and update_thing changes them: every field the
 * app's create and edit forms set (fields-parity.test.ts in apps/server checks the two stay
 * together). Each detail goes in its own field, never in `notes`. */
const thingFields = {
  type: z.string().max(120).describe('Its type, by name ("Drill", "Car")'),
  type_id: uuid.describe('Its type, by id (instead of `type`)'),
  brand: z.string().max(120),
  model: z.string().max(120),
  serial: z.string().max(100).describe('As printed on it'),
  barcode: z.string().max(64),
  colour: z.string().max(60),
  condition: z.enum(CONDITIONS),
  // "Markdown works" (#613): the app renders a thing's notes; the description is short, as every
  // character of it is sent to the assistant's model (assistant/prompt.test.ts). As long as the
  // app takes (things/validate.ts); the model never sees the length.
  notes: z.string().max(5000).describe('Only what no other field holds; Markdown works'),
  aliases: z.array(shortText(200)).max(20).describe('Other names for it'),
  tags: z
    .array(shortText(60))
    .max(20)
    .describe('Tag names; a name no tag has yet makes one, where your role may'),
  belongs_to: shortText(200).describe('Whose it is: a person’s name'),
  manual_url: z.url({ protocol: /^https?$/ }).max(2000),
  expires_on: isoDate,
  expiry_lead_days: z.number().int().min(0).max(3650).describe('Days before expiry to remind'),
  keep_at_least: z.number().min(0).max(999_999).describe('A consumable’s minimum stock'),
  custom: z.record(z.string().max(64), z.unknown()).describe('Its type’s own fields, by key'),
  size: mmBox.describe('mm [W, D, H], as it stands'),
  inside: mmBox,
};

/** Each field of a shape, nullable (update_thing: null clears it). */
const nullable = <T extends Record<string, z.ZodType>>(shape: T) =>
  Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.nullable()])) as {
    [K in keyof T]: z.ZodNullable<T[K]>;
  };

const { aliases, tags, custom, ...clearable } = thingFields;

/** One item of `add_thing` (D213: a spoken list is one call with several items). */
export const addThingItem = z
  .object({
    name: shortText(200),
    quantity: z.number().int().min(1).max(100_000).optional(),
    place_id: idOrCode.optional().describe('An existing place or container'),
    new_place: z
      .object({
        name: shortText(120),
        parent_id: idOrCode.optional(),
        kind: z.string().max(40).optional(),
      })
      .optional()
      .describe('A place that does not exist yet; it is proposed with the thing (D213)'),
    // A price is optional, as on POST /things and the create sheet (a gift, a price nobody
    // kept); it comes with its currency. The refinements stay out of the schema the model reads.
    purchase: z
      .object({
        purchased_on: isoDate.optional(),
        price: money.shape.amount.optional().describe('The price of one, with its currency'),
        currency: money.shape.currency.optional(),
        shop: shortText(200).optional(),
      })
      .refine((p) => (p.price === undefined) === (p.currency === undefined), {
        message: 'Send a price with its currency, or neither.',
        path: ['price'],
      })
      .refine((p) => Object.values(p).some((v) => v !== undefined), {
        message: 'give at least purchased_on, shop or price.',
      })
      .optional(),
    acquired_from: z.string().max(200).optional().describe('Where it came from'),
  })
  .extend(z.object(thingFields).partial().shape);

/** One item of `draft_thing` (#501): add_thing's. A draft makes no place, tag or person before a
 * person has checked it (it waits in an existing place, a container or Unplaced), so `new_place`
 * is read only to report in `not_set` that it was left out (D412), and a tag or a `belongs_to`
 * name Kept hasn't got is reported there too. */
export const draftThingItem = addThingItem.extend({
  new_place: addThingItem.shape.new_place.describe(
    'Not made for a draft: left out and reported in not_set. Use place_id or leave it Unplaced',
  ),
  tags: addThingItem.shape.tags.describe(
    'Tag names; a name no tag has is not made for a draft, it comes back in not_set',
  ),
  belongs_to: addThingItem.shape.belongs_to.describe(
    'Whose it is: a person’s name; a name no person has is not made for a draft, it comes back in not_set',
  ),
});

/** Gear in a rack (#373): its height and its unit, as the thing page's position sheet sets them;
 * update_thing changes them, move_thing sets them on the way in (#547). */
const rackFields = {
  rack_units: z.number().describe('Height in U; 0: beside the rails'),
  rack_at: z
    .object({ u: z.number(), face: z.enum(RACK_FACES), full: z.boolean() })
    .describe('u: lowest unit, as the rack numbers them'),
};

/** update_thing's fields: each of a thing's fields; `null` clears one. */
const updateFields = z
  .object({
    name: shortText(200),
    quantity: z.number().min(0).max(999_999_999),
    aliases,
    tags,
    custom,
    ...nullable(clearable),
    acquired_from: z.string().max(200).nullable().describe('Where it came from'),
    provenance_notes: z.string().max(5000).nullable(),
    // #373: gear in a rack, as the thing page's position sheet sets it (the service checks the
    // ranges: the assistant's tools have a size budget).
    rack_units: rackFields.rack_units.nullable(),
    rack_at: rackFields.rack_at.nullable(),
    // #348, #215: the purchase as the thing page edits it; changes it or records one.
    // Plain strings in the schema the model reads (the service checks the date, the amount and
    // the currency, as the purchase routes do): the assistant's tools have a size budget.
    purchase: z
      .object({
        purchased_on: z.iso.date(),
        shop: shortText(200).nullable(),
        on_receipt: shortText(300),
        price: z.string().max(40).nullable(),
        currency: z.string().max(8),
        notes: z.string().max(5000).nullable(),
      })
      .partial(),
  })
  .partial()
  .refine((f) => Object.keys(f).length > 0, { message: 'at least one field' });

// #432: a furniture template, as Settings → Account → Templates → Furniture shows it. Built-in
// templates are listed by key, the account's own by id; create_place takes either, or the name.
const templateLayout = z.union([
  z.object({
    kind: z.literal('grid'),
    across: z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.side),
    up: z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.side),
  }),
  z.object({
    kind: z.enum(['levels', 'drawers']),
    count: z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.count),
  }),
  // #484: a rack; its ranges are the service's, as create_place's.
  z.object({
    kind: z.literal('rack'),
    units: z.number().int(),
    width: z.number().int(),
    numbering: z.enum(RACK_NUMBERINGS),
    mount: z.enum(RACK_MOUNTS),
  }),
]);
const side = z.number().int().min(1).max(OUTER_SIZE_MAX_CM);
const outerSize = z
  .object({ width_cm: side.optional(), depth_cm: side.optional(), height_cm: side.optional() })
  .refine((o) => Object.values(o).some((v) => v !== undefined), {
    message: 'width_cm, depth_cm or height_cm',
  })
  .describe('The outside in whole centimetres');
/** The form's fields (Settings → Account → Templates → Furniture), as create and update take them. */
const templateFields = {
  name: shortText(80),
  layout: templateLayout.describe(
    '`grid`: cubes, across × up as it stands upright; `levels`: shelves; `drawers`; `rack` (no compartments)',
  ),
  kind: z.string().max(40).describe('The furniture’s place kind (furniture unless set)'),
  compartment_kind: z
    .string()
    .max(40)
    .describe('Each compartment’s place kind: cube, shelf, drawer or the account’s own'),
  compartment_name: z
    .string()
    .max(120)
    .describe('With {n}, {row}, {col}, {parent} (the furniture’s code), {parent_name}'),
  code_pattern: z
    .string()
    .max(100)
    .nullable()
    .describe('Each compartment’s code, e.g. {parent}-S{n:02}'),
  shared_with: z.array(uuid).min(1).max(100).describe('Location ids; this location unless set'),
  product_url: z.string().max(2000).nullable().describe('The product’s web page'),
  outer_size: outerSize.nullable(),
};
const placeTemplateItem = z.object({
  id: z.string().describe('The template’s id, or a built-in key'),
  builtin: z.boolean(),
  layout: templateLayout,
  kind: z.string(),
  compartment_kind: z.string().nullable(),
  outer_size: z
    .object({
      width_cm: z.number().int().optional(),
      depth_cm: z.number().int().optional(),
      height_cm: z.number().int().optional(),
    })
    .nullable(),
  has_picture: z.boolean(),
  /** The account's own: where it is shared, and whether the caller may change it. */
  shared_with: z.array(uuid),
  can_edit: z.boolean(),
  untrusted: z.object({
    name: z.string(),
    compartment_name: z.string().nullable(),
    code_pattern: z.string().nullable(),
    product_url: z.string().nullable(),
  }),
});

export const TOOL_DEFS = Object.freeze({
  // --- read, core ----------------------------------------------------------------------------
  capabilities: tool({
    name: 'capabilities',
    title: 'What can I do here?',
    description:
      'What can I do in each location? Lists every location you can reach, its modules and the tools you may call there.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({}),
    output: z.object({
      scope: z.enum(TOOL_SCOPES),
      locations: z.array(
        locationRef.extend({ modules: z.array(z.enum(MODULE_IDS)), tools: z.array(z.string()) }),
      ),
    }),
  }),
  list_locations: tool({
    name: 'list_locations',
    title: 'Locations',
    description: 'Which locations can I see? Lists them with your role and their time zone.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({}),
    output: list(locationRef),
  }),
  search_things: tool({
    name: 'search_things',
    title: 'Search things',
    description:
      'Which things match these words? Searches names, aliases, types, brands and notes, with filters.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      query: z.string().trim().max(200),
      filters: z
        .object({
          type: z.string().max(120).optional(),
          place_id: idOrCode.optional(),
          status: z.enum([...LIFECYCLES, ...DERIVED_STATES]).optional(),
          tag: z.string().max(80).optional(),
          // 1.x (#209): several tags, any or all of them.
          tags: z
            .array(z.string().trim().min(1).max(80))
            .min(1)
            .max(10)
            .optional()
            .describe('Tag names (list_tags lists them)'),
          tag_match: z
            .enum(['any', 'all'])
            .optional()
            .describe(
              '`all`: things with every tag in `tags`; `any` (the default): with one of them',
            ),
        })
        .optional(),
      cursor,
      limit,
    }),
    output: searchList(thingSummary),
  }),
  where_is: tool({
    name: 'where_is',
    title: 'Where is it?',
    description:
      'Where is a thing? Give a name or words from it; answers the best matches with their full place path.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({ location_id: locationId, query: shortText(200) }),
    output: searchList(thingSummary.extend({ uncertain: z.boolean() })),
  }),
  get_thing: tool({
    name: 'get_thing',
    title: 'A thing',
    description: 'What do we know about this thing? Give its id or short ID.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({ location_id: locationId, thing_id: idOrCode }),
    output: z.object({
      thing: thingSummary.extend({
        type_id: uuid.nullable(),
        condition: z.enum(CONDITIONS).nullable(),
        container: z.boolean(),
        // 1.x (#209): its tags, A to Z.
        tags: z.array(tagRef).optional(),
        untrusted: thingRef.shape.untrusted.extend({
          type: z.string().nullable(),
          brand: z.string().nullable(),
          model: z.string().nullable(),
          serial: z.string().nullable(),
          barcode: z.string().nullable(),
          colour: z.string().nullable(),
          notes: z.string().nullable(),
          fields: z.record(z.string(), z.unknown()).optional(),
          // #897: the rest of what add_thing and update_thing take, each there once it is set.
          belongs_to: z.string().optional(),
          manual_url: z.string().optional(),
          acquired_from: z.string().optional(),
          provenance_notes: z.string().optional(),
        }),
        expires_on: z.string().optional(),
        expiry_lead_days: z.number().optional(),
        keep_at_least: z.number().optional(),
        // Where it was bought: `shop` and `on_receipt`, as update_thing takes them (`on_receipt`
        // where it isn't just the thing's name).
        purchase: z
          .object({
            purchased_on: z.string().nullable(),
            price: money.optional(),
            untrusted: z
              .object({ shop: z.string().optional(), on_receipt: z.string().optional() })
              .optional(),
          })
          .optional(),
        meters: z
          .array(
            z.object({
              id: uuid,
              unit: z.string(),
              last_value: z.number().nullable(),
              last_taken_at: z.string().nullable(),
              untrusted: z.object({ name: z.string() }),
            }),
          )
          .optional(),
        // 1.x (D248): documents linked from the location's Paperless-ngx, as Kept cached them.
        paperless_documents: z
          .array(
            z.object({
              document_id: z.number().int().describe('The document’s id in Paperless-ngx'),
              kind: z.enum(['receipt', 'invoice', 'manual', 'warranty_doc', 'document']),
              date: z.string().nullable(),
              copied: z.boolean().describe('A copy is also attached in Kept'),
              untrusted: z.object({ title: z.string(), type: z.string().nullable() }),
            }),
          )
          .optional()
          .describe('Receipts, manuals and other documents linked from Paperless-ngx'),
        // #631: its links to other things (the thing page's Links), each with its id for
        // unlink_things.
        links: z.array(thingLink).optional().describe('Accessories, spare parts and other links'),
        links_total: z
          .number()
          .int()
          .optional()
          .describe('How many links it has, when `links` lists only the first ones'),
        // 1.14 (#170): who has it (its open hand-over line), and a kit's parts.
        with: z
          .object({
            handover_id: uuid,
            since: z.string(),
            due_on: z.string().nullable(),
            in_box: z.string().nullable().describe('Lent inside this, when it went in a box'),
            untrusted: z.object({ person: z.string() }),
          })
          .optional()
          .describe('Lent out: to whom, since when'),
        kit: z
          .object({
            complete: z.boolean(),
            parts: z.array(
              z.object({
                thing_id: uuid,
                status: z.enum(['in_kit', 'elsewhere', 'missing', 'with_someone', 'trashed']),
                untrusted: z.object({ name: z.string().nullable() }),
              }),
            ),
          })
          .optional()
          .describe('A kit: its parts and where each is'),
        // #373: gear in a rack.
        rack: z
          .object({
            place_id: uuid,
            units: z.number().nullable(),
            u: z.number().nullable().describe('Lowest unit, as the rack numbers them'),
            face: z.enum(RACK_FACES).nullable(),
            full: z.boolean().nullable(),
            // #484: its width and depth against the rack's.
            fit: fit.nullable(),
          })
          .optional(),
        // #484: its real size, as add_thing and update_thing take it.
        size: mmBox.optional(),
        inside: mmBox.optional(),
        url: z.string().describe('The thing’s page in Kept'),
      }),
    }),
  }),
  list_contents: tool({
    name: 'list_contents',
    title: 'What is in it?',
    description:
      'What is in this place or container? Lists places and things below it, 1 to 3 levels deep.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      place_id: idOrCode.optional(),
      container_id: idOrCode.optional(),
      depth: z.number().int().min(1).max(3).optional(),
      cursor,
      limit,
    }),
    output: z.object({
      parent: z.union([placeRef, thingRef]),
      items: z.array(
        z.object({
          depth: z.number().int().min(1).max(3),
          place: placeRef.optional(),
          thing: thingSummary.optional(),
        }),
      ),
      // #436: a piece of furniture's size as it stands (first page only), for update_place's
      // `layout`; its compartments are among the items.
      furniture: z
        .object({
          kind: z.enum(PLACE_LAYOUT_KINDS),
          columns: z.number().int(),
          rows: z.number().int(),
        })
        .optional()
        .describe('Furniture with compartments: its size as it stands'),
    }),
  }),
  thing_history: tool({
    name: 'thing_history',
    title: 'History',
    description:
      'What happened to this thing? Its history, newest first: who did what and when (values hidden where your role hides them).',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({ location_id: locationId, thing_id: idOrCode, cursor, limit }),
    output: list(
      z.object({
        id: uuid,
        at: z.string(),
        action: z.string(),
        actor_type: z.enum(['user', 'token', 'system']),
        untrusted: z.object({ actor: z.string().nullable(), summary: z.string() }),
      }),
    ),
  }),
  find_documents: tool({
    name: 'find_documents',
    title: 'Documents',
    description:
      'Where is the receipt, manual or warranty for something? Lists attachments with what they belong to; open them in Kept.',
    scope: 'read',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode.optional(),
      query: z.string().trim().max(200).optional(),
      roles: z.array(z.enum(ATTACHMENT_ROLES)).max(ATTACHMENT_ROLES.length).optional(),
      cursor,
      limit,
    }),
    output: list(
      z.object({
        attachment_id: uuid,
        role: z.enum(ATTACHMENT_ROLES),
        subject: z.object({
          type: z.enum(['thing', 'place', 'purchase', 'location', 'meter_reading', 'incident']),
          id: uuid,
        }),
        mime: z.string(),
        bytes: z.number().int(),
        added_at: z.string(),
        url: z.string().describe('The subject’s page in Kept; no file bytes over MCP'),
        untrusted: z.object({ title: z.string().nullable(), subject: z.string() }),
      }),
    ),
  }),

  // --- tags (1.x, #209): the assistant is offered them when a question is about tags (select.ts)
  list_tags: tool({
    name: 'list_tags',
    title: 'Tags',
    description:
      'Which tags are there? Lists the tags of the location’s account, A to Z, with how many things have each.',
    scope: 'read',
    module: null,
    since: '1.x',
    input: z.object({
      location_id: locationId,
      query: z.string().trim().max(80).optional().describe('Words from a tag’s name'),
      cursor,
      limit,
    }),
    output: list(tagRef.extend({ things: z.number().int() })),
  }),
  tag_things: tool({
    name: 'tag_things',
    title: 'Tag things',
    description:
      'Add tags to things, or take them off. Tags are named; a tag added that does not exist yet is made.',
    scope: 'write',
    module: null,
    since: '1.x',
    idempotent: true,
    input: z
      .object({
        location_id: locationId,
        thing_ids: z.array(idOrCode).min(1).max(50),
        add: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
        remove: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      })
      .refine((i) => (i.add?.length ?? 0) + (i.remove?.length ?? 0) > 0, {
        message: 'add or remove at least one tag',
      }),
    output: writeResult.extend({
      /** One undoable event per changed thing (one Undo undoes all). */
      audit_event_ids: z.array(uuid),
      changed: z.array(thingRef),
      created_tags: z.array(tagRef),
      /** Names in `remove` that no tag has. */
      not_found: z.array(z.object({ untrusted: z.object({ value: z.string() }) })),
    }),
  }),

  // --- read, modules -------------------------------------------------------------------------
  upcoming: tool({
    name: 'upcoming',
    title: 'What is coming up?',
    description:
      'What is due, overdue or expiring soon? Schedules, warranties, loans and low stock within some days.',
    scope: 'read',
    module: 'schedules',
    since: 4,
    input: z.object({
      location_id: locationId,
      within_days: z.number().int().min(1).max(366).optional(),
      kinds: z
        .array(z.enum(['due', 'overdue', 'expiring', 'low_stock', 'loans']))
        .max(5)
        .optional(),
      cursor,
      limit,
    }),
    output: list(
      z.object({
        kind: z.enum(['due', 'overdue', 'expiring', 'low_stock', 'loans']),
        source_type: z.string(),
        source_id: uuid,
        due_on: z.string().nullable(),
        thing: thingRef.optional(),
        untrusted: z.object({ title: z.string() }),
      }),
    ),
  }),

  // --- write, core ---------------------------------------------------------------------------
  add_thing: tool({
    name: 'add_thing',
    title: 'Add things',
    description:
      'Add things: every one the person listed goes in `items`, in one call. Each detail in its own field (type, colour, condition, purchase …), never in notes. `new_place`: a place not made yet.',
    scope: 'write',
    module: null,
    since: 6,
    input: z.object({ location_id: locationId, items: z.array(addThingItem).min(1).max(20) }),
    output: writeResult.extend({
      /** One undoable event per thing and per new place, in write order (one Undo undoes all). */
      audit_event_ids: z.array(uuid),
      things: z.array(thingRef),
      places: z.array(placeRef),
      /** Per item, where it landed: `status` says whether its place already existed, was
       * just made, or is the default Unplaced bucket; `place` is its index in `places` (null
       * for Unplaced, or when it went into a container: then `container_id` says which).
       * `item` is the index in `items`. */
      placed: z.array(
        z.object({
          item: z.number().int().min(0),
          status: z.enum(['found', 'created', 'unplaced']),
          place: z.number().int().min(0).nullable(),
          container_id: uuid.optional(),
        }),
      ),
      attach_link: z.string().optional(),
      /** A type or brand named for an item that Kept doesn't know; the thing was added without
       * it. `item` is the index in `items`. */
      not_set: z
        .array(
          z.object({
            item: z.number().int().min(0),
            field: z.enum(['type', 'brand', 'tag']),
            untrusted: z.object({ value: z.string() }),
          }),
        )
        .optional(),
    }),
  }),
  // 1.x (#501): the same things as add_thing, saved as drafts that wait in the Inbox for a person
  // to Accept or Discard, as a Capture or an Email-in receipt does. MCP only: the assistant's
  // card is already the person's check (D213).
  draft_thing: tool({
    name: 'draft_thing',
    title: 'Add things as drafts for review',
    description:
      'Save things as drafts in the Inbox: a person checks each one, then accepts or discards it. For things read from emails or receipts. Same fields as add_thing; no new places.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    input: z.object({ location_id: locationId, items: z.array(draftThingItem).min(1).max(20) }),
    output: writeResult.extend({
      /** One undoable event per draft, in write order. */
      audit_event_ids: z.array(uuid),
      /** The drafts, in `items` order. */
      things: z.array(thingRef),
      inbox_url: z.string().describe('The Inbox in Kept, where a person accepts or discards them'),
      /** Per item, where it waits: an existing place, a container, or Unplaced. */
      placed: z.array(
        z.object({
          item: z.number().int().min(0),
          status: z.enum(['found', 'unplaced']),
          place: z.number().int().min(0).nullable(),
          container_id: uuid.optional(),
        }),
      ),
      places: z.array(placeRef),
      /** A type, tag or person named for an item that Kept doesn't have, or a new place: the
       * draft was saved without it (a draft makes no tag, person or place). `item` is the index
       * in `items`. */
      not_set: z
        .array(
          z.object({
            item: z.number().int().min(0),
            field: z.enum(['type', 'tag', 'new_place', 'belongs_to']),
            untrusted: z.object({ value: z.string() }),
          }),
        )
        .optional(),
    }),
  }),
  update_thing: tool({
    name: 'update_thing',
    title: 'Change a thing',
    description:
      'Change a thing’s fields: each detail in its own field (type, colour, condition …), never in notes; null clears one. Secret fields and prices only where allowed.',
    scope: 'write',
    module: null,
    since: 6,
    idempotent: true,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      fields: updateFields,
    }),
    output: writeResult.extend({ thing: thingRef, changed_fields: z.array(z.string()) }),
  }),
  move_thing: tool({
    name: 'move_thing',
    title: 'Move a thing',
    description:
      'Move a thing to another place or container. Give a quantity to move only some of them (the rest stay). rack_at: its unit in a rack.',
    scope: 'write',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      to_place_id: idOrCode.optional(),
      to_container_id: idOrCode.optional(),
      quantity: z.number().int().min(1).optional(),
      // #547: where it goes in a rack, as update_thing takes it; left out, it has no unit yet.
      rack_units: rackFields.rack_units.optional(),
      rack_at: rackFields.rack_at.optional(),
    }),
    output: writeResult.extend({
      thing: thingRef,
      split_from: uuid.optional(),
      /** #547: the move's event and the rack position's, when it set one (one Undo undoes both). */
      audit_event_ids: z.array(uuid).optional(),
    }),
  }),
  // 1.x: a thing's lifecycle, as the thing page's Change lifecycle sheet and Archive set it
  // (POST /things/:id/lifecycle): in use, or any of the ways a thing ends. Sold, given away, lost
  // or put away, the thing keeps its record and history and stays out of the Trash; the change is
  // undoable for 7 days, and `in_use` brings it back. Like the sheet, a call sends the whole end:
  // an ended detail left out is cleared. MCP only, like Moving mode: the assistant's card has no
  // rows for it yet.
  change_lifecycle: tool({
    name: 'change_lifecycle',
    title: 'Change lifecycle',
    description:
      'Change a thing’s lifecycle as Change lifecycle does: sold, given away, lost, archived, another end, or back `in_use`. Kept keeps its record. Send the whole end: a detail left out is cleared.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    idempotent: true,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      lifecycle: z
        .enum(LIFECYCLES)
        .describe(
          '`archived`: still yours, put away. `disposed`: thrown away or recycled. `in_use`: back in use, which clears the ended details',
        ),
      ended_on: isoDate.optional().describe('When it ended'),
      ended_to: shortText(200).optional().describe('Who it went to (sold, given away, returned)'),
      ended_notes: shortText(5000).optional(),
      ended_price: money.optional().describe('What it sold for, where money is shown'),
    }),
    output: writeResult.extend({ thing: thingRef, lifecycle: z.enum(LIFECYCLES) }),
  }),
  mark_seen: tool({
    name: 'mark_seen',
    title: 'Seen it',
    description: 'I just saw this thing where Kept says it is. Give its id or short ID.',
    scope: 'write',
    module: null,
    since: 6,
    idempotent: true,
    input: z.object({ location_id: locationId, thing_id: idOrCode }),
    output: writeResult.extend({ thing: thingRef, last_seen_at: z.string() }),
  }),
  create_place: tool({
    name: 'create_place',
    title: 'Add a place',
    description:
      'Add a place inside another, or at the top of the location. `template` adds furniture and its compartments.',
    scope: 'write',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      parent_id: idOrCode.optional(),
      name: shortText(120),
      kind: z
        .string()
        .max(40)
        .optional()
        .describe(`A place kind: ${BUILTIN_PLACE_KINDS.join(', ')} or the account’s own`),
      // #238: the app's "Furniture with compartments", with the same fields.
      template: z
        .string()
        .max(80)
        .optional()
        .describe(
          `${[...BUILTIN_PLACE_TEMPLATE_KEYS, ...BUILTIN_RACK_TEMPLATE_KEYS].join(', ')}, or a template's id or name (list_place_templates)`,
        ),
      orientation: z.enum(PLACE_ORIENTATIONS).optional(),
      // #373: a rack's height in units, and where U1 is.
      units: z.number().int().optional(),
      numbering: z.enum(RACK_NUMBERINGS).optional(),
      count: z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.count).optional(),
      code: z.string().max(100).optional(),
      code_pattern: z.string().max(100).nullable().optional(),
      // #372: a room's real size, as the app's Add a room takes it; both or neither.
      width_cm: z.number().int().min(MAP_LIMITS.minRoom).max(MAP_LIMITS.maxRoom).optional(),
      length_cm: z.number().int().min(MAP_LIMITS.minRoom).max(MAP_LIMITS.maxRoom).optional(),
    }),
    output: writeResult.extend({
      place: placeRef,
      compartments: z.number().int().optional(),
    }),
  }),
  // 1.x (#313): the app's place form (Rename, Move, its fields, Order of the places here) and
  // Turn places into boxes, through their routes' operations, with the app's undo.
  update_place: tool({
    name: 'update_place',
    title: 'Change a place',
    description:
      'Change a place: name, kind, icon, parent, fields, rack, order. `move` steps it. Furniture: `turn`, `layout` (only adds), `renumber` with them; `template` (key, id, name) adds compartments.',
    scope: 'write',
    module: null,
    since: '1.x',
    input: z
      .object({
        location_id: locationId,
        place_id: idOrCode,
        fields: z
          .object({
            name: shortText(120),
            kind: z
              .string()
              .max(40)
              .describe(`A place kind: ${BUILTIN_PLACE_KINDS.join(', ')} or the account’s own`),
            // Checked here, so the assistant hears of a bad one before it shows a card; as a
            // refinement, its pattern isn't sent to the model.
            icon: z
              .string()
              .max(60)
              .refine((v) => /^(lucide|tabler|kept):[a-z0-9-]+$/.test(v), {
                error: '`lucide:` and an icon’s name, like lucide:bed-double, or null.',
              })
              .nullable()
              .describe('`lucide:<name>`; null: its kind’s'),
            parent_id: idOrCode.nullable().describe('null: the top of the location'),
            child_order: z.enum(CHILD_ORDERS).describe('`name`: A to Z; `custom`: their own order'),
            custom: z
              .record(z.string().max(64), z.unknown())
              .describe('Its kind’s own fields, by key; null clears one'),
            // #484: its inside, and furniture's or a rack's outside, mm [W, D, H].
            inside: mmBox.nullable(),
            outside: mmBox.nullable().describe('Furniture, mm [W, D, H]'),
            // #484: a rack set up or changed; ranges left to the service, as create_place's.
            rack: z
              .object({
                units: z.number().int(),
                numbering: z.enum(RACK_NUMBERINGS),
                width: z.number().int(),
                mount: z.enum(RACK_MOUNTS),
              })
              .partial(),
          })
          .partial()
          .optional(),
        move: z
          .enum(['up', 'down'])
          .optional()
          .describe('One step up or down: its parent in Custom order, or a floor at the top'),
        // #238 (1.14.4): the app's "Turn it" on furniture made from a template.
        turn: z.enum(TURN_DIRECTIONS).optional(),
        // #436: the app's "Change layout", as the furniture stands (list_contents shows its grid).
        layout: z
          .object({
            kind: z.enum(PLACE_LAYOUT_KINDS).optional().describe('`levels`, `drawers`: one column'),
            // Counts: ranges left to the service (the assistant's size budget). Only more, or as
            // many: taking compartments out puts them in the Trash, which no tool does.
            rows: z.number().int().optional(),
            columns: z.number().int().optional(),
            add_at: z
              .enum(['end', 'start'])
              .optional()
              .describe('Where new ones go: `end` (bottom, right), `start`'),
            compartment_name: shortText(120).optional(),
          })
          .refine((l) => l.kind !== undefined || l.rows !== undefined || l.columns !== undefined, {
            message: 'a kind or a count',
          })
          .optional(),
        // #436: the app's "Add compartments…" on a plain place, from a template as create_place
        // takes it, with its `orientation`, `count` and `code_pattern` beside it. The compartments'
        // names are the template's own.
        template: z.string().min(1).max(80).optional(),
        orientation: z.enum(PLACE_ORIENTATIONS).optional(),
        count: z.number().int().min(1).max(PLACE_LAYOUT_LIMITS.count).optional(),
        code_pattern: z.string().max(100).nullable().optional(),
        renumber: z.boolean().optional(),
      })
      .refine(
        (i) =>
          Object.keys(i.fields ?? {}).length > 0 ||
          i.move !== undefined ||
          i.turn !== undefined ||
          i.layout !== undefined ||
          i.template !== undefined,
        { message: 'a field, a move, a turn, a layout or a template', path: ['fields'] },
      )
      // `orientation`, `count` and `code_pattern` belong to `template`, and only to it.
      .refine(
        (i) =>
          i.template !== undefined ||
          (i.orientation === undefined && i.count === undefined && i.code_pattern === undefined),
        {
          message: '`orientation`, `count` and `code_pattern` go with `template`, and only then',
          path: ['template'],
        },
      )
      // Renumbering is asked every time furniture turns or changes its layout, as in the app.
      .refine(
        (i) => (i.turn === undefined && i.layout === undefined) === (i.renumber === undefined),
        { message: '`renumber` with `turn` or `layout`, and only then', path: ['renumber'] },
      ),
    output: writeResult.extend({
      place: placeRef,
      changed_fields: z.array(z.string()),
      order: z
        .array(uuid)
        .optional()
        .describe('After a move: the places beside it, in their order now'),
    }),
  }),
  turn_into_boxes: tool({
    name: 'turn_into_boxes',
    title: 'Turn places into boxes',
    description:
      'Turn places into boxes, so each moves with what is in it. Each keeps its id, label and contents; one with places inside stays a place. One Undo turns them all back.',
    scope: 'write',
    module: null,
    since: '1.x',
    input: z.object({
      location_id: locationId,
      place_ids: z.array(idOrCode).min(1).max(50),
    }),
    output: writeResult.extend({
      /** One undoable event per box (one Undo undoes all). */
      audit_event_ids: z.array(uuid),
      boxes: z.array(thingRef).describe('Each box: the same id as the place it was'),
      refused: z.array(
        z.object({
          place: placeRef,
          reason: z
            .enum(['has_places', 'top_level', 'not_here'])
            .describe(
              '`has_places`: places inside it (a box holds things only); `top_level`: at the top of the location, turned into a box in Kept itself; `not_here`: it changed meanwhile',
            ),
        }),
      ),
    }),
  }),
  // 1.x (#432): the account's furniture templates, as Settings → Account → Templates → Furniture
  // lists, makes, copies and changes them, with the same fields and rules (owners and admins of
  // every location a template is shared with). Listing is offered at both doors; making and
  // changing one is MCP's only (the assistant's card has no rows for a template). No tool deletes
  // one or uploads its picture: `attach_link` in the answer opens Kept where the person adds it.
  list_place_templates: tool({
    name: 'list_place_templates',
    title: 'Furniture templates',
    description:
      'Which furniture templates are there? Built-in ones and the account’s own usable here, with layout and patterns.',
    scope: 'read',
    module: null,
    since: '1.x',
    input: z.object({
      location_id: locationId,
      query: z.string().trim().max(80).optional().describe('Words from a template’s name'),
    }),
    output: list(placeTemplateItem),
  }),
  create_place_template: tool({
    name: 'create_place_template',
    title: 'Add a furniture template',
    description:
      'Add a furniture template, as Settings → Templates → Furniture does. `from` copies one (built-in or own); give only what differs.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    input: z
      .object({
        location_id: locationId,
        from: z
          .string()
          .max(80)
          .optional()
          .describe('A template to copy: its id, built-in key or name. Its picture comes too'),
        ...z.object(templateFields).partial().shape,
      })
      .refine((i) => i.from !== undefined || (i.name !== undefined && i.layout !== undefined), {
        message: 'a name and a layout, or `from`',
        path: ['layout'],
      }),
    output: writeResult.extend({
      template: placeTemplateItem,
      attach_link: z.string().describe('Opens Kept where the person adds the template’s picture'),
    }),
  }),
  update_place_template: tool({
    name: 'update_place_template',
    title: 'Change a furniture template',
    description:
      'Change one of the account’s furniture templates, as its form does. Furniture already made from it stays as it is.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    idempotent: true,
    input: z.object({
      location_id: locationId,
      template: z.string().min(1).max(80).describe('Its id or name'),
      fields: z
        .object({ ...templateFields, remove_picture: z.literal(true) })
        .partial()
        .refine((f) => Object.keys(f).length > 0, { message: 'at least one field' }),
    }),
    output: writeResult.extend({
      template: placeTemplateItem,
      changed_fields: z.array(z.string()),
      attach_link: z.string().describe('Opens Kept where the person adds or changes its picture'),
    }),
  }),
  attach_link: tool({
    name: 'attach_link',
    title: 'Add a photo or document',
    description:
      'A link that opens Kept’s capture sheet for this thing or place, so the person can add a photo, receipt or document.',
    scope: 'write',
    module: null,
    since: 6,
    idempotent: true,
    input: z.object({
      location_id: locationId,
      subject_type: z.enum(['thing', 'place']),
      subject_id: idOrCode,
      role: z.enum(ATTACHMENT_ROLES).optional(),
    }),
    output: z.object({ url: z.string() }),
  }),
  log_reading: tool({
    name: 'log_reading',
    title: 'Log a reading',
    description:
      'Record a meter reading (odometer, hours, electricity). Give the thing or the meter, the value and when.',
    scope: 'write',
    module: null,
    since: 6,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode.optional(),
      meter_id: uuid.optional(),
      value: z.number().finite().nonnegative(),
      taken_at: isoDateTime.optional(),
    }),
    output: writeResult.extend({
      reading: z.object({
        id: uuid,
        meter_id: uuid,
        value: z.number(),
        unit: z.string(),
        taken_at: z.string(),
      }),
      to_inbox: z.boolean().describe('True when the reading needs a look and went to the Inbox'),
    }),
  }),

  // #631: the thing page's Links (POST /things/:id/links, DELETE /thing-links/:linkId), MCP only.
  // Undoable for 7 days, both. Paperless links stay with the app (D248).
  link_things: tool({
    name: 'link_things',
    title: 'Link two things',
    description:
      'Link a thing to another of the same location, as its Links do: an accessory, a spare part or a consumable for it, bundled with it, replacing it, or related.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      to_thing_id: idOrCode,
      kind: linkKind,
    }),
    output: writeResult.extend({ link: thingLink.extend({ from_thing_id: uuid }) }),
  }),
  unlink_things: tool({
    name: 'unlink_things',
    title: 'Unlink two things',
    description:
      'Remove a link between two things: its id (get_thing lists them), or the two things and the kind in the direction it was made (`bundled_with` and `related` either way). The things stay.',
    scope: 'write',
    module: null,
    since: '1.x',
    doors: ['mcp'],
    idempotent: false,
    input: z
      .object({
        location_id: locationId,
        link_id: uuid.optional(),
        thing_id: idOrCode.optional(),
        to_thing_id: idOrCode.optional(),
        kind: linkKind.optional(),
      })
      .refine(
        (i) =>
          i.link_id !== undefined ||
          (i.thing_id !== undefined && i.to_thing_id !== undefined && i.kind !== undefined),
        { message: 'link_id, or thing_id, to_thing_id and kind', path: ['link_id'] },
      ),
    output: writeResult.extend({ link_id: uuid }),
  }),

  // --- write, lending ------------------------------------------------------------------------
  lend_thing: tool({
    name: 'lend_thing',
    title: 'Lend',
    description:
      'Lend a thing to someone, with an optional due date. A box or a kit goes with everything in it, each on its own line.',
    scope: 'write',
    module: 'lending',
    since: 4,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      person: shortText(120).describe('A person’s name or id'),
      due_on: isoDate.optional(),
      quantity: z.number().int().min(1).optional(),
      with_parts_elsewhere: z
        .boolean()
        .optional()
        .describe('A kit: lend its parts kept elsewhere with it too'),
    }),
    output: writeResult.extend({
      thing: thingRef,
      loan_id: uuid,
      handover_id: uuid,
      lines: z.number().int().describe('How many things went'),
      left_behind: z
        .array(
          z.object({
            thing_id: uuid,
            reason: z.enum(['on_loan', 'in_repair', 'ended']),
          }),
        )
        .describe('Inside it, but not lent: already lent, in repair or no longer in use'),
    }),
  }),
  return_thing: tool({
    name: 'return_thing',
    title: 'Returned',
    description:
      'A lent or borrowed thing came back (all of it, or a quantity). A box or kit brings back what is still out with it.',
    scope: 'write',
    module: 'lending',
    since: 4,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      quantity: z.number().int().min(1).optional(),
      condition: z.enum(CONDITIONS).optional().describe('The condition it came back in'),
      // #374: the return dialog's fields (#215).
      damaged: z.boolean().optional(),
      note: z.string().trim().max(2000).optional(),
      taken_back_by: shortText(120)
        .optional()
        .describe('The member who took it back; you if unset'),
    }),
    output: writeResult.extend({
      thing: thingRef,
      loan_id: uuid,
      lines_returned: z.number().int(),
    }),
  }),
  borrow_thing: tool({
    name: 'borrow_thing',
    title: 'Borrow',
    description:
      'Record a thing borrowed from someone: it is added as theirs, where you put it, with an optional due date.',
    scope: 'write',
    module: 'lending',
    since: 4,
    // A borrowed thing is added as the lender's (step 4's borrow, D56), so it takes a name and a
    // place, not an existing thing.
    input: z.object({
      location_id: locationId,
      name: shortText(200),
      place_id: idOrCode.optional().describe('Where you put it; the Unplaced area when left out'),
      person: shortText(120).describe('A person’s name or id'),
      due_on: isoDate.optional(),
    }),
    output: writeResult.extend({ thing: thingRef, loan_id: uuid }),
  }),

  // --- write, schedules ----------------------------------------------------------------------
  complete_schedule: tool({
    name: 'complete_schedule',
    title: 'Done',
    description: 'A scheduled task was done (on a date, or at a meter value).',
    scope: 'write',
    module: 'schedules',
    since: 4,
    input: z.object({
      location_id: locationId,
      schedule_id: uuid,
      done_on: isoDate.optional(),
      value: z.number().finite().nonnegative().optional(),
    }),
    output: writeResult.extend({ schedule_id: uuid, next_due_on: z.string().nullable() }),
  }),
  snooze_schedule: tool({
    name: 'snooze_schedule',
    title: 'Snooze',
    description: 'Put off a scheduled task until a date or a meter value.',
    scope: 'write',
    module: 'schedules',
    since: 4,
    input: z.object({
      location_id: locationId,
      schedule_id: uuid,
      until_date: isoDate.optional(),
      until_value: z.number().finite().nonnegative().optional(),
    }),
    output: writeResult.extend({ schedule_id: uuid }),
  }),

  // #620: a schedule's sheet, Add and Edit (POST /schedules, PATCH /schedules/:id), MCP only like
  // the other forms the assistant's card has no rows for. Nothing deletes one: `active: false`
  // turns it off. Undoable for 7 days, both.
  create_schedule: tool({
    name: 'create_schedule',
    title: 'Add a schedule',
    description:
      'Add a schedule to a thing or a place, as New schedule does: every so many months and/or units of a meter (whichever first), or once on a date.',
    scope: 'write',
    module: 'schedules',
    since: '1.x',
    doors: ['mcp'],
    input: z
      .object({
        location_id: locationId,
        thing_id: idOrCode.optional(),
        place_id: idOrCode.optional(),
        kind: z
          .enum(SCHEDULE_KINDS)
          .optional()
          .describe('`task` unless set; `count`: a planned count of a place, every 1 to 24 months'),
        ...scheduleFields,
        every_months: scheduleFields.every_months.optional(),
        every_units: scheduleFields.every_units.optional(),
        meter_id: scheduleFields.meter_id.optional(),
        due_on: scheduleFields.due_on.optional(),
        lead_days: scheduleFields.lead_days.optional(),
        lead_units: scheduleFields.lead_units.optional(),
        anchor_on: scheduleFields.anchor_on.optional(),
        anchor_value: scheduleFields.anchor_value.optional(),
      })
      .refine((i) => (i.thing_id === undefined) !== (i.place_id === undefined), {
        message: 'thing_id or place_id, one of them',
        path: ['thing_id'],
      }),
    output: writeResult.extend({ schedule: scheduleItem }),
  }),
  update_schedule: tool({
    name: 'update_schedule',
    title: 'Change a schedule',
    description:
      'Change a schedule, as its Edit sheet does; null clears a field. `active: false` turns it off, `true` back on. Nothing deletes one.',
    scope: 'write',
    module: 'schedules',
    since: '1.x',
    doors: ['mcp'],
    idempotent: true,
    input: z.object({
      location_id: locationId,
      schedule_id: uuid,
      fields: z
        .object({
          name: scheduleFields.name,
          every_months: scheduleFields.every_months.nullable(),
          every_units: scheduleFields.every_units.nullable(),
          meter_id: scheduleFields.meter_id.nullable(),
          due_on: scheduleFields.due_on.nullable(),
          lead_days: scheduleFields.lead_days,
          lead_units: scheduleFields.lead_units.nullable(),
          anchor_on: scheduleFields.anchor_on,
          anchor_value: scheduleFields.anchor_value.nullable(),
          active: z.boolean().describe('false turns it off, true back on'),
        })
        .partial()
        .refine((f) => Object.keys(f).length > 0, { message: 'at least one field' }),
    }),
    output: writeResult.extend({ schedule: scheduleItem, changed_fields: z.array(z.string()) }),
  }),

  // --- write, warranties ---------------------------------------------------------------------
  add_warranty: tool({
    name: 'add_warranty',
    title: 'Add a warranty',
    description: 'Record a warranty on a thing: its kind, and when it ends or how many months.',
    scope: 'write',
    module: 'warranties',
    since: 4,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      kind: z.enum(WARRANTY_KINDS),
      ends_on: isoDate.optional(),
      term_months: z.number().int().min(1).max(600).optional(),
      provider: z.string().max(120).optional(),
    }),
    output: writeResult.extend({ warranty_id: uuid, ends_on: z.string().nullable() }),
  }),
  open_claim: tool({
    name: 'open_claim',
    title: 'Open a claim',
    description: 'Open a warranty claim for a thing.',
    scope: 'write',
    module: 'warranties',
    since: 4,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      warranty_id: uuid.optional(),
      reference: z.string().max(120).optional(),
    }),
    output: writeResult.extend({ claim_id: uuid, status: z.enum(CLAIM_STATUSES) }),
  }),
  update_claim: tool({
    name: 'update_claim',
    title: 'Update a claim',
    description: 'Change a warranty claim’s status or reference.',
    scope: 'write',
    module: 'warranties',
    since: 4,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      warranty_id: uuid.optional(),
      reference: z.string().max(120).optional(),
      status: z.enum(CLAIM_STATUSES).optional(),
    }),
    output: writeResult.extend({ claim_id: uuid, status: z.enum(CLAIM_STATUSES) }),
  }),

  // --- write, services and fuel --------------------------------------------------------------
  log_service: tool({
    name: 'log_service',
    title: 'Log a service',
    description:
      'Record a service done on a thing or a place: the date, who did it, the total, the lines (each may use stock from a consumable), which schedules it completes, and notes.',
    scope: 'write',
    module: null,
    since: 5,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode.optional(),
      place_id: idOrCode.optional(),
      serviced_on: isoDate,
      vendor: z.string().max(120).optional(),
      total: money.optional(),
      lines: z
        .array(
          z
            .object({
              description: shortText(200),
              amount: money.optional(),
              // D236: the line used stock from a consumable of the same location.
              consumable_thing_id: idOrCode
                .optional()
                .describe(
                  'A consumable this line used from stock, such as the oil filter on the shelf. Its count goes down',
                ),
              consumed_quantity: stockQuantity
                .optional()
                .describe(
                  'How much it used, when not 1 (4.5 litres of oil). Needs consumable_thing_id',
                ),
            })
            .refine(
              (l) => l.consumed_quantity === undefined || l.consumable_thing_id !== undefined,
              {
                message: 'consumed_quantity needs consumable_thing_id',
                path: ['consumed_quantity'],
              },
            ),
        )
        .max(50)
        .optional(),
      completes: z.array(uuid).max(20).optional(),
      notes: z.string().trim().max(5000).optional().describe('What else to remember about it'),
    }),
    output: writeResult.extend({ service_id: uuid }),
  }),
  log_fuel: tool({
    name: 'log_fuel',
    title: 'Log fuel',
    description:
      'Record a fill-up: the amount, its unit, the cost, whether it was full, the odometer, the station, when, whether a fill before it was missed, and a note.',
    scope: 'write',
    module: 'fuel',
    since: 5,
    // #745, #746: the fill form's station, time, "I missed a fill-up before this one" and note,
    // with the route's limits (fuel/routes.ts Station and Note: trimmed, then 120 and 500).
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      amount: z.number().finite().positive(),
      unit: z.string().max(10),
      cost: money.optional(),
      full: z.boolean().optional(),
      reading: z.number().finite().nonnegative().optional(),
      vendor: z.string().trim().max(120).optional(),
      taken_at: isoDateTime.optional(),
      missed_before: z.boolean().optional(),
      note: z.string().trim().max(500).optional(),
    }),
    output: writeResult.extend({ fill_id: uuid }),
  }),

  // --- write, consumables --------------------------------------------------------------------
  adjust_stock: tool({
    name: 'adjust_stock',
    title: 'Adjust stock',
    description: 'Add to or take from a consumable’s stock (a positive or negative delta).',
    scope: 'write',
    module: 'consumables',
    since: 7,
    input: z.object({
      location_id: locationId,
      thing_id: idOrCode,
      delta: z
        .number()
        .int()
        .refine((n) => n !== 0, { message: 'not zero' }),
    }),
    output: writeResult.extend({ thing: thingRef, quantity: z.number() }),
  }),

  // --- Moving mode (1.x, D251), MCP only ---------------------------------------------------------
  list_moves: tool({
    name: 'list_moves',
    title: 'Moves',
    description:
      'Which moves are there? Lists them, open ones first, with how many boxes are packed, in transit and unpacked.',
    scope: 'read',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId,
      status: z.enum(MOVE_STATUSES).optional().describe('active (still open) or done'),
      cursor,
      limit,
    }),
    output: list(moveRef),
  }),
  get_move: tool({
    name: 'get_move',
    title: 'A move',
    description:
      'Where is each box of this move? Its boxes in number order with their state and room, and the numbers still missing (not unpacked).',
    scope: 'read',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({ location_id: locationId, move_id: moveId, cursor, limit }),
    output: z.object({
      move: moveRef,
      items: z.array(moveBox),
      missing: z.array(z.number().int()).describe('Numbers of the boxes not unpacked yet'),
    }),
  }),
  start_move: tool({
    name: 'start_move',
    title: 'Start a move',
    description:
      'Start a move: name it, and give the location the boxes go to when it is another one.',
    scope: 'write',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId.describe('The location being packed'),
      name: shortText(MAX_MOVE_NAME),
      to_location_id: uuid
        .optional()
        .describe('Where the boxes go; leave it out when they stay in this location'),
    }),
    output: writeResult.extend({ move: moveRef }),
  }),
  add_box: tool({
    name: 'add_box',
    title: 'Add a box',
    description:
      'Add the next numbered box to a move: a new box ("Box 4"), or a container that exists. Optionally the room it goes to.',
    scope: 'write',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId,
      move_id: moveId,
      container_id: idOrCode
        .optional()
        .describe('A container that exists, to number as a box; leave it out for a new box'),
      prefix: z
        .string()
        .trim()
        .min(1)
        .max(MAX_BOX_PREFIX)
        .optional()
        .describe('A new box’s word before its number, in the person’s language: "Box" unless set'),
      place_id: idOrCode
        .optional()
        .describe('Where a new box is being packed; the Unplaced area when left out'),
      destination_place_id: idOrCode
        .optional()
        .describe('The room it goes to, in the location the move goes to'),
    }),
    output: writeResult.extend({ box: moveBox }),
  }),
  pack_into_box: tool({
    name: 'pack_into_box',
    title: 'Pack',
    description:
      'Pack things into a box of a move: they move into it, as an ordinary move (each can be undone).',
    scope: 'write',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId,
      move_id: moveId,
      box_id: boxId,
      thing_ids: z.array(idOrCode).min(1).max(20),
    }),
    output: writeResult.extend({
      audit_event_ids: z.array(uuid),
      box: moveBox,
      things: z.array(thingRef),
    }),
  }),
  set_box_status: tool({
    name: 'set_box_status',
    title: 'Box status',
    description:
      'Mark a box packed or in transit, or choose the room it goes to. To unpack it, call unpack_box.',
    scope: 'write',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    idempotent: true,
    input: z
      .object({
        location_id: locationId,
        move_id: moveId,
        box_id: boxId,
        state: z.enum(['packed', 'in_transit']).optional(),
        destination_place_id: idOrCode
          .optional()
          .describe('The room it goes to, in the location the move goes to'),
      })
      .refine((b) => b.state !== undefined || b.destination_place_id !== undefined, {
        message: 'a state or a room',
        path: ['state'],
      }),
    output: writeResult.extend({ box: moveBox, changed: z.boolean() }),
  }),
  unpack_box: tool({
    name: 'unpack_box',
    title: 'Unpack',
    description:
      'Unpack a box into a room: the box and everything in it move there, and it is marked unpacked.',
    scope: 'write',
    module: 'moving',
    since: '1.x',
    doors: ['mcp'],
    input: z.object({
      location_id: locationId,
      move_id: moveId,
      box_id: boxId,
      place_id: idOrCode.optional().describe('The room; the one chosen for the box when left out'),
    }),
    output: writeResult.extend({ box: moveBox, changed: z.boolean() }),
  }),
});

export type ToolName = keyof typeof TOOL_DEFS;
export const TOOL_NAMES = Object.freeze(Object.keys(TOOL_DEFS) as ToolName[]);

export type ToolInput<N extends ToolName> = z.infer<(typeof TOOL_DEFS)[N]['input']>;
export type ToolOutput<N extends ToolName> = z.infer<(typeof TOOL_DEFS)[N]['output']>;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOL_DEFS, name);
}

/** Names no tool may carry (D58, D63, D124): nothing destructive, no secrets, files or SQL. */
export const FORBIDDEN_TOOL_NAME = /trash|delete|merge|transfer|reveal|upload|sql/;
