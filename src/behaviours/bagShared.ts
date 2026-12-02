// behaviours/bagShared.ts
// ------------------------------------------------------------
// ⚔️ What the lane-battle and bag presets share: what counts as a TROOP and a
// SPAWNER in a bag, the bag's totals, and the game's phase and speed. Each is
// a few lines of code the presets write into their events, so an event turned
// into blocks still says it all by itself.
//
//   a SPAWNER  a piece with ⏳ Bag spawner (it keeps self.vars._spawn)
//   a TROOP    a piece with an hp number that isn't a spawner
//   TOTALS     attack: every spawner touching a troop; HP: every troop touching a spawner
//   PHASE      game.vars.phase: 'prep', 'battle', 'pick', 'reward' or 'over' (🌊 Wave director); none: always on
//   SPEED      game.vars.speed: ×1 or ×2
// ------------------------------------------------------------
import { lines } from './make';

/** Code: `isTroop(p)` and `isSpawner(p)`. */
export const PIECE_TESTS = lines(
  "const isSpawner = (p) => !!(p && p.vars && p.vars._spawn);",
  "const isTroop = (p) => !!(p && p.vars && typeof p.vars.hp === 'number' && !p.vars._spawn);",
);
/** Code: `bagTotals(board)` -> { attack, hp }, by who touches whom (PIECE_TESTS first). */
export const TOTALS_FN = lines(
  'const bagTotals = (board) => {',
  '  let attack = 0, hp = 0;',
  '  if (!board) return { attack, hp };',
  '  for (const p of board.pieces) {',
  '    if (!p.alive || !p.onGrid) continue;',
  '    const near = board.neighbours(p).map((n) => n.piece);',
  '    if (isSpawner(p) && near.some(isTroop)) attack += Number(p.vars.attack) || 0;',
  '    else if (isTroop(p) && near.some(isSpawner)) hp += Number(p.vars.hp) || 0;',
  '  }',
  '  return { attack: Math.round(attack), hp: Math.round(hp) };',
  '};',
);
/** Code: `fighting` -- whether the battle is on now (no 🌊 Wave director in the game: always). */
export const FIGHTING = "const fighting = game.vars.phase === undefined || game.vars.phase === 'battle';";
/** Code: `fast` -- the game's speed (×1 or ×2). */
export const FAST = 'const fast = Number(game.vars.speed) || 1;';
/** Code: `power` -- the shell's attack stat as a share (100 is ×1; a game without one: ×1). */
export const POWER = "const power = (() => { const a = game.total('attack'); return a > 0 ? a / 100 : 1; })();";
