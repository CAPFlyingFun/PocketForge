// progression.ts
// ------------------------------------------------------------
// 🏆 GAME PROGRESSION: a per-game track (wins, gems, kills...) with MILESTONES that unlock once, in order, and an
// optional LEVEL curve. Ported in spirit from Ant Scout's systems/progression.js (wins -> milestones -> unlocks that
// survive new games and relaunches). NOT the editor's Creator XP (src/progress): this is for the GAME being made.
//
// Pure: no DOM, no localStorage. The runtime hands it a storage {get,set} (localStorage keyed by project id), tests
// hand it a fake. Defensive: storage that throws, JSON that is broken, milestones that changed between versions.
// A saved unlock is never taken back; a milestone the count has already reached is granted SILENTLY on load (Ant
// Scout's applyMilestones(false)); only add() announces.
// ------------------------------------------------------------

export interface Milestone { at: number; id: string; name: string; icon: string }
export interface ProgressStorage { get(key: string): string | null | undefined; set(key: string, value: string): void }
/** Level curve: the xp for level 1 -> 2 is `base`; each next step costs `growth` times the one before (1 = even steps). */
export interface LevelCurve { base: number; growth: number }

export const DEFAULT_ICON = '🏆';
export const MAX_LEVEL = 999;
export const DEFAULT_CURVE: LevelCurve = { base: 10, growth: 1.5 };

/** "wins" -> "progressWins": the vars a game reads. */
export function varName(key: string, what = ''): string {
  const k = String(key || 'progress').replace(/[^A-Za-z0-9_]/g, '');
  return 'progress' + (k ? k[0].toUpperCase() + k.slice(1) : '') + what;
}

function slug(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** "5:Park map, 15:🎨 Skins" -> milestones (commas or new lines). An entry that isn't "number:name" is skipped. Sorted by `at`. */
export function parseMilestones(text: string): Milestone[] {
  const out: Milestone[] = [];
  const used = new Set<string>();
  for (const raw of String(text ?? '').split(/[,\n;]/)) {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*[:=]\s*(.+?)\s*$/.exec(raw);
    if (!m) continue;
    const at = Number(m[1]);
    if (!Number.isFinite(at)) continue;
    let name = m[2];
    let icon = DEFAULT_ICON;
    const e = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*(.*)$/u.exec(name);
    if (e && e[2]) { icon = e[1]; name = e[2]; }
    let id = slug(name) || `m${at}`;
    while (used.has(id)) id += '-2';
    used.add(id);
    out.push({ at, id, name, icon });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Make a clean milestone list from anything (a bad entry is dropped, ids made unique, sorted by `at`, stable). */
export function cleanMilestones(list: unknown): Milestone[] {
  if (!Array.isArray(list)) return [];
  const used = new Set<string>();
  const out: Milestone[] = [];
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const at = Number(o.at);
    if (!Number.isFinite(at)) continue;
    const name = String(o.name ?? o.id ?? '');
    let id = String(o.id ?? '') || slug(name) || `m${at}`;
    while (used.has(id)) id += '-2';
    used.add(id);
    out.push({ at, id, name: name || id, icon: o.icon ? String(o.icon) : DEFAULT_ICON });
  }
  return out.map((m, i) => ({ m, i })).sort((a, b) => a.m.at - b.m.at || a.i - b.i).map((x) => x.m);
}

/** xp needed to REACH `level` (level 1 = 0 xp). */
export function xpForLevel(level: number, c: LevelCurve = DEFAULT_CURVE): number {
  const L = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level) || 1));
  const base = Math.max(1, Number(c.base) || DEFAULT_CURVE.base);
  const g = Math.max(1, Number(c.growth) || 1);
  let total = 0;
  for (let n = 1; n < L; n++) total += Math.round(base * Math.pow(g, n - 1));
  return total;
}

/** The level an xp total is at (1+). */
export function levelForXp(xp: number, c: LevelCurve = DEFAULT_CURVE): number {
  const x = Math.max(0, Number(xp) || 0);
  let level = 1;
  let need = 0;
  const base = Math.max(1, Number(c.base) || DEFAULT_CURVE.base);
  const g = Math.max(1, Number(c.growth) || 1);
  while (level < MAX_LEVEL) {
    const step = Math.round(base * Math.pow(g, level - 1));
    if (x < need + step) break;
    need += step; level++;
  }
  return level;
}

export interface ProgressionOptions {
  key?: string;
  milestones?: Milestone[];
  /** Left out: no level system (progressLevel stays 1). */
  level?: LevelCurve | null;
  storage?: ProgressStorage | null;
}

interface Saved { v: 1; count: number; xp: number; unlocked: Record<string, true> }

export class Progression {
  readonly key: string;
  private _milestones: Milestone[] = [];
  private _level: LevelCurve | null;
  private storage: ProgressStorage | null;
  private _count = 0;
  private _xp = 0;
  private _unlocked = new Set<string>();
  private _banners: string[] = [];
  /** True when the last save threw (storage full or off): play goes on, it just isn't kept. */
  saveFailed = false;

  constructor(o: ProgressionOptions = {}) {
    this.key = String(o.key || 'wins');
    this._level = o.level ? { base: Number(o.level.base) || DEFAULT_CURVE.base, growth: Number(o.level.growth) || 1 } : null;
    this.storage = o.storage ?? null;
    this._milestones = cleanMilestones(o.milestones ?? []);
    this.load();
  }

  get count() { return this._count; }
  get xp() { return this._xp; }
  get milestones(): readonly Milestone[] { return this._milestones; }
  get hasLevels() { return !!this._level; }
  get level(): number { return this._level ? levelForXp(this._xp, this._level) : 1; }
  get unlockedCount() { return this._unlocked.size; }
  get pendingBanners(): number { return this._banners.length; }

  unlocked(id: string): boolean { return this._unlocked.has(String(id)); }
  unlockedIds(): string[] { return this._milestones.filter((m) => this._unlocked.has(m.id)).map((m) => m.id); }

  /** Count still needed for the next locked milestone (0 when none are left). */
  toNextMilestone(): number {
    const m = this._milestones.find((x) => !this._unlocked.has(x.id));
    return m ? Math.max(0, m.at - this._count) : 0;
  }
  /** xp still needed for the next level (0 without a level system or at the top). */
  toNextLevel(): number {
    if (!this._level) return 0;
    const L = this.level;
    return L >= MAX_LEVEL ? 0 : Math.max(0, xpForLevel(L + 1, this._level) - this._xp);
  }
  /** What progressNext says: the count to the next milestone, or (none left) the xp to the next level. */
  next(): number { return this._milestones.some((m) => !this._unlocked.has(m.id)) ? this.toNextMilestone() : this.toNextLevel(); }

  /** Add to the track (count and, by default, the same xp). Unlocks what it reaches, in order, and queues banners. Returns the newly unlocked milestones. */
  add(n = 1, xp?: number): Milestone[] {
    const d = Number(n);
    if (!Number.isFinite(d)) return [];
    const dx = xp === undefined ? d : (Number.isFinite(Number(xp)) ? Number(xp) : d);
    this._count = Math.max(0, this._count + d);
    this._xp = Math.max(0, this._xp + dx);
    const got = this.applyMilestones(true);
    this.save();
    return got;
  }

  /** Replace the milestone table (keeps what is already unlocked; reaches are granted silently, as on load). */
  setMilestones(list: Milestone[]): void {
    this._milestones = cleanMilestones(list);
    this.reconcile();
    this.save();
  }

  /** Change the level curve (null: no levels). */
  setLevel(c: LevelCurve | null): void {
    this._level = c ? { base: Number(c.base) || DEFAULT_CURVE.base, growth: Number(c.growth) || 1 } : null;
  }

  /** The next "🎉 Unlocked: ..." line, or undefined. */
  takeBanner(): string | undefined { return this._banners.shift(); }

  /** Forget everything (count, xp, unlocks, banners) and the saved copy. */
  reset(): void {
    this._count = 0; this._xp = 0; this._unlocked.clear(); this._banners.length = 0;
    this.save();
  }

  /** The game's vars: progress<Key> (the count: progressWins), then progressLevel, progressXp, progressNext, progressUnlockedCount. */
  vars(): Record<string, number> {
    return {
      [varName(this.key)]: this._count,
      progressLevel: this.level,
      progressXp: this._xp,
      progressNext: this.next(),
      progressUnlockedCount: this._unlocked.size,
    };
  }

  // ---- internals ----
  /** Grant every milestone the count has reached, in order. Announce only when asked. */
  private applyMilestones(announce: boolean): Milestone[] {
    const got: Milestone[] = [];
    for (const m of this._milestones) {
      if (this._count >= m.at && !this._unlocked.has(m.id)) {
        this._unlocked.add(m.id);
        got.push(m);
        if (announce) this._banners.push(`🎉 Unlocked: ${m.icon} ${m.name}`);
      }
    }
    return got;
  }

  /** Drop unlocks of milestones that no longer exist, then silently grant what the count reached. */
  private reconcile(): void {
    const ids = new Set(this._milestones.map((m) => m.id));
    for (const id of [...this._unlocked]) if (!ids.has(id)) this._unlocked.delete(id);
    this.applyMilestones(false);
  }

  private load(): void {
    let raw: string | null | undefined = null;
    try { raw = this.storage?.get(this.key); } catch { raw = null; }
    if (raw) {
      try {
        const s = JSON.parse(raw) as Partial<Saved> | null;
        if (s && typeof s === 'object') {
          const c = Number(s.count), x = Number(s.xp);
          this._count = Number.isFinite(c) ? Math.max(0, c) : 0;
          this._xp = Number.isFinite(x) ? Math.max(0, x) : this._count;
          const u = s.unlocked;
          if (u && typeof u === 'object' && !Array.isArray(u)) for (const id of Object.keys(u)) if (u[id]) this._unlocked.add(id);
        }
      } catch { /* a broken save starts fresh */ }
    }
    this.reconcile();
  }

  private save(): void {
    if (!this.storage) return;
    const s: Saved = { v: 1, count: this._count, xp: this._xp, unlocked: {} };
    for (const id of this._unlocked) s.unlocked[id] = true;
    try { this.storage.set(this.key, JSON.stringify(s)); this.saveFailed = false; } catch { this.saveFailed = true; }
  }
}
