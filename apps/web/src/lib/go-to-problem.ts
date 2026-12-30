import { useEffect, useRef } from 'react';

/**
 * After a Save the form refused: the first field with a problem gets the focus, so it is in view
 * however long the form is, and a screen reader reads the field and what is wrong with it (#866).
 * `problems` is the form's own, by field: a new object for each Save. The ref goes on the form.
 */
export function useGoToProblem(problems: object) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(problems).length === 0) return;
    const field = form.current?.querySelector<HTMLElement>(
      // A date is marked on its parts: the day, the month and the year.
      ':is(input, textarea, button, [role="spinbutton"])[aria-invalid="true"]',
    );
    field?.focus({ preventScroll: true });
    // Not at the very edge, where the bar at the top of the page would cover it.
    field?.scrollIntoView?.({ block: 'center' });
  }, [problems]);
  return form;
}
