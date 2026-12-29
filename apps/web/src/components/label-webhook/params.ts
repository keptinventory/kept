/** The free parameters of the label webhook as the form edits them, checked as the server does. */

export const MAX_PARAMS = 20;
const NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const VALUE_MAX = 200;

export type ParamRow = { id: number; key: string; value: string };

/** Why a row can't be saved, or null. A fully empty row is ignored, not a problem. */
export function paramProblem(
  r: ParamRow,
  before: ParamRow[],
): 'name' | 'value' | 'duplicate' | 'half' | null {
  const key = r.key.trim();
  if (key === '' && r.value === '') return null;
  if (key === '' || r.value === '') return 'half';
  if (!NAME_RE.test(key)) return 'name';
  if (r.value.length > VALUE_MAX) return 'value';
  if (before.some((b) => b.key.trim() === key)) return 'duplicate';
  return null;
}

export function rowsToParams(rows: ParamRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const key = r.key.trim();
    if (key !== '' && r.value !== '') out[key] = r.value;
  }
  return out;
}
