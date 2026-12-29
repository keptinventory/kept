/**
 * A window a link can open: `/t/2HX9RB?sheet=move`. The address only asks for it. The parameter
 * comes off in place first, and then the window opens as any other does, with the one history entry
 * CloseOnBack gives it. While it also stayed in the address, an open window had two entries and
 * closing it took off one, so the next Back opened it again (#821).
 */
import { useEffect, useRef, useState } from 'react';

export function useAddressSheet<T extends string>(
  asked: T | undefined,
  /** Takes the parameter off the address, replacing the entry it is on. */
  clear: () => void,
  /** What the window is about: on the next thing's page it is closed. */
  subject = '',
): [T | null, (sheet: T | null) => void] {
  const [open, setOpen] = useState<{ sheet: T; subject: string } | null>(null);
  const setSheet = (sheet: T | null) => setOpen(sheet && { sheet, subject });
  const waiting = useRef<T | null>(null);
  const clearing = useRef(clear);
  clearing.current = clear;
  useEffect(() => {
    if (asked) {
      waiting.current = asked;
      clearing.current();
    } else if (waiting.current) {
      setOpen({ sheet: waiting.current, subject });
      waiting.current = null;
    }
  }, [asked, subject]);
  return [open?.subject === subject ? open.sheet : null, setSheet];
}
