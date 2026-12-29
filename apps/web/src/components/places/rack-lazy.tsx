/**
 * A rack on its page, a piece of gear's position sheet (#373) and Set up as a rack (#484), loaded
 * on demand: the chunk (vite.config.ts ON_DEMAND_ENTRIES: ./rack.tsx) is out of the precache,
 * fetched the first time a rack's page or a piece of gear's position opens, then kept by the
 * service worker. Offline before that, the rack still reads: its elevation (rack-elevation.tsx)
 * is in the precache, with nothing to change it.
 */
import { type ComponentType, lazy, Suspense } from 'react';
import type { GearSheetProps, RackSectionProps, RackSetupProps } from './rack';
import { ReadOnlyRack } from './rack-elevation';

/** The elevation alone, when the chunk that changes it can't be had. */
function ReadOnly({ place, marked }: RackSectionProps) {
  return place.rack ? (
    <ReadOnlyRack rack={place.rack} gear={place.rack.gear} marked={marked} />
  ) : null;
}

const LazySection = lazy<ComponentType<RackSectionProps>>(() =>
  import('./rack').then((m) => ({ default: m.RackSection })).catch(() => ({ default: ReadOnly })),
);

const LazySheet = lazy<ComponentType<GearSheetProps>>(() =>
  import('./rack').then((m) => ({ default: m.GearSheet })).catch(() => ({ default: () => null })),
);

const LazySetup = lazy<ComponentType<RackSetupProps>>(() =>
  import('./rack').then((m) => ({ default: m.RackSetup })).catch(() => ({ default: () => null })),
);

/** A rack's elevation; nothing for any other place. */
export function RackSection(props: RackSectionProps) {
  if (!props.place.rack) return null;
  return (
    <Suspense fallback={null}>
      <LazySection {...props} />
    </Suspense>
  );
}

/** Where a piece of gear sits in its rack (the thing page, the map card). */
export function GearSheet(props: GearSheetProps) {
  return (
    <Suspense fallback={null}>
      <LazySheet {...props} />
    </Suspense>
  );
}

/** Set up as a rack, for a place drawn as a rack shape on the map (#484). */
export function RackSetup(props: RackSetupProps) {
  if (!props.place.drawnAsRack || props.place.rack) return null;
  return (
    <Suspense fallback={null}>
      <LazySetup {...props} />
    </Suspense>
  );
}
