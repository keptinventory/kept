import { describe, expect, it } from 'vitest';
import { appriseNeedsPrivate } from './apprise.js';
import { type RelayConfig, relayConfigFrom, sendRelay } from './relay.js';

const needs = (url: string) => appriseNeedsPrivate([url]);

describe('which Apprise URLs need private addresses allowed', () => {
  it.each([
    'discord://id/token',
    'Discord://id/token?avatar_url=https://example.org/a.png',
    'tgram://123:abc/456',
    'slack://a/b/c/#general',
    'pover://user@token',
    'sns://key/secret/us-east-1/12223334444',
    'mailgun://user@example.org/token',
    'whatsapp://welcome:token@123/456?template=welcome',
    'onesignal://template:app@key/player',
  ])('not a service with an address of its own: %s', (url) => {
    expect(needs(url)).toBe(false);
  });

  it.each([
    'json://example.org',
    'gotify://example.org/token',
    'ntfys://example.org/topic',
    'mailto://user:pass@example.org',
    'matrix://user:pass@example.org',
    'zulip://bot@team.example.org/token',
    'https://discord.com/api/webhooks/1/token',
    'someday://token',
    'x-json://example.org',
  ])('a service at any address, or one Kept does not know: %s', (url) => {
    expect(needs(url)).toBe(true);
  });

  it.each([';', '\u001c', '\u0085', ';;'])('an entry holding a second URL after %j', (gap) => {
    expect(needs(`discord://id/token${gap}json://example.org`)).toBe(true);
  });

  it.each([
    'discord://id/token?template=x',
    'guilded://id/token?TEMPLATE=x',
    'slack://a/b/c?footer=no&template=x',
    'tgram://123:abc/456?%74emplate=x',
    'discord://id/token?%2574emplate=x',
  ])('a template Apprise would read itself: %s', (url) => {
    expect(needs(url)).toBe(true);
  });

  it('one such URL is enough, among others', () => {
    expect(appriseNeedsPrivate(['discord://a/b', 'tgram://c/d'])).toBe(false);
    expect(appriseNeedsPrivate(['discord://a/b', 'gotify://example.org/t'])).toBe(true);
  });
});

describe('an Apprise channel that needs them', () => {
  const urls = 'discord://a/b, gotify://example.org/token';

  it('can be made only while they are allowed', () => {
    expect(() => relayConfigFrom({ kind: 'apprise', urls })).toThrow(
      expect.objectContaining({ code: 'private_address', status: 400 }),
    );
    expect(relayConfigFrom({ kind: 'apprise', urls }, { allowPrivate: true })).toEqual({
      kind: 'apprise',
      urls: ['discord://a/b', 'gotify://example.org/token'],
    });
  });

  it('sends nothing once they are not allowed any more', async () => {
    const config: RelayConfig = { kind: 'apprise', urls: urls.split(', ') };
    const sent: string[] = [];
    const send = (allowPrivate: boolean) =>
      sendRelay(
        config,
        { title: 'T', body: 'B', url: 'https://kept.example.org/', urgent: false },
        {
          allowPrivate,
          appriseUrl: 'http://apprise:8000',
          fetchFor: () =>
            (async (input: string | URL | Request) => {
              sent.push(String(input));
              return new Response(null, { status: 200 });
            }) as typeof fetch,
        },
      );
    expect(await send(false)).toEqual({ ok: false, error: 'private_address' });
    expect(sent).toEqual([]);
    expect(await send(true)).toEqual({ ok: true, status: 200 });
    expect(sent).toEqual(['http://apprise:8000/notify/']);
  });
});
