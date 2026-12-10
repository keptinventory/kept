import type pg from 'pg';
import { z } from 'zod';
import { ownCodesOf } from '../codes/service.js';
import { notFound } from '../http/errors.js';
import { shownCodeSql } from '../labels/printed-sql.js';
import { labelUrl } from '../labels/service.js';
import { isContainerSql, pathSql } from '../search/query.js';
import { type ThingTag, tagsSql } from '../things/tag-sql.js';
import { pathOf, placePath, type RowLike, thingPath, typeNameOf } from '../tools/output.js';
import { typeKeySql } from '../types/graph.js';

// The data a label webhook receives (kept#624, the shape approved in kept#421): one JSON object
// per label. Everything here is chosen from an allowlist of columns: a thing's notes, its prices
// and its receipts are never read, so no later change to a view can leak them through this file.

export type LabelTarget = { kind: 'thing' | 'place'; id: string };

/** The object has no short code yet: its label can't be printed (the route answers 409). */
export class LabelCodePendingError extends Error {
  constructor() {
    super('The label has no short code yet.');
    this.name = 'LabelCodePendingError';
  }
}

/** The public URL without a trailing slash, the one way every URL here is built on it. */
const baseOf = (publicUrl: string) => publicUrl.replace(/\/+$/, '');

const Location = z.strictObject({ id: z.string(), name: z.string() });

const Envelope = {
  event: z.literal('label.print'),
  id: z.string(),
  short_code: z.string(),
  label_url: z.string(),
  url: z.string(),
  own_codes: z.array(z.string()),
  name: z.string(),
  path: z.array(z.string()),
  location: Location,
  copies: z.number().int(),
  params: z.record(z.string(), z.string()),
  sent_at: z.string(),
  /** True only on the sample "Test webhook" sends; a real label always says false. */
  test: z.boolean(),
};

const ThingDetails = z.strictObject({
  type: z.string().nullable(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  serial: z.string().nullable(),
  lifecycle: z.string(),
  condition: z.string().nullable(),
  container: z.boolean(),
  tags: z.array(z.string()),
  purchase: z.strictObject({ purchased_on: z.string().nullable() }).nullable(),
});

export const LabelPayloadSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...Envelope,
    kind: z.literal('thing'),
    quantity: z.number(),
    details: ThingDetails,
  }),
  z.strictObject({
    ...Envelope,
    kind: z.literal('container'),
    quantity: z.number(),
    details: ThingDetails.extend({ contents: z.number().int() }),
  }),
  z.strictObject({
    ...Envelope,
    kind: z.literal('place'),
    details: z.strictObject({
      place_kind: z.string(),
      children: z.number().int(),
      things: z.number().int(),
    }),
  }),
]);
export type LabelPayload = z.infer<typeof LabelPayloadSchema>;

type Args = {
  target: LabelTarget;
  copies: number;
  publicUrl: string;
  params: Record<string, string>;
  now: Date;
};

type ThingRecord = {
  id: string;
  location_id: string;
  location_name: string;
  name: string | null;
  quantity: string;
  lifecycle: string;
  condition: string | null;
  model: string | null;
  serial: string | null;
  brand_name: string | null;
  type_name: string | null;
  type_builtin_key: string | null;
  path: RowLike['path'];
  short_code: string | null;
  is_container: boolean;
  tags: ThingTag[];
  contents: number;
  purchased_on: string | null;
  has_purchase: boolean;
};

type PlaceRecord = {
  id: string;
  location_id: string;
  location_name: string;
  name: string;
  kind_key: string;
  path: RowLike['path'];
  short_code: string | null;
  children: number;
  things: number;
};

/**
 * The payload of one label, read as the caller (RLS decides what exists): a thing the caller
 * can't see, one in the trash, or one of another location is `404`, like everywhere else.
 */
export async function labelPayload(client: pg.ClientBase, args: Args): Promise<LabelPayload> {
  return args.target.kind === 'place' ? placePayload(client, args) : thingPayload(client, args);
}

const envelopeOf = async (
  client: pg.ClientBase,
  args: Args,
  r: {
    id: string;
    location_id: string;
    location_name: string;
    name: string | null;
    short_code: string | null;
    path: RowLike['path'];
  },
  own: 'thing' | 'place',
  urlPath: string,
) => {
  if (r.short_code === null) throw new LabelCodePendingError();
  return {
    event: 'label.print' as const,
    id: r.id,
    short_code: r.short_code,
    label_url: labelUrl(args.publicUrl, r.short_code),
    url: `${baseOf(args.publicUrl)}${urlPath}`,
    own_codes: await ownCodesOf(client, { kind: own, id: r.id }),
    name: r.name ?? '',
    path: pathOf(r.location_name, r.path),
    location: { id: r.location_id, name: r.location_name },
    copies: args.copies,
    params: { ...args.params },
    sent_at: args.now.toISOString(),
    test: false,
  };
};

async function thingPayload(client: pg.ClientBase, args: Args): Promise<LabelPayload> {
  const { rows } = await client.query<ThingRecord>(
    `SELECT t.id, t.location_id, l.name AS location_name, t.name, t.quantity::text AS quantity,
            t.lifecycle, t.condition, t.model, t.serial, b.name AS brand_name,
            ty.name AS type_name, ${typeKeySql('ty')} AS type_builtin_key,
            ${pathSql('t.place_id', 't.container_id')} AS path,
            ${shownCodeSql('thing_id', 't.id')} AS short_code,
            ${isContainerSql('t.id', 't.type_id')} AS is_container,
            ${tagsSql('t.id')} AS tags,
            (SELECT count(*)::int FROM public.things c
              WHERE c.container_id = t.id AND c.deleted_at IS NULL) AS contents,
            p.purchased_on::text AS purchased_on, p.visible_purchase AS has_purchase
       FROM public.things t
       JOIN public.locations l ON l.id = t.location_id
       LEFT JOIN public.types ty ON ty.id = t.type_id
       LEFT JOIN public.brands b ON b.id = t.brand_id
       LEFT JOIN LATERAL (SELECT q.purchased_on, q.visible_purchase
                            FROM kept.thing_purchase(t.id) q LIMIT 1) p ON true
      WHERE t.id = $1 AND t.deleted_at IS NULL`,
    [args.target.id],
  );
  const r = rows[0];
  if (!r) throw notFound();
  const env = await envelopeOf(
    client,
    args,
    r,
    'thing',
    thingPath({
      id: r.id,
      short_code: r.short_code,
    }),
  );
  const details = {
    type: typeNameOf(
      r.type_name === null && r.type_builtin_key === null
        ? null
        : { name: r.type_name, builtinKey: r.type_builtin_key },
    ),
    brand: r.brand_name,
    model: r.model,
    serial: r.serial,
    lifecycle: r.lifecycle,
    condition: r.condition,
    container: r.is_container,
    tags: r.tags.map((g) => g.name),
    purchase: r.has_purchase ? { purchased_on: r.purchased_on } : null,
  };
  const quantity = Number(r.quantity);
  return r.is_container
    ? { ...env, kind: 'container', quantity, details: { ...details, contents: r.contents } }
    : { ...env, kind: 'thing', quantity, details };
}

async function placePayload(client: pg.ClientBase, args: Args): Promise<LabelPayload> {
  const { rows } = await client.query<PlaceRecord>(
    `SELECT pl.id, pl.location_id, l.name AS location_name, pl.name, pl.kind_key,
            ${pathSql('pl.parent_id', 'NULL::uuid')} AS path,
            ${shownCodeSql('place_id', 'pl.id')} AS short_code,
            (SELECT count(*)::int FROM public.places c
              WHERE c.parent_id = pl.id AND c.deleted_at IS NULL) AS children,
            (SELECT count(*)::int FROM public.things t
              WHERE t.place_id = pl.id AND t.deleted_at IS NULL) AS things
       FROM public.places pl
       JOIN public.locations l ON l.id = pl.location_id
      WHERE pl.id = $1 AND pl.deleted_at IS NULL AND NOT pl.is_unplaced`,
    [args.target.id],
  );
  const r = rows[0];
  if (!r) throw notFound();
  const env = await envelopeOf(
    client,
    args,
    r,
    'place',
    placePath({
      id: r.id,
      short_code: r.short_code,
    }),
  );
  return {
    ...env,
    kind: 'place',
    details: { place_kind: r.kind_key, children: r.children, things: r.things },
  };
}

/**
 * An invented label of each kind's shape, for "Test webhook": same keys as a real payload, values
 * that belong to nobody.
 */
export function labelPayloadSample(
  publicUrl: string,
  params: Record<string, string>,
): LabelPayload {
  const base = baseOf(publicUrl);
  return {
    event: 'label.print',
    kind: 'thing',
    id: '0190f3a2-5b7c-7d10-9e21-3c4d5e6f7a8b',
    short_code: 'K7D2QX',
    label_url: labelUrl(base, 'K7D2QX'),
    url: `${base}/t/K7D2QX`,
    own_codes: ['G-03'],
    name: 'Cordless drill',
    path: ['Home', 'Garage', 'Shelf 2'],
    location: { id: '0190f3a2-0000-7000-8000-000000000001', name: 'Home' },
    quantity: 1,
    copies: 1,
    details: {
      type: 'Power tool',
      brand: 'ExampleBrand',
      model: 'X200',
      serial: 'SN-0000-EXAMPLE',
      lifecycle: 'in_use',
      condition: 'good',
      container: false,
      tags: ['tools'],
      purchase: { purchased_on: '2026-01-15' },
    },
    params: { ...params },
    sent_at: '2026-11-26T12:00:00.000Z', // as a real one: toISOString, with milliseconds
    test: true,
  };
}
