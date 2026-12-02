// checker/rules/game.ts
// ------------------------------------------------------------
// 🎮 THE CHECKER'S RULES ABOUT THE GAME AS A WHOLE:
//   no-player           no node is 🎮 playable while something needs one -- a 🎥 camera following the player, 🏁 a
//                       rule about the player (reached by the player; lost when none of the player are left), a 🎮
//                       Take control / Switch control block, the game starting with one controlled. Fix: 🧭 the
//                       player-controls workflow ("fixes are workflows too"). (A behaviour needing one: behaviours.ts.)
//   input-not-playable  something reads the joystick or the keys (a joystick block, 🏃 Top-down, a platformer, 🚗 a
//                       vehicle) and nothing needs a player, but no node is playable: it works -- every copy that
//                       isn't playable hears the input (runtime.ts takesInput) -- yet nothing knows it's the player.
//                       A TIP, not a problem: Bug Catcher's Ant moves this way. Fix: that node made playable.
//   nothing-placed      nodes, but no copy placed in any room: the game starts empty and nothing runs.
//   first-room-empty    the first room -- where the game starts -- has nothing in it.
//   camera-free         a room bigger than the screen whose 🎥 camera follows nothing (and no block moves it onto
//                       anything). Fix: 🧭 the camera workflow.
// ------------------------------------------------------------
import type { CheckRule, Issue } from '../types';
import { scanOf, issue, nodeSaid, playerNeeds, playerUse, plural } from './read';
import { usesOf } from '../../behaviours';
import { playerFix } from './behaviours';

const noPlayer: CheckRule = {
  id: 'no-player',
  what: 'No node is 🎮 playable while something needs one (a camera following the player, rules about the player…).',
  check(p) {
    const scan = scanOf(p);
    if (scan.playable.length) return [];
    const needs = playerNeeds(scan);
    if (!needs.length) return [];
    const shown = needs.slice(0, 3).map((n) => n.said).join('; ');
    const more = needs.length > 3 ? ` (and ${plural(needs.length - 3, 'more')})` : '';
    return [issue('no-player', 'game', 'error', `No node is 🎮 playable, but the game needs a player: ${shown}${more}.`, needs[0].where, playerFix(scan))];
  },
};

const inputNotPlayable: CheckRule = {
  id: 'input-not-playable',
  what: 'Something moves with the joystick or keys, but no node is 🎮 playable (it works; nothing knows it’s the player).',
  check(p) {
    const scan = scanOf(p);
    if (scan.playable.length) return [];
    // (when something needs a player, no-player and behaviour-player say so already)
    if (playerNeeds(scan).length || scan.nodes.some((o) => usesOf(o).some((u) => playerUse(u)))) return [];
    const input = scan.inputNodes;
    if (!input.length) return [];
    const names = input.map((o) => o.name).join(', ');
    const one = input.length === 1 ? input[0] : null;
    return [issue('input-not-playable', names, 'tip',
      `${one ? nodeSaid(one) : names} ${one ? 'moves' : 'move'} with the joystick or the keys, but no node is 🎮 playable. ${one ? 'It works' : 'They work'} (a node that isn’t playable hears the input), but tick 🎮 Playable so the camera, 🏁 rules and pick-ups know who the player is.`,
      one ? { node: one.id } : {},
      one ? { label: `🎮 Make ${one.name} playable`, ops: [{ op: 'node.flag', node: { id: one.id }, flag: 'playable', value: true }] } : playerFix(scan))];
  },
};

const nothingPlaced: CheckRule = {
  id: 'nothing-placed',
  what: 'There are nodes, but no copy of any is placed in a room.',
  check(p) {
    const scan = scanOf(p);
    if (!scan.nodes.length || scan.placed.size) return [];
    const room = scan.firstRoom;
    const pick = scan.playable.length === 1 ? scan.playable[0] : scan.nodes.length === 1 ? scan.nodes[0] : null;
    return [issue('nothing-placed', 'game', 'warning', 'Nothing is placed in any room: the game starts empty, and no node’s events ever run (drag a node into the room).',
      room ? { room: room.id } : {},
      room && pick ? { label: `📍 Place ${pick.name} in ${room.name}`, ops: [{ op: 'copy.ensure', node: { id: pick.id }, count: 1, room: { id: room.id } }] } : undefined)];
  },
};

const firstRoomEmpty: CheckRule = {
  id: 'first-room-empty',
  what: 'The first room, where the game starts, has nothing in it.',
  check(p) {
    const scan = scanOf(p);
    const room = scan.firstRoom;
    if (!room || !scan.placed.size || scan.placedIn.get(room.id)?.size) return [];
    return [issue('first-room-empty', room.name, 'warning', `🚪 ${room.name}, where the game starts, has nothing in it: the game opens on an empty room (until a block goes to another).`, { room: room.id })];
  },
};

const cameraFree: CheckRule = {
  id: 'camera-free',
  what: 'A room bigger than the screen whose 🎥 camera follows nothing.',
  check(p) {
    const scan = scanOf(p);
    const W = Number(p.settings?.width) || 0, H = Number(p.settings?.height) || 0;
    const out: Issue[] = [];
    for (const r of scan.rooms) {
      const w = Number(r.width) || W, h = Number(r.height) || H;
      // (a 🧊 3D room has a camera of its own, turned and moved by the player)
      if (!(w > W || h > H) || String(r.camera?.follow ?? '').trim() || scan.cameraSetByBlocks || r.view3d?.on) continue;
      const who = scan.playable.length === 1 ? scan.playable[0] : scan.likelyPlayer;
      out.push(issue('camera-free', r.name, 'tip',
        `🚪 ${r.name} is ${w}×${h}, bigger than the screen (${W}×${H}), but its 🎥 camera follows nothing: only the part where the camera starts is ever seen.`,
        { room: r.id },
        who ? { label: `🎥 Make the camera follow ${who.name}`, workflow: 'pf.camera', answers: { follow: who.name } } : { label: '🎥 Set up the camera', workflow: 'pf.camera' }));
    }
    return out;
  },
};

/** 🎮 The rules about the game as a whole, in the order they're checked. */
export const GAME_RULES: CheckRule[] = [noPlayer, inputNotPlayable, nothingPlaced, firstRoomEmpty, cameraFree];
