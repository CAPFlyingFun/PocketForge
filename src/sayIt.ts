// sayIt.ts
// ------------------------------------------------------------
// 💬 SAY IT: plain words in, real code out -- with no AI. A word matcher:
//   "if player ship hp below 1 destroy it"  →  if (Player_Ship1.hp < 1) { instance_destroy(Player_Ship1); }
// It knows your nodes, placed copies' IDs and variables; comparing words (below, at least, is…); and the
// things blocks do (destroy, spawn, shoot, add 10 to range, play sound, go to the next room…).
// It gives up to 3 guesses, best first, and says which words it didn't catch. What it makes is plain code:
// read it, change it.
// ------------------------------------------------------------

/** What the matcher knows about the game. */
export interface SayWorld {
  /** Nodes' names (as typed in code: Ship, Big_Rock). */
  nodes: string[];
  /** Placed copies' IDs (Ship1, Player_Ship1). */
  ids: string[];
  /** Variables: their names, and whether they're 🌐 global. */
  vars: { name: string; global: boolean }[];
  /** Sounds' and rooms' names. */
  sounds?: string[];
  rooms?: string[];
  /** The 🎮 actions' names (Fire, Jump). */
  actions?: string[];
}

export interface SayGuess {
  code: string;
  /** Words it didn't use (shown: "didn't catch: …"). */
  missed: string[];
}

// ---------------- words ----------------
const FILLER = new Set(['the', 'a', 'an', 'to', 'of', 'my', 'its', "it's", 'is', 'are', 'then', 'and', 'do', 'please', 'should', 'will', 'gets', 'get', 'goes', 'go', 'by', 'that', 'this', 'with', 'has', 'have', 'value', 'variable', 'var', 'when', 'once', 'just', 'so', 'be', 'from', 'for', 'at', 'on', 'in', 'points', 'point', 'px', 'pixels', 'than', 'there', 'number', 'amount']);
const NUMBER_WORDS: Record<string, number> = { zero: 0, none: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, fifty: 50, hundred: 100 };
const SELF_WORDS = new Set(['i', 'me', 'myself', 'self', 'my', 'mine', "i'm", 'im']);
const IT_WORDS = new Set(['it', 'them', 'that', 'him', 'her', 'they']);
const OTHER_WORDS = new Set(['other', 'touched', 'hit']);
/** Synonyms for a variable's name ("health" finds hp). */
const VAR_ALSO: Record<string, string[]> = { hp: ['health', 'life', 'hitpoints'], lives: ['life', 'lives'], ammo: ['bullets', 'shots'], range: ['reach', 'distance'], speed: ['speed', 'pace'], score: ['points'] };
/** Comparing words → the sign. Longest first. */
const COMPARE: [string[], string][] = [
  [['is', 'not'], '!='], [['not', 'equal', 'to'], '!='], [['isnt'], '!='], [["isn't"], '!='],
  [['at', 'least'], '>='], [['at', 'most'], '<='], [['no', 'more', 'than'], '<='], [['no', 'less', 'than'], '>='],
  [['less', 'than'], '<'], [['fewer', 'than'], '<'], [['smaller', 'than'], '<'], [['lower', 'than'], '<'], [['under'], '<'], [['below'], '<'], [['less'], '<'], [['<'], '<'],
  [['more', 'than'], '>'], [['greater', 'than'], '>'], [['bigger', 'than'], '>'], [['higher', 'than'], '>'], [['over'], '>'], [['above'], '>'], [['more'], '>'], [['>'], '>'],
  [['<='], '<='], [['>='], '>='], [['=='], '=='], [['!='], '!='],
  [['equals'], '=='], [['equal', 'to'], '=='], [['is'], '=='], [['='], '=='],
];

/** A name's words: "Player_Ship1" → player ship 1; "BigRock" → big rock. */
function wordsOf(name: string): string[] {
  return name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').split(/[\s_$]+/).filter(Boolean).map((w) => w.toLowerCase());
}
const singular = (w: string) => (w.length > 3 && w.endsWith('es') && /(ch|sh|x|s)es$/.test(w) ? w.slice(0, -2) : w.length > 2 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

interface Tok { w: string; raw: string; used: boolean }
type Thing = { code: string; kind: 'self' | 'other' | 'node' | 'id' | 'find' | 'global' };

/** The game's names, each as its words, longest first (so "player ship" is Player_Ship1 before Ship). */
function namesTable(world: SayWorld) {
  const t: { words: string[]; thing: Thing }[] = [];
  for (const id of world.ids) t.push({ words: wordsOf(id), thing: { code: id, kind: 'id' } });
  for (const n of world.nodes) t.push({ words: wordsOf(n), thing: { code: n, kind: 'node' } });
  return t.sort((a, b) => b.words.length - a.words.length);
}

// ============================================================
/** 💬 Up to 3 guesses at the code for what was said, best first. */
export function sayIt(text: string, world: SayWorld): SayGuess[] {
  const raw = text.trim();
  if (!raw) return [];
  const toks: Tok[] = raw.replace(/([<>!=]=?)/g, ' $1 ').replace(/[,.;:!?()]/g, ' , ').split(/\s+/).filter(Boolean).map((r) => ({ raw: r, w: r.toLowerCase().replace(/[’']/g, "'"), used: false }));
  const guesses: SayGuess[] = [];
  const seen = new Set<string>();
  for (const prefer of ['id', 'node'] as const) {
    for (const target of ['subject', 'self'] as const) {
      const ts = toks.map((t) => ({ ...t }));
      const code = build(ts, world, prefer, target);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      guesses.push({ code, missed: ts.filter((t) => !t.used && t.w !== ',' && !FILLER.has(t.w)).map((t) => t.raw) });
    }
  }
  // the guess that used the most words first
  return guesses.sort((a, b) => a.missed.length - b.missed.length).slice(0, 3);
}

/** One reading of the words. `prefer`: an ID or a node when both fit; `target`: "it" means the condition's thing, or me. */
function build(ts: Tok[], world: SayWorld, prefer: 'id' | 'node', target: 'subject' | 'self'): string {
  const names = namesTable(world).sort((a, b) => b.words.length - a.words.length || (a.thing.kind === prefer ? -1 : b.thing.kind === prefer ? 1 : 0));
  let i = 0;
  let lastNode = '';
  const peek = (k = 0) => ts[i + k]?.w ?? '';
  const take = () => { const t = ts[i++]; if (t) t.used = true; return t; };
  // (not past "and" / "or": they join conditions, and things to do)
  const skipFiller = () => { while (i < ts.length && (FILLER.has(peek()) || peek() === ',') && peek() !== 'and' && peek() !== 'or' && !isCompareAt(i) && !isVerbAt(i)) i++; };
  const isCompareAt = (at: number) => COMPARE.some(([ws]) => ws.every((w, k) => ts[at + k]?.w === w));
  const isVerbAt = (at: number) => !!VERBS[ts[at]?.w ?? ''] || (ts[at]?.w === 'game' && ts[at + 1]?.w === 'over');

  /** A thing named at i (me, other, a node, an ID, "the nearest Rock"), or null. */
  const thingAt = (): Thing | null => {
    const w = peek();
    if (SELF_WORDS.has(w)) { take(); return { code: 'self', kind: 'self' }; }
    if (OTHER_WORDS.has(w) || (w === 'the' && OTHER_WORDS.has(peek(1)))) { if (w === 'the') take(); take(); return { code: 'other', kind: 'other' }; }
    if (w === 'global' || w === 'game') { take(); return { code: 'global', kind: 'global' }; }
    for (const [word, fn] of [['nearest', 'nearest'], ['closest', 'nearest'], ['farthest', 'farthest'], ['furthest', 'farthest'], ['random', 'randomOne']] as const) {
      const at = w === word ? 0 : w === 'the' && peek(1) === word ? 1 : -1;
      if (at < 0) continue;
      const save = i;
      i += at + 1;
      const n = nameAt('node');
      if (n) {
        for (let k = save; k < save + at + 1; k++) ts[k].used = true;
        // ("the nearest rock or pebble": either -- a list)
        const more = [n.code];
        for (;;) {
          const back = i;
          if (peek() !== 'or' && peek() !== ',' && peek() !== 'and') break;
          i++;
          const m = nameAt('node');
          if (!m) { i = back; break; }
          ts[back].used = true;
          more.push(m.code);
        }
        return { code: `${fn}(${more.length > 1 ? `[${more.join(', ')}]` : n.code})`, kind: 'find' };
      }
      i = save;
    }
    if (w === 'the' || w === 'every' || w === 'all' || w === 'each') { const save = i; i++; const n = nameAt(); if (n) { ts[save].used = true; return n; } i = save; }
    return nameAt();
  };
  /** A node or ID by its words (the longest that fits; a trailing number of an ID may be left out). */
  const nameAt = (only?: 'node'): Thing | null => {
    // (typed as it is: Ship2, Player_Ship1)
    for (const n of names) if ((!only || n.thing.kind === only) && peek() === n.thing.code.toLowerCase()) { take(); if (n.thing.kind === 'node') lastNode = n.thing.code; return n.thing; }
    for (const n of names) {
      if (only && n.thing.kind !== only) continue;
      const need = n.words.length;
      let k = 0;
      while (k < need && singular(ts[i + k]?.w ?? '') === singular(n.words[k])) k++;
      // ("player ship" for Player_Ship1: its number left out)
      const ok = k === need || (k > 0 && k === need - 1 && /^\d+$/.test(n.words[need - 1]) && n.thing.kind === 'id' && k >= 2);
      if (ok && k > 0) { for (let q = 0; q < k; q++) take(); if (n.thing.kind === 'node') lastNode = n.thing.code; return n.thing; }
    }
    return null;
  };
  /** A variable named at i ("hp", "health"), or null. */
  const varAt = (): { name: string; global: boolean } | null => {
    const w = singular(peek());
    for (const v of world.vars) {
      const vn = v.name.toLowerCase();
      if (w === vn || singular(vn) === w || (VAR_ALSO[vn] ?? []).includes(w)) { take(); return v; }
    }
    if (['hp', 'health', 'score', 'speed', 'lives'].includes(w) && !world.vars.length) { take(); return { name: w === 'health' ? 'hp' : w, global: false }; }
    return null;
  };
  const numAt = (): string | null => {
    const w = peek();
    if (/^-?\d+(\.\d+)?$/.test(w)) { take(); return w; }
    if (w in NUMBER_WORDS) { take(); return String(NUMBER_WORDS[w]); }
    if (w === 'minus' && /^\d/.test(peek(1))) { take(); return '-' + take()!.w; }
    return null;
  };
  /** A value: a number, a variable, a thing's variable, a word in quotes. */
  const valueAt = (): string | null => {
    skipFiller();
    const n = numAt();
    if (n !== null) return n;
    if (/^['"]/.test(ts[i]?.raw ?? '')) return `'${take()!.raw.replace(/^['"]|['"]$/g, '')}'`;
    if (peek() === 'true' || peek() === 'false') return take()!.w;
    const save = i;
    const th = thingAt();
    skipFiller();
    const v = varAt();
    if (v) return th ? varOn(th, v.name, v.global) : v.global ? `global.${v.name}` : v.name;
    i = save;
    return null;
  };
  const varOn = (th: Thing, name: string, global = false) => (th.kind === 'global' || (global && th.kind === 'self') ? `global.${name}` : th.kind === 'self' ? name : `${th.code}.${name}`);

  // ---------------- a condition ----------------
  let subject: Thing | null = null;
  const condition = (): string | null => {
    skipFiller();
    // "key space is pressed", "space is held"
    const key = keyAt();
    if (key) return key;
    // "there are no rocks left", "no rocks"
    if (peek() === 'no' || (peek() === 'there' && (peek(1) === 'are' || peek(1) === 'is') && peek(2) === 'no')) {
      const save = i;
      while (peek() !== 'no') take();
      take();
      const n = nameAt('node');
      if (n) { for (const w of ['left', 'more']) if (peek() === w) take(); return `instance_number(${n.code}) == 0`; }
      i = save;
    }
    const save = i;
    const th = thingAt();
    if (th) subject = th;
    skipFiller();
    // "near / close to / within 100 of Rock", "touching Rock" (after "is": "the nearest rock is within 200")
    if ((peek() === 'is' || peek() === 'are') && /^(within|near|close|closer|nearby|touching|touches|hitting)$/.test(peek(1))) take();
    const prox = nearAt(th);
    if (prox) return prox;
    // 🔀 "state is carry", "in state search", "my state is not home"
    {
      const back = i;
      if (peek() === 'in') take();
      if (peek() === 'state') {
        take();
        while (['is', 'am', 'equals'].includes(peek())) take();
        const not = peek() === 'not' || peek() === "isn't";
        if (not) take();
        const st = take();
        if (st) return `self.state ${not ? '!==' : '==='} '${st.raw.replace(/'/g, '')}'`;
      }
      i = back;
    }
    // 🤲 "I am carrying food", "not carrying anything", "holding a leaf"
    {
      const back = i;
      while (['is', 'am', 'are'].includes(peek())) take();
      const not = peek() === 'not' || peek() === "isn't";
      if (not) take();
      if (/^(carrying|holding|has)$/.test(peek())) {
        take(); skipFiller();
        if (peek() === 'anything' || peek() === 'something') take();
        const n = nameAt('node');
        return `${not ? '!' : ''}${th && th.kind !== 'self' ? th.code : 'self'}.isCarrying(${n ? n.code : ''})`;
      }
      i = back;
    }
    // 🎮 "I am controlled", "Ship2 is not controlled", "the player controls me"
    {
      const back = i;
      while (['is', 'am', 'are', 'being'].includes(peek())) take();
      const not = peek() === 'not' || peek() === "isn't" || peek() === "aren't";
      if (not) take();
      if (/^(controlled|played|player-controlled)$/.test(peek())) { take(); if (peek() === 'by') { take(); skipFiller(); if (peek() === 'player') take(); } return `${not ? '!' : ''}is_controlled(${th && th.kind !== 'self' ? th.code : 'self'})`; }
      i = back;
    }
    const v = varAt();
    if (!v && th && (peek() === 'exists' || peek() === 'exist' || (peek() === 'is' && peek(1) === 'gone') || peek() === 'gone' || peek() === 'dead')) {
      const gone = peek() !== 'exists' && peek() !== 'exist';
      while (['exists', 'exist', 'is', 'gone', 'dead'].includes(peek())) take();
      return `${gone ? '!' : ''}instance_exists(${th.code})`;
    }
    if (!v) { i = save; subject = null; return null; }
    const left = th ? varOn(th, v.name, v.global) : v.global ? `global.${v.name}` : v.name;
    let sign = '';
    for (const [ws, s] of COMPARE) if (ws.every((w, k) => ts[i + k]?.w === w)) { for (let k = 0; k < ws.length; k++) take(); sign = s; break; }
    // "hp is zero / hp is empty / out of ammo"
    if (!sign && (peek() === 'empty' || peek() === 'gone')) { take(); return `${left} <= 0`; }
    const right = valueAt();
    if (!sign && right === null) return `${left}`;
    return `${left} ${sign || '=='} ${right ?? '0'}`;
  };
  const keyAt = (): string | null => {
    const save = i;
    if (peek() === 'key' || peek() === 'button') take();
    const k = KEY_WORDS[peek()] ?? (/^[a-z0-9]$/.test(peek()) && (ts[i - 1]?.w === 'key' || ['pressed', 'held', 'down', 'released'].includes(peek(1)) || peek(1) === 'is') ? peek().toUpperCase() : '');
    const isAction = world.actions?.find((a) => a.toLowerCase() === peek());
    if (!k && !isAction) { i = save; return null; }
    take();
    while (peek() === 'key' || peek() === 'is' || peek() === 'button' || peek() === 'gets') take();
    const how = peek();
    const fn = /press|tap/.test(how) ? 'pressed' : /releas|let/.test(how) ? 'released' : 'held';
    if (/press|tap|releas|let|held|hold|down/.test(how)) take();
    if (isAction) return fn === 'held' ? `game.action('${isAction}')` : `game.action${fn === 'pressed' ? 'Pressed' : 'Released'}('${isAction}')`;
    const vk = KEY_VK[k] ?? `'${k}'`;
    return fn === 'held' ? `keyboard_check(${vk})` : `keyboard_check_${fn}(${vk})`;
  };
  const nearAt = (th: Thing | null): string | null => {
    const save = i;
    let dist = '';
    if (peek() === 'within') {
      take();
      // ("within 200", "within range": a number or a variable)
      const n = numAt();
      const v = n === null ? varAt() : null;
      dist = n ?? (v ? (v.global ? `global.${v.name}` : v.name) : '100');
      skipFiller();
    }
    else if (peek() === 'near' || peek() === 'close' || peek() === 'closer' || peek() === 'nearby') { take(); skipFiller(); dist = '100'; }
    else if (peek() === 'touching' || peek() === 'touches' || peek() === 'hits' || peek() === 'hitting') {
      take(); skipFiller();
      const o = nameAt();
      if (o && th && th.kind === 'node') return `game.all(${th.code}).some((a) => game.all(${o.code}).some((b) => a.touches(b)))`;
      if (o) return th && th.kind !== 'self' ? `${th.code}.touches(${o.kind === 'node' ? `nearest(${o.code})` : o.code})` : `place_meeting(x, y, ${o.code})`;
      i = save; return null;
    } else return null;
    const o = thingAt();
    // ("the nearest rock is within 200": from me to it)
    if (!o && th && th.kind !== 'self') return `distance_to_object(${th.code}) < ${dist}`;
    if (!o) { i = save; return null; }
    // ("a rock within range of me": the nearest one)
    if (th && th.kind === 'node' && o.kind === 'self') return `distance_to_object(${th.code}) < ${dist}`;
    // ("within range of Rock": a variable for the distance)
    return th && th.kind !== 'self' ? `${th.code}.distanceTo(${o.code}) < ${dist}` : `distance_to_object(${o.code}) < ${dist}`;
  };

  // ---------------- what to do ----------------
  // ("it", after a node: the one meant is its nearest copy, not every copy)
  const it = (): Thing => (target === 'subject' && subject && subject.kind !== 'global' ? (subject.kind === 'node' ? { code: `nearest(${subject.code})`, kind: 'find' } : subject) : { code: 'self', kind: 'self' });
  const whoAt = (): Thing => {
    skipFiller();
    if (IT_WORDS.has(peek())) { take(); return it(); }
    return thingAt() ?? it();
  };
  const statements: string[] = [];
  const doOne = (): boolean => {
    skipFiller();
    const w = peek();
    if (!w) return false;
    if (w === 'game' && peek(1) === 'over') { take(); take(); statements.push("game.gameOver('Game Over');"); return true; }
    const verb = VERBS[w];
    if (!verb) return false;
    take();
    const out = verb({ whoAt, valueAt, varAt, numAt, nameAt, thingAt, peek, take, skipFiller, varOn, world, it, lastNode: () => lastNode });
    if (out) statements.push(out);
    return !!out;
  };

  // "if … then …" / "when …, …" / just "…"
  const startsIf = ['if', 'when', 'whenever', 'while', 'once'].includes(peek());
  let cond: string | null = null;
  if (startsIf) {
    take();
    const parts: string[] = [];
    cond = condition();
    if (cond) parts.push(cond);
    while (cond && (peek() === 'and' || peek() === 'or')) {
      const join = take()!.w === 'and' ? ' && ' : ' || ';
      const more = condition();
      if (!more) { i--; ts[i].used = false; break; }
      parts.push(join, more);
    }
    cond = parts.join('') || null;
  }
  let guard = 0;
  while (i < ts.length && guard++ < 40) {
    if (!doOne()) {
      // an unknown word: past it (it's shown as not caught)
      if (!cond && !statements.length && !startsIf) { const c = condition(); if (c && !cond) { cond = c; continue; } }
      i++;
    }
  }
  if (!statements.length && !cond) return '';
  const body = statements.length ? statements : ['// (what to do: say it after the condition)'];
  return cond ? `if (${cond}) {\n  ${body.join('\n  ')}\n}` : body.join('\n');
}

// ---------------- keys ----------------
const KEY_WORDS: Record<string, string> = { space: 'Space', spacebar: 'Space', enter: 'Enter', return: 'Enter', shift: 'Shift', escape: 'Escape', esc: 'Escape', up: 'Up', down: 'Down', left: 'Left', right: 'Right', tab: 'Tab' };
const KEY_VK: Record<string, string> = { Space: 'vk_space', Enter: 'vk_enter', Shift: 'vk_shift', Escape: 'vk_escape', Up: 'vk_up', Down: 'vk_down', Left: 'vk_left', Right: 'vk_right', Tab: 'vk_tab' };

// ---------------- verbs ----------------
interface VerbKit {
  whoAt: () => Thing; valueAt: () => string | null; varAt: () => { name: string; global: boolean } | null;
  numAt: () => string | null; nameAt: (only?: 'node') => Thing | null; thingAt: () => Thing | null;
  peek: (k?: number) => string; take: () => Tok | undefined; skipFiller: () => void;
  varOn: (th: Thing, name: string, global?: boolean) => string; world: SayWorld; it: () => Thing;
  /** (the node named last: "near food, pick it up") */
  lastNode: () => string;
}
const destroy = (k: VerbKit) => { const t = k.whoAt(); return t.kind === 'self' ? 'instance_destroy();' : `instance_destroy(${t.code});`; };
/** "add 10 to range of Ship", "give the ship 10 range", "increase hp by 2", "lose 1 life". */
const change = (sign: '+' | '-') => (k: VerbKit) => {
  k.skipFiller();
  let n = k.numAt();
  k.skipFiller();
  // ("add 10 score" / "add 10 points")
  if (k.peek() === 'score' || k.peek() === 'points') { k.take(); return `game.score ${sign}= ${n ?? 1};`; }
  // (a variable named first -- "add 1 to food" -- even when a node has that name too)
  let v = k.varAt();
  let th: Thing | null = v ? null : k.thingAt();
  k.skipFiller();
  if (!v) v = k.varAt();
  if (!v && th) { k.skipFiller(); v = k.varAt(); }
  k.skipFiller();
  if (n === null) n = k.numAt();
  k.skipFiller();
  // ("… of Ship", "… to the ship's range")
  if (!th) th = k.thingAt();
  if (!v) v = k.varAt();
  if (n === null) { k.skipFiller(); n = k.numAt(); }
  if (!v) return null;
  const who = th ?? { code: 'self', kind: 'self' as const };
  return `${k.varOn(who, v.name, v.global)} ${sign}= ${n ?? 1};`;
};
const VERBS: Record<string, (k: VerbKit) => string | null> = {
  destroy, kill: destroy, remove: destroy, delete: destroy, die: () => 'instance_destroy();', explode: (k) => `self.burst('sparks');\n  ${destroy(k)}`,
  add: change('+'), increase: change('+'), raise: change('+'), give: change('+'), gain: change('+'), plus: change('+'),
  subtract: change('-'), decrease: change('-'), lower: change('-'), lose: change('-'), minus: change('-'), reduce: change('-'),
  // 🎮 "take control of Ship2", "control the next one", "switch to the previous", "swap to the tank"
  take: (k) => (k.peek() === 'control' || k.peek() === 'over' ? (k.take(), control(k)) : change('-')(k)),
  control: (k) => control(k), switch: (k) => control(k), swap: (k) => control(k), possess: (k) => control(k),
  // 🐜 "wander", "wander slowly near home", 🐦 "flock with ants toward the player", 🤲 "pick up food", "drop it", "deliver it"
  wander: (k) => {
    let speed = '1', stay = 'room';
    for (let n = 0; n < 4; n++) {
      const w = k.peek();
      if (/^(slowly|slow)$/.test(w)) { k.take(); speed = '0.6'; } else if (/^(fast|quickly|quick)$/.test(w)) { k.take(); speed = '2'; }
      else if (w === 'near' || w === 'around') { k.take(); if (k.peek() === 'home') k.take(); stay = 'home'; }
      else if (w === 'anywhere') { k.take(); stay = 'free'; } else break;
    }
    return `self.wander(${speed}, 4, '${stay}', 200);`;
  },
  roam: (k) => VERBS.wander(k), search: (k) => VERBS.wander(k), explore: (k) => VERBS.wander(k),
  flock: (k) => {
    k.skipFiller();
    if (k.peek() === 'with') k.take();
    k.skipFiller();
    const n = k.nameAt('node');
    k.skipFiller();
    if (k.peek() === 'toward' || k.peek() === 'towards') k.take();
    k.skipFiller();
    const t = k.peek() === 'player' ? (k.take(), { code: 'player' }) : k.thingAt();
    return `self.flock(${n ? n.code : 'self.name'}, ${t ? t.code : 'null'}, 2, 24);`;
  },
  swarm: (k) => VERBS.flock(k),
  pick: (k) => { if (k.peek() === 'up') k.take(); return pick(k); },
  grab: (k) => pick(k), collect: (k) => pick(k), carry: (k) => pick(k), lift: (k) => pick(k),
  drop: () => 'self.drop();',
  put: (k) => { if (k.peek() === 'down' || k.peek() === 'it') { k.take(); if (k.peek() === 'down') k.take(); } return 'self.drop();'; },
  deliver: () => 'self.deliver();',
  // 🔗 "attach to the body", "ride on the tank", 👣 "leave tracks", "leave a trail of 🐾"
  attach: (k) => { k.skipFiller(); if (k.peek() === 'on' || k.peek() === 'onto') k.take(); k.skipFiller(); const n = k.thingAt(); return n ? `self.attachTo(${n.code}, 0, 0);` : null; },
  ride: (k) => VERBS.attach(k), mount: (k) => VERBS.attach(k),
  detach: () => 'self.detach();', dismount: () => 'self.detach();',
  // 🔐 "lock the turret", "unlock it"
  lock: (k) => { k.skipFiller(); if (/^(turret|it|turn|aim)$/.test(k.peek())) k.take(); return 'self.lockTurn(true);'; },
  unlock: (k) => { k.skipFiller(); if (/^(turret|it|turn|aim)$/.test(k.peek())) k.take(); return 'self.lockTurn(false);'; },
  leave: (k) => {
    k.skipFiller();
    if (/^(tracks|track|marks|tyre|tire)$/.test(k.peek())) { k.take(); return "self.trail('', 12, 4);"; }
    if (k.peek() === 'trail') { k.take(); k.skipFiller(); const m = k.peek() && !/^(and|,)$/.test(k.peek()) ? k.take()!.raw : ''; return `self.trail('${m.replace(/'/g, '')}', 14, 3);`; }
    return null;
  },
  state: (k) => { k.skipFiller(); const w = k.take(); return w ? `game.setState(self, '${w.raw.replace(/'/g, '')}');` : null; },
  become: (k) => VERBS.state(k),
  set: (k) => {
    k.skipFiller();
    let th = k.thingAt();
    k.skipFiller();
    const v = k.varAt();
    if (!v) return null;
    k.skipFiller();
    if (!th) th = k.thingAt();
    const val = k.valueAt() ?? '0';
    return `${k.varOn(th ?? { code: 'self', kind: 'self' }, v.name, v.global)} = ${val};`;
  },
  spawn: (k) => make(k), create: (k) => make(k), make: (k) => make(k),
  shoot: (k) => { k.skipFiller(); const n = k.nameAt('node'); return `self.shoot('${n?.code ?? 'Bullet'}', 8);`; },
  fire: (k) => { k.skipFiller(); const n = k.nameAt('node'); return `self.shoot('${n?.code ?? 'Bullet'}', 8);`; },
  play: (k) => { k.skipFiller(); if (k.peek() === 'sound' || k.peek() === 'music') k.take(); k.skipFiller(); const s = k.world.sounds?.find((x) => x.toLowerCase() === k.peek()); if (s) k.take(); return `game.playSound('${s ?? k.world.sounds?.[0] ?? 'Sound'}');`; },
  restart: (k) => { if (k.peek() === 'room' || k.peek() === 'level') { k.take(); return 'room_restart();'; } if (k.peek() === 'game') k.take(); return 'game_restart();'; },
  next: (k) => { if (k.peek() === 'room' || k.peek() === 'level') k.take(); return 'room_goto_next();'; },
  win: () => "game.win('You win!');",
  score: (k) => { k.skipFiller(); return `game.score += ${k.numAt() ?? 1};`; },
  jump: () => 'self.vspeed = -8;',
  stop: () => 'self.speed = 0;',
  flash: (k) => { const t = k.whoAt(); return `${t.code}.flash(0.3);`; },
  shake: (k) => { if (k.peek() === 'camera' || k.peek() === 'screen') k.take(); return 'game.camera.shake(8, 0.3);'; },
  say: (k) => { const rest: string[] = []; while (k.peek()) rest.push(k.take()!.raw); return `game.message('${rest.join(' ').replace(/^['"]|['"]$/g, '').replace(/'/g, "\\'")}', 1.5);`; },
  show: (k) => VERBS.say(k),
  follow: (k) => { k.skipFiller(); const o = k.thingAt(); return o ? `self.moveToward(${o.code}.cx, ${o.code}.cy, 2);` : null; },
  chase: (k) => VERBS.follow(k),
  move: (k) => { k.skipFiller(); if (k.peek() === 'toward' || k.peek() === 'towards') k.take(); return VERBS.follow(k); },
  face: (k) => { k.skipFiller(); if (k.peek() === 'toward' || k.peek() === 'towards') k.take(); k.skipFiller(); const o = k.thingAt(); return o ? `self.aimAt(${o.code}.cx, ${o.code}.cy);` : null; },
  turn: (k) => VERBS.face(k), aim: (k) => VERBS.face(k), point: (k) => VERBS.face(k), look: (k) => VERBS.face(k),
  hide: (k) => { const t = k.whoAt(); return `${t.code}.visible = false;`; },
  log: (k) => { const rest: string[] = []; while (k.peek()) rest.push(k.take()!.raw); return `show_debug_message('${rest.join(' ')}');`; },
};
/** 🤲 "pick up the food (within 50)". */
function pick(k: VerbKit): string {
  k.skipFiller();
  // ("pick it up": what was named last)
  if (k.peek() === 'it' || k.peek() === 'them') { k.take(); if (k.peek() === 'up') k.take(); return `self.pickUp(${k.lastNode() || "''"}, 40);`; }
  const n = k.nameAt('node');
  k.skipFiller();
  let range = '40';
  if (k.peek() === 'within') { k.take(); range = k.numAt() ?? '40'; }
  return `self.pickUp(${n ? n.code : "''"}, ${range});`;
}
/** 🎮 Who the player controls next: "of Ship2", "the next one", "previous", "the nearest tank", "me". */
function control(k: VerbKit): string {
  k.skipFiller();
  if (k.peek() === 'control') k.take();
  k.skipFiller();
  for (const w of ['next', 'previous', 'prev', 'last']) if (k.peek() === w) { k.take(); if (/^(one|playable|player|node)$/.test(k.peek())) k.take(); return `game.controlStep(${w === 'next' ? 1 : -1});`; }
  const t = k.thingAt();
  return `game.takeControl(${t ? t.code : 'self'});`;
}
/** "spawn a Rock (at me / at the finger / at random)". */
function make(k: VerbKit): string | null {
  k.skipFiller();
  const n = k.nameAt('node');
  if (!n) return null;
  k.skipFiller();
  let at = 'x, y';
  if (k.peek() === 'finger' || k.peek() === 'tap' || k.peek() === 'mouse' || k.peek() === 'pointer') { k.take(); at = 'game.pointer.x, game.pointer.y'; }
  else if (k.peek() === 'random' || k.peek() === 'randomly' || k.peek() === 'anywhere') { k.take(); at = 'random(0, game.width), random(0, game.height)'; }
  else { const o = k.thingAt(); if (o && o.kind !== 'self') at = `${o.code}.x, ${o.code}.y`; }
  return `instance_create_layer(${at}, 'Instances', ${n.code});`;
}
