import { describe, expect, it } from 'vitest';
import { planCompartments } from './compartment-plan.js';

// The compartments a furniture gets, worked out from its layout and patterns (#436). No
// database: the plan is a pure function; the sentences are the ones `from-template` answers with.

const input = (over: Partial<Parameters<typeof planCompartments>[0]> = {}) => ({
  layout: { kind: 'grid' as const, across: 2, up: 4 },
  parent: null,
  parentName: 'Shelf',
  defaults: { compartmentName: null, codePattern: null },
  ...over,
});

const hintOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    return { status: (e as { status: number }).status, hint: (e as { hint?: string }).hint };
  }
  return null;
};

describe('planCompartments', () => {
  it('names and numbers a 2 x 4 cube grid as it stands, upright', () => {
    const plan = planCompartments(input());
    expect(plan.orientation).toBe('upright');
    expect(plan.cells).toHaveLength(8);
    expect(plan.cells[0]?.name).toBe('Cube 1');
    expect(plan.cells[7]?.n).toBe(8);
    expect(plan.cells.every((c) => c.code === null)).toBe(true);
    expect(new Set(plan.cells.map((c) => c.id)).size).toBe(8);
  });

  it('lies a non-square grid on its side', () => {
    const plan = planCompartments(input({ orientation: 'side' }));
    expect(plan.orientation).toBe('side');
    // 2 across x 4 up, on its side: 4 across, 2 up.
    expect(plan.cells).toHaveLength(8);
    expect(plan.cells[3]).toMatchObject({ row: 1, col: 4, n: 4 });
  });

  it('fills {parent} and {col:02}{row:02} from the parent code', () => {
    const plan = planCompartments(
      input({ parent: 'KX01', codePattern: '{parent}-F{col:02}{row:02}' }),
    );
    expect(plan.codePattern).toBe('{parent}-F{col:02}{row:02}');
    expect(plan.cells[0]?.code).toBe('KX01-F0101');
  });

  it('takes the template’s patterns when the body gives none, the body’s when it does', () => {
    const defaults = { compartmentName: 'Slot {n}', codePattern: 'S{n}' };
    const own = planCompartments(input({ defaults }));
    expect(own.namePattern).toBe('Slot {n}');
    expect(own.cells[1]).toMatchObject({ name: 'Slot 2', code: 'S2' });
    const given = planCompartments(
      input({ defaults, compartmentName: 'Bin {n}', codePattern: null }),
    );
    expect(given.namePattern).toBe('Bin {n}');
    expect(given.codePattern).toBeNull();
    expect(given.cells[1]).toMatchObject({ name: 'Bin 2', code: null });
  });

  it('counts levels with the count it is given', () => {
    const plan = planCompartments(input({ layout: { kind: 'levels', count: 4 }, count: 6 }));
    expect(plan.layout).toEqual({ kind: 'levels', count: 6 });
    expect(plan.cells.map((c) => c.name)).toEqual([
      'Shelf 1',
      'Shelf 2',
      'Shelf 3',
      'Shelf 4',
      'Shelf 5',
      'Shelf 6',
    ]);
  });

  describe('refuses with the sentences from-template gives', () => {
    it('a count on a grid', () => {
      expect(hintOf(() => planCompartments(input({ count: 3 })))).toEqual({
        status: 400,
        hint: 'Check body.count: only levels and drawers take a count.',
      });
    });

    it('a count the layout cannot build', () => {
      expect(
        hintOf(() => planCompartments(input({ layout: { kind: 'levels', count: 4 }, count: 41 }))),
      ).toEqual({ status: 400, hint: 'Check body.count: Choose 1 to 40.' });
    });

    it('lying on its side for a square grid', () => {
      expect(
        hintOf(() =>
          planCompartments(
            input({ layout: { kind: 'grid', across: 2, up: 2 }, orientation: 'side' }),
          ),
        ),
      ).toEqual({
        status: 400,
        hint: 'Check body.orientation: only a grid that isn’t square can lie on its side.',
      });
    });

    it('{parent} in the code pattern without a code', () => {
      expect(hintOf(() => planCompartments(input({ codePattern: '{parent}-F{n}' })))).toEqual({
        status: 400,
        hint: 'Give the furniture its own code: the compartments’ codes start with it.',
      });
    });

    it('{parent} in the name pattern without a code', () => {
      expect(
        hintOf(() => planCompartments(input({ compartmentName: 'Cube {parent} {n}' }))),
      ).toEqual({
        status: 400,
        hint: 'Give the furniture its own code: the compartments’ names use it.',
      });
    });

    it('a compartment name over 120 characters', () => {
      expect(
        hintOf(() =>
          planCompartments(
            input({ parentName: 'Y'.repeat(118), compartmentName: 'Cube {n} {parent_name}' }),
          ),
        ),
      ).toEqual({
        status: 400,
        hint: 'Check body.compartmentName: each name is 1 to 120 characters.',
      });
    });

    it('names each of these refusals by a stable key, the body’s `problem` (#759)', () => {
      const problemOf = (fn: () => unknown) => {
        try {
          fn();
        } catch (e) {
          return (e as { extra?: { problem?: string } }).extra?.problem;
        }
        return null;
      };
      expect(problemOf(() => planCompartments(input({ codePattern: '{parent}-F{n}' })))).toBe(
        'codes_need_parent_code',
      );
      expect(
        problemOf(() => planCompartments(input({ compartmentName: 'Cube {parent} {n}' }))),
      ).toBe('names_need_parent_code');
      expect(
        problemOf(() =>
          planCompartments(
            input({ parentName: 'Y'.repeat(118), compartmentName: 'Cube {n} {parent_name}' }),
          ),
        ),
      ).toBe('compartment_name_length');
    });
  });
});
