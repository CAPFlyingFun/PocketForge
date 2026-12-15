// scripts/test-words-b.mts
// ------------------------------------------------------------
// 🧾 Tests for the second half of the Native words (words/packs/native: blocksB, behaviours, editor) and the 🌱
// Beginner English pack (words/packs/beginner.ts), without a browser:
//   npx tsx scripts/test-words-b.mts
//
//  1. THE PACKS PASS THEIR CHECKS: checkPack on a pack of the three Native parts, and on Beginner: no problems.
//  2. EVERYTHING HAS WORDS: every block of Logic, Game, Objects, Score, Variables, Lists, Items and Code, and every
//     behaviour, has a Native entry; blocksB's entries are for those blocks only (the rest are blocksA's).
//  3. A SLOT SUITS ITS BOX: a slot's role reads what its box holds (a number for a number box, a node for a node box,
//     a variable for a variable's name…); a change's slot fills a field the change has.
//  4. A TEST'S VALUES FIT: a choice box's value is one of its options; a behaviour's number is within its smallest and
//     biggest; a tick box is true or false; words said into a code box go in quoted; a test lists the entry's own
//     fixed values and, besides them, only what its slots fill.
//  5. A CHANGE SAID IS A CHANGE THAT WORKS: each editor test's change -- the entry's op, its own fields, the test's
//     fields -- passes checkOps on a small game with the names the tests use.
//  6. A TEST'S SENTENCE FITS ITS PHRASES: a plain matcher (words, {slots}, [optional], (choices), filler words left
//     out, plurals, the packs' synonyms) finds a phrase of the entry that says the whole sentence (or one clause of
//     it, parted by commas), with each slot's words agreeing with the value the test lists where that's plain to tell
//     (numbers, nodes, variables, words, comparisons), and a value listed for every slot that was said. It is not Say
//     it's parser (say/): it checks that the tests and the phrases were written for each other.
//  7. Counts, per part.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Project } from '../src/types.ts';
import type { PackPart, Role, Slot, VocabPack, WordEntry, WordTest } from '../src/words/types.ts';
import { checkPack, packOf } from '../src/words/index.ts';
import { parsePhrase, normWord, SIGNS, type PNode } from '../src/words/grammar.ts';
import { SYNONYMS } from '../src/words/packs/native/synonyms.ts';
import { BLOCKS_B } from '../src/words/packs/native/blocksB.ts';
import { BEHAVIOURS as BEHAVIOUR_WORDS } from '../src/words/packs/native/behaviours.ts';
import { EDITOR } from '../src/words/packs/native/editor.ts';
import { BEGINNER } from '../src/words/packs/beginner.ts';
import { BLOCK_MAP, EVENT_MAP, type ParamDef } from '../src/blocks.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP } from '../src/behaviours/index.ts';
import type { SettingDef } from '../src/behaviours/types.ts';
import { checkOps, type Op } from '../src/ops/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').slice(0, 8).join('\n   ')}`); }
}

const HEAD = { id: 'native', name: 'Native', icon: '📘', version: 1, what: 'the second half of the Native words' };
const NATIVE_B: VocabPack = packOf(HEAD, [BLOCKS_B, BEHAVIOUR_WORDS, EDITOR]);
const PARTS: [string, PackPart | VocabPack][] = [['native/blocksB', BLOCKS_B], ['native/behaviours', BEHAVIOUR_WORDS], ['native/editor', EDITOR], ['beginner', BEGINNER]];
/** Every entry tested here, with the pack it's in. */
const ALL: { e: WordEntry; pack: VocabPack }[] = [...NATIVE_B.entries.map((e) => ({ e, pack: NATIVE_B })), ...BEGINNER.entries.map((e) => ({ e, pack: BEGINNER }))];

// ------------------------------------------------------------
// 1. THE PACKS PASS THEIR CHECKS
// ------------------------------------------------------------
test('the Native parts, as a pack, pass checkPack', () => assert.deepEqual(checkPack(NATIVE_B), []));
test('Beginner English passes checkPack', () => assert.deepEqual(checkPack(BEGINNER), []));
test('Beginner English is itself: its id, name, icon and a line on what it is', () => {
  assert.equal(BEGINNER.id, 'beginner');
  assert.equal(BEGINNER.name, 'Beginner English');
  assert.equal(BEGINNER.icon, '🌱');
  assert.ok(BEGINNER.what.length > 10, 'a line on what it is for');
});

// ------------------------------------------------------------
// 2. EVERYTHING HAS WORDS
// ------------------------------------------------------------
/** The blocks blocksB gives words to, by category. */
const MINE: Record<string, string[]> = {
  Logic: 'ifNear ifCompare ifThen ifNearThen ifDistThen elseThen endIf setAlarm cancelAlarm ifChance ifScore ifVar ifKey ifAction takeControl controlStep ifControlled ifCode progressGate ifOnGround ifReady ifCarrying ifFps capCopies ifCount timerStart timerControl timerRead ifTimer setState ifState ifSlot ifRiding'.split(' '),
  Game: 'sendMessage setHud message gameOver gotoRoom nextRoom restartRoom youWin playStory say saveGame eraseSave restart setQuality uiShow uiSet askText saveSlot loadSlot getWeather weatherPretend weatherLook unitsUse unitsConvert dayNightStart dayNightSet dayNightStop progressAdd progressMilestones progressLevels progressReset'.split(' '),
  Objects: 'spawn spawnRandom destroySelf destroyOther setTile attachTo lockTurn detach pickUp dropIt spawnAtPoint attachAtPoint letGo joinTo unjoin'.split(' '),
  Score: 'addScore setScore addLives setLives addHealth setHealth'.split(' '),
  Variables: 'setVar addVar setVarRandom setGlobal addGlobal clampVar keepHighest keepLowest setVarOf setNoise'.split(' '),
  Lists: 'listAdd listRemove listRemoveAt listSetAt listPick listShuffle listSort listClear ifInList forEach nextItem endForEach tablePick tablePickToList tableSpawn tableWeight'.split(' '),
  Items: 'dropLoot itemNumber itemInfo ifItemTag mergeTwo ifMerge mergePieces craftList ifCanCraft earn spend ifAfford buyItem sellItem'.split(' '),
  Code: ['code'],
};
const MY_BLOCKS = Object.values(MINE).flat();
test('the list of blocks is every block of those categories, each in its category', () => {
  for (const [cat, ids] of Object.entries(MINE)) {
    for (const id of ids) assert.equal(BLOCK_MAP[id]?.category, cat, `${id} is a ${cat} block`);
    assert.deepEqual(Object.values(BLOCK_MAP).filter((b) => b.category === cat).map((b) => b.id).sort(), [...ids].sort(), `every ${cat} block`);
  }
});
test('every one of those blocks has a Native entry', () => {
  const have = new Set(BLOCKS_B.entries.map((e) => (e.target.kind === 'block' ? e.target.id : '')));
  assert.deepEqual(MY_BLOCKS.filter((id) => !have.has(id)), []);
});
test("blocksB's entries are blocks of those categories only (the rest are blocksA's)", () => {
  assert.deepEqual(BLOCKS_B.entries.filter((e) => e.target.kind !== 'block' || !MY_BLOCKS.includes(e.target.id)).map((e) => e.id), []);
});
test('every behaviour has a Native entry, and the behaviours part is behaviours only', () => {
  const have = new Set(BEHAVIOUR_WORDS.entries.map((e) => (e.target.kind === 'behaviour' ? e.target.id : '')));
  assert.deepEqual(BEHAVIOURS.map((b) => b.id).filter((id) => !have.has(id)), []);
  assert.deepEqual(BEHAVIOUR_WORDS.entries.filter((e) => e.target.kind !== 'behaviour').map((e) => e.id), []);
});
test('the editor part is changes only, and has words for the changes it was given', () => {
  assert.deepEqual(EDITOR.entries.filter((e) => e.target.kind !== 'op').map((e) => e.id), []);
  const have = new Set(EDITOR.entries.map((e) => (e.target.kind === 'op' ? e.target.op : '')));
  const given = ['node.create', 'node.ensure', 'node.copy', 'node.rename', 'node.delete', 'node.look', 'node.flag', 'node.layer', 'var.set', 'var.delete', 'behaviour.remove', 'copy.ensure', 'copy.place', 'room.ensure', 'setting.set', 'rules.set'];
  assert.deepEqual(given.filter((k) => !have.has(k)), []);
  // (every behaviour can be taken off)
  const off = new Set(EDITOR.entries.map((e) => (e.target.kind === 'op' && e.target.op === 'behaviour.remove' ? e.target.fields?.id : '')));
  assert.deepEqual(BEHAVIOURS.map((b) => b.id).filter((id) => !off.has(id)), []);
});
test('Beginner English says the most-used blocks, events and behaviours: 100 entries and more, of all three kinds', () => {
  const kinds = new Set(BEGINNER.entries.map((e) => e.target.kind));
  for (const k of ['block', 'event', 'behaviour']) assert.ok(kinds.has(k as never), `it has ${k}s`);
  assert.ok(BEGINNER.entries.length >= 100, `${BEGINNER.entries.length} entries`);
  assert.ok(BEGINNER.entries.every((e) => e.id.startsWith('beginner/')), 'its ids start beginner/');
});
test('every entry has 2 to 6 phrases (or one, for a word that is all there is to say), a way to say it back and 1 to 3 tests', () => {
  for (const { e } of ALL) {
    assert.ok(e.phrases.length >= 1 && e.phrases.length <= 6, `${e.id}: ${e.phrases.length} phrases`);
    assert.ok(e.says && e.says.trim(), `${e.id}: says`);
    assert.ok((e.tests ?? []).length >= 1 && (e.tests ?? []).length <= 3, `${e.id}: ${(e.tests ?? []).length} tests`);
  }
});

// ------------------------------------------------------------
// 3. A SLOT SUITS ITS BOX
// ------------------------------------------------------------
/** The roles that may fill each kind of box (a block's ParamKind, a behaviour's setting kind). */
const SUITS: Record<string, Role[]> = {
  // a code box: numbers and code; a variable, whose, a node (as code: Ship); words go in quoted
  expr: ['number', 'var', 'who', 'node', 'seconds', 'degrees', 'text'],
  text: ['text', 'var', 'key', 'action', 'node', 'table', 'emoji'],
  object: ['node', 'who'],
  color: ['color'],
  anim: ['anim'],
  code: ['text'],
  choice: ['compare', 'direction', 'number', 'text'],
  outfit: ['text'],
  room: ['room'],
  story: ['story'],
  sound: ['sound'],
  path: ['path'],
  tile: ['tile'],
  shape: ['text'],
  table: ['table'],
  number: ['number', 'seconds', 'degrees'],
  bool: [],
};
/** An event's setting kind → the roles that may fill it. */
const EVENT_SUITS: Record<string, Role[]> = {
  seconds: ['seconds', 'number'], object: ['node'], story: ['story'], alarm: ['number'], path: ['path'], fps: ['number'],
  ui: ['text'], name: ['text'], dir: ['direction'], key: ['key'], action: ['action'],
};
/** The fields each change has (a dotted path a slot may fill), and which of them are nodes. */
const OP_FIELDS: Record<string, { fields: string[]; nodes: string[] }> = {
  'node.ensure': { fields: ['name', 'look.emoji', 'look.color', 'look.w', 'look.h', 'look.shape'], nodes: [] },
  'node.create': { fields: ['name', 'look.emoji', 'look.color', 'look.w', 'look.h', 'look.shape'], nodes: [] },
  'node.copy': { fields: ['from', 'name'], nodes: ['from'] },
  'node.rename': { fields: ['node', 'to'], nodes: ['node'] },
  'node.delete': { fields: ['node'], nodes: ['node'] },
  'node.look': { fields: ['node', 'look.emoji', 'look.color', 'look.w', 'look.h', 'look.shape'], nodes: ['node'] },
  'node.flag': { fields: ['node'], nodes: ['node'] },
  'node.layer': { fields: ['node', 'layer'], nodes: ['node'] },
  'var.set': { fields: ['node', 'name', 'value'], nodes: ['node'] },
  'var.delete': { fields: ['node', 'name'], nodes: ['node'] },
  'behaviour.remove': { fields: ['node'], nodes: ['node'] },
  'copy.ensure': { fields: ['node', 'count', 'room.name'], nodes: ['node'] },
  'copy.place': { fields: ['node', 'x', 'y', 'room.name'], nodes: ['node'] },
  'room.ensure': { fields: ['name'], nodes: [] },
  'setting.set': { fields: ['value'], nodes: [] },
  'rules.set': { fields: ['rules.win.0.value', 'rules.win.0.name', 'rules.lose.0.value'], nodes: [] },
};
/** A slot's box: the block's param, the behaviour's setting, the event's setting (null: an op's field). */
function boxOf(e: WordEntry, slot: string, s: Slot): ParamDef | SettingDef | { kind: string } | null {
  const t = e.target;
  const to = s.to ?? slot;
  if (t.kind === 'block') return BLOCK_MAP[t.id].params.find((p) => p.key === to)!;
  if (t.kind === 'behaviour') return BEHAVIOUR_MAP[t.id].settings.find((x) => x.key === to)!;
  if (t.kind === 'event') return { kind: `event:${EVENT_MAP[t.type].param?.kind}` };
  return null;
}
for (const { e } of ALL) {
  for (const [name, s] of Object.entries(e.slots ?? {})) {
    test(`${e.id}: slot {${name}} (${s.role}) suits its box`, () => {
      const t = e.target;
      if (t.kind === 'op') {
        const known = OP_FIELDS[t.op];
        assert.ok(known, `words for ${t.op} are checked here`);
        const to = s.to ?? name;
        assert.ok(known.fields.includes(to), `${t.op} has a field ${to} a slot may fill`);
        assert.equal(known.nodes.includes(to), s.role === 'node', s.role === 'node' ? `a node slot fills a node (${known.nodes.join(', ')})` : `${to} is a node: a node slot fills it`);
        if (to.startsWith('room.')) assert.equal(s.role, 'room');
        return;
      }
      const box = boxOf(e, name, s)!;
      if (box.kind.startsWith('event:')) {
        const kind = box.kind.slice(6);
        assert.ok((EVENT_SUITS[kind] ?? []).includes(s.role), `an event's ${kind} setting isn't filled by a ${s.role}`);
        return;
      }
      assert.ok((SUITS[box.kind] ?? []).includes(s.role), `a ${box.kind} box isn't filled by a ${s.role}`);
      // (a choice box filled by a number: its options are numbers -- an alarm's 0..9)
      if (box.kind === 'choice' && s.role === 'number') assert.ok((box as ParamDef).options!.every(([v]) => v !== '' && Number.isFinite(Number(v))), 'its options are numbers');
      if (s.default !== undefined) assert.ok(s.default === '' || valueFits(box, s.default, s.role) === null, `its default ${JSON.stringify(s.default)} fits`);
    });
  }
}

// ------------------------------------------------------------
// 4. A TEST'S VALUES FIT
// ------------------------------------------------------------
/** What's wrong with a value in a box (null: it fits). */
function valueFits(box: ParamDef | SettingDef | { kind: string }, v: unknown, role?: Role): string | null {
  const opts = (box as ParamDef).options;
  if (box.kind === 'choice') return opts!.some(([o]) => o === String(v)) ? null : `${JSON.stringify(v)} isn't one of ${opts!.map(([o]) => o).join(' ')}`;
  if (box.kind === 'bool') return typeof v === 'boolean' ? null : `${JSON.stringify(v)} isn't true / false`;
  if (box.kind === 'number') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return `${JSON.stringify(v)} isn't a number`;
    const sd = box as SettingDef;
    return (sd.min === undefined || v >= sd.min) && (sd.max === undefined || v <= sd.max) ? null : `${v} isn't within ${sd.min}..${sd.max}`;
  }
  if (box.kind === 'expr' && role === 'text') return typeof v === 'number' || /^".*"$/.test(String(v)) ? null : `words in a code box go in quoted: ${JSON.stringify(v)}`;
  if (box.kind === 'color') return /^#[0-9a-f]{6}$/i.test(String(v)) ? null : `${JSON.stringify(v)} isn't a colour (#rrggbb)`;
  if (['object', 'text', 'room', 'sound', 'story', 'table', 'tile', 'path', 'code', 'anim'].includes(box.kind)) return typeof v === 'string' ? null : `${JSON.stringify(v)} isn't words`;
  return null;
}
/** The boxes a test may list: the entry's own fixed ones, and its slots'. */
function boxesSaid(e: WordEntry): Record<string, { slot?: string; s?: Slot }> {
  const out: Record<string, { slot?: string; s?: Slot }> = {};
  const t = e.target;
  const fixed = t.kind === 'block' ? t.args : t.kind === 'behaviour' ? t.settings : undefined;
  for (const k of Object.keys(fixed ?? {})) out[k] = {};
  for (const [name, s] of Object.entries(e.slots ?? {})) out[s.to ?? name] = { slot: name, s };
  return out;
}
/** Every leaf of a value, as a dotted path → its value (a { name } NodeRef is a leaf: its path, and .name). */
function leaves(x: unknown, at = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  if (Array.isArray(x)) { x.forEach((v, i) => leaves(v, at ? `${at}.${i}` : String(i), out)); if (!x.length && at) out[at] = x; }
  else if (x && typeof x === 'object') { const ent = Object.entries(x as Record<string, unknown>); for (const [k, v] of ent) leaves(v, at ? `${at}.${k}` : k, out); if (!ent.length && at) out[at] = x; }
  else out[at] = x;
  return out;
}
const getPath = (x: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), x);

for (const { e } of ALL) {
  const t = e.target;
  for (const tst of e.tests ?? []) {
    test(`${e.id}: “${tst.say}” makes values its boxes can hold`, () => {
      const m = tst.make;
      assert.equal(m.kind, t.kind);
      if (t.kind === 'block' || t.kind === 'behaviour') {
        assert.equal(m.id, t.id, 'it makes the entry\'s own');
        const fixed = (t.kind === 'block' ? t.args : t.settings) ?? {};
        const args = m.args ?? {};
        for (const [k, v] of Object.entries(fixed)) assert.equal(args[k], v, `it lists the entry's own ${k}`);
        const said = boxesSaid(e);
        for (const [k, v] of Object.entries(args)) {
          assert.ok(said[k], `${k} is neither the entry's own nor a slot's`);
          const box = t.kind === 'block' ? BLOCK_MAP[t.id].params.find((p) => p.key === k) : BEHAVIOUR_MAP[t.id].settings.find((x) => x.key === k);
          assert.ok(box, `there's a box ${k}`);
          const why = valueFits(box!, v, said[k].s?.role);
          assert.equal(why, null, `${k}: ${why}`);
        }
        // (the entry's own fixed values fit too)
        for (const [k, v] of Object.entries(fixed)) {
          const box = t.kind === 'block' ? BLOCK_MAP[t.id].params.find((p) => p.key === k) : BEHAVIOUR_MAP[t.id].settings.find((x) => x.key === k);
          assert.equal(valueFits(box!, v), null, `its own ${k}`);
        }
      } else if (t.kind === 'event') {
        assert.equal(m.type, t.type, 'it makes the entry\'s event');
        const slot = Object.values(e.slots ?? {})[0];
        if (t.param !== undefined) assert.equal(m.param, t.param, 'its own setting');
        if (!slot && t.param === undefined) assert.equal(m.param, undefined, 'no setting said, none listed');
      } else if (t.kind === 'op') {
        assert.equal(m.id, t.op, 'it names the change');
        const fields = m.fields ?? {};
        for (const [path, v] of Object.entries(leaves(t.fields ?? {}))) assert.deepEqual(getPath(fields, path), v, `it lists the entry's own ${path}`);
        const own = new Set(Object.keys(leaves(t.fields ?? {})));
        const slotPaths = Object.entries(e.slots ?? {}).map(([n, s]) => (s.role === 'node' ? `${s.to ?? n}.name` : s.to ?? n));
        for (const path of Object.keys(leaves(fields))) assert.ok(own.has(path) || slotPaths.includes(path), `${path} is neither the entry's own nor a slot's`);
      }
    });
  }
}

// ------------------------------------------------------------
// 5. A CHANGE SAID IS A CHANGE THAT WORKS
// ------------------------------------------------------------
/** A small game with the names the tests use: the sentence test bench's own (Ship, Rock, Bullet, Coin, Player…). */
function game(): Project {
  const every = BEHAVIOURS.map((b) => ({ id: b.id, settings: {} }));
  const node = (id: string, name: string, emoji: string, more: Record<string, unknown> = {}) => ({ id, name, sprite: { shape: 'emoji', emoji, color: '#fff', w: 40, h: 40 }, events: [], ...more });
  return {
    format: 'pocketforge', version: 1, name: 'words test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      node('o-ship', 'Ship', '🚀', { events: [{ type: 'step', actions: [] }], vars: [{ name: 'hp', value: 3 }, { name: 'ammo', value: 10 }, { name: 'speed', value: 2 }], behaviours: every.map((b) => ({ ...b })) }),
      node('o-rock', 'Rock', '🪨', { behaviours: every.map((b) => ({ ...b })) }),
      node('o-bullet', 'Bullet', '•'),
      node('o-coin', 'Coin', '🪙'),
      node('o-player', 'Player', '🙂', { playable: true }),
    ],
    rooms: [{ id: 'r1', name: 'Level 2', scene: [] }, { id: 'r2', name: 'Menu', scene: [] }],
    globals: [{ name: 'gold', value: 0 }, { name: 'inventory', value: [] }],
    tables: [{ id: 't1', name: 'Loot', rows: [{ value: 'Coin', weight: 3 }, { value: 'nothing', weight: 1 }] }],
  } as unknown as Project;
}
/** `a` with `b` laid over it, all the way down (lists item by item). */
function over(a: unknown, b: unknown): unknown {
  if (Array.isArray(a) && Array.isArray(b)) return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (i < b.length ? over(a[i], b[i]) : a[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = k in out ? over(out[k], v) : v;
    return out;
  }
  return b === undefined ? a : b;
}
for (const { e } of ALL) {
  const t = e.target;
  if (t.kind !== 'op') continue;
  for (const tst of e.tests ?? []) {
    test(`${e.id}: “${tst.say}” is a change that works`, () => {
      const op = { op: t.op, ...(over(t.fields ?? {}, tst.make.fields ?? {}) as Record<string, unknown>) } as unknown as Op;
      const r = checkOps(game(), [op]);
      assert.ok(r.ok, r.ok ? '' : `${r.problem} (${JSON.stringify(op)})`);
    });
  }
}

// ------------------------------------------------------------
// 6. A TEST'S SENTENCE FITS ITS PHRASES
// ------------------------------------------------------------
/** Words that may come anywhere in a sentence (and are let off in a phrase). */
const FILLERS = new Set(['the', 'a', 'an', 'please', 'my', 'its', 'some', 'just']);
/** A word as both sides compare it: lower-cased, a plural as its singular. */
const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith("'s") ? w.slice(0, -1) : w);
/** A pack's one-word synonyms: each word → its list's first. */
function synonymMap(lists: string[][]): Map<string, string> {
  const m = new Map<string, string>();
  for (const list of lists) {
    const one = list.filter((w) => !/\s/.test(w));
    for (const w of one) m.set(singular(normWord(w)), singular(normWord(list[0])));
  }
  return m;
}
interface Tok { raw: string; w: string; s: string }
/** A sentence's words: signs apart, commas / full stops / ? and ! at a word's end dropped; fillers left out. */
function sentenceClauses(say: string, syn: Map<string, string>): Tok[][] {
  const clauses = say.split(/,\s*/);
  return clauses.map((c) => {
    const toks: Tok[] = [];
    for (const piece of c.trim().split(/\s+/)) {
      let word = piece.replace(/[.?!,]+$/, '');
      if (!word) continue;
      // signs are words of their own (a minus before a digit is kept with it: -1)
      let cur = '';
      const flush = () => { if (cur) { const w = singular(normWord(cur)); toks.push({ raw: cur, w: syn.get(w) ?? w, s: w }); cur = ''; } };
      for (let i = 0; i < word.length; i++) {
        const ch = word[i];
        if (SIGNS.includes(ch) && !(ch === '-' && /\d/.test(word[i + 1] ?? '') && !cur)) { flush(); toks.push({ raw: ch, w: ch, s: ch }); } else cur += ch;
      }
      flush();
    }
    return toks.filter((t) => !FILLERS.has(t.w));
  });
}
type Caps = Record<string, Tok[]>;
/** The test game's nodes, as a sentence names them: a behaviour's sentence may name the node it goes on. */
const NODE_WORDS = new Set(['ship', 'rock', 'bullet', 'coin', 'player']);
/**
 * Every way `seq` says the tokens from `i`: where it ends, and what each slot took. `subject`: a node named where the
 * phrase says "it" or "this" is the node it's said about ("make the rock draggable": Say it's, for a behaviour).
 */
function* matchSeq(seq: PNode[], toks: Tok[], i: number, caps: Caps, syn: Map<string, string>, subject: boolean): Generator<[number, Caps]> {
  if (!seq.length) { yield [i, caps]; return; }
  const [n, ...rest] = seq;
  if (n.t === 'word') {
    const w = syn.get(singular(n.w)) ?? singular(n.w);
    if (FILLERS.has(n.w)) { yield* matchSeq(rest, toks, i, caps, syn, subject); return; }
    if (toks[i] && toks[i].w === w) yield* matchSeq(rest, toks, i + 1, caps, syn, subject);
    else if (subject && (n.w === 'it' || n.w === 'this') && toks[i] && NODE_WORDS.has(toks[i].s)) yield* matchSeq(rest, toks, i + 1, caps, syn, subject);
  } else if (n.t === 'slot') {
    for (let k = 1; k <= Math.min(10, toks.length - i); k++) yield* matchSeq(rest, toks, i + k, { ...caps, [n.name]: toks.slice(i, i + k) }, syn, subject);
  } else if (n.t === 'opt') {
    yield* matchSeq([...n.seq, ...rest], toks, i, caps, syn, subject);
    yield* matchSeq(rest, toks, i, caps, syn, subject);
  } else {
    for (const o of n.options) yield* matchSeq([...o, ...rest], toks, i, caps, syn, subject);
  }
}
const NUMBER_WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, fifty: 50, hundred: 100, half: 0.5 };
const UNITS = new Set(['second', 'sec', 's', 'px', 'pixel', 'degree', '%', 'percent', 'ms']);
/** A number said ("3", "-1", "3 seconds", "two"), or undefined when it's more than that. */
function numberSaid(toks: Tok[]): number | undefined {
  const words = toks.map((t) => t.w).filter((w) => !UNITS.has(w));
  if (words.length === 2 && words[0] === '-' && /^\d/.test(words[1])) return -Number(words[1]);
  if (words.length !== 1) return undefined;
  const w = words[0];
  if (/^-?\d+(\.\d+)?$/.test(w)) return Number(w);
  return NUMBER_WORDS[w];
}
const COMPARES: [string, string][] = [['less than', '<'], ['fewer than', '<'], ['smaller than', '<'], ['lower than', '<'], ['under', '<'], ['below', '<'], ['more than', '>'], ['greater than', '>'], ['bigger than', '>'], ['higher than', '>'], ['over', '>'], ['above', '>'], ['at least', '>='], ['at most', '<='], ['no more than', '<='], ['no less than', '>='], ['is', '=='], ['equal', '=='], ['equals', '=='], ["isn't", '!='], ['is not', '!='], ['not', '!=']];
const COLOURS: Record<string, string> = { red: '#ff0000' };
/** Whether what a slot took agrees with the value listed (undefined: can't tell plainly). */
function agrees(role: Role, toks: Tok[], want: unknown): boolean | undefined {
  const raw = toks.map((t) => t.raw).join(' ');
  const flat = (x: string) => x.toLowerCase().replace(/[_\s]+/g, ' ').trim();
  switch (role) {
    case 'number': case 'seconds': case 'degrees': {
      const n = numberSaid(toks);
      if (n === undefined) return typeof want === 'string' ? flat(raw) === flat(want) : undefined;
      return n === Number(want);
    }
    case 'node': return toks.map((t) => t.s).join(' ') === singular(flat(String((want as { name?: string })?.name ?? want)));
    case 'who': return ['other', 'global'].includes(String(want)) ? toks.length === 1 && toks[0].s === String(want) : toks.map((t) => t.s).join(' ') === singular(flat(String(want)));
    case 'var': {
      const syn = synonymMap(SYNONYMS.synonyms ?? []);
      return toks.length === 1 && (syn.get(toks[0].w) ?? toks[0].w) === (syn.get(singular(String(want))) ?? singular(String(want)));
    }
    case 'compare': return COMPARES.find(([w]) => w === toks.map((t) => t.w).join(' '))?.[1] === want;
    case 'color': return (COLOURS[toks.map((t) => t.w).join(' ')] ?? raw.toLowerCase()) === want;
    case 'text': return flat(raw) === flat(String(want).replace(/^"(.*)"$/, '$1'));
    case 'key': case 'action': case 'room': case 'story': case 'table': case 'tile': case 'path': case 'sound': case 'emoji': return flat(raw) === flat(String(want));
    default: return undefined;
  }
}
/** The value a test lists for a slot (undefined: none listed). */
function wanted(e: WordEntry, m: WordTest['make'], name: string, s: Slot): unknown {
  const to = s.to ?? name;
  const t = e.target;
  if (t.kind === 'op') return getPath(m.fields ?? {}, to);
  if (t.kind === 'event') return m.param;
  const v = m.args?.[to];
  return v !== undefined && s.map === 'negate' && typeof v === 'number' ? -v : v;
}
/** Whether a test's sentence (or one clause of it) is said by one of its entry's phrases, its slots agreeing. */
function sentenceFits(e: WordEntry, tst: WordTest, syn: Map<string, string>): string | null {
  const phrases = e.phrases.map((p) => parsePhrase(p)).filter((r): r is { ok: true; seq: PNode[] } => r.ok).map((r) => r.seq);
  const fixed = e.target.kind === 'block' ? e.target.args ?? {} : e.target.kind === 'behaviour' ? e.target.settings ?? {} : {};
  let near = '';
  for (const toks of sentenceClauses(tst.say, syn)) {
    for (const seq of phrases) {
      let tries = 0;
      for (const [end, caps] of matchSeq(seq, toks, 0, {}, syn, e.target.kind === 'behaviour')) {
        if (end !== toks.length || ++tries > 4000) continue;
        const bad: string[] = [];
        for (const [name, s] of Object.entries(e.slots ?? {})) {
          const want = wanted(e, tst.make, name, s);
          const got = caps[name];
          const ownFixed = e.target.kind !== 'op' && (s.to ?? name) in fixed;
          if (!got) { if (want !== undefined && !ownFixed && e.target.kind !== 'event') bad.push(`{${name}} isn't said, but ${JSON.stringify(want)} is listed`); continue; }
          if (want === undefined) { bad.push(`{${name}} is said ("${got.map((x) => x.raw).join(' ')}") but no value is listed`); continue; }
          if (agrees(s.role, got, want) === false) bad.push(`{${name}} took "${got.map((x) => x.raw).join(' ')}", not ${JSON.stringify(want)}`);
        }
        if (!bad.length) return null;
        near ||= bad.join('; ');
      }
    }
  }
  return near || 'no phrase says it';
}
for (const { e, pack } of ALL) {
  const syn = synonymMap([...(SYNONYMS.synonyms ?? []), ...(pack.synonyms ?? [])]);
  for (const tst of e.tests ?? []) {
    test(`${e.id}: “${tst.say}” fits its phrases`, () => {
      const why = sentenceFits(e, tst, syn);
      assert.equal(why, null, `${why}\n   phrases: ${e.phrases.join(' / ')}`);
    });
  }
}

// ------------------------------------------------------------
// 7. COUNTS
// ------------------------------------------------------------
const count = (entries: WordEntry[]) => ({ entries: entries.length, phrases: entries.reduce((n, e) => n + e.phrases.length, 0), tests: entries.reduce((n, e) => n + (e.tests ?? []).length, 0) });
const lines = PARTS.map(([name, part]) => { const c = count(part.entries); return `   ${name.padEnd(18)} ${String(c.entries).padStart(4)} entries ${String(c.phrases).padStart(5)} phrases ${String(c.tests).padStart(4)} tests`; });

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(lines.join('\n'));
console.log(`🧾 words-b: all ${passed} tests passed`);
