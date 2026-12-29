/**
 * A rack's elevation (#373, #484): the rack from the front or the rear, top to bottom, each piece
 * of gear at its units and the free units between them in runs, so a 42U rack with six pieces is
 * a handful of rows. Units are written as the rails print them (U12, Western digits, left to
 * right) in every language, in the rack's numbering. The rack's front as it stands: physical,
 * never mirrored in Arabic.
 *
 * Read-only here, and in the precache, so a rack reads offline from the phone's copy
 * (offline-pages.tsx, #484). The rack's page (rack.tsx, on demand) adds what changes it through
 * the props: a Change button, Put something here, dragging and the keyboard.
 */
import {
  type ElevationRow,
  elevationOf,
  type FitAnswer,
  type Gear,
  type RackFace,
  shownRange,
  shownUnit,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { type LiHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';
import type { RackAt } from '@/api/inventory/types';
import { Section } from '@/components/page';
import { FitLine } from '@/components/things/size';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

export type Numbered = { units: number; numbering: 'bottom' | 'top' };

export type ElevationGear = {
  id: string;
  name: string;
  shortCode: string | null;
  units: number | null;
  at: RackAt | null;
  fit?: FitAnswer | null;
};

/** The units a piece covers as the rails print them: "U12", or "U11–U12". */
export function unitsLabel(rack: Numbered, u: number, units: number): string {
  const { from, to } = shownRange(rack, u, units);
  return from === to ? `U${from}` : `U${from}–U${to}`;
}

/** What the rack is, in words: "12 units, U1 at the bottom". */
export function useRackCaption() {
  return ({ units, numbering }: Numbered): string =>
    numbering === 'top'
      ? plural(units, { one: '# unit, U1 at the top', other: '# units, U1 at the top' })
      : plural(units, { one: '# unit, U1 at the bottom', other: '# units, U1 at the bottom' });
}

/** A row's key, the same in the elevation and in what the page keeps about it. */
export const rowKey = (row: ElevationRow) => (row.kind === 'gear' ? row.id : `e${row.from}`);

/** Whether `row` covers unit `shown` (the rack's numbering). */
function covers(rack: Numbered, row: ElevationRow, shown: number): boolean {
  const u = shownUnit(rack, shown);
  if (row.kind === 'empty') return u >= row.from && u <= row.to;
  return u >= Math.floor(row.u) && u < row.u + Math.max(row.units, 0.5);
}

const ROW =
  'grid min-h-11 grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)_auto] items-center gap-3 rounded-md border px-3 py-1.5 text-small';

export type RackElevationProps = {
  rack: Numbered;
  gear: readonly ElevationGear[];
  face: RackFace;
  /** A unit opened by its address (`?u=12`): its row is marked and scrolled to. */
  marked?: number | undefined;
  /** The end of a gear row (Change, Move). */
  gearEnd?: (g: ElevationGear) => ReactNode;
  /** The end of an empty run (Put something here). */
  emptyEnd?: (row: Extract<ElevationRow, { kind: 'empty' }>) => ReactNode;
  /** Under a row (a refused drop's sentence). */
  under?: (row: ElevationRow) => ReactNode;
  /** More attributes on a row (dragging). */
  rowProps?: (row: ElevationRow) => LiHTMLAttributes<HTMLLIElement>;
  /** A row's look while something is dragged or moved onto it. */
  rowTone?: (row: ElevationRow) => 'target' | 'moving' | null;
};

export function RackElevation({
  rack,
  gear,
  face,
  marked,
  gearEnd,
  emptyEnd,
  under,
  rowProps,
  rowTone,
}: RackElevationProps) {
  const { t } = useLingui();
  const pieces: Gear[] = gear.map((g) => ({ id: g.id, units: g.units, at: g.at }));
  const byId = new Map(gear.map((g) => [g.id, g]));
  const rows = elevationOf(rack, pieces, face);
  const markedRef = useRef<HTMLLIElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolled to once, when the unit is named
  useEffect(() => {
    markedRef.current?.scrollIntoView?.({ block: 'center' });
  }, [marked]);

  return (
    // The rack's front as it stands, top first: physical, never mirrored.
    <ol dir="ltr" aria-label={t`Rack`} className="m-0 grid list-none gap-1 p-0">
      {rows.map((row) => {
        const isMarked = marked !== undefined && covers(rack, row, marked);
        const tone = rowTone?.(row) ?? null;
        const extra = rowProps?.(row) ?? {};
        const mark = isMarked
          ? { ref: markedRef, 'aria-current': 'location' as const }
          : ({} as Record<string, never>);
        const toneClass =
          tone === 'target'
            ? 'outline-2 outline-info outline-dashed'
            : tone === 'moving'
              ? 'outline-2 outline-info'
              : isMarked
                ? 'outline-2 outline-info'
                : '';
        const below = under?.(row);
        if (row.kind === 'empty') {
          const label = unitsLabel(rack, row.from, row.to - row.from + 1);
          return (
            <li key={rowKey(row)} data-from={row.from} data-to={row.to} {...extra} {...mark}>
              <div className={cn(ROW, 'border-line bg-sunken text-ink-3', toneClass)}>
                <span className="tabular-nums">{label}</span>
                <span dir="auto">
                  <Trans>Empty</Trans>
                </span>
                {emptyEnd?.(row) ?? <span />}
              </div>
              {below}
            </li>
          );
        }
        const g = byId.get(row.id) as ElevationGear;
        return (
          <li key={rowKey(row)} {...extra} {...mark}>
            <div className={cn(ROW, 'border-ink-3 bg-surface', toneClass)}>
              <span className="tabular-nums text-ink-2">{unitsLabel(rack, row.u, row.units)}</span>
              <span dir="auto" className="min-w-0">
                <Link
                  to="/t/$id"
                  params={{ id: g.shortCode ?? g.id }}
                  className="min-w-0 font-medium text-ink [overflow-wrap:anywhere] hover:underline"
                >
                  <bdi dir="auto">{g.name}</bdi>
                </Link>
                {g.at && !g.at.full ? (
                  <span className="block text-[12.5px] text-ink-3">
                    <Trans>Half depth</Trans>
                  </span>
                ) : null}
                {g.fit && !g.fit.fits ? <FitLine answer={g.fit} className="block" /> : null}
              </span>
              {gearEnd?.(g) ?? <span />}
            </div>
            {below}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A rack to read, with nothing to change it: offline from the phone's copy (#484), and on its
 * page when the part that changes it can't be loaded.
 */
export function ReadOnlyRack({
  rack,
  gear,
  marked,
}: {
  rack: Numbered;
  gear: readonly ElevationGear[];
  marked?: number | undefined;
}) {
  const { t } = useLingui();
  const caption = useRackCaption();
  const [face, setFace] = useState<RackFace>('front');
  return (
    <Section title={<Trans>Rack</Trans>}>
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
        <RackElevation rack={rack} gear={gear} face={face} marked={marked} />
      </div>
    </Section>
  );
}
