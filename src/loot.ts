// loot.ts
// ------------------------------------------------------------
// 🎁 LOOT: what something drops when it's destroyed, defeated or opened.
//
// It's picked from one of two places:
//   - a 🎲 random table (Game tab › 🎲 Random tables), by its name -- its entries are node names, weighted;
//   - a list with chances, typed where it's used: "Coin 60, Gem 30, Heart 10" -- a node's name, then its weight
//     (no number: 1; "60%" reads as 60). Weights are shares, not percents: "Coin 3, Gem 1" drops a Coin three
//     times as often as a Gem.
// "nothing" (or "none", "-") in either is a chance of nothing: "Coin 50, nothing 50" drops a Coin half the time.
//
// Pure: the game makes the copies (runtime.ts Game.dropLoot, popping them out round where the loot came from);
// 🎁 Drops loot (behaviours/loot.ts) and the 🎁 Drop loot block call it. Nothing here touches a page.
// ------------------------------------------------------------

/** One entry of a loot list: a node's name ('' for nothing) and its weight (its share of the picks). */
export interface LootEntry {
  name: string;
  weight: number;
}

/** The words that mean "nothing" in a loot list or a table's entry. */
export const NOTHING_WORDS = ['nothing', 'none', 'no drop', '-', '—', '(nothing)'];

/** Is this entry a chance of nothing? (blank too) */
export function isNothing(name: unknown): boolean {
  const t = String(name ?? '').trim().toLowerCase();
  return t === '' || NOTHING_WORDS.includes(t);
}

/**
 * "Coin 60, Gold Coin 2.5, Heart" → Coin 60, Gold Coin 2.5, Heart 1. A name, then its weight (a number at its end,
 * after a space; "60%" is 60); none: 1. Split at commas, semicolons or new lines. A nothing entry ("nothing 20") comes
 * back named ''. An entry with a weight of 0 or less is kept (it can't come up) so it can be read back as it was typed.
 */
export function lootList(text: unknown): LootEntry[] {
  const out: LootEntry[] = [];
  for (const part of String(text ?? '').split(/[,;\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const m = /^(.*\S)\s+(\d+(?:\.\d+)?|\.\d+)\s*%?$/.exec(t);
    const name = (m ? m[1] : t).trim();
    const weight = m ? Number(m[2]) : 1;
    out.push({ name: isNothing(name) ? '' : name, weight: Number.isFinite(weight) ? weight : 1 });
  }
  return out;
}

/** One pick from a loot list by its weights: a node's name, or '' (nothing, or nothing can come up). */
export function pickLoot(entries: LootEntry[], rnd: () => number = Math.random): string {
  let sum = 0;
  for (const e of entries) sum += Math.max(0, e.weight);
  if (sum <= 0) return '';
  let at = rnd() * sum;
  for (const e of entries) {
    at -= Math.max(0, e.weight);
    if (at < 0) return e.name;
  }
  return entries[entries.length - 1]?.name ?? '';
}

/**
 * What each entry's chance is, out of 100 (for a card's line: "Coin 60% · Gem 30% · nothing 10%"). Entries with the
 * same name are added together.
 */
export function lootChances(entries: LootEntry[]): { name: string; percent: number }[] {
  let sum = 0;
  for (const e of entries) sum += Math.max(0, e.weight);
  if (sum <= 0) return [];
  const by = new Map<string, number>();
  for (const e of entries) if (e.weight > 0) by.set(e.name, (by.get(e.name) ?? 0) + e.weight);
  return [...by].map(([name, w]) => ({ name, percent: (w / sum) * 100 }));
}

/** "Coin 60% · Gem 30% · nothing 10%" (rounded: under 1% shows as <1%). */
export function chancesText(entries: LootEntry[]): string {
  return lootChances(entries)
    .map(({ name, percent }) => `${name || 'nothing'} ${percent < 1 ? '<1' : Math.round(percent)}%`)
    .join(' · ');
}

/**
 * Where each of `n` drops pops out to, round a middle: evenly round it (a little off, so it doesn't look ruled), each
 * between `spread` × 0.65 and × 1 away -- one drop: anywhere within `spread`. `turn` turns the whole ring (radians).
 * Offsets from the middle, in pixels.
 */
export function scatterOffsets(n: number, spread: number, turn = 0, rnd: () => number = Math.random): { dx: number; dy: number }[] {
  const out: { dx: number; dy: number }[] = [];
  const s = Math.max(0, Number(spread) || 0);
  for (let i = 0; i < n; i++) {
    const a = turn + (i * Math.PI * 2) / Math.max(1, n) + (rnd() - 0.5) * 0.6;
    const r = s * (n > 1 ? 0.65 + rnd() * 0.35 : rnd());
    out.push({ dx: Math.cos(a) * r, dy: Math.sin(a) * r });
  }
  return out;
}
