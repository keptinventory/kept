import { createHash } from 'node:crypto';
import { passkey } from '@better-auth/passkey';
import { describeUserAgent } from '@kept/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { admin, magicLink, twoFactor, username } from 'better-auth/plugins';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { Env } from '../config/env.js';
import { betterAuthTables } from '../db/schema/auth.js';
import { cimdFetch } from '../oauth/cimd-fetch.js';
import { type OAuthServerOptions, oauthPlugins } from '../oauth/plugin.js';
import { endRefreshTokens } from '../oauth/refresh-tokens.js';
import { CLIENT_IP_HEADER } from './client-ip.js';
import { isUndeliverableEmail } from './emails.js';
import type { GoogleConfig } from './google.js';
import { INGRESS_ORIGIN_HEADER } from './ingress-origin.js';
import {
  ACCOUNT_OPTIONS,
  type AuthOidc,
  DROP_IDP_TOKENS,
  externalIdentityPolicy,
  keptOidc,
  OIDC_PROVIDER_ID,
  type OidcInvites,
} from './oidc.js';
import {
  bindLinkToSession,
  claimUnverifiedAccount,
  EMAIL_OTP_PATHS,
  keptSecurity,
  rememberPasskeyVerification,
  type SecurityEvent,
  type SessionLike,
} from './security.js';

/** Better Auth's routes, relative to the public URL (task 17 mounts the handler here). */
export const AUTH_BASE_PATH = '/api/v1/auth';

/** A mailed sign-in or reset link. `url` is the web page that consumes `token` by POST; the
 * token rides in its #fragment, so it never reaches a server log or a mail scanner's GET
 * (D176, D181). */
export type MagicLinkMail = { email: string; url: string; token: string };
export type PasswordResetMail = MagicLinkMail;

/** A credential change on the account, told to its owner (security review I3). */
export type SecurityNoticeMail = { email: string; event: SecurityEvent };

/** #419: a backup code signed someone in. When (ISO, shown in `timeZone`), on what (fixed labels
 * from describeUserAgent, never the raw header) and how many codes are left. Never the code. */
export type BackupCodeUsedMail = {
  email: string;
  at: string;
  timeZone: string;
  browser: string | null;
  os: string | null;
  left: number;
};

export type AuthMail = {
  sendMagicLink: (mail: MagicLinkMail) => Promise<void>;
  sendPasswordReset: (mail: PasswordResetMail) => Promise<void>;
  sendSecurityNotice: (mail: SecurityNoticeMail) => Promise<void>;
  sendBackupCodeUsed: (mail: BackupCodeUsedMail) => Promise<void>;
};

export type AuthDeps = {
  /** A pool logged in as kept_auth (KEPT_AUTH_DATABASE_URL); DML on `auth.*` only. */
  pool: pg.Pool;
  env: Pick<Env, 'KEPT_AUTH_SECRET' | 'KEPT_PUBLIC_URL'> &
    Partial<Pick<Env, 'KEPT_HTTP_SIGN_IN_DAYS' | 'KEPT_EXTRA_ADDRESSES'>>;
  mail: AuthMail;
  /** Defaults to on. Better Auth enables it only when NODE_ENV=production otherwise. */
  rateLimitEnabled?: boolean;
  /** Better Auth's own Origin check. It is on in production and off by Better Auth's default
   * under NODE_ENV=test; a test that needs the production answer turns it on. */
  originCheck?: boolean;
  /** Runs after a user row is committed (Better Auth's `databaseHooks.user.create.after`):
   * `ensureAccount()`. `headers` are the creating request's, when there was one.
   * A failure is reported to `onBackgroundError`, never to the sign-up: the per-request check
   * and the repair job finish the account later. */
  onUserCreated?: (
    user: { id: string; email: string },
    headers: Headers | undefined,
  ) => Promise<void>;
  /** D197: set when mail is delivered (KEPT_SMTP_URL). An account whose address isn't verified
   * may then not enrol a passkey or TOTP until it is. */
  enrolmentNeedsVerifiedEmail?: boolean;
  /** Mail is sent without awaiting (so a known and an unknown address answer alike); a send that
   * fails, and a failed onUserCreated, land here. */
  onBackgroundError?: (err: unknown, what: 'mail' | 'user-created') => void;
  /** D197: a claim ends every token of the claimed account; main.ts runs
   * kept.revoke_user_tokens() on kept_system. Absent: tokens are left alone. */
  revokeTokensOnClaim?: (userId: string) => Promise<void>;
  /** The profile's time zone, for the time in the backup-code mail (#419); main.ts reads it on
   * kept_system. Absent, null or failing: the mail gives the time in UTC. */
  timeZoneOf?: (userId: string) => Promise<string | null>;
  /** Generic OIDC sign-in, when KEPT_OIDC_ISSUER is set and boot-time discovery
   * worked (auth/oidc.ts bootOidc). Absent: no OIDC provider at all. */
  oidc?: AuthOidc | null;
  /** 1.2 (D226): Google sign-in, when KEPT_GOOGLE_CLIENT_ID and _SECRET are set, with the invite
   * doors its first sign-in claims (auth/google.ts). Absent: no Google. */
  google?: (GoogleConfig & { invites: OidcInvites }) | null;
  /** D273: the Home Assistant app (KEPT_HA). Better Auth then also trusts Home Assistant's origin
   * for an ingress request. Absent or false: only KEPT_PUBLIC_URL's. */
  ingress?: boolean;
  /** Kept as the OAuth server for MCP connectors (oauth/plugin.ts). Absent: on
   * with an https public URL, off otherwise; null: off. Off, `/mcp` takes personal tokens only. */
  oauth?: OAuthServerOptions | null;
};

/** Session lifetimes (D181). Over HTTPS: 30 days, sliding (refreshed once a day of use). Over
 * plain HTTP: 12 hours, never renewed, unless KEPT_HTTP_SIGN_IN_DAYS says otherwise (D274). */
export const SESSION_DAYS_HTTPS = 30;
export const SESSION_HOURS_HTTP = 12;

const HOUR_SECONDS = 3_600;
const DAY_SECONDS = 86_400;

/** How long a sign-in lasts and, in seconds since its last renewal, when a request renews it. */
export type SessionPolicy = { expiresIn: number; updateAge: number | null };

/**
 * The one place the lifetimes are decided; createAuth() and Admin → Status both read it.
 * KEPT_HTTP_SIGN_IN_DAYS has no effect over HTTPS. It renews once a day of use, except at 1 day:
 * Better Auth renews when `updateAge` has passed since the last renewal and refuses a session
 * past `expiresIn`, so an `updateAge` equal to `expiresIn` would never renew at all.
 */
export function sessionPolicy(publicUrl: string, httpDays: number | undefined): SessionPolicy {
  if (new URL(publicUrl).protocol === 'https:') {
    return { expiresIn: SESSION_DAYS_HTTPS * DAY_SECONDS, updateAge: DAY_SECONDS };
  }
  if (httpDays === undefined)
    return { expiresIn: SESSION_HOURS_HTTP * HOUR_SECONDS, updateAge: null };
  return {
    expiresIn: httpDays * DAY_SECONDS,
    updateAge: httpDays === 1 ? DAY_SECONDS / 2 : DAY_SECONDS,
  };
}

/** What Admin → Status shows: the length in force, and the setting as it stands. */
export function signInStatus(publicUrl: string, httpDays: number | undefined) {
  const { expiresIn, updateAge } = sessionPolicy(publicUrl, httpDays);
  return {
    hours: expiresIn / HOUR_SECONDS,
    renewed: updateAge !== null,
    https: new URL(publicUrl).protocol === 'https:',
    setting: httpDays ?? null,
  };
}

/** How long a magic link works. */
export const MAGIC_LINK_SECONDS = 15 * 60;

/** Every endpoint of Better Auth's admin plugin. Kept keeps the plugin for its server-side ban
 * and session calls; its instance admin is `instance_admins` with Kept's own routes,
 * so none of these is served over HTTP. Impersonation contradicts D164, and the session list
 * would hand out session tokens (security review M6). */
export const ADMIN_PLUGIN_PATHS = [
  '/admin/set-role',
  '/admin/get-user',
  '/admin/create-user',
  '/admin/update-user',
  '/admin/list-users',
  '/admin/list-user-sessions',
  '/admin/unban-user',
  '/admin/ban-user',
  '/admin/impersonate-user',
  '/admin/stop-impersonating',
  '/admin/revoke-user-session',
  '/admin/revoke-user-sessions',
  '/admin/remove-user',
  '/admin/set-user-password',
  '/admin/has-permission',
];

/** Better Auth's two-factor, passkey and outside-sign-in management. Kept's own routes take
 * their place (auth/sign-in-security.ts): each confirms it's you first (auth/reauth.ts), and
 * refuses removing the last way in or turning off two-factor that a location asks for. The
 * two-factor ones go through `auth.api`, which `disabledPaths` doesn't reach. Over HTTP all of
 * these answer 404: with `allowPasswordless`, Better Auth would let a passwordless account's
 * session (however old) turn two-factor off or read the secret, its passkey list carries public
 * keys, and its unlink counts neither passkeys nor which providers are configured. */
export const SIGN_IN_MANAGEMENT_PATHS = [
  '/two-factor/enable',
  '/two-factor/disable',
  '/two-factor/generate-backup-codes',
  '/two-factor/get-totp-uri',
  '/passkey/list-user-passkeys',
  '/passkey/update-passkey',
  '/passkey/delete-passkey',
  // Kept's DELETE /api/v1/me/linked/:id instead: confirm-it's-you, and the last way in counted
  // under the account's row lock with passkeys and the providers configured now.
  '/unlink-account',
];

/** Better Auth endpoints Kept switches off. See the comment where it is used. */
export const DISABLED_AUTH_PATHS = [
  ...SIGN_IN_MANAGEMENT_PATHS,
  ...ADMIN_PLUGIN_PATHS,
  ...EMAIL_OTP_PATHS,
  // The magic link is consumed by Kept's POST /api/v1/auth/magic-link/verify (auth/http.ts), never
  // by this GET, which a mail scanner could follow (D176). The server-side call is unaffected.
  '/magic-link/verify',
  // Email changes go through Kept's own two-step flow (auth/email-change.ts): Better Auth's
  // confirms by GET with a replayable token and signs the clicker in.
  '/change-email',
  // Both expose session tokens to the page; the device list is GET /api/v1/me/sessions.
  '/list-sessions',
  '/revoke-session',
  // Kept's web app doesn't call these, and they'd sign out other devices without ending their
  // refresh tokens, which everything else that signs out other devices does (endRefreshTokens).
  '/revoke-other-sessions',
  '/revoke-sessions',
  // Public sign-up answers 422 USER_ALREADY_EXISTS for a taken address and writes rows per
  // request. People sign up through Kept's POST /api/v1/auth/sign-up (accounts/sign-up.ts),
  // which is closed unless sign-up is open or an invite comes with it, and answers the same for
  // a taken address as for a free one. The server-side call it makes is unaffected.
  '/sign-up/email',
  // Says which usernames exist (managed accounts' sign-in names, D47).
  '/is-username-available',
  // The jwt plugin's session JWT, a token a page script could read
  // (M6). OAuth's own token endpoint is /oauth2/token and stays.
  '/token',
  // Step 6 (security review T25, M1): the OAuth provider's client and consent management, for any
  // signed-in person. It would register a client with any redirect URI and name (DCR by another
  // door; a consent page naming "Claude" for someone else's app, D179). Connectors come in
  // through CIMD only; a person's grants are Kept's own Connections routes.
  '/oauth2/create-client',
  '/oauth2/get-client',
  '/oauth2/get-clients',
  '/oauth2/update-client',
  '/oauth2/client/rotate-secret',
  '/oauth2/delete-client',
  '/oauth2/get-consent',
  '/oauth2/get-consents',
  '/oauth2/update-consent',
  '/oauth2/delete-consent',
];

/** How recent a sign-in must be for Better Auth's sensitive endpoints (e.g. deleting the user):
 * 10 minutes, as Kept's own re-authentication (auth/email-change.ts). */
export const FRESH_SESSION_SECONDS = 600;

/**
 * How verification identifiers are stored (security review M3): SHA-256, base64url, so a read of
 * auth.verification yields no usable reset token. The part up to the first `:` stays readable
 * (`reset-password:<hash>`), so Kept can still find a user's pending resets by kind, e.g. to
 * retire them when the email changes (M2).
 */
export async function hashVerificationIdentifier(identifier: string): Promise<string> {
  const colon = identifier.indexOf(':');
  const prefix = colon >= 0 ? identifier.slice(0, colon + 1) : '';
  return prefix + createHash('sha256').update(identifier).digest('base64url');
}

/** A page of the web app that consumes a mailed token by POST (`/auth/confirm#token=…`). */
export function linkUrl(publicUrl: string, page: string, token: string): string {
  const url = new URL(page, publicUrl);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

/**
 * The Better Auth instance. Runs on its own kept_auth login with its tables in
 * schema `auth`, and issues UUIDv7 ids. Kept's own addition is the kept-security plugin: the
 * two-factor gate and the account + IP sign-in delays.
 *
 * `auth.handler` must only ever see requests whose headers came from `authRequestHeaders()`
 * (auth/client-ip.ts): that is where the client address is decided, from the socket and
 * KEPT_TRUSTED_PROXIES, and it is the only IP source Better Auth is told to read.
 */
export function createAuth(deps: AuthDeps) {
  const { pool, env, mail } = deps;
  const publicUrl = new URL(env.KEPT_PUBLIC_URL);
  const https = publicUrl.protocol === 'https:';
  const lifetime = sessionPolicy(env.KEPT_PUBLIC_URL, env.KEPT_HTTP_SIGN_IN_DAYS);
  // Step 6 (D125): OAuth connectors are on by themselves with an https public URL, their
  // client metadata fetched through the SSRF guard; `deps.oauth` overrides (tests, null = off).
  const oauth =
    deps.oauth !== undefined
      ? deps.oauth
      : https
        ? { publicUrl: env.KEPT_PUBLIC_URL, fetchClientMetadataResource: cimdFetch() }
        : null;
  const background = (what: 'mail' | 'user-created', work: () => Promise<void>) => {
    Promise.resolve()
      .then(work)
      .catch((err: unknown) => deps.onBackgroundError?.(err, what));
  };

  const notify = (user: { email: string }, event: SecurityEvent) => {
    if (isUndeliverableEmail(user.email)) return;
    background('mail', () => mail.sendSecurityNotice({ email: user.email, event }));
  };

  // #419: what the mail says is read here, in the background, never in the request: a failed
  // lookup or send reaches onBackgroundError and the sign-in has already been answered. Each code
  // signs in once, so a set of codes can cause as many of these mails as it has codes, and making
  // a new set needs a signed-in session and sends its own notice: no limiter of its own.
  const backupCodeUsed = (
    user: { id: string; email: string },
    used: { at: Date; userAgent: string | null },
  ) => {
    if (isUndeliverableEmail(user.email)) return;
    background('mail', async () => {
      // Decrypted only to be counted, as Settings does (auth/sign-in-security.ts).
      const viewed = await auth.api.viewBackupCodes({ body: { userId: user.id } });
      // Without the profile's zone the notice still goes out, in UTC.
      let timeZone: string | null = null;
      try {
        timeZone = (await deps.timeZoneOf?.(user.id)) ?? null;
      } catch {
        timeZone = null;
      }
      const { browser, os } = describeUserAgent(used.userAgent);
      await mail.sendBackupCodeUsed({
        email: user.email,
        at: used.at.toISOString(),
        timeZone: timeZone || 'UTC',
        browser,
        os,
        left: viewed.backupCodes.length,
      });
    });
  };

  // An outside identity (generic OIDC, Google) is on: its rules apply to every OAuth sign-in,
  // link and creation (auth/oidc.ts), whichever provider it comes through.
  const external = deps.oidc || deps.google ? (deps.oidc?.invites ?? deps.google?.invites) : null;
  /** The outside sign-ins this server offers now: an account linked to one of them has a way in. */
  const outsideProviders = [
    ...(deps.oidc ? [OIDC_PROVIDER_ID] : []),
    // Better Auth's provider id for Google (google.ts GOOGLE_PROVIDER_ID; google.ts imports
    // this file).
    ...(deps.google ? ['google'] : []),
  ];
  // Set exactly when mail is delivered (main.ts: mail.configured), so a link mailed to a verified
  // address is a way in.
  const waysIn = {
    outsideProviders,
    mailDelivered: deps.enrolmentNeedsVerifiedEmail ?? false,
  };

  // The gate looks sessions up through the finished instance; hooks run only after createAuth
  // returns, so the late binding is safe.
  let lookup: ((headers: Headers) => Promise<SessionLike | null>) | undefined;
  const lookupSession = (headers: Headers): Promise<SessionLike | null> => {
    if (!lookup) throw new Error('auth instance not initialised');
    return lookup(headers);
  };

  const extraAddresses = env.KEPT_EXTRA_ADDRESSES ?? [];
  const auth = betterAuth({
    appName: 'Kept',
    baseURL: env.KEPT_PUBLIC_URL,
    basePath: AUTH_BASE_PATH,
    // KEPT_PUBLIC_URL's origin always, and KEPT_EXTRA_ADDRESSES (D275), exact origins that hold no
    // wildcard (auth/addresses.ts: Better Auth reads `*` and `?` in one as a pattern). In the Home
    // Assistant app, for an ingress request, also Home Assistant's, which auth/http.ts
    // authHeaders() puts in INGRESS_ORIGIN_HEADER from req.ingress (D273), after removing any the
    // client sent: the extra addresses add to it, never replace it. Neither: not set at all.
    ...(deps.ingress || extraAddresses.length > 0
      ? {
          trustedOrigins: (request?: Request) => {
            const ingress = deps.ingress ? request?.headers.get(INGRESS_ORIGIN_HEADER) : null;
            return ingress ? [...extraAddresses, ingress] : [...extraAddresses];
          },
        }
      : {}),
    secret: env.KEPT_AUTH_SECRET,
    database: drizzleAdapter(drizzle(pool, { schema: betterAuthTables }), {
      provider: 'pg',
      schema: betterAuthTables,
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      // Links go to the web page, token in the fragment; the reset itself is a POST to
      // /reset-password. Managed accounts are reset by an admin code instead (D164).
      sendResetPassword: async ({ user, token }) => {
        if (isUndeliverableEmail(user.email)) return;
        const url = linkUrl(env.KEPT_PUBLIC_URL, '/auth/reset', token);
        background('mail', () => mail.sendPasswordReset({ email: user.email, url, token }));
      },
      revokeSessionsOnPasswordReset: true,
      // D197: a reset on an unverified address claims the account for the mailbox's owner.
      onPasswordReset: async ({ user }) => {
        // Sessions end by revokeSessionsOnPasswordReset; connectors' refresh tokens outlive
        // them, so they end here (#411). Kept's grant rows stay, the connector signs in again.
        await endRefreshTokens(pool, user.id);
        if (!user.emailVerified && !isUndeliverableEmail(user.email)) {
          await claimUnverifiedAccount(pool, user.id, null, deps.revokeTokensOnClaim);
          notify(user, 'unverified-account-reset');
          return;
        }
        notify(user, 'password-changed');
      },
    },
    verification: { storeIdentifier: { hash: hashVerificationIdentifier } },
    // D176: an external identity is linked only explicitly, never on a matching
    // email, and a sign-in never writes the IdP's tokens back (auth/oidc.ts).
    account: ACCOUNT_OPTIONS,
    // The provisioning gate for OIDC and Google: verified, deliverable email; a new user only by
    // invite, or OIDC's autoprovision (D127, D176). Set only with one of them, so no other flow
    // meets it.
    ...(external
      ? {
          user: {
            validateUserInfo: externalIdentityPolicy(deps.oidc?.config ?? null, external),
          },
        }
      : {}),
    // 1.2 (D226): Google, Better Auth's own provider; "select_account" so a shared browser
    // never signs the wrong Google account in silently.
    ...(deps.google
      ? {
          socialProviders: {
            google: {
              clientId: deps.google.clientId,
              clientSecret: deps.google.clientSecret,
              prompt: 'select_account' as const,
            },
          },
        }
      : {}),
    session: {
      expiresIn: lifetime.expiresIn,
      ...(lifetime.updateAge === null
        ? { disableSessionRefresh: true }
        : { updateAge: lifetime.updateAge }),
      // Measured from the row's created_at, which a renewal doesn't touch: a sign-in kept alive
      // for days is still not a recent one.
      freshAge: FRESH_SESSION_SECONDS,
    },
    databaseHooks: {
      // The IdP's access, refresh and id tokens are never stored (auth/oidc.ts).
      ...(external ? { account: DROP_IDP_TOKENS } : {}),
      user: {
        create: {
          // After the auth transaction commits (Better Auth queues it), so the kept_app
          // transaction sees the user row.
          after: async (user, context) => {
            const created = deps.onUserCreated;
            if (!created) return;
            try {
              await created({ id: user.id, email: user.email }, context?.headers);
            } catch (err) {
              deps.onBackgroundError?.(err, 'user-created');
            }
          },
        },
      },
    },
    advanced: {
      // Secure cookies (and the __Secure- prefix) exactly when the public URL is https (D181).
      useSecureCookies: https,
      database: { generateId: () => uuidv7() },
      // One single-value header that Kept's request conversion always sets from the socket
      // (auth/client-ip.ts). Better Auth's own `trustedProxies` is deliberately not used: it
      // walks X-Forwarded-For without knowing the socket, so a client connecting directly could
      // still pick its address. The proxy walk happens before the header is set.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      ...(deps.originCheck !== undefined ? { disableOriginCheck: !deps.originCheck } : {}),
    },
    rateLimit: {
      enabled: deps.rateLimitEnabled ?? true,
      // Shared by every replica through auth.rate_limit. Keyed on IP + path.
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        // Sign-in attempts 5/min per IP.
        '/sign-in/*': { window: 60, max: 5 },
      },
    },
    // Kept's instance admin is its own `instance_admins` table; the admin plugin is here only for
    // ban and session revocation; none of its endpoints is served (ADMIN_PLUGIN_PATHS).
    // An emailed OTP is not a second factor in Kept (D176; Phase B review, item 6), so its two
    // endpoints are off rather than merely ignored by the gate. The rest: DISABLED_AUTH_PATHS.
    // disabledPaths applies to HTTP requests through `auth.handler` only, not to `auth.api.*`.
    disabledPaths: DISABLED_AUTH_PATHS,
    telemetry: { enabled: false },
    plugins: [
      // Passwordless accounts (passkey, email link, Google) can turn on the authenticator app too.
      // Better Auth then asks such an account for nothing; Kept's routes ask it to confirm it's
      // you first, and Better Auth's own routes for it are off over HTTP
      // (SIGN_IN_MANAGEMENT_PATHS). An account with a password still gives it to Better Auth.
      twoFactor({ issuer: 'Kept', allowPasswordless: true }),
      passkey({
        rpName: 'Kept',
        rpID: publicUrl.hostname,
        origin: publicUrl.origin,
        // Kept's passkey sign-in names no account, so the credential must be discoverable; and
        // every passkey Kept adds verified its user (Face ID, a fingerprint, a PIN), so any of
        // them can stand in for two-factor where a location asks for it.
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        registration: {
          // The browser was asked for user verification; the server checks it happened.
          afterVerification: ({ verification }) => {
            if (!verification.registrationInfo?.userVerified) {
              throw new APIError('BAD_REQUEST', {
                message: 'Add a passkey that unlocks with Face ID, a fingerprint or a PIN.',
                code: 'USER_VERIFICATION_REQUIRED',
              });
            }
          },
        },
        authentication: {
          // Better Auth verifies with requireUserVerification: false; record whether UV
          // happened so a passkey with UV can count as two factors.
          afterVerification: ({ ctx, verification }) => {
            rememberPasskeyVerification(ctx.context, verification.authenticationInfo.userVerified);
          },
        },
      }),
      magicLink({
        // Kept has no open sign-up: magic links sign existing accounts in (D127).
        disableSignUp: true,
        expiresIn: MAGIC_LINK_SECONDS,
        // Only a hash of the token is stored, so a read of auth.verification can't sign in.
        storeToken: 'hashed',
        sendMagicLink: async ({ email, token }, ctx) => {
          // Managed accounts' synthetic addresses are never mailed (D47, D93, D176).
          if (isUndeliverableEmail(email)) {
            throw new APIError('BAD_REQUEST', {
              message: 'This account signs in with a username.',
              code: 'EMAIL_UNDELIVERABLE',
            });
          }
          // An address with no account gets nothing, and the same answer: the lookup runs either
          // way and the mail goes out in the background, so neither the body nor the timing
          // says which addresses have accounts.
          const found = await ctx?.context.internalAdapter.findUserByEmail(email);
          // D392 (#558): asked for from a session of this very account, the link is bound to it.
          // Done before `found` decides, so a signed-in caller's timing doesn't tell whether an
          // address has an account.
          if (ctx) {
            await bindLinkToSession(
              ctx,
              { pool, getSession: lookupSession },
              { email, token, expiresInSeconds: MAGIC_LINK_SECONDS },
            );
          }
          if (!found) return;
          // Better Auth's own `url` points at its GET verify endpoint; Kept's page POSTs instead.
          const url = linkUrl(env.KEPT_PUBLIC_URL, '/auth/confirm', token);
          background('mail', () => mail.sendMagicLink({ email, url, token }));
        },
      }),
      username(),
      admin(),
      // Generic OIDC, its endpoints from boot-time discovery through
      // the SSRF guard.
      ...(deps.oidc ? [genericOAuth({ config: [deps.oidc.provider] })] : []),
      // Link and unlink freshness and the invite in the OAuth state, for OIDC and Google alike.
      ...(external ? [keptOidc({ findInvite: external.find })] : []),
      // The OAuth provider for MCP connectors, with CIMD (oauth/plugin.ts).
      ...(oauth ? oauthPlugins(oauth) : []),
      keptSecurity({
        pool,
        notify,
        backupCodeUsed,
        enrolmentNeedsVerifiedEmail: deps.enrolmentNeedsVerifiedEmail ?? false,
        ...(deps.revokeTokensOnClaim ? { revokeTokensOnClaim: deps.revokeTokensOnClaim } : {}),
        getSession: lookupSession,
      }),
    ],
  });

  lookup = async (headers) =>
    (await auth.api.getSession({ headers, query: { disableRefresh: true } })) as SessionLike | null;

  // Kept's own sign-in routes (auth/sign-in-security.ts) tell the owner through the same mail.
  return Object.assign(auth, {
    securityNotice: (user: { email: string }, event: SecurityEvent) => notify(user, event),
    /** What counts as a way in (auth/sign-in-security.ts). */
    waysIn,
  });
}

export type Auth = ReturnType<typeof createAuth>;
