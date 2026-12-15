// behaviours/swimming.ts
// ------------------------------------------------------------
// 🏊 SWIMMING: when the copy's CENTRE is in water it swims -- slower, floatier, and (if you like) it has to come up for air.
//   - WATER is a tile whose name contains the "Water tag" (default "water", any case) under its centre, or a node with
//     that name whose box holds its centre (as 🎣 Fishing finds water).
//   - 🐢 speed       its self.hspeed / self.vspeed are scaled by "Swim speed (%)" just before the game moves it, and given
//                    back in "Every frame, last" (the ☠ Status effects way: the movement behaviour never sees the scaled
//                    speed as a knockback). PUT IT BELOW THE MOVEMENT BEHAVIOUR on the node. It does NOT touch
//                    self.vars.speedScale (☠ Status effects owns it), so the two multiply when both are on.
//   - 🦘 platformer  with 🦘 Platformer character (self.vars._plat) gravity is cut by "Buoyancy" (0 normal .. 100 none),
//                    what falls is slowed (water drag) and JUMP (Up / W / Space / Pad A, or the Jump action) becomes a swim-up
//                    stroke: held, it rises at "Stroke (px/frame)" (scaled by the swim speed). Out of the water the
//                    gravity it had is put back. Without a platformer (top-down) nothing vertical is changed but the speed.
//   - 🫧 breath      "Breath (seconds)" 0 = infinite. Else self.vars.oxygen counts down underwater (self.vars.oxygenMax is the
//                    most) and refills in about 2 s in the air. At 0 it is "out of breath": every second it is hurt by "Drown
//                    damage" (its variable damage, then 📨 "damage" to itself, as 🪤 Trap does for ❤️ Health & damage).
// Variables: self.vars.swimming (true / false), oxygen, oxygenMax.
// It tells this copy 📨 "splash" (it entered or left the water), "swimming" (it began to swim) and "out of breath".
// What it keeps: self.vars._swim = { in, g0, scaled, rawH, rawV, setH, setV, hurtAt, empty }.
// Events (Custom code): ✨ created, 🔁 every frame, 🌇 every frame (last).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

const waterOf = (s: Settings) => text(s.waterTag) || 'water';
const speedOf = (s: Settings) => num(s.speed, 55, 1, 300);
const buoyOf = (s: Settings) => num(s.buoyancy, 60, 0, 100);
const strokeOf = (s: Settings) => num(s.stroke, 3, 0, 50);
const breathOf = (s: Settings) => num(s.breath, 0, 0, 3600);
const drownOf = (s: Settings) => num(s.drown, 1, 0, 1e6);

function createCode(s: Settings): string {
  return lines(
    '// 🏊 Swimming: what it keeps (in the water, its gravity before it entered, the speed it gave back later, the last drowning hit)',
    'self.vars._swim = { in: false, g0: null, scaled: false, rawH: 0, rawV: 0, setH: 0, setV: 0, hurtAt: -1e9, empty: false };',
    'self.vars.swimming = false;',
    breathOf(s) > 0 && lines(
      `self.vars.oxygenMax = ${lit(breathOf(s))};`,
      `self.vars.oxygen = ${lit(breathOf(s))};`,
    ),
  );
}

function stepCode(s: Settings): string {
  const tag = waterOf(s).toLowerCase(), breath = breathOf(s);
  return lines(
    `// 🏊 Swimming: in water (a tile or a node named "${tag}" under its centre) it swims: slower, floatier${breath > 0 ? ', and it needs air' : ''}`,
    'if (self.vars._swim) {',
    '  const sw = self.vars._swim, dt = Math.min(0.1, Number(game.dt) || 1 / 60), k = dt * 60;',
    `  const isWater = (x, y) => String(game.tileAt(x, y) || '').toLowerCase().includes(${q(tag)});`,
    `  let wet = isWater(self.cx, self.cy);`,
    `  if (!wet) for (const o of game.all(${q(waterOf(s))})) {`,
    '    if (!o || o === self || !o.alive) continue;',
    '    if (Math.abs(o.cx - self.cx) <= o.w / 2 && Math.abs(o.cy - self.cy) <= o.h / 2) { wet = true; break; }',
    '  }',
    '  const p = self.vars._plat;',
    '  if (wet && !sw.in) {',
    '    // 💦 in',
    '    sw.in = true; self.vars.swimming = true;',
    '    if (p && !(game.is3d)) { sw.g0 = self.gravity; self.gravity = sw.g0 * (1 - ' + lit(buoyOf(s)) + ' / 100); }',
    "    game.send('splash', self); game.send('swimming', self);",
    '  } else if (!wet && sw.in) {',
    '    // 💦 out: its gravity back',
    '    sw.in = false; self.vars.swimming = false;',
    '    if (sw.g0 !== null) { self.gravity = sw.g0; sw.g0 = null; }',
    "    game.send('splash', self);",
    '  }',
    '  if (sw.in) {',
    `    const f = ${lit(speedOf(s))} / 100;`,
    '    if (p && !game.is3d) {',
    '      // 🦘 water drag on its fall / rise, and jump is a swim-up stroke while it is held',
    '      self.vspeed *= Math.pow(0.85, k);',
    "      const up = game.keyHeld('Up') || game.keyHeld('W') || game.keyHeld('Space') || game.keyHeld('Pad A') || (game.action && game.action('Jump'));",
    '      if (up) {',
    `        self.vspeed = -${lit(strokeOf(s))} * f;`,
    '        p.jumping = false; p.cut = true;',
    '      }',
    '    }',
    '    // 🐢 the speed it goes at in water, scaled just before the game moves it (given back in "Every frame, last")',
    '    sw.rawH = self.hspeed; sw.rawV = self.vspeed;',
    '    self.hspeed = self.hspeed * f;',
    '    if (!p) self.vspeed = self.vspeed * f;',
    '    sw.setH = self.hspeed; sw.setV = self.vspeed; sw.scaled = true;',
    '  }',
    breath > 0 && lines(
      `  // 🫧 air: ${lit(breath)} s underwater; back in about 2 s above it`,
      `  const most = Number(self.vars.oxygenMax) > 0 ? Number(self.vars.oxygenMax) : ${lit(breath)};`,
      '  if (!Number.isFinite(Number(self.vars.oxygen))) self.vars.oxygen = most;',
      '  if (sw.in) {',
      '    self.vars.oxygen = Math.max(0, Number(self.vars.oxygen) - dt);',
      '    if (self.vars.oxygen <= 0) {',
      "      if (!sw.empty) { sw.empty = true; game.send('out of breath', self); }",
      '      // 🩹 a drowning hit a second: self.vars.damage is the amount, 📨 "damage" goes to itself',
      '      if (game.time - sw.hurtAt >= 1 && !(self.vars._health && self.vars._health.out)) {',
      '        sw.hurtAt = game.time;',
      `        const drown = ${lit(drownOf(s))};`,
      "        // (Health ignores a hit sent by itself, so the water hits it: a stand-in sender, its own damage untouched)",
      "        if (drown > 0) { const was = game.curSelf; game.curSelf = { vars: { damage: drown }, alive: true, drown: true, x: self.x, y: self.y }; try { game.send('damage', self); } finally { game.curSelf = was; } }",
      '      }',
      '    }',
      '  } else {',
      '    self.vars.oxygen = Math.min(most, Number(self.vars.oxygen) + most / 2 * dt);',
      '    sw.empty = false;',
      '  }',
    ),
    '}',
  );
}

const stepEndCode = () => lines(
  '// 🏊 Swimming: the speed given back (unless something changed it meanwhile: a bounce, a wall stopping it)',
  '{',
  '  const sw = self.vars._swim;',
  '  if (sw && sw.scaled) {',
  '    if (self.hspeed === sw.setH) self.hspeed = sw.rawH;',
  '    if (self.vspeed === sw.setV && !self.vars._plat) self.vspeed = sw.rawV;',
  '    sw.scaled = false;',
  '  }',
  '}',
);

export const swimming: BehaviourDef = {
  id: 'swimming',
  icon: '🏊',
  name: 'Swimming',
  group: '🏃 Moving',
  what: 'In water it swims: slower, floatier, jump becomes a swim-up stroke, and it can run out of breath.',
  words: 'swimming swim water dive diving underwater drown drowning breath oxygen air bubbles buoyancy float sink splash lake pond river sea ocean tile',
  help: [
    'Put it on the hero, BELOW the movement behaviour. Water is a tile whose name contains the “Water tag” (default “water”) under the hero’s centre, or a node with that name whose box holds it.',
    'In water its speed is scaled by “Swim speed”. With 🦘 Platformer character gravity is cut by “Buoyancy” (100 = none), falling is slowed, and jump (Up, W, Space, the Jump action) swims up while it is held.',
    'Breath: seconds it can stay under (0 = forever). self.vars.oxygen counts down (oxygenMax is the most) and refills in the air. At 0 it is hurt once a second by “Drown damage” (📨 “damage” to itself, as ❤️ Health & damage takes it).',
    'It sets self.vars.swimming and tells this copy 📨 splash (in or out), swimming and out of breath. It never touches speedScale.',
  ],
  settings: [
    { key: 'waterTag', label: 'Water tag (tile or node name)', kind: 'text', default: 'water' },
    { key: 'speed', label: 'Swim speed (%)', kind: 'number', default: 55, min: 1, max: 300 },
    { key: 'buoyancy', label: 'Buoyancy (0 to 100)', kind: 'number', default: 60, min: 0, max: 100, hint: 'Platformer: how much of its gravity the water takes away.' },
    { key: 'stroke', label: 'Stroke (px a frame)', kind: 'number', default: 3, min: 0, max: 50, hint: 'Platformer: the speed up while jump is held.' },
    { key: 'breath', label: 'Breath (seconds, 0 = infinite)', kind: 'number', default: 0, min: 0, max: 3600 },
    { key: 'drown', label: 'Drown damage (a second)', kind: 'number', default: 1, min: 0, max: 1000000, shown: (s) => breathOf(s) > 0 },
  ],
  summary: (s) => `“${waterOf(s)}” · ${lit(speedOf(s))}% speed · buoyancy ${lit(buoyOf(s))}${breathOf(s) > 0 ? ` · ${lit(breathOf(s))} s of air` : ''}`,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode())]),
  ],
  optional: [
    { key: 'splash', icon: '💦', label: 'When it enters or leaves water', help: 'A splash: a sound, a particle burst.', make: () => messageEvent('splash', '🏊 Swimming sends "splash" when it enters or leaves the water. Your blocks go under this line.') },
    { key: 'swimming', icon: '🏊', label: 'When it begins to swim', help: 'It is in the water.', make: () => messageEvent('swimming', '🏊 Swimming sends "swimming" when it begins to swim. Your blocks go under this line.') },
    { key: 'breath', icon: '🫧', label: 'When it is out of breath', help: 'The air ran out.', make: () => messageEvent('out of breath', '🏊 Swimming sends "out of breath" when its air runs out. Your blocks go under this line.') },
  ],
};
