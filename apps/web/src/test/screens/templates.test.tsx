/**
 * Templates on the T3 mock: Account → Templates lists them with where they
 * are shared; the template sheet offers the type's fields but never money or secret ones; "Save
 * as template" on a thing; and quick add, where "From a template" fills the create sheet and the
 * thing is created with its templateId.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { capturePaths as cp } from '@/api/capture/paths';
import { captureApi } from '@/api/capture/queries';
import type {
  CreateTemplateBody,
  SaveAsTemplateBody,
  UpdateTemplateBody,
} from '@/api/capture/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as ip } from '@/api/inventory/paths';
import type { CreateThingBody, ResolvedField } from '@/api/inventory/types';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

vi.setConfig({ testTimeout: 20_000 });

const field = (key: string, kind: ResolvedField['kind'], extra: Partial<ResolvedField> = {}) =>
  ({
    id: `f-${key}`,
    key,
    label: key === 'insured_value' ? 'Insured value' : key === 'dial' ? 'Dial' : null,
    labelKey: null,
    kind,
    unit: null,
    options: null,
    repeatable: false,
    required: false,
    secret: false,
    sort: 0,
    archivedAt: null,
    source: { typeId: INV_IDS.type.safe, via: 'own' },
    rowVersion: 1,
    ...extra,
  }) as ResolvedField;

describe('templates', () => {
  it('Account → Templates lists each template with where it is shared', async () => {
    await renderApp('/settings/account/templates');
    const list = await screen.findByRole('list', { name: 'Templates' });
    expect(within(list).getByText('Storage box')).toBeInTheDocument();
    expect(within(list).getByText(/Shared with 1 location/)).toHaveTextContent(
      'Shared with 1 location: Home',
    );
    expectLogicalOnly();
  });

  it('the template sheet offers the type’s fields but never money or secret ones', async () => {
    const state = ownerScenario();
    const safe = state.inventory.types.find((t) => t.id === INV_IDS.type.safe);
    if (!safe) throw new Error('no safe type');
    safe.fields = [...safe.fields, field('dial', 'text'), field('insured_value', 'money')];
    const { user, mock } = await renderApp('/settings/account/templates', { state });
    await screen.findByRole('list', { name: 'Templates' });
    await user.click(screen.getByRole('button', { name: 'New template' }));
    const sheet = await screen.findByRole('dialog', { name: 'New template' });
    await user.type(within(sheet).getByRole('textbox', { name: 'Template name' }), 'Wall safe');
    const typeBox = within(sheet).getByRole('combobox', { name: 'Type' });
    await user.type(typeBox, 'Safe');
    await user.click((await screen.findAllByRole('option', { name: /Safe/ }))[0] as HTMLElement);
    expect(await within(sheet).findByRole('textbox', { name: 'Dial' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('textbox', { name: 'Insured value' })).toBeNull();
    expect(within(sheet).queryByRole('textbox', { name: /combination/i })).toBeNull();
    await user.type(within(sheet).getByRole('textbox', { name: 'Dial' }), 'Brass');

    // Sharing is required.
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByText('Share it with at least one location.')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /Share with/ }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await user.keyboard('{Escape}');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', cp.accountTemplates(INV_IDS.account.ibrahim))).toBeTruthy(),
    );
    const body = mock.lastCall('POST', cp.accountTemplates(INV_IDS.account.ibrahim))
      ?.body as CreateTemplateBody;
    expect(body).toMatchObject({
      name: 'Wall safe',
      typeId: INV_IDS.type.safe,
      payload: { custom: { dial: 'Brass' } },
      locationIds: [IDS.home],
    });
    expect(JSON.stringify(body.payload)).not.toMatch(/insured|combination|price/);
  });

  it('a template name is at most 80 characters, as the server and the database hold it', async () => {
    const { user, mock } = await renderApp('/settings/account/templates');
    await screen.findByRole('list', { name: 'Templates' });
    await user.click(screen.getByRole('button', { name: 'New template' }));
    const sheet = await screen.findByRole('dialog', { name: 'New template' });
    const name = within(sheet).getByRole('textbox', { name: 'Template name' });
    fireEvent.change(name, { target: { value: 'x'.repeat(81) } });
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByText('At most 80 characters.')).toBeInTheDocument();
    expect(mock.lastCall('POST', cp.accountTemplates(INV_IDS.account.ibrahim))).toBeFalsy();

    // The mock refuses what the server refuses.
    await expect(
      captureApi.createTemplate(INV_IDS.account.ibrahim, {
        name: 'x'.repeat(81),
        payload: {},
        locationIds: [IDS.home],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'validation' });
  });

  it('Save as template on a thing names it after the thing and shares it here', async () => {
    const { user, mock } = await renderApp(`/t/${INV_IDS.thing.drill}?sheet=template`);
    const sheet = await screen.findByRole('dialog', { name: 'Save as template' });
    const name = within(sheet).getByRole('textbox', { name: 'Template name' });
    expect((name as HTMLInputElement).value).not.toBe('');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', cp.thingSaveAsTemplate(INV_IDS.thing.drill))).toBeTruthy(),
    );
    const body = mock.lastCall('POST', cp.thingSaveAsTemplate(INV_IDS.thing.drill))
      ?.body as SaveAsTemplateBody;
    expect(body.locationIds).toHaveLength(1);
  });

  it('quick add: From a template fills the create sheet and sends templateId', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Search or jump to' });
    await user.click(within(palette).getByRole('option', { name: /Add a thing/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.click(await within(sheet).findByRole('button', { name: 'From a template' }));
    const picker = await screen.findByRole('dialog', { name: 'Start from a template' });
    await user.click(within(picker).getByRole('button', { name: 'Storage box' }));
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Storage box');
    expect(within(sheet).queryByRole('button', { name: 'From a template' })).toBeNull();
    await user.type(within(sheet).getByRole('combobox', { name: 'Where it is' }), 'Kitchen');
    await user.click((await screen.findAllByRole('option', { name: /Kitchen/ }))[0] as HTMLElement);
    await user.click(within(sheet).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mock.lastCall('POST', ip.things)).toBeTruthy());
    expect(mock.lastCall('POST', ip.things)?.body as CreateThingBody).toMatchObject({
      name: 'Storage box',
      colour: 'Grey',
      notes: 'Stackable, 40 L',
      templateId: expect.any(String),
    });
  });
});

describe('the type’s fields in a template (#873)', () => {
  const FIELDS = [
    field('size', 'select', { label: 'Size', options: ['Cabin', 'Hold'], required: true }),
    field('trips', 'multi_select', { label: 'Trips', options: ['Beach', 'City'], sort: 1 }),
    field('checked_on', 'date', { label: 'Checked on', sort: 2 }),
    field('stickers', 'text', { label: 'Stickers', repeatable: true, sort: 3 }),
    field('site', 'url', { label: 'Site', sort: 4 }),
    field('worth', 'money', { label: 'Worth', sort: 5 }),
    // Only the API makes a list of these: there is no input for it.
    field('checks', 'boolean', { label: 'Checks', repeatable: true, sort: 6 }),
  ];
  /** The safe type with these fields, and its template with these values. */
  function withTemplate(custom: Record<string, unknown> = {}) {
    const state = ownerScenario();
    const safe = state.inventory.types.find((t) => t.id === INV_IDS.type.safe);
    const template = state.capture.templates[0];
    if (!safe || !template) throw new Error('fixture');
    safe.fields = FIELDS;
    template.typeId = safe.id;
    template.payload = { custom };
    return { state, template };
  }
  async function editTemplate(custom?: Record<string, unknown>) {
    const { state, template } = withTemplate(custom);
    const r = await renderApp('/settings/account/templates', { state });
    const list = await screen.findByRole('list', { name: 'Templates' });
    await r.user.click(within(list).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit template' }));
    await sheet.findByRole('combobox', { name: 'Size' });
    return {
      ...r,
      sheet,
      save: () => r.user.click(sheet.getByRole('button', { name: 'Save' })),
      custom: () =>
        (r.mock.lastCall('PATCH', cp.template(template.id))?.body as UpdateTemplateBody | undefined)
          ?.payload?.custom,
    };
  }

  it('One choice is a list to choose from, Several choices and Date are there too', async () => {
    const { user, sheet, save, custom } = await editTemplate();
    await user.click(sheet.getByRole('combobox', { name: 'Size' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Cabin', 'Hold']);
    await user.click(screen.getByRole('option', { name: 'Cabin' }));
    await user.click(sheet.getByRole('combobox', { name: 'Trips' }));
    await user.click(await screen.findByRole('option', { name: 'Beach' }));
    await user.click(screen.getByRole('option', { name: 'City' }));
    await user.keyboard('{Escape}');
    const day = within(sheet.getByRole('group', { name: 'Checked on' })).getAllByRole('spinbutton');
    await user.click(day[0] as HTMLElement);
    await user.keyboard('03142026');
    await user.type(sheet.getByRole('textbox', { name: 'Stickers' }), 'Cairo, Rome');
    // Never money (D177).
    expect(sheet.queryByRole('textbox', { name: 'Worth' })).toBeNull();
    expectLogicalOnly();
    await save();
    await waitFor(() =>
      expect(custom()).toEqual({
        size: 'Cabin',
        trips: ['Beach', 'City'],
        checked_on: '2026-03-14',
        stickers: ['Cairo', 'Rome'],
      }),
    );
  });

  it('shows what the template has, keeps what is left alone and drops what is emptied', async () => {
    const { user, sheet, save, custom } = await editTemplate({
      size: 'Hold',
      trips: ['Beach', 'City'],
      checked_on: '2026-03-14',
      site: 'https://example.com',
      checks: [true, false],
    });
    expect(sheet.getByRole('combobox', { name: 'Size' })).toHaveValue('Hold');
    await user.clear(sheet.getByRole('textbox', { name: 'Site' }));
    await user.click(sheet.getByRole('button', { name: 'Remove Beach' }));
    await save();
    await waitFor(() =>
      expect(custom()).toEqual({
        size: 'Hold',
        trips: ['City'],
        checked_on: '2026-03-14',
        checks: [true, false],
      }),
    );
  });

  it('a type’s required field may stay empty; a wrong one is said, and gets the focus', async () => {
    const { user, sheet, save, custom } = await editTemplate({ size: 'Hold' });
    await user.clear(sheet.getByRole('combobox', { name: 'Size' }));
    await user.tab();
    const site = sheet.getByRole('textbox', { name: 'Site' });
    await user.type(site, 'example.com');
    await save();
    expect(
      await sheet.findByText('Enter a web address starting with https://.'),
    ).toBeInTheDocument();
    expect(site).toHaveFocus();
    expect(custom()).toBeUndefined();
    await user.clear(site);
    await user.type(site, 'https://example.com');
    await save();
    await waitFor(() => expect(custom()).toEqual({ site: 'https://example.com' }));
  });

  it('saved before the type’s fields are here, it keeps every value', async () => {
    const values = { size: 'Hold', checked_on: '2026-03-14' };
    const { state, template } = withTemplate(values);
    const { user, mock } = await renderApp('/settings/account/templates', {
      state,
      setup: (m) => m.hang('GET', ip.type(INV_IDS.type.safe)),
    });
    const list = await screen.findByRole('list', { name: 'Templates' });
    await user.click(within(list).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit template' }));
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', cp.template(template.id))?.body).toMatchObject({
        payload: { custom: values },
      }),
    );
  });
});
