/**
 * A place's cover photo (#435), against the mock server: rooms, furniture and compartments get
 * one, as a thing has. It shows at the top of the place's page and on its tile in its parent's
 * grid and list; Add a cover photo takes one with the camera or the gallery, or makes one of the
 * place's photos the cover; Edit photos is the thing's sheet; `?cover=add` (the MCP's attach_link
 * for a place's photo) opens the cover's sheet. A viewer sees the cover and changes nothing.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIXEL } from '@/api/inventory/mock/files';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { AttachmentView } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { err } from '@/api/mock/kit';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 20_000 });

const P = INV_IDS.place;

const photo = (id: string, placeId: string, sort: number): AttachmentView => ({
  id,
  role: 'photo',
  sort,
  file: {
    id: `${id}-file`,
    sha256: id.padEnd(64, '0'),
    bytes: 1,
    mime: 'image/png',
    class: 'photo',
    hasGps: false,
    width: 1,
    height: 1,
    derivativeState: 'ready',
    thumbUrl: `${PIXEL}#${id}`,
    displayUrl: `${PIXEL}#${id}`,
  },
  url: null,
  subject: { placeId },
  createdBy: { displayName: 'Ibrahim' },
  rowVersion: 1,
});

/** The desk drawer with two photos, `d1` first. */
function withPhotos(role?: 'viewer'): MockState {
  const s = ownerScenario();
  const locationId = s.inventory.places.find((x) => x.id === P.deskDrawer)?.locationId as string;
  s.inventory.attachments.push(
    { ...photo('d1', P.deskDrawer, 0), locationId },
    { ...photo('d2', P.deskDrawer, 1), locationId },
  );
  if (role) for (const l of s.locations) if (l.id !== IDS.personal) l.role = role;
  return s;
}

const coverImg = () => screen.findByRole('img', { name: /^The cover of \W?Desk drawer\W?$/ });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a place’s cover photo', () => {
  it('shows at the top of its page', async () => {
    await renderApp(`/p/${P.deskDrawer}`, { state: withPhotos() });
    await findHeading('Desk drawer');
    expect(await coverImg()).toHaveAttribute('src', `${PIXEL}#d1`);
    expect(screen.getByRole('button', { name: 'Change the cover' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit photos' })).toBeInTheDocument();
  });

  it.each(['grid', 'list'])('shows on its row in its parent’s %s', async (view) => {
    await renderApp(`/p/${P.office}?view=${view}`, { state: withPhotos() });
    await findHeading('Office');
    await waitFor(() => {
      // The place's own row or tile (the tree beside it links it too, by name only).
      const pictures = screen
        .getAllByRole('link', { name: /Desk drawer/ })
        .map((l) => l.querySelector('img')?.getAttribute('src'));
      expect(pictures).toContain(`${PIXEL}#d1`);
    });
  });

  it('shows on its search result', async () => {
    await renderApp('/search?q=drawer', { state: withPhotos() });
    await waitFor(() => {
      const pictures = screen
        .getAllByRole('link', { name: /Desk drawer/ })
        .map((l) => l.querySelector('img')?.getAttribute('src'));
      expect(pictures).toContain(`${PIXEL}#d1`);
    });
  });

  it('a place without photos offers Add a cover photo, and a viewer sees none of it', async () => {
    await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    expect(await screen.findByRole('button', { name: 'Add a cover photo' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^The cover of/ })).toBeNull();
  });

  it('a viewer sees the cover and no way to change it', async () => {
    await renderApp(`/p/${P.deskDrawer}`, { state: withPhotos('viewer') });
    await findHeading('Desk drawer');
    expect(await coverImg()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change the cover' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit photos' })).toBeNull();
  });

  it('Change the cover makes one of its photos the cover', async () => {
    const state = withPhotos();
    const { user, mock } = await renderApp(`/p/${P.deskDrawer}`, { state });
    await findHeading('Desk drawer');
    await user.click(await screen.findByRole('button', { name: 'Change the cover' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cover photo' });
    expect(within(sheet).getByRole('button', { name: 'Take a photo' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Choose a photo' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Photo 1, the cover' })).toBeDisabled();
    await user.click(within(sheet).getByRole('button', { name: 'Make photo 2 the cover' }));
    await waitFor(() =>
      expect(mock.lastCall('PUT', p.placePhotoOrder(P.deskDrawer))?.body).toEqual({
        order: ['d2'],
      }),
    );
    await waitFor(async () => expect(await coverImg()).toHaveAttribute('src', `${PIXEL}#d2`));
  });

  it('never offers a room photo still under review as the cover', async () => {
    const state = withPhotos();
    const d2 = state.inventory.attachments.find((a) => a.id === 'd2');
    if (!d2) throw new Error('fixture');
    d2.inReview = true;
    const { user } = await renderApp(`/p/${P.deskDrawer}`, { state });
    await findHeading('Desk drawer');
    await user.click(await screen.findByRole('button', { name: 'Change the cover' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cover photo' });
    // Only the cover itself is left to choose from, so there is nothing to offer.
    expect(within(sheet).queryByRole('button', { name: 'Make photo 2 the cover' })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Edit photos' }));
    const edit = await screen.findByRole('dialog', { name: /^Photos of \W?Desk drawer\W?$/ });
    expect(within(edit).queryByRole('button', { name: 'Make cover, photo 2' })).toBeNull();
  });

  it('Edit photos is the thing’s sheet: Make cover puts a photo first', async () => {
    const state = withPhotos();
    const { user, mock } = await renderApp(`/p/${P.deskDrawer}`, { state });
    await findHeading('Desk drawer');
    await user.click(await screen.findByRole('button', { name: 'Edit photos' }));
    const sheet = await screen.findByRole('dialog', { name: /^Photos of \W?Desk drawer\W?$/ });
    const rows = within(sheet).getAllByRole('listitem');
    expect(within(rows[0] as HTMLElement).getByText('Cover')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Make cover, photo 2' }));
    await waitFor(() =>
      expect(mock.lastCall('PUT', p.placePhotoOrder(P.deskDrawer))?.body).toEqual({
        order: ['d2'],
      }),
    );
    await waitFor(() => expect(within(rows[0] as HTMLElement).queryByText('Cover')).toBeNull());
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(async () => expect(await coverImg()).toHaveAttribute('src', `${PIXEL}#d2`));
  });

  it('a new photo from the gallery becomes the cover', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(new Uint8Array(32).buffer as ArrayBuffer);
    const { user, mock } = await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    await user.click(await screen.findByRole('button', { name: 'Add a cover photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cover photo' });
    // The gallery's input is the one that doesn't ask for the camera.
    const inputs = [...sheet.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    const gallery = inputs.find((i) => !i.hasAttribute('capture'));
    expect(inputs.some((i) => i.getAttribute('capture') === 'environment')).toBe(true);
    if (!gallery) throw new Error('no gallery input');
    await user.upload(
      gallery,
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], 'office.jpg', { type: 'image/jpeg' }),
    );
    await waitFor(() =>
      expect(mock.lastCall('POST', p.attachments)?.body).toMatchObject({
        subject: { placeId: P.office },
        role: 'photo',
      }),
    );
    await waitFor(() => expect(mock.lastCall('PUT', p.placePhotoOrder(P.office))).toBeDefined());
    expect(
      await screen.findByRole('img', { name: /^The cover of \W?Office\W?$/ }),
    ).toBeInTheDocument();
  });

  it('a new photo that can’t be made the cover is still added, and says only that', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(new Uint8Array(32).buffer as ArrayBuffer);
    const { user, mock } = await renderApp(`/p/${P.office}`);
    mock.on('PUT', p.placePhotoOrder(':id'), () => err(500, 'internal', 'Something broke.'));
    await findHeading('Office');
    await user.click(await screen.findByRole('button', { name: 'Add a cover photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cover photo' });
    const gallery = [...sheet.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(
      (i) => !i.hasAttribute('capture'),
    );
    if (!gallery) throw new Error('no gallery input');
    await user.upload(
      gallery,
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], 'office.jpg', { type: 'image/jpeg' }),
    );
    expect(
      await screen.findByText("The photo was added, but it couldn't be made the cover."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't upload office.jpg")).toBeNull();
    // The sheet stays open to choose again; the place was read again, so behind it the photo,
    // its only one, is the cover.
    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByRole('img', { name: /^The cover of \W?Office\W?$/ }),
    ).toBeInTheDocument();
  });

  it('?cover=add opens the cover’s sheet, then leaves the address', async () => {
    const { router } = await renderApp(`/p/${P.office}?cover=add`);
    expect(await screen.findByRole('dialog', { name: 'Cover photo' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('cover', 'add'));
  });
});
