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
// Bake her again after a big change. Her face's shapes, her build (height, limbs) and her cloth tee or skirt (cloth, not
// paint: Phase 5) are not in a bake.
// ------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from '@ccbs/assets/assets';
import { MALE_BASE_MODEL, SARAH_V2_BODY_MODEL } from '@ccbs/sarahlab/sarahLabTool';
import { bakeSkinnedUV } from './skinnedUvBake';
import { headOf, type CharacterBook } from '@ccbs/sarahlab/characterSaves';
import { hairStyle, HAIR_STYLE_NONE } from '@ccbs/sarahlab/hairStyles';
import { LOW_SLIP_ATTRIBUTE } from '@ccbs/sarahlab/fabricMaterial';
import { packShape, shapeOver, zipShape } from './bakedShape';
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
}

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
async function toWebp(rgba: Uint8Array, size: number, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('this browser gave no 2D canvas to write the picture with');
  const opaque = new Uint8ClampedArray(rgba);
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255;
  g.putImageData(new ImageData(opaque, size, size), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', quality));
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
    // what of hers isn't on her skin: her cloth tee, her skirt (not skinned: the room's cloth)
    const cloth = room.scene.children.some((c) => (c as THREE.Mesh).isMesh && !(c as THREE.SkinnedMesh).isSkinnedMesh && c.visible);
    say('reading her body file');
    const file = await bodyFile(mine.male);
    if (file.points !== body.geometry.getAttribute('position').count) throw new Error(`her body in the room has ${body.geometry.getAttribute('position').count} points and its file ${file.points}: the builder changed her body`);
    // (her springs and anything that landed late settled; she stands as the room stands her)
    for (let k = 0; k < 30; k++) room.step(1 / 30);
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
    // her hair: the style her save wears, as the builder would put it on
    const head = headOf(mine.body, mine.male);
    const style = head.hair.style !== HAIR_STYLE_NONE ? hairStyle(head.hair.style, mine.male) : undefined;
    return {
      albedo: albedoBlob, surface: surfaceBlob,
      hair: style ? { style: style.id, file: style.file, colour: head.hair.colour ?? null, length: head.hair.length, male: mine.male } : null,
      male: mine.male,
      belly: o.belly ?? mine.belly, bust: o.bust ?? mine.bust, body: mine.controls, pregnant: mine.pregnant,
      pieces: [...pieces], notPieces: [...notPieces],
      left: cloth ? 'her cloth top or skirt (cloth, not paint: it comes with cloth on the plain body, later)' : '',
      message: room.message().startsWith('Loaded') ? '' : room.message(),
      covered,
      shape, shapeMoved: shaped.index.length,
    };
  } finally {
    room.dispose();
  }
}
