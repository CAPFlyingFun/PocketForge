// anchor.ts
// ------------------------------------------------------------
// 📌 A PLACED COPY THAT KEEPS ITS PLACE ON ANY SCREEN: pinned to a corner,
// an edge or the middle of its room (x / y how far in from there, like a
// piece of 📌 UI), or at a share of the room ('pct': x / y the % across and
// down where its middle goes). A room the screen's size follows the screen:
// change the game to a phone held upright and its pinned copies go with it.
// ------------------------------------------------------------
import type { Instance } from './types';

export type PlacePin = NonNullable<Instance['at']>['pin'];
export const PLACE_PINS: [PlacePin, string][] = [
  ['tl', '↖ top left'], ['tc', '↑ top'], ['tr', '↗ top right'],
  ['ml', '← left'], ['mc', '• middle'], ['mr', '→ right'],
  ['bl', '↙ bottom left'], ['bc', '↓ bottom'], ['br', '↘ bottom right'],
];
const col = (p: string) => (p[1] === 'l' ? 0 : p[1] === 'c' ? 0.5 : 1);
const row = (p: string) => (p[0] === 't' ? 0 : p[0] === 'm' ? 0.5 : 1);
/** (in from a left / top edge: +; from a right / bottom one: -; from the middle: +) */
const sign = (k: number) => (k === 1 ? -1 : 1);

/** 📌 Where a pinned copy's top-left goes in a room W × H (its own size w × h). */
export function placedAt(at: NonNullable<Instance['at']>, w: number, h: number, W: number, H: number): { x: number; y: number } {
  if (at.pin === 'pct') return { x: Math.round(at.x / 100 * W - w / 2), y: Math.round(at.y / 100 * H - h / 2) };
  const cx = col(at.pin), ry = row(at.pin);
  return { x: Math.round(cx * (W - w) + sign(cx) * at.x), y: Math.round(ry * (H - h) + sign(ry) * at.y) };
}
/** 📌 A copy's anchor that puts it at (x, y) now (pinned this way). */
export function anchorFor(pin: PlacePin, x: number, y: number, w: number, h: number, W: number, H: number): NonNullable<Instance['at']> {
  if (pin === 'pct') return { pin, x: Math.round((x + w / 2) / W * 1000) / 10, y: Math.round((y + h / 2) / H * 1000) / 10 };
  const cx = col(pin), ry = row(pin);
  return { pin, x: Math.round((x - cx * (W - w)) * sign(cx)), y: Math.round((y - ry * (H - h)) * sign(ry)) };
}
