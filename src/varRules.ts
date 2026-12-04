// varRules.ts
// ------------------------------------------------------------
// 📈 / ƒ A VARIABLE THAT IS WORKED OUT, NOT TYPED (VarDef.pct, VarDef.formula).
//   - pct: "from -50% to +100% of Player HP": rolled once for each copy as it is made, from the other node's value AT
//     THAT MOMENT (so an enemy made later is as strong as the player is later).
//   - formula: JavaScript like a block's box. Once at creation, or `always` (every frame).
// Pure but for the Game it is handed (game.varOf, game.names, game.vars, game.random).
// ------------------------------------------------------------
import type { ObjectDef, VarDef } from './types';

/** The number a % change rolls: base x (1 + p/100), p between min and max (either way round, never under -100). */
export function pctRoll(def: NonNullable<VarDef['pct']>, base: number, rnd: () => number = Math.random): number {
  const a = Math.max(-100, Math.min(def.min, def.max)), b = Math.max(-100, Math.max(def.min, def.max));
  const p = a + rnd() * (b - a);
  let v = base * (1 + p / 100);
  if (def.whole) v = Math.round(v);
  else v = Math.round(v * 100) / 100;
  if (def.whole && def.atLeast1 !== false && v < 1 && base >= 1) v = 1; // (whole numbers only: 0.95 is fine when decimals are)
  return v;
}

const compiled = new Map<string, ((self: unknown, game: unknown) => unknown) | null>();
/** A formula worked out for a copy; undefined if it is broken (the game's console is told once by the caller). */
export function evalFormula(text0: string, self: { vars: Record<string, any> }, game: any): unknown {
  // ({HP} + {Attack} * 3 works too: the same braces a UI text uses)
  const text = text0.replace(/\{\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\}/g, '$1');
  let fn = compiled.get(text);
  if (fn === undefined) {
    try {
      fn = new Function('self', 'game', `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nwith (game.names) with (game.vars) with (self.vars) { return (${text}\n); }`) as (self: unknown, game: unknown) => unknown;
    } catch { fn = null; }
    compiled.set(text, fn);
  }
  if (!fn) return undefined;
  try { return fn(self, game); } catch { return undefined; }
}

/** A copy's starting rolls and formulas, over the plain starting values (a 💾 kept value is left as it was). */
export function applyStartRules(self: { vars: Record<string, any> }, obj: ObjectDef, game: any, kept: Record<string, any>) {
  // ❤️ a Health & damage behaviour's hit points, rolled or worked out, are also its most: the bar starts full
  // (unless the node has a most of its own)
  const hb = obj.behaviours?.find((b) => b.id === 'health');
  const hpName = hb ? String((hb.settings as Record<string, unknown> | undefined)?.name || 'hp') : '';
  const own = new Set((obj.vars ?? []).map((v) => v.name.trim()));
  const set = (name: string, value: unknown) => {
    self.vars[name] = value;
    if (hb && name === hpName && typeof value === 'number' && !own.has(`${name}Max`)) self.vars[`${name}Max`] = value;
  };
  for (const v of obj.vars ?? []) {
    const name = v.name.trim();
    if (!name || name in kept) continue;
    if (v.pct && v.pct.of) {
      const base = Number(game.varOf(v.pct.of, v.pct.name));
      if (Number.isFinite(base)) set(name, pctRoll(v.pct, base));
    }
  }
  for (const v of obj.vars ?? []) {
    const name = v.name.trim();
    if (!name || name in kept || !v.formula?.text.trim()) continue;
    const out = evalFormula(v.formula.text, self, game);
    if (out !== undefined && !(typeof out === 'number' && Number.isNaN(out))) set(name, out);
  }
}

/** Every frame: the formulas marked "always". */
export function applyAlways(self: { vars: Record<string, any> }, obj: ObjectDef, game: any) {
  for (const v of obj.vars ?? []) {
    if (!v.formula?.always || !v.formula.text.trim()) continue;
    const out = evalFormula(v.formula.text, self, game);
    if (out !== undefined && !(typeof out === 'number' && Number.isNaN(out))) self.vars[v.name.trim()] = typeof out === 'number' ? Math.round(out * 100) / 100 : out;
  }
}
