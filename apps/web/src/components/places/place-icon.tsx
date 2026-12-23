/**
 * A place's icon: its own, or its kind's. The kind's stands in while a chosen Lucide icon loads,
 * and offline when it never has, as a location's does (#393).
 */
import type { PlaceNode } from '@/api/inventory/types';
import { TypeIcon } from '@/components/type-icon';
import { PLACE_KIND_ICONS, placeIcon } from './labels';

/** What the icon picker shows a place first: the kinds' icons, then furniture and rooms. */
export const PLACE_ICONS: readonly string[] = [
  ...Object.values(PLACE_KIND_ICONS),
  'lucide:shelving-unit',
  'lucide:sofa',
  'lucide:armchair',
  'lucide:bed-double',
  'lucide:bed',
  'lucide:lamp',
  'lucide:lamp-desk',
  'lucide:monitor',
  'lucide:tv',
  'lucide:book-open',
  'lucide:shirt',
  'lucide:footprints',
  'lucide:refrigerator',
  'lucide:cooking-pot',
  'lucide:utensils',
  'lucide:wine',
  'lucide:washing-machine',
  'lucide:bath',
  'lucide:shower-head',
  'lucide:toilet',
  'lucide:toolbox',
  'lucide:hammer',
  'lucide:server',
  'lucide:car',
  'lucide:trees',
];

export function PlaceIcon({
  place,
  className,
}: {
  place: Pick<PlaceNode, 'icon' | 'kindKey' | 'kindIcon' | 'isUnplaced'>;
  className?: string;
}) {
  const cls = className ? { className } : {};
  const builtin = <TypeIcon icon={placeIcon({ ...place, icon: null, kindIcon: null })} {...cls} />;
  // The kind may be the account's own, with an icon that loads too.
  const kind = <TypeIcon icon={placeIcon({ ...place, icon: null })} fallback={builtin} {...cls} />;
  return <TypeIcon icon={placeIcon(place)} fallback={kind} {...cls} />;
}
