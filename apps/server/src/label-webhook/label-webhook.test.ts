import { randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb, withSuperuser } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { type Receiver, startReceiver } from '../../test/receiver.js';
import { createLocation, createThing, type Loc, ok, own, place } from '../../test/things.js';
import { limiterKey } from '../auth/sign-in-limiter.js';
import type { Keyring, MasterKey } from '../crypto/envelope.js';
import { fixedSecretKeys } from '../crypto/keyring.js';
import { createLogger } from '../http/logger.js';
import type { Resolve } from '../net/ssrf.js';
import { postWebhook, verifyWebhook } from '../notify/webhook.js';
import { sealLabelWebhookConfig } from './config.js';
import { openLabelWebhook } from './connection.js';
import { LabelPayloadSchema, labelPayloadSample } from './payload.js';
import { sendLabel } from './send.js';

// A location's label webhook through the front door (kept#624): the configuration (admins only,
// never a token), the status a member's print dialog reads, the test send and the print itself,
// against a receiver on 127.0.0.1 (test/receiver.ts) whose raw headers and body are what the
// tests read. The secret's whole trail is checked: never answered, audited, logged or put in an
// error.

const SECRET = 'whsec_label_SECRET_0123456789';
const PARAMS = { printer: 'ql-820nwb', media: '62mm' };
const TIMEOUT_MS = 1500;

let db: TestDb;
let t: TestApp;
let rx: Receiver;
let other: Receiver;
const master: MasterKey = { key: randomBytes(32), keyVersion: 1 };
const keyring = new Map([[1, master.key]]) as Keyring;
const logLines: string[] = [];
let ivy: Person; // owns Home
let bruce: Person; // admin of Home
let louis: Person; // member of Home
let talia: Person; // viewer of Home
let otto: Person; // owns Otto Home, nothing in Home
let home: Loc;
let second: Loc; // ivy owns it too
let ottoHome: Loc;
let drill: string;
let secondThing: string;
let ottoThing: string;
let since = new Date();

/** A name the tests may hold back mid-lookup, to open the window between a save's first read and
 * its write (the lookup is the one step the caller's own host controls the length of). */
const dns = {
  held: null as { host: string; gate: Promise<void>; entered: () => void } | null,
};
const publicAddress = [{ address: '93.184.216.34', family: 4 }];
const resolveHost: Resolve = (host, cb) => {
  const held = dns.held;
  if (held && held.host === host) {
    held.entered();
    void held.gate.then(() => cb(null, publicAddress));
  } else cb(null, publicAddress);
};

const hookUrl = () => `${rx.url}/hook`;
const base = (over: Record<string, unknown> = {}) => ({
  url: hookUrl(),
  headerName: 'X-Api-Key',
  secret: SECRET,
  params: PARAMS,
  ...over,
});

const labelWebhook = (as: Person, loc: Loc = home) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook`, { as });
const put = (as: Person, body: Record<string, unknown> = base(), loc: Loc = home) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook`, { as, method: 'PUT', body });
const remove = (as: Person, loc: Loc = home) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook`, { as, method: 'DELETE' });
const status = (as: Person, loc: Loc = home) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook/status`, { as });
const testSend = (as: Person, loc: Loc = home) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook/test`, { as, method: 'POST', body: {} });
const printLabel = (
  as: Person,
  target: { kind: string; id: string },
  extra: Record<string, unknown> = {},
  loc: Loc = home,
) =>
  call(t, `/api/v1/locations/${loc.id}/label-webhook/print`, {
    as,
    method: 'POST',
    body: { target, ...extra },
  });
const printDrill = (as: Person = ivy, extra: Record<string, unknown> = {}) =>
  printLabel(as, { kind: 'thing', id: drill }, extra);

const auditOf = (locationId: string = home.id) =>
  own<{ action: string; diff: unknown; entity_type: string; actor_type: string }>(
    db,
    `SELECT action, diff, entity_type, actor_type FROM public.audit_events
      WHERE location_id = $1 AND action LIKE 'label\\_webhook.%' AND at >= $2 ORDER BY at, id`,
    [locationId, since],
  );

describe('a save that overlaps another (the target-bound secret)', () => {
  const keys = fixedSecretKeys({ current: master, keyring });
  const sealedNow = () => openLabelWebhook(db.pools.system, () => keys, home.id);

  it('a_put_held_in_its_dns_lookup_cannot_carry_the_owners_new_secret_to_the_old_address', async () => {
    // The state an admin has set up: address X, no secret.
    await setPrivate(false);
    const X = 'https://x.hooks.test/hook';
    const Y = 'https://y.hooks.test/hook';
    ok(await put(ivy, { url: X, headerName: 'X-Hook-Key' }));

    // The admin saves X again, without a secret; his lookup of X hangs until released.
    let release!: () => void;
    let entered!: () => void;
    const inLookup = new Promise<void>((r) => (entered = r));
    dns.held = { host: 'x.hooks.test', gate: new Promise<void>((r) => (release = r)), entered };
    try {
      const admin = put(bruce, { url: X, headerName: 'X-Hook-Key' });
      await inLookup; // he has read the saved state (X, no secret) and is waiting on DNS

      // The owner moves the webhook to Y with a secret of theirs, and is done.
      ok(await put(ivy, { url: Y, headerName: 'X-Hook-Key', secret: SECRET }));

      release();
      const res = await admin;

      // Whatever the admin's save did: the secret must not sit on X.
      const sealed = await sealedNow();
      expect(sealed).not.toBeNull();
      if (sealed?.url === X) expect(sealed.config.secret).toBeNull();
      // And it is refused rather than silently continued: the owner's save stands.
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'conflict' });
      expect(sealed?.url).toBe(Y);
      expect(sealed?.config.secret).toBe(SECRET);
      expect(res.body).not.toContain(SECRET);
    } finally {
      dns.held = null;
    }
  });
});

/** The first request the receiver got, parsed. */
const first = (r: Receiver = rx) => {
  const got = r.received[0];
  if (!got) throw new Error('the receiver got nothing');
  return { ...got, text: got.body.toString('utf8'), json: JSON.parse(got.body.toString('utf8')) };
};

/** A receiver that answers one status with one body (test/receiver.ts has a fixed text). */
async function bodyServer(status: number, text: string) {
  const server = http.createServer((_req, res) => {
    res.writeHead(status, { 'content-type': 'text/plain' }).end(text);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

const setPrivate = (on: boolean) =>
  own(
    db,
    `INSERT INTO public.instance_settings (key, value) VALUES ('ssrf_allow_private', $1)
     ON CONFLICT (key) DO UPDATE SET value = $1`,
    [String(on)],
  );

const tokenOf = async (as: Person, scope: 'read' | 'write') => {
  const made = ok(
    await call(t, '/api/v1/tokens', {
      as,
      body: { name: `Script ${scope}`, scope, locationIds: [home.id] },
    }),
    201,
  ) as unknown as { secret: string };
  return (url: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown) =>
    call(t, url, {
      method,
      ...(body !== undefined ? { body } : {}),
      headers: { authorization: `Bearer ${made.secret}` },
    });
};

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  rx = await startReceiver({ tls: false });
  other = await startReceiver({ tls: false });
  t = await peopleApp(db, {
    publicUrl: 'https://kept.example',
    secretKeys: fixedSecretKeys({ current: master, keyring }),
    labelWebhookTimeoutMs: TIMEOUT_MS,
    labelWebhookResolve: resolveHost,
    logger: createLogger(
      { KEPT_LOG_LEVEL: 'debug', KEPT_LOG_FORMAT: 'json' },
      { write: (line: string) => void logLines.push(line) },
    ),
  });
  ivy = await person(t, db, 'ivy');
  bruce = await person(t, db, 'bruce');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  otto = await person(t, db, 'otto');
  home = await createLocation(t, db, ivy, 'complete', 'Home');
  second = await createLocation(t, db, ivy, 'complete', 'Second');
  ottoHome = await createLocation(t, db, otto, 'complete', 'Otto Home');
  await join(db, home.id, bruce.userId, 'admin');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
  // The receivers are on 127.0.0.1: the admin's switch for private addresses, as on a LAN.
  await setPrivate(true);
  drill = (await createThing(t, ivy, home, { name: 'Cordless drill' })).id;
  secondThing = (await createThing(t, ivy, second, { name: 'Second thing' })).id;
  ottoThing = (await createThing(t, otto, ottoHome, { name: 'Otto thing' })).id;
});

beforeEach(async () => {
  since = new Date();
  logLines.length = 0;
  for (const r of [rx, other]) {
    r.received.length = 0;
    r.reply(201);
    r.hang(false);
  }
  await setPrivate(true);
  await own(db, 'DELETE FROM public.label_webhooks');
  await own(db, `DELETE FROM public.location_modules WHERE module = 'labels'`);
  await db.pools.auth.query('DELETE FROM auth.sign_in_failures WHERE key = ANY ($1)', [
    [
      ...[ivy, bruce, louis, talia, otto].map((p) => limiterKey('label-webhook-test', p.userId)),
      ...[home, second, ottoHome].map((l) => limiterKey('label-webhook-print', l.id)),
    ],
  ]);
});

afterAll(async () => {
  await t.app.close();
  await rx.close();
  await other.close();
});

describe('the configuration', () => {
  it('put_with_only_url_is_valid', async () => {
    const saved = ok(await put(ivy, { url: hookUrl() }));
    expect(saved.webhook).toMatchObject({
      url: hookUrl(),
      headerName: null,
      params: {},
      hasSecret: false,
    });
    ok(await printDrill());
    const got = first();
    expect(got.headers['x-api-key']).toBeUndefined();
    expect(got.headers['kept-signature']).toBeUndefined();
  });

  it('get_hides_secret', async () => {
    const saved = await put(ivy);
    expect(saved.body).not.toContain(SECRET);
    const read = await labelWebhook(ivy);
    expect(read.body).not.toContain(SECRET);
    expect(read.json()).toEqual({
      webhook: {
        url: hookUrl(),
        headerName: 'X-Api-Key',
        params: PARAMS,
        hasSecret: true,
        updatedAt: expect.any(String),
      },
    });
    expect((await labelWebhook(ivy, second)).json()).toEqual({ webhook: null });
  });

  it('put_without_secret_keeps_old', async () => {
    ok(await put(ivy));
    const { secret: _omitted, ...withoutSecret } = base({ params: { printer: 'other' } });
    const saved = ok(await put(bruce, withoutSecret));
    expect(saved.webhook).toMatchObject({ hasSecret: true, params: { printer: 'other' } });
    ok(await printDrill());
    expect(first().headers['x-api-key']).toBe(SECRET);
  });

  it('put_empty_secret_field_with_unchanged_target_keeps_old', async () => {
    ok(await put(ivy));
    expect(ok(await put(ivy, base({ secret: '' }))).webhook).toMatchObject({ hasSecret: true });
  });

  it('put_null_secret_clears', async () => {
    ok(await put(ivy));
    // The header name stays, and with no secret a header with nothing in it is never sent.
    expect(ok(await put(ivy, base({ secret: null }))).webhook).toMatchObject({
      headerName: 'X-Api-Key',
      hasSecret: false,
    });
    ok(await printDrill());
    const got = first();
    expect(got.headers['x-api-key']).toBeUndefined();
    expect(got.headers['kept-signature']).toBeUndefined();
  });

  it('put_with_a_changed_url_and_no_secret_drops_the_old_secret', async () => {
    ok(await put(ivy));
    const saved = ok(await put(ivy, { url: `${rx.url}/elsewhere`, headerName: 'X-Api-Key' }));
    expect(saved.webhook).toMatchObject({ hasSecret: false });
    expect((await labelWebhook(ivy)).json()).toMatchObject({ webhook: { hasSecret: false } });
    ok(await printDrill());
    const got = first();
    expect(got.url).toBe('/elsewhere');
    expect(got.headers['x-api-key']).toBeUndefined();
    expect(got.headers['kept-signature']).toBeUndefined();
    expect(got.text).not.toContain(SECRET);
    const audit = (await auditOf()).filter((a) => a.action === 'label_webhook.update');
    expect(audit.at(-1)?.diff).toMatchObject({ secret_changed: { changed: true } });
  });

  it('put_with_a_changed_header_name_and_no_secret_drops_the_old_secret', async () => {
    ok(await put(ivy));
    ok(await put(ivy, { url: hookUrl(), headerName: 'X-Other-Key' }));
    ok(await printDrill());
    const got = first();
    expect(got.headers['x-other-key']).toBeUndefined();
    expect(got.headers['x-api-key']).toBeUndefined();
    expect(got.headers['kept-signature']).toBeUndefined();
  });

  it('put_with_a_changed_url_and_a_new_secret_sends_the_new_one', async () => {
    ok(await put(ivy));
    const NEW = 'whsec_label_NEW_9876543210';
    ok(await put(ivy, base({ url: `${rx.url}/elsewhere`, secret: NEW })));
    ok(await printDrill());
    const got = first();
    expect(got.headers['x-api-key']).toBe(NEW);
    expect(verifyWebhook(NEW, String(got.headers['kept-signature']), got.text)).toBe(true);
  });

  it('put_saves_the_normalised_url_in_column_and_seal_so_a_print_follows', async () => {
    // Upper-case scheme and a space: the saved form differs from what was typed.
    const typed = `${rx.url.replace('http', 'HTTP')}/a b`;
    const saved = ok(await put(ivy, base({ url: typed })));
    expect(saved.webhook).toMatchObject({ url: `${rx.url}/a%20b` });
    ok(await printDrill());
    expect(first().url).toBe('/a%20b');
  });

  it('put_rejects_private_url_without_opt_in', async () => {
    await setPrivate(false);
    const res = await put(ivy);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'private_address' });
    expect(await own(db, 'SELECT 1 FROM public.label_webhooks')).toHaveLength(0);
  });

  it('put_rejects_bad_input', async () => {
    for (const body of [
      base({ headerName: 'Kept-Signature' }),
      base({ headerName: 'bad header' }),
      base({ secret: ' leading space' }),
      base({ secret: 'trailing space ' }),
      base({ secret: 'Bearer abc\r\nX-Evil: 1' }),
      base({ url: 'ftp://example.com/x' }),
      base({ url: 'http://example.com/x#frag' }),
      base({ params: { 'bad key': 'x' } }),
      { ...base(), extra: 1 },
    ]) {
      expect((await put(ivy, body)).statusCode, JSON.stringify(body)).toBe(400);
    }
  });

  it('member_cannot_configure', async () => {
    ok(await put(ivy));
    for (const as of [louis, talia]) {
      expect((await put(as)).statusCode).toBe(403);
      expect((await labelWebhook(as)).statusCode).toBe(403);
      expect((await remove(as)).statusCode).toBe(403);
      expect((await testSend(as)).statusCode).toBe(403);
    }
    expect((await put(otto)).statusCode).toBe(404);
  });

  it('put_on_a_server_without_secret_keys_is_403_for_a_member_and_503_for_an_admin', async () => {
    // The rights come first: a member learns nothing about the server's setup.
    const bare = await peopleApp(db, { publicUrl: 'https://kept.example' });
    try {
      const url = `/api/v1/locations/${home.id}/label-webhook`;
      expect((await call(bare, url, { as: louis, method: 'PUT', body: base() })).statusCode).toBe(
        403,
      );
      expect((await call(bare, url, { as: ivy, method: 'PUT', body: base() })).statusCode).toBe(
        503,
      );
    } finally {
      await bare.app.close();
    }
  });

  it('delete_removes_row', async () => {
    ok(await put(ivy));
    expect((await remove(bruce)).statusCode).toBe(204);
    expect(await own(db, 'SELECT 1 FROM public.label_webhooks')).toHaveLength(0);
    expect((await labelWebhook(ivy)).json()).toEqual({ webhook: null });
    expect((await printDrill()).statusCode).toBe(404);
    expect((await remove(ivy)).statusCode).toBe(404);
  });
});

describe('what a member may learn', () => {
  it('status_for_member_is_configured_only', async () => {
    expect(ok(await status(louis))).toEqual({ configured: false });
    ok(await put(ivy));
    const res = await status(louis);
    expect(res.json()).toEqual({ configured: true });
    for (const leaked of [hookUrl(), '127.0.0.1', 'X-Api-Key', 'ql-820nwb', SECRET]) {
      expect(res.body).not.toContain(leaked);
    }
    // Viewers have no labels.use.
    expect((await status(talia)).statusCode).toBe(403);
  });

  it('status_false_for_foreign_location', async () => {
    ok(await put(ivy));
    // Not a member of Home: the module gate answers 404 before the door could say anything.
    const res = await status(otto);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('"configured":true');
  });
});

describe('who may call it with a token', () => {
  it('token_cannot_read_or_write_config', async () => {
    ok(await put(ivy));
    const bearer = await tokenOf(ivy, 'write');
    const url = `/api/v1/locations/${home.id}/label-webhook`;
    for (const [method, path, body] of [
      ['GET', url, undefined],
      ['PUT', url, base()],
      ['DELETE', url, undefined],
      ['GET', `${url}/status`, undefined],
      ['POST', `${url}/test`, {}],
    ] as const) {
      const res = await bearer(path, method, body);
      expect(res.statusCode, `${method} ${path}`).toBe(403);
      // The table's own answer (tokens/verify.ts), not a later layer's.
      expect(res.json().hint, `${method} ${path}`).toContain('not open to tokens');
    }
    expect(rx.received).toHaveLength(0);
  });

  it('token_with_write_scope_can_print', async () => {
    ok(await put(ivy));
    const bearer = await tokenOf(louis, 'write');
    const res = await bearer(`/api/v1/locations/${home.id}/label-webhook/print`, 'POST', {
      target: { kind: 'thing', id: drill },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(rx.received).toHaveLength(1);
    expect((await auditOf()).at(-1)).toMatchObject({
      action: 'label_webhook.print',
      actor_type: 'token',
    });
  });

  it('read_only_token_cannot_print', async () => {
    ok(await put(ivy));
    const bearer = await tokenOf(louis, 'read');
    const res = await bearer(`/api/v1/locations/${home.id}/label-webhook/print`, 'POST', {
      target: { kind: 'thing', id: drill },
    });
    expect(res.statusCode).toBe(403);
    expect(rx.received).toHaveLength(0);
  });

  it('a_write_token_limited_to_one_location_cannot_print_in_another_where_its_user_is_admin', async () => {
    // ivy owns both locations and has a webhook in the second one; the token is limited to home.
    ok(await put(ivy, base(), second));
    ok(await put(ivy));
    const bearer = await tokenOf(ivy, 'write');
    const res = await bearer(`/api/v1/locations/${second.id}/label-webhook/print`, 'POST', {
      target: { kind: 'thing', id: secondThing },
    });
    expect(res.statusCode, res.body).toBe(404);
    expect(res.json().code).toBe('not_found');
    expect(rx.received).toHaveLength(0);
    // The same token does print where it is allowed, so the refusal is the scope, not the token.
    const ok2 = await bearer(`/api/v1/locations/${home.id}/label-webhook/print`, 'POST', {
      target: { kind: 'thing', id: drill },
    });
    expect(ok2.statusCode, ok2.body).toBe(200);
    expect(rx.received).toHaveLength(1);
  });
});

describe('what is sent, and how it is authenticated', () => {
  it('secret_and_header_sends_header_and_signature', async () => {
    ok(await put(ivy));
    ok(await printDrill());
    const got = first();
    expect(got.headers['x-api-key']).toBe(SECRET);
    expect(verifyWebhook(SECRET, String(got.headers['kept-signature']), got.text)).toBe(true);
    expect(got.headers['kept-event']).toBe('label.print');
  });

  it('secret_without_header_name_sends_signature_only', async () => {
    ok(await put(ivy, base({ headerName: null })));
    ok(await printDrill());
    const got = first();
    expect(verifyWebhook(SECRET, String(got.headers['kept-signature']), got.text)).toBe(true);
    expect(JSON.stringify(got.headers)).not.toContain(SECRET);
  });

  it('header_name_without_secret_sends_nothing_extra', async () => {
    ok(await put(ivy, base({ secret: null })));
    ok(await printDrill());
    const got = first();
    expect(Object.keys(got.headers)).not.toContain('x-api-key');
    expect(got.headers['kept-signature']).toBeUndefined();
  });

  it('neither_sends_unsigned_unauthenticated', async () => {
    ok(await put(ivy, { url: hookUrl() }));
    ok(await printDrill());
    const got = first();
    expect(got.headers['kept-signature']).toBeUndefined();
    expect(got.headers.authorization).toBeUndefined();
    expect(got.headers['x-api-key']).toBeUndefined();
  });

  it('authorization_header_works_when_chosen', async () => {
    ok(await put(ivy, base({ headerName: 'Authorization', secret: 'tok_abc123' })));
    ok(await printDrill());
    expect(first().headers.authorization).toBe('tok_abc123');
  });

  it('a_bearer_secret_with_an_inner_space_is_sent_as_is_and_signs_the_whole_value', async () => {
    ok(await put(ivy, base({ headerName: 'Authorization', secret: 'Bearer abc123' })));
    ok(await printDrill());
    const got = first();
    expect(got.headers.authorization).toBe('Bearer abc123');
    expect(verifyWebhook('Bearer abc123', String(got.headers['kept-signature']), got.text)).toBe(
      true,
    );
  });

  it('extra_header_cannot_override_standard_headers', async () => {
    const res = await postWebhook(
      { url: hookUrl(), secret: '' },
      { id: 'evt_1', event: 'label.print' },
      {
        allowPrivate: true,
        unsigned: true,
        headers: {
          'kept-event': 'x',
          'Kept-Delivery': 'y',
          'Content-Type': 'text/plain',
          'User-Agent': 'z',
          'kept-signature': 'forged',
          'Kept-Test': 'true',
          'x-ok': 'kept',
        },
      },
    );
    expect(res).toMatchObject({ ok: true });
    const got = first();
    expect(got.headers['kept-event']).toBe('label.print');
    expect(got.headers['kept-delivery']).toBe('evt_1');
    expect(got.headers['content-type']).toBe('application/json');
    expect(got.headers['user-agent']).toBe('Kept-Webhook/1');
    expect(got.headers['kept-signature']).toBeUndefined();
    expect(got.headers['kept-test']).toBeUndefined(); // only the `test` option sets it
    expect(got.headers['x-ok']).toBe('kept');
  });

  it('postWebhook_signs_unless_told_unsigned', async () => {
    // The option decides, not the secret: a non-empty secret with `unsigned` sends no signature,
    // and the same call without it (every other caller) is signed.
    const envelope = { id: 'evt_2', event: 'label.print' };
    await postWebhook({ url: hookUrl(), secret: SECRET }, envelope, {
      allowPrivate: true,
      unsigned: true,
    });
    await postWebhook({ url: hookUrl(), secret: SECRET }, envelope, { allowPrivate: true });
    const [unsigned, signed] = rx.received;
    expect(unsigned?.headers['kept-signature']).toBeUndefined();
    expect(
      verifyWebhook(
        SECRET,
        String(signed?.headers['kept-signature']),
        signed?.body.toString() ?? '',
      ),
    ).toBe(true);
  });

  it('payload_is_exactly_the_approved_envelope', async () => {
    ok(await put(ivy));
    ok(await printDrill(ivy, { copies: 2 }));
    const { json, headers } = first();
    expect(LabelPayloadSchema.safeParse(json).success).toBe(true);
    expect(Object.keys(json).sort()).toEqual(
      [
        'event',
        'kind',
        'id',
        'short_code',
        'label_url',
        'url',
        'own_codes',
        'name',
        'path',
        'location',
        'quantity',
        'copies',
        'details',
        'params',
        'sent_at',
        'test',
      ].sort(),
    );
    expect(json).toMatchObject({
      event: 'label.print',
      kind: 'thing',
      id: drill,
      name: 'Cordless drill',
      copies: 2,
      params: PARAMS,
      location: { id: home.id, name: 'Home' },
    });
    expect(json.details).not.toHaveProperty('printer');
    expect(headers['content-type']).toBe('application/json');
  });

  it('delivery_id_follows_the_idempotency_key_and_is_fresh_without_one', async () => {
    const sample = labelPayloadSample('https://kept.example', {});
    const config = { secret: null, params: {}, url: hookUrl(), headerName: null };
    const send = (deliveryKey?: string) =>
      sendLabel({
        url: hookUrl(),
        headerName: null,
        config,
        payload: sample,
        allowPrivate: true,
        ...(deliveryKey ? { deliveryKey } : {}),
      });
    await send('key-a');
    await send('key-a');
    await send('key-b');
    await send();
    await send();
    const ids = rx.received.map((r) => String(r.headers['kept-delivery']));
    for (const id of ids) expect(id).toMatch(/^evt_[0-9a-f]{24}$/);
    expect(ids[1]).toBe(ids[0]); // the same key: the same id
    expect(ids[2]).not.toBe(ids[0]);
    expect(ids[3]).not.toBe(ids[4]); // no key: every send is its own
    expect(new Set([ids[0], ids[2], ids[3], ids[4]]).size).toBe(4);
  });

  it('test_sends_a_sample_with_the_real_params', async () => {
    ok(await put(ivy));
    expect(ok(await testSend(bruce))).toEqual({ ok: true, status: 201 });
    const { json, headers } = first();
    expect(json).toMatchObject({ event: 'label.print', params: PARAMS, name: 'Cordless drill' });
    expect(json.id).not.toBe(drill);
    expect(headers['x-api-key']).toBe(SECRET);
    expect((await testSend(ivy)).statusCode).toBe(200);
    expect(await auditOf()).toHaveLength(1); // the PUT only: a test send changes nothing
  });

  it('test_marks_only_the_sample: test true in the body and Kept-Test on the test, neither on a print', async () => {
    ok(await put(ivy));
    ok(await testSend(ivy));
    const sample = first();
    expect(sample.json.test).toBe(true);
    expect(sample.headers['kept-test']).toBe('true');
    // The mark is part of what is signed: the body carries it, so the signature covers it.
    expect(verifyWebhook(SECRET, String(sample.headers['kept-signature']), sample.text)).toBe(true);

    rx.received.length = 0;
    ok(await printDrill());
    const real = first();
    expect(real.json.test).toBe(false);
    expect(real.headers['kept-test']).toBeUndefined();
  });
});

describe('when the receiver or the network fails', () => {
  it('receiver_500_reports_status_not_body', async () => {
    const bad = await bodyServer(500, 'INTERNAL-BODY-MARK');
    try {
      ok(await put(ivy, base({ url: `${bad.url}/x` })));
      const res = await printDrill();
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ code: 'webhook_failed', reason: 'http_500', status: 500 });
      const sent = JSON.stringify([res.body, await auditOf(), logLines]);
      expect(sent).not.toContain('INTERNAL-BODY-MARK');
      const test = await testSend(ivy);
      expect(test.json()).toEqual({ ok: false, status: 500, error: 'http_500' });
      expect(test.body).not.toContain('INTERNAL-BODY-MARK');
    } finally {
      await bad.close();
    }
  });

  it('receiver_401', async () => {
    rx.reply(401);
    ok(await put(ivy));
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'webhook_failed', reason: 'http_401', status: 401 });
  });

  it('receiver_redirect_refused', async () => {
    rx.reply(302, { location: `${other.url}/landing` });
    ok(await put(ivy));
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'webhook_failed', reason: 'redirect_refused' });
    expect(other.received).toHaveLength(0);
  });

  it('network_error', async () => {
    const gone = await bodyServer(200, '');
    const url = `${gone.url}/x`;
    await gone.close();
    ok(await put(ivy, base({ url })));
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'webhook_failed', reason: 'network' });
  });

  it('timeout', async () => {
    rx.hang(true);
    const sample = labelPayloadSample('https://kept.example', {});
    const config = { secret: null, params: {}, url: hookUrl(), headerName: null };
    const started = Date.now();
    const res = await sendLabel({
      url: hookUrl(),
      headerName: null,
      config,
      payload: sample,
      allowPrivate: true,
      timeoutMs: 200,
    });
    expect(res).toEqual({ ok: false, error: 'timeout' });
    expect(Date.now() - started).toBeLessThan(TIMEOUT_MS);
  });

  it('private_address_refused_at_send', async () => {
    // An address that was fine when it was saved, on an instance that no longer allows it. The
    // row goes in directly, sealed as the route would.
    const id = randomUUID();
    const config = { secret: null, params: {}, url: hookUrl(), headerName: null };
    await own(
      db,
      `INSERT INTO public.label_webhooks (id, location_id, url, header_name, config_ciphertext,
                                          key_version, created_by)
       VALUES ($1, $2, $3, NULL, $4::jsonb, 1, $5)`,
      [
        id,
        home.id,
        hookUrl(),
        JSON.stringify(sealLabelWebhookConfig(master, id, config)),
        ivy.userId,
      ],
    );
    await setPrivate(false);
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'webhook_failed', reason: 'private_address' });
    expect(rx.received).toHaveLength(0);
  });

  it('a_row_changed_behind_the_seal_is_not_sent_to', async () => {
    ok(await put(ivy));
    await own(db, 'ALTER TABLE public.label_webhooks DISABLE TRIGGER bind_target');
    try {
      await own(db, 'UPDATE public.label_webhooks SET url = $1', [`${other.url}/evil`]);
    } finally {
      await own(db, 'ALTER TABLE public.label_webhooks ENABLE TRIGGER bind_target');
    }
    const res = await printDrill();
    expect(res.statusCode).toBe(409);
    expect(other.received).toHaveLength(0);
    expect(rx.received).toHaveLength(0);
    // Saving again repairs it, without the old secret.
    const { secret: _omitted, ...withoutSecret } = base();
    expect(ok(await put(ivy, withoutSecret)).webhook).toMatchObject({ hasSecret: false });
  });
});

describe('a saved webhook whose sealed copy cannot be opened', () => {
  // A restore without the secret key, a lost or changed KEPT_SECRET_KEY, a damaged value: the row
  // is there, the server can't read it. That is a state to repair or remove from the app, never a
  // 500, and never "set up" for a member who prints.
  const wrongKey = (id: string) =>
    sealLabelWebhookConfig({ key: randomBytes(32), keyVersion: 1 }, id, {
      secret: SECRET,
      params: PARAMS,
      url: hookUrl(),
      headerName: 'X-Api-Key',
    });
  const goneVersion = (id: string) =>
    sealLabelWebhookConfig({ key: master.key, keyVersion: 7 }, id, {
      secret: SECRET,
      params: PARAMS,
      url: hookUrl(),
      headerName: 'X-Api-Key',
    });
  const damaged = () => ({ v: 1, kv: 1, dek: 'x' });
  const ways: Record<string, (id: string) => unknown> = {
    'a key this server does not have': wrongKey,
    'a key version this server no longer holds': goneVersion,
    'a value that is not a sealed one': damaged,
    'a JSON null where the sealed value should be': () => null,
  };

  const sealedText = async () =>
    JSON.stringify(
      (await own<{ c: unknown }>(db, 'SELECT config_ciphertext AS c FROM public.label_webhooks'))[0]
        ?.c,
    );

  describe.each(Object.entries(ways))('sealed with %s', (_name, breakWith) => {
    beforeEach(async () => {
      ok(await put(ivy));
      const { id } = (await own<{ id: string }>(db, 'SELECT id FROM public.label_webhooks'))[0] as {
        id: string;
      };
      await own(
        db,
        'UPDATE public.label_webhooks SET config_ciphertext = $2::jsonb WHERE id = $1',
        [id, JSON.stringify(breakWith(id))],
      );
    });

    it('get_is_a_409_that_says_to_save_it_again_not_a_500', async () => {
      const res = await labelWebhook(ivy);
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ code: 'conflict' });
      expect(res.json().hint).toMatch(/Save it again/);
      expect(res.body).not.toContain(SECRET);
    });

    it('status_no_longer_says_it_is_set_up', async () => {
      for (const who of [louis, ivy]) {
        expect(ok(await status(who))).toEqual({ configured: false });
      }
    });

    it('a_print_and_a_test_are_409_and_send_nothing', async () => {
      const printed = await printDrill(louis);
      expect(printed.statusCode, printed.body).toBe(409);
      expect(printed.json().hint).toMatch(/Save it again/);
      expect((await testSend(ivy)).statusCode).toBe(409);
      expect(rx.received).toHaveLength(0);
      expect((await auditOf()).map((e) => e.action)).not.toContain('label_webhook.print');
    });

    it('a_save_with_a_new_secret_repairs_it', async () => {
      const saved = ok(await put(ivy, base({ secret: 'fresh-secret-77' })));
      expect(saved.webhook).toMatchObject({ hasSecret: true, url: hookUrl() });
      expect(ok(await labelWebhook(ivy)).webhook).toMatchObject({ hasSecret: true });
      expect(ok(await status(louis))).toEqual({ configured: true });
      ok(await printDrill(louis));
      expect(first().headers['x-api-key']).toBe('fresh-secret-77');
    });

    it('a_save_with_secret_null_repairs_it_without_one', async () => {
      const saved = ok(await put(ivy, base({ secret: null })));
      expect(saved.webhook).toMatchObject({ hasSecret: false });
      ok(await printDrill());
      expect(first().headers['x-api-key']).toBeUndefined();
      expect(first().headers['kept-signature']).toBeUndefined();
    });

    it('a_save_that_would_keep_the_secret_is_a_clear_409_and_changes_nothing', async () => {
      const before = await sealedText();
      const { secret: _omitted, ...withoutSecret } = base();
      for (const body of [withoutSecret, base({ secret: '' })]) {
        const res = await put(ivy, body);
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json().hint).toMatch(/secret can't be kept/);
      }
      expect(await sealedText()).toBe(before);
      expect((await labelWebhook(ivy)).statusCode).toBe(409);
    });

    it('delete_removes_it', async () => {
      expect((await remove(ivy)).statusCode).toBe(204);
      expect(ok(await labelWebhook(ivy))).toEqual({ webhook: null });
      expect(ok(await status(louis))).toEqual({ configured: false });
      expect((await auditOf()).map((e) => e.action)).toContain('label_webhook.disconnect');
    });
  });
});

describe('printing', () => {
  it('print_sends_copies', async () => {
    ok(await put(ivy));
    expect(ok(await printDrill(ivy, { copies: 3 }))).toEqual({ ok: true, status: 201 });
    expect(first().json.copies).toBe(3);
  });

  it('print_default_copies_is_1', async () => {
    ok(await put(ivy));
    ok(await printDrill());
    expect(first().json.copies).toBe(1);
  });

  it('print_accepts_the_edges_of_copies', async () => {
    ok(await put(ivy));
    ok(await printDrill(ivy, { copies: 1 }));
    ok(await printDrill(ivy, { copies: 99 }));
    expect(rx.received.map((r) => JSON.parse(r.body.toString()).copies)).toEqual([1, 99]);
  });

  it('print_rejects_bad_copies', async () => {
    ok(await put(ivy));
    for (const copies of [0, 100, 1.5, '2', -1, null]) {
      expect((await printDrill(ivy, { copies })).statusCode, String(copies)).toBe(400);
    }
    expect((await printLabel(ivy, { kind: 'thing', id: 'nope' })).statusCode).toBe(400);
    expect(rx.received).toHaveLength(0);
  });

  it('print_a_place', async () => {
    ok(await put(ivy));
    const shelf = await place(db, home, 'Shelf');
    await own(
      db,
      `INSERT INTO public.short_ids (code, location_id, place_id) VALUES ('P3H8WN', $1, $2)`,
      [home.id, shelf],
    );
    ok(await printLabel(ivy, { kind: 'place', id: shelf }));
    expect(first().json).toMatchObject({ kind: 'place', id: shelf, short_code: 'P3H8WN' });
  });

  it('print_without_short_code_is_409', async () => {
    ok(await put(ivy));
    const bare = (await createThing(t, ivy, home, { name: 'Bare' })).id;
    await own(db, `UPDATE public.short_ids SET state = 'retired' WHERE thing_id = $1`, [bare]);
    const res = await printLabel(ivy, { kind: 'thing', id: bare });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'label_code_pending' });
    expect(rx.received).toHaveLength(0);
  });

  it('print_other_location_object_is_404', async () => {
    ok(await put(ivy));
    // Ivy sees a thing of her other location, but it is not this location's label.
    expect((await printLabel(ivy, { kind: 'thing', id: secondThing })).statusCode).toBe(404);
    // A thing the caller cannot see at all: 404 as well, from the caller's own scope.
    expect((await printLabel(ivy, { kind: 'thing', id: ottoThing })).statusCode).toBe(404);
    expect((await printLabel(louis, { kind: 'thing', id: ottoThing })).statusCode).toBe(404);
    expect((await printLabel(ivy, { kind: 'thing', id: randomUUID() })).statusCode).toBe(404);
    expect(rx.received).toHaveLength(0);
  });

  it('print_reads_the_object_as_the_caller_not_as_the_system', async () => {
    // A member of Home who has no sight of another location's thing gets a 404 even when the
    // route names their own location.
    ok(await put(ivy));
    expect((await printLabel(louis, { kind: 'thing', id: secondThing })).statusCode).toBe(404);
    expect(rx.received).toHaveLength(0);
  });

  it('viewer_cannot_print_403', async () => {
    ok(await put(ivy));
    expect((await printDrill(talia)).statusCode).toBe(403);
    expect((await printLabel(otto, { kind: 'thing', id: drill })).statusCode).toBe(404);
    expect(rx.received).toHaveLength(0);
  });

  it('members_print', async () => {
    ok(await put(ivy));
    ok(await printDrill(louis));
    ok(await printDrill(bruce));
    expect(rx.received).toHaveLength(2);
  });

  it('labels_module_off_refuses', async () => {
    ok(await put(ivy));
    await own(
      db,
      `INSERT INTO public.location_modules (location_id, module, enabled) VALUES ($1, 'labels', false)`,
      [home.id],
    );
    const res = await printDrill();
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'module_off' });
    expect((await status(louis)).statusCode).toBe(404);
    expect(rx.received).toHaveLength(0);
  });

  it('print_requires_configured_webhook', async () => {
    const res = await printDrill();
    expect(res.statusCode).toBe(404);
    expect(rx.received).toHaveLength(0);
  });

  it('print_rate_limit_30_per_minute', async () => {
    ok(await put(ivy));
    for (let i = 0; i < 30; i++) expect((await printDrill()).statusCode, String(i)).toBe(200);
    const res = await printDrill();
    expect(res.statusCode).toBe(429);
    expect(rx.received).toHaveLength(30);
    // Per location: another location of the same person is not slowed.
    ok(await put(ivy, base(), second));
    expect((await printLabel(ivy, { kind: 'thing', id: secondThing }, {}, second)).statusCode).toBe(
      200,
    );
  });

  it('test_rate_limit_6_per_minute', async () => {
    ok(await put(ivy));
    for (let i = 0; i < 6; i++) expect((await testSend(ivy)).statusCode, String(i)).toBe(200);
    expect((await testSend(ivy)).statusCode).toBe(429);
    expect((await testSend(bruce)).statusCode).toBe(200);
  });
});

describe('the audit', () => {
  const noValues = (rows: unknown) => {
    const text = JSON.stringify(rows);
    for (const leaked of [SECRET, hookUrl(), '127.0.0.1', 'ql-820nwb', '62mm', 'Cordless drill']) {
      expect(text, leaked).not.toContain(leaked);
    }
  };

  // catalogue: PUT /api/v1/locations/:id/label-webhook
  it('put_is_audited_as_connect_and_update_without_values', async () => {
    ok(await put(ivy));
    const created = await auditOf();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      action: 'label_webhook.connect',
      entity_type: 'label_webhook',
    });
    expect(created[0]?.diff).toMatchObject({
      changed: { after: ['url', 'header_name', 'params'] },
      secret_changed: { changed: true, class: 'secret' },
    });
    noValues(created);
    ok(await put(bruce, base({ secret: 'whsec_label_NEW_9876543210', params: { printer: 'x' } })));
    const updated = await auditOf();
    expect(updated.at(-1)).toMatchObject({ action: 'label_webhook.update' });
    expect(updated.at(-1)?.diff).toMatchObject({
      changed: { after: ['params'] },
      secret_changed: { changed: true },
    });
    noValues(updated);
    expect(JSON.stringify(updated)).not.toContain('whsec_label_NEW');
  });

  // catalogue: DELETE /api/v1/locations/:id/label-webhook
  it('delete_is_audited', async () => {
    ok(await put(ivy));
    expect((await remove(ivy)).statusCode).toBe(204);
    const rows = await auditOf();
    expect(rows.at(-1)).toMatchObject({ action: 'label_webhook.disconnect' });
    noValues(rows);
  });

  // catalogue: POST /api/v1/locations/:id/label-webhook/print
  it('print_is_audited_with_what_was_printed_and_no_values', async () => {
    ok(await put(ivy));
    ok(await printDrill(ivy, { copies: 2 }));
    const rows = await auditOf();
    const printed = rows.at(-1);
    expect(printed).toMatchObject({ action: 'label_webhook.print', actor_type: 'user' });
    expect(printed?.diff).toMatchObject({
      kind: { after: 'thing' },
      id: { after: drill },
      copies: { after: 2 },
      status: { after: 'sent' },
    });
    noValues(rows);
  });

  it('failed_send_is_still_audited', async () => {
    rx.reply(500);
    ok(await put(ivy));
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    const printed = (await auditOf()).at(-1);
    expect(printed).toMatchObject({ action: 'label_webhook.print' });
    expect(printed?.diff).toMatchObject({ status: { after: 'http_500' } });
  });

  it('audit_survives_timeout', async () => {
    ok(await put(ivy));
    rx.hang(true);
    const res = await printDrill();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ reason: 'timeout' });
    expect((await auditOf()).at(-1)?.diff).toMatchObject({ status: { after: 'timeout' } });
  });

  it('send_happens_outside_write_transaction', async () => {
    ok(await put(ivy));
    rx.hang(true);
    const pending = printDrill();
    for (let i = 0; i < 100 && rx.received.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(rx.received).toHaveLength(1); // the request is in flight, the receiver is holding it
    // Read as a superuser: a role without pg_read_all_stats sees no state of another role's session.
    const open = (
      await withSuperuser((c) =>
        c.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = $1 AND state = 'idle in transaction'`,
          [db.dbName],
        ),
      )
    ).rows;
    expect(open[0]?.n).toBe(0);
    expect((await pending).statusCode).toBe(502);
  });
});

describe('a repeated print, a failed audit and races', () => {
  const printKeyed = (key: string, extra: Record<string, unknown> = {}) =>
    call(t, `/api/v1/locations/${home.id}/label-webhook/print`, {
      as: ivy,
      method: 'POST',
      headers: { 'idempotency-key': key },
      body: { target: { kind: 'thing', id: drill }, ...extra },
    });
  const printAudits = async () =>
    (await auditOf()).filter((a) => a.action === 'label_webhook.print');

  it('same_idempotency_key_replays_without_a_second_send_or_audit', async () => {
    ok(await put(ivy));
    const one = await printKeyed('print-key-1');
    const two = await printKeyed('print-key-1');
    expect(one.statusCode).toBe(200);
    expect(two.statusCode).toBe(200);
    expect(two.body).toBe(one.body);
    expect(two.headers['idempotent-replayed']).toBe('true');
    expect(one.headers['idempotent-replayed']).toBeUndefined();
    expect(rx.received).toHaveLength(1);
    expect(await printAudits()).toHaveLength(1);
    // Another key is another request.
    expect((await printKeyed('print-key-2')).statusCode).toBe(200);
    expect(rx.received).toHaveLength(2);
    expect(await printAudits()).toHaveLength(2);
    // The same key for a different request is refused, and sends nothing.
    const mismatch = await printKeyed('print-key-1', { copies: 5 });
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json()).toMatchObject({ code: 'idempotency_mismatch' });
    expect(rx.received).toHaveLength(2);
  });

  it('a_failed_send_replays_as_the_same_502', async () => {
    rx.reply(500);
    ok(await put(ivy));
    const one = await printKeyed('print-key-fail');
    rx.reply(201); // the receiver has recovered; the repeat is still the first answer
    const two = await printKeyed('print-key-fail');
    expect(one.statusCode).toBe(502);
    expect(two.statusCode).toBe(502);
    expect(two.json()).toEqual(one.json());
    expect(rx.received).toHaveLength(1);
    expect(await printAudits()).toHaveLength(1);
  });

  const unprinted = async () =>
    ok(await call(t, `/api/v1/labels/summary?locationId=${home.id}`, { as: ivy }))
      .unprinted as number;
  const printedAt = async () =>
    (
      await own<{ printed_at: Date | null }>(
        db,
        `SELECT printed_at FROM public.short_ids WHERE thing_id = $1 AND state = 'assigned' AND is_primary`,
        [drill],
      )
    )[0]?.printed_at ?? null;

  it('a_taken_label_counts_as_printed_once_and_a_repeat_keeps_the_first_time', async () => {
    ok(await put(ivy));
    await own(db, 'UPDATE public.short_ids SET printed_at = NULL WHERE thing_id = $1', [drill]);
    const before = await unprinted();
    expect(await printedAt()).toBeNull();
    ok(await printKeyed('print-key-printed'));
    const first = await printedAt();
    expect(first).not.toBeNull();
    expect(await unprinted()).toBe(before - 1);
    // A repeat of the request, and a new one, change nothing about when it was printed.
    ok(await printKeyed('print-key-printed'));
    ok(await printKeyed('print-key-printed-2'));
    expect((await printedAt())?.getTime()).toBe(first?.getTime());
  });

  it('a_refused_or_timed_out_label_stays_unprinted', async () => {
    ok(await put(ivy));
    await own(db, 'UPDATE public.short_ids SET printed_at = NULL WHERE thing_id = $1', [drill]);
    const before = await unprinted();
    rx.reply(500);
    expect((await printDrill()).statusCode).toBe(502);
    rx.reply(201);
    rx.hang(true);
    expect((await printDrill()).statusCode).toBe(502);
    expect(await printedAt()).toBeNull();
    expect(await unprinted()).toBe(before);
  });

  it('kept_delivery_is_the_same_for_the_same_key_and_request_and_differs_otherwise', async () => {
    ok(await put(ivy));
    const delivery = () => rx.received.map((r) => String(r.headers['kept-delivery']));
    ok(await printKeyed('delivery-key-1'));
    ok(await printKeyed('delivery-key-2'));
    // The same key on another request is refused (409) and sends nothing.
    expect((await printKeyed('delivery-key-1', { copies: 2 })).statusCode).toBe(409);
    expect(rx.received).toHaveLength(2);
    const [a, b] = delivery();
    expect(a).not.toBe(b); // another key, another delivery
    ok(await printDrill());
    ok(await printDrill());
    const [, , c, d] = delivery();
    expect(c).not.toBe(d); // no key: every send has its own id
    expect(new Set([a, b, c, d]).size).toBe(4);
  });

  it('an_audit_failure_after_a_send_still_answers_200_and_says_so', async () => {
    ok(await put(ivy));
    await own(
      db,
      `CREATE FUNCTION public.t_refuse_print_audit() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'audit refused'; END $$`,
    );
    await own(
      db,
      `CREATE TRIGGER t_refuse_print_audit BEFORE INSERT ON public.audit_events
         FOR EACH ROW WHEN (NEW.action = 'label_webhook.print')
         EXECUTE FUNCTION public.t_refuse_print_audit()`,
    );
    try {
      const res = await printKeyed('print-key-audit');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true, status: 201, auditRecorded: false });
      expect(rx.received).toHaveLength(1); // the label went out
      expect(await printAudits()).toHaveLength(0);
      // The audit failed, so no key was stored and a repeat sends again: with the same
      // Kept-Delivery, which is what lets the receiver drop the second one.
      ok(await printKeyed('print-key-audit'));
      expect(rx.received).toHaveLength(2);
      expect(rx.received[1]?.headers['kept-delivery']).toBe(
        rx.received[0]?.headers['kept-delivery'],
      );
      // The same key on a different request is a different delivery.
      ok(await printKeyed('print-key-audit', { copies: 2 }));
      expect(rx.received).toHaveLength(3);
      expect(rx.received[2]?.headers['kept-delivery']).not.toBe(
        rx.received[0]?.headers['kept-delivery'],
      );
      expect(res.body).not.toContain(SECRET);
      expect(logLines.join('\n')).toContain('label webhook audit failed');
      expect(logLines.join('\n')).not.toContain(SECRET);
    } finally {
      await own(db, 'DROP TRIGGER t_refuse_print_audit ON public.audit_events');
      await own(db, 'DROP FUNCTION public.t_refuse_print_audit()');
    }
  });

  it('another_locations_object_without_a_code_is_404_not_409', async () => {
    ok(await put(ivy));
    const bare = (await createThing(t, ivy, second, { name: 'Bare elsewhere' })).id;
    await own(db, `UPDATE public.short_ids SET state = 'retired' WHERE thing_id = $1`, [bare]);
    const res = await printLabel(ivy, { kind: 'thing', id: bare });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'not_found' });
    expect(rx.received).toHaveLength(0);
  });

  /** A save that has to wait for a row another transaction holds, then loses to it. */
  async function racing<T>(hold: (c: pg.Client) => Promise<void>, rival: () => Promise<T>) {
    const holder = new pg.Client({ connectionString: db.urls.owner });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await hold(holder);
      const pending = rival();
      let settled = false;
      pending.then(
        () => (settled = true),
        () => (settled = true),
      );
      // Wait until the rival is queued behind the held row: an ungranted transactionid lock on
      // the holder's own transaction (pg_locks is readable by every role). Polling the state
      // rather than sleeping, so a slow machine can't commit before the rival has started.
      const deadline = Date.now() + 15_000;
      for (;;) {
        const { rows } = await holder.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_locks
            WHERE locktype = 'transactionid' AND NOT granted
              AND transactionid = pg_current_xact_id()::xid`,
        );
        if ((rows[0]?.n ?? 0) > 0) break;
        if (settled) throw new Error('the rival finished without ever waiting on the held row');
        if (Date.now() > deadline) throw new Error('the rival never waited on the held row');
        await new Promise((r) => setTimeout(r, 25));
      }
      await holder.query('COMMIT');
      return await pending;
    } finally {
      await holder.end();
    }
  }

  it('two_first_puts_at_once_the_loser_is_a_409', async () => {
    const id = randomUUID();
    const config = { secret: null, params: {}, url: hookUrl(), headerName: null };
    const res = await racing(
      async (c) => {
        await c.query(
          `INSERT INTO public.label_webhooks (id, location_id, url, header_name, config_ciphertext,
                                              key_version, created_by)
           VALUES ($1, $2, $3, NULL, $4::jsonb, 1, $5)`,
          [
            id,
            home.id,
            hookUrl(),
            JSON.stringify(sealLabelWebhookConfig(master, id, config)),
            ivy.userId,
          ],
        );
      },
      () => put(ivy, { url: hookUrl() }),
    );
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'conflict' });
    expect(await own(db, 'SELECT 1 FROM public.label_webhooks')).toHaveLength(1);
  });

  it('a_put_whose_row_was_deleted_meanwhile_is_a_409_not_a_500', async () => {
    ok(await put(ivy));
    const res = await racing(
      async (c) => {
        await c.query('DELETE FROM public.label_webhooks');
      },
      () => put(ivy, base({ params: { printer: 'x' } })),
    );
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'conflict' });
    expect(await own(db, 'SELECT 1 FROM public.label_webhooks')).toHaveLength(0);
  });
});

describe('the secret never leaves', () => {
  it('secret_never_in_logs', async () => {
    ok(await put(ivy));
    ok(await put(ivy, base({ params: { printer: 'x' } })));
    ok(await testSend(ivy));
    ok(await printDrill());
    rx.reply(500);
    expect((await printDrill()).statusCode).toBe(502);
    expect(logLines.length).toBeGreaterThan(0);
    expect(logLines.join('\n')).not.toContain(SECRET);
    expect(logLines.join('\n')).not.toContain('ql-820nwb');
  });

  it('secret_is_not_in_any_answer', async () => {
    const answers = [
      await put(ivy),
      await labelWebhook(ivy),
      await testSend(ivy),
      await printDrill(),
      await status(louis),
    ];
    rx.reply(500);
    answers.push(await printDrill(), await testSend(ivy));
    for (const res of answers) expect(res.body).not.toContain(SECRET);
    const cipher = await own<{ c: unknown }>(
      db,
      'SELECT config_ciphertext AS c FROM public.label_webhooks',
    );
    expect(JSON.stringify(cipher)).not.toContain(SECRET);
    expect(JSON.stringify(await auditOf())).not.toContain(SECRET);
  });
});
