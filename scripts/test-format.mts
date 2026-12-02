// scripts/test-format.mts
// ------------------------------------------------------------
// 📄 A project's format version (src/projectFormat.ts):   npx tsx scripts/test-format.mts
//  an old project is brought up to date step by step and opens as it was; a newer one is left as it is and said so.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { PROJECT_VERSION, upgradeProject } from '../src/projectFormat.ts';
import { blankProject, bugCatcher } from '../src/sample.ts';
import type { Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}

test('a version 1 project is brought to this version, and nothing else of it changes', () => {
  for (const p of [blankProject(), bugCatcher()]) {
    const before = JSON.stringify({ ...p, version: 0 });
    p.version = 1;
    const up = upgradeProject(p);
    assert.equal(up.from, 1);
    assert.equal(up.newer, false);
    assert.equal(p.version, PROJECT_VERSION);
    assert.equal(up.steps.length, PROJECT_VERSION - 1);
    // (🧭 an emoji whose Art faces was left unset was →: it's kept so, set; nothing else changes)
    const kept = JSON.parse(before);
    for (const o of kept.objects) if (o.sprite.shape === 'emoji' && o.sprite.facing === undefined) o.sprite.facing = 0;
    assert.equal(JSON.stringify({ ...p, version: 0 }), JSON.stringify(kept));
  }
});
test('version 3: an older game’s emoji left unset keep →; a new game’s are 🧭 Auto', () => {
  const old = bugCatcher();
  old.version = 2;
  upgradeProject(old);
  assert.equal(old.objects.find((o) => o.name === 'Bug')?.sprite.facing, 0, 'kept → as it was');
  assert.equal(old.objects.find((o) => o.name === 'Ant')?.sprite.facing, 180, 'set by hand: as it was');
  const fresh = bugCatcher();
  assert.equal(fresh.version, PROJECT_VERSION);
  upgradeProject(fresh);
  assert.equal(fresh.objects.find((o) => o.name === 'Bug')?.sprite.facing, undefined, '🧭 Auto');
});
test('a project with no version (or a broken one) is read as version 1', () => {
  for (const v of [undefined, 0, -3, 1.5, 'x']) {
    const p = { ...blankProject(), version: v } as unknown as Project;
    assert.equal(upgradeProject(p).from, 1);
    assert.equal(p.version, PROJECT_VERSION);
  }
});
test('this version: nothing to do', () => {
  const p = { ...blankProject(), version: PROJECT_VERSION };
  assert.deepEqual(upgradeProject(p).steps, []);
});
test('a newer project is left as it is, and said to be newer', () => {
  const p = { ...blankProject(), version: PROJECT_VERSION + 1 };
  const up = upgradeProject(p);
  assert.equal(up.newer, true);
  assert.equal(p.version, PROJECT_VERSION + 1);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n📄 format: ${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`📄 format: all ${passed} tests passed`);
