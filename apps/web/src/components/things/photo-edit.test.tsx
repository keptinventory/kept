/**
 * A thing's photos, edited on its page (#503): Edit photos lists them in order, the first marked
 * Cover. Make cover puts one first, Move earlier and Move later step one along (the keyboard's
 * and a screen reader's way), a drag puts one where it's dropped, and Remove asks first, in the
 * app's own dialog. A viewer gets no Edit photos.
 */
import { cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIXEL } from '@/api/inventory/mock/files';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { AttachmentView } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { renderThingPart } from '@/test/thing-part';
import { PhotoCarousel } from './photos';

vi.setConfig({ testTimeout: 20_000 });

const TV = INV_IDS.thing.tv;

const photo = (id: string, by = 'Ibrahim'): AttachmentView => ({
  id,
  role: 'photo',
  sort: 0,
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
    thumbUrl: PIXEL,
    displayUrl: PIXEL,
  },
  url: null,
  subject: { thingId: TV },
  createdBy: { displayName: by },
  rowVersion: 1,
});

function withPhotos(role?: 'viewer' | 'member'): MockState {
  const s = ownerScenario();
  const tv = s.inventory.things.find((t) => t.id === TV);
  if (!tv) throw new Error('no TV in the fixtures');
  tv.photos = ['p1', 'p2', 'p3'].map((id) => photo(id));
  s.inventory.attachments.push(...tv.photos.map((a) => ({ ...a, locationId: tv.locationId })));
  if (role) for (const l of s.locations) if (l.id !== IDS.personal) l.role = role;
  return s;
}

const render = (state = withPhotos()) =>
  renderThingPart(<PhotoCarousel />, { thingId: TV, state, locale: 'en', digits: 'western' });

const order = (state: MockState) =>
  state.inventory.things.find((t) => t.id === TV)?.photos.map((ph) => ph.id);

async function openSheet(user: Awaited<ReturnType<typeof render>>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Edit photos' }));
  return screen.findByRole('dialog', { name: /Photos of/ });
}

const rows = (sheet: HTMLElement) => within(sheet).getAllByRole('listitem');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('editing a thing’s photos', () => {
  it('lists them in order, the first marked Cover, and Make cover puts one first', async () => {
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    expect(rows(sheet)).toHaveLength(3);
    expect(within(rows(sheet)[0] as HTMLElement).getByText('Cover')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Make cover, photo 1' })).toBeNull();

    await user.click(within(sheet).getByRole('button', { name: 'Make cover, photo 3' }));
    await waitFor(() => expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))).toBeDefined());
    expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))?.body).toEqual({ order: ['p3'] });
    expect(order(mock.state)).toEqual(['p3', 'p1', 'p2']);
    await waitFor(() => expect(within(sheet).getByRole('status')).toHaveTextContent('cover'));
  });

  it('Move later and Move earlier step a photo along, and focus stays on it', async () => {
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    expect(within(sheet).getByRole('button', { name: 'Move photo 1 earlier' })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: 'Move photo 3 later' })).toBeDisabled();

    await user.click(within(sheet).getByRole('button', { name: 'Move photo 1 later' }));
    await waitFor(() => expect(order(mock.state)).toEqual(['p2', 'p1', 'p3']));
    // With the order it was made from, so a stale one is refused.
    expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))?.body).toEqual({
      order: ['p2', 'p1', 'p3'],
      expected: ['p1', 'p2', 'p3'],
    });
    await waitFor(() =>
      expect(within(sheet).getByRole('button', { name: 'Move photo 2 later' })).toHaveFocus(),
    );
    expect(within(sheet).getByRole('status')).toHaveTextContent('Photo moved to 2 of 3');

    await user.click(within(sheet).getByRole('button', { name: 'Move photo 2 earlier' }));
    await waitFor(() => expect(order(mock.state)).toEqual(['p1', 'p2', 'p3']));
  });

  it('a photo dragged onto another takes its place', async () => {
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? '',
      get types() {
        return [...data.keys()];
      },
      effectAllowed: 'all',
      dropEffect: 'none',
    };
    const [first, , third] = rows(sheet) as [HTMLElement, HTMLElement, HTMLElement];
    fireEvent.dragStart(third, { dataTransfer });
    const over = createEvent.dragOver(first, { dataTransfer });
    fireEvent(first, over);
    expect(over.defaultPrevented).toBe(true);
    fireEvent.drop(first, { dataTransfer });
    await waitFor(() => expect(order(mock.state)).toEqual(['p3', 'p1', 'p2']));
  });

  it('Remove asks first, in the app’s dialog, then takes the photo off', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Remove photo 2' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove this photo?' });
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(mock.lastCall('DELETE', p.attachment('p2'))).toBeDefined());
    await waitFor(() => expect(rows(sheet)).toHaveLength(2));
    expect(order(mock.state)).toEqual(['p1', 'p3']);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('after a removal the focus goes to the Remove now in its place, else the one before, else Done', async () => {
    const { user } = await render();
    const sheet = await openSheet(user);
    const removeAt = async (n: number) => {
      await user.click(within(sheet).getByRole('button', { name: `Remove photo ${n}` }));
      const ask = await screen.findByRole('alertdialog', { name: 'Remove this photo?' });
      await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    };
    // The middle one: photo 3 moves up to 2, and its Remove has the focus.
    await removeAt(2);
    await waitFor(() => expect(rows(sheet)).toHaveLength(2));
    await waitFor(() =>
      expect(within(sheet).getByRole('button', { name: 'Remove photo 2' })).toHaveFocus(),
    );
    // The last one: nothing takes its place, so the one before it.
    await removeAt(2);
    await waitFor(() => expect(rows(sheet)).toHaveLength(1));
    await waitFor(() =>
      expect(within(sheet).getByRole('button', { name: 'Remove photo 1' })).toHaveFocus(),
    );
  });

  it('a member who can remove none of the others lands on Done after removing their own', async () => {
    const state = withPhotos('member');
    const tv = state.inventory.things.find((t) => t.id === TV);
    if (tv) tv.photos = [photo('p1', 'Alfred'), photo('p2'), photo('p3', 'Alfred')];
    const { user } = await render(state);
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Remove photo 2' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove this photo?' });
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(rows(sheet)).toHaveLength(2));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Done' })).toHaveFocus());
  });

  it('names a thing without a name Untitled, in the sheet and in the question', async () => {
    const state = withPhotos();
    const tv = state.inventory.things.find((t) => t.id === TV);
    if (tv) tv.name = null;
    const { user } = await render(state);
    const sheet = await openSheet(user);
    expect(sheet).toHaveAccessibleName(/Photos of \u2068?Untitled/);
    await user.click(within(sheet).getByRole('button', { name: 'Remove photo 1' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove this photo?' });
    expect(within(ask).getByText(/It comes off \u2068?Untitled/)).toBeInTheDocument();
  });

  it('a member removes only their own photos, and still orders them all', async () => {
    const state = withPhotos('member');
    const tv = state.inventory.things.find((t) => t.id === TV);
    if (tv) tv.photos[1] = photo('p2', 'Alfred');
    const { user } = await render(state);
    const sheet = await openSheet(user);
    expect(within(sheet).getByRole('button', { name: 'Remove photo 1' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Remove photo 2' })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Make cover, photo 2' })).toBeEnabled();
  });

  it('a move from an order that changed since is refused, and the sheet shows the current one', async () => {
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    // Someone else made photo 3 the cover meanwhile.
    const tv = mock.state.inventory.things.find((t) => t.id === TV);
    if (tv) tv.photos = [tv.photos[2], tv.photos[0], tv.photos[1]] as AttachmentView[];
    await user.click(within(sheet).getByRole('button', { name: 'Move photo 1 later' }));
    await waitFor(() => expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))).toBeDefined());
    expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))?.body).toEqual({
      order: ['p2', 'p1', 'p3'],
      expected: ['p1', 'p2', 'p3'],
    });
    expect(order(mock.state)).toEqual(['p3', 'p1', 'p2']);
    await screen.findByText(
      'That conflicts with a change someone else made. Reload and try again.',
    );
    // Reloaded: the next move is made from the current order, and goes through.
    await user.click(within(sheet).getByRole('button', { name: 'Move photo 1 later' }));
    await waitFor(() => expect(order(mock.state)).toEqual(['p1', 'p3', 'p2']));
    expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))?.body).toMatchObject({
      expected: ['p3', 'p1', 'p2'],
    });
  });

  it('a photo added since goes after the ones the sheet shows, and a move still goes through', async () => {
    const { user, mock } = await render();
    const sheet = await openSheet(user);
    // Someone else added a photo meanwhile: it goes last, after the order the sheet was made from.
    const tv = mock.state.inventory.things.find((t) => t.id === TV);
    tv?.photos.push(photo('p4'));
    await user.click(within(sheet).getByRole('button', { name: 'Move photo 1 later' }));
    await waitFor(() => expect(order(mock.state)).toEqual(['p2', 'p1', 'p3', 'p4']));
    expect(mock.lastCall('PUT', p.thingPhotoOrder(TV))?.body).toEqual({
      order: ['p2', 'p1', 'p3'],
      expected: ['p1', 'p2', 'p3'],
    });
  });

  it('offers no Make cover for a photo without a preview, and marks the first one with one', async () => {
    const state = withPhotos();
    const tv = state.inventory.things.find((t) => t.id === TV);
    const heic = photo('p1');
    if (heic.file) heic.file = { ...heic.file, thumbUrl: null, displayUrl: null };
    if (tv) tv.photos[0] = heic;
    const { user } = await render(state);
    const sheet = await openSheet(user);
    const [first, second] = rows(sheet) as [HTMLElement, HTMLElement];
    expect(within(first).queryByText('Cover')).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Make cover, photo 1' })).toBeNull();
    expect(within(second).getByText('Cover')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Make cover, photo 3' })).toBeEnabled();
  });

  it('a viewer gets no Edit photos', async () => {
    await render(withPhotos('viewer'));
    await screen.findByRole('button', { name: 'Photo 1 of 3' });
    expect(screen.queryByRole('button', { name: 'Edit photos' })).toBeNull();
  });

  // #435: a box's room photo still under review is never offered as the cover.
  it('offers no Make cover for a room photo still under review', async () => {
    const state = withPhotos();
    const tv = state.inventory.things.find((x) => x.id === TV);
    const p2 = tv?.photos[1];
    if (!p2) throw new Error('fixture');
    p2.inReview = true;
    const { user } = await render(state);
    const sheet = await openSheet(user);
    expect(within(sheet).queryByRole('button', { name: 'Make cover, photo 2' })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Make cover, photo 3' })).toBeInTheDocument();
  });
});
