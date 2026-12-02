// shell/theme.ts
// ------------------------------------------------------------
// 🎨 UI THEMES: a game-wide style its UI pieces follow. A piece's colour can
// be a THEME COLOUR by name -- $primary, $panel, $spend… -- and its font
// 'theme': switching the theme (Game tab › 🎨 Theme) restyles every screen at
// once. A piece with a colour of its own (#ff0000) keeps it.
//
// Three ship with PocketForge:
//   🐚 Shell    the Game Shell's: deep navy, teal for the main action, gold
//              for spending, pink for what's picked, a soft glow, spaced
//              small titles (a mix of the neutral mockups and Galaxy
//              Defenders: Mother Overlord)
//   ⬜ Neutral  plain greys and blue, no glow: a starting point to restyle
//   🌌 Galaxy   Mother Overlord's own: near black, neon cyan and magenta
// ------------------------------------------------------------
import type { Project, ThemeDef, ThemeToken } from '../types';

export interface Theme {
  colours: Record<ThemeToken, string>;
  font: string;
  round: number;
  glow: boolean;
  spaced: number;
}
export const THEMES: Record<ThemeDef['base'], Theme & { name: string; icon: string }> = {
  shell: {
    name: 'Shell', icon: '🐚', font: 'rounded', round: 14, glow: true, spaced: 0.28,
    colours: { bg: '#0b1222', panel: '#131e35', panel2: '#101a2e', line: '#26385a', ink: '#eaf2ff', dim: '#8fa3c8', primary: '#5ee8c8', onPrimary: '#04201a', spend: '#ffb547', onSpend: '#2a1800', pick: '#ff5fa2', good: '#49c07a', bad: '#ff5f6d', shadow: '#050914' },
  },
  neutral: {
    name: 'Neutral', icon: '⬜', font: 'system', round: 10, glow: false, spaced: 0.12,
    colours: { bg: '#1c1f26', panel: '#2a2e38', panel2: '#232730', line: '#3c4250', ink: '#f2f4f8', dim: '#a3aab8', primary: '#4f8cff', onPrimary: '#ffffff', spend: '#f2b84b', onSpend: '#2a1d00', pick: '#e9607d', good: '#4cc27e', bad: '#e5534b', shadow: '#111318' },
  },
  galaxy: {
    name: 'Galaxy', icon: '🌌', font: 'rounded', round: 6, glow: true, spaced: 0.32,
    colours: { bg: '#05060f', panel: '#0d1028', panel2: '#0a0c1e', line: '#2a2f66', ink: '#e8f6ff', dim: '#8b93c9', primary: '#3ff0ff', onPrimary: '#001a20', spend: '#ffd166', onSpend: '#241a00', pick: '#ff3df0', good: '#3dffa0', bad: '#ff4d6d', shadow: '#000000' },
  },
};
export const THEME_TOKENS = Object.keys(THEMES.shell.colours) as ThemeToken[];

/** The game's theme now: its base, with its own colours and settings over it (none: the Shell's, for $tokens). */
export function themeOf(p: Pick<Project, 'theme'> | null | undefined): Theme {
  const d = p?.theme;
  const base = THEMES[d?.base ?? 'shell'] ?? THEMES.shell;
  return {
    colours: { ...base.colours, ...(d?.colours ?? {}) },
    font: d?.font ?? base.font,
    round: d?.round ?? base.round,
    glow: d?.glow ?? base.glow,
    spaced: d?.spaced ?? base.spaced,
  };
}
/** A colour as drawn: a $token is the theme's (a $token it hasn't: as written); anything else as it is. */
export function themed(c: string | undefined, t: Theme): string | undefined {
  if (!c || c[0] !== '$') return c;
  const m = /^\$(\w+)(?:@(\d*\.?\d+))?$/.exec(c);
  if (!m) return c;
  const v = (t.colours as Record<string, string>)[m[1]];
  if (!v) return c;
  // ($panel@0.8: the colour at 80% solid)
  if (m[2] !== undefined && /^#[0-9a-f]{6}$/i.test(v)) return v + Math.round(Math.max(0, Math.min(1, Number(m[2]))) * 255).toString(16).padStart(2, '0');
  return v;
}
