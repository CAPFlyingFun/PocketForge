// behaviours/noiseAlert.ts
// ------------------------------------------------------------
// 🔊 NOISE ALERT (a stealth game's ears): things make NOISE, and guards with this behaviour HEAR it, turn toward it and go to look.
//   🔊 MAKERS   a node that "Makes noise" (or both): while it moves it makes a footstep noise every little while --
//               RUNNING is loud (big radius), WALKING quiet (small radius), SNEAKING silent (radius 0, default).
//               It sneaks while the game variable sneak is on, or while the key you name is held. Standing still: silent.
//               Its self variable noiseLevel is the radius it is making now (0: silent).
//               On demand: set the game variable noise to a radius (the player makes one noise that big, then it resets to 0),
//               or send it 📨 "make noise" (set its variable noiseRadius first for a size; blank: the loud radius).
//   👂 LISTENERS a node that "Listens" hears any noise whose circle reaches it (radius x "Hearing"%). It turns to the source,
//               sets its self variables investigateX and investigateY, state = 'investigating', 📨 "heard noise" (to this copy),
//               walks there (if "Goes to look" is on), waits "Looks around for" seconds, then goes home and state is put back.
//   🔵 RINGS    a ring grows from the source for each noise, drawn while "Show rings" is on or the node is the game's selected node.
// What it keeps: self.vars._na (a noise's circle, timers), and noiseLevel, state, investigateX, investigateY.
// The noises are passed along in a list on game.vars that is not saved (_nreg).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

export const ROLES = ['listens', 'makes', 'both'] as const;
export const roleOf = (s: Settings) => ((ROLES as readonly string[]).includes(text(s.role)) ? text(s.role) : 'listens');
const loudOf = (s: Settings) => num(s.loud, 300, 0, 20000);
const quietOf = (s: Settings) => num(s.quiet, 120, 0, 20000);
const sneakOf = (s: Settings) => num(s.sneakRadius, 0, 0, 20000);
const runOf = (s: Settings) => num(s.runSpeed, 140, 1, 20000);
const gapOf = (s: Settings) => num(s.gap, 0.4, 0.05, 60);
const lastsOf = (s: Settings) => num(s.lasts, 0.5, 0.05, 30);
const hearOf = (s: Settings) => num(s.hearing, 100, 0, 1000) / 100;
const waitOf = (s: Settings) => num(s.wait, 4, 0, 3600);
const speedOf = (s: Settings) => num(s.speed, 70, 1, 5000);
const KEY = (s: Settings) => text(s.sneakKey);
const START = '{ out: null, mode: 0, wait: 0, cap: 0, prev: \'\', gap: 0, heard: {}, home: null, lx: undefined, ly: undefined }';
const STATE = `const A = self.vars._na || (self.vars._na = ${START});`;
/** (code) the shared list of makers, and emit(r): this node makes a noise of radius r now. */
function emitCode(s: Settings): string {
  return lines(
    "let R = game.vars._nreg;",
    "if (!R) { Object.defineProperty(game.vars, '_nreg', { value: { list: [], seq: 0 }, enumerable: false, writable: true }); R = game.vars._nreg; }",
    'const emit = (r) => {',
    '  if (!(r > 0)) return;',
    '  if (!R.list.includes(self)) R.list.push(self);',
    `  A.out = { x: self.cx, y: self.cy, r: r, ttl: ${lit(lastsOf(s))}, life: ${lit(lastsOf(s))}, stamp: ++R.seq };`,
    '};',
  );
}

function createCode(s: Settings): string {
  return lines(
    '// 🔊 Noise alert: its state, its home place, and the variables noiseLevel (radius it makes now) and state',
    '{',
    `  self.vars._na = ${START};`,
    '  self.vars._na.home = { x: self.x, y: self.y };',
    '  self.vars.noiseLevel = 0;',
    '  self.vars.investigateX = self.cx;',
    '  self.vars.investigateY = self.cy;',
    `  if (self.vars.state === undefined) self.vars.state = 'idle';`,
    '}',
  );
}

function makerCode(s: Settings): string {
  const key = KEY(s);
  return lines(
    '// 🔊 makes noise: running loud, walking quiet, sneaking silent',
    'if (A.out) A.out.ttl -= dt;',
    'if (A.lx === undefined) { A.lx = self.x; A.ly = self.y; }',
    'const sp = dt > 0 ? Math.hypot(self.x - A.lx, self.y - A.ly) / dt : 0;',
    'A.lx = self.x; A.ly = self.y;',
    `const sneaking = Number(game.vars.sneak) > 0 || game.vars.sneak === true || Number(self.vars.sneak) > 0${key ? ` || !!game.keyHeld(${q(key)})` : ''};`,
    'const moving = sp > 8;',
    `const level = !moving ? 0 : sneaking ? ${lit(sneakOf(s))} : sp > ${lit(runOf(s))} ? ${lit(loudOf(s))} : ${lit(quietOf(s))};`,
    'self.vars.noiseLevel = level;',
    'A.gap -= dt;',
    `if (level > 0 && A.gap <= 0) { A.gap = ${lit(gapOf(s))}; emit(level); }`,
    '// a noise the game asks for: the variable noise is a radius',
    'if (game.controlled === self && Number(game.vars.noise) > 0) { emit(Number(game.vars.noise)); game.vars.noise = 0; }',
  );
}

function listenCode(s: Settings): string {
  const goes = bool(s.goes);
  return lines(
    '// 👂 listens: any maker\'s fresh noise whose circle reaches this middle',
    `const ears = ${lit(hearOf(s))};`,
    'for (const m of R.list) {',
    '  if (m === self || !m.alive || !m.vars._na) continue;',
    '  const o = m.vars._na.out;',
    '  if (!o || o.ttl <= 0 || A.heard[m.id] === o.stamp) continue;',
    '  const dx = o.x - self.cx, dy = o.y - self.cy, d = Math.hypot(dx, dy);',
    '  if (d > o.r * ears) continue;',
    '  A.heard[m.id] = o.stamp;',
    '  if (A.mode === 0) A.prev = String(self.vars.state === undefined ? \'idle\' : self.vars.state);',
    '  if (d >= 1) self.direction = Math.atan2(-dy, dx) * 180 / Math.PI;',
    '  self.vars.investigateX = o.x; self.vars.investigateY = o.y;',
    "  self.vars.state = 'investigating';",
    '  A.mode = 1; A.arrived = d < 12 || ' + (goes ? 'false' : 'true') + ';',
    `  A.wait = ${lit(waitOf(s))}; A.cap = ${lit(waitOf(s))} + (${goes ? `d / ${lit(speedOf(s))}` : '0'}) * 2 + 1;`,
    "  game.send('heard noise', self);",
    '}',
    '// 🔎 going to look, waiting, then going home',
    'if (A.mode === 1) {',
    '  A.cap -= dt;',
    goes && lines(
      '  if (!A.arrived) {',
      '    const dx = self.vars.investigateX - self.cx, dy = self.vars.investigateY - self.cy, d = Math.hypot(dx, dy);',
      `    if (d <= 12) A.arrived = true; else { const st = Math.min(d, ${lit(speedOf(s))} * dt); self.x += dx / d * st; self.y += dy / d * st; self.direction = Math.atan2(-dy, dx) * 180 / Math.PI; }`,
      '  }',
    ),
    '  if (A.arrived) A.wait -= dt;',
    `  if (A.wait <= 0 || A.cap <= 0) { A.mode = ${goes ? 2 : 0}; ${goes ? '' : "self.vars.state = A.prev; game.send('lost interest', self);"} }`,
    '} else if (A.mode === 2) {',
    '  const h = A.home || { x: self.x, y: self.y }, dx = h.x - self.x, dy = h.y - self.y, d = Math.hypot(dx, dy);',
    "  self.vars.state = 'returning';",
    `  if (d <= 4) { self.x = h.x; self.y = h.y; A.mode = 0; self.vars.state = A.prev; game.send('lost interest', self); }`,
    `  else { const st = Math.min(d, ${lit(speedOf(s))} * dt); self.x += dx / d * st; self.y += dy / d * st; self.direction = Math.atan2(-dy, dx) * 180 / Math.PI; }`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const role = roleOf(s);
  return lines(
    '// 🔊 Noise alert: make noise and/or hear it',
    '{',
    indent(STATE),
    '  const dt = Math.min(0.1, game.dt || 1 / 60);',
    indent(emitCode(s)),
    role !== 'listens' && indent(makerCode(s)),
    role !== 'makes' && indent(listenCode(s)),
    '}',
  );
}

function messageCode(s: Settings): string {
  return lines(
    '// 🔊 Noise alert: 📨 "make noise" -- one noise of radius noiseRadius (blank: the loud radius)',
    '{',
    indent(STATE),
    indent(emitCode(s)),
    `  const r = Number(self.vars.noiseRadius) > 0 ? Number(self.vars.noiseRadius) : ${lit(loudOf(s))};`,
    '  self.vars.noiseRadius = 0;',
    '  emit(r);',
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// 🔊 Noise alert: the ring of each noise (shown, or when this node is the selected one), and a ? over a guard who investigates',
    '{',
    indent(STATE),
    '  const sel = game.selected === self || (Array.isArray(game.selected) && game.selected.includes(self)) || (!!game.selected && game.selected.id === self.id);',
    '  if (draw.ctx && !draw.map) {',
    `    if (A.out && A.out.ttl > 0 && (${bool(s.showRings) ? 'true' : 'false'} || sel)) {`,
    '      const o = A.out, f = 1 - o.ttl / o.life, ctx = draw.ctx;',
    '      ctx.save();',
    '      ctx.beginPath();',
    '      ctx.arc(o.x, o.y, Math.max(1, o.r * f), 0, Math.PI * 2);',
    "      ctx.strokeStyle = 'rgba(255,200,60,' + (0.9 * (1 - f)).toFixed(3) + ')';",
    '      ctx.lineWidth = 2;',
    '      ctx.stroke();',
    '      ctx.restore();',
    '    }',
    "    if (A.mode === 1 && draw.icon) draw.icon('❓', self.cx - 7, self.y - 18, 16);",
    '  }',
    '}',
  );
}

export const noiseAlert: BehaviourDef = {
  id: 'noiseAlert',
  icon: '🔊',
  name: 'Noise alert',
  group: '🧠 Thinking (AI)',
  what: 'Stealth sound: running is loud, walking quiet, sneaking silent; guards hear noise inside its radius, turn toward it, go and investigate, then return.',
  words: 'noise alert sound hear hearing listen listener guard stealth sneak sneaking run loud quiet silent footsteps investigate suspicious radius ring distract throw rock make noise',
  help: [
    'Give it to the player or any node that MAKES noise, and to the guards that LISTEN (or both). Moving makes a footstep noise every little while: running (faster than “Run speed”) is loud, walking quiet, sneaking silent. Standing still is silent. Its variable noiseLevel is the radius it makes now.',
    'It sneaks while the game variable sneak is on (or the node’s own sneak variable), or while the key you name is held.',
    'Any other noise: set the game variable noise to a radius (the player makes one noise that size, then it goes back to 0), or send it 📨 “make noise” (set its variable noiseRadius first, or it uses the loud radius).',
    'A listener whose middle is inside a noise’s circle (times “Hearing”%) hears it: it turns toward it, sets its variables investigateX and investigateY, state = “investigating”, and 📨 “heard noise” goes to this copy. It walks there (“Goes to look”), looks around for the set time, then goes back home and state is put back; 📨 “lost interest”.',
    'Rings grow from each noise while “Show rings” is on, or when the node is the game’s selected node. Walls do not block sound here.',
  ],
  settings: [
    { key: 'role', label: 'This node', kind: 'choice', default: 'listens', options: [['listens', '👂 Listens (a guard)'], ['makes', '🔊 Makes noise (the player)'], ['both', '↔ Both']] },
    { key: 'loud', label: 'Running noise radius (px)', kind: 'number', default: 300, min: 0, max: 20000, shown: (s) => roleOf(s) !== 'listens', hint: 'Also the radius of a “make noise” message with no size.' },
    { key: 'quiet', label: 'Walking noise radius (px)', kind: 'number', default: 120, min: 0, max: 20000, shown: (s) => roleOf(s) !== 'listens' },
    { key: 'sneakRadius', label: 'Sneaking noise radius (px)', kind: 'number', default: 0, min: 0, max: 20000, shown: (s) => roleOf(s) !== 'listens', hint: '0: silent.' },
    { key: 'runSpeed', label: 'Running above (px per second)', kind: 'number', default: 140, min: 1, max: 20000, shown: (s) => roleOf(s) !== 'listens' },
    { key: 'sneakKey', label: 'Sneaks while key held', kind: 'text', default: '', blank: 'only the variable sneak', shown: (s) => roleOf(s) !== 'listens', hint: 'A key name, e.g. "Control".' },
    { key: 'gap', label: 'A footstep every (s)', kind: 'number', default: 0.4, min: 0.05, max: 60, shown: (s) => roleOf(s) !== 'listens' },
    { key: 'lasts', label: 'A noise can be heard for (s)', kind: 'number', default: 0.5, min: 0.05, max: 30 },
    { key: 'hearing', label: 'Hearing (%)', kind: 'number', default: 100, min: 0, max: 1000, shown: (s) => roleOf(s) !== 'makes', hint: '50: only half the noise’s radius.' },
    { key: 'goes', label: 'Goes to look', kind: 'bool', default: true, shown: (s) => roleOf(s) !== 'makes', hint: 'Off: it only turns and sets the variables.' },
    { key: 'speed', label: 'Walks at (px per second)', kind: 'number', default: 70, min: 1, max: 5000, shown: (s) => roleOf(s) !== 'makes' && bool(s.goes) },
    { key: 'wait', label: 'Looks around for (s)', kind: 'number', default: 4, min: 0, max: 3600, shown: (s) => roleOf(s) !== 'makes' },
    { key: 'showRings', label: 'Show noise rings', kind: 'bool', default: false, hint: 'Always. Off: only for the selected node.' },
  ],
  summary: (s) => roleOf(s) === 'listens'
    ? `🔊 listens (${lit(hearOf(s) * 100)}%) · looks ${lit(waitOf(s))} s`
    : `🔊 ${roleOf(s) === 'both' ? 'makes + hears' : 'makes noise'} · run ${lit(loudOf(s))} · walk ${lit(quietOf(s))} · sneak ${lit(sneakOf(s))} px`,
  warn: (s, obj) => (obj.grid ? '🔲 It’s a board: the noise is made at the whole board’s middle.' : roleOf(s) !== 'listens' && roleOf(s) !== 'makes' ? null : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('message', [code(messageCode(s))], 'make noise'),
  ],
  optional: [
    { key: 'heard', icon: '👂', label: 'When it hears noise', help: 'A noise reached it: a “?” sound, an animation.', make: () => messageEvent('heard noise', '🔊 Noise alert sends "heard noise" to this copy when it hears a noise.\nIt is state = "investigating"; investigateX / investigateY is the place. Your blocks go under this line.') },
    { key: 'lost', icon: '😌', label: 'When it loses interest', help: 'It has looked and is back to what it was doing.', make: () => messageEvent('lost interest', '🔊 Noise alert sends "lost interest" to this copy when it is done investigating.\nYour blocks go under this line.') },
  ],
};
