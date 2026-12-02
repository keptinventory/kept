/**
 * The condition report's dates follow the region (#500), as every other date does: English for
 * Germany writes the day first and a 24-hour time.
 */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { activateLocale } from '@/i18n/i18n';
import { setRegion } from '@/lib/prefs';
import { useConditionDates } from './labels';

const nbsp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const wrapper = ({ children }: { children: ReactNode }) => (
  <AppProviders locale="en">{children}</AppProviders>
);

afterEach(() => {
  setRegion(null);
  localStorage.clear();
});

describe('useConditionDates', () => {
  it('writes English for Germany the German way: day first, 24-hour time', async () => {
    await activateLocale('en');
    setRegion('DE');
    const { result } = renderHook(() => useConditionDates(), { wrapper });
    expect(nbsp(result.current.day('2026-09-01'))).toBe('1 Sept 2026');
    expect(nbsp(result.current.at('2026-09-01T12:32:00Z', 'Europe/Berlin'))).toBe(
      '1 Sept 2026, 14:32',
    );
  });

  it('writes English for the US with the month first', async () => {
    await activateLocale('en');
    setRegion('US');
    const { result } = renderHook(() => useConditionDates(), { wrapper });
    expect(nbsp(result.current.day('2026-09-01'))).toBe('Sep 1, 2026');
  });
});
