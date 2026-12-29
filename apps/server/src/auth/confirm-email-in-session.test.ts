import { randomUUID } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jar, type TestApp } from '../../test/app.js';
import { enrolTotp, signUp } from '../../test/auth.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, PASSWORD, type Person, peopleApp, person } from '../../test/people.js';
import { ownerTx } from '../../test/tenancy.js';

// #558, D392: a sign-in link asked for inside a signed-in session of the unverified account it
// goes to, and opened in that same session, only confirms the address: the password, passkeys,
// TOTP and sessions stay. Any other link to an unverified address still claims the account
// (D197): opened cold, in another account's session, in another session of the same account, in
// a session still waiting for its second factor, or asked for anywhere but that session.

let db: TestDb;
let t: TestApp;
let owner: Person;
let homeId: string;

beforeEach(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db, { mailConfigured: true });
  owner = await person(t, db, 'owner');
  const res = await call(t, '/api/v1/locations', {
    as: owner,
    body: { name: 'Home', kind: 'home', timezone: 'UTC', currency: 'USD' },
  });
  homeId = res.json().id;
});

const auth = (path: string, cookie: string | null, body?: unknown) =>
  call(t, `/api/v1/auth${path}`, {
    ...(cookie ? { as: { cookie } } : {}),
    ...(body !== undefined ? { body } : {}),
  });

async function signIn(email: string): Promise<string> {
  const res = await auth('/sign-in/email', null, { email, password: PASSWORD });
  expect(res.statusCode, res.body).toBe(200);
  return jar(res);
}

/** #558's path in: a link invite (not bound to an address), a new account with a password, then
 * a password sign-in. The address stays unverified. */
async function joinedByLinkInvite(label: string, opts: { requireTwoFactor?: boolean } = {}) {
  const created = await call(t, `/api/v1/locations/${homeId}/invites`, {
    as: owner,
    body: { role: 'member' },
  });
  expect(created.statusCode, created.body).toBe(201);
  if (opts.requireTwoFactor) {
    await ownerTx(db, (c) =>
      c.query('UPDATE public.locations SET require_2fa = true WHERE id = $1', [homeId]),
    );
  }
  const token = new URL(created.json().url).hash.slice(1);
  const email = `${label}-${randomUUID()}@example.com`;
  const held = await call(t, `/api/v1/invites/${token}/accept`, {
    body: { newAccount: { displayName: 'Louis', email, password: PASSWORD } },
  });
  expect(held.statusCode, held.body).toBe(202);
  const cookie = await signIn(email);
  const accepted = await call(t, `/api/v1/invites/${token}/accept`, { as: { cookie }, body: {} });
  expect(accepted.statusCode, accepted.body).toBe(200);
  const { rows } = await db.pools.auth.query<{ id: string }>(
    'SELECT id FROM auth."user" WHERE email = $1',
    [email],
  );
  return { userId: rows[0]?.id as string, email, cookie };
}

/** Asks for a sign-in link (from `cookie`'s session, or cold) and returns its token. */
async function askForLink(email: string, cookie: string | null): Promise<string> {
  const res = await auth('/sign-in/magic-link', cookie, { email });
  expect(res.statusCode, res.body).toBe(200);
  const mail = t.auth.mails.at(-1);
  expect(mail?.email).toBe(email);
  return mail?.token ?? '';
}

const openLink = (token: string, cookie: string | null) =>
  auth('/magic-link/verify', cookie, { token });

const enableTwoFactor = (cookie: string): Promise<LightMyRequestResponse> =>
  call(t, '/api/v1/me/two-factor/enable', { as: { cookie }, body: { password: PASSWORD } });

/** What could still get someone into the account. */
async function waysIn(userId: string) {
  const { rows } = await db.pools.auth.query(
    `SELECT u.email_verified, coalesce(u.two_factor_enabled, false) AS tfa,
            (SELECT count(*)::int FROM auth.passkey p WHERE p.user_id = u.id) AS passkeys,
            (SELECT count(*)::int FROM auth.two_factor f WHERE f.user_id = u.id) AS totp,
            (SELECT count(*)::int FROM auth.account a
              WHERE a.user_id = u.id AND a.provider_id = 'credential'
                AND a.password IS NOT NULL) AS passwords,
            (SELECT count(*)::int FROM auth.session s WHERE s.user_id = u.id) AS sessions
       FROM auth."user" u WHERE u.id = $1`,
    [userId],
  );
  return rows[0];
}

const claimNotices = (email: string) =>
  t.auth.notices.filter((n) => n.email === email && n.event === 'unverified-account-link');
const confirmNotices = (email: string) =>
  t.auth.notices.filter((n) => n.email === email && n.event === 'email-confirmed-in-session');

async function expectClaimed(
  user: { userId: string; email: string },
  opened: LightMyRequestResponse,
) {
  expect(opened.statusCode, opened.body).toBe(200);
  expect(await waysIn(user.userId)).toMatchObject({
    email_verified: true,
    tfa: false,
    totp: 0,
    passkeys: 0,
    passwords: 0,
    sessions: 1,
  });
  const failed = await auth('/sign-in/email', null, { email: user.email, password: PASSWORD });
  expect(failed.statusCode).toBe(401);
  await vi.waitFor(() => expect(claimNotices(user.email)).toHaveLength(1), { timeout: 10_000 });
  // The claim keeps its own notice; the confirm-in-session one isn't sent.
  expect(confirmNotices(user.email)).toHaveLength(0);
}

describe('#558: confirming the address in your own session', () => {
  it('a link invite, EMAIL_UNVERIFIED, the link opened in the same session: verified, the password stays, two-factor can be turned on', async () => {
    const user = await joinedByLinkInvite('louis', { requireTwoFactor: true });
    // Another device of theirs, signed in with the same password.
    const otherDevice = await signIn(user.email);

    const refused = await enableTwoFactor(user.cookie);
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ code: 'EMAIL_UNVERIFIED' });

    const token = await askForLink(user.email, user.cookie);
    const opened = await openLink(token, user.cookie);
    expect(opened.statusCode, opened.body).toBe(200);
    expect(opened.json()).toEqual({ mfaRequired: false });
    expect(await waysIn(user.userId)).toMatchObject({ email_verified: true, passwords: 1 });
    // The message no longer sends them into the claim without a word.
    expect(refused.json().message).toMatch(/same browser/);

    // The password still signs in, the other device stays signed in, and nothing was claimed.
    const again = await signIn(user.email);
    expect((await auth('/get-session', otherDevice)).json()).toMatchObject({
      user: { id: user.userId },
    });
    expect((await auth('/get-session', jar(opened))).json()).toMatchObject({
      user: { id: user.userId, emailVerified: true },
    });
    // And two-factor can be turned on now.
    expect((await enableTwoFactor(again)).statusCode).toBe(200);
    // The owner is told the address was confirmed and everything was kept; no claim notice.
    await vi.waitFor(() => expect(confirmNotices(user.email)).toHaveLength(1), {
      timeout: 10_000,
    });
    expect(claimNotices(user.email)).toHaveLength(0);
  });

  it('the same link opened twice at once in that session: confirmed once, nothing claimed', async () => {
    const user = await joinedByLinkInvite('twice');
    const token = await askForLink(user.email, user.cookie);
    const [a, b] = await Promise.all([openLink(token, user.cookie), openLink(token, user.cookie)]);
    // One spends the link; the other finds it used (400) or arrives after it was confirmed.
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 400]);
    expect(await waysIn(user.userId)).toMatchObject({ email_verified: true, passwords: 1 });
    expect((await signIn(user.email)).length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 50));
    expect(claimNotices(user.email)).toHaveLength(0);
    expect(confirmNotices(user.email)).toHaveLength(1);
  });

  it('keeps passkeys and TOTP too, and the new session still asks for the second factor', async () => {
    // Enrolled while this Kept sent no mail (D197 allowed it then).
    const noMail = await peopleApp(db);
    const email = `kept-${randomUUID()}@example.com`;
    const signed = await signUp(noMail.auth, email, PASSWORD);
    const { cookie } = await enrolTotp(noMail.auth, signed, PASSWORD);

    const token = await askForLink(email, cookie);
    const opened = await openLink(token, cookie);
    expect(opened.statusCode, opened.body).toBe(200);
    expect(opened.json()).toEqual({ mfaRequired: true });
    expect(await waysIn(signed.userId)).toMatchObject({
      email_verified: true,
      tfa: true,
      totp: 1,
      passwords: 1,
    });
  });

  it('an expired link confirms nothing', async () => {
    const user = await joinedByLinkInvite('expired');
    const token = await askForLink(user.email, user.cookie);
    await db.pools.auth.query(
      "UPDATE auth.verification SET expires_at = now() - interval '1 minute'",
    );
    const opened = await openLink(token, user.cookie);
    expect(opened.statusCode).toBe(400);
    expect(await waysIn(user.userId)).toMatchObject({ email_verified: false, passwords: 1 });
  });
});

describe('#558: every other link to an unverified address still claims it (D197)', () => {
  it('asked for and opened cold: the password goes', async () => {
    const user = await joinedByLinkInvite('cold');
    const token = await askForLink(user.email, null);
    await expectClaimed(user, await openLink(token, null));
  });

  it('asked for in their session, opened in a browser with no session (the owner, elsewhere)', async () => {
    const user = await joinedByLinkInvite('elsewhere');
    const token = await askForLink(user.email, user.cookie);
    await expectClaimed(user, await openLink(token, null));
    // The session that asked for it is gone with the rest.
    expect((await auth('/get-session', user.cookie)).json()).toBeNull();
  });

  it('opened in a session of a different account', async () => {
    const user = await joinedByLinkInvite('different');
    const token = await askForLink(user.email, user.cookie);
    await expectClaimed(user, await openLink(token, owner.cookie));
  });

  it('asked for in one session of the account, opened in another one of it', async () => {
    // Whoever set the password asks from their session; the link is opened in another
    // browser that is also signed in to the account.
    const user = await joinedByLinkInvite('two-sessions');
    const second = await signIn(user.email);
    const token = await askForLink(user.email, user.cookie);
    await expectClaimed(user, await openLink(token, second));
  });

  it('asked for cold, opened in a session of the account', async () => {
    const user = await joinedByLinkInvite('asked-cold');
    const token = await askForLink(user.email, null);
    await expectClaimed(user, await openLink(token, user.cookie));
  });

  it('asked for and opened in a session still waiting for its second factor', async () => {
    const noMail = await peopleApp(db);
    const email = `pending-${randomUUID()}@example.com`;
    const signed = await signUp(noMail.auth, email, PASSWORD);
    const { cookie } = await enrolTotp(noMail.auth, signed, PASSWORD);
    // The session no longer counts the second factor as proven: it is pending.
    await db.pools.auth.query(
      'DELETE FROM auth.session_mfa WHERE session_id IN (SELECT id FROM auth.session WHERE user_id = $1)',
      [signed.userId],
    );
    const token = await askForLink(email, cookie);
    await expectClaimed({ userId: signed.userId, email }, await openLink(token, cookie));
  });
});
