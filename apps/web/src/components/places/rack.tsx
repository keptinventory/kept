/**
 * A rack on its page (#373, #484): its elevation from the front or the rear (rack-elevation.tsx,
 * which also reads offline), and what changes it. Under the elevation: the gear beside the rails
 * (0U) and the gear not placed yet.
 *
 * Members and up:
 * - place a piece (Place it) or change where it is (Change): its lowest unit, its height in units
 *   (in halves), its face, and full or half depth;
 * - move a piece by dragging it onto free units (desktop), or with the keyboard: Move picks it up,
 *   the arrow keys step it a unit up or down past what is in the way (each step said aloud, "U14–U15,
 *   front"), Enter puts it down and Escape puts it back. Nothing is saved until it is put down;
 * - Put something here on a run of free units: pick a thing in this location, or add a new one,
 *   and the position sheet opens at that unit (a thing from elsewhere is moved in on Save);
 * - change the rack's units or numbering (Change rack); fewer units are refused while gear would
 *   end above the top.
 * Two pieces in the same unit on a face, or a piece past the top of the rack, are refused before
 * saving, and by the server (PATCH /things/:id `rackAt`, `rackUnits`). Each change is one Undo.
 *
 * Loaded on demand (rack-lazy.tsx; vite.config.ts ON_DEMAND_ENTRIES), as furniture's compartments
 * are; the thing page and the map card use the same position sheet. A place drawn on the map as
 * a rack shape gets Set up as a rack (RackSetup).
 */
import {
  dropStart,
  type ElevationRow,
  type FitAnswer,
  firstFree,
  type Gear,
  nextSpot,
  RACK_LIMITS,
  type RackFace,
  type RackPosition,
  type RackProblem,
  rackProblem,
  readLength,
  shownUnit,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { isApiError } from '@/api/client';
import { inventoryApi, usePlace } from '@/api/inventory/queries';
import type { PlaceView, RackAt, RackView } from '@/api/inventory/types';
import { mapKeys } from '@/api/map/queries';
import { undoEvents, useOfferUndo } from '@/components/history/undo';
import { LabelTape } from '@/components/id-chip';
import { Notice, Section, useErrorText } from '@/components/page';
import { FitLine, useSizeText } from '@/components/things/size';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { TextField } from '@/components/ui/text-field';
import { isolate } from '@/lib/bidi';
import { useOnline } from '@/lib/online';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { invalidateBrowse } from './api';
import {
  type ElevationGear,
  RackElevation,
  rowKey,
  unitsLabel,
  useRackCaption,
} from './rack-elevation';
import { Sheet } from './sheet';

export { unitsLabel, useRackCaption };

type Numbered = Pick<RackView, 'units' | 'numbering'>;

/** The top unit a piece covers, counted from the bottom. */
const topUnit = (u: number, units: number): number => Math.floor(u + Math.max(units, 0.5) - 0.5);

/**
 * The lowest unit, counted from the bottom, of a piece whose top unit is `top` (counted from the
 * bottom). Two half-step starts share each top unit; the one with the same half-unit offset as
 * `was` (where the piece starts now) wins, so saving without a change keeps it where it is.
 */
function startUnder(top: number, units: number, was: number | null): number {
  const high = top - Math.max(units, 0.5) + 1;
  if (!Number.isInteger(top)) return high;
  const offset = was === null ? 0 : was - Math.floor(was);
  // Half a unit lower would leave the rack at its bottom: the other start fits.
  return high - Math.floor(high) === offset || high - 0.5 < 1 ? high : high - 0.5;
}

/** A refusal: the shared rules' problem, with the name the server gave for the gear in the way. */
type Refusal = RackProblem & { byName?: string };

/** A refused position in words, from the shared rules or the server's answer. */
export function useRackProblemText() {
  const { t } = useLingui();
  return (problem: Refusal, rack: Numbered, nameOf: (id: string) => string): string => {
    if (problem.reason === 'taken') {
      const u = `U${problem.u}`;
      // The server names gear this page may not know yet (moved in since it loaded).
      const name = isolate(problem.byName || nameOf(problem.by));
      return problem.face === 'rear'
        ? t`${u} is taken by ${name} at the rear.`
        : t`${u} is taken by ${name} at the front.`;
    }
    if (problem.reason === 'outside') {
      const units = rack.units;
      return plural(units, {
        one: "It doesn't fit: the rack is # unit high.",
        other: "It doesn't fit: the rack is # units high.",
      });
    }
    if (problem.reason === 'zero') return t`Gear with no height sits beside the rails.`;
    return t`Half units only: 1, 1.5, 2 …`;
  };
}

/** The server's refusal (`rack` in the error body) as the shared rules' problem, if it is one. */
function problemOf(error: unknown): Refusal | null {
  if (!isApiError(error)) return null;
  const r = error.details.rack as
    | {
        reason?: string;
        u?: number;
        face?: RackFace;
        top?: number;
        by?: { id: string; name: string };
      }
    | undefined;
  if (!r?.reason) return null;
  if (r.reason === 'taken' && r.by && r.face && r.u !== undefined) {
    return { reason: 'taken', by: r.by.id, byName: r.by.name, face: r.face, u: r.u };
  }
  if (r.reason === 'outside') return { reason: 'outside', top: r.top ?? 0 };
  if (r.reason === 'zero') return { reason: 'zero' };
  if (r.reason === 'half') return { reason: 'half' };
  return null;
}

type GearRow = RackView['gear'][number];

/** "U14–U15, at the front": where a piece is, as the keyboard move says it. */
function useWhereText() {
  const { t } = useLingui();
  return (rack: Numbered, at: RackPosition, units: number): string => {
    const label = unitsLabel(rack, at.u, units);
    if (at.full) return t`${label}, full depth`;
    return at.face === 'rear' ? t`${label}, at the rear` : t`${label}, at the front`;
  };
}

/** A piece of gear picked up with the keyboard: where it would go. */
type Moving = { id: string; u: number };

/** A refused drop or step: its sentence, under the row it was refused on. */
type Refused = { key: string; text: string };

export type RackSectionProps = {
  place: PlaceView;
  canEdit: boolean;
  /** A unit opened by its address (`?u=12`), as the rack numbers it. */
  marked?: number | undefined;
};

export function RackSection({ place, canEdit, marked }: RackSectionProps) {
  const { t } = useLingui();
  const online = useOnline();
  const qc = useQueryClient();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const problemText = useRackProblemText();
  const whereText = useWhereText();
  const caption = useRackCaption();
  const [face, setFace] = useState<RackFace>('front');
  const [editing, setEditing] = useState<GearRow | null>(null);
  const [putting, setPutting] = useState<{ from: number; to: number } | null>(null);
  const [settings, setSettings] = useState(false);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [said, setSaid] = useState('');
  // The Move buttons, so a piece picked up keeps the focus as its row moves, and the one moving
  // now, for a blur that lands after a render.
  const moveButtons = useRef(new Map<string, HTMLButtonElement>());
  const movingNow = useRef<Moving | null>(null);
  movingNow.current = moving;
  useLayoutEffect(() => {
    if (!moving) return;
    const el = moveButtons.current.get(moving.id);
    if (el && document.activeElement !== el) el.focus();
  }, [moving]);
  const rack = place.rack;

  const move = useMutation({
    mutationFn: ({ g, u }: { g: GearRow; u: number }) =>
      inventoryApi.updateThing(
        g.id,
        { rackAt: { u, face: g.at?.face ?? face, full: g.at?.full ?? true } },
        g.rowVersion,
      ),
    onSuccess: async ({ auditEvents }, { g, u }) => {
      await Promise.all([invalidateBrowse(qc), qc.invalidateQueries({ queryKey: mapKeys.all })]);
      if (!rack) return;
      const where = unitsLabel(rack, u, g.units ?? 1);
      offerUndo({ title: t`Moved ${isolate(g.name)} to ${where}` }, auditEvents);
    },
  });
  // A unit named by its address is said once, as the page opens there.
  useEffect(() => {
    // The rails' own label: Western digits, the same in every language.
    if (marked !== undefined) setSaid(`U${marked}`);
  }, [marked]);
  if (!rack) return null;

  const live = rack.gear.map((g) =>
    moving && g.id === moving.id && g.at ? { ...g, at: { ...g.at, u: moving.u } } : g,
  );
  const pieces: Gear[] = live.map((g) => ({ id: g.id, units: g.units, at: g.at }));
  const byId = new Map(rack.gear.map((g) => [g.id, g]));
  const nameOf = (id: string) => byId.get(id)?.name ?? '';
  const beside = rack.gear.filter((g) => g.units === 0);
  const unplaced = rack.gear.filter((g) => !g.at && g.units !== 0);
  const editable = canEdit && online;

  /** Puts `g` at `u` (counted from the bottom) if it fits there; else says why under `key`. */
  const tryMove = (g: GearRow, u: number, key: string) => {
    if (!g.at || u === g.at.u) return;
    const to = { ...g.at, u };
    const problem = rackProblem(rack, { id: g.id, units: g.units, at: to }, pieces);
    if (problem) {
      const text = problemText(
        problem.reason === 'taken' ? { ...problem, u: shownUnit(rack, problem.u) } : problem,
        rack,
        nameOf,
      );
      setRefused({ key, text });
      setSaid(text);
      return;
    }
    setRefused(null);
    move.mutate(
      { g, u },
      {
        onSuccess: () => setSaid(whereText(rack, to, g.units ?? 1)),
        onError: (e) => {
          const server = problemOf(e);
          const text = server ? problemText(server, rack, nameOf) : errorText(e);
          setRefused({ key, text });
          setSaid(text);
        },
      },
    );
  };

  const moveKeys = (g: GearRow, e: KeyboardEvent) => {
    if (!moving || moving.id !== g.id || !g.at) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const here = { ...g, at: { ...g.at, u: moving.u } };
      const next = nextSpot(rack, here, pieces, e.key === 'ArrowUp' ? 1 : -1);
      if (next === null) {
        setSaid(e.key === 'ArrowUp' ? t`It is as high as it goes.` : t`It is as low as it goes.`);
        return;
      }
      setMoving({ id: g.id, u: next });
      setSaid(whereText(rack, { ...g.at, u: next }, g.units ?? 1));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMoving(null);
      setSaid(t`Put back at ${unitsLabel(rack, g.at.u, g.units ?? 1)}.`);
    }
  };

  const moveButton = (g: GearRow) => {
    const picked = moving?.id === g.id;
    return (
      <Button
        size="small"
        variant={picked ? 'primary' : 'ghost'}
        aria-label={picked ? t`Put ${g.name} down here` : t`Move ${g.name}`}
        aria-describedby={`rack-keys-${place.id}`}
        isDisabled={move.isPending}
        ref={(el: HTMLButtonElement | null) => {
          if (el) moveButtons.current.set(g.id, el);
          else moveButtons.current.delete(g.id);
        }}
        onKeyDown={(e) => moveKeys(g, e as unknown as KeyboardEvent)}
        onBlur={() => {
          if (movingNow.current?.id !== g.id) return;
          // After the render that moved its row (which refocuses it): focus that really left
          // puts the piece back where it was, as Escape does.
          setTimeout(() => {
            if (movingNow.current?.id !== g.id) return;
            if (document.activeElement === moveButtons.current.get(g.id)) return;
            setMoving(null);
            if (g.at) setSaid(t`Put back at ${unitsLabel(rack, g.at.u, g.units ?? 1)}.`);
          }, 0);
        }}
        onPress={() => {
          if (!g.at) return;
          if (!picked) {
            setRefused(null);
            setMoving({ id: g.id, u: g.at.u });
            setSaid(t`Picked up ${g.name}. Up and down arrows move it, Enter puts it down.`);
            return;
          }
          const to = moving.u;
          setMoving(null);
          if (to === g.at.u) setSaid(whereText(rack, g.at, g.units ?? 1));
          else tryMove(g, to, g.id);
        }}
      >
        {picked ? <Trans>Put down</Trans> : <Trans>Move</Trans>}
      </Button>
    );
  };

  const gearEnd = (e: ElevationGear) => {
    const g = byId.get(e.id) as GearRow;
    if (!canEdit) return null;
    return (
      <span className="flex flex-wrap justify-end gap-1">
        {editable && g.at ? moveButton(g) : null}
        <Button
          size="small"
          variant="ghost"
          isDisabled={!online || !!moving}
          onPress={() => setEditing(g)}
        >
          <Trans>Change</Trans>
        </Button>
      </span>
    );
  };

  const putLabel = (row: { from: number; to: number }) => {
    const where = unitsLabel(rack, row.from, row.to - row.from + 1);
    return t`Put something in ${where}`;
  };

  const emptyEnd = (row: Extract<ElevationRow, { kind: 'empty' }>) =>
    editable && !moving ? (
      <Button
        size="small"
        variant="ghost"
        aria-label={putLabel(row)}
        onPress={() => setPutting({ from: row.from, to: row.to })}
      >
        <Trans>Put something here</Trans>
      </Button>
    ) : null;

  // Dragging (a mouse or a pen; on a phone, Change and the keyboard do the same): a piece dropped
  // on free units goes with its top at the unit under the pointer, whole units, inside the run.
  const rowProps = (row: ElevationRow) => {
    if (!editable || moving) return {};
    const key = rowKey(row);
    const drag =
      row.kind === 'gear' && byId.get(row.id)?.at
        ? {
            draggable: true,
            onDragStart: (e: DragEvent) => {
              e.dataTransfer?.setData('text/plain', row.id);
              setDragging(row.id);
              setRefused(null);
            },
            onDragEnd: () => {
              setDragging(null);
              setOver(null);
            },
          }
        : {};
    return {
      ...drag,
      onDragOver: (e: DragEvent) => {
        if (!dragging) return;
        e.preventDefault();
        setOver(key);
      },
      onDragLeave: () => setOver((o) => (o === key ? null : o)),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        const g = dragging ? byId.get(dragging) : undefined;
        setDragging(null);
        setOver(null);
        if (!g?.at) return;
        if (row.kind === 'gear') {
          if (row.id !== g.id) tryMove(g, row.u, key);
          return;
        }
        const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const fraction = box.height > 0 ? (e.clientY - box.top) / box.height : 0;
        tryMove(g, dropStart(row, fraction, g.units ?? 1), key);
      },
    };
  };

  return (
    <Section
      title={<Trans>Rack</Trans>}
      action={
        canEdit ? (
          <Button
            size="small"
            variant="ghost"
            isDisabled={!online}
            onPress={() => setSettings(true)}
          >
            <Trans>Change rack</Trans>
          </Button>
        ) : null
      }
    >
      <div className="grid gap-3">
        <p className="m-0 text-small text-ink-2">{caption(rack)}</p>
        <Segmented<RackFace>
          label={t`Seen from`}
          value={face}
          onChange={setFace}
          oneRow
          options={[
            { id: 'front', label: t`Front` },
            { id: 'rear', label: t`Rear` },
          ]}
        />
        {editable && rack.gear.some((g) => g.at) ? (
          <p id={`rack-keys-${place.id}`} className="m-0 text-[12.5px] text-ink-3">
            <Trans>
              Drag gear onto free units, or press Move, then the up and down arrows and Enter.
            </Trans>
          </p>
        ) : null}
        <RackElevation
          rack={rack}
          gear={live}
          face={face}
          marked={marked}
          gearEnd={gearEnd}
          emptyEnd={emptyEnd}
          rowProps={rowProps}
          rowTone={(row) =>
            over === rowKey(row)
              ? 'target'
              : row.kind === 'gear' && (row.id === moving?.id || row.id === dragging)
                ? 'moving'
                : null
          }
          under={(row) =>
            refused?.key === rowKey(row) ? (
              <p className="m-0 px-3 pt-1 text-small text-danger">{refused.text}</p>
            ) : null
          }
        />
        <p role="status" aria-live="polite" className="sr-only">
          {said}
        </p>
        {beside.length ? (
          <GearList
            title={t`Beside the rails (0U)`}
            gear={beside}
            canEdit={canEdit}
            onChange={setEditing}
          />
        ) : null}
        {unplaced.length ? (
          <GearList
            title={t`Not placed yet`}
            gear={unplaced}
            canEdit={canEdit}
            onChange={setEditing}
          />
        ) : null}
      </div>
      {editing ? (
        <PositionSheet
          rack={{ id: place.id, name: place.name, units: rack.units, numbering: rack.numbering }}
          thing={editing}
          others={pieces}
          nameOf={nameOf}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {putting ? (
        <PutSheet
          rack={{ id: place.id, name: place.name, units: rack.units, numbering: rack.numbering }}
          locationId={place.locationId}
          run={putting}
          face={face}
          gear={rack.gear}
          others={pieces}
          nameOf={nameOf}
          onClose={() => setPutting(null)}
        />
      ) : null}
      {settings ? (
        <RackSettingsSheet place={place} rack={rack} onClose={() => setSettings(false)} />
      ) : null}
    </Section>
  );
}

function GearList({
  title,
  gear,
  canEdit,
  onChange,
}: {
  title: string;
  gear: GearRow[];
  canEdit: boolean;
  onChange: (g: GearRow) => void;
}) {
  const online = useOnline();
  return (
    <div className="grid gap-1">
      <h3 className="m-0 text-small font-semibold text-ink-2">{title}</h3>
      <ul className="m-0 grid list-none gap-1 p-0">
        {gear.map((g) => (
          <li
            key={g.id}
            className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md border border-line px-3 py-1.5 text-small"
          >
            <span dir="auto" className="min-w-0">
              <Link
                to="/t/$id"
                params={{ id: g.shortCode ?? g.id }}
                className="min-w-0 font-medium text-ink [overflow-wrap:anywhere] hover:underline"
              >
                <bdi dir="auto">{g.name}</bdi>
              </Link>
              {g.fit && !g.fit.fits ? <FitLine answer={g.fit} className="block" /> : null}
            </span>
            {canEdit ? (
              <Button size="small" variant="ghost" isDisabled={!online} onPress={() => onChange(g)}>
                {g.at ? <Trans>Change</Trans> : <Trans>Place it</Trans>}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export type PositionSheetProps = {
  rack: { id: string; name: string; units: number; numbering: 'bottom' | 'top' };
  thing: {
    id: string;
    name: string;
    units: number | null;
    at: RackAt | null;
    rowVersion: number;
    /** #484: its width and depth against the rack's; missing or null: nothing to say. */
    fit?: FitAnswer | null;
  };
  /** Every piece in the rack, this one among them (skipped). */
  others: readonly Gear[];
  nameOf: (id: string) => string;
  onClose: () => void;
  /** #484, Put something here: where it starts (counted from the bottom) and its face, for a
   * piece with no position yet. */
  startAt?: { u: number; face: RackFace };
  /** #484: it isn't in the rack yet: Save moves it in first (one Undo for both). */
  moveIn?: boolean;
};

/** Where a piece of gear sits: its lowest unit, its height, its face and depth. */
export function PositionSheet({
  rack,
  thing,
  others,
  nameOf,
  onClose,
  startAt,
  moveIn = false,
}: PositionSheetProps) {
  const { t } = useLingui();
  const online = useOnline();
  const qc = useQueryClient();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const problemText = useRackProblemText();
  const fitText = useSizeText();
  const { locale, digits, region } = usePrefs();
  const tag = numberLocale(locale, digits, region);
  const startUnits = thing.units ?? 1;
  const free = firstFree(rack, others, startUnits, 'front', true);
  const was = thing.at?.u ?? startAt?.u ?? free;
  const [startText, setStartText] = useState(() => {
    const u = was;
    if (u === null) return '';
    // From the top, the unit a person names is the piece's top one.
    return String(rack.numbering === 'top' ? shownUnit(rack, topUnit(u, startUnits)) : u);
  });
  const [heightText, setHeightText] = useState(String(startUnits));
  const [face, setFace] = useState<RackFace>(thing.at?.face ?? startAt?.face ?? 'front');
  const [depth, setDepth] = useState<'full' | 'half'>(thing.at?.full === false ? 'half' : 'full');
  const name = isolate(thing.name);
  const rackName = isolate(rack.name);

  const height = readLength(heightText, tag, null);
  const start = readLength(startText, tag, null);
  const heightOk = typeof height === 'number' && height <= 60;
  // The unit typed is in the rack's numbering; the rules count from the bottom. From the top,
  // the unit typed is the piece's top one, and the piece keeps its half-unit offset.
  const u =
    typeof start === 'number' && heightOk
      ? rack.numbering === 'top'
        ? startUnder(shownUnit(rack, start), height, was)
        : start
      : null;
  const at: RackAt | null = u === null ? null : { u, face, full: depth === 'full' };
  const found: RackProblem | null =
    heightOk && height !== 0 && at
      ? rackProblem(rack, { id: thing.id, units: height, at }, others)
      : null;
  // The rules count from the bottom; the sentence names the unit as the rails print it, as the
  // server's refusal does.
  const local: RackProblem | null =
    found?.reason === 'taken' ? { ...found, u: shownUnit(rack, found.u) } : found;
  const missing = heightOk && height !== 0 && at === null;

  const refresh = () =>
    Promise.all([invalidateBrowse(qc), qc.invalidateQueries({ queryKey: mapKeys.all })]);
  const save = useMutation({
    mutationFn: async (body: { rackUnits?: number | null; rackAt: RackAt | null }) => {
      if (!moveIn) return inventoryApi.updateThing(thing.id, body, thing.rowVersion);
      // #484: a thing from elsewhere goes into the rack first, then to its unit; one Undo
      // takes back both, the position first.
      const moved = await inventoryApi.move({ thingIds: [thing.id], to: { placeId: rack.id } });
      try {
        const now = await inventoryApi.thing(thing.id);
        const placed = await inventoryApi.updateThing(thing.id, body, now.rowVersion);
        return { ...placed, auditEvents: [...moved.auditEvents, ...placed.auditEvents] };
      } catch (e) {
        // The unit was refused (taken since, say): the move is taken back, so nothing is left
        // half done, and the sheet says why.
        await undoEvents(moved.auditEvents).catch(() => {});
        await refresh();
        throw e;
      }
    },
    onSuccess: async ({ auditEvents }, body) => {
      await refresh();
      offerUndo(
        { title: body.rackAt ? t`Placed ${name}` : t`Took ${name} off its unit` },
        auditEvents,
      );
      onClose();
    },
  });
  const serverProblem = problemOf(save.error);

  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`${name} in ${rackName}`}>
      {({ close }) => (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!heightOk || local || missing) return;
            save.mutate({ rackUnits: height, rackAt: height === 0 ? null : at });
          }}
        >
          <TextField
            label={t`Starts at`}
            description={
              rack.numbering === 'top'
                ? t`Its top unit, as the rack numbers them.`
                : t`Its lowest unit, as the rack numbers them.`
            }
            value={startText}
            onChange={(v) => {
              setStartText(v);
              save.reset();
            }}
            isInvalid={missing && startText.trim() !== ''}
            inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
          />
          <TextField
            label={t`Height`}
            description={t`In rack units, halves allowed. 0 sits beside the rails.`}
            value={heightText}
            onChange={(v) => {
              setHeightText(v);
              save.reset();
            }}
            isInvalid={!heightOk}
            errorMessage={heightOk ? undefined : t`Half units only: 1, 1.5, 2 …`}
            inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
          />
          <Segmented<RackFace>
            label={t`Faces`}
            value={face}
            onChange={setFace}
            oneRow
            options={[
              { id: 'front', label: t`Front` },
              { id: 'rear', label: t`Rear` },
            ]}
          />
          <Segmented<'full' | 'half'>
            label={t`Depth`}
            value={depth}
            onChange={setDepth}
            oneRow
            options={[
              { id: 'full', label: t`Full depth` },
              { id: 'half', label: t`Half depth` },
            ]}
          />
          {/* #484: never a refusal: deep gear may stand out at the back. */}
          {thing.fit && !thing.fit.fits ? (
            <Notice tone="warn" title={fitText.fit(thing.fit)}>
              <Trans>It can still go here.</Trans>
            </Notice>
          ) : null}
          {local || serverProblem ? (
            <Notice tone="danger">
              {problemText((local ?? serverProblem) as Refusal, rack, nameOf)}
            </Notice>
          ) : save.error ? (
            <Notice tone="danger">{errorText(save.error)}</Notice>
          ) : null}
          <DialogFooter>
            {thing.at ? (
              <Button
                variant="ghost"
                isDisabled={!online || save.isPending}
                onPress={() => save.mutate({ rackAt: null })}
              >
                <Trans>Take it off its unit</Trans>
              </Button>
            ) : null}
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              type="submit"
              isDisabled={!online || !heightOk || !!local || missing}
              isPending={save.isPending}
            >
              <Trans>Save</Trans>
            </Button>
          </DialogFooter>
        </form>
      )}
    </Sheet>
  );
}

export type GearSheetProps = { rackId: string; thingId: string; onClose: () => void };

/** The position sheet for one piece of gear, from its rack's page as the server has it now. */
export function GearSheet({ rackId, thingId, onClose }: GearSheetProps) {
  const place = usePlace(rackId);
  const rack = place.data?.rack;
  const thing = rack?.gear.find((g) => g.id === thingId);
  if (!place.data || !rack || !thing) return null;
  const byId = new Map(rack.gear.map((g) => [g.id, g.name]));
  return (
    <PositionSheet
      rack={{ id: rackId, name: place.data.name, units: rack.units, numbering: rack.numbering }}
      thing={thing}
      others={rack.gear.map((g) => ({ id: g.id, units: g.units, at: g.at }))}
      nameOf={(id) => byId.get(id) ?? ''}
      onClose={onClose}
    />
  );
}

export type PutSheetProps = {
  rack: { id: string; name: string; units: number; numbering: 'bottom' | 'top' };
  locationId: string;
  /** The run of free units it was asked on, counted from the bottom, and the face seen. */
  run: { from: number; to: number };
  face: RackFace;
  gear: RackView['gear'];
  others: readonly Gear[];
  nameOf: (id: string) => string;
  onClose: () => void;
};

const OPTION =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-start outline-none data-focus-visible:outline-2 data-focus-visible:outline-info data-hovered:bg-sunken';

/**
 * Put something here (#484): a thing in this location, found by its name or code, or a new one
 * named here; then the position sheet opens with it at these units. A new thing is added in the
 * rack at once (adding has no Undo); one from elsewhere moves in when its position is saved.
 */
function PutSheet({ rack, locationId, run, face, gear, others, nameOf, onClose }: PutSheetProps) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<{
    thing: PositionSheetProps['thing'];
    moveIn: boolean;
  } | null>(null);
  const query = q.trim();
  const found = useQuery({
    queryKey: ['rack', 'put', locationId, query],
    queryFn: () => inventoryApi.things({ locationId, q: query, limit: 20 }),
    enabled: query.length > 0,
  });
  const placed = new Set(gear.filter((g) => g.at).map((g) => g.id));
  const hits = (found.data?.items ?? []).filter((h) => !placed.has(h.id));
  const pick = useMutation({
    mutationFn: (id: string) => inventoryApi.thing(id),
    onSuccess: (v) =>
      setChosen({
        thing: {
          id: v.id,
          name: v.name ?? '',
          units: v.rackUnits ?? null,
          at: null,
          rowVersion: v.rowVersion,
          fit: null,
        },
        moveIn: v.placeId !== rack.id || v.containerId !== null,
      }),
  });
  const add = useMutation({
    mutationFn: () => inventoryApi.createThing({ locationId, placeId: rack.id, name: name.trim() }),
    onSuccess: async (v) => {
      await invalidateBrowse(qc);
      setChosen({
        thing: { id: v.id, name: v.name ?? '', units: null, at: null, rowVersion: v.rowVersion },
        moveIn: false,
      });
    },
  });
  if (chosen) {
    const units = chosen.thing.units ?? 1;
    return (
      <PositionSheet
        rack={rack}
        thing={chosen.thing}
        others={others}
        nameOf={nameOf}
        onClose={onClose}
        moveIn={chosen.moveIn}
        startAt={{ u: dropStart(run, 0, units), face }}
      />
    );
  }
  const where = unitsLabel(rack, run.from, run.to - run.from + 1);
  const problem = pick.error ?? add.error;
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Put something in ${where}`} wide>
      {({ close }) => (
        <div className="grid gap-4">
          <TextField
            label={t`Find a thing`}
            type="search"
            value={q}
            onChange={setQ}
            autoFocus
            placeholder={t`Name, or its code`}
          />
          {query ? (
            hits.length ? (
              <ul
                aria-label={t`Things`}
                className="m-0 grid max-h-64 list-none gap-1.5 overflow-y-auto p-0"
              >
                {hits.map((h) => (
                  <li key={h.id}>
                    <AriaButton
                      className={OPTION}
                      isDisabled={pick.isPending}
                      onPress={() => pick.mutate(h.id)}
                    >
                      <bdi className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                        {h.name ?? t`Unnamed`}
                      </bdi>
                      <LabelTape
                        code={h.shortCode}
                        printed={h.labelPrinted}
                        pending={h.shortCode === null}
                      />
                    </AriaButton>
                  </li>
                ))}
              </ul>
            ) : found.isFetching ? null : (
              <p className="m-0 text-small text-ink-3">
                <Trans>Nothing here matches.</Trans>
              </p>
            )
          ) : null}
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) add.mutate();
            }}
          >
            <TextField label={t`Or add a new thing`} value={name} onChange={setName} />
            <Button
              type="submit"
              variant="secondary"
              isDisabled={!name.trim()}
              isPending={add.isPending}
            >
              <Trans>Add it here</Trans>
            </Button>
          </form>
          {problem ? <Notice tone="danger">{errorText(problem)}</Notice> : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
          </DialogFooter>
        </div>
      )}
    </Sheet>
  );
}

/** The server's refusal of fewer units: the gear that would be above the new top. */
function aboveOf(error: unknown): { name: string; top: number } | null {
  if (!isApiError(error)) return null;
  const r = error.details.rack as
    | { reason?: string; top?: number; by?: { name?: string } }
    | undefined;
  return r?.reason === 'gear_above' && r.top !== undefined
    ? { name: r.by?.name ?? '', top: r.top }
    : null;
}

/** The fields a rack's units and numbering are set in, set up or changed. */
function RackFields({
  units,
  numbering,
  onUnits,
  onNumbering,
  problem,
}: {
  units: string;
  numbering: 'bottom' | 'top';
  onUnits: (v: string) => void;
  onNumbering: (v: 'bottom' | 'top') => void;
  problem: string | null;
}) {
  const { t } = useLingui();
  return (
    <>
      <TextField
        label={t({ message: 'Units', context: 'rack' })}
        description={t`1 to ${RACK_LIMITS.units}.`}
        value={units}
        onChange={onUnits}
        isInvalid={!!problem}
        errorMessage={problem ?? undefined}
        inputProps={{ inputMode: 'numeric', dir: 'ltr' }}
      />
      <Segmented<'bottom' | 'top'>
        label={t`Numbered from`}
        value={numbering}
        onChange={onNumbering}
        oneRow
        options={[
          { id: 'bottom', label: t`The bottom` },
          { id: 'top', label: t`The top` },
        ]}
      />
    </>
  );
}

/** Units as typed, if they make a rack. */
function readUnits(text: string, tag: string): number | null {
  const n = readLength(text, tag, null);
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= RACK_LIMITS.units
    ? n
    : null;
}

/** Change rack (#484): its units and numbering after it was made. */
function RackSettingsSheet({
  place,
  rack,
  onClose,
}: {
  place: PlaceView;
  rack: RackView;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const online = useOnline();
  const { locale, digits, region } = usePrefs();
  const tag = numberLocale(locale, digits, region);
  const [unitsText, setUnitsText] = useState(String(rack.units));
  const [numbering, setNumbering] = useState(rack.numbering);
  const units = readUnits(unitsText, tag);
  const name = isolate(place.name);
  const save = useMutation({
    mutationFn: () =>
      inventoryApi.updatePlace(
        place.id,
        { rack: { units: units ?? rack.units, numbering } },
        place.rowVersion,
      ),
    onSuccess: async ({ auditEvents }) => {
      await Promise.all([invalidateBrowse(qc), qc.invalidateQueries({ queryKey: mapKeys.all })]);
      offerUndo({ title: t`Changed ${name}` }, auditEvents);
      onClose();
    },
  });
  const above = aboveOf(save.error);
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Change ${name}`}>
      {({ close }) => (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (units !== null) save.mutate();
          }}
        >
          <RackFields
            units={unitsText}
            numbering={numbering}
            onUnits={(v) => {
              setUnitsText(v);
              save.reset();
            }}
            onNumbering={setNumbering}
            problem={units === null ? t`A rack is 1 to ${RACK_LIMITS.units} units high.` : null}
          />
          <p className="m-0 text-small text-ink-2">
            <Trans>Gear stays where it is; only the numbers on its units change.</Trans>
          </p>
          {above ? (
            <Notice tone="danger">
              {t`${isolate(above.name)} is above U${above.top}: move it lower first.`}
            </Notice>
          ) : save.error ? (
            <Notice tone="danger">{errorText(save.error)}</Notice>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
            <Button type="submit" isDisabled={!online || units === null} isPending={save.isPending}>
              <Trans>Save</Trans>
            </Button>
          </DialogFooter>
        </form>
      )}
    </Sheet>
  );
}

export type RackSetupProps = { place: PlaceView };

/**
 * Set up as a rack (#484): a place drawn on the map as a rack shape, not a rack yet. Its units and
 * mount come from the shape; the things already in it become its gear, not placed yet.
 */
export function RackSetup({ place }: RackSetupProps) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const online = useOnline();
  const { locale, digits, region } = usePrefs();
  const tag = numberLocale(locale, digits, region);
  const drawn = place.drawnAsRack;
  const [open, setOpen] = useState(false);
  const [unitsText, setUnitsText] = useState(String(drawn?.units ?? ''));
  const [numbering, setNumbering] = useState<'bottom' | 'top'>('bottom');
  const units = readUnits(unitsText, tag);
  const name = isolate(place.name);
  const save = useMutation({
    mutationFn: () =>
      inventoryApi.updatePlace(
        place.id,
        { rack: { units: units ?? undefined, numbering } },
        place.rowVersion,
      ),
    onSuccess: async ({ auditEvents }) => {
      await Promise.all([invalidateBrowse(qc), qc.invalidateQueries({ queryKey: mapKeys.all })]);
      offerUndo({ title: t`Set up ${name} as a rack` }, auditEvents);
      setOpen(false);
    },
  });
  if (!drawn) return null;
  // As the rails print it: Western digits.
  const size = `${drawn.units}U`;
  return (
    <Section title={<Trans>Rack</Trans>}>
      <Notice title={t`Drawn as a ${size} rack on the map`}>
        <div className="grid justify-items-start gap-2">
          <Trans>Set it up as a rack to put gear at its units.</Trans>
          <Button size="small" isDisabled={!online} onPress={() => setOpen(true)}>
            <Trans>Set up as a rack</Trans>
          </Button>
        </div>
      </Notice>
      {open ? (
        <Sheet
          isOpen
          onOpenChange={(o) => !o && setOpen(false)}
          title={t`Set up ${name} as a rack`}
        >
          {({ close }) => (
            <form
              className="grid gap-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (units !== null) save.mutate();
              }}
            >
              <RackFields
                units={unitsText}
                numbering={numbering}
                onUnits={setUnitsText}
                onNumbering={setNumbering}
                problem={units === null ? t`A rack is 1 to ${RACK_LIMITS.units} units high.` : null}
              />
              {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
              <DialogFooter>
                <Button variant="secondary" onPress={close}>
                  <Trans>Cancel</Trans>
                </Button>
                <Button
                  type="submit"
                  isDisabled={!online || units === null}
                  isPending={save.isPending}
                >
                  <Trans>Set up</Trans>
                </Button>
              </DialogFooter>
            </form>
          )}
        </Sheet>
      ) : null}
    </Section>
  );
}
