// behaviours/achievements.ts
// ------------------------------------------------------------
// 🏅 ACHIEVEMENTS: a list of unlockables on one controller node, one per line (or split by ;):
//   "First blood:kills>=1:Defeat an enemy ; Rich:coins>=100:Hold 100 coins ; Boss slayer:bossDead:Beat the boss"
// Name : condition : description. The condition is either a game-variable comparison (kills>=10; ops >= > <= < == !=)
// or a message name (a 📨 sent by anything: game.send('bossDead', node)). Each unlocks ONCE: a toast pops up with the
// name, game.vars.achievements goes up, and the node sends 📨 "achievement unlocked". What is unlocked is kept on this
// device per project (localStorage, guarded), so it survives a restart. An optional screen lists them all, toggled by a key.
//
// The events it makes (Custom code):
//   ✨ When created        the list, what was unlocked before (read back from the device), the unlock function
//   🔁 Every frame         (variable conditions) checks them; the toggle key; the toast ages
//   📨 When it gets "x"    one for each message condition
//   🖼 Draw (screen)       the toast and, when open, the achievements screen
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

export interface Achievement { name: string; desc: string; kind: 'var' | 'message'; variable: string; op: string; n: number; message: string }
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tr');
const COND = /^([^<>=!:]+?)\s*(>=|<=|==|!=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/;

/** The achievements from their words. Anything without a name and a condition is left out. */
export function parseAchievements(t: string): Achievement[] {
  const out: Achievement[] = [];
  for (const raw of String(t ?? '').split(/[;\n]+/)) {
    const parts = raw.split(':');
    if (parts.length < 2) continue;
    const name = parts[0].trim(), cond = parts[1].trim(), desc = parts.slice(2).join(':').trim();
    if (!name || !cond) continue;
    const m = COND.exec(cond);
    if (m) {
      if (!m[1].trim()) continue;
      out.push({ name, desc, kind: 'var', variable: m[1].trim(), op: m[2] === '=' ? '==' : m[2], n: Number(m[3]), message: '' });
    } else if (/[<>=!]/.test(cond)) continue;
    else out.push({ name, desc, kind: 'message', variable: '', op: '', n: 0, message: cond });
  }
  return out;
}
const DEFAULT = 'First blood:kills>=1:Defeat an enemy\nCollector:coins>=50:Collect 50 coins\nBoss slayer:bossDead:Beat the boss';
const listOf = (s: Settings) => parseAchievements(text(s.list));
const countVar = (s: Settings) => text(s.countVar) || 'achievements';
const keyOf = 'game.project && game.project.name ? game.project.name : "game"';

function createCode(s: Settings): string {
  const list = listOf(s), cv = q(countVar(s));
  return lines(
    `// 🏅 Achievements: ${list.length} to unlock`,
    `const A = self.vars._ach = { list: ${JSON.stringify(list)}, got: [], queue: [], show: 0, at: -1, open: false };`,
    `if (typeof game.vars[${cv}] !== 'number') game.vars[${cv}] = 0;`,
    bool(s.persist)
      ? lines(
        'try {',
        `  const t = localStorage.getItem("pocketforge-achievements:" + (${keyOf}));`,
        '  const names = t ? JSON.parse(t) : [];',
        '  if (Array.isArray(names)) A.list.forEach((a, i) => { if (names.includes(a.name)) A.got[i] = true; });',
        '} catch (e) { /* none kept */ }',
      )
      : '// (not kept on the device)',
    `game.vars[${cv}] = A.got.filter(Boolean).length;`,
    '// unlock one, once',
    'A.unlock = (i) => {',
    '  if (A.got[i] || !A.list[i]) return;',
    '  A.got[i] = true;',
    `  game.vars[${cv}] = A.got.filter(Boolean).length;`,
    '  A.queue.push(A.list[i].name);',
    bool(s.persist) ? `  try { localStorage.setItem("pocketforge-achievements:" + (${keyOf}), JSON.stringify(A.list.filter((_, k) => A.got[k]).map((a) => a.name))); } catch (e) { /* not kept */ }` : '  // (not kept)',
    "  game.send('achievement unlocked', self);",
    '};',
  );
}

function stepCode(s: Settings): string {
  const key = text(s.key), secs = num(s.seconds, 3, 0.5, 30);
  return lines(
    '// 🏅 Achievements: variable goals checked 4 times a second, the toast ages',
    'const A = self.vars._ach;',
    'if (A) {',
    key && `  if (game.keyPressed(${q(key)})) A.open = !A.open; // ⌨️ show / hide the screen`,
    '  if (A.at < 0 || game.time < A.at || game.time - A.at >= 0.25) {',
    '    A.at = game.time;',
    '    A.list.forEach((g, i) => {',
    "      if (A.got[i] || g.kind !== 'var') return;",
    '      const v = Number(game.vars[g.variable]) || 0;',
    "      if (g.op === '>=' ? v >= g.n : g.op === '>' ? v > g.n : g.op === '<=' ? v <= g.n : g.op === '<' ? v < g.n : g.op === '==' ? v === g.n : v !== g.n) A.unlock(i);",
    '    });',
    '  }',
    `  if (game.time >= A.show && A.queue.length) { A.toast = A.queue.shift(); A.show = game.time + ${lit(secs)}; }`,
    '}',
  );
}

function drawCode(s: Settings): string {
  const corner = cornerOf(s), secs = num(s.seconds, 3, 0.5, 30), W = 240;
  return lines(
    '// 🏅 Achievements: the toast, and the list when it is open',
    'const A = self.vars._ach;',
    'if (A) {',
    `  if (A.toast && game.time < A.show) {`,
    `    const at = draw.anchor(${q(corner)}, 12, 12, ${W}, 44);`,
    `    const k = Math.min(1, (A.show - game.time) / 0.4, (game.time - (A.show - ${lit(secs)})) / 0.2 + 0.01);`,
    "    draw.alpha = Math.max(0, k) * 0.85; draw.rect(at.x, at.y, " + W + ", 44, '#101820', true); draw.alpha = Math.max(0, k);",
    "    draw.text('🏅 Achievement unlocked', at.x + 8, at.y + 5, { size: 11, colour: '#ffd166', font: 'rounded', outline: '#000a' });",
    "    draw.text(A.toast, at.x + 8, at.y + 22, { size: 16, colour: '#ffffff', font: 'rounded', outline: '#000a' });",
    '    draw.alpha = 1;',
    '  }',
    '  if (A.open) {',
    '    const n = A.list.length, line = 34, H = 34 + n * line, W2 = 360;',
    "    draw.alpha = 0.85; draw.rect(game.width / 2 - W2 / 2, 20, W2, H, '#101820', true); draw.alpha = 1;",
    "    draw.text('🏅 Achievements ' + A.got.filter(Boolean).length + '/' + n, game.width / 2 - W2 / 2 + 10, 28, { size: 16, colour: '#ffd166', font: 'rounded', outline: '#000a' });",
    '    A.list.forEach((g, i) => {',
    '      const d = !!A.got[i], y = 56 + i * line;',
    "      draw.text((d ? '🏆 ' : '🔒 ') + g.name, game.width / 2 - W2 / 2 + 10, y, { size: 14, colour: d ? '#8fe388' : '#8896a6', outline: '#000a' });",
    "      if (g.desc) draw.text(g.desc, game.width / 2 - W2 / 2 + 30, y + 16, { size: 11, colour: '#c8d0da', outline: '#000a' });",
    '    });',
    '  }',
    '}',
  );
}

export const achievements: BehaviourDef = {
  id: 'achievements',
  icon: '🏅',
  name: 'Achievements',
  group: '🏆 Game flow',
  what: 'Unlockable achievements on a variable goal or a message: a toast pops up, a count is kept, and they are remembered on this device.',
  words: 'achievement achievements trophy trophies unlock unlocked badge badges toast popup milestone medal steam persist screen',
  help: [
    'Put it on any ONE node (a controller). One achievement a line (or split by ;): “First blood:kills>=1:Defeat an enemy”. That is Name : condition : description.',
    'The condition is a game-variable goal (kills>=10; ops >= > <= < ==) or a 📨 message name that anything sends (game.send(“bossDead”, node)).',
    'Each unlocks once: a toast shows its name, the game variable achievements counts them, and the node sends 📨 “achievement unlocked”.',
    '💾 What is unlocked is kept on this device per project. Give it a key to open a screen listing every achievement (🏆 done, 🔒 locked).',
  ],
  settings: [
    { key: 'list', label: 'Achievements (Name:condition:description)', kind: 'text', default: DEFAULT },
    { key: 'key', label: 'Key for the achievements screen', kind: 'text', default: '', hint: 'e.g. TAB. Blank: no screen.' },
    { key: 'corner', label: 'Toast corner', kind: 'choice', default: 'tr', options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'seconds', label: 'Toast shown for (seconds)', kind: 'number', default: 3, min: 0.5, max: 30 },
    { key: 'countVar', label: 'Count of unlocked (game variable)', kind: 'text', default: 'achievements' },
    { key: 'persist', label: '💾 Keep on this device', kind: 'bool', default: true },
  ],
  summary: (s) => {
    const n = listOf(s).length;
    return [`${n} achievement${n === 1 ? '' : 's'}`, bool(s.persist) && '💾', text(s.key) && `⌨️ ${text(s.key)}`].filter(Boolean).join(' · ');
  },
  warn: (s) => (listOf(s).length === 0 ? 'Write an achievement like “First blood:kills>=1:Defeat an enemy”.' : null),
  events: (s) => {
    const list = listOf(s), out = [event('create', [code(createCode(s))]), event('step', [code(stepCode(s))])];
    for (const m of [...new Set(list.filter((g) => g.kind === 'message').map((g) => g.message))]) {
      const idx = list.map((g, i) => (g.kind === 'message' && g.message === m ? i : -1)).filter((i) => i >= 0);
      out.push(event('message', [code(lines(`// 🏅 Achievements: got "${m.replace(/[\r\n]/g, ' ')}"`, `if (self.vars._ach) for (const i of ${JSON.stringify(idx)}) self.vars._ach.unlock(i);`))], m));
    }
    out.push(event('drawGui', [code(drawCode(s))]));
    return out;
  },
  optional: [
    { key: 'achievement unlocked', icon: '🏅', label: 'When an achievement unlocks', help: 'Any one achievement was just unlocked.', make: () => messageEvent('achievement unlocked', '🏅 Achievements sends "achievement unlocked" to this copy on each unlock. Your blocks go under this line.') },
  ],
};
