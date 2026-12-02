/**
 * An icon field: the chosen icon and a button that opens the picker in a sheet. The picker is
 * `React.lazy` (./icon-picker), so its Lucide name list loads only when someone opens it (D80).
 * Picking an icon closes the sheet and returns focus to the button.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { lazy, type ReactNode, Suspense, useId, useState } from 'react';
import { LoadingRows } from '@/components/page';
import { Sheet } from '@/components/places/sheet';
import { TypeIcon } from '@/components/type-icon';
import { Button } from '@/components/ui/button';

const IconPicker = lazy(() => import('./icon-picker'));

export function IconChoice({
  value,
  onChange,
  isDisabled = false,
  isBusy = false,
  label,
  preview,
  suggested,
  actions,
}: {
  value: string;
  onChange: (icon: string) => void;
  /** Hides the buttons: a built-in nobody may change. */
  isDisabled?: boolean;
  /** Keeps Change icon in view but unavailable, while a pick is being saved. */
  isBusy?: boolean;
  label?: string;
  /** What the tile shows instead of `value`'s icon: a location's own icon or its kind's (#393). */
  preview?: ReactNode;
  /** The icons the picker shows first (./icon-picker). */
  suggested?: readonly string[];
  /** More buttons beside Change icon. */
  actions?: ReactNode;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const labelId = useId();
  return (
    <div className="grid gap-1">
      <span id={labelId} className="font-medium text-[14px] text-ink-2">
        {label ?? t`Icon`}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface text-ink"
        >
          {preview ?? <TypeIcon icon={value} />}
        </span>
        {isDisabled ? null : (
          <Button
            variant="secondary"
            size="small"
            aria-describedby={labelId}
            isDisabled={isBusy}
            onPress={() => setOpen(true)}
          >
            <Trans>Change icon</Trans>
          </Button>
        )}
        {isDisabled ? null : actions}
      </div>
      <Sheet isOpen={open} onOpenChange={setOpen} wide title={t`Choose an icon`}>
        {({ close }) => (
          <Suspense fallback={<LoadingRows rows={2} label={t`Loading icons`} />}>
            <IconPicker
              value={value}
              suggested={suggested}
              onChange={(icon) => {
                onChange(icon);
                close();
              }}
            />
          </Suspense>
        )}
      </Sheet>
    </div>
  );
}
