/**
 * Previous, "2 of 12" and Next on a thing's page (#550), beside "Back to <place>". Each button is
 * off at its end of the list (no wrapping round). While the edit form is open the buttons are
 * off too, so a step never drops unsaved changes: the form's own "Save and next" steps instead.
 */
import { useLingui } from '@lingui/react/macro';
import { ChevronEndIcon, ChevronStartIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/lib/format';
import type { ThingSteps } from './steps';

export function ThingStepper({
  steps,
  onStep,
  isDisabled = false,
}: {
  steps: ThingSteps;
  onStep: (to: 'previous' | 'next') => void;
  isDisabled?: boolean;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const position = fmt.num(steps.position);
  const total = fmt.num(steps.total);
  return (
    <nav aria-label={t`Things in the same place`} className="flex shrink-0 items-center gap-1">
      <Button
        variant="ghost"
        size="small"
        aria-label={t`Previous thing`}
        aria-keyshortcuts="["
        isDisabled={isDisabled || !steps.previous}
        onPress={() => onStep('previous')}
      >
        <ChevronStartIcon className="size-4" />
      </Button>
      <span className="whitespace-nowrap text-[12.5px] text-ink-2 tabular-nums">
        {t`${position} of ${total}`}
      </span>
      <Button
        variant="ghost"
        size="small"
        aria-label={t`Next thing`}
        aria-keyshortcuts="]"
        isDisabled={isDisabled || !steps.next}
        onPress={() => onStep('next')}
      >
        <ChevronEndIcon className="size-4" />
      </Button>
    </nav>
  );
}
