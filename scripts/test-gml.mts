// scripts/test-gml.mts
// ------------------------------------------------------------
// 🎮 Tests for GML lines into blocks (src/gml) and the GML words pack (src/words/packs/gml.ts), without a browser:
//   npx tsx scripts/test-gml.mts
//
//  1. CASES: a line or a script → exactly these blocks, and what stayed code and why (over 200).
//  2. NAMES: obj_bullet / o_bullet / oBullet / "Bullet" → Bullet; snd_hit → hit; rm_level2 → "Level 2"; unknown names
//     stay code.
//  3. CODE OR A SENTENCE: looksLikeCode.
//  4. NEVER DROPPED: random scripts made of the cases' lines -- the blocks plus the code kept cover every statement
//     once and in order (each line's own blocks, runs of kept lines one code block).
//  5. ROUND TRIP: every block's own code (actionToCode) turns back into that block with the same boxes (or, where two
//     blocks write the very same code, one that writes it); an event's whole code (the Code tab) back into its blocks.
//  6. THE SAME MEANING: in the real runtime (runtime.ts's own Game, its page stubbed), a line run as code and its
//     blocks run leave the game the same.
//  7. COMPILES: every script turned wholly into blocks makes an event whose code compiles.
//  8. GML WORDS: checkPack finds nothing wrong; at least 40 entries, each with tests that use its words.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { BLOCKS, BLOCK_MAP, IF_OPENERS, actionToCode, eventToCode } from '../src/blocks.ts';
import type { Action, EventDef, ObjectDef, Project } from '../src/types.ts';
import { gmlToBlocks, looksLikeCode, templateBlocks } from '../src/gml/index.ts';
import { checkPack } from '../src/words/index.ts';
import { GML_WORDS } from '../src/words/packs/gml.ts';
import { parsePhrase, type PNode } from '../src/words/grammar.ts';

let passed = 0;
const failures: string[] = [];
const counts: Record<string, number> = {};
function test(group: string, name: string, fn: () => void) {
  counts[group] = (counts[group] ?? 0) + 1;
  try { fn(); passed++; } catch (err) { failures.push(`✖ [${group}] ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// The test project: nodes Bullet, Rock, Ship (hp, ammo), Big_Rock; sounds hit, pop; rooms "Level 2", Menu;
// 🌐 level, gold; placed copies Ship1 and Rock1. Scripts are for Ship.
// ------------------------------------------------------------
const sprite = (emoji: string) => ({ shape: 'emoji' as const, emoji, color: '#fff', w: 40, h: 40 });
function project(): Project {
  return {
    format: 'pocketforge', version: 1, name: `gml test ${Math.random()}`,
    settings: { width: 800, height: 600, background: '#000000', silentSound: false },
    objects: [
      { id: 'o-bullet', name: 'Bullet', sprite: sprite('•'), events: [] },
      { id: 'o-rock', name: 'Rock', sprite: sprite('🪨'), events: [] },
      { id: 'o-ship', name: 'Ship', sprite: sprite('🚀'), events: [], vars: [{ name: 'hp', value: 3 }, { name: 'ammo', value: 10 }] },
      { id: 'o-big', name: 'Big_Rock', sprite: sprite('🪨'), events: [] },
    ],
    rooms: [
      { id: 'r-l2', name: 'Level 2', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }, { id: 'c2', objectId: 'o-rock', name: 'Rock1', x: 300, y: 100 }] },
      { id: 'r-menu', name: 'Menu', scene: [] },
    ],
    assets: [{ id: 'a-hit', name: 'hit', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' }, { id: 'a-pop', name: 'pop', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' }],
    globals: [{ name: 'level', value: 1 }, { name: 'gold', value: 5 }],
  } as unknown as Project;
}
const P = project();

// ============================================================
// 1. CASES
// ============================================================
/** A block and the boxes it must have (as text), or a code block's exact code. */
type Want = string | [string, Record<string, string>?];
interface Case { code: string; make: Want[]; why?: (string | RegExp)[]; problem?: RegExp; node?: string | null }
const c = (code: string, make: Want[], why?: (string | RegExp)[]): Case => ({ code, make, why });
const kept = (code: string, why: string | RegExp, text = code.trim()): Case => ({ code, make: [text], why: [why] });

const CASES: Case[] = [
  // ---------------- its own variables (Ship has hp and ammo) ----------------
  c('hp -= 1', [['addVar', { name: 'hp', of: '', amount: '-1' }]]),
  c('hp += 2', [['addVar', { name: 'hp', amount: '2' }]]),
  c('hp = 10', [['setVar', { name: 'hp', of: '', value: '10' }]]),
  c('hp = 10;', [['setVar', { name: 'hp', value: '10' }]]),
  c('hp++', [['addVar', { name: 'hp', amount: '1' }]]),
  c('hp--', [['addVar', { name: 'hp', amount: '-1' }]]),
  c('++hp', [['addVar', { name: 'hp', amount: '1' }]]),
  c('--ammo;', [['addVar', { name: 'ammo', amount: '-1' }]]),
  c('hp *= 2', [['setVar', { name: 'hp', value: 'hp * 2' }]]),
  c('hp /= 4', [['setVar', { name: 'hp', value: 'hp / 4' }]]),
  c('hp %= 3', [['setVar', { name: 'hp', value: 'hp % 3' }]]),
  c('hp *= a + b', [['setVar', { name: 'hp', value: 'hp * (a + b)' }]]),
  c('hp -= other.damage', [['addVar', { name: 'hp', amount: '-other.damage' }]]),
  c('hp -= a + b', [['addVar', { name: 'hp', amount: '-(a + b)' }]]),
  c('hp -= -2', [['addVar', { name: 'hp', amount: '2' }]]),
  c('hp += -2', [['addVar', { name: 'hp', amount: '-2' }]]),
  c('hp -= f(x)', [], undefined),
  c('hp = hp + 1', [['setVar', { name: 'hp', value: 'hp + 1' }]]),
  c('shield = 5', [['setVar', { name: 'shield', of: '', value: '5' }]]),
  c('self.hp = 3', [['setVar', { name: 'hp', value: '3' }]]),
  c('self.vars.hp -= 1', [['addVar', { name: 'hp', amount: '-1' }]]),
  c('self.vars["ammo"] = 0', [['setVar', { name: 'ammo', value: '0' }]]),
  c('self.vars["ammo"] += 5', [['addVar', { name: 'ammo', amount: '5' }]]),
  c('hp = irandom_range(1, 6)', [['setVarRandom', { name: 'hp', min: '1', max: '6', whole: 'whole' }]]),
  c('hp = random_range(0.5, 2)', [['setVarRandom', { name: 'hp', min: '0.5', max: '2', whole: 'any' }]]),
  c('ammo = irandom(9)', [['setVarRandom', { name: 'ammo', min: '0', max: '9', whole: 'whole' }]]),
  c('ammo = random(10)', [['setVarRandom', { name: 'ammo', min: '0', max: '10', whole: 'any' }]]),
  c('hp = clamp(hp, 0, 100)', [['clampVar', { name: 'hp', min: '0', max: '100' }]]),
  c('hp = clamp(hp + 5, 0, 100)', [['setVar', { name: 'hp', value: 'clamp(hp + 5, 0, 100)' }]]),
  c('hp = max(hp - 1, 0)', [['setVar', { name: 'hp', value: 'max(hp - 1, 0)' }]]),
  c('flag = !flag', [['setVar', { name: 'flag', value: '!flag' }]]),
  c('name = "Bob"', [['setVar', { name: 'name', value: '"Bob"' }]]),
  c("label = 'hi'", [['setVar', { name: 'label', value: "'hi'" }]]),
  c('hp := 5', [['setVar', { name: 'hp', value: '5' }]]),
  c('n = a mod 3', [['setVar', { name: 'n', value: 'a % 3' }]]),
  c('n = a div 2', [['setVar', { name: 'n', value: 'Math.trunc(a / 2)' }]]),
  c('n = (a + b) div 2', [['setVar', { name: 'n', value: 'Math.trunc((a + b) / 2)' }]]),
  c('ok = a and b', [['setVar', { name: 'ok', value: 'a && b' }]]),
  c('ok = a or not b', [['setVar', { name: 'ok', value: 'a || !b' }]]),
  c('ok = a <> b', [['setVar', { name: 'ok', value: 'a != b' }]]),
  c('ok = a xor b', [['setVar', { name: 'ok', value: '!(a) !== !(b)' }]]),
  c('col = $FF', [['setVar', { name: 'col', value: '0xFF' }]]),
  c('col = 0xFF', [['setVar', { name: 'col', value: '0xFF' }]]),
  c(String.raw`path = @"C:\data"`, [['setVar', { name: 'path', value: String.raw`"C:\\data"` }]]),
  c('r = sin(a) + arctan2(dy, dx)', [['setVar', { name: 'r', value: 'Math.sin(a) + Math.atan2(dy, dx)' }]]),
  c('d = degtorad(90)', [['setVar', { name: 'd', value: '(90) * Math.PI / 180' }]]),
  c('t = pi * 2', [['setVar', { name: 't', value: 'Math.PI * 2' }]]),
  c('t = noone', [['setVar', { name: 't', value: 'null' }]]),
  c('s = string(hp) + "!"', [['setVar', { name: 's', value: 'string(hp) + "!"' }]]),
  c('n = choose(1, 2, 3)', [['setVar', { name: 'n', value: 'choose(1, 2, 3)' }]]),
  c('n = a ? b : c', [['setVar', { name: 'n', value: 'a ? b : c' }]]),
  c('list = [1, 2, 3]', [['setVar', { name: 'list', value: '[1, 2, 3]' }]]),
  c('first = list[0]', [['setVar', { name: 'first', value: 'list[0]' }]]),
  c('t = room_speed * 2', [['setVar', { name: 't', value: '60 * 2' }]]),
  c('t = game_get_speed(gamespeed_fps)', [['setVar', { name: 't', value: '60' }]]),

  // ---------------- 🌐 the game's variables ----------------
  c('global.level = 2', [['setGlobal', { name: 'level', value: '2' }]]),
  c('global.level += 1', [['addGlobal', { name: 'level', amount: '1' }]]),
  c('global.level -= 1', [['addGlobal', { name: 'level', amount: '-1' }]]),
  c('global.level++', [['addGlobal', { name: 'level', amount: '1' }]]),
  c('global.gold *= 2', [['setGlobal', { name: 'gold', value: 'global.gold * 2' }]]),
  c('global.score = 0', [['setGlobal', { name: 'score', value: '0' }]]),
  c('level = 3', [['setGlobal', { name: 'level', value: '3' }]]),
  c('level += 1', [['addGlobal', { name: 'level', amount: '1' }]]),
  c('gold -= 2', [['addGlobal', { name: 'gold', amount: '-2' }]]),
  c('game.vars.level = 1', [['setGlobal', { name: 'level', value: '1' }]]),
  c('game.vars["gold"] += 10', [['addGlobal', { name: 'gold', amount: '10' }]]),
  { code: 'hp -= 1', make: [['addVar', { name: 'hp', amount: '-1' }]], node: null },
  { code: 'level += 2', make: [['addGlobal', { name: 'level', amount: '2' }]], node: null },

  // ---------------- score, lives, health (the game's own) ----------------
  c('score += 10', [['addScore', { amount: '10' }]]),
  c('score -= 5', [['addScore', { amount: '-5' }]]),
  c('score = 0', [['setScore', { value: '0' }]]),
  c('score++', [['addScore', { amount: '1' }]]),
  c('score *= 2', [['setScore', { value: 'game.score * 2' }]]),
  c('score = score + bonus', [['setScore', { value: 'game.score + bonus' }]]),
  c('lives -= 1', [['addLives', { n: '-1' }]]),
  c('lives = 3', [['setLives', { n: '3' }]]),
  c('lives++', [['addLives', { n: '1' }]]),
  c('health -= 10', [['addHealth', { n: '-10' }]]),
  c('health = 100', [['setHealth', { n: '100' }]]),

  // ---------------- a copy's own values ----------------
  c('x += 4', [['moveBy', { dx: '4', dy: '0' }]]),
  c('y -= 2', [['moveBy', { dx: '0', dy: '-2' }]]),
  c('x = 100', [['jumpTo', { x: '100', y: 'self.y' }]]),
  c('y = mouse_y', [['jumpTo', { x: 'self.x', y: 'game.pointer.y' }]]),
  c('x *= 2', [['jumpTo', { x: 'self.x * 2', y: 'self.y' }]]),
  c('x++', [['moveBy', { dx: '1', dy: '0' }]]),
  c('x = xprevious', [['jumpTo', { x: 'xprevious' }]]),
  c('x = lerp(x, mouse_x, 0.1)', [['jumpTo', { x: 'lerp(x, game.pointer.x, 0.1)' }]]),
  c('self.x += 4', [['moveBy', { dx: '4', dy: '0' }]]),
  c('hspeed = 3', [['setSpeed', { h: '3', v: 'self.vspeed' }]]),
  c('vspeed = -8', [['setSpeed', { h: 'self.hspeed', v: '-8' }]]),
  c('vspeed += grav', [['setSpeed', { h: 'self.hspeed', v: 'self.vspeed + grav' }]]),
  c('hspeed *= 0.9', [['setSpeed', { h: 'self.hspeed * 0.9' }]]),
  c('speed = 0', [['setDirSpeed', { dir: 'self.direction', speed: '0' }]]),
  c('speed += 1', [['setDirSpeed', { dir: 'self.direction', speed: 'self.speed + 1' }]]),
  c('direction = 90', [['setDirSpeed', { dir: '90', speed: 'self.speed' }]]),
  c('direction += 5', [['turnBy', { deg: '5' }]]),
  c('direction -= 5', [['turnBy', { deg: '-5' }]]),
  c('direction = point_direction(x, y, mouse_x, mouse_y)', [['setDirSpeed', { dir: 'point_direction(x, y, game.pointer.x, game.pointer.y)', speed: 'self.speed' }]]),
  c('image_angle = 90', [['setAngle', { deg: '90' }]]),
  c('image_angle += 3', [['rotateBy', { deg: '3' }]]),
  c('image_angle -= 3', [['rotateBy', { deg: '-3' }]]),
  c('image_angle = direction', [['setAngle', { deg: 'direction' }]]),
  c('image_angle = other.image_angle', [['setAngle', { deg: 'other.angle' }]]),
  c('gravity = 0.5', [['gravity', { g: '0.5' }]]),
  c('gravity += 0.1', [['gravity', { g: 'self.gravity + 0.1' }]]),
  c('image_alpha = 0.5', [['setAlpha', { pct: '50' }]]),
  c('image_alpha = 1', [['setAlpha', { pct: '100' }]]),
  c('image_alpha = .25', [['setAlpha', { pct: '25' }]]),
  kept('image_alpha -= 0.01', /image_alpha set by a sum/),
  kept('image_alpha = 0.125', /whole %/),
  c('image_speed = 0', [['animSpeed', { fps: '0' }]]),
  kept('image_speed = 1', /image_speed stays code/),
  kept('image_index = 0', /image_index alone stays code/),
  kept('image_xscale = -1', /image_xscale isn’t in PocketForge yet/),
  kept('depth = -10', /depth isn’t in PocketForge yet/),
  kept('visible = false', /no block sets visible/),
  kept('id = 3', /no block sets id/),
  kept('mouse_x = 3', /can’t be set/),
  kept('Rock = 3', /is a node/),
  kept('dt = 3', /dt can’t be set/),

  // ---------------- two in a row that one block does ----------------
  c('x = 10; y = 20', [['jumpTo', { x: '10', y: '20' }]]),
  c('x = 10\ny = 20', [['jumpTo', { x: '10', y: '20' }]]),
  c('x += 1; y += 2', [['moveBy', { dx: '1', dy: '2' }]]),
  c('x += 1; y -= 2', [['moveBy', { dx: '1', dy: '-2' }]]),
  c('x++; y--', [['moveBy', { dx: '1', dy: '-1' }]]),
  c('hspeed = 2; vspeed = 0', [['setSpeed', { h: '2', v: '0' }]]),
  c('direction = 45; speed = 3', [['setDirSpeed', { dir: '45', speed: '3' }]]),
  c('image_speed = 0; image_index = 3', [['setFrame', { index: '3' }]]),
  c('y = 20; x = 10', [['jumpTo', { x: 'self.x', y: '20' }], ['jumpTo', { x: '10', y: 'self.y' }]]),
  c('x = 1; y += 2', [['jumpTo', { x: '1' }], ['moveBy', { dx: '0', dy: '2' }]]),
  c('x = 10\n\n// gap\n\ny = 20', [['jumpTo', { x: '10' }], '// gap', ['jumpTo', { y: '20' }]], [/a comment on its own/]),
  c('speed = 0; hspeed = 0', [['setDirSpeed', { speed: '0' }], ['setSpeed', { h: '0' }]]),

  // ---------------- alarms (GameMaker's steps, 60 a second; PocketForge's seconds) ----------------
  c('alarm[0] = 30', [['setAlarm', { n: '0', seconds: '0.5' }]]),
  c('alarm[1] = room_speed', [['setAlarm', { n: '1', seconds: '1' }]]),
  c('alarm[2] = room_speed * 3', [['setAlarm', { n: '2', seconds: '3' }]]),
  c('alarm[0] = 20', [['setAlarm', { n: '0', seconds: '20 / 60' }]]),
  c('alarm[3] = -1', [['cancelAlarm', { n: '3' }]]),
  c('alarm[3] = 0', [['cancelAlarm', { n: '3' }]]),
  c('alarm[0] = irandom_range(30, 90)', [['setAlarm', { n: '0', seconds: 'irandom_range(30, 90) / 60' }]]),
  c('alarm[0] = room_speed * random_range(1, 2)', [['setAlarm', { n: '0', seconds: '60 * random_range(1, 2) / 60' }]]),
  c('alarm[4] = choose(30, 60)', [['setAlarm', { n: '4', seconds: 'choose(30, 60) / 60' }]]),
  c('alarm_set(2, 45)', [['setAlarm', { n: '2', seconds: '0.75' }]]),
  kept('alarm[0] = cooldown', /could be 0 or less/),
  kept('alarm[0] += 5', /changing an alarm by a sum/),
  kept('alarm[10] = 5', /an alarm is 0 to 9/),
  kept('alarm[i] = 5', /an alarm is 0 to 9/),

  // ---------------- calls ----------------
  c('instance_destroy()', [['destroySelf']]),
  c('instance_destroy();', [['destroySelf']]),
  c('instance_destroy(self)', [['destroySelf']]),
  c('instance_destroy(id)', [['destroySelf']]),
  c('instance_destroy(other)', [['destroyOther']]),
  kept('instance_destroy(obj_rock)', /destroying other copies has no block/),
  c('instance_create_layer(x, y, "Instances", obj_bullet)', [['spawn', { object: 'Bullet', x: 'x', y: 'y' }]]),
  c('instance_create_layer(x + 16, y - 8, "Bullets", oBullet);', [['spawn', { object: 'Bullet', x: 'x + 16', y: 'y - 8' }]]),
  c('instance_create_depth(x, y, -100, obj_big_rock)', [['spawn', { object: 'Big_Rock' }]]),
  c('instance_create_layer(mouse_x, mouse_y, layer, o_rock)', [['spawn', { object: 'Rock', x: 'game.pointer.x', y: 'game.pointer.y' }]]),
  c('instance_create(x, y, obj_rock)', [['spawn', { object: 'Rock' }]]),
  c('instance_create_layer(x, y, "Instances", "Rock")', [['spawn', { object: 'Rock' }]]),
  kept('instance_create_layer(x, y, "Instances", obj_enemy)', /no node obj_enemy/),
  kept('instance_create_layer(x, y, get_layer(), obj_rock)', /has to be plain/),
  kept('instance_create_layer(x, y, obj_rock)', /takes 4/),
  kept('instance_create_layer(x, y, "I", hp)', /hp is a variable/),
  c('audio_play_sound(snd_hit, 1, false)', [['playSound', { sound: 'hit', volume: '100', pitch: '1', loop: '' }]]),
  c('audio_play_sound(snd_pop, 10, true)', [['playSound', { sound: 'pop', loop: 'loop' }]]),
  c('audio_play_sound(sndHit, 0, 0, 0.5)', [['playSound', { sound: 'hit', volume: '50', loop: '' }]]),
  c('audio_play_sound(snd_hit, 1, false, 1, 0, 1.5)', [['playSound', { sound: 'hit', volume: '100', pitch: '1.5' }]]),
  kept('audio_play_sound(snd_hit, 1, looping)', /loop has to be true or false/),
  kept('audio_play_sound(snd_boom, 1, false)', /no sound snd_boom/),
  kept('audio_play_sound(snd_hit, 1, false, vol)', /gain/),
  kept('audio_play_sound(snd_hit, 1, false, 1, 0.5)', /offset/),
  c('audio_stop_sound(snd_pop)', [['stopSound', { sound: 'pop' }]]),
  c('audio_stop_all()', [['stopSound', { sound: '' }]]),
  c('room_goto(rm_menu)', [['gotoRoom', { room: 'Menu', how: '' }]]),
  c('room_goto(rm_level2)', [['gotoRoom', { room: 'Level 2' }]]),
  c('room_goto(rmLevel2)', [['gotoRoom', { room: 'Level 2' }]]),
  kept('room_goto(rm_boss)', /no room rm_boss/),
  c('room_goto_next()', [['nextRoom', { how: '' }]]),
  c('room_restart()', [['restartRoom', { how: '' }]]),
  c('game_restart()', [['restart']]),
  kept('room_goto_previous()', /room_goto_previous isn’t a function PocketForge knows/),
  kept('game_end()', /game_end isn’t a function/),
  c('show_message("Well done!")', [['message', { text: 'Well done!', seconds: '1.5' }]]),
  kept('show_message("Score: " + string(score))', /show_message of anything but/),
  kept('show_message("{hp} left")', /show_message of anything but/),
  c('motion_set(270, 5)', [['setDirSpeed', { dir: '270', speed: '5' }]]),
  c('move_towards_point(obj_rock.x, obj_rock.y, 3)', [['setDirSpeed', { dir: 'point_direction(self.x, self.y, Rock.x, Rock.y)', speed: '3' }]]),
  c('move_towards_point(mouse_x, mouse_y, 4)', [['setDirSpeed', { dir: 'point_direction(self.x, self.y, game.pointer.x, game.pointer.y)', speed: '4' }]]),
  kept('show_debug_message("hi")', /show_debug_message has no block/),
  kept('draw_text(x, y, "hi")', /draw_text isn’t a function PocketForge knows/),
  kept('ds_list_add(list, 1)', /ds_ lists, maps and grids/),
  kept('scr_shoot()', /scr_shoot isn’t a function/),
  kept('keyboard_check(vk_space);', /keyboard_check has no block/),
  kept('a + b;', /does nothing by itself/),

  // ---------------- the thing touched, a copy by its ID, every copy of a node ----------------
  c('other.hp -= 1', [['addVar', { name: 'hp', of: 'other', amount: '-1' }]]),
  c('other.hp = 0', [['setVar', { name: 'hp', of: 'other', value: '0' }]]),
  kept('other.hp += "x"', /adding words/),
  kept('other.hp *= 2', /stays code/),
  kept('other.x = 5', /blocks set only a variable of the thing touched/),
  kept('other.image_xscale = 2', /image_xscale isn’t in PocketForge yet/),
  c('Ship1.hp = 10', [['setVar', { name: 'hp', of: 'Ship1', value: '10' }]]),
  c('Ship1.hp -= 1', [['addVar', { name: 'hp', of: 'Ship1', amount: '-1' }]]),
  c('obj_rock.hp = 0', [['setVarOf', { object: 'Rock', name: 'hp', value: '0' }]]),
  c('Rock.hp = 3', [['setVarOf', { object: 'Rock', name: 'hp', value: '3' }]]),
  kept('obj_rock.hp -= 1', /by a sum stays code/),
  kept('obj_rock.speed = 0', /blocks set only a variable of another node/),
  kept('obj_enemy.hp = 0', /no node obj_enemy/),
  c('with (other) instance_destroy()', [['destroyOther']]),
  c('with (other) { instance_destroy(); }', [['destroyOther']]),
  kept('with (obj_rock) instance_destroy()', /with blocks aren’t turned into blocks/),
  kept('with (other) hp -= 1', /with blocks/),

  // ---------------- if / else / exit ----------------
  c('if (hp <= 0) instance_destroy()', [['ifThen', { what: 'hp', op: '<=', value: '0' }], ['destroySelf'], ['endIf']]),
  c('if hp <= 0 instance_destroy()', [['ifThen', { what: 'hp', op: '<=', value: '0' }], ['destroySelf'], ['endIf']]),
  c('if hp <= 0 then instance_destroy()', [['ifThen', { what: 'hp', op: '<=', value: '0' }], ['destroySelf'], ['endIf']]),
  c('if (hp <= 0) { instance_destroy(); }', [['ifThen', { what: 'hp' }], ['destroySelf'], ['endIf']]),
  c('if (hp > 0) { hp -= 1 } else { instance_destroy() }', [['ifThen', { what: 'hp', op: '>', value: '0' }], ['addVar', { amount: '-1' }], ['elseThen'], ['destroySelf'], ['endIf']]),
  c('if (x < 0) x = 0 else if (x > 100) x = 100', [['ifThen', { what: 'x', op: '<', value: '0' }], ['jumpTo', { x: '0' }], ['elseThen'], ['ifThen', { what: 'x', op: '>', value: '100' }], ['jumpTo', { x: '100' }], ['endIf'], ['endIf']]),
  c('if (a) {\n  x = 1\n} else if (b) {\n  x = 2\n} else {\n  x = 3\n}', [['ifThen', { what: '!!a' }], ['jumpTo', { x: '1' }], ['elseThen'], ['ifThen', { what: '!!b' }], ['jumpTo', { x: '2' }], ['elseThen'], ['jumpTo', { x: '3' }], ['endIf'], ['endIf']]),
  c('if (score >= 100) room_goto_next()', [['ifThen', { what: 'game.score', op: '>=', value: '100' }], ['nextRoom'], ['endIf']]),
  c('if (lives == 0) game_restart()', [['ifThen', { what: 'game.lives', op: '==', value: '0' }], ['restart'], ['endIf']]),
  c('if (hp = 0) instance_destroy()', [['ifThen', { what: 'hp', op: '==', value: '0' }], ['destroySelf'], ['endIf']]),
  c('if (hp <> 0) x += 1', [['ifThen', { what: 'hp', op: '!=', value: '0' }], ['moveBy', { dx: '1' }], ['endIf']]),
  c('if (keyboard_check(vk_left)) x -= 4', [['ifThen', { what: 'keyboard_check(vk_left)', op: '==', value: 'true' }], ['moveBy', { dx: '-4', dy: '0' }], ['endIf']]),
  c('if (keyboard_check_pressed(vk_space) && ammo > 0) {\n  instance_create_layer(x, y, "I", obj_bullet);\n  ammo -= 1\n}', [['ifThen', { what: 'keyboard_check_pressed(vk_space) && ammo > 0', op: '==', value: 'true' }], ['spawn', { object: 'Bullet' }], ['addVar', { name: 'ammo', amount: '-1' }], ['endIf']]),
  c('if (keyboard_check_pressed(ord("Z"))) audio_play_sound(snd_hit, 1, false)', [['ifThen', { what: 'keyboard_check_pressed(ord("Z"))' }], ['playSound', { sound: 'hit' }], ['endIf']]),
  c('if (a and b) x = 1', [['ifThen', { what: '!!(a && b)', op: '==', value: 'true' }], ['jumpTo'], ['endIf']]),
  c('if (hp > 0 and ammo > 0) x = 1', [['ifThen', { what: 'hp > 0 && ammo > 0', op: '==', value: 'true' }], ['jumpTo'], ['endIf']]),
  c('if (target) x = 1', [['ifThen', { what: '!!target' }], ['jumpTo'], ['endIf']]),
  c('if (!place_meeting(x, y + 1, obj_rock)) vspeed += 0.5', [['ifThen', { what: '!place_meeting(x, y + 1, Rock)', op: '==', value: 'true' }], ['setSpeed', { v: 'self.vspeed + 0.5' }], ['endIf']]),
  c('if (a === b) x = 1', [['ifThen', { what: 'a === b', op: '==', value: 'true' }], ['jumpTo'], ['endIf']]),
  c('if ((hp)) x = 1', [['ifThen', { what: '!!hp' }], ['jumpTo'], ['endIf']]),
  c('if (room == rm_menu) x = 0', [['ifThen', { what: 'game.room', op: '==', value: '"Menu"' }], ['jumpTo'], ['endIf']]),
  c('if (point_distance(x, y, obj_rock.x, obj_rock.y) < 64) instance_destroy()', [['ifThen', { what: 'point_distance(x, y, Rock.x, Rock.y)', op: '<', value: '64' }], ['destroySelf'], ['endIf']]),
  c('if (hp <= 0) {}', [['ifThen'], ['endIf']]),
  c('if (hp <= 0);', [['ifThen'], ['endIf']]),
  c('if (instance_exists(obj_bullet)) exit', [['ifCode', { condition: '!instance_exists(Bullet)' }]]),
  c('if (hp > 0) exit;', [['ifCode', { condition: '!(hp > 0)' }]]),
  c('if (!alive) exit', [['ifCode', { condition: 'alive' }]]),
  c('if (state == "dead") exit', [['ifCode', { condition: 'state != "dead"' }]]),
  c('if (hp <= 0) { exit; }', [['ifCode', { condition: '!(hp <= 0)' }]]),
  c('if (hp <= 0) { instance_destroy(); exit }', [['ifThen'], ['destroySelf'], ['ifCode', { condition: 'false' }], ['endIf']]),
  c('exit', [['ifCode', { condition: 'false' }]]),
  c('exit;', [['ifCode', { condition: 'false' }]]),
  c('return;', [['ifCode', { condition: 'false' }]]),
  kept('return 5', /return with a value/),
  kept('if (foo(3) > 1) x = 1', /foo isn’t a function/),
  c('if (hp > 0) with (obj_rock) speed = 0', [['ifThen'], 'with (obj_rock) speed = 0', ['endIf']], [/with blocks/]),
  c('if (x > 3) {\n    with (obj_rock) {\n        speed = 0\n    }\n}', [['ifThen'], 'with (obj_rock) {\n    speed = 0\n}', ['endIf']], [/with blocks/]),

  // ---------------- what stays code ----------------
  kept('with (obj_rock) { hp -= 1 }', /with blocks/),
  kept('for (var i = 0; i < 3; i++) x += 1', /for loops/),
  kept('while (x < 10) x += 1', /while loops/),
  kept('do { x += 1 } until (x > 10)', /do … until/),
  kept('repeat (3) instance_create_layer(x, y, "I", obj_rock)', /repeat loops/),
  kept('switch (state) { case 0: x = 1; break; }', /switch/),
  kept('function shoot() { x = 1 }', /functions and scripts/),
  kept('data = { a: 1 }', /structs/),
  kept('list[| 0] = 5', /accessors/),
  kept('x = list[| 0]', /accessors/),
  kept('m[? "k"] = 1', /accessors/),
  kept('arr[0] = 5', /array’s item/),
  kept('x = grid[3, 4]', /a\[i, j\]/),
  kept('enum Colors { Red, Blue }', /enums/),
  kept('try { x = 1 } catch (e) { }', /try/),
  kept('throw "oops"', /throw/),
  kept('x = new Foo()', /new stays code/),
  kept('#macro SPEED 5', /#macro lines/),
  kept('break', /break stays code/),
  kept('x = $"Score {score}"', /template strings/),
  kept('f = function() { return 1 }', /functions stay code/),
  kept('cb = (a) => a + 1', /arrow functions/),
  kept('x = y = 3', /an = inside a sum/),
  kept('x = flags & 4 == 4', /& \| \^ beside a comparison/),
  kept('ok = a ^^ b && c', /xor beside/),
  kept('image_blend = c_red', /image_blend isn’t/),
  kept('x = sprite_width', /sprite_width isn’t/),
  kept('x = room_first', /room_first isn’t/),
  kept('x = current_time', /current_time isn’t/),
  kept('k = vk_f1', /the key vk_f1/),
  kept('col = c_red', /colours/),
  kept('x = alarm[0]', /reading alarm/),
  kept('x = obj_enemy.x', /no node obj_enemy/),
  kept('s = id', /id stays code/),
  kept('self.state = "run"', /the copy’s own/),
  kept('n = obj_rock()', /obj_rock is a node, not a function/),
  kept('t = audio_play_sound(snd_hit, 1, false)', /a block of its own/),
  kept('n = x.y.z.w = 2', /an = inside a sum/),

  // ---------------- var: it and the lines that use it stay code together ----------------
  kept('var d = 5;', /var lines stay code/),
  kept('const k = 2', /const lines stay code/),
  kept('globalvar g;', /globalvar lines stay code/),
  kept('var d = point_distance(x, y, mouse_x, mouse_y);\nif (d < 100) speed = 2;', /a var and the lines that use it/),
  c('var spd = 4;\nx += spd;\ny += 1', ['var spd = 4;\nx += spd;', ['moveBy', { dx: '0', dy: '1' }]], [/a var and the lines/]),
  kept('var a = 1, b = 2;\nx += a;\ny += b', /a var and the lines/),
  kept('var t = 1;\nscore += 1;\nx = t', /a var and the lines/),
  kept('let n = 3;\nhp -= n', /a var and the lines/),
  c('if (a > 1) { var t = 2; x = t }\ny = 3', [['ifThen'], 'var t = 2; x = t', ['endIf'], ['jumpTo', { y: '3' }]], [/a var and the lines/]),
  kept('if (a > 1) { var t = 2 }\nx = t', /a var and the lines/),
  c('hp = 3;\nvar hp = 5;\nhp -= 1', [['setVar', { name: 'hp', value: '3' }], 'var hp = 5;\nhp -= 1'], [/a var and the lines/]),

  // ---------------- comments ----------------
  c('// move right\nx += 4', [['moveBy', { dx: '4' }]]),
  c('x += 4 // right', [['moveBy', { dx: '4' }]]),
  c('x += 4 /* right */;', [['moveBy', { dx: '4' }]]),
  c('// just a note', ['// just a note'], [/a comment on its own/]),
  c('/* a\n   b */', ['/* a\n   b */'], [/a comment on its own/]),
  c('// note\n\nx += 1', ['// note', ['moveBy', { dx: '1' }]], [/a comment on its own/]),
  c('x += 1\n\n// the end', [['moveBy'], '// the end'], [/a comment on its own/]),
  c('with (obj_rock) speed = 0 // stop them', ['with (obj_rock) speed = 0 // stop them'], [/with blocks/]),
  c('// stop them\nwith (obj_rock) speed = 0', ['// stop them\nwith (obj_rock) speed = 0'], [/with blocks/]),
  c('#region Moving\nx += 1\n#endregion', [['moveBy', { dx: '1' }]]),
  c('with (a) b = 1\n// between\nwith (c) d = 2', ['with (a) b = 1\n// between\nwith (c) d = 2'], [/with blocks/, /with blocks/]),
  c('instance_create_layer(x, y, // where\n    "Instances", obj_bullet);', [['spawn', { object: 'Bullet', x: 'x', y: 'y' }]]),
  c('x += 1 // one\n// two\ny += 2', [['moveBy', { dx: '1', dy: '2' }]]),

  // ---------------- lines of plain words (Say it's) ----------------
  c('add 10 to the score', ['add 10 to the score'], [/not code \(Say it can read it\)/]),
  c('hp -= 1\nwhen tapped play pop\nscore += 1', [['addVar'], 'when tapped play pop', ['addScore']], [/not code/]),
  c('if (hp < 1)\n  make it red', [['ifThen'], 'make it red', ['endIf']], [/not code/]),
  c('make the ship red', ['make the ship red'], [/not code/]),
  c('with (obj_rock) {\n  make it red\n}', ['with (obj_rock) {\n  make it red\n}'], [/with blocks/]),
  c('play pop // loud', ['play pop'], [/not code/]),
  c('with (a) b = 1\nplay pop\nwith (c) d = 2', ['with (a) b = 1', 'play pop', 'with (c) d = 2'], [/with/, /not code/, /with/]),

  // ---------------- can't be read at all ----------------
  { code: 'if (x > 3) {', make: ['if (x > 3) {'], why: [/can’t be read/], problem: /never closed/ },
  { code: 'x = (3', make: ['x = (3'], why: [/can’t be read/], problem: /never closed/ },
  { code: 'show_message("hi', make: ['show_message("hi'], why: [/can’t be read/], problem: /string is never closed/ },
  { code: '/* note', make: ['/* note'], why: [/can’t be read/], problem: /comment is never closed/ },
  { code: 'x = 1 }', make: ['x = 1 }'], why: [/can’t be read/], problem: /\} with no \{/ },
  { code: 'x = (3]', make: ['x = (3]'], why: [/can’t be read/], problem: /closed by \]/ },
  { code: 'if (x) @@@\ny = 2', make: ['if (x) @@@\ny = 2'], why: [/can’t be read/], problem: /can’t be read here/ },
  c('x = = 3\ny += 1', ['x = = 3', ['moveBy', { dy: '1' }]], [/it can’t be read/]),

  // ---------------- PocketForge's own code (the very code blocks write) ----------------
  c('self.x += 4;\nself.y += 0;', [['moveBy', { dx: '4', dy: '0' }]]),
  c('self.x = 100;\nself.y = 200;', [['jumpTo', { x: '100', y: '200' }]]),
  c('self.hspeed = 2;\nself.vspeed = 0;', [['setSpeed', { h: '2', v: '0' }]]),
  c('self.direction = 90;\nself.speed = 3;', [['setDirSpeed', { dir: '90', speed: '3' }]]),
  c('self.direction += 15;', [['turnBy', { deg: '15' }]]),
  c('self.angle += 5;', [['rotateBy', { deg: '5' }]]),
  c('self.angle = 45', [['setAngle', { deg: '45' }]]),
  c('self.gravity = 0.4;', [['gravity', { g: '0.4' }]]),
  c('self.keepInside();', [['keepInside']]),
  c('self.destroy();', [['destroySelf']]),
  c('if (other) other.destroy();', [['destroyOther']]),
  c('other.destroy()', [['destroyOther']]),
  c('game.spawn("Bullet", self.x, self.y);', [['spawn', { object: 'Bullet', x: 'self.x', y: 'self.y' }]]),
  c('game.spawn("Rock", random(0, game.width - 40), random(0, game.height - 40));', [['spawnRandom', { object: 'Rock' }]]),
  c('game.score += 10;', [['addScore', { amount: '10' }]]),
  c('game.score = 0;', [['setScore', { value: '0' }]]),
  c('game.lives = 5;', [['setLives', { n: '5' }]]),
  c('game.health += 5;', [['addHealth', { n: '5' }]]),
  c('self.vars["hp"] = 5;', [['setVar', { name: 'hp', of: '', value: '5' }]]),
  c('self.vars["hp"] = (self.vars["hp"] ?? 0) + -1;', [['addVar', { name: 'hp', of: '', amount: '-1' }]]),
  c('game.vars["level"] = 2;', [['setGlobal', { name: 'level', value: '2' }]]),
  c('game.vars["level"] = (game.vars["level"] ?? 0) + 1;', [['addGlobal', { name: 'level', amount: '1' }]]),
  c('game.setVarOn(other, "hp", 5, false);', [['setVar', { name: 'hp', of: 'other', value: '5' }]]),
  c('game.setVarOn(other, "hp", -1, true);', [['addVar', { name: 'hp', of: 'other', amount: '-1' }]]),
  c('game.setVarOf("Rock", "hp", 0);', [['setVarOf', { object: 'Rock', name: 'hp', value: '0' }]]),
  c('game.playSound("pop", 100 / 100, 1);', [['playSound', { sound: 'pop', volume: '100', pitch: '1', loop: '' }]]),
  c('game.loopSound("hit", 50 / 100, 1);', [['playSound', { sound: 'hit', volume: '50', loop: 'loop' }]]),
  c('game.playSound("pop")', [['playSound', { sound: 'pop', volume: '100', pitch: '1', loop: '' }]]),
  c("game.playSound('hit', 0.5)", [['playSound', { sound: 'hit', volume: '50' }]]),
  c('game.stopSound();', [['stopSound', { sound: '' }]]),
  c("game.gotoRoom('Level 2')", [['gotoRoom', { room: 'Level 2', how: '' }]]),
  c('game.gotoRoom("Menu", "fade");', [['gotoRoom', { room: 'Menu', how: 'fade' }]]),
  c('game.nextRoom();', [['nextRoom', { how: '' }]]),
  c('game.restartRoom();', [['restartRoom']]),
  c('game.restart();', [['restart']]),
  c('game.message(`Nice!`, 1.5);', [['message', { text: 'Nice!', seconds: '1.5' }]]),
  c('game.message(`Score: ${Math.floor(game.score)}`, 2);', [['message', { text: 'Score: {score}', seconds: '2' }]]),
  c("game.message('Nice!')", [['message', { text: 'Nice!', seconds: '1.5' }]]),
  c('game.gameOver("Game Over");', [['gameOver', { text: 'Game Over' }]]),
  c('game.gameOver()', [['gameOver', { text: 'Game Over' }]]),
  c('game.win()', [['youWin', { text: 'You win! 🎉' }]]),
  c('self.setAlarm(0, 2);', [['setAlarm', { n: '0', seconds: '2' }]]),
  c('self.cancelAlarm(3);', [['cancelAlarm', { n: '3' }]]),
  c('game.camera.shake(8, 0.4);', [['cameraShake', { strength: '8', seconds: '0.4' }]]),
  c('if (self.onGround) self.vspeed = -(10);', [['jump2d', { power: '10' }]]),
  c('if (!(game.keyHeld("Space"))) return; // stop here', [['ifKey', { key: 'Space', how: 'held' }]]),
  c('if (!(game.score >= 10)) return; // stop here', [['ifScore', { value: '10' }]]),
  c('if (!((hp) <= (0))) return; // stop here', [['ifCompare', { what: 'hp', op: '<=', value: '0' }]]),
  c('if (!(self.y > 100)) return;', [['ifCode', { condition: 'self.y > 100' }]]),
  c('game.burst("sparks", self.cx, self.cy, undefined);', [['burst', { kind: 'sparks' }]]),
  c('{\n  const target = game.nearest("Rock", self);\n  if (target) self.moveToward(target.cx, target.cy, 2 * dt * 60);\n}', [['moveTowardObject', { object: 'Rock', speed: '2' }]]),
  c('const target = game.nearest("Rock", self);\nif (target) self.moveToward(target.cx, target.cy, 2 * dt * 60);', [['moveTowardObject', { object: 'Rock', speed: '2' }]]),
  kept('const target = game.nearest("Rock", self);\nif (target) self.moveToward(target.cx, target.cy, 2 * dt * 60);\nx = target.x', /a var and the lines/),
  c('self.vspeed = -8;', [['setSpeed', { h: 'self.hspeed', v: '-8' }]]),
  c('self.speed = 0;', [['setDirSpeed', { dir: 'self.direction', speed: '0' }]]),
  c('for (const o of game.all("Rock")) o.setBelly(50);', [['ccbsBelly', { who: 'Rock', percent: '50' }]]),
  kept('game.hacked = 1', /no block sets game\.hacked/),

  // ---------------- a phone's punctuation ----------------
  c('show_message(“Hello”)', [['message', { text: 'Hello' }]]),
  c('hp—', [['addVar', { name: 'hp', amount: '-1' }]]),
  c('name = “Bob”', [['setVar', { name: 'name', value: '"Bob"' }]]),
  c('if (hp ≤ 0) instance_destroy()', [['ifThen', { op: '<=' }], ['destroySelf'], ['endIf']]),
  c('if (hp ≠ 0) x = 1', [['ifThen', { op: '!=' }], ['jumpTo'], ['endIf']]),
  c('room_goto(‘Menu’)', [['gotoRoom', { room: 'Menu' }]]),
];
// (a case whose make is [] was a placeholder: it's what the line comes to, checked below)
const CHECKED = CASES.filter((x) => x.make.length);

function run(x: Case) {
  return gmlToBlocks(x.code, P, x.node === null ? undefined : x.node ?? 'o-ship');
}
for (const x of CHECKED) {
  test('cases', JSON.stringify(x.code).slice(0, 80), () => {
    const r = run(x);
    const said = () => `\n   got: ${JSON.stringify(r.actions.map((a) => (a.block === 'code' ? a.args.code : [a.block, a.args])))}\n   kept: ${JSON.stringify(r.kept.map((k) => k.why))}`;
    assert.equal(r.actions.length, x.make.length, `${x.make.length} block(s)${said()}`);
    x.make.forEach((w, i) => {
      const a = r.actions[i];
      if (typeof w === 'string') { assert.equal(a.block, 'code', `block ${i + 1} is code${said()}`); assert.equal(a.args.code, w, `code ${i + 1}${said()}`); return; }
      assert.equal(a.block, w[0], `block ${i + 1}${said()}`);
      for (const [k, v] of Object.entries(w[1] ?? {})) assert.equal(String(a.args[k]), v, `${w[0]}.${k}${said()}`);
    });
    // (each block has every box of its own -- and none it hasn't)
    for (const a of r.actions) {
      const def = BLOCK_MAP[a.block];
      assert.ok(def, `a block there is: ${a.block}`);
      assert.deepEqual(Object.keys(a.args).sort(), def.params.map((q) => q.key).sort(), `${a.block}'s boxes`);
    }
    if (x.why) {
      assert.equal(r.kept.length, x.why.length, `kept${said()}`);
      x.why.forEach((w, i) => (typeof w === 'string' ? assert.ok(r.kept[i].why.includes(w), r.kept[i].why) : assert.match(r.kept[i].why, w)));
    } else assert.deepEqual(r.kept, [], `nothing kept${said()}`);
    if (x.problem) assert.match(r.problems[0] ?? '', x.problem); else assert.deepEqual(r.problems, []);
  });
}
test('cases', 'there are at least 200', () => assert.ok(CHECKED.length >= 200, String(CHECKED.length)));
test('cases', 'kept: each line says where it is, and its text is the script’s', () => {
  const code = 'x += 1\nwith (a) {\n  b = 1\n}\ny += 2\nfor (;;) {}';
  const r = gmlToBlocks(code, P, 'o-ship');
  assert.deepEqual(r.kept.map((k) => [k.line, k.text]), [[2, 'with (a) {\n  b = 1\n}'], [6, 'for (;;) {}']]);
  for (const k of r.kept) assert.ok(code.includes(k.text));
});
test('cases', 'a placeholder (hp -= f(x)) is kept: f isn’t a function it knows', () => {
  const r = gmlToBlocks('hp -= f(x)', P, 'o-ship');
  assert.deepEqual(r.actions, [{ block: 'code', args: { code: 'hp -= f(x)', lang: 'gml' } }]);
  assert.match(r.kept[0].why, /f isn’t a function/);
});
test('cases', 'nothing in, nothing out', () => {
  assert.deepEqual(gmlToBlocks('', P), { actions: [], kept: [], problems: [] });
  assert.deepEqual(gmlToBlocks('  \n\t\n', P), { actions: [], kept: [], problems: [] });
});
test('cases', 'the project is never changed', () => {
  const p = project();
  const before = JSON.stringify(p);
  for (const x of CHECKED.slice(0, 60)) gmlToBlocks(x.code, p, 'o-ship');
  const old = project();
  delete (old as { rooms?: unknown }).rooms;
  gmlToBlocks('room_goto(rm_menu)', old);
  assert.equal(JSON.stringify(p), before);
  assert.equal(old.rooms, undefined, 'an older project’s rooms are read, not made');
});
test('cases', 'a script of many lines, mixed', () => {
  const r = gmlToBlocks([
    '// Ship: Step',
    'if (keyboard_check(vk_left)) x -= 4;',
    'if (keyboard_check(vk_right)) x += 4;',
    'image_angle = direction;',
    'if (hp <= 0) {',
    '    audio_play_sound(snd_hit, 1, false);',
    '    instance_destroy();',
    '}',
    'with (obj_rock) speed = 0;',
    'self.vars.ammo -= 1',
    'game.score += 1;',
    'when tapped play pop',
  ].join('\n'), P, 'o-ship');
  assert.deepEqual(r.actions.map((a) => a.block), ['ifThen', 'moveBy', 'endIf', 'ifThen', 'moveBy', 'endIf', 'setAngle', 'ifThen', 'playSound', 'destroySelf', 'endIf', 'code', 'addVar', 'addScore', 'code']);
  assert.deepEqual(r.kept.map((k) => k.line), [9, 12]);
});

// ============================================================
// 2. NAMES
// ============================================================
const objectOf = (name: string) => gmlToBlocks(`instance_create_layer(x, y, "I", ${name})`, P, 'o-ship').actions[0];
const soundOf = (name: string) => gmlToBlocks(`audio_play_sound(${name}, 1, false)`, P, 'o-ship').actions[0];
const roomOf = (name: string) => gmlToBlocks(`room_goto(${name})`, P, 'o-ship').actions[0];
for (const [name, node] of [
  ['obj_bullet', 'Bullet'], ['o_bullet', 'Bullet'], ['oBullet', 'Bullet'], ['objBullet', 'Bullet'], ['Bullet', 'Bullet'], ['bullet', 'Bullet'], ['"Bullet"', 'Bullet'], ['OBJ_BULLET', 'Bullet'], ['"bullet"', 'Bullet'],
  ['obj_rock', 'Rock'], ['o_rock', 'Rock'], ['oRock', 'Rock'],
  ['obj_big_rock', 'Big_Rock'], ['oBigRock', 'Big_Rock'], ['Big_Rock', 'Big_Rock'], ['o_big_rock', 'Big_Rock'], ['"big rock"', 'Big_Rock'], ['objBigRock', 'Big_Rock'],
  ['obj_ship', 'Ship'],
] as const) {
  test('names', `${name} is the node ${node}`, () => { const a = objectOf(name); assert.equal(a.block, 'spawn'); assert.equal(a.args.object, node); });
}
for (const [name, sound] of [['snd_hit', 'hit'], ['sndHit', 'hit'], ['sfx_hit', 'hit'], ['"hit"', 'hit'], ['hit', 'hit'], ['snd_pop', 'pop'], ['sound_pop', 'pop'], ['"Pop"', 'pop']] as const) {
  test('names', `${name} is the sound ${sound}`, () => { const a = soundOf(name); assert.equal(a.block, 'playSound'); assert.equal(a.args.sound, sound); });
}
for (const [name, room] of [['rm_level2', 'Level 2'], ['rm_level_2', 'Level 2'], ['rmLevel2', 'Level 2'], ['room_level2', 'Level 2'], ['"Level 2"', 'Level 2'], ['"level 2"', 'Level 2'], ['rm_menu', 'Menu'], ['rmMenu', 'Menu'], ['"Menu"', 'Menu'], ['Menu', 'Menu']] as const) {
  test('names', `${name} is the room ${room}`, () => { const a = roomOf(name); assert.equal(a.block, 'gotoRoom'); assert.equal(a.args.room, room); });
}
for (const [line, why] of [
  ['instance_create_layer(x, y, "I", obj_enemy)', /no node obj_enemy/], ['audio_play_sound(snd_boom, 1, false)', /no sound snd_boom/], ['room_goto(rm_boss)', /no room rm_boss/],
  ['instance_create_layer(x, y, "I", Enemy)', /no node Enemy/], ['x = obj_enemy.x', /no node obj_enemy/], ['s = snd_boom', /no sound snd_boom/], ['r = rm_boss', /no room rm_boss/],
] as const) {
  test('names', `an unknown name stays code: ${line}`, () => { const r = gmlToBlocks(line, P, 'o-ship'); assert.deepEqual(r.actions, [{ block: 'code', args: { code: line, lang: 'gml' } }]); assert.match(r.kept[0].why, why); });
}
test('names', 'in a sum, a node’s name is as code types it (obj_rock → Rock, Big_Rock as it is), a sound’s and a room’s are their names', () => {
  const a = gmlToBlocks('if (instance_number(obj_big_rock) > 2 && room == rm_level2) x = 1', P, 'o-ship').actions[0];
  assert.equal(a.args.what, 'instance_number(Big_Rock) > 2 && game.room == "Level 2"');
  assert.equal(gmlToBlocks('s = snd_hit', P, 'o-ship').actions[0].args.value, '"hit"');
  assert.equal(gmlToBlocks('n = instance_number(Rock)', P, 'o-ship').actions[0].args.value, 'instance_number(Rock)');
  // (a bare word that's a node only when typed as code types it: "rock" alone is a variable of yours)
  assert.equal(gmlToBlocks('n = rock', P, 'o-ship').actions[0].args.value, 'rock');
});

// ============================================================
// 3. CODE OR A SENTENCE
// ============================================================
for (const t of [
  'hp -= 1', 'instance_destroy();', 'if (x > 3) {', 'x = 100', 'score += 10', 'audio_play_sound(snd_hit, 1, false)', 'x++', 'hp--',
  'self.x', 'game.score += 1', '}', '{', 'else', 'exit', 'break', 'return', 'var t', 'repeat 3', 'x = 1 y = 2', 'if hp < 3 instance_destroy()',
  'with (other) instance_destroy()', 'for (var i = 0; i < 3; i++)', 'show_message("Hello there friend")', '// a comment', '#region Move',
  'until (x > 3)', 'hp < 1', 'a == b', 'if (hp <= 0) exit;', 'x = lerp(x, mouse_x, 0.1)', 'global.level += 1', 'list[0] = 1',
]) test('looksLikeCode', `code: ${t}`, () => assert.equal(looksLikeCode(t), true));
for (const t of [
  'add 10 to the score', 'when tapped play pop', 'make the ship red', 'if hp below 1 destroy it', 'if the ship touches a rock', 'game over',
  'hp', 'Nice!', 'set speed to 5', 'wait 5 seconds', 'play pop.', 'the ship’s speed = 5', 'move toward Rock at 2', '', '   ', 'instance_destroy',
  'make it red', 'go to the next room', 'destroy it when it touches a rock', 'spawn 3 rocks',
]) test('looksLikeCode', `not code: ${JSON.stringify(t)}`, () => assert.equal(looksLikeCode(t), false));

// ============================================================
// 4. NEVER DROPPED
// ============================================================
/** Lines that come to the same whatever is beside them: [line, what it makes (a code block: its text), kept as code / plain words]. */
type PoolLine = { line: string; make: Want[]; kind: 'blocks' | 'kept' | 'english' | 'mixed' };
const POOL: PoolLine[] = [
  ...CHECKED.filter((x) => !x.problem && !x.node && x.node !== null && !x.code.includes('\n') && !/^\s*(var|let|const|globalvar|\/\/|\/\*|#)/.test(x.code)
    // (lines that pair with the one beside them, or name something on its own line, aren't in it)
    && !/^(self\.)?(x|y|hspeed|vspeed|direction|speed|image_speed|image_index)\s*(=|\+=|-=|\+\+|--|\*=)/.test(x.code) && !/^(\+\+|--)/.test(x.code)
    && !/^self\.(x|y|hspeed|vspeed|direction|speed)\b/.test(x.code) && !x.code.startsWith('{') && !/^(break|return|exit)/.test(x.code)
    && x.make.length >= 1 && !(x.make.length === 1 && typeof x.make[0] === 'string' && x.why?.some((w) => /comment/.test(String(w))))
    // (a line whose blocks hold code inside them -- an If round a with -- starts and ends with a block)
    && (x.make.length === 1 || typeof x.make[0] !== 'string' && typeof x.make[x.make.length - 1] !== 'string'))
    .map((x) => ({
      line: x.code, make: x.make,
      kind: x.make.every((w) => typeof w !== 'string') ? 'blocks' as const : x.make.length > 1 ? 'mixed' as const : x.why?.some((w) => /not code/.test(String(w))) ? 'english' as const : 'kept' as const,
    })),
];
/** A small steady random (so a failure can be run again). */
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
test('never dropped', 'the pool is big enough', () => assert.ok(POOL.length > 120, String(POOL.length)));
for (let k = 0; k < 300; k++) {
  const r = rng(k + 1);
  const lines: PoolLine[] = Array.from({ length: 1 + Math.floor(r() * 9) }, () => POOL[Math.floor(r() * POOL.length)]);
  const script = lines.map((l) => l.line).join('\n');
  test('never dropped', `script ${k + 1} (${lines.length} lines)`, () => {
    // what it must come to: each line's own blocks; kept lines next to each other one code block, their lines joined
    const want: Want[] = [];
    let lastKept = false;
    for (const l of lines) {
      if (l.kind === 'kept') {
        if (lastKept) want[want.length - 1] = `${want[want.length - 1]}\n${l.make[0]}`;
        else want.push(l.make[0]);
        lastKept = true;
        continue;
      }
      want.push(...l.make);
      lastKept = false;
    }
    const got = gmlToBlocks(script, P, 'o-ship');
    assert.deepEqual(got.problems, []);
    const shown = got.actions.map((a) => (a.block === 'code' ? String(a.args.code) : a.block));
    assert.equal(got.actions.length, want.length, `${JSON.stringify(script)}\n   got ${JSON.stringify(shown)}\n   want ${JSON.stringify(want.map((w) => (typeof w === 'string' ? w : w[0])))}`);
    want.forEach((w, i) => {
      const a = got.actions[i];
      if (typeof w === 'string') { assert.equal(a.block, 'code'); assert.equal(a.args.code, w); }
      else { assert.equal(a.block, w[0]); for (const [kk, v] of Object.entries(w[1] ?? {})) assert.equal(String(a.args[kk]), v); }
    });
    // every statement once, in order: each kept line's text is the script's, one after another
    let at = 0;
    for (const kk of got.kept) { const i = script.indexOf(kk.text, at); assert.ok(i >= 0, `kept in order: ${kk.text}`); at = i + kk.text.length; }
    assert.equal(got.kept.length, lines.reduce((n, l) => n + l.make.filter((w) => typeof w === 'string').length, 0));
  });
}

// ============================================================
// 5. ROUND TRIP
// ============================================================
/** Where a block comes back as another (its very code), and why. */
const SAME_CODE: Record<string, string> = {
  'setVar→setGlobal': 'Set hp of 🌐 global writes Set 🌐 global’s very code',
  'addVar→addGlobal': 'Add to hp of 🌐 global writes Add to 🌐 global’s very code',
  'setNoise→setVar': 'its last number is worked out from the variable’s name (Set to a sum writes the same)',
  'ifState→ifCode': 'a time there is written into its code as a number (Only continue if writes the same)',
  'aimFinger→code': 'its Smooth % is written as a number /100 -- turned back, it stays code (the same code)',
};
const NOT_ALONE = new Set(['code', 'elseThen', 'endIf', 'forEach', 'forEachTouching', 'endForEach', 'nextItem', ...IF_OPENERS]);
const claimed = templateBlocks();
test('round trip', 'every block that writes a statement of its own is turned back (all but two with too many choices)', () => {
  const alone = BLOCKS.filter((b) => !NOT_ALONE.has(b.id));
  const missing = alone.filter((b) => !claimed.has(b.id)).map((b) => b.id);
  assert.deepEqual(missing.sort(), ['drawMeter', 'drawTextBox']);
});
let roundTrips = 0;
for (const def of BLOCKS) {
  if (NOT_ALONE.has(def.id) || !claimed.has(def.id)) continue;
  const base: Record<string, string> = {};
  def.params.forEach((q, i) => {
    base[q.key] = q.kind === 'choice' ? (q.options?.[0]?.[0] ?? String(q.default))
      : q.kind === 'expr' ? (i % 3 === 0 ? String(i + 2) : i % 3 === 1 ? `n${i} + 1` : `random(1, ${i + 3})`)
        : q.kind === 'color' ? '#ff0000' : q.kind === 'object' ? 'Rock' : q.kind === 'sound' ? 'pop' : q.kind === 'room' ? 'Menu' : q.kind === 'shape' ? 'L' : `w${i}`;
  });
  const samples = [base];
  for (const q of def.params) if (q.kind === 'choice') for (const [v] of q.options ?? []) if (v !== base[q.key]) samples.push({ ...base, [q.key]: v });
  for (const args of samples) {
    roundTrips++;
    test('round trip', `${def.id} ${JSON.stringify(args).slice(0, 100)}`, () => {
      const code = actionToCode({ block: def.id, args });
      const r = gmlToBlocks(code, P, 'o-ship');
      assert.deepEqual(r.problems, []);
      assert.equal(r.actions.length === 1 || SAME_CODE[`${def.id}→code`] !== undefined, true, `one block: ${JSON.stringify(r.actions)}`);
      const back = r.actions.length === 1 ? r.actions[0] : null;
      if (back && back.block === def.id && def.params.every((q) => String(back.args[q.key]) === String(args[q.key]))) return;
      // (otherwise: the very same code, and a reason it's another block or other boxes)
      if (back) assert.equal(actionToCode(back), code, `the same code\n   got ${JSON.stringify(back)}`);
      const pair = `${def.id}→${back ? back.block : 'code'}`;
      if (back && back.block === def.id) {
        // (boxes its code doesn't use -- an emoji box when it isn't an emoji -- come back as their defaults)
        const differ = def.params.filter((q) => String(back.args[q.key]) !== String(args[q.key]));
        for (const q of differ) assert.equal(actionToCode({ block: def.id, args: { ...args, [q.key]: back.args[q.key] } }), code, `${q.key} isn’t in its code`);
        return;
      }
      assert.ok(SAME_CODE[pair], `${pair}: why?\n   ${JSON.stringify(back ?? r.actions)}`);
    });
  }
}
test('round trip', 'hundreds tried', () => assert.ok(roundTrips > 450, String(roundTrips)));
/** An event's whole code -- the Code tab's, with its comments and its If's braces -- back into its blocks. */
const EVENTS: Action[][] = [
  [{ block: 'addScore', args: { amount: '1' } }, { block: 'destroySelf', args: {} }],
  [{ block: 'ifThen', args: { what: 'hp', op: '<=', value: '0' } }, { block: 'destroySelf', args: {} }, { block: 'elseThen', args: {} }, { block: 'moveTowardObject', args: { object: 'Rock', speed: '2' } }, { block: 'endIf', args: {} }, { block: 'addScore', args: { amount: '1' } }],
  [{ block: 'moveBy', args: { dx: '4', dy: '0' } }, { block: 'setAngle', args: { deg: 'self.direction' } }, { block: 'playSound', args: { sound: 'pop', volume: '100', pitch: '1', loop: '' } }],
  [{ block: 'ifThen', args: { what: 'game.score', op: '>=', value: '10' } }, { block: 'ifThen', args: { what: 'hp', op: '>', value: '0' } }, { block: 'nextRoom', args: { how: '' } }, { block: 'endIf', args: {} }, { block: 'endIf', args: {} }],
  [{ block: 'setVar', args: { name: 'hp', of: '', value: '3' } }, { block: 'addVar', args: { name: 'ammo', of: 'other', amount: '-1' } }, { block: 'setGlobal', args: { name: 'level', value: '2' } }, { block: 'setAlarm', args: { n: '1', seconds: '0.5' } }],
  [{ block: 'pointToObject', args: { object: 'Rock' } }, { block: 'spawn', args: { object: 'Bullet', x: 'self.x', y: 'self.y' } }, { block: 'message', args: { text: 'Go {hp}!', seconds: '1.5' } }],
];
EVENTS.forEach((actions, k) => {
  test('round trip', `an event’s code (the Code tab) back into its blocks: ${k + 1}`, () => {
    const code = eventToCode({ type: 'step', actions } as EventDef);
    const r = gmlToBlocks(code, P, 'o-ship');
    assert.deepEqual(r.kept, [], code);
    assert.deepEqual(r.actions.map((a) => a.block), actions.map((a) => a.block), code);
    r.actions.forEach((a, i) => { for (const [kk, v] of Object.entries(actions[i].args)) assert.equal(String(a.args[kk]), String(v), `${a.block}.${kk}`); });
  });
});

// ============================================================
// 6. THE SAME MEANING (the real runtime)
// ============================================================
const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const store = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn;
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();
/** Ship's (and the game's) state after its create event runs these blocks and the game takes a step. */
function stateAfter(actions: Action[]): string {
  const p = project();
  const ship = p.objects.find((o) => o.name === 'Ship') as ObjectDef;
  ship.events = [{ type: 'create', actions }];
  const errors: string[] = [];
  const game: any = new real.Game(p, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } });
  game.dt = 1 / 60; game.realDt = 1 / 60; game.update();
  const s = game.all('Ship')[0];
  const round = (v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  return JSON.stringify({
    alive: game.all('Ship').length, x: round(s?.x), y: round(s?.y), h: round(s?.hspeed), v: round(s?.vspeed), angle: round(s?.angle), alpha: round(s?.alpha),
    g: round(s?.gravity), vars: s?.vars, game: game.vars, score: game.score, lives: game.lives, alarms: s?.alarms, bullets: game.all('Bullet').length, errors,
  });
}
for (const line of [
  'x += 4', 'y -= 2', 'x = 50', 'x = 10; y = 20', 'x += 1; y += 2', 'x++; y--', 'hspeed = 3', 'vspeed = -2', 'hspeed = 2; vspeed = 1',
  'direction = 90', 'speed = 3', 'direction = 45; speed = 2', 'speed = 2; direction += 30', 'speed = 2; direction -= 30', 'speed = 3; speed = 0',
  'image_angle = 30', 'image_angle += 10', 'image_angle -= 10', 'gravity = 0.5', 'image_alpha = 0.5', 'image_alpha = .25', 'hp -= 1', 'hp += 2',
  'hp = 10', 'hp *= 3', 'hp /= 2', 'hp++', 'ammo--', 'hp -= -2', 'hp = clamp(hp, 0, 2)', 'hp = max(hp - 5, 0)', 'global.level += 1', 'global.gold = 9',
  'global.gold *= 2', 'level += 1', 'gold -= 1', 'if (hp > 2) hp = 0 else hp = 1', 'if (hp < 2) hp = 0 else hp = 1', 'if (x < 0) x = 0 else if (x > 50) x = 50',
  'if (hp <= 0) return; hp = 7', 'if (hp > 0) return; hp = 7', 'instance_destroy()', 'x = lerp(x, 200, 0.5)', 'direction = point_direction(x, y, 300, 100); speed = 1',
  'if (place_meeting(x + 200, y, Rock)) hp = 0', 'if (place_meeting(x + 5, y, Rock)) hp = 0', 'instance_create_layer(x, y, "I", Bullet)',
  'if (keyboard_check(vk_space)) x = 0', 'if (hp > 0 && ammo > 5) hp = 1', 'if (hp and ammo) hp = 9', 'self.x += 4', 'self.vars.hp -= 1',
  'game.score += 10', 'if (!(hp > 2)) return; hp = 5', 'hp = hp mod 2', 'hp = 7 div 2', 'move_towards_point(300, 100, 2)', 'motion_set(180, 2)',
  'if (hp == 3) { x += 5; y += 5 }', 'hp = choose(4, 4)',
]) {
  test('same meaning', line, () => {
    const r = gmlToBlocks(line, P, 'o-ship');
    assert.ok(r.actions.every((a) => a.block !== 'code'), `all blocks: ${JSON.stringify(r.actions)}`);
    // (GML's own words a raw line can't run in PocketForge: written there as PocketForge has them)
    const raw = line.replace(/\bmove_towards_point\((\w+), (\w+), (\w+)\)/, 'direction = point_direction(x, y, $1, $2); speed = $3').replace(/\bmotion_set\((\w+), (\w+)\)/, 'direction = $1; speed = $2')
      .replace(/ else /g, '; else ').replace(/\bmod\b/g, '%').replace(/(\d+) div (\d+)/g, 'Math.trunc($1 / $2)').replace(/\band\b/g, '&&');
    assert.equal(stateAfter(r.actions), stateAfter([{ block: 'code', args: { code: raw } }]), line);
  });
}
test('same meaning', 'score += 10 is the game’s score (a raw line couldn’t reach it: GameMaker’s word)', () => {
  const r = gmlToBlocks('score += 10; lives -= 1', P, 'o-ship');
  const s = JSON.parse(stateAfter(r.actions));
  assert.equal(s.score, 10);
});
test('same meaning', 'other.hp = 1 with nothing touched: the line stops with an error, the block does nothing', () => {
  const r = gmlToBlocks('other.hp = 1', P, 'o-ship');
  assert.deepEqual(r.actions.map((a) => a.block), ['setVar']);
  const s = JSON.parse(stateAfter(r.actions));
  assert.deepEqual([s.vars.hp, s.errors], [3, []]);
  assert.equal(JSON.parse(stateAfter([{ block: 'code', args: { code: 'other.hp = 1' } }])).errors.length, 1);
});
test('same meaning', 'alarm[0] = 30 rings half a second on, as 30 steps', () => {
  const r = gmlToBlocks('alarm[0] = 30', P, 'o-ship');
  assert.deepEqual(JSON.parse(stateAfter(r.actions)).alarms.slice(0, 1).map((x: number) => Math.round(x * 60)), [29]);
});

// ============================================================
// 7. COMPILES
// ============================================================
function compiles(actions: Action[]) {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode({ type: 'step', actions } as EventDef)}\n}`;
  new Function('self', 'game', 'other', body);
}
let compiled = 0;
for (const x of CHECKED) {
  const r = run(x);
  if (r.actions.some((a) => a.block === 'code')) continue;
  compiled++;
  test('compiles', JSON.stringify(x.code).slice(0, 70), () => compiles(r.actions));
}
test('compiles', 'most cases are wholly blocks', () => assert.ok(compiled > 150, String(compiled)));

// ============================================================
// 8. GML WORDS
// ============================================================
test('gml words', 'checkPack finds nothing wrong', () => assert.deepEqual(checkPack(GML_WORDS), []));
test('gml words', 'its head', () => {
  assert.equal(GML_WORDS.id, 'gml'); assert.equal(GML_WORDS.name, 'GML words'); assert.equal(GML_WORDS.icon, '🎮'); assert.equal(GML_WORDS.version, 1);
  assert.ok(GML_WORDS.what.length > 20);
});
test('gml words', 'at least 40 entries, each with a test', () => {
  assert.ok(GML_WORDS.entries.length >= 40, String(GML_WORDS.entries.length));
  for (const e of GML_WORDS.entries) assert.ok(e.tests?.length, e.id);
});
test('gml words', 'ids: gml/<kind>/<target>/<n>, each once, numbered from 1 for each target', () => {
  const seen = new Map<string, number[]>();
  for (const e of GML_WORDS.entries) {
    const m = /^gml\/(block|event)\/(\w+)\/(\d+)$/.exec(e.id) ?? assert.fail(e.id);
    const key = `${m[1]}/${m[2]}`;
    seen.set(key, [...(seen.get(key) ?? []), Number(m[3])]);
    assert.equal(m[2], e.target.kind === 'block' ? e.target.id : e.target.kind === 'event' ? e.target.type : '', e.id);
  }
  for (const [k, ns] of seen) assert.deepEqual(ns, ns.map((_, i) => i + 1), k);
});
/** A phrase's words that must be said (not the optional ones; of a choice, any). */
function mustSay(seq: PNode[]): (string | string[])[] {
  const out: (string | string[])[] = [];
  for (const n of seq) {
    if (n.t === 'word') out.push(n.w);
    else if (n.t === 'alt') { const firsts = n.options.map((o) => (o[0]?.t === 'word' ? o[0].w : '')).filter(Boolean); if (firsts.length === n.options.length) out.push(firsts); }
  }
  return out;
}
const sentenceWords = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/([%+\-*/=<>!])/g, ' $1 ').replace(/["“”,.?]/g, ' ').split(/\s+/).filter(Boolean);
for (const e of GML_WORDS.entries) {
  for (const t of e.tests ?? []) {
    test('gml words', `${e.id}: “${t.say}” says one of its phrases`, () => {
      const words = sentenceWords(t.say);
      const ok = e.phrases.some((ph) => {
        const r = parsePhrase(ph);
        if (!r.ok) return false;
        let at = 0;
        // (its own words, in order -- slots filled by what's between)
        for (const w of mustSay(r.seq)) {
          const i = words.findIndex((x, k) => k >= at && (Array.isArray(w) ? w.includes(x) : x === w));
          if (i < 0) return false;
          at = i + 1;
        }
        return true;
      });
      assert.ok(ok, `“${t.say}” vs ${JSON.stringify(e.phrases)}`);
      assert.equal(t.make.kind, e.target.kind);
      if (e.target.kind === 'block') assert.equal(t.make.id, e.target.id);
      if (e.target.kind === 'event') assert.equal(t.make.type, e.target.type);
      // (what the test says it fills is the block's own boxes, the entry's fixed ones agreeing)
      if (e.target.kind === 'block') for (const [k, v] of Object.entries(t.make.args ?? {})) {
        assert.ok(BLOCK_MAP[e.target.id].params.some((q) => q.key === k), `${e.target.id} has ${k}`);
        if (e.target.args && k in e.target.args) assert.equal(String(e.target.args[k]), String(v));
      }
    });
  }
}
test('gml words', 'the GML names it knows: instance_destroy, instance_create, audio_play_sound, room_goto_next, room_restart, game_end, game_restart, show_message, motion_set, move_towards_point, image_angle, image_alpha, keyboard_check, alarm, place… ', () => {
  const all = GML_WORDS.entries.flatMap((e) => e.phrases).join(' | ');
  for (const w of ['instance_destroy', 'instance create', 'audio play sound', 'room goto next', 'room restart', 'game end', 'game restart', 'show message', 'motion set', 'move towards point', 'move (towards|toward)', 'image angle', 'image alpha', 'keyboard check', 'alarm {n} {seconds}']) assert.ok(all.includes(w), w);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
const by = Object.entries(counts).map(([g, n]) => `${g} ${n}`).join(' · ');
console.log(`🎮 gml: all ${passed} tests passed (${by})`);
