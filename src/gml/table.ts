// gml/table.ts
// ------------------------------------------------------------
// 🎮 WHAT GML'S NAMES ARE IN POCKETFORGE: the built-in values of a copy (x, speed, image_angle…) and of the game
// (score, lives, health), the functions PocketForge's code already runs (runtime.ts's `gml`: instance_destroy,
// point_direction, keyboard_check…), the ones written another way (sin → Math.sin, irandom(n) → irandom(0, n)), and
// the names GameMaker has that PocketForge hasn't (image_xscale, depth, sprite_index…) -- a line using one stays code.
// ------------------------------------------------------------

/**
 * A copy's own values by GameMaker's names, and their names on a PocketForge copy (runtime.ts GML_SELF: typed bare,
 * `x += 4`, `image_angle = 90`, they're the running copy's).
 */
export const GML_SELF: Record<string, string> = {
  x: 'x', y: 'y', speed: 'speed', direction: 'direction', hspeed: 'hspeed', vspeed: 'vspeed', gravity: 'gravity',
  image_angle: 'angle', image_alpha: 'alpha', visible: 'visible', image_index: 'imageIndex', image_speed: 'imageSpeed',
  xprevious: 'xprevious', yprevious: 'yprevious', id: 'tag', object_index: 'name',
};
/** GameMaker's names that are another name on a PocketForge copy (other.image_angle is other.angle). */
export const GML_MEMBER: Record<string, string> = { image_angle: 'angle', image_alpha: 'alpha', image_index: 'imageIndex', image_speed: 'imageSpeed', object_index: 'name' };
/** The game's own values by GameMaker's names. */
export const GML_GAME: Record<string, string> = { score: 'score', lives: 'lives', health: 'health' };

/** GML's names written PocketForge's way in a sum. */
export const GML_VALUES: Record<string, string> = {
  mouse_x: 'game.pointer.x', mouse_y: 'game.pointer.y', room_width: 'game.width', room_height: 'game.height',
  room: 'game.room', room_speed: '60', pi: 'Math.PI', noone: 'null', fps: 'game.fps',
};
/** GameMaker's vk_ keys runtime.ts knows by name (keyboard_check(vk_left)); others, by their key's name. */
export const GML_KEYS = new Set(['vk_left', 'vk_right', 'vk_up', 'vk_down', 'vk_space', 'vk_enter', 'vk_shift', 'vk_control', 'vk_alt', 'vk_escape', 'vk_tab', 'vk_backspace']);
export const GML_KEY_NAMES: Record<string, string> = { vk_delete: 'Delete', vk_return: 'Enter', vk_lshift: 'Shift', vk_rshift: 'Shift', vk_lcontrol: 'Control', vk_rcontrol: 'Control', vk_lalt: 'Alt', vk_ralt: 'Alt' };

/** Names a sum may use as they are: PocketForge's own, JavaScript's, and the event's helpers. */
export const PASS_NAMES = new Set([
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'self', 'other', 'global', 'game', 'Math', 'dt', 'draw',
  'random', 'irandom', 'pick', 'shuffle', 'pickFrom', 'player', 'String', 'Number', 'Boolean', 'JSON', 'Array', 'Object',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite',
]);

/** The functions PocketForge's code runs as they are: runtime.ts's `gml`, and the event's own helpers. */
export const RUNTIME_FUNCS = new Set([
  'take_control', 'lock_turn', 'wobble', 'control_next', 'control_previous', 'is_controlled', 'nearest', 'farthest', 'randomOne',
  'instance_destroy', 'instance_exists', 'instance_number', 'instance_nearest', 'instance_furthest', 'instance_create_layer',
  'instance_create_depth', 'instance_place', 'place_meeting', 'distance_to_object', 'distance_to_point', 'point_distance',
  'point_direction', 'lengthdir_x', 'lengthdir_y', 'angle_difference', 'random_range', 'irandom_range', 'choose', 'clamp',
  'lerp', 'abs', 'sign', 'round', 'floor', 'ceil', 'sqrt', 'min', 'max', 'power', 'sqr', 'dsin', 'dcos', 'keyboard_check',
  'keyboard_check_pressed', 'keyboard_check_released', 'ord', 'string', 'real', 'show_debug_message', 'array_length',
  'array_push', 'room_restart', 'room_goto_next', 'game_restart',
  'random', 'irandom', 'pick', 'shuffle', 'pickFrom', 'String', 'Number', 'Boolean', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
]);
/** Functions that give true or false (an If can test them as they are). */
export const TRUE_FALSE_FUNCS = new Set(['keyboard_check', 'keyboard_check_pressed', 'keyboard_check_released', 'place_meeting', 'instance_exists', 'is_controlled', 'isNaN', 'isFinite', 'Boolean']);

/** GML's maths written as JavaScript's (the same sums): each its function's text, the arguments put in. */
export const GML_REWRITE: Record<string, { args: number; js: (a: string[]) => string }> = {
  sin: { args: 1, js: (a) => `Math.sin(${a[0]})` },
  cos: { args: 1, js: (a) => `Math.cos(${a[0]})` },
  tan: { args: 1, js: (a) => `Math.tan(${a[0]})` },
  arcsin: { args: 1, js: (a) => `Math.asin(${a[0]})` },
  arccos: { args: 1, js: (a) => `Math.acos(${a[0]})` },
  arctan: { args: 1, js: (a) => `Math.atan(${a[0]})` },
  arctan2: { args: 2, js: (a) => `Math.atan2(${a[0]}, ${a[1]})` },
  darctan2: { args: 2, js: (a) => `Math.atan2(${a[0]}, ${a[1]}) * 180 / Math.PI` },
  dtan: { args: 1, js: (a) => `Math.tan((${a[0]}) * Math.PI / 180)` },
  degtorad: { args: 1, js: (a) => `(${a[0]}) * Math.PI / 180` },
  radtodeg: { args: 1, js: (a) => `(${a[0]}) * 180 / Math.PI` },
  exp: { args: 1, js: (a) => `Math.exp(${a[0]})` },
  ln: { args: 1, js: (a) => `Math.log(${a[0]})` },
  log2: { args: 1, js: (a) => `Math.log2(${a[0]})` },
  log10: { args: 1, js: (a) => `Math.log10(${a[0]})` },
  is_undefined: { args: 1, js: (a) => `(${a[0]}) === undefined` },
  game_get_speed: { args: 1, js: () => '60' },
};

/** Functions that ARE a block (audio_play_sound, room_goto…): a statement of their own, never a value in a sum. */
export const BLOCK_FUNCS = new Set([
  'audio_play_sound', 'audio_stop_sound', 'audio_stop_all', 'room_goto', 'show_message', 'motion_set', 'move_towards_point',
  'alarm_set', 'instance_create',
]);

/** A copy's values on GameMaker that PocketForge hasn't (yet): a line using one stays code. */
const GML_ONLY = new Set([
  'image_xscale', 'image_yscale', 'image_blend', 'image_number', 'sprite_index', 'sprite_width', 'sprite_height',
  'sprite_xoffset', 'sprite_yoffset', 'mask_index', 'bbox_left', 'bbox_right', 'bbox_top', 'bbox_bottom', 'depth', 'layer',
  'persistent', 'solid', 'friction', 'gravity_direction', 'xstart', 'ystart', 'instance_count', 'instance_id', 'room_caption',
  'room_persistent', 'room_first', 'room_last', 'keyboard_key', 'keyboard_lastkey', 'keyboard_lastchar', 'keyboard_string',
  'mouse_button', 'mouse_lastbutton', 'current_time', 'current_year', 'current_month', 'current_day', 'current_weekday',
  'current_hour', 'current_minute', 'current_second', 'delta_time', 'fps_real', 'game_id', 'working_directory',
  'temp_directory', 'program_directory', 'async_load', 'event_type', 'event_number', 'event_object', 'event_action',
  'application_surface', 'argument', 'argument_count', 'show_score', 'show_lives', 'show_health', 'cursor_sprite', 'os_type',
  'os_device', 'gamespeed_fps', 'gamespeed_microseconds', 'all', 'image_single', 'in_sequence', 'drawn_by_sequence',
  'layer_get_id', 'undefined_value',
]);
const GML_ONLY_PREFIX = /^(view_|phy_|path_|timeline_|background_|bbox_|sprite_|display_|browser_|os_|argument\d|c_|fa_|ev_|mb_|gp_|bm_|pr_|ef_|ty_|se_|cr_|tf_|tm_|ds_type_|buffer_|network_|audio_falloff_|gamespeed_|room_)/;
/** Whether a name is GameMaker's own and PocketForge hasn't it. */
export function gmlOnly(name: string): boolean {
  return GML_ONLY.has(name) || GML_ONLY_PREFIX.test(name);
}
const GML_ONLY_MEMBER_PREFIX = /^(view_|phy_|path_|timeline_|sprite_|bbox_|image_)/;
/** Whether a copy's value after a dot (other.image_xscale) is GameMaker's own and a PocketForge copy hasn't it. */
export function gmlOnlyMember(name: string): boolean {
  return (GML_ONLY.has(name) || GML_ONLY_MEMBER_PREFIX.test(name)) && !INSTANCE_MEMBERS.has(name);
}
/** A table's own entry (never one of every object's: "constructor", "toString"…). */
export function own<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}
/** What a GameMaker-only name is, in words (for "why it stayed code"). */
export function gmlOnlyWhy(name: string): string {
  if (/^c_/.test(name)) return `GameMaker’s colours (${name}) aren’t PocketForge’s`;
  if (/^mb_|^mouse_/.test(name)) return `${name} isn’t in PocketForge (its finger is game.pointer)`;
  if (/^vk_/.test(name)) return `the key ${name} isn’t one PocketForge knows`;
  return `${name} isn’t in PocketForge yet`;
}

/**
 * Everything a PocketForge copy (runtime.ts GameInstance) has of its own -- other.state, self.tag… -- so `other.hp` is a
 * variable of yours and `other.state` isn't.
 */
export const INSTANCE_MEMBERS = new Set([
  '_angle', '_dir', '_home', 'addBelly', 'age', 'aimAt', 'aimAtNearest', 'aimOff', 'alarmLeft', 'alarms', 'alive', 'alpha',
  'angle', 'angleUsed', 'anim', 'artFacing', 'attachAimed', 'attachAngle', 'attachAt', 'attachBack', 'attachDies', 'attachLock',
  'attachMode', 'attachOff', 'attachSet', 'attachTo', 'attachedTo', 'beginFrame', 'belly', 'bellyChanged', 'bellyNow', 'bite',
  'biteAt', 'bites', 'board', 'burst', 'cancelAlarm', 'carriedBy', 'carryAhead', 'carrying', 'ccbs', 'ccbsNow', 'children',
  'color', 'constructor', 'cooldownLeft', 'cooldowns', 'copyFor', 'currentAnim', 'cx', 'cy', 'deliver', 'destroy', 'detach',
  'dirIndex', 'direction', 'directionTo', 'distanceTo', 'dragging', 'drop', 'edgeWasBy', 'edges', 'emoji', 'faceStick', 'facing',
  'facingAngle', 'fadeOut', 'feeding', 'find', 'flash', 'flashUntil', 'flipX', 'flipY', 'flock', 'followPath', 'gait', 'game',
  'glideTo', 'glides', 'gliding', 'goneRung', 'gravity', 'grid', 'gridCol', 'gridRow', 'gridShape', 'h', 'heading', 'homeSpot',
  'hspeed', 'id', 'idleW', 'imageIndex', 'imageSpeed', 'isCarrying', 'isControlled', 'isModel', 'isRiding', 'jaws', 'joinTo',
  'joinedTo', 'joint', 'jump', 'jumpToPoint', 'keepInside', 'lastDx', 'lastDy', 'layer', 'live', 'lockTurn', 'look',
  'modelDir', 'moveToward', 'movingDirection', 'name', 'neighbours', 'noise', 'noiseSeed', 'obj', 'onCeiling', 'onGrid',
  'onGround', 'onLog', 'onWall', 'overBy', 'ownLook', 'parentNode', 'path', 'pathCells', 'pathFoundAt', 'pathGoal', 'pathPlace',
  'pathTo', 'pickTarget', 'pickUp', 'placeAt', 'plainShapes', 'playAnim', 'pointAt', 'ready', 'runSpeed', 'setAlarm', 'setBeard',
  'setBelly', 'setBust', 'setEyeColour', 'setHair', 'setHairColour', 'setLiveBody', 'holdPose', 'playOver', 'stopOver', 'setPregnant', 'shoot', 'spawnAt', 'speed', 'startRoom',
  'state', 'stateTime', 'steer', 'stepGlides', 'stickFrame', 'stickFront', 'stickMove', 'stickWay', 'stopPath', 'tag',
  'takeControl', 'tankDrive', 'target', 'team', 'tileWasBy', 'timerWaits', 'timers', 'touches', 'trail', 'trailAt', 'turnDirToward',
  'turnOnGrid', 'turnStep', 'turnToward', 'unjoin', 'vars', 'viewWasBy', 'visible', 'vspeed', 'w', 'walkDir', 'walkJoystick',
  'walkSpeed', 'walkTo', 'walkToward', 'wander', 'wasOnScreen', 'wearOutfit', 'x', 'xprevious', 'y', 'yprevious', 'z',
  'zgravity', 'zspeed', 'toString', 'valueOf', 'hasOwnProperty', '__proto__',
]);

/** Names a sum can't set (`x = …` on one of these isn't a variable of yours): the event's own and code's words. */
export const NOT_SETTABLE = new Set([
  'self', 'other', 'game', 'global', 'Math', 'dt', 'draw', 'random', 'irandom', 'pick', 'shuffle', 'pickFrom', 'player',
  'true', 'false', 'null', 'undefined', 'noone', 'all', 'NaN', 'Infinity', 'nearest', 'farthest', 'randomOne', 'pi',
]);
