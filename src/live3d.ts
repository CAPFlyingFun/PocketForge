// live3d.ts
// ------------------------------------------------------------
// 🧍 LIVE 3D MODELS IN A 2D GAME.
//
// A "model" object is drawn fresh every frame from its .glb, so it can face
// ANY direction (not just 8) and play its animations smoothly. The same
// models, loaded the same way, are what a true 3D mode will use later.
//
// How it stays fast on a phone (the same ideas as Anthill Airways' crowd):
//   • LOAD ONCE, CLONE MANY: each model file is read once; every instance is
//     a copy that shares its shape and textures and has its own skeleton.
//   • LIGHTER COPIES: when a model loads, lighter versions of it are worked
//     out (50%, 25%, 10%, 5%, 3%, 2%, 1% of its triangles) over the SAME
//     points, so its skeleton and textures still fit. AUTO picks one by how
//     big the object is on screen: a small character doesn't need 200k
//     triangles.
//   • NOT DRAWN OFF SCREEN: an instance outside the view isn't posed or drawn.
//   • PICTURES AT 1024 AT MOST: 2048 textures are drawn down once as the file
//     is read (a quarter of the graphics memory).
//
// How it fits a 2D game: every visible model is rendered into its own cell
// of ONE hidden 3D canvas (an "atlas"), then the 2D game draws that cell in
// the instance's box, in the normal draw order — so 2D sprites and 3D models
// layer just like any other objects.
//
// People: if the model has a human skeleton (the Character Builder's bodies,
// most Meshy humans), PocketForge can walk it with the Character Builder's
// own walk (src/vendor/ccbs), so a rigged model with no animations still
// stands, breathes, walks and runs.
// ------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bodyWeights } from './ccbsBody';
import type { LiveBody } from './ccbsLive/liveBody';
import type { KickMood, KickTouch } from './ccbsLive/kickTouch';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { BoneClip, MadeMoves, ModelLook, RigBook } from './types';
import { rigSignature } from './rigs';
import { hipsToLocal, restOf, toThreeClip, type Rest } from './anim/boneClip';
import { defaultHips } from './anim/rigParts';
import { peopleLibrary, peopleTurns, personRigFrom, readPeoplePoses, restShift, unitsPerMetreOf, type PeopleLibrary, type PersonRig } from './anim/peoplePlay';
import { madeClips } from './madeMoves';
import { patchHairMaterial, setHairColour } from '@ccbs/sarahlab/hairMaterial';
import { HAIR_LENGTH_MORPH } from '@ccbs/sarahlab/hairStyles';
import { layShape, unpackShape, unzipShape, type BakedShape } from './ccbsLive/bakedShape';
import { unpackCloth } from './ccbsLive/frozenCloth';
import { CreaseFix, layCrease, type CreaseBody } from './ccbsLive/creaseFix';
import { builderSiteOf } from './modelBytes';
import { HumanRig } from './vendor/ccbs/HumanRigView';
import { measureHuman } from './vendor/ccbs/humanSkeleton';
import { poseHuman, humanStride } from './vendor/ccbs/humanPose';
import { walkWeight, weighWalk } from './vendor/ccbs/walkWeight';
import type { HumanMeasure, HumanStance, MutableJointTurn } from './vendor/ccbs/humanRig';
import { ArmVariety, shapeAt, strideMetres, writeArms, writeLegs, type StrideShape } from './body/strideShape';
import type { CcbsActors } from './ccbsLive/ccbsActors';
import { PartMover, mainSkin, movesParts } from './partMotion';
import { BugMover, findAnatomy, bugStride, BUG_GAIT, type BugAnatomy, type BugSignals } from './bugMotion';
import { frustum } from './liveFrame';

/** The lighter copies, in % of the model's triangles. */
export const DETAIL_LEVELS = [100, 50, 25, 10, 5, 3, 2, 1];
/** Textures bigger than this are drawn down as the file is read: 2048, a model's HD pictures as they are up to 2K (Joshua,
 *  2026-12-03: "It should be really sharp since we have HD textures"; it was 1024 -- a 2K skin at half its detail). */
const PICTURE_MOST = 2048;
/** The hidden canvas every model is drawn into. */
const ATLAS = 2048;
/** No model is drawn bigger than this (in screen pixels): the whole atlas. It was 768 ("sharper than that isn't seen on
 *  a phone") -- a model filling a phone's screen held upright is some 2,400 pixels tall at its 3×, and was drawn at a
 *  third of that and stretched: "pixelated" (Joshua, 2026-12-03). Several big ones share the atlas, each made smaller. */
const CELL_MOST = ATLAS;
/**
 * AUTO DETAIL: about how many triangles a model gets for its height on
 * screen (in device pixels): 0.15 × height² — a 128 px tall character about
 * 2,500, a 256 px one about 10,000, a 512 px one about 40,000. GAME TUNING.
 */
const AUTO_TRIS_PER_PX2 = 0.15;
const AUTO_TRIS_LEAST = 600;

/** What the game asks to draw this frame, for one instance. */
export interface LiveDraw {
  /** The instance (stays the same while it lives). */
  id: number;
  look: ModelLook;
  /** Its box in device pixels (where it goes on the screen). */
  pxW: number;
  pxH: number;
  /** Which way it faces, in degrees (0 right, 90 up/away, counter-clockwise). */
  dir: number;
  /** How fast it's moving, in its box-heights a second (so the walk keeps pace on any size). */
  pace: number;
  /** The animation asked for ('' = automatic: walk when moving, stand when still). */
  anim: string;
  /** 🧍 A pose held (the animator's, or a person's from the Character Builder's Pose Builder): over `anim` while set. */
  pose?: string;
  /** 💪 A clip played over the rest (one kept to some bones in the animator: a wave over a walk). */
  over?: string;
  /** false = frozen (imageSpeed 0). */
  playing: boolean;
  /** Playback speed (1 = normal). */
  rate: number;
  /** 👣 Walking or running ("Walk…" blocks say; left out: by its speed). */
  gait?: 'walk' | 'run';
  /** 🐜 What a bug's jaws are told (its look's bug motion on). */
  bug?: Omit<BugSignals, 'pace' | 'moved'>;
  /** Draw ANOTHER instance's model again, with this look's camera (a story's close-up of a character in the game). */
  of?: number;
  /**
   * 🫀 Its live body runs (its look's Live body, or the game's `self.liveBody`). ONLY A PLAYING GAME ASKS: an editor's
   * preview never does, whatever its look says (Joshua, 2026-12-02: "live in game only, preview is not live even if you
   * have it on as that's a settings, and needs to be code-able").
   */
  liveBody?: boolean;
  /** 🧍 How much of its idle motion shows (1 standing still), and the game's clock for it. */
  idleW?: number;
  /**
   * Room drawn round its box, as shares of its height: each side (padX) and under it (padB). Its size is the box's;
   * a stride, a foot reaching toward a high camera, are drawn past the box instead of cut off at its edge.
   */
  padX?: number;
  padB?: number;
  time?: number;
  /**
   * 🧊 REAL 3D (a 3D room: Joshua, 2026-12-03, "real 3D models in 3D rooms instead of paper cards"): drawn as itself in
   * the room's 3D scene (`frame`'s `world`), not into a cell -- its feet's middle (room x, its height off the floor z,
   * room y, as Scene3D has them: X = x, Y = z, Z = y), how tall it stands (room pixels), and about how tall it is on the
   * screen (device pixels, for its lighter copy). Its `dir` is then where it faces in the room (0 east, 90 north).
   */
  at?: { x: number; y: number; z: number; h: number; screenH: number };
  /** 🙈 Its head (and hair) left out of the picture -- a first-person camera at its eyes -- the rest of it drawn. */
  hideHead?: boolean;
}

/** Where an instance was drawn in the atlas (copy it with drawImage). */
export interface Cell { sx: number; sy: number; sw: number; sh: number }

/** What we learn about a model when it loads (shown in the editor). */
export interface ModelInfo {
  clips: string[];
  human: boolean;
  triangles: number;
  materials: string[];
  /** Height ÷ width as it stands, for the object's box. */
  aspect: number;
  /** Its height and its radius round its middle (model units), for framing at another camera angle. */
  height: number;
  sideRadius: number;
  /** Its shape keys' names. */
  shapes: string[];
}

interface PartLevels {
  /** For each DETAIL_LEVELS entry, the geometry to draw (null = not worked out). */
  levels: (THREE.BufferGeometry | null)[];
  triangles: number;
  /** 🩹 Her rest shape for the builder's crease fix (her body file's skin only: creaseFix.ts), once. */
  crease?: CreaseBody | null;
  /** Its shape keys (morph targets), kept on the CPU for baking a look's shapes (shapeLevels). */
  morph?: { dict: Record<string, number>; pos: THREE.BufferAttribute[]; nrm: THREE.BufferAttribute[] | null; relative: boolean; basePos: THREE.BufferAttribute; baseNrm: THREE.BufferAttribute | null };
}

interface Source {
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
  clipNames: string[];
  /** Template meshes in traverse order, with their lighter copies. */
  parts: PartLevels[];
  triangles: number;
  human: boolean;
  /** Size standing, after centering (feet at y = 0). */
  height: number;
  width: number;
  sideRadius: number;
  offset: THREE.Vector3;
  materials: string[];
  /** Every shape key's name (for the sliders). */
  shapeNames: string[];
  /** Its parts with a look's shapes baked in, by the shapes' key. */
  shaped: Map<string, PartLevels[]>;
  /** 🩹 Which of its parts is a Character Builder body's skin (her breast and belly keys; the biggest), -1 none. */
  creasePart?: number;
  /** 🐜 Its skeleton read as a bug's, by how many legs were asked for (null: none found). */
  anatomy?: Map<number, BugAnatomy | null>;
  /** 👣 A person's stride (one step cycle, model units) walking and running, from its legs. */
  humanStride?: { walk: number; run: number };
  /** 👣 How far one loop of each of its clips carries it (model units), measured by its feet (0: they don't travel). */
  clipStride?: Map<THREE.AnimationClip, number>;
  /** 🦖 Its clips with each kind of built-in moves after its own (madeMoves.ts): made once a kind, for the looks that ask. */
  made?: Map<MadeMoves, { clips: THREE.AnimationClip[]; names: string[] }>;
  /** 🦴 Its skeleton's layout's signature (rigs.ts; null: no skeleton), and its bones' rest, read once. */
  sig?: string | null;
  rest?: Rest;
  /** 🎬 Its clips with its rig book's in front, made once for each version of the books and each kind of moves. */
  booked?: Map<string, { clips: THREE.AnimationClip[]; names: string[] }>;
}

interface Live {
  id: number;
  key: string;
  pivot: THREE.Group;
  meshes: THREE.Mesh[];
  mixer: THREE.AnimationMixer | null;
  action: THREE.AnimationAction | null;
  actionName: string;
  rig: HumanRig | null;
  measure: HumanMeasure | null;
  /** 🧍 Read as a person for the Pose Builder's poses (null: not one; undefined: not read yet). */
  person?: PersonRig | null;
  /** The people's pose or clip it holds, and its clock when that began (a clip plays from there). */
  poseHeld?: string;
  poseFrom?: number;
  poseDone?: boolean;
  /** A pose not found was said once. */
  poseSaid?: string;
  /** Moved to rest on what holds it (its feet, a seat, the floor): put back when the pose is let go. */
  placed?: boolean;
  shift?: [number, number, number];
  /** 🧍 Its parts' idle motion on its skeleton (made the first time a look asks for it; false: not a human). */
  mover?: PartMover | false;
  /** 🐜 Its bug motion (made the first time its look asks; false: no legs found). */
  bug?: BugMover | false;
  bugLegs?: number;
  /** Bind units per model unit (for the walk's stride). */
  perUnit: number;
  out: MutableJointTurn[];
  out2: MutableJointTurn[];
  walked: number;
  /** 🏃 GDM's stride by speed (body/strideShape.ts): its speed (m/s, smoothed), running (eased in and out by speed),
   *  where it is in its stride, the shape at its speed, its arms' own wandering, and bind units a metre. */
  gait?: { speed: number; running: boolean; phase: number; shape: StrideShape; arms: ArmVariety; upm: number };
  clock: number;
  level: number;
  seen: number;
  /** Its parts, with its look's shapes baked in (or the model's own). */
  parts: PartLevels[];
  /** Which shapes they have (its belly, bust, shape keys): baked again when they change. */
  shapeKey: string;
  /** 🫀 Its baby's kicks on its skin (its look's Live body on): the numbers its skin's shader reads (attachKicks). */
  kick?: KickUniforms;
  /** ...each kick's push last frame (a kick begins when its push leaves 0). */
  kickWas?: number[];
  /** 🔔 Where its clip was last frame (its markers), and the markers reached and the once-clip ended since asked. */
  clipWas?: number;
  hits?: string[];
  ended?: string;
  /** 💪 The clip played over the rest (LiveDraw.over), on a player of its own. */
  over?: { name: string; mixer: THREE.AnimationMixer; action: THREE.AnimationAction };
  /** ✋ Her hand to a kick and her look down at it (a person: its rig), and the shapes its belly was measured on. */
  touch?: KickTouch;
  touchShape?: THREE.BufferGeometry;
  /** Her body (the skinned mesh her hand's skin and her belly's are read from). */
  touchBody?: THREE.SkinnedMesh;
  /** 🧊 A baked character on this copy (bakedFor): her body's own pictures (her bare skin), what is worn now, her hair. */
  baked?: BakedOn;
  /** 🦴 Its skull's bone (null: none found; undefined: not looked for yet). */
  head?: THREE.Bone | null;
  /** 🙈 Its head hidden from its own camera: the numbers its skin's shader reads (headHidden). */
  headHide?: HeadUniforms;
}

/** How many of a skull's bones (the skull, its jaw, eyes...) the head-hiding shader reads. */
const HEAD_BONES = 8;
/** The numbers a head-hiding shader reads: hidden or not, and which bones are the head (-1: none). */
interface HeadUniforms { uHideHead: { value: number }; uHeadBones: { value: number[] } }
/** Materials already given the head-hiding lines. */
const HEAD_PATCHED = new WeakSet<THREE.Material>();
/**
 * A copy of a material with the head-hiding lines (GDM's `hideHeadPatch`, unchanged in what it does): each point carries
 * the share of it the head's bones move; where that is over half, the pixel is left out while `uHideHead` is on. What the
 * material already adds to its shader (a live body's kicks) is kept, these lines after it.
 */
function patchHead(mat: THREE.Material, u: HeadUniforms): THREE.Material {
  const m = mat.clone();
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  m.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uHideHead;\nuniform float uHeadBones[${HEAD_BONES}];\nvarying float vHeadShare;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vHeadShare = 0.0;
#ifdef USE_SKINNING
if (uHideHead > 0.5) {
  for (int b = 0; b < ${HEAD_BONES}; b++) {
    float bone = uHeadBones[b];
    if (bone < 0.0) continue;
    vHeadShare += (abs(skinIndex.x - bone) < 0.5 ? skinWeight.x : 0.0) + (abs(skinIndex.y - bone) < 0.5 ? skinWeight.y : 0.0)
                + (abs(skinIndex.z - bone) < 0.5 ? skinWeight.z : 0.0) + (abs(skinIndex.w - bone) < 0.5 ? skinWeight.w : 0.0);
  }
}
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uHideHead;\nvarying float vHeadShare;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (uHideHead > 0.5 && vHeadShare > 0.5) discard;`);
  };
  m.customProgramCacheKey = function () { return `${key.call(this)}|hidehead`; };
  m.needsUpdate = true;
  HEAD_PATCHED.add(m);
  return m;
}

/** A baked character's state on one copy. */
interface BakedOn {
  body: THREE.Mesh | null;
  own: { map: THREE.Texture | null; rough: THREE.Texture | null; metal: THREE.Texture | null; roughness: number; metalness: number } | null;
  shown: string;
  hair: THREE.SkinnedMesh[];
  hairKey: string;
  /** Her frozen cloth on her bones (ccbsLive/frozenCloth.ts), and what it was made for. */
  cloth: THREE.SkinnedMesh[];
  clothKey: string;
  /** 👙 Her worn pieces drawn as the builder dresses her (frozen, among `cloth`): the file's own hidden then. */
  dressedShown: boolean;
}

/** A live body's kicks as one copy's skin shader reads them, and its mesh's units to her rest frame (metres) and back. */
interface KickUniforms {
  at: { value: THREE.Vector4[] };
  dir: { value: THREE.Vector4[] };
  rest: { value: THREE.Matrix4 };
  units: { value: THREE.Matrix3 };
}
/**
 * 🫀 At most this many live bodies run at once (each is the builder's room, hidden, some 290 MB while it runs): ONE on a
 * phone (a finger and no mouse or trackpad beside it), two on a computer -- a main character's. GAME TUNING.
 */
export const LIVE_BODY_MOST = (() => {
  try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches ? 1 : 2; } catch { return 2; }
})();
/** A copy's live body: opening, running, or why it couldn't open. */
interface BodySlot { body: LiveBody | null; failed: string; seen: number; stepped: number; started: number }

/** Model files are given to us as bytes by the game (from the project, the device, or the web). */
export type GetBytes = (look: ModelLook, asset?: string) => Promise<ArrayBuffer>;
/** (a look's picture of its own, a project asset: `getBytes(look, id)` -- a baked character's skin) */

/** Which file a look uses (two looks of the same file share one load). */
export function modelKey(look: ModelLook) {
  return look.keptId ? 'k:' + look.keptId : look.assetId ? 'a:' + look.assetId : 'u:' + (look.url ?? look.name);
}

export class LiveModels {
  /** ⏬ Lighter (the game's quality is low): every automatic-detail model drawn with half the triangles it would have. */
  lighter = false;
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.4);
  private sun = new THREE.DirectionalLight(0xffffff, 1.8);
  private sources = new Map<string, Promise<Source>>();
  private ready = new Map<string, Source>();
  private failed = new Map<string, string>();
  private lives = new Map<number, Live>();
  private frameNo = 0;
  /** Triangles drawn last frame (for the console / testing). */
  lastTriangles = 0;
  /** 🦴 The project's rig books (the bone editor's clips and poses), and their version: clips are made again when it changes. */
  private books: RigBook[] = [];
  private booksKey = '';
  /**
   * 🦴 The project's rig books: their clips and poses play by name on every model rigged their way (a clip named like the
   * model's own plays in its place). Cheap to call each time the project may have changed: it compares their clips.
   */
  /** 🧍 The Pose Builder's poses and clips a game's people hold by name (the project's, the device's, the 16 core). */
  people: PeopleLibrary = peopleLibrary();
  /** The project's own (read as untrusted, as a pose file is) and the 16 core: a game plays the same wherever it's opened. */
  setPeople(raw: unknown) { this.people = peopleLibrary(readPeoplePoses(raw)); }
  setRigs(books: readonly RigBook[] | undefined) {
    const key = JSON.stringify((books ?? []).map((b) => [b.sig, b.clips ?? [], b.poses ?? [], b.hips ?? '', b.groups?.map((g) => [g.id, g.bones]) ?? []]));
    if (key === this.booksKey) return;
    this.booksKey = key;
    this.books = (books ?? []).map((b) => ({ ...b }));
  }
  /** Live Character Builder characters (loaded only when a game has one: the builder's code is big). */
  private ccbs: CcbsActors | null = null;
  private ccbsLoading: Promise<CcbsActors> | null = null;

  constructor(private getBytes: GetBytes, private log: (msg: string) => void = console.warn) {
    this.canvas = document.createElement('canvas');
    // preserveDrawingBuffer: the 2D game copies cells out after the render (iOS needs it kept).
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(ATLAS, ATLAS, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.scene.add(this.hemi, this.sun);
    // 📱 a phone short of memory can take the 3D drawing away, and give it back: said in the game's log, so a model that
    // stops showing for a while says why (three.js keeps what it needs and draws it all again once it's back)
    this.canvas.addEventListener('webglcontextlost', () => { this.lostTimes++; this.log(`🧊 The phone took back the 3D drawing (short of memory, ×${this.lostTimes}): 3D models are hidden until it gives it back`); });
    this.canvas.addEventListener('webglcontextrestored', () => this.log('🧊 3D drawing back: 3D models show again'));
  }
  /** How many times the phone took the 3D drawing away since PocketForge opened. */
  lostTimes = 0;

  /** Start loading a model (safe to call again; it loads once). */
  load(look: ModelLook): Promise<Source> {
    if (look.ccbs) {
      this.startCcbs();
      const none = Promise.reject(new Error('a Character Builder character has no model file'));
      none.catch(() => {});
      return none;
    }
    const key = modelKey(look);
    let p = this.sources.get(key);
    if (!p) {
      p = this.read(look).then(
        (src) => { this.ready.set(key, src); return src; },
        (err) => { const msg = (err as Error).message || String(err); this.failed.set(key, msg); this.log(`3D model "${look.name}" didn't load: ${msg}`); throw err; },
      );
      p.catch(() => {});
      this.sources.set(key, p);
    }
    return p;
  }

  /**
   * 🦴 A model as loaded, for the bone editor: its scene (SHARED with every copy: clone it before changing it), the
   * offset that stands its feet at y = 0 and centres it, its size, and whether it walks like a person.
   */
  async modelOf(look: ModelLook): Promise<{ root: THREE.Object3D; offset: THREE.Vector3; height: number; width: number; human: boolean; clips: THREE.AnimationClip[] }> {
    const s = await this.load(look);
    // (🎬 the clips it plays as it is -- its own and its built-in moves -- for the animator's START FROM)
    return { root: s.root, offset: s.offset.clone(), height: s.height, width: s.width, human: s.human, clips: this.clipsOf(s, look, true).clips };
  }

  /**
   * 🦴 Draw a scene of the caller's own (the bone editor's turntable) into the top-left of this drawer's canvas, w x h
   * pixels (at most the atlas), over `bg`. Copy it out with drawImage(canvas, 0, 0, w, h, ...) in the same task: the next
   * frame() clears it. One WebGL canvas for the editor, so a model on show is not uploaded to the graphics twice.
   */
  drawView(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, bg: number): { w: number; h: number } {
    const r = this.renderer;
    const cw = Math.max(1, Math.min(ATLAS, Math.round(w))), ch = Math.max(1, Math.min(ATLAS, Math.round(h)));
    r.setViewport(0, ATLAS - ch, cw, ch);
    r.setScissor(0, ATLAS - ch, cw, ch);
    r.setScissorTest(true);
    r.setClearColor(bg, 1);
    r.clear();
    r.render(scene, camera);
    r.setClearColor(0x000000, 0);
    r.setScissorTest(false);
    return { w: cw, h: ch };
  }

  /** The Character Builder's code, once. */
  private startCcbs() {
    if (this.ccbsLoading) return this.ccbsLoading;
    this.ccbsLoading = import('./ccbsLive/ccbsActors').then((m) => (this.ccbs = new m.CcbsActors(this.renderer, (msg) => this.log(msg))));
    this.ccbsLoading.catch((err) => this.log(`The Character Builder didn't start: ${(err as Error).message}`));
    return this.ccbsLoading;
  }

  /** Change a live Character Builder character while it plays (belly, bust, pregnant, outfit). */
  ccbsChange(id: number, look: ModelLook, ch: import('./ccbsLive/ccbsActors').CcbsChange) {
    if (this.ccbs) this.ccbs.change(id, look, ch);
    else void this.startCcbs().then((c) => c.change(id, look, ch));
  }

  /** What a live character's room last said while loading. */
  ccbsNote(id: number) { return this.ccbs?.note(id) ?? ''; }

  /** Put a live character's room aside (kept for a look like hers to take back). */
  ccbsLend(id: number) { this.ccbs?.lend(id); }
  /** Let every room put aside go. */
  ccbsDropSpares() { this.ccbs?.dropSpares(); }
  /** Where log messages go (a game borrowing the editor's drawer sends them to its console). */
  setLog(log: (msg: string) => void) { this.log = log; }
  /**
   * A game that borrowed this drawer stopped: its characters' rooms are put aside (for the editor's preview to take
   * back) and its other models let go.
   */
  releaseGame() {
    // 🫀 its live bodies let go at once (each holds a hidden room of the builder's; only a game opens them)
    for (const id of [...this.bodies.keys()]) this.dropBody(id);
    this.bodiesKept = null;
    this.ccbs?.lendAll();
    for (const live of [...this.lives.values()]) if (live.id >= 0) this.drop(live);
  }

  /** Let a live character's room go now. */
  ccbsDrop(id: number) { this.ccbs?.drop(id); }

  /** A live character's state, by instance: 'ready', 'loading' or its error. */
  ccbsStatus(id: number) { return this.ccbs?.status(id) ?? 'loading'; }

  /** 'ready', 'loading', or the error. */
  status(look: ModelLook): 'ready' | 'loading' | string {
    const key = modelKey(look);
    if (this.ready.has(key)) return 'ready';
    return this.failed.get(key) ?? 'loading';
  }

  /** What's in a loaded model. */
  async info(look: ModelLook): Promise<ModelInfo> {
    const s = await this.load(look);
    return { clips: this.clipsOf(s, look).names, human: s.human, triangles: s.triangles, materials: s.materials, aspect: s.height / Math.max(1e-6, s.width), height: s.height, sideRadius: s.sideRadius, shapes: s.shapeNames };
  }

  // ============================================================
  // 🧹 MODELS LET GO, AND WHAT IS HELD (Joshua, 2026-12-03: "a model no node uses is let go after Change model…,
  // deleting a node, or opening another project"; "a memory line in Help")
  // ============================================================
  /**
   * Let go of every model file -- and a baked character's pictures, hair, shape and cloth -- that none of `looks` uses
   * (the project's nodes'): its points, its lighter copies, its shapes baked in and its pictures given back to the
   * graphics chip now, and its copies the editor drew (a preview, the room's) with it. One still loading is kept. Loaded
   * again if it's asked for again (undo, the model picked again). Not while a game plays (the editor doesn't ask then).
   * Returns how many were let go.
   */
  keepOnly(looks: readonly ModelLook[]): number {
    const keys = new Set(looks.filter((l) => !l.ccbs).map(modelKey));
    // (a copy the editor drew of a model no node has now: let go with it -- drawn again, it is made again)
    for (const live of [...this.lives.values()]) if (!keys.has(live.key)) this.drop(live);
    // (a baked character's pieces are kept by any word of its looks that names them: its asset ids, its hair's file)
    const words = new Set<string>();
    const gather = (v: unknown) => {
      if (typeof v === 'string') words.add(v);
      else if (Array.isArray(v)) v.forEach(gather);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'book' && k !== 'thumb') gather(x);
    };
    looks.forEach(gather);
    let let_go = 0;
    for (const key of [...this.sources.keys()]) {
      if (keys.has(key)) continue;
      const src = this.ready.get(key);
      if (!src && !this.failed.has(key)) continue;   // (still loading: kept)
      this.sources.delete(key); this.ready.delete(key); this.failed.delete(key);
      if (src) { disposeSource(src); let_go++; }
    }
    for (const [id, p] of [...this.pictures]) if (!words.has(id) && p.tex !== null) { p.tex.dispose(); this.pictures.delete(id); let_go++; }
    for (const [id, c] of [...this.clothGeos]) if (!words.has(id) && c.geo) { c.geo.dispose(); this.clothGeos.delete(id); }
    for (const [id, b] of [...this.bakedShapes]) if (!words.has(id) && (b.shape || b.failed)) this.bakedShapes.delete(id);
    for (const [id, hr] of [...this.hairs]) if (!words.has(id) && hr.root) { disposeDeep(hr.root); this.hairs.delete(id); }
    return let_go;
  }

  /** 🧠 What the 3D drawer holds now: model files loaded, copies drawn, live bodies open, and about how many MB of
   *  points and pictures (each geometry and picture counted once; a picture as its pixels, four bytes each, and its
   *  smaller copies). */
  heldNow(): { models: number; copies: number; bodies: number; mb: number } {
    const geos = new Set<THREE.BufferGeometry>(), texes = new Set<THREE.Texture>();
    const addObj = (o: THREE.Object3D) => o.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      geos.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) texes.add(v as THREE.Texture);
    });
    for (const src of this.ready.values()) {
      addObj(src.root);
      for (const p of src.parts) for (const g of p.levels) if (g) geos.add(g);
      for (const set of src.shaped.values()) for (const p of set) for (const g of p.levels) if (g) geos.add(g);
    }
    for (const p of this.pictures.values()) if (p.tex) texes.add(p.tex);
    for (const c of this.clothGeos.values()) if (c.geo) geos.add(c.geo);
    for (const hr of this.hairs.values()) if (hr.root) addObj(hr.root);
    const arrays = new Set<ArrayBufferLike>();
    let bytes = 0;
    const addArray = (a: { array: ArrayLike<number> & { buffer?: ArrayBufferLike; byteLength?: number } } | null | undefined) => {
      const buf = a?.array?.buffer;
      if (!buf || arrays.has(buf)) return;
      arrays.add(buf);
      bytes += buf.byteLength;
    };
    for (const g of geos) {
      for (const a of Object.values(g.attributes)) addArray(a as THREE.BufferAttribute);
      for (const list of Object.values(g.morphAttributes)) for (const a of list) addArray(a as THREE.BufferAttribute);
      addArray(g.index);
    }
    for (const t of texes) {
      const img = t.image as { width?: number; height?: number } | undefined;
      if (img?.width && img.height) bytes += img.width * img.height * 4 * (t.generateMipmaps ? 4 / 3 : 1);
    }
    let copies = 0;
    for (const live of this.lives.values()) if (live.id >= 0) copies++;
    return { models: this.ready.size, copies, bodies: this.bodies.size, mb: bytes / (1024 * 1024) };
  }

  /**
   * Draw every model of this frame into the atlas. Returns where each one is.
   * Instances not in `items` are let go.
   */
  /**
   * Pose and draw this frame's models. Each one with `at` (🧊 a 3D room's real models) is posed and stood in `world`
   * (Scene3D's `models`, drawn by the room's own camera); the rest are drawn into cells of the atlas, as ever.
   * `between` is called once the real models are posed and before any cell is drawn: the game places its camera there
   * (a first-person camera at a head bone posed this frame) and turns the cards to it.
   */
  frame(items: LiveDraw[], dt: number, world: THREE.Object3D | null = null, between?: () => void): Map<number, Cell> {
    this.frameNo++;
    const cells = new Map<number, Cell>();
    const r = this.renderer;
    r.setScissorTest(false);
    r.clear();
    // Pack the cells into the atlas in rows (shrinking them all if they don't fit).
    const todo: { item: LiveDraw; live: Live | null; src: Source | null; w: number; h: number }[] = [];
    const inWorld: { item: LiveDraw; live: Live; src: Source }[] = [];
    this.ccbs?.beginFrame(new Set(items.filter((i) => i.look.ccbs).map((i) => i.of ?? i.id)));
    for (const item of items) {
      if (item.look.ccbs) {
        // (a Character Builder character: its own room draws it into the cell)
        if (!this.ccbs) { this.startCcbs(); continue; }
        const [cw, ch] = cellSize(item);
        const k = Math.min(1, CELL_MOST / Math.max(cw, ch, 1));
        todo.push({ item, live: null, src: null, w: Math.max(2, Math.round(cw * k)), h: Math.max(2, Math.round(ch * k)) });
        continue;
      }
      const key = modelKey(item.look);
      const src = this.ready.get(key);
      if (!src) { this.load(item.look); continue; }
      let live = this.lives.get(item.id);
      if (live && live.key !== key) { this.drop(live); live = undefined; }
      if (!live) live = this.make(item.id, key, src, item.look);
      live.seen = this.frameNo;
      // 🫀 its live body: her insides run hidden, her baby's kicks shown on its skin
      if (item.liveBody && src.shapeNames.includes('belly200')) this.liveBodyFor(item, live, dt);
      else {
        if (this.bodies.has(item.id)) this.dropBody(item.id); // (turned off: let go now, not later)
        if (live.kick) for (const v of live.kick.at.value) v.w = 0;
        live.touch?.step(item.playing ? dt : 0, null, 'relaxed', false, false);   // (her hand lets go)
      }
      // 🧊 a baked character: her pictures, her hair, the body file's pieces she wears
      if (item.look.baked || live.baked) this.bakedFor(item, live);
      // (its shapes changed -- a block grew its belly: baked again, and worn from this frame)
      // (a baked character's own shape, as the builder's room had her, laid under them once it is in: bakedShape.ts)
      const bs = item.look.baked?.shape, baked = bs ? this.shapeNow(item.look, bs) : null;
      const weights = shapeWeights(item.look), sk = JSON.stringify(weights) + (baked ? `|${bs}` : '');
      if (sk !== live.shapeKey) { live.parts = shapeLevels(src, weights, baked ? { id: bs!, shape: baked } : null); live.shapeKey = sk; live.level = -1; }
      // 🧊 a real model in a 3D room: posed and stood in the room's own scene below, after the atlas
      if (item.at && world) { inWorld.push({ item, live, src }); continue; }
      // (back from a 3D room: drawn into the atlas again)
      if (live.pivot.parent !== this.scene) { this.scene.add(live.pivot); live.pivot.position.set(0, 0, 0); live.pivot.scale.setScalar(1); this.headHidden(live, false); }
      const [cw, ch] = cellSize(item);
      const k = Math.min(1, CELL_MOST / Math.max(cw, ch, 1));
      todo.push({ item, live, src, w: Math.max(2, Math.round(cw * k)), h: Math.max(2, Math.round(ch * k)) });
    }
    // Let go of instances that are gone.
    for (const live of [...this.lives.values()]) if (live.seen < this.frameNo - 30) this.drop(live);
    // (a live body nobody has drawn for a while: its room let go)
    // (a live body the game no longer keeps, or not drawn for half a second when no game says which it keeps)
    for (const [id, slot] of [...this.bodies]) if (!this.bodiesKept?.has(id) && slot.seen < this.frameNo - 30) this.dropBody(id);

    let shrink = 1;
    let spots: { x: number; y: number }[] = [];
    for (let tries = 0; tries < 6; tries++) {
      spots = pack(todo.map((t) => ({ w: Math.ceil(t.w * shrink), h: Math.ceil(t.h * shrink) })), ATLAS);
      if (spots.length === todo.length) break;
      shrink *= 0.75;
    }

    let tris = 0;
    for (const live of this.lives.values()) live.pivot.visible = false;
    // 🧊 the 3D room's real models: each posed, given its lighter copy for its size on the screen, and stood where it is
    // in the room -- its feet at its place, as tall as its box, turned the way it faces (pose: 90 + dir round the up)
    for (const { item, live, src } of inWorld) {
      if (live.pivot.parent !== world) world!.add(live.pivot);
      this.pose(live, src, item, dt);
      tris += this.setDetail(live, src, item.look, item.at!.screenH);
      live.pivot.position.set(item.at!.x, item.at!.z, item.at!.y);
      live.pivot.scale.setScalar(item.at!.h / Math.max(1e-6, src.height));
      live.pivot.visible = true;
      this.headHidden(live, !!item.hideHead);
    }
    between?.();
    todo.forEach((t, i) => {
      const spot = spots[i];
      if (!spot) return;
      const w = Math.ceil(t.w * shrink);
      const h = Math.ceil(t.h * shrink);
      if (!t.live || !t.src) {
        r.setViewport(spot.x, ATLAS - spot.y - h, w, h);
        r.setScissor(spot.x, ATLAS - spot.y - h, w, h);
        r.setScissorTest(true);
        if (this.ccbs?.draw(t.item, dt, w, h)) cells.set(t.item.id, { sx: spot.x, sy: spot.y, sw: w, sh: h });
        return;
      }
      this.pose(t.live, t.src, t.item, dt);
      tris += this.setDetail(t.live, t.src, t.item.look, h);
      this.aim(t.src, t.item, w, h);
      t.live.pivot.visible = true;
      r.setViewport(spot.x, ATLAS - spot.y - h, w, h);
      r.setScissor(spot.x, ATLAS - spot.y - h, w, h);
      r.setScissorTest(true);
      r.render(this.scene, this.camera);
      t.live.pivot.visible = false;
      cells.set(t.item.id, { sx: spot.x, sy: spot.y, sw: w, sh: h });
    });
    this.lastTriangles = tris;
    this.ccbs?.endFrame();
    return cells;
  }

  /** A still picture of a model (for the editor), as a PNG data URL. */
  async picture(look: ModelLook, size = 160): Promise<string> {
    const src = await this.load(look);
    // (its shape as its camera sees it: tall from the side, about square from above)
    const e = (look.elevation * Math.PI) / 180;
    const aspect = (src.height * Math.cos(e) + 2 * src.sideRadius * Math.sin(e)) / (2 * src.sideRadius);
    const w = aspect >= 1 ? Math.round(size / Math.min(aspect, 2.5)) : size;
    const h = aspect >= 1 ? size : Math.round(size * aspect);
    const cells = this.frame([{ id: -1, look, pxW: w, pxH: h, dir: 0, pace: 0, anim: 'stand', playing: false, rate: 1 }], 0);
    const cell = cells.get(-1);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    if (cell) out.getContext('2d')!.drawImage(this.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, w, h);
    const live = this.lives.get(-1);
    if (live) this.drop(live);
    return out.toDataURL('image/png');
  }

  dispose() {
    this.ccbs?.dispose();
    for (const slot of this.bodies.values()) slot.body?.dispose();
    this.bodies.clear();
    for (const live of [...this.lives.values()]) this.drop(live);
    for (const src of this.ready.values()) {
      for (const p of src.parts) for (const g of p.levels) g?.dispose();
      src.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          for (const v of Object.values(mat as unknown as Record<string, unknown>)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
          mat.dispose();
        }
      });
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ============================================================
  // Loading
  // ============================================================

  private async read(look: ModelLook): Promise<Source> {
    const bytes = await this.getBytes(look);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // the Character Builder's files use meshopt
    const gltf = await loader.parseAsync(bytes, '');
    const root = gltf.scene as THREE.Object3D;
    deinterleave(root);
    shrinkPictures(root);

    const parts: PartLevels[] = [];
    const materials = new Set<string>();
    let triangles = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // (a skinned mesh's bounds are its rest pose's)
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m.name) materials.add(m.name);
      const g = mesh.geometry;
      const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
      triangles += t;
      // Level 100% is the model's own points without its morph shapes (they're a huge texture on the graphics chip).
      const own = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) own.setAttribute(name, a);
      if (g.index) own.setIndex(g.index);
      for (const gr of g.groups) own.addGroup(gr.start, gr.count, gr.materialIndex);
      const mp = g.morphAttributes.position as THREE.BufferAttribute[] | undefined;
      const dict = (mesh as THREE.Mesh).morphTargetDictionary;
      parts.push({
        levels: DETAIL_LEVELS.map((_, i) => (i === 0 ? own : null)), triangles: t,
        morph: mp?.length && dict ? {
          dict: { ...dict }, pos: mp, nrm: (g.morphAttributes.normal as THREE.BufferAttribute[] | undefined) ?? null, relative: g.morphTargetsRelative,
          basePos: g.attributes.position as THREE.BufferAttribute, baseNrm: (g.attributes.normal as THREE.BufferAttribute | undefined) ?? null,
        } : undefined,
      });
    });

    // Lighter copies, each from the one before (quicker), a breath between so the page keeps drawing.
    await MeshoptSimplifier.ready;
    let k = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      (mesh.userData as { pfPart?: number }).pfPart = k++;
    });
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (let i = 0; i < meshes.length; i++) {
      const g = meshes[i].geometry;
      const part = parts[i];
      if (!g.index || part.triangles < 400 || g.groups.length > 1) {
        // (small or multi-material parts stay whole at every level)
        for (let l = 1; l < DETAIL_LEVELS.length; l++) part.levels[l] = part.levels[0];
        continue;
      }
      const pos = g.attributes.position;
      const points = new Float32Array(pos.count * 3);
      for (let v = 0; v < pos.count; v++) { points[v * 3] = pos.getX(v); points[v * 3 + 1] = pos.getY(v); points[v * 3 + 2] = pos.getZ(v); }
      let index = new Uint32Array(g.index.array);
      for (let l = 1; l < DETAIL_LEVELS.length; l++) {
        const target = Math.max(3, Math.floor((g.index.count * DETAIL_LEVELS[l]) / 100 / 3) * 3);
        const [lighter] = MeshoptSimplifier.simplify(index, points, 3, target, 1);
        if (lighter.length < 3) { part.levels[l] = part.levels[l - 1]; continue; }
        index = lighter as Uint32Array<ArrayBuffer>;
        part.levels[l] = compact(g, lighter);
        await new Promise((res) => setTimeout(res, 0));
      }
    }

    // Is it a person? (a skeleton the Character Builder's walk understands)
    let human = false;
    let rig: HumanRig | null = null;
    let humanStrides: { walk: number; run: number } | undefined;
    try {
      rig = new HumanRig(root);
      const m = measureHuman(rig.bind);
      human = m.legLength > 0;
      if (human) {
        rig.apply(poseHuman(m, rig.bind, { stance: 'stand', phase: 0, seconds: 0, lean: 0 }, []));
        // 👣 its stride in model units: bind units over bind units a model unit (head to ankle measured both ways)
        root.updateMatrixWorld(true);
        const skin = findSkin(root);
        const a = m.joints.head, b = m.joints.ankleL, ja = rig.bind[a], jb = rig.bind[b];
        const bindD = Math.hypot(ja.x - jb.x, ja.y - jb.y, ja.z - jb.z);
        let per = 1;
        if (skin) {
          const pa = new THREE.Vector3().setFromMatrixPosition(skin.skeleton.bones[a].matrixWorld);
          const pb = new THREE.Vector3().setFromMatrixPosition(skin.skeleton.bones[b].matrixWorld);
          if (pa.distanceTo(pb) > 1e-6) per = bindD / pa.distanceTo(pb);
        }
        humanStrides = { walk: humanStride(m, 'walk') / per, run: humanStride(m, 'run') / per };
      }
    } catch { human = false; rig = null; }

    // Measure it standing, then center it with its feet on y = 0.
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, triangles < 400_000);
    rig?.rest();
    rig?.dispose();
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    return {
      root,
      clips: gltf.animations ?? [],
      clipNames: niceClipNames(gltf.animations ?? []),
      humanStride: humanStrides,
      parts,
      triangles: Math.round(triangles),
      human,
      height: Math.max(1e-4, size.y),
      width: Math.max(1e-4, size.x, size.z),
      sideRadius: Math.max(1e-4, Math.hypot(size.x, size.z) / 2),
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
      materials: [...materials],
      shapeNames: [...new Set(parts.flatMap((p) => Object.keys(p.morph?.dict ?? {})))],
      shaped: new Map(),
    };
  }

  // ============================================================
  // Per instance
  // ============================================================

  /** 🦖 The clips a look plays: the model's own, and after them its built-in moves (baked once a kind) -- as if the file
   *  had them. A look with none: the model's own alone. */
  private clipsOf(src: Source, look: ModelLook, ownOnly = false): { clips: THREE.AnimationClip[]; names: string[] } {
    const base = this.ownClipsOf(src, look);
    if (ownOnly) return base;
    // 🦴 its rig book's clips and poses in front: the animator's, played by name; one named like its own replaces it
    const book = this.bookOf(src);
    if (!book || !(book.clips?.length || book.poses?.length)) return base;
    const key = `${this.booksKey.length}:${this.booksKey}|${look.moves ?? ''}`;
    src.booked ??= new Map();
    let m = src.booked.get(key);
    if (!m) {
      src.booked.clear();
      const made: THREE.AnimationClip[] = [];
      const rest = (src.rest ??= restOf(mainSkin(src.root)?.skeleton.bones ?? []));
      const hips = this.hipsOf(src, book);
      const asClip = (c: BoneClip) => { try { made.push(toThreeClip(c, rest, hips ? { hips } : undefined)); } catch (err) { this.log(`🎬 "${c.name}" couldn't be made: ${(err as Error).message}`); } };
      for (const c of book.clips ?? []) asClip(c);
      // (a pose is a clip of one key, played once and held: `self.pose`)
      for (const p of book.poses ?? []) asClip({ name: p.name, length: 0.25, loop: false, keys: [{ t: 0, turns: p.turns, hips: p.hips }] });
      const mine = new Set(made.map((c) => c.name.toLowerCase()));
      const keep = base.clips.map((c, i) => [c, base.names[i]] as const).filter(([, n]) => !mine.has(n.toLowerCase()));
      const clips = [...made, ...keep.map(([c]) => c)];
      m = { clips, names: [...made.map((c) => c.name), ...keep.map(([, n]) => n)] };
      src.booked.set(key, m);
    }
    return m;
  }

  /** 🦴 The rig book of its skeleton's layout, if the project has one. */
  private bookOf(src: Source): RigBook | undefined {
    if (!this.books.length) return undefined;
    if (src.sig === undefined) {
      const skin = mainSkin(src.root);
      const bones = skin?.skeleton.bones ?? [];
      src.sig = bones.length ? rigSignature(bones.map((b) => ({ name: b.name || '(no name)', parent: b.parent ? bones.indexOf(b.parent as THREE.Bone) : -1 }))) : null;
    }
    return src.sig ? this.books.find((b) => b.sig === src.sig) : undefined;
  }

  /** 🦴 How a clip's hips moves become its hips bone's position (in its parent's frame), on the model as loaded. */
  private hipsOf(src: Source, book: RigBook): { bone: string; toLocal: (o: [number, number, number]) => THREE.Vector3 } | null {
    const skin = mainSkin(src.root);
    const bones = skin?.skeleton.bones ?? [];
    if (!bones.length) return null;
    const layout = bones.map((b) => ({ name: b.name || '(no name)', parent: b.parent ? bones.indexOf(b.parent as THREE.Bone) : -1 }));
    const name = book.hips ?? defaultHips(layout);
    const bone = bones.find((b) => b.name === name);
    if (!bone?.parent) return null;
    src.root.updateMatrixWorld(true);
    const units = src.height / Math.max(1e-9, src.root.getWorldScale(new THREE.Vector3()).y);
    return { bone: name, toLocal: (o) => hipsToLocal(o, bone, src.root, units) };
  }

  /**
   * 💪 A clip played OVER the rest (LiveDraw.over: the animator's clip kept to some bones -- a wave over a walk): on a
   * player of its own, after its own animation has set its bones, so its bones are the over-clip's. Played once, it ends
   * (and says so); looping, it plays while asked for.
   */
  private poseOver(live: Live, src: Source, item: LiveDraw, dt: number) {
    const want = item.over ?? '';
    if (live.over && live.over.name !== want) { live.over.mixer.stopAllAction(); live.over = undefined; }
    if (!want) return;
    if (!live.over) {
      const own = this.clipsOf(src, item.look);
      const i = own.names.findIndex((n) => n.toLowerCase() === want.toLowerCase());
      if (i < 0) return;
      const mixer = new THREE.AnimationMixer(live.pivot.children[0]);
      let clip = own.clips[i];
      // (kept to some bones -- its groups' and its bones' -- the rest left to the animation under it)
      const only = (clip.userData as { only?: string[] } | undefined)?.only;
      if (only?.length) {
        const groups = this.bookOf(src)?.groups ?? [];
        const keep = new Set<string>();
        for (const o of only) { const g = groups.find((x) => x.id === o); if (g) g.bones.forEach((b) => keep.add(b)); else keep.add(o); }
        const tracks = clip.tracks.filter((t) => keep.has(THREE.PropertyBinding.parseTrackName(t.name).nodeName));
        clip = new THREE.AnimationClip(clip.name, clip.duration, tracks);
        clip.userData = own.clips[i].userData;
      }
      const action = mixer.clipAction(clip);
      if ((clip.userData as { once?: boolean } | undefined)?.once) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      action.play();
      live.over = { name: want, mixer, action };
    }
    const o = live.over, was = o.action.time;
    o.mixer.update(item.playing ? dt * item.rate : 0);
    const clip = o.action.getClip(), now = o.action.time, len = Math.max(1e-6, clip.duration);
    // (its markers, as its own clip's: clipMoments)
    const marks = (clip.userData as { markers?: { t: number; name: string }[] } | undefined)?.markers;
    if (marks?.length && now !== was) {
      const crossed = (t: number) => (now >= was ? t > was && t <= now : t > was || t <= now);
      for (const m of marks) if (crossed(Math.min(m.t, len))) (live.hits ??= []).push(m.name);
    }
    if (o.action.loop === THREE.LoopOnce && was < len && now >= len - 1e-6) live.ended = o.name;
  }

  /**
   * 🔔 What its clip went past this frame: each marker crossed (a loop's wrap included) and, a clip played once, its end
   * (handed to the game by takeClipMoments).
   */
  private clipMoments(live: Live, clip: THREE.AnimationClip) {
    const a = live.action;
    if (!a) return;
    const now = a.time, was = live.clipWas ?? now, len = Math.max(1e-6, clip.duration);
    live.clipWas = now;
    const marks = (clip.userData as { markers?: { t: number; name: string }[] } | undefined)?.markers;
    if (marks?.length && now !== was) {
      const crossed = (t: number) => (now >= was ? t > was && t <= now : t > was || t <= now);
      for (const m of marks) if (crossed(Math.min(m.t, len))) (live.hits ??= []).push(m.name);
    }
    if ((clip.userData as { once?: boolean } | undefined)?.once && was < len && now >= len - 1e-6) live.ended = live.actionName;
  }

  /** 🔔 The markers its clip reached and the clip played once that ended, since this was last asked (the game's events). */
  takeClipMoments(id: number): { hits: string[]; ended: string } | null {
    const live = this.lives.get(id);
    if (!live || (!live.hits?.length && !live.ended)) return null;
    const out = { hits: live.hits ?? [], ended: live.ended ?? '' };
    live.hits = [];
    live.ended = undefined;
    return out;
  }

  /** Its own clips, and its built-in moves after them. */
  private ownClipsOf(src: Source, look: ModelLook): { clips: THREE.AnimationClip[]; names: string[] } {
    const kind = look.moves;
    if (!kind) return { clips: src.clips, names: src.clipNames };
    src.made ??= new Map();
    let m = src.made.get(kind);
    if (!m) {
      let made: THREE.AnimationClip[] = [];
      try { made = madeClips(src.root, kind); } catch (err) { this.log(`3D model "${look.name}": its built-in moves weren't made (${(err as Error).message})`); }
      const clips = [...src.clips, ...made];
      m = { clips, names: niceClipNames(clips) };
      src.made.set(kind, m);
    }
    return m;
  }

  private make(id: number, key: string, src: Source, look: ModelLook): Live {
    const copy = cloneSkinned(src.root);
    copy.position.copy(src.offset);
    const pivot = new THREE.Group();
    pivot.add(copy);
    this.scene.add(pivot);
    const meshes: THREE.Mesh[] = [];
    const hide = new Set(look.hide ?? []);
    copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      m.morphTargetInfluences = undefined; // (its shapes aren't drawn live: see read())
      m.morphTargetDictionary = undefined;
      // (🧊 a baked character wears pictures of her own: this copy's materials are its own, not the file's shared ones)
      if (look.baked) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      meshes.push(m);
      const names = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.name);
      if (names.some((n) => hide.has(n))) m.visible = false;
    });
    let rig: HumanRig | null = null;
    let measure: HumanMeasure | null = null;
    let perUnit = 1;
    if (src.human && look.human !== false) {
      try {
        rig = new HumanRig(copy);
        measure = measureHuman(rig.bind);
        // Bind units per model unit: two of its joints measured both ways.
        copy.updateMatrixWorld(true);
        const skin = findSkin(copy);
        const a = measure.joints.head, b = measure.joints.ankleL;
        const ja = rig.bind[a], jb = rig.bind[b];
        const bindD = Math.hypot(ja.x - jb.x, ja.y - jb.y, ja.z - jb.z);
        if (skin) {
          const pa = new THREE.Vector3().setFromMatrixPosition(skin.skeleton.bones[a].matrixWorld);
          const pb = new THREE.Vector3().setFromMatrixPosition(skin.skeleton.bones[b].matrixWorld);
          const worldD = pa.distanceTo(pb);
          if (worldD > 1e-6) perUnit = bindD / worldD;
        }
      } catch { rig = null; measure = null; }
    }
    const live: Live = {
      id, key, pivot, meshes,
      mixer: this.clipsOf(src, look).clips.length ? new THREE.AnimationMixer(copy) : null,
      action: null, actionName: '',
      rig, measure, perUnit, out: [], out2: [], walked: 0, clock: Math.random() * 10, level: -1, seen: this.frameNo,
      parts: shapeLevels(src, shapeWeights(look)),
      shapeKey: JSON.stringify(shapeWeights(look)),
    };
    this.lives.set(id, live);
    return live;
  }

  // ============================================================
  // 🫀 Live bodies (ccbsLive/liveBody.ts): the builder's room for her insides, hidden, one a copy, LIVE_BODY_MOST at once
  // ============================================================
  private bodies = new Map<number, BodySlot>();
  /** The copies whose live body the game keeps (said each frame: `keepLiveBodies`), drawn or not. */
  private bodiesKept: Set<number> | null = null;
  /**
   * 🫀 The game says which copies' live bodies it keeps, each frame: any other is let go NOW (destroyed, the game
   * restarted, `self.liveBody = false`), and these are kept while they are off screen (opening one again takes seconds).
   */
  keepLiveBodies(ids: ReadonlySet<number>) {
    const kept = (this.bodiesKept ??= new Set());
    kept.clear();
    for (const id of ids) kept.add(id);
    for (const id of [...this.bodies.keys()]) if (!ids.has(id)) this.dropBody(id);
  }
  /** 🫀 How many live bodies are open or opening now. */
  liveBodiesNow() { return this.bodies.size; }
  /** Let a live body go now (one still opening is let go when it is in). */
  private dropBody(id: number) {
    const slot = this.bodies.get(id);
    if (!slot) return;
    slot.body?.dispose();
    this.bodies.delete(id);
  }
  /** ✋ Her hand to a kick (loaded with the first live body). */
  private kickTouchMod: typeof import('./ccbsLive/kickTouch') | null = null;
  private kickTouchLoading: Promise<unknown> | null = null;
  private liveBodyFor(item: LiveDraw, live: Live, dt: number) {
    let slot = this.bodies.get(item.id);
    if (!slot) {
      if (this.bodies.size >= LIVE_BODY_MOST) return;
      const made: BodySlot = { body: null, failed: '', seen: this.frameNo, stepped: -1, started: 0 };
      slot = made;
      this.bodies.set(item.id, made);
      void import('./ccbsLive/liveBody').then((m) => m.openLiveBody({ renderer: this.renderer, belly: item.look.belly ?? 100, pregnant: item.look.pregnant !== false, body: item.look.body }))
        .then((b) => { if (this.bodies.get(item.id) === made) made.body = b; else b.dispose(); })
        .catch((err: unknown) => { made.failed = (err as Error)?.message ?? String(err); });
    }
    slot.seen = this.frameNo;
    const b = slot.body;
    if (!b || slot.stepped === this.frameNo) return;
    slot.stepped = this.frameNo;
    b.setBelly(item.look.belly ?? 100);
    b.setPregnant(item.look.pregnant !== false);
    b.step(item.playing ? dt : 0);
    if (!live.kick) this.attachKicks(live);
    const k = live.kick!;
    for (let i = 0; i < b.kickAt.length; i++) { k.at.value[i].copy(b.kickAt[i]); k.dir.value[i].copy(b.kickDir[i]); }
    // a kick begins when its push leaves 0 (the game's "when her baby kicks"; the newest is the one she may reach for)
    const was = (live.kickWas ??= b.kickAt.map(() => 0));
    let fresh = -1;
    for (let i = 0; i < b.kickAt.length; i++) {
      const w = b.kickAt[i].w;
      if (!(was[i] > 0) && w > 0) { slot.started++; fresh = i; }
      was[i] = w;
    }
    this.touchFor(item, live, fresh >= 0 ? b.kickAt[fresh] : null, fresh >= 0 ? b.kickDir[fresh] : null, dt);
  }
  /** ✋ Her hand to a kick, and her look down at it: a person (its rig) with Hand to the kick on. */
  private touchFor(item: LiveDraw, live: Live, at: THREE.Vector4 | null, dir: THREE.Vector4 | null, dt: number) {
    if (!live.rig || !live.measure || !live.kick) return;
    const on = item.look.kickTouch !== false;
    if (!live.touch) {
      if (!on) return;
      if (!this.kickTouchMod) { this.kickTouchLoading ??= import('./ccbsLive/kickTouch').then((m) => { this.kickTouchMod = m; }); return; }
      live.touch = new this.kickTouchMod.KickTouch(live.measure, live.rig.bind, live.kick.rest.value);
    }
    // her belly measured on her skin AS IT IS DRAWN (the body: the skinned mesh with the most points; measured again when
    // its geometry is another -- her shapes baked in, or another detail level)
    let body: THREE.Mesh | null = null;
    for (const m of live.meshes) if ((m as THREE.SkinnedMesh).isSkinnedMesh && (!body || m.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = m;
    const g = (body as THREE.Mesh | null)?.geometry;
    live.touchBody = (body as THREE.SkinnedMesh | null) ?? undefined;
    if (g && live.touchShape !== g) {
      const a = g.attributes;
      if (a.skinIndex && a.skinWeight) live.touch.shape(a.position as THREE.BufferAttribute, a.skinIndex as THREE.BufferAttribute, a.skinWeight as THREE.BufferAttribute);
      live.touchShape = g;
    }
    const running = item.gait === 'run' || item.anim.toLowerCase() === 'run' || (item.gait !== 'walk' && item.pace > 1.6);
    const mood: KickMood = item.look.kickMood && item.look.kickMood !== 'auto' ? item.look.kickMood : running ? 'busy' : item.pace > 0.02 ? 'balanced' : 'relaxed';
    const kick = at && dir ? { at: new THREE.Vector3(at.x, at.y, at.z), out: new THREE.Vector3(dir.x, dir.y, dir.z).normalize() } : null;
    live.touch.step(item.playing ? dt : 0, kick, mood, on, !running);
  }
  /** Her skin's shader shows her baby's kicks (the builder's own smooth bump round each: softBody.ts), on her own copy. */
  // ============================================================
  // 👁 Its head, for a first-person camera (Galaxy Defenders' way: Game/src/heroine/fast/fastHeroine.ts `eyeView`,
  // `hideHeadPatch`): where its head bone is in the 3D room, and its head left out of the picture at its own eyes
  // ============================================================
  /**
   * 🦴 Where its head bone is now in the 3D room (Scene3D's X, Y up, Z), as posed this frame -- a person standing in a
   * 3D room (`at`); null for one that isn't (no human skeleton, or drawn into a cell).
   */
  headOf(id: number): THREE.Vector3 | null {
    const live = this.lives.get(id);
    const bone = live ? this.headBone(live) : null;
    if (!live || !bone || live.pivot.parent === this.scene || !live.pivot.visible) return null;
    bone.updateWorldMatrix(true, false);
    return new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  }
  /** Its skull's bone (a person's: the Character Builder's walk finds it by its place in the skeleton). */
  private headBone(live: Live): THREE.Bone | null {
    if (live.head !== undefined) return live.head;
    const skin = live.measure ? findSkin(live.pivot) : null;
    live.head = skin && live.measure ? skin.skeleton.bones[live.measure.joints.head] ?? null : null;
    return live.head;
  }
  /**
   * 🙈 ITS HEAD HIDDEN FROM ITS OWN CAMERA, NOT MOVED OR SHRUNK (GDM, Joshua 2026-11-20: "don't scale the head down or
   * anything, just hide it"): every point its head's bones carry over half of is left out of the picture by a few lines
   * in its skin's shader -- its neck, shoulders, belly and hands still drawn, so looking down shows them. Its hair
   * (a baked character's, on its head) is simply not drawn. This copy's own materials (as a live body's kicks have).
   */
  private headHidden(live: Live, on: boolean) {
    if (!on && !live.headHide) return;
    if (on && !live.headHide) {
      const bone = this.headBone(live), skin = bone ? findSkin(live.pivot) : null;
      const bones: number[] = [];
      bone?.traverse((b) => { const k = skin!.skeleton.bones.indexOf(b as THREE.Bone); if (k >= 0 && bones.length < HEAD_BONES) bones.push(k); });
      live.headHide = { uHideHead: { value: 0 }, uHeadBones: { value: Array.from({ length: HEAD_BONES }, (_, i) => bones[i] ?? -1) } };
    }
    const u = live.headHide!;
    u.uHideHead.value = on ? 1 : 0;
    // (each of its materials patched once -- again if something gave it a new one since: a live body's kicks do)
    if (on) for (const mesh of live.meshes) {
      const one = (mat: THREE.Material) => (HEAD_PATCHED.has(mat) ? mat : patchHead(mat, u));
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
    }
    for (const h of live.baked?.hair ?? []) h.visible = !on;
  }

  private attachKicks(live: Live) {
    const rest = new THREE.Matrix4();
    const kick: KickUniforms = {
      at: { value: Array.from({ length: KICK_COUNT }, () => new THREE.Vector4()) },
      dir: { value: Array.from({ length: KICK_COUNT }, () => new THREE.Vector4(0, 0, 1, 0.03)) },
      rest: { value: rest }, units: { value: new THREE.Matrix3() },
    };
    live.kick = kick;
    // HER MESH'S UNITS TO HER REST FRAME (metres, her soles on the floor, facing +z): the builder's `restOfMesh`, as GDM
    // works it out -- her skin's bind, carried by her first bone, in her mesh's place. Read on the model as loaded (its
    // bones at their bind, never posed), not on this copy, whose bones may be walking. (The body file keeps her points
    // in a squeezed space of its own, her feet at -0.89 and her head at 1: her skeleton is what puts her in metres.)
    const src = this.ready.get(live.key);
    let skin: THREE.SkinnedMesh | null = null;
    src?.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !skin) skin = m; });
    if (!src || !skin) return;
    const sk = skin as THREE.SkinnedMesh;
    src.root.updateMatrixWorld(true);
    const held = new THREE.Matrix4().copy(sk.bindMatrixInverse).multiply(sk.skeleton.bones[0].matrixWorld).multiply(sk.skeleton.boneInverses[0]).multiply(sk.bindMatrix);
    rest.copy(src.root.matrixWorld).invert().multiply(sk.matrixWorld).multiply(held);
    kick.units.value.setFromMatrix4(rest).invert();
    for (const mesh of live.meshes) {
      const one = (mat: THREE.Material) => patchKicks(mat.clone(), kick);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
    }
  }
  // ============================================================
  // 🧊 Baked characters (ccbsLive/bakeLook.ts): the builder's full body in a picture of her finished skin, her hair on it
  // ============================================================
  private pictures = new Map<string, { tex: THREE.Texture | null; failed: boolean }>();
  private hairs = new Map<string, { root: THREE.Object3D | null; failed: boolean }>();
  /** A project picture as a texture (glTF's way round), or null while it loads. Drawn no bigger than PICTURE_MOST a side. */
  private pictureNow(look: ModelLook, id: string, colour: boolean): THREE.Texture | null {
    let got = this.pictures.get(id);
    if (!got) {
      const made: { tex: THREE.Texture | null; failed: boolean } = { tex: null, failed: false };
      got = made;
      this.pictures.set(id, made);
      void this.getBytes(look, id).then(async (bytes) => {
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const k = Math.min(1, PICTURE_MOST / Math.max(bitmap.width, bitmap.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
        const g = c.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(bitmap, 0, 0, c.width, c.height);
        bitmap.close();
        const t = new THREE.Texture(c);
        t.flipY = false;   // (as a glTF file's: its first row is v = 0)
        t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 4;
        t.needsUpdate = true;
        made.tex = t;
      }).catch((err: unknown) => { made.failed = true; this.log(`a baked picture didn't load: ${(err as Error)?.message ?? err}`); });
    }
    return got.tex;
  }
  private bakedShapes = new Map<string, { shape: BakedShape | null; failed: boolean }>();
  /** A baked character's shape (a project asset: bakedShape.ts), read once, or null while it loads. */
  private shapeNow(look: ModelLook, id: string): BakedShape | null {
    let got = this.bakedShapes.get(id);
    if (!got) {
      const made: { shape: BakedShape | null; failed: boolean } = { shape: null, failed: false };
      got = made;
      this.bakedShapes.set(id, made);
      void this.getBytes(look, id).then(async (bytes) => { made.shape = unpackShape(await unzipShape(bytes)); })
        .catch((err: unknown) => { made.failed = true; this.log(`her baked shape didn't load: ${(err as Error)?.message ?? err}`); });
    }
    return got.shape;
  }
  /** A hair file (the builder's, or carried inside an exported game: `asset`), read once, or null while it loads. */
  private hairNow(look: ModelLook, url: string, asset?: string): THREE.Object3D | null {
    const key = asset ?? url;
    let got = this.hairs.get(key);
    if (!got) {
      const made: { root: THREE.Object3D | null; failed: boolean } = { root: null, failed: false };
      got = made;
      this.hairs.set(key, made);
      const bytes = asset ? this.getBytes(look, asset) : this.getBytes({ name: 'hair', url, elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [] } as ModelLook);
      void bytes.then(async (bytes) => {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const root = (await loader.parseAsync(bytes, '')).scene as THREE.Object3D;
        deinterleave(root);
        shrinkPictures(root);
        made.root = root;
      }).catch((err: unknown) => { made.failed = true; this.log(`her hair didn't load: ${(err as Error)?.message ?? err}`); });
    }
    return got.root;
  }
  /**
   * 🧊 A BAKED CHARACTER ON THIS COPY, each frame (cheap: it only acts when something changed): her skin's pictures on
   * the body (or its own, her Skin layer off), the body file's pieces she wears shown and the rest hidden, her hair on
   * her bones -- bound to the body's own skeleton, as the builder puts it on (recoveredClothes.ts) -- coloured and cut to
   * length by the builder's own hair material.
   */
  private bakedFor(item: LiveDraw, live: Live) {
    const bk = item.look.baked;
    const st = (live.baked ??= { body: null, own: null, shown: '', hair: [], hairKey: '', cloth: [], clothKey: '', dressedShown: false });
    if (!st.body) {
      for (const m of live.meshes) {
        const std = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh && std?.map && (!st.body || m.geometry.attributes.position.count > st.body.geometry.attributes.position.count)) st.body = m;
      }
    }
    const layers = bk?.layers ?? {};
    // her skin
    const albedo = bk && layers.skin !== false ? this.pictureNow(item.look, bk.albedo, true) : null;
    const surface = albedo && bk?.surface ? this.pictureNow(item.look, bk.surface, false) : null;
    const want = albedo ? `${bk!.albedo}|${surface ? bk!.surface : ''}` : 'own';
    if (st.body && st.shown !== want) {
      for (const m of Array.isArray(st.body.material) ? st.body.material : [st.body.material]) {
        const std = m as THREE.MeshStandardMaterial;
        st.own ??= { map: std.map, rough: std.roughnessMap, metal: std.metalnessMap, roughness: std.roughness, metalness: std.metalness };
        if (albedo) {
          const own = st.own.map;
          if (own) { albedo.wrapS = own.wrapS; albedo.wrapT = own.wrapT; albedo.channel = own.channel; }
          std.map = albedo;
          if (surface) { surface.channel = albedo.channel; std.roughnessMap = surface; std.metalnessMap = surface; std.roughness = 1; std.metalness = 1; }
        } else {
          std.map = st.own.map; std.roughnessMap = st.own.rough; std.metalnessMap = st.own.metal; std.roughness = st.own.roughness; std.metalness = st.own.metalness;
        }
        std.needsUpdate = true;
      }
      st.shown = want;
    }
    // the body file's pieces: worn ones shown (her Pieces layer), the rest hidden; a part the look hides stays hidden
    const hide = new Set(item.look.hide ?? []), worn = new Set(bk?.pieces ?? []), notWorn = new Set(bk?.notPieces ?? []);
    for (const m of live.meshes) {
      const names = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.name);
      if (names.some((n) => hide.has(n))) { m.visible = false; continue; }
      if (names.some((n) => notWorn.has(n))) m.visible = false;
      // (👙 drawn as the builder dresses her once those are in: the file's own hidden then)
      else if (names.some((n) => worn.has(n))) m.visible = layers.pieces !== false && !st.dressedShown;
    }
    // her hair
    const h = bk?.hair && layers.hair !== false ? bk.hair : null;
    const url = h ? new URL(h.file, builderSiteOf(item.look)).href : '';
    const key = h ? `${url}|${h.colour ?? ''}|${h.length}` : '';
    if (st.hairKey !== key) {
      for (const old of st.hair) { old.removeFromParent(); for (const m of Array.isArray(old.material) ? old.material : [old.material]) m.dispose(); }
      st.hair = [];
      st.hairKey = '';
      const root = h ? this.hairNow(item.look, url, h.asset) : null;
      const body = st.body as THREE.SkinnedMesh | null;
      if (!h) st.hairKey = key;
      else if (root && body?.isSkinnedMesh && body.parent) {
        root.traverse((n) => {
          const src = n as THREE.SkinnedMesh;
          if (!src.isSkinnedMesh) return;
          const mat = Array.isArray(src.material) ? src.material.map((x) => x.clone()) : src.material.clone();
          const hm = new THREE.SkinnedMesh(src.geometry, mat);
          hm.position.copy(body.position); hm.quaternion.copy(body.quaternion); hm.scale.copy(body.scale);
          hm.bindMode = body.bindMode;
          hm.bind(body.skeleton, body.bindMatrix);
          hm.frustumCulled = false;
          const at = hm.morphTargetDictionary?.[HAIR_LENGTH_MORPH];
          if (at !== undefined && hm.morphTargetInfluences) hm.morphTargetInfluences[at] = 1 - Math.max(0, Math.min(1, h.length));
          for (const x of Array.isArray(mat) ? mat : [mat]) { patchHairMaterial(x); setHairColour(x, h.colour); }
          body.parent!.add(hm);
          st.hair.push(hm);
        });
        st.hairKey = key;
      }
      // (still loading: tried again next frame)
    }
    // her cloth, frozen on her bones (her kicks move it as they move her belly)
    // (and 👙 her worn pieces as the builder dresses her, frozen the same way, in place of the file's own)
    const dressed = layers.pieces !== false ? bk?.dressed ?? [] : [];
    const pieces = [...(bk?.cloth && layers.cloth !== false ? bk.cloth : []), ...dressed];
    const ckey = pieces.map((c) => c.mesh).join(',') + (pieces.length && live.kick ? '|kick' : '');
    if (st.clothKey !== ckey) {
      for (const old of st.cloth) { old.removeFromParent(); for (const m of Array.isArray(old.material) ? old.material : [old.material]) m.dispose(); }
      st.cloth = [];
      st.dressedShown = false;
      const body = st.body as THREE.SkinnedMesh | null;
      const parts = pieces.map((c) => ({ geo: this.clothNow(item.look, c.mesh), map: this.pictureNow(item.look, c.albedo, true), surface: this.pictureNow(item.look, c.surface, false) }));
      if (!pieces.length) st.clothKey = ckey;
      else if (body?.isSkinnedMesh && body.parent && parts.every((p) => p.geo && p.map && p.surface)) {
        for (const p of parts) {
          const mat = frozenClothMaterial(p.map!, p.surface!);
          if (live.kick) patchKicks(mat, live.kick);
          const cm = new THREE.SkinnedMesh(p.geo!, mat);
          cm.position.copy(body.position); cm.quaternion.copy(body.quaternion); cm.scale.copy(body.scale);
          cm.bindMode = body.bindMode;
          cm.bind(body.skeleton, body.bindMatrix);
          cm.frustumCulled = false;
          body.parent.add(cm);
          st.cloth.push(cm);
        }
        st.clothKey = ckey;
        st.dressedShown = dressed.length > 0;
      }
      // (still loading: tried again next frame)
    }
  }

  private clothGeos = new Map<string, { geo: THREE.BufferGeometry | null; failed: boolean }>();
  /** A frozen cloth's mesh (a project asset: frozenCloth.ts), read once, or null while it loads. */
  private clothNow(look: ModelLook, id: string): THREE.BufferGeometry | null {
    let got = this.clothGeos.get(id);
    if (!got) {
      const made: { geo: THREE.BufferGeometry | null; failed: boolean } = { geo: null, failed: false };
      got = made;
      this.clothGeos.set(id, made);
      void this.getBytes(look, id).then(async (bytes) => {
        const c = unpackCloth(await unzipShape(bytes));
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(c.normals, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(c.skinIndex, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(c.skinWeight, 4));
        g.setIndex(new THREE.BufferAttribute(c.index, 1));
        made.geo = g;
      }).catch((err: unknown) => { made.failed = true; this.log(`her frozen cloth didn't load: ${(err as Error)?.message ?? err}`); });
    }
    return got.geo;
  }

  /**
   * 🧊 BAKE A CHARACTER BUILDER CHARACTER (ccbsLive/bakeLook.ts): the builder's room opened out of sight with this
   * drawer's graphics, she is dressed, her skin baked into pictures, the room let go. `lightSkin`: the phone's light
   * skin (less memory; its triangles cover the same texture layout).
   */
  async bakeCharacter(o: { book: unknown; name: string; outfit?: string; belly?: number; bust?: number; lightSkin?: boolean; settle?: number; onProgress?: (stage: string) => void }) {
    const m = await import('./ccbsLive/bakeLook');
    return m.bakeCharacter({ renderer: this.renderer, book: o.book as never, name: o.name, outfit: o.outfit, belly: o.belly, bust: o.bust, lightSkin: o.lightSkin, settle: o.settle, onProgress: o.onProgress });
  }

  /** 🫀 A copy's live body: 'off', 'opening', 'busy' (two are running already), 'ready', or why it couldn't open; and its kicks now. */
  liveBodyState(id: number): { state: string; kicks: number; hands: number; looking: boolean } {
    const slot = this.bodies.get(id), live = this.lives.get(id);
    const hands = live?.touch?.touching ?? 0, looking = live?.touch?.looking ?? false;
    if (!slot) return { state: this.bodies.size >= LIVE_BODY_MOST ? 'busy' : 'off', kicks: 0, hands, looking };
    if (slot.failed) return { state: `failed: ${slot.failed}`, kicks: 0, hands, looking };
    return slot.body ? { state: 'ready', kicks: slot.body.kicking(), hands, looking } : { state: 'opening', kicks: 0, hands, looking };
  }
  /** 🫀 How many of her baby's kicks began since the game last asked (its "when her baby kicks"). */
  takeKicks(id: number): number {
    const slot = this.bodies.get(id);
    if (!slot) return 0;
    const n = slot.started;
    slot.started = 0;
    return n;
  }

  private drop(live: Live) {
    for (const h of [...(live.baked?.hair ?? []), ...(live.baked?.cloth ?? [])]) for (const m of Array.isArray(h.material) ? h.material : [h.material]) m.dispose();
    live.pivot.removeFromParent();   // (the atlas's scene, or a 3D room's)
    live.mixer?.stopAllAction();
    live.rig?.dispose();
    this.lives.delete(live.id);
  }

  /** Face its direction and play its animation (a clip, or the people walk). */
  /** Pose it, then its parts' idle motion over that pose (taken off again before the next). */
  private pose(live: Live, src: Source, item: LiveDraw, dt: number) {
    if (live.mover) live.mover.undo();
    this.poseOnly(live, src, item, dt);
    this.poseOver(live, src, item, dt);
    // 🐜 a bug: its legs, antennae, jaws… (over a model with no clip playing)
    const bm = item.look.bug;
    if (bm?.on && !live.action) {
      const want = bm.legs ?? 0;
      if (live.bug === undefined || live.bugLegs !== want) {
        const a = this.anatomyOf(src, want);
        live.bug = a ? new BugMover(live.pivot.children[0], a) : false;
        live.bugLegs = want;
      }
      // (how far it moved this frame in model units: box-heights × the box's height in model units)
      // (standing in a 3D room as itself, its box is exactly the model's height: one box-height is src.height)
      const moved = item.playing ? dt * item.rate * item.pace * (item.at ? src.height : 2 * this.halfView(src, item.look, item.pxW / Math.max(1, item.pxH))) : 0;
      // (its swing: its slider × its stride × running's longer swing; standing, its steps at its animation speed)
      const swing = (bm.stride ?? 1) * (item.look.strideScale ?? 1) * (item.gait === 'run' ? BUG_GAIT.runSwing : 1);
      if (live.bug) live.bug.apply({ ...bm, stride: swing, cadence: (bm.cadence ?? 1) * (item.look.stepSpeed ?? 1) }, { pace: item.playing ? item.pace : 0, moved, jaws: item.bug?.jaws ?? 0, feeding: item.bug?.feeding ?? false, biteAt: item.bug?.biteAt ?? -1e9, bites: item.bug?.bites ?? 0, now: item.bug?.now ?? live.clock }, item.playing ? dt * item.rate : 0);
    }
    if (movesParts(item.look.idle)) {
      if (live.mover === undefined) {
        const skin = mainSkin(live.pivot);
        try { live.mover = skin ? new PartMover(skin) : false; } catch { live.mover = false; }
      }
      if (live.mover) live.mover.apply(item.look.idle, item.time ?? performance.now() / 1000, item.idleW ?? 1);
    }
  }

  private poseOnly(live: Live, src: Source, item: LiveDraw, dt: number) {
    // (turned toward the camera, whichever way it faces: its front swung toward the viewer)
    const toCam = (item.look.toCamera ?? 0) * (Math.cos((item.dir * Math.PI) / 180) >= 0 ? -1 : 1);
    live.pivot.rotation.y = ((90 + item.dir + item.look.yaw + toCam) * Math.PI) / 180;
    const step = item.playing ? dt * item.rate : 0;
    live.clock += step;
    // (🧍 a pose held plays in front of its animation)
    const want = (item.pose || item.anim).toLowerCase();
    const copy = live.pivot.children[0];
    // 🧍 a person holding one of the Pose Builder's poses (or playing its clip from when it was asked for) -- unless
    // the model has a clip of its own, or the animator's, by that very name
    if (item.pose && live.rig && live.measure && !this.clipsOf(src, item.look).names.some((n) => n.toLowerCase() === want)) {
      if (live.person === undefined) {
        live.person = personRigFrom(live.rig.bind, { measure: live.measure, unitsPerMetre: unitsPerMetreOf(live.rig.bindScale, live.measure), perUnit: live.perUnit });
      }
      if (live.poseHeld !== item.pose) { live.poseHeld = item.pose; live.poseFrom = live.clock; live.poseDone = false; }
      const shown = live.person ? peopleTurns(live.person, this.people, item.pose, live.clock - (live.poseFrom ?? live.clock), live.out) : null;
      if (shown) {
        if (live.action) { live.action.stop(); live.action = null; live.actionName = ''; }
        live.rig.apply(shown.turns);
        const sh = restShift(live.person!, shown.turns, shown.spec, (live.shift ??= [0, 0, 0]));
        copy.position.set(src.offset.x + sh[0] / live.perUnit, src.offset.y + sh[1] / live.perUnit, src.offset.z + sh[2] / live.perUnit);
        live.placed = true;
        // (a clip played once: its end said once)
        if (shown.ended && shown.clip && !live.poseDone) { live.poseDone = true; live.ended = item.pose; }
        return;
      }
      if (live.poseSaid !== item.pose) { live.poseSaid = item.pose; this.log(`🧍 "${item.pose}" isn't a pose or clip of this game's: it carries on as it was`); }
    } else live.poseHeld = undefined;
    if (live.placed) { copy.position.copy(src.offset); live.placed = false; }
    const moving = item.pace > 0.02;
    // 👣 how far it moved this frame, in model units (box-heights × the box's height in model units); its stride ×
    // (standing in a 3D room as itself, its box is exactly the model's height: one box-height is src.height)
    const moved = item.playing ? dt * item.rate * item.pace * (item.at ? src.height : 2 * this.halfView(src, item.look, item.pxW / Math.max(1, item.pxH))) : 0;
    const strideX = Math.max(0.1, item.look.strideScale ?? 1), animX = Math.max(0.05, item.look.stepSpeed ?? 1);

    // 1) The model's own animations, if one matches.
    const own = this.clipsOf(src, item.look), names = own.names;
    // (🦖 built-in moves given to a model that had no clips of its own: its player made now)
    if (!live.mixer && own.clips.length) live.mixer = new THREE.AnimationMixer(live.pivot.children[0]);
    if (live.mixer) {
      const lower = names.map((n) => n.toLowerCase());
      let i = want ? lower.findIndex((n) => n === want) : -1;
      if (i < 0 && want) i = lower.findIndex((n) => n.includes(want));
      if (i < 0 && !want) {
        // automatic: walk/run when moving, idle/stand when still
        i = moving ? lower.findIndex((n) => /walk|run|move|swim/.test(n)) : lower.findIndex((n) => /idle|stand|breath/.test(n));
        if (i < 0 && !live.rig) i = moving ? 0 : -1;
      }
      if (i >= 0 && !(live.rig && /^(walk|run|stand)$/.test(want) && !lower.includes(want))) {
        const clip = own.clips[i];
        if (live.actionName !== names[i]) {
          const next = live.mixer.clipAction(clip);
          // (a one-shot -- 🦖 a Dilo's Menace or Lunge -- plays once and holds its last pose)
          if ((clip.userData as { once?: boolean } | undefined)?.once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
          next.reset().play();
          if (live.action && live.action !== next) live.action.crossFadeTo(next, 0.2, false);
          live.action = next;
          live.actionName = names[i];
          // (its markers counted from where this clip starts, not where the last one was)
          live.clipWas = undefined;
        }
        // 👣 a walk / run clip: moving, it steps by the ground covered (one loop a measured stride: its feet stay put);
        // on the spot, at its animation speed
        if (/walk|run|move/i.test(names[i])) {
          const cs = this.clipStrideOf(src, clip);
          live.mixer.update(moving && cs > 0 ? (moved / (cs * strideX)) * clip.duration : step * animX);
        } else live.mixer.update(step);
        this.clipMoments(live, clip);
        return;
      }
      if (live.action) { live.action.stop(); live.action = null; live.actionName = ''; }
    }

    // 2) A person with no matching clip: the Character Builder's own stand, with GALAXY DEFENDERS' WALK AND RUN over it
    //    (body/strideShape.ts, Joshua 2026-12-03: "the same body system GDM uses"): its stride and its arms by its speed
    //    -- 1.18 m a stride walking to 3.1 sprinting, each foot down 56% of a stride to 23.5% (the rest in the air),
    //    its arms near straight walking and pumping from a jog, each arm wandering its own way.
    if (live.rig && live.measure) {
      const g = live.gait ??= { speed: 0, running: false, phase: 0, shape: shapeAt(0, 0, {} as StrideShape), arms: new ArmVariety(), upm: unitsPerMetreOf(live.rig.bindScale, live.measure) };
      // its speed, metres a second, from the ground it covered (bind units over bind units a metre); "Walk…" / "Run…"
      // asked for on the spot: a walk's or a run's (it steps on the spot at that pace)
      const onSpot = !moving && (want === 'walk' || want === 'run');
      const covered = !item.playing || !(dt > 0) ? g.speed : onSpot ? (want === 'run' ? 4.18 : 1.1) * animX : (moved * live.perUnit) / g.upm / (dt * item.rate || 1);
      g.speed += (covered - g.speed) * (1 - Math.exp(-step / 0.08));
      // (running from 1.9 m/s, back to a walk under 1.6: GDM's)
      if (g.running ? g.speed < 1.6 : g.speed > 1.9) g.running = !g.running;
      const stance: HumanStance = want === 'run' ? 'run' : want === 'walk' ? 'walk' : want === 'stand' || want === 'idle' ? 'stand' : moving ? (item.gait ?? (g.running ? 'run' : 'walk')) : 'stand';
      // her belly (a big one walks shorter and wider)
      const carry = Math.max(0, Math.min(2, Number(item.look.belly) || 0)) / 100;
      if (stance !== 'stand') {
        shapeAt(g.speed, carry, g.shape);
        g.arms.step(step);
        // 👣 steps by the ground covered: its place in its stride moves on by it, over the stride its legs take at this
        // speed (× its stride slider), so its feet stay where they land
        const stride = strideMetres(g.shape, live.measure, g.upm) * strideX;
        const metres = onSpot ? g.speed * step : (moved * live.perUnit) / g.upm;
        g.phase = (((g.phase + metres / Math.max(1e-6, stride)) % 1) + 1) % 1;
      }
      const phase = g.phase;
      let turns = poseHuman(live.measure, live.rig.bind, { stance, phase, seconds: live.clock, lean: 0 }, live.out);
      if (stance !== 'stand') {
        writeLegs(live.out, live.measure, live.rig.bind, phase, g.shape, carry, g.upm);
        writeArms(live.out, live.measure, live.rig.bind, phase, g.shape, g.arms);
        turns = weighWalk(live.measure, turns, walkWeight(phase, stance), live.out2);
      }
      // ✋ her hand on her belly where her baby kicked, her head down to it (her live body's)
      if (live.touch) turns = live.touch.pose(turns);
      live.rig.apply(turns);
      // ✋ her hand's skin measured against her belly's as she is drawn now: kept a few millimetres off it (kickTouch.ts)
      if (live.touch?.touching && live.touchBody && live.touchBody.geometry === live.touchShape) {
        live.pivot.updateMatrixWorld(true);
        live.touch.fit(live.touchBody);
      }
      return;
    }
    // 3) Neither: it stays as it was made (still models, props).
    live.mixer?.update(0);
  }

  /** 👣 How far one loop of a clip carries it, by its feet (model units; once a clip). An in-place walk's feet slide back
   *  under it by its stride each loop: the longest any of its lowest bones travels across the ground, from the body's own
   *  middle (a clip that moves the whole body along has that taken off). */
  private clipStrideOf(src: Source, clip: THREE.AnimationClip): number {
    src.clipStride ??= new Map();
    const had = src.clipStride.get(clip);
    if (had !== undefined) return had;
    let stride = 0;
    try {
      const copy = cloneSkinned(src.root);
      const bones: THREE.Bone[] = [];
      copy.traverse((n) => { if ((n as THREE.Bone).isBone) bones.push(n as THREE.Bone); });
      if (bones.length) {
        copy.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(copy.matrixWorld).invert();
        const scale = copy.getWorldScale(new THREE.Vector3()).x;
        const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv);
        // its feet: the lowest bones with nothing under them, standing
        const tips = bones.filter((b) => !b.children.some((c) => (c as THREE.Bone).isBone)).sort((a, b) => at(a).y - at(b).y).slice(0, 8);
        const top = bones.find((b) => !(b.parent as THREE.Bone)?.isBone) ?? bones[0];
        const mixer = new THREE.AnimationMixer(copy);
        mixer.clipAction(clip).play();
        const N = 32, lo = tips.map(() => [Infinity, Infinity]), hi = tips.map(() => [-Infinity, -Infinity]);
        for (let k = 0; k < N; k++) {
          mixer.setTime((clip.duration * k) / N);
          copy.updateMatrixWorld(true);
          const mid = at(top);
          tips.forEach((t, j) => {
            const p = at(t).sub(mid);
            lo[j][0] = Math.min(lo[j][0], p.x); lo[j][1] = Math.min(lo[j][1], p.z);
            hi[j][0] = Math.max(hi[j][0], p.x); hi[j][1] = Math.max(hi[j][1], p.z);
          });
        }
        mixer.stopAllAction();
        for (let j = 0; j < tips.length; j++) stride = Math.max(stride, Math.hypot(hi[j][0] - lo[j][0], hi[j][1] - lo[j][1]));
        stride *= scale;
      }
    } catch { stride = 0; }
    src.clipStride.set(clip, stride);
    return stride;
  }

  /** 👣 Its gait by its own legs: one step cycle's length (model units, before its Stride ×) and its natural cycles a
   *  second (before its Animation speed ×), walking or running; null when it has no legs we can read. */
  private gaitOf(src: Source, look: ModelLook, run: boolean): { stride: number; hz: number; kind: 'bug' | 'clip' | 'person' } | null {
    if (look.bug?.on) {
      const a = this.anatomyOf(src, look.bug.legs ?? 0);
      if (a) {
        const stride = bugStride(a.legs, (look.bug.stride ?? 1) * (run ? BUG_GAIT.runSwing : 1));
        if (stride > 0) return { stride, hz: run ? BUG_GAIT.runHz : BUG_GAIT.walkHz, kind: 'bug' };
      }
    }
    const own = this.clipsOf(src, look);
    const lower = own.names.map((n) => n.toLowerCase());
    let i = run ? lower.findIndex((n) => /run/.test(n)) : -1;
    const ranClip = i >= 0;
    if (i < 0) i = lower.findIndex((n) => /walk|move/.test(n));
    if (i < 0 && run) i = lower.findIndex((n) => /run/.test(n));
    if (i >= 0) {
      const stride = this.clipStrideOf(src, own.clips[i]);
      // (running on a walk clip: the same steps 60% quicker -- GAME TUNING)
      if (stride > 0) return { stride, hz: (1 / Math.max(0.05, own.clips[i].duration)) * (run && !ranClip ? 1.6 : 1), kind: 'clip' };
    }
    if (src.humanStride) return { stride: run ? src.humanStride.run : src.humanStride.walk, hz: run ? 1.4 : 0.9, kind: 'person' };
    return null;
  }

  /** 👣 How fast it walks (or runs) by its own legs, in pixels a second, in a box w × h: its stride × its steps a second,
   *  both × their sliders. Null until its model is read, or when it has no legs to go by. */
  walkSpeed(look: ModelLook, boxW: number, boxH: number, run = false): number | null {
    const g = this.gaitInfo(look, boxW, boxH);
    return g ? (run ? g.run.speed : g.walk.speed) : null;
  }
  /** 👣 Its gait in pixels for a box w × h (for the editor's card and the game): stride, steps a second, speed. */
  gaitInfo(look: ModelLook, boxW: number, boxH: number): { kind: 'bug' | 'clip' | 'person'; walk: { stride: number; hz: number; speed: number }; run: { stride: number; hz: number; speed: number } } | null {
    const src = this.ready.get(modelKey(look));
    if (!src) return null;
    const pxPerUnit = boxH / (2 * this.halfView(src, look, boxW / Math.max(1, boxH)));
    const one = (run: boolean) => {
      const g = this.gaitOf(src, look, run);
      if (!g) return null;
      const stride = g.stride * Math.max(0.1, look.strideScale ?? 1) * pxPerUnit, hz = g.hz * Math.max(0.05, look.stepSpeed ?? 1);
      return { kind: g.kind, stride, hz, speed: stride * hz };
    };
    const w = one(false), r = one(true);
    return w && r ? { kind: w.kind, walk: w, run: r } : null;
  }

  /** 🐜 A model's skeleton read as a bug's (once a model and leg count). */
  private anatomyOf(src: Source, legs: number): BugAnatomy | null {
    src.anatomy ??= new Map();
    if (!src.anatomy.has(legs)) {
      let a: BugAnatomy | null = null;
      try { a = findAnatomy(src.root, legs as 0 | 4 | 6 | 8); } catch { a = null; }
      src.anatomy.set(legs, a);
    }
    return src.anatomy.get(legs) ?? null;
  }
  /** 🐜 What a model's skeleton has, as a bug (for the editor): null until it's loaded. */
  bugAnatomy(look: ModelLook): BugAnatomy | null | undefined {
    const src = this.ready.get(modelKey(look));
    if (!src) return undefined;
    return this.anatomyOf(src, look.bug?.legs ?? 0);
  }

  /** Half the camera's view height, in model units, for a cell of this width ÷ height. */
  private halfView(src: Source, look: ModelLook, aspect: number) {
    const e = (look.elevation * Math.PI) / 180;
    const tall = src.height * Math.cos(e) + 2 * src.sideRadius * Math.sin(e);
    const wide = 2 * src.sideRadius;
    return (Math.max(tall / 2, wide / 2 / aspect) * 1.08) / Math.max(0.1, look.zoom);
  }

  /** Pick its lighter copy for its size on screen. Returns the triangles drawn. */
  private setDetail(live: Live, src: Source, look: ModelLook, hPx: number) {
    let level = 0;
    if (look.detail === 'auto') {
      const target = Math.max(AUTO_TRIS_LEAST, AUTO_TRIS_PER_PX2 * hPx * hPx * (this.lighter ? 0.5 : 1));
      for (let l = DETAIL_LEVELS.length - 1; l >= 0; l--) {
        if ((src.triangles * DETAIL_LEVELS[l]) / 100 >= target) { level = l; break; }
      }
    } else {
      const want = Math.max(1, Math.min(100, Number(look.detail) || 100));
      level = DETAIL_LEVELS.findIndex((d) => d <= want);
      if (level < 0) level = DETAIL_LEVELS.length - 1;
    }
    let tris = 0;
    if (level !== live.level) {
      live.meshes.forEach((m, i) => {
        const g = live.parts[i]?.levels[level] ?? live.parts[i]?.levels[0];
        if (g) m.geometry = g;
      });
      live.level = level;
    }
    for (const m of live.meshes) if (m.visible) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    return tris;
  }

  /** Point the camera so the model fits a w × h cell (like the sprite importer's studio). */
  private aim(src: Source, item: LiveDraw, w: number, h: number) {
    const look = item.look;
    const e = (look.elevation * Math.PI) / 180;
    const halfV = this.halfView(src, look, item.pxW / Math.max(1, item.pxH));
    const c = this.camera;
    Object.assign(c, frustum(halfV, item, w, h));
    const radius = Math.hypot(src.height, src.sideRadius * 2);
    const dist = radius * 10;
    const cy = src.height * (look.focus ?? 0.5);
    c.position.set(0, cy + Math.sin(e) * dist, Math.cos(e) * dist);
    if (look.elevation >= 89) c.up.set(0, 0, -1); else c.up.set(0, 1, 0);
    c.lookAt(0, cy, 0);
    c.near = 0.01;
    c.far = dist * 3;
    c.updateProjectionMatrix();
    this.hemi.intensity = 1.4 * (look.light ?? 1);
    this.sun.intensity = 1.8 * (look.light ?? 1);
    // Light from upper-left-front of the CAMERA, like classic sprites.
    this.sun.position.set(-2 * radius, c.position.y + 4 * radius, c.position.z + 3 * radius);
  }
}

// ============================================================
// Helpers
// ============================================================

/** Its cell's size in pixels: its box, and the room round it (padX each side, padB under it). */
export function cellSize(item: LiveDraw): [number, number] {
  return [item.pxW + 2 * (item.padX ?? 0) * item.pxH, item.pxH * (1 + (item.padB ?? 0))];
}

/** Shelf packing: rows of cells, tallest first. Returns spots in the input's order (shorter if it didn't fit). */
function pack(cells: { w: number; h: number }[], size: number): { x: number; y: number }[] {
  const order = cells.map((c, i) => ({ ...c, i })).sort((a, b) => b.h - a.h);
  const out: { x: number; y: number }[] = new Array(cells.length);
  let x = 0, y = 0, rowH = 0, placed = 0;
  for (const c of order) {
    if (c.w > size || c.h > size) return [];
    if (x + c.w > size) { x = 0; y += rowH + 1; rowH = 0; }
    if (y + c.h > size) return out.filter(Boolean).length === cells.length ? out : [];
    out[c.i] = { x, y };
    x += c.w + 1;
    rowH = Math.max(rowH, c.h);
    placed++;
  }
  return placed === cells.length ? out : [];
}

/** A lighter copy of a part: only the points its triangles use, renumbered (bones and textures still fit). */
function compact(g: THREE.BufferGeometry, index: Uint32Array): THREE.BufferGeometry {
  const remap = new Int32Array(g.attributes.position.count).fill(-1);
  const order: number[] = [];
  const tri = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (remap[v] < 0) { remap[v] = order.length; order.push(v); }
    tri[i] = remap[v];
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const Arr = a.array.constructor as new (n: number) => THREE.TypedArray;
    const n = a.itemSize;
    const arr = new Arr(order.length * n);
    for (let j = 0; j < order.length; j++) for (let c = 0; c < n; c++) arr[j * n + c] = a.array[order[j] * n + c];
    out.setAttribute(name, new THREE.BufferAttribute(arr, n, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(order.length > 65535 ? tri : new Uint16Array(tri), 1));
  out.userData.order = Uint32Array.from(order); // (which of the model's points each of its points is: shapeLevels)
  return out;
}

function findSkin(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let best: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!best || m.skeleton.bones.length > best.skeleton.bones.length)) best = m;
  });
  return best;
}

/** Clean animation names: "Armature|Walk" -> "Walk" (same as the sprite importer). */
export function niceClipNames(clips: THREE.AnimationClip[]) {
  const used = new Set<string>(['still']);
  return clips.map((c, i) => {
    const base = (c.name.split('|').pop() || `anim${i + 1}`).trim().replace(/\s+/g, '_') || `anim${i + 1}`;
    let name = base;
    let n = 2;
    while (used.has(name)) name = `${base}${n++}`;
    used.add(name);
    return name;
  });
}

/** Textures over PICTURE_MOST are drawn down once (from Anthill Airways' crowd). */
function shrinkPictures(root: THREE.Object3D) {
  const done = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) {
        const t = v as THREE.Texture;
        if (!t?.isTexture || done.has(t)) continue;
        done.add(t);
        const img = t.image as { width?: number; height?: number; close?: () => void } | undefined;
        if (!img?.width || !img.height || Math.max(img.width, img.height) <= PICTURE_MOST) continue;
        const k = PICTURE_MOST / Math.max(img.width, img.height);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext('2d');
        if (!g) continue;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img as CanvasImageSource, 0, 0, c.width, c.height);
        img.close?.();
        t.image = c;
        t.needsUpdate = true;
      }
    }
  });
}

/** Unpack interleaved attributes (the male base model stores them packed) — from Anthill Airways' crowd. */
function deinterleave(root: THREE.Object3D) {
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    const fix = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      if (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return a;
      const ia = a as THREE.InterleavedBufferAttribute;
      const Arr = ia.data.array.constructor as new (n: number) => THREE.TypedArray;
      const out = new Arr(ia.count * ia.itemSize);
      const src = ia.data.array, stride = ia.data.stride, off = ia.offset;
      for (let i = 0; i < ia.count; i++) for (let c = 0; c < ia.itemSize; c++) out[i * ia.itemSize + c] = src[i * stride + off + c];
      return new THREE.BufferAttribute(out, ia.itemSize, ia.normalized);
    };
    for (const name of Object.keys(g.attributes)) g.setAttribute(name, fix(g.attributes[name]) as THREE.BufferAttribute);
    const morphs = g.morphAttributes as Record<string, (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[]>;
    for (const kind of Object.keys(morphs)) morphs[kind] = morphs[kind].map((m) => fix(m) as THREE.BufferAttribute);
  });
}


// ============================================================
// Shapes (morph targets), baked once per look
// ============================================================

/** How many kicks a live body shows at once (the builder's KICKS). */
const KICK_COUNT = 3;
/**
 * 🫀 A material that shows a live body's kicks: after its shapes and before its bones, each point moved out by the
 * builder's own smooth bump round each kick (softBody.ts), worked in her rest frame (metres) and turned back to her
 * mesh's units. (GDM's skinBreath.ts, the kicks' part.)
 */
/**
 * 🧊 A frozen cloth's material: its baked colour, its shine (green roughness, blue metalness) and, in that picture's red,
 * where the cloth is -- its cut edges and what another cloth hid, drawn on a smooth line (below a half: not there). Both
 * sides drawn (a sleeve or a hem seen from inside).
 */
function frozenClothMaterial(map: THREE.Texture, surface: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, side: THREE.DoubleSide, alphaTest: 0.5 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a = texture2D( roughnessMap, vRoughnessMapUv ).r;\n#include <alphatest_fragment>');
  };
  mat.customProgramCacheKey = () => 'pf-frozen-cloth-v1';
  return mat;
}

function patchKicks(material: THREE.Material, kick: KickUniforms): THREE.Material {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.uniforms.pfKickAt = kick.at;
    shader.uniforms.pfKickDir = kick.dir;
    shader.uniforms.pfKickRest = kick.rest;
    shader.uniforms.pfKickUnits = kick.units;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec4 pfKickAt[${KICK_COUNT}];\nuniform vec4 pfKickDir[${KICK_COUNT}];\nuniform mat4 pfKickRest;\nuniform mat3 pfKickUnits;`)
      .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
{
  vec3 pfRestPoint = (pfKickRest * vec4(transformed, 1.0)).xyz;
  vec3 pfMove = vec3(0.0);
  for (int k = 0; k < ${KICK_COUNT}; k++) {
    if (pfKickAt[k].w <= 0.0) continue;
    vec3 kd = pfRestPoint - pfKickAt[k].xyz;
    pfMove += pfKickDir[k].xyz * (pfKickAt[k].w * exp(-dot(kd, kd) / (pfKickDir[k].w * pfKickDir[k].w)));
  }
  transformed += pfKickUnits * pfMove;
}`);
  };
  material.customProgramCacheKey = function () { return `${key.call(this)}|pf-kick`; };
  material.needsUpdate = true;
  return material;
}

/**
 * Every shape weight a look asks for: its own shape keys, then the Character Builder body's belly, bust and body
 * controls by the BUILDER'S OWN RULES (src/ccbsBody.ts, from PocketForge's copy of its code: its belly curve, its bust,
 * its upper belly, navel and resting tilt, its body shape fields) -- so a number here is what it is in the builder.
 * (Before v2.3.7 its belly and bust were PocketForge's own copy of the rules: a straight crossfade between the belly
 * keys, no upper belly, navel or tilt.)
 */
export function shapeWeights(look: ModelLook): Record<string, number> {
  const out: Record<string, number> = { ...(look.shapes ?? {}) };
  if (look.belly != null || look.bust != null || (look.body && Object.keys(look.body).length)) {
    Object.assign(out, bodyWeights(look.belly ?? 100, look.bust ?? 0, look.body));
  }
  return out;
}

/** The parts with these shapes baked in (worked out once per set of weights; the lighter copies too). */
/** How many baked sets of shapes a model keeps (GAME TUNING). */
const SHAPED_KEPT = 6;

/** 🩹 The builder's crease fix, one for the page (its worker made the first time her body is baked). */
let creaseFixer: CreaseFix | null = null;
const creaseFix = () => (creaseFixer ??= new CreaseFix());
/** The crease fix's last answer (for a probe). */
export const creaseFixLast = () => creaseFixer?.last ?? null;

/** Which part of a model is a Character Builder body's skin: her breast and belly shape keys, the biggest such (-1 none). */
function creasePartOf(src: Source): number {
  if (src.creasePart !== undefined) return src.creasePart;
  let best = -1;
  src.parts.forEach((p, i) => {
    const d = p.morph?.dict;
    if (!d || d.breast100 === undefined || d.belly200 === undefined) return;
    if (best < 0 || p.morph!.basePos.count > src.parts[best].morph!.basePos.count) best = i;
  });
  return (src.creasePart = best);
}
/** Her rest shape and triangles for the crease fix, read once (null: not a skin it can work on). */
function creaseBodyOf(part: PartLevels): CreaseBody | null {
  if (part.crease !== undefined) return part.crease;
  const m = part.morph, g = part.levels[0];
  if (!m || !m.baseNrm || !g?.index) return (part.crease = null);
  const n = m.basePos.count, base = new Float32Array(3 * n), baseNormal = new Float32Array(3 * n);
  for (let v = 0; v < n; v++) {
    base[3 * v] = m.basePos.getX(v); base[3 * v + 1] = m.basePos.getY(v); base[3 * v + 2] = m.basePos.getZ(v);
    baseNormal[3 * v] = m.baseNrm.getX(v); baseNormal[3 * v + 1] = m.baseNrm.getY(v); baseNormal[3 * v + 2] = m.baseNrm.getZ(v);
  }
  return (part.crease = { base, baseNormal, index: Uint32Array.from(g.index.array as ArrayLike<number>) });
}

/** Everything an object holds on the graphics chip given back: its meshes' points, materials and their pictures. */
function disposeDeep(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (!mat) continue;
      for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
      mat.dispose();
    }
  });
}

/** 🧹 A loaded model file let go: its points (every detail level, every set of shapes baked in), its materials and
 *  their pictures, given back to the graphics chip now. */
function disposeSource(src: Source) {
  for (const p of src.parts) for (const g of p.levels) g?.dispose();
  for (const set of src.shaped.values()) for (const p of set) for (const g of p.levels) g?.dispose();
  src.shaped.clear();
  disposeDeep(src.root);
}

function shapeLevels(src: Source, weights: Record<string, number>, baked: { id: string; shape: BakedShape } | null = null): PartLevels[] {
  const used = Object.entries(weights).filter(([n, w]) => Math.abs(w) > 1e-4 && src.shapeNames.includes(n)).sort();
  if (!used.length && !baked) return src.parts;
  const key = JSON.stringify(used) + (baked ? `|${baked.id}` : '');
  const have = src.shaped.get(key);
  if (have) return have;
  const made = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  // 🩹 her skin's crease, smoothed as the builder smooths it once the bake is drawn (creaseFix.ts)
  const skin = creasePartOf(src);
  const creaseJobs: { at: number; pos: Float32Array; nrm: Float32Array; body: CreaseBody }[] = [];
  const parts = src.parts.map((part, at) => {
    const m = part.morph;
    const list = m ? used.filter(([n]) => m.dict[n] !== undefined) : [];
    // (her baked shape goes on the body it was read off: the one with exactly the file's points)
    const mine = baked && m && m.basePos.count === baked.shape.points ? baked.shape : null;
    if (!m || (!list.length && !mine)) return part;
    const n = m.basePos.count;
    const pos = new Float32Array(n * 3), nrm = m.baseNrm ? new Float32Array(n * 3) : null;
    for (let v = 0; v < n; v++) {
      pos[v * 3] = m.basePos.getX(v); pos[v * 3 + 1] = m.basePos.getY(v); pos[v * 3 + 2] = m.basePos.getZ(v);
      if (nrm && m.baseNrm) { nrm[v * 3] = m.baseNrm.getX(v); nrm[v * 3 + 1] = m.baseNrm.getY(v); nrm[v * 3 + 2] = m.baseNrm.getZ(v); }
    }
    // her shape as the room had her, then the shape keys over it (as the room lays its morphs over her shaped points)
    if (mine) layShape(mine, pos, nrm);
    if (at === skin && nrm) { const body = creaseBodyOf(part); if (body) creaseJobs.push({ at, pos, nrm, body }); }
    for (const [name, w] of list) {
      const k = m.dict[name];
      const dp = m.pos[k], dn = m.nrm?.[k];
      if (!dp) continue;
      for (let v = 0; v < n; v++) {
        pos[v * 3] += w * (dp.getX(v) - (m.relative ? 0 : m.basePos.getX(v)));
        pos[v * 3 + 1] += w * (dp.getY(v) - (m.relative ? 0 : m.basePos.getY(v)));
        pos[v * 3 + 2] += w * (dp.getZ(v) - (m.relative ? 0 : m.basePos.getZ(v)));
        if (nrm && dn) { nrm[v * 3] += w * dn.getX(v); nrm[v * 3 + 1] += w * dn.getY(v); nrm[v * 3 + 2] += w * dn.getZ(v); }
      }
    }
    const bake = (g: THREE.BufferGeometry | null) => {
      if (!g) return g;
      let out = made.get(g);
      if (out) return out;
      const order = g.userData.order as Uint32Array | undefined;
      const count = order ? order.length : n;
      const p = new Float32Array(count * 3), q = nrm ? new Float32Array(count * 3) : null;
      for (let i = 0; i < count; i++) {
        const v = order ? order[i] : i;
        p[i * 3] = pos[v * 3]; p[i * 3 + 1] = pos[v * 3 + 1]; p[i * 3 + 2] = pos[v * 3 + 2];
        if (q && nrm) { q[i * 3] = nrm[v * 3]; q[i * 3 + 1] = nrm[v * 3 + 1]; q[i * 3 + 2] = nrm[v * 3 + 2]; }
      }
      out = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
      out.setAttribute('position', new THREE.BufferAttribute(p, 3));
      if (q) out.setAttribute('normal', new THREE.BufferAttribute(q, 3));
      if (g.index) out.setIndex(g.index);
      for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
      made.set(g, out);
      return out;
    };
    return { ...part, levels: part.levels.map(bake) };
  });
  src.shaped.set(key, parts);
  for (const c of creaseJobs) {
    creaseFix().ask(c.body, {
      pos: c.pos, nrm: c.nrm,
      stillWanted: () => src.shaped.get(key) === parts,
      apply: (result) => {
        layCrease(result, c.pos, c.nrm);
        // (every detail level of her skin made from these points: written again from them)
        for (const g of new Set(parts[c.at].levels)) {
          if (!g || g === src.parts[c.at].levels[0]) continue;
          const order = (g.userData.order ?? (made.size ? [...made].find(([, out]) => out === g)?.[0]?.userData.order : undefined)) as Uint32Array | undefined;
          const pa = g.getAttribute('position') as THREE.BufferAttribute, na = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
          const p = pa.array as Float32Array, q = na?.array as Float32Array | undefined;
          for (let i = 0; i < pa.count; i++) {
            const v = order ? order[i] : i;
            p[3 * i] = c.pos[3 * v]; p[3 * i + 1] = c.pos[3 * v + 1]; p[3 * i + 2] = c.pos[3 * v + 2];
            if (q) { q[3 * i] = c.nrm[3 * v]; q[3 * i + 1] = c.nrm[3 * v + 1]; q[3 * i + 2] = c.nrm[3 * v + 2]; }
          }
          pa.needsUpdate = true;
          if (na) na.needsUpdate = true;
        }
      },
    });
  }
  // (a belly grown a step at a time makes many: the oldest ones go, but for the model's own)
  if (src.shaped.size > SHAPED_KEPT) {
    const oldest = src.shaped.keys().next().value as string;
    const gone = src.shaped.get(oldest);
    src.shaped.delete(oldest);
    // (its baked copies' graphics memory let go -- one still worn is simply sent again)
    const own = new Set(src.parts.flatMap((p) => p.levels));
    for (const p of gone ?? []) for (const g of new Set(p.levels)) if (g && !own.has(g)) g.dispose();
  }
  return parts;
}
