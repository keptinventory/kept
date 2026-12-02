import type { BackupRunner } from '@kept/shared';
import type pg from 'pg';
import { withSystem } from '../db/scope.js';

// Whether the process that runs the jobs can back up (#377). A backup dumps the database as its
// owner (D186), so the worker needs KEPT_OWNER_DATABASE_URL; the process that serves Admin →
// Backups may be another one (a split deployment), whose own environment says nothing about the
// worker's. So the worker records it at each start, in `instance_settings.backup_runner`
// (kept_system's, 0006's system_all; instance admins read it through 0055's app_admin), and the
// page and "Run now" read it there. It holds a boolean and a time, never a login.

export const BACKUP_RUNNER_KEY = 'backup_runner';

type Stored = { ownerLogin: boolean; at: string };

/** Records, as kept_system, whether this worker holds the owner login. */
export async function recordBackupRunner(system: pg.Pool, ownerLogin: boolean): Promise<void> {
  const value: Stored = { ownerLogin, at: new Date().toISOString() };
  await withSystem(system, (_tx, client) =>
    client.query(
      `INSERT INTO public.instance_settings (key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      [BACKUP_RUNNER_KEY, JSON.stringify(value)],
    ),
  );
}

/** What the last worker to start recorded; null when none of this version has started. */
export async function readBackupRunner(
  client: Pick<pg.ClientBase, 'query'>,
): Promise<BackupRunner> {
  const { rows } = await client.query<{ value: unknown }>(
    'SELECT value FROM public.instance_settings WHERE key = $1',
    [BACKUP_RUNNER_KEY],
  );
  const value = rows[0]?.value as Partial<Stored> | undefined;
  if (typeof value?.ownerLogin !== 'boolean') return null;
  return value.ownerLogin ? 'ready' : 'no_owner_login';
}
