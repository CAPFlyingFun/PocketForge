// ccbsLive/liveBody.ts
// ------------------------------------------------------------
// 🫀 A LIVE BODY: the Character Builder body's insides, run but never drawn.
//
// Joshua, 2026-12-02: "When I say live model, I'm talking about like the organs and everything responding so when
// there's a kick from the baby, it will show"; of Galaxy Defenders: Motherlands, which does it
// (Game/src/heroine/fast/liveBody.ts, followed here): "look at GDM, and see how it does the live model".
//
// HOW (GDM's way). The builder's own room IS everything of her: her baby and womb, her organs, her springs, her
// pregnancy. So for a plain Character Builder body with 🫀 Live body on, the room is opened out of sight, BARE -- no
// clothes, fabrics or hair, her light skin (never looked at: nothing only for looking is loaded) -- and STEPPED every
// frame, never drawn. Its skin's shader is given the baby's kicks as a few numbers; those numbers are read here each
// frame and shown on the drawn body's skin by live3d.ts (the builder's own smooth bump round each kick).
//
// IN HER SNEAKERS (never seen): to the builder no shoes means barefoot, and barefoot it fits her whole skeleton inside
// her as she loads ("seconds of work on a phone": it froze an iPhone in GDM). Shod, it waits until X-RAY wants it.
//
// HER BELLY follows the drawn body's once it has stayed put a moment (or once a second while it keeps changing): each
// change has the builder refit her womb and her baby (GDM: every percent at once closed the game on an iPhone).
// ------------------------------------------------------------
import * as THREE from 'three';
import { KICKS } from '@ccbs/sarahlab/softBody';
import { HAIR_STYLE_NONE } from '@ccbs/sarahlab/hairStyles';
import { pregnancyOf } from '@ccbs/sarahlab/pregnancy';
import { SARAH_LAB_ACTION, SARAH_LAB_FIELD } from '@ccbs/sarahlab/sarahLabTool';
import type { CharacterBook } from '@ccbs/sarahlab/characterSaves';
import { openCcbsRoom, type CcbsRoom } from './ccbsRoom';

/** Her belly follows once it has stayed put this long (seconds)… */
const BELLY_SETTLE = 0.35;
/** …or, while it keeps changing, at most this often. */
const BELLY_EVERY = 1;
const NAME = 'PocketForge live body';

export { KICKS };

export interface LiveBodyOptions {
  readonly renderer: THREE.WebGLRenderer;
  /** Her belly, 0-200 %, and pregnant or not (no kicks while she isn't). */
  readonly belly: number;
  readonly pregnant: boolean;
  /** Her body controls (the builder's keys: babyKicks, babyWeight, bellyFirmness…), as set on the drawn body. */
  readonly body?: Readonly<Record<string, number>>;
}

export interface LiveBody {
  /** Run her insides on by `dt` seconds; afterwards `kickAt` / `kickDir` hold this frame's kicks. Returns ms taken. */
  step(dt: number): number;
  /** Each kick now: where on her skin (x, y, z in her rest frame, metres) and how far out (w, metres; 0 = none). */
  readonly kickAt: readonly THREE.Vector4[];
  /** Each kick's way out (x, y, z) and how wide it is (w, metres). */
  readonly kickDir: readonly THREE.Vector4[];
  /** How many kicks are showing this frame. */
  kicking(): number;
  setBelly(percent: number): void;
  setPregnant(on: boolean): void;
  dispose(): void;
}

/** Her save with nothing on that is only for looking at (GDM's `bareLook`): her body, pregnant or not, in sneakers. */
export function bareBook(o: { belly: number; pregnant: boolean; body?: Readonly<Record<string, number>> }): CharacterBook {
  const body = { model: 'v2-body', bump: Math.max(0, Math.min(200, Math.round(o.belly))), shape: JSON.stringify({ version: 1, shape: { ...(o.body ?? {}) } }), refine: false, random: { rules: {}, groups: [] } };
  return {
    version: 1,
    characters: [{
      name: NAME, savedAt: '',
      body: { ...body, pregnancy: { ...pregnancyOf(body), pregnant: o.pregnant }, head: { hair: { style: HAIR_STYLE_NONE, length: 1, colour: null } } },
      // (a COMPLETE but empty set of clothes: a missing layer is taken off, so no paint, fabric or garment is loaded)
      clothes: { outfit: 'painted swimsuit', shirtLength: 0, layers: [null, null, null], garments: {}, detail: { nipple: null, navel: null }, shoes: 'sneakers' },
    }],
    outfits: [],
  } as unknown as CharacterBook;
}

/** The uniforms three.js keeps for a compiled material (the very objects the builder's shader patch put there). */
type Uniforms = Record<string, { value: unknown } | undefined>;

/** Open her insides out of sight. Slow (the builder's room loads her body and her baby): open it after she is drawn. */
export async function openLiveBody(o: LiveBodyOptions): Promise<LiveBody> {
  const room: CcbsRoom = await openCcbsRoom({ renderer: o.renderer, book: bareBook(o), name: NAME, lightSkin: true });
  // (never drawn, so its programs are made once here: the kicks' numbers are on her skin's compiled material)
  const camera = new THREE.PerspectiveCamera(30, 0.5, 1, 1000);
  try { o.renderer.compile(room.scene, camera); } catch { /* read below */ }
  let skin: THREE.SkinnedMesh | null = null, at: THREE.Vector4[] | undefined, dir: THREE.Vector4[] | undefined;
  room.model.traverse((n) => {
    const m = n as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || at) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const u = (o.renderer.properties.get(mat) as { uniforms?: Uniforms }).uniforms;
      const a = u?.uKickAt?.value as THREE.Vector4[] | undefined, d = u?.uKickDir?.value as THREE.Vector4[] | undefined;
      if (a && d) { skin = m; at = a; dir = d; return; }
    }
  });
  if (!skin || !at || !dir) { room.dispose(); throw new Error('her live body has no skin carrying the baby’s kicks (has the builder changed its skin shader?)'); }
  const kickAt = Array.from({ length: KICKS }, () => new THREE.Vector4());
  const kickDir = Array.from({ length: KICKS }, () => new THREE.Vector4(0, 0, 1, 0.03));
  let disposed = false, roomBelly = Math.round(o.belly), wantBelly = roomBelly, bellyWait = 0, stillFor = 0, pregnant = o.pregnant;
  const A = at, D = dir;
  return {
    kickAt, kickDir,
    step(dt: number): number {
      if (disposed) return 0;
      const began = performance.now();
      bellyWait -= dt; stillFor += dt;
      if (wantBelly !== roomBelly && (stillFor >= BELLY_SETTLE || bellyWait <= 0)) {
        bellyWait = BELLY_EVERY; roomBelly = wantBelly;
        room.setSlider(SARAH_LAB_FIELD.bump, roomBelly);
      }
      room.step(dt);
      for (let k = 0; k < KICKS; k++) { if (A[k]) kickAt[k].copy(A[k]); if (D[k]) kickDir[k].copy(D[k]); }
      return performance.now() - began;
    },
    kicking(): number { let n = 0; for (const k of kickAt) if (k.w > 0) n++; return n; },
    setBelly(percent: number): void { const b = Math.max(0, Math.min(200, Math.round(Number(percent) || 0))); if (b !== wantBelly) { wantBelly = b; stillFor = 0; } },
    setPregnant(on: boolean): void { if (disposed || on === pregnant) return; pregnant = on; room.press(SARAH_LAB_ACTION.pregnant); },
    dispose(): void { if (!disposed) { disposed = true; room.dispose(); } },
  };
}
