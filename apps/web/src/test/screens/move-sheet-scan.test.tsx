/**
 * The move sheet (#575): each picker's clear (×) empties it, focuses it and opens its list, and
 * clearing the location clears the place too; "Scan a label" reads a place's or a box's label into
 * the target, and anything else (a thing that holds nothing, a label in another location than the
 * one chosen, a code not in your Kept) says why and leaves the fields as they were. With the
 * location cleared, a scan fills the location too. The camera and the decoder are stubs: a code is
 * handed to the scan loop as if the camera had read it.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import type { Detected } from '@/camera/label-recogniser';
import { pickFromScan } from '@/components/things/move-scan';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 20_000 });

const feed = vi.hoisted(() => ({ current: null as ((found: Detected[]) => void) | null }));
vi.mock('@/camera/scanner', async (actual) => ({
  ...(await actual<typeof import('@/camera/scanner')>()),
  appDetect: () => async () => [],
  startScanLoop: (_video: unknown, _detect: unknown, onRead: (found: Detected[]) => void) => {
    feed.current = onRead;
    return () => {
      if (feed.current === onRead) feed.current = null;
    };
  },
}));
vi.mock('@/camera/session', async (actual) => ({
  ...(await actual<typeof import('@/camera/session')>()),
  cameraEnv: () => ({
    secure: true,
    media: { getUserMedia: async () => ({ getTracks: () => [] }) as unknown as MediaStream },
  }),
}));

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
});
afterEach(() => {
  feed.current = null;
});

const T = INV_IDS.thing;
const P = INV_IDS.place;
/** The Tool wall, in the Garage, given a label for these tests. */
const TOOL_WALL = 'T00XW4';

function withToolWallLabel(): MockState {
  const s = ownerScenario();
  const wall = s.inventory.places.find((x) => x.id === P.toolWall);
  if (!wall) throw new Error('no Tool wall in the fixtures');
  wall.shortCode = TOOL_WALL;
  return s;
}

/** The TV's move sheet (the TV is in Home's Living room). */
async function openMove(state: MockState = withToolWallLabel()) {
  const app = await renderApp(`/t/${T.tv}`, { state });
  await findHeading(/TV/);
  await app.user.click(screen.getByRole('button', { name: 'Actions' }));
  await app.user.click(await screen.findByRole('menuitem', { name: 'Move' }));
  const dialog = await screen.findByRole('dialog', { name: /^Move/ });
  // `hidden`: an open list hides the rest of the sheet from the accessibility tree.
  const place = () =>
    within(dialog).getByRole('combobox', { name: 'Room, spot or box', hidden: true });
  const location = () => within(dialog).getByRole('combobox', { name: 'Location', hidden: true });
  await waitFor(() => expect(place()).toHaveValue('Living room'));
  return { ...app, dialog, place, location };
}

/** The camera reads a Kept label. */
async function read(code: string) {
  await waitFor(() => expect(feed.current).not.toBeNull());
  act(() => feed.current?.([{ rawValue: `https://kept.example/l/${code}`, format: 'qr_code' }]));
}

describe('the clear buttons', () => {
  it('× in Room, spot or box empties it, keeps the focus there and opens the list', async () => {
    const { user, dialog, place } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Clear the place' }));
    await waitFor(() => expect(place()).toHaveValue(''));
    expect(place()).toHaveFocus();
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Move here', hidden: true })).toBeDisabled();
    await user.keyboard('Offi');
    await user.click(await screen.findByRole('option', { name: /Office/ }));
    await waitFor(() => expect(place()).toHaveValue('Office'));
    expect(within(dialog).getByRole('button', { name: 'Move here' })).toBeEnabled();
  });

  it('× in Location empties it and the place below it', async () => {
    const { user, dialog, place, location } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Clear the location' }));
    await waitFor(() => expect(location()).toHaveValue(''));
    expect(place()).toHaveValue('');
    expect(location()).toHaveFocus();
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
  });
});

describe('Scan a label', () => {
  it('a place’s label fills the target, and Move here moves it there', async () => {
    const { user, dialog, place, mock } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Scan a label' }));
    await read('R00M4K');
    await waitFor(() => expect(place()).toHaveValue('Office'));
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.move)?.body).toMatchObject({
        thingIds: [T.tv],
        to: { placeId: P.office },
      }),
    );
  });

  it('a box’s label puts it into the box', async () => {
    const { user, dialog, place } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Scan a label' }));
    await read('B0X3AA');
    await waitFor(() => expect(place()).toHaveValue('Box 3'));
  });

  it('a thing that holds nothing says so and changes nothing', async () => {
    const { user, dialog, place } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Scan a label' }));
    await read('PH0N3S');
    expect(
      await within(dialog).findByText("That's a thing, not a place or a box."),
    ).toBeInTheDocument();
    expect(place()).toHaveValue('Living room');
  });

  it('a label in another location says so; with the location cleared it fills both', async () => {
    const { user, dialog, place, location } = await openMove();
    await user.click(within(dialog).getByRole('button', { name: 'Scan a label' }));
    await read(TOOL_WALL);
    expect(
      await within(dialog).findByText(
        'That label is in another location. Choose that location first, or clear Location.',
      ),
    ).toBeInTheDocument();
    expect(place()).toHaveValue('Living room');
    expect(location()).toHaveValue('Home');

    // A new scanner: the one still open ignores the same label read again straight away.
    await user.click(within(dialog).getByRole('button', { name: 'Stop scanning' }));
    await user.click(within(dialog).getByRole('button', { name: 'Clear the location' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Scan a label' }));
    await read(TOOL_WALL);
    await waitFor(() => expect(location()).toHaveValue('Garage'));
    await waitFor(() => expect(place()).toHaveValue('Tool wall'));
  });
});

describe('pickFromScan', () => {
  const base = { chosen: 'home', writable: ['home', 'garage'], moving: 'tv' };
  it('a place or a box in the chosen location is the target', () => {
    expect(pickFromScan({ kind: 'place', id: 'office', locationId: 'home' }, base)).toEqual({
      ok: true,
      locationId: 'home',
      target: { placeId: 'office' },
    });
    expect(
      pickFromScan(
        { kind: 'thing', id: 'box', locationId: 'home', isContainer: true, within: [] },
        base,
      ),
    ).toEqual({ ok: true, locationId: 'home', target: { containerId: 'box' } });
  });
  it('says why for anything else', () => {
    const thing = { kind: 'thing' as const, locationId: 'home', within: [] as string[] };
    expect(pickFromScan({ ...thing, id: 'phone', isContainer: false }, base)).toMatchObject({
      why: 'not-a-holder',
    });
    expect(pickFromScan({ ...thing, id: 'tv', isContainer: true }, base)).toMatchObject({
      why: 'itself',
    });
    expect(
      pickFromScan({ ...thing, id: 'inner', isContainer: true, within: ['tv'] }, base),
    ).toMatchObject({ why: 'itself' });
    expect(pickFromScan({ kind: 'place', id: 'wall', locationId: 'garage' }, base)).toMatchObject({
      why: 'other-location',
    });
    expect(
      pickFromScan({ kind: 'place', id: 'x', locationId: 'family' }, { ...base, chosen: '' }),
    ).toMatchObject({ why: 'not-allowed' });
    expect(pickFromScan(null, base)).toMatchObject({ why: 'unknown' });
  });
  it('with the location cleared, a place in any location you may move to fills both', () => {
    expect(
      pickFromScan({ kind: 'place', id: 'wall', locationId: 'garage' }, { ...base, chosen: '' }),
    ).toMatchObject({ ok: true, locationId: 'garage' });
  });
});
