// tutorial/finder.ts
// ------------------------------------------------------------
// 🧭 THE FEATURE FINDER: "where is the health bar again?" without starting a tutorial. Search by name, purpose,
// keywords, a block's name or what you want to do; each feature says what it does, where it lives and which
// blocks go with it, and 🔎 Show me opens the right tab, unfolds the right card, scrolls to the control and rings
// it (the tutorials' own way of pointing). A tutorial that teaches it is one tap away.
// Grows with PocketForge: a new feature is a new entry here.
// ------------------------------------------------------------
import { h, sheet } from '../ui';
import { BLOCK_MAP } from '../blocks';
import { changed, state } from '../editor/state';
import { editorHooks, isUpright } from './hooks';
import { TUTORIALS, hidden, startTutorial } from './engine';
import { lessonsFor, startLesson } from './lessons';
import type { Where } from './types';

export interface Feature {
  id: string;
  icon: string;
  title: string;
  /** What it does, in a sentence. */
  what: string;
  /** Where it lives, in words. */
  where: string;
  /** Other words people search with. */
  words: string;
  /** Where its control lives, and how to find it on screen: a selector, or `card:<title>` (a card by its title). */
  at: Where;
  target: string;
  /** The inspector's tab it's on ('object' or 'code'; 'game' is the Game tab). */
  tab?: 'object' | 'code' | 'game';
  /** Needs an object selected (its inspector). */
  needsObject?: boolean;
  /** Blocks that go with it. */
  blocks?: string[];
  /** Code to use it. */
  code?: string;
  /** A tutorial that teaches it. */
  tutorial?: string;
}

const card = (title: string) => `card:${title}`;

/** Every feature the finder knows. */
export const FEATURES: Feature[] = [
  { id: 'new-object', icon: '＋', title: 'Make a node', what: 'A kind of thing in your game: a player, an enemy, a coin, a button.', where: 'The ＋ at the top of Assets (upright: 🔷 Nodes tab).', words: 'new node add sprite thing character create', at: 'assets', target: '[data-tut="new-object"]', tutorial: 'asteroids' },
  { id: 'look', icon: '😀', title: 'A node’s look', what: 'Emoji, a box or circle in a colour, a picture, a 3D model.', where: 'Inspector › 🧩 Name & look › Look.', words: 'look emoji picture image sprite colour color box circle appearance', at: 'inspector', target: '[data-tut="obj-look"]', tab: 'object', needsObject: true, tutorial: 'flappy-bug' },
  { id: 'size', icon: '↔️', title: 'A node’s size', what: 'Its width and height in the room.', where: 'Inspector › 🧩 Name & look › Width and Height.', words: 'size width height bigger smaller scale', at: 'inspector', target: '[data-tut="obj-w"]', tab: 'object', needsObject: true },
  { id: 'points', icon: '📍', title: 'Pivot & points', what: 'Where a node turns round (its pivot: GameMaker’s origin) and named spots on it — a Muzzle to fire from, a Hand to hold things, a Turret for a turret to ride on. Up to 8, in one place or a place of their own on a sprite-sheet frame.', where: 'Inspector › 📍 Pivot & points › Edit pivot & points….', words: 'pivot origin point points muzzle hand socket anchor barrel spawn point turn round centre center attach', at: 'inspector', target: card('📍 Pivot & points'), tab: 'object', needsObject: true, blocks: ['spawnAtPoint', 'attachAtPoint', 'jumpToPoint'], code: "self.pointAt('Muzzle')" },
  { id: 'riding', icon: '🔗', title: 'Riding on a point (attachments)', what: 'A node kept on another’s point as it moves: turning with it or aiming by itself (a turret on a hull), growing with it, drawn just above or below it; destroyed with it or let go.', where: 'A block: Objects › 🔗 Ride on … at its point.', words: 'attach attachment ride rider parent child children turret hull mount hat weapon hold sword', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['attachAtPoint', 'letGo', 'ifRiding', 'lockTurn'], code: "self.attachTo(Hull, { point: 'Turret', turn: false })" },
  { id: 'joints', icon: '🪢', title: 'Joints: rope, pin, spring', what: 'Hang a node from another’s point: a rope (never further than its length), a pin (swings round it), a spring (pulled back to its place) — a wrecking ball, a lantern, a trailer, a balloon, a bobblehead. Set up by eye with no blocks, and ▶ Try it: drag what it hangs from and watch it swing. No physics engine.', where: 'Node tab › 🪢 Joint › Hang it from… (or 🔗 on the room’s toolbar). It’s kept as the 🧲 Hangs by a joint behaviour. A block: Objects › 🪢 Join me to ….', words: 'joint joints rope chain string pin hinge pendulum spring swing tow trailer hang wrecking ball crane hook lantern balloon bobblehead antenna', at: 'inspector', target: card('🪢 Joint'), tab: 'object', needsObject: true, blocks: ['joinTo', 'unjoin'], code: "self.joinTo(Crane, { kind: 'rope', point: 'Hook', length: 120 })" },
  { id: 'place', icon: '➕', title: 'Put things in the room', what: 'Places copies of the selected node; ✋ Move drags them, ⤢ Scale resizes one.', where: 'The bar over the room (upright: 🚪 Room tab).', words: 'place put room scene add instance copy drag move', at: 'room', target: '[data-tut="tool-place"]', tutorial: 'asteroids' },
  { id: 'events', icon: '⚡', title: 'Events (when things happen)', what: 'Say WHEN blocks run: every frame, when tapped, when touching, every few seconds…', where: 'Inspector › Events › ＋ Add event.', words: 'event when trigger happen run', at: 'inspector', target: '[data-tut="add-event"]', tab: 'object', needsObject: true, tutorial: 'asteroids' },
  { id: 'blocks', icon: '🧩', title: 'Blocks (what happens)', what: 'Say WHAT happens, in order, inside an event. 🔍 search them by name.', where: 'Inside each event › ＋ Add action.', words: 'block action do code visual programming', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, tutorial: 'asteroids' },
  { id: 'this-copy', icon: '🔹', title: 'This copy or every copy', what: 'Give one copy in a room its own colour, emoji, size, turn, mirror, layer, or its own starting values for the node’s variables. What it hasn’t got of its own is its node’s, so a change to the node reaches it; ↺ gives a setting back.', where: 'Tap a copy in the room, then 🔹 This copy at the top of the Node tab (🔷 Every … is the node, for every copy).', words: 'instance override this copy every copy one copy own per copy different colour rotate turn mirror flip hidden instance variables creation code reset', at: 'inspector', target: '[data-tut="this-copy"] || [data-tut="obj-name"]', tab: 'object', needsObject: true },
  { id: 'event-groups', icon: '🗂', title: 'Groups of events', what: 'Put events that go together in a named group (Moving, Shooting) that folds to one line; rename it, switch it all off, copy it to another node, move it or ungroup it from its ⋯.', where: 'An event’s ⋯ › 🗂 Put in a group…; then the group’s own ⋯.', words: 'group groups folder organise organize fold collapse tidy section sections events', at: 'inspector', target: '.ev-group-head .ev-tools .icon-btn || .event-head [aria-label^="Event menu"]', tab: 'object', needsObject: true },
  { id: 'behaviours', icon: '🧲', title: 'Behaviours (ready-made)', what: 'Make a node draggable (at once, or after a hold), keep it on a grid… each a few settings, with events it offers to add in one tap. ⇄ Turn into events hands you the very events it runs, to read and change.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour.', words: 'behaviour behavior behaviours preset ready made drag draggable drop hold move pick up grid snap snapping cell place one per cell', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.dragging' },
  { id: 'platformer', icon: '🦘', title: 'Platformer character (behaviour)', what: 'Runs and jumps on solid tiles and 🧱 Platforms: gravity, a run that speeds up and slows down, a jump as high as you say (in px), a shorter hop if the jump is let go early, coyote time, a jump buffer, extra jumps in the air. The joystick or arrow keys run; Space, ⬆, W, a tap on the right of the screen or the 🎮 Jump action jump. It faces the way it runs and plays its run / jump / fall / idle animations. Untick “The player moves it” for an enemy your blocks move.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving.', words: 'platformer platform jump run gravity fall mario side view side scroller coyote time jump buffer double jump air jump hop ledge land ground enemy', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.onGround' },
  { id: 'platform', icon: '🧱', title: 'Platforms: solid, jump-through, moving (behaviour)', what: 'Makes a node something 🦘 platformer characters stand on: solid, or jump-through (they jump up through it from below; down + jump drops them through). It can move by itself — across and back, up and down, or along a path — and carries whatever stands on it.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving › 🧱 Platform.', words: 'platform jump through jump-through one way moving lift elevator cloud bridge floor ledge carry ride drop down crumble', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true },
  { id: 'bh-wander', icon: '🚶', title: 'Wander (walks about by itself)', what: 'A node walks about by itself: to random places near where it started (or anywhere in the room), resting between; it keeps off solid tiles and the nodes you name, and faces its way. With 🎯 Follow & attack it wanders until it spots something.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🚶 Wander.', words: 'wander walk about roam random patrol idle stroll ai npc critter animal pet sheep villager move by itself rest pause', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['wander'] },
  { id: 'bh-flock', icon: '🐟', title: 'Flock (move as a group)', what: 'Copies move as a group — fish, birds, a swarm: they keep apart, line up and keep together (each as strong as you like), turn back from the room’s edges and steer round walls, and can follow a leader (the player, or a node).', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🐟 Flock.', words: 'flock flocking boids school shoal swarm herd group crowd birds fish bees bats squad formation follow leader together separation alignment cohesion ai', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['flock'] },
  { id: 'bh-pathfinding', icon: '🧭', title: 'Pathfinding (go round the walls)', what: 'A node goes round the solid tiles by the shortest way — to the nearest of a node (or the player), to where you tap, or where a 📨 message sends it — and stops a distance short; at any angle, or cell by cell along the grid. 📨 arrived, no way there.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🧭 Pathfinding.', words: 'pathfinding path finding find a way route navigate go to astar a star maze walls around follow pet tap to move click to move rts unit point and click', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['pathTo'], code: 'self.vars._path.goal = { x: 300, y: 200 }' },
  { id: 'bh-follow-attack', icon: '🎯', title: 'Follow & attack (enemies that chase)', what: 'A node chases the nearest of a node (or the player) once it sees it — round walls if you like — stops near enough and attacks every so often (📨 attack to it: ❤️ Health & damage takes its damage), and gives up when it gets away, then goes home or wanders on.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🎯 Follow & attack.', words: 'follow attack chase hunt enemy monster zombie guard melee fight hit bite sight spot see lose give up aggro ai npc auto attack damage', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'damage (its variable: how hard it hits)' },
  { id: 'behaviour-bob-sway', icon: '🎈', title: 'Bob & sway', what: 'A node floats gently up and down and rocks side to side, forever — a balloon, a ghost, a pickup — each copy at its own moment. Drawn only: where it collides stays where it is.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ✨ Looks & effects › 🎈 Bob & sway.', words: 'bob bobbing float floating hover sway rock rocking wobble idle balloon ghost boat drift juice game feel look', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.look.y += 4' },
  { id: 'behaviour-pulse', icon: '💓', title: 'Pulse', what: 'A node grows a little and shrinks back, over and over: breathing, a heartbeat, or a quick pop that says “look at me!” (evenly, taller, wider, or squash & stretch). Drawn only.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ✨ Looks & effects › 💓 Pulse.', words: 'pulse pulsing heartbeat heart beat breathe grow shrink scale throb pop squash stretch attention pickup button juice game feel look', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.look.sx *= 1.1' },
  { id: 'behaviour-flash-fade', icon: '✨', title: 'Flash & fade', what: 'A node fades in as it’s made, fades out as it’s destroyed (gone from the game at once: only its picture fades), and blinks or flashes a colour when a 📨 message (“hurt”) says so.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ✨ Looks & effects › ✨ Flash & fade.', words: 'flash blink flicker fade fade in fade out appear disappear vanish see-through transparent alpha hurt hit invincible colour color tint juice game feel', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['flash', 'setAlpha', 'glideAlpha'], code: 'self.fadeOut = 0.3' },
  { id: 'behaviour-shake', icon: '📳', title: 'Shake', what: 'A node shakes for a moment when a 📨 message comes (“hurt”, “hit”) — every way, side to side, up and down or in a wobble — and the camera too, if you like. Drawn only: it never knocks it into a wall.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ✨ Looks & effects › 📳 Shake.', words: 'shake shaking shudder jitter wobble tremble rattle vibrate hit hurt damage impact camera screen shake juice game feel', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['cameraShake'], code: 'game.send(\'hurt\', self)' },
  { id: 'behaviour-tween', icon: '🎬', title: 'Tween', what: 'Over some seconds a node is drawn moved, turned, grown or faded, with an easing — popping in as it’s made, squishing when it gets a 📨 message; once, there and back, or over and over. Drawn only (to move it for real: 🎞 Glide).', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ✨ Looks & effects › 🎬 Tween.', words: 'tween animate animation ease easing glide slide pop in appear entrance grow shrink spin turn rotate fade move squish bounce overshoot yoyo ping pong loop juice game feel', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['glideTo', 'glideSize', 'glideAlpha'], code: 'self.look' },
  { id: 'collectible', icon: '💰', title: 'Collectible (coins, gems, power-ups)', what: 'A coin, a gem, a power-up: picked up when the player (or the nodes you name) touches it — it adds to the score, a 💰 currency or a variable, health or lives, or goes in a 🎒 bag; a ding and a burst; a 🧲 magnet pulls it in; it can come back after some seconds.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🎒 Items › 💰 Collectible.', words: 'collect collectible coin coins gem gems pick up pickup power up powerup item loot treasure star score points currency gold money magnet respawn come back ding', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['earn', 'addScore'], code: 'self.vars._collect.by' },
  { id: 'inventory', icon: '🎒', title: 'Inventory (a bag that carries items)', what: 'A node that carries things: a bag (a list of item names) that holds so many, filled by what it touches; 📨 “drop item” puts the last one down in front of it, “use item” takes one out; ⚗️ two that merge can become one.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🎒 Items › 🎒 Inventory.', words: 'inventory bag backpack pouch items item carry hold pick up drop use slots capacity full merge craft loot', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['listAdd', 'forEach', 'craftList', 'sellItem', 'sendMessage'], code: 'player.bag' },
  { id: 'loot', icon: '🎁', title: 'Loot (drops and chests)', what: 'When something is destroyed, defeated or opened, it drops nodes picked by chance — coins, gems, a heart, a key — from a list with chances (Coin 60, Gem 30, Heart 10) or a 🎲 random table, popping out round it. A chest: tapped or touched, maybe needing a key from the 🎒 bag; once, or again after a while.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🎒 Items › 🎁 Drops loot. Or the 🎁 Drop loot block (Items).', words: 'loot drop drops treasure chest crate barrel reward coin coins gem gems key bush berries random chance table rare enemy defeated destroyed open opened locked', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['dropLoot', 'tableSpawn'], code: 'game.dropLoot(' },
  { id: 'win-lose', icon: '🏁', title: 'Win & lose (rules, end screens, stars)', what: 'How a room is won and lost with no events: none left of a node, reaching a flag, a score, surviving, a variable — and lives, health, the player gone, an enemy at your base, time running out. The goal shows at the top; the end screen has ▶ Next level, ↺ Try again and ↺ Play again; ⭐ stars by time or score. A room can have its own rules.', where: 'Game tab › 🏁 Win & lose (🌐 the game’s rules, or 🚪 this room’s own). Events: 🏆 When it’s won, 💀 When it’s lost.', words: 'win lose won lost rules goal game over level complete next level retry try again stars score time survive timer countdown lives health enemies left clear reach flag exit base end screen', at: 'game', target: card('🏁 Win & lose'), tab: 'game', blocks: ['youWin', 'gameOver'], code: 'game.winRoom()' },
  { id: 'behaviour-health', icon: '❤️', title: 'Health & damage (a behaviour)', what: 'Hit points (hp, its most hpMax): hurt by shots that are used up as they hit (Bullet 1) and by what it touches (Spike 3), and by 📨 damage / attack messages; healed by 📨 heal; safe a moment after a hit while it flashes; at 0 destroyed with a burst, back where it started after a wait, or game over. A small health bar over it; 📨 hurt, healed, died in one tap.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ❤️ Health & fighting.', words: 'health hp hit points damage hurt life heal die death respawn come back invulnerable invincible iframes flash blink health bar bullet spike game over behaviour', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.vars.hp' },
  { id: 'behaviour-autoshooter', icon: '🔫', title: 'Auto-shooter (a behaviour)', what: 'Shoots a bullet node by itself — at the nearest target in range, straight ahead, or at the finger — every few seconds, one or several at once; turns to aim (or only its turret does) and fires from its 📍 Muzzle; optional ammo with a reload. 📨 fired, out of ammo, reloaded in one tap.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › ❤️ Health & fighting.', words: 'shoot shooter auto fire gun turret tower cannon bullet arrow aim target range ammo reload cooldown spread shotgun muzzle behaviour', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, blocks: ['spawnAtPoint', 'shootForward', 'aimNearest', 'ifReady'], code: "self.spawnAt('Bullet', 'Muzzle', 8)" },
  { id: 'behaviour-top-down', icon: '🏃', title: 'Top-down movement (behaviour)', what: 'The player walks a node round a top-down game by the joystick (it shows by itself), the arrow keys or WASD: any way, 8 or 4 ways; its top speed and how soon it starts and stops (snappy, or sliding like ice); it faces the way it goes (turned, or mirrored for side-view art) and plays its walk / idle animation; it stops at solid tiles and the nodes you name, sliding along walls and round corners, kept in the room. It offers 📨 starts moving, stops moving, hit a wall.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving.', words: 'top down topdown walk walking move movement player character joystick stick arrow keys wasd controller 4 way 8 way four eight directions rpg zelda adventure speed acceleration slide ice face turn mirror flip walk idle animation wall collide behaviour behavior', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.vars._walk.moving' },
  { id: 'behaviour-vehicle', icon: '🚗', title: 'Vehicle steering (behaviour)', what: 'The player drives a node: a car (gas, brakes, backing up; it turns only while it moves, sharper slower, and drifts in fast corners by its grip) or a tank (it turns on the spot). The joystick pushes where to go, or drives up / down and turns left / right; the arrow keys and WASD drive as keys. It bumps off solid tiles, the nodes you name and the room’s edge. It offers 📨 hit a wall, starts moving, stops moving, and 💨 while it drifts.', where: 'Inspector › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving.', words: 'vehicle car drive driving steer steering race racer racing kart tank truck boat hovercraft gas brake reverse drift drifting grip skid turn on the spot joystick arrow keys wasd crash bump wall behaviour behavior', at: 'inspector', target: card('🧲 Behaviours'), tab: 'object', needsObject: true, code: 'self.vars._drive.drifting' },
  { id: 'switch-off', icon: '⏸', title: 'Switch events and blocks off', what: 'Keep an event or a block but stop it running, to try the game without it. An If that’s off leaves out everything inside it too. Tap OFF (or ▶) to switch it on again.', where: 'An event’s ⋯ › ⏸ Switch off. A block: tap it open › ⏸.', words: 'disable enable switch off on turn off comment out deactivate skip mute test without', at: 'inspector', target: '.event-head [aria-label^="Event menu"]', tab: 'object', needsObject: true },
  { id: 'copy-paste', icon: '📋', title: 'Copy & paste events and blocks', what: 'Copy an event, a whole group, or a block (an If with everything inside it) and paste it into any node, even another day.', where: 'An event’s or a group’s ⋯ › 📋 Copy; a block: tap it open › 📋. Then 📋 Paste beside ＋ Add event or ＋ Add action, or 📥 under a block.', words: 'copy paste duplicate clone clipboard reuse share between nodes', at: 'inspector', target: '.event-head [aria-label^="Event menu"]', tab: 'object', needsObject: true },
  { id: 'if-sections', icon: '▾', title: 'If … Else … End if', what: 'An If runs the blocks under it, down to its End if, only when its check is true; ＋ and / ＋ or add checks, and Else runs other blocks when it isn’t. ▾ folds what’s inside it. Each line says what it is: IF, AND, OR, ELSE, ONLY IF, FOR EACH.', where: 'Logic blocks: If …, Else, End if (＋ Add action).', words: 'if else end if then condition conditions check and or otherwise nested branch fold section only continue', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['ifThen', 'elseThen', 'endIf'] },
  { id: 'play', icon: '▶', title: 'Play the game', what: 'Tries your game from the room you’re editing; ■ comes back.', where: 'The blue ▶ Play button, top right.', words: 'play run test start game try', at: 'top', target: '[data-tut="play"]', tutorial: 'asteroids' },
  { id: 'joystick', icon: '🕹', title: 'Joystick', what: 'An on-screen joystick (left of the screen) shows by itself when a block uses it; arrow keys and WASD work too.', where: 'A block: Move ▸ Move with joystick.', words: 'joystick move control steer drive arrow keys wasd', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['joystick', 'joySpeed', 'faceJoystick'], code: 'game.joy.x, game.joy.y', tutorial: 'asteroids' },
  { id: 'swipe', icon: '👉', title: 'Swipes', what: 'An event that rings on a quick swipe (or an arrow key): up, down, left, right.', where: 'Inspector › ＋ Add event › 👉 When swiped.', words: 'swipe gesture direction turn arrow', at: 'inspector', target: '[data-tut="add-event"]', tab: 'object', needsObject: true, code: 'game.swipe', tutorial: 'snake' },
  { id: 'finger', icon: '👆', title: 'Taps and following the finger', what: 'When the screen or this is tapped; follow the finger; point at the finger.', where: 'Events (👆 / 🎯) and Move blocks.', words: 'tap touch click finger mouse press', at: 'inspector', target: '[data-tut="add-event"]', tab: 'object', needsObject: true, blocks: ['followFinger', 'pointToFinger', 'aimFinger'], tutorial: 'catch-fruit' },
  { id: 'variables', icon: '📦', title: 'Variables', what: 'Named numbers or words a node keeps (hp, speed…). Set them with blocks; use their names in boxes.', where: 'Inspector › 📦 Variables (and the Set … to … block).', words: 'variable var number value hp health speed', at: 'inspector', target: card('📦 Variables'), tab: 'object', needsObject: true, blocks: ['setVar', 'addVar', 'ifCompare'], code: 'self.vars.hp', tutorial: 'snake' },
  { id: 'globals', icon: '🌍', title: 'Game variables', what: 'Variables the whole game shares (level, coins…), carried from room to room.', where: '⚙️ Game tab › 🌍 Game variables.', words: 'global game variable shared level coins', at: 'game', target: card('🌍 Game variables'), tab: 'game', blocks: ['setGlobal', 'addGlobal'], code: 'game.vars.coins', tutorial: 'snake' },
  { id: 'score', icon: '🏆', title: 'Score and best score', what: 'The score shows at the top; tick 🏆 Keep a best score to save the best on the device.', where: '⚙️ Game tab › 🎮 Game & screen.', words: 'score points best high score record', at: 'game', target: '[data-tut="set-best"]', tab: 'game', blocks: ['addScore', 'setScore', 'ifScore'], code: 'game.score, game.best', tutorial: 'flappy-bug' },
  { id: 'lives', icon: '❤️', title: 'Lives and health', what: 'Hearts at the top, or a health bar; their events ring when they run out.', where: '⚙️ Game tab › 🎮 Game & screen › ❤️ Lives.', words: 'lives hearts health die lose', at: 'game', target: '[data-tut="set-lives"]', tab: 'game', blocks: ['addLives', 'setLives', 'addHealth', 'setHealth'], code: 'game.lives, game.health', tutorial: 'catch-fruit' },
  { id: 'health-bar', icon: '📊', title: 'A health bar', what: 'A bar over a thing or on the screen: plain, pill, ring, hearts… Draw it with a block, or design it in the 🖼 UI tool.', where: 'A Draw block (📊 Bar) in a Draw event, or the 🖼 UI tool over the room.', words: 'health bar hp meter progress ring hearts hud', at: 'room', target: 'button.tool[title^="Design the UI"]', blocks: ['drawMeter', 'drawBarOver'] },
  { id: 'ui', icon: '🖼', title: 'The UI tool', what: 'Design text, bars, panels, pictures, buttons, sliders and menus on the screen or over things — no code.', where: 'The 🖼 UI tool in the bar over the room.', words: 'ui interface hud menu button panel text label slider shop pause', at: 'room', target: 'button.tool[title^="Design the UI"]', blocks: ['uiShow', 'uiSet'] },
  { id: 'ui-templates', icon: '⭐', title: 'UI templates', what: 'A piece of UI made once and placed many times (a health bar on every enemy).', where: '⚙️ Game tab › ⭐ UI templates.', words: 'template reuse prefab ui', at: 'game', target: card('⭐ UI templates'), tab: 'game' },
  { id: 'timers', icon: '⏲', title: 'Timers', what: 'Named timers: a cooldown, a build time, a daily reward — pause, resume, repeat, even while the game is closed.', where: 'Logic blocks (⏲ Start timer…) and the ⏲ When timer runs out event.', words: 'timer cooldown countdown wait delay clock offline', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['timerStart', 'timerControl', 'timerRead', 'ifTimer'], code: "game.timer('Build').start(30)" },
  { id: 'repeat', icon: '⏱️', title: 'Every few seconds', what: 'An event that repeats on its own: make enemies, shoot, drop fruit.', where: 'Inspector › ＋ Add event › ⏱️ Every … seconds.', words: 'every seconds repeat interval spawn loop', at: 'inspector', target: '[data-tut="add-event"]', tab: 'object', needsObject: true, tutorial: 'asteroids' },
  { id: 'alarms', icon: '⏰', title: 'Alarms', what: 'Ring once, some seconds later (each copy has ten).', where: 'Logic block Set alarm, and the ⏰ When alarm rings event.', words: 'alarm later delay once after', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['setAlarm', 'cancelAlarm'], tutorial: 'snake' },
  { id: 'states', icon: '🔀', title: 'States (a state machine)', what: 'idle → walk → attack: what a thing does in each state, and when it changes.', where: 'Logic blocks (🔀 Go to state) and the state events.', words: 'state machine ai behaviour behavior idle chase attack', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['setState', 'ifState'], code: "game.setState(self, 'chase')" },
  { id: 'spawn', icon: '✨', title: 'Make things while playing', what: 'Create a copy of a node somewhere, or at a random spot; shoot one where it faces.', where: 'Nodes blocks: Create … at x y, Create at a random spot.', words: 'spawn create instance make new copy shoot bullet', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['spawn', 'spawnRandom', 'shootForward'], code: "game.spawn('Rock', x, y)", tutorial: 'asteroids' },
  { id: 'collision', icon: '💥', title: 'Touching (collisions)', what: 'An event when two things meet; destroy the other, score, bounce.', where: 'Inspector › ＋ Add event › 💥 When touching …', words: 'collision touch hit overlap collide bump', at: 'inspector', target: '[data-tut="add-event"]', tab: 'object', needsObject: true, blocks: ['destroyOther'], tutorial: 'asteroids' },
  { id: 'lists', icon: '📋', title: 'Lists', what: 'Many values in one variable: an inventory, a queue, a deck. Add, remove, pick, shuffle, sort.', where: 'Lists blocks (and a variable whose value is a list).', words: 'list array inventory queue items collection', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['listAdd', 'listRemove', 'listPick', 'forEach'] },
  { id: 'tables', icon: '🎲', title: 'Weighted random tables', what: 'Entries with chances: loot drops, rarities, what a chest gives.', where: '⚙️ Game tab › 🎲 Random tables.', words: 'random table weight chance loot drop rarity gacha', at: 'game', target: card('🎲 Random tables'), tab: 'game', blocks: ['tablePick', 'tableSpawn'] },
  { id: 'shapes', icon: '🧩', title: 'Shapes', what: 'Footprints of cells (L, T, 1×2…) for bag puzzles and grids.', where: '⚙️ Game tab › 🧩 Shapes.', words: 'shape tetris piece footprint cells', at: 'game', target: card('🧩 Shapes'), tab: 'game', blocks: ['shapeSet', 'shapeTurn'] },
  { id: 'grids', icon: '🔲', title: 'Grids (a board)', what: 'Make a node a board of cells that pieces snap into: a bag, a chess board, a farm.', where: 'Inspector › 🔲 Grid (a board).', words: 'grid board cells inventory bag tiles snap', at: 'inspector', target: card('🔲 Grid (a board)'), tab: 'object', needsObject: true, blocks: ['gridSpawn', 'ifGridRoom'] },
  { id: 'items', icon: '🎒', title: 'Item types', what: 'What an item is: icon, rarity, tags, numbers, what two merge into, its price.', where: '⚙️ Game tab › 🎒 Item types.', words: 'item inventory merge rarity loot equipment', at: 'game', target: card('🎒 Item types'), tab: 'game', blocks: ['itemInfo', 'mergeTwo'] },
  { id: 'recipes', icon: '⚗️', title: 'Recipes (merge and craft)', what: 'What items make together: merging two, or crafting from a list.', where: '⚙️ Game tab › ⚗️ Recipes.', words: 'recipe craft merge combine', at: 'game', target: card('⚗️ Recipes'), tab: 'game', blocks: ['craftList', 'mergePieces'] },
  { id: 'currencies', icon: '💰', title: 'Currencies', what: 'Food, coins, EXP: each a game variable with a start and a most; earn, pay, buy, sell.', where: '⚙️ Game tab › 💰 Currencies.', words: 'currency money coins gold exp shop buy sell', at: 'game', target: card('💰 Currencies'), tab: 'game', blocks: ['earn', 'spend', 'buyItem'] },
  { id: 'sounds', icon: '🔊', title: 'Sounds and music', what: 'Ready-made sounds or your own; play one, loop music. A quick Beep needs no file.', where: '⚙️ Game tab › 🔊 Sounds & music.', words: 'sound music audio sfx beep noise song', at: 'game', target: card('🔊 Sounds & music'), tab: 'game', blocks: ['playSound', 'playMusic', 'beep'], tutorial: 'catch-fruit' },
  { id: 'stories', icon: '💬', title: 'Stories (dialogue)', what: 'Lines of talk shown one at a time, with choices.', where: '⚙️ Game tab › 💬 Stories.', words: 'story dialogue talk conversation cutscene text', at: 'game', target: card('💬 Stories'), tab: 'game', blocks: ['playStory', 'say'] },
  { id: 'rooms', icon: '🚪', title: 'Rooms (levels)', what: 'Levels or screens; go to another with a fade.', where: 'The room picker over the room, and 🚪 Rooms in Assets.', words: 'room level scene screen stage', at: 'room', target: '.room-select', blocks: ['gotoRoom', 'nextRoom'] },
  { id: 'tiles', icon: '🧱', title: 'Tiles', what: 'Paint floors and walls on a grid; solid ones stop things.', where: 'The 🧱 Tiles tool over the room.', words: 'tile tiles floor wall platform level paint', at: 'room', target: 'button.tool[title^="Paint tiles"]' },
  { id: 'paths', icon: '🛤', title: 'Paths', what: 'Draw a route for things to follow (an enemy’s patrol). Tap empty space to add a point, tap its line to put one in, drag a point to move it, hold one to take it off; with ✋ Move, a tap on a path picks it. Drag empty space (or two fingers) to move past the room’s edge.', where: 'The 🛤 Path tool over the room.', words: 'path route patrol follow waypoint', at: 'room', target: 'button.tool[title^="Draw paths"]', blocks: ['followPath'] },
  { id: 'terrain', icon: '⛰', title: '3D terrain', what: 'Raise, lower and paint the ground of a 3D room.', where: 'The ⛰ Terrain tool over the room.', words: 'terrain 3d ground hills mountains heightmap', at: 'room', target: 'button.tool[title^="Shape and paint"]' },
  { id: '3d', icon: '🎬', title: 'Look round in 3D', what: 'See the room in 3D; a room can be played in 3D (its 🧊 settings).', where: 'The 🎬 3D button over the room.', words: '3d three dimensional camera view', at: 'room', target: 'button.tool[title^="Look round"]' },
  { id: 'models', icon: '🧍', title: '3D models (GLB) and characters', what: 'Use a .glb model or a Character Builder character as a node’s look.', where: 'Inspector › 🧩 Name & look › 🧍 Use a live 3D model…', words: 'glb model 3d character import mesh ccbs character builder', at: 'inspector', target: '[data-tut="obj-look"]', tab: 'object', needsObject: true },
  { id: 'code', icon: '</>', title: 'See the code', what: 'The JavaScript your blocks make, for any node; turn an event into code to change it.', where: 'Inspector › </> Code tab.', words: 'code javascript script programming source', at: 'inspector', target: '.tab-code', tab: 'object', needsObject: true },
  { id: 'search', icon: '🔍', title: 'Search functions and blocks', what: 'Find any block, function or node by name (Ctrl/⌘+K).', where: 'The 🔍 at the top.', words: 'search find function block help', at: 'top', target: '[aria-label="Search"]' },
  { id: 'undo', icon: '↶', title: 'Undo and redo', what: 'Up to 50 changes back (Ctrl/⌘+Z).', where: '↶ ↷ at the top.', words: 'undo redo mistake back', at: 'top', target: '[aria-label="Undo"]' },
  { id: 'save', icon: '💾', title: 'Save, open and export', what: 'Save your project as a .zip, open one, or export a game anyone can play.', where: 'File menu, top left.', words: 'save load open export share zip html download file', at: 'top', target: '.menu-btn' },
  { id: 'save-game', icon: '📂', title: 'Save the player’s progress', what: 'Save and load the game’s state on the device (slots, saved variables, the score).', where: 'Game blocks (💾 Save the game in slot…) and ⚙️ Game tab settings.', words: 'save progress slot load checkpoint persist', at: 'inspector', target: '[data-tut="add-block"]', tab: 'object', needsObject: true, blocks: ['saveSlot', 'loadSlot', 'saveGame'] },
  { id: 'silent', icon: '🔔', title: 'Sound on Silent', what: 'Whether the game’s sound plays with an iPhone’s Silent switch on.', where: '⚙️ Game tab › 🎮 Game & screen.', words: 'silent mute iphone ios ringer sound switch', at: 'game', target: card('🎮 Game & screen'), tab: 'game' },
  { id: 'folders', icon: '📁', title: 'Folders', what: 'Keep assets tidy in folders of your own; hold one to move it.', where: 'The 📂 beside each kind in Assets.', words: 'folder organize tidy group assets', at: 'assets', target: '.tree' },
  { id: 'academy', icon: '🎓', title: 'Tutorials (the Academy)', what: 'Build real games step by step, with hints and Do it for me.', where: 'Help › 🎓 Academy.', words: 'tutorial learn lesson academy course help how', at: 'top', target: '.menu-btn' },
  { id: 'lessons', icon: '⏱', title: 'Two-minute lessons', what: 'One thing each — events as sentences, dragging, grids, a turret on its hull, this copy or every copy, tidy events, the finger, timers — in a minute or three, on a tiny project of its own: your game is put aside while it runs and comes back as it was.', where: 'Help › 🎓 Academy › ⏱ Two-minute lessons; the 🎓 over a node’s events; “🎓 2-minute lesson” on a feature here.', words: 'lesson lessons learn quick short two minute 2-minute mechanic teach how', at: 'top', target: '.menu-btn' },
  { id: 'home', icon: '🏠', title: 'Home: your games', what: 'Every game kept on this device, each a card with a picture of its first room and when it was last edited: open one (the one you’re on is kept first), start a new one (empty, a template or a sample), duplicate, rename, export a .zip, delete with ↶ undo. Two-minute lessons and 📸 snapshots are there too.', where: 'File › 🏠 Home, or tap ⚒️ PocketForge at the top left.', words: 'home games my games library projects list open switch another game new game recent start screen saved kept device duplicate copy rename delete export import zip templates samples lessons', at: 'top', target: '.menu-btn' },
];

/** Search: every word typed found in the feature's title, what, where, words, or its blocks' names. */
export function findFeatures(q: string): Feature[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return FEATURES;
  const scored = FEATURES.map((f) => {
    const hay = `${f.title} ${f.what} ${f.where} ${f.words} ${(f.blocks ?? []).map((b) => BLOCK_MAP[b]?.label ?? b).join(' ')}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return null;
    const score = words.reduce((n, w) => n + (f.title.toLowerCase().includes(w) ? 3 : 0) + (f.words.includes(w) ? 2 : 0) + 1, 0);
    return { f, score };
  }).filter((x): x is { f: Feature; score: number } => !!x);
  return scored.sort((a, b) => b.score - a.score).map((x) => x.f);
}

/** Open the finder. */
export function openFinder(start = '') {
  const results = h('div', { class: 'finder-list' });
  const box = h('input', { class: 'search-box', type: 'search', placeholder: '🧭 What are you looking for? (health bar, joystick, save…)', value: start, spellcheck: false, autocapitalize: 'off', autocorrect: 'off', oninput: () => draw() }) as HTMLInputElement;
  let openId = '';
  const draw = () => {
    const found = findFeatures(box.value);
    results.replaceChildren(...(found.length ? found.map((f) => row(f)) : [h('p', { class: 'hint' }, 'Nothing found. Try another word, or 🔍 at the top to search blocks and functions.')]));
  };
  const row = (f: Feature) => {
    const open = openId === f.id;
    const tut = f.tutorial ? TUTORIALS.find((t) => t.id === f.tutorial) : undefined;
    // ⏱ the two-minute lessons on it
    const lessons = lessonsFor(f.id);
    return h('div', { class: 'finder-item' + (open ? ' open' : '') },
      h('button', { class: 'finder-head', onclick: () => { openId = open ? '' : f.id; draw(); } },
        h('span', { class: 'finder-ico' }, f.icon), h('span', { class: 'finder-title' }, f.title, lessons.length ? h('span', { class: 'finder-lesson', title: 'A two-minute lesson on it' }, ' 🎓') : null), h('span', { class: 'chev' }, open ? '▾' : '▸')),
      open && h('div', { class: 'finder-body' },
        h('p', null, f.what),
        h('p', { class: 'hint tiny' }, '📍 ', f.where),
        f.blocks?.length ? h('p', { class: 'hint tiny' }, '🧩 ', f.blocks.filter((b) => BLOCK_MAP[b]).map((b) => BLOCK_MAP[b].label.replace(/\{(\w+)\}/g, '…')).join(' · ')) : null,
        f.code ? h('p', { class: 'hint tiny' }, '</> ', h('code', null, f.code)) : null,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small primary', onclick: () => { close(); showMe(f); } }, '🔎 Show me'),
          tut && h('button', { class: 'btn small', onclick: () => { close(); void startTutorial(tut); } }, `🎓 Learn it: ${tut.title}`),
          // (your game is put aside while it runs, and comes back as it was)
          ...lessons.map((l) => h('button', { class: 'btn small', 'data-lesson': l.id, title: l.about, onclick: () => { close(); void startLesson(l.id); } }, lessons.length > 1 ? `🎓 ${l.minutes}-minute lesson: ${l.icon} ${l.title}` : `🎓 ${l.minutes}-minute lesson`)))),
    );
  };
  const close = sheet('🧭 Where is…?', h('div', { class: 'finder' }, box, results), { wide: true });
  draw();
  requestAnimationFrame(() => box.focus());
}

// ============================================================
// 🔎 Show me: the right tab, the right card, the control ringed
// ============================================================
let pointing: (() => void) | null = null;

export function showMe(f: Feature) {
  pointing?.();
  // (its inspector needs an object: the one selected, or the first)
  if (f.needsObject && !state.selectedObjectId) state.selectedObjectId = state.project.objects[0]?.id ?? null;
  if (f.tab && f.tab !== state.tab && !(f.tab === 'object' && state.tab === 'code' && f.target === '.tab-code')) { state.tab = f.tab; }
  if (state.tool === 'ui' && f.at === 'inspector') state.tool = 'move';
  if (isUpright()) {
    if (f.at === 'assets') editorHooks.showTab('objects');
    else if (f.at === 'inspector') editorHooks.showTab('events');
    else if (f.at === 'game') editorHooks.showTab('game');
    else if (f.at === 'room') { editorHooks.showTab('room'); editorHooks.setSheet('peek'); }
  } else {
    if (f.at === 'assets') state.showLeft = true;
    if (f.at === 'inspector' || f.at === 'game') state.showRight = true;
  }
  changed('inspector');
  changed('selection');
  const ring = h('div', { class: 'tut-ring on' });
  const note = h('div', { class: 'tut-card show-me' },
    h('div', { class: 'tut-say' }, h('b', null, `${f.icon} ${f.title}`)),
    h('p', { class: 'tut-tip' }, f.what),
    !state.project.objects.length && f.needsObject ? h('p', { class: 'tut-tip' }, 'Make a node first (＋ by Assets): this is in its settings.') : null,
    h('div', { class: 'tut-foot' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => stop() }, '✓ Got it')));
  document.body.append(ring, note);
  let raf = 0, tries = 0, scrolled = false;
  const find = (): Element | null => {
    if (f.target.startsWith('card:')) {
      const title = f.target.slice(5);
      const t = [...document.querySelectorAll('.section-title')].find((e) => (e.textContent ?? '').trim().startsWith(title));
      return t?.closest('.card') ?? t ?? null;
    }
    return [...document.querySelectorAll(f.target)].find((e) => e.getBoundingClientRect().height > 0) ?? null;
  };
  const frame = () => {
    const el = find();
    // (in a folded card: open it)
    const folded = el?.closest('.card.folded');
    if (folded && tries++ < 3) (folded.querySelector('.fold-title') as HTMLElement | null)?.click();
    const r = el?.getBoundingClientRect();
    const show = !!r && r.height > 0;
    ring.classList.toggle('on', show);
    if (show && r) {
      if (!scrolled) { scrolled = true; if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth || hidden(el!, r)) el!.scrollIntoView({ block: "center", inline: "center" }); raf = requestAnimationFrame(frame); return; }
      Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${Math.min(r.height, innerHeight * 0.5) + 8}px` });
      const low = r.top + Math.min(r.height, innerHeight * 0.5) / 2 > innerHeight / 2;
      note.classList.toggle('top', low);
      note.classList.toggle('bottom', !low);
      const tabs = document.querySelector('.portrait-tabs');
      const th = tabs && tabs.getBoundingClientRect().height > 0 ? tabs.getBoundingClientRect().height : 0;
      note.style.bottom = !low && th ? `${th + 6}px` : '';
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  const stop = () => { cancelAnimationFrame(raf); ring.remove(); note.remove(); pointing = null; };
  pointing = stop;
  // (it goes once it's been looked at: the control tapped, or 12 seconds)
  window.setTimeout(() => { if (pointing === stop) stop(); }, 12000);
}
