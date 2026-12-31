/**
 * The things of one type, at the end of its editor: across the caller's locations, with the list
 * standard (search, filters, saved views and pages in the URL), as a brand's page lists its
 * things. Only the type itself, never the types below it, so the list agrees with the count in
 * the editor's heading. "Open in Search" is the same filter on the search page.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import type { ThingListParams } from '@/api/inventory/types';
import { useLocationsInView } from '@/api/queries';
import { ListExport } from '@/components/filters/list-export';
import { filterParams } from '@/components/filters/params';
import { useFilterRegistry } from '@/components/filters/registry';
import { ListSurface } from '@/components/list-surface';
import { EmptyState, Section } from '@/components/page';
import { useThingsQuery } from '@/components/places/api';
import { ThingRowView } from '@/components/places/rows';
import { useListState } from '@/lib/url-state';

export function TypeThings({ typeId }: { typeId: string }) {
  const { t } = useLingui();
  const [list] = useListState();
  const locations = useLocationsInView();
  const f = useFilterRegistry();
  const params = {
    ...filterParams(list, {
      location: 'locationId',
      tag: 'tagId',
      state: 'state',
      brand: 'brandId',
      belongsTo: 'belongsToId',
    }),
    // The type last, so a filter never replaces it.
    typeId: [typeId],
    ...(list.q ? { q: list.q } : {}),
  } as ThingListParams;
  const query = useThingsQuery(params, true);
  const any = (query.data?.pages[0]?.items.length ?? 0) > 0;
  // Not by a filter this list doesn't have: a default saved view may bring one for the type.
  const isNarrowed =
    !!list.q || Object.entries(list.filters).some(([key, v]) => key !== 'type' && v?.length);
  const heading = t`Things of this type`;
  const empty = (
    <EmptyState title={<Trans>Nothing yet</Trans>}>
      <Trans>Things show here when you set their type.</Trans>
    </EmptyState>
  );
  return (
    <Section
      title={heading}
      action={
        any || isNarrowed ? (
          <Link
            to="/search"
            search={{ 'f.type': [typeId] } as never}
            className="inline-flex min-h-11 items-center rounded-md text-small font-semibold text-ink-2 underline underline-offset-2 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info md:min-h-9"
          >
            <Trans>Open in Search</Trans>
          </Link>
        ) : undefined
      }
    >
      <ListSurface
        label={heading}
        search={any ? { end: <ListExport params={params} /> } : {}}
        query={query}
        filters={[
          ...((locations.data?.length ?? 0) > 1 ? [f.location()] : []),
          f.tag(),
          f.state(['uncertain', 'draft', 'ended', 'archived']),
          f.brand(),
          f.belongsTo(),
        ]}
        surface="things"
        getKey={(x) => x.id}
        renderRow={(x) => <ThingRowView thing={x} showPath />}
        empty={empty}
        {...(isNarrowed ? {} : { noMatch: empty })}
      />
    </Section>
  );
}
