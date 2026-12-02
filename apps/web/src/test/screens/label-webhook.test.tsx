/**
 * Location settings → Label webhook (kept#624): set up with the address alone, the notices that
 * say what a missing secret or header name means, a placeholder that is never a value, a secret
 * that is never shown and is kept when left empty, the sample send and what it says, a header
 * name the server would refuse, and the tab only an owner or admin sees.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { failLabelWebhook, seedLabelWebhook } from '@/api/label-webhook/mock';
import { labelWebhookPaths } from '@/api/label-webhook/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

vi.setConfig({ testTimeout: 20_000 });

const PATH = `/settings/location/${IDS.home}/label-webhook`;
const CONFIG = labelWebhookPaths.config(IDS.home);

const urlField = () => screen.findByRole('textbox', { name: /Webhook address/ });

describe('Location settings → Label webhook', () => {
  it('url_only_is_enough_and_shows_unsigned_notice', async () => {
    const { user, mock } = await renderApp(PATH);
    await findHeading('Label webhook');
    expect(screen.getByRole('link', { name: 'Label webhook' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const url = await urlField();
    // No address yet: nothing to save.
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(url, 'https://labels.example.com/print');
    expect(
      screen.getByText('Requests are sent unsigned and without authentication.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Change the webhook' });
    expect(mock.lastCall('PUT', CONFIG)?.body).toEqual({
      url: 'https://labels.example.com/print',
      params: {},
    });

    // A secret without a header name signs only; the unsigned notice is gone.
    await user.type(screen.getByLabelText(/^Secret/), 's3cret');
    expect(screen.queryByText('Requests are sent unsigned and without authentication.')).toBeNull();
    expect(screen.getByText('Signature only')).toBeInTheDocument();
    expect(screen.getByText(/Kept-Signature/)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Header name/ }), 'X-Auth');
    expect(screen.queryByText('Signature only')).toBeNull();
    expectLogicalOnly();
  });

  it('header_name_placeholder_is_not_a_value', async () => {
    const { user, mock } = await renderApp(PATH);
    const header = await screen.findByRole('textbox', { name: /Header name/ });
    expect(header).toHaveAttribute('placeholder', 'Authorization');
    expect(header).toHaveValue('');
    await user.type(await urlField(), 'https://labels.example.com/print');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    const body = mock.lastCall('PUT', CONFIG)?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('headerName');
    expect(JSON.stringify(body)).not.toContain('Authorization');
  });

  it('sends every field it has: address, header name, parameters and a new secret', async () => {
    const { user, mock } = await renderApp(PATH);
    await user.type(await urlField(), 'https://labels.example.com/print');
    await user.type(screen.getByRole('textbox', { name: /Header name/ }), 'X-Auth');
    await user.type(screen.getByLabelText(/^Secret/), 's3cret');
    await user.click(screen.getByRole('button', { name: 'Add a parameter' }));
    await user.type(screen.getByRole('textbox', { name: 'Parameter name 1' }), 'printer');
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 1' }), 'front');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    expect(mock.lastCall('PUT', CONFIG)?.body).toEqual({
      url: 'https://labels.example.com/print',
      headerName: 'X-Auth',
      params: { printer: 'front' },
      secret: 's3cret',
    });
  });

  it('empty_secret_keeps_secret; "Remove secret" sends null', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, {
      url: 'https://labels.example.com/print',
      headerName: 'X-Auth',
      secret: 'old-secret',
      params: { printer: 'front' },
    });
    const { user, mock } = await renderApp(PATH, { state });
    await screen.findByRole('heading', { name: 'Change the webhook' });
    expect(screen.getByText('Saved – leave empty to keep it.')).toBeInTheDocument();
    // Nothing changed but the parameters: the empty secret field is not sent.
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 1' }), '2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    const kept = mock.lastCall('PUT', CONFIG)?.body as Record<string, unknown>;
    expect(kept).not.toHaveProperty('secret');
    expect(kept).toMatchObject({ headerName: 'X-Auth', params: { printer: 'front2' } });
    expect(await screen.findByText(/Secret saved/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove secret' }));
    expect(screen.getByText('The secret is removed when you save.')).toBeInTheDocument();
    expect(
      screen.getByText('Requests are sent unsigned and without authentication.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)?.body).toMatchObject({ secret: null }));
    expect(await screen.findByText(/No secret/)).toBeInTheDocument();
  });

  it('warns before a changed address or header drops the saved secret', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, { secret: 'old-secret', headerName: 'X-Auth' });
    const { user } = await renderApp(PATH, { state });
    const url = await urlField();
    expect(screen.queryByText('The saved secret goes')).toBeNull();
    await user.type(url, '2');
    expect(screen.getByText(/Changing the URL or header removes the saved secret/)).toBeVisible();
    // Entering the secret again takes the warning away.
    await user.type(screen.getByLabelText(/^Secret/), 'new-secret');
    expect(screen.queryByText('The saved secret goes')).toBeNull();
    await user.clear(screen.getByLabelText(/^Secret/));
    expect(screen.getByText('The saved secret goes')).toBeVisible();
    // Putting the address back does too.
    await user.type(url, '{Backspace}');
    expect(screen.queryByText('The saved secret goes')).toBeNull();
    // A changed header name is the same case.
    await user.type(screen.getByRole('textbox', { name: /Header name/ }), 'Y');
    expect(screen.getByText('The saved secret goes')).toBeVisible();
  });

  it('secret_never_rendered', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, { secret: 'very-secret-value' });
    const { container } = await renderApp(PATH, { state });
    await screen.findByRole('heading', { name: 'Change the webhook' });
    expect(screen.getByLabelText(/^Secret/)).toHaveValue('');
    expect(screen.getByText(/Secret saved/)).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('very-secret-value');
    expect(document.body.textContent).not.toContain('very-secret-value');
  });

  it('invalid_header_name_blocks_save', async () => {
    const { user, mock } = await renderApp(PATH);
    await user.type(await urlField(), 'https://labels.example.com/print');
    const header = screen.getByRole('textbox', { name: /Header name/ });
    const save = screen.getByRole('button', { name: 'Save' });
    for (const bad of ['Host', 'Kept-X', 'Cookie', 'X Auth', '1Auth']) {
      await user.clear(header);
      await user.type(header, bad);
      expect(save, bad).toBeDisabled();
      expect(screen.getByText(/starting with a letter/)).toBeInTheDocument();
    }
    await user.clear(header);
    await user.type(header, 'X-Auth');
    expect(save).toBeEnabled();
    expect(mock.lastCall('PUT', CONFIG)).toBeUndefined();
  });

  it('holds at most 20 parameters and blocks a repeated or malformed name', async () => {
    const { user } = await renderApp(PATH);
    await user.type(await urlField(), 'https://labels.example.com/print');
    const add = screen.getByRole('button', { name: 'Add a parameter' });
    await user.click(add);
    await user.type(screen.getByRole('textbox', { name: 'Parameter name 1' }), 'a b');
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 1' }), 'x');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(screen.getByRole('textbox', { name: 'Parameter name 1' }));
    await user.type(screen.getByRole('textbox', { name: 'Parameter name 1' }), 'a');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    await user.click(add);
    await user.type(screen.getByRole('textbox', { name: 'Parameter name 2' }), 'a');
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 2' }), 'y');
    expect(screen.getByText('That name is used twice.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove parameter 2' }));
    for (let i = 0; i < 19; i++) await user.click(add);
    expect(screen.getAllByRole('textbox', { name: /^Parameter name/ })).toHaveLength(20);
    expect(add).toBeDisabled();
  });

  it('test_button_shows_result_and_warning', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home);
    const { user } = await renderApp(PATH, { state });
    await screen.findByRole('heading', { name: 'Label webhook' });
    expect(await screen.findByText(/The receiver may really print a label/)).toBeVisible();
    const test = screen.getByRole('button', { name: 'Test webhook' });

    await user.click(test);
    expect(await screen.findByText('The receiver took the sample')).toBeInTheDocument();
    expect(screen.getByText('It answered 200.')).toBeInTheDocument();

    const cases: [string, string][] = [
      ['http_500', 'The receiver answered 500 and refused the label.'],
      ['timeout', "The receiver didn't answer in time."],
      ['private_address', 'That address is on a private network'],
    ];
    for (const [reason, words] of cases) {
      failLabelWebhook(state, reason);
      await user.click(test);
      const notice = (await screen.findByText("The receiver didn't take the sample")).closest(
        '[role="alert"]',
      ) as HTMLElement;
      await waitFor(() => expect(notice).toHaveTextContent(words));
      // Nothing of the receiver's answer is shown, only Kept's words.
      expect(notice.textContent).not.toContain(reason);
    }
  });

  it('removes the webhook after asking', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home);
    const { user, mock } = await renderApp(PATH, { state });
    await user.click(await screen.findByRole('button', { name: 'Remove webhook' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/stops working for everyone/)).toBeInTheDocument();
    // Cancel first: nothing is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(mock.lastCall('DELETE', CONFIG)).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Remove webhook' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove webhook',
      }),
    );
    await waitFor(() => expect(mock.lastCall('DELETE', CONFIG)).toBeTruthy());
    expect(await screen.findByRole('heading', { name: 'Set up a webhook' })).toBeInTheDocument();
  });

  it('says a private address is refused, with the way out for an instance admin', async () => {
    const { user } = await renderApp(PATH);
    await user.type(await urlField(), 'https://private.example/print');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByText("Kept couldn't save the webhook");
    expect(alert.closest('[role="alert"]')).toHaveTextContent(/private network/);
    expect(
      await screen.findByRole('link', { name: /Allow private addresses in Admin/ }),
    ).toBeInTheDocument();
  });

  it('member_sees_no_tab', async () => {
    const state = ownerScenario();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'member';
    await renderApp(PATH, { state });
    expect(await screen.findByText('Only the owner and admins change this')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Label webhook' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Webhook address/ })).toBeNull();
  });
});
