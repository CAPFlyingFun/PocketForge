// behaviours/turnBattler.ts
// ------------------------------------------------------------
// ⚔️ TURN BATTLER: a unit in a turn battle (turnBattle.ts; the ⚔️ Battle blocks) -- its team, its hit points, its
// attack and its speed (who goes first), and what it does on its turn: strike a foe it picks itself (the nearest, a
// random one, the weakest, the strongest), wait for the player to TAP the foe it strikes, or heal its most hurt ally.
// It strikes with a lunge or a shot; it's gone (or lies down) at 0 hit points. (Joshua, 2026-12-03: turn-based waves.)
//
// The events it makes:
//   ✨ When created          its variables: team, hp, hpMax, attack, speed (your blocks can change any of them)
//   ⚔️ When its turn starts  its action -- the 🎯 pick, ⚔️ strike or 💚 heal, ⏭ end my turn -- or, tapped, its wait
//   📱 When the screen is tapped  (tapped) the foe under the finger struck, on its turn
//   🌇 Every frame, last     at 0 hit points: gone, or lying down (see-through: out of the battle)
//   🖌 Draw                  its health bar under it and a ▼ over it on its turn (till the next unit's starts)
// A battle is started by ⚔️ Start a turn battle (or the 🎲 Turn battle waves behaviour on a controller).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, num, q, text } from './make';

const ACTS: Record<string, string> = {
  front: '⚔️ strikes the nearest foe',
  weakest: '⚔️ strikes the weakest foe',
  strongest: '⚔️ strikes the strongest foe',
  random: '⚔️ strikes a random foe',
  tap: '👆 strikes the foe the player taps',
  heal: '💚 heals the most hurt of its team (strikes when no one’s hurt)',
};
const actOf = (s: Settings) => (ACTS[text(s.act)] ? text(s.act) : 'front');
const MOVES: Record<string, string> = { lunge: '🤺 a lunge', shoot: '✨ a shot', now: '⚡ at once' };
const moveOf = (s: Settings) => (MOVES[text(s.move)] ? text(s.move) : 'lunge');

export const turnBattler: BehaviourDef = {
  id: 'turnBattler',
  icon: '⚔️',
  name: 'Turn battler',
  group: '⚔️ Turn battles',
  what: 'A unit in a turn battle: its team, hit points, attack and speed, and what it does on its turn — strikes a foe it picks, waits for the player to tap one, or heals.',
  words: 'turn battle turn based battler unit hero enemy foe team attack strike hit damage speed initiative hp health heal healer rpg tactics waves cup heroes knight ninja wizard tap target',
  help: [
    'Give each unit its team (the heroes, the foes), hit points, attack and speed: the fastest goes first each round.',
    'On its turn it strikes the nearest, the weakest, the strongest or a random foe — or waits for the player to tap the foe it strikes — or heals the most hurt of its team.',
    'Its attack bonus is code added to each blow: global.power makes balls caught in a cup count, for instance.',
    'Start the battle with ⚔️ Start a turn battle, or put 🎲 Turn battle waves on a controller node: it brings the foes, wave after wave.',
  ],
  settings: [
    { key: 'team', label: 'Team', kind: 'text', default: 'heroes', hint: 'The battle’s two teams: “heroes” (the player’s) and “foes” to start.' },
    { key: 'hp', label: 'Hit points', kind: 'number', default: 10, min: 1, max: 1000000 },
    { key: 'attack', label: 'Attack', kind: 'number', default: 3, min: 0, max: 1000000 },
    { key: 'speed', label: 'Speed (the fastest goes first)', kind: 'number', default: 5, min: 0, max: 1000 },
    { key: 'act', label: 'On its turn', kind: 'choice', default: 'front', options: Object.entries(ACTS) },
    { key: 'heal', label: 'Heals by', kind: 'number', default: 3, min: 0, max: 1000000, shown: (s) => actOf(s) === 'heal' },
    { key: 'move', label: 'It strikes with', kind: 'choice', default: 'lunge', options: Object.entries(MOVES) },
    { key: 'shot', label: 'The shot (an emoji)', kind: 'text', default: '✨', shown: (s) => moveOf(s) === 'shoot' },
    { key: 'bonus', label: 'Attack bonus (code, added to each blow)', kind: 'expr', default: '', blank: 'none', hint: 'e.g. global.power / 10 — blank: none.' },
    { key: 'down', label: 'At 0 hit points', kind: 'choice', default: 'gone', options: [['gone', '💨 gone (destroyed)'], ['down', '😵 lies down (see-through, out of the battle)']] },
    { key: 'bar', label: 'A health bar under it', kind: 'bool', default: true },
  ],
  summary: (s) => `${text(s.team) || 'heroes'} · ${lit(num(s.hp, 10))} hp · ${lit(num(s.attack, 3))} attack · speed ${lit(num(s.speed, 5))} · ${ACTS[actOf(s)].slice(3)}`,
  events: (s) => {
    const act = actOf(s), move = moveOf(s), shot = q(text(s.shot) || '✨');
    const blow = text(s.bonus) ? `attack + (${text(s.bonus)})` : 'attack';
    const strike = (target: string) => `self.strike(${target}, ${blow}, ${q(move)}, ${shot});`;
    const out = [
      event('create', [code(lines(
        `// ⚔️ a unit of the ${flat(text(s.team) || 'heroes')}: its hit points, attack and speed (the fastest goes first)`,
        `self.vars.team = ${q(text(s.team) || 'heroes')};`,
        `self.vars.hp = ${lit(num(s.hp, 10, 1))}; self.vars.hpMax = self.vars.hp;`,
        `self.vars.attack = ${lit(num(s.attack, 3, 0))};`,
        `self.vars.speed = ${lit(num(s.speed, 5, 0))};`,
        'self.vars._battler = { out: false, wait: false };',
      ))]),
      event('turnStart', [code(act === 'tap'
        ? lines('// 👆 its turn: it waits for the player to tap the foe it strikes', 'self.vars._battler.wait = true;', "game.pop('👆', self.cx, self.y - 8, '#ffe066');")
        : act === 'heal'
          ? lines(
            '// 💚 its turn: the most hurt of its team healed (none hurt: it strikes the nearest foe)',
            "const hurt = game.pickUnit(self, 'hurt', 'allies');",
            `if (hurt && hurt.vars.hp < hurt.vars.hpMax) { self.heal(hurt, ${lit(num(s.heal, 3, 0))}); self.flash(0.2); }`,
            `else ${strike("game.pickUnit(self, 'front')")}`,
            'game.endTurn(self, 0.7);',
          )
          : lines(`// ⚔️ its turn: it ${ACTS[act].slice(3)}, then its turn is over`, strike(`game.pickUnit(self, ${q(act)})`), 'game.endTurn(self, 0.7);'))]),
    ];
    if (act === 'tap') out.push(event('tapScreen', [code(lines(
      '// 👆 its turn, waiting: the foe tapped is struck',
      'if (self.myTurn && self.vars._battler && self.vars._battler.wait) {',
      '  const foe = game.tappedUnit(self);',
      `  if (foe) { self.vars._battler.wait = false; ${strike('foe')} game.endTurn(self, 0.7); }`,
      '}',
    ))]));
    out.push(event('stepEnd', [code(lines(
      '// ⚔️ out at 0 hit points',
      'const b = self.vars._battler;',
      'if (b && !b.out && Number(self.vars.hp) <= 0) {',
      '  b.out = true;',
      s.down === 'down' ? '  self.alpha = 0.35; self.angle = 90;' : '  self.fadeOut = 0.35; self.destroy();',
      '}',
    ))]));
    if (s.bar !== false) out.push(event('draw', [code(lines(
      '// ⚔️ its health bar under it, a ▼ over it on its turn',
      'if (!(self.vars._battler && self.vars._battler.out)) {',
      "  draw.bar(self.x, self.y + self.h + 4, self.w, 6, self.vars.hp, self.vars.hpMax, self.vars.team === (game.battleUs || 'heroes') ? '#4cd964' : '#ff5a5a');",
      "  if (game.turn === self) draw.text('▼', self.cx, self.y - 24, '#ffe066', 18, 'center');",
      '}',
    ))]));
    return out;
  },
};
