// words/grammar.ts
// ------------------------------------------------------------
// 💬 A PHRASE, READ: "(gain|get) {amount} [more] points" as parts the parser (say/) matches a sentence against, and
// Read it back says again. The grammar is words/types.ts's: words, {slot}, [optional words], (one|of|these).
// Pure, and small on purpose: no regular expressions in a pack, so a pack is safe to share and quick to match.
// ------------------------------------------------------------

/** A part of a phrase. */
export type PNode =
  /** a word (lower-cased; ’ made ') */
  | { t: 'word'; w: string }
  /** {name}: a part filled from the sentence */
  | { t: 'slot'; name: string }
  /** [ … ]: words that may be left out */
  | { t: 'opt'; seq: PNode[] }
  /** ( a | b c | d ): one of these, each a run of parts (an empty one: "(a|)" is "a, or nothing") */
  | { t: 'alt'; options: PNode[][] };

export type PhraseRead = { ok: true; seq: PNode[] } | { ok: false; problem: string };

/** The signs that are words of their own. */
export const SIGNS = '%+-*/=<>!';
const SPECIAL = '[]()|{}';

/** A word as phrases and sentences compare it: lower-cased, ’ and ‘ made '. */
export const normWord = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'");

/** A phrase's characters as tokens: words, signs, and the grammar's own [ ] ( ) | { }. */
function tokens(phrase: string): string[] {
  const out: string[] = [];
  let word = '';
  const flush = () => { if (word) { out.push(word); word = ''; } };
  for (const ch of phrase) {
    if (/\s/.test(ch)) { flush(); continue; }
    if (SPECIAL.includes(ch) || SIGNS.includes(ch)) { flush(); out.push(ch); continue; }
    word += ch;
  }
  flush();
  return out;
}

/** Read a phrase into its parts (or say what's wrong with it). */
export function parsePhrase(phrase: string): PhraseRead {
  const toks = tokens(phrase);
  let i = 0;
  const fail = (problem: string): PhraseRead => ({ ok: false, problem: `“${phrase}”: ${problem}` });
  // seq := part* ; stops at ] ) | or the end
  function seq(stop: string[]): PNode[] | string {
    const out: PNode[] = [];
    while (i < toks.length && !stop.includes(toks[i])) {
      const t = toks[i];
      if (t === '{') {
        const name = toks[i + 1];
        if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || toks[i + 2] !== '}') return 'a {slot} is {a name}: letters, digits and _';
        out.push({ t: 'slot', name });
        i += 3;
      } else if (t === '[') {
        i++;
        const inner = seq([']']);
        if (typeof inner === 'string') return inner;
        if (toks[i] !== ']') return 'a [ has no ]';
        if (!inner.length) return 'an empty [ ]';
        i++;
        out.push({ t: 'opt', seq: inner });
      } else if (t === '(') {
        i++;
        const options: PNode[][] = [];
        for (;;) {
          const inner = seq(['|', ')']);
          if (typeof inner === 'string') return inner;
          options.push(inner);
          if (toks[i] === '|') { i++; continue; }
          if (toks[i] === ')') { i++; break; }
          return 'a ( has no )';
        }
        if (options.length < 2) return 'a (…) needs at least two choices, parted by |';
        out.push({ t: 'alt', options });
      } else if (t === '}' || t === ']' || t === ')' || t === '|') {
        return `a ${t} out of place`;
      } else {
        out.push({ t: 'word', w: normWord(t) });
        i++;
      }
    }
    return out;
  }
  const got = seq([]);
  if (typeof got === 'string') return fail(got);
  if (i < toks.length) return fail(`a ${toks[i]} out of place`);
  if (!got.length) return fail('it says nothing');
  if (!hasWord(got)) return fail('it has no words of its own (only slots)');
  return { ok: true, seq: got };
}

/** Whether every way of saying it has a word of its own (a phrase that's only slots would match anything). */
function hasWord(seq: PNode[]): boolean {
  return seq.some((n) => n.t === 'word' || (n.t === 'alt' && n.options.every((o) => o.length > 0 && hasWord(o))));
}

/** The slots a phrase uses, each once, in order. */
export function phraseSlots(seq: PNode[], found: string[] = []): string[] {
  for (const n of seq) {
    if (n.t === 'slot') { if (!found.includes(n.name)) found.push(n.name); }
    else if (n.t === 'opt') phraseSlots(n.seq, found);
    else if (n.t === 'alt') for (const o of n.options) phraseSlots(o, found);
  }
  return found;
}

/** The slots every way of saying a phrase has (not inside [ ] or in only some of a ( | )). */
export function sureSlots(seq: PNode[]): string[] {
  const out: string[] = [];
  for (const n of seq) {
    if (n.t === 'slot') { if (!out.includes(n.name)) out.push(n.name); }
    else if (n.t === 'alt') {
      const each = n.options.map((o) => sureSlots(o));
      for (const s of each[0] ?? []) if (each.every((e) => e.includes(s)) && !out.includes(s)) out.push(s);
    }
  }
  return out;
}

/** Every word a phrase may use (for an index of which entries a sentence's words could be). */
export function phraseWords(seq: PNode[], found: string[] = []): string[] {
  for (const n of seq) {
    if (n.t === 'word') { if (!found.includes(n.w)) found.push(n.w); }
    else if (n.t === 'opt') phraseWords(n.seq, found);
    else if (n.t === 'alt') for (const o of n.options) phraseWords(o, found);
  }
  return found;
}

/**
 * The plainest way of saying a phrase: optional words left out, the first of each choice, each slot as its value
 * (or {name}, when there's none). Read it back starts from this.
 */
export function firstSaying(seq: PNode[], values: Record<string, string> = {}): string {
  const out: string[] = [];
  const walk = (s: PNode[]) => {
    for (const n of s) {
      if (n.t === 'word') out.push(n.w);
      else if (n.t === 'slot') out.push(values[n.name] ?? `{${n.name}}`);
      else if (n.t === 'alt') walk(n.options[0]);
      // (optional words left out)
    }
  };
  walk(seq);
  // (a sign written against the words round it as people write it: "20 %" is "20%")
  return out.join(' ').replace(/ %/g, '%').trim();
}
