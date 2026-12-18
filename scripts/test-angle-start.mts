// A copy that has not turned yet reads self.angle as the way its art already faces, so "rotate by" starts from where
// it is drawn (it used to start from 0 = pointing right, and jumped).  npx tsx scripts/test-angle-start.mts
import assert from 'node:assert/strict';
import { GameInstance } from '../src/runtime.ts';

const obj: any = { id: 'o1', name: 'Blade', sprite: { shape: 'emoji', emoji: '🗡️', color: '#fff', w: 40, h: 40, facing: 225 }, events: [] };
const fakeGame: any = { vars: {}, names: {}, time: 0, savedVarsOf: () => ({}) };
const make = () => new GameInstance(1, obj, 0, 0, fakeGame);

let passed = 0;
const t = (n: string, f: () => void) => { f(); passed++; console.log('✔', n); };

t('unturned: angle reads the art facing (225)', () => { const a = make(); assert.equal(a.angle, 225); assert.equal(a.angleUsed, false); });
t('rotate by -1 from unturned goes 225 -> 224, not -1', () => { const a = make(); a.angle += -1; assert.equal(a.angle, 224); assert.equal(a.angleUsed, true); });
t('a copy turned 180 by its own setting stays 180 from the first', () => {
  const a = make(), b = make();
  a.angle += -1;                 // blade 1: no own turn
  b.angle = b.artFacing + 180;   // blade 2: own.angle 180 (runtime: addPlaced)
  b.angle += -1;
  assert.equal(((b.angle - a.angle) % 360 + 360) % 360, 180);
});
console.log(`${passed} passed`);
