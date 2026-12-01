// mechanics/fill.ts
// ------------------------------------------------------------
// 🧩 {param}s FILLED IN: what a mechanic, a custom command or a workflow makes, with its values put in.
//   • a string that is exactly "{key}" takes the value AS IT IS (a number stays a number, true stays true);
//   • any other string has each {key} replaced by the value's text ("Add {amount} to {name}");
//   • a {key} with no value given is left as it is (code's own braces stay);
//   • objects and arrays are filled all the way down, as new ones: what's given is never changed.
// Shared by mechanics/, say/ (a custom command's blocks) and workflows/ (a workflow's changes).
// ------------------------------------------------------------

export type FillValues = Record<string, unknown>;

/** A {key}: letters, digits and _, not starting with a digit. */
export const PARAM_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ONE = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/;
const ANY = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

const has = (values: FillValues, k: string) => Object.prototype.hasOwnProperty.call(values, k) && values[k] !== undefined;

/** A value as text in the middle of words: a number as itself, true / false, a list joined with ", ". */
export function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map(asText).join(', ');
  if (v === null || v === undefined) return '';
  return String(v);
}

/** `x` with its {key}s filled from `values` (see the top). */
export function fillParams<T>(x: T, values: FillValues): T {
  if (typeof x === 'string') {
    const one = ONE.exec(x);
    if (one && has(values, one[1])) return values[one[1]] as T;
    return x.replace(ANY, (m, k: string) => (has(values, k) ? asText(values[k]) : m)) as unknown as T;
  }
  if (Array.isArray(x)) return x.map((v) => fillParams(v, values)) as unknown as T;
  if (x && typeof x === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) out[k] = fillParams(v, values);
    return out as T;
  }
  return x;
}

/** The {key}s a thing uses, each once, in the order met. */
export function paramsUsed(x: unknown, found: string[] = []): string[] {
  if (typeof x === 'string') { for (const m of x.matchAll(ANY)) if (!found.includes(m[1])) found.push(m[1]); }
  else if (Array.isArray(x)) for (const v of x) paramsUsed(v, found);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) paramsUsed(v, found);
  return found;
}
