import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type TestApp, testApp } from '../../test/app.js';
import { testDb } from '../../test/db.js';
import { NEVER_FOR_TOKENS, TOKEN_ROUTES, tokenAccessOf } from './access.js';

// The token column of the route catalogue: every entry names a real route, none
// is on the "never" list, and the user-level surfaces (the person's settings and profile, AI
// providers and keys, tokens and OAuth grants, the assistant) stay closed to tokens.

const db = await testDb();

describe('token access', () => {
  let t: TestApp;
  const routes = new Set<string>();

  beforeAll(async () => {
    t = await testApp(db, {
      onRoute: (route) => {
        const methods = Array.isArray(route.method) ? route.method : [route.method];
        for (const m of methods) routes.add(`${m} ${route.url}`);
      },
    });
  });
  afterAll(() => t.app.close());

  it('lists only routes that exist', () => {
    const missing = Object.keys(TOKEN_ROUTES).filter((r) => !routes.has(r));
    expect(missing, 'a token entry names a route that is not registered').toEqual([]);
  });

  it('opens nothing on the never list', () => {
    const never = Object.keys(TOKEN_ROUTES).filter((r) => {
      const url = r.split(' ')[1] ?? '';
      return NEVER_FOR_TOKENS.some((re) => re.test(url));
    });
    expect(never).toEqual([]);
  });

  it('keeps every user-level route closed to tokens', () => {
    const userLevel = [...routes].filter((r) =>
      /^\S+ \/api\/v1\/(me|ai|tokens|connections|oauth|assistant|admin|auth)(\/|$)/.test(r),
    );
    expect(userLevel.length).toBeGreaterThan(10);
    const open = userLevel.filter((r) => {
      const [method, url] = r.split(' ') as [string, string];
      return tokenAccessOf(method, url) !== 'none';
    });
    expect(open).toEqual([]);
    // A GET never needs a write token, and a write route is never open to a read one.
    for (const [route, access] of Object.entries(TOKEN_ROUTES)) {
      if (route.startsWith('GET ')) expect(access, route).toBe('read');
      else expect(access, route).toBe('write');
    }
  });

  it('opens the account registries a script names things with: list, read and create only', () => {
    for (const kind of ['brands', 'vendors', 'tags']) {
      expect(tokenAccessOf('GET', `/api/v1/accounts/:accountId/${kind}`), kind).toBe('read');
      expect(tokenAccessOf('GET', `/api/v1/${kind}/:id`), kind).toBe('read');
      expect(tokenAccessOf('POST', `/api/v1/accounts/:accountId/${kind}`), kind).toBe('write');
    }
    // Nothing edits, merges or deletes a registry row with a token (D58, D124).
    for (const kind of ['brands', 'vendors', 'people', 'tags']) {
      expect(tokenAccessOf('PATCH', `/api/v1/${kind}/:id`), kind).toBe('none');
      expect(tokenAccessOf('DELETE', `/api/v1/${kind}/:id`), kind).toBe('none');
      expect(tokenAccessOf('POST', `/api/v1/${kind}/:id/merge-into`), kind).toBe('none');
    }
  });

  it('opens a thing’s warranties to read and add; editing, deleting and claims stay closed', () => {
    const warranties = [...routes].filter((r) =>
      /\/(warranties|warranty-defaults|claims|claim-prefill)(\/|$)/.test(r),
    );
    const open = Object.fromEntries(
      warranties
        .map((r) => [r, tokenAccessOf(...(r.split(' ') as [string, string]))] as const)
        .filter(([, access]) => access !== 'none'),
    );
    expect(open).toEqual({
      'GET /api/v1/things/:id/warranties': 'read',
      'HEAD /api/v1/things/:id/warranties': 'read',
      'POST /api/v1/things/:id/warranties': 'write',
    });
    expect(warranties.length).toBeGreaterThanOrEqual(10);
  });

  it('opens a thing’s links to add and remove; Paperless links stay closed (#631, D248)', () => {
    expect(tokenAccessOf('POST', '/api/v1/things/:id/links')).toBe('write');
    expect(tokenAccessOf('DELETE', '/api/v1/thing-links/:linkId')).toBe('write');
    const paperless = [...routes].filter((r) => /\/paperless/.test(r));
    expect(paperless.length).toBeGreaterThan(3);
    const open = paperless.filter((r) => {
      const [method, url] = r.split(' ') as [string, string];
      return tokenAccessOf(method, url) !== 'none';
    });
    expect(open.sort()).toEqual(['GET /api/v1/paperless-links', 'HEAD /api/v1/paperless-links']);
  });

  it('opens schedules to list, add, change and mark done; deleting, snoozing and skipping stay closed (#620)', () => {
    const schedules = [...routes].filter((r) => /^\S+ \/api\/v1\/schedules(\/|$)/.test(r));
    const open = Object.fromEntries(
      schedules
        .map((r) => [r, tokenAccessOf(...(r.split(' ') as [string, string]))] as const)
        .filter(([, access]) => access !== 'none'),
    );
    expect(open).toEqual({
      'GET /api/v1/schedules': 'read',
      'HEAD /api/v1/schedules': 'read',
      'POST /api/v1/schedules': 'write',
      'PATCH /api/v1/schedules/:id': 'write',
      'POST /api/v1/schedules/:id/complete': 'write',
    });
    expect(tokenAccessOf('DELETE', '/api/v1/schedules/:id')).toBe('none');
  });

  it('token_may_print_but_never_configure', () => {
    const url = '/api/v1/locations/:id/label-webhook';
    expect(tokenAccessOf('POST', `${url}/print`)).toBe('write');
    // Its setup, its status and its test send stay the app's, every method.
    for (const method of ['GET', 'HEAD', 'PUT', 'POST', 'PATCH', 'DELETE']) {
      for (const path of [url, `${url}/status`, `${url}/test`]) {
        expect(tokenAccessOf(method, path), `${method} ${path}`).toBe('none');
      }
    }
    // The routes are real, and none but print is in the table.
    const real = [...routes].filter((r) => r.includes('/label-webhook'));
    expect(real.length).toBeGreaterThanOrEqual(6);
    const open = real.filter(
      (r) => tokenAccessOf(...(r.split(' ') as [string, string])) !== 'none',
    );
    expect(open).toEqual([`POST ${url}/print`]);
  });
});
