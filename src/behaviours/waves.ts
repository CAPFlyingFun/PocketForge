// behaviours/waves.ts
// ------------------------------------------------------------
// 🌊 WAVES: survival and tower-defence waves. It brings waves of a node, one after another: wave n has base + growth × (n - 1)
// of them, made one by one over a few seconds where it stands (or just outside the screen's edges), then waits for the
// last to be gone, counts down an intermission (drawn on the screen) and starts the next. Each enemy can follow a path (a
// game variable that holds a list of points: [{ x: 100, y: 40 }, …]) and/or walk toward a target node, and when it gets
// there it is a "leak": it's gone, 📨 "leaked" goes to the waves node, and a lives variable can go down.
// (🎲 Spawner makes copies forever; 🏰 Wave director is the Battle Bag's; ⚔️ Battle waves are the turn battle's.)
//
// What it keeps about a copy: self.vars._waves (the wave it is on, how many are still to come, its clock, the enemies it made).
// What it sets (game variables): wave (the wave now), enemiesLeft (still to come + alive).
// 📨 It sends (to everyone): "wave started", "wave cleared", "all waves cleared"; to itself "leaked".
// The events it makes:
//   🔁 Every frame      its clock, the wave, the enemies' walking
//   🖼 Draw (screen)    "Wave 3 starts in 4" / "Wave 3 · 5 left"
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const WHERE: Record<string, string> = {
  here: '📍 at itself', edges: '🔲 along any edge', top: '⬆ along the top', bottom: '⬇ along the bottom', left: '⬅ along the left', right: '➡ along the right',
};
const whatOf = (s: Settings) => text(s.what);
const whereOf = (s: Settings) => (WHERE[text(s.where)] ? text(s.where) : 'here');
const baseOf = (s: Settings) => Math.round(num(s.base, 5, 1, 500));
const growthOf = (s: Settings) => num(s.growth, 2, 0, 100);
const gapOf = (s: Settings) => num(s.gap, 0.6, 0, 60);
const firstOf = (s: Settings) => num(s.first, 5, 0, 600);
const pauseOf = (s: Settings) => num(s.pause, 8, 0, 600);
const totalOf = (s: Settings) => Math.round(num(s.total, 0, 0, 1000));
const speedOf = (s: Settings) => num(s.speed, 60, 0, 2000);
const reachOf = (s: Settings) => num(s.reach, 24, 0, 2000);
const leakOf = (s: Settings) => num(s.leak, 1, 0, 1000);
const hudOf = (s: Settings) => (s.hud === undefined ? true : bool(s.hud));
const pathOf = (s: Settings) => text(s.path);
const targetOf = (s: Settings) => text(s.target);
const hpVarOf = (s: Settings) => (/^[A-Za-z_$][\w$]*$/.test(text(s.hpVar)) ? text(s.hpVar) : 'hp');
const hpGrowOf = (s: Settings) => num(s.hpGrow, 1, 0.1, 10);
const bossEveryOf = (s: Settings) => Math.round(num(s.bossEvery, 0, 0, 1000));
const bossScaleOf = (s: Settings) => num(s.bossScale, 5, 1, 1000);

/** Where the enemy just made goes (o: it; v: the screen's rectangle). */
function placeCode(where: string): string {
  const along = {
    top: 'o.x = v.x + Math.random() * Math.max(0, v.w - o.w); o.y = v.y - o.h;',
    bottom: 'o.x = v.x + Math.random() * Math.max(0, v.w - o.w); o.y = v.y + v.h;',
    left: 'o.x = v.x - o.w; o.y = v.y + Math.random() * Math.max(0, v.h - o.h);',
    right: 'o.x = v.x + v.w; o.y = v.y + Math.random() * Math.max(0, v.h - o.h);',
  } as Record<string, string>;
  if (where === 'edges') {
    return lines('// just outside one edge, picked at random', `const e = ['top', 'bottom', 'left', 'right'][Math.floor(Math.random() * 4)];`,
      `if (e === 'top') { ${along.top} } else if (e === 'bottom') { ${along.bottom} } else if (e === 'left') { ${along.left} } else { ${along.right} }`);
  }
  if (along[where]) return lines('// just outside that edge, at a random place along it', along[where]);
  return lines('// its middle on this node’s middle', 'o.x = self.x + (self.w - o.w) / 2;', 'o.y = self.y + (self.h - o.h) / 2;');
}

function stepCode(s: Settings): string {
  const what = whatOf(s), base = baseOf(s), growth = growthOf(s), gap = gapOf(s), total = totalOf(s);
  const path = pathOf(s), target = targetOf(s), sp = speedOf(s), reach = reachOf(s), leak = leakOf(s), leakVar = text(s.leakVar);
  const walks = !!(path || target);
  return lines(
    `// 🌊 Waves: wave n is ${base} + ${lit(growth)} × (n - 1) of the ${what}, one every ${lit(gap)} s; ${lit(pauseOf(s))} s between waves${total ? `, ${total} waves` : ''}`,
    `const W = self.vars._waves || (self.vars._waves = { n: 0, todo: 0, t: ${lit(firstOf(s))}, mode: 'pause', mine: [] });`,
    'W.mine = W.mine.filter((e) => e.alive);',
    walks && lines(
      '// the enemies walk: along the path\'s points, then toward the target',
      `const pts = ${path ? `game.vars[${q(path)}] || self.vars[${q(path)}]` : 'null'};`,
      `const goals = ${target ? `game.all(${q(target)})` : '[]'};`,
      'for (const e of W.mine) {',
      indent(lines(
        'const k = e.vars._wv || (e.vars._wv = { i: 0 });',
        'let gx = null, gy = null, last = false;',
        'if (Array.isArray(pts) && k.i < pts.length) { gx = Number(pts[k.i].x); gy = Number(pts[k.i].y); }',
        'else if (goals.length) {',
        '  let bd = Infinity;',
        '  for (const g of goals) { const d = Math.hypot(g.cx - e.cx, g.cy - e.cy); if (d < bd) { bd = d; gx = g.cx; gy = g.cy; } }',
        '  last = true;',
        '} else last = Array.isArray(pts);',
        'if (gx === null) {',
        '  if (last) { e.hspeed = 0; e.vspeed = 0; e.destroy(); game.send(\'leaked\', self); ' + (leakVar ? `game.vars[${q(leakVar)}] = (Number(game.vars[${q(leakVar)}]) || 0) - ${lit(leak)};` : '') + ' }',
        '  continue;',
        '}',
        'const dx = gx - e.cx, dy = gy - e.cy, d = Math.hypot(dx, dy);',
        `const near = last ? ${lit(reach)} : Math.max(4, ${lit(sp)} / 60 * 1.5);`,
        'if (d <= near) {',
        '  if (!last) { k.i++; continue; }',
        '  const hit = goals.find((g) => Math.hypot(g.cx - e.cx, g.cy - e.cy) <= near + 1);',
        '  if (hit && hit.vars._health) game.send(\'attack\', hit);',
        '  e.hspeed = 0; e.vspeed = 0; e.destroy();',
        '  game.send(\'leaked\', self);',
        leakVar ? `  game.vars[${q(leakVar)}] = (Number(game.vars[${q(leakVar)}]) || 0) - ${lit(leak)};` : '',
        '  continue;',
        '}',
        `e.hspeed = dx / d * ${lit(sp)} / 60; e.vspeed = dy / d * ${lit(sp)} / 60;`,
      )),
      '}',
      'W.mine = W.mine.filter((e) => e.alive);',
    ),
    "if (W.mode === 'pause') {",
    '  W.t -= game.dt;',
    '  if (W.t <= 0) {',
    `    W.n++; W.mode = 'wave'; W.t = 0;`,
    `    W.todo = Math.round(${lit(base)} + ${lit(growth)} * (W.n - 1));`,
    '    game.vars.wave = W.n;',
    '    game.vars.enemiesLeft = W.todo;',
    "    game.send('wave started');",
    '  }',
    "} else if (W.mode === 'wave') {",
    '  W.t -= game.dt;',
    '  let made = 0;',
    '  while (W.todo > 0 && W.t <= 0 && made++ < 50) {',
    indent(lines(
      '// the screen as it\'s seen now',
      'const v = { x: game.camera.x, y: game.camera.y, w: game.camera.width, h: game.camera.height };',
      `const o = game.spawn(${q(what)}, self.x, self.y);`,
      'if (o) {',
      indent(placeCode(whereOf(s))),
      hpGrowOf(s) !== 1 || bossEveryOf(s) ? lines(
        '  // tougher each wave; every so often the last of the wave is a boss (bigger, with more hp)',
        `  const hpv = ${q(hpVarOf(s))};`,
        `  let m = Math.pow(${lit(hpGrowOf(s))}, W.n - 1);`,
        bossEveryOf(s) ? `  const boss = W.todo === 1 && W.n % ${bossEveryOf(s)} === 0;` : '  const boss = false;',
        `  if (boss) { m *= ${lit(bossScaleOf(s))}; o.w *= 1.6; o.h *= 1.6; game.vars.boss = true; }`,
        '  if (typeof o.vars[hpv] === \'number\') { o.vars[hpv] = Math.max(1, Math.round(o.vars[hpv] * m)); if (typeof o.vars[hpv + \'Max\'] === \'number\') o.vars[hpv + \'Max\'] = o.vars[hpv]; }',
      ) : '',
      '  W.mine.push(o);',
      '}',
      'W.todo--;',
      `W.t += ${lit(gap)};`,
    ), '  '),
    '  }',
    '  if (W.t < 0) W.t = 0;',
    '  game.vars.enemiesLeft = W.todo + W.mine.length;',
    '  if (W.todo <= 0 && W.mine.length === 0) {',
    "    game.send('wave cleared');",
    total ? `    if (W.n >= ${total}) {` : '    if (false) {',
    "      W.mode = 'done';",
    "      game.send('all waves cleared');",
    bool(s.win) ? "      game.win('All waves cleared! 🏆');" : '',
    '    } else {',
    `      W.mode = 'pause'; W.t = ${lit(pauseOf(s))};`,
    '    }',
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const total = totalOf(s);
  return lines(
    '// 🌊 Waves: the intermission countdown and the wave now, drawn on the screen',
    'const W = self.vars._waves;',
    'if (W && W.mode !== \'done\') {',
    "  const line = W.mode === 'pause'",
    `    ? '🌊 Wave ' + (W.n + 1)${total ? ` + ' of ${total}'` : ''} + ' in ' + Math.ceil(Math.max(0, W.t))`,
    `    : '🌊 Wave ' + W.n${total ? ` + ' of ${total}'` : ''} + ' · ' + (W.todo + W.mine.length) + ' left';`,
    "  draw.text(line, game.width / 2, 24, { size: 20, colour: '#ffffff', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 4 });",
    '}',
  );
}

export const waves: BehaviourDef = {
  id: 'waves',
  icon: '🌊',
  name: 'Waves (survival)',
  group: '🏃 Moving',
  what: 'Waves of enemies, each bigger than the last: made one by one, walking a path or toward a target, with an intermission countdown on the screen and a score of the wave.',
  words: 'wave waves survival tower defence defense td horde enemies enemy intermission countdown next wave path walk target base leak lives round rounds spawn endless',
  help: [
    'It makes waves of the node you pick. The first wave has Base enemies and each wave after has Growth more. They come one by one, a few seconds apart, from where it stands or just outside the screen’s edges.',
    'When the last enemy of a wave is gone (killed, or it got there) a countdown runs (drawn at the top of the screen) and the next wave starts. Stops after so many waves, or goes on for ever (0).',
    'To make them walk: a Path is the name of a game variable that holds a list of points ([{ x: 100, y: 40 }, …]), and a Target is a node they walk toward. They follow the path first, then the target. Getting there is a “leak”: it’s gone and a lives variable can go down.',
    'It keeps the game variables wave and enemiesLeft, and sends 📨 “wave started”, “wave cleared” and “all waves cleared” to everyone.',
  ],
  settings: [
    { key: 'what', label: 'Enemy', kind: 'object', default: '', blank: '(pick a node)' },
    { key: 'base', label: 'Wave 1 has this many', kind: 'number', default: 5, min: 1, max: 500 },
    { key: 'growth', label: 'Each wave adds', kind: 'number', default: 2, min: 0, max: 100 },
    { key: 'gap', label: 'Seconds between enemies', kind: 'number', default: 0.6, min: 0, max: 60 },
    { key: 'first', label: 'Waits before wave 1 (s)', kind: 'number', default: 5, min: 0, max: 600 },
    { key: 'pause', label: 'Intermission between waves (s)', kind: 'number', default: 8, min: 0, max: 600 },
    { key: 'total', label: 'Number of waves', kind: 'number', default: 0, min: 0, max: 1000, hint: '0: they never stop.' },
    { key: 'win', label: 'Win the game after the last wave', kind: 'bool', default: false, shown: (s) => totalOf(s) > 0 },
    { key: 'hpGrow', label: 'Each wave their hp ×', kind: 'number', default: 1, min: 0.1, max: 10, hint: '1: no change. 1.15 makes wave 5 about 1.75× tougher than wave 1.' },
    { key: 'hpVar', label: 'Their hp variable', kind: 'text', default: 'hp', shown: (s) => hpGrowOf(s) !== 1 || bossEveryOf(s) > 0 },
    { key: 'bossEvery', label: 'A boss closes every … waves', kind: 'number', default: 0, min: 0, max: 1000, hint: '0: no bosses. The last enemy of that wave is bigger and has more hp.' },
    { key: 'bossScale', label: 'A boss has this × the hp', kind: 'number', default: 5, min: 1, max: 1000, shown: (s) => bossEveryOf(s) > 0 },
    { key: 'where', label: 'They start', kind: 'choice', default: 'here', options: Object.entries(WHERE) },
    { key: 'path', label: 'Path (game variable with a list of points)', kind: 'text', default: '', blank: 'none' },
    { key: 'target', label: 'Walk toward (node)', kind: 'object', default: '', blank: '(none)' },
    { key: 'speed', label: 'Walking speed (px a second)', kind: 'number', default: 60, min: 0, max: 2000, shown: (s) => !!(pathOf(s) || targetOf(s)) },
    { key: 'reach', label: 'Gets there within (px)', kind: 'number', default: 24, min: 0, max: 2000, shown: (s) => !!targetOf(s) },
    { key: 'leakVar', label: 'Lives variable that goes down on a leak', kind: 'text', default: '', blank: 'none', shown: (s) => !!(pathOf(s) || targetOf(s)) },
    { key: 'leak', label: 'A leak costs', kind: 'number', default: 1, min: 0, max: 1000, shown: (s) => !!text(s.leakVar) && !!(pathOf(s) || targetOf(s)) },
    { key: 'hud', label: 'Draw the wave and countdown on the screen', kind: 'bool', default: true },
  ],
  summary: (s) => [
    `${whatOf(s) || 'nothing yet'} waves of ${baseOf(s)}${growthOf(s) ? ` +${lit(growthOf(s))}` : ''}`,
    `${lit(pauseOf(s))} s between`,
    totalOf(s) ? `${totalOf(s)} waves` : 'endless',
    pathOf(s) ? `path ${pathOf(s)}` : '', targetOf(s) ? `to ${targetOf(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) => !whatOf(s) ? 'Pick the node it brings (Enemy).' : whatOf(s) === obj.name ? 'It brings copies of itself: each one would bring waves too. Put it on another node.' : null,
  events: (s) => [
    event('step', [code(whatOf(s) ? stepCode(s) : '// 🌊 Waves: nothing yet — pick the node it brings (Enemy)')]),
    ...(hudOf(s) && whatOf(s) ? [event('drawGui', [code(drawCode(s))])] : []),
  ],
  optional: [
    { key: 'started', icon: '🌊', label: 'When a wave starts', help: 'A new wave begins: a horn, a banner.', make: () => messageEvent('wave started', '🌊 Waves sends "wave started" to everyone as each wave begins (the game variable wave is its number).\nYour blocks go under this line.') },
    { key: 'cleared', icon: '✅', label: 'When a wave is cleared', help: 'The last enemy of a wave is gone: a reward.', make: () => messageEvent('wave cleared', '🌊 Waves sends "wave cleared" to everyone when a wave\'s last enemy is gone.\nYour blocks go under this line.') },
    { key: 'all', icon: '🏆', label: 'When all waves are cleared', help: 'The last wave is cleared.', shown: (s) => totalOf(s) > 0, make: () => messageEvent('all waves cleared', '🌊 Waves sends "all waves cleared" to everyone once the last wave is cleared.\nYour blocks go under this line.') },
    { key: 'leaked', icon: '💨', label: 'When an enemy gets through', help: 'One reached its target or the end of its path.', shown: (s) => !!(pathOf(s) || targetOf(s)), make: () => messageEvent('leaked', '🌊 Waves sends "leaked" to this copy when an enemy gets to its target or the end of its path.\nYour blocks go under this line.') },
  ],
};
