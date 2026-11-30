// editor/controlKits.ts
// ------------------------------------------------------------
// 🎮 CONTROL KITS: pick the kind of game ("Top-down", "Platformer", "Tank", "Car", "Crane", "Twin-stick") and a node,
// and the kit sets the whole control scheme up in one tap:
//   🖼 the joysticks and buttons placed in the CURRENT room's UI (skipping any piece that is already there by name),
//   🎮 the actions they hold (with keys and a controller too, or none),
//   🧱 the blocks on the node (a "Every frame" event for moving, action events for jumping / firing / grabbing),
//   ⭐ optionally: the node made Playable and the room's camera following it.
// Everything made is plain data (UiNodes, events, blocks, code), so it can be opened and changed afterwards.
//
// Wire-up: `openControlKits()` from a button (Game tab › Controls card, and the UI tool's toolbar).
// ------------------------------------------------------------
import type { Action, EventDef, GameAction, ObjectDef, UiNode } from '../types';
import { h, sheet, toast } from '../ui';
import { changed, editRoom, selectedObject, state } from './state';
import { newUiNode } from '../uiNodes';
import { uid } from '../sample';

export interface ControlKit {
  id: string;
  name: string;
  about: string;
  /** What it places on the screen (chips). */
  places: string[];
  /** What it adds to the node (chips). */
  adds: string[];
  apply(obj: ObjectDef, opts: { playable: boolean; keys: boolean }): void;
}

// ---------- small builders ----------
const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text } });

/** The event of this type (and param) on the node: found, or made. */
function eventOf(obj: ObjectDef, type: string, param?: string): EventDef {
  let e = obj.events.find((x) => x.type === type && (param === undefined ? !x.param : x.param === param));
  if (!e) { e = { type, actions: [], ...(param !== undefined ? { param } : {}) }; obj.events.push(e); }
  return e;
}
/** Add blocks to an event, leaving out one the event already has (same block, same first-line of code). */
function addBlocks(e: EventDef, actions: Action[]) {
  for (const a of actions) {
    const same = e.actions.some((x) => x.block === a.block && (a.block !== 'code' || String(x.args.code ?? '').split('\n')[0] === String(a.args.code ?? '').split('\n')[0]));
    if (!same) e.actions.push(a);
  }
}

/** A piece of UI for the current room: made once (a piece of that name already there is left alone). */
function place(list: UiNode[], kind: 'stick' | 'button', name: string, set: Partial<UiNode>): boolean {
  if (list.some((n) => n.name === name)) return false;
  const n = { ...newUiNode(kind, 'screen', uid(), name), ...set } as UiNode;
  list.push(n);
  return true;
}
const STICK_PIECE = (pin: 'bl' | 'br', stick: NonNullable<UiNode['stick']>): Partial<UiNode> =>
  ({ pin, x: 52, y: 22, w: 130, h: 130, fill: '#ffffff', colour: '#ffffff', stick: { mode: 'fixed', show: 'always', dead: 0.15, ...stick } });
const BUTTON_PIECE = (emoji: string, fill: string, x: number, y: number, action?: string, size = 76): Partial<UiNode> =>
  ({ pin: 'br', x, y, w: size, h: size, round: size / 2, fill, text: emoji, size: Math.round(size * 0.4), colour: '#ffffff', does: action ? { job: 'action', name: action } : { job: 'camTurn' } });

/** What a kit did, for the toast. */
interface Report { ui: string[]; actions: string[]; blocks: number; nodes: string[] }

let report: Report = { ui: [], actions: [], blocks: 0, nodes: [] };
let lastKeys = true;

/** An action the kit needs: made when missing (with keys, or none), and its button listed. */
function needAction(name: string, keys: string[], uiName?: string) {
  const s = state.project.settings;
  s.actions ??= [];
  let a: GameAction | undefined = s.actions.find((x) => x.name === name);
  if (!a) { a = { name, keys: lastKeys ? keys : [] }; s.actions.push(a); report.actions.push(name); }
  if (uiName) { a.ui ??= []; if (!a.ui.includes(uiName)) a.ui.push(uiName); }
}
const ui = () => (editRoom().ui ??= []);
function put(kind: 'stick' | 'button', name: string, set: Partial<UiNode>) { if (place(ui(), kind, name, set)) report.ui.push(name); }
function give(e: EventDef, actions: Action[]) { const before = e.actions.length; addBlocks(e, actions); report.blocks += e.actions.length - before; }

// ---------- the six kits ----------
export const CONTROL_KITS: ControlKit[] = [
  {
    id: 'topdown', name: 'Top-down', about: 'Walk any way you push the left stick (or WASD / arrow keys). Walls and solid tiles stop you.',
    places: ['Left stick'], adds: ['Walk with joystick (all ways)'],
    apply(obj) {
      put('stick', 'MoveStick', STICK_PIECE('bl', { name: 'left', up: 'screen' }));
      give(eventOf(obj, 'step'), [b('joySpeed', { speed: 3, how: 'all', stick: 'left', frame: '' })]);
    },
  },
  {
    id: 'platformer', name: 'Platformer', about: 'Run left and right with the stick, and jump with a button (Space, W, up, a controller’s A). Needs solid tiles for ground.',
    places: ['Left stick', 'Jump button'], adds: ['Gravity', 'Walk left & right', 'Flip to face', 'Jump (when Jump starts)', 'Jump action'],
    apply(obj, o) {
      put('stick', 'MoveStick', STICK_PIECE('bl', { name: 'left', up: 'screen' }));
      put('button', 'JumpButton', BUTTON_PIECE('🦘', '#3ea66b', 40, 40, 'Jump'));
      needAction('Jump', ['W', 'Up', 'Space', 'Pad A'], 'JumpButton');
      obj.solidTiles = true;
      give(eventOf(obj, 'create'), [b('gravity', { g: 0.55 })]);
      give(eventOf(obj, 'step'), [b('joySpeed', { speed: 3.5, how: 'side', stick: 'left', frame: '' }), b('flipToMove', {})]);
      give(eventOf(obj, 'actionPress', 'Jump'), [b('jump2d', { power: 11 })]);
      void o;
    },
  },
  {
    id: 'tank', name: 'Tank', about: 'Left stick drives (point where to go, or tank controls with a turned camera), right stick aims, the fire button shoots shells.',
    places: ['Left stick', 'Right stick (aim)', 'Fire button', 'Camera button'], adds: ['Tank drive', 'Fire action: cooldown + shoot', 'A Shell node (if none)'],
    apply(obj) {
      put('stick', 'MoveStick', STICK_PIECE('bl', { name: 'left', up: 'screen' }));
      put('stick', 'AimStick', STICK_PIECE('br', { name: 'right', up: 'node' }));
      put('button', 'FireButton', BUTTON_PIECE('🔥', '#e05d6f', 80, 172, 'Fire'));
      put('button', 'CameraButton', { ...BUTTON_PIECE('🧭', '#3d5a80', 56, 14, undefined, 54), pin: 'tl' });
      needAction('Fire', ['Space', 'Pad RT', 'Pad X'], 'FireButton');
      ensureShell();
      give(eventOf(obj, 'step'), [b('tankDrive', { stick: 'left', speed: 2.4, turn: 3, mode: 'auto' })]);
      give(eventOf(obj, 'actionHold', 'Fire'), [b('ifReady', { name: 'fire', seconds: 0.45 }), b('shootForward', { object: 'Shell', speed: 10, spread: 2, ahead: 24 })]);
    },
  },
  {
    id: 'car', name: 'Car', about: 'Steer with the left stick (left / right), gas and brake with two buttons (Up / W and Down / S on a keyboard). It glides and turns like a car.',
    places: ['Steer stick', 'Gas button', 'Brake button'], adds: ['Steer with joystick', 'Gas action: push ahead', 'Brake action: slow down'],
    apply(obj) {
      put('stick', 'SteerStick', STICK_PIECE('bl', { name: 'left', up: 'screen' }));
      put('button', 'GasButton', BUTTON_PIECE('⛽', '#3ea66b', 120, 40, 'Gas'));
      put('button', 'BrakeButton', BUTTON_PIECE('🛑', '#e05d6f', 30, 40, 'Brake'));
      needAction('Gas', ['Up', 'W', 'Pad RT'], 'GasButton');
      needAction('Brake', ['Down', 'S', 'Pad LT'], 'BrakeButton');
      // (power 0: the stick only steers; the Gas button pushes ahead)
      give(eventOf(obj, 'step'), [b('steerJoystick', { turn: 3.5, power: 0, stick: 'left', friction: 0.015, max: 7, reverse: 'no' })]);
      give(eventOf(obj, 'actionHold', 'Gas'), [code("// gas: push ahead, the way it faces (the Steer block keeps the top speed)\nconst a = self.angle * Math.PI / 180, k = dt * 60;\nself.hspeed += Math.cos(a) * 0.22 * k;\nself.vspeed -= Math.sin(a) * 0.22 * k;\n")]);
      give(eventOf(obj, 'actionHold', 'Brake'), [code("// brake: slow down (and stop)\nconst keep = Math.pow(0.9, dt * 60);\nself.hspeed *= keep; self.vspeed *= keep;\nif (Math.hypot(self.hspeed, self.vspeed) < 0.05) { self.hspeed = 0; self.vspeed = 0; }\n")]);
    },
  },
  {
    id: 'crane', name: 'Crane', about: 'Left stick: boom out / in (left / right) and cable up / down. Right stick turns the crane. A button grabs and lets go of a Crate.',
    places: ['Crane stick', 'Turn stick', 'Grab button'], adds: ['Game variables: boom, cableSpeed, turn', 'Move by those every frame', 'Grab action: pick up / drop', 'A Crate node (if none)'],
    apply(obj) {
      put('stick', 'CraneStick', STICK_PIECE('bl', { name: 'Crane', up: 'screen', binds: [{ part: 'y', to: 'var', name: 'cableSpeed' }, { part: 'x', to: 'var', name: 'boom' }] }));
      put('stick', 'TurnStick', STICK_PIECE('br', { name: 'Turn', up: 'screen', binds: [{ part: 'x', to: 'var', name: 'turn' }] }));
      put('button', 'GrabButton', BUTTON_PIECE('🤲', '#d99a2b', 80, 172, 'Grab'));
      needAction('Grab', ['Space', 'Pad A'], 'GrabButton');
      ensureCrate();
      give(eventOf(obj, 'create'), [code("// the crane's sticks set these every frame\ngame.vars.boom = 0; game.vars.cableSpeed = 0; game.vars.turn = 0;\n")]);
      give(eventOf(obj, 'step'), [code("// boom out / in (sideways), cable up / down, and turn -- from the two sticks\nconst k = dt * 60, v = game.vars;\nself.x += (v.boom || 0) * 2.5 * k;\nself.y -= (v.cableSpeed || 0) * 2.5 * k;\nself.angle -= (v.turn || 0) * 2 * k;\n")]);
      give(eventOf(obj, 'actionPress', 'Grab'), [code("// Grab: let go if carrying, else pick up the nearest Crate\nif (self.isCarrying()) self.drop(); else self.pickUp('Crate', 60);\n")]);
    },
  },
  {
    id: 'twinstick', name: 'Twin-stick', about: 'Left stick moves, right stick aims and fires while it is pushed. The node turns to face the right stick.',
    places: ['Left stick', 'Right stick (aim)'], adds: ['Walk with joystick', 'Face the right stick', 'Shoot while aimed (cooldown)', 'A Bullet node (if none)'],
    apply(obj) {
      put('stick', 'MoveStick', STICK_PIECE('bl', { name: 'left', up: 'screen' }));
      put('stick', 'AimStick', STICK_PIECE('br', { name: 'right', up: 'screen' }));
      ensureBullet();
      give(eventOf(obj, 'step'), [
        b('joySpeed', { speed: 3.5, how: 'all', stick: 'left', frame: 'screen' }),
        b('faceJoystick', { turn: 0, smooth: 0, stick: 'right', frame: '' }),
        code("// the right stick pushed: fire (a cooldown between shots)\nif (Math.hypot(game.joy2.x, game.joy2.y) > 0.35 && self.ready('fire', 0.2)) self.shoot('Bullet', 10, 3, 18);\n"),
      ]);
    },
  },
];

// ---------- helper nodes (made only when the project has none of that name) ----------
function simpleNode(name: string, emoji: string, size: number, events: EventDef[]) {
  const p = state.project;
  if (p.objects.some((o) => o.name === name)) return;
  p.objects.push({ id: uid(), name, sprite: { shape: 'emoji', emoji, color: '#ffffff', w: size, h: size }, events, layer: 4, minimap: 'hide' });
  report.nodes.push(name);
}
const ensureShell = () => simpleNode('Shell', '•', 10, [{ type: 'offscreen', actions: [b('destroySelf')] }]);
const ensureBullet = () => simpleNode('Bullet', '🔹', 10, [{ type: 'offscreen', actions: [b('destroySelf')] }]);
const ensureCrate = () => simpleNode('Crate', '📦', 36, []);

// ---------- the picture of each kit's screen: where its sticks and buttons go (percent of a phone held sideways) ----------
type Dot = { x: number; y: number; s: number; c: string };
const L: Dot = { x: 17, y: 68, s: 34, c: '#9aa0ad' };
const R: Dot = { x: 83, y: 68, s: 34, c: '#9aa0ad' };
const PREVIEW: Record<string, Dot[]> = {
  topdown: [L],
  platformer: [L, { x: 86, y: 74, s: 24, c: '#3ea66b' }],
  tank: [L, R, { x: 66, y: 72, s: 22, c: '#e05d6f' }, { x: 9, y: 16, s: 14, c: '#3d5a80' }],
  car: [L, { x: 70, y: 74, s: 22, c: '#3ea66b' }, { x: 88, y: 74, s: 22, c: '#e05d6f' }],
  crane: [L, R, { x: 66, y: 72, s: 22, c: '#d99a2b' }],
  twinstick: [L, R],
};
const EMOJI: Record<string, string> = { topdown: '🧭', platformer: '🦘', tank: '🛡', car: '🚗', crane: '🏗', twinstick: '🎯' };

function drawing(id: string): HTMLElement {
  return h('div', { style: { position: 'relative', width: '100%', height: '54px', background: '#0e1016', border: '1px solid #262a34', borderRadius: '8px', overflow: 'hidden' } },
    (PREVIEW[id] ?? []).map((d) => h('div', { style: { position: 'absolute', left: `${d.x}%`, top: `${d.y}%`, width: `${d.s * 0.8}px`, height: `${d.s * 0.8}px`, transform: 'translate(-50%,-50%)', borderRadius: '50%', background: d.c, opacity: '0.85' } })));
}

// ---------- apply ----------
function applyKit(kit: ControlKit, obj: ObjectDef, opts: { playable: boolean; keys: boolean }) {
  report = { ui: [], actions: [], blocks: 0, nodes: [] };
  lastKeys = opts.keys;
  kit.apply(obj, opts);
  if (opts.playable) {
    obj.playable = true;
    const room = editRoom();
    room.camera ??= {};
    room.camera.follow = '@player';
  }
  changed('all');
  const bits = [
    report.ui.length ? `${report.ui.join(', ')} placed` : 'no new UI (already there)',
    report.actions.length ? `actions ${report.actions.join(', ')}` : '',
    report.blocks ? `${report.blocks} block${report.blocks === 1 ? '' : 's'} on ${obj.name}` : '',
    report.nodes.length ? `node ${report.nodes.join(', ')} made` : '',
    opts.playable ? `${obj.name} is Playable, camera follows` : '',
  ].filter(Boolean);
  toast(`🎮 ${kit.name} controls: ${bits.join(' · ')}`, 4500);
}

// ---------- the sheet ----------
export function openControlKits(): void {
  const objects = state.project.objects;
  if (!objects.length) { toast('Make a node first, then add controls to it'); return; }
  let kit = CONTROL_KITS[0];
  let objId = (selectedObject() ?? objects[0]).id;
  let playable = true, keys = true;
  let close = () => {};

  const T = { panel: '#1a1d24', line: '#262a34', text: '#e8eaf0', dim: '#9aa0ad', accent: '#3b82f6' };
  const chip = (t: string, c = T.text) => h('span', { style: { display: 'inline-block', padding: '5px 10px', margin: '0 6px 6px 0', borderRadius: '999px', background: '#262a34', color: c, fontSize: '12.5px' } }, t);
  const label = (t: string) => h('div', { style: { color: T.dim, fontSize: '12px', margin: '10px 0 5px', textTransform: 'uppercase', letterSpacing: '0.04em' } }, t);

  const cardRow = h('div', { style: { display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '6px' } });
  const detail = h('div', { style: { flex: '1 1 260px', minWidth: '0' } });
  const side = h('div', { style: { flex: '0 1 250px', minWidth: '200px', background: T.panel, border: `1px solid ${T.line}`, borderRadius: '12px', padding: '12px' } });

  const check = (text: string, on: boolean, set: (v: boolean) => void) =>
    h('label', { style: { display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', color: T.text, fontSize: '14px' } },
      h('input', { type: 'checkbox', checked: on, style: { width: '22px', height: '22px', accentColor: T.accent, flex: 'none' }, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), text);

  function draw() {
    cardRow.replaceChildren(...CONTROL_KITS.map((k) =>
      h('button', {
        style: { flex: '0 0 112px', minHeight: '104px', padding: '8px', textAlign: 'left', background: T.panel, color: T.text, font: 'inherit', borderRadius: '12px', cursor: 'pointer', border: k === kit ? `2px solid ${T.accent}` : `1px solid ${T.line}` },
        onclick: () => { kit = k; draw(); },
      }, drawing(k.id), h('div', { style: { marginTop: '6px', fontWeight: '700', fontSize: '14px' } }, `${EMOJI[k.id] ?? ''} ${k.name}`))));
    detail.replaceChildren(
      h('div', { style: { color: T.text, fontSize: '14px', lineHeight: '1.45' } }, kit.about),
      label('It places'), h('div', null, kit.places.map((p) => chip(p))),
      label('And adds these blocks'), h('div', null, kit.adds.map((p) => chip(p, '#8ab4ff'))),
    );
    const sel = h('select', {
      style: { width: '100%', minHeight: '44px', background: '#262a34', color: T.text, border: `1px solid ${T.line}`, borderRadius: '8px', padding: '0 8px', font: 'inherit' },
      onchange: (e: Event) => { objId = (e.target as HTMLSelectElement).value; },
    }, objects.map((o) => h('option', { value: o.id, selected: o.id === objId }, o.name)));
    side.replaceChildren(
      h('div', { style: { color: T.dim, fontSize: '12px', marginBottom: '5px' } }, 'To the node'), sel,
      check('Make it Playable, camera follows it', playable, (v) => (playable = v)),
      check('Keys and controller too', keys, (v) => (keys = v)),
      h('button', {
        style: { width: '100%', minHeight: '48px', marginTop: '8px', background: T.accent, color: '#fff', border: '0', borderRadius: '10px', font: 'inherit', fontWeight: '700', cursor: 'pointer' },
        onclick: () => {
          const obj = state.project.objects.find((o) => o.id === objId);
          if (!obj) return;
          applyKit(kit, obj, { playable, keys });
          close();
        },
      }, `Add ${kit.name} controls`),
    );
  }
  draw();

  const body = h('div', { style: { color: T.text, background: '#14161c', margin: '-4px', padding: '4px' } },
    cardRow,
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '8px', alignItems: 'flex-start' } }, detail, side),
  );
  close = sheet('🎮 Add controls for…', body, { wide: true });
}
