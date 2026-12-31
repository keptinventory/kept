import { useEffect, useRef } from 'react';

/**
 * After a Save the form refused: the first field with a problem gets the focus, so it is in view
 * however long the form is, and a screen reader reads the field and what is wrong with it (#866).
 * `problems` is the form's own, by field: a new object for each Save. The ref goes on the form.
 * Those it is shown with are no Save's: a form that comes back with its tab leaves the focus there.
 */
export function useGoToProblem(problems: object) {
  const form = useRef<HTMLFormElement>(null);
  const seen = useRef(problems);
  useEffect(() => {
    if (seen.current === problems) return;
    seen.current = problems;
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
