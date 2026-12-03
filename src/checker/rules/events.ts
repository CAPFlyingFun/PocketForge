// checker/rules/events.ts
// ------------------------------------------------------------
// ⚡ THE CHECKER'S RULES ABOUT EVENTS AND BLOCKS (each node's own; a linked mechanic's where it matters):
//   unknown            an event, block or behaviour this PocketForge doesn't know: an older or broken project, or one
//                      made by a newer PocketForge -- it does nothing here.
//   if-no-end          an If (or For each) with no End: it runs to the end of the event. Fix: its End put at the
//                      end of the event -- which is where it ends now, so nothing it does changes. An End, Else or
//                      Skip with nothing to close: it does nothing. Fix: taken out.
//   empty-event        an event with no blocks. Fix: deleted.
//   collision-no-node  a 💥 When touching event that names no node: it never happens.
//   ui-event-elsewhere a room's UI piece (a Start button) whose 👆 tapped event is on a node never in that room.
//   timer-zero         ⏱ Every … seconds at 0 or less (it rings 20 times a second), or not a number at all.
//   message-unheard    📨 a message sent that nothing listens for (a Send message block; 🗡 Follow & attack's
//                      "attack"). Fix: the close name it was meant to be; or ❤️ Health & damage, which takes attacks.
//   message-unsent     📨 a When it gets message event that nothing sends (blocks, behaviours, and game.send('…')
//                      written in code are looked for -- a name worked out as code runs can't be).
//   var-unset          🔢 a variable read or changed by name (Only continue if …, Add … to, Keep … between, Add …
//                      to 🌐 global) that no node has, the game hasn't, and nothing sets. Fix: the close name; or its
//                      starting value 0 (where Add … would start it anyway, but now it's there to see and set).
//   missing-thing      a 🔊 sound, 🚪 room, 🛤 path, 🧱 tile, 💬 story or 🎲 random table named that isn't there.
//                      Fix: the close name; a room by that name made.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef } from '../../types';
import type { Op } from '../../ops/types';
import type { CheckRule, Issue, IssueWhere } from '../types';
import { BLOCK_MAP, EVENT_MAP, IF_OPENERS, joinsAbove } from '../../blocks';
import { BEHAVIOUR_MAP, settingsOf, shownSettings, usesOf } from '../../behaviours';
import { VAR_NAME } from '../../ops/core';
import { scanOf, issue, namesIn, eventsOf, actionsOf, argsOf, argText, eventRef, eventSaid, blockSaid, nodeSaid, behaviourSaid, closeName, plural, type Scan } from './read';

// ------------------------------------------------------------
// unknown
// ------------------------------------------------------------
const unknown: CheckRule = {
  id: 'unknown',
  what: 'An event, block or behaviour PocketForge doesn’t know (an older or broken project, or a newer PocketForge’s).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const why = 'made by a newer PocketForge, or broken — it does nothing here';
    for (const o of scan.nodes) {
      eventsOf(o).forEach((ev, e) => {
        if (!EVENT_MAP[ev.type]) out.push(issue('unknown', `${o.name}:e${e}:${ev.type}`, 'error', `${nodeSaid(o)} has an event PocketForge doesn’t know (“${ev.type}”): ${why}.`, { node: o.id, event: e }));
        (Array.isArray(ev.actions) ? ev.actions : []).forEach((a, i) => {
          if (a && typeof a === 'object' && !BLOCK_MAP[a.block]) out.push(issue('unknown', `${o.name}:e${e}b${i}:${a.block}`, 'error', `${nodeSaid(o)} · ${eventSaid(ev)} has a block PocketForge doesn’t know (“${a.block}”): ${why}.`, { node: o.id, event: e, block: i }));
        });
      });
      for (const use of usesOf(o)) if (!BEHAVIOUR_MAP[use.id]) out.push(issue('unknown', `${o.name}:${use.id}`, 'error', `${nodeSaid(o)} has a behaviour PocketForge doesn’t know (“${use.id}”): ${why}.`, { node: o.id, behaviour: use.id }));
    }
    return out;
  },
};

// ------------------------------------------------------------
// if-no-end
// ------------------------------------------------------------
const END_OF = { if: 'endIf', for: 'endForEach' } as const;
const ifNoEnd: CheckRule = {
  id: 'if-no-end',
  what: 'An If or For each with no End (it runs to the end of the event); an End, Else or Skip with nothing to close.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      // (as the game reads it -- blocks.ts eventToCode: the blocks that run, an End closing only its own kind)
      const live = scan.liveBlocks(ev);
      const acts = live.map((x) => x.a);
      const open: { kind: 'if' | 'for'; i: number; a: Action }[] = [];
      const at = `${nodeSaid(o)} · ${eventSaid(ev)}`;
      const ref = eventRef(o, e);
      const stray = (a: Action, i: number, what: string) => out.push(issue('if-no-end', `${o.name}:e${e}b${i}:stray`, 'tip', `${at} · ${blockSaid(a)}: ${what}, so it does nothing.`,
        { node: o.id, event: e, block: i }, { label: '🗑 Take it out', ops: [{ op: 'block.delete', node: { id: o.id }, event: ref, at: i }] }));
      live.forEach(({ a, i }, k) => {
        if (joinsAbove(acts, k)) return;
        const top = open[open.length - 1]?.kind;
        if (IF_OPENERS.includes(a.block)) open.push({ kind: 'if', i, a });
        else if (a.block === 'forEach' || a.block === 'forEachTouching') open.push({ kind: 'for', i, a });
        else if (a.block === 'elseThen') { if (top !== 'if') stray(a, i, 'there’s no If above it for it to be the Else of'); }
        else if (a.block === 'endIf') { if (top === 'if') open.pop(); else stray(a, i, top === 'for' ? 'it’s inside a For each that hasn’t ended (an End if closes only an If)' : 'there’s no If above it to end'); }
        else if (a.block === 'endForEach') { if (top === 'for') open.pop(); else stray(a, i, top === 'if' ? 'it’s inside an If that hasn’t ended (an End for each closes only a For each)' : 'there’s no For each above it to end'); }
        else if (a.block === 'nextItem' && !open.some((x) => x.kind === 'for')) stray(a, i, 'it isn’t inside a For each');
      });
      open.forEach((x, s) => {
        // (its End, and the Ends of those inside it, put at the end: where each ends now -- nothing changes but that it's seen)
        const ends = open.slice(s).reverse().map((y): Op => ({ op: 'block.add', node: { id: o.id }, event: ref, block: END_OF[y.kind] }));
        const word = x.kind === 'if' ? 'End if' : 'End for each';
        out.push(issue('if-no-end', `${o.name}:e${e}b${x.i}`, 'warning',
          `${at} · ${blockSaid(x.a)}: it has no ${word}, so everything under it, to the end of the event, is inside it.`,
          { node: o.id, event: e, block: x.i },
          { label: ends.length > 1 ? `➕ Add ${plural(ends.length, 'End')} at the end` : `➕ Add ${word} at the end`, ops: ends }));
      });
    });
    return out;
  },
};

// ------------------------------------------------------------
// empty-event, collision-no-node, timer-zero
// ------------------------------------------------------------
const emptyEvent: CheckRule = {
  id: 'empty-event',
  what: 'An event with no blocks in it.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if (actionsOf(ev).length || ev.from || !EVENT_MAP[ev.type]) return;
      out.push(issue('empty-event', `${o.name}:e${e}`, 'tip', `${nodeSaid(o)} · ${eventSaid(ev)}: nothing in it yet, so it does nothing.`,
        { node: o.id, event: e }, { label: '🗑 Delete the empty event', ops: [{ op: 'event.delete', node: { id: o.id }, event: eventRef(o, e) }] }));
    });
    return out;
  },
};

const collisionNoNode: CheckRule = {
  id: 'collision-no-node',
  what: 'A 💥 When touching event that names no node.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if ((ev.type !== 'collision' && ev.type !== 'touchStart' && ev.type !== 'touchEnd') || ev.off || namesIn(ev.param).length) return;
      out.push(issue('collision-no-node', `${o.name}:e${e}`, 'error', `${nodeSaid(o)} · ${eventSaid(ev)}: it names no node, so it never happens (pick what it touches).`, { node: o.id, event: e }));
    });
    return out;
  },
};

// ------------------------------------------------------------
// ui-event-elsewhere: a room's UI piece whose 👆 tapped (pressed, held, changes) event is on a node not in that room
// ------------------------------------------------------------
const UI_EVENTS = new Set(['uiRelease', 'uiPress', 'uiHold', 'uiChange']);
const UI_SAID: Record<string, string> = { uiRelease: '👆 tapped', uiPress: '👇 pressed', uiHold: '✊ held', uiChange: '🎚 changes' };
const uiEventElsewhere: CheckRule = {
  id: 'ui-event-elsewhere',
  what: 'A room’s UI piece whose event is on a node that is never in that room (tapping it does nothing there).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const r of p.rooms ?? []) for (const n of r?.ui ?? []) {
      if (!n?.name) continue;
      const on = scan.nodes.filter((o) => eventsOf(o).some((ev) => UI_EVENTS.has(ev.type) && !ev.off && ev.param === n.name));
      if (!on.length) continue;
      if (on.some((o) => o.persistent || (r.scene ?? []).some((i) => i?.objectId === o.id))) continue;
      const o = on[0], e = eventsOf(o).findIndex((ev) => UI_EVENTS.has(ev.type) && ev.param === n.name);
      out.push(issue('ui-event-elsewhere', `${r.name}:${n.name}`, 'warning',
        `🚪 ${r.name} · “${n.name}”: its ${UI_SAID[eventsOf(o)[e].type] ?? 'UI'} event is on ${nodeSaid(o)}, which is never in ${r.name}, so it does nothing there. Put it on a node placed in ${r.name}: select “${n.name}” with 🖼 UI and tap its ⚡ event button again (it goes on a hidden “UI events” node in that room).`,
        { node: o.id, event: e, room: r.id }));
    }
    return out;
  },
};

/** A time setting as the game reads one: a number, or a range ("1-3", "1 to 3"). */
const SECONDS = /^\s*-?[\d.]+\s*(?:(?:-|–|to|\.\.)\s*-?[\d.]+\s*)?$/i;
const timerZero: CheckRule = {
  id: 'timer-zero',
  what: 'A ⏱ Every … seconds event at 0 seconds or less, or not a number.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if (ev.type !== 'timer' || ev.off) return;
      const t = String(ev.param ?? '').trim();
      if (t && !SECONDS.test(t)) {
        out.push(issue('timer-zero', `${o.name}:e${e}`, 'warning', `${nodeSaid(o)} · ⏱ Every “${t}” seconds: that isn’t a number of seconds, so it rings every second.`, { node: o.id, event: e }));
        return;
      }
      const nums = (t.match(/-?[\d.]+/g) ?? []).map(Number).filter(Number.isFinite);
      if (nums.length && Math.max(...nums) <= 0) {
        out.push(issue('timer-zero', `${o.name}:e${e}`, 'error', `${nodeSaid(o)} · ⏱ Every ${t} seconds: a timer needs more than 0 seconds (at ${t} it rings 20 times a second).`, { node: o.id, event: e }));
      }
    });
    return out;
  },
};

// ------------------------------------------------------------
// messages
// ------------------------------------------------------------
/** The nodes a name means, as the game sends to them: those called it, and their children (who count as it). */
export function nodesCalled(scan: Scan, name: string): ObjectDef[] {
  return scan.nodes.filter((o) => o.name === name || scan.parentsOf(o).some((q) => q.name === name));
}
/** A block in an event a node runs, with where it is: its own event (with its place), or a linked mechanic's. */
interface BlockAt { o: ObjectDef; ev: EventDef; a: Action; e: number | null; i: number; where: IssueWhere; mechanic: boolean }
/** Where a block is, in words ("🐜 Ant · 💥 When touching Bug · Add 1 to score") -- said only for an issue. */
const atSaid = (b: BlockAt) => `${nodeSaid(b.o)} · ${b.mechanic ? `🧩 ${b.ev.group ?? 'a mechanic'} · ` : ''}${eventSaid(b.ev)} · ${blockSaid(b.a)}`;
const blocksKept = new WeakMap<Scan, BlockAt[]>();
/** Every block that runs, in a node's own events and its linked mechanics' (a behaviour's are read from its settings):
 *  gone through once a reading. */
function blocksThatRun(scan: Scan): BlockAt[] {
  const kept = blocksKept.get(scan);
  if (kept) return kept;
  const out: BlockAt[] = [];
  for (const o of scan.nodes) for (const { ev, own, from } of scan.runEvents(o)) {
    for (const { a, i } of scan.liveBlocks(ev)) {
      out.push({ o, ev, a, e: own, i, mechanic: from === 'mechanic', where: own === null ? { node: o.id } : { node: o.id, event: own, block: i } });
    }
  }
  blocksKept.set(scan, out);
  return out;
}
/** The changes that set some of a block's boxes (only a node's own block: a mechanic's is made from its values). */
const setBox = (b: BlockAt, args: Record<string, string>): Op[] | null =>
  b.e === null ? null : [{ op: 'block.set', node: { id: b.o.id }, event: eventRef(b.o, b.e), at: b.i, args }];

const messageUnheard: CheckRule = {
  id: 'message-unheard',
  what: 'A 📨 message sent that nothing listens for.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const b of blocksThatRun(scan)) {
      if (b.a.block !== 'sendMessage') continue;
      const m = argText(b.a, 'message') || 'hit';
      const to = namesIn(argsOf(b.a).to);
      if (to.includes('all')) to.length = 0; // ('all': everything, as blank)
      const targets = to.flatMap((n) => nodesCalled(scan, n));
      if (to.length && !targets.length) continue; // (the node isn't there: missing-node says so)
      const pool = to.length ? targets : scan.nodes;
      if (pool.some((o) => scan.listensFor(o).has(m))) continue;
      const heard = new Set(pool.flatMap((o) => [...scan.listensFor(o)]));
      const close = closeName(m, heard);
      const ops = close ? setBox(b, { message: close }) : null;
      out.push(issue('message-unheard', `${b.o.name}:${b.e ?? 'm'}.${b.i}:${m}`, 'warning',
        `${atSaid(b)}: ${to.length ? `${to.join(', ')} never listen${to.length === 1 && targets.length === 1 ? 's' : ''}` : 'nothing listens'} for “${m}” (a 📨 When it gets message “${m}” event), so it does nothing.${close ? ` Did you mean “${close}”?` : ''}`,
        b.where, ops ? { label: `✏️ Send “${close}”`, ops } : undefined));
    }
    // 🗡 Follow & attack sends "attack" to what it chases: ❤️ Health & damage takes it (or the maker's own event)
    for (const o of scan.nodes) for (const use of usesOf(o)) {
      if (use.off || use.id !== 'followAttack') continue;
      const named = namesIn(settingsOf(use).target);
      const targets = named.length ? named.flatMap((n) => nodesCalled(scan, n)) : scan.playable;
      if (!targets.length || targets.some((t) => scan.listensFor(t).has('attack'))) continue;
      const names = named.length ? named.join(', ') : scan.playable.map((t) => t.name).join(', ');
      const one = named.length === 1 ? scan.node(named[0]) : !named.length && scan.playable.length === 1 ? scan.playable[0] : null;
      out.push(issue('message-unheard', `${o.name}:followAttack:attack`, 'warning',
        `${nodeSaid(o)} · ${behaviourSaid('followAttack')} attacks ${names}, but ${names} doesn’t take attacks (nothing there listens for 📨 “attack”): give it ❤️ Health & damage, or a 📨 When it gets message “attack” event.`,
        { node: o.id, behaviour: 'followAttack' },
        one ? { label: `❤️ Give ${one.name} Health & damage`, ops: [{ op: 'behaviour.ensure', node: { id: one.id }, id: 'health' }] } : undefined));
    }
    return out;
  },
};

const messageUnsent: CheckRule = {
  id: 'message-unsent',
  what: 'A 📨 When it gets message event that nothing sends.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if (ev.type !== 'message' || ev.off) return;
      const m = String(ev.param ?? '');
      if (scan.sent.has(m)) return;
      const close = m ? closeName(m, scan.sent) : null;
      out.push(issue('message-unsent', `${o.name}:e${e}:${m}`, 'tip',
        m ? `${nodeSaid(o)} · 📨 When it gets message “${m}”: nothing sends “${m}” (a 📨 Send message block, a behaviour, or game.send('${m}') written in code), so it never runs.${close ? ` “${close}” is sent: did you mean it?` : ''}`
          : `${nodeSaid(o)} · 📨 When it gets message …: it names no message, so it never runs.`,
        { node: o.id, event: e }));
    });
    return out;
  },
};

// ------------------------------------------------------------
// var-unset
// ------------------------------------------------------------
/** The blocks that read a variable by name (a change by adding reads it first), and whose it is. */
const READS: Record<string, 'own' | 'of' | 'global'> = { ifVar: 'own', clampVar: 'own', addVar: 'of', addGlobal: 'global' };
const varUnset: CheckRule = {
  id: 'var-unset',
  what: 'A 🔢 variable read or changed by name that no node has, the game hasn’t, and nothing sets.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const known = scan.knownVars;
    for (const b of blocksThatRun(scan)) {
      const whose = READS[b.a.block];
      if (!whose) continue;
      const name = argText(b.a, 'name');
      if (!name || known.has(name)) continue;
      // (whose it is: this node's, 🌐 the game's, or another node's by name -- anything else is code: not fixed here)
      const of = whose === 'of' ? argText(b.a, 'of') : '';
      const owner: { id: string } | null | undefined = whose === 'global' || of === 'global' || of === 'game' ? null
        : whose === 'own' || !of || of === 'me' || of === 'self' ? { id: b.o.id }
          : scan.node(of) ? { id: scan.node(of)!.id } : undefined;
      const close = closeName(name, known);
      const swap = close ? setBox(b, { name: close }) : null;
      const ownerSaid = owner === null ? '🌐 the game’s' : owner ? `${scan.byId.get(owner.id)?.name}’s` : '';
      let fix: Issue['fix'];
      if (swap) fix = { label: `✏️ Use ${close}`, ops: swap };
      else if (owner !== undefined && VAR_NAME.test(name)) fix = { label: `🔢 Start ${ownerSaid} ${name} at 0`, ops: [{ op: 'var.set', ...(owner ? { node: owner } : {}), name, value: 0 }] };
      out.push(issue('var-unset', `${b.o.name}:${b.e ?? 'm'}.${b.i}:${name}`, 'warning',
        `${atSaid(b)}: no node has a variable called “${name}”, the game hasn’t one, and nothing sets it${close ? `. Did you mean ${close}?` : ' (it starts empty: as 0).'}`,
        b.where, fix));
    }
    return out;
  },
};

// ------------------------------------------------------------
// missing-thing
// ------------------------------------------------------------
type Thing = 'sound' | 'room' | 'path' | 'tile' | 'story' | 'table';
const THINGS: Record<Thing, { said: string; where: string }> = {
  sound: { said: '🔊 sound', where: 'Game tab › 🔊 Sounds' },
  room: { said: '🚪 room', where: 'the rooms' },
  path: { said: '🛤 path', where: 'the 🛤 Path tool, in a room' },
  tile: { said: '🧱 tile', where: 'Game tab › 🧱 Tiles' },
  story: { said: '💬 story', where: 'Game tab › 💬 Stories' },
  table: { said: '🎲 random table', where: 'Game tab › 🎲 Random tables' },
};
const isThing = (k: string): k is Thing => k in THINGS;
/** What the game has of each kind, by the names a box can hold, and whether a name is one of them (the game's way). */
function things(scan: Scan): Record<Thing, { names: string[]; has: (v: string) => boolean }> {
  const p = scan.p;
  const low = (s: string) => s.trim().toLowerCase();
  const plain = (s: string) => low(s).replace(/\.[a-z0-9]{2,4}$/, '');
  const sounds = (Array.isArray(p.assets) ? p.assets : []).filter((a) => a && String(a.mime ?? '').startsWith('audio/'));
  const stories = (Array.isArray(p.stories) ? p.stories : []).filter(Boolean);
  const paths = scan.rooms.flatMap((r) => (Array.isArray(r.paths) ? r.paths : []).filter(Boolean));
  const tiles = (Array.isArray(p.tiles) ? p.tiles : []).filter(Boolean);
  const tables = (Array.isArray(p.tables) ? p.tables : []).filter(Boolean);
  return {
    // (runtime.ts: a sound by its name in any case, with its file ending or not; a room and a story by name in any case or id)
    sound: { names: sounds.map((a) => a.name), has: (v) => sounds.some((a) => low(a.name) === low(v) || plain(a.name) === plain(v)) },
    room: { names: scan.rooms.map((r) => r.name), has: (v) => scan.rooms.some((r) => r.id === v || low(r.name) === low(v)) },
    story: { names: stories.map((s) => s.name), has: (v) => stories.some((s) => s.id === v || low(s.name) === low(v)) },
    // (a path, a tile and a table by their exact name)
    path: { names: paths.map((x) => x.name), has: (v) => paths.some((x) => x.name === v) },
    tile: { names: tiles.map((t) => t.name), has: (v) => tiles.some((t) => t.name === v) },
    table: { names: tables.map((t) => t.name), has: (v) => tables.some((t) => t.name === v) },
  };
}
const missingThing: CheckRule = {
  id: 'missing-thing',
  what: 'A 🔊 sound, 🚪 room, 🛤 path, 🧱 tile, 💬 story or 🎲 random table named that isn’t there.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const have = things(scan);
    const add = (kind: Thing, v: string, key: string, said: string | (() => string), where: IssueWhere, swap: ((to: string) => Op[] | null) | null) => {
      if (!v || have[kind].has(v)) return;
      const close = closeName(v, have[kind].names);
      const ops = close && swap ? swap(close) : null;
      const fix: Issue['fix'] = ops ? { label: `✏️ Use ${close}`, ops }
        : !close && kind === 'room' ? { label: `🚪 Make a room called ${v}`, ops: [{ op: 'room.ensure', name: v }] } : undefined;
      out.push(issue('missing-thing', `${key}:${v}`, 'error', `${typeof said === 'function' ? said() : said}: there’s no ${THINGS[kind].said} called “${v}” (${THINGS[kind].where}).${close ? ` Did you mean ${close}?` : ''}`, where, fix));
    };
    // ---- blocks ----
    for (const b of blocksThatRun(scan)) {
      for (const q of BLOCK_MAP[b.a.block]?.params ?? []) {
        if (!isThing(q.kind)) continue;
        add(q.kind, argText(b.a, q.key), `${b.o.name}:${b.e ?? 'm'}.${b.i}.${q.key}`, () => atSaid(b), b.where, (to) => setBox(b, { [q.key]: to }));
      }
    }
    // ---- events: a story's end, a path's end, a tile stepped on ----
    for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
      if (ev.off) return;
      const kind: Thing | null = ev.type === 'tileEnter' ? 'tile' : EVENT_MAP[ev.type]?.param?.kind === 'story' ? 'story' : EVENT_MAP[ev.type]?.param?.kind === 'path' ? 'path' : null;
      if (kind) add(kind, String(ev.param ?? '').trim(), `${o.name}:e${e}`, `${nodeSaid(o)} · ${eventSaid(ev)}`, { node: o.id, event: e }, null);
    });
    // ---- behaviours' settings (those shown as it's set) ----
    for (const o of scan.nodes) {
      const seen = new Set<string>();
      for (const use of usesOf(o)) {
        if (use.off || !BEHAVIOUR_MAP[use.id]) continue;
        const first = !seen.has(use.id);
        seen.add(use.id);
        for (const sd of shownSettings(use)) {
          if (!isThing(sd.kind)) continue;
          add(sd.kind, String(use.settings?.[sd.key] ?? '').trim(), `${o.name}:${use.id}.${sd.key}`, `${nodeSaid(o)} · ${behaviourSaid(use.id)} · ${sd.label}`, { node: o.id, behaviour: use.id },
            first ? (to) => [{ op: 'behaviour.ensure', node: { id: o.id }, id: use.id, settings: { [sd.key]: to } }] : null);
        }
      }
    }
    // ---- a room's music ----
    for (const r of scan.rooms) add('sound', String(r.music ?? '').trim(), `room:${r.name}:music`, `🎵 ${r.name}’s music`, { room: r.id }, null);
    return out;
  },
};

/** ⚡ The rules about events and blocks, in the order they're checked. */
export const EVENT_RULES: CheckRule[] = [unknown, ifNoEnd, emptyEvent, collisionNoNode, uiEventElsewhere, timerZero, messageUnheard, messageUnsent, varUnset, missingThing];
