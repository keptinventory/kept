/**
 * Account settings → Labels (#389): the account's own sheet templates and its printers.
 *
 * A sheet template is the paper (labels.ts `SheetEditor`); it shows in the stock picker beside the
 * built-in stocks wherever this account's locations print. A printer profile is the printer's
 * calibration, chosen when printing, so one printer's feed offset corrects every sheet it prints.
 * Whoever may print labels in one of the account's locations makes and changes them (owners,
 * admins and members); owners and admins delete them; viewers read them. The list searches by
 * name (`q`, in the URL); an account keeps at most 100 of each.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { captureApi, captureKeys, useLabelTemplates } from '@/api/capture/queries';
import type { LabelTemplate, PrinterProfile, PrinterProfileBody } from '@/api/capture/types';
import { isApiError } from '@/api/client';
import { PrinterIcon } from '@/components/icons';
import {
  EmptyState,
  LinkButton,
  List,
  LoadingRows,
  Notice,
  Row,
  Section,
  useErrorText,
} from '@/components/page';
import type { AccountScope } from '@/components/registries/api';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useLengths } from '@/lib/units';
import { showFigure } from './number-input';
import { EMPTY_PRINTER, type PrinterDraft, PrinterEditor } from './printer-editor';
import { draftOf, EMPTY_SHEET, type SheetDraft, SheetEditor } from './sheet-editor';
import { rememberedStock } from './stock-picker';
import { usePrinterProfiles } from './stocks';

type Editing =
  | { kind: 'sheet'; id: string | null; draft: SheetDraft }
  | { kind: 'printer'; id: string | null; draft: PrinterDraft };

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

export function LabelSetup({
  scope,
  q,
  onSearch,
}: {
  scope: AccountScope;
  q: string;
  onSearch: (q: string) => void;
}) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const saveError = useSaveError();
  const fmt = useFormat();
  const { tag, imperial } = useLengths();
  const accountId = scope.accountId;
  const templates = useLabelTemplates(accountId);
  const printers = usePrinterProfiles(accountId);
  const [editing, setEditing] = useState<Editing | null>(null);
  const canWrite = scope.role !== null && scope.role !== 'viewer';
  const canDelete = scope.canManage;
  const unit = imperial ? t`in` : t`mm`;
  const len = (mm: number) => showFigure(mm, tag, 'mm', imperial);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: captureKeys.labels.templates(accountId) });
    void qc.invalidateQueries({ queryKey: captureKeys.labels.printers(accountId) });
  };
  const saveSheet = useMutation({
    mutationFn: async (vars: {
      id: string | null;
      sheet: Omit<LabelTemplate, 'id' | 'accountId' | 'rowVersion' | 'createdAt' | 'updatedAt'>;
      rowVersion?: number;
    }) =>
      vars.id
        ? captureApi.updateLabelTemplate(vars.id, vars.rowVersion ?? 1, vars.sheet)
        : captureApi.createLabelTemplate(accountId, vars.sheet),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast({ title: t`Sheet template saved`, tone: 'ok' });
    },
  });
  const savePrinter = useMutation({
    mutationFn: async (vars: {
      id: string | null;
      body: PrinterProfileBody;
      rowVersion?: number;
    }) =>
      vars.id
        ? captureApi.updatePrinterProfile(vars.id, vars.rowVersion ?? 1, vars.body)
        : captureApi.createPrinterProfile(accountId, vars.body),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast({ title: t`Printer saved`, tone: 'ok' });
    },
  });
  const remove = useMutation({
    mutationFn: (what: { kind: 'sheet' | 'printer'; id: string }) =>
      what.kind === 'sheet'
        ? captureApi.deleteLabelTemplate(what.id)
        : captureApi.deletePrinterProfile(what.id),
    onSuccess: refresh,
    onError: (e) => toast({ title: saveError(e) ?? '', tone: 'danger' }),
  });

  if (templates.isPending || printers.isPending) return <LoadingRows rows={3} />;

  const needle = q.trim().toLocaleLowerCase();
  const match = (name: string) => !needle || name.toLocaleLowerCase().includes(needle);
  const sheets = (templates.data?.items ?? []).filter((x) => match(x.name));
  const printerList = (printers.data?.items ?? []).filter((x) => match(x.name));
  const sheetById = (id: string | null) => templates.data?.items.find((x) => x.id === id);
  const printerById = (id: string | null) => printers.data?.items.find((x) => x.id === id);

  if (editing?.kind === 'sheet') {
    const before = sheetById(editing.id);
    return (
      <Section title={editing.id ? t`Change sheet template` : t`New sheet template`}>
        <SheetEditor
          initial={editing.draft}
          isNew={!editing.id}
          saving={saveSheet.isPending}
          error={saveError(saveSheet.error)}
          onCancel={() => {
            saveSheet.reset();
            setEditing(null);
          }}
          onSave={(sheet) =>
            saveSheet.mutate({
              id: editing.id,
              sheet,
              ...(before ? { rowVersion: before.rowVersion } : {}),
            })
          }
        />
      </Section>
    );
  }
  if (editing?.kind === 'printer') {
    const before = printerById(editing.id);
    return (
      <Section title={editing.id ? t`Change printer` : t`New printer`}>
        <PrinterEditor
          initial={editing.draft}
          saving={savePrinter.isPending}
          error={saveError(savePrinter.error)}
          onCancel={() => {
            savePrinter.reset();
            setEditing(null);
          }}
          onSave={(body) =>
            savePrinter.mutate({
              id: editing.id,
              body,
              ...(before ? { rowVersion: before.rowVersion } : {}),
            })
          }
        />
      </Section>
    );
  }

  const sheetLine = (s: LabelTemplate) => {
    const cols = fmt.num(s.cols);
    const rows = fmt.num(s.rows);
    const page = `${len(s.page.w)} × ${len(s.page.h)} ${unit}`;
    const cell = `${len(s.cell.w)} × ${len(s.cell.h)} ${unit}`;
    return [t`Page ${page}`, t`${cols} × ${rows} labels, each ${cell}`].join(fmt.sep);
  };
  const printerLine = (p: PrinterProfile) => {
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
  const askDelete = async (kind: 'sheet' | 'printer', id: string, name: string) => {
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

  return (
    <div className="grid gap-6">
      <TextField
        label={t`Search sheets and printers`}
        value={q}
        onChange={onSearch}
        className="max-w-sm"
      />
      <Section
        title={<Trans>Sheet templates</Trans>}
        action={
          canWrite ? (
            <Button
              size="small"
              variant="secondary"
              onPress={() => setEditing({ kind: 'sheet', id: null, draft: EMPTY_SHEET })}
            >
              <Trans>New sheet template</Trans>
            </Button>
          ) : null
        }
      >
        <p className="m-0 text-small text-ink-2">
          <Trans>
            Your own label sheets, beside the built-in ones when printing in every location of this
            account. Enter the figures from the sheet's packet or the maker's template.
          </Trans>
        </p>
        {sheets.length === 0 ? (
          <EmptyState icon={<PrinterIcon />} title={t`No sheet templates yet`}>
            {needle ? (
              <Trans>None matches the search.</Trans>
            ) : (
              <Trans>Add one for a sheet the built-in stocks don't cover.</Trans>
            )}
          </EmptyState>
        ) : (
          <List>
            {sheets.map((s) => (
              <li key={s.id}>
                <Row
                  title={<bdi>{s.name}</bdi>}
                  subtitle={sheetLine(s)}
                  trailing={
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {canWrite ? (
                        <>
                          <Button
                            size="small"
                            variant="ghost"
                            onPress={() =>
                              setEditing({ kind: 'sheet', id: s.id, draft: draftOf(s) })
                            }
                          >
                            <Trans>Edit</Trans>
                          </Button>
                          <Button
                            size="small"
                            variant="ghost"
                            onPress={() => {
                              const copy = t`${s.name} (copy)`;
                              setEditing({
                                kind: 'sheet',
                                id: null,
                                draft: { ...draftOf(s), name: copy.slice(0, 80) },
                              });
                            }}
                          >
                            <Trans>Copy</Trans>
                          </Button>
                        </>
                      ) : null}
                      {canDelete ? (
                        <Button
                          size="small"
                          variant="ghost"
                          onPress={() => void askDelete('sheet', s.id, s.name)}
                        >
                          <Trans>Delete</Trans>
                        </Button>
                      ) : null}
                    </div>
                  }
                />
              </li>
            ))}
          </List>
        )}
      </Section>

      <Section
        title={<Trans>Printers</Trans>}
        action={
          canWrite ? (
            <Button
              size="small"
              variant="secondary"
              onPress={() => setEditing({ kind: 'printer', id: null, draft: EMPTY_PRINTER })}
            >
              <Trans>New printer</Trans>
            </Button>
          ) : null
        }
      >
        <p className="m-0 text-small text-ink-2">
          <Trans>
            A printer's correction, for when its labels land a little off. Choose it when printing;
            it moves every sheet printed with it.
          </Trans>
        </p>
        {printerList.length === 0 ? (
          <EmptyState icon={<PrinterIcon />} title={t`No printers yet`}>
            {needle ? (
              <Trans>None matches the search.</Trans>
            ) : (
              <Trans>Add your printer, print the test page, then enter how far off it is.</Trans>
            )}
          </EmptyState>
        ) : (
          <List>
            {printerList.map((p) => (
              <li key={p.id}>
                <Row
                  title={<bdi>{p.name}</bdi>}
                  subtitle={printerLine(p)}
                  trailing={
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      <LinkButton
                        size="small"
                        variant="ghost"
                        to="/label-test"
                        search={{ account: accountId, printer: p.id, stock: rememberedStock() }}
                      >
                        <Trans>Test page</Trans>
                      </LinkButton>
                      {canWrite ? (
                        <Button
                          size="small"
                          variant="ghost"
                          onPress={() =>
                            setEditing({
                              kind: 'printer',
                              id: p.id,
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
                      {canDelete ? (
                        <Button
                          size="small"
                          variant="ghost"
                          onPress={() => void askDelete('printer', p.id, p.name)}
                        >
                          <Trans>Delete</Trans>
                        </Button>
                      ) : null}
                    </div>
                  }
                />
              </li>
            ))}
          </List>
        )}
        <LinkButton
          size="small"
          variant="secondary"
          className="justify-self-start"
          to="/label-test"
          search={{ account: accountId, stock: rememberedStock() }}
        >
          <Trans>Print a test page</Trans>
        </LinkButton>
      </Section>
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
