import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseNumber } from '@/components/things/form-model';
import { currentFormatLocale, setDigits, setRegion, showLocale } from './prefs';
import { meterUnitLabel, useTypedNumber } from './units';

describe('meterUnitLabel', () => {
  it('reads km, mi and h in Arabic as the board writes them', () => {
    expect(meterUnitLabel('km', 'ar', 'ar-u-nu-arab')).toBe('كم');
    expect(meterUnitLabel('mi', 'ar', 'ar-u-nu-arab')).toBe('ميل');
    expect(meterUnitLabel('h', 'ar', 'ar-u-nu-arab')).not.toBe('h');
  });

  it('keeps English and any other unit as stored', () => {
    expect(meterUnitLabel('km', 'en')).toBe('km');
    expect(meterUnitLabel('h', 'en')).toBe('h');
    expect(meterUnitLabel('cycles', 'ar')).toBe('cycles');
  });

  it('is idempotent: a label read again stays the same', () => {
    const once = meterUnitLabel('km', 'ar');
    expect(meterUnitLabel(once, 'ar')).toBe(once);
  });
});

describe('useTypedNumber', () => {
  afterEach(() => {
    showLocale('en');
    setDigits('eastern');
    setRegion(null);
  });

  it('writes a prefilled number the way the reader types it, so it reads back unchanged', () => {
    const { result } = renderHook(() => useTypedNumber());
    // A distance converted between km and mi is kept to the thousandth (#385).
    expect(result.current(45210.125)).toBe('45210.125');
    act(() => showLocale('de'));
    expect(result.current(45210.125)).toBe('45210,125');
    expect(result.current('1400.50')).toBe('1400,5');
    expect(parseNumber(result.current('45210.125'), currentFormatLocale())).toBe(45210.125);
    act(() => {
      showLocale('ar');
      setDigits('eastern');
    });
    expect(result.current('1400.50')).toBe('١٤٠٠٫٥');
    expect(result.current(30)).toBe('٣٠');
    expect(result.current('')).toBe('');
  });

  it('follows the region: English for Germany writes a decimal comma (#500)', () => {
    const { result } = renderHook(() => useTypedNumber());
    act(() => setRegion('DE'));
    expect(result.current('51392.125')).toBe('51392,125');
  });
});
