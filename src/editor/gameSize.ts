// editor/gameSize.ts
// ------------------------------------------------------------
// 📐 A new game's size: this device's own screen, or a custom one (400 × 800 to start), turned the way the game is held
// (🎮 New game: the basics, gameBasics.ts). Pure: no page.
// ------------------------------------------------------------
export type Hold = 'sideways' | 'upright' | 'either';
export type Size = 'device' | 'custom';
/** This device's screen, its long side and its short (CSS pixels: an iPhone 15 Plus 932 × 430); null if unknown. */
export function deviceScreen(scr: { width: number; height: number } | undefined = globalThis.screen): { long: number; short: number } | null {
  const w = Math.round(Number(scr?.width) || 0), ht = Math.round(Number(scr?.height) || 0);
  if (w < 200 || ht < 200) return null;
  return { long: Math.max(w, ht), short: Math.min(w, ht) };
}
/**
 * The game's width and height: the size picked turned the way it's held (either way: as this device is held now
 * for its own size, the shape typed for a custom one).
 */
export function basicsSize(hold: Hold, size: Size, std: { width: number; height: number }, dev: { long: number; short: number } | null, deviceUpright = true): { width: number; height: number } {
  const own = size === 'device' && dev;
  const long = own ? dev.long : Math.max(std.width, std.height), short = own ? dev.short : Math.min(std.width, std.height);
  const upright = hold === 'upright' || (hold === 'either' && (own ? deviceUpright : std.height >= std.width));
  return upright ? { width: short, height: long } : { width: long, height: short };
}
