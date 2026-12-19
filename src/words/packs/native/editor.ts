// words/packs/native/editor.ts
// ------------------------------------------------------------
// 📘 NATIVE WORDS for the editor's changes (ops/types.ts): "make a node called Coin", "make the rock red", "rename
// Rock to Boulder", "place 3 rocks", "show the score", "give the player 3 lives". What's said is a change, checked
// and done by the operations layer like any other (Review changes when it's big; one undo step).
//
// A slot fills the change's field by a dotted path ('node', 'look.color', 'rules.win.0.value'); a 'node' slot fills
// it with { name } (a change names a node by NodeRef), any other with the value. A change's own fields (`fields`)
// go in first. Each test's `fields` are the whole change but its `op`: the entry's own fields and what's said.
//
// LEFT OUT, as they can't be said cleanly: a node by itself ("make it red": a change names its node -- the node said
// is the one changed); the game's size in one go ("800 by 600" is two changes: width and height are said apart);
// rules that name nodes (clear all the rocks, reach the flag: a rule names them as text, a 'node' slot fills
// { name }); folders (folder.move names what it moves by its id).
// ------------------------------------------------------------
import type { PackPart, Role, Slot, WordEntry } from '../../types';

type Fields = Record<string, unknown>;
/** A test: the sentence, and the fields it sets (the entry's own fields are added to them). */
type T = [say: string, fields?: Fields];

const s = (role: Role, more: Partial<Slot> = {}): Slot => ({ role, ...more });
/** A node named: its { name } goes in the change's `node`. */
const NODE = (): Slot => s('node');

/** `a` with `b` laid over it, all the way down (lists item by item); new objects, `a` and `b` untouched. */
function over(a: unknown, b: unknown): unknown {
  if (Array.isArray(a) && Array.isArray(b)) return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (i < b.length ? over(a[i], b[i]) : a[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Fields = { ...(a as Fields) };
    for (const [k, v] of Object.entries(b as Fields)) out[k] = k in out ? over(out[k], v) : v;
    return out;
  }
  return b === undefined ? a : b;
}

/** An entry for the change `op`: native/op/<op>/<n>. */
function op(name: string, n: number, e: { phrases: string[]; slots?: Record<string, Slot>; fields?: Fields; says: string; tests: T[] }): WordEntry {
  return {
    id: `native/op/${name}/${n}`,
    target: e.fields ? { kind: 'op', op: name, fields: e.fields } : { kind: 'op', op: name },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, fields]) => ({ say, make: { kind: 'op' as const, id: name, fields: over(e.fields ?? {}, fields ?? {}) as Fields } })),
  };
}

/** Taking a behaviour off a node: its id, how it's called, and a sentence for its test. */
const OFF: [id: string, called: string, test: string][] = [
  ['draggable', '(draggable|dragging)', 'remove draggable from the rock'],
  ['gridSnap', '(grid snapping|grid snap|snapping)', 'remove grid snapping from the rock'],
  ['platformer', '(platformer|platformer character)', 'take the platformer off the rock'],
  ['movingPlatform', '(moving platform|elevator|lift)', 'remove moving platform from the rock'],
  ['platform', 'platform', 'remove the platform behaviour from the rock'],
  ['topDown', '(top down movement|top - down movement|top down)', 'remove top down movement from the rock'],
  ['vehicle', '(vehicle steering|vehicle|car steering)', 'remove vehicle steering from the rock'],
  ['joint', '(joint|rope)', 'remove the joint from the rock'],
  ['wander', '(wander|wandering)', 'remove wander from the rock'],
  ['flock', '(flock|flocking)', 'remove flocking from the rock'],
  ['pathfinding', '(pathfinding|path finding)', 'remove pathfinding from the rock'],
  ['followAttack', '(follow and attack|chase and attack)', 'remove follow and attack from the rock'],
  ['hunter', '(hunter|hunter ai)', 'remove hunter from the rock'],
  ['predator', 'predator', 'remove the predator from the rock'],
  ['health', '(health and damage|health)', 'remove health and damage from the rock'],
  ['bodyStats', '(body stats|vitals)', 'remove body stats from the rock'],
  ['humanControls', '(human controls|person controls)', 'remove human controls from the rock'],
  ['autoShooter', '(auto shooter|auto - shooter|autoshooter)', 'remove the auto shooter from the rock'],
  ['bobSway', '(bob and sway|bobbing)', 'remove bob and sway from the rock'],
  ['pulse', '(pulse|pulsing)', 'remove pulse from the rock'],
  ['flashFade', '(flash and fade|flashing and fading)', 'remove flash and fade from the rock'],
  ['shake', '(shake|shaking)', 'take the shake off the rock'],
  ['tween', '(tween|tweening)', 'remove the tween from the rock'],
  ['collectible', '(collectible|pickup)', 'remove collectible from the rock'],
  ['inventory', '(inventory|bag)', 'take the bag off the rock'],
  ['weatherEffects', '(weather effects|weather reaction)', 'remove weather effects from the rock'],
  ['colonyNest', '(colony nest|hatching nest)', 'remove colony nest from the rock'],
  ['interactable', '(interactable|door|portal)', 'remove interactable from the rock'],
  ['survival', '(survival needs|hunger and thirst)', 'remove survival needs from the rock'],
  ['combatant', '(combatant|melee attack|ranged attack)', 'remove combatant from the rock'],
  ['npcTalker', '(npc talker|talking npc|villager)', 'remove npc talker from the rock'],
  ['statusBars', '(status bars|floating bars)', 'remove status bars from the rock'],
  ['statusEffects', '(status effects|poison and burn)', 'remove status effects from the rock'],
  ['minimap', '(minimap|radar|mini map)', 'remove the minimap from the rock'],
  ['prop', '(world prop|harvestable|shelter|trap)', 'remove world prop from the rock'],
  ['bodyTemp', '(body temperature|warmth)', 'remove body temperature from the rock'],
  ['colonyPaths', '(colony paths|colony pathfinder|scent trail)', 'remove colony paths from the rock'],
  ['quests', '(quest log|quests|checklist)', 'remove quests from the rock'],
  ['lightSource', '(light source|light|torch|lamp)', 'remove the light source from the rock'],
  ['ambientLife', '(ambient life|butterflies|ambient creatures)', 'remove ambient life from the rock'],
  ['crafting', '(crafting|crafting station|workbench)', 'remove crafting from the rock'],
  ['checkpoint', '(checkpoint|respawn point)', 'remove checkpoint from the rock'],
  ['visionCone', '(vision cone|stealth guard)', 'remove the vision cone from the rock'],
  ['turret', '(turret|tower|cannon)', 'remove the turret from the rock'],
  ['moveAbilities', '(move abilities|dash|double jump|wall jump|sprint)', 'remove move abilities from the rock'],
  ['screenFx', '(screen effects|screen fx)', 'remove screen effects from the rock'],
  ['shop', '(shop|merchant|vendor|store|market stall)', 'remove the shop from the rock'],
  ['dialogueChoices', '(dialogue choices|conversation menu|reply menu)', 'remove dialogue choices from the rock'],
  ['hotbar', '(hotbar|item bar|item slots)', 'remove the hotbar from the rock'],
  ['waves', '(survival waves|enemy waves|wave spawner)', 'remove the wave spawner from the rock'],
  ['lockedDoor', '(locked door|key door|pressure plate door)', 'remove locked door from the rock'],
  ['schedule', '(daily schedule|routine|schedule)', 'remove the schedule from the rock'],
  ['lookAround3d', '(look around|first person view|third person view)', 'remove look around from the rock'],
  ['lootDrop', '(loot drop|loot table|weighted loot|loot pickup)', 'remove loot drop from the rock'],
  ['saveSlots', '(save slots|autosave|save system)', 'remove save slots from the rock'],
  ['companion', '(companion|sidekick|pet)', 'remove the companion from the rock'],
  ['crops', '(crops|crop|growing plant|seedling)', 'remove crops from the rock'],
  ['scoreCombo', '(score combo|combo counter)', 'remove score combo from the rock'],
  ['timingMinigame', '(timing minigame|skill check|minigame)', 'remove the timing minigame from the rock'],
  ['seasons', '(seasons|calendar|season cycle)', 'remove seasons from the rock'],
  ['achievements', '(achievements|trophies)', 'remove achievements from the rock'],
  ['cutscene', '(cutscene|cinematic|scripted sequence)', 'remove the cutscene from the rock'],
  ['equipment', '(equipment|gear slots|equipment slots)', 'remove equipment from the rock'],
  ['pathFollower', '(waypoint walker|waypoint follower|creep)', 'remove the waypoint walker from the rock'],
  ['noiseAlert', '(noise alert|hearing|ears)', 'remove noise alert from the rock'],
  ['carryThrow', '(carry and throw|carry & throw|pick up and throw)', 'remove carry and throw from the rock'],
  ['fogOfWar', '(fog of war|fog)', 'remove fog of war from the rock'],
  ['drivable', '(drivable|get in and out|enterable)', 'remove drivable from the rock'],
  ['reputation', '(reputation|faction standing|factions)', 'remove reputation from the rock'],
  ['builder', '(build mode|builder|placement mode)', 'remove build mode from the rock'],
  ['pressurePlate', '(pressure plate|floor switch|pressure pad)', 'remove pressure plate from the rock'],
  ['fishing', '(fishing|a fishing rod)', 'remove fishing from the rock'],
  ['knockback', '(knockback|knocked back|hit stun)', 'remove knockback from the rock'],
  ['breakable', '(breakable|destructible|smashable)', 'remove breakable from the rock'],
  ['wallJump', '(wall kick|wall kicks|wall sliding|wall slide)', 'remove the wall kick from the rock'],
  ['dayNight', '(day night cycle|day and night cycle|daylight cycle|sun cycle)', 'remove the day night cycle from the rock'],
  ['variableJump', '(variable jump|jump height|short hop|fast fall)', 'remove the variable jump from the rock'],
  ['bouncePad', '(bounce pad|trampoline|springboard)', 'remove bounce pad from the rock'],
  ['slipperySurface', '(slippery surface|ice|icy floor)', 'remove slippery surface from the rock'],
  ['conveyorBelt', '(conveyor belt|conveyor|treadmill)', 'remove conveyor belt from the rock'],
  ['crumblingPlatform', '(crumbling platform|crumbling floor|collapsing platform)', 'remove crumbling platform from the rock'],
  ['diggableWorld', '(diggable world|dig world|ant farm|digging world)', 'remove diggable world from the rock'],
  ['teleporter', '(teleporter|warp)', 'remove teleporter from the rock'],
  ['forceZone', '(wind|current|conveyor|force zone)', 'remove force zone from the rock'],
  ['magnet', '(magnet|attract)', 'remove magnet from the rock'],
  ['climbing', '(climbing|climb|ladder)', 'remove climbing from the rock'],
  ['swimming', '(swimming|swim|breath)', 'remove swimming from the rock'],
  ['dodgeRoll', '(dodge roll|dodge|roll)', 'remove dodge roll from the rock'],
  ['stealth', '(stealth|sneaking|crouching)', 'remove stealth from the rock'],
  ['encumbrance', '(carry weight|encumbrance|weight limit)', 'remove carry weight from the rock'],
  ['lives', '(lives|extra lives)', 'remove lives from the rock'],
  ['trap', '(spike trap|snare|bomb trap)', 'remove spike trap from the rock'],
  ['colony', '(colony worker|colony job)', 'remove colony worker from the rock'],
  ['loot', '(loot|drops loot)', 'remove loot from the rock'],
  ['mover', '(moves by itself|mover)', 'remove moves by itself from the rock'],
  ['spawner', 'spawner', 'remove the spawner from the rock'],
  ['physicsBody', '(physics body|physics|ball physics)', 'remove the physics body from the rock'],
  ['gate', '(gate|multiplier gate)', 'take the gate off the rock'],
  ['turnBattler', '(turn battler|turn battle unit)', 'remove the turn battler from the rock'],
  ['battleWaves', '(turn battle waves|battle waves)', 'remove the turn battle waves from the rock'],
  ['raceTrack', '(race track|racetrack)', 'remove the race track from the rock'],
  ['battleMachine', '(battle machine|machine)', 'remove the battle machine from the rock'],
  ['arenaBattle', '(arena|battle arena)', 'remove the arena from the rock'],
  ['pilotCards', 'pilot cards', 'remove the pilot cards from the rock'],
  ['machineBuilder', '(machine builder|garage)', 'remove the machine builder from the rock'],
  ['pilotPower', '(pilot power|special power)', 'remove the pilot power from the rock'],
  ['racer', '(racer|racing)', 'remove the racer from the rock'],
  // ⚔️ the Battle Bag presets
  ['bagSpawner', 'bag spawner', 'remove the bag spawner from the rock'],
  ['mergeLevels', '(merge levels|merging)', 'remove merge levels from the rock'],
  ['laneFighter', '(lane fighter|lane fighting)', 'remove the lane fighter from the rock'],
  ['waveDirector', '(wave director|waves)', 'remove the wave director from the rock'],
  ['summonTray', '(summon tray|summoning)', 'remove the summon tray from the rock'],
  ['trashCan', '(trash can|trash)', 'take the trash can off the rock'],
  ['bagTotals', '(totals and card|bag totals|totals)', 'remove the totals and card from the rock'],
  ['laneBase', '(base|lane base)', 'remove the base from the rock'],
];

/** A minimap in a corner: its corner's value and words. */
const CORNERS: [value: string, words: string][] = [['tl', 'top left'], ['tr', 'top right'], ['bl', 'bottom left'], ['br', 'bottom right']];

export const EDITOR: PackPart = {
  entries: [
    // ---------------- 🔷 nodes ----------------
    op('node.ensure', 1, {
      phrases: ['(make|add) a node (called|named) {name}', '(make|add) a {name} node'],
      slots: { name: s('text') },
      says: 'make a node called {name}',
      tests: [['make a node called Gem', { name: 'Gem' }], ['add a Star node', { name: 'Star' }]],
    }),
    op('node.ensure', 2, {
      phrases: ['(make|add) a node (called|named) {name} (with|that looks like) {emoji}', '(make|add) a {emoji} (called|named) {name}'],
      slots: { name: s('text'), emoji: s('emoji', { to: 'look.emoji' }) },
      says: 'make a node called {name} that looks like {emoji}',
      tests: [['make a node called Gem that looks like 💎', { name: 'Gem', look: { emoji: '💎' } }], ['add a 🍎 called Apple', { name: 'Apple', look: { emoji: '🍎' } }]],
    }),
    op('node.ensure', 3, {
      phrases: ['(make|add) a {colour} node (called|named) {name}'],
      slots: { colour: s('color', { to: 'look.color' }), name: s('text') },
      says: 'make a {colour} node called {name}',
      tests: [['make a red node called Wall', { name: 'Wall', look: { color: '#ff0000' } }]],
    }),
    op('node.create', 1, {
      phrases: ['(make|add|create) a new node (called|named) {name}', '(make|add|create) a brand new node (called|named) {name}'],
      slots: { name: s('text') },
      says: 'make a new node called {name}',
      tests: [['make a new node called Gem', { name: 'Gem' }]],
    }),
    op('node.copy', 1, {
      phrases: ['make a copy of {from} (called|named) {name}', '(copy|duplicate) {from} (as|and call it|into) {name}'],
      slots: { from: s('node'), name: s('text') },
      says: 'make a copy of {from} called {name}',
      tests: [['make a copy of Rock called Boulder', { from: { name: 'Rock' }, name: 'Boulder' }], ['duplicate the ship as Enemy', { from: { name: 'Ship' }, name: 'Enemy' }]],
    }),
    op('node.rename', 1, {
      phrases: ['rename {node} [to] {to}', 'change the name of {node} to {to}', '(call|name) {node} {to} instead'],
      slots: { node: NODE(), to: s('text') },
      says: 'rename {node} to {to}',
      tests: [['rename Rock to Boulder', { node: { name: 'Rock' }, to: 'Boulder' }], ['change the name of the ship to Hero', { node: { name: 'Ship' }, to: 'Hero' }]],
    }),
    op('node.delete', 1, {
      phrases: ['delete [the] node {node}', 'delete [the] {node} node', '(delete|remove) {node} from the (game|project)'],
      slots: { node: NODE() },
      says: 'delete the node {node}',
      tests: [['delete the node Rock', { node: { name: 'Rock' } }], ['remove the coin from the game', { node: { name: 'Coin' } }]],
    }),
    op('node.look', 1, {
      phrases: ['make {node} {colour}', '(colour|color|paint) {node} {colour}', 'make {node} (the colour|the color|coloured|colored) {colour}', 'change [the] (colour|color) of {node} to {colour}'],
      slots: { node: NODE(), colour: s('color', { to: 'look.color' }) },
      says: 'make {node} {colour}',
      tests: [['make the rock red', { node: { name: 'Rock' }, look: { color: '#ff0000' } }], ['change the colour of the ship to red', { node: { name: 'Ship' }, look: { color: '#ff0000' } }]],
    }),
    op('node.look', 2, {
      phrases: ['make {node} look like {emoji}', '(turn|change) {node} into {emoji}', 'change [the] emoji of {node} to {emoji}'],
      slots: { node: NODE(), emoji: s('emoji', { to: 'look.emoji' }) },
      says: 'make {node} look like {emoji}',
      tests: [['make the rock look like 🪨', { node: { name: 'Rock' }, look: { emoji: '🪨' } }]],
    }),
    op('node.look', 3, {
      phrases: ['make {node} {w} [(px|pixels)] wide', 'set [the] width of {node} to {w}'],
      slots: { node: NODE(), w: s('number', { to: 'look.w' }) },
      says: 'make {node} {w} px wide',
      tests: [['make the rock 80 pixels wide', { node: { name: 'Rock' }, look: { w: 80 } }]],
    }),
    op('node.look', 4, {
      phrases: ['make {node} {h} [(px|pixels)] (tall|high)', 'set [the] height of {node} to {h}'],
      slots: { node: NODE(), h: s('number', { to: 'look.h' }) },
      says: 'make {node} {h} px tall',
      tests: [['make the rock 60 pixels tall', { node: { name: 'Rock' }, look: { h: 60 } }]],
    }),
    op('node.look', 5, {
      phrases: ['make {node} {w} by {h}', '(resize|size) {node} [to] {w} by {h}'],
      slots: { node: NODE(), w: s('number', { to: 'look.w' }), h: s('number', { to: 'look.h' }) },
      says: 'make {node} {w} by {h}',
      tests: [['make the rock 80 by 60', { node: { name: 'Rock' }, look: { w: 80, h: 60 } }]],
    }),
    op('node.look', 6, {
      phrases: ['make {node} a circle', 'make {node} round'],
      slots: { node: NODE() },
      fields: { look: { shape: 'circle' } },
      says: 'make {node} a circle',
      tests: [['make the rock a circle', { node: { name: 'Rock' } }]],
    }),
    op('node.look', 7, {
      phrases: ['make {node} a (box|square)'],
      slots: { node: NODE() },
      fields: { look: { shape: 'box' } },
      says: 'make {node} a box',
      tests: [['make the coin a square', { node: { name: 'Coin' } }]],
    }),
    op('node.flag', 1, {
      phrases: ['make {node} playable', 'let the player control {node}', 'make {node} (a playable character|controllable)'],
      slots: { node: NODE() },
      fields: { flag: 'playable', value: true },
      says: 'make {node} playable',
      tests: [['make the ship playable', { node: { name: 'Ship' } }]],
    }),
    op('node.flag', 2, {
      phrases: ['make {node} not playable', "(stop|don't) let the player control {node}"],
      slots: { node: NODE() },
      fields: { flag: 'playable', value: false },
      says: 'make {node} not playable',
      tests: [['make the player not playable', { node: { name: 'Player' } }]],
    }),
    op('node.flag', 3, {
      phrases: ['pin {node} to the screen', '(stick|fix) {node} to the screen'],
      slots: { node: NODE() },
      fields: { flag: 'gui', value: true },
      says: 'pin {node} to the screen',
      tests: [['pin the coin to the screen', { node: { name: 'Coin' } }]],
    }),
    op('node.flag', 4, {
      phrases: ['unpin {node} [from the screen]'],
      slots: { node: NODE() },
      fields: { flag: 'gui', value: false },
      says: 'unpin {node} from the screen',
      tests: [['unpin the coin', { node: { name: 'Coin' } }]],
    }),
    op('node.flag', 5, {
      phrases: ['make {node} persistent', 'keep {node} (between|across) rooms', 'make {node} (carry over|stay) between rooms'],
      slots: { node: NODE() },
      fields: { flag: 'persistent', value: true },
      says: 'keep {node} between rooms',
      tests: [['keep the player between rooms', { node: { name: 'Player' } }]],
    }),
    op('node.flag', 6, {
      phrases: ['make {node} not persistent', "(don't|stop) (keep|keeping) {node} between rooms"],
      slots: { node: NODE() },
      fields: { flag: 'persistent', value: false },
      says: 'make {node} not persistent',
      tests: [['make the player not persistent', { node: { name: 'Player' } }]],
    }),
    op('node.flag', 7, {
      phrases: ['make {node} (stop at|stopped by|blocked by) (walls|solid tiles)', 'make {node} bump into (walls|solid tiles)'],
      slots: { node: NODE() },
      fields: { flag: 'solidTiles', value: true },
      says: 'make {node} stop at solid tiles',
      tests: [['make the player stop at walls', { node: { name: 'Player' } }]],
    }),
    op('node.flag', 8, {
      phrases: ['let {node} (go|walk|pass) through (walls|solid tiles)'],
      slots: { node: NODE() },
      fields: { flag: 'solidTiles', value: false },
      says: 'let {node} go through solid tiles',
      tests: [['let the player go through walls', { node: { name: 'Player' } }]],
    }),
    op('node.layer', 1, {
      phrases: ['(put|move) {node} (on|to) layer {layer}', 'set [the] layer of {node} to {layer}'],
      slots: { node: NODE(), layer: s('number') },
      says: 'put {node} on layer {layer}',
      tests: [['put the rock on layer 3', { node: { name: 'Rock' }, layer: 3 }]],
    }),

    // ---------------- 🔢 variables ----------------
    op('var.set', 1, {
      phrases: ['give {node} a variable {name} [(starting at|of|set to|that starts at)] {value}', '{node} starts with {value} {name}'],
      slots: { node: NODE(), name: s('var'), value: s('number') },
      says: 'give {node} a variable {name} starting at {value}',
      tests: [['give the rock a variable hp starting at 3', { node: { name: 'Rock' }, name: 'hp', value: 3 }], ['the ship starts with 5 ammo', { node: { name: 'Ship' }, name: 'ammo', value: 5 }]],
    }),
    op('var.set', 2, {
      phrases: ['(make|add) a (global|game) variable {name} [(starting at|of|set to|that starts at)] {value}', 'the game starts with {value} {name}'],
      slots: { name: s('var'), value: s('number') },
      says: 'make a game variable {name} starting at {value}',
      tests: [['the game starts with 100 gold', { name: 'gold', value: 100 }], ['make a global variable gold starting at 50', { name: 'gold', value: 50 }]],
    }),
    op('var.set', 3, {
      phrases: ['make [the] {name} of {node} start at {value}', '(set|make) [the] starting {name} of {node} [to] {value}'],
      slots: { name: s('var'), node: NODE(), value: s('number') },
      says: 'make the {name} of {node} start at {value}',
      tests: [['make the hp of the ship start at 5', { node: { name: 'Ship' }, name: 'hp', value: 5 }]],
    }),
    op('var.delete', 1, {
      phrases: ['delete [the] variable {name} (of|from) {node}', 'delete [the] {name} variable (of|from) {node}'],
      slots: { name: s('var'), node: NODE() },
      says: 'delete the variable {name} of {node}',
      tests: [['delete the variable ammo from the ship', { name: 'ammo', node: { name: 'Ship' } }]],
    }),
    op('var.delete', 2, {
      phrases: ['delete [the] (global|game) variable {name}', "delete [the] game's {name} variable"],
      slots: { name: s('var') },
      says: 'delete the game variable {name}',
      tests: [['delete the global variable gold', { name: 'gold' }]],
    }),

    // ---------------- 🧲 a behaviour taken off ----------------
    ...OFF.map(([id, called, test], i) => op('behaviour.remove', i + 1, {
      phrases: [`(remove|take off) [the] ${called} [behaviour] (from|off) {node}`, `take [the] ${called} [behaviour] off {node}`],
      slots: { node: NODE() },
      fields: { id },
      says: `take the ${called.replace(/^\(|\)$/g, '').split('|')[0]} behaviour off {node}`,
      tests: [[test, { node: { name: 'Rock' } }]],
    })),

    // ---------------- 📍 the room ----------------
    op('copy.ensure', 1, {
      phrases: ['place {count} {node}', 'put {count} {node} in the room', '(add|place) {count} copies of {node}', 'have {count} {node} in the room'],
      slots: { count: s('number'), node: NODE() },
      says: 'place {count} {node} in the room',
      tests: [['place 3 rocks', { count: 3, node: { name: 'Rock' } }], ['put 5 coins in the room', { count: 5, node: { name: 'Coin' } }]],
    }),
    op('copy.ensure', 2, {
      phrases: ['(place|put) {count} {node} in [the] room {room}', '(add|place) {count} copies of {node} in [the] room {room}'],
      slots: { count: s('number'), node: NODE(), room: s('room', { to: 'room.name' }) },
      says: 'place {count} {node} in the room {room}',
      tests: [['place 3 rocks in the room Level 2', { count: 3, node: { name: 'Rock' }, room: { name: 'Level 2' } }]],
    }),
    op('copy.place', 1, {
      phrases: ['(put|place) [(a|one)] {node} at {x} {y}', '(put|place) [(a|one)] {node} at x {x} [and] y {y}'],
      slots: { node: NODE(), x: s('number'), y: s('number') },
      says: 'put a {node} at {x} {y}',
      tests: [['put a rock at 100 200', { node: { name: 'Rock' }, x: 100, y: 200 }], ['place a coin at x 50 y 80', { node: { name: 'Coin' }, x: 50, y: 80 }]],
    }),
    op('copy.place', 2, {
      phrases: ['(put|place) [(a|one)] {node} at {x} {y} in [the] room {room}', '(put|place) [(a|one)] {node} at x {x} [and] y {y} in [the] room {room}'],
      slots: { node: NODE(), x: s('number'), y: s('number'), room: s('room', { to: 'room.name' }) },
      says: 'put a {node} at {x} {y} in the room {room}',
      tests: [['put a coin at 300 120 in the room Menu', { node: { name: 'Coin' }, x: 300, y: 120, room: { name: 'Menu' } }]],
    }),

    // ---------------- 🚪 the game ----------------
    op('room.ensure', 1, {
      phrases: ['(make|add) a [new] room (called|named) {name}', '(make|add) a new room {name}'],
      slots: { name: s('text') },
      says: 'make a room called {name}',
      tests: [['make a room called Level 3', { name: 'Level 3' }], ['add a new room named Boss', { name: 'Boss' }]],
    }),
    // ---------------- 🧊 3D rooms and 🎥 cameras ----------------
    op('room.view3d', 1, {
      phrases: ['(make|turn) (this|the) room [into] (3d|3 d)', 'play (this|the) room in (3d|3 d)', '(turn on|switch to|use) (3d|3 d) [for (this|the) room]'],
      fields: { on: true },
      says: 'make this room 3D',
      tests: [['make this room 3d', { on: true }], ['play the room in 3d', { on: true }], ['turn on 3d', { on: true }]],
    }),
    op('room.view3d', 2, {
      phrases: ['(make|turn) (this|the) room [into] (flat|2d|2 d)', 'play (this|the) room (flat|in 2d|in 2 d)', '(turn off|switch off) (3d|3 d) [for (this|the) room]', '(switch|go) back to (2d|2 d)'],
      fields: { on: false },
      says: 'make this room flat',
      tests: [['make this room 2d', { on: false }], ['play the room flat', { on: false }], ['turn off 3d', { on: false }]],
    }),
    op('room.view3d', 3, {
      phrases: ['(make|turn) (all|every) [of the] room[s] [into] (3d|3 d)', 'play (all|every) [of the] room[s] in (3d|3 d)', 'convert (all|every) [of the] room[s] to (3d|3 d)'],
      fields: { on: true, all: true },
      says: 'make every room 3D',
      tests: [['make all rooms 3d', { on: true, all: true }], ['convert every room to 3d', { on: true, all: true }]],
    }),
    op('room.view3d', 4, {
      phrases: ['(make|turn) (all|every) [of the] room[s] [into] (flat|2d|2 d)', 'play (all|every) [of the] room[s] (flat|in 2d|in 2 d)', 'convert (all|every) [of the] room[s] to (2d|2 d)'],
      fields: { on: false, all: true },
      says: 'make every room flat',
      tests: [['make all rooms 2d', { on: false, all: true }], ['convert every room to 2d', { on: false, all: true }]],
    }),
    op('camera3d.add', 1, {
      phrases: ['add [a] (first person|1st person|first-person) camera', '(make|give) me a (first person|1st person) camera'],
      fields: { kind: 'first' },
      says: 'add a first person camera',
      tests: [['add a first person camera', { kind: 'first' }], ['add a 1st person camera', { kind: 'first' }]],
    }),
    op('camera3d.add', 2, {
      phrases: ['add [a] (third person|3rd person|third-person) camera', '(make|give) me a (third person|3rd person) camera'],
      fields: { kind: 'third' },
      says: 'add a third person camera',
      tests: [['add a third person camera', { kind: 'third' }], ['add a 3rd person camera', { kind: 'third' }]],
    }),
    op('camera3d.add', 3, {
      phrases: ['add [a] (follow|chase) camera', '(make|give) me a (follow|chase) camera'],
      fields: { kind: 'follow' },
      says: 'add a follow camera',
      tests: [['add a follow camera', { kind: 'follow' }], ['add a chase camera', { kind: 'follow' }]],
    }),
    op('camera3d.add', 4, {
      phrases: ['add [an] (orbit|orbiting) camera', 'add [a] camera that (orbits|goes round)'],
      fields: { kind: 'orbit' },
      says: 'add an orbit camera',
      tests: [['add an orbit camera', { kind: 'orbit' }]],
    }),
    op('camera3d.add', 5, {
      phrases: ['add [a] (top down|top-down|overhead|top) camera', 'add [a] camera (from above|looking down)'],
      fields: { kind: 'top' },
      says: 'add a top camera',
      tests: [['add a top down camera', { kind: 'top' }], ['add an overhead camera', { kind: 'top' }]],
    }),
    op('camera3d.add', 6, {
      phrases: ['add [a] (side view|side|side-on) camera', 'add [an] over the shoulder camera', 'add [a] shoulder camera'],
      fields: { kind: 'side' },
      says: 'add a side camera',
      tests: [['add a side camera', { kind: 'side' }]],
    }),
    op('camera3d.add', 7, {
      phrases: ['add [a] (static|fixed|still) camera', 'add [a] (3d|3 d) camera'],
      fields: { kind: 'static' },
      says: 'add a fixed 3D camera',
      tests: [['add a static camera', { kind: 'static' }], ['add a fixed camera', { kind: 'static' }], ['add a 3d camera', { kind: 'static' }]],
    }),
    op('setting.set', 1, {
      phrases: ['show [the] score [on the screen]', '(put|display) [the] score on [the] screen'],
      fields: { key: 'showScore', value: true },
      says: 'show the score',
      tests: [['show the score']],
    }),
    op('setting.set', 2, {
      phrases: ['hide [the] score', "(don't|do not) show [the] score"],
      fields: { key: 'showScore', value: false },
      says: 'hide the score',
      tests: [['hide the score']],
    }),
    op('setting.set', 3, {
      phrases: ['make the (game|screen) {value} [(px|pixels)] wide', 'set the (game|screen) width to {value}'],
      slots: { value: s('number') },
      fields: { key: 'width' },
      says: 'make the game {value} px wide',
      tests: [['make the game 800 pixels wide', { value: 800 }]],
    }),
    op('setting.set', 4, {
      phrases: ['make the (game|screen) {value} [(px|pixels)] (tall|high)', 'set the (game|screen) height to {value}'],
      slots: { value: s('number') },
      fields: { key: 'height' },
      says: 'make the game {value} px tall',
      tests: [['make the game 600 pixels tall', { value: 600 }]],
    }),
    op('setting.set', 5, {
      phrases: ['give the player {value} lives', '(start|begin) [the game] with {value} lives', 'the (game|player) starts with {value} lives', 'set [the] starting lives to {value}'],
      slots: { value: s('number') },
      fields: { key: 'lives' },
      says: 'give the player {value} lives',
      tests: [['give the player 3 lives', { value: 3 }], ['start with 5 lives', { value: 5 }]],
    }),
    op('setting.set', 6, {
      phrases: ['set [the] (max|maximum|most|full) health to {value}', 'make [the] health bar go up to {value}'],
      slots: { value: s('number') },
      fields: { key: 'healthMax' },
      says: 'set the most health to {value}',
      tests: [['set the max health to 200', { value: 200 }]],
    }),
    op('setting.set', 7, {
      phrases: ['show [the] health bar [(at the top|on the screen)]', 'put [the] health bar (at the top|on the screen)'],
      fields: { key: 'showHealth', value: true },
      says: 'show the health bar at the top',
      tests: [['show the health bar']],
    }),
    op('setting.set', 8, {
      phrases: ['hide [the] health bar', "(don't|do not) show [the] health bar"],
      fields: { key: 'showHealth', value: false },
      says: 'hide the health bar',
      tests: [['hide the health bar']],
    }),
    op('setting.set', 9, {
      phrases: ['make the background {value}', '(set|change) the background [(colour|color)] to {value}', '(paint|colour|color) the background {value}'],
      slots: { value: s('color') },
      fields: { key: 'background' },
      says: 'make the background {value}',
      tests: [['make the background red', { value: '#ff0000' }]],
    }),
    op('setting.set', 10, {
      phrases: ['call the score {value}', '(name|label) the score {value}', 'rename the score [to] {value}'],
      slots: { value: s('text') },
      fields: { key: 'scoreLabel' },
      says: 'call the score {value}',
      tests: [['call the score Coins', { value: 'Coins' }]],
    }),
    op('setting.set', 11, {
      phrases: ['keep a best score', '(keep|show|remember) the (best|high) score'],
      fields: { key: 'bestScore', value: true },
      says: 'keep a best score',
      tests: [['keep a best score']],
    }),
    op('setting.set', 12, {
      phrases: ['save the score [on this device]', 'keep the score between (games|plays)'],
      fields: { key: 'saveScore', value: true },
      says: 'save the score on this device',
      tests: [['save the score']],
    }),
    op('setting.set', 13, {
      phrases: ['show [the] (fps|frame rate)'],
      fields: { key: 'showFps', value: true },
      says: 'show the frame rate',
      tests: [['show the fps']],
    }),
    op('setting.set', 14, {
      phrases: ['hide [the] (fps|frame rate)'],
      fields: { key: 'showFps', value: false },
      says: 'hide the frame rate',
      tests: [['hide the frame rate']],
    }),
    ...CORNERS.map(([value, words], i) => op('setting.set', 15 + i, {
      phrases: [`(show|add|put) a (minimap|mini map) in the ${words} [corner]`],
      fields: { key: 'minimap', value },
      says: `show a minimap in the ${words} corner`,
      tests: [[`show a minimap in the ${words} corner`]],
    })),
    op('setting.set', 19, {
      phrases: ['hide [the] (minimap|mini map)', 'take [the] (minimap|mini map) away'],
      fields: { key: 'minimap', value: '' },
      says: 'hide the minimap',
      tests: [['hide the minimap']],
    }),

    // ---------------- 🏁 win & lose: a rule each (it replaces the game's rules) ----------------
    op('rules.set', 1, {
      phrases: ['win (when|once) [the] score (reaches|hits|gets to) {value}', 'win (at|with) {value} points', 'get {value} points to win'],
      slots: { value: s('number', { to: 'rules.win.0.value' }) },
      fields: { rules: { win: [{ kind: 'score' }], lose: [] } },
      says: 'win when the score reaches {value}',
      tests: [['win when the score reaches 100', { rules: { win: [{ kind: 'score', value: 100 }], lose: [] } }]],
    }),
    op('rules.set', 2, {
      phrases: ['win (by surviving|after surviving|if you survive) [for] {value}', 'survive [for] {value} to win'],
      slots: { value: s('seconds', { to: 'rules.win.0.value' }) },
      fields: { rules: { win: [{ kind: 'time' }], lose: [] } },
      says: 'win by surviving {value} seconds',
      tests: [['win by surviving 60 seconds', { rules: { win: [{ kind: 'time', value: 60 }], lose: [] } }]],
    }),
    op('rules.set', 3, {
      phrases: ["win (when|once) [the] (global|game's) {name} (reaches|gets to) {value}"],
      slots: { name: s('var', { to: 'rules.win.0.name' }), value: s('number', { to: 'rules.win.0.value' }) },
      fields: { rules: { win: [{ kind: 'var' }], lose: [] } },
      says: "win when the game's {name} reaches {value}",
      tests: [["win when the game's gold reaches 500", { rules: { win: [{ kind: 'var', name: 'gold', value: 500 }], lose: [] } }]],
    }),
    op('rules.set', 4, {
      phrases: ['lose (when|if) [the] time runs out after {value}', 'lose after {value}'],
      slots: { value: s('seconds', { to: 'rules.lose.0.value' }) },
      fields: { rules: { win: [], lose: [{ kind: 'time' }] } },
      says: 'lose when the time runs out after {value} seconds',
      tests: [['lose when the time runs out after 30 seconds', { rules: { win: [], lose: [{ kind: 'time', value: 30 }] } }]],
    }),
    op('rules.set', 5, {
      phrases: ['lose (when|once) [the] lives run out', 'lose when there are no lives left'],
      fields: { rules: { win: [], lose: [{ kind: 'lives' }] } },
      says: 'lose when the lives run out',
      tests: [['lose when the lives run out']],
    }),
    op('rules.set', 6, {
      phrases: ['lose (when|once) [the] health runs out', 'lose when there is no health left'],
      fields: { rules: { win: [], lose: [{ kind: 'health' }] } },
      says: 'lose when the health runs out',
      tests: [['lose when the health runs out']],
    }),
  ],
};
