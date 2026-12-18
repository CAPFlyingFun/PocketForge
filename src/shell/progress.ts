// shell/progress.ts
// ------------------------------------------------------------
// 🐚 THE GAME SHELL'S PROGRESS: everything a menu game keeps between plays,
// and every rule that changes it -- plain logic, no screen, so the game, the
// editor and the tests all use the same code.
//
//   ⚡ clock currencies (energy): back by the clock, while the game is closed too
//   ⏳ cooldowns ("free again in 1:53:57") and 📅 the day (daily goals start again)
//   🏕 idle rewards (so much a minute while away, up to so many hours)
//   🌳 the upgrade tree (levels, costs, what each needs, what each gives)
//   📈 stats: a base and every bonus (upgrades, worn gear, picks) -- totals
//   🛡 equipment: owned gear (a level each), slots, equip, auto equip, upgrade
//   🃏 the collection: uses (kills with it) toward its next level; stars
//   🎰 summons: picks from a random table for a price, a free one on a cooldown
//   🗺 levels: each opens when the one before is won; rewards; chests at waves
//   📋 daily goals: counters, claimed for rewards
//   🃏 picks between waves: three offered, the run keeps what's taken
//
// The currencies themselves are the game's variables (a Wallet reads and sets
// them): Shell keeps everything else, in one plain object (ShellState) that a
// profile save writes as it is.
// ------------------------------------------------------------
import type { Bonus, Currency, Project, UpgradeDef } from '../types';

/** One piece of owned gear: which item, and its level. */
export interface Gear { id: string; item: string; level: number }
/** Everything the shell keeps (a profile save writes it as it is). */
export interface ShellState {
  /** 🌳 upgrade levels, by name */
  ups: Record<string, number>;
  /** 🛡 owned gear, and what's worn (slot name → gear id) */
  gear: Gear[];
  worn: Record<string, string>;
  nextGear: number;
  /** 🃏 uses of each item (kills with it) */
  uses: Record<string, number>;
  /** 🗺 levels played: the best wave reached, won or not, the chests claimed (their waves) */
  levels: Record<string, { best: number; won: boolean; chests?: number[] }>;
  /** 📋 today's goals: the day, each counter, the goals claimed */
  goals: { day: string; got: Record<string, number>; claimed: string[] };
  /** 🏕 when the idle rewards were last claimed (ms) */
  idleFrom: number;
  /** ⚡ when each clock currency last came back (ms) */
  refillAt: Record<string, number>;
  /** ⏳ cooldowns: ready again at (ms), by name */
  cool: Record<string, number>;
  /** 📅 the last day seen ("2026-12-01") */
  day: string;
  /** 🃏 this run's picks (not kept between plays) */
  picks: string[];
}
/** Where the currencies are: the game's variables. */
export interface Wallet {
  get(name: string): number;
  set(name: string, value: number): void;
}
/** A weighted pick from a random table (the game's: with its weights as changed while playing). */
export type TablePick = (table: string) => string | undefined;

/** A day's name on this device's calendar ("2026-12-01"). */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** ⏱ Seconds as a clock: 4:58, 1:53:57 (a day and more: 2d 03:10). */
export function timeText(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d}d ${two(h)}:${two(m)}`;
  if (h > 0) return `${h}:${two(m)}:${two(sec)}`;
  return `${m}:${two(sec)}`;
}
/** 🔢 A number made short: 950, 1.1K, 5.35K, 12.3M (three figures at most). */
export function shortNumber(n: number): string {
  const v = Number(n) || 0, a = Math.abs(v), sign = v < 0 ? '-' : '';
  const cut = (x: number, k: number) => Math.floor(x * k + 1e-6) / k;
  const fmt = (x: number, unit: string) => `${x >= 100 ? cut(x, 1) : x >= 10 ? cut(x, 10) : cut(x, 100)}${unit}`;
  if (a >= 1e12) return sign + fmt(a / 1e12, 'T');
  if (a >= 1e9) return sign + fmt(a / 1e9, 'B');
  if (a >= 1e6) return sign + fmt(a / 1e6, 'M');
  if (a >= 1e3) return sign + fmt(a / 1e3, 'K');
  return String(Math.round(v * 100) / 100);
}
/** The rarities from the most common up (a rarity not here counts as common). */
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
export const rarityRank = (r: string | undefined) => Math.max(0, RARITY_ORDER.indexOf(String(r ?? '').toLowerCase()));
/** A rarity's frame colour (the Shell's): grey, green, blue, purple, gold, red. */
export const RARITY_COLOURS: Record<string, string> = { common: '#8fa3c8', uncommon: '#49c07a', rare: '#4fa3ff', epic: '#b07cff', legendary: '#ffb547', mythic: '#ff5f6d' };

export function freshState(now: number): ShellState {
  return { ups: {}, gear: [], worn: {}, nextGear: 1, uses: {}, levels: {}, goals: { day: dayKey(now), got: {}, claimed: [] }, idleFrom: now, refillAt: {}, cool: {}, day: dayKey(now), picks: [] };
}
/** A state read from a save, every part there (a part missing or of the wrong kind: fresh). */
export function stateFrom(raw: unknown, now: number): ShellState {
  const f = freshState(now);
  if (!raw || typeof raw !== 'object') return f;
  const r = raw as Partial<ShellState>;
  const obj = <T>(v: unknown, d: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : d);
  return {
    ups: obj(r.ups, f.ups),
    gear: Array.isArray(r.gear) ? r.gear.filter((g) => g && typeof g.item === 'string').map((g) => ({ id: String(g.id), item: g.item, level: Math.max(1, Math.floor(Number(g.level) || 1)) })) : [],
    worn: obj(r.worn, f.worn),
    nextGear: Math.max(1, Number(r.nextGear) || 1),
    uses: obj(r.uses, f.uses),
    levels: obj(r.levels, f.levels),
    goals: r.goals && typeof r.goals.day === 'string' ? { day: r.goals.day, got: obj(r.goals.got, {}), claimed: Array.isArray(r.goals.claimed) ? r.goals.claimed.map(String) : [] } : f.goals,
    idleFrom: Number(r.idleFrom) || now,
    refillAt: obj(r.refillAt, f.refillAt),
    cool: obj(r.cool, f.cool),
    day: typeof r.day === 'string' ? r.day : f.day,
    picks: [],
  };
}

/** What a change in the shell rang (the game rings these as events). */
export type ShellRing = { type: 'upgraded' | 'levelUp' | 'newDay' | 'refilled' | 'cameBack'; name: string };

/**
 * 🐚 The shell's progress for one game: `project` its data, `wallet` its currencies, `now` the clock (ms), `pick` its
 * random tables. Every rule is a method; the state is `state` (kept by a profile save).
 */
export class Shell {
  state: ShellState;
  /** What the last changes rang (the game takes them each frame). */
  rings: ShellRing[] = [];
  constructor(public project: Project, public wallet: Wallet, public now: () => number = () => Date.now(), public pick: TablePick = () => undefined, state?: ShellState) {
    this.state = state ?? freshState(now());
  }

  // ============================================================
  // 💰 currencies (the wallet's), with their mosts
  // ============================================================
  currency(name: string): Currency | undefined { return (this.project.currencies ?? []).find((c) => c.name === name); }
  earn(name: string, amount: number) {
    const c = this.currency(name);
    let v = this.wallet.get(name) + (Number(amount) || 0);
    if (c?.max) v = Math.min(c.max, v);
    this.wallet.set(name, Math.max(0, v));
  }
  spend(name: string, amount: number): boolean {
    const have = this.wallet.get(name), n = Math.max(0, Number(amount) || 0);
    if (have < n) return false;
    const c = this.currency(name);
    // ⚡ a clock currency taken under its top: its clock starts now (it wasn't running while full)
    if (c?.refill && have >= this.refillTop(c) && have - n < this.refillTop(c)) this.state.refillAt[name] = this.now();
    this.wallet.set(name, have - n);
    return true;
  }
  afford(price: Record<string, number> | undefined): boolean {
    return Object.entries(price ?? {}).every(([c, n]) => this.wallet.get(c) >= (Number(n) || 0));
  }
  pay(price: Record<string, number> | undefined): boolean {
    if (!this.afford(price)) return false;
    for (const [c, n] of Object.entries(price ?? {})) this.spend(c, Number(n) || 0);
    return true;
  }
  give(rewards: Record<string, number> | undefined, times = 1) {
    for (const [c, n] of Object.entries(rewards ?? {})) this.earn(c, (Number(n) || 0) * times);
  }

  // ============================================================
  // ⚡ clock currencies, ⏳ cooldowns, 📅 the day
  // ============================================================
  /** A clock currency's top: what it comes back up to. */
  refillTop(c: Currency): number { return c.refill?.upTo ?? c.max ?? Infinity; }
  /** Bring every clock currency up to now (what came back while away too). Each that came back rings. */
  tick() {
    const now = this.now();
    for (const c of this.project.currencies ?? []) {
      const r = c.refill;
      if (!r || !(r.minutes > 0)) continue;
      const period = r.minutes * 60000, top = this.refillTop(c), have = this.wallet.get(c.name);
      const at = this.state.refillAt[c.name];
      if (have >= top) { this.state.refillAt[c.name] = now; continue; }
      if (at === undefined || at > now) { this.state.refillAt[c.name] = now; continue; }
      const times = Math.floor((now - at) / period);
      if (times <= 0) continue;
      const amount = Math.max(1, r.amount ?? 1);
      this.wallet.set(c.name, Math.min(top, have + times * amount));
      this.state.refillAt[c.name] = this.wallet.get(c.name) >= top ? now : at + times * period;
      this.rings.push({ type: 'refilled', name: c.name });
    }
    this.checkDay();
  }
  /** Seconds until a clock currency's next comes back (0: it's full, or it isn't one). */
  refillIn(name: string): number {
    const c = this.currency(name);
    if (!c?.refill || !(c.refill.minutes > 0) || this.wallet.get(name) >= this.refillTop(c)) return 0;
    const at = this.state.refillAt[name] ?? this.now();
    return Math.max(0, (at + c.refill.minutes * 60000 - this.now()) / 1000);
  }
  /** Seconds until it's full again. */
  fullIn(name: string): number {
    const c = this.currency(name);
    if (!c?.refill || !(c.refill.minutes > 0)) return 0;
    const short = this.refillTop(c) - this.wallet.get(name);
    if (short <= 0) return 0;
    const steps = Math.ceil(short / Math.max(1, c.refill.amount ?? 1));
    return this.refillIn(name) + (steps - 1) * c.refill.minutes * 60;
  }
  /** ⏳ A cooldown: seconds left (0: ready). */
  coolLeft(name: string): number { return Math.max(0, ((this.state.cool[name] ?? 0) - this.now()) / 1000); }
  coolReady(name: string): boolean { return this.coolLeft(name) <= 0; }
  startCool(name: string, seconds: number) { this.state.cool[name] = this.now() + Math.max(0, Number(seconds) || 0) * 1000; }
  /** 📅 Today's name; a new day starts the daily goals again (and rings once). True when it changed. */
  checkDay(): boolean {
    const today = dayKey(this.now());
    if (this.state.goals.day !== today) this.state.goals = { day: today, got: {}, claimed: [] };
    if (this.state.day === today) return false;
    this.state.day = today;
    this.rings.push({ type: 'newDay', name: today });
    return true;
  }

  // ============================================================
  // 🏕 idle rewards
  // ============================================================
  /** What's waiting: minutes away (to the most), and how much of each currency. */
  idleNow(): { minutes: number; amounts: Record<string, number>; ready: boolean; full: boolean } {
    const d = this.project.idle;
    if (!d) return { minutes: 0, amounts: {}, ready: false, full: false };
    const most = Math.max(0, d.maxHours) * 60;
    const away = Math.max(0, (this.now() - this.state.idleFrom) / 60000);
    const minutes = Math.min(most, away);
    const amounts: Record<string, number> = {};
    for (const r of d.rates) amounts[r.currency] = (amounts[r.currency] ?? 0) + Math.floor(r.perMinute * minutes);
    const any = Object.values(amounts).some((n) => n > 0);
    return { minutes, amounts, ready: any && minutes >= (d.minMinutes ?? 1), full: away >= most && most > 0 };
  }
  /** Claim them (`times`: ×2 for a reward of the game's own); the clock starts again. What was given. */
  claimIdle(times = 1): Record<string, number> {
    const now = this.idleNow();
    if (!now.ready) return {};
    this.give(now.amounts, times);
    this.state.idleFrom = this.now();
    return Object.fromEntries(Object.entries(now.amounts).map(([k, v]) => [k, v * times]));
  }

  // ============================================================
  // 🌳 the upgrade tree
  // ============================================================
  upgrade(name: string): UpgradeDef | undefined { return (this.project.upgrades ?? []).find((u) => u.name === name); }
  upgradeLevel(name: string): number { return Math.max(0, Math.floor(Number(this.state.ups[name]) || 0)); }
  /** Its next level's price (0 when it's at its top). */
  upgradeCost(name: string): number {
    const u = this.upgrade(name);
    if (!u) return 0;
    const lv = this.upgradeLevel(name);
    if (lv >= Math.max(1, u.levels)) return 0;
    return Math.round(u.cost.base * Math.pow(u.cost.grow ?? 1, lv));
  }
  /** Does it have what it needs (each upgrade it needs at its level)? */
  upgradeOpen(name: string): boolean {
    const u = this.upgrade(name);
    if (!u) return false;
    return (u.needs ?? []).every((n) => this.upgradeLevel(n) >= Math.max(1, u.needLevel ?? 1));
  }
  /** 'max' (at its top), 'locked' (needs another first), 'short' (can't be paid), or 'ready'. */
  upgradeState(name: string): 'max' | 'locked' | 'short' | 'ready' | 'none' {
    const u = this.upgrade(name);
    if (!u) return 'none';
    if (this.upgradeLevel(name) >= Math.max(1, u.levels)) return 'max';
    if (!this.upgradeOpen(name)) return 'locked';
    return this.wallet.get(u.cost.currency) >= this.upgradeCost(name) ? 'ready' : 'short';
  }
  /** Buy its next level: paid, levelled (rings "upgraded"). False if it can't be. */
  buyUpgrade(name: string): boolean {
    const u = this.upgrade(name);
    if (!u || this.upgradeState(name) !== 'ready') return false;
    if (!this.spend(u.cost.currency, this.upgradeCost(name))) return false;
    this.state.ups[name] = this.upgradeLevel(name) + 1;
    this.rings.push({ type: 'upgraded', name });
    return true;
  }
  setUpgradeLevel(name: string, level: number) {
    const u = this.upgrade(name);
    const lv = Math.max(0, Math.floor(Number(level) || 0));
    if (lv === 0) delete this.state.ups[name]; else this.state.ups[name] = u ? Math.min(Math.max(1, u.levels), lv) : lv;
  }
  /** Any upgrade ready to buy (for a badge). */
  anyUpgradeReady(): boolean { return (this.project.upgrades ?? []).some((u) => this.upgradeState(u.name) === 'ready'); }

  // ============================================================
  // 📈 stats and bonuses
  // ============================================================
  /** Every bonus now: each upgrade's (× its level), each worn piece's (its add × its level), each pick's. */
  bonuses(): Bonus[] {
    const out: Bonus[] = [];
    for (const u of this.project.upgrades ?? []) {
      const lv = this.upgradeLevel(u.name);
      if (lv > 0) for (const b of u.bonus ?? []) out.push({ stat: b.stat, add: (b.add ?? 0) * lv, pct: (b.pct ?? 0) * lv });
    }
    for (const g of this.wornGear()) out.push(...this.gearBonus(g));
    for (const name of this.state.picks) for (const b of this.itemType(name)?.bonus ?? []) out.push({ ...b });
    return out;
  }
  /** A piece of gear's bonus at its level. */
  gearBonus(g: Gear): Bonus[] {
    return (this.itemType(g.item)?.bonus ?? []).map((b) => ({ stat: b.stat, add: (b.add ?? 0) * g.level, pct: b.pct ?? 0 }));
  }
  /** A stat's total: (its base + every add) × (1 + every % / 100). `base` over its own (a node's own number). */
  total(stat: string, base?: number): number {
    const def = (this.project.stats ?? []).find((s) => s.name === stat);
    let add = 0, pct = 0;
    for (const b of this.bonuses()) if (b.stat === stat) { add += b.add ?? 0; pct += b.pct ?? 0; }
    const v = ((base ?? def?.base ?? 0) + add) * (1 + pct / 100);
    return Math.round(v * 1000) / 1000;
  }
  /** A stat's total, shown as the stat says (1.1K, 5.35K, 12%). */
  totalText(stat: string): string {
    const def = (this.project.stats ?? []).find((s) => s.name === stat);
    const v = this.total(stat);
    if (def?.show === 'pct') return `${Math.round(v * 10) / 10}%`;
    if (def?.show === 'decimal') return shortNumber(Math.round(v * 100) / 100);
    return shortNumber(Math.round(v));
  }

  // ============================================================
  // 🛡 equipment
  // ============================================================
  itemType(name: string) { return (this.project.items ?? []).find((i) => i.name === name); }
  /** Give a piece of gear (an item, at a level): owned from now. */
  giveGear(item: string, level = 1): Gear {
    const g: Gear = { id: `g${this.state.nextGear++}`, item: String(item), level: Math.max(1, Math.floor(Number(level) || 1)) };
    this.state.gear.push(g);
    return g;
  }
  gearById(id: string): Gear | undefined { return this.state.gear.find((g) => g.id === id); }
  /** A gear id, or an item's name (its best owned piece). */
  findGear(what: string): Gear | undefined {
    return this.gearById(what) ?? this.state.gear.filter((g) => g.item === what).sort((a, b) => b.level - a.level)[0];
  }
  /** A slot by its name. */
  slot(name: string) { return (this.project.slots ?? []).find((s) => s.name === name); }
  /** The slot a piece goes in (the first whose kind is its item's slot). */
  slotFor(g: Gear) {
    const kind = this.itemType(g.item)?.slot;
    return kind ? (this.project.slots ?? []).find((s) => (s.kind ?? s.name) === kind) : undefined;
  }
  /** What's worn in a slot (null: nothing). */
  worn(slot: string): Gear | null {
    const id = this.state.worn[slot];
    return (id && this.gearById(id)) || null;
  }
  wornGear(): Gear[] { return Object.values(this.state.worn).map((id) => this.gearById(id)).filter((g): g is Gear => !!g); }
  isWorn(id: string): boolean { return Object.values(this.state.worn).includes(id); }
  /** Wear a piece (in its slot, what was there taken off). False if it has no slot. */
  equip(what: string): boolean {
    const g = this.findGear(what);
    if (!g) return false;
    if (this.isWorn(g.id)) return true;
    // several slots of one kind (Gadget 1, Gadget 2, ...): an empty one first, else the first
    const kind = this.itemType(g.item)?.slot;
    const all = kind ? (this.project.slots ?? []).filter((x) => (x.kind ?? x.name) === kind) : [];
    const s = all.find((x) => !this.worn(x.name)) ?? all[0];
    if (!s) return false;
    this.state.worn[s.name] = g.id;
    return true;
  }
  /** Buy a piece of gear from its item's price (a map of currency -> amount): paid, then owned. Null when it can't be afforded. */
  buyGear(item: string, level = 1): Gear | null {
    const t = this.itemType(item);
    if (!t) return null;
    const price = (t as { price?: Record<string, number> }).price;
    if (price && !this.pay(price)) return null;
    return this.giveGear(item, level);
  }
  unequip(slot: string) { delete this.state.worn[slot]; }
  /** How much a piece adds to a stat (its add × level, and its % of the stat's base). */
  gearScore(g: Gear, stat: string): number {
    const base = (this.project.stats ?? []).find((s) => s.name === stat)?.base ?? 0;
    let v = 0;
    for (const b of this.gearBonus(g)) if (b.stat === stat) v += (b.add ?? 0) + ((b.pct ?? 0) / 100) * Math.max(1, base);
    return v;
  }
  /** Wear the best piece in each slot: by a stat (left out: every bonus summed, then rarity, then level). */
  autoEquip(stat = '') {
    for (const s of this.project.slots ?? []) {
      const kind = s.kind ?? s.name;
      const fits = this.state.gear.filter((g) => this.itemType(g.item)?.slot === kind);
      if (!fits.length) continue;
      const score = (g: Gear) => stat ? this.gearScore(g, stat) : this.gearBonus(g).reduce((n, b) => n + (b.add ?? 0) + (b.pct ?? 0), 0);
      fits.sort((a, b) => score(b) - score(a) || rarityRank(this.itemType(b.item)?.rarity) - rarityRank(this.itemType(a.item)?.rarity) || b.level - a.level);
      this.state.worn[s.name] = fits[0].id;
    }
  }
  /** A piece's next level's price (0: at its top, or it can't be upgraded). */
  gearCost(id: string): number {
    const g = this.findGear(id), up = g && this.itemType(g.item)?.upgrade;
    if (!g || !up || (up.maxLevel && g.level >= up.maxLevel)) return 0;
    return Math.round(up.base * Math.pow(up.grow ?? 1, g.level - 1));
  }
  /** Upgrade a piece a level (paid). False if it can't be. */
  upgradeGear(id: string): boolean {
    const g = this.findGear(id), up = g && this.itemType(g.item)?.upgrade;
    const cost = this.gearCost(id);
    if (!g || !up || cost <= 0 || !this.spend(up.currency, cost)) return false;
    g.level++;
    this.rings.push({ type: 'levelUp', name: g.item });
    return true;
  }
  /** Any worn piece that can be upgraded now (for a badge). */
  anyGearReady(): boolean {
    return this.wornGear().some((g) => { const up = this.itemType(g.item)?.upgrade, c = this.gearCost(g.id); return !!up && c > 0 && this.wallet.get(up.currency) >= c; });
  }
  /** Take a piece out of what's owned (and off its slot). */
  removeGear(id: string): boolean {
    const at = this.state.gear.findIndex((g) => g.id === id);
    if (at < 0) return false;
    for (const [s, w] of Object.entries(this.state.worn)) if (w === id) delete this.state.worn[s];
    this.state.gear.splice(at, 1);
    return true;
  }
  /** Owned gear, best first (rarity, then level), worn first. */
  gearList(): Gear[] {
    return [...this.state.gear].sort((a, b) => Number(this.isWorn(b.id)) - Number(this.isWorn(a.id)) || rarityRank(this.itemType(b.item)?.rarity) - rarityRank(this.itemType(a.item)?.rarity) || b.level - a.level);
  }

  // ============================================================
  // 🃏 the collection
  // ============================================================
  uses(item: string): number { return Math.max(0, Number(this.state.uses[item]) || 0); }
  /** Its level: 1, and one more for each count of `collect` reached. */
  useLevel(item: string): number {
    const steps = this.itemType(item)?.collect ?? [];
    const n = this.uses(item);
    let lv = 1;
    for (const need of steps) if (n >= need) lv++; else break;
    return lv;
  }
  /** Toward its next level: { have, need } (need 0: at its top). */
  useNext(item: string): { have: number; need: number } {
    const steps = this.itemType(item)?.collect ?? [];
    const lv = this.useLevel(item);
    return { have: this.uses(item), need: steps[lv - 1] ?? 0 };
  }
  /** Count a use (a kill with it): its level up rings "levelUp". */
  addUse(item: string, n = 1) {
    const was = this.useLevel(item);
    this.state.uses[item] = this.uses(item) + Math.max(0, Number(n) || 0);
    if (this.useLevel(item) > was) this.rings.push({ type: 'levelUp', name: item });
  }

  // ============================================================
  // 🎰 summons
  // ============================================================
  summon(name: string): import('../types').SummonDef | undefined { return (this.project.summons ?? []).find((s) => s.name === name); }
  /** Seconds until its free one (0: ready; -1: it has none). */
  freeIn(name: string): number {
    const s = this.summon(name);
    if (!s?.freeHours) return -1;
    return this.coolLeft(`summon:${name}`);
  }
  /** Summon 1 or 10: free if its free one is ready (1 only), else paid. What came (item names, given as gear). */
  doSummon(name: string, times: 1 | 10 = 1): string[] {
    const s = this.summon(name);
    if (!s) return [];
    const free = times === 1 && !!s.freeHours && this.coolReady(`summon:${name}`);
    if (!free) {
      const cost = times === 10 ? (s.cost10 ?? s.cost * 10) : s.cost;
      if (!this.spend(s.currency, cost)) return [];
    } else this.startCool(`summon:${name}`, (s.freeHours ?? 0) * 3600);
    const got: string[] = [];
    for (let i = 0; i < times; i++) {
      const item = this.pick(s.table);
      if (item === undefined || item === '') continue;
      got.push(item);
      this.giveGear(item);
    }
    return got;
  }

  // ============================================================
  // 🗺 levels
  // ============================================================
  level(name: string) { return (this.project.levels ?? []).find((l) => l.name === name); }
  /** 'locked' until the one before is won; 'open'; 'beaten' once won. */
  levelState(name: string): 'locked' | 'open' | 'beaten' | 'none' {
    const list = this.project.levels ?? [];
    const i = list.findIndex((l) => l.name === name);
    if (i < 0) return 'none';
    if (this.state.levels[name]?.won) return 'beaten';
    if (i === 0 || this.state.levels[list[i - 1].name]?.won) return 'open';
    return 'locked';
  }
  /** The furthest level open (its index): where a level picker starts. */
  furthestLevel(): number {
    const list = this.project.levels ?? [];
    let i = 0;
    while (i < list.length - 1 && this.state.levels[list[i].name]?.won) i++;
    return i;
  }
  /** Start a level: it has to be open, and its price paid. The room to go to ('' if it can't be). */
  startLevel(name: string): string {
    const l = this.level(name);
    if (!l || this.levelState(name) === 'locked') return '';
    if (l.cost && l.cost.amount > 0 && !this.spend(l.cost.currency, l.cost.amount)) return '';
    return l.room;
  }
  /** A level played: won or not, the wave reached. Its rewards (won) and every chest reached the first time are given. */
  finishLevel(name: string, won: boolean, wave = 0): { rewards: Record<string, number>; chests: number[] } {
    const l = this.level(name);
    if (!l) return { rewards: {}, chests: [] };
    const rec = this.state.levels[name] ?? { best: 0, won: false };
    const reached = won ? Math.max(wave, l.waves ?? wave) : wave;
    rec.best = Math.max(rec.best, reached);
    rec.won = rec.won || won;
    const out: Record<string, number> = {};
    const add = (r: Record<string, number> | undefined) => { for (const [c, n] of Object.entries(r ?? {})) out[c] = (out[c] ?? 0) + (Number(n) || 0); };
    if (won) add(l.rewards);
    const opened: number[] = [];
    for (const c of l.chests ?? []) if (reached >= c.wave && !(rec.chests ?? []).includes(c.wave)) { add(c.rewards); opened.push(c.wave); }
    if (opened.length) rec.chests = [...(rec.chests ?? []), ...opened];
    this.state.levels[name] = rec;
    this.give(out);
    return { rewards: out, chests: opened };
  }

  // ============================================================
  // 📋 daily goals
  // ============================================================
  goalAdd(counter: string, n = 1) {
    this.checkDay();
    this.state.goals.got[counter] = (Number(this.state.goals.got[counter]) || 0) + (Number(n) || 0);
  }
  goal(name: string) { return (this.project.goals ?? []).find((g) => g.name === name); }
  goalNow(name: string): { have: number; target: number; done: boolean; claimed: boolean } {
    this.checkDay();
    const g = this.goal(name);
    const have = g ? Math.min(g.target, Number(this.state.goals.got[g.counter]) || 0) : 0;
    return { have, target: g?.target ?? 0, done: !!g && have >= g.target, claimed: this.state.goals.claimed.includes(name) };
  }
  /** Claim a goal done today: its reward given. False if it isn't done, or was claimed. */
  claimGoal(name: string): boolean {
    const g = this.goal(name), now = this.goalNow(name);
    if (!g || !now.done || now.claimed) return false;
    this.state.goals.claimed.push(name);
    this.give(g.reward);
    return true;
  }
  anyGoalReady(): boolean { return (this.project.goals ?? []).some((g) => { const n = this.goalNow(g.name); return n.done && !n.claimed; }); }

  // ============================================================
  // 🃏 picks between waves
  // ============================================================
  /** `n` different picks from a table (fewer if it hasn't so many). */
  offer(table: string, n = 3): string[] {
    const out: string[] = [];
    for (let tries = 0; out.length < n && tries < n * 20; tries++) {
      const v = this.pick(table);
      if (v !== undefined && v !== '' && !out.includes(v)) out.push(v);
    }
    return out;
  }
  takePick(name: string) { if (name) this.state.picks.push(String(name)); }
  clearRun() { this.state.picks = []; }
}
