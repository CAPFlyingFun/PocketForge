// behaviours/autoShooter.ts
// ------------------------------------------------------------
// 🔫 AUTO-SHOOTER: it shoots a node you name (a bullet) by itself -- at the nearest target in range, straight ahead,
// or at the finger while it's held -- every few seconds, one or several at once; it turns to aim (or only its
// turret does), firing from its 📍 Muzzle point when it has one; optional ammo with a reload.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created          what it keeps; its ammo (its own variable ammo), if it has any
//   🌇 Every frame, last     reloads; finds what it aims at; turns toward it; fires once it's lined up and ready
//
// Why the end of the frame: its aim -- the picture's angle -- has the final say over anything that turned it this
// frame (a "face where it goes" block, another behaviour), whatever order they're in; and it fires from where its
// gun is drawn, once everything (a turret riding on its hull too) has moved.
//
// It shoots the way the existing blocks do: the gun turns by self.aimAt (🎯 Face …), is lined up by self.aimOff
// (🎯 Only continue if aimed), is ready by self.ready (⏳ Only continue if ready), and makes each shot by
// self.spawnAt (📍 Make … at my point: its pivot on the point, facing the way it flies, moving at its speed).
// Each shot is marked with who fired it (its self.vars._shot): ❤️ Health & damage never lets it hurt them.
//
// What it keeps about a copy: self.vars._shooter (whether it's reloading, and till when), and its own variable
// ammo when it has ammo. It tells the copy what happens by 📨 messages: "fired", "out of ammo", "reloaded".
// ------------------------------------------------------------
import type { ObjectDef } from '../types';
import type { BehaviourDef, Settings } from './types';
import { blank, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

/** What it shoots at: 'target' (the nearest in range), 'ahead' (the way it faces) or 'finger' (while it's held). */
const aimOf = (s: Settings) => (['target', 'ahead', 'finger'].includes(String(s.aim)) ? String(s.aim) : 'target');
/** What turns to aim: 'self', 'rider' (its turret) or 'none' (its shots fly at it). Straight ahead: nothing. */
const turnOf = (s: Settings) => (aimOf(s) === 'ahead' ? 'none' : ['self', 'rider', 'none'].includes(String(s.turn)) ? String(s.turn) : 'self');
const everyOf = (s: Settings) => num(s.every, 0.6, 0.05, 60);
const speedOf = (s: Settings) => num(s.speed, 8, 0, 100);
const countOf = (s: Settings) => Math.round(num(s.count, 1, 1, 12));
const spreadOf = (s: Settings) => num(s.spread, 30, 0, 360);
const turningOf = (s: Settings) => num(s.turning, 6, 0, 180);
const rangeOf = (s: Settings) => num(s.range, 300, 0, 10000);
/** Shots before it reloads (0: it never runs out). */
const clipOf = (s: Settings) => (blank(s.ammo) ? 0 : Math.round(num(s.ammo, 6, 1, 9999)));
const reloadOf = (s: Settings) => num(s.reload, 1.5, 0, 60);
/** 🤝 Its shots and its own team: 'on' they hurt it too, 'off' never, '' the game's Friendly fire. */
const friendlyOf = (s: Settings) => (['on', 'off'].includes(String(s.friendly)) ? String(s.friendly) : '');
/** The point it fires from ('' : its edge). */
const pointOf = (s: Settings) => text(s.point).replace(/\s+/g, ' ');
/** Lined up: within this many degrees of what it aims at, it fires. */
const LINED_UP = 12;
/** The name of its cooldown (self.ready): its own, so it never shares one with your ⏳ blocks. */
const COOLDOWN = 'auto-shooter';

/** What it aims at, in words ("it aims at …"; straight ahead: no target). */
function aimWords(s: Settings): string {
  const a = aimOf(s);
  if (a === 'ahead') return 'straight ahead';
  if (a === 'finger') return 'the finger while it’s held';
  const who = text(s.target) ? `the nearest ${text(s.target)}` : 'the player';
  return rangeOf(s) > 0 ? `${who} within ${lit(rangeOf(s))} px` : `${who}, at any distance`;
}

/** Whether a node's own events put it on something turning with it (so it can't aim by itself). */
function ridesTurningWith(obj: ObjectDef): boolean {
  return obj.events.some((e) => !e.off && e.actions.some((a) => !a.off && (
    (a.block === 'attachAtPoint' && String(a.args.turn || 'with') === 'with') || (a.block === 'attachTo' && a.args.turns === 'with'))));
}

// ------------------------------------------------------------
// The code
// ------------------------------------------------------------
function createCode(s: Settings): string {
  const clip = clipOf(s);
  return lines(
    '// 🔫 Auto-shooter: what it keeps (whether it\'s reloading, and till when)',
    'self.vars._shooter = { reloading: false, reloadAt: 0 };',
    clip > 0 && lines(
      `// its ammo: its own variable ammo -- shots before it reloads (${clip} to start, unless it has its own); your`,
      '// blocks and code can read it and add to it (an ammo pickup)',
      `if (typeof self.vars.ammo !== 'number') self.vars.ammo = ${clip};`,
    ),
    !text(s.shot) && lines(
      '// (it has nothing to shoot yet: pick what it shoots in its 🧲 Behaviours card)',
      'game.warnOnce(\'🔫 Auto-shooter on \' + self.name + \': pick what it shoots (its 🧲 Behaviours card)\');',
    ),
  );
}

/** Reloading done, or run out: (s is self.vars._shooter) */
function reloadLines(s: Settings): string {
  const clip = clipOf(s), reload = reloadOf(s);
  return lines(
    `// ⏳ reloading: once its ${lit(reload)} s are up, full again (${clip} shots)`,
    'if (s.reloading && game.time >= s.reloadAt) {',
    '  s.reloading = false;',
    `  self.vars.ammo = Math.max(Number(self.vars.ammo) || 0, ${clip});`,
    '  game.send(\'reloaded\', self);',
    '}',
    outOfAmmoLines(s, '🫙 out of ammo (your own blocks may have emptied it): it reloads'),
  );
}
function outOfAmmoLines(s: Settings, comment: string): string {
  return lines(
    `// ${comment}`,
    'if (!s.reloading && !(Number(self.vars.ammo) > 0)) {',
    '  s.reloading = true;',
    `  s.reloadAt = game.time + ${lit(reloadOf(s))};`,
    '  game.send(\'out of ammo\', self);',
    '}',
  );
}

/** The gun that aims and fires: itself, or its turret (what rides on it). */
function gunLines(s: Settings): string {
  if (turnOf(s) !== 'rider') return 'const gun = self;';
  const point = pointOf(s);
  return lines(
    point ? `// the gun that aims and fires: its turret -- what rides on it (the one with a ${point} point, if several) -- or,`
      : '// the gun that aims and fires: its turret -- what rides on it (the first, if several) -- or,',
    '// with nothing riding on it, itself',
    'let gun = self;',
    '{',
    '  const riders = self.children.filter((c) => c.visible);',
    point ? `  gun = riders.find((c) => (c.obj.sprite.points || []).some((p) => p.name.toLowerCase() === ${q(point.toLowerCase())})) || riders[0] || self;`
      : '  gun = riders[0] || self;',
    '}',
  );
}

/** What it aims at: `target` (something with cx, cy), or null. */
function targetLines(s: Settings): string {
  if (aimOf(s) === 'finger') {
    return lines(
      '// what it aims at: the finger, while it\'s held on the game (not for a playable copy the player isn\'t controlling)',
      'const target = game.pointer.down && game.inputOk() ? { cx: game.pointer.x, cy: game.pointer.y } : null;',
    );
  }
  const names = text(s.target), range = rangeOf(s);
  return lines(
    `// what it aims at: ${names ? `the nearest ${names}` : 'the player (the copy the player controls)'}${range > 0 ? ` within ${lit(range)} px of it` : ', at any distance'}`,
    '// (a hidden one, or one that\'s out at 0 ❤️, doesn\'t count)',
    'let target = null;',
    '{',
    `  let best = ${range > 0 ? lit(range) : 'Infinity'};`,
    names ? `  for (const o of game.all(${q(names)})) {` : '  for (const o of (game.controlled ? [game.controlled] : [])) {',
    '    if (o === self || o === gun || !o.visible || (o.vars._health && o.vars._health.out)) continue;',
    '    const d = Math.hypot(o.cx - self.cx, o.cy - self.cy);',
    '    if (d <= best) {',
    '      best = d;',
    '      target = o;',
    '    }',
    '  }',
    '}',
  );
}

/** 🔫 A volley: `way` is where the shots fly -- 'face' (the way the gun faces) or 'at' (straight at the target). */
function fireLines(s: Settings, way: 'face' | 'at'): string {
  const shot = text(s.shot), n = countOf(s), spread = spreadOf(s), point = pointOf(s), clip = clipOf(s);
  if (!shot) return '// (nothing to shoot yet: pick what it shoots in its 🧲 Behaviours card)';
  const mark = lines(
    'if (b) {',
    '  // (who fired it -- a shot never hurts who fired it: ❤️ Health & damage -- and its team: 🤝 friendly fire, game.canHurt)',
    `  b.vars._shot = { from: self.id, gun: gun.id, team: self.team || gun.team${friendlyOf(s) ? `, ff: ${friendlyOf(s) === 'on'}` : ''} };`,
    '  // (no muzzle: it starts at the gun\'s edge, not its middle)',
    '  if (!from) {',
    '    const r = b.direction * Math.PI / 180, ahead = Math.max(gun.w, gun.h) / 2;',
    '    b.x += Math.cos(r) * ahead;',
    '    b.y -= Math.sin(r) * ahead;',
    '  }',
    '}',
  );
  return lines(
    `// 🔫 fire: ${n > 1 ? `${n} ${shot}s fanned across ${lit(spread)}°` : `a ${shot}`}, ${lit(speedOf(s))} px a frame, from ${point ? `its ${point} point (without one: its edge)` : 'its edge'}`,
    point ? `const from = (gun.obj.sprite.points || []).some((p) => p.name.toLowerCase() === ${q(point.toLowerCase())}) ? ${q(point)} : '';` : 'const from = \'\';',
    'const at = gun.pointAt(from);',
    way === 'at' ? '// the way they fly: straight at it' : '// the way they fly: the way it faces there',
    way === 'at' ? 'const way = game.pointDirection(at.x, at.y, target.cx, target.cy);' : 'const way = at.angle;',
    `// (each made at the point by self.spawnAt, facing where it flies: its turn is from the way the gun faces${n > 1 ? ', fanned out' : ''})`,
    n > 1
      ? lines(
        `for (let i = 0; i < ${n}; i++) {`,
        `  const b = gun.spawnAt(${q(shot)}, from, ${lit(speedOf(s))}, way - at.angle - ${lit(spread / 2)} + ${lit(spread / (n - 1))} * i);`,
        indent(mark),
        '}',
      )
      : lines(`const b = gun.spawnAt(${q(shot)}, from, ${lit(speedOf(s))}, way - at.angle);`, mark),
    clip > 0 && 'self.vars.ammo -= 1;',
    'game.send(\'fired\', self);',
    clip > 0 && outOfAmmoLines(s, '🫙 its last shot: it reloads'),
  );
}

/** Loaded (with ammo) and ready (its cooldown): the condition, as code. */
const readyCode = (s: Settings) => `${clipOf(s) > 0 ? 'Number(self.vars.ammo) > 0 && ' : ''}self.ready(${q(COOLDOWN)}, ${lit(everyOf(s))})`;
/** …in words, after what comes before it: "lined up (within 12°), loaded and ready (every 0.6 s)". */
function readyWords(s: Settings, before = ''): string {
  const parts = [before, clipOf(s) > 0 ? 'loaded' : '', `ready (every ${lit(everyOf(s))} s)`].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}

function stepEndCode(s: Settings): string {
  const aim = aimOf(s), turn = turnOf(s), turning = turningOf(s);
  let act: string;
  if (aim === 'ahead') {
    act = lines(
      `// ${readyWords(s)}: it fires, straight ahead`,
      `if (${readyCode(s)}) {`,
      indent(fireLines(s, 'face')),
      '}',
    );
  } else if (turn === 'none') {
    act = lines(
      'if (target) {',
      `  // ${readyWords(s)}: it fires, straight at it (it doesn't turn)`,
      `  if (${readyCode(s)}) {`,
      indent(fireLines(s, 'at'), '    '),
      '  }',
      '}',
    );
  } else {
    act = lines(
      'if (target) {',
      `  // 🔄 it turns toward it${turning > 0 ? `, ${lit(turning)}° a frame` : ' at once'} -- not while it turns with what it rides on (🔗 turning with it, or 🔐 locked)`,
      `  if (!(gun.attachedTo && (gun.attachMode === 'with' || gun.attachLock))) gun.aimAt(target.cx, target.cy, ${lit(turning)});`,
      `  // ${readyWords(s, `lined up (within ${LINED_UP}°)`)}: it fires`,
      `  if (gun.aimOff(target.cx, target.cy) <= ${LINED_UP} && ${readyCode(s)}) {`,
      indent(fireLines(s, 'face'), '    '),
      '  }',
      '}',
    );
  }
  return lines(
    `// 🔫 Auto-shooter: at the end of every frame (after everything moved) -- ${aim === 'ahead' ? 'it fires straight ahead' : `it aims at ${aimWords(s)}`}`,
    '// (not while it\'s dragged, hidden or out at 0 ❤️; nor a playable copy set to stand idle while the player isn\'t controlling it)',
    'if (self.vars._shooter && !self.dragging && self.visible && !(self.vars._health && self.vars._health.out)',
    '  && !(self.obj.playable && self.obj.uncontrolled === \'idle\' && !game.takesInput(self))) {',
    clipOf(s) > 0 && '  const s = self.vars._shooter;',
    clipOf(s) > 0 && indent(reloadLines(s)),
    indent(gunLines(s)),
    aim !== 'ahead' && indent(targetLines(s)),
    indent(act),
    '}',
  );
}

export const autoShooter: BehaviourDef = {
  id: 'autoShooter',
  icon: '🔫',
  name: 'Auto-shooter',
  group: '❤️ Health & fighting',
  what: 'Shoots by itself — at the nearest target in range, straight ahead, or at the finger — every few seconds, turning to aim.',
  words: 'shoot shooter shooting auto automatic fire gun turret tower cannon bullet arrow shell projectile aim target nearest range enemy ammo reload cooldown spread shotgun volley burst muzzle point',
  help: [
    'It shoots a node you name (a bullet: give it “When it leaves the screen → Destroy this”) by itself: at the nearest target within range (blank: the player), straight ahead, or at the finger while it’s held — every few seconds, at a speed, one or several at once fanned across a spread.',
    'It turns to aim (as fast as you set) and fires once it’s lined up — or it doesn’t turn, and its shots fly straight at the target. With a turret riding on it (🔗 Ride on … at its point, by its own aim), pick 🔫 only its turret turns: the turret aims and fires while it drives. On a turret itself, 🔄 it turns.',
    'Shots start at its 📍 Muzzle point when it has one (Node › 📍 Pivot & points), facing the way they fly; without one, at its edge. A shot never hurts who fired it (❤️ Health & damage).',
    'Ammo (if you give it some): shots before it reloads, counted in its own variable ammo — a pickup can add to it; it reloads for a few seconds when it runs out.',
    'It doesn’t aim or fire while it’s dragged, hidden, or out at 0 ❤️, nor (a playable copy set to stand idle) while the player isn’t controlling it; it never aims at a hidden copy. It sends this copy 📨 fired, out of ammo and reloaded: add those events with one tap.',
  ],
  settings: [
    { key: 'shot', label: 'Shoots', kind: 'object', default: '', blank: 'pick a bullet node', hint: 'A node to make each shot from (a bullet, an arrow, a fireball).' },
    { key: 'aim', label: 'At', kind: 'choice', default: 'target', options: [['target', '🎯 the nearest target in range'], ['ahead', '⬆️ straight ahead (the way it faces)'], ['finger', '👆 the finger, while it’s held']] },
    { key: 'target', label: 'Target', kind: 'object', default: '', blank: 'the player', shown: (s) => aimOf(s) === 'target', hint: 'Several: ⋯ Several…. A hidden one doesn’t count.' },
    { key: 'range', label: 'Range (px)', kind: 'number', default: 300, min: 0, max: 10000, shown: (s) => aimOf(s) === 'target', hint: '0: any distance.' },
    { key: 'every', label: 'Every (s)', kind: 'number', default: 0.6, min: 0.05, max: 60 },
    { key: 'speed', label: 'Shot speed (px a frame)', kind: 'number', default: 8, min: 0, max: 100, hint: '0: they stay where they’re made (a mine).' },
    { key: 'count', label: 'Shots at once', kind: 'number', default: 1, min: 1, max: 12 },
    { key: 'spread', label: 'Spread (°)', kind: 'number', default: 30, min: 0, max: 360, shown: (s) => countOf(s) > 1, hint: 'How wide they fan out: 3 at 30° fly at −15°, 0° and +15°.' },
    { key: 'turn', label: 'Turns to aim', kind: 'choice', default: 'self', shown: (s) => aimOf(s) !== 'ahead', options: [['self', '🔄 it turns to face it'], ['rider', '🔫 only its turret turns (what rides on it)'], ['none', '🚫 it doesn’t turn: its shots fly at it']] },
    { key: 'turning', label: 'Turning (° a frame)', kind: 'number', default: 6, min: 0, max: 180, shown: (s) => turnOf(s) !== 'none', hint: '0: at once. It fires once it’s lined up.' },
    { key: 'point', label: 'Fires from its point', kind: 'text', default: 'Muzzle', blank: 'its edge', hint: 'A 📍 point of the gun’s (Node › 📍 Pivot & points). Without one, shots start at its edge.' },
    { key: 'ammo', label: 'Ammo (shots, then it reloads)', kind: 'number', default: '', blank: 'never runs out', min: 1, max: 9999, hint: 'Counted in its own variable ammo: blocks can read it and add to it (a pickup).' },
    { key: 'reload', label: 'Reload (s)', kind: 'number', default: 1.5, min: 0, max: 60, shown: (s) => clipOf(s) > 0 },
    { key: 'friendly', label: '🤝 Friendly fire', kind: 'choice', default: '', options: [['', '🎮 the game’s (Game tab)'], ['on', '🤝 its shots hurt its own team too'], ['off', '🛡 never its own team']], hint: 'Its team: its variable team (a lane fighter’s side). A node’s own ❤️ Health & damage choice wins over this.' },
  ],
  summary: (s) => [
    `${text(s.shot) || 'nothing yet'} every ${lit(everyOf(s))} s`,
    aimOf(s) === 'ahead' ? aimWords(s) : `at ${aimWords(s)}`,
    countOf(s) > 1 ? `${countOf(s)} at once` : '',
    turnOf(s) === 'rider' ? 'its turret turns' : '',
    clipOf(s) > 0 ? `${clipOf(s)} shots, ${lit(reloadOf(s))} s reload` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    !text(s.shot) ? 'Pick what it shoots: a node to make each shot from (a bullet, an arrow).'
      : text(s.shot) === obj.name ? 'It shoots copies of itself: pick a bullet node.'
        : turnOf(s) === 'self' && ridesTurningWith(obj)
          ? 'It rides on something turning with it (🔗 Ride on … “with it”), so it can’t aim by itself: ride “by my own aim” (or “with it until I’m aimed”), or pick 🚫 it doesn’t turn.'
          : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
  ],
  optional: [
    { key: 'fired', icon: '🔫', label: 'When it fires', help: 'Each time it fires: a sound, a recoil, a muzzle flash (self.burst(\'sparks\')).', make: () => messageEvent('fired', '🔫 Auto-shooter sends "fired" to this copy each time it fires (once a volley).\nYour blocks go under this line.') },
    { key: 'empty', icon: '🫙', label: 'When out of ammo', help: 'Its last shot is gone: it reloads now — a click, a message.', shown: (s) => clipOf(s) > 0, make: () => messageEvent('out of ammo', '🔫 Auto-shooter sends "out of ammo" to this copy when its last shot is gone (it reloads now).\nYour blocks go under this line.') },
    { key: 'reloaded', icon: '🔄', label: 'When reloaded', help: 'Full again after its reload: a sound.', shown: (s) => clipOf(s) > 0, make: () => messageEvent('reloaded', '🔫 Auto-shooter sends "reloaded" to this copy when it\'s full again.\nYour blocks go under this line.') },
  ],
};
