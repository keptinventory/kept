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
import { parseRate, useRateText } from './exchange-rates';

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

describe('parseRate', () => {
  it('reads a rate typed in German: "1.350" is 1350 and "48,65" has a decimal comma', () => {
    expect(parseRate('1.350', 'de-DE')).toBe('1350');
    expect(parseRate('48,65', 'de-DE')).toBe('48.65');
    expect(parseRate('1.234,6512', 'de-DE')).toBe('1234.6512');
    // A point that can only be decimal is one; one that could be either is refused.
    expect(parseRate('48.65', 'de-DE')).toBe('48.65');
    expect(parseRate('0.125', 'de-DE')).toBeNull();
  });

  it('reads English with a decimal point and grouping commas', () => {
    expect(parseRate('1,350', 'en-US')).toBe('1350');
    expect(parseRate('48.6500', 'en-US')).toBe('48.65');
    expect(parseRate('0.02057', 'en-US')).toBe('0.02057');
  });

  it('takes Eastern Arabic digits with ٫ in any language, and refuses what numeric(18,8) can’t hold', () => {
    expect(parseRate('٤٨٫٦٥', 'de-DE')).toBe('48.65');
    expect(parseRate('0', 'en-US')).toBeNull();
    expect(parseRate('-2', 'en-US')).toBeNull();
    expect(parseRate('0.000000001', 'en-US')).toBeNull();
    expect(parseRate('12345678901', 'en-US')).toBeNull();
    expect(parseRate('', 'en-US')).toBeNull();
  });
});
