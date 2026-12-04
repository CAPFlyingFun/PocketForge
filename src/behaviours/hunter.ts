// behaviours/hunter.ts
// ------------------------------------------------------------
// 🤖 HUNTER AI: it hunts what is weaker than it and keeps away from what is stronger. Put it on the node the camera
// follows (the Player) and it plays by itself.
//
// Every frame it looks at each node it sees (within its sight, and -- if walls block its sight -- with no solid tile
// between), reads each one's POWER, and calls it:
//   💪 STRONGER   its power is over its own (by more than the "even" margin)  -> threat
//   🐭 WEAKER     its power is under its own (by more than the margin)         -> prey
//   ⚖️ EVEN       within the margin: it leaves it alone
// Then, in this order (the first that applies):
//   🏃 FLEE   a stronger one within the alarm distance, or one that is CLOSING on it (its distance shrinking faster than
//             it walks toward it) within the caution distance: it runs the other way, away from all of them. At a wall it
//             bounces off (or slides along it, or comes out the other side if the room wraps). It keeps running a moment
//             after the threat is gone.
//   🌀 SKIRT  a stronger one inside the caution distance, not chasing: it holds its distance and circles it, a quarter turn
//             to one side -- the side that doesn't take it nearer another threat -- and stops and waits if there is none.
//   🎯 HUNT   the nearest weaker one: up to it, and it attacks (📨 "attack" to it, as 🎯 Follow & attack does).
//   🚶 IDLE   nothing to do: the other thinking behaviours (🚶 Wander…) take over.
//
// NOTHING IS FIXED TO ONE GAME -- the { } settings:
//   Power is        an expression of the node being read, `{Power}` its variable Power; `{hp} * {damage}`, `{level}`,
//                   `o.w * o.h` (its size) -- anything. The same expression reads this node's power and the others'.
//   Looks at        the nodes it reads: a name, or a list "Rat, Wolf" (a parent counts for its children). Blank: every node.
//   Always hunts    nodes it hunts whatever their power. Always flees from: nodes it runs from whatever their power.
//   Ignores         nodes it never reads at all.
//
// What it keeps about a copy: self.vars._hunt (what it sees, where it runs, what it hunts, its next attack), self.vars.damage,
// and self.vars._ai with the other thinking behaviours (🧠 wander.ts's header). It moves first of them (Thinker 'hunt').
// It tells the copy 📨 "hunts" (it picks prey), "flees" (it starts running) and "waits" (it holds still), and "attacked".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, liveCode, messageEvent, num, q, text } from './make';
import { AI_STATE, CLEAR, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, faceCode, hasOn, keepOffCode, say } from './wander';
import { gapCode, goCode, measureOf } from './pathfinding';

const sightOf = (s: Settings) => num(s.sight, 350, 0, 10000);
const cautionOf = (s: Settings) => Math.min(num(s.caution, 220, 0, 10000), sightOf(s));
const alarmOf = (s: Settings) => Math.min(num(s.alarm, 110, 0, 10000), cautionOf(s));
const marginOf = (s: Settings) => num(s.margin, 10, 0, 1000) / 100;
const closingOf = (s: Settings) => num(s.closing, 40, 0, 10000);
const huntSpeedOf = (s: Settings) => num(s.speed, 2.5, 0.1, 30);
const fleeSpeedOf = (s: Settings) => num(s.fleeSpeed, 3, 0.1, 30);
const fleeForOf = (s: Settings) => num(s.fleeFor, 1.2, 0, 60);
const rangeOf = (s: Settings) => num(s.range, 4, 0, 5000);
const everyOf = (s: Settings) => num(s.every, 1, 0.05, 60);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
/** How long a bounce keeps its new way before it works it out from the threats again (seconds; GAME TUNING). */
const BOUNCE_FOR = 0.7;
/** How far ahead it looks when it picks a way round a threat (px; GAME TUNING). */
const LOOK_AHEAD = 40;

/**
 * (code) Its numbers as the game runs: each a plain number or a { } expression (`{Power} * 2`, `{Boss.w}`), read afresh every frame.
 * The caution distance is never past its sight, nor the alarm past the caution.
 */
function numbersCode(s: Settings): string {
  const L = (key: string, fb: number, min: number, max: number) => liveCode(s[key], fb, min, max);
  return lines(
    '// its numbers (settings with { } are worked out each frame)',
    `const kSight = ${L('sight', 350, 0, 10000)};`,
    `const kCaution = Math.min(${L('caution', 220, 0, 10000)}, kSight);`,
    `const kAlarm = Math.min(${L('alarm', 110, 0, 10000)}, kCaution);`,
    `const kMargin = ${L('margin', 10, 0, 1000)} / 100;`,
    `const kClosing = ${L('closing', 40, 0, 10000)};`,
    `const kSpeed = ${L('speed', 2.5, 0.1, 30)};`,
    `const kFleeSpeed = ${L('fleeSpeed', 3, 0.1, 30)};`,
    `const kFleeFor = ${L('fleeFor', 1.2, 0, 60)};`,
    `const kRange = ${L('range', 4, 0, 5000)};`,
    `const kEvery = ${L('every', 1, 0.05, 60)};`,
    `const kSmooth = ${L('smooth', 8, 0, 60)};`,
  );
}

/**
 * (code) The power expression, as one JS expression of `o` (the node read): `{Power}` is o.vars.Power, a bare name is
 * that variable, anything else is code that may use `o`. Blank: the variable Power.
 */
export function powerExpr(raw: string): string {
  let t = raw.trim();
  if (!t) t = '{Power}';
  else if (/^[A-Za-z_$][\w$]*$/.test(t)) t = `{${t}}`;
  return t.replace(/\{\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\}/g, '(o.vars.$1)');
}

const powerOf = (s: Settings) => text(s.power) || '{Power}';
/** (code) Everything it could read: the nodes named, or every node. */
const allCode = (s: Settings) => (text(s.looks) ? `game.all(${q(text(s.looks))})` : 'game.instances.filter((i) => i.alive)');
const START = '{ mode: \'idle\', prev: {}, flee: 0, bounceT: 0, dir: 1, tgt: null, wait: 0, hx: 0, hy: 0, sx: 0, sy: 0, path: {}, drove: false }';
const H_STATE = `const h = self.vars._hunt || (self.vars._hunt = ${START});`;

function createCode(s: Settings): string {
  return lines(
    `// 🤖 Hunter AI: what it keeps -- what it sees, where it runs, what it hunts -- and how hard it hits: its variable damage`,
    `// (${lit(damageOf(s))}), what ❤️ Health & damage takes from the one it attacks (a copy that has one already keeps it).`,
    '{',
    indent(AI_STATE),
    `  self.vars._hunt = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const round = bool(s.round), wall = text(s.wall) || 'bounce', measure = measureOf(s.measure);
  return lines(
    `// 🤖 Hunter AI: it moves as it decided at the end of the last frame -- running, circling, holding or hunting`,
    '{',
    indent(AI_STATE),
    indent(H_STATE),
    '  if (ai.want.hunt && !self.dragging && !self.onGrid) {',
    '    h.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true, room: wall !== 'wrap' }), '    '),
    indent(MOVE_BY, '    '),
    round && indent(CLEAR, '    '),
    round && indent(goCode(true), '    '),
    indent(faceCode(s.face), '    '),
    indent(gapCode(measure), '    '),
    indent(numbersCode(s), '    '),
    '    const f = game.dt * 60;',
    '    let mx = 0, my = 0;',
    '    if (h.mode === \'flee\') { mx = h.hx * kFleeSpeed * f; my = h.hy * kFleeSpeed * f; }',
    '    else if (h.mode === \'skirt\') { mx = h.hx * kSpeed * f; my = h.hy * kSpeed * f; }',
    '    else if (h.mode === \'hunt\') {',
    '      const t = game.instances.find((o) => o.alive && o.id === h.tgt) || null;',
    '      const most = kSpeed * f;',
    '      let tx = null, ty = null, far = 0;',
    '      if (t) {',
    '        const near = gap(t);',
    measure === 'edge'
      ? '        // (attacks from 0: it goes on till it is really touching, so a touch event happens)\n        if (kRange <= 0 ? over(t) > -1 : near > kRange + 0.5) { tx = t.cx; ty = t.cy; far = kRange <= 0 ? Math.max(near, 1) : near - kRange * 0.8; }'
      : '        if (near > kRange + 0.5) { tx = t.cx; ty = t.cy; far = near - kRange * 0.8; }',
    '        else face(game.pointDirection(self.cx, self.cy, t.cx, t.cy));',
    '      }',
    '      if (tx !== null && far > 0.01) {',
    round
      ? indent(lines(
        '// round the walls: a step along the shortest way through the room\'s tiles (as 🧭 Pathfinding goes)',
        'const g = go(h.path, tx, ty, Math.min(most, far));',
        'mx = g.dx; my = g.dy;',
      ), '        ')
      : indent(lines(
        '// straight at it (sliding along any wall in the way)',
        'const d = Math.hypot(tx - self.cx, ty - self.cy), m = Math.min(most, far, d);',
        'if (d > 0.01) { mx = (tx - self.cx) / d * m; my = (ty - self.cy) / d * m; }',
      ), '        '),
    '      }',
    '    }',
    '    // 🧈 smoothing: the speed it wants is eased into, so a change of mind (flee, circle, hunt) turns it, never snaps it',
    '    if (kSmooth > 0) { const e = 1 - Math.exp(-kSmooth * game.dt); h.sx += (mx - h.sx) * e; h.sy += (my - h.sy) * e; if (Math.hypot(h.sx, h.sy) < 0.01 && !mx && !my) { h.sx = 0; h.sy = 0; } mx = h.sx; my = h.sy; } else { h.sx = mx; h.sy = my; }',
    '    const want = Math.hypot(mx, my);',
    '    const went = moveBy(mx, my);',
    wall === 'bounce' && indent(lines(
      '// 🏀 running into a wall (or the room\'s edge): it bounces -- the way it hit turns round -- and keeps that way a moment',
      'if (h.mode === \'flee\' && want > 0.01 && went < want * 0.6) {',
      `  const probe = Math.max(3, want * 1.2);`,
      '  const bx = blocked(self.x + Math.sign(h.hx) * probe, self.y), by = blocked(self.x, self.y + Math.sign(h.hy) * probe);',
      '  if (bx || !by) h.hx = -h.hx;',
      '  if (by || !bx) h.hy = -h.hy;',
      `  h.bounceT = ${BOUNCE_FOR};`,
      '}',
    ), '    '),
    wall === 'wrap' && indent(lines(
      '// 🔁 the room wraps: out of one edge, in at the other',
      'if (self.cx < 0) self.x += game.width; else if (self.cx > game.width) self.x -= game.width;',
      'if (self.cy < 0) self.y += game.height; else if (self.cy > game.height) self.y -= game.height;',
    ), '    '),
    '    if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '  } else h.drove = false;',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const wall = text(s.wall) || 'bounce';
  const looks = text(s.looks), prey = text(s.prey), threat = text(s.threat), never = text(s.never);
  return lines(
    '// 🤖 Hunter AI: what it sees once everything has moved -- stronger or weaker -- and what it does about it',
    '{',
    indent(AI_STATE),
    indent(H_STATE),
    indent(HOME_AFTER_DRAG),
    indent(gapCode(measureOf(s.measure))),
    indent(numbersCode(s)),
    indent(keepOffCode({ solid: true, room: wall !== 'wrap' })),
    bool(s.walls)
      ? indent(lines(
        '// sees(o): no solid tile between its middle and o\'s (walls block its sight)',
        'const sees = (o) => {',
        '  if (!game.roomTiles) return true;',
        '  const n = Math.max(1, Math.ceil(Math.hypot(o.cx - self.cx, o.cy - self.cy) / (tile / 4)));',
        '  for (let i = 1; i < n; i++) if (game.solidAt(self.cx + (o.cx - self.cx) * i / n, self.cy + (o.cy - self.cy) * i / n)) return false;',
        '  return true;',
        '};',
      ))
      : '  const sees = (o) => true; // (it sees through walls)',
    '  const dt = Math.max(game.dt, 1 / 240);',
    `  // 💪 power: ${say(powerOf(s))}  (the node read is o)`,
    `  const pw = (o) => { try { const v = Number(${powerExpr(powerOf(s))}); return Number.isFinite(v) ? v : null; } catch (e) { return null; } };`,
    '  const mine = pw(self);',
    '  const band = mine === null ? 0 : Math.abs(mine) * kMargin;',
    '  const strong = [], weak = [], seen = {};',
    '  const myVx = self.hspeed * 60, myVy = self.vspeed * 60;',
    `  for (const o of ${allCode(s)}) {`,
    '    if (o === self || !o.alive) continue;',
    never && `    if (game.isA(o, ${q(never)})) continue;`,
    '    const d = gap(o);',
    '    if (d > kSight || !sees(o)) continue;',
    '    // how fast it closes in on this one (px a second), middle to middle -- less its own step toward it, and smoothed over',
    '    // a sixth of a second (the art\'s edges jitter as it turns: never read from them)',
    '    const dx = o.cx - self.cx, dy = o.cy - self.cy, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist;',
    '    const pr = h.prev[o.id];',
    '    const raw = pr === undefined ? 0 : (pr.dist - dist) / dt - (myVx * ux + myVy * uy);',
    '    const closing = pr === undefined ? 0 : pr.closing + (raw - pr.closing) * Math.min(1, dt * 6);',
    '    seen[o.id] = { dist, closing };',
    '    let kind = \'even\';',
    threat && `    if (game.isA(o, ${q(threat)})) kind = 'strong'; else `,
    prey && `    if (game.isA(o, ${q(prey)})) kind = 'weak'; else `,
    '    { const po = pw(o); if (mine !== null && po !== null) { if (po > mine + band) kind = \'strong\'; else if (po < mine - band) kind = \'weak\'; } }',
    '    if (kind === \'even\') continue;',
    '    (kind === \'strong\' ? strong : weak).push({ o, d, dist, ux, uy, closing });',
    '  }',
    '  h.prev = seen;',
    '  // what it decided: mode, and its way (hx, hy: a unit step)',
    '  const was = h.mode;',
    '  let mode = \'idle\', hx = 0, hy = 0;',
    '  h.bounceT = Math.max(0, h.bounceT - dt);',
    '  const danger = strong.filter((r) => r.d <= kAlarm || (r.closing > kClosing && r.d <= kCaution));',
    '  if (danger.length) {',
    '    // 🏃 away from them all (the nearer, the more it counts)',
    '    let ax = 0, ay = 0;',
    '    for (const r of danger) { const w = 1 + (kCaution - Math.min(r.d, kCaution)) / Math.max(kCaution, 1); ax -= r.ux * w; ay -= r.uy * w; }',
    '    const al = Math.hypot(ax, ay);',
    '    if (al < 0.05) { const n = danger.reduce((a, b) => (b.d < a.d ? b : a)); ax = -n.ux; ay = -n.uy; } else { ax /= al; ay /= al; }',
    '    mode = \'flee\';',
    '    if (h.bounceT > 0 && was === \'flee\') { hx = h.hx; hy = h.hy; } else { hx = ax; hy = ay; }',
    '    h.flee = kFleeFor;',
    '  } else if (h.flee > 0 && strong.length === 0 && was === \'flee\') {',
    '    // 🏃 the threat is gone: it runs on a moment',
    '    mode = \'flee\'; hx = h.hx; hy = h.hy; h.flee -= dt;',
    '  } else {',
    '    h.flee = 0;',
    bool(s.skirt) && indent(lines(
      'const near = strong.filter((r) => r.d <= kCaution);',
      'if (near.length) {',
      '  // 🌀 round it: a quarter turn to one side, holding its distance',
      '  const n = near.reduce((a, b) => (b.d < a.d ? b : a));',
      '  const hold = (kAlarm + kCaution) / 2;',
      '  const k = Math.max(-1, Math.min(1, (hold - n.d) / Math.max(1, kCaution - kAlarm) * 2));',
      '  const tries = [h.dir || 1, -(h.dir || 1)].map((side) => {',
      '    let vx = -n.uy * side - n.ux * k, vy = n.ux * side - n.uy * k;',
      '    const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;',
      '    // ahead: no nearer the others, no nearer than the alarm to this one, nothing in the way',
      `    const ax = self.cx + vx * ${LOOK_AHEAD}, ay = self.cy + vy * ${LOOK_AHEAD};`,
      '    let fine = !blocked(self.x + vx * ' + LOOK_AHEAD + ', self.y + vy * ' + LOOK_AHEAD + ');',
      '    for (const r of near) {',
      '      const after = Math.hypot(r.o.cx - ax, r.o.cy - ay);',
      '      if (r === n ? r.d + (after - r.dist) < kAlarm : after < r.dist - 3) fine = false;',
      '    }',
      '    return { side, vx, vy, fine };',
      '  });',
      '  const pick = tries.find((t) => t.fine);',
      '  if (pick) { mode = \'skirt\'; hx = pick.vx; hy = pick.vy; h.dir = pick.side; }',
      '  else mode = \'wait\'; // no way round without nearing another: it stops and waits',
      '}',
    ), '    '),
    '    if (mode === \'idle\' && weak.length) {',
    '      // 🎯 the nearest weaker one -- it only swaps from the one it hunts when another is clearly closer (no flip-flopping)',
    '      let t = weak.reduce((a, b) => (b.d < a.d ? b : a));',
    '      const cur = weak.find((r) => r.o.id === h.tgt);',
    '      if (cur && cur !== t && t.d > cur.d * 0.75 - 5) t = cur;',
    '      mode = \'hunt\';',
    '      if (h.tgt !== t.o.id) { h.tgt = t.o.id; h.path = {}; game.send(\'hunts\', self); }',
    '    }',
    '  }',
    '  if (mode !== \'hunt\') h.tgt = null;',
    '  h.mode = mode === \'wait\' ? \'wait\' : mode; h.hx = hx; h.hy = hy;',
    '  if (mode === \'flee\' && was !== \'flee\') game.send(\'flees\', self);',
    '  if (mode === \'wait\' && was !== \'wait\') game.send(\'waits\', self);',
    '  // ⚔️ on the prey, within its attack range (and half a pixel), ready: 📨 "attack" to it, "attacked" to itself',
    '  h.wait = Math.max(0, h.wait - game.dt);',
    '  if (mode === \'hunt\') {',
    '    const t = game.instances.find((o) => o.alive && o.id === h.tgt);',
    '    if (t && gap(t) <= kRange + 0.5 && h.wait <= 0) {',
    '      h.wait = kEvery;',
    '      game.send(\'attack\', t);',
    '      game.send(\'attacked\', self);',
    '    }',
    '  }',
    '  // it wants to move it while it has something to do (a hold counts: it stands) -- the copy the player controls too: it plays it',
    '  ai.want.hunt = mode !== \'idle\';',
    '  if (h.drove && !ai.want.hunt) { self.hspeed = 0; self.vspeed = 0; h.drove = false; }',
    indent(STOPS),
    '}',
  );
}

function roomStartCode(): string {
  return lines(
    '// 🤖 Hunter AI: a room starts: nothing seen, nothing hunted, home here',
    '{',
    indent(AI_STATE),
    indent(H_STATE),
    indent(ROOM_START),
    '  ai.want.hunt = false;',
    `  self.vars._hunt = ${START};`,
    '}',
  );
}

export const hunter: BehaviourDef = {
  id: 'hunter',
  icon: '🤖',
  name: 'Hunter AI',
  group: '🧠 Thinking (AI)',
  what: 'It hunts what is weaker than it and keeps away from what is stronger: runs from a threat that closes in, circles one that doesn’t, and bounces off the walls.',
  words: 'hunter ai bot auto play power level weaker stronger flee run away avoid predator prey hunt chase circle skirt bounce agar eat bigger smaller npc',
  help: [
    'Put it on the node the camera follows and it plays by itself (it moves the copy the player controls too: take the joystick blocks off it). Each frame it reads the power of every node it sees and calls each one stronger (a threat), weaker (prey) or even (left alone, within the “even” margin).',
    '🏃 It FLEES a stronger one that’s inside the alarm distance, or that is closing in on it (its distance shrinking faster than it walks toward it) inside the caution distance: away from all of them, bouncing off walls (or sliding along them, or coming out the other side if the room wraps). It runs on a moment after the threat is gone.',
    '🌀 It SKIRTS a stronger one inside the caution distance that isn’t chasing: it holds its distance and circles it, the side that doesn’t take it nearer another threat. With no way round, it stops and waits.',
    '🎯 Otherwise it HUNTS the nearest weaker one and attacks it (📨 “attack” to it: ❤️ Health & damage there takes its variable damage). With nothing to do, 🚶 Wander and the others take over.',
    'The { } settings make it yours — and its numbers too (distances, speeds, margin, attack range) can be a { } like `{Power} * 10` or a node’s variable, worked out each frame: “Power is” can be `{Power}`, `{level}`, `{hp} * {damage}` or any expression of the node read (o); “Looks at”, “Always hunts”, “Always flees from” and “Ignores” take a node or a list (“Rat, Wolf”).',
    'It moves first of the thinking behaviours. It tells the copy 📨 hunts, flees, waits and attacked: add those events with one tap.',
  ],
  settings: [
    { key: 'power', label: 'Power is', kind: 'text', default: '{Power}', hint: 'An expression of the node it reads: {Power} its variable, {hp} * {damage}, o.w * o.h… The same reads its own power.' },
    { key: 'looks', label: 'Looks at', kind: 'object', default: '', blank: 'every node', hint: 'A node or a list of them (“Rat, Wolf”).' },
    { key: 'prey', label: 'Always hunts', kind: 'object', default: '', blank: 'only by power', hint: 'Nodes it hunts whatever their power.' },
    { key: 'threat', label: 'Always flees from', kind: 'object', default: '', blank: 'only by power', hint: 'Nodes it runs from whatever their power.' },
    { key: 'never', label: 'Ignores', kind: 'object', default: '', blank: 'none', hint: 'Nodes it never reads at all.' },
    { key: 'margin', label: 'Counts as even within (%)', kind: 'number', live: true, default: 10, min: 0, max: 1000, hint: 'Power within this share of its own is left alone.' },
    { key: 'sight', label: 'Sees from (px)', kind: 'number', live: true, default: 350, min: 0, max: 10000 },
    { key: 'walls', label: 'Can’t see through solid tiles', kind: 'bool', default: true },
    { key: 'measure', label: 'Distance is measured', kind: 'choice', default: 'edge', options: [['edge', '▭ edge to edge (the art’s edges)'], ['edgePoint', '◧ its edge to the other’s middle'], ['point', '✛ middle to middle (as GameMaker)']], hint: 'What every distance below counts from.' },
    { key: 'alarm', label: 'Runs when a stronger one is within (px)', kind: 'number', live: true, default: 110, min: 0, max: 10000 },
    { key: 'caution', label: 'Keeps away from a stronger one within (px)', kind: 'number', live: true, default: 220, min: 0, max: 10000, hint: 'Where it starts circling, and where a chase is noticed.' },
    { key: 'closing', label: 'Counts it as chasing when it closes at (px a second)', kind: 'number', live: true, default: 40, min: 0, max: 10000 },
    { key: 'skirt', label: 'Circles a stronger one that isn’t chasing', kind: 'bool', default: true, hint: 'Off: it only runs.' },
    { key: 'speed', label: 'Hunts at (px a frame)', kind: 'number', live: true, default: 2.5, min: 0.1, max: 30 },
    { key: 'fleeSpeed', label: 'Runs at (px a frame)', kind: 'number', live: true, default: 3, min: 0.1, max: 30 },
    { key: 'fleeFor', label: 'Runs on after it is safe (s)', kind: 'number', live: true, default: 1.2, min: 0, max: 60 },
    { key: 'wall', label: 'At a wall or the room’s edge', kind: 'choice', default: 'bounce', options: [['bounce', '🏀 it bounces off'], ['slide', '➡️ it slides along it'], ['wrap', '🔁 the room wraps: out one side, in the other']] },
    { key: 'round', label: 'Goes round walls to prey (finds a way)', kind: 'bool', default: true },
    { key: 'range', label: 'Attacks from (px)', kind: 'number', live: true, default: 4, min: 0, max: 5000 },
    { key: 'smooth', label: 'Smoothing (turns per second, 0 off)', kind: 'number', live: true, default: 8, min: 0, max: 60, hint: 'How fast it changes direction and speed: low is a long, gentle turn, high is quick. 0: no easing.' },
    { key: 'every', label: 'Attacks every (s)', kind: 'number', live: true, default: 1, min: 0.05, max: 60 },
    { key: 'damage', label: 'Damage (hit points an attack takes)', kind: 'number', default: 1, min: 0, max: 1000000 },
    FACE_SETTING,
  ],
  summary: (s) => [
    `hunts weaker (power ${say(powerOf(s))}), runs from stronger`,
    `sees ${lit(sightOf(s))} px`,
  ].join(' · '),
  warn: (s, obj) =>
    hasOn(obj, 'followAttack') ? '🎯 Follow & attack is on it too: both would move it. Take one off.'
      : alarmOf(s) < num(s.alarm, 110, 0, 10000) || cautionOf(s) < num(s.caution, 220, 0, 10000) ? 'The caution and alarm distances can’t be past its sight: they are held to it.'
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'hunts', icon: '🎯', label: 'When it picks prey', help: 'It starts hunting one: a “!”, a growl.', make: () => messageEvent('hunts', '🤖 Hunter AI sends "hunts" to this copy when it picks something weaker to hunt.\nYour blocks go under this line.') },
    { key: 'flees', icon: '🏃', label: 'When it starts running', help: 'It runs from a stronger one: a gasp, a puff of dust.', make: () => messageEvent('flees', '🤖 Hunter AI sends "flees" to this copy when it starts running from something stronger.\nYour blocks go under this line.') },
    { key: 'waits', icon: '✋', label: 'When it holds still', help: 'No way round a threat: it stops and waits.', make: () => messageEvent('waits', '🤖 Hunter AI sends "waits" to this copy when it stops to wait (no way round without nearing another threat).\nYour blocks go under this line.') },
    { key: 'attacks', icon: '⚔️', label: 'When it attacks', help: 'Each attack: swing, bite, a sound.', make: () => messageEvent('attacked', '🤖 Hunter AI sends "attacked" to this copy each time it attacks (the one it attacks gets "attack":\n❤️ Health & damage there takes its damage). Your blocks go under this line.') },
  ],
};
