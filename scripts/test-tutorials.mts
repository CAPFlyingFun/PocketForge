// scripts/test-tutorials.mts
// ------------------------------------------------------------
// 🎓 The four game tutorials (Snake, Catch the fruit, Asteroids, Flappy bug), run step by step without a browser:
//      npx tsx scripts/test-tutorials.mts
//  • each step's 🪄 "Do it for me" (through the operations layer: tutorial/ops.ts) makes its check pass;
//  • done again, an editor step changes nothing (a Do it for me after half a step does only the other half);
//  • the project stays whole: every block and event known, every placed copy's node there, every name unique.
//  DUMP=<file>: the finished projects, their ids made plain, written to compare one build's tutorials with another's.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

// ---- a stand-in page: just what the editor's state and the tutorials touch ----
const store = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.window = globalThis;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const fakeEl = (): Record<string, unknown> => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, appendChild() {}, remove() {}, addEventListener() {}, setAttribute() {}, replaceChildren() {} });
g.document = { createElement: fakeEl, createTextNode: () => ({}), body: fakeEl(), documentElement: fakeEl(), querySelector: () => null, querySelectorAll: () => [] };
g.requestAnimationFrame = (f: () => void) => setTimeout(f, 0);

const { state, setProject } = await import('../src/editor/state');
const { context } = await import('../src/tutorial/ops');
const { editorHooks, playWatch } = await import('../src/tutorial/hooks');
const { BLOCK_MAP, EVENT_MAP } = await import('../src/blocks');
const { roomsOf } = await import('../src/rooms');
const { SNAKE } = await import('../src/tutorial/snake');
const { CATCH_FRUIT } = await import('../src/tutorial/catchFruit');
const { ASTEROIDS } = await import('../src/tutorial/asteroids');
const { FLAPPY_BUG } = await import('../src/tutorial/flappyBug');

// ▶ a stand-in game: a play step's own "Do it for me" marks it seen
const fakeGame = () => ({ all: () => [], score: 0, lives: 3, overText: null as string | null, gameOver(this: { overText: string | null }) { this.overText = 'Game Over'; }, spawn() {} });
editorHooks.play = () => { playWatch.plays++; playWatch.game = fakeGame() as never; };
editorHooks.stop = () => { playWatch.game = null; };

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}

/** The project as text without what changes by itself (ids made plain, in the order they're met). */
function plain(): string {
  const p = state.project;
  const text = JSON.stringify({ ...p, assets: p.assets.length });
  const ids = new Map<string, string>();
  for (const o of p.objects) ids.set(o.id, `#o${ids.size}`);
  for (const r of roomsOf(p)) { ids.set(r.id, `#r${ids.size}`); for (const i of r.scene) ids.set(i.id, `#i${ids.size}`); }
  return text.replace(/"([a-z0-9]{6})"/g, (m, id: string) => (ids.has(id) ? `"${ids.get(id)}"` : m));
}

/** Whole: every block and event known, every placed copy's node there, names unique. */
function whole(where: string) {
  const p = state.project;
  const names = new Set<string>();
  for (const o of p.objects) {
    assert.ok(!names.has(o.name.toLowerCase()), `${where}: two nodes called ${o.name}`);
    names.add(o.name.toLowerCase());
    for (const e of o.events) {
      assert.ok(EVENT_MAP[e.type], `${where}: ${o.name} has an unknown event ${e.type}`);
      for (const a of e.actions) assert.ok(BLOCK_MAP[a.block], `${where}: ${o.name} has an unknown block ${a.block}`);
    }
  }
  for (const r of roomsOf(p)) for (const i of r.scene) assert.ok(p.objects.some((o) => o.id === i.objectId), `${where}: a copy in ${r.name} of a node that isn't there`);
}

const dump: Record<string, string> = {};
for (const tut of [SNAKE, CATCH_FRUIT, ASTEROIDS, FLAPPY_BUG]) {
  playWatch.game = null;
  setProject(tut.start());
  for (const lesson of tut.lessons) {
    for (const step of lesson.steps) {
      const where = `${tut.id} › ${lesson.id} › ${step.id}`;
      const seen: Record<string, unknown> = { __plays: playWatch.plays };
      const cx = () => context(seen);
      if (step.when && !step.when(cx())) continue;
      if (!step.check || !step.doIt) continue;
      test(`${where}: Do it for me makes it done`, () => {
        step.doIt!(cx());
        assert.ok(step.check!(cx()), 'its check still fails after Do it for me');
        whole(where);
      });
      const isPlay = step.where === 'play' || step.where === 'top' && /play/i.test(String(step.target));
      if (!isPlay) {
        test(`${where}: done again, nothing changes`, () => {
          const before = plain();
          step.doIt!(cx());
          assert.equal(plain(), before, 'a second Do it for me changed the project');
        });
      }
    }
  }
  editorHooks.stop();
  dump[tut.id] = plain();
}

if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(dump, null, 1));
if (failures.length) {
  console.log(failures.join('\n'));
  console.log(`\n🎓 tutorials: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`🎓 tutorials: all ${passed} tests passed`);
process.exit(0);
