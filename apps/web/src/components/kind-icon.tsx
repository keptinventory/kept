import type { LocationKind } from '@/api/types';
import {
  BoxIcon,
  BriefcaseIcon,
  BuildingIcon,
  GarageIcon,
  HouseIcon,
  PalmIcon,
  PersonIcon,
} from '@/components/icons';
import { LOCATION_STATIC_ICONS, TypeIcon } from '@/components/type-icon';

/**
 * A location's icon: the one chosen for it in Location settings → General (#393), from the icon
 * set types use, or else one icon per location kind ("kind icon"), as before. The kind icon also
 * stands in while a chosen Lucide icon loads, and offline when it never has. Decorative.
 */
export function KindIcon({
  kind,
  icon,
  className,
}: {
  kind: LocationKind;
  /** `lucide:<name>`, `tabler:<name>` or `kept:<name>`; null or absent shows the kind's icon. */
  icon?: string | null | undefined;
  className?: string;
}) {
  const own = <KindGlyph kind={kind} className={className} />;
  if (!icon) return own;
  return <TypeIcon icon={icon} className={className} fallback={own} />;
}

function KindGlyph({ kind, className }: { kind: LocationKind; className?: string | undefined }) {
  // Marked, so a test can tell the kind icon from a chosen one standing in for it.
  const p = { 'data-kind-icon': kind, ...(className ? { className } : {}) };
  switch (kind) {
    case 'personal':
      return <PersonIcon {...p} />;
    case 'apartment':
      return <BuildingIcon {...p} />;
    case 'home':
      return <HouseIcon {...p} />;
    case 'garage':
      return <GarageIcon {...p} />;
    case 'office':
      return <BriefcaseIcon {...p} />;
    case 'vacation_home':
      return <PalmIcon {...p} />;
    default:
      return <BoxIcon {...p} />;
  }
}

/** The icons offered first for a location (#393): buildings and places, not the things'. All
 * static (components/type-icon.tsx), so a chosen one shows at once and offline. */
export const LOCATION_ICONS: readonly string[] = Object.keys(LOCATION_STATIC_ICONS);
