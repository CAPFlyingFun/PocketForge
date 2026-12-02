// assistant/sessions.ts
// ------------------------------------------------------------
// 🧭 THE CONVERSATIONS, KEPT ON THE DEVICE (localStorage 'pocketforge.assistant.v1'; in memory when the device won't
// keep anything -- a private window, a full one): ONE CURRENT CONVERSATION PER GAME, the last ten kept (the newest),
// each its last 200 messages. Saved on every message, so a closed drawer, a reload or a turned phone loses nothing --
// a workflow under way (Session.run) with it, offered again on reopening ("We were setting up ❤️ Health for Ant —
// carry on?").
// Nothing secret is kept: only what was said in the conversation, and a key pasted into it by mistake (sk-…, ghp_…)
// is kept as [hidden].
// ------------------------------------------------------------
import type { AssistantSize, ChatMessage, Session } from './types';
import type { WorkflowDef, WorkflowMode, WorkflowRun } from '../workflows/types';
import type { Project } from '../types';
import type { Notes } from './brain';

export const STORE_KEY = 'pocketforge.assistant.v1';
/** The conversations kept (the newest). */
export const MAX_SESSIONS = 10;
/** The messages kept in a conversation (its newest: the oldest go first). */
export const MAX_MESSAGES = 200;
/** A conversation's title: its first request, this long at the most. */
export const TITLE_MAX = 60;

/** Where conversations are kept: localStorage, or a stand-in (memoryStorage). */
export interface KeepStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** A store in memory: kept until the page goes (a device that won't keep anything, and the tests). */
export function memoryStorage(): KeepStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); } };
}

/** The device's own store when it keeps things, else one in memory. */
export function deviceStorage(): KeepStorage {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (ls) {
      const probe = `${STORE_KEY}.probe`;
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    }
  } catch { /* (private, or full: kept in memory) */ }
  return memoryStorage();
}

/** What's kept. */
interface Kept {
  v: 1;
  sessions: Session[];
  /** Each game's conversation now: the game (Session.game) → the conversation's id. */
  current: Record<string, string>;
  /** What the assistant keeps beside each conversation (brain.ts Notes), by its id. */
  notes: Record<string, Notes>;
  /** The drawer's size when it was last open (this device's, not a game's). */
  ui: { size?: AssistantSize };
}

const empty = (): Kept => ({ v: 1, sessions: [], current: {}, notes: {}, ui: {} });

/** The keys a game's conversation is kept under: its Home card id first, then its name (so a game kept in Your
 *  games for the first time keeps the conversation it had). */
export const gameKeys = (p: Project): string[] => [...new Set([p.libraryId, p.name].filter((k): k is string => typeof k === 'string' && k.length > 0))];

/** A key pasted into the conversation by mistake is not kept. */
const SECRET = /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16})\b/g;
export const redact = (text: string): string => text.replace(SECRET, '[hidden]');

/** A conversation's title from its first request. */
export function titleOf(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1)}…` : t;
}

/** What a kept thing is read as, whatever was found (an older or a broken store is never fatal). */
function readKept(raw: string | null): Kept {
  if (!raw) return empty();
  try {
    const k = JSON.parse(raw) as Partial<Kept> | null;
    if (!k || typeof k !== 'object' || k.v !== 1) return empty();
    const sessions = Array.isArray(k.sessions)
      ? k.sessions.filter((s): s is Session => !!s && typeof s === 'object' && typeof s.id === 'string' && typeof s.game === 'string' && Array.isArray(s.messages))
      : [];
    for (const s of sessions) {
      if (s.messages.length > MAX_MESSAGES) s.messages.splice(0, s.messages.length - MAX_MESSAGES);
      if (s.mode !== 'teach' && s.mode !== 'with' && s.mode !== 'for') s.mode = 'with';
      s.title = typeof s.title === 'string' ? s.title : '';
      s.startedAt = Number(s.startedAt) || 0;
      s.updatedAt = Number(s.updatedAt) || s.startedAt;
    }
    const ids = new Set(sessions.map((s) => s.id));
    const current: Record<string, string> = {};
    for (const [g, id] of Object.entries(k.current && typeof k.current === 'object' ? k.current : {})) if (typeof id === 'string' && ids.has(id)) current[g] = id;
    const notes: Record<string, Notes> = {};
    for (const [id, n] of Object.entries(k.notes && typeof k.notes === 'object' ? k.notes : {})) if (ids.has(id) && n && typeof n === 'object') notes[id] = n as Notes;
    const size = k.ui?.size;
    return { v: 1, sessions, current, notes, ui: { size: size === 'min' || size === 'half' || size === 'full' ? size : undefined } };
  } catch {
    return empty();
  }
}

/** The conversations on this device. */
export class Sessions {
  private kept: Kept;
  private storage: KeepStorage;
  private readonly now: () => number;
  private n = 0;
  /** Kept only in memory now (the device refused to keep any more). */
  inMemory = false;

  constructor(storage?: KeepStorage | null, now: () => number = () => Date.now()) {
    this.storage = storage ?? deviceStorage();
    this.now = now;
    let raw: string | null = null;
    try { raw = this.storage.getItem(STORE_KEY); } catch { raw = null; }
    this.kept = readKept(raw);
  }

  /** Every conversation kept, the newest first. */
  all(): Session[] { return [...this.kept.sessions].sort((a, b) => b.updatedAt - a.updatedAt); }

  /** A conversation by its id. */
  get(id: string): Session | undefined { return this.kept.sessions.find((s) => s.id === id); }

  /**
   * The game's conversation now -- made if it has none. `keys`: gameKeys(project); a conversation kept under a later
   * key (its name, before the game had a Home card) is moved to the first.
   */
  current(keys: string[], mode: WorkflowMode = 'with'): Session {
    const game = keys[0] ?? 'game';
    for (const k of keys.length ? keys : [game]) {
      const id = this.kept.current[k];
      const s = id ? this.get(id) : undefined;
      if (!s) continue;
      if (k !== game) {
        delete this.kept.current[k];
        this.kept.current[game] = s.id;
        s.game = game;
        this.write();
      }
      return s;
    }
    return this.fresh(keys, mode);
  }

  /** A new conversation for the game (the one it had is kept among the last ten). */
  fresh(keys: string[], mode: WorkflowMode = 'with'): Session {
    const game = keys[0] ?? 'game';
    const t = this.now();
    const s: Session = { id: `fa${t.toString(36)}${(this.n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`, game, startedAt: t, updatedAt: t, title: '', messages: [], mode };
    this.kept.sessions.push(s);
    this.kept.current[game] = s.id;
    for (const k of keys.slice(1)) delete this.kept.current[k];
    this.save(s);
    return s;
  }

  /** A message added to a conversation: its title from its first request, its oldest messages dropped past 200,
   *  and kept at once. */
  add(s: Session, m: ChatMessage): void {
    if (m.from === 'me') m.text = redact(m.text);
    s.messages.push(m);
    if (!s.title && m.from === 'me') s.title = titleOf(m.text);
    this.save(s);
  }

  /** Kept now (after any change to it: a message, a choice picked, its workflow moved on, its mode). */
  save(s?: Session): void {
    if (s) {
      if (s.messages.length > MAX_MESSAGES) s.messages.splice(0, s.messages.length - MAX_MESSAGES);
      s.updatedAt = Math.max(this.now(), s.updatedAt);
      if (!this.kept.sessions.includes(s)) {
        // (a conversation dropped as the eleventh and talked to again: back among the ten)
        this.kept.sessions = this.kept.sessions.filter((x) => x.id !== s.id);
        this.kept.sessions.push(s);
        this.kept.current[s.game] = s.id;
      }
    }
    this.trim(s);
    this.write(s);
  }

  /** What the assistant keeps beside a conversation (made the first time it's asked for). */
  notes(s: Session): Notes {
    return (this.kept.notes[s.id] ??= {});
  }

  /** The drawer's size when it was last open. */
  lastSize(): AssistantSize | undefined { return this.kept.ui.size; }
  setLastSize(size: AssistantSize): void {
    if (this.kept.ui.size === size) return;
    this.kept.ui.size = size;
    this.write();
  }

  /** Only the newest ten: the others (their notes, their games' "current") go. Never `keep`. */
  private trim(keep?: Session) {
    if (this.kept.sessions.length <= MAX_SESSIONS) return;
    const order = this.all().filter((s) => s !== keep);
    const stay = new Set<Session>(keep ? [keep, ...order.slice(0, MAX_SESSIONS - 1)] : order.slice(0, MAX_SESSIONS));
    this.drop(this.kept.sessions.filter((s) => !stay.has(s)));
  }

  private drop(gone: Session[]) {
    if (!gone.length) return;
    const ids = new Set(gone.map((s) => s.id));
    this.kept.sessions = this.kept.sessions.filter((s) => !ids.has(s.id));
    for (const id of ids) delete this.kept.notes[id];
    for (const [g, id] of Object.entries(this.kept.current)) if (ids.has(id)) delete this.kept.current[g];
  }

  /** Written to the device; a full device gives up its oldest conversations first, then keeps the rest in memory. */
  private write(keep?: Session) {
    for (;;) {
      try {
        this.storage.setItem(STORE_KEY, JSON.stringify(this.kept));
        return;
      } catch {
        const order = this.all().filter((s) => s !== keep);
        if (order.length && this.kept.sessions.length > 1) { this.drop([order[order.length - 1]]); continue; }
        if (this.inMemory) return;
        this.inMemory = true;
        this.storage = memoryStorage();
      }
    }
  }
}

/** The node a workflow under way is for (its first node question's answer), by name. */
function forWhom(run: WorkflowRun, def: WorkflowDef, p: Project): string {
  const name = (v: unknown): string => {
    if (Array.isArray(v)) return v.map(name).filter(Boolean).join(', ');
    if (typeof v !== 'string') return v === undefined || v === null ? '' : String(v);
    return p.objects.find((o) => o.id === v)?.name ?? v;
  };
  for (const step of def.steps) {
    if (step.kind !== 'node' && step.kind !== 'nodes') continue;
    const v = run.answers[step.id];
    if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) return name(v);
  }
  return '';
}

/** "We were setting up ❤️ Health & damage for Ant — carry on?" (or what's become of it). */
export function resumeLine(run: WorkflowRun, def: WorkflowDef | undefined, p: Project): string {
  if (!def) return 'We were in the middle of something I can’t find any more — a workflow that isn’t here now.';
  if (def.version !== run.version) return `We were setting up ${def.icon} ${def.name}, and it’s changed since — start it again?`;
  const who = forWhom(run, def, p);
  return `We were setting up ${def.icon} ${def.name}${who ? ` for ${who}` : ''} — carry on?`;
}
