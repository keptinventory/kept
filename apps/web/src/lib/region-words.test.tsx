/**
 * #500: a region changes how figures are written, never the words: English for Germany writes
 * "1,2M", "5 secs" and "kB" in English (en-DE), not German's "1,2 Mio." and "Sek.", and a number
 * field still speaks English.
 */
import { act, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useCompactCount } from '@/components/ai/ai-line';
import { useTokens } from '@/components/ai/labels';
import { CountStepper } from '@/components/boxcheck/count-stepper';
import { renderUI } from '@/test/render';
import { useBytes } from './format';
import { setDigits, showAccountRegion, showLocale } from './prefs';

beforeEach(() => {
  act(() => {
    showLocale('en');
    setDigits('western');
    showAccountRegion('DE');
  });
});
afterEach(() => {
  act(() => showAccountRegion(undefined));
});

describe('English for Germany', () => {
  it('writes compact counts and tokens with English words and the German decimal comma', () => {
    const count = renderHook(() => useCompactCount()).result.current;
    expect(count(1_234_567)).toBe('1,2M');
    expect(count(1_234_567)).not.toContain('Mio');
    expect(renderHook(() => useTokens()).result.current(2_500)).toBe('2,5K');
  });

  it('writes byte sizes with English units', () => {
    const bytes = renderHook(() => useBytes()).result.current;
    expect(bytes(316)).toBe('316 byte');
  });

  it('keeps a number field in English', async () => {
    await renderUI(<CountStepper value={2} max={3} onChange={() => {}} name="Drill" />);
    act(() => showAccountRegion('DE'));
    const field = screen.getByRole('textbox');
    // React Aria's own words for the field: "Number field", never German's "Nummernfeld".
    expect(field).toHaveAttribute('aria-roledescription', 'Number field');
  });
});
