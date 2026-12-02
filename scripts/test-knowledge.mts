// scripts/test-knowledge.mts
// ------------------------------------------------------------
// 📚 The one index of what PocketForge knows about itself (src/knowledge.ts):   npx tsx scripts/test-knowledge.mts
//  every block, event and behaviour is in it; a request finds what it's about by its words, a feature first.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { findKnowledge, knowFeatures, knowledge, searchItems, wordsOf, type KnowItem } from '../src/knowledge.ts';
import { BLOCKS, EVENT_TYPES } from '../src/blocks.ts';
import { BEHAVIOURS } from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}

test('every block, event and behaviour is known', () => {
  const k = knowledge();
  for (const b of BLOCKS) assert.ok(k.some((x) => x.kind === 'block' && x.id === b.id), b.id);
  for (const e of EVENT_TYPES) assert.ok(k.some((x) => x.kind === 'event' && x.id === e.type), e.type);
  for (const d of BEHAVIOURS) assert.ok(k.some((x) => x.kind === 'behaviour' && x.id === d.id), d.id);
});
test('a request’s words: fillers dropped, plurals as one', () => {
  assert.deepEqual(wordsOf('Where is the health bar?'), ['health', 'bar']);
  assert.deepEqual(wordsOf('how do I collect coins'), ['collect', 'coin']);
});
test('requests find what they are about', () => {
  const top = (q: string) => findKnowledge(q, 3).map((r) => `${r.item.kind}:${r.item.id}`);
  assert.ok(top('how do I shoot').some((x) => x === 'behaviour:autoShooter' || x === 'block:shootForward'), top('how do I shoot').join());
  assert.ok(top('play a sound').includes('block:playSound'));
  assert.ok(top('collect coins').includes('behaviour:collectible'));
  assert.ok(top('drag').includes('behaviour:draggable'));
  assert.deepEqual(findKnowledge('the of a'), []);
});
test('the editor’s features come first, and beat a single block', () => {
  const f: KnowItem = { kind: 'feature', id: 'health-bar', icon: '❤️', title: 'Health bar', what: 'A bar over a node that shows its health.', where: 'Node tab › 🧲 Behaviours › ❤️ Health & damage', words: 'health bar hp hearts' };
  knowFeatures([f]);
  assert.equal(findKnowledge('where is the health bar')[0].item.id, 'health-bar');
  knowFeatures([]);
});
test('every word asked for beats most of one', () => {
  const items: KnowItem[] = [
    { kind: 'block', id: 'a', icon: '', title: 'Jump jump jump', what: '' },
    { kind: 'block', id: 'b', icon: '', title: 'Jump higher', what: 'on a wall' },
  ];
  assert.equal(searchItems(items, 'jump wall')[0].item.id, 'b');
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n📚 knowledge: ${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`📚 knowledge: all ${passed} tests passed`);
