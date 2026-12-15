// behaviours/crops.ts
// ------------------------------------------------------------
// 🌱 CROPS: a plantable, growing object (a seedling, a vegetable patch, a fruit tree). It grows through STAGES
// (seed → sprout → grown → ripe), each shown as an emoji or a frame number, each lasting some seconds.
//
//   ⏱ GROWTH SPEED  1 normally; faster in the rain (and while watered); slower when cold (weatherTempC below "cold
//                    below") and, if asked, at night (isNight, or weatherDay 0). Without a weather reading, normal.
//   💧 WATER        it holds 0-100 water that drains by "thirst" a second. Rain refills it. Interact (key, near) to water
//                    it from the game variable "water" (one a time; blank variable: free). It grows only while it has water.
//   🥀 WITHERS      dry for "wither after" seconds: it withers (its own look). Interact to clear it back to a seed.
//   🧺 HARVEST      interact when ripe: adds "amount" of "item" to a game variable (game.earn), then resets to a seed or is gone.
//
// Stages: type emojis or frame numbers separated by spaces / commas ("🌱 🌿 🌽 🌾" or "0 1 2 3"). Seconds: one number
// for every stage, or a list ("5 10 10"): the time each stage lasts before the next (the last, ripe, lasts for ever).
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._crop: stage, t, water, dry, state, near, item, amount)
//   🌇 Every frame, last   grows, drains, interact
// It tells the copy 📨 "ripe", 📨 "harvested" (_crop.item, _crop.amount) and 📨 "withered".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

/** The stages typed (split on spaces / commas), at least two; blank: the four plants. */
export function stagesOf(s: Settings): string[] {
  const t = text(s.stages).split(/[\s,]+/).filter(Boolean).slice(0, 12);
  return t.length >= 2 ? t : ['🌱', '🌿', '🌽', '🌾'];
}
/** Seconds each stage lasts before the next (stages - 1 numbers): one number for all, or a list (the last repeated). */
export function secondsOf(s: Settings): number[] {
  const n = stagesOf(s).length - 1;
  const t = text(s.seconds).split(/[\s,]+/).filter(Boolean).map(Number).filter((x) => Number.isFinite(x) && x >= 0);
  const list = t.length ? t : [10];
  return Array.from({ length: n }, (_, i) => list[Math.min(i, list.length - 1)]);
}
const afterOf = (s: Settings) => (s.after === 'gone' ? 'gone' : 'seed');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);

function stepCode(s: Settings): string {
  const stages = stagesOf(s), secs = secondsOf(s), key = text(s.key) || 'E', reach = num(s.reach, 12, 0, 500);
  const item = text(s.item), amount = num(s.amount, 1, -99999, 99999), wvar = text(s.waterVar);
  const wither = num(s.witherAfter, 30, 0, 36000), thirst = num(s.thirst, 2, 0, 100);
  return lines(
    `// 🌱 Crops: ${stages.join(' ')} -- grows with water, faster in rain, slower in the cold${bool(s.nightSlow) ? ' and at night' : ''}`,
    'if (self.vars._crop) {',
    '  const k = self.vars._crop;',
    `  const stages = ${JSON.stringify(stages)}, secs = ${JSON.stringify(secs)}, last = stages.length - 1;`,
    '  const show = (e) => { if (k.emoji0 === undefined) k.emoji0 = self.emoji; if (/^\\d+$/.test(e)) { self.emoji = k.emoji0; self.imageIndex = Number(e); self.imageSpeed = 0; } else self.emoji = e; };',
    '  const dt = Math.min(0.1, game.dt || 1 / 60);',
    '  if (!k.shown) { k.shown = true; show(k.state === \'withered\' ? ' + q(text(s.witherLook) || '🥀') + ' : stages[k.stage]); }',
    '  const gv = game.vars || {}, wr = Number(gv.weatherReady) > 0;',
    "  const wet = wr && (String(gv.weatherKind) === 'rain' || String(gv.weatherKind) === 'storm');",
    '  // ⏱ how fast it grows right now',
    '  let rate = 1;',
    `  if (wet) rate *= ${lit(num(s.rainBoost, 1.5, 0, 20))};`,
    `  if (wr && Number(gv.weatherTempC) < ${lit(num(s.coldBelow, 5, -100, 100))}) rate *= ${lit(num(s.coldSlow, 0.5, 0, 1))};`,
    bool(s.nightSlow) && `  if (Number(gv.isNight) === 1 || (wr && Number(gv.weatherDay) === 0 && gv.weatherDay !== undefined)) rate *= ${lit(num(s.nightRate, 0.5, 0, 1))};`,
    '  k.rate = rate;',
    "  if (k.state === 'growing') {",
    '    // 💧 water drains, rain refills',
    `    k.water = Math.max(0, Math.min(100, k.water - ${lit(thirst)} * dt${bool(s.rainWaters) ? ` + (wet ? ${lit(num(s.rainFill, 20, 0, 1000))} * dt : 0)` : ''}));`,
    '    if (k.water > 0) {',
    '      k.dry = 0;',
    '      k.t += dt * rate;',
    '      if (k.stage < last && k.t >= secs[k.stage]) {',
    '        k.t -= secs[k.stage]; k.stage++; show(stages[k.stage]);',
    "        if (k.stage === last) { k.state = 'ripe'; game.send('ripe', self); }",
    '      }',
    '    } else {',
    '      k.dry += dt;',
    wither > 0 && lines(
      `      if (k.dry >= ${lit(wither)}) {`,
      `        k.state = 'withered'; show(${q(text(s.witherLook) || '🥀')});`,
      "        game.send('withered', self);",
      '      }',
    ),
    '    }',
    '  }',
    '  // 🧍 interact: near, and the key pressed',
    `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
    '  let who = null;',
    '  for (const c of users) {',
    '    if (!c || c === self || !c.alive) continue;',
    `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { who = c; break; }`,
    '  }',
    '  k.near = !!who;',
    `  if (who && game.keyPressed(${q(key)})) {`,
    "    if (k.state === 'ripe') {",
    `      k.item = ${q(item)}; k.amount = ${lit(amount)};`,
    item
      ? `      game.earn(${q(item)}, ${lit(amount)}); // 🧺 +${lit(amount)} ${flat(item)}`
      : '      // (no item named: it gives nothing)',
    "      game.send('harvested', self);",
    afterOf(s) === 'gone'
      ? '      self.destroy();'
      : lines("      k.state = 'growing'; k.stage = 0; k.t = 0; k.dry = 0; k.water = " + lit(num(s.startWater, 60, 0, 100)) + '; show(stages[0]);'),
    "    } else if (k.state === 'withered') {",
    `      k.state = 'growing'; k.stage = 0; k.t = 0; k.dry = 0; k.water = ${lit(num(s.startWater, 60, 0, 100))}; show(stages[0]); // 🌱 replanted`,
    '    } else if (k.water < 100) {',
    wvar
      ? lines(
        `      if (Number(game.vars[${q(wvar)}]) > 0) { game.vars[${q(wvar)}] = Number(game.vars[${q(wvar)}]) - 1; k.water = 100; game.send('watered', self); }`,
        `      else game.message(${q('No ' + wvar + '!')}, 1.2);`,
      )
      : "      k.water = 100; game.send('watered', self); // 💧 free",
    '    }',
    '  }',
    '}',
  );
}

export const crops: BehaviourDef = {
  id: 'crops',
  icon: '🌱',
  name: 'Crops',
  group: '🎒 Items',
  what: 'A plant that grows through stages (seed to ripe), needs water, withers if dry, and is harvested for an item.',
  words: 'crops crop plant plants grow growing farm farming seed sprout ripe harvest water watering wither garden vegetable fruit tree rain cold stage stages',
  help: [
    'Put it on a patch, seedling or tree. STAGES are emojis or frame numbers (“🌱 🌿 🌽 🌾” or “0 1 2 3”); SECONDS is how long each lasts (one number, or a list).',
    '💧 It holds water that drains over time and grows only while there is some. Rain refills it; or interact (the key, standing near) to water it from a game variable (default “water”, one a time).',
    '⏱ It grows faster in rain and slower when it is cold (🌦 weatherTempC) or, if ticked, at night. With no weather reading, normal speed.',
    '🥀 Dry for too long: it withers (interact to replant). 🧺 Ripe: interact to harvest, which adds the amount to a game variable and resets it to a seed (or removes it).',
    'It tells 📨 ripe, 📨 harvested and 📨 withered.',
  ],
  settings: [
    { key: 'stages', label: 'Stages (emoji or frames)', kind: 'text', default: '🌱 🌿 🌽 🌾', hint: 'At least two, separated by spaces: seed first, ripe last.' },
    { key: 'seconds', label: 'Seconds per stage', kind: 'text', default: '10', hint: 'One number for all, or a list: 5 10 10.' },
    { key: 'item', label: 'Harvest gives (variable)', kind: 'text', default: 'crop' },
    { key: 'amount', label: 'Amount', kind: 'number', default: 1, min: -99999, max: 99999 },
    { key: 'after', label: 'After harvest', kind: 'choice', default: 'seed', options: [['seed', '🌱 back to a seed'], ['gone', '💨 gone']] },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'key', label: 'Key', kind: 'text', default: 'E' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 12, min: 0, max: 500 },
    { key: 'waterVar', label: '💧 Watering uses (variable)', kind: 'text', default: 'water', hint: 'One a time. Blank: watering is free.' },
    { key: 'startWater', label: 'Starts with water (0-100)', kind: 'number', default: 60, min: 0, max: 100 },
    { key: 'thirst', label: 'Thirst (water lost a second)', kind: 'number', default: 2, min: 0, max: 100 },
    { key: 'rainWaters', label: '🌧 Rain waters it', kind: 'bool', default: true },
    { key: 'rainFill', label: 'Rain fills (water a second)', kind: 'number', default: 20, min: 0, max: 1000, shown: (s) => bool(s.rainWaters) },
    { key: 'rainBoost', label: '🌧 Growth in rain (×)', kind: 'number', default: 1.5, min: 0, max: 20 },
    { key: 'coldBelow', label: '🥶 Cold below (°C)', kind: 'number', default: 5, min: -100, max: 100 },
    { key: 'coldSlow', label: '🥶 Growth when cold (×)', kind: 'number', default: 0.5, min: 0, max: 1 },
    { key: 'nightSlow', label: '🌙 Slower at night', kind: 'bool', default: false },
    { key: 'nightRate', label: '🌙 Growth at night (×)', kind: 'number', default: 0.5, min: 0, max: 1, shown: (s) => bool(s.nightSlow) },
    { key: 'witherAfter', label: '🥀 Withers after dry (seconds)', kind: 'number', default: 30, min: 0, max: 36000, hint: '0: never.' },
    { key: 'witherLook', label: '🥀 Withered look', kind: 'text', default: '🥀' },
  ],
  summary: (s) => [
    `${stagesOf(s).join('')}`,
    `${secondsOf(s).reduce((a, b) => a + b, 0)}s to ripe`,
    text(s.item) ? `🧺 +${lit(num(s.amount, 1))} ${text(s.item)}` : '',
    bool(s.nightSlow) ? '🌙 slow at night' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!text(s.item) ? '🌱 Name the variable it gives when harvested, or it gives nothing.' : null),
  events: (s) => [
    event('create', [code(`// 🌱 Crops: what it keeps\nself.vars._crop = { stage: 0, t: 0, water: ${lit(num(s.startWater, 60, 0, 100))}, dry: 0, state: 'growing', near: false, item: '', amount: 0, rate: 1, shown: false };`)]),
    event('stepEnd', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'ripe', icon: '🌾', label: 'When ripe', help: 'It finished growing.', make: () => messageEvent('ripe', '🌱 Crops sends "ripe" when it is fully grown. Your blocks go under this line.') },
    { key: 'harvested', icon: '🧺', label: 'When harvested', help: 'It was harvested.', make: () => messageEvent('harvested', '🌱 Crops sends "harvested" (_crop.item, _crop.amount). Your blocks go under this line.') },
    { key: 'withered', icon: '🥀', label: 'When withered', help: 'It dried out and withered.', make: () => messageEvent('withered', '🌱 Crops sends "withered" when it dies of thirst. Your blocks go under this line.') },
  ],
};
