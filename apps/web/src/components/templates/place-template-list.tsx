/**
 * Settings → Account → Templates → Places (#238): the account's own place templates, beside the
 * built-in cube shelves, bookcase and chest. Each gives a layout (a grid of cubes, levels or
 * drawers), the furniture's kind and its compartments', how they are named and, optionally,
 * how their codes derive from the furniture's own code. List-standard (search in the URL);
 * owners and admins add, edit and delete them, shared with locations they administer, as thing
 * templates are (D177).
 *
 * #432: a template may have a picture (furniture made from it shows it until it has a photo of
 * its own), a product link and an outer size. **Copy** opens the form filled with a template's
 * values ("… (copy)", the same picture); a new one can start from a built-in or one of the
 * account's. `?edit=<id>` opens a template's form (MCP's `attach_link` for its picture).
 */
import {
  BUILTIN_PLACE_TEMPLATES,
  BUILTIN_RACK_TEMPLATES,
  FURNITURE_KIND,
  layoutProblem,
  newId,
  OUTER_SIZE_MAX_CM,
  type OuterSize,
  outerSizeProblem,
  PLACE_LAYOUT_LIMITS,
  type PlaceLayout,
  patternProblem,
  productUrlProblem,
  RACK_LIMITS,
  type RackMount,
  type RackNumbering,
  rackUnitsProblem,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type FormEvent, useEffect, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { api, ifMatch } from '@/api/client';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { usePlaceKinds } from '@/api/inventory/queries';
import type {
  AccountPlaceTemplate,
  PlaceTemplate,
  PlaceTemplateBody,
  TemplateLayout,
} from '@/api/inventory/types';
import { useAllLocations } from '@/api/queries';
import { CameraIcon, CopyIcon, PlusIcon, TrashIcon } from '@/components/icons';
import { ListSurface } from '@/components/list-surface';
import { EmptyState, useErrorText } from '@/components/page';
import {
  placeTemplateKeys,
  useBuiltinTemplateName,
  useDefaultCompartmentName,
  useRackTemplateName,
} from '@/components/places/furniture';
import { usePlaceKindName } from '@/components/places/labels';
import { useRackCaption } from '@/components/places/rack-elevation';
import { Tile } from '@/components/places/rows';
import { Sheet } from '@/components/places/sheet';
import { type AccountScope, useWholeList } from '@/components/registries/api';
import { putFile, useUploadErrorText } from '@/components/things/upload';
import { TypeIcon } from '@/components/type-icon';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { DialogFooter } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Select, SelectItem } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import { useChosenAtOpen } from '@/lib/personal-name';
import { useListState } from '@/lib/url-state';

const placeTemplatesApi = {
  list: (accountId: string) =>
    api.get<{ items: AccountPlaceTemplate[] }>(p.accountPlaceTemplates(accountId)),
  create: (accountId: string, body: PlaceTemplateBody) =>
    api.post<AccountPlaceTemplate>(p.accountPlaceTemplates(accountId), body),
  update: (id: string, body: Partial<PlaceTemplateBody>, rowVersion: number) =>
    api.patch<AccountPlaceTemplate>(p.placeTemplate(id), body, ifMatch(rowVersion)),
  remove: (id: string) => api.del(p.placeTemplate(id)),
};

/** "4 × 2", "6 shelves", "9 drawers". */
function useLayoutText() {
  const { t } = useLingui();
  const fmt = useFormat();
  const rackCaption = useRackCaption();
  return (layout: TemplateLayout): string => {
    // #484: a rack, in its units and numbering.
    if (layout.kind === 'rack') return rackCaption(layout);
    if (layout.kind === 'grid') {
      const across = fmt.num(layout.across);
      const up = fmt.num(layout.up);
      return t`${across} × ${up} cubes`;
    }
    const count = layout.count;
    return layout.kind === 'levels'
      ? plural(count, { one: '# shelf', other: '# shelves' })
      : plural(count, { one: '# drawer', other: '# drawers' });
  };
}

/** What the sheet is open on: a new template, one to edit, or a copy of one (#432). */
type Editing = { template: AccountPlaceTemplate | null; mode: 'new' | 'edit' | 'copy' };

export function PlaceTemplateList({ scope }: { scope: AccountScope }) {
  const { t } = useLingui();
  const [list] = useListState();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const errorText = useErrorText();
  const layoutText = useLayoutText();
  const builtinName = useBuiltinTemplateName();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { edit?: unknown };
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  const query = useWholeList(
    placeTemplateKeys.account(scope.accountId),
    () => placeTemplatesApi.list(scope.accountId).then((r) => r.items),
    list.q,
    (x: AccountPlaceTemplate) => x.name,
    !!scope.accountId,
  );
  const all = query.data?.pages.flatMap((pg) => pg.items) ?? [];
  // `?edit=<id>` (MCP's attach_link for a template's picture) opens its form once it is loaded.
  const editId = typeof search.edit === 'string' ? search.edit : null;
  const linked = editId ? all.find((x) => x.id === editId) : undefined;
  useEffect(() => {
    if (!linked || !scope.canManage) return;
    setEditing({ template: linked, mode: 'edit' });
    void navigate({
      to: '.',
      search: ((prev: Record<string, unknown>) => {
        const { edit: _e, ...rest } = prev;
        return rest;
      }) as never,
      replace: true,
    });
  }, [linked, scope.canManage, navigate]);
  const remove = useMutation({
    mutationFn: (x: AccountPlaceTemplate) => placeTemplatesApi.remove(x.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: placeTemplateKeys.all }),
    onError: (e) =>
      toast({ title: t`Couldn't delete it`, description: errorText(e), tone: 'danger' }),
  });
  const askRemove = async (x: AccountPlaceTemplate) => {
    const name = x.name;
    const ok = await confirm({
      title: t`Delete ${name}?`,
      body: t`Furniture already made from it stays as it is.`,
      confirmLabel: t`Delete`,
      destructive: true,
    });
    if (ok) remove.mutate(x);
  };
  const none = !list.q && query.isSuccess && (query.data?.pages[0]?.items.length ?? 0) === 0;
  const newButton = (
    <Button
      variant="secondary"
      className="justify-self-start"
      onPress={() => setEditing({ template: null, mode: 'new' })}
    >
      <PlusIcon className="size-4" />
      <Trans>New place template</Trans>
    </Button>
  );
  const builtins = BUILTIN_PLACE_TEMPLATES.map((b) => builtinName(b)).join(', ');

  return (
    <div className="grid gap-3">
      <p className="m-0 text-small text-ink-2 [overflow-wrap:anywhere]">
        <Trans>Built in: {builtins}.</Trans>
      </p>
      <ListSurface<AccountPlaceTemplate>
        label={t`Place templates`}
        search={{ label: t`Search place templates`, placeholder: t`Search place templates` }}
        query={query}
        getKey={(x) => x.id}
        empty={
          <EmptyState
            icon={<CopyIcon />}
            title={<Trans>No place templates of your own yet</Trans>}
            action={scope.canManage ? newButton : undefined}
          >
            <Trans>
              Make one for furniture you have more than one of, with its compartments, their names
              and their codes.
            </Trans>
          </EmptyState>
        }
        renderRow={(x) => {
          const where = x.locations.map((l) => l.name).join(', ');
          const size = layoutText(x.layout);
          return (
            <div className="flex min-h-14 items-center gap-3 px-3.5 py-2.5">
              <Tile>
                {x.picture?.thumbUrl ? (
                  <img src={x.picture.thumbUrl} alt="" className="size-full object-cover" />
                ) : (
                  <TypeIcon icon="lucide:library-big" />
                )}
              </Tile>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-semibold text-[15px] [overflow-wrap:anywhere]">
                  <bdi>{x.name}</bdi>
                </span>
                <span className="text-small text-ink-2 [overflow-wrap:anywhere]">{size}</span>
                <span className="text-small text-ink-2 [overflow-wrap:anywhere]">
                  <Plural
                    value={x.locations.length}
                    one="Shared with 1 location"
                    other="Shared with # locations"
                  />
                  {': '}
                  <bdi>{where}</bdi>
                </span>
              </span>
              {scope.canManage ? (
                <span className="flex shrink-0 gap-1">
                  <Button
                    variant="secondary"
                    size="small"
                    onPress={() => setEditing({ template: x, mode: 'edit' })}
                  >
                    <Trans>Edit</Trans>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t`Copy ${x.name}`}
                    onPress={() => setEditing({ template: x, mode: 'copy' })}
                  >
                    <CopyIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t`Delete ${x.name}`}
                    onPress={() => void askRemove(x)}
                  >
                    <TrashIcon />
                  </Button>
                </span>
              ) : null}
            </div>
          );
        }}
      />
      {scope.canManage && !none ? newButton : null}
      <Sheet
        isOpen={editing !== undefined}
        onOpenChange={(o) => {
          if (!o) setEditing(undefined);
        }}
        title={
          editing?.mode === 'edit' ? (
            <Trans>Edit place template</Trans>
          ) : (
            <Trans>New place template</Trans>
          )
        }
        wide
      >
        {editing ? (
          <PlaceTemplateForm
            key={editing.template ? `${editing.mode}:${editing.template.id}` : 'new'}
            accountId={scope.accountId}
            editing={editing}
            all={all}
            onDone={() => setEditing(undefined)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

type Draft = {
  name: string;
  kind: TemplateLayout['kind'];
  /** #484: a rack's units, numbering, width (inches) and mount. */
  units: string;
  numbering: RackNumbering;
  width: 19 | 10;
  mount: RackMount;
  across: string;
  up: string;
  count: string;
  kindKey: string;
  compartmentKindKey: string;
  compartmentName: string | null;
  codePattern: string;
  locationIds: string[];
  /** #432: the picture (its file and thumbnail), the product link and the outer size. */
  pictureFileId: string | null;
  pictureUrl: string | null;
  /** Where the picture's file is kept: it is saved only with a template shared there. */
  pictureLocationId: string | null;
  productUrl: string;
  widthCm: string;
  depthCm: string;
  heightCm: string;
};

const COMPARTMENT_KIND = { grid: 'cube', levels: 'shelf', drawers: 'drawer' } as const;

/** What a template gives a form: its own values, or a built-in's (#432: a starting point). */
type Source = Omit<PlaceTemplate, 'id'> & { locations?: { id: string }[] };

const side = (v: number | undefined) => (v === undefined ? '' : String(v));

function draftOf(x: Source | null): Draft {
  const l = x?.layout;
  return {
    name: x?.name ?? '',
    kind: l?.kind ?? 'grid',
    across: l?.kind === 'grid' ? String(l.across) : '2',
    up: l?.kind === 'grid' ? String(l.up) : '4',
    count: l && (l.kind === 'levels' || l.kind === 'drawers') ? String(l.count) : '6',
    units: l?.kind === 'rack' ? String(l.units) : '12',
    numbering: l?.kind === 'rack' ? l.numbering : 'bottom',
    width: l?.kind === 'rack' ? l.width : 19,
    mount: l?.kind === 'rack' ? l.mount : 'floor',
    kindKey: x?.kindKey ?? 'furniture',
    compartmentKindKey: x?.compartmentKindKey ?? 'cube',
    compartmentName: x?.compartmentName ?? null,
    codePattern: x?.codePattern ?? '',
    locationIds: x?.locations?.map((loc) => loc.id) ?? [],
    pictureFileId: x?.picture?.fileId ?? null,
    pictureUrl: x?.picture?.thumbUrl ?? null,
    pictureLocationId: x?.picture?.locationId ?? null,
    productUrl: x?.productUrl ?? '',
    widthCm: side(x?.outerSize?.widthCm),
    depthCm: side(x?.outerSize?.depthCm),
    heightCm: side(x?.outerSize?.heightCm),
  };
}

/** The outer size the draft gives: the sides filled in, or null for none. */
function outerSizeOf(d: Draft): OuterSize | null {
  const out: OuterSize = {};
  if (d.widthCm) out.widthCm = Number(d.widthCm);
  if (d.depthCm) out.depthCm = Number(d.depthCm);
  if (d.heightCm) out.heightCm = Number(d.heightCm);
  return Object.keys(out).length > 0 ? out : null;
}

const layoutOf = (d: Draft): PlaceLayout =>
  d.kind === 'grid'
    ? { kind: 'grid', across: Number(d.across), up: Number(d.up) }
    : { kind: d.kind === 'rack' ? 'levels' : d.kind, count: Number(d.count) };

/** What the draft describes: its furniture, or its rack (#484). */
const templateLayoutOf = (d: Draft): TemplateLayout =>
  d.kind === 'rack'
    ? {
        kind: 'rack',
        units: Number(d.units),
        width: d.width,
        numbering: d.numbering,
        mount: d.mount,
      }
    : layoutOf(d);

/** Placeholders, put into sentences as values so the catalogues never parse them. */
const N = '{n}';
const ROW = '{row}';
const COL = '{col}';
const PARENT = '{parent}';
const PARENT_NAME = '{parent_name}';

function PlaceTemplateForm({
  accountId,
  editing,
  all,
  onDone,
}: {
  accountId: string;
  editing: Editing;
  all: AccountPlaceTemplate[];
  onDone: () => void;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const uploadError = useUploadErrorText();
  const kindName = usePlaceKindName();
  const defaultName = useDefaultCompartmentName();
  const builtinName = useBuiltinTemplateName();
  const locationName = useLocationName();
  const locations = useAllLocations();
  const kinds = usePlaceKinds(accountId);
  // Only an edit changes the template itself; a copy is a new one.
  const template = editing.mode === 'edit' ? editing.template : null;
  const copyName = (name: string) => t`${name} (copy)`;
  const [d, setD] = useState<Draft>(() => {
    const draft = draftOf(editing.template);
    return editing.mode === 'copy' ? { ...draft, name: copyName(draft.name) } : draft;
  });
  const [uploading, setUploading] = useState(false);
  const atOpen = useChosenAtOpen(d.locationIds);
  const [errors, setErrors] = useState<
    Partial<Record<'name' | 'size' | 'names' | 'codes' | 'locations' | 'link' | 'outer', string>>
  >({});
  const set = (patch: Partial<Draft>) => {
    setD((prev) => ({ ...prev, ...patch }));
    setErrors({});
  };
  // A hidden Personal only when it was chosen, so saving can't quietly unshare it.
  const shareable = (locations.data ?? []).filter(
    (l) =>
      l.ownerAccountId === accountId &&
      (l.role === 'owner' || l.role === 'admin') &&
      (!l.hidden || d.locationIds.includes(l.id) || atOpen.includes(l.id)),
  );
  const locationItems = shareable.map((l) => ({ id: l.id, name: locationName(l) }));
  const kindItems = (kinds.data?.placeKinds ?? [])
    .filter((k) => !k.archivedAt)
    .map((k) => ({ id: k.key, name: k.name ?? kindName(k.key) }));
  const rackName = useRackTemplateName();
  const inches = (width: number) => t`${width}-inch`;
  const isRack = d.kind === 'rack';
  const names = d.compartmentName ?? (d.kind === 'rack' ? '' : defaultName(d.kind));
  // #432: a new template can start from a built-in or one of the account's.
  const sources = [
    ...BUILTIN_PLACE_TEMPLATES.map((b) => ({
      id: `builtin:${b.key}`,
      name: builtinName(b),
      source: {
        name: builtinName(b),
        layout: b.layout,
        kindKey: b.kindKey,
        compartmentKindKey: b.compartmentKindKey,
        compartmentName: defaultName(b.layout.kind),
        codePattern: null,
      } satisfies Source,
    })),
    // #484: a built-in rack is a starting point too.
    ...BUILTIN_RACK_TEMPLATES.map((b) => ({
      id: `builtin:${b.key}`,
      name: rackName(b),
      source: {
        name: rackName(b),
        layout: b.layout,
        kindKey: FURNITURE_KIND,
        compartmentKindKey: null,
        compartmentName: null,
        codePattern: null,
      } satisfies Source,
    })),
    ...all.map((x) => ({ id: x.id, name: x.name, source: x as Source })),
  ];
  const startFrom = (id: string) => {
    const from = sources.find((x) => x.id === id)?.source;
    if (!from) return;
    const next = draftOf(from);
    set({ ...next, name: copyName(next.name), locationIds: d.locationIds });
  };

  const pictureKept =
    !!d.pictureFileId && (!d.pictureLocationId || d.locationIds.includes(d.pictureLocationId));
  const choosePicture = (file: File | undefined) => {
    if (!file) return;
    const at = d.locationIds[0];
    if (!at) {
      setErrors({ locations: t`Share it with a location first: the picture is kept there.` });
      return;
    }
    setUploading(true);
    void putFile({ file, locationId: at, fileId: newId() })
      .then(
        (f) => set({ pictureFileId: f.id, pictureUrl: f.thumbUrl, pictureLocationId: at }),
        (e: unknown) =>
          toast({
            title: t`Couldn't add the picture`,
            description: uploadError(e),
            tone: 'danger',
          }),
      )
      .finally(() => setUploading(false));
  };

  const save = useMutation({
    mutationFn: () => {
      const productUrl = d.productUrl.trim();
      const was = template?.picture?.fileId ?? null;
      // A picture kept in a location the template isn't shared with can't come along (#432).
      const picture = pictureKept ? d.pictureFileId : null;
      const body: PlaceTemplateBody = {
        name: d.name.trim(),
        layout: templateLayoutOf(d),
        kindKey: d.kindKey,
        // #484: a rack has no compartments: no kind, names or codes for them.
        ...(isRack
          ? {}
          : {
              compartmentKindKey: d.compartmentKindKey,
              compartmentName: names.trim(),
              codePattern: d.codePattern.trim() ? d.codePattern.trim() : null,
            }),
        locationIds: d.locationIds,
        productUrl: productUrl || null,
        outerSize: outerSizeOf(d),
        ...(template
          ? picture !== was
            ? { pictureFileId: picture }
            : {}
          : picture
            ? { pictureFileId: picture }
            : {}),
      };
      return template
        ? placeTemplatesApi.update(template.id, body, template.rowVersion)
        : placeTemplatesApi.create(accountId, body);
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: placeTemplateKeys.all });
      const name = saved.name;
      toast({ title: template ? t`Saved ${name}` : t`Added ${name}`, tone: 'ok' });
      onDone();
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!d.name.trim()) next.name = t`Give it a name, like Wide cube shelf.`;
    if (isRack) {
      if (rackUnitsProblem(Number(d.units))) {
        next.size = t`A rack is 1 to ${RACK_LIMITS.units} units high.`;
      }
    } else if (layoutProblem(layoutOf(d))) {
      const side = fmt.num(PLACE_LAYOUT_LIMITS.side);
      const most = fmt.num(PLACE_LAYOUT_LIMITS.cells);
      const count = fmt.num(PLACE_LAYOUT_LIMITS.count);
      next.size = t`A grid is 1 to ${side} across and up, at most ${most} cubes; shelves and drawers 1 to ${count}.`;
    }
    if (!isRack && patternProblem(names, { code: false })) {
      next.names = t`Use ${N} for the number, or ${ROW} and ${COL}.`;
    }
    if (
      !isRack &&
      d.codePattern.trim() &&
      patternProblem(d.codePattern, { code: true, distinct: true })
    ) {
      next.codes = t`Use ${N}, or ${ROW} and ${COL}, so each one gets its own code.`;
    }
    if (d.locationIds.length === 0) next.locations = t`Share it with at least one location.`;
    if (d.productUrl.trim() && productUrlProblem(d.productUrl.trim())) {
      next.link = t`A product link is a web page, starting with https://`;
    }
    const outer = outerSizeOf(d);
    if (outer && outerSizeProblem(outer)) {
      const max = fmt.num(OUTER_SIZE_MAX_CM);
      next.outer = t`Whole centimetres, 1 to ${max}.`;
    }
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };

  const numeric = { inputMode: 'numeric' as const, dir: 'ltr' as const };
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {editing.mode === 'new' && sources.length > 0 ? (
        <Select<(typeof sources)[number]>
          label={t`Start from (optional)`}
          items={sources}
          value={null}
          onChange={(key) => startFrom(String(key))}
          description={t`Fills the form with a built-in template or one of yours.`}
        >
          {(item) => (
            <SelectItem id={item.id} textValue={item.name}>
              <bdi>{item.name}</bdi>
            </SelectItem>
          )}
        </Select>
      ) : null}
      <TextField
        label={t`Name`}
        value={d.name}
        maxLength={80}
        onChange={(v) => set({ name: v })}
        isInvalid={!!errors.name}
        errorMessage={errors.name}
        inputProps={{ dir: 'auto' }}
      />
      <Segmented
        label={t`Compartments`}
        value={d.kind}
        onChange={(kind) =>
          set({
            kind,
            ...(kind === 'rack' ? {} : { compartmentKindKey: COMPARTMENT_KIND[kind] }),
            compartmentName: d.compartmentName,
          })
        }
        options={[
          { id: 'grid', label: t`Cubes` },
          { id: 'levels', label: t`Shelves` },
          { id: 'drawers', label: t`Drawers` },
          // #484: a rack, measured in rack units, with no compartments.
          { id: 'rack', label: t`Rack` },
        ]}
      />
      {isRack ? (
        <>
          <TextField
            label={t({ message: 'Units', context: 'rack' })}
            description={t`How many rack units (U) high.`}
            value={d.units}
            onChange={(v) => set({ units: v.replace(/\D/g, '') })}
            isInvalid={!!errors.size}
            inputProps={numeric}
          />
          <Segmented<RackNumbering>
            label={t`Numbered from`}
            value={d.numbering}
            onChange={(numbering) => set({ numbering })}
            oneRow
            options={[
              { id: 'bottom', label: t`The bottom` },
              { id: 'top', label: t`The top` },
            ]}
          />
          <Segmented<'19' | '10'>
            label={t`Rack width`}
            value={d.width === 10 ? '10' : '19'}
            onChange={(w) => set({ width: w === '10' ? 10 : 19 })}
            oneRow
            options={[
              { id: '19', label: inches(19) },
              { id: '10', label: inches(10) },
            ]}
          />
          <Segmented<RackMount>
            label={t`Mounted`}
            value={d.mount}
            onChange={(mount) => set({ mount })}
            oneRow
            options={[
              { id: 'floor', label: t`On the floor` },
              { id: 'wall', label: t`On the wall` },
            ]}
          />
        </>
      ) : d.kind === 'grid' ? (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={t`Across`}
            value={d.across}
            onChange={(v) => set({ across: v.replace(/\D/g, '') })}
            isInvalid={!!errors.size}
            inputProps={numeric}
          />
          <TextField
            label={t`Up, standing upright`}
            value={d.up}
            onChange={(v) => set({ up: v.replace(/\D/g, '') })}
            isInvalid={!!errors.size}
            inputProps={numeric}
          />
        </div>
      ) : (
        <TextField
          label={t`How many`}
          value={d.count}
          onChange={(v) => set({ count: v.replace(/\D/g, '') })}
          isInvalid={!!errors.size}
          inputProps={numeric}
        />
      )}
      {errors.size ? (
        <p className="m-0 text-small text-danger" role="alert">
          {errors.size}
        </p>
      ) : null}
      <Select<(typeof kindItems)[number]>
        label={t`Kind of the furniture`}
        items={kindItems}
        value={d.kindKey}
        onChange={(key) => set({ kindKey: String(key) })}
      >
        {(item) => (
          <SelectItem id={item.id} textValue={item.name}>
            <bdi>{item.name}</bdi>
          </SelectItem>
        )}
      </Select>
      {/* #484: a rack has no compartments to kind, name or code. */}
      {isRack ? null : (
        <>
          <Select<(typeof kindItems)[number]>
            label={t`Kind of each compartment`}
            items={kindItems}
            value={d.compartmentKindKey}
            onChange={(key) => set({ compartmentKindKey: String(key) })}
          >
            {(item) => (
              <SelectItem id={item.id} textValue={item.name}>
                <bdi>{item.name}</bdi>
              </SelectItem>
            )}
          </Select>
          <TextField
            label={t`Compartment names`}
            value={names}
            maxLength={120}
            description={t`${N} is the number, ${ROW} and ${COL} where it sits, ${PARENT} the furniture’s code and ${PARENT_NAME} its name.`}
            onChange={(v) => set({ compartmentName: v })}
            isInvalid={!!errors.names}
            errorMessage={errors.names}
            inputProps={{ dir: 'auto' }}
          />
          <TextField
            label={t`Compartment codes (optional)`}
            value={d.codePattern}
            maxLength={100}
            placeholder="{parent}-F{col:02}{row:02}"
            onChange={(v) => set({ codePattern: v })}
            isInvalid={!!errors.codes}
            errorMessage={errors.codes}
            inputProps={{ dir: 'ltr' }}
          />
        </>
      )}
      <div className="grid gap-2">
        <span className="font-medium text-small">
          <Trans>Picture (optional)</Trans>
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {d.pictureUrl ? (
            <img
              src={d.pictureUrl}
              alt={t`The template, as it looks`}
              className="size-16 rounded-md border border-line object-cover"
            />
          ) : null}
          <FileTrigger
            acceptedFileTypes={['image/*']}
            onSelect={(files) => choosePicture(files?.[0])}
          >
            <Button variant="secondary" size="small" isPending={uploading}>
              <CameraIcon className="size-4" />
              {d.pictureFileId ? <Trans>Change the picture</Trans> : <Trans>Add a picture</Trans>}
            </Button>
          </FileTrigger>
          {d.pictureFileId ? (
            <Button
              variant="ghost"
              size="small"
              onPress={() =>
                set({ pictureFileId: null, pictureUrl: null, pictureLocationId: null })
              }
            >
              <Trans>Remove the picture</Trans>
            </Button>
          ) : null}
        </div>
        {d.pictureFileId && !pictureKept ? (
          <p className="m-0 text-small text-ink-2 [overflow-wrap:anywhere]" role="status">
            <Trans>
              Not saved with it: this picture is kept in a location it isn’t shared with. Add it
              again, or share it there too.
            </Trans>
          </p>
        ) : null}
        <p className="m-0 text-small text-ink-2 [overflow-wrap:anywhere]">
          <Trans>
            A product photo or a drawing. Furniture made from it shows it until it has a photo of
            its own.
          </Trans>
        </p>
      </div>
      <TextField
        label={t`Product link (optional)`}
        value={d.productUrl}
        maxLength={2000}
        placeholder="https://"
        onChange={(v) => set({ productUrl: v })}
        isInvalid={!!errors.link}
        errorMessage={errors.link}
        inputProps={{ dir: 'ltr', inputMode: 'url' }}
      />
      <div className="grid gap-2">
        <span className="font-medium text-small">
          <Trans>Outer size in cm (optional)</Trans>
        </span>
        <div className="grid grid-cols-3 gap-3">
          <TextField
            label={t`Width`}
            value={d.widthCm}
            onChange={(v) => set({ widthCm: v.replace(/\D/g, '') })}
            isInvalid={!!errors.outer}
            inputProps={numeric}
          />
          <TextField
            label={t`Depth`}
            value={d.depthCm}
            onChange={(v) => set({ depthCm: v.replace(/\D/g, '') })}
            isInvalid={!!errors.outer}
            inputProps={numeric}
          />
          <TextField
            label={t`Height`}
            value={d.heightCm}
            onChange={(v) => set({ heightCm: v.replace(/\D/g, '') })}
            isInvalid={!!errors.outer}
            inputProps={numeric}
          />
        </div>
        {errors.outer ? (
          <p className="m-0 text-small text-danger" role="alert">
            {errors.outer}
          </p>
        ) : null}
      </div>
      <Select<(typeof locationItems)[number], 'multiple'>
        label={t`Share with`}
        selectionMode="multiple"
        items={locationItems}
        value={d.locationIds}
        onChange={(keys) => set({ locationIds: [...keys].map(String) })}
        description={t`Members of these locations can make furniture from it.`}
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
