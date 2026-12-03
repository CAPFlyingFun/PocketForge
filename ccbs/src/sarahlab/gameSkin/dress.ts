/**
 * WHAT SHE WEARS, ON A GAME SKIN (Phase C; Joshua, 2026-11-29: "start the clothes… as well"). The game skins have pictures of
 * her bare skin baked into their own layout (bake.ts); what is painted on her -- her painted clothes, her face's layer, her
 * freckles, a picture of his own over her skin -- is drawn by her skin's program in the room (fabricMaterial.ts, faceRig.ts,
 * ...), from her own points' numbers. Nothing of that is written again for the game skin: the room DRAWS HER SKIN, her own
 * program and all, laid out in the game skin's picture (storyBake.ts `bakeUV`, by `uvName`), each of her points where the
 * generator found it on the game skin (`<name>-her-uv.bin`: scripts/gameSkin/make.mts), and the game skin's picture takes
 * that over its own where it is drawn. The same picture is what a game is handed (the dressed .glb: NOT DONE).
 *
 * A triangle of hers whose corners lie in two pieces of the game skin's picture is not drawn (laid out, it would run across
 * the picture between them): the band it leaves along a piece's edge is filled from the piece round it (the bake's dilation).
 * Pure but for the GLSL laid on the game skin's material.
 */
import * as THREE from 'three';

/** Her points in the game skin's picture: each point's place (u, v; NaN where none) and the piece of the picture it is in. */
export interface HerUv {
  readonly uv: Float32Array;
  readonly piece: Uint16Array;
}

/** The generator's file: three Uint16 a point of hers -- u and v over 65535 (65535: none), and its piece. */
export function decodeHerUv(buf: ArrayBuffer, points: number): HerUv {
  if (buf.byteLength !== points * 6) throw new Error(`her points in the game skin's picture: ${buf.byteLength} bytes for ${points} points`);
  const a = new Uint16Array(buf), uv = new Float32Array(points * 2), piece = new Uint16Array(points);
  for (let v = 0; v < points; v++) {
    const u = a[v * 3], w = a[v * 3 + 1];
    if (u === 65535 || w === 65535) { uv[v * 2] = NaN; uv[v * 2 + 1] = NaN; piece[v] = 65535; continue; }
    uv[v * 2] = u / 65535; uv[v * 2 + 1] = w / 65535; piece[v] = a[v * 3 + 2];
  }
  return { uv, piece };
}

/** Her triangles (`index`) whose three corners lie in one piece of the game skin's picture: the ones drawn in its layout. */
export function dressTriangles(index: ArrayLike<number>, h: HerUv): Uint32Array {
  const out: number[] = [];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], p = h.piece[a];
    if (p === 65535 || h.piece[b] !== p || h.piece[c] !== p) continue;
    out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

/** The uniforms the game skin is dressed by: her look laid out in its picture (`map`, sRGB) and what her paint covers there (`cover`: r her paint, g her roughness, a drawn). */
export interface GameDressUniforms {
  gameDressOn: { value: number };
  gameDressMap: { value: THREE.Texture | null };
  gameDressCover: { value: THREE.Texture | null };
}
export function gameDressUniforms(): GameDressUniforms {
  return { gameDressOn: { value: 0 }, gameDressMap: { value: null }, gameDressCover: { value: null } };
}

/**
 * Lay the dressing on the game skin's material: its colour her look where it was drawn (its own picture elsewhere), and
 * where her paint covers her, its roughness the paint's and its normal map's relief laid flat -- as her skin's program does
 * under paint (fabricMaterial.ts `fabricMatte`). Off (`gameDressOn` 0), its program draws as it did.
 */
export function patchGameDress(material: THREE.Material, u: GameDressUniforms): void {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float gameDressOn;\nuniform sampler2D gameDressMap;\nuniform sampler2D gameDressCover;')
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  vec4 gameDressC = gameDressOn > 0.5 ? texture2D(gameDressCover, vMapUv) : vec4(0.0);
  if (gameDressOn > 0.5) { vec4 gd = texture2D(gameDressMap, vMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, gd.rgb, gd.a); }
#else
  vec4 gameDressC = vec4(0.0);
#endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, gameDressC.g, gameDressC.r * gameDressC.a);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, gameDressC.r * gameDressC.a));');
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|gameDress`;
  material.needsUpdate = true;
}

/** A baked picture (RGBA bytes, row 0 at v = 0) as a texture the game skin reads by its own UVs. */
export function dressTexture(rgba: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
