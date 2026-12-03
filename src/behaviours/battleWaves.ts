// behaviours/battleWaves.ts
// ------------------------------------------------------------
// 🎲 TURN BATTLE WAVES: on a controller node (it needs no look), it brings the foes in waves -- each wave its number
// of foe copies stood in a row, a little stronger than the last -- and starts a ⚔️ turn battle of them against the
// player's team (the ⚔️ Turn battler copies already in the room). A wave won: the next after a pause, or once it gets
// a message (a drop round, a shop, a pick of perks first); the last won: the game won, a message, or round again
// stronger. Lost: game over, the room again, or a message. global.wave is the wave it's on (1 the first).
// (Joshua, 2026-12-03: turn-based waves first.)
//
// The events it makes:
//   ✨ When created              what it keeps (self.vars._waves); global.wave = 0
//   🔁 Every frame               the first wave, a second in (or it waits for its start message)
//   📨 When it gets message …    (start or next on a message) that wave brought
//   🏆 When the battle is won    its message sent (waveWon); the next wave, or the end
//   💀 When the battle is lost   game over, the room again, or its message
// Made from blocks you can use yourself: ⚔️ Start a turn battle, ✨ Make a copy, 📨 Send message.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, num, q, text } from './make';

const ENDS: Record<string, string> = {
  win: '🏆 the game is won (on to the next room)',
  message: '📨 it sends a message',
  loop: '🔁 the waves again, stronger',
};
const LOSTS: Record<string, string> = {
  over: '💀 game over',
  restart: '🔁 the room starts again',
  message: '📨 it sends a message',
};
const NEXTS: Record<string, string> = {
  pause: '⏱ after a pause',
  message: '📨 when it gets a message (a drop round, a shop, perks first)',
};
const pick = (map: Record<string, string>, v: unknown, d: string) => (map[text(v as string)] ? text(v as string) : d);

/** "3, 4, 5" → [3, 4, 5]: how many foes each wave has (1 to 12; blank: three waves of three). */
export function waveCounts(v: unknown): number[] {
  const ns = text(v as string).split(/[\s,;]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.min(12, Math.round(n)));
  return ns.length ? ns.slice(0, 50) : [3, 3, 3];
}

export const battleWaves: BehaviourDef = {
  id: 'battleWaves',
  icon: '🎲',
  name: 'Turn battle waves',
  group: '⚔️ Turn battles',
  what: 'Brings the foes in waves, each a little stronger, and starts a turn battle of them against your ⚔️ Turn battler team: the next wave after a pause or a message, the game won after the last.',
  words: 'turn battle waves wave enemies foes spawn spawner director controller rounds levels stages stronger difficulty rpg tactics cup heroes auto battler next wave',
  help: [
    'Put it on a controller node. Your heroes are ⚔️ Turn battler copies placed in the room; pick the foe node (give it ⚔️ Turn battler too, its team “foes”).',
    'Waves: how many foes each one has, like “2, 3, 4, 5”. Each wave’s foes are stronger by the % you set, in hit points and attack.',
    'Between waves it can wait for a message — so your game can have a drop round, a shop or a pick of perks, then send “nextWave”.',
    'global.wave is the wave it’s on. It sends “waveWon” each time a wave is won, so your own blocks can reward the player.',
  ],
  settings: [
    { key: 'foe', label: 'The foes (a node; “Slime, Bat”: either)', kind: 'object', default: '', blank: '(pick a node)' },
    { key: 'waves', label: 'Foes in each wave', kind: 'text', default: '2, 3, 3, 4, 5', hint: 'Numbers, a wave each: “2, 3, 4”.' },
    { key: 'grow', label: 'Each wave stronger by (%)', kind: 'number', default: 25, min: 0, max: 1000 },
    { key: 'x', label: 'The first foe stands at x', kind: 'expr', default: 'game.width * 0.6' },
    { key: 'y', label: 'Foes stand at y', kind: 'expr', default: 'game.height * 0.45' },
    { key: 'gap', label: 'Between foes (px)', kind: 'number', default: 58, min: 0, max: 2000 },
    { key: 'us', label: 'The player’s team', kind: 'text', default: 'heroes' },
    { key: 'them', label: 'The foes’ team', kind: 'text', default: 'foes' },
    { key: 'delay', label: 'Seconds between turns', kind: 'number', default: 0.5, min: 0, max: 10 },
    { key: 'start', label: 'The first wave starts', kind: 'choice', default: 'now', options: [['now', '▶️ a second after the room starts'], ['message', '📨 when it gets a message']] },
    { key: 'startMsg', label: 'Its start message', kind: 'text', default: 'startWaves', shown: (s) => s.start === 'message' },
    { key: 'next', label: 'The next wave starts', kind: 'choice', default: 'pause', options: Object.entries(NEXTS) },
    { key: 'pause', label: 'Pause (seconds)', kind: 'number', default: 1.5, min: 0, max: 60, shown: (s) => pick(NEXTS, s.next, 'pause') === 'pause' },
    { key: 'nextMsg', label: 'Its next-wave message', kind: 'text', default: 'nextWave', shown: (s) => pick(NEXTS, s.next, 'pause') === 'message' },
    { key: 'end', label: 'After the last wave', kind: 'choice', default: 'win', options: Object.entries(ENDS) },
    { key: 'endMsg', label: 'Its message', kind: 'text', default: 'allWavesWon', shown: (s) => pick(ENDS, s.end, 'win') === 'message' },
    { key: 'lost', label: 'When the heroes all fall', kind: 'choice', default: 'over', options: Object.entries(LOSTS) },
    { key: 'lostMsg', label: 'Its message', kind: 'text', default: 'heroesFell', shown: (s) => pick(LOSTS, s.lost, 'over') === 'message' },
    { key: 'banner', label: '“Wave 2” shown as each starts', kind: 'bool', default: true },
  ],
  summary: (s) => `${text(s.foe) || '(pick the foes)'} · ${waveCounts(s.waves).length} waves · +${lit(num(s.grow, 25, 0))}% each`,
  warn: (s) => (!text(s.foe) ? 'Pick the foe node (give it ⚔️ Turn battler, its team “foes”).' : null),
  events: (s) => {
    const counts = waveCounts(s.waves), grow = num(s.grow, 25, 0, 1000) / 100, gap = num(s.gap, 58, 0, 2000);
    const us = text(s.us) || 'heroes', them = text(s.them) || 'foes', delay = num(s.delay, 0.5, 0, 10);
    const start = s.start === 'message' ? 'message' : 'now', next = pick(NEXTS, s.next, 'pause'), end = pick(ENDS, s.end, 'win'), lost = pick(LOSTS, s.lost, 'over');
    const startMsg = text(s.startMsg) || 'startWaves', nextMsg = text(s.nextMsg) || 'nextWave';
    const x = text(s.x) || 'game.width * 0.6', y = text(s.y) || 'game.height * 0.45';
    const bring = lines(
      '// 🎲 the next wave: its foes stood in a row, stronger by the wave, and the battle begun',
      'const w = self.vars._waves;',
      'if (w && !w.on) {',
      '  w.on = true; w.at += 1; global.wave = w.at;',
      `  const n = w.counts[(w.at - 1) % w.counts.length], k = 1 + ${lit(grow)} * (w.at - 1);`,
      '  for (let i = 0; i < n; i++) {',
      `    const f = game.spawn(${q(text(s.foe))}, (${x}) + i * ${lit(gap)}, ${y});`,
      `    if (f) { f.vars.team = ${q(them)}; f.vars.hp = Math.round(Number(f.vars.hp ?? 10) * k); f.vars.hpMax = f.vars.hp; f.vars.attack = Math.round(Number(f.vars.attack ?? 3) * k * 10) / 10; }`,
      '  }',
      s.banner !== false ? "  game.message('Wave ' + w.at, 1.2);" : '',
      `  game.startBattle(${q(us)}, ${q(them)}, ${lit(delay)});`,
      '}',
    );
    const out = [
      event('create', [code(lines(
        `// 🎲 the waves: ${flat(counts.join(', '))} foes, +${lit(grow * 100)}% each`,
        `self.vars._waves = { counts: ${JSON.stringify(counts)}, at: 0, on: false, wait: ${start === 'now' ? '1' : '-1'}, ended: false };`,
        'global.wave = 0;',
      ))]),
      event('step', [code(lines(
        '// 🎲 a wave brought when its wait is over (a wait under 0: waiting for a message)',
        'const ww = self.vars._waves;',
        'if (ww && !ww.on && !ww.ended && ww.wait >= 0) {',
        '  ww.wait -= game.dt;',
        '  if (ww.wait <= 0) {',
        ...bring.split('\n').map((l) => '    ' + l),
        '  }',
        '}',
      ))]),
      event('battleWon', [code(lines(
        '// 🏆 a wave won: its message, then the next wave or the end',
        'const w = self.vars._waves;',
        'if (w && w.on) {',
        "  w.on = false; game.send('waveWon');",
        end === 'loop'
          ? `  ${next === 'pause' ? `w.wait = ${lit(num(s.pause, 1.5, 0, 60))};` : 'w.wait = -1;'}`
          : lines(
            '  if (w.at >= w.counts.length) {',
            '    w.ended = true;',
            end === 'win' ? "    game.win('All waves won! 🏆');" : `    game.send(${q(text(s.endMsg) || 'allWavesWon')});`,
            `  } else ${next === 'pause' ? `w.wait = ${lit(num(s.pause, 1.5, 0, 60))};` : 'w.wait = -1;'}`,
          ),
        '}',
      ))]),
      event('battleLost', [code(lines(
        '// 💀 the heroes all fell',
        'const w = self.vars._waves;',
        'if (w && !w.ended) {',
        '  w.ended = true; w.on = false;',
        lost === 'over' ? "  game.gameOver('The heroes fell 💀');" : lost === 'restart' ? '  game.restartRoom();' : `  game.send(${q(text(s.lostMsg) || 'heroesFell')});`,
        '}',
      ))]),
    ];
    if (start === 'message') out.push(event('message', [code(lines('// 📨 the first wave', 'const sw = self.vars._waves;', 'if (sw && sw.at === 0 && !sw.ended) sw.wait = 0.01;'))], startMsg));
    if (next === 'message' && !(start === 'message' && startMsg === nextMsg)) out.push(event('message', [code(lines('// 📨 the next wave', 'const nw = self.vars._waves;', 'if (nw && nw.at > 0 && !nw.on && !nw.ended) nw.wait = 0.01;'))], nextMsg));
    else if (next === 'message') out[out.length - 1] = event('message', [code(lines('// 📨 the first wave, or the next', 'const mw = self.vars._waves;', 'if (mw && !mw.on && !mw.ended) mw.wait = 0.01;'))], startMsg);
    return out;
  },
};
