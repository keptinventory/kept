---
title: MCP server
description: The tools Kept exposes over MCP, how clients authenticate with tokens or OAuth, and how to add a tool.
---

Kept runs an [MCP](https://modelcontextprotocol.io/) server at `POST /mcp` on the same process as
the API. One tool set serves both MCP clients and Kept's own assistant: the contracts live in
`packages/mcp`, the handlers in `apps/server/src/tools/`. Code comments cite the decisions behind
it as D63, D124 and D180 ([decision labels](/maintainers/decisions/)).

## Where the code is

| Path | What it holds |
|---|---|
| `packages/mcp/src/tools.ts` | `TOOL_DEFS`: each tool's name, title, description, scope, module and zod input and output |
| `packages/mcp/src/output.ts` | The answer envelope and its size fit |
| `packages/mcp/src/vocabulary.ts` | The server instructions and the `kept://vocabulary` resource |
| `apps/server/src/mcp/routes.ts` | Mounts `POST /mcp`: Host and Origin checks, then the bearer token |
| `apps/server/src/mcp/server.ts` | Builds one `McpServer` per request with the tools the token may call |
| `apps/server/src/mcp/auth.ts` | Verifies a personal token or an OAuth access token |
| `apps/server/src/tools/registry.ts`, `tools/handlers/` | One handler per tool |
| `apps/server/src/oauth/` | The OAuth authorization server, consent and CIMD fetches |
| `apps/server/src/tokens/` | Personal tokens and the per-token rate limiter |

## The tools

Every tool takes an optional `location_id` (optional when the principal has one location) and
answers `{data, as_of, next_cursor?}` or `{error, hint}`. Ids are UUIDs or 6-character short IDs.
User-written strings in outputs sit under an `untrusted` key. Lists default to 20 items.

| Tool | Scope | Module |
|---|---|---|
| `capabilities` | read | core |
| `list_locations` | read | core |
| `search_things` | read | core |
| `where_is` | read | core |
| `get_thing` | read | core |
| `list_contents` | read | core |
| `thing_history` | read | core |
| `find_documents` | read | core |
| `upcoming` | read | schedules |
| `add_thing` | write | core |
| `draft_thing` | write | core (MCP only) |
| `update_thing` | write | core |
| `move_thing` | write | core |
| `mark_seen` | write | core |
| `change_lifecycle` | write | core (MCP only) |
| `create_place` | write | core |
| `update_place`, `turn_into_boxes` | write | core |
| `attach_link` | write | core |
| `log_reading` | write | core |
| `link_things`, `unlink_things` | write | core (MCP only) |
| `log_service` | write | core |
| `lend_thing`, `return_thing`, `borrow_thing` | write | lending |
| `complete_schedule`, `snooze_schedule` | write | schedules |
| `create_schedule`, `update_schedule` | write | schedules (MCP only) |
| `add_warranty`, `open_claim`, `update_claim` | write | warranties |
| `log_fuel` | write | fuel |
| `adjust_stock` | write | consumables |
| `list_tags` | read | core |
| `tag_things` | write | core |
| `list_place_templates` | read | core |
| `create_place_template`, `update_place_template` | write | core (MCP only) |
| `list_moves`, `get_move` | read | moving (MCP only) |
| `start_move`, `add_box`, `pack_into_box`, `set_box_status`, `unpack_box` | write | moving (MCP only) |

**A thing's fields.** `add_thing`'s items and `update_thing`'s `fields` share one field list
(`thingFields` in `tools.ts`): every field of `POST /things` (`CreateBody`) and
`PATCH /things/:id` (`UpdateFields`) in `apps/server/src/things/validate.ts`, plus a consumable's
minimum (its own route). `apps/server/src/tools/fields-parity.test.ts` fails when either body gains
a field the tools don't take; its exclusions (the client id, the per-item location, the template
shortcut) say why. The handlers write through `insertThing()` and `updateThing()`, so the money
gate, the type's custom-field validation and the audit are the routes' own. `update_thing`'s
`purchase` writes through the purchase service (`createPurchase()`, `updatePurchase()`), as the
thing page's purchase sheet does with the purchase routes (#348). `move_thing` takes
`update_thing`'s `rack_units` and `rack_at` (#547) and, after the move, sets them with
`updateThing()` in the same transaction, so a refused unit refuses the whole call; a taken unit's
hint names the gear there by id, never by name (D179), and `update_thing` says it the same way.
The answer lists the move's event and the position's in `audit_event_ids`, so one Undo (the
assistant's, or `POST /api/v1/audit/undo`) reverses both.

**Drafts (#501).** `draft_thing` takes `add_thing`'s items without `new_place`
(`draftThingItem`), so the parity test covers it too. Each item goes through `insertDraft()` in
`apps/server/src/inbox/drafts.ts`: `insertThing()` with `review_state` `draft` and a draft purchase,
audited `thing.capture` as the token and undoable like a capture, then an inbox item of kind
`draft` whose payload names the token (`source.tokenId`). The Inbox shows the token's name only to
a person, through `kept.token_actor_names()` as History does, and renders it, the purchase and the
notes as text. Accept and Discard are the Inbox's own (`accept()`, `discard()` in
`inbox/service.ts`); accepting also confirms the draft's purchase (`purchase.confirm`), which the
accept's Undo leaves confirmed. A draft makes no place, tag or person: an unknown tag, a
`belongs_to` name no person has, or a `new_place`, is left out and reported in `not_set`
(`itemFields()` with `draft: true`); `add_thing` still makes the tag and the person. A draft never sends `thing.created`;
accepting it sends `thing.updated`, as a capture's does. Until it is accepted, its expiry and its
"keep at least" stay off the agenda, Consumables, Home and the map, so it reminds no one
(migration 0194). A token holds at most 500 open drafts in a location; past that `draft_thing`
and the REST twin refuse until some are reviewed. The REST twin is
`POST /api/v1/inbox/drafts` (`POST /things`' body, a write token); reviewing stays with the app.

**A place's form.** `update_place` takes what the place page changes: its name, kind and icon
(Rename; `icon` is `lucide:<name>`, and `null` its kind's icon; the server checks how it is written,
not that the icon exists, and the app shows the kind's icon for one that doesn't), the place it is
inside (Move; `null` is the top of the location), its kind's fields, and `child_order` (Order of the places here), and `rack` (`units`, `numbering`, `width`, `mount`: the
rack page's Change rack, or Set up as a rack on a place with no layout, refused with
`rack.reason: 'gear_above'` while gear would end above the top); `move: 'up' | 'down'` is the up and
down arrows in its parent's Custom order, or, for a floor at the top of a location, in the location's
Order of the floors (any other place at the top is refused: that level is A to Z). It calls
`updatePlace()`, `reorderChild()` and `reorderFloors()` in `apps/server/src/places/service.ts`, so
the role check, If-Match (the assistant's card sends the place's version), the custom-field
validation and the audit are the route's own: `place.update` or `place.move`, undoable, and
`place.reorder` or `location.floor_order`, not (the opposite step is its undo). `turn` and `layout`
call `turnFurniture()` and `changeFurnitureLayout()` in `apps/server/src/templates/furniture.ts`,
the operations behind `POST /places/:id/turn` and `POST /places/:id/change-layout`; `layout`'s
counts become the route's row and column maps through `changeMap()` in
`packages/shared/src/compartments.ts`, and both are one undoable event (`place.turn`,
`place.change_layout`). `template` (a key, id or name, with `orientation`, `count` and `code_pattern` beside it, as `create_place` takes them; one kind of change per call) calls
`addCompartments()` in the same file, the operation behind `POST /places/:id/add-compartments`: the
template is found as `create_place` finds it, a place that can't take compartments (furniture, a
rack, a compartment, a floor, a place of the kind Room, the Unplaced area, a place still holding another furniture's
compartments) is a 409, and it is one undoable `place.add_compartments`. No tool puts anything in the Trash: only the app's route passes
`{ allowRemoval: true }`, and a token-scoped call never removes, flag or not. Without it a change
that would take compartments out is refused before anything is written, naming them, and the hints
use the tool's field names. `turn_into_boxes`
groups the places by their parent and calls `convertChildren()` for each, the operation behind
"Turn places into boxes": one undoable `place.convert_to_container` per box, undone together by
`POST /api/v1/audit/undo`. A place at the top of a location is refused (`top_level`): the app's
single conversion has no Undo.

**A schedule's sheet.** `create_schedule` and `update_schedule` (#620) take the fields of
`POST /schedules` and `PATCH /schedules/:id` (`CreateScheduleBody`, `UpdateScheduleBody` in
`apps/server/src/schedules/routes.ts`; `fields-parity.test.ts` checks both): a thing or a place,
the name, `kind` (`task`, or `count` for a place's planned count), `every_months`, `every_units`
on a `meter_id` (the thing's only meter when left out), `due_on` for a one-off, `lead_days`,
`lead_units`, `anchor_on`, `anchor_value` and, on an edit, `active`. They call
`createSchedule()` and `updateSchedule()` in `apps/server/src/schedules/service.ts`, so the role
(`schedules-claims.manage`), the Schedules module (and Counts for a count), the rule's checks and
the audit are the routes' own: `schedule.create` and `schedule.update`, both undoable for 7 days
(the create's undo removes the schedule while no later event, completion or count touched it).
Nothing deletes a schedule, except the undo of an add, made by whoever made it while nothing
has touched it since (a connection undoes only its own); `active: false` turns one off. The two routes are open to a write
token too, with If-Match on the list's `rowVersion`.

**What was set can be read back.** `get_thing` gives every field `add_thing` and `update_thing`
take (#897). A barcode, a colour, a brand, a model or a serial number nobody gave is `null`; the
rarer ones (`belongs_to`, `manual_url`, `expires_on`, `expiry_lead_days`, `keep_at_least`,
`acquired_from`, `provenance_notes`) are there only once set, and `keep_at_least` only where
**Things you run out of** is on. `fields-parity.test.ts` in `apps/server` fails when a new field
can be set but not read.

**A thing's links.** `link_things` (#631) takes `POST /things/:id/links`' body (`LinkBody`:
`to_thing_id`, `kind`) and calls `addLink()`; `unlink_things` takes a link's id, or the two things
and the kind, and calls `removeLink()` (`apps/server/src/things/service.ts`). So `things.edit`,
both things live and in one location, the unique link and the audit are the routes' own:
`thing.link` and `thing.unlink`, both undoable for 7 days (`things/undo.ts`: a link's undo
removes it while nothing touched it since; an unlink's undo puts it back with its id while both
things are live there and the same link wasn't made again). Removing a link changes neither
thing, so it is not a delete in D58's sense. A link's undo is refused when its row links other
things now (`kept.merge_things()` re-points a merged thing's links in place). `get_thing` lists a
thing's links with their ids, the first 20, and `links_total` when it has more.
Paperless links are not among them: adding one asks Paperless through the location's
connection, which is the app's to use (D248). Both routes are open to a write token too.

**No tool trashes, deletes, merges, transfers ownership, reveals a secret, uploads a file or runs
SQL** (D58, D63, D124). `packages/mcp/src/tools.test.ts` walks the names and fails on one that
does. `change_lifecycle` changes a thing's lifecycle (any of the ways a thing ends, or back in
use) through `setLifecycle()` in `apps/server/src/things/service.ts`, the operation behind
`POST /things/:id/lifecycle`: the thing keeps its record and history, stays out of the Trash, and
the `thing.lifecycle` event is undoable for 7 days. Like the route, a call replaces the ended
details: one left out is cleared. An ended price follows the money gate. The route itself is open
to a write token too. A tool that needs a file, such as a receipt, returns a short link from
`attach_link` that opens the capture sheet in the web app.

A tool is offered only in locations where its module is on and, for a write tool, where the
principal may write. `capabilities` lists what each location allows. Roles are checked on every
call, never cached in a token (D180).

A tool's `doors` say who is offered it: MCP and the in-app assistant, unless it names fewer. The
Moving mode tools (D251), `change_lifecycle`, `draft_thing`, the furniture template writes, the
thing link tools and the schedule writes are MCP's only;
`runTool()` answers `tool_unavailable` at the other door.
The furniture template tools (#432) call `templates/place-templates.ts`, the Settings form's own
functions: owners and admins of every location a template is shared with, account-level
`template.create` / `template.update`, undoable in Kept for 7 days (a connection never undoes an
account change, D180). `create_place_template` with `from` copies a template, its picture too
where the caller may use it; no tool uploads the picture, the answer's `attach_link` opens the
template's form. `create_place` resolves a template name to one of the account's templates and
refuses a name two share, listing their ids. A template's `layout` may be a rack (#484:
`{kind: 'rack', units, width, numbering, mount}`, no compartment fields, refused with them), and
`from` copies a rack template, built in or the account's; furniture made from one is that rack.
The moving tools call `moving/service.ts`, the routes' own functions: packing is the ordinary move
into the box's container, and a box's state change and an unpack are undoable for 7 days, as in
the web.

## Transport

Streamable HTTP, **stateless** (D63), with `@modelcontextprotocol/server`. `mcp/server.ts` calls
`createMcpHandler` with a factory that builds a fresh `McpServer` for each HTTP request and
registers only the tools that token may call. `GET /mcp` and `DELETE /mcp` answer 405. The route
is mounted by hand on Fastify, so the security headers, the request log and `x-request-id` still
apply.

Before the handler: the `Host` must be the public URL's host (or a former one), and the `Origin`
must be absent or Kept's own. Both refusals are 403. Each answer carries the envelope once, as
text, with no `structuredContent`, so a reply isn't sent twice.

## Authentication

The bearer token is the only credential: `/mcp` takes no session cookie and needs no CSRF token.
A failure is 401 with `WWW-Authenticate: Bearer`.

**Personal tokens** start `kpt_` and are made in Settings → Connections (`POST /api/v1/tokens`).
Each has a scope, `read` or `write`, and a list of locations. A token never goes above its
creator's role: a viewer's token only reads. The same token works on the [REST API](/api/).

**OAuth** is on only when the public URL is HTTPS (D125); `http` is allowed on a loopback host for
development. Kept is the authorization server, through Better Auth's `jwt()`, `mcp()` and `cimd()`
plugins (`apps/server/src/oauth/plugin.ts`):

- clients identify with a **Client ID Metadata Document** (CIMD): their `client_id` is a URL Kept
  fetches through its SSRF guard. Dynamic Client Registration is off;
- authorization code with PKCE, and a consent screen where the person picks the scope
  (`kept:read`, `kept:write`) and the locations;
- access tokens are JWTs for `<public URL>/mcp`, an hour long. The grant row holds the scope and
  locations and is read on every call, so revoking it in Connections works at once;
- a connector stays signed in until it's revoked: Kept adds `offline_access` so the client gets a
  refresh token, good for 30 days and renewed each time it's used, so a connector idle for 30 days
  signs in again. Revoking the app in Connections ends it, and so does whatever signs out the
  person's other devices (password, second factor, passkeys, outside sign-ins, email change,
  **Sign out of all other devices**, signing out everywhere, disabling the account); the connector
  then signs in again. Signing out one chosen device and asking to delete the account leave it
  signed in. Details on [Authentication](/developers/auth/);
- discovery documents are served at `/.well-known/oauth-authorization-server` and
  `/.well-known/oauth-protected-resource` (and `/.well-known/oauth-protected-resource/mcp`).

The flow was proved with the official MCP client against a local fixture. Connecting hosted clients
(claude.ai, ChatGPT) needs a public HTTPS URL and is still a pending check by the maintainer.

**Limits and audit.** One per-token limiter counts both API requests and MCP tool calls (reads
120 a minute, writes 30 a minute; `tokens/rate.ts`). Every write a tool makes is audited as the
token.

**Answer size.** A tool's answer stays under 8 KB of JSON. A list is shortened (with
`next_cursor`), then the largest fields go, each listed in `trimmed`; ids, short IDs, names and a
write's undo ids (`audit_event_ids`, `undo_until`) are never removed. A write has already saved
when it answers, so its answer is never an error: if even that won't fit, it is cut to its ids and
undo ids, with `trimmed: ["*"]`. A client must not retry a write because of `trimmed`.

## Connecting a client

When you create a token, the response includes ready-made client settings: the endpoint and the
bearer header, nothing client-specific.

```json
{
  "url": "https://kept.example.org/mcp",
  "headers": { "Authorization": "Bearer kpt_…" }
}
```

Put those two values wherever your MCP client takes a remote server's URL and headers. The token
is shown once.

## Adding a tool

1. **The contract.** Add an entry to `TOOL_DEFS` in `packages/mcp/src/tools.ts` with `tool({…})`:
   a snake_case `name`, a `title`, a `description` written as the question it answers (English;
   the model reads it, the UI never shows it), `scope`, `module` (`null` for the core), `since`,
   and zod `input` and `output`. User-written strings in the output go under `untrusted`.
2. **The handler.** Write it in `apps/server/src/tools/handlers/` as a `Handler<'your_tool'>` with
   the `action` it needs (a role permission from `packages/shared`), `subjectLocation`, and `run`,
   which calls the same service function the REST route calls. Register it in `HANDLERS` in
   `apps/server/src/tools/registry.ts`. A contract without a handler is never offered.
3. **Tests.** `packages/mcp/src/tools.test.ts` pins the table of names, scopes and modules, so
   update it. Add handler tests beside the others (`apps/server/src/tools/tools.test.ts`) and an
   end-to-end call in `apps/server/src/mcp/mcp.test.ts` if the tool needs one.
4. **The assistant** gets the tool too. If it is a write tool, it shows as a proposal card there,
   which the web draws from the arguments (`apps/web/src/assistant/confirm-rows.ts`).

## Webhooks

Location webhooks are built (`apps/server/src/webhooks/`). Owners and admins manage them on a
location (`/api/v1/locations/:id/webhooks`); tokens can't. Events are `WEBHOOK_EVENTS`:
`thing.created`, `thing.updated`, `thing.moved`, `thing.trashed`, `thing.restored`,
`thing.lifecycle_changed`, `reading.logged`, `reminder.due`.

**Payloads never carry values**: only ids, the event, the time, the actor and the names of the
changed fields. A receiver fetches the entity with its own token. Each POST is signed:
`Kept-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`. A failed delivery is
retried 10 times over about 24 hours, then marked `gave_up` and the hook marked failing. A hook
is disabled when its creator loses the role (D180).
