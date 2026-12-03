// words/packs/native/blocksA.ts
// ------------------------------------------------------------
// 📘 Native words for the first half of the blocks: 🏃 Move, 🎨 Looks, 🎞 Animate, 🎥 Camera, 🔊 Sound, 🖌 Draw,
// 👗 Character, 🐜 Bug, 🧩 Shapes and 🔲 Grids. Each block is said first by its own label's words (the editor shows
// them: "set speed", "jump to x … y …"), then by the plain ways people say the same ("move right at speed 3",
// "stop moving"). A box nobody says keeps the block's own value; a choice is said by words of its own, an entry
// for each way that matters ("loop the sound music" is Play sound, played over and over).
//
// HOW THEY'RE WRITTEN (the grammar is words/types.ts's):
//   • words like "the", "a", "it", "my" are [optional]: Say it skips them in a sentence anyway;
//   • a check that stops the rest of the event starts "only continue if", as the block does: a sentence that starts
//     with "if" is an If section in Say it, never a check;
//   • a box said with a turn of its own has `map`: "move left at speed 3" is a speed of -3 ('negate');
//   • `says` is the sentence Read it back makes (words/readBack.ts), and one of the entry's phrases reads it again;
//   • `tests` are sentences for the test project (nodes Ship, Rock, Bullet, Coin, Player; sounds pop, hit, music;
//     Ship's variables hp, ammo, speed; the table Loot -- and a path Track, Ship's animations walk and idle), said in
//     Ship's Every frame: each makes its block with the boxes it lists -- what the sentence says, and the entry's own
//     fixed boxes. scripts/test-words-a.mts checks each against its phrases, and says it back.
// ------------------------------------------------------------
import type { Args } from '../../../ops/types';
import { BODY_CONTROL_LIST } from '../../../ccbsControls';
import type { PackPart, Role, Slot, WordEntry } from '../../types';

/** A test: what's said, and the boxes it sets (the entry's own fixed boxes are added to them). */
type T = [say: string, args?: Args];

/** One entry of a block's words. `n` is its number for that block: kept, never reused (its id is native/block/<id>/<n>). */
function block(id: string, n: number, e: { args?: Args; phrases: string[]; slots?: Record<string, Slot>; says: string; tests: T[] }): WordEntry {
  return {
    id: `native/block/${id}/${n}`,
    target: e.args ? { kind: 'block', id, args: e.args } : { kind: 'block', id },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, args]) => ({ say, make: { kind: 'block' as const, id, args: { ...(e.args ?? {}), ...(args ?? {}) } } })),
  };
}
/** A slot: its role, and what else it says (its box when its name isn't the box's, a default, a map). */
const S = (role: Role, more: Omit<Slot, 'role'> = {}): Slot => ({ role, ...more });
/** "[at speed 3]": the words round a speed that may be left out. */
const AT_SPEED = '[[at] [a] speed [of] {speed}]';
/** "[turning 5 degrees a frame]". */
const TURNING = '[turning {turn} [degrees] [(a|per|each) frame]]';
/** Whose a Character block changes: a node's (every one of it), or, not said, this one's. */
const WHO = S('node', { default: '' });

// ============================================================
// 🏃 Move
// ============================================================
const MOVE: WordEntry[] = [
  block('setSpeed', 1, {
    phrases: ['set [the] speed [to] {h} [right] [and] {v} [down]', 'set [the] (horizontal|sideways) speed [to] {h} and [the] (vertical|downward) speed [to] {v}'],
    slots: { h: S('number'), v: S('number') },
    says: 'set the speed to {h} right and {v} down',
    tests: [['set the speed to 3 right and 2 down', { h: 3, v: 2 }], ['set speed 4 1', { h: 4, v: 1 }]],
  }),
  block('setSpeed', 2, {
    args: { v: 0 },
    phrases: ['(move|go|head) right at [a] speed [of] {h}', '(move|go) [to the] right [with] speed {h}'],
    slots: { h: S('number') },
    says: 'move right at speed {h}',
    tests: [['move right at speed 3', { h: 3 }]],
  }),
  block('setSpeed', 3, {
    args: { v: 0 },
    phrases: ['(move|go|head) left at [a] speed [of] {h}', '(move|go) [to the] left [with] speed {h}'],
    slots: { h: S('number', { map: 'negate' }) },
    says: 'move left at speed {h}',
    tests: [['move left at speed 3', { h: -3 }]],
  }),
  block('setSpeed', 4, {
    args: { h: 0 },
    phrases: ['(move|go|head) down at [a] speed [of] {v}', 'fall at [a] speed [of] {v}'],
    slots: { v: S('number') },
    says: 'move down at speed {v}',
    tests: [['move down at speed 2', { v: 2 }], ['fall at a speed of 5', { v: 5 }]],
  }),
  block('setSpeed', 5, {
    args: { h: 0 },
    phrases: ['(move|go|head) up at [a] speed [of] {v}', '(rise|float up) at [a] speed [of] {v}'],
    slots: { v: S('number', { map: 'negate' }) },
    says: 'move up at speed {v}',
    tests: [['go up at speed 2', { v: -2 }]],
  }),
  block('setSpeed', 6, {
    args: { h: 0, v: 0 },
    phrases: ['stop moving', 'stand still', '(halt|freeze) [in place]'],
    says: 'stop moving',
    tests: [['stop moving'], ['stand still']],
  }),

  block('moveBy', 1, {
    phrases: ['move by [x] {dx} [and] [y] {dy}', '(shift|nudge) [it] by [x] {dx} [and] [y] {dy}'],
    slots: { dx: S('number'), dy: S('number') },
    says: 'move by x {dx} y {dy}',
    tests: [['move by x 5 y 2', { dx: 5, dy: 2 }], ['nudge it by 10 20', { dx: 10, dy: 20 }]],
  }),
  block('moveBy', 2, {
    args: { dy: 0 },
    phrases: ['move {dx} [pixels] [to the] right', 'move right [by] {dx} [pixels]'],
    slots: { dx: S('number') },
    says: 'move right by {dx} pixels',
    tests: [['move 10 pixels to the right', { dx: 10 }], ['move right by 4', { dx: 4 }]],
  }),
  block('moveBy', 3, {
    args: { dy: 0 },
    phrases: ['move {dx} [pixels] [to the] left', 'move left [by] {dx} [pixels]'],
    slots: { dx: S('number', { map: 'negate' }) },
    says: 'move left by {dx} pixels',
    tests: [['move left by 6 pixels', { dx: -6 }]],
  }),
  block('moveBy', 4, {
    args: { dx: 0 },
    phrases: ['move {dy} [pixels] down', 'move down [by] {dy} [pixels]'],
    slots: { dy: S('number') },
    says: 'move down by {dy} pixels',
    tests: [['move down by 3', { dy: 3 }]],
  }),
  block('moveBy', 5, {
    args: { dx: 0 },
    phrases: ['move {dy} [pixels] up', 'move up [by] {dy} [pixels]'],
    slots: { dy: S('number', { map: 'negate' }) },
    says: 'move up by {dy} pixels',
    tests: [['move 8 pixels up', { dy: -8 }]],
  }),

  block('jumpTo', 1, {
    phrases: ['jump to [x] {x} [and] [y] {y}', '(go|move|teleport) to [x] {x} [and] [y] {y}', '(set|put) [the] position [to] [x] {x} [and] [y] {y}'],
    slots: { x: S('number'), y: S('number') },
    says: 'jump to x {x} y {y}',
    tests: [['jump to x 100 y 200', { x: 100, y: 200 }], ['teleport to 50 60', { x: 50, y: 60 }]],
  }),
  block('jumpRandom', 1, {
    phrases: ['jump to [a] random (spot|place|position)', '(go|move|teleport) [to] [a] random (spot|place|position)', '(go|teleport) somewhere random'],
    says: 'jump to a random spot',
    tests: [['jump to a random spot'], ['teleport somewhere random']],
  }),

  block('joystick', 1, {
    phrases: [`move with [the] [left] joystick ${AT_SPEED}`, 'control [it] with [the] [left] joystick [at [a] speed [of] {speed}]'],
    slots: { speed: S('number', { default: 4 }) },
    says: 'move with the joystick [at speed {speed}]',
    tests: [['move with the joystick at speed 5', { speed: 5 }], ['move with the joystick']],
  }),
  block('joystick', 2, {
    args: { stick: 'right' },
    phrases: [`move with [the] right joystick ${AT_SPEED}`, 'control [it] with [the] right joystick [at [a] speed [of] {speed}]'],
    slots: { speed: S('number', { default: 4 }) },
    says: 'move with the right joystick [at speed {speed}]',
    tests: [['move with the right joystick at speed 6', { speed: 6 }]],
  }),
  block('joySpeed', 1, {
    phrases: ['walk with [the] [left] joystick [at] [a] speed [of] {speed}', '(move|walk) using [the] [left] joystick [at] [a] speed [of] {speed}'],
    slots: { speed: S('number') },
    says: 'walk with the joystick at speed {speed}',
    tests: [['walk with the joystick at speed 3', { speed: 3 }]],
  }),
  block('joySpeed', 2, {
    args: { how: 'side' },
    phrases: ['walk (left and right|sideways) with [the] [left] joystick [at] [a] speed [of] {speed}', 'walk with [the] [left] joystick (left and right|sideways) [only] [at] [a] speed [of] {speed}'],
    slots: { speed: S('number') },
    says: 'walk left and right with the joystick at speed {speed}',
    tests: [['walk left and right with the joystick at speed 4', { speed: 4 }]],
  }),
  block('joySpeed', 3, {
    args: { stick: 'right' },
    phrases: ['walk with [the] right joystick [at] [a] speed [of] {speed}', '(move|walk) using [the] right joystick [at] [a] speed [of] {speed}'],
    slots: { speed: S('number') },
    says: 'walk with the right joystick at speed {speed}',
    tests: [['walk with the right joystick at speed 3', { speed: 3 }]],
  }),
  block('jump2d', 1, {
    phrases: ['jump [up] [[with] [a] [(power|strength)] [of] {power}]', '(do|make) [a] jump [[with] [a] [(power|strength)] [of] {power}]'],
    slots: { power: S('number', { default: 10 }) },
    says: 'jump [with power {power}]',
    tests: [['jump with power 12', { power: 12 }], ['jump']],
  }),
  block('followFinger', 1, {
    phrases: [`follow [the] (finger|mouse|pointer) ${AT_SPEED}`, `(go|move) (toward|towards) [the] (finger|mouse|pointer) ${AT_SPEED}`],
    slots: { speed: S('number', { default: 5 }) },
    says: 'follow the finger [at speed {speed}]',
    tests: [['follow the finger at speed 4', { speed: 4 }], ['move towards the mouse']],
  }),
  block('moveTowardObject', 1, {
    phrases: [`move (toward|towards) [the] [(nearest|closest)] {object} ${AT_SPEED}`, `(chase|follow|go after) [the] [(nearest|closest)] {object} ${AT_SPEED}`],
    slots: { object: S('node'), speed: S('number', { default: 2 }) },
    says: 'move toward the {object} [at speed {speed}]',
    tests: [['move toward the Player at speed 3', { object: 'Player', speed: 3 }], ['chase the nearest Coin', { object: 'Coin' }]],
  }),

  block('setDirSpeed', 1, {
    phrases: ['set [the] direction [to] {dir} [degrees] [and] [the] speed [to] {speed}', 'move (in|at) direction {dir} [degrees] at [a] speed [of] {speed}'],
    slots: { dir: S('degrees'), speed: S('number') },
    says: 'set the direction to {dir} degrees and the speed to {speed}',
    tests: [['set the direction to 90 and the speed to 4', { dir: 90, speed: 4 }], ['move in direction 45 at speed 3', { dir: 45, speed: 3 }]],
  }),
  block('turnBy', 2, {
    phrases: ['turn left [by] {deg} [degrees]', 'turn {deg} [degrees] [to the] left'],
    slots: { deg: S('degrees') },
    says: 'turn left by {deg} degrees',
    tests: [['turn left 90 degrees', { deg: 90 }]],
  }),
  block('turnBy', 3, {
    phrases: ['turn right [by] {deg} [degrees]', 'turn {deg} [degrees] [to the] right'],
    slots: { deg: S('degrees', { map: 'negate' }) },
    says: 'turn right by {deg} degrees',
    tests: [['turn right by 45', { deg: -45 }]],
  }),
  block('turnBy', 1, {
    phrases: ['turn [the] direction by {deg} [degrees]', 'change [the] direction by {deg} [degrees]'],
    slots: { deg: S('degrees') },
    says: 'turn the direction by {deg} degrees',
    tests: [['turn the direction by 30 degrees', { deg: 30 }]],
  }),
  block('pointToObject', 1, {
    phrases: ['point [the] direction (at|toward|towards) [the] [(nearest|closest)] {object}', '(head|set [the] direction) (toward|towards) [the] [(nearest|closest)] {object}'],
    slots: { object: S('node') },
    says: 'point the direction at the {object}',
    tests: [['point the direction at the nearest Rock', { object: 'Rock' }], ['head towards the Coin', { object: 'Coin' }]],
  }),
  block('pointToFinger', 1, {
    phrases: [`point [the] direction at [the] (finger|mouse|pointer) ${TURNING}`, `head (toward|towards) [the] (finger|mouse|pointer) ${TURNING}`],
    slots: { turn: S('degrees', { default: 0 }) },
    says: 'point the direction at the finger [turning {turn} degrees a frame]',
    tests: [['point the direction at the finger'], ['point the direction at the finger turning 5 degrees a frame', { turn: 5 }]],
  }),
  block('dirFromAngle', 1, {
    phrases: [`move where it faces ${AT_SPEED}`, `(move|go) (forward|forwards|ahead) ${AT_SPEED}`, 'set [the] direction to [the] angle'],
    slots: { speed: S('number', { default: '' }) },
    says: 'move where it faces [at speed {speed}]',
    tests: [['move where it faces'], ['move forward at speed 3', { speed: 3 }]],
  }),
  block('thrustJoystick', 1, {
    phrases: [
      'thrust with [the] [left] joystick [[with] [a] (power|push) [of] {power}] [[and] [with] friction {friction}] [[and] [a] top speed [of] {max}]',
      '(glide|fly) with [the] [left] joystick [[with] [a] (power|push) [of] {power}] [[and] [with] friction {friction}]',
    ],
    slots: { power: S('number', { default: 0.15 }), friction: S('number', { default: 0.01 }), max: S('number', { default: 6 }) },
    says: 'thrust with the joystick [with a push of {power}] [and friction {friction}] [and a top speed of {max}]',
    tests: [['thrust with the joystick'], ['thrust with the joystick with a push of 0.2 and friction 0.05', { power: 0.2, friction: 0.05 }]],
  }),
  block('thrustJoystick', 2, {
    args: { stick: 'right' },
    phrases: ['thrust with [the] right joystick [[with] [a] (power|push) [of] {power}] [[and] [with] friction {friction}]', '(glide|fly) with [the] right joystick [[with] [a] (power|push) [of] {power}] [[and] [with] friction {friction}]'],
    slots: { power: S('number', { default: 0.15 }), friction: S('number', { default: 0.01 }) },
    says: 'thrust with the right joystick [with a push of {power}] [and friction {friction}]',
    tests: [['thrust with the right joystick']],
  }),
  block('moveWithFinger', 1, {
    phrases: ['move with [the] finger [smoothly]', '(follow|go with) [the] drag', 'move as [the] finger (moves|drags)'],
    says: 'move with the finger',
    tests: [['move with the finger'], ['follow the drag']],
  }),
  block('moveWithFinger', 2, {
    args: { snap: ' cell by cell' },
    phrases: ['move with [the] finger cell by cell', 'snap to [the] (cell|grid square) under [the] finger'],
    says: 'move with the finger cell by cell',
    tests: [['move with the finger cell by cell']],
  }),
  block('pathTo', 1, {
    phrases: [`find [a] way to [the] [(nearest|closest)] {target} [(round|around) [the] (solid tiles|walls)] ${AT_SPEED}`, `(pathfind|navigate) to [the] [(nearest|closest)] {target} ${AT_SPEED}`],
    slots: { target: S('node'), speed: S('number', { default: 2 }) },
    says: 'find a way to the {target} [at speed {speed}]',
    tests: [['find a way to the Player', { target: 'Player' }], ['navigate to the nearest Coin at speed 3', { target: 'Coin', speed: 3 }]],
  }),
  block('pathTo', 2, {
    args: { ways: '4' },
    phrases: [`find [a] way to [the] [(nearest|closest)] {target} (without diagonals|4 ways|in 4 directions) ${AT_SPEED}`, `(pathfind|navigate) to [the] [(nearest|closest)] {target} (without diagonals|4 ways|in 4 directions) ${AT_SPEED}`],
    slots: { target: S('node'), speed: S('number', { default: 2 }) },
    says: 'find a way to the {target} without diagonals [at speed {speed}]',
    tests: [['find a way to the Player without diagonals', { target: 'Player' }]],
  }),
  block('tankDrive', 1, {
    phrases: [`tank drive with [the] [left] joystick ${AT_SPEED} [[and] turning {turn} [degrees] [(a|per|each) frame]]`, `drive like [a] tank [with [the] [left] joystick] ${AT_SPEED}`],
    slots: { speed: S('number', { default: 2 }), turn: S('degrees', { default: 3 }) },
    says: 'tank drive with the joystick [at speed {speed}] [turning {turn} degrees a frame]',
    tests: [['tank drive with the joystick at speed 3', { speed: 3 }], ['drive like a tank']],
  }),
  block('tankDrive', 2, {
    args: { stick: 'right' },
    phrases: [`tank drive with [the] right joystick ${AT_SPEED} [[and] turning {turn} [degrees] [(a|per|each) frame]]`, `drive like [a] tank with [the] right joystick ${AT_SPEED}`],
    slots: { speed: S('number', { default: 2 }), turn: S('degrees', { default: 3 }) },
    says: 'tank drive with the right joystick [at speed {speed}] [turning {turn} degrees a frame]',
    tests: [['tank drive with the right joystick']],
  }),
  block('tankDrive', 3, {
    args: { mode: 'tank' },
    phrases: [`[tank] drive with tank controls ${AT_SPEED}`, `tank drive with [the] [left] joystick using tank controls ${AT_SPEED}`],
    slots: { speed: S('number', { default: 2 }) },
    says: 'drive with tank controls [at speed {speed}]',
    tests: [['drive with tank controls at speed 2', { speed: 2 }]],
  }),
  block('tankDrive', 4, {
    args: { mode: 'point' },
    phrases: [`[tank] drive (to|toward|towards) where [the] joystick points ${AT_SPEED}`, `tank drive with [the] [left] joystick pointing where to go ${AT_SPEED}`],
    slots: { speed: S('number', { default: 2 }) },
    says: 'drive to where the joystick points [at speed {speed}]',
    tests: [['drive to where the joystick points']],
  }),
  block('steerJoystick', 1, {
    phrases: [`steer with [the] [left] joystick ${TURNING} [[and] (pushing|push|power) {power}]`, '(drive|steer) like [a] car [with [the] [left] joystick]'],
    slots: { turn: S('degrees', { default: 4 }), power: S('number', { default: 0.15 }) },
    says: 'steer with the joystick [turning {turn} degrees a frame] [and pushing {power}]',
    tests: [['steer with the joystick'], ['steer with the joystick turning 6 degrees a frame', { turn: 6 }]],
  }),
  block('steerJoystick', 2, {
    args: { stick: 'right' },
    phrases: [`steer with [the] right joystick ${TURNING} [[and] (pushing|push|power) {power}]`, '(drive|steer) like [a] car with [the] right joystick'],
    slots: { turn: S('degrees', { default: 4 }), power: S('number', { default: 0.15 }) },
    says: 'steer with the right joystick [turning {turn} degrees a frame] [and pushing {power}]',
    tests: [['steer with the right joystick']],
  }),
  block('steerJoystick', 3, {
    args: { reverse: 'no' },
    phrases: ['steer with [the] [left] joystick (without|with no) reverse', 'steer like asteroids'],
    says: 'steer with the joystick without reverse',
    tests: [['steer with the joystick without reverse'], ['steer like Asteroids']],
  }),

  block('gravity', 1, {
    phrases: ['set [the] gravity [to] {g}', '(use|add) gravity [of] {g}'],
    slots: { g: S('number') },
    says: 'set the gravity to {g}',
    tests: [['set the gravity to 0.5', { g: 0.5 }]],
  }),
  block('gravity', 2, {
    args: { g: 0 },
    phrases: ['(turn|switch) off [the] gravity', 'no [more] gravity'],
    says: 'turn off the gravity',
    tests: [['turn off the gravity'], ['no more gravity']],
  }),
  block('bounceEdges', 1, {
    phrases: ['bounce off [the] [screen] edges', 'bounce off [the] (walls|sides) [of [the] screen]', 'bounce (at|on) [the] edges [of [the] screen]'],
    says: 'bounce off the screen edges',
    tests: [['bounce off the screen edges'], ['bounce off the walls']],
  }),
  block('wrapEdges', 1, {
    phrases: ['wrap (around|round) [the] [screen] edges', 'wrap (around|round) [the] screen', 'come back (on|from) [the] other side'],
    says: 'wrap around the screen edges',
    tests: [['wrap around the screen edges'], ['wrap around the screen']],
  }),
  block('keepInside', 1, {
    phrases: ['stay (inside|in|on) [the] screen', 'keep [it] (inside|in|on) [the] screen', "(don't|do not) (leave|go off) [the] screen"],
    says: 'stay inside the screen',
    tests: [['stay inside the screen'], ["don't leave the screen"]],
  }),
  block('followPath', 1, {
    phrases: [`follow [the] path {path} ${AT_SPEED}`, `(go|move) along [the] path {path} ${AT_SPEED}`],
    slots: { path: S('path'), speed: S('number', { default: 2 }) },
    says: 'follow the path {path} [at speed {speed}]',
    tests: [['follow the path Track', { path: 'Track' }]],
  }),
  block('followPath', 2, {
    args: { mode: 'loop' },
    phrases: [`follow [the] path {path} ${AT_SPEED} (in [a] loop|on [a] loop|round and round|again and again)`, `loop (along|round|around) [the] path {path} ${AT_SPEED}`],
    slots: { path: S('path'), speed: S('number', { default: 2 }) },
    says: 'follow the path {path} [at speed {speed}] in a loop',
    tests: [['follow the path Track in a loop', { path: 'Track' }]],
  }),
  block('followPath', 3, {
    args: { mode: 'back' },
    phrases: [`follow [the] path {path} ${AT_SPEED} back and forth`, `patrol [along] [the] path {path} ${AT_SPEED}`],
    slots: { path: S('path'), speed: S('number', { default: 2 }) },
    says: 'follow the path {path} [at speed {speed}] back and forth',
    tests: [['patrol along the path Track', { path: 'Track' }]],
  }),
  block('stopPath', 1, {
    phrases: ['stop following [(the|its)] path', '(leave|get off) [(the|its)] path'],
    says: 'stop following its path',
    tests: [['stop following the path']],
  }),
  block('jump3d', 1, {
    phrases: ['jump [up] [[with] [a] [(power|strength)] [of] {power}] in [the] 3d [room]', '3d jump [[with] [a] [(power|strength)] [of] {power}]'],
    slots: { power: S('number', { default: 8 }) },
    says: 'jump up [with power {power}] in 3D',
    tests: [['jump up in 3D'], ['jump with power 10 in the 3D room', { power: 10 }]],
  }),
  block('setZ', 1, {
    phrases: ['set [the] height off [the] (floor|ground) [to] {z}', '(lift|raise) [it] [up] {z} [pixels] off [the] (floor|ground)', 'float {z} [pixels] (above|off) [the] (floor|ground)'],
    slots: { z: S('number') },
    says: 'set the height off the floor to {z}',
    tests: [['set the height off the floor to 40', { z: 40 }], ['lift it 20 pixels off the ground', { z: 20 }]],
  }),
  block('aimFinger', 1, {
    phrases: [`face [the] (finger|mouse|pointer) ${TURNING}`, `(aim|look|point) at [the] (finger|mouse|pointer) ${TURNING}`],
    slots: { turn: S('degrees', { default: 8 }) },
    says: 'face the finger [turning {turn} degrees a frame]',
    tests: [['face the finger'], ['aim at the mouse turning 4 degrees a frame', { turn: 4 }]],
  }),
  block('aimFinger', 2, {
    args: { when: 'down' },
    phrases: [`face [the] touching finger ${TURNING}`, `face [the] finger only (with [a] finger down|on touch) ${TURNING}`],
    slots: { turn: S('degrees', { default: 8 }) },
    says: 'face the touching finger [turning {turn} degrees a frame]',
    tests: [['face the touching finger'], ['face the finger only on touch']],
  }),
  block('wander', 1, {
    phrases: [`wander [around] ${AT_SPEED}`, `(roam|explore) [around] ${AT_SPEED}`],
    slots: { speed: S('number', { default: 1 }) },
    says: 'wander [at speed {speed}]',
    tests: [['wander'], ['wander around at speed 3', { speed: 3 }]],
  }),
  block('wander', 2, {
    args: { speed: 0.6 },
    phrases: ['(wander|roam|explore) [around] slowly', 'slowly (wander|roam|explore) [around]'],
    says: 'wander slowly',
    tests: [['wander slowly']],
  }),
  block('wander', 3, {
    args: { speed: 2 },
    phrases: ['(wander|roam|explore) [around] (fast|quickly)', 'quickly (wander|roam|explore) [around]'],
    says: 'wander fast',
    tests: [['wander quickly']],
  }),
  block('wander', 4, {
    args: { stay: 'home' },
    phrases: [`wander (near|around|close to) [its] home [within {radius} [pixels]] ${AT_SPEED}`, 'stay (near|close to) [its] home [within {radius} [pixels]]'],
    slots: { radius: S('number', { default: 200 }), speed: S('number', { default: 1 }) },
    says: 'wander near home [within {radius} pixels] [at speed {speed}]',
    tests: [['wander near home within 150 pixels', { radius: 150 }]],
  }),
  block('wander', 5, {
    args: { stay: 'free' },
    phrases: [`wander anywhere ${AT_SPEED}`, 'wander (freely|off [the] screen)'],
    slots: { speed: S('number', { default: 1 }) },
    says: 'wander anywhere [at speed {speed}]',
    tests: [['wander anywhere']],
  }),
  block('flock', 1, {
    args: { toward: 'player' },
    phrases: [`flock with [the] {object} (toward|towards) [the] player ${AT_SPEED}`, `(flock|swarm) (toward|towards) [the] player with [the] {object} ${AT_SPEED}`],
    slots: { object: S('node'), speed: S('number', { default: 2 }) },
    says: 'flock with the {object} toward the player [at speed {speed}]',
    tests: [['flock with the Coin towards the player', { object: 'Coin' }]],
  }),
  block('flock', 2, {
    phrases: [`flock with [the] {object} (toward|towards) [the] {toward} ${AT_SPEED}`, `(flock|swarm) (toward|towards) [the] {toward} with [the] {object} ${AT_SPEED}`],
    slots: { object: S('node'), toward: S('who'), speed: S('number', { default: 2 }) },
    says: 'flock with the {object} toward the {toward} [at speed {speed}]',
    tests: [['flock with the Rock toward the Ship', { object: 'Rock', toward: 'Ship' }]],
  }),
  block('flock', 3, {
    args: { toward: '' },
    phrases: [`flock [together] with [the] {object} ${AT_SPEED}`, `swarm [together] with [the] {object} ${AT_SPEED}`],
    slots: { object: S('node'), speed: S('number', { default: 2 }) },
    says: 'flock together with the {object} [at speed {speed}]',
    tests: [['flock together with the Coin', { object: 'Coin' }]],
  }),
  block('flock', 4, {
    args: { object: '', toward: '' },
    phrases: ['flock [together] with [(its|my)] own kind', '(flock|swarm) together'],
    says: 'flock together with its own kind',
    tests: [['flock together']],
  }),
  block('flock', 5, {
    args: { object: '', toward: 'player' },
    phrases: [`flock [together] with [(its|my)] own kind (toward|towards) [the] player ${AT_SPEED}`, `(flock|swarm) (toward|towards) [the] player with [(its|my)] own kind ${AT_SPEED}`],
    slots: { speed: S('number', { default: 2 }) },
    says: 'flock with its own kind toward the player [at speed {speed}]',
    tests: [['flock with its own kind toward the player']],
  }),
  block('aimNearest', 1, {
    phrases: [`face [the] [(nearest|closest)] {object} [within {range} [pixels]] ${TURNING}`, `(aim|look|point) at [the] [(nearest|closest)] {object} [within {range} [pixels]] ${TURNING}`],
    slots: { object: S('node'), range: S('number', { default: 0 }), turn: S('degrees', { default: 6 }) },
    says: 'face the nearest {object} [within {range} pixels] [turning {turn} degrees a frame]',
    tests: [['face the nearest Rock', { object: 'Rock' }], ['aim at the closest Coin within 300 pixels', { object: 'Coin', range: 300 }]],
  }),
  block('aimNearest', 2, {
    args: { which: 'farthest' },
    phrases: [`face [the] (farthest|furthest) {object} [within {range} [pixels]] ${TURNING}`, `(aim|look|point) at [the] (farthest|furthest) {object} [within {range} [pixels]] ${TURNING}`],
    slots: { object: S('node'), range: S('number', { default: 0 }), turn: S('degrees', { default: 6 }) },
    says: 'face the farthest {object} [within {range} pixels] [turning {turn} degrees a frame]',
    tests: [['face the farthest Rock', { object: 'Rock' }]],
  }),
  block('aimNearest', 3, {
    args: { which: 'random' },
    phrases: [`face [a] random {object} [within {range} [pixels]] ${TURNING}`, `(aim|look|point) at [a] random {object} [within {range} [pixels]] ${TURNING}`],
    slots: { object: S('node'), range: S('number', { default: 0 }), turn: S('degrees', { default: 6 }) },
    says: 'face a random {object} [within {range} pixels] [turning {turn} degrees a frame]',
    tests: [['face a random Coin', { object: 'Coin' }]],
  }),
  block('ifAimed', 1, {
    phrases: ['only continue if aimed at [the] [(nearest|closest)] {target} [within {deg} [degrees]]', 'only (go on|carry on) if aimed at [the] [(nearest|closest)] {target} [within {deg} [degrees]]'],
    slots: { target: S('node'), deg: S('degrees', { default: 10 }) },
    says: 'only continue if aimed at the {target} [within {deg} degrees]',
    tests: [['only continue if aimed at the Rock', { target: 'Rock' }], ['only continue if aimed at the nearest Player within 5 degrees', { target: 'Player', deg: 5 }]],
  }),
  block('ifAimed', 2, {
    args: { target: '' },
    phrases: ['only continue if aimed at [the] (finger|mouse|pointer) [within {deg} [degrees]]', 'only (go on|carry on) if aimed at [the] (finger|mouse|pointer) [within {deg} [degrees]]'],
    slots: { deg: S('degrees', { default: 10 }) },
    says: 'only continue if aimed at the finger [within {deg} degrees]',
    tests: [['only continue if aimed at the finger']],
  }),
  block('shootForward', 1, {
    phrases: [
      `(shoot|fire) [(a|an)] {object} where (it faces|I face|it points) ${AT_SPEED} [with [a] spread [of] {spread} [degrees]]`,
      `(shoot|fire) [(a|an)] {object} (forward|forwards|ahead|straight ahead) ${AT_SPEED} [with [a] spread [of] {spread} [degrees]]`,
      `(shoot|fire) [(a|an)] {object} ${AT_SPEED} [with [a] spread [of] {spread} [degrees]]`,
    ],
    slots: { object: S('node'), speed: S('number', { default: 8 }), spread: S('degrees', { default: 0 }) },
    says: 'shoot a {object} where it faces [at speed {speed}] [with a spread of {spread} degrees]',
    tests: [['shoot a Bullet', { object: 'Bullet' }], ['fire a Bullet forward at speed 12', { object: 'Bullet', speed: 12 }]],
  }),
  block('walkToward', 1, {
    phrases: ['walk (toward|towards|to) [the] [(nearest|closest)] {object}', 'walk over to [the] [(nearest|closest)] {object}'],
    slots: { object: S('node') },
    says: 'walk toward the {object}',
    tests: [['walk toward the Coin', { object: 'Coin' }]],
  }),
  block('walkToward', 2, {
    args: { how: 'run' },
    phrases: ['run (toward|towards|to) [the] [(nearest|closest)] {object}', 'run over to [the] [(nearest|closest)] {object}'],
    slots: { object: S('node') },
    says: 'run toward the {object}',
    tests: [['run to the nearest Coin', { object: 'Coin' }]],
  }),
  block('walkDir', 1, {
    phrases: ['walk [in] [(the|a)] direction {dir} [degrees]', 'walk at {dir} degrees'],
    slots: { dir: S('degrees') },
    says: 'walk in direction {dir} degrees',
    tests: [['walk in direction 45', { dir: 45 }]],
  }),
  block('walkDir', 2, {
    phrases: ['walk {dir}', 'walk to the {dir}'],
    slots: { dir: S('direction') },
    says: 'walk {dir}',
    tests: [['walk left', { dir: 180 }]],
  }),
  block('walkDir', 3, {
    args: { how: 'run' },
    phrases: ['run [in] [(the|a)] direction {dir} [degrees]', 'run at {dir} degrees'],
    slots: { dir: S('degrees') },
    says: 'run in direction {dir} degrees',
    tests: [['run in direction 30', { dir: 30 }]],
  }),
  block('walkDir', 4, {
    args: { how: 'run' },
    phrases: ['run {dir}', 'run to the {dir}'],
    slots: { dir: S('direction') },
    says: 'run {dir}',
    tests: [['run right', { dir: 0 }]],
  }),
  block('walkJoystick', 1, {
    phrases: ['walk with [the] joystick [at its own pace]', 'walk (by|on) [its] own (legs|feet) with [the] joystick'],
    says: 'walk with the joystick at its own pace',
    tests: [['walk with the joystick']],
  }),
  block('walkJoystick', 2, {
    args: { how: 'run' },
    phrases: ['run with [the] joystick [at its own pace]', 'run (by|on) [its] own (legs|feet) with [the] joystick'],
    says: 'run with the joystick at its own pace',
    tests: [['run with the joystick']],
  }),
  block('walkJoystick', 3, {
    args: { ways: 'side' },
    phrases: ['walk (left and right|sideways) with [the] joystick [at its own pace]', 'walk with [the] joystick (left and right|sideways) [only] [at its own pace]'],
    says: 'walk left and right with the joystick at its own pace',
    tests: [['walk sideways with the joystick']],
  }),
  block('jumpToPoint', 1, {
    phrases: ['jump onto [the] [(nearest|closest)] {object} at [its] point {point}', 'jump onto [the] point {point} of [the] [(nearest|closest)] {object}'],
    slots: { object: S('node'), point: S('text') },
    says: 'jump onto the {object} at its point {point}',
    tests: [['jump onto the Player at its point hand', { object: 'Player', point: 'hand' }]],
  }),
  block('jumpToPoint', 2, {
    args: { point: '' },
    phrases: ['jump onto [the] [(nearest|closest)] {object} [at its (pivot|middle)]', 'land on [the] [(nearest|closest)] {object} [at its (pivot|middle)]'],
    slots: { object: S('node') },
    says: 'jump onto the {object}',
    tests: [['jump onto the nearest Player', { object: 'Player' }]],
  }),
];

// ============================================================
// 🎨 Looks
// ============================================================
/** ✨ Bursts of particles: [entry number, its particles, the words for them]. */
const BURSTS: [number, string, string][] = [
  [1, 'sparks', 'sparks'], [2, 'smoke', 'smoke'], [3, 'confetti', 'confetti'], [4, 'hearts', 'hearts'], [5, 'stars', 'stars'],
  [7, 'dust', 'dust'], [8, 'bubbles', 'bubbles'], [10, 'leaves', 'leaves'],
];
const LOOKS: WordEntry[] = [
  block('angleFromDir', 1, {
    phrases: ['face [the] (moving|movement) direction', "face (where|the way) [(it is|it's)] (moving|going)", "(turn|point) [the] (picture|image) (where|the way) [(it is|it's)] (moving|going)", 'set [the] angle to [the] direction'],
    says: 'face the moving direction',
    tests: [['face the moving direction'], ["face the way it's going"]],
  }),
  block('angleFromDirUpright', 1, {
    phrases: ['face [the] (moving|movement) direction [and] (stay|staying|keep|keeping) upright', "face (where|the way) [(it is|it's)] (moving|going) [and] (stay|staying) upright"],
    says: 'face the moving direction and stay upright',
    tests: [['face the moving direction and stay upright']],
  }),
  block('flipToMove', 1, {
    phrases: ['flip [(left and right|left or right)] to face [the] (movement|moving direction)', "(flip|mirror) [the] (picture|image) to face (where|the way) [(it is|it's)] (moving|going)"],
    says: 'flip left or right to face the movement',
    tests: [['flip to face the movement'], ['mirror the picture to face the way it is going']],
  }),
  block('faceJoystick', 1, {
    phrases: [`face [the] [left] joystick ${TURNING}`, '(turn|point) [the] (picture|image) [the] way [the] [left] joystick points'],
    slots: { turn: S('degrees', { default: 0 }) },
    says: 'face the joystick [turning {turn} degrees a frame]',
    tests: [['face the joystick'], ['face the joystick turning 10 degrees a frame', { turn: 10 }]],
  }),
  block('faceJoystick', 2, {
    args: { stick: 'right' },
    phrases: [`face [the] right joystick ${TURNING}`, '(turn|point) [the] (picture|image) [the] way [the] right joystick points'],
    slots: { turn: S('degrees', { default: 0 }) },
    says: 'face the right joystick [turning {turn} degrees a frame]',
    tests: [['face the right joystick']],
  }),
  block('setAngle', 1, {
    phrases: ['set [the] angle [to] {deg} [degrees]', '(turn|rotate) [the] (picture|image) to {deg} [degrees]'],
    slots: { deg: S('degrees') },
    says: 'set the angle to {deg} degrees',
    tests: [['set the angle to 90', { deg: 90 }], ['rotate the picture to 45 degrees', { deg: 45 }]],
  }),
  block('rotateBy', 1, {
    phrases: ['rotate [the] (image|picture) by {deg} [degrees]', 'rotate [by] {deg} [degrees]'],
    slots: { deg: S('degrees') },
    says: 'rotate the image by {deg} degrees',
    tests: [['rotate the image by 15 degrees', { deg: 15 }], ['spin 5', { deg: 5 }]],
  }),
  block('rotateBy', 2, {
    phrases: ['rotate [the] [(image|picture)] clockwise [by] {deg} [degrees]', 'rotate [by] {deg} [degrees] clockwise'],
    slots: { deg: S('degrees', { map: 'negate' }) },
    says: 'rotate the image clockwise by {deg} degrees',
    tests: [['spin clockwise by 10 degrees', { deg: -10 }]],
  }),
  block('rotateBy', 3, {
    phrases: ['rotate [the] [(image|picture)] (anticlockwise|counterclockwise) [by] {deg} [degrees]', 'rotate [by] {deg} [degrees] (anticlockwise|counterclockwise)'],
    slots: { deg: S('degrees') },
    says: 'rotate the image anticlockwise by {deg} degrees',
    tests: [['rotate anticlockwise by 20', { deg: 20 }]],
  }),
  block('setColor', 1, {
    phrases: ['set [the] (colour|color) [to] {color}', 'change [the] (colour|color) to {color}', '(turn|go) {color}', '(colour|color) it {color}'],
    slots: { color: S('color') },
    says: 'set the colour to {color}',
    tests: [['set the colour to #ff0000', { color: '#ff0000' }], ['change the color to #3366ff', { color: '#3366ff' }]],
  }),
  block('setSize', 1, {
    phrases: ['set [the] size [to] [w] {w} [(by|x)] [h] {h}', 'set [the] width [to] {w} and [the] height [to] {h}', 'resize [it] [to] {w} (by|x) {h}'],
    slots: { w: S('number'), h: S('number') },
    says: 'set the size to {w} by {h}',
    tests: [['set the size to 60 by 40', { w: 60, h: 40 }], ['set the width to 30 and the height to 50', { w: 30, h: 50 }]],
  }),
  block('setEmoji', 1, {
    phrases: ['show [the] emoji {emoji}', '(change|set) [the] emoji [to] {emoji}', '(become|turn into) [(a|an)] {emoji}'],
    slots: { emoji: S('emoji') },
    says: 'show the emoji {emoji}',
    tests: [['show the emoji ⭐', { emoji: '⭐' }], ['change the emoji to 💥', { emoji: '💥' }]],
  }),
  block('flash', 1, {
    phrases: ['flash [for {seconds} [seconds]]', 'blink [for {seconds} [seconds]]'],
    slots: { seconds: S('seconds', { default: 0.3 }) },
    says: 'flash [for {seconds} seconds]',
    tests: [['flash'], ['flash for 1 second', { seconds: 1 }]],
  }),
  block('setLayer', 1, {
    phrases: ['move to layer {layer}', '(go|put it) on layer {layer}', 'set [the] layer [to] {layer}'],
    slots: { layer: S('number') },
    says: 'move to layer {layer}',
    tests: [['move to layer 3', { layer: 3 }], ['set the layer to 5', { layer: 5 }]],
  }),
  ...BURSTS.map(([n, kind, w]) => block('burst', n, {
    args: { kind },
    phrases: [`[(make|show)] [a] burst of [{count}] ${w}`, `(throw|spray) [out] [{count}] ${w}`],
    slots: { count: S('number', { default: '' }) },
    says: `make a burst of [{count}] ${w}`,
    tests: [[`make a burst of ${w}`]],
  })),
  block('burst', 6, {
    args: { kind: 'explosion' },
    phrases: ['make [an] explosion', '[(make|show)] [a] burst of [{count}] (explosion|explosions)'],
    slots: { count: S('number', { default: '' }) },
    says: 'make an explosion',
    tests: [['make an explosion']],
  }),
  block('burst', 9, {
    args: { kind: 'splash' },
    phrases: ['make [a] splash', '[(make|show)] [a] burst of [{count}] (splash|splashes|water)'],
    slots: { count: S('number', { default: '' }) },
    says: 'make a splash',
    tests: [['make a splash']],
  }),
  block('burst', 11, {
    args: { kind: 'emoji' },
    phrases: ['[(make|show)] [a] burst of [{count}] {emoji}', 'burst into {emoji}'],
    slots: { emoji: S('emoji'), count: S('number', { default: '' }) },
    says: 'make a burst of [{count}] {emoji}',
    tests: [['make a burst of 🌸', { emoji: '🌸' }], ['make a burst of 12 💖', { emoji: '💖', count: 12 }]],
  }),
  block('burst', 12, {
    args: { kind: 'sparks', where: 'finger' },
    phrases: ['[(make|show)] [a] burst of sparks (at|from) [the] (finger|mouse|pointer)', '(throw|spray) [out] sparks (at|from) [the] (finger|mouse|pointer)'],
    says: 'make a burst of sparks at the finger',
    tests: [['make a burst of sparks at the finger']],
  }),
  block('burst', 13, {
    args: { kind: 'sparks', where: 'other' },
    phrases: ['[(make|show)] [a] burst of sparks (at|on|from) (what it touched|the thing touched)', '(throw|spray) [out] sparks (at|on|from) (what it touched|the thing touched)'],
    says: 'make a burst of sparks at what it touched',
    tests: [['make a burst of sparks at what it touched']],
  }),
  block('trail', 1, {
    args: { mark: '' },
    phrases: ['leave (tracks|tyre tracks|tire tracks|[a] trail) [every {gap} [pixels]] [fading in {seconds} [seconds]]', '(make|draw) (tyre|tire) tracks [every {gap} [pixels]] [fading in {seconds} [seconds]]'],
    slots: { gap: S('number', { default: 14 }), seconds: S('seconds', { default: 3 }) },
    says: 'leave tracks [every {gap} pixels] [fading in {seconds} seconds]',
    tests: [['leave tracks'], ['leave tyre tracks every 10 pixels', { gap: 10 }]],
  }),
  block('trail', 2, {
    phrases: ['leave [a] trail of {mark} [every {gap} [pixels]] [fading in {seconds} [seconds]]', 'leave {mark} behind [it] [every {gap} [pixels]] [fading in {seconds} [seconds]]'],
    slots: { mark: S('emoji'), gap: S('number', { default: 14 }), seconds: S('seconds', { default: 3 }) },
    says: 'leave a trail of {mark} [every {gap} pixels] [fading in {seconds} seconds]',
    tests: [['leave a trail of 🐾', { mark: '🐾' }], ['leave a trail of 💧 fading in 2 seconds', { mark: '💧', seconds: 2 }]],
  }),
  block('setAlpha', 1, {
    phrases: ['set see [-] through [to] {pct} [%] solid', 'make it {pct} [%] (solid|opaque|visible)', 'set [the] (alpha|opacity) [to] {pct} [%]'],
    slots: { pct: S('number') },
    says: 'make it {pct}% solid',
    tests: [['make it 50% solid', { pct: 50 }], ['set the opacity to 30%', { pct: 30 }]],
  }),
  block('setAlpha', 2, {
    args: { pct: 0 },
    phrases: ['(make it|turn|become|go) invisible', 'make it (fully|totally|completely) see [-] through'],
    says: 'make it invisible',
    tests: [['make it invisible'], ['turn invisible']],
  }),
  block('setAlpha', 3, {
    args: { pct: 100 },
    phrases: ['make it (fully|totally) (visible|solid)', 'make it visible again', '(turn|become) visible [again]'],
    says: 'make it fully visible',
    tests: [['make it fully visible'], ['make it visible again']],
  }),
];

// ============================================================
// 🎞 Animate
// ============================================================
const ANIMATE: WordEntry[] = [
  block('playAnim', 1, {
    phrases: ['play [the] animation {anim} [at {fps} (fps|frames [(a|per)] second)]', '(start|begin) [the] animation {anim}', 'animate {anim}'],
    slots: { anim: S('anim'), fps: S('number', { default: '' }) },
    says: 'play the animation {anim} [at {fps} fps]',
    tests: [['play the animation walk', { anim: 'walk' }]],
  }),
  block('holdPose', 1, {
    phrases: ['hold [the] pose {pose} [for [the] {who}]', '(strike|take|do) [the] pose {pose} [for [the] {who}]', '[the] {who} (holds|takes|strikes) [the] pose {pose}'],
    slots: { pose: S('anim'), who: WHO },
    says: 'hold the pose {pose} [for the {who}]',
    tests: [['hold the pose wave', { pose: 'wave' }], ['strike the pose wave for Player', { pose: 'wave', who: 'Player' }]],
  }),
  block('holdPose', 2, {
    args: { pose: '' },
    phrases: ['(let go of|drop|stop) [the] pose [for [the] {who}]', '(stop posing|stop holding the pose) [for [the] {who}]'],
    slots: { who: WHO },
    says: 'let go of the pose [for the {who}]',
    tests: [['let go of the pose'], ['stop posing']],
  }),
  block('playOver', 1, {
    phrases: ['play {anim} over [the] (rest|walk|body|top) [for [the] {who}]', 'play {anim} on [the] upper body [for [the] {who}]'],
    slots: { anim: S('anim'), who: WHO },
    says: 'play {anim} over the rest [for the {who}]',
    tests: [['play wave over the walk', { anim: 'wave' }], ['play wave on the upper body', { anim: 'wave' }]],
  }),
  block('playOver', 2, {
    args: { anim: '' },
    phrases: ['stop [the] clip over [the] (rest|walk|body|top) [for [the] {who}]', 'stop [the] upper body (clip|animation) [for [the] {who}]'],
    slots: { who: WHO },
    says: 'stop the clip over the rest [for the {who}]',
    tests: [['stop the clip over the rest'], ['stop the upper body animation']],
  }),
  block('animWhenMoving', 1, {
    phrases: [
      'play [[the] animation] {moving} (while|when) moving [[and] [[the] animation] {still} (while|when) (still|standing still|stopped)]',
      'animate {moving} (while|when) moving [[and] {still} (while|when) (still|standing still|stopped)]',
    ],
    slots: { moving: S('anim'), still: S('anim', { default: '' }) },
    says: 'play {moving} while moving [and {still} while still]',
    tests: [['play walk while moving and idle while still', { moving: 'walk', still: 'idle' }]],
  }),
  block('setFrame', 1, {
    phrases: ['show frame {index}', '(go to|set) [the] frame [to] {index}', 'stop (animating|the animation) [(at|on) frame {index}]'],
    slots: { index: S('number', { default: 0 }) },
    says: 'show frame {index}',
    tests: [['show frame 2', { index: 2 }], ['stop animating']],
  }),
  block('animSpeed', 1, {
    phrases: ['set [the] animation speed [to] {fps} [(fps|frames [(a|per)] second)]', 'animate at {fps} (fps|frames [(a|per)] second)'],
    slots: { fps: S('number') },
    says: 'set the animation speed to {fps} fps',
    tests: [['set the animation speed to 12', { fps: 12 }], ['animate at 8 frames a second', { fps: 8 }]],
  }),
  block('glideTo', 1, {
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]]', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]]'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds]',
    tests: [['glide to x 200 y 100', { x: 200, y: 100 }], ['glide to 50 60 in 2 seconds', { x: 50, y: 60, s: 2 }]],
  }),
  block('glideTo', 2, {
    args: { ease: 'bounce' },
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] with [a] bounce', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] with [a] bounce'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds] with a bounce',
    tests: [['glide to x 10 y 20 with a bounce', { x: 10, y: 20 }]],
  }),
  block('glideTo', 3, {
    args: { ease: 'linear' },
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] (steadily|at [a] steady speed)', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] (steadily|at [a] steady speed)'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds] steadily',
    tests: [['glide to x 10 y 20 steadily', { x: 10, y: 20 }]],
  }),
  block('glideTo', 4, {
    args: { ease: 'out' },
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] slowing down', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] slowing down'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds] slowing down',
    tests: [['glide to x 0 y 0 in 1 second slowing down', { x: 0, y: 0, s: 1 }]],
  }),
  block('glideTo', 5, {
    args: { ease: 'in' },
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] speeding up', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] speeding up'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds] speeding up',
    tests: [['glide to x 300 y 40 speeding up', { x: 300, y: 40 }]],
  }),
  block('glideTo', 6, {
    args: { ease: 'back' },
    phrases: ['glide to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] overshooting [a little]', '(slide|move smoothly) to [x] {x} [and] [y] {y} [(in|over) {s} [seconds]] overshooting [a little]'],
    slots: { x: S('number'), y: S('number'), s: S('seconds', { default: 1 }) },
    says: 'glide to x {x} y {y} [in {s} seconds] overshooting a little',
    tests: [['glide to x 300 y 40 overshooting a little', { x: 300, y: 40 }]],
  }),
  block('glideSize', 1, {
    phrases: ['(grow|shrink) to {pct} [%] [(in|over) {s} [seconds]]', '(glide|change) [the] size to {pct} [%] [(in|over) {s} [seconds]]'],
    slots: { pct: S('number'), s: S('seconds', { default: 0.5 }) },
    says: 'change the size to {pct}% [in {s} seconds]',
    tests: [['grow to 150% in 1 second', { pct: 150, s: 1 }], ['shrink to 50%', { pct: 50 }]],
  }),
  block('glideSize', 2, {
    args: { ease: 'bounce' },
    phrases: ['(grow|shrink) to {pct} [%] [(in|over) {s} [seconds]] with [a] bounce', '(glide|change) [the] size to {pct} [%] [(in|over) {s} [seconds]] with [a] bounce'],
    slots: { pct: S('number'), s: S('seconds', { default: 0.5 }) },
    says: 'change the size to {pct}% [in {s} seconds] with a bounce',
    tests: [['grow to 200% with a bounce', { pct: 200 }]],
  }),
  block('glideSize', 3, {
    args: { ease: 'smooth' },
    phrases: ['(grow|shrink) to {pct} [%] [(in|over) {s} [seconds]] smoothly', '(grow|shrink|change [the] size) smoothly to {pct} [%] [(in|over) {s} [seconds]]'],
    slots: { pct: S('number'), s: S('seconds', { default: 0.5 }) },
    says: 'change the size smoothly to {pct}% [in {s} seconds]',
    tests: [['grow to 120% smoothly', { pct: 120 }]],
  }),
  block('glideSize', 4, {
    args: { ease: 'linear' },
    phrases: ['(grow|shrink) to {pct} [%] [(in|over) {s} [seconds]] steadily', '(grow|shrink|change [the] size) steadily to {pct} [%] [(in|over) {s} [seconds]]'],
    slots: { pct: S('number'), s: S('seconds', { default: 0.5 }) },
    says: 'change the size steadily to {pct}% [in {s} seconds]',
    tests: [['shrink to 80% in 2 seconds steadily', { pct: 80, s: 2 }]],
  }),
  block('glideAlpha', 1, {
    phrases: ['fade to {pct} [%] [solid] [(in|over) {s} [seconds]]', 'slowly become {pct} [%] solid [(in|over) {s} [seconds]]'],
    slots: { pct: S('number'), s: S('seconds', { default: 1 }) },
    says: 'fade to {pct}% solid [over {s} seconds]',
    tests: [['fade to 50% over 2 seconds', { pct: 50, s: 2 }]],
  }),
  block('glideAlpha', 2, {
    args: { pct: 0 },
    phrases: ['fade (out|away) [(in|over) {s} [seconds]]', 'disappear slowly'],
    slots: { s: S('seconds', { default: 1 }) },
    says: 'fade out [over {s} seconds]',
    tests: [['fade out'], ['fade away over 3 seconds', { s: 3 }]],
  }),
  block('glideAlpha', 3, {
    args: { pct: 100 },
    phrases: ['fade [back] in [(in|over) {s} [seconds]]', 'appear slowly'],
    slots: { s: S('seconds', { default: 1 }) },
    says: 'fade in [over {s} seconds]',
    tests: [['fade in over 2 seconds', { s: 2 }]],
  }),
];

// ============================================================
// 🎥 Camera
// ============================================================
const CAMERA: WordEntry[] = [
  block('turnCamera3d', 1, {
    phrases: ['turn [the] 3d camera [by] {deg} [degrees] [and tilt [it] [down] to {pitch} [degrees]]', '(rotate|turn) [the] camera [by] {deg} [degrees] [and tilt [it] [down] to {pitch} [degrees]]'],
    slots: { deg: S('degrees'), pitch: S('degrees', { default: '' }) },
    says: 'turn the 3D camera by {deg} degrees [and tilt it down to {pitch} degrees]',
    tests: [['turn the 3D camera by 90 degrees', { deg: 90 }], ['turn the camera by 45 and tilt it down to 30', { deg: 45, pitch: 30 }]],
  }),
  block('cameraFollow', 1, {
    phrases: ['[make] [the] camera (follow|follows) [the] {who} [[with] smoothing {smooth}]', '(follow|track) [the] {who} with [the] camera'],
    slots: { who: S('node'), smooth: S('number', { default: 0.85 }) },
    says: 'make the camera follow the {who} [with smoothing {smooth}]',
    tests: [['make the camera follow the Player', { who: 'Player' }], ['the camera follows the Rock', { who: 'Rock' }]],
  }),
  block('cameraFollow', 2, {
    args: { who: '' },
    phrases: ['[make] [the] camera (follow|follows) (me|this|it)', '(follow|track) (me|this|it) with [the] camera'],
    says: 'make the camera follow me',
    tests: [['make the camera follow me']],
  }),
  block('cameraTo', 1, {
    phrases: ['(move|put|send) [the] camera to [x] {x} [and] [y] {y}', 'camera to [x] {x} [and] [y] {y}'],
    slots: { x: S('number'), y: S('number') },
    says: 'move the camera to x {x} y {y}',
    tests: [['move the camera to x 0 y 300', { x: 0, y: 300 }]],
  }),
  block('cameraTurn', 1, {
    args: { how: 'north' },
    phrases: ['[make] [the] camera north up', '(turn|keep) [the] camera [to] north [up]'],
    says: 'make the camera north up',
    tests: [['make the camera north up']],
  }),
  block('cameraTurn', 2, {
    args: { how: 'node' },
    phrases: ['[make] [the] camera node up', '[make] [the] camera turn with what it follows'],
    says: 'make the camera node up',
    tests: [['make the camera node up']],
  }),
  block('cameraTurn', 3, {
    args: { how: 'toggle' },
    phrases: ['(switch|toggle) [the] camera between north up and node up', '(switch|toggle) [the] (camera turn|way the camera turns)'],
    says: 'switch the camera between north up and node up',
    tests: [['toggle the camera between north up and node up']],
  }),
  block('cameraShake', 1, {
    phrases: ['shake [the] (screen|camera) [[by] {strength} [pixels]] [for {seconds} [seconds]]', '[do] [a] screen shake [[of] {strength} [pixels]] [for {seconds} [seconds]]'],
    slots: { strength: S('number', { default: 8 }), seconds: S('seconds', { default: 0.4 }) },
    says: 'shake the screen [by {strength} pixels] [for {seconds} seconds]',
    tests: [['shake the screen'], ['shake the camera by 12 pixels for 1 second', { strength: 12, seconds: 1 }]],
  }),
  block('cameraZoom', 1, {
    phrases: ['set [the] [camera] zoom [to] {zoom}', 'zoom [the] camera [in] to {zoom} [times]', 'zoom (in|out) to {zoom} [times]'],
    slots: { zoom: S('number') },
    says: 'set the camera zoom to {zoom}',
    tests: [['set the camera zoom to 2', { zoom: 2 }], ['zoom in to 1.5', { zoom: 1.5 }]],
  }),
  block('cameraZoom', 2, {
    args: { zoom: 1 },
    phrases: ['zoom (out|back) to normal', '(reset|undo) [the] [camera] zoom'],
    says: 'zoom back to normal',
    tests: [['zoom back to normal'], ['reset the zoom']],
  }),
];

// ============================================================
// 🔊 Sound
// ============================================================
const SOUND: WordEntry[] = [
  block('beep', 1, {
    phrases: ['beep [[at] pitch {pitch}] [for {length} [seconds]]', 'make [a] beep [[at] pitch {pitch}] [for {length} [seconds]]'],
    slots: { pitch: S('number', { default: 660 }), length: S('seconds', { default: 0.1 }) },
    says: 'beep [at pitch {pitch}] [for {length} seconds]',
    tests: [['beep'], ['beep at pitch 880', { pitch: 880 }]],
  }),
  block('playSound', 1, {
    phrases: ['play [the] [sound] {sound} [at {volume} [%] [volume]] [(with|at) pitch {pitch}]', 'make [the] {sound} sound [at {volume} [%] [volume]]'],
    slots: { sound: S('sound'), volume: S('number', { default: 100 }), pitch: S('number', { default: 1 }) },
    says: 'play the sound {sound} [at {volume}% volume] [at pitch {pitch}]',
    tests: [['play the sound pop', { sound: 'pop' }], ['play hit at 50% volume', { sound: 'hit', volume: 50 }]],
  }),
  block('playSound', 2, {
    args: { loop: 'loop' },
    phrases: ['loop [the] [sound] {sound} [at {volume} [%] [volume]]', 'play [the] [sound] {sound} (on [a] loop|over and over|again and again)'],
    slots: { sound: S('sound'), volume: S('number', { default: 100 }) },
    says: 'loop the sound {sound} [at {volume}% volume]',
    tests: [['loop the sound music', { sound: 'music' }], ['play hit over and over', { sound: 'hit' }]],
  }),
  block('stopSound', 1, {
    phrases: ['stop [the] sound {sound}', 'stop playing [the] [sound] {sound}'],
    slots: { sound: S('sound') },
    says: 'stop the sound {sound}',
    tests: [['stop the sound hit', { sound: 'hit' }]],
  }),
  block('stopSound', 2, {
    args: { sound: '' },
    phrases: ['stop (all|every) [the] sound', 'silence [all] [the] sounds'],
    says: 'stop all the sounds',
    tests: [['stop all the sounds'], ['stop every sound']],
  }),
  block('playMusic', 1, {
    phrases: [
      'play [the] music {sound} [fading in [over] {fade} [seconds]] [at {volume} [%] [volume]]',
      'play {sound} as [the] [background] music [fading in [over] {fade} [seconds]]',
      'start [the] music {sound}',
    ],
    slots: { sound: S('sound'), fade: S('seconds', { default: 1 }), volume: S('number', { default: 100 }) },
    says: 'play the music {sound} [fading in over {fade} seconds] [at {volume}% volume]',
    tests: [['play music as the background music', { sound: 'music' }], ['play the music pop fading in over 3 seconds', { sound: 'pop', fade: 3 }]],
  }),
  block('stopMusic', 1, {
    phrases: ['stop [the] music [fading out [over] {fade} [seconds]]', 'fade out [the] music [over {fade} [seconds]]'],
    slots: { fade: S('seconds', { default: 1 }) },
    says: 'stop the music [fading out over {fade} seconds]',
    tests: [['stop the music'], ['fade out the music over 2 seconds', { fade: 2 }]],
  }),
  block('setVolume', 1, {
    phrases: ['set [the] volume [to] {volume} [%]', '(turn|change) [the] volume to {volume} [%]'],
    slots: { volume: S('number') },
    says: 'set the volume to {volume}%',
    tests: [['set the volume to 50%', { volume: 50 }], ['turn the volume to 80', { volume: 80 }]],
  }),
  block('setVolume', 2, {
    args: { volume: 0 },
    phrases: ['mute [(the|all)] (game|sound|sounds)', 'mute everything', 'turn [the] (sound|volume) off'],
    says: 'mute the game',
    tests: [['mute the game'], ['turn the sound off']],
  }),
  block('setVolume', 3, {
    args: { volume: 100 },
    phrases: ['(set|turn) [the] volume [up] to full', 'unmute [(the|all)] (game|sound|sounds)', 'turn [the] (sound|volume) [back] on'],
    says: 'set the volume to full',
    tests: [['unmute the game'], ['turn the volume up to full']],
  }),
];

// ============================================================
// 🖌 Draw (in a Draw event)
// ============================================================
/** 📊 Bar styles: [entry number, style, its words in a phrase, how Read it back says it]. */
const METERS: [number, string, string, string][] = [
  [1, 'pill', '(pill|rounded)', 'a pill'], [2, 'bar', '(plain|flat|straight)', 'a plain'], [3, 'ring', 'ring', 'a ring'],
  [4, 'half', 'half ring', 'a half ring'], [5, 'segments', '(segmented|pieces)', 'a segmented'], [6, 'icon', '(icon|emoji)', 'an icon'],
  [7, 'shape', 'shape', 'a shape'],
];
/** 📌 Where styled text is pinned on the screen: [entry number, corner, its words, how Read it back says it]. */
const PINS: [number, string, string, string][] = [
  [1, 'tl', 'top left', 'top left'], [2, 'tc', 'top (middle|centre|center)', 'top middle'], [3, 'tr', 'top right', 'top right'],
  [4, 'ml', '(middle|centre|center) left', 'middle left'], [5, 'mc', '(middle|centre|center)', 'middle'], [6, 'mr', '(middle|centre|center) right', 'middle right'],
  [7, 'bl', 'bottom left', 'bottom left'], [8, 'bc', 'bottom (middle|centre|center)', 'bottom middle'], [9, 'br', 'bottom right', 'bottom right'],
];
/** 📊 A pill bar pinned to the screen (a health bar in a corner): its entry number for each corner. */
const BAR_PINS: Record<string, number> = { tl: 8, tc: 9, tr: 10, bl: 11, bc: 12, br: 13 };
const DRAW: WordEntry[] = [
  block('drawShape', 1, {
    phrases: ['draw [the] shape {shape} [at [x] {x} [and] [y] {y}] [with cells of {cell} [pixels]] [in {color}]', 'draw [(a|an)] {shape} shape at [x] {x} [and] [y] {y} [with cells of {cell} [pixels]] [in {color}]'],
    slots: { shape: S('text'), x: S('number', { default: 'self.x' }), y: S('number', { default: 'self.y' }), cell: S('number', { default: 40 }), color: S('color', { default: '#ffcc33' }) },
    says: 'draw the shape {shape} [at x {x} y {y}] [with cells of {cell} pixels] [in {color}]',
    tests: [['draw the shape L at x 100 y 50', { shape: 'L', x: 100, y: 50 }]],
  }),
  block('drawShape', 2, {
    args: { shape: '{piece}' },
    phrases: ['draw [the] piece [at [x] {x} [and] [y] {y}] [with cells of {cell} [pixels]] [in {color}]', 'draw [the] shape in piece [at [x] {x} [and] [y] {y}] [with cells of {cell} [pixels]] [in {color}]'],
    slots: { x: S('number', { default: 'self.x' }), y: S('number', { default: 'self.y' }), cell: S('number', { default: 40 }), color: S('color', { default: '#ffcc33' }) },
    says: 'draw the piece [at x {x} y {y}] [with cells of {cell} pixels] [in {color}]',
    tests: [['draw the piece at x 0 y 0', { x: 0, y: 0 }]],
  }),
  block('drawBarOver', 1, {
    phrases: ['draw [a] bar over me [showing] {value} (of|out of) {max} [in {color}]', 'draw [a] [(health|hp)] bar [over me] [showing] {value} (of|out of) {max}'],
    slots: { value: S('var'), max: S('number'), color: S('color', { default: '#3ecf5a' }) },
    says: 'draw a bar over me showing {value} out of {max} [in {color}]',
    tests: [['draw a bar over me showing hp out of 10', { value: 'hp', max: 10 }], ['draw a health bar showing hp out of 5', { value: 'hp', max: 5 }]],
  }),
  block('drawBar', 1, {
    phrases: ['draw [a] bar at [x] {x} [and] [y] {y} [showing] {value} (of|out of) {max} [in {color}]', 'draw [a] bar showing {value} (of|out of) {max} at [x] {x} [and] [y] {y} [in {color}]'],
    slots: { x: S('number'), y: S('number'), value: S('var'), max: S('number'), color: S('color', { default: '#3ecf5a' }) },
    says: 'draw a bar at x {x} y {y} showing {value} out of {max} [in {color}]',
    tests: [['draw a bar at x 16 y 50 showing ammo out of 20', { x: 16, y: 50, value: 'ammo', max: 20 }]],
  }),
  block('drawText', 1, {
    phrases: ['(draw|write|show) [the] text {text} at [x] {x} [and] [y] {y} [in {color}] [[at] size {size}]', 'write {text} at [x] {x} [and] [y] {y} [in {color}] [[at] size {size}]'],
    slots: { text: S('text'), x: S('number'), y: S('number'), color: S('color', { default: '#ffffff' }), size: S('number', { default: 16 }) },
    says: 'draw the text {text} at x {x} y {y} [in {color}] [at size {size}]',
    tests: [['write the text Hello at x 10 y 20', { text: 'Hello', x: 10, y: 20 }]],
  }),
  block('drawText', 2, {
    args: { x: 'self.x', y: 'self.y - 24' },
    phrases: ['(draw|write|show) [the] text {text} over me [in {color}] [[at] size {size}]', 'write {text} over me [in {color}] [[at] size {size}]'],
    slots: { text: S('text'), color: S('color', { default: '#ffffff' }), size: S('number', { default: 16 }) },
    says: 'draw the text {text} over me [in {color}] [at size {size}]',
    tests: [['write the text Ouch over me', { text: 'Ouch' }]],
  }),
  block('drawRect', 1, {
    phrases: ['draw [a] (box|rectangle) at [x] {x} [and] [y] {y} [size] {w} (by|x) {h} [in {color}]', 'draw [a] {w} (by|x) {h} (box|rectangle) at [x] {x} [and] [y] {y} [in {color}]'],
    slots: { x: S('number'), y: S('number'), w: S('number'), h: S('number'), color: S('color', { default: '#ffcc00' }) },
    says: 'draw a box at x {x} y {y} size {w} by {h} [in {color}]',
    tests: [['draw a box at x 10 y 20 size 40 by 30', { x: 10, y: 20, w: 40, h: 30 }]],
  }),
  block('drawRect', 2, {
    args: { fill: 'yes' },
    phrases: ['draw [a] (filled|solid) (box|rectangle) at [x] {x} [and] [y] {y} [size] {w} (by|x) {h} [in {color}]', 'fill [a] (box|rectangle) at [x] {x} [and] [y] {y} [size] {w} (by|x) {h} [in {color}]'],
    slots: { x: S('number'), y: S('number'), w: S('number'), h: S('number'), color: S('color', { default: '#ffcc00' }) },
    says: 'draw a filled box at x {x} y {y} size {w} by {h} [in {color}]',
    tests: [['draw a filled box at x 0 y 0 size 100 by 20', { x: 0, y: 0, w: 100, h: 20 }]],
  }),
  block('drawRect', 3, {
    args: { x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h' },
    phrases: ['draw [a] (box|rectangle) (around|round) me [in {color}]', 'outline me with [a] (box|rectangle) [in {color}]'],
    slots: { color: S('color', { default: '#ffcc00' }) },
    says: 'draw a box around me [in {color}]',
    tests: [['draw a box around me']],
  }),
  block('drawCircle', 1, {
    phrases: ['draw [a] circle at [x] {x} [and] [y] {y} [with] radius {r} [in {color}]', 'draw [a] circle [with] radius {r} at [x] {x} [and] [y] {y} [in {color}]'],
    slots: { x: S('number'), y: S('number'), r: S('number'), color: S('color', { default: '#66ccff' }) },
    says: 'draw a circle at x {x} y {y} with radius {r} [in {color}]',
    tests: [['draw a circle at x 100 y 100 with radius 30', { x: 100, y: 100, r: 30 }]],
  }),
  block('drawCircle', 2, {
    args: { fill: 'yes' },
    phrases: ['draw [a] (filled|solid) circle at [x] {x} [and] [y] {y} [with] radius {r} [in {color}]', 'fill [a] circle at [x] {x} [and] [y] {y} [with] radius {r} [in {color}]'],
    slots: { x: S('number'), y: S('number'), r: S('number'), color: S('color', { default: '#66ccff' }) },
    says: 'draw a filled circle at x {x} y {y} with radius {r} [in {color}]',
    tests: [['draw a filled circle at x 50 y 50 with radius 10', { x: 50, y: 50, r: 10 }]],
  }),
  block('drawCircle', 3, {
    args: { x: 'self.cx', y: 'self.cy' },
    phrases: ['draw [a] circle (around|round) me [with radius {r}] [in {color}]', 'draw [a] circle on me [with radius {r}] [in {color}]'],
    slots: { r: S('number', { default: 40 }), color: S('color', { default: '#66ccff' }) },
    says: 'draw a circle around me [with radius {r}] [in {color}]',
    tests: [['draw a circle around me'], ['draw a circle around me with radius 60', { r: 60 }]],
  }),
  block('drawLine', 1, {
    phrases: [
      'draw [a] line from [x] {x1} [and] [y] {y1} to [x] {x2} [and] [y] {y2} [in {color}] [{width} [pixels] (thick|wide)]',
      'draw [a] line (between|joining) [x] {x1} [and] [y] {y1} and [x] {x2} [and] [y] {y2} [in {color}] [{width} [pixels] (thick|wide)]',
    ],
    slots: { x1: S('number'), y1: S('number'), x2: S('number'), y2: S('number'), color: S('color', { default: '#ffffff' }), width: S('number', { default: 2 }) },
    says: 'draw a line from x {x1} y {y1} to x {x2} y {y2} [in {color}] [{width} pixels thick]',
    tests: [['draw a line from x 0 y 0 to x 100 y 50', { x1: 0, y1: 0, x2: 100, y2: 50 }]],
  }),
  block('drawLine', 2, {
    args: { x1: 'self.cx', y1: 'self.cy', x2: 'game.pointer.x', y2: 'game.pointer.y' },
    phrases: ['draw [a] line from me to [the] (finger|mouse|pointer) [in {color}] [{width} [pixels] (thick|wide)]', 'draw [a] line to [the] (finger|mouse|pointer) [in {color}] [{width} [pixels] (thick|wide)]'],
    slots: { color: S('color', { default: '#ffffff' }), width: S('number', { default: 2 }) },
    says: 'draw a line from me to the finger [in {color}] [{width} pixels thick]',
    tests: [['draw a line from me to the finger'], ['draw a line from me to the finger 4 pixels thick', { width: 4 }]],
  }),
  ...METERS.map(([n, style, w, said]) => block('drawMeter', n, {
    args: { style },
    phrases: [`draw [(a|an)] ${w} (bar|meter) [showing] {value} (of|out of) {max} [in {color}]`, `draw {value} (of|out of) {max} as [(a|an)] ${w} (bar|meter) [in {color}]`],
    slots: { value: S('var'), max: S('number'), color: S('color', { default: '#3ecf5a' }) },
    says: `draw ${said} bar showing {value} out of {max} [in {color}]`,
    tests: [[`draw ${said} bar showing hp out of 100`, { value: 'hp', max: 100 }]],
  })),
  ...PINS.filter(([, pin]) => BAR_PINS[pin]).map(([, pin, w, said]) => block('drawMeter', BAR_PINS[pin], {
    args: { style: 'pill', where: 'pin', pin },
    phrases: [`draw [(a|an)] [(pill|rounded)] (bar|meter) [showing] {value} (of|out of) {max} (in|at) [the] ${w} [corner] [of [the] screen] [in {color}]`, `draw {value} (of|out of) {max} as [(a|an)] [(pill|rounded)] (bar|meter) (in|at) [the] ${w} [corner] [in {color}]`],
    slots: { value: S('var'), max: S('number'), color: S('color', { default: '#3ecf5a' }) },
    says: `draw a pill bar showing {value} out of {max} in the ${said} [in {color}]`,
    tests: [[`draw a bar showing hp out of 100 in the ${said}`, { value: 'hp', max: 100 }]],
  })),
  ...PINS.map(([n, pin, w, said]) => block('drawTextBox', n, {
    args: { where: 'pin', pin },
    phrases: [`(show|write|draw) [the] text {text} (in|at) [the] ${w} [corner] [of [the] screen] [[at] size {size}] [in {color}]`, `put [the] text {text} (in|at) [the] ${w} [corner] [of [the] screen] [[at] size {size}] [in {color}]`],
    slots: { text: S('text'), size: S('number', { default: 20 }), color: S('color', { default: '#ffffff' }) },
    says: `show the text {text} in the ${said} [at size {size}] [in {color}]`,
    tests: [[`show the text Hello in the ${said}`, { text: 'Hello' }]],
  })),
  block('drawPanel', 1, {
    args: { where: 'pin', pin: 'tl' },
    phrases: ['draw [a] panel {w} (by|x) {h} [(in|at) [the] top left [corner]] [in {fill}]', 'draw [a] {w} (by|x) {h} panel [(in|at) [the] top left [corner]] [in {fill}]'],
    slots: { w: S('number'), h: S('number'), fill: S('color', { default: '#14161c' }) },
    says: 'draw a panel {w} by {h} [in {fill}]',
    tests: [['draw a panel 200 by 80', { w: 200, h: 80 }]],
  }),
  block('drawPanel', 2, {
    args: { where: 'over' },
    phrases: ['draw [a] panel {w} (by|x) {h} over me [in {fill}]', 'draw [a] {w} (by|x) {h} panel over me [in {fill}]'],
    slots: { w: S('number'), h: S('number'), fill: S('color', { default: '#14161c' }) },
    says: 'draw a panel {w} by {h} over me [in {fill}]',
    tests: [['draw a panel 60 by 20 over me', { w: 60, h: 20 }]],
  }),
  block('drawPanel', 3, {
    args: { where: 'at' },
    phrases: ['draw [a] panel {w} (by|x) {h} at [x] {x} [and] [y] {y} [in {fill}]', 'draw [a] {w} (by|x) {h} panel at [x] {x} [and] [y] {y} [in {fill}]'],
    slots: { w: S('number'), h: S('number'), x: S('number'), y: S('number'), fill: S('color', { default: '#14161c' }) },
    says: 'draw a panel {w} by {h} at x {x} y {y} [in {fill}]',
    tests: [['draw a panel 100 by 50 at x 10 y 10', { w: 100, h: 50, x: 10, y: 10 }]],
  }),
  block('drawPicture', 1, {
    args: { where: 'pin', pin: 'tl' },
    phrases: ['draw [the] (picture|image) {name} [(in|at) [the] top left [corner]]', 'show [the] (picture|image) {name} (in|at) [the] top left [corner]'],
    slots: { name: S('text') },
    says: 'draw the picture {name}',
    tests: [['draw the picture ⭐', { name: '⭐' }]],
  }),
  block('drawPicture', 2, {
    args: { where: 'over' },
    phrases: ['draw [the] (picture|image) {name} over me', 'show [the] (picture|image) {name} over me'],
    slots: { name: S('text') },
    says: 'draw the picture {name} over me',
    tests: [['draw the picture 💬 over me', { name: '💬' }]],
  }),
  block('drawPicture', 3, {
    args: { where: 'at' },
    phrases: ['draw [the] (picture|image) {name} at [x] {x} [and] [y] {y}', 'show [the] (picture|image) {name} at [x] {x} [and] [y] {y}'],
    slots: { name: S('text'), x: S('number'), y: S('number') },
    says: 'draw the picture {name} at x {x} y {y}',
    tests: [['draw the image heart at x 20 y 20', { name: 'heart', x: 20, y: 20 }]],
  }),
  block('drawAlpha', 1, {
    phrases: ['draw see [-] through [at] {pct} [%] [solid]', '(set|make) [the] (drawing|draw) (alpha|opacity) [to] {pct} [%]', 'draw [everything] {pct} [%] solid'],
    slots: { pct: S('number') },
    says: 'draw see-through at {pct}% solid',
    tests: [['draw see-through at 50% solid', { pct: 50 }], ['set the drawing opacity to 70%', { pct: 70 }]],
  }),
];

// ============================================================
// 👗 Character (a live Character Builder character: this one, or every one of a node)
// ============================================================
/** 💇 Hairstyles: [entry number, style, its words in a phrase, how Read it back says it]. */
const HAIRSTYLES: [number, string, string, string][] = [
  [1, 'ponytail', '[a] ponytail', 'a ponytail'], [2, 'wavy-ponytail', '[a] wavy [low] ponytail', 'a wavy low ponytail'],
  [3, 'long-loose', '(long loose hair|long hair|loose hair)', 'long loose hair'], [4, 'braid', '[a] braid', 'a braid'],
  [5, 'high-bun', '[a] high bun', 'a high bun'], [6, 'bob', '[a] bob', 'a bob'], [7, 'crew', '[a] crew cut', 'a crew cut'],
  [8, 'buzz', '[a] buzz cut', 'a buzz cut'], [9, 'side-part', '[a] side part', 'a side part'],
  [10, 'slicked-back', 'slicked back [hair]', 'slicked back hair'], [11, 'curly-top', '[a] curly top', 'a curly top'],
  [12, 'man-bun', '[a] man bun', 'a man bun'],
];
/** 🎨 Hair colours: [entry number, colour, its words in a phrase, how Read it back says it]. */
const HAIR_COLOURS: [number, string, string, string][] = [
  [2, '#1c1b1d', 'black', 'black'], [3, '#4a2f1f', 'dark brown', 'dark brown'], [4, '#6e4128', 'chestnut [brown]', 'chestnut'],
  [5, '#8b6342', 'light brown', 'light brown'], [6, '#8a3d22', 'auburn', 'auburn'], [7, '#b5551f', 'ginger', 'ginger'],
  [8, '#c98b64', 'strawberry (blonde|blond)', 'strawberry blonde'], [9, '#d3a959', '[golden] (blonde|blond)', 'golden blonde'],
  [10, '#b9aa91', 'ash (blonde|blond)', 'ash blonde'], [11, '#e6e0d0', 'platinum [(blonde|blond)]', 'platinum'],
  [12, '#8f9094', '(grey|gray|silver)', 'grey'], [13, '#f1f1ee', 'white', 'white'], [14, '#6b1b2e', 'burgundy', 'burgundy'],
  [15, '#e0709f', 'pink', 'pink'], [16, '#1f8a99', '(blue [-] teal|teal)', 'teal'], [17, '#6f3fa3', 'purple', 'purple'],
];
/** 👁 Eye colours: [entry number, colour, its words in a phrase, how Read it back says it]. */
const EYE_COLOURS: [number, string, string, string][] = [
  [2, '#24170f', '(near black|black)', 'near black'], [3, '#3d2516', 'dark brown', 'dark brown'], [4, '#5c3920', 'brown', 'brown'],
  [5, '#7f5532', 'light brown', 'light brown'], [6, '#a2702a', 'amber', 'amber'], [7, '#86793f', 'hazel', 'hazel'],
  [8, '#6c7a42', 'green hazel', 'green hazel'], [9, '#4c7a46', 'green', 'green'], [10, '#6f7f6e', '(grey|gray) green', 'grey green'],
  [11, '#4f6f94', 'blue', 'blue'], [12, '#7fa2c6', 'light blue', 'light blue'], [13, '#848c91', '(grey|gray)', 'grey'],
  [14, '#6a5a88', '(violet|purple)', 'violet'],
];
/** 🧔 Facial hair: [entry number, style, its words in a phrase, how Read it back says it]. */
const BEARDS: [number, string, string, string][] = [
  [2, 'stubble', 'stubble', 'stubble'], [3, 'short', '[a] short beard', 'a short beard'], [4, 'full', '[a] full beard', 'a full beard'],
  [5, 'mustache', '[a] (mustache|moustache)', 'a mustache'], [6, 'goatee', '[a] goatee', 'a goatee'],
];
/** "its own colour". */
const OWN_COLOUR = '[(her|his|its)] own (colour|color)';
const CHARACTER: WordEntry[] = [
  block('ccbsOutfit', 1, {
    phrases: ['(wear|put on) [the] outfit {outfit}', 'make [the] {who} wear [the] outfit {outfit}', '(change|switch) [the] outfit [of [the] {who}] to {outfit}'],
    slots: { who: WHO, outfit: S('text') },
    says: '[make the {who}] wear the outfit {outfit}',
    tests: [['wear the outfit Summer', { outfit: 'Summer' }], ['make Player wear the outfit Party', { who: 'Player', outfit: 'Party' }]],
  }),
  block('ccbsOutfit', 2, {
    args: { outfit: 'her own' },
    phrases: ['wear [(her|his|its)] own (outfit|clothes)', 'make [the] {who} wear [(her|his|its)] own (outfit|clothes)'],
    slots: { who: WHO },
    says: '[make the {who}] wear its own outfit',
    tests: [['wear her own clothes']],
  }),
  block('ccbsBelly', 1, {
    // (the belly's size, %, percent: Joshua said "Belly size or belly %" -- 2026-12-02)
    phrases: ['set [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] [to] {percent} [%]', 'make [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] {percent} [%]', 'start [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] at {percent} [%]'],
    slots: { who: WHO, percent: S('number') },
    says: 'set the belly [of the {who}] to {percent}%',
    tests: [['set the belly to 120%', { percent: 120 }], ['set the belly of Player to 80%', { who: 'Player', percent: 80 }]],
  }),
  block('ccbsBellyAdd', 1, {
    phrases: ['(grow|increase|raise) [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] by {amount} [%]', 'make [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] {amount} [%] bigger', 'add {amount} [%] to [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}]'],
    slots: { who: WHO, amount: S('number') },
    says: 'grow the belly [of the {who}] by {amount}%',
    tests: [['grow the belly by 5%', { amount: 5 }], ['add 1 to the belly size', { amount: 1 }], ['increase belly % by 2', { amount: 2 }]],
  }),
  block('ccbsBellyAdd', 2, {
    phrases: ['(shrink|decrease|reduce|lower) [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] by {amount} [%]', 'make [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}] {amount} [%] smaller', '(subtract|take) {amount} [%] (from|off) [the] (belly|bump|tummy) [(size|%|percent|percentage)] [of [the] {who}]'],
    slots: { who: WHO, amount: S('number', { map: 'negate' }) },
    says: 'shrink the belly [of the {who}] by {amount}%',
    tests: [['shrink the belly by 10%', { amount: -10 }], ['take 5 off the belly size', { amount: -5 }]],
  }),
  block('ccbsBust', 1, {
    phrases: ['set [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] [to] {size} [%]', 'make [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] {size} [%]'],
    slots: { who: WHO, size: S('number') },
    says: 'set the bust size [of the {who}] to {size}',
    tests: [['set the bust size to 20', { size: 20 }], ['set breast size to 50', { size: 50 }]],
  }),
  block('ccbsBustAdd', 1, {
    phrases: ['(grow|increase|raise) [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] by {amount} [%]', 'make [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] {amount} [%] bigger', 'add {amount} [%] to [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}]'],
    slots: { who: WHO, amount: S('number') },
    says: 'grow the bust [of the {who}] by {amount}',
    tests: [['grow the bust by 5', { amount: 5 }], ['add 2 to the breast size', { amount: 2 }]],
  }),
  block('ccbsBustAdd', 2, {
    phrases: ['(shrink|decrease|reduce|lower) [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] by {amount} [%]', 'make [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}] {amount} [%] smaller', '(subtract|take) {amount} [%] (from|off) [the] (bust|breast|breasts) [(size|%|percent|percentage)] [of [the] {who}]'],
    slots: { who: WHO, amount: S('number', { map: 'negate' }) },
    says: 'shrink the bust [of the {who}] by {amount}',
    tests: [['shrink the bust by 10', { amount: -10 }]],
  }),
  block('ccbsPregnant', 1, {
    args: { on: 'on' },
    phrases: ['(turn|switch|set) pregnant on [for [the] {who}]', 'make [[the] {who}] pregnant'],
    slots: { who: WHO },
    says: 'turn pregnant on [for the {who}]',
    tests: [['turn pregnant on'], ['make Player pregnant', { who: 'Player' }]],
  }),
  block('ccbsPregnant', 2, {
    args: { on: 'off' },
    phrases: ['(turn|switch|set) pregnant off [for [the] {who}]', 'make [[the] {who}] not pregnant'],
    slots: { who: WHO },
    says: 'turn pregnant off [for the {who}]',
    tests: [['turn pregnant off']],
  }),
  block('ccbsLiveBody', 1, {
    args: { on: 'on' },
    phrases: ['(turn|switch|set) [the] live body on [for [the] {who}]', '(turn|switch) on [the] live body [(for|of) [the] {who}]', '(start|run) [the] live body [(for|of) [the] {who}]', 'give [[the] {who}] [a] live body'],
    slots: { who: WHO },
    says: 'turn the live body on [for the {who}]',
    tests: [['turn the live body on'], ['turn live body on for Player', { who: 'Player' }], ['start the live body']],
  }),
  block('ccbsLiveBody', 2, {
    args: { on: 'off' },
    phrases: ['(turn|switch|set) [the] live body off [for [the] {who}]', '(turn|switch) off [the] live body [(for|of) [the] {who}]', 'stop [the] live body [(for|of) [the] {who}]'],
    slots: { who: WHO },
    says: 'turn the live body off [for the {who}]',
    tests: [['turn the live body off'], ['stop the live body']],
  }),
  ...HAIRSTYLES.map(([n, style, w, said]) => block('ccbsHair', n, {
    args: { style },
    phrases: [`(set|change) [the] (hairstyle|hair style|hair) [of [the] {who}] to ${w}`, `give [[the] {who}] ${w}`],
    slots: { who: WHO },
    says: `set the hairstyle [of the {who}] to ${said}`,
    tests: n === 1 ? [[`set the hairstyle to ${said}`], ['give Player a ponytail', { who: 'Player' }]] : [[`set the hairstyle to ${said}`]],
  })),
  block('ccbsHair', 13, {
    args: { style: 'none' },
    phrases: ['(set|change) [the] (hairstyle|hair style|hair) [of [the] {who}] to (bald|no hair|none)', 'make [[the] {who}] bald'],
    slots: { who: WHO },
    says: 'set the hairstyle [of the {who}] to bald',
    tests: [['make Player bald', { who: 'Player' }], ['set the hairstyle to bald']],
  }),
  block('ccbsHairColour', 1, {
    args: { colour: '' },
    phrases: [`(set|change) [the] hair (colour|color) [of [the] {who}] [back] to ${OWN_COLOUR}`, 'make [the] hair [of [the] {who}] [(her|his|its)] own (colour|color) [again]'],
    slots: { who: WHO },
    says: 'set the hair colour [of the {who}] to its own colour',
    tests: [['set the hair colour back to its own colour']],
  }),
  ...HAIR_COLOURS.map(([n, colour, w, said]) => block('ccbsHairColour', n, {
    args: { colour },
    phrases: [`(set|change) [the] hair (colour|color) [of [the] {who}] to ${w}`, `(dye|colour|color) [the] hair [of [the] {who}] ${w}`, `make [the] hair [of [the] {who}] ${w}`],
    slots: { who: WHO },
    says: `set the hair colour [of the {who}] to ${said}`,
    tests: [[`set the hair colour to ${said}`]],
  })),
  block('ccbsEyes', 1, {
    args: { colour: '' },
    phrases: [`(set|change) [the] eye (colour|color) [of [the] {who}] [back] to ${OWN_COLOUR}`, 'make [the] eyes [of [the] {who}] [(her|his|its|their)] own (colour|color) [again]'],
    slots: { who: WHO },
    says: 'set the eye colour [of the {who}] to its own colour',
    tests: [['set the eye colour back to its own colour']],
  }),
  ...EYE_COLOURS.map(([n, colour, w, said]) => block('ccbsEyes', n, {
    args: { colour },
    phrases: [`(set|change) [the] eye (colour|color) [of [the] {who}] to ${w}`, `give [[the] {who}] ${w} eyes`, `make [the] eyes [of [the] {who}] ${w}`],
    slots: { who: WHO },
    says: `set the eye colour [of the {who}] to ${said}`,
    tests: n === 11 ? [[`set the eye colour to ${said}`], ['give Player blue eyes', { who: 'Player' }]] : [[`set the eye colour to ${said}`]],
  })),
  block('ccbsBeard', 1, {
    args: { style: 'none' },
    phrases: ['(set|change) [the] facial hair [of [the] {who}] to (clean [-] shaven|no beard|none)', 'shave [off] [the] (beard|facial hair) [of [the] {who}]'],
    slots: { who: WHO },
    says: 'set the facial hair [of the {who}] to clean-shaven',
    tests: [['shave off the beard'], ['set the facial hair to clean-shaven']],
  }),
  ...BEARDS.map(([n, style, w, said]) => block('ccbsBeard', n, {
    args: { style },
    phrases: [`(set|change) [the] facial hair [of [the] {who}] to ${w}`, `give [[the] {who}] ${w}`],
    slots: { who: WHO },
    says: `set the facial hair [of the {who}] to ${said}`,
    tests: [[`set the facial hair to ${said}`]],
  })),
];

// ============================================================
// 🐜 Bug (a live 3D insect or spider)
// ============================================================
const BUG: WordEntry[] = [
  block('bugBite', 1, {
    phrases: ['bite', '(snap|close) [(the|its)] jaws once'],
    says: 'bite',
    tests: [['bite'], ['snap the jaws once']],
  }),
  block('bugJaws', 1, {
    phrases: ['hold [(the|its)] jaws open [at] {pct} [%]', 'open [(the|its)] jaws [to] {pct} [%]'],
    slots: { pct: S('number') },
    says: 'hold the jaws open at {pct}%',
    tests: [['hold the jaws open at 50%', { pct: 50 }]],
  }),
  block('bugJaws', 2, {
    args: { pct: 0 },
    phrases: ['(close|shut) [(the|its)] jaws', '(close|shut) [(the|its)] mouth'],
    says: 'close the jaws',
    tests: [['close the jaws']],
  }),
  block('bugJaws', 3, {
    args: { pct: 100 },
    phrases: ['open [(the|its)] jaws [(wide|all the way)]', 'open [(the|its)] mouth [(wide|all the way)]'],
    says: 'open the jaws wide',
    tests: [['open the jaws wide']],
  }),
  block('bugFeed', 1, {
    args: { on: 'on' },
    phrases: ['(start|begin) feeding', '(start|begin) eating', 'feed'],
    says: 'start feeding',
    tests: [['start feeding']],
  }),
  block('bugFeed', 2, {
    args: { on: 'off' },
    phrases: ['stop feeding', 'stop eating'],
    says: 'stop feeding',
    tests: [['stop feeding']],
  }),
];

// ============================================================
// 🧩 Shapes (a shape is text "XX/X.", kept in a variable: "piece")
// ============================================================
const SHAPES: WordEntry[] = [
  block('shapeSet', 1, {
    phrases: ['set {into} to [the] shape {shape}', '(put|keep) [the] shape {shape} in {into}'],
    slots: { into: S('text'), shape: S('text') },
    says: 'set {into} to the shape {shape}',
    tests: [['set piece to the shape L', { into: 'piece', shape: 'L' }]],
  }),
  block('shapeRandom', 1, {
    phrases: ['pick [a] random shape (of|from) {names} (for|into) {into}', 'pick [a] random shape (of|from) {names} and put it in {into}'],
    slots: { names: S('text'), into: S('text') },
    says: 'pick a random shape from {names} for {into}',
    tests: [['pick a random shape from L for piece', { names: 'L', into: 'piece' }]],
  }),
  block('shapeRandom', 2, {
    args: { names: '' },
    phrases: ['pick [a] random shape [(for|into) {into}]', '(choose|get) [a] random shape [(for|into) {into}]'],
    slots: { into: S('text', { default: 'piece' }) },
    says: 'pick a random shape [for {into}]',
    tests: [['pick a random shape']],
  }),
  block('shapeTurn', 1, {
    args: { dir: '1' },
    phrases: ['(turn|rotate) [the] shape in {var} clockwise', 'turn [the] shape in {var} right'],
    slots: { var: S('text') },
    says: 'turn the shape in {var} clockwise',
    tests: [['turn the shape in piece clockwise', { var: 'piece' }]],
  }),
  block('shapeTurn', 2, {
    args: { dir: '-1' },
    phrases: ['(turn|rotate) [the] shape in {var} (anticlockwise|counterclockwise|the other way)', 'turn [the] shape in {var} left'],
    slots: { var: S('text') },
    says: 'turn the shape in {var} anticlockwise',
    tests: [['turn the shape in piece anticlockwise', { var: 'piece' }]],
  }),
  block('shapeTurn', 3, {
    args: { dir: '2' },
    phrases: ['(turn|rotate) [the] shape in {var} (half round|halfway round|half [a] turn)', 'turn [the] shape in {var} around'],
    slots: { var: S('text') },
    says: 'turn the shape in {var} half round',
    tests: [['turn the shape in piece half round', { var: 'piece' }]],
  }),
  block('shapeFlip', 1, {
    args: { axis: 'x' },
    phrases: ['flip [the] shape in {var} (left to right|sideways|horizontally)', 'mirror [the] shape in {var} [sideways]'],
    slots: { var: S('text') },
    says: 'flip the shape in {var} left to right',
    tests: [['flip the shape in piece left to right', { var: 'piece' }]],
  }),
  block('shapeFlip', 2, {
    args: { axis: 'y' },
    phrases: ['flip [the] shape in {var} (upside down|vertically|top to bottom)', 'mirror [the] shape in {var} (upside down|vertically)'],
    slots: { var: S('text') },
    says: 'flip the shape in {var} upside down',
    tests: [['flip the shape in piece upside down', { var: 'piece' }]],
  }),
  block('ifShapeCells', 1, {
    phrases: ['only continue if [the] shape in {var} has {cmp} {n} cells', 'only (go on|carry on) if [the] shape in {var} has {cmp} {n} cells'],
    slots: { var: S('text'), cmp: S('compare'), n: S('number') },
    says: 'only continue if the shape in {var} has {cmp} {n} cells',
    tests: [['only continue if the shape in piece has at least 3 cells', { var: 'piece', cmp: '>=', n: 3 }]],
  }),
];

// ============================================================
// 🔲 Grids (a board is a node with a 🔲 Grid; a piece is any node on one)
// ============================================================
/** The cell, said or not ("the cell 2 3"; not said: the cell the event is about). */
const CELL = '[{col} [and] {row}] [of [the] {board}]';
const CELL_SLOTS = (): Record<string, Slot> => ({ col: S('number', { default: 'game.cell.col' }), row: S('number', { default: 'game.cell.row' }), board: S('node', { default: '' }) });
const CELL_SAYS = 'the cell [{col} {row}] [of the {board}]';
/** Cell states a check is about: [entry number, state, its words, how Read it back says it]. */
const CELL_IS: [number, string, string, string][] = [
  [1, 'open', 'open', 'open'], [2, 'locked', 'locked', 'locked'], [3, 'none', 'not there', 'not there'],
  [4, 'empty', 'empty', 'empty'], [5, 'taken', '(taken|full|in use)', 'taken'],
];
const GRIDS: WordEntry[] = [
  block('gridSpawn', 1, {
    args: { where: 'random' },
    phrases: ['(make|put|spawn) [(a|an)] {object} on [the] {board} [in [a] random [free] (spot|place)]', '(make|put|spawn) [(a|an)] {object} [in] [a] random [free] (spot|place) on [the] {board}'],
    slots: { object: S('node'), board: S('node') },
    says: 'make a {object} on the {board} in a random free spot',
    tests: [['make a Coin on the Rock', { object: 'Coin', board: 'Rock' }]],
  }),
  block('gridSpawn', 2, {
    args: { where: 'first' },
    phrases: ['(make|put|spawn) [(a|an)] {object} on [the] {board} in [the] first free (spot|place)', '(make|put|spawn) [(a|an)] {object} in [the] first free (spot|place) on [the] {board}'],
    slots: { object: S('node'), board: S('node') },
    says: 'make a {object} on the {board} in the first free spot',
    tests: [['put a Coin on the Rock in the first free spot', { object: 'Coin', board: 'Rock' }]],
  }),
  block('gridSpawn', 3, {
    args: { where: '' },
    phrases: ['(make|put|spawn) [(a|an)] {object} on [the] {board} at column {col} [and] row {row}', '(make|put|spawn) [(a|an)] {object} at column {col} [and] row {row} (of|on) [the] {board}'],
    slots: { object: S('node'), board: S('node'), col: S('number'), row: S('number') },
    says: 'make a {object} on the {board} at column {col} row {row}',
    tests: [['make a Coin on the Rock at column 2 and row 3', { object: 'Coin', board: 'Rock', col: 2, row: 3 }]],
  }),
  block('gridSpawnFrom', 1, {
    args: { where: 'random' },
    phrases: ['make what {table} picks on [the] {board} [in [a] random [free] (spot|place)]', '(pick|roll) (from|on) {table} [and] (make|put) it on [the] {board}'],
    slots: { table: S('table'), board: S('node') },
    says: 'make what {table} picks on the {board}',
    tests: [['make what Loot picks on the Rock', { table: 'Loot', board: 'Rock' }]],
  }),
  block('gridSpawnFrom', 2, {
    args: { where: 'first' },
    phrases: ['make what {table} picks on [the] {board} in [the] first free (spot|place)', '(pick|roll) (from|on) {table} [and] (make|put) it on [the] {board} in [the] first free (spot|place)'],
    slots: { table: S('table'), board: S('node') },
    says: 'make what {table} picks on the {board} in the first free spot',
    tests: [['make what Loot picks on the Rock in the first free spot', { table: 'Loot', board: 'Rock' }]],
  }),
  block('ifGridRoom', 1, {
    phrases: ['only continue if [the] {board} has room for [(a|an)] {shape}', 'only (go on|carry on) if [the] {board} has room for [(a|an)] {shape}'],
    slots: { board: S('node'), shape: S('text') },
    says: 'only continue if the {board} has room for {shape}',
    tests: [['only continue if the Rock has room for a 1x2', { board: 'Rock', shape: '1x2' }]],
  }),
  block('gridMoveMe', 1, {
    phrases: ['move [me] to column {col} [and] row {row} [on [the] {board}]', 'go to column {col} [and] row {row} [on [the] {board}]'],
    slots: { col: S('number'), row: S('number'), board: S('node', { default: '' }) },
    says: 'move to column {col} row {row} [on the {board}]',
    tests: [['move me to column 2 and row 3', { col: 2, row: 3 }]],
  }),
  block('gridTurnMe', 1, {
    args: { dir: '1' },
    phrases: ['(turn|rotate) [me] on [the] grid [clockwise]', '(turn|rotate) [me] right on [the] grid'],
    says: 'turn on the grid clockwise',
    tests: [['turn on the grid clockwise']],
  }),
  block('gridTurnMe', 2, {
    args: { dir: '-1' },
    phrases: ['(turn|rotate) [me] on [the] grid (anticlockwise|counterclockwise|the other way)', '(turn|rotate) [me] left on [the] grid'],
    says: 'turn on the grid anticlockwise',
    tests: [['turn on the grid anticlockwise']],
  }),
  block('gridShapeMe', 1, {
    phrases: ['(make|change) [my] grid shape [to] {shape}', 'reshape [me] [on [the] grid] (to|into) {shape}'],
    slots: { shape: S('text') },
    says: 'make my grid shape {shape}',
    tests: [['change my grid shape to 2x2', { shape: '2x2' }]],
  }),
  block('gridTakeOff', 1, {
    phrases: ['take [me] off [the] grid', '(leave|get off) [the] grid'],
    says: 'take me off the grid',
    tests: [['take me off the grid']],
  }),
  block('gridSetCell', 1, {
    args: { state: 'open' },
    phrases: [`(make|set) [the] cell ${CELL} open`, `(open|unlock) [the] cell ${CELL}`],
    slots: CELL_SLOTS(),
    says: `make ${CELL_SAYS} open`,
    tests: [['unlock the cell'], ['make the cell 2 and 3 open', { col: 2, row: 3 }]],
  }),
  block('gridSetCell', 2, {
    args: { state: 'locked' },
    phrases: [`(make|set) [the] cell ${CELL} locked`, `lock [the] cell ${CELL}`],
    slots: CELL_SLOTS(),
    says: `make ${CELL_SAYS} locked`,
    tests: [['lock the cell']],
  }),
  block('gridSetCell', 3, {
    args: { state: 'none' },
    phrases: [`(make|set) [the] cell ${CELL} not there`, `take away [the] cell ${CELL}`],
    slots: CELL_SLOTS(),
    says: `make ${CELL_SAYS} not there`,
    tests: [['take away the cell']],
  }),
  ...CELL_IS.map(([n, state, w, said]) => block('ifCellIs', n, {
    args: { state },
    phrases: [`only continue if [the] cell ${CELL} is ${w}`, `only (go on|carry on) if [the] cell ${CELL} is ${w}`],
    slots: CELL_SLOTS(),
    says: `only continue if ${CELL_SAYS} is ${said}`,
    tests: [[`only continue if the cell is ${said}`]],
  })),
  block('gridAddArea', 1, {
    phrases: ['open [the] area {shape} [on [the] {board}] [at {col} [and] {row}]', 'add [the] cells {shape} [on [the] {board}] [at {col} [and] {row}]'],
    slots: { shape: S('text'), board: S('node', { default: '' }), col: S('number', { default: 'game.cell.col' }), row: S('number', { default: 'game.cell.row' }) },
    says: 'open the area {shape} [on the {board}] [at {col} {row}]',
    tests: [['open the area 2x1', { shape: '2x1' }]],
  }),
  block('forEachTouching', 1, {
    phrases: ['for each piece touching me', 'for (every|each) piece (next to|beside) me'],
    says: 'for each piece touching me',
    tests: [['for each piece touching me']],
  }),
];

// 🧍 Every one of the Character Builder's body controls, said by its name: "set the belly width to 10", "increase the
// bust droop by 2", "take 1 cm off her upper legs" (ccbsBodySet / ccbsBodyAdd; its bust SIZE is ccbsBust's).
// (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters")
/** Each control's spoken name: [the phrase's words, one plain way of saying it for its test]. */
const SPOKEN: Record<string, [string, string]> = {
  bellyTilt: ['(belly|bump) tilt', 'belly tilt'], bellyHeight: ['(belly|bump) height', 'belly height'],
  bellyWidth: ['(belly|bump) width', 'belly width'], bellyDepth: ['(belly|bump) depth', 'belly depth'],
  bellyUpper: ['(upper belly [fullness]|belly upper fullness)', 'upper belly'], bellyLower: ['(lower belly [fullness]|belly lower fullness)', 'lower belly'],
  navel: ['(navel|belly button|bellybutton)', 'navel'], navelAfter: ['navel after birth', 'navel after birth'],
  babyWeight: ['baby weight', 'baby weight'], bellyFirmness: ['(belly|bump) firmness', 'belly firmness'], bellyBounce: ['(belly|bump) bounce', 'belly bounce'],
  babyFloat: ['baby float', 'baby float'], babyKicks: ['baby kicks', 'baby kicks'],
  breastWidth: ['(bust|breast|breasts) width', 'bust width'], breastHeight: ['(bust|breast|breasts) height', 'bust height'],
  breastDepth: ['(bust|breast|breasts) depth', 'bust depth'], breastSpacing: ['(bust|breast|breasts) spacing', 'breast spacing'],
  breastPosition: ['(bust|breast|breasts) position', 'bust position'], breastDroop: ['(bust|breast|breasts) droop', 'bust droop'],
  breastUpper: ['upper (bust|breast|breasts) [fullness]', 'upper bust'], breastLower: ['lower (bust|breast|breasts) [fullness]', 'lower bust'],
  milk: ['milk [fullness]', 'milk'], milkBalance: ['milk balance', 'milk balance'],
  breastFirmness: ['(bust|breast|breasts) firmness', 'bust firmness'], breastBounce: ['(bust|breast|breasts) bounce', 'bust bounce'],
  walkBob: ['walk bob', 'walk bob'], walkSway: ['walk sway', 'walk sway'], walkLean: ['walk lean', 'walk lean'],
  height: ['(body|her|his) height', 'body height'], upperLeg: ['upper legs', 'upper legs'], lowerLeg: ['lower legs', 'lower legs'],
  torso: ['torso [length]', 'torso'], neck: ['neck [length]', 'neck length'], upperArm: ['upper arms', 'upper arms'], forearm: ['forearms', 'forearms'],
  shoulders: ['shoulders [width]', 'shoulders'], waist: ['waist [size]', 'waist'], hips: ['hips [width]', 'hips'],
  legGap: ['(leg spacing|leg gap)', 'leg spacing'], head: ['head size', 'head size'], hands: ['hand size', 'hand size'], feet: ['(feet|foot) size', 'foot size'],
};
const UNIT_WORDS: Record<string, string> = { '%': ' [(%|percent)]', cm: ' [(cm|centimetres|centimeters)]', '°': ' [degrees]', '': '' };
const BODY_WORDS: WordEntry[] = BODY_CONTROL_LIST.filter((c) => SPOKEN[c.key]).flatMap((c, i) => {
  const [name, plain] = SPOKEN[c.key], u = UNIT_WORDS[c.unit] ?? '', of = '[of [the] {who}]';
  const v = c.max >= 10 ? 10 : 1;
  return [
    block('ccbsBodySet', i + 1, {
      args: { control: c.key },
      phrases: [`set [the] ${name} ${of} [to] {value}${u}`, `make [the] ${name} ${of} {value}${u}`],
      slots: { who: WHO, value: S('number') },
      says: `set the ${plain} [of the {who}] to {value}`,
      tests: [[`set the ${plain} to ${v}`, { value: v }]],
    }),
    block('ccbsBodyAdd', i * 2 + 1, {
      args: { control: c.key },
      phrases: [`(grow|increase|raise) [the] ${name} ${of} by {amount}${u}`, `add {amount}${u} to [the] ${name} ${of}`],
      slots: { who: WHO, amount: S('number') },
      says: `increase the ${plain} [of the {who}] by {amount}`,
      tests: [[`increase the ${plain} by ${v}`, { amount: v }]],
    }),
    block('ccbsBodyAdd', i * 2 + 2, {
      args: { control: c.key },
      phrases: [`(shrink|decrease|reduce|lower) [the] ${name} ${of} by {amount}${u}`, `(subtract|take) {amount}${u} (from|off) [the] ${name} ${of}`],
      slots: { who: WHO, amount: S('number', { map: 'negate' }) },
      says: `decrease the ${plain} [of the {who}] by {amount}`,
      tests: [[`decrease the ${plain} by ${v}`, { amount: -v }]],
    }),
  ];
});

// ============================================================
// 🎱 Physics (physics/: bodies that fall, bounce, roll and pile up; what they meet; pushes; copies)
// ============================================================
const PHYSICS: WordEntry[] = [
  block('makeBody', 1, {
    args: { kind: 'falls', shape: 'round' },
    phrases: ['make (me|it|this) a (ball|physics ball|marble)', '(give|add) (me|it|this) [a] (ball|bouncy|rolling) physics', 'make (me|it|this) fall and bounce'],
    says: 'make me a ball',
    tests: [['make me a ball'], ['make it fall and bounce']],
  }),
  block('makeBody', 2, {
    args: { kind: 'fixed', shape: 'box' },
    phrases: ['make (me|it|this) a (wall|floor|ramp|shelf|solid block) [for (the|physics)] [balls]', 'make (me|it|this) a fixed [physics] (box|body)'],
    says: 'make me a wall',
    tests: [['make me a wall'], ['make it a ramp']],
  }),
  block('makeBody', 3, {
    args: { kind: 'fixed', shape: 'round' },
    phrases: ['make (me|it|this) a (peg|pin|bumper|post)', 'make (me|it|this) a (fixed|solid) (circle|round body)'],
    says: 'make me a peg',
    tests: [['make me a peg'], ['make it a bumper']],
  }),
  block('makeBody', 4, {
    args: { kind: 'moved', shape: 'cup' },
    phrases: ['make (me|it|this) a (cup|bucket|basket|bowl) [that] [I] [(drag|move)]', 'make (me|it|this) a (cup|bucket|basket) for [the] balls'],
    says: 'make me a cup',
    tests: [['make me a cup'], ['make it a bucket for the balls']],
  }),
  block('makeTrack', 1, {
    phrases: ['make (me|it|this) a track along [the] path {path}', '(lay|build|make) a (track|rail|marble run) (along|on) [the] path {path}'],
    slots: { path: S('path') },
    says: 'make me a track along the path {path}',
    tests: [['make me a track along the path Track', { path: 'Track' }]],
  }),
  block('dropBody', 1, {
    phrases: ['(take away|remove|drop) (my|its|the) (physics|physics body|body)', 'stop (using|being moved by) physics'],
    says: 'take away my physics body',
    tests: [['take away my physics body'], ['stop using physics']],
  }),
  block('tuneBody', 1, {
    args: { what: 'bounce' },
    phrases: ['set (my|its|the) bounce [to] {value} [(%|percent)]', 'make (me|it) bounce {value} [(%|percent)]'],
    slots: { value: S('number') },
    says: 'set my bounce to {value}%',
    tests: [['set my bounce to 80%', { value: 80 }]],
  }),
  block('tuneBody', 2, {
    args: { what: 'friction' },
    phrases: ['set (my|its|the) friction [to] {value} [(%|percent)]', 'set (my|its|the) grip [to] {value} [(%|percent)]'],
    slots: { value: S('number') },
    says: 'set my friction to {value}%',
    tests: [['set my friction to 10%', { value: 10 }]],
  }),
  block('tuneBody', 3, {
    args: { what: 'weight' },
    phrases: ['set (my|its|the) weight [to] {value}', 'make (me|it) {value} times (as heavy|heavier)'],
    slots: { value: S('number') },
    says: 'set my weight to {value}',
    tests: [['set my weight to 3', { value: 3 }]],
  }),
  block('tuneBody', 4, {
    args: { what: 'gravity', value: 0 },
    phrases: ['make (me|it|this) float', '(float|hover) (in the air|without falling)'],
    says: 'make me float',
    tests: [['make me float'], ['make it float']],
  }),
  block('push', 1, {
    phrases: ['push (me|it|this) [by] {dx} [right] [and] {dy} [down]', 'kick (me|it|this) [by] {dx} [right] [and] {dy} [down]'],
    slots: { dx: S('number'), dy: S('number') },
    says: 'push me {dx} right and {dy} down',
    tests: [['push me 3 right and 2 down', { dx: 3, dy: 2 }]],
  }),
  block('push', 2, {
    args: { dx: 0 },
    phrases: ['push (me|it|this) up [by] {dy}', '(pop|launch|throw|flick) (me|it|this) up [by] {dy}'],
    slots: { dy: S('number', { map: 'negate' }) },
    says: 'push me up by {dy}',
    tests: [['push me up by 8', { dy: -8 }]],
  }),
  block('pushToward', 1, {
    args: { target: 'finger' },
    phrases: ['push (me|it|this) toward[s] the finger [with power {power}]', '(pull|fling) (me|it|this) toward[s] the finger [with power {power}]'],
    slots: { power: S('number', { default: 6 }) },
    says: 'push me toward the finger [with power {power}]',
    tests: [['push me toward the finger with power 4', { power: 4 }]],
  }),
  block('pushToward', 2, {
    args: { target: 'node' },
    phrases: ['push (me|it|this) toward[s] [the] [(nearest|closest)] {object} [with power {power}]', '(pull|fling) (me|it|this) toward[s] [the] [(nearest|closest)] {object} [with power {power}]'],
    slots: { object: S('node'), power: S('number', { default: 6 }) },
    says: 'push me toward the {object} [with power {power}]',
    tests: [['push me toward the Coin', { object: 'Coin' }]],
  }),
  block('physicsGravity', 1, {
    phrases: ['set [the] physics gravity [to] {g}', '(make|set) [the] (world|physics) pull [to] {g}'],
    slots: { g: S('number') },
    says: 'set the physics gravity to {g}',
    tests: [['set the physics gravity to 0.6', { g: 0.6 }]],
  }),
  block('copyThis', 1, {
    args: { who: 'other' },
    phrases: ['make {n} (copies|more) of the (touched one|thing touched|other one)', '(copy|clone) the (touched one|thing touched|other one) {n} times'],
    slots: { n: S('number') },
    says: 'make {n} copies of the touched one',
    tests: [['make 2 copies of the touched one', { n: 2 }], ['clone the other one 3 times', { n: 3 }]],
  }),
  block('copyThis', 2, {
    args: { who: 'self' },
    phrases: ['make {n} (copies|more) of (me|myself|this one)', '(copy|clone) (me|myself) {n} times'],
    slots: { n: S('number') },
    says: 'make {n} copies of me',
    tests: [['make 2 copies of me', { n: 2 }]],
  }),
  block('onceEach', 1, {
    args: { who: 'other' },
    phrases: ['only (the|its) first time for (each|every) (one|ball)', 'only once for (each|every) (one|ball) [and its copies]'],
    says: 'only once for each one',
    tests: [['only once for each ball'], ['only the first time for each one']],
  }),
  block('countTouching', 1, {
    phrases: ['count [the] {object} touching me (into|in) {into}', 'set {into} to how many {object} touch me'],
    slots: { object: S('node'), into: S('var') },
    says: 'count the {object} touching me into {into}',
    tests: [['count the Coin touching me into gold', { object: 'Coin', into: 'gold' }]],
  }),
];

// ============================================================
// ⚔️ Battle (turnBattle.ts: two teams take turns in speed order)
// ============================================================
const BATTLE: WordEntry[] = [
  block('startBattle', 1, {
    phrases: ['start a (turn|turn based) battle [of] {us} (against|versus|vs) {them}', 'begin [the] (turn|turn based) battle [of] {us} (against|versus|vs) {them}'],
    slots: { us: S('text'), them: S('text') },
    says: 'start a turn battle of {us} against {them}',
    tests: [['start a turn battle of heroes against foes', { us: 'heroes', them: 'foes' }]],
  }),
  block('endTurn', 1, {
    phrases: ['end (my|its|the) turn', '(pass|finish) (my|its|the) turn'],
    says: 'end my turn',
    tests: [['end my turn'], ['pass the turn']],
  }),
  block('strikeUnit', 1, {
    args: { how: 'front' },
    phrases: ['(strike|attack|hit) the (nearest|front) (foe|enemy) for {amount}', '(strike|attack|hit) the (foe|enemy) in front for {amount}'],
    slots: { amount: S('number') },
    says: 'strike the nearest foe for {amount}',
    tests: [['attack the nearest enemy for 5', { amount: 5 }]],
  }),
  block('strikeUnit', 2, {
    args: { how: 'weakest' },
    phrases: ['(strike|attack|hit) the weakest (foe|enemy) for {amount}', 'finish off the weakest (foe|enemy) for {amount}'],
    slots: { amount: S('number') },
    says: 'strike the weakest foe for {amount}',
    tests: [['attack the weakest enemy for 4', { amount: 4 }]],
  }),
  block('strikeUnit', 3, {
    args: { how: 'random' },
    phrases: ['(strike|attack|hit) a random (foe|enemy) for {amount}', '(strike|attack|hit) any (foe|enemy) for {amount}'],
    slots: { amount: S('number') },
    says: 'strike a random foe for {amount}',
    tests: [['hit a random foe for 2', { amount: 2 }]],
  }),
  block('strikeUnit', 4, {
    args: { how: 'tapped' },
    phrases: ['(strike|attack|hit) the (foe|enemy) (tapped|I tapped|that was tapped) for {amount}', '(strike|attack|hit) the tapped (foe|enemy) for {amount}'],
    slots: { amount: S('number') },
    says: 'strike the tapped foe for {amount}',
    tests: [['attack the tapped enemy for 6', { amount: 6 }]],
  }),
  block('strikeThis', 1, {
    phrases: ['(strike|attack|hit) the (touched one|thing touched|other one) for {amount}', 'deal {amount} damage to the (touched one|thing touched|other one)'],
    slots: { amount: S('number') },
    says: 'strike the touched one for {amount}',
    tests: [['deal 3 damage to the other one', { amount: 3 }]],
  }),
  block('healUnit', 1, {
    args: { who: 'hurt' },
    phrases: ['heal the most hurt (ally|friend|teammate) by {amount}', 'heal (my|the) (team|allies) by {amount}'],
    slots: { amount: S('number') },
    says: 'heal the most hurt ally by {amount}',
    tests: [['heal the most hurt ally by 4', { amount: 4 }]],
  }),
  block('healUnit', 2, {
    args: { who: 'self' },
    phrases: ['heal (me|myself|itself) by {amount}', 'heal (me|myself|itself) for {amount} (hp|hit points)'],
    slots: { amount: S('number') },
    says: 'heal me by {amount}',
    tests: [['heal myself by 2', { amount: 2 }], ['heal myself for 3 hp', { amount: 3 }]],
  }),
  block('ifMyTurn', 1, {
    args: { whose: 'mine' },
    phrases: ["only if it's my turn", "only (continue|go on) (if|when) it is my turn"],
    says: "only if it's my turn",
    tests: [["only if it's my turn"]],
  }),
  block('ifMyTurn', 2, {
    args: { whose: 'notMine' },
    phrases: ["only if it's not my turn", "only (continue|go on) (if|when) it is not my turn"],
    says: "only if it's not my turn",
    tests: [["only if it's not my turn"]],
  }),
  block('pickUnitInto', 1, {
    args: { how: 'front', side: 'foes' },
    phrases: ['(set|put) {into} to the nearest (foe|enemy)', '(pick|choose) the nearest (foe|enemy) (into|as) {into}'],
    slots: { into: S('var') },
    says: 'set {into} to the nearest foe',
    tests: [['set gold to the nearest enemy', { into: 'gold' }]],
  }),
];

export const BLOCKS_A: PackPart = { entries: [...MOVE, ...PHYSICS, ...BATTLE, ...LOOKS, ...ANIMATE, ...CAMERA, ...SOUND, ...DRAW, ...CHARACTER, ...BODY_WORDS, ...BUG, ...SHAPES, ...GRIDS] };
