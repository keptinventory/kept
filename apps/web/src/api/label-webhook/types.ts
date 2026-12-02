/**
 * The label webhook's types (kept#624), as `apps/server/src/label-webhook/routes.ts` answers them.
 * The secret is write-only: sent in a PUT, never answered (`hasSecret` says whether one is saved).
 */

/**
 * What the receiver's delivery code means (`reason` on a 502, `error` on a test): today
 * `timeout`, `network`, `private_address`, `redirect_refused` or `http_<status>`. A plain string
 * because the server may add reasons; unknown ones still carry a `hint`.
 */
export type LabelWebhookReason = string;

/** GET /api/v1/locations/:id/label-webhook → `{webhook}` (owners and admins; never a secret). */
export type LabelWebhook = {
  url: string;
  headerName: string | null;
  params: Record<string, string>;
  hasSecret: boolean;
  updatedAt: string;
};

export type LabelWebhookResponse = { webhook: LabelWebhook | null };

/**
 * PUT body. Send every field, always: a left-out `headerName` or `params` is saved as empty (a
 * replacement, not a merge). `secret`: an empty string keeps the saved one, `null` clears it,
 * text replaces it. A changed `url` or `headerName` without a new secret drops the saved one:
 * the form shows "enter the secret again" for that case.
 */
export type LabelWebhookInput = {
  url: string;
  headerName?: string | null;
  secret?: string | null;
  params?: Record<string, string> | null;
};

/** GET …/label-webhook/status → every member; no address, no header name. */
export type LabelWebhookStatus = { configured: boolean };

/** POST …/label-webhook/test → a sample label sent now. */
export type LabelWebhookTestResult = { ok: boolean; status?: number; error?: string };

export type LabelTarget = { kind: 'thing' | 'place'; id: string };

/** POST …/label-webhook/print body. */
export type PrintLabelBody = { target: LabelTarget; copies?: number };

/** The 200: the receiver took the label. `auditRecorded: false` when only the audit row failed. */
export type PrintResult = { ok: true; status: number; auditRecorded?: false };

/**
 * The fields of a 502 `webhook_failed` (an `ApiError`'s `details`): `reason` says what went
 * wrong (the field is `reason`, not `error`), `status` is the receiver's HTTP status when it
 * answered. The person-facing sentence is the error's `hint`.
 */
export type PrintFailureDetails = { reason: LabelWebhookReason; status?: number };
