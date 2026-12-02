import { sql } from 'drizzle-orm';
import {
  char,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, mutable, textEnum, tstz } from './common.js';
import { locations, ownerAccounts } from './tenancy.js';
import { shortIds } from './things.js';

// Label batches (D44, D97, D137, D175, D185). One print job: which codes, on
// which stock, from which cell. Row-level security, the blank-label cap, blank claims and
// duplicate merges are in the custom migration that follows (0042); see src/db/labels.test.ts
// and src/db/merge-things.test.ts.

export const LABEL_BATCH_KINDS = ['things', 'places', 'blank'] as const;
const batchKind = textEnum('kind', LABEL_BATCH_KINDS);

export const labelBatches = pgTable(
  'label_batches',
  {
    id: id(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    kind: batchKind.col().notNull(),
    /** A `LABEL_STOCKS` key (@kept/shared label-stocks.ts). */
    stock: text('stock').notNull(),
    startCell: integer('start_cell').notNull().default(1),
    codeCount: integer('code_count').notNull(),
    createdBy: uuid('created_by').notNull(),
    /** "Printed OK?" answered yes. */
    printedConfirmedAt: tstz('printed_confirmed_at'),
    /** Set aside from the labels screen without printing it ("Not printed"); a later "Printed
     * OK?" clears it. */
    dismissedAt: tstz('dismissed_at'),
    ...mutable(),
  },
  (t) => [
    batchKind.check('label_batches'),
    unique('label_batches_location_id_uq').on(t.locationId, t.id),
    check('label_batches_stock_chk', sql`stock ~ '^[a-z0-9_]{1,40}$'`),
    check('label_batches_start_cell_chk', sql`start_cell BETWEEN 1 AND 200`),
    check('label_batches_code_count_chk', sql`code_count BETWEEN 1 AND 1000`),
    index('label_batches_location_idx').on(t.locationId, t.createdAt),
  ],
);

/** The codes of a batch, in print order. Short IDs are never deleted, so neither side cascades
 * from the code. Never updated. */
export const labelBatchCodes = pgTable(
  'label_batch_codes',
  {
    batchId: uuid('batch_id').notNull(),
    locationId: uuid('location_id').notNull(),
    code: char('code', { length: 6 })
      .notNull()
      .references(() => shortIds.code, { onDelete: 'no action' }),
    sort: integer('sort').notNull(),
  },
  (t) => [
    primaryKey({ name: 'label_batch_codes_pk', columns: [t.batchId, t.code] }),
    foreignKey({
      name: 'label_batch_codes_batch_fk',
      columns: [t.locationId, t.batchId],
      foreignColumns: [labelBatches.locationId, labelBatches.id],
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    index('label_batch_codes_code_idx').on(t.code),
  ],
);

// Sheet templates and printer profiles (#389). Both belong to an owner account, like its other
// registries: a household's sheets and its printer serve every location it has. A batch names a
// template by its stock key, `custom_<id without hyphens>` (@kept/shared label-templates.ts); a
// printer profile is chosen when printing and never stored on the batch. Row-level security and
// the column grants are in the custom migration that follows (0184). Lengths are millimetres.

const mmIn = (col: string, min: number, max: number) =>
  sql.raw(`${col} >= ${min} AND ${col} <= ${max}`);

export const labelTemplates = pgTable(
  'label_templates',
  {
    id: id(),
    ownerAccountId: uuid('owner_account_id')
      .notNull()
      .references(() => ownerAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    pageW: doublePrecision('page_w').notNull(),
    pageH: doublePrecision('page_h').notNull(),
    cols: integer('cols').notNull(),
    rows: integer('rows').notNull(),
    cellW: doublePrecision('cell_w').notNull(),
    cellH: doublePrecision('cell_h').notNull(),
    gapX: doublePrecision('gap_x').notNull().default(0),
    gapY: doublePrecision('gap_y').notNull().default(0),
    marginTop: doublePrecision('margin_top').notNull().default(0),
    marginBottom: doublePrecision('margin_bottom').notNull().default(0),
    marginLeft: doublePrecision('margin_left').notNull().default(0),
    marginRight: doublePrecision('margin_right').notNull().default(0),
    createdBy: uuid('created_by'),
    ...mutable(),
  },
  (t) => [
    unique('label_templates_owner_id_uq').on(t.ownerAccountId, t.id),
    index('label_templates_owner_idx').on(t.ownerAccountId),
    check('label_templates_name_chk', sql`char_length(name) BETWEEN 1 AND 80`),
    check(
      'label_templates_page_chk',
      sql`${mmIn('page_w', 20, 1000)} AND ${mmIn('page_h', 20, 1000)}`,
    ),
    check(
      'label_templates_cells_chk',
      sql`cols BETWEEN 1 AND 50 AND rows BETWEEN 1 AND 100 AND cols * rows <= 200`,
    ),
    check(
      'label_templates_cell_chk',
      sql`${mmIn('cell_w', 5, 1000)} AND ${mmIn('cell_h', 5, 1000)}`,
    ),
    check(
      'label_templates_space_chk',
      sql`${mmIn('gap_x', 0, 200)} AND ${mmIn('gap_y', 0, 200)} AND ${mmIn('margin_top', 0, 200)}
          AND ${mmIn('margin_bottom', 0, 200)} AND ${mmIn('margin_left', 0, 200)}
          AND ${mmIn('margin_right', 0, 200)}`,
    ),
  ],
);

export const printerProfiles = pgTable(
  'printer_profiles',
  {
    id: id(),
    ownerAccountId: uuid('owner_account_id')
      .notNull()
      .references(() => ownerAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** mm; + moves the print right, towards the paper's right edge. */
    offsetX: doublePrecision('offset_x').notNull().default(0),
    /** mm; + moves the print down. */
    offsetY: doublePrecision('offset_y').notNull().default(0),
    /** Per cent. */
    scaleX: doublePrecision('scale_x').notNull().default(100),
    scaleY: doublePrecision('scale_y').notNull().default(100),
    createdBy: uuid('created_by'),
    ...mutable(),
  },
  (t) => [
    unique('printer_profiles_owner_id_uq').on(t.ownerAccountId, t.id),
    index('printer_profiles_owner_idx').on(t.ownerAccountId),
    check('printer_profiles_name_chk', sql`char_length(name) BETWEEN 1 AND 80`),
    check(
      'printer_profiles_offset_chk',
      sql`${mmIn('offset_x', -20, 20)} AND ${mmIn('offset_y', -20, 20)}`,
    ),
    check(
      'printer_profiles_scale_chk',
      sql`${mmIn('scale_x', 90, 110)} AND ${mmIn('scale_y', 90, 110)}`,
    ),
  ],
);
