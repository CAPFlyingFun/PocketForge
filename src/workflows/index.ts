// workflows/index.ts
// ------------------------------------------------------------
// 🧭 THE WORKFLOWS: every one there is -- the twelve built in (workflows/defs/), and more from My Library and Forge Packs
// once they're handed in (setMoreWorkflows) -- the 🔎 search that finds the ones a request may mean ("make my player
// move with the arrows" → 🎮 Player controls), and WORKFLOW_API: the whole of workflows/types.ts WorkflowApi, for the
// assistant (its runs are workflows/engine.ts).
// ------------------------------------------------------------
import type { WorkflowApi, WorkflowDef } from './types';
import { answer, asking, back, checkRun, checkWorkflow, markDone, readyParts, remainingOps, skip, startRun, tidyOps } from './engine';
import { playerControls } from './defs/player-controls';
import { healthDamage } from './defs/health-damage';
import { collectibles } from './defs/collectibles';
import { enemyMovement } from './defs/enemy-movement';
import { camera } from './defs/camera';
import { winLose } from './defs/win-lose';
import { resourceCollection } from './defs/resource-collection';
import { shootingCombat } from './defs/shooting-combat';
import { towerDefense } from './defs/tower-defense';
import { loot } from './defs/loot';
import { spawner } from './defs/spawner';
import { hud } from './defs/hud';

export * from './types';
export { answer, asking, back, checkRun, checkWorkflow, markDone, readyParts, remainingOps, skip, startRun, tidyOps };

/** 🧭 The workflows built in, in the order they're offered. */
export const BUILT_IN_WORKFLOWS: WorkflowDef[] = [
  playerControls, healthDamage, collectibles, enemyMovement, camera, winLose, resourceCollection, shootingCombat, towerDefense, loot, spawner, hud,
];

/** (more, from My Library and Forge Packs) */
let more: WorkflowDef[] = [];
/**
 * 📚 Workflows from My Library and Forge Packs, handed in (each time, the whole list). One that's wrong
 * (checkWorkflow) is left out; one with a built-in one's id replaces it only at a newer version.
 */
export function setMoreWorkflows(list: WorkflowDef[]): void {
  more = list.filter((d) => checkWorkflow(d).length === 0);
}
/** Every workflow there is: the built-in ones (or a newer version of one), then the rest. */
export function workflows(): WorkflowDef[] {
  const out = BUILT_IN_WORKFLOWS.map((b) => more.filter((m) => m.id === b.id && m.version > b.version).sort((x, y) => y.version - x.version)[0] ?? b);
  for (const m of more) if (!out.some((d) => d.id === m.id)) out.push(m);
  return out;
}
/** A workflow by its id (null: none). */
export function workflowById(id: string): WorkflowDef | null {
  return workflows().find((d) => d.id === id) ?? null;
}

// ============================================================
// 🔎 Finding the ones a request may mean
// ============================================================
/** Words that say nothing about what's wanted. */
const STOP = new Set([
  'a', 'an', 'the', 'my', 'me', 'i', 'im', 'you', 'your', 'it', 'its', 'to', 'of', 'and', 'or', 'with', 'for', 'in', 'on', 'at',
  'by', 'from', 'into', 'that', 'this', 'these', 'those', 'there', 'is', 'are', 'be', 'was', 'do', 'does', 'did', 'can', 'could',
  'would', 'should', 'will', 'how', 'what', 'when', 'where', 'which', 'who', 'make', 'makes', 'made', 'making', 'want', 'wants',
  'let', 'lets', 'please', 'some', 'so', 'add', 'give', 'get', 'put', 'set', 'need', 'like', 'as', 'game', 'games', 'thing',
  'things', 'something', 'have', 'has', 'all', 'any', 'one', 'them', 'they', 'we', 'our', 'just', 'now', 'then', 'help',
]);
/** Words that mean the same here, as their stems. */
const SAME: Record<string, string> = {
  won: 'win', los: 'lose', lost: 'lose', defenc: 'defens', collectibl: 'collect', shot: 'shoot', shooter: 'shoot', liv: 'life',
  lif: 'life', leav: 'leaf', coin: 'coin', monster: 'enemy', baddy: 'enemy', baddi: 'enemy', cam: 'camera', hp: 'health',
  hitpoint: 'health', keyboard: 'key', wasd: 'key', arrow: 'arrow', fight: 'combat', harvest: 'collect', gather: 'collect',
};
/** A word as its stem: "enemies" → enemy, "chasing" → chas, "follows" → follow, "won" → win. */
function stem(raw: string): string {
  let w = raw.toLowerCase().replace(/['’]s$/, '');
  if (SAME[w]) return SAME[w];
  const undouble = () => { if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1); };
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) { w = w.slice(0, -3); undouble(); }
  else if (w.length > 4 && w.endsWith('ed')) { w = w.slice(0, -2); undouble(); }
  else if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return SAME[w] ?? w;
}
/** Words as stems, without the ones that say nothing. */
function wordsOf(text: string, keepStop = false): string[] {
  return String(text ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && (keepStop || !STOP.has(w))).map(stem);
}
/**
 * 🔎 The workflows a request may mean, best first, each with how well it fits (0..1): each of its words found in a
 * workflow's name counts 1, in its search words 0.8, in what it builds 0.5 -- over the words asked for.
 */
export function findWorkflows(text: string, max = 3): { def: WorkflowDef; score: number }[] {
  const asked = [...new Set(wordsOf(text))];
  if (!asked.length) return [];
  const scored = workflows().map((def, order) => {
    const name = new Set(wordsOf(def.name, true)), words = new Set(wordsOf(def.words, true)), what = new Set(wordsOf(def.what, true));
    const sum = asked.reduce((t, w) => t + (name.has(w) ? 1 : words.has(w) ? 0.8 : what.has(w) ? 0.5 : 0), 0);
    return { def, score: Math.round((sum / asked.length) * 1000) / 1000, order };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, Math.max(0, max))
    .map(({ def, score }) => ({ def, score }));
}

/** 🧭 Everything the assistant needs of the workflows (workflows/types.ts WorkflowApi). */
export const WORKFLOW_API: WorkflowApi = {
  workflows, findWorkflows, checkWorkflow, startRun, asking, answer, skip, back, markDone, remainingOps, checkRun,
};
