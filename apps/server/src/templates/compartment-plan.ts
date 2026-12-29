import {
  type CompartmentCell,
  type CompartmentsProblem,
  canTurn,
  cellsOf,
  DEFAULT_COMPARTMENT_NAMES,
  fillPattern,
  layoutProblem,
  newId,
  type PlaceLayout,
  type PlaceOrientation,
  usesParent,
  withCount,
} from '@kept/shared';
import { codeOf } from '../codes/service.js';
import { AppError, invalid } from '../http/errors.js';

/** A 400 with its sentence and its stable key (`problem`, #759). */
export const refusedPlan = (hint: string, problem: CompartmentsProblem) =>
  new AppError('validation', 400, hint, { problem });

/** One compartment as it will be written: its cell, a new id, its name and its code (if any). */
export type PlannedCompartment = CompartmentCell & {
  id: string;
  name: string;
  code: string | null;
};

/** The compartments a furniture gets, and the layout and patterns they came from. */
export type CompartmentPlan = {
  layout: PlaceLayout;
  orientation: PlaceOrientation;
  namePattern: string;
  codePattern: string | null;
  cells: PlannedCompartment[];
};

/**
 * Works out a furniture's compartments from its layout and patterns: no database, nothing
 * written. `from-template` and (#436) adding compartments to a place that exists share it.
 * `defaults` are the template's own patterns, used when the caller gives none; `parent` is the
 * furniture's own code, if it has one. Refuses with the same sentences `from-template` always
 * has.
 */
export function planCompartments(input: {
  layout: PlaceLayout;
  count?: number | undefined;
  orientation?: PlaceOrientation | undefined;
  compartmentName?: string | undefined;
  codePattern?: string | null | undefined;
  parent: string | null;
  parentName: string;
  defaults: { compartmentName: string | null | undefined; codePattern: string | null | undefined };
}): CompartmentPlan {
  if (input.count !== undefined && input.layout.kind === 'grid') {
    throw invalid('Check body.count: only levels and drawers take a count.');
  }
  const layout = withCount(input.layout, input.count);
  const problem = layoutProblem(layout);
  if (problem) throw invalid(`Check body.count: ${problem}`);
  const orientation: PlaceOrientation = input.orientation ?? 'upright';
  if (orientation === 'side' && !canTurn(layout)) {
    throw invalid('Check body.orientation: only a grid that isn’t square can lie on its side.');
  }
  const namePattern =
    input.compartmentName ??
    input.defaults.compartmentName ??
    DEFAULT_COMPARTMENT_NAMES[layout.kind];
  const codePattern =
    input.codePattern !== undefined ? input.codePattern : input.defaults.codePattern;
  const { parent } = input;
  if (codePattern && usesParent(codePattern) && !parent) {
    throw refusedPlan(
      'Give the furniture its own code: the compartments’ codes start with it.',
      'codes_need_parent_code',
    );
  }
  if (usesParent(namePattern) && !parent) {
    throw refusedPlan(
      'Give the furniture its own code: the compartments’ names use it.',
      'names_need_parent_code',
    );
  }
  const parents = { parent, parentName: input.parentName };
  const cells: PlannedCompartment[] = cellsOf(layout, orientation).map((cell) => {
    const name = fillPattern(namePattern, { ...cell, ...parents }).trim();
    if (name.length === 0 || name.length > 120) {
      throw refusedPlan(
        'Check body.compartmentName: each name is 1 to 120 characters.',
        'compartment_name_length',
      );
    }
    const code = codePattern
      ? codeOf(fillPattern(codePattern, { ...cell, ...parents }), 'derived code')
      : null;
    return { ...cell, id: newId(), name, code };
  });
  return { layout, orientation, namePattern, codePattern: codePattern ?? null, cells };
}
