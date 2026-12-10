/**
 * The Kept instances the e2e run starts (e2e/serve.mjs), one per purpose so no test sees
 * another's data: each project gets a fresh, never-set-up instance of its own for the flow
 * (first-run setup happens once per instance) and a seeded one for the sign-in tests.
 *
 * Ports sit away from 8080, the port `node dist/main.js` and the dev server use, so a running dev
 * server doesn't collide with an e2e run.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Instance = { name: string; port: number; seed: boolean };

export const INSTANCES = {
  phone: { name: 'flow-phone', port: 8181, seed: false },
  desktop: { name: 'flow-desktop', port: 8182, seed: false },
  seedPhone: { name: 'seed-phone', port: 8183, seed: true },
  seedDesktop: { name: 'seed-desktop', port: 8184, seed: true },
  // Step 2's flows (e2e/step2.spec.ts) write to the inventory: a seeded instance of their own.
  step2Phone: { name: 'inventory-phone', port: 8185, seed: true },
  step2Desktop: { name: 'inventory-desktop', port: 8186, seed: true },
  // The UI audit's axe pass and keyboard walk (e2e/audit.spec.ts): a capture and a label print.
  auditPhone: { name: 'audit-phone', port: 8193, seed: true },
  auditDesktop: { name: 'audit-desktop', port: 8194, seed: true },
  // Step 4's household journeys (e2e/step4.spec.ts): lending, schedules, documents, incidents
  // and the notification centre, on a seeded instance of their own.
  household: { name: 'household', port: 8188, seed: true },
  // The guided tour (e2e/tour.spec.ts): where it stopped is per person on the server, so a
  // seeded instance of its own, one person per project.
  tour: { name: 'tour', port: 8190, seed: true },
  // The spreadsheet view (e2e/sheet.spec.ts) edits and moves things: a seeded instance of
  // its own, so no other spec sees its changes.
  sheet: { name: 'sheet', port: 8198, seed: true },
  // Moving mode (e2e/moving.spec.ts) moves boxes between the seed's Garage and Home: a
  // seeded instance of its own, so no other spec sees its changes.
  moving: { name: 'moving', port: 8199, seed: true },
  // Labels printed from long names (e2e/labels-print.spec.ts): the print PDF read back, the
  // preview against the print, "Printed OK?" and the duplicate-sheet offer, on a seeded instance
  // of its own.
  labels: { name: 'labels', port: 8202, seed: true },
  // Printing a label to the webhook (e2e/label-webhook.spec.ts, kept#624): each project makes a
  // location of its own and a receiver of its own on 127.0.0.1; the spec lets the instance reach
  // private addresses (`ssrf_allow_private`) first, on a seeded instance of its own.
  labelWebhook: { name: 'label-webhook', port: 8205, seed: true },
  // Moving a room in the map's Arrange (e2e/map-arrange.spec.ts, #301): each project arranges a
  // location it makes, on a seeded instance of its own.
  map: { name: 'map', port: 8204, seed: true },
} as const satisfies Record<string, Instance>;

/**
 * Step 5's vehicle journeys (e2e/step5.spec.ts): seeded with `households`, every AI call answered
 * by the mock (the service invoice's lines, e2e/fixtures/mock-answers.json), as the capture
 * instance is. Its key for KEPT_E2E_INSTANCES is `vehicles`.
 */
export const VEHICLES_INSTANCE: Instance & { aiMock: true } = {
  name: 'vehicles',
  port: 8189,
  seed: true,
  aiMock: true,
};

/**
 * Steps 6–8's journeys run behind HTTPS (serve.mjs `--https`: a TLS proxy with a self-signed
 * certificate made for the run), because token creation, an export with secrets, revealing a
 * secret and the backup settings are refused over plain http. Their contexts take
 * `ignoreHTTPSErrors`. Keys for KEPT_E2E_INSTANCES: `assistant`, `portability`, `operations`.
 */
export type TlsInstance = Instance & { https: true; aiMock?: boolean; owner?: boolean };

/** Step 6 (e2e/step6.spec.ts): the assistant on the mock's scripted cases, tokens and /mcp. */
export const ASSISTANT_INSTANCE: TlsInstance = {
  name: 'assistant',
  port: 8195,
  seed: true,
  aiMock: true,
  https: true,
};

/** Step 7 (e2e/step7.spec.ts): the Homebox and Kept imports, the export, consumables. */
export const PORTABILITY_INSTANCE: TlsInstance = {
  name: 'portability',
  port: 8196,
  seed: true,
  https: true,
};

/** A Homebox 0.27 upgrade imported end to end (e2e/homebox-boxes.spec.ts), each project into a
 * new location of its own. Key for KEPT_E2E_INSTANCES: `homebox`. */
export const HOMEBOX_INSTANCE: TlsInstance = {
  name: 'homebox',
  port: 8203,
  seed: true,
  https: true,
};

/** Step 8 (e2e/step8.spec.ts): Admin → Backups (with the owner login a run needs), the app lock. */
export const OPERATIONS_INSTANCE: TlsInstance = {
  name: 'operations',
  port: 8197,
  seed: true,
  https: true,
  owner: true,
};

/**
 * Settings → Sign-in and security (e2e/sign-in-security.spec.ts): passkeys through Chromium's
 * virtual authenticator and the authenticator app, on the `households` seed. Its server believes
 * `X-Forwarded-For` from this machine (serve.mjs `--trust-proxy`), so each journey's sign-ins
 * come from an address of their own and Better Auth's per-address sign-in limit (5 a minute)
 * doesn't run out between journeys. Key for KEPT_E2E_INSTANCES: `signIn`.
 */
export const SIGN_IN_INSTANCE: Instance & { trustProxy: true } = {
  name: 'sign-in',
  port: 8200,
  seed: true,
  trustProxy: true,
};

/**
 * Sign-in changes seen from outside (e2e/sign-in-changes.spec.ts): other devices signed out, the
 * security notices in the mail, unlinking an outside sign-in, a location that asks for
 * two-factor. Its server mails through the dev Mailpit (compose.dev.yaml, SMTP 1025, API 8025;
 * serve.mjs `--mail`), and offers Google sign-in with made-up client credentials (`--google`): no
 * Google request is ever made, unlinking needs none. Key for KEPT_E2E_INSTANCES: `signInMail`.
 */
export const SIGN_IN_MAIL_INSTANCE: Instance & {
  trustProxy: true;
  mail: true;
  google: true;
} = {
  name: 'sign-in-mail',
  port: 8201,
  seed: true,
  trustProxy: true,
  mail: true,
  google: true,
};

/**
 * Kept on a home network over plain HTTP (e2e/insecure.spec.ts, the `insecure` project): its
 * public URL is http://kept.lan:8213, which the browser maps to 127.0.0.1
 * (`--host-resolver-rules`), so the page is not a secure context: no `crypto.subtle`, no
 * `navigator.clipboard`, no service worker. Uploads and Copy must work there all the same, and
 * the same Kept opened at http://127.0.0.1:8213 must say which address it is set up for. Seeded
 * with `households`. Key for KEPT_E2E_INSTANCES: `lan`.
 */
export const LAN_INSTANCE: Instance & { publicHost: string } = {
  name: 'lan',
  port: 8213,
  seed: true,
  publicHost: 'kept.lan',
};

/**
 * `lan` with longer sign-ins over plain HTTP on (e2e/http-sign-in.spec.ts, its own project):
 * KEPT_HTTP_SIGN_IN_DAYS=7 at http://kept.lan:8214, not a secure context. It mails through the dev
 * Mailpit for the sign-in link, and believes X-Forwarded-For so each sign-in has an address of its
 * own. Key for KEPT_E2E_INSTANCES: `lanWeek`.
 */
export const LAN_WEEK_INSTANCE: Instance & {
  publicHost: string;
  trustProxy: true;
  mail: true;
  httpSignInDays: number;
} = {
  name: 'lan-week',
  port: 8214,
  seed: true,
  publicHost: 'kept.lan',
  trustProxy: true,
  mail: true,
  httpSignInDays: 7,
};

/**
 * The other three rows of e2e/http-sign-in.spec.ts, each on an instance of its own. That spec signs
 * the seed's admin in at both sizes and edits his newest session row, so on a shared instance it
 * spends another spec's sign-in limit (5 for an address and path, counted until 60 s pass with none)
 * and could expire its session. They believe X-Forwarded-For, so a retry or --repeat-each signs in
 * from new addresses and doesn't spend its own limit. Keys for KEPT_E2E_INSTANCES: `lanOff`,
 * `httpsOff`, `httpsWeek`.
 */
export const LAN_OFF_INSTANCE: Instance & { publicHost: string; trustProxy: true } = {
  name: 'lan-off',
  port: 8215,
  seed: true,
  publicHost: 'kept.lan',
  trustProxy: true,
};
export const HTTPS_OFF_INSTANCE: TlsInstance & { trustProxy: true } = {
  name: 'https-off',
  port: 8216,
  seed: true,
  https: true,
  trustProxy: true,
};
/** KEPT_HTTP_SIGN_IN_DAYS does nothing over https; the spec holds this instance to that. */
export const HTTPS_WEEK_INSTANCE: TlsInstance & { httpSignInDays: number; trustProxy: true } = {
  name: 'https-week',
  port: 8217,
  seed: true,
  https: true,
  httpSignInDays: 7,
  trustProxy: true,
};

/**
 * One Kept on several addresses (e2e/extra-addresses.spec.ts, its own project): the main one is
 * http://kept.lan:8218, not a secure context. Listed in KEPT_EXTRA_ADDRESSES: http://kept-ts.lan:8218,
 * likewise, and http://kept-ts.localhost:8218, which browsers count as secure, so passkeys would be
 * on offer there. It mails through the dev Mailpit, believes X-Forwarded-For and has sign-ins of a
 * week. Key for KEPT_E2E_INSTANCES: `lanExtra`.
 */
export const LAN_EXTRA_INSTANCE: Instance & {
  publicHost: string;
  trustProxy: true;
  mail: true;
  httpSignInDays: number;
  extraAddresses: string;
} = {
  name: 'lan-extra',
  port: 8218,
  seed: true,
  publicHost: 'kept.lan',
  trustProxy: true,
  mail: true,
  httpSignInDays: 7,
  extraAddresses: 'http://kept-ts.lan:8218,http://kept-ts.localhost:8218',
};

export const urlOf = (i: Instance & { https?: boolean }) =>
  `${i.https ? 'https' : 'http'}://localhost:${i.port}`;

/** Where serve.mjs keeps an instance's config, data and log: the repo's gitignored .tmp/. */
export const stateDirOf = (i: Instance) =>
  fileURLToPath(new URL(`../../../.tmp/e2e/${i.name}/`, import.meta.url));

/** The setup code the instance printed on first boot (`KEPT SETUP CODE: XXX-XXX`). */
export function printedSetupCode(i: Instance): string {
  const log = readFileSync(`${stateDirOf(i)}server.log`, 'utf8');
  const codes = [...log.matchAll(/^KEPT SETUP CODE: (\S+)$/gm)].map((m) => m[1]);
  if (codes.length !== 1 || !codes[0]) {
    throw new Error(`${i.name}: expected one setup code line in its log, found ${codes.length}`);
  }
  return codes[0];
}
