// say/fixtures/pack.ts
// ------------------------------------------------------------
// 🧪 A FIXTURE PACK for Say it 2's own tests (scripts/test-say.mts): about seventy entries over the common blocks,
// events, behaviours and editor changes, written exactly as a real pack is (words/types.ts) -- it passes checkPack.
// The real packs (Native, Beginner English, GML words) are written elsewhere; the parser reads any pack the same way.
// Only the tests import it.
// ------------------------------------------------------------
import type { VocabPack, WordEntry } from '../../words/types';

const E: WordEntry[] = [
  // ---------------- events ----------------
  { id: 'fixture/event/create/1', target: { kind: 'event', type: 'create' }, phrases: ['when (it|this) is (created|made)', 'when (created|made)', 'at the start', 'when it starts', 'to start with'], says: 'when created', tests: [{ say: 'when this is created', make: { kind: 'event', type: 'create' } }] },
  { id: 'fixture/event/step/1', target: { kind: 'event', type: 'step' }, phrases: ['every frame', 'each frame', 'all the time', 'always', 'forever', 'constantly'], says: 'every frame', tests: [{ say: 'every frame', make: { kind: 'event', type: 'step' } }] },
  { id: 'fixture/event/tapSelf/1', target: { kind: 'event', type: 'tapSelf' }, phrases: ['when (it|this|me) is tapped', 'when tapped', 'when (i|you) tap (it|this|me)', 'on tap'], says: 'when this is tapped', tests: [{ say: 'when this is tapped', make: { kind: 'event', type: 'tapSelf' } }, { say: 'when it is clicked', make: { kind: 'event', type: 'tapSelf' } }] },
  { id: 'fixture/event/tapScreen/1', target: { kind: 'event', type: 'tapScreen' }, phrases: ['when the screen is (tapped|touched)', 'when (i|you) tap the screen'], says: 'when the screen is tapped', tests: [{ say: 'when the screen is tapped', make: { kind: 'event', type: 'tapScreen' } }] },
  { id: 'fixture/event/collision/1', target: { kind: 'event', type: 'collision' }, phrases: ['when (it|this|i) (touches|hits|touch|hit|collides with|bumps into) {node}', 'when touching {node}', 'on (touching|hitting) {node}'], slots: { node: { role: 'node', to: 'param' } }, says: 'when it touches {node}', tests: [{ say: 'when it touches a rock', make: { kind: 'event', type: 'collision', param: 'Rock' } }] },
  { id: 'fixture/event/timer/1', target: { kind: 'event', type: 'timer' }, phrases: ['every {seconds} [seconds]', 'once every {seconds} [seconds]'], slots: { seconds: { role: 'seconds', to: 'param' } }, says: 'every {seconds} seconds', tests: [{ say: 'every 2 seconds', make: { kind: 'event', type: 'timer', param: '2' } }] },
  { id: 'fixture/event/keyPress/1', target: { kind: 'event', type: 'keyPress' }, phrases: ['when {key} [key] is pressed', 'when (i|you) press {key} [key]', 'on {key} [key] press'], slots: { key: { role: 'key', to: 'param' } }, says: 'when {key} is pressed', tests: [{ say: 'when space is pressed', make: { kind: 'event', type: 'keyPress', param: 'Space' } }] },
  { id: 'fixture/event/keyHold/1', target: { kind: 'event', type: 'keyHold' }, phrases: ['while {key} [key] is (held|down)', 'while (i|you) hold {key} [key]'], slots: { key: { role: 'key', to: 'param' } }, says: 'while {key} is held', tests: [{ say: 'while the left arrow is held', make: { kind: 'event', type: 'keyHold', param: 'Left' } }] },
  { id: 'fixture/event/message/1', target: { kind: 'event', type: 'message' }, phrases: ['when (it|this) (gets|receives) [the] message {text}', 'when it (gets|receives) {text}'], slots: { text: { role: 'text', to: 'param' } }, says: 'when it gets the message {text}', tests: [{ say: 'when it gets the message boom', make: { kind: 'event', type: 'message', param: 'boom' } }] },
  { id: 'fixture/event/destroyed/1', target: { kind: 'event', type: 'destroyed' }, phrases: ['when (it|this) (is destroyed|dies)', 'when destroyed'], says: 'when it is destroyed', tests: [{ say: 'when it dies', make: { kind: 'event', type: 'destroyed' } }] },
  { id: 'fixture/event/swipe/1', target: { kind: 'event', type: 'swipe' }, phrases: ['when swiped {dir}', 'when (i|you) swipe {dir}'], slots: { dir: { role: 'direction', to: 'param' } }, says: 'when swiped {dir}', tests: [{ say: 'when swiped left', make: { kind: 'event', type: 'swipe', param: 'left' } }] },
  { id: 'fixture/event/gameStart/1', target: { kind: 'event', type: 'gameStart' }, phrases: ['when the game starts', 'at the start of the game'], says: 'when the game starts', tests: [{ say: 'when the game starts', make: { kind: 'event', type: 'gameStart' } }] },

  // ---------------- score, lives, health ----------------
  { id: 'fixture/block/addScore/1', target: { kind: 'block', id: 'addScore' }, phrases: ['add {amount} to [the] score', '(gain|get|earn|score) {amount} (points|point)', 'increase [the] score by {amount}'], slots: { amount: { role: 'number' } }, says: 'add {amount} to the score', tests: [{ say: 'add 10 to the score', make: { kind: 'block', id: 'addScore', args: { amount: 10 } } }] },
  { id: 'fixture/block/addScore/2', target: { kind: 'block', id: 'addScore', args: { amount: 1 } }, phrases: ['(score|get|gain|earn) a point', 'add a point'], says: 'add a point', tests: [{ say: 'score a point', make: { kind: 'block', id: 'addScore', args: { amount: 1 } } }] },
  { id: 'fixture/block/setScore/1', target: { kind: 'block', id: 'setScore' }, phrases: ['set [the] score to {value}', 'reset [the] score'], slots: { value: { role: 'number', default: 0 } }, says: 'set the score to {value}', tests: [{ say: 'reset the score', make: { kind: 'block', id: 'setScore', args: { value: 0 } } }] },
  { id: 'fixture/block/addLives/1', target: { kind: 'block', id: 'addLives', args: { n: -1 } }, phrases: ['lose a life', '(lose|take away) one life'], says: 'lose a life', tests: [{ say: 'lose a life', make: { kind: 'block', id: 'addLives', args: { n: -1 } } }] },
  { id: 'fixture/block/addLives/2', target: { kind: 'block', id: 'addLives', args: { n: 1 } }, phrases: ['(gain|get) [an] extra life', '(gain|get) a life', 'add a life'], says: 'gain an extra life' },
  { id: 'fixture/block/addLives/3', target: { kind: 'block', id: 'addLives' }, phrases: ['(add|gain|get) {n} [more] lives'], slots: { n: { role: 'number' } }, says: 'add {n} lives' },
  { id: 'fixture/block/addLives/4', target: { kind: 'block', id: 'addLives' }, phrases: ['lose {n} lives'], slots: { n: { role: 'number', map: 'negate' } }, says: 'lose {n} lives', tests: [{ say: 'lose 2 lives', make: { kind: 'block', id: 'addLives', args: { n: -2 } } }] },
  { id: 'fixture/block/addHealth/1', target: { kind: 'block', id: 'addHealth' }, phrases: ['add {n} to [the] health bar', 'change [the] health bar by {n}'], slots: { n: { role: 'number' } }, says: 'change the health bar by {n}' },

  // ---------------- variables ----------------
  { id: 'fixture/block/addVar/1', target: { kind: 'block', id: 'addVar' }, phrases: ['add {amount} to {name}', '(increase|raise|boost) {name} by {amount}', 'give {of} {amount} {name}'], slots: { amount: { role: 'number' }, name: { role: 'var' }, of: { role: 'who', default: '' } }, says: 'add {amount} to {name}', tests: [{ say: 'Add 25 to Player.hp', make: { kind: 'block', id: 'addVar', args: { name: 'hp', amount: 25, of: 'Player' } } }] },
  { id: 'fixture/block/addVar/2', target: { kind: 'block', id: 'addVar' }, phrases: ['subtract {amount} from {name}', '(lose|drop) {amount} {name}', '(decrease|reduce|lower) {name} by {amount}', 'take {amount} {name} from {of}'], slots: { amount: { role: 'number', map: 'negate' }, name: { role: 'var' }, of: { role: 'who', default: '' } }, says: 'take {amount} off {name}', tests: [{ say: 'lose 3 hp', make: { kind: 'block', id: 'addVar', args: { name: 'hp', amount: -3 } } }] },
  { id: 'fixture/block/addVar/3', target: { kind: 'block', id: 'addVar', args: { name: 'hp' } }, phrases: ['heal {of} [by] {amount}', 'restore {amount} hp', 'heal [by] {amount}'], slots: { amount: { role: 'number' }, of: { role: 'who', default: '' } }, says: 'heal {of} by {amount}', tests: [{ say: 'heal me by 25', make: { kind: 'block', id: 'addVar', args: { name: 'hp', amount: 25, of: '' } } }, { say: 'Restore 25 HP', make: { kind: 'block', id: 'addVar', args: { name: 'hp', amount: 25 } } }] },
  { id: 'fixture/block/addVar/4', target: { kind: 'block', id: 'addVar', args: { name: 'hp' } }, phrases: ['(hurt|damage) {of} [by] {amount}', 'take {amount} damage', '(hurt|damage) [by] {amount}'], slots: { amount: { role: 'number', map: 'negate' }, of: { role: 'who', default: '' } }, says: 'hurt {of} by {amount}', tests: [{ say: 'take 2 damage', make: { kind: 'block', id: 'addVar', args: { name: 'hp', amount: -2 } } }] },
  { id: 'fixture/block/setVar/1', target: { kind: 'block', id: 'setVar' }, phrases: ['set {name} to {value}', 'change {name} to {value}'], slots: { name: { role: 'var' }, value: { role: 'number' } }, says: 'set {name} to {value}' },
  { id: 'fixture/block/setGlobal/1', target: { kind: 'block', id: 'setGlobal' }, phrases: ['set [the] global {name} to {value}'], slots: { name: { role: 'var' }, value: { role: 'number' } }, says: 'set global {name} to {value}' },

  // ---------------- nodes ----------------
  { id: 'fixture/block/destroySelf/1', target: { kind: 'block', id: 'destroySelf' }, phrases: ['destroy (it|this|me|myself|itself)', '(die|vanish|disappear)'], says: 'destroy this', tests: [{ say: 'destroy it', make: { kind: 'block', id: 'destroySelf' } }] },
  { id: 'fixture/block/destroyOther/1', target: { kind: 'block', id: 'destroyOther' }, phrases: ['destroy (the thing touched|the touched one|the other one|other|what it touched|what it hit|the one it touched)'], says: 'destroy the thing touched' },
  { id: 'fixture/block/spawn/1', target: { kind: 'block', id: 'spawn' }, phrases: ['spawn [another] {object}', 'spawn {object} at {x} {y}'], slots: { object: { role: 'node' }, x: { role: 'number', default: 'self.x' }, y: { role: 'number', default: 'self.y' } }, says: 'spawn a {object} [at {x} {y}]', tests: [{ say: 'spawn a rock', make: { kind: 'block', id: 'spawn', args: { object: 'Rock' } } }] },
  { id: 'fixture/block/spawnRandom/1', target: { kind: 'block', id: 'spawnRandom' }, phrases: ['spawn {object} (at random|anywhere|somewhere random|at a random spot)'], slots: { object: { role: 'node' } }, says: 'spawn a {object} at random' },
  { id: 'fixture/block/sendMessage/1', target: { kind: 'block', id: 'sendMessage' }, phrases: ['send [the] message {message} [to {to}]'], slots: { message: { role: 'text' }, to: { role: 'node', default: '' } }, says: 'send the message {message} [to {to}]' },

  // ---------------- moving ----------------
  { id: 'fixture/block/setSpeed/1', target: { kind: 'block', id: 'setSpeed' }, phrases: ['set [the] speed to {h}', 'move right at {h}'], slots: { h: { role: 'number' } }, says: 'set the speed to {h}' },
  { id: 'fixture/block/moveTowardObject/1', target: { kind: 'block', id: 'moveTowardObject' }, phrases: ['(move|go|head|walk) (toward|towards|to) {object} [at speed {speed}]', '(chase|follow) {object} [at speed {speed}]'], slots: { object: { role: 'node' }, speed: { role: 'number', default: 2 } }, says: 'move toward {object} [at speed {speed}]', tests: [{ say: 'move toward the player', make: { kind: 'block', id: 'moveTowardObject', args: { object: 'Player' } } }] },
  { id: 'fixture/block/jumpTo/1', target: { kind: 'block', id: 'jumpTo' }, phrases: ['(teleport|move) to {x} {y}'], slots: { x: { role: 'number' }, y: { role: 'number' } }, says: 'teleport to {x} {y}' },
  { id: 'fixture/block/jump2d/1', target: { kind: 'block', id: 'jump2d' }, phrases: ['jump [{power}]'], slots: { power: { role: 'number', default: 10 } }, says: 'jump [{power}]' },
  { id: 'fixture/block/gravity/1', target: { kind: 'block', id: 'gravity' }, phrases: ['set [the] gravity to {g}'], slots: { g: { role: 'number' } }, says: 'set the gravity to {g}' },
  { id: 'fixture/block/rotateBy/1', target: { kind: 'block', id: 'rotateBy' }, phrases: ['(rotate|turn) [around] [by] {deg}'], slots: { deg: { role: 'degrees' } }, says: 'rotate by {deg}' },
  { id: 'fixture/block/wrapEdges/1', target: { kind: 'block', id: 'wrapEdges' }, phrases: ['wrap around [the] [screen] [edges]', 'wrap [the] [screen] edges'], says: 'wrap around the screen edges' },
  { id: 'fixture/block/bounceEdges/1', target: { kind: 'block', id: 'bounceEdges' }, phrases: ['bounce off [the] [screen] edges', 'bounce off the walls'], says: 'bounce off the edges' },

  // ---------------- looks ----------------
  { id: 'fixture/block/setColor/1', target: { kind: 'block', id: 'setColor' }, phrases: ['(make|turn|colour|color|paint) (it|this|me|itself) {color}', 'set [the] (colour|color) to {color}', '(turn|go) {color}'], slots: { color: { role: 'color' } }, says: 'set the colour to {color}', tests: [{ say: 'set the colour to red', make: { kind: 'block', id: 'setColor', args: { color: '#ff0000' } } }] },
  { id: 'fixture/block/setSize/1', target: { kind: 'block', id: 'setSize' }, phrases: ['set [the] size to {w} by {h}'], slots: { w: { role: 'number' }, h: { role: 'number' } }, says: 'set the size to {w} by {h}' },
  { id: 'fixture/block/setEmoji/1', target: { kind: 'block', id: 'setEmoji' }, phrases: ['show [the] emoji {emoji}', 'look like {emoji}'], slots: { emoji: { role: 'emoji' } }, says: 'show the emoji {emoji}' },
  { id: 'fixture/block/flash/1', target: { kind: 'block', id: 'flash' }, phrases: ['flash [for {seconds}]', 'blink'], slots: { seconds: { role: 'seconds', default: 0.3 } }, says: 'flash for {seconds} s' },
  { id: 'fixture/block/burst/1', target: { kind: 'block', id: 'burst', args: { kind: 'explosion' } }, phrases: ['explode', 'blow up', '(make|do) an explosion'], says: 'explode' },
  { id: 'fixture/block/burst/2', target: { kind: 'block', id: 'burst', args: { kind: 'sparks' } }, phrases: ['(make|throw) sparks', 'sparkle'], says: 'make sparks' },
  { id: 'fixture/block/burst/3', target: { kind: 'block', id: 'burst' }, phrases: ['(make|do) a burst of {kind}'], slots: { kind: { role: 'text' } }, says: 'make a burst of {kind}' },
  { id: 'fixture/block/cameraShake/1', target: { kind: 'block', id: 'cameraShake' }, phrases: ['shake the (camera|screen) [for {seconds}]', 'screen shake'], slots: { seconds: { role: 'seconds', default: 0.4 } }, says: 'shake the screen [for {seconds} s]' },

  // ---------------- sound ----------------
  { id: 'fixture/block/playSound/1', target: { kind: 'block', id: 'playSound' }, phrases: ['play [the] [sound] {sound} [sound]', 'make [the] {sound} sound'], slots: { sound: { role: 'sound' } }, says: 'play {sound}', tests: [{ say: 'play pop', make: { kind: 'block', id: 'playSound', args: { sound: 'pop' } } }] },
  { id: 'fixture/block/playMusic/1', target: { kind: 'block', id: 'playMusic' }, phrases: ['play [the] music {sound}', 'play {sound} as [the] music'], slots: { sound: { role: 'sound' } }, says: 'play the music {sound}' },
  { id: 'fixture/block/stopMusic/1', target: { kind: 'block', id: 'stopMusic' }, phrases: ['stop the music'], says: 'stop the music' },
  { id: 'fixture/block/setVolume/1', target: { kind: 'block', id: 'setVolume' }, phrases: ['set [the] volume to {volume}'], slots: { volume: { role: 'number' } }, says: 'set the volume to {volume}' },

  // ---------------- the game ----------------
  { id: 'fixture/block/message/1', target: { kind: 'block', id: 'message' }, phrases: ['show [a] message {text} [for {seconds}]', 'show {text}'], slots: { text: { role: 'text' }, seconds: { role: 'seconds', default: 1.5 } }, says: 'show the message {text}', tests: [{ say: 'show message game over', make: { kind: 'block', id: 'message', args: { text: 'game over' } } }] },
  { id: 'fixture/block/gameOver/1', target: { kind: 'block', id: 'gameOver' }, phrases: ['game over', 'end the game', 'lose the game'], says: 'game over' },
  { id: 'fixture/block/youWin/1', target: { kind: 'block', id: 'youWin' }, phrases: ['you win', 'win the game'], says: 'you win' },
  { id: 'fixture/block/gotoRoom/1', target: { kind: 'block', id: 'gotoRoom' }, phrases: ['go to [the] room {room}', 'go to {room}', '(switch|change) to [the] room {room}'], slots: { room: { role: 'room' } }, says: 'go to the room {room}', tests: [{ say: 'go to level 2', make: { kind: 'block', id: 'gotoRoom', args: { room: 'Level 2' } } }] },
  { id: 'fixture/block/nextRoom/1', target: { kind: 'block', id: 'nextRoom' }, phrases: ['go to the next (room|level)', 'next (room|level)'], says: 'go to the next room' },
  { id: 'fixture/block/restartRoom/1', target: { kind: 'block', id: 'restartRoom' }, phrases: ['restart [the] (room|level)', 'start the (room|level) again'], says: 'restart the room' },
  { id: 'fixture/block/setState/1', target: { kind: 'block', id: 'setState' }, phrases: ['(go|switch) to [the] state {state}'], slots: { state: { role: 'text' } }, says: 'go to the state {state}' },

  // ---------------- conditions (made If sections) and otherwise ----------------
  { id: 'fixture/block/ifThen/1', target: { kind: 'block', id: 'ifThen' }, phrases: ['if {what} {op} {value}'], slots: { what: { role: 'var' }, op: { role: 'compare' }, value: { role: 'number' } }, says: 'if {what} {op} {value}' },
  { id: 'fixture/block/ifKey/1', target: { kind: 'block', id: 'ifKey', args: { how: 'held' } }, phrases: ['only continue if {key} [key] is held'], slots: { key: { role: 'key' } }, says: 'only continue if {key} is held' },
  { id: 'fixture/block/ifNear/1', target: { kind: 'block', id: 'ifNear' }, phrases: ['only continue if [a] {object} is within {px} [px]'], slots: { object: { role: 'node' }, px: { role: 'number' } }, says: 'only continue if a {object} is within {px} px' },
  { id: 'fixture/block/elseThen/1', target: { kind: 'block', id: 'elseThen' }, phrases: ['otherwise', 'else'], says: 'otherwise' },

  // ---------------- behaviours ----------------
  { id: 'fixture/behaviour/draggable/1', target: { kind: 'behaviour', id: 'draggable' }, phrases: ['make (it|this) draggable', 'let [the] player drag (it|this)'], says: 'make it draggable', tests: [{ say: 'make it draggable', make: { kind: 'behaviour', id: 'draggable' } }] },
  { id: 'fixture/behaviour/topDown/1', target: { kind: 'behaviour', id: 'topDown' }, phrases: ['give (it|this) top-down movement [at speed {speed}]', 'make (it|this) move top-down', 'add top-down movement [to (it|this)]'], slots: { speed: { role: 'number', default: 4 } }, says: 'give it top-down movement [at speed {speed}]' },
  { id: 'fixture/behaviour/wander/1', target: { kind: 'behaviour', id: 'wander' }, phrases: ['make (it|this) wander [around]', 'let (it|this) wander'], says: 'make it wander' },
  { id: 'fixture/behaviour/health/1', target: { kind: 'behaviour', id: 'health' }, phrases: ['give (it|this) {most} hit points'], slots: { most: { role: 'number' } }, says: 'give it {most} hit points' },

  // ---------------- editor changes ----------------
  { id: 'fixture/op/node.create/1', target: { kind: 'op', op: 'node.create' }, phrases: ['(make|add|create) a [new] node called {name}', 'new node {name}'], slots: { name: { role: 'text' } }, says: 'make a node called {name}', tests: [{ say: 'make a node called Gem', make: { kind: 'op', fields: { op: 'node.create', name: 'Gem' } } }] },
  { id: 'fixture/op/node.look/1', target: { kind: 'op', op: 'node.look' }, phrases: ['make {node} {color}', '(colour|color|paint) {node} {color}'], slots: { node: { role: 'node' }, color: { role: 'color', to: 'look.color' } }, says: 'make {node} {color}', tests: [{ say: 'make the rock red', make: { kind: 'op', fields: { op: 'node.look', node: { name: 'Rock' }, look: { color: '#ff0000' } } } }] },
  { id: 'fixture/op/node.look/2', target: { kind: 'op', op: 'node.look' }, phrases: ['make {node} look like {emoji}', 'give {node} the emoji {emoji}'], slots: { node: { role: 'node' }, emoji: { role: 'emoji', to: 'look.emoji' } }, says: 'make {node} look like {emoji}' },
  { id: 'fixture/op/node.rename/1', target: { kind: 'op', op: 'node.rename' }, phrases: ['rename {node} [to] {to}', "change {node}'s name to {to}"], slots: { node: { role: 'node' }, to: { role: 'text' } }, says: 'rename {node} to {to}', tests: [{ say: 'rename Ship to Hero', make: { kind: 'op', fields: { op: 'node.rename', node: { name: 'Ship' }, to: 'Hero' } } }] },
  { id: 'fixture/op/copy.ensure/1', target: { kind: 'op', op: 'copy.ensure' }, phrases: ['place {count} {node}', 'put {count} {node} in the room', 'add {count} {node} to the room'], slots: { count: { role: 'number' }, node: { role: 'node' } }, says: 'place {count} {node}', tests: [{ say: 'place 3 rocks', make: { kind: 'op', fields: { op: 'copy.ensure', node: { name: 'Rock' }, count: 3 } } }] },
  { id: 'fixture/op/node.flag/1', target: { kind: 'op', op: 'node.flag', fields: { flag: 'playable', value: true } }, phrases: ['make {node} playable', 'let the player control {node}'], slots: { node: { role: 'node' } }, says: 'make {node} playable' },
  { id: 'fixture/op/node.delete/1', target: { kind: 'op', op: 'node.delete' }, phrases: ['delete the node {node}'], slots: { node: { role: 'node' } }, says: 'delete the node {node}' },
  { id: 'fixture/op/room.ensure/1', target: { kind: 'op', op: 'room.ensure' }, phrases: ['(make|add) a [new] room called {name}'], slots: { name: { role: 'text' } }, says: 'make a room called {name}' },
  { id: 'fixture/op/var.set/1', target: { kind: 'op', op: 'var.set' }, phrases: ['start {name} at {value}', 'set the starting {name} to {value}'], slots: { name: { role: 'var' }, value: { role: 'number' } }, says: 'start {name} at {value}' },
  { id: 'fixture/op/setting.set/1', target: { kind: 'op', op: 'setting.set', fields: { key: 'lives' } }, phrases: ['start with {value} lives'], slots: { value: { role: 'number' } }, says: 'start with {value} lives' },
  // (a slot's path into the entry's own array)
  { id: 'fixture/op/rules.set/1', target: { kind: 'op', op: 'rules.set', fields: { rules: { win: [{ kind: 'score' }], lose: [] } } }, phrases: ['win at {value} points'], slots: { value: { role: 'number', to: 'rules.win.0.value' } }, says: 'win at {value} points', tests: [{ say: 'win at 200 points', make: { kind: 'op', fields: { op: 'rules.set', rules: { win: [{ kind: 'score', value: 200 }], lose: [] } } } }] },
];

/** 🧪 The fixture pack (see the top). */
export const FIXTURE_PACK: VocabPack = {
  id: 'fixture', name: 'Fixture words', icon: '🧪', version: 1,
  what: 'Say it 2’s own test pack: the common blocks, events, behaviours and editor changes.',
  synonyms: [
    ['hp', 'health', 'hitpoints'],
    ['lives', 'life'],
    ['ammo', 'bullets'],
    ['destroy', 'delete', 'remove', 'kill', 'erase'],
    ['spawn', 'create'],
    ['tapped', 'clicked'],
    ['tap', 'click'],
    ['fast', 'quick', 'speedy'],
    ['big', 'large', 'huge'],
    ['small', 'little', 'tiny'],
    ['jump', 'hop', 'leap'],
    ['rotate', 'spin'],
    ['show', 'display'],
  ],
  entries: E,
};
