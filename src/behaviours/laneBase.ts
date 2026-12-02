// behaviours/laneBase.ts
// ------------------------------------------------------------
// 🏰 BASE: the player's base at the end of a lane. Its HP is the game's 📈 hp
// stat (Game tab: upgrades and gear make it bigger) -- or the number here --
// and at 0 it falls ("base fell": 🌊 Wave director loses the level). Its
// ABILITIES (slow, rocket, EMP…) each fire from a UI button of the same name
// and wait out a cooldown, made stronger by the 📈 attack stat.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created                 its HP; what it keeps
//   🔁 Every frame                  its HP for the UI; the cooldowns; fallen at 0
//   👆 When UI “Slow” is tapped     (one for each ability) fired, if it's ready
//   🖌 Draw (in the room)           its HP bar
//
// The game's variables: baseHp, baseMax (a 📊 bar), abilityCd (each ability's seconds left: abilityCd['Rocket']).
// An ability's kind is in its name: Slow… slows every foe, Rocket / Missile / Bomb… hits the nearest hard, EMP / Zap /
// Shock… hits them all and stops them a moment; any other name hits them all.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';
import { FAST, FIGHTING, POWER } from './bagShared';

/** The abilities from their words: "Slow 20, Rocket 30, EMP 45" (a name and its cooldown in seconds). */
export function parseAbilities(t: string): { name: string; cd: number }[] {
  const out: { name: string; cd: number }[] = [];
  for (const part of String(t ?? '').split(',')) {
    const m = /^(.*?)\s*(\d+(?:\.\d+)?)?\s*s?$/i.exec(part.trim());
    const name = m?.[1]?.trim() ?? '';
    if (!name || out.some((a) => a.name === name)) continue;
    out.push({ name, cd: Math.max(0.5, Math.min(3600, Number(m?.[2]) || 20)) });
  }
  return out.slice(0, 6);
}
const kindOf = (name: string) => (/slow|freeze|ice/i.test(name) ? 'slow' : /rocket|missile|bomb|strike|nuke/i.test(name) ? 'rocket' : /emp|zap|shock|stun|lightning/i.test(name) ? 'emp' : 'all');

function foesCode(s: Settings): string {
  return text(s.foes) ? `const foes = game.all(${q(text(s.foes))});` : "const foes = game.laneFighters.filter((o) => o.vars.side === 'right');";
}

function stepCode(s: Settings): string {
  const abil = parseAbilities(text(s.abilities));
  return lines(
    '// 🏰 Base: its HP (the 📈 hp stat, or its own), the cooldowns, and fallen at 0',
    'if (self.vars._base) {',
    indent(lines(
      'const B = self.vars._base;',
      FIGHTING,
      FAST,
      `const most = Math.round(game.total('hp') > 0 ? game.total('hp') : ${lit(num(s.hp, 500, 1))});`,
      '// (its most grown -- a pick, an upgrade -- its HP grows as much)',
      'if (most !== self.vars.maxHp) { self.vars.hp = (Number(self.vars.hp) || 0) + most - (Number(self.vars.maxHp) || most); self.vars.maxHp = most; }',
      'game.vars.baseHp = Math.max(0, Math.round(self.vars.hp));',
      'game.vars.baseMax = self.vars.maxHp;',
      abil.length > 0 && lines(
        '// the cooldowns run while the battle is on',
        'game.vars.abilityCd ??= {};',
        `for (const a of ${JSON.stringify(abil.map((a) => a.name))}) {`,
        '  if (fighting) B.cd[a] = Math.max(0, (B.cd[a] || 0) - dt * fast);',
        '  game.vars.abilityCd[a] = Math.ceil(B.cd[a] || 0);',
        '}',
      ),
      'if (self.vars.hp <= 0 && !B.fell) {',
      '  B.fell = true;',
      "  self.burst('smoke');",
      '  game.vibrate(200);',
      "  game.send('base fell');",
      '}',
    )),
    '}',
  );
}

function abilityCode(s: Settings, a: { name: string; cd: number }): string {
  const k = kindOf(a.name), p = lit(num(s.power, 40, 0));
  const effect = k === 'slow' ? lines(
    `// slows every foe for ${lit(num(s.slow, 4, 0.1, 60))} s`,
    `for (const f of foes) if (f.vars._lane) f.vars._lane.slow = game.time + ${lit(num(s.slow, 4, 0.1, 60))};`,
    "game.pop('SLOW', game.width / 2, game.height / 4, '#4fa3ff');",
  ) : k === 'rocket' ? lines(
    `// hits the foe nearest the base hard: ${p} × 3, × the attack stat`,
    'let near = null;',
    'for (const f of foes) if (!near || f.x < near.x) near = f;',
    `if (near) { const d = Math.round(${p} * 3 * power); near.vars.hp -= d; near.flash(0.15); near.burst('explosion'); game.pop('-' + game.short(d), near.cx, near.y, '#ff8a3d'); }`,
  ) : k === 'emp' ? lines(
    `// hits every foe (${p}, × the attack stat) and stops them for ${lit(num(s.stun, 1.5, 0, 30))} s`,
    `for (const f of foes) { const d = Math.round(${p} * power); f.vars.hp -= d; if (f.vars._lane) f.vars._lane.stun = game.time + ${lit(num(s.stun, 1.5, 0, 30))}; f.flash(0.15); game.pop('-' + game.short(d), f.cx, f.y, '#b07cff'); }`,
  ) : lines(
    `// hits every foe: ${p}, × the attack stat`,
    `for (const f of foes) { const d = Math.round(${p} * power); f.vars.hp -= d; f.flash(0.15); game.pop('-' + game.short(d), f.cx, f.y, '#ffffff'); }`,
  );
  return lines(
    `// 🏰 Base: ${flat(a.name)} (ready every ${lit(a.cd)} s, while the battle is on)`,
    'if (self.vars._base) {',
    indent(lines(
      'const B = self.vars._base;',
      FIGHTING,
      POWER,
      foesCode(s),
      "if (!fighting) game.message('In battle only', 0.8);",
      `else if ((B.cd[${q(a.name)}] || 0) > 0) game.message(${q(a.name)} + ': ' + Math.ceil(B.cd[${q(a.name)}]) + ' s', 0.8);`,
      'else {',
      `  B.cd[${q(a.name)}] = ${lit(a.cd)};`,
      indent(effect),
      '  game.vibrate(40);',
      `  game.send(${q('ability ' + a.name)}, self);`,
      '}',
    )),
    '}',
  );
}

const drawCode = lines(
  '// 🏰 Base: its HP bar, over it',
  'if (self.vars._base) {',
  "  draw.bar(self.x - 4, self.y - 12, self.w + 8, 8, Math.max(0, self.vars.hp), self.vars.maxHp, { kind: 'pill', colour: '#49c07a', back: '#1b1d22', lowAt: 0.3, lowColour: '#ff5f6d', trail: true, key: 'base' + self.id });",
  '}',
);

export const laneBase: BehaviourDef = {
  id: 'laneBase',
  icon: '🏰',
  name: 'Base',
  group: '⚔️ Lane battles & bags',
  what: 'The player’s base: HP from the hp stat; abilities (slow, rocket, EMP) on cooldowns, fired by UI buttons.',
  words: 'base castle fortress tower hp health abilities rocket emp slow cooldown defend lane battle',
  help: [
    'The player’s base at the end of the lane. Foes (🚶 Lane fighter, “marches on: Base”) hit it; at 0 HP it falls and 🌊 Wave director loses the level.',
    'Its HP is the game’s 📈 hp stat when it has one (upgrades and gear make it bigger), else the number here. {baseHp} and {baseMax} for a 📊 bar.',
    'Its ABILITIES are words: “Slow 20, Rocket 30, EMP 45” -- each a name and its cooldown in seconds, fired by the UI piece of that name while the battle is on. Its kind is in its name: Slow… slows every foe; Rocket… hits the nearest hard; EMP… hits them all and stops them a moment.',
    'Their power grows with the 📈 attack stat (100: ×1). Each ability’s seconds left: abilityCd[\'Rocket\'].',
  ],
  settings: [
    { key: 'hp', label: 'HP (when the game has no hp stat)', kind: 'number', default: 500, min: 1 },
    { key: 'abilities', label: 'Abilities (a name and its cooldown, commas between)', kind: 'text', default: 'Slow 20, Rocket 30, EMP 45' },
    { key: 'power', label: 'Their power', kind: 'number', default: 40, min: 0 },
    { key: 'slow', label: 'Slowed for (s)', kind: 'number', default: 4, min: 0.1, max: 60 },
    { key: 'stun', label: 'Stopped for (s)', kind: 'number', default: 1.5, min: 0, max: 30 },
    { key: 'foes', label: 'Abilities hit', kind: 'object', default: '', blank: 'every foe (lane fighters of the other side)' },
  ],
  summary: (s) => [`HP ${lit(num(s.hp, 500, 1))} (or the hp stat)`, parseAbilities(text(s.abilities)).map((a) => `${a.name} ${lit(a.cd)} s`).join(', ')].filter(Boolean).join(' · '),
  events: (s) => [
    event('create', [code(lines(
      '// 🏰 Base: its HP (the 📈 hp stat, or its own) and what it keeps; foes see it as the player’s side',
      `self.vars.maxHp = Math.round(game.total('hp') > 0 ? game.total('hp') : ${lit(num(s.hp, 500, 1))});`,
      'self.vars.hp = self.vars.maxHp;',
      "self.vars.side = 'left';",
      'self.vars._base = { cd: {}, fell: false };',
    ))]),
    event('step', [code(stepCode(s))]),
    ...parseAbilities(text(s.abilities)).map((a) => event('uiRelease', [code(abilityCode(s, a))], a.name)),
    event('draw', [code(drawCode)]),
  ],
  optional: [
    { key: 'fell', icon: '💥', label: 'When it falls', help: 'Its HP ran out (a big explosion, a sound).', make: () => messageEvent('base fell', '🏰 Base sends "base fell" to everything when its HP runs out (🌊 Wave director loses the level). Your blocks go under this line.') },
  ],
};
