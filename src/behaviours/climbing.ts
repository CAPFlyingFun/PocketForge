// behaviours/climbing.ts
// ------------------------------------------------------------
// 🧗 CLIMBING: in a platformer the hero grabs a ladder (or, if you give it stamina, a wall) and climbs it.
//   - LADDER is a tile whose name contains the "Ladder tag" (default "ladder", any case) under the hero's centre, or a node
//     with that name whose box holds its centre (detected as 🏊 Swimming finds water).
//   - GRAB: overlapping a ladder and pressing Up / W (or pushing the joystick up or down) it grabs on: its gravity is cut to
//     0 (given back on letting go), self.vspeed = -/+ "Climb speed" (px a frame) while Up / Down is held and 0 otherwise, and
//     its sideways speed is scaled by "Side speed (%)" (given back in "Every frame, last", as 🏊 Swimming and ☠ Status effects
//     do -- the movement behaviour never sees the scaled speed as a knockback). With "Snap to the ladder" its x is put on the
//     ladder's middle as it grabs on. A pressing Down on the ladder's foot, with the ground under it, lets go.
//   - LET GO: JUMP (Space, the Jump action, a controller's A: read raw, so the hero need not be the controlled one) hops off
//     with "Jump off (px a frame)" up and the way it is pushed; walking off the ladder's top or foot lets go too. It can't
//     grab the same ladder again for a third of a second.
//   - 🫱 WALLS: "Wall stamina (seconds)" above 0 lets it climb a tile or node whose name holds the "Wall tag" (under its centre
//     or beside it) too, for that many seconds; self.vars.climbStamina counts down (climbStaminaMax is the most), refills while
//     it stands on the ground, and at 0 it lets go. 0 = ladders only.
//   - Top-down (no 🦘 Platformer character): nothing -- self.vars.climbing stays false.
// PUT IT BELOW THE PLATFORMER on the node.
// Variables: self.vars.climbing (true / false), climbStamina, climbStaminaMax (with stamina).
// It tells this copy 📨 "grabbed ladder" and "let go". What it keeps: self.vars._climb.
// Events (Custom code): ✨ created, 🔁 every frame, 🌇 every frame (last).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const ladderOf = (s: Settings) => text(s.ladderTag) || 'ladder';
const wallOf = (s: Settings) => text(s.wallTag) || 'wall';
const speedOf = (s: Settings) => num(s.climbSpeed, 2, 0, 50);
const sideOf = (s: Settings) => num(s.sideSpeed, 40, 0, 300);
const staminaOf = (s: Settings) => num(s.stamina, 0, 0, 3600);
const jumpOffOf = (s: Settings) => num(s.jumpOff, 4, 0, 50);
const snapOf = (s: Settings) => (s.snap === undefined ? true : bool(s.snap));

function createCode(s: Settings): string {
  return lines(
    '// 🧗 Climbing: what it keeps (on a ladder or not, its gravity before it grabbed on, the sideways speed it gave back later)',
    'self.vars._climb = { on: false, g0: null, scaled: false, rawH: 0, setH: 0, letGoAt: -1e9, kind: "" };',
    'self.vars.climbing = false;',
    staminaOf(s) > 0 && lines(
      `self.vars.climbStaminaMax = ${lit(staminaOf(s))};`,
      `self.vars.climbStamina = ${lit(staminaOf(s))};`,
    ),
  );
}

function stepCode(s: Settings): string {
  const ladder = ladderOf(s).toLowerCase(), wall = wallOf(s).toLowerCase(), stamina = staminaOf(s);
  return lines(
    `// 🧗 Climbing: at a "${ladder}" ${stamina > 0 ? `(or a "${wall}", while the stamina lasts) ` : ''}it grabs on with Up / W, climbs, and jumps off`,
    'if (self.vars._climb) {',
    '  const c = self.vars._climb, p = self.vars._plat, now = game.time, dt = Math.min(0.1, Number(game.dt) || 1 / 60);',
    '  const cell = (game.roomTiles && game.roomTiles.size) || 40;',
    '  // what is at a place: a tile, or a node, whose name holds the tag -> its middle (x), else null',
    '  const find = (tag, x, y) => {',
    '    if (String(game.tileAt(x, y) || \'\').toLowerCase().includes(tag)) return { x: (Math.floor(x / cell) + 0.5) * cell };',
    '    for (const o of game.all(tag)) {',
    '      if (!o || o === self || !o.alive) continue;',
    '      if (Math.abs(o.cx - x) <= o.w / 2 && Math.abs(o.cy - y) <= o.h / 2) return { x: o.cx };',
    '    }',
    '    return null;',
    '  };',
    `  let spot = find(${q(ladder)}, self.cx, self.cy), kind = spot ? 'ladder' : '';`,
    stamina > 0 && lines(
      '  if (!spot) {',
      '    // 🫱 a wall under its centre, or beside it',
      '    const reach = self.w / 2 + 2;',
      `    for (const dx of [0, reach, -reach]) { const f = find(${q(wall)}, self.cx + dx, self.cy); if (f) { spot = f; kind = 'wall'; break; } }`,
      '  }',
    ),
    '  const upKey = game.keyHeld(\'Up\') || game.keyHeld(\'W\') || game.joy.y < -0.5;',
    '  const downKey = game.keyHeld(\'Down\') || game.keyHeld(\'S\') || game.joy.y > 0.5;',
    '  const jumpKey = (game.keyPressedRaw && (game.keyPressedRaw(\'Space\') || game.keyPressedRaw(\'Pad A\'))) || (game.actionPressed && game.actionPressed(\'Jump\'));',
    '  const letGo = () => {',
    '    c.on = false; self.vars.climbing = false; c.kind = \'\';',
    '    if (c.g0 !== null) { self.gravity = c.g0; c.g0 = null; }',
    "    game.send('let go', self);",
    '  };',
    '  if (!p || game.is3d) {',
    '    // (top-down: nothing to climb)',
    '    if (c.on) letGo();',
    '  } else {',
    stamina > 0 && lines(
      '    // 🫱 stamina: drains on a wall, refills on the ground',
      `    const most = Number(self.vars.climbStaminaMax) > 0 ? Number(self.vars.climbStaminaMax) : ${lit(stamina)};`,
      '    if (!Number.isFinite(Number(self.vars.climbStamina))) self.vars.climbStamina = most;',
      "    if (c.on && c.kind === 'wall') self.vars.climbStamina = Math.max(0, Number(self.vars.climbStamina) - dt);",
      '    else if (!c.on && p.ground) self.vars.climbStamina = Math.min(most, Number(self.vars.climbStamina) + most / 2 * dt);',
    ),
    '    const canGrab = now - c.letGoAt > 0.33',
    stamina > 0 ? '      && (kind !== \'wall\' || Number(self.vars.climbStamina) > 0);' : ';',
    '    if (!c.on && spot && canGrab && (upKey || (downKey && !p.ground))) {',
    '      // ✊ grab on',
    '      c.on = true; c.kind = kind; self.vars.climbing = true;',
    '      c.g0 = self.gravity; self.gravity = 0; self.vspeed = 0;',
    '      p.jumping = false; p.cut = true; p.pressAt = -1e9;',
    snapOf(s) && '      if (kind === \'ladder\') self.x = spot.x - self.w / 2;',
    "      game.send('grabbed ladder', self);",
    '    }',
    '    if (c.on) {',
    '      if (!spot || kind !== c.kind) {',
    '        // off the ladder\'s end (or the wall): let go',
    '        c.letGoAt = now; letGo();',
    '      } else if (jumpKey) {',
    '        // 🦘 jump off: up, and the way it is pushed',
    '        c.letGoAt = now; letGo();',
    `        self.vspeed = -${lit(jumpOffOf(s))};`,
    `        if (game.joy.x) self.hspeed = Math.sign(game.joy.x) * ${lit(jumpOffOf(s))} * 0.75;`,
    '        p.jumping = true; p.cut = false;',
    stamina > 0 && "        if (kind === 'wall') p.pressAt = -1e9;",
    stamina > 0 && '      } else if (c.kind === \'wall\' && Number(self.vars.climbStamina) <= 0) {',
    stamina > 0 && '        c.letGoAt = now; letGo();',
    '      } else if (downKey && !upKey && p.ground) {',
    '        // the foot of it: it steps off onto the ground',
    '        c.letGoAt = now; letGo();',
    '      } else {',
    '        // 🧗 climb: Up / Down set the speed, the gravity stays off, sideways is slowed (given back in "Every frame, last")',
    '        self.gravity = 0;',
    `        self.vspeed = (upKey ? -1 : 0) * ${lit(speedOf(s))} + (downKey ? 1 : 0) * ${lit(speedOf(s))};`,
    '        p.jumping = false; p.cut = true; p.pressAt = -1e9;',
    '        c.rawH = self.hspeed;',
    `        self.hspeed = self.hspeed * ${lit(sideOf(s))} / 100;`,
    '        c.setH = self.hspeed; c.scaled = true;',
    '      }',
    '    }',
    '  }',
    '}',
  );
}

const stepEndCode = () => lines(
  '// 🧗 Climbing: the sideways speed given back (unless something changed it meanwhile: a wall stopping it)',
  '{',
  '  const c = self.vars._climb;',
  '  if (c && c.scaled) {',
  '    if (self.hspeed === c.setH) self.hspeed = c.rawH;',
  '    c.scaled = false;',
  '  }',
  '}',
);

export const climbing: BehaviourDef = {
  id: 'climbing',
  icon: '🧗',
  name: 'Climbing',
  group: '🏃 Moving',
  what: 'Grabs a ladder (or a wall, with stamina) and climbs it: no gravity, Up and Down climb, jump lets go.',
  words: 'climbing climb ladder ladders vine rope wall climbing grab hang stamina up down platformer',
  help: [
    'Put it on the hero, BELOW 🦘 Platformer character. A ladder is a tile whose name contains the “Ladder tag” (default “ladder”) under the hero’s centre, or a node with that name whose box holds it.',
    'Overlapping a ladder and pressing Up / W it grabs on: gravity off, Up and Down climb at “Climb speed” (px a frame), sideways is slowed to “Side speed (%)”. With “Snap to the ladder” it moves onto the ladder’s middle as it grabs on.',
    'Jump (Space, the Jump action) lets go with a hop (“Jump off”), as does leaving the ladder at its top or foot. In a top-down game it does nothing: self.vars.climbing stays false.',
    'Wall stamina (seconds) above 0 also lets it climb tiles or nodes with the “Wall tag” until the stamina (self.vars.climbStamina) runs out; it refills on the ground. 0 = ladders only.',
    'It sets self.vars.climbing and tells this copy 📨 grabbed ladder and let go.',
  ],
  settings: [
    { key: 'ladderTag', label: 'Ladder tag (tile or node name)', kind: 'text', default: 'ladder' },
    { key: 'climbSpeed', label: 'Climb speed (px a frame)', kind: 'number', default: 2, min: 0, max: 50 },
    { key: 'sideSpeed', label: 'Side speed (%)', kind: 'number', default: 40, min: 0, max: 300, hint: 'How fast it moves sideways while on a ladder.' },
    { key: 'snap', label: 'Snap to the ladder', kind: 'bool', default: true, hint: 'Its x goes to the ladder’s middle as it grabs on.' },
    { key: 'jumpOff', label: 'Jump off (px a frame)', kind: 'number', default: 4, min: 0, max: 50 },
    { key: 'stamina', label: 'Wall stamina (seconds, 0 = ladders only)', kind: 'number', default: 0, min: 0, max: 3600 },
    { key: 'wallTag', label: 'Wall tag (tile or node name)', kind: 'text', default: 'wall', shown: (s) => staminaOf(s) > 0 },
  ],
  summary: (s) => `“${ladderOf(s)}” · ${lit(speedOf(s))} px a frame · ${lit(sideOf(s))}% side${staminaOf(s) > 0 ? ` · walls ${lit(staminaOf(s))} s` : ''}`,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode())]),
  ],
  optional: [
    { key: 'grabbed', icon: '✊', label: 'When it grabs a ladder', help: 'It is on the ladder.', make: () => messageEvent('grabbed ladder', '🧗 Climbing sends "grabbed ladder" when it grabs on. Your blocks go under this line.') },
    { key: 'letgo', icon: '🖐', label: 'When it lets go', help: 'It left the ladder or wall.', make: () => messageEvent('let go', '🧗 Climbing sends "let go" when it lets go. Your blocks go under this line.') },
  ],
};
