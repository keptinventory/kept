/**
 * One inbox item (D18, D19, D36): the card for its kind. A draft shows its
 * photo and what AI filled in and accepted, the values that wait as Suggested (confirm `y` or
 * reject `n`), where naming is ("Naming…", "Waiting: AI paused until 1 Oct", "Waiting for Groq",
 * "Couldn't read this photo, Retry, Fill in by hand", "AI found nothing in this photo"), and the
 * AI line. Accept (`a`), Edit (`e`, inline, then Save), Move (`m`), Set type (`t`) and Discard
 * (`d`). A draft a connection added (#501) also says which one, and the purchase and notes it
 * came with; any draft lists the other fields Accept takes that are set (#730), and links to its
 * page for its type's own.
 */
import { AUTO_ACCEPT } from '@kept/shared';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useRef, useState } from 'react';
import { captureApi } from '@/api/capture/queries';
import { type AiStatus, canAcceptSuggestion, type InboxItem } from '@/api/capture/types';
import type { LocationSummary } from '@/api/types';
import { AiLine, useProviderName } from '@/components/ai/ai-line';
import { useClock, usePausedUntil, usePauseReason } from '@/components/ai/paused-banner';
import { WaitingForProvider } from '@/components/ai/status-line';
import { useHint } from '@/components/hints/use-hint';
import { LabelTape } from '@/components/id-chip';
import { useTypeName } from '@/components/places/labels';
import { PathText } from '@/components/places/rows';
import { useConditionLabels } from '@/components/things/labels';
import { isChosen, TypePicker, WherePicker, type WhereValue } from '@/components/things/pickers';
import { Sheet } from '@/components/things/sheet';
import { useSizeText } from '@/components/things/size';
import { Bidi, Printed, useFieldValue, useMoney } from '@/components/things/values';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { DialogFooter } from '@/components/ui/dialog';
import { TextField } from '@/components/ui/text-field';
import { addressOf } from '@/lib/address';
import { sep, useFormat } from '@/lib/format';
import { useKeyHints } from '@/lib/key-hints';
import { markdownText } from '@/lib/markdown/plain';
import { cn } from '@/lib/utils';
import { undoEventsOf, useInboxRun } from './actions';
import { ClaimItem } from './claim-item';
import { CurrencyItem } from './currency-item';
import { useDraftPhotos } from './draft-photo';
import { DuplicateReview } from './duplicate-review';
import { useFailureText, useFieldLabels } from './labels';
import { OverflowActions } from './overflow-actions';
import { ReadingReview } from './reading-review';
import { ReceiptReview } from './receipt-review';
import { RoomReview } from './room-review';
import { type Blocked, BlockedReason, ItemShell, useItemKeys } from './shell';
import { type Decision, SuggestedField } from './suggested-field';
import { SyncDropItem } from './sync-drop-item';

export type ItemProps = {
  item: InboxItem;
  location: LocationSummary | undefined;
  /** AI's state in the item's location (paused, waiting for the provider). */
  ai: AiStatus | undefined;
  current: boolean;
  /** Why nothing can be changed now ("Needs a connection"). */
  blocked: Blocked;
  /** In the review pane beside the list: a draft's photo is shown large. */
  pane?: boolean;
};

export function ItemCard(props: ItemProps) {
  switch (props.item.kind) {
    case 'draft':
      return props.item.thing ? <DraftCard {...props} thing={props.item.thing} /> : null;
    case 'receipt':
      return <ReceiptReview {...props} />;
    case 'currency':
      return <CurrencyItem {...props} />;
    case 'reading':
      return <ReadingReview {...props} />;
    case 'duplicate':
      return <DuplicateReview {...props} />;
    case 'label_claim':
      return <ClaimItem {...props} />;
    case 'sync_drop':
      return <SyncDropItem {...props} />;
    case 'room':
      return <RoomReview {...props} />;
    default:
      return null;
  }
}

/** "Name, brand and type": the fields AI filled in and that were accepted without asking. */
function useAcceptedText() {
  const { i18n } = useLingui();
  const fieldName = useFieldLabels();
  return (fieldStatus: Record<string, { state: string }>) => {
    const fields = (AUTO_ACCEPT as readonly string[]).filter(
      (f) => fieldStatus[f]?.state === 'extracted',
    );
    if (fields.length === 0) return null;
    const list = new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(
      fields.map(fieldName),
    );
    return list;
  };
}

/** Where naming is, in words (D206: paused is a banner and a line; waiting is only a line). */
export function ExtractionLine({
  item,
  ai,
  onRetry,
  onFillIn,
  blocked,
}: {
  item: InboxItem;
  ai: AiStatus | undefined;
  onRetry: () => void;
  onFillIn: () => void;
  blocked: Blocked;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const provider = useProviderName()(ai?.providerKind ?? null);
  const clock = useClock();
  const pausedUntil = usePausedUntil();
  const reason = usePauseReason();
  const failure = useFailureText();
  const x = item.extraction;
  if (!x) return null;
  const line = (text: string, tone: 'plain' | 'warn' = 'plain') => (
    <p
      className={cn(
        'm-0 text-small [overflow-wrap:anywhere]',
        tone === 'warn' ? 'text-warn' : 'text-ink-2',
      )}
    >
      {text}
    </p>
  );
  switch (x.status) {
    case 'queued':
    case 'running':
      return line(t`Naming…`);
    case 'paused_budget': {
      const until = x.pausedUntil ?? ai?.pausedUntil;
      const text = until ? t`Waiting: ${pausedUntil(until)}` : t`Waiting: AI is paused`;
      return (
        <div className="grid gap-0.5">
          {line(text, 'warn')}
          {ai ? line(reason(ai)) : null}
        </div>
      );
    }
    case 'waiting_provider': {
      const wait = ai?.waitingProvider;
      const why = x.statusReason ?? wait?.reason;
      // Captured while no provider resolved (the server's `no_provider`): it waits in a queue for
      // one, and connecting a key sends it.
      if (why === 'no_provider') return <WaitingForProvider canManage={ai?.canManage ?? false} />;
      if (why === 'auth')
        return ai?.canManage
          ? line(t`${provider} rejected the key. Replace it in AI settings`, 'warn')
          : line(
              ai?.manager
                ? t`AI isn't working here, ask ${ai.manager.displayName}`
                : t`AI isn't working here, ask an admin`,
              'warn',
            );
      if (why === 'provider_down' && wait)
        return line(t`${provider} isn't answering, retrying at ${clock(wait.until)}`);
      const seconds = wait ? Math.round((Date.parse(wait.until) - Date.now()) / 1000) : 0;
      const secs = fmt.num(seconds);
      return line(
        seconds > 0
          ? t`Waiting for ${provider}, about ${secs} s`
          : t`Waiting for ${provider}, next in line`,
      );
    }
    case 'failed':
      return (
        <div className="grid gap-2">
          {line(failure(x.statusReason), 'warn')}
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="secondary" isDisabled={!!blocked} onPress={onRetry}>
              <Trans>Retry</Trans>
            </Button>
            <Button size="small" variant="secondary" isDisabled={!!blocked} onPress={onFillIn}>
              <Trans>Fill in by hand</Trans>
            </Button>
          </div>
        </div>
      );
    // The answer named no thing: the thing page's line, so the draft doesn't look unread.
    case 'succeeded':
      return x.found === 0 ? line(t`AI found nothing in this photo`) : null;
    default:
      return null;
  }
}

function DraftCard({
  item,
  thing,
  location,
  ai,
  current,
  blocked,
  pane = false,
}: ItemProps & { thing: NonNullable<InboxItem['thing']> }) {
  const { t } = useLingui();
  const typeName = useTypeName();
  const accepted = useAcceptedText();
  const confirm = useConfirm();
  const { run, busy } = useInboxRun();
  const suggestions = item.suggestions ?? [];
  // First inbox review with Suggested values: one hint on them, once per person (D138).
  const suggestedRef = useRef<HTMLDivElement>(null);
  useHint('inbox.suggested', suggestedRef, { when: suggestions.length > 0 });
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(thing?.name ?? '');
  const [typeId, setTypeId] = useState<string | null>(thing?.type?.id ?? null);
  const [sheet, setSheet] = useState<'move' | 'type' | null>(null);

  const display = thing.name ?? t`Unnamed thing`;
  const undecided = suggestions.filter((s) => !decisions[s.field]);
  const focusField = undecided[0]?.field;
  const decide = (field: string, d: Decision | undefined) =>
    setDecisions((prev) => ({ ...prev, [field]: d }));
  const decisionBody = () => ({
    accept: suggestions
      .filter((s) => decisions[s.field] === 'confirm' && canAcceptSuggestion(s.field))
      .map((s) => s.field),
    reject: suggestions.filter((s) => decisions[s.field] === 'reject').map((s) => s.field),
  });
  // Keys only where there are keys to press (lib/key-hints.ts); a phone says "tap".
  const keys = useKeyHints();
  const acceptBlocked: Blocked =
    blocked ??
    (!thing.name
      ? keys
        ? t`Needs a name: press E, or Edit, to type one.`
        : t`Needs a name: tap Edit to type one.`
      : undecided.length > 0
        ? keys
          ? t`Confirm or reject each suggested value first (Y or N).`
          : t`Confirm or reject each suggested value first.`
        : undefined);

  const accept = () => {
    if (acceptBlocked) return;
    void run(() => captureApi.inboxAccept(item.id, decisionBody(), item.rowVersion), {
      done: t`Accepted ${display}`,
    });
  };
  const saveEdit = () => {
    const trimmed = name.trim();
    if (!trimmed || blocked) return;
    void run(
      () =>
        captureApi.inboxAccept(
          item.id,
          {
            ...decisionBody(),
            set: {
              name: trimmed,
              ...(typeId !== (thing.type?.id ?? null) ? { typeId } : {}),
            },
          },
          item.rowVersion,
        ),
      { done: t`Saved ${trimmed}` },
    ).then((r) => {
      if (r) setEditing(false);
    });
  };
  const discard = async () => {
    if (blocked) return;
    const ok = await confirm({
      title: t`Discard ${display}?`,
      body: t`It goes to the trash with its photos. You can restore it for 30 days.`,
      confirmLabel: t`Discard`,
      destructive: true,
    });
    if (ok)
      void run(() => captureApi.inboxDiscard(item.id, item.rowVersion), {
        done: t`Discarded ${display}`,
        undo: undoEventsOf,
      });
  };
  const retry = () =>
    void run(() => captureApi.extract(thing.id), { done: t`Reading the photo again` });
  const startEdit = () => {
    if (blocked) return;
    setName(thing.name ?? '');
    setTypeId(thing.type?.id ?? null);
    setEditing(true);
  };

  useItemKeys(item.id, {
    accept,
    edit: startEdit,
    move: () => !blocked && setSheet('move'),
    set_type: () => !blocked && setSheet('type'),
    // `y` on a field accept can't write does nothing: it offers Reject alone.
    confirm_field: () =>
      focusField && !blocked && canAcceptSuggestion(focusField) && decide(focusField, 'confirm'),
    reject_field: () => focusField && !blocked && decide(focusField, 'reject'),
    drop: () => void discard(),
  });

  const draftPhotos = useDraftPhotos(thing.photos, pane);
  const acceptedList = accepted(thing.fieldStatus);
  const typeLabel = typeName(thing.type);
  const facts = [thing.brand?.name, thing.model, typeLabel].filter((x): x is string => !!x);
  return (
    <ItemShell
      item={item}
      label={display}
      current={current}
      photos={draftPhotos}
      title={thing.name ? <bdi>{thing.name}</bdi> : <Trans>Unnamed thing</Trans>}
      titleExtra={<LabelTape code={thing.shortCode} printed={thing.labelPrinted} pending />}
      meta={
        <>
          {facts.length ? (
            <span className="[overflow-wrap:anywhere]">
              {facts.map((f, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed short list
                <span key={i}>
                  {i > 0 ? sep() : null}
                  <bdi>{f}</bdi>
                </span>
              ))}
            </span>
          ) : null}
          {thing.path.length ? <PathText path={thing.path} /> : null}
        </>
      }
      actions={
        editing ? null : (
          <>
            <Button
              size="small"
              isDisabled={!!acceptBlocked}
              isPending={busy}
              aria-keyshortcuts="A"
              onPress={accept}
            >
              <Trans>Accept</Trans>
            </Button>
            <Button
              size="small"
              variant="secondary"
              isDisabled={!!blocked}
              aria-keyshortcuts="E"
              onPress={startEdit}
            >
              <Trans>Edit</Trans>
            </Button>
            <OverflowActions
              title={display}
              isDisabled={!!blocked}
              actions={[
                { id: 'move', label: t`Move`, keys: 'M', onAction: () => setSheet('move') },
                { id: 'type', label: t`Set type`, keys: 'T', onAction: () => setSheet('type') },
                {
                  id: 'discard',
                  label: t`Discard`,
                  keys: 'D',
                  danger: true,
                  onAction: () => void discard(),
                },
              ]}
            />
            <BlockedReason reason={acceptBlocked} />
          </>
        )
      }
    >
      <ExtractionLine item={item} ai={ai} blocked={blocked} onRetry={retry} onFillIn={startEdit} />
      <DraftDetails item={item} thing={thing} />
      {suggestions.length ? (
        <div ref={suggestedRef} className="grid gap-2">
          {suggestions.map((s) => (
            <SuggestedField
              key={s.field}
              suggestion={s}
              decision={decisions[s.field]}
              onDecide={(d) => decide(s.field, d)}
              current={current && s.field === focusField}
              {...(blocked ? { disabledReason: blocked } : {})}
            />
          ))}
        </div>
      ) : null}
      {acceptedList ? (
        <p className="m-0 text-small text-ink-2">
          <Trans>Filled in by AI and accepted: {acceptedList}.</Trans>
        </p>
      ) : null}
      {item.extraction?.call ? <AiLine call={item.extraction.call} /> : null}
      {editing ? (
        <form
          className="grid gap-3 rounded-[10px] border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveEdit();
          }}
        >
          <TextField
            label={t`Name`}
            value={name}
            onChange={setName}
            isRequired
            autoFocus
            {...(name.trim() ? {} : { errorMessage: t`A thing needs a name.` })}
          />
          {location ? (
            <TypePicker
              accountId={location.ownerAccountId}
              value={typeId}
              onChange={(id) => setTypeId(id)}
              label={t`Type`}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="small" isPending={busy} isDisabled={!name.trim()}>
              <Trans>Save</Trans>
            </Button>
            <Button size="small" variant="secondary" onPress={() => setEditing(false)}>
              <Trans>Cancel</Trans>
            </Button>
          </div>
        </form>
      ) : null}
      <MoveSheet
        isOpen={sheet === 'move'}
        onClose={() => setSheet(null)}
        ids={[item.id]}
        locationId={item.locationId}
        names={display}
        exclude={thing.id}
      />
      <TypeSheet
        isOpen={sheet === 'type'}
        onClose={() => setSheet(null)}
        ids={[item.id]}
        accountId={location?.ownerAccountId ?? ''}
        names={display}
        current={thing.type?.id ?? null}
      />
    </ItemShell>
  );
}

/**
 * #501: what a connection's draft came with, for the person checking it: which connection added
 * it, the purchase (shop, date, price of one) and the notes. All of it is people's words or an
 * app's, shown as text in its own direction, never as markup.
 */
function DraftDetails({
  item,
  thing,
}: {
  item: InboxItem;
  thing: NonNullable<InboxItem['thing']>;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const money = useMoney();
  const p = item.purchase;
  const bought: ReactNode[] = p
    ? [
        p.shop ? <Bidi key="shop">{p.shop}</Bidi> : null,
        p.purchasedOn ? <span key="on">{fmt.date(p.purchasedOn)}</span> : null,
        p.price && p.currency ? (
          <span key="price" className="tabular-nums">
            {money(p.price, p.currency)}
          </span>
        ) : null,
      ].filter((x) => x !== null)
    : [];
  const by = item.source?.name ?? null;
  // An element, not a string: Lingui reads tags in a message's string values (`<b>x</b>` would
  // lose its tags), and an element's text is never parsed. The name is shown as it was written.
  const who = by ? <bdi dir="auto">{by}</bdi> : null;
  const fields = useAcceptFields(thing);
  const more = thing.customSet ?? 0;
  const moreCount = fmt.num(more);
  if (!item.source && bought.length === 0 && !thing.notes && fields.length === 0 && more === 0)
    return null;
  return (
    <div className="grid gap-1 text-small text-ink-2 [overflow-wrap:anywhere]">
      {item.source ? (
        <p className="m-0" data-testid="draft-source">
          {who ? (
            <Trans>Added by the connection {who}</Trans>
          ) : (
            <Trans>Added by a connection</Trans>
          )}
        </p>
      ) : null}
      {bought.length ? (
        <p className="m-0">
          <span className="text-ink-3">{t`Bought`}</span>{' '}
          {bought.map((b, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed short list
            <span key={i}>
              {i > 0 ? sep() : null}
              {b}
            </span>
          ))}
        </p>
      ) : null}
      {/* The notes' words, without their Markdown (#613): the thing's page renders them. */}
      {thing.notes?.trim() ? (
        <p className="m-0 whitespace-pre-line [overflow-wrap:anywhere]" dir="auto">
          {markdownText(thing.notes, sep())}
        </p>
      ) : null}
      {fields.length ? (
        <ul aria-label={t`Details`} className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
          {fields.map(([key, label, value]) => (
            <li key={key} className="min-w-0">
              <span className="text-ink-3">{label}</span> {value}
            </li>
          ))}
        </ul>
      ) : null}
      {more > 0 ? (
        <p className="m-0">
          <Link
            to="/t/$id"
            params={{ id: addressOf(thing) }}
            className="text-info underline underline-offset-2"
          >
            <Plural
              value={more}
              one={`${moreCount} more field on its page`}
              other={`${moreCount} more fields on its page`}
            />
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/**
 * #730: the fields Accept takes that the card doesn't show elsewhere, each only when it is set,
 * with the thing page's own labels and formats: quantity (when not 1), condition, barcode, serial
 * number, other names, whose it is, the minimum to keep, where it came from, its size, expiry,
 * manual and tags. People's words are shown as text in their own direction.
 */
function useAcceptFields(thing: NonNullable<InboxItem['thing']>): [string, string, ReactNode][] {
  const { t } = useLingui();
  const fmt = useFormat();
  const conditions = useConditionLabels();
  const sizeText = useSizeText();
  const fieldValue = useFieldValue();
  const out: [string, string, ReactNode][] = [];
  const add = (key: string, label: string, value: ReactNode | null | undefined) => {
    if (value !== null && value !== undefined && value !== '') out.push([key, label, value]);
  };
  const filled = (v: string | null | undefined) => (v?.trim() ? v : null);
  add('quantity', t`Quantity`, thing.quantity !== 1 ? fmt.num(thing.quantity) : null);
  add('condition', t`Condition`, thing.condition ? conditions[thing.condition] : null);
  add('barcode', t`Barcode`, filled(thing.barcode) ? <Printed>{thing.barcode}</Printed> : null);
  add('serial', t`Serial number`, filled(thing.serial) ? <Printed>{thing.serial}</Printed> : null);
  const aliases = Object.values(thing.aliases ?? {})
    .flat()
    .filter((a) => !!a.trim());
  add('aliases', t`Also called`, aliases.length ? <Bidi>{aliases.join(sep())}</Bidi> : null);
  add(
    'belongsTo',
    t`Belongs to`,
    thing.belongsTo ? <bdi>{thing.belongsTo.displayName}</bdi> : null,
  );
  add(
    'keepAtLeast',
    t`Keep at least`,
    typeof thing.keepAtLeast === 'number' ? fmt.num(thing.keepAtLeast) : null,
  );
  add(
    'acquiredFrom',
    t`Came from`,
    filled(thing.acquiredFrom) ? <Bidi>{thing.acquiredFrom}</Bidi> : null,
  );
  const size = thing.size ?? null;
  const insideBox = size?.inside ? sizeText.box(size.inside) : '';
  add(
    'size',
    t`Size`,
    size?.outside || size?.inside ? (
      <span className="tabular-nums">
        {size.outside ? sizeText.box(size.outside) : null}
        {size.outside && size.inside ? sep() : null}
        {size.inside ? t`Inside ${insideBox}` : null}
      </span>
    ) : null,
  );
  add('expires', t`Expires`, thing.expiresOn ? fmt.day(thing.expiresOn) : null);
  add(
    'manual',
    t`Manual`,
    filled(thing.manualUrl)
      ? fieldValue({ kind: 'url', unit: null, key: 'manual' }, thing.manualUrl)
      : null,
  );
  add(
    'tags',
    t`Tags`,
    thing.tags.length ? <Bidi>{thing.tags.map((g) => g.name).join(sep())}</Bidi> : null,
  );
  return out;
}

/** Move drafts (`set_place`, one undoable bulk event, D150). */
export function MoveSheet({
  isOpen,
  onClose,
  ids,
  locationId,
  names,
  exclude,
}: {
  isOpen: boolean;
  onClose: () => void;
  ids: string[];
  locationId: string;
  /** What moves, in words: a name, or "3 drafts". */
  names: string;
  exclude?: string;
}) {
  const { t } = useLingui();
  const { run, busy } = useInboxRun();
  const [where, setWhere] = useState<WhereValue>({ locationId, target: { placeId: '' } });
  const save = () =>
    void run(
      () =>
        captureApi.inboxBulk({
          ids,
          action: 'set_place',
          to: where.target as { placeId: string } | { containerId: string },
        }),
      { done: t`Moved ${names}`, undo: undoEventsOf },
    ).then((r) => {
      if (r) onClose();
    });
  return (
    <Sheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} title={t`Move ${names}`}>
      <div className="grid gap-4">
        <WherePicker
          value={where}
          onChange={setWhere}
          allowOtherLocations={false}
          {...(exclude ? { exclude } : {})}
        />
        <DialogFooter>
          <Button variant="secondary" onPress={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button isDisabled={!isChosen(where.target)} isPending={busy} onPress={save}>
            <Trans>Move</Trans>
          </Button>
        </DialogFooter>
      </div>
    </Sheet>
  );
}

/** Set the type of drafts (`set_type`, one undoable bulk event). */
export function TypeSheet({
  isOpen,
  onClose,
  ids,
  accountId,
  names,
  current = null,
}: {
  isOpen: boolean;
  onClose: () => void;
  ids: string[];
  accountId: string;
  names: string;
  current?: string | null;
}) {
  const { t } = useLingui();
  const { run, busy } = useInboxRun();
  const [typeId, setTypeId] = useState<string | null>(current);
  const save = () => {
    if (!typeId) return;
    void run(() => captureApi.inboxBulk({ ids, action: 'set_type', typeId }), {
      done: t`Set the type of ${names}`,
      undo: undoEventsOf,
    }).then((r) => {
      if (r) onClose();
    });
  };
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
      title={t`Set the type of ${names}`}
    >
      <div className="grid gap-4">
        <TypePicker
          accountId={accountId}
          value={typeId}
          onChange={(id) => setTypeId(id)}
          label={t`Type`}
        />
        <DialogFooter>
          <Button variant="secondary" onPress={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button isDisabled={!typeId} isPending={busy} onPress={save}>
            <Trans>Set type</Trans>
          </Button>
        </DialogFooter>
      </div>
    </Sheet>
  );
}
