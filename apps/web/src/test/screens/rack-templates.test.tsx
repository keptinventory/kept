/**
 * Racks in your own templates (#484): Settings → Account → Templates → Furniture makes a rack
 * template (its units, numbering, width and mount, no compartments), starts one from a built-in
 * rack or copies one; Furniture with compartments offers it and makes the rack. Against the mock
 * server.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockPlaceTemplates } from '@/api/inventory/mock/place-templates';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { FromTemplateBody } from '@/api/inventory/types';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

const region = () => screen.getByRole('region', { name: 'Notifications' });
const RACK_TEMPLATE = '01900000-0000-7000-8000-00000000c0aa';

/** The owner scenario with a 12U wall rack template, numbered from the top, shared with Home. */
function withRackTemplate() {
  const state = ownerScenario();
  mockPlaceTemplates(state.inventory).push({
    id: RACK_TEMPLATE,
    name: 'Lab wall rack',
    layout: { kind: 'rack', units: 12, width: 19, numbering: 'top', mount: 'wall' },
    kindKey: 'furniture',
    compartmentKindKey: null,
    compartmentName: null,
    codePattern: null,
    locations: [{ id: IDS.home, name: 'Home' }],
    rowVersion: 1,
  });
  return state;
}

describe('a rack template in Settings', () => {
  it('is made with its units, numbering, width and mount, and no compartments', async () => {
    const { user, mock } = await renderApp('/settings/account/templates?for=places');
    expect(await screen.findByText('No place templates of your own yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New place template' }));
    const dialog = await screen.findByRole('dialog', { name: 'New place template' });
    await user.type(within(dialog).getByLabelText('Name'), 'Lab rack');
    await user.click(within(dialog).getByRole('radio', { name: 'Rack' }));
    // A rack has no compartments to name or code.
    expect(within(dialog).queryByLabelText('Compartment names')).toBeNull();
    expect(within(dialog).queryByLabelText('Compartment codes (optional)')).toBeNull();
    const units = within(dialog).getByLabelText('Units');
    await user.clear(units);
    await user.type(units, '61');
    await user.click(within(dialog).getByRole('radio', { name: 'The top' }));
    await user.click(within(dialog).getByRole('radio', { name: '10-inch' }));
    await user.click(within(dialog).getByRole('radio', { name: 'On the wall' }));
    await user.click(within(dialog).getByRole('button', { name: /Share with$/ }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('A rack is 1 to 60 units high.')).toBeVisible();
    await user.clear(units);
    await user.type(units, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Lab rack')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    expect(mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body).toEqual({
      name: 'Lab rack',
      layout: { kind: 'rack', units: 8, width: 10, numbering: 'top', mount: 'wall' },
      kindKey: 'furniture',
      locationIds: [IDS.home],
      productUrl: null,
      outerSize: null,
    });
    expect(await screen.findByText('8 units, U1 at the top')).toBeVisible();
  });

  it('starts one from a built-in rack, and copies one', async () => {
    const { user, mock } = await renderApp('/settings/account/templates?for=places', {
      state: withRackTemplate(),
    });
    await user.click(await screen.findByRole('button', { name: 'New place template' }));
    const fresh = await screen.findByRole('dialog', { name: 'New place template' });
    await user.click(within(fresh).getByRole('button', { name: /Start from/ }));
    await user.click(await screen.findByRole('option', { name: '19-inch rack, 42U' }));
    expect(within(fresh).getByLabelText('Name')).toHaveValue('19-inch rack, 42U (copy)');
    expect(within(fresh).getByLabelText('Units')).toHaveValue('42');
    expect(within(fresh).getByRole('radio', { name: 'Rack' })).toBeChecked();
    await user.click(within(fresh).getByRole('button', { name: 'Cancel' }));

    await user.click(await screen.findByRole('button', { name: 'Copy Lab wall rack' }));
    const copy = await screen.findByRole('dialog', { name: 'New place template' });
    expect(within(copy).getByLabelText('Units')).toHaveValue('12');
    expect(within(copy).getByRole('radio', { name: 'The top' })).toBeChecked();
    expect(within(copy).getByRole('radio', { name: 'On the wall' })).toBeChecked();
    await user.click(within(copy).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Lab wall rack (copy)')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    expect(mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body).toMatchObject({
      layout: { kind: 'rack', units: 12, width: 19, numbering: 'top', mount: 'wall' },
    });
  });
});

describe('a rack template in Furniture with compartments', () => {
  it('makes the rack, its units and numbering from the template', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`, { state: withRackTemplate() });
    await findHeading('Home');
    await user.click(await screen.findByRole('button', { name: 'Room or spot' }));
    const place = await screen.findByRole('dialog', { name: /^Add a room or spot to/ });
    await user.click(within(place).getByRole('button', { name: 'Furniture with compartments…' }));
    const dialog = await screen.findByRole('dialog', { name: /^Add furniture to/ });
    await within(dialog).findByLabelText('Name');
    await user.click(within(dialog).getByRole('button', { name: /Template$/ }));
    await user.click(await screen.findByRole('option', { name: 'Lab wall rack' }));
    expect(within(dialog).getByLabelText('Units')).toHaveValue('12');
    expect(within(dialog).getByRole('radio', { name: 'The top' })).toBeChecked();
    expect(within(dialog).queryByLabelText('Compartment names')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(region()).findByText('Added Lab wall rack')).toBeVisible();
    const sent = mock.lastCall('POST', p.placesFromTemplate(IDS.home))?.body as FromTemplateBody;
    expect(sent).toMatchObject({ template: { id: RACK_TEMPLATE }, units: 12, numbering: 'top' });
    const made = mock.state.inventory.places.find((x) => x.name === 'Lab wall rack');
    expect(made?.rackLayout).toMatchObject({ units: 12, numbering: 'top', mount: 'wall' });
  });
});
