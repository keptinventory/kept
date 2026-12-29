/**
 * The two rows of a browse list (frames 02, 1–2): a place ("Tool wall, 9 things,
 * 2 places", with a chevron) and a thing (icon or photo, name, the ID chip, "× 3", its derived
 * states, and where it is when the list spans depths). Both are links by id. Names are user text
 * and bidi-isolated; nothing is cut off with an ellipsis (phones never trim).
 */
import { Plural, Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import type { PathStep, PlaceNode, ThingRow } from '@/api/inventory/types';
import { ChevronEndIcon } from '@/components/icons';
import { LabelTape } from '@/components/id-chip';
import type { TileSize } from '@/components/list-surface';
import { StatusPill } from '@/components/status-pill';
import { TagChips } from '@/components/tags/chip';
import { TypeIcon } from '@/components/type-icon';
import { addressOf } from '@/lib/address';
import { sep, useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePlaceName, useTypeName } from './labels';
import { PlaceIcon } from './place-icon';
import { TemplateMark } from './template-picture';

export const rowLink =
  'flex min-h-[60px] min-w-0 flex-1 items-center gap-3 px-3.5 py-2 text-ink outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info';

/** A row's icon or photo; one definite grid cell keeps a tall photo centred in it (#628). */
export function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid grid-cols-1 grid-rows-1 size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-sunken text-ink-3 [&_svg]:size-5',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** "9 things, 2 places", in the reader's digits (D143, through Lingui's `#`). */
export function PlaceCounts({ place }: { place: Pick<PlaceNode, 'thingCount' | 'childCount'> }) {
  const things = place.thingCount;
  const places = place.childCount;
  if (things === 0 && places === 0) return <Trans>Empty</Trans>;
  return (
    <>
      {things > 0 ? <Plural value={things} one="# thing" other="# things" /> : null}
      {things > 0 && places > 0 ? sep() : null}
      {places > 0 ? <Plural value={places} one="# place" other="# places" /> : null}
    </>
  );
}

export function PlaceRowView({ place, trailing }: { place: PlaceNode; trailing?: ReactNode }) {
  const nameOf = usePlaceName();
  return (
    <div className="flex items-center">
      <Link to="/p/$id" params={{ id: addressOf(place) }} className={rowLink}>
        <Tile className="relative">
          {place.thumbUrl ? (
            <img src={place.thumbUrl} alt="" className="size-full object-cover" />
          ) : (
            <PlaceIcon place={place} />
          )}
          {place.thumbUrl && place.thumbFromTemplate ? <TemplateMark /> : null}
        </Tile>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-semibold text-[15px] leading-snug [overflow-wrap:anywhere]">
            <bdi>{nameOf(place)}</bdi>
          </span>
          <span className="text-small text-ink-2">
            <PlaceCounts place={place} />
          </span>
        </span>
        <ChevronEndIcon className="size-5 shrink-0 text-ink-3" />
      </Link>
      {trailing}
    </div>
  );
}

/** A box's "2 things", at the end of its row, as the place tree shows it (#321). */
function BoxCount({ things }: { things: number }) {
  return (
    <span className="shrink-0 ps-2 text-small text-ink-3">
      <Plural value={things} one="# thing" other="# things" />
    </span>
  );
}

/** A tile's link, its picture's box and its name, per size (#139); Medium is the 1.1 tile. */
const tileLink =
  'grid content-start rounded-[10px] p-1 text-ink outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:outline-info';
const tileGap: Record<TileSize, string> = { small: 'gap-1', medium: 'gap-1.5', large: 'gap-2' };
const tilePicture: Record<TileSize, string> = {
  small: 'aspect-square [&_svg]:size-6',
  medium: 'aspect-square [&_svg]:size-8',
  large: 'aspect-[4/3] [&_svg]:size-10',
};
const tileName: Record<TileSize, string> = {
  small: 'text-[13px] leading-tight',
  medium: 'text-small leading-snug',
  large: 'text-[15px] leading-snug',
};

/**
 * A place as a grid tile (1.1): its cover photo (#435), else its kind's icon, in a square, its
 * name and what it holds. Small is the name alone; Large is a wider picture (#139).
 */
export function PlaceTile({ place, size = 'medium' }: { place: PlaceNode; size?: TileSize }) {
  const nameOf = usePlaceName();
  return (
    <Link
      to="/p/$id"
      params={{ id: addressOf(place) }}
      data-tile-size={size}
      className={cn(tileLink, tileGap[size])}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative grid grid-cols-1 grid-rows-1 w-full place-items-center overflow-hidden rounded-lg border border-line bg-surface text-ink-3',
          // A place's icon in a Large tile stays a band, not a page of space; its cover photo
          // takes a thing's photo's shape.
          size === 'large' && !place.thumbUrl ? 'aspect-[2/1] [&_svg]:size-10' : tilePicture[size],
        )}
      >
        {place.thumbUrl ? (
          <img src={place.thumbUrl} alt="" className="size-full object-cover" />
        ) : (
          <PlaceIcon place={place} />
        )}
        {place.thumbUrl && place.thumbFromTemplate ? (
          <TemplateMark label={size === 'large'} />
        ) : null}
      </span>
      <span className={cn('font-semibold [overflow-wrap:anywhere]', tileName[size])}>
        <bdi>{nameOf(place)}</bdi>
      </span>
      {size === 'small' ? null : (
        <span className="text-small text-ink-2">
          <PlaceCounts place={place} />
        </span>
      )}
    </Link>
  );
}

/** A thing's type, in the reader's language: the row's quiet secondary text, never the amber of a
 * printed label's tape (#271). Nothing for a thing without a type. */
export function TypeText({
  thing,
  before = false,
}: {
  thing: Pick<ThingRow, 'type'>;
  before?: boolean;
}) {
  const typeName = useTypeName();
  const name = typeName(thing.type);
  if (!name) return null;
  return (
    <span data-thing-type="" className="text-small text-ink-2 [overflow-wrap:break-word]">
      <bdi>{name}</bdi>
      {/* Followed by the path ("Cable, Office › Desk drawer"): the language's separator, kept on
          the type's line. */}
      {before ? <span aria-hidden="true">{sep().trimEnd()}</span> : null}
    </span>
  );
}

/** "Office › Desk drawer › Cable box". */
export function PathText({ path }: { path: PathStep[] }) {
  const placeName = usePlaceName();
  return (
    <span className="text-small text-ink-2 [overflow-wrap:anywhere]">
      {path.map((s, i) => (
        <span key={s.id}>
          {i > 0 ? <span aria-hidden="true"> › </span> : null}
          <bdi>{placeName(s)}</bdi>
        </span>
      ))}
    </span>
  );
}

/**
 * A row's link while its list is selecting: a click or a tap ticks the row instead of opening it.
 * It stays a link, so Cmd/Ctrl-click still opens the thing in a new tab, and Enter opens it from
 * the keyboard, where the checkbox has a stop of its own (a click made by a key has no `detail`).
 */
const pickOnClick = (onPick: (shift: boolean) => void) => ({
  onClick: (e: MouseEvent) => {
    if (e.detail === 0 || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    onPick(e.shiftKey);
  },
  // Shift-click selects rows, not the text between them.
  onMouseDown: (e: MouseEvent) => {
    if (e.shiftKey) e.preventDefault();
  },
});

export function ThingRowView({
  thing,
  showPath = false,
  leading,
  onPick,
  contentCount,
  badge,
}: {
  thing: ThingRow;
  /** The list spans depths (a location's things): say where each one is. */
  showPath?: boolean;
  /** A selection checkbox, before the link. */
  leading?: ReactNode;
  /** While selecting: a click anywhere on the row ticks it. See `pickOnClick`. */
  onPick?: ((shift: boolean) => void) | undefined;
  /** A word on the row's own state in the list: "Not saved yet" while a change is staged. */
  badge?: ReactNode;
  /** A box's count of what is directly in it, as the place tree shows it (#321). */
  contentCount?: number | undefined;
}) {
  const f = useFormat();
  const hasType = !!useTypeName()(thing.type);
  const tape = !!(thing.labelPrinted && thing.shortCode);
  const path = showPath && thing.path.length > 0;
  return (
    <div className="flex items-center">
      {leading}
      <Link
        to="/t/$id"
        params={{ id: addressOf(thing) }}
        className={rowLink}
        {...(onPick ? pickOnClick(onPick) : {})}
      >
        <Tile>
          {thing.thumbUrl ? (
            <img src={thing.thumbUrl} alt="" className="size-full object-cover" />
          ) : (
            <TypeIcon icon={thing.type?.icon} />
          )}
        </Tile>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="font-semibold text-[15px] leading-snug [overflow-wrap:anywhere]">
            {thing.name ? <bdi>{thing.name}</bdi> : <Trans>Untitled draft</Trans>}
            {thing.quantity > 1 ? (
              <span className="ms-1.5 font-normal text-ink-2 text-small">
                <span aria-hidden="true">× </span>
                <span className="sr-only">
                  <Trans>quantity</Trans>{' '}
                </span>
                {f.num(thing.quantity)}
              </span>
            ) : null}
          </span>
          {/* Names first: the code shows only as the tape of a printed label. The type leads the
              line (#321), so it adds no line of its own where the row has one. */}
          {hasType || tape || thing.derivedState.length || path || badge ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {badge}
              <TypeText thing={thing} before={path && !tape && !thing.derivedState.length} />
              <LabelTape code={thing.shortCode} printed={thing.labelPrinted} />
              {thing.derivedState.map((s) => (
                <StatusPill key={s} state={s} lifecycle={thing.lifecycle} />
              ))}
              {path ? <PathText path={thing.path} /> : null}
            </span>
          ) : null}
          {/* #209: every tag, wrapping (never cut off); the row is the link, so they aren't. */}
          <TagChips tags={thing.tags ?? []} />
        </span>
        {contentCount === undefined ? null : <BoxCount things={contentCount} />}
      </Link>
    </div>
  );
}

/** A container's thumbnail grid (D195): photos first, the type icon where there is none. */
export function PhotoTile({
  thing,
  size = 'medium',
  showPath = false,
}: {
  thing: ThingRow;
  /** #139: Small is the name alone, Medium adds the tape of a printed label, Large a wider photo
   * and where. */
  size?: TileSize;
  /** The list spans depths (a location's things): a Large tile says where each one is. */
  showPath?: boolean;
}) {
  const hasType = !!useTypeName()(thing.type);
  const path = showPath && thing.path.length > 0;
  return (
    <Link
      to="/t/$id"
      params={{ id: addressOf(thing) }}
      data-tile-size={size}
      className={cn(tileLink, tileGap[size])}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid grid-cols-1 grid-rows-1 w-full place-items-center overflow-hidden rounded-lg bg-sunken text-ink-3',
          tilePicture[size],
        )}
      >
        {thing.thumbUrl ? (
          <img src={thing.thumbUrl} alt="" className="size-full object-cover" />
        ) : (
          <TypeIcon icon={thing.type?.icon} />
        )}
      </span>
      <span
        className={cn(
          '[overflow-wrap:anywhere]',
          size === 'large' ? 'font-semibold' : 'font-medium',
          tileName[size],
        )}
      >
        {thing.name ? <bdi>{thing.name}</bdi> : <Trans>Untitled draft</Trans>}
      </span>
      {/* A Large tile's type and where it is share one wrapping line, type first, as in a row. */}
      {size === 'large' && (hasType || path) ? (
        <span className="flex flex-wrap items-center gap-1.5">
          <TypeText thing={thing} before={path} />
          {path ? <PathText path={thing.path} /> : null}
        </span>
      ) : null}
      {size !== 'small' ? <LabelTape code={thing.shortCode} printed={thing.labelPrinted} /> : null}
      {size !== 'small' ? <TagChips tags={thing.tags ?? []} /> : null}
    </Link>
  );
}
