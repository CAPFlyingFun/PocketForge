// tutorial/academyScreen.ts
// ------------------------------------------------------------
// 🎓 POCKETFORGE ACADEMY: the list of tutorials (Help › 🎓 Academy, File › 🎓 Start a tutorial). Every tutorial is
// open from the first day; the order is only a suggestion. A tutorial in progress says where it is (Continue), a
// finished one can be played again or started over, and the ones still being written say so.
// ------------------------------------------------------------
import { h, sheet } from '../ui';
import { ASTEROIDS } from './asteroids';
import { SNAKE } from './snake';
import { CATCH_FRUIT } from './catchFruit';
import { FLAPPY_BUG } from './flappyBug';
import { TUTORIALS, closeTutorial, resumeTutorial, startTutorial } from './engine';
import { setProject } from '../editor/state';
import { dropVersion, getProject, records } from './academy';
import { editorHooks } from './hooks';
// ⏱ the two-minute lessons (importing them registers them with the engine: a lesson carries on after a reload)
import { beforeLesson, leaveLessonFirst, lessonsSection } from './lessons';

TUTORIALS.push(ASTEROIDS, CATCH_FRUIT, FLAPPY_BUG, SNAKE);

/** The thirteen of the plan, in its order: the ones not written yet are listed as coming. */
const PLANNED: { title: string; icon: string; level: string; blurb: string }[] = [
  { title: 'Asteroids', icon: '🚀', level: 'Start', blurb: '' },
  { title: 'Catch the Fruit', icon: '🍎', level: 'Start', blurb: 'A basket that follows your finger, falling fruit, lives.' },
  { title: 'Flappy Bug', icon: '🐞', level: 'Start', blurb: 'Tap to flap through gaps; a saved high score.' },
  { title: 'Snake', icon: '🐍', level: 'Start → Builder', blurb: 'A snake that grows as it eats and ends when it bites itself.' },
  { title: 'Tiny Platformer', icon: '🏃', level: 'Builder', blurb: 'Run and jump on tiles, coins, a door to the next room.' },
  { title: 'Bug Invaders', icon: '👾', level: 'Builder', blurb: 'Marching rows of bugs, a turret, shields.' },
  { title: 'Health and HUD', icon: '❤️', level: 'Builder', blurb: 'Health bars on every enemy, a coin panel, a pause menu.' },
  { title: 'Loot Box', icon: '🎁', level: 'Systems', blurb: 'Drops by rarity into a list you can see.' },
  { title: 'Bag Puzzle', icon: '🎒', level: 'Systems', blurb: 'Shaped pieces in a grid bag; merge two the same.' },
  { title: 'Tower Defence', icon: '🗼', level: 'Systems', blurb: 'Towers that aim, a shop, waves.' },
  { title: '3D Walker', icon: '🧍', level: '3D', blurb: 'Your Character Builder character walks a 3D room.' },
  { title: '3D Bug Farm', icon: '🐜', level: '3D', blurb: 'Ants that wander, eat and multiply.' },
  { title: 'Ant Bag Battle (mini)', icon: '⚔️', level: '3D', blurb: 'Everything together: the capstone.' },
];

export function openAcademy() {
  // (in a lesson: a tutorial it put aside shows as it was -- in progress -- and carries on once the lesson gives it back)
  const r = beforeLesson(records());
  const body = h('div', { class: 'academy' },
    h('button', { class: 'btn small finder-btn', onclick: () => { close(); void import('./finder').then((m) => m.openFinder()); } }, '🧭 Just looking for one feature? Where is…?'),
    h('p', { class: 'hint' }, 'Build real games step by step. Every tutorial is open — the order is just a suggestion. Your own project is put aside while you learn and comes back when you leave.'),
    PLANNED.map((pl, n) => {
      const tut = TUTORIALS.find((t) => t.title === pl.title);
      const fin = tut && r.finished[tut.id];
      const going = tut && r.active?.tut === tut.id && r.active.step !== '__end';
      const lessonsDone = tut ? (r.lessons[tut.id] ?? []).length : 0;
      const status = !tut ? 'Coming soon' : going ? `In progress · lesson ${Math.min(lessonsDone + 1, tut.lessons.length)} of ${tut.lessons.length}` : fin ? `✓ Finished${fin.times > 1 ? ` ×${fin.times}` : ''}` : `${tut.lessons.length} lessons · ~${tut.minutes} min`;
      return h('div', { class: 'acad-row' + (tut ? '' : ' soon') },
        h('span', { class: 'acad-n' }, String(n + 1)),
        h('span', { class: 'acad-ico' }, pl.icon),
        h('span', { class: 'acad-main' },
          h('span', { class: 'acad-name' }, pl.title, h('span', { class: 'acad-level' }, pl.level)),
          h('span', { class: 'acad-blurb' }, tut?.blurb ?? pl.blurb),
          h('span', { class: 'acad-status' }, status)),
        tut && h('span', { class: 'acad-acts' },
          going
            ? h('button', { class: 'btn small primary', onclick: () => { close(); void leaveLessonFirst().then(() => resumeTutorial()); } }, '▶ Continue')
            : h('button', { class: 'btn small primary', 'data-tut': `academy-start:${tut.id}`, onclick: () => { close(); void startTutorial(tut); } }, fin ? '↺ Replay' : '▶ Start'),
          !going && h('button', { class: 'btn small', title: 'A list of what to do, with less pointing: for remembering how', onclick: () => { close(); void startTutorial(tut, 'practice'); } }, '✍️ Practice'),
          going && h('button', { class: 'btn small', onclick: () => { if (confirm(`Start ${tut.title} again from the beginning? (Where you are now is kept until then.)`)) { close(); void startTutorial(tut); } } }, '↺ Start over'),
          (r.versions ?? []).some((v) => v.tut === tut.id) && h('button', { class: 'btn small', title: 'The games you made in this tutorial: play one, or carry one on as your own', onclick: () => { close(); openVersions(tut.id, tut.title); } }, `📂 Mine (${(r.versions ?? []).filter((v) => v.tut === tut.id).length})`)),
      );
    }),
    // ⏱ the two-minute lessons, beside the tutorials (↩ Back to my game while one runs)
    lessonsSection(() => close()),
    h('p', { class: 'hint tiny' }, 'Coming next: Challenge mode and the Creator Profile.'),
  );
  const close = sheet('🎓 PocketForge Academy', body, { wide: true });
}

/** 🎓 The first time PocketForge is opened on a device: a small offer of the first tutorial (once; never in the way). */
export function helloAcademy(firstTime: boolean) {
  const KEY = 'pocketforge-academy-hello';
  try { if (!firstTime || localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch { return; }
  const pill = h('div', { class: 'tut-pill hello' },
    h('button', { class: 'tut-hello-go', onclick: () => { pill.remove(); void startTutorial(ASTEROIDS); } }, '🎓 New here? Make Asteroids in 12 minutes ▶'),
    h('button', { class: 'tut-hello-x', 'aria-label': 'No thanks', onclick: () => pill.remove() }, '✕'));
  document.body.append(pill);
}

/** 📂 The games made in one tutorial: finished ones and ones put aside by starting over. */
function openVersions(tutId: string, title: string) {
  const list = h('div', { class: 'academy' });
  const draw = () => {
    const vs = (records().versions ?? []).filter((v) => v.tut === tutId);
    list.replaceChildren(
      h('p', { class: 'hint' }, `Every ${title} you made is kept here (up to 30 in all). Play one, or open a copy as a game of your own to keep building — it stays here too.`),
      ...(vs.length ? vs.map((v) => h('div', { class: 'acad-row' },
        h('span', { class: 'acad-ico' }, v.done ? '🏆' : '🚧'),
        h('span', { class: 'acad-main' },
          h('span', { class: 'acad-name' }, `${title} ${v.done ? '— finished' : '— started over from here'}`),
          h('span', { class: 'acad-blurb' }, new Date(v.at).toLocaleString())),
        h('span', { class: 'acad-acts' },
          h('button', { class: 'btn small primary', onclick: async () => { const p = await getProject(v.key).catch(() => null); if (p) { close(); editorHooks.playProject(p); } } }, '🎮 Play'),
          h('button', {
            class: 'btn small', title: 'Open a copy in the editor as your own game (not a tutorial)',
            onclick: async () => {
              const p = await getProject(v.key).catch(() => null);
              if (!p || !confirm(`Open this ${title} as your project? (Save the one open now first if you want to keep it.)`)) return;
              close();
              closeTutorial();
              const copy = structuredClone(p);
              delete copy.tutorial;
              copy.name = `${title} — mine`;
              setProject(copy);
            },
          }, '🛠 Open as mine'),
          h('button', { class: 'btn small ghost', 'aria-label': 'Delete this one', onclick: async () => { if (confirm('Delete this one? It can’t be brought back.')) { await dropVersion(v.key); draw(); } } }, '🗑')),
      )) : [h('p', { class: 'hint' }, 'None yet.')]),
    );
  };
  draw();
  const close = sheet(`📂 My ${title} games`, list, { wide: true });
}
