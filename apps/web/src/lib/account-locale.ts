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
  isRegion,
  localeToSend,
  markLocaleSent,
  markRegionSent,
  regionToSend,
  setRegion,
  usePrefs,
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

/**
 * #500: the region dates and numbers are written for is the account's, on every device. An account
 * with one: this device follows it. An account without one: this device's region goes to it once
 * (a region chosen here, or the browser's), so mail, reminders and PDFs read as the app does.
 * `accountRegion` is `profile.region`; undefined until the account is known.
 */
export function useAccountRegion(accountRegion: string | null | undefined): void {
  const qc = useQueryClient();
  const { regionChoice } = usePrefs();
  useEffect(() => {
    if (accountRegion === undefined) return;
    if (accountRegion !== null) {
      if (isRegion(accountRegion) && accountRegion !== regionChoice) setRegion(accountRegion);
      return;
    }
    const region = regionToSend(accountRegion);
    if (!region) return;
    // Never in the way: a failure leaves mail as it was, and the next start tries again.
    void setAccountRegion(region)
      .then(() => {
        markRegionSent(region);
        return qc.invalidateQueries({ queryKey: keys.me });
      })
      .catch(() => undefined);
  }, [accountRegion, regionChoice, qc]);
}
