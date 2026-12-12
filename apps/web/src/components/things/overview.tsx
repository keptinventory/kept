/**
 * Overview: the thing's notes when it has some (#671), then its own details and its type's
 * fields (D154), each only when it has a value, and no Details at all when none has (#672); its
 * tags (#209), changed in place, the form open or not; archived values collapsed underneath
 * (D92: re-typing archives, never deletes); then passwords and codes, and the purchase. Edit swaps
 * the details for the form in place. The label as it prints (#366) is a card in the side column
 * from md, and a Label row in the details on a phone, which opens it.
 */
import { shownRange } from '@kept/shared';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { Disclosure, DisclosurePanel, Heading, Button as RAButton } from 'react-aria-components';
import { inventoryApi } from '@/api/inventory/queries';
import { OwnCodesSection } from '@/components/codes/own-codes';
import { KeepAtLeastSection } from '@/components/consumables/lazy';
import { readableKey } from '@/components/history/labels';
import { useOfferUndo } from '@/components/history/undo';
import { ChevronDownIcon, PencilIcon } from '@/components/icons';
import { Pill, Section } from '@/components/page';
import { GearSheet } from '@/components/places/rack-lazy';
import { BrandMark } from '@/components/registries/brand-mark';
import { ThingTags } from '@/components/tags/thing-tags';
import { Button } from '@/components/ui/button';
import { isolate } from '@/lib/bidi';
import { sep, useFormat } from '@/lib/format';
import { useThingCtx } from './context';
import { EditForm, type ThingEditor } from './edit-form';
import { editableFields } from './form-model';
import { LabelCard } from './label-sheet';
import { useConditionLabels } from './labels';
import { useFieldLabel, useTypeName } from './names';
import { PurchaseSection } from './purchase-section';
import { SecretsSection } from './secrets';
import { FitLine, SizeSheet, useSizeText } from './size';
import { Bidi, KeyValues, KV, Printed, useFieldValue } from './values';

export function Overview({
  editor,
  onSplit,
  onLabel,
  wide = false,
}: {
  editor: ThingEditor;
  onSplit?: () => void;
  /** A phone's Label row: opens the label as it prints. */
  onLabel?: () => void;
  /** From `md` up the page header carries Edit, so the section doesn't repeat it. */
  wide?: boolean;
}) {
  const { thing, can, moduleOn } = useThingCtx();
  // #366: where labels print, the label as it prints.
  const labels = moduleOn('labels') && can('labels.use') && !!thing.shortCode;
  const { t } = useLingui();
  const editing = editor.session !== null;
  const rows = useDetailRows({ onSplit, onLabel: labels && !wide ? onLabel : undefined });
  const phoneEdit = can('things.edit') && !editing && !wide;
  return (
    // Two columns once the page's column has room for both, not by the window alone: the place
    // tree beside the page (#505) and the docked assistant narrow it.
    <div className="@container">
      <div className="grid items-start gap-5 lg:@min-[40rem]:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="grid min-w-0 gap-5">
          {/* The owner's own words lead (#671). Only a note with something in it: a blank one
              leaves no section and no gap. The form has the notes while editing. */}
          {thing.notes?.trim() && !editing ? (
            <Section title={t`Notes`}>
              <p
                dir="auto"
                className="m-0 whitespace-pre-wrap rounded-[10px] border border-line bg-surface p-3.5 text-[15px] text-ink [overflow-wrap:anywhere]"
              >
                {thing.notes}
              </p>
            </Section>
          ) : null}
          {/* #672: only rows with a value; with none left, no section, as for notes. A writer always
              has the Size row (the one way to add a size), so a phone keeps its Edit here. */}
          {editing || rows.length > 0 ? (
            <Section
              title={<Trans>Details</Trans>}
              action={
                phoneEdit ? (
                  <Button variant="secondary" size="small" onPress={editor.start}>
                    <PencilIcon className="size-4" />
                    <Trans>Edit</Trans>
                  </Button>
                ) : undefined
              }
            >
              {editing ? <EditForm editor={editor} /> : <Details rows={rows} />}
            </Section>
          ) : null}
          <ThingTags />
          {!editing && Object.keys(thing.archivedCustom).length ? <Archived /> : null}
        </div>
        <div className="grid min-w-0 gap-5">
          {labels && wide ? <LabelCard /> : null}
          {/* A consumable's minimum, where Consumables is on. */}
          <KeepAtLeastSection />
          <OwnCodesSection
            kind="thing"
            id={thing.id}
            locationId={thing.locationId}
            canEdit={can('things.edit')}
          />
          <SecretsSection />
          <PurchaseSection />
        </div>
      </div>
    </div>
  );
}

/** Text with something in it, or null: a value of only spaces is no value (#672). */
const filled = (text: string | null | undefined) => (text?.trim() ? text : null);

/**
 * The Details rows that have a value (#672). No value: null, an empty or blank text, an empty
 * list, no type, no size, never seen. A value someone chose shows, even 0 or No. Quantity 1 is
 * the default and says nothing, so it shows only when it isn't 1 (0 included). A writer keeps
 * the Size row with "Add a size": the Edit form has no size, so it is the one way to give one.
 */
function useDetailRows({
  onSplit,
  onLabel,
}: {
  onSplit?: (() => void) | undefined;
  onLabel?: (() => void) | undefined;
}): ReactNode[] {
  const { thing, can } = useThingCtx();
  const { t, i18n } = useLingui();
  const fmt = useFormat();
  const typeName = useTypeName();
  const fieldLabel = useFieldLabel();
  const fieldValue = useFieldValue();
  const conditions = useConditionLabels();
  const rows: ReactNode[] = [];
  const add = (key: string, label: string, value: ReactNode | null | undefined) => {
    if (value === null || value === undefined || value === '') return;
    rows.push(
      <KV key={key} label={label}>
        {value}
      </KV>,
    );
  };
  add('type', t`Type`, thing.type ? typeName(thing.type) : null);
  add(
    'quantity',
    t`Quantity`,
    thing.quantity !== 1 ? (
      <span className="inline-flex flex-wrap items-center gap-2">
        {fmt.num(thing.quantity)}
        {onSplit && can('things.edit') && thing.quantity > 1 ? (
          <Button variant="ghost" size="small" onPress={onSplit}>
            <Trans>Split</Trans>
          </Button>
        ) : null}
      </span>
    ) : null,
  );
  // The brand's logo beside its name, when it has one (#556).
  add(
    'brand',
    t`Brand`,
    thing.brand && filled(thing.brand.name) ? (
      <span>
        <BrandMark brand={thing.brand} className="me-1.5" />
        <Bidi>{thing.brand.name}</Bidi>
      </span>
    ) : null,
  );
  add('model', t`Model`, filled(thing.model) ? <Bidi>{thing.model}</Bidi> : null);
  add('serial', t`Serial number`, filled(thing.serial) ? <Printed>{thing.serial}</Printed> : null);
  add('barcode', t`Barcode`, filled(thing.barcode) ? <Printed>{thing.barcode}</Printed> : null);
  add('colour', t`Colour`, filled(thing.colour) ? <Bidi>{thing.colour}</Bidi> : null);
  add('condition', t`Condition`, thing.condition ? conditions[thing.condition] : null);
  // #484: its real size; writers may add one (nothing nags anyone else). Beside a field of the
  // type's own that reads "Size" too, it reads "Dimensions", so the two rows differ (#709),
  // unless a field already reads "Dimensions" (the built-in furniture's, in a child type).
  // Labels as the reader reads them, so a built-in's translation counts in every language.
  const sized = !!(thing.size?.outside || thing.size?.inside);
  const sizeWord = t`Size`;
  const dimensionsWord = t`Dimensions`;
  const fieldReads = (word: string) =>
    thing.fields.some(
      (f) =>
        !f.secret &&
        !f.archivedAt &&
        fieldLabel(f).trim().localeCompare(word, i18n.locale, { sensitivity: 'accent' }) === 0,
    );
  add(
    'size',
    fieldReads(sizeWord) && !fieldReads(dimensionsWord) ? dimensionsWord : sizeWord,
    sized || can('things.edit') ? <SizeValue /> : null,
  );
  // #373: gear in a rack: its units there, or not placed yet.
  add('rack', t`In the rack`, thing.rack ? <RackValue /> : null);
  add(
    'belongsTo',
    t`Belongs to`,
    thing.belongsTo ? (
      <Link to="/people/$id" params={{ id: thing.belongsTo.id }} className="text-info underline">
        <bdi>{thing.belongsTo.displayName}</bdi>
      </Link>
    ) : null,
  );
  const aliases = Object.values(thing.aliases).flat().filter(filled);
  add('aliases', t`Also called`, aliases.length ? <Bidi>{aliases.join(sep())}</Bidi> : null);
  add('expires', t`Expires`, thing.expiresOn ? fmt.day(thing.expiresOn) : null);
  add(
    'manual',
    t`Manual`,
    filled(thing.manualUrl)
      ? fieldValue({ kind: 'url', unit: null, key: 'manual' }, thing.manualUrl)
      : null,
  );
  add(
    'acquiredFrom',
    t`Came from`,
    filled(thing.acquiredFrom) ? <Bidi>{thing.acquiredFrom}</Bidi> : null,
  );
  for (const f of thing.fields
    .filter((x) => !x.secret && !x.archivedAt)
    .sort((a, b) => a.sort - b.sort)) {
    const value = fieldValue(f, thing.custom[f.key]);
    const suggested = thing.fieldStatus[`custom.${f.key}`]?.state === 'extracted';
    add(
      `custom.${f.key}`,
      fieldLabel(f),
      value === null ? null : (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {value}
          {suggested ? (
            <Pill tone="info">
              <Trans>Suggested</Trans>
            </Pill>
          ) : null}
        </span>
      ),
    );
  }
  add('lastSeen', t`Last seen`, thing.lastSeenAt ? fmt.dateTime(thing.lastSeenAt) : null);
  // A phone's way to the label as it prints (#366); from md it is a card beside the details.
  add(
    'label',
    t({ message: 'Label', context: 'printed label' }),
    onLabel && thing.shortCode ? (
      <Button variant="secondary" size="small" onPress={onLabel}>
        <Trans>Show the label</Trans>
      </Button>
    ) : null,
  );
  return rows;
}

function Details({ rows }: { rows: ReactNode[] }) {
  const { thing, can } = useThingCtx();
  const { t } = useLingui();
  const fmt = useFormat();
  const fieldValue = useFieldValue();
  // Fields the type has but that are still empty, as a gentle prompt for writers: the ones the
  // rows leave out for having no value (#672), blank text and lists of blanks included.
  const empty = editableFields(thing.fields).filter(
    (f) => fieldValue(f, thing.custom[f.key]) === null,
  ).length;
  const count = fmt.num(empty);
  return (
    <>
      <KeyValues label={t`Details`}>{rows}</KeyValues>
      {empty > 0 && can('things.edit') ? (
        <p className="m-0 text-small text-ink-3">
          <Plural
            value={empty}
            one={`${count} more field for this type is empty. Edit to fill it in.`}
            other={`${count} more fields for this type are empty. Edit to fill them in.`}
          />
        </p>
      ) : null}
    </>
  );
}

function Archived() {
  const { thing } = useThingCtx();
  const { t } = useLingui();
  const fmt = useFormat();
  const fieldLabel = useFieldLabel();
  const entries = Object.entries(thing.archivedCustom);
  // #709: the name the server vouches for; with none, the key itself, never the name of a
  // built-in field that happens to share it. A server before 1.14.15 sends no names.
  const nameOf = (key: string) => {
    const known = thing.archivedLabels?.[key];
    if (!known) return fieldLabel({ label: null, labelKey: key, key });
    if (known.label || known.labelKey) return fieldLabel({ ...known, key });
    return readableKey(key);
  };
  return (
    <Disclosure className="grid gap-2">
      <Heading className="m-0">
        <RAButton
          slot="trigger"
          className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-line bg-surface px-3.5 text-start text-small font-semibold text-ink-2 outline-none data-focus-visible:outline-2 data-focus-visible:outline-info"
        >
          <Trans>Archived fields, {fmt.num(entries.length)}</Trans>
          <ChevronDownIcon className="size-4 transition-transform group-aria-expanded:rotate-180" />
        </RAButton>
      </Heading>
      <DisclosurePanel>
        <p className="m-0 mb-2 text-small text-ink-3">
          <Trans>
            Kept from an earlier type. They're not lost; re-type back to use them again.
          </Trans>
        </p>
        <KeyValues label={t`Archived fields`}>
          {entries.map(([key, value]) => (
            <KV key={key} label={nameOf(key)}>
              <Bidi>{Array.isArray(value) ? value.join(', ') : String(value)}</Bidi>
            </KV>
          ))}
        </KeyValues>
      </DisclosurePanel>
    </Disclosure>
  );
}

/** #373: the rack a thing is in, its units and depth there, and Change (Place it). */
function RackValue() {
  const { thing, can } = useThingCtx();
  const [open, setOpen] = useState(false);
  const rack = thing.rack;
  if (!rack) return null;
  const at = rack.at;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Link to="/p/$id" params={{ id: rack.id }} className="text-info underline">
        <bdi>{rack.name}</bdi>
      </Link>
      {at ? (
        <>
          <span dir="ltr" className="tabular-nums">
            {rackUnitsLabel(rack, at.u, thing.rackUnits ?? 1)}
          </span>
          <span>
            {at.full ? (
              <Trans>Full depth</Trans>
            ) : at.face === 'rear' ? (
              <Trans>Rear, half depth</Trans>
            ) : (
              <Trans>Front, half depth</Trans>
            )}
          </span>
        </>
      ) : thing.rackUnits === 0 ? (
        <Trans>Beside the rails (0U)</Trans>
      ) : (
        <Trans>Not placed yet</Trans>
      )}
      {/* #484: its width and depth against the rack's. */}
      {rack.fit ? <FitLine answer={rack.fit} /> : null}
      {can('things.edit') ? (
        <Button variant="ghost" size="small" onPress={() => setOpen(true)}>
          {at ? <Trans>Change</Trans> : <Trans>Place it</Trans>}
        </Button>
      ) : null}
      {open ? (
        <GearSheet rackId={rack.id} thingId={thing.id} onClose={() => setOpen(false)} />
      ) : null}
    </span>
  );
}

/** #484: its outside, its inside when it holds things, and Change (Add a size). */
function SizeValue() {
  const { thing, can, refresh } = useThingCtx();
  const { t } = useLingui();
  const text = useSizeText();
  const offerUndo = useOfferUndo();
  const [open, setOpen] = useState(false);
  const size = thing.size ?? null;
  const holds = thing.isContainer || !!size?.inside;
  const name = isolate(thing.name ?? '');
  const insideBox = size?.inside ? text.box(size.inside) : '';
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {size?.outside ? <span className="tabular-nums">{text.box(size.outside)}</span> : null}
      {size?.inside ? (
        <span className="tabular-nums text-ink-2">{t`Inside ${insideBox}`}</span>
      ) : null}
      {can('things.edit') ? (
        <Button variant="ghost" size="small" onPress={() => setOpen(true)}>
          {size ? <Trans>Change</Trans> : <Trans>Add a size</Trans>}
        </Button>
      ) : null}
      {open ? (
        <SizeSheet
          title={t`Size of ${name}`}
          value={size}
          boxes={[
            { which: 'outside', label: t`Outside`, description: t`As it stands.` },
            ...(holds
              ? [
                  {
                    which: 'inside' as const,
                    label: t({ message: 'Inside', context: 'size' }),
                    description: t`The room inside it, for the things it holds.`,
                  },
                ]
              : []),
          ]}
          onSave={async (next) => {
            const { auditEvents } = await inventoryApi.updateThing(
              thing.id,
              { size: next },
              thing.rowVersion,
            );
            await refresh();
            offerUndo({ title: t`Size saved` }, auditEvents);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </span>
  );
}

/** "U12" or "U11–U12" in the rack's numbering, as the rails print them. */
function rackUnitsLabel(
  rack: { units: number; numbering: 'bottom' | 'top' },
  u: number,
  units: number,
) {
  const { from, to } = shownRange(rack, u, units);
  return from === to ? `U${from}` : `U${from}–U${to}`;
}
