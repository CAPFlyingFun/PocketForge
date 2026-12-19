// behaviours/pilotCards.ts
// ------------------------------------------------------------
// 🎴 PILOT CARDS (Craft Clash): three cards on a panel — tap one to pick your pilot's special power for the fight.
// The pick is kept in game.vars.pilotPower ("drone strike" / "orbital laser" / "heal pulse") for a 🧑‍✈️ Pilot power set to
// "use the card picked". Put this on a node in the garage room, next to the 🧰 builder.
// ------------------------------------------------------------
import type { BehaviourDef } from './types';
import { code, event, lines } from './make';

export const pilotCards: BehaviourDef = {
  id: 'pilotCards',
  icon: '🎴',
  name: 'Pilot cards',
  group: '🤖 Machine battles',
  what: 'Three pilot cards to pick from: drone strike, orbital laser or heal pulse.',
  words: 'pilot cards pick choose special power ultimate drone laser heal craft clash',
  help: [
    'Size the node about 320×110. Tap a card to pick it (it lights up). The pick is kept in game.vars.pilotPower, and a 🧑‍✈️ Pilot power set to “Use the card picked” fires that power.',
  ],
  settings: [],
  summary: () => 'drone · laser · heal',
  events: () => [
    event('create', [code('game.vars.pilotPower = game.vars.pilotPower || "drone strike"; self.vars._pc = { down: false };')]),
    event('draw', [code(lines(
      '// 🎴 Pilot cards: three cards, tap to pick',
      'const B = self.vars._pc; if (!B) return;',
      'const CARDS = [["drone strike", "🚁", "Drone strike"], ["orbital laser", "🛰", "Orbital laser"], ["heal pulse", "💚", "Heal pulse"]];',
      'const cw = (self.w - 8 * 4) / 3, ch = self.h - 12;',
      'CARDS.forEach((c, i) => { const x = self.x + 8 + i * (cw + 8), y = self.y + 6, on = game.vars.pilotPower === c[0];',
      '  draw.rect(x, y, cw, ch, on ? "#ffd34d" : "#2c3b4d", true); draw.rect(x + 3, y + 3, cw - 6, ch - 6, on ? "#3a3320" : "#1d2733", true);',
      '  draw.text(c[1], x + cw / 2, y + ch * 0.4, { size: Math.min(cw, ch) * 0.45, align: "center", valign: "middle" });',
      '  draw.text(c[2], x + cw / 2, y + ch * 0.82, { size: Math.max(10, Math.min(15, cw * 0.14)), colour: "#ffffff", align: "center", valign: "middle" }); });',
      'const px = game.pointer.x, py = game.pointer.y, dn = game.pointer.down;',
      'if (dn && !B.down && py >= self.y && py <= self.y + self.h) { const i = Math.floor((px - self.x - 8) / (cw + 8)); const x0 = self.x + 8 + i * (cw + 8); if (i >= 0 && i < 3 && px <= x0 + cw) { game.vars.pilotPower = CARDS[i][0]; game.send("card picked"); } }',
      'B.down = dn;',
    ))]),
  ],
};
