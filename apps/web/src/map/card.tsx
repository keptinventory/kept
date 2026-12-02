/**
 * The map's card (1.x, D237; the prototype's compact card): a short strip first (name, where, short
 * ID, anything due), Details for the label and the facts, Inside for what's in it. A thing picked
 * from Inside shows its own card. Everything links to Kept's real place and thing pages. While
 * arranging, the card also turns a thing, changes its shape, takes it off the map, and sets a
 * room's kind and floor, or puts a thing of the room on the map. A small thing's card puts it on
 * a holder (Put on…) and a holder's card puts the room's small things on it (Add on it), #137.
 * A thing on a wall's card sets how high it hangs (Height, #138); it doesn't turn.
 */
import {
  baseModel,
  canBeCarried,
  carryOf,
  formatRoomSide,
  MAP_ROOM_KINDS,
  MAP_SURFACES,
  type MapRoomKind,
  type MapShapeKey,
  type MapSurface,
  mToCm,
  STAIR_MODELS,
} from '@kept/shared';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useMemo, useState } from 'react';
import { usePlace, useThing } from '@/api/inventory/queries';
import type { PlaceView } from '@/api/inventory/types';
import type { MapAttention, MapAttentionKind, MapThingView, MapView } from '@/api/map/types';
import { captureRoomSearch } from '@/components/capture/links';
import { ThingCount } from '@/components/counts';
import { useValueWords } from '@/components/history/labels';
import { CameraIcon } from '@/components/icons';
import { IdChip, printedCode } from '@/components/id-chip';
import {
  type RoomSideErrors,
  type RoomSides,
  RoomSizeFields,
  useRoomSideProblem,
} from '@/components/places/room-size';
import { TemplateMark } from '@/components/places/template-picture';
import { TagChips } from '@/components/tags/chip';
import { useTypeName } from '@/components/things/names';
import { QrCode } from '@/components/ui/qr-code';
import { publicOrigin } from '@/lib/base-path';
import { useFormat } from '@/lib/format';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { useLengths } from '@/lib/units';
import { HeightField } from './height';
import { useModelNames, useRoomKindNames, useSurfaceNames } from './labels';
import {
  allUnder,
  type Contents,
  countIn,
  flagsOf,
  holdersFor,
  type Item,
  type Level,
  type Plan,
  type Room,
  seated,
} from './layout';
import { type ChosenShape, matches, offMapIn, whereOf } from './list';
import { AddOnSheet, PutOnSheet } from './put-on';
import { RackList } from './rack-card';
import { ShapeField, shapeInputOf } from './shapes';
import { SizeFields } from './size';
import { cardPath } from './where';

export type CardSel = { type: 'room' | 'item'; id: string };

export type CardProps = {
  sel: CardSel;
  plan: Plan;
  view: MapView;
  contents: Contents;
  level: Level | undefined;
  focused: string | null;
  arranging: boolean;
  /** Counts is on in the map's location (#506): the room card offers "Count this room". */
  countsOn?: boolean;
  /** A thing picked from an Inside list, shown as its own card. */
  inner: string | null;
  setInner: (id: string | null) => void;
  /** #238: a compartment of the selected furniture, picked on the map or its card. */
  part?: string | null;
  setPart?: (id: string | null) => void;
  detail: boolean;
  setDetail: (on: boolean) => void;
  onClose: () => void;
  onSelect: (sel: CardSel) => void;
  onOpenRoom: (roomId: string) => void;
  onGoLevel: (key: string) => void;
  onTurn: (id: string) => void;
  onShape: (id: string, model: MapShapeKey) => void;
  onRemove: (id: string) => void;
  onRoomKind: (id: string, kind: MapRoomKind) => void;
  onSurface: (id: string, surface: MapSurface) => void;
  /** #372: a room's width and length typed on its card, in whole centimetres. */
  onRoomSize?: (id: string, size: { w: number; d: number }) => 'ok' | 'same' | 'overlap';
  onAdd: (roomId: string, thing: MapThingView) => void;
  /** #137: put a thing on a holder, take it off onto the floor, put several on a holder. */
  onPutOn: (id: string, hostId: string) => void;
  onTakeOff: (id: string) => void;
  onAddOn: (hostId: string, ids: string[]) => void;
  /** #138: how high a thing on a wall hangs (metres, its middle). */
  onHeight: (id: string, h: number) => void;
  /** #152: the shape a thing not on the map would get back, for Add on it. */
  chosenShape?: ChosenShape;
  /** The place whose page the map is on (#190): its own card doesn't link back to that page. */
  here?: string | null;
};

/** #372: a room's width and length while arranging, to the centimetre. A size under 50 cm, over
 * 100 m or running into another room stays in the field, said so, and the room keeps its own. */
function RoomSize({
  room,
  onSize,
}: {
  room: Room;
  onSize: (size: { w: number; d: number }) => 'ok' | 'same' | 'overlap';
}) {
  const { t } = useLingui();
  const problem = useRoomSideProblem();
  const [draft, setDraft] = useState<RoomSides | null>(null);
  const [errors, setErrors] = useState<RoomSideErrors>({});
  const own = { w: mToCm(room.w), d: mToCm(room.d) };
  return (
    <RoomSizeFields
      variant="map"
      value={draft ?? own}
      errors={errors}
      onChange={(next) => {
        // A side cleared goes back to the room's own.
        if (next.w === null || next.d === null) {
          setDraft(null);
          setErrors({});
          return;
        }
        const bad = { w: problem(next.w), d: problem(next.d) };
        if (bad.w || bad.d) {
          setDraft(next);
          setErrors(bad);
          return;
        }
        if (onSize({ w: next.w, d: next.d }) === 'overlap') {
          setDraft(next);
          const said = t`Rooms can’t overlap.`;
          setErrors(next.w !== own.w ? { w: said } : { d: said });
          return;
        }
        setDraft(null);
        setErrors({});
      }}
    />
  );
}

function Dots({ flags }: { flags: MapAttentionKind[] }) {
  return flags.map((k) => <span key={k} className={`kmap-dot ${k}`} aria-hidden="true" />);
}

/** "Lent to Bruce, back by 20 Oct", "2 left, keep at least 6", "Descale: due 21 Oct". */
export function useAttentionWords() {
  const { t } = useLingui();
  const f = useFormat();
  return (a: MapAttention): string => {
    if (a.kind === 'low') {
      const left = f.num(a.quantity ?? 0);
      const min = f.num(a.min ?? 0);
      return t`${left} left, keep at least ${min}`;
    }
    if (a.kind === 'lent') {
      const who = a.person ?? t`someone`;
      if (!a.dueOn) return t`Lent to ${who}`;
      const back = f.day(a.dueOn);
      return t`Lent to ${who}, back by ${back}`;
    }
    const what =
      a.title ??
      (a.sourceType === 'warranty'
        ? t`Warranty`
        : a.sourceType === 'thing_expiry'
          ? t`Expires`
          : a.sourceType === 'reading_stale'
            ? t`Reading`
            : t`Due`);
    if (!a.dueOn) return what;
    const when = f.day(a.dueOn);
    return a.state === 'overdue' ? t`${what}: overdue since ${when}` : t`${what}: due ${when}`;
  };
}

function StatusRows({ rows }: { rows: MapAttention[] }) {
  const words = useAttentionWords();
  if (!rows.length) return null;
  return (
    <div className="kmap-status">
      {rows.map((a) => (
        <div key={`${a.kind}:${a.sourceType ?? ''}:${a.dueOn ?? ''}:${a.title ?? ''}`}>
          <span className={`kmap-dot ${a.kind}`} aria-hidden="true" />
          <span>{words(a)}</span>
        </div>
      ))}
    </div>
  );
}

/** The label: Kept's own QR (the address a printed label carries, D120) and the short ID. */
function IdBlock({ code, place }: { code: string | null; place: boolean }) {
  const { t } = useLingui();
  if (!code) return null;
  const url = `${publicOrigin()}/l/${code}`;
  const printed = printedCode(code);
  return (
    <div className="kmap-idrow">
      <div className="kmap-qr">
        <QrCode value={url} label={t`QR label for ${printed}`} size={72} />
      </div>
      <div className="grid min-w-0 gap-1">
        <span className="kmap-sub">
          {place ? <Trans>Label of this place</Trans> : <Trans>Label of this thing</Trans>}
        </span>
        <span className="kmap-code">{printed}</span>
        <small className="text-ink-3 [overflow-wrap:anywhere]" dir="ltr">
          {url.replace(/^https?:\/\//, '')}
        </small>
      </div>
    </div>
  );
}

function Head({
  title,
  meta,
  onClose,
}: {
  title: ReactNode;
  meta: ReactNode;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="kmap-peek">
      <div className="grid min-w-0 gap-1">
        <h2>{title}</h2>
        <div className="kmap-meta">{meta}</div>
      </div>
      <button type="button" className="kmap-x" onClick={onClose} aria-label={t`Close`}>
        ×
      </button>
    </div>
  );
}

/** A thing's facts, read from Kept when its card's details open. */
function ThingFacts({ id }: { id: string }) {
  const thing = useThing(id);
  const words = useValueWords();
  const typeName = useTypeName();
  const f = useFormat();
  const d = thing.data;
  if (!d) return null;
  const facts: [ReactNode, ReactNode][] = [];
  facts.push([<Trans key="t">Type</Trans>, typeName(d.type)]);
  if (d.quantity !== 1) facts.push([<Trans key="q">Quantity</Trans>, f.num(d.quantity)]);
  if (d.brand) facts.push([<Trans key="b">Brand</Trans>, d.brand.name]);
  if (d.model) facts.push([<Trans key="m">Model</Trans>, d.model]);
  if (d.serial)
    facts.push([
      <Trans key="s">Serial</Trans>,
      <span key="sv" className="font-mono" dir="ltr">
        {d.serial}
      </span>,
    ]);
  if (d.condition) facts.push([<Trans key="c">Condition</Trans>, words('condition', d.condition)]);
  // #209: its tags, each opening the tag's page.
  if (d.tags.length)
    facts.push([<Trans key="g">Tags</Trans>, <TagChips key="gv" tags={d.tags} link />]);
  return (
    <dl className="kmap-facts">
      {facts.map(([a, b], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list rebuilt each render
        <div key={i} className="contents">
          <dt>{a}</dt>
          <dd>{b}</dd>
        </div>
      ))}
    </dl>
  );
}

function ThingPhoto({ id }: { id: string }) {
  const thing = useThing(id);
  return <Photo url={thing.data?.thumbUrl ?? null} />;
}

/** #435: a place's cover photo (its page's `coverId`), else (#432) its template's picture,
 * marked, else the empty frame. */
function PlacePhoto({ id }: { id: string }) {
  const place = usePlace(id);
  return <Photo {...placeCoverUrl(place.data)} />;
}

/** A room's or a compartment's cover photo (#435), only when it has one: no empty frame. */
function PlaceCoverPhoto({ id }: { id: string }) {
  const place = usePlace(id);
  const cover = placeCoverUrl(place.data);
  return cover.url ? <Photo {...cover} /> : null;
}

const placeCoverUrl = (
  place: PlaceView | undefined,
): { url: string | null; fromTemplate?: boolean } => {
  const cover = place?.coverId ? place.attachments.find((a) => a.id === place.coverId) : null;
  const own = cover?.file?.thumbUrl ?? null;
  if (own) return { url: own };
  const picture = place?.templatePicture?.thumbUrl ?? null;
  return picture ? { url: picture, fromTemplate: true } : { url: null };
};

function Photo({ url, fromTemplate = false }: { url: string | null; fromTemplate?: boolean }) {
  const { t } = useLingui();
  return (
    <div className="kmap-photo relative" title={url ? undefined : t`No photo yet`}>
      {url ? <img src={url} alt="" /> : <CameraIcon aria-hidden="true" />}
      {url && fromTemplate ? <TemplateMark /> : null}
    </div>
  );
}

function PlaceKind({ id }: { id: string }) {
  const place = usePlace(id);
  const n = place.data?.counts.places ?? 0;
  if (!place.data || n === 0) return null;
  return <Plural value={n} one="# place in it" other="# places in it" />;
}

function OpenLink({ id, subject }: { id: string; subject: 'place' | 'thing' }) {
  return subject === 'thing' ? (
    <Link to="/t/$id" params={{ id }} className="kmap-btn">
      <Trans>Open the thing</Trans>
    </Link>
  ) : (
    <Link to="/p/$id" params={{ id }} className="kmap-btn">
      <Trans>Open the place</Trans>
    </Link>
  );
}

function InsideList({
  things,
  contents,
  onPick,
  filter,
}: {
  things: MapThingView[];
  contents: Contents;
  onPick: (id: string) => void;
  filter: string;
}) {
  const f = useFormat();
  const rows = things.filter((x) => matches(filter, x.name, x.shortCode));
  if (!rows.length)
    return (
      <p className="kmap-empty">
        <Trans>Nothing matches.</Trans>
      </p>
    );
  return (
    <ul className="kmap-inv">
      {rows.map((x) => (
        <li key={x.id}>
          <button type="button" onClick={() => onPick(x.id)}>
            <span>
              {x.name}
              <Dots flags={flagsOf(contents, x.id)} />
            </span>
            <small>{x.labelPrinted && x.shortCode ? <IdChip code={x.shortCode} /> : ' '}</small>
            <span className="q">×{f.num(x.quantity)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * #238: furniture's compartments as it stands, a button each where it sits (a merged one across
 * its cells), numbered as its label is; the picked one pressed. Top left first in every language.
 */
function CompartmentGrid({
  it,
  part,
  onPick,
}: {
  it: Item;
  part: string | null;
  onPick: (id: string) => void;
}) {
  const { t } = useLingui();
  const f = useFormat();
  const grid = it.grid;
  if (!grid || !it.compartments?.length) return null;
  return (
    <>
      <div className="kmap-sub">
        <Trans>Compartments</Trans>
      </div>
      <ol
        dir="ltr"
        className="kmap-cells"
        aria-label={t`Compartments`}
        style={{
          gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${grid.rows}, minmax(1.75rem, auto))`,
        }}
      >
        {it.compartments.map((c) => (
          <li
            key={c.id}
            style={{
              gridRow: `${c.row} / span ${c.rows}`,
              gridColumn: `${c.col} / span ${c.cols}`,
            }}
          >
            <button
              type="button"
              aria-pressed={part === c.id}
              aria-label={c.name}
              onClick={() => onPick(c.id)}
            >
              {f.num(c.n)}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

export function MapCard(p: CardProps) {
  const { t } = useLingui();
  const f = useFormat();
  const { locale, digits, region } = usePrefs();
  const tag = numberLocale(locale, digits, region);
  const lengths = useLengths();
  const models = useModelNames();
  const kinds = useRoomKindNames();
  const surfaces = useSurfaceNames();
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState('');
  const [sheet, setSheet] = useState<'put' | 'add' | null>(null);
  const { plan, view, contents } = p;
  const rooms = useMemo(() => new Map(plan.rooms.map((r) => [r.id, r])), [plan.rooms]);

  // A thing picked from an Inside list.
  if (p.inner) {
    const thing = view.things.find((x) => x.id === p.inner);
    const node = plan.items.find((x) => x.id === p.inner);
    const name = node?.name ?? thing?.name ?? '';
    const code = node?.shortCode ?? thing?.shortCode ?? null;
    const printed = node?.labelPrinted === true || thing?.labelPrinted === true;
    const where = whereOf(plan, view, p.inner).path;
    const back =
      p.sel.type === 'item'
        ? plan.items.find((x) => x.id === p.sel.id)?.name
        : rooms.get(p.sel.id)?.name;
    return (
      <aside data-map-obstacle className="kmap-panel full" aria-live="polite">
        <div className="kmap-row">
          <button type="button" className="kmap-btn ghost" onClick={() => p.setInner(null)}>
            <span className="rtl:-scale-x-100" aria-hidden="true">
              ‹
            </span>{' '}
            {back}
          </button>
        </div>
        <Head
          title={name}
          meta={
            <>
              <span>{where.join(' › ')}</span>
              {code ? <IdChip code={code} variant={printed ? 'tape' : 'quiet'} /> : null}
            </>
          }
          onClose={p.onClose}
        />
        <StatusRows rows={contents.rows.get(p.inner) ?? []} />
        <IdBlock code={code} place={false} />
        <ThingFacts id={p.inner} />
        <div className="kmap-row kmap-open">
          <OpenLink id={p.inner} subject="thing" />
        </div>
      </aside>
    );
  }

  // #238: a compartment of the selected furniture, as its own card.
  const furniture = p.sel.type === 'item' ? plan.items.find((x) => x.id === p.sel.id) : undefined;
  const compartment = p.part ? furniture?.compartments?.find((c) => c.id === p.part) : undefined;
  // A rack's gear opens as the thing it is (map-view's onPart), never as a compartment.
  if (furniture && compartment && !furniture.rack) {
    const inside = (contents.under.get(furniture.id) ?? []).filter(
      (x) => x.compartmentId === compartment.id,
    );
    const n = inside.length;
    const where = [...cardPath(plan, view, furniture), furniture.name].join(' › ');
    return (
      <aside data-map-obstacle className="kmap-panel full" aria-live="polite">
        <div className="kmap-row">
          <button type="button" className="kmap-btn ghost" onClick={() => p.setPart?.(null)}>
            <span className="rtl:-scale-x-100" aria-hidden="true">
              ‹
            </span>{' '}
            {furniture.name}
          </button>
        </div>
        <Head
          title={compartment.name}
          meta={
            <>
              <span>{where}</span>
              {compartment.shortCode ? (
                <IdChip
                  code={compartment.shortCode}
                  variant={compartment.labelPrinted ? 'tape' : 'quiet'}
                />
              ) : null}
            </>
          }
          onClose={p.onClose}
        />
        <PlaceCoverPhoto id={compartment.id} />
        <CompartmentGrid
          it={furniture}
          part={compartment.id}
          onPick={(id) => p.setPart?.(id === compartment.id ? null : id)}
        />
        <div className="kmap-sub">
          <Trans>Inside · {n}</Trans>
        </div>
        {inside.length ? (
          <InsideList
            things={inside}
            contents={contents}
            onPick={(id) => {
              p.setPart?.(null);
              p.setInner(id);
            }}
            filter=""
          />
        ) : (
          <p className="kmap-empty">
            <Trans>Nothing in it yet.</Trans>
          </p>
        )}
        <IdBlock code={compartment.shortCode} place />
        <div className="kmap-row kmap-open">
          <OpenLink id={compartment.id} subject="place" />
        </div>
      </aside>
    );
  }

  if (p.sel.type === 'room') {
    const r = rooms.get(p.sel.id) as Room | undefined;
    if (!r) return null;
    const inside = plan.items.filter((i) => i.roomId === r.id);
    const things = allUnder(contents, r.id).length;
    const full = p.detail || p.arranging;
    const addable = offMapIn(plan, view, r.id)
      .filter((x) => matches(adding, x.name, x.shortCode))
      .slice(0, 30);
    // #372: to the centimetre, as typed (0.8 × 3.58 m); in feet and inches in imperial (#385).
    const w = lengths.imperial ? lengths.span(mToCm(r.w)) : formatRoomSide(mToCm(r.w), tag);
    const d = lengths.imperial ? lengths.span(mToCm(r.d)) : formatRoomSide(mToCm(r.d), tag);
    return (
      <aside data-map-obstacle className={`kmap-panel${full ? ' full' : ''}`} aria-live="polite">
        <Head
          title={r.name}
          meta={
            <>
              <span>{kinds[r.kind]}</span>
              {p.level ? <span>{p.level.name}</span> : null}
              <span>
                {lengths.imperial ? (
                  <Trans>
                    {w} × {d}
                  </Trans>
                ) : (
                  <Trans>
                    {w} × {d} m
                  </Trans>
                )}
              </span>
              <span>
                <ThingCount n={things} />
              </span>
            </>
          }
          onClose={p.onClose}
        />
        <PlaceCoverPhoto id={r.id} />
        <div className="kmap-row">
          {p.focused === r.id ? null : (
            <button type="button" className="kmap-btn primary" onClick={() => p.onOpenRoom(r.id)}>
              <Trans context="map: go into the room">Open</Trans>
            </button>
          )}
          {full ? null : (
            <button type="button" className="kmap-btn" onClick={() => p.setDetail(true)}>
              <Trans>What’s here · {inside.length}</Trans>
            </button>
          )}
          {p.here === r.id ? null : (
            <Link to="/p/$id" params={{ id: r.id }} className="kmap-btn">
              <Trans>Open the place</Trans>
            </Link>
          )}
          {view.canArrange && !p.arranging ? (
            // #194: photos of the room, every object in them listed by AI into the inbox.
            <Link to="/capture" search={captureRoomSearch(r.id)} className="kmap-btn">
              <Trans>Photograph this room</Trans>
            </Link>
          ) : null}
          {p.countsOn ? (
            <Link to="/scan-session" search={{ mode: 'count', place: r.id }} className="kmap-btn">
              <Trans>Count this room</Trans>
            </Link>
          ) : null}
        </div>
        {p.arranging ? (
          <>
            <div className="kmap-sub">
              <Trans>Kind</Trans>
            </div>
            <fieldset className="kmap-seg" aria-label={t`Kind`}>
              {MAP_ROOM_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={r.kind === k}
                  onClick={() => p.onRoomKind(r.id, k)}
                >
                  {kinds[k]}
                </button>
              ))}
            </fieldset>
            <div className="kmap-sub">
              <Trans>Floor</Trans>
            </div>
            <fieldset className="kmap-seg" aria-label={t`Floor`}>
              {MAP_SURFACES.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={r.surface === k}
                  onClick={() => p.onSurface(r.id, k)}
                >
                  {surfaces[k]}
                </button>
              ))}
            </fieldset>
            {p.onRoomSize ? (
              <RoomSize
                key={r.id}
                room={r}
                onSize={(size) => p.onRoomSize?.(r.id, size) ?? 'same'}
              />
            ) : null}
            <div className="kmap-sub">
              <Trans>Put on the map</Trans>
            </div>
            <input
              type="search"
              className="kmap-input"
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              placeholder={t`Find a thing in ${r.name}`}
              aria-label={t`Find a thing to put on the map`}
            />
            {addable.length ? (
              <ul className="kmap-inv">
                {addable.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => p.onAdd(r.id, x)}>
                      <span>{x.name}</span>
                      <small>
                        {x.labelPrinted && x.shortCode ? <IdChip code={x.shortCode} /> : ' '}
                      </small>
                      <span className="q">+</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="kmap-empty">
                <Trans>Everything here is on the map.</Trans>
              </p>
            )}
          </>
        ) : null}
        {full && !p.arranging ? (
          <ul className="kmap-inv">
            {inside.map((i) => {
              const n = countIn(contents, i);
              const host = i.on ? plan.items.find((x) => x.id === i.on)?.name : null;
              return (
                <li key={i.id}>
                  <button type="button" onClick={() => p.onSelect({ type: 'item', id: i.id })}>
                    <span>
                      {i.name}
                      <Dots flags={flagsOf(contents, i.id)} />
                    </span>
                    <small>
                      {i.labelPrinted && i.shortCode ? <IdChip code={i.shortCode} /> : ''}
                      {host ? (
                        <>
                          {i.labelPrinted && i.shortCode ? f.sep : null}
                          <Trans>on {host}</Trans>
                        </>
                      ) : null}
                    </small>
                    <span className="q">{n !== null ? f.num(n) : ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </aside>
    );
  }

  const it = plan.items.find((x) => x.id === p.sel.id) as Item | undefined;
  if (!it) return null;
  const room = rooms.get(it.roomId);
  const n = countIn(contents, it);
  const under = contents.under.get(it.id) ?? [];
  const onIt = plan.items.filter((x) => x.on === it.id);
  const meta = cardPath(plan, view, it).join(' › ');
  const levels = plan.levels;
  const li = levels.findIndex((l) => l.key === room?.levelKey);
  const stairs = STAIR_MODELS.has(baseModel(it.model))
    ? [levels[li + 1], levels[li - 1]].filter((l): l is Level => !!l)
    : [];
  const within = (['low', 'lent', 'due'] as const)
    .map(
      (k) =>
        [
          k,
          allUnder(contents, it.id).filter((x) => contents.own.get(x.id)?.has(k)).length,
        ] as const,
    )
    .filter(([, c]) => c > 0);
  const own = contents.rows.get(it.id) ?? [];
  const insideWords: Record<MapAttentionKind, (c: number) => string> = {
    low: (c) => t`${c} running low inside`,
    lent: (c) => t`${c} lent out inside`,
    due: (c) => t`${c} due inside`,
  };
  // #137: a small thing goes on a holder of its room; a holder takes the room's small things.
  const canPut =
    p.arranging && canBeCarried(it.model) && (!!it.on || holdersFor(plan.items, it).length > 0);
  const canAdd = p.arranging && carryOf(it.model) !== null;
  const buttons = (
    <div className="kmap-row">
      {stairs.map((l) => (
        <button
          key={l.key}
          type="button"
          className="kmap-btn primary"
          onClick={() => p.onGoLevel(l.key)}
        >
          {levels.indexOf(l) > li ? (
            <Trans context="map: go up a floor">Up to {l.name}</Trans>
          ) : (
            <Trans>Down to {l.name}</Trans>
          )}
        </button>
      ))}
      {n !== null && !p.detail ? (
        <button
          type="button"
          className={`kmap-btn${stairs.length ? '' : ' primary'}`}
          onClick={() => p.setDetail(true)}
        >
          <Trans>Inside · {n}</Trans>
        </button>
      ) : null}
      {p.detail ? null : (
        <button type="button" className="kmap-btn" onClick={() => p.setDetail(true)}>
          <Trans>Details</Trans>
        </button>
      )}
      {canPut ? (
        <button
          type="button"
          className="kmap-btn"
          aria-haspopup="dialog"
          onClick={() => setSheet('put')}
        >
          <Trans>Put on…</Trans>
        </button>
      ) : null}
      {canAdd ? (
        <button
          type="button"
          className="kmap-btn"
          aria-haspopup="dialog"
          onClick={() => setSheet('add')}
        >
          <Trans>Add on it</Trans>
        </button>
      ) : null}
      {p.arranging && !seated(plan.items, it) && it.hang === undefined ? (
        <button type="button" className="kmap-btn" onClick={() => p.onTurn(it.id)}>
          <Trans>Turn</Trans>
        </button>
      ) : null}
      {p.arranging && !it.auto ? (
        <button type="button" className="kmap-btn" onClick={() => p.onRemove(it.id)}>
          <Trans>Take off the map</Trans>
        </button>
      ) : null}
      {p.detail ? (
        <button type="button" className="kmap-btn ghost" onClick={() => p.setDetail(false)}>
          <Trans>Less</Trans>
        </button>
      ) : null}
      {sheet === 'put' && p.arranging ? (
        <PutOnSheet
          item={it}
          plan={plan}
          roomName={room?.name ?? ''}
          onOpenChange={(open) => setSheet(open ? 'put' : null)}
          onPut={(hostId) => {
            setSheet(null);
            p.onPutOn(it.id, hostId);
          }}
          onTakeOff={() => {
            setSheet(null);
            p.onTakeOff(it.id);
          }}
        />
      ) : null}
      {sheet === 'add' && p.arranging ? (
        <AddOnSheet
          host={it}
          plan={plan}
          view={view}
          chosenShape={p.chosenShape}
          roomName={room?.name ?? ''}
          onOpenChange={(open) => setSheet(open ? 'add' : null)}
          onAdd={(ids) => {
            setSheet(null);
            p.onAddOn(it.id, ids);
          }}
        />
      ) : null}
    </div>
  );
  const headEl = (
    <Head
      title={it.name}
      meta={
        <>
          <span>{meta}</span>
          {it.shortCode ? (
            <IdChip code={it.shortCode} variant={it.labelPrinted ? 'tape' : 'quiet'} />
          ) : null}
        </>
      }
      onClose={p.onClose}
    />
  );
  const insideLine = within.length ? (
    <div className="kmap-status">
      <div>
        {within.map(([k, c]) => (
          <span key={k} className="inline-flex items-baseline gap-1.5">
            <span className={`kmap-dot ${k}`} aria-hidden="true" />
            <span>{insideWords[k](c)}</span>
          </span>
        ))}
      </div>
    </div>
  ) : null;
  const shape = p.arranging ? (
    <>
      <ShapeField key={it.id} item={it} input={shapeInputOf(view, it)} onShape={p.onShape} />
      {/* Keyed by the item, so a draft typed for one is never shown on, or saved to, the next. */}
      <SizeFields key={it.id} model={it.model} onModel={(m) => p.onShape(it.id, m)} />
      {it.hang === undefined ? null : (
        <HeightField key={it.id} item={it} onHeight={(h) => p.onHeight(it.id, h)} />
      )}
    </>
  ) : null;
  const hangs =
    it.hang === undefined ? null : lengths.imperial ? lengths.span(it.hang * 100) : f.num(it.hang);
  const cells = it.rack ? (
    <RackList it={it} part={p.part ?? null} onPick={(id) => p.setInner(id)} />
  ) : (
    <CompartmentGrid it={it} part={null} onPick={(id) => p.setPart?.(id)} />
  );
  if (!p.detail) {
    return (
      <aside data-map-obstacle className="kmap-panel" aria-live="polite">
        {headEl}
        <StatusRows rows={own} />
        {insideLine}
        {buttons}
        {shape}
        {p.arranging ? null : cells}
      </aside>
    );
  }
  return (
    <aside data-map-obstacle className="kmap-panel full" aria-live="polite">
      {headEl}
      <div className="kmap-card-head">
        {it.subject === 'thing' ? <ThingPhoto id={it.id} /> : <PlacePhoto id={it.id} />}
        <div className="grid min-w-0 gap-1 text-[13px] text-ink-2">
          <span>
            {models[baseModel(it.model)]}
            {n !== null ? (
              <>
                {f.sep}
                <Plural value={n} one="# thing inside" other="# things inside" />
              </>
            ) : null}
          </span>
          <span className="[overflow-wrap:anywhere]">{meta}</span>
          {hangs === null ? null : (
            <span>
              {lengths.imperial ? t`On the wall, ${hangs} up` : t`On the wall, ${hangs} m up`}
            </span>
          )}
          {it.subject === 'place' ? <PlaceKind id={it.id} /> : null}
        </div>
      </div>
      <StatusRows rows={own} />
      {buttons}
      {shape}
      {p.arranging ? null : cells}
      <IdBlock code={it.shortCode} place={it.subject === 'place' || it.isContainer} />
      {it.subject === 'thing' ? <ThingFacts id={it.id} /> : null}
      {it.subject === 'place' && p.here === it.id ? null : (
        <div className="kmap-row kmap-open">
          <OpenLink id={it.id} subject={it.subject} />
        </div>
      )}
      {onIt.length ? (
        <>
          <div className="kmap-sub">
            <Trans>On it</Trans>
          </div>
          <ul className="kmap-inv">
            {onIt.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => p.onSelect({ type: 'item', id: c.id })}>
                  <span>
                    {c.name}
                    <Dots flags={flagsOf(contents, c.id)} />
                  </span>
                  <small>
                    {c.labelPrinted && c.shortCode ? <IdChip code={c.shortCode} /> : ' '}
                  </small>
                  <span className="q">{countIn(contents, c) ?? ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {n !== null ? (
        <>
          <div className="kmap-sub">
            <Trans>Inside · {n}</Trans>
          </div>
          {under.length > 5 ? (
            <input
              type="search"
              className="kmap-input"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t`Find inside ${it.name}`}
              aria-label={t`Find inside`}
            />
          ) : null}
          {under.length ? (
            <InsideList
              things={under}
              contents={contents}
              onPick={(id) => p.setInner(id)}
              filter={filter}
            />
          ) : (
            <p className="kmap-empty">
              <Trans>Nothing in it yet.</Trans>
            </p>
          )}
        </>
      ) : null}
    </aside>
  );
}
