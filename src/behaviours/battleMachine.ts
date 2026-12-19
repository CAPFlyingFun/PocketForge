// behaviours/battleMachine.ts
// ------------------------------------------------------------
// 🤖 BATTLE MACHINE + 🏟 ARENA (Craft Clash, CATS: Crash Arena). A machine is built from PARTS ("wheels:2, saw:2, armor:1")
// and fights by itself: it drives at the nearest foe, saws and spikes hurt what they touch, heavy machines shove light
// ones, armour soaks damage. With "Digs into" set, its saws chew the ground of a 🪏 diggable world as it drives.
// 🏟 Arena: counts the two sides, says VICTORY / DEFEAT, pays a reward and starts again on a tap.
// Parts: wheels (speed), saw (damage, digs), spikes (damage when rammed), hammer (big hit, slow), armor (hp, heavy),
// engine (speed, a little hp), shield (less damage taken), body (hp).
// 📨 Sends "machine destroyed" (game.vars.lastDestroyed = its name), "arena won" / "arena lost".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

export const PART_ICONS: Record<string, string> = { wheels: '⚙️', saw: '🪚', spikes: '📌', hammer: '🔨', armor: '🛡', engine: '🔧', shield: '🔰', body: '📦' };
const foeOf = (s: Settings) => text(s.foe) || 'Enemy';

/** "wheels:2, saw:1" -> { wheels: 2, saw: 1 } (an unknown word is ignored, a bare word is 1). */
export function parseParts(v: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of v.split(',')) {
    const [k, n] = part.split(':').map((x) => x.trim().toLowerCase());
    if (k && k in PART_ICONS) out[k] = Math.max(0, Math.min(12, Math.round(Number(n ?? 1) || (n === undefined ? 1 : 0))));
  }
  return out;
}

function createCode(s: Settings): string {
  return lines(
    '// 🤖 Battle machine: its stats come from its parts',
    bool(s.fromBuilder)
      ? `const P = Object.assign({}, (game.vars.builtParts && Object.keys(game.vars.builtParts).length) ? game.vars.builtParts : ${JSON.stringify(parseParts(text(s.parts)))}); const g = (k) => P[k] || 0;`
      : `const P = ${JSON.stringify(parseParts(text(s.parts)))}; const g = (k) => P[k] || 0;`,
    `const LV = ${text(s.levelStat) ? `Math.max(1, game.total(${q(text(s.levelStat))}))` : '1'};`,
    'const weight = 4 + g("body") * 2 + g("armor") * 3 + g("engine") * 2 + g("wheels") + g("saw") * 2 + g("spikes") + g("hammer") * 4 + g("shield");',
    'const m = {',
    '  parts: P, weight,',
    `  hpMax: (${lit(num(s.baseHp, 40, 1, 100000))} + g("body") * 10 + g("armor") * 18 + g("engine") * 4) * (1 + (LV - 1) * 0.1),`,
    `  speed: Math.max(14, (${lit(num(s.baseSpeed, 40, 1, 1000))} + g("wheels") * 16 + g("engine") * 10 - weight * 1.5)),`,
    '  dmg: (g("saw") * 5 + g("spikes") * 3 + g("hammer") * 12 + 2) * (1 + (LV - 1) * 0.1),',
    '  soak: 1 / (1 + g("shield") * 0.25 + g("armor") * 0.1),',
    '  hit: 0, flash: 0, dig: 0, hitRate: g("hammer") ? 0.9 : 0.35,',
    '};',
    'm.hp = m.hpMax; self.vars._m = m; self.vars.hp = m.hp; self.vars.hpMax = m.hpMax;',
  );
}

function stepCode(s: Settings): string {
  const world = text(s.digInto);
  return lines(
    '// 🤖 Battle machine: drive at the nearest foe, bite, shove, dig',
    'const m = self.vars._m; if (!m) return;',
    "if (game.vars.arenaOver || game.vars.arenaWait) return;",
    'm.hit = Math.max(0, m.hit - game.dt); m.flash = Math.max(0, m.flash - game.dt);',
    `const foes = game.all(${q(foeOf(s))}).filter((o) => o.vars._m && o.vars._m.hp > 0);`,
    'let tgt = null, best = 1e9;',
    'for (const o of foes) { const d = Math.hypot(o.cx - self.cx, o.cy - self.cy); if (d < best) { best = d; tgt = o; } }',
    'if (tgt) {',
    '  const dx = tgt.cx - self.cx, dy = tgt.cy - self.cy, d = Math.max(1, Math.hypot(dx, dy));',
    `  const sp = m.speed * (${bool(s.slow) ? '0.6' : '1'});`,
    '  self.vars.facing = dx >= 0 ? 1 : -1;',
    '  // a wobble so two machines do not just freeze head on',
    '  const wob = Math.sin(game.time * 3 + self.id) * 0.35;',
    '  self.x += (dx / d + wob * dy / d) * sp * game.dt; self.y += (dy / d - wob * dx / d) * sp * game.dt;',
    '  if (self.touches(tgt) && m.hit <= 0) {',
    '    m.hit = m.hitRate; const t = tgt.vars._m;',
    '    const dmg = m.dmg * (0.8 + Math.random() * 0.4) * t.soak + (t.parts.spikes ? t.dmg * 0.25 : 0);',
    '    t.hp -= dmg; t.flash = 0.18; tgt.vars.hp = Math.max(0, t.hp);',
    '    // heavier machines shove lighter ones further',
    '    const push = 10 + 26 * (m.weight / (m.weight + t.weight));',
    '    tgt.x += dx / d * push; tgt.y += dy / d * push; self.x -= dx / d * push * 0.3; self.y -= dy / d * push * 0.3;',
    '    game.pop("-" + Math.round(dmg), tgt.cx, tgt.y, "#ffd34d");',
    '    if (t.hp <= 0) { game.vars.lastDestroyed = tgt.name; tgt.burst && tgt.burst(); game.send("machine destroyed"); tgt.destroy(); }',
    '  }',
    '}',
    world ? lines(
      `// 🪏 the saws chew the ground ahead of it`,
      'm.dig -= game.dt;',
      `if (m.parts.saw && m.dig <= 0) { m.dig = ${lit(num(s.digEvery, 0.25, 0.05, 5))}; const w = game.all(${q(world)})[0]; if (w && w.vars.dig) { const fx = self.cx + (self.vars.facing || 1) * self.w * 0.6; w.vars.dig(fx, self.cy); m.chunks = m.chunks || []; for (let i = 0; i < 4; i++) m.chunks.push({ x: fx, y: self.cy, vx: (Math.random() - 0.3 * (self.vars.facing || 1)) * 90, vy: -60 - Math.random() * 90, life: 0.7 + Math.random() * 0.4, c: Math.random() < 0.25 ? "#5fae3a" : (Math.random() < 0.5 ? "#7a5230" : "#9a6b3c"), s: 2 + Math.random() * 3 }); if (m.parts.saw > 1) w.vars.dig(fx, self.cy + self.h * 0.4); } }`,
    ) : '',
    world ? lines(
      'if (m.chunks) { for (const k of m.chunks) { k.life -= game.dt; k.vy += 420 * game.dt; k.x += k.vx * game.dt; k.y += k.vy * game.dt; } m.chunks = m.chunks.filter((k) => k.life > 0); }',
    ) : '',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// 🤖 Battle machine: the parts drawn on it, a damage flash, its health bar',
    'const m = self.vars._m; if (!m) return;',
    `const ICON = ${JSON.stringify(PART_ICONS)}, f = self.vars.facing || 1;`,
    'const z = Math.max(10, self.h * 0.45);',
    `${text(s.digInto) ? 'if (self.emoji) draw.text(self.emoji, self.cx, self.cy, { size: self.h * 0.85, align: "center", valign: "middle" });' : ''}`,
    'if (m.chunks) for (const k of m.chunks) { draw.alpha = Math.min(1, k.life * 2); draw.rect(k.x, k.y, k.s, k.s, k.c, true); } draw.alpha = 1;',
    'if (m.parts.saw) draw.text(ICON.saw, self.cx + f * self.w * 0.55, self.cy, { size: z, align: "center", valign: "middle" });',
    'if (m.parts.hammer) draw.text(ICON.hammer, self.cx + f * self.w * 0.45, self.y, { size: z, align: "center", valign: "middle" });',
    'if (m.parts.spikes) draw.text(ICON.spikes, self.cx - f * self.w * 0.55, self.cy, { size: z * 0.8, align: "center", valign: "middle" });',
    'if (m.parts.wheels) { draw.text(ICON.wheels, self.x + self.w * 0.2, self.y + self.h, { size: z, align: "center", valign: "middle" }); draw.text(ICON.wheels, self.x + self.w * 0.8, self.y + self.h, { size: z, align: "center", valign: "middle" }); }',
    'if (m.parts.shield) draw.text(ICON.shield, self.cx, self.y - 2, { size: z * 0.7, align: "center", valign: "middle" });',
    'if (m.flash > 0) { draw.alpha = 0.5; draw.rect(self.x, self.y, self.w, self.h, "#ff3b3b", true); draw.alpha = 1; }',
    'const bw = Math.max(30, self.w), fr = Math.max(0, m.hp) / m.hpMax;',
    'draw.rect(self.cx - bw / 2, self.y - 14, bw, 5, "#00000099", true); draw.rect(self.cx - bw / 2, self.y - 14, bw * fr, 5, fr > 0.5 ? "#5ee86a" : fr > 0.25 ? "#ffd34d" : "#ff4d4d", true);',
  );
}

export const battleMachine: BehaviourDef = {
  id: 'battleMachine',
  icon: '🤖',
  name: 'Battle machine',
  group: '🤖 Machine battles',
  what: 'A machine built from parts (wheels, saws, spikes, armour…) that drives at its foes and fights by itself; its saws can dig the ground.',
  words: 'machine battle bot robot vehicle craft clash cats crash arena saw wheels spikes armor hammer auto fight build parts dig',
  help: [
    'Type its PARTS as “name:how many”: wheels (speed), saw (damage, digs), spikes (hurt what rams you), hammer (huge slow hits), armor (health, weight), engine (speed), shield (less damage), body (health). More parts weigh more: a heavy machine shoves a light one.',
    'It drives at the nearest copy of the foe node and bites on touch. Give “Level from” a game stat (📈) and Training makes every machine you own stronger. Set “Digs into” to a 🪏 diggable world and its saws eat the ground as it drives.',
    'Needs the other side to have this behaviour too (the enemy machine has its own parts and its foe is your node). The 🏟 Arena node says who won.',
  ],
  settings: [
    { key: 'foe', label: 'Fights the node', kind: 'object', default: 'Enemy' },
    { key: 'parts', label: 'Parts (name:count, …)', kind: 'text', default: 'wheels:2, saw:2, armor:1', hint: 'wheels saw spikes hammer armor engine shield body' },
    { key: 'fromBuilder', label: 'Use the machine built in the 🧰 builder', kind: 'bool', default: false },
    { key: 'levelStat', label: 'Level from the stat', kind: 'text', default: '', blank: 'none' },
    { key: 'baseHp', label: 'Base health', kind: 'number', default: 40, min: 1, max: 100000 },
    { key: 'baseSpeed', label: 'Base speed', kind: 'number', default: 40, min: 1, max: 1000 },
    { key: 'slow', label: 'Handicap (drives slower)', kind: 'bool', default: false },
    { key: 'digInto', label: 'Digs into (diggable world node)', kind: 'object', default: '', blank: 'nothing' },
    { key: 'digEvery', label: 'Dig every (s)', kind: 'number', default: 0.25, min: 0.05, max: 5, shown: (s) => !!text(s.digInto) },
  ],
  summary: (s) => Object.entries(parseParts(text(s.parts))).map(([k, n]) => `${PART_ICONS[k]}${n}`).join(' ') + ` vs ${foeOf(s)}`,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'destroyed', icon: '💥', label: 'When a machine is destroyed', help: 'game.vars.lastDestroyed is its name.', make: () => messageEvent('machine destroyed', '🤖 Battle machine sends "machine destroyed" to everyone (game.vars.lastDestroyed). Your blocks go under this line.') },
  ],
};

// ------------------------------------------------------------
// 🏟 ARENA
// ------------------------------------------------------------
export const arenaBattle: BehaviourDef = {
  id: 'arenaBattle',
  icon: '🏟',
  name: 'Arena',
  group: '🤖 Machine battles',
  what: 'Watches a fight between two sides of 🤖 machines: a countdown, VICTORY or DEFEAT, a reward, and a tap to go again.',
  words: 'arena battle fight machines victory defeat win lose round reward countdown rematch',
  help: [
    'Put it on any node. It counts the machines of your side and the foe side. When one side has none left it shows VICTORY (or DEFEAT), pays the reward and, on a tap, restarts the room (or goes to a room).',
    'Machines wait for the countdown, so build and look first. It sends 📨 “arena won” or “arena lost”.',
  ],
  settings: [
    { key: 'mine', label: 'Your machines (node)', kind: 'object', default: 'Player' },
    { key: 'foe', label: 'Their machines (node)', kind: 'object', default: 'Enemy' },
    { key: 'countdown', label: 'Countdown (s)', kind: 'number', default: 3, min: 0, max: 20 },
    { key: 'reward', label: 'Reward for a win', kind: 'number', default: 100, min: 0, max: 1000000 },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'gold' },
    { key: 'then', label: 'After the result, go to room', kind: 'text', default: '', blank: 'fight again' },
  ],
  summary: (s) => `${text(s.mine) || 'Player'} vs ${foeOf(s)}`,
  events: (s) => [
    event('create', [code('self.vars._arena = { t: ' + lit(num(s.countdown, 3, 0, 20)) + ' + 0.5, over: 0, down: true, paid: false };\ngame.vars.arenaWait = true; game.vars.arenaOver = false;')]),
    event('step', [code(lines(
      '// 🏟 Arena',
      'const A = self.vars._arena; if (!A) return;',
      `const mine = game.all(${q(text(s.mine) || 'Player')}).length, foe = game.all(${q(foeOf(s))}).length;`,
      'if (A.t > 0) { A.t -= game.dt; if (A.t <= 0) game.vars.arenaWait = false; }',
      'else if (!A.over && (mine === 0 || foe === 0)) {',
      '  A.over = mine > 0 ? 1 : -1; A.t2 = 0.7; game.vars.arenaOver = true;',
      `  if (A.over > 0 && !A.paid) { A.paid = true; game.earn(${q(text(s.currency) || 'gold')}, ${lit(num(s.reward, 100, 0, 1000000))}); }`,
      '  game.send(A.over > 0 ? "arena won" : "arena lost");',
      '} else if (A.over) {',
      '  A.t2 -= game.dt; const d = game.pointer.down;',
      '  if (A.t2 <= 0 && d && !A.down) {',
      text(s.then) ? `    game.gotoRoom(${q(text(s.then))});` : '    game.vars.arenaOver = false; game.vars.arenaWait = false; game.restartRoom();',
      '  }',
      '  A.down = d;',
      '}',
      'if (!A.over) A.down = game.pointer.down;',
    ))]),
    event('drawGui', [code(lines(
      'const A = self.vars._arena; if (!A) return;',
      'const W = game.width, H = game.height;',
      "if (A.t > 0 && A.t < " + lit(num(s.countdown, 3, 0, 20)) + " + 0.5) draw.text(A.t > 0.5 ? String(Math.ceil(A.t - 0.5)) : 'FIGHT!', W / 2, H * 0.3, { size: 64, colour: '#ffd34d', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 6 });",
      "if (A.over) { draw.text(A.over > 0 ? '🏆 VICTORY!' : '💀 DEFEAT', W / 2, H * 0.38, { size: 54, colour: A.over > 0 ? '#5ee86a' : '#ff5a5a', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 6 });",
      "  if (A.over > 0) draw.text('+" + (num(s.reward, 100, 0, 1000000)) + " " + (text(s.currency) || 'gold') + "', W / 2, H * 0.38 + 52, { size: 22, colour: '#ffd34d', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 4 });",
      "  draw.text('tap to continue', W / 2, H * 0.38 + 86, { size: 15, colour: '#dddddd', align: 'center', valign: 'middle', font: 'rounded' }); }",
    ))]),
  ],
  optional: [
    { key: 'won', icon: '🏆', label: 'When you win', help: 'A fanfare.', make: () => messageEvent('arena won', '🏟 Arena sends "arena won" to everyone. Your blocks go under this line.') },
    { key: 'lost', icon: '💀', label: 'When you lose', help: 'Try again.', make: () => messageEvent('arena lost', '🏟 Arena sends "arena lost" to everyone. Your blocks go under this line.') },
  ],
};
