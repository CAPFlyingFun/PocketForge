// scripts/test-progression.mts -- npx tsx scripts/test-progression.mts
import assert from 'node:assert/strict';
import { Progression, parseMilestones, xpForLevel, levelForXp, varName, type ProgressStorage } from '../src/progression.ts';

let n = 0;
const test = (name: string, f: () => void) => { f(); n++; console.log('ok -', name); };
const fake = (): ProgressStorage & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); } };
};
const MS = parseMilestones('5:Park map, 15:🎨 Skins, 30:House');

test('parseMilestones', () => {
  assert.deepEqual(MS.map((m) => [m.at, m.id, m.name, m.icon]), [[5, 'park-map', 'Park map', '🏆'], [15, 'skins', 'Skins', '🎨'], [30, 'house', 'House', '🏆']]);
  assert.deepEqual(parseMilestones('junk, 3:A, :B, x:y'), parseMilestones('3:A'));
  assert.equal(parseMilestones('').length, 0);
});

test('milestones unlock once, in order, with banners', () => {
  const p = new Progression({ key: 'wins', milestones: MS });
  assert.equal(p.add(4).length, 0);
  assert.equal(p.unlocked('park-map'), false);
  assert.equal(p.next(), 1);
  const got = p.add(20);                       // 24: park map (5) and skins (15)
  assert.deepEqual(got.map((m) => m.id), ['park-map', 'skins']);
  assert.equal(p.takeBanner(), '🎉 Unlocked: 🏆 Park map');
  assert.equal(p.takeBanner(), '🎉 Unlocked: 🎨 Skins');
  assert.equal(p.takeBanner(), undefined);
  assert.equal(p.add(1).length, 0);            // never again
  assert.equal(p.pendingBanners, 0);
  assert.equal(p.unlockedCount, 2);
  assert.equal(p.next(), 30 - 25);
  assert.equal(p.vars().progressWins, 25);
  assert.equal(p.vars().progressUnlockedCount, 2);
});

test('persistence round trip, no banners on load', () => {
  const st = fake();
  const a = new Progression({ key: 'wins', milestones: MS, storage: st });
  a.add(16);
  const b = new Progression({ key: 'wins', milestones: MS, storage: st });
  assert.equal(b.count, 16); assert.equal(b.unlocked('skins'), true);
  assert.equal(b.pendingBanners, 0);
  b.add(14);
  assert.equal(b.takeBanner(), '🎉 Unlocked: 🏆 House');
  b.reset();
  const c = new Progression({ key: 'wins', milestones: MS, storage: st });
  assert.equal(c.count, 0); assert.equal(c.unlockedCount, 0);
});

test('corrupted / throwing storage', () => {
  for (const bad of ['{nope', 'null', '[]', '"x"', '{"count":"abc","unlocked":7}', '{"count":-5,"xp":null}']) {
    const st = fake(); st.m.set('wins', bad);
    const p = new Progression({ key: 'wins', milestones: MS, storage: st });
    assert.ok(p.count >= 0 && Number.isFinite(p.xp), bad);
    p.add(5); assert.equal(p.unlocked('park-map'), true);
  }
  const boom: ProgressStorage = { get() { throw new Error('denied'); }, set() { throw new Error('full'); } };
  const p = new Progression({ key: 'wins', milestones: MS, storage: boom });
  assert.equal(p.count, 0);
  p.add(6); assert.equal(p.unlocked('park-map'), true); assert.equal(p.saveFailed, true);
  const none = new Progression({ milestones: MS });   // no storage at all
  none.add(5); assert.equal(none.unlockedCount, 1);
  p.add(NaN as any); p.add(Infinity as any); assert.ok(Number.isFinite(p.count));
});

test('milestone table changed between versions reconciles silently', () => {
  const st = fake();
  const a = new Progression({ key: 'wins', milestones: MS, storage: st });
  a.add(16);                                    // park-map + skins
  const v2 = parseMilestones('3:Tutorial, 5:Park map, 10:New skins, 100:Boss');
  const b = new Progression({ key: 'wins', milestones: v2, storage: st });
  assert.equal(b.pendingBanners, 0);
  assert.equal(b.unlocked('tutorial'), true);   // reached while 16: granted silently
  assert.equal(b.unlocked('new-skins'), true);
  assert.equal(b.unlocked('skins'), false);     // removed id dropped
  assert.equal(b.unlocked('boss'), false);
  assert.equal(b.next(), 84);
  // raising a threshold never re-locks
  const v3 = parseMilestones('50:Park map');
  const c = new Progression({ key: 'wins', milestones: v3, storage: st });
  assert.equal(c.unlocked('park-map'), true);
  b.setMilestones(parseMilestones('1:Only'));
  assert.equal(b.pendingBanners, 0); assert.equal(b.unlockedCount, 1);
});

test('level curve', () => {
  const curve = { base: 10, growth: 2 };       // steps 10, 20, 40
  assert.equal(xpForLevel(1, curve), 0); assert.equal(xpForLevel(2, curve), 10);
  assert.equal(xpForLevel(3, curve), 30); assert.equal(xpForLevel(4, curve), 70);
  assert.equal(levelForXp(0, curve), 1); assert.equal(levelForXp(9, curve), 1);
  assert.equal(levelForXp(10, curve), 2); assert.equal(levelForXp(69, curve), 3); assert.equal(levelForXp(70, curve), 4);
  const p = new Progression({ key: 'gems', level: curve });
  p.add(12);
  assert.equal(p.level, 2); assert.equal(p.toNextLevel(), 18); assert.equal(p.next(), 18);
  p.add(1, 100);                                // xp separate from count
  assert.equal(p.count, 13); assert.equal(p.xp, 112); assert.equal(p.level, 4);
  const v = p.vars();
  assert.deepEqual(Object.keys(v).sort(), ['progressGems', 'progressLevel', 'progressNext', 'progressUnlockedCount', 'progressXp']);
  assert.equal(new Progression({}).level, 1);   // no level system
  assert.equal(varName('wins'), 'progressWins'); assert.equal(varName('my gems!'), 'progressMygems');
  assert.equal(levelForXp(1e12, { base: 1, growth: 1 }), 999);
});

console.log(`\n${n} groups passed`);
