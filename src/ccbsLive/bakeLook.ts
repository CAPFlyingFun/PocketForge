// ccbsLive/bakeLook.ts
// ------------------------------------------------------------
// 🧊 A CHARACTER BUILDER CHARACTER BAKED ONTO HER FULL BODY, ONCE.
//
// Joshua, 2026-12-02 (route 1: "Your zip, as you do it now... PocketForge imports it, then opens the builder's room for
// a moment, bakes her, closes it and keeps the bake"; and of the bodies: "leave the full version as is"). A live
// character runs the builder's whole room for every copy of her: right for a main character, too heavy for a crowd. A
// BAKED one is the builder's own full body file drawn as a plain 3D model, wearing a picture of her finished skin --
// her skin's colour, her face, every painted garment -- with her hair on her bones as its own piece. She draws as fast
// as any model, takes the body's belly and bust shapes, and her 🫀 Live body (her baby's kicks, her hand to them).
//
// HOW (Galaxy Defenders' bake, Game/src/bake/bakeLook.ts, done by the builder's own machinery): the builder's room is
// opened out of sight and she is dressed in it exactly as a live character is (ccbsRoom.ts); then the builder's
// story-bake way (GDM's skinned port of `bakeUV`: skinnedUvBake.ts) draws her body flattened into the body file's own
// texture layout with her OWN materials, on her own skeleton,
// so each texel runs the fragment stage of the point of her it belongs to: her colour comes back as a picture in the
// body file's layout, and her shine (roughness, metalness) as another. Nothing of the builder's rules is copied here:
// the graphics card runs her real materials and this keeps the answer. The room is let go at once.
//
// WHAT A BAKE FREEZES (as GDM's): her painted edges are drawn for the belly she was baked at; a new belly stretches the
// picture with her skin, but a line the builder would have drawn again (a waistband under her bump) stays where it was.
// Bake her again after a big change. Her build (height, limbs) is not in a bake. Her shape (her face's sliders too) is
// (bakedShape.ts), and her cloth tee and her smooth skirt, settled and frozen on her bones (frozenCloth.ts).
// ------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from '@ccbs/assets/assets';
import { MALE_BASE_MODEL, OUTFITS, outfitNamed, SARAH_V2_BODY_MODEL } from '@ccbs/sarahlab/sarahLabTool';
import { readSkirtRecord } from '@ccbs/sarahlab/skirt/skirtDraft';
import { bakeMeshUV, bakeSkinnedParts, bakeSkinnedUV } from './skinnedUvBake';
import { boxLayout, clothWeights, islandsOf, neighboursOf, packCloth, packLayout, unrollLayout, unskin, type BodyPoints } from './frozenCloth';
import { readBindJoints } from '../vendor/ccbs/HumanRigView';
import { measureHuman } from '../vendor/ccbs/humanSkeleton';
import { headOf, type CharacterBook } from '@ccbs/sarahlab/characterSaves';
import { hairStyle, HAIR_STYLE_NONE } from '@ccbs/sarahlab/hairStyles';
import { LOW_SLIP_ATTRIBUTE } from '@ccbs/sarahlab/fabricMaterial';
import { packShape, shapeOver, zipShape } from './bakedShape';
import { CLOTH_SETTLE_MOST, CLOTH_SETTLE_SECONDS } from './clothSettle';
import { openCcbsRoom, ROOM_UNITS, SARAH_LAB_FIELD } from './ccbsRoom';

/** The colour picture's size (a side), and her shine's: what the eye reads, and far less for shine. GAME TUNING. */
export const BAKE_SIZE = { albedo: 2048, surface: 1024 } as const;
/** How hard each picture is squeezed (WebP quality, 0-1). */
const QUALITY = { albedo: 0.92, surface: 0.85 } as const;

/** Her hair as baked: the builder's style, its file (under the builder's site), its colour ('#rrggbb' or null: the
 *  file's own copper) and length (0 its shortest - 1). */
export interface BakedHair { readonly style: string; readonly file: string; readonly colour: string | null; readonly length: number; readonly male: boolean }

export interface BakeResult {
  /** Her skin as drawn (colour, face, painted clothes), and her shine (G roughness, B metalness), as WebP pictures. */
  readonly albedo: Blob;
  readonly surface: Blob;
  readonly hair: BakedHair | null;
  readonly male: boolean;
  /** Her shape as saved: belly 0-200 %, bust -100..100, her body controls (the builder's keys), pregnant. */
  readonly belly: number;
  readonly bust: number;
  readonly body: Record<string, number>;
  readonly pregnant: boolean;
  /** The body file's own modelled pieces she wears (their materials' names, e.g. the bikini's), and those she doesn't. */
  readonly pieces: string[];
  readonly notPieces: string[];
  /** Anything worn that a bake can't carry (her cloth tee or skirt), said in words; '' if none. */
  readonly left: string;
  /** What the builder said as she loaded ('' or a warning). */
  readonly message: string;
  /** How much of her colour picture her skin covers (0-1: the rest is her islands run out past their edges). */
  readonly covered: number;
  /** HER SHAPE as the room had it over the body file's own (bakedShape.ts), and how many of her points it moves. */
  readonly shape: Blob | null;
  readonly shapeMoved: number;
  /** HER CLOTH (her tee, her skirt), settled in the room and frozen on her bones (frozenCloth.ts). */
  readonly cloth: readonly FrozenPiece[];
  /** 👙 The body file's pieces she wears AS THE BUILDER DRESSES HER (her bikini: its shape and its fabric), frozen as cloth. */
  readonly dressed: readonly FrozenPiece[];
}

/** A cloth of hers, frozen: its mesh on her bones (PFC1, gzipped), its colour, and its shine with where it is in red. */
export interface FrozenPiece {
  readonly name: string;
  readonly mesh: Blob;
  readonly albedo: Blob;
  readonly surface: Blob;
  readonly points: number;
  readonly triangles: number;
}

/** A frozen cloth's two pictures, a side: a texel to about 0.8 mm of it (GAME TUNING), from 128 to 1024 (the size a
 * picture is drawn at, live3d.ts PICTURE_MOST). The tee and a skirt are 1024; the dome over her navel 128. */
const CLOTH_TEXEL_M = 0.0008, CLOTH_PICTURE_LEAST = 128, CLOTH_PICTURE_MOST = 1024;

/**
 * THE BODY FILE'S OWN TRIANGLES AND TEXTURE LAYOUT (GDM's bake, "checking against the body file"): the room draws a
 * changed list of her triangles (her fingers are a piece of their own there), but PocketForge draws the FILE, so every
 * one of ITS triangles is baked. The room keeps the file's points in the file's order: checked, and a bake that fails it
 * is refused.
 */
async function bodyFile(male: boolean): Promise<{ triangles: ArrayLike<number>; layout: Float32Array; points: number; positions: Float32Array; normals: Float32Array }> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const file = await loader.loadAsync(assetUrl(male ? MALE_BASE_MODEL : SARAH_V2_BODY_MODEL));
  let skin: THREE.SkinnedMesh | null = null;
  file.scene.traverse((n) => { const m = n as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.geometry.getAttribute('uv') && (!skin || m.geometry.getAttribute('position').count > skin.geometry.getAttribute('position').count)) skin = m; });
  const g = (skin as THREE.SkinnedMesh | null)?.geometry;
  if (!g?.index) throw new Error('the body file has no skin with a triangle list');
  const uv = g.getAttribute('uv'), layout = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) { layout[i * 2] = uv.getX(i); layout[i * 2 + 1] = uv.getY(i); }
  // (and its own points and normals, for what the room did to them: bakedShape.ts)
  const out = { triangles: Uint32Array.from(g.index.array), layout, points: g.getAttribute('position').count, positions: threes(g.getAttribute('position')), normals: threes(g.getAttribute('normal')) };
  file.scene.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const x of materialsOf(m)) { for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose(); x.dispose(); } } });
  return out;
}

/** An attribute's three numbers a point as plain floats (a quantized file's are read through it). */
function threes(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined): Float32Array {
  if (!a) throw new Error('the body file has no normals');
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
}

/** RGBA bytes (row 0 first, as glTF stores a picture) as a WebP picture, every texel opaque. */
async function toWebp(rgba: Uint8Array, size: number, quality: number, type = 'image/webp'): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('this browser gave no 2D canvas to write the picture with');
  const opaque = new Uint8ClampedArray(rgba);
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255;
  g.putImageData(new ImageData(opaque, size, size), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  canvas.width = canvas.height = 1;
  if (!blob) throw new Error('the picture could not be written');
  return blob;
}

/** Pieces the builder's room makes on her itself, not in the body file. */
const ROOM_MADE = new Set(['finger-fills']);
const materialsOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]);

/** Her saved numbers (her save as the builder exports it). */
function savedShape(book: CharacterBook, name: string) {
  const saved = book.characters.find((c) => c.name === name);
  const body = saved?.body;
  let controls: Record<string, number> = {};
  try {
    const shape = (JSON.parse(body?.shape || '{}') as { shape?: Record<string, unknown> }).shape ?? {};
    controls = Object.fromEntries(Object.entries(shape).filter(([, v]) => Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)]));
  } catch { /* her body's own */ }
  const male = body?.model === 'male-base';
  const pregnant = !male && ((body as { pregnancy?: { pregnant?: boolean } } | undefined)?.pregnancy?.pregnant ?? false);
  return { saved, body, male, controls, pregnant, belly: Number(body?.bump ?? 0) || 0, bust: Number((body as { bust?: number } | undefined)?.bust ?? controls.breastSize ?? 0) || 0 };
}

/** Time between two of the room's steps while her slip is worked out: each step then has the most it is given. */
const SLIP_GAP_MS = 850;
/** Steps with no change to her slip before it is taken as landed, and the most steps waited. */
const SLIP_STILL = 2, SLIP_MOST = 16;

/**
 * Until her skin's pulled slip (the builder's `fabricRegionTint` attribute) has stopped changing. It is written whole
 * each time a part of it lands; while a part is worked out nothing is written, so a step is given the most time the
 * room gives one (a share of the time since the last, at most a quarter of a second) and two steps in a row with
 * nothing written are taken as done. Nothing to wait for (no drawn bottom, no painted shirt): one step.
 */
async function slipSettled(step: (dt: number) => void, body: THREE.SkinnedMesh): Promise<void> {
  let last = -1, still = 0;
  for (let k = 0; k < SLIP_MOST && still < SLIP_STILL; k++) {
    await new Promise((done) => setTimeout(done, SLIP_GAP_MS));
    step(1 / 30);
    const attr = body.geometry.getAttribute(LOW_SLIP_ATTRIBUTE) as THREE.BufferAttribute | undefined;
    if (!attr) return;
    if (attr.version === last) still++; else { still = 0; last = attr.version; }
  }
}

/**
 * BAKE HER: the builder's room opened out of sight, she is dressed (her own clothes, or `outfit`), her skin baked into
 * two pictures in her body file's layout, and the room let go. `belly`, `bust`: hers as worn now (a live character's
 * own, or her save's). Slow -- the builder's room loads her whole body: say so while it runs (`onProgress`).
 */
export async function bakeCharacter(o: {
  renderer: THREE.WebGLRenderer; book: CharacterBook; name: string; outfit?: string;
  belly?: number; bust?: number; lightSkin?: boolean; onProgress?: (stage: string) => void;
  /** Seconds her cloth hangs before it is frozen (CLOTH_SETTLE_SECONDS). */
  settle?: number;
}): Promise<BakeResult> {
  const say = (s: string) => o.onProgress?.(s);
  let covered = 0;
  const mine = savedShape(o.book, o.name);
  if (!mine.saved) throw new Error(`the character "${o.name}" isn't in her save`);
  say('opening the Character Builder’s room');
  // (her full skin unless asked: every island of her texture's layout drawn at its finest)
  const room = await openCcbsRoom({ renderer: o.renderer, book: o.book, name: o.name, outfit: o.outfit, lightSkin: !!o.lightSkin, onProgress: (s) => say(s === 'ready' ? 'dressed' : s) });
  try {
    // her shape as she is worn now (her room opened with her save's)
    if (o.belly !== undefined && Math.round(o.belly) !== Math.round(mine.belly)) room.setSlider(SARAH_LAB_FIELD.bump, o.belly);
    for (let k = 0; k < 20; k++) room.step(1 / 30);
    // HER BODY: the skinned mesh with the most points that has a picture to read in her texture layout
    let body: THREE.SkinnedMesh | null = null;
    const skinned: THREE.SkinnedMesh[] = [];
    room.model.traverse((n) => { const m = n as THREE.SkinnedMesh; if (m.isSkinnedMesh) skinned.push(m); });
    for (const m of skinned) {
      const std = materialsOf(m)[0] as THREE.MeshStandardMaterial;
      if (!m.visible || !m.geometry.getAttribute('uv') || !std?.map) continue;
      if (!body || m.geometry.getAttribute('position').count > body.geometry.getAttribute('position').count) body = m;
    }
    if (!body) throw new Error('the Character Builder drew no body with a picture to bake');
    // the body file's own modelled pieces: worn (visible) or not -- her hair is a file of its own, her baby is inside her
    const pieces = new Set<string>(), notPieces = new Set<string>();
    // (not her skin itself -- her opening's area is drawn in it -- nor what the room makes on her: her fingers' fills)
    const skinNames = new Set(materialsOf(body).map((x) => x.name));
    for (const m of skinned) {
      if (m === body) continue;
      for (const mat of materialsOf(m)) {
        if (!mat.name || /hair/i.test(mat.name) || skinNames.has(mat.name) || ROOM_MADE.has(mat.name)) continue;
        let seen = m.visible;
        for (let p = m.parent; p && seen; p = p.parent) seen = p.visible;
        (seen ? pieces : notPieces).add(mat.name);
      }
    }
    for (const n of pieces) notPieces.delete(n);
    // what of hers isn't on her skin: her cloth tee, her skirt (the room's cloth, drawn as plain meshes in its space)
    // (her skirt only while it lies on her: the smooth pencil, FIT 0 -- Joshua, 2026-12-02: "only do one skirt and that's
    // the black smooth one, all the others need work and a gap between the skirt and shirt at an angle")
    const skirtOn = skirtFitOf(mine.saved, o.outfit) <= SKIRT_FREEZES_AT;
    const clothMeshes = clothIn(room.scene).filter((m) => skirtOn || !isSkirt(m));
    const skirtLeft = !skirtOn && clothIn(room.scene).some(isSkirt);
    say('reading her body file');
    const file = await bodyFile(mine.male);
    if (file.points !== body.geometry.getAttribute('position').count) throw new Error(`her body in the room has ${body.geometry.getAttribute('position').count} points and its file ${file.points}: the builder changed her body`);
    // (her springs and anything that landed late settled; she stands as the room stands her)
    for (let k = 0; k < 30; k++) room.step(1 / 30);
    // HER CLOTH HANGS a moment longer before it is frozen (the room's own cloth, stepped with her)
    if (clothMeshes.length) {
      say('letting her cloth settle');
      const seconds = Math.max(0, Math.min(CLOTH_SETTLE_MOST, o.settle ?? CLOTH_SETTLE_SECONDS));
      for (let k = 0; k < Math.round(seconds * 30); k++) room.step(1 / 30);
    }
    // HER WAISTBAND AND HER SHIRT'S HEM WHERE SHE IS: her skin's slip about her hips is worked out a little each frame,
    // a share of the time since the last (the builder's `layLowSlip`), and pictured before it lands a drawn bottom's
    // waistband and a painted shirt's hem lie on her REST skin, torn (the builder's own bakes wait for it:
    // `lowSlipSettled`). So the room is stepped with time between, and baked once that slip has not changed for two steps.
    say('waiting for her waistband');
    await slipSettled(room.step, body);
    room.scene.updateMatrixWorld(true);
    // her materials run "as seen from" in front of her, as the room's own camera stands (GDM's)
    const camera = new THREE.PerspectiveCamera(40, 1, 1, 2000);
    camera.position.set(0, 1.0 * ROOM_UNITS, 3.2 * ROOM_UNITS);
    camera.lookAt(0, 1.0 * ROOM_UNITS, 0);
    camera.updateMatrixWorld(true);
    // HER SHAPE: what the room did to her points and normals over the file's own (her smoothings, her 0% refined, her
    // face's sliders), kept with her pictures -- they are drawn on it
    const shaped = shapeOver(file.positions, file.normals, threes(body.geometry.getAttribute('position')), threes(body.geometry.getAttribute('normal')));
    const shape = shaped.index.length ? await zipShape(packShape(shaped)) : null;
    say('baking her skin');
    const albedo = bakeSkinnedUV(o.renderer, body, BAKE_SIZE.albedo, camera, 'albedo', file.triangles, file.layout);
    covered = albedo.coveredCount / (albedo.size * albedo.size);
    say('baking her shine');
    const surface = bakeSkinnedUV(o.renderer, body, BAKE_SIZE.surface, camera, 'surface', file.triangles, file.layout);
    say('writing her pictures');
    const [albedoBlob, surfaceBlob] = await Promise.all([toWebp(albedo.rgba, albedo.size, QUALITY.albedo), toWebp(surface.rgba, surface.size, QUALITY.surface)]);
    // her cloth, frozen where it hangs
    const cloth: FrozenPiece[] = [];
    if (clothMeshes.length) {
      say('freezing her cloth');
      room.scene.updateMatrixWorld(true);
      const points = bodyPoints(body);
      for (const m of clothMeshes) {
        const piece = await freezeOne(o.renderer, m, body, points, camera);
        if (piece) cloth.push(piece);
      }
    }
    // 👙 the body file's pieces she wears, as the builder dresses her: their shape (her shapes followed, lifted off her
    // smoothed skin) and their fabric, frozen as her cloth is -- a second look for them beside the file's own
    const dressed: FrozenPiece[] = [];
    if (pieces.size) {
      say('freezing her bikini as the builder dresses her');
      room.scene.updateMatrixWorld(true);
      const worn = skinned.filter((m) => {
        if (m === body || !materialsOf(m).some((x) => pieces.has(x.name))) return false;
        let seen = m.visible;
        for (let p = m.parent; p && seen; p = p.parent) seen = p.visible;
        return seen;
      });
      try {
        dressed.push(...await freezeWorn(o.renderer, worn, body, camera, pieces));
        console.info(`👙 bake: ${worn.length} worn meshes frozen as ${dressed.map((g) => `${g.name} (${g.points} points, ${g.triangles} triangles)`).join(', ') || 'nothing'}`);
      } catch (err) { console.warn('👙 bake: her worn pieces could not be frozen', err); }
    }
    // her hair: the style her save wears, as the builder would put it on
    const head = headOf(mine.body, mine.male);
    const style = head.hair.style !== HAIR_STYLE_NONE ? hairStyle(head.hair.style, mine.male) : undefined;
    return {
      albedo: albedoBlob, surface: surfaceBlob,
      hair: style ? { style: style.id, file: style.file, colour: head.hair.colour ?? null, length: head.hair.length, male: mine.male } : null,
      male: mine.male,
      belly: o.belly ?? mine.belly, bust: o.bust ?? mine.bust, body: mine.controls, pregnant: mine.pregnant,
      pieces: [...pieces], notPieces: [...notPieces],
      left: [
        skirtLeft ? 'her skirt (only the smooth pencil skirt freezes for now: the others are being worked on in the builder)' : '',
        clothMeshes.length && !cloth.length ? 'her cloth top (it could not be frozen)' : '',
      ].filter(Boolean).join('; '),
      message: room.message().startsWith('Loaded') ? '' : room.message(),
      covered,
      shape, shapeMoved: shaped.index.length,
      cloth, dressed,
    };
  } finally {
    room.dispose();
  }
}

// ============================================================ her cloth, frozen

/** A skirt is frozen only at this FIT or under (0: the smooth one, a shell on her; GAME TUNING, his word). */
const SKIRT_FREEZES_AT = 0.001;
/** The room's skirt mesh (clothSkirt.ts). */
const isSkirt = (m: THREE.Mesh) => m.name === 'cloth-skirt' || m.geometry.getAttribute('skirtHidden') !== undefined;

/** Her skirt's FIT as she wears it: her save's own numbers, or her outfit's (1, cloth from her hips, when it says none). */
function skirtFitOf(saved: { clothes?: unknown } | undefined, outfit?: string): number {
  const clothes = (saved?.clothes ?? null) as { outfit?: string; skirt?: unknown } | null;
  const name = outfit ?? clothes?.outfit;
  const record = clothes && (outfit === undefined || outfit === clothes.outfit) ? readSkirtRecord(clothes.skirt) : null;
  const fit = record?.settings.fit ?? OUTFITS[outfitNamed(name)]?.skirt?.fit;
  return Number.isFinite(fit) ? fit! : 1;
}

/** The room's plain meshes with a fabric that are her PAINT, not cloth: a drawn top's sheet across her cleavage
 * (cleavageBridge.ts), baked into her skin (skinnedUvBake.ts keeps her cleavage painted). */
const NOT_CLOTH = new Set(['cleavageBridge']);

/** The room's cloth on her: its plain (unskinned) meshes that carry a fabric (a tee, a skirt, the dome over her navel). */
function clothIn(scene: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  scene.traverseVisible((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || NOT_CLOTH.has(m.name) || !m.geometry.index || !m.geometry.getAttribute('normal')) return;
    if (m.geometry.getAttribute('fabricRest')) out.push(m);
  });
  return out;
}

/** Her points where they stand in the room, with her bones' weights, for her cloth to be bound to. */
function bodyPoints(body: THREE.SkinnedMesh): BodyPoints {
  const g = body.geometry, n = g.getAttribute('position').count;
  const world = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { body.getVertexPosition(i, v); v.applyMatrix4(body.matrixWorld); world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z; }
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { skinIndex[i * 4 + k] = si.getComponent(i, k); skinWeight[i * 4 + k] = sw.getComponent(i, k); }
  // her arms' bones: from each shoulder down (the builder's own reading of a human skeleton)
  const bones = body.skeleton.bones, armBones = new Set<number>();
  try {
    const j = measureHuman(readBindJoints(body)).joints;
    const shoulders = new Set([bones[j.shoulderL], bones[j.shoulderR]]);
    bones.forEach((b, i) => { for (let at: THREE.Object3D | null = b; at; at = at.parent) if (shoulders.has(at as THREE.Bone)) { armBones.add(i); break; } });
  } catch { /* (no arms found: every bone may carry her cloth) */ }
  return { world, skinIndex, skinWeight, bones: bones.length, armBones };
}

/** One cloth: its own layout, its points bound to her bones and taken back to her bind, its look drawn into pictures. */
async function freezeOne(renderer: THREE.WebGLRenderer, mesh: THREE.Mesh, body: THREE.SkinnedMesh, points: BodyPoints, camera: THREE.Camera): Promise<FrozenPiece | null> {
  const g = mesh.geometry, idx = g.index!;
  // the triangles it draws now (a cut tee draws a part of its list)
  const start = g.drawRange.start, count = Math.min(g.drawRange.count, idx.count - start);
  if (count < 3) return null;
  const at = new Map<number, number>(), kept: number[] = [];
  const list = Array.from({ length: count - (count % 3) }, (_, k) => {
    const v = idx.getX(start + k);
    let i = at.get(v);
    if (i === undefined) { i = kept.length; kept.push(v); at.set(v, i); }
    return i;
  });
  // its layout: its own (the tee's pattern), or unrolled round its axis (the skirt has none)
  const uvA = g.getAttribute('uv');
  let raw: Float32Array, from: Uint32Array, index: Uint32Array;
  if (uvA) {
    raw = new Float32Array(kept.length * 2);
    kept.forEach((v, i) => { raw[i * 2] = uvA.getX(v); raw[i * 2 + 1] = uvA.getY(v); });
    from = Uint32Array.from(kept); index = Uint32Array.from(list);
  } else {
    const rest = g.getAttribute('fabricRest')!, r = new Float32Array(kept.length * 3);
    kept.forEach((v, i) => { r[i * 3] = rest.getX(v); r[i * 3 + 1] = rest.getY(v); r[i * 3 + 2] = rest.getZ(v); });
    const un = unrollLayout(r, list);
    raw = un.uv; from = un.from.map((k) => kept[k]); index = un.index;
  }
  const layout = packLayout(raw, index);
  // where it hangs, in the room
  mesh.updateMatrixWorld(true);
  const n = from.length, world = new Float32Array(n * 3), normal = new Float32Array(n * 3);
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), p = new THREE.Vector3();
  const turn = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, from[i]).applyMatrix4(mesh.matrixWorld); world.set([p.x, p.y, p.z], i * 3);
    p.fromBufferAttribute(nrm, from[i]).applyMatrix3(turn).normalize(); normal.set([p.x, p.y, p.z], i * 3);
  }
  // on her bones, and back to her bind
  const { skinIndex, skinWeight } = clothWeights(world, islandsOf(n, index), neighboursOf(world, index), points, ROOM_UNITS);
  const bones = body.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, body.skeleton.boneInverses[i]));
  const bound = unskin(world, normal, skinIndex, skinWeight, bones, body.bindMatrix, body.matrixWorld, body.bindMode === THREE.AttachedBindMode);
  // its look, drawn flat by its own material; where it is (its cut edges, what another cloth hides) in its shine's red
  let area = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = world[b] - world[a], uy = world[b + 1] - world[a + 1], uz = world[b + 2] - world[a + 2];
    const vx = world[c] - world[a], vy = world[c + 1] - world[a + 1], vz = world[c + 2] - world[a + 2];
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const side = Math.sqrt(area) / ROOM_UNITS / CLOTH_TEXEL_M;
  const size = Math.max(CLOTH_PICTURE_LEAST, Math.min(CLOTH_PICTURE_MOST, 2 ** Math.ceil(Math.log2(Math.max(1, side)))));
  const albedo = bakeMeshUV(renderer, mesh, size, camera, 'albedo', index, layout, from);
  if (!albedo.coveredCount) return null;
  const surface = bakeMeshUV(renderer, mesh, size, camera, 'surface', index, layout, from);
  for (let i = 0; i < albedo.alpha.length; i++) surface.rgba[i * 4] = albedo.alpha[i];
  const [albedoBlob, surfaceBlob, meshBlob] = await Promise.all([
    toWebp(albedo.rgba, albedo.size, QUALITY.albedo),
    // (lossless: its red is the cloth's edge, and a lossy picture keeps colour at half its size)
    toWebp(surface.rgba, surface.size, 1, 'image/png'),
    zipShape(packCloth({ positions: bound.positions, normals: bound.normals, uv: layout, skinIndex, skinWeight, index })),
  ]);
  return { name: mesh.name || 'cloth', mesh: meshBlob, albedo: albedoBlob, surface: surfaceBlob, points: n, triangles: index.length / 3 };
}

// ============================================================ her worn pieces, as the builder dresses her

/**
 * 👙 THE BODY FILE'S PIECES SHE WEARS (her bikini's), frozen as the builder dresses her (the CCBS agent's way, 2026-12-03:
 * "bake the worn modelled pieces as the cloth tee and skirt are baked"): their points where the room draws them -- her
 * shapes followed and lifted off her smoothed skin (the room's own following of her shapes, laid on their points) --
 * taken back to her bind on her bones with the pieces' own weights, and their colour and shine baked by their own
 * materials (the room's fabric: the athletic knit in red, its edging black). The pieces have no texture layout (the
 * builder draws their fabric by where each point is), so each is laid flat on a box's sides (`boxLayout`) and packed.
 * One frozen piece for each of their materials: her strings, a dozen meshes in the file, are one.
 */
async function freezeWorn(renderer: THREE.WebGLRenderer, meshes: readonly THREE.SkinnedMesh[], body: THREE.SkinnedMesh, camera: THREE.Camera, worn: ReadonlySet<string>): Promise<FrozenPiece[]> {
  interface Part { mesh: THREE.SkinnedMesh; material: THREE.Material; kept: number[]; list: number[]; world: Float32Array; normal: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array }
  const byMaterial = new Map<string, Part[]>();
  const bodyBones = body.skeleton.bones;
  for (const piece of meshes) {
    const g = piece.geometry, idx = g.index;
    if (!idx) continue;
    piece.skeleton.update();
    // its bones as her body's: the same skeleton's (or the bone of the same name)
    const boneAt = piece.skeleton.bones.map((b) => { const i = bodyBones.indexOf(b); return i >= 0 ? i : Math.max(0, bodyBones.findIndex((x) => x.name === b.name)); });
    const mats = materialsOf(piece);
    const groups = g.groups.length ? g.groups : [{ start: 0, count: idx.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0];
      if (!mat || !worn.has(mat.name)) continue;
      const start = Math.max(gr.start, g.drawRange.start), end = Math.min(gr.start + gr.count, idx.count, g.drawRange.start + g.drawRange.count);
      const count = end - start - ((end - start) % 3);
      if (count < 3) continue;
      const at = new Map<number, number>(), kept: number[] = [];
      const list = Array.from({ length: count }, (_, k) => {
        const v = idx.getX(start + k);
        let i = at.get(v);
        if (i === undefined) { i = kept.length; kept.push(v); at.set(v, i); }
        return i;
      });
      // where it is drawn now, in the room's world, and its normals turned with it (three's own skinning, on the CPU)
      const n = kept.length, world = new Float32Array(n * 3), normal = new Float32Array(n * 3);
      const p = new THREE.Vector3(), q = new THREE.Vector3(), blend = new THREE.Matrix4(), part = new THREE.Matrix4();
      const turn = new THREE.Matrix3(), meshTurn = new THREE.Matrix3().getNormalMatrix(piece.matrixWorld);
      const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), nrm = g.getAttribute('normal');
      const M = piece.skeleton.boneMatrices!;
      const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const v = kept[i];
        piece.getVertexPosition(v, p).applyMatrix4(piece.matrixWorld);
        world[i * 3] = p.x; world[i * 3 + 1] = p.y; world[i * 3 + 2] = p.z;
        blend.elements.fill(0);
        for (let c = 0; c < 4; c++) {
          const w = sw.getComponent(v, c), b = si.getComponent(v, c);
          skinIndex[i * 4 + c] = boneAt[b] ?? 0; skinWeight[i * 4 + c] = w;
          if (!w) continue;
          part.fromArray(M, b * 16);
          for (let e = 0; e < 16; e++) blend.elements[e] += w * part.elements[e];
        }
        if (nrm) {
          q.fromBufferAttribute(nrm, v).applyMatrix3(turn.setFromMatrix4(piece.bindMatrix));
          q.applyMatrix3(turn.setFromMatrix4(blend)).applyMatrix3(turn.setFromMatrix4(piece.bindMatrixInverse)).applyMatrix3(meshTurn).normalize();
        } else q.set(0, 1, 0);
        normal[i * 3] = q.x; normal[i * 3 + 1] = q.y; normal[i * 3 + 2] = q.z;
      }
      const list2 = byMaterial.get(mat.name) ?? [];
      list2.push({ mesh: piece, material: mat, kept, list, world, normal, skinIndex, skinWeight });
      byMaterial.set(mat.name, list2);
    }
  }
  const bones = bodyBones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, body.skeleton.boneInverses[i]));
  const out: FrozenPiece[] = [];
  for (const [name, parts] of byMaterial) {
    // each part laid on a box's sides, then all of them packed into one layout
    const laid = parts.map((pt) => boxLayout(pt.world, pt.list));
    const total = laid.reduce((s, l) => s + l.from.length, 0), corners = laid.reduce((s, l) => s + l.index.length, 0);
    const uvAll = new Float32Array(total * 2), index = new Uint32Array(corners);
    const positionsAll = new Float32Array(total * 3), normalsAll = new Float32Array(total * 3);
    const skinIndex = new Uint16Array(total * 4), skinWeight = new Float32Array(total * 4);
    const firstPoint: number[] = [];
    let at = 0, ci = 0, area = 0;
    laid.forEach((l, k) => {
      const pt = parts[k];
      firstPoint.push(at);
      uvAll.set(l.uv, at * 2);
      for (let t = 0; t < l.index.length; t++) index[ci + t] = l.index[t] + at;
      for (let i = 0; i < l.from.length; i++) {
        const o = l.from[i];
        positionsAll.set(pt.world.subarray(o * 3, o * 3 + 3), (at + i) * 3);
        normalsAll.set(pt.normal.subarray(o * 3, o * 3 + 3), (at + i) * 3);
        skinIndex.set(pt.skinIndex.subarray(o * 4, o * 4 + 4), (at + i) * 4);
        skinWeight.set(pt.skinWeight.subarray(o * 4, o * 4 + 4), (at + i) * 4);
      }
      for (let t = 0; t + 2 < l.index.length; t += 3) {
        const a = l.from[l.index[t]] * 3, b = l.from[l.index[t + 1]] * 3, c = l.from[l.index[t + 2]] * 3, w = pt.world;
        const ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2];
        const vx = w[c] - w[a], vy = w[c + 1] - w[a + 1], vz = w[c + 2] - w[a + 2];
        area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      }
      at += l.from.length; ci += l.index.length;
    });
    const layout = packLayout(uvAll, index);
    const side = Math.sqrt(area) / ROOM_UNITS / CLOTH_TEXEL_M;
    const size = Math.max(CLOTH_PICTURE_LEAST, Math.min(CLOTH_PICTURE_MOST, 2 ** Math.ceil(Math.log2(Math.max(1, side)))));
    // its look, baked by its own material on stand-ins of its meshes (each point a copy of its original's numbers)
    const stands = laid.map((l, k) => {
      const pt = parts[k];
      const geo = copyPoints(pt.mesh.geometry, Uint32Array.from(l.from, (o) => pt.kept[o]));
      const one = new THREE.SkinnedMesh(geo, pt.material);
      one.bind(pt.mesh.skeleton, pt.mesh.bindMatrix);
      one.bindMode = pt.mesh.bindMode;
      one.matrixWorld.copy(pt.mesh.matrixWorld);
      if (pt.mesh.morphTargetInfluences) one.morphTargetInfluences = pt.mesh.morphTargetInfluences.slice();
      if (pt.mesh.morphTargetDictionary) one.morphTargetDictionary = { ...pt.mesh.morphTargetDictionary };
      return { skin: one, triangles: l.index, layout: layout.slice(firstPoint[k] * 2, (firstPoint[k] + l.from.length) * 2) };
    });
    try {
      const albedo = bakeSkinnedParts(renderer, stands, size, camera, 'albedo');
      if (!albedo.coveredCount) { console.info(`👙 bake: ${name}: its picture came out empty (${size} px)`); continue; }
      const surface = bakeSkinnedParts(renderer, stands, size, camera, 'surface');
      // (all of it is there: its shine's red, which says where a frozen cloth is, full)
      for (let i = 0; i < surface.rgba.length; i += 4) surface.rgba[i] = 255;
      const bound = unskin(positionsAll, normalsAll, skinIndex, skinWeight, bones, body.bindMatrix, body.matrixWorld, body.bindMode === THREE.AttachedBindMode);
      const [albedoBlob, surfaceBlob, meshBlob] = await Promise.all([
        toWebp(albedo.rgba, albedo.size, QUALITY.albedo),
        toWebp(surface.rgba, surface.size, 1, 'image/png'),
        zipShape(packCloth({ positions: bound.positions, normals: bound.normals, uv: layout, skinIndex, skinWeight, index })),
      ]);
      out.push({ name, mesh: meshBlob, albedo: albedoBlob, surface: surfaceBlob, points: total, triangles: index.length / 3 });
    } finally {
      for (const st of stands) st.skin.geometry.dispose();
    }
  }
  return out;
}

/** A geometry whose points are copies of `source`'s (`from`: each one's original), every attribute and shape with it. */
function copyPoints(source: THREE.BufferGeometry, from: Uint32Array): THREE.BufferGeometry {
  const copy = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute => {
    const size = a.itemSize, src = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.array : (a as THREE.BufferAttribute).array;
    const Kind = (src as unknown as { constructor: new (n: number) => THREE.TypedArray }).constructor;
    const out = new THREE.BufferAttribute(new Kind(from.length * size), size, a.normalized);
    for (let i = 0; i < from.length; i++) for (let c = 0; c < size; c++) out.setComponent(i, c, a.getComponent(from[i], c));
    return out;
  };
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(source.attributes)) geo.setAttribute(name, copy(a));
  for (const [name, list] of Object.entries(source.morphAttributes)) (geo.morphAttributes as Record<string, THREE.BufferAttribute[]>)[name] = (list ?? []).map(copy);
  geo.morphTargetsRelative = source.morphTargetsRelative;
  return geo;
}
