// checker/rules/nodes.ts
// ------------------------------------------------------------
// 🔷 THE CHECKER'S RULES ABOUT NODES:
//   missing-node   something names a node that isn't there -- a block's node box, a 💥 When touching event, a
//                  behaviour's setting, a 🏁 win & lose rule, a room's 🎥 camera, an item's node, who the game starts
//                  with, a node's parent. The game matches names EXACTLY (capitals too: runtime.ts isA), so "bug" for
//                  a node called Bug is missing too. Fix: the close name put in (a block, a behaviour, a rule), or a
//                  node by that name made (when there's no close name: making "bug" beside Bug would only muddle).
//   never-placed   a node never placed in a room, never made by anything, and not 🎮 playable: it's never in the game.
//                  Fix: one placed in the first room.
//   name-case      two nodes whose names differ only in case (or are the same): a name means both, or the wrong one.
//                  Fix (case only): the second renamed, and what names it exactly follows.
// ------------------------------------------------------------
import type { ObjectDef, GameRule, WinLoseRules } from '../../types';
import type { Op } from '../../ops/types';
import type { CheckRule, Issue, IssueWhere } from '../types';
import { BLOCK_MAP, NODE_EVENTS } from '../../blocks';
import { BEHAVIOUR_MAP, shownSettings, usesOf } from '../../behaviours';
import { badName } from '../../ops/core';
import { scanOf, issue, namesIn, nameOfAmount, eventsOf, argsOf, eventRef, eventSaid, blockSaid, nodeSaid, behaviourSaid, closeName, type Scan } from './read';

/** One place a node is named. */
interface Mention {
  /** The name as written. */
  name: string;
  /** What it's about, for the issue's id ("Ant:e2b0.object"). */
  key: string;
  where: IssueWhere;
  /** The place in words ("🐜 Ant · 💥 When touching Spidr"): said only for an issue. */
  said: () => string;
  /** The changes that put another name in its place (null: no change can). */
  swap: ((to: string) => Op[]) | null;
  /** Words that mean something else here: '@player' (a camera: 🎮 the one the player controls), 'all' (📨 a message
   *  to everything). */
  allow?: string[];
}

/** The words a block's node box takes that aren't nodes (runtime.ts: camera.follow('@player'), send(…, 'all')). */
const ALLOWED: Record<string, string[]> = { 'cameraFollow.who': ['@player'], 'sendMessage.to': ['all'] };

/** A list with one of its names swapped ("Rock, Pebble" with Pebble → Stone). */
function swapIn(list: unknown, from: string, to: string, amounts = false): string {
  return String(list ?? '').split(',').map((x) => {
    const t = x.trim();
    const n = amounts ? nameOfAmount(t) : t;
    return n === from ? to + t.slice(n.length) : t;
  }).filter(Boolean).join(', ');
}

/** Every place a node is named (blocks and events that run, behaviours on, rules, cameras, items, the start). */
function mentions(scan: Scan): Mention[] {
  const out: Mention[] = [];
  for (const o of scan.nodes) {
    // ---- its own events: 💥 When touching, and blocks' node boxes ----
    eventsOf(o).forEach((ev, e) => {
      if (ev.off) return;
      const at = () => `${nodeSaid(o)} · ${eventSaid(ev)}`;
      if (NODE_EVENTS.has(ev.type)) for (const n of namesIn(ev.param)) out.push({ name: n, key: `${o.name}:e${e}`, where: { node: o.id, event: e }, said: at, swap: null });
      for (const { a, i } of scan.liveBlocks(ev)) {
        const def = BLOCK_MAP[a.block];
        if (!def) continue;
        for (const q of def.params) {
          if (q.kind !== 'object') continue;
          const v = argsOf(a)[q.key];
          for (const n of namesIn(v)) {
            out.push({
              name: n, key: `${o.name}:e${e}b${i}.${q.key}`, where: { node: o.id, event: e, block: i }, said: () => `${at()} · ${blockSaid(a)}`,
              allow: ALLOWED[`${a.block}.${q.key}`],
              swap: (to) => [{ op: 'block.set', node: { id: o.id }, event: eventRef(o, e), at: i, args: { [q.key]: swapIn(v, n, to) } }],
            });
          }
        }
      }
    });
    // ---- its linked mechanics' events (made as the game starts: changed by the mechanic's values, not here) ----
    for (const { ev, from } of scan.runEvents(o)) {
      if (from !== 'mechanic') continue;
      const at = () => `${nodeSaid(o)} · 🧩 ${ev.group ?? 'a mechanic'} · ${eventSaid(ev)}`;
      if (NODE_EVENTS.has(ev.type)) for (const n of namesIn(ev.param)) out.push({ name: n, key: `${o.name}:m:${ev.group}:${ev.type}`, where: { node: o.id }, said: at, swap: null });
      for (const { a } of scan.liveBlocks(ev)) {
        const def = BLOCK_MAP[a.block];
        for (const q of def?.params ?? []) if (q.kind === 'object') for (const n of namesIn(argsOf(a)[q.key])) {
          out.push({ name: n, key: `${o.name}:m:${ev.group}:${a.block}.${q.key}`, where: { node: o.id }, said: () => `${at()} · ${blockSaid(a)}`, swap: null, allow: ALLOWED[`${a.block}.${q.key}`] });
        }
      }
    }
    // ---- its behaviours' settings (those shown as it's set: the others aren't read) ----
    const seen = new Set<string>();
    for (const use of usesOf(o)) {
      const def = BEHAVIOUR_MAP[use.id];
      if (!def || use.off) continue;
      const first = !seen.has(use.id);
      seen.add(use.id);
      for (const sd of shownSettings(use)) {
        const amounts = sd.kind === 'text' && (sd as { names?: boolean }).names === true;
        if (sd.kind !== 'object' && !amounts) continue;
        const v = use.settings?.[sd.key];
        if (typeof v !== 'string') continue;
        for (const raw of namesIn(v)) {
          const n = amounts ? nameOfAmount(raw) : raw;
          if (!n) continue;
          out.push({
            name: n, key: `${o.name}:${use.id}.${sd.key}`, where: { node: o.id, behaviour: use.id }, said: () => `${nodeSaid(o)} · ${behaviourSaid(use.id)} · ${sd.label}`,
            swap: first ? (to) => [{ op: 'behaviour.ensure', node: { id: o.id }, id: use.id, settings: { [sd.key]: swapIn(v, n, to, amounts) } }] : null,
          });
        }
      }
    }
  }
  // ---- 🎒 an item's node ----
  for (const it of Array.isArray(scan.p.items) ? scan.p.items : []) {
    if (it?.object) out.push({ name: String(it.object).trim(), key: `item:${it.name}`, where: {}, said: () => `🎒 The item ${it.name}’s node`, swap: null });
  }
  // ---- 🏁 win & lose rules ----
  for (const set of scan.ruleSets) {
    for (const side of ['win', 'lose'] as const) {
      const list = Array.isArray(set.rules[side]) ? set.rules[side] : [];
      list.forEach((rule, k) => {
        if (!rule || rule.off) return;
        const fields: ('who' | 'what')[] = rule.kind === 'clear' ? ['who'] : rule.kind === 'reach' ? ['who', 'what'] : [];
        for (const f of fields) for (const n of namesIn(rule[f])) {
          out.push({
            name: n, key: `${set.room ? set.room.name : 'game'}:${side}${k}.${f}`, where: set.where, said: () => `${set.said} (${side === 'win' ? 'won' : 'lost'} when ${ruleSaid(rule)})`,
            swap: (to) => [{ op: 'rules.set', ...(set.room ? { room: { id: set.room.id } } : {}), rules: withRule(set.rules, side, k, { ...rule, [f]: swapIn(rule[f], n, to) }) }],
          });
        }
      });
    }
  }
  // ---- 🎥 a room's camera, 🎮 who the game starts with ----
  for (const r of scan.rooms) {
    const f = String(r.camera?.follow ?? '').trim();
    if (f) out.push({ name: f, key: `room:${r.name}:camera`, where: { room: r.id }, said: () => `🎥 ${r.name}’s camera follows`, swap: null, allow: ['@player'] });
  }
  return out;
}

/** A rule in a few words ("👾 none of Bug are left", "🏁 the player reaches Flag"). */
export function ruleSaid(rule: GameRule): string {
  switch (rule.kind) {
    case 'clear': return `👾 none of ${rule.who || 'the player'} are left`;
    case 'reach': return `🏁 ${rule.who || 'the player'} reaches ${rule.what || '…'}`;
    case 'score': return `🏆 the score reaches ${rule.value ?? '…'}`;
    case 'time': return `⏱ ${rule.value ?? '…'} seconds have gone`;
    case 'var': return `🔢 ${rule.name || '…'} ${rule.below ? 'falls to' : 'reaches'} ${rule.value ?? '…'}`;
    case 'lives': return '🖤 the lives run out';
    case 'health': return '💔 the health runs out';
    default: return String((rule as GameRule).kind);
  }
}
/** A copy of a rule set with one rule put in its place (a rules.set replaces the whole set: everything else kept). */
export function withRule(rules: WinLoseRules, side: 'win' | 'lose', k: number, rule: GameRule): WinLoseRules {
  const copy = JSON.parse(JSON.stringify(rules)) as WinLoseRules;
  if (!Array.isArray(copy.win)) copy.win = [];
  if (!Array.isArray(copy.lose)) copy.lose = [];
  copy[side][k] = rule;
  return copy;
}

const missingNode: CheckRule = {
  id: 'missing-node',
  what: 'Something names a node that isn’t there (a block, a 💥 touching event, a behaviour, a 🏁 rule, a 🎥 camera…).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const lower = new Map<string, string>();
    for (const n of scan.names) if (!lower.has(n.toLowerCase())) lower.set(n.toLowerCase(), n);
    for (const m of mentions(scan)) {
      if (scan.byName.has(m.name) || m.allow?.includes(m.name)) continue;
      const caseOf = lower.get(m.name.toLowerCase()) ?? null;
      const copyOf = !caseOf && scan.copyIds.has(m.name) ? scan.byId.get(scan.copyIds.get(m.name)!)?.name ?? null : null;
      const close = caseOf ?? copyOf ?? closeName(m.name, scan.names);
      const why = caseOf ? ` — the node is “${caseOf}” (a name has to match exactly, capitals too)`
        : copyOf ? ` — ${m.name} is a placed copy’s ID; here it takes a node’s name (${copyOf})`
          : close ? ` (did you mean ${close}?)` : '';
      let fix: Issue['fix'];
      if (close && m.swap) fix = { label: `✏️ Use ${close}`, ops: m.swap(close) };
      else if (!close && !badName(m.name)) fix = { label: `🔷 Make a node called ${m.name}`, ops: [{ op: 'node.ensure', name: m.name }] };
      out.push(issue('missing-node', `${m.key}:${m.name}`, 'error', `${m.said()}: there’s no node called “${m.name}”${why}.`, m.where, fix));
    }
    // (a node's parent, by its id: gone, its events aren't done)
    for (const o of scan.nodes) if (o.parent && !scan.byId.has(o.parent)) {
      out.push(issue('missing-node', `${o.name}:parent`, 'error', `${nodeSaid(o)}’s parent node isn’t there any more: it doesn’t do a parent’s events (pick another in its 🧩 Parent).`, { node: o.id }));
    }
    // (who the game starts with: a placed copy's ID, or a node's name)
    const start = String(p.settings?.startControl ?? '').trim();
    if (start && !scan.byName.has(start) && !scan.copyIds.has(start)) {
      out.push(issue('missing-node', `start:${start}`, 'warning', `🎮 The game starts with “${start}” controlled, but there’s no node or placed copy by that name: it starts with the first playable copy instead.`, {}));
    }
    return out;
  },
};

/** Whether a node is the parent of another (its events are done by its children). */
const isParent = (scan: Scan, o: ObjectDef) => scan.nodes.some((x) => x !== o && x.parent === o.id);

const neverPlaced: CheckRule = {
  id: 'never-placed',
  what: 'A node never placed in a room, never made by anything, and not playable: it’s never in the game.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const room = scan.firstRoom;
    for (const o of scan.nodes) {
      if (scan.placed.get(o.id) || o.playable || scan.spawned.has(o.name) || isParent(scan, o)) continue;
      out.push(issue('never-placed', o.name, 'tip',
        `${nodeSaid(o)} is never in the game: no copy is placed in a room, and nothing makes one (a Create block, a behaviour’s shots or loot, game.spawn('${o.name}') in code).`,
        { node: o.id },
        room ? { label: `📍 Place one in ${room.name}`, ops: [{ op: 'copy.ensure', node: { id: o.id }, count: 1, room: { id: room.id } }] } : undefined));
    }
    return out;
  },
};

const nameCase: CheckRule = {
  id: 'name-case',
  what: 'Two nodes whose names differ only in case (or are the same).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const [low, list] of scan.byLower) {
      if (list.length < 2) continue;
      const [a, ...rest] = list;
      for (const b of rest) {
        if (b.name === a.name) {
          out.push(issue('name-case', `${low}:${b.id}`, 'warning', `Two nodes are called ${a.name}: everything that names ${a.name} means both of them. Rename one.`, { node: b.id }));
          continue;
        }
        let n = 2;
        while (scan.byLower.has(`${b.name} ${n}`.toLowerCase())) n++;
        const to = `${b.name} ${n}`;
        out.push(issue('name-case', `${low}:${b.id}`, 'warning',
          `${nodeSaid(a)} and ${nodeSaid(b)}: their names differ only in capitals, so it’s easy to name the wrong one (and a change by name finds ${a.name} first).`,
          { node: b.id }, { label: `✏️ Rename ${b.name} to ${to}`, ops: [{ op: 'node.rename', node: { id: b.id }, to }] }));
      }
    }
    return out;
  },
};

/** 🔷 The rules about nodes, in the order they're checked. */
export const NODE_RULES: CheckRule[] = [missingNode, neverPlaced, nameCase];
