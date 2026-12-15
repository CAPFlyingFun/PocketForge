// behaviours/predator.ts
// ------------------------------------------------------------
// 🐺 PREDATOR: patrols (wanders near its den), NOTICES a prey by name within its sight, CHASES it, ATTACKS it, and
// gives up and goes home when it has lost it for a while. Optionally it FLEES when it's hurt, and comes back to its den.
//   🚶 PATROL   walks to random places within the patrol radius of its den, resting between.
//   👀 CHASE    a prey (a node by name) is in sight (and, if walls block sight, with no solid tile between): it runs at
//               it. It has MEMORY: it goes on to where it last saw the prey for "Forgets after" seconds, then gives up.
//   ⚔️ ATTACK   in reach (px, edge to edge) and every cooldown: 📨 "attack" to the prey with this copy's variable
//               damage -- the same protocol as ⚔️ Combatant (❤️ Health & damage there takes it; a prey with no ❤️ is
//               hurt by its own Health variable, and destroyed at 0). It never hits its own 🤝 team (game.canHurt).
//   🏃 FLEE     with "Flees at" set, at or under that share of its own health it runs from a prey in sight, never
//               chases, and goes home.
//   🏠 DEN      after giving up, or fleeing, it returns to its den (where it was made, or put down after a drag).
//
// Shares 🧠 wander.ts's thinking state (self.vars._ai) and moves first of them ('hunt': it takes the place 🤖 Hunter AI
// has, so don't put both on one node). What it keeps: self.vars._pred, self.vars.damage. It tells the copy 📨
// "notices", "gives up", "flees", "attacked" (self.vars._pred.last is the prey hit).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';
import { AI_STATE, CLEAR, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, faceCode, keepOffCode } from './wander';

const sightOf = (s: Settings) => num(s.sight, 250, 0, 10000);
const forgetOf = (s: Settings) => num(s.forget, 4, 0, 600);
const reachOf = (s: Settings) => num(s.reach, 12, 0, 10000);
const everyOf = (s: Settings) => num(s.every, 1, 0.05, 60);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
const chaseOf = (s: Settings) => num(s.speed, 2.4, 0.1, 30);
const patrolOf = (s: Settings) => num(s.patrolSpeed, 1, 0.1, 30);
const radiusOf = (s: Settings) => num(s.radius, 150, 10, 5000);
const pauseOf = (s: Settings) => num(s.pause, 1.5, 0, 60);
const fleeAtOf = (s: Settings) => num(s.fleeAt, 0, 0, 100);
const fleeSpeedOf = (s: Settings) => num(s.fleeSpeed, 3, 0.1, 30);
const hpName = (s: Settings) => { const n = text(s.hpVar).replace(/[^\w$]/g, '_'); return !n ? 'hp' : /^\d/.test(n) ? `_${n}` : n; };
const preyWords = (s: Settings) => text(s.prey) || 'the player';
/** (code) Every one it could prey on: the copies of the node(s) named, or the player. */
const allCode = (s: Settings) => (text(s.prey) ? `game.all(${q(text(s.prey))})` : '(game.controlled ? [game.controlled] : [])');
const START = '{ mode: \'patrol\', to: null, wait: 0, left: 0, stuck: 0, tgt: 0, lx: 0, ly: 0, lost: 0, atk: 0, maxHp: 0, seen: false, last: null }';
const P_STATE = `const p = self.vars._pred || (self.vars._pred = ${START});`;

function createCode(s: Settings): string {
  return lines(
    '// 🐺 Predator: what it keeps -- its mode, the prey it remembers and where it last saw it -- and how hard it bites: its',
    `// variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes from the one it attacks.`,
    '{',
    indent(AI_STATE),
    `  self.vars._pred = ${START};`,
    `  self.vars._pred.wait = Math.random() * ${lit(pauseOf(s))};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const solid = bool(s.solid), fleeAt = fleeAtOf(s);
  return lines(
    `// 🐺 Predator: patrol, notice, chase, attack (or flee), go home -- one step of it`,
    '{',
    indent(AI_STATE),
    indent(P_STATE),
    '  if (self.dragging || self.onGrid || self.isControlled) { p.mode = \'patrol\'; p.to = null; }',
    '  else {',
    `    ${DROVE}`,
    indent(keepOffCode({ solid, room: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(CLEAR, '    '),
    indent(faceCode(s.face), '    '),
    '    const dt = game.dt, f = dt * 60;',
    '    p.atk = Math.max(0, p.atk - dt);',
    '    const radius = (o) => (o.w + o.h) / 4;',
    '    const gapTo = (o) => Math.hypot(o.cx - self.cx, o.cy - self.cy) - radius(self) - radius(o);',
    bool(s.walls)
      ? indent(lines(
        '// sees(o): no solid tile between their middles',
        'const sees = (o) => {',
        '  if (!game.roomTiles) return true;',
        '  const n = Math.max(1, Math.ceil(Math.hypot(o.cx - self.cx, o.cy - self.cy) / (tile / 4)));',
        '  for (let i = 1; i < n; i++) if (game.solidAt(self.cx + (o.cx - self.cx) * i / n, self.cy + (o.cy - self.cy) * i / n)) return false;',
        '  return true;',
        '};',
      ), '    ')
      : '    const sees = (o) => true; // (it sees through walls)',
    '    // ❤️ its own health, as a share of its most (the most it has had)',
    `    const hpNow = Number(self.vars[${q(hpName(s))}]);`,
    '    if (Number.isFinite(hpNow)) p.maxHp = Math.max(p.maxHp, hpNow);',
    `    const low = ${fleeAt > 0 ? `Number.isFinite(hpNow) && p.maxHp > 0 && hpNow / p.maxHp * 100 <= ${lit(fleeAt)}` : 'false'};`,
    '    // 🎯 can this one be hurt now: not out, and not safe after a hit (❤️), or its variable above 0',
    '    const hittable = (o) => {',
    '      if (o === self || !o.alive) return false;',
    '      if (game.canHurt && !game.canHurt(self, o)) return false;',
    '      const h = o.vars._health;',
    `      if (!h && typeof o.vars[${q(hpName(s))}] === 'number' && o.vars[${q(hpName(s))}] <= 0) return false;`,
    '      return !(h && h.out);',
    '    };',
    '    // 👀 the nearest prey in sight',
    '    let prey = null, pd = Infinity;',
    `    for (const o of ${allCode(s)}) { if (!hittable(o)) continue; const d = gapTo(o); if (d <= ${lit(sightOf(s))} && sees(o) && d < pd) { prey = o; pd = d; } }`,
    '    if (prey) {',
    '      if (p.tgt !== prey.id || p.lost > 0 || !p.seen) { if (!low) game.send(\'notices\', self); }',
    '      p.tgt = prey.id; p.lx = prey.cx; p.ly = prey.cy; p.lost = 0; p.seen = true;',
    '    } else if (p.tgt) {',
    '      p.seen = false; p.lost += dt;',
    `      if (p.lost >= ${lit(forgetOf(s))}) { p.tgt = 0; p.lost = 0; if (p.mode === 'chase') { p.mode = 'home'; p.to = null; } game.send('gives up', self); }`,
    '    }',
    '    let mx = 0, my = 0;',
    '    // 🏃 hurt: run from the prey in sight, otherwise go home',
    '    if (low) {',
    '      if (prey) {',
    '        if (p.mode !== \'flee\') game.send(\'flees\', self);',
    '        p.mode = \'flee\';',
    '        const dx = self.cx - prey.cx, dy = self.cy - prey.cy, d = Math.hypot(dx, dy) || 1;',
    `        mx = dx / d * ${lit(fleeSpeedOf(s))} * f; my = dy / d * ${lit(fleeSpeedOf(s))} * f;`,
    '      } else if (p.mode === \'flee\' || p.mode === \'chase\') p.mode = \'home\';',
    '      if (p.mode === \'chase\') p.mode = \'home\';',
    '    } else if (p.tgt) {',
    '      // 👀 chase: at the prey, or on to where it was last seen',
    '      p.mode = \'chase\';',
    '      const tx = prey ? prey.cx : p.lx, ty = prey ? prey.cy : p.ly;',
    `      const d = Math.hypot(tx - self.cx, ty - self.cy), most = ${lit(chaseOf(s))} * f;`,
    `      const near = prey ? pd <= ${lit(reachOf(s))} : false;`,
    '      if (!near && d > 2) { const m = Math.min(most, d); mx = (tx - self.cx) / d * m; my = (ty - self.cy) / d * m; }',
    '      // ⚔️ in reach and ready: it attacks (📨 "attack", its damage as ⚔️ Combatant sends it)',
    '      if (near && p.atk <= 0) {',
    `        p.atk = ${lit(everyOf(s))};`,
    '        const dmg = Number(self.vars.damage); const n = Number.isFinite(dmg) && dmg >= 0 ? dmg : 1;',
    '        if (prey.vars._health) { const base = self.vars.damage; self.vars.damage = n; game.send(\'attack\', prey); self.vars.damage = base; }',
    '        else {',
    `          const k = ${q(hpName(s))};`,
    '          if (typeof prey.vars[k] === \'number\') {',
    '            prey.vars[k] = Math.max(0, prey.vars[k] - n);',
    '            if (prey.vars[k] <= 0) { game.send(\'died\', prey); prey.destroy(); }',
    '          }',
    '        }',
    '        p.last = { id: prey.id, name: prey.name, damage: n };',
    '        game.send(\'attacked\', self);',
    '      }',
    '    }',
    '    if (!low && !p.tgt && (p.mode === \'chase\' || p.mode === \'flee\')) p.mode = \'home\';',
    '    // 🏠 home: back to the den, then patrol again',
    '    if (p.mode === \'home\' && !(low && prey)) {',
    '      const d = Math.hypot(ai.home.x - self.cx, ai.home.y - self.cy), most = ' + lit(patrolOf(s) * 1.6) + ' * f;',
    '      if (d <= 6) { p.mode = \'patrol\'; p.to = null; p.wait = 0.3; }',
    '      else { const m = Math.min(most, d); mx = (ai.home.x - self.cx) / d * m; my = (ai.home.y - self.cy) / d * m; }',
    '    }',
    '    // 🚶 patrol: random places near the den, resting between',
    '    if (p.mode === \'patrol\') {',
    '      if (!p.to) {',
    '        p.wait -= dt;',
    '        if (p.wait <= 0) {',
    '          let to = null;',
    '          for (let i = 0; i < 20 && !to; i++) {',
    `            const a = Math.random() * Math.PI * 2, r = ${lit(radiusOf(s))} * Math.sqrt(Math.random());`,
    '            const x = Math.max(self.w / 2, Math.min(game.width - self.w / 2, ai.home.x + Math.cos(a) * r));',
    '            const y = Math.max(self.h / 2, Math.min(game.height - self.h / 2, ai.home.y + Math.sin(a) * r));',
    '            if (Math.hypot(x - self.cx, y - self.cy) >= 20 && !blocked(x - self.w / 2, y - self.h / 2) && clear(self.cx, self.cy, x, y)) to = { x, y };',
    '          }',
    `          if (to) { p.to = to; p.stuck = 0; p.left = 1 + 2 * Math.hypot(to.x - self.cx, to.y - self.cy) / (${lit(patrolOf(s))} * 60); } else p.wait = 0.5;`,
    '        }',
    '      } else {',
    '        const d = Math.hypot(p.to.x - self.cx, p.to.y - self.cy);',
    `        const m = Math.min(d, ${lit(patrolOf(s))} * f);`,
    '        if (d > 0.01) { mx = (p.to.x - self.cx) / d * m; my = (p.to.y - self.cy) / d * m; }',
    '        p.left -= dt;',
    '        if (d <= 0.5 || p.stuck > 0.4 || p.left <= 0) {',
    `          p.to = null; p.wait = ${lit(pauseOf(s))} * (0.5 + Math.random());`,
    '        }',
    '      }',
    '    }',
    '    const want = Math.hypot(mx, my);',
    '    const went = moveBy(mx, my);',
    '    if (p.mode === \'patrol\' && p.to) p.stuck = went < want * 0.3 ? p.stuck + dt : 0;',
    '    if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '  }',
    '}',
  );
}

const stepEndCode = lines(
  '// 🐺 Predator: at the end of the frame it says it moves (so 🚶 Wander and the others wait), unless it is held',
  '{',
  indent(AI_STATE),
  indent(HOME_AFTER_DRAG),
  '  ai.want.hunt = !(self.dragging || self.onGrid || self.isControlled);',
  indent(STOPS),
  '}',
);

const roomStartCode = lines(
  '// 🐺 Predator: a room starts: its den is where it is now, and it forgets its prey',
  '{',
  indent(AI_STATE),
  indent(ROOM_START),
  `  if (self.vars._pred) { const p = self.vars._pred; p.mode = 'patrol'; p.to = null; p.tgt = 0; p.lost = 0; p.seen = false; }`,
  '}',
);

export const predator: BehaviourDef = {
  id: 'predator',
  icon: '🐺',
  name: 'Predator',
  group: '🧠 Thinking (AI)',
  what: 'Patrols near its den, notices a prey by name, chases it (and remembers it a while), attacks, flees when hurt and goes home.',
  words: 'predator hunt hunter prey wolf lion cat chase stalk patrol den lair notice sight memory give up flee retreat attack bite ai enemy animal monster',
  help: [
    'It patrols: random places near its den (where it was made, or put down after a drag), resting between. When a prey (a node you name) comes within its sight, it notices it and chases it.',
    'It has memory: out of sight, it runs on to where it last saw the prey, and gives up after “Forgets after” seconds, then goes back to its den and patrols again.',
    'In reach (edge to edge) and every cooldown it attacks with 📨 “attack”, as ⚔️ Combatant does: its variable damage is what ❤️ Health & damage on the prey takes. A prey with no ❤️ is hurt by its own Health variable. It never hits its own 🤝 team.',
    'With “Flees at” set (a share of its own health), it runs from the prey in sight instead of chasing once it’s that hurt, and goes home. Its own health is its variable (❤️ Health & damage keeps it).',
    'It sends this copy 📨 notices, gives up, flees and attacked. It moves first of the thinking behaviours (like 🤖 Hunter AI, which it replaces: don’t use both).',
  ],
  settings: [
    { key: 'prey', label: 'Preys on', kind: 'object', default: '', blank: 'the player (🎮)', hint: 'Node names, "Rabbit, Deer".' },
    { key: 'sight', label: 'Sight (px)', kind: 'number', default: 250, min: 0, max: 10000 },
    { key: 'walls', label: 'Walls block its sight', kind: 'bool', default: true },
    { key: 'forget', label: 'Forgets after (s)', kind: 'number', default: 4, min: 0, max: 600, hint: 'Out of sight this long, it gives up and goes home.' },
    { key: 'speed', label: 'Chase speed (px a frame)', kind: 'number', default: 2.4, min: 0.1, max: 30 },
    { key: 'reach', label: 'Attack reach (px)', kind: 'number', default: 12, min: 0, max: 10000, hint: 'From its edge to the prey’s.' },
    { key: 'every', label: 'Attack cooldown (s)', kind: 'number', default: 1, min: 0.05, max: 60 },
    { key: 'damage', label: 'Damage', kind: 'number', default: 1, min: 0, max: 1000000, hint: 'Its variable damage, as it starts.' },
    { key: 'fleeAt', label: 'Flees at (% of its health)', kind: 'number', default: 0, min: 0, max: 100, hint: '0: it never flees.' },
    { key: 'fleeSpeed', label: 'Flee speed (px a frame)', kind: 'number', default: 3, min: 0.1, max: 30, shown: (s) => fleeAtOf(s) > 0 },
    { key: 'hpVar', label: 'Health variable (its own, and the prey’s with no ❤️)', kind: 'text', default: 'hp' },
    { key: 'radius', label: 'Patrols within (px of its den)', kind: 'number', default: 150, min: 10, max: 5000 },
    { key: 'patrolSpeed', label: 'Patrol speed (px a frame)', kind: 'number', default: 1, min: 0.1, max: 30 },
    { key: 'pause', label: 'Rests between walks (s)', kind: 'number', default: 1.5, min: 0, max: 60 },
    { key: 'solid', label: 'Keeps off solid tiles', kind: 'bool', default: true },
    FACE_SETTING,
  ],
  summary: (s) => [
    `🐺 preys on ${preyWords(s)}`,
    `sight ${lit(sightOf(s))} · forgets after ${lit(forgetOf(s))} s`,
    `bites for ${lit(damageOf(s))}`,
    fleeAtOf(s) > 0 ? `flees at ${lit(fleeAtOf(s))}%` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    obj.grid ? '🔲 It’s a board: it moves the whole board, pieces and all.'
      : text(s.prey) && text(s.prey).split(',').map((n) => n.trim()).includes(obj.name) ? `It preys on other ${obj.name}s (unless on the same 🤝 team).`
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode)]),
    event('roomStart', [code(roomStartCode)]),
  ],
  optional: [
    { key: 'notices', icon: '👀', label: 'When it notices prey', help: 'It spots a prey: a growl, an alert animation.', make: () => messageEvent('notices', '🐺 Predator sends "notices" to this copy when a prey comes into sight.\nYour blocks go under this line.') },
    { key: 'givesUp', icon: '😮‍💨', label: 'When it gives up', help: 'It has lost the prey for too long.', make: () => messageEvent('gives up', '🐺 Predator sends "gives up" to this copy when it has lost its prey and goes home.\nYour blocks go under this line.') },
    { key: 'flees', icon: '🏃', label: 'When it flees', help: 'Hurt, it runs from the prey.', make: () => messageEvent('flees', '🐺 Predator sends "flees" to this copy when it starts running from a prey.\nYour blocks go under this line.') },
    { key: 'attacked', icon: '🦷', label: 'When it attacks', help: 'Each bite: self.vars._pred.last is { id, name, damage }.', make: () => messageEvent('attacked', '🐺 Predator sends "attacked" to this copy each time it attacks.\nself.vars._pred.last is { id, name, damage }. Your blocks go under this line.') },
  ],
};
