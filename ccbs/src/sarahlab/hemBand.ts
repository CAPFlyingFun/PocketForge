/**
 * A PAINTED SHIRT'S HEM BAND, MADE OF HER OWN SKIN'S POINTS (Joshua, 2026-12-15: "I was talking about adding our bottom
 * shirt 👚 hems back… but make it follow the skins points as like time, was offset (off the body around the belly) when
 * looking at an angle, but straight on was good"; "let's add the painted hems back").
 *
 * Until 2026-11-24 a painted shirt's hem was its drape's band (`tunicDrape.ts`, `PAINTED_SHIRT_DRAPE` 'band'): a sheet laid
 * in level slices round an outline of her, which spanned her hollows -- and where her bump meets her flanks it spanned the
 * hollow between them, standing off her there, seen from an angle. Since then the hem is painted on her skin
 * (`FabricCut.skinHem`), its stitched band a shade darker inside it (`topCut.SHIRT_HEM_BAND`).
 *
 * THIS BAND IS HER OWN TRIANGLES under that painted band, carried a little out along her own facing: each of its points is
 * one of hers -- where her shapes and morphs put it, with her bones' weights, her springs' weights and her baby's push --
 * so it lies on her at every size of belly, in every pose, from every side. Its edges are the painted hem's own, drawn
 * for each pixel by the same numbers her skin reads (her rest height, her slip off her frame, her pulled slip:
 * `fabricMaterial.ts` `fabricCutAt`), so it stands exactly over the painted band; under it, her skin's paint is as it was.
 * Its bottom edge is lit as a hem's fold turns under (`HEM_BAND.roll`).
 *
 * ACROSS A GROOVE OF HERS IT SPANS FLAT, AS CLOTH DOES (Joshua, 2026-12-15, of it dipping into the top of her cleft at her
 * back: "Yes, span the groove, but need to make sure the front and back look good standing to sitting"; `HEM_SPAN`). Where
 * she is, as her bones pose her now: at each height along the hem (by the level line), her cross-section square to the way
 * the hem rises behind her, and the CONVEX OUTLINE round it -- a taut band. Each point under a side of the outline that
 * bridges a hollow a centimetre deep and more (`groove`: her seat on a stool, the front of her hips are left as they are)
 * goes out to that side, square to it -- all of a groove's points the same way, so its walls never cross -- and they are
 * spread evenly along it (`spread`: squeezed together, some of their triangles turned over). It is lit as her skin faces at
 * the groove's two lips (`lit`: lit by its own slope it caught the light in a white patch). Its hem across the groove is the
 * LEVEL line (her skin's dips into the groove, and on the span its points sit side by side: its edge in teeth from 100%),
 * carried to meet her skin's line beside it (`anchor`); and her triangles about its hem are taken a few rings past the
 * shirt's paint a point (`HEM_BAND.coverRings`), or the span's edge was the ragged end of its triangles. Over its stitched
 * band it spans whole and above it eases back onto her over `above` (drawn on past its band, in the shirt's own fabric,
 * where it is lifted; never its underside). Behind her at every size of belly (`back`: near her back -- the
 * band's middle moves forward with her bump, and the skin between her thighs was spanned in a sling); in front only while
 * her hem is level (`fabricMaterial.skinHemShare`). Worked out in her posed frame and taken back to her bind pose through
 * each point's own bones, and laid again as her bones turn against her hips (seated, as she sits; walking, at most every
 * `HEM_BAND.rebuildMs`). Its fold turns by the level line's rise, laid with each point (told from the pixels' slopes, at
 * her big bellies it was in dashes). HER SKIN UNDER THE SPAN IS BARE OF THE SHIRT'S PAINT where it stands `bare` off her
 * (Joshua, 2026-12-16: "remove the painted part under the hem… It looks weird with both"; `bareUnder`, laid on her skin by
 * the panel as a shirt's drape's "hangs clear of her" was, `fabricMaterial.setHang`): seen from below, her skin in the
 * groove under it was the shirt down to its hem -- a tongue of shirt under the span's own hem -- and is what she wears under
 * the shirt now.
 *
 * It is laid again when her shape, her bones' weights or her slips change (`reshape`, and the versions of what it copies),
 * at most every `HEM_BAND.rebuildMs`. All its numbers are GAME TUNING but where said.
 */
import * as THREE from 'three';
import { jiggleOf, patchJiggle, JIGGLE_ATTRIBUTE, PUSH_ATTRIBUTE, type Jiggle } from './softBody';
import { AUX_ATTRIBUTE, LOW_SLIP_ATTRIBUTE, SKIN_HEM_ROUND, skinHemDistance } from './fabricMaterial';

/** GAME TUNING. */
export const HEM_BAND = {
  /** Laid again at most this often while what it copies is changing (ms). */
  rebuildMs: 200,
  /** How far past the painted band's top it is drawn (a share of the seam's half width, past the seam itself): the seam line is whole on it. */
  seamPast: 2,
  /** Her triangles kept round its edges (her mesh's units, about a metre's): the hem is drawn for each pixel, her points' numbers are a triangle's corners. */
  margin: 0.012,
  /** Its fold: over this much of its bottom (metres) it is lit as turning under, at most this far (radians). */
  roll: { m: 0.0025, rad: 0.6 },
  /** Rings of her triangles about its hem past the shirt's paint a point that it is laid on (its edge is drawn by the hem). */
  coverRings: 4,
};

/** Across a groove of hers it spans flat (GAME TUNING; metres but where said). A probe may change them (`HemBand.span`). */
export const HEM_SPAN = Object.freeze({
  on: true,
  /** Its heights along the hem, this far apart: at each, her cross-section and the taut outline round it. */
  step: 0.002,
  /** The most it stands off her. */
  most: 0.06,
  /** It spans whole over this share of its stitched band from its hem, and from there eases back onto her over `above`
   *  (drawn on past its band in the shirt's fabric where it is lifted). */
  full: 1,
  above: 0.06,
  /** Only a hollow this deep (the most it lifts a place under one side of the outline) is spanned: from the first, all of
   *  it by the second (metres). Shallower ones it lies in (her seat on a stool, the front of her hips): spanned, it slid
   *  along her by a few millimetres there, into her skin in patches. */
  groove: [0.008, 0.016] as readonly [number, number],
  /** Behind her is within the first of the back of her (as she rests), and none of it past the second (metres): spanned at
   *  every size of belly there. In front only while her hem is level (`fabricMaterial.skinHemShare`). */
  back: [0.08, 0.12] as readonly [number, number],
  /** Its points across a groove spread evenly along the outline: so many rounds, each so much of the way to its
   *  neighbours' middle. */
  spread: [40, 0.5] as readonly [number, number],
  /** Its hem across a groove meets her skin's beside it: taken from her places within this of the hem (metres). */
  anchor: 0.006,
  /** Lit as the outline it spans faces, from the first lift to the second (metres); under it, as her skin faces. */
  lit: [0.003, 0.012] as readonly [number, number],
  /** Her skin under it, where it stands the first this far off her (metres), is bare of the shirt's paint (`bareUnder`;
   *  Joshua, 2026-12-16: "remove the painted part under the hem… It looks weird with both" -- seen from below, her skin in
   *  the groove under the span was painted in the shirt down to its hem, a tongue of shirt under the span's own hem).
   *  Over its ease the second, from its band's top all of it the third up: where it eases back onto her, her skin's own
   *  roundness stands through it between its points by a few millimetres, and at 3 mm her bare skin showed there in specks
   *  (MEASURED 2026-12-16, 0%: at 6 mm none; at 6 mm all over, chips of the shirt under its hem at the groove's lips). */
  bare: [0.003, 0.008, 0.015] as readonly [number, number, number],
  /** A lift under this is none (her skin's own unevenness round a convex run of her). */
  least: 0.0005,
  /** It spans as far as she stands (`FabricHooks.standing`): none at the first, all of it from the second. Half-way down to
   *  a seat her cheeks lean across its rows and the span lifted the skin beside her groove too, in patches. */
  stand: [0.7, 0.95] as readonly [number, number],
  /** Laid again when a bone carrying it has turned more than this (a rotation's element) or moved this far against her hips. */
  turn: 0.05,
  shift: 0.01,
});
export type HemSpan = { -readonly [K in keyof typeof HEM_SPAN]: (typeof HEM_SPAN)[K] };

/** What it is worn for: the painted shirt's hem as her skin's shader reads it. */
export interface HemBandSpec {
  /** The hem's height on her rest skin (her units): `FabricCut.limb[2]`. */
  readonly hemY: number;
  /** Its stitched band's depth (her units); 0, none (the ringer's): the band is still laid, `plain` deep, with no shade or seam. */
  readonly band: number;
  /** Laid this deep when it has no stitched band of its own (her units). */
  readonly plain: number;
  /** How much darker its band is, and its seam: how dark and its half width (her units). */
  readonly shade: number;
  readonly seam: readonly [number, number];
  /** How far out along her facing it stands (her units): a sweater's turned hem more than a flat one (`tunicDrape.HEM_LIFT_*`). */
  readonly lift: number;
  /** Her units a metre. */
  readonly unitsPerMetre: number;
}

/** Per vertex: rest height, slip off her frame (y), her pulled slip (y). */
const HEM_PLACE = 'hemPlace';
/** Per vertex: how far it is lifted across a groove of hers (her units): drawn on past its band where it is. */
const HEM_SPANNED = 'hemSpan';
/** Per vertex: the way the hem rises over it, in her bind pose (its fold turns away from it). */
const HEM_UP = 'hemUp';
/** A lift under this (her units) draws nothing past its band. */
const SPAN_SHOWN = 1e-4;
/** Her bare skin's versions, one count for every band (a band made again for another body never repeats one). */
let underVersions = 0;

export class HemBand {
  readonly mesh: THREE.SkinnedMesh;
  private spec: HemBandSpec | null = null;
  private covered: ((v: number) => number) | null = null;
  private dirty = true;
  private layDirty = false;
  private lastBuild = -Infinity;
  /** Her vertex for each of its points, and how many it has now. */
  private source = new Int32Array(0);
  private count = 0;
  private triangles = 0;
  /** What it was laid from: her morphs' weights, and her attributes' versions. */
  private builtWeights: number[] = [];
  private builtVersions = '';
  /** Her drawn triangles round each of her points (built once for an index). */
  private adjIndex: ArrayLike<number> | null = null;
  private adjStart = new Int32Array(0);
  private adjTri = new Int32Array(0);
  /** Each of her points' first copy at its rest place (the copies along her texture's seams: one point). */
  private weld: Int32Array | null = null;
  /** What `choose` found, for `lay`: each point's place and facing as her shapes put it, and how far over the hem it is. */
  private shapedOf = new Float32Array(0);
  private facingOf = new Float32Array(0);
  private hdOf = new Float32Array(0);
  /** Each point's slip off her frame (the level line's), and how far her skin's line is from the level one there. */
  private levelOf = new Float32Array(0);
  private skinOver = new Float32Array(0);
  /** Its points as one per place (`rep` of each; `reps` the first of each). */
  private rep = new Int32Array(0);
  private reps = new Int32Array(0);
  /** Each place's neighbours along its triangles (places), for spreading a span's points evenly across a groove. */
  private nbStart = new Int32Array(0);
  private nb = new Int32Array(0);
  /** The bones that carry it, and how they stood against the first of them when it was last laid. */
  private carriers: number[] = [];
  private carriedAt = new Float32Array(0);
  /** A probe's: how far it stands (multiplies the spec's lift), and its fold on or off. */
  tune = { lift: 1, roll: 1 };
  /** Its span across her grooves (a probe may change it). */
  span: HemSpan = { ...HEM_SPAN };
  /** For a probe: what its span did when last laid (`bare`: her points left bare of the shirt's paint under it). */
  private spanned = { points: 0, most: 0, ms: 0, lays: 0, bare: 0 };
  /** Her skin under its span (`bareUnder`), one a point of hers, and its version (new whenever it is laid with any bare). */
  private underOf: Float32Array | null = null;
  private underLifts = new Float32Array(0);
  private underBare = new Float32Array(0);
  private underAny = false;
  underVersion = 0;
  /** Her skin bare of the shirt's paint under its span, for her skin's shader (`fabricMaterial.setHang`); null where none is. */
  get under(): Float32Array | null { return this.spec && this.underAny ? this.underOf : null; }
  private readonly uniforms = {
    hemBandAt: { value: new THREE.Vector4(0, 0, 0, 0) },
    hemBandShade: { value: new THREE.Vector4(0, 0, 0, 0) },
    hemBandRoll: { value: new THREE.Vector2(0, 0) },
    // (how much of the hem is the line on her skin: `fabricMaterial.SKIN_HEM_BELLY`)
    hemBandSkin: { value: 1 },
    // how far past its band it is drawn where it is lifted (her units)
    hemBandAbove: { value: 0 },
    // lifted this far (her units), its hem is the level one
    hemBandLevel: { value: 1 },
  };

  constructor(private readonly body: THREE.SkinnedMesh) {
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true });
    this.mesh = new THREE.SkinnedMesh(geometry, material);
    this.mesh.name = 'hemBand';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    body.add(this.mesh);
    this.mesh.bindMode = body.bindMode;
    this.mesh.bind(body.skeleton, body.bindMatrix);
    this.allocate(4096);
  }

  /** The shirt's hem, or null to take it off; and how much of the shirt's paint each of her vertices has. */
  wear(spec: HemBandSpec | null, covered: ((v: number) => number) | null = null): void {
    const was = this.spec;
    this.spec = spec;
    this.covered = covered;
    if (!spec) { this.mesh.visible = false; return; }
    if (!was || was.hemY !== spec.hemY || was.band !== spec.band || was.lift !== spec.lift || was.plain !== spec.plain) this.dirty = true;
    const deep = spec.band > 0 ? spec.band : spec.plain;
    this.uniforms.hemBandAt.value.set(spec.hemY, deep, deep + spec.seam[1] * (1 + HEM_BAND.seamPast), spec.band > 0 ? 1 : 0);
    this.uniforms.hemBandShade.value.set(spec.shade, spec.seam[0], spec.seam[1], SKIN_HEM_ROUND);
    this.uniforms.hemBandRoll.value.set(HEM_BAND.roll.m * spec.unitsPerMetre, HEM_BAND.roll.rad * this.tune.roll);
    this.uniforms.hemBandLevel.value = 0.002 * spec.unitsPerMetre;
    this.uniforms.hemBandAbove.value = this.span.on ? this.reachAbove(spec) : 0;
  }

  /** How much of the hem is the line on her skin (`fabricMaterial.skinHemShare` of her belly), as her skin's shader has it. */
  setShare(share: number): void {
    if (share === this.uniforms.hemBandSkin.value) return;
    this.uniforms.hemBandSkin.value = share;
    this.dirty = true;
  }

  /**
   * How much she stands on her feet (`FabricHooks.standing`): it spans her grooves that much. Seated its hem is under her on
   * the seat, and spanned there the hollow between her seat and the stool showed in a patch of shade.
   */
  setStanding(share: number): void {
    const s = Math.min(1, Math.max(0, share));
    if (Math.abs(s - this.standing) < 0.02 && !(s === 0 && this.standing > 0) && !(s === 1 && this.standing < 1)) return;
    this.standing = s;
    this.layDirty = true;
  }
  private standing = 1;

  /** Her shape has changed: laid again at the next frame (at most every `HEM_BAND.rebuildMs`). */
  reshape(): void { this.dirty = true; }

  /**
   * Its material: the shirt's fabric (`fabricMaterial.setFabricLayer`, done by the panel) and, over it, its edges and its
   * fold. Call after anything that dresses the material.
   */
  dressed(): void {
    const m = this.mesh.material as THREE.MeshStandardMaterial & { __hemBand?: boolean };
    if (!m.transparent) { m.transparent = true; m.needsUpdate = true; }
    m.depthWrite = true;
    // its underside is never drawn: as she sits down, triangles of the span's ease turned over and their undersides showed
    // in dark patches; from under its hem its outer face is what is seen
    if (m.side !== THREE.FrontSide) { m.side = THREE.FrontSide; m.needsUpdate = true; }
    // drawn over her skin, which lies a hair under it at its top
    m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4;
    if (m.__hemBand) return;
    m.__hemBand = true;
    const previous = m.onBeforeCompile, key = m.customProgramCacheKey, u = this.uniforms;
    m.onBeforeCompile = function (shader, renderer) {
      previous?.call(this, shader, renderer);
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 ${HEM_PLACE};\nattribute float ${HEM_SPANNED};\nattribute vec3 ${HEM_UP};\nvarying vec3 vHemPlace;\nvarying float vHemSpan;\nvarying vec3 vHemUp;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHemPlace = ${HEM_PLACE};\nvHemSpan = ${HEM_SPANNED};`)
        // the way the hem rises, carried by her bones as her facing is, into the camera's frame
        .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
  vec3 hemUpO = ${HEM_UP};
  #ifdef USE_SKINNING
    hemUpO = vec4(skinMatrix * vec4(hemUpO, 0.0)).xyz;
  #endif
  vHemUp = normalMatrix * hemUpO;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHemPlace;\nvarying float vHemSpan;\nvarying vec3 vHemUp;\nuniform vec4 hemBandAt;\nuniform vec4 hemBandShade;\nuniform vec2 hemBandRoll;\nuniform float hemBandSkin;\nuniform float hemBandAbove;\nuniform float hemBandLevel;')
        // how far over the painted shirt's hem this pixel is, exactly as her skin reads it (fabricMaterial.ts fabricCutAt,
        // a painted shirt's: the higher of its two places, rounded where they cross); drawn from the hem to past its seam,
        // and on past it where it spans a groove. Across a groove its hem is the level one: her
        // skin's line dips into the groove, and on the span its points sit side by side -- the edge in teeth at 100% and over
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  bool hemSpans = vHemSpan > ${SPAN_SHOWN.toExponential()};
  float hemK = max(hemBandShade.w - abs(vHemPlace.z - vHemPlace.y), 0.0) / hemBandShade.w;
  float hemD = vHemPlace.x + mix(vHemPlace.y, max(vHemPlace.y, vHemPlace.z) + hemK * hemK * hemBandShade.w * 0.25, hemBandSkin * (1.0 - smoothstep(0.0, hemBandLevel, vHemSpan))) - hemBandAt.x;
  float hemA = max(fwidth(hemD) * 0.75, 1e-7);
  float hemTop = hemBandAt.z + (hemSpans ? hemBandAbove : 0.0);
  float hemCover = smoothstep(-hemA, hemA, hemD) * (1.0 - smoothstep(hemTop - hemA, hemTop + hemA, hemD));
  if (hemCover <= 0.002) discard;`)
        // its stitched band a shade darker and its seam, as her skin's (fabricMaterial.ts band())
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (hemBandAt.w > 0.5) {
    float hemIn = 1.0 - smoothstep(hemBandAt.y - hemA, hemBandAt.y + hemA, hemD);
    diffuseColor.rgb *= 1.0 - hemBandShade.x * hemIn;
    diffuseColor.rgb *= 1.0 - hemBandShade.y * (1.0 - smoothstep(hemBandShade.z, hemBandShade.z + hemA, abs(hemD - hemBandAt.y)));
  }
  diffuseColor.a *= hemCover;`)
        // its fold: over its bottom few millimetres it turns under, lit as facing down along her (the way the hem rises over
        // each point, laid with it: told from the pixels' slopes, at her big bellies it broke into dashes a triangle long)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (hemBandRoll.y > 0.0) {
    vec3 hemUp = vHemUp - dot(vHemUp, normal) * normal;
    float hemUl = length(hemUp), hemT = clamp(1.0 - hemD / hemBandRoll.x, 0.0, 1.0), hemTurn = hemBandRoll.y * hemT * hemT;
    if (hemUl > 0.0 && hemTurn > 0.0) normal = normalize(normal * cos(hemTurn) - (hemUp / hemUl) * sin(hemTurn));
  }`);
    };
    m.customProgramCacheKey = function () { return `${key.call(this)}|hem-band-v4`; };
    m.needsUpdate = true;
  }

  /** Once a frame: laid again if what it copies has changed (or, spanning, her bones have turned), and her baby's push carried over. */
  update(now = performance.now()): void {
    if (!this.spec) return;
    if (!this.dirty && this.changed()) this.dirty = true;
    if (!this.dirty && !this.layDirty && this.span.on && this.moved()) this.layDirty = true;
    if ((this.dirty || this.layDirty) && now - this.lastBuild >= HEM_BAND.rebuildMs) {
      this.lastBuild = now;
      if (this.dirty) this.build(); else this.lay();
      this.dirty = false; this.layDirty = false;
    }
    this.mesh.visible = this.triangles > 0;
    const from = jiggleOf(this.body), to = jiggleOf(this.mesh);
    if (from && to && this.count) {
      const S = this.source, P = to.push, F = from.push;
      for (let i = 0; i < this.count; i++) { const v = S[i] * 3; P[i * 3] = F[v]; P[i * 3 + 1] = F[v + 1]; P[i * 3 + 2] = F[v + 2]; }
      (this.mesh.geometry.getAttribute(PUSH_ATTRIBUTE) as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  /** A probe's: its span's numbers changed (a part of `HEM_SPAN`); laid again at once. */
  setSpan(patch: Partial<HemSpan>): void {
    Object.assign(this.span, patch);
    if (this.spec) this.uniforms.hemBandAbove.value = this.span.on ? this.reachAbove(this.spec) : 0;
    this.dirty = true;
    this.lastBuild = -Infinity;
  }

  /** How far past its band (and its seam) it may be lifted, and so drawn (her units). */
  private reachAbove(spec: HemBandSpec): number {
    const deep = spec.band > 0 ? spec.band : spec.plain;
    return Math.max(0, deep * this.span.full + this.span.above * spec.unitsPerMetre - deep);
  }

  /** For a probe: what it is laid on now. */
  state(): Record<string, unknown> {
    return {
      worn: !!this.spec && this.mesh.visible, points: this.count, triangles: this.triangles, hemY: this.spec?.hemY ?? null,
      band: this.spec?.band ?? null, lift: this.spec ? this.spec.lift * this.tune.lift : null,
      span: { ...this.span }, spanned: { ...this.spanned },
    };
  }

  /** For a probe: its points as laid, in her bind pose (x, y, z, lifted), and her vertex for each. */
  points(): { readonly positions: number[]; readonly spans: number[]; readonly source: number[]; readonly place: number[]; readonly triangles: number[]; readonly posed: number[] } {
    const g = this.mesh.geometry, P = g.getAttribute('position') as THREE.BufferAttribute, H = g.getAttribute(HEM_SPANNED) as THREE.BufferAttribute, HP = g.getAttribute(HEM_PLACE) as THREE.BufferAttribute;
    const positions: number[] = [], spans: number[] = [], source: number[] = [], place: number[] = [], triangles: number[] = [], posed: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < this.count; i++) {
      positions.push(P.getX(i), P.getY(i), P.getZ(i)); spans.push(H.getX(i)); source.push(this.source[i]); place.push(HP.getX(i), HP.getY(i), HP.getZ(i));
      this.mesh.getVertexPosition(i, v); posed.push(v.x, v.y, v.z);
    }
    const I = g.index!;
    for (let t = 0; t < this.triangles * 3; t++) triangles.push(I.getX(t));
    return { positions, spans, source, place, triangles, posed };
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  // ---- inside ----------------------------------------------------------------------------------------------------

  /** Whether her morphs' weights or what it copies of her have moved since it was laid. */
  private changed(): boolean {
    const w = this.body.morphTargetInfluences ?? [];
    if (w.length !== this.builtWeights.length) return true;
    for (let k = 0; k < w.length; k++) if (Math.abs(w[k] - this.builtWeights[k]) > 1e-4) return true;
    return this.versions() !== this.builtVersions;
  }
  private versions(): string {
    const g = this.body.geometry, v = (name: string) => (g.getAttribute(name) as THREE.BufferAttribute | undefined)?.version ?? -1;
    return [v('position'), v('skinWeight'), v('skinIndex'), v('fabricRest'), v('fabricSlip'), v(LOW_SLIP_ATTRIBUTE), v(JIGGLE_ATTRIBUTE), g.index?.version ?? -1].join(',');
  }

  /** How the bones that carry it stand against the first of them (12 numbers a bone), into `out`. */
  private carriedNow(out: Float32Array): void {
    const bones = this.body.skeleton.bones, inv = this.body.skeleton.boneInverses, a = new THREE.Matrix4(), ref = new THREE.Matrix4(), b = new THREE.Matrix4();
    if (!this.carriers.length) return;
    ref.multiplyMatrices(bones[this.carriers[0]].matrixWorld, inv[this.carriers[0]]).invert();
    for (let k = 0; k < this.carriers.length; k++) {
      const i = this.carriers[k];
      b.multiplyMatrices(bones[i].matrixWorld, inv[i]);
      a.multiplyMatrices(ref, b);
      const e = a.elements;
      for (let q = 0; q < 12; q++) out[k * 12 + q] = e[q < 3 ? q : q < 6 ? q + 1 : q < 9 ? q + 2 : q + 3];
    }
  }

  /** Whether a bone that carries it has turned or moved against the first of them since it was laid (its span is her pose's). */
  private moved(): boolean {
    if (!this.carriers.length || !this.spec) return false;
    const now = new Float32Array(this.carriedAt.length);
    this.carriedNow(now);
    const turn = this.span.turn, shift = this.span.shift * this.spec.unitsPerMetre;
    for (let k = 0; k < this.carriers.length; k++) {
      for (let q = 0; q < 9; q++) if (Math.abs(now[k * 12 + q] - this.carriedAt[k * 12 + q]) > turn) return true;
      // (the move as her bind matrix carries it: the rotation parts above are unitless)
      const dx = now[k * 12 + 9] - this.carriedAt[k * 12 + 9], dy = now[k * 12 + 10] - this.carriedAt[k * 12 + 10], dz = now[k * 12 + 11] - this.carriedAt[k * 12 + 11];
      if (Math.hypot(dx, dy, dz) * this.worldUnits > shift) return true;
    }
    return false;
  }
  /** Her local units for one of her bones' world's (her mesh's world scale, inverted): set as it is laid. */
  private worldUnits = 1;

  /** Room for so many points (a fresh geometry: its attributes are made once and refilled while they fit). */
  private allocate(n: number): void {
    const old = this.mesh.geometry, g = new THREE.BufferGeometry();
    const at = (k: number) => new THREE.BufferAttribute(new Float32Array(n * k), k);
    g.setAttribute('position', at(3));
    g.setAttribute('normal', at(3));
    g.setAttribute('fabricRest', at(3));
    g.setAttribute('fabricRestNormal', at(3));
    g.setAttribute(HEM_PLACE, at(3));
    g.setAttribute(HEM_SPANNED, at(1));
    g.setAttribute(HEM_UP, at(3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', at(4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(n * 3), 1));
    g.setDrawRange(0, 0);
    this.mesh.geometry = g;
    old.dispose();
    this.source = new Int32Array(n);
    (this.mesh.userData as { jiggle?: unknown }).jiggle = undefined;
    this.springs();
  }

  /** Her springs and breath (softBody.ts): their weights hers, point for point (`build`), her baby's push carried each frame (`update`). */
  private springs(): void {
    const from = jiggleOf(this.body), g = this.mesh.geometry;
    if (!from || jiggleOf(this.mesh)) return;
    const n = this.source.length;
    g.setAttribute(JIGGLE_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute(PUSH_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    (this.mesh.userData as { jiggle?: Jiggle }).jiggle = { weights: (g.getAttribute(JIGGLE_ATTRIBUTE) as THREE.BufferAttribute).array as Float32Array, uniforms: from.uniforms, push: (g.getAttribute(PUSH_ATTRIBUTE) as THREE.BufferAttribute).array as Float32Array, legs: null };
    patchJiggle(this.mesh.material as THREE.Material, from.uniforms);
  }

  /** Her drawn triangles round each of her points, once for an index. */
  private adjacency(index: ArrayLike<number>, n: number): void {
    if (this.adjIndex === index && this.adjStart.length === n + 1) return;
    const start = new Int32Array(n + 1);
    for (let t = 0; t < index.length; t++) start[index[t] + 1]++;
    for (let v = 0; v < n; v++) start[v + 1] += start[v];
    const fill = start.slice(0, n), tri = new Int32Array(index.length);
    for (let t = 0; t < index.length; t++) tri[fill[index[t]]++] = (t / 3) | 0;
    this.adjIndex = index; this.adjStart = start; this.adjTri = tri;
  }

  /** Laid afresh: her triangles chosen, then laid on her. */
  private build(): void {
    this.choose();
    this.lay();
  }

  /** Which of her triangles it is, its points' numbers that do not change with her pose, and her facing where her shapes put her. */
  private choose(): void {
    const body = this.body, g = body.geometry, spec = this.spec!, n = g.getAttribute('position').count;
    const index = g.index?.array;
    const R = g.getAttribute('fabricRest') as THREE.BufferAttribute | undefined, FS = g.getAttribute('fabricSlip') as THREE.BufferAttribute | undefined;
    const PS = g.getAttribute(LOW_SLIP_ATTRIBUTE) as THREE.BufferAttribute | undefined, AUX = g.getAttribute(AUX_ATTRIBUTE) as THREE.BufferAttribute | undefined;
    this.springs();
    this.builtWeights = Array.from(body.morphTargetInfluences ?? []);
    this.builtVersions = this.versions();
    if (!index || !R) { this.count = 0; this.triangles = 0; this.mesh.geometry.setDrawRange(0, 0); return; }
    // each of her points: how far over the hem it is, as her skin's shader reads it at a corner
    const hd = new Float32Array(n), share = this.uniforms.hemBandSkin.value;
    for (let v = 0; v < n; v++) hd[v] = skinHemDistance(R.getY(v), FS ? FS.getY(v) : 0, PS ? PS.getY(v) : 0, spec.hemY, share);
    // (and by the level line: across a groove its hem is the level one, and picked by her skin's line alone at her big
    // bellies the triangles stopped above it there -- its edge the ragged end of its triangles)
    const level = (v: number) => R.getY(v) + (FS ? FS.getY(v) : 0) - spec.hemY;
    const deep = (spec.band > 0 ? spec.band : spec.plain) + spec.seam[1] * (1 + HEM_BAND.seamPast), margin = HEM_BAND.margin;
    const above = this.span.on ? this.reachAbove(spec) : 0;
    // her triangles round it (never her arm's: a shirt's hem is on her trunk and her hips), under the shirt's paint; spanning,
    // those above it as far as it may be drawn on over a groove
    const around: number[] = [], low: boolean[] = [];
    for (let t = 0; t + 2 < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const la = this.span.on ? level(a) : hd[a], lb = this.span.on ? level(b) : hd[b], lc = this.span.on ? level(c) : hd[c];
      const lo = Math.min(hd[a], hd[b], hd[c], la, lb, lc), hi = Math.max(hd[a], hd[b], hd[c], la, lb, lc);
      if (lo > deep + above + margin || hi < -margin) continue;
      if (AUX && (AUX.getZ(a) > 0.5 || AUX.getZ(b) > 0.5 || AUX.getZ(c) > 0.5)) continue;
      around.push(t); low.push(lo < deep);
    }
    // under the shirt's paint (its value a point), and a few rings of her triangles past it about the hem: her paint a point
    // stops at her skin's line, and across a groove at her big bellies the hem is the level one, under it (picked by her
    // paint alone the triangles stopped above it there -- its edge the ragged end of its triangles)
    let keep = around;
    if (this.covered) {
      const cov = new Map<number, boolean>();
      for (const t of around) for (let q = 0; q < 3; q++) { const v = index[t + q]; if (!cov.has(v)) cov.set(v, this.covered(v) >= 0.5); }
      for (let ring = 0; ring < (this.span.on ? HEM_BAND.coverRings : 0); ring++) {
        const grow: number[] = [];
        around.forEach((t, k) => { if (low[k] && (cov.get(index[t])! || cov.get(index[t + 1])! || cov.get(index[t + 2])!)) grow.push(index[t], index[t + 1], index[t + 2]); });
        for (const v of grow) cov.set(v, true);
      }
      keep = around.filter((t) => cov.get(index[t])! || cov.get(index[t + 1])! || cov.get(index[t + 2])!);
    }
    // its points: hers, once each
    const local = new Map<number, number>();
    for (const t of keep) for (let q = 0; q < 3; q++) { const v = index[t + q]; if (!local.has(v)) local.set(v, local.size); }
    const count = local.size;
    if (count > this.source.length || keep.length * 3 > (this.mesh.geometry.index?.count ?? 0)) this.allocate(Math.ceil(Math.max(count, keep.length) * 1.5) + 64);
    const mg = this.mesh.geometry, S = this.source;
    for (const [v, i] of local) S[i] = v;
    this.count = count;
    // where her shapes and morphs put each of them, and each of hers round them (for her facing there)
    this.adjacency(index, n);
    if (!this.weld || this.weld.length !== n) this.weld = weldOf(R);
    const P = g.getAttribute('position') as THREE.BufferAttribute, morphs = g.morphAttributes.position ?? [], W = body.morphTargetInfluences ?? [], relative = g.morphTargetsRelative;
    const on: number[] = [];
    for (let k = 0; k < morphs.length; k++) if (W[k]) on.push(k);
    const shaped = new Map<number, [number, number, number]>();
    const shapedAt = (v: number): [number, number, number] => {
      let s = shaped.get(v);
      if (s) return s;
      let x = P.getX(v), y = P.getY(v), z = P.getZ(v);
      for (const k of on) {
        const M = morphs[k], w = W[k];
        if (relative) { x += w * M.getX(v); y += w * M.getY(v); z += w * M.getZ(v); }
        else { x += w * (M.getX(v) - P.getX(v)); y += w * (M.getY(v) - P.getY(v)); z += w * (M.getZ(v) - P.getZ(v)); }
      }
      s = [x, y, z]; shaped.set(v, s);
      return s;
    };
    // her facing at each, over all of her drawn triangles round it -- and round every copy of it at her texture's seams
    const W0 = this.weld!, copies = new Map<number, number[]>();
    for (const v of local.keys()) { const r = W0[v]; let l = copies.get(r); if (!l) copies.set(r, (l = [])); l.push(v); }
    if (this.shapedOf.length < count * 3) { this.shapedOf = new Float32Array(this.source.length * 3); this.facingOf = new Float32Array(this.source.length * 3); }
    if (this.hdOf.length < count) { this.hdOf = new Float32Array(this.source.length); this.rep = new Int32Array(this.source.length); this.levelOf = new Float32Array(this.source.length); this.skinOver = new Float32Array(this.source.length); }
    const reps: number[] = [];
    for (const [, vs] of copies) {
      const sum: [number, number, number] = [0, 0, 0];
      // (every copy of the point in her mesh, not only the band's: its far side's triangles are round it too)
      for (const v of vs) for (let j = this.adjStart[v]; j < this.adjStart[v + 1]; j++) {
        const t = this.adjTri[j] * 3, A = shapedAt(index[t]), B = shapedAt(index[t + 1]), C = shapedAt(index[t + 2]);
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
        sum[0] += uy * wz - uz * wy; sum[1] += uz * wx - ux * wz; sum[2] += ux * wy - uy * wx;
      }
      const l = Math.hypot(sum[0], sum[1], sum[2]) || 1, first = local.get(vs[0])!;
      reps.push(first);
      for (const v of vs) {
        const i = local.get(v)!, p = shapedAt(v);
        this.shapedOf.set(p, i * 3);
        this.facingOf[i * 3] = sum[0] / l; this.facingOf[i * 3 + 1] = sum[1] / l; this.facingOf[i * 3 + 2] = sum[2] / l;
        this.hdOf[i] = hd[v];
        this.levelOf[i] = FS ? FS.getY(v) : 0;
        this.skinOver[i] = hd[v] - (R.getY(v) + this.levelOf[i] - spec.hemY);
        this.rep[i] = reps.length - 1;
      }
    }
    this.reps = Int32Array.from(reps);
    // what does not change with her pose: her rest place and facing for its fabric, the hem's numbers, her bones and springs
    const mR = mg.getAttribute('fabricRest') as THREE.BufferAttribute, mRN = mg.getAttribute('fabricRestNormal') as THREE.BufferAttribute, mH = mg.getAttribute(HEM_PLACE) as THREE.BufferAttribute;
    const mSI = mg.getAttribute('skinIndex') as THREE.BufferAttribute, mSW = mg.getAttribute('skinWeight') as THREE.BufferAttribute;
    const RN = g.getAttribute('fabricRestNormal') as THREE.BufferAttribute | undefined, SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight');
    const J = g.getAttribute(JIGGLE_ATTRIBUTE) as THREE.BufferAttribute | undefined, mJ = mg.getAttribute(JIGGLE_ATTRIBUTE) as THREE.BufferAttribute | undefined;
    const carried = new Map<number, number>();
    for (let i = 0; i < count; i++) {
      const v = S[i];
      mR.setXYZ(i, R.getX(v), R.getY(v), R.getZ(v));
      if (RN) mRN.setXYZ(i, RN.getX(v), RN.getY(v), RN.getZ(v)); else mRN.setXYZ(i, this.facingOf[i * 3], this.facingOf[i * 3 + 1], this.facingOf[i * 3 + 2]);
      mH.setXYZ(i, R.getY(v), FS ? FS.getY(v) : 0, PS ? PS.getY(v) : 0);
      for (let q = 0; q < 4; q++) {
        const b = SI.getComponent(v, q), w = SW.getComponent(v, q);
        mSI.setComponent(i, q, b); mSW.setComponent(i, q, w);
        if (w > 0) carried.set(b, (carried.get(b) ?? 0) + w);
      }
      if (J && mJ) mJ.setXYZ(i, J.getX(v), J.getY(v), J.getZ(v));
    }
    // the bones that carry it, the most-carrying first (its span is laid again as they turn against it)
    this.carriers = [...carried.entries()].filter(([, w]) => w > 0.5).sort((a, b) => b[1] - a[1]).map(([b]) => b);
    const I = mg.index!;
    let w = 0;
    for (const t of keep) for (let q = 0; q < 3; q++) I.setX(w++, local.get(index[t + q])!);
    // each place's neighbours along its triangles
    const near: Set<number>[] = Array.from({ length: reps.length }, () => new Set<number>());
    for (const t of keep) {
      const a = this.rep[local.get(index[t])!], b = this.rep[local.get(index[t + 1])!], c = this.rep[local.get(index[t + 2])!];
      near[a].add(b); near[a].add(c); near[b].add(a); near[b].add(c); near[c].add(a); near[c].add(b);
    }
    this.nbStart = new Int32Array(reps.length + 1);
    for (let r = 0; r < reps.length; r++) { near[r].delete(r); this.nbStart[r + 1] = this.nbStart[r] + near[r].size; }
    this.nb = new Int32Array(this.nbStart[reps.length]);
    for (let r = 0; r < reps.length; r++) { let k = this.nbStart[r]; for (const j of near[r]) this.nb[k++] = j; }
    // the way the hem rises over each place (its triangles round it, each by its size), for its fold
    {
      const nR = reps.length, P = new Float64Array(nR * 3), h = new Float64Array(nR), sum = Array.from({ length: nR }, () => new THREE.Vector3()), g1 = new THREE.Vector3();
      // (the level line's: her skin's line wanders a few millimetres from point to point at her big bellies, and its fold,
      // turned by it, was in dashes)
      for (let r = 0; r < nR; r++) { const i = reps[r], v = S[i]; P[r * 3] = this.shapedOf[i * 3]; P[r * 3 + 1] = this.shapedOf[i * 3 + 1]; P[r * 3 + 2] = this.shapedOf[i * 3 + 2]; h[r] = R.getY(v) + (FS ? FS.getY(v) : 0); }
      for (const t of keep) {
        const a = this.rep[local.get(index[t])!], b = this.rep[local.get(index[t + 1])!], c = this.rep[local.get(index[t + 2])!];
        g1.set(0, 0, 0); gradientInto(P, h, a, b, c, g1);
        sum[a].add(g1); sum[b].add(g1); sum[c].add(g1);
      }
      const mU = mg.getAttribute(HEM_UP) as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) { const v = sum[this.rep[i]], l = v.length() || 1; mU.setXYZ(i, v.x / l, v.y / l, v.z / l); }
      mU.needsUpdate = true;
    }
    this.triangles = keep.length;
    mg.setDrawRange(0, w);
    for (const a of [mR, mRN, mH, mSI, mSW, I, ...(mJ ? [mJ] : [])]) a.needsUpdate = true;
  }

  /** Laid on her: out along her facing by its lift, and across her grooves as she is posed now. */
  private lay(): void {
    const spec = this.spec!, count = this.count, mg = this.mesh.geometry;
    if (!count) { this.underAny = false; return; }
    const t0 = performance.now();
    const lift = spec.lift * this.tune.lift;
    const mP = mg.getAttribute('position') as THREE.BufferAttribute, mN = mg.getAttribute('normal') as THREE.BufferAttribute, mS = mg.getAttribute(HEM_SPANNED) as THREE.BufferAttribute;
    const mH = mg.getAttribute(HEM_PLACE) as THREE.BufferAttribute;
    const mR = mg.getAttribute('fabricRest') as THREE.BufferAttribute, mRN = mg.getAttribute('fabricRestNormal') as THREE.BufferAttribute;
    const bg = this.body.geometry, R = bg.getAttribute('fabricRest') as THREE.BufferAttribute, RN = bg.getAttribute('fabricRestNormal') as THREE.BufferAttribute | undefined;
    const sp = this.shapedOf, fa = this.facingOf;
    const across = this.span.on && this.standing > this.span.stand[0] ? this.spanAcross() : null;
    if (!across) { this.spanned.points = 0; this.spanned.most = 0; }
    // across a groove its hem is the level one (the shader), carried over by how far her skin's line is from it at the two
    // sides of the groove, eased across: on the level one alone the span's edge stood 5 mm over her hem beside it at 100%
    const level = this.uniforms.hemBandLevel.value;
    for (let i = 0; i < count; i++) {
      let x = sp[i * 3] + fa[i * 3] * lift, y = sp[i * 3 + 1] + fa[i * 3 + 1] * lift, z = sp[i * 3 + 2] + fa[i * 3 + 2] * lift, h = 0;
      if (across) {
        const r = this.rep[i];
        h = across.lifted[r];
        if (h > 0) { x += across.move[r * 3]; y += across.move[r * 3 + 1]; z += across.move[r * 3 + 2]; }
      }
      mP.setXYZ(i, x, y, z);
      mN.setXYZ(i, fa[i * 3], fa[i * 3 + 1], fa[i * 3 + 2]);
      mS.setX(i, h);
      const t = Math.min(1, Math.max(0, h / level)), k = t * t * (3 - 2 * t);
      mH.setY(i, this.levelOf[i] + (across && k > 0 ? across.over[this.rep[i]] * k : 0));
      // its fabric's weave read where it is laid across a groove (her rest place carried by its move, facing as the span
      // does): read off her rest places it was squeezed into the groove, a zip of knit up the span's middle
      const v = this.source[i];
      if (across && h > 0) {
        const r = this.rep[i];
        mR.setXYZ(i, R.getX(v) + across.move[r * 3], R.getY(v) + across.move[r * 3 + 1], R.getZ(v) + across.move[r * 3 + 2]);
        const bx = RN ? RN.getX(v) : fa[i * 3], by = RN ? RN.getY(v) : fa[i * 3 + 1], bz = RN ? RN.getZ(v) : fa[i * 3 + 2];
        let nx = bx + (across.facing[r * 3] - bx) * k, ny = by + (across.facing[r * 3 + 1] - by) * k, nz = bz + (across.facing[r * 3 + 2] - bz) * k;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        mRN.setXYZ(i, nx, ny, nz);
      } else {
        mR.setXYZ(i, R.getX(v), R.getY(v), R.getZ(v));
        if (RN) mRN.setXYZ(i, RN.getX(v), RN.getY(v), RN.getZ(v)); else mRN.setXYZ(i, fa[i * 3], fa[i * 3 + 1], fa[i * 3 + 2]);
      }
    }
    // lifted across a groove, it is lit as the outline it is laid on faces there (her facing at the two places of hers it
    // spans between), eased in from `HEM_SPAN.lit`: lit by its own slope, the run back into a groove above it caught the
    // light in a patch; lit so where it stands only a little off her, her seat on the stool showed in patches of shade
    if (across && across.points) {
      const from = this.span.lit[0] * spec.unitsPerMetre, to = this.span.lit[1] * spec.unitsPerMetre;
      for (let i = 0; i < count; i++) {
        const r = this.rep[i], h = across.lifted[r];
        if (!(h > from)) continue;
        const t = Math.min(1, (h - from) / (to - from)), k = t * t * (3 - 2 * t);
        let nx = fa[i * 3] + (across.facing[r * 3] - fa[i * 3]) * k, ny = fa[i * 3 + 1] + (across.facing[r * 3 + 1] - fa[i * 3 + 1]) * k, nz = fa[i * 3 + 2] + (across.facing[r * 3 + 2] - fa[i * 3 + 2]) * k;
        const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
        mN.setXYZ(i, nx, ny, nz);
      }
    }
    for (const a of [mP, mN, mS, mH, mR, mRN]) a.needsUpdate = true;
    // her skin under its span, bare of the shirt's paint (`HEM_SPAN.bare`): seen from below, her skin in the groove under it
    // was the shirt down to its hem, a tongue of shirt under the span's own hem
    if (across && across.points) {
      const n = this.body.geometry.getAttribute('position').count;
      if (!this.underOf || this.underOf.length !== n) this.underOf = new Float32Array(n);
      if (this.underLifts.length < count) { this.underLifts = new Float32Array(this.source.length); this.underBare = new Float32Array(this.source.length); }
      const [b0, b1] = this.span.bare, U = spec.unitsPerMetre;
      for (let i = 0; i < count; i++) {
        const r = this.rep[i];
        this.underLifts[i] = across.lifted[r];
        this.underBare[i] = (b0 + (b1 - b0) * across.eased[r]) * U;
      }
      this.spanned.bare = bareUnder(this.underLifts, this.source, count, this.weld, this.underBare, this.underOf);
      this.underAny = this.spanned.bare > 0;
      if (this.underAny) this.underVersion = ++underVersions;
    } else { this.underAny = false; this.spanned.bare = 0; }
    mg.computeBoundingSphere();
    if (this.carriers.length) { if (this.carriedAt.length !== this.carriers.length * 12) this.carriedAt = new Float32Array(this.carriers.length * 12); this.carriedNow(this.carriedAt); }
    this.spanned.ms = Math.round((performance.now() - t0) * 10) / 10;
    this.spanned.lays++;
  }

  /**
   * Its span across her grooves, each of its places: how far it is lifted (her units, after its weights) and that lift as
   * a move in her bind pose. Worked out where her bones pose her now: at each height along the hem (`HEM_SPAN.step` apart)
   * her cross-section there, square to her hips' upright, and the convex outline round it -- a taut band -- and each of its
   * places out to that outline, square to the outline's side over it (all the places under one side move the same way, so
   * the walls of a groove come out side by side and never cross); between two heights the two mixed.
   */
  private spanAcross(): { lifted: Float32Array; move: Float32Array; facing: Float32Array; over: Float32Array; eased: Float32Array; points: number } {
    const body = this.body, spec = this.spec!, U = spec.unitsPerMetre, sp = this.span, reps = this.reps, nR = reps.length;
    const g = body.geometry, SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight'), R = g.getAttribute('fabricRest') as THREE.BufferAttribute;
    const bones = body.skeleton.bones, inv = body.skeleton.boneInverses;
    // each bone's carry in her local frame: her bind matrix's inverse (attached: her world's), the bone's, her bind matrix
    const Wi = body.bindMatrixInverse, Bm = body.bindMatrix, C = new Map<number, Float32Array>(), m4 = new THREE.Matrix4();
    const carryOf = (b: number) => {
      let e = C.get(b);
      if (!e) { m4.multiplyMatrices(bones[b].matrixWorld, inv[b]).premultiply(Wi).multiply(Bm); e = Float32Array.from(m4.elements); C.set(b, e); }
      return e;
    };
    // her local units against her bones' world (for `moved`)
    this.worldUnits = new THREE.Vector3().setFromMatrixScale(Wi).x || 1;
    // its places posed, and the skinning matrix of each (column-major, its affine part) to take the lift back
    const p = new Float64Array(nR * 3), pf = new Float64Array(nR * 3), Ms = new Float64Array(nR * 16), hd = new Float64Array(nR), rz = new Float64Array(nR);
    for (let r = 0; r < nR; r++) {
      const i = reps[r], v = this.source[i], M = Ms.subarray(r * 16, r * 16 + 16);
      for (let q = 0; q < 4; q++) {
        const w = SW.getComponent(v, q);
        if (!(w > 0)) continue;
        const e = carryOf(SI.getComponent(v, q));
        for (let k = 0; k < 16; k++) M[k] += w * e[k];
      }
      const x = this.shapedOf[i * 3], y = this.shapedOf[i * 3 + 1], z = this.shapedOf[i * 3 + 2];
      p[r * 3] = M[0] * x + M[4] * y + M[8] * z + M[12];
      p[r * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
      p[r * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      // (its heights along the hem by the level line: across a groove it is drawn on the level line, and sorted into heights
      // by her skin's, which wanders at her big bellies, points side by side on the span were lifted by different heights'
      // outlines -- its edge in teeth)
      hd[r] = this.hdOf[i] - this.skinOver[i]; rz[r] = R.getZ(v);
      const fx = this.facingOf[i * 3], fy = this.facingOf[i * 3 + 1], fz = this.facingOf[i * 3 + 2];
      const qx = M[0] * fx + M[4] * fy + M[8] * fz, qy = M[1] * fx + M[5] * fy + M[9] * fz, qz = M[2] * fx + M[6] * fy + M[10] * fz, ql = Math.hypot(qx, qy, qz) || 1;
      pf[r * 3] = qx / ql; pf[r * 3 + 1] = qy / ql; pf[r * 3 + 2] = qz / ql;
    }
    // its upright where she is posed: square to its rows behind her (the way it runs up her there, over its triangles
    // behind her), or her hips' bone's own if it has none there; and two ways square to it. (Her hips' bone's upright tilts
    // as her bump grows, and a lift square to it moved its points up and down her: the hem's edge in teeth across a groove)
    let zLo = Infinity;
    for (let r = 0; r < nR; r++) zLo = Math.min(zLo, rz[r]);
    const up = new THREE.Vector3();
    {
      const I = this.mesh.geometry.index!, near = sp.back[1] * U;
      for (let t = 0; t < this.triangles * 3; t += 3) {
        const a = this.rep[I.getX(t)], b = this.rep[I.getX(t + 1)], c = this.rep[I.getX(t + 2)];
        if (rz[a] - zLo > near || rz[b] - zLo > near || rz[c] - zLo > near) continue;
        gradientInto(p, hd, a, b, c, up);
      }
      if (up.lengthSq() > 0) up.normalize();
      else { const c0 = carryOf(this.carriers[0] ?? 0); up.set(c0[4], c0[5], c0[6]).normalize(); }
    }
    const e1 = new THREE.Vector3(0, 0, 1).cross(up);
    if (e1.lengthSq() < 1e-8) e1.set(1, 0, 0).cross(up);
    e1.normalize();
    const e2 = new THREE.Vector3().crossVectors(up, e1);
    const u = new Float64Array(nR), w2 = new Float64Array(nR);
    for (let r = 0; r < nR; r++) { u[r] = p[r * 3] * e1.x + p[r * 3 + 1] * e1.y + p[r * 3 + 2] * e1.z; w2[r] = p[r * 3] * e2.x + p[r * 3 + 1] * e2.y + p[r * 3 + 2] * e2.z; }
    // its heights along the hem, and at each her cross-section (where its triangles cross that height) and its convex outline
    let lo = Infinity, hi = -Infinity;
    for (let r = 0; r < nR; r++) { lo = Math.min(lo, hd[r]); hi = Math.max(hi, hd[r]); }
    const step = sp.step * U, levels = Math.max(1, Math.ceil((hi - lo) / step) + 1);
    const I = this.mesh.geometry.index!, tris = this.triangles;
    const hulls: ({ xy: Float64Array; facing: Float64Array } | null)[] = [];
    const pts: number[] = [], ptf: number[] = [];
    for (let k = 0; k < levels; k++) {
      const c = lo + k * step;
      pts.length = 0; ptf.length = 0;
      for (let t = 0; t < tris * 3; t += 3) {
        const a = this.rep[I.getX(t)], b = this.rep[I.getX(t + 1)], d = this.rep[I.getX(t + 2)];
        const ha = hd[a] - c, hb = hd[b] - c, hc = hd[d] - c;
        if ((ha > 0 && hb > 0 && hc > 0) || (ha < 0 && hb < 0 && hc < 0)) continue;
        for (const [x, y, hx, hy] of [[a, b, ha, hb], [b, d, hb, hc], [d, a, hc, ha]] as const) {
          if ((hx < 0) === (hy < 0) && hx !== 0) continue;
          const s = hx === hy ? 0 : hx / (hx - hy);
          pts.push(u[x] + (u[y] - u[x]) * s, w2[x] + (w2[y] - w2[x]) * s);
          ptf.push(pf[x * 3] + (pf[y * 3] - pf[x * 3]) * s, pf[x * 3 + 1] + (pf[y * 3 + 1] - pf[x * 3 + 1]) * s, pf[x * 3 + 2] + (pf[y * 3 + 2] - pf[x * 3 + 2]) * s);
        }
      }
      if (pts.length < 6) { hulls.push(null); continue; }
      const at = convexHull(pts), xy = new Float64Array(at.length * 2), facing = new Float64Array(at.length * 3);
      at.forEach((q, k) => { xy[k * 2] = pts[q * 2]; xy[k * 2 + 1] = pts[q * 2 + 1]; facing[k * 3] = ptf[q * 3]; facing[k * 3 + 1] = ptf[q * 3 + 1]; facing[k * 3 + 2] = ptf[q * 3 + 2]; });
      hulls.push({ xy, facing });
    }
    // each place out to the outline at its height (the two heights round it mixed), square to the outline's side over it
    const deep = spec.band > 0 ? spec.band : spec.plain, above = sp.above * U, least = sp.least * U, most = sp.most * U;
    const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const front = 1 - this.uniforms.hemBandSkin.value, standing = smooth(sp.stand[0], sp.stand[1], this.standing);
    const lifted = new Float32Array(nR), move = new Float32Array(nR * 3), facing = new Float32Array(nR * 3), out2 = [0, 0, 0, 0];
    // how far up its ease each place is, for her skin bare under it (`HEM_SPAN.bare`: from its band's top, all of it its third up)
    const eased = new Float32Array(nR), easeTo = deep * sp.full + sp.bare[2] * U;
    for (let r = 0; r < nR; r++) eased[r] = smooth(deep * sp.full, easeTo, hd[r]);
    const levelOf = (r: number) => { const t = Math.min(levels - 1, Math.max(0, (hd[r] - lo) / step)), k0 = Math.floor(t); return [k0, Math.min(levels - 1, k0 + 1), t - k0] as const; };
    // how deep the hollow under each side of each outline is (the most it would lift a place of hers): only a groove is spanned
    const depth = hulls.map((H) => (H ? new Float64Array(H.xy.length / 2) : null));
    for (let r = 0; r < nR; r++) {
      const [k0, k1] = levelOf(r);
      for (const k of k0 === k1 ? [k0] : [k0, k1]) {
        const H = hulls[k], D = depth[k];
        if (!H || !D) continue;
        toOutline(H.xy, u[r], w2[r], out2);
        D[out2[2]] = Math.max(D[out2[2]], Math.hypot(out2[0], out2[1]));
      }
    }
    const groove = [sp.groove[0] * U, sp.groove[1] * U];
    // each place's move out to the outline (where she is posed, in the outline's two ways), the outline's facing there and
    // which way its side runs
    const mv = new Float64Array(nR * 2), nf = new Float64Array(nR * 3), tg = new Float64Array(nR * 2), on = new Uint8Array(nR);
    for (let r = 0; r < nR; r++) {
      // behind her: near her back (as she rests); the middle of the band's depth moves forward with her bump, and the
      // skin between her thighs under a big bump was taken as behind her and spanned across, a sling between her legs
      const behind = 1 - smooth(sp.back[0] * U, sp.back[1] * U, rz[r] - zLo);
      const weight = (1 - smooth(deep * sp.full, deep * sp.full + above, hd[r])) * (behind + (1 - behind) * front) * standing;
      if (!(weight > 0)) continue;
      const [k0, k1, f] = levelOf(r);
      let mx = 0, my = 0, nx = 0, ny = 0, nz = 0, tx = 0, ty = 0;
      for (const [k, s0] of [[k0, 1 - f], [k1, f]] as const) {
        if (!(s0 > 0)) continue;
        const H = hulls[k];
        if (!H) continue;
        toOutline(H.xy, u[r], w2[r], out2);
        const s = s0 * smooth(groove[0], groove[1], depth[k]![out2[2]]);
        if (!(s > 0)) continue;
        mx += s * out2[0]; my += s * out2[1];
        // her facing along the outline's side there: at its two ends' places, mixed by where along it this place is
        const n2 = H.xy.length / 2, i0 = out2[2], i1 = (i0 + 1) % n2, t = out2[3];
        nx += s * (H.facing[i0 * 3] * (1 - t) + H.facing[i1 * 3] * t);
        ny += s * (H.facing[i0 * 3 + 1] * (1 - t) + H.facing[i1 * 3 + 1] * t);
        nz += s * (H.facing[i0 * 3 + 2] * (1 - t) + H.facing[i1 * 3 + 2] * t);
        tx += s * (H.xy[i1 * 2] - H.xy[i0 * 2]); ty += s * (H.xy[i1 * 2 + 1] - H.xy[i0 * 2 + 1]);
      }
      const h = Math.hypot(mx, my);
      if (!(h > least)) continue;
      const scale = Math.min(h, most) * weight / h * (1 - least / h);
      mv[r * 2] = mx * scale; mv[r * 2 + 1] = my * scale;
      nf[r * 3] = nx; nf[r * 3 + 1] = ny; nf[r * 3 + 2] = nz;
      const tl = Math.hypot(tx, ty) || 1;
      tg[r * 2] = tx / tl; tg[r * 2 + 1] = ty / tl;
      on[r] = 1;
    }
    // across a groove its points, out on the outline, are spread evenly along it: carried straight out, a groove's two walls
    // were squeezed together on it, some of their triangles turned over, and at her big bellies their undersides showed
    // along its hem in teeth. Along the outline's side only: its height and its depth stay
    const spread = sp.spread[0], lam = sp.spread[1], full = 0.002 * U;
    let qa = new Float64Array(nR * 2), qb = new Float64Array(nR * 2);
    for (let r = 0; r < nR; r++) { qa[r * 2] = u[r] + mv[r * 2]; qa[r * 2 + 1] = w2[r] + mv[r * 2 + 1]; }
    qb.set(qa);
    for (let round = 0; round < spread; round++) {
      for (let r = 0; r < nR; r++) {
        if (!on[r]) continue;
        const k = Math.min(1, Math.hypot(mv[r * 2], mv[r * 2 + 1]) / full), j0 = this.nbStart[r], j1 = this.nbStart[r + 1];
        if (!(k > 0) || j1 === j0) continue;
        let ax = 0, ay = 0;
        for (let j = j0; j < j1; j++) { const q = this.nb[j]; ax += qa[q * 2]; ay += qa[q * 2 + 1]; }
        ax = ax / (j1 - j0) - qa[r * 2]; ay = ay / (j1 - j0) - qa[r * 2 + 1];
        const along = (ax * tg[r * 2] + ay * tg[r * 2 + 1]) * lam * k;
        qb[r * 2] = qa[r * 2] + along * tg[r * 2]; qb[r * 2 + 1] = qa[r * 2 + 1] + along * tg[r * 2 + 1];
      }
      [qa, qb] = [qb, qa];
      qb.set(qa);
    }
    // how far her skin's line is from the level one, over the span: from her places beside it at its hem (not lifted, a
    // neighbour lifted), each by how near it is along the span. Not along her skin, whose two walls of a groove are far
    // apart on her and side by side on the span; nor from the outline's own ends at each height, which wander with her
    // skin's line from height to height: both drew its edge in teeth
    const over = new Float32Array(nR), anchors: number[] = [], nearHem = sp.anchor * U;
    for (let r = 0; r < nR; r++) {
      over[r] = this.skinOver[reps[r]];
      if (on[r] || Math.abs(this.hdOf[reps[r]]) > nearHem) continue;
      for (let j = this.nbStart[r]; j < this.nbStart[r + 1]; j++) if (on[this.nb[j]]) { anchors.push(r); break; }
    }
    if (anchors.length) {
      const soft = (0.005 * U) ** 2;
      for (let r = 0; r < nR; r++) {
        if (!on[r]) continue;
        let ov = 0, ws = 0;
        for (const q of anchors) {
          const dx = qa[r * 2] - u[q], dy = qa[r * 2 + 1] - w2[q], wt = 1 / (dx * dx + dy * dy + soft);
          ov += wt * this.skinOver[reps[q]]; ws += wt;
        }
        over[r] = ov / ws;
      }
    }
    let points = 0, mostLift = 0;
    for (let r = 0; r < nR; r++) {
      if (!on[r]) continue;
      const mx = qa[r * 2] - u[r], my = qa[r * 2 + 1] - w2[r], h = Math.hypot(mx, my);
      if (!(h > 0)) continue;
      const nx = nf[r * 3], ny = nf[r * 3 + 1], nz = nf[r * 3 + 2];
      lifted[r] = h; points++; mostLift = Math.max(mostLift, h);
      // the move where she is posed, taken back to her bind pose through its own skinning matrix (its linear part inverted)
      const vx = e1.x * mx + e2.x * my, vy = e1.y * mx + e2.y * my, vz = e1.z * mx + e2.z * my;
      const e = Ms.subarray(r * 16, r * 16 + 16);
      const a = e[0], b = e[4], c = e[8], d = e[1], ee = e[5], ff = e[9], gg = e[2], hh = e[6], ii = e[10];
      const A = ee * ii - ff * hh, B = -(d * ii - ff * gg), Cc = d * hh - ee * gg, det = a * A + b * B + c * Cc || 1;
      move[r * 3] = (A * vx - (b * ii - c * hh) * vy + (b * ff - c * ee) * vz) / det;
      move[r * 3 + 1] = (B * vx + (a * ii - c * gg) * vy - (a * ff - c * d) * vz) / det;
      move[r * 3 + 2] = (Cc * vx - (a * hh - b * gg) * vy + (a * ee - b * d) * vz) / det;
      const fx = (A * nx - (b * ii - c * hh) * ny + (b * ff - c * ee) * nz) / det, fy = (B * nx + (a * ii - c * gg) * ny - (a * ff - c * d) * nz) / det, fz = (Cc * nx - (a * hh - b * gg) * ny + (a * ee - b * d) * nz) / det;
      const fl = Math.hypot(fx, fy, fz) || 1;
      facing[r * 3] = fx / fl; facing[r * 3 + 1] = fy / fl; facing[r * 3 + 2] = fz / fl;
    }
    this.spanned.points = points; this.spanned.most = Math.round(mostLift / U * 10000) / 10;
    return { lifted, move, facing, over, eased, points };
  }
}

/**
 * How a number laid on a triangle's corners (`f` at places `a`, `b`, `c` of `P`, x y z) rises across it, times its area:
 * added to `into`. (Summed over triangles: the way it rises over them, each by its size.)
 */
export function gradientInto(P: ArrayLike<number>, f: ArrayLike<number>, a: number, b: number, c: number, into: THREE.Vector3): void {
  const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz);
  if (!(nl > 0)) return;
  nx /= nl; ny /= nl; nz /= nl;
  // 0.5 N x (f_a (c - b) + f_b (a - c) + f_c (b - a))
  const ex = f[a] * (cx - bx) + f[b] * (ax - cx) + f[c] * (bx - ax), ey = f[a] * (cy - by) + f[b] * (ay - cy) + f[c] * (by - ay), ez = f[a] * (cz - bz) + f[b] * (az - cz) + f[c] * (bz - az);
  into.x += 0.5 * (ny * ez - nz * ey); into.y += 0.5 * (nz * ex - nx * ez); into.z += 0.5 * (nx * ey - ny * ex);
}

/** The convex outline of points (x, y pairs), counter-clockwise, as the points' numbers (Andrew's monotone chain). */
export function convexHull(xy: readonly number[]): number[] {
  const n = xy.length / 2, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => xy[a * 2] - xy[b * 2] || xy[a * 2 + 1] - xy[b * 2 + 1]);
  const cross = (o: number, a: number, b: number) => (xy[a * 2] - xy[o * 2]) * (xy[b * 2 + 1] - xy[o * 2 + 1]) - (xy[a * 2 + 1] - xy[o * 2 + 1]) * (xy[b * 2] - xy[o * 2]);
  const lower: number[] = [], upper: number[] = [];
  for (const i of order) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
  for (let j = order.length - 1; j >= 0; j--) { const i = order[j]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/**
 * From a point to a convex outline (counter-clockwise x, y pairs): the side whose wedge (from the outline's middle) holds
 * the point, and the move square to that side out to it (none if the point is on or past it), into `out`: the move's two
 * parts, the side (its first corner's number) and how far along it the point lies (0..1).
 */
export function toOutline(H: Float64Array, x: number, y: number, out: number[]): void {
  const n = H.length / 2;
  out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
  if (n < 3) return;
  let gx = 0, gy = 0;
  for (let i = 0; i < n; i++) { gx += H[i * 2]; gy += H[i * 2 + 1]; }
  gx /= n; gy /= n;
  const dx = x - gx, dy = y - gy;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = H[i * 2] - gx, ay = H[i * 2 + 1] - gy, bx = H[j * 2] - gx, by = H[j * 2 + 1] - gy;
    if (ax * dy - ay * dx < 0 || dx * by - dy * bx < 0) continue;
    const ex = H[j * 2] - H[i * 2], ey = H[j * 2 + 1] - H[i * 2 + 1], el = Math.hypot(ex, ey);
    if (!(el > 0)) return;
    const nx = ey / el, ny = -ex / el, d = nx * (H[i * 2] - x) + ny * (H[i * 2 + 1] - y);
    if (d > 0) { out[0] = nx * d; out[1] = ny * d; }
    out[2] = i; out[3] = Math.min(1, Math.max(0, ((x - H[i * 2]) * ex + (y - H[i * 2 + 1]) * ey) / (el * el)));
    return;
  }
}
/**
 * Her skin under its span, as her skin's shader takes a shirt's "hangs clear of her" (`fabricMaterial.setHang`: the shirt's
 * paint off her skin where it is over 0.5): at each of her points it is laid from (`source`, its first `count`), its lift
 * (`lifts`, her units) over twice `bare` (her units; one for all, or each point's) -- so her skin is bare where it stands
 * `bare` off her, read between her points as its lift is -- and her copies of one point (`weld`: each one's first copy) the most of them. Into `out` (one a point of
 * hers, all of it written); how many of her points are bare.
 */
export function bareUnder(lifts: ArrayLike<number>, source: ArrayLike<number>, count: number, weld: ArrayLike<number> | null, bare: number | ArrayLike<number>, out: Float32Array): number {
  out.fill(0);
  for (let i = 0; i < count; i++) {
    const h = lifts[i], b = typeof bare === 'number' ? bare : bare[i];
    if (!(h > 0) || !(b > 0)) continue;
    const v = weld ? weld[source[i]] : source[i], k = h / (2 * b);
    if (k > out[v]) out[v] = k;
  }
  let bareN = 0;
  if (weld) for (let v = 0; v < out.length; v++) out[v] = out[weld[v]];
  for (let v = 0; v < out.length; v++) if (out[v] > 0.5) bareN++;
  return bareN;
}

/** Each of her points' first copy at its rest place (her texture's seams cut her mesh into copies of one point). */
function weldOf(R: THREE.BufferAttribute): Int32Array {
  const n = R.count, out = new Int32Array(n), seen = new Map<string, number>(), q = 1e5;
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(R.getX(v) * q)},${Math.round(R.getY(v) * q)},${Math.round(R.getZ(v) * q)}`;
    const at = seen.get(k);
    if (at === undefined) { seen.set(k, v); out[v] = v; } else out[v] = at;
  }
  return out;
}
