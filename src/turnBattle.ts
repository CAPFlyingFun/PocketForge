// turnBattle.ts
// ------------------------------------------------------------
// ⚔️ A TURN BATTLE: two teams take turns, each unit in the order of its speed, round after round, until one team has
// no one standing (Joshua, 2026-12-03: turn-based waves, as Cup Heroes' battles are). Pure: the game (runtime.ts)
// keeps one and asks it whose turn is next; the units are the game's copies.
//
//   • A UNIT is any copy with a `team` variable (the two teams' names: "heroes" and "foes" to start) that is STANDING:
//     alive, and its `hp` variable over 0 (a copy with no hp counts as standing).
//   • ORDER: by its `speed` variable, fastest first (1 when it has none); a tie, the one further left first, then the
//     one made first. Worked out again at each round's start, so a unit made mid-battle (a summon, the next wave)
//     joins at the next round, and a speed changed by a perk counts from then.
//   • A round goes through every standing unit once; one fallen before its turn is passed over.
//   • It's OVER once a team has no one standing: WON if it's `them` (the player's team is `us`), LOST if it's `us`.
// ------------------------------------------------------------

/** What a turn battle needs of a copy. */
export interface Unit {
  id: number;
  alive: boolean;
  x: number;
  vars: Record<string, unknown>;
}

export class TurnBattle<U extends Unit> {
  /** Its round (1 the first) and the order of this round. */
  round = 0;
  order: U[] = [];
  private at = -1;
  /** The unit whose turn it is (null between turns). */
  current: U | null = null;
  /** '' going on, 'won' or 'lost' (the player's team: `us`). */
  over: '' | 'won' | 'lost' = '';

  constructor(public us = 'heroes', public them = 'foes') {}

  static teamOf(u: Unit): string { const t = u.vars.team; return t === undefined || t === null ? '' : String(t); }
  static standing(u: Unit): boolean { if (!u.alive) return false; const hp = Number(u.vars.hp); return u.vars.hp === undefined || !Number.isFinite(hp) || hp > 0; }
  /** Its units among `all`: the two teams' standing copies. */
  units(all: readonly U[]): U[] {
    return all.filter((u) => TurnBattle.standing(u) && [this.us, this.them].includes(TurnBattle.teamOf(u)));
  }
  /** A round's order, fastest first. */
  orderOf(all: readonly U[]): U[] {
    const speed = (u: U) => { const n = Number(u.vars.speed); return Number.isFinite(n) ? n : 1; };
    return this.units(all).sort((a, b) => speed(b) - speed(a) || a.x - b.x || a.id - b.id);
  }

  /** Over yet? (and which way): told once, as it becomes so. */
  check(all: readonly U[]): '' | 'won' | 'lost' {
    if (this.over) return this.over;
    const left = (team: string) => all.some((u) => TurnBattle.standing(u) && TurnBattle.teamOf(u) === team);
    if (!left(this.us)) this.over = 'lost';
    else if (!left(this.them)) this.over = 'won';
    if (this.over) this.current = null;
    return this.over;
  }

  /** The next unit to take its turn (a new round begun when this one's done), or null if it's over. */
  next(all: readonly U[]): U | null {
    if (this.check(all)) return null;
    for (let tries = 0; tries < 2; tries++) {
      while (++this.at < this.order.length) {
        const u = this.order[this.at];
        if (TurnBattle.standing(u)) { this.current = u; return u; }
      }
      // (a new round: everyone standing again, in speed order)
      this.round++;
      this.order = this.orderOf(all);
      this.at = -1;
    }
    this.current = null;
    return null;
  }
}
