import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { activateLocale } from '@/i18n/i18n';
import { codesNotTakenBackText } from './undo';

beforeAll(async () => {
  await activateLocale('en');
});

afterEach(async () => {
  await activateLocale('en');
});

// The sentence after a Restore or an Undo that couldn't take back some of a place's codes (#436).
describe('codesNotTakenBackText', () => {
  it('says nothing when every code came back', () => {
    expect(codesNotTakenBackText(undefined)).toBeUndefined();
    expect(codesNotTakenBackText([])).toBeUndefined();
  });

  it('names one code, or up to three', () => {
    expect(codesNotTakenBackText(['A-1'])).toBe(
      'The code ⁨A-1⁩ is on something else now, so it stays there.',
    );
    expect(codesNotTakenBackText(['A-1', 'A-2', 'A-3'])).toBe(
      'The codes ⁨A-1⁩, ⁨A-2⁩, ⁨A-3⁩ are on something else now, so they stay there.',
    );
  });

  it('names the first three of many, then how many more', () => {
    const codes = Array.from({ length: 65 }, (_, i) => `C${i + 1}`);
    expect(codesNotTakenBackText(codes)).toBe(
      'The codes ⁨C1⁩, ⁨C2⁩, ⁨C3⁩ and 62 more are on something else now, so they stay there.',
    );
    expect(codesNotTakenBackText(['A-1', 'A-2', 'A-3', 'A-4'])).toBe(
      'The codes ⁨A-1⁩, ⁨A-2⁩, ⁨A-3⁩ and 1 more are on something else now, so they stay there.',
    );
  });

  it('in Arabic, with its own comma and digits', async () => {
    await activateLocale('ar');
    const codes = Array.from({ length: 65 }, (_, i) => `C${i + 1}`);
    expect(codesNotTakenBackText(codes)).toBe(
      'الرموز \u2068C1\u2069، \u2068C2\u2069، \u2068C3\u2069 و٦٢ رمزًا آخر على شيء آخر الآن، لذا تبقى هناك.',
    );
  });
});
