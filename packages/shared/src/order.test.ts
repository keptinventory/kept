import { describe, expect, it } from 'vitest';
import { comparePlaceSiblings, isTopFloor, moveTo, naturalCompare, siblingOrder } from './order.js';

type P = {
  id: string;
  name: string;
  kindKey: string;
  sort: number;
  isUnplaced?: boolean;
  createdAt?: string;
};
const p = (name: string, extra: Partial<P> = {}): P => ({
  id: extra.id ?? name,
  name,
  kindKey: extra.kindKey ?? 'room',
  sort: extra.sort ?? 0,
  ...(extra.createdAt ? { createdAt: extra.createdAt } : {}),
});
const names = (rows: P[]) => [...rows].sort(comparePlaceSiblings).map((r) => r.name);

describe('naturalCompare', () => {
  it('reads numbers as numbers, and letters before case and accents', () => {
    expect(['Box 10', 'Box 2', 'attic', 'Ärmel', 'Basement'].sort(naturalCompare)).toEqual([
      'Ärmel',
      'attic',
      'Basement',
      'Box 2',
      'Box 10',
    ]);
  });

  it('reads Eastern Arabic digits as numbers', () => {
    expect(['رف ١٠', 'رف ٢', 'رف 3'].sort(naturalCompare)).toEqual(['رف ٢', 'رف 3', 'رف ١٠']);
  });

  it('keeps one order whatever the reader’s language: Latin letters, then Arabic', () => {
    expect(['بيت', 'Zebra', 'attic'].sort(naturalCompare)).toEqual(['attic', 'Zebra', 'بيت']);
  });
});

describe('comparePlaceSiblings', () => {
  it('puts floors first, in the order they were made, then the rest A to Z', () => {
    expect(
      names([
        p('Box 10'),
        p('Upstairs', { kindKey: 'floor', createdAt: '2026-01-02T00:00:00.000Z' }),
        p('Box 2'),
        p('Ground', { kindKey: 'floor', createdAt: '2026-01-01T00:00:00.000Z' }),
        p('attic', { kindKey: 'zone' }),
      ]),
    ).toEqual(['Ground', 'Upstairs', 'attic', 'Box 2', 'Box 10']);
  });

  it('orders floors by sort before when they were made', () => {
    expect(
      names([
        p('Ground', { kindKey: 'floor', sort: 1, createdAt: '2026-01-01T00:00:00.000Z' }),
        p('Cellar', { kindKey: 'floor', sort: 0, createdAt: '2026-01-05T00:00:00.000Z' }),
      ]),
    ).toEqual(['Cellar', 'Ground']);
  });

  it('ignores sort for every other place', () => {
    expect(names([p('Box 2', { sort: 9 }), p('Box 10', { sort: 0 })])).toEqual(['Box 2', 'Box 10']);
  });

  it('puts the Unplaced area before everything', () => {
    expect(
      names([
        p('Ground', { kindKey: 'floor' }),
        { ...p('Unplaced'), isUnplaced: true } as P,
        p('Attic'),
      ]),
    ).toEqual(['Unplaced', 'Ground', 'Attic']);
  });

  it('breaks a tie of equal names by id', () => {
    expect(
      [p('Shelf', { id: 'b' }), p('Shelf', { id: 'a' })]
        .sort(comparePlaceSiblings)
        .map((r) => r.id),
    ).toEqual(['a', 'b']);
  });
});

describe('a parent in Custom order', () => {
  const kids = [
    p('Box 10', { id: 'a', kindKey: 'zone', sort: 0 }),
    p('Box 2', { id: 'b', kindKey: 'zone', sort: 2 }),
    p('Attic', { id: 'c', kindKey: 'floor', sort: 1 }),
  ];
  const ids = (rows: P[], order: 'name' | 'custom') =>
    [...rows].sort(siblingOrder(order)).map((r) => r.id);

  it('orders the children by their position, floors included', () => {
    expect(ids(kids, 'custom')).toEqual(['a', 'c', 'b']);
  });

  it('A to Z ignores the position of every place but floors', () => {
    expect(ids(kids, 'name')).toEqual(['c', 'b', 'a']);
    expect(ids(kids, 'name')).toEqual([...kids].sort(comparePlaceSiblings).map((r) => r.id));
  });

  it('places at the same position read A to Z', () => {
    const level = kids.map((k) => ({ ...k, sort: 0, kindKey: 'zone' }));
    expect([...level].sort(siblingOrder('custom')).map((r) => r.name)).toEqual([
      'Attic',
      'Box 2',
      'Box 10',
    ]);
  });

  it('reads no order as A to Z', () => {
    expect([...kids].sort(siblingOrder(undefined)).map((r) => r.id)).toEqual(ids(kids, 'name'));
  });
});

// #694 (1.14.16): the floors at the top of a location have an order of their own, and a drag puts
// a place where another one was.
describe('the floors at the top of a location', () => {
  it('are the top-level places of the floor kind, never the Unplaced area', () => {
    expect(isTopFloor({ kindKey: 'floor', parentId: null })).toBe(true);
    expect(isTopFloor({ kindKey: 'floor', parentId: 'house' })).toBe(false);
    expect(isTopFloor({ kindKey: 'room', parentId: null })).toBe(false);
    expect(isTopFloor({ kindKey: 'floor', parentId: null, isUnplaced: true })).toBe(false);
  });

  it('go by their position, the rest of the top level A to Z after them', () => {
    const top = [
      p('Kitchen', { id: 'k' }),
      p('Ground floor', { id: 'g', kindKey: 'floor', sort: 1, createdAt: '2026-01-01' }),
      p('Attic', { id: 'a' }),
      p('Basement', { id: 'b', kindKey: 'floor', sort: 0, createdAt: '2026-03-01' }),
    ];
    expect([...top].sort(siblingOrder(undefined)).map((r) => r.id)).toEqual(['b', 'g', 'a', 'k']);
  });
});

describe('moveTo', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('puts a place where the other one was, later or earlier', () => {
    expect(moveTo(ids, 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(ids, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTo(ids, 'a', 'd')).toEqual(['b', 'c', 'd', 'a']);
  });

  it('leaves the order as it is onto itself or onto one not there', () => {
    expect(moveTo(ids, 'b', 'b')).toEqual(ids);
    expect(moveTo(ids, 'b', 'z')).toEqual(ids);
  });
});
