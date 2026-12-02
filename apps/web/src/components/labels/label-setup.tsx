/**
 * Account settings → Labels (#389): the account's own sheet templates and its printers, each on a
 * sub-tab of its own (`show`, in the URL) and each on the list standard: search, filters,
 * grouping, sort and pages, held in the URL (lib/url-state.ts).
 *
 * A sheet template is the paper (`SheetEditor`); it shows in the stock picker beside the built-in
 * stocks wherever this account's locations print. Its list filters by what its labels print and
 * by paper, groups by either, and sorts by name or last change. A printer profile is the
 * printer's calibration, chosen when printing, so one printer's feed offset corrects every sheet
 * it prints; its list filters by whether it corrects anything. Whoever may print labels in one of
 * the account's locations makes and changes them (owners, admins and members); owners and admins
 * delete them; viewers read them.
 */
import { contentForCell } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  captureApi,
  captureKeys,
  useLabelTemplatePages,
  usePrinterProfilePages,
} from '@/api/capture/queries';
import type {
  LabelTemplate,
  LabelTemplateBody,
  LabelTemplateListParams,
  PrinterProfile,
  PrinterProfileBody,
  PrinterProfileListParams,
} from '@/api/capture/types';
import { isApiError } from '@/api/client';
import { PrinterIcon } from '@/components/icons';
import { type FilterDef, ListSurface } from '@/components/list-surface';
import { EmptyState, LinkButton, Notice, Section, useErrorText } from '@/components/page';
import type { AccountScope } from '@/components/registries/api';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Segmented } from '@/components/ui/segmented';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useLengths } from '@/lib/units';
import { type ListState, useListState } from '@/lib/url-state';
import { showFigure } from './number-input';
import { EMPTY_PRINTER, type PrinterDraft, PrinterEditor } from './printer-editor';
import { draftOf, EMPTY_SHEET, type SheetDraft, SheetEditor } from './sheet-editor';
import { rememberedStock } from './stock-picker';

export type LabelSetupTab = 'sheets' | 'printers';

type Editing =
  | { kind: 'sheet'; row: LabelTemplate | null; draft: SheetDraft }
  | { kind: 'printer'; row: PrinterProfile | null; draft: PrinterDraft };

/** "What didn't add up", from the server's 400, in the person's words. */
function useSaveError() {
  const { t } = useLingui();
  const errorText = useErrorText();
  return (e: unknown): string | null => {
    if (!e) return null;
    if (isApiError(e) && e.code === 'validation' && Array.isArray(e.details.problems)) {
      return t`The figures don't add up to the page. Check the one that is off.`;
    }
    return errorText(e);
  };
}

const one = <T extends string>(list: ListState, key: string, allowed: readonly T[]) => {
  const v = list.filters[key];
  return v?.filter((x): x is T => (allowed as readonly string[]).includes(x));
};

/** The list's URL state as the server's parameters. */
function sheetParams(list: ListState): LabelTemplateListParams {
  const content = one(list, 'content', ['full', 'compact', 'code'] as const);
  const page = one(list, 'page', ['a4', 'letter', 'other'] as const);
  const not = list.not.filter((k) => k === 'content' || k === 'page');
  return {
    ...(list.q ? { q: list.q } : {}),
    ...(content?.length ? { content } : {}),
    ...(page?.length ? { page } : {}),
    ...(not.length ? { not } : {}),
    ...(list.group === 'page' || list.group === 'content' ? { group: list.group } : {}),
    ...(list.sort === 'name' || list.sort === 'updated' ? { sort: list.sort } : {}),
    ...(list.dir ? { dir: list.dir } : {}),
  };
}

function printerParams(list: ListState): PrinterProfileListParams {
  const corrected = one(list, 'corrected', ['yes', 'no'] as const);
  const not = list.not.filter((k) => k === 'corrected');
  return {
    ...(list.q ? { q: list.q } : {}),
    ...(corrected?.length ? { corrected } : {}),
    ...(not.length ? { not } : {}),
    ...(list.sort === 'name' || list.sort === 'updated' ? { sort: list.sort } : {}),
    ...(list.dir ? { dir: list.dir } : {}),
  };
}

export function LabelSetup({
  scope,
  show,
  onShow,
}: {
  scope: AccountScope;
  show: LabelSetupTab;
  onShow: (tab: LabelSetupTab) => void;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const saveError = useSaveError();
  const accountId = scope.accountId;
  const [editing, setEditing] = useState<Editing | null>(null);
  const canWrite = scope.role !== null && scope.role !== 'viewer';

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: captureKeys.labels.templates(accountId) });
    void qc.invalidateQueries({ queryKey: captureKeys.labels.printers(accountId) });
  };
  const saveSheet = useMutation({
    mutationFn: async (vars: { row: LabelTemplate | null; sheet: LabelTemplateBody }) =>
      vars.row
        ? captureApi.updateLabelTemplate(vars.row.id, vars.row.rowVersion, vars.sheet)
        : captureApi.createLabelTemplate(accountId, vars.sheet),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast({ title: t`Sheet template saved`, tone: 'ok' });
    },
  });
  const savePrinter = useMutation({
    mutationFn: async (vars: { row: PrinterProfile | null; body: PrinterProfileBody }) =>
      vars.row
        ? captureApi.updatePrinterProfile(vars.row.id, vars.row.rowVersion, vars.body)
        : captureApi.createPrinterProfile(accountId, vars.body),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast({ title: t`Printer saved`, tone: 'ok' });
    },
  });

  if (editing?.kind === 'sheet') {
    return (
      <Section title={editing.row ? t`Change sheet template` : t`New sheet template`}>
        <SheetEditor
          initial={editing.draft}
          isNew={!editing.row}
          saving={saveSheet.isPending}
          error={saveError(saveSheet.error)}
          onCancel={() => {
            saveSheet.reset();
            setEditing(null);
          }}
          onSave={(sheet) => saveSheet.mutate({ row: editing.row, sheet })}
        />
      </Section>
    );
  }
  if (editing?.kind === 'printer') {
    return (
      <Section title={editing.row ? t`Change printer` : t`New printer`}>
        <PrinterEditor
          initial={editing.draft}
          saving={savePrinter.isPending}
          error={saveError(savePrinter.error)}
          onCancel={() => {
            savePrinter.reset();
            setEditing(null);
          }}
          onSave={(body) => savePrinter.mutate({ row: editing.row, body })}
        />
      </Section>
    );
  }

  return (
    <div className="grid gap-4">
      <Segmented<LabelSetupTab>
        label={t`Show`}
        value={show}
        onChange={onShow}
        options={[
          { id: 'sheets', label: <Trans>Sheet templates</Trans> },
          { id: 'printers', label: <Trans>Printers</Trans> },
        ]}
      />
      {show === 'printers' ? (
        <PrinterList scope={scope} canWrite={canWrite} onEdit={setEditing} onChanged={refresh} />
      ) : (
        <SheetList scope={scope} canWrite={canWrite} onEdit={setEditing} onChanged={refresh} />
      )}
      {!canWrite ? (
        <Notice>
          <Trans>
            Viewers see the sheets and printers; members, admins and owners change them.
          </Trans>
        </Notice>
      ) : null}
    </div>
  );
}

/** Delete, after asking; owners and admins only. */
function useRemove(onChanged: () => void) {
  const { t } = useLingui();
  const confirm = useConfirm();
  const saveError = useSaveError();
  const remove = useMutation({
    mutationFn: (what: { kind: 'sheet' | 'printer'; id: string }) =>
      what.kind === 'sheet'
        ? captureApi.deleteLabelTemplate(what.id)
        : captureApi.deletePrinterProfile(what.id),
    onSuccess: onChanged,
    onError: (e) => toast({ title: saveError(e) ?? '', tone: 'danger' }),
  });
  return async (kind: 'sheet' | 'printer', id: string, name: string) => {
    const ok = await confirm({
      title: kind === 'sheet' ? t`Delete this sheet template?` : t`Delete this printer?`,
      body:
        kind === 'sheet' ? (
          <Trans>
            <bdi>{name}</bdi> goes from the stock picker in every location of this account. Batches
            printed on it reprint on the default sheet.
          </Trans>
        ) : (
          <Trans>
            <bdi>{name}</bdi> and its calibration go for everyone who prints with it.
          </Trans>
        ),
      confirmLabel: t`Delete`,
      destructive: true,
    });
    if (ok) remove.mutate({ kind, id });
  };
}

type ListProps = {
  scope: AccountScope;
  canWrite: boolean;
  onEdit: (editing: Editing) => void;
  onChanged: () => void;
};

function SheetList({ scope, canWrite, onEdit, onChanged }: ListProps) {
  const { t } = useLingui();
  const fmt = useFormat();
  const { tag, imperial } = useLengths();
  const [list] = useListState();
  const query = useLabelTemplatePages(scope.accountId, sheetParams(list));
  const askDelete = useRemove(onChanged);
  const unit = imperial ? t`in` : t`mm`;
  const len = (mm: number) => showFigure(mm, tag, 'mm', imperial);
  const size = (w: number, h: number) => `${len(w)} × ${len(h)} ${unit}`;
  const contentLabel = {
    full: t`QR code, short ID, name and place`,
    compact: t`QR code and short ID`,
    code: t`Short ID only`,
  };
  const filters: FilterDef[] = [
    {
      key: 'content',
      label: t`Prints`,
      kind: 'multi',
      values: {
        from: 'static',
        options: (['full', 'compact', 'code'] as const).map((v) => ({
          value: v,
          label: contentLabel[v],
        })),
      },
    },
    {
      key: 'page',
      label: t`Paper`,
      kind: 'multi',
      values: {
        from: 'static',
        options: [
          { value: 'a4', label: t`A4` },
          { value: 'letter', label: t`Letter` },
          { value: 'other', label: t`Other size` },
        ],
      },
    },
  ];
  const line = (s: LabelTemplate) => {
    const cols = fmt.num(s.cols);
    const rows = fmt.num(s.rows);
    const page = size(s.page.w, s.page.h);
    const cell = size(s.cell.w, s.cell.h);
    return [t`Page ${page}`, t`${cols} × ${rows} labels, each ${cell}`].join(fmt.sep);
  };
  return (
    <section className="grid gap-3" aria-label={t`Sheet templates`}>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Your own label sheets, beside the built-in ones when printing in every location of this
          account. Enter the figures from the sheet's packet or the maker's template.
        </Trans>
      </p>
      {canWrite ? (
        <Button
          size="small"
          variant="secondary"
          className="justify-self-start"
          onPress={() => onEdit({ kind: 'sheet', row: null, draft: EMPTY_SHEET })}
        >
          <Trans>New sheet template</Trans>
        </Button>
      ) : null}
      <ListSurface<LabelTemplate>
        label={t`Sheet templates`}
        search={{ label: t`Search sheet templates`, placeholder: t`Search sheet templates` }}
        filters={filters}
        groups={[
          { value: 'page', label: t`Paper` },
          { value: 'content', label: t`Prints` },
        ]}
        sorts={[
          { value: 'name', label: t`Name` },
          { value: 'updated', label: t`Changed`, kind: 'date' },
        ]}
        query={query}
        getKey={(s) => s.id}
        groupOf={(s, by) =>
          by === 'page'
            ? { key: `${s.page.w}x${s.page.h}`, label: size(s.page.w, s.page.h) }
            : by === 'content'
              ? { key: contentForCell(s.cell), label: contentLabel[contentForCell(s.cell)] }
              : null
        }
        renderRow={(s) => (
          <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
            <div className="grid min-w-0 flex-1 gap-0.5">
              <span className="font-semibold text-[15px] leading-snug [overflow-wrap:anywhere]">
                <bdi>{s.name}</bdi>
              </span>
              <span className="text-small text-ink-2 [overflow-wrap:anywhere]">{line(s)}</span>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1">
              {canWrite ? (
                <>
                  <Button
                    size="small"
                    variant="ghost"
                    onPress={() => onEdit({ kind: 'sheet', row: s, draft: draftOf(s) })}
                  >
                    <Trans>Edit</Trans>
                  </Button>
                  <Button
                    size="small"
                    variant="ghost"
                    onPress={() => {
                      const copy = t`${s.name} (copy)`;
                      onEdit({
                        kind: 'sheet',
                        row: null,
                        draft: { ...draftOf(s), name: copy.slice(0, 80) },
                      });
                    }}
                  >
                    <Trans>Copy</Trans>
                  </Button>
                </>
              ) : null}
              {scope.canManage ? (
                <Button
                  size="small"
                  variant="ghost"
                  onPress={() => void askDelete('sheet', s.id, s.name)}
                >
                  <Trans>Delete</Trans>
                </Button>
              ) : null}
            </div>
          </div>
        )}
        empty={
          <EmptyState icon={<PrinterIcon />} title={t`No sheet templates yet`}>
            <Trans>Add one for a sheet the built-in stocks don't cover.</Trans>
          </EmptyState>
        }
      />
    </section>
  );
}

function PrinterList({ scope, canWrite, onEdit, onChanged }: ListProps) {
  const { t } = useLingui();
  const fmt = useFormat();
  const { tag, imperial } = useLengths();
  const [list] = useListState();
  const query = usePrinterProfilePages(scope.accountId, printerParams(list));
  const askDelete = useRemove(onChanged);
  const unit = imperial ? t`in` : t`mm`;
  const len = (mm: number) => showFigure(mm, tag, 'mm', imperial);
  const filters: FilterDef[] = [
    {
      key: 'corrected',
      label: t`Correction`,
      kind: 'multi',
      negatable: false,
      values: {
        from: 'static',
        options: [
          { value: 'yes', label: t`Corrected` },
          { value: 'no', label: t`No correction` },
        ],
      },
    },
  ];
  const line = (p: PrinterProfile) => {
    const parts: string[] = [];
    if (p.offsetX !== 0 || p.offsetY !== 0) {
      const x = `${len(p.offsetX)} ${unit}`;
      const y = `${len(p.offsetY)} ${unit}`;
      parts.push(t`Moved ${x} across, ${y} down`);
    }
    if (p.scaleX !== 100 || p.scaleY !== 100) {
      const x = showFigure(p.scaleX, tag, 'percent', false);
      const y = showFigure(p.scaleY, tag, 'percent', false);
      parts.push(t`Scaled ${x} % across, ${y} % down`);
    }
    return parts.length ? parts.join(fmt.sep) : t`No correction`;
  };
  return (
    <section className="grid gap-3" aria-label={t`Printers`}>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          A printer's correction, for when its labels land a little off. Choose it when printing; it
          moves every sheet printed with it.
        </Trans>
      </p>
      <div className="flex flex-wrap gap-2">
        {canWrite ? (
          <Button
            size="small"
            variant="secondary"
            onPress={() => onEdit({ kind: 'printer', row: null, draft: EMPTY_PRINTER })}
          >
            <Trans>New printer</Trans>
          </Button>
        ) : null}
        <LinkButton
          size="small"
          variant="secondary"
          to="/label-test"
          search={{ account: scope.accountId, stock: rememberedStock() }}
        >
          <Trans>Print a test page</Trans>
        </LinkButton>
      </div>
      <ListSurface<PrinterProfile>
        label={t`Printers`}
        search={{ label: t`Search printers`, placeholder: t`Search printers` }}
        filters={filters}
        sorts={[
          { value: 'name', label: t`Name` },
          { value: 'updated', label: t`Changed`, kind: 'date' },
        ]}
        query={query}
        getKey={(p) => p.id}
        renderRow={(p) => (
          <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
            <div className="grid min-w-0 flex-1 gap-0.5">
              <span className="font-semibold text-[15px] leading-snug [overflow-wrap:anywhere]">
                <bdi>{p.name}</bdi>
              </span>
              <span className="text-small text-ink-2 [overflow-wrap:anywhere]">{line(p)}</span>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1">
              <LinkButton
                size="small"
                variant="ghost"
                to="/label-test"
                search={{ account: scope.accountId, printer: p.id, stock: rememberedStock() }}
              >
                <Trans>Test page</Trans>
              </LinkButton>
              {canWrite ? (
                <Button
                  size="small"
                  variant="ghost"
                  onPress={() =>
                    onEdit({
                      kind: 'printer',
                      row: p,
                      draft: {
                        name: p.name,
                        offsetX: p.offsetX,
                        offsetY: p.offsetY,
                        scaleX: p.scaleX,
                        scaleY: p.scaleY,
                      },
                    })
                  }
                >
                  <Trans>Edit</Trans>
                </Button>
              ) : null}
              {scope.canManage ? (
                <Button
                  size="small"
                  variant="ghost"
                  onPress={() => void askDelete('printer', p.id, p.name)}
                >
                  <Trans>Delete</Trans>
                </Button>
              ) : null}
            </div>
          </div>
        )}
        empty={
          <EmptyState icon={<PrinterIcon />} title={t`No printers yet`}>
            <Trans>Add your printer, print the test page, then enter how far off it is.</Trans>
          </EmptyState>
        }
      />
    </section>
  );
}
