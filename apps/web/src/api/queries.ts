/**
 * TanStack Query keys and hooks. Screens read through these; mutations invalidate by key prefix.
 * A 401 or 403 mfa_required is never retried: the session gate turns it into a redirect.
 */

import { QueryClient, useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { getMe, getSetupStatus, getVersion, listMySessions } from './account';
import {
  getAdminSettings,
  getAdminStatus,
  listAdminUsers,
  listAlerts,
  listFailedJobs,
} from './admin';
import { captureKeys } from './capture/queries';
import { isApiError } from './client';
import { householdKeys } from './household/queries';
import { inventoryKeys } from './inventory/queries';
import {
  getInvite,
  getLocation,
  getMembers,
  listDeletedLocations,
  listLocations,
} from './locations';
import type { LocationDetail } from './types';

export const keys = {
  version: ['version'] as const,
  setup: ['setup'] as const,
  me: ['me'] as const,
  sessions: ['me', 'sessions'] as const,
  /** Settings → Sign-in and security: passkeys and the authenticator app. */
  signIn: ['me', 'sign-in'] as const,
  locations: ['locations'] as const,
  /** Under `locations`, so invalidating the list refreshes it too. */
  deletedLocations: ['locations', 'deleted'] as const,
  location: (id: string) => ['locations', id] as const,
  members: (id: string) => ['locations', id, 'members'] as const,
  invite: (token: string) => ['invite', token] as const,
  admin: {
    all: ['admin'] as const,
    users: ['admin', 'users'] as const,
    settings: ['admin', 'settings'] as const,
    jobs: ['admin', 'jobs'] as const,
    alerts: ['admin', 'alerts'] as const,
    status: ['admin', 'status'] as const,
  },
  // Step 2: keys.places.*, keys.things.*, keys.search(params), … (api/inventory/queries.ts).
  ...inventoryKeys,
  // Step 3: keys.inbox.*, keys.ai.*, keys.labels.*, … (api/capture/queries.ts).
  ...captureKeys,
  // Step 4: keys.loans.*, keys.schedules.*, keys.notifications.*, … (api/household/queries.ts).
  ...householdKeys,
};

/** Retry transient failures twice; never retry what a retry can't fix. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  // One definition, so tests and main.tsx agree.
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 30_000, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
}

export const useVersion = () =>
  useQuery({ queryKey: keys.version, queryFn: getVersion, staleTime: Number.POSITIVE_INFINITY });
export const useSetupStatus = () => useQuery({ queryKey: keys.setup, queryFn: getSetupStatus });
export const useMe = () => useQuery({ queryKey: keys.me, queryFn: getMe });
export const useMySessions = () => useQuery({ queryKey: keys.sessions, queryFn: listMySessions });
const shownLocations = (all: LocationDetail[]) => all.filter((l) => !l.hidden);
/** The locations the person works in: a hidden Personal (#392) left out. What a menu, a picker, a
 * filter or a list offers. To look up a location by id, where a direct link may have led to the
 * hidden one, use useAllLocations. */
export const useLocations = (enabled = true) =>
  useQuery({
    queryKey: keys.locations,
    queryFn: listLocations,
    select: shownLocations,
    enabled,
  });
/** For a list page: what useLocations() gives, and a hidden Personal while the address narrows the
 * list to it (`f.location`, `loc`: the links on its own page), so its filter, name and actions hold. */
export const useLocationsInView = () => {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const named = JSON.stringify([search['f.location'], search.loc]);
  return useQuery({
    queryKey: keys.locations,
    queryFn: listLocations,
    select: (all: LocationDetail[]) => all.filter((l) => !l.hidden || named.includes(l.id)),
  });
};
/** Every location the session can see, a hidden Personal too (its `hidden` says so). What a record's
 * location is looked up in: a direct link can lead to one in a hidden Personal. */
export const useAllLocations = () => useQuery({ queryKey: keys.locations, queryFn: listLocations });
/** The caller's own deleted locations still in their grace period (D149). */
export const useDeletedLocations = () =>
  useQuery({ queryKey: keys.deletedLocations, queryFn: listDeletedLocations });
/** One location; waits while `id` is still unknown (a page that reads it from its thing or place). */
export const useLocation = (id: string) =>
  useQuery({ queryKey: keys.location(id), queryFn: () => getLocation(id), enabled: !!id });
export const useMembers = (id: string) =>
  useQuery({ queryKey: keys.members(id), queryFn: () => getMembers(id) });
export const useInvitePreview = (token: string | null) =>
  useQuery({
    queryKey: keys.invite(token ?? ''),
    queryFn: () => getInvite(token ?? ''),
    enabled: !!token,
  });
export const useAdminUsers = () =>
  useQuery({ queryKey: keys.admin.users, queryFn: () => listAdminUsers() });
export const useAdminSettings = () =>
  useQuery({ queryKey: keys.admin.settings, queryFn: getAdminSettings });
export const useFailedJobs = () => useQuery({ queryKey: keys.admin.jobs, queryFn: listFailedJobs });
export const useAlerts = () => useQuery({ queryKey: keys.admin.alerts, queryFn: listAlerts });
export const useAdminStatus = () =>
  useQuery({ queryKey: keys.admin.status, queryFn: getAdminStatus });
