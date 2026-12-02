// checker/rules/perf.ts
// ------------------------------------------------------------
// 🐢 THE CHECKER'S CHEAP PERFORMANCE TIPS -- only clear ones, read straight off the project:
//   perf-precise  many copies of a node with a 'precise' mask in one room: each one's picture is read for its edges
//                 every frame it touches something. 'Precise, all frames' (one steady shape) or a box is far lighter.
//   every-frame   a Create block run every frame with nothing in front of it to stop it (60 new copies a second:
//                 a warning -- it's rarely what's meant, and it slows the game to a crawl), or a burst or a sound
//                 every frame (a tip). An If, an Only continue if, or Custom code before it (which may stop it --
//                 code is read, not understood) and it isn't said.
// ------------------------------------------------------------
import type { CheckRule, Issue } from '../types';
import { scanOf, issue, eventsOf, eventSaid, blockSaid, nodeSaid, isGate } from './read';

/** How many copies of a node with a 'precise' mask in one room before it's said. GAME TUNING: a phone checks a few
 *  dozen picture edges a frame without a stutter; past this, a box or 'all frames' is worth it. */
export const PRECISE_MANY = 20;

const perfPrecise: CheckRule = {
  id: 'perf-precise',
  what: `Many copies (over ${PRECISE_MANY}) of a node with a ‘precise’ collision mask in one room.`,
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) {
      if (o.sprite?.mask?.kind !== 'precise') continue;
      for (const r of scan.rooms) {
        const n = scan.placedIn.get(r.id)?.get(o.id) ?? 0;
        if (n <= PRECISE_MANY) continue;
        out.push(issue('perf-precise', `${o.name}:${r.name}`, 'tip',
          `${nodeSaid(o)}: ${n} copies in ${r.name} with a ‘precise’ collision mask — each reads its picture’s edges every frame it touches something. ‘Precise, all frames’ or a box is much lighter on a phone.`,
          { node: o.id, room: r.id }));
      }
    }
    return out;
  },
};

/** The events that run every frame. */
const EVERY_FRAME = new Set(['step', 'stepBegin', 'stepEnd', 'draw', 'drawUnder', 'drawGui']);
/** The blocks that shouldn't run every frame with nothing to stop them, and how bad it is. */
const HEAVY: Record<string, { level: Issue['level']; what: string }> = {
  spawn: { level: 'warning', what: 'makes a new copy every frame — 60 a second' },
  spawnRandom: { level: 'warning', what: 'makes a new copy every frame — 60 a second' },
  spawnAtPoint: { level: 'warning', what: 'makes a new copy every frame — 60 a second' },
  shootForward: { level: 'warning', what: 'fires a new shot every frame — 60 a second' },
  burst: { level: 'tip', what: 'starts a burst of particles every frame — 60 a second' },
  playSound: { level: 'tip', what: 'starts the sound again every frame — 60 times a second' },
};
const everyFrame: CheckRule = {
  id: 'every-frame',
  what: 'A Create block (or a burst, a sound) run every frame with nothing in front of it to stop it.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if (!EVERY_FRAME.has(ev.type)) return;
      const live = scan.liveBlocks(ev);
      for (let k = 0; k < live.length; k++) {
        const { a, i } = live[k];
        if (isGate(a)) break;
        const heavy = HEAVY[a.block];
        if (!heavy) continue;
        out.push(issue('every-frame', `${o.name}:e${e}b${i}`, heavy.level,
          `${nodeSaid(o)} · ${eventSaid(ev)} · ${blockSaid(a)}: it ${heavy.what}. Put it in ⏱ Every … seconds, or under an If.`,
          { node: o.id, event: e, block: i }));
      }
    });
    return out;
  },
};

/** 🐢 The performance tips, in the order they're checked. */
export const PERF_RULES: CheckRule[] = [perfPrecise, everyFrame];
