import { addThingItem, TOOL_DEFS } from '@kept/mcp';
import { describe, expect, it } from 'vitest';
import { ReturnBody } from '../lending/routes.js';
import { UpdatePlaceBody } from '../places/service.js';
import { CreateScheduleBody, UpdateScheduleBody } from '../schedules/routes.js';
import { CreateBody, LifecycleBody, LinkBody, UpdateFields } from '../things/validate.js';

// Every field a person can set on a thing in the app (the create sheet and the edit form send
// POST /things' CreateBody and PATCH /things/:id's UpdateFields) can be set by add_thing and
// update_thing too, for the assistant and MCP alike. A new field on either body fails this test
// until the tools take it, or the exclusions below say why they don't.

/** The tool field each body field is set through. */
const AS_TOOL: Record<string, string> = {
  name: 'name',
  quantity: 'quantity',
  placeId: 'place_id',
  containerId: 'place_id',
  typeId: 'type',
  brandId: 'brand',
  model: 'model',
  serial: 'serial',
  barcode: 'barcode',
  colour: 'colour',
  condition: 'condition',
  notes: 'notes',
  aliases: 'aliases',
  tagIds: 'tags',
  belongsToPersonId: 'belongs_to',
  manualUrl: 'manual_url',
  expiresOn: 'expires_on',
  expiryLeadDays: 'expiry_lead_days',
  acquiredFrom: 'acquired_from',
  provenanceNotes: 'provenance_notes',
  custom: 'custom',
  purchase: 'purchase',
  // #373: gear in a rack.
  rackUnits: 'rack_units',
  rackAt: 'rack_at',
  // #484: its real size: `size` its outside, `inside` the tool's second field.
  size: 'size',
};

/** Body fields no tool sets, and why. */
const NOT_A_TOOL_FIELD: Record<string, string> = {
  // The client-chosen id of an offline create; a tool's create picks its own.
  id: 'client id',
  // A tool names the location once, at the top (`location_id`), not per item.
  locationId: 'location_id at the top',
  // Quick add from a template is a shortcut of the create sheet: the template's fields are
  // fields the tool takes one by one.
  templateId: 'template shortcut',
};

const keysOf = (shape: object) => Object.keys(shape);
const addKeys = keysOf(addThingItem.shape);
const updateKeys = keysOf(TOOL_DEFS.update_thing.input.shape.fields.shape);

describe('add_thing and update_thing take every field the app’s forms set', () => {
  it.each(keysOf(CreateBody.shape))('create: %s', (key) => {
    if (key in NOT_A_TOOL_FIELD) return;
    expect(AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(addKeys).toContain(AS_TOOL[key]);
  });

  it.each(keysOf(UpdateFields.shape))('edit: %s', (key) => {
    expect(AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(updateKeys).toContain(AS_TOOL[key]);
  });

  it('a consumable’s minimum (its own route) is a tool field on both', () => {
    expect(addKeys).toContain('keep_at_least');
    expect(updateKeys).toContain('keep_at_least');
  });
});

// #313: the same for a place. PATCH /places/:id's UpdatePlaceBody is what the place page sends
// (Rename: name and kind; Move: the parent; its fields; Order of the places here).
const PLACE_AS_TOOL: Record<string, string> = {
  name: 'name',
  kindKey: 'kind',
  parentId: 'parent_id',
  childOrder: 'child_order',
  custom: 'custom',
};

// #484: a place's size is `inside` (and furniture's `outside`, the tool's second field).
PLACE_AS_TOOL.size = 'inside';
// #484: a rack set up or changed after it was made.
PLACE_AS_TOOL.rack = 'rack';

const PLACE_NOT_A_TOOL_FIELD: Record<string, string> = {
  // No form in the app sets a place's icon: its kind gives it one.
  icon: 'no form sets it',
  // Move up / Move down set the position (POST …/reorder): update_place's `move`.
  sort: 'update_place.move',
};

describe('update_place takes every field the app’s place page sets', () => {
  const placeKeys = keysOf(TOOL_DEFS.update_place.input.shape.fields.unwrap().shape);

  it.each(keysOf(UpdatePlaceBody.shape))('place: %s', (key) => {
    if (key in PLACE_NOT_A_TOOL_FIELD) return;
    expect(PLACE_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(placeKeys).toContain(PLACE_AS_TOOL[key]);
  });

  it('a step up or down is its own input', () => {
    expect(keysOf(TOOL_DEFS.update_place.input.shape)).toContain('move');
  });
});

// #374, #215: returning a loan. POST /loans/:id/return's body is what the return dialog sends.
const RETURN_AS_TOOL: Record<string, string> = {
  quantityBack: 'quantity',
  conditionIn: 'condition',
  notes: 'note',
  damaged: 'damaged',
  takenBackBy: 'taken_back_by',
};

const RETURN_NOT_A_TOOL_FIELD: Record<string, string> = {
  // A tool records a return as it is told, now.
  returnedAt: 'returned now',
  // A tool puts it back where it was; somewhere else is a move_thing afterwards.
  to: 'back where it was',
  // A part merges back into the row it came from, the dialog's default.
  mergeBack: 'the default',
  // Damaged sets the thing's condition (the dialog's default); a condition alone is the loan's.
  updateCondition: 'follows damaged',
};

// A thing's lifecycle. POST /things/:id/lifecycle's body is what the Change lifecycle sheet and
// Archive send.
const LIFECYCLE_AS_TOOL: Record<string, string> = {
  lifecycle: 'lifecycle',
  endedOn: 'ended_on',
  endedTo: 'ended_to',
  endedNotes: 'ended_notes',
  endedPrice: 'ended_price',
  endedCurrency: 'ended_price',
};

describe('change_lifecycle takes every field the Change lifecycle sheet sets', () => {
  const lifecycleKeys = keysOf(TOOL_DEFS.change_lifecycle.input.shape);
  it.each(keysOf(LifecycleBody.shape))('lifecycle: %s', (key) => {
    expect(LIFECYCLE_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(lifecycleKeys).toContain(LIFECYCLE_AS_TOOL[key]);
  });
});

describe('return_thing takes every field the return dialog sets', () => {
  const returnKeys = keysOf(TOOL_DEFS.return_thing.input.shape);
  it.each(keysOf(ReturnBody.shape))('return: %s', (key) => {
    if (key in RETURN_NOT_A_TOOL_FIELD) return;
    expect(RETURN_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(returnKeys).toContain(RETURN_AS_TOOL[key]);
  });
});

// #631: a link between two things. POST /things/:id/links' body is what the thing page's Links
// send; the thing itself is the tool's `thing_id`.
const LINK_AS_TOOL: Record<string, string> = { toThingId: 'to_thing_id', kind: 'kind' };

describe('link_things takes every field the thing page’s Links set', () => {
  const linkKeys = keysOf(TOOL_DEFS.link_things.input.shape);
  it.each(keysOf(LinkBody.shape))('link: %s', (key) => {
    expect(LINK_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(linkKeys).toContain(LINK_AS_TOOL[key]);
  });
});

// #620: a schedule. POST /schedules' and PATCH /schedules/:id's bodies are what the schedule
// sheet sends (Add schedule, Edit).
const SCHEDULE_AS_TOOL: Record<string, string> = {
  subject: 'thing_id',
  kind: 'kind',
  name: 'name',
  everyMonths: 'every_months',
  everyUnits: 'every_units',
  meterId: 'meter_id',
  dueOn: 'due_on',
  leadDays: 'lead_days',
  leadUnits: 'lead_units',
  anchorOn: 'anchor_on',
  anchorValue: 'anchor_value',
  active: 'active',
};

const SCHEDULE_NOT_A_TOOL_FIELD: Record<string, string> = {
  // The client-chosen id of an offline create; a tool's create picks its own.
  id: 'client id',
};

describe('create_schedule and update_schedule take every field the schedule sheet sets', () => {
  const createKeys = keysOf(TOOL_DEFS.create_schedule.input.shape);
  const updateKeys = keysOf(TOOL_DEFS.update_schedule.input.shape.fields.shape);

  it.each(keysOf(CreateScheduleBody.shape))('create: %s', (key) => {
    if (key in SCHEDULE_NOT_A_TOOL_FIELD) return;
    expect(SCHEDULE_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(createKeys).toContain(SCHEDULE_AS_TOOL[key]);
  });

  it('create: the subject is a thing or a place', () => {
    expect(createKeys).toEqual(expect.arrayContaining(['thing_id', 'place_id']));
  });

  it.each(keysOf(UpdateScheduleBody.shape))('edit: %s', (key) => {
    expect(SCHEDULE_AS_TOOL[key], `${key} has no tool field`).toBeDefined();
    expect(updateKeys).toContain(SCHEDULE_AS_TOOL[key]);
  });
});
