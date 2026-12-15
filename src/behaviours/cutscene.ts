// behaviours/cutscene.ts
// ------------------------------------------------------------
// 🎞 CUTSCENE: a scripted sequence that runs when it gets a 📨 message ("play cutscene"). Each step is a line (or split
// by ;): pan x y secs · zoom z secs · wait secs · say text · send message (or message>Name) · letterbox on / letterbox off.
// While it runs the hero is frozen: game.vars.cutsceneActive is 1 (a controls behaviour that reads it stands still), the
// camera is moved by the steps and, when it ends (or is skipped), put back as it was (following what it followed, or at
// the place and zoom it had). A key or a tap skips it (the remaining 📨 send steps still go, so the story stays right).
//
// The events it makes (all Custom code, each one explained):
//   🆕 When created / 🚪 room starts   the state is clear
//   📨 When it gets "play cutscene" / "skip cutscene"   starts / skips it
//   🌇 Every frame, last               runs the steps, the skip key, the camera
//   👆 When screen is tapped           skips (a tap in the first moment is the one that started it: ignored)
//   🖼 Draw on the screen              letterbox bars and the speech caption
// What it keeps (self.vars._cut, not for you to touch): { on, i, cur, saved, bars, startAt }.
// What it tells the game: game.vars.cutsceneActive (1 while it runs, else 0), game.vars.letterbox (1 while bars are in).
// What it tells the copy (📨): "cutscene started", "cutscene ended" (also when it was skipped).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

/** One step of the script. */
export type CutStep =
  | { t: 'pan'; x: number; y: number; secs: number }
  | { t: 'zoom'; z: number; secs: number }
  | { t: 'wait'; secs: number }
  | { t: 'say'; text: string }
  | { t: 'send'; msg: string; to: string }
  | { t: 'bars'; on: boolean };

const secsOf = (v: string | undefined, fallback: number) => {
  const n = v === undefined || v.trim() === '' ? NaN : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(120, n)) : fallback;
};
const numOr = (v: string | undefined, fallback: number) => { const n = Number(v); return v !== undefined && v.trim() !== '' && Number.isFinite(n) ? n : fallback; };

/** The script text read into steps, and what is wrong with it (a bad line is left out, never thrown at). */
export function parseCutscene(src: string): { steps: CutStep[]; problems: string[] } {
  const steps: CutStep[] = [], problems: string[] = [];
  for (const raw of src.split(/\n|;/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const m = /^(\S+)\s*(.*)$/.exec(line)!;
    const word = m[1].toLowerCase(), rest = m[2].trim(), a = rest.split(/\s+/).filter(Boolean);
    if (word === 'pan') {
      if (a.length < 2 || !Number.isFinite(Number(a[0])) || !Number.isFinite(Number(a[1]))) { problems.push(`“${line}”: pan needs x and y (pan 400 300 2)`); continue; }
      steps.push({ t: 'pan', x: Number(a[0]), y: Number(a[1]), secs: secsOf(a[2], 1) });
    } else if (word === 'zoom') {
      const z = numOr(a[0], NaN);
      if (!Number.isFinite(z) || z <= 0) { problems.push(`“${line}”: zoom needs a number over 0 (zoom 2 1)`); continue; }
      steps.push({ t: 'zoom', z: Math.max(0.1, Math.min(10, z)), secs: secsOf(a[1], 1) });
    } else if (word === 'wait') steps.push({ t: 'wait', secs: secsOf(a[0], 1) });
    else if (word === 'say') {
      if (!rest) { problems.push(`“${line}”: say needs words (say Hello there)`); continue; }
      steps.push({ t: 'say', text: rest });
    } else if (word === 'send') {
      if (!rest) { problems.push(`“${line}”: send needs a message (send open door)`); continue; }
      const [msg, to] = rest.split('>').map((x) => x.trim());
      steps.push({ t: 'send', msg, to: to ?? '' });
    } else if (word === 'letterbox' || word === 'bars') {
      const on = a[0]?.toLowerCase();
      if (on !== 'on' && on !== 'off') { problems.push(`“${line}”: letterbox on or letterbox off`); continue; }
      steps.push({ t: 'bars', on: on === 'on' });
    } else problems.push(`“${line}”: not a step (pan, zoom, wait, say, send, letterbox)`);
  }
  return { steps, problems };
}

const DEFAULT = 'letterbox on\npan 400 300 1.5\nsay Something is over there...\nzoom 1.6 1\nwait 1\nsend cutscene beat\nletterbox off';
const scriptOf = (s: Settings) => parseCutscene(text(s.steps));
/** The messages a setting lists ("play cutscene, intro": two), each once. */
const msgsOf = (v: unknown): string[] => [...new Set(text(v as string).split(',').map((m) => m.trim()).filter(Boolean))];
const colourOf = (v: unknown, fallback: string) => (/^#[0-9a-f]{3,8}$/i.test(text(v as string)) ? text(v as string) : fallback);

const STATE = "const c = self.vars._cut || (self.vars._cut = { on: false, i: 0, cur: null, saved: null, bars: { k0: 0, k1: 0, at: 0, dur: 0 }, startAt: -9 });";
const BARK = 'const barK = () => c.bars.k0 + (c.bars.k1 - c.bars.k0) * Math.max(0, Math.min(1, c.bars.dur > 0 ? (game.time - c.bars.at) / c.bars.dur : 1));';

/** (code) The helpers every event shares: set the bars, finish. */
function sharedCode(s: Settings): string {
  const steps = scriptOf(s).steps;
  return lines(
    STATE,
    BARK,
    `const steps = ${JSON.stringify(steps)};`,
    'const setBars = (to) => { c.bars = { k0: barK(), k1: to, at: game.time, dur: ' + lit(num(s.barsSeconds, 0.5, 0, 10)) + ' * Math.abs(to - barK()) }; };',
    '// the end (it ran out, or was skipped): the camera goes back, the hero is free, the bars slide out',
    'const finish = (skipped) => {',
    '  if (!c.on) return;',
    '  if (skipped) for (let j = c.i; j < steps.length; j++) { const st = steps[j]; if (st.t === \'send\') game.send(st.msg, st.to); }',
    '  const sv = c.saved;',
    '  if (sv) {',
    '    game.camera.zoom = sv.zoom;',
    '    if (sv.follow) game.camera.follow(sv.follow); else game.camera.moveTo(sv.x, sv.y);',
    '  }',
    '  c.on = false; c.cur = null; c.saved = null;',
    '  if (c.bars.k1 > 0 || barK() > 0) setBars(0);',
    '  game.vars.cutsceneActive = 0;',
    "  game.send('cutscene ended', self);",
    '};',
  );
}

function playCode(s: Settings, m: string): string {
  return lines(
    `// 🎞 Cutscene: got "${m}" -- the sequence starts (the hero is frozen: game.vars.cutsceneActive = 1; the camera is put back at the end)`,
    '{',
    `  ${STATE}`,
    '  if (!c.on) {',
    `    const steps = ${JSON.stringify(scriptOf(s).steps)};`,
    '    if (steps.length) {',
    '      c.on = true; c.i = 0; c.cur = null; c.startAt = game.time;',
    '      c.saved = { x: game.camera.x, y: game.camera.y, zoom: game.camera.zoom, follow: (game.cam && game.cam.followName) || \'\' };',
    '      game.vars.cutsceneActive = 1;',
    "      game.send('cutscene started', self);",
    '    }',
    '  }',
    '}',
  );
}

function skipCode(s: Settings, why: string): string {
  return lines(
    `// 🎞 Cutscene: ${why} -- skip it (the 📨 send steps left still go)`,
    '{',
    indentBlock(sharedCode(s)),
    '  if (c.on) finish(true);',
    '}',
  );
}
const indentBlock = (c: string) => c.split('\n').map((l) => (l.trim() ? '  ' + l : l)).join('\n');

function stepEndCode(s: Settings): string {
  const key = text(s.skipKey), perChar = num(s.sayCharSeconds, 0.05, 0, 2), minSay = num(s.sayMinSeconds, 1.5, 0, 60);
  return lines(
    '// 🎞 Cutscene: run the steps one after another (instant ones at once, timed ones until they are done), the camera, the skip key',
    '{',
    indentBlock(sharedCode(s)),
    '  const ease = (k) => k * k * (3 - 2 * k);',
    '  if (c.on) {',
    key && `    if (game.time - c.startAt > 0.3 && game.keyPressed(${q(key)})) finish(true);`,
    '    // step by step: a step that is over lets the next begin in the same frame (bounded)',
    '    for (let guard = 0; c.on && guard < 60; guard++) {',
    '      if (!c.cur) {',
    '        if (c.i >= steps.length) { finish(false); break; }',
    '        const st = steps[c.i++];',
    "        if (st.t === 'send') { game.send(st.msg, st.to); continue; }",
    "        if (st.t === 'bars') { setBars(st.on ? 1 : 0); continue; }",
    '        const cur = { st, t0: game.time, dur: 0, cx: game.camera.x + game.camera.width / 2, cy: game.camera.y + game.camera.height / 2, z0: game.camera.zoom };',
    "        if (st.t === 'say') cur.dur = Math.max(" + lit(minSay) + ', st.text.length * ' + lit(perChar) + ');',
    '        else cur.dur = st.secs;',
    '        c.cur = cur;',
    '      }',
    '      const cur = c.cur, st = cur.st;',
    '      const k = cur.dur > 0 ? Math.max(0, Math.min(1, (game.time - cur.t0) / cur.dur)) : 1;',
    "      if (st.t === 'pan') { const e = ease(k); game.camera.moveTo(cur.cx + (st.x - cur.cx) * e - game.camera.width / 2, cur.cy + (st.y - cur.cy) * e - game.camera.height / 2); }",
    "      else if (st.t === 'zoom') { const e = ease(k); game.camera.zoom = cur.z0 + (st.z - cur.z0) * e; game.camera.moveTo(cur.cx - game.camera.width / 2, cur.cy - game.camera.height / 2); }",
    '      if (k >= 1) { c.cur = null; continue; }',
    '      break;',
    '    }',
    '  }',
    '  // 🎞 hint for a HUD: 1 while the bars are in or sliding in',
    '  if (c.bars.at > 0 || c.on) game.vars.letterbox = c.bars.k1 > 0 || (game.time - c.bars.at < c.bars.dur) ? 1 : 0;',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🎞 Cutscene: a tap skips it (not the tap that started it)',
    '{',
    indentBlock(sharedCode(s)),
    '  if (c.on && game.time - c.startAt > 0.3) finish(true);',
    '}',
  );
}

function drawCode(s: Settings): string {
  const size = num(s.textSize, 14, 8, 60), bh = num(s.barsHeight, 12, 1, 45) / 100;
  return lines(
    '// 🎞 Cutscene: the letterbox bars and the caption of a "say" step, on the screen',
    '{',
    indentBlock(sharedCode(s)),
    '  const W = draw.screen.w, H = draw.screen.h;',
    '  const bk = barK();',
    '  if (bk > 0.001) {',
    `    const bh = H * ${lit(bh)} * bk;`,
    `    draw.rect(0, 0, W, bh, ${q(colourOf(s.barsColour, '#000000'))}, true); draw.rect(0, H - bh, W, bh, ${q(colourOf(s.barsColour, '#000000'))}, true);`,
    '  }',
    "  if (c.on && c.cur && c.cur.st.t === 'say') {",
    `    const size = ${lit(size)}, lh = size + 4, bw = Math.min(W - 20, 420);`,
    '    const per = Math.max(8, Math.floor((bw - 24) / (size * 0.56)));',
    "    const rows = []; let ln = '';",
    "    for (const w of c.cur.st.text.split(' ')) { if (ln && (ln + ' ' + w).length > per) { rows.push(ln); ln = w; } else ln = ln ? ln + ' ' + w : w; }",
    '    if (ln) rows.push(ln);',
    `    const bhh = 16 + rows.length * lh, x = (W - bw) / 2, y = H - H * ${lit(bh)} * bk - bhh - 10;`,
    "    draw.alpha = 0.88; draw.rect(x, y, bw, bhh, '#101820', true); draw.alpha = 1;",
    "    draw.rect(x, y, bw, bhh, '#ffd166', false);",
    "    rows.forEach((r, i) => draw.text(r, x + 12, y + 8 + i * lh, { size, colour: '#ffffff', align: 'left', valign: 'top', outline: '' }));",
    '  }',
    '}',
  );
}

const resetCode = () => lines(
  '// 🎞 Cutscene: a room starts: nothing is running, the hero is free',
  "self.vars._cut = { on: false, i: 0, cur: null, saved: null, bars: { k0: 0, k1: 0, at: 0, dur: 0 }, startAt: -9 };",
  'if (game.vars.cutsceneActive) game.vars.cutsceneActive = 0;',
);

export const cutscene: BehaviourDef = {
  id: 'cutscene',
  icon: '🎞',
  name: 'Cutscene',
  group: '🏆 Game flow',
  what: 'A scripted sequence started by a 📨 message: pan and zoom the camera, wait, show speech, send messages, slide letterbox bars. The hero is frozen, the camera is put back, a key or tap skips.',
  words: 'cutscene cinematic intro sequence scripted camera pan zoom wait say speech caption letterbox bars skip freeze hero story scene movie opening ending',
  help: [
    'Write the steps, one a line (or split by ;): “pan 400 300 2” (the camera glides to that place in the room, 2 seconds) · “zoom 1.6 1” · “wait 1.5” · “say Hello there” (a caption, for as long as it takes to read) · “send open door” (a 📨 message to everyone; “send open>Door” to one node) · “letterbox on” / “letterbox off”.',
    'It starts when this copy gets the 📨 message “play cutscene” (Send message from anything: a trigger, a quest). While it runs game.vars.cutsceneActive is 1: have your controls stand still while it is (a behaviour or event that reads it). At the end the camera goes back to following what it followed (or to where it was, at its zoom), and the bars slide out.',
    'A tap or the skip key ends it at once; the “send” steps still left go anyway, so the story stays right. “skip cutscene” skips it from a message. It sends this copy 📨 “cutscene started” and “cutscene ended” (also when skipped).',
  ],
  settings: [
    { key: 'steps', label: 'Steps (see Help)', kind: 'text', default: DEFAULT },
    { key: 'playMsg', label: 'Plays on message', kind: 'text', default: 'play cutscene', blank: 'never', hint: 'Several: play cutscene, intro.' },
    { key: 'skipMsg', label: 'Skips on message', kind: 'text', default: 'skip cutscene', blank: 'never' },
    { key: 'skipTap', label: 'A tap skips it', kind: 'bool', default: true },
    { key: 'skipKey', label: 'Skip key', kind: 'text', default: 'Escape', blank: 'no key' },
    { key: 'barsHeight', label: 'Bars (% of the screen’s height each)', kind: 'number', default: 12, min: 1, max: 45 },
    { key: 'barsColour', label: 'Bars colour', kind: 'color', default: '#000000' },
    { key: 'barsSeconds', label: 'Bars take (s)', kind: 'number', default: 0.5, min: 0, max: 10 },
    { key: 'textSize', label: 'Caption text size', kind: 'number', default: 14, min: 8, max: 60 },
    { key: 'sayMinSeconds', label: 'A caption stays at least (s)', kind: 'number', default: 1.5, min: 0, max: 60 },
    { key: 'sayCharSeconds', label: '…and this long for each letter (s)', kind: 'number', default: 0.05, min: 0, max: 2 },
  ],
  summary: (s) => {
    const d = scriptOf(s);
    return `${d.steps.length} step${d.steps.length === 1 ? '' : 's'} · plays on ${msgsOf(s.playMsg)[0] ?? 'nothing'}`;
  },
  warn: (s) => {
    const d = scriptOf(s);
    return !d.steps.length ? 'Write some steps: “pan 400 300 2”, “say Hello”, “wait 1”.' : !msgsOf(s.playMsg).length ? 'Give it a message to play on (play cutscene).' : d.problems[0] ?? null;
  },
  events: (s) => {
    const out = [event('create', [code(resetCode())])];
    for (const m of msgsOf(s.playMsg)) out.push(event('message', [code(playCode(s, m))], m));
    for (const m of msgsOf(s.skipMsg)) out.push(event('message', [code(skipCode(s, `got "${m}"`))], m));
    out.push(event('stepEnd', [code(stepEndCode(s))]));
    if (s.skipTap !== false && s.skipTap !== 0 && s.skipTap !== 'false') out.push(event('tapScreen', [code(tapCode(s))]));
    out.push(event('drawGui', [code(drawCode(s))]));
    out.push(event('roomStart', [code(resetCode())]));
    return out;
  },
  optional: [
    { key: 'started', icon: '🎞', label: 'When the cutscene starts', help: 'The sequence began: hide the HUD, stop music.', make: () => messageEvent('cutscene started', '🎞 Cutscene sends "cutscene started" to this copy when it begins.\nYour blocks go under this line.') },
    { key: 'ended', icon: '🎬', label: 'When the cutscene ends', help: 'It finished or was skipped: give a quest, move on.', make: () => messageEvent('cutscene ended', '🎞 Cutscene sends "cutscene ended" to this copy when it is over (also when skipped).\nYour blocks go under this line.') },
  ],
};
