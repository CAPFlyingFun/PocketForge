// behaviours/humanControls.ts
// ------------------------------------------------------------
// 🧍 HUMAN CONTROLS: the player walks a person the way Galaxy Defenders: Motherlands walks its heroine (Joshua,
// 2026-12-03: "basic human controls tuned the same way you tuned them for GDM"; body/humanMove.ts, body/pace.ts).
//
//   • THE MOVE STICK'S FIVE RINGS (the left joystick, the arrow keys / WASD, or a controller): how far it's pushed
//     sets the pace, where it points steers. The centre stops; the inner ring eases DOWN a pace; the middle ring HOLDS
//     it; the outer-middle builds UP slowly; the outer ring quickly -- walk (1.1 m/s), jog (2.64), run (4.18), sprint
//     (6.05), never past its TOP PACE. Its box is as tall as the person: metres become room pixels by it.
//   • BY WHERE THE PLAYER LOOKS: the stick moves it relative to the view (up the stick: ahead of the camera), the body
//     a tank and the camera its turret: pulled back, it turns round and comes toward the camera. A DRAG across the
//     screen turns the view (GDM's; or the RIGHT stick, GDM's CAMERA stick): with a camera of its own on it (👁 first,
//     🧍 third person, 🎮 follow, 🎯 shoulder, 🔝 top), its own look (that camera looks along it, and tips up and down);
//     in a 3D room without one, the room's own view. A pinch zooms its 🎮 🎯 ↔️ 🔝 camera.
//   • It turns to the way it goes (GDM's body: 7 a second); standing with a camera on it, round to where the player
//     looks. A 3D model or a sprite sheet with directions turns; anything else is mirrored left / right.
//   • With 🩺 Body stats on it too, its stamina has a say: down to empty it keeps its pace, then stands WINDED (bent
//     over: the stick does nothing) until its breathing is back to 28 a minute, and gets its paces back one by one.
//     Pregnant, her paces are slower the further along she is.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                     its top pace
//   🔁 Every frame                       the view turned → the pace → turning → moving against walls → 📨 its moments
//   🌇 Every frame, last                 kept inside the room (when it's kept inside)
//   🎮 When the player stops controlling me   a copy that stands idle then stops where it is (playable nodes only)
//
// Read it anywhere: self.human.paceName ('Walk', 'Jog', 'Run', 'Sprint', 'Winded' or ''), .speed (mph), .level (0-4),
// .ring (0-4), .winded, .top ('walk'..'sprint': set it to change the top pace) -- {Player.human.paceName} in a UI text.
// It sends this copy 📨 "starts moving", "stops moving", "hit a wall" and "winded".
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { bool, code, event, indent, lines, messageEvent, q } from './make';
import { ANIM, GO, HELD, ROOM_EDGES, SWEEP, canBeCode, canBump, hasWalls, hasWhile, idleCode, insideCode, movesByStickItself, whileEvent } from './topDown';

/** The top paces, as the setting has them. */
const TOPS = ['walk', 'jog', 'run', 'sprint'] as const;
const topOf = (s: Settings) => (TOPS.includes(String(s.top) as (typeof TOPS)[number]) ? String(s.top) : 'sprint');

function createCode(s: Settings): string {
  return lines(
    '// 🧍 Human controls: its top pace -- the MOVE stick at its edge builds up to it and no further (change it any time:',
    '// self.human.top = \'jog\')',
    `self.human.top = ${q(topOf(s))};`,
  );
}

/** How the player turns the view: 👆 dragging across the screen (GDM's), 🕹 the right stick, or not at all. */
const lookOf = (s: Settings) => (s.look === 'stick' ? 'stick' : s.look === 'off' || s.look === false || s.look === 'false' ? 'off' : 'drag');

function stepCode(s: Settings): string {
  const walls = hasWalls(s), inside = bool(s.inside), bump = canBump(s), look = lookOf(s);
  const body = lines(
    look === 'drag' && lines(
      '// 🎥 a drag across the screen turns the view (Galaxy Defenders\', 0.15° a pixel: right looks right, down looks down):',
      '// with a camera of its own on it (first or third person, 🎮 follow, 🎯 shoulder, 🔝 top), its own look -- that',
      '// camera looks along it --; in a 3D room without one, the room\'s own view',
      'if (game.is3d) h.turnByDrag(game.lookDrag.x, game.lookDrag.y);',
    ),
    look === 'stick' && lines(
      '// 🎥 the right stick turns the view (Galaxy Defenders\' CAMERA stick, about 80° a second at a full push): with a',
      '// camera of its own on it (first or third person, 🎮 follow, 🎯 shoulder, 🔝 top), its own look -- that camera',
      '// looks along it --; in a 3D room without one, the room\'s own view',
      'if (game.is3d) {',
      '  const turn = game.stick(\'right\');',
      '  h.turnView(turn.x, turn.y, game.dt);',
      '}',
    ),
    '// 🕹 the MOVE stick: how far it\'s pushed sets the pace (its five rings), where it points steers -- turned with',
    '// where the player looks (up the stick: ahead of the view; pulled back, it turns round and comes toward you)',
    'const stick = game.stick(\'left\');',
    'const push = Math.min(1, Math.hypot(stick.x, stick.y));',
    'const way = h.wayOf(stick.x, stick.y);',
    'const len = Math.hypot(way.x, way.y);',
    '// 🏃 its pace moves on (walk, jog, run, sprint: its rings, its top pace, its body\'s stamina) and it says where to',
    '// go, room pixels a second (its box is as tall as the person: metres become pixels by it)',
    'const vel = h.step(game.dt, push, len ? way.x / len : 0, len ? way.y / len : 0);',
    '// 🔄 it faces the way its controls turn it (to the way it goes; standing with a camera on it, where you look): a',
    '// 3D model or a sprite sheet with directions turns, anything else is mirrored left / right (so it stays upright)',
    '{',
    '  const sheet = self.obj.sprite.shape === \'sheet\' && self.obj.sprite.sheet;',
    '  if (self.isModel || (sheet && sheet.directions > 1)) self.angle = h.facing;',
    '  else if (Math.abs(way.x) > 0.25 && push > 0) {',
    '    const artLeft = Math.cos(self.artFacing * Math.PI / 180) < 0;',
    '    self.flipX = (way.x < 0) !== artLeft;',
    '  }',
    '}',
    walls && canBeCode(s),
    '// 🧱 where it gets to this frame',
    'const f = Math.max(0.0001, game.dt * 60); // (this frame, in frames at 60 a second: the game moves it by px a frame)',
    'let x = self.x, y = self.y, hitX = false, hitY = false;',
    'const mx = vel.x * game.dt, my = vel.y * game.dt;',
    walls ? lines(GO, SWEEP, '}') : lines(
      '// (nothing stops it: it goes where it\'s going)',
      'x += mx;',
      'y += my;',
    ),
    inside && ROOM_EDGES,
    '// its speed for this frame: the game moves it by that once this copy\'s events have run (as it moves anything)',
    'self.hspeed = (x - self.x) / f;',
    'self.vspeed = (y - self.y) / f;',
    'const moving = Math.hypot(self.hspeed, self.vspeed) > 0.05;',
    bool(s.anim) && ANIM,
    `// 📨 it tells this copy when it sets off and when it stops${bump ? ', when it walks into a wall' : ''} and when it's winded (once each time)`,
    'const set = moving && !w.moving, stopped = !moving && w.moving;',
    bump && 'const bumped = (hitX || hitY) && !w.blocked;',
    'const winded = h.bentOver && !w.winded;',
    'w.moving = moving;',
    bump && 'w.blocked = hitX || hitY;',
    'w.winded = h.bentOver;',
    'if (set) game.send(\'starts moving\', self);',
    'if (stopped) game.send(\'stops moving\', self);',
    bump && 'if (bumped) game.send(\'hit a wall\', self);',
    'if (winded) game.send(\'winded\', self);',
  );
  return lines(
    '// 🧍 Human controls (Galaxy Defenders\'): the MOVE stick\'s five rings set its pace -- walk, jog, run, sprint -- and',
    '// where it points steers it, by where the player looks',
    '{',
    '  const w = self.vars._walk || (self.vars._walk = { moving: false, blocked: false, winded: false });',
    '  const h = self.human;',
    `  if (${HELD}) {`,
    '    // held by a finger (✋ Draggable), riding on something, on a path or on a board: that moves it -- it doesn\'t walk',
    '    h.stop();',
    '    if (w.moving) {',
    '      w.moving = false;',
    '      game.send(\'stops moving\', self);',
    '    }',
    '  } else {',
    indent(body, '    '),
    '  }',
    '}',
  );
}

const MOVING = 'self.vars._walk && self.vars._walk.moving';

export const humanControls: BehaviourDef = {
  id: 'humanControls',
  icon: '🧍',
  name: 'Human controls',
  group: '🏃 Moving',
  what: 'The player walks a person as in Galaxy Defenders: the MOVE stick’s five rings set its pace — walk, jog, run, sprint — steered by where you look.',
  words: 'human person people character controls player walk jog run sprint pace speed stick joystick rings move camera look view third first person tank turret galaxy defenders gdm stamina winded top pace',
  help: [
    'The player walks a person the way Galaxy Defenders: Motherlands walks its heroine. How far the MOVE stick (the left joystick, the arrow keys or WASD, or a controller) is pushed sets the pace, where it points steers: the centre stops, the inner ring eases down a pace, the middle ring holds it, the outer-middle builds up slowly and the outer ring quickly — walk 1.1 m/s, jog 2.64, run 4.18, sprint 6.05, never past its top pace. Its box is as tall as the person.',
    'It goes by where you look: up the stick is ahead of the view, and pulled back it turns round and comes toward you (the body a tank, the camera its turret; a sprint loses a pace turning round). Drag across the screen to turn the view (or the right stick, as you choose): with a camera of its own on it — 👁 first person, 🧍 third person, 🎮 Follow, 🎯 Over the shoulder, 🔝 Top — that camera looks where you look and tips up and down; in a 3D room without one, the room’s own view turns. Pinch to zoom a 🎮 🎯 ↔️ 🔝 camera.',
    'It turns to the way it goes, and standing with a camera on it comes round to face where you look (at once in first person). A 3D model or a sprite sheet with directions turns; anything else is mirrored left / right.',
    'With 🩺 Body stats on it too, its stamina has a say: it keeps its pace down to empty, then stands winded — the stick does nothing — until its breathing is back to 28 a minute, and gets its paces back one by one (a jog at 20% of its stamina, a run at 30%, a sprint at 40%). Pregnant, her paces slow the further along she is.',
    'Read it anywhere: self.human.paceName (Walk, Jog, Run, Sprint, Winded), .speed (mph), .level (0-4), .ring (0-4), .winded; set self.human.top = \'jog\' to change its top pace. It sends this copy 📨 starts moving, stops moving, hit a wall and winded.',
  ],
  settings: [
    { key: 'top', label: 'Top pace', kind: 'choice', default: 'sprint', options: [['walk', '🚶 Walk'], ['jog', '🏃 Jog'], ['run', '🏃‍♀️ Run'], ['sprint', '💨 Sprint']], hint: 'The MOVE stick at its edge builds up to it and no further.' },
    { key: 'look', label: 'Turn the view (3D rooms)', kind: 'choice', default: 'drag', options: [['drag', '👆 by dragging across the screen (Galaxy Defenders’)'], ['stick', '🕹 by the right stick'], ['off', '⛔ not at all']], hint: 'Pinch to zoom its 🎮 Follow, 🎯 Shoulder, ↔️ Side or 🔝 Top camera.' },
    { key: 'anim', label: 'Plays its “walk” while it moves, “idle” while it stands', kind: 'bool', default: true, hint: 'A sprite sheet’s animations with those words in their names. A 3D person walks, jogs, runs and sprints by itself.' },
    { key: 'solid', label: 'Stops at solid tiles', kind: 'bool', default: true },
    { key: 'walls', label: 'Can’t walk through', kind: 'object', default: '', blank: 'nothing' },
    { key: 'inside', label: 'Kept inside the room', kind: 'bool', default: true },
  ],
  summary: (s) => [
    `top ${topOf(s)}`,
    lookOf(s) === 'stick' ? 'right stick: view' : lookOf(s) === 'drag' ? 'drag: view' : '',
    !hasWalls(s) ? 'walks through everything' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    (obj as BehaviourHost).behaviours?.some((u) => (u.id === 'topDown' || u.id === 'vehicle' || u.id === 'platformer') && !u.off) ? 'Another movement behaviour is on it too: both move it by the joystick. Keep one of them.'
      : movesByStickItself(obj) ? 'Its own events move it by the joystick too: switch those off, or it’s moved twice.'
        : obj.solidTiles && !bool(s.solid) ? '🧱 Its node stops at solid tiles itself (its 🧱 setting), so it stops at them anyway.'
          : null,
  events: (s, obj) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    ...(bool(s.inside) ? [event('stepEnd', [code(insideCode('🧍 Human controls'))])] : []),
    ...(obj.playable ? [event('lostControl', [code(idleCode('🧍 Human controls', '_walk'))])] : []),
  ],
  optional: [
    { key: 'starts', icon: '🏃', label: 'When it starts moving', help: 'The moment it sets off: a footstep, a puff of dust.', make: () => messageEvent('starts moving', '🧍 Human controls sends "starts moving" to this copy as it sets off. Your blocks go under this line.') },
    { key: 'stops', icon: '🧍', label: 'When it stops', help: 'It came to a stop (let go, or at a wall).', make: () => messageEvent('stops moving', '🧍 Human controls sends "stops moving" to this copy as it comes to a stop. Your blocks go under this line.') },
    { key: 'wall', icon: '🧱', label: 'When it walks into a wall', help: 'A solid tile, a node it can’t walk through or the room’s edge stopped it (once each time).', make: () => messageEvent('hit a wall', '🧍 Human controls sends "hit a wall" to this copy as it walks into one. Your blocks go under this line.') },
    { key: 'winded', icon: '😮‍💨', label: 'When it’s winded', help: 'Out of stamina (🩺 Body stats on it): it bends over, out of breath. A gasp, a hint on screen.', make: () => messageEvent('winded', '🧍 Human controls sends "winded" to this copy as it runs out of stamina and bends over. Your blocks go under this line.') },
    {
      key: 'moving', icon: '👣', label: 'While it moves (every frame)', help: 'Every frame it walks: footprints (a 👣 Trail block), dust, a sound.',
      make: () => whileEvent(MOVING, '🧍 Human controls is walking it (self.vars._walk.moving). Your blocks go under this line.'),
      has: (obj) => hasWhile(obj, MOVING),
    },
  ],
};
