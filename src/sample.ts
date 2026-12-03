// sample.ts
// ------------------------------------------------------------
// Starter projects: a blank one, and "Bug Catcher" 🐜 which shows
// off joystick movement, spawning, touching, score, variables and
// game over — all made with blocks.
// ------------------------------------------------------------
import type { Project } from './types';
import { PROJECT_VERSION } from './projectFormat';

/** Short random id, like "k3f9x2". */
export const uid = () => Math.random().toString(36).slice(2, 8);

export function blankProject(name = 'My Game'): Project {
  return {
    format: 'pocketforge',
    version: PROJECT_VERSION, // (a new game: 🧭 Auto for its emoji's Art faces, and every other newest way)
    name,
    settings: { width: 800, height: 400, background: '#2d3a2e', showScore: true },
    objects: [],
    scene: [],
    assets: [],
  };
}

/**
 * 🆕 An empty game of the maker's own (🏠 Home › ＋ New game › from scratch, File › 📄 New project): the built-in score
 * box is off until it's switched on (⚙️ Game › 🎮 Game & screen › Show score) -- Joshua, 2026-12-03, of a new game
 * showing "Score: 0" with nothing in it: "take it off by default… if it confuses me and I had to ask, it would a new
 * user as well". The samples, templates and lessons start from blankProject() as they always did.
 */
export function emptyGame(name = 'My Game'): Project {
  const p = blankProject(name);
  p.settings.showScore = false;
  return p;
}

export function bugCatcher(): Project {
  const p = blankProject('Bug Catcher');
  p.settings.background = '#3b5b33';

  p.objects = [
    {
      id: 'ant', name: 'Ant',
      sprite: { shape: 'emoji', emoji: '🐜', color: '#000000', w: 44, h: 44, facing: 180 },
      events: [
        { type: 'create', actions: [{ block: 'setVar', args: { name: 'hp', value: 3 } }] },
        {
          type: 'step', actions: [
            { block: 'joystick', args: { speed: 4 } },
            { block: 'keepInside', args: {} },
          ],
        },
        {
          type: 'collision', param: 'Bug', actions: [
            { block: 'destroyOther', args: {} },
            { block: 'addScore', args: { amount: 1 } },
            { block: 'beep', args: { pitch: 880, length: 0.08 } },
          ],
        },
        {
          type: 'collision', param: 'Spider', actions: [
            { block: 'destroyOther', args: {} },
            { block: 'addVar', args: { name: 'hp', amount: -1 } },
            { block: 'flash', args: { seconds: 0.5 } },
            { block: 'beep', args: { pitch: 160, length: 0.25 } },
            { block: 'message', args: { text: 'Ouch!', seconds: 0.8 } },
            { block: 'ifVar', args: { name: 'hp', value: 0 } },
            { block: 'gameOver', args: { text: 'Squished! 🕷️' } },
          ],
        },
      ],
    },
    {
      id: 'bug', name: 'Bug',
      sprite: { shape: 'emoji', emoji: '🐞', color: '#ff4444', w: 30, h: 30 },
      events: [
        { type: 'create', actions: [{ block: 'setSpeed', args: { h: 'random(-1.5, 1.5)', v: 'random(-1.5, 1.5)' } }] },
        { type: 'timer', param: '2', actions: [{ block: 'setSpeed', args: { h: 'random(-1.5, 1.5)', v: 'random(-1.5, 1.5)' } }] },
        { type: 'step', actions: [{ block: 'bounceEdges', args: {} }] },
      ],
    },
    {
      id: 'spider', name: 'Spider',
      sprite: { shape: 'emoji', emoji: '🕷️', color: '#222222', w: 40, h: 40 },
      events: [
        { type: 'step', actions: [{ block: 'moveTowardObject', args: { object: 'Ant', speed: 1.1 } }] },
      ],
    },
    {
      id: 'nest', name: 'Nest',
      sprite: { shape: 'emoji', emoji: '🪹', color: '#8a6a3a', w: 50, h: 50 },
      events: [
        { type: 'create', actions: [{ block: 'message', args: { text: 'Catch the bugs! 🐞', seconds: 2 } }] },
        { type: 'timer', param: '1.2', actions: [{ block: 'spawnRandom', args: { object: 'Bug' } }] },
        {
          type: 'timer', param: '5', actions: [
            { block: 'code', args: { code: '// A Custom code block example:\n// a spider crawls out of the nest\ngame.spawn("Spider", self.x, self.y);\n' } },
          ],
        },
      ],
    },
  ];

  p.scene = [
    { id: uid(), objectId: 'ant', x: 380, y: 180 },
    { id: uid(), objectId: 'nest', x: 730, y: 20 },
    { id: uid(), objectId: 'bug', x: 150, y: 100 },
    { id: uid(), objectId: 'bug', x: 600, y: 300 },
  ];
  return p;
}
