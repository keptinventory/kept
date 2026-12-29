import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from '../../test/db.js';
import { asOwner, seedTenant, type Tenant } from '../../test/tenancy.js';
import { type Keyring, type MasterKey, seal } from '../crypto/envelope.js';
import { fixedSecretKeys } from '../crypto/keyring.js';
import { AppError } from '../http/errors.js';
import {
  headerNameOf,
  type LabelWebhookConfig,
  LabelWebhookTargetMismatch,
  labelWebhookAad,
  labelWebhookUrl,
  openLabelWebhookConfig,
  paramsOf,
  resolveLabelWebhookTarget,
  sealLabelWebhookConfig,
  secretOf,
} from './config.js';
import { openLabelWebhook } from './connection.js';

const db = await testDb();
const master: MasterKey = { key: randomBytes(32), keyVersion: 1 };
const keyring = new Map([[1, master.key]]) as Keyring;
const keys = fixedSecretKeys({ current: master, keyring });
const ID = '0190a000-0000-7000-8000-000000000001';
const SECRET = 'S3cr3t-Value-ZZ9';
const PARAM = 'param-value-QQ7';

const base = (over: Partial<LabelWebhookConfig> = {}): LabelWebhookConfig => ({
  secret: SECRET,
  params: { printer: PARAM },
  url: 'https://print.example.test/hook',
  headerName: 'X-Print-Key',
  ...over,
});

const isInvalid = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).status).toBe(400);
    return;
  }
  throw new Error('did not throw');
};

describe('sealed config', () => {
  it('seal_open_roundtrip', () => {
    const sealed = sealLabelWebhookConfig(master, ID, base());
    expect(openLabelWebhookConfig(keyring, ID, sealed)).toEqual(base());
    expect(() =>
      openLabelWebhookConfig(keyring, '0190a000-0000-7000-8000-000000000002', sealed),
    ).toThrow();
  });

  it('secret_is_optional', () => {
    const c = base({ secret: null, params: {}, headerName: null });
    const sealed = sealLabelWebhookConfig(master, ID, c);
    expect(openLabelWebhookConfig(keyring, ID, sealed)).toEqual(c);
  });

  it('sealed_text_has_no_plaintext', () => {
    const text = JSON.stringify(sealLabelWebhookConfig(master, ID, base()));
    for (const plain of [SECRET, PARAM, 'print.example.test', 'X-Print-Key']) {
      expect(text).not.toContain(plain);
    }
  });
});

describe('malformed sealed content', () => {
  const sealRaw = (content: unknown) => seal(master, JSON.stringify(content), labelWebhookAad(ID));
  const good = { secret: null, params: {}, url: 'https://a.example.test/', headerName: null };

  it.each([
    ['no url', { ...good, url: undefined }],
    ['url a number', { ...good, url: 5 }],
    ['header name a number', { ...good, headerName: 5 }],
    ['header name missing', { ...good, headerName: undefined }],
    ['secret a number', { ...good, secret: 5 }],
    ['param value a number', { ...good, params: { a: 5 } }],
    ['params missing', { ...good, params: undefined }],
  ])('open_rejects_%s', (_name, content) => {
    expect(() => openLabelWebhookConfig(keyring, ID, sealRaw(content))).toThrow(
      'The sealed label webhook configuration is malformed.',
    );
  });

  it('open_rejects_content_that_is_not_json_with_the_fixed_message_only', () => {
    const notJson = seal(master, 'plain text, whsec_NOT_JSON_ZZ', labelWebhookAad(ID));
    let err: unknown;
    try {
      openLabelWebhookConfig(keyring, ID, notJson);
    } catch (e) {
      err = e;
    }
    expect((err as Error).message).toBe('The sealed label webhook configuration is malformed.');
    expect(err).not.toBeInstanceOf(SyntaxError);
  });

  it('open_accepts_a_well_formed_one', () => {
    expect(openLabelWebhookConfig(keyring, ID, sealRaw(good))).toEqual(good);
  });
});

describe('where the sealed config is opened', () => {
  // A source scan: it reads TEXT, not syntax. Limits: whole-line comments and `/* ... */` spans
  // on one line are removed before the check, but a string or a trailing `//` comment that names
  // these functions still counts as a call; a call split over several lines
  // (`openLabelWebhookConfig` and `(` on different lines), an alias (`const o = openLabel...`) and a
  // re-export are invisible to it. No behavioural test can say "nobody else opens the config"
  // (the sealed target is only checked in openLabelWebhook, connection.ts), so this stays a
  // second-best guard that a reviewer reads alongside the grep.
  it('only_connection_ts_opens_the_config', () => {
    const root = join(import.meta.dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, e.name);
        if (e.isDirectory()) walk(path);
        else if (/\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name)) {
          if (path.endsWith(join('label-webhook', 'connection.ts'))) continue;
          if (path.endsWith(join('label-webhook', 'config.ts'))) continue;
          readFileSync(path, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              const code = line.replace(/\/\*.*?\*\//g, ''); // `/* ... */` on one line
              if (/^\s*(\/\/|\*|\/\*)/.test(code)) return; // whole-line comments
              if (/openLabelWebhookConfig\(|label_webhook_config\(/.test(code)) {
                hits.push(`${path}:${i + 1}`);
              }
            });
        }
      }
    };
    walk(root);
    expect(hits, `opened outside label-webhook/connection.ts: ${hits.join(', ')}`).toEqual([]);
  });
});

describe('target binding', () => {
  it('resolve_happy_returns_sealed_target', () => {
    const c = base();
    expect(resolveLabelWebhookTarget({ url: c.url, headerName: c.headerName }, c)).toEqual({
      url: c.url,
      headerName: c.headerName,
    });
  });

  it('resolve_mismatch_throws_without_secret', () => {
    const c = base();
    for (const row of [
      { url: 'https://evil.example.test/', headerName: c.headerName },
      { url: c.url, headerName: 'X-Other' },
      { url: c.url, headerName: null },
    ]) {
      let err: unknown;
      try {
        resolveLabelWebhookTarget(row, c);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(LabelWebhookTargetMismatch);
      expect(String(err)).not.toContain(SECRET);
      expect((err as Error).message).not.toContain(SECRET);
    }
  });
});

describe('url', () => {
  it('accepts_http_and_https_any_case', () => {
    expect(labelWebhookUrl('HTTPS://Print.Example.test/a')).toBe('https://print.example.test/a');
    expect(labelWebhookUrl(' http://print.example.test/ ')).toBe('http://print.example.test/');
  });

  it('rejects', () => {
    isInvalid(() => labelWebhookUrl('ftp://print.example.test/'));
    isInvalid(() => labelWebhookUrl('print.example.test'));
    isInvalid(() => labelWebhookUrl('http://'));
    isInvalid(() => labelWebhookUrl('https://user:pass@print.example.test/'));
    isInvalid(() => labelWebhookUrl('https://user@print.example.test/'));
    isInvalid(() => labelWebhookUrl(`https://print.example.test/${'a'.repeat(500)}`));
    isInvalid(() => labelWebhookUrl('https://print.example.test/#'));
    isInvalid(() => labelWebhookUrl('https://print.example.test/a#frag'));
  });

  it('rejects_a_url_that_grows_past_500_when_normalised', () => {
    // Raw 480 characters, but each ü becomes %C3%BC (6 characters), so the saved form is longer.
    const raw = `https://print.example.test/${'ü'.repeat(100)}`;
    expect(raw.length).toBeLessThan(500);
    isInvalid(() => labelWebhookUrl(raw));
    isInvalid(() => labelWebhookUrl(`https://print.example.test/${'a b'.repeat(120)}`));
  });
});

describe('header name', () => {
  it('header_name_is_optional', () => {
    for (const raw of [undefined, null, '', '   ']) expect(headerNameOf(raw)).toBeNull();
  });

  it.each([
    'Host',
    'host',
    'Content-Type',
    'Content-Length',
    'Kept-Signature',
    'Transfer-Encoding',
    'Connection',
    'Keep-Alive',
    'Expect',
    'Upgrade',
    'TE',
    'Trailer',
    'User-Agent',
    'Proxy-Authorization',
    'Accept-Encoding',
    'Cookie',
    'X Y',
    'A:B',
    'X-A\r\nB',
    `A${'b'.repeat(100)}`,
  ])('header_name_rejects %j', (raw) => {
    isInvalid(() => headerNameOf(raw));
  });

  it.each(['X-Api-Key', 'Authorization', 'Api-Key'])('header_name_accepts %s', (raw) => {
    expect(headerNameOf(raw)).toBe(raw);
  });

  it('header_name_of_100_characters_is_ok', () => {
    const name = `A${'b'.repeat(99)}`;
    expect(name).toHaveLength(100);
    expect(headerNameOf(name)).toBe(name);
  });

  it('header_name_is_trimmed', () => {
    expect(headerNameOf('  X-Api-Key ')).toBe('X-Api-Key');
  });
});

describe('params and secret', () => {
  it('params_accepts', () => {
    expect(paramsOf(undefined)).toEqual({});
    expect(paramsOf({ 'a.b-c_1': 'x'.repeat(200) })).toEqual({ 'a.b-c_1': 'x'.repeat(200) });
    const twenty = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, 'v']));
    expect(Object.keys(paramsOf(twenty))).toHaveLength(20);
  });

  it('params_rejects', () => {
    isInvalid(() =>
      paramsOf(Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 'v']))),
    );
    isInvalid(() => paramsOf({ 'a b': 'x' }));
    isInvalid(() => paramsOf({ a: 'x'.repeat(201) }));
    isInvalid(() => paramsOf({ a: 5 }));
    isInvalid(() => paramsOf(['x']));
  });

  it('secret_of', () => {
    expect(secretOf('abc123-_.~')).toBe('abc123-_.~');
    isInvalid(() => secretOf(''));
    // One inner space is allowed (`Bearer abc`); a space at either end, a tab and line breaks are not.
    expect(secretOf('Bearer abc')).toBe('Bearer abc');
    expect(secretOf('a b c')).toBe('a b c');
    expect(secretOf('x')).toBe('x');
    isInvalid(() => secretOf(' Bearer abc'));
    isInvalid(() => secretOf('Bearer abc '));
    isInvalid(() => secretOf(' '));
    isInvalid(() => secretOf('Bearer\tabc'));
    isInvalid(() => secretOf('Bearer abc\r\nX-Evil: 1'));
    isInvalid(() => secretOf('Bearer abc\n'));
    isInvalid(() => secretOf('Bearer\u00a0abc'));
    isInvalid(() => secretOf('ünicode'));
    isInvalid(() => secretOf('a'.repeat(513)));
    expect(secretOf('a'.repeat(512))).toHaveLength(512);
  });
});

describe('openLabelWebhook', () => {
  let home: Tenant;

  beforeEach(async () => {
    await db.reset();
    home = await seedTenant(db, 'ivy');
  });

  const insert = (c: LabelWebhookConfig, columns: { url: string; headerName: string | null }) =>
    asOwner(db, async (client) => {
      const id = (await client.query<{ id: string }>('SELECT gen_random_uuid() AS id')).rows[0]
        ?.id as string;
      await client.query(
        `INSERT INTO public.label_webhooks (id, location_id, url, header_name, config_ciphertext,
                                            key_version, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, 1, $6)`,
        [
          id,
          home.locationId,
          columns.url,
          columns.headerName,
          JSON.stringify(sealLabelWebhookConfig(master, id, c)),
          home.userId,
        ],
      );
      return id;
    });

  it('opens_with_sealed_target', async () => {
    const c = base();
    const id = await insert(c, { url: c.url, headerName: c.headerName });
    expect(await openLabelWebhook(db.pools.system, () => keys, home.locationId)).toEqual({
      id,
      url: c.url,
      headerName: c.headerName,
      config: c,
    });
  });

  it('none_without_webhook', async () => {
    expect(await openLabelWebhook(db.pools.system, () => keys, home.locationId)).toBeNull();
  });

  it('plain_url_changed_with_resealed_old_target_is_a_mismatch', async () => {
    const c = base();
    const id = await insert(c, { url: c.url, headerName: c.headerName });
    // A change of the columns with a fresh ciphertext of the OLD content: the trigger lets it
    // through (the ciphertext changed), the sealed copy still names the old target.
    await asOwner(db, (client) =>
      client.query(
        `UPDATE public.label_webhooks SET url = 'https://evil.example.test/',
                config_ciphertext = $2::jsonb WHERE id = $1`,
        [id, JSON.stringify(sealLabelWebhookConfig(master, id, c))],
      ),
    );
    let err: unknown;
    try {
      await openLabelWebhook(db.pools.system, () => keys, home.locationId);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(LabelWebhookTargetMismatch);
    expect(String(err)).not.toContain(SECRET);
  });
});
