// behaviours/npcTalker.ts
// ------------------------------------------------------------
// 💬 NPC TALKER: a villager, a shopkeeper, a friendly ant. It stands (or walks a little patrol) and, when the player
// comes near, a speech bubble over it says a line -- the next line each time, or the same, or a random one. It can
// also TRADE: swap what the player pays (a variable: seeds, coins) for a reward (another variable: a key, food).
//
// The events it makes (Custom code, each one explained):
//   ✨ When created      its state (self.vars._npc)
//   🔁 Every frame       the little patrol (a walk to a spot near home, a pause, another) -- it stands while it talks
//   🌇 Every frame, last  who's near: a line starts when someone comes near, ends when they leave; the trade
//   🖌 Draw (in the room) the speech bubble
//   📨 "talk"            the next line now (a tap on it: "When this is tapped" → 📨 Send message "talk" to itself)
//   📨 "trade"           a trade now (Trade: "when told")
//   🚪 When a room starts what it kept dropped; home is here
//
// Lines: one text, lines separated by | ("Hello!|Nice day.|Seeds for a key?"). Each time someone comes near (or it's
// told "talk") it says the next: LINES go in order and stay on the last (once through), or round again (cycle), or at
// random. Trade: Pays (variable) × Cost for Gives (variable) × Reward, in the game's variables or the player's own
// (Variables are in); at most "Stock" times (0: always). Too little to pay: its "can't afford" line; none left: its
// "sold out" line; done: its "thanks" line -- shown a moment in place of the lines.
//
// Its text is kept in self.vars._npc (line number, what it's saying now, until when, its stock used, home).
// It tells the copy 📨 "greeted" (a line starts), "traded", "couldn't trade" (broke or sold out).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const nearOf = (s: Settings) => num(s.near, 90, 0, 10000);
const patrol = (s: Settings) => text(s.move) === 'patrol';
const tradeOn = (s: Settings) => bool(s.trade);
const everyOf = (s: Settings) => num(s.every, 1.5, 0, 60);
/** How long a trade's answer ("thanks", "can't afford") stays up, seconds (GAME TUNING). */
const ANSWER_FOR = 2;
const WHO = (s: Settings) => (text(s.who) ? `game.all(${q(text(s.who))})` : '(game.controlled ? [game.controlled] : [])');
const lineList = (s: Settings) => text(s.lines).split('|').map((l) => l.trim()).filter(Boolean);
const START = '{ n: 0, said: \'\', until: 0, near: false, used: 0, home: null, goal: null, pause: 0, talking: false }';
const N_STATE = `const n = self.vars._npc || (self.vars._npc = ${START});`;
/** (code) A variable read / written where the settings say: the game's variables, or the player's own. */
const varCode = (s: Settings) => text(s.store) === 'player'
  ? lines('const bag = (who) => who.vars;')
  : lines('const bag = () => game.vars;');

function createCode(s: Settings): string {
  return lines(
    '// 💬 NPC talker: what it keeps -- which line is next, what it says now and until when, how much stock it has sold, home',
    '{',
    `  self.vars._npc = ${START};`,
    '  self.vars._npc.home = { x: self.cx, y: self.cy };',
    '}',
  );
}

function stepCode(s: Settings): string {
  const roam = num(s.roam, 60, 0, 5000), sp = num(s.speed, 0.6, 0.05, 20);
  return lines(
    `// 💬 NPC talker: ${patrol(s) ? `a patrol -- to a spot within ${lit(roam)} px of home, a pause, another (${lit(sp)} px a frame); it stands while it talks` : 'it stands where it is'}`,
    '{',
    indent(N_STATE),
    patrol(s)
      ? lines(
        '  const moving = !n.talking && !self.dragging && !self.isControlled;',
        '  if (moving) {',
        '    if (n.pause > 0) { n.pause -= game.dt; self.hspeed = 0; self.vspeed = 0; }',
        '    else {',
        `      if (!n.goal) n.goal = { x: n.home.x + game.random(-${lit(roam)}, ${lit(roam)}), y: n.home.y + game.random(-${lit(roam)}, ${lit(roam)}) };`,
        '      const dx = n.goal.x - self.cx, dy = n.goal.y - self.cy, d = Math.hypot(dx, dy);',
        '      if (d < 3) { n.goal = null; n.pause = game.random(1, 3); self.hspeed = 0; self.vspeed = 0; }',
        `      else { self.hspeed = dx / d * ${lit(sp)}; self.vspeed = dy / d * ${lit(sp)}; }`,
        '    }',
        '  } else if (n.talking) { self.hspeed = 0; self.vspeed = 0; }',
      )
      : '  // (it stands)',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const L = lineList(s), near = nearOf(s), mode = text(s.mode) || 'cycle';
  const cost = num(s.cost, 1, 0, 1e9), reward = num(s.reward, 1, 0, 1e9), stock = num(s.stock, 0, 0, 1e9);
  const on = tradeOn(s), auto = text(s.when) !== 'told';
  return lines(
    '// 💬 NPC talker: who is near -- a line starts when one comes near and ends when it leaves',
    '{',
    indent(N_STATE),
    `  const lines = ${JSON.stringify(L.length ? L : ['...'])};`,
    `  const near = ${WHO(s)}.find((o) => o !== self && o.alive && Math.hypot(o.cx - self.cx, o.cy - self.cy) - (self.w + self.h + o.w + o.h) / 4 <= ${lit(near)}) || null;`,
    '  // the next line',
    '  const nextLine = () => {',
    `    let i = ${mode === 'random' ? 'Math.floor(game.random(0, lines.length)) % lines.length' : mode === 'cycle' ? 'n.n % lines.length' : 'Math.min(n.n, lines.length - 1)'};`,
    '    n.n++;',
    '    return lines[i];',
    '  };',
    '  const say = (t) => { n.said = t; n.until = game.time + ' + lit(ANSWER_FOR) + '; };',
    '  // someone came near / the copy was told "talk"',
    '  if (near && (!n.near || n.talk)) {',
    '    n.talk = false;',
    '    n.said = nextLine(); n.until = Infinity;',
    '    game.send(\'greeted\', self);',
    '  }',
    '  n.talking = !!near;',
    '  if (!near && n.near) n.until = Math.min(n.until, game.time + 0.4);',
    '  n.near = !!near;',
    '  if (n.said && game.time >= n.until) n.said = \'\';',
    on
      ? lines(
        `  // 🤝 trade: ${lit(cost)} ${text(s.pays) || 'coins'} for ${lit(reward)} ${text(s.gives) || 'goods'}${stock > 0 ? `, ${lit(stock)} at most` : ''}`,
        indent(varCode(s)),
        `  const pays = ${q(text(s.pays) || 'coins')}, gives = ${q(text(s.gives) || 'goods')};`,
        '  if (near && (n.deal' + (auto ? ' || n.fresh !== near.id' : '') + ')) {',
        '    n.deal = false;',
        '    n.fresh = near.id;',
        '    const b = bag(near);',
        `    if (${stock > 0 ? `n.used >= ${lit(stock)}` : 'false'}) { say(${q(text(s.soldOut) || 'Sold out!')}); game.send('couldn\\'t trade', self); }`,
        `    else if ((Number(b[pays]) || 0) < ${lit(cost)}) { say(${q(text(s.broke) || 'Not enough, sorry.')}); game.send('couldn\\'t trade', self); }`,
        '    else {',
        `      b[pays] = (Number(b[pays]) || 0) - ${lit(cost)};`,
        `      b[gives] = (Number(b[gives]) || 0) + ${lit(reward)};`,
        '      n.used++;',
        `      say(${q(text(s.thanks) || 'Thank you!')});`,
        '      game.send(\'traded\', self);',
        '    }',
        '  }',
        '  if (!near) n.fresh = null;',
      )
      : '',
    '}',
  );
}

function drawCode(s: Settings): string {
  const size = num(s.size, 14, 6, 80);
  return lines(
    '// 💬 NPC talker: the speech bubble over it',
    '{',
    indent(N_STATE),
    '  if (n.said) {',
    `    const w = Math.max(30, n.said.length * ${lit(size * 0.56)} + 16), h = ${lit(size + 12)};`,
    '    const x = self.cx - w / 2, y = self.y - h - 10;',
    '    draw.rect(x, y, w, h, \'#ffffff\', true);',
    '    draw.rect(x, y, w, h, \'#222222\', false);',
    `    draw.text(n.said, self.cx, y + 6, { size: ${lit(size)}, colour: '#222222', bold: true, align: 'center', valign: 'top', outline: '' });`,
    '  }',
    '}',
  );
}

const roomStartCode = () => lines(
  '// 💬 NPC talker: a room starts: nothing said, home is here',
  '{',
  indent(N_STATE),
  '  n.said = \'\'; n.until = 0; n.near = false; n.goal = null; n.fresh = null;',
  '  n.home = { x: self.cx, y: self.cy };',
  '}',
);
const talkCode = () => lines(
  '// 💬 NPC talker: 📨 "talk" -- the next line now (if someone is near)',
  '{',
  indent(N_STATE),
  '  n.talk = true;',
  '}',
);
const tradeCode = () => lines(
  '// 💬 NPC talker: 📨 "trade" -- a trade now (with the one near)',
  '{',
  indent(N_STATE),
  '  n.deal = true;',
  '}',
);

export const npcTalker: BehaviourDef = {
  id: 'npcTalker',
  icon: '💬',
  name: 'NPC talker',
  group: '🧠 Thinking (AI)',
  what: 'A villager that says a line when the player comes near (the next one each time), and can swap one variable for another.',
  words: 'npc talker talk dialogue speech bubble villager shopkeeper shop trade barter swap exchange merchant say line greet friendly patrol idle quest',
  help: [
    'When the player (or a node you name) comes within its range, a speech bubble over it says a line. Lines are one text split by | : “Hello!|Nice day.|Seeds for a key?”. It says the next one each time someone comes near (cycle or once through), or one at random.',
    'It stands, or walks a small patrol round where it was placed (pausing now and then), and stands still while it talks. For wandering further use 🚶 Wander instead (leave Move on “stands”).',
    'Trade: it takes “Cost” of the variable the player pays from the game’s variables (or the player’s own) and gives “Reward” of another, up to “Stock” times (0: always) — by itself when someone comes near, or when told (📨 “trade”). Too little: its “can’t afford” line; none left: “sold out”.',
    'A tap on it can say the next line: add 📨 Send message “talk” to itself in its “When this is tapped”. It sends this copy 📨 greeted, traded and couldn’t trade.',
  ],
  settings: [
    { key: 'who', label: 'Talks to', kind: 'object', default: '', blank: 'the player (🎮)' },
    { key: 'near', label: 'Speaks from (px)', kind: 'number', default: 90, min: 0, max: 10000, hint: 'From its edge to the other’s.' },
    { key: 'lines', label: 'Lines (separate with |)', kind: 'text', default: 'Hello there!|Nice day, isn’t it?' },
    { key: 'mode', label: 'Next line', kind: 'choice', default: 'cycle', options: [['cycle', '🔁 in order, round again'], ['once', '➡ in order, then the last one stays'], ['random', '🎲 at random']] },
    { key: 'size', label: 'Text size', kind: 'number', default: 14, min: 6, max: 80 },
    { key: 'move', label: 'Moves', kind: 'choice', default: 'stay', options: [['stay', '🧍 it stands'], ['patrol', '🚶 a small patrol round home']] },
    { key: 'roam', label: 'Patrols within (px)', kind: 'number', default: 60, min: 0, max: 5000, shown: (s) => patrol(s) },
    { key: 'speed', label: 'Walks at (px a frame)', kind: 'number', default: 0.6, min: 0.05, max: 20, shown: (s) => patrol(s) },
    { key: 'trade', label: 'Trades', kind: 'bool', default: false },
    { key: 'when', label: 'A trade happens', kind: 'choice', default: 'auto', options: [['auto', '🤝 when someone comes near'], ['told', '📨 when told (“trade”)']], shown: (s) => tradeOn(s) },
    { key: 'store', label: 'Variables are in', kind: 'choice', default: 'game', options: [['game', '🌍 the game’s variables'], ['player', '🎮 the player’s own']], shown: (s) => tradeOn(s) },
    { key: 'pays', label: 'Takes (variable)', kind: 'text', default: 'coins', shown: (s) => tradeOn(s) },
    { key: 'cost', label: 'Takes how many', kind: 'number', default: 1, min: 0, max: 1000000000, shown: (s) => tradeOn(s) },
    { key: 'gives', label: 'Gives (variable)', kind: 'text', default: 'goods', shown: (s) => tradeOn(s) },
    { key: 'reward', label: 'Gives how many', kind: 'number', default: 1, min: 0, max: 1000000000, shown: (s) => tradeOn(s) },
    { key: 'stock', label: 'Stock (trades it can make)', kind: 'number', default: 0, min: 0, max: 1000000000, shown: (s) => tradeOn(s), hint: '0: no end.' },
    { key: 'thanks', label: 'Says after a trade', kind: 'text', default: 'Thank you!', shown: (s) => tradeOn(s) },
    { key: 'broke', label: 'Says if they can’t afford it', kind: 'text', default: 'Not enough, sorry.', shown: (s) => tradeOn(s) },
    { key: 'soldOut', label: 'Says when it’s sold out', kind: 'text', default: 'Sold out!', shown: (s) => tradeOn(s) },
  ],
  summary: (s) => [
    `says ${lineList(s).length || 0} line${lineList(s).length === 1 ? '' : 's'} within ${lit(nearOf(s))} px`,
    patrol(s) ? 'patrols' : '',
    tradeOn(s) ? `trades ${lit(num(s.cost, 1, 0, 1e9))} ${text(s.pays) || 'coins'} for ${lit(num(s.reward, 1, 0, 1e9))} ${text(s.gives) || 'goods'}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) =>
    !lineList(s).length ? 'It has no lines to say: type some in Lines (separate them with |).'
      : tradeOn(s) && text(s.pays) && text(s.pays) === text(s.gives) ? 'It takes and gives the same variable: a trade changes nothing.'
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('message', [code(talkCode())], 'talk'),
    ...(tradeOn(s) ? [event('message', [code(tradeCode())], 'trade')] : []),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'greeted', icon: '👋', label: 'When it greets someone', help: 'A line starts: a sound, a wave.', make: () => messageEvent('greeted', '💬 NPC talker sends "greeted" to this copy each time it starts a line.\nYour blocks go under this line.') },
    { key: 'traded', icon: '🤝', label: 'When it trades', help: 'A trade went through: a sound, sparkles.', shown: (s) => tradeOn(s), make: () => messageEvent('traded', '💬 NPC talker sends "traded" to this copy when a trade goes through.\nYour blocks go under this line.') },
  ],
};
