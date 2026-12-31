/**
 * Russian's `one` is also 21, 31, 101: those keep their number, and only exactly 1 is written
 * as a word. scripts/check-i18n.mjs fails a catalogue that loses it; this reads it back.
 */
import { plural } from '@lingui/core/macro';
import { beforeAll, describe, expect, it } from 'vitest';
import { activateLocale, i18n } from './i18n';

// Through an object, so the macro writes the same message as the screens do: `{0, plural, …}`.
const opened = (n: number) => {
  const link = { views: n };
  return plural(link.views, { 0: 'Not opened yet', one: 'Opened once', other: 'Opened # times' });
};
const everyMonths = (n: number) => {
  const every = { months: n };
  return plural(every.months, { one: 'Every month', other: 'Every # months' });
};

describe('a Russian plural', () => {
  beforeAll(async () => {
    await activateLocale('ru', 'western');
  });

  it('writes exactly one as a word', () => {
    expect(opened(1)).toBe('Открыто один раз');
    expect(everyMonths(1)).toBe('Ежемесячно');
  });

  it.each([
    [21, 'Открыто 21 раз'],
    [31, 'Открыто 31 раз'],
    [101, 'Открыто 101 раз'],
    [22, 'Открыто 22 раза'],
    [25, 'Открыто 25 раз'],
    [0, 'Ещё не открывали'],
  ])('keeps the number at %i', (n, text) => {
    expect(opened(n)).toBe(text);
  });

  it('keeps it in the month schedule too', () => {
    expect(i18n.locale).toBe('ru');
    expect(everyMonths(21)).toBe('Каждые 21 месяц');
    expect(everyMonths(5)).toBe('Каждые 5 месяцев');
  });
});
