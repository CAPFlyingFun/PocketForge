// scripts/test-words-a.mts
// ------------------------------------------------------------
// 💬 Tests for the Native words of half the blocks and all the events (words/packs/native/blocksA.ts, events.ts) and
// for Read it back (words/readBack.ts), without a browser:
//   npx tsx scripts/test-words-a.mts
//
//  1. THE PACK'S OWN CHECKS: a pack made of these parts passes checkPack with no problems.
//  2. EVERYTHING HAS WORDS: every block of Move, Looks, Animate, Camera, Sound, Draw, Character, Bug, Shapes and Grids,
//     and every event, has an entry; no entry is for a block of another part.
//  3. ROLES SUIT BOXES: a slot's role suits the box it fills (object → node / who, sound → sound, expr → number, var,
//     who, seconds, degrees…; a choice only by a comparison or a way whose words cover its options -- otherwise a
//     choice is set by an entry's own fixed values); a map only on a number.
//  4. TESTS MAKE WHAT A BOX CAN HOLD: a choice's value is one of its options, a colour is #rgb, a node is one of the
//     test project's; an event's setting is one it takes. The entries' own fixed values too.
//  5. READ IT BACK: every test's block / event said back is a sentence from an entry, with no {slot} left in it, and
//     a fixed-values entry's test is said by that very entry (the most specific); events with blocks, If sections,
//     "…and" lines, For each, blocks switched off and Custom code read as they should; behaviours; the choosing rules
//     on a small pack of their own (fixed values beat a general entry, negate and percent undone, no entry: summary).
//  6. BOTH WAYS -- with a small stand-in for Say it's matcher (the real one, say/, runs the same tests at integration):
//     each test's sentence fits its own entry and fills exactly the boxes it lists; no other entry reads it as well
//     (as many phrase words) into something else; and what Read it back says, the entry it was said with reads again
//     into the same block.
//  7. No phrase twice; the counts.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Action, EventDef } from '../src/types.ts';
import { BLOCK_MAP, EVENT_MAP, blockSummary, type ParamDef } from '../src/blocks.ts';
import { checkPack, packOf, type Role, type Slot, type VocabPack, type WordEntry } from '../src/words/index.ts';
import { parsePhrase, type PNode } from '../src/words/grammar.ts';
import { BLOCKS_A } from '../src/words/packs/native/blocksA.ts';
import { EVENTS } from '../src/words/packs/native/events.ts';
import { SYNONYMS } from '../src/words/packs/native/synonyms.ts';
import { blockEntryFor, eventEntryFor, fillEntry, sayBehaviour, sayBlock, sayEvent, sayWhen } from '../src/words/readBack.ts';
import { BEHAVIOUR_MAP, summaryOf } from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').slice(0, 12).join('\n   ')}`); }
}

const PACK = packOf({ id: 'native', name: 'Native', icon: '📘', version: 1, what: 'These parts, for the test.' }, [SYNONYMS, EVENTS, BLOCKS_A]);
const PACKS = [PACK];
const MINE = [...EVENTS.entries, ...BLOCKS_A.entries];

/** The blocks this part has words for, by category. */
const MY_BLOCKS: Record<string, string> = {
  Move: 'setSpeed moveBy jumpTo jumpRandom joystick joySpeed jump2d followFinger moveTowardObject setDirSpeed turnBy pointToObject pointToFinger dirFromAngle '
    + 'thrustJoystick moveWithFinger pathTo tankDrive steerJoystick gravity bounceEdges wrapEdges keepInside followPath stopPath jump3d setZ aimFinger wander '
    + 'flock aimNearest ifAimed shootForward walkToward walkDir walkJoystick jumpToPoint',
  Looks: 'angleFromDir angleFromDirUpright flipToMove faceJoystick setAngle rotateBy setColor setSize setEmoji flash setLayer burst trail setAlpha',
  Animate: 'playAnim holdPose playOver animWhenMoving setFrame animSpeed glideTo glideSize glideAlpha',
  Camera: 'turnCamera3d cameraFollow cameraTo cameraTurn cameraShake cameraZoom',
  Sound: 'beep playSound stopSound playMusic stopMusic setVolume',
  Draw: 'drawShape drawBarOver drawBar drawText drawRect drawCircle drawLine drawMeter drawTextBox drawPanel drawPicture drawAlpha',
  Character: 'ccbsOutfit ccbsBelly ccbsBellyAdd ccbsBust ccbsBustAdd ccbsBodySet ccbsBodyAdd ccbsPregnant ccbsLiveBody ccbsHair ccbsHairColour ccbsEyes ccbsBeard',
  Bug: 'bugBite bugJaws bugFeed',
  Physics: 'makeBody makeTrack dropBody tuneBody push pushToward physicsGravity copyThis onceEach countTouching',
  Battle: 'startBattle endTurn strikeUnit strikeThis healUnit ifMyTurn pickUnitInto',
  Shapes: 'shapeSet shapeRandom shapeTurn shapeFlip ifShapeCells',
  Grids: 'gridSpawn gridSpawnFrom ifGridRoom gridMoveMe gridTurnMe gridShapeMe gridTakeOff gridSetCell ifCellIs gridAddArea forEachTouching',
};
const MY_IDS = Object.values(MY_BLOCKS).flatMap((s) => s.split(' '));

/** The test project the lead runs the tests on (and, marked, what these tests also need of it). */
const WORLD = {
  nodes: ['Ship', 'Rock', 'Bullet', 'Coin', 'Player'],
  sounds: ['pop', 'hit', 'music'],
  vars: ['hp', 'ammo', 'speed', 'gold'],
  tables: ['Loot'],
  rooms: ['Level 2', 'Menu'],
  // (not in it yet: asked of the lead -- a path, two animations, an action)
  paths: ['Track'], anims: ['walk', 'idle', 'wave'], actions: ['Fire'], tiles: ['lava'], stories: ['Intro'],
};
const asText = (v: unknown) => String(v ?? '');
const boxOf = (block: string, key: string): ParamDef | undefined => BLOCK_MAP[block]?.params.find((p) => p.key === key);

// ============================================================
// 1. The pack's own checks
// ============================================================
test('checkPack: a pack of these parts has no problems', () => {
  assert.deepEqual(checkPack(PACK), []);
});

// ============================================================
// 2. Everything has words
// ============================================================
test('every block of the ten categories has an entry', () => {
  const missing = MY_IDS.filter((id) => !BLOCKS_A.entries.some((e) => e.target.kind === 'block' && e.target.id === id));
  assert.deepEqual(missing, []);
  assert.equal(MY_IDS.length, 133, 'the twelve categories hold 133 blocks');
  for (const id of MY_IDS) assert.ok(BLOCK_MAP[id], `${id} is a block`);
});
test('every event has an entry', () => {
  const missing = Object.keys(EVENT_MAP).filter((t) => !EVENTS.entries.some((e) => e.target.kind === 'event' && e.target.type === t));
  assert.deepEqual(missing, []);
  assert.equal(Object.keys(EVENT_MAP).length, 83, '72 (an animation’s marker among them), the Game Shell’s 5, touching starts and stops and physics bumps 3, and turn battles 3');
});
test('the parts hold only their own (blocks of the ten categories; events)', () => {
  for (const e of BLOCKS_A.entries) assert.ok(e.target.kind === 'block' && MY_IDS.includes(e.target.id), `${e.id} is for one of these blocks`);
  for (const e of EVENTS.entries) assert.equal(e.target.kind, 'event', `${e.id} is an event's`);
});
test('every entry has 2 to 6 phrases, a `says` and 1 to 3 tests', () => {
  for (const e of MINE) {
    assert.ok(e.phrases.length >= 2 && e.phrases.length <= 6, `${e.id}: ${e.phrases.length} phrases`);
    assert.ok(e.says, `${e.id} has a says`);
    assert.ok((e.tests?.length ?? 0) >= 1 && (e.tests?.length ?? 0) <= 3, `${e.id}: ${e.tests?.length ?? 0} tests`);
  }
});

// ============================================================
// 3. Roles suit boxes
// ============================================================
const SUITS: Record<string, Role[]> = {
  expr: ['number', 'var', 'who', 'seconds', 'degrees', 'direction'],
  text: ['text', 'var', 'emoji', 'key', 'action'],
  object: ['node', 'who'], color: ['color'], anim: ['anim'], code: ['text'], outfit: ['text'], room: ['room'], story: ['story'],
  sound: ['sound'], path: ['path'], tile: ['tile'], shape: ['text'], table: ['table'], choice: [],
};
const EVENT_SUITS: Record<string, Role[]> = {
  seconds: ['seconds', 'number'], object: ['node', 'who'], story: ['story', 'text'], alarm: ['number'], path: ['path', 'text'], fps: ['number'],
  ui: ['text'], name: ['text', 'anim', 'tile'], dir: ['direction'], key: ['key'], action: ['action', 'text'],
};
const SIGNS = ['<', '<=', '==', '!=', '>=', '>'];
const WAYS = ['left', 'right', 'up', 'down', 'any', ''];
test('every slot\'s role suits its box', () => {
  const bad: string[] = [];
  for (const e of MINE) for (const [name, s] of Object.entries(e.slots ?? {})) {
    const t = e.target;
    if (s.map && !['number', 'degrees', 'seconds'].includes(s.role)) bad.push(`${e.id}: ${name} maps a ${s.role}`);
    if (t.kind === 'block') {
      const p = boxOf(t.id, s.to ?? name);
      if (!p) { bad.push(`${e.id}: ${name} fills no box`); continue; }
      const ok = p.kind === 'choice'
        ? (s.role === 'compare' && p.options!.every(([o]) => SIGNS.includes(o))) || (s.role === 'direction' && p.options!.every(([o]) => WAYS.includes(o)))
        : (SUITS[p.kind] ?? []).includes(s.role);
      if (!ok) bad.push(`${e.id}: ${name} is a ${s.role} slot for a ${p.kind} box`);
    } else if (t.kind === 'event') {
      const k = EVENT_MAP[t.type]?.param?.kind;
      if (!k || !(EVENT_SUITS[k] ?? []).includes(s.role)) bad.push(`${e.id}: ${name} is a ${s.role} slot for a ${k ?? 'missing'} setting`);
    }
  }
  assert.deepEqual(bad, []);
});

// ============================================================
// 4. Tests make what a box can hold
// ============================================================
function badValue(p: ParamDef, v: unknown): string | null {
  const s = asText(v);
  switch (p.kind) {
    case 'choice': return p.options!.some(([o]) => o === s) ? null : `“${s}” isn't one of ${p.key}'s options (${p.options!.map((o) => o[0]).join(' | ')})`;
    case 'color': return /^#[0-9a-f]{3,8}$/i.test(s) ? null : `“${s}” isn't a colour`;
    case 'expr': return (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && s.trim() !== '') || s === '' ? null : `“${s}” isn't a number or code`;
    case 'object': return s === '' || WORLD.nodes.includes(s) ? null : `“${s}” isn't a node of the test project`;
    case 'sound': return s === '' || WORLD.sounds.includes(s) ? null : `“${s}” isn't a sound of the test project`;
    case 'table': return WORLD.tables.includes(s) ? null : `“${s}” isn't a table of the test project`;
    default: return typeof v === 'string' ? null : `“${s}” isn't words`;
  }
}
function badSetting(type: string, v: string): string | null {
  const kind = EVENT_MAP[type]?.param?.kind;
  if (!kind) return `${type} has no setting`;
  if (kind === 'seconds') return /^\d+(\.\d+)?(\s*(-|to)\s*\d+(\.\d+)?)?$/.test(v) ? null : `“${v}” isn't seconds`;
  if (kind === 'fps') return /^\d+$/.test(v) ? null : `“${v}” isn't frames a second`;
  if (kind === 'alarm') return /^[0-9]$/.test(v) ? null : `“${v}” isn't an alarm 0-9`;
  if (kind === 'dir') return ['up', 'down', 'left', 'right', 'any'].includes(v) ? null : `“${v}” isn't a way`;
  if (kind === 'key') return v.trim() ? null : 'a key is needed';
  if (kind === 'object') return v === '' || WORLD.nodes.includes(v) ? null : `“${v}” isn't a node`;
  return null;
}
test('every test makes values its boxes can hold (and every fixed value is one)', () => {
  const bad: string[] = [];
  for (const e of MINE) {
    const t = e.target;
    if (t.kind === 'block') for (const [k, v] of Object.entries(t.args ?? {})) { const why = boxOf(t.id, k) ? badValue(boxOf(t.id, k)!, v) : 'no box'; if (why) bad.push(`${e.id} (fixed ${k}): ${why}`); }
    if (t.kind === 'event' && t.param !== undefined) { const why = badSetting(t.type, t.param); if (why) bad.push(`${e.id} (fixed setting): ${why}`); }
    for (const tt of e.tests ?? []) {
      const m = tt.make;
      if (m.kind === 'block') {
        assert.equal(m.id, (t as { id: string }).id, `${e.id}: “${tt.say}” makes its own block`);
        for (const [k, v] of Object.entries(m.args ?? {})) { const p = boxOf(m.id!, k); const why = p ? badValue(p, v) : 'no such box'; if (why) bad.push(`${e.id} “${tt.say}” ${k}: ${why}`); }
      } else if (m.kind === 'event') {
        assert.equal(m.type, (t as { type: string }).type, `${e.id}: “${tt.say}” makes its own event`);
        if (m.param !== undefined) { const why = badSetting(m.type!, m.param); if (why) bad.push(`${e.id} “${tt.say}”: ${why}`); }
      }
    }
  }
  assert.deepEqual(bad, []);
});

// ============================================================
// A small stand-in for Say it's matcher (the grammar of words/types.ts): a sentence against one entry's phrases
// ============================================================
const SYN = new Map<string, string>();
for (const list of PACK.synonyms ?? []) for (const w of list) SYN.set(w.toLowerCase(), list[0].toLowerCase());
const FILLERS = new Set(['the', 'a', 'an', 'please', 'my', 'some']);
const singular = (w: string) => (w.length > 3 && /(ch|sh|x|s)es$/.test(w) ? w.slice(0, -2) : w.length > 2 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith("'s") ? w.slice(0, -1) : w);
/** A word as the matcher compares it: lower-case, a synonym as its list's first word, a plural as its singular. */
function norm(w: string): string { const l = w.toLowerCase().replace(/[’‘]/g, "'"); return SYN.get(l) ?? SYN.get(singular(l)) ?? singular(l); }
/** A sentence's words: signs words of their own, a full stop or comma at a word's end dropped. */
function wordsOf(s: string): string[] {
  const out: string[] = [];
  for (const m of s.replace(/[’‘]/g, "'").matchAll(/[^\s%+\-*\/=<>!]+|[%+\-*\/=<>!]/gu)) { const w = m[0].replace(/[,.?!;:]+$/u, ''); if (w) out.push(w); }
  return out;
}
type Bind = Record<string, unknown>;
interface Hit { at: number; bind: Bind; words: number }
const NUMBER_WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KEY_NAMES: Record<string, string> = { space: 'Space', enter: 'Enter', up: 'Up', down: 'Down', left: 'Left', right: 'Right', shift: 'Shift', tab: 'Tab', escape: 'Escape', esc: 'Escape' };
const DEGREES: Record<string, number> = { right: 0, up: 90, left: 180, down: 270 };
const COMPARES: [string[], string][] = [
  [['at', 'least'], '>='], [['at', 'most'], '<='], [['less', 'than'], '<'], [['fewer', 'than'], '<'], [['more', 'than'], '>'], [['exactly'], '=='],
  [['under'], '<'], [['below'], '<'], [['over'], '>'], [['above'], '>'], [['not'], '!='],
];

/** Where a slot's value may end, and the value, read from the sentence at `p` by its role. */
function readRole(s: Slot, toks: string[], p: number, box: { kind?: string; event?: boolean }): [number, unknown][] {
  const w = toks[p];
  if (w === undefined) return [];
  const lw = w.toLowerCase();
  const one = (v: unknown): [number, unknown][] => [[p + 1, v]];
  const among = (list: string[]) => { const hit = list.find((x) => norm(x) === norm(w)); return hit ? one(hit) : []; };
  switch (s.role) {
    case 'number': case 'seconds': case 'degrees':
      if (/^\d+(\.\d+)?$/.test(w)) return one(Number(w));
      if (w === '-' && /^\d+(\.\d+)?$/.test(toks[p + 1] ?? '')) return [[p + 2, -Number(toks[p + 1])]];
      return lw in NUMBER_WORDS ? one(NUMBER_WORDS[lw]) : [];
    case 'node': case 'who': return among(WORLD.nodes);
    case 'var': return among(WORLD.vars);
    case 'sound': return among(WORLD.sounds);
    case 'table': return among(WORLD.tables);
    case 'path': return among(WORLD.paths);
    case 'anim': return among(WORLD.anims);
    case 'action': return among(WORLD.actions);
    case 'tile': return among(WORLD.tiles);
    case 'story': return among(WORLD.stories);
    case 'room': return WORLD.rooms.flatMap((r): [number, unknown][] => { const rw = wordsOf(r); return rw.every((x, k) => norm(toks[p + k] ?? '') === norm(x)) ? [[p + rw.length, r]] : []; });
    case 'key': return KEY_NAMES[lw] ? one(KEY_NAMES[lw]) : /^[a-z0-9]$/i.test(w) ? one(w.toUpperCase()) : [];
    case 'color': return /^#[0-9a-f]{3,8}$/i.test(w) ? one(lw) : [];
    case 'emoji': return /\p{Extended_Pictographic}/u.test(w) ? one(w) : [];
    case 'direction':
      if (lw in DEGREES) return one(box.event || box.kind === 'choice' ? lw : DEGREES[lw]);
      return box.event && lw === 'any' ? one('any') : [];
    case 'compare': return COMPARES.filter(([ws]) => ws.every((x, k) => (toks[p + k] ?? '').toLowerCase() === x)).map(([ws, sign]): [number, unknown] => [p + ws.length, sign]);
    case 'text': {
      const out: [number, unknown][] = [];
      for (let k = p + 1; k <= toks.length; k++) out.push([k, toks.slice(p, k).join(' ').replace(/^["']|["']$/g, '')]);
      return out;
    }
    default: return [];
  }
}
/** Every way the parts match the sentence from `at` (filler words passed over anywhere), with the words they used. */
function* walk(nodes: PNode[], toks: string[], at: number, bind: Bind, words: number, read: (name: string, p: number) => [number, unknown][]): Generator<Hit> {
  if (!nodes.length) { yield { at, bind, words }; return; }
  const [n, ...rest] = nodes;
  if (n.t === 'opt') { yield* walk([...n.seq, ...rest], toks, at, bind, words, read); yield* walk(rest, toks, at, bind, words, read); return; }
  if (n.t === 'alt') { for (const o of n.options) yield* walk([...o, ...rest], toks, at, bind, words, read); return; }
  for (let p = at; p <= toks.length; p++) {
    if (n.t === 'word') { if (p < toks.length && norm(toks[p]) === norm(n.w)) yield* walk(rest, toks, p + 1, bind, words + 1, read); }
    else for (const [q, v] of read(n.name, p)) yield* walk(rest, toks, q, { ...bind, [n.name]: v }, words, read);
    if (p >= toks.length || !FILLERS.has(toks[p].toLowerCase())) break;
  }
}
/** The words a phrase can't do without (outside [ ] and ( | )): a quick "can't match" before matching. */
function sureWords(seq: PNode[]): string[] { return seq.filter((n): n is { t: 'word'; w: string } => n.t === 'word').map((n) => norm(n.w)); }
const READ = new Map<WordEntry, PNode[][]>();
const phrasesOf = (e: WordEntry) => { let r = READ.get(e); if (!r) { r = e.phrases.map((ph) => parsePhrase(ph)).flatMap((x) => (x.ok ? [x.seq] : [])); READ.set(e, r); } return r; };
/** The best whole reading of a sentence by one entry: every word used (fillers aside), the most phrase words. */
function bestMatch(e: WordEntry, sentence: string): Hit | null {
  const toks = wordsOf(sentence);
  const have = new Set(toks.map(norm));
  const t = e.target;
  const read = (name: string, p: number) => {
    const s = e.slots?.[name];
    if (!s) return [];
    const box = t.kind === 'block' ? { kind: boxOf(t.id, s.to ?? name)?.kind } : { event: true };
    return readRole(s, toks, p, box);
  };
  let best: Hit | null = null;
  for (const seq of phrasesOf(e)) {
    if (!sureWords(seq).every((w) => have.has(w))) continue;
    for (const h of walk(seq, toks, 0, {}, 0, read)) {
      if (!toks.slice(h.at).every((w) => FILLERS.has(w.toLowerCase()))) continue;
      if (!best || h.words > best.words) best = h;
    }
  }
  return best;
}
/** What a reading makes: the entry's fixed values, then its slots' (a map turned), then (`defaults`) the rest's. */
function madeBy(e: WordEntry, bind: Bind, defaults: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const t = e.target;
  if (t.kind === 'block') Object.assign(out, t.args ?? {});
  if (t.kind === 'event' && t.param !== undefined) out.param = t.param;
  for (const [name, s] of Object.entries(e.slots ?? {})) {
    const box = s.to ?? name;
    if (name in bind) { const v = bind[name]; out[box] = s.map === 'negate' ? -Number(v) : s.map === 'percent' ? Number(v) / 100 : v; }
    else if (defaults && s.default !== undefined) out[box] = s.default;
  }
  return out;
}
const sameBoxes = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => k in b && asText(b[k]) === asText(v));
/** The thing a test makes, as boxes ("param" for an event's setting). */
const madeOfTest = (m: NonNullable<WordEntry['tests']>[number]['make']): Record<string, unknown> =>
  m.kind === 'event' ? (m.param !== undefined ? { param: m.param } : {}) : { ...(m.args ?? {}) };
const whatOf = (e: WordEntry) => (e.target.kind === 'block' ? `block ${e.target.id}` : e.target.kind === 'event' ? `event ${e.target.type}` : e.target.kind);

// ============================================================
// 5. Read it back
// ============================================================
const SLOT_LEFT = (e: WordEntry, said: string) => Object.keys(e.slots ?? {}).filter((n) => said.includes(`{${n}}`));
test('every test\'s block, said back: a sentence from an entry (the fixed-values entry\'s own), no {slot} left', () => {
  const bad: string[] = [];
  for (const e of BLOCKS_A.entries) for (const t of e.tests ?? []) {
    const a: Action = { block: t.make.id!, args: { ...(t.make.args ?? {}) } };
    const got = blockEntryFor(a, PACKS);
    const said = sayBlock(a, PACKS);
    if (!got) { bad.push(`${e.id} “${t.say}”: no entry says it (${said})`); continue; }
    if (!said.trim() || said === blockSummary(a)) bad.push(`${e.id} “${t.say}”: said “${said}”`);
    if (SLOT_LEFT(got.entry, said).length) bad.push(`${e.id} “${t.say}”: “${said}” has a {slot} left`);
    if (e.target.kind === 'block' && e.target.args && got.entry.id !== e.id) bad.push(`${e.id} “${t.say}”: said by ${got.entry.id} (“${said}”), not by itself`);
  }
  assert.deepEqual(bad, []);
});
test('every test\'s event, said back: its clause from an entry (a fixed setting\'s own), no {slot} left', () => {
  const bad: string[] = [];
  for (const e of EVENTS.entries) for (const t of e.tests ?? []) {
    const ev: EventDef = { type: t.make.type!, actions: [], ...(t.make.param !== undefined ? { param: t.make.param } : {}) };
    const got = eventEntryFor(ev, PACKS);
    const said = sayEvent(ev, PACKS);
    if (!got) { bad.push(`${e.id} “${t.say}”: no entry says it`); continue; }
    if (!/^[A-Z].*: nothing yet\.$/.test(said)) bad.push(`${e.id} “${t.say}”: said “${said}”`);
    if (SLOT_LEFT(got.entry, said).length) bad.push(`${e.id} “${t.say}”: “${said}” has a {slot} left`);
    if (e.target.kind === 'event' && e.target.param !== undefined && got.entry.id !== e.id) bad.push(`${e.id} “${t.say}”: said by ${got.entry.id}, not by itself`);
  }
  assert.deepEqual(bad, []);
});

const B = (block: string, args: Action['args'] = {}, off?: boolean): Action => (off ? { block, args, off } : { block, args });
test('an event with blocks: its clause, then its blocks ("a, b, then c")', () => {
  const tap: EventDef = { type: 'tapSelf', actions: [B('addScore', { amount: 1 }), B('playSound', { sound: 'pop' })] };
  assert.equal(sayEvent(tap, PACKS), 'When this is tapped: add 1 to score, then play the sound pop.');
  const three: EventDef = { type: 'collision', param: 'Rock', actions: [B('setSpeed', { h: -3, v: 0 }), B('flash', { seconds: 0.3 }), B('cameraShake', { strength: 12, seconds: 0.4 })] };
  assert.equal(sayEvent(three, PACKS), 'When it touches a Rock: move left at speed 3, flash, then shake the screen by 12 pixels.');
  assert.equal(sayEvent({ type: 'timer', param: '2', actions: [B('turnBy', { deg: -45 })] }, PACKS), 'Every 2 seconds: turn right by 45 degrees.');
  assert.equal(sayEvent({ type: 'timer', param: '1', actions: [B('walkDir', { dir: 180, how: 'walk' })] }, PACKS), 'Every second: walk left.');
  assert.equal(sayEvent({ type: 'keyPress', param: 'Space', actions: [B('jump2d', { power: 10 })] }, PACKS), 'When the Space key is pressed: jump.');
  assert.equal(sayEvent({ type: 'create', actions: [] }, PACKS), "When it's created: nothing yet.");
});
test('If sections: "if …, …; otherwise …" (in ( ) beside other steps), "…and" lines, For each, nested', () => {
  const ifElse: EventDef = { type: 'step', actions: [B('ifThen', { what: 'hp', op: '<', value: 1 }), B('destroySelf'), B('playSound', { sound: 'hit' }), B('elseThen'), B('flash', { seconds: 0.3 }), B('endIf')] };
  assert.equal(sayEvent(ifElse, PACKS), 'Every frame: if hp < 1, destroy this and play the sound hit; otherwise flash.');
  const beside: EventDef = { type: 'step', actions: [B('setSpeed', { h: 3, v: 0 }), ...ifElse.actions, B('wrapEdges')] };
  assert.equal(sayEvent(beside, PACKS), 'Every frame: move right at speed 3, (if hp < 1, destroy this and play the sound hit; otherwise flash), then wrap around the screen edges.');
  const joined: EventDef = { type: 'step', actions: [B('ifThen', { what: 'hp', op: '<', value: 1 }), B('ifThen', { what: 'ammo', op: '>', value: 0, join: 'and' }), B('destroySelf'), B('endIf')] };
  assert.equal(sayEvent(joined, PACKS), 'Every frame: if hp < 1 and ammo > 0, destroy this.');
  const nested: EventDef = { type: 'step', actions: [B('ifThen', { what: 'hp', op: '<', value: 1 }), B('ifThen', { what: 'ammo', op: '>', value: 0 }), B('bugBite'), B('elseThen'), B('stopMusic', { fade: 1 }), B('endIf'), B('endIf')] };
  assert.equal(sayEvent(nested, PACKS), 'Every frame: if hp < 1, (if ammo > 0, bite; otherwise stop the music).');
  const each: EventDef = { type: 'step', actions: [B('forEachTouching'), B('flash', { seconds: 0.3 }), B('endForEach')] };
  assert.equal(sayEvent(each, PACKS), 'Every frame: for each piece touching me, flash.');
  const noEnd: EventDef = { type: 'step', actions: [B('ifThen', { what: 'hp', op: '<', value: 1 }), B('gridTakeOff')] };
  assert.equal(sayEvent(noEnd, PACKS), 'Every frame: if hp < 1, take me off the grid.', 'an If with no End runs to the end of the event');
  const empty: EventDef = { type: 'step', actions: [B('ifThen', { what: 'hp', op: '<', value: 1 }), B('endIf')] };
  assert.equal(sayEvent(empty, PACKS), 'Every frame: if hp < 1, do nothing.');
  const stray: EventDef = { type: 'step', actions: [B('elseThen'), B('bugBite'), B('endIf')] };
  assert.equal(sayEvent(stray, PACKS), 'Every frame: bite.', 'an Else or End with no If is left out, as the game leaves it out');
});
test('blocks switched off are left out (an If switched off with all inside it); Custom code is "run some code"', () => {
  const ev: EventDef = { type: 'step', actions: [
    B('flash', { seconds: 1 }, true), B('playSound', { sound: 'pop' }),
    B('ifThen', { what: 'hp', op: '<', value: 1 }, true), B('destroySelf'), B('endIf'),
    B('code', { code: 'self.x += Math.sin(game.time)' }),
  ] };
  assert.equal(sayEvent(ev, PACKS), 'Every frame: play the sound pop, then run some code.');
  assert.equal(sayBlock(B('code', { code: 'game.score = 99' }), PACKS), 'run some code');
  assert.equal(sayEvent({ type: 'step', off: true, actions: [B('bugBite')] }, PACKS), 'Every frame (switched off): bite.');
});
test('an event no entry is for: its own title', () => {
  const blocksOnly = [packOf({ id: 'native', name: 'Native', icon: '📘', version: 1, what: '' }, [BLOCKS_A])];
  assert.equal(sayEvent({ type: 'tapSelf', actions: [B('bugBite')] }, blocksOnly), 'When this is tapped: bite.');
  assert.equal(sayEvent({ type: 'tapSelf', actions: [B('bugBite')] }, []), 'When this is tapped: bite (jaws snap once).', 'no entries at all: the summaries');
  assert.equal(sayWhen({ type: 'collision', param: 'Rock', actions: [] }, []), 'when touching Rock');
  assert.equal(sayWhen({ type: 'swipe', param: 'left', actions: [] }, PACKS), 'when swiped left');
  assert.equal(sayWhen({ type: 'swipe', actions: [] }, PACKS), 'when swiped any way', 'a swipe with no way set is any way (as the game has it)');
  assert.equal(sayWhen({ type: 'holdSelf', param: '0.5', actions: [] }, PACKS), 'when this is held', 'its own default is not said');
  assert.equal(sayWhen({ type: 'holdSelf', param: '2', actions: [] }, PACKS), 'when this is held for 2 seconds');
  assert.equal(sayWhen({ type: 'storyEnd', actions: [] }, PACKS), 'when a story ends');
  assert.equal(sayWhen({ type: 'storyEnd', param: 'Intro', actions: [] }, PACKS), 'when the story Intro ends');
  assert.equal(sayWhen({ type: 'timer', param: '1', actions: [] }, PACKS), 'every second');
});
test('behaviours: an entry if a pack has one, else icon, name and how it\'s set', () => {
  const use = { id: 'wander', settings: {} };
  const def = BEHAVIOUR_MAP.wander;
  const how = summaryOf(use);
  assert.equal(sayBehaviour(use, PACKS), `${def.icon} ${def.name}${how ? `: ${how}` : ''}`);
  assert.equal(sayBehaviour({ ...use, off: true }, PACKS), `${def.icon} ${def.name}${how ? `: ${how}` : ''} (switched off)`);
  assert.equal(sayBehaviour({ id: 'noSuchThing', settings: {} }, PACKS), 'noSuchThing');
  const words: VocabPack = { id: 'test', name: 'Test', icon: '🧪', version: 1, what: '', entries: [
    { id: 'test/behaviour/wander/1', target: { kind: 'behaviour', id: 'wander' }, phrases: ['wander'], says: 'wander' },
    { id: 'test/behaviour/wander/2', target: { kind: 'behaviour', id: 'wander', settings: { stay: 'home' } }, phrases: ['wander near home'], says: 'wander near home' },
  ] };
  assert.equal(sayBehaviour(use, [words]), 'wander');
  assert.equal(sayBehaviour({ id: 'wander', settings: { stay: 'home' } }, [words]), 'wander near home');
});
test('choosing an entry: fixed values beat a general one, negate and percent undone, no entry: the summary', () => {
  const words: VocabPack = { id: 'test', name: 'Test', icon: '🧪', version: 1, what: '', entries: [
    { id: 'test/block/addLives/1', target: { kind: 'block', id: 'addLives' }, phrases: ['change [the] lives by {n}'], slots: { n: { role: 'number' } }, says: 'change the lives by {n}' },
    { id: 'test/block/addLives/2', target: { kind: 'block', id: 'addLives', args: { n: -1 } }, phrases: ['lose a life'], says: 'lose a life' },
    { id: 'test/block/addLives/3', target: { kind: 'block', id: 'addLives' }, phrases: ['lose {n} lives'], slots: { n: { role: 'number', map: 'negate' } }, says: 'lose {n} lives' },
    { id: 'test/block/addLives/4', target: { kind: 'block', id: 'addLives', args: { n: 1 } }, phrases: ['gain [a] [extra] life'] },
    { id: 'test/block/setAlpha/1', target: { kind: 'block', id: 'setAlpha' }, phrases: ['set [the] alpha [to] {a}'], slots: { a: { role: 'number', to: 'pct', map: 'percent' } } },
  ] };
  assert.equal(checkPack(words).length, 0, checkPack(words).join('\n'));
  assert.equal(sayBlock(B('addLives', { n: -1 }), [words]), 'lose a life');
  assert.equal(sayBlock(B('addLives', { n: -3 }), [words]), 'lose 3 lives');
  assert.equal(sayBlock(B('addLives', { n: 2 }), [words]), 'change the lives by 2');
  assert.equal(sayBlock(B('addLives', { n: 'random(1, 3)' }), [words]), 'change the lives by random(1, 3)');
  assert.equal(sayBlock(B('addLives', { n: 1 }), [words]), 'gain life', 'no says: its first phrase, the optional words left out');
  assert.equal(sayBlock(B('addLives', {}), [words]), 'lose a life', 'a box left out is its default (-1)');
  assert.equal(sayBlock(B('addLives', { n: -1 }), [{ ...words, entries: words.entries.filter((e) => e.id !== 'test/block/addLives/2') }]), 'lose 1 life');
  assert.equal(sayBlock(B('setAlpha', { pct: 0.25 }), [words]), 'set alpha 25');
  assert.equal(sayBlock(B('addScore', { amount: 10 }), [words]), blockSummary(B('addScore', { amount: 10 })), 'no entry: the summary');
  assert.equal(sayBlock(B('addScore', { amount: 10 }), [words]), 'Add 10 to score');
});
test('Read it back on these parts: words of their own, [optional] parts only round a value worth saying', () => {
  const cases: [Action, string][] = [
    [B('setSpeed', { h: 0, v: 0 }), 'stop moving'],
    [B('setSpeed', { h: 2, v: 5 }), 'set the speed to 2 right and 5 down'],
    [B('setSpeed', {}), 'move right at speed 2'],
    [B('moveBy', { dx: 0, dy: -8 }), 'move up by 8 pixels'],
    [B('setDirSpeed', { dir: 180, speed: 3 }), 'set the direction to 180 degrees and the speed to 3'],
    [B('walkDir', { dir: 45, how: 'run' }), 'run in direction 45 degrees'],
    [B('walkDir', { dir: -90, how: 'run' }), 'run down'],
    [B('stopSound', { sound: '' }), 'stop all the sounds'],
    [B('playSound', { sound: 'pop', volume: 100, pitch: 1, loop: '' }), 'play the sound pop'],
    [B('playSound', { sound: 'pop', volume: 40, pitch: 2, loop: '' }), 'play the sound pop at 40% volume at pitch 2'],
    [B('drawText', { text: 'Game over', x: 10, y: 20, color: '#ffffff', size: 16 }), 'draw the text "Game over" at x 10 y 20'],
    [B('drawText', { text: 'Hi', x: 'self.x', y: 'self.y - 24' }), 'draw the text Hi over me'],
    [B('drawRect', {}), 'draw a box around me'],
    [B('drawShape', { shape: '{piece}', x: 'self.x', y: 'self.y' }), 'draw the piece'],
    [B('cameraFollow', { who: '', smooth: 0.85 }), 'make the camera follow me'],
    [B('cameraFollow', { who: 'Player', smooth: 0.5 }), 'make the camera follow the Player with smoothing 0.5'],
    [B('ccbsHair', { who: '', style: 'braid' }), 'set the hairstyle to a braid'],
    [B('ccbsHair', { who: 'Player', style: 'braid' }), 'set the hairstyle of the Player to a braid'],
    [B('ccbsOutfit', { who: 'Player', outfit: 'Party' }), 'make the Player wear the outfit Party'],
    [B('ccbsBellyAdd', { who: '', amount: -10 }), 'shrink the belly by 10%'],
    [B('ifShapeCells', { var: 'piece', cmp: '<', n: 3 }), 'only continue if the shape in piece has less than 3 cells'],
    [B('setAlpha', { pct: 0 }), 'make it invisible'],
    [B('flash', { seconds: 1 }), 'flash for 1 second'],
    [B('burst', { kind: 'confetti', count: '' }), 'make a burst of confetti'],
    [B('burst', { kind: 'emoji', emoji: '🌸', count: 20 }), 'make a burst of 20 🌸'],
    [B('drawAlpha', { pct: 50 }), 'draw see-through at 50% solid'],
    [B('gridSetCell', { col: 'game.cell.col', row: 'game.cell.row', board: '', state: 'locked' }), 'make the cell locked'],
    [B('gridSetCell', { col: 2, row: 3, board: 'Rock', state: 'open' }), 'make the cell 2 3 of the Rock open'],
    [B('wander', { speed: 0.6, stay: 'room' }), 'wander slowly'],
    [B('jumpToPoint', { object: 'Player', point: '' }), 'jump onto the Player'],
    [B('flock', { object: '', toward: 'player', speed: 2 }), 'flock with its own kind toward the player'],
    [B('flock', { object: '', toward: 'Ship', speed: 2 }), 'flock with my own kind toward the Ship'],
    [B('setVolume', { volume: 100 }), 'set the volume to full'],
    [B('setVolume', { volume: 0 }), 'mute the game'],
    [B('shootForward', { object: 'Arrow', speed: 8, spread: 0 }), 'shoot an Arrow where it faces'],
    [B('turnBy', { deg: 90 }), 'turn left by 90 degrees'],
    [B('turnBy', { deg: 'random(-10, 10)' }), 'turn left by random(-10, 10) degrees'],
  ];
  for (const [a, want] of cases) assert.equal(sayBlock(a, PACKS), want, `${a.block} ${JSON.stringify(a.args)}`);
});

// ============================================================
// 6. Both ways
// ============================================================
test('each test\'s sentence fits its own entry and fills exactly the boxes it lists', () => {
  const bad: string[] = [];
  for (const e of MINE) for (const t of e.tests ?? []) {
    const hit = bestMatch(e, t.say);
    if (!hit) { bad.push(`${e.id} “${t.say}”: fits none of its phrases`); continue; }
    const made = madeBy(e, hit.bind, false);
    const want = madeOfTest(t.make);
    if (!sameBoxes(want, made)) bad.push(`${e.id} “${t.say}”: makes ${JSON.stringify(made)}, the test says ${JSON.stringify(want)}`);
  }
  assert.deepEqual(bad, []);
});
test('no other entry reads a test\'s sentence as well (as many phrase words) into something else', () => {
  const bad: string[] = [];
  for (const e of MINE) for (const t of e.tests ?? []) {
    const mine = bestMatch(e, t.say);
    if (!mine) continue;
    const want = madeOfTest(t.make);
    for (const f of MINE) {
      if (f === e) continue;
      const other = bestMatch(f, t.say);
      if (!other || other.words < mine.words) continue;
      const same = whatOf(f) === whatOf(e) && Object.entries(want).every(([k, v]) => asText(madeBy(f, other.bind, true)[k]) === asText(v));
      if (!same) bad.push(`“${t.say}” (${e.id}, ${mine.words} words) is read as well by ${f.id} (${other.words} words): ${JSON.stringify(madeBy(f, other.bind, false))}`);
    }
  }
  assert.deepEqual(bad, []);
});
test('what Read it back says, the entry it was said with reads again into the same thing', () => {
  const bad: string[] = [];
  for (const e of MINE) for (const t of e.tests ?? []) {
    const m = t.make;
    if (m.kind === 'block') {
      const a: Action = { block: m.id!, args: { ...(m.args ?? {}) } };
      const got = blockEntryFor(a, PACKS)!;
      const said = sayBlock(a, PACKS);
      const hit = bestMatch(got.entry, said);
      if (!hit) { bad.push(`${e.id}: “${said}” (said by ${got.entry.id}) fits none of its phrases`); continue; }
      const made = madeBy(got.entry, hit.bind, true);
      const def = (k: string) => boxOf(m.id!, k)?.default;
      const wrong = Object.entries(m.args ?? {}).filter(([k, v]) => asText(made[k] ?? def(k)) !== asText(v));
      if (wrong.length) bad.push(`${e.id}: “${t.say}” → “${said}” → ${JSON.stringify(made)} (${wrong.map(([k]) => k).join(', ')} differ)`);
    } else if (m.kind === 'event') {
      const ev: EventDef = { type: m.type!, actions: [], ...(m.param !== undefined ? { param: m.param } : {}) };
      const got = eventEntryFor(ev, PACKS)!;
      const said = fillEntry(got);
      const hit = bestMatch(got.entry, said);
      if (!hit) { bad.push(`${e.id}: “${said}” (said by ${got.entry.id}) fits none of its phrases`); continue; }
      const made = madeBy(got.entry, hit.bind, true);
      if (m.param !== undefined && asText(made.param) !== m.param) bad.push(`${e.id}: “${t.say}” → “${said}” → setting ${asText(made.param)}, not ${m.param}`);
    }
  }
  assert.deepEqual(bad, []);
});

// ============================================================
// 7. No phrase twice; the counts
// ============================================================
test('no phrase is in two entries (or twice in one)', () => {
  const seen = new Map<string, string>();
  const twice: string[] = [];
  for (const e of MINE) for (const ph of e.phrases) {
    const key = ph.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(key)) twice.push(`“${ph}”: ${seen.get(key)} and ${e.id}`); else seen.set(key, e.id);
  }
  assert.deepEqual(twice, []);
});

/** Choice boxes: how many of their options can be said (a fixed value of an entry, a slot that reads them, or its default). */
function choiceCover(): [number, number] {
  let said = 0, all = 0;
  for (const id of MY_IDS) for (const p of BLOCK_MAP[id].params) {
    if (p.kind !== 'choice') continue;
    const mine = BLOCKS_A.entries.filter((e) => e.target.kind === 'block' && e.target.id === id);
    const bySlot = mine.some((e) => Object.entries(e.slots ?? {}).some(([n, s]) => (s.to ?? n) === p.key));
    for (const [o] of p.options!) {
      all++;
      if (bySlot || o === String(p.default) || mine.some((e) => e.target.kind === 'block' && asText(e.target.args?.[p.key]) === o && e.target.args?.[p.key] !== undefined)) said++;
    }
  }
  return [said, all];
}
const count = (es: WordEntry[]) => ({ entries: es.length, phrases: es.reduce((n, e) => n + e.phrases.length, 0), tests: es.reduce((n, e) => n + (e.tests?.length ?? 0), 0) });
const cb = count(BLOCKS_A.entries), ce = count(EVENTS.entries);
console.log(`📘 blocksA: ${cb.entries} entries for ${MY_IDS.length} blocks, ${cb.phrases} phrases, ${cb.tests} sentence tests`);
console.log(`📘 events: ${ce.entries} entries for ${Object.keys(EVENT_MAP).length} events, ${ce.phrases} phrases, ${ce.tests} sentence tests`);
const [cs, ca] = choiceCover();
console.log(`📘 choice boxes: ${cs} of their ${ca} options can be said (the rest keep their block's own value)`);

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧾 words-a: all ${passed} tests passed`);
