/**
 * A rate is written as the region writes numbers (#500), as every other number is: English for
 * Germany gives 1.234,6512, every decimal kept.
 */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { activateLocale } from '@/i18n/i18n';
import { setRegion } from '@/lib/prefs';
import { useRateText } from './exchange-rates';

const wrapper = ({ children }: { children: ReactNode }) => (
  <AppProviders locale="en">{children}</AppProviders>
);

afterEach(() => {
  setRegion(null);
  localStorage.clear();
});

describe('useRateText', () => {
  it('writes English for Germany with German separators, every decimal kept', async () => {
    await activateLocale('en');
    setRegion('DE');
    const { result } = renderHook(() => useRateText(), { wrapper });
    expect(result.current('1234.6512')).toBe('1.234,6512');
  });

  it('writes English for the US with a decimal point', async () => {
    await activateLocale('en');
    setRegion('US');
    const { result } = renderHook(() => useRateText(), { wrapper });
    expect(result.current('1234.6512')).toBe('1,234.6512');
  });
});
