// behaviours/statusEffects.ts
// ------------------------------------------------------------
// 🧪 STATUS EFFECTS: a copy can be poisoned, set alight, slowed, hurried, healed over time or frozen for a while. An effect
// arrives as a 📨 message ("poison", "burn", "slow", "haste", "regen", "freeze"; "cleanse" takes them all off), each
// with a duration and a strength. Tiny tinted emoji float over the copy while it has them.
//
//   📨 poison / burn   damage a second (strength) for the duration, taken off the HEALTH variable (hp) directly, as
//                      🍖 Survival needs does: ❤️ Health & damage there tells "hurt" and handles death at 0. A copy with no
//                      ❤️ Health & damage is destroyed at 0 (told "died") unless "At 0" says nothing. (A 📨 "attack" can't be
//                      used: ❤️ ignores one a copy sends itself, and ticks every frame would each be a hit with a safe time.)
//   📨 regen           health a second back, never past its most (Max).
//   📨 slow / haste    strength is a PERCENT: slow 50 = half speed, haste 50 = one and a half times.
//   📨 freeze          speed 0 for the duration.
//
// WHERE DURATION AND STRENGTH COME FROM: the sender's own variables effectTime (seconds) and effectPower (damage or
// health a second; percent for slow / haste), or this behaviour's settings when the sender has none (a trap, a spell
// node, a combatant's "landed" event: set them on it first, then game.send('poison', victim)).
//
// SPEED -- THE CONVENTION: nothing else reads a speed scale. 🕹 Top-down, 🚀 Moves by itself, wander... set self.hspeed /
// self.vspeed and the game moves the copy by them. So this behaviour writes self.vars.speedScale (1 normal; slow < 1,
// haste > 1, frozen 0: any of YOUR code and other behaviours may read it) and, with "Scale its speed" ticked, also
// multiplies self.hspeed / self.vspeed by it just before the game moves the copy, and gives them back at the end of
// the frame -- so 🕹 Top-down and the others never see the scaled speed as a knockback. PUT IT BELOW THE MOVEMENT
// BEHAVIOUR on the node (events run in the order listed). Gravity (a platformer's vspeed) is scaled too: for those,
// untick it and use speedScale yourself.
//
// The events it makes:
//   ✨ When created         what it keeps (self.vars._fx) and speedScale 1
//   🔁 Every frame          ticks, expiry, speed scale, scales the speed
//   🌇 Every frame, last    gives the speed back
//   🖌 Draw (in the room)   the tinted emoji over it
//   📨 poison, burn, slow, haste, regen, freeze, cleanse     an effect arrives
//   🚪 When a room starts   all off
// It tells the copy 📨 "afflicted" (a new effect began) and "cured" (one ran out); self.vars._fx.last is its name.
// What it keeps: self.vars._fx = { live, list: [{ name, left, power, n }], frozen, last, ... }, self.vars.speedScale.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

/** The effects, their emoji and tint (GAME TUNING). */
export const EFFECTS = ['poison', 'burn', 'slow', 'haste', 'regen', 'freeze'] as const;
export type EffectName = typeof EFFECTS[number];
const LOOK: Record<EffectName, { emoji: string; tint: string }> = {
  poison: { emoji: '🧪', tint: '#7bd33a' },
  burn: { emoji: '🔥', tint: '#ff7a1a' },
  slow: { emoji: '🐌', tint: '#9a7b4f' },
  haste: { emoji: '⚡', tint: '#ffd93d' },
  regen: { emoji: '💚', tint: '#3ddc84' },
  freeze: { emoji: '🧊', tint: '#6fd6ff' },
};

/** "poison, freeze" (any separator) → effect names, once each, unknown ones left out. */
export function immuneList(v: unknown): EffectName[] {
  const out: EffectName[] = [];
  for (const p of text(v as string).toLowerCase().split(/[\s,;]+/)) if ((EFFECTS as readonly string[]).includes(p) && !out.includes(p as EffectName)) out.push(p as EffectName);
  return out;
}

const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };
const hpName = (s: Settings) => ident(text(s.health)) || 'hp';
const modeOf = (s: Settings) => (['refresh', 'stack', 'ignore'].includes(text(s.mode)) ? text(s.mode) : 'refresh');
const durOf = (s: Settings) => num(s.duration, 5, 0.1, 3600);
const freezeOf = (s: Settings) => num(s.freezeTime, 2, 0.1, 3600);
const stacksOf = (s: Settings) => Math.round(num(s.maxStacks, 3, 1, 99));
const POWER_KEY: Record<EffectName, string> = { poison: 'poison', burn: 'burn', slow: 'slowBy', haste: 'hasteBy', regen: 'regenBy', freeze: '' };
const POWER_DEFAULT: Record<EffectName, number> = { poison: 2, burn: 4, slow: 50, haste: 50, regen: 3, freeze: 1 };
const powerOf = (s: Settings, e: EffectName) => (POWER_KEY[e] ? num(s[POWER_KEY[e]], POWER_DEFAULT[e], 0, 100000) : 1);

const FX = "const fx = self.vars._fx || (self.vars._fx = { live: true, list: [], frozen: false, last: '', scaled: false });";

function createCode(s: Settings): string {
  return lines(
    '// 🧪 Status effects: what it keeps -- the effects it has now ({ name, left (s), power, n (stacks) }), whether it\'s frozen,',
    '// the last one told. Live off (self.vars._fx.live = false) pauses them. speedScale is 1 until slowed, hurried or frozen.',
    '{',
    `  self.vars._fx = { live: ${bool(s.live) ? 'true' : 'false'}, list: [], frozen: false, last: '', scaled: false, rawH: 0, rawV: 0, setH: 0, setV: 0 };`,
    '  self.vars.speedScale = 1;',
    '}',
  );
}

/** (code) One effect arriving: the 📨 message of that name. */
function arriveCode(s: Settings, e: EffectName): string {
  const mode = modeOf(s), imm = immuneList(s.immune), dur = e === 'freeze' ? freezeOf(s) : durOf(s);
  return lines(
    `// 🧪 Status effects: 📨 "${e}" -- ${e} for the sender's effectTime (or ${lit(dur)} s) at its effectPower (or ${lit(powerOf(s, e))}${e === 'slow' || e === 'haste' ? ' %' : e === 'freeze' ? '' : ' a second'})`,
    `// again while it has it: ${mode === 'refresh' ? 'the time starts over (the stronger power stays)' : mode === 'stack' ? `it stacks (power adds up, up to ${stacksOf(s)} times; the time starts over)` : 'ignored until it runs out'}`,
    imm.includes(e) ? `// (immune: it never takes ${e})` : '',
    imm.includes(e) ? '' : '{',
    imm.includes(e) ? '' : indent(lines(
      FX,
      'const src = other && other.vars ? other.vars : {};',
      `let secs = Number(src.effectTime); if (!(secs > 0)) secs = ${lit(dur)};`,
      `let power = Number(src.effectPower); if (!(power > 0)) power = ${lit(powerOf(s, e))};`,
      e === 'freeze' ? 'power = 1;' : '',
      `const cur = fx.list.find((f) => f.name === ${q(e)});`,
      'if (!cur) {',
      `  fx.list.push({ name: ${q(e)}, left: secs, power, n: 1 });`,
      `  fx.last = ${q(e)};`,
      '  game.send(\'afflicted\', self);',
      mode === 'ignore' ? '}' : lines(
        '} else {',
        mode === 'stack'
          ? lines(
            `  if (cur.n < ${stacksOf(s)}${e === 'freeze' ? ' && false' : ''}) { cur.n++; cur.power += power; }`,
            '  cur.left = Math.max(cur.left, secs);',
          )
          : lines('  cur.left = secs;', '  cur.power = Math.max(cur.power, power);'),
        '}',
      ),
    )),
    imm.includes(e) ? '' : '}',
  );
}

const cleanseCode = () => lines(
  '// 🧪 Status effects: 📨 "cleanse" -- every effect off, each told "cured"',
  '{',
  `  ${FX}`,
  '  for (const f of fx.list.splice(0)) { fx.last = f.name; game.send(\'cured\', self); }',
  '  fx.frozen = false;',
  '  self.vars.speedScale = 1;',
  '}',
);

function stepCode(s: Settings): string {
  const hp = `self.vars.${hpName(s)}`, max = `self.vars.${hpName(s)}Max`;
  return lines(
    '// 🧪 Status effects: poison and burn hurt, regen heals, slow / haste / freeze set speedScale; time runs down',
    '{',
    `  ${FX}`,
    '  if (fx.live && fx.list.length) {',
    '    const dt = game.dt;',
    '    let hurt = 0, heal = 0, slow = 0, haste = 0, frozen = false;',
    '    for (const f of fx.list) {',
    '      // (the last frame counts only for the time left)',
    '      const share = Math.min(dt, f.left);',
    '      if (f.name === \'poison\' || f.name === \'burn\') hurt += f.power * share;',
    '      else if (f.name === \'regen\') heal += f.power * share;',
    '      else if (f.name === \'slow\') slow += f.power;',
    '      else if (f.name === \'haste\') haste += f.power;',
    '      else if (f.name === \'freeze\') frozen = true;',
    '      f.left -= dt;',
    '    }',
    `    // ❤️ the health variable (${hpName(s)}): ❤️ Health & damage there tells "hurt" and handles 0 (a copy that's out is left alone)`,
    `    if (typeof ${hp} === 'number' && !(self.vars._health && self.vars._health.out)) {`,
    `      if (hurt > 0 && ${hp} > 0) {`,
    `        ${hp} = Math.max(0, ${hp} - hurt);`,
    `        if (${hp} <= 0 && !self.vars._health && ${text(s.atZero) === 'nothing' ? 'false' : 'true'}) { game.send('died', self); self.destroy(); }`,
    '      }',
    `      if (heal > 0 && ${hp} > 0 && Number(${max}) > 0) ${hp} = Math.min(Number(${max}), ${hp} + heal);`,
    '    }',
    '    // 🐌 ⚡ 🧊 the speed it goes at now: slow takes a share off (at most 95%), haste adds (at most +300%), frozen is 0',
    '    fx.frozen = frozen;',
    '    self.vars.speedScale = frozen ? 0 : Math.max(0.05, 1 - Math.min(95, slow) / 100) * (1 + Math.min(300, haste) / 100);',
    '    // ⏳ the ones that ran out',
    '    for (let i = fx.list.length - 1; i >= 0; i--) {',
    '      if (fx.list[i].left > 0) continue;',
    '      fx.last = fx.list[i].name;',
    '      fx.list.splice(i, 1);',
    '      game.send(\'cured\', self);',
    '    }',
    '    if (!fx.list.length) { fx.frozen = false; self.vars.speedScale = 1; }',
    '  }',
    bool(s.scale) && lines(
      '  // 🏃 its speed, scaled just before the game moves it (given back in "Every frame, last")',
      '  const k = Number(self.vars.speedScale);',
      '  if (fx.live && Number.isFinite(k) && k !== 1) {',
      '    fx.rawH = self.hspeed; fx.rawV = self.vspeed;',
      '    self.hspeed = self.hspeed * k; self.vspeed = self.vspeed * k;',
      '    fx.setH = self.hspeed; fx.setV = self.vspeed; fx.scaled = true;',
      '  }',
    ),
    '}',
  );
}

const stepEndCode = () => lines(
  '// 🧪 Status effects: the speed given back (unless something changed it meanwhile: a bounce, a knockback)',
  '{',
  '  const fx = self.vars._fx;',
  '  if (fx && fx.scaled) {',
  '    if (self.hspeed === fx.setH) self.hspeed = fx.rawH;',
  '    if (self.vspeed === fx.setV) self.vspeed = fx.rawV;',
  '    fx.scaled = false;',
  '  }',
  '}',
);

function drawCode(): string {
  return lines(
    '// 🧪 Status effects: a tiny tinted emoji for each effect, in a row over it (blinking in its last half second)',
    '{',
    '  const fx = self.vars._fx;',
    '  if (fx && fx.list.length) {',
    `    const look = ${JSON.stringify(LOOK)};`,
    '    const size = 12, gap = size * 1.2, x0 = self.cx - (fx.list.length - 1) * gap / 2;',
    '    fx.list.forEach((f, i) => {',
    '      if (f.left < 0.5 && Math.floor(game.time * 8) % 2) return;',
    '      const x = x0 + i * gap, y = self.y - size * 0.8, l = look[f.name];',
    '      draw.alpha = 0.4; draw.circle(x, y, size * 0.62, l.tint, true); draw.alpha = 1;',
    '      draw.text(l.emoji, x, y, { size, colour: \'#ffffff\', align: \'center\', valign: \'middle\', outline: \'\' });',
    '    });',
    '  }',
    '}',
  );
}

const roomStartCode = () => lines(
  '// 🧪 Status effects: a room starts: no effects',
  '{',
  `  ${FX}`,
  '  fx.list.length = 0; fx.frozen = false; fx.scaled = false; self.vars.speedScale = 1;',
  '}',
);

export const statusEffects: BehaviourDef = {
  id: 'statusEffects',
  icon: '🧪',
  name: 'Status effects',
  group: '❤️ Health & fighting',
  what: 'Poison, burn, slow, haste, regen and freeze: effects that arrive by message, last a while and show as tiny emoji over it.',
  words: 'status effects poison burn fire slow haste speed up regen heal over time freeze frozen ice stun buff debuff dot damage over time stack duration immune cleanse curse',
  help: [
    'An effect arrives as a 📨 message to this copy: poison, burn, slow, haste, regen or freeze (cleanse takes them all off). From a trap, a spell or a hit: 📨 Send message “poison” to …, or game.send(\'poison\', Player).',
    'How long and how strong: the sender’s own variables effectTime (seconds) and effectPower (damage or health a second; a percent for slow and haste), or the settings here when the sender has none.',
    'Poison and burn take damage a second off the Health variable (hp) — ❤️ Health & damage there tells “hurt” and handles death. Regen puts it back, never past its Max. Slow 50 is half speed, haste 50 one and a half times, freeze stops it.',
    'Speed: it writes self.vars.speedScale (1 normal) and, with “Scale its speed” on, multiplies self.hspeed / self.vspeed as the game moves it, so 🕹 Top-down, 🚀 Moves by itself and the like are slowed, hurried or stopped. Put it BELOW them on the node. Custom movement can read speedScale itself.',
    'Getting the same effect again: Refresh (the time starts over), Stack (the strength adds up, to a most), or Ignore (until it runs out). It tells the copy 📨 afflicted and cured (self.vars._fx.last is the effect).',
  ],
  settings: [
    { key: 'live', label: 'Live', kind: 'bool', default: true, hint: 'Off: effects are paused as they are (code: self.vars._fx.live).' },
    { key: 'mode', label: 'Same effect again', kind: 'choice', default: 'refresh', options: [['refresh', '🔄 refresh: the time starts over'], ['stack', '➕ stack: the strength adds up'], ['ignore', '🚫 ignore it until it runs out']] },
    { key: 'maxStacks', label: 'Most stacks', kind: 'number', default: 3, min: 1, max: 99, shown: (s) => modeOf(s) === 'stack' },
    { key: 'duration', label: 'Lasts (s)', kind: 'number', default: 5, min: 0.1, max: 3600, hint: 'When the sender has no effectTime.' },
    { key: 'freezeTime', label: 'Freeze lasts (s)', kind: 'number', default: 2, min: 0.1, max: 3600 },
    { key: 'poison', label: 'Poison damage (a second)', kind: 'number', default: 2, min: 0, max: 100000, hint: 'When the sender has no effectPower.' },
    { key: 'burn', label: 'Burn damage (a second)', kind: 'number', default: 4, min: 0, max: 100000 },
    { key: 'regenBy', label: 'Regen heals (a second)', kind: 'number', default: 3, min: 0, max: 100000 },
    { key: 'slowBy', label: 'Slow (% slower)', kind: 'number', default: 50, min: 0, max: 100 },
    { key: 'hasteBy', label: 'Haste (% faster)', kind: 'number', default: 50, min: 0, max: 300 },
    { key: 'health', label: 'Health variable', kind: 'text', default: 'hp', blank: 'hp', hint: 'What poison and burn hurt and regen heals (its most: the same with Max).' },
    { key: 'atZero', label: 'At 0 with no ❤️ Health', kind: 'choice', default: 'destroy', options: [['destroy', '💥 it’s destroyed (and told “died”)'], ['nothing', '— nothing: your “died” event decides']] },
    { key: 'immune', label: 'Immune to', kind: 'text', default: '', blank: 'e.g. poison, freeze', hint: 'Any of: poison, burn, slow, haste, regen, freeze.' },
    { key: 'scale', label: 'Scale its speed', kind: 'bool', default: true, hint: 'Off: only self.vars.speedScale is kept; your own movement reads it.' },
    { key: 'show', label: 'Show emoji over it', kind: 'bool', default: true },
  ],
  summary: (s) => [
    modeOf(s),
    `${lit(durOf(s))} s`,
    immuneList(s.immune).length ? `immune to ${immuneList(s.immune).join(', ')}` : '',
    bool(s.live) ? '' : 'not live',
  ].filter(Boolean).join(' · '),
  warn: (s) => {
    const bad = text(s.immune).toLowerCase().split(/[\s,;]+/).find((p) => p && !(EFFECTS as readonly string[]).includes(p));
    return bad ? `“${bad}” isn’t an effect (poison, burn, slow, haste, regen, freeze).` : null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode())]),
    ...(bool(s.show) ? [event('draw', [code(drawCode())])] : []),
    ...EFFECTS.map((e) => event('message', [code(arriveCode(s, e))], e)),
    event('message', [code(cleanseCode())], 'cleanse'),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'afflicted', icon: '🤢', label: 'When an effect begins', help: 'A new effect: a sound, a flash. self.vars._fx.last is its name.', make: () => messageEvent('afflicted', '🧪 Status effects sends "afflicted" to this copy when a new effect begins.\nself.vars._fx.last is its name. Your blocks go under this line.') },
    { key: 'cured', icon: '😌', label: 'When an effect ends', help: 'One ran out (or was cleansed). self.vars._fx.last is its name.', make: () => messageEvent('cured', '🧪 Status effects sends "cured" to this copy when an effect runs out.\nself.vars._fx.last is its name. Your blocks go under this line.') },
  ],
};
