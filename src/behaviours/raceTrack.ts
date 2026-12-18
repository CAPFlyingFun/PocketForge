// behaviours/raceTrack.ts
// ------------------------------------------------------------
// 🏁 RACE TRACK + 🏃 RACER: a lane race (Pocket Champs, Fall Guys, an ant derby). The track is a node: its rectangle is
// the track, cut into LANES, one for each racer, and into SECTIONS (ground, water, climb, air: each one is run on its
// own stat). A 🏃 Racer node is you or a rival: it runs along its lane at a speed that comes from the stat of the
// section it is in, is stunned by the hazards in its lane, and can sprint. A rival's stats are YOURS scaled by a
// random factor (and a bias for what it is good at), so the race is as hard as your champ is strong.
//
// 🏁 Track: counts down 3-2-1, lets them run, gives the places, pays the player by place (gold and trophies), shows the
// results and, on a tap, runs again or goes to a room. It draws the lanes, the sections, the hazards, the finish line.
// 🏃 Racer: its distance (self.vars.d, in track units), speed, stun, sprint charges, place (self.vars.place).
//
// 📨 To the racer: "sprint". From the track to everyone: "race started", "race finished" (game.vars.place = the player's
// place, game.vars.racers = how many). The player's racer: set 🏃 Racer › "This is the player's champ".
// Stats are the game's 📈 stats (game.total(stat)), so Training upgrades and gear make the champ faster.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const trackOf = (s: Settings) => text(s.track) || 'Track';
const racerOf = (s: Settings) => text(s.racer) || 'Racer';
const listNums = (v: string, dflt: number[]) => { const a = v.split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)); return a.length ? a : dflt; };
const varName = (v: string, d: string) => (/^[A-Za-z_$][\w$]*$/.test(v.trim()) ? v.trim() : d);
/** "ground:run:30, water:swim:20" -> [{type,stat,share}] */
export function parseSections(v: string): { type: string; stat: string; share: number }[] {
  const out: { type: string; stat: string; share: number }[] = [];
  for (const part of v.split(',')) {
    const [type, stat, share] = part.split(':').map((x) => x.trim());
    if (!type) continue;
    out.push({ type, stat: stat || type, share: Math.max(1, Number(share) || 1) });
  }
  return out.length ? out : [{ type: 'ground', stat: 'run', share: 1 }];
}
const COLOURS = '{ ground: "#8a6a3a", water: "#2f7fc4", climb: "#7c7f86", air: "#7fc8f0", mud: "#5a3f24", ice: "#bfe6f5", sand: "#d8c07a" }';
const ICONS = '{ ground: "🏃", water: "🏊", climb: "🧗", air: "🪽", mud: "🏃", ice: "🧊", sand: "🏜" }';
const HAZARD_ICONS = '{ ground: "🪨", water: "🌀", climb: "🪨", air: "🌪", mud: "🕳", ice: "🧊", sand: "🌵" }';

function createCode(s: Settings): string {
  return lines(
    '// 🏁 Race track: nothing is run until the track is built (the first frame)',
    'self.vars._race = null;',
    `game.vars[${q(varName(text(s.trophyVar), 'trophies'))}] ??= 0;`,
  );
}

function stepCode(s: Settings): string {
  const lanes = Math.round(num(s.lanes, 4, 2, 8)), len = num(s.length, 1200, 100, 100000);
  const secs = parseSections(text(s.sections));
  const gold = listNums(text(s.gold), [150, 100, 60, 30]), tro = listNums(text(s.trophies), [3, 1, 0, -1]);
  const trophyVar = varName(text(s.trophyVar), 'trophies'), cur = text(s.currency) || 'gold', then = text(s.then);
  return lines(
    '// 🏁 Race track: build it, count down, run, give the places, pay, show the results',
    `const LANES = ${lanes}, LEN = ${lit(len)}, SECS = ${JSON.stringify(secs)};`,
    'const racers = game.all(' + q(racerOf(s)) + ');',
    'const build = () => {',
    indent(lines(
      "let list = SECS.map((x) => ({ ...x }));",
      bool(s.shuffle) && 'for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }',
      'const tot = list.reduce((a, x) => a + x.share, 0); let at = 0;',
      'for (const x of list) { x.from = at; at += LEN * x.share / tot; x.to = at; }',
      'list[list.length - 1].to = LEN;',
      'const haz = []; let hid = 0;',
      `for (const x of list) for (let ln = 0; ln < LANES; ln++) for (let k = 0; k < ${Math.round(num(s.hazards, 2, 0, 20))}; k++) haz.push({ id: hid++, lane: ln, d: x.from + (x.to - x.from) * (0.12 + 0.78 * Math.random()), type: x.type });`,
      `self.vars._race = { id: (self.vars._raceN = (self.vars._raceN || 0) + 1), secs: list, haz, phase: 'count', t: ${lit(num(s.countdown, 3, 0, 20))} + 0.6, finished: 0, order: [], done: 0, wasDown: true, grace: 0, result: null };`,
      'for (const r of racers) { if (r.vars._r) r.vars._r.race = 0; }',
    )),
    '};',
    'let R = self.vars._race; if (!R) { build(); R = self.vars._race; }',
    '// each racer on its own lane (the player first, then the others in the order they were made)',
    'const order = [...racers].sort((a, b) => (b.vars.player ? 1 : 0) - (a.vars.player ? 1 : 0) || a.id - b.id);',
    `order.forEach((r, i) => { r.vars.lane = i % LANES; });`,
    'const laneH = self.h / LANES;',
    'for (const r of racers) {',
    '  const f = Math.min(1, (r.vars.d || 0) / LEN);',
    '  r.x = self.x + 6 + f * (self.w - 12 - r.w); r.y = self.y + (r.vars.lane + 0.5) * laneH - r.h / 2;',
    '}',
    "const me = racers.find((r) => r.vars.player) || null;",
    "if (R.phase === 'count') {",
    '  R.t -= game.dt;',
    "  if (R.t <= 0) { R.phase = 'run'; game.send('race started'); }",
    "} else if (R.phase === 'run') {",
    '  R.time = (R.time || 0) + game.dt;',
    '  R.finished = racers.filter((r) => r.vars.place).length;',
    '  const left = racers.filter((r) => !r.vars.place);',
    '  // the player is across: the others get a few seconds more',
    '  if (me && me.vars.place) R.grace += game.dt;',
    '  if (left.length === 0 || R.grace > 6) {',
    '    for (const r of left) { R.finished++; r.vars.place = R.finished; }',
    "    R.phase = 'done'; R.t = 0.8;",
    '    const p = me ? me.vars.place : 0;',
    `    const gold = ${JSON.stringify(gold)}, tro = ${JSON.stringify(tro)};`,
    '    const g = gold[Math.min(p, gold.length) - 1] || 0, t = tro[Math.min(p, tro.length) - 1] || 0;',
    `    if (me) { if (g) game.earn(${q(cur)}, g); game.vars[${q(trophyVar)}] = Math.max(0, (Number(game.vars[${q(trophyVar)}]) || 0) + t); }`,
    '    R.result = { place: p, gold: g, trophies: t, rows: [...racers].sort((a, b) => a.vars.place - b.vars.place).map((r) => ({ name: r.vars.title || (r.name === "Racer" ? "" : r.name), emoji: r.emoji, you: !!r.vars.player, place: r.vars.place })) };',
    "    game.vars.place = p; game.vars.racers = racers.length;",
    "    game.send('race finished');",
    '  }',
    "} else if (R.phase === 'done') {",
    '  R.t -= game.dt;',
    '  const down = game.pointer.down;',
    '  if (R.t <= 0 && down && !R.wasDown) {',
    then ? `    game.gotoRoom(${q(then)});` : "    self.vars._race = null;",
    '  }',
    '  R.wasDown = down;',
    '}',
    "if (R.phase !== 'done') R.wasDown = game.pointer.down;",
  );
}

function drawCode(s: Settings): string {
  const lanes = Math.round(num(s.lanes, 4, 2, 8));
  return lines(
    '// 🏁 Race track: the lanes, the sections along them, the hazards, the finish line',
    'const R = self.vars._race; if (R) {',
    indent(lines(
      `const LANES = ${lanes}, LEN = ${lit(num(s.length, 1200, 100, 100000))};`,
      `const COL = ${COLOURS}, ICO = ${ICONS};`,
      'const laneH = self.h / LANES, px = (d) => self.x + 6 + d / LEN * (self.w - 12);',
      'for (const x of R.secs) {',
      '  draw.alpha = 0.75; draw.rect(px(x.from), self.y, px(x.to) - px(x.from), self.h, COL[x.type] || "#6a7a5a", true); draw.alpha = 1;',
      '  draw.text((ICO[x.type] || "🏁") + " " + x.stat.toUpperCase(), (px(x.from) + px(x.to)) / 2, self.y - 12, { size: 12, colour: "#ffffff", align: "center", valign: "middle", font: "rounded", outline: "#000000", outlineW: 3 });',
      '}',
      'for (let i = 0; i <= LANES; i++) draw.line(self.x, self.y + i * laneH, self.x + self.w, self.y + i * laneH, "#ffffff55", 1);',
    )),
    '}',
  );
}

function drawOverCode(s: Settings): string {
  const lanes = Math.round(num(s.lanes, 4, 2, 8));
  return lines(
    '// 🏁 Race track: the hazards and the finish line, over the racers',
    'const R = self.vars._race; if (R) {',
    indent(lines(
      `const LANES = ${lanes}, LEN = ${lit(num(s.length, 1200, 100, 100000))};`,
      `const HZ = ${HAZARD_ICONS};`,
      'const laneH = self.h / LANES, px = (d) => self.x + 6 + d / LEN * (self.w - 12);',
      'for (const h of R.haz) { const dead = false; draw.text(HZ[h.type] || "⚠️", px(h.d), self.y + (h.lane + 0.5) * laneH, { size: Math.min(22, laneH * 0.55), align: "center", valign: "middle" }); }',
      'const fx = px(LEN) - 3;',
      'for (let i = 0; i < LANES * 2; i++) draw.rect(fx, self.y + i * laneH / 2, 6, laneH / 2, i % 2 ? "#ffffff" : "#000000", true);',
    )),
    '}',
  );
}

function guiCode(s: Settings): string {
  return lines(
    '// 🏁 Race track: the countdown, the player\'s place, the results',
    'const R = self.vars._race; if (R) {',
    indent(lines(
      'const W = game.width, H = game.height;',
      "const racers = game.all(" + q(racerOf(s)) + "), me = racers.find((r) => r.vars.player);",
      "if (R.phase === 'count' && R.t < " + lit(num(s.countdown, 3, 0, 20)) + " + 0.5) draw.text(R.t > 0.6 ? String(Math.ceil(R.t - 0.6)) : 'GO!', W / 2, H * 0.35, { size: 64, colour: '#ffd34d', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 6 });",
      "if (R.phase === 'run' && me) {",
      '  const ahead = racers.filter((r) => !r.vars.place && (r.vars.d || 0) > (me.vars.d || 0)).length;',
      '  const p = me.vars.place || (racers.filter((r) => r.vars.place).length + ahead + 1);',
      "  draw.text('🏁 ' + p + ' / ' + racers.length, 14, 14, { size: 22, colour: '#ffffff', font: 'rounded', outline: '#000000', outlineW: 4 });",
      '}',
      "if (R.phase === 'done' && R.result) {",
      '  const r = R.result, w = Math.min(W - 40, 360), h = 120 + r.rows.length * 30, x = (W - w) / 2, y = Math.max(30, (H - h) / 2);',
      "  draw.alpha = 0.92; draw.rect(x, y, w, h, '#101820', true); draw.alpha = 1; draw.rect(x, y, w, h, '#ffd34d', false);",
      "  const medal = ['🥇', '🥈', '🥉'];",
      "  draw.text(r.place === 1 ? '🏆 You won!' : 'You finished ' + r.place + (r.place === 2 ? 'nd' : r.place === 3 ? 'rd' : 'th'), W / 2, y + 28, { size: 26, colour: '#ffffff', align: 'center', valign: 'middle', font: 'rounded' });",
      "  draw.text('+' + r.gold + ' 🪙   ' + (r.trophies >= 0 ? '+' : '') + r.trophies + ' 🏆', W / 2, y + 58, { size: 18, colour: '#ffd34d', align: 'center', valign: 'middle', font: 'rounded' });",
      "  r.rows.forEach((row, i) => draw.text((medal[i] || (i + 1) + '.') + ' ' + row.emoji + ' ' + row.name + (row.you ? '  ← you' : ''), x + 24, y + 92 + i * 30, { size: 18, colour: row.you ? '#5ee8c8' : '#dddddd', valign: 'middle', font: 'rounded' }));",
      "  if (R.t <= 0) draw.text('tap to continue', W / 2, y + h - 16, { size: 14, colour: '#aaaaaa', align: 'center', valign: 'middle', font: 'rounded' });",
      '}',
    )),
    '}',
  );
}

export const raceTrack: BehaviourDef = {
  id: 'raceTrack',
  icon: '🏁',
  name: 'Race track',
  group: '🏁 Racing',
  what: 'This node is a race track: lanes, sections run on different stats, hazards, a countdown, the places, rewards and a results panel.',
  words: 'race racing track lanes lane run swim climb fly sections hazards countdown finish places placings champ pocket champs derby trophies',
  help: [
    'Put it on a wide node: its rectangle is the track. Each 🏃 Racer node gets its own lane (the player first). The race counts down, runs, then shows the places and pays the player by place.',
    'SECTIONS are “type:stat:share” separated by commas: ground:run:30, water:swim:20, climb:climb:20, air:fly:30. In a section a racer runs on that stat (a 📈 stat of the game: Training upgrades and gear raise it). Tick Shuffle for a new order each race.',
    'Hazards sit in every lane of every section; a racer who runs into one is stunned. Rewards are lists by place (1st, 2nd…): gold, and trophies (a game variable that can go down).',
    'After the results a tap runs it again, or goes to a room (“After the results, go to”). It sends 📨 “race started” and “race finished” (game.vars.place is the player’s place).',
  ],
  settings: [
    { key: 'racer', label: 'Racers are the node', kind: 'object', default: 'Racer' },
    { key: 'lanes', label: 'Lanes', kind: 'number', default: 4, min: 2, max: 8 },
    { key: 'length', label: 'Track length (units)', kind: 'number', default: 1200, min: 100, max: 100000 },
    { key: 'sections', label: 'Sections (type:stat:share, …)', kind: 'text', default: 'ground:run:30, water:swim:20, climb:climb:20, air:fly:30', hint: 'types: ground, water, climb, air, mud, ice, sand' },
    { key: 'shuffle', label: 'Shuffle the sections each race', kind: 'bool', default: true },
    { key: 'hazards', label: 'Hazards in each lane of a section', kind: 'number', default: 2, min: 0, max: 20 },
    { key: 'countdown', label: 'Countdown (s)', kind: 'number', default: 3, min: 0, max: 20 },
    { key: 'gold', label: 'Gold by place', kind: 'text', default: '150, 100, 60, 30' },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'gold' },
    { key: 'trophies', label: 'Trophies by place (can be negative)', kind: 'text', default: '3, 1, 0, -1' },
    { key: 'trophyVar', label: 'Trophies variable', kind: 'text', default: 'trophies' },
    { key: 'then', label: 'After the results, go to room', kind: 'text', default: '', blank: 'run again' },
  ],
  summary: (s) => `${Math.round(num(s.lanes, 4, 2, 8))} lanes · ${parseSections(text(s.sections)).map((x) => x.type).join('/')}${bool(s.shuffle) ? ' (shuffled)' : ''}`,
  warn: (s) => (racerOf(s) ? null : 'Pick the racer node.'),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('drawUnder', [code(drawCode(s))]),
    event('draw', [code(drawOverCode(s))]),
    event('drawGui', [code(guiCode(s))]),
  ],
  optional: [
    { key: 'started', icon: '🚦', label: 'When the race starts', help: 'GO!: a horn.', make: () => messageEvent('race started', '🏁 Race track sends "race started" to everyone after the countdown. Your blocks go under this line.') },
    { key: 'finished', icon: '🏆', label: 'When the race is over', help: 'Everyone is across: game.vars.place is the player’s place.', make: () => messageEvent('race finished', '🏁 Race track sends "race finished" to everyone (game.vars.place: the player’s place, game.vars.racers: how many). Your blocks go under this line.') },
  ],
};

// ------------------------------------------------------------
// 🏃 RACER
// ------------------------------------------------------------
const statsList = (s: Settings) => Array.from(new Set(parseSections(text(s.sections)).map((x) => x.stat)));

function racerCreate(s: Settings): string {
  return lines(
    `// 🏃 Racer: ${bool(s.player) ? 'the player’s champ' : 'a rival'}`,
    `self.vars.player = ${bool(s.player) ? 'true' : 'false'};`,
    'self.vars.d = 0; self.vars.place = 0;',
    `self.vars._r = { race: 0, stun: 0, boost: 0, charges: ${Math.round(num(s.sprints, 3, 0, 99))}, hit: {}, stats: {} };`,
  );
}

function racerStep(s: Settings): string {
  const sc = [num(s.scaleLow, 0.85, 0.1, 5), num(s.scaleHigh, 1.1, 0.1, 5)];
  const bias: Record<string, number> = {};
  for (const part of text(s.bias).split(',')) { const [k, v] = part.split(':').map((x) => x.trim()); if (k && Number(v) > 0) bias[k] = Number(v); }
  return lines(
    '// 🏃 Racer: run along its lane at the speed of the section it is in; hazards stun; sprint',
    `const track = game.all(${q(trackOf(s))})[0], R = track && track.vars._race;`,
    'if (R) {',
    indent(lines(
      'const r = self.vars._r, dt = game.dt;',
      `const STATS = ${JSON.stringify(statsList(s))};`,
      'if (r.race !== R.id) {',
      `  r.race = R.id; r.stun = 0; r.boost = 0; r.charges = ${Math.round(num(s.sprints, 3, 0, 99))}; r.hit = {}; self.vars.d = 0; self.vars.place = 0;`,
      '  if (!self.vars.player) {',
      '    // a rival: the player\'s stats, scaled (a different champ for each race) and bent toward what it is good at',
      '    const mine = STATS.map((k) => game.total(k)), avg = mine.reduce((a, b) => a + b, 0) / Math.max(1, mine.length);',
      `    const BIAS = ${JSON.stringify(bias)};`,
      `    const base = avg * (${lit(sc[0])} + Math.random() * (${lit(Math.max(sc[0], sc[1]) - sc[0])}));`,
      '    for (const k of STATS) r.stats[k] = Math.max(1, base * (BIAS[k] || 1) * (0.9 + Math.random() * 0.2));',
      '  }',
      '}',
      "if (R.phase === 'run' && !self.vars.place) {",
      '  r.stun = Math.max(0, r.stun - dt); r.boost = Math.max(0, r.boost - dt);',
      '  const d = self.vars.d || 0;',
      '  const sec = R.secs.find((x) => d < x.to) || R.secs[R.secs.length - 1];',
      '  const stat = self.vars.player ? game.total(sec.stat) : (r.stats[sec.stat] || 1);',
      `  let sp = (${lit(num(s.base, 40, 0, 1000))} + ${lit(num(s.perStat, 3, 0, 100))} * stat) * (r.stun > 0 ? ${lit(num(s.stunSpeed, 0.2, 0, 1))} : 1) * (r.boost > 0 ? ${lit(num(s.boost, 1.6, 1, 10))} : 1);`,
      '  self.vars.speed = sp;',
      '  self.vars.d = d + sp * dt;',
      '  // a hazard in its lane',
      '  for (const h of R.haz) if (h.lane === self.vars.lane && !r.hit[h.id] && Math.abs(self.vars.d - h.d) < 8) {',
      `    r.hit[h.id] = 1; r.stun = ${lit(num(s.stun, 1.3, 0, 30))};`,
      "    game.pop('💫', self.cx, self.y, '#ffffff'); game.send('knocked', self);",
      '  }',
      '  // a rival sprints now and then',
      `  if (!self.vars.player && r.charges > 0 && Math.random() < dt * ${lit(num(s.aiSprint, 0.12, 0, 5))}) { r.charges--; r.boost = 1.2; }`,
      '  if (self.vars.d >= R.secs[R.secs.length - 1].to) { self.vars.d = R.secs[R.secs.length - 1].to; self.vars.place = game.all(' + q(racerOf(s)) + ').filter((o) => o.vars.place).length + 1; game.send(\'crossed\', self); }',
      '}',
    )),
    '}',
  );
}

function racerSprint(s: Settings): string {
  return lines(
    '// 🏃 Racer: a sprint (a button sends "sprint")',
    'const r = self.vars._r;',
    "if (r && r.charges > 0 && r.boost <= 0) { r.charges--; r.boost = 1.5; game.pop('⚡', self.cx, self.y, '#ffd34d'); }",
  );
}

function racerDraw(s: Settings): string {
  return lines(
    '// 🏃 Racer: stun stars, boost sparks, and the sprint charges left',
    'const r = self.vars._r;',
    "if (r && r.stun > 0) draw.text('💫', self.cx, self.y - 6, { size: 18, align: 'center', valign: 'middle' });",
    "if (r && r.boost > 0) draw.text('💨', self.x - 8, self.cy, { size: 16, align: 'center', valign: 'middle' });",
    "if (self.vars.player && r) draw.text('⚡'.repeat(r.charges), self.cx, self.y + self.h + 8, { size: 11, align: 'center', valign: 'middle' });",
  );
}

export const racer: BehaviourDef = {
  id: 'racer',
  icon: '🏃',
  name: 'Racer',
  group: '🏁 Racing',
  what: 'A runner in a 🏁 Race track: speed from the stat of the section it is in, stunned by hazards, can sprint; a rival gets the player’s stats scaled.',
  words: 'racer race runner champ rival ai opponent sprint boost stun stat speed lane pocket champs',
  help: [
    'Put it on each runner (copy the node for each rival). Tick “This is the player’s champ” on yours: its speed comes from your 📈 stats (Training, gear). The others are rivals: their stats are your average stat times a random factor (“Rival strength”), bent by “Good at” (fly:1.3, run:0.9).',
    'Speed = Base + Per stat × the stat of the section it is in (so a good swimmer is quick in the water). A hazard stuns it (slowed to “Stunned speed”). Sprints give a burst; a button sends 📨 “sprint” to the player’s racer, a rival sprints at random.',
    'It keeps self.vars.d (its distance), place (0 until across), lane. It sends 📨 “knocked” when a hazard stuns it and “crossed” at the finish.',
  ],
  settings: [
    { key: 'track', label: 'The track node', kind: 'object', default: 'Track' },
    { key: 'player', label: 'This is the player’s champ', kind: 'bool', default: false },
    { key: 'sections', label: 'Stats it runs on (same list as the track)', kind: 'text', default: 'ground:run:30, water:swim:20, climb:climb:20, air:fly:30', hint: 'Copy the track’s Sections text: only the stat names matter.' },
    { key: 'base', label: 'Base speed (units a second)', kind: 'number', default: 40, min: 0, max: 1000 },
    { key: 'perStat', label: 'Speed added by each point of the stat', kind: 'number', default: 3, min: 0, max: 100 },
    { key: 'stun', label: 'A hazard stuns for (s)', kind: 'number', default: 1.3, min: 0, max: 30 },
    { key: 'stunSpeed', label: 'Stunned speed (share)', kind: 'number', default: 0.2, min: 0, max: 1 },
    { key: 'sprints', label: 'Sprint charges', kind: 'number', default: 3, min: 0, max: 99 },
    { key: 'boost', label: 'A sprint is this much faster', kind: 'number', default: 1.6, min: 1, max: 10 },
    { key: 'scaleLow', label: 'Rival strength: lowest', kind: 'number', default: 0.85, min: 0.1, max: 5, shown: (s) => !bool(s.player), hint: '1 is as strong as the player.' },
    { key: 'scaleHigh', label: 'Rival strength: highest', kind: 'number', default: 1.1, min: 0.1, max: 5, shown: (s) => !bool(s.player) },
    { key: 'bias', label: 'Good at (stat:factor, …)', kind: 'text', default: '', blank: 'nothing', shown: (s) => !bool(s.player), hint: 'fly:1.3, run:0.9 -- a bee flies better than it runs.' },
    { key: 'aiSprint', label: 'Rival sprints (chance a second)', kind: 'number', default: 0.12, min: 0, max: 5, shown: (s) => !bool(s.player) },
  ],
  summary: (s) => bool(s.player) ? 'the player’s champ' : `a rival ${lit(num(s.scaleLow, 0.85))}–${lit(num(s.scaleHigh, 1.1))}× you`,
  events: (s) => [
    event('create', [code(racerCreate(s))]),
    event('step', [code(racerStep(s))]),
    event('message', [code(racerSprint(s))], 'sprint'),
    event('draw', [code(racerDraw(s))]),
  ],
  optional: [
    { key: 'knocked', icon: '💫', label: 'When a hazard knocks it', help: 'A sound, a shake.', make: () => messageEvent('knocked', '🏃 Racer sends "knocked" to this copy when a hazard stuns it. Your blocks go under this line.') },
    { key: 'crossed', icon: '🏁', label: 'When it crosses the line', help: 'self.vars.place is its place.', make: () => messageEvent('crossed', '🏃 Racer sends "crossed" to this copy at the finish line (self.vars.place). Your blocks go under this line.') },
  ],
};
