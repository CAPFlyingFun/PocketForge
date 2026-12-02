// samples/antBag2.ts
// ------------------------------------------------------------
// 🐜 ANT BAG BATTLE 2: the 🐚 Game Shell with a real battle in it -- the
// shell's title, hub (shop, upgrades, play, base, cards), results, daily
// goals, camp and profile save, its worlds played in the ⚔️ Bag Battle room
// (samples/bagBattle.ts: the eight Battle Bag presets on ordinary nodes).
// Ants against spiders, emoji first; your own models can take their places.
// Nothing here is special code: it's the shell, the battle, and one line
// pointing the worlds at the battle.
// ------------------------------------------------------------
import type { Project } from '../types';
import { gameShell } from './gameShell';
import { addBagBattle } from './bagBattle';

export function antBag2(): Project {
  const p = gameShell('Ant Bag Battle 2');
  // the shell's placeholder level goes: its room and its nodes
  const placeholder = new Set(['Waves', 'Foe', 'Base']);
  const gone = new Set(p.objects.filter((o) => placeholder.has(o.name)).map((o) => o.id));
  p.objects = p.objects.filter((o) => !gone.has(o.id));
  p.rooms = (p.rooms ?? []).filter((r) => r.name !== 'Level');
  // ⚔️ the battle, its results the shell's
  addBagBattle(p, { room: 'Battle', results: 'Results' });
  // (the battle before the results room: Next room from it is the results)
  const rooms = p.rooms!;
  const battle = rooms.findIndex((r) => r.name === 'Battle'), results = rooms.findIndex((r) => r.name === 'Results');
  if (battle > results && results >= 0) rooms.splice(results, 0, rooms.splice(battle, 1)[0]);
  // every world is played in it; the battle's 5 waves
  for (const l of p.levels ?? []) { l.room = 'Battle'; l.waves = 5; }
  // its own names
  for (const r of rooms) for (const n of r.ui ?? []) {
    if (n.name === 'Logo') n.text = 'ANT BAG BATTLE';
    if (n.name === 'Logo') n.size = 44;
    if (n.name === 'TitleKicker') n.text = 'ANTS VS SPIDERS';
    if (n.name === 'Tagline') n.text = 'merge, defend, upgrade';
  }
  return p;
}
