import { ACTIVE_SOURCE_TYPES, SOURCE_KINDS } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { MAIL_LOCALES, type MailLocale, messageFor } from '../mail/messages.js';
import { renderMail } from '../mail/render.js';
import { digestPush, reminderPush } from './push.js';
import {
  longDay,
  REMINDER_COUNT,
  REMINDER_WORDS,
  type ReminderFacts,
  reminderWords,
  shortTitle,
} from './words.js';

// Every reminder text names the thing (or place), its path, the location and the local
// date, in every language: the immediate mail, the digest, and the push payload, for each
// source and each kind it produces. Money never appears (no field could carry it).

const PUBLIC_URL = 'https://kept.example.org';
const ctx = { publicUrl: PUBLIC_URL };

const NAMES: Record<MailLocale, { thing: string; path: string; location: string }> = {
  ar: { thing: 'مثقاب', path: 'المرآب › الرف', location: 'بيت العائلة' },
  de: { thing: 'Bohrmaschine', path: 'Garage › Regal', location: 'Zuhause' },
  en: { thing: 'Drill', path: 'Garage › Shelf', location: 'Home' },
  es: { thing: 'Taladro', path: 'Garaje › Estante', location: 'Casa' },
  fr: { thing: 'Perceuse', path: 'Garage › Étagère', location: 'Maison' },
  it: { thing: 'Trapano', path: 'Garage › Scaffale', location: 'Casa' },
  pl: { thing: 'Wiertarka', path: 'Garaż › Regał', location: 'Dom' },
  uk: { thing: 'Дриль', path: 'Гараж › Полиця', location: 'Дім' },
  vi: { thing: 'Máy khoan', path: 'Nhà xe › Kệ', location: 'Nhà' },
  zh: { thing: '电钻', path: '车库 › 置物架', location: '家' },
};

function facts(locale: MailLocale, f: Partial<ReminderFacts>): ReminderFacts {
  const n = NAMES[locale];
  return {
    sourceType: 'schedule',
    kind: 'due',
    title: 'Service',
    subject: { type: 'thing', name: n.thing, path: n.path },
    locationName: n.location,
    dueOn: '2026-10-17',
    dueValue: null,
    unit: null,
    link: '/t/0192f0c3-7c55-7000-8000-000000000002',
    ...f,
  };
}

/** Every source with every kind it produces. */
const CASES = ACTIVE_SOURCE_TYPES.flatMap((sourceType) =>
  SOURCE_KINDS[sourceType].map((kind) => ({ sourceType, kind })),
);

describe('reminder wording', () => {
  it.each(MAIL_LOCALES)('names the thing, its path, the location and the date in %s', (locale) => {
    const n = NAMES[locale];
    const day = longDay(REMINDER_WORDS[locale].tag, '2026-10-17');
    for (const c of CASES) {
      const f = facts(locale, c);
      const label = `${locale} ${c.sourceType} ${c.kind}`;

      const mail = messageFor({ kind: 'reminder', to: 'bruce@x.test', item: f }, locale, ctx);
      const text = renderMail(mail, locale, PUBLIC_URL).text;
      for (const part of [n.thing, n.path, n.location, day]) expect(text, label).toContain(part);
      expect(mail.action?.url, label).toBe(`${PUBLIC_URL}${f.link}`);
      expect(mail.footnote, label).toContain(`${PUBLIC_URL}/settings/me/notifications`);

      const push = reminderPush(locale, f, 'topic');
      const shown = `${push.title}\n${push.body}`;
      for (const part of [n.thing, n.path, n.location, day]) expect(shown, label).toContain(part);
      expect(push.url, label).toBe(f.link);
    }
  });

  it.each(MAIL_LOCALES)('lists every item of a digest with its own date in %s', (locale) => {
    const n = NAMES[locale];
    const items = [
      facts(locale, { sourceType: 'warranty', kind: 'expiring', dueOn: '2026-11-01' }),
      facts(locale, {
        sourceType: 'document',
        kind: 'expiring',
        title: 'Lease',
        subject: { type: 'location', name: n.location, path: null },
        dueOn: '2026-11-20',
      }),
    ];
    const mail = messageFor(
      { kind: 'reminder-digest', to: 'bruce@x.test', day: '2026-10-17', items },
      locale,
      ctx,
    );
    const text = renderMail(mail, locale, PUBLIC_URL).text;
    const tag = REMINDER_WORDS[locale].tag;
    for (const part of [
      n.thing,
      n.path,
      n.location,
      longDay(tag, '2026-11-01'),
      longDay(tag, '2026-11-20'),
    ]) {
      expect(text, locale).toContain(part);
    }
    expect(mail.subject).toContain(REMINDER_COUNT[locale](2));
    const push = digestPush(locale, items, '2026-10-17');
    expect(push.body.split('\n')).toHaveLength(2);
  });

  it('separates a line with a comma, the Arabic comma in Arabic, never the middle dot (#459)', () => {
    for (const locale of Object.keys(REMINDER_WORDS) as MailLocale[]) {
      const w = REMINDER_WORDS[locale];
      const comma = locale === 'ar' ? '، ' : ', ';
      const f = facts(locale, {});
      const n = NAMES[locale];
      expect(w.where(f), locale).toBe(`${n.path}${comma}${n.location}`);
      expect(shortTitle(w, f), locale).toBe(`${w.label(f)}${comma}${n.thing}`);
      const push = digestPush(locale, [f, f], '2026-10-17');
      expect(push.title, locale).toBe(`Kept${comma}${REMINDER_COUNT[locale](2)}`);
      for (const text of [w.where(f), shortTitle(w, f), push.title, push.body])
        expect(text, locale).not.toContain('\u00b7');
    }
  });

  it('writes a reading for a unit schedule, and a short title for the calendar and push', () => {
    const f = facts('en', { dueOn: null, dueValue: '60000', unit: 'km', title: 'Oil change' });
    expect(REMINDER_WORDS.en.headline(f)).toBe('Oil change for Drill is due at 60,000 km');
    expect(shortTitle(REMINDER_WORDS.en, f)).toBe('Oil change, Drill');
    expect(REMINDER_WORDS.en.headline(facts('en', { sourceType: 'loan', kind: 'overdue' }))).toBe(
      'Drill was due back on October 17, 2026',
    );
    // Arabic keeps Western digits, as all Kept mail does.
    expect(REMINDER_WORDS.ar.headline(facts('ar', { kind: 'overdue' }))).toMatch(/17/);
  });

  it('says when a stale meter was last read, by its label or its kind', () => {
    const f = (locale: MailLocale, meter: ReminderFacts['meter']) =>
      facts(locale, { sourceType: 'reading_stale', title: null, dueOn: '2026-10-17', meter });
    const odo = { kind: 'distance' as const, label: null, readOn: '2026-09-17' };
    expect(REMINDER_WORDS.en.headline(f('en', odo))).toBe(
      'The odometer on Drill was last read on September 17, 2026',
    );
    expect(REMINDER_WORDS.en.label(f('en', odo))).toBe('Reading needed');
    expect(
      REMINDER_WORDS.en.headline(f('en', { kind: 'hours', label: 'Engine', readOn: null })),
    ).toBe('“Engine” on Drill needs a reading on October 17, 2026');
    expect(REMINDER_WORDS.de.headline(f('de', { ...odo, kind: 'hours' }))).toBe(
      'Der Betriebsstundenzähler von Bohrmaschine wurde zuletzt am 17. September 2026 abgelesen',
    );
    for (const locale of MAIL_LOCALES) {
      expect(REMINDER_WORDS[locale].headline(f(locale, odo)), locale).toContain('17');
      expect(REMINDER_WORDS[locale].headline(f(locale, odo)), locale).toContain(
        NAMES[locale].thing,
      );
    }
  });

  it('writes dates and readings for the person’s region, the words in their language (#500)', () => {
    const odo = facts('en', {
      sourceType: 'schedule',
      dueOn: null,
      dueValue: '60000',
      unit: 'km',
      title: 'Oil change',
    });
    const loan = facts('en', { sourceType: 'loan', kind: 'overdue' });
    // No region, or the language's usual one: as before.
    expect(reminderWords('en', null)).toBe(REMINDER_WORDS.en);
    expect(reminderWords('en', 'US')).toBe(REMINDER_WORDS.en);
    // English in Germany: the day before the month, German grouping, English words.
    const de = reminderWords('en', 'DE');
    expect(de.headline(loan)).toBe('Drill was due back on 17 October 2026');
    expect(de.headline(odo)).toBe('Oil change for Drill is due at 60.000 km');
    const stale = facts('en', {
      sourceType: 'reading_stale',
      title: null,
      meter: { kind: 'distance', label: null, readOn: '2026-09-17' },
    });
    expect(de.headline(stale)).toBe('The odometer on Drill was last read on 17 September 2026');
    // Arabic keeps Western digits in any region, as all Kept mail does.
    expect(reminderWords('ar', 'MA').headline(facts('ar', { kind: 'overdue' }))).toMatch(/17/);
  });

  it('counts in each language, Arabic and Ukrainian with their plural forms', () => {
    expect(REMINDER_COUNT.en(1)).toBe('1 reminder');
    expect(REMINDER_COUNT.en(3)).toBe('3 reminders');
    expect(REMINDER_COUNT.ar(1)).toBe('تذكير واحد');
    expect(REMINDER_COUNT.ar(2)).toBe('تذكيران');
    expect(REMINDER_COUNT.ar(3)).toBe('3 تذكيرات');
    expect(REMINDER_COUNT.ar(11)).toBe('11 تذكيرًا');
    expect(REMINDER_COUNT.de(2)).toBe('2 Erinnerungen');
    expect(REMINDER_COUNT.vi(1)).toBe('1 lời nhắc');
    expect(REMINDER_COUNT.vi(5)).toBe('5 lời nhắc');
    expect(REMINDER_COUNT.zh(1)).toBe('1 条提醒');
    expect(REMINDER_COUNT.zh(5)).toBe('5 条提醒');
    // Polish: 1 takes one form, 2 to 4, 22 to 24 and fractions another, 0, 5 to 21 (12 and 14
    // among them) and 25 the third.
    expect(REMINDER_COUNT.pl(0)).toBe('0 przypomnień');
    expect(REMINDER_COUNT.pl(1)).toBe('1 przypomnienie');
    expect(REMINDER_COUNT.pl(2)).toBe('2 przypomnienia');
    expect(REMINDER_COUNT.pl(5)).toBe('5 przypomnień');
    expect(REMINDER_COUNT.pl(12)).toBe('12 przypomnień');
    expect(REMINDER_COUNT.pl(14)).toBe('14 przypomnień');
    expect(REMINDER_COUNT.pl(22)).toBe('22 przypomnienia');
    expect(REMINDER_COUNT.pl(25)).toBe('25 przypomnień');
    expect(REMINDER_COUNT.pl(1.5)).toBe('1,5 przypomnienia');
    expect(REMINDER_COUNT.es(1)).toBe('1 recordatorio');
    expect(REMINDER_COUNT.es(2)).toBe('2 recordatorios');
    // Ukrainian: 1 and 21 take one form, 2 to 4 another that reads the same, 5 and 11 the third.
    expect(REMINDER_COUNT.uk(1)).toBe('1 нагадування');
    expect(REMINDER_COUNT.uk(3)).toBe('3 нагадування');
    expect(REMINDER_COUNT.uk(5)).toBe('5 нагадувань');
    expect(REMINDER_COUNT.uk(11)).toBe('11 нагадувань');
    expect(REMINDER_COUNT.uk(21)).toBe('21 нагадування');
  });
});
