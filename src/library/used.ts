// library/used.ts
// ------------------------------------------------------------
// 🔎 WHERE A MECHANIC IS USED -- before it's changed or removed: which of the games kept on this device (Your games,
// home/store.ts) and the game open now (its newest changes, saved or not: it may not be kept yet) use it, on which
// nodes, at which version, linked or copied, and which version each game carries inside it (Project.mechanics: a
// game opens anywhere with what it carries, so removing a thing from My Library never breaks a game).
// Read-only. Quick: a kept game whose text never mentions the id isn't read past that look.
// ------------------------------------------------------------
import type { Project } from '../types';
import type { ForgePack, LibraryItem } from './types';
import type { GameCard, KeptBody } from '../home/store';
import { libraryIdOf } from '../home/library';

/** What's read of Your games (home/store.ts LibraryStore has both). */
export interface GamesSource {
  cards(): Promise<GameCard[]>;
  body(id: string): Promise<KeptBody | undefined>;
}

/** One node using a mechanic. */
export interface UseSite {
  /** The node (ObjectDef) and its name. */
  node: string;
  nodeName: string;
  /** Which mechanic (MechanicDef.id) and which use of it (MechanicUse.id). */
  mechanic: string;
  use: string;
  /** The version it was put on with. */
  version: number;
  /** Linked (made from the definition as the game starts) or copied (its events the node's own). */
  linked: boolean;
  /** ⏸ Switched off. */
  off: boolean;
}

/** A game using it. */
export interface UsedIn {
  /** Its card in Your games ('' : the game open now, not kept yet). */
  game: string;
  name: string;
  /** The game open in the editor (what it has now, saved or not). */
  open: boolean;
  /** The version of each mechanic the game carries inside it (Project.mechanics), by id. */
  carries: Record<string, number>;
  /** Its nodes using it, in the game's order. */
  nodes: UseSite[];
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** The nodes of a project using any of these mechanics, and the versions of them it carries. */
export function usesIn(p: Partial<Pick<Project, 'objects' | 'mechanics'>>, ids: Set<string>): { nodes: UseSite[]; carries: Record<string, number> } {
  const nodes: UseSite[] = [];
  for (const o of Array.isArray(p.objects) ? p.objects : []) {
    for (const u of Array.isArray(o?.mechanics) ? o.mechanics : []) {
      if (!u || !ids.has(u.mechanic)) continue;
      nodes.push({ node: o.id, nodeName: o.name, mechanic: u.mechanic, use: u.id, version: u.version, linked: !!u.linked, off: !!u.off });
    }
  }
  const carries: Record<string, number> = {};
  for (const d of Array.isArray(p.mechanics) ? p.mechanics : []) {
    if (d && ids.has(d.id) && Number.isFinite(d.version)) carries[d.id] = Math.max(carries[d.id] ?? 0, d.version);
  }
  return { nodes, carries };
}

/**
 * Where any of these mechanics are used: the game open now first (`current`: its newest changes), then the games
 * kept on this device by name (`games`: Your games' store; null: the open game alone). A game in the bin isn't
 * counted; the open game's own card is read from the open game, not from what was kept of it. A game whose kept text
 * never mentions an id isn't read; one that can't be read is passed over.
 */
export async function whereUsedMany(ids: string[], games: GamesSource | null | undefined, current?: Project | null): Promise<UsedIn[]> {
  const want = new Set(ids.filter((id) => typeof id === 'string' && id));
  if (!want.size) return [];
  const out: UsedIn[] = [];
  const openId = current ? libraryIdOf(current) : undefined;
  if (current) {
    const u = usesIn(current, want);
    if (u.nodes.length) out.push({ game: openId ?? '', name: current.name || 'This game', open: true, ...u });
  }
  if (!games) return out;
  let cards: GameCard[] = [];
  try { cards = await games.cards(); } catch { return out; }
  // (an id as it's written in a kept game's text: JSON's own way)
  const needles = [...want].map((id) => JSON.stringify(id));
  const found: UsedIn[] = [];
  for (const c of cards) {
    if (c.binned || (openId && c.id === openId)) continue;
    let body: KeptBody | undefined;
    try { body = await games.body(c.id); } catch { continue; }
    const text = body?.text;
    if (typeof text !== 'string' || !needles.some((n) => text.includes(n))) continue;
    let p: Project;
    try { p = JSON.parse(text) as Project; } catch { continue; }
    const u = usesIn(p, want);
    if (u.nodes.length) found.push({ game: c.id, name: c.name || p.name || 'Untitled', open: false, ...u });
  }
  found.sort((a, b) => collator.compare(a.name, b.name));
  return [...out, ...found];
}

/** Where one mechanic is used (whereUsedMany). */
export function whereUsed(mechanicId: string, games: GamesSource | null | undefined, current?: Project | null): Promise<UsedIn[]> {
  return whereUsedMany([mechanicId], games, current);
}

/** Where a library thing is used: a mechanic (or a command) where it's on nodes; a Forge Pack where any of its
 *  mechanics are. Workflows and vocabulary packs aren't kept in a game (what a workflow made is the game's own). */
export function usesOfItem(item: LibraryItem, games: GamesSource | null | undefined, current?: Project | null): Promise<UsedIn[]> {
  if (item.kind === 'mechanic') return whereUsed(item.id, games, current);
  if (item.kind === 'pack') {
    const ms = (item.data as ForgePack).mechanics;
    return whereUsedMany((Array.isArray(ms) ? ms : []).map((m) => m?.id), games, current);
  }
  return Promise.resolve([]);
}
