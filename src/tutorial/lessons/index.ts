// tutorial/lessons/index.ts
// ------------------------------------------------------------
// ⏱ TWO-MINUTE LESSONS: one mechanic each, in 3 to 6 steps, on a tiny project of its own -- the maker's game is put
// aside while it runs and comes back as it was when it ends or is left (run.ts). Each is a tutorial of one lesson
// (types.ts), run by the Academy's own engine (engine.ts): coach card, ring, 🔎 Show me, 💡 hints, 🪄 Do it for me.
//
//   ⚡ Events as sentences   ✋ Make it draggable   🧲 Snap to a grid      📍 A turret on a hull
//   🔹 This copy or every copy   🗂 Tidy events   👆 Tap and follow the finger   ⏱ Every few seconds
//   🦴 Pose a 3D model
//
// For the rest of the editor:
//   LESSONS                  how each is listed: { id, icon, title, minutes, about, feature?, also?, events?, topic }
//   startLesson(id)          start one (with the editor up: it swaps the editor's project); false if it couldn't
//   lessonsFor(featureId)    the lessons a Feature Finder entry has ("🎓 2-minute lesson")
//   lessonsForEvent(type)    the lessons on a kind of event (an event's ⋯ › 🎓 Learn)
//   openLessons({ about })   the list in a sheet ('events': the events' 🎓)
//   lessonsSection(close)    Help › 🎓 Academy's section
//   inLesson(), leaveLessonFirst(), beforeLesson(records)   for the Academy, while one runs
// Importing this registers them with the engine (TUTORIALS), so a reload in the middle of one carries on: it has to
// be imported as the editor starts (academyScreen.ts imports it).
// ------------------------------------------------------------
import type { LessonDef, LessonEntry } from './kit';
import { registerLesson } from './run';
import { EVENTS_LESSON } from './events';
import { DRAGGABLE_LESSON } from './draggable';
import { GRID_LESSON } from './gridSnap';
import { TURRET_LESSON } from './turret';
import { COPIES_LESSON } from './copies';
import { TIDY_LESSON } from './tidy';
import { FINGER_LESSON } from './finger';
import { TIMER_LESSON } from './timer';
import { SAY_IT_LESSON } from './sayIt';
import { MECHANIC_LESSON } from './mechanic';
import { COMMAND_LESSON } from './command';
import { ASSISTANT_LESSON } from './assistant';
import { CHECK_LESSON } from './check';
import { POSE_LESSON } from './pose3d';

export type { LessonDef, LessonEntry } from './kit';
export { startLesson, inLesson, leaveLessonFirst, beforeLesson, giveBack, isLessonId, readAside } from './run';
export { openLessons, lessonsSection, lessonsAbout, type LessonsFor } from './screen';

/** Every lesson, as data: its listing and its tutorial (the test reads them; the order is the list's). */
export const LESSON_DEFS: LessonDef[] = [
  EVENTS_LESSON, DRAGGABLE_LESSON, GRID_LESSON, TURRET_LESSON, COPIES_LESSON, TIDY_LESSON, FINGER_LESSON, TIMER_LESSON,
  SAY_IT_LESSON, MECHANIC_LESSON, COMMAND_LESSON, ASSISTANT_LESSON, CHECK_LESSON, POSE_LESSON,
];

/** ⏱ The two-minute lessons, as they're listed (the Home screen, Help › 🎓, the Feature Finder). */
export const LESSONS: LessonEntry[] = LESSON_DEFS.map(registerLesson);

/** The lessons a Feature Finder entry has (finder.ts FEATURES' id): its "🎓 2-minute lesson". */
export function lessonsFor(featureId: string): LessonEntry[] {
  return LESSONS.filter((l) => l.feature === featureId || (l.also ?? []).includes(featureId));
}

/** The lessons on a kind of event (its type: 'timer', 'tapSelf'…). */
export function lessonsForEvent(type: string): LessonEntry[] {
  return LESSONS.filter((l) => (l.events ?? []).includes(type));
}
