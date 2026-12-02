// checker/rules/behaviours.ts
// ------------------------------------------------------------
// 🧲 THE CHECKER'S RULES ABOUT BEHAVIOURS (what in a behaviour names a node or a sound is in nodes.ts and events.ts):
//   behaviour-warn    each behaviour's own ⚠️ warning, as its card says it (behaviours/index.ts warnOf).
//   behaviour-player  a behaviour whose box left blank means 🎮 the player -- Follow & attack chasing the player, a
//                     collectible picked up by the player… -- while no node is playable: it never finds anyone.
//                     Fix: 🧭 the player-controls workflow (the likely player named, when there's one).
//   behaviour-twice   the same behaviour twice on a node: only the first runs.
// ------------------------------------------------------------
import type { CheckRule, Issue } from '../types';
import { BEHAVIOUR_MAP, usesOf, warnOf } from '../../behaviours';
import { scanOf, issue, nodeSaid, behaviourSaid, playerUse, type Scan } from './read';

const behaviourWarn: CheckRule = {
  id: 'behaviour-warn',
  what: 'A behaviour’s own ⚠️ warning (as its card says it).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) {
      const seen = new Set<string>();
      for (const use of usesOf(o)) {
        if (use.off || !BEHAVIOUR_MAP[use.id] || seen.has(use.id)) continue;
        seen.add(use.id);
        let w: string | null = null;
        try { w = warnOf(use, o); } catch { w = null; }
        if (w) out.push(issue('behaviour-warn', `${o.name}:${use.id}`, 'warning', `${nodeSaid(o)} · ${behaviourSaid(use.id)}: ${w}`, { node: o.id, behaviour: use.id }));
      }
    }
    return out;
  },
};

/** 🧭 The player-controls workflow as a fix, with the likely player named when there's one. */
export function playerFix(scan: Scan): NonNullable<Issue['fix']> {
  const who = scan.likelyPlayer;
  return who
    ? { label: `🎮 Make ${who.name} the player`, workflow: 'pf.player-controls', answers: { player: who.name } }
    : { label: '🎮 Set up player controls', workflow: 'pf.player-controls' };
}

const behaviourPlayer: CheckRule = {
  id: 'behaviour-player',
  what: 'A behaviour that needs a 🎮 player (a box left blank: the player) while no node is playable.',
  check(p) {
    const scan = scanOf(p);
    if (scan.playable.length) return [];
    const out: Issue[] = [];
    for (const o of scan.nodes) for (const use of usesOf(o)) {
      const does = playerUse(use);
      if (!does) continue;
      out.push(issue('behaviour-player', `${o.name}:${use.id}`, 'error',
        `${nodeSaid(o)} · ${behaviourSaid(use.id)} ${does}, but no node is 🎮 playable, so there’s no player: it never finds anyone.`,
        { node: o.id, behaviour: use.id }, playerFix(scan)));
    }
    return out;
  },
};

const behaviourTwice: CheckRule = {
  id: 'behaviour-twice',
  what: 'The same behaviour twice on one node (only the first runs).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) {
      const seen = new Set<string>();
      for (const use of usesOf(o)) {
        if (seen.has(use.id)) out.push(issue('behaviour-twice', `${o.name}:${use.id}`, 'warning', `${nodeSaid(o)} has ${behaviourSaid(use.id)} twice: only the first one runs (take the other off).`, { node: o.id, behaviour: use.id }));
        seen.add(use.id);
      }
    }
    return out;
  },
};

/** 🧲 The rules about behaviours, in the order they're checked. */
export const BEHAVIOUR_RULES: CheckRule[] = [behaviourWarn, behaviourPlayer, behaviourTwice];
