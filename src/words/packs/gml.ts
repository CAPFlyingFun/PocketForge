// words/packs/gml.ts
// ------------------------------------------------------------
// 🎮 GML WORDS: GameMaker's own names for what blocks and events do, as Say it vocabulary -- so someone who knows
// GameMaker can say it the way they'd write it: "instance_destroy", "instance create Bullet", "audio play sound pop",
// "room goto next", "score += 10", "hp -= 1", "alarm 0 2", "image_angle = 90", "keyboard check pressed space",
// "collision with Rock". A GML name may be said with its _ or with spaces ("instance_destroy", "instance destroy").
//
// Each entry's tests are sentences Say it 2 reads on the test bench's project (Ship -- with hp, ammo and speed --,
// Rock, Bullet, Coin, Player; sounds pop, hit, music; rooms "Level 2" and Menu; 🌐 gold): a sentence with no event
// in it lands in Ship's Every frame, and "it" / "this" / "me" is Ship.
//
// What's said is GameMaker's meaning: score / lives are the game's (score += 10 is Add 10 to score), depth is a layer
// turned round (depth = 5 is layer -5: a lower depth is drawn on top), an alarm's time is said in seconds here.
// Lines of real GML code are turned into blocks by gml/ (gmlToBlocks); these words are for sentences.
// ------------------------------------------------------------
import type { Args } from '../../ops/types';
import type { Slot, VocabPack, WordEntry, WordTest } from '../types';

/** A block's words: its phrases, slots, the boxes it always fills, and its tests ([sentence, the boxes it fills]). */
function block(id: string, n: number, phrases: string[], opts: { slots?: Record<string, Slot>; args?: Args; says?: string; tests: [string, Args?][] }): WordEntry {
  return {
    id: `gml/block/${id}/${n}`,
    target: { kind: 'block', id, ...(opts.args ? { args: opts.args } : {}) },
    phrases,
    ...(opts.slots ? { slots: opts.slots } : {}),
    ...(opts.says ? { says: opts.says } : {}),
    tests: opts.tests.map(([say, args]): WordTest => ({ say, make: { kind: 'block', id, ...(args ? { args } : {}) } })),
  };
}
/** An event's words (its setting from a slot that fills 'param'), and its tests ([sentence, its setting]). */
function event(type: string, n: number, phrases: string[], opts: { slots?: Record<string, Slot>; tests: [string, string?][] }): WordEntry {
  return {
    id: `gml/event/${type}/${n}`,
    target: { kind: 'event', type },
    phrases,
    ...(opts.slots ? { slots: opts.slots } : {}),
    tests: opts.tests.map(([say, param]): WordTest => ({ say, make: { kind: 'event', type, ...(param !== undefined ? { param } : {}) } })),
  };
}

const NUM: Slot = { role: 'number' };
const NEG: Slot = { role: 'number', map: 'negate' };

const ENTRIES: WordEntry[] = [
  // ---------------- instances ----------------
  block('destroySelf', 1, ['instance_destroy', 'instance destroy', 'instance_destroy (self|me|this)', 'instance destroy (self|me|this)'], {
    says: 'instance_destroy', tests: [['instance_destroy'], ['instance destroy'], ['instance destroy self']],
  }),
  block('destroyOther', 1, ['instance_destroy other', 'instance destroy other', 'with other instance_destroy', 'with other instance destroy'], {
    says: 'instance_destroy other', tests: [['instance destroy other'], ['with other instance_destroy']],
  }),
  block('spawn', 1, ['instance_create_layer {object}', 'instance_create_depth {object}', 'instance_create {object}', 'instance create [(layer|depth)] {object}'], {
    slots: { object: { role: 'node' } }, says: 'instance_create_layer {object}',
    tests: [['instance create Bullet', { object: 'Bullet' }], ['instance_create_layer rock', { object: 'Rock' }], ['instance create layer Coin', { object: 'Coin' }]],
  }),
  block('spawn', 2, ['instance_create_layer {x} {y} {object}', 'instance create {object} at {x} {y}'], {
    slots: { object: { role: 'node' }, x: NUM, y: NUM }, says: 'instance create {object} at {x} {y}',
    tests: [['instance create Coin at 100 200', { object: 'Coin', x: '100', y: '200' }]],
  }),
  block('setVarOf', 1, ['with {object} {name} = {value}'], {
    slots: { object: { role: 'node' }, name: { role: 'var' }, value: NUM },
    tests: [['with Rock hp = 0', { object: 'Rock', name: 'hp', value: '0' }]],
  }),

  // ---------------- sound ----------------
  block('playSound', 1, ['audio_play_sound {sound}', 'audio play sound {sound}', 'audio play {sound}'], {
    slots: { sound: { role: 'sound' } }, says: 'audio_play_sound {sound}',
    tests: [['audio play sound pop', { sound: 'pop' }], ['audio_play_sound hit', { sound: 'hit' }]],
  }),
  block('playSound', 2, ['audio_play_sound {sound} (loop|looping|true)', 'audio play sound {sound} (loop|looping|on loop)'], {
    slots: { sound: { role: 'sound' } }, args: { loop: 'loop' },
    tests: [['audio play sound music looping', { sound: 'music', loop: 'loop' }]],
  }),
  block('stopSound', 1, ['audio_stop_sound {sound}', 'audio stop sound {sound}', 'audio stop {sound}'], {
    slots: { sound: { role: 'sound' } }, tests: [['audio stop sound music', { sound: 'music' }]],
  }),
  block('stopSound', 2, ['audio_stop_all', 'audio stop all'], { args: { sound: '' }, tests: [['audio stop all', { sound: '' }], ['audio_stop_all']] }),
  block('setVolume', 1, ['audio_master_gain {volume} (%|percent)', 'audio master gain {volume} (%|percent)'], {
    slots: { volume: NUM }, tests: [['audio master gain 50%', { volume: '50' }]],
  }),

  // ---------------- rooms and the game ----------------
  block('nextRoom', 1, ['room_goto_next', 'room goto next', 'room go to next'], { tests: [['room_goto_next'], ['room goto next']] }),
  block('gotoRoom', 1, ['room_goto {room}', 'room goto {room}', 'room go to {room}'], {
    slots: { room: { role: 'room' } }, says: 'room_goto {room}', tests: [['room goto Menu', { room: 'Menu' }], ['room_goto menu', { room: 'Menu' }]],
  }),
  block('restartRoom', 1, ['room_restart', 'room restart'], { tests: [['room_restart'], ['room restart']] }),
  block('restart', 1, ['game_restart', 'game restart'], { tests: [['game_restart'], ['game restart']] }),
  block('gameOver', 1, ['game_end', 'game end'], { tests: [['game_end'], ['game end']] }),
  block('saveGame', 1, ['game_save', 'game save'], { tests: [['game_save'], ['game save']] }),
  block('message', 1, ['show_message {text}', 'show message {text}'], {
    slots: { text: { role: 'text' } }, says: 'show_message {text}', tests: [['show message "Nice shot"', { text: 'Nice shot' }]],
  }),

  // ---------------- score and lives (the game's own, as GameMaker's) ----------------
  block('addScore', 1, ['score += {amount}'], { slots: { amount: NUM }, tests: [['score += 10', { amount: '10' }]] }),
  block('addScore', 2, ['score -= {amount}'], { slots: { amount: NEG }, tests: [['score -= 5', { amount: '-5' }]] }),
  block('addScore', 3, ['score ++'], { args: { amount: 1 }, tests: [['score++', { amount: '1' }]] }),
  block('setScore', 1, ['score = {value}'], { slots: { value: NUM }, tests: [['score = 0', { value: '0' }]] }),
  block('addLives', 1, ['lives += {n}'], { slots: { n: NUM }, tests: [['lives += 1', { n: '1' }]] }),
  block('addLives', 2, ['lives -= {n}'], { slots: { n: NEG }, tests: [['lives -= 1', { n: '-1' }]] }),
  block('setLives', 1, ['lives = {n}'], { slots: { n: NUM }, tests: [['lives = 3', { n: '3' }]] }),

  // ---------------- variables ----------------
  block('addVar', 1, ['{name} += {amount}'], { slots: { name: { role: 'var' }, amount: NUM }, tests: [['ammo += 5', { name: 'ammo', amount: '5' }]] }),
  block('addVar', 2, ['{name} -= {amount}'], { slots: { name: { role: 'var' }, amount: NEG }, tests: [['hp -= 1', { name: 'hp', amount: '-1' }]] }),
  block('addVar', 3, ['{name} ++'], { slots: { name: { role: 'var' } }, args: { amount: 1 }, tests: [['ammo++', { name: 'ammo', amount: '1' }]] }),
  block('addVar', 4, ['{name} --'], { slots: { name: { role: 'var' } }, args: { amount: -1 }, tests: [['ammo--', { name: 'ammo', amount: '-1' }]] }),
  block('setVar', 1, ['{name} = {value}'], { slots: { name: { role: 'var' }, value: NUM }, tests: [['ammo = 10', { name: 'ammo', value: '10' }]] }),
  block('setVarRandom', 1, ['{name} = irandom_range {min} {max}', '{name} = irandom range {min} {max}'], {
    slots: { name: { role: 'var' }, min: NUM, max: NUM }, args: { whole: 'whole' },
    tests: [['ammo = irandom_range 1 6', { name: 'ammo', min: '1', max: '6', whole: 'whole' }]],
  }),
  block('setVarRandom', 2, ['{name} = random_range {min} {max}', '{name} = random range {min} {max}'], {
    slots: { name: { role: 'var' }, min: NUM, max: NUM }, args: { whole: 'any' },
    tests: [['hp = random_range 1 5', { name: 'hp', min: '1', max: '5', whole: 'any' }]],
  }),
  block('clampVar', 1, ['clamp {name} {min} {max}'], {
    slots: { name: { role: 'var' }, min: NUM, max: NUM }, tests: [['clamp hp 0 100', { name: 'hp', min: '0', max: '100' }]],
  }),
  block('setGlobal', 1, ['global {name} = {value}', 'globalvar {name} = {value}'], {
    slots: { name: { role: 'var' }, value: NUM }, tests: [['global gold = 100', { name: 'gold', value: '100' }]],
  }),
  block('addGlobal', 1, ['global {name} += {amount}'], { slots: { name: { role: 'var' }, amount: NUM }, tests: [['global gold += 5', { name: 'gold', amount: '5' }]] }),
  block('addGlobal', 2, ['global {name} -= {amount}'], { slots: { name: { role: 'var' }, amount: NEG }, tests: [['global gold -= 2', { name: 'gold', amount: '-2' }]] }),

  // ---------------- moving ----------------
  block('moveBy', 1, ['x += {dx}'], { slots: { dx: NUM }, args: { dy: 0 }, tests: [['x += 4', { dx: '4' }]] }),
  block('moveBy', 2, ['y += {dy}'], { slots: { dy: NUM }, args: { dx: 0 }, tests: [['y += 3', { dy: '3' }]] }),
  block('moveBy', 3, ['x -= {dx}'], { slots: { dx: NEG }, args: { dy: 0 }, tests: [['x -= 4', { dx: '-4' }]] }),
  block('moveBy', 4, ['y -= {dy}'], { slots: { dy: NEG }, args: { dx: 0 }, tests: [['y -= 2', { dy: '-2' }]] }),
  block('jumpTo', 1, ['x = {x} y = {y}'], { slots: { x: NUM, y: NUM }, tests: [['x = 100 y = 200', { x: '100', y: '200' }]] }),
  block('jumpTo', 2, ['x = {x}'], { slots: { x: NUM }, args: { y: 'self.y' }, tests: [['x = 50', { x: '50' }]] }),
  block('jumpTo', 3, ['y = {y}'], { slots: { y: NUM }, args: { x: 'self.x' }, tests: [['y = 80', { y: '80' }]] }),
  block('setSpeed', 1, ['hspeed = {h} vspeed = {v}'], { slots: { h: NUM, v: NUM }, tests: [['hspeed = 2 vspeed = 1', { h: '2', v: '1' }]] }),
  block('setSpeed', 2, ['hspeed = {h}'], { slots: { h: NUM }, args: { v: 'self.vspeed' }, tests: [['hspeed = 3', { h: '3' }]] }),
  block('setSpeed', 3, ['vspeed = {v}'], { slots: { v: NUM }, args: { h: 'self.hspeed' }, tests: [['vspeed = 0', { v: '0' }]] }),
  block('setDirSpeed', 1, ['motion_set {dir} {speed}', 'motion set {dir} {speed}'], {
    slots: { dir: { role: 'degrees' }, speed: NUM }, says: 'motion_set {dir} {speed}', tests: [['motion set 90 4', { dir: '90', speed: '4' }]],
  }),
  block('setDirSpeed', 2, ['direction = {dir}'], { slots: { dir: { role: 'degrees' } }, args: { speed: 'self.speed' }, tests: [['direction = 180', { dir: '180' }]] }),
  block('turnBy', 1, ['direction += {deg}'], { slots: { deg: { role: 'degrees' } }, tests: [['direction += 15', { deg: '15' }]] }),
  block('turnBy', 2, ['direction -= {deg}'], { slots: { deg: { role: 'degrees', map: 'negate' } }, tests: [['direction -= 30', { deg: '-30' }]] }),
  block('moveTowardObject', 1, ['move_towards_point {object}', 'move towards point {object}', 'move (towards|toward) {object}', 'move (towards|toward) {object} speed {speed}'], {
    slots: { object: { role: 'node' }, speed: { role: 'number', default: 2 } },
    tests: [['move towards Rock', { object: 'Rock' }], ['move toward Coin speed 3', { object: 'Coin', speed: '3' }]],
  }),
  block('pointToObject', 1, ['point_direction {object}', 'point direction [(to|at)] {object}', 'direction = point_direction {object}'], {
    slots: { object: { role: 'node' } }, tests: [['point direction Rock', { object: 'Rock' }]],
  }),
  block('gravity', 1, ['gravity = {g}', 'gravity {g}'], { slots: { g: NUM }, tests: [['gravity = 0.5', { g: '0.5' }]] }),
  block('wrapEdges', 1, ['move_wrap', 'move wrap'], { tests: [['move_wrap'], ['move wrap']] }),

  // ---------------- looks ----------------
  block('setAngle', 1, ['image_angle = {deg}', 'image_angle {deg}', 'image angle [=] {deg}'], {
    slots: { deg: { role: 'degrees' } }, says: 'image_angle = {deg}', tests: [['image_angle = 90', { deg: '90' }], ['image angle 45', { deg: '45' }]],
  }),
  block('rotateBy', 1, ['image_angle += {deg}', 'image angle += {deg}'], { slots: { deg: { role: 'degrees' } }, tests: [['image_angle += 5', { deg: '5' }]] }),
  block('rotateBy', 2, ['image_angle -= {deg}', 'image angle -= {deg}'], { slots: { deg: { role: 'degrees', map: 'negate' } }, tests: [['image_angle -= 10', { deg: '-10' }]] }),
  block('setAlpha', 1, ['image_alpha {pct} (%|percent)', 'image alpha {pct} (%|percent)'], { slots: { pct: NUM }, tests: [['image alpha 50%', { pct: '50' }]] }),
  block('setFrame', 1, ['image_index = {index}', 'image_index {index}', 'image index [=] {index}'], { slots: { index: NUM }, tests: [['image_index = 2', { index: '2' }]] }),
  block('setColor', 1, ['image_blend [=] {color}', 'image blend [=] {color}'], { slots: { color: { role: 'color' } }, tests: [['image blend red']] }),
  // (GameMaker's depth is the other way round from a layer: a lower depth is drawn on top)
  block('setLayer', 1, ['depth = {layer}', 'depth {layer}'], { slots: { layer: NEG }, tests: [['depth = 5', { layer: '-5' }]] }),

  // ---------------- alarms (said in seconds) ----------------
  block('setAlarm', 1, ['alarm {n} {seconds}', 'alarm_set {n} {seconds}', 'set alarm {n} [to] {seconds}'], {
    slots: { n: NUM, seconds: { role: 'seconds' } }, says: 'alarm {n} {seconds}',
    tests: [['alarm 0 2', { n: '0', seconds: '2' }], ['alarm_set 1 3 seconds', { n: '1', seconds: '3' }]],
  }),
  block('cancelAlarm', 1, ['alarm {n} off', 'alarm {n} = -1', 'cancel alarm {n}'], { slots: { n: NUM }, tests: [['alarm 2 off', { n: '2' }]] }),

  // ---------------- GameMaker's events ----------------
  event('create', 1, ['create event', 'in the create event', 'on create'], { tests: [['create event score = 0']] }),
  event('step', 1, ['step event', 'every step'], { tests: [['step event x += 1']] }),
  event('stepBegin', 1, ['begin step [event]'], { tests: [['begin step x += 1']] }),
  event('stepEnd', 1, ['end step [event]'], { tests: [['end step x += 1']] }),
  event('destroyed', 1, ['destroy event', 'on destroy'], { tests: [['destroy event score += 10']] }),
  event('alarm', 1, ['alarm {n} event', 'on alarm {n}'], { slots: { n: { role: 'number', to: 'param' } }, tests: [['alarm 0 event instance destroy', '0']] }),
  event('collision', 1, ['collision with {node}', 'collision event {node}', 'on collision with {node}'], {
    slots: { node: { role: 'node', to: 'param' } }, tests: [['collision with Rock instance_destroy', 'Rock']],
  }),
  event('keyPress', 1, ['keyboard_check_pressed {key}', 'keyboard check pressed {key}'], { slots: { key: { role: 'key', to: 'param' } }, tests: [['keyboard check pressed space instance destroy']] }),
  event('keyHold', 1, ['keyboard_check {key}', 'keyboard check {key}'], { slots: { key: { role: 'key', to: 'param' } }, tests: [['keyboard check left x -= 4']] }),
  event('keyRelease', 1, ['keyboard_check_released {key}', 'keyboard check released {key}'], { slots: { key: { role: 'key', to: 'param' } }, tests: [['keyboard check released space score += 1']] }),
  event('draw', 1, ['draw event'], { tests: [['draw event image_angle += 5']] }),
  event('drawGui', 1, ['draw gui [event]', 'draw_gui [event]'], { tests: [['draw gui event score += 1']] }),
  event('roomStart', 1, ['room start [event]'], { tests: [['room start score = 0']] }),
  event('roomEnd', 1, ['room end [event]'], { tests: [['room end game save']] }),
  event('gameStart', 1, ['game start [event]'], { tests: [['game start lives = 3']] }),
  event('offscreen', 1, ['outside room [event]'], { tests: [['outside room instance destroy']] }),
  event('hitEdge', 1, ['intersect boundary [event]'], { tests: [['intersect boundary direction += 180']] }),
  event('animEnd', 1, ['animation end [event]'], { tests: [['animation end instance destroy']] }),
  event('pressSelf', 1, ['left pressed [event]', 'mouse left pressed'], { tests: [['left pressed score += 1']] }),
  event('releaseSelf', 1, ['left released [event]', 'mouse left released'], { tests: [['left released score += 1']] }),
  event('tapScreen', 1, ['global left pressed', 'global left released'], { tests: [['global left pressed audio play sound pop']] }),
];

export const GML_WORDS: VocabPack = {
  id: 'gml',
  name: 'GML words',
  icon: '🎮',
  version: 1,
  what: 'GameMaker’s names for things: instance_destroy, audio play sound, room goto next, score += 10, keyboard check pressed…',
  entries: ENTRIES,
};
