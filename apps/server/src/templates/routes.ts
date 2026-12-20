import { z } from 'zod';
import type { KeptApp } from '../http/app.js';
import { requireIfMatch } from '../http/conventions.js';
import type { InventoryDeps } from '../http/routes.js';
import { scopedRead, scopedWrite } from '../http/write.js';
import { PlaceViewSchema, placeView } from '../places/view.js';
import { writeCtx } from '../registries/routes.js';
import {
  AddCompartmentsBody,
  addCompartments,
  ChangeLayoutBody,
  changeFurnitureLayout,
  MergeCompartmentsBody,
  mergeFurnitureCompartments,
  SplitCompartmentBody,
  splitFurnitureCompartment,
  TurnBody,
  turnFurniture,
} from './furniture.js';
import {
  AccountPlaceTemplateSchema,
  CompartmentSchema,
  CreatePlaceTemplateBody,
  createFromTemplate,
  createPlaceTemplate,
  deletePlaceTemplate,
  FromTemplateBody,
  listAccount as listAccountPlaceTemplates,
  listUsable as listUsablePlaceTemplates,
  PlaceTemplateSchema,
  registerPlaceTemplateUndo,
  UpdatePlaceTemplateBody,
  updatePlaceTemplate,
} from './place-templates.js';
import {
  AccountTemplateSchema,
  CreateTemplateBody,
  createTemplate,
  deleteTemplate,
  listAccount,
  listUsable,
  SaveAsTemplateBody,
  saveAsTemplate,
  TemplateSchema,
  UpdateTemplateBody,
  updateTemplate,
} from './service.js';

// Templates and quick add (D76, D177). Shapes: apps/web/src/api/capture/types.ts
// "templates and quick add"; the rules are in service.ts. Quick add itself is `templateId`
// on POST /api/v1/things (things/routes.ts) and on a capture (capture/service.ts).
//
// GET    /api/v1/templates?locationId                  → {items: Template[]} (members and above)
// GET    /api/v1/accounts/:accountId/templates         → {items: AccountTemplate[]} (the ones the
//                                                        caller can change)
// POST   /api/v1/accounts/:accountId/templates         → 201 AccountTemplate
// PATCH  /api/v1/templates/:id (If-Match)              → AccountTemplate
// DELETE /api/v1/templates/:id                         → 204
// POST   /api/v1/things/:id/save-as-template           → 201 AccountTemplate
//
// Place templates (#238, place-templates.ts; web contract apps/web/src/api/inventory/types.ts
// "place templates"), under the same rules. #432: a template's body also takes `productUrl`,
// `outerSize` and `pictureFileId` (a photo uploaded to one of its locations; null removes it);
// its create and update are undoable by the account's owners and admins:
// GET    /api/v1/place-templates?locationId            → {items: PlaceTemplate[]}
// GET    /api/v1/accounts/:accountId/place-templates   → {items: AccountPlaceTemplate[]}
// POST   /api/v1/accounts/:accountId/place-templates   → 201 AccountPlaceTemplate
// PATCH  /api/v1/place-templates/:id (If-Match)        → AccountPlaceTemplate
// DELETE /api/v1/place-templates/:id                   → 204
// POST   /api/v1/locations/:locationId/places/from-template
//        {template: {builtin} | {id}, name, parentId?, orientation?, count?, compartmentName?,
//         code?, codePattern?} → 201 {place: PlaceView, compartments: [{id, name, n, row, col,
//         code}]}; X-Kept-Audit-Event names its one undoable `place.create`.
//
// Furniture's compartments (#238, 1.14.4; furniture.ts), each → {place: PlaceView} (the
// furniture, its `furniture` view after the change) and one undoable event:
// POST   /api/v1/places/:id/turn {direction: 'right' | 'left', renumber}     → `place.turn`
// POST   /api/v1/places/:id/merge-compartments {compartmentIds}             → `place.merge_compartments`
// POST   /api/v1/places/:id/split-compartment {compartmentId}               → `place.split`
// POST   /api/v1/places/:id/change-layout {from: {columns, rows}, kind, rows, cols, renumber,
//        compartmentName?, compartmentKind?, contentsTo?}                    → `place.change_layout`
//        (#436: each row and column after is the one it was, or null for a new one)
// POST   /api/v1/places/:id/add-compartments {template, orientation?, count?, compartmentName?,
//        codePattern?}                                                      → `place.add_compartments`
//        (#436: a plain place becomes furniture; 409 when it can't take compartments)

const Id = z.object({ id: z.uuid() });
const AccountParams = z.object({ accountId: z.uuid() });
const UsableQuery = z.object({ locationId: z.uuid() });
const LocationParams = z.object({ locationId: z.uuid() });

export async function templateRoutes(app: KeptApp, deps: InventoryDeps): Promise<void> {
  const { pools } = deps;
  registerPlaceTemplateUndo();

  app.get(
    '/api/v1/templates',
    {
      schema: {
        querystring: UsableQuery,
        response: { 200: z.object({ items: z.array(TemplateSchema) }) },
      },
    },
    (req) =>
      scopedRead(pools, req, async (_tx, client) => ({
        items: await listUsable(client, req.query.locationId.toLowerCase()),
      })),
  );

  app.get(
    '/api/v1/accounts/:accountId/templates',
    {
      schema: {
        params: AccountParams,
        response: { 200: z.object({ items: z.array(AccountTemplateSchema) }) },
      },
    },
    (req) =>
      scopedRead(pools, req, async (_tx, client) => ({
        items: await listAccount(client, req.params.accountId.toLowerCase()),
      })),
  );

  app.post(
    '/api/v1/accounts/:accountId/templates',
    {
      schema: {
        params: AccountParams,
        body: CreateTemplateBody,
        response: { 201: AccountTemplateSchema },
      },
    },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => ({
        status: 201,
        body: await createTemplate(
          writeCtx(deps, req, tx, client, scope),
          req.params.accountId.toLowerCase(),
          req.body,
        ),
      })),
  );

  app.patch(
    '/api/v1/templates/:id',
    { schema: { params: Id, body: UpdateTemplateBody, response: { 200: AccountTemplateSchema } } },
    (req, reply) => {
      const expected = requireIfMatch(req);
      return scopedWrite(pools, req, reply, async (tx, client, scope) => ({
        status: 200,
        body: await updateTemplate(
          writeCtx(deps, req, tx, client, scope),
          req.params.id.toLowerCase(),
          expected,
          req.body,
        ),
      }));
    },
  );

  app.delete('/api/v1/templates/:id', { schema: { params: Id } }, (req, reply) =>
    scopedWrite(pools, req, reply, async (tx, client, scope) => {
      await deleteTemplate(writeCtx(deps, req, tx, client, scope), req.params.id.toLowerCase());
      return { status: 204, body: undefined };
    }),
  );

  app.post(
    '/api/v1/things/:id/save-as-template',
    {
      schema: { params: Id, body: SaveAsTemplateBody, response: { 201: AccountTemplateSchema } },
    },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => ({
        status: 201,
        body: await saveAsTemplate(
          writeCtx(deps, req, tx, client, scope),
          req.params.id.toLowerCase(),
          req.body,
        ),
      })),
  );

  app.get(
    '/api/v1/place-templates',
    {
      schema: {
        querystring: UsableQuery,
        response: { 200: z.object({ items: z.array(PlaceTemplateSchema) }) },
      },
    },
    (req) =>
      scopedRead(pools, req, async (_tx, client) => ({
        items: await listUsablePlaceTemplates(
          client,
          deps.files,
          req.query.locationId.toLowerCase(),
        ),
      })),
  );

  app.get(
    '/api/v1/accounts/:accountId/place-templates',
    {
      schema: {
        params: AccountParams,
        response: { 200: z.object({ items: z.array(AccountPlaceTemplateSchema) }) },
      },
    },
    (req) =>
      scopedRead(pools, req, async (_tx, client) => ({
        items: await listAccountPlaceTemplates(
          client,
          deps.files,
          req.params.accountId.toLowerCase(),
        ),
      })),
  );

  app.post(
    '/api/v1/accounts/:accountId/place-templates',
    {
      schema: {
        params: AccountParams,
        body: CreatePlaceTemplateBody,
        response: { 201: AccountPlaceTemplateSchema },
      },
    },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => ({
        status: 201,
        body: await createPlaceTemplate(
          writeCtx(deps, req, tx, client, scope),
          deps.files,
          req.params.accountId.toLowerCase(),
          req.body,
        ),
      })),
  );

  app.patch(
    '/api/v1/place-templates/:id',
    {
      schema: {
        params: Id,
        body: UpdatePlaceTemplateBody,
        response: { 200: AccountPlaceTemplateSchema },
      },
    },
    (req, reply) => {
      const expected = requireIfMatch(req);
      return scopedWrite(pools, req, reply, async (tx, client, scope) => ({
        status: 200,
        body: await updatePlaceTemplate(
          writeCtx(deps, req, tx, client, scope),
          deps.files,
          req.params.id.toLowerCase(),
          expected,
          req.body,
        ),
      }));
    },
  );

  app.delete('/api/v1/place-templates/:id', { schema: { params: Id } }, (req, reply) =>
    scopedWrite(pools, req, reply, async (tx, client, scope) => {
      await deletePlaceTemplate(
        writeCtx(deps, req, tx, client, scope),
        req.params.id.toLowerCase(),
      );
      return { status: 204, body: undefined };
    }),
  );

  app.post(
    '/api/v1/locations/:locationId/places/from-template',
    {
      schema: {
        params: LocationParams,
        body: FromTemplateBody,
        response: {
          201: z.object({ place: PlaceViewSchema, compartments: z.array(CompartmentSchema) }),
        },
      },
    },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const made = await createFromTemplate(c, req.params.locationId.toLowerCase(), req.body);
        return {
          status: 201,
          body: {
            place: await placeView(tx, client, scope, deps.files, made.place),
            compartments: made.compartments,
          },
        };
      }),
  );

  const Furnished = z.object({ place: PlaceViewSchema });

  app.post(
    '/api/v1/places/:id/turn',
    { schema: { params: Id, body: TurnBody, response: { 200: Furnished } } },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const place = await turnFurniture(c, req.params.id.toLowerCase(), req.body);
        return {
          status: 200,
          body: { place: await placeView(tx, client, scope, deps.files, place) },
        };
      }),
  );

  app.post(
    '/api/v1/places/:id/merge-compartments',
    { schema: { params: Id, body: MergeCompartmentsBody, response: { 200: Furnished } } },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const place = await mergeFurnitureCompartments(c, req.params.id.toLowerCase(), req.body);
        return {
          status: 200,
          body: { place: await placeView(tx, client, scope, deps.files, place) },
        };
      }),
  );

  app.post(
    '/api/v1/places/:id/split-compartment',
    { schema: { params: Id, body: SplitCompartmentBody, response: { 200: Furnished } } },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const place = await splitFurnitureCompartment(c, req.params.id.toLowerCase(), req.body);
        return {
          status: 200,
          body: { place: await placeView(tx, client, scope, deps.files, place) },
        };
      }),
  );

  app.post(
    '/api/v1/places/:id/change-layout',
    { schema: { params: Id, body: ChangeLayoutBody, response: { 200: Furnished } } },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const place = await changeFurnitureLayout(c, req.params.id.toLowerCase(), req.body, {
          allowRemoval: true,
        });
        return {
          status: 200,
          body: { place: await placeView(tx, client, scope, deps.files, place) },
        };
      }),
  );

  app.post(
    '/api/v1/places/:id/add-compartments',
    { schema: { params: Id, body: AddCompartmentsBody, response: { 200: Furnished } } },
    (req, reply) =>
      scopedWrite(pools, req, reply, async (tx, client, scope) => {
        const c = { tx, client, scope, jobs: deps.jobs, requestId: req.id };
        const place = await addCompartments(c, req.params.id.toLowerCase(), req.body);
        return {
          status: 200,
          body: { place: await placeView(tx, client, scope, deps.files, place) },
        };
      }),
  );
}
