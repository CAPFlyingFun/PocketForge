/**
 * HER ARMPITS' SKIN LET SLIDE ALONG HER IN A HELD POSE (Joshua, 2026-11-28, of HAND BEHIND HEAD: "the underside of her arm
 * looks distorted, but apparently is the texture… anyway to fix the look?… it could also be the arm itself, so check arm
 * and texture before continuing with more").
 *
 * It is her arm, and her skin's picture shows it. MEASURED 2026-11-28 on her body file posed by the library
 * (`scripts/preview/pose.mts`): HAND BEHIND HEAD stretches edges of her skin within 10 cm of her raised arm's armpit up to
 * 28 times their length, half of the points there (1,733 of 3,541) past twice; her side lock (`scripts/sarahV2SideLock.mjs`)
 * holds her trunk still under her armpit, so her raised arm takes all its stretch up in a few rows, and folds it over
 * itself (699 folds within 25 cm of her shoulder; 66 standing). Her skin's picture is laid on her triangles, so a
 * stretched triangle draws its piece of the picture stretched: the streaks, and a fin of skin folded out of her armpit.
 * Not hers alone: by the same reading CHILD'S POSE 53% of the points there, ALL FOURS 25%, PHONE AT EAR's raised side 26%,
 * HANDS ON HIPS 22%; NEUTRAL, TEXTING and WALKING under 1.5%.
 *
 * So, worked out on her as a held pose has her (`compute`, her bones' world matrices current, as `birthNormals.ts`):
 * round each armpit (`ARMPIT_RELAX`) the folds the pose made are ironed out (`actor/skinRelax.ts` `ironFolds`; her own
 * creases, standing, are left), her skin is let slide ALONG ITSELF toward edges no longer than `slack.hi` of their own
 * lengths (`relaxAlongSkin`), ironed again and evened (`even`). What that moves each point, and turns its facing, is turned back into her
 * rest shape through the inverse of the point's own blended bones and laid on her as a shape field
 * (`ARMPIT_RELAX_FIELD`, one of her pose's: the room's `keepArmpits`). MEASURED offline, the same reading, HAND BEHIND
 * HEAD: folds within 25 cm of her shoulder 699 to 72, its edges' most 28 to 11 times; CHILD'S POSE 879 to 185, 54 to 15
 * times. In the room the folds the pose made: 962 to 29, and both sides of CHILD'S POSE 2,488 to 92.
 *
 * Pure of the room: the room creates one for a body and hands it her points.
 */
import * as THREE from 'three';
import { ironFolds, relaxAlongSkin, relaxMeshOf } from '../actor/skinRelax';

export const ARMPIT_RELAX_FIELD = 'shape:armpitRelax';

export const ARMPIT_RELAX = Object.freeze({
  /**
   * where the top of each armpit is, from its shoulder joint, metres: down, and in toward the middle of her (MEASURED on
   * the body files, 2026-11-28, the highest of the skin under each shoulder joint at its depth: hers 11.3 and 10.9 cm under
   * at 3 and 2 cm in, his 15.4 and 14.5 cm under at 3 and 2 cm in)
   */
  apex: Object.freeze({ female: Object.freeze({ down: 0.124, in: 0.03 }), male: Object.freeze({ down: 0.15, in: 0.025 }) }),
  /** GAME TUNING: all of it within `near` of an apex, none past `far` (metres, at rest) */
  near: 0.1, far: 0.18,
  /** GAME TUNING: the slide's passes and how far each goes; an edge between `slack.lo` and `slack.hi` of its own length is
   * left as it is (so a mild squeeze or stretch of her trunk -- a bent back -- is not chased) */
  passes: 300, lambda: 0.8, slack: Object.freeze({ lo: 0.7, hi: 1.3 }),
  /** GAME TUNING: folds, two triangles whose facings' dot is under `foldAt`, ironed `rounds` times at most, `lambda` hard */
  iron: Object.freeze({ rounds: 60, lambda: 0.8, foldAt: 0.3 }),
  /** GAME TUNING: rounds of Taubin's smoothing over what was moved, and how her facing is given there (`ArmpitTune`) */
  even: 10, normals: 'whole' as 'change' | 'none' | 'whole',
  /** GAME TUNING: a side is let slide only while this share of the points within `near` of its apex have an edge past
   * twice its length (MEASURED 2026-11-28, as the header: NEUTRAL 0.1%, TEXTING 0.3%, WALKING 1.3%, the LUNGE 3.6%) */
  gate: 0.02,
});

export interface ArmpitRelaxResult {
  /** the field (her rest shape's moves and normals' changes, her geometry's units), or null when neither side is let slide */
  readonly field: { index: Uint32Array; pos: Float32Array; nrm: Float32Array } | null;
  /** each side's share of the points within `near` of its apex with an edge past twice its length, left then right, and
   * how many points are within `near` */
  readonly stretched: readonly [number, number];
  readonly nearPoints: readonly [number, number];
  readonly on: readonly [boolean, boolean];
  /** folds the pose made, before and after */
  readonly folds: readonly [number, number];
  /** the most any point was moved, metres, and how long it took */
  readonly mostM: number;
  readonly ms: number;
  /** her edges' posed lengths over their own, in the middle: what her bones scale her by */
  readonly scale: number;
}

export interface ArmpitRelax {
  /** for her as posed now (her bones' world matrices current); `pos`/`nrm` her shape as drawn without this field; `tune`
   * a probe's: how her normals are given (`ArmpitTune`) */
  compute(pos: ArrayLike<number>, nrm: ArrayLike<number>, tune?: ArmpitTune): ArmpitRelaxResult;
  /** points it can reach */
  readonly points: number;
  /** where it takes each armpit's top to be (its rest frame, metres), left then right */
  readonly apexes: readonly (readonly number[])[];
}

/**
 * (a probe's) how her facing is given where her skin was moved: 'change' -- her own normal turned by the change in her
 * surface's facing there; 'none' -- her own, as her bones turn it; 'whole' -- her surface's facing there, as moved. And
 * `even`: rounds of Taubin's smoothing over what was moved (a step to its neighbours, a slightly longer one back).
 */
export interface ArmpitTune { readonly normals?: 'change' | 'none' | 'whole'; readonly even?: number }

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * One for a body: `toRest` its geometry into its rest frame (metres, y up, x across), `indices` all of its triangles,
 * `shoulders` its two shoulder joints' bones, `apex` where its armpits are from them.
 */
export function createArmpitRelax(mesh: THREE.SkinnedMesh, toRest: THREE.Matrix4, indices: ArrayLike<number>, shoulders: readonly [number, number], apex: { readonly down: number; readonly in: number }): ArmpitRelax | null {
  const g = mesh.geometry as THREE.BufferGeometry;
  const si = g.getAttribute('skinIndex') as THREE.BufferAttribute | undefined, sw = g.getAttribute('skinWeight') as THREE.BufferAttribute | undefined, pa = g.getAttribute('position');
  if (!si || !sw || !pa) return null;
  const A = ARMPIT_RELAX, n = pa.count, rest = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) v.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(toRest).toArray(rest, i * 3);
  // each apex, in her rest frame
  // (by her bind itself, as the room reads every joint at rest: her mesh's `bindMatrixInverse` is not kept to it -- MEASURED
  // 2026-11-28 in the room, her shoulders read through it lay 0.3 mm apart at her waist's height)
  const bindInv = new THREE.Matrix4().copy(mesh.bindMatrix).invert(), apexes = shoulders.map((b) => {
    const j = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(bindInv, new THREE.Matrix4().copy(mesh.skeleton.boneInverses[b]).invert())).applyMatrix4(toRest);
    return new THREE.Vector3(j.x - Math.sign(j.x) * apex.in, j.y - apex.down, j.z);
  });
  // each point's share, and which side it is
  const shareV = new Float32Array(n), sideV = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    v.fromArray(rest, i * 3);
    for (let s = 0; s < 2; s++) { const w = smooth(A.far, A.near, v.distanceTo(apexes[s])); if (w > shareV[i]) { shareV[i] = w; sideV[i] = s; } }
  }
  const m = relaxMeshOf(rest, indices, (i) => shareV[i] > 0, 1e-5);
  const K = m.keys, shareK = new Float32Array(K), sideK = new Uint8Array(K), nearK = new Uint8Array(K);
  const used: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = m.keyOf[i]; if (k < 0) continue;
    used.push(i);
    if (shareV[i] > shareK[k]) { shareK[k] = shareV[i]; sideK[k] = sideV[i]; }
    if (shareV[i] >= 1) nearK[k] = 1;
  }
  const S = mesh.skeleton.bones.map(() => new THREE.Matrix4()), tmp = new THREE.Matrix4(), Sv = new THREE.Matrix4(), Li = new THREE.Matrix3(), B3 = new THREE.Matrix3();
  const blend = (i: number) => { const el = Sv.elements; el.fill(0); for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w <= 0) continue; const se = S[si.getComponent(i, c)].elements; for (let e = 0; e < 16; e++) el[e] += w * se[e]; } return Sv; };
  const { tris, nbStart, nb } = m;
  /** each point's facing on a surface (by point, three a point), from its triangles, its area's share, evened once */
  const facings = (P: ArrayLike<number>, out: Float64Array) => {
    out.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const p of [a, b, c]) { out[p] += nx; out[p + 1] += ny; out[p + 2] += nz; }
    }
    const was = Float64Array.from(out);
    for (let k = 0; k < K; k++) for (let o = nbStart[k]; o < nbStart[k + 1]; o++) { const q = nb[o] * 3; out[k * 3] += 0.25 * was[q]; out[k * 3 + 1] += 0.25 * was[q + 1]; out[k * 3 + 2] += 0.25 * was[q + 2]; }
    for (let k = 0; k < K; k++) { const l = Math.hypot(out[k * 3], out[k * 3 + 1], out[k * 3 + 2]) || 1; out[k * 3] /= l; out[k * 3 + 1] /= l; out[k * 3 + 2] /= l; }
  };
  return {
    points: K,
    apexes: apexes.map((a) => a.toArray().map((x) => +x.toFixed(4))),
    compute(pos, nrm, tune = {}) {
      const t0 = performance.now(), sk = mesh.skeleton;
      let scale = 1;
      for (let q = 0; q < sk.bones.length; q++) S[q].multiplyMatrices(mesh.bindMatrixInverse, tmp.multiplyMatrices(sk.bones[q].matrixWorld, sk.boneInverses[q])).multiply(mesh.bindMatrix);
      // her shape as drawn (her morphs on it, as birthNormals.ts), and posed by her bones: by point
      const mInf = mesh.morphTargetInfluences, mPos = g.morphAttributes.position, rel = g.morphTargetsRelative;
      const posed = new Float64Array(K * 3), shaped = new Float64Array(K * 3), count = new Float64Array(K);
      for (const i of used) {
        v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        if (mInf && mPos) for (let mt = 0; mt < mPos.length; mt++) {
          const w = mInf[mt] ?? 0; if (!w) continue;
          const ma = mPos[mt];
          if (rel) v.set(v.x + w * ma.getX(i), v.y + w * ma.getY(i), v.z + w * ma.getZ(i));
          else v.set(v.x + w * (ma.getX(i) - pos[i * 3]), v.y + w * (ma.getY(i) - pos[i * 3 + 1]), v.z + w * (ma.getZ(i) - pos[i * 3 + 2]));
        }
        const k = m.keyOf[i];
        shaped[k * 3] += v.x; shaped[k * 3 + 1] += v.y; shaped[k * 3 + 2] += v.z;
        v.applyMatrix4(blend(i));
        posed[k * 3] += v.x; posed[k * 3 + 1] += v.y; posed[k * 3 + 2] += v.z; count[k]++;
      }
      for (let k = 0; k < K; k++) for (let c = 0; c < 3; c++) { posed[k * 3 + c] /= count[k]; shaped[k * 3 + c] /= count[k]; }
      // her lengths as her bones have her whole: whatever they scale her by (her build's sizes, her model's own scale) is the
      // middle of her edges' posed lengths over their own, and her own lengths are taken at it
      { const r: number[] = [];
        for (let k = 0; k < K; k += 3) for (let o = nbStart[k]; o < nbStart[k + 1]; o++) { const j = nb[o], l = Math.hypot(shaped[j * 3] - shaped[k * 3], shaped[j * 3 + 1] - shaped[k * 3 + 1], shaped[j * 3 + 2] - shaped[k * 3 + 2]); if (l > 1e-9) r.push(Math.hypot(posed[j * 3] - posed[k * 3], posed[j * 3 + 1] - posed[k * 3 + 1], posed[j * 3 + 2] - posed[k * 3 + 2]) / l); }
        r.sort((a, b) => a - b); scale = r.length ? r[r.length >> 1] : 1;
        for (let k = 0; k < K * 3; k++) shaped[k] *= scale; }
      // how stretched each side is: the share of its points within `near` with an edge past twice its length
      const hit = [0, 0], all = [0, 0];
      for (let k = 0; k < K; k++) {
        if (!nearK[k]) continue;
        let most = 0;
        for (let o = nbStart[k]; o < nbStart[k + 1]; o++) {
          const j = nb[o], r = Math.hypot(shaped[j * 3] - shaped[k * 3], shaped[j * 3 + 1] - shaped[k * 3 + 1], shaped[j * 3 + 2] - shaped[k * 3 + 2]);
          if (r < 1e-9) continue;
          most = Math.max(most, Math.hypot(posed[j * 3] - posed[k * 3], posed[j * 3 + 1] - posed[k * 3 + 1], posed[j * 3 + 2] - posed[k * 3 + 2]) / r);
        }
        all[sideK[k]]++; if (most > 2) hit[sideK[k]]++;
      }
      const stretched = [all[0] ? hit[0] / all[0] : 0, all[1] ? hit[1] / all[1] : 0] as const, on = [stretched[0] > A.gate, stretched[1] > A.gate] as const;
      if (!on[0] && !on[1]) return { field: null, stretched, nearPoints: [all[0], all[1]], on, folds: [0, 0], mostM: 0, ms: performance.now() - t0, scale };
      const share = new Float32Array(K);
      for (let k = 0; k < K; k++) share[k] = on[sideK[k]] ? shareK[k] : 0;
      const before = Float64Array.from(posed);
      const first = ironFolds(m, posed, share, A.iron.rounds, A.iron.lambda, A.iron.foldAt, shaped);
      relaxAlongSkin(m, posed, shaped, share, A.passes, A.lambda, A.slack);
      const last = ironFolds(m, posed, share, A.iron.rounds, A.iron.lambda, A.iron.foldAt, shaped);
      // what was moved evened (Taubin's: no shrinking), each point by its share and by how far it was moved (none under a
      // millimetre's tenth, all of it from 2 mm)
      const even = tune.even ?? A.even, moved = new Float32Array(K), mm = 0.001 * scale / (new THREE.Vector3(1, 0, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(toRest)).length());
      for (let k = 0; k < K; k++) { const dl = Math.hypot(posed[k * 3] - before[k * 3], posed[k * 3 + 1] - before[k * 3 + 1], posed[k * 3 + 2] - before[k * 3 + 2]); moved[k] = share[k] * smooth(0.1 * mm, 2 * mm, dl); }
      if (even > 0) {
        const w = moved;
        const next = new Float64Array(K * 3);
        const step = (lam: number) => {
          next.set(posed);
          for (let k = 0; k < K; k++) {
            if (!w[k]) continue;
            const s0 = nbStart[k], s1 = nbStart[k + 1]; if (s1 === s0) continue;
            let cx = 0, cy = 0, cz = 0; for (let o = s0; o < s1; o++) { const q = nb[o] * 3; cx += posed[q]; cy += posed[q + 1]; cz += posed[q + 2]; }
            const c = s1 - s0, l = lam * w[k];
            next[k * 3] += (cx / c - posed[k * 3]) * l; next[k * 3 + 1] += (cy / c - posed[k * 3 + 1]) * l; next[k * 3 + 2] += (cz / c - posed[k * 3 + 2]) * l;
          }
          posed.set(next);
        };
        for (let r = 0; r < even; r++) { step(0.5); step(-0.53); }
      }
      // which way her triangles face out: most of their facings agree with her own normals as her bones turn them
      const fBefore = new Float64Array(K * 3), fAfter = new Float64Array(K * 3);
      facings(before, fBefore); facings(posed, fAfter);
      let agree = 0;
      for (const i of used) {
        const k = m.keyOf[i]; if (!share[k]) continue;
        B3.setFromMatrix4(blend(i)); v.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]).applyMatrix3(B3);
        agree += Math.sign(v.x * fBefore[k * 3] + v.y * fBefore[k * 3 + 1] + v.z * fBefore[k * 3 + 2]);
      }
      const wind = agree >= 0 ? 1 : -1;
      // each point's move and the change in its facing, turned back into her rest shape through its own blended bones
      const index: number[] = [], dp: number[] = [], dn: number[] = [], d = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), normals = tune.normals ?? A.normals;
      let mostG = 0;
      for (const i of used) {
        const k = m.keyOf[i], o = k * 3;
        d.set(posed[o] - before[o], posed[o + 1] - before[o + 1], posed[o + 2] - before[o + 2]);
        e.set(fAfter[o] - fBefore[o], fAfter[o + 1] - fBefore[o + 1], fAfter[o + 2] - fBefore[o + 2]).multiplyScalar(wind);
        if (d.lengthSq() < 1e-16 && e.lengthSq() < 1e-12) continue;
        mostG = Math.max(mostG, d.length());
        Li.setFromMatrix4(blend(i)).invert();
        d.applyMatrix3(Li); e.applyMatrix3(Li);
        if (normals === 'none') e.set(0, 0, 0);
        // (her surface's own facing where it was moved, her own turned by the change where it barely was: by how far)
        else if (normals === 'whole') { const w = moved[k]; e.multiplyScalar(1 - w).add(f.set(fAfter[o], fAfter[o + 1], fAfter[o + 2]).multiplyScalar(wind).applyMatrix3(Li).normalize().sub(v.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2])).multiplyScalar(w)); }
        index.push(i); dp.push(d.x, d.y, d.z); dn.push(e.x, e.y, e.z);
      }
      const perUnit = new THREE.Vector3(1, 0, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(toRest)).length();
      return {
        field: index.length ? { index: Uint32Array.from(index), pos: Float32Array.from(dp), nrm: Float32Array.from(dn) } : null,
        stretched, nearPoints: [all[0], all[1]], on, folds: [first.first, last.left], mostM: (mostG / scale) * perUnit, ms: performance.now() - t0, scale,
      };
    },
  };
}
