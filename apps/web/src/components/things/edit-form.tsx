/**
 * Edit in place (an explicit Edit opens the fields; Save or Cancel) with D156's
 * field-level conflicts. Save sends only what changed, with `If-Match` of the version the edit
 * started from. On a 412 the editor reads the latest version and runs a three-way merge
 * (lib/three-way.ts) of where the edit started, the form, and the latest:
 *   - a field only the other person changed is taken from theirs, silently;
 *   - a field only I changed keeps mine;
 *   - a field we both changed, differently, opens the conflict sheet ("Alfred changed this since
 *     you opened it": Keep mine, Keep theirs, or Edit).
 * With no conflict left, it saves again on top of the latest version.
 *
 * The type is changed here too (#366): a thing with no type just takes one; from one type to
 * another, the form says which values will be archived before Save (D92, as Change the type
 * does), and the old type's fields leave the form until the new type's arrive with the save.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useCallback, useState } from 'react';
import { isApiError } from '@/api/client';
import { inventoryApi } from '@/api/inventory/queries';
import { useTypeDetail } from '@/api/inventory/thing-api';
import type { ResolvedField, ThingView } from '@/api/inventory/types';
import { useOfferUndo } from '@/components/history/undo';
import { MarkdownField } from '@/components/markdown/markdown-field';
import { useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { useGoToProblem } from '@/lib/go-to-problem';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { type Conflict, merge } from '@/lib/three-way';
import { ChoicesInput } from './choices-input';
import { ConflictSheet, type Resolution } from './conflict-sheet';
import { useThingCtx } from './context';
import {
  editableFields,
  type FieldErrors,
  type FormValue,
  type FormValues,
  formValues,
  isEmptyPatch,
  type Money,
  mergeFields,
  splitValues,
  toPatch,
  validate,
} from './form-model';
import { useConditionLabels } from './labels';
import { useFieldLabel, useTypeName } from './names';
import {
  CurrencyPicker,
  goToOpenName,
  type OpenName,
  RegistryPicker,
  TypePicker,
  useLocationAccountId,
  useTypeOptions,
} from './pickers';
import { RetypeNotice } from './retype-sheet';

type Session = { base: ThingView; baseValues: FormValues; draft: FormValues };
type Pending = { conflicts: Conflict[]; changedBy: string | null };

function setPath(v: FormValues, path: string, value: FormValue): FormValues {
  if (path.startsWith('custom.')) return { ...v, custom: { ...v.custom, [path.slice(7)]: value } };
  return { ...v, [path]: value };
}

/** The edit session: start, change, save (with the 412 merge), cancel. */
export function useThingEditor() {
  const { thing, refresh } = useThingCtx();
  const offerUndo = useOfferUndo();
  const { t } = useLingui();
  const errorText = useErrorText();
  const [session, setSession] = useState<Session | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [focusField, setFocusField] = useState<string | null>(null);

  const messages = {
    nameRequired: t`This needs a value.`,
    tooLong: (max: number) => t`At most ${max} characters.`,
    number: t`Enter a number.`,
    quantity: t`Enter a whole number, 0 or more.`,
    url: t`Enter a web address starting with https://.`,
    amount: t`Enter an amount, like 1250 or 1250.50.`,
    noLongerAChoice: (value: string) => t`“${value}” is no longer a choice. Remove it to save.`,
  };

  const start = useCallback(() => {
    setSession({ base: thing, baseValues: formValues(thing), draft: formValues(thing) });
    setErrors({});
  }, [thing]);
  const cancel = () => {
    setSession(null);
    setPending(null);
    setErrors({});
  };
  const change = (path: string, value: FormValue) =>
    setSession((s) => (s ? { ...s, draft: setPath(s.draft, path, value) } : s));
  /** A new type: the old type's fields go back to how they were (they aren't saved with it). */
  const changeType = (typeId: string | null) =>
    setSession((s) =>
      s ? { ...s, draft: { ...s.draft, typeId, custom: s.baseValues.custom } } : s,
    );

  /** True once saved (or nothing was left to save); false when a conflict waits for a choice. */
  const attempt = async (
    s: Session,
    tries: number,
    mergedFrom: string | null,
  ): Promise<boolean> => {
    const patch = toPatch(s.baseValues, s.draft, s.base.fields);
    if (isEmptyPatch(patch)) {
      setSession(null);
      setPending(null);
      // Nothing of mine left to send, but a merge may have read a newer version: show it.
      if (s.base.rowVersion !== thing.rowVersion) await refresh();
      return true;
    }
    try {
      const { auditEvents } = await inventoryApi.updateThing(s.base.id, patch, s.base.rowVersion);
      setSession(null);
      setPending(null);
      await refresh();
      offerUndo(
        {
          title: t`Saved`,
          ...(mergedFrom ? { description: t`${mergedFrom}'s other changes were kept too.` } : {}),
        },
        auditEvents,
      );
      return true;
    } catch (e) {
      if (!(isApiError(e) && e.status === 412) || tries >= 3) throw e;
      const changedBy =
        (e.details.changedBy as { displayName?: string } | undefined)?.displayName ?? null;
      const latest = await inventoryApi.thing(s.base.id);
      const theirs = formValues(latest);
      const fields = [...new Set([...mergeFields(s.base.fields), ...mergeFields(latest.fields)])];
      const { merged, conflicts } = merge(s.baseValues, s.draft, theirs, fields);
      const next: Session = { base: latest, baseValues: theirs, draft: merged };
      setSession(next);
      if (conflicts.length) {
        setPending({ conflicts, changedBy });
        return false;
      }
      return attempt(next, tries + 1, changedBy ?? mergedFrom ?? t`Someone`);
    }
  };

  /** `then` runs once the save went through (#550's "Save and next"); not after a conflict. */
  const save = async (then?: () => void) => {
    if (!session) return;
    const errs = validate(session.baseValues, session.draft, session.base.fields, messages);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      if (await attempt(session, 0, null)) then?.();
    } catch (e) {
      toast({ title: t`Couldn't save`, description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  const resolve = async (choices: Record<string, Resolution>) => {
    if (!session || !pending) return;
    let draft = session.draft;
    for (const c of pending.conflicts)
      if (choices[c.field] === 'theirs') draft = setPath(draft, c.field, c.theirs as FormValue);
    const next = { ...session, draft };
    setSession(next);
    setPending(null);
    const editing = pending.conflicts.find((c) => choices[c.field] === 'edit');
    if (editing) {
      setFocusField(editing.field);
      return;
    }
    setSaving(true);
    try {
      await attempt(next, 0, pending.changedBy);
    } catch (e) {
      toast({ title: t`Couldn't save`, description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return {
    session,
    pending,
    errors,
    saving,
    focusField,
    start,
    cancel,
    change,
    changeType,
    save,
    resolve,
    dismissConflict: () => setPending(null),
    /** Saves, then opens the next thing of the same place in its form (#550); the thing page
     * sets it when there is a next thing. */
    saveAndNext: null as (() => void) | null,
  };
}

export type ThingEditor = ReturnType<typeof useThingEditor>;

/** The form itself: the thing's own fields, then its type's (secrets have their own section). */
export function EditForm({ editor }: { editor: ThingEditor }) {
  const { thing, location } = useThingCtx();
  const { t } = useLingui();
  const conditions = useConditionLabels();
  const fieldLabel = useFieldLabel();
  const names = useFieldNames();
  const accountId = useLocationAccountId(location);
  const type = useTypeDetail(thing.type?.id ?? null);
  const caps = type.data?.resolvedCapabilities ?? [];
  // A brand typed and not picked, or being added: Save waits for it.
  const [openBrand, setOpenBrand] = useState<OpenName>(null);
  const form = useGoToProblem(editor.errors);
  const session = editor.session;
  if (!session) return null;
  const v = session.draft;
  const err = (path: string) => editor.errors[path];
  const common = (path: string) => ({
    id: `edit-${path}`,
    autoFocus: editor.focusField === path,
    ...(err(path) ? { errorMessage: err(path), isInvalid: true } : {}),
  });
  // D10: serialized or metered types, or a thing with a meter, are always one.
  const quantityForced =
    caps.includes('serialized') || caps.includes('metered') || thing.meters.length > 0;
  const retyped = v.typeId !== session.baseValues.typeId;

  return (
    <form
      ref={form}
      noValidate
      aria-label={t`Edit ${thing.name ?? ''}`}
      className="grid gap-3.5 rounded-[10px] border border-line bg-surface p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (openBrand) goToOpenName(e.currentTarget);
        else void editor.save();
      }}
    >
      <TextField
        label={t`Name`}
        value={v.name}
        onChange={(x) => editor.change('name', x)}
        inputProps={{ dir: 'auto' }}
        {...common('name')}
      />
      <TypePicker
        accountId={accountId}
        label={t`Type`}
        value={v.typeId}
        onChange={(id) => editor.changeType(id)}
      />
      {retyped ? <RetypeNotice typeId={v.typeId} /> : null}
      {quantityForced ? null : (
        <TextField
          label={t`Quantity`}
          value={v.quantity}
          onChange={(x) => editor.change('quantity', x)}
          inputProps={{ inputMode: 'numeric' }}
          {...common('quantity')}
        />
      )}
      <RegistryPicker
        kind="brands"
        accountId={accountId}
        label={t`Brand`}
        value={v.brandId}
        onChange={(id) => editor.change('brandId', id)}
        addIn={thing.locationId}
        onOpenName={setOpenBrand}
      />
      <div className="grid gap-3.5 md:grid-cols-2">
        <TextField
          label={t`Model`}
          value={v.model}
          onChange={(x) => editor.change('model', x)}
          inputProps={{ dir: 'auto' }}
          {...common('model')}
        />
        <TextField
          label={t`Serial number`}
          value={v.serial}
          onChange={(x) => editor.change('serial', x)}
          inputProps={{ dir: 'ltr' }}
          {...common('serial')}
        />
        <TextField
          label={t`Barcode`}
          value={v.barcode}
          onChange={(x) => editor.change('barcode', x)}
          inputProps={{ dir: 'ltr', inputMode: 'numeric' }}
          {...common('barcode')}
        />
        <TextField
          label={t`Colour`}
          value={v.colour}
          onChange={(x) => editor.change('colour', x)}
          inputProps={{ dir: 'auto' }}
          {...common('colour')}
        />
      </div>
      <Combobox
        label={t`Condition`}
        items={(Object.keys(conditions) as (keyof typeof conditions)[]).map((c) => ({
          id: c,
          label: conditions[c],
        }))}
        selectedKey={v.condition}
        onSelectionChange={(k) => editor.change('condition', k ? String(k) : null)}
      />
      {caps.includes('expires') || v.expiresOn ? (
        <DatePicker
          label={t`Expires on`}
          value={v.expiresOn}
          onChange={(d) => editor.change('expiresOn', d)}
        />
      ) : null}
      <TextField
        label={t`Manual (web address)`}
        value={v.manualUrl}
        onChange={(x) => editor.change('manualUrl', x)}
        inputProps={{ dir: 'ltr', inputMode: 'url' }}
        {...common('manualUrl')}
      />
      {retyped && editableFields(session.base.fields).length ? (
        <p className="m-0 text-small text-ink-2">
          <Trans>The new type's own fields show after you save.</Trans>
        </p>
      ) : null}
      {(retyped ? [] : editableFields(session.base.fields)).map((f) => (
        <CustomInput
          key={f.id}
          field={f}
          label={fieldLabel(f)}
          currency={location.currency}
          value={v.custom[f.key] ?? null}
          onChange={(x) => editor.change(`custom.${f.key}`, x)}
          id={`edit-custom.${f.key}`}
          autoFocus={editor.focusField === `custom.${f.key}`}
          {...(err(`custom.${f.key}`) ? { errorMessage: err(`custom.${f.key}`) as string } : {})}
        />
      ))}
      <MarkdownField
        id="edit-notes"
        label={t`Notes`}
        value={v.notes}
        onChange={(x) => editor.change('notes', x)}
        problems={editor.errors}
        {...(err('notes') ? { errorMessage: err('notes') as string } : {})}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onPress={editor.cancel} isDisabled={editor.saving}>
          <Trans>Cancel</Trans>
        </Button>
        {editor.saveAndNext ? (
          <Button
            variant="secondary"
            onPress={(e) => {
              if (openBrand) goToOpenName(e.target.closest('form'));
              else editor.saveAndNext?.();
            }}
            isDisabled={editor.saving || openBrand === 'adding'}
          >
            <Trans>Save and next</Trans>
          </Button>
        ) : null}
        <Button type="submit" isPending={editor.saving || openBrand === 'adding'}>
          <Trans>Save</Trans>
        </Button>
      </div>
      <ConflictSheet
        pending={editor.pending}
        session={editor.session}
        onResolve={(c) => void editor.resolve(c)}
        onDismiss={editor.dismissConflict}
        display={(path, value) => (
          <FormValueText path={path} value={value} fields={session.base.fields} />
        )}
        label={(path) => labelOf(path, session.base.fields, fieldLabel, names)}
      />
    </form>
  );
}

function labelOf(
  path: string,
  fields: readonly ResolvedField[],
  fieldLabel: (f: ResolvedField) => string,
  names: Record<string, string>,
): string {
  if (path.startsWith('custom.')) {
    const f = fields.find((x) => x.key === path.slice(7));
    return f ? fieldLabel(f) : path.slice(7);
  }
  return names[path] ?? path;
}

/**
 * The form's own fields by path, for the conflict sheet. A hook: the macro `t` compiles only where
 * it is bound to the macro's useLingui(), never as a `t` passed in (that one answered "").
 */
function useFieldNames(): Record<string, string> {
  const { t } = useLingui();
  return {
    name: t`Name`,
    typeId: t`Type`,
    quantity: t`Quantity`,
    brandId: t`Brand`,
    model: t`Model`,
    serial: t`Serial number`,
    barcode: t`Barcode`,
    colour: t`Colour`,
    condition: t`Condition`,
    notes: t`Notes`,
    manualUrl: t`Manual`,
    expiresOn: t`Expires on`,
  };
}

/** A form value as text, for the conflict sheet. */
function FormValueText({
  path,
  value,
}: {
  path: string;
  value: unknown;
  fields: readonly ResolvedField[];
}) {
  const { thing, location } = useThingCtx();
  const conditions = useConditionLabels();
  const { t } = useLingui();
  const typeName = useTypeName();
  const types = useTypeOptions(useLocationAccountId(location));
  if (path === 'typeId')
    return (
      <bdi>
        {value === thing.type?.id
          ? typeName(thing.type)
          : (types.options.find((o) => o.id === value)?.label ?? typeName(null))}
      </bdi>
    );
  if (value === null || value === '' || (Array.isArray(value) && value.length === 0))
    return <span className="text-ink-3">{t`(empty)`}</span>;
  if (path === 'brandId')
    return <bdi>{thing.brand && thing.brand.id === value ? thing.brand.name : String(value)}</bdi>;
  if (path === 'condition')
    return <>{conditions[value as keyof typeof conditions] ?? String(value)}</>;
  if (typeof value === 'boolean') return <>{value ? t`Yes` : t`No`}</>;
  if (Array.isArray(value)) return <bdi dir="auto">{value.join(', ')}</bdi>;
  if (typeof value === 'object') {
    const m = value as Money;
    return <bdi dir="ltr">{`${m.amount} ${m.currency}`}</bdi>;
  }
  return <bdi dir="auto">{String(value)}</bdi>;
}

function CustomInput({
  field,
  label,
  currency,
  value,
  onChange,
  id,
  autoFocus,
  errorMessage,
}: {
  field: ResolvedField;
  label: string;
  /** What a money field with no amount yet starts with: the location's. */
  currency: string;
  value: FormValue;
  onChange: (v: FormValue) => void;
  id: string;
  autoFocus: boolean;
  errorMessage?: string;
}) {
  const { t } = useLingui();
  const invalid = errorMessage ? { errorMessage, isInvalid: true } : {};
  const withUnit = field.unit ? `${label} (${field.unit})` : label;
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
  if (field.kind === 'multi_select' && field.options?.length)
    return (
      <ChoicesInput
        label={withUnit}
        options={field.options}
        value={Array.isArray(value) ? value : []}
        onChange={onChange}
        id={id}
        autoFocus={autoFocus}
        {...(errorMessage ? { errorMessage } : {})}
      />
    );
  if (field.kind === 'multi_select' || field.repeatable)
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
