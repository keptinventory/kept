/**
 * Furniture's compartments on its page (#238, 1.14.4): the grid as it stands, each compartment
 * where it sits (a merged one across its cells), numbered as its label is, top left first in every
 * language. Tapping one opens it. Members and up can:
 *
 * - **Turn it** (a grid that isn't square): which way its top went, as you face it, and, asked
 *   each time, Renumber (each compartment takes the number and code of where it now stands; old
 *   codes open the compartment now in their place) or Keep the codes. POST /places/:id/turn.
 * - **Merge or split**: pick compartments side by side to merge (the top left one stays, the
 *   others' codes and labels open it, their things go into it), or one merged compartment to split
 *   back into its cells. POST /places/:id/merge-compartments, /split-compartment.
 * - **Change layout** (#436): another size (rows and columns, levels or drawers), which end new
 *   ones go to or come off, or another kind (cubes, shelves, drawers), then Renumber or Keep the
 *   codes, with a preview of the grid after, what is taken out and what each holds, and where
 *   that goes (the furniture, or a compartment that stays). POST /places/:id/change-layout.
 * - **Print their labels**, in counting order, with the names they have now.
 *
 * Each change is one Undo. Loaded on demand (compartments-lazy.tsx; vite.config.ts
 * ON_DEMAND_ENTRIES): every change needs a connection.
 */
import {
  type Compartment,
  changeMap,
  type FurnitureLayout,
  type LayoutChange,
  mergeProblem,
  PLACE_LAYOUT_LIMITS,
  type PlaceLayoutKind,
  type PlaceOrientation,
  relayoutCompartments,
  relayoutProblem,
  type TurnDirection,
  turnCompartments,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { ToggleButton } from 'react-aria-components';
import { written } from '@/api/client';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type {
  ChangeLayoutBody,
  FurnitureCompartment,
  FurnitureView,
  PlaceView,
  TurnBody,
} from '@/api/inventory/types';
import { mapKeys } from '@/api/map/queries';
import { useOfferUndo } from '@/components/history/undo';
import { LinkButton, Notice, Section, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { ChoiceCards, Segmented } from '@/components/ui/segmented';
import { Select, SelectItem } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';
import { invalidateBrowse } from './api';
import { useDefaultCompartmentName, useFailedCodeText } from './furniture';
import { Sheet } from './sheet';

export type CompartmentsProps = {
  place: PlaceView;
  canEdit: boolean;
  /** Labels are on in this location: "Print their labels". */
  labels: boolean;
};

type Furnished = { place: PlaceView };

export const furnitureApi = {
  turn: (id: string, body: TurnBody) => written.post<Furnished>(p.placeTurn(id), body),
  merge: (id: string, compartmentIds: string[]) =>
    written.post<Furnished>(p.placeMergeCompartments(id), { compartmentIds }),
  split: (id: string, compartmentId: string) =>
    written.post<Furnished>(p.placeSplitCompartment(id), { compartmentId }),
  changeLayout: (id: string, body: ChangeLayoutBody) =>
    written.post<Furnished>(p.placeChangeLayout(id), body),
};

/** The rules' view of the page's compartments (codes and short IDs aren't needed here). */
const asRules = (list: readonly FurnitureCompartment[]): Compartment[] =>
  list.map((c) => ({
    id: c.id,
    name: c.name,
    row: c.row,
    col: c.col,
    rows: c.rows,
    cols: c.cols,
    n: c.n,
    codes: [],
    shortIds: [],
    parts: [],
  }));

function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all([invalidateBrowse(qc), qc.invalidateQueries({ queryKey: mapKeys.all })]);
}

/** The grid of compartments as the furniture stands: a cell each, a merged one across its own. */
function Grid({
  furniture,
  cells,
  render,
  label,
}: {
  furniture: Pick<FurnitureView, 'columns' | 'rows'>;
  cells: readonly Pick<FurnitureCompartment, 'id' | 'n' | 'row' | 'col' | 'rows' | 'cols'>[];
  render: (id: string) => ReactNode;
  label: string;
}) {
  return (
    // Numbered as the furniture stands in the room, top left first, in every language.
    <ol
      dir="ltr"
      aria-label={label}
      className="m-0 grid list-none gap-1 p-0"
      style={{
        gridTemplateColumns: `repeat(${furniture.columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${furniture.rows}, minmax(2.75rem, auto))`,
      }}
    >
      {[...cells]
        .sort((a, b) => a.n - b.n)
        .map((c) => (
          <li
            key={c.id}
            className="grid min-w-0"
            style={{
              gridRow: `${c.row} / span ${c.rows}`,
              gridColumn: `${c.col} / span ${c.cols}`,
            }}
          >
            {render(c.id)}
          </li>
        ))}
    </ol>
  );
}

const CELL =
  'grid min-h-11 w-full min-w-0 place-items-center content-center gap-0.5 rounded-md border px-1 py-1 text-center text-small tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-info';

export function CompartmentsSection({ place, canEdit, labels }: CompartmentsProps) {
  const { t } = useLingui();
  const fmt = useFormat();
  const furniture = place.furniture;
  const [mode, setMode] = useState<'view' | 'pick'>('view');
  const [picked, setPicked] = useState<string[]>([]);
  const [turning, setTurning] = useState(false);
  const [relaying, setRelaying] = useState(false);
  const errorText = useErrorText();
  const refresh = useRefresh();
  const offerUndo = useOfferUndo();
  // Every change is the server's: offline, Turn, Merge and Split wait.
  const online = useOnline();
  const name = place.name;

  const merge = useMutation({
    mutationFn: () => furnitureApi.merge(place.id, picked),
    onSuccess: async ({ auditEvents }) => {
      await refresh();
      const into = furniture?.compartments.find((c) => picked.includes(c.id) && isTopLeft(c));
      const merged = isolate(into?.name ?? name);
      offerUndo({ title: t`Merged into ${merged}` }, auditEvents);
      setPicked([]);
      setMode('view');
    },
  });
  const split = useMutation({
    mutationFn: () => furnitureApi.split(place.id, picked[0] as string),
    onSuccess: async ({ auditEvents }) => {
      await refresh();
      const one = furniture?.compartments.find((c) => c.id === picked[0])?.name ?? name;
      offerUndo({ title: t`Split ${isolate(one)}` }, auditEvents);
      setPicked([]);
      setMode('view');
    },
  });

  if (!furniture || furniture.compartments.length === 0) return null;
  const byId = new Map(furniture.compartments.map((c) => [c.id, c]));
  const isTopLeft = (c: FurnitureCompartment) => {
    const chosen = picked.map((id) => byId.get(id)).filter((x): x is FurnitureCompartment => !!x);
    return (
      c.row === Math.min(...chosen.map((x) => x.row)) &&
      c.col === Math.min(...chosen.map((x) => x.col))
    );
  };
  const one = picked.length === 1 ? byId.get(picked[0] as string) : undefined;
  const canSplit = !!one && one.rows * one.cols > 1;
  const canMerge =
    picked.length >= 2 && mergeProblem(asRules(furniture.compartments), picked) === null;
  const across = fmt.num(furniture.columns);
  const up = fmt.num(furniture.rows);
  const busy = merge.isPending || split.isPending;
  const error = merge.error ?? split.error;
  const ordered = [...furniture.compartments].sort((a, b) => a.n - b.n);

  const cell = (id: string) => {
    const c = byId.get(id) as FurnitureCompartment;
    const number = fmt.num(c.n);
    const code = furniture.columns <= 4 && c.code ? c.code : null;
    const body = (
      <>
        <span className="font-semibold">{number}</span>
        {code ? (
          <span className="text-[11px] text-ink-3 [overflow-wrap:anywhere]">{code}</span>
        ) : null}
      </>
    );
    if (mode === 'pick') {
      const on = picked.includes(id);
      return (
        <ToggleButton
          isSelected={on}
          aria-label={c.name}
          className={cn(
            CELL,
            'h-full cursor-pointer data-focus-visible:outline-2 data-focus-visible:outline-info',
            on ? 'border-ink bg-ink text-paper' : 'border-line bg-sunken text-ink',
          )}
          onChange={(next) => setPicked((x) => (next ? [...x, id] : x.filter((y) => y !== id)))}
        >
          {body}
        </ToggleButton>
      );
    }
    return (
      <Link
        to="/p/$id"
        params={{ id: c.shortCode ?? c.id }}
        aria-label={c.name}
        className={cn(CELL, 'h-full border-line bg-sunken text-ink hover:border-ink-3')}
      >
        {body}
      </Link>
    );
  };

  return (
    <Section title={<Trans>Compartments</Trans>}>
      <div className="grid gap-3">
        <figure className="m-0 grid gap-2">
          <figcaption className="text-small text-ink-2">
            <Trans>
              {across} across, {up} up, counted from the top left, row by row
            </Trans>
          </figcaption>
          <Grid
            furniture={furniture}
            cells={furniture.compartments}
            render={cell}
            label={t`Compartments`}
          />
        </figure>
        {mode === 'pick' ? (
          <p className="m-0 text-small text-ink-2">
            <Trans>
              Choose compartments side by side to merge them, or one merged compartment to split it
              again.
            </Trans>
          </p>
        ) : null}
        {error ? <Notice tone="danger">{errorText(error)}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          {canEdit && mode === 'view' ? (
            <>
              {furniture.canTurn ? (
                <Button
                  size="small"
                  variant="secondary"
                  isDisabled={!online}
                  onPress={() => setTurning(true)}
                >
                  <Trans>Turn it…</Trans>
                </Button>
              ) : null}
              <Button
                size="small"
                variant="secondary"
                isDisabled={!online}
                onPress={() => {
                  setMode('pick');
                  setPicked([]);
                }}
              >
                <Trans>Merge or split…</Trans>
              </Button>
              <Button
                size="small"
                variant="secondary"
                isDisabled={!online}
                onPress={() => setRelaying(true)}
              >
                <Trans>Change layout…</Trans>
              </Button>
            </>
          ) : null}
          {canEdit && mode === 'pick' ? (
            <>
              <Button
                size="small"
                isDisabled={!canMerge || busy || !online}
                isPending={merge.isPending}
                onPress={() => merge.mutate()}
              >
                <Trans>Merge</Trans>
              </Button>
              <Button
                size="small"
                variant="secondary"
                isDisabled={!canSplit || busy || !online}
                isPending={split.isPending}
                onPress={() => split.mutate()}
              >
                <Trans>Split</Trans>
              </Button>
              <Button
                size="small"
                variant="ghost"
                onPress={() => {
                  setMode('view');
                  setPicked([]);
                }}
              >
                <Trans>Done</Trans>
              </Button>
            </>
          ) : null}
          {labels && mode === 'view' ? (
            <LinkButton
              size="small"
              variant="ghost"
              to="/labels"
              search={{ loc: place.locationId, places: ordered.map((c) => c.id).join(',') }}
            >
              <Trans>Print their labels</Trans>
            </LinkButton>
          ) : null}
        </div>
      </div>
      {turning ? (
        <TurnSheet place={place} furniture={furniture} onClose={() => setTurning(false)} />
      ) : null}
      {relaying ? (
        <ChangeLayoutSheet place={place} furniture={furniture} onClose={() => setRelaying(false)} />
      ) : null}
    </Section>
  );
}

/** Turn it: which way, and Renumber or Keep the codes, chosen each time. */
export function TurnSheet({
  place,
  furniture,
  onClose,
}: {
  place: PlaceView;
  furniture: FurnitureView;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const online = useOnline();
  const fmt = useFormat();
  const refresh = useRefresh();
  const offerUndo = useOfferUndo();
  const failedText = useFailedCodeText();
  const [direction, setDirection] = useState<TurnDirection | null>(null);
  const [mode, setMode] = useState<'renumber' | 'keep' | null>(null);
  const unit = isolate(place.name);

  // What it will look like: each compartment moved with the unit, numbered as it will be.
  const preview = useMemo(() => {
    if (!direction) return null;
    const layout = {
      ...furniture.layout,
      orientation: furniture.layout.orientation as PlaceOrientation,
    };
    return turnCompartments(
      asRules(furniture.compartments),
      layout,
      direction,
      mode === 'renumber',
      {
        name: null,
        code: null,
        parent: null,
      },
    );
  }, [direction, mode, furniture]);

  const turn = useMutation({
    mutationFn: () =>
      furnitureApi.turn(place.id, {
        direction: direction as TurnDirection,
        renumber: mode === 'renumber',
      }),
    onSuccess: async ({ auditEvents }) => {
      await refresh();
      offerUndo(
        {
          title: t`Turned ${unit}`,
          description:
            mode === 'renumber'
              ? t`Renumbered. Print their labels again for the new names.`
              : t`The numbers and codes are as they were.`,
        },
        auditEvents,
      );
      onClose();
    },
  });

  const across = preview ? fmt.num(preview.grid.columns) : '';
  const up = preview ? fmt.num(preview.grid.rows) : '';
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Turn ${unit}`}>
      {({ close }) => (
        <div className="grid gap-4">
          <Segmented<TurnDirection>
            label={t`Its top went`}
            description={t`As you face it.`}
            value={direction}
            onChange={setDirection}
            options={[
              { id: 'right', label: t`To the right` },
              { id: 'left', label: t`To the left` },
            ]}
          />
          <ChoiceCards<'renumber' | 'keep'>
            label={t`Its compartments`}
            value={mode}
            onChange={setMode}
            options={[
              {
                id: 'renumber',
                title: t`Renumber`,
                body: t`Each gets the number and code of where it now stands, top left first. An old code opens the compartment now in its place; printed labels stay with theirs.`,
              },
              {
                id: 'keep',
                title: t`Keep the codes`,
                body: t`Only how it stands changes: each keeps its number, name and codes.`,
              },
            ]}
          />
          {preview ? (
            <figure className="m-0 grid gap-2">
              <figcaption className="text-small text-ink-2">
                <Trans>
                  {across} across, {up} up, counted from the top left, row by row
                </Trans>
              </figcaption>
              <Grid
                furniture={preview.grid}
                cells={preview.compartments}
                label={t`Compartments after turning`}
                render={(id) => {
                  const c = preview.compartments.find((x) => x.id === id);
                  return (
                    <span className={cn(CELL, 'h-full border-line bg-sunken')}>
                      {fmt.num(c?.n ?? 0)}
                    </span>
                  );
                }}
              />
            </figure>
          ) : null}
          {turn.error ? <Notice tone="danger">{failedText(turn.error)}</Notice> : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              isDisabled={!direction || !mode || !online}
              isPending={turn.isPending}
              onPress={() => turn.mutate()}
            >
              <Trans>Turn</Trans>
            </Button>
          </DialogFooter>
        </div>
      )}
    </Sheet>
  );
}

/** A count typed in a size field: a whole number, or null while it isn't one. */
const whole = (text: string): number | null => {
  const n = Number(text);
  return text !== '' && Number.isInteger(n) && n >= 1 ? n : null;
};

/**
 * Change layout (#436): the kind, the size as it stands, which end rows and columns are added at
 * or taken from, and Renumber or Keep the codes, asked each time. The preview is the grid after,
 * the new compartments marked, and what is taken out with what each holds; where that goes is
 * asked only when something would move.
 */
export function ChangeLayoutSheet({
  place,
  furniture,
  onClose,
}: {
  place: PlaceView;
  furniture: FurnitureView;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const online = useOnline();
  const fmt = useFormat();
  const refresh = useRefresh();
  const offerUndo = useOfferUndo();
  const failedText = useFailedCodeText();
  const defaultName = useDefaultCompartmentName();
  const was = furniture.layout.kind;
  const [kind, setKind] = useState<PlaceLayoutKind>(was);
  const [colsText, setColsText] = useState(String(furniture.columns));
  const [rowsText, setRowsText] = useState(String(furniture.rows));
  const [rowsAt, setRowsAt] = useState<'end' | 'start'>('end');
  const [colsAt, setColsAt] = useState<'end' | 'start'>('end');
  const [mode, setMode] = useState<'renumber' | 'keep' | null>(null);
  const [contentsTo, setContentsTo] = useState<string>(place.id);
  const unit = isolate(place.name);

  const takenId = useId();
  const grid = kind === 'grid';
  const rows = whole(rowsText);
  const cols = grid ? whole(colsText) : 1;
  const switched = kind !== was;

  // What it will look like: the rules the server runs, on the page's compartments.
  const plan = useMemo(() => {
    const change: LayoutChange | null =
      rows && cols
        ? {
            kind,
            rows: changeMap({ from: furniture.rows, to: rows, addAt: rowsAt }),
            cols: changeMap({ from: furniture.columns, to: cols, addAt: colsAt }),
          }
        : null;
    if (!change) return { change, problem: { reason: 'size' } as const, preview: null };
    const layout = {
      ...furniture.layout,
      orientation: furniture.layout.orientation as PlaceOrientation,
    } as FurnitureLayout;
    const list = asRules(furniture.compartments);
    const problem = relayoutProblem(list, layout, change);
    if (problem) return { change, problem, preview: null };
    // Its compartments in the trash: new ones are numbered after them too, as the server does
    // (only their numbers count here: no cell, so no hole to move).
    const trashed: Compartment[] = (furniture.trashed ?? []).map((x) => ({
      id: x.id,
      name: '',
      row: 0,
      col: 0,
      rows: 1,
      cols: 1,
      n: x.n,
      codes: [],
      shortIds: [],
      parts: [],
    }));
    const preview = relayoutCompartments(
      list,
      layout,
      change,
      mode === 'renumber',
      { name: null, code: null, parent: null },
      trashed,
    );
    return { change, problem: null, preview };
  }, [kind, rows, cols, rowsAt, colsAt, mode, furniture]);
  const preview = plan.preview;
  const byId = new Map(furniture.compartments.map((c) => [c.id, c]));
  const removed = (preview?.removed ?? []).map((c) => byId.get(c.id) as FurnitureCompartment);
  const holding = removed.some((c) => c.things + (c.places ?? 0) > 0);
  const stays = (preview?.kept ?? [])
    .map((c) => byId.get(c.id) as FurnitureCompartment)
    .sort((a, b) => a.n - b.n);
  // A compartment chosen before the size changed may be taken out now: the furniture, then.
  const dest = stays.some((c) => c.id === contentsTo) ? contentsTo : place.id;
  const made = new Set((preview?.made ?? []).map((c) => c.id));

  const hint = (() => {
    const p = plan.problem;
    if (!p) return null;
    if (p.reason === 'nothing') return t`Nothing to change yet: choose another size or kind.`;
    if (p.reason === 'cut') {
      const name = isolate(p.name);
      return t`Split ${name} first, or keep all its rows and columns.`;
    }
    const side = fmt.num(PLACE_LAYOUT_LIMITS.side);
    const most = fmt.num(PLACE_LAYOUT_LIMITS.cells);
    const count = fmt.num(PLACE_LAYOUT_LIMITS.count);
    return t`A grid is 1 to ${side} across and up, at most ${most} cubes; shelves and drawers 1 to ${count}.`;
  })();

  const holds = (c: FurnitureCompartment) => {
    const parts = [
      ...(c.things > 0 ? [plural(c.things, { one: '# thing', other: '# things' })] : []),
      ...((c.places ?? 0) > 0
        ? [plural(c.places ?? 0, { one: '# place', other: '# places' })]
        : []),
    ];
    return parts.length > 0 ? parts.join(fmt.sep) : t({ message: 'empty', context: 'compartment' });
  };

  const apply = useMutation({
    mutationFn: () => {
      const c = plan.change as LayoutChange;
      return furnitureApi.changeLayout(place.id, {
        from: { columns: furniture.columns, rows: furniture.rows },
        kind,
        rows: [...c.rows],
        cols: [...c.cols],
        renumber: mode === 'renumber',
        ...(switched ? { compartmentName: defaultName(kind).trim() } : {}),
        ...(holding && dest !== place.id ? { contentsTo: dest } : {}),
      });
    },
    onSuccess: async ({ auditEvents }) => {
      await refresh();
      offerUndo(
        {
          title: t`Changed the layout of ${unit}`,
          description:
            mode === 'renumber'
              ? t`Renumbered. Print their labels again for the new names.`
              : t`The numbers and codes are as they were.`,
        },
        auditEvents,
      );
      onClose();
    },
  });

  // Which end rows (columns) come off, or new ones go, once the count differs.
  const ends = (axis: 'rows' | 'cols') => {
    const now = axis === 'rows' ? furniture.rows : furniture.columns;
    const next = axis === 'rows' ? rows : cols;
    if (!next || next === now) return null;
    const more = next > now;
    const label =
      axis === 'cols'
        ? more
          ? t`New columns go`
          : t`Columns taken out`
        : !grid
          ? more
            ? t`New ones go`
            : t`Taken out`
          : more
            ? t`New rows go`
            : t`Rows taken out`;
    return (
      <Segmented<'end' | 'start'>
        label={label}
        value={axis === 'rows' ? rowsAt : colsAt}
        onChange={axis === 'rows' ? setRowsAt : setColsAt}
        oneRow
        options={
          axis === 'rows'
            ? [
                { id: 'end', label: t`At the bottom` },
                { id: 'start', label: t`At the top` },
              ]
            : [
                { id: 'end', label: t`At the right` },
                { id: 'start', label: t`At the left` },
              ]
        }
      />
    );
  };

  const numeric = { inputMode: 'numeric' as const, dir: 'ltr' };
  const across = preview ? fmt.num(preview.grid.columns) : '';
  const up = preview ? fmt.num(preview.grid.rows) : '';
  const destinations = [
    { id: place.id, name: place.name },
    ...stays.map((c) => ({ id: c.id, name: c.name })),
  ];
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Change the layout of ${unit}`}>
      {({ close }) => (
        <div className="grid gap-4">
          <Segmented<PlaceLayoutKind>
            label={t`Its compartments are`}
            value={kind}
            onChange={setKind}
            oneRow
            options={[
              { id: 'grid', label: t`Cubes` },
              { id: 'levels', label: t`Shelves` },
              { id: 'drawers', label: t`Drawers` },
            ]}
          />
          {grid ? (
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label={t`Across`}
                value={colsText}
                onChange={(v) => setColsText(v.replace(/\D/g, ''))}
                inputProps={numeric}
              />
              <TextField
                label={t`Up`}
                value={rowsText}
                onChange={(v) => setRowsText(v.replace(/\D/g, ''))}
                inputProps={numeric}
              />
            </div>
          ) : (
            <TextField
              label={kind === 'drawers' ? t`Drawers` : t`Shelves`}
              value={rowsText}
              onChange={(v) => setRowsText(v.replace(/\D/g, ''))}
              inputProps={numeric}
            />
          )}
          {ends('rows')}
          {ends('cols')}
          <ChoiceCards<'renumber' | 'keep'>
            label={t`Its compartments`}
            value={mode}
            onChange={setMode}
            options={[
              {
                id: 'renumber',
                title: t`Renumber`,
                body: t`Each gets the number and code of where it now stands, top left first. Printed labels stay with theirs; a code whose place is gone is freed.`,
              },
              {
                id: 'keep',
                title: t`Keep the codes`,
                body: t`Each keeps its number, name and codes; new ones are numbered after them.`,
              },
            ]}
          />
          {hint ? <Notice tone="warn">{hint}</Notice> : null}
          {preview ? (
            <figure className="m-0 grid gap-2">
              <figcaption className="text-small text-ink-2">
                <Trans>
                  {across} across, {up} up, counted from the top left, row by row
                </Trans>
              </figcaption>
              <Grid
                furniture={preview.grid}
                cells={[...preview.kept, ...preview.made]}
                label={t`Compartments after the change`}
                render={(id) => {
                  const c = [...preview.kept, ...preview.made].find((x) => x.id === id);
                  const fresh = made.has(id);
                  return (
                    <span
                      className={cn(
                        CELL,
                        'h-full',
                        fresh ? 'border-dashed border-ink-3 bg-surface' : 'border-line bg-sunken',
                      )}
                    >
                      <span className="font-semibold">{fmt.num(c?.n ?? 0)}</span>
                      {fresh ? (
                        <span className="text-[11px] text-ink-3">
                          <Trans context="compartment">New</Trans>
                        </span>
                      ) : null}
                    </span>
                  );
                }}
              />
            </figure>
          ) : null}
          {removed.length > 0 ? (
            <div className="grid gap-1">
              <p id={takenId} className="m-0 text-small font-medium text-ink">
                <Trans>Taken out</Trans>
              </p>
              <ul
                aria-labelledby={takenId}
                className="m-0 grid list-none gap-0.5 p-0 text-small text-ink-2"
              >
                {[...removed]
                  .sort((a, b) => a.n - b.n)
                  .map((c) => {
                    const name = <bdi>{c.name}</bdi>;
                    const what = holds(c);
                    return (
                      <li key={c.id}>
                        <Trans>
                          {name}: {what}
                        </Trans>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ) : null}
          {holding ? (
            <>
              <Select<(typeof destinations)[number]>
                label={t`What is in them goes to`}
                items={destinations}
                value={dest}
                onChange={(key) => setContentsTo(String(key))}
              >
                {(item) => (
                  <SelectItem id={item.id} textValue={item.name}>
                    <bdi>{item.name}</bdi>
                  </SelectItem>
                )}
              </Select>
              <p className="m-0 text-small text-ink-2">
                <Trans>Nothing is put in the trash but the empty compartments.</Trans>
              </p>
            </>
          ) : null}
          {apply.error ? <Notice tone="danger">{failedText(apply.error)}</Notice> : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              isDisabled={!preview || !mode || !online}
              isPending={apply.isPending}
              onPress={() => apply.mutate()}
            >
              <Trans>Apply</Trans>
            </Button>
          </DialogFooter>
        </div>
      )}
    </Sheet>
  );
}
