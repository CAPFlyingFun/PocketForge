// checker/rules/winLose.ts
// ------------------------------------------------------------
// 🏁 THE CHECKER'S RULES ABOUT WINNING AND LOSING (Game tab › 🏁 Win & lose, and a room's own; as runtime.ts ruleMet
// reads them). A rule naming a node that isn't there is missing-node's (nodes.ts), with every other name of a node.
//   rule-var       a 🔢 rule about a game variable the game hasn't (nor sets, nor adds to, nor has as a 💰 currency):
//                  it's never met. Fix: the close name; or the variable made, starting at 0.
//   rule-never     a rule that can never happen: none left of a node never placed or made (or of nothing named, to
//                  win); reaching a node never placed or made (or nothing named); a score, time or value that isn't a
//                  number; lives or health running out when the game has none. Fix: one placed; lives or a health
//                  bar given.
//   no-win-lose    no way to win or lose at all: no rules, and nothing that ends the game (a You win or Game over
//                  block, ❤️ health set to game over). Fix: 🧭 the win & lose workflow.
// ------------------------------------------------------------
import type { GameRule } from '../../types';
import type { CheckRule, Issue } from '../types';
import { scanOf, issue, namesIn, closeName } from './read';
import { ruleSaid, withRule } from './nodes';

const ruleVar: CheckRule = {
  id: 'rule-var',
  what: 'A 🏁 rule about a 🌐 game variable the game hasn’t.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const known = scan.knownGameVars;
    for (const set of scan.ruleSets) for (const side of ['win', 'lose'] as const) {
      (Array.isArray(set.rules[side]) ? set.rules[side] : []).forEach((rule, k) => {
        if (!rule || rule.off || rule.kind !== 'var') return;
        const name = String(rule.name ?? '').trim();
        if (!name || known.has(name)) return;
        const close = closeName(name, known);
        const fix: Issue['fix'] = close
          ? { label: `✏️ Use ${close}`, ops: [{ op: 'rules.set', ...(set.room ? { room: { id: set.room.id } } : {}), rules: withRule(set.rules, side, k, { ...rule, name: close }) }] }
          : /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? { label: `🔢 Make 🌐 ${name}, starting at 0`, ops: [{ op: 'var.set', name, value: 0 }] } : undefined;
        out.push(issue('rule-var', `${set.room ? set.room.name : 'game'}:${side}${k}:${name}`, 'error',
          `${set.said} (${side === 'win' ? 'won' : 'lost'} when ${ruleSaid(rule)}): the game has no variable called “${name}” (🌍 Game variables, or a 💰 currency), so it never happens.${close ? ` Did you mean ${close}?` : ''}`,
          set.where, fix));
      });
    }
    return out;
  },
};

const ruleNever: CheckRule = {
  id: 'rule-never',
  what: 'A 🏁 win or lose rule that can never happen.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    const s = p.settings ?? ({} as typeof p.settings);
    for (const set of scan.ruleSets) {
      const rooms = set.playedIn;
      if (!rooms.length) continue;
      // (a node is there to clear or reach when a copy is placed in a room these rules are played in, or something makes one)
      const there = (name: string) => {
        const o = scan.node(name);
        return !!o && (scan.spawned.has(name) || rooms.some((r) => scan.placedIn.get(r.id)?.get(o.id)));
      };
      for (const side of ['win', 'lose'] as const) (Array.isArray(set.rules[side]) ? set.rules[side] : []).forEach((rule: GameRule, k) => {
        if (!rule || rule.off) return;
        const at = `${set.said} (${side === 'win' ? 'won' : 'lost'} when ${ruleSaid(rule)})`;
        const id = `${set.room ? set.room.name : 'game'}:${side}${k}`;
        const said = (why: string, fix?: Issue['fix']) => out.push(issue('rule-never', id, 'warning', `${at}: ${why}, so it never happens.`, set.where, fix));
        const placeOne = (name: string): Issue['fix'] => { const o = scan.node(name)!; return { label: `📍 Place a ${name} in ${rooms[0].name}`, ops: [{ op: 'copy.ensure', node: { id: o.id }, count: 1, room: { id: rooms[0].id } }] }; };
        const v = Number(rule.value);
        switch (rule.kind) {
          case 'clear': {
            const names = namesIn(rule.who);
            if (!names.length) { if (side === 'win') said('it names no node to clear (left blank, it’s the player’s — only when losing)'); return; }
            const real = names.filter((n) => scan.node(n));
            if (real.length && !real.some(there)) said(`no ${real.join(' or ')} is ever there to clear (none placed in ${rooms.map((r) => r.name).join(', ')}, and nothing makes one)`, placeOne(real[0]));
            return;
          }
          case 'reach': {
            const names = namesIn(rule.what);
            if (!names.length) { said('it names nothing to reach'); return; }
            const real = names.filter((n) => scan.node(n));
            if (real.length && !real.some(there)) said(`no ${real.join(' or ')} is ever there to reach (none placed in ${rooms.map((r) => r.name).join(', ')}, and nothing makes one)`, placeOne(real[0]));
            return;
          }
          case 'score': case 'time':
            if (rule.value === undefined || String(rule.value).trim() === '' || !Number.isFinite(v)) said(`its ${rule.kind === 'score' ? 'score' : 'time'} isn’t a number`);
            return;
          case 'var':
            if (!String(rule.name ?? '').trim()) said('it names no variable');
            else if (rule.value === undefined || String(rule.value).trim() === '' || !Number.isFinite(v)) said('the value it waits for isn’t a number');
            return;
          case 'lives':
            if (!((s.lives ?? 0) > 0)) said('the game has no lives (Game tab › ❤️ Lives)', { label: '❤️ Give the game 3 lives', ops: [{ op: 'setting.set', key: 'lives', value: 3 }] });
            return;
          case 'health':
            if (!s.showHealth && s.healthMax === undefined) said('the game has no health bar (Game tab › ❤️ Health)', { label: '❤️ Show a health bar', ops: [{ op: 'setting.set', key: 'showHealth', value: true }] });
            return;
          default:
            said(`PocketForge doesn’t know a rule “${String(rule.kind)}”`);
        }
      });
    }
    return out;
  },
};

const noWinLose: CheckRule = {
  id: 'no-win-lose',
  what: 'No way to win or lose at all.',
  check(p) {
    const scan = scanOf(p);
    if (!scan.nodes.length) return [];
    const any = scan.ruleSets.some((set) => (['win', 'lose'] as const).some((side) => (Array.isArray(set.rules[side]) ? set.rules[side] : []).some((r) => r && !r.off)));
    if (any || scan.somethingEnds) return [];
    return [issue('no-win-lose', 'game', 'tip', 'There’s no way to win or lose yet: no 🏁 win & lose rules, and nothing ends the game (a You win or Game over block).', { rules: 'game' },
      { label: '🏁 Set up win & lose', workflow: 'pf.win-lose' })];
  },
};

/** 🏁 The rules about winning and losing, in the order they're checked. */
export const WIN_LOSE_RULES: CheckRule[] = [ruleVar, ruleNever, noWinLose];
