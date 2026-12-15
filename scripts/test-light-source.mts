// scripts/test-light-source.mts -- 🔦 lightSource, without a browser:  npx tsx scripts/test-light-source.mts
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import { lightSource, rgbOf } from '../src/behaviours/lightSource.ts';
import type { Settings } from '../src/behaviours/types.ts';

let passed = 0;
const test = (name: string, fn: () => void) => { try { fn(); passed++; } catch (e) { console.error('✖ ' + name + '\n  ' + (e as Error).message); process.exitCode = 1; } };
const defaults = (): Settings => Object.fromEntries(lightSource.settings.map((d) => [d.key, d.default]));
const compile = (s: Settings) => {
  const ev = lightSource.events(s, {} as never)[0];
  const body = `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(ev)}\n}`;
  return { ev, fn: new Function('self', 'game', 'other', body) as (a: unknown, b: unknown, c: unknown) => void };
};
/** A canvas stand-in that records what's drawn. */
const fakeCtx = () => {
  const log: { op: string; v?: unknown }[] = [];
  const ctx: any = {
    save: () => log.push({ op: 'save' }), restore: () => log.push({ op: 'restore' }),
    createRadialGradient: (...a: number[]) => { const stops: [number, string][] = []; log.push({ op: 'grad', v: { a, stops } }); return { addColorStop: (o: number, c: string) => stops.push([o, c]) }; },
    fillRect: (...a: number[]) => log.push({ op: 'fillRect', v: a }),
    set globalCompositeOperation(v: string) { log.push({ op: 'comp', v }); },
  };
  return { ctx, log };
};
const game = (over: Record<string, unknown>, ctx: unknown) => ({
  time: 3, viewW: 800, viewH: 600, names: {}, vars: {}, draw: { ctx }, camera: { x: 0, y: 0, zoom: 1 },
  dayNight: { enabled: true, tint: () => ({ darkness: 0.8 }) }, ...over,
});
const self = () => ({ x: 380, y: 280, w: 40, h: 40, vars: {} as Record<string, any> });

test('group, event type and defaults compile', () => {
  assert.equal(lightSource.group, '✨ Looks & effects');
  const { ev } = compile(defaults());
  assert.equal(ev.type, 'drawGui'); // after the overlay (runtime: dayNight.draw, then drawGui)
});
test('every choice and edge compiles', () => {
  for (const o of [{}, { flicker: 0 }, { onlyNight: false }, { radius: 0 }, { radius: 99999 }, { colour: '#abc' }, { colour: 'nope' }, { strength: 0 }, { offsetY: -50 }])
    compile({ ...defaults(), ...o });
});
test('colour parsing', () => {
  assert.deepEqual(rgbOf({ colour: '#ff8000' }), [255, 128, 0]);
  assert.deepEqual(rgbOf({ colour: '#f80' }), [255, 136, 0]);
  assert.deepEqual(rgbOf({ colour: 'garbage' }), [255, 210, 122]);
});
test('at night: additive radial glow centred on the object, radius scaled by zoom', () => {
  const { ctx, log } = fakeCtx(); const { fn } = compile({ ...defaults(), flicker: 0 });
  fn(self(), game({ camera: { x: 100, y: 0, zoom: 2 } }, ctx), null);
  const g = log.find((l) => l.op === 'grad')!.v as any;
  assert.deepEqual(g.a.slice(0, 2), [(400 - 100) * 2, 300 * 2]);
  assert.equal(g.a[5], 240);
  assert.ok(log.some((l) => l.op === 'comp' && l.v === 'lighter'));
  assert.equal(g.stops.length, 3);
  assert.ok(g.stops[2][1].endsWith(',0)'));
  assert.ok(log.some((l) => l.op === 'fillRect'));
});
test('stronger the darker it is; none when "only at night" and it is day', () => {
  const alpha = (dark: number) => { const { ctx, log } = fakeCtx(); compile({ ...defaults(), flicker: 0 }).fn(self(), game({ dayNight: { enabled: true, tint: () => ({ darkness: dark }) } }, ctx), null); const g = log.find((l) => l.op === 'grad'); return g ? Number((g.v as any).stops[0][1].split(',')[3].replace(')', '')) : 0; };
  assert.ok(alpha(0.9) > alpha(0.3));
  assert.equal(alpha(0), 0);
});
test('not only at night: a faint glow by day', () => {
  const { ctx, log } = fakeCtx(); compile({ ...defaults(), flicker: 0, onlyNight: false }).fn(self(), game({ dayNight: { enabled: true, tint: () => ({ darkness: 0 }) } }, ctx), null);
  assert.ok(log.some((l) => l.op === 'grad'));
});
test('no day & night clock: reads the isNight variable', () => {
  const night = fakeCtx(), day = fakeCtx(); const { fn } = compile(defaults());
  fn(self(), game({ dayNight: { enabled: false }, vars: { isNight: 1 } }, night.ctx), null);
  fn(self(), game({ dayNight: { enabled: false }, vars: { isNight: 0 } }, day.ctx), null);
  assert.ok(night.log.some((l) => l.op === 'grad'));
  assert.ok(!day.log.some((l) => l.op === 'grad'));
});
test('flicker varies the light over time; steady does not; copies are out of step', () => {
  const a = (t: number, flicker: number, s = self()) => { const { ctx, log } = fakeCtx(); compile({ ...defaults(), flicker }).fn(s, game({ time: t }, ctx), null); return (log.find((l) => l.op === 'grad')!.v as any).stops[0][1] as string; };
  const s1 = self(); assert.notEqual(a(1, 50, s1), a(1.3, 50, s1));
  const s2 = self(); assert.equal(a(1, 0, s2), a(1.3, 0, s2));
  assert.ok(s1.vars._light && typeof s1.vars._light.at === 'number');
});
test('off screen: nothing drawn', () => {
  const { ctx, log } = fakeCtx(); compile(defaults()).fn({ ...self(), x: 5000 }, game({}, ctx), null);
  assert.ok(!log.some((l) => l.op === 'grad'));
});
test('warn and summary', () => {
  assert.ok(lightSource.warn!({ ...defaults(), strength: 0 }, {} as never));
  assert.equal(lightSource.warn!(defaults(), {} as never), null);
  assert.match(lightSource.summary!(defaults()), /only at night/);
});
console.log(process.exitCode ? 'FAILED' : `✔ ${passed} light source tests passed`);
