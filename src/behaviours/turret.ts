// behaviours/turret.ts
// ------------------------------------------------------------
// 🗼 TURRET: a tower-defence gun. It sits where it is (it works on a stationary node), turns toward the nearest target
// (a node name) inside its range, and fires shots it draws and moves ITSELF -- no bullet nodes to make. Four kinds:
//   🔹 bullet   a straight shot at where the target was when it fired
//   🎯 homing   a shot that steers after the nearest target while it flies
//   🔱 spread   several bullets fanned across an angle at once (a shotgun)
//   💣 lobbed   an arc that lands where the target stood and splashes everything within a radius
// Damage goes by 📨 "attack", as ⚔️ Combatant does it: the turret's variable damage is what ❤️ Health & damage on the one
// hit takes (its safe time, flash and "died" as ever); one with no ❤️ Health & damage loses its own variable (hp) instead.
// Teams (game.canHurt) are kept. Optional ammo (its variable ammo) with a reload; the range ring shows when it's selected.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created        its state (self.vars._tur) and its variables damage / ammo
//   🌇 Every frame, last   reloads, finds the target, turns, fires, moves the shots and lands them
//   🖌 Draw (in the room)  the shots, the splashes and the range ring
//   🚪 When a room starts  its shots dropped
// It tells this copy 📨 fired, out of ammo, reloaded and landed (a shot hurt something).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const KINDS = ['bullet', 'homing', 'spread', 'lobbed'];
const kindOf = (s: Settings) => (KINDS.includes(String(s.kind)) ? String(s.kind) : 'bullet');
const rangeOf = (s: Settings) => num(s.range, 250, 10, 10000);
const everyOf = (s: Settings) => num(s.every, 0.8, 0.05, 60);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
const speedOf = (s: Settings) => num(s.speed, 8, 0.5, 100);
const sizeOf = (s: Settings) => num(s.shotSize, 5, 1, 100);
const countOf = (s: Settings) => (kindOf(s) === 'spread' ? Math.round(num(s.count, 5, 2, 24)) : 1);
const spreadOf = (s: Settings) => num(s.spread, 40, 0, 360);
const splashOf = (s: Settings) => num(s.splash, 60, 0, 2000);
const arcOf = (s: Settings) => num(s.arc, 1, 0, 3);
const turningOf = (s: Settings) => num(s.turning, 6, 0, 180);
const steerOf = (s: Settings) => num(s.steer, 4, 0.1, 90);
const clipOf = (s: Settings) => (blank(s.ammo) ? 0 : Math.round(num(s.ammo, 10, 1, 9999)));
const reloadOf = (s: Settings) => num(s.reload, 2, 0, 60);
const pointOf = (s: Settings) => text(s.point).replace(/\s+/g, ' ');
const colourOf = (s: Settings) => text(s.shotColour) || '#ffd34d';
const hpName = (s: Settings) => { const n = text(s.hpVar).replace(/[^\w$]/g, '_'); return !n ? 'hp' : /^\d/.test(n) ? `_${n}` : n; };
const targetWords = (s: Settings) => text(s.target) || 'the player';
const allCode = (s: Settings) => (text(s.target) ? `game.all(${q(text(s.target))})` : '(game.controlled ? [game.controlled] : [])');
/** Lined up: within this many degrees of the target, it fires. */
const LINED_UP = 12;
const COOLDOWN = 'turret';
const START = '{ shots: [], booms: [], reloading: false, reloadAt: 0, last: 0 }';
const T_STATE = `const t = self.vars._tur || (self.vars._tur = ${START});`;

function createCode(s: Settings): string {
  const clip = clipOf(s);
  return lines(
    '// 🗼 Turret: what it keeps (its shots in the air, the splashes, whether it\'s reloading) and how hard it hits:',
    `// its variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes from the one hit.`,
    '{',
    `  self.vars._tur = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    clip > 0 && `  if (typeof self.vars.ammo !== 'number') self.vars.ammo = ${clip};`,
    '}',
  );
}

/** The helpers shared by firing and flying: who can be hit, and hitting. */
function helperLines(s: Settings): string {
  return lines(
    '// 🎯 who it can hit: not itself, not hidden or gone, not its own team, not one that can\'t be hurt this moment (❤️)',
    'const radius = (o) => (o.w + o.h) / 4;',
    'const hittable = (o) => {',
    '  if (o === self || !o.alive || !o.visible) return false;',
    '  if (game.canHurt && !game.canHurt(self, o)) return false;',
    '  const h = o.vars._health;',
    `  if (!h && typeof o.vars[${q(hpName(s))}] === 'number' && o.vars[${q(hpName(s))}] <= 0) return false;`,
    '  return !(h && (h.out || game.time < h.safeUntil));',
    '};',
    '// one hit: 📨 "attack" (its damage variable is the amount) -- or, with no ❤️, the hit one\'s own variable goes down',
    'const hurt = (o) => {',
    '  if (!hittable(o)) return false;',
    '  if (o.vars._health) game.send(\'attack\', o);',
    '  else {',
    '    const d = Number(self.vars.damage), dmg = Number.isFinite(d) && d >= 0 ? d : 1;',
    `    const k = ${q(hpName(s))};`,
    '    if (typeof o.vars[k] === \'number\') {',
    '      o.vars[k] = Math.max(0, o.vars[k] - dmg);',
    '      if (o.vars[k] <= 0) { game.send(\'died\', o); o.destroy(); }',
    '    }',
    '  }',
    '  if (typeof o.flash === \'function\') o.flash(0.12);',
    '  game.send(\'landed\', self);',
    '  return true;',
    '};',
  );
}

function outOfAmmoLines(s: Settings, comment: string): string {
  return lines(
    `// ${comment}`,
    'if (!t.reloading && !(Number(self.vars.ammo) > 0)) {',
    '  t.reloading = true;',
    `  t.reloadAt = game.time + ${lit(reloadOf(s))};`,
    '  game.send(\'out of ammo\', self);',
    '}',
  );
}

/** Making the shots (a volley), as code that runs where `want` (the way to the target) and `target` are known. */
function fireLines(s: Settings): string {
  const kind = kindOf(s), n = countOf(s), spread = spreadOf(s), size = sizeOf(s), sp = speedOf(s), point = pointOf(s), clip = clipOf(s);
  const maxLife = `${lit(rangeOf(s) * 1.25)}`;
  return lines(
    `// 🔫 fire: ${kind === 'spread' ? `${n} bullets fanned across ${lit(spread)}°` : kind === 'lobbed' ? 'a lobbed shell' : kind === 'homing' ? 'a homing shot' : 'a bullet'}, ${lit(sp)} px a frame`,
    point
      ? lines(
        `const mp = typeof self.pointAt === 'function' && (self.obj.sprite.points || []).some((p) => p.name.toLowerCase() === ${q(point.toLowerCase())}) ? self.pointAt(${q(point)}) : null;`,
        'const ox = mp ? mp.x : self.cx + Math.cos(want * Math.PI / 180) * Math.max(self.w, self.h) / 2;',
        'const oy = mp ? mp.y : self.cy - Math.sin(want * Math.PI / 180) * Math.max(self.w, self.h) / 2;')
      : lines(
        '// (from the gun\'s edge, on the way to the target)',
        'const ox = self.cx + Math.cos(want * Math.PI / 180) * Math.max(self.w, self.h) / 2;',
        'const oy = self.cy - Math.sin(want * Math.PI / 180) * Math.max(self.w, self.h) / 2;'),
    kind === 'lobbed'
      ? lines(
        '// 💣 it lands where the target stands now: a flight of distance / speed seconds, along an arc',
        'const dist = Math.hypot(target.cx - ox, target.cy - oy);',
        `const dur = Math.max(0.25, dist / ${lit(sp * 60)});`,
        `t.shots.push({ kind: 'lobbed', sx: ox, sy: oy, tx: target.cx, ty: target.cy, x: ox, y: oy, lift: 0, age: 0, dur, peak: Math.min(dist * 0.5, 140) * ${lit(arcOf(s))} });`)
      : n > 1
        ? lines(
          `for (let i = 0; i < ${n}; i++) {`,
          `  const a = (want - ${lit(spread / 2)} + ${lit(spread / (n - 1))} * i) * Math.PI / 180;`,
          `  t.shots.push({ kind: 'bullet', x: ox, y: oy, vx: Math.cos(a) * ${lit(sp * 60)}, vy: -Math.sin(a) * ${lit(sp * 60)}, d: 0, most: ${maxLife} });`,
          '}')
        : lines(
          '{',
          '  const a = want * Math.PI / 180;',
          `  t.shots.push({ kind: ${q(kind)}, x: ox, y: oy, vx: Math.cos(a) * ${lit(sp * 60)}, vy: -Math.sin(a) * ${lit(sp * 60)}, d: 0, most: ${kind === 'homing' ? lit(rangeOf(s) * 2.5) : maxLife}, dir: want });`,
          '}'),
    '// (it is up to the shot to hit: it checks every frame)',
    clip > 0 && 'self.vars.ammo -= 1;',
    'game.send(\'fired\', self);',
    clip > 0 && outOfAmmoLines(s, '🫙 its last shot: it reloads'),
    `// (shot size ${lit(size)} px: drawn and hit-tested by it)`,
  );
}

/** Moving every shot a frame: hitting, steering, landing. */
function flyLines(s: Settings): string {
  const size = sizeOf(s), splash = splashOf(s), steer = steerOf(s);
  return lines(
    '// ✈️ the shots in the air: each moves, steers (homing), hits, or lands (lobbed) -- and leaves when it has.',
    'for (let i = t.shots.length - 1; i >= 0; i--) {',
    '  const b = t.shots[i];',
    '  let gone = false;',
    '  if (b.kind === \'lobbed\') {',
    '    b.age += dt;',
    '    const u = Math.min(1, b.age / b.dur);',
    '    b.x = b.sx + (b.tx - b.sx) * u;',
    '    b.y = b.sy + (b.ty - b.sy) * u;',
    '    b.lift = 4 * b.peak * u * (1 - u);',
    '    if (u >= 1) {',
    `      // 💥 it lands: everything within ${lit(splash)} px (from its edge) takes the hit`,
    `      for (const o of ${allCode(s)}) { if (Math.hypot(o.cx - b.tx, o.cy - b.ty) - radius(o) <= ${lit(splash)}) hurt(o); }`,
    `      t.booms.push({ x: b.tx, y: b.ty, age: 0, r: ${lit(splash)} });`,
    '      gone = true;',
    '    }',
    '  } else {',
    ...(kindLines(steer)),
    '    const mx = b.vx * dt, my = b.vy * dt;',
    '    b.x += mx; b.y += my; b.d += Math.hypot(mx, my);',
    `    for (const o of ${allCode(s)}) { if (hittable(o) && Math.hypot(o.cx - b.x, o.cy - b.y) <= radius(o) + ${lit(size)}) { hurt(o); gone = true; break; } }`,
    '    if (!gone && b.d > b.most) gone = true;',
    '  }',
    '  if (gone) t.shots.splice(i, 1);',
    '}',
    '// 💥 the splashes age and leave',
    'for (let i = t.booms.length - 1; i >= 0; i--) { t.booms[i].age += dt; if (t.booms[i].age > 0.3) t.booms.splice(i, 1); }',
  );
}
/** (homing steering, as lines) */
function kindLines(steer: number): string[] {
  return [
    '    if (b.kind === \'homing\') {',
    '      // 🎯 it turns toward the nearest it could hit, a few degrees a frame, at the speed it has',
    '      let tg = null, bd = Infinity;',
    `      for (const o of HOMING_TARGETS) { if (!hittable(o)) continue; const d = Math.hypot(o.cx - b.x, o.cy - b.y); if (d < bd) { bd = d; tg = o; } }`,
    '      if (tg) {',
    '        const want = game.pointDirection(b.x, b.y, tg.cx, tg.cy);',
    '        const turn = ((((want - b.dir) % 360) + 540) % 360) - 180;',
    `        b.dir += Math.max(-${lit(steer)} * dt * 60, Math.min(${lit(steer)} * dt * 60, turn));`,
    '        const sp = Math.hypot(b.vx, b.vy);',
    '        b.vx = Math.cos(b.dir * Math.PI / 180) * sp; b.vy = -Math.sin(b.dir * Math.PI / 180) * sp;',
    '      }',
    '    }',
  ];
}

function stepEndCode(s: Settings): string {
  const range = rangeOf(s), turning = turningOf(s), clip = clipOf(s), kind = kindOf(s);
  const rotate = text(s.rotate) === '' ? true : bool(s.rotate);
  const fly = flyLines(s).split('HOMING_TARGETS').join(allCode(s));
  return lines(
    `// 🗼 Turret: at the end of every frame -- it ${rotate ? 'turns toward' : 'aims at'} ${targetWords(s)} within ${lit(range)} px and fires ${kind === 'bullet' ? 'bullets' : kind === 'spread' ? 'a spread' : kind === 'homing' ? 'homing shots' : 'lobbed shells'}`,
    '{',
    indent(T_STATE),
    '  const dt = game.dt;',
    indent(helperLines(s)),
    '  // 🔫 it works only while it can: not dragged, hidden, or out at 0 ❤️ (shots already flying still land)',
    '  const active = !self.dragging && self.visible && !(self.vars._health && self.vars._health.out);',
    clip > 0 && lines(
      '  if (t.reloading && game.time >= t.reloadAt) {',
      '    t.reloading = false;',
      `    self.vars.ammo = Math.max(Number(self.vars.ammo) || 0, ${clip});`,
      '    game.send(\'reloaded\', self);',
      '  }',
      indent(outOfAmmoLines(s, '🫙 out of ammo (your own blocks may have emptied it): it reloads')),
    ),
    '  if (active) {',
    `    // 🎯 the nearest one within ${lit(range)} px (centre to centre) that it could hit`,
    '    let target = null, best = ' + lit(range) + ';',
    `    for (const o of ${allCode(s)}) { if (!hittable(o)) continue; const d = Math.hypot(o.cx - self.cx, o.cy - self.cy); if (d <= best) { best = d; target = o; } }`,
    '    if (target) {',
    '      const want = game.pointDirection(self.cx, self.cy, target.cx, target.cy);',
    rotate
      ? `      // 🔄 it turns toward it${turning > 0 ? `, ${lit(turning)}° a frame` : ' at once'}; it fires once it's lined up (within ${LINED_UP}°)\n      const off = self.turnToward(want, ${lit(turning)});`
      : '      const off = 0; // (it doesn\'t turn: it fires at once)',
    `      if (off <= ${LINED_UP} && ${clip > 0 ? 'Number(self.vars.ammo) > 0 && !t.reloading && ' : ''}self.ready(${q(COOLDOWN)}, ${lit(everyOf(s))})) {`,
    indent(fireLines(s), '        '),
    '      }',
    '    }',
    '  }',
    indent(fly),
    '}',
  );
}

function drawCode(s: Settings): string {
  const size = sizeOf(s), col = colourOf(s);
  return lines(
    '// 🗼 Turret: the shots in the air, the splashes, and (selected) its range ring',
    '{',
    indent(T_STATE),
    bool(s.ring) || text(s.ring) === '' ? lines(
      '  // ⭕ its range, while it is selected (or its variable showRange is on)',
      '  const sel = game.selected;',
      '  if (self.vars.showRange || sel === self || (Array.isArray(sel) && sel.includes(self))) {',
      '    draw.alpha = 0.12; draw.circle(self.cx, self.cy, ' + lit(rangeOf(s)) + ', \'#ffffff\', true);',
      '    draw.alpha = 0.6; draw.circle(self.cx, self.cy, ' + lit(rangeOf(s)) + ', \'#ffffff\', false);',
      '    draw.alpha = 1;',
      '  }',
    ) : '',
    '  for (const b of t.shots) {',
    '    if (b.kind === \'lobbed\') {',
    '      draw.alpha = 0.35; draw.circle(b.x, b.y, ' + lit(size) + ', \'#000000\', true); draw.alpha = 1;',
    '      draw.circle(b.x, b.y - b.lift, ' + lit(size + 1) + `, ${q(col)}, true);`,
    '    } else {',
    '      const sp = Math.hypot(b.vx, b.vy) || 1;',
    `      draw.line(b.x - b.vx / sp * ${lit(size * 3)}, b.y - b.vy / sp * ${lit(size * 3)}, b.x, b.y, ${q(col)}, ${lit(Math.max(1, size / 2))});`,
    `      draw.circle(b.x, b.y, ${lit(size)}, ${q(col)}, true);`,
    '    }',
    '  }',
    '  for (const e of t.booms) {',
    '    const k = e.age / 0.3;',
    '    draw.alpha = 1 - k; draw.circle(e.x, e.y, e.r * (0.3 + 0.7 * k), \'#ff9d2e\', true);',
    '    draw.alpha = 1;',
    '  }',
    '}',
  );
}

export const turret: BehaviourDef = {
  id: 'turret',
  icon: '🗼',
  name: 'Turret',
  group: '❤️ Health & fighting',
  what: 'A tower-defence gun: turns to the nearest target in range and fires bullets, homing shots, a spread or lobbed splash shells it draws itself.',
  words: 'turret tower defence defense cannon gun mortar bullet homing missile spread shotgun lobbed lob arc splash radius range ring ammo reload shoot target nearest enemy stationary damage',
  help: [
    'It works on a node that stays where it is. It turns toward the nearest target within its range (a node name; blank: the player) and fires once it is lined up, every cooldown. It draws and moves its shots itself: there are no bullet nodes to make.',
    'Kinds: 🔹 bullet (straight), 🎯 homing (steers after the nearest while it flies), 🔱 spread (several bullets fanned across an angle) and 💣 lobbed (an arc that lands where the target stood and splashes everything within its radius).',
    'Damage goes by 📨 “attack”, as ⚔️ Combatant does: its variable damage is what ❤️ Health & damage on the one hit takes (one with no ❤️ loses its own variable instead). It never hits its own 🤝 team nor one that can’t be hurt this moment.',
    'Ammo (if you give it some) is counted in its own variable ammo, with a reload when it runs out. Select it and its range ring shows.',
    'It tells this copy 📨 fired, out of ammo, reloaded and landed (a shot hurt something).',
  ],
  settings: [
    { key: 'target', label: 'Shoots at', kind: 'object', default: '', blank: 'the player (🎮)', hint: 'Node names, "Goblin, Orc": its enemies. The nearest in range.' },
    { key: 'kind', label: 'Shot', kind: 'choice', default: 'bullet', options: [['bullet', '🔹 bullet: straight'], ['homing', '🎯 homing: steers after the target'], ['spread', '🔱 spread: several fanned out'], ['lobbed', '💣 lobbed: an arc with a splash']] },
    { key: 'range', label: 'Range (px)', kind: 'number', default: 250, min: 10, max: 10000 },
    { key: 'every', label: 'Every (s)', kind: 'number', default: 0.8, min: 0.05, max: 60 },
    { key: 'damage', label: 'Damage', kind: 'number', default: 1, min: 0, max: 1000000, hint: 'Its variable damage, as it starts.' },
    { key: 'speed', label: 'Shot speed (px a frame)', kind: 'number', default: 8, min: 0.5, max: 100 },
    { key: 'shotSize', label: 'Shot size (px)', kind: 'number', default: 5, min: 1, max: 100 },
    { key: 'shotColour', label: 'Shot colour', kind: 'text', default: '#ffd34d' },
    { key: 'count', label: 'Bullets at once', kind: 'number', default: 5, min: 2, max: 24, shown: (s) => kindOf(s) === 'spread' },
    { key: 'spread', label: 'Spread (°)', kind: 'number', default: 40, min: 0, max: 360, shown: (s) => kindOf(s) === 'spread' },
    { key: 'steer', label: 'Homing turn (° a frame)', kind: 'number', default: 4, min: 0.1, max: 90, shown: (s) => kindOf(s) === 'homing' },
    { key: 'splash', label: 'Splash radius (px)', kind: 'number', default: 60, min: 0, max: 2000, shown: (s) => kindOf(s) === 'lobbed', hint: 'Everything within this of where it lands takes the damage.' },
    { key: 'arc', label: 'Arc height (× half the distance)', kind: 'number', default: 1, min: 0, max: 3, shown: (s) => kindOf(s) === 'lobbed' },
    { key: 'rotate', label: 'Turns toward the target', kind: 'bool', default: true },
    { key: 'turning', label: 'Turning (° a frame)', kind: 'number', default: 6, min: 0, max: 180, shown: (s) => text(s.rotate) === '' || bool(s.rotate), hint: '0: at once. It fires once it’s lined up.' },
    { key: 'point', label: 'Fires from its point', kind: 'text', default: '', blank: 'its edge', hint: 'A 📍 point of its own (Node › 📍 Pivot & points).' },
    { key: 'ammo', label: 'Ammo (shots, then it reloads)', kind: 'number', default: '', blank: 'never runs out', min: 1, max: 9999, hint: 'Counted in its own variable ammo: a pickup can add to it.' },
    { key: 'reload', label: 'Reload (s)', kind: 'number', default: 2, min: 0, max: 60, shown: (s) => clipOf(s) > 0 },
    { key: 'ring', label: 'Show the range ring when selected', kind: 'bool', default: true },
    { key: 'hpVar', label: 'Health variable (on one with no ❤️ Health)', kind: 'text', default: 'hp', hint: 'Its own variable that goes down.' },
  ],
  summary: (s) => [
    `${kindOf(s)} at ${targetWords(s)} within ${lit(rangeOf(s))} px`,
    `every ${lit(everyOf(s))} s · ${lit(damageOf(s))} damage`,
    kindOf(s) === 'spread' ? `${countOf(s)} at once` : kindOf(s) === 'lobbed' ? `${lit(splashOf(s))} px splash` : '',
    clipOf(s) > 0 ? `${clipOf(s)} shots, ${lit(reloadOf(s))} s reload` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It shoots other ${obj.name}s: every one of them is fair game (unless on the same 🤝 team).`
      : obj.vars?.some((v) => v.name === 'damage') ? 'It has a variable damage of its own: that’s what it hits with (the Damage setting starts it only on a copy without one).'
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('roomStart', [code(lines('// 🗼 Turret: a room starts: no shots in the air', '{', indent(T_STATE), '  t.shots = []; t.booms = [];', '}'))]),
  ],
  optional: [
    { key: 'fired', icon: '🔫', label: 'When it fires', help: 'Each volley: a sound, a recoil, a flash.', make: () => messageEvent('fired', '🗼 Turret sends "fired" to this copy each time it fires (once a volley).\nYour blocks go under this line.') },
    { key: 'landed', icon: '💥', label: 'When a shot hurts something', help: 'A shot hit (or splashed) a target: a sound.', make: () => messageEvent('landed', '🗼 Turret sends "landed" to this copy each time a shot hurts something.\nYour blocks go under this line.') },
    { key: 'empty', icon: '🫙', label: 'When out of ammo', help: 'Its last shot is gone: it reloads now.', shown: (s) => clipOf(s) > 0, make: () => messageEvent('out of ammo', '🗼 Turret sends "out of ammo" to this copy when its last shot is gone (it reloads now).\nYour blocks go under this line.') },
    { key: 'reloaded', icon: '🔄', label: 'When reloaded', help: 'Full again after its reload.', shown: (s) => clipOf(s) > 0, make: () => messageEvent('reloaded', '🗼 Turret sends "reloaded" to this copy when it\'s full again.\nYour blocks go under this line.') },
  ],
};
