/**
 * Dropping photos and files onto a thing's page (#504): while files are dragged over it the page
 * shows where they go; a photo dropped goes to the thing's photos and any other file to its
 * Paperwork, through the same upload as Add a photo and Add a file, with the same errors. A
 * viewer can't add, so a drag shows them nothing and a drop adds nothing. A drag that carries no
 * files (text, a thing being moved) is left alone, and so is one that started on the page itself
 * (a photo dragged off the carousel). While a sheet is open a drop belongs to the sheet, never
 * to the thing: the purchase sheet's receipt must not land in the thing's Paperwork.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { MockReply } from '@/api/mock/server';
import { splitDropped } from '@/components/things/drop-files';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 15_000 });

const WHERE = 'Photos go to its photos, other files to Paperwork.';
/** The drop target, by the line that says where things go. */
const target = () => screen.queryByText(WHERE);

const jpeg = (name = 'tv.jpg', bytes = [0xff, 0xd8, 0xff, 0xe0, 1]) =>
  new File([new Uint8Array(bytes)], name, { type: 'image/jpeg' });
const pdf = (name = 'Insurance 2026.pdf') =>
  new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 2])], name, { type: 'application/pdf' });

/** What the browser hands a page for a drag of files from the desktop. */
const filesDrag = (files: File[]) => ({ types: ['Files'], files, dropEffect: 'none' });

function drop(files: File[], on: Element = document.body) {
  const dataTransfer = filesDrag(files);
  fireEvent.dragEnter(on, { dataTransfer });
  fireEvent.dragOver(on, { dataTransfer });
  fireEvent.drop(on, { dataTransfer });
}

const attached = (mock: Awaited<ReturnType<typeof renderApp>>['mock']) =>
  mock.calls
    .filter((c) => c.method === 'POST' && c.path === p.attachments)
    .map((c) => c.body as { role: string; name?: string; subject: unknown });

const openTv = async (state = ownerScenario()) => {
  const r = await renderApp(`/t/${INV_IDS.thing.tv}`, { state });
  await findHeading('Samsung TV, 55″');
  return r;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dropping onto a thing', () => {
  it('dragging files over the page shows where they go, and leaving hides it', async () => {
    await openTv();
    expect(target()).toBeNull();
    const dataTransfer = filesDrag([jpeg()]);
    fireEvent.dragEnter(document.body, { dataTransfer });
    const where = await screen.findByText(WHERE);
    expect(where.previousElementSibling?.textContent).toBe('Drop to add to Samsung TV, 55″');
    fireEvent.dragLeave(document.body, { dataTransfer });
    await waitFor(() => expect(target()).toBeNull());
  });

  it('a dropped photo goes to its photos, like Add a photo', async () => {
    const { mock } = await openTv();
    drop([jpeg()], screen.getByRole('heading', { name: 'Samsung TV, 55″' }));
    await waitFor(() => expect(attached(mock)).toHaveLength(1));
    expect(attached(mock)[0]).toMatchObject({
      role: 'photo',
      subject: { thingId: INV_IDS.thing.tv },
    });
    expect(attached(mock)[0]?.name).toBeUndefined();
    expect(await screen.findByRole('img', { name: 'Photo 1 of 1' })).toBeInTheDocument();
    expect(await screen.findByText('1 photo added')).toBeInTheDocument();
    expect(target()).toBeNull();
  });

  it('a dropped PDF goes to Paperwork with its own name, like Add a file', async () => {
    const { mock } = await openTv();
    drop([pdf()]);
    await waitFor(() => expect(attached(mock)).toHaveLength(1));
    expect(attached(mock)[0]).toMatchObject({
      role: 'document',
      name: 'Insurance 2026',
      subject: { thingId: INV_IDS.thing.tv },
    });
    expect(await screen.findByText('1 file added to Paperwork')).toBeInTheDocument();
    expect(await screen.findByText('Insurance 2026')).toBeInTheDocument();
  });

  it('photos and files dropped together each go to their own place', async () => {
    const { mock } = await openTv();
    drop([pdf('Manual.pdf'), jpeg('front.jpg'), jpeg('back.jpg', [0xff, 0xd8, 9, 9])]);
    await waitFor(() => expect(attached(mock)).toHaveLength(3));
    expect(attached(mock).map((a) => a.role)).toEqual(['photo', 'photo', 'document']);
    expect(await screen.findByText('2 photos added')).toBeInTheDocument();
    expect(screen.getByText('1 file added to Paperwork')).toBeInTheDocument();
  });

  it('a file the server refuses says so, as the buttons do', async () => {
    await renderApp(`/t/${INV_IDS.thing.tv}`, {
      setup: (m) =>
        m.on(
          'PUT',
          p.file(':id'),
          () => new MockReply(413, { error: 'Too big.', code: 'payload_too_large' }),
        ),
    });
    await findHeading('Samsung TV, 55″');
    drop([jpeg('huge.jpg')]);
    expect(await screen.findByText("Couldn't upload huge.jpg")).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ (photos?|files?) added/)).toBeNull();
  });

  it('a viewer sees no drop target and a drop adds nothing', async () => {
    const s = ownerScenario();
    const home = s.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'viewer';
    const { mock } = await openTv(s);
    fireEvent.dragEnter(document.body, { dataTransfer: filesDrag([jpeg()]) });
    expect(target()).toBeNull();
    drop([jpeg()]);
    await new Promise((r) => setTimeout(r, 50));
    expect(mock.calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(attached(mock)).toHaveLength(0);
  });

  it('a drag without files (text, a thing being moved) is left alone', async () => {
    const { mock } = await openTv();
    const dataTransfer = { types: ['text/plain'], files: [], dropEffect: 'none' };
    fireEvent.dragEnter(document.body, { dataTransfer });
    expect(target()).toBeNull();
    fireEvent.drop(document.body, { dataTransfer });
    await new Promise((r) => setTimeout(r, 50));
    expect(mock.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('while a sheet is open there is no drop target, and a drop adds nothing to the thing', async () => {
    const { user, mock } = await openTv();
    const section = (await screen.findByRole('heading', { name: 'Purchase', level: 2 })).closest(
      'section',
    ) as HTMLElement;
    await user.click(within(section).getByRole('button', { name: 'Edit the purchase' }));
    const sheet = await screen.findByRole('dialog', { name: /^Purchase of/ });
    const dataTransfer = filesDrag([pdf('Receipt.pdf')]);
    fireEvent.dragEnter(sheet, { dataTransfer });
    expect(target()).toBeNull();
    fireEvent.dragOver(sheet, { dataTransfer });
    // Still taken from the browser, so it doesn't open the file in place of the app.
    expect(fireEvent.drop(sheet, { dataTransfer })).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(mock.calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(attached(mock)).toHaveLength(0);
  });

  it('a drag that starts on the page (a photo off the carousel) is not uploaded', async () => {
    const { mock } = await openTv();
    const heading = screen.getByRole('heading', { name: 'Samsung TV, 55″' });
    fireEvent.dragStart(heading, { dataTransfer: filesDrag([jpeg()]) });
    fireEvent.dragEnter(document.body, { dataTransfer: filesDrag([jpeg()]) });
    expect(target()).toBeNull();
    drop([jpeg()]);
    await new Promise((r) => setTimeout(r, 50));
    expect(mock.calls.some((c) => c.method === 'PUT')).toBe(false);
    // Once that drag ends, files from outside drop as before.
    fireEvent.dragEnd(heading, { dataTransfer: filesDrag([]) });
    drop([pdf()]);
    await waitFor(() => expect(attached(mock)).toHaveLength(1));
  });
});

describe('what a drop is split into', () => {
  it('images are photos and the rest files; a HEIC the browser gave no type is a photo', () => {
    const bare = (name: string) => new File([new Uint8Array([1])], name, { type: '' });
    const { photos, others } = splitDropped([
      jpeg('a.jpg'),
      pdf('b.pdf'),
      bare('IMG_0001.HEIC'),
      bare('IMG_0002.heif'),
      bare('notes'),
      new File([new Uint8Array([1])], 'c.mp4', { type: 'video/mp4' }),
    ]);
    expect(photos.map((f) => [f.name, f.type])).toEqual([
      ['a.jpg', 'image/jpeg'],
      ['IMG_0001.HEIC', 'image/heic'],
      ['IMG_0002.heif', 'image/heif'],
    ]);
    expect(others.map((f) => f.name)).toEqual(['b.pdf', 'notes', 'c.mp4']);
  });
});
