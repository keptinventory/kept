/**
 * The URL state of a contents list (`validateSearch` for its host route): the list keys, the
 * contents filters (CONTENTS_FILTERS), and `view`. Its own tiny module because a route's
 * `validateSearch` is not code-split: importing contents-list.tsx there would pull the whole
 * browse UI into the entry chunk (D80).
 */
import * as z from 'zod/mini';
import { listSearch } from '@/lib/url-state';

/** The filters every contents list reads from the URL (`f.state`, `f.where`, D205's type, tag,
 * brand and belongs-to, and "Imported by", step-7 T16). */
export const CONTENTS_FILTERS = [
  'state',
  'where',
  'type',
  'tag',
  'brand',
  'belongsTo',
  'importRun',
] as const;

/** A grid's tile size (1.x, #139): Small · Medium · Large; Medium when the address names none. */
const size = z.optional(z.catch(z.enum(['small', 'medium', 'large']), 'medium'));

/** `validateSearch` for a route that hosts a ContentsList: the list keys plus `view` and `size`. */
export const contentsSearch = listSearch(CONTENTS_FILTERS, {
  view: z.optional(z.catch(z.enum(['list', 'photos', 'grid']), 'list')),
  size,
});

const word = z.optional(z.catch(z.string(), ''));

/**
 * A location's page: the contents list's keys, `size`, `view` with the map (1.x, D237, M11) and the
 * spreadsheet (`table`, 1.x, D250), the graph (`graph`, #207, `dim` its 2D or 3D), and the
 * map's own list: `find` (its search), `floor` (a floor's id, `_` for rooms on no floor), `show`
 * (`attention` for what needs it) and `debug` (`map` shows the map's measurements).
 */
export const locationSearch = listSearch(CONTENTS_FILTERS, {
  view: z.optional(z.catch(z.enum(['list', 'photos', 'grid', 'graph', 'map', 'table']), 'list')),
  size,
  find: word,
  floor: word,
  show: z.optional(z.catch(z.enum(['room', 'attention']), 'room')),
  debug: word,
  /** #207: the graph in 2D (the default) or 3D. */
  dim: z.optional(z.catch(z.enum(['2d', '3d']), '2d')),
});

/** A place's page (#190): a location's keys without the spreadsheet; its map opens on the place.
 * `cover=add` opens its cover photo's sheet (#435: the MCP's attach_link for a place's photo). */
export const placeSearch = listSearch(CONTENTS_FILTERS, {
  view: z.optional(z.catch(z.enum(['list', 'photos', 'grid', 'graph', 'map']), 'list')),
  size,
  find: word,
  floor: word,
  show: z.optional(z.catch(z.enum(['room', 'attention']), 'room')),
  debug: word,
  dim: z.optional(z.catch(z.enum(['2d', '3d']), '2d')),
  /** #484: a rack opened at a unit (its address scanned or searched), as the rack numbers it;
   * 1 to 60 (RACK_LIMITS, not imported: this module is in the entry chunk). */
  u: z.optional(z.catch(z.optional(z.number().check(z.minimum(1), z.maximum(60))), undefined)),
  cover: word,
});
