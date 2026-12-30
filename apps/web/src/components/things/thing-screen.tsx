/**
 * Thing detail (D76, D156, D195). Phone: one scrolling page with anchored section
 * chips. From `md` up: tabs, with the open tab in the URL (`?tab=`). A container opens on its
 * Contents, with Details as a tab. Sections in order: Contents (containers), Overview,
 * Paperwork and warranties, Value, Meters (when metered), Loans, Claims, Links, Schedules,
 * History; step 4's follow their modules (Money, Lending, Warranties, Schedules).
 *
 * A viewer sees the same layout in the same order with no action menu, no Edit, no Mark seen or
 * Not here: Copy link is the only action (A viewer's thing detail).
 */

import type { ModuleId } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useClaims, useThingLoans } from '@/api/household/queries';
import { inventoryKeys, useThing } from '@/api/inventory/queries';
import { useInvalidateThing } from '@/api/inventory/thing-api';
import type { ThingView } from '@/api/inventory/types';
import { useLocation, useMe } from '@/api/queries';
import { HistoryTimeline } from '@/components/history/timeline';
import { ChevronStartIcon, LinkIcon, PencilIcon } from '@/components/icons';
import { ErrorState, LinkButton, LoadingRows, Page, Pill } from '@/components/page';
import { usePlaceTreeBeside } from '@/components/page-aside';
import { usePlaceTree } from '@/components/places/api';
import { usePlaceName } from '@/components/places/labels';
import { PlacesPanel, PlaceTree } from '@/components/places/tree';
import { ShareLinkSheet } from '@/components/sharelinks/share-sheet';
import { SaveAsTemplateSheet } from '@/components/templates/template-sheet';
import { Button } from '@/components/ui/button';
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/tabs';
import {
  useShowsAsVehicle,
  useVehicleActions,
  useVehicleTitles,
  VehicleNavProvider,
  VehicleReportSheet,
  type VehicleTab,
  vehiclePanel,
  vehicleTabOrder,
} from '@/components/vehicles/vehicle-tabs';
import { addressOf, locationAddress } from '@/lib/address';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import { useAddressSheet } from '@/lib/use-address-sheet';
import { ActionMenu, type SheetName, useCopyLink, useRunAction } from './action-menu';
import { ContentsSection } from './contents';
import { makeCtx, ThingProvider, useThingCtx } from './context';
import { ThingDropZone } from './drop-files';
import { useThingEditor } from './edit-form';
import { ThingHeader } from './header';
import {
  ClaimsSection,
  KitSection,
  LendSheet,
  ReturnSheet,
  ThingLoansSection,
  ThingSchedulesSection,
  ValueSection,
} from './household-lazy';
import { LabelSheet } from './label-sheet';
import { LifecycleSheet } from './lifecycle-sheet';
import { LinksSection } from './links';
import { MetersSection } from './meters-section';
import { MoveSheet } from './move-sheet';
import { Overview } from './overview';
import { PaperworkSection } from './paperwork';
import { RetypeSheet } from './retype-sheet';
import { SectionPills, sectionInAddress } from './section-pills';
import { SplitSheet } from './split-sheet';
import { ThingStepper } from './stepper';
import { useStepKeys, useThingSteps } from './steps';
import { TrashContentsSheet } from './trash';

export type ThingTab =
  | 'contents'
  | 'parts'
  | 'overview'
  | 'paperwork'
  | 'value'
  | 'meters'
  | 'loans'
  | 'claims'
  | 'links'
  | 'schedules'
  | 'history'
  // A vehicle's own tabs (components/vehicles/vehicle-tabs.tsx).
  | VehicleTab;
/** The tab order: Overview, Paperwork and warranties, Value, Meters, Loans, Claims, Links, Schedules, History. */
export const THING_TABS: readonly ThingTab[] = [
  'contents',
  // 1.14 (#170): a container's kit.
  'parts',
  'overview',
  'paperwork',
  'value',
  'meters',
  'loans',
  'claims',
  'links',
  'schedules',
  'history',
];
export const SHEETS: readonly SheetName[] = [
  'move',
  'split',
  'lifecycle',
  'retype',
  'label',
  'trash',
  'template',
  'lend',
  'return',
  'share',
];

/** `(min-width: 768px)`, the app's phone/desktop line (the sidebar appears at `md`). */
export function useWide(): boolean {
  const query = '(min-width: 768px)';
  const get = () => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  const [wide, setWide] = useState(get);
  useEffect(() => {
    let mql: MediaQueryList;
    try {
      mql = window.matchMedia(query);
    } catch {
      return;
    }
    const on = () => setWide(mql.matches);
    mql.addEventListener('change', on);
    return () => mql.removeEventListener('change', on);
  }, []);
  return wide;
}

export function ThingScreen({
  id,
  tab,
  sheet,
  edit = false,
}: {
  id: string;
  tab: ThingTab | undefined;
  sheet: SheetName | undefined;
  /** Open with the edit form (`?edit=true`: the last thing's "Save and next", #550). */
  edit?: boolean;
}) {
  const { t } = useLingui();
  const thing = useThing(id);
  const location = useLocation(thing.data?.locationId ?? '');
  const me = useMe();
  const qc = useQueryClient();
  const invalidate = useInvalidateThing();
  const refresh = useCallback(async () => {
    await invalidate(id);
    await qc.refetchQueries({ queryKey: inventoryKeys.things.detail(id) });
  }, [invalidate, qc, id]);

  if (thing.isError)
    return (
      <Page title={t`Thing`} back="/">
        <ErrorState error={thing.error} onRetry={() => void thing.refetch()} />
      </Page>
    );
  if (!thing.data || !location.data)
    return (
      <Page title={t`Thing`} back="/">
        <LoadingRows rows={4} label={t`Loading the thing`} />
      </Page>
    );
  const ctx = makeCtx(thing.data, location.data, me.data?.user.displayName ?? '', refresh);
  return (
    <ThingProvider value={ctx}>
      <Loaded tab={tab} sheet={sheet} edit={edit} />
    </ThingProvider>
  );
}

/** Step 4's sections follow their modules: off here, the tab isn't there. */
const TAB_MODULE: Partial<Record<ThingTab, ModuleId>> = {
  value: 'money',
  loans: 'lending',
  claims: 'warranties',
  schedules: 'schedules',
};

function tabsFor(thing: ThingView, moduleOn: (m: ModuleId) => boolean): ThingTab[] {
  return THING_TABS.filter((x) => {
    const m = TAB_MODULE[x];
    return (
      (x !== 'contents' || thing.isContainer) &&
      (x !== 'parts' || thing.isContainer) &&
      (x !== 'meters' || thing.meters.length > 0) &&
      (!m || moduleOn(m))
    );
  });
}

function Loaded({
  tab,
  sheet: asked,
  edit,
}: {
  tab: ThingTab | undefined;
  sheet: SheetName | undefined;
  edit: boolean;
}) {
  const { thing, location, can, moduleOn } = useThingCtx();
  const { t } = useLingui();
  const fmt = useFormat();
  const navigate = useNavigate();
  const wide = useWide();
  const session = useThingEditor();
  // #550: the things of the same place or container, for Previous and Next.
  const steps = useThingSteps(thing);
  const stepTo = (to: 'previous' | 'next', opts: { edit?: boolean } = {}) => {
    const target = to === 'previous' ? steps?.previous : steps?.next;
    if (!target) return;
    void navigate({
      to: '/t/$id',
      params: { id: target.address },
      // The open tab stays open; the list keys of a box's contents don't carry over.
      search: { ...(tab ? { tab } : {}), ...(opts.edit ? { edit: true } : {}) } as never,
    });
  };
  const editor = {
    ...session,
    saveAndNext:
      steps?.next && can('things.edit')
        ? () => void session.save(() => stepTo('next', { edit: true }))
        : null,
  };
  useStepKeys(stepTo, !!steps && session.session === null);
  const copyLink = useCopyLink();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const vehicleActions = useVehicleActions();
  // A vehicle: Overview, Readings, Services, Fuel, Schedules, Documents, Costs,
  // then its Details and the rest (components/vehicles/vehicle-tabs.tsx).
  const asVehicle = useShowsAsVehicle(thing, location, moduleOn);
  const vehicleTitles = useVehicleTitles();
  const tabs: ThingTab[] = asVehicle
    ? vehicleTabOrder(tabsFor(thing, moduleOn))
    : tabsFor(thing, moduleOn);
  const claims = useClaims(moduleOn('warranties') ? thing.id : '');
  // With Lending off, the open loan is still read, for Mark returned (UI step-4 review L3).
  const onLoan = thing.derivedState.includes('lent') || thing.derivedState.includes('borrowed');
  const loans = useThingLoans(moduleOn('lending') || onLoan ? thing.id : '');
  const openLoan = loans.data?.items.find((l) => !l.returnedAt) ?? null;
  const openClaims = (claims.data?.items ?? []).filter(
    (c) => c.status === 'open' || c.status === 'in_repair',
  ).length;
  // A link to a section, copied on a phone, opens its tab on a wide screen (#864).
  const linked = tab && tabs.includes(tab) ? undefined : sectionInAddress(tabs);
  const current: ThingTab = tab && tabs.includes(tab) ? tab : (linked ?? tabs[0] ?? 'overview');
  const viewer = !can('things.edit') && !can('things.mark-seen');

  const setSearch = (
    patch: { tab?: ThingTab | undefined; sheet?: SheetName | undefined; edit?: undefined },
    replace = false,
  ) =>
    void navigate({
      to: '.',
      search: ((prev: Record<string, unknown>) => {
        const next: Record<string, unknown> = { ...prev, ...patch };
        for (const [k, v] of Object.entries(next)) if (v === undefined) delete next[k];
        return next;
      }) as never,
      replace,
    });
  // A phone turned to its side and back draws the pills anew, long after the page opened.
  const opening = useRef(true);
  const openedWide = useRef(wide);
  useLayoutEffect(() => {
    if (wide !== openedWide.current) opening.current = false;
  }, [wide]);
  // Opened wide, the address then says the tab itself: a filter in it, or Next, would drop the
  // section. Not after a turn: writing the address goes to the top of the page.
  const said = useRef<ThingTab | undefined>(undefined);
  useEffect(() => {
    if (!wide || !opening.current || said.current === linked) return;
    said.current = linked;
    if (linked) setSearch({ tab: linked }, true);
  });
  // A link's `?sheet=move` opens it; from the page it opens without touching the address.
  const [sheet, setSheet] = useAddressSheet(
    asked,
    () => setSearch({ sheet: undefined }, true),
    thing.id,
  );
  const openSheet = (s: SheetName) => setSheet(s);
  const closeSheet = () => setSheet(null);
  const runAction = useRunAction(openSheet);
  const editTab: ThingTab = asVehicle ? 'details' : 'overview';
  const startEdit = () => {
    if (wide && current !== editTab) setSearch({ tab: editTab });
    editor.start();
  };
  // Arrived from the last thing's "Save and next": open the form here, once.
  const opened = useRef(false);
  useEffect(() => {
    if (!edit || opened.current) return;
    opened.current = true;
    if (can('things.edit')) editor.start();
    setSearch({ edit: undefined, ...(wide && current !== editTab ? { tab: editTab } : {}) }, true);
  });
  const goVehicleTab = (x: ThingTab) => {
    if (wide) setSearch({ tab: x });
    else document.getElementById(`thing-${x}`)?.scrollIntoView({ block: 'start' });
  };

  const titles: Record<ThingTab, string> = {
    ...vehicleTitles,
    contents: t`Contents`,
    parts: t`Parts`,
    overview: asVehicle ? vehicleTitles.overview : t`Details`,
    paperwork: moduleOn('warranties') ? t`Paperwork and warranties` : t`Paperwork`,
    value: t`Value`,
    meters: t`Meters`,
    loans: thing.loanLine ? t`Loans, ${fmt.num(1)} open` : t`Loans`,
    claims: openClaims ? t`Claims, ${fmt.num(openClaims)}` : t`Claims`,
    links: t`Links`,
    schedules: t`Schedules`,
    history: t`History`,
  };
  const panel = (x: ThingTab): ReactNode => {
    switch (x) {
      case 'contents':
        return <ContentsSection />;
      case 'parts':
        return <KitSection />;
      case 'overview':
        return asVehicle ? (
          vehiclePanel('overview')
        ) : (
          <Overview
            editor={editor}
            onSplit={() => openSheet('split')}
            onLabel={() => openSheet('label')}
            wide={wide}
          />
        );
      case 'details':
        return (
          <Overview
            editor={editor}
            onSplit={() => openSheet('split')}
            onLabel={() => openSheet('label')}
            wide={wide}
          />
        );
      case 'paperwork':
        return <PaperworkSection />;
      case 'value':
        return <ValueSection />;
      case 'loans':
        return (
          <ThingLoansSection
            onLend={() => openSheet('lend')}
            onReturn={() => openSheet('return')}
          />
        );
      case 'claims':
        return <ClaimsSection />;
      case 'schedules':
        return asVehicle ? vehiclePanel('schedules') : <ThingSchedulesSection />;
      case 'meters':
        return <MetersSection />;
      case 'links':
        return <LinksSection />;
      case 'history':
        return (
          <HistoryTimeline
            subject={{ kind: 'thing', id: thing.id }}
            heading={<Trans>History</Trans>}
          />
        );
      default:
        return vehiclePanel(x);
    }
  };

  const parent = thing.path.at(-1);
  const back = parent
    ? {
        to: parent.kind === 'container' ? ('/t/$id' as const) : ('/p/$id' as const),
        params: {
          id: parent.kind === 'container' ? parent.id : addressOf(parent),
        },
      }
    : { to: '/loc/$id' as const, params: { id: locationAddress(location) } };
  const locationName = useLocationName();
  const placeName = usePlaceName();
  const backName = parent ? placeName(parent) : locationName(location);
  const tree = usePlaceTree(location.id);
  // 1.1: from 1280 px the location's places stay open beside the page, the nearest place marked;
  // narrower too, when the person chose Always beside (#505, usePlaceTreeBeside).
  const placesPanel = usePlaceTreeBeside();
  const placeAt = [...thing.path].reverse().find((p) => p.kind === 'place');
  // A box's own page marks the box in the tree; any other thing marks its nearest place.
  const boxes = tree.data?.boxes ?? [];
  const markedId = boxes.some((b) => b.id === thing.id) ? thing.id : placeAt?.id;

  return (
    <VehicleNavProvider value={{ go: goVehicleTab }}>
      <Page
        title={<bdi dir="auto">{thing.name ?? t`Untitled`}</bdi>}
        back={back}
        wide
        // #670: from md the name sits beside the photo (ThingHeader), not at the top bar's edge.
        titleInBody
        {...(placesPanel && tree.data?.places
          ? {
              aside: (
                <PlacesPanel
                  places={tree.data.places}
                  boxes={boxes}
                  {...(markedId ? { currentId: markedId } : {})}
                  location={{
                    id: location.id,
                    name: locationName(location),
                    address: locationAddress(location),
                  }}
                />
              ),
            }
          : {})}
        actions={
          viewer ? null : (
            <>
              {wide && can('things.edit') ? (
                <>
                  <Button
                    variant="secondary"
                    onPress={startEdit}
                    isDisabled={editor.session !== null}
                  >
                    <PencilIcon className="size-4" />
                    <Trans>Edit</Trans>
                  </Button>
                  <Button variant="secondary" onPress={() => openSheet('move')}>
                    <Trans>Move</Trans>
                  </Button>
                </>
              ) : null}
              <ActionMenu
                wide={wide}
                isOpen={menuOpen}
                onOpenChange={setMenuOpen}
                onAction={(a) => (a === 'history-report' ? setReportOpen(true) : void runAction(a))}
                {...(asVehicle ? { extra: vehicleActions } : {})}
              />
            </>
          )
        }
      >
        {/* #366: the type chip opens the type picker, for whoever edits things. */}
        <ThingHeader onType={can('things.edit') ? () => openSheet('retype') : undefined} />
        {/* At every width: on a phone the header's back arrow is icon-only, and this says where
            it goes (the maintainer couldn't tell how to get back to a thing's place). */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LinkButton size="small" variant="ghost" data-tour="thing-where" {...back}>
            <ChevronStartIcon className="size-4" />
            <Trans>Back to {isolate(backName)}</Trans>
          </LinkButton>
          {steps ? (
            <ThingStepper
              steps={steps}
              onStep={(to) => stepTo(to)}
              isDisabled={editor.session !== null}
            />
          ) : null}
        </div>
        {tree.data?.places ? (
          !placesPanel ? (
            <PlaceTree
              places={tree.data.places}
              boxes={boxes}
              locationId={location.id}
              currentId={
                markedId === thing.id ? thing.id : parent?.kind === 'place' ? parent.id : undefined
              }
            />
          ) : null
        ) : null}
        {viewer ? (
          <div className="grid gap-2">
            <Pill className="justify-self-start">
              <Trans>You're a viewer here</Trans>
            </Pill>
            <Button onPress={() => void copyLink()} className="md:justify-self-start">
              <LinkIcon className="size-4" />
              <Trans>Copy link</Trans>
            </Button>
          </div>
        ) : null}

        {wide ? (
          <Tabs
            selectedKey={current}
            onSelectionChange={(k) => setSearch({ tab: String(k) as ThingTab })}
          >
            <TabList aria-label={t`Sections`} data-tour="thing-tabs">
              {tabs.map((x) => (
                <Tab key={x} id={x}>
                  {titles[x]}
                </Tab>
              ))}
            </TabList>
            {tabs.map((x) => (
              <TabPanel key={x} id={x}>
                {/* The panel's own heading, so its cards' h3s follow an h2 (UI step-5 review M6).
                    The details have their own h2s (Notes, Details), so not a second Details. */}
                {(x === 'overview' && !asVehicle) || x === 'details' ? null : (
                  <h2 className="sr-only">{titles[x]}</h2>
                )}
                {panel(x)}
              </TabPanel>
            ))}
          </Tabs>
        ) : (
          // `contents`: the pills and the sections stay the page's own rows.
          <div className="contents">
            <SectionPills
              label={t`Sections`}
              sections={tabs.map((x) => ({ id: x, title: titles[x] }))}
              first={current}
              opening={opening}
            />
            {tabs.map((x) => (
              <div
                key={x}
                id={`thing-${x}`}
                className="scroll-mt-[calc(var(--page-bar,3.5rem)+3.5rem)]"
              >
                {/* A vehicle's Overview is cards (h3) with no section heading of its own. */}
                {asVehicle && x === 'overview' ? <h2 className="sr-only">{titles[x]}</h2> : null}
                {panel(x)}
              </div>
            ))}
          </div>
        )}

        {can('things.edit') ? (
          <>
            <MoveSheet isOpen={sheet === 'move'} onClose={closeSheet} />
            {thing.quantity > 1 ? (
              <SplitSheet isOpen={sheet === 'split'} onClose={closeSheet} />
            ) : null}
            <LifecycleSheet isOpen={sheet === 'lifecycle'} onClose={closeSheet} />
            <RetypeSheet isOpen={sheet === 'retype'} onClose={closeSheet} />
            <TrashContentsSheet isOpen={sheet === 'trash'} onClose={closeSheet} />
            <LendSheet isOpen={sheet === 'lend'} onClose={closeSheet} />
            <ReturnSheet loan={openLoan} isOpen={sheet === 'return'} onClose={closeSheet} />
          </>
        ) : null}
        {/* #504: photos and files dropped anywhere on the page, for whoever can add them. */}
        {can('attachments.add') ? <ThingDropZone /> : null}
        {can('labels.use') ? <LabelSheet isOpen={sheet === 'label'} onClose={closeSheet} /> : null}
        {can('registries-types.manage') ? (
          <SaveAsTemplateSheet
            isOpen={sheet === 'template'}
            onClose={closeSheet}
            thingId={thing.id}
            thingName={thing.name ?? ''}
            accountId={location.ownerAccountId}
            locationId={thing.locationId}
          />
        ) : null}
        {asVehicle ? (
          <VehicleReportSheet open={reportOpen} onClose={() => setReportOpen(false)} />
        ) : null}
        {can('share-links.create') && location.kind !== 'personal' && thing.isContainer ? (
          <ShareLinkSheet
            isOpen={sheet === 'share'}
            onClose={closeSheet}
            locationId={thing.locationId}
            target={{ kind: 'thing', id: thing.id, name: thing.name ?? '' }}
          />
        ) : null}
      </Page>
    </VehicleNavProvider>
  );
}
