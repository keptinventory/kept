import { rectsOverlap } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import type { MapView } from '@/api/map/types';
import {
  allUnder,
  arrowStep,
  bodyOf,
  clampIn,
  contentsOf,
  countIn,
  defaultKind,
  dimsOf,
  drawnRect,
  flagsOf,
  fp,
  hostAt,
  type Item,
  isArrow,
  moveBy,
  moveRoom,
  overlapsRoom,
  planOf,
  type Room,
  rehome,
  reshape,
  resizeRoom,
  roomAt,
  seatOn,
  sizeRoom,
  standingOn,
  turn,
} from './layout';

const NAMES = { noFloor: 'Not on a floor', location: 'Home' };
const id = (n: number) => `01926f00-0000-7000-8000-${String(n).padStart(12, '0')}`;

const G = id(1);
const F1 = id(2);
const LIVING = id(10);
const KITCHEN = id(11);
const BED = id(12);
const GARAGE = id(13);
const SHELF = id(20);
const BOX = id(21);
const TV = id(22);
const DESK = id(23);
const LAPTOP = id(24);
const BATT = id(30);

function view(over: Partial<MapView> = {}): MapView {
  return {
    locationId: id(99),
    canArrange: true,
    version: null,
    levels: [
      { id: null, name: null },
      { id: G, name: 'Ground floor' },
      { id: F1, name: 'First floor' },
    ],
    rooms: [
      {
        id: LIVING,
        name: 'Living room',
        shortCode: null,
        levelId: G,
        kindKey: 'room',
        layout: null,
      },
      { id: KITCHEN, name: 'Kitchen', shortCode: null, levelId: G, kindKey: 'room', layout: null },
      { id: BED, name: 'Balcony', shortCode: null, levelId: F1, kindKey: 'room', layout: null },
      { id: GARAGE, name: 'Garage', shortCode: null, levelId: null, kindKey: 'room', layout: null },
    ],
    nodes: [
      node(SHELF, 'Shelf A', LIVING, 'place', { kindKey: 'zone' }),
      node(BOX, 'Games box', LIVING, 'thing', { isContainer: true }),
      node(DESK, 'Desk', LIVING, 'thing'),
    ],
    things: [
      {
        id: BATT,
        name: 'AA batteries',
        shortCode: 'BAT123',
        quantity: 4,
        parentId: BOX,
        typeKey: null,
        typeName: null,
        isContainer: false,
      },
      {
        id: TV,
        name: 'Samsung TV',
        shortCode: 'TVX123',
        quantity: 1,
        parentId: LIVING,
        typeKey: null,
        typeName: null,
        isContainer: false,
      },
      {
        id: BOX,
        name: 'Games box',
        shortCode: null,
        quantity: 1,
        parentId: LIVING,
        typeKey: 'box_bin',
        typeName: null,
        isContainer: true,
      },
      {
        id: DESK,
        name: 'Desk',
        shortCode: null,
        quantity: 1,
        parentId: LIVING,
        typeKey: null,
        typeName: null,
        isContainer: false,
      },
      {
        id: LAPTOP,
        name: 'Laptop',
        shortCode: null,
        quantity: 1,
        parentId: LIVING,
        typeKey: null,
        typeName: null,
        isContainer: false,
      },
    ],
    more: 0,
    attention: [
      {
        subjectId: BATT,
        kind: 'low',
        title: null,
        sourceType: null,
        state: null,
        dueOn: null,
        person: null,
        quantity: 4,
        min: 6,
      },
    ],
    ...over,
  };
}

function node(
  nid: string,
  name: string,
  roomId: string,
  subject: 'place' | 'thing',
  extra: Partial<MapView['nodes'][number]> = {},
): MapView['nodes'][number] {
  return {
    id: nid,
    subject,
    name,
    shortCode: null,
    roomId,
    parentId: roomId,
    kindKey: null,
    typeKey: null,
    isContainer: false,
    quantity: 1,
    layout: null,
    ...extra,
  };
}

describe('planOf (auto layout, M2)', () => {
  it('names the levels and gives each a short', () => {
    const p = planOf(view(), NAMES);
    expect(p.levels.map((l) => [l.key, l.name, l.short])).toEqual([
      ['_', 'Not on a floor', 'N'],
      [G, 'Ground floor', 'G'],
      [F1, 'First floor', 'F'],
    ]);
    // A location without floors is one level named after it.
    const one = planOf(view({ levels: [{ id: null, name: null }] }), NAMES);
    expect(one.levels[0]?.name).toBe('Home');
  });

  it('puts rooms nobody arranged side by side without overlapping, per floor', () => {
    const p = planOf(view(), NAMES);
    const ground = p.rooms.filter((r) => r.levelKey === G);
    expect(ground.map((r) => r.id)).toEqual([LIVING, KITCHEN]);
    const [a, b] = ground;
    expect(a && b && rectsOverlap(a, b)).toBe(false);
    expect(b?.x).toBeGreaterThan(a?.x ?? 0);
    // Each room fits what stands in it.
    for (const it of p.items) {
      const r = p.rooms.find((x) => x.id === it.roomId);
      const f = fp(it);
      expect(it.x + f.w, it.name).toBeLessThanOrEqual(r?.w ?? 0);
      expect(it.z + f.d, it.name).toBeLessThanOrEqual(r?.d ?? 0);
    }
  });

  it('keeps arranged rooms where they are and lays the others out past them', () => {
    const v = view();
    const living = v.rooms[0];
    if (living) living.layout = { x: 0, z: 0, w: 1000, d: 600, kind: 'garden', surface: 'grass' };
    const p = planOf(v, NAMES);
    const l = p.rooms.find((r) => r.id === LIVING);
    expect(l).toMatchObject({ x: 0, z: 0, w: 10, d: 6, kind: 'garden', surface: 'grass' });
    const k = p.rooms.find((r) => r.id === KITCHEN);
    expect(k?.x).toBeGreaterThanOrEqual(11);
  });

  it('wraps a long row of rooms', () => {
    const rooms = Array.from({ length: 12 }, (_, i) => ({
      id: id(200 + i),
      name: `Room ${i}`,
      shortCode: null,
      levelId: null,
      kindKey: 'room',
      layout: null,
    }));
    const p = planOf(
      view({ levels: [{ id: null, name: null }], rooms, nodes: [], things: [] }),
      NAMES,
    );
    expect(new Set(p.rooms.map((r) => r.z)).size).toBeGreaterThan(1);
    for (let i = 0; i < p.rooms.length; i++)
      for (let j = i + 1; j < p.rooms.length; j++) {
        const a = p.rooms[i];
        const b = p.rooms[j];
        expect(a && b && rectsOverlap(a, b)).toBe(false);
      }
  });

  it('guesses a model, and keeps an arranged one', () => {
    const v = view();
    const desk = v.nodes[2];
    if (desk) desk.layout = { x: 100, z: 100, rot: 90, model: 'workbench', hostId: null };
    const p = planOf(v, NAMES);
    expect(p.items.find((i) => i.id === SHELF)?.model).toBe('metal_shelf');
    expect(p.items.find((i) => i.id === BOX)?.model).toBe('box');
    expect(p.items.find((i) => i.id === DESK)).toMatchObject({
      model: 'workbench',
      rot: 90,
      x: 1,
      z: 1,
    });
  });

  it('marks what Kept placed by itself from room photos, for Arrange to list', () => {
    const v = view();
    const desk = v.nodes[2];
    if (desk) {
      desk.layout = { x: 100, z: 100, rot: 0, model: 'desk', hostId: null, placedByKept: true };
    }
    const p = planOf(v, NAMES);
    expect(p.items.find((i) => i.id === DESK)?.placedByKept).toBe(true);
    expect(p.items.find((i) => i.id === SHELF)?.placedByKept).toBeUndefined();
  });

  it('drops a host that is gone, can’t hold it or makes a loop', () => {
    const v = view();
    const [shelf, box, desk] = v.nodes;
    if (shelf && box && desk) {
      box.layout = { x: 0, z: 0, rot: 0, model: 'box', hostId: desk.id };
      desk.layout = { x: 0, z: 0, rot: 0, model: 'laptop', hostId: box.id };
      shelf.layout = { x: 0, z: 0, rot: 0, model: 'laptop', hostId: id(777) };
    }
    const p = planOf(v, NAMES);
    expect(p.items.find((i) => i.id === SHELF)?.on).toBeNull();
    // The desk is a laptop, which can't hold the box: the box stands on the floor; the laptop on the box.
    expect(p.items.find((i) => i.id === BOX)?.on).toBeNull();
    expect(p.items.find((i) => i.id === DESK)?.on).toBe(BOX);
  });

  it('marks the nodes that are on the map because of where they are', () => {
    const p = planOf(view(), NAMES);
    expect(p.items.find((i) => i.id === SHELF)?.auto).toBe(true);
    expect(p.items.find((i) => i.id === BOX)?.auto).toBe(true);
    expect(p.items.find((i) => i.id === DESK)?.auto).toBe(false);
  });

  it('reads garden, balcony and terrace from a room’s name', () => {
    expect(defaultKind('Back garden')).toBe('garden');
    expect(defaultKind('Balcony')).toBe('balcony');
    expect(defaultKind('Roof terrace')).toBe('terrace');
    expect(defaultKind('Kitchen')).toBe('room');
    expect(planOf(view(), NAMES).rooms.find((r) => r.id === BED)?.kind).toBe('balcony');
  });
});

describe('arranging', () => {
  const item = (over: Partial<Item>): Item => ({
    id: id(500),
    subject: 'thing',
    roomId: LIVING,
    name: 'x',
    shortCode: null,
    model: 'box',
    x: 1,
    z: 1,
    rot: 0,
    on: null,
    parentId: LIVING,
    isContainer: false,
    quantity: 1,
    auto: false,
    ...over,
  });

  it('keeps a thing inside its room', () => {
    const it = item({ x: -3, z: 50 });
    clampIn(it, { w: 4, d: 3 });
    expect(it.x).toBeCloseTo(0.12);
    expect(it.z).toBeCloseTo(3 - 0.4 - 0.08);
  });

  it('turns a thing about its middle and carries what stands on it', () => {
    const desk = item({ id: id(501), model: 'desk', x: 1, z: 1 });
    const laptop = item({ id: id(502), model: 'laptop', x: 1.5, z: 1.2, on: desk.id });
    const items = [desk, laptop];
    const rooms = planOf(view(), NAMES).rooms;
    const before = { cx: desk.x + 0.7, cz: desk.z + 0.35 };
    turn(items, rooms, desk);
    expect(desk.rot).toBe(90);
    expect(fp(desk)).toEqual({ w: 0.7, d: 1.4 });
    expect(desk.x + 0.35).toBeCloseTo(before.cx);
    expect(desk.z + 0.7).toBeCloseTo(before.cz);
    expect(laptop.rot).toBe(90);
    // #137: what stands on it keeps its place on it, turned with it (side by side stays so).
    const lc = { x: laptop.x + fp(laptop).w / 2, z: laptop.z + fp(laptop).d / 2 };
    // Before: 4.5 cm left of the desk's middle and 4 cm behind; a quarter turn sends (x, z) to
    // (−z, x).
    expect(lc.x - before.cx).toBeCloseTo(0.04);
    expect(lc.z - before.cz).toBeCloseTo(-0.045);
  });

  it('moves what stands on a thing with it', () => {
    const desk = item({ id: id(501), model: 'desk' });
    const laptop = item({ id: id(502), model: 'laptop', on: desk.id, x: 1.2 });
    const lamp = item({ id: id(503), model: 'table_lamp', on: laptop.id, x: 1.3 });
    const items = [desk, laptop, lamp];
    expect(standingOn(items, desk.id)).toEqual([laptop.id, lamp.id]);
    moveBy(items, desk, 0.5, 0.25);
    expect([desk.x, laptop.x, lamp.x]).toEqual([1.5, 1.7, 1.8]);
  });

  it('finds the room under a point, and refuses an overlapping room', () => {
    const p = planOf(view(), NAMES);
    const living = p.rooms.find((r) => r.id === LIVING);
    expect(roomAt(p.rooms, G, { x: (living?.x ?? 0) + 0.5, z: 0.5 })?.id).toBe(LIVING);
    expect(roomAt(p.rooms, F1, { x: 0.5, z: 0.5 })?.id).toBe(BED);
    expect(overlapsRoom(p.rooms, { x: 0, z: 0, w: 1, d: 1 }, null, G)).toBe(true);
    expect(overlapsRoom(p.rooms, { x: 0, z: 0, w: 1, d: 1 }, LIVING, G)).toBe(false);
    expect(overlapsRoom(p.rooms, { x: 500, z: 0, w: 1, d: 1 }, null, G)).toBe(false);
  });

  it('lets only small things stand on a counter, desk, shelf top or box', () => {
    const p = planOf(view(), NAMES);
    const box = p.items.find((i) => i.id === BOX);
    const living = p.rooms.find((r) => r.id === LIVING);
    if (!box || !living) throw new Error('fixture');
    const at = { x: living.x + box.x + 0.1, z: living.z + box.z + 0.1 };
    expect(hostAt(p, G, at, item({ model: 'laptop' }))?.id).toBe(BOX);
    expect(hostAt(p, G, at, item({ model: 'wardrobe' }))).toBeUndefined();
    // Not on itself.
    expect(hostAt(p, G, at, box)).toBeUndefined();
  });

  it('moves a thing into another room in the map’s coordinates', () => {
    const p = planOf(view(), NAMES);
    const from = p.rooms.find((r) => r.id === LIVING);
    const to = p.rooms.find((r) => r.id === KITCHEN);
    const box = p.items.find((i) => i.id === BOX);
    if (!from || !to || !box) throw new Error('fixture');
    const worldX = from.x + box.x;
    rehome(p.items, box, from, to);
    expect(box.roomId).toBe(KITCHEN);
    expect(to.x + box.x).toBeCloseTo(worldX);
  });

  it('saves whole centimetres with every floor starting at zero', () => {
    const p = planOf(view(), NAMES);
    for (const r of p.rooms) r.x -= 3;
    const body = bodyOf(p, 'v1');
    expect(body.version).toBe('v1');
    for (const r of body.rooms) {
      expect(Number.isInteger(r.x) && r.x >= 0 && r.z >= 0).toBe(true);
      expect(r.w).toBeGreaterThanOrEqual(100);
    }
    expect(
      Math.min(...body.rooms.filter((r) => r.id !== GARAGE && r.id !== BED).map((r) => r.x)),
    ).toBe(0);
    expect(body.nodes.find((n) => n.id === BOX)).toMatchObject({ model: 'box', hostId: null });
  });
});

describe('resizing and drawing a room on the 10 cm grid (D267)', () => {
  const room = (over: Partial<Parameters<typeof resizeRoom>[1]> = {}) => ({
    id: 'r',
    levelKey: 'g',
    name: 'WC',
    shortCode: null,
    kindKey: 'room',
    x: 0,
    z: 0,
    w: 1.6,
    d: 2.1,
    kind: 'room' as const,
    surface: 'tile' as const,
    ...over,
  });

  it('keeps a plan’s 1.6 × 2.1 m WC as it is, and resizes it to the 10 cm', () => {
    const wc = room();
    // Its corner held still: nothing changes (the old rule made it 2 × 2 on the first touch).
    expect(resizeRoom([wc], wc, { x: 1.62, z: 2.08 })).toBe(false);
    expect([wc.w, wc.d]).toEqual([1.6, 2.1]);
    expect(resizeRoom([wc], wc, { x: 1.86, z: 2.31 })).toBe(true);
    expect([wc.w, wc.d]).toEqual([1.9, 2.3]);
  });

  it('is never under 50 cm a side, the map’s minimum (#372)', () => {
    const wc = room();
    resizeRoom([wc], wc, { x: 0.2, z: 0.4 });
    expect([wc.w, wc.d]).toEqual([0.5, 0.5]);
    resizeRoom([wc], wc, { x: 0.8, z: 0.7 });
    expect([wc.w, wc.d]).toEqual([0.8, 0.7]);
  });

  it('keeps a side typed to the centimetre until the corner really moves (#372)', () => {
    const balcony = room({ w: 0.8, d: 3.58 });
    // Its corner picked up where it is: nothing jumps to the 10 cm grid.
    expect(resizeRoom([balcony], balcony, { x: 0.82, z: 3.6 })).toBe(false);
    expect([balcony.w, balcony.d]).toEqual([0.8, 3.58]);
    // Dragged on along its length: that side snaps to the grid, the other stays as typed.
    expect(resizeRoom([balcony], balcony, { x: 0.81, z: 4.04 })).toBe(true);
    expect([balcony.w, balcony.d]).toEqual([0.8, 4]);
  });

  it('never grows over a neighbour, and keeps the side that still fits', () => {
    const wc = room();
    const hall = room({ id: 'h', x: 2, w: 2, d: 2 });
    expect(resizeRoom([wc, hall], wc, { x: 2.5, z: 2.5 })).toBe(true);
    expect([wc.w, wc.d]).toEqual([1.6, 2.5]);
  });

  it('draws on the grid, from a 50 cm minimum (#372)', () => {
    expect(drawnRect({ x: 0.04, z: 1.02 }, { x: 2.37, z: 3.11 })).toEqual({
      x: 0,
      z: 1,
      w: 2.4,
      d: 2.1,
    });
    expect(drawnRect({ x: 3, z: 3 }, { x: 3.2, z: 3.1 })).toEqual({ x: 3, z: 3, w: 0.5, d: 0.5 });
    expect(drawnRect({ x: 3, z: 3 }, { x: 3.8, z: 6.6 })).toEqual({ x: 3, z: 3, w: 0.8, d: 3.6 });
    expect(drawnRect({ x: 3, z: 3 }, { x: 1.04, z: 0.96 })).toEqual({ x: 1, z: 1, w: 2, d: 2 });
  });
});

describe('a room’s width and length typed on its card (#372)', () => {
  const room = (id: string, over: Partial<Room> = {}): Room => ({
    id,
    levelKey: 'g',
    name: id,
    shortCode: null,
    kindKey: 'room',
    x: 0,
    z: 0,
    w: 4,
    d: 3,
    kind: 'room',
    surface: 'wood',
    ...over,
  });
  const box = (over: Partial<Item> = {}): Item => ({
    id: 'box',
    subject: 'thing',
    roomId: 'b',
    name: 'Games box',
    shortCode: null,
    model: 'box',
    x: 3,
    z: 2,
    rot: 0,
    on: null,
    parentId: 'b',
    isContainer: true,
    quantity: 1,
    auto: false,
    ...over,
  });

  it('sets it to the centimetre, its corner where it was', () => {
    const balcony = room('b', { x: 2, z: 1 });
    expect(sizeRoom({ rooms: [balcony], items: [] }, balcony, { w: 80, d: 358 })).toBe('ok');
    expect(balcony).toMatchObject({ x: 2, z: 1, w: 0.8, d: 3.58 });
    expect(bodyOf({ levels: [], rooms: [balcony], items: [] }, null).rooms[0]).toMatchObject({
      w: 80,
      d: 358,
    });
    expect(sizeRoom({ rooms: [balcony], items: [] }, balcony, { w: 80, d: 358 })).toBe('same');
  });

  it('never runs into another room on its floor, and changes nothing then', () => {
    const b = room('b');
    const k = room('k', { x: 5, w: 3 });
    const upstairs = room('u', { levelKey: 'f', x: 4.5 });
    expect(sizeRoom({ rooms: [b, k, upstairs], items: [] }, b, { w: 600, d: 300 })).toBe('overlap');
    expect([b.w, b.d]).toEqual([4, 3]);
    // Up to its neighbour's wall is fine, and another floor's room is no neighbour.
    expect(sizeRoom({ rooms: [b, k, upstairs], items: [] }, b, { w: 500, d: 300 })).toBe('ok');
  });

  it('keeps what stands in it inside its walls, and what stands on that with it', () => {
    const b = room('b');
    const games = box();
    const lamp = box({ id: 'lamp', name: 'Lamp', model: 'laptop', x: 3.1, z: 2.1, on: 'box' });
    expect(sizeRoom({ rooms: [b], items: [games, lamp] }, b, { w: 150, d: 120 })).toBe('ok');
    expect(games.x).toBeLessThan(1.5);
    expect(games.z).toBeLessThan(1.2);
    expect(lamp.x - games.x).toBeCloseTo(0.1, 5);
    expect(lamp.z - games.z).toBeCloseTo(0.1, 5);
  });
});

describe('moving a room (#301)', () => {
  const plan = () => {
    const p = planOf(view(), NAMES);
    const room = (rid: string) => {
      const r = p.rooms.find((x) => x.id === rid);
      if (!r) throw new Error('fixture');
      return r;
    };
    return { p, living: room(LIVING), kitchen: room(KITCHEN), balcony: room(BED) };
  };

  it('snaps its corner to the 10 cm grid (D267)', () => {
    const { p, living } = plan();
    // The auto layout puts the living room first, at 0, and the kitchen to its right.
    expect([living.x, living.z]).toEqual([0, 0]);
    expect(moveRoom(p.rooms, living, { x: -2.44, z: 3.62 })).toBe(true);
    expect([living.x, living.z]).toEqual([-2.4, 3.6]);
    // Less than 5 cm is no move at all.
    expect(moveRoom(p.rooms, living, { x: -2.42, z: 3.63 })).toBe(false);
    expect([living.x, living.z]).toEqual([-2.4, 3.6]);
    // A plan's room off whole metres keeps its walls: nudged 30 cm, it moves 30 cm (the spike's
    // Bathroom jumped from 5.5 to 6 under the old 1 m step).
    living.x = 5.5;
    living.z = 5.7;
    expect(moveRoom(p.rooms, living, { x: 5.8, z: 5.7 })).toBe(true);
    expect([living.x, living.z]).toEqual([5.8, 5.7]);
  });

  it('never goes over another room on its floor, and slides along it instead', () => {
    const { p, living, kitchen } = plan();
    // Straight onto the kitchen: refused, nothing moves.
    expect(moveRoom(p.rooms, living, { x: kitchen.x, z: kitchen.z })).toBe(false);
    expect([living.x, living.z]).toEqual([0, 0]);
    // Towards it and down: it stops against the kitchen and goes down only.
    expect(moveRoom(p.rooms, living, { x: 2, z: 2 })).toBe(true);
    expect([living.x, living.z]).toEqual([0, 2]);
    expect(overlapsRoom(p.rooms, living, living.id, living.levelKey)).toBe(false);
    // Edge to edge is not overlapping.
    expect(moveRoom(p.rooms, living, { x: -1, z: 0 })).toBe(true);
    expect(moveRoom(p.rooms, living, { x: kitchen.x - living.w, z: 0 })).toBe(true);
    expect(living.x + living.w).toBe(kitchen.x);
  });

  it('stays on its floor, where rooms of other floors are no obstacle', () => {
    const { p, living, balcony } = plan();
    // The balcony (first floor) lies over the ground floor's living room: it can still move there.
    expect(rectsOverlap(balcony, living)).toBe(true);
    expect(moveRoom(p.rooms, balcony, { x: 1, z: 1 })).toBe(true);
    expect(balcony.levelKey).toBe(F1);
    expect([balcony.x, balcony.z]).toEqual([1, 1]);
  });

  it('takes what stands in it along, things on things and all', () => {
    const { p, living } = plan();
    const box = p.items.find((i) => i.id === BOX);
    if (!box) throw new Error('fixture');
    const laptop: Item = { ...box, id: LAPTOP, model: 'laptop', on: BOX, x: box.x + 0.1 };
    p.items.push(laptop);
    const inRoom = [box, laptop].map((it) => ({ x: it.x, z: it.z }));
    const onMap = () => [box, laptop].map((it) => ({ x: living.x + it.x, z: living.z + it.z }));
    const before = onMap();
    expect(moveRoom(p.rooms, living, { x: -3, z: 2 })).toBe(true);
    for (const [i, a] of onMap().entries()) {
      expect(a.x - (before[i]?.x ?? 0)).toBeCloseTo(-3);
      expect(a.z - (before[i]?.z ?? 0)).toBeCloseTo(2);
    }
    // Their places in the room are as they were: nothing to save for them but the room.
    expect([box, laptop].map((it) => ({ x: it.x, z: it.z }))).toEqual(inRoom);
    expect(laptop.on).toBe(BOX);
    const over = { x: living.x + box.x + 0.1, z: living.z + box.z + 0.1 };
    expect(hostAt(p, G, over, { ...laptop, on: null })?.id).toBe(BOX);
  });

  it('saves only the room’s new corner; every floor still starts at zero', () => {
    const { p, living, kitchen } = plan();
    const nodesBefore = bodyOf(p, null).nodes;
    const gap = kitchen.x - living.x;
    expect(moveRoom(p.rooms, living, { x: -4, z: 0 })).toBe(true);
    const body = bodyOf(p, 'v1');
    expect(body.nodes).toEqual(nodesBefore);
    const at = (rid: string) => body.rooms.find((r) => r.id === rid);
    expect(at(LIVING)).toMatchObject({ x: 0, z: 0 });
    expect(at(KITCHEN)?.x).toBe((gap + 4) * 100);
  });

  describe('a step for each arrow key', () => {
    const all = (az: number, planView = false) =>
      (['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'] as const).map((k) => {
        const s = arrowStep(k, az, planView);
        return `${s.dx},${s.dz}`;
      });

    it('goes up the screen to the back in the plan view, whatever the turn', () => {
      expect(all(0, true)).toEqual(['0,-1', '1,0', '0,1', '-1,0']);
      expect(all(2, true)).toEqual(['0,-1', '1,0', '0,1', '-1,0']);
    });

    it('goes the same ways in the usual 3D view', () => {
      expect(all(Math.PI / 4)).toEqual(['0,-1', '1,0', '0,1', '-1,0']);
    });

    it('turns with the view, a quarter at a time', () => {
      // A quarter turn left (the Turn left button): Up goes the way Left went.
      expect(all(Math.PI / 4 + Math.PI / 2)).toEqual(['-1,0', '0,-1', '1,0', '0,1']);
      expect(all(Math.PI / 4 - Math.PI / 2)).toEqual(['1,0', '0,1', '-1,0', '0,-1']);
      expect(all(Math.PI / 4 + Math.PI)).toEqual(['0,1', '-1,0', '0,-1', '1,0']);
    });

    it('always goes four different ways, at any turn', () => {
      for (let az = -7; az < 7; az += 0.137) expect(new Set(all(az)).size).toBe(4);
    });

    it('moves a metre by default, and 10 cm with Shift (D267)', () => {
      expect(arrowStep('ArrowRight', 0, true)).toEqual({ dx: 1, dz: 0 });
      expect(arrowStep('ArrowRight', 0, true, 0.1)).toEqual({ dx: 0.1, dz: 0 });
      expect(arrowStep('ArrowUp', 0, true, 0.1)).toEqual({ dx: 0, dz: -0.1 });
    });

    it('knows the arrow keys', () => {
      expect(isArrow('ArrowLeft')).toBe(true);
      expect(isArrow('Enter')).toBe(false);
      expect(isArrow('toString')).toBe(false);
    });
  });
});

describe('contents and pins', () => {
  it('counts what is in a room or node at any depth, and lifts the flags up', () => {
    const v = view();
    const c = contentsOf(v);
    expect(
      allUnder(c, LIVING)
        .map((t) => t.id)
        .sort(),
    ).toEqual([BATT, BOX, DESK, LAPTOP, TV].sort());
    expect(countIn(c, { id: BOX, subject: 'thing', isContainer: true, model: 'box' })).toBe(1);
    expect(countIn(c, { id: TV, subject: 'thing', isContainer: false, model: 'tv' })).toBeNull();
    expect(
      countIn(c, { id: SHELF, subject: 'place', isContainer: false, model: 'metal_shelf' }),
    ).toBe(0);
    expect(flagsOf(c, BOX)).toEqual(['low']);
    expect(flagsOf(c, LIVING)).toEqual(['low']);
    expect(flagsOf(c, SHELF)).toEqual([]);
  });
});

describe('sized shapes (#240, #241)', () => {
  it('saves a new grid or size as the model, and reads it back the same size', () => {
    const p = planOf(view(), NAMES);
    const shelf = p.items.find((i) => i.id === SHELF);
    const desk = p.items.find((i) => i.id === DESK);
    if (!shelf || !desk) throw new Error('fixture');
    reshape(p.items, p.rooms, shelf, 'cube_grid_4x2');
    reshape(p.items, p.rooms, desk, 'bookcase_60x30x150_4');
    expect(fp(shelf)).toEqual({ w: 1.47, d: 0.39 });
    const body = bodyOf(p, 'v1');
    const saved = (nid: string) => body.nodes.find((x) => x.id === nid);
    expect(saved(SHELF)?.model).toBe('cube_grid_4x2');
    expect(saved(DESK)?.model).toBe('bookcase_60x30x150_4');
    // The map reads the saved layout back: the same models, the same footprints.
    const layout = (nid: string) => {
      const s = saved(nid);
      if (!s) throw new Error(nid);
      return { x: s.x, z: s.z, rot: s.rot, model: s.model, hostId: s.hostId, height: null };
    };
    const back = planOf(
      view({
        nodes: view().nodes.map((x) =>
          x.id === SHELF || x.id === DESK ? { ...x, layout: layout(x.id) } : x,
        ),
      }),
      NAMES,
    );
    const again = (nid: string) => back.items.find((i) => i.id === nid);
    expect(again(SHELF)?.model).toBe('cube_grid_4x2');
    expect(fp(again(DESK) as Item)).toEqual({ w: 0.6, d: 0.3 });
  });

  it('keeps a grown shelf inside its room, and what stands on it on top', () => {
    const p = planOf(view(), NAMES);
    const room = p.rooms.find((r) => r.id === LIVING);
    const shelf = p.items.find((i) => i.id === SHELF);
    if (!room || !shelf) throw new Error('fixture');
    shelf.x = room.w - 1;
    reshape(p.items, p.rooms, shelf, 'cube_grid_8x1');
    expect(shelf.x + fp(shelf).w).toBeLessThanOrEqual(room.w);
  });
});

describe('things at their real size (#484)', () => {
  it('a thing with a size stands on its own footprint, turned with it', () => {
    const v = view();
    v.nodes = v.nodes.map((n) => (n.id === DESK ? { ...n, size: { w: 1800, d: 800, h: 740 } } : n));
    const desk = planOf(v, NAMES).items.find((i) => i.id === DESK) as Item;
    expect(desk.size).toEqual({ w: 1.8, d: 0.8, h: 0.74 });
    expect(fp(desk)).toEqual({ w: 1.8, d: 0.8 });
    expect(fp({ ...desk, rot: 90 })).toEqual({ w: 0.8, d: 1.8 });
    // A place's node never takes a size, and a thing without one keeps its shape's.
    const shelf = planOf(v, NAMES).items.find((i) => i.id === SHELF) as Item;
    expect(shelf.size).toBeUndefined();
  });

  it('packs a sized thing by its own footprint, and carries things at its own height', () => {
    const v = view();
    // The desk with no stored spot is packed into its room: at its real size, 3 m wide.
    v.nodes = v.nodes.map((n) =>
      n.id === DESK ? { ...n, layout: null, size: { w: 3000, d: 800, h: 500 } } : n,
    );
    const plan = planOf(v, NAMES);
    const desk = plan.items.find((i) => i.id === DESK) as Item;
    const others = plan.items.filter((i) => i.id !== DESK && i.roomId === desk.roomId);
    for (const o of others) {
      expect(
        rectsOverlap({ x: desk.x, z: desk.z, ...fp(desk) }, { x: o.x, z: o.z, ...fp(o) }),
      ).toBe(false);
    }
    expect(dimsOf(desk)).toEqual({ w: 3, d: 0.8, h: 0.5 });
    // A laptop on it sits at the sized desk's top, not the shape's.
    const plain = seatOn({ model: 'desk' }, { model: 'laptop' });
    const sized = seatOn({ model: 'desk', size: { w: 3, d: 0.8, h: 0.5 } }, { model: 'laptop' });
    expect(plain).toBeGreaterThan(0);
    expect(sized).toBeCloseTo((plain * 0.5) / dimsOf({ model: 'desk' }).h);
  });
});
