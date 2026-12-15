// behaviours/saveSlots.ts
// ------------------------------------------------------------
// 💾 SAVE SLOTS: keep the game's progress on this device and pick it up again next time. It saves a list of game
// variables (e.g. "hp, coins, wood, wave"; the name "score" is the game's score), and, if asked, where the controlled
// copy stands and which room it was in. Up to 3 slots, kept per project in localStorage.
// Saving: every N seconds (autosave) and/or when it gets a 📨 message (default "saveGame"). Loading: when the game
// starts and/or when it gets a 📨 message (default "loadGame"). "saveGame1".."saveGame3" / "loadGame1".."loadGame3"
// name the slot; without a number, the current slot (the setting; "game.vars._svSlot" changes it while playing).
// A small "💾 Saved" / "📂 Loaded" toast shows (game.message). A saved variable that lives on the controlled copy
// (self.vars, like hp) is put back there; any other is a game variable.
// Where it keeps things: localStorage "pocketforge-savegame:<project>:<slot>" = { v, room, x, y, vars }.
// Storage that is full or switched off (private mode) is guarded: nothing is lost but the saving.
// It tells this node 📨 "saved" and "loaded" (and "nosave" when a slot to load is empty).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const slotsOf = (s: Settings) => Math.round(num(s.slots, 3, 1, 3));
const keyOf = (n: string) => `"pocketforge-savegame:" + (game.project && game.project.name ? game.project.name : "game") + ":" + ${n}`;

/** Shared helpers, declared at the top of each event's code: read, write, and the slot now current. */
function helpers(s: Settings): string {
  const vars = namesIn(s.vars), slots = slotsOf(s);
  return lines(
    `const slotNow = () => Math.max(1, Math.min(${slots}, Math.round(Number(game.vars._svSlot) || ${lit(num(s.slot, 1, 1, 3))})));`,
    'const doSave = (n) => {',
    '  const c = game.controlled, snap = {};',
    `  for (const k of ${JSON.stringify(vars)}) snap[k] = k === 'score' ? game.score : (c && k in c.vars ? c.vars[k] : game.vars[k]);`,
    '  const d = { v: 1, room: game.room, vars: snap };',
    bool(s.position) ? '  if (c) { d.x = c.x; d.y = c.y; }' : '  // (position not kept)',
    `  try { localStorage.setItem(${keyOf('n')}, JSON.stringify(d)); } catch (e) { return false; }`,
    '  return true;',
    '};',
    'const doRead = (n) => {',
    `  try { const t = localStorage.getItem(${keyOf('n')}); return t ? JSON.parse(t) : null; } catch (e) { return null; }`,
    '};',
  );
}

function saveCode(s: Settings, slotExpr: string): string {
  return lines(
    '{',
    '  ' + helpers(s).split('\n').join('\n  '),
    `  const n = ${slotExpr};`,
    '  if (doSave(n)) {',
    `    game.vars._svSlot = n;`,
    text(s.toast) ? `    game.message(${q(text(s.toast))}, 1);` : '    // (no toast)',
    "    game.send('saved', self);",
    '  } else game.message("⚠️ Could not save", 1.5);',
    '}',
  );
}
function loadCode(slotExpr: string): string {
  return lines('{', `  game.vars._svPending = ${slotExpr};`, '}');
}

/** The per-frame work: finish a load (room first, then place), and autosave. */
function stepCode(s: Settings): string {
  const every = num(s.every, 30, 0, 3600);
  return lines(
    '// 💾 Save slots: finish a load, then autosave',
    '{',
    '  ' + helpers(s).split('\n').join('\n  '),
    '  const k = self.vars._sv;',
    '  const p = game.vars._svPending;',
    '  if (p) {',
    '    const d = doRead(p);',
    '    if (!d) { game.vars._svPending = 0; game.send("nosave", self); }',
    '    else if (d.room && d.room !== game.room) { if (!k.going) { k.going = true; game.gotoRoom(d.room); } }',
    '    else {',
    '      const c = game.controlled;',
    '      for (const n of Object.keys(d.vars || {})) {',
    "        if (n === 'score') game.score = d.vars[n];",
    '        else if (c && n in c.vars) c.vars[n] = d.vars[n];',
    '        else game.vars[n] = d.vars[n];',
    '      }',
    bool(s.position) ? '      if (c && typeof d.x === "number" && typeof d.y === "number") { c.x = d.x; c.y = d.y; c.hspeed = 0; c.vspeed = 0; }' : '      // (position not kept)',
    '      game.vars._svSlot = p; game.vars._svPending = 0; k.going = false;',
    text(s.loadToast) ? `      game.message(${q(text(s.loadToast))}, 1);` : '      // (no toast)',
    "      game.send('loaded', self);",
    '    }',
    '  }',
    every > 0
      ? lines(
        `  if (k.next === undefined) k.next = game.time + ${lit(every)};`,
        '  if (!p && game.time >= k.next) {',
        `    k.next = game.time + ${lit(every)};`,
        '    if (doSave(slotNow())) {',
        text(s.toast) ? `      game.message(${q(text(s.toast))}, 1);` : '      // (no toast)',
        "      game.send('saved', self);",
        '    }',
        '  }',
      )
      : '  // (no autosave)',
    '}',
  );
}

export const saveSlots: BehaviourDef = {
  id: 'saveSlots',
  icon: '💾',
  name: 'Save slots (keep progress)',
  group: '🏆 Game flow',
  what: 'Keep the game’s progress on this device: a list of variables (hp, coins, wood, wave), up to 3 slots, autosave and/or on a message, load on start or on a message.',
  words: 'save slots slot load autosave auto save game progress continue persist remember storage resume variables toast',
  help: [
    'List the game variables to keep (e.g. “hp, coins, wood, wave”; “score” is the game’s score). They are put back when it loads.',
    'Saves every N seconds (autosave) and/or when this node gets the 📨 message “saveGame”. Loads when the game starts and/or on “loadGame”. Add a number for a slot: “saveGame2”, “loadGame3”.',
    '“Also keep where the player stands and the room” puts the controlled copy back where it was, in that room.',
    'A small “💾 Saved” shows. If the device won’t keep things (private mode) nothing breaks — it just can’t save.',
    'It tells this node 📨 saved, loaded, and nosave (a slot to load was empty).',
  ],
  settings: [
    { key: 'vars', label: 'Variables to keep', kind: 'text', default: 'hp, coins', hint: 'Comma list: hp, coins, wood, wave. “score” is the game’s score.' },
    { key: 'slots', label: 'Number of slots (1–3)', kind: 'number', default: 3, min: 1, max: 3 },
    { key: 'slot', label: 'Slot used by plain messages and autosave', kind: 'number', default: 1, min: 1, max: 3 },
    { key: 'every', label: 'Autosave every (seconds, 0 = off)', kind: 'number', default: 30, min: 0, max: 3600 },
    { key: 'saveMsg', label: 'Save on message', kind: 'text', default: 'saveGame', hint: 'Blank: no message saves.' },
    { key: 'loadMsg', label: 'Load on message', kind: 'text', default: 'loadGame', hint: 'Blank: no message loads.' },
    { key: 'loadStart', label: 'Load when the game starts', kind: 'bool', default: true },
    { key: 'position', label: 'Also keep where the player stands and the room', kind: 'bool', default: false },
    { key: 'toast', label: 'Toast when saved', kind: 'text', default: '💾 Saved' },
    { key: 'loadToast', label: 'Toast when loaded', kind: 'text', default: '📂 Loaded' },
  ],
  summary: (s) => ['💾', `${slotsOf(s)} slot${slotsOf(s) > 1 ? 's' : ''}`, namesIn(s.vars).length ? `keeps ${namesIn(s.vars).join(', ')}` : 'nothing listed', num(s.every, 30, 0, 3600) > 0 && `autosave ${num(s.every, 30, 0, 3600)}s`, bool(s.position) && '📍'].filter(Boolean).join(' · '),
  warn: (s) => (!namesIn(s.vars).length && !bool(s.position) ? 'Nothing to keep: list some variables or keep the position.' : null),
  events: (s) => {
    const slots = slotsOf(s), sm = text(s.saveMsg), lm = text(s.loadMsg);
    const out = [
      event('create', [code(lines(
        '// 💾 Save slots: its bookkeeping, and load on start',
        'self.vars._sv = { next: undefined, going: false };',
        bool(s.loadStart) ? lines(
          'if (!game.vars._svStarted) {',
          '  game.vars._svStarted = true;',
          `  game.vars._svPending = Math.max(1, Math.min(${slots}, Math.round(Number(game.vars._svSlot) || ${lit(num(s.slot, 1, 1, 3))})));`,
          '}',
        ) : '// (not loaded on start)',
      ))]),
      event('stepEnd', [code(stepCode(s))]),
    ];
    if (sm) {
      out.push(event('message', [code(saveCode(s, 'slotNow()'))], sm));
      for (let i = 1; i <= slots; i++) out.push(event('message', [code(saveCode(s, String(i)))], sm + i));
    }
    if (lm) {
      out.push(event('message', [code(loadCode(`Math.max(1, Math.min(${slots}, Math.round(Number(game.vars._svSlot) || ${lit(num(s.slot, 1, 1, 3))})))`))], lm));
      for (let i = 1; i <= slots; i++) out.push(event('message', [code(loadCode(String(i)))], lm + i));
    }
    return out;
  },
  optional: [
    { key: 'saved', icon: '💾', label: 'When saved', help: 'A save was made (autosave or on a message).', make: () => messageEvent('saved', '💾 Save slots sends "saved" to this node after a save. Your blocks go under this line.') },
    { key: 'loaded', icon: '📂', label: 'When loaded', help: 'A slot was loaded and put back.', make: () => messageEvent('loaded', '💾 Save slots sends "loaded" to this node after a load. Your blocks go under this line.') },
    { key: 'nosave', icon: '📭', label: 'When the slot is empty', help: 'A load was asked for but that slot has nothing saved.', make: () => messageEvent('nosave', '💾 Save slots sends "nosave" to this node when a load finds an empty slot. Your blocks go under this line.') },
  ],
};
