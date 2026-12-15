// behaviours/statusBars.ts
// ------------------------------------------------------------
// 📊 STATUS BARS: small bars for a copy's variables (hp, hunger, thirst, stamina…), floating over it or pinned to a corner
// of the screen. Each bar reads its variable and its most (name + Max: hp and hpMax), the same pair ❤️ Health & damage and
// 🍖 Survival needs keep, so the bars show them with no wiring. Nothing is changed: it only draws.
//
// The events it makes:
//   🖼 Draw (in the room)    the bars over the copy      (Where: above the object)
//   🖼 Draw (on the screen)  the bars in a corner         (Where: a screen corner)
//
// It keeps: self.vars._bars = { <name>: { v, at } } (the last value seen and when it last changed: for "fade after").
// ------------------------------------------------------------
import type { BehaviourDef, SettingDef, Settings } from './types';
import { bool, code, event, lines, lit, num, q, text } from './make';

/** A bar: its variable, the words on it, its colour. */
export interface BarSpec { name: string; label: string; colour: string }

const nameList = (d: SettingDef & { names?: true }): SettingDef => d;
/** A name code can use ("Hit points" → Hit_points). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };
const NOT_A_VARIABLE = new Set(['x', 'y', 'w', 'h', 'cx', 'cy', 'vars', 'name', 'tag', 'id', 'obj', 'alive', 'visible', 'alpha', 'layer', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'emoji', 'color', 'state', 'age', 'z', 'dragging', 'children']);
const DEFAULT_COLOURS = ['#e33', '#fa3', '#39f', '#3c6', '#c6f', '#fd3'];
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;

/** "hp:Health:#e33, hunger:Hunger:#fa3" (the label and colour optional; no label: the variable's name) → bars, a variable once. */
export function barList(v: unknown): BarSpec[] {
  const out: BarSpec[] = [];
  for (const part of text(v as string).split(',')) {
    const bits = part.split(':').map((b) => b.trim());
    if (!bits[0]) continue;
    const name = ident(bits[0]);
    if (!name || NOT_A_VARIABLE.has(name) || out.some((o) => o.name === name)) continue;
    const colour = bits[2] && SAFE_COLOUR.test(bits[2]) ? bits[2] : DEFAULT_COLOURS[out.length % DEFAULT_COLOURS.length];
    out.push({ name, label: bits[1] || bits[0], colour });
  }
  return out;
}

const barsOf = (s: Settings) => barList(s.bars);
const whereOf = (s: Settings) => (text(s.where) === 'screen' ? 'screen' : 'above');
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tl');
const widthOf = (s: Settings) => num(s.width, 40, 4, 1000);
const heightOf = (s: Settings) => num(s.height, 6, 2, 100);
const fadeOf = (s: Settings) => num(s.fade, 0, 0, 3600);

function drawCode(s: Settings): string {
  const bars = barsOf(s), screen = whereOf(s) === 'screen';
  const w = screen ? Math.max(widthOf(s), 60) : widthOf(s);
  const label = bool(s.label);
  const h = label ? Math.max(heightOf(s), 9) : heightOf(s);
  const gap = 3, step = h + gap;
  return lines(
    `// 📊 Status bars: ${bars.map((b) => b.name).join(', ') || 'no bars yet'} (each variable out of its name + Max)`,
    '{',
    `  const bars = ${JSON.stringify(bars)};`,
    '  const seen = self.vars._bars || (self.vars._bars = {});',
    '  let row = 0;',
    '  for (const b of bars) {',
    '    const top = Number(self.vars[b.name + \'Max\']) || 0;',
    '    if (!(top > 0)) continue;',
    '    const v = Math.max(0, Math.min(top, Number(self.vars[b.name]) || 0));',
    '    // when it last changed (a bar is first seen at the start, so it shows for its fade time)',
    '    const k = seen[b.name] || (seen[b.name] = { v, at: game.time });',
    '    if (v !== k.v) { k.v = v; k.at = game.time; }',
    bool(s.onlyBelow) ? '    if (!(v < top)) continue;' : '',
    '    let a = 1;',
    fadeOf(s) > 0 ? `    { const age = game.time - k.at; a = age < ${lit(fadeOf(s))} ? 1 : Math.max(0, 1 - (age - ${lit(fadeOf(s))}) / 0.5); }` : '',
    '    if (a <= 0) continue;',
    screen
      ? `    const at = draw.anchor(${q(cornerOf(s))}, 12, 12 + row * ${lit(step)}, ${lit(w)}, ${lit(h)});`
      : `    const at = { x: self.x + (self.w - ${lit(w)}) / 2, y: self.y - ${lit(h)} - 6 - row * ${lit(step)} };`,
    '    draw.alpha = a;',
    `    draw.bar(at.x, at.y, ${lit(w)}, ${lit(h)}, v, top, { kind: 'pill', colour: b.colour, back: '#1b1d22', lowAt: 0, trail: true, key: self.id + ':' + b.name, label: 'none' });`,
    label ? `    draw.text(b.label, at.x + ${lit(w / 2)}, at.y + ${lit(h / 2)}, { size: ${lit(Math.max(7, h - 2))}, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', outline: '#000000', outlineW: 2 });` : '',
    '    draw.alpha = 1;',
    '    row++;',
    '  }',
    '}',
  );
}

export const statusBars: BehaviourDef = {
  id: 'statusBars',
  icon: '📊',
  name: 'Status bars',
  group: '❤️ Health & fighting',
  what: 'Small bars for its variables (health, hunger, thirst…), floating over it or in a corner of the screen.',
  words: 'status bars hud health bar hp hunger thirst stamina energy meter gauge floating bar over head corner screen fade survival label',
  help: [
    'List its BARS: “hp:Health:#e33, hunger:Hunger:#fa3, thirst:Thirst:#39f” — the variable, the words on it and its colour (the last two are optional). Each bar is the variable out of its most, the same name with Max (hp and hpMax), which ❤️ Health & damage and 🍖 Survival needs already keep.',
    'WHERE: floating over the object (they follow it and the camera) or pinned to a corner of the screen (a HUD). It only draws: it never changes a variable.',
    'Show only when below the most hides a full bar. Fade after N seconds hides a bar that long after its variable last changed (0: never fades). Labels write each bar’s words on it.',
  ],
  settings: [
    nameList({ key: 'bars', label: 'Bars (variable:label:colour)', kind: 'text', default: 'hp:Health:#e33, hunger:Hunger:#fa3, thirst:Thirst:#39f', blank: 'hp:Health:#e33, hunger:Hunger:#fa3', names: true, hint: 'Each bar reads its variable and its most (name + Max).' }),
    { key: 'where', label: 'Where', kind: 'choice', default: 'above', options: [['above', '⬆️ floating over the object'], ['screen', '📌 a corner of the screen']] },
    { key: 'corner', label: 'Corner', kind: 'choice', default: 'tl', shown: (s) => whereOf(s) === 'screen', options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'width', label: 'Width (px)', kind: 'number', default: 40, min: 4, max: 1000, hint: 'In a corner of the screen, at least 60.' },
    { key: 'height', label: 'Height (px)', kind: 'number', default: 6, min: 2, max: 100, hint: 'With labels, at least 9.' },
    { key: 'onlyBelow', label: 'Show only when below the most', kind: 'bool', default: false },
    { key: 'fade', label: 'Fade after (s, 0: never)', kind: 'number', default: 0, min: 0, max: 3600, hint: 'Seconds after its variable last changed.' },
    { key: 'label', label: 'Label on each bar', kind: 'bool', default: false },
  ],
  summary: (s) => [
    barsOf(s).map((b) => b.name).join(', ') || 'no bars',
    whereOf(s) === 'screen' ? `in the ${cornerOf(s)} corner` : 'over it',
    bool(s.onlyBelow) ? 'only when below the most' : '',
    fadeOf(s) > 0 ? `fades after ${lit(fadeOf(s))} s` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => {
    const bad = text(s.bars).split(',').map((p) => p.split(':')[0].trim()).find((n) => n && NOT_A_VARIABLE.has(ident(n)));
    if (bad) return `“${bad}” is one of its own settings, not a variable of yours: name the variable something else.`;
    if (!barsOf(s).length) return '📊 Name at least one bar (hp:Health:#e33).';
    return null;
  },
  events: (s) => [event(whereOf(s) === 'screen' ? 'drawGui' : 'draw', [code(drawCode(s))])],
};
