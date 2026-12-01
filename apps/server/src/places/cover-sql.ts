/**
 * A place's cover photo (#435): its first photo, by `attachments.sort` as a thing's is (D393,
 * D396), that has a thumbnail and is not a room photo still under review (0147: none of those is
 * a cover). Read where it shows, through `attachments_place_idx`, one probe per place: a room's
 * grid, the location's tree and search show a few hundred places at most, so there is no cover
 * column to keep (a thing's `cover_file_id` exists for the phone's copy and share links).
 *
 * #432 (place templates, not built): furniture made from a template shows the template's picture
 * while this is null; that fallback belongs here, and a real photo always wins.
 */
const coverOf = (column: 'a.file_id' | 'a.id', place: string) => `(
  SELECT ${column} FROM public.attachments a
    JOIN public.file_derivatives d ON d.file_id = a.file_id AND d.variant = 'thumb'
   WHERE a.place_id = ${place} AND a.role = 'photo' AND NOT a.in_review
   ORDER BY a.sort, a.created_at, a.id LIMIT 1)`;

/** The cover's file id, for its thumbnail (search/service.ts thumbUrlOf). */
export const placeCoverFileSql = (place: string) => coverOf('a.file_id', place);

/** The cover's attachment id: which of the place's photos is its cover. */
export const placeCoverAttachmentSql = (place: string) => coverOf('a.id', place);
