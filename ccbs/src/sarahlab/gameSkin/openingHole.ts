/**
 * THE GAME SKIN GIVES WAY ROUND HER OPENING (Phase B; Joshua, 2026-11-28, of the two game skins: births "on both"). Her
 * opening is the room's own rebuilt area (vulvaMesh.ts: cut out of her skin's draw and made from her own skin, finer,
 * to be able to open, dome and stretch round a crowning head), and the game skins are laid closed over it. So while a game
 * skin is worn the room draws, inside ONE REGION ROUND HER OPENING, what it draws on her full skin there -- the area, the
 * skin drawn behind it, and her own skin round it -- and the game skin everywhere else: each pixel of her own skin is
 * drawn only inside the region, each of the game skin's only outside it, both told by the same test on the place the
 * pixel is on her REST skin, so the two meet on one line with neither a gap nor an overlap between them.
 *
 * The region is a box in the frame her opening's area is laid out in (vulvaPatch.ts `laidOut`: across her, `u`; round
 * the middle her cleft runs round, `s`, at that middle's distance; how far from it, `r`), the area's own extent in each and
 * `OPENING_HOLE.margin` more. Pure: the numbers, a test on the CPU for the tests, and the lines a shader is given.
 */
import * as THREE from 'three';
import { BIRTH_AREA } from '../birthArea';

/**
 * How far past her opening's area the region reaches, each way; and how much further her own skin is drawn past it, under
 * the game skin (metres; GAME TUNING). Told by one line alone, the two skins left a crack along it wherever the game skin
 * lies a fraction of a millimetre inside hers -- dark dashes across her lower belly and her seat (MEASURED 2026-11-29, the
 * 20k standing): over `overlap` both are drawn, and her own skin is seen (the room holds the game skin a little behind it
 * there: left to the depth test the band was a mottle of both).
 */
export const OPENING_HOLE = Object.freeze({ margin: 0.015, overlap: 0.01 });

/** The middle her cleft runs round as an angle (radians; vulvaPatch.ts's `MIDDLE`). */
export const HOLE_MIDDLE = (((BIRTH_AREA.front + BIRTH_AREA.back) / 2) * Math.PI) / 180;

export interface OpeningHole {
  /** the middle her cleft runs round (rest metres) */
  readonly centre: { readonly y: number; readonly z: number };
  /** across her: its middle and half its width; round her cleft: from, to; out from its middle: from, to (rest metres) */
  readonly u: readonly [number, number];
  readonly s: readonly [number, number];
  readonly r: readonly [number, number];
}

/** A point of her rest frame (metres) laid out as her opening's area is: across her, round her cleft, out from its middle. */
export function holeFrame(x: number, y: number, z: number, centre: { y: number; z: number }): [number, number, number] {
  const dy = y - centre.y, dz = z - centre.z;
  let a = Math.atan2(dz, -dy) - HOLE_MIDDLE;
  a -= 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return [x, BIRTH_AREA.centreUp * a, Math.hypot(dy, dz)];
}

/**
 * The region round her opening's area: `rest` her points in her rest frame (metres, three a point), `area` the area's own
 * triangles of her skin (vulvaPatch.ts `VulvaBake.area`), `centre` the middle her cleft runs round. Null with no area.
 */
export function openingHole(rest: ArrayLike<number>, area: ArrayLike<number>, centre: { y: number; z: number }, margin = OPENING_HOLE.margin): OpeningHole | null {
  if (!area.length) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < area.length; k++) {
    const v = area[k], f = holeFrame(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2], centre);
    for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], f[c]); hi[c] = Math.max(hi[c], f[c]); }
  }
  return {
    centre: { y: centre.y, z: centre.z },
    u: [(lo[0] + hi[0]) / 2, (hi[0] - lo[0]) / 2 + margin],
    s: [lo[1] - margin, hi[1] + margin],
    r: [Math.max(0, lo[2] - margin), hi[2] + margin],
  };
}

/** Whether a point of her rest frame (metres) is inside the region: what the shader tells, for the tests and the CPU. */
export function inOpeningHole(h: OpeningHole, x: number, y: number, z: number, grow = 0): boolean {
  const [u, s, r] = holeFrame(x, y, z, h.centre);
  return Math.abs(u - h.u[0]) < h.u[1] + grow && s > h.s[0] - grow && s < h.s[1] + grow && r > h.r[0] - grow && r < h.r[1] + grow;
}

/** The region's numbers as the shader reads them: (centre y, centre z, middle, its distance), (u mid, u half, s from, s to), (r from, r to). */
export function holeUniformValues(h: OpeningHole): { a: [number, number, number, number]; b: [number, number, number, number]; c: [number, number] } {
  return { a: [h.centre.y, h.centre.z, HOLE_MIDDLE, BIRTH_AREA.centreUp], b: [h.u[0], h.u[1], h.s[0], h.s[1]], c: [h.r[0], h.r[1]] };
}

/**
 * The shader's lines (GLSL): its uniforms and `gameHoleIn(vec3 place)`, the place in the mesh's own units taken into her
 * rest frame by `gameHoleToRest`. A pixel is kept by `keep`: her own skin's inside the region, the game skin's outside.
 */
export const OPENING_HOLE_GLSL = `
uniform float gameHoleOn;
uniform mat4 gameHoleToRest;
uniform vec4 gameHoleA;
uniform vec4 gameHoleB;
uniform vec2 gameHoleC;
bool gameHoleIn(vec3 place, float grow) {
  vec3 p = (gameHoleToRest * vec4(place, 1.0)).xyz;
  float dy = p.y - gameHoleA.x, dz = p.z - gameHoleA.y;
  float a = atan(dz, -dy) - gameHoleA.z;
  a -= 6.283185307179586 * floor((a + 3.141592653589793) / 6.283185307179586);
  float s = gameHoleA.w * a, r = length(vec2(dy, dz));
  return abs(p.x - gameHoleB.x) < gameHoleB.y + grow && s > gameHoleB.z - grow && s < gameHoleB.w + grow && r > gameHoleC.x - grow && r < gameHoleC.y + grow;
}
`;

/** The uniforms one region is told by: her own skin's material and the game skin's share one set. */
export interface OpeningHoleUniforms {
  gameHoleOn: { value: number };
  gameHoleToRest: { value: THREE.Matrix4 };
  gameHoleA: { value: THREE.Vector4 };
  gameHoleB: { value: THREE.Vector4 };
  gameHoleC: { value: THREE.Vector2 };
}
export function openingHoleUniforms(): OpeningHoleUniforms {
  return { gameHoleOn: { value: 0 }, gameHoleToRest: { value: new THREE.Matrix4() }, gameHoleA: { value: new THREE.Vector4() }, gameHoleB: { value: new THREE.Vector4() }, gameHoleC: { value: new THREE.Vector2() } };
}
export function setOpeningHole(u: OpeningHoleUniforms, h: OpeningHole | null, toRest: THREE.Matrix4): void {
  u.gameHoleOn.value = h ? 1 : 0;
  if (!h) return;
  const v = holeUniformValues(h);
  u.gameHoleToRest.value.copy(toRest); u.gameHoleA.value.fromArray(v.a); u.gameHoleB.value.fromArray(v.b); u.gameHoleC.value.fromArray(v.c);
}

/** The game skin's own place on her rest skin, an attribute of its own (her mesh's units): `gameRest`. */
export const GAME_REST_ATTRIBUTE = 'gameRest';

/**
 * Lay the region on a material. `keep` 'inside': her own skin (out to `OPENING_HOLE.overlap` past it), whose rest place her skin's program already carries to each
 * pixel (`vFabricPos`, fabricMaterial.ts: the program must be on her -- `ensureSkinFabric`); 'outside': the game skin, its
 * rest place its own attribute (`GAME_REST_ATTRIBUTE`). With `gameHoleOn` at 0 nothing is left out.
 */
export function patchOpeningHole(material: THREE.Material, u: OpeningHoleUniforms, keep: 'inside' | 'outside'): void {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    let place = 'vFabricPos';
    if (keep === 'outside') {
      place = 'vGameRest';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 ${GAME_REST_ATTRIBUTE};\nvarying vec3 vGameRest;`)
        .replace(/void main\(\)\s*\{/, (m) => `${m}\n  vGameRest = ${GAME_REST_ATTRIBUTE};`);
    } else if (!/varying vec3 vFabricPos;/.test(shader.fragmentShader)) return; // (no rest place to tell by: all of it kept)
    const test = keep === 'inside' ? `!gameHoleIn(${place}, ${OPENING_HOLE.overlap.toFixed(4)})` : `gameHoleIn(${place}, 0.0)`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${keep === 'outside' ? 'varying vec3 vGameRest;\n' : ''}${OPENING_HOLE_GLSL}`)
      .replace(/void main\(\)\s*\{/, (m) => `${m}\n  if (gameHoleOn > 0.5 && ${test}) discard;`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|openingHole-${keep}`;
  material.needsUpdate = true;
}
