// behaviours/timingMinigame.ts
// ------------------------------------------------------------
// 🎣 TIMING MINIGAME: a reusable skill check (fishing, lockpicking, mining, hacking). A bar is drawn on the screen with a
// cursor sliding back and forth and a green TARGET ZONE; press the key (default Space) or tap when the cursor is inside it.
//   - Every hit needs the cursor in the zone; "Hits to win" hits win it. A miss costs one of the TRIES (misses allowed).
//   - DIFFICULTY RAMP: after each hit the cursor gets faster and the zone narrower by this many percent, and the zone jumps.
//   - It starts when this copy gets the message "start minigame" (always), and also -- "Starts by" -- when the controlled
//     one touches it, or presses a key near it. Nothing is drawn or counted while it is not running.
//   - It ends with 📨 "minigame won" or 📨 "minigame lost" (sent to this copy); each hit / miss also sends
//     "minigame hit" / "minigame miss". On a win, "Reward variable" (if named) goes up by "Reward amount" (a game variable,
//     or the controlled one's own variable of that name).
// What it keeps: self.vars._tm = { on, pos, dir, round, hits, miss, zc, zw, speed, hit, note, noteUntil, armed, near, who }
// Events (Custom code): ✨ created, 📨 "start minigame", 🌇 every frame (cursor, key, start), 👆 screen tapped, 🖼 draw (screen).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const how = (s: Settings) => text(s.how) || 'message';
const needOf = (s: Settings) => Math.floor(num(s.hitsToWin, 3, 1, 20));
const triesOf = (s: Settings) => Math.floor(num(s.tries, 3, 1, 20));
const keyOf = (s: Settings) => text(s.key) || 'Space';

/** Shared helpers (start, judge, round setup), declared inside the code of each event that uses them. */
function toolsCode(s: Settings): string {
  const zone = num(s.zone, 20, 3, 90) / 100, speed = num(s.speed, 1, 0.1, 8), ramp = num(s.ramp, 15, 0, 60) / 100;
  const reward = text(s.reward), amount = num(s.amount, 1, -999999, 999999);
  return lines(
    '  const setup = () => {',
    `    k.zw = Math.max(0.04, ${lit(zone)} * Math.pow(1 - ${lit(ramp)}, k.hits));`,
    `    k.speed = ${lit(speed)} * Math.pow(1 + ${lit(ramp)}, k.hits);`,
    '    k.zc = k.zw / 2 + Math.random() * (1 - k.zw);',
    '  };',
    '  const begin = (who) => {',
    '    if (k.on) return;',
    '    k.on = true; k.pos = 0; k.dir = 1; k.hits = 0; k.miss = 0; k.who = who || game.controlled; k.armed = game.time + 0.25; k.note = ""; k.noteUntil = 0;',
    '    setup();',
    '  };',
    '  const finish = (won) => {',
    '    k.on = false; k.note = won ? "✅ Success!" : "❌ Failed"; k.noteUntil = game.time + 1.2;',
    reward && `    if (won) { const c = k.who || game.controlled; const h = c && c.vars && Object.prototype.hasOwnProperty.call(c.vars, ${q(reward)}) ? c.vars : game.vars; h[${q(reward)}] = (Number(h[${q(reward)}]) || 0) + ${lit(amount)}; }`,
    "    game.send(won ? 'minigame won' : 'minigame lost', self);",
    '  };',
    '  const press = () => {',
    '    if (!k.on || game.time < k.armed) return;',
    '    if (Math.abs(k.pos - k.zc) <= k.zw / 2) {',
    '      k.hits++; k.hit = true; k.note = "👍"; k.noteUntil = game.time + 0.4;',
    "      game.send('minigame hit', self);",
    `      if (k.hits >= ${needOf(s)}) finish(true); else setup();`,
    '    } else {',
    '      k.miss++; k.hit = false; k.note = "💢"; k.noteUntil = game.time + 0.4;',
    "      game.send('minigame miss', self);",
    `      if (k.miss >= ${triesOf(s)}) finish(false);`,
    '    }',
    '  };',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 🎣 Timing minigame: ${needOf(s)} hit${needOf(s) === 1 ? '' : 's'} to win, ${triesOf(s)} ${triesOf(s) === 1 ? 'try' : 'tries'}`,
    'self.vars._tm = { on: false, pos: 0, dir: 1, round: 0, hits: 0, miss: 0, zc: 0.5, zw: 0.2, speed: 1, hit: false, note: "", noteUntil: 0, armed: 0, near: false, who: null };',
  );
}

function startCode(s: Settings): string {
  return lines(
    '// 🎣 Timing minigame: started by the message "start minigame"',
    'if (self.vars._tm) {',
    '  const k = self.vars._tm;',
    toolsCode(s),
    '  begin(game.controlled);',
    '}',
  );
}

function stepCode(s: Settings): string {
  const reach = num(s.reach, 8, 0, 500), mode = how(s);
  return lines(
    '// 🎣 Timing minigame: the cursor, the key, and starting by touch / key',
    'if (self.vars._tm) {',
    '  const k = self.vars._tm;',
    toolsCode(s),
    mode !== 'message' && lines(
      `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
      '  let who = null;',
      '  for (const c of users) {',
      '    if (!c || c === self || !c.alive) continue;',
      reach > 0
        ? `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { who = c; break; }`
        : '    if (self.touches(c)) { who = c; break; }',
      '  }',
      '  const arrived = !!who && !k.near;',
      '  k.near = !!who;',
      `  if (who && !k.on && ${mode === 'key' ? `game.keyPressed(${q(keyOf(s))})` : 'arrived'}) begin(who);`,
    ),
    '  if (k.on) {',
    '    const dt = Number(game.dt) || 0;',
    '    k.pos += k.dir * k.speed * dt;',
    '    if (k.pos >= 1) { k.pos = 1; k.dir = -1; } else if (k.pos <= 0) { k.pos = 0; k.dir = 1; }',
    `    if (game.keyPressed(${q(text(s.pressKey) || 'Space')})) press();`,
    '  }',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🎣 Timing minigame: a tap while it runs counts as the key',
    'if (self.vars._tm && self.vars._tm.on) {',
    '  const k = self.vars._tm;',
    toolsCode(s),
    bool(s.tap) ? '  press();' : '  // (tapping is off)',
    '}',
  );
}

function drawCode(s: Settings): string {
  const title = text(s.title) || '🎣 Hit the zone!', top = text(s.where) === 'top';
  return lines(
    '// 🎣 Timing minigame: the bar, zone and cursor',
    'const k = self.vars._tm;',
    'if (k && (k.on || game.time < k.noteUntil)) {',
    '  const W = Math.min(game.width - 20, 300), H = 22;',
    '  const x = Math.round((game.width - W) / 2), y = ' + (top ? '56' : 'Math.round(game.height - 110)') + ';',
    '  if (k.on) {',
    "    draw.alpha = 0.88; draw.rect(x - 10, y - 30, W + 20, H + 62, '#101820', true); draw.alpha = 1;",
    `    draw.text(${q(title)}, x + W / 2, y - 16, { size: 14, colour: '#ffd166', align: 'center', valign: 'middle', outline: '#000a' });`,
    "    draw.rect(x, y, W, H, '#27313c', true);",
    "    draw.rect(x + (k.zc - k.zw / 2) * W, y, k.zw * W, H, '#3fbf6a', true);",
    "    draw.rect(x + k.pos * W - 2, y - 4, 4, H + 8, '#ffffff', true);",
    "    draw.rect(x, y, W, H, '#5a6878', false);",
    `    draw.text('Hits ' + k.hits + '/${needOf(s)}   Tries ' + Math.max(0, ${triesOf(s)} - k.miss), x + W / 2, y + H + 14, { size: 12, colour: '#9fb0c2', align: 'center', valign: 'middle', outline: '#000a' });`,
    '  }',
    "  if (game.time < k.noteUntil) draw.text(k.note, x + W / 2, y - (k.on ? 44 : 16), { size: 18, colour: '#ffffff', align: 'center', valign: 'middle', outline: '#000a' });",
    '}',
  );
}

export const timingMinigame: BehaviourDef = {
  id: 'timingMinigame',
  icon: '🎣',
  name: 'Timing minigame (skill check)',
  group: '🏆 Game flow',
  what: 'A skill check: a cursor slides along a bar; press the key or tap while it is in the green zone. Win or lose sends a message, with an optional reward.',
  words: 'timing minigame mini game skill check fishing lockpick lock pick mining hack hacking bar cursor target zone sweet spot press key tap reaction qte quick time event difficulty tries',
  help: [
    'Start it with the message 📨 “start minigame” (from any node), or choose “Starts by” walking onto it or pressing a key near it.',
    'A cursor slides back and forth along a bar. Press the key (default Space) or tap while it is inside the green zone. “Hits to win” hits win it; each miss uses up one of the “Tries”.',
    'Difficulty ramp: after every hit the cursor is that many percent faster and the zone that many percent narrower, and the zone moves.',
    'It sends 📨 “minigame won” or 📨 “minigame lost” to this copy (also “minigame hit” / “minigame miss” for each press). On a win, an optional game variable goes up by the reward amount.',
  ],
  settings: [
    { key: 'speed', label: 'Cursor speed (bars per second)', kind: 'number', default: 1, min: 0.1, max: 8 },
    { key: 'zone', label: 'Target zone size (% of the bar)', kind: 'number', default: 20, min: 3, max: 90 },
    { key: 'hitsToWin', label: 'Hits to win', kind: 'number', default: 3, min: 1, max: 20 },
    { key: 'tries', label: 'Tries (misses allowed)', kind: 'number', default: 3, min: 1, max: 20 },
    { key: 'ramp', label: 'Difficulty ramp (% harder per hit)', kind: 'number', default: 15, min: 0, max: 60 },
    { key: 'pressKey', label: 'Key', kind: 'text', default: 'Space' },
    { key: 'tap', label: 'Tapping the screen also counts', kind: 'bool', default: true },
    { key: 'how', label: 'Starts by', kind: 'choice', default: 'message', options: [['message', '📨 the message “start minigame”'], ['walk', '🚶 walking onto it'], ['key', '⌨️ pressing a key near it']] },
    { key: 'key', label: 'Start key', kind: 'text', default: 'E', shown: (s) => how(s) === 'key' },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls', shown: (s) => how(s) !== 'message' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 8, min: 0, max: 500, shown: (s) => how(s) !== 'message' },
    { key: 'reward', label: 'Reward variable (on a win)', kind: 'text', default: '', hint: 'Blank: no reward. e.g. fish, coins' },
    { key: 'amount', label: 'Reward amount', kind: 'number', default: 1, min: -999999, max: 999999 },
    { key: 'title', label: 'Title', kind: 'text', default: '🎣 Hit the zone!' },
    { key: 'where', label: 'Where', kind: 'choice', default: 'bottom', options: [['bottom', '⬇️ bottom of the screen'], ['top', '⬆️ top of the screen']] },
  ],
  summary: (s) => `${needOf(s)} hit${needOf(s) === 1 ? '' : 's'} · ${triesOf(s)} ${triesOf(s) === 1 ? 'try' : 'tries'} · zone ${lit(num(s.zone, 20, 3, 90))}% · ${how(s) === 'message' ? 'on message' : how(s) === 'key' ? 'key ' + keyOf(s) : 'walk on'}`,
  warn: (s) => (num(s.zone, 20, 3, 90) >= 90 && num(s.ramp, 15, 0, 60) === 0 ? 'The zone is nearly the whole bar: it will be very easy.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('message', [code(startCode(s))], 'start minigame'),
    event('stepEnd', [code(stepCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
    event('drawGui', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'won', icon: '✅', label: 'When won', help: 'The skill check was passed.', make: () => messageEvent('minigame won', '🎣 Timing minigame sends "minigame won" to this copy when it is passed. Your blocks go under this line.') },
    { key: 'lost', icon: '❌', label: 'When lost', help: 'Out of tries.', make: () => messageEvent('minigame lost', '🎣 Timing minigame sends "minigame lost" to this copy when the tries run out. Your blocks go under this line.') },
    { key: 'hit', icon: '👍', label: 'When a press hits', help: 'A press landed in the zone.', make: () => messageEvent('minigame hit', '🎣 Timing minigame sends "minigame hit" to this copy for each hit. Your blocks go under this line.') },
    { key: 'miss', icon: '💢', label: 'When a press misses', help: 'A press missed the zone.', make: () => messageEvent('minigame miss', '🎣 Timing minigame sends "minigame miss" to this copy for each miss. Your blocks go under this line.') },
  ],
};
