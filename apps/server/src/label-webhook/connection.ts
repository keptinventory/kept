import type pg from 'pg';
import type { Sealed } from '../crypto/envelope.js';
import type { SecretKeys } from '../crypto/keyring.js';
import { withSystem } from '../db/scope.js';
import {
  type LabelWebhookConfig,
  openLabelWebhookConfig,
  resolveLabelWebhookTarget,
} from './config.js';

/**
 * A location's label webhook, opened. kept_app never reads the sealed config, so this reads as
 * kept_system: the caller has passed kept_app's own checks first. `url` and `headerName` come
 * from the sealed copy, after checking the plain columns still agree with it (otherwise
 * LabelWebhookTargetMismatch). `keys` is asked only when there is a webhook to open.
 */
export async function openLabelWebhook(
  system: pg.Pool,
  keys: () => SecretKeys,
  locationId: string,
): Promise<{
  id: string;
  url: string;
  headerName: string | null;
  config: LabelWebhookConfig;
} | null> {
  const row = await withSystem(system, async (_tx, c) => {
    const { rows } = await c.query<{
      id: string;
      url: string;
      header_name: string | null;
      config_ciphertext: Sealed;
    }>('SELECT id, url, header_name, config_ciphertext FROM kept.label_webhook_config($1)', [
      locationId,
    ]);
    return rows[0] ?? null;
  });
  if (!row) return null;
  // A `kept admin rotate-key` made while this process runs re-wraps the row to a version this
  // process's ring may not hold yet: re-read the key file once, as the other sealed values do.
  // (A damaged value has no usable `kv`: it falls through to open(), which says so.)
  const kv = (row.config_ciphertext as Sealed | null)?.kv;
  if (typeof kv === 'number' && !keys().get().keyring.has(kv)) await keys().refresh();
  const config = openLabelWebhookConfig(keys().get().keyring, row.id, row.config_ciphertext);
  const target = resolveLabelWebhookTarget({ url: row.url, headerName: row.header_name }, config);
  return { id: row.id, ...target, config };
}
