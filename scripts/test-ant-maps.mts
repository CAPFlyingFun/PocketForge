// scripts/test-ant-maps.mts
// ------------------------------------------------------------
// 🐜 Tests for scripts/antMaps.mts (Ant Scout's maps as a PocketForge project):  npx tsx scripts/test-ant-maps.mts
//  1. four rooms (Backyard, Park, House, Underground), every placed copy's node there, names unique;
//  2. every event, block and behaviour known, no setting left as {placeholder};
//  3. every door goes to a room that exists and a spawn mat that exists in THAT room; every mat reachable;
//  4. the checker (src/checker) finds no error; the project upgrades and survives a JSON round trip;
//  5. the written JSON (src/templates-data/ant-scout.json) is the same project, when it has been written;
//  6. it PLAYS 300 frames in runtime.ts's own Game with no error logged.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Project } from '../src/types.ts';
import { BLOCK_MAP, EVENT_MAP } from '../src/blocks.ts';
import { BEHAVIOUR_MAP, usesOf } from '../src/behaviours/index.ts';
import { roomsOf } from '../src/rooms.ts';
import { checkProject } from '../src/checker/index.ts';
import { upgradeProject } from '../src/projectFormat.ts';
import { antScout, readNumbers } from './antMaps.mts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(() => { passed++; }, (err) => { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); });
}
const ANT = existsSync('/tmp/ws/ant/js/core/config.js') ? '/tmp/ws/ant' : undefined;
const p: Project = antScout(ANT);

await test('numbers are read from config.js when it is there', () => {
  const n = readNumbers(ANT);
  assert.ok(n.CELL > 0 && n.COLS > 0 && n.ROWS > 0);
  if (ANT) { assert.equal(n.hungerDrain, 0.35); assert.equal(n.yard.food[0], 14); assert.equal(n.park.water[0], 10); assert.equal(n.zapDmg, 18); assert.equal(n.trapDmg, 45); }
});
await test('four rooms, one per Ant Scout map', () => {
  assert.deepEqual(roomsOf(p).map((r) => r.name), ['Backyard', 'Park', 'House', 'Underground']);
});
await test('every copy has its node; names unique; the ant is placed once', () => {
  const ids = new Set(p.objects.map((o) => o.id));
  for (const r of roomsOf(p)) for (const c of r.scene) assert.ok(ids.has(c.objectId), `${r.name}: ${c.objectId}`);
  const names = p.objects.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.equal(roomsOf(p).flatMap((r) => r.scene).filter((c) => c.objectId === 'ant').length, 1);
  assert.ok(p.objects.find((o) => o.id === 'ant')!.playable);
});
await test('every event, block and behaviour is known and filled', () => {
  for (const o of p.objects) {
    for (const e of o.events) { assert.ok(EVENT_MAP[e.type], `${o.name}: event ${e.type}`); for (const a of e.actions) assert.ok(BLOCK_MAP[a.block], `${o.name}: block ${a.block}`); }
    for (const u of usesOf(o)) { assert.ok(BEHAVIOUR_MAP[u.id], `${o.name}: behaviour ${u.id}`); for (const v of Object.values(u.settings ?? {})) assert.ok(!/\{[A-Za-z_]\w*\}/.test(String(v)), `${o.name}: ${v}`); }
  }
});
await test('doors lead to rooms and mats that exist', () => {
  const rooms = roomsOf(p), byName = new Map(rooms.map((r) => [r.name, r]));
  const objOf = new Map(p.objects.map((o) => [o.id, o]));
  const matsIn = (r: typeof rooms[number]) => new Set(r.scene.map((c) => usesOf(objOf.get(c.objectId)!).find((u) => u.id === 'interactable' && u.settings.here)?.settings.here as string | undefined).filter(Boolean));
  let doors = 0;
  for (const r of rooms) for (const c of r.scene) {
    const u = usesOf(objOf.get(c.objectId)!).find((x) => x.id === 'interactable' && x.settings.kind === 'door');
    if (!u) continue; doors++;
    const to = byName.get(String(u.settings.room)); assert.ok(to, `${r.name}: door to ${u.settings.room}`);
    assert.ok(matsIn(to!).has(String(u.settings.spawn)), `${to!.name} has no mat "${u.settings.spawn}"`);
  }
  assert.ok(doors >= 6, `${doors} doors`);
});
await test('the checker finds no error; upgrade and a JSON round trip hold', () => {
  const errors = checkProject(structuredClone(p)).filter((i) => i.level === 'error');
  assert.deepEqual(errors.map((i) => i.text), []);
  const q = JSON.parse(JSON.stringify(p)) as Project; upgradeProject(q);
  assert.equal(roomsOf(q).length, 4);
});
await test('the written JSON is this project', () => {
  const f = new URL('../src/templates-data/ant-scout.json', import.meta.url);
  if (!existsSync(f)) return;
  const j = JSON.parse(readFileSync(f, 'utf8')) as Project;
  assert.equal(j.name, 'Ant Scout'); assert.equal(roomsOf(j).length, 4);
  assert.equal(JSON.stringify(j.objects.map((o) => o.id)), JSON.stringify(p.objects.map((o) => o.id)));
});
await test('it plays 300 frames with no error', async () => {
  const stub: any = new Proxy(function () {}, { get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; }, apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; } });
  const store = new Map<string, string>(); const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; }; g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn; console.warn = () => {};
  let real: any; try { real = await import('../src/runtime.ts'); } finally { console.warn = warn; }
  const project = structuredClone(p); project.name = `ant maps ${Math.random()}`; project.settings.silentSound = false;
  const errors: string[] = [];
  const game: any = new real.Game(project, stub, { onLog: (m: string, k: string) => { if (k === 'error') errors.push(m); } });
  for (let i = 0; i < 300; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); }
  assert.deepEqual(errors, []);
  assert.ok(game.all('Ant').length >= 1, 'the ant is there');
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`✓ ${passed} passed`);
