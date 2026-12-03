/**
 * The installed app's shortcuts (#577) open /scan and /scan-session. Signed out, either goes
 * through the usual sign-in and lands on the scanner afterwards.
 */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { signedOutScenario } from '@/api/mock/fixtures';
import { findHeading, pathOf, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 15_000 });

describe('a shortcut opened signed out', () => {
  for (const path of ['/scan', '/scan-session'])
    it(`${path}: signs in, then lands on it`, async () => {
      const state = signedOutScenario();
      state.me.user.twoFactorEnabled = false;
      const { user, router } = await renderApp(path, { state });
      await findHeading('Sign in to Kept');
      expect(router.state.location.search).toMatchObject({ next: path });
      await user.type(screen.getByLabelText('Email or username'), 'peter');
      await user.type(screen.getByLabelText('Password'), 'correct horse battery');
      await user.click(screen.getByRole('button', { name: 'Sign in' }));
      await waitFor(() => expect(pathOf(router)).toBe(path));
    });
});
