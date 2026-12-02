// scripts/test-kick-touch.mts
// ------------------------------------------------------------
// ✋ Her hand to her baby's kick (src/ccbsLive/kickTouch.ts):   npx tsx scripts/test-kick-touch.mts
//  • the timeline, as Galaxy Defenders has it: she notices, reaches 3-7 s later, rests 3-7 s, sometimes looks down
//    (1 s down, 0.5 s held, 1 s up) and lets go as she looks back up; then 1.5 s before another kick calls a hand;
//  • by her mood: relaxed every kick, balanced half, busy 30 %; never a look while she runs; Hand to the kick off
//    lets go;
//  • on a real skeleton (the builder's own bind, scripts/fixtures/ccbs-humanBind.json, its test fixture copied as
//    data) and a belly laid in front of her: her belly measured as an egg; her PALM'S MIDDLE lands on the spot (half a
//    palm off her skin), her palm facing her belly, over her standing pose; her head turned down toward it;
//  • the mix: a joint's turn its own at 0, the touch's at 1.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import * as THREE from 'three';
import bindFile from './fixtures/ccbs-humanBind.json' with { type: 'json' };
import { KickTouch, KICK_TOUCH, mixTurns } from '../src/ccbsLive/kickTouch.ts';
import { measureHuman } from '../src/vendor/ccbs/humanSkeleton.ts';
import { poseHuman } from '../src/vendor/ccbs/humanPose.ts';
import type { BindJoint, JointTurn } from '../src/vendor/ccbs/humanRig.ts';
import { bodyFrame, poseChain, qRotate } from '../ccbs/src/actor/bodyAngles.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

const bind = (bindFile as unknown as { sarah: BindJoint[] }).sarah;
const measure = measureHuman(bind);
const j = measure.joints;
// her bind's units to a rest frame in metres, her lowest joint just off the floor (1.2 m a unit: this skeleton's crown
// stands 1.6 m up, her shoulders 1.34 m -- the builder's body's are 1.37)
const M = 1.2;
const lowest = Math.min(...bind.map((b) => b.y));
const toRest = new THREE.Matrix4().makeTranslation(0, -lowest * M + 0.03, 0).multiply(new THREE.Matrix4().makeScale(M, M, M));
const rest = (i: number) => new THREE.Vector3(bind[i].x, bind[i].y, bind[i].z).applyMatrix4(toRest);

/** A belly laid in front of her spine (an egg's front half in her rest frame), carried by her spine. */
function belly(t: KickTouch) {
  const c = rest(j.spine), back = rest(j.spine).z;
  const centre = new THREE.Vector3(c.x, (rest(j.hipL).y + rest(j.chest).y) / 2, back), r = new THREE.Vector3(0.17, 0.18, 0.28);
  const pts: number[] = [], idx: number[] = [], wts: number[] = [];
  const toBind = toRest.clone().invert(), p = new THREE.Vector3();
  for (let a = -1.5; a <= 1.5; a += 0.05) for (let u = -1.4; u <= 1.4; u += 0.05) {
    p.set(Math.sin(a) * Math.cos(u) * r.x, Math.sin(u) * r.y, Math.cos(a) * Math.cos(u) * r.z).add(centre).applyMatrix4(toBind);
    pts.push(p.x, p.y, p.z); idx.push(j.spine, 0, 0, 0); wts.push(1, 0, 0, 0);
  }
  t.shape(new THREE.BufferAttribute(new Float32Array(pts), 3), new THREE.BufferAttribute(new Uint16Array(idx), 4), new THREE.BufferAttribute(new Float32Array(wts), 4));
  return { centre, r };
}

/** Math.random as a list of numbers, for one call. */
function withRandom<T>(seq: number[], fn: () => T): T {
  const was = Math.random;
  let k = 0;
  Math.random = () => seq[k++ % seq.length];
  try { return fn(); } finally { Math.random = was; }
}
const kickAt = (t: KickTouch, round: number, up: number) => {
  const at = new THREE.Vector3(), out = new THREE.Vector3();
  (t as unknown as { onBelly(r: number, u: number, s: THREE.Vector3, o: THREE.Vector3): void }).onBelly(round, up, at, out);
  return { at, out };
};
type Peek = { phase: string; armT: number; lookT: number; hands: { side: string; spot: THREE.Vector3; out: THREE.Vector3 }[] };
const peek = (t: KickTouch) => t as unknown as Peek;

/** Its phases over time, a tenth of a second a step, a kick at the first. */
function timeline(t: KickTouch, mood: 'relaxed' | 'balanced' | 'busy', lookOK = true, react = true, steps = 300) {
  const kick = kickAt(t, 0.5, 0.1);
  const log: [number, string][] = [];
  let last = '';
  for (let i = 0; i < steps; i++) {
    t.step(0.1, i === 0 ? kick : null, mood, react, lookOK);
    const s = `${peek(t).phase}${t.looking ? '+look' : ''}`;
    if (s !== last) { log.push([Math.round(i) / 10, s]); last = s; }
  }
  return log;
}

await test('her belly is measured from her skin as an egg', () => {
  const t = new KickTouch(measure, bind, toRest);
  const { centre, r } = belly(t);
  const { egg } = t.measured();
  assert.ok(egg, 'an egg');
  assert.ok(Math.abs(egg!.cz + egg!.rz - (centre.z + r.z)) < 0.02, `its front where her belly's is (${(egg!.cz + egg!.rz).toFixed(3)} / ${(centre.z + r.z).toFixed(3)})`);
  assert.ok(Math.abs(egg!.cy - centre.y) < 0.03, `its middle at her belly's height (${egg!.cy.toFixed(3)} / ${centre.y.toFixed(3)})`);
});

await test('the timeline: notices, reaches 3-7 s later, rests, looks down and lets go as she looks back up', () => {
  const t = new KickTouch(measure, bind, toRest);
  belly(t);
  // (reach: yes; wait 0.5 of 3-7 = 5 s; side; both: no; look: yes; rest and look's start at their middles)
  const log = withRandom([0, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5], () => timeline(t, 'relaxed'));
  const at = (s: string) => log.find(([, p]) => p === s)?.[0];
  assert.deepEqual(log.map(([, p]) => p), ['wait', 'reach', 'rest', 'rest+look', 'letgo+look', 'idle+look', 'idle'], JSON.stringify(log));
  assert.ok(Math.abs(at('reach')! - 5) < 0.25, `reaches after 5 s (${at('reach')})`);
  assert.ok(Math.abs(at('rest')! - at('reach')! - KICK_TOUCH.reachSeconds) < 0.25, 'its way there');
  assert.ok(Math.abs(at('rest+look')! - at('rest')! - 2.5) < 0.25, 'looks 2.5 s after it lands');
  assert.ok(Math.abs(at('letgo+look')! - at('rest+look')! - (KICK_TOUCH.lookDown + KICK_TOUCH.lookHold)) < 0.25, 'lets go as her look comes back up');
});

await test('by her mood: busy reaches 3 kicks in 10, balanced half, relaxed every one', () => {
  for (const [mood, roll, reaches] of [['busy', 0.35, false], ['busy', 0.25, true], ['balanced', 0.55, false], ['balanced', 0.45, true], ['relaxed', 0.99, true]] as const) {
    const t = new KickTouch(measure, bind, toRest);
    belly(t);
    const log = withRandom([roll, 0.5, 0.5, 0.9, 0.5, 0.5], () => timeline(t, mood, true, true, 20));
    assert.equal(log[0][1] === 'wait', reaches, `${mood} at ${roll}: ${JSON.stringify(log)}`);
  }
});

await test('running she never looks; Hand to the kick off lets go', () => {
  const t = new KickTouch(measure, bind, toRest);
  belly(t);
  const log = withRandom([0, 0.5, 0.5, 0.9, 0.1, 0.5, 0.5], () => timeline(t, 'busy', false));
  assert.ok(!log.some(([, p]) => p.includes('look')), JSON.stringify(log));
  assert.ok(log.some(([, p]) => p === 'rest'), 'her hand still goes');
  const u = new KickTouch(measure, bind, toRest);
  belly(u);
  withRandom([0, 0.5, 0.5, 0.9, 0.5], () => { for (let i = 0; i < 65; i++) u.step(0.1, i === 0 ? kickAt(u, 0.5, 0.1) : null, 'relaxed', true, true); });
  assert.equal(peek(u).phase, 'rest');
  for (let i = 0; i < 12; i++) u.step(0.1, null, 'relaxed', false, true);
  assert.equal(peek(u).phase, 'idle');
  assert.equal(u.touching, 0);
});

await test('her palm lands on the spot, facing her belly, over her standing pose; her head down toward it', () => {
  const t = new KickTouch(measure, bind, toRest);
  const belly0 = belly(t);
  const F = bodyFrame(measure, bind);
  const base = poseHuman(measure, bind, { stance: 'stand', phase: 0, seconds: 1.3, lean: 0 }, []);
  const bends: number[] = [], thumbs: number[] = [];
  for (const [round, up, side] of [[0.5, 0.1, 'L'], [-0.6, -0.3, 'R'], [-0.9, -0.45, 'R'], [1.1, 0.3, 'L'], [-0.2, 0.45, 'R']] as const) {
    const p = peek(t);
    const k = kickAt(t, round, up);
    withRandom([0.9, 0.9], () => {
      (t as unknown as { kickAt: THREE.Vector3 }).kickAt.copy(k.at);
      (t as unknown as { choose(): boolean }).choose();
    });
    p.armT = 1; p.lookT = KICK_TOUCH.lookDown;   // (her look at its lowest)
    assert.equal(p.hands[0].side, side, `the hand on the kick's side (${round})`);
    const turns = t.pose(base) as JointTurn[];
    const { acc, pos } = poseChain(bind, turns);
    const { acc: acc0, pos: pos0 } = poseChain(bind, base);
    // where she wants it, as pose() works it out: the spot carried by her spine, half a palm out of her
    const h = p.hands[0], toBind = toRest.clone().invert();
    const s0 = h.spot.clone().applyMatrix4(toBind), o0 = h.out.clone().transformDirection(toBind);
    const B = bind[j.spine];
    const spot = (qRotate(acc0[j.spine], [s0.x - B.x, s0.y - B.y, s0.z - B.z]) as number[]).map((v, i) => v + pos0[j.spine][i]);
    const out = qRotate(acc0[j.spine], [o0.x, o0.y, o0.z]);
    const want = spot.map((v, i) => v + out[i] * (KICK_TOUCH.palmOff / M));
    const A = F.arm[h.side as 'L' | 'R'];
    const along = qRotate(acc[A.wrist], A.along), palm = qRotate(acc[A.wrist], A.palm);
    const got = pos[A.wrist].map((v, i) => v + along[i] * A.palmAt);
    const off = Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]) * M;
    assert.ok(off < 0.01, `her palm's middle ${(off * 100).toFixed(1)} cm from the spot (${round}, ${up})`);
    const facing = palm[0] * -out[0] + palm[1] * -out[1] + palm[2] * -out[2];
    assert.ok(facing > 0.85, `her palm faces her belly (${facing.toFixed(2)})`);
    // her wrist nearly straight: her hand carries on from her forearm (Joshua, 2026-12-02: "It should be straighter")
    const fore = pos[A.wrist].map((v, i) => v - pos[A.elbow][i]), fl = Math.hypot(...fore);
    const bend = (Math.acos(Math.min(1, (fore[0] * along[0] + fore[1] * along[1] + fore[2] * along[2]) / fl)) * 180) / Math.PI;
    bends.push(Math.round(bend));
    // her thumb off her belly (Joshua, 2026-12-02: "her thumb is in her belly"): its tip outside the belly laid in front of her
    const tipJ = A.fingers[0][A.fingers[0].length - 1];
    const tip = new THREE.Vector3(...pos[tipJ]).applyMatrix4(toRest), e = belly0;
    const inside = Math.hypot((tip.x - e.centre.x) / e.r.x, (tip.y - e.centre.y) / e.r.y, (tip.z - e.centre.z) / e.r.z);
    thumbs.push(+inside.toFixed(2));
    assert.ok(inside > 1, `her thumb's tip inside her belly (${inside.toFixed(2)} of the way out) at (${round}, ${up})`);
    assert.ok(bend < 25, `her wrist bent ${bend.toFixed(0)} degrees (${round}, ${up})`);
    // her head: turned down (its forward lower than standing)
    const fwd0 = qRotate(acc0[j.head], F.fwd), fwd1 = qRotate(acc[j.head], F.fwd);
    const up0 = fwd0[0] * F.up[0] + fwd0[1] * F.up[1] + fwd0[2] * F.up[2], up1 = fwd1[0] * F.up[0] + fwd1[1] * F.up[1] + fwd1[2] * F.up[2];
    assert.ok(up1 < up0 - 0.2, `her head down toward it (${up0.toFixed(2)} → ${up1.toFixed(2)})`);
  }
  console.log(`   her wrist's bend at five spots: ${bends.join(', ')} degrees; her thumb's tip ${thumbs.join(', ')} of the way out of her belly`);
});

await test('the mix: a joint its own turn at 0, the touch\'s at 1; one the base leaves out is added', () => {
  const base: JointTurn[] = [{ joint: 3, ax: 0, ay: 1, az: 0, radians: 0.4 }];
  const touch: JointTurn[] = [{ joint: 3, ax: 1, ay: 0, az: 0, radians: 0.8 }, { joint: 7, ax: 0, ay: 0, az: 1, radians: 0.5 }];
  const at0 = mixTurns(base, touch, new Map([[3, 0], [7, 0]]), []);
  assert.ok(Math.abs(at0[0].radians - 0.4) < 1e-6 && Math.abs(at0[0].ay - 1) < 1e-6);
  const at1 = mixTurns(base, touch, new Map([[3, 1], [7, 1]]), []);
  assert.ok(Math.abs(at1[0].radians - 0.8) < 1e-6 && Math.abs(at1[0].ax - 1) < 1e-6);
  assert.equal(at1.length, 2);
  assert.ok(Math.abs(at1[1].radians - 0.5) < 1e-6 && at1[1].joint === 7);
  assert.ok(Math.abs(mixTurns(base, touch, new Map(), [])[0].radians - 0.4) < 1e-9, 'a joint not in the mix is its own');
});

if (failures.length) { console.log(failures.join('\n\n')); console.log(`\n✋ kick touch: ${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`✋ kick touch: all ${passed} tests passed`);
