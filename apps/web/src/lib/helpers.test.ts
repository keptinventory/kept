import { describe, expect, it } from 'vitest';
import { makeFormatter } from './format';
import { tokenFromHash } from './fragment';
import { currencyForLocale } from './labels';
import { safeNext } from './next';
import { secretOf } from './otp';
import { formatLocale } from './prefs';
import { grantableRoles } from './roles';
import { describeUserAgent } from './user-agent';

describe('tokenFromHash', () => {
  it.each([
    ['#token=abc123DEF', 'abc123DEF'],
    ['#K7q2Rm9TxVd4', 'K7q2Rm9TxVd4'],
    ['token=xyz789', 'xyz789'],
    ['', null],
    ['#', null],
    ['#token=', null],
    ['#<script>', null],
    ['#%', null],
    ['#K7q2Rm9TxVd4%E0%A4%A', null],
    // The `token=` form gets the same shape check: a link cut short reads as incomplete, not as
    // a token the server then calls invalid.
    ['#token=%', null],
    ['#token=%E0%A4%A', null],
    ['#token=K7q2Rm9TxVd4%E0%A4%A', null],
    ['#token=<script>', null],
    ['#token=mL4gic-T0ken_x', 'mL4gic-T0ken_x'],
  ])('%s → %s', (hash, token) => expect(tokenFromHash(hash)).toBe(token));
});

describe('safeNext', () => {
  it.each([
    ['/settings', '/settings'],
    ['/invite#abc', '/invite#abc'],
    ['//evil.example', undefined],
    ['/\\evil.example', undefined],
    ['https://evil.example', undefined],
    [42, undefined],
  ])('%s → %s', (v, out) => expect(safeNext(v)).toBe(out));
});

describe('currencyForLocale (same guess as the server)', () => {
  it.each([
    ['ar-EG', 'EGP'],
    ['en-GB', 'GBP'],
    ['fr-CA', 'CAD'],
    ['en-CA', 'CAD'],
    ['de-DE', 'EUR'],
    ['en-US', 'USD'],
    ['ar', 'USD'],
  ])('%s → %s', (tag, code) => expect(currencyForLocale(tag)).toBe(code));
});

describe('digits', () => {
  it('Eastern and Western Arabic digits, English always Western', () => {
    expect(makeFormatter(formatLocale('ar', 'eastern')).num(214)).toBe('٢١٤');
    expect(makeFormatter(formatLocale('ar', 'western')).num(214)).toBe('214');
    expect(makeFormatter(formatLocale('en', 'eastern')).num(214)).toBe('214');
  });
});

describe('small helpers', () => {
  it('secretOf groups the otpauth secret in fours', () => {
    expect(secretOf('otpauth://totp/Kept:a@b.c?secret=JBSWY3DPEHPK3PXP&issuer=Kept')).toBe(
      'JBSW Y3DP EHPK 3PXP',
    );
    expect(secretOf('not a uri')).toBe('');
  });

  it('grantableRoles: admin only for the owner', () => {
    expect(grantableRoles('owner')).toEqual(['admin', 'member', 'viewer']);
    expect(grantableRoles('admin')).toEqual(['member', 'viewer']);
    expect(grantableRoles('member')).toEqual([]);
  });

  it('describeUserAgent', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari/604.1',
      ),
    ).toEqual({ browser: 'Safari', os: 'iPhone', kind: 'phone' });
    expect(describeUserAgent(null)).toEqual({ browser: null, os: null, kind: 'computer' });
  });
});
