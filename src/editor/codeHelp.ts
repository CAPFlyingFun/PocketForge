// editor/codeHelp.ts
// ------------------------------------------------------------
// 🔍 CODE HELP: everything code can use, in one list (like GameMaker's
// manual and its code completion), and two ways to reach it:
//   - AUTOCOMPLETE: typing in any code box ("self.", "game.sp", a variable,
//     an object's name in quotes) shows a few matches just under the box;
//     tap one (or Tab / Enter after ↓) to put it in.
//   - 🔍 SEARCH: one box over all of it -- functions, blocks, events, your
//     objects, variables, rooms and stories -- from the top bar (Ctrl/⌘+K).
// The list is made from the project as it is now, so your own names are in it.
// ------------------------------------------------------------
import { BLOCKS, CATEGORY_COLORS, EVENT_TYPES } from '../blocks';
import { roomsOf } from '../rooms';
import { PARTICLE_LOOKS } from '../particles';
import { h, sheet, toast } from '../ui';
import { state } from './state';
import { codeName, knownVars } from '../names';

export type HelpKind = 'self' | 'game' | 'global' | 'gml' | 'node' | 'id' | 'object' | 'variable' | 'room' | 'story' | 'sound' | 'path' | 'tile' | 'particle' | 'block' | 'event' | 'keyword';

export interface HelpItem {
  /** What is put in the code (a function's "(" included). */
  insert: string;
  /** How it's shown (with its arguments). */
  label: string;
  /** One line on what it does. */
  desc: string;
  kind: HelpKind;
  /** An example (shown in the search). */
  example?: string;
  /** (a block or an event: its colour, and what tapping it does) */
  colour?: string;
  open?: () => void;
}

// ------------------------------------------------------------
// The built-in list (what runtime.ts gives code: self, game, other, random, irandom, dt)
// ------------------------------------------------------------
const S = (insert: string, label: string, desc: string, example?: string): HelpItem => ({ insert, label, desc, kind: 'self', example });
const G = (insert: string, label: string, desc: string, example?: string): HelpItem => ({ insert, label, desc, kind: 'game', example });

export const BUILT_IN: HelpItem[] = [
  // ---- this object (self.) ----
  S('self.x', 'self.x', 'Left edge, in room pixels', 'self.x += 2'),
  S('self.y', 'self.y', 'Top edge, in room pixels (down is bigger)', 'self.y = 100'),
  S('self.w', 'self.w', 'Width in pixels'),
  S('self.h', 'self.h', 'Height in pixels'),
  S('self.cx', 'self.cx', 'Its middle, across (read only)'),
  S('self.cy', 'self.cy', 'Its middle, down (read only)'),
  S('self.hspeed', 'self.hspeed', 'Speed to the right, pixels a frame (hspeed)', 'self.hspeed = 3'),
  S('self.vspeed', 'self.vspeed', 'Speed down, pixels a frame (vspeed)', 'self.vspeed = -8  // jump'),
  S('self.speed', 'self.speed', 'How fast it moves, along its direction (speed)', 'self.speed = 4'),
  S('self.direction', 'self.direction', 'Which way it moves: 0 right, 90 up, 180 left, 270 down', 'self.direction = 90'),
  S('self.gravity', 'self.gravity', 'Pulls it down each frame', 'self.gravity = 0.4'),
  S('self.angle', 'self.angle', 'Its picture\'s turn in degrees (image_angle)', 'self.angle = self.direction'),
  S('self.flipX', 'self.flipX', 'Mirrored left-right (image_xscale = -1)', 'self.flipX = self.hspeed < 0'),
  S('self.flipY', 'self.flipY', 'Mirrored upside down'),
  S('self.facing', 'self.facing', 'Which way THIS copy\'s art faces (0 right, 90 up, 180 left)', "self.emoji = '🐞'; self.facing = 135"),
  S('self.artFacing', 'self.artFacing', '🧭 Which way its picture points now: its own, its node\'s Art faces, or (Auto) its emoji\'s own on this device', 'const art = self.artFacing'),
  S('self.team', 'self.team', '🤝 Its team: its variable team, or a lane fighter\'s side (\'\' : none). Its own team isn\'t hurt without friendly fire', "self.vars.team = 'red'"),
  S('game.canHurt', 'game.canHurt(by, who)', '🤝 Can it hurt who? (a shot, a hazard, an attacker) Never who fired it; its own team only with friendly fire (the node\'s, the weapon\'s or the game\'s)', 'if (game.canHurt(self, other)) other.vars.hp -= 1'),
  S('self.edges', 'self.edges', '🎯 Where what you see of it begins and ends in the room: its collision mask\'s left, right, top and bottom (a precise mask: the art itself, not its whole box)', 'const gap = other.edges.left - self.edges.right'),
  S('self.xprevious', 'self.xprevious', 'Its x at the start of this frame'),
  S('self.yprevious', 'self.yprevious', 'Its y at the start of this frame'),
  S('self.vars', 'self.vars', 'Its own variables (or just the name: hp)', 'self.vars.hp -= 1'),
  S('self.name', 'self.name', 'Its node\'s name (read only)', "if (other.name === 'Bug') …"),
  S('self.color', 'self.color', 'Its colour (a box or circle)', "self.color = '#ff4444'"),
  S('self.emoji', 'self.emoji', 'Its emoji', "self.emoji = '💥'"),
  S('self.visible', 'self.visible', 'Shown or hidden', 'self.visible = false'),
  S('self.layer', 'self.layer', 'Drawn over lower layers', 'self.layer = 5'),
  S('self.imageIndex', 'self.imageIndex', 'Frame of its animation (image_index)'),
  S('self.imageSpeed', 'self.imageSpeed', 'Animation speed (image_speed; 0 stops)', 'self.imageSpeed = 0'),
  S('self.playAnim(', 'self.playAnim(name, fps?)', 'Play one of its animations (sprite sheet or 3D model)', "self.playAnim('walk')"),
  S('self.currentAnim', 'self.currentAnim', 'The animation playing now (read only)'),
  S('self.destroy()', 'self.destroy()', 'Remove it (instance_destroy)'),
  S('self.flash(', 'self.flash(seconds)', 'Flash white for a moment', 'self.flash(0.3)'),
  S('self.alpha', 'self.alpha', 'How solid it\'s drawn: 1 solid, 0 gone (image_alpha)', 'self.alpha = 0.5'),
  S('self.look', 'self.look', '✨ How it looks THIS frame, drawn only (where it touches and collides stays): x, y a shift · sx, sy a stretch · turn ° · alpha · tint + tintK a colour. It starts at nothing each frame: add to it (+= / *=) every frame', 'self.look.y += Math.sin(game.time * 3) * 4'),
  S('self.fadeOut', 'self.fadeOut', '✨ Seconds its picture fades out for once it’s destroyed (the copy is gone from the game at once)', 'self.fadeOut = 0.3'),
  S('self.glideTo(', 'self.glideTo({ x, y, w, h, alpha, angle }, seconds, ease?)', '🎞 Glide smoothly there: ease smooth, out, in, bounce, back, linear', "self.glideTo({ x: 300, alpha: 0 }, 1, 'out')"),
  S('self.gliding', 'self.gliding', '🎞 Whether it\'s still gliding', 'if (!self.gliding) self.destroy()'),
  S('self.aimAt(', 'self.aimAt(x, y, maxTurn?, smooth?)', '🎯 Turn its picture toward a point (maxTurn ° a frame; 0 at once; smooth 0..1 a lerp)', 'self.aimAt(game.pointer.x, game.pointer.y, 8)'),
  G('game.ui(', 'game.ui(name, self?)', '🖼 A piece of UI made in the UI tool: .show() .hide() .toggle() .set(setting, value) .reset() .shown', "game.ui('Pause menu').show()"),
  G('game.uiItem', 'game.uiItem', '🔁 In a UI event: the item of the repeated piece touched (a shop slot’s), and game.uiIndex its place', 'const [what, price] = String(game.uiItem).split(" ")'),
  G('game.swipe', 'game.swipe', '👉 The last swipe (or arrow key): up, down, left, right', "if (game.swipe === 'up') …"),
  G('game.best', 'game.best', '🏆 The best score on this device (Game tab: Keep a best score)', 'game.best'),
  G('game.timer(', 'game.timer(name, self?)', '⏲ A timer: .start(s, { repeat, offline }) .pause() .resume() .reset() .stop() · .progress .left .running .done', "game.timer('Build').start(30)"),
  G('game.setState(', 'game.setState(self, state)', '🔀 Put a copy in a state (rings leave / enter)', "game.setState(self, 'attack')"),
  S('self.distanceTo(', 'self.distanceTo(name)', '📏 How far the nearest of a node is (Infinity: none)', "if (self.distanceTo('Rock') < 200) …"),
  S('self.find(', 'self.find(name, which?, range?)', "🔎 One copy: the 'nearest', 'farthest' or a 'random' one (null: none in range)", "const t = self.find('Rock', 'nearest', 250); if (t) t.destroy();"),
  G('game.keyHeld(', 'game.keyHeld(key)', "⌨ Is a key held? ('W', 'Space', 'Up', 'Enter'…; vk_up works too)", "if (game.keyHeld('W')) self.y -= 3;"),
  G('game.keyPressed(', 'game.keyPressed(key)', '⌨ Was a key just pressed (this frame only)?', "if (game.keyPressed('Space')) self.vspeed = -8;"),
  G('game.keyReleased(', 'game.keyReleased(key)', '⌨ Was a key just let go?', "if (game.keyReleased('Space')) …"),
  G('game.action(', 'game.action(name)', '🎮 Is an action held (its keys, its on-screen button, a tap)?', "if (game.action('Fire')) …"),
  G('game.actionPressed(', 'game.actionPressed(name)', '🎮 Did an action just start?', "if (game.actionPressed('Jump')) self.vspeed = -8;"),
  G('game.actionReleased(', 'game.actionReleased(name)', '🎮 Did an action just stop?', "if (game.actionReleased('Fire')) …"),
  G('game.dist(', 'game.dist(a, b)', '📏 How far apart two things are: copies, game.pointer, or {x, y}', "if (game.dist(self, game.pointer) < 100) …"),
  S('self.state', 'self.state', '🔀 Its state now (and self.stateTime: seconds in it)', "if (self.state === 'idle') …"),
  G('game.item(', 'game.item(name)', '🎒 An item type: .icon .rarity .tags .stats .next .shape .price', 'game.item(picked)?.rarity'),
  G('game.stat(', 'game.stat(item, stat, fallback?)', '🎒 One of an item’s numbers', 'damage = game.stat(weapon, "attack")'),
  G('game.mergeOf(', 'game.mergeOf(a, b)', '⚗️ What two items merge into ("" if not)', 'const made = game.mergeOf(self.vars.item, other.vars.item)'),
  G('game.craft(', 'game.craft(recipe, list)', '⚗️ Make a recipe from a list (false if it can’t)', 'game.craft("Sword", bag)'),
  G('game.craftable(', 'game.craftable(list)', '⚗️ The recipes a list can make now', 'game.craftable(bag)'),
  G('game.earn(', 'game.earn(currency, amount)', '💰 Add to a currency (never past its most)', 'game.earn("food", 5)'),
  G('game.spend(', 'game.spend(currency, amount)', '💰 Pay (false, nothing paid, if not enough)', 'if (game.spend("exp", 100)) level++'),
  G('game.buy(', 'game.buy(item, list)', '🛒 Pay an item’s price and put it in a list', 'game.buy("Shield", bag)'),
  G('game.lerp(', 'game.lerp(a, b, t)', 'From a toward b by t (0 a, 1 b, 0.5 half-way) — GameMaker’s lerp', 'self.x = game.lerp(self.x, target.x, 0.1)'),
  G('game.lerpAngle(', 'game.lerpAngle(a, b, t)', '🎯 A lerp for angles, the short way round (a smooth turn)', 'self.angle = game.lerpAngle(self.angle, want, 0.15)'),
  G('game.angleDifference(', 'game.angleDifference(a, b)', 'The shortest turn from angle b to a (-180..180) — angle_difference', ''),
  S('self.aimAtNearest(', 'self.aimAtNearest(name, maxTurn?, range?, smooth?)', '🎯 Turn its picture toward the nearest of a node in range; hands it back', "const t = self.aimAtNearest('Enemy', 6, 250)"),
  S('self.aimOff(', 'self.aimOff(x, y)', '🎯 How many degrees its picture points away from a point', 'if (self.aimOff(t.cx, t.cy) < 10) self.shoot("Bullet")'),
  S('self.shoot(', 'self.shoot(name, speed?, spread?, ahead?)', '🔫 Shoot a copy of a node where its picture points', "self.shoot('Bullet', 9, 0, 30)"),
  S('self.turnToward(', 'self.turnToward(angle, maxTurn?, smooth?)', '🔄 Turn its picture toward an angle, at most maxTurn ° a frame (smooth 0..1: a lerp)', 'self.turnToward(90, 4)'),
  S('self.faceStick(', "self.faceStick(which, maxTurn?, smooth?)", "🕹 Face the way a joystick points ('left' or 'right'), turning as fast as you say", "self.faceStick('left', 5)"),
  S('self.stickMove(', "self.stickMove(which, facing?)", "🕹 A joystick's push {x, y}: on the screen, or turned to where it faces (up = ahead, left/right = sidestep)", "const j = self.stickMove('left', true); self.x += j.x * 3"),
  S('self.steer(', 'self.steer(which, turn, power, friction, max, reverse?)', '🚗 Steer like a car / tank / Asteroids: left-right turn, up pushes ahead', "self.steer('left', 4, 0.15, 0.02, 6)"),
  G('game.joy2', 'game.joy2', '🕹 The RIGHT joystick: .x, .y from -1 to 1 (I J K L on a keyboard)', "self.faceStick('right', 6)"),
  S('self.directionTo(', 'self.directionTo(x, y)', 'The angle from its middle to a point (point_direction)', 'self.angle = self.directionTo(game.pointer.x, game.pointer.y)'),
  G('game.pointDirection(', 'game.pointDirection(x1, y1, x2, y2)', 'The angle from point A to point B (GameMaker’s point_direction)', 'game.pointDirection(self.cx, self.cy, game.pointer.x, game.pointer.y)'),
  G('game.pointDistance(', 'game.pointDistance(x1, y1, x2, y2)', 'The distance between two points (point_distance)', ''),
  G('game.pointer', 'game.pointer', 'The mouse / finger in the room: .x, .y (the last tap stays), .down', 'game.pointer.x'),
  S('self.walkSpeed', 'self.walkSpeed', '👣 How fast it walks by its own legs (px a frame): its stride × its steps a second', 'self.moveToward(x, y, self.walkSpeed)'),
  S('self.runSpeed', 'self.runSpeed', '👣 How fast it runs by its own legs (px a frame)', ''),
  S('self.walkToward(', "self.walkToward(name, 'walk' | 'run')", '👣 Walk toward the nearest of a node at its own pace (feet never slide)', "self.walkToward('Food', 'walk')"),
  S('self.walkTo(', "self.walkTo(x, y, 'walk' | 'run')", '👣 Walk toward a point at its own pace', "self.walkTo(400, 200)"),
  S('self.walkDir(', "self.walkDir(degrees, 'walk' | 'run')", '👣 Walk a way (0 right, 90 up) at its own pace', "self.walkDir(0, 'run')"),
  S('self.walkJoystick(', "self.walkJoystick('walk' | 'run', sideOnly?)", '👣 Walk by the joystick at its own pace', "self.walkJoystick('walk')"),
  S('self.bite(', 'self.bite()', '🐜 A live 3D bug snaps its jaws once', 'self.bite()'),
  S('self.jaws', 'self.jaws', '🐜 How open a bug\'s jaws are held, 0..1', 'self.jaws = 1'),
  S('self.feeding', 'self.feeding', '🐜 A bug works its jaws in small strokes while true', 'self.feeding = true'),
  S('self.moveToward(', 'self.moveToward(x, y, step)', 'Step toward a place (move_towards_point)', 'self.moveToward(game.pointer.x, game.pointer.y, 3)'),
  S('self.directionTo(', 'self.directionTo(x, y)', 'The direction from it to a place', 'self.direction = self.directionTo(other.cx, other.cy)'),
  S('self.movingDirection()', 'self.movingDirection()', 'The way it is really moving (null when still)'),
  S('self.keepInside()', 'self.keepInside()', 'Keep it inside the room'),
  S('self.touches(', 'self.touches(other)', 'Whether it touches another copy', "if (self.touches(game.nearest('Wall', self))) …"),
  S('self.setAlarm(', 'self.setAlarm(n, seconds)', '⏰ Alarm n (0–9) rings in this many seconds: "When alarm n rings" runs (alarm[n])', 'self.setAlarm(0, 2)'),
  S('self.cancelAlarm(', 'self.cancelAlarm(n)', '⏰ Stop alarm n ringing'),
  S('self.alarmLeft(', 'self.alarmLeft(n)', '⏰ Seconds left on alarm n (-1 off)'),
  S('self.age', 'self.age', 'Seconds since it was made'),
  S('self.burst(', 'self.burst(kind, count?, colour?)', '✨ Particles from its middle: sparks, smoke, confetti, hearts, stars, explosion, dust, bubbles, splash, leaves — or any emoji', "self.burst('confetti')"),
  S('self.followPath(', 'self.followPath(name, speed?, mode?)', '🛤 Follow a path of this room (path_start); mode \'once\', \'loop\' or \'back\'', "self.followPath('Path 1', 2, 'loop')"),
  S('self.stopPath()', 'self.stopPath()', '🛤 Stop following its path (path_end)'),
  S('self.onGround', 'self.onGround', '🧱 Standing on a solid tile this frame (its node: "Stops at solid tiles")', 'if (self.onGround && game.pointer.down) self.vspeed = -9'),
  S('self.onWall', 'self.onWall', '🧱 Against a solid tile\'s side this frame'),
  S('self.onCeiling', 'self.onCeiling', '🧱 Its head hit a solid tile this frame'),
  S('self.z', 'self.z', '🧊 Its height off the floor (3D rooms)'),
  S('self.zspeed', 'self.zspeed', '🧊 How fast it goes up (3D rooms); minus: down'),
  S('self.zgravity', 'self.zgravity', '🧊 How hard it\'s pulled down (3D rooms; 0.6 for "Stops at solid tiles")'),
  S('self.jump(', 'self.jump(power?)', '🧊 Jump up if it\'s standing on something (3D rooms)', 'if (game.pointer.down) self.jump(9)'),
  S('self.belly', 'self.belly', '🧍 A Character Builder character\'s belly, 0–200 %'),
  S('self.addBelly(', 'self.addBelly(amount)', '🧍 Grow (or shrink) her belly by some %', 'self.addBelly(1)'),
  S('self.setBelly(', 'self.setBelly(percent)', '🧍 Set her belly, 0–200 %', 'self.setBelly(50)'),
  S('self.setBust(', 'self.setBust(size)', '🧍 Bust size, -100 to 100'),
  S('self.setPregnant(', 'self.setPregnant(on)', '🧍 Pregnant or not', 'self.setPregnant(true)'),
  S('self.kicks', 'self.kicks', '🫀 How many of her baby\'s kicks show on her belly now, 0–3 (Live body on)'),
  S('self.pose', 'self.pose', '🧍 A pose held over its animation, by name (the animator\'s, or a person\'s from the Pose Builder); "" lets go', 'self.pose = "Hands on hips"'),
  S('self.holdPose(', 'self.holdPose(name)', '🧍 Hold a pose by name ("" lets go)', 'self.holdPose("Wave")'),
  S('self.playOver(', 'self.playOver(name)', '💪 Play a clip over the rest (one kept to some bones in the animator: a wave over a walk); "" stops it', 'self.playOver("Wave")'),
  S('self.markersHit', 'self.markersHit', '🔔 The markers its 3D clip reached this frame (set in the animator)', 'if (self.markersHit.includes("Footstep")) …'),
  S('self.liveBody', 'self.liveBody', '🫀 Her live body runs (true) or not (false): only while the game plays; off lets it go at once. Starts as the Look tab says', 'self.liveBody = true'),
  S('self.setLiveBody(', 'self.setLiveBody(on)', '🫀 Turn her live body on or off (as self.liveBody = …)', 'self.setLiveBody(false)'),
  S('self.handsOnBelly', 'self.handsOnBelly', '✋ How many of her hands went to a kick, 0–2'),
  S('self.kickMood', 'self.kickMood', '✋ How often her hand goes to a kick: auto, relaxed, balanced, busy', 'self.kickMood = "busy"'),
  S('self.kickTouch', 'self.kickTouch', '✋ Her hand goes to a kick (true) or not (false)', 'self.kickTouch = false'),
  S('self.wearOutfit(', 'self.wearOutfit(name)', '🧍 Put on one of the builder\'s outfits', "self.wearOutfit('her own')"),
  S('self.setHair(', 'self.setHair(style)', '🧍 A hairstyle id (\'none\': bald)'),
  S('self.setHairColour(', 'self.setHairColour(colour)', '🧍 Hair colour, \'#rrggbb\''),
  S('self.setEyeColour(', 'self.setEyeColour(colour)', '🧍 Eye colour, \'#rrggbb\''),
  S('self.setBeard(', 'self.setBeard(style)', '🧍 His facial hair'),
  // ---- the game (game.) ----
  G('game.score', 'game.score', 'The score', 'game.score += 10'),
  G('game.vars', 'game.vars', 'Game variables (or just the name: level)', 'game.vars.level += 1'),
  G('game.hud', 'game.hud', 'Your own line of text at the top', "game.hud = 'Wave ' + wave"),
  G('game.width', 'game.width', 'The room\'s width (room_width; bigger than the screen when the room is)'),
  G('game.height', 'game.height', 'The room\'s height (room_height)'),
  G('game.time', 'game.time', 'Seconds since the room started'),
  G('game.dt', 'game.dt', 'Seconds since the last frame (also just dt)'),
  G('game.pointer', 'game.pointer', 'The finger / mouse: .x, .y, .down', 'if (game.pointer.down) …'),
  G('game.joy', 'game.joy', 'The joystick: .x and .y from -1 to 1'),
  G('game.room', 'game.room', 'This room\'s name'),
  G('game.roomNumber', 'game.roomNumber', 'This room\'s number (1 the first)'),
  G('game.spawn(', 'game.spawn(name, x, y)', 'Make a new copy of a node (instance_create)', "game.spawn('Bug', 100, 50)"),
  // 🎱 physics
  S('self.makeBody(', 'self.makeBody({ kind, shape, bounce, friction, weight, gravity, path, thick })', '🎱 Make it a physics body: kind falls / fixed / moved, shape round / box / cup / path', "self.makeBody({ kind: 'falls', shape: 'round', bounce: 0.5 })"),
  S('self.dropBody(', 'self.dropBody()', '🎱 Take its physics body away', 'self.dropBody()'),
  S('self.setBody(', 'self.setBody({ bounce, friction, weight, gravity })', '🎱 Change its body while playing', 'self.setBody({ gravity: 0 })'),
  S('self.hasBody', 'self.hasBody', '🎱 Has it a physics body?', 'if (self.hasBody) …'),
  S('self.resting', 'self.resting', '🎱 Its body has come to rest (asleep)', 'if (self.resting) self.destroy()'),
  S('self.push(', 'self.push(dx, dy)', '💨 Add to its speed (px a frame): a kick, a flick', 'self.push(0, -8)'),
  S('self.pushToward(', 'self.pushToward(target, power)', '💨 Push toward a thing or a point (less than 0: away)', 'self.pushToward(game.pointer, 6)'),
  S('self.countTouching(', 'self.countTouching(node)', '👥 How many of a node touch it now', "self.vars.inCup = self.countTouching('Ball')"),
  G('game.copyOf(', 'game.copyOf(thing, n, spread)', '👯 n copies of a copy where it is, with its variables and body', 'game.copyOf(other, 2)'),
  G('game.firstTime(', 'game.firstTime(who, here)', '☝️ True only the first time who does this here (its copies too)', 'if (game.firstTime(other, self)) game.copyOf(other, 2)'),
  G('game.impact', 'game.impact', '💥 In 🎱 When it bumps into …: how hard they met (px a frame)', 'if (game.impact > 5) game.beep(200)'),
  G('game.physicsGravity', 'game.physicsGravity', '🎱 How hard the physics world pulls down (px a frame²)', 'game.physicsGravity = -0.2'),
  G('game.startBattle(', "game.startBattle(us, them, delay)", '⚔️ Start a turn battle of two teams (a copy’s team variable)', "game.startBattle('heroes', 'foes', 0.5)"),
  G('game.endTurn(', 'game.endTurn(who, after)', '⏭ End a unit’s turn (the next after `after` seconds)', 'game.endTurn(self, 0.6)'),
  G('game.turn', 'game.turn', '⚔️ Whose turn it is (null: none)', 'if (game.turn === self) …'),
  G('game.round', 'game.round', '⚔️ The battle’s round (1 the first)', "game.message('Round ' + game.round)"),
  G('game.battleOver', 'game.battleOver', "⚔️ '' going on, 'won' or 'lost'", "if (game.battleOver === 'won') …"),
  G('game.pickUnit(', "game.pickUnit(from, how, side)", '🎯 A foe or ally: front, random, weakest, strongest, hurt', "const t = game.pickUnit(self, 'weakest')"),
  G('game.tappedUnit(', "game.tappedUnit(from, side)", '👆 The foe (or ally) under the last tap', 'const t = game.tappedUnit(self)'),
  S('self.strike(', "self.strike(target, amount, how, shot)", "⚔️ Hit a unit: 'lunge', 'shoot' or 'now'", "self.strike(game.pickUnit(self), attack, 'lunge')"),
  S('self.heal(', 'self.heal(target, amount)', '💚 Heal a unit (never past its hpMax)', 'self.heal(self, 3)'),
  S('self.lunge(', 'self.lunge(target, seconds)', '🤺 Dash at a thing and back', 'self.lunge(other, 0.4)'),
  S('self.myTurn', 'self.myTurn', '⚔️ Is it this unit’s turn?', 'if (self.myTurn) …'),
  G('game.all(', 'game.all(name)', 'Every copy of a node, as a list', "for (const b of game.all('Bug')) b.destroy()"),
  G('game.count(', 'game.count(name)', 'How many copies of a node there are (instance_number)', "if (game.count('Bug') === 0) game.nextRoom()"),
  G('game.nearest(', 'game.nearest(name, from)', 'The nearest copy of a node (instance_nearest)', "const e = game.nearest('Enemy', self)"),
  G('game.destroyAll(', 'game.destroyAll(name)', 'Remove every copy of a node'),
  G('game.varOf(', 'game.varOf(node, name)', 'Another node\'s variable', "game.varOf('Player', 'hp')"),
  G('game.setVarOf(', 'game.setVarOf(node, name, value)', 'Set a variable on every copy of a node', "game.setVarOf('Bug', 'speed', 2)"),
  G('game.message(', 'game.message(text, seconds?)', 'Show a message for a moment', "game.message('Level up!', 2)"),
  G('game.beep(', 'game.beep(pitch?, length?)', 'A beep (pitch in Hz, length in seconds)', 'game.beep(880, 0.08)'),
  G('game.playSound(', 'game.playSound(name, volume?, pitch?)', '🔊 Play one of your sounds (audio_play_sound); volume 0–1, pitch 1 its own', "game.playSound('Coin')"),
  G('game.loopSound(', 'game.loopSound(name, volume?, pitch?)', '🔊 Play a sound over and over (loop)', "game.loopSound('Engine', 0.5)"),
  G('game.stopSound(', 'game.stopSound(name?)', '🔊 Stop a sound, or every sound with no name (audio_stop_sound)', "game.stopSound('Engine')"),
  G('game.soundPlaying(', 'game.soundPlaying(name)', '🔊 Whether a sound is playing (audio_is_playing)', "if (!game.soundPlaying('Engine')) …"),
  G('game.playMusic(', 'game.playMusic(name, fade?, volume?)', '🎵 Music: one track, looping; a new one crossfades in', "game.playMusic('Theme', 2)"),
  G('game.stopMusic(', 'game.stopMusic(fade?)', '🎵 Stop the music, fading out (seconds)', 'game.stopMusic(1)'),
  G('game.music', 'game.music', '🎵 The music playing now (\'\' none)'),
  G('game.burst(', 'game.burst(kind, x, y, count?, colour?)', '✨ Particles at a place (effect_create)', "game.burst('explosion', other.cx, other.cy)"),
  G('game.tileAt(', 'game.tileAt(x, y)', '🧱 The tile at a place: its name (\'\' none) (tilemap_get_at_pixel)', "if (game.tileAt(self.cx, self.y + self.h + 1) === 'Lava') …"),
  G('game.solidAt(', 'game.solidAt(x, y)', '🧱 Whether the tile at a place is solid'),
  G('game.setTile(', 'game.setTile(x, y, name)', '🧱 Paint a tile there (\'\' rubs it out) — this play only', "game.setTile(self.cx, self.cy, '')"),
  G('game.isA(', 'game.isA(copy, name)', '🧩 Whether a copy is that node or its child (object_is_ancestor)', "if (game.isA(other, 'Enemy')) …"),
  G('game.debug', 'game.debug', '🐞 The debug view on or off (the 🐞 button while playing)'),
  G('game.groundAt(', 'game.groundAt(x, y)', '🧊 The ground\'s height at a place in a 3D room (a tile\'s top, a ramp)'),
  G('game.camera.yaw', 'game.camera.yaw', '🧊 A 3D room\'s camera turn round (degrees); .pitch its tilt down, .distance how far', 'game.camera.yaw += 1'),
  G('game.groundKind(', 'game.groundKind(x, y)', '⛰ The ground painted there: \'grass\', \'sand\', \'water\', \'lava\'… (\'\' the floor)', "if (game.groundKind(self.cx, self.cy) === 'water') self.hspeed *= 0.9"),
  G('game.is3d', 'game.is3d', '🧊 Whether this room is played in 3D'),
  G('game.camera.follow(', 'game.camera.follow(who, smooth?)', '🎥 The camera follows a node (its name, or self); smooth 0 snaps, 0.9 drifts', "game.camera.follow('Player')"),
  G('game.camera.moveTo(', 'game.camera.moveTo(x, y)', '🎥 The camera to a place (its top-left in the room), following nothing', 'game.camera.moveTo(0, 0)'),
  G('game.camera.shake(', 'game.camera.shake(strength?, seconds?)', '🎥 Shake the screen', 'game.camera.shake(10, 0.3)'),
  G('game.camera.zoom', 'game.camera.zoom', '🎥 How close: 1 the screen\'s size, 2 twice as close', 'game.camera.zoom = 1.5'),
  G('game.camera.x', 'game.camera.x', '🎥 The camera\'s left edge in the room (view_xview); .y its top'),
  G('game.camera.width', 'game.camera.width', '🎥 How much of the room it shows across (view_wview); .height down'),
  G('game.viewW', 'game.viewW', 'The screen\'s width in game pixels (game.width is the room\'s)'),
  G('game.volume', 'game.volume', '🔊 Everything\'s volume, 0–1 (audio_master_gain)', 'game.volume = 0.5'),
  G('game.say(', 'game.say(text, speaker?)', 'A story line now', "game.say('Hello!', 'Kim')"),
  G('game.playStory(', 'game.playStory(name)', 'Play one of your stories'),
  G('game.gotoRoom(', 'game.gotoRoom(name, how?)', 'Go to a room (how: fade, wipe, iris, slide, zoom, crossfade, cut)', "game.gotoRoom('Room 2', 'fade')"),
  G('game.nextRoom(', 'game.nextRoom(how?)', 'Go to the next room (room_goto_next)'),
  G('game.restartRoom(', 'game.restartRoom(how?)', 'Start this room again (room_restart)'),
  G('game.win(', 'game.win(text?)', 'You win! (and saves)'),
  G('game.gameOver(', 'game.gameOver(text?)', 'Game over (and saves)'),
  G('game.restart()', 'game.restart()', 'Start the whole game again (game_restart)'),
  G('game.saveGame()', 'game.saveGame()', '💾 Save the game on this device'),
  G('game.eraseSave()', 'game.eraseSave()', 'Forget the saved game'),
  G('game.pointDirection(', 'game.pointDirection(x1, y1, x2, y2)', 'Direction from one place to another (point_direction)'),
  G('game.lengthdirX(', 'game.lengthdirX(length, dir)', 'How far across a length goes in a direction (lengthdir_x)'),
  G('game.lengthdirY(', 'game.lengthdirY(length, dir)', 'How far down a length goes in a direction (lengthdir_y)'),
  G('game.random(', 'game.random(min, max)', 'Any number between (also just random)'),
  G('game.irandom(', 'game.irandom(min, max)', 'A whole number between, both included (also just irandom)'),
  // ---- also there ----
  G('game.spawnOnGrid(', "game.spawnOnGrid(node, board, col, row, shape?, 'random' | 'first' | '')", '🔲 Make a copy on a board (null when there’s no room)', "game.spawnOnGrid('Ant', 'Bag', 0, 0, 'X/X', 'random')"),
  G('game.placeOnGrid(', 'game.placeOnGrid(piece, board, col, row, shape?)', '🔲 Put a piece on a board, if it fits (true when it did)', "game.placeOnGrid(self, 'Bag', 2, 1)"),
  G('game.takeOffGrid(', 'game.takeOffGrid(piece)', '🔲 Take a piece off its grid', 'game.takeOffGrid(self)'),
  G('game.turnPiece(', 'game.turnPiece(piece, turns)', '🔲 Turn a piece on its grid, if it fits', 'game.turnPiece(self, 1)'),
  G('game.reshapePiece(', 'game.reshapePiece(piece, shape)', '🔲 Another shape where it is, if it fits', "game.reshapePiece(self, '2x2')"),
  G('game.setCell(', "game.setCell(board, col, row, 'open' | 'locked' | 'none')", '🔲 Open, lock or take away a cell', "game.setCell('Bag', 3, 0, 'open')"),
  G('game.addArea(', 'game.addArea(board, shape, col, row)', '🔲 Open a shape’s cells (new area)', "game.addArea('Bag', 'L', 4, 0)"),
  G('game.cellState(', 'game.cellState(board, col, row)', "🔲 'open', 'locked' or 'none'", "game.cellState('Bag', 0, 0)"),
  G('game.pieceAt(', 'game.pieceAt(board, col, row)', '🔲 The piece on a cell (null: none)', "game.pieceAt('Bag', 0, 0)"),
  G('game.gridSpot(', 'game.gridSpot(board, shape, random?)', '🔲 Where a shape fits ({ col, row }), or null', "game.gridSpot('Bag', 'L')"),
  G('game.gridFits(', 'game.gridFits(board, shape, col, row)', '🔲 Whether a shape fits there', "game.gridFits('Bag', '2x1', 0, 0)"),
  G('game.cell', 'game.cell', '🔲 The cell last tapped: { col, row, state }', 'game.cell.col'),
  S('self.grid', 'self.grid', '🔲 A board’s grid: .cols, .rows, .cell, .pieces, .count("open")', 'self.grid.pieces.size'),
  S('self.neighbours', 'self.neighbours', '🔲 Pieces touching it: [{ piece, sides, edges }]', 'self.neighbours.length'),
  S('self.gridCol', 'self.gridCol / self.gridRow', '🔲 Its column and row on its grid (-1: not on one)', ''),
  S('self.gridShape', 'self.gridShape', '🔲 Its shape on its grid, as text', ''),
  S('self.board', 'self.board', '🔲 The board it’s on', ''),
  S('self.placeAt(', 'self.placeAt(col, row, board?)', '🔲 Move it on its grid, if it fits', 'self.placeAt(0, 0)'),
  S('self.turnOnGrid(', 'self.turnOnGrid(turns)', '🔲 Turn it on its grid, if it fits', 'self.turnOnGrid(1)'),
  G('game.shape(', 'game.shape(nameOrText)', '🧩 A shape: .cells [{x, y}], .w, .h, .count, .text ("XX/X.")', "game.shape('L').count"),
  G('game.turnShape(', 'game.turnShape(shape, turns)', '🧩 Turned a quarter clockwise (-1 back, 2 half); .text to keep it', "piece = game.turnShape(piece, 1).text"),
  G('game.flipShape(', "game.flipShape(shape, 'x' | 'y')", '🧩 Mirrored left-right (x) or upside down (y)', "piece = game.flipShape(piece, 'x').text"),
  G('game.shapeNames', 'game.shapeNames', '🧩 Every shape’s name (yours, then the starters)', 'piece = pick(game.shapeNames)'),
  { insert: 'draw.shape(', label: 'draw.shape(shape, x, y, cell?, colour?)', desc: '🧩 A shape’s cells (in a Draw event)', kind: 'global', example: "draw.shape(piece, self.x, self.y, 40, '#fc3')" },
  G('game.dropLoot(', 'game.dropLoot(from, x, y, count?, { scatter, nothing, always, pop }?)', '🎁 Drop loot round a place: picks from a 🎲 table or a list with chances; the copies made come back', "game.dropLoot('Coin 60, Gem 30, Heart 10', self.cx, self.cy, 3)"),
  G('game.lootPick(', 'game.lootPick(from)', '🎁 One pick of loot: a node’s name, or \'\' for nothing', "const prize = game.lootPick('Chest loot')"),
  G('game.listOf(', 'game.listOf(name, self?)', '📋 The list a variable holds (made one if it isn’t)', "game.listOf('bag', self).push('🐜')"),
  { insert: 'pick(', label: 'pick(list)', desc: '📋 A random item of a list', kind: 'global', example: 'const card = pick(deck)' },
  { insert: 'shuffle(', label: 'shuffle(list)', desc: '📋 Shuffle a list in place', kind: 'global', example: 'shuffle(deck)' },
  G('game.takeFrom(', "game.takeFrom(list, n | 'random')", '📋 Take item number n out of a list (1 first, -1 last) and hand it back', 'const top = game.takeFrom(deck, 1)'),
  { insert: 'pickFrom(', label: 'pickFrom(table)', desc: '🎲 One entry of a random table, by its weights', kind: 'global', example: "const prize = pickFrom('Summon')" },
  G('game.setWeight(', 'game.setWeight(table, entry, weight)', '🎲 Change an entry’s weight while playing (0: never)', "game.setWeight('Summon', 'Queen', 5)"),
  G('game.pickWeighted(', 'game.pickWeighted(list, weights)', '🎲 A weighted pick from a list, its weights in another list', "game.pickWeighted(['a', 'b'], [3, 1])"),
  G('game.fps', 'game.fps', '⏱ Frames a second now (fps_real)', 'if (game.fps < 30) return'),
  G('game.fpsAverage', 'game.fpsAverage', '⏱ Frames a second over the last 3 seconds', 'game.hud = Math.round(game.fpsAverage) + " fps"'),
  G('game.fpsLow', 'game.fpsLow', '⏱ The slow moments: the worst 5% of the last 3 seconds', ''),
  G('game.quality', 'game.quality', "⏬ 'high' or 'low' (lighter particles and 3D models); Automatic quality sets it", "if (game.quality === 'low') return"),
  G('game.countIs(', 'game.countIs(name, cmp, n)', 'How many of a node, compared', "if (game.countIs('Ant', '<', 30)) game.spawn('Ant', 100, 100)"),
  G('game.lives', 'game.lives', '❤️ Lives left (hearts at the top)', 'game.lives -= 1'),
  G('game.changeLives', 'game.changeLives(n)', '❤️ Lives up or down by n -- a life lost is safe for a second after (touching a spike every frame takes one)', 'game.changeLives(-1)'),
  G('game.health', 'game.health', '💚 Health, 0..game.healthMax', 'game.health -= 10'),
  G('game.ask(', 'game.ask(question, variable)', '⌨️ Ask the player to type something; the answer goes in game.vars[variable]', "game.ask('Your name?', 'playerName')"),
  G('game.saveSlot(', 'game.saveSlot(n)', '💾 Keep the whole game as it is in slot n', 'game.saveSlot(1)'),
  G('game.loadSlot(', 'game.loadSlot(n)', '📂 Back to what slot n kept', 'game.loadSlot(1)'),
  G('game.hasSlot(', 'game.hasSlot(n)', '💾 Whether slot n has a save', 'if (game.hasSlot(1)) game.loadSlot(1)'),
  { insert: 'draw.rect(', label: 'draw.rect(x, y, w, h, colour, filled?)', desc: '🖌 A box (in a Draw event)', kind: 'global', example: "draw.rect(self.x, self.y, self.w, self.h, '#ff0', false)" },
  { insert: 'draw.circle(', label: 'draw.circle(x, y, r, colour, filled?)', desc: '🖌 A circle (in a Draw event)', kind: 'global', example: "draw.circle(self.cx, self.cy, 60, '#6cf', false)" },
  { insert: 'draw.line(', label: 'draw.line(x1, y1, x2, y2, colour, width?)', desc: '🖌 A line (in a Draw event)', kind: 'global', example: "draw.line(self.cx, self.cy, game.pointer.x, game.pointer.y, '#fff')" },
  { insert: 'draw.text(', label: 'draw.text(text, x, y, colour?, size?, align?)', desc: '🖌 Text (in a Draw event)', kind: 'global', example: "draw.text('HP ' + hp, self.x, self.y - 20)" },
  { insert: 'draw.bar(', label: 'draw.bar(x, y, w, h, value, max, colour?, back?)', desc: '🖌 A bar: health, stamina, a timer (in a Draw event)', kind: 'global', example: 'draw.bar(self.x, self.y - 10, self.w, 6, hp, 100)' },
  { insert: 'draw.sprite(', label: 'draw.sprite(objectName, x, y, w?, h?)', desc: '🖌 A node\'s picture (in a Draw event)', kind: 'global', example: "draw.sprite('Coin', 20, 60, 24, 24)" },
  { insert: 'draw.alpha', label: 'draw.alpha', desc: '🖌 See-through from here on (1 solid)', kind: 'global', example: 'draw.alpha = 0.5' },
  { insert: 'random(', label: 'random(min, max)', desc: 'Any number between (random_range)', kind: 'global', example: 'self.x = random(0, game.width)' },
  { insert: 'irandom(', label: 'irandom(min, max)', desc: 'A whole number between, both included (irandom_range)', kind: 'global', example: 'irandom(1, 6)' },
  { insert: 'dt', label: 'dt', desc: 'Seconds since the last frame', kind: 'global', example: 'self.x += 60 * dt' },
  { insert: 'other', label: 'other', desc: 'The thing touched (in "When touching"); has the same .x, .destroy()…', kind: 'global', example: 'other.destroy()' },
  { insert: 'self', label: 'self', desc: 'This node (its copy running the code)', kind: 'global' },
  { insert: 'game', label: 'game', desc: 'The whole game: score, rooms, spawning…', kind: 'global' },
  { insert: 'Math.', label: 'Math.', desc: 'Maths: Math.abs, Math.floor, Math.min, Math.max, Math.sin…', kind: 'global' },
  { insert: 'Math.abs(', label: 'Math.abs(n)', desc: 'Without its minus sign (abs)', kind: 'global' },
  { insert: 'Math.floor(', label: 'Math.floor(n)', desc: 'Rounded down (floor)', kind: 'global' },
  { insert: 'Math.round(', label: 'Math.round(n)', desc: 'Rounded (round)', kind: 'global' },
  { insert: 'Math.min(', label: 'Math.min(a, b…)', desc: 'The smallest (min)', kind: 'global' },
  { insert: 'Math.max(', label: 'Math.max(a, b…)', desc: 'The biggest (max)', kind: 'global' },
  { insert: 'Math.sin(', label: 'Math.sin(radians)', desc: 'Sine (radians; × Math.PI / 180 for degrees)', kind: 'global' },
  { insert: 'Math.cos(', label: 'Math.cos(radians)', desc: 'Cosine (radians)', kind: 'global' },
  { insert: 'Math.hypot(', label: 'Math.hypot(x, y)', desc: 'Length of a line across and down', kind: 'global' },
  { insert: 'Math.PI', label: 'Math.PI', desc: 'π (3.14159…)', kind: 'global' },
  // ---- 🐜 wander, 🤲 carry, 🐦 flock, 🌊 smooth random ----
  S('self.tankDrive(', 'self.tankDrive(stick?, speed?, turn?, mode?)', '🛡 Turn on the spot and drive: \'point\' where to go, \'tank\' controls, or \'auto\'', "self.tankDrive('left', 2, 3, 'auto')"),
  S('self.pathTo(', 'self.pathTo(target, speed?, eightWays?)', '🧭 Go along the cheapest way to a node or {x, y} through the room’s tiles (solid ones are walls)', "self.pathTo('Player', 2);"),
  G('game.findPath(', 'game.findPath(x1, y1, x2, y2, eightWays?)', '🧭 The way between two places through the tiles: a list of {x, y} (the cells’ middles), [] if none', 'const way = game.findPath(self.x, self.y, 400, 300);'),
  G('game.stick(', "game.stick('name')", "🕹 A joystick's push {x, y} (-1..1): 'left', 'right', or a 🕹 joystick piece's own name", "const a = game.stick('Aim');"),
  S('self.stickMove(', 'self.stickMove(stick?, up?)', "🧭 A stick's push as a way in the room: up the 'screen' (false), the 'room', where it faces (true) -- or the joystick's own setting", "const j = self.stickMove('left');"),
  G('game.camera.recentre(', 'game.camera.recentre()', '🎯 The camera straight back on what it follows (a two-finger look, the look-ahead let go of)', 'game.camera.recentre();'),
  G('game.camera.turn', 'game.camera.turn', "🧭 'north' (north up) or 'node' (turned so what it follows points up)", "game.camera.turn = 'node'"),
  S('self.attachTo(', "self.attachTo(node, { point, turn, scale, draw, dies }) or (node, ahead?, left?, turns?, dies?)", '🔗 Ride on another copy (a turret on a tank) -- on one of its 📍 points: kept there as it moves, turns and grows', "self.attachTo(Hull, { point: 'Turret', turn: false })"),
  S('self.detach()', 'self.detach()', '🔗 Get off what it rides on (it stays where it is)'),
  S('self.parentNode', 'self.parentNode', '🔗 What it rides on (null: nothing)'),
  S('self.children', 'self.children', '🔗 The copies riding on it', 'for (const c of self.children) c.detach()'),
  S('self.isRiding(', "self.isRiding('Hull')", '🔗 Riding on that node (or, left out, on anything)?'),
  S('self.pointAt(', "self.pointAt('Muzzle')", '📍 Where one of its points is in the room now: { x, y, angle } ("" : its pivot)', "const m = self.pointAt('Muzzle')"),
  S('self.spawnAt(', "self.spawnAt(node, point, speed?, turn?, spread?)", '📍 Make a copy at one of my points, its pivot there, facing my way', "self.spawnAt('Shell', 'Muzzle', 10)"),
  S('self.jumpToPoint(', "self.jumpToPoint(node, point)", '📍 Put me (my pivot) on another copy\'s point, once', "self.jumpToPoint(Door, 'Spawn')"),
  S('self.joinTo(', "self.joinTo(node, { kind, point, length })", '🪢 Hang from its point by a rope, a pin or a spring', "self.joinTo(Crane, { kind: 'rope', point: 'Hook', length: 120 })"),
  S('self.unjoin()', 'self.unjoin()', '🪢 Let go of its joint'),
  S('self.joint', 'self.joint', '🪢 Its joint: { to, kind, length, … } (null: none)'),
  S('self.detach(', 'self.detach()', '🔗 Get off what I ride on'),
  S('self.lockTurn(', 'self.lockTurn(on)', '🔐 Lock my turn to what I ride on (true), 🔓 unlock (false), or \'toggle\'', "self.lockTurn('toggle')"),
  S('self.ready(', 'self.ready(name, seconds)', '⏳ True at most once every so many seconds (a reload)', "if (self.ready('fire', 0.5)) self.shoot('Shell', 9);"),
  S('self.trail(', 'self.trail(mark?, gap?, seconds?, size?)', '👣 Leave fading marks as I move (empty: tyre tracks)', "self.trail('🐾', 18, 4)"),
  S('self.heading', 'self.heading', 'Which way it points (its angle, or the way it moves)'),
  S('self.wander(', 'self.wander(speed, turn, stay?, radius?, home?)', '🐜 A searching walk: smooth random turns; stay \'room\', \'home\' or \'free\'', "self.wander(1, 4, 'room')"),
  S('self.pickUp(', 'self.pickUp(node, range?, ahead?)', '🤲 Pick up the nearest one within range: it rides along with me', 'self.pickUp(Food, 30)'),
  S('self.drop(', 'self.drop()', '🤲 Put down what I carry'),
  S('self.deliver(', 'self.deliver()', '🤲 What I carry is used up (gone)'),
  S('self.isCarrying(', 'self.isCarrying(node?)', '🤲 Am I carrying something (of this node)?', 'if (self.isCarrying(Food)) …'),
  S('self.carrying', 'self.carrying', '🤲 What I carry (null: nothing)'),
  S('self.flock(', 'self.flock(node, toward?, speed?, spread?)', '🐦 Move with the others of a node, kept apart, toward something (player, a node)', 'self.flock(Guard, player, 2, 24)'),
  S('self.noise(', 'self.noise(min, max, speed?, lane?)', '🌊 Smooth random between min and max, drifting over time (Perlin-style)', 'self.speed = self.noise(1, 3, 0.5)'),
  { insert: 'wobble(', label: 'wobble(min, max, speed?, lane?)', desc: '🌊 Smooth random for me, drifting over time (lane: another stream, so x and y differ)', kind: 'global', example: 'x = 200 + wobble(-50, 50, 0.3)' },
  S('self.state', 'self.state', '🔀 Its state now (search, carry…)', "if (self.state === 'carry') …"),
  G('game.setState(', 'game.setState(who, state)', '🔀 Put it in a state (its leave / enter events ring)', "game.setState(self, 'carry')"),
  // ---- 🏷️ nodes, IDs, 🌐 global and the finders (names.ts) ----
  { insert: 'global.', label: 'global.', desc: '🌐 The game’s variables, shared by everything (global.range)', kind: 'global', example: 'global.range += 10' },
  { insert: 'other.', label: 'other.', desc: 'The one I hit (or an If found): other.hp, other.x…', kind: 'global', example: 'other.hp -= 1' },
  { insert: 'player', label: 'player', desc: '🎮 The copy the player controls now (player.hp, player.x) — in UI too: {player.hp}', kind: 'global', example: 'if (player.hp < 1) game.controlStep(1);' },
  { insert: 'game.takeControl(', label: 'game.takeControl(who)', desc: '🎮 The player controls it now: a copy, an ID, a node (its nearest), or \'next\' / \'previous\'', kind: 'game', example: 'game.takeControl(Player_Ship1)' },
  { insert: 'game.controlStep(', label: 'game.controlStep(by)', desc: '🎮 Control the next (1) or previous (-1) playable copy', kind: 'game', example: 'game.controlStep(1)' },
  { insert: 'game.controlled', label: 'game.controlled', desc: '🎮 The copy the player controls now (or null)', kind: 'game' },
  { insert: 'game.players', label: 'game.players', desc: '🎮 Every playable copy (nodes ticked 🎮 Playable)', kind: 'game', example: 'for (const p of game.players) p.hp += 1;' },
  { insert: 'self.isControlled', label: 'self.isControlled', desc: '🎮 Is the player controlling me now?', kind: 'self', example: 'if (!self.isControlled) { /* AI */ }' },
  { insert: 'nearest(', label: 'nearest(node, range?)', desc: 'The nearest copy of a node (or a list: nearest(global.debris))', kind: 'global', example: 'nearest(Rock).hp -= 1' },
  { insert: 'farthest(', label: 'farthest(node, range?)', desc: 'The copy furthest from me', kind: 'global', example: 'farthest(Rock)' },
  { insert: 'randomOne(', label: 'randomOne(node, range?)', desc: 'One copy at random', kind: 'global', example: 'randomOne(Rock).destroy()' },
  // ---- 🟢 GameMaker's own words (they work as written) ----
  { insert: 'instance_destroy(', label: 'instance_destroy(who?)', desc: 'GML: destroy me (or who: other, Ship1, a node: every copy)', kind: 'gml', example: 'if (hp < 1) instance_destroy();' },
  { insert: 'instance_exists(', label: 'instance_exists(node)', desc: 'GML: is there one (a node, or an ID still there)?', kind: 'gml', example: 'if (instance_exists(Player_Ship1)) …' },
  { insert: 'instance_number(', label: 'instance_number(node)', desc: 'GML: how many copies', kind: 'gml', example: 'if (instance_number(Rock) == 0) room_restart();' },
  { insert: 'instance_nearest(', label: 'instance_nearest(x, y, node)', desc: 'GML: the copy nearest a point', kind: 'gml', example: 'instance_nearest(x, y, Rock)' },
  { insert: 'instance_furthest(', label: 'instance_furthest(x, y, node)', desc: 'GML: the copy furthest from a point', kind: 'gml' },
  { insert: 'instance_create_layer(', label: 'instance_create_layer(x, y, layer, node)', desc: 'GML: make a copy (the layer is left as it is)', kind: 'gml', example: "instance_create_layer(x, y, 'Instances', Bullet)" },
  { insert: 'instance_place(', label: 'instance_place(x, y, node)', desc: 'GML: the copy I’d touch if I were at x, y', kind: 'gml' },
  { insert: 'place_meeting(', label: 'place_meeting(x, y, node)', desc: 'GML: would I touch one at x, y?', kind: 'gml', example: 'if (!place_meeting(x + 4, y, Wall)) x += 4;' },
  { insert: 'distance_to_object(', label: 'distance_to_object(node)', desc: 'GML: how far to the nearest one', kind: 'gml', example: 'if (distance_to_object(Rock) < range) …' },
  { insert: 'distance_to_point(', label: 'distance_to_point(x, y)', desc: 'GML: how far to a point', kind: 'gml' },
  { insert: 'point_distance(', label: 'point_distance(x1, y1, x2, y2)', desc: 'GML: how far apart two points are', kind: 'gml' },
  { insert: 'point_direction(', label: 'point_direction(x1, y1, x2, y2)', desc: 'GML: the angle from one point to another', kind: 'gml' },
  { insert: 'lengthdir_x(', label: 'lengthdir_x(len, dir)', desc: 'GML: how far across, going len at dir', kind: 'gml' },
  { insert: 'lengthdir_y(', label: 'lengthdir_y(len, dir)', desc: 'GML: how far down, going len at dir', kind: 'gml' },
  { insert: 'keyboard_check(', label: 'keyboard_check(key)', desc: 'GML: is a key held? (vk_left, ord("W"))', kind: 'gml', example: 'if (keyboard_check(vk_left)) x -= 4;' },
  { insert: 'keyboard_check_pressed(', label: 'keyboard_check_pressed(key)', desc: 'GML: was a key just pressed?', kind: 'gml', example: 'if (keyboard_check_pressed(vk_space)) …' },
  { insert: 'keyboard_check_released(', label: 'keyboard_check_released(key)', desc: 'GML: was a key just let go?', kind: 'gml' },
  { insert: 'random_range(', label: 'random_range(min, max)', desc: 'GML: a random number', kind: 'gml' },
  { insert: 'irandom_range(', label: 'irandom_range(min, max)', desc: 'GML: a random whole number', kind: 'gml' },
  { insert: 'choose(', label: 'choose(a, b, c…)', desc: 'GML: one of these at random', kind: 'gml', example: "choose('Rock', 'Pebble')" },
  { insert: 'clamp(', label: 'clamp(value, min, max)', desc: 'GML: kept between min and max', kind: 'gml' },
  { insert: 'lerp(', label: 'lerp(a, b, amount)', desc: 'GML: part of the way from a to b', kind: 'gml' },
  { insert: 'show_debug_message(', label: 'show_debug_message(text)', desc: 'GML: write to the 🐞 log', kind: 'gml' },
  { insert: 'room_restart(', label: 'room_restart()', desc: 'GML: start this room again', kind: 'gml' },
  { insert: 'room_goto_next(', label: 'room_goto_next()', desc: 'GML: go to the next room', kind: 'gml' },
  { insert: 'game_restart(', label: 'game_restart()', desc: 'GML: start the game again', kind: 'gml' },
  { insert: 'if () {\n  \n}', label: 'if (…) { }', desc: 'Do it only when something is true', kind: 'keyword', example: 'if (self.vars.hp <= 0) self.destroy()' },
  { insert: 'else {\n  \n}', label: 'else { }', desc: 'Otherwise', kind: 'keyword' },
  { insert: 'for (const it of game.all(\'\')) {\n  \n}', label: 'for (const it of game.all(…))', desc: 'Do it for every copy of a node (with)', kind: 'keyword' },
  { insert: 'for (let i = 0; i < 10; i++) {\n  \n}', label: 'for (let i = 0; i < 10; i++)', desc: 'Do it a number of times (repeat)', kind: 'keyword' },
  { insert: 'const ', label: 'const name = …', desc: 'A name for a value inside this event (var)', kind: 'keyword' },
  { insert: 'let ', label: 'let name = …', desc: 'A name for a value that can change, inside this event', kind: 'keyword' },
  { insert: 'return', label: 'return', desc: 'Stop the rest of this event (exit)', kind: 'keyword' },
];

/** The words a project's own things add (its objects, variables, rooms, stories), as they are now. */
function projectItems(): HelpItem[] {
  const p = state.project;
  const out: HelpItem[] = [];
  for (const o of p.objects) out.push({ insert: o.name, label: o.name, desc: `Your node ${o.sprite.emoji ?? ''}`.trim(), kind: 'object', example: `game.spawn('${o.name}', 100, 100)` });
  // 🔷 nodes and 🏷️ IDs, typed as they are (no quotes): Ship.range, Player_Ship1.hp, [Rock, Pebble]
  for (const o of p.objects) out.push({ insert: codeName(o.name), label: codeName(o.name), desc: `${o.sprite.emoji ?? '🔷'} Node: all its copies (${codeName(o.name)}.x…)`, kind: 'node', example: `nearest(${codeName(o.name)})` });
  for (const r of roomsOf(p)) for (const i of r.scene) if (i.name) {
    const o = p.objects.find((n) => n.id === i.objectId);
    out.push({ insert: i.name, label: i.name, desc: `🏷️ One ${o?.name ?? 'copy'}, placed in ${r.name}`, kind: 'id', example: `${i.name}.x` });
  }
  out.push(...varItems());
  for (const r of roomsOf(p)) out.push({ insert: r.name, label: r.name, desc: 'Your room', kind: 'room', example: `game.gotoRoom('${r.name}')` });
  for (const a of p.assets) if (a.mime.startsWith('audio/')) out.push({ insert: a.name, label: a.name, desc: 'Your sound 🔊', kind: 'sound', example: `game.playSound('${a.name}')` });
  for (const n of new Set(roomsOf(p).flatMap((r) => (r.paths ?? []).map((x) => x.name)))) out.push({ insert: n, label: n, desc: 'Your path 🛤', kind: 'path', example: `self.followPath('${n}', 2)` });
  for (const t of p.tiles ?? []) out.push({ insert: t.name, label: t.name, desc: `Your tile ${t.emoji ?? ''}${t.solid ? ' (solid)' : ''}`, kind: 'tile', example: `game.tileAt(self.cx, self.cy) === '${t.name}'` });
  for (const id of Object.keys(PARTICLE_LOOKS)) out.push({ insert: id, label: id, desc: `Particles: ${PARTICLE_LOOKS[id].label}`, kind: 'particle', example: `self.burst('${id}')` });
  for (const s of p.stories ?? []) out.push({ insert: s.name, label: s.name, desc: 'Your story', kind: 'story', example: `game.playStory('${s.name}')` });
  return out;
}

/** 🔢 Every variable the game uses, with whose it is (and ⚠️ an own one that hides a global of the same name). */
function varItems(): HelpItem[] {
  const p = state.project;
  const sel = p.objects.find((o) => o.id === state.selectedObjectId);
  const vs = knownVars(p);
  const globals = new Set(vs.filter((v) => v.global).map((v) => v.name));
  const start = (v: { start?: unknown }) => (v.start === undefined ? '' : `, starts ${JSON.stringify(v.start)}`);
  const out: HelpItem[] = [];
  for (const v of vs) {
    if (v.global) {
      const hidden = vs.some((o) => !o.global && o.name === v.name && o.node === sel?.name);
      out.push({ insert: hidden ? `global.${v.name}` : v.name, label: `global.${v.name}`, desc: `🌐 global: everyone’s${start(v)}`, kind: 'variable', example: `global.${v.name} += 1` });
    } else {
      const node = p.objects.find((o) => o.name === v.node);
      const mine = node === sel;
      const clash = globals.has(v.name) ? ` ⚠️ hides 🌐 global.${v.name} in ${v.node}’s code` : '';
      out.push({ insert: mine ? v.name : `${codeName(v.node ?? '')}.${v.name}`, label: mine ? v.name : `${codeName(v.node ?? '')}.${v.name}`, desc: `${node?.sprite.emoji ?? '🔷'} ${v.node}’s own${mine ? ' (self)' : ''}${start(v)}${clash}`, kind: 'variable' });
    }
  }
  return out;
}
/** After a dot: what that one has (global.: the game's variables; Ship., Ship1., other., self.: a node's). */
function dotItems(base: string): HelpItem[] {
  const p = state.project;
  const vs = knownVars(p);
  if (base === 'global') return vs.filter((v) => v.global).map((v) => ({ insert: `global.${v.name}`, label: `global.${v.name}`, desc: `🌐 global${v.start === undefined ? '' : `, starts ${JSON.stringify(v.start)}`}`, kind: 'variable' as HelpKind }));
  const sel = p.objects.find((o) => o.id === state.selectedObjectId);
  let node = base === 'self' ? sel : p.objects.find((o) => codeName(o.name) === base);
  if (!node) { const inst = roomsOf(p).flatMap((r) => r.scene).find((i) => i.name === base); node = p.objects.find((o) => o.id === inst?.objectId); }
  const own = base === 'other' ? vs.filter((v) => !v.global) : vs.filter((v) => !v.global && v.node === node?.name);
  const seen = new Set<string>();
  const out: HelpItem[] = [];
  for (const v of own) if (!seen.has(v.name)) { seen.add(v.name); out.push({ insert: `${base}.${v.name}`, label: `${base}.${v.name}`, desc: `${v.node}’s own${v.start === undefined ? '' : `, starts ${JSON.stringify(v.start)}`}`, kind: 'variable' }); }
  if (base !== 'self') for (const k of ['x', 'y', 'speed', 'direction', 'angle', 'visible']) out.push({ insert: `${base}.${k}`, label: `${base}.${k}`, desc: BUILT_IN.find((b) => b.insert === `self.${k}`)?.desc ?? 'Built in', kind: 'self' });
  if (base !== 'self' && base !== 'other') out.push({ insert: `${base}.count`, label: `${base}.count`, desc: 'How many copies there are', kind: 'self' });
  return out;
}

// ------------------------------------------------------------
// Matching: a name's start first, then a word inside it, then anywhere
// ------------------------------------------------------------
/**
 * 🔎 Search by idea: other words for a command, so "dist", "near", "close" or "far" bring up the whole family -- and
 * GameMaker's names (instance_nearest, point_distance…) find ours.
 */
const ALSO: Record<string, string> = {
  'self.distanceTo(': 'distance near close far within range how point_distance',
  'self.find(': 'near nearest closest far farthest random distance within range target instance_nearest instance_furthest',
  'game.nearest(': 'near nearest closest distance find target instance_nearest',
  'game.dist(': 'distance between near close far point_distance how',
  'game.count(': 'how many number count instance_number',
  'game.keyHeld(': 'key keyboard keyboard_check held down vk_ ord',
  'game.keyPressed(': 'key keyboard keyboard_check_pressed press vk_ ord',
  'game.keyReleased(': 'key keyboard keyboard_check_released release vk_ ord',
  'game.action(': 'action input button control held',
  'game.actionPressed(': 'action input button control press',
  'game.actionReleased(': 'action input button control release',
  'game.pointDistance(': 'distance between point_distance how far',
  'self.aimAtNearest(': 'aim face turn look near nearest target',
  'self.aimAt(': 'aim face turn look point_direction',
  'self.directionTo(': 'angle direction point_direction',
  'self.turnToward(': 'turn rotate lerp angle',
};
function score(item: HelpItem, q: string): number {
  const a = item.insert.toLowerCase(), l = item.label.toLowerCase();
  if (!q) return 1;
  const also = ALSO[item.insert];
  const alsoHit = !!also && q.length >= 3 && also.split(' ').some((w) => w.startsWith(q));
  if (a.startsWith(q)) return 100 - a.length / 100;
  // after a dot: "self.sp" matches "speed" as its own word too
  const tail = a.slice(a.lastIndexOf('.', a.length - 2) + 1);
  if (tail.startsWith(q)) return 80 - a.length / 100;
  if (l.includes(q)) return 50;
  if (alsoHit) return 55;
  if (item.desc.toLowerCase().includes(q)) return 20;
  return 0;
}

// ============================================================
// AUTOCOMPLETE on a code box
// ============================================================
/** What is being typed at the caret: the word (with dots), and whether it's inside quotes. */
function wordAt(text: string, at: number): { start: number; word: string; quoted: boolean } {
  const before = text.slice(0, at);
  const m = /(['"])([^'"\n]*)$/.exec(before);
  // inside a string: an object's, a room's or a story's name
  const quotes = (before.match(/['"]/g) ?? []).length;
  if (m && quotes % 2 === 1) return { start: at - m[2].length, word: m[2], quoted: true };
  const w = /[A-Za-z_$][\w$.]*$/.exec(before);
  return { start: w ? at - w[0].length : at, word: w ? w[0] : '', quoted: false };
}

/** The matches for what is typed (up to 6). */
function matchesFor(word: string, quoted: boolean, before: string): HelpItem[] {
  const q = word.toLowerCase();
  if (quoted) {
    // which kind of name the function before the quote wants
    const fn = /(\w+)\(\s*['"][^'"]*$/.exec(before)?.[1] ?? '';
    const kinds: HelpKind[] = /room/i.test(fn) ? ['room'] : /story/i.test(fn) ? ['story'] : /sound|music/i.test(fn) ? ['sound'] : /path/i.test(fn) ? ['path'] : /tile/i.test(fn) ? ['tile'] : /burst/i.test(fn) ? ['particle'] : fn ? ['object'] : ['object', 'room', 'story', 'sound', 'path', 'tile'];
    return projectItems().filter((i) => kinds.includes(i.kind) && i.insert.toLowerCase().startsWith(q)).slice(0, 6);
  }
  // (in a list -- [Rock, | -- your nodes, before anything is typed)
  if (q.length < 1) return /\[[^\]]*$/.test(before) && /[[,]\s*$/.test(before) ? projectItems().filter((i) => i.kind === 'node').slice(0, 8) : [];
  const dot = q.lastIndexOf('.');
  const base = dot > 0 ? word.slice(0, dot) : '';
  const own = base && base !== 'game' && !base.includes('.') && base !== 'Math' ? dotItems(base) : [];
  const all = [...BUILT_IN.filter((i) => i.kind !== 'keyword' || !q.includes('.')), ...own, ...projectItems().filter((i) => (i.kind === 'variable' || i.kind === 'node' || i.kind === 'id') && !q.includes('.'))];
  // after "self." or "game." only that one's
  const pool = dot > 0 ? all.filter((i) => i.insert.toLowerCase().startsWith(q.slice(0, dot + 1))) : all;
  return pool
    .map((i) => ({ i, s: dot > 0 ? (i.insert.toLowerCase().startsWith(q) ? 100 - i.insert.length / 100 : 0) : score(i, q) }))
    .filter((x) => x.s >= 50 && x.i.insert.toLowerCase() !== q)
    .sort((a, b) => b.s - a.s)
    .slice(0, 8)
    .map((x) => x.i);
}

/** The code box last typed in (the search puts a function there). */
let lastBox: HTMLTextAreaElement | HTMLInputElement | null = null;

/** Put text in a code box at its caret (replacing from..to), as typing does (its own `input` runs). */
function putIn(box: HTMLTextAreaElement | HTMLInputElement, text: string, from: number, to: number) {
  const v = box.value;
  // a function put in: the caret goes inside its brackets; a block's body: on its empty line
  const caret = text.endsWith('(') ? from + text.length : text.includes('\n  \n') ? from + text.indexOf('\n  \n') + 3 : text.includes("('')") ? from + text.indexOf("('')") + 2 : from + text.length;
  box.value = v.slice(0, from) + text + v.slice(to);
  box.setSelectionRange(caret, caret);
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * A function put in WHOLE, its boxes filled with a working example to change ("game.nearest(" ->
 * game.nearest('Rock', self)): an object's name is one of yours, a place is this object's, and the
 * rest a sensible number. Its first box comes back selected, so typing replaces it (and inside its
 * quotes your objects are listed). Left-out boxes (marked "?") stay out.
 */
export function filledCall(it: HelpItem): { text: string; first: [number, number] } | null {
  if (!it.insert.endsWith('(')) return null;
  const args = /\(([^)]*)\)\s*$/.exec(it.label)?.[1];
  if (args === undefined) return null;
  const names = args.split(',').map((a) => a.trim()).filter((a) => a && !a.endsWith('?') && !a.endsWith('…'));
  const me = state.project.objects.find((o) => o.id === state.selectedObjectId);
  const other = state.project.objects.find((o) => o !== me)?.name ?? me?.name ?? 'Thing';
  const room = roomsOf(state.project)[0]?.name ?? 'Room 1';
  const fill = (a: string): string => {
    const k = a.toLowerCase();
    if (k === 'name' && it.insert.startsWith('game.action')) return `'${state.project.settings.actions?.[0]?.name ?? 'Fire'}'`;
    if (k === 'node' || k === 'who') return codeName(other);
    if (/^(name|obj|object|objectname|kind|what)$/.test(k)) return `'${other}'`;
    if (/room/.test(k)) return `'${room}'`;
    if (/^(from|inst|instance|who|target)$/.test(k)) return 'self';
    if (/^(x|x1|cx)$/.test(k)) return 'self.cx';
    if (/^(y|y1|cy)$/.test(k)) return 'self.cy';
    if (k === 'x2') return 'game.pointer.x';
    if (k === 'y2') return 'game.pointer.y';
    if (/colou?r|back/.test(k)) return "'#ffffff'";
    if (/text|msg|label|message/.test(k)) return "'Hello'";
    if (/^(w|width|h|height)$/.test(k)) return '32';
    if (/^(r|radius|size)$/.test(k)) return '16';
    if (k === 'min') return '1';
    if (k === 'max') return '10';
    if (k === 'a') return it.insert === 'game.dist(' ? 'self' : '0';
    if (k === 'b') return it.insert === 'game.dist(' ? `self.find('${other}')` : '10';
    if (k === 'layer') return "'Instances'";
    if (k === 'len') return '32';
    if (k === 'which') return "'left'";
    if (/^(facing|reverse)$/.test(k)) return 'true';
    if (k === 'maxturn' || k === 'turn') return '4';
    if (k === 'smooth' || k === 'friction') return k === 'smooth' ? '0' : '0.02';
    if (/turn|angle|deg|direction|dir/.test(k)) return '0';
    if (/speed|step|power/.test(k)) return '3';
    if (/secs?|seconds|time/.test(k)) return '1';
    if (/key/.test(k)) return "'Space'";
    if (/list|table/.test(k)) return '[]';
    return '1';
  };
  if (!names.length) return { text: it.insert + ')', first: [it.insert.length + 1, it.insert.length + 1] };
  const vals = names.map(fill);
  const text = it.insert + vals.join(', ') + ')';
  let a = it.insert.length, b = a + vals[0].length;
  if (/^'.*'$/.test(vals[0])) { a += 1; b -= 1; }
  return { text, first: [a, b] };
}

/** Run `fn` again just after the tap now under way ends (its click, which does nothing else), or in 600 ms if none comes. */
export function afterTap(fn: () => void) {
  let done = false;
  const go = () => { if (done) return; done = true; window.removeEventListener('click', on, true); setTimeout(fn, 0); };
  // (and that click is swallowed: the list is gone from under the finger, and it would land on whatever is
  // beneath -- another block's settings, "+ Add block", a chip)
  const on = (e: Event) => { e.preventDefault(); e.stopPropagation(); go(); };
  window.addEventListener('click', on, true);
  setTimeout(go, 600);
}

/** Give a code box autocomplete. Safe to call on any textarea / input that holds code. */
export function withAutocomplete<T extends HTMLTextAreaElement | HTMLInputElement>(box: T): T {
  const list = h('div', { class: 'ac-list', hidden: true });
  let items: HelpItem[] = [], pick = -1, range = { start: 0, end: 0 }, quote = '';
  const hide = () => { list.hidden = true; list.remove(); items = []; pick = -1; };
  const accept = (i: number, byTap = true) => {
    const it = items[i];
    if (!it) return;
    // (a name in quotes: its closing quote too, and the caret after it)
    const close = quote && box.value[range.end] !== quote ? quote : '';
    // a function: whole, with an example in its boxes, its first box selected to type over
    const whole = !quote && box.value[range.end] !== '(' ? filledCall(it) : null;
    if (whole) {
      // (where first: putting it in runs the box's own input, which moves `range`)
      const at = range.start, a = at + whole.first[0], b = at + whole.first[1];
      putIn(box, whole.text, at, range.end);
      const pick = () => {
        box.focus();
        box.setSelectionRange(a, b);
        // (inside its quotes: your objects, ready to tap)
        if (a !== b && box.value[a - 1] === "'") { show(); box.setSelectionRange(a, b); } else hide();
      };
      hide(); pick();
      // the finger lifting lands on the box under the list (the list is gone) and puts the caret at
      // the end: pick its first box again once that has happened
      if (byTap) afterTap(pick);
      return;
    }
    putIn(box, it.insert + close, range.start, range.end);
    // a name picked inside quotes: on past its closing quote -- and past the bracket after it, so what's typed
    // next ("< 250") goes after the call, not in it
    let c = box.selectionStart ?? 0;
    if (quote) {
      if (!close) c += 1;
      if (box.value[c] === ')') c += 1;
    }
    const place = () => { box.focus(); box.setSelectionRange(c, c); };
    hide(); place();
    // (the finger lifting lands on the box under the list, which is gone, and would put the caret there)
    if (byTap) afterTap(place);
  };
  const show = () => {
    const at = box.selectionStart ?? box.value.length;
    const { start, word, quoted } = wordAt(box.value, at);
    items = matchesFor(word, quoted, box.value.slice(0, at));
    // (a selected name in quotes is replaced by the one picked)
    range = { start, end: quoted ? Math.max(at, box.selectionEnd ?? at) : at };
    quote = quoted ? box.value[start - 1] ?? '' : '';
    pick = -1;
    if (!items.length) { hide(); return; }
    list.replaceChildren(...items.map((it, i) => h('button', {
      class: 'ac-item', type: 'button',
      // (pointerdown, not click: the box keeps its focus and its keyboard on a phone)
      onpointerdown: (e: Event) => { e.preventDefault(); accept(i); },
    }, h('span', { class: 'ac-label' }, it.label), h('span', { class: 'ac-desc' }, it.desc),
      // (a real example, as tapping puts it in: change any part after)
      (() => { const f = filledCall(it); return f ? h('span', { class: 'ac-ex' }, '→ ' + f.text) : null; })())));
    // under the box, or over it when the keyboard would cover it
    const r = box.getBoundingClientRect();
    const room = (window.visualViewport?.height ?? window.innerHeight) - r.bottom;
    list.style.left = `${Math.max(4, r.left)}px`;
    list.style.width = `${Math.min(r.width, window.innerWidth - 8)}px`;
    if (room > 180 || room > r.top) { list.style.top = `${r.bottom + 2}px`; list.style.bottom = ''; }
    else { list.style.top = ''; list.style.bottom = `${window.innerHeight - r.top + 2}px`; }
    list.hidden = false;
    if (!list.isConnected) document.body.append(list);
  };
  const mark = () => list.querySelectorAll('.ac-item').forEach((el, i) => el.classList.toggle('on', i === pick));
  box.addEventListener('input', () => { lastBox = box; show(); });
  box.addEventListener('focus', () => { lastBox = box; });
  box.addEventListener('blur', () => setTimeout(hide, 150));
  box.addEventListener('keydown', (e: Event) => {
    const k = e as KeyboardEvent;
    if (list.hidden) return;
    if (k.key === 'ArrowDown') { pick = (pick + 1) % items.length; mark(); k.preventDefault(); }
    else if (k.key === 'ArrowUp') { pick = (pick - 1 + items.length) % items.length; mark(); k.preventDefault(); }
    else if (k.key === 'Tab' || (k.key === 'Enter' && pick >= 0)) { accept(Math.max(0, pick), false); k.preventDefault(); }
    else if (k.key === 'Escape') { hide(); k.preventDefault(); }
  });
  return box;
}

// ============================================================
// 🔍 SEARCH over everything
// ============================================================
const KIND_LABEL: Record<HelpKind, string> = {
  self: 'this node', game: 'game', global: 'code', gml: 'GameMaker', node: 'your node', id: '🏷️ placed copy', keyword: 'code', object: 'your node', variable: 'your variable',
  room: 'your room', story: 'your story', sound: 'your sound', path: 'your path', tile: 'your tile', particle: 'particles', block: 'block', event: 'event',
};

/** Blocks and events as search items (tapping one says where it is). */
function blockItems(): HelpItem[] {
  const blocks: HelpItem[] = BLOCKS.map((b) => ({
    insert: b.id, kind: 'block', colour: CATEGORY_COLORS[b.category],
    label: b.label.replace(/\{(\w+)\}/g, (_, k) => `[${b.params.find((p) => p.key === k)?.label ?? k}]`).replace(/\s+/g, ' '),
    desc: `${b.category} block — add it with ＋ Add action in an event`,
  }));
  const events: HelpItem[] = EVENT_TYPES.map((e) => ({ insert: e.type, kind: 'event', label: `${e.icon} ${e.label}`, desc: 'Event — add it with ＋ Add event' }));
  return [...blocks, ...events];
}

/** Open the 🔍 search. */
export function openSearch() {
  const target = lastBox && lastBox.isConnected ? lastBox : null;
  const box = h('input', { class: 'search-box', type: 'search', placeholder: 'Search functions, blocks, your nodes…', spellcheck: false, autocapitalize: 'off', autocorrect: 'off' }) as HTMLInputElement;
  const results = h('div', { class: 'search-results' });
  const all = [...BUILT_IN, ...projectItems(), ...blockItems()];
  const draw = () => {
    const q = box.value.trim().toLowerCase();
    const found = (q ? all.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i) : all).slice(0, 60);
    results.replaceChildren(
      ...found.map((it) => h('div', { class: 'search-item', style: it.colour ? { borderLeftColor: it.colour } : {} },
        h('div', { class: 'search-top' },
          h('code', { class: 'search-label' }, it.label),
          h('span', { class: 'search-kind' }, KIND_LABEL[it.kind]),
        ),
        h('div', { class: 'search-desc' }, it.desc),
        it.example && h('code', { class: 'search-example' }, it.example),
        it.kind !== 'block' && it.kind !== 'event' && h('div', { class: 'search-acts' },
          target && h('button', { class: 'btn small', onclick: () => { close(); const at = target.selectionStart ?? target.value.length; putIn(target, it.insert, at, target.selectionEnd ?? at); target.focus(); toast(`Put in: ${it.label}`, 1200); } }, '⤵︎ Put in my code'),
          h('button', { class: 'btn small', onclick: () => { void navigator.clipboard?.writeText(it.example ?? it.insert).then(() => toast('Copied 📋', 1000), () => toast('Couldn’t copy here', 1200)); } }, '📋 Copy'),
        ),
      )),
    );
    if (!found.length) results.append(h('p', { class: 'hint' }, 'Nothing found. Try a shorter word — "spawn", "speed", "room"…'));
  };
  box.addEventListener('input', draw);
  draw();
  const close = sheet('🔍 Search', h('div', { class: 'search-sheet' },
    box,
    target ? h('p', { class: 'hint tiny' }, '⤵︎ "Put in my code" puts it where you were typing.') : h('p', { class: 'hint tiny' }, 'Tip: tap in a code box first, then search — "Put in my code" puts it there.'),
    results,
  ), { wide: true });
  setTimeout(() => box.focus(), 50);
}
