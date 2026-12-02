// say/fixtures/big.ts
// ------------------------------------------------------------
// 🏋️ A BIG MADE-UP PACK for Say it 2's timing test (scripts/test-say.mts): `bigPack(n)` writes n entries (default
// 1,500, about what all the built-in packs come to together) over common blocks and events, each with two or three
// sayings of made-up words ("zarp the {object}", "make it vulo", "when it brokes {node}") mixed with the everyday
// words real packs share (the, it, to, make, when) -- so the parser's index is as full, and its common words as
// crowded, as a real vocabulary's. Written exactly as a real pack is: it passes checkPack.
// Made when called (nothing at import). Only the tests import it.
// ------------------------------------------------------------
import type { VocabPack, WordEntry } from '../../words/types';

const C = ['b', 'd', 'f', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z'];
const V = ['a', 'e', 'i', 'o', 'u'];
/** The i-th made-up word (two syllables, never a real word the tests say). */
function word(i: number): string {
  const a = C[i % C.length], b = V[Math.floor(i / C.length) % V.length];
  const c = C[Math.floor(i / (C.length * V.length)) % C.length], d = V[Math.floor(i / (C.length * V.length * C.length)) % V.length];
  return `${a}${b}${c}${d}x`;
}

/** 🏋️ A pack of n made-up entries (see the top). */
export function bigPack(n = 1500): VocabPack {
  const entries: WordEntry[] = [];
  for (let i = 0; i < n; i++) {
    const w1 = word(i * 3), w2 = word(i * 3 + 1), w3 = word(i * 3 + 2);
    switch (i % 8) {
      case 0: entries.push({ id: `big/block/addScore/${i}`, target: { kind: 'block', id: 'addScore' }, phrases: [`${w1} {amount} [points]`, `${w2} the score by {amount}`], slots: { amount: { role: 'number' } }, says: `${w1} {amount} points` }); break;
      case 1: entries.push({ id: `big/block/playSound/${i}`, target: { kind: 'block', id: 'playSound' }, phrases: [`${w1} [the] {sound} [sound]`, `make it ${w2} {sound}`], slots: { sound: { role: 'sound' } }, says: `${w1} {sound}` }); break;
      case 2: entries.push({ id: `big/block/spawn/${i}`, target: { kind: 'block', id: 'spawn' }, phrases: [`${w1} [a] {object}`, `${w2} [another] {object} [here]`], slots: { object: { role: 'node' } }, says: `${w1} a {object}` }); break;
      case 3: entries.push({ id: `big/block/message/${i}`, target: { kind: 'block', id: 'message' }, phrases: [`${w1} [the] words {text}`, `${w2} {text} to the player`], slots: { text: { role: 'text' } }, says: `${w1} the words {text}` }); break;
      case 4: entries.push({ id: `big/block/setColor/${i}`, target: { kind: 'block', id: 'setColor' }, phrases: [`${w1} (it|this) {color}`, `make it ${w2} {color}`], slots: { color: { role: 'color' } }, says: `${w1} it {color}` }); break;
      case 5: entries.push({ id: `big/block/addVar/${i}`, target: { kind: 'block', id: 'addVar' }, phrases: [`${w1} {amount} to {name}`, `${w2} {name} by {amount}`], slots: { amount: { role: 'number' }, name: { role: 'var' } }, says: `${w1} {amount} to {name}` }); break;
      case 6: entries.push({ id: `big/event/collision/${i}`, target: { kind: 'event', type: 'collision' }, phrases: [`when (it|this) ${w1} {node}`, `on ${w2} {node}`], slots: { node: { role: 'node', to: 'param' } }, says: `when it ${w1} {node}` }); break;
      default: entries.push({ id: `big/block/burst/${i}`, target: { kind: 'block', id: 'burst', args: { kind: 'sparks' } }, phrases: [`${w1}`, `make (it|this) ${w2}`, `${w3} all over`], says: w1 }); break;
    }
  }
  return { id: 'big', name: 'Big made-up words', icon: '🏋️', version: 1, what: `${n} made-up entries for timing the parser.`, entries };
}
