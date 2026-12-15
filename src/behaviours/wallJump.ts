// behaviours/wallJump.ts
// ------------------------------------------------------------
// 🧗 WALL JUMP: in a platformer the hero in the air against a wall slides slowly down it and can jump off it.
//   - A WALL is a tile (or a node) whose name contains the "Wall tag" (default "wall", any case) right beside the hero (a tile
//     level with its top, middle or foot, on its left or right; or a node with that name whose box touches it there).
//   - SLIDE: in the air, touching a wall and falling faster than "Slide speed (px a frame)", its fall is held to that speed
//     (on a wall, not on the ground). With "Only while pushing toward the wall" it slides only while the player pushes that way.
//     self.vars.wallSliding is true while it does.
//   - KICK: JUMP (Space, Up / W, a controller's A, the Jump action: read raw, so the hero need not be the controlled one) while
//     touching a wall in the air kicks off it: self.vspeed = -"Jump power (px a frame)", and sideways away from the wall at
//     "Kick away (px a frame)", held for a moment (the platformer would run it back to the wall at once).
//   - "Most wall jumps before landing" (0 = no limit) counts the kicks since it last stood on the ground; at the most it can still
//     slide but the press does nothing.
//   - Top-down (no 🦘 Platformer character): nothing.
// PUT IT BELOW THE PLATFORMER on the node.
// Variables: self.vars.wallSliding (true / false), wallJumps (kicks since it last landed).
// It tells this copy 📨 "wall slide" (as it starts to slide) and "wall jumped". What it keeps: self.vars._wj.
// Events (Custom code): ✨ created, 🔁 every frame.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const wallOf = (s: Settings) => text(s.wallTag) || 'wall';
const slideOf = (s: Settings) => num(s.slideSpeed, 1, 0, 50);
const powerOf = (s: Settings) => num(s.jumpPower, 7, 0, 100);
const kickOf = (s: Settings) => num(s.kickAway, 4, 0, 100);
const mostOf = (s: Settings) => Math.round(num(s.maxJumps, 0, 0, 1000));
const holdOf = (s: Settings) => bool(s.pushToSlide);

function createCode(): string {
  return lines(
    '// 🧗 Wall jump: what it keeps (sliding or not, kicks since it last landed, the sideways speed held after a kick)',
    'self.vars._wj = { sliding: false, count: 0, lockUntil: -1e9, lockH: 0 };',
    'self.vars.wallSliding = false;',
    'self.vars.wallJumps = 0;',
  );
}

function stepCode(s: Settings): string {
  const wall = wallOf(s).toLowerCase(), most = mostOf(s);
  return lines(
    `// 🧗 Wall jump: against a "${wall}" in the air it slides at ${lit(slideOf(s))} px a frame and Jump kicks off it${most > 0 ? ` (${most} at most before landing)` : ''}`,
    'if (self.vars._wj) {',
    '  const m = self.vars._wj, p = self.vars._plat, now = game.time;',
    '  const cell = (game.roomTiles && game.roomTiles.size) || 40;',
    '  // is there a wall at a place: a tile, or a node, whose name holds the tag',
    '  const hit = (tag, x, y) => {',
    '    if (String(game.tileAt(x, y) || \'\').toLowerCase().includes(tag)) return true;',
    '    for (const o of game.all(tag)) {',
    '      if (!o || o === self || !o.alive) continue;',
    '      if (Math.abs(o.cx - x) <= o.w / 2 && Math.abs(o.cy - y) <= o.h / 2) return true;',
    '    }',
    '    return false;',
    '  };',
    '  const stopSliding = () => { if (m.sliding) { m.sliding = false; self.vars.wallSliding = false; } };',
    '  if (!p || game.is3d) {',
    '    // (top-down: no walls to slide on)',
    '    stopSliding();',
    '  } else if (p.ground) {',
    '    // landed: the kicks are counted again',
    '    m.count = 0; self.vars.wallJumps = 0; stopSliding(); m.groundedAt = now; m.lastAj = 0;',
    '  } else {',
    '    // 🔎 a wall beside it: -1 on its left, 1 on its right, 0 none',
    '    const reach = self.w / 2 + 2, ys = [self.y + 2, self.cy, self.y + self.h - 2];',
    '    let side = 0;',
    `    for (const dir of [1, -1]) { if (ys.some((y) => hit(${q(wall)}, self.cx + dir * reach, y))) { side = dir; break; } }`,
    '    if (side === 0) stopSliding();',
    '    const jumpKey = (game.keyPressedRaw && (game.keyPressedRaw(\'Space\') || game.keyPressedRaw(\'Up\') || game.keyPressedRaw(\'W\') || game.keyPressedRaw(\'Pad A\'))) || (game.actionPressed && game.actionPressed(\'Jump\'));',
    '    // (a press right after leaving the ground is the platformer\'s own jump, not a wall kick)',
    '    const fresh = now - (m.groundedAt === undefined ? -1e9 : m.groundedAt) > 0.08;',
    '    if (side !== 0 && jumpKey && fresh && ' + (most > 0 ? `m.count < ${most}` : 'true') + ') {',
    '      // 🧗 kick off the wall: up, and away from it',
    `      self.vspeed = -${lit(powerOf(s))};`,
    `      m.lockH = -side * ${lit(kickOf(s))}; self.hspeed = m.lockH; m.lockUntil = now + 0.18;`,
    '      p.jumping = true; p.cut = false; p.pressAt = -1e9;',
    '      if (p.airJumps > (m.lastAj || 0)) p.airJumps = m.lastAj || 0; // (the platformer\'s air jump this frame is given back)',
    '      m.count += 1; self.vars.wallJumps = m.count; stopSliding();',
    "      game.send('wall jumped', self);",
    '    } else if (side !== 0) {',
    '      // 🛝 slide: the fall held to the slide speed (the game adds its gravity after this, so the cap is gravity less)',
    '      const g = Number(self.gravity) || 0, push = game.joy.x * side > 0.3 || (game.keyHeld(side > 0 ? \'Right\' : \'Left\')) ;',
    `      const sliding = self.vspeed >= 0 && ${holdOf(s) ? 'push' : 'true'};`,
    '      if (sliding) {',
    `        self.vspeed = Math.min(self.vspeed, Math.max(0, ${lit(slideOf(s))} - g));`,
    "        if (!m.sliding) { m.sliding = true; self.vars.wallSliding = true; game.send('wall slide', self); }",
    '      } else stopSliding();',
    '    }',
    '    // a kick holds its speed away from the wall for a moment (the platformer would run it back at once)',
    '    if (now < m.lockUntil) self.hspeed = m.lockH;',
    '    m.lastAj = p.airJumps;',
    '  }',
    '}',
  );
}

export const wallJump: BehaviourDef = {
  id: 'wallJump',
  icon: '🧗',
  name: 'Wall jump',
  group: '🏃 Moving',
  what: 'Slides slowly down a wall in the air and kicks off it with Jump, away from the wall.',
  words: 'wall jump walljump wall slide wall cling kick off wall slide down wall climb jump away platformer celeste meat boy',
  help: [
    'Put it on the hero, BELOW 🦘 Platformer character. A wall is a tile whose name contains the “Wall tag” (default “wall”) right beside the hero, or a node with that name touching its side.',
    'In the air against a wall it slides down at “Slide speed” (px a frame) instead of falling. Jump (Space, Up / W, the Jump action, a controller’s A) kicks it off the wall: up at “Jump power” and away from the wall at “Kick away”.',
    '“Most wall jumps before landing” limits the kicks until it stands on the ground again (0 = no limit). In a top-down game it does nothing.',
    'It sets self.vars.wallSliding and wallJumps, and tells this copy 📨 wall slide and wall jumped.',
  ],
  settings: [
    { key: 'wallTag', label: 'Wall tag (tile or node name)', kind: 'text', default: 'wall' },
    { key: 'slideSpeed', label: 'Slide speed (px a frame)', kind: 'number', default: 1, min: 0, max: 50 },
    { key: 'jumpPower', label: 'Jump power (px a frame)', kind: 'number', default: 7, min: 0, max: 100 },
    { key: 'kickAway', label: 'Kick away (px a frame)', kind: 'number', default: 4, min: 0, max: 100 },
    { key: 'maxJumps', label: 'Most wall jumps before landing (0 = no limit)', kind: 'number', default: 0, min: 0, max: 1000 },
    { key: 'pushToSlide', label: 'Only slide while pushing toward the wall', kind: 'bool', default: false },
  ],
  summary: (s) => `“${wallOf(s)}” · slide ${lit(slideOf(s))} · jump ${lit(powerOf(s))} · kick ${lit(kickOf(s))}${mostOf(s) > 0 ? ` · ${mostOf(s)} at most` : ''}`,
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'slide', icon: '🛝', label: 'When it starts to slide', help: 'It touched a wall in the air.', make: () => messageEvent('wall slide', '🧗 Wall jump sends "wall slide" when it starts to slide down a wall. Your blocks go under this line.') },
    { key: 'jumped', icon: '🧗', label: 'When it jumps off a wall', help: 'A wall jump.', make: () => messageEvent('wall jumped', '🧗 Wall jump sends "wall jumped" when it kicks off a wall. Your blocks go under this line.') },
  ],
};
