// behaviours/index.ts
// ------------------------------------------------------------
// 🧲 BEHAVIOURS: the list of them, and everything done with one on a node --
// add it, set it, switch it off, remove it, make its events (for the game),
// turn it into events (for you), and add the events it offers with one tap.
//
// A behaviour RUNS AS THE EVENTS IT MAKES: runtime.ts compile() takes
// behaviourEvents(node) -- the events of every behaviour on it that isn't off,
// in order -- before the node's own events. "⇄ Turn into events" puts those same
// events in the node's own list (in a group named after the behaviour) and takes
// the behaviour off, so the two never both run.
//
// ADDING A BEHAVIOUR: one file of its own (draggable.ts is the pattern: its
// settings, and its events written from them -- make.ts has the rules its code
// keeps to), then one line in BEHAVIOURS below. Nothing else changes: the
// card, the picker, the game, "Turn into events" and the test all read it here.
// ------------------------------------------------------------
import type { EventDef, ObjectDef, Project } from '../types';
import type { BehaviourDef, BehaviourHost, BehaviourUse, OptionalEvent, SettingDef, Settings, SettingValue } from './types';
import { draggable } from './draggable';
import { gridSnap } from './gridSnap';
import { topDown } from './topDown';
import { vehicle } from './vehicle';
import { mover } from './mover';
import { spawner } from './spawner';
import { health } from './health';
import { autoShooter } from './autoShooter';
import { bobSway } from './bobSway';
import { pulse } from './pulse';
import { flashFade } from './flashFade';
import { shake } from './shake';
import { tween } from './tween';
import { platformer } from './platformer';
import { platform } from './platform';
import { wander } from './wander';
import { flock } from './flock';
import { pathfinding } from './pathfinding';
import { followAttack } from './followAttack';
import { hunter } from './hunter';
import { collectible } from './collectible';
import { inventory } from './inventory';
import { loot } from './loot';
import { joint } from './joint';
import { bagSpawner } from './bagSpawner';
import { mergeLevels } from './mergeLevels';
import { laneFighter } from './laneFighter';
import { waveDirector } from './waveDirector';
import { summonTray } from './summonTray';
import { trashCan } from './trashCan';
import { bagTotals } from './bagTotals';
import { laneBase } from './laneBase';
import { raceTrack, racer } from './raceTrack';
import { battleMachine, arenaBattle } from './battleMachine';
import { pilotPower } from './pilotPower';
import { machineBuilder } from './machineBuilder';
import { pilotCards } from './pilotCards';
import { physicsBody } from './physicsBody';
import { gate } from './gate';
import { turnBattler } from './turnBattler';
import { battleWaves } from './battleWaves';
import { bodyStats } from './bodyStats';
import { humanControls } from './humanControls';
import { weatherEffects } from './weatherEffects';
import { colony } from './colony';
import { colonyNest } from './colonyNest';
import { interactable } from './interactable';
import { statusBars } from './statusBars';
import { statusEffects } from './statusEffects';
import { minimap } from './minimap';
import { prop } from './prop';
import { predator } from './predator';
import { bodyTemp } from './bodyTemp';
import { colonyPaths } from './colonyPaths';
import { quests } from './quests';
import { lightSource } from './lightSource';
import { ambientLife } from './ambientLife';
import { crafting } from './crafting';
import { checkpoint } from './checkpoint';
import { visionCone } from './visionCone';
import { turret } from './turret';
import { moveAbilities } from './moveAbilities';
import { screenFx } from './screenFx';
import { shop } from './shop';
import { dialogueChoices } from './dialogueChoices';
import { hotbar } from './hotbar';
import { waves } from './waves';
import { lockedDoor } from './lockedDoor';
import { schedule } from './schedule';
import { lookAround3d } from './lookAround3d';
import { lootDrop } from './lootDrop';
import { saveSlots } from './saveSlots';
import { companion } from './companion';
import { crops } from './crops';
import { scoreCombo } from './scoreCombo';
import { timingMinigame } from './timingMinigame';
import { seasons } from './seasons';
import { dayNight } from './dayNight';
import { achievements } from './achievements';
import { cutscene } from './cutscene';
import { equipment } from './equipment';
import { pathFollower } from './pathFollower';
import { noiseAlert } from './noiseAlert';
import { carryThrow } from './carryThrow';
import { fogOfWar } from './fogOfWar';
import { drivable } from './drivable';
import { reputation } from './reputation';
import { builder } from './builder';
import { pressurePlate } from './pressurePlate';
import { fishing } from './fishing';
import { swimming } from './swimming';
import { climbing } from './climbing';
import { movingPlatform } from './movingPlatform';
import { magnet } from './magnet';
import { forceZone } from './forceZone';
import { teleporter } from './teleporter';
import { breakable } from './breakable';
import { wallJump } from './wallJump';
import { jumpFeel } from './jumpFeel';
import { bouncePad } from './bouncePad';
import { slipperySurface } from './slipperySurface';
import { conveyorBelt } from './conveyorBelt';
import { crumblingPlatform } from './crumblingPlatform';
import { diggableWorld } from './diggableWorld';
import { knockback } from './knockback';
import { dodgeRoll } from './dodgeRoll';
import { stealth } from './stealth';
import { encumbrance } from './encumbrance';
import { lives } from './lives';
import { trap } from './trap';
import { survival } from './survival';
import { combatant } from './combatant';
import { npcTalker } from './npcTalker';

export type { BehaviourDef, BehaviourHost, BehaviourUse, OptionalEvent, SettingDef, Settings, SettingValue } from './types';

/** 🧲 Every behaviour, in the order the ＋ Add behaviour picker lists them (in their groups). */
export const BEHAVIOURS: BehaviourDef[] = [
  draggable, gridSnap,
  platformer, platform, topDown, humanControls, moveAbilities, dodgeRoll, lookAround3d, vehicle, mover, spawner, waves, joint,
  physicsBody, gate,
  wander, flock, pathfinding, followAttack, companion, hunter, predator, visionCone, turret,
  health, autoShooter, bodyStats,
  bobSway, pulse, lightSource, flashFade, shake, screenFx, tween, weatherEffects, colony, colonyNest, colonyPaths, interactable, survival, checkpoint, lives, reputation, drivable, fogOfWar, carryThrow, noiseAlert, stealth, pathFollower, equipment, encumbrance, cutscene, achievements, seasons, dayNight, timingMinigame, scoreCombo, saveSlots, bodyTemp, prop, statusBars, minimap, ambientLife, combatant, statusEffects, npcTalker, dialogueChoices, quests, crafting, crops, fishing, swimming, climbing, shop, hotbar, builder, lootDrop, magnet, lockedDoor, pressurePlate, teleporter, movingPlatform, wallJump, jumpFeel, bouncePad, slipperySurface, conveyorBelt, crumblingPlatform, diggableWorld, trap, breakable, forceZone, knockback, schedule,
  collectible, inventory, loot,
  // ⚔️ the Battle Bag presets: a bag of pieces that send units down a lane, in waves
  bagSpawner, mergeLevels, laneFighter, waveDirector, summonTray, trashCan, bagTotals, laneBase,
  // ⚔️ turn battles: two teams take turns in speed order, the foes in waves
  turnBattler, battleWaves,
  // 🏁 lane races: a track with sections and hazards, racers and rivals
  raceTrack, racer,
  // 🤖 machines built from parts that fight by themselves
  battleMachine, arenaBattle, pilotPower, machineBuilder, pilotCards,
];
export const BEHAVIOUR_MAP: Record<string, BehaviourDef> = Object.fromEntries(BEHAVIOURS.map((b) => [b.id, b]));
/** The picker's groups, in order (a behaviour in a group that isn't here is listed after them). */
export const BEHAVIOUR_GROUPS = ['👆 Touch & placing', '🏃 Moving', '🎱 Physics', '🧠 Thinking (AI)', '❤️ Health & fighting', '✨ Looks & effects', '🎒 Items', '⚔️ Lane battles & bags', '⚔️ Turn battles', '🏁 Racing', '🤖 Machine battles'];

// ------------------------------------------------------------
// A node's behaviours
// ------------------------------------------------------------
/** A node's behaviours, as the project keeps them (none: an empty list). */
export function usesOf(obj: ObjectDef): BehaviourUse[] {
  return (obj as BehaviourHost).behaviours ?? [];
}
/** Whether a node has a behaviour (switched on or off). */
export const hasBehaviour = (obj: ObjectDef, id: string) => usesOf(obj).some((u) => u.id === id);

/** A behaviour's settings as they start (every setting's default). */
export function defaultSettings(def: BehaviourDef): Settings {
  return Object.fromEntries(def.settings.map((s) => [s.key, s.default]));
}
/** A behaviour's settings as set: its defaults, then what was changed (a setting left out is its default). */
export function settingsOf(use: BehaviourUse): Settings {
  const def = BEHAVIOUR_MAP[use.id];
  return { ...(def ? defaultSettings(def) : {}), ...(use.settings ?? {}) };
}
/** The settings shown as it's set now (some show only when another one asks for them). */
export function shownSettings(use: BehaviourUse): SettingDef[] {
  const def = BEHAVIOUR_MAP[use.id];
  if (!def) return [];
  const s = settingsOf(use);
  return def.settings.filter((x) => !x.shown || x.shown(s));
}
/**
 * Set one of its settings: a number kept between its smallest and biggest (an empty box is its `blank`, or its
 * default), on / off as true or false. A setting back at its default is left out of the project.
 */
export function setSetting(use: BehaviourUse, key: string, value: SettingValue) {
  const sd = BEHAVIOUR_MAP[use.id]?.settings.find((x) => x.key === key);
  let v: SettingValue = value;
  if (sd?.kind === 'number') {
    if (typeof v === 'string' && v.trim() === '') v = sd.blank !== undefined ? '' : sd.default;
    else if (sd.live && typeof v === 'string' && !Number.isFinite(Number(v))) v = v.trim(); // an expression: kept as typed
    else {
      const n = Number(v);
      v = Number.isFinite(n) ? Math.max(sd.min ?? -Infinity, Math.min(sd.max ?? Infinity, n)) : sd.default;
    }
  } else if (sd?.kind === 'bool') v = v === true || v === 'true';
  use.settings ??= {};
  if (sd && v === sd.default) delete use.settings[key];
  else use.settings[key] = v;
}
/** A few words on how it's set ("after a 0.4 s hold · across only"). */
export function summaryOf(use: BehaviourUse): string {
  const def = BEHAVIOUR_MAP[use.id];
  return def?.summary ? def.summary(settingsOf(use)) : '';
}
/** ⚠️ What to tell about it on this node (null: nothing). */
export function warnOf(use: BehaviourUse, obj: ObjectDef): string | null {
  const def = BEHAVIOUR_MAP[use.id];
  return def?.warn ? def.warn(settingsOf(use), obj) : null;
}

/** ＋ Put a behaviour on a node, at its defaults (null: there's no such behaviour, or the node has it already). */
export function addBehaviour(obj: ObjectDef, id: string): BehaviourUse | null {
  if (!BEHAVIOUR_MAP[id] || hasBehaviour(obj, id)) return null;
  const use: BehaviourUse = { id, settings: {} };
  ((obj as BehaviourHost).behaviours ??= []).push(use);
  return use;
}
/** 🗑 Take a behaviour off a node (the list goes when it's empty, so the node is as it was before). */
export function removeBehaviour(obj: ObjectDef, index: number): BehaviourUse | null {
  const host = obj as BehaviourHost;
  const [gone] = host.behaviours?.splice(index, 1) ?? [];
  if (host.behaviours && !host.behaviours.length) delete host.behaviours;
  return gone ?? null;
}
/** ⏸ Switch a behaviour off (kept with its settings, not in the game) or on again. */
export function setOff(use: BehaviourUse, off: boolean) {
  if (off) use.off = true; else delete use.off;
}

// ------------------------------------------------------------
// The events a behaviour makes
// ------------------------------------------------------------
/**
 * ⚡ The events one behaviour makes, as it's set, each in a group named after it ("Draggable") -- for the game
 * (the group changes nothing about how they run) and for "Turn into events". New ones each time.
 */
export function eventsOf(use: BehaviourUse, obj: ObjectDef, group?: string): EventDef[] {
  const def = BEHAVIOUR_MAP[use.id];
  if (!def) return [];
  return def.events(settingsOf(use), obj).map((e) => ({ ...e, group: group ?? def.name }));
}
/**
 * 🎮 FOR THE GAME (runtime.ts compile()): the events of every behaviour on a node that isn't switched off, in the
 * order they were added -- to run before the node's own events. A behaviour this PocketForge doesn't know (from a
 * newer one) makes none; so does one that's on the node twice, after its first.
 */
export function behaviourEvents(obj: ObjectDef): EventDef[] {
  const out: EventDef[] = [];
  const seen = new Set<string>();
  for (const use of usesOf(obj)) {
    if (use.off || seen.has(use.id) || !BEHAVIOUR_MAP[use.id]) continue;
    seen.add(use.id);
    try { out.push(...eventsOf(use, obj)); } catch (err) { console.warn(`🧲 ${use.id} on ${obj.name}: its events couldn't be made`, err); }
  }
  return out;
}

/** The group names that events turned from behaviours have ("Draggable", "Draggable 2"…). */
function isBehaviourGroup(group: string | undefined): boolean {
  if (!group) return false;
  return BEHAVIOURS.some((b) => group === b.name || new RegExp(`^${b.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+$`).test(group));
}
/** A group name for a behaviour's events that the node isn't using yet ("Draggable", else "Draggable 2"…). */
function freeGroup(obj: ObjectDef, name: string): string {
  const used = new Set(obj.events.map((e) => e.group));
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * ⇄ TURN INTO EVENTS: the behaviour's events go into the node's own list -- in a group named after it, switched off
 * if the behaviour was -- and the behaviour is taken off, so the two never both run. They go first (behaviours run
 * before a node's own events), after any turned from behaviours before (so they keep the order they ran in).
 * The events put in (none: there's no behaviour there).
 */
export function turnIntoEvents(obj: ObjectDef, index: number): EventDef[] {
  const use = usesOf(obj)[index];
  const def = use && BEHAVIOUR_MAP[use.id];
  if (!use || !def) return [];
  const evs = eventsOf(use, obj, freeGroup(obj, def.name)).map((e) => (use.off ? { ...e, off: true } : e));
  removeBehaviour(obj, index);
  let at = 0;
  while (at < obj.events.length && isBehaviourGroup(obj.events[at].group)) at++;
  obj.events.splice(at, 0, ...evs);
  return evs;
}

// ------------------------------------------------------------
// 📨 The events a behaviour offers to add with one tap
// ------------------------------------------------------------
/** The events a behaviour offers, as it's set now. */
export function optionalOf(use: BehaviourUse): OptionalEvent[] {
  const def = BEHAVIOUR_MAP[use.id];
  if (!def) return [];
  const s = settingsOf(use);
  return (def.optional ?? []).filter((o) => !o.shown || o.shown(s));
}
/** Whether the node has one of them already (an event of the same type and setting, unless it says otherwise). */
export function hasOptional(obj: ObjectDef, use: BehaviourUse, key: string): boolean {
  const o = BEHAVIOUR_MAP[use.id]?.optional?.find((x) => x.key === key);
  if (!o) return false;
  if (o.has) return o.has(obj);
  const want = o.make(settingsOf(use), obj);
  return obj.events.some((e) => e.type === want.type && (e.param ?? '') === (want.param ?? ''));
}
/** ＋ Add one of them to the node's own events, at the end (null: it has it already, or there's no such one). */
export function addOptional(obj: ObjectDef, use: BehaviourUse, key: string): EventDef | null {
  const o = BEHAVIOUR_MAP[use.id]?.optional?.find((x) => x.key === key);
  if (!o || hasOptional(obj, use, key)) return null;
  const ev = o.make(settingsOf(use), obj);
  obj.events.push(ev);
  return ev;
}

// ------------------------------------------------------------
// Keeping them right as the project changes
// ------------------------------------------------------------
/**
 * ✏️ A node renamed: every behaviour setting that names it ("Can't be put on: Rock, Tower") follows. How many
 * settings changed.
 */
export function renameNodeInBehaviours(project: Project, from: string, to: string): number {
  if (!from || from === to) return 0;
  let n = 0;
  for (const obj of project.objects) for (const use of usesOf(obj)) {
    const def = BEHAVIOUR_MAP[use.id];
    for (const sd of def?.settings ?? []) {
      // (a list of nodes each with a number after it -- "Bullet 1, Spike 3" -- is a text setting marked `names`)
      const amounts = sd.kind === 'text' && (sd as { names?: boolean }).names === true;
      if (sd.kind !== 'object' && !amounts) continue;
      const v = use.settings?.[sd.key];
      if (typeof v !== 'string' || !v.trim()) continue;
      const names = v.split(',').map((x) => x.trim());
      /** An item's node: all of it -- or, in a list with amounts, what's before its number ("Big Rock 2": Big Rock). */
      const nameOf = (x: string) => (amounts ? x.replace(/(?:\s*[:=]\s*|\s+[x×*]?\s*)-?\d+(?:\.\d+)?$/, '') : x);
      if (!names.some((x) => nameOf(x) === from)) continue;
      use.settings[sd.key] = names.map((x) => (nameOf(x) === from ? to + x.slice(nameOf(x).length) : x)).join(', ');
      n++;
    }
  }
  return n;
}

/** 🔍 Behaviours whose name, what they do, or search words have every word typed (all of them for nothing typed). */
export function findBehaviours(typed: string): BehaviourDef[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return BEHAVIOURS.filter((b) => {
    const hay = `${b.name} ${b.what} ${b.words ?? ''} ${b.group}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
