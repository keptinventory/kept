/**
 * The template sheet (D76, D177; T19's `templateSchema`): a name, a type, the details a
 * new thing starts with (brand, model, colour, quantity, notes, and the type's own fields), and
 * the locations it is shared with. Never money or secrets: the type's money and secret fields
 * aren't offered, and the payload has no key for them. The type's fields have a thing's inputs
 * and are read as a thing's form reads them (`CustomInput`, form-model.ts; #873); a date is a
 * fixed day, the same for every thing made from the template.
 *
 * A new template is POST /accounts/:accountId/templates; an existing one is PATCH /templates/:id
 * with If-Match. Only locations you administer can be chosen (editing needs admin of every one).
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { captureApi, captureKeys } from '@/api/capture/queries';
import { type AccountTemplate, TEMPLATE_NAME_MAX, type TemplatePayload } from '@/api/capture/types';
import { inventoryApi, inventoryKeys } from '@/api/inventory/queries';
import type { ResolvedField } from '@/api/inventory/types';
import { useAllLocations } from '@/api/queries';
import { useErrorText } from '@/components/page';
import { Sheet } from '@/components/places/sheet';
import { CustomInput, useCustomMessages } from '@/components/things/custom-input';
import {
  customChanged,
  customProblem,
  customToForm,
  customToWire,
  editableFields,
  type FormValue,
  numberText,
  parseNumber,
} from '@/components/things/form-model';
import { useFieldLabel } from '@/components/things/names';
import {
  goToOpenName,
  type OpenName,
  RegistryPicker,
  TypePicker,
} from '@/components/things/pickers';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { useGoToProblem } from '@/lib/go-to-problem';
import { useLocationName } from '@/lib/labels';
import { useChosenAtOpen } from '@/lib/personal-name';

/** The type's fields a template may carry: a thing's form's, without money (D177). */
export const templateFields = (fields: readonly ResolvedField[]) =>
  editableFields(fields).filter((f) => f.kind !== 'money');

type Draft = {
  name: string;
  typeId: string | null;
  brandId: string | null;
  model: string;
  colour: string;
  /** As typed, in the reader's format (#677); read with `parseNumber` on save. */
  quantity: string;
  notes: string;
  /** The type's fields as the template has them, by key. */
  custom: Record<string, unknown>;
  /** The ones edited here, as their inputs hold them; read on save. */
  edited: Record<string, FormValue>;
  locationIds: string[];
};

const draftOf = (t: AccountTemplate | null): Draft => ({
  name: t?.name ?? '',
  typeId: t?.typeId ?? null,
  brandId: t?.payload.brandId ?? null,
  model: t?.payload.model ?? '',
  colour: t?.payload.colour ?? '',
  quantity: numberText(t?.payload.quantity),
  notes: t?.payload.notes ?? '',
  custom: t?.payload.custom ?? {},
  edited: {},
  locationIds: t?.locations.map((l) => l.id) ?? [],
});

export function TemplateSheet({
  isOpen,
  onClose,
  accountId,
  template,
}: {
  isOpen: boolean;
  onClose: () => void;
  accountId: string;
  /** The template to edit; null for a new one. */
  template: AccountTemplate | null;
}) {
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={template ? <Trans>Edit template</Trans> : <Trans>New template</Trans>}
      wide
    >
      <TemplateForm
        key={template ? `${template.id}:${template.rowVersion}` : 'new'}
        accountId={accountId}
        template={template}
        onDone={onClose}
      />
    </Sheet>
  );
}

function TemplateForm({
  accountId,
  template,
  onDone,
}: {
  accountId: string;
  template: AccountTemplate | null;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const fieldLabel = useFieldLabel();
  const locationName = useLocationName();
  const locations = useAllLocations();
  const [d, setD] = useState<Draft>(() => draftOf(template));
  const atOpen = useChosenAtOpen(d.locationIds);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A brand typed and not picked: Save waits for it.
  const [openBrand, setOpenBrand] = useState<OpenName>(null);
  const messages = useCustomMessages();
  const form = useGoToProblem(errors);
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));

  // Shared only with locations of this account you administer (the policy).
  // A hidden Personal only when it was chosen, so saving can't quietly unshare it.
  const shareable = (locations.data ?? []).filter(
    (l) =>
      l.ownerAccountId === accountId &&
      (l.role === 'owner' || l.role === 'admin') &&
      (!l.hidden || d.locationIds.includes(l.id) || atOpen.includes(l.id)),
  );
  const type = useQuery({
    queryKey: inventoryKeys.types.detail(d.typeId ?? ''),
    queryFn: () => inventoryApi.type(d.typeId ?? ''),
    enabled: !!d.typeId,
  });
  const typeFields = d.typeId ? type.data?.fields : undefined;
  const fields = useMemo(() => templateFields(typeFields ?? []), [typeFields]);
  // The template's own values as the inputs show them: the same objects until it changes.
  const stored = useMemo(
    () => Object.fromEntries(fields.map((f) => [f.key, customToForm(f, d.custom[f.key])])),
    [fields, d.custom],
  );
  const inputOf = (f: ResolvedField): FormValue =>
    (f.key in d.edited ? d.edited[f.key] : stored[f.key]) ?? null;

  // In the reader's format (#677): "1,5" in German, "1.5" in English.
  const quantity = parseNumber(d.quantity);
  const save = useMutation({
    mutationFn: () => {
      // A field left alone keeps the template's value, one emptied leaves the template. Until the
      // type's fields are here none was edited, and all are kept. So is a value of the same type
      // that has no input here (several yes-or-no answers, which only the API can make).
      const noInput = (key: string) =>
        d.typeId === template?.typeId &&
        !!typeFields?.some((f) => f.key === key) &&
        !fields.some((f) => f.key === key);
      const custom = typeFields
        ? Object.fromEntries([
            ...Object.entries(d.custom).filter(([key]) => noInput(key)),
            ...fields.flatMap((f) => {
              const v = customChanged(stored[f.key], inputOf(f))
                ? customToWire(f, inputOf(f))
                : d.custom[f.key];
              return v === undefined || v === null || v === '' ? [] : [[f.key, v]];
            }),
          ])
        : d.custom;
      const payload: TemplatePayload = {
        ...(d.brandId ? { brandId: d.brandId } : {}),
        ...(d.model.trim() ? { model: d.model.trim() } : {}),
        ...(d.colour.trim() ? { colour: d.colour.trim() } : {}),
        // The API takes the canonical decimal ("1.5"); the text typed is the reader's.
        ...(quantity !== null ? { quantity: String(quantity) } : {}),
        ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
        ...(Object.keys(custom).length ? { custom } : {}),
      };
      const body = {
        name: d.name.trim(),
        ...(d.typeId ? { typeId: d.typeId } : {}),
        payload,
        locationIds: d.locationIds,
      };
      return template
        ? captureApi.updateTemplate(template.id, body, template.rowVersion)
        : captureApi.createTemplate(accountId, body);
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: captureKeys.templates.all });
      const name = saved.name;
      toast({ title: template ? t`Saved ${name}` : t`Added ${name}`, tone: 'ok' });
      onDone();
    },
    onError: (e) =>
      toast({ title: t`Couldn't save it`, description: errorText(e), tone: 'danger' }),
  });

  const submit = () => {
    const e: typeof errors = {};
    const name = d.name.trim();
    if (!name) e.name = t`Give it a name.`;
    else if (name.length > TEMPLATE_NAME_MAX) e.name = t`At most 80 characters.`;
    if (d.locationIds.length === 0) e.locations = t`Share it with at least one location.`;
    if (quantity !== null && (Number.isNaN(quantity) || quantity < 0))
      e.quantity = t`Enter a number.`;
    for (const f of fields) {
      // What a thing must have, its template may leave out.
      const optional = { ...f, required: false };
      const problem = customProblem(optional, stored[f.key], inputOf(f), messages);
      if (problem) e[`custom.${f.key}`] = problem;
    }
    setErrors(e);
    if (Object.keys(e).length === 0) save.mutate();
  };

  const locationItems = shareable.map((l) => ({ id: l.id, name: locationName(l) }));

  return (
    <form
      ref={form}
      noValidate
      aria-label={template ? t`Edit template` : t`New template`}
      className="grid gap-3.5"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (openBrand) goToOpenName(ev.currentTarget);
        else submit();
      }}
    >
      <TextField
        label={t`Template name`}
        value={d.name}
        onChange={(name) => set({ name })}
        autoFocus
        inputProps={{ dir: 'auto' }}
        description={t`Also the new thing's name, until you type one.`}
        {...(errors.name ? { errorMessage: errors.name, isInvalid: true } : {})}
      />
      <TypePicker
        accountId={accountId}
        label={t`Type`}
        value={d.typeId}
        onChange={(typeId) => set({ typeId, custom: {}, edited: {} })}
      />
      <RegistryPicker
        kind="brands"
        accountId={accountId}
        label={t`Brand`}
        value={d.brandId}
        onChange={(brandId) => set({ brandId })}
        onOpenName={setOpenBrand}
      />
      <div className="grid gap-3.5 md:grid-cols-2">
        <TextField
          label={t`Model`}
          value={d.model}
          onChange={(model) => set({ model })}
          inputProps={{ dir: 'auto' }}
        />
        <TextField
          label={t`Colour`}
          value={d.colour}
          onChange={(colour) => set({ colour })}
          inputProps={{ dir: 'auto' }}
        />
      </div>
      <TextField
        label={t`Quantity`}
        value={d.quantity}
        onChange={(quantity) => set({ quantity })}
        inputProps={{ inputMode: 'decimal', dir: 'ltr' }}
        {...(errors.quantity ? { errorMessage: errors.quantity, isInvalid: true } : {})}
      />
      <TextField
        label={t`Notes`}
        value={d.notes}
        onChange={(notes) => set({ notes })}
        inputProps={{ dir: 'auto' }}
      />
      {fields.length > 0 ? (
        <fieldset className="m-0 grid gap-3 rounded-[10px] border border-line p-3">
          <legend className="px-1 text-small font-semibold text-ink-3">
            <Trans>The type's fields</Trans>
          </legend>
          {fields.map((f) => (
            <CustomInput
              key={f.key}
              field={f}
              label={fieldLabel(f)}
              value={inputOf(f)}
              onChange={(v) =>
                setD((prev) => ({ ...prev, edited: { ...prev.edited, [f.key]: v } }))
              }
              id={`template-${f.key}`}
              autoFocus={false}
              {...(errors[`custom.${f.key}`]
                ? { errorMessage: errors[`custom.${f.key}`] as string }
                : {})}
            />
          ))}
          <p className="m-0 text-small text-ink-3">
            <Trans>Prices and secret fields are never part of a template.</Trans>
          </p>
        </fieldset>
      ) : null}
      <Select<(typeof locationItems)[number], 'multiple'>
        label={t`Share with`}
        selectionMode="multiple"
        items={locationItems}
        value={d.locationIds}
        onChange={(keys) => set({ locationIds: [...keys].map(String) })}
        description={t`Members of these locations can start new things from it.`}
        {...(errors.locations ? { errorMessage: errors.locations, isInvalid: true } : {})}
      >
        {(item) => (
          <SelectItem id={item.id} textValue={item.name}>
            <bdi>{item.name}</bdi>
          </SelectItem>
        )}
      </Select>
      <DialogFooter>
        <Button variant="secondary" onPress={onDone}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" isPending={save.isPending}>
          <Trans>Save</Trans>
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * "Save as template" from a thing's action menu (D76; T19's POST /things/:id/save-as-template): a
 * name and the locations to share it with; the server builds the payload from the thing's
 * non-money, non-secret details.
 */
export function SaveAsTemplateSheet({
  isOpen,
  onClose,
  thingId,
  thingName,
  accountId,
  locationId,
}: {
  isOpen: boolean;
  onClose: () => void;
  thingId: string;
  thingName: string;
  accountId: string;
  locationId: string;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const locationName = useLocationName();
  const locations = useAllLocations();
  const [name, setName] = useState(thingName);
  const [locationIds, setLocationIds] = useState<string[]>([locationId]);
  const atOpen = useChosenAtOpen(locationIds);
  const [error, setError] = useState<string | null>(null);
  const shareable = (locations.data ?? [])
    .filter(
      (l) =>
        l.ownerAccountId === accountId &&
        (l.role === 'owner' || l.role === 'admin') &&
        (!l.hidden || locationIds.includes(l.id) || atOpen.includes(l.id)),
    )
    .map((l) => ({ id: l.id, name: locationName(l) }));
  const save = useMutation({
    mutationFn: () => captureApi.saveAsTemplate(thingId, { name: name.trim(), locationIds }),
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: captureKeys.templates.all });
      const n = saved.name;
      toast({ title: t`Saved ${n} as a template`, tone: 'ok' });
      onClose();
    },
    onError: (e) =>
      toast({ title: t`Couldn't save it`, description: errorText(e), tone: 'danger' }),
  });
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t`Save as template`}
    >
      <form
        noValidate
        aria-label={t`Save as template`}
        className="grid gap-3.5"
        onSubmit={(ev) => {
          ev.preventDefault();
          const n = name.trim();
          if (!n) return setError(t`Give it a name.`);
          if (n.length > TEMPLATE_NAME_MAX) return setError(t`At most 80 characters.`);
          if (locationIds.length === 0) return setError(t`Share it with at least one location.`);
          setError(null);
          save.mutate();
        }}
      >
        <p className="m-0 text-small text-ink-2">
          <Trans>
            New things can start from this one's details. Prices and secret fields stay behind.
          </Trans>
        </p>
        <TextField
          label={t`Template name`}
          value={name}
          onChange={setName}
          autoFocus
          inputProps={{ dir: 'auto' }}
        />
        <Select<(typeof shareable)[number], 'multiple'>
          label={t`Share with`}
          selectionMode="multiple"
          items={shareable}
          value={locationIds}
          onChange={(keys) => setLocationIds([...keys].map(String))}
        >
          {(item) => (
            <SelectItem id={item.id} textValue={item.name}>
              <bdi>{item.name}</bdi>
            </SelectItem>
          )}
        </Select>
        {error ? (
          <span role="alert" className="text-small font-medium text-danger">
            {error}
          </span>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" onPress={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" isPending={save.isPending}>
            <Trans>Save</Trans>
          </Button>
        </DialogFooter>
      </form>
    </Sheet>
  );
}
