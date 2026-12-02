// ============================================================
// 🧭 WHICH WAY AN EMOJI IS DRAWN FACING, ON EACH KIND OF DEVICE
// ------------------------------------------------------------
// A node whose Art faces isn't set (🧭 Auto) takes its emoji's own direction for the device the game is played on:
// an iPhone, a Mac or an iPad draws Apple's emoji, Windows (and a .exe) Microsoft's, Android, Chromebooks and Linux
// (and a .apk) Google's -- and they don't all point the same way (Apple's 🦂 crawls down-left, Google's and
// Microsoft's straight down). Set by hand, Art faces wins, the same on every device.
//
// READ BY EYE, 2026-12-02, from each family's own pictures: Apple's and Google's from emoji-datasource-apple /
// -google 16.0.0 (npm), Microsoft's from microsoft/fluentui-emoji (its 3D pictures, posed as its flat ones). Front
// view or no way to face (🦉 🐙 🚆 🛸, and most people -- all 386 of the People & Body emoji were looked at): left out. Degrees as Art faces: 0 →, 90 ↑, 180 ←, 270 ↓, counter-clockwise.
// 🦂 225 on an iPhone was measured on Joshua's own (his 📐), and matches.
// ============================================================

export type EmojiFamily = 'apple' | 'google' | 'microsoft';

const L = 180, R = 0, U = 90, D = 270, UR = 45, UL = 135, DL = 225, DR = 315;
/** [apple, google, microsoft]: null where that family draws it with no way to face. */
type Three = [number | null, number | null, number | null];
const all = (d: number): Three => [d, d, d];

const TABLE: Record<string, Three> = {
  // ---- animals: most stand side-on, facing left
  ...Object.fromEntries(['🐒', '🦍', '🐕', '🐩', '🦮', '🐕‍🦺', '🐈', '🐈‍⬛', '🐅', '🐆', '🐎', '🦄', '🦓', '🦌', '🦬', '🐂', '🐃', '🐄', '🐖', '🐗',
    '🐏', '🐐', '🐪', '🐫', '🦙', '🦒', '🐘', '🦣', '🦏', '🦛', '🐁', '🐀', '🐇', '🐿', '🦫', '🦔', '🦦', '🦨', '🦘', '🦡', '🫏',
    '🦃', '🐓', '🐦', '🕊', '🦅', '🦆', '🦢', '🦤', '🦩', '🦜', '🐦‍⬛', '🪿', '🐢', '🐍', '🐉', '🦕', '🦖',
    '🐳', '🐋', '🐬', '🦭', '🐟', '🐠', '🐡', '🦈', '🦐', '🐝', '🦗', '🦟'].map((e) => [e, all(L)])),
  '🐑': [L, null, L], '🫎': [null, L, L], '🐧': [L, null, null], '🐦‍🔥': [L, null, L],
  '🐊': [DL, DL, 200], '🦎': [UR, UL, U],
  // ---- swimmers and bugs, many seen from above
  '🪼': all(U), '🦞': all(U), '🦑': [UR, UR, U], '🦋': all(U),
  '🐌': [R, L, L], '🐛': [UL, 120, 160], '🐜': [L, L, 150],
  '🪲': [U, UL, U], '🐞': [U, UL, U], '🪳': [U, 120, U], '🕷': [U, D, U], '🦂': [DL, D, D], '🪰': [U, DL, U],
  // ---- trains, road, air and water: side-on ones mostly face left
  ...Object.fromEntries(['🚂', '🚄', '🚅', '🚈', '🚝', '🚌', '🚎', '🚐', '🚑', '🚒', '🚓', '🚕', '🚗', '🚙', '🛻', '🚚', '🚛', '🚜',
    '🏎', '🏍', '🛵', '🦽', '🦼', '🛺', '🛴', '🚁', '🛷', '🚤', '🛳', '⛴', '🛥', '🚢'].map((e) => [e, all(L)])),
  '🚞': [L, null, null], '🚲': [R, L, L], '🛼': all(R), '⛸': all(R),
  '🚀': all(UR), '✈': all(UR), '🛩': [320, 330, UR], '🛫': [15, 30, 30], '🛬': [340, 345, R],
  // ---- people on the move (and those who face right: ‍➡️, below)
  ...Object.fromEntries(['🚶', '🏃', '🧎', '🏇', '🏊', '🚴', '🚵', '🧑‍🦯', '🧑‍🦼', '🧑‍🦽', '🤺', '⛹', '🤾'].map((e) => [e, all(L)])),
  '🧗': all(U), '🏄': [200, L, 200], '⛷': all(DL), '🏂': all(DL), '🚣': all(R),
  // ---- people seen from the side, or half turned (most people face you, and are left out)
  '🗣': all(R), '🧏': [null, R, R], '🤰': [R, L, L], '🫃': [R, L, L], '🫄': [R, L, L],
  '🦸': [null, 60, null], '🧜': [R, null, null],
  // ---- hands that reach, push or punch one way
  '🫱': all(R), '🫲': all(L), '🫸': all(R), '🫷': all(L), '🤜': all(R), '🤛': all(L), '🖕': all(U),
  // ---- things that point
  '👉': all(R), '👈': all(L), '👆': all(U), '☝': all(U), '👇': all(D),
  '🔫': all(L), '🗡': all(DL), '🏹': all(UR), '🔪': all(DR), '🪓': all(UL), '🔨': all(UL), '🧹': all(DL),
  '💉': all(UR), '🔦': [DL, UL, UL], '📢': [L, R, R], '📣': [R, R, UR], '🎺': [DL, DL, UR], '☄': [UL, DL, DL], '🌠': all(DL),
  '🔭': [UL, 160, 160], '🖊': all(DL), '✏': all(DR), '🖋': all(DL), '🖌': all(DL), '🖍': all(DL), '🔑': all(DL), '🗝': all(DL),
  '🦶': [U, R, L], '🥾': all(R), '👟': [330, R, 330], '👞': [330, R, R], '👠': all(R), '👡': all(R), '👢': all(R), '🥿': all(R),
};

/** (a skin tone, a gender, the variation selector: the same picture's way for this) */
const BARE = /[\u{1F3FB}-\u{1F3FF}️]|‍[♀♂]/gu;
const RIGHTWARD = '‍➡';

/** The family of emoji the device draws (iPhone / Mac: Apple's; Windows: Microsoft's; the rest: Google's). */
export function emojiFamily(ua?: string): EmojiFamily {
  let s = ua;
  if (s === undefined) { try { s = navigator.userAgent || ''; } catch { s = ''; } }
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/.test(s)) return 'apple';
  if (/Windows/.test(s)) return 'microsoft';
  return 'google';
}
let here: EmojiFamily | null = null;
/** (this device's, worked out once) */
export const emojiFamilyHere = () => (here ??= emojiFamily());

/** Which way an emoji is drawn facing on a family's devices (degrees), or undefined: not known, or no way. */
export function emojiArtFacing(emoji: string | undefined, family: EmojiFamily = emojiFamilyHere()): number | undefined {
  if (!emoji) return undefined;
  const e = emoji.trim();
  // (one turned to face right -- 🚶‍➡️ 🏃‍➡️ 🧑‍🦽‍➡️ ... -- faces right on every device)
  if (e.includes(RIGHTWARD)) return R;
  // (👨‍🦯 👩‍🦽 ...: the same picture's way as 🧑‍🦯 🧑‍🦽)
  const bare = e.replace(BARE, '').replace(/^[👨👩]‍(?=[🦯🦼🦽])/u, '🧑‍');
  const three = TABLE[e] ?? TABLE[bare];
  if (!three) return undefined;
  const v = three[family === 'apple' ? 0 : family === 'google' ? 1 : 2];
  return v ?? undefined;
}

/** All three families' way for an emoji (for the editor's Auto: what it is on each). */
export function emojiArtFacings(emoji: string | undefined): Record<EmojiFamily, number | undefined> {
  return { apple: emojiArtFacing(emoji, 'apple'), google: emojiArtFacing(emoji, 'google'), microsoft: emojiArtFacing(emoji, 'microsoft') };
}

/** How many emoji are known (for a test). */
export const EMOJI_FACING_COUNT = Object.keys(TABLE).length;

/**
 * 🧭 Which way a node's picture points: a copy's own (self.facing), its node's Art faces, or -- neither set, an emoji
 * -- that emoji's own on this device (🧭 Auto). Read wherever the game turns or mirrors a picture.
 */
export function artFacingOf(n: { facing?: number; emoji?: string; obj: { sprite: { facing?: number; shape?: string; emoji?: string } } }): number {
  if (n.facing !== undefined && n.facing !== null) return n.facing;
  const s = n.obj.sprite;
  if (s.facing !== undefined && s.facing !== null) return s.facing;
  if (s.shape !== 'emoji' && !n.emoji) return 0;
  return emojiArtFacing(n.emoji || s.emoji) ?? 0;
}
