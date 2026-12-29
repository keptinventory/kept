/**
 * Names the server leaves to the client: built-in place kinds (D33) and built-in types (D154)
 * arrive with `name: null` and a key, and are shown in the reader's language.
 */
import { builtinTypeName } from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import { useCallback } from 'react';
import type { BuiltinPlaceKind, PlaceNode, TypeRef } from '@/api/inventory/types';
import { usePrefs } from '@/lib/prefs';

/** The built-in kinds the "Room or spot" sheet offers, in its order; furniture and its
 * compartments come from a place template (#238). */
export const PLACE_KINDS: readonly BuiltinPlaceKind[] = ['room', 'zone', 'closet', 'floor'];

/** Their icons (the static set in components/type-icon.tsx, as the server seeds them). */
export const PLACE_KIND_ICONS: Record<string, string> = {
  floor: 'lucide:layers',
  room: 'lucide:door-open',
  zone: 'lucide:square-dashed',
  closet: 'tabler:hanger',
  // #238: furniture made from a place template, and its compartments.
  furniture: 'lucide:library-big',
  cube: 'lucide:grid-2x2',
  shelf: 'lucide:rows-3',
  drawer: 'lucide:archive',
};

/** The icon a place shows: its own, its kind's, or the Unplaced area's dashed circle (D118). */
export function placeIcon(
  place: Pick<PlaceNode, 'icon' | 'kindKey' | 'kindIcon' | 'isUnplaced'>,
): string {
  if (place.isUnplaced) return 'lucide:circle-dashed';
  return place.icon ?? place.kindIcon ?? PLACE_KIND_ICONS[place.kindKey] ?? 'lucide:map-pin';
}

export function usePlaceKindLabels(): Record<BuiltinPlaceKind, string> {
  const { t } = useLingui();
  return {
    floor: t`Floor`,
    room: t`Room`,
    zone: t`Spot`,
    closet: t`Closet`,
    furniture: t`Furniture`,
    cube: t`Cube`,
    shelf: t`Shelf`,
    drawer: t`Drawer`,
  };
}

/** A place's kind as a word; an account's own kind key is shown as it is. */
export function usePlaceKindName() {
  const labels = usePlaceKindLabels();
  return (kindKey: string) => labels[kindKey as BuiltinPlaceKind] ?? kindKey;
}

/**
 * A place's display name, or a path step's: the Unplaced area is a system place, named in the
 * reader's language, and a box on a path may have no name yet (the server sends '').
 */
export function usePlaceName() {
  const { t } = useLingui();
  return useCallback(
    (place: { name: string | null; isUnplaced?: boolean }) =>
      place.isUnplaced ? t`Unplaced` : place.name || t`Untitled`,
    [t],
  );
}

/** A type's display name: its own, or the built-in's name in the reader's language. */
export function useTypeName() {
  const { locale } = usePrefs();
  return (type: Pick<TypeRef, 'name' | 'builtinKey'> | null) => {
    if (!type) return null;
    if (type.name) return type.name;
    return (type.builtinKey ? builtinTypeName(type.builtinKey, locale) : undefined) ?? null;
  };
}
