// ai/prompt.ts
// ------------------------------------------------------------
// 📝 WHAT FORGE AI TELLS THE AI. A request goes out as two texts (a provider's "system" and "user"):
//   SYSTEM  what PocketForge is; the one shape every answer takes -- JSON
//             { "say": "...", "ops": [...], "mechanics": [MechanicDef...], "plan": ["..."] }
//           and nothing else; the rules (data only, never code to run, never a key); the mode; and the reference:
//           the operations it may answer with (ops/types.ts, each kind with an example), the events (EVENT_MAP), the
//           blocks (each one's id, its boxes and a line of help: blocks.ts + blockHelp.ts), the behaviours (id and
//           settings) and the mechanic format (mechanics/types.ts).
//   USER    the game as it is now, compactly (its settings, rooms, rules, variables, and each node: its look, flags,
//           variables, behaviours, mechanics and events -- their blocks as data, and read back as sentences when a
//           readBack is given), where the maker is, the checker's issues and the event's code (DEBUG), and the request.
// Six modes (Joshua's list): ❓ ASK answers only; 🎓 TEACH explains how to do it by hand, step by step, naming the
// editor's places; 🗺 PLAN plans in words; 🔨 BUILD makes it (ops); 🩺 DEBUG fixes what the checker found (ops);
// 👀 REVIEW looks the game over and says what could be better. Only BUILD and DEBUG change anything -- and even then
// only through Review changes.
// Both providers together (opt-in): each plans first (plannerPrompt), then one merges the plans into the answer
// (mergePrompt), as GameDev Console does.
//
// Everything sent is passed through keys.ts redact() first: a key-shaped word in a game (a variable, a Custom code
// block, the request itself) goes out as "[key hidden]". The reference is built the first time it's asked for, then
// kept (nothing heavy as the page loads). Pure: no page, no editor.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, Room, WinLoseRules } from '../types';
import type { Here } from '../say/types';
import type { Issue } from '../checker/types';
import { BLOCKS, EVENT_TYPES, EVENT_MAP, eventToCode, eventTitle, type BlockDef } from '../blocks';
import { blockHelp } from '../blockHelp';
import { BEHAVIOURS } from '../behaviours';
import { OP_KINDS, SETTING_KEYS, findEvent, type Op } from '../ops';
import { redact } from './keys';

// ------------------------------------------------------------
// The modes
// ------------------------------------------------------------
/** How Forge AI is asked to help. */
export type AiMode = 'ask' | 'teach' | 'plan' | 'build' | 'debug' | 'review';

/** A mode, as the maker picks it. */
export interface AiModeDef {
  id: AiMode;
  icon: string;
  name: string;
  /** What it does, in a line. */
  what: string;
  /** Whether its answer may change the game (always through Review changes). */
  changes: boolean;
}

/** Every mode, in the order they're offered. */
export const AI_MODES: AiModeDef[] = [
  { id: 'ask', icon: '❓', name: 'Ask', what: 'An answer in words: nothing in the game changes.', changes: false },
  { id: 'teach', icon: '🎓', name: 'Teach me', what: 'How to do it yourself, step by step, and where each step is in the editor.', changes: false },
  { id: 'plan', icon: '🗺', name: 'Plan', what: 'A plan in words: the steps it would take.', changes: false },
  { id: 'build', icon: '🔨', name: 'Build', what: 'Makes it: changes you look over in Review changes before anything happens.', changes: true },
  { id: 'debug', icon: '🩺', name: 'Debug', what: 'Reads the checker’s issues and the event’s code, and offers fixes (Review changes first).', changes: true },
  { id: 'review', icon: '👀', name: 'Review', what: 'Looks your game over and says what could be better.', changes: false },
];
/** A mode by its id. */
export const MODE_MAP: Record<AiMode, AiModeDef> = Object.fromEntries(AI_MODES.map((m) => [m.id, m])) as Record<AiMode, AiModeDef>;
/** Whether a mode's answer may change the game. */
export const changesIn = (mode: AiMode): boolean => !!MODE_MAP[mode]?.changes;

// ------------------------------------------------------------
// How big what's sent may be. GAME TUNING: a big game's text is cut (and the cut said), so a request stays a size a
// phone sends quickly and a provider takes.
// ------------------------------------------------------------
/** The game's text, at most (characters). */
export const GAME_LIMIT = 24_000;
/** The request, at most. */
export const REQUEST_LIMIT = 4_000;
/** DEBUG's event code, at most. */
export const CODE_LIMIT = 6_000;
/** A Custom code block's code shown in the game's text, at most. */
const BLOCK_CODE_LIMIT = 400;
/** Any other box's value shown, at most. */
const VALUE_LIMIT = 120;
/** A read-back sentence, at most. */
const SAID_LIMIT = 300;
/** The checker's issues sent, at most. */
const ISSUES_MOST = 40;
/** An earlier answer sent back to be fixed, at most. */
const REPLY_LIMIT = 8_000;

/** The one shape of every answer. */
export const ANSWER_SHAPE = '{"say": "...", "ops": [...], "mechanics": [...], "plan": ["..."]}';

/** What the request goes out as. */
export interface Prompt { system: string; user: string }

/** What a prompt is made from. */
export interface PromptInput {
  /** What the maker asked, in their words. */
  request: string;
  mode: AiMode;
  /** The game as it is now (read, never changed). */
  project: Project;
  /** Where the maker is: the node picked, the event open, the room. */
  here?: Here;
  /** 🩺 The checker's issues (DEBUG; REVIEW too, when given). */
  issues?: Issue[];
  /** 🩺 The event's code (DEBUG). Left out: the code of the event `here` names, when it names one. */
  code?: string;
  /** 💬 Read it back: an event as sentences (words/readBack.ts, wired by the editor). */
  readBack?: (ev: EventDef, node: ObjectDef, p: Project) => string;
  /** 🎓 The editor's places (the Feature Finder: a title and where it is), for TEACH. Left out: a short list of its own. */
  places?: { title: string; where: string }[];
}

// ------------------------------------------------------------
// The reference: what the AI may answer with (built once, the first time it's asked for)
// ------------------------------------------------------------
/** Each change it may answer with: an example, and what to know. Every kind in ops/ (OP_KINDS) has one. */
export const OP_SHAPES: Record<Op['op'], string> = {
  'node.ensure': '{"op":"node.ensure","name":"Ball","look":{"shape":"emoji","emoji":"⚽","w":32,"h":32}} a node by this name, made if there is none. look: shape box|circle|emoji, emoji, color "#rrggbb", w, h (px), facing (degrees its art points)',
  'node.create': '{"op":"node.create","name":"Coin","look":{"shape":"circle","color":"#ffcc00","w":24,"h":24}} always a new node (refused if the name is taken)',
  'node.copy': '{"op":"node.copy","from":{"name":"Enemy"},"name":"BigEnemy"} a copy of a node: its look, events, variables, behaviours',
  'node.rename': '{"op":"node.rename","node":{"name":"Rock"},"to":"Boulder"} renamed, and everything that names it',
  'node.delete': '{"op":"node.delete","node":{"name":"Rock"}} a node and its copies in every room',
  'node.look': '{"op":"node.look","node":{"name":"Ship"},"look":{"color":"#ff0000"}}',
  'node.flag': '{"op":"node.flag","node":{"name":"Ship"},"flag":"playable","value":true} flag: playable (the player controls it) | gui (stays on the screen) | persistent (carried between rooms) | solidTiles (stopped by solid tiles)',
  'node.layer': '{"op":"node.layer","node":{"name":"Ship"},"layer":2} higher is drawn on top',
  'var.set': '{"op":"var.set","node":{"name":"Ship"},"name":"hp","value":3} a variable\'s starting value, made if missing; leave "node" out for the game\'s own (game.vars); value: number, words, true/false or a list; "saved":true keeps it on the device between plays',
  'var.delete': '{"op":"var.delete","node":{"name":"Ship"},"name":"hp"}',
  'event.ensure': '{"op":"event.ensure","node":{"name":"Coin"},"event":{"type":"collision","param":"Player"}} an event, added if the node has none of that type and setting',
  'event.add': '{"op":"event.add","node":{"name":"Ship"},"event":{"type":"step"}} always another event',
  'event.delete': '{"op":"event.delete","node":{"name":"Ship"},"event":{"type":"step"}} an event and its blocks ("nth": which of several, from 0)',
  'event.off': '{"op":"event.off","node":{"name":"Ship"},"event":{"type":"step"},"off":true} switched off (kept, not run) or back on',
  'block.add': '{"op":"block.add","node":{"name":"Coin"},"event":{"type":"collision","param":"Player"},"block":"addScore","args":{"amount":1}} a block at the end of the event (made if missing), or at "at" (0 first). Boxes left out keep their defaults',
  'block.set': '{"op":"block.set","node":{"name":"Ship"},"event":{"type":"step"},"at":0,"args":{"dx":2}} the boxes of the block at that place (0 first)',
  'block.delete': '{"op":"block.delete","node":{"name":"Ship"},"event":{"type":"step"},"at":0}',
  'behaviour.ensure': '{"op":"behaviour.ensure","node":{"name":"Player"},"id":"platformer","settings":{"speed":5}} a behaviour, added if missing; its settings set',
  'behaviour.remove': '{"op":"behaviour.remove","node":{"name":"Player"},"id":"platformer"}',
  'copy.ensure': '{"op":"copy.ensure","node":{"name":"Rock"},"count":3,"at":[[200,150],[400,150]]} copies placed in the room until there are "count" (each at its middle; left out: spread out). "room":{"name":"Level 2"} for another room',
  'copy.place': '{"op":"copy.place","node":{"name":"Rock"},"x":300,"y":200} one more copy, its middle at x, y',
  'copy.move': '{"op":"copy.move","copy":"Rock1","x":100,"y":100} a placed copy (its ID in code, as listed under the rooms) moved',
  'copy.delete': '{"op":"copy.delete","copy":"Rock1"}',
  'room.ensure': '{"op":"room.ensure","name":"Level 2"} a room, made if there is none',
  'room.view3d': '{"op":"room.view3d","on":true} the room plays in 3D (false: flat 2D; "room":{"name":"…"} for another room; "all":true for every room). Its cameras, terrain and tiles are kept',
  'camera3d.add': '{"op":"camera3d.add","kind":"first"} a 3D camera in the room. kind: first | third | follow | shoulder | side | top | orbit | static; "name" optional; "room":{"name":"…"}',
  'rules.set': '{"op":"rules.set","rules":{"win":[{"kind":"score","value":10}],"lose":[{"kind":"time","value":60}]}} win & lose rules (the game\'s; "room":{"name":"…"} for a room\'s own; "rules":null takes them away). A rule\'s kind: score (value) | time (value s) | clear (who: none left of that node) | reach (who reaches what) | var (name reaches value; "below":true falls to it) | lives | health',
  'table.set': '{"op":"table.set","name":"Loot","rows":[{"value":"Coin","weight":3},{"value":"Gem","weight":1}]} a random table',
  'setting.set': `{"op":"setting.set","key":"lives","value":3} keys: ${SETTING_KEYS.join(', ')}`,
  'folder.move': '{"op":"folder.move","kind":"objects","item":"<the node\'s id>","folder":"Enemies"} a node or room put in a folder of the asset tree',
  'mechanic.use': '{"op":"mechanic.use","node":{"name":"Ship"},"mechanic":"ai.heal-over-time","params":{"amount":5}} a mechanic put on a node: one in "mechanics" of your answer (by its id), or one the game keeps. Copied (its events become the node\'s own) unless "linked":true',
  'mechanic.set': '{"op":"mechanic.set","node":{"name":"Ship"},"use":"<the use\'s id>","params":{"amount":10}} a use\'s values changed',
  'mechanic.remove': '{"op":"mechanic.remove","node":{"name":"Ship"},"use":"<the use\'s id>"} a use taken off, its events with it',
  'mechanic.update': '{"op":"mechanic.update","node":{"name":"Ship"},"use":"<the use\'s id>"} a use moved to the newest version the game keeps',
};

/** The mechanic format (mechanics/types.ts), compactly. */
export const MECHANIC_FORMAT = [
  'A MECHANIC is a reusable piece of a game, as data, kept in the maker\'s library so it works offline next time:',
  '{"id":"ai.heal-over-time","name":"Heal over time","icon":"💚","version":1,"what":"Heals a little every few seconds.","source":"mine",',
  ' "params":[{"key":"amount","label":"Amount","kind":"number","default":1,"min":0},{"key":"seconds","label":"Seconds","kind":"number","default":2}],',
  ' "summary":"{amount} every {seconds} s",',
  ' "makes":{"events":[{"type":"timer","param":"{seconds}","actions":[{"block":"…","args":{"…":"{amount}"}}]}],"behaviours":[{"id":"…","settings":{}}],"vars":[{"name":"hp","value":5}],"globals":[]}}',
  'Its id is "ai." and small letters, digits and - (ai.double-jump). A param\'s kind: number | text | bool | choice ("options":[["value","words"]]) | node | var | sound | room | key | color | table | emoji.',
  'A "{key}" in any string of "makes" is filled with that value; a string that is exactly "{key}" takes the value as it is (a number stays a number). Every {key} used must be a param, and every param should be used.',
  'Only add a mechanic when it is worth keeping and using again; to put it on a node, also add a mechanic.use change naming its id.',
].join('\n');

let opsText: string | null = null;
/** The operations, a line each (built once). */
export function opsReference(): string {
  if (opsText) return opsText;
  // (the mechanics' four last: most answers are nodes, events and blocks)
  const kinds = [...OP_KINDS.filter((k) => !k.startsWith('mechanic.')), ...OP_KINDS.filter((k) => k.startsWith('mechanic.'))];
  const lines = kinds.map((k) => `${k}: ${OP_SHAPES[k] ?? `{"op":"${k}", …} (see PocketForge's ops)`}`);
  opsText = [
    'OPERATIONS (the "ops" list: each change one object; they happen in order, a change may use what an earlier one made; one refused change refuses them all). A node is named {"name":"…"} (or {"id":"…"}); an event {"type":"…","param":"…"} by its type and setting:',
    ...lines,
  ].join('\n');
  return opsText;
}

let eventsText: string | null = null;
/** The events, a line each: its type, its setting's kind, its label and its help (built once). */
export function eventsReference(): string {
  if (eventsText) return eventsText;
  eventsText = [
    'EVENTS (an event\'s "type"; [the kind of its "param" setting: a node\'s name, seconds…]):',
    ...EVENT_TYPES.map((e) => `${e.type}${e.param ? ` [${e.param.kind === 'object' ? 'node' : e.param.kind}${e.param.default ? `, e.g. "${e.param.default}"` : ''}]` : ''} ${e.label}${e.help ? ` — ${firstSentence(e.help, 100)}` : ''}`),
  ].join('\n');
  return eventsText;
}

/** A block's boxes, compactly: "amount", "object:node", "how=fade|wipe|…". */
function boxesOf(b: BlockDef): string {
  return b.params.map((q) => {
    if (q.kind === 'choice') {
      const opts = (q.options ?? []).map(([v]) => v || "''");
      return `${q.key}=${opts.slice(0, 8).join('|')}${opts.length > 8 ? '|…' : ''}`;
    }
    const kind = ({ object: 'node', text: 'text', color: '#hex', code: 'code', sound: 'sound', room: 'room', story: 'story', path: 'path', tile: 'tile', table: 'table', anim: 'anim', shape: 'shape', outfit: 'outfit' } as Record<string, string>)[q.kind];
    return kind ? `${q.key}:${kind}` : q.key;
  }).join(', ');
}

let blocksText: string | null = null;
/** The blocks by category: each one's id, its boxes and a line of help (built once). */
export function blocksReference(): string {
  if (blocksText) return blocksText;
  const out = ['BLOCKS (a block\'s id, then its boxes: a plain box takes a number or a code expression like random(1,5) or self.x; ":node" a node\'s name; "=a|b" one of those):'];
  let cat = '';
  for (const b of BLOCKS) {
    if (b.category !== cat) { cat = b.category; out.push(`# ${cat}`); }
    const help = blockHelp(b.id)?.help;
    out.push(`${b.id}(${boxesOf(b)})${help ? ` ${firstSentence(help, 90)}` : ` ${b.label.replace(/\{(\w+)\}/g, '…').replace(/\s+/g, ' ').trim()}`}`);
  }
  blocksText = out.join('\n');
  return blocksText;
}

let behavioursText: string | null = null;
/** The behaviours: id, what it does, its settings and their defaults (built once). */
export function behavioursReference(): string {
  if (behavioursText) return behavioursText;
  behavioursText = [
    'BEHAVIOURS (ready-made ways a node moves and acts: "id" and its settings, key=default):',
    ...BEHAVIOURS.map((b) => `${b.id} (${b.icon} ${b.name}): ${firstSentence(b.what, 110)} | ${b.settings.map((s) => `${s.key}=${JSON.stringify(s.default)}`).join(', ')}`),
  ].join('\n');
  return behavioursText;
}

/** The editor's places, when none are given (TEACH names them). */
const PLACES = [
  'Upright the editor has tabs at the bottom: 🚪 Room, 📦 Assets, 🔷 Node (the picked node\'s settings, in sub-tabs: 🎨 Look, 🕹 Move, 🎯 Shape, 📊 Stats, </> Code, ☰ All), 🧩 Events, ⚙️ Game. Sideways (on a phone) the same tabs run down a rail on the left.',
  'Make a node: the ＋ at the top of Assets (upright: the 📦 Assets tab). Its look and size: Inspector › 🧩 Name & look.',
  'Events: a node\'s ⚡ Events › ＋ Event (grouped like GameMaker\'s Add Event); blocks: ＋ Block in an event (the block picker, by category).',
  'Behaviours: a node\'s 🧲 Behaviours card › ＋ Add behaviour. Variables: the node\'s 🔢 Variables card; the game\'s in the Game tab.',
  'The Game tab: 🎮 Actions (keys, buttons, taps), 🏁 Win & lose, 🔊 Sounds, 🎲 Random tables, ⚙️ settings. Rooms: the Room tab (place copies by dragging from Assets).',
  '💬 Say it (a sentence makes blocks or changes), 🧭 Forge Assistant, 🩺 the checker, ▶ Play, ↶ undo.',
].join('\n');

/** The first sentence of a help text, at most `most` letters. */
function firstSentence(s: string, most: number): string {
  return clip(String(s).split(/(?<=[.!?])\s/)[0].replace(/\s+/g, ' ').trim(), most);
}

// ------------------------------------------------------------
// The system text
// ------------------------------------------------------------
const ABOUT = [
  'You are Forge AI, inside PocketForge: a phone-first game maker that works offline, like GameMaker. A game is NODES (kinds of thing: a look, variables, behaviours, mechanics, and EVENTS that hold BLOCKS), placed as COPIES in ROOMS. Blocks are data; PocketForge turns them into JavaScript.',
  `You never run anything and nothing you send is run as it is: you answer with DATA only, as ONE JSON object and nothing else (no words before or after it, no markdown): ${ANSWER_SHAPE}`,
  '- "say": plain, friendly words for the maker (short; no headings).',
  '- "ops": changes, only in a mode that makes them (as listed under OPERATIONS). They are checked and shown to the maker in Review changes before anything happens; one refused change and none happen.',
  '- "mechanics": new reusable mechanics (as described under MECHANIC), only when one is worth keeping.',
  '- "plan": short steps, in words.',
  'Rules: use only the operations, events, blocks and behaviours listed here, and the game\'s own names (never invent ids). Prefer blocks and behaviours to Custom code (the "code" block); if code is the only way, keep it short, use only self, game and other, and never reach for the network, storage, the page or anything outside the game. Never put keys, passwords or tokens anywhere, and never ask for one. If what is asked can\'t be done with what is listed, say so plainly in "say" and send no ops: never guess.',
  // (Joshua, 2026-12-02: Forge didn't know "belly size" or "belly %")
  'Values in texts: a UI text shows values in braces: {score}, {lives}, {health}, a game variable ({coins}), its own node\'s ({hp}), another node\'s with a dot ({Char1.belly}, {Ship.count}). A Character Builder character (live, or its body as a plain 3D model) has a belly, 0-200 % ("belly size", "belly %", "bump"), and a bust size, -100 to 100 ("breast size"): ccbsBelly / ccbsBellyAdd and ccbsBust / ccbsBustAdd change them; code reads them as Char1.belly, self.bust. Her bust also grows with her belly by itself, less as its own size nears 100. Every control of the builder\'s Body tab is a body control (its key and unit, e.g. bellyWidth %, bellyHeight cm, breastDroop degrees, height cm, milk %): ccbsBodySet / ccbsBodyAdd change one, code reads and sets Char1.body.bellyWidth; a plain model takes the belly and bust shape ones, a live character every one.',
  // (Joshua, 2026-12-02: her baby's kicks and her hand to them, as in Galaxy Defenders)
  'Her baby\'s kicks: the builder\'s body as a plain 3D model with 🫀 Live body on shows them on her belly from about 40 % while she is pregnant (self.kicks: how many now, 0-3). The event babyKick ("When her baby kicks") rings as one begins. ✋ Her hand goes to a kick by itself and she sometimes looks down at it: self.kickMood = "relaxed" (every kick), "balanced" (half), "busy" (30 %) or "auto" (by what she is doing); self.kickTouch = false stops it; self.handsOnBelly is 0-2. The live body runs only while the game plays (the editor\'s preview stays still): the Look tab\'s Live body is where she starts, and the block ccbsLiveBody or self.liveBody = true / false turns it on or off (off lets it go at once). It is heavy (at most 1 on a phone, 2 on a computer): turn it on for the scene that needs it.',
  '🦴 Any rigged 3D model has a bone editor and animator (its card\'s 🦴 Bones…): its clips and poses are kept by rig layout and play by name like the model\'s own -- playAnim (a clip named Walk replaces Walk), holdPose / self.pose = "Name" ("" lets go), playOver(name) for a clip kept to some bones over the rest (a wave over a walk). Events: animEnd also fires for a 3D clip made to play once; animMarker (param: the marker name) when a clip passes a marker (Footstep, Hit); self.markersHit lists them this frame.',
].join('\n');

const MODE_TEXT: Record<AiMode, string> = {
  ask: 'MODE ASK: answer the maker\'s question in "say" (and "plan" if steps help). No ops, no mechanics: nothing in the game changes.',
  teach: 'MODE TEACH: teach the maker to do it by hand. "plan": the steps, one action each, naming the editor\'s places (see EDITOR PLACES) and the exact events, blocks and settings to pick; "say": a short summary. No ops: the maker does it.',
  plan: 'MODE PLAN: a plan in words. "plan": the steps, each one thing to make or change (name the nodes, events, blocks, behaviours); "say": a line on the approach. No ops.',
  build: 'MODE BUILD: make what is asked. "ops": the changes, in order (add "mechanics" only if one is worth keeping); "say": in a sentence or two, what it will do and how to try it. Make what is asked, no more; keep the game\'s own names and style.',
  debug: 'MODE DEBUG: below are the checker\'s issues and the code of the event the maker is looking at. Find what is wrong; "say": what was wrong, in plain words; "ops": the fixes. If nothing is wrong, say so and send no ops.',
  review: 'MODE REVIEW: look the whole game over and say what could be better: what is missing to make it a game, what might not work, what would be more fun, what would run slowly on a phone. "say": the overall view; "plan": the suggestions, best first. No ops.',
};

/** The reference that goes with a mode: what an answer that changes things needs, or only what explaining needs. */
function referenceFor(mode: AiMode | 'merge', places: PromptInput['places']): string {
  const parts: string[] = [];
  if (mode === 'merge' || changesIn(mode as AiMode)) parts.push(opsReference(), MECHANIC_FORMAT);
  parts.push(eventsReference(), blocksReference(), behavioursReference());
  if (mode === 'teach' || mode === 'merge') {
    parts.push(`EDITOR PLACES:\n${places?.length ? places.map((x) => `${x.title}: ${x.where}`).join('\n') : PLACES}`);
  }
  return parts.join('\n\n');
}

/** 📝 The instructions for a mode: what PocketForge is, the answer's shape, the mode, the reference. Redacted. */
export function systemPrompt(mode: AiMode, places?: PromptInput['places']): string {
  return redact([ABOUT, MODE_TEXT[mode] ?? MODE_TEXT.ask, referenceFor(mode, places)].join('\n\n'));
}

// ------------------------------------------------------------
// The game as it is now
// ------------------------------------------------------------
/** Text at most `most` letters (a cut one ends with …). */
function clip(s: string, most: number): string { return s.length > most ? `${s.slice(0, most - 1)}…` : s; }
/** A value, shown short (code a little longer): words in quotes, a list as JSON. */
function shown(v: unknown, most = VALUE_LIMIT): string {
  if (typeof v === 'string') { const q = JSON.stringify(v); return q.length > most ? `${q.slice(0, most - 2)}…"` : q; }
  return clip(Array.isArray(v) ? JSON.stringify(v) : String(v), most);
}
/** A block as data: addScore(amount=1). */
function blockText(a: Action): string {
  const args = Object.entries(a.args ?? {}).map(([k, v]) => `${k}=${shown(v, a.block === 'code' ? BLOCK_CODE_LIMIT : VALUE_LIMIT)}`).join(', ');
  return `${a.off ? '⏸' : ''}${a.block}(${args})`;
}
/** An event's reference, as an op names it. */
function eventRefText(ev: EventDef): string {
  return JSON.stringify(ev.param !== undefined && ev.param !== '' ? { type: ev.type, param: ev.param } : { type: ev.type });
}
/** A rule's words. */
function rulesText(r: WinLoseRules): string {
  const one = (x: WinLoseRules['win'][number]) => `${x.off ? '⏸' : ''}${x.kind}${x.who ? ` who=${x.who}` : ''}${x.what ? ` what=${x.what}` : ''}${x.name ? ` name=${x.name}` : ''}${x.value !== undefined ? ` ${x.value}` : ''}${x.below ? ' (below)' : ''}`;
  return `win${r.winAll ? ' (all)' : ''}: ${r.win.map(one).join(', ') || 'none'} · lose: ${r.lose.map(one).join(', ') || 'none'}`;
}
/** A variable list's words. */
function varsText(vars: { name: string; value: unknown; saved?: boolean; random?: unknown }[]): string {
  return vars.map((v) => `${v.name} = ${shown(v.value)}${v.saved ? ' (saved)' : ''}${v.random ? ' (random)' : ''}`).join(', ');
}

/** One node, as text. */
function nodeText(o: ObjectDef, p: Project, readBack: PromptInput['readBack']): string {
  const s = o.sprite ?? ({} as ObjectDef['sprite']);
  const look = s.shape === 'emoji' ? `${s.emoji ?? ''} emoji` : s.shape === 'image' ? 'a picture' : s.shape === 'sheet' ? 'a sprite sheet' : s.shape === 'model' ? 'a 3D model' : `${s.shape ?? 'box'} ${s.color ?? ''}`;
  const flags = [o.playable && '🎮 playable', o.gui && '📌 on the screen', o.persistent && '🔁 persistent', o.solidTiles && '🧱 solid tiles', o.layer ? `layer ${o.layer}` : '', o.parent ? `child of ${p.objects.find((x) => x.id === o.parent)?.name ?? o.parent}` : ''].filter(Boolean).join(' · ');
  const out = [`• ${o.name} (id ${o.id}): ${look.trim()} ${s.w ?? '?'}×${s.h ?? '?'}${flags ? ` · ${flags}` : ''}`];
  if (o.vars?.length) out.push(`  vars: ${varsText(o.vars)}`);
  if (o.behaviours?.length) out.push(`  behaviours: ${o.behaviours.map((b) => `${b.off ? '⏸' : ''}${b.id}${b.settings && Object.keys(b.settings).length ? ` ${clip(JSON.stringify(b.settings), 200)}` : ''}`).join('; ')}`);
  if (o.mechanics?.length) out.push(`  mechanics: ${o.mechanics.map((m) => `${m.mechanic} v${m.version}${m.linked ? ' linked' : ' copied'} use=${m.id}${Object.keys(m.params ?? {}).length ? ` ${JSON.stringify(m.params)}` : ''}`).join('; ')}`);
  o.events.forEach((ev) => {
    const blocks = ev.actions.map(blockText).join('; ');
    const tags = [ev.off && 'off', ev.group && `group ${ev.group}`, ev.from && `from mechanic ${ev.from.mechanic}`].filter(Boolean).join(', ');
    out.push(`  ⚡ ${eventRefText(ev)} ${eventTitle(ev).replace(/^\S+\s/, '')}${tags ? ` (${tags})` : ''}: ${blocks || '(no blocks)'}`);
    if (readBack) {
      let said = '';
      try { said = readBack(ev, o, p); } catch { /* (a sentence it can't make: the blocks say it) */ }
      if (said) out.push(`     reads: ${clip(said, SAID_LIMIT)}`);
    }
  });
  return out.join('\n');
}

/** The rooms as the project keeps them (read only: an older project's one scene is its first room). */
function roomsIn(p: Project): Room[] {
  return p.rooms?.length ? p.rooms : [{ id: 'room-1', name: 'Room 1', scene: p.scene ?? [] }];
}

/**
 * 🎮 The game as it is now, compactly: its settings, actions, variables, tables, sounds, rules, rooms (with their copies'
 * IDs), and each node. Cut at `limit` characters -- and the cut said, so a cut game isn't taken for the whole of it.
 * Redacted.
 */
export function gameSummary(p: Project, opts: { readBack?: PromptInput['readBack']; here?: Here; limit?: number } = {}): string {
  const limit = opts.limit ?? GAME_LIMIT;
  const st = p.settings ?? ({} as Project['settings']);
  const head: string[] = [];
  const bits = [`${st.width}×${st.height}`, `background ${st.background}`, st.showScore ? `score shown${st.scoreLabel ? ` ("${st.scoreLabel}")` : ''}` : 'score hidden', st.lives ? `lives ${st.lives}` : '', st.showHealth ? `health bar (most ${st.healthMax ?? 100})` : '', st.fit ? `fit ${st.fit}` : ''].filter(Boolean);
  head.push(`GAME "${p.name}": ${bits.join(' · ')}`);
  if (st.actions?.length) head.push(`🎮 actions: ${st.actions.map((a) => `${a.name} (${[...(a.keys ?? []), ...(a.ui ?? []).map((u) => `UI ${u}`), a.tap ? 'tap' : ''].filter(Boolean).join(', ')})`).join('; ')}`);
  if (p.globals?.length) head.push(`🌐 game variables: ${varsText(p.globals)}`);
  if (p.tables?.length) head.push(`🎲 random tables: ${p.tables.map((t) => `${t.name} (${t.rows.map((r) => `${r.value} ${r.weight}`).join(', ')})`).join('; ')}`);
  const sounds = (p.assets ?? []).filter((a) => String(a.mime).startsWith('audio/')).map((a) => a.name);
  if (sounds.length) head.push(`🔊 sounds: ${sounds.join(', ')}`);
  const images = (p.assets ?? []).filter((a) => String(a.mime).startsWith('image/')).map((a) => a.name);
  if (images.length) head.push(`🖼 pictures: ${images.join(', ')}`);
  if (p.mechanics?.length) head.push(`🧩 mechanics kept in the game: ${p.mechanics.map((m) => `${m.id} v${m.version} (${m.name})`).join(', ')}`);
  if (p.rules) head.push(`🏁 the game's win & lose: ${rulesText(p.rules)}`);
  const names = new Map(p.objects.map((o) => [o.id, o.name] as const));
  for (const r of roomsIn(p)) {
    const copies = r.scene.map((i) => `${i.name ?? names.get(i.objectId) ?? '?'}@${Math.round(i.x)},${Math.round(i.y)}`);
    const shownCopies = copies.slice(0, 40);
    head.push(`🚪 room "${r.name}"${r.width ? ` ${r.width}×${r.height}` : ''}: ${shownCopies.join(', ') || 'empty'}${copies.length > shownCopies.length ? ` … and ${copies.length - shownCopies.length} more copies` : ''}${r.rules ? ` · own rules: ${rulesText(r.rules)}` : ''}`);
  }

  const out = [...head, `NODES (${p.objects.length}):`];
  let size = out.join('\n').length;
  let left = 0;
  for (const o of p.objects) {
    const t = nodeText(o, p, opts.readBack);
    if (size + t.length + 1 > limit) { left++; continue; }
    out.push(t);
    size += t.length + 1;
  }
  if (left) out.push(`[… ${left} more node${left === 1 ? '' : 's'} not shown: the game is bigger than one message holds. Don't assume what they hold.]`);
  const h = opts.here;
  if (h && (h.node || h.event || h.room)) {
    const node = h.node ? names.get(h.node) ?? h.node : '';
    const room = h.room ? roomsIn(p).find((r) => r.id === h.room)?.name ?? h.room : '';
    out.push(`THE MAKER IS LOOKING AT: ${[node && `node ${node}`, h.event && `event ${JSON.stringify(h.event)}`, room && `room "${room}"`].filter(Boolean).join(' · ')}`);
  }
  return redact(out.join('\n'));
}

/** 🩺 The checker's issues, a line each. */
function issuesText(issues: Issue[]): string {
  const some = issues.slice(0, ISSUES_MOST);
  return [
    `CHECKER SAYS (${issues.length} issue${issues.length === 1 ? '' : 's'}):`,
    ...some.map((i) => `- ${i.level}: ${i.text}${i.where?.node ? ` [node ${i.where.node}${i.where.event !== undefined ? `, event ${i.where.event}` : ''}${i.where.block !== undefined ? `, block ${i.where.block}` : ''}]` : ''}`),
    ...(issues.length > some.length ? [`[… ${issues.length - some.length} more not shown]`] : []),
  ].join('\n');
}

/** The code of the event `here` names (DEBUG, when no code is given). */
function codeHere(p: Project, here?: Here): string {
  if (!here?.node || !here.event) return '';
  const o = p.objects.find((x) => x.id === here.node);
  const got = o ? findEvent(o, here.event) : null;
  if (!got) return '';
  try { return eventToCode(got.ev); } catch { return ''; }
}

/** Text cut to `most` letters, the cut said. */
function cut(s: string, most: number): string {
  return s.length > most ? `${s.slice(0, most)}\n[… cut at ${most} characters]` : s;
}

/** The request, as it goes out. */
function requestText(request: string): string {
  return `THE REQUEST:\n${cut(String(request ?? '').trim(), REQUEST_LIMIT)}`;
}

/** The message: the game, the issues and code (DEBUG), the request. Redacted. */
function userText(input: PromptInput): string {
  const parts = [gameSummary(input.project, { readBack: input.readBack, here: input.here })];
  if (input.issues?.length && (input.mode === 'debug' || input.mode === 'review')) parts.push(issuesText(input.issues));
  if (input.mode === 'debug') {
    const code = input.code ?? codeHere(input.project, input.here);
    parts.push(code ? `THE EVENT'S CODE (what its blocks make):\n${cut(code, CODE_LIMIT)}` : 'THE EVENT\'S CODE: (none given)');
  }
  parts.push(requestText(input.request));
  parts.push(`Answer with the JSON object only: ${ANSWER_SHAPE}`);
  return redact(parts.join('\n\n'));
}

/** 📝 The prompt for a request in a mode. */
export function buildPrompt(input: PromptInput): Prompt {
  return { system: systemPrompt(input.mode, input.places), user: userText(input) };
}

/**
 * 🔁 Asked again, once: the answer before, and why it was refused -- to be fixed and sent whole. Redacted (the
 * answer before was too, as it came in).
 */
export function retryPrompt(base: Prompt, problem: string, reply: string): Prompt {
  return {
    system: base.system,
    user: redact(`${base.user}\n\nYOUR ANSWER BEFORE:\n${cut(reply, REPLY_LIMIT)}\n\nIT WAS REFUSED, AND NOTHING WAS CHANGED: ${problem}\nAnswer again: the whole JSON object, fixed. If it can't be done with what is listed, say so in "say" and send no ops.`),
  };
}

// ------------------------------------------------------------
// 🤝 Both providers together: each plans, one merges
// ------------------------------------------------------------
/** Step 1: a planner's prompt (each provider plans the same request independently, in words). */
export function plannerPrompt(input: PromptInput): Prompt {
  const system = redact([
    ABOUT,
    `You are one of two planners, working independently. ${MODE_TEXT[input.mode] ?? ''}`,
    'For now only PLAN: "say" the approach in a line, "plan" the steps -- concrete (the nodes, events, blocks, behaviours, values), and what could go wrong. No ops and no mechanics yet: another step turns the merged plan into the answer.',
    referenceFor(input.mode === 'teach' ? 'teach' : 'plan', input.places),
  ].join('\n\n'));
  return { system, user: userText(input) };
}

/** Step 2: the merger's prompt -- both plans, to be merged into the one answer, in the request's own mode. */
export function mergePrompt(input: PromptInput, plans: { by: string; plan: string | null }[]): Prompt {
  const system = redact([
    ABOUT,
    'Two assistants planned the same request independently. Merge their plans into ONE answer: take the better call wherever they disagree, and correct anything either got wrong.',
    MODE_TEXT[input.mode] ?? MODE_TEXT.ask,
    referenceFor(changesIn(input.mode) ? 'merge' : input.mode, input.places),
  ].join('\n\n'));
  const theirs = plans.map((x) => `${x.by.toUpperCase()}'S PLAN:\n${x.plan ? cut(x.plan, REPLY_LIMIT) : '(it failed: none)'}`).join('\n\n');
  return { system, user: redact(`${userText(input)}\n\n${theirs}`) };
}
