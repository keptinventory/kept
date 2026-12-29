// Which routes a personal token may call (D63, D71, D180). The token's own
// column of the route catalogue: a route is **closed to tokens unless it is listed here**, as
// `'read'` (any token) or `'write'` (a read+write token only). Kept in one table, not on each
// route's options, so the whole surface a leaked token reaches is reviewable in one place, and
// the test (tokens/access.test.ts) checks every entry against the app's real routes and the
// "never" list below.
//
// The first wave: things, places, search, history, meters and readings, labels (read),
// files' metadata (read), and undo of the token's own changes. Writes are the everyday ones a
// Shortcut or a script makes (add, edit, move, mark seen, a lifecycle, a place, a reading);
// nothing that trashes, merges, converts, empties, reveals or claims is open to a token (D58,
// D124: the same line the MCP tools hold). A token reads only its own locations whatever the
// route says: RLS intersects them on every call (0070).

export type TokenAccess = 'none' | 'read' | 'write';

/** `METHOD url` → the access it grants. `url` is the route's pattern, as Fastify registers it. */
export const TOKEN_ROUTES: Readonly<Record<string, Exclude<TokenAccess, 'none'>>> = Object.freeze({
  // Locations: which ones the token reaches (its own, intersected).
  'GET /api/v1/locations': 'read',
  'GET /api/v1/locations/:id': 'read',
  // Things.
  'GET /api/v1/things': 'read',
  'GET /api/v1/things/:id': 'read',
  'GET /api/v1/things/:id/history': 'read',
  'GET /api/v1/things/:id/attachments': 'read',
  'GET /api/v1/things/:id/codes': 'read',
  'POST /api/v1/things': 'write',
  'PATCH /api/v1/things/:id': 'write',
  'POST /api/v1/things/:id/seen': 'write',
  // 1.x: a thing's lifecycle (sold, given away, lost, archived, back in use). Not a trash: the
  // thing and its history stay, it is undoable for 7 days like any lifecycle change, and the MCP
  // tool change_lifecycle makes the same change. The money gate still applies to an ended price.
  'POST /api/v1/things/:id/lifecycle': 'write',
  'POST /api/v1/things/move': 'write',
  'POST /api/v1/things/move/preview': 'write',
  // 1.x (D250): the spreadsheet's wide rows and its "Save N changes", the same edits as PATCH a
  // row at a time; its bulk trash stays the app's, like every trash.
  'GET /api/v1/things/sheet': 'read',
  'POST /api/v1/things/bulk-edit': 'write',
  // Tags added to or taken off many things at once: the same edit as PATCH's tagIds.
  'POST /api/v1/things/tags': 'write',
  // Places.
  'GET /api/v1/locations/:locationId/places': 'read',
  'GET /api/v1/places/:id': 'read',
  'GET /api/v1/places/:id/contents': 'read',
  'GET /api/v1/places/:id/history': 'read',
  'GET /api/v1/places/:id/attachments': 'read',
  'GET /api/v1/places/:id/codes': 'read',
  'POST /api/v1/locations/:locationId/places': 'write',
  'PATCH /api/v1/places/:id': 'write',
  // 1.x (#631): a thing's links to other things (accessory, spare part, consumable, bundled,
  // replaces, related), the thing page's Links and the REST twins of the MCP tools `link_things`
  // and `unlink_things`: the app's checks, each audited and undoable for 7 days. Removing a link
  // leaves both things as they are. Paperless links stay the app's (D248, the never list).
  'POST /api/v1/things/:id/links': 'write',
  'DELETE /api/v1/thing-links/:linkId': 'write',
  // 1.x (#501): a thing as a draft that waits in the Inbox for a person, POST /things' body and the
  // REST twin of the MCP tool `draft_thing`. Reviewing the Inbox (accept, discard) stays the app's.
  'POST /api/v1/inbox/drafts': 'write',
  // Brands (2026-10-07, the maintainer's call): a script adding things can name their make. List,
  // read and create only; editing, deleting and merging stay with the app.
  'GET /api/v1/accounts/:accountId/brands': 'read',
  'GET /api/v1/brands/:id': 'read',
  'POST /api/v1/accounts/:accountId/brands': 'write',
  'POST /api/v1/locations/:id/brands': 'write',
  // Vendors and tags, the same way: a script adding things can name the shop and the tags it
  // gives them. List, read and create only (a member may, as inline in the app); editing, deleting
  // and merging stay with the app.
  'GET /api/v1/accounts/:accountId/vendors': 'read',
  'GET /api/v1/vendors/:id': 'read',
  'POST /api/v1/accounts/:accountId/vendors': 'write',
  'GET /api/v1/accounts/:accountId/tags': 'read',
  'GET /api/v1/tags/:id': 'read',
  'POST /api/v1/accounts/:accountId/tags': 'write',
  // Warranties: a thing's list (lifetime and ended ones too, which the agenda leaves out) and
  // adding one, as the MCP tool `add_warranty` already does. A document comes back as metadata,
  // never a signed link, as on the attachments routes. Editing, deleting, the defaults and claims
  // stay with the app.
  'GET /api/v1/things/:id/warranties': 'read',
  'POST /api/v1/things/:id/warranties': 'write',
  // Search, codes and the activity feed.
  'GET /api/v1/search': 'read',
  'GET /api/v1/codes/:code': 'read',
  'GET /api/v1/activity': 'read',
  // Meters and readings (the odometer Shortcut, D63).
  'GET /api/v1/meters/:id/readings': 'read',
  'GET /api/v1/meters/:id/series': 'read',
  'POST /api/v1/meters/:id/readings': 'write',
  'PATCH /api/v1/readings/:id': 'write',
  // Labels (read).
  'GET /api/v1/labels/summary': 'read',
  'GET /api/v1/labels/batches': 'read',
  'GET /api/v1/labels/batches/:id': 'read',
  // Files' metadata (read): never the bytes or a signed URL.
  'GET /api/v1/locations/:id/attachments': 'read',
  // 1.x (D244; D59): what Home Assistant and dashboard widgets read and do. Home's counts per
  // location, the vehicles list (each one's latest reading and next service), the agenda (the
  // dated items a calendar shows) and the schedules list (a schedule's rowVersion, for If-Match),
  // and marking a schedule done: the REST twins of the MCP tools `upcoming` and
  // `complete_schedule`, which a personal token already reaches over /mcp.
  'GET /api/v1/summary': 'read',
  'GET /api/v1/vehicles': 'read',
  'GET /api/v1/agenda': 'read',
  'GET /api/v1/schedules': 'read',
  'POST /api/v1/schedules/:id/complete': 'write',
  // 1.x (#620): adding and changing a schedule, the schedule sheet's routes and the REST twins of
  // the MCP tools `create_schedule` and `update_schedule`: the form's checks, If-Match on the
  // list's rowVersion, each change audited and undoable for 7 days. Nothing deletes one with a
  // token (`active: false` turns it off); snooze, skip and delete stay with the app.
  'POST /api/v1/schedules': 'write',
  'PATCH /api/v1/schedules/:id': 'write',
  // 1.x (D248): a thing's or place's Paperless-ngx links, as Kept cached them (titles, kinds,
  // dates). Never the connection, a search, a thumbnail or a document: those go through the
  // location's Paperless token, which is the app's to use.
  'GET /api/v1/paperless-links': 'read',
  // 1.14.13 (kept#624): printing a label to the location's webhook, as a script or a shortcut may
  // (the same label a person prints from a thing's page). Its setup, its status and its test send
  // stay the app's (NEVER_FOR_TOKENS below).
  'POST /api/v1/locations/:id/label-webhook/print': 'write',
  // Undo: a token undoes only its own changes (audit/undo.ts).
  'POST /api/v1/audit/:eventId/undo': 'write',
  'POST /api/v1/audit/undo': 'write',
});

/**
 * Never open to a token, whatever the table says (D63, D71, D180; plan ground rules): sign-in,
 * the person's own settings and profile, tokens and OAuth grants, the assistant, AI keys and
 * providers, secret values, exports, admin, setup, invites, members, webhooks and share links.
 * The test fails if an entry above matches one.
 */
export const NEVER_FOR_TOKENS: readonly RegExp[] = [
  /^\/api\/v1\/auth(\/|$)/,
  /^\/api\/v1\/me(\/|$)/,
  /^\/api\/v1\/tokens(\/|$)/,
  /^\/api\/v1\/connections(\/|$)/,
  /^\/api\/v1\/oauth(\/|$)/,
  /^\/api\/v1\/assistant(\/|$)/,
  /^\/api\/v1\/ai(\/|$)/,
  /\/secrets(\/|$)/,
  /\/exports?(\/|$)/,
  /^\/api\/v1\/admin(\/|$)/,
  /^\/api\/v1\/setup(\/|$)/,
  /\/invites(\/|$)/,
  /\/members(\/|$)/,
  /\/managed-accounts(\/|$)/,
  /\/webhooks(\/|$)/,
  // 1.5 (D233): share links are made and revoked in the app only.
  /\/share-links(\/|$)/,
  // 1.x (D248): a location's Paperless-ngx connection, its search and its thumbnails.
  /\/paperless(\/|$)/,
  // 1.14.13 (kept#624): a location's label webhook: its address and secret, its status and its test
  // send. Not `…/label-webhook/print`, which a write token may call.
  /\/label-webhook(\/(test|status))?$/,
  // #376: linking the Kept integration from the Home Assistant app is a person's decision.
  /^\/api\/v1\/home-assistant(\/|$)/,
  /^\/mcp(\/|$)/,
];

/** The access a token has to a route (`HEAD` as its `GET`). */
export function tokenAccessOf(method: string, url: string): TokenAccess {
  const m = method === 'HEAD' ? 'GET' : method;
  if (NEVER_FOR_TOKENS.some((re) => re.test(url))) return 'none';
  return TOKEN_ROUTES[`${m} ${url}`] ?? 'none';
}
