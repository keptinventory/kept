import type { LightMyRequestResponse } from 'fastify';
import type { AuthDeps } from '../src/auth/auth.js';
import type { Pools } from '../src/db/pools.js';
import { buildApp, type KeptApp } from '../src/http/app.js';
import type { Mail } from '../src/mail/mailer.js';
import { cookieHeader, PUBLIC_URL, type TestAuth, testAuth } from './auth.js';
import type { TestDb } from './db.js';

// The whole HTTP app with Better Auth mounted, on the worker's database, for tests that go
// through the front door (app.inject) the way a browser would.

export type TestApp = {
  app: KeptApp;
  auth: TestAuth;
  /** Kept's own mail (email change), in order. Better Auth's is on `auth.mails` / `auth.resets`. */
  mail: Mail[];
  publicUrl: string;
};

export type TestAppOptions = {
  publicUrl?: string;
  rateLimitEnabled?: boolean;
  /** Better Auth's own Origin check, as in production (Better Auth turns it off under tests). */
  authOriginCheck?: boolean;
  /** The key personal tokens are HMAC'd with; random when omitted. */
  tokenKey?: Buffer;
  onScope?: Parameters<typeof buildApp>[0]['onScope'];
  onUserCreated?: AuthDeps['onUserCreated'];
  jobs?: Parameters<typeof buildApp>[0]['jobs'];
  jobAdmin?: Parameters<typeof buildApp>[0]['jobAdmin'];
  /** Whether mail goes out: the status page says so, and the verified-address enrolment gate applies. */
  mailConfigured?: boolean;
  /** Whether a backup target is set, for the status page's backup line. */
  backupConfigured?: boolean;
  isSignupOpen?: Parameters<typeof buildApp>[0]['isSignupOpen'];
  /** KEPT_SIGNUP_OPEN, as the environment would set it. */
  signupOpenEnv?: boolean;
  /** Adds routes before the app is readied. */
  routes?: (app: KeptApp) => void | Promise<void>;
  /** Sees every route as it is added (the route-catalogue test). */
  onRoute?: Parameters<typeof buildApp>[0]['onRoute'];
  /** File storage for the file routes; omitted, they answer 503. */
  files?: Parameters<typeof buildApp>[0]['files'];
  /** The keyring for the secret routes; omitted, they answer 503. */
  secretKeys?: Parameters<typeof buildApp>[0]['secretKeys'];
  /** 1.4: a fake mailbox for the mailbox routes; omitted, they would reach for imapflow. */
  mailSource?: Parameters<typeof buildApp>[0]['mailSource'];
  /** kept#624: a short limit for a label webhook's receiver, for the timeout tests. */
  labelWebhookTimeoutMs?: number;
  /** kept#624: the DNS lookup for a saved label-webhook address, for the race tests. */
  labelWebhookResolve?: Parameters<typeof buildApp>[0]['labelWebhookResolve'];
  /** Step 3's AI layer (ai/routes.ts AiDeps); omitted, the AI routes answer as with no layer. */
  ai?: Parameters<typeof buildApp>[0]['ai'];
  /** A pino logger (http/logger.ts createLogger) to capture what the app logs; default silent. */
  logger?: Parameters<typeof buildApp>[0]['logger'];
  /** Web push's setup and the test transports (notify/). */
  notify?: Parameters<typeof buildApp>[0]['notify'];
  /** The OAuth provider for MCP connectors (oauth/plugin.ts); off when omitted. */
  oauth?: AuthDeps['oauth'];
  /** Google sign-in, configured as KEPT_GOOGLE_CLIENT_ID and _SECRET would. */
  google?: AuthDeps['google'];
  /** The built web bundle to serve (http/web.ts loadWebBundle); omitted, the API only. */
  web?: Parameters<typeof buildApp>[0]['web'];
  /** KEPT_HA=1: the Home Assistant app's mode (D272, D273). */
  appMode?: boolean;
  /** KEPT_HA_TRUST_GROUPS=1: the Supervisor sets X-Remote-User-Groups itself (≥ 2026.10.4). */
  haTrustGroups?: boolean;
  /** #376: the open requests to link the Kept integration (used with appMode only). */
  homeAssistantLinks?: Parameters<typeof buildApp>[0]['homeAssistantLinks'];
  /** KEPT_TRUSTED_PROXIES; default none. */
  trustedProxies?: readonly string[];
  /** KEPT_HTTP_SIGN_IN_DAYS; default unset. */
  httpSignInDays?: number;
  /** KEPT_EXTRA_ADDRESSES, as loadEnv leaves it; default none. */
  extraAddresses?: readonly string[];
};

export async function testApp(db: TestDb, opts: TestAppOptions = {}): Promise<TestApp> {
  const publicUrl = opts.publicUrl ?? PUBLIC_URL;
  const httpSignInDays =
    opts.httpSignInDays !== undefined ? { KEPT_HTTP_SIGN_IN_DAYS: opts.httpSignInDays } : {};
  const extraAddresses = opts.extraAddresses ? { KEPT_EXTRA_ADDRESSES: opts.extraAddresses } : {};
  const auth = testAuth(db, {
    env: { KEPT_PUBLIC_URL: publicUrl, ...httpSignInDays, ...extraAddresses } as AuthDeps['env'],
    ...(opts.rateLimitEnabled !== undefined ? { rateLimitEnabled: opts.rateLimitEnabled } : {}),
    ...(opts.authOriginCheck !== undefined ? { originCheck: opts.authOriginCheck } : {}),
    ...(opts.onUserCreated ? { onUserCreated: opts.onUserCreated } : {}),
    ...(opts.mailConfigured ? { enrolmentNeedsVerifiedEmail: true } : {}),
    ...(opts.oauth ? { oauth: opts.oauth } : {}),
    ...(opts.google ? { google: opts.google } : {}),
    ...(opts.appMode ? { ingress: true } : {}),
  });
  const mail: Mail[] = [];
  const app = await buildApp({
    env: {
      KEPT_PUBLIC_URL: publicUrl,
      KEPT_TRUSTED_PROXIES: opts.trustedProxies ?? [],
      ...httpSignInDays,
      ...extraAddresses,
      ...(opts.appMode ? { KEPT_HA: true } : {}),
      ...(opts.haTrustGroups ? { KEPT_HA_TRUST_GROUPS: true } : {}),
      ...(opts.signupOpenEnv !== undefined ? { KEPT_SIGNUP_OPEN: opts.signupOpenEnv } : {}),
    },
    pools: db.pools as Pools,
    auth,
    mailer: {
      send: async (m) => {
        mail.push(m);
      },
    },
    ...(opts.onScope ? { onScope: opts.onScope } : {}),
    ...(opts.jobs ? { jobs: opts.jobs } : {}),
    ...(opts.jobAdmin ? { jobAdmin: opts.jobAdmin } : {}),
    ...(opts.mailConfigured !== undefined ? { mailConfigured: opts.mailConfigured } : {}),
    ...(opts.backupConfigured !== undefined ? { backupConfigured: opts.backupConfigured } : {}),
    ...(opts.isSignupOpen ? { isSignupOpen: opts.isSignupOpen } : {}),
    ...(opts.onRoute ? { onRoute: opts.onRoute } : {}),
    ...(opts.files ? { files: opts.files } : {}),
    ...(opts.secretKeys ? { secretKeys: opts.secretKeys } : {}),
    ...(opts.mailSource ? { mailSource: opts.mailSource } : {}),
    ...(opts.labelWebhookTimeoutMs ? { labelWebhookTimeoutMs: opts.labelWebhookTimeoutMs } : {}),
    ...(opts.labelWebhookResolve ? { labelWebhookResolve: opts.labelWebhookResolve } : {}),
    ...(opts.logger ? { logger: opts.logger } : {}),
    ...(opts.ai ? { ai: opts.ai } : {}),
    ...(opts.notify ? { notify: opts.notify } : {}),
    ...(opts.tokenKey ? { tokenKey: opts.tokenKey } : {}),
    ...(opts.web ? { web: opts.web } : {}),
    ...(opts.homeAssistantLinks ? { homeAssistantLinks: opts.homeAssistantLinks } : {}),
  });
  await opts.routes?.(app);
  await app.ready();
  return { app, auth, mail, publicUrl };
}

/** The Set-Cookie lines of an injected response. */
export function setCookies(res: LightMyRequestResponse): string[] {
  const raw = res.headers['set-cookie'];
  if (raw === undefined) return [];
  return Array.isArray(raw) ? raw : [raw];
}

/** The Cookie header a browser would send after this response. */
export function jar(res: LightMyRequestResponse, previous = ''): string {
  const headers = new Headers();
  for (const line of setCookies(res)) headers.append('set-cookie', line);
  return cookieHeader(headers, previous);
}

/** The #fragment token of a mailed link. */
export function fragmentToken(url: string): string {
  return new URLSearchParams(new URL(url).hash.slice(1)).get('token') ?? '';
}
