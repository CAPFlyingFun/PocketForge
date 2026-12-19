// behaviours/machineBuilder.ts
// ------------------------------------------------------------
// 🧰 MACHINE BUILDER (Craft Clash / CATS garage): a panel on this node with a grid and a row of parts. Tap a part, tap a
// cell to bolt it on; tap a bolted part to take it off. The parts become game.vars.builtParts, which a 🤖 Battle machine
// set to "use the built machine" fights with. Tap the ⚔ button (or send 📨 "build done") to go to the fight.
// ------------------------------------------------------------
import type { BehaviourDef } from './types';
import { code, event, lines, lit, num, q, text } from './make';
import { PART_ICONS } from './battleMachine';

export const machineBuilder: BehaviourDef = {
  id: 'machineBuilder',
  icon: '🧰',
  name: 'Machine builder',
  group: '🤖 Machine battles',
  what: 'A garage panel: tap parts onto a grid to assemble the machine you fight with.',
  words: 'machine builder garage workshop build parts grid craft clash cats bot assemble',
  help: [
    'Size this node as the panel (about 320×260 is nice). Tap a part at the bottom, then tap a grid square to bolt it on. Tap a bolted part to remove it. Every part counts: 2 saws = 2 on the saw stat.',
    'The built machine is kept in game.vars.builtParts (like "wheels:2, saw:1"). Set your 🤖 Battle machine to “Use the machine built in the builder” and it fights with it. The ⚔ button goes to the room you name.',
    'Part list: wheels, saw, spikes, hammer, armor, engine, shield, body.',
  ],
  settings: [
    { key: 'cols', label: 'Grid columns', kind: 'number', default: 4, min: 2, max: 8 },
    { key: 'rows', label: 'Grid rows', kind: 'number', default: 2, min: 1, max: 6 },
    { key: 'parts', label: 'Parts you can use', kind: 'text', default: 'wheels, saw, spikes, hammer, armor, engine, shield, body' },
    { key: 'then', label: 'Fight in room', kind: 'text', default: '', blank: 'stay here' },
  ],
  summary: (s) => `${lit(num(s.cols, 4))}×${lit(num(s.rows, 2))} grid`,
  events: (s) => {
    const cols = Math.round(num(s.cols, 4, 2, 8)), rows = Math.round(num(s.rows, 2, 1, 6));
    const avail = text(s.parts).split(',').map((x) => x.trim().toLowerCase()).filter((k) => k in PART_ICONS);
    const list = avail.length ? avail : Object.keys(PART_ICONS);
    return [
      event('create', [code(lines(
        `self.vars._mb = { cells: new Array(${cols * rows}).fill(""), sel: ${JSON.stringify(list[0])}, down: false, t: 0 };`,
        'const _sync = () => { const c = {}; for (const k of self.vars._mb.cells) if (k) c[k] = (c[k] || 0) + 1; game.vars.builtParts = c; };',
        'self.vars._mbSync = _sync; _sync();',
      ))]),
      event('draw', [code(lines(
        '// 🧰 Machine builder: the panel',
        'const B = self.vars._mb; if (!B) return;',
        `const COLS = ${cols}, ROWS = ${rows}, LIST = ${JSON.stringify(list)}, ICON = ${JSON.stringify(PART_ICONS)};`,
        'const pw = self.w, ph = self.h, gh = ph * 0.42, cell = Math.min(pw / COLS, gh / ROWS), gx = self.x + (pw - cell * COLS) / 2, gy = self.y + 6;',
        'const PER = 4, ty = self.y + ph * 0.48, tw = Math.max(20, Math.min(48, (pw - 74) / PER, (ph * 0.46 - 6) / Math.ceil(LIST.length / PER)));',
        'const bx = self.x + pw - 62, bw = 56, bh = tw * Math.ceil(LIST.length / PER) - 3;',
        'draw.rect(self.x, self.y, pw, ph, "#1d2733", true);',
        'for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {',
        '  const x = gx + c * cell, y = gy + r * cell; draw.rect(x + 1, y + 1, cell - 2, cell - 2, "#2c3b4d", true);',
        '  const k = B.cells[r * COLS + c]; if (k) draw.text(ICON[k], x + cell / 2, y + cell / 2, { size: cell * 0.62, align: "center", valign: "middle" });',
        '}',
        'LIST.forEach((k, i) => { const x = self.x + 6 + (i % PER) * tw, y = ty + Math.floor(i / PER) * tw; draw.rect(x, y, tw - 3, tw - 3, k === B.sel ? "#ffd34d" : "#2c3b4d", true); draw.text(ICON[k], x + (tw - 3) / 2, y + (tw - 3) / 2, { size: tw * 0.55, align: "center", valign: "middle" }); });',
        'draw.rect(bx, ty, bw, bh, "#d33a3a", true); draw.text("⚔", bx + bw / 2, ty + bh / 2, { size: Math.min(40, bh * 0.6), align: "center", valign: "middle" });',
        'const c = game.vars.builtParts || {}; draw.text(Object.keys(c).map((k) => ICON[k] + c[k]).join("  ") || "tap a part, then a square", self.cx, self.y + ph - 10, { size: 13, colour: "#ffffff", align: "center", valign: "middle" });',
        '// taps (edge: the finger just went down)',
        'const px = game.pointer.x, py = game.pointer.y, dn = game.pointer.down;',
        'if (dn && !B.down) {',
        '  const c0 = Math.floor((px - gx) / cell), r0 = Math.floor((py - gy) / cell);',
        '  if (c0 >= 0 && c0 < COLS && r0 >= 0 && r0 < ROWS) { const i = r0 * COLS + c0; B.cells[i] = B.cells[i] ? "" : B.sel; self.vars._mbSync(); }',
        '  else if (px >= bx && px <= bx + bw && py >= ty && py <= ty + bh) { self.vars._mbSync(); game.send("build done");',
        text(s.then) ? `    game.gotoRoom(${q(text(s.then))});` : '    ',
        '  } else {',
        '    const i = Math.floor((px - self.x - 6) / tw) + Math.floor((py - ty) / tw) * PER; const cc = Math.floor((px - self.x - 6) / tw);',
        '    if (cc >= 0 && cc < PER && py >= ty && i >= 0 && i < LIST.length) B.sel = LIST[i];',
        '  }',
        '}',
        'B.down = dn;',
      ))]),
    ];
  },
};
