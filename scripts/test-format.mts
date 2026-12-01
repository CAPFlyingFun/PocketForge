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
    assert.equal(JSON.stringify({ ...p, version: 0 }), before);
  }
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
