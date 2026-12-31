import { newId } from '@kept/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Loc, ok, own, place } from '../../test/things.js';

// #861: Chinese, Japanese, Thai, Lao, Khmer and Burmese put no space between words, so a name in
// them is found by any part of it, in every place a person searches by words. Ann owns Home; Bob
// has a location of his own, with a power bank Ann must never see.

let db: TestDb;
let t: TestApp;
let ann: Person;
let bob: Person;
let home: Loc;
let powerBank: string;

type Named = { id: string; name: string };
type Result = {
  things: { items: (Named & { matchedAlias?: string })[] };
  places: Named[];
  people: { id: string; displayName: string }[];
  vendors: Named[];
  documents: { items: { fileId: string; snippet?: string }[] };
};

const get = async <T>(path: string, params: Record<string, string>, as = ann): Promise<T> =>
  ok(await call(t, `${path}?${new URLSearchParams(params)}`, { as })) as unknown as T;
const find = (q: string, as = ann) => get<Result>('/api/v1/search', { q }, as);
const things = async (q: string) => (await find(q)).things.items.map((x) => x.name).sort();

/** A file of Home whose text was read, attached to `thingId`. */
async function document(thingId: string, text: string): Promise<string> {
  const file = newId();
  await own(
    db,
    `INSERT INTO public.files (id, location_id, storage_key, sha256, bytes, mime, class,
                               derivative_state, created_by)
     VALUES ($1, $2, $3, $4, 10, 'application/pdf', 'document', 'ready', $5)`,
    [file, home.id, `f/${home.id}/${file}`, file.replaceAll('-', '').repeat(2), ann.userId],
  );
  await own(
    db,
    `INSERT INTO public.file_text (file_id, location_id, source, text) VALUES ($1, $2, 'pdf', $3)`,
    [file, home.id, text],
  );
  await own(
    db,
    `INSERT INTO public.attachments (location_id, file_id, thing_id, role, created_by)
     VALUES ($1, $2, $3, 'manual', $4)`,
    [home.id, file, thingId, ann.userId],
  );
  return file;
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ann = await person(t, db, 'ann');
  bob = await person(t, db, 'bob');
  home = await createLocation(t, db, ann, 'household');
  const add = async (body: Record<string, unknown>) => (await createThing(t, ann, home, body)).id;
  powerBank = await add({ name: '小米磁吸充电宝5000 7.5W' });
  await add({ name: 'USB充电线' });
  await add({ name: '台灯', aliases: { zh: ['卧室阅读灯'] }, notes: '开关在灯座背面' });
  await add({ name: 'ノートパソコン' });
  await add({ name: 'เครื่องชาร์จไร้สาย' });
  await add({ name: 'ສາຍສາກໂທລະສັບ' });
  await add({ name: 'ខ្សែសាកទូរស័ព្ទ' });
  await add({ name: 'ဖုန်းအားသွင်းကြိုး' });
  await add({ name: 'Power bank 5000' });
  const bobs = await createLocation(t, db, bob, 'essentials', 'Bob home');
  await createThing(t, bob, bobs, { name: '华为充电宝' });
});

describe('a name in a script written without spaces', () => {
  it.each([
    ['the start', '小米'],
    ['a word in the middle', '充电宝'],
    ['two words in the middle', '磁吸充电宝'],
    ['one character', '宝'],
    ['the word and the number after it', '充电宝5000'],
    ['the word and a number with a point', '充电宝 7.5W'],
    ['words in another order', '5000 充电宝 小米'],
  ])('is found by %s', async (_, q) => {
    expect(await things(q)).toEqual(['小米磁吸充电宝5000 7.5W']);
  });

  it.each([
    ['the characters in another order', '宝电充'],
    ['characters that are not next to each other', '充宝'],
    ['another word', '充电器'],
    ['the end of a number', '充电宝000'],
  ])('is not found by %s', async (_, q) => {
    expect(await things(q)).toEqual([]);
  });

  it('is found by letters and characters together', async () => {
    expect(await things('USB充电')).toEqual(['USB充电线']);
    expect(await things('充电')).toEqual(['USB充电线', '小米磁吸充电宝5000 7.5W']);
  });

  it.each([
    ['Japanese', 'パソコン', 'ノートパソコン'],
    ['Japanese, half-width', 'ﾊﾟｿｺﾝ', 'ノートパソコン'],
    ['Thai', 'ชาร์จ', 'เครื่องชาร์จไร้สาย'],
    ['Lao', 'ໂທລະສັບ', 'ສາຍສາກໂທລະສັບ'],
    ['Khmer', 'ទូរស័ព្ទ', 'ខ្សែសាកទូរស័ព្ទ'],
    ['Burmese', 'အားသွင်း', 'ဖုန်းအားသွင်းကြိုး'],
  ])('is found by a word in the middle in %s', async (_, q, name) => {
    expect(await things(q)).toEqual([name]);
  });

  it('is found by an alias, which it names, and by its notes', async () => {
    const [byAlias] = (await find('阅读')).things.items;
    expect(byAlias).toMatchObject({ name: '台灯', matchedAlias: '卧室阅读灯' });
    expect(await things('灯座')).toEqual(['台灯']);
  });

  it('leaves the middle of a word in other scripts alone', async () => {
    expect(await things('ank')).toEqual([]);
    expect(await things('5000')).toEqual(['Power bank 5000', '小米磁吸充电宝5000 7.5W']);
  });

  it("never shows another person's things", async () => {
    expect((await find('充电宝', bob)).things.items.map((x) => x.name)).toEqual(['华为充电宝']);
    expect((await find('米磁', bob)).things.items).toEqual([]);
  });
});

describe('everything else a person finds by its name', () => {
  it('places, people and suppliers', async () => {
    await place(db, home, '主卧室衣柜');
    await own(
      db,
      `INSERT INTO public.people (owner_account_id, display_name) VALUES ($1, '王小明')`,
      [home.accountId],
    );
    await own(
      db,
      `INSERT INTO public.vendors (owner_account_id, name, kind) VALUES ($1, '北京电器商店', 'store')`,
      [home.accountId],
    );
    expect((await find('卧室')).places.map((x) => x.name)).toEqual(['主卧室衣柜']);
    expect((await find('小明')).people.map((x) => x.displayName)).toEqual(['王小明']);
    expect((await find('电器')).vendors.map((x) => x.name)).toEqual(['北京电器商店']);
  });

  it('the things list, a place, and Activity', async () => {
    type Items = { items: { id: string }[] };
    const list = await get<Items>('/api/v1/things', { locationId: home.id, q: '充电宝' });
    expect(list.items.map((x) => x.id)).toEqual([powerBank]);
    const contents = await get<{ things: Items }>(`/api/v1/places/${home.unplacedId}/contents`, {
      q: '充电宝',
    });
    expect(contents.things.items.map((x) => x.id)).toEqual([powerBank]);
    const activity = await get<{ items: unknown[] }>('/api/v1/activity', { q: '充电宝' });
    expect(activity.items.length).toBeGreaterThan(0);
    expect((await get<Items>('/api/v1/activity', { q: '充电器' })).items).toEqual([]);
  });

  it("a document's text, with the part around the match", async () => {
    const before = '本说明书介绍产品的安装与使用方法。'.repeat(20);
    const file = await document(powerBank, `${before}请勿将设备放入水中。${before}`);
    const { items } = (await find('放入水中')).documents;
    expect(items.map((x) => x.fileId)).toEqual([file]);
    expect(items[0]?.snippet).toContain('请勿将设备放入水中');
    expect(items[0]?.snippet?.length).toBeLessThan(250);
    const paperwork = await get<{ items: { attachment: { file: { id: string } } }[] }>(
      '/api/v1/paperwork',
      { q: '放入水中' },
    );
    expect(paperwork.items).toHaveLength(1);
  });

  it('a word far into a long document', async () => {
    const text = `${'产品安装与使用方法说明'.repeat(900)}保修期为两年`;
    const file = await document(powerBank, text);
    expect((await find('保修期')).documents.items.map((x) => x.fileId)).toEqual([file]);
  });

  it('a word at the end of a long document whose letters were used all through it', async () => {
    // Postgres notes the first 255 places of a letter only: none here is that of the heading.
    const text = `${'保护盖，修理，条件，款式。'.repeat(300)}保修条款适用于本产品`;
    const file = await document(powerBank, text);
    expect((await find('保修条款')).documents.items.map((x) => x.fileId)).toEqual([file]);
  });
});
