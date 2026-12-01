/**
 * #474: a language picked on this device before it reached the account (picked signed out, or
 * before 1.14.6 kept it on the account) goes to the account once, quietly, so mail follows it.
 * Only a picked language: a device that follows its browser sends nothing.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { setAccountLocale, setAccountRegion } from '@/api/account';
import { keys } from '@/api/queries';
import {
  forgetLegacyRegion,
  isRegion,
  legacyRegionToSend,
  localeToSend,
  markLocaleSent,
  showAccountRegion,
} from './prefs';

/** Call where the signed-in account is known; `accountLocale` is its `profile.locale`. */
export function useSendChosenLocale(accountLocale: string | undefined): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (accountLocale === undefined) return;
    const locale = localeToSend(accountLocale);
    if (!locale) return;
    // Never in the way: a failure leaves mail as it was, and the next start tries again.
    void setAccountLocale(locale)
      .then(() => {
        markLocaleSent(locale);
        return qc.invalidateQueries({ queryKey: keys.me });
      })
      .catch(() => undefined);
  }, [accountLocale, qc]);
}

/** #500: a region on its way to an account, so a render meanwhile doesn't send it twice. */
let sending: string | null = null;

/**
 * #500: the region dates and numbers are written for is the account's, on every device, held in
 * memory only (never in this device's storage: the next person on a shared browser must not get
 * it). Nothing is saved to the account by itself: only an English region the person picked on this
 * device before 1.14.9 moves to an account without one, once (`legacyRegionToSend`). Without a
 * region, the app shows the browser's region in its language or the language's usual one, and
 * mail and PDFs the language's usual one. `accountRegion` is `profile.region`; undefined until the
 * account is known.
 */
export function useAccountRegion(accountRegion: string | null | undefined): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (accountRegion === undefined) return;
    showAccountRegion(isRegion(accountRegion) ? accountRegion : null);
    const region = legacyRegionToSend(accountRegion);
    if (!region || sending) return;
    sending = region;
    // Never in the way: a failure leaves the account as it was, and the next start tries again.
    void setAccountRegion(region)
      .then(() => {
        forgetLegacyRegion();
        return qc.invalidateQueries({ queryKey: keys.me });
      })
      .catch(() => undefined)
      .finally(() => {
        sending = null;
      });
  }, [accountRegion, qc]);
}
