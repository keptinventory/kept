/**
 * One custom field in a form, by its kind: a thing's (its type's fields), a place's (its kind's,
 * #862) or a template's (#873). The value is in form space (form-model.ts), which also checks it
 * (`customProblem`) and turns it into what the API takes (`customToWire`).
 */
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { ResolvedField } from '@/api/inventory/types';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { ChoicesInput } from './choices-input';
import { type CustomMessages, type FormValue, type Money, splitValues } from './form-model';
import { CurrencyPicker } from './pickers';

/** Nothing chosen: always the same array, as `ChoicesInput` asks. */
const NONE: readonly string[] = [];

/** What `customProblem` says, in the reader's language. */
export function useCustomMessages(): CustomMessages {
  const { t } = useLingui();
  return {
    nameRequired: t`This needs a value.`,
    number: t`Enter a number.`,
    url: t`Enter a web address starting with https://.`,
    amount: t`Enter an amount, like 1250 or 1250.50.`,
    currency: t`A value needs a currency.`,
    date: t`Write each date as year-month-day, like 2026-03-14.`,
    noLongerAChoice: (value: string) => t`“${value}” is no longer a choice. Remove it to save.`,
  };
}

export function CustomInput({
  field,
  label,
  currency = '',
  value,
  onChange,
  id,
  autoFocus,
  errorMessage,
}: {
  field: ResolvedField;
  label: string;
  /** What a money field with no amount yet starts with: the location's. A template has none, and
   * no money field either (D177). */
  currency?: string;
  value: FormValue;
  onChange: (v: FormValue) => void;
  id: string;
  autoFocus: boolean;
  errorMessage?: string;
}) {
  const { t } = useLingui();
  const invalid = errorMessage ? { errorMessage, isInvalid: true } : {};
  // Several values are a list, whatever each of them is (a list of dates is no single date).
  const several = field.kind === 'multi_select' || field.repeatable;
  const withUnit = field.unit ? `${label} (${field.unit})` : label;
  if (several && field.options?.length)
    return (
      <ChoicesInput
        label={withUnit}
        options={field.options}
        value={Array.isArray(value) ? value : NONE}
        onChange={onChange}
        id={id}
        autoFocus={autoFocus}
        {...(errorMessage ? { errorMessage } : {})}
      />
    );
  if (several)
    return (
      <ListInput
        field={field}
        label={withUnit}
        value={value}
        onChange={onChange}
        id={id}
        autoFocus={autoFocus}
        {...(errorMessage ? { errorMessage } : {})}
      />
    );
  if (field.kind === 'boolean')
    return (
      <Switch isSelected={value === true} onChange={onChange} id={id} autoFocus={autoFocus}>
        {label}
      </Switch>
    );
  if (field.kind === 'date')
    return (
      <DatePicker
        label={label}
        value={typeof value === 'string' ? value : null}
        onChange={onChange}
        {...(errorMessage ? { errorMessage } : {})}
      />
    );
  if (field.kind === 'select')
    return (
      <Combobox
        label={label}
        items={(field.options ?? []).map((o) => ({ id: o, label: o }))}
        selectedKey={typeof value === 'string' ? value : null}
        onSelectionChange={(k) => onChange(k ? String(k) : null)}
        {...invalid}
      />
    );
  if (field.kind === 'money') {
    const m = (
      value && typeof value === 'object' && !Array.isArray(value) ? value : { amount: '', currency }
    ) as Money;
    return (
      <fieldset className="m-0 grid gap-2 border-0 p-0 md:grid-cols-[1fr_10rem]">
        <legend className="sr-only">{label}</legend>
        <TextField
          label={label}
          value={m.amount}
          onChange={(x) => onChange({ amount: x, currency: m.currency })}
          inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
          id={id}
          autoFocus={autoFocus}
          {...invalid}
        />
        <CurrencyPicker
          label={t`Currency`}
          value={m.currency || null}
          onChange={(c) => onChange({ amount: m.amount, currency: c ?? '' })}
        />
      </fieldset>
    );
  }
  return (
    <TextField
      label={withUnit}
      value={typeof value === 'string' ? value : ''}
      onChange={onChange}
      inputProps={{
        dir: field.kind === 'url' || field.kind === 'number' ? 'ltr' : 'auto',
        ...(field.kind === 'number' ? { inputMode: 'decimal' as const } : {}),
        ...(field.kind === 'url' ? { inputMode: 'url' as const } : {}),
      }}
      id={id}
      autoFocus={autoFocus}
      {...invalid}
    />
  );
}

/**
 * A repeatable field, or several choices with no options to choose from, typed as one line (#664).
 * The text stays exactly as typed while the field has focus, spaces and commas included. The draft
 * only ever holds the values as a list (`splitValues`), never the text: the list is written on
 * every change, so Save, Enter and Save and next all send what was typed last, whether or not the
 * field was left first (and `validate` checks each value). Leaving the field shows the values
 * tidied. A list the draft gets from elsewhere (a merge after a 412, Keep theirs) replaces the
 * typed text.
 */
function ListInput({
  field,
  label,
  value,
  onChange,
  id,
  autoFocus,
  errorMessage,
}: {
  field: ResolvedField;
  label: string;
  value: FormValue;
  onChange: (v: FormValue) => void;
  id: string;
  autoFocus: boolean;
  errorMessage?: string;
}) {
  const { t } = useLingui();
  const { locale, digits, region } = usePrefs();
  // A number field keeps a decimal comma where the reader writes one (de, fr, …): "2,5, 3".
  const numbers = field.kind === 'number' ? numberLocale(locale, digits, region) : undefined;
  const list = Array.isArray(value) ? value : [];
  const [typed, setTyped] = useState<string | null>(null);
  const current =
    typed !== null && sameList(splitValues(typed, numbers), list) ? typed : list.join(', ');
  return (
    <TextField
      label={label}
      description={t`Separate several with commas.`}
      value={current}
      onChange={(x) => {
        setTyped(x);
        onChange(splitValues(x, numbers));
      }}
      onBlur={() => setTyped(null)}
      inputProps={{ dir: 'auto' }}
      id={id}
      autoFocus={autoFocus}
      {...(errorMessage ? { errorMessage, isInvalid: true } : {})}
    />
  );
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);
