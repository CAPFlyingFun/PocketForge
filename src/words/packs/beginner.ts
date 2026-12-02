// words/packs/beginner.ts
// ------------------------------------------------------------
// 🌱 BEGINNER ENGLISH: plainer, looser ways of saying the things people use most -- "make it go faster", "give me
// points", "make it disappear", "make a sound", "when I tap it", "make it fall", "follow the player", "lose a heart".
// No box names, few numbers: an entry mostly fills its boxes itself ("go right" is Set speed → 3, ↓ 0; "lose a
// heart" is Change lives by -1). Where a number is said ("give me 10 points") it goes in its box as Native's would.
//
// It goes with Native (words/packs/native/): the two may say the same thing the same way, never two ways. Its
// numbers are GAME TUNING -- what a first game feels right with (a speed of 3, a jump of 15, grow to 150%).
// Its words, like every pack's, are the phrase grammar of words/types.ts; its tests run through Say it on every
// build (scripts/test-words-b.mts checks they fit their phrases).
// ------------------------------------------------------------
import type { Args } from '../../ops/types';
import type { Settings } from '../../behaviours/types';
import type { Role, Slot, VocabPack, WordEntry } from '../types';

/** A test: the sentence, and the boxes (or settings, or the event's setting) it fills besides the entry's own. */
type T = [say: string, values?: Args];
type E = { phrases: string[]; slots?: Record<string, Slot>; says: string; tests: T[] };

const s = (role: Role, more: Partial<Slot> = {}): Slot => ({ role, ...more });

/** A block said plainly: beginner/block/<id>/<n>. */
function blk(id: string, n: number, e: E & { args?: Args }): WordEntry {
  return {
    id: `beginner/block/${id}/${n}`,
    target: e.args ? { kind: 'block', id, args: e.args } : { kind: 'block', id },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, args]) => {
      const all = { ...(e.args ?? {}), ...(args ?? {}) };
      return { say, make: { kind: 'block' as const, id, ...(Object.keys(all).length ? { args: all } : {}) } };
    }),
  };
}
/** An event said plainly ("when I tap it"): beginner/event/<type>/<n>; a slot fills its setting. */
function ev(type: string, n: number, e: E): WordEntry {
  return {
    id: `beginner/event/${type}/${n}`,
    target: { kind: 'event', type },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, v]) => ({ say, make: { kind: 'event' as const, type, ...(v?.param !== undefined ? { param: String(v.param) } : {}) } })),
  };
}
/** A behaviour said plainly: beginner/behaviour/<id>/<n>. */
function beh(id: string, n: number, e: E & { settings?: Settings }): WordEntry {
  return {
    id: `beginner/behaviour/${id}/${n}`,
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

/** How fast "go right" goes (px a frame). */
const GO = 3;
/** How far "move a bit" moves (px). */
const BIT = 10;

export const BEGINNER: VocabPack = {
  id: 'beginner',
  name: 'Beginner English',
  icon: '🌱',
  version: 1,
  what: 'Plain English: say what you want the way you’d say it -- “make it go faster”, “when I tap it, give me points”.',
  synonyms: [
    ['disappear', 'vanish'],
    ['bigger', 'larger'],
    ['smaller', 'tinier'],
  ],
  entries: [
    // ============================================================
    // 🏃 MOVING
    // ============================================================
    blk('setSpeed', 1, { phrases: ['(go|head) right', 'start (going|moving) right', 'keep (going|moving) right'], args: { h: GO, v: 0 }, says: 'go right', tests: [['go right'], ['start moving right']] }),
    blk('setSpeed', 2, { phrases: ['(go|head) left', 'start (going|moving) left', 'keep (going|moving) left'], args: { h: -GO, v: 0 }, says: 'go left', tests: [['go left']] }),
    blk('setSpeed', 3, { phrases: ['(go|head) up', 'start (going|moving) up', 'keep (going|moving) up'], args: { h: 0, v: -GO }, says: 'go up', tests: [['head up']] }),
    blk('setSpeed', 4, { phrases: ['(go|head) down', 'start (going|moving) down', 'keep (going|moving) down'], args: { h: 0, v: GO }, says: 'go down', tests: [['go down']] }),
    blk('setSpeed', 5, { phrases: ['stop [moving]', 'stand still', '(freeze|halt)'], args: { h: 0, v: 0 }, says: 'stop moving', tests: [['stop moving'], ['stand still']] }),
    blk('setSpeed', 6, { phrases: ['(go|move) faster', 'speed up', 'make it (go|move) faster'], args: { h: 'self.hspeed * 1.5', v: 'self.vspeed * 1.5' }, says: 'go faster', tests: [['make it go faster'], ['speed up']] }),
    blk('setSpeed', 7, { phrases: ['(go|move) slower', 'slow down', 'make it (go|move) slower'], args: { h: 'self.hspeed * 0.5', v: 'self.vspeed * 0.5' }, says: 'go slower', tests: [['slow down']] }),
    blk('moveBy', 1, { phrases: ['move a (bit|little|step) (right|to the right)', 'step (right|to the right)'], args: { dx: BIT, dy: 0 }, says: 'move a bit to the right', tests: [['move a bit to the right']] }),
    blk('moveBy', 2, { phrases: ['move a (bit|little|step) (left|to the left)', 'step (left|to the left)'], args: { dx: -BIT, dy: 0 }, says: 'move a bit to the left', tests: [['step left']] }),
    blk('moveBy', 3, { phrases: ['move a (bit|little|step) up', 'step up'], args: { dx: 0, dy: -BIT }, says: 'move a bit up', tests: [['move a little up']] }),
    blk('moveBy', 4, { phrases: ['move a (bit|little|step) down', 'step down'], args: { dx: 0, dy: BIT }, says: 'move a bit down', tests: [['move a bit down']] }),
    blk('jumpRandom', 1, { phrases: ['(go|jump|teleport) somewhere random', 'teleport [away]', 'go to a random (place|spot)'], says: 'go somewhere random', tests: [['teleport somewhere random'], ['go to a random spot']] }),
    blk('jump2d', 1, { phrases: ['jump', 'do a jump', 'make it jump'], says: 'jump', tests: [['jump'], ['make it jump']] }),
    blk('jump2d', 2, { phrases: ['jump (higher|high|really high)', 'do a (big|high) jump'], args: { power: 15 }, says: 'jump really high', tests: [['jump really high']] }),
    blk('followFinger', 1, { phrases: ['follow my finger', '(go|move) (where|to where) I (touch|tap|point)', 'chase my finger'], says: 'follow my finger', tests: [['follow my finger'], ['go where I tap']] }),
    blk('moveTowardObject', 1, {
      phrases: ['(follow|chase|go after|go towards|run after) [the] {object}', 'keep going to [the] {object}'],
      slots: { object: s('node') },
      says: 'follow the {object}',
      tests: [['follow the player', { object: 'Player' }], ['chase the coin', { object: 'Coin' }]],
    }),
    blk('pointToObject', 1, {
      phrases: ['(look at|face|turn to face|point at) [the] {object}'],
      slots: { object: s('node') },
      says: 'look at the {object}',
      tests: [['look at the player', { object: 'Player' }]],
    }),
    blk('turnBy', 1, { phrases: ['turn around', 'turn back', 'go the other way'], args: { deg: 180 }, says: 'turn around', tests: [['turn around']] }),
    blk('shootForward', 1, {
      phrases: ['(shoot|fire) [a] {object}', '(shoot|fire) {object} (forward|straight ahead|where it faces)'],
      slots: { object: s('node') },
      says: 'shoot a {object}',
      tests: [['shoot a bullet', { object: 'Bullet' }]],
    }),
    blk('gravity', 1, { phrases: ['fall', '(start falling|fall down)', 'make it fall', '(turn on|add) gravity'], args: { g: 0.4 }, says: 'fall', tests: [['make it fall'], ['turn on gravity']] }),
    blk('gravity', 2, { phrases: ['fall faster', 'make it fall faster', '(more|stronger) gravity'], args: { g: 0.8 }, says: 'fall faster', tests: [['make it fall faster']] }),
    blk('gravity', 3, { phrases: ['(turn off|no) gravity', 'stop falling'], args: { g: 0 }, says: 'turn off gravity', tests: [['turn off gravity']] }),
    blk('bounceEdges', 1, { phrases: ['bounce off the (edges|sides) [of the screen]', 'bounce off the screen [edges]'], says: 'bounce off the edges', tests: [['bounce off the edges']] }),
    blk('wrapEdges', 1, { phrases: ['come back on the other side', 'wrap around the screen', 'go off one side and come back on the other'], says: 'come back on the other side', tests: [['come back on the other side']] }),
    blk('keepInside', 1, { phrases: ['stay on the screen', "(don't|do not|never) (go|leave) off the screen", 'stay inside the screen'], says: 'stay on the screen', tests: [['stay on the screen'], ["don't go off the screen"]] }),

    // ============================================================
    // 🎨 LOOKS
    // ============================================================
    blk('setColor', 1, { phrases: ['turn {color}', '(change|go) {color}', 'change (colour|color) to {color}', 'become {color}'], slots: { color: s('color') }, says: 'turn {color}', tests: [['turn red', { color: '#ff0000' }]] }),
    blk('setEmoji', 1, { phrases: ['turn into [a] {emoji}', 'change into [a] {emoji}', 'look like [a] {emoji}', 'become [a] {emoji}'], slots: { emoji: s('emoji') }, says: 'turn into a {emoji}', tests: [['turn into a 🐸', { emoji: '🐸' }]] }),
    blk('glideSize', 1, { phrases: ['(get|grow|become) bigger', 'grow', 'make it bigger'], args: { pct: 150 }, says: 'grow bigger', tests: [['get bigger'], ['grow']] }),
    blk('glideSize', 2, { phrases: ['(get|become) smaller', 'shrink', 'make it smaller'], args: { pct: 50 }, says: 'get smaller', tests: [['shrink'], ['make it smaller']] }),
    blk('glideSize', 3, { phrases: ['(grow|get) (really big|giant)', 'make it (really big|giant)'], args: { pct: 200 }, says: 'grow really big', tests: [['grow really big']] }),
    blk('glideSize', 4, { phrases: ['(go|change) back to [its] normal size', 'normal size [again]'], args: { pct: 100 }, says: 'go back to its normal size', tests: [['go back to normal size']] }),
    blk('flash', 1, { phrases: ['flash', 'blink', 'flicker'], says: 'flash', tests: [['blink']] }),
    blk('burst', 1, { phrases: ['explode', 'blow up', 'go boom'], args: { kind: 'explosion' }, says: 'explode', tests: [['explode'], ['go boom']] }),
    blk('burst', 2, { phrases: ['(make|throw) confetti', 'celebrate', 'party time'], args: { kind: 'confetti' }, says: 'make confetti', tests: [['make confetti']] }),
    blk('burst', 3, { phrases: ['sparkle', '(make|give off) sparks', 'shine'], args: { kind: 'sparks' }, says: 'sparkle', tests: [['sparkle']] }),
    blk('burst', 4, { phrases: ['(make|show|send out) [some] hearts', 'make love hearts'], args: { kind: 'hearts' }, says: 'make hearts', tests: [['make hearts']] }),
    blk('burst', 5, { phrases: ['(make|puff) [some] smoke', 'smoke'], args: { kind: 'smoke' }, says: 'make smoke', tests: [['puff some smoke']] }),
    blk('burst', 6, { phrases: ['(make|show) [some] stars', 'see stars'], args: { kind: 'stars' }, says: 'make stars', tests: [['make stars']] }),
    blk('setAlpha', 1, { phrases: ['(go|turn|become) invisible', 'make it invisible', 'hide'], args: { pct: 0 }, says: 'go invisible', tests: [['go invisible'], ['hide']] }),
    blk('setAlpha', 2, { phrases: ['(go|turn|become) (see through|see - through|ghostly|transparent)', 'make it (see through|see - through|ghostly|transparent)'], args: { pct: 50 }, says: 'go see through', tests: [['go see through']] }),
    blk('setAlpha', 3, { phrases: ['(go|turn|become) visible [again]', 'show up again', 'make it visible [again]'], args: { pct: 100 }, says: 'become visible again', tests: [['become visible again']] }),
    blk('glideAlpha', 1, { phrases: ['fade (away|out)', 'slowly disappear', 'fade'], args: { pct: 0 }, says: 'fade away', tests: [['fade away'], ['slowly disappear']] }),
    blk('glideAlpha', 2, { phrases: ['fade in', 'slowly appear', 'fade back in'], args: { pct: 100 }, says: 'fade in', tests: [['fade in']] }),
    blk('setLayer', 1, { phrases: ['(go|come|move) to the front', 'bring it to the front', 'go on top'], args: { layer: 10 }, says: 'go to the front', tests: [['come to the front']] }),
    blk('setLayer', 2, { phrases: ['(go|move) to the back', 'send it to the back', 'go behind [everything]'], args: { layer: -10 }, says: 'go to the back', tests: [['go behind everything']] }),
    blk('rotateBy', 1, { phrases: ['spin [(around|round)]', 'keep spinning', 'twirl'], args: { deg: 5 }, says: 'spin around', tests: [['spin around'], ['keep spinning']] }),
    blk('setAngle', 1, { phrases: ['(turn|flip|go) upside down'], args: { deg: 180 }, says: 'turn upside down', tests: [['turn upside down']] }),
    blk('angleFromDir', 1, { phrases: ["(look|face) where it's going", '(look|face) where it is going', 'point the way it goes'], says: 'face where it is going', tests: [["face where it's going"]] }),
    blk('flipToMove', 1, { phrases: ['(flip|turn) to face the way it (goes|walks|moves)', 'face left or right as it (moves|walks)'], says: 'flip to face the way it goes', tests: [['flip to face the way it walks']] }),

    // ============================================================
    // 🔊 SOUND and 🎥 CAMERA
    // ============================================================
    blk('beep', 1, { phrases: ['(make|play) a (sound|noise|beep)', 'beep'], says: 'make a sound', tests: [['make a sound'], ['beep']] }),
    blk('playSound', 1, {
      phrases: ['play [the] [sound] {sound}', 'make a {sound} (sound|noise)', 'play the {sound} sound'],
      slots: { sound: s('sound') },
      says: 'play the sound {sound}',
      tests: [['play pop', { sound: 'pop' }], ['make a hit sound', { sound: 'hit' }]],
    }),
    blk('playMusic', 1, {
      phrases: ['play {sound} as [the] [background] music', '(start|put on) [the] music {sound}'],
      slots: { sound: s('sound') },
      says: 'play {sound} as the music',
      tests: [['play music as the background music', { sound: 'music' }]],
    }),
    blk('stopMusic', 1, { phrases: ['stop the music', '(turn|switch) off the music', 'no more music'], says: 'stop the music', tests: [['stop the music']] }),
    blk('stopSound', 1, { phrases: ['stop all [the] sounds', '(be quiet|silence)', 'stop the noise'], says: 'stop all the sounds', tests: [['be quiet']] }),
    blk('setVolume', 1, { phrases: ['turn the (sound|volume) down', 'make it quieter', '(lower|turn down) the (sound|volume)'], args: { volume: 50 }, says: 'turn the sound down', tests: [['turn the sound down']] }),
    blk('setVolume', 2, { phrases: ['turn the (sound|volume) up', 'make it louder', '(raise|turn up) the (sound|volume)'], args: { volume: 100 }, says: 'turn the sound up', tests: [['make it louder']] }),
    blk('cameraFollow', 1, { phrases: ['make the camera follow (it|me)', '(follow|watch) (it|me) with the camera'], says: 'make the camera follow it', tests: [['make the camera follow it']] }),
    blk('cameraFollow', 2, {
      phrases: ['make the camera follow [the] {who}', '(follow|watch) [the] {who} with the camera'],
      slots: { who: s('node') },
      says: 'make the camera follow the {who}',
      tests: [['make the camera follow the player', { who: 'Player' }]],
    }),
    blk('cameraShake', 1, { phrases: ['shake the (screen|camera)', '(make|do) an earthquake', 'rumble'], says: 'shake the screen', tests: [['shake the screen'], ['make an earthquake']] }),
    blk('cameraZoom', 1, { phrases: ['zoom in', 'get closer'], args: { zoom: 2 }, says: 'zoom in', tests: [['zoom in']] }),
    blk('cameraZoom', 2, { phrases: ['zoom out', 'see more'], args: { zoom: 0.5 }, says: 'zoom out', tests: [['zoom out']] }),
    blk('cameraZoom', 3, { phrases: ['zoom back to normal', '(stop zooming|no zoom)'], args: { zoom: 1 }, says: 'zoom back to normal', tests: [['zoom back to normal']] }),

    // ============================================================
    // 🏆 POINTS, HEARTS, HEALTH
    // ============================================================
    blk('addScore', 1, { phrases: ['give me [a] point', 'give me points', '(get|win) a point', 'a point for me'], args: { amount: 1 }, says: 'give me a point', tests: [['give me points'], ['a point for me']] }),
    blk('addScore', 2, { phrases: ['give me {amount} points', '(I|you) get {amount} points', '{amount} points for me'], slots: { amount: s('number') }, says: 'give me {amount} points', tests: [['give me 10 points', { amount: 10 }], ['you get 5 points', { amount: 5 }]] }),
    blk('addScore', 3, { phrases: ['give me (lots|loads|a lot) of points', '(lots|loads) of points'], args: { amount: 10 }, says: 'give me lots of points', tests: [['give me lots of points']] }),
    blk('addScore', 4, { phrases: ['take away [a] point', 'take away points', 'take a point away'], args: { amount: -1 }, says: 'take away a point', tests: [['take away a point']] }),
    blk('setScore', 1, { phrases: ['start the score at zero', 'score (goes|back) to zero', 'zero the score'], args: { value: 0 }, says: 'put the score back to zero', tests: [['zero the score']] }),
    blk('addLives', 1, { phrases: ['lose a heart', 'take away a (heart|life)', 'I lose a life'], args: { n: -1 }, says: 'lose a heart', tests: [['lose a heart'], ['take away a heart']] }),
    blk('addLives', 2, { phrases: ['(get|win|gain) a heart', 'give me an extra (heart|life)', 'one more (heart|life)'], args: { n: 1 }, says: 'get a heart', tests: [['get a heart'], ['give me an extra life']] }),
    blk('addHealth', 1, { phrases: ['(get|got) hurt', 'hurt me', 'ouch', 'take damage'], args: { n: -10 }, says: 'get hurt', tests: [['get hurt'], ['ouch']] }),
    blk('addHealth', 2, { phrases: ['heal me', 'heal up', '(feel|get) better'], args: { n: 10 }, says: 'heal me', tests: [['heal me'], ['get better']] }),
    blk('setHealth', 1, { phrases: ['(fill up|refill) my health', 'heal all the way', 'give me full health'], args: { n: 'game.healthMax' }, says: 'fill up my health', tests: [['fill up my health']] }),

    // ============================================================
    // 🔢 COUNTING THINGS (variables)
    // ============================================================
    blk('addVar', 1, { phrases: ['{name} goes up by {amount}', 'make {name} go up by {amount}'], slots: { name: s('var'), amount: s('number') }, says: '{name} goes up by {amount}', tests: [['ammo goes up by 5', { name: 'ammo', amount: 5 }]] }),
    blk('addVar', 2, { phrases: ['{name} goes down by {amount}', 'make {name} go down by {amount}'], slots: { name: s('var'), amount: s('number', { map: 'negate' }) }, says: '{name} goes down by {amount}', tests: [['speed goes down by 1', { name: 'speed', amount: -1 }]] }),
    blk('addVar', 3, { phrases: ['one more {name}', 'count up {name}', 'add one to {name}'], slots: { name: s('var') }, args: { amount: 1 }, says: 'one more {name}', tests: [['one more ammo', { name: 'ammo' }]] }),
    blk('addVar', 4, { phrases: ['one less {name}', 'count down {name}', 'use up one {name}'], slots: { name: s('var') }, args: { amount: -1 }, says: 'one less {name}', tests: [['one less ammo', { name: 'ammo' }]] }),
    blk('setVar', 1, { phrases: ['{name} (is|becomes) {value} now', 'make {name} {value} now'], slots: { name: s('var'), value: s('number') }, says: '{name} is {value} now', tests: [['hp is 5 now', { name: 'hp', value: 5 }]] }),

    // ============================================================
    // 🔀 IF, SOMETIMES, ONLY WHEN
    // ============================================================
    blk('ifChance', 1, { phrases: ['sometimes', 'only sometimes', 'now and then', 'once in a while'], args: { percent: 50 }, says: 'sometimes', tests: [['sometimes'], ['now and then']] }),
    blk('ifChance', 2, { phrases: ['rarely', 'not very often', 'hardly ever'], args: { percent: 10 }, says: 'rarely', tests: [['rarely']] }),
    blk('ifChance', 3, { phrases: ['usually', 'most of the time', 'nearly always'], args: { percent: 80 }, says: 'usually', tests: [['most of the time']] }),
    blk('ifThen', 1, {
      phrases: ['if {what} is all gone', '(if|when) (I|it) (has|have) no {what} left', "if (there is|there's) no more {what}"],
      slots: { what: s('var') },
      args: { op: '<=', value: 0 },
      says: 'if {what} is all gone',
      tests: [['if ammo is all gone, lose a heart', { what: 'ammo' }]],
    }),
    blk('ifKey', 1, {
      phrases: ['only (when|while) I hold [down] [the] {key} [key]', 'only (when|while) [the] {key} key is down'],
      slots: { key: s('key') },
      args: { how: 'held' },
      says: 'only while I hold {key}',
      tests: [['only when I hold space', { key: 'Space' }]],
    }),

    // ============================================================
    // 🎮 THE GAME
    // ============================================================
    blk('gameOver', 1, { phrases: ['I lose', 'I lost', 'you lost'], says: 'I lose', tests: [['I lose']] }),
    blk('youWin', 1, { phrases: ['I win', 'I won', 'you won', 'we win'], says: 'I win', tests: [['I win'], ['you won']] }),
    blk('nextRoom', 1, { phrases: ['next level please', '(go|move) on to the next one', 'on to the next one'], says: 'on to the next level', tests: [['on to the next one']] }),
    blk('restartRoom', 1, { phrases: ['try again', '(do|play) the level again', 'start the level over'], says: 'try the level again', tests: [['try again']] }),
    blk('gotoRoom', 1, { phrases: ['take me to [the] {room}', '(warp|teleport) to [the] {room} [(room|level)]'], slots: { room: s('room') }, says: 'take me to {room}', tests: [['take me to Menu', { room: 'Menu' }]] }),
    blk('message', 1, { phrases: ['pop up {text}', '(write|put up) {text} on the screen', 'flash up {text}'], slots: { text: s('text') }, says: 'pop up {text}', tests: [['pop up Nice job', { text: 'Nice job' }]] }),
    blk('saveGame', 1, { phrases: ['remember my progress', 'save my game', 'keep my progress'], says: 'remember my progress', tests: [['remember my progress']] }),

    // ============================================================
    // 🧱 MAKING THINGS AND MAKING THEM GO
    // ============================================================
    blk('destroySelf', 1, { phrases: ['make it disappear', 'make it go away', 'get rid of it', '(delete|remove) it'], says: 'make it disappear', tests: [['make it disappear'], ['get rid of it']] }),
    blk('destroyOther', 1, { phrases: ['get rid of what it (touches|hits)', 'make what it (touches|hits) disappear', '(delete|remove) what it bumps into'], says: 'get rid of what it touches', tests: [['get rid of what it touches']] }),
    blk('spawn', 1, { phrases: ['make (another|a new) {object}', 'add another {object}', 'one more {object}'], slots: { object: s('node') }, says: 'make another {object}', tests: [['add another rock', { object: 'Rock' }], ['make a new coin', { object: 'Coin' }]] }),
    blk('spawnRandom', 1, { phrases: ['put a {object} somewhere random', 'make a {object} pop up somewhere', 'drop a {object} anywhere'], slots: { object: s('node') }, says: 'put a {object} somewhere random', tests: [['put a coin somewhere random', { object: 'Coin' }]] }),

    // ============================================================
    // ⚡ WHEN… (events)
    // ============================================================
    ev('create', 1, { phrases: ['when it starts', 'at the start', 'when it (appears|shows up)', "when it's made", 'at the beginning'], says: 'when it starts', tests: [['at the start, give me points']] }),
    ev('step', 1, { phrases: ['all the time', 'always', 'forever', 'over and over', 'non stop'], says: 'all the time', tests: [['all the time, spin around']] }),
    ev('tapSelf', 1, { phrases: ['when I (tap|touch|press) it', "when it's tapped", 'if I tap it'], says: 'when I tap it', tests: [['when I tap it, give me points'], ['when I touch it, make a sound']] }),
    ev('tapScreen', 1, { phrases: ['when I tap the screen', 'when I tap anywhere', 'when the screen is tapped'], says: 'when I tap the screen', tests: [['when I tap the screen, jump']] }),
    ev('doubleTapSelf', 1, { phrases: ['when I double tap it', 'when I tap it twice'], says: 'when I double tap it', tests: [['when I tap it twice, explode']] }),
    ev('holdSelf', 1, { phrases: ['when I hold my finger on it', 'when I (press and hold|hold) it', 'when I keep pressing it'], says: 'when I hold it', tests: [['when I hold it, grow']] }),
    ev('dragging', 1, { phrases: ['while I drag it', 'when I move it with my finger'], says: 'while I drag it', tests: [['while I drag it, sparkle']] }),
    ev('dragEnd', 1, { phrases: ['when I drop it', 'when I stop dragging it'], says: 'when I drop it', tests: [['when I drop it, make a sound']] }),
    ev('releaseSelf', 1, { phrases: ['when I let go of it', 'when I take my finger off it'], says: 'when I let go of it', tests: [['when I let go of it, jump']] }),
    ev('collision', 1, {
      phrases: ['when it (touches|hits|bumps into|runs into|crashes into) [a] {what}', 'if it (touches|hits) [a] {what}'],
      slots: { what: s('node', { to: 'param' }) },
      says: 'when it touches a {what}',
      tests: [['when it touches a rock, lose a heart', { param: 'Rock' }], ['when it bumps into a coin, give me points', { param: 'Coin' }]],
    }),
    ev('keyPress', 1, {
      phrases: ['when I press {key}', 'when I hit the {key} key', 'when {key} is pressed'],
      slots: { key: s('key', { to: 'param' }) },
      says: 'when I press {key}',
      tests: [['when I press space, jump', { param: 'Space' }]],
    }),
    ev('keyHold', 1, {
      phrases: ['while I hold [down] {key}', 'when I hold [down] the {key} key', 'as long as I hold {key}'],
      slots: { key: s('key', { to: 'param' }) },
      says: 'while I hold {key}',
      tests: [['while I hold right, move a bit to the right', { param: 'Right' }]],
    }),
    ev('swipe', 1, {
      phrases: ['when I swipe {way}', 'if I swipe {way}'],
      slots: { way: s('direction', { to: 'param' }) },
      says: 'when I swipe {way}',
      tests: [['when I swipe up, jump', { param: 'up' }]],
    }),
    ev('timer', 1, {
      phrases: ['every {time}', 'once every {time}'],
      slots: { time: s('seconds', { to: 'param' }) },
      says: 'every {time} seconds',
      tests: [['every 2 seconds, add another rock', { param: '2' }]],
    }),
    ev('atTime', 1, {
      phrases: ['after {time}', '{time} later', 'once {time} (have|has) gone by'],
      slots: { time: s('seconds', { to: 'param' }) },
      says: 'after {time} seconds',
      tests: [['after 3 seconds, make it disappear', { param: '3' }]],
    }),
    ev('destroyed', 1, { phrases: ['when it (dies|disappears|breaks|gets destroyed)', "when it's destroyed"], says: 'when it disappears', tests: [['when it dies, make confetti']] }),
    ev('offscreen', 1, { phrases: ['when it (goes|falls|flies) off the screen', 'when it leaves the screen'], says: 'when it goes off the screen', tests: [['when it goes off the screen, make it disappear']] }),
    ev('hitEdge', 1, { phrases: ['when it (hits|touches|reaches) the edge', 'when it hits the side of the screen'], says: 'when it hits the edge', tests: [['when it hits the edge, turn around']] }),
    ev('message', 1, {
      phrases: ['when it hears {msg}', 'when it gets the message {msg}', 'when someone says {msg}'],
      slots: { msg: s('text', { to: 'param' }) },
      says: 'when it hears {msg}',
      tests: [['when it hears go, jump', { param: 'go' }]],
    }),
    ev('noLives', 1, { phrases: ['when I run out of (lives|hearts)', 'when there are no (lives|hearts) left', 'when all the hearts are gone'], says: 'when I run out of hearts', tests: [['when I run out of hearts, I lose']] }),
    ev('noHealth', 1, { phrases: ['when I run out of health', 'when my health is (gone|empty)', 'when the health bar is empty'], says: 'when I run out of health', tests: [['when I run out of health, I lose']] }),
    ev('gameStart', 1, { phrases: ['when the game (starts|begins)', 'at the start of the game'], says: 'when the game starts', tests: [['when the game starts, play music as the background music']] }),
    ev('roomStart', 1, { phrases: ['when the level (starts|begins)', 'at the start of the level'], says: 'when the level starts', tests: [['when the level starts, zero the score']] }),
    ev('won', 1, { phrases: ['when I win', 'when the level is won', 'if I win'], says: 'when I win', tests: [['when I win, make confetti']] }),
    ev('lost', 1, { phrases: ['when I lose', 'if I lose', 'when the game is lost'], says: 'when I lose', tests: [['when I lose, play hit']] }),

    // ============================================================
    // 🧲 MAKE IT… (behaviours)
    // ============================================================
    beh('draggable', 1, { phrases: ['let me drag it [around]', 'I want to drag it [around]', 'let me move it with my finger', 'make it so I can drag it'], says: 'let me drag it', tests: [['let me drag it'], ['I want to drag it around']] }),
    beh('gridSnap', 1, { phrases: ['make it stick to the grid', 'line it up on the grid', 'make it snap into place'], says: 'make it stick to the grid', tests: [['make it stick to the grid']] }),
    beh('platformer', 1, { phrases: ['let me run and jump [with it]', 'make it run and jump like a game character', 'make it a jumping character'], says: 'let me run and jump with it', tests: [['let me run and jump']] }),
    beh('platform', 1, { phrases: ['make it something I can stand on', 'let me stand on it', 'make it a floor'], says: 'make it something I can stand on', tests: [['let me stand on it']] }),
    beh('topDown', 1, { phrases: ['let me walk [it] around', 'let me move it around', 'make it walk with the arrow keys', 'let me control it'], says: 'let me walk it around', tests: [['let me walk around'], ['let me control it']] }),
    beh('vehicle', 1, { phrases: ['let me drive it', 'make it a car I can drive', 'I want to drive it'], says: 'let me drive it', tests: [['let me drive it']] }),
    beh('joint', 1, {
      phrases: ['hang it on a rope from [the] {to}', 'tie it to [the] {to} with a string'],
      slots: { to: s('node') },
      says: 'hang it on a rope from the {to}',
      tests: [['hang it on a rope from the player', { to: 'Player' }]],
    }),
    beh('wander', 1, { phrases: ['make it walk around by itself', 'make it move around on its own', 'let it walk around'], says: 'make it walk around by itself', tests: [['make it move around on its own']] }),
    beh('flock', 1, { phrases: ['make them move together like birds', 'make them swim together like fish', 'make them stick together'], says: 'make them move together like birds', tests: [['make them move together like birds']] }),
    beh('pathfinding', 1, {
      phrases: ['make it find a way to get to [the] {target}', 'make it go around the walls to get to [the] {target}'],
      slots: { target: s('node') },
      says: 'make it find a way to get to the {target}',
      tests: [['make it find a way to get to the coin', { target: 'Coin' }]],
    }),
    beh('followAttack', 1, { phrases: ['make it chase me', 'make it come after me', 'make it a bad guy', 'make it an enemy'], says: 'make it chase me', tests: [['make it chase me'], ['make it a bad guy']] }),
    beh('health', 1, { phrases: ['let it get hurt', 'it can get hurt', 'give it a health bar'], says: 'let it get hurt', tests: [['let it get hurt']] }),
    beh('health', 2, {
      phrases: ['make it take {most} hits to (beat|kill|destroy)', 'it takes {most} hits to (beat|kill|destroy)'],
      slots: { most: s('number') },
      says: 'make it take {most} hits to beat',
      tests: [['make it take 3 hits to beat', { most: 3 }]],
    }),
    beh('autoShooter', 1, { phrases: ['make it a turret', 'make it shoot by itself'], says: 'make it shoot by itself', tests: [['make it a turret']] }),
    beh('autoShooter', 2, {
      phrases: ['make it keep shooting {shot}', 'make it shoot {shot} all by itself'],
      slots: { shot: s('node') },
      says: 'make it keep shooting {shot}',
      tests: [['make it keep shooting bullets', { shot: 'Bullet' }]],
    }),
    beh('bobSway', 1, { phrases: ['make it float', 'make it hover', 'make it bob up and down'], says: 'make it float', tests: [['make it float'], ['make it hover']] }),
    beh('pulse', 1, { phrases: ['make it get bigger and smaller', 'make it throb', 'make it breathe'], says: 'make it get bigger and smaller', tests: [['make it get bigger and smaller']] }),
    beh('flashFade', 1, { phrases: ['make it blink when it gets hurt', 'make it flash when it gets hit'], says: 'make it blink when it gets hurt', tests: [['make it blink when it gets hurt']] }),
    beh('shake', 1, { phrases: ['make it shake when it gets hurt', 'make it shake when it gets hit'], says: 'make it shake when it gets hurt', tests: [['make it shake when it gets hit']] }),
    beh('tween', 1, { phrases: ['make it appear with a pop', 'make it pop up when it appears'], settings: { size: 0 }, says: 'make it appear with a pop', tests: [['make it appear with a pop']] }),
    beh('collectible', 1, { phrases: ['let me collect it', 'make it something I can collect', 'make it give me points when I touch it'], says: 'let me collect it', tests: [['let me collect it'], ['make it give me points when I touch it']] }),
    beh('inventory', 1, { phrases: ['give it a backpack', 'let it carry things', 'give me a backpack'], says: 'give it a backpack', tests: [['let it carry things']] }),
    beh('loot', 1, { phrases: ['make it drop (coins|stuff|treasure) when it (breaks|is destroyed|gets destroyed)', 'make it leave treasure behind'], says: 'make it drop treasure when it breaks', tests: [['make it drop coins when it breaks']] }),
  ],
};
