// checker/index.ts
// ------------------------------------------------------------
// 🩺 THE PROJECT CHECKER: reads a whole project and says what's wrong or missing -- each issue in words for a person,
// where it is (so 📍 Go there can take the maker to it), and, where there's a clear one, a GUIDED FIX: changes through
// the operations layer (checked, looked at in Review changes, one undo step), or a 🧭 workflow to answer ("No node is
// playable" opens the player controls workflow -- fixes are workflows too, so the checker and the assistant share one
// set of questions).
//
// The rules, a file each area (rules/):
//   nodes.ts       a node named that isn't there; a node never in the game; names differing only in case
//   events.ts      unknown events and blocks; an If with no End; empty events; touching nothing; a timer at 0;
//                  messages nobody hears or sends; variables nothing sets; sounds, rooms, paths, tiles, stories,
//                  tables that aren't there
//   behaviours.ts  each behaviour's own warning; one needing a player when none is playable; one on twice
//   game.ts        no player while something needs one; nothing placed; the first room empty; a big room's camera
//   winLose.ts     rules about variables that aren't there; rules that can never happen; no way to win or lose
//   mechanics.ts   linked mechanics the game doesn't keep (or not that version); updates; copied ones changed
//   perf.ts        cheap performance tips: many 'precise' masks; making something every frame
//   read.ts        what they all read: the project gone through once, shared by one check's rules
//
// HONEST LIMITS: it reads blocks, behaviours, mechanics, rules and rooms. A Custom code block is searched as text for a
// few plain things (a node made by name, a message sent by name, a variable given a value) and its meaning is never
// claimed: what code does as it runs isn't checked. Nothing here changes the project.
// Pure and quick: no page, no editor state. MEASURED on the build machine (shared, busy): a 100-node, 20-room game
// checked again in 5 to 14 ms; the first check of it, which writes each way a behaviour is set's events once, 30 to
// 70 ms (scripts/test-checker.mts measures it). checkerSheet.ts is the 🩺 Check my game sheet (it imports this; this
// never imports it, so the checker runs without a page).
// ------------------------------------------------------------
import type { Project } from '../types';
import type { CheckRule, CheckerApi, Issue } from './types';
import { sharing } from './rules/read';
import { NODE_RULES } from './rules/nodes';
import { EVENT_RULES } from './rules/events';
import { BEHAVIOUR_RULES } from './rules/behaviours';
import { GAME_RULES } from './rules/game';
import { WIN_LOSE_RULES } from './rules/winLose';
import { MECHANIC_RULES } from './rules/mechanics';
import { PERF_RULES } from './rules/perf';

export * from './types';
export { closeName } from './rules/read';

/** 🩺 Every rule, in the order they're checked (and their issues listed, within each level). */
const RULES: CheckRule[] = [...GAME_RULES, ...NODE_RULES, ...EVENT_RULES, ...BEHAVIOUR_RULES, ...WIN_LOSE_RULES, ...MECHANIC_RULES, ...PERF_RULES];

/** Every rule there is. */
export function rules(): CheckRule[] {
  return RULES.slice();
}

const RANK: Record<Issue['level'], number> = { error: 0, warning: 1, tip: 2 };

/**
 * 🩺 Check a whole project: every rule over one reading of it -- errors first, then warnings, then tips (each rule's
 * issues in the order found, the rules in their order). An issue's id is kept unique (a second with the same id gets
 * "#2"). A rule that can't finish (a broken part of the project it didn't expect) says so as a tip, and the rest go on.
 */
export function checkProject(p: Project): Issue[] {
  const found: Issue[] = [];
  sharing(p, () => {
    for (const rule of RULES) {
      try { found.push(...rule.check(p)); } catch (err) {
        found.push({ id: `checker:${rule.id}`, rule: 'checker', level: 'tip', where: {},
          text: `🩺 This check couldn’t finish “${rule.what}” (part of the game isn’t as expected: ${(err as Error)?.message ?? err}). The rest was checked.` });
      }
    }
  });
  const ids = new Map<string, number>();
  for (const it of found) {
    const n = (ids.get(it.id) ?? 0) + 1;
    ids.set(it.id, n);
    if (n > 1) it.id = `${it.id}#${n}`;
  }
  return found.map((it, k) => ({ it, k })).sort((a, b) => RANK[a.it.level] - RANK[b.it.level] || a.k - b.k).map((x) => x.it);
}

/** How many of each level, in words: "2 problems · 1 warning · 3 tips" ('' for none). */
export function summaryOf(issues: Issue[]): string {
  const n = (l: Issue['level']) => issues.filter((i) => i.level === l).length;
  const e = n('error'), w = n('warning'), t = n('tip');
  return [
    e ? `${e} problem${e === 1 ? '' : 's'}` : '',
    w ? `${w} warning${w === 1 ? '' : 's'}` : '',
    t ? `${t} tip${t === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
}

/** 🩺 The checker's entry points (types.ts CheckerApi). */
export const CHECKER: CheckerApi = { rules, checkProject };
