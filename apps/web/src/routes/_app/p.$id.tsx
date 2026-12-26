/**
 * A place's page (D160): the breadcrumb, its label ID, "Add here", its fields,
 * then what's in it (places first, then things) under the list standard, its attachments, and
 * every place operation: rename, move (re-parent within the location), merge, turn into a box,
 * label, share as a read-only link (owners and admins, never in Personal; 1.5, D233), and trash
 * with a choice for what's inside (D45).
 *
 * Controls follow the role rules: hidden for a role that can't use them; the label action shows
 * "Off in this location" when the Labels module is off. The Unplaced area (D118) is a place too,
 * but a fixed one: it can't be renamed, moved, merged, converted or trashed.
 *
 * List, Grid, Map as on its location's page (#190), remembered for this place: Map is the
 * location's map opened on this place, in place of the list. Not on the Unplaced area, which the
 * map doesn't draw.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useCallback, useState } from 'react';
import { inventoryApi, usePlace } from '@/api/inventory/queries';
import type { BuiltinPlaceKind, PlaceView } from '@/api/inventory/types';
import { useLocation } from '@/api/queries';
import type { LocationDetail } from '@/api/types';
import { captureRoomSearch } from '@/components/capture/links';
import { OwnCodesSection } from '@/components/codes/own-codes';
import { CountRegularlyRow } from '@/components/counts/count-regularly';
import { SubjectPaperwork } from '@/components/documents/subject-paperwork';
import { useOfferUndo } from '@/components/history/undo';
import {
  ActivityIcon,
  ArrowUpDownIcon,
  BoxIcon,
  CameraIcon,
  ChevronEndIcon,
  ChevronStartIcon,
  DocumentIcon,
  GridIcon,
  LinkIcon,
  PencilIcon,
  PrinterIcon,
  QrIcon,
  ShareIcon,
  TrashIcon,
} from '@/components/icons';
import { IdChip } from '@/components/id-chip';
import { PrintToWebhookDialog } from '@/components/label-webhook/print-dialog';
import { useWebhookRoute } from '@/components/label-webhook/use-webhook-route';
import { WriteNfcTag } from '@/components/labels/write-nfc-tag';
import {
  EmptyState,
  ErrorState,
  LinkButton,
  List,
  LoadingRows,
  Notice,
  Page,
  Section,
  useErrorText,
} from '@/components/page';
import { usePlaceTreeBeside } from '@/components/page-aside';
import { ActionRow } from '@/components/places/action-row';
import { AddHere } from '@/components/places/add-here-sheet';
import { placeApi, subtreeOf, useInvalidateBrowse, usePlaceTree } from '@/components/places/api';
import { Breadcrumb } from '@/components/places/breadcrumb';
import { CompartmentsSection } from '@/components/places/compartments-lazy';
import { ContentsList } from '@/components/places/contents-list';
import { placeSearch } from '@/components/places/contents-search';
import { ConvertToContainerDialog } from '@/components/places/convert-dialog';
import { PlaceCover } from '@/components/places/cover';
import { FurnitureForm } from '@/components/places/furniture-lazy';
import {
  PLACE_KIND_ICONS,
  PLACE_KINDS,
  usePlaceKindLabels,
  usePlaceKindName,
  usePlaceName,
} from '@/components/places/labels';
import { MergePlaceDialog } from '@/components/places/merge-dialog';
import { type PickedPlace, PlacePicker } from '@/components/places/move-picker';
import { OfflinePlacePage, useOfflinePage } from '@/components/places/offline-pages';
import { PlaceFields } from '@/components/places/place-fields';
import { PLACE_ICONS, PlaceIcon } from '@/components/places/place-icon';
import { PlaceSize } from '@/components/places/place-size';
import { RackSection, RackSetup } from '@/components/places/rack-lazy';
import { PlaceCounts } from '@/components/places/rows';
import { Sheet } from '@/components/places/sheet';
import { BoxesSheet, OrderSheet } from '@/components/places/sub-places-lazy';
import { TrashPlaceDialog } from '@/components/places/trash-contents-dialog';
import { PlacesPanel, PlaceTree } from '@/components/places/tree';
import { SortUnplaced } from '@/components/places/unplaced-sort';
import { IconChoice } from '@/components/registries/icon-choice';
import { accessOf } from '@/components/schedules/access';
import { ShareLinkSheet } from '@/components/sharelinks/share-sheet';
import { useOriginalFile } from '@/components/things/original-file';
import { TypeIcon } from '@/components/type-icon';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { LocationGraphLazy } from '@/graph/lazy';
import { addressOf, locationAddress, useAddress, useCanonicalAddress } from '@/lib/address';
import { isolate } from '@/lib/bidi';
import { sep } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import { LocationMapLazy } from '@/map/lazy';
import { LayoutSwitch, useRememberedLayout } from '@/map/remembered';

export const Route = createFileRoute('/_app/p/$id')({
  validateSearch: placeSearch,
  component: PlacePage,
});

/** `$id` is the short ID or the UUID (D208; lib/address.ts): a UUID address, or a code
 * typed another way, is replaced in place by the short ID once the place has one. */
function PlacePage() {
  const { id: param } = Route.useParams();
  const { t } = useLingui();
  const address = useAddress('place', param);
  if (address.status === 'error')
    return (
      <Page title={t`Place`} back="/">
        <ErrorState error={address.error} onRetry={address.retry} />
      </Page>
    );
  if (address.status === 'pending')
    return (
      <Page title={t`Place`} back="/">
        <LoadingRows />
      </Page>
    );
  return <PlaceScreen key={address.id} id={address.id} param={param} />;
}

function PlaceScreen({ id, param }: { id: string; param: string }) {
  const { t } = useLingui();
  const place = usePlace(id);
  useCanonicalAddress('place', param, place.data);
  const location = useLocation(place.data?.locationId ?? '');
  // Offline, or the server out of reach: the phone's copy, "as of last sync".
  const offline = useOfflinePage(place);
  if (offline) return <OfflinePlacePage id={id} />;
  if (place.error)
    return (
      <Page title={t`Place`} back="/">
        <ErrorState error={place.error} onRetry={() => void place.refetch()} />
      </Page>
    );
  if (place.isPending || location.isPending)
    return (
      <Page title={t`Place`} back="/">
        <LoadingRows />
      </Page>
    );
  if (location.error)
    return (
      <Page title={t`Place`} back="/">
        <ErrorState error={location.error} onRetry={() => void location.refetch()} />
      </Page>
    );
  return <PlaceBody key={place.data.id} place={place.data} location={location.data} />;
}

type Open =
  | 'rename'
  | 'move'
  | 'compartments'
  | 'merge'
  | 'convert'
  | 'boxes'
  | 'order'
  | 'trash'
  | 'sort'
  | 'share'
  | null;

function PlaceBody({ place, location }: { place: PlaceView; location: LocationDetail }) {
  const navigate = useNavigate();
  const nameOf = usePlaceName();
  const kindName = usePlaceKindName();
  const locationName = useLocationName()(location);
  const [open, setOpen] = useState<Open>(null);
  const role = location.role;
  const canEdit = role !== 'viewer';
  const admin = role === 'owner' || role === 'admin';
  const name = nameOf(place);
  // 1.1: from 1280 px the location's places stay open beside the page; narrower too, when the
  // person chose Always beside (#505, usePlaceTreeBeside).
  const panel = usePlaceTreeBeside();
  const parentStep = place.path.at(-2);
  const back = parentStep
    ? { to: '/p/$id' as const, params: { id: addressOf(parentStep) } }
    : { to: '/loc/$id' as const, params: { id: locationAddress(location) } };
  const backName = parentStep ? nameOf(parentStep) : locationName;
  const tree = usePlaceTree(location.id);
  const close = () => setOpen(null);
  const toParent = () => void navigate(back);
  const invalidateBrowse = useInvalidateBrowse();
  // D155: a room's documents, while Paperwork is on (never on the Unplaced area).
  const paperwork =
    !place.isUnplaced && (location.effectiveModules ?? location.modules).includes('paperwork');
  const remembered = useRememberedLayout(location.id, place.id);
  const map = !place.isUnplaced && remembered === 'map';
  // #207: the graph, focused on this place.
  const graph = !place.isUnplaced && remembered === 'graph';
  // #484: a rack opened at a unit by its address (`RACK1-U12`).
  const unit = Route.useSearch({
    select: (s) => (typeof s.u === 'number' ? Math.floor(s.u) : undefined),
  });
  // #435: `?cover=add` opens the cover photo's sheet once, then leaves the address.
  const coverAsked = Route.useSearch().cover === 'add';
  const coverStarted = useCallback(
    () =>
      void navigate({
        to: '.',
        search: (prev: Record<string, unknown>) => ({ ...prev, cover: undefined }),
        replace: true,
      }),
    [navigate],
  );

  return (
    <Page
      title={name}
      back={back}
      eyebrow={<bdi>{locationName}</bdi>}
      wide
      {...(panel && tree.data?.places
        ? {
            aside: (
              <PlacesPanel
                places={tree.data.places}
                boxes={tree.data.boxes ?? []}
                currentId={place.id}
                location={{
                  id: location.id,
                  name: locationName,
                  address: locationAddress(location),
                }}
              />
            ),
          }
        : {})}
    >
      <div className="grid gap-2">
        {/* At every width: on a phone the header's back arrow is icon-only, and this says where
            it goes (the maintainer couldn't tell how to get back to a thing's place). */}
        <div>
          <LinkButton size="small" variant="ghost" {...back}>
            <ChevronStartIcon className="size-4" />
            <Trans>Back to {isolate(backName)}</Trans>
          </LinkButton>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {/* Its printed label leads, as the tape; a code with no label waits quietly below. */}
          {place.labelPrinted ? <IdChip code={place.shortCode} size="large" /> : null}
          <Breadcrumb
            location={{ id: location.id, name: locationName, address: locationAddress(location) }}
            path={place.path.slice(0, -1)}
            current={name}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-small text-ink-2">
          <PlaceIcon place={place} className="size-4 text-ink-3" />
          {place.isUnplaced ? (
            <Trans>Things captured with no place yet</Trans>
          ) : (
            <>
              {kindName(place.kindKey)}
              {sep()}
              <PlaceCounts
                place={{ thingCount: place.counts.things, childCount: place.counts.places }}
              />
            </>
          )}
          {place.labelPrinted ? null : <IdChip code={place.shortCode} variant="quiet" />}
        </div>
      </div>

      <PlaceCover place={place} role={role} startOpen={coverAsked} onStarted={coverStarted} />

      {place.isUnplaced ? null : (
        <div className="flex justify-end">
          <LayoutSwitch table={false} />
        </div>
      )}

      {map ? (
        <LocationMapLazy
          locationId={location.id}
          name={locationName}
          scope={{
            placeId: place.id,
            path: place.path.map((s) => s.id),
            name,
            locationAddress: locationAddress(location),
          }}
        />
      ) : null}

      {graph ? (
        <LocationGraphLazy
          locationId={location.id}
          name={locationName}
          icon={location.icon}
          address={locationAddress(location)}
          focusId={place.id}
        />
      ) : null}

      {!panel && !map && !graph && tree.data?.places ? (
        <PlaceTree
          places={tree.data.places}
          boxes={tree.data.boxes ?? []}
          currentId={place.id}
          locationId={location.id}
        />
      ) : null}

      {canEdit ? (
        <AddHere
          locationId={location.id}
          thingTarget={{ placeId: place.id }}
          {...(place.isUnplaced ? {} : { placeParentId: place.id })}
          hereName={name}
          onFloor={place.kindKey === 'floor' && place.parentId === null && !place.isUnplaced}
        />
      ) : null}
      {canEdit && !place.isUnplaced ? (
        // #194: photos of this room, every object in them listed by AI into the inbox.
        <div>
          <LinkButton
            size="small"
            variant="secondary"
            to="/capture"
            search={captureRoomSearch(place.id)}
          >
            <CameraIcon className="size-4" />
            <Trans>Fill from photos</Trans>
          </LinkButton>
        </div>
      ) : null}

      {place.isUnplaced && canEdit && place.counts.things > 0 ? (
        <Notice
          tone="info"
          title={<Trans>Give these a place</Trans>}
          action={
            <Button size="small" variant="secondary" onPress={() => setOpen('sort')}>
              <Trans>Sort them</Trans>
            </Button>
          }
        >
          <Trans>
            One at a time with the move picker, or use Select below to move several at once.
          </Trans>
        </Notice>
      ) : null}

      <PlaceFields place={place} canEdit={canEdit} />
      {/* #484: its inside, and furniture's outside. */}
      <PlaceSize place={place} canEdit={canEdit} />

      {/* Scan sessions (#168): every label here in one walk. A viewer's count is a check.
          Counts is a module (#506): with it off here, none of the three rows shows. */}
      {accessOf(location).moduleOn('counts') ? (
        <List>
          <ActionRow
            icon={<QrIcon />}
            title={<Trans>Count here</Trans>}
            subtitle={<Trans>Scan every label in {name} in one walk</Trans>}
            onPress={() =>
              void navigate({ to: '/scan-session', search: { mode: 'count', place: place.id } })
            }
          />
          {/* 1.14 (#172): a planned count, and every past count of this place. */}
          {place.isUnplaced || !accessOf(location).moduleOn('schedules') ? null : (
            <CountRegularlyRow
              placeId={place.id}
              name={name}
              canManage={accessOf(location).can('schedules-claims.manage')}
            />
          )}
          <ActionRow
            icon={<ActivityIcon />}
            title={<Trans>Past counts</Trans>}
            subtitle={<Trans>Every count of {name}, with what was missing</Trans>}
            onPress={() =>
              void navigate({
                to: '/counts',
                search: { 'f.location': location.id, 'f.place': place.id },
              })
            }
          />
        </List>
      ) : null}

      {/* #238: furniture's compartments, as it stands: turned, merged or split here. */}
      {map || graph || !place.furniture ? null : (
        <CompartmentsSection
          place={place}
          canEdit={canEdit}
          labels={
            (location.effectiveModules ?? location.modules).includes('labels') &&
            accessOf(location).can('labels.use')
          }
        />
      )}

      {/* #373: a rack's elevation, each piece of gear at its units. */}
      {map || graph || !place.rack ? null : (
        <RackSection place={place} canEdit={canEdit} marked={unit} />
      )}
      {/* #484: drawn on the map as a rack shape, not set up yet. */}
      {map || graph || !canEdit ? null : <RackSetup place={place} />}

      {map || graph ? null : (
        <ContentsList
          parent={{ kind: 'place', id: place.id, locationId: location.id, name }}
          canEdit={canEdit}
          empty={
            <EmptyState icon={<BoxIcon />} title={<Trans>Nothing here yet</Trans>}>
              {canEdit ? (
                <Trans>
                  Use Add here to put the first thing in <bdi>{name}</bdi>.
                </Trans>
              ) : null}
            </EmptyState>
          }
        />
      )}

      {/* Its own codes, after what's in it: names and contents come first. */}
      {place.isUnplaced ? null : (
        <OwnCodesSection kind="place" id={place.id} locationId={location.id} canEdit={canEdit} />
      )}

      {paperwork ? (
        <SubjectPaperwork
          subject={{ type: 'place', locationId: location.id, placeId: place.id, name }}
          role={role}
          onChanged={() => void invalidateBrowse()}
        />
      ) : null}

      <Attachments place={place} paperwork={paperwork} />

      {canEdit && !place.isUnplaced ? (
        <Section title={<Trans>Manage</Trans>}>
          <List>
            <ActionRow
              icon={<PencilIcon />}
              title={<Trans>Rename</Trans>}
              subtitle={<Trans>Change the name, kind or icon</Trans>}
              onPress={() => setOpen('rename')}
            />
            <ActionRow
              icon={<ChevronEndIcon />}
              title={<Trans>Move</Trans>}
              subtitle={<Trans>Put it inside another place in {locationName}</Trans>}
              onPress={() => setOpen('move')}
            />
            {admin ? (
              <ActionRow
                icon={<LinkIcon />}
                title={<Trans>Merge into another place</Trans>}
                subtitle={<Trans>When two places are really the same one</Trans>}
                onPress={() => setOpen('merge')}
              />
            ) : null}
            {place.counts.places === 0 ? (
              <ActionRow
                icon={<BoxIcon />}
                title={<Trans>Turn into a box</Trans>}
                subtitle={<Trans>So it can be carried, with what's in it, as one thing</Trans>}
                onPress={() => setOpen('convert')}
              />
            ) : (
              <ActionRow
                icon={<BoxIcon />}
                title={<Trans>Turn places into boxes…</Trans>}
                subtitle={<Trans>Choose places inside it; one Undo turns them all back</Trans>}
                onPress={() => setOpen('boxes')}
              />
            )}
            {/* #436: next to the other ways to change what a place is. The server decides which
                places can take compartments (null where it won't, and from an older server). */}
            {place.addCompartments ? (
              <ActionRow
                icon={<GridIcon />}
                title={<Trans>Add compartments…</Trans>}
                subtitle={<Trans>Shelves, drawers or cubes, keeping what's in it</Trans>}
                onPress={() => setOpen('compartments')}
              />
            ) : place.kindKey === 'room' && !place.furniture && !place.rack ? (
              // Room is the kind a new place starts with, so a cupboard is often one: say why
              // it can't be done instead of hiding it.
              <ActionRow
                icon={<GridIcon />}
                title={<Trans>Add compartments…</Trans>}
                subtitle={<Trans>If this is furniture, change its kind first</Trans>}
                muted
              />
            ) : null}
            {place.counts.places > 1 ? (
              <ActionRow
                icon={<ArrowUpDownIcon />}
                title={<Trans>Order of the places here</Trans>}
                subtitle={
                  place.childOrder === 'custom' ? (
                    <Trans>Custom order</Trans>
                  ) : (
                    <Trans>A to Z</Trans>
                  )
                }
                onPress={() => setOpen('order')}
              />
            ) : null}
            <LabelRow place={place} location={location} />
            {admin && location.kind !== 'personal' ? (
              <ActionRow
                icon={<ShareIcon />}
                title={<Trans>Share a read-only link</Trans>}
                subtitle={<Trans>For someone without an account; it expires</Trans>}
                onPress={() => setOpen('share')}
              />
            ) : null}
            <ActionRow
              icon={<TrashIcon />}
              title={<Trans>Move to trash</Trans>}
              subtitle={<Trans>Choose what happens to what's inside</Trans>}
              danger
              onPress={() => setOpen('trash')}
            />
          </List>
        </Section>
      ) : null}

      <RenameSheet place={place} isOpen={open === 'rename'} onClose={close} />
      <ReparentSheet place={place} isOpen={open === 'move'} onClose={close} />
      {/* Not tied to addCompartments: it turns null once the compartments are in, while the
          sheet is still closing (as Rename and Merge, it is gated by `open` alone). */}
      <CompartmentsSheet
        place={place}
        parentCode={place.addCompartments?.parentCode ?? null}
        isOpen={open === 'compartments'}
        onClose={close}
      />
      <MergePlaceDialog
        place={place}
        isOpen={open === 'merge'}
        onOpenChange={(o) => !o && close()}
        onMerged={(targetId) => void navigate({ to: '/p/$id', params: { id: targetId } })}
      />
      <ConvertToContainerDialog
        place={place}
        isOpen={open === 'convert'}
        onOpenChange={(o) => !o && close()}
        onConverted={(thingId) => void navigate({ to: '/t/$id', params: { id: thingId } })}
      />
      <BoxesSheet place={place} isOpen={open === 'boxes'} onClose={close} />
      <OrderSheet place={place} isOpen={open === 'order'} onClose={close} />
      <TrashPlaceDialog
        place={place}
        isOpen={open === 'trash'}
        onOpenChange={(o) => !o && close()}
        onTrashed={toParent}
      />
      {admin && location.kind !== 'personal' && !place.isUnplaced ? (
        <ShareLinkSheet
          isOpen={open === 'share'}
          onClose={close}
          locationId={location.id}
          target={{ kind: 'place', id: place.id, name }}
        />
      ) : null}
      {open === 'sort' ? (
        <SortUnplaced unplacedId={place.id} locationId={location.id} onClose={close} />
      ) : null}
    </Page>
  );
}

/**
 * The label actions (D120, D137, `labels` module): give the place a short ID, print its label,
 * and "Label everything here" that has never been printed (the batch builder). Off in
 * this location → says so, with "Turn on" for admins.
 */
function LabelRow({ place, location }: { place: PlaceView; location: LocationDetail }) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const invalidate = useInvalidateBrowse();
  const navigate = useNavigate();
  const on = (location.effectiveModules ?? location.modules).includes('labels');
  const admin = location.role === 'owner' || location.role === 'admin';
  // With a label webhook set up (every member may ask), "Print its label" sends there.
  const route = useWebhookRoute(location.id, on && accessOf(location).can('labels.use'));
  const viaWebhook = route.configured;
  const [printing, setPrinting] = useState(false);
  const locationName = useLocationName()(location);
  const toBuilder = () =>
    void navigate({ to: '/labels', search: { loc: location.id, places: place.id } });
  const label = useMutation({
    mutationFn: () => placeApi.label(place.id),
    onSuccess: async ({ code }) => {
      await invalidate();
      toast({ title: t`Label ID ${code} is ready`, tone: 'ok' });
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });
  if (!on)
    return (
      <ActionRow
        icon={<QrIcon />}
        title={<Trans>Label</Trans>}
        subtitle={<Trans>Off in this location</Trans>}
        trailing={
          admin ? (
            <Link
              to="/settings/location/$id/track"
              params={{ id: location.id }}
              className="shrink-0 text-small font-semibold text-ink underline underline-offset-2 outline-none focus-visible:outline-2 focus-visible:outline-info"
            >
              <Trans>Turn on</Trans>
            </Link>
          ) : (
            <span className="shrink-0 text-small text-ink-3">
              <Trans>Ask an admin</Trans>
            </span>
          )
        }
      />
    );
  const everything = (
    <ActionRow
      icon={<PrinterIcon />}
      title={<Trans>Label everything here</Trans>}
      subtitle={<Trans>Print labels for what's in here that never had one printed</Trans>}
      onPress={() =>
        void navigate({
          to: '/labels',
          search: { loc: location.id, unprinted: 1, place: place.id },
        })
      }
    />
  );
  // #329: a pre-printed blank stuck on the shelf or door, claimed for this place by scanning it.
  const blank = (
    <ActionRow
      icon={<QrIcon />}
      title={<Trans>Add a label code</Trans>}
      subtitle={<Trans>Scan a blank label you've stuck on it</Trans>}
      onPress={() => void navigate({ to: '/scan', search: { place: place.id } })}
    />
  );
  if (place.shortCode)
    return (
      <>
        <ActionRow
          icon={<QrIcon />}
          title={<Trans>Print its label</Trans>}
          subtitle={<Trans>For the shelf or door; a reprint has the same code</Trans>}
          trailing={
            <IdChip code={place.shortCode} variant={place.labelPrinted ? 'tape' : 'quiet'} />
          }
          onPress={() => route.decide(() => setPrinting(true), toBuilder)}
        />
        {accessOf(location).can('labels.use') ? (
          <WriteNfcTag rowIcon={<QrIcon />} path={`/l/${place.shortCode}`} />
        ) : null}
        {viaWebhook ? (
          <PrintToWebhookDialog
            locationId={location.id}
            locationName={locationName}
            target={{ kind: 'place', id: place.id }}
            name={place.isUnplaced ? t`Unplaced` : place.name}
            code={place.shortCode}
            path={place.path.slice(0, -1)}
            isOpen={printing}
            onOpenChange={setPrinting}
            onPrintInBrowser={toBuilder}
          />
        ) : null}
        {blank}
        {everything}
      </>
    );
  return (
    <>
      <ActionRow
        icon={<QrIcon />}
        title={<Trans>Give it a label ID</Trans>}
        subtitle={<Trans>A short code for the printed label on the shelf or door</Trans>}
        onPress={() => label.mutate()}
      />
      {blank}
      {everything}
    </>
  );
}

/** The roles the Paperwork section lists (the paperwork library's), so they aren't shown twice. */
const PAPERWORK_ROLES: ReadonlySet<string> = new Set([
  'receipt',
  'invoice',
  'manual',
  'warranty_doc',
  'registration',
  'document',
]);

function Attachments({ place, paperwork }: { place: PlaceView; paperwork: boolean }) {
  const shown = paperwork
    ? place.attachments.filter((a) => !PAPERWORK_ROLES.has(a.role))
    : place.attachments;
  if (shown.length === 0) return null;
  return (
    <Section title={<Trans>Attachments</Trans>}>
      <List>
        {shown.map((a) => (
          <PlaceAttachment key={a.id} attachment={a} />
        ))}
      </List>
    </Section>
  );
}

/** A link opens; a file opens its original, shared instead on the installed iPhone app. */
function PlaceAttachment({ attachment: a }: { attachment: PlaceView['attachments'][number] }) {
  const { t } = useLingui();
  const file = useOriginalFile(
    a.file && !a.url
      ? { fileId: a.file.id, mime: a.file.mime, role: a.role, variant: 'original' }
      : null,
  );
  const title = a.url ?? a.file?.mime ?? t`File`;
  const url = a.url;
  return (
    <ActionRow
      icon={url ? <LinkIcon /> : <DocumentIcon />}
      title={<bdi>{title}</bdi>}
      subtitle={a.createdBy.displayName}
      {...(file.mode === 'share' ? { trailing: <ShareIcon className="size-5 text-ink-2" /> } : {})}
      {...(url
        ? { onPress: () => window.open(url, '_blank', 'noopener') }
        : a.file
          ? { onPress: file.press }
          : {})}
    />
  );
}

/** #436: the furniture dialog for a place that is already there: no name, no own code. */
function CompartmentsSheet({
  place,
  parentCode,
  isOpen,
  onClose,
}: {
  place: PlaceView;
  parentCode: string | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const current = place.name;
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
      title={
        <Trans>
          Add compartments to <bdi>{current}</bdi>
        </Trans>
      }
    >
      {({ close }) => (
        <FurnitureForm
          locationId={place.locationId}
          existing={{ id: place.id, name: place.name, parentCode }}
          onDone={close}
        />
      )}
    </Sheet>
  );
}

function RenameSheet({
  place,
  isOpen,
  onClose,
}: {
  place: PlaceView;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const current = place.name;
  return (
    <Sheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} title={t`Rename ${current}`}>
      {({ close }) => <RenameForm place={place} onDone={close} />}
    </Sheet>
  );
}

function RenameForm({ place, onDone }: { place: PlaceView; onDone: () => void }) {
  const { t } = useLingui();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const invalidate = useInvalidateBrowse();
  const kinds = usePlaceKindLabels();
  const [name, setName] = useState(place.name);
  const builtin = (PLACE_KINDS as readonly string[]).includes(place.kindKey);
  const [kind, setKind] = useState(place.kindKey);
  // Its own icon, or null for its kind's.
  const [icon, setIcon] = useState(place.icon);
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: () =>
      inventoryApi.updatePlace(
        place.id,
        {
          ...(name.trim() !== place.name ? { name: name.trim() } : {}),
          ...(kind !== place.kindKey ? { kindKey: kind } : {}),
          ...(icon !== place.icon ? { icon } : {}),
        },
        place.rowVersion,
      ),
    onSuccess: async ({ auditEvents }) => {
      await invalidate();
      offerUndo({ title: t`Saved` }, auditEvents);
      onDone();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError(t`Give it a name, like Shelf A or Balcony.`);
    if (n.length > 120) return setError(t`Keep the name under 120 characters.`);
    if (n === place.name && kind === place.kindKey && icon === place.icon) return onDone();
    save.mutate();
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <TextField
        label={t`Name`}
        value={name}
        autoFocus
        maxLength={120}
        onChange={(v) => {
          setName(v);
          setError(undefined);
        }}
        isInvalid={!!error}
        errorMessage={error}
        inputProps={{ dir: 'auto' }}
      />
      {builtin ? (
        <Segmented
          label={t`Kind`}
          value={kind as BuiltinPlaceKind}
          onChange={setKind}
          options={PLACE_KINDS.map((k) => ({
            id: k,
            label: (
              <span className="flex flex-col items-center gap-1">
                <TypeIcon icon={PLACE_KIND_ICONS[k]} className="size-4" />
                {kinds[k]}
              </span>
            ),
          }))}
        />
      ) : null}
      <IconChoice
        value={icon ?? ''}
        preview={
          <PlaceIcon
            place={{
              kindKey: kind,
              icon,
              kindIcon: kind === place.kindKey ? place.kindIcon : null,
              isUnplaced: false,
            }}
          />
        }
        suggested={PLACE_ICONS}
        isBusy={save.isPending}
        onChange={setIcon}
        actions={
          icon ? (
            <Button
              variant="secondary"
              size="small"
              isDisabled={save.isPending}
              onPress={() => setIcon(null)}
            >
              <Trans>Use the kind's icon</Trans>
            </Button>
          ) : null
        }
      />
      {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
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

/** Re-parent within the location (D160): the move picker, places only, never into itself. */
function ReparentSheet({
  place,
  isOpen,
  onClose,
}: {
  place: PlaceView;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const name = place.name;
  return (
    <Sheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} wide title={t`Move ${name} into…`}>
      {({ close }) => <ReparentForm place={place} onDone={close} />}
    </Sheet>
  );
}

function ReparentForm({ place, onDone }: { place: PlaceView; onDone: () => void }) {
  const { t } = useLingui();
  const offerUndo = useOfferUndo();
  const errorText = useErrorText();
  const invalidate = useInvalidateBrowse();
  const tree = usePlaceTree(place.locationId);
  const [to, setTo] = useState<PickedPlace | null>(null);
  // `null` is the top level of the location (T25 decision 2).
  const move = useMutation({
    mutationFn: (target: PickedPlace | null) =>
      inventoryApi.updatePlace(place.id, { parentId: target?.placeId ?? null }, place.rowVersion),
    onSuccess: async ({ auditEvents }, target) => {
      await invalidate();
      const where = target?.name ?? '';
      offerUndo(
        { title: target ? t`Moved into ${where}` : t`Moved to the top level` },
        auditEvents,
      );
      onDone();
    },
  });
  return (
    <div className="grid gap-4">
      <PlacePicker
        label={t`Move into`}
        locationIds={[place.locationId]}
        exclude={subtreeOf(tree.data?.places ?? [], place.id)}
        includeUnplaced={false}
        value={to}
        onChange={setTo}
      />
      {place.parentId !== null ? (
        <Button
          variant="secondary"
          className="justify-self-start"
          isDisabled={move.isPending}
          onPress={() => move.mutate(null)}
        >
          <Trans>Move to the top level</Trans>
        </Button>
      ) : null}
      {move.error ? <Notice tone="danger">{errorText(move.error)}</Notice> : null}
      <DialogFooter>
        <Button variant="secondary" onPress={onDone}>
          <Trans>Cancel</Trans>
        </Button>
        <Button
          isDisabled={!to || to.placeId === place.parentId}
          isPending={move.isPending}
          onPress={() => to && move.mutate(to)}
        >
          <Trans>Move here</Trans>
        </Button>
      </DialogFooter>
    </div>
  );
}
