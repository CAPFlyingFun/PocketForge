// behaviours/checkpoint.ts
// ------------------------------------------------------------
// 🚩 CHECKPOINT: a flag the player touches to say "come back here". It remembers where it stands (and which room),
// and a list of game variables (e.g. "hp, score, wood"). When the controlled copy dies -- its health variable hits 0
// (❤️ Health & damage's hp), or it is destroyed -- it comes back on the last flag touched, in that room, with the
// remembered variables put back (and its hit points refilled if it would come back at 0).
// Optionally kept on this device per project, so the game resumes from the last flag next time it's opened.
//
// Where it keeps things: game.vars._cp = { id, room, x, y, vars } (x, y: the flag's bottom middle). A game variable
// survives a room change, and 💾 save slots keep it. A saved variable that lives on the player's own copy
// (self.vars, like hp) is put back there; any other is a game variable. The name "score" is the game's score.
// The events it makes:
//   ✨ When created        what it keeps (self.vars._cp), and, when "Resume", loads the kept checkpoint
//   🌇 Every frame, last   touched? remember it; died? come back; (resuming? go to the kept room first)
//   🖌 Draw                the flag: 🏳️ waiting, or 🚩 waving while it's the current one
// It tells the flag 📨 "checkpoint" (just reached) and "respawned" (someone came back at it; also sent to the one who did).
// Needs a flag in the room the player comes back in (the room it was touched in always has one).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const keyOf = 'game.project && game.project.name ? game.project.name : "game"';

/** The shared helper: bring the controlled copy back on the kept flag (declared in the frame's code). */
function respawnFn(s: Settings): string {
  const hp = text(s.health) || 'hp';
  return lines(
    'const respawn = () => {',
    '  const cp = game.vars._cp;',
    '  if (!cp) return false;',
    '  let c = game.controlled;',
    '  if (!c) {',
    '    const who = game.vars._cpWho;',
    '    c = who ? game.spawn(who, cp.x, cp.y) : null;',
    '    if (!c) return false;',
    '    game.takeControl(c);',
    '  }',
    '  c.x = cp.x - c.w / 2;',
    '  c.y = cp.y - c.h;',
    '  c.hspeed = 0; c.vspeed = 0; c.visible = true;',
    '  for (const n of Object.keys(cp.vars || {})) {',
    "    if (n === 'score') game.score = cp.vars[n];",
    '    else if (n in c.vars) c.vars[n] = cp.vars[n];',
    '    else game.vars[n] = cp.vars[n];',
    '  }',
    `  // (it would come back at 0: give it its hit points)`,
    `  if (Number(c.vars[${q(hp)}]) <= 0 && c.vars[${q(hp)} + 'Max'] !== undefined) c.vars[${q(hp)}] = c.vars[${q(hp)} + 'Max'];`,
    '  if (c.vars._health) { c.vars._health.out = false; c.vars._health.last = Number(c.vars[' + q(hp) + ']) || 0; }',
    '  game.vars._cpPending = false;',
    '  game.vars._cpHad = true;',
    "  game.send('respawned', self);",
    "  game.send('respawned', c);",
    '  return true;',
    '};',
  );
}

function useCode(s: Settings): string {
  const reach = num(s.reach, 8, 0, 500), vars = namesIn(s.vars), hp = text(s.health) || 'hp';
  const wait = 0.4;
  return lines(
    '// 🚩 Checkpoint: touched? died? resuming?',
    'if (self.vars._cp) {',
    '  const k = self.vars._cp;',
    indent(respawnFn(s)),
    `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
    '  let who = null;',
    '  for (const c of users) {',
    '    if (!c || c === self || !c.alive) continue;',
    reach > 0
      ? `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { who = c; break; }`
      : '    if (self.touches(c)) { who = c; break; }',
    '  }',
    '  const id = game.room + ":" + Math.round(self.cx) + "," + Math.round(self.cy);',
    '  k.id = id;',
    '  if (who) {',
    '    game.vars._cpWho = who.name;',
    '    game.vars._cpHad = true;',
    '    const cur = game.vars._cp;',
    '    if (!cur || cur.id !== id' + (bool(s.again) ? ' || !k.near' : '') + ') {',
    '      const snap = {};',
    vars.length ? `      for (const n of ${JSON.stringify(vars)}) snap[n] = n === 'score' ? game.score : (n in who.vars ? who.vars[n] : game.vars[n]);` : '      // (no variables listed: only the place is kept)',
    '      game.vars._cp = { id, room: game.room, x: self.cx, y: self.y + self.h, vars: snap };',
    bool(s.persist) ? `      try { localStorage.setItem("pocketforge-checkpoint:" + (${keyOf}), JSON.stringify(game.vars._cp)); } catch (e) { /* not kept */ }` : '      // (not kept on the device)',
    '      k.wave = game.time;',
    text(s.message) ? `      game.message(${q(text(s.message))}, 1.2);` : '      // (no message)',
    "      game.send('checkpoint', self);",
    '    }',
    '  }',
    '  k.near = !!who;',
    '  // 💀 resuming from the device, or coming back after a room change',
    '  const cp = game.vars._cp;',
    '  if (game.vars._cpPending && cp) {',
    '    if (cp.room !== game.room) {',
    '      if (!k.going) { k.going = true; game.gotoRoom(cp.room); }',
    '    } else if (game.time >= (k.until || 0)) { respawn(); k.until = game.time + ' + lit(wait) + '; }',
    '  } else if (cp) {',
    '    // 💀 died: it is gone, or its health ran out',
    '    const c = game.controlled;',
    `    const out = c ? (c.vars[${q(hp)}] !== undefined && Number(c.vars[${q(hp)}]) <= 0) : !!game.vars._cpHad;`,
    '    if (out && game.time >= (k.until || 0)) {',
    '      k.until = game.time + ' + lit(wait) + ';',
    '      if (cp.room !== game.room) game.vars._cpPending = true; else respawn();',
    '    }',
    '  }',
    '}',
  );
}
const indent = (t: string) => t.split('\n').map((l) => (l.trim() ? '  ' + l : l)).join('\n');

export const checkpoint: BehaviourDef = {
  id: 'checkpoint',
  icon: '🚩',
  name: 'Checkpoint (respawn flag)',
  group: '🏆 Game flow',
  what: 'A flag the player touches to remember where to come back, with a list of variables (hp, score, wood). When they die they respawn there.',
  words: 'checkpoint check point respawn spawn save point flag restart die died death resume continue progress remember return',
  help: [
    'Touch it (the player, or the nodes named) and it keeps where it stands, the room, and the game variables listed (e.g. “hp, score, wood”).',
    'When the controlled copy dies (its health variable reaches 0, or it is destroyed) it comes back on the last flag touched — in that room — with the listed variables put back. Set ❤️ Health & damage to “nothing more” at 0 so this does the respawn.',
    '💾 Keep on this device: the last flag is remembered per project, and with “Resume” the game starts there next time.',
    'It tells the flag 📨 checkpoint (reached) and 📨 respawned (someone came back).',
  ],
  settings: [
    { key: 'by', label: 'Touched by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'vars', label: 'Variables to keep', kind: 'text', default: 'hp, score', hint: 'Comma list: hp, score, wood. Put back when they respawn.' },
    { key: 'health', label: 'Health variable (death at 0)', kind: 'text', default: 'hp' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 8, min: 0, max: 500 },
    { key: 'again', label: 'Keep again each time it is touched', kind: 'bool', default: false },
    { key: 'message', label: 'Message when reached', kind: 'text', default: '🚩 Checkpoint!' },
    { key: 'persist', label: '💾 Keep on this device', kind: 'bool', default: false },
    { key: 'resume', label: 'Resume from it when the game starts', kind: 'bool', default: false, shown: (s) => bool(s.persist) },
    { key: 'flag', label: 'Flag', kind: 'text', default: '🚩', hint: 'The emoji waving while it is the current checkpoint.' },
    { key: 'size', label: 'Flag size (px)', kind: 'number', default: 32, min: 8, max: 200 },
  ],
  summary: (s) => ['🚩', namesIn(s.vars).length ? `keeps ${namesIn(s.vars).join(', ')}` : 'place only', bool(s.persist) && '💾'].filter(Boolean).join(' · '),
  warn: (s) => (bool(s.resume) && !bool(s.persist) ? 'Resume needs “Keep on this device”.' : null),
  events: (s) => {
    const out = [
      event('create', [code(lines(
        '// 🚩 Checkpoint: what it keeps',
        'self.vars._cp = { id: "", near: false, wave: -99, until: 0, going: false };',
        bool(s.persist) && bool(s.resume) && lines(
          'if (!game.vars._cpResumed) {',
          '  game.vars._cpResumed = true;',
          `  try { const t = localStorage.getItem("pocketforge-checkpoint:" + (${keyOf})); if (t) { game.vars._cp = JSON.parse(t); game.vars._cpPending = true; } } catch (e) { /* none kept */ }`,
          '}',
        ),
      ))]),
      event('stepEnd', [code(useCode(s))]),
      event('draw', [code(lines(
        '// 🚩 the flag: waving while it is the current checkpoint',
        'const cur = game.vars._cp, k = self.vars._cp;',
        `const on = !!cur && !!k && cur.id === k.id;`,
        `const size = ${lit(num(s.size, 32, 8, 200))};`,
        `const sway = on ? Math.sin(game.time * 6) * size * 0.08 : 0;`,
        `const pop = on && game.time - k.wave < 0.4 ? (1 - (game.time - k.wave) / 0.4) * size * 0.3 : 0;`,
        `draw.text(on ? ${q(text(s.flag) || '🚩')} : '🏳️', self.cx + sway, self.y + self.h - pop, { size: size + pop, align: 'center', valign: 'bottom' });`,
      ))]),
    ];
    return out;
  },
  optional: [
    { key: 'checkpoint', icon: '🚩', label: 'When reached', help: 'The player touched this flag and it is the checkpoint now.', make: () => messageEvent('checkpoint', '🚩 Checkpoint sends "checkpoint" to this flag when it is reached. Your blocks go under this line.') },
    { key: 'respawned', icon: '🔄', label: 'When someone respawns', help: 'The player came back at the checkpoint.', make: () => messageEvent('respawned', '🚩 Checkpoint sends "respawned" to this flag (and to the one who came back). Your blocks go under this line.') },
  ],
};
