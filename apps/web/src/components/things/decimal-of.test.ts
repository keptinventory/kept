/**
 * `decimalOf`: a reading, a quantity or an interval typed in the reader's format, read the way
 * `parseNumber` reads a number field (#677), so Log a reading and the thing's meters section read
 * the same text the same way.
 */
import { describe, expect, it } from 'vitest';
import { decimalOf, parseNumber } from './form-model';

describe('decimalOf', () => {
  it('in German reads "45.210" as 45210 and "45210,5" with a decimal comma', () => {
    expect(decimalOf('45.210', 'de-DE')).toBe('45210');
    expect(decimalOf('45210,5', 'de-DE')).toBe('45210.5');
    expect(decimalOf('1.234,5', 'de-DE')).toBe('1234.5');
    expect(decimalOf('0.125', 'de-DE')).toBeNull();
  });

  it('in English reads "45,210" as 45210 and "45210.5" with a decimal point', () => {
    expect(decimalOf('45,210', 'en-US')).toBe('45210');
    expect(decimalOf('45210.5', 'en-US')).toBe('45210.5');
    expect(decimalOf('45210.50', 'en-US')).toBe('45210.5');
  });

  it('takes Eastern Arabic digits in any language', () => {
    expect(decimalOf('٤٥٢١٠٫٥', 'de-DE')).toBe('45210.5');
    expect(decimalOf('٤٥٢١٠', 'en-US')).toBe('45210');
  });

  it("is '' for nothing and null for what isn't a number or is below zero", () => {
    expect(decimalOf('  ', 'de-DE')).toBe('');
    expect(decimalOf('-5', 'en-US')).toBeNull();
    expect(decimalOf('five', 'en-US')).toBeNull();
  });

  it('agrees with parseNumber, the meters section’s reading, on every input', () => {
    for (const locale of ['de-DE', 'en-US', 'fr-FR', 'ar-EG'])
      for (const s of ['45.210', '45,210', '45210,5', '45210.5', '1.234,5', '0.125', '٤٥٬٢١٠']) {
        const d = decimalOf(s, locale);
        const n = parseNumber(s, locale);
        expect(d === null ? Number.NaN : Number(d)).toEqual(n);
      }
  });
});
