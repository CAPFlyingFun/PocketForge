// samples/machineBattle.ts
// ------------------------------------------------------------
// 🤖 MACHINE BATTLE: a template to change -- build a battle machine in the garage, pick a pilot card, then fight.
//   🧰 Garage room: tap a part, tap a square to bolt it on (tap a bolted part to take it off); 🎴 pick a pilot card;
//      tap ⚔ to go to the arena.
//   🏟 Arena room: 3-2-1, then your machine fights the enemy machine by itself. Its 🪚 saws dig the ground
//      (grass sways on top, dirt flies); ⚡ fires your pilot power when its meter is full. Win = gold, tap to go again.
// Every rule is one behaviour on a node (🤖 Battle machine, 🏟 Arena, 🧑‍✈️ Pilot power, 🧰 Machine builder, 🎴 Pilot cards).
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../types';
import { blankProject, uid } from '../sample';

const none = (id: string, name: string, w: number, h: number, behaviours: { id: string; settings: Record<string, unknown> }[], events: ObjectDef['events'] = []): ObjectDef =>
  ({ id, name, sprite: { shape: 'none', color: '#ffffff', w, h }, events, behaviours } as ObjectDef);
const emoji = (id: string, name: string, e: string, size: number, behaviours: { id: string; settings: Record<string, unknown> }[]): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size }, events: [], behaviours } as ObjectDef);
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });

/** The ⚡ button: a tap inside it sends 📨 "fire power" (edge-detected, so a held finger fires once). */
const POWER_BUTTON = [
  '// ⚡ tap me to fire the pilot power (it fires when the meter is full)',
  'const d = game.pointer.down, inside = game.pointer.x >= self.x && game.pointer.x <= self.x + self.w && game.pointer.y >= self.y && game.pointer.y <= self.y + self.h;',
  'if (d && !self.vars._d && inside) game.send("fire power");',
  'self.vars._d = d;',
  'draw.rect(self.x, self.y, self.w, self.h, game.vars.powerReady ? "#ffd34d" : "#4a5566", true);',
  'draw.text("⚡", self.cx, self.cy, { size: self.h * 0.6, align: "center", valign: "middle" });',
].join('\n');

export function machineBattle(): Project {
  const p = blankProject('Machine Battle');
  Object.assign(p.settings, { width: 800, height: 500, background: '#87ceeb', showScore: false, fit: 'more' });
  p.objects = [
    none('mb-ground', 'Ground', 800, 280, [{ id: 'diggableWorld', settings: { gridSize: 20, cols: 40, rows: 14, seed: 7, surfaceHeight: 0.2, caveAmount: 0, oreAmount: 0.1, rockAmount: 0, who: 'tag', tag: 'Nobody', digByTap: false, digKey: '', canDigStone: true } }]),
    emoji('mb-player', 'Player', '🚜', 44, [{ id: 'battleMachine', settings: { foe: 'Enemy', parts: 'wheels:2, saw:2, armor:1', digInto: 'Ground', fromBuilder: true } }]),
    emoji('mb-enemy', 'Enemy', '🤖', 44, [{ id: 'battleMachine', settings: { foe: 'Player', parts: 'wheels:2, spikes:2, shield:1' } }]),
    none('mb-arena', 'Arena', 16, 16, [{ id: 'arenaBattle', settings: { mine: 'Player', foe: 'Enemy', countdown: 3, reward: 100, then: 'Garage' } }]),
    none('mb-pilot', 'Pilot', 16, 16, [{ id: 'pilotPower', settings: { power: 'drone strike', fromCards: true, mine: 'Player', foe: 'Enemy', charge: 12 } }]),
    { ...none('mb-power', 'PowerButton', 56, 56, []), events: [{ type: 'draw', actions: [{ block: 'code', args: { code: POWER_BUTTON } }] }] } as ObjectDef,
    none('mb-garage', 'Garage', 320, 260, [{ id: 'machineBuilder', settings: { cols: 4, rows: 2, then: 'Arena' } }]),
    none('mb-cards', 'Cards', 320, 110, [{ id: 'pilotCards', settings: {} }]),
  ];
  p.rooms = [
    { id: uid(), name: 'Garage', background: '#334', scene: [at('mb-garage', 240, 100), at('mb-cards', 240, 375)], ui: [] } as any,
    { id: uid(), name: 'Arena', background: '#87ceeb', scene: [at('mb-ground', 0, 220), at('mb-player', 80, 250), at('mb-enemy', 680, 250), at('mb-arena', 4, 4), at('mb-pilot', 4, 30), at('mb-power', 730, 430)], ui: [] } as any,
  ];
  delete p.scene;
  return p;
}
