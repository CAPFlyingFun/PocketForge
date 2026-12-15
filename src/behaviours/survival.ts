// behaviours/survival.ts
// ------------------------------------------------------------
// 🍖 SURVIVAL NEEDS: the simple game kind (Ant Scout's food and water), not a human body (that's 🫀 Body stats).
// Needs (hunger, thirst, energy, warmth: names are yours) drain over time; safe zones / refill nodes (a Nest, a Pond,
// a Campfire) refill them while the copy is inside; while a need is at 0 it hurts a named health variable, and while
// every need is fairly full the health slowly comes back. A `live` switch turns the whole thing on and off.
//
// The events it makes:
//   ✨ When created       each need's variable (its most: name + Max), what it keeps (self.vars._survival)
//   🚶 Every frame        drain, refill inside zones, starving damage, regeneration, 📨 starving / fed
//
// It writes the health variable directly (❤️ Health & damage's hp by default), so that behaviour tells "hurt", flashes
// and handles death at 0. It keeps: self.vars._survival = { live, starving, inside }.
// It tells the copy 📨 "starving" (a need ran out; self.vars._survival.starving is its name) and 📨 "fed".
// ------------------------------------------------------------
import type { BehaviourDef, SettingDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, text } from './make';

/** A need: its variable, and how much it drains a second (of its most). */
export interface Need { name: string; drain: number }
/** A node that refills: which needs ('*': all of them) and how much a second. */
export interface Zone { node: string; need: string; rate: number }

const nameList = (d: SettingDef & { names?: true }): SettingDef => d;
/** A name code can use ("Hit points" → Hit_points). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };
const NOT_A_VARIABLE = new Set(['x', 'y', 'w', 'h', 'cx', 'cy', 'vars', 'name', 'tag', 'id', 'obj', 'alive', 'visible', 'alpha', 'layer', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'emoji', 'color', 'state', 'age', 'z', 'dragging', 'children']);

/** "hunger 0.35, thirst 0.5" (also "hunger: 0.35", "hunger=0.35"; no number: 0.3) → needs, a name once. */
export function needList(v: unknown): Need[] {
  const out: Need[] = [];
  for (const part of text(v as string).split(',')) {
    const p = part.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    const m = /^(.+?)(?:\s*[:=]\s*|\s+)(-?\d+(?:\.\d+)?)$/.exec(p);
    const name = ident((m ? m[1] : p).trim());
    const drain = m ? Math.max(0, Math.min(1000, Number(m[2]))) : 0.3;
    if (name && !NOT_A_VARIABLE.has(name) && !out.some((o) => o.name === name)) out.push({ name, drain });
  }
  return out;
}
/** "Nest:*:8, Pond:thirst:10" (node : need or * : per second; no need: all; no rate: 5) → zones. */
export function zoneList(v: unknown): Zone[] {
  const out: Zone[] = [];
  for (const part of text(v as string).split(',')) {
    const bits = part.split(':').map((b) => b.trim());
    if (!bits[0]) continue;
    const need = bits[1] && bits[1] !== 'all' ? (bits[1] === '*' ? '*' : ident(bits[1])) : '*';
    const r = Number(bits[2]);
    out.push({ node: bits[0], need, rate: bits[2] !== undefined && Number.isFinite(r) ? Math.max(0, Math.min(100000, r)) : 5 });
  }
  return out;
}

const needsOf = (s: Settings) => needList(s.needs);
const zonesOf = (s: Settings) => zoneList(s.zones);
const mostOf = (s: Settings) => num(s.most, 100, 1, 1000000);
const hpName = (s: Settings) => { const n = ident(text(s.health)); return n || 'hp'; };

function createCode(s: Settings): string {
  const needs = needsOf(s), most = mostOf(s);
  return lines(
    '// 🍖 Survival needs: each need is its own variable (full at its most, name + Max), so blocks and code can read and change it',
    '{',
    ...needs.map((n) => `  if (!(Number(self.vars.${n.name}Max) > 0)) self.vars.${n.name}Max = ${lit(most)};\n  if (typeof self.vars.${n.name} !== 'number') self.vars.${n.name} = self.vars.${n.name}Max;`),
    `  // what it keeps: live (set it false to freeze the needs), the need that ran out, whether it's in a safe zone`,
    `  self.vars._survival = { live: ${bool(s.live) ? 'true' : 'false'}, starving: '', inside: false };`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const needs = needsOf(s), zones = zonesOf(s), hp = `self.vars.${hpName(s)}`, max = `self.vars.${hpName(s)}Max`;
  const harm = num(s.harm, 2, 0, 100000), regen = num(s.regen, 1.5, 0, 100000), thr = num(s.regenAt, 40, 0, 100) / 100;
  const reach = num(s.reach, 0, 0, 10000);
  return lines(
    `// 🍖 Survival needs: ${needs.map((n) => n.name).join(', ') || 'no needs yet'} drain; ${zones.map((z) => z.node).join(', ') || 'no refill nodes yet'} refill`,
    'if (self.vars._survival && self.vars._survival.live) {',
    '  const sv = self.vars._survival;',
    '  const dt = game.dt;',
    `  const needs = ${JSON.stringify(needs)};`,
    `  const zones = ${JSON.stringify(zones)};`,
    '  // 🏠 inside a zone (touching it, with its reach): what each need gets back a second',
    '  const gain = {};',
    '  let inside = false;',
    '  for (const z of zones) {',
    '    for (const o of game.all(z.node)) {',
    `      if (o === self || !o.alive || !(self.x - ${lit(reach)} < o.x + o.w && self.x + self.w + ${lit(reach)} > o.x && self.y - ${lit(reach)} < o.y + o.h && self.y + self.h + ${lit(reach)} > o.y)) continue;`,
    '      inside = true;',
    '      for (const n of needs) if (z.need === \'*\' || z.need === n.name) gain[n.name] = (gain[n.name] || 0) + z.rate;',
    '      break;',
    '    }',
    '  }',
    '  sv.inside = inside;',
    `  // ⏳ drain (not while inside a zone${bool(s.pause) ? '' : ': off, they drain there too'}) and refill, kept between 0 and the most`,
    '  let out = \'\', allFull = needs.length > 0;',
    '  for (const n of needs) {',
    '    const top = Number(self.vars[n.name + \'Max\']) || 0;',
    '    let v = Number(self.vars[n.name]);',
    '    if (!Number.isFinite(v)) v = top;',
    `    if (!(${bool(s.pause) ? 'inside' : 'false'})) v -= n.drain * dt;`,
    '    v += (gain[n.name] || 0) * dt;',
    '    v = Math.max(0, Math.min(top, v));',
    '    self.vars[n.name] = v;',
    '    if (v <= 0 && !out) out = n.name;',
    `    if (!(v > top * ${lit(thr)})) allFull = false;`,
    '  }',
    `  // 💀 a need at 0 hurts ${hpName(s)} (${lit(harm)} a second); every need above ${lit(thr * 100)}% heals it (${lit(regen)} a second)`,
    `  if (typeof ${hp} === 'number') {`,
    `    if (out && ${lit(harm)} > 0) ${hp} = Math.max(0, ${hp} - ${lit(harm)} * dt);`,
    `    else if (!out && allFull && ${lit(regen)} > 0 && Number(${max}) > 0) ${hp} = Math.min(Number(${max}), ${hp} + ${lit(regen)} * dt);`,
    '  }',
    '  // 📨 told when one runs out, and when none is out any more',
    '  if (out !== sv.starving) {',
    '    sv.starving = out;',
    '    game.send(out ? \'starving\' : \'fed\', self);',
    '  }',
    '}',
  );
}

export const survival: BehaviourDef = {
  id: 'survival',
  icon: '🍖',
  name: 'Survival needs',
  group: '❤️ Health & fighting',
  what: 'Needs (hunger, thirst, energy, warmth…) that drain, safe zones that refill them, and health lost while one is empty.',
  words: 'survival needs hunger thirst food water energy warmth cold stamina drain starve starving dehydrated refill safe zone nest campfire base regen health sim ant scout',
  help: [
    'The simple game kind of survival, not a human body (that’s 🫀 Body stats). Name its NEEDS and how fast each drains a second: “hunger 0.35, thirst 0.5, energy 0.2, warmth 0.1”. Each is its own variable (hunger, and hungerMax, their most), so blocks and code read them: {player.hunger}, hunger bars.',
    'REFILL NODES: “Nest:*:8, Pond:thirst:10, Campfire:warmth:6” — a node, the need it refills (* is every need) and how much a second, while this copy touches it (within its reach). Inside one, the needs don’t drain (switch that off if they should).',
    'A need at 0 hurts the HEALTH variable (hp: put ❤️ Health & damage on it for the bar, flashing and death) by Starving damage a second. While every need is above the Regen threshold, health comes back by Regen a second.',
    'It tells the copy 📨 starving (a need ran out: self.vars._survival.starving is its name) and 📨 fed (none is). Turn the whole thing off and on with Live, or in code: self.vars._survival.live = false.',
  ],
  settings: [
    { key: 'live', label: 'Live', kind: 'bool', default: true, hint: 'On: the needs drain and hurt. Off: frozen as they are (code can switch it: self.vars._survival.live).' },
    { key: 'needs', label: 'Needs (name drain a second)', kind: 'text', default: 'hunger 0.35, thirst 0.5', blank: 'hunger 0.35, thirst 0.5', hint: 'Each need: its variable and how much it loses a second. Any names: energy, warmth, oxygen…' },
    { key: 'most', label: 'Most of each need', kind: 'number', default: 100, min: 1, max: 1000000, hint: 'They start full (unless a need has its own value already).' },
    nameList({ key: 'zones', label: 'Refill nodes (node:need:rate)', kind: 'text', default: '', blank: 'e.g. Nest:*:8, Pond:thirst:10', names: true, hint: 'A node, the need it refills (* every need) and how much a second, while it touches this copy.' }),
    { key: 'reach', label: 'Counts as inside within (px)', kind: 'number', default: 0, min: 0, max: 10000, hint: '0: touching. More: a zone that reaches further than its art.' },
    { key: 'pause', label: 'No drain inside a refill node', kind: 'bool', default: true },
    { key: 'health', label: 'Health variable', kind: 'text', default: 'hp', blank: 'hp', hint: 'What starving hurts (its most: the same with Max).' },
    { key: 'harm', label: 'Starving damage (a second)', kind: 'number', default: 2, min: 0, max: 100000, hint: 'Taken while any need is at 0. 0: starving doesn’t hurt.' },
    { key: 'regen', label: 'Regen (a second)', kind: 'number', default: 1.5, min: 0, max: 100000, hint: 'Health back while every need is above the threshold. 0: none.' },
    { key: 'regenAt', label: 'Regen threshold (% of most)', kind: 'number', default: 40, min: 0, max: 100 },
  ],
  summary: (s) => [
    needsOf(s).map((n) => `${n.name} -${lit(n.drain)}/s`).join(', ') || 'no needs',
    zonesOf(s).length ? `refilled by ${[...new Set(zonesOf(s).map((z) => z.node))].join(', ')}` : '',
    bool(s.live) ? '' : 'not live',
  ].filter(Boolean).join(' · '),
  warn: (s) => {
    const bad = text(s.needs).split(',').map((p) => p.trim().split(/[\s:=]/)[0]).find((n) => n && NOT_A_VARIABLE.has(ident(n)));
    if (bad) return `“${bad}” is one of its own settings, not a variable of yours: call that need something else.`;
    if (!needsOf(s).length) return '🍖 Name at least one need (hunger 0.35).';
    const unknown = zonesOf(s).filter((z) => z.need !== '*' && !needsOf(s).some((n) => n.name === z.need)).map((z) => z.need);
    if (unknown.length) return `${[...new Set(unknown)].join(', ')} ${unknown.length > 1 ? 'are' : 'is'} refilled by a node but isn’t one of its needs.`;
    return null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'starving', icon: '😫', label: 'When a need runs out', help: 'A need hit 0: a warning, a sound, a red bar.', make: () => messageEvent('starving', '🍖 Survival needs sends "starving" to this copy when a need hits 0.\nself.vars._survival.starving is its name. Your blocks go under this line.') },
    { key: 'fed', icon: '😌', label: 'When no need is empty', help: 'Every need is above 0 again.', make: () => messageEvent('fed', '🍖 Survival needs sends "fed" to this copy when no need is at 0 any more.\nYour blocks go under this line.') },
  ],
};
