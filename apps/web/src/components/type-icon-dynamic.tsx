/**
 * Any Lucide icon by name, for custom types (TypeIcon's lazy branch). Imported only through
 * `React.lazy`, so `lucide-react/dynamic` and its per-icon chunks stay out of the entry bundle.
 * An unknown name renders the generic box instead of throwing, or the caller's `fallback` (a
 * location's kind icon, #393).
 */
import { Box } from 'lucide-react';
import { DynamicIcon, type IconName, iconNames } from 'lucide-react/dynamic';
import type { ReactNode } from 'react';

const known = new Set<string>(iconNames);

export default function LucideByName({
  name,
  fallback,
  ...props
}: {
  name: string;
  /** What stands in for an unknown name or an icon that can't load; the generic box if absent. */
  fallback?: ReactNode;
  className?: string;
  strokeWidth?: number | string;
}) {
  const standIn = () => (fallback === undefined ? <Box {...props} aria-hidden /> : <>{fallback}</>);
  if (!known.has(name)) return standIn();
  return <DynamicIcon name={name as IconName} {...props} aria-hidden fallback={standIn} />;
}
