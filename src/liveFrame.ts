// liveFrame.ts
// ------------------------------------------------------------
// A live model's camera edges, shared by plain models (live3d.ts) and the
// Character Builder's characters (ccbsLive/ccbsActors.ts).
// ------------------------------------------------------------

/** An orthographic camera's edges for a cell w × h whose box part fits ±halfV (its size the box's, its room round it). */
export function frustum(halfV: number, item: { padB?: number }, w: number, h: number) {
  const u = (2 * halfV * (1 + (item.padB ?? 0))) / h; // (model units a pixel: the box's height is 2 × halfV)
  return { left: (-w / 2) * u, right: (w / 2) * u, top: halfV, bottom: halfV - h * u };
}

