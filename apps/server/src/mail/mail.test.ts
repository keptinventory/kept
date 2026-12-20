import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type TestDb, testDb } from '../../test/db.js';
import { MAILPIT_SMTP_URL, mailpitWait } from '../../test/mailpit.js';
import { ownerTx, seedTenant, seedUser, userEmail } from '../../test/tenancy.js';
import type { SecurityEvent } from '../auth/security.js';
import { notifyOwnerNewMember } from '../locations/membership-jobs.js';
import type { ReminderFacts } from '../notify/words.js';
import type { AdminAction, Mail, MailBody } from './mailer.js';
import { CHROME, MAIL_LOCALES, type MailLocale, mailLocale, messageFor } from './messages.js';
import { BRAND, renderMail } from './render.js';
import {
  createMailer,
  defaultFrom,
  profileLocaleLookup,
  type SmtpMailer,
  smtpMailer,
} from './transport.js';

// The mail transport: every kind in both languages, rendered safely, and delivered
// over SMTP to Mailpit in the recipient's language.

const PUBLIC_URL = 'http://kept.test';
const ctx = { publicUrl: PUBLIC_URL };

const SECURITY: SecurityEvent[] = [
  'passkey-added',
  'two-factor-disabled',
  'password-changed',
  'unverified-account-reset',
  'unverified-account-link',
  'email-confirmed-in-session',
];
const ADMIN: AdminAction[] = [
  'disabled',
  'enabled',
  'two-factor-reset',
  'signed-out-everywhere',
  'instance-admin-granted',
  'instance-admin-revoked',
  'password-reset-issued',
  'location-ownership-received',
  'location-ownership-moved',
];

/** A reminder's facts (notify/words.ts), with Latin names so only Arabic mail has Arabic. */
const REMINDER: ReminderFacts = {
  sourceType: 'schedule',
  kind: 'overdue',
  title: 'Boiler service',
  subject: { type: 'place', name: 'Kitchen', path: 'Ground floor' },
  locationName: 'Home',
  dueOn: '2031-01-15',
  dueValue: null,
  unit: null,
  link: '/p/0192f0c3-7c55-7000-8000-000000000001',
};

/** A backup-code notice (#419): Safari on an iPhone, in Cairo, nine codes left. */
function backupCodeUsed(
  facts: Partial<Extract<MailBody, { kind: 'backup-code-used' }>> = {},
): MailBody {
  return {
    kind: 'backup-code-used',
    to: 'a@x.test',
    at: '2031-01-15T14:05:00.000Z',
    timeZone: 'Africa/Cairo',
    browser: 'Safari',
    os: 'iPhone',
    left: 9,
    ...facts,
  };
}

/** One of every mail there is. */
const EVERY_MAIL: MailBody[] = [
  { kind: 'magic-link', to: 'a@x.test', url: `${PUBLIC_URL}/auth/confirm#token=t` },
  { kind: 'password-reset', to: 'a@x.test', url: `${PUBLIC_URL}/auth/reset#token=t` },
  { kind: 'email-change-confirm', to: 'a@x.test', url: `${PUBLIC_URL}/e#t`, newEmail: 'b@x.test' },
  { kind: 'email-change-verify', to: 'b@x.test', url: `${PUBLIC_URL}/e#t` },
  { kind: 'email-changed', to: 'a@x.test', newEmail: 'b@x.test' },
  {
    kind: 'account-deletion',
    to: 'a@x.test',
    purgeAfter: '2026-11-13T09:00:00.000Z',
    timezone: 'Africa/Cairo',
  },
  { kind: 'report-ready', to: 'a@x.test', report: 'inventory', place: 'Home', attached: true },
  ...(['admin', 'member', 'viewer'] as const).flatMap((role) =>
    ['Alfred', ''].map(
      (inviterName): MailBody => ({
        kind: 'invite',
        to: 'c@x.test',
        url: `${PUBLIC_URL}/invite#token=t`,
        locationName: 'Home',
        inviterName,
        role,
      }),
    ),
  ),
  { kind: 'sign-up-existing', to: 'a@x.test' },
  ...SECURITY.map((event): MailBody => ({ kind: 'security-notice', to: 'a@x.test', event })),
  // #419: each way the codes left are said, and a device named in full, in part or not at all.
  ...[0, 1, 2, 3, 9, 11, 21, 100].map((left): MailBody => backupCodeUsed({ left })),
  backupCodeUsed({ browser: 'Firefox', os: null }),
  backupCodeUsed({ browser: null, os: null, timeZone: 'Not/A_Zone' }),
  ...ADMIN.map(
    (action): MailBody => ({ kind: 'admin-action', to: 'a@x.test', action, locationName: 'Home' }),
  ),
  ...[true, false].map(
    (managed): MailBody => ({
      kind: 'owner-new-member',
      to: 'o@x.test',
      locationName: 'Home',
      memberName: 'Bruce',
      role: 'viewer',
      managed,
    }),
  ),
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'failed_jobs_rising',
    details: { failedLastHour: 7 },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'audit_default_partition',
    details: { rows: 3, oldest: '2031-01-02T00:00:00Z', newest: '2031-01-05T00:00:00Z' },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'llm_default_partition',
    details: { rows: 2, oldest: '2031-01-02T00:00:00Z', newest: '2031-01-05T00:00:00Z' },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'backup_failed',
    details: { error: 'pg_dump is version 9', lastOk: '2031-01-01T02:30:00Z' },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'backup_failed',
    details: { error: 'the target is not writable', lastOk: null },
  },
  // The reminder scan hasn't finished for 2 hours, or ever.
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'reminders_not_scanned',
    details: { lastOkAt: '2031-01-02T09:00:00.000Z', lastRunAt: '2031-01-02T11:45:00.000Z' },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'reminders_not_scanned',
    details: { lastOkAt: null, lastRunAt: '2031-01-02T11:45:00.000Z' },
  },
  // A location's webhook started failing.
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'webhook_failing',
    details: { webhookId: 'w', locationId: 'l', since: '2031-01-02T09:00:00.000Z' },
  },
  // The operations watch's alerts and the backup's size check.
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'backup_stale',
    details: { lastOkAt: '2031-01-02T02:40:00.000Z', hours: 40 },
  },
  { kind: 'admin-alert', to: 'admin@x.test', alert: 'backup_stale', details: { lastOkAt: null } },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'disk_space_low',
    details: { volume: 'data', usedRatio: 0.912, freeBytes: 1_500_000_000 },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'disk_space_low',
    details: { volume: 'backup', usedRatio: 0.86, freeBytes: 20_000_000_000 },
  },
  { kind: 'admin-alert', to: 'admin@x.test', alert: 'bucket_versioning_off', details: {} },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'restore_drill_due',
    details: { lastDrillAt: '2031-01-02T09:00:00.000Z' },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'restore_drill_due',
    details: { lastDrillAt: null },
  },
  { kind: 'admin-alert', to: 'admin@x.test', alert: 'backup_suspicious_size', details: {} },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'backup_verify_failed',
    details: { error: 'repository_check_failed' },
  },
  // The instance caps and a rejected instance key.
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'ai_instance_cap_warning',
    details: {
      scope: 'instance',
      target: '',
      unit: 'tokens',
      used: '2400000',
      limit: '3000000',
      currency: null,
      pausedUntil: null,
    },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'ai_instance_cap_reached',
    details: {
      scope: 'instance_account',
      target: 'Alfred',
      unit: 'money',
      used: '5.01',
      limit: '5',
      currency: 'USD',
      pausedUntil: '2031-02-01T00:00:00.000Z',
    },
  },
  {
    kind: 'admin-alert',
    to: 'admin@x.test',
    alert: 'ai_instance_key_rejected',
    details: { provider: 'Groq' },
  },
  // A location's money cap at 80%, a person's token cap at 100%.
  {
    kind: 'ai-cap',
    to: 'ibrahim@x.test',
    level: 80,
    cap: {
      scope: 'location',
      target: 'Home',
      unit: 'money',
      used: '4.0039',
      limit: '5',
      currency: 'USD',
      pausedUntil: null,
    },
  },
  {
    kind: 'ai-cap',
    to: 'louis@x.test',
    level: 100,
    cap: {
      scope: 'member',
      target: 'Louis',
      unit: 'tokens',
      used: '1000400',
      limit: '1000000',
      currency: null,
      pausedUntil: '2031-02-01T00:00:00.000Z',
    },
  },
  // Reminders, the digest, an ended membership, a channel's test and failure.
  { kind: 'reminder', to: 'bruce@x.test', item: REMINDER },
  {
    kind: 'reminder-digest',
    to: 'bruce@x.test',
    day: '2031-01-16',
    items: [
      REMINDER,
      {
        ...REMINDER,
        sourceType: 'loan',
        kind: 'overdue',
        title: null,
        subject: { type: 'thing', name: 'Drill', path: 'Garage › Shelf' },
        link: '/t/0192f0c3-7c55-7000-8000-000000000002',
      },
    ],
  },
  {
    kind: 'membership-ended',
    to: 'ibrahim@x.test',
    locationName: 'Home',
    memberName: 'Louis',
    role: 'member',
    endedOn: '2031-01-15',
  },
  { kind: 'channel-test', to: 'bruce@x.test' },
  { kind: 'channel-failing', to: 'bruce@x.test', label: 'Home Assistant', host: 'ha.example.org' },
  {
    kind: 'ai-summary',
    to: 'ibrahim@x.test',
    month: '2026-09',
    calls: 312,
    tokens: '812000',
    cost: [{ currency: 'USD', amount: '1.1234' }],
    unknownCostCalls: 2,
  },
  // The configuration notices.
  { kind: 'oidc-changed', to: 'louis@x.test', name: 'Home SSO' },
  { kind: 'oidc-changed', to: 'louis@x.test', name: null },
  { kind: 'smtp-changed', to: 'louis@x.test', sender: 'kept@example.org' },
  { kind: 'ai-provider-changed', to: 'louis@x.test', provider: 'groq' },
];

const ARABIC = /[؀-ۿ]/;

describe('the message table', () => {
  it('maps profile locales to a mail language', () => {
    expect(mailLocale('ar-EG')).toBe('ar');
    expect(mailLocale('ar')).toBe('ar');
    expect(mailLocale('AR_sa')).toBe('ar');
    expect(mailLocale('en-GB')).toBe('en');
    // Every other language by its language subtag.
    expect(mailLocale('fr')).toBe('fr');
    expect(mailLocale('fr-CA')).toBe('fr');
    expect(mailLocale('de-AT')).toBe('de');
    expect(mailLocale('it_IT')).toBe('it');
    expect(mailLocale('es')).toBe('es');
    expect(mailLocale('es-MX')).toBe('es');
    expect(mailLocale('uk-UA')).toBe('uk');
    expect(mailLocale('vi_VN')).toBe('vi');
    expect(mailLocale('zh-CN')).toBe('zh');
    expect(mailLocale('pl-PL')).toBe('pl');
    expect(mailLocale('pt')).toBe('en');
    expect(mailLocale('')).toBe('en');
    expect(mailLocale(null)).toBe('en');
  });

  it('says every kind in every language, with nothing left blank', () => {
    const kinds = new Set(EVERY_MAIL.map((m) => m.kind));
    // Every kind the Mail type has is in the fixture (a new kind must be added here).
    expect([...kinds].sort()).toEqual(
      [
        'admin-action',
        'admin-alert',
        'ai-cap',
        'ai-summary',
        'backup-code-used',
        'channel-failing',
        'channel-test',
        'membership-ended',
        'oidc-changed',
        'smtp-changed',
        'ai-provider-changed',
        'reminder',
        'reminder-digest',
        'email-change-confirm',
        'email-change-verify',
        'email-changed',
        'account-deletion',
        'report-ready',
        'invite',
        'magic-link',
        'owner-new-member',
        'password-reset',
        'security-notice',
        'sign-up-existing',
      ].sort(),
    );
    for (const locale of MAIL_LOCALES) {
      for (const mail of EVERY_MAIL) {
        const m = messageFor(mail, locale, ctx);
        const label = `${locale} ${mail.kind} ${JSON.stringify(mail)}`;
        expect(m.subject.trim(), label).not.toBe('');
        expect(m.paragraphs.length, label).toBeGreaterThan(0);
        for (const text of [m.subject, ...m.paragraphs, m.footnote ?? 'x']) {
          expect(text, label).not.toMatch(/undefined|NaN|\[object/);
        }
        if (locale === 'ar') expect(m.paragraphs.join(' '), label).toMatch(ARABIC);
        else expect(m.paragraphs.join(' '), label).not.toMatch(ARABIC);
        if ('url' in mail) expect(m.action?.url, label).toBe(mail.url);
      }
    }
  });

  it('writes every language beyond English and Arabic as its own text, never English left in', () => {
    for (const locale of ['de', 'es', 'fr', 'it', 'pl', 'uk', 'vi', 'zh'] as const) {
      for (const mail of EVERY_MAIL) {
        const en = messageFor(mail, 'en', ctx);
        const m = messageFor(mail, locale, ctx);
        const label = `${locale} ${mail.kind} ${JSON.stringify(mail)}`;
        expect(m.subject, label).not.toBe(en.subject);
        for (const [i, p] of m.paragraphs.entries()) expect(p, label).not.toBe(en.paragraphs[i]);
        if (en.action) expect(m.action?.label, label).not.toBe(en.action.label);
        // The product name is never translated.
        if (en.subject.includes('Kept')) expect(m.subject, label).toContain('Kept');
      }
    }
  });

  it('points alert and notice links at the web pages', () => {
    const [failing, audit] = EVERY_MAIL.filter((m) => m.kind === 'admin-alert');
    expect(messageFor(failing as MailBody, 'en', ctx).action?.url).toBe(`${PUBLIC_URL}/admin/jobs`);
    expect(messageFor(audit as MailBody, 'ar', ctx).action?.url).toBe(`${PUBLIC_URL}/admin/status`);
    expect(messageFor(audit as MailBody, 'en', ctx).paragraphs[0]).toContain(
      'January 2, 2031 to January 5, 2031',
    );
    const scan = EVERY_MAIL.find(
      (m) => m.kind === 'admin-alert' && m.alert === 'reminders_not_scanned',
    ) as MailBody;
    expect(messageFor(scan, 'en', ctx).action?.url).toBe(`${PUBLIC_URL}/admin/jobs`);
    expect(messageFor(scan, 'en', ctx).paragraphs[0]).toContain('January 2, 2031');
    expect(messageFor(scan, 'ar', ctx).subject).toBe('Kept: توقّف إرسال التذكيرات');
    expect(messageFor({ kind: 'sign-up-existing', to: 'a@x.test' }, 'en', ctx).action?.url).toBe(
      `${PUBLIC_URL}/signin`,
    );
  });
});

describe('the backup-code notice (#419)', () => {
  it('says when, on what, how many codes are left, and what to do', () => {
    // Written for the United Kingdom; English's usual region, the US, is below.
    const gb = { ...ctx, region: 'GB' };
    const m = messageFor(backupCodeUsed(), 'en', gb);
    expect(m).toEqual({
      subject: 'A backup code was used to sign in to your Kept account',
      paragraphs: [
        'A backup code was used to sign in to your Kept account on 15 January 2031 at 16:05 EET, from Safari on iPhone.',
        'You have 9 backup codes left.',
        'If you used it because your authenticator app is gone, set two-factor up again with a new app in Settings → Sign-in and security → Set up again. That gives you new backup codes too.',
      ],
      footnote:
        'If this wasn’t you, reset your password now from the sign-in page. Then make new backup codes in Settings → Sign-in and security → New backup codes (the old ones stop working), and sign out everywhere else in Settings → Sessions and devices → Sign out of all other devices.',
    });
    expect(messageFor(backupCodeUsed({ left: 1 }), 'en', ctx).paragraphs[1]).toBe(
      'You have 1 backup code left.',
    );
    expect(messageFor(backupCodeUsed({ left: 0 }), 'en', ctx).paragraphs[1]).toMatch(
      /^That was your last backup code\./,
    );
    // No device known, and a zone that doesn't exist: the time in UTC, and no "from".
    expect(
      messageFor(backupCodeUsed({ browser: null, os: null, timeZone: 'Not/A_Zone' }), 'en', gb)
        .paragraphs[0],
    ).toBe(
      'A backup code was used to sign in to your Kept account on 15 January 2031 at 14:05 UTC.',
    );
    expect(messageFor(backupCodeUsed({ os: null }), 'en', ctx).paragraphs[0]).toContain(
      'from Safari.',
    );
    // #500: with no region, English's usual one.
    expect(messageFor(backupCodeUsed(), 'en', ctx).paragraphs[0]).toContain(
      'on January 15, 2031 at 4:05',
    );
  });

  it('says the codes left in Arabic with its plural forms, and in Ukrainian with its own', () => {
    const ar = (left: number) => messageFor(backupCodeUsed({ left }), 'ar', ctx).paragraphs[1];
    expect(ar(1)).toBe('يتبقى لديك رمز احتياطي واحد.');
    expect(ar(2)).toBe('يتبقى لديك رمزان احتياطيان.');
    expect(ar(3)).toBe('يتبقى لديك 3 رموز احتياطية.');
    expect(ar(11)).toBe('يتبقى لديك 11 رمزًا احتياطيًا.');
    expect(ar(100)).toBe('يتبقى لديك 100 رمز احتياطي.');
    expect(ar(0)).toMatch(/^كان هذا آخر رمز احتياطي لديك\./);
    const uk = (left: number) => messageFor(backupCodeUsed({ left }), 'uk', ctx).paragraphs[1];
    expect(uk(1)).toBe('Залишився 1 резервний код.');
    expect(uk(3)).toBe('Залишилося 3 резервні коди.');
    expect(uk(9)).toBe('Залишилося 9 резервних кодів.');
    expect(uk(21)).toBe('Залишився 21 резервний код.');
  });

  it('says the codes left in Polish with its own plural forms, the verb too', () => {
    const pl = (left: number) => messageFor(backupCodeUsed({ left }), 'pl', ctx).paragraphs[1];
    expect(pl(1)).toBe('Został 1 kod zapasowy.');
    expect(pl(2)).toBe('Zostały 2 kody zapasowe.');
    expect(pl(5)).toBe('Zostało 5 kodów zapasowych.');
    expect(pl(12)).toBe('Zostało 12 kodów zapasowych.');
    expect(pl(22)).toBe('Zostały 22 kody zapasowe.');
    expect(pl(0)).toMatch(/^To był Twój ostatni kod zapasowy\./);
  });
});

describe('the operations alerts', () => {
  const STEP8 = [
    'backup_stale',
    'disk_space_low',
    'bucket_versioning_off',
    'restore_drill_due',
    'backup_suspicious_size',
    'backup_verify_failed',
    'webhook_failing',
  ];

  it('gives each its own text in every language, never the audit partition’s', () => {
    for (const locale of MAIL_LOCALES) {
      const audit = messageFor(
        EVERY_MAIL.find(
          (m) => m.kind === 'admin-alert' && m.alert === 'audit_default_partition',
        ) as MailBody,
        locale,
        ctx,
      ).subject;
      const subjects = new Set<string>();
      for (const kind of STEP8) {
        const mail = EVERY_MAIL.find((m) => m.kind === 'admin-alert' && m.alert === kind);
        expect(mail, kind).toBeDefined();
        const subject = messageFor(mail as MailBody, locale, ctx).subject;
        expect(subject, `${locale} ${kind}`).not.toBe(audit);
        subjects.add(subject);
      }
      expect(subjects.size, locale).toBe(STEP8.length);
    }
  });

  it('says how full a disk is and which one', () => {
    const [data, backup] = EVERY_MAIL.filter(
      (m) => m.kind === 'admin-alert' && m.alert === 'disk_space_low',
    ) as MailBody[];
    const en = messageFor(data as MailBody, 'en', ctx);
    expect(en.subject).toContain('data disk');
    expect(en.paragraphs[0]).toBe('It is 91% full, with 1.5 GB left.');
    expect(messageFor(backup as MailBody, 'en', ctx).subject).toContain('backup disk');
    expect(messageFor(data as MailBody, 'fr', ctx).paragraphs[0]).toContain('1,5 Go');
    for (const locale of ['es', 'pl', 'uk', 'vi'] as const)
      expect(messageFor(data as MailBody, locale, ctx).paragraphs[0]).toContain('1,5');
  });
});

describe('counts in a sentence', () => {
  const failed = (n: number, locale: MailLocale) =>
    messageFor(
      {
        kind: 'admin-alert',
        to: 'a@x.test',
        alert: 'failed_jobs_rising',
        details: { failedLastHour: n },
      },
      locale,
      ctx,
    ).paragraphs[0];

  it('takes the Ukrainian form the number asks for', () => {
    expect(failed(1, 'uk')).toContain('1 фонове завдання завершилося');
    expect(failed(3, 'uk')).toContain('3 фонові завдання завершилися');
    expect(failed(5, 'uk')).toContain('5 фонових завдань завершилися');
    expect(failed(11, 'uk')).toContain('11 фонових завдань');
    expect(failed(21, 'uk')).toContain('21 фонове завдання завершилося');
  });

  it('takes the Polish form the number asks for, the verb too', () => {
    expect(failed(0, 'pl')).toContain('nie powiodło się 0 zadań w tle');
    expect(failed(1, 'pl')).toContain('nie powiodło się 1 zadanie w tle');
    expect(failed(2, 'pl')).toContain('nie powiodły się 2 zadania w tle');
    expect(failed(5, 'pl')).toContain('nie powiodło się 5 zadań w tle');
    expect(failed(12, 'pl')).toContain('nie powiodło się 12 zadań w tle');
    expect(failed(14, 'pl')).toContain('nie powiodło się 14 zadań w tle');
    expect(failed(22, 'pl')).toContain('nie powiodły się 22 zadania w tle');
    expect(failed(25, 'pl')).toContain('nie powiodło się 25 zadań w tle');
    expect(failed(1.5, 'pl')).toContain('nie powiodło się 1,5 zadania w tle');
  });

  it('takes the Spanish singular only for one', () => {
    expect(failed(1, 'es')).toContain('1 trabajo fallido');
    expect(failed(2, 'es')).toContain('2 trabajos fallidos');
  });

  it('writes dates and big numbers the way each new language does', () => {
    const cap = (locale: MailLocale) =>
      messageFor(
        {
          kind: 'ai-cap',
          to: 'a@x.test',
          level: 80,
          cap: {
            scope: 'user',
            target: '',
            unit: 'tokens',
            used: '1234567',
            limit: '2000000',
            currency: null,
            pausedUntil: null,
          },
        },
        locale,
        ctx,
      ).paragraphs[0];
    expect(cap('es')).toContain('1.234.567');
    expect(cap('vi')).toContain('1.234.567');
    expect(cap('uk')).toContain('1\u00a0234\u00a0567');
    expect(cap('pl')).toContain('1\u00a0234\u00a0567');
    const when = (locale: MailLocale) =>
      messageFor(
        {
          kind: 'account-deletion',
          to: 'a@x.test',
          purgeAfter: '2026-11-06T12:00:00.000Z',
          timezone: 'UTC',
        },
        locale,
        ctx,
      ).subject;
    expect(when('es')).toContain('6 de noviembre de 2026');
    expect(when('pl')).toContain('6 listopada 2026');
    expect(when('uk')).toContain('6 листопада 2026');
    expect(when('vi')).toContain('6 tháng 11, 2026');
    expect(when('zh')).toContain('2026年11月6日');
  });
});

describe('the region for dates and numbers (#500)', () => {
  const deletion = (locale: MailLocale, region?: string) =>
    messageFor(
      {
        kind: 'account-deletion',
        to: 'a@x.test',
        purgeAfter: '2026-11-10T12:00:00.000Z',
        timezone: 'UTC',
      },
      locale,
      { ...ctx, region: region ?? null },
    ).subject;
  const cap = (locale: MailLocale, region?: string) =>
    messageFor(
      {
        kind: 'ai-cap',
        to: 'a@x.test',
        level: 80,
        cap: {
          scope: 'user',
          target: '',
          unit: 'tokens',
          used: '1234567',
          limit: '2000000',
          currency: null,
          pausedUntil: null,
        },
      },
      locale,
      { ...ctx, region: region ?? null },
    ).paragraphs[0];

  it('writes English for Germany with the day first and German grouping', () => {
    expect(deletion('en')).toContain('November 10, 2026');
    expect(deletion('en', 'DE')).toContain('10 November 2026');
    expect(deletion('en', 'GB')).toContain('10 November 2026');
    expect(cap('en')).toContain('1,234,567');
    expect(cap('en', 'DE')).toContain('1.234.567');
  });

  it('writes Chinese for Germany with German grouping, in Chinese', () => {
    expect(cap('zh', 'DE')).toContain('1.234.567');
    expect(cap('zh')).toContain('1,234,567');
  });

  it('keeps Arabic mail in Western digits in any region', () => {
    expect(cap('ar', 'DE')).toContain('1,234,567');
    expect(deletion('ar', 'MA')).toMatch(/2026/);
  });

  it('writes a reminder for the region too', () => {
    const m = messageFor({ kind: 'reminder', to: 'a@x.test', item: REMINDER }, 'en', {
      ...ctx,
      region: 'DE',
    });
    expect(m.subject).toContain('15 January 2031');
  });
});

describe('the AI cap subject in French', () => {
  it.each(['user', 'account', 'instance', 'instance_account'] as const)(
    'reads as French for a %s cap: never "de le" or "de la"',
    (scope) => {
      const { subject } = messageFor(
        {
          kind: 'ai-cap',
          to: 'a@x.test',
          level: 80,
          cap: {
            scope,
            target: '',
            unit: 'tokens',
            used: '8',
            limit: '10',
            currency: null,
            pausedUntil: null,
          },
        },
        'fr',
        ctx,
      );
      expect(subject).toContain('80 %');
      expect(subject).not.toMatch(/\bde (le|la|l’)/);
    },
  );
});

describe('AI cap notices and alerts', () => {
  const alert = (kind: string) =>
    EVERY_MAIL.find((m) => m.kind === 'admin-alert' && m.alert === kind) as MailBody;
  const caps = EVERY_MAIL.filter((m) => m.kind === 'ai-cap');

  it('gives each AI alert its own text, never the audit partition’s', () => {
    const audit = messageFor(alert('audit_default_partition'), 'en', ctx).subject;
    for (const kind of [
      'ai_instance_cap_warning',
      'ai_instance_cap_reached',
      'ai_instance_key_rejected',
    ]) {
      for (const locale of MAIL_LOCALES) {
        const m = messageFor(alert(kind), locale, ctx);
        expect(m.subject, `${locale} ${kind}`).not.toBe(
          messageFor(alert('audit_default_partition'), locale, ctx).subject,
        );
        expect(m.action?.url).toBe(`${PUBLIC_URL}/admin/ai`);
      }
    }
    expect(messageFor(alert('ai_instance_key_rejected'), 'en', ctx).paragraphs[0]).toContain(
      'Groq rejected',
    );
    expect(audit).toContain('audit');
  });

  it('says how much of which cap, the pause date, and links to AI settings', () => {
    const [warning, reached] = caps as MailBody[];
    const w = messageFor(warning as MailBody, 'en', ctx);
    expect(w.subject).toBe('Kept: 80% of Home’s AI cap used this month');
    expect(w.paragraphs[0]).toContain('USD 4.0039 of USD 5');
    expect(w.action?.url).toBe(`${PUBLIC_URL}/settings/ai`);
    const r = messageFor(reached as MailBody, 'en', ctx);
    // #500: the date written out for the reader's region, never ISO.
    expect(r.subject).toBe('Kept: AI paused until February 1, 2031');
    expect(messageFor(reached as MailBody, 'en', { ...ctx, region: 'DE' }).subject).toBe(
      'Kept: AI paused until 1 February 2031',
    );
    expect(r.paragraphs[0]).toContain('1,000,400 of 1,000,000 tokens');
    expect(r.action?.label).toBe('Resume now');
    expect(messageFor(reached as MailBody, 'ar', ctx).paragraphs[0]).toContain('1,000,400');
  });
});

describe('renderMail', () => {
  const hostile: MailBody = {
    kind: 'invite',
    to: 'c@x.test',
    url: `${PUBLIC_URL}/invite#token=t`,
    locationName: '<img src=x onerror=alert(1)>',
    inviterName: '"Alfred" & co',
    role: 'member',
  };

  it('escapes every name a person chose in the HTML', () => {
    for (const locale of MAIL_LOCALES) {
      const { html, text } = renderMail(messageFor(hostile, locale, ctx), locale, PUBLIC_URL);
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(html).toContain('&quot;Alfred&quot; &amp; co');
      // The text part is plain: the name as typed.
      expect(text).toContain('<img src=x onerror=alert(1)>');
    }
  });

  it('sets the language and direction, and spells the link out in the text', () => {
    const cases: [MailLocale, string][] = [
      ['ar', 'dir="rtl"'],
      ['de', 'dir="ltr"'],
      ['en', 'dir="ltr"'],
      ['es', 'dir="ltr"'],
      ['fr', 'dir="ltr"'],
      ['it', 'dir="ltr"'],
      ['pl', 'dir="ltr"'],
      ['uk', 'dir="ltr"'],
      ['vi', 'dir="ltr"'],
      ['zh', 'dir="ltr"'],
    ];
    for (const [locale, dir] of cases) {
      const mail = EVERY_MAIL[0] as MailBody & { url: string };
      const { html, text, subject } = renderMail(messageFor(mail, locale, ctx), locale, PUBLIC_URL);
      expect(html.startsWith('<!doctype html>')).toBe(true);
      expect(html).toContain(`<html lang="${locale}" ${dir}>`);
      expect(text).toContain(mail.url);
      expect(text).toContain('kept.test');
      expect(subject).toBe(messageFor(mail, locale, ctx).subject);
    }
  });
});

describe('the branded HTML', () => {
  const SITE = 'https://keptinventory.info/';
  const every = MAIL_LOCALES.flatMap((locale) =>
    EVERY_MAIL.map((mail) => {
      const message = messageFor(mail, locale, ctx);
      return { locale, mail, message, ...renderMail(message, locale, PUBLIC_URL) };
    }),
  );
  const label = (locale: string, mail: MailBody) =>
    `${locale} ${mail.kind} ${JSON.stringify(mail)}`;

  /** WCAG contrast of two #RRGGBB colours. */
  const contrast = (a: string, b: string) => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  it('draws the mark and the KEPT wordmark in every mail, without an image', () => {
    for (const { locale, mail, html } of every) {
      const l = label(locale, mail);
      expect(html, l).toMatch(/<table[^>]*data-kept-mark=""[^>]*dir="ltr"/);
      expect(html, l).toMatch(/data-kept-tile=""[^>]*>[\s\S]*?>K<\/div>/);
      // The punched hole is a block, so it stays at the tape's top left in Arabic mail too.
      expect(html, l).toMatch(/class="k-hole" style="display:block;/);
      expect(html, l).toContain('>KEPT</td>');
      expect(html, l).not.toMatch(/<img|<svg|<picture|background-image|url\(/i);
    }
  });

  it('paints the action as an amber button with dark ink text, readable at 4.5:1', () => {
    expect(contrast(BRAND.amberInk, BRAND.amber)).toBeGreaterThanOrEqual(4.5);
    for (const { locale, mail, message, html } of every) {
      const l = label(locale, mail);
      if (!message.action) {
        expect(html, l).not.toContain('data-kept-action');
        continue;
      }
      // A one-cell table, as Outlook paints a cell's colour but not a link's padding.
      const start = html.search(/<table[^>]*data-kept-action=""/);
      expect(start, l).toBeGreaterThan(-1);
      const button = html.slice(start, html.indexOf('</a>', start));
      expect(button, l).toMatch(new RegExp(`^<table[^>]*bgcolor="${BRAND.amber}"`));
      expect(button, l).toMatch(new RegExp(`<td[^>]*background-color:${BRAND.amber}`));
      const link = button.match(/<a [^>]*>/)?.[0] ?? '';
      expect(link, l).toContain(`href="${message.action.url}"`);
      expect(link, l).toContain(`color:${BRAND.amberInk}`);
    }
  });

  it('keeps every colour pair readable, in light and in dark', () => {
    const pairs: [string, string][] = [
      [BRAND.light.ink, BRAND.light.surface],
      [BRAND.light.ink2, BRAND.light.surface],
      [BRAND.light.ink3, BRAND.light.paper],
      [BRAND.dark.ink, BRAND.dark.surface],
      [BRAND.dark.ink2, BRAND.dark.surface],
      [BRAND.dark.ink3, BRAND.dark.paper],
    ];
    for (const [fg, bg] of pairs) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThan(4.5);
  });

  it('links the footer to the instance and to keptinventory.info, in every language', () => {
    for (const { locale, mail, html } of every) {
      const l = label(locale, mail);
      expect(html, l).toMatch(new RegExp(`<a [^>]*href="${PUBLIC_URL}/"[^>]*>kept\\.test</a>`));
      expect(html, l).toMatch(new RegExp(`<a [^>]*href="${SITE}"[^>]*>keptinventory\\.info</a>`));
    }
    const abouts = new Set(MAIL_LOCALES.map((l) => CHROME[l].about('keptinventory.info')));
    expect(abouts.size).toBe(MAIL_LOCALES.length);
    expect(CHROME.ar.about('keptinventory.info')).toMatch(ARABIC);
  });

  it('points at no address but the instance’s own and keptinventory.info', () => {
    for (const { locale, mail, html } of every) {
      const urls = html.match(/https?:\/\/[^\s"'<>)]+/g) ?? [];
      expect(urls.length, label(locale, mail)).toBeGreaterThan(0);
      for (const url of urls) {
        expect(
          url === SITE || url.startsWith(`${PUBLIC_URL}/`),
          `${url} in ${label(locale, mail)}`,
        ).toBe(true);
      }
    }
  });

  it('declares light and dark, and repaints the page, card and text for dark', () => {
    const { html } = renderMail(messageFor(EVERY_MAIL[0] as MailBody, 'en', ctx), 'en', PUBLIC_URL);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('<meta name="supported-color-schemes" content="light dark">');
    const dark = html.match(/@media \(prefers-color-scheme: ?dark\)\{([\s\S]*?)\}\}/)?.[1] ?? '';
    for (const [cls, colour] of [
      ['k-page', BRAND.dark.paper],
      ['k-card', BRAND.dark.surface],
      ['k-ink', BRAND.dark.ink],
    ]) {
      expect(dark, cls).toMatch(new RegExp(`\\.${cls}[^{]*\\{[^}]*${colour}`));
      expect(html, cls).toContain(`class="${cls}`);
    }
  });

  it('lays the mail out in tables, right to left in Arabic with the mark left as drawn', () => {
    const { html } = renderMail(messageFor(EVERY_MAIL[0] as MailBody, 'ar', ctx), 'ar', PUBLIC_URL);
    expect(html).toContain('<html lang="ar" dir="rtl">');
    expect(html).toMatch(/<table role="presentation"[^>]*dir="rtl"/);
    expect(html).toContain('text-align:right');
    expect(html).not.toContain('text-align:left');
    expect(html).toMatch(/data-kept-mark=""[^>]*dir="ltr"/);
    const en = renderMail(messageFor(EVERY_MAIL[0] as MailBody, 'en', ctx), 'en', PUBLIC_URL);
    expect(en.html).toContain('text-align:left');
    expect(en.html).not.toMatch(/<div[^>]*max-width/);
  });

  it('keeps the text part plain, its footer naming the instance and keptinventory.info', () => {
    for (const { locale, mail, text } of every) {
      const l = label(locale, mail);
      const footer = text.slice(text.lastIndexOf('-- \n'));
      expect(footer, l).toBe(
        `-- \n${CHROME[locale].sentBy('kept.test')}\n${CHROME[locale].about(SITE)}\n`,
      );
      expect(text, l).not.toMatch(/<(table|td|a|p|div)\b|style=/);
    }
  });
});

describe('createMailer', () => {
  it('logs mail as due, by kind only, when KEPT_SMTP_URL is unset', async () => {
    const logged: object[] = [];
    const setup = createMailer(
      { KEPT_PUBLIC_URL: PUBLIC_URL },
      { logger: { warn: (obj: object) => logged.push(obj) } as never },
    );
    expect(setup.configured).toBe(false);
    await setup.mailer.send({ kind: 'magic-link', to: 'secret@x.test', url: 'http://t#token=s' });
    expect(logged).toEqual([{ mail: 'magic-link' }]);
    expect(JSON.stringify(logged)).not.toContain('secret');
  });

  it('defaults the From to no-reply at the public host', () => {
    expect(defaultFrom('https://kept.example.org/')).toBe('Kept <no-reply@kept.example.org>');
  });
});

describe('over SMTP, to Mailpit', () => {
  let db: TestDb;
  let smtp: SmtpMailer;
  const address = (label: string) => `${label}-${randomUUID()}@example.test`;

  beforeAll(async () => {
    db = await testDb();
    await db.reset();
    smtp = smtpMailer({
      url: MAILPIT_SMTP_URL,
      from: 'Kept <kept@kept.test>',
      publicUrl: PUBLIC_URL,
      localeOf: profileLocaleLookup(db.pools.system),
    });
  });

  afterAll(() => smtp.close());

  it('delivers a mail with both parts', async () => {
    const to = address('smtp');
    const url = `${PUBLIC_URL}/auth/confirm#token=abc`;
    await smtp.send({ kind: 'magic-link', to, url });
    const [msg] = await mailpitWait(to);
    expect(msg?.Subject).toBe('Your Kept sign-in link');
    expect(msg?.From).toEqual({ Name: 'Kept', Address: 'kept@kept.test' });
    expect(msg?.Text).toContain(url);
    expect(msg?.HTML).toContain(`href="${url}"`);
  });

  it("writes in the recipient's profile language, unless the mail names one", async () => {
    const user = await seedUser(db, 'arabic-reader');
    const to = await userEmail(db, user);
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.user_profiles (user_id, display_name, locale)
         VALUES ($1, 'Peter', 'ar-EG')
         ON CONFLICT (user_id) DO UPDATE SET locale = 'ar-EG'`,
        [user],
      ),
    );
    await smtp.send({ kind: 'security-notice', to, event: 'password-changed' });
    await smtp.send({ kind: 'security-notice', to, event: 'password-changed', locale: 'en' });
    const [ar, en] = await mailpitWait(to, 2);
    expect(ar?.Subject).toBe('تغيّرت كلمة مرورك على Kept');
    expect(ar?.HTML).toContain('dir="rtl"');
    expect(en?.Subject).toBe('Your Kept password was changed');
  });

  it("writes dates and numbers for the recipient's region, in their language (#500)", async () => {
    const user = await seedUser(db, 'region-reader');
    const to = await userEmail(db, user);
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.user_profiles (user_id, display_name, locale, region)
         VALUES ($1, 'Bruce', 'en', 'DE')
         ON CONFLICT (user_id) DO UPDATE SET locale = 'en', region = 'DE'`,
        [user],
      ),
    );
    await smtp.send({
      kind: 'ai-cap',
      to,
      level: 80,
      cap: {
        scope: 'user',
        target: '',
        unit: 'tokens',
        used: '1234567',
        limit: '2000000',
        currency: null,
        pausedUntil: null,
      },
    });
    const [msg] = await mailpitWait(to);
    expect(msg?.Text).toContain('1.234.567');
    expect(msg?.Text).toContain('tokens');
  });

  it("keeps the recipient's region when the mail names only their language, as AI notices do", async () => {
    const user = await seedUser(db, 'region-notice');
    const to = await userEmail(db, user);
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.user_profiles (user_id, display_name, locale, region)
         VALUES ($1, 'Bruce', 'en', 'DE')
         ON CONFLICT (user_id) DO UPDATE SET locale = 'en', region = 'DE'`,
        [user],
      ),
    );
    // ai/notices.ts names the language it read from the profile, without the region.
    await smtp.send({
      kind: 'ai-cap',
      to,
      locale: 'en',
      level: 80,
      cap: {
        scope: 'user',
        target: '',
        unit: 'tokens',
        used: '1234567',
        limit: '2000000',
        currency: null,
        pausedUntil: null,
      },
    });
    const [msg] = await mailpitWait(to);
    expect(msg?.Text).toContain('1.234.567');
  });

  it('takes a picked region over a regioned profile locale the mail names (#500)', async () => {
    const user = await seedUser(db, 'en-gb-picked-us');
    const to = await userEmail(db, user);
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.user_profiles (user_id, display_name, locale, region)
         VALUES ($1, 'Talia', 'en-GB', 'US')
         ON CONFLICT (user_id) DO UPDATE SET locale = 'en-GB', region = 'US'`,
        [user],
      ),
    );
    // ai/notices.ts names `user_profiles.locale` as it is: en-GB from sign-up.
    await smtp.send({
      kind: 'ai-cap',
      to,
      locale: 'en-GB',
      level: 100,
      cap: {
        scope: 'user',
        target: '',
        unit: 'tokens',
        used: '1234567',
        limit: '1000000',
        currency: null,
        pausedUntil: '2031-02-01T00:00:00.000Z',
      },
    });
    const [msg] = await mailpitWait(to);
    expect(msg?.Text).toContain('1,234,567');
    expect(msg?.Subject).toBe('Kept: AI paused until February 1, 2031');
  });

  it('writes day-first for a profile locale of en-GB with no region chosen', async () => {
    const user = await seedUser(db, 'en-gb-reader');
    const to = await userEmail(db, user);
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.user_profiles (user_id, display_name, locale)
         VALUES ($1, 'Louis', 'en-GB')
         ON CONFLICT (user_id) DO UPDATE SET locale = 'en-GB', region = NULL`,
        [user],
      ),
    );
    await smtp.send({
      kind: 'account-deletion',
      to,
      purgeAfter: '2026-11-10T12:00:00.000Z',
      timezone: 'UTC',
    });
    const [msg] = await mailpitWait(to);
    expect(msg?.Subject).toContain('10 November 2026');
  });

  it("mails the owner of a location about a new member, in the owner's language", async () => {
    const home = await seedTenant(db, 'owner-notice');
    const owner = await userEmail(db, home.userId);
    const joiner = await seedUser(db, 'joiner');
    await ownerTx(db, async (c) => {
      await c.query(`UPDATE public.user_profiles SET locale = 'ar-EG' WHERE user_id = $1`, [
        home.userId,
      ]);
      await c.query(
        `INSERT INTO public.user_profiles (user_id, display_name) VALUES ($1, 'Louis')
         ON CONFLICT (user_id) DO UPDATE SET display_name = 'Louis'`,
        [joiner],
      );
      await c.query(
        `INSERT INTO public.memberships (location_id, user_id, role) VALUES ($1, $2, 'member')`,
        [home.locationId, joiner],
      );
      await c.query(`UPDATE public.locations SET name = 'بيت العائلة' WHERE id = $1`, [
        home.locationId,
      ]);
    });
    const sent: Mail[] = [];
    const ok = await notifyOwnerNewMember(
      db.pools,
      { locationId: home.locationId, userId: joiner },
      undefined,
      {
        send: async (m) => {
          sent.push(m);
          await smtp.send(m);
        },
      },
    );
    expect(ok).toBe(true);
    expect(sent).toEqual([
      expect.objectContaining({
        kind: 'owner-new-member',
        to: owner,
        locale: 'ar-EG',
        locationName: 'بيت العائلة',
        memberName: 'Louis',
        role: 'member',
        managed: false,
      }),
    ]);
    const [msg] = await mailpitWait(owner);
    expect(msg?.Subject).toBe('انضمّ Louis إلى «بيت العائلة»');
  });

  it('rolls the notice back when the mail fails, so the retry starts clean', async () => {
    const home = await seedTenant(db, 'owner-notice-fail');
    const joiner = await seedUser(db, 'joiner-fail');
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.memberships (location_id, user_id, role) VALUES ($1, $2, 'viewer')`,
        [home.locationId, joiner],
      ),
    );
    await expect(
      notifyOwnerNewMember(db.pools, { locationId: home.locationId, userId: joiner }, undefined, {
        send: async () => {
          throw new Error('smtp down');
        },
      }),
    ).rejects.toThrow('smtp down');
    const { rows } = await db.pools.system.query(
      `SELECT count(*)::int AS n FROM public.audit_events
        WHERE location_id = $1 AND action = 'member.owner_notified'`,
      [home.locationId],
    );
    expect(rows[0].n).toBe(0);
  });
});
