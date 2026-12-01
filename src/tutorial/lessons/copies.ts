// tutorial/lessons/copies.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🔹 THIS COPY OR EVERY COPY. Three balloons, copies of one node: one copy given its own colour (🔹 This
// copy), then the node's colour changed (🔷 Every Balloon) -- the two others follow, the one with its own keeps it --
// and ↺ gives it back to the node.
// ------------------------------------------------------------
import type { Instance } from '../../types';
import { changed, state } from '../../editor/state';
import { resetOwn, setOwn } from '../../copies';
import { SEL, copiesOf, doorTo, firstReachable, lesson, lessonProject, node, nodeNamed, pickCopy, pickedCopy, spotOn, viaDoor } from './kit';

/** The balloons' own colour as the lesson starts (the node's). */
const BLUE = '#4da3ff';

/** The copies with a colour of their own. */
const ownColoured = (): Instance[] => copiesOf('Balloon').filter((i) => i.own?.color !== undefined);
/** 🔹 This copy is chosen for the balloons. */
const thisCopyOn = () => { const o = nodeNamed('Balloon'); return !!o && state.thisCopyOf === o.id && !!pickedCopy('Balloon'); };

export const COPIES_LESSON = lesson({
  id: 'lesson-copies', icon: '🔹', title: 'This copy or every copy', minutes: 2, level: 'Builder', topic: 'copies',
  about: 'Give one copy its own colour, change the node, and see which copies follow.',
  feature: 'this-copy',
  start: () => lessonProject('Copies', '#1f2a3a', [
    node('balloon', 'Balloon', { shape: 'circle', color: BLUE, w: 56, h: 56 }),
  ], [
    { node: 'Balloon', x: 172, y: 172, id: 'b1' },
    { node: 'Balloon', x: 372, y: 172, id: 'b2' },
    { node: 'Balloon', x: 572, y: 172, id: 'b3' },
  ]),
  steps: [
    {
      id: 'lc-pick', where: 'room', obj: 'Balloon',
      say: 'Three copies of one node, Balloon. Tap the **middle** one in the room.',
      tip: 'A change to the node reaches every copy — unless a copy has a setting of its own.',
      target: () => spotOn('Balloon', 1) ?? firstReachable(SEL.scene),
      hints: ['Tap the middle balloon once: it’s picked, and a bar floats by it.'],
      check: () => !!pickedCopy('Balloon'),
      doIt: () => { pickCopy('Balloon', 1); return 'I picked the middle balloon.'; },
    },
    viaDoor({
      id: 'lc-this', where: 'inspector', obj: 'Balloon',
      say: 'Open its settings (**🎨 Look** on its bar) and choose **🔹 This copy** at the top: now changes go to this one copy.',
      target: SEL.thisCopy,
      hints: ['**🎨 Look** on the bar by the balloon opens its settings.', 'At their top: **🔹 This copy** or **🔷 Every Balloon**.'],
      check: () => thisCopyOn(),
      doIt: () => { if (!pickedCopy('Balloon')) pickCopy('Balloon', 1); state.thisCopyOf = nodeNamed('Balloon')?.id ?? null; changed('inspector'); return 'I chose **🔹 This copy**.'; },
    }, 'Balloon', 'look'),
    viaDoor({
      id: 'lc-colour', where: 'inspector', obj: 'Balloon',
      say: 'Give it its own **Colour**: a red. Only this balloon changes.',
      target: () => (thisCopyOn() ? SEL.ownColour : SEL.thisCopy),
      hints: ['In **🔹 … its own**, the **Colour** box.', 'Pick any red: **● its own** shows by it.'],
      check: () => { const o = nodeNamed('Balloon'); return !!o && ownColoured().some((i) => i.own!.color!.toLowerCase() !== o.sprite.color.toLowerCase()); },
      doIt: () => {
        const c = pickedCopy('Balloon') ?? pickCopy('Balloon', 1);
        if (c) setOwn(c, 'color', '#ff5a5a');
        changed('all');
        return 'I gave that balloon its own red.';
      },
    }, 'Balloon', 'look'),
    viaDoor({
      id: 'lc-node', where: 'inspector', obj: 'Balloon',
      say: 'Now **🔷 Every Balloon**, and change the node’s **Color** to a green. Watch: which balloons follow?',
      tip: 'The two without a colour of their own follow the node; yours keeps its red (● its own).',
      target: () => (state.thisCopyOf ? SEL.everyCopy : SEL.objColor),
      hints: ['**🔷 Every Balloon** is beside 🔹 This copy, at the top of its settings.', 'Then **Color**, under its Look: pick a green.'],
      check: () => { const o = nodeNamed('Balloon'); return !!o && o.sprite.color.toLowerCase() !== BLUE; },
      doIt: () => { state.thisCopyOf = null; const o = nodeNamed('Balloon'); if (o) o.sprite.color = '#3cc66b'; changed('all'); return 'I made every Balloon green — but the red one kept its own.'; },
    }, 'Balloon', 'look'),
    viaDoor({
      id: 'lc-back', where: 'inspector', obj: 'Balloon',
      say: 'Pick the red one, **🔹 This copy**, and tap **↺** by its Colour: it’s the node’s again, and turns green too.',
      target: () => {
        const own = ownColoured()[0];
        if (own && pickedCopy('Balloon')?.id !== own.id) return spotOn('Balloon', copiesOf('Balloon').indexOf(own)) ?? doorTo('Balloon', 'look');
        return thisCopyOn() ? SEL.ownReset : SEL.thisCopy;
      },
      hints: ['Tap the red balloon in the room, then **🎨 Look**, then **🔹 This copy**.', '**↺** is at the end of its Colour’s row (● its own).'],
      check: () => { const o = nodeNamed('Balloon'); return !!o && o.sprite.color.toLowerCase() !== BLUE && !ownColoured().length; },
      doIt: () => {
        for (const c of copiesOf('Balloon')) resetOwn(c, 'color');
        changed('all');
        return 'I gave its colour back to the node: every balloon is green.';
      },
    }, 'Balloon', 'look'),
  ],
  learned: [
    '**🔹 This copy** gives one copy its own colour, emoji, size, turn, layer or starting values — over its node’s.',
    '**🔷 Every …** changes the node: every copy follows, but not in what a copy has of its own (● its own).',
    '**↺** gives a setting back to the node.',
  ],
  recap: ['Try next: one balloon’s own **hp** (📦 its variables in 🔹 This copy), or one turned 90°.'],
});
