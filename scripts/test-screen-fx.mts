// scripts/test-screen-fx.mts
// 🎬 Tests for the screenFx behaviour, without a browser:  npx tsx scripts/test-screen-fx.mts
import assert from 'node:assert/strict';
import { screenFx } from '../src/behaviours/screenFx.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other', 'draw',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown, d: unknown) => void;
const defaults = () => Object.fromEntries(screenFx.settings.map((d) => [d.key, d.default])) as Record<string, any>;

function world(settings: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const evs = screenFx.events(s, {} as never);
  const sent: string[] = [];
  const game: any = { time: 0, vars: {} as Record<string, any>, names: {}, controlled: null, send: (m: string) => sent.push(m) };
  const self: any = { vars: {} as Record<string, any> };
  const calls: any[] = [];
  const ctx: any = { fillStyle: '', beginPath() { calls.push(['path']); }, rect() { calls.push(['crect']); }, arc() { calls.push(['arc']); }, fill(r: string) { calls.push(['fill', r, this.fillStyle]); }, fillRect() { calls.push(['fillRect']); }, createRadialGradient: () => ({ addColorStop() {} }), globalAlpha: 1 };
  const draw: any = { ctx, screen: { w: 800, h: 400 }, _a: 1, get alpha() { return this._a; }, set alpha(a: number) { this._a = a; }, rect: (x: number, y: number, w: number, h: number, c: string) => calls.push(['rect', x, y, w, h, c, draw._a]) };
  const msg = (m: string) => { for (const e of evs) if (e.type === 'message' && e.param === m) compile(e)(self, game, null, draw); };
  const step = (t: number) => { game.time = t; for (const e of evs) if (e.type === 'stepEnd') compile(e)(self, game, null, draw); };
  const paint = () => { calls.length = 0; for (const e of evs) if (e.type === 'drawGui') compile(e)(self, game, null, draw); return calls.slice(); };
  return { evs, game, self, sent, msg, step, paint, calls };
}

test('compiles at edge settings, every event', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c', 'hp']) {
    const s = defaults();
    for (const d of screenFx.settings) {
      s[d.key] = bad;
      for (const e of screenFx.events(s as never, {} as never)) if (e.actions.some((a) => a.block === 'code')) compile(e);
      s[d.key] = d.default;
    }
  }
  for (const how of ['left', 'right', 'up', 'down', 'iris']) for (const e of screenFx.events({ ...defaults(), wipeHow: how, vignetteVar: 'hp' } as never, {} as never)) if (e.actions.some((a) => a.block === 'code')) compile(e);
});
test('warns when nothing is on; summary names effects', () => {
  const off = Object.fromEntries(screenFx.settings.filter((d) => d.key.endsWith('Msg')).map((d) => [d.key, '']));
  assert.ok(screenFx.warn!({ ...defaults(), ...off, shakeMsg: '' } as never));
  assert.equal(screenFx.warn!(defaults() as never), null);
  assert.match(screenFx.summary(defaults() as never), /fades out on fade out/);
});
test('fade out covers over its seconds, then says "screen covered" once', () => {
  const w = world({ fadeSeconds: 2 });
  w.msg('fade out');
  w.step(1); let c = w.paint(); assert.deepEqual(c.find((x) => x[0] === 'rect'), ['rect', 0, 0, 800, 400, '#000000', 0.5]);
  assert.deepEqual(w.sent, []);
  w.step(2.1); c = w.paint(); assert.equal(c.find((x) => x[0] === 'rect')![6], 1);
  w.step(3); assert.deepEqual(w.sent, ['screen covered']);
});
test('fade in goes back from covered, says "screen clear", and draws nothing once clear', () => {
  const w = world({ fadeSeconds: 1 });
  w.msg('fade out'); w.step(1.5); w.msg('fade in'); w.step(2); // half way back
  assert.equal(w.paint().find((x) => x[0] === 'rect')![6], 0.5);
  w.step(3); assert.ok(w.sent.includes('screen clear')); assert.equal(w.paint().filter((x) => x[0] === 'rect').length, 0);
});
test('a fade in when the screen is already clear starts nothing visible', () => {
  const w = world(); w.msg('fade in'); w.step(0.2); assert.equal(w.paint().filter((x) => x[0] === 'rect').length, 0);
});
test('flash fades back and is gone', () => {
  const w = world({ flashColour: '#ff0000', flashSeconds: 1 });
  w.msg('screen flash'); w.game.time = 0.5;
  const r = w.paint().find((x) => x[0] === 'rect')!; assert.equal(r[5], '#ff0000'); assert.equal(r[6], 0.25);
  w.game.time = 1.2; assert.equal(w.paint().filter((x) => x[0] === 'rect').length, 0); assert.equal(w.self.vars._sfx.flash, null);
});
test('wipes: each side, and the iris', () => {
  const rect = (how: string) => { const w = world({ wipeHow: how, wipeSeconds: 1 }); w.msg('wipe'); w.game.time = 0.5; return w.paint().find((x) => x[0] === 'rect'); };
  assert.deepEqual(rect('left')!.slice(1, 5), [0, 0, 400, 400]);
  assert.deepEqual(rect('right')!.slice(1, 5), [400, 0, 400, 400]);
  assert.deepEqual(rect('up')!.slice(1, 5), [0, 0, 800, 200]);
  assert.deepEqual(rect('down')!.slice(1, 5), [0, 200, 800, 200]);
  const w = world({ wipeHow: 'iris', wipeSeconds: 1 }); w.msg('wipe'); w.game.time = 0.5;
  const c = w.paint(); assert.ok(c.some((x) => x[0] === 'arc') && c.some((x) => x[0] === 'fill' && x[1] === 'evenodd'));
});
test('unwipe reveals by the same wipe', () => {
  const w = world({ wipeHow: 'right', wipeSeconds: 1 });
  w.msg('wipe'); w.game.time = 2; w.msg('unwipe'); w.game.time = 2.5;
  assert.deepEqual(w.paint().find((x) => x[0] === 'rect')!.slice(1, 5), [400, 0, 400, 400]);
});
test('letterbox: bars slide in and out, game.vars.letterbox follows', () => {
  const w = world({ barsHeight: 10, barsSeconds: 1 });
  w.msg('bars in'); w.step(0.5);
  const bars = w.paint().filter((x) => x[0] === 'rect'); assert.deepEqual(bars.map((b) => [b[2], b[4]]), [[0, 20], [380, 20]]);
  assert.equal(w.game.vars.letterbox, 1);
  w.step(1); w.msg('bars out'); w.step(2.1); assert.equal(w.game.vars.letterbox, 0); assert.equal(w.paint().filter((x) => x[0] === 'rect').length, 0);
});
test('slow motion sets timeScale and puts it back; never touched when unused', () => {
  const w = world({ slowScale: 0.25, slowSeconds: 2 });
  w.step(1); assert.equal(w.game.vars.timeScale, undefined);
  w.msg('slow motion'); w.step(1.5); assert.equal(w.game.vars.timeScale, 0.25);
  w.step(4); assert.equal(w.game.vars.timeScale, 1);
  w.msg('slow motion'); w.step(4.5); w.msg('normal speed'); w.step(4.6); assert.equal(w.game.vars.timeScale, 1);
});
test('vignette: only under the share; reads name + Max; none without the var', () => {
  const w = world({ vignetteVar: 'hp', vignetteBelow: 50, vignettePulse: false, vignetteColour: '#f00' });
  const fills = () => w.paint().filter((x) => x[0] === 'fillRect').length;
  assert.equal(fills(), 0);
  w.game.vars.hp = 80; w.game.vars.hpMax = 100; assert.equal(fills(), 0);
  w.game.vars.hp = 10; assert.equal(fills(), 1);
  w.game.vars.hp = 60; assert.equal(fills(), 0);
});
test('camera shake is the game camera shake block, only with a strength', () => {
  const ev = screenFx.events(defaults() as never, {} as never).find((e) => e.param === 'screen shake')!;
  assert.equal(ev.actions[0].block, 'cameraShake');
  assert.ok(!screenFx.events({ ...defaults(), shakeStrength: 0 } as never, {} as never).some((e) => e.param === 'screen shake'));
});
test('several messages per effect; blank turns an effect off', () => {
  const evs = screenFx.events({ ...defaults(), fadeOutMsg: 'fade out, black out', flashMsg: '' } as never, {} as never);
  assert.ok(evs.some((e) => e.param === 'black out')); assert.ok(!evs.some((e) => e.param === 'screen flash'));
});

console.log(failures.length ? failures.join('\n') : `✔ ${passed} screenFx tests passed`);
if (failures.length) process.exit(1);
