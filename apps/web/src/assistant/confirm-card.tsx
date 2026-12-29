/**
 * The confirmation card (D22, D179, D213; frames 04, 5 and 5b).
 * One card per batch: the writes one turn proposed. Drawn by Kept from each proposal's `args`,
 * `before` and `refs` (./confirm-rows.ts), never from model text, with a border, a header and
 * controls that chat text never gets, so a "card" written in an answer is just text.
 *
 * - A checkbox per row, all ticked to start; Confirm counts only the ticked rows and sends each
 *   with its `argsHash`. An `add_thing` item (a spoken list) shows every field the thing will get,
 *   always where it goes (Unplaced said plainly) and its type ("not set" when Kept knows no such
 *   type), and its name, how many, where, type, colour and condition can be edited before
 *   confirming (D213); with more than one, "Put all in…" sets where for every row. Only what was
 *   changed is sent; the hash still binds what was proposed.
 * - A countdown to the 10-minute expiry; at zero the card locks as "Expired, ask again".
 * - A row that changed since it was proposed: a card-level conflict with both values and who
 *   changed it; Confirm is unavailable, only Ask again or Cancel.
 * - Confirmed: what was done in Kept's fixed words ("Moved 2× HDMI cable to Garage › Box 3"), with
 *   Undo in step 3's toast, undoing every event the writes recorded, newest first (D150, D213).
 * - Offline, Confirm is disabled with "Needs a connection".
 * - A ticked layout row that would take compartments out (#436): Confirm is disabled, the red line
 *   under the row as its reason; no tool puts anything in the Trash.
 * - A ticked Add compartments row on a place that has compartments already (#436): Confirm is
 *   disabled; "This place already has compartments." is under the row and is Confirm's reason.
 *   The other refusals (Unplaced, a floor, a compartment) come from the server on Confirm, as
 *   any refusal does.
 */
import { type Condition, formatBox, formatRoomSide } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { Checkbox, Input, Label, TextField } from 'react-aria-components';
import { assistantApi, assistantKeys } from '@/api/assistant/queries';
import type { ConfirmItem, ConfirmResult, Proposal } from '@/api/assistant/types';
import { inventoryApi, inventoryKeys, usePlaces } from '@/api/inventory/queries';
import type { MoveTarget } from '@/api/inventory/types';
import { useLocation } from '@/api/queries';
import { useMoney } from '@/components/ai/labels';
import { useOfferUndo } from '@/components/history/undo';
import {
  AlertIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  PencilIcon,
  ShieldCheckIcon,
} from '@/components/icons';
import { useErrorText } from '@/components/page';
import { usePlaceKindName, usePlaceName } from '@/components/places/labels';
import { useConditionLabels } from '@/components/things/labels';
import {
  TypePicker,
  useLocationAccountId,
  useTypeOptions,
  WherePicker,
} from '@/components/things/pickers';
import { IconValue } from '@/components/type-icon';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { toast } from '@/components/ui/toast';
import { isolate } from '@/lib/bidi';
import { sep, useFormat } from '@/lib/format';
import { useOnline } from '@/lib/online';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { useLengths } from '@/lib/units';
import { cn } from '@/lib/utils';
import { PathText } from './answer';
import {
  type CardRow,
  cardExpiry,
  cardRows,
  type Field,
  type FieldKey,
  type Val,
  type Verb,
} from './confirm-rows';

type Conflict = NonNullable<ConfirmResult['results'][number]['conflict']>;
type Outcome =
  | { kind: 'open' }
  | { kind: 'done'; title: string }
  | { kind: 'conflict'; conflicts: Conflict[] }
  | { kind: 'expired' }
  | { kind: 'cancelled' }
  | { kind: 'failed' };

/** Seconds left, ticking once a second while there are any. */
function useSecondsLeft(until: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until === null ? null : Math.max(0, Math.ceil((until - now) / 1000));
}

function useVerbLabels(): Record<Verb, string> {
  const { t } = useLingui();
  return {
    move: t`Move`,
    add: t`Add`,
    change: t`Change`,
    seen: t`Seen it`,
    newPlace: t`New place`,
    attach: t`Add a photo or document`,
    reading: t`Log reading`,
    lend: t`Lend`,
    return: t`Return`,
    borrow: t`Borrow`,
    complete: t`Mark done`,
    snooze: t`Snooze`,
    warranty: t`Add warranty`,
    claim: t`Open claim`,
    claimUpdate: t`Update claim`,
    service: t`Log service`,
    fuel: t`Log fill-up`,
    stock: t`Adjust stock`,
    box: t`Turn into a box`,
    boxes: t`Turn places into boxes`,
    other: t`Change`,
  };
}

function useFieldLabels(): (key: FieldKey, verb: Verb) => string {
  const { t } = useLingui();
  return (key, verb) => {
    switch (key) {
      case 'from':
        return t`From`;
      case 'to':
        return t`To`;
      case 'place':
        return t`Place`;
      case 'under':
        return t`Inside`;
      case 'type':
        return t`Type`;
      case 'brand':
        return t`Brand`;
      case 'model':
        return t`Model`;
      case 'notes':
        return t`Notes`;
      case 'name':
        return t`Name`;
      case 'aliases':
        return t`Also called`;
      case 'condition':
        return t`Condition`;
      case 'custom':
        return t`Field`;
      case 'reading':
        return t`Reading`;
      case 'when':
        return t`Date`;
      case 'person':
        return verb === 'borrow' ? t`Borrowed from` : t`Lent to`;
      case 'due':
        return t`Due back`;
      case 'kind':
        return t`Kind`;
      case 'icon':
        return t`Icon`;
      case 'endsOn':
        return t`Ends`;
      case 'term':
        return t`Months`;
      case 'provider':
        return t`Provider`;
      case 'reference':
        return t`Reference`;
      case 'status':
        return t`Status`;
      case 'vendor':
        return verb === 'fuel' ? t`Station` : t`Done by`;
      case 'total':
        return t`Total`;
      case 'lines':
        return t`Work`;
      case 'amount':
        return t`Amount`;
      case 'cost':
        return t`Cost`;
      case 'full':
        return t`Full tank`;
      case 'missedBefore':
        return t`Missed a fill-up before this one`;
      case 'value':
        return t`Reading`;
      case 'until':
        return t`Until`;
      case 'delta':
        return t`Change in stock`;
      case 'quantity':
        return t`How many`;
      case 'stock':
        return t`From stock`;
      case 'where':
        return t`Where`;
      case 'serial':
        return t`Serial number`;
      case 'barcode':
        return t`Barcode`;
      case 'colour':
        return t`Colour`;
      case 'tags':
        return t`Tags`;
      case 'owner':
        return t`Belongs to`;
      case 'bought':
        return t`Bought`;
      case 'price':
        return t`Price`;
      case 'shop':
        return t`Shop`;
      case 'onReceipt':
        return t`On the receipt`;
      case 'currency':
        return t`Currency`;
      case 'purchaseNotes':
        return t`Purchase notes`;
      case 'expires':
        return t`Expires`;
      case 'keepAtLeast':
        return t`Keep at least`;
      case 'manual':
        return t`Manual`;
      case 'acquiredFrom':
        return t`Came from`;
      case 'order':
        return t`Order`;
      case 'step':
        return t`Move`;
      case 'turn':
        return t`Turn`;
      case 'layout':
        return t({ message: 'Layout', context: 'compartment' });
      case 'addCompartments':
        return t`Add compartments`;
      case 'size':
        return t`Size on the map`;
      case 'places':
        return t`Places`;
      case 'rack':
        return t`In the rack`;
      case 'rackUnits':
        return t`Rack units`;
      case 'numbering':
        return t`Numbered from`;
      case 'rackWidth':
        return t`Rack width`;
      case 'mount':
        return t`Mounted`;
      case 'realSize':
        return t`Size`;
      case 'damaged':
        return t`Came back damaged`;
      case 'takenBackBy':
        return t`Taken back by`;
    }
  };
}

/** A real size (#484) in the reader's units and digits: each box the call sets, "none" for one
 * it clears. */
function RealSizeView({
  outside,
  inside,
}: {
  outside?: { w: number; d: number; h: number } | null | undefined;
  inside?: { w: number; d: number; h: number } | null | undefined;
}) {
  const { t } = useLingui();
  const { tag, system } = useLengths();
  const part = (label: string, b: { w: number; d: number; h: number } | null | undefined) =>
    b === undefined ? null : (
      <span>
        {label}: {b ? formatBox(b, tag, system) : t`None`}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap gap-x-2 tabular-nums">
      {part(t`Outside`, outside)}
      {part(t({ message: 'Inside', context: 'size' }), inside)}
    </span>
  );
}

/** A room's size as its map card says it: to the centimetre, in the reader's digits; in feet and
 * inches in imperial (#385). */
function RoomSizeView({ w: wCm, d: dCm }: { w: number; d: number }) {
  const { locale, digits, region } = usePrefs();
  const lengths = useLengths();
  if (lengths.imperial) {
    const w = lengths.span(wCm);
    const d = lengths.span(dCm);
    return (
      <span className="tabular-nums">
        <Trans>
          {w} × {d}
        </Trans>
      </span>
    );
  }
  const tag = numberLocale(locale, digits, region);
  const w = formatRoomSide(wCm, tag);
  const d = formatRoomSide(dCm, tag);
  return (
    <span className="tabular-nums">
      <Trans>
        {w} × {d} m
      </Trans>
    </span>
  );
}

function ValueView({ v }: { v: Val }) {
  const { t, i18n } = useLingui();
  const f = useFormat();
  const money = useMoney();
  const conditions = useConditionLabels();
  const kindName = usePlaceKindName();
  switch (v.t) {
    case 'unplaced':
      return <span>{t`Unplaced`}</span>;
    case 'type':
      return <bdi>{v.name}</bdi>;
    case 'notSet':
      return (
        <span className="text-ink-2">
          {t`not set`}
          {v.word ? (
            <>
              {' '}
              (<bdi>{v.word}</bdi>)
            </>
          ) : null}
        </span>
      );
    case 'condition':
      return <span>{conditions[v.v]}</span>;
    case 'placeKind':
      return <bdi>{kindName(v.v)}</bdi>;
    case 'icon':
      return v.v === null ? <span>{t`Use the kind's icon`}</span> : <IconValue icon={v.v} />;
    case 'childOrder':
      return <span>{v.v === 'custom' ? t`Custom order` : t`A to Z`}</span>;
    case 'step':
      return <span>{v.v === 'up' ? t`One up` : t`One down`}</span>;
    case 'turn':
      return (
        <span>
          {v.v === 'right' ? t`Top to the right` : t`Top to the left`}
          {sep()}
          {v.renumber ? t`Renumber` : t`Keep the codes`}
        </span>
      );
    case 'layout':
      return <LayoutView v={v} />;
    case 'addCompartments':
      return <AddCompartmentsView v={v} />;
    case 'roomSize':
      return <RoomSizeView w={v.w} d={v.d} />;
    case 'realSize':
      return <RealSizeView outside={v.outside} inside={v.inside} />;
    case 'numbering':
      return <span>{v.v === 'top' ? t`The top` : t`The bottom`}</span>;
    case 'rackWidth': {
      const width = v.v;
      return <span>{t`${width}-inch`}</span>;
    }
    case 'mount':
      return <span>{v.v === 'wall' ? t`On the wall` : t`On the floor`}</span>;
    case 'rack':
      return v.at ? (
        <span className="inline-flex flex-wrap gap-x-2">
          <span dir="ltr">{`U${v.at.u}`}</span>
          <span>
            {v.at.full
              ? t`Full depth`
              : v.at.face === 'rear'
                ? t`Rear, half depth`
                : t`Front, half depth`}
          </span>
        </span>
      ) : (
        <span>{t`Not placed yet`}</span>
      );
    case 'text':
      return v.v ? <bdi>{v.v}</bdi> : <span className="text-ink-3">{t`Nothing`}</span>;
    case 'path':
      return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {v.isNew ? (
            <span className="rounded-full border border-info px-1.5 text-[11.5px] text-info">
              <Trans>New place</Trans>
            </span>
          ) : null}
          <PathText parts={v.v} />
        </span>
      );
    case 'num':
      return (
        <span className="font-mono text-[13px] tabular-nums">
          {f.num(v.v)}
          {v.unit ? ` ${v.unit}` : ''}
        </span>
      );
    case 'date':
      return <span>{f.day(v.v)}</span>;
    case 'at':
      return <span className="tabular-nums">{f.dateTime(v.v)}</span>;
    case 'money':
      return (
        <span className="font-mono text-[13px] tabular-nums">{money(v.amount, v.currency)}</span>
      );
    case 'yes':
      return <span>{v.v ? t`Yes` : t`No`}</span>;
    case 'take':
      return (
        <span>
          <Count n={v.n} />{' '}
          {v.name ? (
            <bdi>{v.name}</bdi>
          ) : (
            <span className="text-ink-2">{t`Something Kept can't name`}</span>
          )}
        </span>
      );
    case 'list':
      return v.v.length ? (
        <bdi>{new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(v.v)}</bdi>
      ) : (
        <span className="text-ink-3">{t`Nothing`}</span>
      );
  }
}

/** "2 of 3 ×" or "2 ×". */
function Count({ n, of }: { n: number; of?: number | undefined }) {
  const f = useFormat();
  const count = f.num(n);
  const total = of === undefined ? '' : f.num(of);
  return (
    <span className="font-normal text-ink-2">
      {of === undefined ? (
        <Trans>{count} ×</Trans>
      ) : (
        <Trans>
          {count} of {total} ×
        </Trans>
      )}
    </span>
  );
}

function TargetView({ row, onNavigate }: { row: CardRow; onNavigate?: () => void }) {
  const { t } = useLingui();
  const target = row.target;
  if (!target) return <span className="text-ink-2">{t`Something Kept can't name`}</span>;
  if (target.kind === 'new') return <bdi>{target.name}</bdi>;
  const cls =
    'text-ink underline decoration-ink-3 decoration-1 underline-offset-[3px] outline-none focus-visible:outline-2 focus-visible:outline-info';
  return target.kind === 'thing' ? (
    <Link to="/t/$id" params={{ id: target.id }} className={cls} onClick={onNavigate}>
      <bdi>{target.name}</bdi>
    </Link>
  ) : (
    <Link to="/p/$id" params={{ id: target.id }} className={cls} onClick={onNavigate}>
      <bdi>{target.name}</bdi>
    </Link>
  );
}

/** An add row's edit: name and how many always (as typed), the rest only once changed. `open`:
 * its fields are showing. */
type Edit = {
  open: boolean;
  name: string;
  quantity: string;
  where?: MoveTarget;
  typeId?: string | null;
  colour?: string;
  condition?: Condition | null;
};

const startEdit = (row: CardRow, open: boolean): Edit => ({
  open,
  name: row.editable?.name ?? '',
  quantity: String(row.editable?.quantity ?? 1),
});

const targetId = (w: MoveTarget) => ('placeId' in w ? w.placeId : w.containerId);

/**
 * A place or container of the location by its path, for a row whose where was edited. The box is
 * read by its id: the picker offers more of them than any one list holds.
 */
function useWhereVal(locationId: string, where: MoveTarget | undefined): (w: MoveTarget) => Val {
  const nameOf = usePlaceName();
  const places = usePlaces(locationId).data?.places ?? [];
  const boxId = where && 'containerId' in where ? where.containerId : '';
  const box = useQuery({
    queryKey: inventoryKeys.things.detail(boxId),
    queryFn: () => inventoryApi.thing(boxId),
    enabled: !!boxId,
  }).data;
  const byId = new Map(places.map((p) => [p.id, p]));
  return (w) => {
    if ('containerId' in w)
      return box?.id === w.containerId
        ? { t: 'path', v: [...box.path, { name: box.name }].map(nameOf) }
        : { t: 'text', v: '…' };
    const at = byId.get(w.placeId);
    if (at?.isUnplaced) return { t: 'unplaced' };
    const path: string[] = [];
    let cur = at;
    while (cur) {
      path.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return { t: 'path', v: path };
  };
}

/** The row's fields with what the person changed in place of what was proposed. */
function editedFields(
  fields: readonly Field[],
  edit: Edit | null,
  whereVal: (w: MoveTarget) => Val,
  typeName: (id: string) => string,
): Field[] {
  if (!edit) return [...fields];
  const set = (key: FieldKey, after: Val | null, list: Field[]) => {
    const at = list.findIndex((f) => f.key === key);
    if (after === null) return at >= 0 ? list.filter((_, i) => i !== at) : list;
    const next = { key, after };
    if (at >= 0) return list.map((f, i) => (i === at ? next : f));
    return [...list, next];
  };
  let out = [...fields];
  if (edit.where) out = set('where', whereVal(edit.where), out);
  if (edit.typeId !== undefined)
    out = set(
      'type',
      edit.typeId ? { t: 'type', id: edit.typeId, name: typeName(edit.typeId) } : { t: 'notSet' },
      out,
    );
  if (edit.colour !== undefined)
    out = set('colour', edit.colour.trim() ? { t: 'text', v: edit.colour.trim() } : null, out);
  if (edit.condition !== undefined)
    out = set('condition', edit.condition ? { t: 'condition', v: edit.condition } : null, out);
  return out;
}

/** What an add row's edit changed, as the confirm request sends it. */
function changesOf(row: CardRow, e: Edit | null | undefined): Omit<ConfirmItem, 'index'> {
  const was = row.editable;
  if (!e || !was) return {};
  const out: Omit<ConfirmItem, 'index'> = {};
  if (e.name.trim() !== was.name) out.name = e.name.trim();
  const n = toNumber(e.quantity);
  if (n !== was.quantity) out.quantity = n;
  if (e.where) out.placeId = targetId(e.where);
  if (e.typeId !== undefined && e.typeId !== was.typeId) out.typeId = e.typeId;
  if (e.colour !== undefined && e.colour.trim() !== was.colour)
    out.colour = e.colour.trim() || null;
  if (e.condition !== undefined && e.condition !== was.condition) out.condition = e.condition;
  return out;
}

/** An add row's where, type, colour and condition, while editing. */
function AddFields({ row, edit, onEdit }: { row: CardRow; edit: Edit; onEdit: (e: Edit) => void }) {
  const { t } = useLingui();
  const location = useLocation(row.locationId).data;
  const accountId = useLocationAccountId(location);
  const conditions = useConditionLabels();
  const was = row.editable;
  const where: MoveTarget =
    edit.where ?? (was?.where.kind === 'place' ? { placeId: was.where.id } : { placeId: '' });
  return (
    <>
      <WherePicker
        value={{ locationId: row.locationId, target: where }}
        onChange={(v) => onEdit({ ...edit, where: v.target })}
        allowOtherLocations={false}
        label={t`Where`}
      />
      {accountId ? (
        <TypePicker
          accountId={accountId}
          value={edit.typeId !== undefined ? edit.typeId : (was?.typeId ?? null)}
          onChange={(id) => onEdit({ ...edit, typeId: id })}
          label={t`Type`}
        />
      ) : null}
      <TextField
        value={edit.colour ?? was?.colour ?? ''}
        onChange={(v) => onEdit({ ...edit, colour: v })}
        maxLength={60}
        className="grid gap-1"
      >
        <Label className="text-[12.5px] text-ink-3">{t`Colour`}</Label>
        <Input
          dir="auto"
          className="min-h-11 rounded-lg border border-line bg-paper px-3 text-[15px] text-ink outline-none focus:border-ink"
        />
      </TextField>
      <Combobox
        label={t`Condition`}
        items={(Object.keys(conditions) as Condition[]).map((c) => ({
          id: c,
          label: conditions[c],
        }))}
        selectedKey={edit.condition !== undefined ? edit.condition : (was?.condition ?? null)}
        onSelectionChange={(k) =>
          onEdit({ ...edit, condition: k ? (String(k) as Condition) : null })
        }
      />
    </>
  );
}

/** A row's fields, then its location. */
function FieldList({ row, fields }: { row: CardRow; fields: readonly Field[] }) {
  const { t } = useLingui();
  const label = useFieldLabels();
  return fields.length ? (
    <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1.5 text-[13.5px] leading-snug">
      {fields.map((field, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a row's fields, in order
        <div key={i} className="contents">
          <dt className="pt-px text-[12.5px] text-ink-3">{label(field.key, row.verb)}</dt>
          <dd className="m-0 [overflow-wrap:anywhere]">
            {field.before ? (
              <>
                <span className="text-ink-2">
                  <ValueView v={field.before} />
                </span>
                <span aria-hidden="true" className="mx-1 text-ink-3">
                  →
                </span>
                <span className="sr-only">{t`to`} </span>
              </>
            ) : null}
            <b className="font-semibold">
              <ValueView v={field.after} />
            </b>
          </dd>
        </div>
      ))}
      <div className="contents">
        <dt className="pt-px text-[12.5px] text-ink-3">{t`Location`}</dt>
        <dd className="m-0 [overflow-wrap:anywhere]">
          <bdi>{row.location.from}</bdi>
          {row.location.to ? (
            <>
              <span aria-hidden="true" className="mx-1 text-ink-3">
                →
              </span>
              <span className="sr-only">{t`to`} </span>
              <bdi>{row.location.to}</bdi>
            </>
          ) : null}
        </dd>
      </div>
    </dl>
  ) : (
    <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-2.5 text-[13.5px]">
      <dt className="text-[12.5px] text-ink-3">{t`Location`}</dt>
      <dd className="m-0">
        <bdi>{row.location.from}</bdi>
      </dd>
    </dl>
  );
}

/** An add row's fields with the person's edits in place of what was proposed. */
function EditedFieldList({ row, edit }: { row: CardRow; edit: Edit }) {
  const whereVal = useWhereVal(row.locationId, edit.where);
  const location = useLocation(row.locationId).data;
  const types = useTypeOptions(useLocationAccountId(location));
  const name = (id: string) => types.options.find((o) => o.id === id)?.label ?? '';
  return <FieldList row={row} fields={editedFields(row.fields, edit, whereVal, name)} />;
}

function Row({
  row,
  ticked,
  onTick,
  locked,
  edit,
  onEdit,
  onNavigate,
}: {
  row: CardRow;
  ticked: boolean;
  onTick: (v: boolean) => void;
  locked: boolean;
  edit: Edit | null;
  onEdit: (e: Edit) => void;
  onNavigate?: () => void;
}) {
  const { t } = useLingui();
  const verbs = useVerbLabels();
  const nav = onNavigate ? { onNavigate } : {};
  const editing = edit?.open === true;
  const name = edit?.name ?? row.editable?.name ?? '';

  const title = (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-[14.5px] leading-snug">
      <span className="font-semibold text-[11.5px] text-ink-3 uppercase tracking-[.06em]">
        {verbs[row.verb]}
      </span>
      {row.count ? <Count n={row.count.n} of={row.count.of} /> : null}
      <TargetView row={row} {...nav} />
    </span>
  );
  const fieldList =
    row.editable && edit ? (
      <EditedFieldList row={row} edit={edit} />
    ) : (
      <FieldList row={row} fields={row.fields} />
    );

  return (
    <li
      data-card-row=""
      className={cn(
        'grid border-line border-t',
        locked ? 'px-3 py-2.5' : 'grid-cols-[44px_1fr] gap-x-0.5 py-1.5 pe-3 ps-0.5',
      )}
    >
      {locked ? null : (
        <Checkbox
          isSelected={ticked}
          onChange={onTick}
          aria-label={t`Include: ${verbs[row.verb]} ${isolate(row.target?.name ?? '')}`}
          className="group grid size-11 cursor-pointer place-items-center outline-none data-focus-visible:outline-2 data-focus-visible:outline-info"
        >
          {({ isSelected }) => (
            <span
              aria-hidden="true"
              className={cn(
                'grid size-[22px] place-items-center rounded-[5px] border-2 [&_svg]:size-[15px]',
                isSelected ? 'border-ink bg-ink text-paper' : 'border-ink-3 bg-surface',
              )}
            >
              {isSelected ? <CheckIcon strokeWidth="2.6" /> : null}
            </span>
          )}
        </Checkbox>
      )}
      <div className={cn('min-w-0', !locked && 'pt-2.5')}>
        {editing && edit ? (
          <div className="grid gap-2">
            <TextField
              value={name}
              onChange={(v) => onEdit({ ...edit, name: v })}
              maxLength={200}
              isRequired
              className="grid gap-1"
            >
              <Label className="text-[12.5px] text-ink-3">{t`Name`}</Label>
              <Input
                dir="auto"
                className="min-h-11 rounded-lg border border-line bg-paper px-3 text-[15px] text-ink outline-none focus:border-ink"
              />
            </TextField>
            <TextField
              value={edit.quantity}
              onChange={(v) => onEdit({ ...edit, quantity: v.replace(/[^0-9٠-٩]/g, '') })}
              inputMode="numeric"
              className="grid gap-1"
            >
              <Label className="text-[12.5px] text-ink-3">{t`How many`}</Label>
              <Input className="min-h-11 w-28 rounded-lg border border-line bg-paper px-3 font-mono text-[15px] text-ink outline-none focus:border-ink" />
            </TextField>
            <AddFields row={row} edit={edit} onEdit={onEdit} />
          </div>
        ) : (
          title
        )}
        {fieldList}
        {row.editable && !locked ? (
          <Button
            variant="ghost"
            className="-ms-2 mt-1"
            onPress={() => onEdit(edit ? { ...edit, open: !editing } : startEdit(row, true))}
          >
            {editing ? (
              <Trans>Done</Trans>
            ) : (
              <>
                <PencilIcon className="size-4" />
                <Trans>Edit</Trans>
              </>
            )}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Digits as the reader reads them ("٩:٤٨" in Arabic with Eastern digits). */
function useClockText(): (seconds: number) => string {
  const { locale, digits, region } = usePrefs();
  return (s) => {
    const tag = numberLocale(locale, digits, region);
    const mm = new Intl.NumberFormat(tag).format(Math.floor(s / 60));
    const ss = new Intl.NumberFormat(tag, { minimumIntegerDigits: 2 }).format(s % 60);
    return `${mm}:${ss}`;
  };
}

const toNumber = (s: string): number =>
  Number(s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)));

function initialOutcome(proposals: readonly Proposal[]): Outcome {
  const statuses = new Set(proposals.map((p) => p.status));
  if (statuses.has('open')) return { kind: 'open' };
  if (statuses.has('conflict')) {
    const conflicts = proposals.flatMap((p) => {
      const c = (p.result as { conflict?: Conflict } | undefined)?.conflict;
      return c ? [c] : [];
    });
    return { kind: 'conflict', conflicts };
  }
  if (statuses.has('confirmed')) return { kind: 'done', title: '' };
  if (statuses.has('expired')) return { kind: 'expired' };
  if (statuses.has('cancelled')) return { kind: 'cancelled' };
  return { kind: 'failed' };
}

export function ConfirmCard({
  proposals,
  onAskAgain,
  onNavigate,
}: {
  /** One batch's proposals. */
  proposals: Proposal[];
  /** Ask the turn's question again (expired or changed since). */
  onAskAgain?: () => void;
  onNavigate?: () => void;
}) {
  const { t, i18n } = useLingui();
  const online = useOnline();
  const qc = useQueryClient();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const f = useFormat();
  const clock = useClockText();
  const rows = useMemo(() => cardRows(proposals), [proposals]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(rows.map((r) => r.key)));
  const [edits, setEdits] = useState<Record<string, Edit | null>>({});
  const [putAll, setPutAll] = useState<MoveTarget>({ placeId: '' });
  const addRows = rows.filter((r) => r.editable);
  const [outcome, setOutcome] = useState<Outcome>(() => initialOutcome(proposals));
  const batchId = proposals[0]?.batchId ?? '';
  const left = useSecondsLeft(outcome.kind === 'open' ? cardExpiry(proposals) : null);
  const expired = outcome.kind === 'expired' || (outcome.kind === 'open' && left === 0);
  const state: Outcome['kind'] = expired ? 'expired' : outcome.kind;
  const locked = state !== 'open';
  const count = rows.filter((r) => ticked.has(r.key)).length;
  const editsValid = Object.entries(edits).every(
    ([, e]) => !e || (e.name.trim() !== '' && toNumber(e.quantity) >= 1),
  );
  const takingOut = rows.some((r) => ticked.has(r.key) && takesCompartmentsOut(r));
  const takesOutId = useId();
  const alreadyId = useId();
  const already = rows.some((r) => ticked.has(r.key) && hasCompartmentsAlready(r));

  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: assistantKeys.all }),
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'assistant' }),
    ]);

  /** #313: the words "Turn places into boxes" says in the app, for the boxes made (one event
   * each: a place that stayed a place made none). */
  const turned = (done: number) =>
    plural(done, { one: 'Turned # place into a box', other: 'Turned # places into boxes' });

  /** "Moved 2× HDMI cable to Garage › Box 3", "Added Drill, Ladder and 2× Paint can". */
  const summary = (done: CardRow[]): string => {
    const nameOf = (r: CardRow) => {
      const e = edits[r.key];
      const name = e?.name.trim() || (r.target?.name ?? '');
      const n = e ? toNumber(e.quantity) : (r.count?.n ?? 1);
      return n > 1 ? t`${f.num(n)}× ${isolate(name)}` : isolate(name);
    };
    if (done.length > 0 && done.every((r) => r.verb === 'add'))
      return t`Added ${new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(done.map(nameOf))}`;
    const one = done[0];
    if (done.length === 1 && one?.verb === 'move') {
      const to = one.fields.find((x) => x.key === 'to')?.after;
      const where = to?.t === 'path' ? isolate(to.v.join(' › ')) : '';
      return where ? t`Moved ${nameOf(one)} to ${where}` : t`Moved ${nameOf(one)}`;
    }
    return plural(done.length, { one: 'Saved # change', other: 'Saved # changes' });
  };

  const confirm = useMutation({
    mutationFn: () => {
      const byProposal = new Map<string, CardRow[]>();
      for (const r of rows)
        if (ticked.has(r.key))
          byProposal.set(r.proposalId, [...(byProposal.get(r.proposalId) ?? []), r]);
      return assistantApi.confirm(
        {
          batchId,
          proposals: proposals
            .filter((p) => byProposal.has(p.id))
            .map((p) => {
              const kept = byProposal.get(p.id) ?? [];
              const all = rows.filter((r) => r.proposalId === p.id);
              const items: ConfirmItem[] = kept.map((r) => ({
                index: r.item ?? 0,
                ...changesOf(r, edits[r.key]),
              }));
              const edited = items.some((it) => Object.keys(it).length > 1);
              if (p.tool !== 'add_thing' || (kept.length === all.length && !edited))
                return { id: p.id, argsHash: p.argsHash };
              return { id: p.id, argsHash: p.argsHash, items };
            }),
        },
        i18n.locale,
      );
    },
    onSuccess: async (res) => {
      const confirmed = res.results.filter((r) => r.status === 'confirmed');
      const conflicts = res.results.flatMap((r) => (r.conflict ? [r.conflict] : []));
      const done = rows.filter(
        (r) => ticked.has(r.key) && confirmed.some((c) => c.id === r.proposalId),
      );
      if (confirmed.length) {
        const events = confirmed.flatMap((r) =>
          r.audit ? (r.audit.eventIds ?? [r.audit.eventId]) : [],
        );
        // Boxes come back as places all together or not at all, as the app's one Undo does.
        const boxes = done.every((r) => r.verb === 'box' || r.verb === 'boxes');
        // #547: a move into a rack is the move and its unit; undone one at a time, a refused
        // unit would still let the move back, and the move clears whatever unit it holds then.
        // Only the move's own events: an add confirmed beside it has several, and stays per item.
        const pairs = confirmed.some(
          (r) =>
            (r.audit?.eventIds?.length ?? 0) > 1 &&
            done.some((d) => d.proposalId === r.id && d.tool === 'move_thing'),
        );
        const together = boxes || pairs;
        const title = boxes ? turned(events.length) : summary(done);
        const thing = done.find((r) => r.target?.kind === 'thing')?.target;
        offerUndo(
          { title },
          events,
          // A refused undo still offers "Open the thing", together or not.
          {
            ...(together ? { together } : {}),
            ...(thing && 'id' in thing ? { thingId: thing.id } : {}),
          },
        );
        setOutcome({ kind: 'done', title });
      }
      if (conflicts.length) setOutcome({ kind: 'conflict', conflicts });
      else if (!confirmed.length && res.results.some((r) => r.status === 'expired'))
        setOutcome({ kind: 'expired' });
      else if (!confirmed.length) setOutcome({ kind: 'failed' });
      if (res.results.some((r) => r.status === 'failed'))
        toast({ title: t`Some changes couldn't be saved. Ask again.`, tone: 'danger' });
      await invalidate();
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });

  const cancel = useMutation({
    mutationFn: () => assistantApi.cancelProposals({ batchId }),
    onSuccess: async () => {
      setOutcome({ kind: 'cancelled' });
      await qc.invalidateQueries({ queryKey: assistantKeys.all });
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });

  const n = rows.length;
  const head: { icon: ReactNode; title: ReactNode; sub: ReactNode; tone: string } =
    state === 'expired'
      ? {
          icon: <ClockIcon />,
          title: <Trans>Expired, ask again</Trans>,
          sub: <Trans>Nothing was changed</Trans>,
          tone: 'border-line',
        }
      : state === 'conflict'
        ? {
            icon: <AlertIcon />,
            title: <Trans>Changed since you asked</Trans>,
            sub: <Trans>Nothing was changed</Trans>,
            tone: 'border-warn',
          }
        : state === 'done'
          ? {
              icon: <CheckCircleIcon />,
              title:
                outcome.kind === 'done' && outcome.title ? outcome.title : <Trans>Saved</Trans>,
              sub: <Trans>Undo it from Activity for 7 days</Trans>,
              tone: 'border-ok',
            }
          : state === 'cancelled'
            ? {
                icon: <CheckCircleIcon />,
                title: <Trans>Cancelled</Trans>,
                sub: <Trans>Nothing was changed</Trans>,
                tone: 'border-line',
              }
            : state === 'failed'
              ? {
                  icon: <AlertIcon />,
                  title: <Trans>Not saved</Trans>,
                  sub: <Trans>Ask again to try once more</Trans>,
                  tone: 'border-danger',
                }
              : {
                  icon: <ShieldCheckIcon />,
                  title: <Plural value={n} one="Confirm # change" other="Confirm # changes" />,
                  sub: <Trans>Only ticked rows are saved</Trans>,
                  tone: 'border-ink',
                };

  return (
    // A labelled group (fieldset), not a region: a thread holds several cards, and landmarks must have
    // names of their own (axe landmark-unique). A settled card isn't faded: its small grey text
    // would fall below 4.5:1 (UI review steps 6–8, M1–M2); its header says it's settled.
    <fieldset
      data-confirm-card=""
      aria-label={t`Changes for you to confirm, drawn by Kept`}
      className={cn(
        'grid overflow-hidden rounded-xl border-[1.5px] bg-surface text-ink',
        head.tone,
      )}
    >
      <header className="flex items-center gap-2 bg-sunken px-3 py-2.5 [&>svg]:size-5 [&>svg]:shrink-0">
        {head.icon}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-semibold text-[14px] leading-snug [overflow-wrap:anywhere]">
            {head.title}
          </span>
          <span className="text-[11.5px] text-ink-3">{head.sub}</span>
        </span>
        {state === 'open' && left !== null ? (
          <span
            className="ms-auto inline-flex shrink-0 items-center gap-1 font-mono text-[12.5px] text-ink-2 tabular-nums [&_svg]:size-[15px]"
            role="timer"
            aria-label={t`Time left to confirm`}
          >
            <ClockIcon />
            <span dir="ltr">{clock(left)}</span>
          </span>
        ) : null}
      </header>

      {state === 'conflict' && outcome.kind === 'conflict' && outcome.conflicts.length ? (
        <div className="grid gap-2 border-line border-t px-3 py-2.5 text-[13.5px]">
          {outcome.conflicts.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one per conflicted row
            <ConflictLine key={i} conflict={c} proposals={proposals} />
          ))}
        </div>
      ) : null}

      {state === 'open' && addRows.length > 1 && addRows[0] ? (
        <div className="border-line border-t px-3 py-2.5">
          <WherePicker
            value={{ locationId: addRows[0].locationId, target: putAll }}
            onChange={(v) => {
              setPutAll(v.target);
              setEdits((all) => {
                const next = { ...all };
                for (const r of addRows)
                  next[r.key] = { ...(all[r.key] ?? startEdit(r, false)), where: v.target };
                return next;
              });
            }}
            allowOtherLocations={false}
            label={t`Put all in…`}
          />
        </div>
      ) : null}

      {state === 'done' ? null : (
        <ul className="m-0 grid list-none p-0">
          {rows.map((row) => (
            <Row
              key={row.key}
              row={row}
              ticked={ticked.has(row.key)}
              onTick={(v) =>
                setTicked((s) => {
                  const next = new Set(s);
                  if (v) next.add(row.key);
                  else next.delete(row.key);
                  return next;
                })
              }
              locked={locked}
              edit={edits[row.key] ?? null}
              onEdit={(e) => setEdits((all) => ({ ...all, [row.key]: e }))}
              {...(onNavigate ? { onNavigate } : {})}
            />
          ))}
        </ul>
      )}

      {state === 'open' ? (
        <footer className="grid gap-2 border-line border-t p-3">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="primary"
              isDisabled={
                !online || count === 0 || !editsValid || takingOut || already || cancel.isPending
              }
              isPending={confirm.isPending}
              onPress={() => confirm.mutate()}
              {...(takingOut
                ? { 'aria-describedby': takesOutId }
                : already
                  ? { 'aria-describedby': alreadyId }
                  : {})}
            >
              <Plural value={count} one="Confirm #" other="Confirm #" />
            </Button>
            <Button
              variant="secondary"
              isDisabled={!online || confirm.isPending}
              isPending={cancel.isPending}
              onPress={() => cancel.mutate()}
            >
              <Trans>Cancel</Trans>
            </Button>
          </div>
          {!online ? (
            <p className="m-0 text-small text-ink-2">
              <Trans>Needs a connection</Trans>
            </p>
          ) : null}
          {/* The reason a lock holds is said whether or not there is a connection: Confirm's
              description points at it, so it is always on the card while the lock is. */}
          {takingOut ? (
            <p id={takesOutId} className="m-0 text-danger text-small">
              <TakesOut />
            </p>
          ) : already ? (
            <p id={alreadyId} className="m-0 text-danger text-small">
              <AlreadyHasCompartments />
            </p>
          ) : null}
        </footer>
      ) : state === 'expired' || state === 'conflict' || state === 'failed' ? (
        <footer
          className={cn(
            'grid gap-2 border-line border-t p-3',
            state === 'conflict' ? 'grid-cols-2' : 'grid-cols-1',
          )}
        >
          {onAskAgain ? (
            <Button variant="secondary" isDisabled={!online} onPress={onAskAgain}>
              <Trans>Ask again</Trans>
            </Button>
          ) : null}
          {state === 'conflict' ? (
            <Button
              variant="secondary"
              isDisabled={!online}
              isPending={cancel.isPending}
              onPress={() => cancel.mutate()}
            >
              <Trans>Cancel</Trans>
            </Button>
          ) : null}
        </footer>
      ) : null}
    </fieldset>
  );
}

/** "Bruce changed it: Cable box when you asked, Box 3 now" (frame 04, 5b). */
function ConflictLine({ conflict, proposals }: { conflict: Conflict; proposals: Proposal[] }) {
  const refs = Object.assign({}, ...proposals.map((p) => p.refs ?? {})) as Proposal['refs'];
  const show = (v: unknown): Val => {
    if (conflict.field === 'icon') return { t: 'icon', v: typeof v === 'string' ? v : null };
    if (typeof v === 'number') return { t: 'num', v };
    if (typeof v === 'string') {
      const r = refs[v];
      return r ? { t: 'path', v: [...r.path, r.name] } : { t: 'text', v };
    }
    return { t: 'text', v: v === null || v === undefined ? '' : JSON.stringify(v) };
  };
  // When the card's own fields still match and only the thing's version moved on, the server
  // sends `rowVersion` (or `thing`): the two numbers mean nothing to a person, so only who
  // changed it is said (UI review steps 6–8, M3).
  const internal = conflict.field === 'rowVersion' || conflict.field === 'thing';
  return (
    <div className="grid gap-1">
      {conflict.by ? (
        <p className="m-0 text-ink-2">
          <Trans>
            <bdi>{conflict.by}</bdi> changed it since
          </Trans>
        </p>
      ) : null}
      {internal ? null : (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1">
          <dt className="text-[12.5px] text-ink-3">
            <Trans>When you asked</Trans>
          </dt>
          <dd className="m-0">
            <ValueView v={show(conflict.before)} />
          </dd>
          <dt className="text-[12.5px] text-ink-3">
            <Trans>Now</Trans>
          </dt>
          <dd className="m-0 font-semibold">
            <ValueView v={show(conflict.now)} />
          </dd>
        </dl>
      )}
    </div>
  );
}

/** Why a layout row can't be confirmed: it takes compartments out, which no tool does. Under the
 * row and, while that row is ticked, as the reason Confirm is unavailable. */
function TakesOut() {
  return (
    <Trans>
      This takes compartments out, which is done on the furniture’s page, so Kept will refuse it
      here.
    </Trans>
  );
}

/** A ticked row whose layout would take compartments out (#436). */
const takesCompartmentsOut = (row: CardRow) =>
  row.fields.some((f) => f.after.t === 'layout' && f.after.fewer === true);

/** Why an Add compartments row can't be confirmed: the place has compartments already. */
function AlreadyHasCompartments() {
  return <Trans>This place already has compartments.</Trans>;
}

/** A ticked Add compartments row on a place that has compartments already (#436). */
const hasCompartmentsAlready = (row: CardRow) =>
  row.fields.some((f) => f.after.t === 'addCompartments' && f.after.has === true);

/** update_place's template (#436): the template as the model sent it, then only what it gave. A
 * place that has compartments already is marked under the row and, while that row is ticked, as
 * the reason Confirm is unavailable (the same pattern as the layout row). */
export function AddCompartmentsView({ v }: { v: Extract<Val, { t: 'addCompartments' }> }) {
  const { t } = useLingui();
  const fmt = useFormat();
  const rest: string[] = [];
  if (v.count !== undefined)
    rest.push(plural(v.count, { one: '# compartment', other: '# compartments' }));
  if (v.orientation) rest.push(v.orientation === 'side' ? t`On its side` : t`Upright`);
  if (v.codePattern === null) {
    rest.push(t`No codes`);
  } else if (v.codePattern !== undefined) {
    const pattern = isolate(v.codePattern);
    rest.push(t`Codes ${pattern}`);
  }
  return (
    <span className="grid gap-1">
      <span>
        {v.from ? <bdi>{v.from}</bdi> : t`No template`}
        {rest.length ? `${fmt.sep}${rest.join(fmt.sep)}` : null}
      </span>
      {v.has ? (
        <span className="text-danger">
          <AlreadyHasCompartments />
        </span>
      ) : null}
    </span>
  );
}

/** update_place's layout (#436): the size in the kind's own words ("3 shelves", "2 across, 3 up"),
 * where new ones go, a change that would take compartments out marked as one (it is refused: that
 * is done on the furniture's page), then Renumber or Keep the codes. */
export function LayoutView({ v }: { v: Extract<Val, { t: 'layout' }> }) {
  const { t } = useLingui();
  const fmt = useFormat();
  const parts: string[] = [];
  const rows = v.rows;
  if (v.kind === 'levels' && rows !== undefined) {
    parts.push(plural(rows, { one: '# shelf', other: '# shelves' }));
  } else if (v.kind === 'drawers' && rows !== undefined) {
    parts.push(plural(rows, { one: '# drawer', other: '# drawers' }));
  } else if (v.columns !== undefined || rows !== undefined) {
    const across = fmt.num(v.columns ?? 0);
    const up = fmt.num(rows ?? 0);
    if (v.columns !== undefined && rows !== undefined) parts.push(t`${across} across, ${up} up`);
    else if (rows !== undefined) parts.push(t`${up} up`);
    else parts.push(t`${across} across`);
  } else if (v.kind) {
    parts.push(v.kind === 'grid' ? t`Cubes` : v.kind === 'levels' ? t`Shelves` : t`Drawers`);
  }
  if (v.addAt) {
    const { axis, at } = v.addAt;
    if (axis === 'rows')
      parts.push(at === 'end' ? t`new ones at the bottom` : t`new ones at the top`);
    else if (axis === 'cols')
      parts.push(at === 'end' ? t`new ones at the right` : t`new ones at the left`);
    else
      parts.push(
        at === 'end' ? t`new ones at the bottom and right` : t`new ones at the top and left`,
      );
  }
  if (v.renumber !== undefined) parts.push(v.renumber ? t`Renumber` : t`Keep the codes`);
  return (
    <span className="grid gap-1">
      <span>{parts.join(fmt.sep)}</span>
      {v.fewer ? (
        <span className="text-danger">
          <TakesOut />
        </span>
      ) : null}
    </span>
  );
}
