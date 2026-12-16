import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderUI } from '@/test/render';
import { tokensOf, useFailureReason, waitSecondsOf } from './labels';

function Reason({ code }: { code: string }) {
  const why = useFailureReason();
  return <p>{why('provider_error', code)}</p>;
}

describe('useFailureReason', () => {
  it("names a request over the plan's per-minute limit (too_large), not a generic error", async () => {
    await renderUI(<Reason code="too_large" />);
    expect(
      screen.getByText('the request was more than the plan allows in one minute'),
    ).toBeInTheDocument();
  });

  it('says a call cut short by Kept stopping was Kept restarting, not a provider timeout (#688)', async () => {
    await renderUI(<Reason code="interrupted" />);
    expect(screen.getByText('Kept was restarting')).toBeInTheDocument();
    expect(screen.queryByText('the provider timed out')).toBeNull();
  });

  it('keeps the generic line for an error code it does not know', async () => {
    await renderUI(<Reason code="something_new" />);
    expect(
      screen.queryByText('the request was more than the plan allows in one minute'),
    ).toBeNull();
  });
});

describe('tokensOf', () => {
  it('reads tokens in the reader’s format: "1.000.000" is a million in German, never one', () => {
    expect(tokensOf('1.000.000', 'de-DE')).toBe(1_000_000);
    expect(tokensOf('1.000', 'de-DE')).toBe(1000);
    expect(tokensOf('1,000,000', 'en-US')).toBe(1_000_000);
    expect(tokensOf('1 000 000', 'fr-FR')).toBe(1_000_000);
    expect(tokensOf('1_000_000', 'en-US')).toBe(1_000_000);
    expect(tokensOf('٢٠٠٠٠', 'ar-EG')).toBe(20000);
  });

  it('is null for nothing, a fraction, zero or below', () => {
    expect(tokensOf('', 'en-US')).toBeNull();
    expect(tokensOf('2,5', 'de-DE')).toBeNull();
    expect(tokensOf('0', 'en-US')).toBeNull();
    expect(tokensOf('-5', 'en-US')).toBeNull();
    expect(tokensOf('lots', 'en-US')).toBeNull();
  });
});

describe('waitSecondsOf', () => {
  it('reads seconds in the reader’s digits, 10 to 240 (#610)', () => {
    expect(waitSecondsOf('120', 'en-US')).toBe(120);
    expect(waitSecondsOf('١٢٠', 'ar-EG')).toBe(120);
    expect(waitSecondsOf(' 240 ', 'de-DE')).toBe(240);
    expect(waitSecondsOf('10', 'en-US')).toBe(10);
  });

  it('is null for nothing, a fraction, or outside 10 to 240', () => {
    for (const s of ['', '9', '241', '90,5', '1.5', 'slow', '-80']) {
      expect(waitSecondsOf(s, 'en-US'), s).toBeNull();
    }
  });
});
