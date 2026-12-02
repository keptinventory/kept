/**
 * Location settings → Label webhook (kept#624): the address a location's "Print label" presses
 * send a `label.print` request to (a Raspberry Pi, a label-printer bridge, n8n). Owners and admins
 * only. The secret is write-only: the form never shows it, an empty field keeps the saved one, and
 * "Remove secret" clears it. Saving always sends the whole form: the server replaces, not merges.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { type FormEvent, useRef, useState } from 'react';
import {
  useLabelWebhook,
  useRemoveLabelWebhook,
  useSaveLabelWebhook,
  useTestLabelWebhook,
} from '@/api/label-webhook/queries';
import type { LabelWebhook, LabelWebhookInput } from '@/api/label-webhook/types';
import { XIcon } from '@/components/icons';
import { ErrorState, LoadingRows, Notice, Section, useErrorText } from '@/components/page';
import { isPrivateAddressError, PrivateAddressLink } from '@/components/private-address-link';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { MAX_PARAMS, type ParamRow, paramProblem, rowsToParams } from './params';
import { headerNameProblem, sameTarget, useReasonWords } from './words';

export function LabelWebhookSettings({ locationId }: { locationId: string }) {
  const query = useLabelWebhook(locationId);
  if (query.isPending) return <LoadingRows rows={3} />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const { webhook } = query.data;
  return (
    <div className="grid gap-5">
      {webhook ? <Status locationId={locationId} webhook={webhook} /> : null}
      <WebhookForm
        // A saved change brings a new `updatedAt`: the form starts again from what is saved.
        key={webhook?.updatedAt ?? 'new'}
        locationId={locationId}
        webhook={webhook}
      />
    </div>
  );
}

function Status({ locationId, webhook: w }: { locationId: string; webhook: LabelWebhook }) {
  const { t } = useLingui();
  const fmt = useFormat();
  const confirm = useConfirm();
  const errorText = useErrorText();
  const words = useReasonWords();
  const test = useTestLabelWebhook(locationId);
  const remove = useRemoveLabelWebhook(locationId);
  const onRemove = async () => {
    const yes = await confirm({
      title: t`Remove the label webhook?`,
      body: t`Print label stops working for everyone here until you set it up again. The saved secret is deleted.`,
      confirmLabel: t`Remove webhook`,
      destructive: true,
    });
    if (!yes) return;
    remove.mutate(undefined, {
      onSuccess: () => toast({ title: t`Label webhook removed`, tone: 'ok' }),
      onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
    });
  };
  const result = test.data;
  return (
    <Section title={<Trans>Label webhook</Trans>}>
      <div className="grid gap-1 rounded-[10px] border border-line bg-surface px-3.5 py-3">
        <span className="font-semibold [overflow-wrap:anywhere]">
          <bdi>{w.url}</bdi>
        </span>
        <span className="text-small text-ink-3">
          {w.hasSecret ? <Trans>Secret saved</Trans> : <Trans>No secret</Trans>}
          {fmt.sep}
          {w.headerName ? <bdi>{w.headerName}</bdi> : <Trans>No header</Trans>}
          {fmt.sep}
          <Trans>Changed {fmt.relative(w.updatedAt)}</Trans>
        </span>
        <div className="flex flex-wrap gap-2 pt-1.5">
          <Button
            variant="secondary"
            size="small"
            isPending={test.isPending}
            onPress={() => test.mutate()}
          >
            <Trans>Test webhook</Trans>
          </Button>
          <Button
            variant="ghost"
            size="small"
            isPending={remove.isPending}
            onPress={() => void onRemove()}
          >
            <Trans>Remove webhook</Trans>
          </Button>
        </div>
        <p className="m-0 text-small text-ink-3">
          <Trans>
            The test sends a real sample label to the saved address. The receiver may really print a
            label.
          </Trans>
        </p>
      </div>
      {test.error ? (
        <Notice tone="danger" title={<Trans>Kept couldn't send the sample</Trans>}>
          {errorText(test.error)}
        </Notice>
      ) : result?.ok ? (
        <Notice tone="ok" title={<Trans>The receiver took the sample</Trans>}>
          {result.status ? <Trans>It answered {result.status}.</Trans> : null}
        </Notice>
      ) : result ? (
        <Notice
          tone="danger"
          title={<Trans>The receiver didn't take the sample</Trans>}
          action={result.error === 'private_address' ? <PrivateAddressLink /> : undefined}
        >
          {words(result.error)}
        </Notice>
      ) : null}
    </Section>
  );
}

function WebhookForm({
  locationId,
  webhook,
}: {
  locationId: string;
  webhook: LabelWebhook | null;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const words = useReasonWords();
  const save = useSaveLabelWebhook(locationId);
  const nextId = useRef(0);
  const row = (key: string, value: string): ParamRow => ({ id: nextId.current++, key, value });
  const [url, setUrl] = useState(webhook?.url ?? '');
  const [headerName, setHeaderName] = useState(webhook?.headerName ?? '');
  const [secret, setSecret] = useState('');
  const [removeSecret, setRemoveSecret] = useState(false);
  const [rows, setRows] = useState<ParamRow[]>(() =>
    Object.entries(webhook?.params ?? {}).map(([k, v]) => row(k, v)),
  );
  const [problem, setProblem] = useState<string | null>(null);

  const typedSecret = secret.trim();
  // A changed address or header name drops the saved secret (the server's rule): say so first.
  const targetChanged = webhook ? !sameTarget(webhook, url, headerName) : false;
  const keepsSecret = Boolean(webhook?.hasSecret) && !removeSecret && !targetChanged;
  const hasSecret = Boolean(typedSecret) || keepsSecret;
  const losesSecret = Boolean(webhook?.hasSecret) && targetChanged && !typedSecret && !removeSecret;

  const headerProblem = headerNameProblem(headerName);
  const rowProblems = rows.map((r, i) => paramProblem(r, rows.slice(0, i)));
  const problemText = (code: string | null) =>
    code === 'name'
      ? t`Letters, digits and _ . - only, up to 64.`
      : code === 'value'
        ? t`At most 200 characters.`
        : code === 'duplicate'
          ? t`That name is used twice.`
          : code === 'half'
            ? t`Give the name and its value, or remove the row.`
            : undefined;
  const ready = url.trim() !== '' && !headerProblem && rowProblems.every((p) => p === null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const trimmedHeader = headerName.trim();
    const body: LabelWebhookInput = {
      url: url.trim(),
      // Empty means none: left out, never sent as the placeholder or as ''.
      ...(trimmedHeader ? { headerName: trimmedHeader } : {}),
      params: rowsToParams(rows),
      // Empty keeps the saved secret (sent as no `secret`); null clears it.
      ...(typedSecret ? { secret: typedSecret } : removeSecret ? { secret: null } : {}),
    };
    save.mutate(body, {
      onSuccess: () => {
        setSecret('');
        setRemoveSecret(false);
        setProblem(null);
        toast({
          title: webhook ? t`Label webhook saved` : t`Label webhook set up`,
          tone: 'ok',
        });
      },
      onError: (err) =>
        setProblem(isPrivateAddressError(err) ? words('private_address') : errorText(err)),
    });
  };

  return (
    <Section title={webhook ? <Trans>Change the webhook</Trans> : <Trans>Set up a webhook</Trans>}>
      {webhook ? null : (
        <p className="m-0 text-ink-2">
          <Trans>
            Print label then sends the label's data (name, short code, place) to an address you run,
            such as a label printer's bridge or n8n. Kept doesn't talk to the printer itself.
          </Trans>
        </p>
      )}
      <form
        onSubmit={submit}
        className="grid gap-3.5 rounded-[10px] border border-line bg-surface p-3.5 [&_input]:scroll-mb-36"
      >
        <TextField
          label={t`Webhook address`}
          description={t`Where Kept sends the label. For example https://labels.example.com/print.`}
          value={url}
          onChange={setUrl}
          inputMode="url"
          autoComplete="off"
          isRequired
        />
        <TextField
          label={t`Header name`}
          description={t`Optional. The header the secret travels in, for example Authorization.`}
          placeholder="Authorization"
          value={headerName}
          onChange={setHeaderName}
          autoComplete="off"
          inputProps={{ autoCapitalize: 'none', spellCheck: false }}
          isInvalid={Boolean(headerProblem)}
          errorMessage={
            headerProblem
              ? t`Letters, digits and hyphens, starting with a letter. Not a name HTTP or Kept uses itself, such as Host, Cookie, Content-* or Kept-*.`
              : undefined
          }
        />
        <PasswordField
          label={t`Secret`}
          description={
            webhook?.hasSecret && !removeSecret
              ? t`Saved – leave empty to keep it.`
              : t`Optional. Sent in the header above, and used to sign every request.`
          }
          value={secret}
          onChange={setSecret}
          autoComplete="new-password"
        />
        {webhook?.hasSecret ? (
          <div>
            {removeSecret ? (
              <div className="flex flex-wrap items-center gap-2 text-small text-ink-2">
                <Trans>The secret is removed when you save.</Trans>
                <Button variant="ghost" size="small" onPress={() => setRemoveSecret(false)}>
                  <Trans>Keep it</Trans>
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="small"
                onPress={() => {
                  setRemoveSecret(true);
                  setSecret('');
                }}
              >
                <Trans>Remove secret</Trans>
              </Button>
            )}
          </div>
        ) : null}
        {losesSecret ? (
          <Notice tone="warn" title={<Trans>The saved secret goes</Trans>}>
            <Trans>
              Changing the URL or header removes the saved secret — enter it again to keep signing.
            </Trans>
          </Notice>
        ) : null}
        {hasSecret && !headerName.trim() ? (
          <Notice tone="info" title={<Trans>Signature only</Trans>}>
            <Trans>
              Without a header name, the secret only signs the request (Kept-Signature). It is not
              sent as a header.
            </Trans>
          </Notice>
        ) : null}
        {hasSecret ? null : (
          <Notice tone="warn" title={<Trans>No authentication</Trans>}>
            <Trans>Requests are sent unsigned and without authentication.</Trans>
          </Notice>
        )}

        <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
          <legend className="mb-1 p-0 font-semibold text-[12px] leading-none tracking-[.02em] text-ink-3">
            <Trans>Parameters</Trans>
          </legend>
          <p className="m-0 text-small text-ink-3">
            <Trans>
              Optional name and value pairs, sent in every request. For example a printer name or a
              label size.
            </Trans>
          </p>
          {rows.map((r, i) => (
            <div key={r.id} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
              <TextField
                aria-label={t`Parameter name ${i + 1}`}
                placeholder={t`Name`}
                value={r.key}
                onChange={(key) => setRows(rows.map((x) => (x.id === r.id ? { ...x, key } : x)))}
                autoComplete="off"
                inputProps={{ autoCapitalize: 'none', spellCheck: false }}
                isInvalid={rowProblems[i] === 'name' || rowProblems[i] === 'duplicate'}
                errorMessage={problemText(rowProblems[i] ?? null)}
              />
              <TextField
                aria-label={t`Parameter value ${i + 1}`}
                placeholder={t`Value`}
                value={r.value}
                onChange={(value) =>
                  setRows(rows.map((x) => (x.id === r.id ? { ...x, value } : x)))
                }
                autoComplete="off"
                isInvalid={rowProblems[i] === 'value' || rowProblems[i] === 'half'}
                errorMessage={
                  rowProblems[i] === 'value' || rowProblems[i] === 'half'
                    ? problemText(rowProblems[i] ?? null)
                    : undefined
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t`Remove parameter ${i + 1}`}
                onPress={() => setRows(rows.filter((x) => x.id !== r.id))}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              size="small"
              isDisabled={rows.length >= MAX_PARAMS}
              onPress={() => setRows([...rows, row('', '')])}
            >
              <Trans>Add a parameter</Trans>
            </Button>
          </div>
        </fieldset>

        {problem ? (
          <Notice
            tone="danger"
            title={<Trans>Kept couldn't save the webhook</Trans>}
            action={isPrivateAddressError(save.error) ? <PrivateAddressLink /> : undefined}
          >
            {problem}
          </Notice>
        ) : null}
        {/* On a phone Save sticks above the tab bar, so it stays reachable when the on-screen
            keyboard leaves little of the page. */}
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 -mx-3.5 -mb-3.5 rounded-b-[10px] border-t border-line bg-surface px-3.5 py-3 md:static md:m-0 md:rounded-none md:border-0 md:p-0">
          <Button type="submit" isPending={save.isPending} isDisabled={!ready}>
            <Trans>Save</Trans>
          </Button>
        </div>
      </form>
    </Section>
  );
}
