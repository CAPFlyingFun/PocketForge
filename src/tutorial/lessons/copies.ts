// tutorial/lessons/copies.ts
// ------------------------------------------------------------
// ⏱ LESSON: ONE OBJECT, OR ALL OF THEM WITH ITS NAME. Three balloons: one given its own colour (the others keep theirs),
// then ♻️ Apply to all objects with the same name makes the others match it.
// ------------------------------------------------------------
import type { Instance } from '../../types';
import { changed } from '../../editor/state';
import { setOwn } from '../../copies';
import { SEL, copiesOf, firstReachable, lesson, lessonProject, node, nodeNamed, pickCopy, pickedCopy, spotOn, viaDoor } from './kit';

/** The balloons' own colour as the lesson starts (the node's). */
const BLUE = '#4da3ff';

/** The copies with a colour of their own. */
const ownColoured = (): Instance[] => copiesOf('Balloon').filter((i) => i.own?.color !== undefined);

export const COPIES_LESSON = lesson({
  id: 'lesson-copies', icon: '🔹', title: 'One object, or all of them', minutes: 2, level: 'Builder', topic: 'copies',
  about: 'Give one object its own colour, then make the others with its name match it.',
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
      say: 'Three objects named Balloon. Tap the **middle** one in the room.',
      tip: 'Each object is its own: what you change on the one you picked changes just that one.',
      target: () => spotOn('Balloon', 1) ?? firstReachable(SEL.scene),
      hints: ['Tap the middle balloon once: it’s picked, and a bar floats by it.'],
      check: () => !!pickedCopy('Balloon'),
      doIt: () => { pickCopy('Balloon', 1); return 'I picked the middle balloon.'; },
    },
    viaDoor({
      id: 'lc-colour', where: 'inspector', obj: 'Balloon',
      say: 'Open its settings (**🎨 Look** on its bar) and give it its own **Color**: a red. Only this balloon changes.',
      target: SEL.ownColour,
      hints: ['**🎨 Look** on the bar by the balloon opens its settings.', 'Then **Color** under its Name: pick any red.'],
      check: () => { const o = nodeNamed('Balloon'); return !!o && ownColoured().some((i) => i.own!.color!.toLowerCase() !== o.sprite.color.toLowerCase()); },
      doIt: () => {
        const c = pickedCopy('Balloon') ?? pickCopy('Balloon', 1);
        if (c) setOwn(c, 'color', '#ff5a5a');
        changed('all');
        return 'I gave that balloon its own red.';
      },
    }, 'Balloon', 'look'),
    viaDoor({
      id: 'lc-all', where: 'inspector', obj: 'Balloon',
      say: 'Now make the others match: at the bottom of its settings, tap **♻️ Apply to all objects with the same name**.',
      tip: 'It copies this one’s colour, size, turn and layer to every other Balloon. Their places stay.',
      target: SEL.applyAll,
      hints: ['Scroll to the bottom of the 🎨 Look settings: the ♻️ button is there. Say OK to the question.'],
      check: () => copiesOf('Balloon').every((i) => i.own?.color?.toLowerCase() === '#ff5a5a') || (ownColoured().length === copiesOf('Balloon').length && new Set(ownColoured().map((i) => i.own!.color)).size === 1),
      doIt: () => {
        const c = pickedCopy('Balloon') ?? pickCopy('Balloon', 1);
        for (const i of copiesOf('Balloon')) if (c && i !== c) setOwn(i, 'color', c.own?.color ?? '#ff5a5a');
        changed('all');
        return 'I made every balloon red, like the one I picked.';
      },
    }, 'Balloon', 'look'),
  ],
  learned: [
    '**Each object is its own**: its colour, emoji, size, turn, layer and starting values are just its.',
    '**♻️ Apply to all objects with the same name** makes the others match it.',
    'Its picture, events and code are the name’s: every Balloon shares them.',
  ],
  recap: ['Try next: one balloon’s own **hp** (📦 its own Variables), or one turned 90°.'],
});
