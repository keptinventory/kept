/**
 * Thing detail: header, layout, the action menu by keyboard, the viewer and module-off
 * variants, Arabic right to left, secrets, the create sheet, lifecycle, split, re-type, links and
 * meters. Conflicts are in conflict.test.tsx; uploads in upload.test.tsx.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { MockReply } from '@/api/mock/server';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const T = INV_IDS.thing;

/** From `md` up the screen uses tabs; jsdom has no matchMedia, so a test opts in. */
function desktop() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width: 768px'),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

function withHome(patch: (home: MockState['locations'][number]) => void): MockState {
  const s = ownerScenario();
  const home = s.locations.find((l) => l.id === IDS.home);
  if (!home) throw new Error('fixture');
  patch(home);
  return s;
}

type Calls = { calls: { method: string; path: string }[] };
const postIndex = (mock: Calls, path: string) =>
  mock.calls.findIndex((c) => c.method === 'POST' && c.path === path);
/** GETs of a thing's own addresses (its page, history, attachments…) after the call at `from`. */
const asksAgain = (mock: Calls, id: string, from: number) =>
  mock.calls
    .slice(from + 1)
    .filter(
      (c) => c.method === 'GET' && (c.path === p.thing(id) || c.path.startsWith(`${p.thing(id)}/`)),
    )
    .map((c) => c.path);

/** user-event installs its own clipboard; read what was written there. */
const copied = () => navigator.clipboard.readText();

describe('header and layout', () => {
  it('shows the name, the ID chip, the path, the type and the purchase with its price', async () => {
    await renderApp(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    const chip = screen.getByRole('img', { name: '5MT0QD' });
    expect(chip).toHaveAttribute('dir', 'ltr');
    // The TV is in repair: its place is where it usually is.
    const path = screen.getByRole('navigation', { name: 'Where it usually is' });
    expect(within(path).getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(within(path).getByRole('link', { name: 'Living room' })).toHaveAttribute(
      'href',
      `/p/${INV_IDS.place.livingRoom}`,
    );
    expect(screen.getAllByText('TV / display').length).toBeGreaterThan(0);
    expect(screen.getByText('B.TECH')).toBeInTheDocument();
    expect(screen.getByText('EGP 28,999.00')).toBeInTheDocument();
  });

  it('an ended thing shows its lifecycle as a pill and its end details', async () => {
    await renderApp(`/t/${T.kettle}`);
    await findHeading('Old kettle');
    expect(screen.getAllByText('Given away').length).toBeGreaterThan(0);
    expect(screen.getByText('Alfred')).toBeInTheDocument();
  });

  it('a container opens on its Contents (phone: sections with anchored chips)', async () => {
    await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    const chips = screen.getByRole('navigation', { name: 'Sections' });
    const links = within(chips)
      .getAllByRole('link')
      .map((a) => a.textContent);
    expect(links[0]).toBe('Contents');
    expect(links).toContain('Details');
    expect(await screen.findByText('HDMI cable, 2 m')).toBeInTheDocument();
  });

  it('on desktop the sections are tabs, and the tab is in the URL', async () => {
    desktop();
    const { user, router } = await renderApp(`/t/${T.tv}?tab=links`);
    await findHeading('Samsung TV, 55″');
    expect(screen.getByRole('tab', { name: 'Links' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('No links yet')).toBeInTheDocument();
    // Arrow keys move between tabs and the URL follows.
    await user.click(screen.getByRole('tab', { name: 'Links' }));
    await user.keyboard('{ArrowLeft}');
    // Step 4 put Claims before Links.
    await waitFor(() =>
      expect((router.state.location.search as { tab?: string }).tab).toBe('claims'),
    );
    expect(screen.getByRole('tab', { name: 'Claims, 1' })).toHaveAttribute('aria-selected', 'true');
  });

  it('a metered thing gets a Meters section with the needs-review reading', async () => {
    const { user, mock } = await renderApp(`/t/${T.car}`);
    await findHeading('Toyota Corolla');
    expect(await screen.findByText('1 to review')).toBeInTheDocument();
    expect(await screen.findByText('Lower than the reading before it')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() =>
      expect(mock.calls.some((c) => c.method === 'POST' && c.path.endsWith('/accept'))).toBe(true),
    );
  });

  it('any reading of yours can be corrected, the first one included (#859)', async () => {
    const { user, mock } = await renderApp(`/t/${T.car}`);
    await findHeading('Toyota Corolla');
    await user.click(await screen.findByRole('button', { name: 'Edit 51,200 km' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit the reading' }));
    const value = dialog.getByLabelText('Reading (km)');
    expect(value).toHaveValue('51200');
    await user.clear(value);
    await user.type(value, '51000');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    const first = mock.state.inventory.readings[INV_IDS.meter.carOdometer]?.[0];
    await waitFor(() => expect(first?.value).toBe('51000'));
    expect(await screen.findByRole('button', { name: 'Edit 51,000 km' })).toBeInTheDocument();
  });

  it('a reading’s note alone never checks its value again, and a value to review says so (#859)', async () => {
    const { user, mock } = await renderApp(`/t/${T.car}`);
    await findHeading('Toyota Corolla');
    const open = async () => {
      await user.click(await screen.findByRole('button', { name: 'Edit 52,340 km' }));
      return within(await screen.findByRole('dialog', { name: 'Edit the reading' }));
    };
    const sent = () => mock.calls.filter((c) => c.method === 'PATCH').map((c) => c.body);
    const gone = () =>
      waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit the reading' })).toBeNull());

    await user.click((await open()).getByRole('button', { name: 'Save' }));
    await gone();
    expect(sent()).toEqual([]);

    let dialog = await open();
    await user.type(dialog.getByLabelText('Note (optional)'), 'At the garage');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await gone();
    expect(sent()).toEqual([{ note: 'At the garage' }]);
    expect(await screen.findByText('Reading updated')).toBeInTheDocument();

    dialog = await open();
    await user.clear(dialog.getByLabelText('Reading (km)'));
    await user.type(dialog.getByLabelText('Reading (km)'), '5000');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await gone();
    expect(sent()[1]).toEqual({ value: '5000' });
    expect(await screen.findByText('Saved for review')).toBeInTheDocument();
    expect(await screen.findByText('2 to review')).toBeInTheDocument();
  });

  it('Save checks a reading in review again, changed or not (#859)', async () => {
    const { user, mock } = await renderApp(`/t/${T.car}`);
    await findHeading('Toyota Corolla');
    await screen.findByText('1 to review');
    const row = screen.getByRole('button', { name: 'Keep' }).parentElement as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit the reading' }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
        { value: '5234' },
      ]),
    );
  });

  it('a link to a section opens its tab on a wide screen, and the address says the tab (#864)', async () => {
    desktop();
    for (const typed of [T.drill, '2HX9RB']) {
      // The app under test has its own address; the section is read from the browser's.
      window.history.replaceState(null, '', '/#thing-history');
      const { router, user, unmount } = await renderApp(`/t/${typed}#thing-history`);
      expect(await screen.findByRole('tab', { name: 'History', selected: true })).toBeVisible();
      await waitFor(() =>
        expect(router.state.location).toMatchObject({
          pathname: '/t/2HX9RB',
          search: { tab: 'history' },
        }),
      );
      expect(router.history.length).toBe(1);
      await user.click(screen.getByRole('tab', { name: 'Paperwork' }));
      expect(screen.getByRole('tab', { name: 'Paperwork', selected: true })).toBeVisible();
      unmount();
    }
    window.history.replaceState(null, '', '/');
  });

  it('a phone turned to its side and back leaves the page where the reader was (#864)', async () => {
    let wide = false;
    const turned = new Set<() => void>();
    vi.stubGlobal('matchMedia', (q: string) => ({
      get matches() {
        return wide && q.includes('min-width: 768px');
      },
      media: q,
      onchange: null,
      addEventListener: (_: string, run: () => void) => turned.add(run),
      removeEventListener: (_: string, run: () => void) => turned.delete(run),
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    const turn = (to: boolean) =>
      act(() => {
        wide = to;
        for (const run of [...turned]) run();
      });
    const into = vi.fn();
    const own = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      if (this.id.startsWith('thing-')) into(this.id);
    };
    try {
      window.history.replaceState(null, '', '/#thing-history');
      // With a tab in the address too, the section stays in it on a wide screen.
      const { unmount } = await renderApp(`/t/2HX9RB?tab=paperwork#thing-history`);
      await screen.findByRole('navigation', { name: 'Sections' });
      expect(into).toHaveBeenCalledWith('thing-history');
      into.mockReset();
      turn(true);
      expect(screen.getByRole('tab', { name: 'Paperwork', selected: true })).toBeVisible();
      turn(false);
      expect(screen.getByRole('navigation', { name: 'Sections' })).toBeVisible();
      expect(into).not.toHaveBeenCalled();
      unmount();

      // A tapped pill: its tab shows, and the address isn't changed, which would go to the top.
      window.history.replaceState(null, '', '/');
      const { router } = await renderApp('/t/2HX9RB');
      await screen.findByRole('navigation', { name: 'Sections' });
      window.history.replaceState(null, '', '/#thing-history');
      const moved = vi.fn();
      router.subscribe('onBeforeNavigate', moved);
      turn(true);
      expect(screen.getByRole('tab', { name: 'History', selected: true })).toBeVisible();
      turn(false);
      expect(screen.getByRole('navigation', { name: 'Sections' })).toBeVisible();
      expect(moved).not.toHaveBeenCalled();
      expect(router.state.location.search).toEqual({});
      expect(into).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = own;
      window.history.replaceState(null, '', '/');
    }
  });

  it('a member corrects their own readings, not another person’s (#859)', async () => {
    const state = ownerScenario();
    const car = state.inventory.things.find((x) => x.id === T.car);
    const home = state.locations.find((l) => l.id === car?.locationId);
    if (home) home.role = 'member';
    const theirs = state.inventory.readings[INV_IDS.meter.carOdometer]?.[2];
    if (theirs) Object.assign(theirs, { value: '52400', state: 'accepted', reviewReason: null });
    await renderApp(`/t/${T.car}`, { state });
    await findHeading('Toyota Corolla');
    expect(await screen.findByRole('button', { name: 'Edit 52,340 km' })).toBeInTheDocument();
    expect(screen.getAllByText('52,400 km').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Edit 52,400 km' })).toBeNull();
  });

  it('logs a reading with Eastern Arabic digits', async () => {
    const { user, mock } = await renderApp(`/t/${T.car}`);
    await findHeading('Toyota Corolla');
    await user.click(screen.getByRole('button', { name: 'Log a reading' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reading (km)'), '٥٣٠٠٠');
    await user.click(within(dialog).getByRole('button', { name: 'Save reading' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.meterReadings(INV_IDS.meter.carOdometer))?.body).toMatchObject(
        { value: '53000' },
      ),
    );
  });
});

describe('the action menu', () => {
  it('opens from the keyboard and runs Mark seen', async () => {
    const { user, mock } = await renderApp(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    screen.getByRole('button', { name: 'Actions' }).focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Actions' });
    const items = within(menu)
      .getAllByRole('menuitem')
      .map((m) => m.textContent);
    expect(items).toEqual(
      expect.arrayContaining([
        'Move',
        'Duplicate',
        'Mark seen',
        'Not here',
        'Re-type',
        'Move to Trash',
      ]),
    );
    // Split doesn't apply at quantity 1, and the TV isn't a container.
    expect(items).not.toContain('Split');
    expect(items).not.toContain('Convert to a room or spot');
    // Focus starts on the first item; arrow down to Mark seen.
    expect(document.activeElement).toHaveTextContent('Move');
    for (let i = 0; i < items.indexOf('Mark seen'); i++) await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveTextContent('Mark seen');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(mock.lastCall('POST', p.thingSeen(T.tv))).toBeDefined());
    expect(await screen.findByText('Marked as seen')).toBeInTheDocument();
  });

  it('Split shows at quantity 3 and takes some off', async () => {
    const { user, mock } = await renderApp(`/t/${T.hdmiCable}`);
    await findHeading('HDMI cable, 2 m');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Split' }));
    const dialog = await screen.findByRole('dialog', { name: 'Split HDMI cable, 2 m' });
    const count = within(dialog).getByLabelText('How many to take off');
    await user.clear(count);
    await user.type(count, '3');
    await user.click(within(dialog).getByRole('button', { name: 'Split' }));
    expect(await within(dialog).findByText('Between 1 and 2.')).toBeInTheDocument();
    await user.clear(count);
    await user.type(count, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Split' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingSplit(T.hdmiCable))?.body).toMatchObject({ quantity: 2 }),
    );
  });

  it('Change lifecycle records how it ended', async () => {
    const { user, mock } = await renderApp(`/t/${T.drill}`);
    await findHeading('Bosch drill, 18 V');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Change lifecycle…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change lifecycle' });
    const box = within(dialog).getByRole('combobox', { name: 'What happened to it' });
    await user.clear(box);
    await user.type(box, 'Given');
    await user.click(await screen.findByRole('option', { name: 'Given away' }));
    await user.type(within(dialog).getByLabelText('Given to'), 'Louis');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingLifecycle(T.drill))).toMatchObject({
        body: { lifecycle: 'given_away', endedTo: 'Louis' },
        headers: { 'if-match': '1' },
      }),
    );
  });

  // 00:30 on the 5th in Cairo, the location's zone, and still the 4th in UTC (#417).
  describe('just after midnight where the location is', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('a lifecycle change defaults to that day', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T22:30:00Z') });
      const { user, mock } = await renderApp(`/t/${T.drill}`);
      await findHeading('Bosch drill, 18 V');
      await user.click(screen.getByRole('button', { name: 'Actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Change lifecycle…' }));
      const dialog = await screen.findByRole('dialog', { name: 'Change lifecycle' });
      const box = within(dialog).getByRole('combobox', { name: 'What happened to it' });
      await user.clear(box);
      await user.type(box, 'Given');
      await user.click(await screen.findByRole('option', { name: 'Given away' }));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(mock.lastCall('POST', p.thingLifecycle(T.drill))?.body).toMatchObject({
          endedOn: '2026-11-05',
        }),
      );
    });

    it('a new thing with a price is bought that day', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T22:30:00Z') });
      const { user, mock } = await renderApp(`/t/${T.cableBox}`);
      await findHeading('Cable box');
      await user.click(screen.getByRole('button', { name: 'Add a thing' }));
      const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
      await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
      await user.type(within(dialog).getByRole('combobox', { name: 'Type' }), 'Cable');
      await user.click(await screen.findByRole('option', { name: /^Cable/ }));
      await user.type(within(dialog).getByLabelText('Price'), '100');
      await user.click(within(dialog).getByRole('button', { name: 'Add' }));
      await waitFor(() =>
        expect(mock.lastCall('POST', p.things)?.body).toMatchObject({
          purchase: { purchasedOn: '2026-11-05' },
        }),
      );
    });
  });

  it('Archive puts it away in one tap, with Undo; the Archived badge has Unarchive', async () => {
    const { user, mock } = await renderApp(`/t/${T.drill}`);
    await findHeading('Bosch drill, 18 V');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingLifecycle(T.drill))).toMatchObject({
        body: { lifecycle: 'archived' },
        headers: { 'if-match': '1' },
      }),
    );
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();
    // The header's badge says Archived, beside its one-tap way back.
    expect((await screen.findAllByText('Archived')).length).toBeGreaterThan(0);
    await user.click(await screen.findByRole('button', { name: 'Unarchive' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingLifecycle(T.drill))?.body).toEqual({
        lifecycle: 'in_use',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Unarchive' })).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Archive' })).toBeInTheDocument();
  });

  it('Re-type names the values that will be archived', async () => {
    const { user, mock } = await renderApp(`/t/${T.drill}`);
    await findHeading('Bosch drill, 18 V');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Re-type' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change the type' });
    await user.type(within(dialog).getByRole('combobox', { name: 'New type' }), 'Charg');
    await user.click(await screen.findByRole('option', { name: /^Charger/ }));
    expect(await within(dialog).findByText('These values will be archived')).toBeInTheDocument();
    expect(within(dialog).getByText('Voltage, Battery platform')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Change type' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingRetype(T.drill))?.body).toEqual({
        typeId: INV_IDS.type.charger,
      }),
    );
    expect(await screen.findByText('Archived fields, 2')).toBeInTheDocument();
  });

  it('trashing a box with things inside asks what happens to them', async () => {
    const { user, mock, router } = await renderApp(`/t/${T.box3}`);
    await findHeading('Box 3');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Box 3 has things in it' });
    await user.click(within(dialog).getByRole('button', { name: /Move them to Hallway closet/ }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingTrash(T.box3))?.body).toEqual({
        contents: 'move',
        moveTo: { placeId: INV_IDS.place.hallwayCloset },
      }),
    );
    await waitFor(() => expect(pathOf(router)).toBe(`/p/${INV_IDS.place.hallwayCloset}`));
  });

  it('Convert to a room or spot opens the place at once, without asking for the box again', async () => {
    const { user, mock, router } = await renderApp(`/t/${T.box3}`);
    await findHeading('Box 3');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Convert to a room or spot' }));
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Turn Box 3 into a room or spot?',
    });
    await user.click(within(confirm).getByRole('button', { name: 'Convert' }));
    // The place keeps the box's id and ID: its page, at that ID.
    await waitFor(() => expect(pathOf(router)).toBe('/p/B0X3AA'));
    await findHeading('Box 3');
    // The box is gone (its id is the place's now): asked for again it answers 404, and the page
    // said "Couldn't load this" until the place opened (#336).
    const at = postIndex(mock, p.thingConvertToPlace(T.box3));
    expect(at).toBeGreaterThan(-1);
    expect(asksAgain(mock, T.box3, at)).toEqual([]);
    expect(screen.queryByText("Couldn't load this")).not.toBeInTheDocument();
  });

  it('Move to Trash goes back to where it was, without asking for the thing again', async () => {
    const { user, mock, router } = await renderApp(`/t/${T.drill}`);
    await findHeading('Bosch drill, 18 V');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Move Bosch drill, 18 V to Trash?',
    });
    await user.click(within(confirm).getByRole('button', { name: 'Move to Trash' }));
    await waitFor(() => expect(pathOf(router)).toMatch(/^\/p\//));
    const at = postIndex(mock, p.thingTrash(T.drill));
    expect(at).toBeGreaterThan(-1);
    expect(asksAgain(mock, T.drill, at)).toEqual([]);
    expect(screen.queryByText("Couldn't load this")).not.toBeInTheDocument();
  });

  it('a box trashed with its contents moved out is not asked for again', async () => {
    const { user, mock, router } = await renderApp(`/t/${T.box3}`);
    await findHeading('Box 3');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Box 3 has things in it' });
    await user.click(within(dialog).getByRole('button', { name: /Move them to Hallway closet/ }));
    await waitFor(() => expect(pathOf(router)).toBe(`/p/${INV_IDS.place.hallwayCloset}`));
    const at = postIndex(mock, p.thingTrash(T.box3));
    expect(at).toBeGreaterThan(-1);
    expect(asksAgain(mock, T.box3, at)).toEqual([]);
  });

  it('Move offers the things the server marks as containers, whatever their type', async () => {
    const state = ownerScenario();
    // A phone isn't a container type, but with something inside it the server says it is one.
    const phone = state.inventory.things.find((x) => x.id === T.phone);
    if (!phone) throw new Error('fixture');
    phone.isContainer = true;
    const { user } = await renderApp(`/t/${T.tv}`, { state });
    await findHeading('Samsung TV, 55″');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Room, spot or box' }));
    await user.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(options.some((o) => o.includes('Galaxy S23'))).toBe(true);
    expect(options.some((o) => o.includes('Box 3'))).toBe(true);
    // Not a container, and not offered.
    expect(options.some((o) => o.includes('HDMI cable'))).toBe(false);
  });

  it('Move keeps the place box shut until its places and boxes have loaded', async () => {
    const { user, mock, queryClient } = await renderApp(`/t/${T.hdmiCable}`);
    await findHeading('HDMI cable, 2 m');
    // A cold cache and a held list of boxes, so the sheet opens before the boxes arrive.
    queryClient.removeQueries({
      predicate: (q) => JSON.stringify(q.queryKey).includes('"limit":200'),
    });
    let release = () => {};
    const held = new Promise<void>((ok) => {
      release = ok;
    });
    const real = mock.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://x');
      if (url.pathname === p.things && url.searchParams.get('limit') === '200') await held;
      return real(input, init);
    });
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog');
    const where = within(dialog).getByRole('combobox', { name: 'Room, spot or box' });
    // Typing now would be mixed into the current place when it arrives.
    expect(where).toBeDisabled();
    release();
    await waitFor(() => expect(where).toBeEnabled());
    expect(where).toHaveValue('Cable box');
    await user.clear(where);
    await user.type(where, 'Living');
    expect(await screen.findByRole('option', { name: /^Living room/ })).toBeInTheDocument();
  });

  it('links another thing', async () => {
    const { user, mock } = await renderApp(`/t/${T.phone}`);
    await findHeading('Galaxy S23');
    await user.click(screen.getByRole('button', { name: 'Link a thing' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox', { name: '…this one' }), 'HDMI');
    await user.click(await screen.findByRole('option', { name: /HDMI cable/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Link' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingLinks(T.phone))?.body).toEqual({
        toThingId: T.hdmiCable,
        kind: 'accessory_of',
      }),
    );
    expect(await screen.findByRole('link', { name: 'HDMI cable, 2 m' })).toBeInTheDocument();
  });

  it('offers Undo after linking and after removing a link, as the docs say', async () => {
    const { user, mock } = await renderApp(`/t/${T.phone}`);
    await findHeading('Galaxy S23');
    // The newest toast with this title (an older one may still be on screen).
    const undoIn = async (title: string) => {
      const toasts = await screen.findAllByText(title);
      const region = toasts.at(-1)?.closest('[role="alertdialog"]') as HTMLElement;
      await user.click(within(region).getByRole('button', { name: 'Undo' }));
    };
    const undone = () => mock.calls.filter((c) => /\/audit\/[^/]+\/undo$/.test(c.path)).length;

    await user.click(screen.getByRole('button', { name: 'Link a thing' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox', { name: '…this one' }), 'HDMI');
    await user.click(await screen.findByRole('option', { name: /HDMI cable/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('link', { name: 'HDMI cable, 2 m' })).toBeInTheDocument();
    await undoIn('Linked');
    await waitFor(() => expect(undone()).toBe(1));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'HDMI cable, 2 m' })).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Link a thing' }));
    const again = await screen.findByRole('dialog');
    await user.type(within(again).getByRole('combobox', { name: '…this one' }), 'HDMI');
    await user.click(await screen.findByRole('option', { name: /HDMI cable/ }));
    await user.click(within(again).getByRole('button', { name: 'Link' }));
    await user.click(
      await screen.findByRole('button', { name: 'Remove the link to HDMI cable, 2 m' }),
    );
    await waitFor(() => expect(screen.queryByRole('link', { name: 'HDMI cable, 2 m' })).toBeNull());
    await undoIn('Link removed');
    await waitFor(() => expect(undone()).toBe(2));
    expect(await screen.findByRole('link', { name: 'HDMI cable, 2 m' })).toBeInTheDocument();
  });
});

describe('a viewer’s thing detail', () => {
  const viewer = () =>
    withHome((h) => Object.assign(h, { role: 'viewer', modules: [...h.modules, 'secrets'] }));

  it('gets Copy link only: no action menu, no Edit, no Mark seen', async () => {
    const { user } = await renderApp(`/t/${T.tv}`, { state: viewer() });
    await findHeading('Samsung TV, 55″');
    expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add the first photo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Link a thing' })).toBeNull();
    expect(screen.getByText("You're a viewer here")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    // The short-ID address.
    await waitFor(async () => expect(await copied()).toBe(`${window.location.origin}/t/5MT0QD`));
  });

  it('sees no price and no Reveal', async () => {
    await renderApp(`/t/${T.tv}`, { state: viewer() });
    await findHeading('Samsung TV, 55″');
    expect(screen.queryByText('EGP 28,999.00')).toBeNull();
    expect(screen.getByText('Not shown to viewers here')).toBeInTheDocument();
    expect(screen.getByText('B.TECH')).toBeInTheDocument();
  });

  it('sees a set secret without Reveal', async () => {
    await renderApp(`/t/${T.phone}`, { state: viewer() });
    await findHeading('Galaxy S23');
    const row = screen.getByRole('listitem', { name: 'Linked account or login' });
    expect(within(row).queryByRole('button', { name: 'Reveal' })).toBeNull();
    expect(within(row).getByText("Secret, you can't reveal this one")).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Replace' })).toBeNull();
  });
});

describe('modules off', () => {
  const essentials = () => withHome((h) => Object.assign(h, { preset: 'essentials', modules: [] }));

  it('Money off: the purchase keeps its date and shop but loses the price row', async () => {
    await renderApp(`/t/${T.tv}`, { state: essentials() });
    await findHeading('Samsung TV, 55″');
    expect(screen.getByText('B.TECH')).toBeInTheDocument();
    expect(screen.queryByText('Price')).toBeNull();
    expect(screen.queryByText('EGP 28,999.00')).toBeNull();
  });

  it('Secrets off: a stored secret says "Off in this location", with Turn on for the owner', async () => {
    await renderApp(`/t/${T.safe}`, { state: essentials() });
    await findHeading('Wall safe');
    expect(screen.getByText('Passwords and codes, Off in this location')).toBeInTheDocument();
    // Warranties are off too, and say so the same way.
    expect(screen.getByText('Warranties, Off in this location')).toBeInTheDocument();
    for (const link of screen.getAllByRole('link', { name: 'Turn on' }))
      expect(link).toHaveAttribute('href', `/settings/location/${IDS.home}/track`);
    expect(screen.queryByRole('button', { name: 'Reveal' })).toBeNull();
  });

  it('Labels off: the Label action says so, and its sheet explains', async () => {
    const { user } = await renderApp(`/t/${T.tv}`, { state: essentials() });
    await findHeading('Samsung TV, 55″');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    const label = await screen.findByRole('menuitem', { name: /^Label/ });
    expect(label).toHaveTextContent('Off in this location');
    await user.click(label);
    const dialog = await screen.findByRole('dialog', { name: 'Label' });
    expect(within(dialog).getByText('Labels & QR, Off in this location')).toBeInTheDocument();
  });

  it('a member sees "Ask an admin" instead of Turn on', async () => {
    const s = withHome((h) => Object.assign(h, { role: 'member', modules: [] }));
    await renderApp(`/t/${T.safe}`, { state: s });
    await findHeading('Wall safe');
    expect(
      screen.getAllByText('Ask an admin of this location to turn it on.').length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Turn on' })).toBeNull();
  });
});

describe('secrets', () => {
  const secretsOn = () => withHome((h) => Object.assign(h, { modules: [...h.modules, 'secrets'] }));

  it('Reveal shows the value with "Revealed, logged", then hides it after 30 s', async () => {
    const { user, mock } = await renderApp(`/t/${T.safe}`, {
      state: secretsOn(),
      setup: (m) =>
        m.on('POST', p.thingSecretReveal(':id', ':fieldKey'), () => ({
          value: '17-42-08',
          revealedUntil: new Date(Date.now() + 1200).toISOString(),
        })),
    });
    await findHeading('Wall safe');
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(await screen.findByText('17-42-08')).toBeInTheDocument();
    expect(screen.getByText('Revealed, logged')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(async () => expect(await copied()).toBe('17-42-08'));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.thingSecretCopied(T.safe, 'combination'))).toBeDefined(),
    );
    await waitFor(() => expect(screen.queryByText('17-42-08')).toBeNull(), { timeout: 4000 });
  });

  it('hides a revealed value at once when the tab is hidden', async () => {
    const { user } = await renderApp(`/t/${T.safe}`, { state: secretsOn() });
    await findHeading('Wall safe');
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(await screen.findByText('17-42-08')).toBeInTheDocument();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByText('17-42-08')).toBeNull());
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('hides it when you leave the page', async () => {
    const { user, router } = await renderApp(`/t/${T.safe}`, { state: secretsOn() });
    await findHeading('Wall safe');
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(await screen.findByText('17-42-08')).toBeInTheDocument();
    await router.navigate({ to: '/t/$id', params: { id: T.tv } });
    await findHeading('Samsung TV, 55″');
    await router.navigate({ to: '/t/$id', params: { id: T.safe } });
    await findHeading('Wall safe');
    expect(screen.queryByText('17-42-08')).toBeNull();
  });

  it('Replace is write-only; the recovery-kit gate explains itself', async () => {
    const { user, mock } = await renderApp(`/t/${T.safe}`, { state: secretsOn() });
    await findHeading('Wall safe');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await user.type(screen.getByLabelText('New Combination'), '99-11-22');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('The recovery kit comes first')).toBeInTheDocument();
    expect(
      screen.getByText('Ask your instance admin to download the recovery kit.'),
    ).toBeInTheDocument();
    mock.state.admin.status.recoveryKitAcknowledged = true;
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PUT', p.thingSecret(T.safe, 'combination'))?.body).toEqual({
        value: '99-11-22',
      }),
    );
  });
});

describe('create sheet', () => {
  it('adds a thing to a box, with a price typed in Arabic digits', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Give it a name.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    await user.type(within(dialog).getByRole('combobox', { name: 'Type' }), 'Cable');
    await user.click(await screen.findByRole('option', { name: /^Cable/ }));
    const qty = within(dialog).getByLabelText('Quantity');
    await user.clear(qty);
    await user.type(qty, '٢');
    await user.type(within(dialog).getByLabelText('Price'), '١٬٢٠٠٫٥');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.things)?.body).toMatchObject({
        locationId: IDS.home,
        containerId: T.cableBox,
        name: 'USB-C cable',
        typeId: INV_IDS.type.cable,
        quantity: 2,
        purchase: { currency: 'EGP', price: '1200.5' },
      }),
    );
    expect(await screen.findByText('Added USB-C cable')).toBeInTheDocument();
  });

  it('starts with the location’s currency, and takes another (#800)', async () => {
    const s = withHome((h) => Object.assign(h, { currency: 'USD' }));
    const { user, mock } = await renderApp(`/t/${T.cableBox}`, { state: s });
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    const currency = within(dialog).getByRole('combobox', { name: 'Currency' });
    await waitFor(() => expect(currency).toHaveValue('USD'));
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    await user.type(within(dialog).getByLabelText('Price'), '100');
    await user.clear(currency);
    await user.type(currency, 'EGP');
    await user.click(await screen.findByRole('option', { name: /^EGP/ }));
    await waitFor(() => expect(currency).toHaveValue('EGP'));
    // Emptied and left, it is still the one picked, not the location's again.
    await user.clear(currency);
    await user.tab();
    await waitFor(() => expect(currency).toHaveValue('EGP'));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.things)?.body).toMatchObject({
        purchase: { currency: 'EGP', price: '100' },
      }),
    );
  });

  it('keeps a shop with no price, bought today', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    const shop = within(dialog).getByRole('combobox', { name: 'Shop' });
    await user.type(shop, 'Amazon');
    await user.click(await screen.findByRole('option', { name: 'Amazon.eg' }));
    await waitFor(() => expect(shop).toHaveValue('Amazon.eg'));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase'));
    // No price, so no currency either: the server takes both or neither.
    expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase', {
      purchasedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      vendorId: INV_IDS.vendor.amazon,
    });
  });

  it('adds a shop that is not in the list, and keeps it with the thing', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    const shop = within(dialog).getByRole('combobox', { name: 'Shop' });
    await user.type(shop, 'Corner shop');
    await user.click(await screen.findByRole('option', { name: 'Add “Corner shop”' }));
    await waitFor(() => expect(shop).toBeEnabled());
    expect(shop).toHaveValue('Corner shop');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase'));
    const made = mock.state.inventory?.vendors.find((v) => v.name === 'Corner shop');
    expect(made).toMatchObject({ kind: 'store' });
    expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase.vendorId', made?.id);
  });

  it('lets go of the shop when the thing goes to another account’s location', async () => {
    const state = ownerScenario();
    const garage = state.locations.find((l) => l.id === IDS.garage);
    if (!garage) throw new Error('fixture');
    Object.assign(garage, {
      ownerAccountId: INV_IDS.account.bruce,
      modules: [...new Set([...garage.modules, 'money'])],
    });
    state.inventory.accountOf[IDS.garage] = INV_IDS.account.bruce;
    const { user, mock } = await renderApp(`/loc/${IDS.home}`, { state });
    await findHeading('Home');
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Search or jump to' });
    await user.click(within(palette).getByRole('option', { name: /Add a thing/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    const shop = within(dialog).getByRole('combobox', { name: 'Shop' });
    await user.type(shop, 'Amazon');
    await user.click(await screen.findByRole('option', { name: 'Amazon.eg' }));
    await waitFor(() => expect(shop).toHaveValue('Amazon.eg'));
    const location = within(dialog).getByRole('combobox', { name: 'Location' });
    await user.clear(location);
    await user.type(location, 'Garage');
    await user.click(await screen.findByRole('option', { name: 'Garage' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('combobox', { name: 'Shop' })).toHaveValue(''),
    );
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    const where = within(dialog).getByRole('combobox', { name: 'Where it is' });
    await waitFor(() => expect(where).toBeEnabled());
    await user.type(where, 'Shelves');
    await user.click((await screen.findAllByRole('option', { name: /Shelves/ }))[0] as HTMLElement);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.things)?.body).toMatchObject({ locationId: IDS.garage }),
    );
    expect(mock.lastCall('POST', p.things)?.body).not.toHaveProperty('purchase');
  });

  it('waits for a shop that was typed and neither picked nor added', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    const shop = within(dialog).getByRole('combobox', { name: 'Shop' });
    await user.type(shop, 'Corner shop');
    await user.click(within(dialog).getByLabelText('Price'));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText(/Corner shop.* isn't saved yet/)).toBeInTheDocument();
    // The box may be out of view on a phone: Add goes to it.
    expect(shop).toHaveFocus();
    expect(mock.lastCall('POST', p.things)).toBeUndefined();
    // Cleared, there is nothing left to wait for.
    await user.clear(shop);
    await user.tab();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('name'));
    expect(mock.lastCall('POST', p.things)?.body).not.toHaveProperty('purchase');
  });

  it('keeps the day it was bought with no price or shop', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    const bought = within(dialog).getByRole('group', { name: 'Bought on' });
    await user.click(within(bought).getAllByRole('spinbutton')[0] as HTMLElement);
    // Month, day, year in English.
    await user.keyboard('03052024');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase'));
    expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('purchase', {
      purchasedOn: '2024-03-05',
    });
  });

  it('sends no purchase when none of it was filled in', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'USB-C cable');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('name'));
    expect(mock.lastCall('POST', p.things)?.body).not.toHaveProperty('purchase');
  });

  it('adds a brand typed in the Brand field (#349)', async () => {
    const { user, mock } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'Turntable');
    const brand = within(dialog).getByRole('combobox', { name: 'Brand' });
    await user.type(brand, 'Brennan Audio');
    await user.click(await screen.findByRole('option', { name: 'Add “Brennan Audio”' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.locationBrands(IDS.home))?.body).toEqual({
        name: 'Brennan Audio',
      }),
    );
    await waitFor(() => expect(brand).toHaveValue('Brennan Audio'));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', p.things)?.body).toHaveProperty('brandId'));
    expect(mock.lastCall('POST', p.things)?.body).toMatchObject({
      name: 'Turntable',
      brandId: expect.any(String),
    });
  });

  it('offers no "Add" for a brand that is already there, whatever its case', async () => {
    const { user } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Brand' }), 'samsung');
    expect(await screen.findByRole('option', { name: 'Samsung' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /^Add “/ })).toBeNull();
  });

  it('lists a customised built-in type once: the account’s copy (#357)', async () => {
    const s = ownerScenario();
    const original = s.inventory.types.find((x) => x.id === INV_IDS.type.furniture);
    if (!original) throw new Error('fixture');
    const copyId = '0190a000-0000-7000-8000-00000000c0f1';
    s.inventory.types.push({ ...structuredClone(original), id: copyId, copiedFromId: original.id });
    const { user, mock } = await renderApp(`/t/${T.cableBox}`, { state: s });
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'Side table');
    await user.type(within(dialog).getByRole('combobox', { name: 'Type' }), 'Furn');
    const options = await screen.findAllByRole('option', { name: /^Furniture/ });
    expect(options).toHaveLength(1);
    await user.click(options[0] as HTMLElement);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.things)?.body).toMatchObject({ typeId: copyId }),
    );
  });

  it('hides quantity for a serialized type and the purchase without Money', async () => {
    const s = withHome((h) => Object.assign(h, { modules: [] }));
    const { user } = await renderApp(`/t/${T.cableBox}`, { state: s });
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    expect(within(dialog).queryByLabelText('Price')).toBeNull();
    await user.type(within(dialog).getByRole('combobox', { name: 'Type' }), 'Phone');
    await user.click(await screen.findByRole('option', { name: /^Phone/ }));
    expect(within(dialog).queryByLabelText('Quantity')).toBeNull();
  });
});

describe('a money field in Edit (#800)', () => {
  it('starts with the location’s currency, and sends it with the amount', async () => {
    const s = withHome((h) => Object.assign(h, { currency: 'USD' }));
    const safe = s.inventory.things.find((x) => x.id === T.safe);
    if (!safe) throw new Error('fixture');
    safe.fields = [
      ...safe.fields,
      {
        id: 'f-insured_value',
        key: 'insured_value',
        label: 'Insured value',
        labelKey: null,
        kind: 'money',
        unit: null,
        options: null,
        repeatable: false,
        required: false,
        secret: false,
        sort: 90,
        archivedAt: null,
        source: { typeId: INV_IDS.type.safe, via: 'own' },
        rowVersion: 1,
      } as ResolvedField,
    ];
    const { user, mock } = await renderApp(`/t/${T.safe}`, { state: s });
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('form', { name: /^Edit / });
    const currency = within(form).getByRole('combobox', { name: 'Currency' });
    await waitFor(() => expect(currency).toHaveValue('USD'));
    await user.type(within(form).getByRole('textbox', { name: 'Insured value' }), '250');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', p.thing(T.safe))?.body).toMatchObject({
        custom: { insured_value: { amount: '250', currency: 'USD' } },
      }),
    );
  });
});

describe('the Brand field in Edit (#349)', () => {
  it('takes a new brand: Add “…” makes it, and Save sends its id', async () => {
    const { user, mock } = await renderApp(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('form', { name: 'Edit Samsung TV, 55″' });
    const brand = within(form).getByRole('combobox', { name: 'Brand' });
    await waitFor(() => expect(brand).toHaveValue('Samsung'));
    await user.clear(brand);
    await user.type(brand, 'Brennan Audio');
    expect(screen.queryByText('No matches')).toBeNull();
    await user.click(await screen.findByRole('option', { name: 'Add “Brennan Audio”' }));
    await waitFor(() => expect(brand).toHaveValue('Brennan Audio'));
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', p.thing(T.tv))?.body).toMatchObject({
        brandId: expect.any(String),
      }),
    );
    const sent = mock.lastCall('PATCH', p.thing(T.tv))?.body as { brandId: string };
    expect(sent.brandId).not.toBe(INV_IDS.brand.samsung);
  });
});

describe('Arabic, right to left', () => {
  it('mirrors, keeps the ID left to right, and uses logical CSS only', async () => {
    await renderApp(`/t/${T.arToolbox}`, { locale: 'ar' });
    await findHeading('صندوق العدة');
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('img', { name: 'K7Q3FM' })).toHaveAttribute('dir', 'ltr');
    expect(await screen.findByText('مفك براغي')).toBeInTheDocument();
    expectLogicalOnly();
  });

  it('a not-found thing says so', async () => {
    await renderApp('/t/01926f00-0000-7000-8000-0000000d9999', {
      setup: (m) =>
        m.on(
          'GET',
          p.thing(':id'),
          () => new MockReply(404, { error: 'Not found.', code: 'not_found' }),
        ),
    });
    expect(
      await screen.findByText("This isn't here any more, or you can't see it."),
    ).toBeInTheDocument();
  });
});
