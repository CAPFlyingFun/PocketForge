// tutorial/lessons/pose3d.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🦴 POSE A 3D MODEL. The Dilo: its 🦴 Bones… (the bone editor), a bone tapped, 🎬 Animate, the bone
// turned, the pose kept as "Look", and 🎯 When this is tapped → 🧍 hold pose Look. Then ▶ Play and tap it.
// A bone is a bone: the same editor poses Mary, a dinosaur or an ant (Joshua, 2026-12-03: "anything rigged should run
// off the same editor"). The Dilo ships with PocketForge, so the lesson needs nothing of the maker's.
// ------------------------------------------------------------
import { blockWith } from '../steps';
import { boneEditorNow } from '../../editor/boneEditorNow';
import { state } from '../../editor/state';
import { here } from '../../modelStore';
import type { ModelLook } from '../../types';
import type { TutCtx } from '../types';
import { changed } from '../../editor/state';
import { existingStudio } from '../../editor/studioRef';
import { evt, has, lesson, lessonProject, node, nodeNamed, playStep, viaDoor } from './kit';

/** The Dilo, as the model store's (its own Idle, Walk, Run, Menace and Lunge). */
const DILO: ModelLook = {
  name: 'Dilophosaurus', url: here('models/dilo.glb'), elevation: 12, toCamera: 22, yaw: 35, zoom: 1, light: 1.25, detail: 'auto',
  anims: [], moves: 'dilo',
};

/** The pose it keeps (the block plays it by this name). */
const POSE = 'Look';

/** Its book's poses, any skeleton's (the lesson's project has the one model). */
const posesKept = () => (state.project.rigs ?? []).flatMap((r) => r.poses ?? []);
const kept = () => posesKept().some((p) => p.name.toLowerCase() === POSE.toLowerCase());

/**
 * 🪄 Opening the bone editor needs a 3D view: where there is one, it's opened on the Dilo (and its pose is made there);
 * where there isn't (no WebGL), the step is noted done and the pose is later kept straight in the project, in a book of
 * its own, so the lesson goes on.
 */
function openOrKeep(c: TutCtx): string {
  const dilo = nodeNamed('Dilo'), studio = existingStudio();
  if (typeof document !== 'undefined' && dilo && studio) {
    void import('../../editor/boneEditor').then((m) => m.openBoneEditor(dilo, studio)).catch(() => { c.seen.done = true; });
    return 'Opening its bones…';
  }
  c.seen.done = true;
  return 'No 3D view here: we’ll carry on without it.';
}
function keepStandIn() {
  if (kept()) return;
  const rigs = (state.project.rigs ??= []);
  rigs.push({ sig: 'lesson-dilo', name: 'Dilophosaurus', bones: 0, poses: [{ name: POSE, turns: {} }] });
  changed('inspector');
}

export const POSE_LESSON = lesson({
  id: 'lesson-pose3d', icon: '🦴', title: 'Pose a 3D model', minutes: 3, level: '3D', topic: '3d',
  about: 'The bone editor: turn a bone, keep the pose, hold it from a block.',
  feature: 'models', also: ['3d'], events: ['tapSelf'],
  start: () => lessonProject('Pose', '#24303d', [
    node('dilo', 'Dilo', { shape: 'model', color: '#ffffff', w: 220, h: 150, model: DILO }, [evt('tapSelf')]),
  ], [{ node: 'Dilo', x: 330, y: 130 }]),
  steps: [
    viaDoor({
      id: 'lp-open', say: 'Open the 🦖 Dilo’s bones: its **🎨 Look**, then **🦴 Bones…** under its model.',
      tip: 'Anything with a skeleton opens here — a person, a dinosaur, an ant. A bone is a bone.',
      target: '[data-role="open-bone-editor"]',
      hints: ['Tap the 🦖 in the room, then 🎨 on the bar by it.', '**🦴 Bones…** is beside **Change model**.'],
      check: (c) => has('.bone-editor') || !!c.seen.done,
      doIt: openOrKeep,
    }, 'Dilo', 'look'),
    {
      id: 'lp-turn', say: 'Tap a bone on the 🦖 (its **head** or **neck**), then **🎬 Animate**, and drag **Y** in **TURN**.',
      tip: 'The skin a bone moves shows in orange. X, Y and Z are the three ways it turns; a coloured ring round it turns it too.',
      where: 'sheet',
      target: () => (boneEditorNow()?.picked() ?? -1) < 0 ? '.bone-editor canvas' : boneEditorNow()?.tab() !== 'animate' ? '[data-role="bone-tab-animate"]' : '[data-role="anim-turn-y"]',
      hints: ['Tap right on the Dilo’s head: the nearest bone is picked.', '**🎬 Animate** is in the row of tabs; **TURN** is its first part.'],
      check: (c) => !!c.seen.done || [...(boneEditorNow()?.pose().values() ?? [])].some((t) => t.some((v) => Math.abs(v) > 4)),
      doIt: (c) => {
        const b = boneEditorNow();
        if (!b) return openOrKeep(c);
        // (a bone a third of the way down its list: a Dilo's neck, as its file is laid out)
        if (b.picked() < 0) b.pick(Math.max(0, Math.floor(b.bones.length * 0.3)));
        b.openTab('animate');
        b.turn(1, 30);
        return 'I picked a bone and turned it 30° for you.';
      },
    },
    {
      id: 'lp-save', say: `Keep it: open **POSES**, name it **${POSE}** and tap **💾 Save pose**.`,
      tip: 'A pose (or a clip) is kept with the game for every model rigged the same way.',
      where: 'sheet',
      target: () => (has('[data-role="anim-pose-name"]') ? '[data-role="anim-pose-name"]' : '[data-role="anim-fold-poses"]'),
      hints: ['**POSES** is further down the panel: tap it if it’s folded.', `Type **${POSE}** in its name box, then **💾 Save pose**.`],
      check: () => kept(),
      doIt: () => { const b = boneEditorNow(); if (b) b.savePose(POSE); else keepStandIn(); return `I kept the pose as “${POSE}”.`; },
    },
    {
      id: 'lp-close', say: 'Tap **Done ✕** to go back to the room.',
      where: 'sheet', target: '[data-role="bone-editor-close"]',
      hints: ['**Done ✕** is at the top right of the bone editor.'],
      // (closed since this step came: seen open, then not -- or done for the maker)
      check: (c) => { if (boneEditorNow()) c.seen.open = true; return !boneEditorNow() && (!!c.seen.open || !!c.seen.done); },
      doIt: (c) => { boneEditorNow()?.close(true); c.seen.done = true; return 'Back in the room.'; },
    },
    viaDoor(blockWith('lp-hold', 'Dilo', 'tapSelf', 'holdPose', { pose: POSE }, {
      match: ['pose'], find: 'pose',
      say: `In its **🎯 When this is tapped**, **＋ Add action** → **🧍 hold pose** with **${POSE}**.`,
      tip: 'Blank lets go of the pose; **💪 play … over the rest** plays a clip on some bones only (a wave over a walk).',
      hints: ['**＋ Add action** in the 🎯 event (🔍 **pose**).', `Open the block: its **Pose** is **${POSE}**.`],
    }), 'Dilo', 'events'),
    playStep('lp-play', '▶ **Play** and tap the 🦖: it holds your pose.',
      (g) => g.all('Dilo')[0]?.pose === POSE,
      (g) => { const d = g.all('Dilo')[0]; if (d) d.pose = POSE; },
      'I tapped it for you — it holds the pose.',
      { hints: ['A quick tap right on the Dilo.'] }),
  ],
  learned: [
    '**🦴 Bones…** opens any rigged 3D model’s skeleton: tap a bone, turn it in **🎬 Animate**.',
    'A **pose** or a **clip** is kept by name, and played by name: **🧍 hold pose**, **Play animation**, **self.pose = "Look"**.',
    'Clips made the same way are keys on a timeline: **＋ Key**, move the time, turn, **＋ Key** again, **▶ Play**.',
  ],
  recap: ['Try next: a **Nod** clip of three keys, and **Play animation Nod** when it’s tapped.'],
});
