/**
 * Location settings → Label webhook (kept#624): the address a location's "Print" presses
 * send a `label.print` request to (a Raspberry Pi, a print bridge, n8n). Owners and admins
 * only. The secret is write-only: the form never shows it, an empty field keeps the saved one, and
 * "Remove secret" clears it. Saving always sends the whole form: the server replaces, not merges.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { type FormEvent, useRef, useState } from 'react';
import { isApiError } from '@/api/client';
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
import { headerNameProblem, sameTarget, secretProblem, urlProblem, useReasonWords } from './words';

export function LabelWebhookSettings({ locationId }: { locationId: string }) {
  const query = useLabelWebhook(locationId);
  if (query.isPending) return <LoadingRows rows={3} />;
  if (query.error) {
    // 409: the saved row can't be used, either because its columns no longer match their sealed
    // copy or because this server can't open it (no key, a damaged value). The answer carries
    // nothing to fill the form from, so it starts empty; saving it again repairs the row (no
    // secret kept), and removing it is the other way out.
    if (isApiError(query.error) && query.error.status === 409)
      return (
        <div className="grid gap-5">
          <Notice tone="warn" title={<Trans>Saved settings need to be saved again</Trans>}>
            <Trans>
              The saved webhook can't be read, either because it no longer matches its sealed copy
              or because this server's secret key changed, so Print can't send. Fill it in again and
              save to repair it, or remove it. The saved secret and parameters are not kept: enter
              them again.
            </Trans>
          </Notice>
          <WebhookForm key="repair" locationId={locationId} webhook={null} repair />
          <RemoveWebhook locationId={locationId} />
        </div>
      );
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  const { webhook } = query.data;
  return (
    <div className="grid gap-5">
      {/* A saved change brings a new `updatedAt`: the last test result is of the old settings. */}
      {webhook ? (
        <Status key={`status-${webhook.updatedAt}`} locationId={locationId} webhook={webhook} />
      ) : null}
      <WebhookForm
        // A saved change brings a new `updatedAt`: the form starts again from what is saved.
        key={`form-${webhook?.updatedAt ?? 'new'}`}
        locationId={locationId}
        webhook={webhook}
      />
    </div>
  );
}

/** Remove the webhook after asking: the same for a working one and for one that needs repair. */
function useRemoveWebhook(locationId: string) {
  const { t } = useLingui();
  const confirm = useConfirm();
  const errorText = useErrorText();
  const remove = useRemoveLabelWebhook(locationId);
  const onRemove = async () => {
    const yes = await confirm({
      title: t`Remove the label webhook?`,
      body: t`Print goes back to the browser's print dialog for everyone here. The saved secret is deleted.`,
      confirmLabel: t`Remove webhook`,
      destructive: true,
    });
    if (!yes) return;
    remove.mutate(undefined, {
      onSuccess: () => toast({ title: t`Label webhook removed`, tone: 'ok' }),
      onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
    });
  };
  return { remove, onRemove };
}

/** The way out of the repair state besides saving: take the unreadable webhook away. */
function RemoveWebhook({ locationId }: { locationId: string }) {
  const { remove, onRemove } = useRemoveWebhook(locationId);
  return (
    <div>
      <Button
        variant="ghost"
        size="small"
        isPending={remove.isPending}
        onPress={() => void onRemove()}
      >
        <Trans>Remove webhook</Trans>
      </Button>
    </div>
  );
}

function Status({ locationId, webhook: w }: { locationId: string; webhook: LabelWebhook }) {
  const fmt = useFormat();
  const errorText = useErrorText();
  const words = useReasonWords();
  const test = useTestLabelWebhook(locationId);
  const { remove, onRemove } = useRemoveWebhook(locationId);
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
          {result.status ? <Trans>The receiver answered {result.status}.</Trans> : null}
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
  repair = false,
}: {
  locationId: string;
  webhook: LabelWebhook | null;
  /** The saved row can't be read (409): the form starts empty and saving repairs it. */
  repair?: boolean;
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
  const [problem, setProblem] = useState<{
    text: string;
    privateAddress: boolean;
    hadSecret: boolean;
  } | null>(null);
  // Any edit takes the last refusal away: it described the form as it was.
  const edited =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setProblem(null);
      set(v);
    };

  // Sent as typed, never trimmed: the server takes printable characters, spaces only inside.
  const typedSecret = secret;
  // A changed address or header name drops the saved secret (the server's rule): say so first.
  const targetChanged = webhook ? !sameTarget(webhook, url, headerName) : false;
  const keepsSecret = Boolean(webhook?.hasSecret) && !removeSecret && !targetChanged;
  const hasSecret = Boolean(typedSecret) || keepsSecret;
  // Over plain http:// the secret (the header's value) crosses the network readable by anyone on
  // the way: warned about, not blocked (a receiver on a trusted network may well be http).
  const secretInClear = hasSecret && /^http:\/\//i.test(url.trim());
  const losesSecret = Boolean(webhook?.hasSecret) && targetChanged && !typedSecret && !removeSecret;

  const secretBad = typedSecret !== '' && secretProblem(typedSecret);
  const urlBad = urlProblem(url);
  const headerProblem = headerNameProblem(headerName);
  const rowProblems = rows.map((r, i) => paramProblem(r, rows.slice(0, i)));
  const problemText = (code: string | null) =>
    code === 'name'
      ? t`Letters, digits and _ . - only, up to 64 characters.`
      : code === 'value'
        ? t`At most 200 characters.`
        : code === 'duplicate'
          ? t`That name is used twice.`
          : code === 'half'
            ? t`Give the name and its value, or remove the row.`
            : undefined;
  const ready =
    url.trim() !== '' &&
    !urlBad &&
    !headerProblem &&
    !secretBad &&
    rowProblems.every((p) => p === null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const trimmedHeader = headerName.trim();
    const body: LabelWebhookInput = {
      url: url.trim(),
      // Empty means none: left out, never sent as the placeholder or as ''.
      ...(trimmedHeader ? { headerName: trimmedHeader } : {}),
      params: rowsToParams(rows),
      // Empty keeps the saved secret (sent as no `secret`); null clears it.
      // A repair form starts empty, so nothing typed means none: the saved one can't be kept.
      ...(typedSecret ? { secret: typedSecret } : removeSecret || repair ? { secret: null } : {}),
    };
    try {
      // The form starts again from what is saved (`key` in the parent), which clears the secret
      // field; awaiting here, not a callback, because that remount drops a callback.
      await save.mutateAsync(body);
      toast({
        title: webhook ? t`Label webhook saved` : t`Label webhook set up`,
        tone: 'ok',
      });
    } catch (err) {
      const privateAddress = isPrivateAddressError(err);
      // A refused save doesn't keep the secret in the page either: it is typed again.
      const hadSecret = secret !== '';
      setSecret('');
      setProblem({
        text: privateAddress ? words('private_address') : errorText(err),
        privateAddress,
        hadSecret,
      });
    }
  };

  return (
    <Section
      title={
        webhook ? (
          <Trans>Change the webhook</Trans>
        ) : repair ? (
          <Trans>Save the webhook again</Trans>
        ) : (
          <Trans>Set up a webhook</Trans>
        )
      }
    >
      {webhook || repair ? null : (
        <p className="m-0 text-ink-2">
          <Trans>
            Print then sends the label's data (name, short code, place) to an address you run, such
            as a print bridge or n8n. Kept doesn't talk to the printer itself.
          </Trans>
        </p>
      )}
      <form
        onSubmit={(e) => void submit(e)}
        className="grid gap-3.5 rounded-[10px] border border-line bg-surface p-3.5 [&_input]:scroll-mb-36"
      >
        <TextField
          label={t`Webhook address`}
          description={t`Where Kept sends the label. For example https://labels.example.com/print.`}
          value={url}
          onChange={edited(setUrl)}
          isInvalid={Boolean(urlBad)}
          errorMessage={
            urlBad === 'fragment'
              ? t`No #fragment in the address.`
              : urlBad === 'long'
                ? t`At most 500 characters.`
                : undefined
          }
          inputMode="url"
          autoComplete="off"
          isRequired
        />
        <TextField
          label={t`Header name`}
          description={t`Optional. The header the secret travels in, for example Authorization.`}
          placeholder="Authorization"
          value={headerName}
          onChange={edited(setHeaderName)}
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
          label={t({ message: 'Secret', context: 'webhook secret' })}
          description={
            webhook?.hasSecret && !removeSecret
              ? t`Saved – leave empty to keep it.`
              : t`Optional. Sent in the header above, and used to sign every request. For Authorization, enter the whole value, for example Bearer abc123.`
          }
          value={secret}
          onChange={edited((v: string) => {
            setSecret(v);
            // Typed text wins over a pending "Remove secret".
            if (v !== '') setRemoveSecret(false);
          })}
          isInvalid={Boolean(secretBad)}
          errorMessage={
            secretBad
              ? t`Printable characters, no space at the start or end, at most 512.`
              : undefined
          }
          autoComplete="new-password"
        />
        {webhook?.hasSecret ? (
          <div>
            {removeSecret ? (
              <div className="flex flex-wrap items-center gap-2 text-small text-ink-2">
                <Trans>The secret is removed when you save.</Trans>
                <Button
                  variant="ghost"
                  size="small"
                  onPress={() => {
                    setProblem(null);
                    setRemoveSecret(false);
                  }}
                >
                  <Trans>Keep it</Trans>
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="small"
                onPress={() => {
                  setProblem(null);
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
          <Notice tone="warn" title={<Trans>The saved secret is removed</Trans>}>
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
        {secretInClear ? (
          <Notice tone="warn" title={<Trans>The secret is sent in clear text</Trans>}>
            <Trans>
              This address starts with http://, so anyone on the network path can read the secret
              and the label data. Use an https:// address if the receiver offers one.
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
                onChange={edited((key: string) =>
                  setRows(rows.map((x) => (x.id === r.id ? { ...x, key } : x))),
                )}
                autoComplete="off"
                inputProps={{ autoCapitalize: 'none', spellCheck: false }}
                isInvalid={rowProblems[i] === 'name' || rowProblems[i] === 'duplicate'}
                errorMessage={problemText(rowProblems[i] ?? null)}
              />
              <TextField
                aria-label={t`Parameter value ${i + 1}`}
                placeholder={t({ message: 'Value', context: 'webhook parameter' })}
                value={r.value}
                onChange={edited((value: string) =>
                  setRows(rows.map((x) => (x.id === r.id ? { ...x, value } : x))),
                )}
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
                onPress={() => {
                  setProblem(null);
                  setRows(rows.filter((x) => x.id !== r.id));
                }}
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
              onPress={() => {
                setProblem(null);
                setRows([...rows, row('', '')]);
              }}
            >
              <Trans>Add a parameter</Trans>
            </Button>
          </div>
        </fieldset>

        {problem ? (
          <Notice
            tone="danger"
            title={<Trans>Kept couldn't save the webhook</Trans>}
            action={problem.privateAddress ? <PrivateAddressLink /> : undefined}
          >
            {problem.text}
            {problem.hadSecret ? (
              <>
                {' '}
                <Trans>The secret field was emptied: enter the secret again.</Trans>
              </>
            ) : null}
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
