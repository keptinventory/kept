import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, mutable } from './common.js';
import { locations } from './tenancy.js';

// Print label to a webhook (1.14.13, kept#624): a location's one webhook that receives a label's
// data when someone prints it. Only the URL is required; the header name is optional. The
// sealed `config_ciphertext` (table 'label_webhooks', row id, field 'config'; key version in
// `key_version`, so rotate-key finds it) holds the secret and the print parameters and, from the
// sending code on, a bound copy of url and header_name; the clear `url` and `header_name` are for
// the settings page only. kept_app never reads the sealed config: the server opens it through
// kept.label_webhook_config() after checking the caller's access. A trigger refuses a changed
// url or header_name unless the sealed config changes in the same update, so a stored secret
// cannot be pointed at another target without being replaced. Row-level security, the trigger and
// the two doors are in the custom migrations that follow; see src/label-webhook/rls.test.ts.

/** One per location: where a printed label's data is sent, and who set it up. */
export const labelWebhooks = pgTable(
  'label_webhooks',
  {
    id: id(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    /** The receiver's address as saved. */
    url: text('url').notNull(),
    /** The header that carries the secret, when one is set; null sends no auth header. */
    headerName: text('header_name'),
    configCiphertext: jsonb('config_ciphertext').notNull(),
    keyVersion: integer('key_version').notNull(),
    createdBy: uuid('created_by').notNull(),
    ...mutable(),
  },
  (t) => [
    unique('label_webhooks_location_uq').on(t.locationId),
    check('label_webhooks_url_chk', sql`char_length(url) BETWEEN 1 AND 500`),
    check('label_webhooks_url_scheme_chk', sql`url ~ '^https?://'`),
    check(
      'label_webhooks_header_name_chk',
      sql`header_name IS NULL OR char_length(header_name) BETWEEN 1 AND 100`,
    ),
    check('label_webhooks_key_version_chk', sql`key_version >= 1`),
  ],
);
