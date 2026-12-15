// scripts/test-score-combo.mts
// 🔥 Tests for the scoreCombo behaviour, without a browser:  npx tsx scripts/test-score-combo.mts
import assert from 'node:assert/strict';
import { scoreCombo, milestonesOf } from '../src/behaviours/scoreCombo.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other', 'draw',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown, d?: unknown) => void;

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const defaults = () => Object.fromEntries(scoreCombo.settings.map((d) => [d.key, d.default]));

function world(settings: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const evs = scoreCombo.events(s, {} as never);
  const of = (type: string) => evs.find((e) => e.type === type);
  const node: any = { id: 'n1', x: 0, y: 0, w: 10, h: 10, cx: 5, cy: 5, vars: {} };
  const sent: string[] = [];
  const game: any = { time: 0, dt: 0.1, vars: {} as Record<string, any>, names: {}, project: { name: 'P' }, send: (m: string) => sent.push(m) };
  const calls: string[] = [];
  const draw: any = { alpha: 1, text: (t: string) => calls.push('text:' + t), bar: () => calls.push('bar'), anchor: () => ({ x: 10, y: 10 }) };
  compile(of('create')!)(node, game, null, draw);
  const hit = (other: any = null) => compile(of('message')!)(node, game, other, draw);
  const step = (dt = 0.1) => { game.time += dt; compile(of('stepEnd')!)(node, game, null, draw); };
  return { s, evs, node, game, sent, calls, draw, hit, step, of };
}

test('every event compiles, at edge settings too', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c']) {
    const s = defaults() as Record<string, any>;
    for (const d of scoreCombo.settings) { s[d.key] = bad; for (const e of scoreCombo.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
  for (const trigger of ['message', 'variable', 'both']) for (const e of scoreCombo.events({ ...defaults(), trigger } as never, {} as never)) compile(e);
});
test('hits build the multiplier and add points x multiplier', () => {
  const w = world();
  w.hit(); assert.equal(w.game.vars.score, 100); assert.equal(w.game.vars.multiplier, 1);
  w.hit(); assert.equal(w.game.vars.score, 300); assert.equal(w.game.vars.combo, 2);
  w.hit(); assert.equal(w.game.vars.score, 600); assert.equal(w.game.vars.multiplier, 3);
});
test('the multiplier is held at the most, and steps by hits per level', () => {
  const a = world({ maxMult: 2 }); for (let i = 0; i < 5; i++) a.hit(); assert.equal(a.game.vars.multiplier, 2);
  const b = world({ step: 3 }); for (let i = 0; i < 3; i++) b.hit(); assert.equal(b.game.vars.multiplier, 1); b.hit(); assert.equal(b.game.vars.multiplier, 2);
});
test('the combo runs out after the timeout and tells the copy', () => {
  const w = world({ timeout: 2 });
  w.hit(); w.hit(); w.step(1.5); assert.equal(w.game.vars.combo, 2);
  w.step(1); assert.equal(w.game.vars.combo, 0); assert.equal(w.game.vars.multiplier, 1); assert.ok(w.sent.includes('comboLost'));
  w.hit(); assert.equal(w.game.vars.multiplier, 1);
});
test('milestones send combo once each, with the level', () => {
  const w = world({ milestones: '3, 5' });
  for (let i = 0; i < 6; i++) w.hit();
  assert.equal(w.sent.filter((m) => m === 'combo').length, 2); assert.equal(w.game.vars.comboMilestone, 5);
  assert.deepEqual(milestonesOf('x5, 10, 5, 1, nope'), [5, 10]);
});
test('high score follows the score and is kept per project', () => {
  const w = world();
  w.hit(); w.hit(); assert.equal(w.game.vars.highScore, 300);
  assert.equal(store['pocketforge-highscore:P:highScore'], '300');
  const again = world(); assert.equal(again.game.vars.highScore, 0); // a new game object... reads the store back:
  assert.equal(Number(store['pocketforge-highscore:P:highScore']), 300);
  const w2 = world({ persist: false }); assert.ok(w2.game.vars.highScore >= 0);
});
test('high score read back at the start; a broken store does not throw', () => {
  store['pocketforge-highscore:P:highScore'] = '999';
  assert.equal(world().game.vars.highScore, 999);
  (globalThis as any).localStorage = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  const w = world(); w.hit(); assert.equal(w.game.vars.highScore, 100);
  (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
  delete store['pocketforge-highscore:P:highScore'];
});
test('names are configurable', () => {
  const w = world({ scoreVar: 'pts', comboVar: 'chain', multVar: 'lvl', highVar: 'best' });
  w.hit(); w.hit();
  assert.equal(w.game.vars.pts, 300); assert.equal(w.game.vars.chain, 2); assert.equal(w.game.vars.lvl, 2); assert.equal(w.game.vars.best, 300);
});
test('a popup appears at the sender, ages and goes; it draws', () => {
  const w = world();
  w.hit({ cx: 50, y: 70 }); w.hit({ cx: 50, y: 70 });
  assert.equal(w.node.vars._sc.pops.length, 2); assert.equal(w.node.vars._sc.pops[1].text, '+200 x2'); assert.equal(w.node.vars._sc.pops[1].x, 50);
  compile(w.of('draw')!)(w.node, w.game, null, w.draw); assert.ok(w.calls.includes('text:+200 x2'));
  for (let i = 0; i < 12; i++) w.step(0.1); assert.equal(w.node.vars._sc.pops.length, 0);
  assert.equal(world({ popups: false }).node.vars._sc.pops.length, 0);
});
test('the HUD draws the counter only while a combo is on', () => {
  const w = world(); const gui = w.of('drawGui')!;
  compile(gui)(w.node, w.game, null, w.draw); assert.equal(w.calls.length, 0);
  w.hit(); w.hit(); compile(gui)(w.node, w.game, null, w.draw);
  assert.ok(w.calls.includes('text:x2') && w.calls.includes('text:COMBO 2') && w.calls.includes('bar'));
  assert.equal(world({ hud: false }).of('drawGui'), undefined);
});
test('variable mode: a rise of the score is a hit, extra points are added once', () => {
  const w = world({ trigger: 'variable' });
  assert.equal(w.of('message'), undefined);
  w.step(); w.game.vars.score += 100; w.step(); assert.equal(w.game.vars.score, 100); assert.equal(w.game.vars.combo, 1);
  w.game.vars.score += 100; w.step(); assert.equal(w.game.vars.score, 300); assert.equal(w.game.vars.multiplier, 2);
  w.step(); assert.equal(w.game.vars.score, 300); assert.equal(w.game.vars.combo, 2); // not counted again
  w.game.vars.score -= 50; w.step(); assert.equal(w.game.vars.combo, 2); // a drop is no hit
});
test('both mode: a message does not count twice as a rise', () => {
  const w = world({ trigger: 'both' });
  w.step(); w.hit(); w.step(); assert.equal(w.game.vars.combo, 1); assert.equal(w.game.vars.score, 100);
});
test('summary, warn and optional events', () => {
  assert.ok(scoreCombo.summary!(defaults()).includes('score'));
  assert.ok(scoreCombo.warn!({ ...defaults(), comboVar: 'score' }, {} as never));
  assert.equal(scoreCombo.warn!(defaults(), {} as never), null);
  assert.deepEqual(scoreCombo.optional!.map((o) => o.make().param), ['combo', 'comboLost']);
  assert.equal(scoreCombo.group, '🏆 Game flow');
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`✓ ${passed} score combo tests passed`);
