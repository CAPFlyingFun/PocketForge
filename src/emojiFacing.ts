// ============================================================
// 🧭 WHICH WAY AN EMOJI IS DRAWN FACING
// ------------------------------------------------------------
// Most animal emoji are drawn facing LEFT (on an iPhone, and on most phones); a few, seen from above, face up. When a node's
// look is set to one of these in the editor, its "Art faces" is filled in to match -- written into the project,
// where it can be changed (a computer's emoji font may draw one the other way). Nothing is turned by this: Art
// faces is only read when something turns or mirrors the node (a "Faces where it goes" setting, Point at, an angle).
// In degrees, as Art faces: 0 right, 90 up, 180 left.
// ============================================================

const LEFT = [
  '🐜', '🦗', '🐝', '🐛', '🐌', '🦂', '🦟', '🪲', '🪳', '🐢', '🐊', '🦎', '🐍', '🦖', '🦕', '🐉',
  '🐁', '🐀', '🐇', '🐈', '🐈‍⬛', '🐕', '🐩', '🦮', '🐕‍🦺', '🐎', '🐖', '🐄', '🐂', '🐃', '🐏', '🐑', '🐐',
  '🦌', '🐘', '🦣', '🦏', '🦛', '🐪', '🐫', '🦒', '🦘', '🦬', '🐿️', '🐿', '🦔', '🦡', '🦨', '🦦', '🦫',
  '🐅', '🐆', '🦓', '🐓', '🦃', '🦆', '🦢', '🦤', '🦩', '🐦', '🐦‍⬛', '🕊️', '🕊',
  '🐟', '🐠', '🐡', '🦈', '🐬', '🐳', '🐋', '🦭',
];
const FACING: Record<string, number> = {
  ...Object.fromEntries(LEFT.map((e) => [e, 180])),
  // (seen from above, head up -- as an iPhone draws them now)
  '🐞': 90, '🕷️': 90, '🕷': 90,
  '🚀': 45, '✈️': 45, // (pointing up and to the right)
};

/** Which way an emoji is drawn facing (degrees: 180 left), or undefined: facing right, or not known. */
export function emojiArtFacing(emoji: string | undefined): number | undefined {
  if (!emoji) return undefined;
  const e = emoji.trim();
  return FACING[e] ?? FACING[e.replace(/️/g, '')];
}

/**
 * A look's emoji changed in the editor: its Art faces follows it, unless it was set by hand (to something other
 * than what the old emoji's own was).
 */
export function followEmojiFacing(sprite: { emoji?: string; facing?: number }, was: string | undefined) {
  const before = emojiArtFacing(was) ?? 0, now = emojiArtFacing(sprite.emoji);
  if ((sprite.facing ?? 0) !== before) return;
  if (now !== undefined) sprite.facing = now; else delete sprite.facing;
}
