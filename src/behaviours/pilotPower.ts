// behaviours/pilotPower.ts
// ------------------------------------------------------------
// 🧑‍✈️ PILOT POWER (Craft Clash pilots): a special move that charges as the fight goes and is fired by a button or a
// message. DRONE STRIKE: drones fly over and hit every foe a few times. ORBITAL LASER: a beam sweeps the field and burns
// every foe on its line. HEAL PULSE: your machines mend. It works on 🤖 machines (their health is self.vars._m.hp).
// Put it on any node (the button, or an invisible one). Send it 📨 "fire power" (a button's "When pressed" can send it).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const KINDS = ['drone strike', 'orbital laser', 'heal pulse'];
const kindOf = (s: Settings) => (KINDS.includes(text(s.power)) ? text(s.power) : 'drone strike');

export const pilotPower: BehaviourDef = {
  id: 'pilotPower',
  icon: '🧑‍✈️',
  name: 'Pilot power',
  group: '🤖 Machine battles',
  what: 'A special move that charges during the fight and fires on a message: drone strike, orbital laser or heal pulse.',
  words: 'pilot power ultimate special ability drone strike orbital laser heal pulse charge meter craft clash',
  help: [
    'It charges over time. When the meter is full, send it 📨 "fire power" (a button’s When pressed) and the power goes off: 🚁 drones hit every foe machine several times, 🛰 a laser beam sweeps across and burns everything on its line, 💚 a pulse heals your machines.',
    'The meter is drawn at the bottom of the screen. game.vars.powerReady is true when it is full.',
  ],
  settings: [
    { key: 'power', label: 'Power', kind: 'choice', default: 'drone strike', options: KINDS.map((k) => [k, k] as [string, string]) },
    { key: 'fromCards', label: 'Use the card picked in 🎴 Pilot cards', kind: 'bool', default: false },
    { key: 'mine', label: 'Your machines (node)', kind: 'object', default: 'Player' },
    { key: 'foe', label: 'Their machines (node)', kind: 'object', default: 'Enemy' },
    { key: 'charge', label: 'Seconds to charge', kind: 'number', default: 12, min: 1, max: 600 },
    { key: 'damage', label: 'Damage (a hit)', kind: 'number', default: 14, min: 0, max: 100000 },
    { key: 'hits', label: 'Hits (drones)', kind: 'number', default: 3, min: 1, max: 20, shown: (s) => kindOf(s) === 'drone strike' },
    { key: 'meter', label: 'Draw the meter', kind: 'bool', default: true },
  ],
  summary: (s) => `${kindOf(s)} every ${lit(num(s.charge, 12))} s`,
  events: (s) => {
    const kind = kindOf(s), K = bool(s.fromCards) ? `(game.vars.pilotPower || ${JSON.stringify(kind)})` : JSON.stringify(kind), mine = q(text(s.mine) || 'Player'), foe = q(text(s.foe) || 'Enemy');
    return [
      event('create', [code('self.vars._pp = { c: 0, fx: null };')]),
      event('step', [code(lines(
        '// 🧑‍✈️ Pilot power: charge, and play the effect that is on',
        'const P = self.vars._pp; if (!P) return;',
        'if (!game.vars.arenaWait && !game.vars.arenaOver) P.c = Math.min(1, P.c + game.dt / ' + lit(num(s.charge, 12, 1, 600)) + ');',
        'game.vars.powerReady = P.c >= 1;',
        `const foes = () => game.all(${foe}).filter((o) => o.vars._m && o.vars._m.hp > 0);`,
        'const hurt = (o, d) => { const t = o.vars._m; t.hp -= d; t.flash = 0.2; o.vars.hp = Math.max(0, t.hp); game.pop("-" + Math.round(d), o.cx, o.y, "#ff9f43"); if (t.hp <= 0) { game.vars.lastDestroyed = o.name; o.burst && o.burst(); game.send("machine destroyed"); o.destroy(); } };',
        'const F = P.fx;',
        'if (F) {',
        '  F.t += game.dt;',
        `const K = ${K};`,
        `if (K === "drone strike") { const every = 0.45; while (F.t >= F.n * every && F.n < ${Math.round(num(s.hits, 3, 1, 20))}) { F.n++; for (const o of foes()) hurt(o, ${lit(num(s.damage, 14, 0, 100000))}); } if (F.n >= ${Math.round(num(s.hits, 3, 1, 20))} && F.t > F.n * every + 0.3) P.fx = null; }`,
        `else if (K === "orbital laser") { F.x = F.x0 + (F.t / 2.4) * (F.x1 - F.x0); F.tick = (F.tick || 0) - game.dt; if (F.tick <= 0) { F.tick = 0.15; for (const o of foes()) if (Math.abs(o.cx - F.x) < o.w * 0.7 + 20) hurt(o, ${lit(num(s.damage, 14, 0, 100000))}); } if (F.t > 2.4) P.fx = null; }`,
        `else { if (!F.done) { F.done = true; for (const o of game.all(${mine})) { const t = o.vars._m; if (t) { t.hp = Math.min(t.hpMax, t.hp + ${lit(num(s.damage, 14, 0, 100000) * 4)}); o.vars.hp = t.hp; game.pop("💚", o.cx, o.y, "#5ee86a"); } } } if (F.t > 0.8) P.fx = null; }`,
        '}',
      ))], undefined),
      event('message', [code(lines(
        '// 🧑‍✈️ Pilot power: fire it when the meter is full',
        'const P = self.vars._pp;',
        'if (P && P.c >= 1 && !P.fx && !game.vars.arenaWait && !game.vars.arenaOver) {',
        '  P.c = 0; P.fx = { t: 0, n: 0, x0: 0, x1: game.width };',
        '  game.send("power fired");',
        '}',
      ))], 'fire power'),
      event('draw', [code(lines(
        'const P = self.vars._pp; const F = P && P.fx; if (!F) return;',
        `const K = ${K};`,
        'if (K === "drone strike") for (let i = 0; i < 4; i++) draw.text("🚁", ((F.t * 260 + i * 220) % (game.width + 80)) - 40, 30 + (i % 2) * 36, { size: 30, align: "center", valign: "middle" });',
        'else if (K === "orbital laser") { draw.alpha = 0.8; draw.rect(F.x - 7, 0, 14, game.height, "#ff5a5a", true); draw.alpha = 1; draw.rect(F.x - 2, 0, 4, game.height, "#ffffff", true); draw.text("🛰", F.x, 14, { size: 26, align: "center", valign: "middle" }); }',
        'else { draw.alpha = Math.max(0, 0.5 - F.t * 0.6); draw.rect(0, 0, game.width, game.height, "#5ee86a", true); draw.alpha = 1; }',
      ))]),
      ...(bool(s.meter) ? [event('drawGui', [code(lines(
        '// 🧑‍✈️ Pilot power: the meter',
        'const P = self.vars._pp; if (!P) return;',
        'const W = game.width, H = game.height, bw = Math.min(220, W * 0.5), x = (W - bw) / 2, y = H - 22;',
        'draw.rect(x, y, bw, 10, "#000000aa", true); draw.rect(x, y, bw * P.c, 10, P.c >= 1 ? "#ffd34d" : "#4da6ff", true);',
        `const K = ${K}; draw.text(P.c >= 1 ? "⚡ POWER READY: " + K : K, W / 2, y - 10, { size: 13, colour: "#ffffff", align: "center", valign: "middle", font: "rounded", outline: "#000000", outlineW: 3 });`,
      ))])] : []),
    ];
  },
  optional: [
    { key: 'fired', icon: '⚡', label: 'When the power fires', help: 'A sound.', make: () => messageEvent('power fired', '🧑‍✈️ Pilot power sends "power fired" to everyone. Your blocks go under this line.') },
  ],
};
