// say/conditions.ts
// ------------------------------------------------------------
// 💬 CONDITIONS: "if hp is below 1 …", "if near a rock …", "while space is held …", "unless the score is at least 10".
// What's said after if / when / while / unless / once / "as long as" / "only if" is read here by the parser's own small
// grammar (a pack's condition entries are read too: say/index.ts), and it becomes an IF SECTION -- ifThen / ifNearThen /
// ifDistThen … (Else) … End if -- NEVER an "Only continue if" guard: what Say it adds goes at the END of an event that
// may have blocks already, and a guard there would stop whatever is added after it later.
//
// What it reads (a subject may come first: "if the ship is near a rock"):
//   compare   [whose] VARIABLE COMPARE VALUE      "hp is below 1", "the player's hp is at least 10", "score > 5",
//             "lives run out" (≤ 0); the score, lives and health are the game's own when no variable has that name
//   near      near / close to / next to / within N px of A NODE        → If the nearest Rock is within … (ifNearThen)
//   far       far from / more than N px from A NODE                    → If the distance … is more than … (ifDistThen)
//   touching  touching / touches A NODE                                → If place_meeting(…) (code: no block asks it)
//   key       SPACE is held / pressed / released, "I hold space"       → If game.keyHeld("Space") (the ifKey guard's own test)
//   chance    "50% of the time", "half the time", "1 in 3"             → If random(0, 100) < 50
//   none left "there are no rocks left", "no more rocks"               → If game.count('Rock') == 0
// joined by "and" (nested Ifs, typed boxes kept) or "or" (one If, its test in code), "not" before one turns it round.
// A guard a pack names ("only continue if hp is at most 0") is made the If that says the same (guardToIf).
// GAME TUNING: "near" is within 100 px and "far" more than 300 px.
// ------------------------------------------------------------
import type { Action } from '../types';
import { BLOCK_MAP, IF_OPENERS, defaultArgs } from '../blocks';
import type { Tok } from './tokens';
import { pastFillers, plainNumber, readCompare, readKey, readNumber, readRefs, readVar, nodeRefs, type Cmp, type ReadCx, type Ref, type VarRef } from './roles';
import type { NodeInfo } from './world';

/** GAME TUNING: how close "near" is, and how far "far" is (px, middle to middle). */
export const NEAR_PX = 100;
export const FAR_PX = 300;

/** What the weather can be said to be. */
export type WeatherWord = 'rain' | 'snow' | 'storm' | 'fog' | 'clear' | 'cloudy' | 'night' | 'day';
/** Words for each (what follows "it is" / "it's" / "the weather is"). */
const WEATHER_SAYS: Record<string, WeatherWord> = {
  raining: 'rain', rainy: 'rain', rain: 'rain', rains: 'rain', wet: 'rain',
  snowing: 'snow', snowy: 'snow', snow: 'snow', snows: 'snow',
  stormy: 'storm', storming: 'storm', storm: 'storm', thunderstorming: 'storm',
  foggy: 'fog', fog: 'fog', misty: 'fog',
  sunny: 'clear', clear: 'clear', fine: 'clear',
  cloudy: 'cloudy', overcast: 'cloudy',
  night: 'night', nighttime: 'night', dark: 'night', nightfall: 'night',
  day: 'day', daytime: 'day', daylight: 'day', light: 'day',
};
/** The code that says it (the Game's own weather variables). */
export function weatherTest(kind: WeatherWord): string {
  if (kind === 'night') return '(game.dayNight.enabled ? game.vars.isNight === 1 : game.vars.weatherDay === 0)';
  if (kind === 'day') return '(game.dayNight.enabled ? game.vars.isNight !== 1 : game.vars.weatherDay !== 0)';
  return `(game.vars.weatherKind === '${kind}')`;
}

/** The left side of a comparison: a variable, or the game's own score / lives / health, or code. */
export type CondLeft = { var: VarRef } | { game: 'score' | 'lives' | 'health' } | { code: string; shown: string };
/** A number or code. */
export type CondNum = { n: number } | { code: string };

/** A condition, as read. */
export type CondSpec =
  | { t: 'cmp'; left: CondLeft; op: Cmp; right: CondNum; rightShown: string }
  | { t: 'near'; node: Ref; px: number; subject?: Ref }
  | { t: 'far'; node: Ref; px: number; subject?: Ref }
  | { t: 'touch'; node: Ref; subject?: Ref; neg?: boolean }
  | { t: 'key'; key: string; how: 'held' | 'pressed' | 'released'; neg?: boolean }
  | { t: 'chance'; pct: number; neg?: boolean }
  /** 🌦 the weather (live or pretend): rain, snow, storm, fog, clear, cloudy -- or night / day */
  | { t: 'weather'; kind: WeatherWord; neg?: boolean }
  | { t: 'count'; node: Ref; op: Cmp; n: number }
  /** A pack's condition: an If block, or a guard (made an If when it's put in). */
  | { t: 'block'; action: Action; said: string; neg?: boolean }
  | { t: 'all' | 'any'; parts: CondSpec[] };

/** A condition read from the sentence: its introducer (if / when / while…), what it says, how far it reaches. */
export interface CondRead { end: number; spec: CondSpec; lit: number; guess: number; intro: string }

const W = (toks: Tok[], i: number) => (toks[i] && (toks[i].kind === 'word' || toks[i].kind === 'poss') ? toks[i].w : '');
const INVERT: Record<Cmp, Cmp> = { '<': '>=', '<=': '>', '>': '<=', '>=': '<', '==': '!=', '!=': '==' };
/** A comparison in words. */
export const CMP_WORDS: Record<Cmp, string> = { '<': 'is below', '<=': 'is at most', '>': 'is above', '>=': 'is at least', '==': 'is', '!=': 'isn’t' };

/** The same condition, turned round ("unless", "not"). */
export function negate(c: CondSpec): CondSpec {
  switch (c.t) {
    case 'cmp': return { ...c, op: INVERT[c.op] };
    case 'near': return { t: 'far', node: c.node, px: c.px, ...(c.subject ? { subject: c.subject } : {}) };
    case 'far': return { t: 'near', node: c.node, px: c.px, ...(c.subject ? { subject: c.subject } : {}) };
    case 'touch': case 'key': case 'chance': case 'weather': case 'block': return { ...c, neg: !c.neg };
    case 'count': return { ...c, op: INVERT[c.op] };
    case 'all': return { t: 'any', parts: c.parts.map(negate) };
    case 'any': return { t: 'all', parts: c.parts.map(negate) };
  }
}

/** A node said after near / touching…: a node, or several (which is asked). */
function nodeAt(cx: ReadCx, p: number): { end: number; ref: Ref }[] {
  const out: { end: number; ref: Ref }[] = [];
  const q = pastFillers(cx.toks, p);
  for (const r of nodeRefs(cx, q)) {
    const ref = (r.v as { r: 'ref'; ref: Ref }).ref;
    if (ref.t === 'node' || ref.t === 'nodes') out.push({ end: r.end, ref });
  }
  // ("anything", "something": touching any node -- left out: not a node)
  return out;
}

/** "N px", "N pixels" after a number: its end. */
const pxEnd = (toks: Tok[], i: number) => (['px', 'pixels', 'pixel'].includes(W(toks, i)) ? i + 1 : i);

/** One condition (no introducer) at p: every way it reads. */
function single(cx: ReadCx, p0: number, depth = 0): { end: number; spec: CondSpec; lit: number; guess: number }[] {
  const toks = cx.toks;
  const out: { end: number; spec: CondSpec; lit: number; guess: number }[] = [];
  if (depth > 2) return out;
  const p = pastFillers(toks, p0);
  const w = (i: number) => W(toks, i);
  // "not …"
  if (w(p) === 'not') for (const s of single(cx, p + 1, depth + 1)) out.push({ ...s, spec: negate(s.spec), lit: s.lit + 1 });
  // ---- weather: "it's raining", "it is night", "the weather is snowy", "it rains", "when it's dark" ----
  {
    let q = p, neg = false;
    if ((w(q) === 'the' && w(q + 1) === 'weather') || w(q) === 'weather') { q += w(q) === 'weather' ? 1 : 2; if (w(q) === 'is' || w(q) === 'gets' || w(q) === 'turns') q++; }
    else if (w(q) === 'it' || w(q) === 'its') { q++; if (w(q) === 'is' || w(q) === 's' || w(q) === 'gets' || w(q) === 'becomes') q++; }
    else q = -1;
    if (q >= 0) {
      if (w(q) === 'not') { neg = true; q++; }
      if (w(q) === 'a' || w(q) === 'the') q++;
      const kind = WEATHER_SAYS[w(q)];
      if (kind) out.push({ end: q + 1, spec: { t: 'weather', kind, ...(neg ? { neg: true } : {}) }, lit: q + 1 - p, guess: 0 });
    }
    // "the weather is bad / stormy" read above; "at night" / "in the daytime" / "after dark"
    if ((w(p) === 'at' || w(p) === 'during' || w(p) === 'after') && ['night', 'nighttime', 'dark', 'day', 'daytime'].includes(w(p + 1))) {
      out.push({ end: p + 2, spec: { t: 'weather', kind: WEATHER_SAYS[w(p + 1)] }, lit: 2, guess: 0 });
    }
  }
  // ---- chance: "50% of the time", "half the time", "1 in 3", "a 20% chance" ----
  {
    const n = plainNumber(toks, p);
    if (n && (toks[n.end]?.w === '%' || w(n.end) === 'percent')) {
      let e = n.end + 1;
      if (w(e) === 'of' && w(e + 1) === 'the' && w(e + 2) === 'time') e += 3;
      else if (w(e) === 'chance') e += 1;
      if (e > n.end + 1) out.push({ end: e, spec: { t: 'chance', pct: n.n }, lit: e - n.end, guess: 0 });
    }
    if (w(p) === 'half' && w(p + 1) === 'the' && w(p + 2) === 'time') out.push({ end: p + 3, spec: { t: 'chance', pct: 50 }, lit: 3, guess: 0 });
    if (n && w(n.end) === 'in') {
      const m = plainNumber(toks, n.end + 1);
      if (m && m.n > 0) {
        let e = m.end;
        if (w(e) === 'chance' || w(e) === 'times') e++;
        out.push({ end: e, spec: { t: 'chance', pct: Math.round((n.n / m.n) * 100000) / 1000 }, lit: 1 + e - m.end, guess: 0 });
      }
    }
  }
  // ---- none left: "there are no rocks left", "no more rocks", "(there are) fewer than 3 rocks", "there are 3 rocks" ----
  {
    const there = toks.slice(p0, p).some((t) => t.w === 'there');
    let op: Cmp | null = null, n = 0, e = p, lit = there ? 1 : 0;
    if (w(e) === 'no') { op = '=='; n = 0; e++; lit++; if (w(e) === 'more') { e++; lit++; } }
    else {
      const c = readCompare(cx, e).find((r) => (r.v as { r: 'cmp'; op: Cmp }).op !== '==');
      const num = plainNumber(toks, c ? c.end : e);
      if (num && (c || there)) { op = c ? (c.v as { r: 'cmp'; op: Cmp }).op : '=='; n = num.n; lit += c ? c.end - e : 0; e = num.end; }
    }
    if (op) {
      for (const nd of nodeAt(cx, e)) {
        let end = nd.end;
        if (w(end) === 'left' || (w(end) === 'are' && w(end + 1) === 'left')) end += w(end) === 'left' ? 1 : 2;
        // (a plain "no rocks" needs "left" or "there are": else it's something else)
        if (end > nd.end || there || n !== 0 || op !== '==') out.push({ end, spec: { t: 'count', node: nd.ref, op, n }, lit: lit + 1 + (end - nd.end), guess: 0 });
      }
    }
  }
  // ---- keys: "space is held", "the up arrow is pressed", "I hold space", "holding space" ----
  {
    const how = (i: number): [('held' | 'pressed' | 'released') | null, number, boolean] => {
      let e = i;
      if (w(e) === 'is' || w(e) === 'are' || w(e) === 'gets' || w(e) === 'being') e++;
      const not = w(e) === 'not';
      if (not) e++;
      if (w(e) === 'being') e++;
      const x = w(e);
      if (x === 'held' || x === 'down') return ['held', e + 1 + (w(e + 1) === 'down' ? 1 : 0), not];
      if (x === 'pressed' || x === 'tapped' || x === 'hit') return ['pressed', e + 1, not];
      if (x === 'released' || (x === 'let' && w(e + 1) === 'go')) return ['released', e + (x === 'let' ? 2 : 1), not];
      return [null, i, false];
    };
    for (const k of readKey(cx, p)) {
      const key = (k.v as { r: 'key'; s: string }).s;
      // (a lone letter is a key only when said as one: "a is pressed" -- not "a rock")
      const [h, e, not] = how(k.end);
      if (h) out.push({ end: e, spec: { t: 'key', key, how: h, ...(not ? { neg: true } : {}) }, lit: 1 + (e - k.end), guess: 0 });
    }
    let q = p;
    if (['i', 'you', 'someone', 'user'].includes(w(q))) q++;
    else if (w(q) === 'player' || w(q) === 'the' && w(q + 1) === 'player') q += w(q) === 'player' ? 1 : 2;
    if (w(q) === 'am' || w(q) === 'is' || w(q) === 'are') q++;
    const verb = w(q);
    const held = ['hold', 'holds', 'holding'].includes(verb), pressed = ['press', 'presses', 'pressing', 'tap', 'taps', 'hit', 'hits'].includes(verb);
    if ((held || pressed) && (q > p || verb === 'holding' || verb === 'pressing')) {
      let e = q + 1;
      if (w(e) === 'down') e++;
      for (const k of readKey(cx, pastFillers(toks, e))) out.push({ end: k.end, spec: { t: 'key', key: (k.v as { r: 'key'; s: string }).s, how: held ? 'held' : 'pressed' }, lit: 2, guess: 0 });
    }
  }
  // ---- a subject, then near / far / touching ----
  const subjects: { end: number; ref?: Ref }[] = [{ end: p }];
  for (const r of readRefs(cx, p)) {
    const ref = (r.v as { r: 'ref'; ref: Ref }).ref;
    if (ref.t === 'other' || ref.t === 'global' || ref.t === 'find') continue;
    subjects.push({ end: r.end, ref });
  }
  for (const s of subjects) {
    let q = s.end;
    if (w(q) === 'is' || w(q) === 'are' || w(q) === 'am' || w(q) === 'gets' || w(q) === 'comes' || w(q) === 'goes') q++;
    let neg = false;
    if (w(q) === 'not') { neg = true; q++; }
    const lead = s.end - p;
    const sub = s.ref ? { subject: s.ref } : {};
    // near: "near", "nearby", "close to", "next to", "beside", "within N px of", "closer than N px to"
    let px: number | null = null, e = -1, lit = 0;
    if (w(q) === 'near' || w(q) === 'nearby' || w(q) === 'beside') { px = NEAR_PX; e = q + 1; lit = 1; if (w(e) === 'to') e++; }
    else if ((w(q) === 'close' || w(q) === 'next') && w(q + 1) === 'to') { px = NEAR_PX; e = q + 2; lit = 2; }
    else if (w(q) === 'within' || (w(q) === 'closer' && w(q + 1) === 'than')) {
      const n = plainNumber(toks, q + (w(q) === 'within' ? 1 : 2));
      if (n) { px = n.n; e = pxEnd(toks, n.end); lit = 1 + (e - n.end); if (['of', 'from', 'to'].includes(w(e))) { e++; } }
    }
    if (px !== null && e >= 0) for (const nd of nodeAt(cx, e)) out.push({ end: nd.end, spec: neg ? { t: 'far', node: nd.ref, px, ...sub } : { t: 'near', node: nd.ref, px, ...sub }, lit: lit + lead, guess: 0 });
    // "a rock is near", "the player is within 50 px": a node said first is near ME
    const them = s.ref && (s.ref.t === 'node' || s.ref.t === 'nodes' || s.ref.t === 'player' || s.ref.t === 'copy') ? s.ref : null;
    if (them && px !== null) {
      const e1 = ['to', 'of', 'from'].includes(w(e - 1)) ? e - 1 : e;
      if (e1 > q) out.push({ end: e1, spec: neg ? { t: 'far', node: them, px } : { t: 'near', node: them, px }, lit: lit + lead, guess: 0 });
    }
    // far: "far from", "far away from", "away from", "more than N px from", "further than N from"
    px = null; e = -1; lit = 0;
    // ("the player is far away": from ME)
    if (them && w(q) === 'far' && w(q + 1) !== 'from' && !(w(q + 1) === 'away' && w(q + 2) === 'from')) {
      const e1 = w(q + 1) === 'away' ? q + 2 : q + 1;
      out.push({ end: e1, spec: neg ? { t: 'near', node: them, px: FAR_PX } : { t: 'far', node: them, px: FAR_PX }, lit: e1 - q + lead, guess: 0 });
    }
    if (w(q) === 'far' && (w(q + 1) === 'from' || (w(q + 1) === 'away' && w(q + 2) === 'from'))) { px = FAR_PX; e = q + (w(q + 1) === 'away' ? 3 : 2); lit = e - q; }
    else if (w(q) === 'away' && w(q + 1) === 'from') { px = FAR_PX; e = q + 2; lit = 2; }
    else if ((w(q) === 'more' || w(q) === 'further' || w(q) === 'farther') && w(q + 1) === 'than') {
      const n = plainNumber(toks, q + 2);
      if (n) { px = n.n; e = pxEnd(toks, n.end); if (w(e) === 'away') e++; if (w(e) === 'from') e++; else e = -1; lit = 3; }
    }
    if (px !== null && e >= 0) for (const nd of nodeAt(cx, e)) out.push({ end: nd.end, spec: neg ? { t: 'near', node: nd.ref, px, ...sub } : { t: 'far', node: nd.ref, px, ...sub }, lit: lit + lead, guess: 0 });
    // touching
    if (['touching', 'touches', 'hitting', 'hits', 'colliding'].includes(w(q))) {
      let e2 = q + 1;
      if (w(q) === 'colliding' && w(e2) === 'with') e2++;
      for (const nd of nodeAt(cx, e2)) out.push({ end: nd.end, spec: { t: 'touch', node: nd.ref, ...sub, ...(neg ? { neg: true } : {}) }, lit: 1 + lead, guess: 0 });
    }
  }
  // ---- compare: [whose] VARIABLE COMPARE VALUE ----
  const lefts: { end: number; left: CondLeft; guess: number }[] = [];
  for (const v of readVar(cx, p)) lefts.push({ end: v.end, left: { var: (v.v as { r: 'var'; v: VarRef }).v }, guess: v.guess ?? 0 });
  {
    const x = w(p);
    const has = (n: string) => cx.world.vars.some((v) => v.name.toLowerCase() === n);
    if ((x === 'score' || x === 'points') && !has(x)) lefts.push({ end: p + 1, left: { game: 'score' }, guess: 0 });
    if ((x === 'lives' || x === 'life') && !has('lives') && !has('life')) lefts.push({ end: p + 1, left: { game: 'lives' }, guess: 0 });
    if (x === 'health' && !has('health') && !cx.world.vars.some((v) => cx.lex.canon(v.name.toLowerCase()) === cx.lex.canon('health'))) lefts.push({ end: p + 1, left: { game: 'health' }, guess: 0 });
    if (W(toks, p) === 'game' && toks[p + 1]?.kind === 'poss' && ['score', 'lives', 'health'].includes(w(p + 2))) lefts.push({ end: p + 3, left: { game: w(p + 2) as 'score' }, guess: 0 });
  }
  for (const l of lefts) {
    let q = l.end;
    // "hp runs out", "hp is empty", "lives are gone", "hp is zero" → at most 0
    const e0 = w(q) === 'is' || w(q) === 'are' || w(q) === 'has' || w(q) === 'have' ? q + 1 : q;
    if (['empty', 'gone', 'zero', 'out'].includes(w(e0)) || ((w(e0) === 'runs' || w(e0) === 'run' || w(e0) === 'ran') && w(e0 + 1) === 'out')) {
      const end = w(e0) === 'runs' || w(e0) === 'run' || w(e0) === 'ran' ? e0 + 2 : e0 + 1;
      out.push({ end, spec: { t: 'cmp', left: l.left, op: '<=', right: { n: 0 }, rightShown: '0' }, lit: end - q, guess: l.guess });
    }
    for (const c of readCompare(cx, q)) {
      const cv = c.v as { r: 'cmp'; op: Cmp; reach?: boolean };
      for (const r of readNumber(cx, c.end)) {
        if (r.pct) continue;
        const right: CondNum = r.v.r === 'num' ? { n: r.v.n } : r.v.r === 'code' ? { code: r.v.code } : { n: 0 };
        let op = cv.op;
        if (cv.reach) op = 'n' in right && right.n <= 0 ? '<=' : '>=';
        out.push({ end: r.end, spec: { t: 'cmp', left: l.left, op, right, rightShown: r.shown }, lit: c.lit ?? 1, guess: l.guess + (r.guess ?? 0) });
      }
    }
  }
  return out;
}

/** Words that start a condition, and what each makes of it. */
function introAt(toks: Tok[], p: number): { q: number; intro: string; neg: boolean } | null {
  const w = (i: number) => W(toks, i);
  const x = w(p);
  if (['if', 'when', 'whenever', 'while', 'once'].includes(x)) return { q: p + 1, intro: x, neg: false };
  if (x === 'unless') return { q: p + 1, intro: 'if', neg: true };
  if (x === 'as' && w(p + 1) === 'long' && w(p + 2) === 'as') return { q: p + 3, intro: 'while', neg: false };
  if (x === 'as' && w(p + 1) === 'soon' && w(p + 2) === 'as') return { q: p + 3, intro: 'when', neg: false };
  if (x === 'only' && w(p + 1) === 'if') return { q: p + 2, intro: 'if', neg: false };
  return null;
}

/** 🔎 Conditions said at p (an introducer, then one condition or several joined by and / or): every way they read.
 *  A chance needs none: "50% of the time play pop", "half the time …", "with a 20% chance …". */
export function readConditions(cx: ReadCx, p: number): CondRead[] {
  const intro = introAt(cx.toks, p);
  if (!intro) {
    // (only where a part of the sentence starts, or ends: "play pop 50% of the time")
    let k = p - 1;
    while (k >= 0 && cx.toks[k].kind === 'word' && ['with', 'a', 'an'].includes(cx.toks[k].w)) k--;
    const starts = k < 0 || cx.toks[k].kind === 'comma' || ['and', 'then', 'or'].includes(W(cx.toks, k));
    const ends = (e: number) => e >= cx.toks.length || cx.toks[e].kind === 'comma' || ['and', 'then'].includes(W(cx.toks, e));
    return single(cx, p).filter((s) => s.spec.t === 'chance' && (starts || ends(s.end)))
      .map((s) => ({ end: s.end, spec: s.spec, lit: s.lit, guess: s.guess, intro: 'if' }));
  }
  const out: CondRead[] = [];
  const firsts = single(cx, intro.q);
  for (const f of firsts) {
    const lead = intro.q - p;
    const spec = intro.neg ? negate(f.spec) : f.spec;
    out.push({ end: f.end, spec, lit: f.lit + lead, guess: f.guess, intro: intro.intro });
    // "… and …", "… or …" (an "if" again after it is said too: "and if")
    let parts = [f.spec], end = f.end, lit = f.lit + lead, guess = f.guess, join: 'and' | 'or' | null = null;
    for (let k = 0; k < 2; k++) {
      const j = W(cx.toks, end);
      if (j !== 'and' && j !== 'or') break;
      if (join && join !== j) break;
      let q = end + 1;
      if (W(cx.toks, q) === 'if') q++;
      const more = single(cx, q).sort((a, b) => b.end - a.end)[0];
      if (!more) break;
      join = j;
      parts = [...parts, more.spec];
      lit += more.lit + (q - end);
      end = more.end;
      guess += more.guess;
      const all: CondSpec = { t: join === 'and' ? 'all' : 'any', parts };
      out.push({ end, spec: intro.neg ? negate(all) : all, lit, guess, intro: intro.intro });
    }
  }
  return out;
}

// ============================================================
// Guards made Ifs
// ============================================================
/** The test inside a guard's code: `if (C) return;` stops when C, so it carries on when !C. */
function guardTest(action: Action): string | null {
  const def = BLOCK_MAP[action.block];
  if (!def) return null;
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...defaultArgs(def, ''), ...action.args })) a[k] = String(v);
  let code: string;
  try { code = def.toCode(a).trim(); } catch { return null; }
  const m = /^if \((.*)\) return;(?:\s*\/\/[^\n]*)?$/s.exec(code);
  if (!m) return null;
  const stop = m[1].trim();
  // (!(X) → X; !call(…) → call(…))
  const inner = /^!\((.*)\)$/s.exec(stop);
  if (inner && balanced(inner[1])) return inner[1].trim();
  if (/^![A-Za-z_$][\w$.]*\(.*\)$/s.test(stop) && balanced(stop.slice(1))) return stop.slice(1);
  return `!(${stop})`;
}
function balanced(s: string): boolean {
  let d = 0;
  for (const ch of s) { if (ch === '(') d++; else if (ch === ')') { d--; if (d < 0) return false; } }
  return d === 0;
}
/** The game's own tests that are true / false already (a key held, an action, is…, has…, can…). */
const BOOLEAN_TEST = /^!?(?:game|self)\.(?:key(?:Held|Pressed|Released)|action(?:Pressed|Released)?|is[A-Z]\w*|has[A-Z]?\w*|can[A-Z]\w*|countIs|ready|onGround)\b/;
/** Whether a test is already true / false (a comparison, a not, one of the game's own), so it needn't be made one. */
const isTest = (code: string) => BOOLEAN_TEST.test(code) || /(==|!=|<=|>=|<|>)/.test(code.replace(/=>/g, '')) || /^!/.test(code);

/**
 * 🔀 A guard ("Only continue if …") made the If that says the same: ifVar, ifScore, ifCompare, ifCount, capCopies,
 * ifChance and ifNear as typed Ifs; any other by its own test (its code: `if (!(TEST)) return;` → If TEST). null: its
 * test couldn't be read (then it isn't offered).
 */
export function guardToIf(action: Action): Action | null {
  const a = { ...defaultArgs(BLOCK_MAP[action.block] ?? { params: [] } as never, ''), ...action.args } as Record<string, string | number | boolean>;
  const q = (s: unknown) => `'${String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  switch (action.block) {
    case 'ifVar': return { block: 'ifThen', args: { what: String(a.name || 'hp'), op: '<=', value: a.value ?? 0 } };
    case 'ifScore': return { block: 'ifThen', args: { what: 'game.score', op: '>=', value: a.value ?? 10 } };
    case 'ifCompare': return { block: 'ifThen', args: { what: a.what ?? '', op: String(a.op || '<='), value: a.value ?? 0 } };
    case 'ifCount': return { block: 'ifThen', args: { what: `game.count(${q(a.object)})`, op: String(a.cmp || '<'), value: a.n ?? 10 } };
    case 'capCopies': return { block: 'ifThen', args: { what: `game.count(${q(a.object)})`, op: '<', value: a.n ?? 20 } };
    case 'ifChance': return { block: 'ifThen', args: { what: 'random(0, 100)', op: '<', value: a.percent ?? 50 } };
    case 'ifNear': return { block: 'ifNearThen', args: { which: 'nearest', object: String(a.object ?? ''), px: a.px ?? 200, from: '' } };
  }
  const test = guardTest(action);
  if (!test) return null;
  return { block: 'ifThen', args: { what: isTest(test) ? test : `!!(${test})`, op: '==', value: 'true' } };
}

/** An If block's test as code (to join it with another by && / ||). */
export function ifCode(action: Action): string {
  const a = action.args;
  if (action.block === 'ifNearThen') return `self.distanceTo('${String(a.object ?? '')}') <= ${a.px ?? 250}`;
  if (action.block === 'ifDistThen') return `game.dist(${a.from || 'self'}, ${a.to || 'null'}) ${a.cmp === '>' ? '>' : '<'} ${a.px ?? 250}`;
  const op = ['<=', '<', '==', '!=', '>=', '>'].includes(String(a.op)) ? String(a.op) : '>';
  if (op === '==' && String(a.value) === 'true') return String(a.what);
  if (op === '==' && String(a.value) === 'false') return `!(${a.what})`;
  return `(${a.what}) ${op} (${a.value})`;
}

/** Whether a block is an If that opens a section. */
export const isIfOpener = (id: string) => IF_OPENERS.includes(id);
