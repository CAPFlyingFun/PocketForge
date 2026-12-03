// ccbsLive/ccbsRoom.ts
// ------------------------------------------------------------
// 🧍 A CHARACTER BUILDER CHARACTER, LIVE: the builder's own Character Room,
// run out of sight, exactly as Galaxy Defenders: Motherlands runs it
// (GDM Game/src/heroine/builderRoom.ts, Joshua's own code, followed here).
//
// The builder's body is not a model file with clothes on it: her shape, painted
// clothes, cloth tee, skirts, hair, face, breathing and springs are all put
// together every frame by the builder's Character Room (ccbs/src, a copy of the
// builder's code, never edited by hand). So the WHOLE room runs here:
//   • its buttons and sliders are built into a <div> that is never shown;
//   • its own floor and lights are taken out (parked, never drawn);
//   • the character is dressed through its own "load this character" card;
//   • PocketForge draws the room's scene into its 3D canvas (live3d.ts).
// The room works in centimetres, her feet at its origin, facing +Z; her
// objects stay in its own scene (its cloth and shaders depend on that space).
// ------------------------------------------------------------
import * as THREE from 'three';
import { buildSarahLabScene, type SarahLabHooks } from '@ccbs/sarahlab/SarahLabScene';
import { SARAH_LAB_ACTION, SARAH_LAB_FIELD } from '@ccbs/sarahlab/sarahLabTool';
import { CHARACTER_ACTION, CHARACTER_FIELD } from '@ccbs/sarahlab/characterPanel';
import { reportLine, type CharacterLoadReport } from '@ccbs/sarahlab/characterReport';
import { OUTFIT_ACTION } from '@ccbs/sarahlab/outfitPanel';
import { sanitizeBook, type CharacterBook } from '@ccbs/sarahlab/characterSaves';
import { UNITS_PER_METRE } from '@ccbs/sarahlab/units';
import type { AppScene, RoomRenderer } from '@ccbs/app/Scene';

/** The builder's units in one metre (it draws her in centimetres). */
export const ROOM_UNITS = UNITS_PER_METRE;
/** The step the room is run at while she is dressed out of sight (seconds). */
const HIDDEN_STEP = 1 / 30;
/** Give up on loading after this long: a file that never arrives must not hang the game. */
const LOAD_TIMEOUT_MS = 240_000;
/** The cloth tee is eased on and let hang (the room's DRESS timings end at 4.3 s). */
const TEE_DRESS_SECONDS = 6;

export interface CcbsRoomOptions {
  readonly renderer: THREE.WebGLRenderer;
  /** The character, as the builder exports it (just this one and the outfits it is based on). */
  readonly book: CharacterBook;
  readonly name: string;
  /** One of the builder's built-in outfits to wear instead of her own (by name). */
  readonly outfit?: string;
  /** The builder's light skin (a phone's). */
  readonly lightSkin: boolean;
  /** Called with the room's empty scene before she loads: put lights in it here. */
  readonly prepareScene?: (scene: THREE.Scene) => void;
  readonly onProgress?: (stage: string) => void;
}

export interface CcbsRoom {
  readonly scene: THREE.Scene;
  readonly model: THREE.Object3D;
  /** Her height standing, in room units (centimetres). */
  readonly height: number;
  step(dt: number): void;
  press(action: string): boolean;
  setSlider(field: string, value: number): boolean;
  /** Where her hips are now (room units), so the camera can follow her walk along the room's strip. */
  hips(out: THREE.Vector3): THREE.Vector3;
  /** What the builder said when it loaded her ("Loaded …", or why her clothes weren't put on). */
  message(): string;
  /** Her save changed (CCBS Lite's head): the new one kept and her card pressed again. */
  relook(next: CharacterBook, name: string): void;
  dispose(): void;
}

function nextFrame(): Promise<void> {
  return new Promise((done) => {
    let finished = false;
    const finish = () => { if (!finished) { finished = true; done(); } };
    requestAnimationFrame(finish);
    setTimeout(finish, 100);
  });
}

// ------------------------------------------------------------ what a room leaves on the page

/**
 * THE BUILDER'S ROOM LEAVES A PAGE-WIDE LISTENER BEHIND (a fault of the builder's, found 2026-12-02; Joshua: "it caused
 * the app to restart a few times… and like the 5th time after a few minutes, it crashed and ran into a memory issue").
 * Its pose builder panel listens on the page for a finger lifted (poseBuilderPanel.ts: `doc.addEventListener('pointerup'
 * / 'pointercancel', this.lifted, true)`), and the room's own dispose never disposes that panel (SarahLabScene.ts: its
 * `builderPanel`), so the listener holds the whole room -- her body, her baby, her organs -- as long as the page lives.
 * MEASURED in PocketForge: each room let go kept about 285 MB (four Live body turns 184 MB to 1.3 GB), and a heap
 * snapshot's only path to it ran document → pointerup listener `lifted` → the panel → the room's hooks.
 * The builder lets its panel go since v0.9.92 (commit 8f9e511, taken 2026-12-03), and its topCut's `reach` getter,
 * which kept the FIRST room for good, is a WeakMap now. PocketForge still takes off every page-wide POINTER listener a
 * room put on while it opened, when that room is let go: a safety net, should another panel leave one behind.
 * (PocketForge's own pointer listeners are on `window`, never on `document`.)
 */
const ROOM_POINTER_TYPES = new Set(['pointerdown', 'pointermove', 'pointerup', 'pointercancel']);
interface PageListener { type: string; listener: EventListenerOrEventListenerObject; capture: boolean }
/** The listeners of each room now opening (a room's list is let go with it). */
const opening = new Set<PageListener[]>();
let watched = false;
const captureOf = (o?: boolean | AddEventListenerOptions) => (typeof o === 'boolean' ? o : !!o?.capture);
function watchPage() {
  if (watched || typeof document === 'undefined') return;
  watched = true;
  const add = document.addEventListener;
  document.addEventListener = function (this: Document, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    if (listener && opening.size && ROOM_POINTER_TYPES.has(type)) for (const list of opening) list.push({ type, listener, capture: captureOf(options) });
    return add.call(this, type, listener as EventListenerOrEventListenerObject, options);
  } as typeof document.addEventListener;
}

export async function openCcbsRoom(options: CcbsRoomOptions): Promise<CcbsRoom> {
  // (what it puts on the page while it opens: taken off when it is let go)
  watchPage();
  const left: PageListener[] = [];
  opening.add(left);
  try { return await openRoom(options, left); } finally { opening.delete(left); }
}

/** Every page-wide pointer listener a room put on: taken off (removing one already gone does nothing). */
function takeOff(left: PageListener[]) {
  for (const l of left.splice(0)) document.removeEventListener(l.type, l.listener, l.capture);
}

async function openRoom(options: CcbsRoomOptions, left: PageListener[]): Promise<CcbsRoom> {
  const say = (stage: string) => options.onProgress?.(stage);
  const ui = document.createElement('div'); // (its controls: built, usable from code, never seen)

  // The room listens on its canvas for lost / restored graphics; it is given a stand-in canvas so it never listens for
  // touches on PocketForge's own, and the two graphics events alone are passed on.
  const realCanvas = options.renderer.domElement;
  const standInCanvas = document.createElement('canvas');
  const passOn = (event: Event) => { standInCanvas.dispatchEvent(new Event(event.type)); };
  realCanvas.addEventListener('webglcontextlost', passOn);
  realCanvas.addEventListener('webglcontextrestored', passOn);
  const gl = new Proxy(options.renderer, {
    get(target, key) {
      if (key === 'domElement') return standInCanvas;
      const value = Reflect.get(target, key, target) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
  const roomRenderer: RoomRenderer = { gl, render: () => {}, size: () => ({ width: 390, height: 844 }) };

  let book: CharacterBook = sanitizeBook(options.book);
  const saved = book.characters.find((c) => c.name === options.name);
  if (!saved) throw new Error(`the character "${options.name}" isn't in that file`);

  let releaseLoad: () => void = () => {};
  const beforeLoad = new Promise<void>((done) => { releaseLoad = done; });
  let readyCount = 0;
  let warning = '', opened = false;
  const hooks: SarahLabHooks = {
    onBack: () => {},
    lightBody: options.lightSkin,
    // (kept in memory only: a game's character is never written into the Character Builder's own saves)
    characters: { read: () => book, write: (next) => { book = next; } },
    beforeLoad,
    onReady: () => { readyCount++; },
    // The builder's own report once she is put on: what she isn't wearing that she was saved in (a piece it doesn't
    // know, an outfit no longer in its library), or that she still isn't dressed after 90 s.
    onCharacterLoaded: (report: CharacterLoadReport) => {
      if (report.state === 'loading') return;
      warning = report.state === 'late' || !report.ok ? `⚠️ ${reportLine(report)}` : '';
      if (warning) say(warning); else if (opened) say('ready');
    },
  };
  const scene: AppScene = buildSarahLabScene({ renderer: roomRenderer, uiLayer: ui }, hooks);

  // The room's furniture (floor, ring, strip, stool, its lights): parked in a group that is never drawn.
  const parked = new THREE.Group();
  for (const thing of [...scene.three.children]) parked.add(thing);
  options.prepareScene?.(scene.three);
  scene.resize(390, 844);
  await scene.enter();

  const control = (selector: string): HTMLElement | null => ui.querySelector<HTMLElement>(selector);
  const press = (action: string): boolean => {
    const button = control(`[data-action="${CSS.escape(action)}"]`);
    if (!button) return false;
    button.click();
    return true;
  };

  // Her look goes on BEFORE her files are fetched: the builder's own "load this character" card.
  if (!press(CHARACTER_ACTION.load(options.name))) throw new Error('the Character Builder has no card for this character');
  const loadMessage = () => ui.querySelector(`[data-field="${CHARACTER_FIELD.status}"]`)?.textContent?.trim() ?? '';
  // (her clothes not put on -- an outfit she was based on is missing -- is said, not passed over in silence)
  { const said = loadMessage(); if (said && !said.startsWith('Loaded')) { warning = `⚠️ ${said}`; say(warning); } }
  // ("Her own" outfit: no built-in outfit is pressed after her load, which would replace her clothes)
  // (another body, the male base model, loads itself from the card: the held-back load is only let go for hers —
  // GDM found a second load of him drew two of him over each other)
  // A built-in outfit asked for: its card in the room's OUTFIT panel, as a finger would press it.
  if (options.outfit && !press(OUTFIT_ACTION.builtin(options.outfit))) say(`no outfit called "${options.outfit}"`);
  if (saved.body?.model === 'v2-body' || !saved.body) releaseLoad();

  let disposed = false;
  const step = (dt: number): void => {
    if (disposed) return;
    scene.update({ rawDt: dt, simDt: dt, elapsed: 0 });
    scene.three.updateMatrixWorld(true);
  };
  const started = performance.now();
  const status = () => control(`[data-field="${SARAH_LAB_FIELD.status}"]`)?.textContent ?? '';
  const waitFor = async (what: string, done: () => boolean): Promise<void> => {
    say(what);
    while (!done()) {
      if (performance.now() - started > LOAD_TIMEOUT_MS) throw new Error(`the character didn't finish loading (${what}). The builder says: "${status()}"`);
      step(HIDDEN_STEP);
      await nextFrame();
    }
  };
  const findModel = (): THREE.Object3D | null => {
    for (const child of scene.three.children) {
      let skinned = false;
      child.traverse((n) => { if ((n as THREE.SkinnedMesh).isSkinnedMesh) skinned = true; });
      if (skinned) return child;
    }
    return null;
  };
  const findCloth = (): boolean => scene.three.children.some((c) => (c as THREE.Mesh).isMesh && !(c as THREE.SkinnedMesh).isSkinnedMesh && c.visible);

  try {
    await waitFor('body and outfit', () => readyCount >= 1 && !!findModel()?.visible);
    // A cloth tee or skirt is cut to her, eased on and let hang before she is shown.
    for (let k = 0; k < 30; k++) { step(HIDDEN_STEP); await nextFrame(); }
    if (findCloth()) {
      say('putting the cloth on');
      const steps = Math.ceil(TEE_DRESS_SECONDS / HIDDEN_STEP);
      for (let k = 0; k < steps; k++) { step(HIDDEN_STEP); if (k % 8 === 7) await nextFrame(); }
    }
    for (let k = 0; k < 6; k++) { step(HIDDEN_STEP); await nextFrame(); }
  } catch (error) {
    disposed = true;
    scene.dispose();
    takeOff(left);
    throw error;
  }
  const model = findModel();
  if (!model) { scene.dispose(); takeOff(left); throw new Error('the Character Builder room has no character in it'); }

  // Her height standing, from her skin's points (her bones' crown is inside her skull).
  let skin: THREE.SkinnedMesh | null = null;
  model.traverse((n) => { const m = n as THREE.SkinnedMesh; if (m.isSkinnedMesh && (!skin || m.skeleton.bones.length > skin.skeleton.bones.length)) skin = m; });
  let top = 0;
  const point = new THREE.Vector3();
  model.traverse((n) => {
    const mesh = n as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.visible) return;
    const count = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i += 7) {
      mesh.getVertexPosition(i, point);
      top = Math.max(top, point.applyMatrix4(mesh.matrixWorld).y);
    }
  });
  const pelvis = (skin as THREE.SkinnedMesh | null)?.skeleton.bones[0] ?? null;
  opened = true;
  say(warning || 'ready');

  const sliders = new Map<string, HTMLInputElement | null>();
  const sliderOf = (field: string): HTMLInputElement | null => {
    if (!sliders.has(field)) {
      const label = control(`[data-field="${field}"]`);
      // (the belly slider sits straight after its label; a body control's after the line its label is on)
      const next = label?.nextElementSibling instanceof HTMLInputElement ? label.nextElementSibling : label?.parentElement?.nextElementSibling;
      const input = next instanceof HTMLInputElement && next.type === 'range' ? next : null;
      sliders.set(field, input);
    }
    return sliders.get(field) ?? null;
  };

  return {
    scene: scene.three, model, height: Math.max(50, top), step, press,
    setSlider(field: string, value: number): boolean {
      const input = disposed ? null : sliderOf(field);
      if (!input) return false;
      // (onto the slider's own step: a body control can be a tenth of a centimetre -- whole numbers made BELLY HEIGHT's
      // 0.5 cm a whole one)
      const step = Number(input.step) > 0 ? Number(input.step) : 1, min = Number(input.min);
      const v = Math.max(min, Math.min(Number(input.max), min + Math.round((value - min) / step) * step));
      input.value = String(Math.round(v * 1000) / 1000);
      input.dispatchEvent(new Event('input'));
      return true;
    },
    message: loadMessage,
    relook(next: CharacterBook, name: string) {
      if (disposed) return;
      book = sanitizeBook(next);
      press(CHARACTER_ACTION.load(name));
    },
    hips(out: THREE.Vector3) {
      if (pelvis) pelvis.getWorldPosition(out); else out.set(0, 0, 0);
      out.y = 0;
      return out;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      realCanvas.removeEventListener('webglcontextlost', passOn);
      realCanvas.removeEventListener('webglcontextrestored', passOn);
      scene.dispose();
      takeOff(left);
      parked.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m?.dispose();
      });
      parked.clear();
    },
  };
}

export { SARAH_LAB_ACTION, SARAH_LAB_FIELD };
