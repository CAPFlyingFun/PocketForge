// blocks.ts
// ------------------------------------------------------------
// The drag-and-drop block library + event types.
//
// KEY IDEA: every block is a tiny piece of real JavaScript.
// `toCode()` turns the block (with the values you typed) into code.
// The Code tab shows that code, and the "Custom code" block lets you
// write your own. Blocks and code are the same thing underneath.
//
// Inside block code you can use:
//   self   – this instance (self.x, self.y, self.hspeed, self.vars.hp ...)
//   game   – the game (game.score, game.width, game.spawn("Bug", x, y) ...)
//   other  – the thing you touched (only in "When touching" events)
//   random(min, max), dt (seconds since last frame)
// ------------------------------------------------------------
import { BODY_CONTROL_LIST, GROUP_NAMES, PLAIN_CONTROL_KEYS } from './ccbsControls';
import { PARTICLE_CHOICES } from './particles';
import type { Action, EventDef } from './types';
import { POINT_BLOCKS } from './pointBlocks';
import { SHELL_BLOCKS } from './shell/blocks';
import { allHairChoices, beardChoices, eyeChoices, hairColourChoices } from './ccbsLive/liteChoices';
import { gmlScriptToJs } from './gml/script';

/** What kind of box a block parameter shows in the editor. */
export type ParamKind =
  | 'expr'   // a number or a code expression like  random(1,5)  or  self.x
  | 'text'   // plain text (becomes a quoted string)
  | 'object' // dropdown of your objects
  | 'color'  // color picker
  | 'anim'   // dropdown of this object's sheet animations
  | 'code'   // big multi-line code box
  | 'choice'  // a dropdown of fixed options (ParamDef.options)
  | 'outfit' // a dropdown of the Character Builder's outfits
  | 'room'   // a dropdown of the game's rooms
  | 'story'  // a dropdown of the game's stories
  | 'sound'  // a dropdown of the game's sounds (Game tab › 🔊 Sounds)
  | 'path'   // a dropdown of the room's paths
  | 'tile'   // a dropdown of the game's tiles
  | 'shape'  // a shape: a name (Game tab › 🧩 Shapes, or a starter) or its text "XX/X." -- typed, with the names offered
  | 'table'; // a dropdown of the game's random tables (Game tab › 🎲 Random tables)

export interface ParamDef {
  key: string;
  label: string;
  kind: ParamKind;
  default: string | number;
  /** For kind 'choice': the options (value, label). */
  options?: [string, string][];
  /** For kind 'object': what leaving it blank means (shown in its dropdown and on the block). */
  blank?: string;
}

export interface BlockDef {
  id: string;
  category: Category;
  /** Short name shown on the block. Use {key} to place a value inline in the summary. */
  label: string;
  params: ParamDef[];
  /** Turns the block into JavaScript. `a` = the values you typed. */
  toCode: (a: Record<string, string>) => string;
}

export type Category = 'Move' | 'Physics' | 'Battle' | 'Objects' | 'Score' | 'Variables' | 'Lists' | 'Items' | 'Progress' | 'Shapes' | 'Grids' | 'Looks' | 'Draw' | 'Character' | 'Bug' | 'Animate' | 'Logic' | 'Sound' | 'Camera' | 'Game' | 'Code';

/** Colors for each category, so blocks are easy to tell apart at a glance. */
export const CATEGORY_COLORS: Record<Category, string> = {
  Move: '#3d7eff',
  Physics: '#1f9fd0',
  Battle: '#c2452d',
  Objects: '#d9822b',
  Score: '#2fae66',
  Variables: '#e2a03f',
  Character: '#d8608c',
  Lists: '#d4a017',
  Items: '#c2577a',
  Progress: '#14a39a',
  Shapes: '#2a9d8f',
  Grids: '#3d7ea6',
  Looks: '#9b59d0',
  Draw: '#7a6ff0',
  Bug: '#b5651d',
  Animate: '#c0569e',
  Logic: '#c9a227',
  Sound: '#e0567a',
  Camera: '#3aa6a0',
  Game: '#5b6577',
  Code: '#20a4b8',
};

// Helpers so typed values become safe JavaScript.
/** An expression: if empty, use a fallback. (Expressions are YOUR code, so they go in as-is.) */
/** An expression as typed; a phone's curly quotes (“ ” ‘ ’) made straight, or the code can't run. */
const ex = (v: string | undefined, fallback = '0') => (v === undefined || String(v).trim() === '' ? fallback : String(v).replace(/[\u201c\u201d\u201e\u201f]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'"));
/** A text value becomes a proper "quoted string". */
const str = (v: string | undefined) => JSON.stringify(v ?? '');
/**
 * 🔢 Whose variable a block sets: me (left empty), other, 🌐 global, a node's copies (Ship: every one), one copy
 * (nearest('Ship'), Player_Ship1), or a list of nodes. names.ts
 */
const OF: ParamDef = { key: 'of', label: 'Whose (me, other, global, Ship, nearest(\'Ship\'), an ID)', kind: 'expr', default: '', blank: 'me' };
/** 🎮 Who a control block means: me (left empty), or code (other, Ship, Player_Ship1), or the next / previous one. */
function controlTarget(t: string | undefined): string {
  const v = ex(t, '').trim();
  if (!v || v === 'me' || v === 'self') return 'self';
  if (v === 'next' || v === 'previous') return `'${v}'`;
  return v;
}
function varTo(of: string | undefined, name: string | undefined, value: string, add: boolean): string {
  const who = ex(of, '').trim();
  const n = str(name);
  const at = (vars: string) => `${vars}[${n}] = ${add ? `(${vars}[${n}] ?? 0) + ${value}` : value};`;
  if (!who || who === 'self' || who === 'me') return at('self.vars');
  if (who === 'global' || who === 'game') return at('game.vars');
  return `game.setVarOn(${who}, ${n}, ${value}, ${add});`;
}
/** Whose variable "remember the highest / lowest" keeps: me (blank), the game's, or another's (code). */
function keepWho(of: string | undefined): string {
  const who = ex(of, '').trim();
  if (!who || who === 'self' || who === 'me') return 'self';
  if (who === 'global' || who === 'game') return "'global'";
  return who;
}
/** Which character a Character block changes: blank = this object; an object's name = every one of it. */
/** 🎬 How a room is gone into: '' = the room's own (Room menu › Transition). */
/** Alarms 0 to 9 (GameMaker's ten). */
const ALARMS: [string, string][] = Array.from({ length: 10 }, (_, i) => [String(i), `Alarm ${i}`]);
const HOW: ParamDef = { key: 'how', label: 'Transition', kind: 'choice', default: '', options: [['', 'the room’s own'], ['fade', 'Fade'], ['wipe', 'Wipe'], ['iris', 'Circle (iris)'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['crossfade', 'Crossfade'], ['cut', 'Cut (instant)']] };
const how = (a: Record<string, string>) => (a.how ? str(a.how) : '');
const WHO: ParamDef = { key: 'who', label: 'Which character', kind: 'object', default: '', blank: 'self' };
/** A Character Builder body control: every one of its Body tab's, by group, with its unit and range. */
const BODY_CONTROL_PARAM: ParamDef = {
  key: 'control', label: 'Body control', kind: 'choice', default: 'bellyWidth',
  options: BODY_CONTROL_LIST.map((c) => [c.key, `${GROUP_NAMES[c.group]} · ${c.label} (${c.min} to ${c.max}${c.unit === 'cm' ? ' cm' : c.unit})${PLAIN_CONTROL_KEYS.includes(c.key) ? '' : ' · live only'}`] as [string, string]),
};
const onWho = (a: Record<string, string>, call: string) => (a.who ? `for (const o of game.all(${str(a.who)})) o.${call};` : `self.${call};`);

/** 🎯 a smooth (lerp) % as the aim's 4th argument: nothing when off, so older blocks make the code they did. */
/** 🕹 Which joystick a block reads: the left one (game.joy) or the right one (game.joy2). */
const STICK: ParamDef = { key: 'stick', label: 'Which joystick', kind: 'choice', default: 'left', options: [['left', 'left (the left of the screen; arrow keys / WASD)'], ['right', 'right (the right of the screen; I J K L)']] };
/** 🕹 Which way the stick moves it: as on the screen ("headless", up is up), or turned to where it faces (up = ahead, left/right = a sidestep). */
const FRAME: ParamDef = { key: 'frame', label: 'Up on the stick is', kind: 'choice', default: '', options: [['', '🕹 the joystick’s own setting (up the screen, if it has none)'], ['screen', '📱 up the screen (headless: like a drone)'], ['room', '🗺 the room’s north (whatever the camera does)'], ['facing', '🔺 where it faces (left/right sidestep)']] };
/** 🧭 What up on the stick means, as code (nothing: the joystick's own setting). */
const frameArg = (a: Record<string, unknown>) => (a.frame === 'facing' ? ', true' : a.frame === 'screen' ? ', false' : a.frame === 'room' ? ", 'room'" : '');
const stickOf = (a: Record<string, unknown>) => `'${a.stick === 'right' ? 'right' : 'left'}'`;
const smoothArg = (v: unknown) => { const n = Number(v); return v === undefined || v === '' || n === 0 ? '' : Number.isFinite(n) ? `, ${n / 100}` : `, (${String(v)}) / 100`; };

/** A text with {name}s in it becomes a `template` that puts each variable's value there ({score}: the score). */
/**
 * A text with {name}s put in as it runs: a number rounded to 2 places, a list joined -- as a UI text's are ("Lap
 * 17.999999999999986s" was drawn: found playtesting) -- and {global.lap}, {Player.hp} worked out too (it was drawn as
 * written).
 */
const textTemplate = (t: unknown) => '`' + String(t ?? '').replace(/[`\\]/g, '\\$&').replace(/\$\{/g, '\\${').replace(/\{([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\}/g, (_, n: string) => (n === 'score' ? '${Math.floor(game.score)}'
  : n.includes('.') ? '${game.said((() => { try { return ' + n + '; } catch { return \'\'; } })())}'
    : '${game.said(typeof ' + n + " === 'undefined' ? '' : " + n + ')}')) + '`';
/** 📌 Where a drawn thing goes: over me, at x/y, or pinned to a corner or edge of the screen (x/y in from it). */
const WHERE_PARAMS: ParamDef[] = [
  { key: 'where', label: 'Where', kind: 'choice', default: 'over', options: [['over', 'over me (x / y: moved by)'], ['at', 'at x / y'], ['pin', '📌 pinned to the screen (x / y: in from the edge)']] },
  { key: 'pin', label: 'Pinned to (📌)', kind: 'choice', default: 'tl', options: [['tl', '↖ top left'], ['tc', '↑ top middle'], ['tr', '↗ top right'], ['ml', '← middle left'], ['mc', '• middle'], ['mr', '→ middle right'], ['bl', '↙ bottom left'], ['bc', '↓ bottom middle'], ['br', '↘ bottom right']] },
  { key: 'x', label: 'x', kind: 'expr', default: 0 }, { key: 'y', label: 'y', kind: 'expr', default: 0 },
];
/** The code for a place (`W` × `H` its size): [lines before, x, y]. */
const placeOf = (a: Record<string, any>, W: string, H: string): [string, string, string] =>
  a.where === 'at' ? ['', ex(a.x), ex(a.y)]
    : a.where === 'pin' ? [`const __at = draw.anchor(${str(a.pin || 'tl')}, ${ex(a.x)}, ${ex(a.y)}, ${W}, ${H}); `, '__at.x', '__at.y']
      : ['', `self.x + (self.w - (${W})) / 2 + (${ex(a.x)})`, `self.y - (${H}) - 6 + (${ex(a.y)})`];
/** Blank stays out (undefined), a colour or text goes in quoted. */
const opt = (v: unknown) => (v === undefined || String(v).trim() === '' ? 'undefined' : str(String(v)));

/** 📏 the units the convert block offers (units.ts knows them all) */
const UNIT_OPTIONS: [string, string][] = [
  ['ft', 'feet (ft)'], ['m', 'metres (m)'], ['in', 'inches (in)'], ['cm', 'centimetres (cm)'], ['yd', 'yards (yd)'], ['mi', 'miles (mi)'], ['km', 'kilometres (km)'],
  ['mph', 'miles per hour (mph)'], ['kph', 'km per hour (kph)'], ['mps', 'metres per second'],
  ['F', 'degrees Fahrenheit (°F)'], ['C', 'degrees Celsius (°C)'],
  ['lb', 'pounds (lb)'], ['kg', 'kilograms (kg)'], ['oz', 'ounces (oz)'], ['g', 'grams (g)'],
  ['gal', 'gallons (gal)'], ['L', 'litres (L)'], ['floz', 'fluid ounces'], ['ml', 'millilitres (ml)'],
];
export const BLOCKS: BlockDef[] = [
  // ---------------- Move ----------------
  {
    id: 'setSpeed', category: 'Move', label: 'Set speed  →{h}  ↓{v}',
    params: [
      { key: 'h', label: 'Right speed', kind: 'expr', default: 2 },
      { key: 'v', label: 'Down speed', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.hspeed = ${ex(a.h)};\nself.vspeed = ${ex(a.v)};`,
  },
  {
    id: 'moveBy', category: 'Move', label: 'Move by  x{dx}  y{dy}',
    params: [
      { key: 'dx', label: 'X', kind: 'expr', default: 0 },
      { key: 'dy', label: 'Y', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.x += ${ex(a.dx)};\nself.y += ${ex(a.dy)};`,
  },
  {
    id: 'jumpTo', category: 'Move', label: 'Jump to  x{x}  y{y}',
    params: [
      { key: 'x', label: 'X', kind: 'expr', default: 100 },
      { key: 'y', label: 'Y', kind: 'expr', default: 100 },
    ],
    toCode: (a) => `self.x = ${ex(a.x)};\nself.y = ${ex(a.y)};`,
  },
  {
    id: 'jumpRandom', category: 'Move', label: 'Jump to a random spot',
    params: [],
    toCode: () => `self.x = random(0, game.width - self.w);\nself.y = random(0, game.height - self.h);`,
  },
  {
    id: 'joystick', category: 'Move', label: 'Move with the {stick} joystick  speed {speed}',
    params: [{ key: 'speed', label: 'Speed', kind: 'expr', default: 4 }, STICK, FRAME],
    toCode: (a) => `// the joystick's push, -1 to 1 (on-screen joystick or arrow keys)${a.frame === 'facing' ? ', turned to where it faces' : ''}\nconst j = self.stickMove(${stickOf(a)}${frameArg(a)});\nself.x += j.x * ${ex(a.speed)} * dt * 60;\nself.y += j.y * ${ex(a.speed)} * dt * 60;`,
  },
  {
    id: 'joySpeed', category: 'Move', label: 'Walk with joystick  speed {speed} ({how})',
    params: [
      { key: 'speed', label: 'Speed', kind: 'expr', default: 3 },
      { key: 'how', label: 'Which ways', kind: 'choice', default: 'all', options: [['all', 'all ways (top-down, 3D)'], ['side', 'left & right only (platformer)']] },
      STICK, FRAME,
    ],
    // (sets its speed, so walls and solid tiles stop it -- the other joystick block moves it straight through)
    toCode: (a) => `const j = self.stickMove(${stickOf(a)}${frameArg(a)});\nself.hspeed = j.x * ${ex(a.speed, '3')};${a.how === 'side' ? '' : `
self.vspeed = j.y * ${ex(a.speed, '3')};`}`,
  },
  {
    id: 'jump2d', category: 'Move', label: 'Jump {power} (if standing on a solid tile)',
    params: [{ key: 'power', label: 'How hard (speed up)', kind: 'expr', default: 10 }],
    toCode: (a) => `if (self.onGround) self.vspeed = -(${ex(a.power, '10')});`,
  },
  {
    id: 'followFinger', category: 'Move', label: 'Follow finger  speed {speed}',
    params: [{ key: 'speed', label: 'Speed', kind: 'expr', default: 5 }],
    toCode: (a) =>
      `if (game.pointer.down) {\n  self.moveToward(game.pointer.x, game.pointer.y, ${ex(a.speed)} * dt * 60);\n}`,
  },
  {
    id: 'moveTowardObject', category: 'Move', label: 'Move toward {object}  speed {speed}',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'speed', label: 'Speed', kind: 'expr', default: 2 },
    ],
    toCode: (a) =>
      `const target = game.nearest(${str(a.object)}, self);\nif (target) self.moveToward(target.cx, target.cy, ${ex(a.speed)} * dt * 60);`,
  },
  // ---- GameMaker-style direction / speed / angle ----
  {
    id: 'setDirSpeed', category: 'Move', label: 'Set direction {dir}°  speed {speed}',
    params: [
      { key: 'dir', label: 'Direction (0=right, 90=up)', kind: 'expr', default: 0 },
      { key: 'speed', label: 'Speed', kind: 'expr', default: 3 },
    ],
    toCode: (a) => `self.direction = ${ex(a.dir)};\nself.speed = ${ex(a.speed, '3')};`,
  },
  {
    id: 'turnBy', category: 'Move', label: 'Turn direction by {deg}°',
    params: [{ key: 'deg', label: 'Degrees (+ = left)', kind: 'expr', default: 15 }],
    toCode: (a) => `self.direction += ${ex(a.deg, '15')};`,
  },
  {
    id: 'pointToObject', category: 'Move', label: 'Point direction at {object}',
    params: [{ key: 'object', label: 'Object', kind: 'object', default: '' }],
    toCode: (a) => `const target = game.nearest(${str(a.object)}, self);\nif (target) self.direction = self.directionTo(target.cx, target.cy);`,
  },
  {
    id: 'pointToFinger', category: 'Move', label: 'Point direction at finger (turn {turn}° a frame)',
    params: [
      { key: 'turn', label: 'Turn speed (° a frame; 0 = at once)', kind: 'expr', default: 0 },
      { key: 'smooth', label: 'Smooth (lerp %: each frame closes this much of the gap; 0 = off)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `if (game.pointer.down) self.turnDirToward(self.directionTo(game.pointer.x, game.pointer.y), ${ex(a.turn, '0')}, ${ex(a.smooth, '0')} / 100);`,
  },
  {
    id: 'angleFromDir', category: 'Looks', label: 'Face moving direction (angle = direction)',
    params: [],
    // Uses REAL movement, so it also works with joystick, Move by, Follow finger, etc.
    toCode: () => `// like GameMaker: image_angle = direction\n// (also works for joystick / Move by movement)\nconst moving = self.movingDirection();\nif (moving !== null) self.angle = moving;`,
  },
  {
    id: 'angleFromDirUpright', category: 'Looks', label: 'Face moving direction (stay upright)',
    params: [],
    // Same as above, but side-view art (like 🐜) gets mirrored instead of going upside down.
    toCode: () => `const moving = self.movingDirection();\nif (moving !== null) {\n  self.angle = moving;\n  // pointing more left than right compared to the art? mirror it so it stays upright\n  const turn = moving - self.artFacing;\n  self.flipY = Math.cos(turn * Math.PI / 180) < -0.01;\n}`,
  },
  {
    id: 'flipToMove', category: 'Looks', label: 'Flip left/right to face movement (no rotating)',
    params: [],
    // Like GameMaker image_xscale = sign(hspeed): just mirrors, never rotates.
    toCode: () => `const moving = self.movingDirection();\nif (moving !== null) {\n  const goingLeft = Math.cos(moving * Math.PI / 180) < -0.01;\n  const goingRight = Math.cos(moving * Math.PI / 180) > 0.01;\n  const artFacesLeft = Math.cos(self.artFacing * Math.PI / 180) < 0;\n  if (goingLeft || goingRight) self.flipX = goingLeft !== artFacesLeft;\n}`,
  },
  {
    id: 'dirFromAngle', category: 'Move', label: 'Move where it faces (direction = angle)',
    params: [{ key: 'speed', label: 'Speed (blank = keep)', kind: 'expr', default: '' }],
    toCode: (a) => `// like GameMaker: direction = image_angle\nself.direction = self.angle;${String(a.speed ?? '').trim() ? `\nself.speed = ${a.speed};` : ''}`,
  },
  {
    // 🚀 Asteroids-style: the joystick pushes it, and it glides on (a little friction slows it; 0: never)
    id: 'thrustJoystick', category: 'Move', label: '🚀 Thrust with joystick {power} (glide, friction {friction})',
    params: [
      { key: 'power', label: 'Push (how hard the joystick pushes)', kind: 'expr', default: 0.15 },
      { key: 'friction', label: 'Friction (0 = glides forever, 0.02 = slows gently, 0.1 = stops fast)', kind: 'expr', default: 0.01 },
      { key: 'max', label: 'Top speed', kind: 'expr', default: 6 },
      STICK, FRAME,
    ],
    toCode: (a) => `// push by the joystick (or arrow keys), keep gliding, slow by the friction\nconst j = self.stickMove(${stickOf(a)}${frameArg(a)});\nself.hspeed += j.x * ${ex(a.power, '0.15')} * dt * 60;\nself.vspeed += j.y * ${ex(a.power, '0.15')} * dt * 60;\nconst keep = Math.pow(1 - ${ex(a.friction, '0')}, dt * 60);\nself.hspeed *= keep; self.vspeed *= keep;\nconst sp = Math.hypot(self.hspeed, self.vspeed), most = ${ex(a.max, '6')};\nif (sp > most) { self.hspeed *= most / sp; self.vspeed *= most / sp; }`,
  },
  {
    id: 'ifNear', category: 'Logic', label: 'Only continue if a {object} is within {px} px',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'px', label: 'Within (pixels, middle to middle)', kind: 'expr', default: 200 },
    ],
    toCode: (a) => `if (!(self.distanceTo(${str(a.object)}) <= ${ex(a.px, '200')})) return; // stop here`,
  },
  {
    id: 'faceJoystick', category: 'Looks', label: 'Face the {stick} joystick (turn {turn}° a frame)',
    params: [
      { key: 'turn', label: 'Turn speed (° a frame; 0 = at once)', kind: 'expr', default: 0 },
      STICK,
      { key: 'smooth', label: 'Smooth (lerp %: each frame closes this much of the gap; 0 = off)', kind: 'expr', default: 0 },
      { ...FRAME, options: [FRAME.options![0], FRAME.options![1], FRAME.options![2], ['facing', '🔺 the node’s front (riding on something: its front; on its own: left / right turn it)']] },
    ],
    toCode: (a) => `// turn its picture the way the stick points (0 a frame: at once)\nself.faceStick(${stickOf(a)}, ${ex(a.turn, '0')}, ${ex(a.smooth, '0')} / 100${frameArg(a)});`,
  },
  {
    id: 'sendMessage', category: 'Game', label: '📨 Send message {message} to {to}',
    params: [
      { key: 'message', label: 'Message', kind: 'text', default: 'hit' },
      { key: 'to', label: 'To (a node: every copy; blank: everything)', kind: 'object', default: '' },
    ],
    toCode: (a) => `// 📨 every copy it's sent to runs its "When it gets message" events (now)\ngame.send(${str(a.message || 'hit')}${a.to ? `, ${str(a.to)}` : ''});`,
  },
  {
    id: 'moveWithFinger', category: 'Move', label: '✋ Move with the finger{snap}',
    params: [{ key: 'snap', label: 'How', kind: 'choice', default: '', options: [['', ' (smoothly, as it moves)'], [' cell by cell', ' cell by cell (snapped to the grid, under the finger)']] }],
    toCode: (a) => a.snap
      ? `// ✋ dragged: onto the grid cell under the finger (use it in "While this is dragged")\n{ const s = (game.roomTiles && game.roomTiles.size) || 40; self.x = Math.floor(game.drag.x / s) * s + (s - self.w) / 2; self.y = Math.floor(game.drag.y / s) * s + (s - self.h) / 2; }`
      : `// ✋ moves as the finger does (use it in "While this is dragged")\nself.x += game.drag.dx; self.y += game.drag.dy;`,
  },
  {
    id: 'pathTo', category: 'Move', label: '🧭 Find a way to {target} round the solid tiles, speed {speed} ({ways})',
    params: [
      { key: 'target', label: 'To (a node: the nearest)', kind: 'object', default: '' },
      { key: 'speed', label: 'Speed (px a frame)', kind: 'expr', default: 2 },
      { key: 'ways', label: 'Moves', kind: 'choice', default: '8', options: [['8', '8 ways (diagonals too)'], ['4', '4 ways (up, down, left, right)']] },
    ],
    toCode: (a) => `// 🧭 along the cheapest way through the room's tiles (solid ones are walls; a tile's cost makes it dearer)\nself.pathTo(${str(a.target || 'Player')}, ${ex(a.speed, '2')}, ${a.ways !== '4'});`,
  },
  {
    id: 'tankDrive', category: 'Move', label: '🛡 Tank drive with the {stick} joystick, speed {speed}, turning {turn}° a frame ({mode})',
    params: [
      STICK,
      { key: 'speed', label: 'Speed (px a frame)', kind: 'expr', default: 2 },
      { key: 'turn', label: 'Turning (degrees a frame)', kind: 'expr', default: 3 },
      { key: 'mode', label: 'Controls', kind: 'choice', default: 'auto', options: [['auto', 'auto (by the joystick’s 🧭 up: its front → tank controls; screen / room → point where to go; tank controls with a Node-up camera)'], ['point', 'point where to go (it turns, then drives)'], ['tank', 'tank controls (up / down drive, left / right turn on the spot)']] },
    ],
    toCode: (a) => `self.tankDrive(${stickOf(a)}, ${ex(a.speed, '2')}, ${ex(a.turn, '3')}, ${str(a.mode || 'auto')});`,
  },
  {
    // 🚗 classic Asteroids / a car / a tank: left-right TURN it, up pushes it ahead, down backs up
    id: 'steerJoystick', category: 'Move', label: '🚗 Steer with the {stick} joystick: turn {turn}° a frame, push {power}',
    params: [
      { key: 'turn', label: 'Turn speed (° a frame at a full push left or right)', kind: 'expr', default: 4 },
      { key: 'power', label: 'Push ahead (how hard up pushes)', kind: 'expr', default: 0.15 },
      STICK,
      { key: 'friction', label: 'Friction (0 = glides forever, 0.02 = slows gently, 0.1 = stops fast)', kind: 'expr', default: 0.02 },
      { key: 'max', label: 'Top speed', kind: 'expr', default: 6 },
      { key: 'reverse', label: 'Down on the stick', kind: 'choice', default: 'yes', options: [['yes', 'backs it up'], ['no', 'does nothing (no reverse, like Asteroids)']] },
    ],
    toCode: (a) => `// left / right turn it, up pushes it the way it faces, and it glides on\nself.steer(${stickOf(a)}, ${ex(a.turn, '4')}, ${ex(a.power, '0.15')}, ${ex(a.friction, '0.02')}, ${ex(a.max, '6')}, ${a.reverse !== 'no'});`,
  },
  {
    id: 'setAngle', category: 'Looks', label: 'Set angle {deg}°',
    params: [{ key: 'deg', label: 'Angle (0=right, 90=up)', kind: 'expr', default: 0 }],
    toCode: (a) => `self.angle = ${ex(a.deg)};`,
  },
  {
    id: 'rotateBy', category: 'Looks', label: 'Rotate image by {deg}°',
    params: [{ key: 'deg', label: 'Degrees (+ = left)', kind: 'expr', default: 5 }],
    toCode: (a) => `self.angle += ${ex(a.deg, '5')};`,
  },
  {
    id: 'gravity', category: 'Move', label: 'Set gravity {g}',
    params: [{ key: 'g', label: 'Gravity', kind: 'expr', default: 0.4 }],
    toCode: (a) => `self.gravity = ${ex(a.g)};`,
  },
  {
    id: 'bounceEdges', category: 'Move', label: 'Bounce off screen edges',
    params: [],
    toCode: () =>
      `if (self.x < 0 || self.x + self.w > game.width) self.hspeed *= -1;\nif (self.y < 0 || self.y + self.h > game.height) self.vspeed *= -1;\nself.keepInside();`,
  },
  {
    id: 'wrapEdges', category: 'Move', label: 'Wrap around screen edges',
    params: [],
    toCode: () =>
      `if (self.x > game.width) self.x = -self.w;\nif (self.x + self.w < 0) self.x = game.width;\nif (self.y > game.height) self.y = -self.h;\nif (self.y + self.h < 0) self.y = game.height;`,
  },
  {
    id: 'keepInside', category: 'Move', label: 'Stay inside the screen',
    params: [],
    toCode: () => `self.keepInside();`,
  },

  // ---------------- Objects ----------------
  {
    id: 'spawn', category: 'Objects', label: 'Create {object} at x{x} y{y}',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'x', label: 'X', kind: 'expr', default: 'self.x' },
      { key: 'y', label: 'Y', kind: 'expr', default: 'self.y' },
    ],
    toCode: (a) => `game.spawn(${str(a.object)}, ${ex(a.x, 'self.x')}, ${ex(a.y, 'self.y')});`,
  },
  {
    id: 'spawnRandom', category: 'Objects', label: 'Create {object} at a random spot',
    params: [{ key: 'object', label: 'Object', kind: 'object', default: '' }],
    toCode: (a) => `game.spawn(${str(a.object)}, random(0, game.width - 40), random(0, game.height - 40));`,
  },
  {
    id: 'destroySelf', category: 'Objects', label: 'Destroy this',
    params: [],
    toCode: () => `self.destroy();`,
  },
  {
    id: 'destroyOther', category: 'Objects', label: 'Destroy the thing touched',
    params: [],
    toCode: () => `// "other" only exists inside a "When touching" event\nif (other) other.destroy();`,
  },

  // ---------------- Score / variables ----------------
  {
    id: 'addScore', category: 'Score', label: 'Add {amount} to score',
    params: [{ key: 'amount', label: 'Amount', kind: 'expr', default: 1 }],
    toCode: (a) => `game.score += ${ex(a.amount, '1')};`,
  },
  {
    id: 'setScore', category: 'Score', label: 'Set score to {value}',
    params: [{ key: 'value', label: 'Value', kind: 'expr', default: 0 }],
    toCode: (a) => `game.score = ${ex(a.value)};`,
  },
  {
    id: 'setVar', category: 'Variables', label: 'Set {name} of {of} to {value}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'hp' },
      OF,
      { key: 'value', label: 'Value', kind: 'expr', default: 3 },
    ],
    toCode: (a) => varTo(a.of, a.name, ex(a.value), false),
  },
  {
    id: 'addVar', category: 'Variables', label: 'Add {amount} to {name} of {of}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'hp' },
      OF,
      { key: 'amount', label: 'Amount', kind: 'expr', default: -1 },
    ],
    toCode: (a) => varTo(a.of, a.name, ex(a.amount, '1'), true),
  },

  // ---------------- Variables ----------------
  // (an object's own variables start at the values in its Object tab › Variables; the game's in the Game tab)
  {
    id: 'setVarRandom', category: 'Variables', label: 'Set {name} to a random number {min} to {max}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'hp' },
      { key: 'min', label: 'Min', kind: 'expr', default: 1 },
      { key: 'max', label: 'Max', kind: 'expr', default: 6 },
      { key: 'whole', label: 'Numbers', kind: 'choice', default: 'whole', options: [['whole', 'Whole numbers (1, 2, 3)'], ['any', 'Any (2.47…)']] },
    ],
    toCode: (a) => `self.vars[${str(a.name)}] = ${a.whole === 'any' ? 'random' : 'irandom'}(${ex(a.min)}, ${ex(a.max, '1')});`,
  },
  {
    id: 'setGlobal', category: 'Variables', label: 'Set 🌐 global {name} to {value}',
    params: [
      { key: 'name', label: 'Game variable', kind: 'text', default: 'level' },
      { key: 'value', label: 'Value', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `game.vars[${str(a.name)}] = ${ex(a.value)};`,
  },
  {
    id: 'addGlobal', category: 'Variables', label: 'Add {amount} to 🌐 global {name}',
    params: [
      { key: 'name', label: 'Game variable', kind: 'text', default: 'level' },
      { key: 'amount', label: 'Amount', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `game.vars[${str(a.name)}] = (game.vars[${str(a.name)}] ?? 0) + ${ex(a.amount, '1')};`,
  },
  {
    id: 'clampVar', category: 'Variables', label: 'Keep {name} between {min} and {max}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'Belly' },
      { key: 'min', label: 'Lowest', kind: 'expr', default: 0 },
      { key: 'max', label: 'Highest', kind: 'expr', default: 200 },
    ],
    toCode: (a) => `self.vars[${str(a.name)}] = Math.min(${ex(a.max, '0')}, Math.max(${ex(a.min, '0')}, Number(self.vars[${str(a.name)}] ?? 0)));`,
  },
  {
    // 🏔 (Joshua, 2026-12-14: a belly that holds its biggest size while coins are spent, and grows again only once they pass the old high)
    id: 'keepHighest', category: 'Variables', label: '🏔 Remember the highest {name} of {of}: {value}',
    params: [
      { key: 'name', label: 'Variable that keeps the highest', kind: 'text', default: 'best' },
      OF,
      { key: 'value', label: 'Value to compare (it only counts if it beats what is kept)', kind: 'expr', default: 'game.vars.score' },
    ],
    toCode: (a) => `game.keepPeak(${keepWho(a.of)}, ${str(a.name)}, ${ex(a.value, '0')}, true);`,
  },
  {
    id: 'keepLowest', category: 'Variables', label: '🕳 Remember the lowest {name} of {of}: {value}',
    params: [
      { key: 'name', label: 'Variable that keeps the lowest', kind: 'text', default: 'fastest' },
      OF,
      { key: 'value', label: 'Value to compare (it only counts if it beats what is kept)', kind: 'expr', default: 'game.vars.time' },
    ],
    toCode: (a) => `game.keepPeak(${keepWho(a.of)}, ${str(a.name)}, ${ex(a.value, '0')}, false);`,
  },
  {
    id: 'setVarOf', category: 'Variables', label: 'Set {name} of every {object} to {value}',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'name', label: 'Its variable', kind: 'text', default: 'speed' },
      { key: 'value', label: 'Value', kind: 'expr', default: 3 },
    ],
    toCode: (a) => `game.setVarOf(${str(a.object)}, ${str(a.name)}, ${ex(a.value)});`,
  },
  {
    id: 'ifCompare', category: 'Logic', label: 'Only continue if {what} {op} {value}',
    params: [
      { key: 'what', label: 'This (a variable, or code)', kind: 'expr', default: 'self.vars.hp' },
      { key: 'op', label: 'Is', kind: 'choice', default: '<=', options: [['<=', '≤'], ['<', '<'], ['==', '='], ['!=', '≠'], ['>=', '≥'], ['>', '>']] },
      { key: 'value', label: 'Value', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `if (!((${ex(a.what)}) ${['<=', '<', '==', '!=', '>=', '>'].includes(a.op) ? a.op : '<='} (${ex(a.value)}))) return; // stop here`,
  },

  // ---------------- Looks ----------------
  {
    id: 'setColor', category: 'Looks', label: 'Set color {color}',
    params: [{ key: 'color', label: 'Color', kind: 'color', default: '#ff5555' }],
    toCode: (a) => `self.color = ${str(a.color)};`,
  },
  {
    id: 'setSize', category: 'Looks', label: 'Set size  w{w}  h{h}',
    params: [
      { key: 'w', label: 'Width', kind: 'expr', default: 40 },
      { key: 'h', label: 'Height', kind: 'expr', default: 40 },
    ],
    toCode: (a) => `self.w = ${ex(a.w, '40')};\nself.h = ${ex(a.h, '40')};`,
  },
  {
    id: 'setEmoji', category: 'Looks', label: 'Show emoji {emoji}',
    params: [{ key: 'emoji', label: 'Emoji', kind: 'text', default: '⭐' }],
    toCode: (a) => `self.emoji = ${str(a.emoji)};`,
  },
  {
    id: 'flash', category: 'Looks', label: 'Flash for {seconds}s',
    params: [{ key: 'seconds', label: 'Seconds', kind: 'expr', default: 0.3 }],
    toCode: (a) => `self.flash(${ex(a.seconds, '0.3')});`,
  },

  {
    id: 'setLayer', category: 'Looks', label: 'Move to layer {layer}',
    params: [{ key: 'layer', label: 'Layer (higher = on top)', kind: 'expr', default: 1 }],
    toCode: (a) => `self.layer = ${ex(a.layer)};`,
  },

  // ---------------- Character (a live Character Builder character) ----------------
  {
    id: 'ccbsOutfit', category: 'Character', label: '{who}: wear outfit {outfit}',
    params: [WHO, { key: 'outfit', label: 'Outfit', kind: 'outfit', default: 'her own' }],
    toCode: (a) => onWho(a, `wearOutfit(${str(a.outfit)})`),
  },
  {
    id: 'ccbsBelly', category: 'Character', label: '{who}: set belly to {percent}%',
    params: [WHO, { key: 'percent', label: 'Belly % (0-200)', kind: 'expr', default: 100 }],
    toCode: (a) => onWho(a, `setBelly(${ex(a.percent, '0')})`),
  },
  {
    id: 'ccbsBellyAdd', category: 'Character', label: '{who}: grow belly by {amount}%',
    params: [WHO, { key: 'amount', label: 'Grow by % (minus shrinks)', kind: 'expr', default: 1 }],
    toCode: (a) => onWho(a, `addBelly(${ex(a.amount, '1')})`),
  },
  {
    id: 'ccbsBust', category: 'Character', label: '{who}: set bust size to {size}',
    params: [WHO, { key: 'size', label: 'Bust size (-100 to 100)', kind: 'expr', default: 0 }],
    toCode: (a) => onWho(a, `setBust(${ex(a.size, '0')})`),
  },
  {
    // (Joshua, 2026-12-02: "we don't have a bust % add/sub" -- her bust grows with her belly by itself as well; this
    // is on top of that, as the bust slider is)
    id: 'ccbsBustAdd', category: 'Character', label: '{who}: grow bust by {amount}',
    params: [WHO, { key: 'amount', label: 'Grow by (minus shrinks; size runs -100 to 100)', kind: 'expr', default: 1 }],
    toCode: (a) => onWho(a, `addBust(${ex(a.amount, '1')})`),
  },
  {
    // (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters": every control of
    // the builder's Body tab, in its own unit -- src/ccbsControls.ts)
    id: 'ccbsBodySet', category: 'Character', label: '{who}: set body {control} to {value}',
    params: [WHO, BODY_CONTROL_PARAM, { key: 'value', label: 'To (in its unit)', kind: 'expr', default: 0 }],
    toCode: (a) => onWho(a, `setBodyControl(${JSON.stringify(String(a.control ?? 'bellyWidth'))}, ${ex(a.value, '0')})`),
  },
  {
    id: 'ccbsBodyAdd', category: 'Character', label: '{who}: change body {control} by {amount}',
    params: [WHO, BODY_CONTROL_PARAM, { key: 'amount', label: 'By (minus takes away)', kind: 'expr', default: 1 }],
    toCode: (a) => onWho(a, `addBodyControl(${JSON.stringify(String(a.control ?? 'bellyWidth'))}, ${ex(a.amount, '1')})`),
  },
  {
    id: 'ccbsPregnant', category: 'Character', label: '{who}: pregnant {on}',
    params: [WHO, { key: 'on', label: 'Pregnant', kind: 'choice', default: 'on', options: [['on', 'On'], ['off', 'Off']] }],
    toCode: (a) => onWho(a, `setPregnant(${a.on === 'off' ? 'false' : 'true'})`),
  },
  {
    // 🫀 (Joshua, 2026-12-02: "live in game only… and needs to be code-able"): her live body for this copy, while the game
    // plays -- the Look tab's Live body is where she starts
    id: 'ccbsLiveBody', category: 'Character', label: '{who}: 🫀 live body {on}',
    params: [WHO, { key: 'on', label: 'Live body', kind: 'choice', default: 'on', options: [['on', 'On'], ['off', 'Off']] }],
    toCode: (a) => onWho(a, `setLiveBody(${a.on === 'off' ? 'false' : 'true'})`),
  },
  {
    id: 'ccbsHair', category: 'Character', label: '{who}: set hairstyle to {style}',
    params: [WHO, { key: 'style', label: 'Hairstyle', kind: 'choice', default: 'ponytail', options: allHairChoices() }],
    toCode: (a) => onWho(a, `setHair(${str(a.style)})`),
  },
  {
    id: 'ccbsHairColour', category: 'Character', label: '{who}: set hair colour to {colour}',
    params: [WHO, { key: 'colour', label: 'Hair colour', kind: 'choice', default: '', options: hairColourChoices() }],
    toCode: (a) => onWho(a, `setHairColour(${str(a.colour)})`),
  },
  {
    id: 'ccbsEyes', category: 'Character', label: '{who}: set eye colour to {colour}',
    params: [WHO, { key: 'colour', label: 'Eye colour', kind: 'choice', default: '', options: eyeChoices() }],
    toCode: (a) => onWho(a, `setEyeColour(${str(a.colour)})`),
  },
  {
    id: 'ccbsBeard', category: 'Character', label: '{who}: set facial hair to {style}',
    params: [WHO, { key: 'style', label: 'Facial hair', kind: 'choice', default: 'stubble', options: beardChoices() }],
    toCode: (a) => onWho(a, `setBeard(${str(a.style)})`),
  },

  // ---------------- 🩺 Body stats (body/bodyStats.ts: Galaxy Defenders' human body as numbers) ----------------
  // (Joshua, 2026-12-03: "the body stats linked to both models ... as values a game can read") -- what a game does to a
  // body: it eats, drinks, uses the bathroom, sleeps, is hurt or healed. Its numbers are read as self.vitals.heart...
  {
    id: 'bodyEat', category: 'Character', label: '{who}: 🍽️ eat {food} mL',
    params: [WHO, { key: 'food', label: 'Food, mL (a snack 150, a small meal 400, a full meal 700)', kind: 'expr', default: 400 }],
    toCode: (a) => onWho(a, `vitals.eat(${ex(a.food, '400')})`),
  },
  {
    id: 'bodyDrink', category: 'Character', label: '{who}: 💧 drink {water} mL',
    params: [WHO, { key: 'water', label: 'Water, mL (a sip 100, a bottle 500)', kind: 'expr', default: 250 }],
    toCode: (a) => onWho(a, `vitals.drink(${ex(a.water, '250')})`),
  },
  {
    id: 'bodyRelieve', category: 'Character', label: '{who}: 🚽 use the bathroom',
    params: [WHO],
    toCode: (a) => onWho(a, 'vitals.relieve()'),
  },
  {
    id: 'bodySleep', category: 'Character', label: '{who}: 💤 sleep {hours} hours',
    params: [WHO, { key: 'hours', label: 'Game hours (all at once)', kind: 'expr', default: 8 }],
    toCode: (a) => onWho(a, `vitals.sleep(${ex(a.hours, '8')})`),
  },
  {
    id: 'bodyHurt', category: 'Character', label: '{who}: 🩹 body health {how} {amount}',
    params: [WHO, { key: 'how', label: 'Hurt or heal', kind: 'choice', default: 'hurt', options: [['hurt', 'down by (hurt)'], ['heal', 'up by (heal)']] },
      { key: 'amount', label: 'Health (0-100)', kind: 'expr', default: 10 }],
    toCode: (a) => onWho(a, `vitals.${a.how === 'heal' ? 'heal' : 'hurt'}(${ex(a.amount, '10')})`),
  },
  {
    id: 'bodyThreat', category: 'Character', label: '{who}: 👻 danger {amount}',
    params: [WHO, { key: 'amount', label: 'How much danger it’s in, 0 calm to 1 terrifying (its fear follows)', kind: 'expr', default: 0.5 }],
    toCode: (a) => onWho(a, `vitals.threat = ${ex(a.amount, '0.5')}`),
  },
  {
    id: 'humanTopPace', category: 'Character', label: '{who}: 🏃 top pace {pace}',
    params: [WHO, { key: 'pace', label: 'The fastest its 🧍 Human controls build up to', kind: 'choice', default: 'sprint', options: [['walk', '🚶 Walk'], ['jog', '🏃 Jog'], ['run', '🏃‍♀️ Run'], ['sprint', '💨 Sprint']] }],
    toCode: (a) => onWho(a, `human.top = ${str(a.pace ?? 'sprint')}`),
  },

  // ---------------- Animate (sprite sheets, e.g. from 3D models) ----------------
  {
    id: 'playAnim', category: 'Animate', label: 'Play animation {anim}',
    params: [
      { key: 'anim', label: 'Animation', kind: 'anim', default: '' },
      { key: 'fps', label: 'Speed (fps, blank = normal)', kind: 'expr', default: '' },
    ],
    toCode: (a) => `self.playAnim(${str(a.anim)}${String(a.fps ?? '').trim() ? `, ${a.fps}` : ''});`,
  },
  {
    // 🧍 (Phase 6) a pose held over its animation: the animator's (bone editor), or a person's from the Pose Builder
    id: 'holdPose', category: 'Animate', label: '{who}: 🧍 hold pose {pose}',
    params: [WHO, { key: 'pose', label: 'Pose (blank: let go)', kind: 'anim', default: '' }],
    toCode: (a) => onWho(a, `holdPose(${str(a.pose)})`),
  },
  {
    // 💪 (Phase 6) a clip kept to some bones in the animator, over whatever else plays: a wave over a walk
    id: 'playOver', category: 'Animate', label: '{who}: 💪 play {anim} over the rest',
    params: [WHO, { key: 'anim', label: 'Clip (blank: stop)', kind: 'anim', default: '' }],
    toCode: (a) => onWho(a, `playOver(${str(a.anim)})`),
  },
  {
    id: 'animWhenMoving', category: 'Animate', label: 'Play {moving} when moving, {still} when still',
    params: [
      { key: 'moving', label: 'When moving', kind: 'anim', default: '' },
      { key: 'still', label: 'When still (blank = freeze)', kind: 'anim', default: '' },
    ],
    toCode: (a) =>
      `const moving = self.movingDirection();\nif (moving !== null) self.playAnim(${str(a.moving)});\n` +
      (String(a.still ?? '').trim()
        ? `else self.playAnim(${str(a.still)});`
        : `else { self.imageSpeed = 0; self.imageIndex = 0; } // freeze on the first frame`),
  },
  {
    id: 'setFrame', category: 'Animate', label: 'Show frame {index} (stop animating)',
    params: [{ key: 'index', label: 'Frame (0 = first)', kind: 'expr', default: 0 }],
    toCode: (a) => `self.imageSpeed = 0;\nself.imageIndex = ${ex(a.index)};`,
  },
  {
    id: 'animSpeed', category: 'Animate', label: 'Animation speed {fps} fps',
    params: [{ key: 'fps', label: 'Frames per second', kind: 'expr', default: 10 }],
    toCode: (a) => `self.imageSpeed = ${ex(a.fps, '10')} / 60;`,
  },

  // ---------------- Logic ----------------
  // These are "gate" blocks: if the check fails, the blocks BELOW them in this event are skipped.
  // IF ... (ELSE ...) END IF: the blocks between them run only when it's true (indented under it).
  {
    id: 'ifThen', category: 'Logic', label: 'If {what} {op} {value}',
    params: [
      { key: 'what', label: 'This (a variable, score, or code)', kind: 'expr', default: 'score' },
      { key: 'op', label: 'Is', kind: 'choice', default: '>=', options: [['<=', '≤'], ['<', '<'], ['==', '='], ['!=', '≠'], ['>=', '≥'], ['>', '>']] },
      { key: 'value', label: 'Value', kind: 'expr', default: 10 },
    ],
    toCode: (a) => `if ((${ex(a.what)}) ${['<=', '<', '==', '!=', '>=', '>'].includes(a.op) ? a.op : '>'} (${ex(a.value)})) {`,
  },
  {
    // 🔎 ② the nearest (or farthest, or a random) one, and whether it's close enough: the blocks inside can act on
    // THAT ONE as "the thing touched" (other)
    id: 'ifNearThen', category: 'Logic', label: 'If the {which} {object} is within {px} px of {from}',
    params: [
      { key: 'which', label: 'Which one', kind: 'choice', default: 'nearest', options: [['nearest', 'nearest'], ['farthest', 'farthest'], ['random', 'random one (kept until it’s gone)']] },
      { key: 'object', label: 'Node (or several: ⋯ Several…)', kind: 'object', default: '' },
      { key: 'px', label: 'Within (px, middle to middle)', kind: 'expr', default: 250 },
      { key: 'from', label: 'Of (who it’s measured from)', kind: 'object', default: '', blank: 'me' },
    ],
    toCode: (a) => { const p = ifParts('ifNearThen', a, 0); return `${p.pre}if (${p.cond}) {`; },
  },
  {
    // 📏 ① the distance between two things -- me, the nearest Rock, the finger, a point -- against a number
    id: 'ifDistThen', category: 'Logic', label: 'If the distance from {from} to {to} is {cmp} {px} px',
    params: [
      { key: 'from', label: 'From', kind: 'expr', default: 'self' },
      { key: 'to', label: 'To', kind: 'expr', default: '' },
      { key: 'cmp', label: 'Is', kind: 'choice', default: '<', options: [['<', 'less than'], ['>', 'more than']] },
      { key: 'px', label: 'Pixels', kind: 'expr', default: 250 },
    ],
    toCode: (a) => { const p = ifParts('ifDistThen', a, 0); return `${p.pre}if (${p.cond}) {`; },
  },
  {
    id: 'elseThen', category: 'Logic', label: 'Else (otherwise)',
    params: [],
    toCode: () => '} else {',
  },
  {
    id: 'endIf', category: 'Logic', label: 'End if',
    params: [],
    toCode: () => '}',
  },
  // ---- ⏰ alarms (GameMaker's alarm[0..9]): "When alarm N rings" runs once when it's up ----
  {
    id: 'setAlarm', category: 'Logic', label: 'Set alarm {n} to {seconds} s',
    params: [
      { key: 'n', label: 'Alarm', kind: 'choice', default: '0', options: ALARMS },
      { key: 'seconds', label: 'Rings in (s)', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `self.setAlarm(${Number(a.n) || 0}, ${ex(a.seconds, '1')});`,
  },
  {
    id: 'cancelAlarm', category: 'Logic', label: 'Cancel alarm {n}',
    params: [{ key: 'n', label: 'Alarm', kind: 'choice', default: '0', options: ALARMS }],
    toCode: (a) => `self.cancelAlarm(${Number(a.n) || 0});`,
  },
  {
    id: 'ifChance', category: 'Logic', label: 'Only continue {percent}% of the time',
    params: [{ key: 'percent', label: 'Percent', kind: 'expr', default: 50 }],
    toCode: (a) => `if (Math.random() * 100 >= ${ex(a.percent, '50')}) return; // stop here`,
  },
  {
    id: 'ifScore', category: 'Logic', label: 'Only continue if score ≥ {value}',
    params: [{ key: 'value', label: 'Score', kind: 'expr', default: 10 }],
    toCode: (a) => `if (!(game.score >= ${ex(a.value)})) return; // stop here`,
  },
  {
    id: 'ifVar', category: 'Logic', label: 'Only continue if {name} ≤ {value}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'hp' },
      { key: 'value', label: 'Value', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `if (!((self.vars[${str(a.name)}] ?? 0) <= ${ex(a.value)})) return; // stop here`,
  },
  {
    // ⌨ / 🎮 a key or an action, as a gate (keyboard_check in GameMaker)
    id: 'ifKey', category: 'Logic', label: 'Only continue if key {key} is {how}',
    params: [
      { key: 'key', label: 'Key (W, Space, Up, Enter, Shift…)', kind: 'text', default: 'Space' },
      { key: 'how', label: 'Is', kind: 'choice', default: 'held', options: [['held', 'held'], ['pressed', 'just pressed'], ['released', 'just let go'], ['up', 'not held']] },
    ],
    toCode: (a) => { const k = str(a.key || 'Space'); return `if (!(${a.how === 'pressed' ? `game.keyPressed(${k})` : a.how === 'released' ? `game.keyReleased(${k})` : a.how === 'up' ? `!game.keyHeld(${k})` : `game.keyHeld(${k})`})) return; // stop here`; },
  },
  {
    id: 'ifAction', category: 'Logic', label: 'Only continue if action {action} is {how}',
    params: [
      { key: 'action', label: 'Action (Game tab → Actions)', kind: 'text', default: 'Fire' },
      { key: 'how', label: 'Is', kind: 'choice', default: 'held', options: [['held', 'held'], ['pressed', 'just started'], ['released', 'just stopped'], ['up', 'not held']] },
    ],
    toCode: (a) => { const k = str(a.action || 'Fire'); return `if (!(${a.how === 'pressed' ? `game.actionPressed(${k})` : a.how === 'released' ? `game.actionReleased(${k})` : a.how === 'up' ? `!game.action(${k})` : `game.action(${k})`})) return; // stop here`; },
  },
  {
    // 🎮 PLAYER CONTROL (runtime.ts: takeControl): one playable copy at a time gets the player's input
    id: 'takeControl', category: 'Logic', label: '🎮 Take control of {target}',
    params: [{ key: 'target', label: 'Who (me, other, the next / previous playable, a node, an ID)', kind: 'expr', default: '', blank: 'me' }],
    toCode: (a) => `game.takeControl(${controlTarget(a.target)});`,
  },
  {
    id: 'controlStep', category: 'Logic', label: '🎮 Switch control to the {dir} playable',
    params: [{ key: 'dir', label: 'Which', kind: 'choice', default: 'next', options: [['next', 'next'], ['previous', 'previous']] }],
    toCode: (a) => `game.controlStep(${a.dir === 'previous' ? -1 : 1});`,
  },
  {
    id: 'ifControlled', category: 'Logic', label: 'Only continue if {target} {is} controlled by the player',
    params: [
      { key: 'target', label: 'Who (me, other, a node, an ID)', kind: 'expr', default: '', blank: 'me' },
      { key: 'is', label: 'It', kind: 'choice', default: 'is', options: [['is', 'is'], ['not', 'is not']] },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!'}game.gml.is_controlled(${controlTarget(a.target) === 'self' ? 'self' : controlTarget(a.target)})) return; // stop here`,
  },
  {
    id: 'ifCode', category: 'Logic', label: 'Only continue if {condition}',
    params: [{ key: 'condition', label: 'Condition (code)', kind: 'expr', default: 'self.y > 100' }],
    toCode: (a) => `if (!(${ex(a.condition, 'true')})) return; // stop here`,
  },

  // ---------------- Sound ----------------
  {
    id: 'beep', category: 'Sound', label: 'Beep  pitch {pitch}',
    params: [
      { key: 'pitch', label: 'Pitch (Hz)', kind: 'expr', default: 660 },
      { key: 'length', label: 'Length (s)', kind: 'expr', default: 0.1 },
    ],
    toCode: (a) => `game.beep(${ex(a.pitch, '660')}, ${ex(a.length, '0.1')});`,
  },
  // ---- 🛤 paths (the 🛤 Path tool draws them in a room) ----
  {
    id: 'followPath', category: 'Move', label: 'Follow path {path} ({mode})',
    params: [
      { key: 'path', label: 'Path', kind: 'path', default: '' },
      { key: 'speed', label: 'Speed (pixels a frame)', kind: 'expr', default: 2 },
      { key: 'mode', label: 'At its end', kind: 'choice', default: 'once', options: [['once', 'stop'], ['loop', 'go round again'], ['back', 'go back and forth']] },
    ],
    toCode: (a) => `self.followPath(${str(a.path)}, ${ex(a.speed, '2')}, ${str(a.mode || 'once')});`,
  },
  {
    id: 'stopPath', category: 'Move', label: 'Stop following its path',
    params: [],
    toCode: () => 'self.stopPath();',
  },
  // ---- 🧊 3D rooms ----
  {
    id: 'jump3d', category: 'Move', label: 'Jump up {power} (3D room)',
    params: [{ key: 'power', label: 'How hard (speed up)', kind: 'expr', default: 8 }],
    toCode: (a) => `self.jump(${ex(a.power, '8')});`,
  },
  {
    id: 'turnCamera3d', category: 'Camera', label: 'Turn the 3D camera by {deg}°',
    params: [
      { key: 'deg', label: 'Turn by (degrees; minus: the other way)', kind: 'expr', default: 45 },
      { key: 'pitch', label: 'Tilt down to (degrees; blank: as it is)', kind: 'expr', default: '' },
    ],
    toCode: (a) => `game.camera.yaw += ${ex(a.deg, '45')};${String(a.pitch ?? '').trim() ? `
game.camera.pitch = ${a.pitch};` : ''}`,
  },
  {
    id: 'setZ', category: 'Move', label: 'Height off the floor {z} (3D room)',
    params: [{ key: 'z', label: 'Height (room pixels)', kind: 'expr', default: 0 }],
    toCode: (a) => `self.z = ${ex(a.z, '0')};`,
  },
  // ---- 🧱 tiles ----
  {
    id: 'ifOnGround', category: 'Logic', label: 'Only continue if {state}',
    params: [{ key: 'state', label: 'It’s', kind: 'choice', default: 'ground', options: [['ground', 'standing on a solid tile'], ['air', 'in the air'], ['wall', 'against a wall'], ['ceiling', 'under a ceiling']] }],
    toCode: (a) => `if (!(${a.state === 'air' ? '!self.onGround' : a.state === 'wall' ? 'self.onWall' : a.state === 'ceiling' ? 'self.onCeiling' : 'self.onGround'})) return;`,
  },
  {
    id: 'setTile', category: 'Objects', label: 'Set tile {tile} here',
    params: [
      { key: 'tile', label: 'Tile (blank: rub out)', kind: 'tile', default: '' },
      { key: 'where', label: 'Where', kind: 'choice', default: '', options: [['', 'under its middle'], ['finger', 'under the finger'], ['below', 'just under its feet']] },
    ],
    toCode: (a) => `game.setTile(${a.where === 'finger' ? 'game.pointer.x, game.pointer.y' : a.where === 'below' ? 'self.cx, self.y + self.h + 1' : 'self.cx, self.cy'}, ${str(a.tile)});`,
  },
  // ---- ✨ particles ----
  {
    id: 'burst', category: 'Looks', label: 'Burst of {kind}',
    params: [
      { key: 'kind', label: 'Particles', kind: 'choice', default: 'sparks', options: [...PARTICLE_CHOICES, ['emoji', '😀 An emoji (below)']] },
      { key: 'emoji', label: 'Emoji (for "An emoji")', kind: 'text', default: '🌸' },
      { key: 'count', label: 'How many (blank: its own)', kind: 'expr', default: '' },
      { key: 'where', label: 'From', kind: 'choice', default: '', options: [['', 'its middle'], ['other', 'what it touched (in "When touching")'], ['finger', 'the finger']] },
    ],
    toCode: (a) => {
      const kind = a.kind === 'emoji' ? str(a.emoji || '🌸') : str(a.kind || 'sparks');
      const n = a.count === '' || a.count === undefined ? 'undefined' : ex(a.count, 'undefined');
      const at = a.where === 'other' ? '(other ?? self).cx, (other ?? self).cy' : a.where === 'finger' ? 'game.pointer.x, game.pointer.y' : 'self.cx, self.cy';
      return `game.burst(${kind}, ${at}, ${n});`;
    },
  },
  // ---- 🎥 the camera (a room bigger than the screen: Room ⋯ › 📐 Size & camera) ----
  {
    id: 'cameraFollow', category: 'Camera', label: 'Camera follows {who}',
    params: [
      { key: 'who', label: 'Follow', kind: 'object', default: '', blank: 'self' },
      { key: 'smooth', label: 'Smooth (0 snaps, 0.9 drifts)', kind: 'expr', default: 0.85 },
    ],
    toCode: (a) => `game.camera.follow(${a.who ? str(a.who) : 'self'}, ${ex(a.smooth, '0.85')});`,
  },
  {
    id: 'cameraTo', category: 'Camera', label: 'Camera to  x{x}  y{y}',
    params: [
      { key: 'x', label: 'x (its left edge in the room)', kind: 'expr', default: 0 },
      { key: 'y', label: 'y (its top edge)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `game.camera.moveTo(${ex(a.x, '0')}, ${ex(a.y, '0')});`,
  },
  {
    id: 'cameraTurn', category: 'Camera', label: '🧭 Camera: {how}',
    params: [{ key: 'how', label: 'Which way up', kind: 'choice', default: 'toggle', options: [['north', 'North up (the room as it is)'], ['node', 'Node up (turned so what it follows points up)'], ['toggle', 'Switch between them']] }],
    toCode: (a) => (a.how === 'toggle' ? "game.camera.turn = game.camera.turn === 'node' ? 'north' : 'node';" : `game.camera.turn = ${str(a.how === 'node' ? 'node' : 'north')};`),
  },
  {
    id: 'cameraShake', category: 'Camera', label: 'Shake the screen {strength}',
    params: [
      { key: 'strength', label: 'Strength (pixels)', kind: 'expr', default: 8 },
      { key: 'seconds', label: 'For (s)', kind: 'expr', default: 0.4 },
    ],
    toCode: (a) => `game.camera.shake(${ex(a.strength, '8')}, ${ex(a.seconds, '0.4')});`,
  },
  {
    id: 'cameraZoom', category: 'Camera', label: 'Camera zoom {zoom}×',
    params: [{ key: 'zoom', label: 'Zoom (1 the screen; 2 twice as close)', kind: 'expr', default: 1 }],
    toCode: (a) => `game.camera.zoom = ${ex(a.zoom, '1')};`,
  },
  {
    // 🎥 a 3D room's cameras (camera3d.ts; the room's tree › 🎥 Cameras)
    id: 'useCamera3d', category: 'Camera', label: '🎥 Use 3D camera {camera3d}',
    params: [{ key: 'camera3d', label: '3D camera (its name: 🎥 Cameras in the room)', kind: 'text', default: 'Camera 1' }],
    toCode: (a) => `game.camera.use(${str(a.camera3d ?? '')});`,
  },
  // ---- 🔊 sounds and music (Game tab › 🔊 Sounds) ----
  {
    id: 'playSound', category: 'Sound', label: 'Play sound {sound}',
    params: [
      { key: 'sound', label: 'Sound', kind: 'sound', default: '' },
      { key: 'volume', label: 'Volume (%)', kind: 'expr', default: 100 },
      { key: 'pitch', label: 'Pitch (1 = its own, 2 higher)', kind: 'expr', default: 1 },
      { key: 'loop', label: 'Play', kind: 'choice', default: '', options: [['', 'once'], ['loop', 'over and over (until Stop sound)']] },
    ],
    toCode: (a) => `game.${a.loop ? 'loopSound' : 'playSound'}(${str(a.sound)}, ${ex(a.volume, '100')} / 100, ${ex(a.pitch, '1')});`,
  },
  {
    id: 'stopSound', category: 'Sound', label: 'Stop sound {sound}',
    params: [{ key: 'sound', label: 'Sound', kind: 'sound', default: '', blank: 'every sound' }],
    toCode: (a) => (a.sound ? `game.stopSound(${str(a.sound)});` : 'game.stopSound();'),
  },
  {
    id: 'playMusic', category: 'Sound', label: 'Play music {sound}',
    params: [
      { key: 'sound', label: 'Music', kind: 'sound', default: '' },
      { key: 'fade', label: 'Fade in (s)', kind: 'expr', default: 1 },
      { key: 'volume', label: 'Volume (%)', kind: 'expr', default: 100 },
    ],
    toCode: (a) => `game.playMusic(${str(a.sound)}, ${ex(a.fade, '1')}, ${ex(a.volume, '100')} / 100);`,
  },
  {
    id: 'stopMusic', category: 'Sound', label: 'Stop music (fade {fade} s)',
    params: [{ key: 'fade', label: 'Fade out (s)', kind: 'expr', default: 1 }],
    toCode: (a) => `game.stopMusic(${ex(a.fade, '1')});`,
  },
  {
    id: 'setVolume', category: 'Sound', label: 'Set volume {volume}%',
    params: [{ key: 'volume', label: 'Volume (%) of everything', kind: 'expr', default: 100 }],
    toCode: (a) => `game.volume = (${ex(a.volume, '100')}) / 100;`,
  },

  // ---------------- Game ----------------
  {
    id: 'setHud', category: 'Game', label: 'Text at the top: {text}',
    params: [{ key: 'text', label: 'Text ({name} puts a variable in: {score}, {room}, {level}…)', kind: 'text', default: 'Wave {wave}' }],
    // ({name}: a variable, the score or the room's name, as it is when the block runs)
    toCode: (a) => `game.hud = ${filled(a.text)};`,
  },
  {
    // 🌦 (Joshua, 2026-12-14: a free "Get Live Weather", the idea from Ant Scout) -- weather.ts; the reading lands on game variables
    id: 'getWeather', category: 'Game', label: '🌦 Get live weather: {where} {place}',
    params: [
      { key: 'where', label: 'Where', kind: 'choice', default: 'zip', options: [['gps', 'where I am (the device’s GPS)'], ['zip', 'a US ZIP code'], ['city', 'a city name']] },
      { key: 'place', label: 'ZIP code or city (not needed for GPS)', kind: 'text', default: '32501' },
    ],
    toCode: (a) => `game.weatherGet(${str(a.where || 'gps')}, ${str(a.place)});`,
  },
  {
    // 📏 metric or imperial (units.ts; game.units in runtime.ts)
    id: 'unitsUse', category: 'Game', label: '📏 Show numbers in {system} units',
    params: [{ key: 'system', label: 'Units', kind: 'choice', default: 'auto', options: [['auto', '🌍 By the player’s device'], ['metric', 'Metric (°C, kph, m, kg)'], ['imperial', 'Imperial (°F, mph, ft, lb)']] }],
    toCode: (a) => `game.unitsUse(${str(a.system || 'auto')});`,
  },
  {
    id: 'unitsConvert', category: 'Game', label: '📏 Convert {value} from {from} to {to} into {name}',
    params: [
      { key: 'value', label: 'Number', kind: 'expr', default: 100 },
      { key: 'from', label: 'From', kind: 'choice', default: 'ft', options: UNIT_OPTIONS },
      { key: 'to', label: 'To', kind: 'choice', default: 'm', options: UNIT_OPTIONS },
      { key: 'name', label: 'Game variable to put it in', kind: 'text', default: 'converted' },
    ],
    toCode: (a) => `game.unitsConvert(${ex(a.value, '0')}, ${str(a.from || 'ft')}, ${str(a.to || 'm')}, ${str(a.name || 'converted')});`,
  },
  {
    id: 'weatherPretend', category: 'Game', label: '🌦 Pretend the weather is {kind} ({time})',
    params: [
      { key: 'kind', label: 'Weather', kind: 'choice', default: 'rain', options: [['clear', '☀️ Clear'], ['cloudy', '☁️ Cloudy'], ['fog', '🌫️ Fog'], ['rain', '🌧️ Rain'], ['snow', '❄️ Snow'], ['storm', '⛈️ Thunderstorm']] },
      { key: 'time', label: 'Time of day', kind: 'choice', default: 'day', options: [['day', 'Day'], ['night', 'Night']] },
    ],
    toCode: (a) => `game.weatherPretend(${str(a.kind || 'clear')}, ${str(a.time || 'day')});`,
  },
  {
    // 🏆 per-game progress: a count that unlocks milestones in order (game.progress* in runtime.ts)
    id: 'progressAdd', category: 'Game', label: '🏆 Add {n} to progress',
    params: [{ key: 'n', label: 'How much (wins, gems, kills…)', kind: 'expr', default: 1 }],
    toCode: (a) => `game.progressAdd(${ex(a.n, '1')});`,
  },
  {
    id: 'progressMilestones', category: 'Game', label: '🏆 Set milestones {list}',
    params: [{ key: 'list', label: 'Milestones: at:Name, at:Name (e.g. 5:Park map, 15:🎨 Skins)', kind: 'text', default: '5:Park map, 15:Skins' }],
    toCode: (a) => `game.progressMilestones(${str(a.list)});`,
  },
  {
    id: 'progressLevels', category: 'Game', label: '🏆 Levels: first level at {base} xp, each {growth}× bigger',
    params: [
      { key: 'base', label: 'XP for level 2', kind: 'expr', default: 10 },
      { key: 'growth', label: 'Each step is this many times the one before (1 = even)', kind: 'expr', default: 1.5 },
    ],
    toCode: (a) => `game.progressLevels(${ex(a.base, '10')}, ${ex(a.growth, '1.5')});`,
  },
  {
    id: 'progressReset', category: 'Game', label: '🏆 Reset progress',
    params: [],
    toCode: () => `game.progressReset();`,
  },
  {
    // a gate, like "Only continue if": a milestone's id is its name in lower case with dashes ("Park map" = park-map)
    id: 'progressGate', category: 'Logic', label: '🏆 Only continue if {id} is unlocked',
    params: [{ key: 'id', label: 'Milestone id (its name in lower case with dashes: "Park map" = park-map)', kind: 'text', default: 'park-map' }],
    toCode: (a) => `if (!game.progressUnlocked(${str(a.id)})) return; // stop here until it is unlocked`,
  },
  {
    id: 'dayNightStart', category: 'Game', label: '🌗 Start the day & night clock: {hour}:00, {speed} game min per second, sun/moon {glow}',
    params: [
      { key: 'hour', label: 'Start hour (0-23)', kind: 'expr', default: 8 },
      { key: 'speed', label: 'Game minutes per real second', kind: 'expr', default: 2 },
      { key: 'glow', label: 'Sun and moon glow', kind: 'choice', default: 'on', options: [['on', 'on'], ['off', 'off']] },
    ],
    toCode: (a) => `game.dayNightStart(${ex(a.hour, '8')}, ${ex(a.speed, '2')}, ${str(a.glow || 'on')});`,
  },
  {
    id: 'dayNightSet', category: 'Game', label: '🌗 Set the time to {hour}:{minute}',
    params: [
      { key: 'hour', label: 'Hour (0-23)', kind: 'expr', default: 12 },
      { key: 'minute', label: 'Minute', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `game.dayNightSet(${ex(a.hour, '12')}, ${ex(a.minute, '0')});`,
  },
  {
    id: 'dayNightStop', category: 'Game', label: '🌗 Stop the day & night clock',
    params: [],
    toCode: () => `game.dayNightStop();`,
  },
  {
    id: 'weatherLook', category: 'Game', label: '🌈 Weather look: sky {sky}, rain / snow / fog {precip}',
    params: [
      { key: 'sky', label: 'Tint the sky to the weather', kind: 'choice', default: 'on', options: [['on', 'on'], ['off', 'off']] },
      { key: 'precip', label: 'Draw rain, snow, fog and lightning', kind: 'choice', default: 'on', options: [['on', 'on'], ['off', 'off']] },
    ],
    toCode: (a) => `game.weatherLook(${str(a.sky || 'on')}, ${str(a.precip || 'on')});`,
  },
  {
    id: 'message', category: 'Game', label: 'Show message {text}',
    params: [
      { key: 'text', label: 'Text ({name} puts a variable in)', kind: 'text', default: 'Nice!' },
      { key: 'seconds', label: 'Seconds', kind: 'expr', default: 1.5 },
    ],
    toCode: (a) => `game.message(${filled(a.text)}, ${ex(a.seconds, '1.5')});`,
  },
  {
    id: 'gameOver', category: 'Game', label: 'Game over {text}',
    params: [{ key: 'text', label: 'Text', kind: 'text', default: 'Game Over' }],
    toCode: (a) => `game.gameOver(${str(a.text)});`,
  },
  // ---- 🚪 rooms (levels) ----
  {
    id: 'gotoRoom', category: 'Game', label: 'Go to room {room} ({how})',
    params: [{ key: 'room', label: 'Room', kind: 'room', default: '' }, HOW],
    toCode: (a) => `game.gotoRoom(${str(a.room)}${a.how ? ', ' + how(a) : ''});`,
  },
  {
    id: 'nextRoom', category: 'Game', label: 'Next room ({how})',
    params: [HOW],
    toCode: (a) => `game.nextRoom(${how(a)});`,
  },
  {
    id: 'restartRoom', category: 'Game', label: 'Restart this room ({how})',
    params: [HOW],
    toCode: (a) => `game.restartRoom(${how(a)});`,
  },
  {
    id: 'youWin', category: 'Game', label: 'You win {text}',
    params: [{ key: 'text', label: 'Message (then the next room; in the last room, the win screen)', kind: 'text', default: 'You win! 🎉' }],
    toCode: (a) => `game.win(${str(a.text)});`,
  },
  // ---- 💬 stories ----
  {
    id: 'playStory', category: 'Game', label: 'Play story {story}',
    params: [{ key: 'story', label: 'Story (Game tab › Stories)', kind: 'story', default: '' }],
    toCode: (a) => `game.playStory(${str(a.story)});`,
  },
  {
    id: 'say', category: 'Game', label: 'Say {text}',
    params: [
      { key: 'text', label: 'Text', kind: 'text', default: 'Hello!' },
      { key: 'speaker', label: 'Who says it (blank = nobody)', kind: 'text', default: '' },
      { key: 'pause', label: 'Pause the game', kind: 'choice', default: 'yes', options: [['yes', 'Yes (tap to go on)'], ['no', 'No (goes on by itself)']] },
    ],
    toCode: (a) => `game.say(${str(a.text)}, ${str(a.speaker)}, ${a.pause !== 'no'});`,
  },
  {
    id: 'saveGame', category: 'Game', label: 'Save game 💾',
    params: [],
    toCode: () => `game.saveGame();`,
  },
  {
    id: 'eraseSave', category: 'Game', label: 'Erase saved game',
    params: [],
    toCode: () => `game.eraseSave();`,
  },
  {
    id: 'restart', category: 'Game', label: 'Restart game',
    params: [],
    toCode: () => `game.restart();`,
  },

  // ---------------- Code ----------------
  {
    id: 'code', category: 'Code', label: 'Custom code',
    params: [
      { key: 'code', label: 'Code', kind: 'code', default: '// your code here\n' },
      // 🎮 GML: GameMaker Language, read into JavaScript as the game starts (gml/script.ts) -- repeat, with, var,
      // ds_lists, string_ functions… (left out: JavaScript, as every Custom code block before it)
      { key: 'lang', label: 'Written in', kind: 'choice', default: 'js', options: [['js', 'JavaScript'], ['gml', 'GML (GameMaker)']] },
    ],
    // (GML shown, and turned into code, as the JavaScript it runs as; the runtime reads it with the game's own names)
    toCode: (a) => (a.lang === 'gml' ? gmlScriptToJs(String(a.code ?? '')).js : String(a.code ?? '')),
  },

  // ---------- 📋 Lists (a variable holding a list: its own, or the game's) ----------
  {
    id: 'listAdd', category: 'Lists', label: 'Add {value} to list {list}',
    params: [
      { key: 'value', label: 'What (a number, "text" in quotes, or a variable)', kind: 'expr', default: '"🐜"' },
      { key: 'list', label: 'List (a variable’s name)', kind: 'text', default: 'bag' },
      { key: 'where', label: 'Where', kind: 'choice', default: 'end', options: [['end', 'at the end'], ['start', 'at the start']] },
    ],
    toCode: (a) => `game.listOf(${str(a.list || 'list')}, self).${a.where === 'start' ? 'unshift' : 'push'}(${ex(a.value, '0')});`,
  },
  {
    id: 'listRemove', category: 'Lists', label: 'Remove {value} from list {list}',
    params: [
      { key: 'value', label: 'What', kind: 'expr', default: '"🐜"' },
      { key: 'list', label: 'List', kind: 'text', default: 'bag' },
      { key: 'all', label: 'How many', kind: 'choice', default: 'one', options: [['one', 'the first one'], ['all', 'every one']] },
    ],
    toCode: (a) => a.all === 'all'
      ? `const list = game.listOf(${str(a.list || 'list')}, self), v = ${ex(a.value, '0')};\nfor (let i = list.length - 1; i >= 0; i--) if (list[i] == v) list.splice(i, 1);`
      : `const list = game.listOf(${str(a.list || 'list')}, self), i = list.findIndex((x) => x == ${ex(a.value, '0')});\nif (i >= 0) list.splice(i, 1);`,
  },
  {
    id: 'listRemoveAt', category: 'Lists', label: 'Remove item number {n} of list {list}',
    params: [{ key: 'n', label: 'Number (1 the first, -1 the last)', kind: 'expr', default: 1 }, { key: 'list', label: 'List', kind: 'text', default: 'bag' }],
    toCode: (a) => `game.takeFrom(game.listOf(${str(a.list || 'list')}, self), ${ex(a.n, '1')});`,
  },
  {
    id: 'listSetAt', category: 'Lists', label: 'Set item number {n} of list {list} to {value}',
    params: [{ key: 'n', label: 'Number (1 the first)', kind: 'expr', default: 1 }, { key: 'list', label: 'List', kind: 'text', default: 'bag' }, { key: 'value', label: 'To', kind: 'expr', default: '"🐞"' }],
    toCode: (a) => `const list = game.listOf(${str(a.list || 'list')}, self), i = (${ex(a.n, '1')}) - 1;\nif (i >= 0) list[i] = ${ex(a.value, '0')};`,
  },
  {
    id: 'listPick', category: 'Lists', label: 'Pick a random item of {list} → {into}',
    params: [
      { key: 'list', label: 'List', kind: 'text', default: 'bag' },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'picked' },
      { key: 'take', label: 'The list', kind: 'choice', default: 'keep', options: [['keep', 'keeps it'], ['take', 'loses it (take it out)']] },
    ],
    toCode: (a) => `const list = game.listOf(${str(a.list || 'list')}, self);\ngame.setVarNamed(${str(a.into || 'picked')}, ${a.take === 'take' ? 'game.takeFrom(list)' : 'game.pick(list)'}, self);`,
  },
  {
    id: 'listShuffle', category: 'Lists', label: 'Shuffle list {list}',
    params: [{ key: 'list', label: 'List', kind: 'text', default: 'bag' }],
    toCode: (a) => `game.shuffle(game.listOf(${str(a.list || 'list')}, self));`,
  },
  {
    id: 'listSort', category: 'Lists', label: 'Sort list {list} ({order})',
    params: [{ key: 'list', label: 'List', kind: 'text', default: 'bag' }, { key: 'order', label: 'Order', kind: 'choice', default: 'up', options: [['up', 'smallest / A first'], ['down', 'biggest / Z first']] }],
    toCode: (a) => `game.listOf(${str(a.list || 'list')}, self).sort((p, q) => { const r = typeof p === 'number' && typeof q === 'number' ? p - q : String(p) < String(q) ? -1 : String(p) > String(q) ? 1 : 0; return ${a.order === 'down' ? '-r' : 'r'}; });`,
  },
  {
    id: 'listClear', category: 'Lists', label: 'Empty list {list}',
    params: [{ key: 'list', label: 'List', kind: 'text', default: 'bag' }],
    toCode: (a) => `game.listOf(${str(a.list || 'list')}, self).length = 0;`,
  },
  {
    id: 'ifInList', category: 'Lists', label: 'Only continue if {value} {is} in list {list}',
    params: [
      { key: 'value', label: 'What', kind: 'expr', default: '"🐜"' },
      { key: 'is', label: 'It', kind: 'choice', default: 'is', options: [['is', 'is'], ['not', 'isn’t']] },
      { key: 'list', label: 'List', kind: 'text', default: 'bag' },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!'}game.listOf(${str(a.list || 'list')}, self).some((x) => x == ${ex(a.value, '0')})) return;`,
  },
  {
    id: 'forEach', category: 'Lists', label: 'For each item of {list} → {item}',
    params: [{ key: 'list', label: 'List', kind: 'text', default: 'bag' }, { key: 'item', label: 'Each item in (a variable’s name)', kind: 'text', default: 'item' }],
    // (a copy of the list, so blocks inside can change it safely)
    toCode: (a) => `for (const __item of game.listOf(${str(a.list || 'list')}, self).slice()) { game.setVarNamed(${str(a.item || 'item')}, __item, self);`,
  },
  {
    id: 'nextItem', category: 'Lists', label: 'Skip to the next item',
    params: [],
    toCode: () => 'continue;',
  },
  {
    id: 'endForEach', category: 'Lists', label: 'End for each',
    params: [],
    toCode: () => '}',
  },
  // ---------- 🎲 Random tables (Game tab › 🎲 Random tables) ----------
  {
    id: 'tablePick', category: 'Lists', label: '🎲 Pick from {table} → {into}',
    params: [{ key: 'table', label: 'Table', kind: 'table', default: '' }, { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'picked' }],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'picked')}, game.pickFrom(${str(a.table)}), self);`,
  },
  {
    id: 'tablePickToList', category: 'Lists', label: '🎲 Pick from {table} and add to list {list}',
    params: [{ key: 'table', label: 'Table', kind: 'table', default: '' }, { key: 'list', label: 'List', kind: 'text', default: 'bag' }],
    toCode: (a) => `const v = game.pickFrom(${str(a.table)});\nif (v !== undefined) game.listOf(${str(a.list || 'list')}, self).push(v);`,
  },
  {
    id: 'tableSpawn', category: 'Lists', label: '🎲 Make what {table} picks at x {x} y {y}',
    params: [{ key: 'table', label: 'Table (of node names)', kind: 'table', default: '' }, { key: 'x', label: 'x', kind: 'expr', default: 'self.x' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.y' }],
    toCode: (a) => `const name = game.pickFrom(${str(a.table)});\nif (name !== undefined) game.spawn(String(name), ${ex(a.x)}, ${ex(a.y)});`,
  },
  {
    // 🎁 loot (loot.ts): a 🎲 table's name, or a list with chances typed in ("Coin 60, Gem 30, Heart 10")
    id: 'dropLoot', category: 'Items', label: '🎁 Drop loot from {from} ×{count} here',
    params: [
      { key: 'from', label: 'What (a 🎲 random table’s name, or nodes with chances: Coin 60, Gem 30, Heart 10)', kind: 'text', default: 'Coin 60, Gem 30, Heart 10' },
      { key: 'count', label: 'How many picks', kind: 'expr', default: 1 },
      { key: 'scatter', label: 'Scatter (px; 0: on the spot)', kind: 'expr', default: 32 },
    ],
    toCode: (a) => `game.dropLoot(${str(a.from)}, self.cx, self.cy, ${ex(a.count, '1')}, { scatter: ${ex(a.scatter, '32')} });`,
  },
  {
    id: 'tableWeight', category: 'Lists', label: '🎲 Set {table}’s weight of {value} to {weight}',
    params: [{ key: 'table', label: 'Table', kind: 'table', default: '' }, { key: 'value', label: 'Entry', kind: 'text', default: '' }, { key: 'weight', label: 'Weight (0: never)', kind: 'expr', default: 1 }],
    toCode: (a) => `game.setWeight(${str(a.table)}, ${str(a.value)}, ${ex(a.weight, '1')});`,
  },
  // ---------- 🧩 Shapes (a shape is text "XX/X.", so a variable, a list or a random table can hold one) ----------
  {
    id: 'shapeSet', category: 'Shapes', label: 'Set {into} to shape {shape}',
    params: [{ key: 'into', label: 'Variable’s name', kind: 'text', default: 'piece' }, { key: 'shape', label: 'Shape (a name, or X./XX)', kind: 'shape', default: 'L' }],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'piece')}, game.shape(${str(a.shape)}).text, self);`,
  },
  {
    id: 'shapeRandom', category: 'Shapes', label: 'Pick a random shape of {names} → {into}',
    params: [
      { key: 'names', label: 'Shapes (names, a comma between; blank: every one)', kind: 'text', default: '1x1, 1x2, 2x1, small L, L 3x2' },
      { key: 'into', label: 'Variable’s name', kind: 'text', default: 'piece' },
    ],
    toCode: (a) => `const names = ${str(a.names)}.split(',').map((s) => s.trim()).filter(Boolean);
game.setVarNamed(${str(a.into || 'piece')}, game.shape(game.pick(names.length ? names : game.shapeNames)).text, self);`,
  },
  {
    id: 'shapeTurn', category: 'Shapes', label: 'Turn the shape in {var} {dir}',
    params: [{ key: 'var', label: 'Variable’s name', kind: 'text', default: 'piece' }, { key: 'dir', label: 'Which way', kind: 'choice', default: '1', options: [['1', '⟳ clockwise'], ['-1', '⟲ the other way'], ['2', 'half round']] }],
    toCode: (a) => `game.setVarNamed(${str(a.var || 'piece')}, game.turnShape(game.varNamed(${str(a.var || 'piece')}, self), ${Number(a.dir) || 1}).text, self);`,
  },
  {
    id: 'shapeFlip', category: 'Shapes', label: 'Flip the shape in {var} {axis}',
    params: [{ key: 'var', label: 'Variable’s name', kind: 'text', default: 'piece' }, { key: 'axis', label: 'Which way', kind: 'choice', default: 'x', options: [['x', '⇋ left-right'], ['y', '⇵ upside down']] }],
    toCode: (a) => `game.setVarNamed(${str(a.var || 'piece')}, game.flipShape(game.varNamed(${str(a.var || 'piece')}, self), ${str(a.axis === 'y' ? 'y' : 'x')}).text, self);`,
  },
  {
    id: 'ifShapeCells', category: 'Shapes', label: 'Only continue if the shape in {var} has {cmp} {n} cells',
    params: [
      { key: 'var', label: 'Variable’s name', kind: 'text', default: 'piece' },
      { key: 'cmp', label: 'Has', kind: 'choice', default: '>=', options: [['<', 'fewer than'], ['==', 'exactly'], ['>=', 'at least']] },
      { key: 'n', label: 'Cells', kind: 'expr', default: 2 },
    ],
    toCode: (a) => `if (!(game.shape(game.varNamed(${str(a.var || 'piece')}, self)).count ${a.cmp === '<' ? '<' : a.cmp === '==' ? '===' : '>='} ${ex(a.n, '1')})) return;`,
  },
  {
    id: 'drawShape', category: 'Draw', label: 'Shape {shape} at x {x} y {y}, cell {cell}',
    params: [
      { key: 'shape', label: 'Shape (a name, its text, or a variable in { }: {piece})', kind: 'shape', default: '{piece}' },
      { key: 'x', label: 'x', kind: 'expr', default: 'self.x' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.y' },
      { key: 'cell', label: 'Cell size', kind: 'expr', default: 40 }, { key: 'color', label: 'Colour', kind: 'color', default: '#ffcc33' },
    ],
    toCode: (a) => `draw.shape(${shapeArg(a.shape)}, ${ex(a.x)}, ${ex(a.y)}, ${ex(a.cell, '40')}, ${str(a.color || '#ffcc33')});`,
  },
  // ---------- 🔲 Grids (a board is an object with a 🔲 Grid; a piece is any object on one) ----------
  {
    id: 'gridSpawn', category: 'Grids', label: 'Make {object} on {board} {where}, shape {shape}',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'board', label: 'Board (a node with a 🔲 Grid)', kind: 'object', default: '' },
      { key: 'where', label: 'Where', kind: 'choice', default: 'random', options: [['random', 'in a random free spot'], ['first', 'in the first free spot'], ['', 'at the column and row below']] },
      { key: 'shape', label: 'Shape (blank: its own)', kind: 'shape', default: '', blank: 'its own' },
      { key: 'col', label: 'Column (0 the first)', kind: 'expr', default: 0 },
      { key: 'row', label: 'Row (0 the top)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `game.spawnOnGrid(${str(a.object)}, ${str(a.board)}, ${ex(a.col, '0')}, ${ex(a.row, '0')}, ${a.shape ? shapeArg(a.shape) : "''"}, ${str(a.where ?? 'random')});`,
  },
  {
    id: 'gridSpawnFrom', category: 'Grids', label: '🎲 Make what {table} picks on {board} ({where})',
    params: [
      { key: 'table', label: 'Table (of node names)', kind: 'table', default: '' },
      { key: 'board', label: 'Board', kind: 'object', default: '' },
      { key: 'where', label: 'Where', kind: 'choice', default: 'random', options: [['random', 'a random free spot'], ['first', 'the first free spot']] },
      { key: 'full', label: 'When it’s full', kind: 'text', default: 'No room!', blank: 'say nothing' },
    ],
    toCode: (a) => `const name = game.pickFrom(${str(a.table)});
if (name !== undefined && !game.spawnOnGrid(String(name), ${str(a.board)}, 0, 0, '', ${str(a.where === 'first' ? 'first' : 'random')})${a.full ? ` ) game.message(${str(a.full)}, 1.2);` : ') {}'}`,
  },
  {
    id: 'ifGridRoom', category: 'Grids', label: 'Only continue if {board} has room for {shape}',
    params: [{ key: 'board', label: 'Board', kind: 'object', default: '' }, { key: 'shape', label: 'Shape', kind: 'shape', default: '1x1' }],
    toCode: (a) => `if (!game.gridSpot(${str(a.board)}, ${shapeArg(a.shape || '1x1')})) return;`,
  },
  {
    id: 'gridMoveMe', category: 'Grids', label: 'Move me to column {col} row {row} (if I fit)',
    params: [{ key: 'col', label: 'Column', kind: 'expr', default: 0 }, { key: 'row', label: 'Row', kind: 'expr', default: 0 }, { key: 'board', label: 'Board (blank: the one I’m on)', kind: 'object', default: '', blank: 'mine' }],
    toCode: (a) => `self.placeAt(${ex(a.col, '0')}, ${ex(a.row, '0')}${a.board ? `, ${str(a.board)}` : ''});`,
  },
  {
    id: 'gridTurnMe', category: 'Grids', label: 'Turn me on the grid {dir} (if I fit)',
    params: [{ key: 'dir', label: 'Which way', kind: 'choice', default: '1', options: [['1', '⟳ clockwise'], ['-1', '⟲ the other way']] }],
    toCode: (a) => `self.turnOnGrid(${Number(a.dir) || 1});`,
  },
  {
    id: 'gridShapeMe', category: 'Grids', label: 'Make my grid shape {shape} (if it fits)',
    params: [{ key: 'shape', label: 'Shape', kind: 'shape', default: '2x1' }],
    toCode: (a) => `game.reshapePiece(self, ${shapeArg(a.shape || '1x1')});`,
  },
  {
    id: 'gridTakeOff', category: 'Grids', label: 'Take me off the grid',
    params: [],
    toCode: () => `game.takeOffGrid(self);`,
  },
  {
    id: 'gridSetCell', category: 'Grids', label: 'Make cell {col},{row} of {board} {state}',
    params: [
      { key: 'col', label: 'Column', kind: 'expr', default: 'game.cell.col' }, { key: 'row', label: 'Row', kind: 'expr', default: 'game.cell.row' },
      { key: 'board', label: 'Board (blank: me)', kind: 'object', default: '', blank: 'me' },
      { key: 'state', label: 'Make it', kind: 'choice', default: 'open', options: [['open', 'open'], ['locked', 'locked 🔒'], ['none', 'not there']] },
    ],
    toCode: (a) => `game.setCell(${a.board ? str(a.board) : 'self'}, ${ex(a.col, '0')}, ${ex(a.row, '0')}, ${str(a.state || 'open')});`,
  },
  {
    id: 'ifCellIs', category: 'Grids', label: 'Only continue if cell {col},{row} of {board} is {state}',
    params: [
      { key: 'col', label: 'Column', kind: 'expr', default: 'game.cell.col' }, { key: 'row', label: 'Row', kind: 'expr', default: 'game.cell.row' },
      { key: 'board', label: 'Board (blank: me)', kind: 'object', default: '', blank: 'me' },
      { key: 'state', label: 'It is', kind: 'choice', default: 'locked', options: [['open', 'open'], ['locked', 'locked 🔒'], ['none', 'not there'], ['empty', 'open and empty'], ['taken', 'taken by a piece']] },
    ],
    toCode: (a) => {
      const b = a.board ? str(a.board) : 'self', c = ex(a.col, '0'), r = ex(a.row, '0');
      return a.state === 'empty' ? `if (game.cellState(${b}, ${c}, ${r}) !== 'open' || game.pieceAt(${b}, ${c}, ${r})) return;`
        : a.state === 'taken' ? `if (!game.pieceAt(${b}, ${c}, ${r})) return;`
        : `if (game.cellState(${b}, ${c}, ${r}) !== ${str(a.state || 'locked')}) return;`;
    },
  },
  {
    id: 'gridAddArea', category: 'Grids', label: 'Open the area {shape} on {board} at {col},{row}',
    params: [
      { key: 'shape', label: 'Shape of new cells', kind: 'shape', default: '2x1' },
      { key: 'board', label: 'Board (blank: me)', kind: 'object', default: '', blank: 'me' },
      { key: 'col', label: 'Column', kind: 'expr', default: 'game.cell.col' }, { key: 'row', label: 'Row', kind: 'expr', default: 'game.cell.row' },
    ],
    toCode: (a) => `game.addArea(${a.board ? str(a.board) : 'self'}, ${shapeArg(a.shape || '1x1')}, ${ex(a.col, '0')}, ${ex(a.row, '0')});`,
  },
  {
    id: 'forEachTouching', category: 'Grids', label: 'For each piece touching me → other',
    params: [],
    // (inside, "other" is the piece touching -- blocks that act on the other one act on it)
    toCode: () => `for (const __n of self.neighbours) { const other = __n.piece;`,
  },
  // ---------- 🎯 Aim (turrets, towers, archers): the PICTURE turns, and shots fly where it points ----------
  {
    id: 'aimFinger', category: 'Move', label: '🎯 Face the finger (turn {turn}° a frame)',
    params: [
      { key: 'turn', label: 'Turn speed (° a frame; 0 = at once)', kind: 'expr', default: 8 },
      { key: 'when', label: 'When', kind: 'choice', default: 'last', options: [['last', 'always (the last tap / the mouse)'], ['down', 'only while a finger is down']] },
      { key: 'smooth', label: 'Smooth (lerp %: each frame closes this much of the gap; 0 = off)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `${a.when === 'down' ? 'if (game.pointer.down) ' : ''}self.aimAt(game.pointer.x, game.pointer.y, ${ex(a.turn, '0')}${smoothArg(a.smooth)});`,
  },
  // ---------- 🐜 Wander, 🐦 Flock, 🤲 Carry, 🌊 Smooth random ----------
  {
    id: 'wander', category: 'Move', label: '🐜 Wander, speed {speed}, turning up to {turn}° a frame, {stay}',
    params: [
      { key: 'speed', label: 'Speed (px a frame)', kind: 'expr', default: 1 },
      { key: 'turn', label: 'Turning (degrees a frame at most)', kind: 'expr', default: 4 },
      { key: 'stay', label: 'Stays', kind: 'choice', default: 'room', options: [['room', 'in the room (turns back at the edges)'], ['home', 'near home (where it started, or Home below)'], ['free', 'anywhere']] },
      { key: 'radius', label: 'How far from home (px)', kind: 'expr', default: 200 },
      { key: 'home', label: 'Home (a node, an ID, player; empty: where it started)', kind: 'expr', default: '' },
    ],
    toCode: (a) => `self.wander(${ex(a.speed, '1')}, ${ex(a.turn, '4')}, ${str(a.stay || 'room')}, ${ex(a.radius, '200')}${ex(a.home, '').trim() ? `, ${ex(a.home)}` : ''});`,
  },
  {
    id: 'flock', category: 'Move', label: '🐦 Flock with {object} toward {toward}, speed {speed}, apart {spread} px',
    params: [
      { key: 'object', label: 'Flock with (its node, or others)', kind: 'object', default: '', blank: 'my own kind' },
      { key: 'toward', label: 'Toward (a node, an ID, player; empty: just together)', kind: 'expr', default: 'player', blank: 'nowhere: together' },
      { key: 'speed', label: 'Speed (px a frame)', kind: 'expr', default: 2 },
      { key: 'spread', label: 'Keep apart (px)', kind: 'expr', default: 24 },
      { key: 'turn', label: 'Turning (degrees a frame at most)', kind: 'expr', default: 6 },
    ],
    toCode: (a) => `self.flock(${a.object ? str(a.object) : 'self.name'}, ${ex(a.toward, '').trim() || 'null'}, ${ex(a.speed, '2')}, ${ex(a.spread, '24')}, ${ex(a.turn, '6')});`,
  },
  {
    id: 'attachTo', category: 'Objects', label: '🔗 Ride on the nearest {object}, {ox} px ahead, {oy} px to its left, {turns}',
    params: [
      { key: 'object', label: 'On (its nearest copy)', kind: 'object', default: '' },
      { key: 'ox', label: 'Ahead of its middle (px; minus: behind)', kind: 'expr', default: 0 },
      { key: 'oy', label: 'To its left (px; minus: right)', kind: 'expr', default: 0 },
      { key: 'turns', label: 'Turning', kind: 'choice', default: 'follow', options: [['follow', 'following it, until I’m aimed (a turret: back after a while)'], ['own', 'by my own aim only'], ['with', 'always with it (a hat, a rider)']] },
      { key: 'back', label: 'Turning back to it after (seconds since I was last aimed; 0: never)', kind: 'expr', default: 1.5 },
      { key: 'dies', label: 'When it’s destroyed', kind: 'choice', default: 'yes', options: [['yes', 'I’m destroyed too'], ['no', 'I stay (let go)']] },
    ],
    toCode: (a) => `self.attachTo(${str(a.object)}, ${ex(a.ox, '0')}, ${ex(a.oy, '0')}, ${str(a.turns || 'own')}, ${a.dies !== 'no'}, ${ex(a.back, '1.5')});`,
  },
  {
    id: 'lockTurn', category: 'Objects', label: '{how} my turn to what I ride on',
    params: [{ key: 'how', label: 'How', kind: 'choice', default: 'toggle', options: [['lock', '🔐 Lock (always turns with it)'], ['unlock', '🔓 Unlock (aims again)'], ['toggle', '🔐🔓 Switch (lock / unlock)']] }],
    toCode: (a) => `self.lockTurn(${a.how === 'lock' ? 'true' : a.how === 'unlock' ? 'false' : "'toggle'"});`,
  },
  { id: 'detach', category: 'Objects', label: '🔗 Get off what I ride on', params: [], toCode: () => 'self.detach();' },
  {
    id: 'ifReady', category: 'Logic', label: 'Only continue if ⏳ {name} is ready (every {seconds} s)',
    params: [
      { key: 'name', label: 'Cooldown (its name: fire, dash…)', kind: 'text', default: 'fire' },
      { key: 'seconds', label: 'Every (seconds)', kind: 'expr', default: 0.5 },
    ],
    toCode: (a) => `if (!self.ready(${str(a.name || 'fire')}, ${ex(a.seconds, '0.5')})) return; // ⏳ not ready yet`,
  },
  {
    id: 'trail', category: 'Looks', label: '👣 Leave a trail of {mark} every {gap} px, fading in {seconds} s',
    params: [
      { key: 'mark', label: 'Mark (an emoji; empty: tyre tracks)', kind: 'text', default: '', blank: 'tracks' },
      { key: 'gap', label: 'Every (px moved)', kind: 'expr', default: 14 },
      { key: 'seconds', label: 'Fading in (seconds)', kind: 'expr', default: 3 },
      { key: 'size', label: 'Size (px; 0: from mine)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.trail(${str(a.mark ?? '')}, ${ex(a.gap, '14')}, ${ex(a.seconds, '3')}, ${ex(a.size, '0')});`,
  },
  {
    id: 'pickUp', category: 'Objects', label: '🤲 Pick up the nearest {object} within {range} px',
    params: [
      { key: 'object', label: 'What', kind: 'object', default: '' },
      { key: 'range', label: 'Within (px)', kind: 'expr', default: 40 },
      { key: 'ahead', label: 'Carried this far in front (px; empty: at my edge)', kind: 'expr', default: '' },
    ],
    toCode: (a) => `self.pickUp(${str(a.object)}, ${ex(a.range, '40')}${ex(a.ahead, '').trim() ? `, ${ex(a.ahead)}` : ''});`,
  },
  {
    id: 'dropIt', category: 'Objects', label: '🤲 {how} what I carry',
    params: [{ key: 'how', label: 'How', kind: 'choice', default: 'drop', options: [['drop', 'Drop (put it down here)'], ['deliver', 'Deliver (it’s used up: gone)']] }],
    toCode: (a) => (a.how === 'deliver' ? 'self.deliver();' : 'self.drop();'),
  },
  {
    id: 'ifCarrying', category: 'Logic', label: 'Only continue if I {is} carrying {object}',
    params: [
      { key: 'is', label: 'I', kind: 'choice', default: 'is', options: [['is', 'am'], ['not', 'am not']] },
      { key: 'object', label: 'What', kind: 'object', default: '', blank: 'anything' },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!'}self.isCarrying(${a.object ? str(a.object) : ''})) return; // stop here`,
  },
  {
    id: 'setNoise', category: 'Variables', label: '🌊 Set {name} to smooth random {min} to {max}, drifting {speed}',
    params: [
      { key: 'name', label: 'Variable', kind: 'text', default: 'drift' },
      { key: 'min', label: 'Min', kind: 'expr', default: -1 },
      { key: 'max', label: 'Max', kind: 'expr', default: 1 },
      { key: 'speed', label: 'Drifting (1: about once a second; 0.2 slow, 3 quick)', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `self.vars[${str(a.name)}] = self.noise(${ex(a.min, '-1')}, ${ex(a.max, '1')}, ${ex(a.speed, '1')}, ${[...String(a.name ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7)});`,
  },
  {
    id: 'aimNearest', category: 'Move', label: '🎯 Face the {which} {object} (turn {turn}° a frame)',
    params: [
      { key: 'object', label: 'Node (or several: ⋯ Several…)', kind: 'object', default: '' },
      { key: 'which', label: 'Which one', kind: 'choice', default: 'nearest', options: [['nearest', 'nearest'], ['farthest', 'farthest'], ['random', 'a random one (kept until it’s gone)']] },
      { key: 'turn', label: 'Turn speed (° a frame; 0 = at once)', kind: 'expr', default: 6 },
      { key: 'range', label: 'Range in pixels (0 = any distance)', kind: 'expr', default: 0 },
      { key: 'smooth', label: 'Smooth (lerp %: each frame closes this much of the gap; 0 = off)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.aimAtNearest(${str(a.object)}, ${ex(a.turn, '0')}, ${ex(a.range, '0')}, ${ex(a.smooth, '0')} / 100, ${str(a.which || 'nearest')});`,
  },
  {
    id: 'ifAimed', category: 'Move', label: '🎯 Only continue if aimed at {target} (within {deg}°)',
    params: [
      { key: 'target', label: 'At (blank: the finger)', kind: 'object', default: '', blank: 'the finger' },
      { key: 'deg', label: 'Within (degrees)', kind: 'expr', default: 10 },
      { key: 'range', label: 'And closer than (pixels; 0 = any)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => a.target
      ? `const target = game.nearest(${str(a.target)}, self);\nif (!target || self.aimOff(target.cx, target.cy) > ${ex(a.deg, '10')}${Number(a.range) > 0 || (a.range && isNaN(Number(a.range))) ? ` || Math.hypot(target.cx - self.cx, target.cy - self.cy) > ${ex(a.range, '0')}` : ''}) return;`
      : `if (self.aimOff(game.pointer.x, game.pointer.y) > ${ex(a.deg, '10')}) return;`,
  },
  {
    id: 'shootForward', category: 'Move', label: '🔫 Shoot {object} where I face, speed {speed}',
    params: [
      { key: 'object', label: 'Node to shoot (a bullet, an arrow…)', kind: 'object', default: '' },
      { key: 'speed', label: 'Speed', kind: 'expr', default: 8 },
      { key: 'spread', label: 'Spread (± degrees, random)', kind: 'expr', default: 0 },
      { key: 'ahead', label: 'Start this far ahead of my middle (px)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.shoot(${str(a.object)}, ${ex(a.speed, '8')}, ${ex(a.spread, '0')}, ${ex(a.ahead, '0')});`,
  },
  // ---------- 👣 Walk by its own legs (a live 3D model: its stride × its steps a second) ----------
  {
    id: 'walkToward', category: 'Move', label: 'Walk toward {object} ({how})',
    params: [{ key: 'object', label: 'Object', kind: 'object', default: '' }, { key: 'how', label: 'Pace', kind: 'choice', default: 'walk', options: [['walk', '🚶 walk'], ['run', '🏃 run']] }],
    toCode: (a) => `self.walkToward(${str(a.object)}, ${str(a.how || 'walk')});`,
  },
  {
    id: 'walkDir', category: 'Move', label: 'Walk {dir}° ({how})',
    params: [{ key: 'dir', label: 'Direction (0 right, 90 up)', kind: 'expr', default: 0 }, { key: 'how', label: 'Pace', kind: 'choice', default: 'walk', options: [['walk', '🚶 walk'], ['run', '🏃 run']] }],
    toCode: (a) => `self.walkDir(${ex(a.dir, '0')}, ${str(a.how || 'walk')});`,
  },
  {
    id: 'walkJoystick', category: 'Move', label: 'Walk with joystick, its own pace ({how})',
    params: [
      { key: 'how', label: 'Pace', kind: 'choice', default: 'walk', options: [['walk', '🚶 walk'], ['run', '🏃 run']] },
      { key: 'ways', label: 'Which ways', kind: 'choice', default: 'all', options: [['all', 'all ways (top-down, 3D)'], ['side', 'left & right only (platformer)']] },
    ],
    toCode: (a) => `self.walkJoystick(${str(a.how || 'walk')}, ${a.ways === 'side'});`,
  },
  // ---------- ⏱ FPS & how many ----------
  {
    id: 'ifFps', category: 'Logic', label: 'Only continue if FPS is {cmp} {n}',
    params: [
      { key: 'cmp', label: 'FPS is', kind: 'choice', default: '>=', options: [['>=', 'at least'], ['<', 'under']] },
      { key: 'n', label: 'Frames a second', kind: 'expr', default: 50 },
      { key: 'which', label: 'Which', kind: 'choice', default: 'fps', options: [['fps', 'now'], ['fpsAverage', 'average (3 s)'], ['fpsLow', 'slow moments']] },
    ],
    toCode: (a) => `if (!(game.${a.which || 'fps'} ${a.cmp === '<' ? '<' : '>='} ${ex(a.n, '50')})) return;`,
  },
  {
    id: 'capCopies', category: 'Logic', label: 'Only continue if there are fewer than {n} {object}',
    params: [{ key: 'n', label: 'How many at most', kind: 'expr', default: 20 }, { key: 'object', label: 'Object', kind: 'object', default: '' }],
    toCode: (a) => `if (game.count(${str(a.object)}) >= ${ex(a.n, '20')}) return;`,
  },
  {
    id: 'ifCount', category: 'Logic', label: 'Only continue if the number of {object} is {cmp} {n}',
    params: [
      { key: 'object', label: 'Object', kind: 'object', default: '' },
      { key: 'cmp', label: 'Is', kind: 'choice', default: '<', options: [['<', 'under'], ['<=', 'at most'], ['==', 'exactly'], ['>=', 'at least'], ['>', 'over']] },
      { key: 'n', label: 'Number', kind: 'expr', default: 10 },
    ],
    toCode: (a) => `if (!game.countIs(${str(a.object)}, ${str(a.cmp || '<')}, ${ex(a.n, '10')})) return;`,
  },
  {
    id: 'setQuality', category: 'Game', label: 'Set quality {q}',
    params: [{ key: 'q', label: 'Quality', kind: 'choice', default: 'low', options: [['low', 'low (lighter particles & 3D)'], ['high', 'high']] }],
    toCode: (a) => `game.quality = ${str(a.q || 'low')};`,
  },
  // ---------- 🖌 Draw (in a Draw event) ----------
  {
    id: 'drawBarOver', category: 'Draw', label: 'Bar over me: {value} of {max}',
    params: [
      { key: 'value', label: 'Value (a variable: hp)', kind: 'expr', default: 'hp' },
      { key: 'max', label: 'Out of', kind: 'expr', default: 100 },
      { key: 'color', label: 'Colour', kind: 'color', default: '#3ecf5a' },
    ],
    toCode: (a) => `draw.bar(self.x, self.y - 12, self.w, 7, ${ex(a.value, '0')}, ${ex(a.max, '100')}, ${str(a.color || '#3ecf5a')});`,
  },
  {
    id: 'drawBar', category: 'Draw', label: 'Bar at x {x} y {y}: {value} of {max}',
    params: [
      { key: 'x', label: 'x', kind: 'expr', default: 16 }, { key: 'y', label: 'y', kind: 'expr', default: 50 },
      { key: 'w', label: 'Width', kind: 'expr', default: 120 }, { key: 'h', label: 'Height', kind: 'expr', default: 12 },
      { key: 'value', label: 'Value', kind: 'expr', default: 'game.health' }, { key: 'max', label: 'Out of', kind: 'expr', default: 100 },
      { key: 'color', label: 'Colour', kind: 'color', default: '#3ecf5a' },
    ],
    toCode: (a) => `draw.bar(${ex(a.x)}, ${ex(a.y)}, ${ex(a.w, '120')}, ${ex(a.h, '12')}, ${ex(a.value, '0')}, ${ex(a.max, '100')}, ${str(a.color || '#3ecf5a')});`,
  },
  {
    id: 'drawText', category: 'Draw', label: 'Text {text} at x {x} y {y}',
    params: [
      { key: 'text', label: 'Text ({name} puts a variable in)', kind: 'text', default: 'Hello' },
      { key: 'x', label: 'x', kind: 'expr', default: 'self.x' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.y - 24' },
      { key: 'color', label: 'Colour', kind: 'color', default: '#ffffff' }, { key: 'size', label: 'Size', kind: 'expr', default: 16 },
    ],
    toCode: (a) => `draw.text(${textTemplate(a.text)}, ${ex(a.x)}, ${ex(a.y)}, ${str(a.color || '#fff')}, ${ex(a.size, '16')});`,
  },
  {
    id: 'drawRect', category: 'Draw', label: 'Box at x {x} y {y}  {w}×{h}',
    params: [
      { key: 'x', label: 'x', kind: 'expr', default: 'self.x' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.y' },
      { key: 'w', label: 'Width', kind: 'expr', default: 'self.w' }, { key: 'h', label: 'Height', kind: 'expr', default: 'self.h' },
      { key: 'color', label: 'Colour', kind: 'color', default: '#ffcc00' },
      { key: 'fill', label: 'Filled', kind: 'choice', default: 'no', options: [['no', 'outline'], ['yes', 'filled']] },
    ],
    toCode: (a) => `draw.rect(${ex(a.x)}, ${ex(a.y)}, ${ex(a.w, '10')}, ${ex(a.h, '10')}, ${str(a.color || '#fc0')}, ${a.fill === 'yes'});`,
  },
  {
    id: 'drawCircle', category: 'Draw', label: 'Circle at x {x} y {y}  radius {r}',
    params: [
      { key: 'x', label: 'x', kind: 'expr', default: 'self.cx' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.cy' },
      { key: 'r', label: 'Radius', kind: 'expr', default: 40 }, { key: 'color', label: 'Colour', kind: 'color', default: '#66ccff' },
      { key: 'fill', label: 'Filled', kind: 'choice', default: 'no', options: [['no', 'outline'], ['yes', 'filled']] },
    ],
    toCode: (a) => `draw.circle(${ex(a.x)}, ${ex(a.y)}, ${ex(a.r, '40')}, ${str(a.color || '#6cf')}, ${a.fill === 'yes'});`,
  },
  {
    id: 'drawLine', category: 'Draw', label: 'Line from {x1},{y1} to {x2},{y2}',
    params: [
      { key: 'x1', label: 'From x', kind: 'expr', default: 'self.cx' }, { key: 'y1', label: 'From y', kind: 'expr', default: 'self.cy' },
      { key: 'x2', label: 'To x', kind: 'expr', default: 'game.pointer.x' }, { key: 'y2', label: 'To y', kind: 'expr', default: 'game.pointer.y' },
      { key: 'color', label: 'Colour', kind: 'color', default: '#ffffff' }, { key: 'width', label: 'Thickness', kind: 'expr', default: 2 },
    ],
    toCode: (a) => `draw.line(${ex(a.x1)}, ${ex(a.y1)}, ${ex(a.x2)}, ${ex(a.y2)}, ${str(a.color || '#fff')}, ${ex(a.width, '2')});`,
  },
  // ---------- 📊 styled bars, 🔤 text, ▭ panels, 🖼 pictures (uiDraw.ts) ----------
  {
    id: 'drawMeter', category: 'Draw', label: '📊 Bar ({style}): {value} of {max}',
    params: [
      { key: 'style', label: 'Style', kind: 'choice', default: 'pill', options: [['bar', '▬ bar'], ['pill', '💊 pill (round ends)'], ['ring', '⭕ ring'], ['half', '🌈 half ring'], ['segments', '❤️❤️❤️ pieces (hearts, ammo)'], ['icon', '🧪 an emoji or picture that fills up'], ['shape', '🧩 a shape that fills up']] },
      { key: 'value', label: 'Value (a variable: hp)', kind: 'expr', default: 'hp' },
      { key: 'max', label: 'Out of (a number or a variable: maxHp)', kind: 'expr', default: 100 },
      ...WHERE_PARAMS,
      { key: 'w', label: 'Width', kind: 'expr', default: 48 }, { key: 'h', label: 'Height', kind: 'expr', default: 8 },
      { key: 'color', label: 'Colour', kind: 'color', default: '#3ecf5a' },
      { key: 'back', label: 'Back colour', kind: 'color', default: '#1b1d22' },
      { key: 'low', label: 'Low colour (under the low %)', kind: 'color', default: '#e24b4a' },
      { key: 'lowAt', label: 'Low below (%; 0 = never)', kind: 'expr', default: 25 },
      { key: 'border', label: 'Border thickness (0 = none)', kind: 'expr', default: 0 },
      { key: 'borderColor', label: 'Border colour', kind: 'color', default: '#ffffff' },
      { key: 'trail', label: '📉 Lag trail (a pale part that shrinks after a hit)', kind: 'choice', default: 'yes', options: [['yes', 'yes'], ['no', 'no']] },
      { key: 'label', label: 'Number on it', kind: 'choice', default: 'none', options: [['none', 'none'], ['value', '72'], ['of', '72/100'], ['pct', '72%']] },
      { key: 'dir', label: 'Fills toward', kind: 'choice', default: '', options: [['', '(its usual: → or ↑)'], ['right', '→ right'], ['left', '← left'], ['up', '↑ up'], ['down', '↓ down']] },
      { key: 'gap', label: 'Ring: gap at the bottom (°)', kind: 'expr', default: 70 },
      { key: 'ccw', label: 'Ring: goes round', kind: 'choice', default: 'cw', options: [['cw', '↻ clockwise'], ['ccw', '↺ anticlockwise']] },
      { key: 'count', label: 'Pieces: how many', kind: 'expr', default: 5 },
      { key: 'icon', label: 'Emoji, picture or 🧩 shape name (pieces, fill-up)', kind: 'text', default: '' },
    ],
    toCode: (a) => {
      const W = ex(a.w, '48'), H = ex(a.h, '8');
      const [pre, x, y] = placeOf(a, W, H);
      const st = a.style || 'pill';
      const icon = String(a.icon ?? '').trim();
      const iconPart = st === 'shape' ? `shape: ${str(icon || 'L')}, ` : st === 'icon' && icon && !/\p{Extended_Pictographic}/u.test(icon) ? `image: ${str(icon)}, ` : icon ? `icon: ${str(icon)}, ` : '';
      return `${pre ? '{ ' + pre : ''}draw.bar(${x}, ${y}, ${W}, ${H}, ${ex(a.value, '0')}, ${ex(a.max, '100')}, { kind: ${str(st)}, colour: ${str(a.color || '#3ecf5a')}, back: ${str(a.back || '#1b1d22')}, ` +
        `lowAt: (${ex(a.lowAt, '0')}) / 100, lowColour: ${str(a.low || '#e24b4a')}, borderW: ${ex(a.border, '0')}, border: ${str(a.borderColor || '#ffffff')}, ` +
        `trail: ${a.trail !== 'no'}, key: self.id + ${str(':' + String(a.value ?? ''))}, label: ${str(a.label || 'none')}, ${a.dir ? `dir: ${str(a.dir)}, ` : ''}gap: ${ex(a.gap, '0')}, ccw: ${a.ccw === 'ccw'}, segments: ${ex(a.count, '5')}, ${iconPart}});${pre ? ' }' : ''}`;
    },
  },
  {
    id: 'drawTextBox', category: 'Draw', label: '🔤 Text {text}',
    params: [
      { key: 'text', label: 'Text ({name} puts a variable in: {hp}/{maxHp})', kind: 'text', default: 'Score {score}' },
      ...WHERE_PARAMS.map((p) => (p.key === 'where' ? { ...p, default: 'pin' } : p.key === 'x' || p.key === 'y' ? { ...p, default: 12 } : p)),
      { key: 'size', label: 'Size', kind: 'expr', default: 20 },
      { key: 'color', label: 'Colour', kind: 'color', default: '#ffffff' },
      { key: 'font', label: 'Font', kind: 'choice', default: 'system', options: [['system', 'System'], ['rounded', 'Rounded'], ['mono', 'Mono (code)'], ['serif', 'Serif (book)'], ['pixel', 'Pixel']] },
      { key: 'bold', label: 'Weight', kind: 'choice', default: 'bold', options: [['bold', 'bold'], ['normal', 'normal'], ['italic', 'bold italic']] },
      { key: 'align', label: 'Line up (left / middle / right; pinned: by its corner)', kind: 'choice', default: 'left', options: [['left', '⇤ left'], ['center', '↔ middle'], ['right', '⇥ right']] },
      { key: 'valign', label: 'Up and down (pinned: by its corner)', kind: 'choice', default: 'top', options: [['top', '⤒ top'], ['middle', '↕ middle'], ['bottom', '⤓ bottom']] },
      { key: 'outline', label: 'Outline colour', kind: 'color', default: '#000000' },
      { key: 'outlineW', label: 'Outline thickness (0 = none)', kind: 'expr', default: 3 },
      { key: 'shadow', label: 'Shadow', kind: 'choice', default: 'no', options: [['no', 'no'], ['yes', 'yes']] },
      { key: 'wrap', label: 'Wrap at width (0 = one line)', kind: 'expr', default: 0 },
      { key: 'angle', label: 'Turned (°)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => {
      // pinned: the text lines up by the corner it's pinned to (top right: its right edge, its top)
      const pin = String(a.pin || 'tl');
      const align = a.where === 'pin' ? (pin[1] === 'l' ? 'left' : pin[1] === 'r' ? 'right' : 'center') : a.where === 'over' ? 'center' : (a.align || 'left');
      const valign = a.where === 'pin' ? (pin[0] === 't' ? 'top' : pin[0] === 'b' ? 'bottom' : 'middle') : a.where === 'over' ? 'bottom' : (a.valign || 'top');
      const [pre, x, y] = a.where === 'over' ? ['', `self.cx + (${ex(a.x)})`, `self.y - 4 + (${ex(a.y)})`] : placeOf(a, '0', '0');
      return `${pre ? '{ ' + pre : ''}draw.text(${textTemplate(a.text)}, ${x}, ${y}, { size: ${ex(a.size, '20')}, colour: ${str(a.color || '#fff')}, font: ${str(a.font || 'system')}, bold: ${a.bold !== 'normal'}, italic: ${a.bold === 'italic'}, ` +
        `align: ${str(align)}, valign: ${str(valign)}, outline: ${Number(a.outlineW) === 0 ? "''" : str(a.outline || '#000000')}, outlineW: ${ex(a.outlineW, '3')}, shadow: ${a.shadow === 'yes' ? "'rgba(0,0,0,0.6)'" : "''"}, wrap: ${ex(a.wrap, '0')}, angle: ${ex(a.angle, '0')} });${pre ? ' }' : ''}`;
    },
  },
  {
    id: 'drawPanel', category: 'Draw', label: '▭ Panel {w}×{h}',
    params: [
      ...WHERE_PARAMS.map((p) => (p.key === 'where' ? { ...p, default: 'pin' } : p.key === 'x' || p.key === 'y' ? { ...p, default: 8 } : p)),
      { key: 'w', label: 'Width', kind: 'expr', default: 180 }, { key: 'h', label: 'Height', kind: 'expr', default: 60 },
      { key: 'fill', label: 'Colour', kind: 'color', default: '#14161c' },
      { key: 'alpha', label: 'How solid (%)', kind: 'expr', default: 82 },
      { key: 'round', label: 'Roundness', kind: 'expr', default: 10 },
      { key: 'border', label: 'Border thickness (0 = none)', kind: 'expr', default: 0 },
      { key: 'borderColor', label: 'Border colour', kind: 'color', default: '#ffffff' },
      { key: 'image', label: 'Or a picture (its name; stretched)', kind: 'text', default: '' },
      { key: 'slice', label: 'Picture: corners kept as they are (9-slice px; 0 = just stretch)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => {
      const W = ex(a.w, '180'), H = ex(a.h, '60');
      const [pre, x, y] = placeOf(a, W, H);
      return `${pre ? '{ ' + pre : ''}{ const __a = draw.alpha; draw.alpha = __a * (${ex(a.alpha, '100')}) / 100; draw.panel(${x}, ${y}, ${W}, ${H}, { fill: ${str(a.fill || '#14161c')}, round: ${ex(a.round, '10')}, borderW: ${ex(a.border, '0')}, border: ${str(a.borderColor || '#fff')}, image: ${opt(a.image)}, slice: ${ex(a.slice, '0')} }); draw.alpha = __a; }${pre ? ' }' : ''}`;
    },
  },
  {
    id: 'drawPicture', category: 'Draw', label: '🖼 Picture {name}',
    params: [
      { key: 'name', label: 'Picture (its name) or an emoji', kind: 'text', default: '⭐' },
      ...WHERE_PARAMS.map((p) => (p.key === 'where' ? { ...p, default: 'pin' } : p.key === 'x' || p.key === 'y' ? { ...p, default: 12 } : p)),
      { key: 'w', label: 'Width (an emoji: its size)', kind: 'expr', default: 32 }, { key: 'h', label: 'Height', kind: 'expr', default: 32 },
    ],
    toCode: (a) => {
      const W = ex(a.w, '32'), H = ex(a.h, '32');
      const [pre, x, y] = placeOf(a, W, H);
      const name = String(a.name ?? '');
      const call = /\p{Extended_Pictographic}/u.test(name) ? `draw.icon(${str(name)}, ${x}, ${y}, ${W});` : `draw.image(${str(name)}, ${x}, ${y}, ${W}, ${H});`;
      return `${pre ? '{ ' + pre : ''}${call}${pre ? ' }' : ''}`;
    },
  },
  // ---------- ⏲ timers, 🔀 states ----------
  {
    id: 'timerStart', category: 'Logic', label: '⏲ Start timer {name} for {seconds} s',
    params: [
      { key: 'name', label: 'Timer (its name)', kind: 'text', default: 'Cooldown' },
      { key: 'seconds', label: 'Seconds', kind: 'expr', default: 3 },
      { key: 'repeat', label: 'When it runs out', kind: 'choice', default: 'once', options: [['once', 'it stops'], ['repeat', 'it starts again (repeats)']] },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'mine', options: [['mine', 'this copy’s own'], ['game', 'the game’s (one for everything)']] },
      { key: 'offline', label: '⏳ Goes on while the game is closed (the game’s)', kind: 'choice', default: 'no', options: [['no', 'no'], ['yes', 'yes, by the clock']] },
    ],
    toCode: (a) => `game.timer(${str(a.name || 'Timer')}${a.whose === 'game' ? '' : ', self'}).start(${ex(a.seconds, '1')}, { repeat: ${a.repeat === 'repeat'}, offline: ${a.offline === 'yes'} });`,
  },
  {
    id: 'timerControl', category: 'Logic', label: '⏲ {do} timer {name}',
    params: [
      { key: 'do', label: 'Do', kind: 'choice', default: 'pause', options: [['pause', 'Pause'], ['resume', 'Resume'], ['reset', 'Reset (back to its start, stopped)'], ['stop', 'Stop (forget it)']] },
      { key: 'name', label: 'Timer', kind: 'text', default: 'Cooldown' },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'mine', options: [['mine', 'this copy’s own'], ['game', 'the game’s']] },
    ],
    toCode: (a) => `game.timer(${str(a.name || 'Timer')}${a.whose === 'game' ? '' : ', self'}).${['pause', 'resume', 'reset', 'stop'].includes(String(a.do)) ? a.do : 'pause'}();`,
  },
  {
    id: 'timerRead', category: 'Logic', label: '⏲ {into} = timer {name}’s {what}',
    params: [
      { key: 'name', label: 'Timer', kind: 'text', default: 'Cooldown' },
      { key: 'what', label: 'What', kind: 'choice', default: 'progress', options: [['progress', 'how far along (0 to 1)'], ['left', 'seconds left'], ['running', 'running (true / false)']] },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'charge' },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'mine', options: [['mine', 'this copy’s own'], ['game', 'the game’s']] },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'value')}, game.timer(${str(a.name || 'Timer')}${a.whose === 'game' ? '' : ', self'}).${a.what === 'left' ? 'left' : a.what === 'running' ? 'running' : 'progress'}, self);`,
  },
  {
    id: 'ifTimer', category: 'Logic', label: 'Only continue if timer {name} is {state}',
    params: [
      { key: 'name', label: 'Timer', kind: 'text', default: 'Cooldown' },
      { key: 'state', label: 'It is', kind: 'choice', default: 'idle', options: [['idle', 'not running (ready)'], ['running', 'running'], ['paused', 'paused'], ['done', 'done (ran out)']] },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'mine', options: [['mine', 'this copy’s own'], ['game', 'the game’s']] },
    ],
    toCode: (a) => { const t = `game.timer(${str(a.name || 'Timer')}${a.whose === 'game' ? '' : ', self'})`; return `if (!(${a.state === 'running' ? `${t}.running` : a.state === 'paused' ? `${t}.paused` : a.state === 'done' ? `${t}.done` : `!${t}.running`})) return; // stop here`; },
  },
  {
    id: 'setState', category: 'Logic', label: '🔀 Go to state {state}',
    params: [{ key: 'state', label: 'State (its name)', kind: 'text', default: 'attack' }],
    toCode: (a) => `game.setState(self, ${str(a.state || '')});`,
  },
  {
    id: 'ifState', category: 'Logic', label: 'Only continue if its state {is} {state}',
    params: [
      { key: 'is', label: 'It', kind: 'choice', default: 'is', options: [['is', 'is'], ['not', 'isn’t']] },
      { key: 'state', label: 'State', kind: 'text', default: 'idle' },
      { key: 'for', label: '…and has been for at least (seconds; 0: any time)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!('}self.state === ${str(a.state || '')}${a.is === 'not' ? '' : `${Number(a.for) ? ` && self.stateTime >= ${ex(a.for, '0')}` : ''})`}) return; // stop here`,
  },
  // ---------- 🎒 items, ⚗️ recipes, 💰 currencies (Game tab; items.ts) ----------
  {
    id: 'itemNumber', category: 'Items', label: '🎒 {into} = item {item}’s {stat}',
    params: [
      { key: 'item', label: 'Item (its name in "quotes", or a variable)', kind: 'expr', default: 'picked' },
      { key: 'stat', label: 'Its number (from its type)', kind: 'text', default: 'attack' },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'power' },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'value')}, game.stat(${ex(a.item, "''")}, ${str(a.stat || 'attack')}), self);`,
  },
  {
    id: 'itemInfo', category: 'Items', label: '🎒 {into} = item {item}’s {what}',
    params: [
      { key: 'item', label: 'Item (its name in "quotes", or a variable)', kind: 'expr', default: 'picked' },
      { key: 'what', label: 'What', kind: 'choice', default: 'icon', options: [['icon', 'emoji / picture'], ['rarity', 'rarity'], ['shape', 'shape (on a grid)'], ['next', 'what two of it merge into'], ['object', 'its node']] },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'icon' },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'value')}, ${a.what === 'icon' || !a.what ? `game.itemIcon(${ex(a.item, "''")})` : `game.item(${ex(a.item, "''")})?.${a.what} ?? ''`}, self);`,
  },
  {
    id: 'ifItemTag', category: 'Items', label: 'Only continue if item {item} {is} tagged {tag}',
    params: [
      { key: 'item', label: 'Item', kind: 'expr', default: 'picked' },
      { key: 'is', label: 'It', kind: 'choice', default: 'is', options: [['is', 'is'], ['not', 'isn’t']] },
      { key: 'tag', label: 'Tag', kind: 'text', default: 'weapon' },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!'}game.hasTag(${ex(a.item, "''")}, ${str(a.tag || '')})) return; // stop here`,
  },
  {
    id: 'mergeTwo', category: 'Items', label: '⚗️ {into} = what {a} and {b} merge into',
    params: [
      { key: 'a', label: 'One item', kind: 'expr', default: 'first' },
      { key: 'b', label: 'The other', kind: 'expr', default: 'second' },
      { key: 'into', label: 'Keep it in (a variable’s name; "" if they don’t merge)', kind: 'text', default: 'made' },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'made')}, game.mergeOf(${ex(a.a, "''")}, ${ex(a.b, "''")}), self);`,
  },
  {
    id: 'ifMerge', category: 'Items', label: 'Only continue if {a} and {b} {can} merge',
    params: [
      { key: 'a', label: 'One item', kind: 'expr', default: 'self.vars.item' },
      { key: 'b', label: 'The other', kind: 'expr', default: 'other.vars.item' },
      { key: 'can', label: 'They', kind: 'choice', default: 'can', options: [['can', 'can'], ['cant', 'can’t']] },
    ],
    toCode: (a) => `if (${a.can === 'cant' ? '' : '!'}game.mergeOf(${ex(a.a, "''")}, ${ex(a.b, "''")})) return; // stop here`,
  },
  {
    id: 'mergePieces', category: 'Items', label: '⚗️ Merge me into the other piece (by their items)',
    params: [{ key: 'var', label: 'Their item is in (a variable on each)', kind: 'text', default: 'item' }],
    toCode: (a) => `{ const made = game.mergeOf(self.vars[${str(a.var || 'item')}], other.vars[${str(a.var || 'item')}]); if (!made) return; other.vars[${str(a.var || 'item')}] = made; const t = game.item(made); if (t?.icon) other.emoji = t.icon; if (t?.shape && other.onGrid) game.reshapePiece(other, t.shape); self.destroy(); }`,
  },
  {
    id: 'craftList', category: 'Items', label: '⚗️ Craft {recipe} from list {list}',
    params: [
      { key: 'recipe', label: 'Recipe (its name)', kind: 'text', default: 'Sword' },
      { key: 'list', label: 'List (a variable’s name)', kind: 'text', default: 'bag' },
      { key: 'fail', label: 'If the list hasn’t got what it needs', kind: 'choice', default: 'stop', options: [['stop', 'stop here'], ['go', 'go on anyway']] },
    ],
    toCode: (a) => `${a.fail === 'go' ? '' : 'if (!'}game.craft(${str(a.recipe || '')}, game.listOf(${str(a.list || 'bag')}, self))${a.fail === 'go' ? ';' : ') return; // stop here'}`,
  },
  {
    id: 'ifCanCraft', category: 'Items', label: 'Only continue if list {list} {can} make {recipe}',
    params: [
      { key: 'list', label: 'List', kind: 'text', default: 'bag' },
      { key: 'can', label: 'It', kind: 'choice', default: 'can', options: [['can', 'can'], ['cant', 'can’t']] },
      { key: 'recipe', label: 'Recipe', kind: 'text', default: 'Sword' },
    ],
    toCode: (a) => `if (${a.can === 'cant' ? '' : '!'}game.canCraft(${str(a.recipe || '')}, game.listOf(${str(a.list || 'bag')}, self))) return; // stop here`,
  },
  {
    id: 'earn', category: 'Items', label: '💰 Earn {amount} {currency}',
    params: [
      { key: 'amount', label: 'How much', kind: 'expr', default: 5 },
      { key: 'currency', label: 'Currency (Game tab › 💰)', kind: 'text', default: 'food' },
    ],
    toCode: (a) => `game.earn(${str(a.currency || 'food')}, ${ex(a.amount, '1')});`,
  },
  {
    id: 'spend', category: 'Items', label: '💰 Pay {amount} {currency}',
    params: [
      { key: 'amount', label: 'How much', kind: 'expr', default: 10 },
      { key: 'currency', label: 'Currency', kind: 'text', default: 'food' },
      { key: 'fail', label: 'Not enough', kind: 'choice', default: 'stop', options: [['stop', 'stop here (nothing paid)'], ['go', 'go on (nothing paid)']] },
    ],
    toCode: (a) => `${a.fail === 'go' ? '' : 'if (!'}game.spend(${str(a.currency || 'food')}, ${ex(a.amount, '1')})${a.fail === 'go' ? ';' : ') return; // stop here'}`,
  },
  {
    id: 'ifAfford', category: 'Items', label: 'Only continue if there’s {amount} {currency}',
    params: [
      { key: 'amount', label: 'At least', kind: 'expr', default: 10 },
      { key: 'currency', label: 'Currency', kind: 'text', default: 'food' },
    ],
    toCode: (a) => `if (!game.canAfford({ [${str(a.currency || 'food')}]: ${ex(a.amount, '0')} })) return; // stop here`,
  },
  {
    id: 'buyItem', category: 'Items', label: '🛒 Buy item {item} into {list}',
    params: [
      { key: 'item', label: 'Item (its name in "quotes", or a variable)', kind: 'expr', default: '"Sword"' },
      { key: 'list', label: 'List (a variable’s name)', kind: 'text', default: 'bag' },
    ],
    toCode: (a) => `if (!game.buy(${ex(a.item, "''")}, game.listOf(${str(a.list || 'bag')}, self))) { game.message('Not enough to buy ' + ${ex(a.item, "''")}, 1); return; }`,
  },
  {
    id: 'sellItem', category: 'Items', label: '💸 Sell item {item} from {list}',
    params: [
      { key: 'item', label: 'Item', kind: 'expr', default: 'picked' },
      { key: 'list', label: 'List', kind: 'text', default: 'bag' },
    ],
    toCode: (a) => `if (!game.sell(${ex(a.item, "''")}, game.listOf(${str(a.list || 'bag')}, self))) return; // stop here`,
  },
  // ---------- 🖼 UI made in the UI tool ----------
  {
    id: 'uiShow', category: 'Game', label: '🖼 {how} UI {name}',
    params: [
      { key: 'how', label: 'Do', kind: 'choice', default: 'show', options: [['show', 'Show'], ['hide', 'Hide'], ['toggle', 'Show / hide (toggle)']] },
      { key: 'name', label: 'The piece’s name (from the 🖼 UI tool)', kind: 'text', default: 'Panel 1' },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'room', options: [['room', 'the room’s (📌 / 🗺)'], ['mine', 'this node’s own (🔗)']] },
    ],
    toCode: (a) => `game.ui(${str(a.name)}${a.whose === 'mine' ? ', self' : ''}).${a.how === 'hide' ? 'hide' : a.how === 'toggle' ? 'toggle' : 'show'}();`,
  },
  {
    id: 'uiSet', category: 'Game', label: '🖼 Set UI {name}’s {setting} to {value}',
    params: [
      { key: 'name', label: 'The piece’s name', kind: 'text', default: 'Text 1' },
      { key: 'setting', label: 'Setting', kind: 'choice', default: 'text', options: [['text', 'text'], ['colour', 'colour'], ['alpha', 'how solid (0..1)'], ['value', 'bar value (code)'], ['max', 'bar out of (code)'], ['image', 'picture'], ['size', 'text size'], ['x', 'x'], ['y', 'y'], ['w', 'width'], ['h', 'height']] },
      { key: 'value', label: 'To (code: \'Lv \' + level, a number, "#ff0000")', kind: 'expr', default: '"Hello"' },
      { key: 'whose', label: 'Whose', kind: 'choice', default: 'room', options: [['room', 'the room’s (📌 / 🗺)'], ['mine', 'this node’s own (🔗)']] },
    ],
    toCode: (a) => `game.ui(${str(a.name)}${a.whose === 'mine' ? ', self' : ''}).set(${str(a.setting || 'text')}, ${ex(a.value, "''")});`,
  },
  {
    id: 'drawAlpha', category: 'Draw', label: 'Draw see-through: {pct}% solid',
    params: [{ key: 'pct', label: 'How solid (%)', kind: 'expr', default: 50 }],
    toCode: (a) => `draw.alpha = (${ex(a.pct, '100')}) / 100;`,
  },
  // ---------- ❤️ Lives & health ----------
  {
    id: 'addLives', category: 'Score', label: 'Change lives by {n}',
    params: [{ key: 'n', label: 'By (−1 loses one; safe for a second after)', kind: 'expr', default: -1 }],
    toCode: (a) => `game.changeLives(${ex(a.n, '-1')});`,
  },
  {
    id: 'setLives', category: 'Score', label: 'Set lives to {n}',
    params: [{ key: 'n', label: 'Lives', kind: 'expr', default: 3 }],
    toCode: (a) => `game.lives = ${ex(a.n, '3')};`,
  },
  {
    id: 'addHealth', category: 'Score', label: 'Change health by {n}',
    params: [{ key: 'n', label: 'By (−10 hurts)', kind: 'expr', default: -10 }],
    toCode: (a) => `game.health += ${ex(a.n, '-10')};`,
  },
  {
    id: 'setHealth', category: 'Score', label: 'Set health to {n}',
    params: [{ key: 'n', label: 'Health', kind: 'expr', default: 'game.healthMax' }],
    toCode: (a) => `game.health = ${ex(a.n, 'game.healthMax')};`,
  },
  // ---------- 🎞 Glide ----------
  {
    id: 'glideTo', category: 'Animate', label: 'Glide to x {x} y {y} in {s} s ({ease})',
    params: [
      { key: 'x', label: 'x', kind: 'expr', default: 'self.x + 100' }, { key: 'y', label: 'y', kind: 'expr', default: 'self.y' },
      { key: 's', label: 'Seconds', kind: 'expr', default: 1 },
      { key: 'ease', label: 'How', kind: 'choice', default: 'smooth', options: [['smooth', 'smooth'], ['out', 'fast, then slows'], ['in', 'slow, then fast'], ['bounce', 'bounce'], ['back', 'overshoot a little'], ['linear', 'steady']] },
    ],
    toCode: (a) => `self.glideTo({ x: ${ex(a.x)}, y: ${ex(a.y)} }, ${ex(a.s, '1')}, ${str(a.ease || 'smooth')});`,
  },
  {
    id: 'glideSize', category: 'Animate', label: 'Grow to {pct}% in {s} s ({ease})',
    params: [
      { key: 'pct', label: 'Size (% of its own)', kind: 'expr', default: 150 }, { key: 's', label: 'Seconds', kind: 'expr', default: 0.5 },
      { key: 'ease', label: 'How', kind: 'choice', default: 'back', options: [['smooth', 'smooth'], ['out', 'fast, then slows'], ['bounce', 'bounce'], ['back', 'overshoot a little'], ['linear', 'steady']] },
    ],
    toCode: (a) => `self.glideTo({ w: self.obj.sprite.w * (${ex(a.pct, '100')}) / 100, h: self.obj.sprite.h * (${ex(a.pct, '100')}) / 100 }, ${ex(a.s, '0.5')}, ${str(a.ease || 'back')});`,
  },
  {
    id: 'glideAlpha', category: 'Animate', label: 'Fade to {pct}% solid in {s} s',
    params: [{ key: 'pct', label: 'How solid (%: 0 gone)', kind: 'expr', default: 0 }, { key: 's', label: 'Seconds', kind: 'expr', default: 1 }],
    toCode: (a) => `self.glideTo({ alpha: (${ex(a.pct, '0')}) / 100 }, ${ex(a.s, '1')}, 'smooth');`,
  },
  {
    id: 'setAlpha', category: 'Looks', label: 'Set see-through: {pct}% solid',
    params: [{ key: 'pct', label: 'How solid (%: 0 gone)', kind: 'expr', default: 50 }],
    toCode: (a) => `self.alpha = (${ex(a.pct, '100')}) / 100;`,
  },
  // ---------- ⌨️ Ask, 💾 slots ----------
  {
    id: 'askText', category: 'Game', label: 'Ask {question} → keep in {name}',
    params: [{ key: 'question', label: 'Question', kind: 'text', default: 'What’s your name?' }, { key: 'name', label: 'Game variable', kind: 'text', default: 'playerName' }],
    toCode: (a) => `game.ask(${str(a.question)}, ${str(a.name || 'answer')});`,
  },
  {
    id: 'saveSlot', category: 'Game', label: '💾 Save the game in slot {n}',
    params: [{ key: 'n', label: 'Slot', kind: 'expr', default: 1 }],
    toCode: (a) => `game.saveSlot(${ex(a.n, '1')});`,
  },
  {
    id: 'loadSlot', category: 'Game', label: '📂 Load the game from slot {n}',
    params: [{ key: 'n', label: 'Slot', kind: 'expr', default: 1 }],
    toCode: (a) => `game.loadSlot(${ex(a.n, '1')});`,
  },
  {
    id: 'ifSlot', category: 'Logic', label: 'Only continue if slot {n} {has}',
    params: [{ key: 'n', label: 'Slot', kind: 'expr', default: 1 }, { key: 'has', label: 'It', kind: 'choice', default: 'yes', options: [['yes', 'has a save'], ['no', 'is empty']] }],
    toCode: (a) => `if (${a.has === 'no' ? '' : '!'}game.hasSlot(${ex(a.n, '1')})) return;`,
  },
  // ---------- 🐜 Bug (a live 3D insect or spider) ----------
  {
    id: 'bugBite', category: 'Bug', label: 'Bite (jaws snap once)',
    params: [],
    toCode: () => `self.bite();`,
  },
  {
    id: 'bugJaws', category: 'Bug', label: 'Hold jaws open {pct}%',
    params: [{ key: 'pct', label: 'Open (%: 0 shut)', kind: 'expr', default: 100 }],
    toCode: (a) => `self.jaws = (${ex(a.pct, '0')}) / 100;`,
  },
  {
    id: 'bugFeed', category: 'Bug', label: 'Feeding {on}',
    params: [{ key: 'on', label: 'Feeding', kind: 'choice', default: 'on', options: [['on', 'on (jaws work in small strokes)'], ['off', 'off']] }],
    toCode: (a) => `self.feeding = ${a.on !== 'off'};`,
  },
  // ============================================================
  // 🎱 PHYSICS (physics/; the game's engine in ⚙️ Game › 🎱 Physics): bodies that fall, bounce, roll and pile up;
  // walls, pegs, ramps, cups and tracks they meet; pushes; copies (a ball through a ×3 gate).
  // ============================================================
  {
    id: 'makeBody', category: 'Physics', label: '🎱 Make me a physics body: {kind}, {shape}, bounce {bounce}%, friction {friction}%',
    params: [
      { key: 'kind', label: 'What it does', kind: 'choice', default: 'falls', options: [['falls', 'falls and bounces (a ball)'], ['fixed', 'fixed (a wall, a peg, a ramp)'], ['moved', 'moved by me (dragged, gliding: pushes what it meets)']] },
      { key: 'shape', label: 'Its shape', kind: 'choice', default: 'round', options: [['round', 'round'], ['box', 'its box (turned with it)'], ['cup', 'a cup (open at its top)']] },
      { key: 'bounce', label: 'Bounce (%: 0 none, 100 back as high)', kind: 'expr', default: 30 },
      { key: 'friction', label: 'Friction (%: 0 ice, 100 rubber)', kind: 'expr', default: 30 },
    ],
    toCode: (a) => `self.makeBody({ kind: ${str(a.kind || 'falls')}, shape: ${str(a.shape || 'round')}, bounce: (${ex(a.bounce, '30')}) / 100, friction: (${ex(a.friction, '30')}) / 100 });`,
  },
  {
    id: 'makeTrack', category: 'Physics', label: '🛤 Make me a track along path {path}, {thick} px thick ({kind})',
    params: [
      { key: 'path', label: 'Path (drawn in the room: 🛤 Paths)', kind: 'path', default: '' },
      { key: 'thick', label: 'How thick (px)', kind: 'expr', default: 6 },
      { key: 'kind', label: 'It', kind: 'choice', default: 'fixed', options: [['fixed', 'stays where it is'], ['moved', 'moves with me']] },
    ],
    toCode: (a) => `self.makeBody({ kind: ${str(a.kind === 'moved' ? 'moved' : 'fixed')}, shape: 'path', path: ${str(a.path)}, thick: ${ex(a.thick, '6')} });`,
  },
  {
    id: 'dropBody', category: 'Physics', label: '🎱 Take away my physics body',
    params: [],
    toCode: () => 'self.dropBody();',
  },
  {
    id: 'tuneBody', category: 'Physics', label: '🎱 Set my body’s {what} to {value}',
    params: [
      { key: 'what', label: 'What', kind: 'choice', default: 'bounce', options: [['bounce', 'bounce (%)'], ['friction', 'friction (%)'], ['weight', 'weight (× its size: 1)'], ['gravity', 'gravity (× the game’s: 1, 0 floats)']] },
      { key: 'value', label: 'To', kind: 'expr', default: 50 },
    ],
    toCode: (a) => {
      const what = ['bounce', 'friction', 'weight', 'gravity'].includes(a.what) ? a.what : 'bounce';
      return `self.setBody({ ${what}: ${what === 'bounce' || what === 'friction' ? `(${ex(a.value, '50')}) / 100` : ex(a.value, '1')} });`;
    },
  },
  {
    id: 'push', category: 'Physics', label: '💨 Push  →{dx}  ↓{dy}',
    params: [
      { key: 'dx', label: 'Right (px a frame: less than 0 is left)', kind: 'expr', default: 0 },
      { key: 'dy', label: 'Down (px a frame: less than 0 is up)', kind: 'expr', default: -8 },
    ],
    toCode: (a) => `self.push(${ex(a.dx, '0')}, ${ex(a.dy, '0')});`,
  },
  {
    id: 'pushToward', category: 'Physics', label: '💨 Push toward {target}, power {power}',
    params: [
      { key: 'target', label: 'Toward', kind: 'choice', default: 'finger', options: [['finger', 'the finger'], ['node', 'the nearest of a node (below)'], ['other', 'the thing touched']] },
      { key: 'object', label: 'Node (for “the nearest of a node”)', kind: 'object', default: '', blank: 'none' },
      { key: 'power', label: 'Power (px a frame: less than 0 pushes away)', kind: 'expr', default: 6 },
    ],
    toCode: (a) => {
      const to = a.target === 'other' ? 'other' : a.target === 'node' ? str(a.object) : 'game.pointer';
      return `self.pushToward(${to}, ${ex(a.power, '6')});`;
    },
  },
  {
    id: 'physicsGravity', category: 'Physics', label: '🎱 Set physics gravity {g}',
    params: [{ key: 'g', label: 'Pull down (px a frame²: 0.4; 0 none, less than 0 up)', kind: 'expr', default: 0.4 }],
    toCode: (a) => `game.physicsGravity = ${ex(a.g, '0.4')};`,
  },
  {
    id: 'copyThis', category: 'Physics', label: '👯 Make {n} copies of {who}',
    params: [
      { key: 'n', label: 'How many', kind: 'expr', default: 1 },
      { key: 'who', label: 'Of', kind: 'choice', default: 'other', options: [['other', 'the thing touched'], ['self', 'me']] },
      { key: 'spread', label: 'Spread (px a frame: how differently they go)', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `game.copyOf(${a.who === 'self' ? 'self' : 'other'}, ${ex(a.n, '1')}, ${ex(a.spread, '1')});`,
  },
  {
    id: 'onceEach', category: 'Physics', label: '☝️ Only continue the first time {who} does this (its copies too)',
    params: [{ key: 'who', label: 'Who', kind: 'choice', default: 'other', options: [['other', 'the thing touched'], ['self', 'I']] }],
    toCode: (a) => `if (!game.firstTime(${a.who === 'self' ? 'self' : 'other'}, self)) return;`,
  },
  {
    id: 'countTouching', category: 'Physics', label: '👥 {into} = how many {object} touch me',
    params: [
      { key: 'object', label: 'Node', kind: 'object', default: '' },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'inCup' },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'count')}, self.countTouching(${str(a.object)}), self);`,
  },
  // ============================================================
  // ⚔️ TURN BATTLES (turnBattle.ts): two teams (a copy's `team` variable) take turns in speed order; a unit acts in
  // "When its turn starts" and ends its turn; the battle is won or lost when a team has no one standing.
  // ============================================================
  {
    id: 'startBattle', category: 'Battle', label: '⚔️ Start a turn battle: {us} against {them}, {delay} s between turns',
    params: [
      { key: 'us', label: 'The player’s team (a copy’s team variable)', kind: 'text', default: 'heroes' },
      { key: 'them', label: 'Against', kind: 'text', default: 'foes' },
      { key: 'delay', label: 'Seconds between turns', kind: 'expr', default: 0.5 },
    ],
    toCode: (a) => `game.startBattle(${str(a.us || 'heroes')}, ${str(a.them || 'foes')}, ${ex(a.delay, '0.5')});`,
  },
  {
    id: 'endTurn', category: 'Battle', label: '⏭ End my turn (the next in {after} s)',
    params: [{ key: 'after', label: 'The next turn starts in (seconds; blank: the battle’s own)', kind: 'expr', default: 0.6 }],
    toCode: (a) => `game.endTurn(self${String(a.after ?? '').trim() ? `, ${ex(a.after)}` : ''});`,
  },
  {
    id: 'strikeUnit', category: 'Battle', label: '⚔️ Strike the {how} foe for {amount} ({move})',
    params: [
      { key: 'how', label: 'Which foe', kind: 'choice', default: 'front', options: [['front', 'nearest (in front)'], ['random', 'a random one'], ['weakest', 'the weakest (least hp)'], ['strongest', 'the strongest (most hp)'], ['tapped', 'the one tapped']] },
      { key: 'amount', label: 'Damage', kind: 'expr', default: 'attack' },
      { key: 'move', label: 'How', kind: 'choice', default: 'lunge', options: [['lunge', 'a lunge at it'], ['shoot', 'a shot flies to it'], ['now', 'at once']] },
      { key: 'shot', label: 'The shot (an emoji)', kind: 'text', default: '✨' },
    ],
    toCode: (a) => `self.strike(${a.how === 'tapped' ? 'game.tappedUnit(self)' : `game.pickUnit(self, ${str(a.how || 'front')})`}, ${ex(a.amount, 'attack')}, ${str(a.move || 'lunge')}, ${str(a.shot || '✨')});`,
  },
  {
    id: 'strikeThis', category: 'Battle', label: '⚔️ Strike {target} for {amount} ({move})',
    params: [
      { key: 'target', label: 'Who (code: other, a variable that holds one…)', kind: 'expr', default: 'other' },
      { key: 'amount', label: 'Damage', kind: 'expr', default: 'attack' },
      { key: 'move', label: 'How', kind: 'choice', default: 'lunge', options: [['lunge', 'a lunge at it'], ['shoot', 'a shot flies to it'], ['now', 'at once']] },
    ],
    toCode: (a) => `self.strike(${ex(a.target, 'other')}, ${ex(a.amount, 'attack')}, ${str(a.move || 'lunge')});`,
  },
  {
    id: 'healUnit', category: 'Battle', label: '💚 Heal {who} by {amount}',
    params: [
      { key: 'who', label: 'Who', kind: 'choice', default: 'hurt', options: [['hurt', 'the most hurt of my team'], ['weakest', 'the weakest of my team'], ['random', 'a random one of my team'], ['self', 'me']] },
      { key: 'amount', label: 'By', kind: 'expr', default: 3 },
    ],
    toCode: (a) => `self.heal(${a.who === 'self' ? 'self' : `game.pickUnit(self, ${str(a.who || 'hurt')}, 'allies')`}, ${ex(a.amount, '3')});`,
  },
  {
    id: 'ifMyTurn', category: 'Battle', label: 'Only continue if it’s {whose} turn',
    params: [{ key: 'whose', label: 'Whose', kind: 'choice', default: 'mine', options: [['mine', 'my'], ['notMine', 'not my']] }],
    toCode: (a) => (a.whose === 'notMine' ? 'if (self.myTurn) return;' : 'if (!self.myTurn) return;'),
  },
  {
    id: 'pickUnitInto', category: 'Battle', label: '🎯 {into} = the {how} {side}',
    params: [
      { key: 'how', label: 'Which', kind: 'choice', default: 'front', options: [['front', 'nearest'], ['random', 'random'], ['weakest', 'weakest'], ['strongest', 'strongest'], ['hurt', 'most hurt'], ['tapped', 'tapped']] },
      { key: 'side', label: 'Of', kind: 'choice', default: 'foes', options: [['foes', 'foe'], ['allies', 'ally']] },
      { key: 'into', label: 'Keep it in (a variable’s name)', kind: 'text', default: 'target' },
    ],
    toCode: (a) => `game.setVarNamed(${str(a.into || 'target')}, ${a.how === 'tapped' ? `game.tappedUnit(self, ${str(a.side || 'foes')})` : `game.pickUnit(self, ${str(a.how || 'front')}, ${str(a.side || 'foes')})`}, self);`,
  },
  // 📍 make at a point, 🔗 ride on a point, let go, 🪢 joints (pointBlocks.ts)
  ...POINT_BLOCKS,
  // 🏆 the Game Shell's tools: upgrades, gear, summons, levels, goals, idle, cooldowns, picks, pages, juice (shell/blocks.ts)
  ...SHELL_BLOCKS,
];

/** A shape argument: "{piece}" is the variable piece's shape; anything else a name or its text. */
function shapeArg(v: unknown): string {
  const m = /^\{(\w+)\}$/.exec(String(v ?? '').trim());
  return m ? `game.varNamed(${JSON.stringify(m[1])}, self)` : JSON.stringify(String(v ?? ''));
}

/** Text with {name} filled in as the block runs: a variable (a 📋 list shows its items), the score or the room's name. */
function filled(text: unknown): string {
  return '`' + String(text ?? '').replace(/[`\\]/g, '\\$&').replace(/\$\{/g, '\\${').replace(/\{(\w+)\}/g, (_, n) =>
    n === 'score' ? '${Math.floor(game.score)}' : n === 'room' ? '${game.room}'
      : '${typeof ' + n + " === 'undefined' ? '' : Array.isArray(" + n + ") ? " + n + ".join(' ') : " + n + '}') + '`';
}

/** Quick lookup: block id -> block definition. */
export const BLOCK_MAP: Record<string, BlockDef> = Object.fromEntries(BLOCKS.map((b) => [b.id, b]));

// ------------------------------------------------------------
// Event types ("WHEN" something happens)
// ------------------------------------------------------------
export interface EventTypeDef {
  type: string;
  label: string;
  icon: string;
  /** If the event needs a setting: what kind? */
  param?: { kind: 'seconds' | 'object' | 'story' | 'alarm' | 'path' | 'fps' | 'ui' | 'name' | 'dir' | 'key' | 'action'; label: string; default: string };
  /** What it's for, in a line (the ＋ Event picker shows it). */
  help?: string;
}
/**
 * ⏱ How an event rings: ONCE (a moment: pressed, made, touched down), EVERY frame while something lasts (held, dragged,
 * touching), when something ENDS (let go, a drag dropped, a path's end, a room's end, destroyed), or when something is
 * CANCELLED (taken away before it could end).
 */
/** 💥 The events whose setting names a node (or "Ball, Marble"): what they touch or bump into. */
export const NODE_EVENTS = new Set(['collision', 'touchStart', 'touchEnd', 'bump']);

export const EVENT_WHEN: Record<string, 'once' | 'every' | 'end' | 'cancel'> = {
  step: 'every', stepBegin: 'every', stepEnd: 'every', timer: 'every', keyHold: 'every', actionHold: 'every', dragging: 'every',
  twoFingers: 'every', stateStep: 'every', uiHold: 'every', collision: 'every', draw: 'every', drawUnder: 'every', drawGui: 'every',
  releaseSelf: 'end', dragEnd: 'end', twoFingersEnd: 'end', keyRelease: 'end', actionRelease: 'end', pathEnd: 'end', roomEnd: 'end',
  destroyed: 'end', animEnd: 'end', stateExit: 'end', storyEnd: 'end', timerDone: 'end', uiRelease: 'end', fingerOff: 'end',
  lostControl: 'end', noHealth: 'end', noLives: 'end', won: 'end', lost: 'end', touchEnd: 'end',
  touchCancel: 'cancel', dropFailed: 'cancel',
};
/** 💰 What a block with a currency is found by too (a search for "money" found no Earn block: found playtesting). */
export const MONEY_WORDS = 'money coins coin gold cash currency pay earn spend buy price';
export const WHEN_BADGE = { once: '① once', every: '🔁 every frame', end: '🏁 when it ends', cancel: '✖ when cancelled' } as const;
/**
 * A tap that rings as the finger lifts (a UI button's, a node's own): a moment to whoever makes a game, so its tag is
 * ONCE -- "END · when it ends" on "When Start is tapped" read as the game's end (found playtesting).
 */
const AS_IT_LIFTS = new Set(['uiRelease', 'releaseSelf']);
/** When an event's blocks run, in a few words (an "Every … seconds" runs again and again, not every frame). */
export function whenText(type: string): string {
  if (AS_IT_LIFTS.has(type)) return '① once, as the finger lifts';
  return type === 'timer' ? '🔁 again and again' : WHEN_BADGE[EVENT_WHEN[type] ?? 'once'];
}
/** (a line on what each of the first events is for: the ＋ Event picker shows it) */
const OLD_HELP: Record<string, string> = {
  create: 'Once, as it’s made (placed in the room, or spawned): set its variables, its speed.',
  roomStart: 'Every time a room starts with it in it (a persistent node: each room).',
  step: 'Every frame (60 a second): move it, check things, keep score.',
  timer: 'Again and again, every so many seconds ("1-3": a new random wait each time).',
  atTime: 'Once, this many seconds after it’s made: a shot that fades, a bomb’s fuse.',
  alarm: 'When one of its 10 alarms (set with ⏰ Set alarm) runs down to 0.',
  timerDone: 'When a named countdown (⏱ Start timer) runs out.',
  pathEnd: 'When it reaches the end of its path (🛤 Follow path).',
  tapScreen: 'A tap anywhere on the game.',
  tapSelf: 'A quick tap on it (down and up, not moved).',
  swipe: 'A quick swipe on the screen (or an arrow key / WASD).',
  keyPress: 'The moment a key (or a controller button) goes down.',
  keyHold: 'Every frame while a key is held.',
  keyRelease: 'The moment a key is let go.',
  actionPress: 'An action (Game tab › Actions: its keys, buttons and taps) starts.',
  actionHold: 'Every frame while an action is held.',
  actionRelease: 'An action stops.',
  collision: 'Every frame it touches a node (other is what it touches).',
  touchStart: 'Once as it comes onto a node (other is what it touches): a ball through a gate.',
  touchEnd: 'Once as a node it touched comes off it (other is that one).',
  bump: 'A physics body hitting another (other; game.impact: how hard).',
  turnStart: 'This unit’s turn in a turn battle comes.',
  battleWon: 'The turn battle’s other team has no one standing.',
  battleLost: 'The player’s team has no one standing.',
  offscreen: 'It leaves the room (goes past its edges).',
  draw: 'Draw shapes and text in the room, over the nodes.',
  drawUnder: 'Draw in the room under everything (roads, grids, shadows).',
  drawGui: 'Draw on the screen (scores, bars) — it stays put when the camera moves.',
  noHealth: 'The game’s health (Game tab) reaches 0.',
  noLives: 'The game’s lives run out.',
  stateEnter: 'It changes into a state (🔀 Set state).',
  stateStep: 'Every frame while it’s in a state.',
  stateExit: 'It changes out of a state.',
  tileEnter: 'It steps onto a cell of a tile (blank: any tile): lava, a door, a coin.',
  gotControl: 'The player takes control of it (🎮 playable nodes).',
  lostControl: 'The player switches to another node.',
  storyEnd: 'A story (Game tab › Stories) finishes.',
  uiPress: 'A piece of its UI is pressed.',
  uiRelease: 'A piece of its UI is tapped (let go on it).',
  uiHold: 'Every frame a piece of its UI is held.',
  uiChange: 'A slider, checkbox or dropdown of its UI changes.',
  fpsBelow: 'The game slows below this many frames a second: turn effects down.',
  fpsAbove: 'It’s back above: turn them up again.',
};

/** 🗂 The ＋ Event picker's groups (like GameMaker's Add Event), each event type in one. */
export const EVENT_GROUPS: [string, string[]][] = [
  ['🌱 Start & end', ['create', 'destroyed', 'roomStart', 'roomEnd', 'gameStart']],
  ['🔁 Every frame & time', ['stepBegin', 'step', 'stepEnd', 'timer', 'atTime', 'alarm', 'timerDone', 'fpsBelow', 'fpsAbove']],
  ['👆 Touching it (finger / mouse)', ['tapSelf', 'pressSelf', 'holdSelf', 'releaseSelf', 'doubleTapSelf', 'dragStart', 'dragging', 'dragEnd', 'flickSelf', 'touchCancel', 'fingerOn', 'fingerOff']],
  ['📱 The screen', ['tapScreen', 'doubleTapScreen', 'holdScreen', 'swipe', 'twoFingers', 'twoFingersEnd']],
  ['⌨️ Keys & 🎮 actions', ['keyPress', 'keyHold', 'keyRelease', 'actionPress', 'actionHold', 'actionRelease']],
  ['💥 Touching & places', ['collision', 'touchStart', 'touchEnd', 'bump', 'tileEnter', 'hitEdge', 'offscreen', 'leaveView', 'pathEnd']],
  ['🎞 Looks & states', ['animEnd', 'animMarker', 'stateEnter', 'stateStep', 'stateExit', 'babyKick']],
  ['📨 Messages', ['message']],
  ['🎮 Player & game', ['gotControl', 'lostControl', 'noHealth', 'noLives', 'won', 'lost', 'storyEnd']],
  ['⚔️ Turn battles', ['turnStart', 'battleWon', 'battleLost']],
  ['🖼 Draw', ['drawUnder', 'draw', 'drawGui']],
  ['🧩 Grid pieces & UI', ['pickedUp', 'dropped', 'droppedOnPiece', 'dropFailed', 'pieceDroppedOn', 'piecePlaced', 'cellTapped', 'uiPress', 'uiRelease', 'uiHold', 'uiChange']],
];

export const EVENT_TYPES: EventTypeDef[] = [
  { type: 'create', label: 'When created', icon: '✨' },
  { type: 'roomStart', label: 'When a room starts', icon: '🚪' },
  { type: 'destroyed', label: 'When destroyed', icon: '💀', help: 'As it goes (destroyed by a block or code): drop loot, add score, an explosion. Not when the room changes.' },
  { type: 'roomEnd', label: 'When the room ends', icon: '🚪', help: 'Just before the game goes to another room (or this one again): save, tidy up.' },
  { type: 'gameStart', label: 'When the game starts', icon: '🎬', help: 'Once, on the game’s first frame (not when a room starts again).' },
  { type: 'stepBegin', label: 'Every frame, first', icon: '🌅', help: 'Every frame before anything moves or any other event runs (GameMaker’s Begin Step).' },
  { type: 'stepEnd', label: 'Every frame, last', icon: '🌇', help: 'Every frame after everything moved and touched (End Step): follow something exactly, tidy up.' },
  { type: 'pressSelf', label: 'When this is pressed (finger down on it)', icon: '👇', help: 'The moment a finger (or the mouse) goes down on it, before it’s let go.' },
  { type: 'holdSelf', label: 'When this is held for … seconds', icon: '✊', param: { kind: 'seconds', label: 'Seconds held (without moving)', default: '0.5' }, help: 'A long press: held still on it this long. Pick up a tower, open a menu, sell it.' },
  { type: 'releaseSelf', label: 'When this is let go', icon: '☝️', help: 'A finger that went down on it lifts (wherever it is then).' },
  { type: 'doubleTapSelf', label: 'When this is double-tapped', icon: '👆', help: 'Two quick taps on it.' },
  { type: 'dragStart', label: 'When a drag on this starts', icon: '✋', help: 'A finger that went down on it moves. game.drag has where it is.' },
  { type: 'dragging', label: 'While this is dragged (every frame)', icon: '✋', help: 'Every frame of a drag that began on it: move it with game.drag.dx / dy (or ✋ Move with the finger).' },
  { type: 'dragEnd', label: 'When a drag on this ends', icon: '🫳', help: 'Dropped: snap it to a cell, check where it landed.' },
  { type: 'flickSelf', label: 'When this is flicked …', icon: '💨', param: { kind: 'dir', label: 'Way', default: 'any' }, help: 'A fast drag let go: throw it, swipe it away.' },
  { type: 'touchCancel', label: 'When a touch on this is cancelled', icon: '✖', help: 'Its finger was taken away before it was let go: the app lost focus, a pinch began. Put a dragged piece back.' },
  { type: 'fingerOn', label: 'When the finger comes onto this', icon: '🫵', help: 'A finger held down (or the mouse) moves onto it: light it up, show a tip.' },
  { type: 'fingerOff', label: 'When the finger goes off this', icon: '🫵', help: 'The finger (or the mouse) leaves it.' },
  { type: 'doubleTapScreen', label: 'When the screen is double-tapped', icon: '👆', help: 'Two quick taps anywhere.' },
  { type: 'holdScreen', label: 'When the screen is held for … seconds', icon: '✊', param: { kind: 'seconds', label: 'Seconds held (without moving)', default: '0.6' }, help: 'A long press anywhere (on a node too).' },
  { type: 'twoFingers', label: 'While two fingers pinch / turn (every frame)', icon: '🤏', help: 'game.twoFingers: scale (1 as they began), angle (degrees turned), dx / dy (their middle’s move this frame).' },
  { type: 'twoFingersEnd', label: 'When two fingers let go', icon: '🤏', help: 'A pinch or a twist ends.' },
  { type: 'hitEdge', label: 'When it touches the room’s edge', icon: '🧱', help: 'Once each time it goes partly out of the room: bounce it, stop it.' },
  { type: 'leaveView', label: 'When it leaves the camera’s view', icon: '🎥', help: 'Gone off what the camera shows (the room may go on past it). “When it leaves the screen” is for leaving the room.' },
  { type: 'animEnd', label: 'When its animation ends …', icon: '🎞', param: { kind: 'name', label: 'Animation (blank: any)', default: '' }, help: 'Its sprite sheet animation went past its last frame, or a 3D clip made to play once (🎬 the animator) ended: change to another, destroy it after an explosion.' },
  { type: 'animMarker', label: 'When its animation reaches marker …', icon: '🔔', param: { kind: 'name', label: 'Marker (blank: any)', default: '' }, help: 'Its 3D clip went past a marker set in 🎬 the animator (Footstep, Hit…): play a step sound, hurt what it hits.' },
  { type: 'message', label: 'When it gets message …', icon: '📨', param: { kind: 'name', label: 'Message', default: 'hit' }, help: 'Sent with 📨 Send message (or game.send(\'hit\', \'Enemy\')): one node tells others to do something. Who sent it is “other”.' },
  { type: 'gotControl', label: 'When the player takes control of me', icon: '🎮' },
  { type: 'lostControl', label: 'When the player stops controlling me', icon: '🎮' },
  { type: 'storyEnd', label: 'When a story ends', icon: '💬', param: { kind: 'story', label: 'Story', default: '' } },
  { type: 'step', label: 'Every frame', icon: '🔁' },
  { type: 'timer', label: 'Every … seconds', icon: '⏱️', param: { kind: 'seconds', label: 'Seconds', default: '1' } },
  { type: 'atTime', label: 'Once, … seconds after it’s made', icon: '⏳', param: { kind: 'seconds', label: 'Seconds', default: '2' } },
  { type: 'alarm', label: 'When alarm … rings', icon: '⏰', param: { kind: 'alarm', label: 'Alarm', default: '0' } },
  { type: 'pathEnd', label: 'When a path ends', icon: '🛤', param: { kind: 'path', label: 'Path', default: '' } },
  { type: 'tapScreen', label: 'When screen is tapped', icon: '👆' },
  { type: 'tapSelf', label: 'When this is tapped', icon: '🎯' },
  // 👉 a quick swipe on the screen (or an arrow key / WASD on a keyboard)
  { type: 'swipe', label: 'When swiped …', icon: '👉', param: { kind: 'dir', label: 'Way', default: 'up' } },
  // ⌨ a key (GameMaker's keyboard_check_pressed / keyboard_check / keyboard_check_released)
  { type: 'keyPress', label: 'When key … is pressed', icon: '⌨️', param: { kind: 'key', label: 'Key', default: 'Space' } },
  { type: 'keyHold', label: 'While key … is held (every frame)', icon: '⌨️', param: { kind: 'key', label: 'Key', default: 'Space' } },
  { type: 'keyRelease', label: 'When key … is let go', icon: '⌨️', param: { kind: 'key', label: 'Key', default: 'Space' } },
  // 🎮 an action (Game tab → Actions): any of its keys, its on-screen button, a tap -- one game on any device
  { type: 'actionPress', label: 'When action … starts', icon: '🎮', param: { kind: 'action', label: 'Action', default: '' } },
  { type: 'actionHold', label: 'While action … is held (every frame)', icon: '🎮', param: { kind: 'action', label: 'Action', default: '' } },
  { type: 'actionRelease', label: 'When action … stops', icon: '🎮', param: { kind: 'action', label: 'Action', default: '' } },
  { type: 'collision', label: 'When touching …', icon: '💥', param: { kind: 'object', label: 'Node', default: '' } },
  { type: 'touchStart', label: 'When it starts touching …', icon: '🤝', param: { kind: 'object', label: 'Node', default: '' }, help: 'Once each time it comes onto one (other is it): a ball through a gate, a coin into a cup. Again only after they part.' },
  { type: 'touchEnd', label: 'When it stops touching …', icon: '👋', param: { kind: 'object', label: 'Node', default: '' }, help: 'Once as one it touched comes off it (other is it, even if it was destroyed).' },
  { type: 'turnStart', label: 'When its turn starts', icon: '⚔️', help: 'In a ⚔️ turn battle, as this unit’s turn comes: act (strike, heal, wait for a tap), then ⏭ End my turn.' },
  { type: 'battleWon', label: 'When the battle is won', icon: '🏆', help: 'A ⚔️ turn battle’s other team has no one standing: the next wave, a reward, another room.' },
  { type: 'battleLost', label: 'When the battle is lost', icon: '💀', help: 'The player’s team in a ⚔️ turn battle has no one standing.' },
  { type: 'bump', label: 'When it bumps into …', icon: '🎱', param: { kind: 'object', label: 'Node', default: '' }, help: 'A 🎱 physics body meeting another (blank: any): once a hit, game.impact how hard (px a frame). A clack, a crack, a score.' },
  { type: 'offscreen', label: 'When it leaves the screen', icon: '🚪' },
  { type: 'draw', label: 'Draw (in the room)', icon: '🖌' },
  { type: 'drawUnder', label: 'Draw (in the room, under everything)', icon: '🖌' },
  { type: 'drawGui', label: 'Draw (on the screen)', icon: '🖼' },
  { type: 'fpsBelow', label: 'When FPS drops below …', icon: '🐢', param: { kind: 'fps', label: 'FPS', default: '30' } },
  { type: 'fpsAbove', label: 'When FPS is back above …', icon: '🐇', param: { kind: 'fps', label: 'FPS', default: '30' } },
  { type: 'noHealth', label: 'When health runs out', icon: '💔' },
  { type: 'noLives', label: 'When lives run out', icon: '🖤' },
  // 🏁 won or lost: by the Game tab's 🏁 Win & lose rules (or a room's own), or a You win / Game over block
  { type: 'won', label: 'When it’s won', icon: '🏆', help: 'The room’s goal is reached (🏁 Win & lose, or a You win block): a sound, a reward, confetti. In the last room, the game is won.' },
  { type: 'lost', label: 'When it’s lost', icon: '💀', help: 'Game over (🏁 Win & lose, or a Game over block): a sound, keep a best.' },
  { type: 'pickedUp', label: 'When picked up (a grid piece)', icon: '✋' },
  { type: 'dropped', label: 'When dropped in a new place (a grid piece)', icon: '📍' },
  { type: 'droppedOnPiece', label: 'When dropped on another piece', icon: '🫳' },
  { type: 'dropFailed', label: 'When a drop doesn’t fit (it slides back)', icon: '↩️' },
  { type: 'pieceDroppedOn', label: 'When a piece is dropped on this', icon: '🗑' },
  { type: 'piecePlaced', label: 'When a piece lands on this board', icon: '🔲' },
  { type: 'cellTapped', label: 'When a cell of this board is tapped', icon: '👆' },
  // 🖼 a piece of UI made in the UI tool (by its name): a button, a slot of the shop. Its own copy's (🔗) rings on
  // that copy; the room's rings on every copy with the event. game.uiItem / game.uiIndex: a 🔁 repeated piece's item.
  // ⏲ a timer (by its name) runs out: its copy's on that copy; the game's on every copy with the event
  { type: 'timerDone', label: 'When timer … runs out', icon: '⏲', param: { kind: 'name', label: 'Timer', default: 'Cooldown' } },
  // 🔀 a state machine: its copy goes into a state, leaves it, or (every frame) is in it
  { type: 'stateEnter', label: 'When it enters state …', icon: '🔀', param: { kind: 'name', label: 'State', default: 'idle' } },
  { type: 'stateStep', label: 'Every frame in state …', icon: '🔁', param: { kind: 'name', label: 'State', default: 'idle' } },
  { type: 'tileEnter', label: 'When it steps onto a tile …', icon: '🧱', param: { kind: 'name', label: 'Tile (blank: any tile)', default: '' } },
  { type: 'stateExit', label: 'When it leaves state …', icon: '🚪', param: { kind: 'name', label: 'State', default: 'idle' } },
  { type: 'babyKick', label: 'When her baby kicks', icon: '🫀', help: 'A kick begins on her belly: the Character Builder\'s body with 🫀 Live body on (her baby kicks from about 40% belly while she is pregnant). self.kicks is how many show now; self.handsOnBelly how many of her hands went to one.' },
  { type: 'uiPress', label: 'When UI … is pressed', icon: '👇', param: { kind: 'ui', label: 'UI piece', default: '' } },
  { type: 'uiRelease', label: 'When UI … is tapped (let go on it)', icon: '👆', param: { kind: 'ui', label: 'UI piece', default: '' } },
  { type: 'uiHold', label: 'While UI … is held (every frame)', icon: '✊', param: { kind: 'ui', label: 'UI piece', default: '' } },
  { type: 'uiChange', label: 'When UI … changes (a slider, checkbox, dropdown)', icon: '🎚', param: { kind: 'ui', label: 'UI piece', default: '' } },
  // 🐚 the Game Shell's: an upgrade bought, an item levelled up (gear upgraded, or its collection), a new day, a clock
  // currency come back, the player back after being away
  { type: 'upgraded', label: 'When an upgrade is bought …', icon: '🌳', param: { kind: 'name', label: 'Upgrade (blank: any)', default: '' }, help: 'An upgrade’s level bought (🌳 Buy upgrade): a sound, coins flying. game.uiItem is not it -- the upgrade is the event’s name.' },
  { type: 'levelUp', label: 'When an item levels up …', icon: '⭐', param: { kind: 'name', label: 'Item (blank: any)', default: '' }, help: 'A piece of gear upgraded, or an item’s collection count reaching its next level.' },
  { type: 'newDay', label: 'When a new day starts', icon: '📅', help: 'The device’s calendar moved on (as it plays, or since the last play): daily goals start again by themselves.' },
  { type: 'refilled', label: 'When a clock currency comes back …', icon: '⚡', param: { kind: 'name', label: 'Currency (blank: any)', default: '' }, help: 'Energy (a currency with a refill) came back by the clock.' },
  { type: 'cameBack', label: 'When the player comes back', icon: '🏕', help: 'Once, as the game starts, when the 💾 profile was last kept a minute or more ago: game.away is how many minutes. Show "while you were away" and the idle rewards.' },
];

for (const e of EVENT_TYPES) if (!e.help && OLD_HELP[e.type]) e.help = OLD_HELP[e.type];
export const EVENT_MAP: Record<string, EventTypeDef> = Object.fromEntries(EVENT_TYPES.map((e) => [e.type, e]));

/**
 * ⏱ A time setting: one number ("2") or a range ("1-6", "1 to 6"): a new random time between the two each time
 * (an Every … seconds event picks the next wait each time it rings). [min, max]; min = max for one number.
 */
export function secondsRange(param: string | undefined, fallback: number): [number, number] {
  const m = /^\s*(-?[\d.]+)\s*(?:-|–|to|\.\.)\s*([\d.]+)\s*$/i.exec(param ?? '');
  if (m) { const a = parseFloat(m[1]) || 0, b = parseFloat(m[2]) || 0; return [Math.min(a, b), Math.max(a, b)]; }
  const n = parseFloat(param ?? '');
  return Number.isFinite(n) ? [n, n] : [fallback, fallback];
}
/** A time setting as words: "2" or "1–6 (random)". */
export function secondsText(param: string | undefined, fallback: number): string {
  const [a, b] = secondsRange(param, fallback);
  return a === b ? String(a) : `${a}–${b}`;
}

/** Nice title for an event, e.g. "Every 1.5 seconds" or "When touching Bug". */
export function eventTitle(ev: EventDef): string {
  const def = EVENT_MAP[ev.type];
  if (!def) return ev.type;
  if (ev.type === 'timer') { const [a, b] = secondsRange(ev.param, 1); return a !== b ? `${def.icon} Every ${secondsText(ev.param, 1)} s, random` : `${def.icon} Every ${secondsText(ev.param, 1)} seconds`; }
  if (ev.type === 'atTime') { const [a, b] = secondsRange(ev.param, 2); return `${def.icon} Once, ${secondsText(ev.param, 2)} s after it’s made${a !== b ? ', random' : ''}`; }
  if (ev.type === 'alarm') return `${def.icon} When alarm ${ev.param || '0'} rings`;
  if (ev.type === 'pathEnd') return `${def.icon} When path ${ev.param ? `"${ev.param}"` : '(any)'} ends`;
  if (ev.type === 'collision') return `${def.icon} When touching ${ev.param || '(pick node)'}`;
  if (ev.type === 'touchStart' || ev.type === 'touchEnd') return `${def.icon} ${def.label.replace('…', ev.param || '(pick node)')}`;
  if (ev.type === 'bump') return `${def.icon} ${def.label.replace('…', ev.param || 'anything')}`;
  if (ev.type === 'swipe') return `${({ up: '👆', down: '👇', left: '👈', right: '👉' } as Record<string, string>)[ev.param ?? ''] ?? '👉'} When swiped ${ev.param && ev.param !== 'any' ? ev.param : '(any way)'}`;
  if (ev.type === 'fpsBelow') return `${def.icon} When FPS drops below ${ev.param || '30'}`;
  if (ev.type === 'fpsAbove') return `${def.icon} When FPS is back above ${ev.param || '30'}`;
  if (ev.type === 'storyEnd') return `${def.icon} When story ${ev.param ? `"${ev.param}"` : '(any)'} ends`;
  if (def.param?.kind === 'name') return `${def.icon} ${({ timerDone: 'Timer done', stateEnter: 'Enters', stateStep: 'Each frame in', stateExit: 'Leaves' } as Record<string, string>)[ev.type] ?? def.label} "${ev.param || '?'}"`;
  if (def.param?.kind === 'key') return `${def.icon} ${def.label.replace('…', `[${ev.param || 'Space'}]`)}`;
  if (def.param?.kind === 'action') return `${def.icon} ${def.label.replace('…', ev.param ? `"${ev.param}"` : '(pick an action)')}`;
  if (def.param?.kind === 'ui') return `${def.icon} ${def.label.replace('…', ev.param ? `"${ev.param}"` : '(pick a piece)')}`;
  return `${def.icon} ${def.label}`;
}

/** Fills in a block's default values (used when you add a new block). */
export function defaultArgs(block: BlockDef, firstObjectName = ''): Action['args'] {
  const args: Action['args'] = {};
  for (const p of block.params) args[p.key] = p.kind === 'object' && p.blank === undefined ? firstObjectName : p.default;
  // Animation boxes start on the node's first animation (filled in by the editor).
  return args;
}

/** Turns one action into code. */
export function actionToCode(action: Action): string {
  const def = BLOCK_MAP[action.block];
  if (!def) return `// unknown block "${action.block}"`;
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(action.args)) a[k] = String(v);
  return def.toCode(a);
}

/** Turns a whole event (all its blocks) into one chunk of code. */
/** The If blocks that open an If … End if (and can be joined by "…and" / "…or" lines under them). */
export const IF_OPENERS = ['ifThen', 'ifNearThen', 'ifDistThen'];
/** A block that carries on the If above it ("or the nearest Pebble…"): its join, and nothing else opens. */
export function joinsAbove(actions: Action[], i: number): boolean {
  const a = actions[i];
  if (!a || !a.args.join || !IF_OPENERS.includes(a.block)) return false;
  return i > 0 && IF_OPENERS.includes(actions[i - 1].block);
}

/** A block that opens a section (If …, For each …) that its own End closes. */
export const opensSection = (a: Action) => IF_OPENERS.includes(a.block) || a.block === 'forEach' || a.block === 'forEachTouching';
/** A block that closes the section above it. */
export const closesSection = (a: Action) => a.block === 'endIf' || a.block === 'endForEach';
/** Else, End if, End for each: part of a section's shape, so never switched off by themselves. */
export const isStructural = (a: Action) => a.block === 'elseThen' || closesSection(a);

/**
 * Where the section opened at `i` ends: its own End's index (or the last block, if it has none -- an If with no
 * End if runs to the end of the event). A block that opens nothing ends where it is.
 */
export function sectionEnd(actions: Action[], i: number): number {
  if (!actions[i] || !opensSection(actions[i]) || joinsAbove(actions, i)) return i;
  let depth = 1;
  for (let j = i + 1; j < actions.length; j++) {
    if (joinsAbove(actions, j)) continue; // (an "…and" / "…or" line belongs to the If above it)
    if (opensSection(actions[j])) depth++;
    else if (closesSection(actions[j]) && --depth === 0) return j;
  }
  return actions.length - 1;
}

/**
 * 🗑 Delete the block at i. An If or a For each goes with its own End (and an If's "…and" / "…or" lines and Else):
 * the blocks inside stay, now under what was above it. A lone End if was left behind (found playtesting). Returns
 * how many blocks went, and whether an Else went with it.
 */
export function deleteBlock(actions: Action[], i: number): { gone: number; withElse: boolean } {
  const a = actions[i];
  if (!a || !opensSection(a) || joinsAbove(actions, i)) { actions.splice(i, 1); return { gone: 1, withElse: false }; }
  const end = sectionEnd(actions, i);
  const drop = new Set<number>([i]);
  let j = i + 1;
  while (j < actions.length && joinsAbove(actions, j)) drop.add(j++);
  let depth = 0, withElse = false;
  for (let k = j; k < end; k++) {
    if (joinsAbove(actions, k)) continue;
    if (opensSection(actions[k])) depth++;
    else if (closesSection(actions[k])) depth--;
    else if (depth === 0 && actions[k].block === 'elseThen') { drop.add(k); withElse = true; }
  }
  if (end > i && closesSection(actions[end])) drop.add(end);
  for (const k of [...drop].sort((x, y) => y - x)) actions.splice(k, 1);
  return { gone: drop.size, withElse };
}

/**
 * ⏸ Which blocks don't run: those switched off, and everything inside an If or a For each that's switched off
 * (its "…and" / "…or" lines and its own End too). An "…and" / "…or" line that's off on its own just drops out of
 * its If's test.
 */
export function offMask(actions: Action[]): boolean[] {
  const mask = actions.map(() => false);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a.off || isStructural(a)) continue;
    mask[i] = true;
    if (opensSection(a) && !joinsAbove(actions, i)) {
      const end = sectionEnd(actions, i);
      for (let j = i + 1; j <= end; j++) mask[j] = true;
      i = end;
    }
  }
  return mask;
}
/** The blocks that run (offMask's others), in order. */
export function liveActions(actions: Action[]): Action[] {
  const mask = offMask(actions);
  return actions.filter((_, i) => !mask[i]);
}

/** An Else at the If's own depth, between `i` (the If) and `end` (its End). */
function hasOwnElse(actions: Action[], i: number, end: number): boolean {
  let d = 0;
  for (let j = i + 1; j < end; j++) {
    if (joinsAbove(actions, j)) continue;
    const a = actions[j];
    if (opensSection(a)) d++;
    else if (closesSection(a)) d--;
    else if (d === 0 && a.block === 'elseThen') return true;
  }
  return false;
}

/**
 * ⚡ WHEN · IF | DO: an event's leading checks -- its "Only continue if…" lines, and each If whose blocks are all the
 * rest of the event (with no Else), with its "…and" / "…or" lines -- are said beside its WHEN; the rest is what it
 * does. `cond`: where what it does starts (the checks are the blocks before it); `body`: where what it does ends (the
 * Ends of those Ifs come after it, `ends`: the layout says them, so they aren't shown); `guards`: how many of those
 * Ifs there are (what it does sits that many deeper inside them).
 */
export function splitEvent(actions: Action[]): { cond: number; body: number; ends: number[]; guards: number } {
  let i = 0, last = actions.length - 1, guards = 0;
  const ends: number[] = [];
  while (i <= last) {
    const tag = blockTag(actions[i], actions, i);
    if (tag === 'ONLY IF') { i++; continue; }
    if (tag !== 'IF') break;
    const end = sectionEnd(actions, i);
    if (end !== last || hasOwnElse(actions, i, end)) break;
    if (end > i && closesSection(actions[end])) { ends.unshift(end); last = end - 1; }
    guards++;
    i++;
    while (i <= last && joinsAbove(actions, i)) i++;
  }
  return { cond: i, body: last + 1, ends, guards };
}
/** A block that's a check: an If, or an "Only continue if…" (＋ Add condition offers these). */
export const isCheck = (b: { id: string }) => IF_OPENERS.includes(b.id) || /^if[A-Z]/.test(b.id);

/**
 * ⚡ An event's kind, as the tag in front of its WHEN: START (as things start), ONCE (a moment), WHILE (every frame while
 * something lasts), ALWAYS (every frame), REPEAT (every few seconds), END (as something ends), CANCEL (taken away).
 */
export function whenTag(type: string): 'START' | 'ONCE' | 'WHILE' | 'ALWAYS' | 'REPEAT' | 'END' | 'CANCEL' {
  if (type === 'create' || type === 'roomStart' || type === 'gameStart') return 'START';
  if (type === 'timer') return 'REPEAT';
  if (AS_IT_LIFTS.has(type)) return 'ONCE';
  const w = EVENT_WHEN[type] ?? 'once';
  if (w === 'every') return ['step', 'stepBegin', 'stepEnd', 'draw', 'drawUnder', 'drawGui'].includes(type) ? 'ALWAYS' : 'WHILE';
  return w === 'end' ? 'END' : w === 'cancel' ? 'CANCEL' : 'ONCE';
}

/** 🏷 The small tag in front of a block's line: what kind of step it is. */
export function blockTag(a: Action, actions: Action[], i: number): 'IF' | 'OR' | 'AND' | 'ONLY IF' | 'ELSE' | 'FOR EACH' | null {
  if (joinsAbove(actions, i)) return a.args.join === 'and' ? 'AND' : 'OR';
  if (IF_OPENERS.includes(a.block)) return 'IF';
  if (a.block === 'elseThen') return 'ELSE';
  if (a.block === 'forEach' || a.block === 'forEachTouching') return 'FOR EACH';
  // ("Only continue if …": the rest of the event runs only when it's true)
  if (/^if[A-Z]/.test(a.block)) return 'ONLY IF';
  return null;
}
/**
 * An If's condition in parts: what to work out first (`pre`), the test (`cond`), and the thing it found (`found`,
 * which the blocks inside act on as "other"). `n` keeps two in one event apart.
 */
export function ifParts(block: string, a: Record<string, any>, n: number): { pre: string; cond: string; found: string | null } {
  if (block === 'ifNearThen') {
    const from = a.from ? `game.nearest(${str(a.from)}, self)` : 'self';
    return {
      pre: `var __f${n} = ${from};\nvar __t${n} = __f${n} ? __f${n}.find(${str(a.object)}, ${str(a.which || 'nearest')}, ${ex(a.px, '250')}) : null;\n`,
      cond: `__t${n}`, found: `__t${n}`,
    };
  }
  if (block === 'ifDistThen') {
    const cmp = a.cmp === '>' ? '>' : '<';
    return {
      pre: `var __a${n} = ${ex(a.from, 'self')};\nvar __b${n} = ${ex(a.to, 'null')};\n`,
      // (nothing to measure to -- no Rock yet -- is never close, and never far either)
      cond: `__a${n} && __b${n} && game.dist(__a${n}, __b${n}) ${cmp} ${ex(a.px, '250')}`,
      found: `(game.isThing(__b${n}) ? __b${n} : game.isThing(__a${n}) && __a${n} !== self ? __a${n} : null)`,
    };
  }
  return { pre: '', cond: `(${ex(a.what)}) ${['<=', '<', '==', '!=', '>=', '>'].includes(String(a.op)) ? a.op : '>'} (${ex(a.value)})`, found: null };
}

export function eventToCode(ev: EventDef): string {
  // Each block gets a comment line ("// Add 1 to score") so the code is easy to follow.
  // Built-in blocks are wrapped in { } so their temporary variables (like "target")
  // can't clash when the same block is used twice in one event.
  // Custom code is NOT wrapped, so variables you make there can be used further down.
  // If / Else / End if open and close a { } of their own: an Else with no If is left out, and an If with no End if
  // is closed at the end of the event.
  // 📋 For each / End for each open and close theirs the same way (a stack, so an End if never closes a For each).
  // ⏸ Blocks that are switched off (and whatever is inside an If / For each that's off) are left out.
  const actions = liveActions(ev.actions);
  const open: ('if' | 'for')[] = [];
  const lines = actions
    .map((act) => {
      if (act.block === 'code') return actionToCode(act);
      // If … (and its "…and" / "…or" lines): one if, its parts worked out first; the blocks inside act on
      // what it found as "other"
      if (IF_OPENERS.includes(act.block)) {
        const i = actions.indexOf(act);
        if (joinsAbove(actions, i)) return '';
        open.push('if');
        const group = [act];
        for (let k = i + 1; joinsAbove(actions, k); k++) group.push(actions[k]);
        const parts = group.map((g, k) => ifParts(g.block, g.args, i * 10 + k));
        let cond = `(${parts[0].cond})`;
        group.slice(1).forEach((g, k) => { cond = `(${cond} ${g.args.join === 'and' ? '&&' : '||'} (${parts[k + 1].cond}))`; });
        const found = parts.map((p) => p.found).filter(Boolean);
        const comments = group.map((g) => `// ${blockSummary(g)}`).join('\n');
        return `${comments}\n${found.length ? 'var __other = other;\n' : ''}${parts.map((p) => p.pre).join('')}if (${cond}) {${found.length ? `\nconst other = ${[...found, '__other'].join(' ?? ')};` : ''}`;
      }
      if (act.block === 'elseThen') return open[open.length - 1] === 'if' ? `// Else\n${actionToCode(act)}` : '';
      if (act.block === 'endIf') { if (open[open.length - 1] !== 'if') return ''; open.pop(); return `${actionToCode(act)} // end if`; }
      if (act.block === 'forEach' || act.block === 'forEachTouching') { open.push('for'); return `// ${blockSummary(act)}\n${actionToCode(act)}`; }
      if (act.block === 'endForEach') { if (open[open.length - 1] !== 'for') return ''; open.pop(); return `${actionToCode(act)} // end for each`; }
      if (act.block === 'nextItem' && !open.includes('for')) return '';
      const code = actionToCode(act);
      const wrapped = /\b(const|let)\b/.test(code) ? `{\n${code.replace(/^/gm, '  ')}\n}` : code;
      return `// ${blockSummary(act)}\n${wrapped}`;
    })
    .filter((s) => s !== '');
  while (open.length) lines.push(open.pop() === 'for' ? '} // end for each' : '} // end if');
  return lines.join('\n\n');
}

/** How deep each block sits inside If blocks (the editor indents them). */
export function blockDepths(ev: EventDef): number[] {
  let depth = 0;
  return ev.actions.map((act) => {
    if (act.block === 'endIf' || act.block === 'endForEach') { depth = Math.max(0, depth - 1); return depth; }
    if (act.block === 'elseThen') return Math.max(0, depth - 1);
    // (a "…or" line sits beside the If it carries on)
    if (joinsAbove(ev.actions, ev.actions.indexOf(act))) return Math.max(0, depth - 1);
    const d = depth;
    if (IF_OPENERS.includes(act.block) || act.block === 'forEach' || act.block === 'forEachTouching') depth++;
    return d;
  });
}

/** Block summary text with the typed values filled in, e.g. "Add 1 to score". */
export function blockSummary(action: Action): string {
  const def = BLOCK_MAP[action.block];
  if (!def) return action.block;
  return def.label.replace(/\{(\w+)\}/g, (_, k) => {
    const v = action.args[k];
    const opt = def.params.find((p) => p.key === k)?.options?.find(([val]) => val === String(v));
    const p = def.params.find((q) => q.key === k);
    const s = v === undefined || v === '' ? p?.blank ?? '?' : opt ? opt[1].split(' (')[0] : String(v);
    return s.length > 18 ? s.slice(0, 16) + '…' : s;
  });
}
