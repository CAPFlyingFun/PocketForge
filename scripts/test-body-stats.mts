// scripts/test-body-stats.mts
// ------------------------------------------------------------
// 🩺 Tests for the body stats (Galaxy Defenders' human body as numbers), without a browser:
//   npx tsx scripts/test-body-stats.mts
//
//  1. GDM'S OWN NUMBERS: a woman at the starting fitness, moved at GDM's sprint, run and jog speeds, empties her
//     stamina when GDM's simulations say (sim_physiology.ts: sprint 41 s, run 2:01, jog 7:56 with the body clock at
//     6x), her breathing reaches GDM's top (50, 38, 30) and her heart about GDM's; a man's breathing moves more air.
//  2. ITS SPEED is how far its copy really moves in metres (its box as tall as the person); a jump is not a sprint.
//  3. FEEDING IT: eating fills her food as it digests, water drains by the body clock, her bladder fills and the
//     bathroom empties it, a night's sleep gives her energy back, a hurt frightens her, pregnancy raises her heart.
//  4. THE BEHAVIOUR: its code compiles and sets the body up (a man's, fitness), and steps it; the blocks write the
//     code they say; a UI text is offered {Player.vitals.heart}.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { BodyStats, type BodySubject, type SavedBody } from '../src/body/bodyStats.ts';
import { BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting } from '../src/behaviours/index.ts';
import { BLOCKS, eventToCode } from '../src/blocks.ts';
import { textValues } from '../src/textValues.ts';
import type { ObjectDef, Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(group: string, name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${group}: ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}
const near = (got: number, want: number, within: number, what: string) =>
  assert.ok(Math.abs(got - want) <= within, `${what}: ${got} (want ${want} ± ${within})`);

/** A stand-in copy: 168 px tall (1 px a cm for a woman of 1.68 m), moved by hand. */
function subject(over: Partial<{ male: boolean; belly: number; pregnant: boolean; saved: SavedBody | null }> = {}) {
  const s = { cx: 0, cy: 0, z: 0, h: 168, male: false, belly: 0, pregnant: false, saved: null as SavedBody | null, dt: 1 / 60, ...over };
  return s as BodySubject & typeof s;
}
/** Move it at `ms` metres a second for `seconds`, stepping its stats each frame; stops early when `until` says. */
function run(b: BodyStats, s: ReturnType<typeof subject>, ms: number, seconds: number, dt = 1 / 30, until?: () => boolean): number {
  s.dt = dt;
  const pxPerM = s.h / b.tall;
  for (let t = 0; t < seconds; t += dt) {
    s.cx += ms * dt * pxPerM;
    b.step(dt);
    if (until?.()) return t + dt;
  }
  return seconds;
}

// ------------------------------------------------------------
// 1. GDM's own numbers
// ------------------------------------------------------------
const SPRINT = 6.05, RUN = 4.18, JOG = 2.64, WALK = 1.1;
test('1 sprint', 'a woman sprinting from rest empties her stamina at about 41 s, breathing 50 and her heart about 176', () => {
  const s = subject(), b = new BodyStats(s);
  b.configure({});
  const t = run(b, s, SPRINT, 120, 1 / 60, () => b.reading.stamina <= 0.001);
  near(t, 41, 2.5, 'seconds to empty');
  near(b.breathing, 50, 1, 'breaths a minute at empty');
  near(b.heart, 176, 5, 'heart at empty');
  near(b.speed, 13.5, 0.2, 'mph');
  assert.equal(b.stamina, 0);
});
test('1 run', 'running empties her at about 2:01, breathing 38', () => {
  const s = subject(), b = new BodyStats(s);
  const t = run(b, s, RUN, 400, 1 / 30, () => b.reading.stamina <= 0.001);
  near(t, 121, 5, 'seconds to empty');
  near(b.breathing, 38, 1, 'breaths a minute at empty');
});
test('1 jog', 'jogging empties her at about 7:56 (the body clock at 6x), breathing 30', () => {
  const s = subject(), b = new BodyStats(s);
  const t = run(b, s, JOG, 900, 1 / 20, () => b.reading.stamina <= 0.001);
  near(t, 476, 20, 'seconds to empty');
  near(b.breathing, 30, 1, 'breaths a minute at empty');
});
test('1 walk', 'walking refills her after a sprint; from rest she walks breathing about 19 (GDM)', () => {
  const s = subject(), b = new BodyStats(s);
  run(b, s, SPRINT, 20, 1 / 60);
  const spent = b.stamina;
  run(b, s, WALK, 30, 1 / 30);
  assert.ok(b.stamina > spent, `${b.stamina} > ${spent}`);
  const s2 = subject(), w = new BodyStats(s2);
  run(w, s2, WALK, 60, 1 / 30);
  near(w.breathing, 19, 1, 'breaths a minute walking');
});
test('1 man', 'a man sprinting: the same stamina, the same top breathing, bigger breaths', () => {
  const sf = subject(), f = new BodyStats(sf);
  const sm = subject({ male: true }), m = new BodyStats(sm);
  assert.equal(m.male, true);
  near(m.tall, 1.78, 0.001, 'his height');
  const tf = run(f, sf, SPRINT, 120, 1 / 60, () => f.reading.stamina <= 0.001);
  const tm = run(m, sm, SPRINT, 120, 1 / 60, () => m.reading.stamina <= 0.001);
  near(tm, tf, 1, 'seconds to empty');
  near(m.breathing, 50, 1, 'his breaths a minute at empty');
  assert.ok(m.reading.breathLitres > f.reading.breathLitres * 1.2, `his breath ${m.reading.breathLitres} L against hers ${f.reading.breathLitres}`);
});
test('1 fitness', 'fitter lasts longer (fitness 60: about 59 s)', () => {
  const s = subject(), b = new BodyStats(s);
  b.fitness = 60;
  assert.equal(b.fitness, 60);
  const t = run(b, s, SPRINT, 200, 1 / 60, () => b.reading.stamina <= 0.001);
  near(t, 59, 4, 'seconds to empty');
});
test('1 at rest', 'standing: about 70 beats and 14 breaths a woman, 65 and 14 a man', () => {
  const sf = subject(), f = new BodyStats(sf); run(f, sf, 0, 10);
  const sm = subject({ male: true }), m = new BodyStats(sm); run(m, sm, 0, 10);
  near(f.heart, 70, 3, 'her heart'); near(f.breathing, 14, 1, 'her breathing');
  near(m.heart, 65, 3, 'his heart'); near(m.breathing, 14, 1, 'his breathing');
  near(f.temperature, 98.6, 0.5, '°F');
  near(f.temperatureC, 37, 0.3, '°C');
});

// ------------------------------------------------------------
// 2. Its speed
// ------------------------------------------------------------
test('2 speed', 'its speed is how far its copy moves in metres (a box twice as tall: the same speed takes twice the pixels)', () => {
  const s = subject({}), b = new BodyStats(s);
  s.h = 336; // (2 px a cm)
  run(b, s, 2, 3);
  near(b.speedMetres, 2, 0.02, 'm/s');
  near(b.speedKmh, 7.2, 0.1, 'km/h');
});
test('2 jump', 'a jump to a new place (a room change, a respawn) is not a sprint', () => {
  const s = subject(), b = new BodyStats(s);
  run(b, s, 0, 2);
  s.cx += 5000; b.step(1 / 60);
  run(b, s, 0, 0.5);
  assert.ok(b.speedMetres < 0.01, String(b.speedMetres));
  assert.ok(b.stamina >= 99, String(b.stamina));
});

// ------------------------------------------------------------
// 3. Feeding it
// ------------------------------------------------------------
test('3 eat', 'eating fills her food as it digests (by the body clock)', () => {
  const s = subject(), b = new BodyStats(s);
  b.setFood(20);
  near(b.food, 20, 1, 'food set');
  b.eat(700);
  assert.ok(b.food > 60, `a full meal: ${b.food}`);
});
test('3 water', 'water drains by the body clock, and drinking brings it back', () => {
  const s = subject(), b = new BodyStats(s);
  const before = b.water;
  b.sleep(6, false); // (six game hours awake and still)
  assert.ok(b.water < before, `${b.water} < ${before}`);
  const dry = b.water;
  b.drink(500);
  assert.ok(b.water > dry, `${b.water} > ${dry}`);
});
test('3 bathroom', 'her bladder fills; the bathroom empties it', () => {
  const s = subject(), b = new BodyStats(s);
  b.setBladder(520);
  run(b, s, 0, 0.1);
  assert.ok(b.bathroom >= 85, String(b.bathroom));
  assert.equal(b.bathroomUrge, 2);
  const seconds = b.relieve();
  assert.ok(seconds === 5 || seconds === 12, String(seconds));
  assert.ok(b.bathroom < 20, String(b.bathroom));
});
test('3 sleep', 'a night\'s sleep gives her energy back', () => {
  const s = subject(), b = new BodyStats(s);
  b.setEnergy(20);
  near(b.energy, 20, 1, 'tired');
  b.sleep(8);
  assert.ok(b.energy > 90, String(b.energy));
});
test('3 hurt', 'a hurt takes her health down and frightens her; healing brings it back', () => {
  const s = subject(), b = new BodyStats(s);
  b.hurt(30);
  near(b.health, 70, 0.5, 'health');
  assert.ok(b.fear > 0 && b.adrenaline > 0, `${b.fear} ${b.adrenaline}`);
  b.heal(10);
  near(b.health, 80, 0.5, 'health');
});
test('3 threat', 'danger raises her fear and her heart, and it fades after', () => {
  const s = subject(), b = new BodyStats(s);
  run(b, s, 0, 5);
  const calm = b.heart;
  b.threat = 1;
  run(b, s, 0, 10);
  assert.ok(b.fear > 50, String(b.fear));
  assert.ok(b.heart > calm + 5, `${b.heart} > ${calm}`);
  b.threat = 0;
  run(b, s, 0, 90);
  assert.ok(b.fear < 40, String(b.fear));
});
test('3 pregnant', 'pregnant at a big belly: a later week, and her resting heart higher', () => {
  const sn = subject(), n = new BodyStats(sn); run(n, sn, 0, 10);
  const sp = subject({ pregnant: true, belly: 150 }), p = new BodyStats(sp); run(p, sp, 0, 10);
  assert.ok(p.weeks >= 38, `week ${p.weeks}`);
  assert.equal(n.weeks, 0);
  assert.ok(p.heart > n.heart + 5, `${p.heart} > ${n.heart}`);
  p.configure({ pregnancy: 'off' }); run(p, sp, 0, 1);
  assert.equal(p.weeks, 0);
});
test('3 own lungs', 'a saved character\'s own lungs and heart are used', () => {
  const s = subject({ saved: { model: 'v2-body', heart: { restPerMinute: 55 } } }), b = new BodyStats(s);
  run(b, s, 0, 10);
  near(b.heart, 55, 3, 'her own resting heart');
});
test('3 sex setting', 'its setting overrides its model', () => {
  const s = subject(), b = new BodyStats(s);
  b.configure({ sex: 'male', age: 40 });
  assert.equal(b.male, true);
  b.configure({ sex: 'auto' });
  assert.equal(b.male, false);
});

// ------------------------------------------------------------
// 4. The behaviour, the blocks, UI text
// ------------------------------------------------------------
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🧍', color: '#fff', w: 40, h: 168 }, events: [] } as ObjectDef);
const run1 = (codeText: string, self: unknown, game: unknown) => new Function('self', 'game', 'other', codeText)(self, game, null);
test('4 behaviour', 'its code sets the body up and steps it', () => {
  const obj = node('Player');
  const use = addBehaviour(obj, 'bodyStats')!;
  setSetting(use, 'sex', 'male'); setSetting(use, 'fitness', 60); setSetting(use, 'clock', 1);
  const evs = behaviourEvents(obj);
  const s = subject(), b = new BodyStats(s);
  const self = { vitals: b, vars: {} }, game = { dt: 1 / 60 };
  const create = evs.find((e) => e.type === 'create')!, frame = evs.find((e) => e.type === 'stepEnd')!;
  run1(eventToCode(create), self, game);
  assert.equal(b.male, true);
  assert.equal(b.fitness, 60);
  for (let i = 0; i < 60; i++) { s.cx += 4; run1(eventToCode(frame), self, game); }
  assert.ok(b.speedMetres > 1, String(b.speedMetres));
  assert.ok(BEHAVIOUR_MAP.bodyStats.summary!(use.settings).includes('a man'));
});
test('4 blocks', 'the 🩺 blocks write the code they say', () => {
  const codeOf = (id: string, args: Record<string, string>) => BLOCKS.find((d) => d.id === id)!.toCode(args);
  assert.equal(codeOf('bodyEat', { food: '700' }), 'self.vitals.eat(700);');
  assert.equal(codeOf('bodyDrink', { who: 'Mary' }), 'for (const o of game.all("Mary")) o.vitals.drink(250);');
  assert.equal(codeOf('bodyRelieve', {}), 'self.vitals.relieve();');
  assert.equal(codeOf('bodySleep', { hours: '8' }), 'self.vitals.sleep(8);');
  assert.equal(codeOf('bodyHurt', { how: 'heal', amount: '5' }), 'self.vitals.heal(5);');
  assert.equal(codeOf('bodyThreat', { amount: '1' }), 'self.vitals.threat = 1;');
});
test('4 UI text', 'a node with 🩺 Body stats offers {Player.vitals.heart}, {self.vitals.stamina}', () => {
  const p = node('Player'); addBehaviour(p, 'bodyStats');
  const project = { objects: [p, node('Rock')], rooms: [], vars: [] } as unknown as Project;
  const all = textValues(project).map((v) => v.insert);
  assert.ok(all.includes('Player.vitals.heart') && all.includes('Player.vitals.stamina'));
  assert.ok(!all.includes('Rock.vitals.heart'));
  assert.ok(textValues(project, p.id).some((v) => v.insert === 'self.vitals.stamina'));
});

console.log(`\n🩺 body stats: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
