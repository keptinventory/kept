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
import { err, reply } from '@/api/mock/kit';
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
    expect(screen.queryByText('The saved secret is removed')).toBeNull();
    await user.type(url, '2');
    expect(screen.getByText(/Changing the URL or header removes the saved secret/)).toBeVisible();
    // Entering the secret again takes the warning away.
    await user.type(screen.getByLabelText(/^Secret/), 'new-secret');
    expect(screen.queryByText('The saved secret is removed')).toBeNull();
    await user.clear(screen.getByLabelText(/^Secret/));
    expect(screen.getByText('The saved secret is removed')).toBeVisible();
    // Putting the address back does too.
    await user.type(url, '{Backspace}');
    expect(screen.queryByText('The saved secret is removed')).toBeNull();
    // A changed header name is the same case.
    await user.type(screen.getByRole('textbox', { name: /Header name/ }), 'Y');
    expect(screen.getByText('The saved secret is removed')).toBeVisible();
  });

  it('warns when the address is http:// and a secret is set or being set, and only then', async () => {
    const WARNING = 'The secret is sent in clear text';
    const { user } = await renderApp(PATH);
    const url = await urlField();
    // http:// with no secret: the unsigned notice, not this one.
    await user.type(url, 'http://labels.example.com/print');
    expect(screen.queryByText(WARNING)).toBeNull();
    // http:// and a secret being typed.
    await user.type(screen.getByLabelText(/^Secret/), 's3cret');
    expect(screen.getByText(WARNING)).toBeVisible();
    // Typed in capitals it is the same address.
    await user.clear(url);
    await user.type(url, 'HTTP://labels.example.com/print');
    expect(screen.getByText(WARNING)).toBeVisible();
    // https:// carries it safely.
    await user.clear(url);
    await user.type(url, 'https://labels.example.com/print');
    expect(screen.queryByText(WARNING)).toBeNull();
    // The warning warns, it does not block: saving over http:// still works.
    await user.clear(url);
    await user.type(url, 'http://labels.example.com/print');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('warns about a saved secret when the saved address is http://', async () => {
    const WARNING = 'The secret is sent in clear text';
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, {
      url: 'http://labels.example.com/hook',
      secret: 'old-secret',
    });
    const { user } = await renderApp(PATH, { state });
    await urlField();
    expect(await screen.findByText(WARNING)).toBeVisible();
    // Removing the saved secret takes the reason for the warning away.
    await user.click(screen.getByRole('button', { name: 'Remove secret' }));
    expect(screen.queryByText(WARNING)).toBeNull();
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
    expect(screen.getByText('The receiver answered 200.')).toBeInTheDocument();

    const cases: [string, string][] = [
      ['http_500', 'The receiver answered 500 and refused the label.'],
      ['timeout', "The receiver didn't answer in time."],
      ['private_address', 'That address is on a private network'],
    ];
    for (const [reason, words] of cases) {
      failLabelWebhook(state, reason);
      await user.click(test);
      // The one alert on the page is the test's notice; wait until it carries this reason's words.
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(words));
      const notice = screen.getByRole('alert');
      expect(notice).toHaveTextContent("The receiver didn't take the sample");
      // Nothing of the receiver's answer is shown, only Kept's words.
      expect(notice.textContent).not.toContain(reason);
      // The way out for a private address is offered (this user is an instance admin).
      if (reason === 'private_address')
        expect(within(notice).getByRole('link', { name: /Allow private addresses/ })).toBeVisible();
      else expect(within(notice).queryByRole('link')).toBeNull();
    }
  });

  it('says so when the test call itself gets no answer', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home);
    const { user } = await renderApp(PATH, {
      state,
      setup: (m) =>
        m.on('POST', labelWebhookPaths.test(IDS.home), () => {
          throw new TypeError('Failed to fetch');
        }),
    });
    await user.click(await screen.findByRole('button', { name: 'Test webhook' }));
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("Kept couldn't send the sample");
    expect(notice).toHaveTextContent(/Needs a connection/);
  });

  it('forgets the last test result once the settings are saved', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, { params: { printer: 'front' } });
    const { user, mock } = await renderApp(PATH, { state });
    await user.click(await screen.findByRole('button', { name: 'Test webhook' }));
    expect(await screen.findByText('The receiver took the sample')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 1' }), '2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    await waitFor(() => expect(screen.queryByText('The receiver took the sample')).toBeNull());
  });

  it('removes the webhook after asking', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home);
    const { user, mock } = await renderApp(PATH, { state });
    await user.click(await screen.findByRole('button', { name: 'Remove webhook' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(/goes back to the browser's print dialog for everyone/),
    ).toBeInTheDocument();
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

  it('never_renders_a_typed_secret_after_a_save_or_a_failed_save', async () => {
    const { user, mock, container } = await renderApp(PATH);
    const url = await urlField();
    await user.type(url, 'https://private.example/print');
    await user.type(screen.getByLabelText(/^Secret/), 'typed-secret-123');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    // A refused save: the error says why, without the value, and the page doesn't hold it.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/private network/);
    expect(alert.textContent).not.toContain('typed-secret-123');
    expect(document.body.innerHTML).not.toContain('typed-secret-123');
    // The refused secret is gone from the field too, and the error says to type it again.
    expect(screen.getByLabelText(/^Secret/)).toHaveValue('');
    expect(alert).toHaveTextContent(/enter the secret again/);
    // Typing on takes the refusal away.
    await user.type(url, 'x');
    expect(screen.queryByRole('alert')).toBeNull();
    // A saved one: the form starts again from what is saved, the field empty.
    await user.clear(url);
    await user.type(url, 'https://labels.example.com/print');
    await user.type(screen.getByLabelText(/^Secret/), 'typed-secret-123');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Change the webhook' });
    expect(mock.lastCall('PUT', CONFIG)?.body).toMatchObject({ secret: 'typed-secret-123' });
    expect(screen.getByLabelText(/^Secret/)).toHaveValue('');
    expect(screen.getByText('Saved – leave empty to keep it.')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('typed-secret-123');
    expect(document.body.innerHTML).not.toContain('typed-secret-123');
  });

  it('checks the secret and the address as the server does, without trimming', async () => {
    const { user, mock } = await renderApp(PATH);
    const url = await urlField();
    await user.type(url, 'https://labels.example.com/print');
    const save = screen.getByRole('button', { name: 'Save' });
    const secret = screen.getByLabelText(/^Secret/);
    for (const bad of [' lead', 'trail ', 'a\tb', 'x'.repeat(513), 'ünï']) {
      await user.clear(secret);
      await user.click(secret);
      await user.paste(bad);
      expect(save, bad.slice(0, 20)).toBeDisabled();
      expect(
        screen.getByText('Printable characters, no space at the start or end, at most 512.'),
      ).toBeVisible();
    }
    await user.clear(secret);
    await user.click(secret);
    await user.paste('x'.repeat(512));
    expect(save).toBeEnabled();
    // A space inside is fine: `Bearer abc` is the usual value of an Authorization header.
    await user.clear(secret);
    await user.click(secret);
    await user.paste('Bearer abc123');
    expect(save).toBeEnabled();
    expect(
      screen.queryByText('Printable characters, no space at the start or end, at most 512.'),
    ).toBeNull();
    await user.clear(secret);
    await user.clear(url);
    await user.click(url);
    await user.paste('https://labels.example.com/print#frag');
    expect(save).toBeDisabled();
    expect(screen.getByText('No #fragment in the address.')).toBeVisible();
    await user.clear(url);
    await user.click(url);
    await user.paste(`https://labels.example.com/${'a'.repeat(500)}`);
    expect(save).toBeDisabled();
    expect(screen.getByText('At most 500 characters.')).toBeVisible();
    expect(mock.lastCall('PUT', CONFIG)).toBeUndefined();
  });

  it('"Keep it" takes back a pending removal; typed text wins over it', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, { secret: 'old-secret', headerName: 'X-Auth' });
    const { user, mock } = await renderApp(PATH, { state });
    await screen.findByRole('heading', { name: 'Change the webhook' });
    await user.click(screen.getByRole('button', { name: 'Remove secret' }));
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByText('The secret is removed when you save.')).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Webhook address' }), '/');
    await user.type(screen.getByLabelText(/^Secret/), 'kept');
    await user.clear(screen.getByLabelText(/^Secret/));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    // Nothing was said about the secret, and the address change dropped the saved one.
    expect(mock.lastCall('PUT', CONFIG)?.body).not.toHaveProperty('secret');
  });

  it('typing a secret after "Remove secret" sends the text, not null', async () => {
    const state = ownerScenario();
    seedLabelWebhook(state, IDS.home, { secret: 'old-secret' });
    const { user, mock } = await renderApp(PATH, { state });
    await screen.findByRole('heading', { name: 'Change the webhook' });
    await user.click(screen.getByRole('button', { name: 'Remove secret' }));
    expect(screen.getByText('The secret is removed when you save.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Secret/), 'brand-new');
    expect(screen.queryByText('The secret is removed when you save.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    expect(mock.lastCall('PUT', CONFIG)?.body).toMatchObject({ secret: 'brand-new' });
  });

  it('a saved row that no longer matches its sealed copy (409) still shows the form', async () => {
    const { user, mock } = await renderApp(PATH, {
      setup: (m) =>
        m.on('GET', CONFIG, () =>
          err(
            409,
            'conflict',
            'Conflict.',
            'The saved webhook no longer matches its sealed copy. Save it again to repair it.',
          ),
        ),
    });
    expect(await screen.findByText('Saved settings need to be saved again')).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Save the webhook again' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    // Empty, the secret too; Save repairs it.
    const url = await urlField();
    expect(url).toHaveValue('');
    expect(screen.getByLabelText(/^Secret/)).toHaveValue('');
    await user.type(url, 'https://labels.example.com/print');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', CONFIG)).toBeTruthy());
    // Nothing typed for the secret in the repair form means none: `null`, not "keep" (the server
    // can't keep a secret it can't read, and answers 409 to an omitted one).
    expect(mock.lastCall('PUT', CONFIG)?.body).toEqual({
      url: 'https://labels.example.com/print',
      params: {},
      secret: null,
    });
  });

  it('the repair state also offers to remove the webhook, and then the page is the set-up one', async () => {
    let removed = false;
    const { user, mock } = await renderApp(PATH, {
      setup: (m) => {
        m.on('DELETE', CONFIG, () => {
          removed = true;
          return reply(204);
        });
        m.on('GET', CONFIG, () =>
          removed
            ? { webhook: null }
            : err(409, 'conflict', 'Conflict.', "The saved webhook can't be opened."),
        );
      },
    });
    expect(await screen.findByText('Saved settings need to be saved again')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Remove webhook' }));
    const dialog = await screen.findByRole('alertdialog');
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
    expect(await screen.findByRole('heading', { name: 'Set up a webhook' })).toBeVisible();
    expect(screen.queryByText('Saved settings need to be saved again')).toBeNull();
  });

  it('after the repairing save the page is the normal one again, not the repair state', async () => {
    let repaired = false;
    const { user } = await renderApp(PATH, {
      setup: (m) => {
        m.on('PUT', CONFIG, () => {
          repaired = true;
          return {
            webhook: {
              url: 'https://labels.example.com/print',
              headerName: null,
              params: {},
              hasSecret: false,
              updatedAt: new Date().toISOString(),
            },
          };
        });
        m.on('GET', CONFIG, () =>
          repaired
            ? {
                webhook: {
                  url: 'https://labels.example.com/print',
                  headerName: null,
                  params: {},
                  hasSecret: false,
                  updatedAt: new Date().toISOString(),
                },
              }
            : err(409, 'conflict', 'Conflict.', 'The saved webhook no longer matches.'),
        );
      },
    });
    expect(await screen.findByText('Saved settings need to be saved again')).toBeVisible();
    await user.type(await urlField(), 'https://labels.example.com/print');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Change the webhook' })).toBeVisible();
    expect(screen.queryByText('Saved settings need to be saved again')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Save the webhook again' })).toBeNull();
    // The saved state is shown, with its test button.
    expect(screen.getByRole('button', { name: 'Test webhook' })).toBeVisible();
  });

  it('the repair hint names the secret and the parameters, both of which are lost', async () => {
    await renderApp(PATH, {
      setup: (m) => m.on('GET', CONFIG, () => err(409, 'conflict', 'Conflict.', 'Mismatch.')),
    });
    expect(
      await screen.findByText(/The saved secret and parameters are not kept: enter them again\./),
    ).toBeVisible();
  });

  it('any other failure to load the settings is the usual error state', async () => {
    await renderApp(PATH, {
      setup: (m) => m.on('GET', CONFIG, () => err(500, 'internal', 'Boom.')),
    });
    expect(await screen.findByRole('button', { name: /Try again/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Webhook address/ })).toBeNull();
  });

  it('member_sees_no_tab', async () => {
    const state = ownerScenario();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'member';
    const { mock } = await renderApp(PATH, { state });
    expect(await screen.findByText('Only the owner and admins change this')).toBeInTheDocument();
    expect(mock.calls.filter((c) => c.method === 'GET' && c.path === CONFIG)).toHaveLength(0);
    expect(screen.queryByRole('link', { name: 'Label webhook' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Webhook address/ })).toBeNull();
  });
});
