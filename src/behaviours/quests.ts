// behaviours/quests.ts
// ------------------------------------------------------------
// 🏆 QUESTS: a quest log on one controller node. Each quest is a goal on a game variable, checked 4 times a second:
//   "Gather food: food>=10, Reach the gem: gem>=1, Defeat spiders: kills>=3"
// (quests split by , ; or a new line; "title: variable op number"; op: >= > <= < == !=; the title is optional).
// A little checklist is drawn in a screen corner (✅ done, ⬜ to do, with progress like 4/10). It can be collapsed
// to a header, or toggled by a key. When a quest is done (it stays done): a banner flashes, the reward is added to a
// game variable (+N), a counter variable goes up, and the node sends 📨 "questDone" (and "allDone" after the last).
// Sequential mode: one quest at a time; the later ones show as ❔ until the one before is done.
//
// The events it makes (Custom code):
//   ✨ When created    what it keeps (self.vars._quests: done flags, banner)
//   🔁 Every frame     (4 times a second) checks the quests; the key toggles the list
//   🖼 Draw (screen)   the checklist and the banner
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

export interface Quest { title: string; name: string; op: string; n: number }
const OPS = ['>=', '<=', '==', '!=', '>', '<', '='];
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tl');

/** The quests from their words ("Gather food: food>=10, Reach the gem: gem>=1"). Anything not a goal is left out. */
export function parseQuests(t: string): Quest[] {
  const out: Quest[] = [];
  for (const raw of String(t ?? '').split(/[;,\n]+/)) {
    const p = raw.trim();
    if (!p) continue;
    const m = /^(?:(.*?)\s*:\s*)?([^<>=!:]+?)\s*(>=|<=|==|!=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/.exec(p);
    if (!m) continue;
    const name = m[2].trim();
    if (!name) continue;
    const op = m[3] === '=' ? '==' : m[3];
    out.push({ title: (m[1] || '').trim() || name, name, op, n: Number(m[4]) });
  }
  return out;
}
const DEFAULT = 'Gather food: food>=10, Reach the gem: gem>=1, Defeat spiders: kills>=3';
const questsOf = (s: Settings) => parseQuests(text(s.quests));
void OPS;

function createCode(s: Settings): string {
  return lines(
    `// 🏆 Quests: ${questsOf(s).length} quest${questsOf(s).length === 1 ? '' : 's'}${s.sequential === true ? ', one at a time' : ''}`,
    `self.vars._quests = { list: ${JSON.stringify(questsOf(s))}, done: [], at: -1, banner: '', until: 0, open: ${s.collapsed === true ? 'false' : 'true'}, all: false };`,
    text(s.counter) && `if (typeof game.vars[${q(text(s.counter))}] !== 'number') game.vars[${q(text(s.counter))}] = 0;`,
  );
}

function stepCode(s: Settings): string {
  const reward = num(s.reward, 0, -99999, 99999), rv = text(s.rewardVar), counter = text(s.counter), key = text(s.key);
  const seq = s.sequential === true, banner = text(s.banner) || '🏆 Quest done!';
  return lines(
    '// 🏆 Quests: checked 4 times a second',
    'const Q = self.vars._quests;',
    'if (Q) {',
    key && `  if (game.keyPressed(${q(key)})) Q.open = !Q.open; // ⌨️ fold / unfold the list`,
    '  if (Q.at < 0 || game.time < Q.at || game.time - Q.at >= 0.25) {',
    '    Q.at = game.time;',
    '    for (let i = 0; i < Q.list.length; i++) {',
    '      if (Q.done[i]) continue;',
    seq ? '      if (i > 0 && !Q.done[i - 1]) break; // one at a time' : '',
    '      const g = Q.list[i];',
    '      const v = Number(game.vars[g.name]) || 0;',
    "      const ok = g.op === '>=' ? v >= g.n : g.op === '>' ? v > g.n : g.op === '<=' ? v <= g.n : g.op === '<' ? v < g.n : g.op === '==' ? v === g.n : v !== g.n;",
    '      if (!ok) continue;',
    '      Q.done[i] = true;',
    `      Q.banner = ${q(banner)} + ' ' + g.title; Q.until = game.time + ${lit(num(s.seconds, 2.5, 0.5, 30))};`,
    reward !== 0 && rv && `      game.vars[${q(rv)}] = (Number(game.vars[${q(rv)}]) || 0) + ${lit(reward)}; // 🎁 the reward`,
    counter && `      game.vars[${q(counter)}] = (Number(game.vars[${q(counter)}]) || 0) + 1;`,
    "      game.send('questDone', self);",
    '    }',
    '    if (!Q.all && Q.list.length && Q.list.every((_, i) => Q.done[i])) { Q.all = true; game.send(\'allDone\', self); }',
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const w = num(s.width, 220, 120, 600), seq = s.sequential === true, title = text(s.title) || '🏆 Quests';
  return lines(
    '// 🏆 Quests: the checklist in a screen corner, and the banner',
    'const Q = self.vars._quests;',
    'if (Q) {',
    '  const n = Q.list.length, got = Q.done.filter(Boolean).length;',
    `  const W = ${lit(w)}, line = 20, shown = Q.open ? n : 0;`,
    `  const at = draw.anchor(${q(cornerOf(s))}, 10, 10, W, 26 + shown * line);`,
    "  draw.alpha = 0.7; draw.rect(at.x, at.y, W, 26 + shown * line, '#101820', true); draw.alpha = 1;",
    `  draw.text(${q(title)} + ' ' + got + '/' + n + (Q.open ? '' : ' ▸'), at.x + 8, at.y + 4, { size: 15, colour: '#ffd166', font: 'rounded', outline: '#000a' });`,
    '  for (let i = 0; i < shown; i++) {',
    '    const g = Q.list[i], d = !!Q.done[i];',
    seq ? '    const hide = !d && i > 0 && !Q.done[i - 1];' : '    const hide = false;',
    "    const v = Number(game.vars[g.name]) || 0;",
    "    const prog = !d && !hide && (g.op === '>=' || g.op === '>') ? ' ' + Math.min(Math.round(v * 100) / 100, g.n) + '/' + g.n : '';",
    "    draw.text((d ? '✅ ' : hide ? '❔ ' : '⬜ ') + (hide ? '???' : g.title) + prog, at.x + 8, at.y + 26 + i * line, { size: 13, colour: d ? '#8fe388' : hide ? '#8896a6' : '#ffffff', outline: '#000a' });",
    '  }',
    '  if (game.time < Q.until) draw.text(Q.banner, game.width / 2, 60, { size: 24, colour: \'#ffd166\', align: \'center\', valign: \'middle\', font: \'rounded\', outline: \'#000000\', outlineW: 4 });',
    '}',
  );
}

export const quests: BehaviourDef = {
  id: 'quests',
  icon: '🏆',
  name: 'Quests (checklist)',
  group: '🎒 Items',
  what: 'A quest log: goals on game variables, checked off in a corner checklist, with a banner and an optional reward when one is done.',
  words: 'quest quests log checklist objective objectives goal goals mission missions task tasks todo reward banner complete progress hud sequential',
  help: [
    'Put it on any ONE node (a controller). Each quest is a goal on a game variable: “Gather food: food>=10, Reach the gem: gem>=1, Defeat spiders: kills>=3” (split by comma, ; or new line; ops >= > <= < ==).',
    'They’re checked 4 times a second. A done quest stays done: a banner flashes, the reward is added to a game variable, and it sends 📨 questDone (📨 allDone after the last).',
    'A checklist is drawn in a screen corner; fold it to just its header, or give it a key to fold and unfold.',
    'One at a time: later quests show as ❔ and only count once the one before is done.',
  ],
  settings: [
    { key: 'quests', label: 'Quests (title: variable >= number, …)', kind: 'text', default: DEFAULT },
    { key: 'sequential', label: 'One at a time', kind: 'bool', default: false },
    { key: 'title', label: 'Log title', kind: 'text', default: '🏆 Quests' },
    { key: 'corner', label: 'Corner', kind: 'choice', default: 'tl', options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'width', label: 'Width (px)', kind: 'number', default: 220, min: 120, max: 600 },
    { key: 'collapsed', label: 'Starts folded (header only)', kind: 'bool', default: false },
    { key: 'key', label: 'Key to fold / unfold', kind: 'text', default: '', hint: 'e.g. Q. Blank: none.' },
    { key: 'banner', label: 'Banner text', kind: 'text', default: '🏆 Quest done!' },
    { key: 'seconds', label: 'Banner shown for (seconds)', kind: 'number', default: 2.5, min: 0.5, max: 30 },
    { key: 'reward', label: 'Reward for each quest', kind: 'number', default: 0, min: -99999, max: 99999 },
    { key: 'rewardVar', label: 'Reward goes to (game variable)', kind: 'text', default: 'coins', shown: (s) => num(s.reward, 0) !== 0 },
    { key: 'counter', label: 'Count of quests done (game variable)', kind: 'text', default: '', hint: 'Blank: not kept.' },
  ],
  summary: (s) => {
    const n = questsOf(s).length;
    return [`${n} quest${n === 1 ? '' : 's'}`, s.sequential === true && 'one at a time', num(s.reward, 0) !== 0 && `🎁 ${num(s.reward, 0) > 0 ? '+' : ''}${lit(num(s.reward, 0))} ${text(s.rewardVar) || '?'}`].filter(Boolean).join(' · ');
  },
  warn: (s) => (questsOf(s).length === 0 ? 'Write a quest like “Gather food: food>=10”.' : num(s.reward, 0) !== 0 && !text(s.rewardVar) ? 'Name the variable the reward goes to.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('drawGui', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'questDone', icon: '🏆', label: 'When a quest is done', help: 'Any one quest was completed.', make: () => messageEvent('questDone', '🏆 Quests sends "questDone" to this copy when a quest is done. Your blocks go under this line.') },
    { key: 'allDone', icon: '🎉', label: 'When all are done', help: 'The last quest was completed.', make: () => messageEvent('allDone', '🏆 Quests sends "allDone" when every quest is done. Your blocks go under this line.') },
  ],
};
void flat;
