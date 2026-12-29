/**
 * Admin → Backups (frames 103–106) on the ops mock: the saved
 * settings, the form's write-only and locked fields, the recovery kit's gate, Test, Run now, the
 * runs list's filters in the URL, plain HTTP, a member, and Arabic.
 */
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import { memberScenario, ownerScenario } from '@/api/mock/fixtures';
import { reply } from '@/api/mock/kit';
import { ops, setOpsScenario } from '@/api/ops/mock/state';
import { opsPaths } from '@/api/ops/paths';
import { AppProviders } from '@/app-providers';
import { useBackupErrorText } from '@/components/ops/backup-target-form';
import { activateLocale } from '@/i18n/i18n';
import { renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

type PutBody = {
  target: Record<string, unknown>;
  password?: string;
  time: string;
  keep: Record<string, number>;
};

describe('Admin → Backups', () => {
  it('summarises the saved S3 target, and saves a change without sending any secret', async () => {
    const { user, mock } = await renderApp('/admin/backups');
    expect(await screen.findByText('Last good backup 4 hours ago')).toBeInTheDocument();
    expect(screen.getByText('S3-compatible')).toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();
    expect(screen.getByText(/secret key saved/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    // Write-only fields: "Saved" with Replace, never their value.
    expect(screen.getAllByText('Saved, never shown again').length).toBe(1);
    expect(screen.getByText('Set, and in the recovery kit')).toBeInTheDocument();
    const bucket = screen.getByRole('textbox', { name: 'Bucket' });
    await user.clear(bucket);
    await user.type(bucket, 'kept-archive');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', opsPaths.backup)).toBeTruthy());
    const call = mock.lastCall('PUT', opsPaths.backup);
    const body = call?.body as PutBody;
    expect(call?.headers['if-match']).toBe('7');
    expect(body.target).toMatchObject({ kind: 's3', bucket: 'kept-archive' });
    expect(body.target).not.toHaveProperty('secretAccessKey');
    expect(body).not.toHaveProperty('password');
    expect(await screen.findByText('Backup settings saved')).toBeInTheDocument();
  });

  it('sends a replaced secret key and a new password, and checks the password’s length first', async () => {
    const { user, mock } = await renderApp('/admin/backups');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const replaces = screen.getAllByRole('button', { name: 'Replace' });
    expect(replaces).toHaveLength(2);
    await user.click(replaces[0] as HTMLElement);
    await user.type(screen.getByLabelText('Secret access key'), 'new-secret-key');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await user.type(screen.getByLabelText('Backup password'), 'too short');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('At least 12 characters.')).toBeInTheDocument();
    expect(mock.lastCall('PUT', opsPaths.backup)).toBeUndefined();

    await user.type(screen.getByLabelText('Backup password'), ' but now long enough');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mock.lastCall('PUT', opsPaths.backup)).toBeTruthy());
    const body = mock.lastCall('PUT', opsPaths.backup)?.body as PutBody;
    expect(body.target.secretAccessKey).toBe('new-secret-key');
    expect(body.password).toBe('too short but now long enough');
  });

  it('shows what the environment sets as read-only, and names the variables', async () => {
    const state = ownerScenario();
    setOpsScenario(state, 'dir_same_disk');
    const { user } = await renderApp('/admin/backups', { state });
    expect(
      await screen.findByText('Backups are on the same disk as your data'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('radio', { name: 'S3-compatible' })).not.toBeInTheDocument();
    expect(screen.getAllByText("Set by the server's environment").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('/mnt/backup/kept')).toBeInTheDocument();
    expect(screen.getByText(/KEPT_BACKUP_DIR, KEPT_BACKUP_PASSWORD/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Backup password')).not.toBeInTheDocument();
  });

  it('starts with the form when nothing is set up, needs a password, and asks for the kit first', async () => {
    const state = ownerScenario();
    setOpsScenario(state, 'unconfigured');
    ops(state).kit.acknowledgedAt = null;
    const { user, mock } = await renderApp('/admin/backups', { state });
    expect(await screen.findByText('No backup configured')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'SFTP' }));
    await user.type(screen.getByRole('textbox', { name: 'Server' }), 'nas.lan');
    await user.type(screen.getByRole('textbox', { name: 'User' }), 'kept');
    await user.type(screen.getByRole('textbox', { name: 'Folder on the server' }), 'backups/kept');
    await user.type(
      screen.getByRole('textbox', { name: 'Host key' }),
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOq0ZcXcGv0rqk1E1Hb0bq3Gk5t8Lz1A2b3C4d5E6f7G',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Backups need a password: no password, no backup.'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Backup password'), 'a long backup passphrase');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    // 409 recovery_kit_required: the kit's download is offered right there.
    expect(await screen.findByText('Download the recovery kit first')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download recovery kit' })).toBeInTheDocument();
    const body = mock.lastCall('PUT', opsPaths.backup)?.body as PutBody;
    expect(body.target).toMatchObject({ kind: 'sftp', host: 'nas.lan', port: 22 });
  });

  it('tests the saved settings and says why it failed, in words', async () => {
    const { user, mock } = await renderApp('/admin/backups');
    await user.click(await screen.findByRole('button', { name: 'Test' }));
    expect(await screen.findByText('Reached')).toBeInTheDocument();
    mock.on('POST', opsPaths.backupTest, () =>
      reply(200, { ok: false, initialised: false, error: 'wrong_password' }),
    );
    await user.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByText('Wrong password')).toBeInTheDocument();
    expect(screen.getByText(/made with another password/)).toBeInTheDocument();
  });

  it('runs a backup now', async () => {
    const { user, mock } = await renderApp('/admin/backups');
    await user.click(await screen.findByRole('button', { name: 'Run now' }));
    await waitFor(() => expect(mock.lastCall('POST', opsPaths.backupRun)).toBeTruthy());
    expect(
      await screen.findByText('Backup started. It shows in the runs below.'),
    ).toBeInTheDocument();
  });

  it('lists the runs grouped by day, and explains the bad ones in words', async () => {
    await renderApp('/admin/backups');
    const runs = await screen.findByRole('list', { name: 'Backup runs' });
    expect(within(runs).getByText(/much smaller than the last good one/)).toBeInTheDocument();
    expect(within(runs).getByText(/Couldn't reach the backup storage/)).toBeInTheDocument();
    expect(within(runs).getAllByText(/^Today, |^Yesterday, /).length).toBeGreaterThan(0);
  });

  it('filters the runs by status from the URL', async () => {
    await renderApp('/admin/backups?f.status=failed');
    const runs = await screen.findByRole('list', { name: 'Backup runs' });
    await waitFor(() => expect(within(runs).getAllByText('Failed')).toHaveLength(1));
    expect(within(runs).queryByText('Needs a look')).not.toBeInTheDocument();
  });

  it('lists the snapshots read-only, and says restoring is a command', async () => {
    await renderApp('/admin/backups');
    const list = await screen.findByRole('list', { name: 'Snapshots' });
    expect(within(list).getAllByText(/Nightly|Run now|Before upgrade/).length).toBeGreaterThan(0);
    expect(screen.getByText('kept admin restore')).toBeInTheDocument();
  });

  it('says why nothing can be changed over plain HTTP', async () => {
    const state = ownerScenario();
    ops(state).https = false;
    const { user } = await renderApp('/admin/backups', { state });
    expect(await screen.findByRole('button', { name: 'Test' })).toBeDisabled();
    expect(screen.getByText(/can only be changed over HTTPS/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('Admin → Settings switches the update check', async () => {
    const { user, mock } = await renderApp('/admin/settings');
    const toggle = await screen.findByRole('switch', { name: /Check for new versions/ });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await waitFor(() =>
      expect(mock.lastCall('PUT', '/api/v1/admin/settings')?.body).toEqual({ updateCheck: false }),
    );
  });

  it('Admin → Settings shows the update check locked by the environment', async () => {
    const state = ownerScenario();
    ops(state).updates = { ...ops(state).updates, locked: true };
    await renderApp('/admin/settings', { state });
    expect(await screen.findByRole('switch', { name: /Check for new versions/ })).toBeDisabled();
  });

  describe('in the Home Assistant app', () => {
    const appState = () => {
      const state = ownerScenario();
      state.admin.status.homeAssistant = true;
      return state;
    };
    afterEach(() => {
      document.head.querySelector('meta[name="kept-ingress"]')?.remove();
    });

    it('says Home Assistant backs Kept up, with no target, Test, Run now or runs', async () => {
      await renderApp('/admin/backups', { state: appState() });
      expect(await screen.findByText('Home Assistant backs up Kept')).toBeInTheDocument();
      expect(
        screen.getByText(/the database, photos and files, and Kept's keys/),
      ).toBeInTheDocument();
      for (const name of ['Edit', 'Test', 'Run now', 'Save']) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
      }
      expect(screen.queryByText('Runs')).not.toBeInTheDocument();
      expect(screen.queryByText('No backup configured')).not.toBeInTheDocument();
      expect(screen.queryByText(/Last good backup/)).not.toBeInTheDocument();
      // On Kept's own address Home Assistant's address isn't known: the words, no link.
      expect(screen.getByText(/Settings → System → Backups/)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Settings → System → Backups/ })).toBeNull();
    });

    it('puts the refusal in words, should a request still get one', async () => {
      await activateLocale('en');
      const wrapper = ({ children }: { children: ReactNode }) => (
        <AppProviders locale="en">{children}</AppProviders>
      );
      const { result } = renderHook(() => useBackupErrorText(), { wrapper });
      const refusal = new ApiError(409, 'home_assistant_backups', 'x');
      expect(result.current(refusal)).toBe(
        'Home Assistant backs up Kept here: take or schedule backups in Home Assistant.',
      );
    });

    it('links to Home Assistant’s backups in the top window from the sidebar', async () => {
      const meta = document.createElement('meta');
      meta.name = 'kept-ingress';
      meta.content = '1';
      document.head.append(meta);
      await renderApp('/admin/backups', { state: appState() });
      const link = await screen.findByRole('link', { name: 'Settings → System → Backups' });
      expect(link).toHaveAttribute('href', `${window.location.origin}/config/backup`);
      expect(link).toHaveAttribute('target', '_top');
    });
  });

  // #377: set up from this page alone, so the page says when the worker can't run it.
  describe('when the worker has no database owner login', () => {
    it('says why backups can’t run and what fixes it; Run now waits, Test still works', async () => {
      const state = ownerScenario();
      ops(state).settings.runner = 'no_owner_login';
      await renderApp('/admin/backups', { state });
      const title = await screen.findByText('Backups can’t run yet');
      // The title's sibling is the notice's body.
      const notice = title.parentElement;
      expect(notice?.textContent).toContain('Kept’s worker has no database owner login');
      expect(notice?.textContent).toContain(
        'download this version’s compose.yaml and run docker compose up -d again',
      );
      expect(notice?.textContent).toContain('With Helm, turn backup.enabled on.');
      expect(screen.getByRole('button', { name: 'Run now' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Test' })).toBeEnabled();
    });

    it('says nothing when the worker can back up, or before one has said', async () => {
      for (const runner of ['ready', null] as const) {
        const state = ownerScenario();
        ops(state).settings.runner = runner;
        const view = await renderApp('/admin/backups', { state });
        expect(await screen.findByRole('button', { name: 'Run now' })).toBeEnabled();
        expect(screen.queryByText('Backups can’t run yet')).not.toBeInTheDocument();
        view.unmount();
      }
    });

    it('puts the server’s refusal in words', async () => {
      await activateLocale('en');
      const wrapper = ({ children }: { children: ReactNode }) => (
        <AppProviders locale="en">{children}</AppProviders>
      );
      const { result } = renderHook(() => useBackupErrorText(), { wrapper });
      expect(result.current(new ApiError(409, 'backup_no_owner_login', 'x'))).toBe(
        'Backups can’t run yet: Kept’s worker has no database owner login.',
      );
    });
  });

  it('is for instance admins only', async () => {
    await renderApp('/admin/backups', { state: memberScenario() });
    expect(await screen.findByText('For instance admins')).toBeInTheDocument();
    expect(screen.queryByText('Runs')).not.toBeInTheDocument();
  });

  it('renders right to left in Arabic', async () => {
    await renderApp('/admin/backups', { locale: 'ar' });
    expect((await screen.findAllByRole('list')).length).toBeGreaterThan(0);
    expect(document.documentElement.dir).toBe('rtl');
    expectLogicalOnly();
  });
});
