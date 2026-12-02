// tutorial/hooks.ts
// ------------------------------------------------------------
// 🎓 What the Academy (tutorials, and later the feature finder's "Show me") may ask of the editor, and what it may
// watch while a game is played. The editor fills these in as it starts (editor.ts); the tutorial engine only ever
// calls them, so the two stay apart.
// ------------------------------------------------------------
import type { Game } from '../runtime';
import type { Project } from '../types';

export type PtTab = 'room' | 'objects' | 'node' | 'events' | 'game';
export type SheetAt = 'peek' | 'half' | 'full';

export const editorHooks = {
  /** 📱 Held upright: show one of the bottom tabs. */
  showTab: (_t: PtTab) => {},
  /** ⚡ A node's events, big (the room's ⚡ Events, an events list's ⤢ Big). */
  showEvents: () => {},
  /** ‹ From the big events back to the room. */
  leaveEvents: () => {},
  /** 📱 Held upright: how far the inspector sheet is pulled up over the room. */
  setSheet: (_at: SheetAt) => {},
  /** ▶ Play the game (from the room being edited). */
  play: () => {},
  /** ▶ Play another project (a finished tutorial's game) without opening it. */
  playProject: (_p: Project) => {},
  /** ■ Stop the game being played (nothing if none is). */
  stop: () => {},
  /** The editor's bottom tab, held upright. */
  tab: (): PtTab => 'room',
};

/** True when the editor is laid out upright (tabs at the bottom), as on a phone held upright. */
export const isUpright = () => window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches;

/** ▶ The game being played now (null in the editor), and how many times ▶ Play has been pressed. */
export const playWatch = { game: null as Game | null, plays: 0 };
