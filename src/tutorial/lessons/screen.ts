// tutorial/lessons/screen.ts
// ------------------------------------------------------------
// ⏱ THE TWO-MINUTE LESSONS, LISTED: a sheet of them (the events' 🎓, an event's ⋯ › 🎓 Learn, a card's 🎓), and a
// section of Help › 🎓 Academy. Each says what it teaches, how long it takes, and whether it's been done; ▶ starts it.
// While one runs: ↩ Back to my game. Something a lesson put aside and never gave back (another project opened over
// it): ↩ Bring back my game.
// In the Academy's own look (.academy, .acad-row…): no styles of its own.
// ------------------------------------------------------------
import { h, sheet } from '../../ui';
import { records } from '../academy';
import { giveBack, inLesson, lessonList, readAside, startLesson } from './run';
import type { LessonEntry } from './kit';

/** What a list of lessons is about: a topic ('events', 'behaviours', 'points', 'copies'), a kind of event, or a
 *  Feature Finder entry -- those lessons first. `finder`: words for a 🧭 Where is…? at the bottom. */
export interface LessonsFor { about?: string; event?: string; feature?: string; finder?: string }

/** The lessons a list is about, in order (the rest are "More lessons"). */
export function lessonsAbout(f: LessonsFor): LessonEntry[] {
  const all = lessonList();
  const first = all.filter((l) =>
    (f.event && l.events?.includes(f.event))
    || (f.feature && (l.feature === f.feature || l.also?.includes(f.feature)))
    || (f.about && l.topic === f.about));
  // (an event: the lesson on events themselves comes with it)
  if (f.event) { const ev = all.find((l) => l.id === 'lesson-events'); if (ev && !first.includes(ev)) first.push(ev); }
  return first;
}

/** One lesson's row: what it teaches, how long, done or not; ▶ Start. */
function lessonRow(l: LessonEntry, close: () => void): HTMLElement {
  const done = records().finished[l.id];
  const now = inLesson() === l.id;
  return h('div', { class: 'acad-row', 'data-lesson': l.id },
    h('span', { class: 'acad-ico' }, l.icon),
    h('span', { class: 'acad-main' },
      h('span', { class: 'acad-name' }, l.title, h('span', { class: 'acad-level' }, `⏱ ${l.minutes} min`)),
      h('span', { class: 'acad-blurb' }, l.about),
      (now || done) && h('span', { class: 'acad-status' }, now ? '▸ You’re in it now' : `✓ Done${done!.times > 1 ? ` ×${done!.times}` : ''}`)),
    h('span', { class: 'acad-acts' },
      h('button', { class: 'btn small primary', 'data-lesson-start': l.id, onclick: () => { close(); void startLesson(l.id); } }, now ? '↺ Again' : done ? '↺ Again' : '▶ Start')),
  );
}

/** ↩ While a lesson runs, back to the game it put aside; or bring back one a lesson put aside and never gave back. */
function backRow(close: () => void): HTMLElement | null {
  const now = inLesson();
  const aside = readAside();
  if (!now && !aside) return null;
  const title = now ? lessonList().find((l) => l.id === now)?.title ?? 'a lesson' : '';
  return h('div', { class: 'acad-row' },
    h('span', { class: 'acad-ico' }, '↩'),
    h('span', { class: 'acad-main' },
      h('span', { class: 'acad-name' }, now ? `You’re in a lesson: ${title}` : 'Your game is put aside'),
      h('span', { class: 'acad-blurb' }, now ? 'Your own game is put aside while it runs, and comes back as it was.' : 'A lesson put it aside and it hasn’t come back yet: bring it back.')),
    h('span', { class: 'acad-acts' },
      h('button', { class: 'btn small primary', onclick: () => { close(); void giveBack(); } }, now ? '↩ Back to my game' : '↩ Bring back my game')),
  );
}

/** The lessons, as rows: those a list is about first, then the rest under "More lessons". */
function rowsFor(f: LessonsFor, close: () => void): HTMLElement[] {
  const first = lessonsAbout(f);
  const rest = lessonList().filter((l) => !first.includes(l));
  return [
    ...first.map((l) => lessonRow(l, close)),
    ...(first.length && rest.length ? [h('div', { class: 'section-title small lessons-more' }, 'More lessons')] : []),
    ...rest.map((l) => lessonRow(l, close)),
  ];
}

/**
 * ⏱ The two-minute lessons in a sheet. `about` / `event` / `feature` put those first (the events' 🎓: { about:
 * 'events' }; an event's ⋯ › 🎓 Learn: { event: 'timer', finder: 'every seconds' }).
 */
export function openLessons(f: LessonsFor = {}): void {
  const body = h('div', { class: 'academy lessons' },
    h('p', { class: 'hint' }, 'One thing each, in a minute or three, on a tiny project of its own: your game is put aside while it runs, and comes back as it was.'),
    backRow(() => close()),
    rowsFor(f, () => close()),
    f.finder !== undefined && h('button', { class: 'btn small finder-btn', onclick: () => { close(); void import('../finder').then((m) => m.openFinder(f.finder ?? '')); } }, `🧭 Where is…?${f.finder ? ` “${f.finder}”` : ''}`),
  );
  const close = sheet(f.event || f.about === 'events' ? '🎓 Lessons on events' : '🎓 Two-minute lessons', body, { wide: true });
}

/** Help › 🎓 Academy's section of lessons (`close` closes the Academy). */
export function lessonsSection(close: () => void): HTMLElement {
  return h('div', { class: 'lessons-section' },
    h('div', { class: 'section-title' }, '⏱ Two-minute lessons'),
    h('p', { class: 'hint' }, 'One thing each, on a tiny project of its own: your game is put aside while it runs, and comes back as it was.'),
    backRow(close),
    lessonList().map((l) => lessonRow(l, close)),
  );
}
