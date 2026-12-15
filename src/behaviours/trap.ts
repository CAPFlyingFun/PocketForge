// behaviours/trap.ts
// ------------------------------------------------------------
// 🪤 TRAP: a hazard node that sits armed (optionally hidden) until something steps on it -- or springs on a timer like
// floor spikes -- then hurts. Three kinds:
//   🔺 spikes  hurt whoever overlaps it while it is sprung (each victim once per spring)
//   🪢 snare   catches whoever overlaps it: its variable speedScale goes LOW for N seconds, then is put back (+ optional damage)
//   💣 bomb    a fuse burns after it is triggered, then everything within a radius is hurt
// Damage goes by 📨 "damage", as ❤️ Health & damage takes it: the trap's own variable damage is the amount (it is set on the
// trap first). Teams (game.canHurt) are kept. After it has sprung it sets itself again after the rearm time (blank: never).
//
// Triggered by: the hero, or the nodes / tags named. With a cycle it needs no one: it is armed (down) for the cycle's
// seconds, springs (up) for the active seconds, and goes down again, over and over (spikes in a corridor).
//
// The events it makes (Custom code):
//   ✨ When created        its state (self.vars._trap) and its variable damage; hidden ones are hidden
//   🌇 Every frame, last   arming, springing, hurting, the fuse, snares running out, rearming
//   🖌 Draw (in the room)  the bomb's fuse ring and its blast
//   🚪 When a room starts  armed again, snares let go
// It tells this copy 📨 sprung and rearmed.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const KINDS = ['spikes', 'snare', 'bomb'];
const kindOf = (s: Settings) => (KINDS.includes(String(s.kind)) ? String(s.kind) : 'spikes');
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
const cycleOf = (s: Settings) => (blank(s.cycle) ? 0 : num(s.cycle, 0, 0, 3600));
const activeOf = (s: Settings) => num(s.active, 0.6, 0.05, 3600);
const rearmOf = (s: Settings) => (blank(s.rearm) ? 0 : num(s.rearm, 2, 0, 3600));
const slowOf = (s: Settings) => num(s.slow, 0.3, 0, 1);
const durationOf = (s: Settings) => num(s.duration, 3, 0.1, 3600);
const radiusOf = (s: Settings) => num(s.radius, 80, 1, 5000);
const fuseOf = (s: Settings) => num(s.fuse, 1, 0, 600);
const hiddenOf = (s: Settings) => bool(s.hidden);
const targetWords = (s: Settings) => text(s.target) || 'the player';
const allCode = (s: Settings) => (text(s.target) ? `game.all(${q(text(s.target))})` : '(game.controlled ? [game.controlled] : [])');
const START = '{ state: \'armed\', at: 0, hit: [], snared: [], booms: [] }';
const T_STATE = `const t = self.vars._trap || (self.vars._trap = ${START});`;

function createCode(s: Settings): string {
  return lines(
    '// 🪤 Trap: what it keeps (armed / sprung, when that ends, who it has hurt, the snared, the blasts) and its damage:',
    `// its variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes from the 📨 "damage".`,
    '{',
    `  self.vars._trap = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    cycleOf(s) > 0 ? `  self.vars._trap.at = game.time + ${lit(cycleOf(s))};` : false,
    hiddenOf(s) ? '  self.visible = false; // (hidden until it springs)' : false,
    '}',
  );
}

function stepCode(s: Settings): string {
  const kind = kindOf(s), cycle = cycleOf(s), rearm = rearmOf(s);
  return lines(
    `// 🪤 Trap (${kind}): at the end of every frame -- ${cycle > 0 ? `it springs by itself every ${lit(cycle)} s` : `it springs when ${targetWords(s)} touches it`}`,
    '{',
    indent(T_STATE),
    '  // 🎯 who it can hurt: not itself, not gone, not its own team, not one that can\'t be hurt this moment (❤️)',
    '  const hittable = (o) => {',
    '    if (o === self || !o.alive) return false;',
    '    if (game.canHurt && !game.canHurt(self, o)) return false;',
    '    const h = o.vars._health;',
    '    return !(h && (h.out || game.time < h.safeUntil));',
    '  };',
    '  // 🩹 one hit: self.vars.damage is the amount (set first), 📨 "damage" goes to the victim',
    '  const hurt = (o) => {',
    `    if (!Number.isFinite(Number(self.vars.damage))) self.vars.damage = ${lit(damageOf(s))};`,
    '    if (Number(self.vars.damage) > 0) game.send(\'damage\', o);',
    '    if (typeof o.flash === \'function\') o.flash(0.12);',
    '  };',
    '  const touching = () => ' + allCode(s) + '.filter((o) => hittable(o) && self.touches(o));',
    kind === 'snare' && lines(
      '  // 🪢 a catch: its speedScale goes low for a while (the old one is kept and put back)',
      '  const catchOne = (o) => {',
      '    const had = t.snared.find((n) => n.o === o);',
      `    if (had) { had.until = game.time + ${lit(durationOf(s))}; return; }`,
      '    const prev = typeof o.vars.speedScale === \'number\' ? o.vars.speedScale : 1;',
      `    t.snared.push({ o, prev, until: game.time + ${lit(durationOf(s))} });`,
      `    o.vars.speedScale = ${lit(slowOf(s))};`,
      '  };',
      '  // ⏳ the snared are let go when their time is up',
      '  for (let i = t.snared.length - 1; i >= 0; i--) {',
      '    const n = t.snared[i];',
      '    if (game.time >= n.until || !n.o.alive) { if (n.o.alive) n.o.vars.speedScale = n.prev; t.snared.splice(i, 1); }',
      '  }',
    ),
    '  // 🔺 each one it can catch, once per spring',
    '  const strike = (o) => {',
    '    if (t.hit.includes(o)) return;',
    '    t.hit.push(o);',
    kind === 'snare' ? '    catchOne(o);' : false,
    '    hurt(o);',
    '  };',
    '  const spring = () => {',
    '    t.hit = [];',
    kind === 'bomb'
      ? `    t.state = 'fuse'; t.at = game.time + ${lit(fuseOf(s))};`
      : `    t.state = 'up'; t.at = game.time + ${lit(activeOf(s))};`,
    '    self.visible = true;',
    '    game.send(\'sprung\', self);',
    kind === 'bomb' ? false : '    for (const o of touching()) strike(o);',
    '  };',
    '  const settle = () => {',
    cycle > 0
      ? lines(`    t.state = 'armed'; t.at = game.time + ${lit(cycle)};`, hiddenOf(s) ? '    self.visible = false;' : false, '    game.send(\'rearmed\', self);')
      : rearm > 0 ? `    t.state = 'rearming'; t.at = game.time + ${lit(rearm)};` : '    t.state = \'done\'; // (no rearm time: it stays sprung)',
    '  };',
    '  const active = !self.dragging && !(self.vars._health && self.vars._health.out);',
    '  if (active) {',
    '    if (t.state === \'armed\') {',
    cycle > 0 ? '      if (game.time >= t.at) spring();' : '      if (touching().length) spring();',
    '    } else if (t.state === \'up\') {',
    '      for (const o of touching()) strike(o);',
    '      if (game.time >= t.at) settle();',
    '    } else if (t.state === \'fuse\') {',
    '      if (game.time >= t.at) {',
    `        // 💥 the blast: everything it can hurt within ${lit(radiusOf(s))} px (from its edge) takes the hit`,
    `        for (const o of ${allCode(s)}) { if (hittable(o) && Math.hypot(o.cx - self.cx, o.cy - self.cy) - (o.w + o.h) / 4 <= ${lit(radiusOf(s))}) hurt(o); }`,
    `        t.booms.push({ x: self.cx, y: self.cy, age: 0, r: ${lit(radiusOf(s))} });`,
    '        settle();',
    '      }',
    '    } else if (t.state === \'rearming\') {',
    '      if (game.time >= t.at) {',
    `        t.state = 'armed'; t.at = game.time + ${lit(cycle)}; t.hit = [];`,
    hiddenOf(s) ? '        self.visible = false;' : false,
    '        game.send(\'rearmed\', self);',
    '      }',
    '    }',
    '  }',
    '  // 💥 the blasts age and leave',
    '  for (let i = t.booms.length - 1; i >= 0; i--) { t.booms[i].age += game.dt; if (t.booms[i].age > 0.3) t.booms.splice(i, 1); }',
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// 🪤 Trap: the bomb\'s fuse ring and its blast',
    '{',
    indent(T_STATE),
    `  if (t.state === 'fuse') { draw.alpha = 0.35; draw.circle(self.cx, self.cy, ${lit(radiusOf(s))}, '#ff4d4d', false); draw.alpha = 1; }`,
    '  for (const e of t.booms) {',
    '    const k = e.age / 0.3;',
    '    draw.alpha = 1 - k; draw.circle(e.x, e.y, e.r * (0.3 + 0.7 * k), \'#ff9d2e\', true);',
    '    draw.alpha = 1;',
    '  }',
    '}',
  );
}

export const trap: BehaviourDef = {
  id: 'trap',
  icon: '🪤',
  name: 'Trap (spikes, snare, bomb)',
  group: '❤️ Health & fighting',
  what: 'A hazard: waits armed (maybe hidden) until the hero or a named node steps on it, or springs on a timer like floor spikes. Hurts them, snares them slow for a few seconds, or blows up after a fuse. Sets itself again after a while.',
  words: 'trap spikes spike snare bomb mine landmine hazard hidden armed trigger sprung rearm fuse blast radius slow damage cycle timer floor pit',
  help: [
    'It is armed until something it can hurt overlaps it (the hero, or the nodes or tags named), or, with a cycle, until the cycle runs out. Tick “Hidden” and it is invisible until it springs.',
    'Kinds: 🔺 spikes (hurt each one on it once per spring, while sprung), 🪢 snare (the caught one’s variable speedScale goes low for a few seconds, then is put back; put ☠ Status effects on them so it slows) and 💣 bomb (a fuse burns, then everything within the radius is hurt).',
    'Damage goes by 📨 “damage”, as ❤️ Health & damage takes it: the trap’s own variable damage is the amount. It never hurts its own 🤝 team nor one that can’t be hurt this moment.',
    'Cycle: give it seconds and it needs no one: down for that long, up for the active seconds, down again. Blank cycle: it waits to be stepped on and, after the rearm time (blank: never), sets itself again.',
    'It tells this copy 📨 sprung and rearmed.',
  ],
  settings: [
    { key: 'kind', label: 'Kind', kind: 'choice', default: 'spikes', options: [['spikes', '🔺 spikes: hurt who is on it'], ['snare', '🪢 snare: slows who steps in it'], ['bomb', '💣 bomb: a fuse, then a blast']] },
    { key: 'target', label: 'Set off by (nodes or tags)', kind: 'object', default: '', blank: 'the player (🎮)', hint: 'Node names, "Goblin, Orc". It hurts these too.' },
    { key: 'hidden', label: 'Hidden until it springs', kind: 'bool', default: false },
    { key: 'cycle', label: 'Cycle: down for (s)', kind: 'number', default: '', blank: 'waits to be stepped on', min: 0, max: 3600, hint: 'Give seconds and it springs by itself, over and over.' },
    { key: 'active', label: 'Up for (s)', kind: 'number', default: 0.6, min: 0.05, max: 3600, shown: (s) => kindOf(s) !== 'bomb' },
    { key: 'damage', label: 'Damage', kind: 'number', default: 1, min: 0, max: 1000000, hint: 'Its variable damage, as it starts. 0: it hurts nobody (a snare that only slows).' },
    { key: 'slow', label: 'Speed while snared (0–1)', kind: 'number', default: 0.3, min: 0, max: 1, shown: (s) => kindOf(s) === 'snare', hint: 'Sets their speedScale (1 normal). The one caught needs ☠ Status effects (Scale its speed on) to actually slow.' },
    { key: 'duration', label: 'Snared for (s)', kind: 'number', default: 3, min: 0.1, max: 3600, shown: (s) => kindOf(s) === 'snare' },
    { key: 'fuse', label: 'Fuse (s)', kind: 'number', default: 1, min: 0, max: 600, shown: (s) => kindOf(s) === 'bomb' },
    { key: 'radius', label: 'Blast radius (px)', kind: 'number', default: 80, min: 1, max: 5000, shown: (s) => kindOf(s) === 'bomb', hint: 'Everything within this of it (from its edge) takes the damage.' },
    { key: 'rearm', label: 'Rearms after (s)', kind: 'number', default: 2, blank: 'never', min: 0, max: 3600, shown: (s) => cycleOf(s) <= 0 },
  ],
  summary: (s) => [
    cycleOf(s) > 0 ? `${kindOf(s)} every ${lit(cycleOf(s))} s` : `${kindOf(s)} when ${targetWords(s)} steps on it`,
    hiddenOf(s) ? 'hidden' : '',
    damageOf(s) > 0 ? `${lit(damageOf(s))} damage` : 'no damage',
    kindOf(s) === 'bomb' ? `${lit(fuseOf(s))} s fuse, ${lit(radiusOf(s))} px blast` : kindOf(s) === 'snare' ? `slowed to ${lit(slowOf(s))} for ${lit(durationOf(s))} s` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It is set off by (and hurts) other ${obj.name}s: every one of them is fair game (unless on the same 🤝 team).`
      : obj.vars?.some((v) => v.name === 'damage') ? 'It has a variable damage of its own: that’s what it hurts with (the Damage setting starts it only on a copy without one).'
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepCode(s))]),
    ...(kindOf(s) === 'bomb' ? [event('draw', [code(drawCode(s))])] : []),
    event('roomStart', [code(lines(
      '// 🪤 Trap: a room starts: armed again, nobody snared',
      '{',
      indent(T_STATE),
      '  for (const n of t.snared) if (n.o.alive) n.o.vars.speedScale = n.prev;',
      `  t.state = 'armed'; t.at = game.time + ${lit(cycleOf(s))}; t.hit = []; t.snared = []; t.booms = [];`,
      hiddenOf(s) ? '  self.visible = false;' : false,
      '}',
    ))]),
  ],
  optional: [
    { key: 'sprung', icon: '🪤', label: 'When it springs', help: 'It went off: a sound, a shake, a puff.', make: () => messageEvent('sprung', '🪤 Trap sends "sprung" to this copy each time it goes off (a bomb: when its fuse is lit).\nYour blocks go under this line.') },
    { key: 'rearmed', icon: '🔁', label: 'When it is set again', help: 'Armed once more.', make: () => messageEvent('rearmed', '🪤 Trap sends "rearmed" to this copy when it is armed again.\nYour blocks go under this line.') },
  ],
};
