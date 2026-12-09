/**
 * The thing's header: its name beside the photos (#670), its code (the tape of a printed label,
 * else quietly), the full path, the derived-state pills and the lifecycle when it has ended. The
 * name is the page's heading in the top bar; from md that heading is for screen readers and the
 * name shows here, where the eye is, until it scrolls away (Page `titleInBody`). User text is
 * isolated (`<bdi>`, `dir="auto"`), so an Arabic box name inside an English path keeps its shape;
 * the code is always left to right. For someone who edits things, the type ("No type" until it
 * has one) is a button that opens the type picker (#366).
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Fragment, type ReactNode } from 'react';
import type { PathStep } from '@/api/inventory/types';
import { ExtractionStatus } from '@/components/ai/extraction-status';
import { ChevronDownIcon, ChevronEndIcon, ClockIcon } from '@/components/icons';
import { IdChip } from '@/components/id-chip';
import { useLoanText } from '@/components/lending/loan-text';
import { Pill, useBodyTitle } from '@/components/page';
import { usePlaceName } from '@/components/places/labels';
import { StatusPill } from '@/components/status-pill';
import { TypeIcon } from '@/components/type-icon';
import { Button } from '@/components/ui/button';
import { addressOf, locationAddress } from '@/lib/address';
import { sep, useFormat } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { useSetArchived } from './archive';
import { useThingCtx } from './context';
import { useLifecycleLabels } from './labels';
import { useTypeName } from './names';
import { PhotoCarousel } from './photos';

export function ThingPath({ path, usually = false }: { path: PathStep[]; usually?: boolean }) {
  const { location } = useThingCtx();
  const { t } = useLingui();
  const locationName = useLocationName();
  const placeName = usePlaceName();
  return (
    <nav
      aria-label={usually ? t`Where it usually is` : t`Where it is`}
      className="text-small text-ink-2"
    >
      <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0">
        {/* Lent or in repair, the place is where it lives, not where it is. */}
        {usually ? (
          <li className="text-ink-3">
            <Trans>Usually in</Trans>
          </li>
        ) : null}
        <li>
          <Link
            to="/loc/$id"
            params={{ id: locationAddress(location) }}
            className="underline-offset-2 hover:underline"
          >
            <bdi>{locationName(location)}</bdi>
          </Link>
        </li>
        {path.map((step) => (
          <Fragment key={step.id}>
            <li aria-hidden="true" className="text-ink-3">
              <ChevronEndIcon className="size-3.5" />
            </li>
            <li>
              <Link
                to={step.kind === 'container' ? '/t/$id' : '/p/$id'}
                params={{
                  id:
                    step.kind === 'container'
                      ? step.id
                      : addressOf({ id: step.id, shortCode: step.shortCode }),
                }}
                className="underline-offset-2 hover:underline"
              >
                <bdi>{placeName(step)}</bdi>
              </Link>
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function ThingHeader({ onType }: { onType?: (() => void) | undefined }) {
  const { thing, location, can, moduleOn } = useThingCtx();
  const { t } = useLingui();
  const fmt = useFormat();
  const lifecycle = useLifecycleLabels();
  const typeName = useTypeName();
  const loanText = useLoanText();
  const setArchived = useSetArchived();
  const bodyTitle = useBodyTitle();
  const pills = thing.derivedState.length > 0 || thing.quantity !== 1 || !!thing.lastSeenAt;
  // "With Murdock since 3 Oct, due 17 Oct, overdue": the language's own separator (#459), named
  // in the message, so no catalogue writes a middle dot.
  const overdueLine = (line: ReactNode) => {
    const separator = fmt.sep;
    return (
      <Trans>
        {line}
        {separator}overdue
      </Trans>
    );
  };
  return (
    // Two columns once the page's column has room, not by the window alone: with the place tree
    // beside the page on a tablet (#505) the column is a phone's width, and stacks as a phone's.
    // The name, its code, its type and its path come first (#670): on a phone they stack above
    // the photo, under the app bar's name, and its state follows the photo. From md the photo
    // takes the start column and both sit beside it, the state under the path.
    <div className="@container" data-slot="thing-header">
      <div className="grid gap-4 md:@lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:@lg:grid-rows-[auto_1fr] md:@lg:items-start md:@lg:gap-y-2.5">
        <div className="grid content-start gap-2.5 md:@lg:col-start-2 md:@lg:row-start-1">
          {/* From md the top bar's heading is for screen readers only (Page `titleInBody`): this
              is the name a reader sees, next to the photo, and it isn't read out twice. When it
              scrolls out of view the top bar shows the name again. */}
          <p
            ref={bodyTitle}
            aria-hidden="true"
            className="m-0 hidden font-semibold text-title text-ink [overflow-wrap:anywhere] md:block"
          >
            <bdi dir="auto">{thing.name ?? t`Untitled`}</bdi>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {/* Its printed label leads, as the tape; a code with no label waits quietly last. */}
            {thing.labelPrinted ? <IdChip code={thing.shortCode} size="large" /> : null}
            {onType ? (
              <Button
                size="small"
                variant="secondary"
                onPress={onType}
                aria-label={t`${typeName(thing.type)}, change the type`}
                className="rounded-full text-ink-2 [&_svg]:size-4"
              >
                <TypeIcon icon={thing.type?.icon} />
                {typeName(thing.type)}
                <ChevronDownIcon aria-hidden="true" />
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-small text-ink-2">
                <TypeIcon icon={thing.type?.icon} className="size-4" />
                {typeName(thing.type)}
              </span>
            )}
            {thing.labelPrinted ? null : <IdChip code={thing.shortCode} variant="quiet" />}
          </div>
          <ThingPath
            path={thing.path}
            usually={
              thing.derivedState.includes('lent') || thing.derivedState.includes('in_repair')
            }
          />
        </div>
        <PhotoCarousel className="md:@lg:col-start-1 md:@lg:row-span-2 md:@lg:row-start-1" />
        {/* Nothing to say, no row: an empty block would leave a gap under the photo. */}
        <div className="grid content-start gap-2.5 empty:hidden md:@lg:col-start-2 md:@lg:row-start-2">
          {pills ? (
            <div className="flex flex-wrap gap-1.5">
              {thing.derivedState.map((s) =>
                s === 'ended' && thing.lifecycle === 'archived' && can('things.edit') ? (
                  // Put away: the badge, and the one tap that brings it back into use.
                  <span key={s} className="inline-flex items-center gap-1.5">
                    <StatusPill state="ended" label={lifecycle.archived} />
                    <Button
                      size="small"
                      variant="secondary"
                      onPress={() => void setArchived(false)}
                    >
                      <Trans>Unarchive</Trans>
                    </Button>
                  </span>
                ) : s === 'ended' ? (
                  <StatusPill key={s} state="ended" label={lifecycle[thing.lifecycle]} />
                ) : (s === 'lent' || s === 'borrowed') && thing.loanLine ? (
                  // "With Murdock since 3 Oct · due 17 Oct" (D57): the loan in the path, everywhere.
                  <StatusPill
                    key={s}
                    state={s}
                    className={cn(
                      'max-w-full',
                      thing.loanLine.overdue && 'border-danger text-danger',
                    )}
                    label={
                      thing.loanLine.overdue
                        ? overdueLine(loanText.line(thing.loanLine))
                        : loanText.line(thing.loanLine)
                    }
                  />
                ) : s === 'in_repair' ? (
                  // "At Samsung Service Centre" (D54).
                  <StatusPill
                    key={s}
                    state={s}
                    className="max-w-full"
                    {...(thing.repairAt?.vendorName
                      ? {
                          label: (
                            <Trans>
                              At <bdi>{thing.repairAt.vendorName}</bdi>
                            </Trans>
                          ),
                        }
                      : {})}
                  />
                ) : (
                  <StatusPill key={s} state={s} />
                ),
              )}
              {thing.quantity !== 1 ? (
                <Pill>
                  <Trans>× {fmt.num(thing.quantity)}</Trans>
                </Pill>
              ) : null}
              {thing.lastSeenAt ? (
                <Pill icon={<ClockIcon />}>
                  <Trans>Seen {fmt.relative(thing.lastSeenAt)}</Trans>
                </Pill>
              ) : null}
            </div>
          ) : null}
          {thing.ended ? <EndedLine /> : null}
          <ExtractionStatus
            thingId={thing.id}
            locationId={location.id}
            canRerun={can('ai.capture') && moduleOn('ai_capture')}
          />
        </div>
      </div>
    </div>
  );
}

function EndedLine() {
  const { thing } = useThingCtx();
  const fmt = useFormat();
  const lifecycle = useLifecycleLabels();
  const e = thing.ended;
  if (!e) return null;
  return (
    <p className="m-0 text-small text-ink-2">
      <span className="font-semibold text-ink">{lifecycle[thing.lifecycle]}</span>
      {e.on ? (
        <>
          {sep()}
          {fmt.day(e.on)}
        </>
      ) : null}
      {e.to ? (
        <>
          {sep()}
          <Trans>to</Trans> <bdi>{e.to}</bdi>
        </>
      ) : null}
      {e.notes ? (
        <>
          {sep()}
          <bdi>{e.notes}</bdi>
        </>
      ) : null}
    </p>
  );
}
