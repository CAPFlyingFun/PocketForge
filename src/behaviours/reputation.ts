// behaviours/reputation.ts
// ------------------------------------------------------------
// ⚖️ REPUTATION: how much each faction (or NPC) likes the player, on one controller node. Factions are a list with a
// starting standing:  "Guild:10, Bandits:-40, Villagers"  (split by , ; or a new line; "Name:start", start optional = 0).
// Standing is kept in the game variable rep_<Name> (clamped -100..100) and its tier in rep_<Name>_tier:
//   hostile / unfriendly / neutral / friendly / ally   (the thresholds are settings)
// Standing changes by messages this node gets -- the ones listed in "Messages", each "<word> <Name> <number>":
//   "rep Guild +5", "like Guild 5", "dislike Bandits 10" (dislike / hate / anger take it away), "rep Bandits -5".
// (Anything else can also just change the game variable rep_<Name>; it is checked 4 times a second.)
// When a tier changes it sends 📨 "tier changed <Name> <tier>" (and 📨 "tier changed").
// Optional: this object's variable `hostile` = 1 while the watched faction is hostile (else 0); a game variable with a
// shop discount (percent) that grows with standing (0 at neutral up to the maximum at 100); a small list on screen,
// shown or hidden with a key.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

export interface Faction { name: string; start: number }
export interface RepChange { message: string; name: string; delta: number }
export const TIERS = ['hostile', 'unfriendly', 'neutral', 'friendly', 'ally'] as const;
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const clamp = (n: number) => Math.max(-100, Math.min(100, n));

/** The factions from their words ("Guild:10, Bandits:-40, Villagers"). */
export function parseFactions(t: string): Faction[] {
  const out: Faction[] = [];
  for (const raw of String(t ?? '').split(/[;,\n]+/)) {
    const m = /^([^:]+?)\s*(?::\s*(-?\d+(?:\.\d+)?))?$/.exec(raw.trim());
    if (!m || !m[1].trim()) continue;
    const name = m[1].trim();
    if (out.some((f) => f.name === name)) continue;
    out.push({ name, start: clamp(m[2] === undefined ? 0 : Number(m[2])) });
  }
  return out;
}
/** The standing messages ("rep Guild +5", "dislike Bandits 10"). Only for factions in the list. */
export function parseChanges(t: string, factions: Faction[]): RepChange[] {
  const out: RepChange[] = [];
  for (const raw of String(t ?? '').split(/[;,\n]+/)) {
    const m = /^(rep|like|dislike|hate|anger)\s+(.+?)\s+([+-]?\d+(?:\.\d+)?)$/i.exec(raw.trim());
    if (!m) continue;
    const name = m[2].trim();
    if (!factions.some((f) => f.name === name)) continue;
    const bad = /^(dislike|hate|anger)$/i.test(m[1]);
    out.push({ message: raw.trim().replace(/\s+/g, ' '), name, delta: bad ? -Math.abs(Number(m[3])) : Number(m[3]) });
  }
  return out;
}
/** The tier of a standing (pure twin of what the node runs). */
export function tierOf(v: number, hostileBelow = -50, unfriendlyBelow = -10, friendlyFrom = 10, allyFrom = 50): string {
  return v < hostileBelow ? 'hostile' : v < unfriendlyBelow ? 'unfriendly' : v >= allyFrom ? 'ally' : v >= friendlyFrom ? 'friendly' : 'neutral';
}
/** A faction's game-variable name. */
export const repVar = (name: string) => 'rep_' + name.replace(/[^\w]+/g, '_');

const DEFAULT = 'Guild:10, Bandits:-40, Villagers';
const DEFAULT_MSGS = 'rep Guild +5, rep Guild -5, rep Bandits +5, rep Bandits -5, rep Villagers +5, rep Villagers -5';
const facOf = (s: Settings) => parseFactions(text(s.factions));
const focusOf = (s: Settings) => { const f = facOf(s); return f.find((x) => x.name === text(s.focus)) || f[0]; };
const th = (s: Settings) => {
  const h = num(s.hostileBelow, -50, -100, 100), u = num(s.unfriendlyBelow, -10, -100, 100), f = num(s.friendlyFrom, 10, -100, 100), a = num(s.allyFrom, 50, -100, 100);
  return [h, u, f, a] as const;
};

function createCode(s: Settings): string {
  const [h, u, f, a] = th(s);
  return lines(
    `// ⚖️ Reputation: ${facOf(s).length} faction${facOf(s).length === 1 ? '' : 's'}`,
    'const R = self.vars._rep = { list: ' + JSON.stringify(facOf(s).map((x) => ({ ...x, v: repVar(x.name) }))) + ', last: {}, at: -1, show: ' + (s.hud === true ? 'true' : 'false') + ' };',
    `R.tier = (v) => (v < ${lit(h)} ? 'hostile' : v < ${lit(u)} ? 'unfriendly' : v >= ${lit(a)} ? 'ally' : v >= ${lit(f)} ? 'friendly' : 'neutral');`,
    'R.add = (name, d) => {',
    '  const x = R.list.find((o) => o.name === name); if (!x) return;',
    '  const cur = typeof game.vars[x.v] === \'number\' ? game.vars[x.v] : x.start;',
    '  game.vars[x.v] = Math.max(-100, Math.min(100, cur + d));',
    '  R.sync();',
    '};',
    'R.sync = () => {',
    '  for (const x of R.list) {',
    '    if (typeof game.vars[x.v] !== \'number\') game.vars[x.v] = x.start;',
    '    const v = game.vars[x.v] = Math.max(-100, Math.min(100, Number(game.vars[x.v]) || 0));',
    '    const t = R.tier(v);',
    '    game.vars[x.v + \'_tier\'] = t;',
    '    if (R.last[x.name] !== undefined && R.last[x.name] !== t) { game.send(\'tier changed \' + x.name + \' \' + t, self); game.send(\'tier changed\', self); }',
    '    R.last[x.name] = t;',
    '  }',
    text(s.hostileVar) !== 'off' && s.hostile === true && focusOf(s) ? `  self.vars.hostile = R.last[${q(focusOf(s).name)}] === 'hostile' ? 1 : 0;` : '',
    num(s.discountMax, 0, 0, 100) > 0 && focusOf(s) ? `  game.vars[${q(text(s.discountVar) || 'discount')}] = Math.round(Math.max(0, Number(game.vars[${q(repVar(focusOf(s).name))}]) || 0) / 100 * ${lit(num(s.discountMax, 0, 0, 100))} * 100) / 100;` : '',
    '};',
    'R.sync();',
  );
}

function stepCode(s: Settings): string {
  const key = text(s.key);
  return lines(
    '// ⚖️ Reputation: checked 4 times a second (so a script changing rep_<Name> is noticed too)',
    'const R = self.vars._rep;',
    'if (R) {',
    key && `  if (game.keyPressed(${q(key)})) R.show = !R.show; // ⌨️ show / hide the list`,
    '  if (R.at < 0 || game.time < R.at || game.time - R.at >= 0.25) { R.at = game.time; R.sync(); }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const w = num(s.width, 180, 100, 500), title = text(s.title) || '⚖️ Standing';
  return lines(
    '// ⚖️ Reputation: the small list in a screen corner',
    'const R = self.vars._rep;',
    'if (R && R.show) {',
    `  const W = ${lit(w)}, line = 18, H = 26 + R.list.length * line;`,
    `  const at = draw.anchor(${q(CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tr')}, 10, 10, W, H);`,
    "  draw.alpha = 0.7; draw.rect(at.x, at.y, W, H, '#101820', true); draw.alpha = 1;",
    `  draw.text(${q(title)}, at.x + 8, at.y + 4, { size: 14, colour: '#ffd166', font: 'rounded', outline: '#000a' });`,
    '  R.list.forEach((x, i) => {',
    '    const v = Number(game.vars[x.v]) || 0, t = R.tier(v);',
    "    const c = t === 'hostile' ? '#ff6b6b' : t === 'unfriendly' ? '#ffa94d' : t === 'friendly' ? '#a9e34b' : t === 'ally' ? '#69db7c' : '#ffffff';",
    "    draw.text(x.name + ': ' + Math.round(v) + ' ' + t, at.x + 8, at.y + 26 + i * line, { size: 12, colour: c, outline: '#000a' });",
    '  });',
    '}',
  );
}

export const reputation: BehaviourDef = {
  id: 'reputation',
  icon: '⚖️',
  name: 'Reputation (factions)',
  group: '🧠 Thinking (AI)',
  what: 'Faction / NPC standing from -100 to 100 with named tiers, changed by messages like “rep Guild +5”. Can make this object hostile, give a shop discount, and show a small list.',
  words: 'reputation standing faction factions favour favor reputation tier hostile unfriendly neutral friendly ally relationship like dislike discount karma loyalty',
  help: [
    'Put it on any ONE node (a controller). Factions: “Guild:10, Bandits:-40, Villagers” (name:starting standing).',
    'Standing is the game variable rep_<Name> (-100..100); its tier (hostile / unfriendly / neutral / friendly / ally) is rep_<Name>_tier. Change the variable yourself and it is noticed.',
    'Messages it listens for are listed in “Messages”: “rep Guild +5”, “like Guild 5”, “dislike Bandits 10” (dislike / hate / anger take away). Send them from other nodes with 📨 Send message.',
    'When a tier changes it sends 📨 “tier changed <Name> <tier>” (and 📨 “tier changed”).',
    'Optional: this object’s variable hostile = 1 while the watched faction is hostile; a game variable with a shop discount (%) that grows with standing; a small list on screen with a key to toggle.',
  ],
  settings: [
    { key: 'factions', label: 'Factions (Name:start, …)', kind: 'text', default: DEFAULT },
    { key: 'messages', label: 'Messages (word Name ±number, …)', kind: 'text', default: DEFAULT_MSGS, hint: 'word: rep, like, dislike, hate, anger.' },
    { key: 'hostileBelow', label: 'Hostile below', kind: 'number', default: -50, min: -100, max: 100 },
    { key: 'unfriendlyBelow', label: 'Unfriendly below', kind: 'number', default: -10, min: -100, max: 100 },
    { key: 'friendlyFrom', label: 'Friendly from', kind: 'number', default: 10, min: -100, max: 100 },
    { key: 'allyFrom', label: 'Ally from', kind: 'number', default: 50, min: -100, max: 100 },
    { key: 'focus', label: 'Watched faction (hostile, discount)', kind: 'text', default: '', hint: 'Blank: the first one.' },
    { key: 'hostile', label: 'Set my hostile variable when hostile', kind: 'bool', default: false },
    { key: 'discountMax', label: 'Shop discount at standing 100 (%)', kind: 'number', default: 0, min: 0, max: 100, hint: '0: none.' },
    { key: 'discountVar', label: 'Discount goes to (game variable)', kind: 'text', default: 'discount', shown: (s) => num(s.discountMax, 0) > 0 },
    { key: 'hud', label: 'Show the list', kind: 'bool', default: false },
    { key: 'key', label: 'Key to show / hide the list', kind: 'text', default: '', hint: 'e.g. R. Blank: none.' },
    { key: 'title', label: 'List title', kind: 'text', default: '⚖️ Standing' },
    { key: 'corner', label: 'Corner', kind: 'choice', default: 'tr', options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'width', label: 'Width (px)', kind: 'number', default: 180, min: 100, max: 500 },
  ],
  summary: (s) => {
    const n = facOf(s).length;
    return [`${n} faction${n === 1 ? '' : 's'}`, s.hostile === true && 'hostile flag', num(s.discountMax, 0) > 0 && `🏷 up to ${lit(num(s.discountMax, 0))}% off`].filter(Boolean).join(' · ');
  },
  warn: (s) => (facOf(s).length === 0 ? 'Write factions like “Guild:10, Bandits:-40”.' : text(s.focus) && !facOf(s).some((f) => f.name === text(s.focus)) ? 'The watched faction is not in the list.' : null),
  events: (s) => {
    const out = [event('create', [code(createCode(s))]), event('step', [code(stepCode(s))]), event('drawGui', [code(drawCode(s))])];
    const seen = new Set<string>();
    for (const c of parseChanges(text(s.messages), facOf(s))) {
      if (seen.has(c.message)) continue;
      seen.add(c.message);
      out.push(event('message', [code(lines(`// ⚖️ Reputation: "${c.message.replace(/[\r\n]/g, ' ')}"`, `if (self.vars._rep) self.vars._rep.add(${q(c.name)}, ${lit(c.delta)});`))], c.message));
    }
    return out;
  },
  optional: [
    { key: 'tierChanged', icon: '⚖️', label: 'When a tier changes', help: 'Any faction moved to another tier. (Per faction: 📨 “tier changed <Name> <tier>”.)', make: () => messageEvent('tier changed', '⚖️ Reputation sends "tier changed" when a faction moves to another tier.\nYour blocks go under this line.') },
  ],
};
