// mechanics/check.ts
// ------------------------------------------------------------
// 🧩 WHAT'S WRONG WITH A MECHANIC'S DEFINITION, in words for a person (none: fine). A problem that starts with ⚠️
// is a warning -- it works, but probably not as meant (a value used nowhere): isWarning() tells them apart, and
// putting a mechanic on a node is refused only for the others.
//
// What's checked: its id ('<source>.<slug>'), name and version (a whole number from 1); its values (keys unique
// and as fill.ts reads them, kinds there are, a default each kind takes, a choice's options); what it makes (event
// types, blocks and their boxes, behaviours and their settings that exist; variables' names as code reads them, once
// filled with the defaults); its {param}s; and a 💬 command's phrases (words/grammar.ts) and what it runs.
//
// {PARAM}s AND THE GAME'S OWN BRACES: a text box's "{score}" shows a variable as the game plays (blocks.ts), a
// shape box's "{piece}" is a variable too, and code has braces of its own -- so in a text, shape or code box (or a
// behaviour setting of those kinds) a {name} that isn't one of the mechanic's values is left as it is. Anywhere
// else -- an event's type or setting, a node / sound / room box, a number box that is exactly "{name}", a
// variable's name -- it's a mistake, and said.
// ------------------------------------------------------------
import type { MechanicDef } from './types';
import { BLOCK_MAP, EVENT_MAP } from '../blocks';
import { BEHAVIOUR_MAP } from '../behaviours';
import { badValue, unknownArgs, VAR_NAME } from '../ops/core';
import { parsePhrase, phraseSlots } from '../words/grammar';
import { paramsUsed } from './fill';
import { defaultsOf, MECHANIC_ID, PARAM_KEY, PARAM_KINDS, paramsOf, takeValue } from './values';
import { mechanicMakes } from './uses';

/** A warning, not an error (it starts with ⚠️). */
export const WARN = '⚠️ ';
export const isWarning = (problem: string) => problem.startsWith(WARN);
/** The phrases' roles a value may name (words/types.ts Role). */
const ROLES = new Set(['number', 'var', 'node', 'who', 'text', 'sound', 'room', 'story', 'table', 'path', 'tile', 'action', 'anim', 'key', 'color', 'emoji', 'seconds', 'degrees', 'direction', 'compare']);
/** Boxes whose words may hold {name}s of the game's own (a variable shown in a text) or braces (code). */
const FREE_KINDS = new Set(['text', 'shape', 'code']);
const ONE = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/;

export interface CheckOptions {
  /** The changes there are (ops/index.ts OP_KINDS): an editor command's changes are checked against them. Left out,
   *  only their shape is (mechanics/ can't read ops/index.ts: it would import in a circle). */
  opKinds?: readonly string[];
}

/** 🩺 What's wrong with a definition (none: fine; ⚠️ warnings: fine, but said). */
export function checkMechanic(def: MechanicDef, opts: CheckOptions = {}): string[] {
  const out: string[] = [];
  if (!def || typeof def !== 'object' || Array.isArray(def)) return ['A mechanic is its id, name, version, values and what it makes.'];
  const at = typeof def.name === 'string' && def.name.trim() ? def.name.trim() : String(def.id ?? 'This mechanic');
  const say = (s: string) => out.push(`${at}: ${s}`);
  const warn = (s: string) => out.push(`${WARN}${at}: ${s}`);

  // ---- its head ----
  if (typeof def.id !== 'string' || !MECHANIC_ID.test(def.id)) say(`its id “${String(def.id ?? '')}” is <source>.<name> (pf.heal, mine.k3x9a2): small letters, digits and - before the dot; letters, digits, _ and - after it`);
  if (typeof def.name !== 'string' || !def.name.trim()) say('it needs a name');
  if (!Number.isInteger(def.version) || def.version < 1) say('its version is a whole number from 1');
  if (typeof def.icon !== 'string') say('its icon is an emoji');
  if (typeof def.what !== 'string') say('what it does is a line of words');
  if (typeof def.source !== 'string' || !def.source) say('it needs a source (mine, pack:<id>, project)');
  if (def.summary !== undefined && typeof def.summary !== 'string') say('its summary is a line of words');
  const known = new Set(Array.isArray(def.params) ? def.params.map((q) => q?.key) : []);
  for (const n of typeof def.summary === 'string' ? paramsUsed(def.summary) : []) if (!known.has(n)) warn(`its summary uses {${n}}, which isn’t one of its values`);

  // ---- its values ----
  const keys = new Set<string>();
  if (!Array.isArray(def.params)) say('its values are a list (none: [])');
  for (const q of Array.isArray(def.params) ? def.params : []) {
    if (!q || typeof q !== 'object') { say('a value isn’t a value (key, label, kind, default)'); continue; }
    const k = String(q.key);
    if (typeof q.key !== 'string' || !PARAM_KEY.test(q.key)) say(`“${k}” can’t be a value’s key (letters, digits and _; not a digit first)`);
    else if (keys.has(q.key)) say(`two values are called ${q.key}`);
    keys.add(k);
    if (typeof q.label !== 'string' || !q.label.trim()) say(`${k} needs a label`);
    if (!PARAM_KINDS.includes(q.kind)) { say(`${k} is a “${String(q.kind)}”, which isn’t a kind there is (${PARAM_KINDS.join(', ')})`); continue; }
    if (q.kind === 'choice' && !(Array.isArray(q.options) && q.options.length && q.options.every((o) => Array.isArray(o) && typeof o[0] === 'string' && typeof o[1] === 'string'))) { say(`${k} is a choice with no options`); continue; }
    if (q.min !== undefined && !Number.isFinite(q.min)) say(`${k}’s smallest is a number`);
    if (q.max !== undefined && !Number.isFinite(q.max)) say(`${k}’s biggest is a number`);
    if (Number.isFinite(q.min) && Number.isFinite(q.max) && q.min! > q.max!) say(`${k}’s smallest is bigger than its biggest`);
    const r = takeValue(q, q.default);
    if (!r.ok) say(`${k}’s default: ${r.problem}`);
    if (q.role !== undefined && !ROLES.has(q.role)) say(`${k}’s role “${q.role}” isn’t one there is`);
  }

  // {param}s: a {name} inside a strict spot, or an exact "{name}" anywhere but a free box, has to be one of its values
  const strict = (v: unknown, where: string) => { for (const n of paramsUsed(v)) if (!keys.has(n)) say(`${where} uses {${n}}, which isn’t one of its values`); };
  const loose = (v: unknown, where: string) => { if (typeof v === 'string') { const one = ONE.exec(v); if (one && !keys.has(one[1])) say(`${where} is {${one[1]}}, which isn’t one of its values`); } };
  const byKind = (kind: string | undefined, v: unknown, where: string) => (kind && FREE_KINDS.has(kind) ? undefined : kind === 'expr' ? loose(v, where) : strict(v, where));

  // ---- what it makes ----
  const m = def.makes;
  if (!m || typeof m !== 'object' || Array.isArray(m)) say('what it makes is events, behaviours, vars and globals');
  else {
    if (m.events !== undefined && !Array.isArray(m.events)) say('its events are a list');
    (Array.isArray(m.events) ? m.events : []).forEach((ev, i) => {
      const where = `event ${i + 1}`;
      if (!ev || typeof ev !== 'object') { say(`${where} isn’t an event`); return; }
      // (an event's kind is as written: never a value)
      if (typeof ev.type !== 'string' || !EVENT_MAP[ev.type]) say(`${where}: there’s no event “${String(ev.type)}”`);
      if (ev.param !== undefined) {
        strict(ev.param, `${where}’s setting`);
        if (typeof ev.param !== 'string') say(`${where}’s setting is words`);
      }
      if (!Array.isArray(ev.actions)) { say(`${where}’s blocks are a list`); return; }
      ev.actions.forEach((a, j) => {
        const w = `${where}, block ${j + 1}`;
        if (!a || typeof a !== 'object') { say(`${w} isn’t a block`); return; }
        const bd = BLOCK_MAP[a.block];
        if (!bd) { say(`${w}: there’s no block “${String(a.block)}”`); return; }
        if (!a.args || typeof a.args !== 'object' || Array.isArray(a.args)) { say(`${w}: its boxes are given by their names`); return; }
        const bad = unknownArgs(a.block, a.args);
        if (bad.length) say(`${w}: the block ${a.block} has no box “${bad[0]}”`);
        for (const [key, v] of Object.entries(a.args)) byKind(bd.params.find((q) => q.key === key)?.kind, v, `${w}’s ${key}`);
      });
    });

    if (m.behaviours !== undefined && !Array.isArray(m.behaviours)) say('its behaviours are a list');
    (Array.isArray(m.behaviours) ? m.behaviours : []).forEach((b, i) => {
      const where = `behaviour ${i + 1}`;
      if (!b || typeof b !== 'object') { say(`${where} isn’t a behaviour`); return; }
      const bd = BEHAVIOUR_MAP[b.id];
      if (!bd) { say(`there’s no behaviour “${String(b.id)}”`); return; }
      if (b.settings !== undefined && (!b.settings || typeof b.settings !== 'object' || Array.isArray(b.settings))) { say(`${bd.name}’s settings are given by their names`); return; }
      for (const [key, v] of Object.entries(b.settings ?? {})) {
        const sd = bd.settings.find((s) => s.key === key);
        if (!sd) say(`${bd.icon} ${bd.name} has no setting “${key}”`);
        else byKind(sd.kind === 'number' ? 'expr' : sd.kind === 'bool' ? 'expr' : sd.kind, v, `${bd.name}’s ${key}`);
      }
    });

    // variables: their names as code reads them, once filled with the defaults
    const filled = mechanicMakes(def, defaultsOf(def));
    for (const list of ['vars', 'globals'] as const) {
      const raw = m[list];
      if (raw === undefined) continue;
      if (!Array.isArray(raw)) { say(`its ${list} are a list`); continue; }
      raw.forEach((v, i) => {
        const where = `${list === 'vars' ? 'variable' : '🌐 game variable'} ${i + 1}`;
        if (!v || typeof v !== 'object') { say(`${where} isn’t a variable`); return; }
        strict(v.name, `${where}’s name`);
        loose(v.value, `${where}’s value`);
        const f = (filled[list] ?? [])[i];
        if (!f || typeof f.name !== 'string' || !VAR_NAME.test(f.name)) say(`${where}: “${String(f?.name ?? v.name)}” can’t be a variable’s name (letters, digits and _; not a digit first)`);
        else { const bv = badValue(f.value); if (bv) say(`${f.name}: ${bv}`); }
      });
    }
  }

  // ---- 💬 a custom Say it command ----
  const c = def.command;
  if (c !== undefined) {
    if (!c || typeof c !== 'object') say('its command is its phrases (and, for an editor command, its changes)');
    else {
      if (!Array.isArray(c.phrases) || !c.phrases.length) say('a command needs a phrase to be said by');
      for (const ph of Array.isArray(c.phrases) ? c.phrases : []) {
        if (typeof ph !== 'string') { say('a phrase is words'); continue; }
        const r = parsePhrase(ph);
        if (!r.ok) { say(r.problem); continue; }
        for (const slot of phraseSlots(r.seq)) if (!keys.has(slot)) say(`“${ph}” uses {${slot}}, which isn’t one of its values`);
      }
      if (c.on !== undefined && typeof c.on !== 'boolean') say('its command is on or off (true / false)');
      if (c.editor) {
        if (!Array.isArray(c.ops) || !c.ops.length) say('an editor command runs changes: it has none');
        (Array.isArray(c.ops) ? c.ops : []).forEach((op, i) => {
          if (!op || typeof op !== 'object' || typeof (op as { op?: unknown }).op !== 'string') { say(`its change ${i + 1} isn’t a change`); return; }
          const kind = (op as { op: string }).op;
          if (opts.opKinds && !opts.opKinds.includes(kind)) say(`its change ${i + 1}: there’s no change “${kind}”`);
          // (every string in it, however deep: a field that is exactly "{name}" takes a value)
          const walk = (v: unknown, where: string): void => {
            if (typeof v === 'string') loose(v, where);
            else if (Array.isArray(v)) v.forEach((x, j) => walk(x, `${where} ${j + 1}`));
            else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
          };
          for (const [field, v] of Object.entries(op)) walk(v, `its change ${i + 1}’s ${field}`);
        });
      } else if (!(m && Array.isArray(m.events) && m.events.length)) say('a command puts the blocks of its first event where it’s said: it makes no events');
    }
  }

  // ---- ⚠️ a value used nowhere ----
  const used = new Set<string>([...paramsUsed(m), ...paramsUsed(c?.ops)]);
  for (const q of paramsOf(def)) if (PARAM_KEY.test(q.key) && !used.has(q.key)) warn(`${q.key} is used nowhere in what it makes`);
  return out;
}

/** The problems that stop it being used (its warnings left out). */
export const mechanicErrors = (def: MechanicDef, opts?: CheckOptions) => checkMechanic(def, opts).filter((x) => !isWarning(x));
