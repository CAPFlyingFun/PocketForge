// words/packs/native/behaviours.ts
// ------------------------------------------------------------
// 📘 NATIVE WORDS for the behaviours (behaviours/index.ts): "make it draggable", "make it a platformer with a 200
// pixel jump", "give it 10 health". A behaviour said is put on a node (behaviour.ensure) with the settings the words
// give: the entry's own (a choice: "drive like a TANK") and its slots' (a number: "a {jump} pixel jump").
//
// The node it goes on isn't a slot: a behaviour has no box for it. The phrases say "it" where the node goes ("make
// [it] draggable"); a node named there ("make the rock draggable") is the node it's put on, and none is the node the
// sentence is said about (Say it's).
// A number setting is kept between its smallest and biggest; the tests use values inside them.
// ------------------------------------------------------------
import type { Settings } from '../../../behaviours/types';
import type { PackPart, Role, Slot, WordEntry } from '../../types';

/** A test: the sentence, and the settings it sets (the entry's own fixed settings are added to them). */
type T = [say: string, settings?: Settings];

const s = (role: Role, more: Partial<Slot> = {}): Slot => ({ role, ...more });

/** An entry for behaviour `id`: native/behaviour/<id>/<n>. */
function bh(id: string, n: number, e: { phrases: string[]; slots?: Record<string, Slot>; settings?: Settings; says: string; tests: T[] }): WordEntry {
  return {
    id: `native/behaviour/${id}/${n}`,
    target: e.settings ? { kind: 'behaviour', id, settings: e.settings } : { kind: 'behaviour', id },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, set]) => {
      const all = { ...(e.settings ?? {}), ...(set ?? {}) };
      return { say, make: { kind: 'behaviour' as const, id, ...(Object.keys(all).length ? { args: all } : {}) } };
    }),
  };
}

/** "it" or "this", where the node goes (may be left out). */
const IT = '[(it|this)]';
/** "top down", however it's written. */
const TOP_DOWN = '(top down|top - down|topdown)';

export const BEHAVIOURS: PackPart = {
  entries: [
    // ---------------- 👆 Touch & placing ----------------
    bh('draggable', 1, {
      phrases: [`make ${IT} draggable`, 'let (me|the player) drag (it|this) [around]', '(it|this) can be dragged', 'drag (it|this) with [the] finger'],
      says: 'make it draggable',
      tests: [['make it draggable'], ['make the rock draggable'], ['let the player drag it around']],
    }),
    bh('draggable', 2, {
      phrases: [`make ${IT} draggable after (holding [it]|a hold) [for {hold}]`, '(hold|press and hold) (it|this) [for {hold}] to drag [it]'],
      slots: { hold: s('seconds', { default: 0.4 }) },
      settings: { start: 'hold' },
      says: 'make it draggable after holding it for {hold} seconds',
      tests: [['make it draggable after holding it for 1 second', { hold: 1 }], ['make the rock draggable after a hold']],
    }),
    bh('draggable', 3, {
      phrases: [`make ${IT} draggable (across|sideways|left and right) only`, 'drag (it|this) (across|sideways|left and right) only', 'only drag (it|this) (across|sideways|left and right)'],
      settings: { axis: 'x' },
      says: 'make it draggable across only',
      tests: [['make it draggable sideways only']],
    }),
    bh('draggable', 4, {
      phrases: [`make ${IT} draggable up and down only`, 'drag (it|this) up and down only', 'only drag (it|this) up and down'],
      settings: { axis: 'y' },
      says: 'make it draggable up and down only',
      tests: [['make it draggable up and down only']],
    }),
    bh('gridSnap', 1, {
      phrases: [`snap ${IT} to [the] grid`, `(keep|put) ${IT} on [the] grid`, `make ${IT} snap to [the] grid`, '[add] grid snapping'],
      says: 'snap it to the grid',
      tests: [['snap it to the grid'], ['make the coin snap to the grid']],
    }),
    bh('gridSnap', 2, {
      phrases: [`snap ${IT} to a {size} [(px|pixel)] grid`, `snap ${IT} to [the] grid (of|every) {size} [(px|pixels)]`, `make ${IT} snap to a {size} [(px|pixel)] grid`],
      slots: { size: s('number') },
      says: 'snap it to a {size} px grid',
      tests: [['snap it to a 40 pixel grid', { size: 40 }]],
    }),
    bh('gridSnap', 3, {
      phrases: [`snap ${IT} to [the] grid [with] one per (cell|square)`, `make ${IT} snap to [the] grid [with] one per (cell|square)`],
      settings: { one: true },
      says: 'snap it to the grid one per cell',
      tests: [['snap it to the grid one per cell']],
    }),
    bh('gridSnap', 4, {
      phrases: ['drag (it|this) cell by cell', `snap ${IT} (cell by cell|to the grid) while (dragging|dragged|it is dragged|it's dragged)`],
      settings: { drag: true },
      says: 'snap it to the grid cell by cell while it is dragged',
      tests: [['drag it cell by cell']],
    }),

    // ---------------- 🏃 Moving ----------------
    bh('platformer', 1, {
      phrases: [`make ${IT} a platformer [character]`, `make ${IT} (run and jump|a running and jumping character)`, 'give [it] platformer (controls|movement)', 'add platformer (controls|movement)'],
      says: 'make it a platformer character',
      tests: [['make it a platformer'], ['make the player a platformer character']],
    }),
    bh('platformer', 2, {
      phrases: [`make ${IT} a platformer [character] with a {jump} [(px|pixel)] jump`, `make ${IT} a platformer [character] that jumps {jump} [(px|pixels)] [high]`],
      slots: { jump: s('number') },
      says: 'make it a platformer character with a {jump} px jump',
      tests: [['make it a platformer with a 200 pixel jump', { jump: 200 }]],
    }),
    bh('platformer', 3, {
      phrases: [`make ${IT} a platformer [character] with [a] double jump`, 'give [it] a double jump', 'add a double jump'],
      settings: { air: 1 },
      says: 'give it a double jump',
      tests: [['give it a double jump'], ['make it a platformer with a double jump']],
    }),
    bh('platformer', 4, {
      phrases: [`make ${IT} a platformer (enemy|helper)`, `make ${IT} a platformer [character] (that the player doesn't control|not controlled by the player)`],
      settings: { player: false },
      says: 'make it a platformer enemy',
      tests: [['make the rock a platformer enemy']],
    }),
    bh('platformer', 5, {
      phrases: [`make ${IT} a platformer [character] (that runs at|running at|with a run speed of) {speed}`],
      slots: { speed: s('number') },
      says: 'make it a platformer character that runs at {speed}',
      tests: [['make it a platformer that runs at 6', { speed: 6 }]],
    }),
    bh('platform', 1, {
      phrases: [`make ${IT} a [solid] platform`, `make ${IT} something to stand on`, 'let (characters|platformers|players) stand on (it|this)'],
      says: 'make it a platform',
      tests: [['make it a platform'], ['make the rock a solid platform']],
    }),
    bh('platform', 2, {
      phrases: [`make ${IT} a (jump through|jump - through|one way) platform`],
      settings: { kind: 'through' },
      says: 'make it a jump through platform',
      tests: [['make it a jump through platform'], ['make it a one way platform']],
    }),
    bh('platform', 3, {
      phrases: [`make ${IT} a (moving|sliding) platform [that goes] (across|left and right|side to side) [by {dist}]`],
      slots: { dist: s('number', { default: 160 }) },
      settings: { moves: 'x' },
      says: 'make it a moving platform that goes across by {dist}',
      tests: [['make it a moving platform that goes left and right'], ['make it a moving platform that goes side to side by 200', { dist: 200 }]],
    }),
    bh('platform', 4, {
      phrases: [`make ${IT} a (moving|lift) platform [that goes] up and down [by {dist}]`, `make ${IT} a lift`],
      slots: { dist: s('number', { default: 160 }) },
      settings: { moves: 'y' },
      says: 'make it a moving platform that goes up and down by {dist}',
      tests: [['make it a moving platform that goes up and down by 100', { dist: 100 }], ['make it a lift']],
    }),
    bh('platform', 5, {
      phrases: [`make ${IT} a [moving] platform (that follows|along) [the] path {path}`],
      slots: { path: s('path') },
      settings: { moves: 'path' },
      says: 'make it a platform that follows the path {path}',
      tests: [['make it a platform that follows the path Track', { path: 'Track' }]],
    }),
    bh('topDown', 1, {
      phrases: [`give [it] ${TOP_DOWN} (movement|controls)`, `add ${TOP_DOWN} (movement|controls)`, `make ${IT} (walk|move) (with|by) the (joystick|arrow keys|keys)`, `make ${IT} a ${TOP_DOWN} (character|player)`, 'let the player (walk|move) (it|this) around'],
      says: 'give it top down movement',
      tests: [['make it move with the joystick'], ['give it top down movement']],
    }),
    bh('topDown', 2, {
      phrases: [`make ${IT} (walk|move) (in|only) (4|four) (ways|directions)`, `give [it] ${TOP_DOWN} movement in (4|four) (ways|directions)`],
      settings: { ways: '4' },
      says: 'make it walk in four directions',
      tests: [['make it walk in four directions']],
    }),
    bh('topDown', 3, {
      phrases: [`make ${IT} (walk|move) (in|only) (8|eight) (ways|directions)`, `give [it] ${TOP_DOWN} movement in (8|eight) (ways|directions)`],
      settings: { ways: '8' },
      says: 'make it walk in eight directions',
      tests: [['make it move in 8 directions']],
    }),
    bh('topDown', 4, {
      phrases: [`make ${IT} (walk|move) with the joystick at [(a|the)] speed [of] {speed}`, `give [it] ${TOP_DOWN} movement (at|with) [(a|the)] [top] speed [of] {speed}`],
      slots: { speed: s('number') },
      says: 'give it top down movement at speed {speed}',
      tests: [['make it move with the joystick at speed 6', { speed: 6 }]],
    }),
    bh('humanControls', 1, {
      phrases: [`give ${IT} (human|person|people|galaxy defenders) controls`, `make ${IT} (walk|move) like a (person|human)`, `make ${IT} (walk|jog|run) and sprint [with the joystick]`],
      says: 'give it human controls',
      tests: [['give it human controls'], ['make it walk like a person']],
    }),
    bh('humanControls', 2, {
      phrases: [`give ${IT} (human|person) controls (up to|that only) (jog|jogs|jogging)`, `make ${IT} (jog|walk and jog) at most`],
      settings: { top: 'jog' },
      says: 'give it human controls up to a jog',
      tests: [['give it human controls up to jog']],
    }),
    bh('vehicle', 1, {
      phrases: [`make ${IT} a (vehicle|car)`, `make ${IT} drive like a car`, 'give [it] (car|vehicle) steering', 'add (car|vehicle) steering', 'let the player drive (it|this)'],
      says: 'make it drive like a car',
      tests: [['make it a car'], ['make the player drive like a car']],
    }),
    bh('vehicle', 2, {
      phrases: [`make ${IT} a tank`, `make ${IT} drive like a tank`, 'give [it] tank (steering|controls)', 'add tank (steering|controls)'],
      settings: { mode: 'tank' },
      says: 'make it drive like a tank',
      tests: [['make it drive like a tank']],
    }),
    bh('vehicle', 3, {
      phrases: [`make ${IT} a car with {grip} (%|percent) grip`],
      slots: { grip: s('number') },
      says: 'make it a car with {grip}% grip',
      tests: [['make it a car with 30% grip', { grip: 30 }]],
    }),
    bh('vehicle', 4, {
      phrases: [`make ${IT} a car that drifts [a lot]`, `make ${IT} drift like a car on ice`],
      settings: { grip: 25 },
      says: 'make it a car that drifts',
      tests: [['make it a car that drifts']],
    }),
    // 🚀 Moves by itself: a rock that falls, a cloud that drifts, a ship that flies up
    bh('mover', 1, {
      phrases: [`make ${IT} (fall|drop) [down] by itself`, `make ${IT} fall [down] on its own`],
      settings: { way: 'down' },
      says: 'make it fall by itself',
      tests: [['make it fall by itself'], ['make the rock fall on its own']],
    }),
    bh('mover', 2, {
      phrases: [`make ${IT} (move|go|fly|drift|float) (up|upwards|upward) by itself`],
      settings: { way: 'up' },
      says: 'make it move up by itself',
      tests: [['make it fly up by itself']],
    }),
    bh('mover', 3, {
      phrases: [`make ${IT} (move|go|fly|drift|scroll) (left|leftwards) by itself`],
      settings: { way: 'left' },
      says: 'make it move left by itself',
      tests: [['make it drift left by itself']],
    }),
    bh('mover', 4, {
      phrases: [`make ${IT} (move|go|fly|drift|scroll) (right|rightwards) by itself`],
      settings: { way: 'right' },
      says: 'make it move right by itself',
      tests: [['make it move right by itself']],
    }),
    bh('mover', 5, {
      phrases: [`make ${IT} fall by itself at [(a|the)] speed [of] {speed}`],
      slots: { speed: s('number') },
      settings: { way: 'down' },
      says: 'make it fall by itself at speed {speed}',
      tests: [['make it fall by itself at speed 5', { speed: 5 }]],
    }),
    // 🏭 Spawner: it makes copies of a node, over and over
    bh('spawner', 1, {
      phrases: [`make ${IT} a spawner (of|for) [the] {what}`, `make ${IT} spawn [the] {what} over and over`],
      slots: { what: s('node') },
      says: 'make it a spawner of {what}',
      tests: [['make it a spawner of rock', { what: 'Rock' }]],
    }),
    // 🎱 Physics body: a ball, a wall, a peg, a cup, a track
    bh('physicsBody', 1, {
      phrases: [`make ${IT} a (physics|bouncy|rolling) ball`, `make ${IT} fall and bounce (with|by) physics`],
      settings: { kind: 'falls', shape: 'round' },
      says: 'make it a physics ball',
      tests: [['make it a physics ball'], ['make it a bouncy ball']],
    }),
    bh('physicsBody', 2, {
      phrases: [`make ${IT} a (physics|solid) (wall|floor|ramp|shelf) [for [the] balls]`, `make ${IT} (stop|catch) [the] balls [like a wall]`],
      settings: { kind: 'fixed', shape: 'box' },
      says: 'make it a physics wall',
      tests: [['make it a physics wall'], ['make it a solid ramp for the balls']],
    }),
    bh('physicsBody', 3, {
      phrases: [`make ${IT} a (physics|plinko|pachinko) peg`, `make ${IT} a [round] bumper [for [the] balls]`],
      settings: { kind: 'fixed', shape: 'round' },
      says: 'make it a physics peg',
      tests: [['make it a plinko peg'], ['make it a round bumper']],
    }),
    bh('physicsBody', 4, {
      phrases: [`make ${IT} a (physics|ball) (cup|bucket|basket) [I can drag]`, `make ${IT} (catch|hold) [the] balls like a (cup|bucket)`],
      settings: { kind: 'moved', shape: 'cup' },
      says: 'make it a physics cup',
      tests: [['make it a physics cup'], ['make it a ball bucket']],
    }),
    bh('physicsBody', 5, {
      phrases: [`make ${IT} a (marble run|marble track|ball track) along [the] path {path}`, `make ${IT} a track for [the] balls along [the] path {path}`],
      slots: { path: s('path') },
      settings: { kind: 'fixed', shape: 'path' },
      says: 'make it a marble run along the path {path}',
      tests: [['make it a marble run along the path Track', { path: 'Track' }]],
    }),
    // 🔢 Gate: what passes through is multiplied, added to, taken away or divided
    bh('gate', 1, {
      phrases: [`make ${IT} a (times|multiply|multiplier) gate (for|of) [the] {what} [by] {amount}`, `make ${IT} multiply [the] {what} [that pass through] by {amount}`],
      slots: { what: s('node'), amount: s('number') },
      settings: { op: 'times' },
      says: 'make it a times gate for the {what} by {amount}',
      tests: [['make it a times gate for the coin by 3', { what: 'Coin', amount: 3 }]],
    }),
    bh('gate', 2, {
      phrases: [`make ${IT} a (plus|add) gate (for|of) [the] {what} [by] {amount}`, `make ${IT} add {amount} more [of the] {what} [that pass through]`],
      slots: { what: s('node'), amount: s('number') },
      settings: { op: 'plus' },
      says: 'make it a plus gate for the {what} by {amount}',
      tests: [['make it a plus gate for the coin by 5', { what: 'Coin', amount: 5 }]],
    }),
    bh('gate', 3, {
      phrases: [`make ${IT} a (minus|subtract) gate (for|of) [the] {what} [by] {amount}`, `make ${IT} take away {amount} [of the] {what}`],
      slots: { what: s('node'), amount: s('number') },
      settings: { op: 'minus' },
      says: 'make it a minus gate for the {what} by {amount}',
      tests: [['make it a minus gate for the coin by 4', { what: 'Coin', amount: 4 }]],
    }),
    bh('gate', 4, {
      phrases: [`make ${IT} a (divide|divided by|split) gate (for|of) [the] {what} [by] {amount}`, `make ${IT} keep one [of the] {what} in {amount}`],
      slots: { what: s('node'), amount: s('number') },
      settings: { op: 'divide' },
      says: 'make it a divide gate for the {what} by {amount}',
      tests: [['make it a divide gate for the coin by 2', { what: 'Coin', amount: 2 }]],
    }),
    // ⚔️ Turn battler: a unit in a turn battle
    bh('turnBattler', 1, {
      phrases: [`make ${IT} a (hero|fighter|unit) in [a] turn [based] battle`, `make ${IT} fight [in] turns [on the heroes team]`],
      settings: { team: 'heroes' },
      says: 'make it a hero in a turn battle',
      tests: [['make it a hero in a turn battle'], ['make it fight in turns']],
    }),
    bh('turnBattler', 2, {
      phrases: [`make ${IT} (an enemy|a foe|a monster) in [a] turn [based] battle`, `make ${IT} fight [in] turns on the (foes|enemies|enemy) team`],
      settings: { team: 'foes' },
      says: 'make it a foe in a turn battle',
      tests: [['make it an enemy in a turn battle'], ['make it fight in turns on the enemy team']],
    }),
    bh('turnBattler', 3, {
      phrases: [`make ${IT} a (hero|unit) that (strikes|attacks|hits) the (foe|enemy) I tap`, `let me tap (the foe|the enemy|foes|enemies) for ${IT} to (strike|attack|hit)`],
      settings: { team: 'heroes', act: 'tap' },
      says: 'make it a hero that strikes the foe I tap',
      tests: [['make it a hero that attacks the enemy I tap'], ['let me tap enemies for it to strike']],
    }),
    bh('turnBattler', 4, {
      phrases: [`make ${IT} a healer in [a] turn [based] battle`, `make ${IT} heal [(its|the)] (team|allies) in turns`],
      settings: { team: 'heroes', act: 'heal' },
      says: 'make it a healer in a turn battle',
      tests: [['make it a healer in a turn battle'], ['make it heal its team in turns']],
    }),
    // 🎲 Turn battle waves: the foes in waves
    bh('battleWaves', 1, {
      phrases: [`make ${IT} bring [the] {foe} in waves [for a turn battle]`, `make ${IT} (send|spawn) waves of [the] {foe} [to fight in turns]`],
      slots: { foe: s('node') },
      says: 'make it bring the {foe} in waves',
      tests: [['make it bring the rock in waves', { foe: 'Rock' }], ['make it spawn waves of the rock', { foe: 'Rock' }]],
    }),
    bh('joint', 1, {
      phrases: [`hang ${IT} from [the] {to} [(by|on) a rope]`, `(tie|join|attach) ${IT} to [the] {to} (with|by) a rope`],
      slots: { to: s('node') },
      says: 'hang it from the {to} by a rope',
      tests: [['hang it from the player', { to: 'Player' }], ['tie it to the rock with a rope', { to: 'Rock' }]],
    }),
    bh('joint', 2, {
      phrases: [`(pin|join) ${IT} to [the] {to} (with|by) a pin`, `make ${IT} swing (from|round|around) [the] {to}`],
      slots: { to: s('node') },
      settings: { kind: 'pin' },
      says: 'pin it to the {to}',
      tests: [['make it swing from the player', { to: 'Player' }]],
    }),
    bh('joint', 3, {
      phrases: [`(join|attach) ${IT} to [the] {to} (with|by|on) a spring`, `make ${IT} wobble on [the] {to} [like a bobblehead]`],
      slots: { to: s('node') },
      settings: { kind: 'spring' },
      says: 'join it to the {to} by a spring',
      tests: [['attach it to the player with a spring', { to: 'Player' }]],
    }),
    bh('joint', 4, {
      phrases: [`make ${IT} a trailer (of|for|behind) [the] {to}`, `tow ${IT} behind [the] {to}`],
      slots: { to: s('node') },
      settings: { turn: 'toward' },
      says: 'tow it behind the {to}',
      tests: [['tow it behind the player', { to: 'Player' }]],
    }),
    bh('joint', 5, {
      phrases: [`tie ${IT} to [the] {to} like a balloon`, `make ${IT} float (from|on) [the] {to} like a balloon`],
      slots: { to: s('node') },
      settings: { gravity: -0.2 },
      says: 'tie it to the {to} like a balloon',
      tests: [['tie it to the player like a balloon', { to: 'Player' }]],
    }),

    // ---------------- 🧠 Thinking (AI) ----------------
    bh('wander', 1, {
      phrases: [`make ${IT} wander [(about|around)] [by itself]`, `make ${IT} (roam|walk about|walk around) [by itself]`, '(let|have) (it|this) wander [(about|around)]'],
      says: 'make it wander',
      tests: [['make it wander'], ['make the rock walk around by itself']],
    }),
    bh('wander', 2, {
      phrases: [`make ${IT} wander (anywhere|all over the room|around the room)`],
      settings: { area: 'room' },
      says: 'make it wander anywhere in the room',
      tests: [['make it wander anywhere']],
    }),
    bh('wander', 3, {
      phrases: [`make ${IT} wander [up to] {radius} [(px|pixels)] from home`, `make ${IT} wander near home within {radius} [(px|pixels)]`],
      slots: { radius: s('number') },
      settings: { area: 'home' },
      says: 'make it wander up to {radius} px from home',
      tests: [['make it wander up to 300 pixels from home', { radius: 300 }]],
    }),
    bh('wander', 4, {
      phrases: [`make ${IT} wander at [(a|the)] speed [of] {speed}`],
      slots: { speed: s('number') },
      says: 'make it wander at speed {speed}',
      tests: [['make it wander at speed 2', { speed: 2 }]],
    }),
    bh('wander', 5, {
      phrases: [`make ${IT} wander slowly`],
      settings: { speed: 0.8 },
      says: 'make it wander slowly',
      tests: [['make it wander slowly']],
    }),
    bh('wander', 6, {
      phrases: [`make ${IT} wander (quickly|fast)`],
      settings: { speed: 3 },
      says: 'make it wander quickly',
      tests: [['make it wander quickly']],
    }),
    bh('flock', 1, {
      phrases: [`make ${IT} flock [with its own kind]`, `make ${IT} move in a (flock|swarm|school|group|herd)`, 'make them flock [together]'],
      says: 'make it flock',
      tests: [['make it flock'], ['make them flock together']],
    }),
    bh('flock', 2, {
      phrases: [`make ${IT} flock with [the] {others}`],
      slots: { others: s('node') },
      says: 'make it flock with the {others}',
      tests: [['make it flock with the rocks', { others: 'Rock' }]],
    }),
    bh('flock', 3, {
      phrases: [`make ${IT} flock (after|behind|following|toward|towards) the player`, 'make [the] flock follow the player'],
      settings: { follow: 'player' },
      says: 'make it flock after the player',
      tests: [['make the flock follow the player']],
    }),
    bh('flock', 4, {
      phrases: [`make ${IT} flock (after|behind|following) [the] {leader}`, 'make [the] flock follow [the] {leader}'],
      slots: { leader: s('node') },
      settings: { follow: 'node' },
      says: 'make it flock after the {leader}',
      tests: [['make it flock behind the rock', { leader: 'Rock' }]],
    }),
    bh('pathfinding', 1, {
      phrases: [`make ${IT} find [(a|its)] way to [the] {target}`, `make ${IT} go (round|around) [the] walls to [the] {target}`, `make ${IT} (pathfind|path find) to [the] {target}`],
      slots: { target: s('node') },
      says: 'make it find its way to the {target}',
      tests: [['make it find its way to the coin', { target: 'Coin' }]],
    }),
    bh('pathfinding', 2, {
      phrases: [`make ${IT} find [(a|its)] way to the player`, `make ${IT} (follow|go after) the player [round walls]`],
      says: 'make it find its way to the player',
      tests: [['make it find its way to the player']],
    }),
    bh('pathfinding', 3, {
      phrases: ['(tap|click) to move (it|this)', `make ${IT} go (where|to where) (I tap|the screen is tapped|you tap)`, `make ${IT} walk to where I tap`],
      settings: { to: 'tap' },
      says: 'make it go where the screen is tapped',
      tests: [['make it go where I tap'], ['tap to move it']],
    }),
    bh('pathfinding', 4, {
      phrases: [`make ${IT} go where [the] message {message} sends it`],
      slots: { message: s('text') },
      settings: { to: 'message' },
      says: 'make it go where the message {message} sends it',
      tests: [['make it go where the message go sends it', { message: 'go' }]],
    }),
    bh('pathfinding', 5, {
      phrases: [`make ${IT} find [(a|its)] way to [the] {target} along the grid`],
      slots: { target: s('node') },
      settings: { ways: 'grid' },
      says: 'make it find its way to the {target} along the grid',
      tests: [['make it find its way to the coin along the grid', { target: 'Coin' }]],
    }),
    bh('followAttack', 1, {
      phrases: [`make ${IT} (chase|hunt|attack) the player`, `make ${IT} (follow and attack|chase and attack) the player`, `make ${IT} an enemy that (chases|attacks) the player`],
      says: 'make it chase and attack the player',
      tests: [['make it chase the player'], ['make the rock an enemy that chases the player']],
    }),
    bh('followAttack', 2, {
      phrases: [`make ${IT} (chase|hunt|attack) [the] {target}`, `make ${IT} (follow and attack|chase and attack) [the] {target}`],
      slots: { target: s('node') },
      says: 'make it chase and attack the {target}',
      tests: [['make it attack the rock', { target: 'Rock' }]],
    }),
    bh('followAttack', 3, {
      phrases: [`make ${IT} (chase|attack) [the] {target} (doing|dealing|for) {damage} damage`],
      slots: { target: s('node'), damage: s('number') },
      says: 'make it attack the {target} for {damage} damage',
      tests: [['make it attack the player for 2 damage', { target: 'Player', damage: 2 }]],
    }),
    bh('followAttack', 4, {
      phrases: [`make ${IT} chase the player (from|within) {sight} [(px|pixels)] [away]`],
      slots: { sight: s('number') },
      says: 'make it chase the player from {sight} px away',
      tests: [['make it chase the player from 400 pixels away', { sight: 400 }]],
    }),

    bh('hunter', 1, {
      phrases: [`make ${IT} (hunt|hunt down) weaker things`, `make ${IT} a hunter`, `give ${IT} hunter ai`],
      says: 'make it a hunter',
      tests: [['make it a hunter'], ['give it hunter ai']],
    }),
    bh('predator', 1, {
      phrases: [`make ${IT} a predator`, `give ${IT} predator ai`],
      says: 'make it a predator',
      tests: [['make it a predator'], ['give it predator ai']],
    }),
    bh('predator', 2, {
      phrases: [`make ${IT} (stalk|hunt) [the] {prey} and (chase|attack) (it|them)`],
      slots: { prey: s('node') },
      says: 'make it hunt the {prey}',
      tests: [['make it hunt the rabbit and chase it', { prey: 'Rabbit' }]],
    }),

    // ---------------- ❤️ Health & fighting ----------------
    bh('health', 1, {
      phrases: [`give ${IT} health`, `give ${IT} hit points`, `make ${IT} able to (get hurt|be hurt)`],
      says: 'give it health',
      tests: [['give it health'], ['give the rock health']],
    }),
    bh('health', 2, {
      phrases: [`give ${IT} {most} (health|hit points|hp)`, `make ${IT} (die|break) after {most} hits`],
      slots: { most: s('number') },
      says: 'give it {most} health',
      tests: [['give it 10 health', { most: 10 }], ['make the rock break after 3 hits', { most: 3 }]],
    }),
    bh('health', 3, {
      phrases: [`make ${IT} (get hurt|take damage|lose health) when (hit|shot) by [the] {shots}`, 'make [the] {shots} hurt (it|this)'],
      slots: { shots: s('node') },
      says: 'make it get hurt when hit by {shots}',
      tests: [['make it take damage when hit by bullets', { shots: 'Bullet' }]],
    }),
    bh('health', 4, {
      phrases: [`make ${IT} (get hurt|take damage|lose health) (when it touches|by touching|from touching) [the] {touch}`],
      slots: { touch: s('node') },
      says: 'make it get hurt by touching {touch}',
      tests: [['make it get hurt by touching the rocks', { touch: 'Rock' }]],
    }),
    bh('health', 5, {
      phrases: [`make ${IT} (come back|respawn) when it dies`, `make ${IT} (come back|respawn) when its health runs out`],
      settings: { end: 'respawn' },
      says: 'make it come back when it dies',
      tests: [['make it respawn when it dies']],
    }),
    bh('health', 6, {
      phrases: [`make ${IT} lose the game when (it dies|its health runs out)`, `make ${IT} end the game at zero health`],
      settings: { end: 'over' },
      says: 'make it lose the game when its health runs out',
      tests: [['make it lose the game when its health runs out']],
    }),
    bh('health', 7, {
      phrases: ['always show [its] health bar', 'show [its] health bar all the time'],
      settings: { bar: 'always' },
      says: 'always show its health bar',
      tests: [['always show its health bar']],
    }),
    // 🩺 Body stats (Galaxy Defenders' human body as numbers)
    bh('bodyStats', 1, {
      phrases: [`give ${IT} (body stats|vitals|a body)`, `give ${IT} (a heart rate|stamina and hunger|needs like a person)`],
      says: 'give it body stats',
      tests: [['give it body stats'], ['give the player vitals']],
    }),
    bh('bodyStats', 2, {
      phrases: [`give ${IT} a (man's|man|male) body`, `make ${IT} (a man|male)`],
      settings: { sex: 'male' },
      says: "give it a man's body",
      tests: [["give it a man's body"]],
    }),
    bh('bodyStats', 3, {
      phrases: [`give ${IT} a (woman's|woman|female) body`, `make ${IT} (a woman|female)`],
      settings: { sex: 'female' },
      says: "give it a woman's body",
      tests: [["give it a woman's body"]],
    }),
    bh('autoShooter', 1, {
      phrases: [`make ${IT} (shoot|fire) {shot} (by itself|automatically|on its own)`, `make ${IT} an auto shooter (that shoots|shooting|firing) {shot}`, `make ${IT} keep (shooting|firing) {shot}`],
      slots: { shot: s('node') },
      says: 'make it shoot {shot} by itself',
      tests: [['make it shoot bullets by itself', { shot: 'Bullet' }]],
    }),
    bh('autoShooter', 2, {
      phrases: [`make ${IT} (shoot|fire) {shot} at [the] [nearest] {target}`, `make ${IT} (shoot|fire) {shot} at [the] [nearest] {target} (by itself|automatically)`],
      slots: { shot: s('node'), target: s('node') },
      says: 'make it shoot {shot} at the nearest {target}',
      tests: [['make it shoot bullets at the nearest rock', { shot: 'Bullet', target: 'Rock' }]],
    }),
    bh('autoShooter', 3, {
      phrases: [`make ${IT} (shoot|fire) {shot} (straight ahead|forward|where it faces) (by itself|automatically)`, `make ${IT} keep (shooting|firing) {shot} (straight ahead|forward)`],
      slots: { shot: s('node') },
      settings: { aim: 'ahead' },
      says: 'make it shoot {shot} straight ahead by itself',
      tests: [['make it fire bullets straight ahead automatically', { shot: 'Bullet' }]],
    }),
    bh('autoShooter', 4, {
      phrases: [`make ${IT} (shoot|fire) {shot} every {every}`],
      slots: { shot: s('node'), every: s('seconds') },
      says: 'make it shoot {shot} every {every} seconds',
      tests: [['make it fire bullets every 2 seconds', { shot: 'Bullet', every: 2 }]],
    }),
    bh('autoShooter', 5, {
      phrases: [`make ${IT} (shoot|fire) {shot} at the finger`],
      slots: { shot: s('node') },
      settings: { aim: 'finger' },
      says: 'make it shoot {shot} at the finger',
      tests: [['make it shoot bullets at the finger', { shot: 'Bullet' }]],
    }),

    // ---------------- ✨ Looks & effects ----------------
    bh('bobSway', 1, {
      phrases: [`make ${IT} (bob|float|hover|sway) [up and down]`, `make ${IT} (bob|float) and sway`, 'give [it] bob and sway', 'add bob and sway'],
      says: 'make it bob and sway',
      tests: [['make it float up and down'], ['make the coin bob']],
    }),
    bh('bobSway', 2, {
      phrases: [`make ${IT} (bob|float) [up and down] by {bob} [(px|pixels)]`],
      slots: { bob: s('number') },
      says: 'make it bob up and down by {bob} px',
      tests: [['make it bob by 10 pixels', { bob: 10 }]],
    }),
    bh('bobSway', 3, {
      phrases: [`make ${IT} sway [side to side] by {rock} [degrees]`],
      slots: { rock: s('degrees') },
      says: 'make it sway side to side by {rock} degrees',
      tests: [['make it sway by 15 degrees', { rock: 15 }]],
    }),
    bh('bobSway', 4, {
      phrases: [`make ${IT} (bob|float) slowly`],
      settings: { seconds: 4 },
      says: 'make it float slowly',
      tests: [['make it float slowly']],
    }),
    bh('bobSway', 5, {
      phrases: [`make ${IT} (bob|float) (quickly|fast)`],
      settings: { seconds: 1 },
      says: 'make it bob quickly',
      tests: [['make it bob quickly']],
    }),
    bh('pulse', 1, {
      phrases: [`make ${IT} pulse`, `make ${IT} (grow and shrink|throb|breathe)`],
      says: 'make it pulse',
      tests: [['make it pulse'], ['make the coin grow and shrink']],
    }),
    bh('pulse', 2, {
      phrases: [`make ${IT} pulse by {grow} (%|percent)`],
      slots: { grow: s('number') },
      says: 'make it pulse by {grow}%',
      tests: [['make it pulse by 20%', { grow: 20 }]],
    }),
    bh('pulse', 3, {
      phrases: [`make ${IT} (beat|pulse) like a (heart|heartbeat)`],
      settings: { style: 'heart' },
      says: 'make it beat like a heart',
      tests: [['make it beat like a heart']],
    }),
    bh('pulse', 4, {
      phrases: [`make ${IT} pop (now and then|every so often|to get attention)`],
      settings: { style: 'pop' },
      says: 'make it pop every so often',
      tests: [['make it pop every so often']],
    }),
    bh('flashFade', 1, {
      phrases: [`make ${IT} fade in and out`, `make ${IT} fade in when (it is|it's) made and fade out when (it is|it's) destroyed`, 'give [it] flash and fade', 'add flash and fade'],
      says: 'make it fade in and out',
      tests: [['make it fade in and out']],
    }),
    bh('flashFade', 2, {
      phrases: [`make ${IT} fade in (over|in) {fadeIn}`],
      slots: { fadeIn: s('seconds') },
      says: 'make it fade in over {fadeIn} seconds',
      tests: [['make it fade in over 1 second', { fadeIn: 1 }]],
    }),
    bh('flashFade', 3, {
      phrases: [`make ${IT} fade out (over|in) {fadeOut} when (it is|it's) destroyed`, `make ${IT} fade out (over|in) {fadeOut} as it goes`],
      slots: { fadeOut: s('seconds') },
      says: 'make it fade out over {fadeOut} seconds when it is destroyed',
      tests: [["make it fade out over 2 seconds when it's destroyed", { fadeOut: 2 }]],
    }),
    bh('flashFade', 4, {
      phrases: [`make ${IT} (blink|flash) when (it is|it's) hurt`, `make ${IT} blink when it gets [the] message {message}`],
      slots: { message: s('text', { default: 'hurt' }) },
      says: 'make it blink when it gets the message {message}',
      tests: [["make it blink when it's hurt"], ['make it blink when it gets the message hit', { message: 'hit' }]],
    }),
    bh('flashFade', 5, {
      phrases: [`make ${IT} flash {colour} when (it is|it's) (hurt|hit)`],
      slots: { colour: s('color') },
      settings: { how: 'flash' },
      says: 'make it flash {colour} when it is hurt',
      tests: [["make it flash red when it's hurt", { colour: '#ff0000' }]],
    }),
    bh('shake', 1, {
      phrases: [`make ${IT} shake when (it is|it's) (hurt|hit)`, `make ${IT} shake when hit`],
      says: 'make it shake when it is hurt',
      tests: [["make it shake when it's hit"]],
    }),
    bh('shake', 2, {
      phrases: [`make ${IT} shake when it gets [the] message {message}`],
      slots: { message: s('text') },
      says: 'make it shake when it gets the message {message}',
      tests: [['make it shake when it gets the message boom', { message: 'boom' }]],
    }),
    bh('shake', 3, {
      phrases: [`make ${IT} and the (camera|screen) shake when (it is|it's) (hurt|hit)`, `make ${IT} shake [the] (camera|screen) too when (it is|it's) (hurt|hit)`],
      settings: { camera: 6 },
      says: 'make it and the camera shake when it is hurt',
      tests: [["make it and the camera shake when it's hit"]],
    }),
    bh('shake', 4, {
      phrases: [`make ${IT} wobble when (it is|it's) (hurt|hit)`],
      settings: { how: 'turn' },
      says: 'make it wobble when it is hurt',
      tests: [["make it wobble when it's hurt"]],
    }),
    bh('tween', 1, {
      phrases: [`make ${IT} pop in [when (it is|it's) made]`, `make ${IT} grow in from nothing`],
      settings: { size: 0 },
      says: 'make it pop in',
      tests: [['make it pop in']],
    }),
    bh('tween', 2, {
      phrases: [`make ${IT} bounce in [when (it is|it's) made]`],
      settings: { size: 0, ease: 'bounce' },
      says: 'make it bounce in',
      tests: [['make it bounce in']],
    }),
    bh('tween', 3, {
      phrases: [`make ${IT} slide in from (below|the bottom)`],
      settings: { y: 200 },
      says: 'make it slide in from below',
      tests: [['make it slide in from below']],
    }),
    bh('tween', 4, {
      phrases: [`make ${IT} slide in from (above|the top)`],
      settings: { y: -200 },
      says: 'make it slide in from above',
      tests: [['make it slide in from the top']],
    }),
    bh('tween', 5, {
      phrases: [`make ${IT} slide in from the left`],
      settings: { x: -200 },
      says: 'make it slide in from the left',
      tests: [['make it slide in from the left']],
    }),
    bh('tween', 6, {
      phrases: [`make ${IT} slide in from the right`],
      settings: { x: 200 },
      says: 'make it slide in from the right',
      tests: [['make it slide in from the right']],
    }),
    bh('tween', 7, {
      phrases: [`make ${IT} spin in [when (it is|it's) made]`],
      settings: { turn: 360, size: 0 },
      says: 'make it spin in',
      tests: [['make it spin in']],
    }),

    // ---------------- 🎒 Items ----------------
    bh('collectible', 1, {
      phrases: [`make ${IT} (collectible|a collectible|a pickup)`, `make ${IT} something (to collect|you can collect|the player collects)`, 'let the player collect (it|this)'],
      says: 'make it a collectible',
      tests: [['make it collectible'], ['make the coin a pickup']],
    }),
    bh('collectible', 2, {
      phrases: [`make ${IT} (a collectible|collectible|a pickup) (worth|that gives|giving) {amount} points`],
      slots: { amount: s('number') },
      settings: { gives: 'score' },
      says: 'make it a collectible worth {amount} points',
      tests: [['make it a collectible worth 10 points', { amount: 10 }]],
    }),
    bh('collectible', 3, {
      phrases: [`make ${IT} (a collectible|collectible|a pickup) (worth|that gives|giving) {amount} {name}`],
      slots: { amount: s('number'), name: s('text') },
      settings: { gives: 'var' },
      says: 'make it a collectible worth {amount} {name}',
      tests: [['make the coin a pickup that gives 5 gold', { amount: 5, name: 'gold' }]],
    }),
    bh('collectible', 4, {
      phrases: [`make ${IT} (a collectible|collectible|a pickup) that heals {amount} [health]`],
      slots: { amount: s('number') },
      settings: { gives: 'health' },
      says: 'make it a pickup that heals {amount}',
      tests: [['make it a pickup that heals 20', { amount: 20 }]],
    }),
    bh('collectible', 5, {
      phrases: [`make ${IT} (a collectible|collectible|a pickup) that gives {amount} [extra] lives`, `make ${IT} (an extra life|a one up)`],
      slots: { amount: s('number', { default: 1 }) },
      settings: { gives: 'lives' },
      says: 'make it a pickup that gives {amount} lives',
      tests: [['make it a pickup that gives 2 extra lives', { amount: 2 }], ['make it an extra life']],
    }),
    bh('collectible', 6, {
      phrases: [`make ${IT} (a collectible|collectible|an item) that goes in [the] bag`, `make ${IT} something to put in [the] bag`],
      settings: { gives: 'bag' },
      says: 'make it an item that goes in the bag',
      tests: [['make it an item that goes in the bag']],
    }),
    bh('collectible', 7, {
      phrases: [`make ${IT} (a collectible|collectible) with a magnet`, `make ${IT} drift to the player when (near|close)`],
      settings: { magnet: 150 },
      says: 'make it a collectible with a magnet',
      tests: [['make it a collectible with a magnet']],
    }),
    bh('collectible', 8, {
      phrases: [`make ${IT} (a collectible|collectible|a pickup) that comes back after {respawn}`],
      slots: { respawn: s('seconds') },
      says: 'make it a collectible that comes back after {respawn} seconds',
      tests: [['make it a pickup that comes back after 10 seconds', { respawn: 10 }]],
    }),
    bh('weatherEffects', 1, {
      phrases: [`make ${IT} (react to|feel|be affected by) [the] weather`, `give ${IT} weather effects`],
      says: 'make it react to the weather',
      tests: [['make it react to the weather'], ['give the player weather effects']],
    }),
    bh('colony', 1, {
      phrases: [`make ${IT} a (forager|food gatherer)`, `make ${IT} a colony forager`],
      settings: { job: 'forager' },
      says: 'make it a forager',
      tests: [['make it a forager']],
    }),
    bh('colony', 2, {
      phrases: [`make ${IT} a (soldier|colony soldier|defender)`],
      settings: { job: 'soldier' },
      says: 'make it a soldier',
      tests: [['make it a soldier']],
    }),
    bh('colony', 3, {
      phrases: [`make ${IT} a (builder|colony builder|nest builder)`],
      settings: { job: 'builder' },
      says: 'make it a builder',
      tests: [['make it a builder']],
    }),
    bh('colonyNest', 1, {
      phrases: [`make ${IT} a (colony nest|nest that hatches workers)`, `give ${IT} a colony nest`],
      says: 'make it a colony nest',
      tests: [['make it a colony nest']],
    }),
    bh('interactable', 1, {
      phrases: [`make ${IT} (interactable|a door|a chest|a switch|a sign)`, 'let (me|the player) (use|open) (it|this)'],
      says: 'make it interactable',
      tests: [['make it interactable'], ['make the rock a door']],
    }),
    bh('survival', 1, {
      phrases: [`give ${IT} (survival needs|hunger and thirst)`, `make ${IT} get hungry and thirsty`],
      says: 'give it survival needs',
      tests: [['give it survival needs']],
    }),
    bh('combatant', 1, { phrases: [`make ${IT} (a fighter|a combatant|attack things)`, `give ${IT} a (melee|bite|sword) attack`], settings: { style: 'melee' }, says: 'give it a melee attack', tests: [['make it a fighter']] }),
    bh('combatant', 2, { phrases: [`give ${IT} a (ranged|shooting) attack`], settings: { style: 'ranged' }, says: 'give it a ranged attack', tests: [['give it a ranged attack']] }),
    bh('npcTalker', 1, { phrases: [`make ${IT} (an npc|a villager|a shopkeeper|talk)`, `give ${IT} (dialogue|speech lines)`], says: 'make it an NPC that talks', tests: [['make it a villager']] }),
    bh('npcTalker', 2, { phrases: [`make ${IT} a (trader|merchant)`], settings: { trade: true }, says: 'make it a trader', tests: [['make it a merchant']] }),
    bh('statusBars', 1, {
    phrases: [`give ${IT} (status bars|floating bars|a hud)`, `show ${IT} (health|hunger) bars`],
    says: 'give it status bars',
    tests: [['give it status bars']],
  }),
  bh('statusEffects', 1, { phrases: [`give ${IT} status effects`, `make ${IT} (poisonable|burnable|freezable)`], says: 'give it status effects', tests: [['give it status effects']] }),
  bh('minimap', 1, { phrases: [`give ${IT} a (minimap|radar|mini map)`, 'add a minimap'], says: 'give it a minimap', tests: [['give it a minimap']] }),
  bh('prop', 1, {
    phrases: [`make ${IT} (a prop|harvestable|a tree|a rock|a trap|a shelter)`, `let ${IT} be (harvested|pushed)`],
    says: 'make it a world prop',
    tests: [['make it harvestable'], ['make the rock a trap']],
  }),
  bh('bodyTemp', 1, { phrases: [`give ${IT} (body temperature|warmth)`, `make ${IT} (freeze|overheat)`], says: 'give it body temperature', tests: [['give it body temperature']] }),
  bh('colonyPaths', 1, { phrases: [`make ${IT} a (colony pathfinder|trail follower|scent trail forager)`, `give ${IT} colony paths`], says: 'make it a colony pathfinder', tests: [['make it a trail follower']] }),
  bh('quests', 1, {
    phrases: [`give ${IT} (a quest log|quests|a checklist)`, `make ${IT} track quests`],
    says: 'give it a quest log',
    tests: [['give it a quest log'], ['make it track quests']],
  }),
  bh('lightSource', 1, {
    phrases: [`make ${IT} (a light|glow|a torch|a lamp)`, `make ${IT} light up the dark`],
    says: 'make it a light',
    tests: [['make it a torch'], ['make it light up the dark']],
  }),
  bh('ambientLife', 1, { phrases: [`give ${IT} (ambient life|butterflies|fireflies|ambient creatures)`], says: 'give it ambient life', tests: [['give it ambient life'], ['give the rock butterflies']] }),
  bh('crafting', 1, { phrases: [`make ${IT} (a crafting station|a workbench|a furnace)`, `give ${IT} (recipes|crafting)`], says: 'make it a crafting station', tests: [['make it a workbench']] }),
  bh('checkpoint', 1, { phrases: [`make ${IT} a (respawn point|save point|checkpoint flag)`, `give ${IT} a checkpoint`], says: 'make it a respawn point', tests: [['make it a respawn point'], ['give it a checkpoint']] }),
  bh('visionCone', 1, {
    phrases: [`give ${IT} a vision cone`, `make ${IT} a (stealth guard|guard with a vision cone)`],
    says: 'give it a vision cone',
    tests: [['give it a vision cone'], ['make it a stealth guard']],
  }),
  bh('turret', 1, { phrases: [`make ${IT} a (turret|tower|cannon)`], says: 'make it a turret', tests: [['make it a turret']] }),
    bh('turret', 2, { phrases: [`make ${IT} a (turret|tower|cannon) that shoots {target}`], slots: { target: s('node') }, says: 'make it a turret that shoots {target}', tests: [['make it a turret that shoots goblins', { target: 'Goblin' }]] }),
  bh('moveAbilities', 1, { phrases: [`give ${IT} (a dash|move abilities|double jump|wall jump|a sprint)`, `let ${IT} (dash|sprint|double jump|wall jump)`], says: 'give it move abilities', tests: [['give it a dash'], ['let it double jump']] }),
  bh('screenFx', 1, { phrases: [`make ${IT} fade the screen out and in`, `give ${IT} screen effects`], says: 'give it screen effects', tests: [['give it screen effects']] }),
  bh('screenFx', 2, { phrases: [`give ${IT} a low health vignette on {vignetteVar}`], slots: { vignetteVar: s('text') }, says: 'give it a low health vignette on {vignetteVar}', tests: [['give it a low health vignette on hp', { vignetteVar: 'hp' }]] }),
  bh('shop', 1, { phrases: [`make ${IT} (a shop|a merchant|a vendor|a store|a market stall)`, `give ${IT} a shop menu`], says: 'make it a shop', tests: [['make it a merchant']] }),
  bh('shop', 2, { phrases: [`make ${IT} a shop selling {items}`], slots: { items: s('text') }, says: 'make it a shop selling {items}', tests: [['make it a shop selling potions', { items: 'potions' }]] }),
  bh('dialogueChoices', 1, { phrases: [`give ${IT} (a branching conversation|a conversation menu|a reply menu)`, `make ${IT} offer (replies|conversation choices)`], says: 'give it a conversation menu', tests: [['give it a reply menu'], ['make it offer replies']] }),
  bh('dialogueChoices', 2, { phrases: [`give ${IT} a (conversation|reply) menu within {near} pixels`], slots: { near: s('number') }, says: 'give it a conversation menu within {near} px', tests: [['give it a reply menu within 80 pixels', { near: 80 }]] }),
  bh('hotbar', 1, { phrases: [`give ${IT} a (hotbar|item bar|row of item slots)`], says: 'give it a hotbar', tests: [['give it a hotbar']] }),
  bh('hotbar', 2, { phrases: [`give ${IT} a hotbar with {slots}`], slots: { slots: s('text') }, says: 'give it a hotbar with {slots}', tests: [['give it a hotbar with wood', { slots: 'wood' }]] }),
  bh('waves', 1, { phrases: [`make ${IT} a (wave spawner|survival waves|tower defence waves)`], says: 'make it a wave spawner', tests: [['make it a wave spawner']] }),
  bh('waves', 2, { phrases: [`make ${IT} a wave spawner (of|for) [the] {what}`], slots: { what: s('node') }, says: 'make it a wave spawner of {what}', tests: [['make it a wave spawner of rock', { what: 'Rock' }]] }),
  bh('waves', 3, { phrases: [`make ${IT} a wave spawner of [the] {what} walking to [the] {target}`], slots: { what: s('node'), target: s('node') }, says: 'make it a wave spawner of {what} walking to {target}', tests: [['make it a wave spawner of rock walking to base', { what: 'Rock', target: 'Base' }]] }),
  bh('lockedDoor', 1, { phrases: [`make ${IT} a locked door`, `lock ${IT} until (I|the player) (has|have|finds) a key`], says: 'make it a locked door', tests: [['make it a locked door']] }),
  bh('lockedDoor', 2, { phrases: [`make ${IT} a (switch|code) door that opens with {name}`], slots: { name: s('text') }, says: 'make it open with {name}', tests: [['make it a switch door that opens with lever', { name: 'lever' }]] }),
  bh('lockedDoor', 3, { phrases: [`make ${IT} (a pressure plate door|open on a pressure plate)`], says: 'make it a pressure plate door', tests: [['make it a pressure plate door']] }),
  bh('schedule', 1, { phrases: [`give ${IT} a (daily schedule|daily routine|routine)`, `make ${IT} (follow a schedule|keep a routine)`], says: 'give it a daily schedule', tests: [['give it a daily schedule']] }),
  bh('schedule', 2, { phrases: [`give ${IT} a (schedule|routine) of {plan}`], slots: { plan: s('text') }, says: 'give it a schedule of {plan}', tests: [['give it a schedule of bakery', { plan: 'bakery' }]] }),
  bh('lookAround3d', 1, { phrases: [`give ${IT} (first|third) person (look|view|camera)`, `let the player look around [in 3d]`, `give [it] look around`], says: 'let the player look around', tests: [['let the player look around']] }),
  bh('lookAround3d', 2, { phrases: [`give ${IT} a look sensitivity of {sens}`], slots: { sens: s('number') }, says: 'give it a look sensitivity of {sens}', tests: [['give it a look sensitivity of 1', { sens: 1 }]] }),
  bh('lootDrop', 1, { phrases: [`make ${IT} drop (items|loot) from a (weighted|loot) table`, `give ${IT} a loot drop`], says: 'give it a loot drop', tests: [['give it a loot drop']] }),
  bh('lootDrop', 2, { phrases: [`make ${IT} drop (items|loot) as pickups`, `make ${IT} drop pickups that fly to the player`], settings: { mode: 'pickup' }, says: 'make it drop pickups', tests: [['make it drop loot as pickups']] }),
  bh('lootDrop', 3, { phrases: [`make ${IT} a (loot pickup|magnet pickup)`], settings: { role: 'pickup' }, says: 'make it a loot pickup', tests: [['make it a loot pickup']] }),
  bh('lootDrop', 4, { phrases: [`make ${IT} drop {table} (when|as) (it dies|it is destroyed)`], slots: { table: s('text') }, says: 'make it drop {table}', tests: [['make it drop coins when it dies', { table: 'coins' }]] }),
  bh('saveSlots', 1, { phrases: [`give ${IT} (save slots|autosave|a save system)`], says: 'give it save slots', tests: [['give it save slots'], ['give it autosave']] }),
  bh('saveSlots', 2, { phrases: [`give ${IT} save slots (keeping|for) {vars}`], slots: { vars: s('text') }, says: 'give it save slots keeping {vars}', tests: [['give it save slots keeping hp', { vars: 'hp' }]] }),
  bh('companion', 1, { phrases: [`make ${IT} a (companion|sidekick|pet)`, `give ${IT} a companion`], says: 'make it a companion', tests: [['make it a companion']] }),
  bh('companion', 2, { phrases: [`make ${IT} (a companion|a sidekick|a pet) of [the] {leader}`, `make ${IT} (accompany|heel to) [the] {leader}`], slots: { leader: s('node') }, says: 'make it a companion of the {leader}', tests: [['make it a companion of the hero', { leader: 'Hero' }]] }),
  bh('companion', 3, { phrases: [`make ${IT} a companion that (fights|helps against) [the] {enemies}`], slots: { enemies: s('node') }, says: 'make it a companion that fights the {enemies}', tests: [['make it a companion that fights the rat', { enemies: 'Rat' }]] }),
  bh('companion', 4, { phrases: [`make ${IT} a companion that fetches [the] {fetch}`], slots: { fetch: s('node') }, says: 'make it a companion that fetches the {fetch}', tests: [['make it a companion that fetches the coin', { fetch: 'Coin' }]] }),
  bh('crops', 1, { phrases: [`make ${IT} (a crop|a plant|a seedling|farmable)`, `give ${IT} (crops|growing stages)`], says: 'make it a growing crop', tests: [['make it a crop'], ['make the rock a seedling']] }),
  bh('scoreCombo', 1, { phrases: [`give ${IT} a (score combo|combo counter|combo multiplier)`, `make ${IT} track combos`], says: 'give it a score combo', tests: [['give it a score combo'], ['make it track combos']] }),
  bh('scoreCombo', 2, { phrases: [`give ${IT} a score combo on {message}`], slots: { message: s('text') }, says: 'give it a score combo on {message}', tests: [['give it a score combo on killed', { message: 'killed' }]] }),
  bh('timingMinigame', 1, { phrases: [`make ${IT} a (timing minigame|skill check|lockpicking game|fishing minigame)`, `give ${IT} a timing minigame`], says: 'make it a timing minigame', tests: [['make it a skill check'], ['give it a timing minigame']] }),
  bh('seasons', 1, { phrases: [`give ${IT} (seasons|a calendar|a season cycle)`], says: 'give it seasons', tests: [['give it seasons'], ['give the rock a calendar']] }),
  bh('achievements', 1, { phrases: [`give ${IT} (achievements|trophies)`, `make ${IT} track achievements`], says: 'give it achievements', tests: [['give it achievements'], ['make it track achievements']] }),
  bh('cutscene', 1, { phrases: [`give ${IT} a cutscene`, `make ${IT} play (a cutscene|a cinematic)`], says: 'give it a cutscene', tests: [['give it a cutscene'], ['make it play a cinematic']] }),
  bh('equipment', 1, { phrases: [`give ${IT} (equipment|gear slots|equipment slots)`, `let ${IT} equip gear`], says: 'give it equipment slots', tests: [['give it equipment'], ['let it equip gear']] }),
  bh('equipment', 2, { phrases: [`give ${IT} equipment slots for {slots}`], slots: { slots: s('text') }, says: 'give it equipment slots for {slots}', tests: [['give it equipment slots for weapon', { slots: 'weapon' }]] }),
  bh('pathFollower', 1, { phrases: [`make ${IT} a (waypoint walker|waypoint follower|tower defence creep|creep)`], says: 'make it a waypoint walker', tests: [['make it a waypoint walker'], ['make it a creep']] }),
  bh('pathFollower', 2, { phrases: [`make ${IT} walk (along|through) [the] waypoints {points}`], slots: { points: s('text') }, says: 'make it walk along the waypoints {points}', tests: [['make it walk along the waypoints Gate', { points: 'Gate' }]] }),
  bh('noiseAlert', 1, { phrases: [`give ${IT} (noise alert|ears|hearing)`, `make ${IT} (hear|listen for) (noise|noises|footsteps)`], says: 'give it noise alert', tests: [['give it ears'], ['make it listen for footsteps']] }),
  bh('carryThrow', 1, { phrases: [`let ${IT} (pick up|lift|grab) and throw (things|crates|objects)`, `give ${IT} carry and throw`], says: 'let it pick up and throw things', tests: [['let it pick up and throw things'], ['give it carry and throw']] }),
  bh('carryThrow', 2, { phrases: [`let ${IT} throw things that hurt {hits}`], slots: { hits: s('node') }, settings: { damage: 10, hitMessage: 'damage' }, says: 'let it throw things that hurt {hits}', tests: [['let it throw things that hurt goblins', { hits: 'goblins' }]] }),
  bh('fogOfWar', 1, { phrases: [`give ${IT} (fog of war|a fog of war|fog)`, `make the room dark except round ${IT}`], says: 'give it fog of war', tests: [['give it fog of war'], ['make the room dark except round it']] }),
  bh('drivable', 1, { phrases: [`let the hero (get in|climb in|hop in) ${IT}`, `make ${IT} (enterable|a ride|something the hero can ride)`, 'add get in and out', 'let the hero ride (it|this)'], says: 'let the hero get in it', tests: [['let the hero get in it'], ['make the rock enterable']] }),
  bh('drivable', 2, { phrases: [`make ${IT} run on fuel`, `give ${IT} fuel`], settings: { fuel: 'fuel' }, says: 'make it run on fuel', tests: [['give it fuel']] }),
  bh('reputation', 1, { phrases: [`give ${IT} (reputation|faction standing|factions)`, `make ${IT} track (reputation|faction standing)`], says: 'give it reputation', tests: [['give it reputation'], ['make it track faction standing']] }),
  bh('builder', 1, { phrases: [`give ${IT} (build mode|a build mode|a building mode)`, `let ${IT} (build|place) (structures|buildings)`], says: 'give it build mode', tests: [['give it build mode'], ['let it build structures']] }),
  bh('builder', 2, { phrases: [`give ${IT} build mode with {items}`], slots: { items: s('text') }, says: 'give it build mode with {items}', tests: [['give it build mode with wall', { items: 'wall' }]] }),
  bh('pressurePlate', 1, { phrases: [`make ${IT} (a pressure plate|a floor switch|a pressure pad)`], says: 'make it a pressure plate', tests: [['make it a pressure plate'], ['make it a floor switch']] }),
  bh('pressurePlate', 2, { phrases: [`make ${IT} a pressure plate that needs {count} things on it`], slots: { count: s('number') }, says: 'make it a pressure plate that needs {count} things', tests: [['make it a pressure plate that needs 2 things on it', { count: 2 }]] }),
  bh('pressurePlate', 3, { phrases: [`make ${IT} a (latching|sticky) pressure plate`, `make ${IT} a pressure plate that stays pressed`], settings: { stay: true }, says: 'make it a pressure plate that stays pressed', tests: [['make it a latching pressure plate'], ['make it a pressure plate that stays pressed']] }),
  bh('fishing', 1, { phrases: [`make ${IT} (a fisher|an angler|able to fish)`, `give ${IT} (a fishing rod|fishing)`], says: 'make it able to fish', tests: [['make it a fisher'], ['make it able to fish']] }),
  bh('fishing', 2, { phrases: [`let ${IT} (cast a line|catch fish)`, `give ${IT} a fishing rod`], says: 'give it a fishing rod', tests: [['give it a fishing rod'], ['let it catch fish']] }),
  bh('dodgeRoll', 1, { phrases: [`give ${IT} (a dodge roll|a roll|a dodge)`, `let ${IT} (dodge roll|dodge|roll)`], says: 'give it a dodge roll', tests: [['give it a dodge roll'], ['let it roll']] }),
  bh('dodgeRoll', 2, { phrases: [`give ${IT} a dodge roll that costs {staminaCost} stamina`], slots: { staminaCost: s('number') }, says: 'give it a dodge roll that costs {staminaCost} stamina', tests: [['give it a dodge roll that costs 20 stamina', { staminaCost: 20 }]] }),
  bh('stealth', 1, { phrases: [`give ${IT} (stealth|sneaking|crouching)`, `let ${IT} (sneak|crouch|sneak and crouch)`, `let ${IT} (sneak|crouch) and (hide in|duck into) (bushes|cover)`], says: 'give it stealth', tests: [['give it stealth'], ['let it sneak'], ['let it crouch and hide in bushes']] }),
  bh('stealth', 2, { phrases: [`give ${IT} stealth that hides in {tag}`], slots: { tag: s('text') }, says: 'give it stealth that hides in {tag}', tests: [['give it stealth that hides in hay', { tag: 'hay' }]] }),
  bh('stealth', 3, { phrases: [`let ${IT} crouch at {slow} percent speed`], slots: { slow: s('number') }, says: 'let it crouch at {slow} percent speed', tests: [['let it crouch at 30 percent speed', { slow: 30 }]] }),
  bh('encumbrance', 1, { phrases: [`give ${IT} (carry weight|encumbrance|a weight limit)`, `make ${IT} (slower|slow) when (carrying too much|overloaded|heavy)`], says: 'give it carry weight', tests: [['give it carry weight'], ['give it encumbrance'], ['make it slow when overloaded']] }),
  bh('encumbrance', 2, { phrases: [`give ${IT} (carry weight|encumbrance|a weight limit) of {capacity}`], slots: { capacity: s('number') }, says: 'give it a weight limit of {capacity}', tests: [['give it a weight limit of 50', { capacity: 50 }]] }),
  bh('encumbrance', 3, { phrases: [`give ${IT} carry weight with weights {weights}`], slots: { weights: s('text') }, says: 'give it carry weight with weights {weights}', tests: [['give it carry weight with weights wood:2', { weights: 'wood:2' }]] }),
  bh('inventory', 1, {
      phrases: [`give ${IT} (an inventory|a bag|a backpack)`, `make ${IT} carry (things|items|stuff)`, 'add an inventory'],
      says: 'give it a bag',
      tests: [['give it a bag'], ['give the player an inventory']],
    }),
    bh('inventory', 2, {
      phrases: [`give ${IT} (an inventory|a bag|a backpack) (that holds|of|with room for) {cap} [(items|things)]`],
      slots: { cap: s('number') },
      says: 'give it a bag that holds {cap} items',
      tests: [['give it a bag that holds 5 items', { cap: 5 }]],
    }),
    bh('inventory', 3, {
      phrases: [`give ${IT} (an inventory|a bag|a backpack) called {list}`],
      slots: { list: s('var') },
      says: 'give it a bag called {list}',
      tests: [['give it a bag called inventory', { list: 'inventory' }]],
    }),
    bh('inventory', 4, {
      phrases: [`give ${IT} (an inventory|a bag) that picks up [the] {picks}`, `make ${IT} pick up [the] {picks} (into|in) its bag`],
      slots: { picks: s('node') },
      says: 'give it a bag that picks up the {picks}',
      tests: [['make it pick up the coins into its bag', { picks: 'Coin' }]],
    }),
    bh('loot', 1, {
      phrases: [`make ${IT} drop loot`, `make ${IT} drop (something|stuff|treasure) when (it is|it's) destroyed`, 'give [it] loot', 'add loot'],
      says: 'make it drop loot',
      tests: [['make it drop loot'], ['make the rock drop treasure when it is destroyed']],
    }),
    bh('loot', 2, {
      phrases: [`make ${IT} drop loot from [the] [table] {table} [table]`],
      slots: { table: s('table') },
      settings: { from: 'table' },
      says: 'make it drop loot from the table {table}',
      tests: [['make it drop loot from the Loot table', { table: 'Loot' }]],
    }),
    bh('loot', 3, {
      phrases: [`make ${IT} a [treasure] chest`, `make ${IT} drop loot when (it is|it's) tapped`],
      settings: { when: 'tapped' },
      says: 'make it a chest that drops loot when tapped',
      tests: [['make it a chest']],
    }),
    bh('loot', 4, {
      phrases: [`make ${IT} drop loot when (touched|it is touched|it's touched|the player touches it)`],
      settings: { when: 'touched' },
      says: 'make it drop loot when it is touched',
      tests: [['make it drop loot when the player touches it']],
    }),
    bh('loot', 5, {
      phrases: [`make ${IT} a (chest|locked chest) that needs [a] {needs} [to open]`],
      slots: { needs: s('text') },
      settings: { when: 'tapped' },
      says: 'make it a chest that needs a {needs}',
      tests: [['make it a chest that needs a Key', { needs: 'Key' }]],
    }),
    bh('loot', 6, {
      phrases: [`make ${IT} drop {count} (things|items|pieces of loot)`],
      slots: { count: s('number') },
      says: 'make it drop {count} things',
      tests: [['make it drop 3 things', { count: 3 }]],
    }),
    bh('loot', 7, {
      phrases: [`make ${IT} drop loot when (it dies|its health runs out)`],
      settings: { when: 'died' },
      says: 'make it drop loot when its health runs out',
      tests: [['make it drop loot when it dies']],
    }),
    // ---------------- ⚔️ Lane battles & bags ----------------
    bh('bagSpawner', 1, {
      phrases: [`make ${IT} a bag spawner`, `make ${IT} send (units|troops|soldiers) [out] while it touches a troop`, `make ${IT} a (weapon|spawner) [piece] in the bag`],
      says: 'make it a bag spawner',
      tests: [['make it a bag spawner'], ['make it send units while it touches a troop']],
    }),
    bh('bagSpawner', 2, {
      phrases: [`make ${IT} a bag spawner (every|that fills in) {seconds}`],
      slots: { seconds: s('seconds') },
      says: 'make it a bag spawner every {seconds} seconds',
      tests: [['make it a bag spawner every 4 seconds', { seconds: 4 }]],
    }),
    bh('mergeLevels', 1, {
      phrases: [`make ${IT} merge [with its twin] to level up`, `(give|add) ${IT} merge levels`, `make two of (it|them) merge into [a] (stronger|higher level) one`],
      says: 'make it merge to level up',
      tests: [['make it merge to level up'], ['give it merge levels']],
    }),
    bh('laneFighter', 1, {
      phrases: [`make ${IT} a lane fighter`, `make ${IT} (walk|march) [(down|along)] the lane and fight`],
      says: 'make it a lane fighter',
      tests: [['make it a lane fighter'], ['make it walk along the lane and fight']],
    }),
    bh('laneFighter', 2, {
      phrases: [`make ${IT} a (foe|enemy) [lane fighter] that walks left`, `make ${IT} an enemy lane fighter`],
      settings: { side: 'right' },
      says: 'make it an enemy lane fighter',
      tests: [['make it an enemy lane fighter'], ['make it a foe that walks left']],
    }),
    bh('waveDirector', 1, {
      phrases: [`make ${IT} a wave director`, `make ${IT} (run|send) [the] (waves|battle) [in waves]`, `make ${IT} send waves of enemies [with a boss]`],
      says: 'make it a wave director',
      tests: [['make it a wave director'], ['make it send waves of enemies with a boss']],
    }),
    bh('summonTray', 1, {
      phrases: [`make ${IT} a summon tray`, `make ${IT} summon pieces [into a tray]`, `let the player summon (pieces|cells) [for the bag]`],
      says: 'make it a summon tray',
      tests: [['make it a summon tray'], ['let the player summon pieces for the bag']],
    }),
    bh('trashCan', 1, {
      phrases: [`make ${IT} a (trash|trash can|bin) [that sells pieces]`, `make ${IT} sell (pieces|what is dropped on it)`],
      says: 'make it a trash can',
      tests: [['make it a trash can'], ['make it sell pieces']],
    }),
    bh('bagTotals', 1, {
      phrases: [`make ${IT} (count|show) [the] bag('s|s) totals`, `(give|add) ${IT} totals and [a] card`, `show [the] (total attack and hp|bag totals) [of the bag]`],
      says: 'give it totals and a card',
      tests: [['give it totals and a card'], ['show the bag totals']],
    }),
    bh('laneBase', 1, {
      phrases: [`make ${IT} the [player's] base`, `make ${IT} a base with (abilities|a rocket)`],
      says: 'make it the base',
      tests: [['make it the base'], ['make it a base with abilities']],
    }),
  ],
};
