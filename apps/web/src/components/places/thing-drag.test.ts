/**
 * What a drop target takes (#545, D414): the refusals a target makes before the drop, each on its
 * own, so none of them rests on another (a viewer's rows can't start a drag, but the target
 * refuses a viewer by itself too).
 */
import { describe, expect, it } from 'vitest';
import type { BoxNode, PlaceNode } from '@/api/inventory/types';
import { type DropTarget, type ThingDrag, thingsToMove } from './thing-drag';

const HOME = 'loc-home';
const place = (id: string): PlaceNode => ({
  id,
  parentId: null,
  name: id,
  kindKey: 'room',
  icon: null,
  sort: 0,
  isUnplaced: false,
  shortCode: null,
  thingCount: 0,
  childCount: 0,
  createdAt: '2026-10-01T00:00:00Z',
  boxCount: 0,
  childOrder: 'name',
});
const box = (id: string): BoxNode => ({
  id,
  placeId: 'hall',
  name: id,
  icon: null,
  shortCode: null,
  contentCount: 0,
});
const kitchen: DropTarget = { kind: 'place', place: place('kitchen'), locationId: HOME };
const drag: ThingDrag = {
  locationId: HOME,
  things: [
    { id: 'phone', name: 'Galaxy S23', at: 'unplaced' },
    { id: 'kettle', name: 'Old kettle', at: 'kitchen' },
  ],
};

describe('thingsToMove', () => {
  it('takes what is not there yet, and skips what already is', () => {
    expect(thingsToMove(drag, kitchen, true).map((x) => x.id)).toEqual(['phone']);
  });

  it('refuses a person who can only view the target’s location, whatever the drag', () => {
    expect(thingsToMove(drag, kitchen, false)).toEqual([]);
  });

  it('refuses another location', () => {
    expect(thingsToMove(drag, { ...kitchen, locationId: 'loc-garage' }, true)).toEqual([]);
  });

  it('refuses a box onto itself', () => {
    const self: DropTarget = { kind: 'box', box: box('phone'), locationId: HOME };
    expect(thingsToMove(drag, self, true)).toEqual([]);
  });

  it('refuses when everything is already there, or nothing is dragged from this tab', () => {
    expect(thingsToMove({ ...drag, things: [drag.things[1]] } as ThingDrag, kitchen, true)).toEqual(
      [],
    );
    expect(thingsToMove(null, kitchen, true)).toEqual([]);
  });
});
