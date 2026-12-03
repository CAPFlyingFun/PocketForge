// scripts/test-frozen-cloth.mts
// ------------------------------------------------------------
// 🧊 Her cloth, settled and frozen (Phase 5):   npx tsx scripts/test-frozen-cloth.mts
//  • back to her bind: a point skinned by three.js's own formula (attached and detached) comes back where it was;
//  • her bones' weights: a sleeve takes her arm's bones, a cloth on her trunk never does (a skirt by her hand);
//    the weights are evened over the cloth and sum to 1;
//  • its own layout: a skirt unrolled round its axis has no triangle across the seam; islands that lie on one another
//    (a pattern's pieces) are packed side by side inside 0..1;
//  • its picture: cut away where its material left it out, run out over everything else;
//  • its bytes (PFC1) back as they went in.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { boxLayout, clothWeights, islandsOf, neighboursOf, packCloth, packLayout, unpackCloth, unrollLayout, unskin, type BodyPoints } from '../src/ccbsLive/frozenCloth.ts';
import { clothPicture } from '../src/ccbsLive/skinnedUvBake.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

/** three.js's skinning of one point: world = outer · (Σ wᵢ Bᵢ) · B · v (outer: identity attached, M·B⁻¹ detached). */
function skin(v: THREE.Vector3, idx: number[], w: number[], bones: THREE.Matrix4[], bind: THREE.Matrix4, mesh: THREE.Matrix4, attached: boolean) {
  const sum = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  idx.forEach((b, k) => { for (let j = 0; j < 16; j++) sum.elements[j] += w[k] * bones[b].elements[j]; });
  const outer = attached ? new THREE.Matrix4() : mesh.clone().multiply(bind.clone().invert());
  return v.clone().applyMatrix4(outer.multiply(sum).multiply(bind));
}

await test('a point skinned by three.js comes back to where it was at her bind', () => {
  const bind = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.1, 0), new THREE.Quaternion(), new THREE.Vector3(100, 100, 100));
  const mesh = new THREE.Matrix4().compose(new THREE.Vector3(3, 0, -2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, 0)), new THREE.Vector3(100, 100, 100));
  const bones = [
    new THREE.Matrix4().makeRotationZ(0.3).setPosition(5, 2, 0),
    new THREE.Matrix4().makeRotationX(-0.7).setPosition(-1, 10, 4),
  ];
  for (const attached of [true, false]) {
    const vs = [new THREE.Vector3(0.1, 0.9, 0.05), new THREE.Vector3(-0.2, 0.3, 0.1), new THREE.Vector3(0, 1.4, -0.1)];
    const idx = new Uint16Array(12), wt = new Float32Array(12), world = new Float32Array(9), nrm = new Float32Array(9);
    vs.forEach((v, i) => {
      const w = [0.7 - i * 0.2, 0.3 + i * 0.2];
      idx.set([0, 1, 0, 0], i * 4); wt.set([w[0], w[1], 0, 0], i * 4);
      const p = skin(v, [0, 1], w, bones, bind, mesh, attached);
      world.set([p.x, p.y, p.z], i * 3);
      nrm.set([0, 0, 1], i * 3);
    });
    const back = unskin(world, nrm, idx, wt, bones, bind, mesh, attached);
    vs.forEach((v, i) => {
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(back.positions[i * 3 + k] - v.getComponent(k)) < 1e-5, `${attached ? 'attached' : 'detached'} point ${i}: ${back.positions[i * 3 + k]} vs ${v.getComponent(k)}`);
      assert.ok(Math.abs(Math.hypot(back.normals[i * 3], back.normals[i * 3 + 1], back.normals[i * 3 + 2]) - 1) < 1e-5);
    });
  }
});

/** Her points: a trunk (bone 0) up the middle, an arm (bone 1, from the shoulder: bone 2 its hand) 20 cm to her side. */
function herPoints(): BodyPoints {
  const pts: number[] = [], si: number[] = [], sw: number[] = [];
  for (let y = 0; y <= 100; y += 2) for (let a = 0; a < 12; a++) {
    pts.push(Math.cos(a / 12 * 2 * Math.PI) * 12, y + 50, Math.sin(a / 12 * 2 * Math.PI) * 10); si.push(0, 0, 0, 0); sw.push(1, 0, 0, 0);
  }
  for (let y = 60; y <= 140; y += 2) for (let a = 0; a < 8; a++) {
    pts.push(22 + Math.cos(a / 8 * 2 * Math.PI) * 3, y, Math.sin(a / 8 * 2 * Math.PI) * 3);
    if (y < 80) { si.push(2, 1, 0, 0); sw.push(0.9, 0.1, 0, 0); } else { si.push(1, 0, 0, 0); sw.push(1, 0, 0, 0); }
  }
  return { world: Float32Array.from(pts), skinIndex: Uint16Array.from(si), skinWeight: Float32Array.from(sw), bones: 3, armBones: new Set([1, 2]) };
}

/** A strip of cloth (rows × 4 points) at x, from y0 to y1, its own island. */
function strip(x: number, y0: number, y1: number, z: number, rows: number, base: number) {
  const p: number[] = [], t: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) p.push(x + c, y0 + (y1 - y0) * r / (rows - 1), z);
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < 4; c++) {
    const a = base + r * 4 + c;
    t.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
  }
  return { p, t };
}

/** A closed tube round her trunk (cols × rows), its side toward +x pushed out to 17.5 (by her hand), its own island. */
function tube(r: number, y0: number, y1: number, cols: number, rows: number, base: number) {
  const p: number[] = [], t: number[] = [];
  for (let k = 0; k < rows; k++) for (let c = 0; c < cols; c++) {
    const a = c / cols * 2 * Math.PI, out = c === 0 ? 17.5 / r : 1;
    p.push(Math.cos(a) * r * out, y0 + (y1 - y0) * k / (rows - 1), Math.sin(a) * r * 0.85);
  }
  for (let k = 0; k + 1 < rows; k++) for (let c = 0; c < cols; c++) {
    const a = base + k * cols + c, b = base + k * cols + (c + 1) % cols;
    t.push(a, b, a + cols, b, b + cols, a + cols);
  }
  return { p, t };
}

await test('a sleeve takes her arm\'s bones; cloth on her trunk by her hand never does; weights sum to 1', () => {
  const body = herPoints();
  // a sleeve on her arm (100-130 high), and a skirt round her trunk (60-90 high) whose side by her hand stands out
  // nearer her hand than her trunk
  const sleeve = strip(19, 100, 130, 0, 6, 0), skirt = tube(13, 60, 90, 24, 8, 24);
  const world = Float32Array.from([...sleeve.p, ...skirt.p]), index = Uint32Array.from([...sleeve.t, ...skirt.t]);
  let byHand = 0;
  for (let i = 24; i < world.length / 3; i++) if (world[i * 3] > 17) byHand++;
  assert.ok(byHand >= 8, `${byHand} of its points by her hand`);
  const { skinIndex, skinWeight } = clothWeights(world, islandsOf(world.length / 3, index), neighboursOf(world, index), body, 100);
  for (let i = 0; i < world.length / 3; i++) {
    const sum = skinWeight[i * 4] + skinWeight[i * 4 + 1] + skinWeight[i * 4 + 2] + skinWeight[i * 4 + 3];
    assert.ok(Math.abs(sum - 1) < 1e-5, `point ${i} weights sum to ${sum}`);
    let arm = 0;
    for (let k = 0; k < 4; k++) if (body.armBones.has(skinIndex[i * 4 + k])) arm += skinWeight[i * 4 + k];
    if (i < 24) assert.ok(arm > 0.9, `sleeve point ${i}: its arm's share ${arm}`);
    else assert.equal(arm, 0, `skirt point ${i}: its arm's share ${arm}`);
  }
});

await test('a skirt unrolled round its axis: one seam, no triangle across it', () => {
  // a ring of 24 columns, 5 rows, closed round (the room's skirt: no seam of its own)
  const cols = 24, rows = 5, rest: number[] = [], index: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = c / cols * 2 * Math.PI; rest.push(Math.cos(a) * 30, 100 - r * 10, Math.sin(a) * 30); }
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * cols + c, b = r * cols + (c + 1) % cols;
    index.push(a, b, a + cols, b, b + cols, a + cols);
  }
  const un = unrollLayout(Float32Array.from(rest), index);
  assert.ok(un.from.length > cols * rows, 'copies made along the seam');
  for (let i = 0; i < un.from.length; i++) assert.ok(un.from[i] < cols * rows);
  const span = 2 * Math.PI * 30;
  for (let t = 0; t < un.index.length; t += 3) {
    const us = [0, 1, 2].map((k) => un.uv[un.index[t + k] * 2]);
    assert.ok(Math.max(...us) - Math.min(...us) < span / 4, `triangle ${t / 3} spans ${Math.max(...us) - Math.min(...us)}`);
  }
  const uv = packLayout(un.uv, un.index);
  for (const v of uv) assert.ok(v >= 0 && v <= 1);
});

await test('islands that lie on one another are packed side by side in 0..1', () => {
  // two squares at the same place (a pattern's front and back), a third a quarter their size
  const uv = Float32Array.from([0, 0, 2, 0, 2, 2, 0, 2, 0, 0, 2, 0, 2, 2, 0, 2, 5, 5, 6, 5, 6, 6, 5, 6]);
  const index = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11];
  const out = packLayout(uv, index);
  const box = (k: number) => { const xs = [0, 1, 2, 3].map((i) => out[(k * 4 + i) * 2]), ys = [0, 1, 2, 3].map((i) => out[(k * 4 + i) * 2 + 1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const b = [0, 1, 2].map(box);
  for (const [x0, y0, x1, y1] of b) assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 1 && y1 <= 1);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const [a, c] = [b[i], b[j]];
    assert.ok(a[2] <= c[0] || c[2] <= a[0] || a[3] <= c[1] || c[3] <= a[1], `islands ${i} and ${j} overlap`);
  }
  // (one scale for all: the small one a half as wide as the big ones)
  assert.ok(Math.abs((b[2][2] - b[2][0]) / (b[0][2] - b[0][0]) - 0.5) < 1e-6);
  assert.ok(b[0][2] - b[0][0] > 0.3, 'as large as they fit');
});

await test('its picture: cut away where its material left it out, its colour run out over the cut and the gaps', () => {
  const size = 8, drawn = new Uint8Array(size * size * 4), covered = new Uint8Array(size * size * 4);
  // an island over x 1..6, y 1..6; its material drew x 1..3 (red) and left x 4..6 out (a cut)
  for (let y = 1; y <= 6; y++) for (let x = 1; x <= 6; x++) {
    const i = (y * size + x) * 4;
    covered[i + 3] = 255;
    if (x <= 3) { drawn[i] = 200; drawn[i + 3] = 255; }
  }
  const pic = clothPicture(drawn, covered, size);
  assert.equal(pic.coveredCount, 18);
  for (let y = 1; y <= 6; y++) for (let x = 1; x <= 6; x++) assert.equal(pic.alpha[y * size + x], x <= 3 ? 255 : 0, `texel ${x},${y}`);
  // the gaps: beside the drawn side there, beside the cut side not
  assert.equal(pic.alpha[3 * size + 0], 255);
  assert.equal(pic.alpha[3 * size + 7], 0);
  // the colour is everywhere, so a blurred read at the cut's edge mixes no black in
  for (let i = 0; i < size * size; i++) assert.equal(pic.rgba[i * 4], 200, `colour at ${i}`);
});

await test('its bytes back as they went in', () => {
  const n = 70000, m = 9;
  const c = {
    positions: Float32Array.from({ length: n * 3 }, (_, i) => Math.sin(i) * 0.9),
    normals: Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0)),
    uv: Float32Array.from({ length: n * 2 }, (_, i) => (i % 7) / 7),
    skinIndex: Uint16Array.from({ length: n * 4 }, (_, i) => i % 67),
    skinWeight: Float32Array.from({ length: n * 4 }, (_, i) => [0.5, 0.3, 0.15, 0.05][i % 4]),
    index: Uint32Array.from([0, 1, 2, 69999, 2, 1, 5, 6, 7].slice(0, m)),
  };
  const back = unpackCloth(packCloth(c));
  for (let i = 0; i < n * 3; i++) assert.ok(Math.abs(back.positions[i] - c.positions[i]) < 1.8 / 65535 + 1e-6);
  for (let i = 0; i < n * 3; i++) assert.ok(Math.abs(back.normals[i] - c.normals[i]) < 1e-4);
  for (let i = 0; i < n * 2; i++) assert.ok(Math.abs(back.uv[i] - c.uv[i]) < 1e-4);
  assert.deepEqual([...back.skinIndex.slice(0, 8)], [...c.skinIndex.slice(0, 8)]);
  for (let i = 0; i < n; i++) { const s = back.skinWeight[i * 4] + back.skinWeight[i * 4 + 1] + back.skinWeight[i * 4 + 2] + back.skinWeight[i * 4 + 3]; assert.ok(Math.abs(s - 1) < 1e-6); }
  assert.deepEqual([...back.index], [...c.index]);
  assert.throws(() => unpackCloth(new Uint8Array(40)), /not a frozen cloth/);
  // (a small one keeps its corners in 16 bits)
  const small = { ...c, positions: c.positions.slice(0, 30), normals: c.normals.slice(0, 30), uv: c.uv.slice(0, 20), skinIndex: c.skinIndex.slice(0, 40), skinWeight: c.skinWeight.slice(0, 40), index: Uint32Array.from([0, 1, 2]) };
  assert.ok(packCloth(small).length < 36 + 10 * 24 + 3 * 4);
  assert.throws(() => packCloth({ ...small, skinIndex: small.skinIndex.map(() => 300) }), /256 bones/);
});

test('a box layout: each triangle flat on the side it faces, its points split between sides, islands packed apart', () => {
  // a cube (8 points, 12 triangles, each face two triangles facing out)
  const p = Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
  const index = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const box = boxLayout(p, index);
  // six sides, four points each: every corner of the cube split three ways
  assert.equal(box.from.length, 24);
  assert.equal(box.index.length, index.length);
  for (let t = 0; t < index.length; t++) assert.equal(box.from[box.index[t]], index[t], `corner ${t} keeps its original`);
  assert.equal(new Set(islandsOf(24, box.index)).size, 6, 'one island a side');
  // each triangle laid flat keeps its area (a face of the cube: half a square a triangle)
  for (let t = 0; t < box.index.length; t += 3) {
    const [a, b, c] = [box.index[t], box.index[t + 1], box.index[t + 2]].map((i) => [box.uv[i * 2], box.uv[i * 2 + 1]]);
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    assert.ok(Math.abs(area - 0.5) < 1e-6, `triangle ${t / 3} laid at ${area}`);
  }
  const packed = packLayout(box.uv, box.index);
  for (const v of packed) assert.ok(v >= 0 && v <= 1);
});

console.log(failures.join('\n'));
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
