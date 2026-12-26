/**
 * A "Several choices" field (#820): the type's options in a drop-down that stays open while
 * several are chosen and filters as you type, and the chosen ones below it, each with its own
 * remove button. A value the type no longer offers is listed too, so it can be taken off
 * (`validate` asks for that when the field changes: the server refuses it).
 */
import { useLingui } from '@lingui/react/macro';
import { useRef } from 'react';
import { XIcon } from '@/components/icons';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';

export function ChoicesInput({
  label,
  options,
  value: chosen,
  onChange,
  id,
  autoFocus,
  errorMessage,
}: {
  label: string;
  options: readonly string[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  id: string;
  autoFocus: boolean;
  errorMessage?: string;
}) {
  const { t } = useLingui();
  const field = useRef<HTMLDivElement>(null);
  // The chosen keep their order and a new one goes last, so taking one off and putting it back is
  // the only thing that reorders them.
  const change = (keys: Iterable<string | number>) => {
    const next = new Set([...keys].map(String));
    onChange([
      ...chosen.filter((v) => next.has(v) || !options.includes(v)),
      ...options.filter((o) => next.has(o) && !chosen.includes(o)),
    ]);
  };
  const remove = (button: HTMLButtonElement, value: string) => {
    // The button goes away with its choice: the next one takes the focus, then the box.
    const buttons = [...(field.current?.querySelectorAll('li button') ?? [])] as HTMLElement[];
    const at = buttons.indexOf(button);
    const next = buttons[at + 1] ?? buttons[at - 1] ?? field.current?.querySelector('input');
    next?.focus();
    onChange(chosen.filter((v) => v !== value));
  };
  return (
    <div ref={field} className="grid gap-2">
      <Combobox<ComboboxOption, 'multiple'>
        label={label}
        selectionMode="multiple"
        items={options.map((o) => ({ id: o, label: o }))}
        value={[...chosen]}
        onChange={change}
        id={id}
        autoFocus={autoFocus}
        {...(errorMessage ? { errorMessage, isInvalid: true } : {})}
      />
      {chosen.length > 0 ? (
        <ul aria-label={label} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {chosen.map((value) => (
            <li
              key={value}
              className="inline-flex min-h-9 max-w-full items-center rounded-full border border-line bg-surface ps-3 text-[13px] font-medium text-ink"
            >
              <bdi className="min-w-0 py-1 [overflow-wrap:anywhere]">{value}</bdi>
              <button
                type="button"
                aria-label={t`Remove ${value}`}
                onClick={(e) => remove(e.currentTarget, value)}
                className="grid min-h-9 w-9 shrink-0 cursor-pointer place-items-center self-stretch rounded-e-full text-ink-3 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info"
              >
                <XIcon aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
