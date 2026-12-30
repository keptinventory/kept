/**
 * A place's fields (D160): what its kind asks for (a closet's filter size, a room's dimensions),
 * shown as a definition list with Edit and an explicit Save. The form has a thing's inputs and
 * reads them as a thing's form does (`CustomInput`, form-model.ts; #862).
 *
 * A Money field follows the location's money rule: with the Money module off it isn't here at
 * all; where a viewer may not see money, the server leaves its value out and the page says so.
 *
 * Saving sends only the keys that changed, with If-Match. When someone else saved first (412),
 * the three-way merge (D156) re-applies what only one of you changed without asking; a field you
 * both changed is listed with "keep mine" or "keep theirs", and nothing is lost.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { isApiError } from '@/api/client';
import { inventoryApi } from '@/api/inventory/queries';
import type { ConflictDetails, PlaceView, ResolvedField } from '@/api/inventory/types';
import type { LocationDetail } from '@/api/types';
import { PencilIcon } from '@/components/icons';
import { Notice, Section, useErrorText } from '@/components/page';
import { accessOf } from '@/components/schedules/access';
import { CustomInput, useCustomMessages } from '@/components/things/custom-input';
import {
  customChanged,
  customProblem,
  customToForm,
  customToWire,
  editableFields,
  type FormValue,
} from '@/components/things/form-model';
import { useMoney } from '@/components/things/values';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useGoToProblem } from '@/lib/go-to-problem';
import { type Conflict, merge, same } from '@/lib/three-way';
import { useInvalidateBrowse } from './api';

type Values = Record<string, unknown>;
type Draft = Record<string, FormValue>;

/** Several choices need options to choose from; without them the form leaves the field out. */
const formFields = (fields: readonly ResolvedField[], showMoney: boolean) =>
  editableFields(fields).filter(
    (f) => (f.kind !== 'multi_select' || !!f.options?.length) && (f.kind !== 'money' || showMoney),
  );

export function fieldLabel(f: ResolvedField): string {
  return f.label ?? f.labelKey ?? f.key;
}

export function PlaceFields({
  place,
  location,
  canEdit,
}: {
  place: PlaceView;
  location: LocationDetail;
  canEdit: boolean;
}) {
  const access = accessOf(location);
  const fields = place.fields.filter(
    (f) => !f.archivedAt && !f.secret && (f.kind !== 'money' || access.moduleOn('money')),
  );
  const editable = formFields(fields, access.money);
  const [editing, setEditing] = useState(false);
  if (fields.length === 0 && place.secrets.length === 0) return null;
  return (
    <Section
      title={<Trans>Details</Trans>}
      action={
        canEdit && !editing && editable.length > 0 ? (
          <Button size="small" variant="ghost" onPress={() => setEditing(true)}>
            <PencilIcon className="size-4" />
            <Trans>Edit</Trans>
          </Button>
        ) : null
      }
    >
      {editing ? (
        <FieldsForm
          place={place}
          editable={editable}
          currency={location.currency}
          showMoney={access.money}
          onDone={() => setEditing(false)}
        />
      ) : (
        <FieldsView place={place} fields={fields} showMoney={access.money} />
      )}
    </Section>
  );
}

/** A stored value as text; null when there is none, or only spaces (#862). An amount shows as one
 * wherever it is, and only where money does. */
function useShow(showMoney: boolean) {
  const f = useFormat();
  const money = useMoney();
  const { t } = useLingui();
  const show = (field: ResolvedField, value: unknown): string | null => {
    if (value === undefined || value === null) return null;
    if (Array.isArray(value))
      return (
        value
          .map((v) => show(field, v))
          .filter(Boolean)
          .join(f.sep) || null
      );
    if (typeof value === 'string' && value.trim() === '') return null;
    if (field.kind === 'boolean') return value ? t`Yes` : t`No`;
    if (field.kind === 'number' && typeof value === 'number')
      return field.unit ? `${f.num(value)} ${field.unit}` : f.num(value);
    if (field.kind === 'date' && typeof value === 'string') return f.day(value);
    if (typeof value === 'object') {
      const m = value as { amount?: string; currency?: string };
      return showMoney && m.amount && m.currency ? money(m.amount, m.currency) : null;
    }
    return String(value);
  };
  return show;
}

function FieldsView({
  place,
  fields,
  showMoney,
}: {
  place: PlaceView;
  fields: ResolvedField[];
  showMoney: boolean;
}) {
  const show = useShow(showMoney);
  return (
    <dl className="m-0 grid overflow-hidden rounded-[10px] border border-line bg-surface">
      {fields.map((f) => {
        const text = show(f, place.custom[f.key]);
        return (
          <div
            key={f.key}
            className="grid gap-0.5 border-line px-3.5 py-2.5 not-first:border-t sm:grid-cols-[12rem_1fr] sm:gap-3"
          >
            <dt className="text-small text-ink-2">{fieldLabel(f)}</dt>
            <dd className="m-0 text-[15px] text-ink [overflow-wrap:anywhere]">
              {f.kind === 'money' && !showMoney ? (
                <span className="text-ink-3">
                  <Trans>Not shown to viewers here</Trans>
                </span>
              ) : text === null ? (
                <span className="text-ink-3">—</span>
              ) : (
                <bdi>{text}</bdi>
              )}
            </dd>
          </div>
        );
      })}
      {place.secrets.map((s) => (
        <div
          key={s.fieldKey}
          className="grid gap-0.5 border-line px-3.5 py-2.5 not-first:border-t sm:grid-cols-[12rem_1fr] sm:gap-3"
        >
          <dt className="text-small text-ink-2">{s.label ?? s.fieldKey}</dt>
          <dd className="m-0 text-[15px] text-ink-3">
            {s.set ? <Trans>Hidden</Trans> : <Trans>Not set</Trans>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FieldsForm({
  place,
  editable,
  currency,
  showMoney,
  onDone,
}: {
  place: PlaceView;
  editable: ResolvedField[];
  /** What a first amount starts in: the location's. */
  currency: string;
  showMoney: boolean;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const id = useId();
  const errorText = useErrorText();
  const invalidate = useInvalidateBrowse();
  const messages = useCustomMessages();
  const formOf = (custom: Values): Draft =>
    Object.fromEntries(editable.map((f) => [f.key, customToForm(f, custom[f.key])]));
  /** What the edit started from: as stored, and as the form shows it. */
  const [base, setBase] = useState(() => ({
    stored: place.custom as Values,
    values: formOf(place.custom),
    rowVersion: place.rowVersion,
  }));
  const [draft, setDraft] = useState<Draft>(base.values);
  const [conflicts, setConflicts] = useState<(Conflict & { by: string | null })[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const form = useGoToProblem(fieldErrors);

  /** What `to` changes of a version: only the fields the edit touched, and only new values. */
  const changes = (from: typeof base, to: Draft) => {
    const out: Values = {};
    for (const f of editable) {
      if (!customChanged(from.values[f.key], to[f.key])) continue;
      const v = customToWire(f, to[f.key]);
      if (!same(v, from.stored[f.key])) out[f.key] = v;
    }
    return out;
  };

  const save = useMutation({
    mutationFn: async () => {
      const body = changes(base, draft);
      if (Object.keys(body).length === 0) return 'unchanged' as const;
      try {
        await inventoryApi.updatePlace(place.id, { custom: body }, base.rowVersion);
        return 'saved' as const;
      } catch (e) {
        if (!isApiError(e) || e.status !== 412) throw e;
        // Someone saved first: merge field by field (D156).
        const latest = await inventoryApi.place(place.id);
        const by = (e.details as Partial<ConflictDetails>).changedBy?.displayName ?? null;
        const fresh = {
          stored: latest.custom as Values,
          values: formOf(latest.custom),
          rowVersion: latest.rowVersion,
        };
        const result = merge(
          { custom: base.values },
          { custom: draft },
          { custom: fresh.values },
          editable.map((f) => `custom.${f.key}`),
        );
        const found = result.conflicts.map((c) => ({
          ...c,
          field: c.field.replace(/^custom\./, ''),
          by,
        }));
        // What only one of us changed is settled; the form now shows the merged values.
        const merged = result.merged.custom;
        setBase(fresh);
        setDraft(merged);
        if (found.length) {
          setConflicts(found);
          return 'conflict' as const;
        }
        const retry = changes(fresh, merged);
        if (Object.keys(retry).length)
          await inventoryApi.updatePlace(place.id, { custom: retry }, fresh.rowVersion);
        return 'saved' as const;
      }
    },
    onSuccess: async (outcome) => {
      if (outcome === 'conflict') return;
      await invalidate();
      if (outcome === 'saved') toast({ title: t`Saved`, tone: 'ok' });
      onDone();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    for (const f of editable) {
      const problem = customProblem(f, base.values[f.key], draft[f.key], messages);
      if (problem) errors[f.key] = problem;
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setConflicts([]);
    save.mutate();
  };

  const set = (key: string, v: FormValue) => setDraft((d) => ({ ...d, [key]: v }));
  const show = useShow(showMoney);

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      className="grid gap-3.5 rounded-[10px] border border-line bg-surface p-3.5"
    >
      {editable.map((f) => (
        <CustomInput
          key={f.key}
          field={f}
          label={fieldLabel(f)}
          currency={currency}
          value={draft[f.key] ?? null}
          onChange={(x) => set(f.key, x)}
          id={`${id}-${f.key}`}
          autoFocus={false}
          {...(fieldErrors[f.key] ? { errorMessage: fieldErrors[f.key] as string } : {})}
        />
      ))}

      {conflicts.length ? (
        <Notice tone="warn" title={<Trans>Changed since you opened it</Trans>}>
          <ul className="m-0 grid list-none gap-3 p-0">
            {conflicts.map((c) => {
              const f = editable.find((x) => x.key === c.field);
              if (!f) return null;
              const who = c.by ?? t`Someone`;
              const text = (v: unknown) => show(f, customToWire(f, v as FormValue)) ?? t`(empty)`;
              const theirs = text(c.theirs);
              const mine = text(c.mine);
              return (
                <li key={c.field} className="grid gap-1.5">
                  <span className="font-semibold text-ink">{fieldLabel(f)}</span>
                  <span>
                    <Trans>
                      {who} changed it to <bdi>{theirs}</bdi>; you have <bdi>{mine}</bdi>.
                    </Trans>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button
                      size="small"
                      variant="secondary"
                      onPress={() => setConflicts((cs) => cs.filter((x) => x.field !== c.field))}
                    >
                      <Trans>Keep mine</Trans>
                    </Button>
                    <Button
                      size="small"
                      variant="secondary"
                      onPress={() => {
                        set(c.field, c.theirs as FormValue);
                        setConflicts((cs) => cs.filter((x) => x.field !== c.field));
                      }}
                    >
                      <Trans>Keep theirs</Trans>
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </Notice>
      ) : null}
      {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onPress={onDone}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" isPending={save.isPending} isDisabled={conflicts.length > 0}>
          <Trans>Save</Trans>
        </Button>
      </div>
    </form>
  );
}
