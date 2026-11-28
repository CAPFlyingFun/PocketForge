// editor/modelImport.ts
// ------------------------------------------------------------
// "Import 3D model (.glb)" — turns a 3D model into 2D sprites.
//
// How it works:
//   1. Three.js loads your .glb (Meshy, CCBS, Blender… anything glTF).
//   2. A little camera photographs it from the angle you choose,
//      turning it to face each direction (1, 4 or 8), and stepping
//      through each animation's frames.
//   3. All those pictures are packed into ONE sprite-sheet image.
//   4. A PocketForge object is made that uses the sheet, picking the
//      right direction from its angle and playing the animations.
//
// The .glb itself can be kept in the project, so you can re-render
// later (different angle/size) — and use it in 3D mode one day.
// ------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Asset, ObjectDef, SpriteSheet } from '../types';
import { uid } from '../sample';
import { h, sheet as openSheet, toast } from '../ui';
import { changed, state } from './state';

/** Every setting in the dialog. Saved with the sheet so "Re-render" remembers them. */
export interface RenderSettings {
  name: string;
  /** Camera height angle: 0 = side view, 90 = straight down. */
  elevation: number;
  /** Extra turn so the model faces RIGHT at direction 0. */
  yaw: number;
  directions: 1 | 4 | 8;
  /** Pixels per frame in the sheet (bigger = sharper, heavier). */
  frameSize: number;
  zoom: number;
  light: number;
  /** Size the object appears in the game. */
  displaySize: number;
  includeStill: boolean;
  /** Per animation clip: render it? how many frames? */
  clips: Record<string, { on: boolean; frames: number }>;
  fps: number;
  keepModel: boolean;
}

const VIEWS: [string, number][] = [
  ['Side view', 0],
  ['Three-quarter (¾)', 30],
  ['High angle', 55],
  ['Top-down', 90],
];

// ============================================================
// The 3D "photo studio"
// ============================================================
class ModelStudio {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  pivot = new THREE.Group(); // we turn this to face each direction
  model!: THREE.Object3D;
  clips: THREE.AnimationClip[] = [];
  mixer!: THREE.AnimationMixer;
  private restPose: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = [];
  private hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.4);
  private sun = new THREE.DirectionalLight(0xffffff, 1.8);
  /** Model size: height, and radius around its middle (so every direction uses the same scale). */
  private centerY = 0;
  private radius = 1;
  private height = 1;
  private sideRadius = 1;

  constructor() {
    // preserveDrawingBuffer lets us copy each rendered frame into the sheet.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0); // transparent background
    this.scene.add(this.pivot, this.hemi, this.sun);
    this.sun.position.set(-2, 4, 3); // light from upper-left-front, like classic sprites
  }

  /** Load the .glb bytes. */
  async load(bytes: ArrayBuffer) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // CCBS models use meshopt compression
    const gltf = await new Promise<any>((resolve, reject) => loader.parse(bytes, '', resolve, reject));
    this.model = gltf.scene;
    this.clips = gltf.animations ?? [];
    this.pivot.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);

    // Measure the model and move it so it's centered with its feet on y = 0.
    let verts = 0;
    this.model.traverse((o: any) => { if (o.isMesh) verts += o.geometry.attributes.position?.count ?? 0; });
    const box = new THREE.Box3().setFromObject(this.model, verts < 300_000); // precise = follows the skeleton pose
    const center = box.getCenter(new THREE.Vector3());
    this.model.position.x -= center.x;
    this.model.position.z -= center.z;
    this.model.position.y -= box.min.y;
    // Remember every part's starting pose, so "still" can go back to it after an animation.
    this.model.traverse((o) => this.restPose.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
    const size = box.getSize(new THREE.Vector3());
    this.centerY = size.y / 2;
    this.height = size.y;
    this.sideRadius = Math.max(0.001, Math.hypot(size.x, size.z) / 2);
    // Radius around the center, so turning never pushes it out of frame.
    this.radius = Math.max(0.001, Math.hypot(size.x, size.y, size.z) / 2);
  }

  /** Point the camera for the chosen view + zoom, and set the frame size. */
  setup(s: RenderSettings) {
    this.renderer.setSize(s.frameSize, s.frameSize, false);
    // Fit the model snugly: think of it as a can (cylinder) that can spin inside the frame.
    // Seen from the camera angle, it's this tall and this wide:
    const e0 = (s.elevation * Math.PI) / 180;
    const tall = this.height * Math.cos(e0) + 2 * this.sideRadius * Math.sin(e0);
    const wide = 2 * this.sideRadius;
    const half = (Math.max(tall, wide) / 2) * 1.08 / s.zoom; // 8% breathing room for animations
    Object.assign(this.camera, { left: -half, right: half, top: half, bottom: -half });
    const e = (s.elevation * Math.PI) / 180;
    const dist = this.radius * 10;
    // Camera sits in front (+Z) and above, looking at the model's middle.
    this.camera.position.set(0, this.centerY + Math.sin(e) * dist, Math.cos(e) * dist);
    // Straight down needs a different "up" (screen-up = away from the camera's front).
    if (s.elevation >= 89) this.camera.up.set(0, 0, -1); else this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, this.centerY, 0);
    this.camera.near = 0.01;
    this.camera.far = dist * 3;
    this.camera.updateProjectionMatrix();
    this.hemi.intensity = 1.4 * s.light;
    this.sun.intensity = 1.8 * s.light;
  }

  /**
   * Turn the model to face a screen direction.
   * dirDeg: 0 = facing right, 90 = facing up/away, like PocketForge angles.
   * (glTF models face +Z = toward the camera, so +90° turns them to face right.)
   */
  face(dirDeg: number, yaw: number) {
    this.pivot.rotation.y = ((90 + dirDeg + yaw) * Math.PI) / 180;
  }

  /** Pose the model at time t of a clip (or the plain still pose). */
  pose(clip: THREE.AnimationClip | null, t: number) {
    this.mixer.stopAllAction();
    if (clip) {
      const action = this.mixer.clipAction(clip);
      action.reset().play();
      this.mixer.setTime(t);
    } else {
      // Back to the model's starting pose
      for (const [o, p, q, sc] of this.restPose) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }
    }
    this.model.updateMatrixWorld(true);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  dispose() {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Clean animation names: "Armature|Walk" -> "Walk". Makes them unique. */
function niceClipNames(clips: THREE.AnimationClip[]) {
  const used = new Set<string>(['still']);
  return clips.map((c, i) => {
    let base = (c.name.split('|').pop() || `anim${i + 1}`).trim().replace(/\s+/g, '_') || `anim${i + 1}`;
    let name = base;
    let n = 2;
    while (used.has(name)) name = `${base}${n++}`;
    used.add(name);
    return name;
  });
}

// ============================================================
// Building the sprite sheet
// ============================================================
function renderSheet(studio: ModelStudio, s: RenderSettings, names: string[]) {
  studio.setup(s);
  // Which animations to render, in order.
  const list: { name: string; clip: THREE.AnimationClip | null; frames: number }[] = [];
  if (s.includeStill || !studio.clips.some((_, i) => s.clips[names[i]]?.on)) list.push({ name: 'still', clip: null, frames: 1 });
  studio.clips.forEach((clip, i) => {
    const c = s.clips[names[i]];
    if (c?.on) list.push({ name: names[i], clip, frames: Math.max(1, Math.min(32, Math.round(c.frames))) });
  });

  const dirs = s.directions;
  const cols = Math.max(...list.map((a) => a.frames));
  const rows = list.length * dirs;
  const fw = s.frameSize;
  const canvas = document.createElement('canvas');
  canvas.width = cols * fw;
  canvas.height = rows * fw;
  const ctx = canvas.getContext('2d')!;

  const anims: SpriteSheet['anims'] = [];
  list.forEach((a, ai) => {
    anims.push({ name: a.name, frames: a.frames, row: ai * dirs });
    for (let d = 0; d < dirs; d++) {
      studio.face((360 / dirs) * d, s.yaw);
      for (let f = 0; f < a.frames; f++) {
        // Spread frames evenly over the clip (last frame isn't a repeat of the first).
        const t = a.clip ? (a.clip.duration * f) / a.frames : 0;
        studio.pose(a.clip, t);
        ctx.drawImage(studio.render(), f * fw, (ai * dirs + d) * fw);
      }
    }
  });

  const sheet: SpriteSheet = { frameW: fw, frameH: fw, cols, rows, directions: dirs, anims, fps: s.fps };
  return { canvas, sheet };
}

// ============================================================
// The dialog
// ============================================================

/** Open the import dialog for a new .glb file, or to re-render an existing object. */
export async function openModelImport(file: File | null, existing?: ObjectDef) {
  // Get the model bytes: from the picked file, or from the asset saved in the project.
  let bytes: ArrayBuffer;
  let fileName = 'Model';
  let modelAsset: Asset | undefined;
  if (existing) {
    const id = existing.sprite.sheet?.source?.modelAssetId;
    modelAsset = state.project.assets.find((a) => a.id === id);
    if (!modelAsset) { toast('The 3D model was not kept in this project — import it again.'); return; }
    bytes = dataUrlToBuffer(modelAsset.dataUrl);
  } else {
    if (!file) return;
    bytes = await file.arrayBuffer();
    fileName = file.name.replace(/\.[^.]+$/, '');
    const magic = new TextDecoder().decode(new Uint8Array(bytes, 0, 4));
    if (magic !== 'glTF') { alert('That file is not a .glb model. (Tip: export as glTF Binary / .glb)'); return; }
  }

  const studio = new ModelStudio();
  try {
    await studio.load(bytes);
  } catch (err) {
    studio.dispose();
    alert('Could not load this model:\n' + (err as Error).message + '\n\n(Draco/KTX2-compressed models aren\'t supported yet — try a plain or meshopt .glb.)');
    return;
  }

  const names = niceClipNames(studio.clips);
  const prev = existing?.sprite.sheet?.source?.settings as RenderSettings | undefined;
  const s: RenderSettings = prev ? structuredClone(prev) : {
    name: uniqueName(fileName.replace(/[^\w]+/g, '') || 'Model'),
    elevation: 30,
    yaw: 0,
    directions: 8,
    frameSize: 128,
    zoom: 1,
    light: 1,
    displaySize: 64,
    includeStill: studio.clips.length === 0,
    clips: {},
    fps: 10,
    keepModel: true,
  };
  if (existing) s.name = existing.name;
  names.forEach((n, i) => { s.clips[n] ??= { on: i < 4, frames: 8 }; }); // first few animations on by default

  // ---------- preview ----------
  const preview = h('canvas', { class: 'model-preview', width: 256, height: 256 });
  const pctx = preview.getContext('2d')!;
  let previewDir = 0;
  let previewClip = -1; // -1 = still
  let spinning = true;
  let raf = 0;
  let t0 = performance.now();
  const PREVIEW_SIZE = 256;

  const drawPreview = (time: number) => {
    studio.setup({ ...s, frameSize: PREVIEW_SIZE });
    const dirs = s.directions;
    const dir = spinning ? Math.floor(((time - t0) / 700) % dirs) : previewDir % dirs;
    studio.face((360 / dirs) * dir, s.yaw);
    const clip = previewClip >= 0 ? studio.clips[previewClip] : null;
    const frames = clip ? s.clips[names[previewClip]]?.frames ?? 8 : 1;
    const f = Math.floor(((time - t0) / 1000) * s.fps) % frames;
    studio.pose(clip, clip ? (clip.duration * f) / frames : 0);
    pctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    // checkerboard so you can see transparency
    for (let y = 0; y < PREVIEW_SIZE; y += 16) for (let x = 0; x < PREVIEW_SIZE; x += 16) {
      pctx.fillStyle = (x + y) % 32 === 0 ? '#2b2e36' : '#23252c';
      pctx.fillRect(x, y, 16, 16);
    }
    pctx.drawImage(studio.render(), 0, 0);
    dirLabel.textContent = `Direction ${dir + 1}/${dirs} · ${Math.round((360 / dirs) * dir)}°${dir === 0 ? ' (should face →)' : ''}`;
  };
  const loop = (time: number) => { drawPreview(time); raf = requestAnimationFrame(loop); };
  const dirLabel = h('div', { class: 'hint tiny' });

  // ---------- controls ----------
  const num = (label: string, key: keyof RenderSettings, min: number, max: number, step: number) =>
    h('label', { class: 'field' }, h('span', null, label),
      h('input', { type: 'range', min, max, step, value: s[key] as number, oninput: (e: Event) => { (s as any)[key] = Number((e.target as HTMLInputElement).value); } }));
  const select = (label: string, key: keyof RenderSettings, options: [string, number][]) =>
    h('label', { class: 'field' }, h('span', null, label),
      h('select', { onchange: (e: Event) => { (s as any)[key] = Number((e.target as HTMLSelectElement).value); } },
        options.map(([l, v]) => h('option', { value: v, selected: s[key] === v }, l))));

  const clipRows = studio.clips.map((clip, i) => {
    const c = s.clips[names[i]];
    return h('div', { class: 'clip-row' },
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: c.on, onchange: (e: Event) => { c.on = (e.target as HTMLInputElement).checked; } }),
        h('span', null, `${names[i]} `, h('small', { class: 'hint tiny' }, `${clip.duration.toFixed(1)}s`)),
      ),
      h('input', { type: 'number', class: 'frames-input', min: 1, max: 32, value: c.frames, inputmode: 'numeric', 'aria-label': 'Frames', onchange: (e: Event) => { c.frames = Number((e.target as HTMLInputElement).value) || 8; } }),
      h('button', { class: 'icon-btn', 'aria-label': 'Preview', onclick: () => { previewClip = previewClip === i ? -1 : i; t0 = performance.now(); } }, '▶'),
    );
  });

  const status = h('div', { class: 'hint' });
  const go = h('button', { class: 'btn play' }, existing ? '🔄 Re-render sprites' : '✨ Create object');

  const body = h('div', { class: 'model-import' },
    h('div', { class: 'model-left' },
      preview,
      dirLabel,
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: () => { spinning = !spinning; } }, '⟳ Spin / stop'),
        h('button', { class: 'btn small', onclick: () => { spinning = false; previewDir = (previewDir + 1) % s.directions; } }, 'Next direction ›'),
      ),
      h('p', { class: 'hint tiny' }, 'Direction 1 should face RIGHT →. If not, use "Turn model".'),
    ),
    h('div', { class: 'model-right' },
      h('label', { class: 'field' }, h('span', null, 'Name'), h('input', { value: s.name, onchange: (e: Event) => { s.name = (e.target as HTMLInputElement).value.trim() || s.name; } })),
      select('Camera', 'elevation', VIEWS),
      num('Turn model', 'yaw', -180, 180, 15),
      select('Directions', 'directions', [['1 (rotates in game)', 1], ['4', 4], ['8', 8]]),
      num('Zoom', 'zoom', 0.5, 2, 0.05),
      num('Light', 'light', 0.3, 2, 0.05),
      select('Sharpness', 'frameSize', [['64 px (light)', 64], ['96 px', 96], ['128 px', 128], ['192 px', 192], ['256 px (heavy)', 256]]),
      select('Game size', 'displaySize', [['32', 32], ['48', 48], ['64', 64], ['96', 96], ['128', 128], ['192', 192]]),
      h('div', { class: 'section-title' }, studio.clips.length ? `Animations (${studio.clips.length}) · frames each` : 'No animations in this model'),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: s.includeStill, onchange: (e: Event) => { s.includeStill = (e.target as HTMLInputElement).checked; } }),
        h('span', null, 'Still pose'),
      ),
      clipRows,
      studio.clips.length > 0 && num('Anim speed (fps)', 'fps', 2, 30, 1),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: s.keepModel, onchange: (e: Event) => { s.keepModel = (e.target as HTMLInputElement).checked; } }),
        h('span', null, `Keep the .glb in the project (${(bytes.byteLength / 1048576).toFixed(1)} MB) — lets you re-render later`),
      ),
      status,
      go,
    ),
  );

  const closeSheet = openSheet(existing ? `Re-render ${existing.name}` : `Import 3D model — ${fileName}`, body, { wide: true });
  raf = requestAnimationFrame(loop);
  // Clean up the 3D studio when the dialog closes (any way it closes).
  const observer = new MutationObserver(() => {
    if (!document.body.contains(body)) { cancelAnimationFrame(raf); studio.dispose(); observer.disconnect(); }
  });
  observer.observe(document.body, { childList: true });

  go.addEventListener('click', async () => {
    go.disabled = true;
    status.textContent = 'Rendering frames… 📸';
    await new Promise((r) => setTimeout(r, 30)); // let the message show
    cancelAnimationFrame(raf);
    try {
      const { canvas, sheet } = renderSheet(studio, s, names);
      if (canvas.width > 8192 || canvas.height > 8192 || canvas.width * canvas.height > 16_000_000) {
        status.textContent = `⚠️ That sheet is too big for a phone (${canvas.width}×${canvas.height}). Lower Sharpness, frames or directions.`;
        go.disabled = false;
        raf = requestAnimationFrame(loop);
        return;
      }
      applyResult(canvas, sheet, s, bytes, existing, modelAsset);
      closeSheet();
      toast(existing ? `Re-rendered ${s.name} ✨` : `Made ${s.name} from the 3D model ✨ — tap the scene to place it`);
    } catch (err) {
      status.textContent = '⚠️ ' + (err as Error).message;
      go.disabled = false;
      raf = requestAnimationFrame(loop);
    }
  });
}

/** Save the rendered sheet (and maybe the model) into the project. */
function applyResult(canvas: HTMLCanvasElement, sheet: SpriteSheet, s: RenderSettings, bytes: ArrayBuffer, existing?: ObjectDef, modelAsset?: Asset) {
  const p = state.project;
  // 1) The sheet image
  const sheetAsset: Asset = { id: uid(), name: `${s.name}-sheet`, mime: 'image/png', dataUrl: canvas.toDataURL('image/png') };
  p.assets.push(sheetAsset);

  // 2) The model (kept or reused)
  let modelId = modelAsset?.id;
  if (s.keepModel && !modelId) {
    const m: Asset = { id: uid(), name: s.name, mime: 'model/gltf-binary', dataUrl: bufferToDataUrl(bytes, 'model/gltf-binary') };
    p.assets.push(m);
    modelId = m.id;
  }
  if (!s.keepModel && modelId) { p.assets = p.assets.filter((a) => a.id !== modelId); modelId = undefined; }
  sheet.source = { modelAssetId: modelId, settings: structuredClone(s) };

  if (existing) {
    // Remove the old sheet image, then point the object at the new one.
    const oldId = existing.sprite.assetId;
    existing.sprite = { ...existing.sprite, shape: 'sheet', assetId: sheetAsset.id, sheet };
    if (oldId && !p.objects.some((o) => o !== existing && o.sprite.assetId === oldId)) p.assets = p.assets.filter((a) => a.id !== oldId);
    changed('all');
    return;
  }

  const obj: ObjectDef = {
    id: uid(),
    name: uniqueName(s.name),
    sprite: { shape: 'sheet', assetId: sheetAsset.id, sheet, color: '#ffffff', w: s.displaySize, h: s.displaySize },
    events: [],
  };
  p.objects.push(obj);
  state.selectedObjectId = obj.id;
  state.tab = 'object';
  state.tool = 'place';
  changed('all');
}

function uniqueName(base: string) {
  const names = new Set(state.project.objects.map((o) => o.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(base + n)) n++;
  return base + n;
}

function dataUrlToBuffer(dataUrl: string): ArrayBuffer {
  const bin = atob(dataUrl.split(',')[1] ?? '');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function bufferToDataUrl(buf: ArrayBuffer, mime: string) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}
