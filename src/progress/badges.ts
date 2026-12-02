// progress/badges.ts
// ------------------------------------------------------------
// 🏅 THE BADGES, as data: what each is called, how it's earned (in a line, for 🏅 Your progress), and the moments it
// counts. Earning one gives Forge Coins (its `coins`), and nothing else: a badge never opens anything -- everything
// in PocketForge is open from the first day.
//
// How a badge counts (`by`):
//   'count'  the moments' counts added up (the default): "Finish 5 different lessons";
//   'days'   the different days the moments happened on: "Play a game on 3 different days";
//   'kinds'  how many of the moments have happened at all: "Do 6 different kinds of thing";
//   'level'  the level reached (no moments).
// A moment with an id counts each different thing once (the same lesson twice is one), so a badge can't be rushed by
// doing one thing over and over (progress/index.ts).
// ------------------------------------------------------------
import type { MomentId } from './index';

/** How a badge counts (see the header). */
export type BadgeBy = 'count' | 'days' | 'kinds' | 'level';

/** A badge: earned when what it counts reaches `count`. */
export interface BadgeDef {
  id: string;
  icon: string;
  name: string;
  /** How to earn it, in a line. */
  how: string;
  /** The moments it counts (none for a level). */
  moments: MomentId[];
  /** How many it needs. */
  count: number;
  /** How it counts them (left out: 'count'). */
  by?: BadgeBy;
  /** Forge Coins it gives, once. GAME TUNING (a first step 10, a habit 20, a long road 40, the longest 80). */
  coins: number;
}

/** Coins by how far a badge is. GAME TUNING. */
const FIRST = 10, HABIT = 20, ROAD = 40, LONGEST = 80;

/** 🏅 Every badge, in the order 🏅 Your progress lists them. */
export const BADGES: BadgeDef[] = [
  // 🎓 learning
  { id: 'lesson-1', icon: '⏱', name: 'First lesson', how: 'Finish a two-minute lesson.', moments: ['lesson.done'], count: 1, coins: FIRST },
  { id: 'lesson-5', icon: '📚', name: 'Lesson regular', how: 'Finish 5 different two-minute lessons.', moments: ['lesson.done'], count: 5, coins: HABIT },
  { id: 'lesson-8', icon: '🧠', name: 'Quick study', how: 'Finish 8 different two-minute lessons.', moments: ['lesson.done'], count: 8, coins: ROAD },
  { id: 'tutorial-1', icon: '🎓', name: 'Whole game', how: 'Finish a whole Academy tutorial.', moments: ['tutorial.done'], count: 1, coins: HABIT },
  { id: 'tutorial-3', icon: '🏆', name: 'Academy regular', how: 'Finish 3 different Academy tutorials.', moments: ['tutorial.done'], count: 3, coins: ROAD },
  // 🎮 making and playing
  { id: 'game-1', icon: '🌱', name: 'First game', how: 'Start a game of your own (＋ New game or a template).', moments: ['game.made'], count: 1, coins: FIRST },
  { id: 'game-5', icon: '🗂', name: 'Game shelf', how: 'Start 5 games of your own.', moments: ['game.made'], count: 5, coins: HABIT },
  { id: 'play-1', icon: '▶️', name: 'Press play', how: 'Play a game with ▶ Play.', moments: ['game.played'], count: 1, coins: FIRST },
  { id: 'days-3', icon: '📅', name: 'Three days', how: 'Play a game on 3 different days.', moments: ['game.played'], count: 3, by: 'days', coins: HABIT },
  { id: 'days-7', icon: '🗓', name: 'A week of games', how: 'Play a game on 7 different days.', moments: ['game.played'], count: 7, by: 'days', coins: ROAD },
  { id: 'export-1', icon: '📦', name: 'Shipped it', how: 'Export a game (.zip or a page to share).', moments: ['game.exported'], count: 1, coins: FIRST },
  { id: 'export-3', icon: '🚚', name: 'Out the door', how: 'Export 3 different games.', moments: ['game.exported'], count: 3, coins: HABIT },
  { id: 'room-5', icon: '🚪', name: 'Architect', how: 'Add 5 rooms to your games.', moments: ['room.made'], count: 5, coins: HABIT },
  { id: 'import-1', icon: '🖼', name: 'Bring your own', how: 'Import a picture, a sound or a model.', moments: ['asset.imported'], count: 1, coins: FIRST },
  { id: 'behaviour-5', icon: '🤖', name: 'Behaviour explorer', how: 'Put 5 different kinds of behaviour on nodes.', moments: ['behaviour.added'], count: 5, coins: HABIT },
  // 🧰 building your own tools
  { id: 'mechanic-1', icon: '🧩', name: 'Tinkerer', how: 'Save a mechanic to your Library.', moments: ['mechanic.saved'], count: 1, coins: FIRST },
  { id: 'mechanic-5', icon: '🧰', name: 'Toolbox', how: 'Save 5 different mechanics to your Library.', moments: ['mechanic.saved'], count: 5, coins: HABIT },
  { id: 'command-1', icon: '💬', name: 'Say it your way', how: 'Make a Say it command of your own.', moments: ['command.made'], count: 1, coins: FIRST },
  { id: 'command-10', icon: '🗣', name: 'Wordsmith', how: 'Make 10 different Say it commands.', moments: ['command.made'], count: 10, coins: ROAD },
  { id: 'say-10', icon: '🪄', name: 'Magic words', how: 'Do 10 Say it lines.', moments: ['say.done'], count: 10, coins: HABIT },
  { id: 'pack-1', icon: '🎁', name: 'Unboxed', how: 'Install a pack.', moments: ['pack.installed'], count: 1, coins: FIRST },
  { id: 'pack-3', icon: '🗃', name: 'Collector', how: 'Install 3 different packs.', moments: ['pack.installed'], count: 3, coins: HABIT },
  // 🤝 with the assistant, and checking
  { id: 'workflow-1', icon: '🤝', name: 'Teamwork', how: 'Finish a workflow with the Forge Assistant.', moments: ['workflow.done'], count: 1, coins: FIRST },
  { id: 'workflow-5', icon: '🧭', name: 'Co-pilot', how: 'Finish 5 different workflows with the Forge Assistant.', moments: ['workflow.done'], count: 5, coins: ROAD },
  { id: 'clean-1', icon: '✅', name: 'All clear', how: 'Check a game and find no problems.', moments: ['check.clean'], count: 1, coins: FIRST },
  { id: 'clean-5', icon: '🧼', name: 'Spotless', how: 'Check 5 different games and find no problems.', moments: ['check.clean'], count: 5, coins: HABIT },
  // 🌍 all of it
  {
    id: 'kinds-6', icon: '🌍', name: 'All-rounder', how: 'Do 6 different kinds of thing: learn, make, play, export, save, check…',
    moments: ['lesson.done', 'tutorial.done', 'game.made', 'game.played', 'game.exported', 'mechanic.saved', 'command.made', 'workflow.done', 'check.clean', 'pack.installed', 'room.made', 'asset.imported', 'behaviour.added', 'say.done'],
    count: 6, by: 'kinds', coins: ROAD,
  },
  { id: 'level-5', icon: '⭐', name: 'Level 5', how: 'Reach level 5.', moments: [], count: 5, by: 'level', coins: HABIT },
  { id: 'level-10', icon: '🌟', name: 'Level 10', how: 'Reach level 10.', moments: [], count: 10, by: 'level', coins: ROAD },
  { id: 'level-20', icon: '💫', name: 'Level 20', how: 'Reach level 20.', moments: [], count: 20, by: 'level', coins: LONGEST },
];

/** The badges by id. */
export const BADGE_MAP: Record<string, BadgeDef> = Object.fromEntries(BADGES.map((b) => [b.id, b]));
