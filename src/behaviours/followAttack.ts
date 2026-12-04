// behaviours/followAttack.ts
// ------------------------------------------------------------
// 🎯 FOLLOW & ATTACK: it chases the nearest of a node (or the player) once it sees it, stops near enough to attack,
// and attacks every so often -- 📨 "attack" to the one it attacks (so ❤️ Health & damage, or your own events, can
// take hit points), and 📨 "attacked" to itself (a swing, a sound). It gives up once it's too far away (or out of
// sight too long), then goes back home -- or carries on from there (🚶 wandering, with Wander). With 🧭 Pathfinding
// on the node it never goes home: Pathfinding takes it on to where it was going.
//
// What it sees: what's within its sight (from its edge to the other's), and -- if walls block its sight -- with no
// solid tile between their middles. Out of sight, it goes to where it last saw it, and looks there for 3 seconds.
// Going round walls, it takes its steps along the shortest way through the room's tiles: the same steps as 🧭
// Pathfinding (pathfinding.ts goCode, the runtime's game.findPath), on a way of its own (self.vars._chase.path) -- so it
// needs no Pathfinding on the node, and never fights one over its way.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  what it keeps
//   🔁 Every frame                   after it (to its attack range), to where it last saw it, or home -- facing its way
//   🌇 Every frame, last             what it sees once everything has moved: spots one, loses it; and its attack
//   🚪 When a room starts            carried into a new room: nothing chased
//
// How hard it hits is its own variable damage (the Damage setting writes it as it's made, unless the copy has one
// already -- a variable of the node's, a copy's own -- so a power-up can change it): the one attacked hears 📨 "attack"
// with other the attacker, and ❤️ Health & damage takes other.damage hit points. On the copy the player controls (🎮)
// it never moves it -- but still attacks what comes within its range.
// What it keeps about a copy: self.vars._chase (what it chases, where it last saw it, its next attack), self.vars.damage,
// and self.vars._ai with the others (🧠 wander.ts's header: which of them moves it). It tells the copy 📨 "spotted",
// "attacked" (each time it attacks) and "lost it".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';
import { AI_STATE, CLEAR, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, faceCode, keepOffCode, say } from './wander';
import { gapCode, goCode, measureOf } from './pathfinding';

const sightOf = (s: Settings) => num(s.sight, 250, 0, 10000);
/** It gives up past this -- never nearer than it sees (it would lose what it had just spotted). */
const loseOf = (s: Settings) => Math.max(num(s.lose, 450, 0, 10000), sightOf(s));
const speedOf = (s: Settings) => num(s.speed, 2.5, 0.1, 30);
const rangeOf = (s: Settings) => num(s.range, 4, 0, 5000);
const everyOf = (s: Settings) => num(s.every, 1, 0.05, 60);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
/** How long it looks for it where it last saw it before it gives up (seconds; GAME TUNING). */
const LOOKS_FOR = 3;
/** (code) Every one it could chase: the copies of the node named, or the player. */
const allCode = (s: Settings) => (text(s.target) ? `game.all(${q(text(s.target))})` : '(game.controlled ? [game.controlled] : [])');
const targetWords = (s: Settings) => say(text(s.target)) || 'the player';
/** (code) What it keeps, as it starts. */
const START = '{ target: null, seen: null, unseen: 0, back: false, wait: 0, hit: null, path: {}, drove: false }';
/** (code) Its own state, made if it isn't there yet: `c`. */
const C_STATE = `const c = self.vars._chase || (self.vars._chase = ${START});`;

function createCode(s: Settings): string {
  return lines(
    '// 🎯 Follow & attack: what it keeps -- what it chases (nothing yet), where it last saw it, its next attack -- and how',
    `// hard it hits: its variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes from the one it attacks. A copy that has a`,
    '// damage of its own already (its node\'s variable, a copy\'s own) keeps it; a power-up can change it.',
    '{',
    indent(AI_STATE),
    `  self.vars._chase = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const range = rangeOf(s), round = bool(s.round);
  return lines(
    `// 🎯 Follow & attack: after ${targetWords(s)} (${lit(speedOf(s))} px a frame, to ${lit(range)} px from it), to where it last saw it, or home`,
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    '  if (ai.want.chase && !self.dragging && !self.onGrid && !self.isControlled) {',
    '    c.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true }), '    '),
    indent(MOVE_BY, '    '),
    round && indent(CLEAR, '    '),
    round && indent(goCode(true), '    '),
    indent(faceCode(s.face), '    '),
    indent(gapCode(measureOf(s.measure)), '    '),
    `    const most = ${lit(speedOf(s))} * game.dt * 60;`,
    `    const t = ${allCode(s)}.find((o) => o !== self && o.id === c.target) || null;`,
    '    // where it heads, and how far it goes before it stops',
    '    let tx = null, ty = null, far = 0;',
    '    if (t && c.unseen === 0) {',
    `      // it sees it: up to it -- a little inside its attack range (${lit(range)} px), then it stands, facing it`,
    '      const near = gap(t);',
    range <= 0 && measureOf(s.measure) === 'edge'
      ? '      // (attacks from 0: it goes on till it is really touching -- on it by a pixel -- so a touch event happens)\n      if (over(t) > -1) { tx = t.cx; ty = t.cy; far = Math.max(near, 1); }'
      : `      if (near > ${lit(range + 0.5)}) { tx = t.cx; ty = t.cy; far = near - ${lit(range * 0.8)}; }`,
    '      else face(game.pointDirection(self.cx, self.cy, t.cx, t.cy));',
    '    } else if (c.seen) {',
    '      // out of sight: to where it last saw it (and it looks round there)',
    '      tx = c.seen.x; ty = c.seen.y; far = Math.hypot(tx - self.cx, ty - self.cy);',
    '    } else if (c.back) {',
    '      // ↩ back home',
    '      tx = ai.home.x; ty = ai.home.y; far = Math.hypot(tx - self.cx, ty - self.cy);',
    '    }',
    '    let mx = 0, my = 0;',
    '    if (tx !== null && far > 0.01) {',
    round
      ? indent(lines(
        '// round the walls: a step along the shortest way through the room\'s tiles (as 🧭 Pathfinding goes)',
        'const g = go(c.path, tx, ty, Math.min(most, far));',
        'mx = g.dx; my = g.dy;',
        '// (no way there: it stops looking where it last saw it, or going home)',
        'if (g.how === \'no way\') { if (!t || c.unseen > 0) c.seen = null; if (c.back && !c.seen) c.back = false; }',
      ), '      ')
      : indent(lines(
        '// straight at it (sliding along any wall in the way)',
        'const d = Math.hypot(tx - self.cx, ty - self.cy), m = Math.min(most, far, d);',
        'if (d > 0.01) { mx = (tx - self.cx) / d * m; my = (ty - self.cy) / d * m; }',
      ), '      '),
    '    }',
    '    // back home: it\'s done',
    '    if (c.back && !c.seen && !t && Math.hypot(ai.home.x - self.cx, ai.home.y - self.cy) <= 1) c.back = false;',
    '    // (it doesn\'t stand on others of its kind: a small push off any it\'s on, at most 0.6 px a frame)',
    '    let px = 0, py = 0;',
    '    for (const o of game.all(self.name)) {',
    '      if (o === self) continue;',
    '      const ox = self.cx - o.cx, oy = self.cy - o.cy, d = Math.hypot(ox, oy), on = (Math.max(self.w, self.h) + Math.max(o.w, o.h)) * 0.35;',
    '      if (d < on) { if (d > 0.01) { px += ox / d * (on - d); py += oy / d * (on - d); } else px += self.id % 2 ? 1 : -1; }',
    '    }',
    '    const pl = Math.hypot(px, py);',
    '    if (pl > 0.01) { const pm = Math.min(pl, 0.6 * game.dt * 60); mx += px / pl * pm; my += py / pl * pm; }',
    '    const went = moveBy(mx, my);',
    '    if (went > 0.01 && tx !== null) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '  } else c.drove = false;',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const sight = sightOf(s), lose = loseOf(s), range = rangeOf(s), walls = bool(s.walls);
  return lines(
    '// 🎯 Follow & attack: what it sees, once everything has moved -- and its attack',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(HOME_AFTER_DRAG),
    indent(gapCode(measureOf(s.measure))),
    walls
      ? indent(lines(
        '// sees(o): no solid tile between its middle and o\'s (walls block its sight)',
        'const tile = (game.roomTiles && game.roomTiles.size) || 40;',
        'const sees = (o) => {',
        '  if (!game.roomTiles) return true;',
        '  const n = Math.max(1, Math.ceil(Math.hypot(o.cx - self.cx, o.cy - self.cy) / (tile / 4)));',
        '  for (let i = 1; i < n; i++) if (game.solidAt(self.cx + (o.cx - self.cx) * i / n, self.cy + (o.cy - self.cy) * i / n)) return false;',
        '  return true;',
        '};',
      ))
      : '  const sees = (o) => true; // (it sees through walls)',
    `  const all = ${allCode(s)};`,
    '  let t = null;',
    '  if (c.target !== null) {',
    '    t = all.find((o) => o !== self && o.id === c.target) || null;',
    `    // gone, past ${lit(lose)} px, or out of sight ${LOOKS_FOR} s: it's lost it`,
    `    let gone = !t || gap(t) > ${lit(lose)};`,
    '    if (!gone) {',
    '      if (sees(t)) { c.seen = { x: t.cx, y: t.cy }; c.unseen = 0; }',
    `      else { c.unseen += game.dt; gone = c.unseen > ${LOOKS_FOR}; }`,
    '    }',
    '    if (gone) {',
    '      t = null;',
    '      c.target = null; c.seen = null; c.unseen = 0; c.path = {};',
    s.after === 'stay'
      ? '      // it carries on from here: its home is here now (🚶 Wander wanders here)\n      c.back = false;\n      ai.home = { x: self.cx, y: self.cy };'
      : '      // it goes back home (with 🧭 Pathfinding on it, Pathfinding takes it on from here instead)\n      c.back = !self.vars._path;',
    '      game.send(\'lost it\', self);',
    '    }',
    '  }',
    '  if (c.target === null) {',
    `    // 👀 looking: the nearest it can see, within ${lit(sight)} px`,
    '    let best = null, bd = Infinity;',
    `    for (const o of all) { if (o === self) continue; const d = gap(o); if (d <= ${lit(sight)} && d < bd && sees(o)) { best = o; bd = d; } }`,
    '    if (best) {',
    '      t = best;',
    '      c.target = best.id; c.seen = { x: best.cx, y: best.cy }; c.unseen = 0; c.back = false; c.path = {};',
    '      game.send(\'spotted\', self);',
    '    }',
    '  }',
    `  // ⚔️ in sight, within ${lit(range)} px (and half a pixel), ready (every ${lit(everyOf(s))} s): it attacks -- 📨 "attack" to it (its other is`,
    '  // this one: ❤️ Health & damage there takes its damage, other.damage), and 📨 "attacked" to itself',
    '  c.wait = Math.max(0, c.wait - game.dt);',
    `  if (t && c.unseen === 0 && gap(t) <= ${lit(range + 0.5)} && c.wait <= 0) {`,
    `    c.wait = ${lit(everyOf(s))};`,
    '    c.hit = t.id;',
    '    game.send(\'attack\', t);',
    '    game.send(\'attacked\', self);',
    '  }',
    '  // it wants to move it while it has one to chase or is on its way home -- never the copy the player controls',
    '  ai.want.chase = (c.target !== null || c.back) && !self.isControlled;',
    '  if (c.drove && !ai.want.chase) { self.hspeed = 0; self.vspeed = 0; c.drove = false; }',
    indent(STOPS),
    '}',
  );
}

function roomStartCode(): string {
  return lines(
    '// 🎯 Follow & attack: a room starts (it may have been carried in from another one): nothing chased, home here',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(ROOM_START),
    '  ai.want.chase = false;',
    '  c.target = null; c.seen = null; c.unseen = 0; c.back = false; c.path = {};',
    '}',
  );
}

export const followAttack: BehaviourDef = {
  id: 'followAttack',
  icon: '🎯',
  name: 'Follow & attack',
  group: '🧠 Thinking (AI)',
  what: 'It chases the nearest of a node (or the player) once it sees it, and attacks it every so often when it’s near enough.',
  words: 'follow attack chase hunt enemy monster zombie guard melee fight hit bite sight spot see lose give up aggro ai npc auto attack',
  help: [
    'It chases the nearest of a node you name (blank: the player) once it sees it: within its sight — from its edge to the other’s — and, if walls block its sight, with no solid tile between them.',
    'It stops near enough to attack (its attack range: 0 touching, further for one that shoots) and attacks every so often: 📨 “attack” to the one it attacks — ❤️ Health & damage there takes its damage (its own variable damage, which the Damage setting starts it at); in your own “When it gets message attack” event other is the attacker, other.damage how hard it hits. It tells itself 📨 “attacked”: swing, play a sound, shoot.',
    'Out of sight, it goes to where it last saw it and looks there a moment. Too far away (past “gives up past”), out of sight 3 seconds, or gone, it’s lost it: then it goes back home, or carries on from where it is.',
    'Going round walls, it finds its way through the room’s tiles as 🧭 Pathfinding does (it doesn’t need Pathfinding on the node). It doesn’t stand on others of its kind.',
    'It sends this copy 📨 spotted, attacked (each time it attacks) and lost it: add those events with one tap.',
    'It comes first of the thinking behaviours: with 🚶 Wander it wanders until it spots something and wanders again once it’s lost it; sent somewhere by 🧭 Pathfinding, it fights what it meets, then goes on (with Pathfinding on it, it never goes back home: Pathfinding takes it on). On the copy the player controls (🎮) it doesn’t move it, but still attacks what comes within range.',
  ],
  settings: [
    { key: 'target', label: 'Chases', kind: 'object', default: '', blank: 'the player (🎮)' },
    { key: 'sight', label: 'Sees it from (px)', kind: 'number', default: 250, min: 0, max: 10000, hint: 'From its edge to the other’s.' },
    { key: 'walls', label: 'Can’t see through solid tiles', kind: 'bool', default: true },
    { key: 'speed', label: 'Chases at (px a frame)', kind: 'number', default: 2.5, min: 0.1, max: 30 },
    { key: 'round', label: 'Goes round walls to get to it (finds a way, as 🧭 Pathfinding does)', kind: 'bool', default: true },
    { key: 'measure', label: 'Distance is measured', kind: 'choice', default: 'edge', options: [['edge', '▭ edge to edge (the art’s edges)'], ['edgePoint', '◧ its edge to the other’s middle'], ['point', '✛ middle to middle (as GameMaker)']], hint: 'What “Sees it from”, “Attacks from” and “Gives up past” count from.' },
    { key: 'range', label: 'Attacks from (px)', kind: 'number', default: 4, min: 0, max: 5000, hint: 'How near it gets (as measured above): edge to edge, 0 touching; further for one that shoots.' },
    { key: 'every', label: 'Attacks every (s)', kind: 'number', default: 1, min: 0.05, max: 60 },
    { key: 'damage', label: 'Damage (hit points an attack takes)', kind: 'number', default: 1, min: 0, max: 1000000, hint: 'Its variable damage, as it starts: ❤️ Health & damage takes that many. A power-up can change it.' },
    { key: 'lose', label: 'Gives up past (px)', kind: 'number', default: 450, min: 0, max: 10000, hint: 'Never nearer than it sees.' },
    { key: 'after', label: 'Once it’s lost it', kind: 'choice', default: 'home', options: [['home', '🏠 it goes back home'], ['stay', '🚶 it carries on from there (wanders there, with 🚶 Wander)']] },
    FACE_SETTING,
  ],
  summary: (s) => [
    `chases ${targetWords(s)} seen within ${lit(sightOf(s))} px`,
    `attacks from ${lit(rangeOf(s))} px every ${lit(everyOf(s))} s`,
  ].join(' · '),
  warn: (s, obj) =>
    num(s.lose, 450, 0, 10000) < sightOf(s) ? `It gives up past ${lit(num(s.lose, 450, 0, 10000))} px, nearer than it sees: it gives up past ${lit(sightOf(s))} px instead.`
      : rangeOf(s) > sightOf(s) ? 'It attacks from further than it sees: it attacks only what it sees.'
        : obj.vars?.some((v) => v.name === 'damage') ? 'It has a variable damage of its own: that’s what it hits with (the Damage setting starts it only on a copy without one).'
          : text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It chases other ${obj.name}s: every one of them is fair game.`
          : obj.grid ? '🔲 It’s a board: chasing moves the whole board, pieces and all.'
            : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'spotted', icon: '👀', label: 'When it spots one', help: 'It sees one and starts the chase: a “!”, a growl.', make: () => messageEvent('spotted', '🎯 Follow & attack sends "spotted" to this copy when it sees one and starts chasing it.\nYour blocks go under this line.') },
    { key: 'attacks', icon: '⚔️', label: 'When it attacks', help: 'Each attack: swing, bite, a sound — or shoot (spawn a shot) for one that attacks from afar.', make: () => messageEvent('attacked', '⚔️ Follow & attack sends "attacked" to this copy each time it attacks (the one it attacks gets "attack":\n❤️ Health & damage there takes its damage, its variable damage). Your blocks go under this line.') },
    { key: 'lost', icon: '❓', label: 'When it loses it', help: 'It gave up the chase (too far, out of sight, gone): a “?”, a shrug.', make: () => messageEvent('lost it', '🎯 Follow & attack sends "lost it" to this copy when the chase is over: it got too far away,\nit was out of sight too long, or it\'s gone. Your blocks go under this line.') },
  ],
};
