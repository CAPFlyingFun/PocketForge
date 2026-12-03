// ccbsLive/clothSettle.ts
// ------------------------------------------------------------
// 🧊 How long a baked character's cloth hangs in the builder's room before it is frozen (frozenCloth.ts) -- a small
// module of its own, so the editor's bake card can show it without loading the bake.
// ------------------------------------------------------------

/** GAME TUNING: seconds her cloth hangs before it is frozen (Joshua, 2026-12-02: "run for 2s before freezing to lock the
 * shape and let it settle for a moment"); the bake card's slider moves it, up to CLOTH_SETTLE_MOST. */
export const CLOTH_SETTLE_SECONDS = 2;
export const CLOTH_SETTLE_MOST = 8;
