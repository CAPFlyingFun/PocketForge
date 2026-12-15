// behaviours/companion.ts
// ------------------------------------------------------------
// 🐕 COMPANION: a follower that behaves like a pet or a party member. It trots after a named leader (or the player),
// keeping to a formation spot beside it, running to catch up when it's left behind and jumping to it when it's far too
// far. When the leader stands still a while it waits (sits, with a little bob). It helps too: it goes for enemies that
// come near the leader and attacks them, and it fetches pickups lying about and carries them to the leader.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  what it keeps, and its variable damage
//   🔁 Every frame                   to where it goes: an enemy, a pickup, the leader (its spot), facing its way
//   🌇 Every frame, last             teleport, who it fights, what it fetches, its attack, sitting and bobbing
//   📨 "heel"                        it follows the leader (the default)
//   📨 "stay"                        it stops following and stays where it is (it still fights what comes in reach)
//   🚪 When a room starts            carried into a new room: nothing chased, nothing carried
//
// It is one of the 🧠 thinking behaviours (wander.ts's header): it moves its copy through the "chase" place in the order,
// so 🚶 Wander, 🐟 Flock and 🧭 Pathfinding wait while it follows or helps, and wander again if there's no leader. It
// moves in a straight line, sliding along solid tiles (no way-finding: it teleports if it gets far behind). On the copy
// the player controls (🎮) it never moves it.
//
// ATTACKS use the same 📨 protocol as 🎯 Follow & attack and ⚔️ Combatant: the one attacked hears "attack" with other
// the companion, and ❤️ Health & damage there takes other.damage (its variable damage). It tells itself "attacked".
// FETCHING: a pickup within reach of the leader (not one it already brought) is picked up by touching it, carried above
// its head (the pickup's variable _carriedBy says whose) and put down on the leader, where 📦 Collectible takes it.
//
// What it keeps about a copy: self.vars._comp (following or staying, who it fights, what it carries, how long it has
// been idle), self.vars.damage, and with the others self.vars._ai. It tells the copy 📨 "assists" (it picks an enemy),
// "attacked", "fetches" (picked a pickup up), "fetched" (put it down by the leader), "teleported", "sits" and "gets up".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';
import { AI_STATE, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, faceCode, keepOffCode, say } from './wander';
import { gapCode, measureOf } from './pathfinding';

const speedOf = (s: Settings) => num(s.speed, 2.5, 0.1, 30);
const offXOf = (s: Settings) => num(s.offX, -40, -2000, 2000);
const offYOf = (s: Settings) => num(s.offY, 24, -2000, 2000);
const slackOf = (s: Settings) => num(s.slack, 24, 0, 2000);
const catchAtOf = (s: Settings) => Math.max(num(s.catchAt, 140, 0, 5000), slackOf(s));
const catchByOf = (s: Settings) => num(s.catchBy, 1.8, 1, 10);
const teleportOf = (s: Settings) => num(s.teleport, 700, 0, 20000);
const sitAfterOf = (s: Settings) => num(s.sitAfter, 2, 0, 600);
const bobOf = (s: Settings) => num(s.bob, 2, 0, 50);
const guardOf = (s: Settings) => num(s.guard, 220, 0, 10000);
const rangeOf = (s: Settings) => num(s.range, 6, 0, 5000);
const everyOf = (s: Settings) => num(s.every, 1, 0.05, 60);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
const fetchRangeOf = (s: Settings) => num(s.fetchRange, 200, 0, 10000);
const giveOf = (s: Settings) => num(s.give, 30, 0, 2000);
/** How long a pickup it has just brought is left alone before it may fetch it again (seconds; GAME TUNING). */
const LEAVE_BE = 8;
/** (code) The leader: the nearest copy of the node named, or the player -- never the companion itself. */
const leaderCode = (s: Settings) => `${text(s.leader) ? `game.nearest(${q(text(s.leader))}, self)` : 'game.controlled'}`;
const leaderWords = (s: Settings) => say(text(s.leader)) || 'the player';
/** (code) The copies it fights / fetches: the nodes named, or none. */
const foesCode = (s: Settings) => (text(s.enemies) ? `game.all(${q(text(s.enemies))})` : '[]');
const itemsCode = (s: Settings) => (text(s.fetch) ? `game.all(${q(text(s.fetch))})` : '[]');

/** What it keeps, as it starts. */
const START = '{ follow: true, enemy: null, item: null, carry: null, wait: 0, idle: 0, sit: false, bobY: 0, lx: null, ly: null, done: {}, drove: false }';
const C_STATE = `const c = self.vars._comp || (self.vars._comp = ${START});`;

function createCode(s: Settings): string {
  return lines(
    '// 🐕 Companion: what it keeps -- following (not told to stay), who it fights, what it fetches and carries, how long',
    `// everything has been quiet -- and how hard it hits: its variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes.`,
    '// A copy with a damage of its own already keeps it.',
    '{',
    indent(AI_STATE),
    `  self.vars._comp = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const range = rangeOf(s);
  return lines(
    `// 🐕 Companion: to an enemy it fights, a pickup it fetches, the leader it carries one to, or its spot by ${leaderWords(s)}`,
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    '  if (ai.want.chase && !self.dragging && !self.onGrid && !self.isControlled) {',
    '    c.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(faceCode(s.face), '    '),
    indent(gapCode(measureOf(s.measure)), '    '),
    `    const most = ${lit(speedOf(s))} * game.dt * 60;`,
    `    let L = ${leaderCode(s)}; if (L === self) L = null;`,
    `    const en = c.enemy === null ? null : ${foesCode(s)}.find((o) => o !== self && o.id === c.enemy) || null;`,
    `    const it = c.carry !== null ? null : c.item === null ? null : ${itemsCode(s)}.find((o) => o.id === c.item) || null;`,
    '    let tx = null, ty = null, far = 0, run = 1;',
    '    if (en) {',
    `      // a little inside its attack range (${lit(range)} px), then it stands, facing it`,
    '      const near = gap(en);',
    `      if (near > ${lit(range + 0.5)}) { tx = en.cx; ty = en.cy; far = near - ${lit(range * 0.8)}; run = ${lit(catchByOf(s))}; }`,
    '      else face(game.pointDirection(self.cx, self.cy, en.cx, en.cy));',
    '    } else if (c.carry !== null && L) {',
    '      // carrying a pickup to the leader',
    '      const near = gap(L);',
    `      if (near > ${lit(giveOf(s))}) { tx = L.cx; ty = L.cy; far = near - ${lit(giveOf(s) * 0.8)}; }`,
    '    } else if (it) {',
    '      const near = gap(it);',
    '      if (near > 2) { tx = it.cx; ty = it.cy; far = near; }',
    '    } else if (L && c.follow) {',
    '      // its spot: the formation offset from the leader. Near enough, it stands; far, it runs to catch up',
    `      const sx = L.cx + ${lit(offXOf(s))}, sy = L.cy + ${lit(offYOf(s))}, d = Math.hypot(sx - self.cx, sy - (self.cy - c.bobY)); // (its sitting bob doesn't count)`,
    `      if (d > ${lit(slackOf(s))}) { tx = sx; ty = sy; far = d - ${lit(slackOf(s) * 0.5)}; if (d > ${lit(catchAtOf(s))}) run = ${lit(catchByOf(s))}; }`,
    '    }',
    '    let mx = 0, my = 0;',
    '    if (tx !== null && far > 0.01) {',
    '      const d = Math.hypot(tx - self.cx, ty - self.cy), m = Math.min(most * run, far, d);',
    '      if (d > 0.01) { mx = (tx - self.cx) / d * m; my = (ty - self.cy) / d * m; }',
    '    }',
    '    const went = moveBy(mx, my);',
    '    if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '  } else c.drove = false;',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const range = rangeOf(s), tele = teleportOf(s), sit = sitAfterOf(s), bob = bobOf(s);
  return lines(
    '// 🐕 Companion: once everything has moved -- teleport, who it fights and its attack, what it fetches, sitting',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(HOME_AFTER_DRAG),
    indent(gapCode(measureOf(s.measure))),
    '  const dt = game.dt;',
    `  let L = ${leaderCode(s)}; if (L === self) L = null;`,
    '  c.wait = Math.max(0, c.wait - dt);',
    '  for (const k of Object.keys(c.done)) if (c.done[k] < game.time) delete c.done[k];',
    '  // the leader standing still: it has not moved since the last frame',
    '  const moved = !L || c.lx === null || Math.hypot(L.cx - c.lx, L.cy - c.ly) > 0.05 * dt * 60;',
    '  if (L) { c.lx = L.cx; c.ly = L.cy; } else { c.lx = null; c.ly = null; }',
    tele > 0 && lines(
      `  // 💨 further from the leader than ${lit(tele)} px: it is there at once (at its spot, or the leader's if that is in a wall)`,
      `  if (L && c.follow && !self.dragging && !self.isControlled && Math.hypot(L.cx - self.cx, L.cy - self.cy) > ${lit(tele)}) {`,
      `    let sx = L.cx + ${lit(offXOf(s))}, sy = L.cy + ${lit(offYOf(s))};`,
      '    if (game.solidAt(sx, sy)) { sx = L.cx; sy = L.cy; }',
      '    self.x = Math.max(0, Math.min(game.width - self.w, sx - self.w / 2)); self.y = Math.max(0, Math.min(game.height - self.h, sy - self.h / 2));',
      '    self.hspeed = 0; self.vspeed = 0; c.enemy = null; c.item = null; c.bobY = 0;',
      '    game.send(\'teleported\', self);',
      '  }',
    ),
    '  // ⚔️ who it fights: the nearest enemy near the leader (when it stays: near itself), within its attack range it hits',
    `  const foes = ${foesCode(s)};`,
    '  const hurts = (o) => o !== self && o.alive && !(game.canHurt && !game.canHurt(self, o)) && !(o.vars._health && o.vars._health.out);',
    `  const reaches = (o) => (L && c.follow ? Math.hypot(o.cx - L.cx, o.cy - L.cy) <= ${lit(guardOf(s))} : gap(o) <= ${lit(range + 0.5)});`,
    '  let en = c.enemy === null ? null : foes.find((o) => o.id === c.enemy) || null;',
    '  if (en && !(hurts(en) && reaches(en))) en = null;',
    '  if (!en) c.enemy = null;',
    '  if (!en) {',
    '    let bd = Infinity;',
    '    for (const o of foes) { if (!hurts(o) || !reaches(o)) continue; const d = gap(o); if (d < bd) { en = o; bd = d; } }',
    '    if (en) { c.enemy = en.id; game.send(\'assists\', self); }',
    '  }',
    `  if (en && gap(en) <= ${lit(range + 0.5)} && c.wait <= 0) {`,
    `    c.wait = ${lit(everyOf(s))};`,
    '    game.send(\'attack\', en);',
    '    game.send(\'attacked\', self);',
    '  }',
    '  // 🦴 fetching: a pickup it carries, goes for, or picks (the nearest one lying about near the leader)',
    `  const items = ${itemsCode(s)};`,
    '  let held = c.carry === null ? null : items.find((o) => o.id === c.carry) || null;',
    '  if (c.carry !== null && (!held || held.vars._carriedBy !== self.id)) { c.carry = null; held = null; }',
    '  let want = c.item === null ? null : items.find((o) => o.id === c.item) || null;',
    '  if (want && (want.vars._carriedBy !== undefined || c.carry !== null)) want = null;',
    '  c.item = want ? want.id : null;',
    '  if (!want && !held && !en && L && c.follow) {',
    '    let bd = Infinity;',
    '    for (const o of items) {',
    '      if (o === self || o.vars._carriedBy !== undefined || c.done[o.id] !== undefined) continue;',
    '      const fromL = Math.hypot(o.cx - L.cx, o.cy - L.cy);',
    `      if (fromL > ${lit(fetchRangeOf(s))} || fromL <= ${lit(giveOf(s) + 12)}) continue;`,
    '      const d = gap(o); if (d < bd) { want = o; bd = d; }',
    '    }',
    '    if (want) c.item = want.id;',
    '  }',
    '  if (want && !held && gap(want) <= 4) {',
    '    held = want; want = null; c.item = null; c.carry = held.id; held.vars._carriedBy = self.id; held.hspeed = 0; held.vspeed = 0;',
    '    game.send(\'fetches\', self);',
    '  }',
    '  if (held) {',
    '    held.x = self.cx - held.w / 2; held.y = self.y - held.h; held.hspeed = 0; held.vspeed = 0;',
    `    if (L && gap(L) <= ${lit(giveOf(s))}) {`,
    '      // put down on the leader (where 📦 Collectible takes it)',
    '      held.x = L.cx - held.w / 2; held.y = L.cy - held.h / 2;',
    '      delete held.vars._carriedBy;',
    `      c.done[held.id] = game.time + ${LEAVE_BE}; c.carry = null;`,
    '      game.send(\'fetched\', self);',
    '    }',
    '  }',
    sit > 0 && lines(
      `  // 🪑 quiet for ${lit(sit)} s (the leader standing still -- or told to stay -- and nothing to do): it sits`,
      '  const busy = !!en || c.item !== null || c.carry !== null;',
      '  const settled = !busy && self.speed < 0.05 && (!c.follow || !moved);',
      '  c.idle = settled ? c.idle + dt : 0;',
      `  const sits = c.idle >= ${lit(sit)};`,
      '  if (sits && !c.sit) { c.sit = true; game.send(\'sits\', self); }',
      '  else if (!sits && c.sit) { c.sit = false; game.send(\'gets up\', self); }',
    ),
    bob > 0 && lines(
      `  // a little bob while it sits (put back when it gets up)`,
      `  const nb = c.sit ? Math.sin(game.time * 4) * ${lit(bob)} * 0.5 + ${lit(bob)} * 0.5 : 0;`,
      '  if (nb !== c.bobY) { self.y += nb - c.bobY; c.bobY = nb; }',
    ),
    '  // it wants to move it while it follows, fights, fetches or carries -- never the copy the player controls',
    '  ai.want.chase = !self.isControlled && (!!en || c.item !== null || c.carry !== null || (c.follow && !!L));',
    '  if (c.drove && !ai.want.chase) { self.hspeed = 0; self.vspeed = 0; c.drove = false; }',
    indent(STOPS),
    '}',
  );
}

function roomStartCode(): string {
  return lines(
    '// 🐕 Companion: a room starts (it may have been carried in from another one): nothing fought, fetched or carried',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(ROOM_START),
    '  ai.want.chase = false;',
    '  c.enemy = null; c.item = null; c.carry = null; c.lx = null; c.ly = null; c.idle = 0; c.sit = false; c.bobY = 0;',
    '}',
  );
}

export const companion: BehaviourDef = {
  id: 'companion',
  icon: '🐕',
  name: 'Companion',
  group: '🧠 Thinking (AI)',
  what: 'It follows a leader at a comfortable distance, waits when the leader waits, helps in a fight and fetches pickups.',
  words: 'companion pet dog follower follow party member ally sidekick partner buddy friend heel stay sit fetch bring assist help guard leader formation teleport catch up',
  help: [
    'It follows the leader — the nearest of a node you name (blank: the player) — to a spot beside it (the formation offset, in pixels right and down of the leader). Near enough it stands; left behind it runs at a faster speed to catch up; far past “jumps to the leader past” it is simply there.',
    'When the leader stands still for a while (and it has nothing to do) it sits: 📨 “sits”, with a small bob; 📨 “gets up” when anything changes.',
    'It helps: an enemy (a node you name) that comes within “guards the leader within” of the leader is fought. It goes to it and attacks every so often with 📨 “attack” — ❤️ Health & damage there takes its damage (its variable damage; in your own “When it gets message attack” event other is the attacker). It tells itself 📨 “attacked”.',
    'It fetches: a pickup (a node you name) lying within reach of the leader is touched, carried over its head and put down on the leader, where 📦 Collectible takes it. 📨 “fetches” and “fetched”.',
    'Tell it by messages: 📨 “stay” — it stops following and stays where it is (it still fights what comes within its attack range); 📨 “heel” — it follows again. Send them to it from a button, a key or another node.',
    'It moves in a straight line, sliding along solid tiles. It comes before 🚶 Wander, 🐟 Flock and 🧭 Pathfinding: they wait while it follows or helps.',
  ],
  settings: [
    { key: 'leader', label: 'Follows', kind: 'object', default: '', blank: 'the player (🎮)' },
    { key: 'speed', label: 'Walks at (px a frame)', kind: 'number', default: 2.5, min: 0.1, max: 30 },
    { key: 'offX', label: 'Stands this far right of the leader (px)', kind: 'number', default: -40, min: -2000, max: 2000, hint: 'Negative: to its left (behind it, for one that faces right).' },
    { key: 'offY', label: 'Stands this far below the leader (px)', kind: 'number', default: 24, min: -2000, max: 2000 },
    { key: 'slack', label: 'Stands still within (px)', kind: 'number', default: 24, min: 0, max: 2000, hint: 'Near enough to its spot, it doesn’t move.' },
    { key: 'catchAt', label: 'Runs to catch up past (px)', kind: 'number', default: 140, min: 0, max: 5000 },
    { key: 'catchBy', label: 'Runs this many times faster', kind: 'number', default: 1.8, min: 1, max: 10 },
    { key: 'teleport', label: 'Jumps to the leader past (px)', kind: 'number', default: 700, min: 0, max: 20000, hint: '0: never.' },
    { key: 'sitAfter', label: 'Sits when all is quiet for (s)', kind: 'number', default: 2, min: 0, max: 600, hint: '0: never sits.' },
    { key: 'bob', label: 'Bobs while it sits (px)', kind: 'number', default: 2, min: 0, max: 50, shown: (s) => sitAfterOf(s) > 0 },
    { key: 'enemies', label: 'Fights (nodes)', kind: 'object', default: '', blank: 'nothing', hint: 'Names, with commas.' },
    { key: 'guard', label: 'Guards the leader within (px)', kind: 'number', default: 220, min: 0, max: 10000, shown: (s) => !!text(s.enemies) },
    { key: 'range', label: 'Attacks from (px)', kind: 'number', default: 6, min: 0, max: 5000, shown: (s) => !!text(s.enemies), hint: 'Edge to edge: 0 touching.' },
    { key: 'every', label: 'Attacks every (s)', kind: 'number', default: 1, min: 0.05, max: 60, shown: (s) => !!text(s.enemies) },
    { key: 'damage', label: 'Damage (hit points an attack takes)', kind: 'number', default: 1, min: 0, max: 1000000, shown: (s) => !!text(s.enemies), hint: 'Its variable damage, as it starts.' },
    { key: 'fetch', label: 'Fetches (nodes)', kind: 'object', default: '', blank: 'nothing', hint: 'Names, with commas.' },
    { key: 'fetchRange', label: 'Fetches within (px) of the leader', kind: 'number', default: 200, min: 0, max: 10000, shown: (s) => !!text(s.fetch) },
    { key: 'give', label: 'Puts it down within (px) of the leader', kind: 'number', default: 30, min: 0, max: 2000, shown: (s) => !!text(s.fetch) },
    { key: 'measure', label: 'Distance is measured', kind: 'choice', default: 'edge', options: [['edge', '▭ edge to edge (the art’s edges)'], ['edgePoint', '◧ its edge to the other’s middle'], ['point', '✛ middle to middle (as GameMaker)']], hint: 'What its attack range and “puts it down” count from.' },
    FACE_SETTING,
  ],
  summary: (s) => [
    `follows ${leaderWords(s)} at ${lit(offXOf(s))}, ${lit(offYOf(s))}`,
    text(s.enemies) && `fights ${say(text(s.enemies))}`,
    text(s.fetch) && `fetches ${say(text(s.fetch))}`,
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    text(s.leader) && text(s.leader).split(',').map((n) => n.trim()).includes(obj.name) ? 'It follows the nearest other ' + obj.name + ' (never itself).'
      : text(s.enemies) && text(s.enemies).split(',').map((n) => n.trim()).includes(obj.name) ? `It fights other ${obj.name}s: every one of them is fair game.`
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode())]),
    event('message', [code(lines(
      '// 🐕 Companion: told to heel -- it follows the leader again',
      '{',
      indent(C_STATE),
      '  c.follow = true;',
      '}',
    ))], 'heel'),
    event('message', [code(lines(
      '// 🐕 Companion: told to stay -- it stops following and stays where it is (it still fights what comes in its attack range)',
      '{',
      indent(C_STATE),
      '  c.follow = false; c.item = null;',
      '}',
    ))], 'stay'),
  ],
  optional: [
    { key: 'assists', icon: '🛡', label: 'When it goes for an enemy', help: 'It picks an enemy near the leader: a bark.', make: () => messageEvent('assists', '🐕 Companion sends "assists" to this copy when it picks an enemy to fight.\nYour blocks go under this line.') },
    { key: 'attacks', icon: '⚔️', label: 'When it attacks', help: 'Each attack: a bite, a sound, a flash.', make: () => messageEvent('attacked', '🐕 Companion sends "attacked" to this copy each time it attacks (the one it attacks gets "attack").\nYour blocks go under this line.') },
    { key: 'fetches', icon: '🦴', label: 'When it picks a pickup up', help: 'It touched a pickup and has it.', make: () => messageEvent('fetches', '🐕 Companion sends "fetches" to this copy when it picks a pickup up to carry it.\nYour blocks go under this line.') },
    { key: 'fetched', icon: '🎁', label: 'When it brings it', help: 'It put the pickup down on the leader.', make: () => messageEvent('fetched', '🐕 Companion sends "fetched" to this copy when it puts a pickup down on the leader.\nYour blocks go under this line.') },
    { key: 'sits', icon: '🪑', label: 'When it sits', help: 'All is quiet: switch to a sitting picture.', make: () => messageEvent('sits', '🐕 Companion sends "sits" to this copy when all has been quiet long enough for it to sit.\nYour blocks go under this line.') },
    { key: 'getsUp', icon: '🐾', label: 'When it gets up', help: 'It was sitting and something changed.', make: () => messageEvent('gets up', '🐕 Companion sends "gets up" to this copy when it stops sitting.\nYour blocks go under this line.') },
    { key: 'teleported', icon: '💨', label: 'When it jumps to the leader', help: 'It was too far behind: a puff of smoke.', shown: (s) => teleportOf(s) > 0, make: () => messageEvent('teleported', '🐕 Companion sends "teleported" to this copy when it jumps to the leader.\nYour blocks go under this line.') },
  ],
};
