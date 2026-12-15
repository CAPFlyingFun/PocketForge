// behaviours/dialogueChoices.ts
// ------------------------------------------------------------
// 🗨 DIALOGUE CHOICES: an NPC that talks WITH the player. A speech box on the screen shows what it says and 2-4 choices;
// the player taps one (or presses 1-4) and something happens: a game variable changes, a 📨 message is sent, a quest
// variable starts, or the conversation jumps to another node. Nothing else is paused: the game goes on behind the box.
//
// The conversation is one text. A NODE is a line (separate nodes with a new line or ;;). A node is
//     [name] What it says|Choice label:actions|Choice label:actions
// - [name] is optional (the first node is where it starts; a name lets a choice jump to it).
// - a choice is "label:actions" (split at the FIRST colon); actions are separated by & and run in order:
//     end              close the box (the default when nothing else says where to go)
//     stay             keep the same node open
//     goto:name  (or just the name of a node)    jump to that node
//     var=5  var+=1  var-=2  var=true  var=hello  set a GAME VARIABLE (coins-=5 & key+=1)
//     give:item  give:item*3                     add 1 (or 3) to a game variable
//     quest:name                                 start a quest variable: set it to 1 unless it is already above 0
//     send:message  send:message>Name            a 📨 message to this copy (or to the nodes called Name)
//   "Hello!|Buy:coins-=1&key+=1|Leave:end"  -- one node, two choices.
//   "[start] Hi!|Shop:shop|Quest:quest:find&end\n[shop] Seeds 1 coin|Buy:coins-=1&seeds+=1&stay|Back:start"
// - {coins} in a line or a label shows that game variable's value.
// A node with no choices just says its line (a tap in the box, or key 1, closes it). More than 4 choices: the first 4.
//
// When it opens: when the player comes near (near), when the key is pressed near it (key), or only when told (📨 "talk").
// It closes when a choice ends it, or when the player walks away (not when told).
//
// The events it makes (Custom code, each one explained):
//   ✨ When created        what it keeps (self.vars._dlg: open, node, near)
//   🌇 Every frame, last   who's near, the box opens / closes, keys 1-4 choose
//   👆 Screen is tapped    a tap on a choice chooses it
//   🖼 Draw (screen)       the speech box
//   📨 "talk"              open the conversation now (a tap on the NPC: "When tapped" → 📨 Send message "talk" to itself)
//   🚪 When a room starts  closed
// It tells the copy 📨 "talked" (opens), "chose" (any choice) and "closed".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

export type DialogueAct =
  | { t: 'end' }
  | { t: 'stay' }
  | { t: 'goto'; to: string }
  | { t: 'set'; name: string; op: '=' | '+=' | '-='; v: number | string | boolean }
  | { t: 'give'; name: string; n: number }
  | { t: 'quest'; name: string }
  | { t: 'send'; msg: string; to: string };
export interface DialogueChoice { label: string; acts: DialogueAct[] }
export interface DialogueNode { name: string; text: string; choices: DialogueChoice[] }
export interface Dialogue { nodes: DialogueNode[]; problems: string[] }

export const MAX_CHOICES = 4;
const DEFAULT = 'Hello, traveller! Want a key?|Buy one (1 coin):coins-=1&key+=1|Not now:end';

function parseAct(raw: string, names: Set<string>, problems: string[]): DialogueAct | null {
  const t = raw.trim();
  if (!t) return null;
  const low = t.toLowerCase();
  if (low === 'end' || low === 'close') return { t: 'end' };
  if (low === 'stay') return { t: 'stay' };
  let m = /^goto\s*:\s*(.+)$/i.exec(t);
  if (m) return { t: 'goto', to: m[1].trim() };
  m = /^send\s*:\s*([^>]+?)\s*(?:>\s*(.+))?$/i.exec(t);
  if (m) return { t: 'send', msg: m[1].trim(), to: (m[2] || '').trim() };
  m = /^quest\s*:\s*(.+)$/i.exec(t);
  if (m) return { t: 'quest', name: m[1].trim() };
  m = /^give\s*:\s*(.+?)\s*(?:\*\s*(-?\d+(?:\.\d+)?))?$/i.exec(t);
  if (m) return { t: 'give', name: m[1].trim(), n: m[2] === undefined ? 1 : Number(m[2]) };
  m = /^([A-Za-z_][\w ]*?)\s*(\+=|-=|=)\s*(.*)$/.exec(t);
  if (m) {
    const op = m[2] as '=' | '+=' | '-=', raw2 = m[3].trim();
    const v: number | string | boolean = /^(true|false)$/i.test(raw2) ? raw2.toLowerCase() === 'true' : raw2 !== '' && Number.isFinite(Number(raw2)) ? Number(raw2) : raw2;
    return { t: 'set', name: m[1].trim(), op, v };
  }
  if (names.has(t)) return { t: 'goto', to: t };
  problems.push(`"${t}" is not an action or a node`);
  return null;
}

/** The conversation from its words (see the top of this file). Never throws; what it could not read is in `problems`. */
export function parseDialogue(src: string): Dialogue {
  const problems: string[] = [];
  const rawNodes = String(src ?? '').split(/\r?\n|;;/).map((l) => l.trim()).filter(Boolean);
  const heads = rawNodes.map((l, i) => {
    const m = /^\[([^\]]+)\]\s*(.*)$/.exec(l);
    return { name: m ? m[1].trim() : i === 0 ? 'start' : `n${i + 1}`, body: m ? m[2] : l };
  });
  const names = new Set(heads.map((h) => h.name));
  const nodes: DialogueNode[] = heads.map((h) => {
    const parts = h.body.split('|');
    const choices: DialogueChoice[] = [];
    for (const p of parts.slice(1)) {
      const c = p.indexOf(':');
      const label = (c < 0 ? p : p.slice(0, c)).trim();
      if (!label) continue;
      const acts: DialogueAct[] = [];
      if (c >= 0) for (const a of p.slice(c + 1).split('&')) { const act = parseAct(a, names, problems); if (act) acts.push(act); }
      for (const a of acts) if (a.t === 'goto' && !names.has(a.to)) problems.push(`"${label}" jumps to "${a.to}", which is not a node`);
      choices.push({ label, acts });
    }
    if (choices.length > MAX_CHOICES) problems.push(`"${parts[0].trim().slice(0, 20)}" has ${choices.length} choices: only the first ${MAX_CHOICES} are shown`);
    return { name: h.name, text: parts[0].trim(), choices: choices.slice(0, MAX_CHOICES) };
  });
  return { nodes, problems };
}

const dialogueOf = (s: Settings) => parseDialogue(text(s.dialogue));
const nearOf = (s: Settings) => num(s.near, 90, 0, 10000);
const whenOf = (s: Settings) => (['near', 'key', 'told'].includes(text(s.when)) ? text(s.when) : 'near');
const keyOf = (s: Settings) => text(s.key) || 'E';
const sizeOf = (s: Settings) => num(s.size, 14, 8, 60);
const WHO = (s: Settings) => (text(s.who) ? `game.all(${q(text(s.who))})` : '(game.controlled ? [game.controlled] : [])');

/** (code) What the events share: its state, the conversation, the box's layout, choosing, opening, closing. */
function sharedCode(s: Settings): string {
  const d = dialogueOf(s), size = sizeOf(s), top = text(s.place) === 'top', speaker = text(s.speaker);
  const nodes: Record<string, { text: string; choices: DialogueChoice[] }> = {};
  for (const n of d.nodes) nodes[n.name] = { text: n.text, choices: n.choices };
  return lines(
    "const n = self.vars._dlg || (self.vars._dlg = { open: false, node: '', near: false, done: false, talk: false });",
    `const nodes = ${JSON.stringify(nodes)};`,
    `const cur = n.open ? (nodes[n.node] || null) : null;`,
    '// {coins} in a line shows that game variable',
    "const fill = (t) => String(t).replace(/\\{([^}]+)\\}/g, (m, k) => (game.vars[k.trim()] === undefined ? m : game.vars[k.trim()]));",
    '// the box: where it is, its lines, and one rectangle for each choice (the same for drawing and for tapping)',
    'const lay = () => {',
    `  const size = ${lit(size)}, lh = size + 4, bh = size + 16, W = Math.min(game.width - 20, 380);`,
    '  const per = Math.max(8, Math.floor((W - 24) / (size * 0.56)));',
    '  const rows = []; let ln = \'\';',
    '  for (const w of fill(cur.text).split(\' \')) { if (ln && (ln + \' \' + w).length > per) { rows.push(ln); ln = w; } else ln = ln ? ln + \' \' + w : w; }',
    '  if (ln) rows.push(ln);',
    `  const head = ${speaker ? 'lh' : '0'}, k = cur.choices.length;`,
    '  const H = 12 + head + rows.length * lh + 8 + (k ? k * (bh + 6) : lh) + 4;',
    `  const x = (game.width - W) / 2, y = ${top ? '10' : 'game.height - H - 10'};`,
    '  const y0 = y + 12 + head + rows.length * lh + 8;',
    '  const rects = cur.choices.map((c, i) => ({ x: x + 10, y: y0 + i * (bh + 6), w: W - 20, h: bh }));',
    '  return { x, y, W, H, rows, rects, lh, bh, size };',
    '};',
    'const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;',
    '// the open box closes',
    'const closeIt = () => { if (n.open) { n.open = false; n.done = true; game.send(\'closed\', self); } };',
    'const openIt = () => { if (!n.open) { n.open = true; n.node = ' + q(d.nodes[0]?.name ?? 'start') + '; game.send(\'talked\', self); } };',
    '// choice i was picked: its actions run in order, then the box closes (unless it says stay / goto)',
    'const choose = (i) => {',
    '  const ch = cur && cur.choices[i];',
    '  if (!ch) return;',
    '  let go = \'\', stay = false;',
    '  for (const a of ch.acts) {',
    "    if (a.t === 'goto') go = a.to;",
    "    else if (a.t === 'stay') stay = true;",
    "    else if (a.t === 'set') { const v = a.op === '=' ? a.v : (Number(game.vars[a.name]) || 0) + (a.op === '+=' ? 1 : -1) * (Number(a.v) || 0); game.vars[a.name] = v; }",
    "    else if (a.t === 'give') game.vars[a.name] = (Number(game.vars[a.name]) || 0) + a.n;",
    "    else if (a.t === 'quest') { if (!(Number(game.vars[a.name]) > 0)) game.vars[a.name] = 1; }",
    "    else if (a.t === 'send') game.send(a.msg, a.to ? a.to : self);",
    '  }',
    "  game.send('chose', self);",
    '  if (go && nodes[go]) n.node = go;',
    '  else if (!stay) closeIt();',
    '};',
  );
}

function createCode(): string {
  return lines(
    '// 🗨 Dialogue choices: what it keeps -- is the box open, which node, is someone near',
    "self.vars._dlg = { open: false, node: '', near: false, done: false, talk: false };",
  );
}

function stepEndCode(s: Settings): string {
  const near = nearOf(s), when = whenOf(s), key = keyOf(s);
  return lines(
    `// 🗨 Dialogue choices: who is near, the box opens / closes (${when === 'near' ? 'when someone comes near' : when === 'key' ? `the ${key} key near it` : 'when told "talk"'}); keys 1-${MAX_CHOICES} choose`,
    '{',
    indent(sharedCode(s)),
    `  const near = ${WHO(s)}.find((o) => o !== self && o.alive && Math.hypot(o.cx - self.cx, o.cy - self.cy) - (self.w + self.h + o.w + o.h) / 4 <= ${lit(near)}) || null;`,
    '  if (near && !n.near) {',
    '    n.near = true;',
    when === 'near' ? '    if (!n.done) openIt();' : '    // (it waits to be asked)',
    '  }',
    '  if (!near && n.near) {',
    '    n.near = false; n.done = false;',
    when === 'told' ? '    // (told: it stays open)' : '    closeIt();',
    '  }',
    when === 'key' ? `  if (near && !n.open && game.keyPressed(${q(key)})) openIt();` : '',
    '  if (n.talk) { n.talk = false; if (' + (when === 'told' ? 'true' : 'near') + ') openIt(); }',
    '  // keys 1-4',
    '  if (n.open && cur) {',
    '    if (!cur.choices.length) { if (game.keyPressed(\'1\') || game.keyPressed(\'Space\')) closeIt(); }',
    `    else for (let i = 0; i < cur.choices.length && i < ${MAX_CHOICES}; i++) { if (game.keyPressed(String(i + 1))) { choose(i); break; } }`,
    '  }',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🗨 Dialogue choices: a tap on a choice picks it (a tap in a box with no choices closes it)',
    '{',
    indent(sharedCode(s)),
    '  if (n.open && cur) {',
    '    const P = game.pointerScreen || game.pointer;',
    '    const L = lay();',
    '    const i = L.rects.findIndex((r) => inside(r, P));',
    '    if (i >= 0) choose(i);',
    '    else if (!cur.choices.length && inside({ x: L.x, y: L.y, w: L.W, h: L.H }, P)) closeIt();',
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const speaker = text(s.speaker);
  return lines(
    '// 🗨 Dialogue choices: the speech box on the screen',
    '{',
    indent(sharedCode(s)),
    '  if (n.open && cur) {',
    '    const L = lay();',
    '    const P = game.pointerScreen || game.pointer;',
    "    draw.alpha = 0.88; draw.rect(L.x, L.y, L.W, L.H, '#101820', true); draw.alpha = 1;",
    "    draw.rect(L.x, L.y, L.W, L.H, '#ffd166', false);",
    speaker && `    draw.text(${q(speaker)}, L.x + 12, L.y + 8, { size: L.size, colour: '#ffd166', bold: true, align: 'left', valign: 'top', outline: '' });`,
    `    L.rows.forEach((r, i) => draw.text(r, L.x + 12, L.y + 12 + ${speaker ? 'L.lh' : '0'} + i * L.lh, { size: L.size, colour: '#ffffff', align: 'left', valign: 'top', outline: '' }));`,
    '    cur.choices.forEach((c, i) => {',
    '      const r = L.rects[i], hot = inside(r, P) && game.pointer.down;',
    "      draw.rect(r.x, r.y, r.w, r.h, hot ? '#3d7ab8' : '#22384d', true);",
    "      draw.rect(r.x, r.y, r.w, r.h, '#8fb8de', false);",
    "      draw.text((i + 1) + '. ' + fill(c.label), r.x + 10, r.y + r.h / 2, { size: L.size, colour: '#ffffff', align: 'left', valign: 'middle', outline: '' });",
    '    });',
    "    if (!cur.choices.length) draw.text('(tap to close)', L.x + L.W - 10, L.y + L.H - 8, { size: L.size - 2, colour: '#8896a6', align: 'right', valign: 'bottom', outline: '' });",
    '  }',
    '}',
  );
}

const roomStartCode = () => lines(
  '// 🗨 Dialogue choices: a room starts: the box is closed',
  "self.vars._dlg = { open: false, node: '', near: false, done: false, talk: false };",
);
const talkCode = () => lines(
  '// 🗨 Dialogue choices: 📨 "talk" -- open the conversation now',
  "if (!self.vars._dlg) self.vars._dlg = { open: false, node: '', near: false, done: false, talk: false };",
  'self.vars._dlg.talk = true;',
);

export const dialogueChoices: BehaviourDef = {
  id: 'dialogueChoices',
  icon: '🗨',
  name: 'Dialogue choices',
  group: '🧠 Thinking (AI)',
  what: 'A speech box with what an NPC says and 2-4 choices to tap (or press 1-4): set a variable, send a message, start a quest, or jump on in the conversation.',
  words: 'dialogue dialog choices choice conversation menu reply replies option options branching branch choose pick answer question speech box npc talk tap quest node jump',
  help: [
    'Write the conversation as text. One node per line (or split by ;;): “What it says|Choice:actions|Choice:actions”. “Hello!|Buy:coins-=1&key+=1|Leave:end” is one node with two choices.',
    'Name a node with [name] at the start of its line, and a choice can jump to it: “[start] Hi!|Shop:shop|Bye:end” then “[shop] Seeds for 1 coin|Buy:coins-=1&seeds+=1&stay|Back:start”.',
    'Actions, joined with &: end · stay · goto:node (or just the node’s name) · var=5, var+=1, var-=2 (a game variable) · give:item, give:item*3 · quest:name (starts it: sets it to 1) · send:message or send:message>Name (a 📨 message).',
    'It opens when the player comes near, or when a key is pressed near it, or only when told (add 📨 Send message “talk” to itself under “When this is tapped”). The player taps a choice or presses 1–4. Nothing else is paused. It sends this copy 📨 talked, chose and closed.',
  ],
  settings: [
    { key: 'dialogue', label: 'Conversation (see Help)', kind: 'text', default: DEFAULT },
    { key: 'speaker', label: 'Name shown on the box', kind: 'text', default: '' },
    { key: 'who', label: 'Talks to', kind: 'object', default: '', blank: 'the player (🎮)' },
    { key: 'near', label: 'Speaks from (px)', kind: 'number', default: 90, min: 0, max: 10000, hint: 'From its edge to the other’s.' },
    { key: 'when', label: 'It opens', kind: 'choice', default: 'near', options: [['near', '🚶 when someone comes near'], ['key', '⌨️ when a key is pressed near it'], ['told', '📨 only when told (“talk”)']] },
    { key: 'key', label: 'Key', kind: 'text', default: 'E', shown: (s) => whenOf(s) === 'key' },
    { key: 'place', label: 'Box is at', kind: 'choice', default: 'bottom', options: [['bottom', '⬇ the bottom of the screen'], ['top', '⬆ the top of the screen']] },
    { key: 'size', label: 'Text size', kind: 'number', default: 14, min: 8, max: 60 },
  ],
  summary: (s) => {
    const d = dialogueOf(s), k = d.nodes.reduce((a, n) => a + n.choices.length, 0);
    return [`${d.nodes.length} node${d.nodes.length === 1 ? '' : 's'}, ${k} choice${k === 1 ? '' : 's'}`, whenOf(s) === 'near' ? `opens within ${lit(nearOf(s))} px` : whenOf(s) === 'key' ? `opens with ${keyOf(s)}` : 'opens when told'].join(' · ');
  },
  warn: (s) => {
    const d = dialogueOf(s);
    return !d.nodes.length ? 'Write what it says, then choices: “Hello!|Buy:coins-=1|Leave:end”.' : d.problems[0] ?? null;
  },
  events: (s) => [
    event('create', [code(createCode())]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
    event('drawGui', [code(drawCode(s))]),
    event('message', [code(talkCode())], 'talk'),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'talked', icon: '🗨', label: 'When the box opens', help: 'The conversation started: a sound.', make: () => messageEvent('talked', '🗨 Dialogue choices sends "talked" to this copy when its box opens.\nYour blocks go under this line.') },
    { key: 'chose', icon: '👆', label: 'When a choice is picked', help: 'Any choice was picked.', make: () => messageEvent('chose', '🗨 Dialogue choices sends "chose" to this copy when a choice is picked.\nYour blocks go under this line.') },
    { key: 'closed', icon: '💤', label: 'When the box closes', help: 'The conversation ended or the player walked away.', make: () => messageEvent('closed', '🗨 Dialogue choices sends "closed" to this copy when its box closes.\nYour blocks go under this line.') },
  ],
};
void bool;
