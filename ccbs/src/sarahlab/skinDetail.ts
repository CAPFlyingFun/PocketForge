/**
 * SKIN DETAIL: his skin's fine relief -- pores, fine creases, a soft unevenness -- drawn over his EVEN skin's own normal
 * map (Joshua, 2026-11-19, of his Local Texture Lab: "improve using this to add better depth and detail"; of a skin made
 * with it for Galaxy Defender: "use the HTML directly to redo it if it's at a lower resolution, and also test on the male
 * model"). The height map is `scripts/skinDetail.mjs`'s (the lab's own procedural maths, seamless, 1024 px).
 *
 * His skin's picture is an ATLAS (Meshy's: islands of every size), so a tile laid by its UVs would be a different size on
 * each island and seamed at every island's edge. It is laid TRIPLANAR on his REST place instead -- three looks at the
 * tile, square to his rest shape's three axes, blended by how his rest skin faces -- one size all over him, no seams, and
 * carried by his bones and his shapes as his skin is (rest place in, posed surface out). Its height is turned into a
 * bend of his drawn normal by its slope across the screen (Mikkelsen's bump mapping, three's own `perturbNormalArb`, with
 * the screen's step in his posed surface left at its length so a height in metres is a height in metres), and its pits
 * are a little darker (a cavity).
 *
 * A fragment and vertex patch on a skin's material; it chains on whatever `onBeforeCompile` it has. HERS TOO (Joshua,
 * 2026-11-19: "How does it look on the female model? The belly looked better… so it didn't look so glossy… and had some
 * depth"): laid the same way on her rest place, which her skin's program already carries.
 */
import * as THREE from 'three';

/** The tile's file. */
export const SKIN_DETAIL_MAP = 'models/skins/skin-detail-1024.png';
/**
 * THE HYBRID (Joshua, 2026-11-19: "Can you do a hybrid of yours and theirs"): each body's own skin picture's height map
 * (the lab's Convert mode on its EVEN skin, edges unblended), read at its UVs, beside the tile.
 */
export const SKIN_OWN_HEIGHT = 'models/skins/sarah-v2-skin-height-2048.png';
export const MALE_OWN_HEIGHT = 'models/skins/male-base-skin-height-2048.png';

/** GAME TUNING (by eye on him in the room): how wide one tile is, how deep its relief, how much darker its pits. */
export const SKIN_DETAIL = Object.freeze({
  /** metres one tile spans (its 40 x 40 pores 1.5 mm apart) */
  tileM: 0.06,
  /** metres from its highest to its lowest (0.4 alone; 0.3 beside her own picture's depth: the hybrid Joshua asked for) */
  depthM: 0.0003,
  /** metres of depth her own skin picture gives (`scripts/skinHeight.mjs`; Galaxy Defender's agent's 0.5 mm) */
  ownDepthM: 0.0005,
  /** how much darker its pits are (0 none) */
  cavity: 0.18,
  /**
   * how much of it her FACE keeps, and between which shares of the body's height it eases to that (BIOLOGICAL SHAPE: an
   * adult's chin is at about 0.87 of his height and the base of his neck about 0.82). Close on her face, both depths
   * together read as orange peel (pictured in the room, 2026-11-19; Joshua agreed): a face's pores are finer than a body's.
   */
  face: 0.5,
  faceFrom: 0.83,
  faceTo: 0.87,
});

export interface SkinDetailUniforms {
  skinDetailMap: { value: THREE.Texture | null };
  /** rest units a tile spans */
  skinDetailTile: { value: number };
  /** posed units of height from its lowest to its highest (0: off) */
  skinDetailDepth: { value: number };
  skinDetailCavity: { value: number };
  /** her own skin picture's height (`scripts/skinHeight.mjs`), read at her UVs, and its depth in posed units (0: off) */
  skinOwnMap: { value: THREE.Texture | null };
  skinOwnDepth: { value: number };
  /** 1 once its map is in (until then its sampler reads nothing) */
  skinOwnLoaded: { value: number };
  /** rest heights between which it eases to its face's share, and that share */
  skinFace: { value: THREE.Vector3 };
  /**
   * HER NIPPLES' RELIEF (nippleShape.ts; Joshua, 2026-11-28: "adjustable from flat to out"): each areola's middle in the
   * rest place and how far out all of the relief is eased (rest units), and how much of her normal map's relief is kept
   * there (x: 1 all, 0 none: her NIPPLES control under 100%) and over how far past that it comes back (y, rest units).
   */
  skinNipples: { value: THREE.Vector4[] };
  skinNippleRelief: { value: THREE.Vector2 };
}

/** `unitsPerMetre`: his rest place's units in a metre (his mesh's own); `posedUnitsPerMetre`: what his drawn surface is in. */
export function skinDetailUniforms(map: THREE.Texture, unitsPerMetre: number, posedUnitsPerMetre: number, d = SKIN_DETAIL, rest: { min: number; max: number } | null = null): SkinDetailUniforms {
  // (the body's height in its rest place: its face eased off from its neck up; without one, nothing eased)
  const H = rest ? rest.max - rest.min : 0, from = rest ? rest.min + d.faceFrom * H : 1e9, to = rest ? rest.min + d.faceTo * H : 2e9;
  return {
    skinDetailMap: { value: map },
    skinDetailTile: { value: d.tileM * unitsPerMetre },
    skinDetailDepth: { value: d.depthM * posedUnitsPerMetre },
    skinDetailCavity: { value: d.cavity },
    skinOwnMap: { value: null },
    skinOwnDepth: { value: d.ownDepthM * posedUnitsPerMetre },
    skinOwnLoaded: { value: 0 },
    skinFace: { value: new THREE.Vector3(from, to, d.face) },
    skinNipples: { value: [new THREE.Vector4(), new THREE.Vector4()] },
    skinNippleRelief: { value: new THREE.Vector2(1, 0) },
  };
}

/** A body's own height map, laid as its skin picture is (`like`), and the uniforms told it is in. */
export function wearOwnHeight(u: SkinDetailUniforms, t: THREE.Texture, like: THREE.Texture | null): void {
  t.colorSpace = THREE.NoColorSpace;
  if (like) { t.flipY = like.flipY; t.channel = like.channel; t.wrapS = like.wrapS; t.wrapT = like.wrapT; }
  t.needsUpdate = true;
  u.skinOwnMap.value = t; u.skinOwnLoaded.value = 1;
}

/** The tile itself: repeated, mipmapped, read as numbers (not a colour). */
export function prepareSkinDetailMap(t: THREE.Texture): THREE.Texture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export const SKIN_DETAIL_VERTEX = /* glsl */ `
varying vec3 vSkinRest;
varying vec3 vSkinRestN;`;

export const SKIN_DETAIL_FRAGMENT = /* glsl */ `
uniform sampler2D skinDetailMap, skinOwnMap;
uniform float skinDetailTile, skinDetailDepth, skinDetailCavity, skinOwnDepth, skinOwnLoaded;
uniform vec3 skinFace;
uniform vec4 skinNipples[ 2 ];
uniform vec2 skinNippleRelief;
float skinDetailHeight() {
  vec3 w = pow( abs( normalize( SKIN_REST_N ) ), vec3( 4.0 ) );
  w /= max( 1e-5, w.x + w.y + w.z );
  vec3 p = SKIN_REST / skinDetailTile;
  return texture2D( skinDetailMap, p.zy ).r * w.x + texture2D( skinDetailMap, p.xz ).r * w.y + texture2D( skinDetailMap, p.xy ).r * w.z;
}
vec3 skinDetailBend( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = dFdx( surf_pos ), vSigmaY = dFdy( surf_pos );
  vec3 R1 = cross( vSigmaY, surf_norm ), R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}`;

export const SKIN_DETAIL_APPLY = /* glsl */ `
// her nipples flat (NIPPLES under 100%): her normal map's relief over each areola eased toward her skin's smooth facing
if ( skinNippleRelief.x < 1.0 ) {
  float nipM = 0.0;
  for ( int i = 0; i < 2; i++ ) nipM = max( nipM, 1.0 - smoothstep( skinNipples[ i ].w, skinNipples[ i ].w + skinNippleRelief.y, length( SKIN_REST - skinNipples[ i ].xyz ) ) );
  normal = normalize( mix( nonPerturbedNormal, normal, mix( 1.0, skinNippleRelief.x, nipM * ( 1.0 - SKIN_COVER ) ) ) );
}
if ( skinDetailDepth > 0.0 || skinOwnDepth > 0.0 ) {
  float skinH = skinDetailHeight();
  float skinBare = ( 1.0 - SKIN_COVER ) // (none of it under her paint: painted cloth is cloth)
    * mix( 1.0, skinFace.z, smoothstep( skinFace.x, skinFace.y, SKIN_REST.y ) ); // (and less of it on her face)
  vec2 skinDH = vec2( dFdx( skinH ), dFdy( skinH ) ) * skinDetailDepth * skinBare;
#ifdef USE_MAP
  // her own skin picture's depth (the lab's Convert mode), read where her colour is
  if ( skinOwnDepth > 0.0 && skinOwnLoaded > 0.5 ) { float skinO = texture2D( skinOwnMap, vMapUv ).r; skinDH += vec2( dFdx( skinO ), dFdy( skinO ) ) * skinOwnDepth * skinBare; }
#endif
  normal = skinDetailBend( - vViewPosition, normal, skinDH, faceDirection );
  diffuseColor.rgb *= 1.0 - skinDetailCavity * skinBare * clamp( ( 0.42 - skinH ) * 3.0, 0.0, 1.0 ); // (its pits alone: the mean of it stays his own colour)
}`;

/** A skin's material given the detail (his, or hers once her skin's program is on it: put this on after it). */
export function patchSkinDetail(material: THREE.MeshStandardMaterial, u: SkinDetailUniforms): void {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    // HER SKIN'S PROGRAM (fabricMaterial.ts) already carries her rest place and its normal to each pixel (`vFabricPos`,
    // `vFabricNrm`): read those, and add nothing to a vertex stage that has every attribute a phone gives it. Otherwise
    // (his) two varyings of its own, from his rest place and normal.
    const fabric = /varying vec3 vFabricPos;/.test(shader.fragmentShader) && /varying vec3 vFabricNrm;/.test(shader.fragmentShader);
    if (!fabric) shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${SKIN_DETAIL_VERTEX}`)
      .replace(/void main\(\)\s*\{/, (m) => `${m}\n  vSkinRest = position; vSkinRestN = normal;`);
    const painted = fabric && /float fabricMatte/.test(shader.fragmentShader);
    const rest = (fabric ? '#define SKIN_REST vFabricPos\n#define SKIN_REST_N vFabricNrm' : `${SKIN_DETAIL_VERTEX}\n#define SKIN_REST vSkinRest\n#define SKIN_REST_N vSkinRestN`) + `\n#define SKIN_COVER ${painted ? 'fabricMatte' : '0.0'}`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${rest}${SKIN_DETAIL_FRAGMENT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${SKIN_DETAIL_APPLY}`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|skinDetail`;
  material.userData.skinDetail = u;
  material.needsUpdate = true;
}
