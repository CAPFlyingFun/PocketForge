// behaviours/combatant.ts
// ------------------------------------------------------------
// ⚔️ COMBATANT: the fighting itself -- a melee swing (a bite, a sword) or a ranged attack (a shot, or a beam), with a
// cooldown, a chance of a critical hit, knockback, damage numbers floating up and a hit flash. It's ONLY the attack:
// it doesn't chase (🎯 Follow & attack and 🤖 Hunter AI do that), and it doesn't keep hit points (❤️ Health & damage
// does that, on the one it hits). It builds on both, the same way 🎯 Follow & attack does:
//   - the one hit takes the damage by 📨 "attack" (this copy's own variable damage -- set per hit, a crit's more),
//     so ❤️ Health & damage there takes its hit points, its safe time, its flash and its "died" as it always does.
//     One with no ❤️ Health & damage is hurt directly: its variable (Health variable, "hp") goes down, and at 0
//     it's destroyed (or not: "At 0 with no Health").
//   - a copy that can't be hurt this moment (❤️'s safe time, or already out) isn't swung at.
//   - 🤝 teams (game.canHurt) are kept: it never hits its own team without friendly fire.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created      its state (self.vars._cmb), and its variable damage if the copy has none
//   🌇 Every frame, last  its cooldown, who's in reach, the attack, the knockback it's carrying out, the numbers' age
//   🖌 Draw (in the room)  the floating damage numbers
//   📨 "strike"          (manual attacks) a swing now -- from a button's event, or set self.vars.attacking = true
//   🚪 When a room starts the numbers and knockback dropped
//
// "Attacks": AUTOMATICALLY (whenever one it can hit is in reach, every cooldown: an enemy's bite, a turret) or WHEN
// TOLD (📨 "strike", or self.vars.attacking while a button is held: the player's bite). Melee: any target in reach
// (px from this one's edge to the other's) and in its arc in front (blank / 360 = all round; "in front" is the way
// it last moved). Ranged: with a shot node named, it spawns one (aimed at the nearest target in range, or in front
// of it if none) with this copy's damage as the shot's damage -- ❤️ Health & damage's "hit by a …" takes it; with
// no shot named it's a beam: the nearest target in range is hit at once.
//
// What it keeps about a copy: self.vars._cmb (cooldown, facing, numbers, knockback), self.vars.damage. It tells the
// copy 📨 "swung" (each attack, hit or not) and "landed" (it hit: self.vars._cmb.last is { id, name, damage, crit }).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const damageOf = (s: Settings) => num(s.damage, 1, 0, 1e6);
const reachOf = (s: Settings) => num(s.reach, 30, 0, 10000);
const everyOf = (s: Settings) => num(s.every, 0.6, 0.05, 60);
const arcOf = (s: Settings) => num(s.arc, 360, 10, 360);
const kbOf = (s: Settings) => num(s.knockback, 12, 0, 500);
const critOf = (s: Settings) => num(s.crit, 0, 0, 100);
const critX = (s: Settings) => num(s.critMult, 2, 1, 100);
const ranged = (s: Settings) => text(s.style) === 'ranged';
const manual = (s: Settings) => text(s.trigger) === 'manual';
const hpName = (s: Settings) => { const n = text(s.hpVar).replace(/[^\w$]/g, '_'); return !n ? 'hp' : /^\d/.test(n) ? `_${n}` : n; };
const targetWords = (s: Settings) => text(s.target) || 'the player';
/** (code) Every one it could hit: the copies of the node(s) named, or the player. */
const allCode = (s: Settings) => (text(s.target) ? `game.all(${q(text(s.target))})` : '(game.controlled ? [game.controlled] : [])');
const START = '{ wait: 0, want: 0, face: 0, pops: [], kb: [], last: null }';
const C_STATE = `const c = self.vars._cmb || (self.vars._cmb = ${START});`;
/** How long a floating number lives, and how far it rises (GAME TUNING). */
const POP_LIFE = 0.8, POP_RISE = 28, KNOCK_SECONDS = 0.12;

function createCode(s: Settings): string {
  return lines(
    `// ⚔️ Combatant: what it keeps -- its cooldown, the way it faces, the numbers floating up, the knockback under way -- and how`,
    `// hard it hits: its variable damage (${lit(damageOf(s))}), what ❤️ Health & damage takes from the one it hits. A copy that has a`,
    '// damage of its own already keeps it; a power-up can change it.',
    '{',
    `  self.vars._cmb = ${START};`,
    `  if (self.vars.damage === undefined) self.vars.damage = ${lit(damageOf(s))};`,
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const rng = reachOf(s), arc = arcOf(s), rangedOn = ranged(s), shot = text(s.shot), kb = kbOf(s);
  return lines(
    `// ⚔️ Combatant: its ${rangedOn ? (shot ? 'shots' : 'beam') : 'swing'}, once everything has moved`,
    '{',
    indent(C_STATE),
    '  const dt = game.dt;',
    '  c.wait = Math.max(0, c.wait - dt);',
    '  c.want = Math.max(0, c.want - dt);',
    '  // the way it faces: the way it last moved',
    '  if (Math.hypot(self.hspeed, self.vspeed) > 0.1) c.face = game.pointDirection(0, 0, self.hspeed, self.vspeed);',
    `  // 🎯 who it can hit: ${targetWords(s)}, within ${lit(rng)} px (edge to edge), ${arc >= 360 ? 'all round' : 'in front (' + lit(arc) + ' degrees)'}, not itself, not its own team,`,
    '  // and not one ❤️ Health & damage says can\'t be hurt now (safe after a hit, or out)',
    '  const radius = (o) => (o.w + o.h) / 4;',
    `  const gapTo = (o) => Math.hypot(o.cx - self.cx, o.cy - self.cy) - radius(self) - radius(o);`,
    `  const inArc = (o) => ${arc >= 360 ? 'true' : `Math.abs(((game.pointDirection(self.cx, self.cy, o.cx, o.cy) - c.face) % 360 + 540) % 360 - 180) <= ${lit(arc / 2)}`};`,
    '  const hittable = (o) => {',
    '    if (o === self || !o.alive) return false;',
    '    if (game.canHurt && !game.canHurt(self, o)) return false;',
    '    const h = o.vars._health;',
    `    if (!h && typeof o.vars[${q(hpName(s))}] === 'number' && o.vars[${q(hpName(s))}] <= 0) return false;`,
    '    return !(h && (h.out || game.time < h.safeUntil));',
    '  };',
    '  let best = null, bd = Infinity;',
    `  for (const o of ${allCode(s)}) { if (!hittable(o)) continue; const d = gapTo(o); if (d <= ${lit(rng)} && inArc(o) && d < bd) { best = o; bd = d; } }`,
    '  // ⏱ ready, and told to (or automatic): it attacks',
    `  const go = ${manual(s) ? 'c.want > 0 || !!self.vars.attacking' : 'true'};`,
    `  if (go && c.wait <= 0 && (best${rangedOn && shot ? ' || ' + (manual(s) ? 'true' : 'false') : ''})) {`,
    `    c.wait = ${lit(everyOf(s))}; c.want = 0;`,
    '    const base = self.vars.damage;',
    '    const n = Number(base);',
    '    const dmg0 = Number.isFinite(n) && n >= 0 ? n : 1;',
    `    const crit = ${critOf(s) > 0 ? `game.random(0, 100) < ${lit(critOf(s))}` : 'false'};`,
    `    const dmg = Math.round((crit ? dmg0 * ${lit(critX(s))} : dmg0) * 100) / 100;`,
    '    game.send(\'swung\', self);',
    '    // one blow on one target',
    '    const strike = (t) => {',
    '      if (!hittable(t)) return;',
    '      if (t.vars._health) {',
    '        // ❤️ Health & damage there takes it: 📨 "attack", its damage is what we say now',
    '        self.vars.damage = dmg;',
    '        game.send(\'attack\', t);',
    '        self.vars.damage = base;',
    '      } else {',
    `        const k = ${q(hpName(s))};`,
    '        if (typeof t.vars[k] === \'number\') {',
    '          t.vars[k] = Math.max(0, t.vars[k] - dmg);',
    `          if (t.vars[k] <= 0 && ${text(s.atZero) === 'nothing' ? 'false' : 'true'}) { game.send('died', t); t.destroy(); }`,
    '        }',
    '      }',
    bool(s.flash) ? '      if (typeof t.flash === \'function\') t.flash(0.15);' : '',
    bool(s.numbers)
      ? `      c.pops.push({ x: t.cx, y: t.y, text: (crit ? '💥' : '') + String(dmg), colour: crit ? ${q(text(s.critColour) || '#ffd34d')} : ${q(text(s.colour) || '#ffffff')}, age: 0, crit });`
      : '',
    kb > 0
      ? lines(
        '      // knocked back: away from this one, a little each frame (not through solid tiles)',
        '      const kd = Math.hypot(t.cx - self.cx, t.cy - self.cy) || 1;',
        `      c.kb.push({ id: t.id, x: (t.cx - self.cx) / kd * ${lit(kb)}, y: (t.cy - self.cy) / kd * ${lit(kb)} });`,
      )
      : '',
    '      c.last = { id: t.id, name: t.name, damage: dmg, crit };',
    '      game.send(\'landed\', self);',
    '    };',
    rangedOn && shot
      ? lines(
        `    // 🏹 a ${shot}, aimed at the nearest in range (or in front); its damage is this one's`,
        '    const dir = best ? game.pointDirection(self.cx, self.cy, best.cx, best.cy) : c.face;',
        `    const p = game.spawn(${q(shot)}, self.cx, self.cy);`,
        '    if (p) {',
        '      p.x = self.cx - p.w / 2; p.y = self.cy - p.h / 2;',
        '      p.vars.damage = dmg;',
        '      p.vars._shot = { from: self.id, team: self.team };',
        `      const sp = ${lit(num(s.shotSpeed, 8, 0.5, 100))};`,
        '      p.hspeed = Math.cos(dir * Math.PI / 180) * sp; p.vspeed = -Math.sin(dir * Math.PI / 180) * sp;',
        '    }',
      )
      : lines(
        rangedOn ? '    // 🔦 a beam: the nearest in range, at once' : '    // 🗡 melee: everyone in reach and in front takes it',
        rangedOn ? '    if (best) strike(best);' : `    for (const o of ${allCode(s)}) { if (hittable(o) && gapTo(o) <= ${lit(rng)} && inArc(o)) strike(o); }`,
      ),
    '  }',
    '  // 💨 knockback under way: a share of what\'s left each frame (it takes about a tenth of a second)',
    `  const share = Math.min(1, dt / ${KNOCK_SECONDS});`,
    '  for (let i = c.kb.length - 1; i >= 0; i--) {',
    `    const k = c.kb[i], t = ${allCode(s)}.find((o) => o.id === k.id);`,
    '    if (!t || !t.alive) { c.kb.splice(i, 1); continue; }',
    '    const mx = k.x * share, my = k.y * share;',
    '    const nx = t.x + mx, ny = t.y + my, e = 0.01;',
    '    const blocked = game.solidAt && (game.solidAt(nx, ny) || game.solidAt(nx + t.w - e, ny) || game.solidAt(nx, ny + t.h - e) || game.solidAt(nx + t.w - e, ny + t.h - e));',
    '    if (!blocked) { t.x = nx; t.y = ny; }',
    '    k.x -= mx; k.y -= my;',
    '    if (Math.hypot(k.x, k.y) < 0.5) c.kb.splice(i, 1);',
    '  }',
    '  // 🔢 the numbers get older, and leave',
    `  for (let i = c.pops.length - 1; i >= 0; i--) { c.pops[i].age += dt; if (c.pops[i].age > ${POP_LIFE}) c.pops.splice(i, 1); }`,
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// ⚔️ Combatant: the damage numbers, floating up and away (a crit\'s bigger)',
    '{',
    indent(C_STATE),
    '  for (const p of c.pops) {',
    `    const k = p.age / ${POP_LIFE};`,
    `    draw.text(p.text, p.x, p.y - k * ${POP_RISE}, { size: p.crit ? 20 : 15, colour: p.colour, align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 3 });`,
    '  }',
    '}',
  );
}

const roomStartCode = () => lines(
  '// ⚔️ Combatant: a room starts: no numbers, no knockback under way',
  '{',
  indent(C_STATE),
  '  c.pops = []; c.kb = []; c.want = 0;',
  '}',
);

const strikeCode = () => lines(
  '// ⚔️ Combatant: 📨 "strike" -- a swing now (it waits for the cooldown a tenth of a second, and for one in reach)',
  '{',
  indent(C_STATE),
  '  c.want = 0.15;',
  '}',
);

export const combatant: BehaviourDef = {
  id: 'combatant',
  icon: '⚔️',
  name: 'Combatant',
  group: '❤️ Health & fighting',
  what: 'A melee or ranged attack with a cooldown: knockback, floating damage numbers, a hit flash and critical hits.',
  words: 'combatant combat melee ranged attack bite sword swing shoot shot beam hit damage number floating knockback crit critical flash cooldown fight hurt faction team enemy',
  help: [
    'It’s the fighting itself: it doesn’t chase (add 🎯 Follow & attack or 🤖 Hunter AI for that) and it keeps no hit points (❤️ Health & damage on the one it hits does).',
    'Each attack takes its variable damage (the Damage setting starts it; a critical hit multiplies it) off the one hit: by 📨 “attack”, so ❤️ Health & damage takes it, flashes it, and sends it “died”. One with no ❤️ Health & damage is hurt by its own variable (Health variable) instead.',
    'Attacks: automatically (an enemy’s bite, a turret) or when told (📨 “strike”, or self.vars.attacking while a button is held: the player’s bite). Melee hits every target in reach and in its arc; ranged spawns a shot node aimed at the nearest in range (its damage is the shot’s), or, with none named, hits the nearest in range at once like a beam.',
    'It knocks the hit one back a little, floats the damage up over it, and flashes it. It never hits its own 🤝 team, nor one that can’t be hurt this moment.',
    'It tells this copy 📨 swung (each attack) and landed (it hit: self.vars._cmb.last is { id, name, damage, crit }).',
  ],
  settings: [
    { key: 'target', label: 'Hits', kind: 'object', default: '', blank: 'the player (🎮)', hint: 'Node names, "Spider, Beetle": its enemies.' },
    { key: 'style', label: 'Attack', kind: 'choice', default: 'melee', options: [['melee', '🗡 melee: a swing in reach'], ['ranged', '🏹 ranged: a shot or a beam']] },
    { key: 'trigger', label: 'Attacks', kind: 'choice', default: 'auto', options: [['auto', '🤖 by itself, whenever one is in reach'], ['manual', '🎮 when told (📨 strike, or self.vars.attacking)']] },
    { key: 'damage', label: 'Damage', kind: 'number', default: 1, min: 0, max: 1000000, hint: 'Its variable damage, as it starts.' },
    { key: 'reach', label: 'Reach (px)', kind: 'number', default: 30, min: 0, max: 10000, hint: 'From its edge to the other’s. For ranged, how far it can hit.' },
    { key: 'arc', label: 'Arc in front (degrees)', kind: 'number', default: 360, min: 10, max: 360, hint: '360: all round. In front is the way it last moved.' },
    { key: 'every', label: 'Cooldown (s)', kind: 'number', default: 0.6, min: 0.05, max: 60 },
    { key: 'shot', label: 'Shot (a node)', kind: 'object', default: '', blank: 'none: a beam', shown: (s) => ranged(s), hint: 'Spawned at it, flying at the target. ❤️ Health & damage there needs “hit by” this node to be hurt, or it takes the shot’s damage by 📨 “attack”.' },
    { key: 'shotSpeed', label: 'Shot speed (px a frame)', kind: 'number', default: 8, min: 0.5, max: 100, shown: (s) => ranged(s) && !!text(s.shot) },
    { key: 'knockback', label: 'Knockback (px)', kind: 'number', default: 12, min: 0, max: 500, hint: '0: none.' },
    { key: 'crit', label: 'Critical hit chance (%)', kind: 'number', default: 0, min: 0, max: 100 },
    { key: 'critMult', label: 'A critical hit does (× damage)', kind: 'number', default: 2, min: 1, max: 100, shown: (s) => critOf(s) > 0 },
    { key: 'numbers', label: 'Float the damage over the one hit', kind: 'bool', default: true },
    { key: 'colour', label: 'Number colour', kind: 'text', default: '#ffffff', shown: (s) => bool(s.numbers) },
    { key: 'critColour', label: 'Critical number colour', kind: 'text', default: '#ffd34d', shown: (s) => bool(s.numbers) && critOf(s) > 0 },
    { key: 'flash', label: 'Flash the one hit', kind: 'bool', default: true },
    { key: 'hpVar', label: 'Health variable (on one with no ❤️ Health)', kind: 'text', default: 'hp', hint: 'Its own variable that goes down.' },
    { key: 'atZero', label: 'At 0 with no ❤️ Health', kind: 'choice', default: 'destroy', options: [['destroy', '💥 it’s destroyed (and told “died”)'], ['nothing', '— nothing: your “died” event decides']] },
  ],
  summary: (s) => [
    `${ranged(s) ? '🏹' : '🗡'} hits ${targetWords(s)} for ${lit(damageOf(s))}`,
    `${lit(reachOf(s))} px · every ${lit(everyOf(s))} s${manual(s) ? ' · when told' : ''}`,
    critOf(s) > 0 ? `${lit(critOf(s))}% crit` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    obj.vars?.some((v) => v.name === 'damage') ? 'It has a variable damage of its own: that’s what it hits with (the Damage setting starts it only on a copy without one).'
      : text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It hits other ${obj.name}s: every one of them is fair game (unless it’s on the same 🤝 team).`
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('message', [code(strikeCode())], 'strike'),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'swung', icon: '💨', label: 'When it attacks', help: 'Each attack, hit or miss: a swing, a sound, a shot.', make: () => messageEvent('swung', '⚔️ Combatant sends "swung" to this copy each time it attacks (hit or not).\nYour blocks go under this line.') },
    { key: 'landed', icon: '💥', label: 'When it lands a hit', help: 'Each hit: a sound, a spark, self.vars._cmb.last (who, damage, crit).', make: () => messageEvent('landed', '⚔️ Combatant sends "landed" to this copy each time an attack hits.\nself.vars._cmb.last is { id, name, damage, crit }. Your blocks go under this line.') },
  ],
};
