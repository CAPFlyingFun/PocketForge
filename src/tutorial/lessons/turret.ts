// tutorial/lessons/turret.ts
// ------------------------------------------------------------
// ⏱ LESSON: 📍 A TURRET ON A HULL. The 🔫 Turret on a hull template's tank (points/turretSample.ts) with its turret
// taken apart: no pivot, no points, not riding, not firing. The maker gives it its pivot (its ring), a Muzzle point,
// 🔗 Ride on the hull's Turret point by its own aim, and 📍 Make a Shell at its Muzzle while Fire is held -- then ▶
// Play: drive, aim, fire.
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../../types';
import { changed } from '../../editor/state';
import { pivotOf, pointsOf, type PointSprite } from '../../points';
import { turretOnHull } from '../../points/turretSample';
import { blockWith } from '../steps';
import { ensureObject } from '../ops';
import { SEL, after, blk, evt, has, lesson, playStep, viaDoor } from './kit';

/** The tank, as the template makes it, with its turret taken apart (and no trailer). */
function tank(): Project {
  const p = turretOnHull();
  const hull = p.objects.find((o) => o.id === 'hull')!;
  // (the turret is placed on the hull in the room: the hull makes nothing as it's made but its message)
  hull.events = hull.events.map((e) => (e.type === 'create' ? { ...e, actions: e.actions.filter((a) => a.block !== 'spawn') } : e));
  const turret = p.objects.find((o) => o.id === 'turret')!;
  const sprite = turret.sprite as PointSprite;
  delete sprite.pivot;
  delete sprite.points;
  turret.layer = 3;
  // its events, waiting for what the lesson adds: made (🔗 ride on the hull), every frame (it aims at the finger),
  // while Fire is held (once it's lined up and ready -- 📍 fire from its Muzzle)
  turret.events = [
    evt('create'),
    evt('step', [blk('aimFinger', { turn: 8, when: 'last', smooth: 0 })]),
    evt('actionHold', [blk('ifAimed', { target: '', deg: 20, range: 0 }), blk('ifReady', { name: 'fire', seconds: 0.3 })], 'Fire'),
  ];
  // (the turret first: the lesson opens on it, and its blocks' boxes start on the hull)
  const byId = (id: string) => p.objects.find((o) => o.id === id);
  p.objects = ['turret', 'hull', 'shell', 'crate', 'spawner'].map(byId).filter((o): o is ObjectDef => !!o);
  p.assets = p.assets.filter((a) => a.name !== 'trailer');
  // the hull in the middle, the turret over its Turret point (a little behind the hull's middle)
  p.rooms = [{
    id: 'lesson', name: 'Lesson',
    scene: [
      { id: 'hull1', objectId: 'hull', x: 368, y: 203 },
      { id: 'turret1', objectId: 'turret', x: 371, y: 214 },
      { id: 'spawner1', objectId: 'spawner', x: 8, y: 8 },
    ],
  }];
  return p;
}

/** The turret's own points. */
const turretOf = (p: Project) => p.objects.find((o) => o.name === 'Turret');

export const TURRET_LESSON = lesson({
  id: 'lesson-turret', icon: '📍', title: 'A turret on a hull', minutes: 3, level: 'Builder', topic: 'points',
  about: 'A pivot, a Muzzle point, riding on the hull’s point, and firing from the Muzzle.',
  feature: 'points', also: ['riding'],
  start: tank,
  steps: [
    viaDoor({
      id: 'lt-pivot', where: 'inspector', obj: 'Turret',
      say: 'Tap the 🔫 turret on the hull, open **📍 Pivot & points**, and set **✛ Pivot** to **← left middle**: its ring, where it turns round.',
      tip: 'The pivot (GameMaker’s origin) is what it turns round — and what sits on the point it rides on.',
      target: SEL.ptsPivot,
      hints: [
        'Tap the turret (the barrel on the hull): **📍 Points** is on the bar by it (or the **📍 Pivot & points** card in its settings).',
        '**✛ Pivot**: choose **← left middle**.',
      ],
      check: (c) => { const t = turretOf(c.p); if (!t || !(t.sprite as PointSprite).pivot) return false; const pv = pivotOf(t.sprite); return pv.x <= 0.35 && Math.abs(pv.y - 0.5) <= 0.2; },
      doIt: () => { const t = ensureObject('Turret'); (t.sprite as PointSprite).pivot = { x: 0.22, y: 0.5 }; changed('all'); return 'I put its ✛ pivot on its ring (its left end).'; },
    }, 'Turret', 'points'),
    viaDoor({
      id: 'lt-muzzle', where: 'inspector', obj: 'Turret',
      say: 'Now its **Muzzle**: **📍 Edit pivot & points…**, then **＋ Point** — it’s called Muzzle and goes to the barrel’s end by itself.',
      tip: 'A point is a named spot on its picture: a Muzzle to fire from, a Hand to hold things, a seat for a turret.',
      target: () => (has(SEL.ptsEditor) ? SEL.ptsAdd : SEL.ptsEdit),
      hints: [
        '**📍 Edit pivot & points…** is under the little picture in the 📍 Pivot & points card.',
        '**＋ Point** makes **Muzzle**, on the edge its art faces: the barrel’s end. Drag the dot to move it.',
      ],
      check: (c) => { const t = turretOf(c.p); return !!t && pointsOf(t.sprite).some((p) => p.name.toLowerCase() === 'muzzle' && p.x >= 0.6); },
      doIt: () => {
        const t = ensureObject('Turret');
        const s = t.sprite as PointSprite;
        const pts = (s.points ??= []);
        const m = pts.find((p) => p.name.toLowerCase() === 'muzzle');
        if (m) { m.x = 1; m.y = 0.5; } else pts.push({ name: 'Muzzle', x: 1, y: 0.5 });
        changed('all');
        return 'I gave it a **Muzzle** point at the barrel’s end.';
      },
    }, 'Turret', 'points'),
    // (the points editor still open over everything: its ✓ Done first)
    after(SEL.ptsDone, viaDoor(blockWith('lt-ride', 'Turret', 'create', 'attachAtPoint', { object: 'Hull', point: 'Turret', turn: 'own' }, {
      match: [], find: 'ride',
      say: 'In its **✨ When created**, add **🔗 Ride on … at its …**: the **Hull**, at its **Turret** point, turning **by my own aim**.',
      tip: 'Its pivot sits on the hull’s Turret point and stays there as the hull drives; it aims by itself (🎯 Face the finger, every frame).',
      hints: [
        '**✓ Done** closes the points editor. Then **＋ Add action** in **✨ When created** (🔍 **ride**).',
        'Open the block: **On** Hull, **At its point** Turret, **Turning** by my own aim.',
      ],
    }), 'Turret', 'events')),
    viaDoor(blockWith('lt-fire', 'Turret', 'actionHold', 'spawnAtPoint', { object: 'Shell', point: 'Muzzle' }, {
      param: 'Fire', match: [], find: 'make',
      say: 'In **🎮 While action Fire is held**, add **📍 Make … at my …**: a **Shell** at my **Muzzle**.',
      tip: 'The shell is made with its own pivot on the Muzzle, flying the way the turret faces — once it’s lined up and ready (the two checks above it).',
      hints: [
        '**＋ Add action** in the Fire event (🔍 **make**): **📍 Make … at my …, facing my way**.',
        'Open the block: **Node to make** Shell, **At my point** Muzzle.',
      ],
    }), 'Turret', 'events'),
    playStep('lt-play', '▶ **Play**: drive with the left stick (or WASD) — the turret rides along — and touch to aim and fire.',
      (g) => g.all('Shell').length > 0,
      (g) => {
        const t = g.all('Turret')[0];
        if (t) t.spawnAt('Shell', 'Muzzle', 10);
      },
      'I fired a shell from its Muzzle for you — touch to aim, and hold to fire.',
      { hints: ['Touch anywhere but the joystick: the turret turns there, and fires while you hold.', 'On a computer: click to aim and fire; WASD or the arrow keys drive.'] }),
  ],
  learned: [
    'The **✛ pivot** is what a node turns round — and what sits on the point it rides on.',
    '**📍 Points** are named spots on its picture: a **Muzzle** to fire from, a **Turret** seat.',
    '**🔗 Ride on … at its Turret** keeps it on the hull; **📍 Make Shell at my Muzzle** fires from the barrel’s end.',
  ],
  recap: ['File › 🧩 New from template › 🔫 Turret on a hull has all of it, and a trailer on a 🪢 rope.'],
});
