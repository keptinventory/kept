/**
 * /tags/<id>: a tag's page (#209), everything with the tag across your locations
 * (components/tags/tag-page.tsx), as a list or a grid of tiles (`view`, `size`; #561). It reads the server, so its chunk loads on demand from
 * assets/household/ (vite.config.ts) and its error screen, precached, says "Needs a connection"
 * offline.
 */
import { SURFACE_FILTER_KEYS } from '@kept/shared';
import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { TagRouteError } from '@/components/on-demand-route-error';
import { TagPage } from '@/components/tags/tag-page';
import { listSearch } from '@/lib/url-state';

export const Route = createFileRoute('/_app/tags/$id')({
  validateSearch: listSearch(SURFACE_FILTER_KEYS.things, {
    view: z.optional(z.catch(z.enum(['list', 'grid']), 'list')),
    size: z.optional(z.catch(z.enum(['small', 'medium', 'large']), 'medium')),
  }),
  component: TagRoute,
  errorComponent: TagRouteError,
});

function TagRoute() {
  const { id } = Route.useParams();
  return <TagPage key={id} id={id} />;
}
