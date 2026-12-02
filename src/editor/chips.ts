// ============================================================
// 🟣🟡🟢 SENTENCE BLOCKS: a block reads as a line, and each part you can change is a coloured word
// ============================================================
// Tapping a coloured word opens a little helper for just that part (the "mini tutorial"): the
// choices that make sense there, each with a line on what it does, and a box to type it yourself.
// The block's full form (▸) is still there for everything at once.
//
// Colours (one kind each, as GDevelop does):
//   purple  an object        (Rock, Pebble)
//   yellow  a number         (250, irandom(1, 5))
//   green   a place: x or y  (my x, tap x)
//   pink    a choice         (nearest, farthest)
//   blue    text and the rest
import type { Action } from '../types';
import { BLOCK_MAP, type ParamDef as BlockParam } from '../blocks';
import { allPlaced } from '../rooms';
import { PAD_BUTTONS } from '../runtime';
import { h, sheet } from '../ui';
import { editRoom, state } from './state';
import { withAutocomplete } from './codeHelp';
import { allIds, codeName, knownVars } from '../names';
import { POINT_OWNER } from '../pointBlocks';
import { pointChoices } from './pointsEditor';

type Kind = 'obj' | 'num' | 'pos' | 'pick' | 'txt';

/** Which colour a part is. */
export function chipKind(p: BlockParam): Kind {
  if (isWho(p)) return 'obj';
  if (p.kind === 'object') return 'obj';
  if (p.kind === 'choice' || (p.kind as string) === 'dir') return 'pick';
  if (p.kind === 'expr') return isPlace(p) || isSpot(p) ? 'pos' : isCond(p) ? 'txt' : 'num';
  return 'txt';
}
// 📏 a place to measure from or to (me, the nearest Rock, the finger, a point)
export const isSpot = (p: BlockParam) => p.kind === 'expr' && (p.key === 'from' || p.key === 'to' || p.key === 'toward');
// 🔢 whose variable (me, other, global, a node, nearest('Ship'), an ID)
export const isWho = (p: BlockParam) => (p.key === 'of' || p.key === 'target') && p.kind === 'expr';
// (a condition: code, not a number)
const isCond = (p: BlockParam) => p.key === 'condition';
const isPlace = (p: BlockParam) => /^(x|y|tx|ty)$/i.test(p.key) || /^(x|y)\b/i.test(p.label);
const isY = (p: BlockParam) => /y$/i.test(p.key) || /^y\b/i.test(p.label);

/** A value as the sentence shows it ("self.x" reads "my x"). */
export function chipText(p: BlockParam, v: unknown): string {
  // (a box an older save doesn't have yet reads its starting value: what the block does with it)
  if (v === undefined && p.default !== undefined && p.default !== '') v = p.default;
  if (v === undefined || v === '') return p.blank ?? '?';
  const s = String(v);
  const opt = p.options?.find(([val]) => val === s);
  if (opt) return opt[1].split(' (')[0];
  const said: Record<string, string> = {
    'self.x': 'my x', 'self.y': 'my y', 'self.cx': 'my x', 'self.cy': 'my y',
    'game.pointer.x': 'tap x', 'game.pointer.y': 'tap y',
  };
  if (said[s]) return said[s];
  // (a place: me, the nearest Rock, the finger, a point)
  if (s === 'self') return 'me';
  if (p.key === 'of' || p.key === 'target') return whoText(s);
  if (s === 'game.pointer') return 'the finger';
  if (s === 'player') return '🎮 the player';
  const found = /^self\.find\('([^']+)'(?:, '(\w+)')?\)$/.exec(s);
  if (found) return `the ${found[2] === 'random' ? 'random' : found[2] || 'nearest'} ${found[1]}`;
  const pt = /^\(\{ x: (.+), y: (.+) \}\)$/.exec(s);
  if (pt) return `(${pt[1]}, ${pt[2]})`;
  const near = /^game\.nearest\('([^']+)', self\)\?\.(c?)(x|y) \?\? 0$/.exec(s);
  if (near) return `${near[1]}'s ${near[3]}`;
  const rnd = /^(i?random)\(([^,]+),\s*([^)]+)\)$/.exec(s);
  if (rnd) return `random ${rnd[2].trim()}–${rnd[3].trim()}`;
  return s.length > 22 ? s.slice(0, 20) + '…' : s;
}

/**
 * The block's line, its parts as coloured words. `set` changes one part (as its box in the form does);
 * `more` opens the full form (a part this helper has nothing better for).
 */
export function sentence(action: Action, set: (key: string, v: string) => void, more: () => void): Node[] {
  const def = BLOCK_MAP[action.block];
  if (!def) return [document.createTextNode(action.block)];
  const out: Node[] = [];
  // ("…or the nearest Pebble…": a line that carries on the If above it)
  const joined = !!action.args.join && /^If\b/.test(def.label);
  const label = joined ? def.label.replace(/^If\b/, '') : def.label;
  const bits = label.split(/(\{\w+\})/);
  // ("…or": tap to make it "…and")
  if (joined) out.push(h('button', {
    class: 'bchip k-pick', type: 'button', 'data-chip': 'join', 'aria-label': `${action.args.join === 'and' ? 'and' : 'or'}: tap to switch`,
    onclick: (e: Event) => { e.stopPropagation(); set('join', action.args.join === 'and' ? 'or' : 'and'); },
  }, action.args.join === 'and' ? '…and' : '…or'));
  const paramOf = (bit: string | undefined) => { const m = /^\{(\w+)\}$/.exec(bit ?? ''); return m ? def.params.find((q) => q.key === m[1]) : undefined; };
  bits.forEach((bit, i) => {
    const p = paramOf(bit);
    if (!p) {
      // "at x{x} y{y}": the part already says "my x", so the letter goes ("at my x, my y")
      const next = paramOf(bits[i + 1]);
      if (next && chipKind(next) === 'pos') {
        bit = bit.replace(/\b[xy]\s*$/i, '');
        if (!bit.trim() && i > 0 && paramOf(bits[i - 1]) && chipKind(paramOf(bits[i - 1])!) === 'pos') bit = ', ';
      }
      if (bit) out.push(document.createTextNode(bit));
      return;
    }
    out.push(h('button', {
      class: `bchip k-${chipKind(p)}`, type: 'button', 'data-chip': p.key,
      'aria-label': `${p.label}: ${chipText(p, action.args[p.key])}. Tap to change`,
      onclick: (e: Event) => { e.stopPropagation(); openChip(action, p, (v) => set(p.key, v), more); },
    }, chipText(p, action.args[p.key])));
  });
  return out;
}

/** A row in a helper: a name and one line on what it does. */
const choice = (title: string, desc: string, on: boolean, act: () => void, arrow = false) =>
  h('button', { class: 'chip-choice' + (on ? ' on' : ''), type: 'button', onclick: act },
    h('span', { class: 'chip-choice-text' }, h('b', null, title), h('span', null, desc)),
    arrow ? h('span', { class: 'chip-arrow' }, '›') : null);

/** The helper for one part. */
export function openChip(action: Action, p: BlockParam, set: (v: string) => void, more: () => void) {
  const kind = chipKind(p);
  const cur = String(action.args[p.key] ?? '');
  let close = () => {};
  const use = (v: string) => { set(v); close(); };
  const others = state.project.objects;
  const body = h('div', { class: `chip-sheet k-${kind}` });
  const say = (t: string) => body.append(h('p', { class: 'chip-hint' }, t));

  // ✏️ type it: every helper ends with a box (code welcome, suggestions as you type)
  const typeIt = (placeholder: string) => {
    // (Return, or the ✓ Done over a phone's keyboard, uses what's typed: keyboardDone.ts)
    const box = withAutocomplete(h('input', { value: cur, placeholder, spellcheck: false, autocapitalize: 'off', autocorrect: 'off', class: 'mono', enterkeyhint: 'done', 'data-done': 'enter' }) as HTMLInputElement);
    // (after the autocomplete's own: an Enter that picked a suggestion has been taken already)
    box.addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); box.blur(); use(box.value); } });
    body.append(h('div', { class: 'chip-type' },
      h('label', { class: 'chip-type-label' }, '✏️ Type it', box),
      h('button', { class: 'btn primary', type: 'button', onclick: () => use(box.value) }, 'Use')));
  };

  if (p.key === 'key' && p.kind === 'text') { openKeyPicker(cur, use); return; }
  if (isWho(p)) { openWhoPicker(cur, use, p.key === 'target' ? (action.block === 'takeControl' ? 'take' : 'check') : 'var'); return; }
  if (p.key === 'action' && p.kind === 'text') { openActionPicker(cur, use); return; }
  if (isSpot(p)) {
    say(p.key === 'from' ? 'Measure from where?' : p.key === 'toward' ? 'Head toward what?' : 'Measure to where?');
    const pickObj = (which: string, words: string) => {
      body.replaceChildren(h('p', { class: 'chip-hint' }, `${words}: of which node?`),
        ...others.map((o) => choice(`${o.sprite.emoji ?? ''} ${o.name}`.trim(), `${words} ${o.name}`, false, () => use(which === 'nearest' ? `self.find('${o.name}')` : `self.find('${o.name}', '${which}')`))));
    };
    body.append(
      choice('Me', 'This node', cur === 'self', () => use('self')),
      choice('The nearest…', 'The closest copy of a node (Rock, Pebble…)', /^self\.find\('[^']+'\)$/.test(cur), () => pickObj('nearest', 'The nearest'), true),
      choice('The farthest…', 'The copy furthest away', /'farthest'\)$/.test(cur), () => pickObj('farthest', 'The farthest'), true),
      choice('A random one…', 'One at random, kept until it’s gone', /'random'\)$/.test(cur), () => pickObj('random', 'A random'), true),
      choice('🎮 The player', 'The copy the player controls now', cur === 'player', () => use('player')),
      ...(p.key === 'toward' ? [choice('Nowhere', 'Just stay together', !cur, () => use(''))] : []),
      choice('The finger / mouse', 'Where it touches the screen (or the mouse)', cur === 'game.pointer', () => use('game.pointer')),
      choice('A point (x, y)', 'A fixed spot in the room', /^\(\{ x:/.test(cur), () => {
        const m = /^\(\{ x: (.+), y: (.+) \}\)$/.exec(cur);
        const x = h('input', { type: 'text', inputmode: 'decimal', value: m ? m[1] : '100' , enterkeyhint: 'done' }) as HTMLInputElement;
        const y = h('input', { type: 'text', inputmode: 'decimal', value: m ? m[2] : '100' , enterkeyhint: 'done' }) as HTMLInputElement;
        body.replaceChildren(h('p', { class: 'chip-hint' }, 'A point in the room: x left to right, y top to bottom.'),
          h('div', { class: 'row2' }, h('label', { class: 'field' }, h('span', null, 'x'), x), h('label', { class: 'field' }, h('span', null, 'y'), y)),
          h('button', { class: 'btn primary', type: 'button', onclick: () => use(`({ x: ${x.value.trim() || 0}, y: ${y.value.trim() || 0} })`) }, 'Use it'));
      }, true),
    );
    typeIt("code: self, game.pointer, self.find('Rock')");
  } else if (p.key === 'point' && POINT_OWNER[action.block]) {
    // 📍 a point's name: this node's points, or those of the node in the block's own Node box (pointBlocks.ts)
    const node = POINT_OWNER[action.block] === 'self' ? others.find((o) => o.id === state.selectedObjectId) : others.find((o) => o.name === String(action.args.object ?? ''));
    say(node ? `Which of ${node.name}’s points? (its 📍 Pivot & points, in its Node tab)` : 'Which point? (pick its node first)');
    body.append(choice('✛ Its pivot', 'What it turns round: its middle, unless it has one of its own', !cur, () => use('')));
    for (const n of pointChoices(node)) body.append(choice(`● ${n}`, 'One of its named points', cur === n, () => use(n)));
    typeIt('a point’s name: Muzzle');
  } else if (kind === 'obj') {
    say(p.blank ? `Which node? (or ${p.blank})` : 'Which node? Tick more than one and it takes any of them.');
    const chosen = new Set(cur.split(',').map((n) => n.trim()).filter(Boolean));
    if (p.blank) body.append(choice(`(${p.blank})`, 'Leave it empty', !cur, () => use('')));
    for (const o of others) {
      const box = h('input', { type: 'checkbox', checked: chosen.has(o.name), 'aria-label': `Also ${o.name}`, onclick: (e: Event) => e.stopPropagation(), onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) chosen.add(o.name); else chosen.delete(o.name); } });
      const n = allPlaced(state.project).filter((i) => i.objectId === o.id).length;
      body.append(h('div', { class: 'chip-obj' + (chosen.has(o.name) ? ' on' : '') }, box,
        h('button', { class: 'chip-obj-name', type: 'button', onclick: () => use(o.name) },
          h('span', { class: 'chip-emoji' }, o.sprite.emoji ?? '⬜'), h('b', null, o.name), h('span', null, o.id === state.selectedObjectId ? 'this node' : n ? `${n} placed` : 'made in play'))));
    }
    body.append(h('button', { class: 'btn primary', type: 'button', onclick: () => { const v = others.filter((o) => chosen.has(o.name)).map((o) => o.name).join(', '); if (v) use(v); } }, 'Use the ticked ones'));
  } else if (kind === 'pick') {
    say(p.label);
    for (const [val, label] of p.options ?? []) {
      const [name, why] = label.split(' (');
      body.append(choice(name, why ? why.replace(/\)$/, '') : '', val === cur, () => use(val)));
    }
  } else if (kind === 'pos') {
    const axis = isY(p) ? 'y' : 'x';
    const room = editRoom(), roomW = room.width ?? state.project.settings.width, roomH = room.height ?? state.project.settings.height;
    say(axis === 'x' ? 'x is left to right across the room. Which x?' : 'y is top to bottom down the room. Which y?');
    body.append(
      choice(`My ${axis}`, 'Where this node is', cur === `self.${axis}` || cur === `self.c${axis}`, () => use(`self.${axis}`)),
      choice(`Tap / mouse ${axis}`, 'Follows the finger, or the mouse on a computer', cur === `game.pointer.${axis}`, () => use(`game.pointer.${axis}`)),
      choice(`Another node’s ${axis}`, 'Pick one next: the nearest copy of it', /game\.nearest/.test(cur), () => {
        body.replaceChildren(h('p', { class: 'chip-hint' }, `Whose ${axis}? (the nearest one of them)`),
          ...others.map((o) => choice(`${o.sprite.emoji ?? ''} ${o.name}`.trim(), `The nearest ${o.name}’s ${axis}`, false, () => use(`game.nearest('${o.name}', self)?.c${axis} ?? 0`))));
      }, true),
      // (the room's own size: a room 3 screens wide said "800 the right" -- found playtesting)
      choice('A number', axis === 'x' ? `A fixed spot: 0 is the left edge, ${roomW} the right` : `A fixed spot: 0 is the top, ${roomH} the bottom`, /^-?\d/.test(cur), () => {
        const box = body.querySelector('.chip-type input') as HTMLInputElement | null;
        // (a box still holding code -- self.x -- is emptied for a number, and its old value kept as the hint)
        if (box && !/^-?\d/.test(box.value)) { box.placeholder = box.value || box.placeholder; box.value = ''; }
        box?.focus();
      }),
      choice('Random', axis === 'x' ? `Somewhere across the room (0 to ${roomW}), or between two numbers you pick` : `Somewhere down the room (0 to ${roomH}), or between two numbers you pick`,
        /random\(/.test(cur), () => randomIn(cur, use, [0, axis === 'x' ? roomW : roomH])),
    );
    typeIt(`a number, or code like game.pointer.${axis} + 20`);
  } else if (kind === 'num') {
    say(p.label);
    const nums = h('div', { class: 'chip-nums' }, quickNumbers(p, cur).map((n) => h('button', { class: 'btn small' + (String(n) === cur ? ' on' : ''), type: 'button', onclick: () => use(String(n)) }, String(n))));
    body.append(nums,
      choice('Random', 'A new random number each time it runs', /random\(/.test(cur), () => randomIn(cur, use, randomRange(p))));
    const vars = [...(state.project.globals ?? []).map((v) => ({ code: `game.vars.${v.name}`, name: v.name, who: 'game' })),
      ...(state.project.objects.find((o) => o.id === state.selectedObjectId)?.vars ?? []).map((v) => ({ code: `self.vars.${v.name}`, name: v.name, who: 'this node' }))];
    // (the game's own score, lives and health first; then every variable -- 6 shown, the rest a tap away: only the first
    // 6 were offered, and a 7th couldn't be picked -- found playtesting)
    const st = state.project.settings;
    const own = [{ code: 'game.score', name: st.scoreLabel || 'Score', who: 'the score' },
      ...(st.lives ? [{ code: 'game.lives', name: 'Lives', who: 'lives left' }] : []),
      ...(st.showHealth ? [{ code: 'game.health', name: 'Health', who: 'the game’s health' }] : [])];
    for (const v of own) body.append(choice(v.name, `Its value now (${v.who})`, cur === v.code, () => use(v.code)));
    const shown = (v: { code: string; name: string; who: string }) => choice(`Variable: ${v.name}`, `Its value (${v.who})`, cur === v.code, () => use(v.code));
    for (const v of vars.slice(0, 6)) body.append(shown(v));
    if (vars.length > 6) {
      const more = choice(`…${vars.length - 6} more variables`, vars.slice(6).map((v) => v.name).join(', '), false, () => { more.replaceWith(...vars.slice(6).map(shown)); }, true);
      body.append(more);
    }
    typeIt('a number, or code like irandom(1, 5)');
  } else if (p.key === 'state' && p.kind === 'text') {
    // 🔀 a state: the ones this node already uses (its state events, its Go to state blocks)
    say('Which state? (or type a new one)');
    const node = state.project.objects.find((o) => o.id === state.selectedObjectId);
    const names = new Set<string>();
    for (const e of node?.events ?? []) {
      if (/^state(Enter|Step|Exit)$/.test(e.type) && e.param) names.add(e.param);
      for (const a of e.actions) if ((a.block === 'setState' || a.block === 'ifState') && a.args.state) names.add(String(a.args.state));
    }
    for (const n of names) body.append(choice(`🔀 ${n}`, cur === n ? 'chosen' : '', cur === n, () => use(n)));
    if (!names.size) say('None yet: type a name (search, carry, home…).');
    typeIt('a state: search, carry, home');
  } else if (p.key === 'name' && p.kind === 'text' && /Var|Global|clampVar|setNoise/.test(action.block)) {
    // 🔢 a variable's name: the ones the game already uses (so a second one isn't made by a slip)
    const globalBlock = /Global/.test(action.block) || ['global', 'game'].includes(String(action.args.of ?? '').trim());
    say(globalBlock ? 'Which 🌐 global variable? (or type a new name)' : 'Which variable? (or type a new name)');
    const sel = state.project.objects.find((o) => o.id === state.selectedObjectId);
    const vs = knownVars(state.project).filter((v) => (globalBlock ? v.global : !v.global));
    const seen = new Set<string>();
    for (const v of vs.sort((a, b) => Number(b.node === sel?.name) - Number(a.node === sel?.name))) {
      if (seen.has(v.name)) continue;
      seen.add(v.name);
      body.append(choice(v.name, `${v.global ? '🌐 global' : `${v.node}’s own`}${v.start === undefined ? '' : `, starts ${JSON.stringify(v.start)}`}`, v.name === cur, () => use(v.name)));
    }
    if (!vs.length) say('None yet: type a name to make one.');
    typeIt('a name: hp, range, ammo');
  } else {
    say(p.label);
    typeIt(p.kind === 'text' ? 'type here' : '');
  }
  body.append(h('button', { class: 'btn small chip-more', type: 'button', onclick: () => { close(); more(); } }, '▸ All of this block’s settings'));
  close = sheet(p.label.split(' (')[0], body);
  (body.querySelector('.chip-choice.on, .chip-obj.on .chip-obj-name') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
}

/** A few good numbers for a box (around its current value). */
function quickNumbers(p: BlockParam, cur: string): number[] {
  const n = Number(cur);
  const base = Number.isFinite(n) && cur !== '' ? n : Number(p.default ?? 1) || 1;
  if (/turn|angle|deg|°/i.test(p.label)) return [0, 2, 4, 6, 10, 90, 180];
  if (/px|pixel|within|range|distance/i.test(p.label + p.key)) return [50, 100, 150, 200, 250, 400];
  if (/second|time|every/i.test(p.label)) return [0.1, 0.25, 0.5, 1, 2, 5];
  const steps = [base / 4, base / 2, base, base * 2, base * 4].map((v) => Math.round(v * 100) / 100);
  return [...new Set(steps.filter((v) => v !== 0 || base === 0))];
}

/** 🎲 A random range that fits a box (its label says what it is): an angle 0–360, seconds 1–3, a distance 50–200,
 *  else a dice's 1–6. (A place across the room is given by its caller: 0 to the room's width or height.) */
function randomRange(p: BlockParam): [number, number] {
  if (/turn|angle|deg|°|direction/i.test(p.label + p.key)) return [0, 360];
  if (/second|time|every|wait/i.test(p.label + p.key)) return [1, 3];
  if (/speed/i.test(p.label + p.key)) return [2, 5];
  if (/px|pixel|within|range|distance/i.test(p.label + p.key)) return [50, 200];
  return [1, 6];
}

/** 🎲 Between two numbers (`range`: what it starts at when the box isn't random yet). */
function randomIn(cur: string, use: (v: string) => void, range: [number, number] = [1, 6]) {
  const m = /(i?random)\(\s*([^,]+)\s*,\s*([^)]+)\)/.exec(cur);
  const min = h('input', { type: 'number', inputmode: 'decimal', value: m ? m[2] : range[0], enterkeyhint: 'done' }) as HTMLInputElement;
  const max = h('input', { type: 'number', inputmode: 'decimal', value: m ? m[3] : range[1], enterkeyhint: 'done' }) as HTMLInputElement;
  const whole = h('input', { type: 'checkbox', checked: !m || m[1] === 'irandom' }) as HTMLInputElement;
  const close = sheet('🎲 Random', h('div', null,
    h('div', { class: 'row2' }, h('label', { class: 'field' }, h('span', null, 'From'), min), h('label', { class: 'field' }, h('span', null, 'To'), max)),
    h('label', { class: 'field check' }, whole, h('span', null, 'Whole numbers only')),
    h('button', { class: 'btn primary', type: 'button', onclick: () => { close(); use(`${whole.checked ? 'irandom' : 'random'}(${Number(min.value) || 0}, ${Number(max.value) || 0})`); } }, 'Use it')));
}

// ============================================================
// ⌨ KEYS AND 🎮 ACTIONS: a key by pressing it (or from the list), an action from the game's
// ============================================================
/** The keys a game most often wants, by the names PocketForge reads (game.keyHeld('W')). */
export const COMMON_KEYS = ['Up', 'Down', 'Left', 'Right', 'W', 'A', 'S', 'D', 'Space', 'Enter', 'Shift', 'Escape', 'Z', 'X', 'C', 'Q', 'E', 'R', 'F', '1', '2', '3', 'Tab', 'Control'];
/** A key's name as people say it, from what the browser calls it ('ArrowUp' → 'Up', ' ' → 'Space'). */
export function keyLabel(key: string): string {
  const k = key === ' ' ? 'Space' : key.replace(/^Arrow/, '');
  return k.length === 1 ? k.toUpperCase() : k;
}
/** ⌨ Pick a key: press it (on a keyboard), or tap one of the list. */
export function openKeyPicker(cur: string, set: (key: string) => void) {
  let close = () => {};
  const done = (k: string) => { window.removeEventListener('keydown', listen, true); set(k); close(); };
  const listen = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); done(keyLabel(e.key)); };
  window.addEventListener('keydown', listen, true);
  // 🎮 a controller's button pressed picks it too (watched while this is open)
  const was = new Set<number>();
  try { for (const p of navigator.getGamepads?.() ?? []) p?.buttons.forEach((b, i) => { if (b.pressed) was.add(i); }); } catch { /* none */ }
  const watch = () => {
    if (!body.isConnected) return;
    try {
      for (const p of navigator.getGamepads?.() ?? []) {
        const i = p?.buttons.findIndex((b, j) => b.pressed && !was.has(j)) ?? -1;
        if (i >= 0 && PAD_BUTTONS[i]) { done(`Pad ${PAD_BUTTONS[i]}`); return; }
      }
    } catch { /* none */ }
    requestAnimationFrame(watch);
  };
  const typed = h('input', { placeholder: 'or type one: P, 9, Backspace…', autocapitalize: 'off', spellcheck: false, class: 'mono' }) as HTMLInputElement;
  const body = h('div', { class: 'chip-sheet k-pick' },
    h('p', { class: 'chip-hint' }, '⌨️ Press a key on a keyboard now — or tap one:'),
    h('div', { class: 'chip-nums' }, COMMON_KEYS.map((k) => h('button', { class: 'btn small' + (k.toLowerCase() === cur.toLowerCase() ? ' on' : ''), type: 'button', onclick: () => done(k) },
      ({ Up: '↑ Up', Down: '↓ Down', Left: '← Left', Right: '→ Right' } as Record<string, string>)[k] ?? k))),
    h('p', { class: 'chip-hint' }, '🎮 A controller: press its button now — or tap one (Xbox names; PlayStation ✕ = A, ○ = B, □ = X, △ = Y):'),
    h('div', { class: 'chip-nums' }, PAD_BUTTONS.map((b) => h('button', { class: 'btn small' + (`pad ${b}`.toLowerCase() === cur.toLowerCase() ? ' on' : ''), type: 'button', onclick: () => done(`Pad ${b}`) }, `🎮 ${b}`))),
    h('div', { class: 'chip-type' }, h('label', { class: 'chip-type-label' }, 'Another key', typed), h('button', { class: 'btn primary', type: 'button', onclick: () => { if (typed.value.trim()) done(typed.value.trim()); } }, 'Use')),
  );
  // (typing in its own box is typing, not picking)
  typed.addEventListener('keydown', (e) => e.stopPropagation(), true);
  close = sheet('⌨️ Which key or button?', body);
  requestAnimationFrame(watch);
  const obs = new MutationObserver(() => { if (!body.isConnected) { window.removeEventListener('keydown', listen, true); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });
}
/** 🎮 Pick one of the game's actions (or make a new one, named). */
export function openActionPicker(cur: string, set: (name: string) => void) {
  const acts = (state.project.settings.actions ??= []);
  let close = () => {};
  const fresh = h('input', { placeholder: 'a new action: Fire, Jump, Dash…' }) as HTMLInputElement;
  const body = h('div', { class: 'chip-sheet k-pick' },
    h('p', { class: 'chip-hint' }, '🎮 An action is set off by any of its inputs — keys, an on-screen button, a tap — set up in the Game tab → Actions.'),
    ...acts.map((a) => choice(a.name, [...(a.keys ?? []).map((k) => `⌨ ${k}`), ...(a.ui ?? []).map((u) => `📱 ${u}`), ...(a.tap ? ['👆 tap'] : [])].join(' · ') || 'no inputs yet', a.name === cur, () => { set(a.name); close(); })),
    h('div', { class: 'chip-type' }, h('label', { class: 'chip-type-label' }, '＋ New action', fresh), h('button', { class: 'btn primary', type: 'button', onclick: () => {
      const n = fresh.value.trim(); if (!n) return;
      if (!acts.some((a) => a.name === n)) acts.push({ name: n, keys: [] });
      set(n); close();
    } }, 'Make it')),
  );
  close = sheet('🎮 Which action?', body);
}

// ============================================================
// 🔢 WHOSE: me, other, 🌐 global, a node's copies, one of them (nearest…), an ID
// ============================================================
/** How a "whose" reads on the block. */
export function whoText(s: string): string {
  const v = s.trim();
  if (!v || v === 'self') return 'me';
  if (v === 'other') return 'other';
  if (v === 'next' || v === 'previous') return `the ${v} playable`;
  if (v === 'player' || v === 'game.controlled') return '🎮 the player';
  if (v === 'global' || v === 'game') return '🌐 global';
  const f = /^(nearest|farthest|randomOne)\(\s*(.+?)\s*\)$/.exec(v);
  if (f) return `the ${f[1] === 'randomOne' ? 'random' : f[1]} ${f[2].replace(/^['"]|['"]$/g, '')}`;
  const node = state.project.objects.find((o) => codeName(o.name) === v || `'${o.name}'` === v);
  if (node) return `every ${node.name}`;
  if (allIds(state.project).has(v)) return `🏷️ ${v}`;
  return v.length > 22 ? v.slice(0, 20) + '…' : v;
}
/** 🔢 Pick whose variable it is. */
export function openWhoPicker(cur: string, use: (v: string) => void, mode: 'var' | 'take' | 'check' = 'var') {
  let close = () => {};
  const done = (v: string) => { use(v); close(); };
  const body = h('div', { class: 'chip-sheet k-obj' });
  // (🎮 taking control: only playable nodes, and their copies)
  const nodes = mode === 'var' ? state.project.objects : state.project.objects.filter((o) => o.playable);
  const asCode = (name: string) => (codeName(name) === name ? name : `'${name}'`);
  const pickNode = (title: string, make: (code: string) => string) => {
    body.replaceChildren(h('p', { class: 'chip-hint' }, title),
      ...nodes.map((o) => choice(`${o.sprite.emoji ?? ''} ${o.name}`.trim(), make(asCode(o.name)), false, () => done(make(asCode(o.name))))));
  };
  if (mode !== 'var') {
    body.append(
      h('p', { class: 'chip-hint' }, mode === 'take' ? '🎮 Who does the player control next? (only 🎮 Playable nodes)' : '🎮 Who?'),
      choice('Me', 'This copy', !cur || cur === 'self', () => done('')),
      choice('Other', 'The one I hit, or the one an If found', cur === 'other', () => done('other')),
      ...(mode === 'take' ? [
        choice('The next playable', 'Round the playable copies, in order', cur === 'next', () => done('next')),
        choice('The previous playable', 'The other way round', cur === 'previous', () => done('previous')),
      ] : []),
      ...nodes.map((o) => choice(`${o.sprite.emoji ?? ''} ${o.name}`.trim(), mode === 'take' ? `A ${o.name}: the nearest to the one controlled now` : `Any ${o.name}`, cur === asCode(o.name), () => done(asCode(o.name)))),
    );
    if (!nodes.length) body.append(h('p', { class: 'chip-hint' }, 'No node is 🎮 Playable yet: tick it in a node’s 🧩 Name & look.'));
    const ids = state.project.rooms?.flatMap((r) => r.scene).filter((i) => i.name && nodes.some((n) => n.id === i.objectId)) ?? [];
    if (ids.length) body.append(h('p', { class: 'chip-hint' }, '🏷️ One placed copy, by its ID'), ...ids.slice(0, 40).map((i) => choice(`🏷️ ${i.name}`, nodes.find((n) => n.id === i.objectId)?.name ?? '', cur === i.name, () => done(i.name!))));
    close = sheet('🎮 Who', body);
    return;
  }
  body.append(
    h('p', { class: 'chip-hint' }, 'Whose variable is it?'),
    choice('Me', 'This copy’s own (self)', !cur || cur === 'self', () => done('')),
    choice('Other', 'The one I hit, or the one an If found', cur === 'other', () => done('other')),
    choice('🌐 Global', 'The game’s: shared by everything (global.name)', cur === 'global', () => done('global')),
    choice('The nearest…', 'The closest copy of a node', /^nearest\(/.test(cur), () => pickNode('The nearest of which node?', (c) => `nearest(${c})`), true),
    choice('The farthest…', 'The copy furthest away', /^farthest\(/.test(cur), () => pickNode('The farthest of which node?', (c) => `farthest(${c})`), true),
    choice('A random one…', 'One copy at random', /^randomOne\(/.test(cur), () => pickNode('A random one of which node?', (c) => `randomOne(${c})`), true),
    choice('Every copy of…', 'All of them at once (Ship.range += 10)', nodes.some((o) => asCode(o.name) === cur), () => pickNode('Every copy of which node?', (c) => c), true),
  );
  const ids = [...allIds(state.project)];
  if (ids.length) {
    body.append(h('p', { class: 'chip-hint' }, '🏷️ One placed copy, by its ID'));
    for (const id of ids.slice(0, 40)) {
      const inst = state.project.rooms?.flatMap((r) => r.scene).find((i) => i.name === id);
      const o = nodes.find((n) => n.id === inst?.objectId);
      body.append(choice(`🏷️ ${id}`, o ? `${o.sprite.emoji ?? ''} ${o.name}` : '', cur === id, () => done(id)));
    }
  }
  const box = withAutocomplete(h('input', { value: cur, placeholder: "code: other, global, nearest(Ship), Player_Ship1", spellcheck: false, autocapitalize: 'off', autocorrect: 'off', class: 'mono' }) as HTMLInputElement);
  body.append(h('div', { class: 'chip-type' }, h('label', { class: 'chip-type-label' }, '✏️ Type it', box), h('button', { class: 'btn primary', type: 'button', onclick: () => done(box.value.trim()) }, 'Use')));
  close = sheet('Whose', body);
}
