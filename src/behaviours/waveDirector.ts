// behaviours/waveDirector.ts
// ------------------------------------------------------------
// 🌊 WAVE DIRECTOR: runs a lane battle in turns -- PREP (set up the bag; the
// Battle button starts a wave), BATTLE (its foes come in one after another;
// all gone: "Wave Cleared!"), then a REWARD, or three PICKS to choose one of,
// and the next prep. The last wave cleared wins the level; the base falling
// loses it. Either way the level is finished (game.finishLevel: its rewards)
// and the game goes to the results room.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created                 the waves, and the game's phase (game.vars.phase)
//   👆 When UI “Battle” is tapped   the next wave starts
//   👆 When UI “Speed” is tapped    ×1 ⇄ ×2
//   👆 When UI “Pick” is tapped     a pick taken (picks between waves)
//   🔁 Every frame                  foes come in; a wave cleared; the rest between waves; the end
//   📨 When it gets “base fell”     the level is lost (🏰 Base sends it)
//
// THE WAVES, as words: waves split by ; -- each "how many of what", the boss last.
//   "Spider 3; Spider 5; Spider 6!; Spider 4, Scorpion 1"   (! a hard wave: its foes tougher)
// The game's variables it keeps: phase ('prep', 'battle', 'pick', 'reward', 'over'), wave, waves, speed (1 or 2)
// and the picks offered (a list a 🔁 UI shows).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';
import { FAST } from './bagShared';

/** The waves from their words: each wave's foes (a node's name and how many) and whether it's a hard one. */
export function parseWaves(t: string): { foes: { name: string; n: number }[]; hard: boolean }[] {
  const out: { foes: { name: string; n: number }[]; hard: boolean }[] = [];
  for (const raw of String(t ?? '').split(/[;\n/]+/)) {
    let w = raw.trim();
    if (!w) continue;
    const hard = /!|\bhard\b/i.test(w);
    w = w.replace(/!/g, '').replace(/\bhard\b/gi, '');
    const foes: { name: string; n: number }[] = [];
    for (const part of w.split(',')) {
      const p = part.trim();
      if (!p) continue;
      // "Spider 3", "Spider×3", "Spider x 3", "3 Spider", "3×Spider", or a name alone (one)
      let m = /^(.*?)\s*(?:[×x*]\s*)?(\d+)$/i.exec(p);
      let name = '', n = 1;
      if (m && m[1].trim()) { name = m[1].trim(); n = Number(m[2]); }
      else if ((m = /^(\d+)\s*(?:[×x*]\s*)?(.+)$/i.exec(p))) { name = m[2].trim(); n = Number(m[1]); }
      else name = p;
      if (name) foes.push({ name, n: Math.max(1, Math.min(200, Math.round(n) || 1)) });
    }
    if (foes.length) out.push({ foes, hard });
  }
  return out.length ? out : [{ foes: [{ name: 'Spider', n: 3 }], hard: false }];
}
/** Every foe's name in the waves ("Spider, Scorpion"). */
const foeNames = (s: Settings) => [...new Set(parseWaves(text(s.waves)).flatMap((w) => w.foes.map((f) => f.name)))].join(', ');

/** Code: the next wave starts (W is self.vars._waves). */
const START = lines(
  '// the next wave: its foes queued, the battle on',
  'game.vars.wave += 1;',
  'const w = W.list[Math.min(W.list.length - 1, game.vars.wave - 1)];',
  'W.queue = [];',
  'for (const f of w.foes) for (let i = 0; i < f.n; i++) W.queue.push(f.name);',
  'W.hard = w.hard;',
  'W.t = 0;',
  'W.live = true;',
  "game.vars.phase = 'battle';",
  "game.message((game.vars.wave >= game.vars.waves ? '👑 Last wave ' : w.hard ? '⚠️ Hard wave ' : 'Wave ') + game.vars.wave, 1.2);",
);
/** Code: the level over (won or not): finished, its rewards given, the results after a moment. */
const finish = (won: string) => lines(
  "game.vars.phase = 'over';",
  `game.finishLevel(${won}, ${won} ? game.vars.wave : Math.max(0, game.vars.wave - 1));`,
  `game.message(${won} ? '🏆 Victory!' : '💀 Defeat', 2);`,
  'W.endAt = game.time + 2;',
);

function createCode(s: Settings): string {
  const list = parseWaves(text(s.waves));
  return lines(
    `// 🌊 Wave director: ${list.length} wave${list.length === 1 ? '' : 's'} (${flat(text(s.waves)) || 'Spider 3'}), and the game’s phase: getting ready`,
    `self.vars._waves = { list: ${JSON.stringify(list)}, queue: [], t: 0, hard: false, live: false, restAt: 0, endAt: 0, gone: false };`,
    "game.vars.phase = 'prep';",
    'game.vars.wave = 0;',
    `game.vars.waves = ${list.length};`,
    'game.vars.speed = game.vars.speed === 2 ? 2 : 1;',
    text(s.picks) && `game.vars[${q(text(s.offer) || 'offer')}] = [];`,
  );
}

const battleCode = lines(
  '// 🌊 Wave director: Battle -- the next wave starts (only while getting ready)',
  "if (self.vars._waves && game.vars.phase === 'prep') {",
  '  const W = self.vars._waves;',
  indent(START),
  '}',
);
const speedCode = lines(
  '// 🌊 Wave director: ×1 ⇄ ×2',
  'game.vars.speed = game.vars.speed === 2 ? 1 : 2;',
);

function pickCode(s: Settings): string {
  return lines(
    '// 🌊 Wave director: one of the picks taken (game.uiItem: the one tapped) -- then on to the next wave',
    "if (self.vars._waves && game.vars.phase === 'pick' && game.uiItem !== undefined) {",
    '  const W = self.vars._waves;',
    '  game.takePick(game.uiItem);',
    "  game.pop(String(game.uiItem), game.width / 2, game.height / 3, '#ff5fa2');",
    `  game.vars[${q(text(s.offer) || 'offer')}] = [];`,
    "  game.vars.phase = 'prep';",
    bool(s.auto) && indent(START),
    '}',
  );
}

function stepCode(s: Settings): string {
  const coins = num(s.coins, 0, 0), currency = text(s.currency) || 'coins', counter = text(s.counter), results = text(s.results) || 'Results';
  const base = text(s.base) || 'Base';
  return lines(
    '// 🌊 Wave director: every frame',
    'if (self.vars._waves) {',
    indent(lines(
      'const W = self.vars._waves;',
      FAST,
      "if (game.vars.phase === 'battle') {",
      '  // its foes come in one after another, from the room’s right edge, level with the base',
      '  W.t -= dt * fast;',
      '  if (W.queue.length && W.t <= 0) {',
      `    W.t = ${lit(num(s.gap, 0.9, 0.05, 60))};`,
      `    const base = game.all(${q(base)})[0];`,
      '    const y = base ? base.cy : game.height / 3;',
      '    const f = game.spawn(W.queue.shift(), game.width, y);',
      '    if (f) {',
      '      f.x = game.width - f.w - 2;',
      '      f.y = y - f.h / 2 + random(-16, 16);',
      `      const k = Math.pow(${lit(num(s.grow, 1.25, 1, 100))}, game.vars.wave - 1) * (W.hard ? ${lit(num(s.hard, 1.8, 1, 100))} : 1);`,
      '      f.vars.hp = f.vars.maxHp = Math.max(1, Math.round((Number(f.vars.hp) || 1) * k));',
      "      f.vars.side = 'right';",
      '    }',
      '  }',
      '  // all in and all gone: the wave is cleared',
      `  if (W.live && !W.queue.length && game.all(${q(foeNames(s))}).length === 0) {`,
      indent(lines(
        'W.live = false;',
        "game.vars.phase = 'reward';",
        "game.message('Wave Cleared!', 1.4);",
        coins > 0 && `game.earn(${q(currency)}, ${lit(coins)});`,
        coins > 0 && counter && `game.fly('🪙', game.width / 2, game.height / 3, ${q(counter)}, ${Math.max(1, Math.min(10, Math.round(coins)))});`,
        bool(s.clear) && lines(
          '// the player’s units go (the next wave starts with an empty lane)',
          "for (const u of game.laneFighters) if (u.vars.side !== 'right') u.destroy();",
        ),
        'if (game.vars.wave >= game.vars.waves) {',
        indent(finish('true')),
        text(s.picks) ? lines(
          '} else {',
          '  // three picks to choose one of (a 🔁 list shows them; a tap takes one)',
          "  game.vars.phase = 'pick';",
          `  game.vars[${q(text(s.offer) || 'offer')}] = game.offer(${q(text(s.picks))}, 3);`,
          `  if (!game.vars[${q(text(s.offer) || 'offer')}].length) W.restAt = game.time + 1.2;`,
          '}',
        ) : lines(
          '} else W.restAt = game.time + 1.2;',
        ),
      ), '    '),
      '  }',
      "} else if (game.vars.phase === 'pick' && W.restAt && game.time >= W.restAt) {",
      '  // (nothing to pick from: on to getting ready)',
      "  W.restAt = 0; game.vars.phase = 'prep';",
      "} else if (game.vars.phase === 'reward' && game.time >= W.restAt) {",
      '  // a moment\'s rest, then getting ready for the next',
      "  game.vars.phase = 'prep';",
      bool(s.auto) && indent(START),
      "} else if (game.vars.phase === 'over' && !W.gone && game.time >= W.endAt) {",
      `  // the results (${flat(results)}; no such room: the game's own end)`,
      '  W.gone = true;',
      `  if (game.hasRoom(${q(results)})) game.gotoRoom(${q(results)});`,
      "  else if (game.lastResult && game.lastResult.won) game.win();",
      '  else game.gameOver();',
      '}',
    )),
    '}',
  );
}

const fellCode = lines(
  '// 🌊 Wave director: the base fell -- the level is lost',
  "if (self.vars._waves && game.vars.phase !== 'over') {",
  '  const W = self.vars._waves;',
  indent(finish('false')),
  '}',
);

export const waveDirector: BehaviourDef = {
  id: 'waveDirector',
  icon: '🌊',
  name: 'Wave director',
  group: '⚔️ Lane battles & bags',
  what: 'Runs a battle in waves: getting ready, the battle, a reward or three picks; the last wave wins the level.',
  words: 'wave waves spawner enemies boss battle prep reward level win lose tower defense lane speed picks rounds',
  help: [
    'Runs a lane battle in turns: getting ready (the Battle button starts a wave), the battle (its foes come in from the right, one after another), “Wave Cleared!”, a reward -- or three picks to choose one of -- and getting ready again.',
    'The waves are words: “Spider 3; Spider 5; Spider 6!; Spider 4, Scorpion 1” -- waves split by ;, each how many of what, ! a hard one (its foes tougher), the boss last. Each wave’s foes have more HP (×grow each wave).',
    'The last wave cleared wins the level; the base falling (🏰 Base sends “base fell”) loses it. Either way game.finishLevel gives its rewards and the game goes to the results room.',
    'The game’s variables: phase (prep, battle, pick, reward, over) for UI to show by (show if phase == \'prep\'), wave, waves and speed (the Speed button: ×1 ⇄ ×2).',
  ],
  settings: [
    { key: 'waves', label: 'The waves (; between waves, ! a hard one)', kind: 'text', default: 'Spider 3; Spider 4; Spider 5; Spider 6!; Spider 4, Scorpion 1' },
    { key: 'gap', label: 'Seconds between foes', kind: 'number', default: 0.9, min: 0.05, max: 60 },
    { key: 'grow', label: 'Foes’ HP × each wave', kind: 'number', default: 1.25, min: 1, max: 100 },
    { key: 'hard', label: 'A hard wave’s foes: HP ×', kind: 'number', default: 1.8, min: 1, max: 100 },
    { key: 'base', label: 'Foes come in level with', kind: 'object', default: 'Base' },
    { key: 'button', label: 'Battle button (a UI piece)', kind: 'text', default: 'Battle' },
    { key: 'speed', label: 'Speed button (a UI piece)', kind: 'text', default: 'Speed' },
    { key: 'auto', label: 'The next wave starts by itself', kind: 'bool', default: false },
    { key: 'coins', label: 'Coins for a wave cleared', kind: 'number', default: 5, min: 0 },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'coins', shown: (s) => num(s.coins, 0, 0) > 0 },
    { key: 'counter', label: 'They fly to (a UI piece)', kind: 'text', default: 'Coins', shown: (s) => num(s.coins, 0, 0) > 0 },
    { key: 'clear', label: 'The player’s units go at a wave’s end', kind: 'bool', default: true },
    { key: 'picks', label: 'Three picks between waves from', kind: 'table', default: '', blank: 'none' },
    { key: 'offer', label: 'The picks offered go in (a game variable)', kind: 'text', default: 'offer', shown: (s) => !!text(s.picks) },
    { key: 'pickUi', label: 'A pick is the UI piece', kind: 'text', default: 'Pick', shown: (s) => !!text(s.picks) },
    { key: 'results', label: 'Then the room', kind: 'text', default: 'Results' },
  ],
  summary: (s) => { const n = parseWaves(text(s.waves)).length; return [`${n} wave${n === 1 ? '' : 's'}`, text(s.picks) ? `picks from ${text(s.picks)}` : '', `→ ${text(s.results) || 'Results'}`].filter(Boolean).join(' · '); },
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('uiRelease', [code(battleCode)], text(s.button) || 'Battle'),
    event('uiRelease', [code(speedCode)], text(s.speed) || 'Speed'),
    ...(text(s.picks) ? [event('uiRelease', [code(pickCode(s))], text(s.pickUi) || 'Pick')] : []),
    event('step', [code(stepCode(s))]),
    event('message', [code(fellCode)], 'base fell'),
  ],
  optional: [],
};
