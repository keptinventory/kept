/** A row on a place's page that does something (Count here, Rename, Move…): an icon tile, a
 * title and a line under it, as a link for a URL or a button for an action. */
import type { ReactNode } from 'react';
import { Row } from '@/components/page';

export function ActionRow({
  icon,
  title,
  subtitle,
  href,
  onPress,
  danger = false,
  muted = false,
  trailing,
}: {
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  href?: string;
  onPress?: () => void;
  danger?: boolean;
  /** Greyed out: it can't be done here, and the line under it says what to do first. */
  muted?: boolean;
  trailing?: ReactNode;
}) {
  const row = (
    <Row
      leading={
        <span
          aria-hidden="true"
          className={`grid size-10 shrink-0 place-items-center rounded-[10px] bg-sunken [&_svg]:size-5 ${danger ? 'text-danger' : muted ? 'text-ink-3' : 'text-ink-2'}`}
        >
          {icon}
        </span>
      }
      title={
        <span className={danger ? 'text-danger' : muted ? 'text-ink-3' : undefined}>{title}</span>
      }
      subtitle={subtitle}
      trailing={trailing}
    />
  );
  const interactive =
    'block w-full cursor-pointer bg-transparent p-0 text-start outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info';
  return (
    <li>
      {href ? (
        <a href={href} className={`${interactive} no-underline`}>
          {row}
        </a>
      ) : onPress ? (
        <button type="button" onClick={onPress} className={interactive}>
          {row}
        </button>
      ) : (
        row
      )}
    </li>
  );
}
