import { newId } from '@kept/shared';
import type pg from 'pg';
import { invalid, pgErrorOf } from '../http/errors.js';
import type { FileStorage } from '../storage/blob-store.js';
import { SIGNED_URL_TTL_SECONDS } from '../storage/signed-url.js';

// A furniture template's picture (#432, migration 0185). It is a photo attachment whose file is
// in one of the locations the template is shared with (`attachments.place_template_id`, one per
// template). Its admins set and remove it through the template's own writes (place-templates.ts);
// the generic attachment routes never read or change one (files/attachments.ts readAttachment).
//
// It is read through kept.place_template_pictures(), as the definer: the file is in one location,
// and the template may be shared with others whose members can't read that location's files. The
// function answers only for a template the caller administers or that is shared with a location
// they can see, so a viewer there sees it on furniture made from it (places/view.ts).
//
// Furniture made from a template names it in its layout (`templateId`); until the furniture has a
// photo of its own, its page shows the template's picture, marked as such. A real photo always
// wins. Nothing is copied per piece.

export type TemplatePicture = {
  fileId: string;
  thumbUrl: string | null;
  displayUrl: string | null;
  /** Where its file is kept: one of the template's locations (shown to its editors only). */
  locationId: string;
};

type PictureRow = {
  template_id: string;
  file_id: string;
  location_id: string;
  mime: string;
  thumb_key: string | null;
  display_key: string | null;
};

async function signed(files: FileStorage | null, key: string | null): Promise<string | null> {
  if (!files || !key) return null;
  return files.blobs.signedUrl(key, {
    expiresIn: SIGNED_URL_TTL_SECONDS,
    disposition: 'inline',
    filename: 'picture.jpg',
    contentType: 'image/jpeg',
  });
}

/** The pictures of these templates the caller may see, each with its signed renditions. */
export async function templatePictures(
  client: pg.ClientBase,
  files: FileStorage | null,
  templateIds: readonly string[],
): Promise<Map<string, TemplatePicture>> {
  const out = new Map<string, TemplatePicture>();
  const ids = [...new Set(templateIds)];
  if (ids.length === 0) return out;
  const { rows } = await client.query<PictureRow>(
    `SELECT template_id, file_id, location_id, mime, thumb_key, display_key
       FROM kept.place_template_pictures($1::uuid[])`,
    [ids],
  );
  for (const r of rows) {
    out.set(r.template_id, {
      fileId: r.file_id,
      thumbUrl: await signed(files, r.thumb_key),
      displayUrl: await signed(files, r.display_key),
      locationId: r.location_id,
    });
  }
  return out;
}

/** The template's picture's file id, as stored (no visibility check: the caller edits it). */
export async function pictureFileOf(client: pg.ClientBase, templateId: string) {
  const { rows } = await client.query<{ file_id: string; location_id: string }>(
    `SELECT file_id, location_id FROM public.attachments
      WHERE place_template_id = $1 AND file_id IS NOT NULL`,
    [templateId],
  );
  return rows[0] ?? null;
}

/**
 * Whether the caller can give a template with these locations this file as its picture: a photo
 * or image they can see (their own upload, or one attached where they can see it) in one of the
 * locations. Answers the file's location, or null.
 */
export async function usablePicture(
  client: pg.ClientBase,
  fileId: string,
  locationIds: readonly string[],
): Promise<string | null> {
  const { rows } = await client.query<{ location_id: string; mime: string }>(
    'SELECT location_id, mime FROM public.files WHERE id = $1',
    [fileId.toLowerCase()],
  );
  const f = rows[0];
  if (!f?.mime.startsWith('image/')) return null;
  return locationIds.includes(f.location_id) ? f.location_id : null;
}

/**
 * Sets (or with null removes) the template's picture: the old attachment goes, the new one is
 * written as the caller, in the file's location. 400 when the file can't be the picture.
 */
export async function setTemplatePicture(
  client: pg.ClientBase,
  userId: string,
  templateId: string,
  fileId: string | null,
  locationIds: readonly string[],
): Promise<void> {
  const current = await pictureFileOf(client, templateId);
  if (fileId && current?.file_id === fileId.toLowerCase()) return;
  const at = fileId ? await usablePicture(client, fileId, locationIds) : null;
  if (fileId && !at) {
    throw invalid(
      'Check pictureFileId: a photo you added in one of the locations the template is shared with.',
    );
  }
  if (current) {
    const { rowCount } = await client.query(
      'DELETE FROM public.attachments WHERE place_template_id = $1',
      [templateId],
    );
    if (!rowCount) {
      throw invalid(
        'Its picture is in a location you don’t manage. Ask an admin there to change it.',
      );
    }
  }
  if (!fileId || !at) return;
  await client.query('SAVEPOINT template_picture');
  try {
    await client.query(
      `INSERT INTO public.attachments (id, location_id, file_id, place_template_id, role, created_by)
       VALUES ($1, $2, $3, $4, 'photo', $5)`,
      [newId(), at, fileId.toLowerCase(), templateId, userId],
    );
    await client.query('RELEASE SAVEPOINT template_picture');
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT template_picture');
    // Its picture is where the caller can't see it (a location it is no longer shared with).
    if (pgErrorOf(err)?.code === '23505') {
      throw invalid(
        'Its picture is in a location you don’t manage. Ask an admin there to change it.',
      );
    }
    if (pgErrorOf(err)?.code === '42501') {
      throw invalid(
        'Check pictureFileId: a photo you added in one of the locations the template is shared with.',
      );
    }
    throw err;
  }
}

/** A real UUID: anything looser fails the `::uuid[]` cast and breaks the whole list. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The template a piece of furniture was made from (its stored layout's `templateId`), if any.
 * An imported layout can carry any string here, so only a well-formed UUID counts.
 */
export function templateIdOfLayout(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = (raw as { templateId?: unknown }).templateId;
  return typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
}

/**
 * Thumbnails for places with no cover of their own (#432 on #435's covers): for each row whose
 * `cover` is null and whose layout names a template, the template's picture, read in one call
 * for the whole list. Answers each row's thumbnail and whether it is the template's.
 */
export async function withTemplateFallback<T extends { templateId: string | null }>(
  client: pg.ClientBase,
  files: FileStorage | null,
  rows: readonly T[],
  coverOf: (row: T) => Promise<string | null>,
): Promise<{ thumbUrl: string | null; fromTemplate: boolean }[]> {
  const covers = await Promise.all(rows.map(coverOf));
  const wanted = rows
    .map((r, i) => (covers[i] ? null : templateIdOfLayout({ templateId: r.templateId })))
    .filter((id): id is string => id !== null);
  const pictures = wanted.length > 0 ? await templatePictures(client, files, wanted) : new Map();
  return rows.map((r, i) => {
    const own = covers[i] ?? null;
    if (own) return { thumbUrl: own, fromTemplate: false };
    const id = templateIdOfLayout({ templateId: r.templateId });
    const thumb = id ? (pictures.get(id)?.thumbUrl ?? null) : null;
    return { thumbUrl: thumb, fromTemplate: thumb !== null };
  });
}
