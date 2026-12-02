// scripts/test-baked-look.mts
// ------------------------------------------------------------
// 🧊 A baked Character Builder character (Part 4):   npx tsx scripts/test-baked-look.mts
//  • HER SHAPE (src/ccbsLive/bakedShape.ts): what the builder's room did to her points and normals over the body
//    file's own is kept for the moved points alone, to its step, gzipped and back, and laid on a body of the file's
//    point count only;
//  • HER PIECES IN THE PROJECT (src/modelBytes.ts): a baked picture or shape is read from the project's assets, a
//    missing one says so; an exported game carries her hair file inside it (once for two characters with the same),
//    from the builder's site her body came from.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { layShape, packShape, shapeOver, unpackShape, unzipShape, zipShape } from '../src/ccbsLive/bakedShape.ts';
import { builderSiteOf, modelBytes, withModelsInside } from '../src/modelBytes.ts';
import type { ModelLook, Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

/** A made-up body: `n` points, a few of them moved and turned by the "room". */
function bodies(n: number, moved: number[]) {
  const filePos = new Float32Array(n * 3), fileNrm = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { filePos[i] = Math.sin(i * 1.7) * 0.8; fileNrm[i] = Math.cos(i * 0.9); }
  const roomPos = filePos.slice(), roomNrm = fileNrm.slice();
  for (const [k, i] of moved.entries()) {
    roomPos[i * 3] += 0.001 * (k + 1); roomPos[i * 3 + 1] -= 0.027; roomPos[i * 3 + 2] += 0.0004;
    roomNrm[i * 3] += 0.05; roomNrm[i * 3 + 2] -= 0.2;
  }
  return { filePos, fileNrm, roomPos, roomNrm };
}

await test('her shape keeps the moved points alone, to its step', () => {
  const b = bodies(500, [3, 40, 41, 499]);
  // (a move under a hundredth of a millimetre is not a move: the file's quantizing)
  b.roomPos[7 * 3] += 2e-6;
  const s = shapeOver(b.filePos, b.fileNrm, b.roomPos, b.roomNrm);
  assert.deepEqual([...s.index], [3, 40, 41, 499]);
  const back = unpackShape(packShape(s));
  assert.equal(back.points, 500);
  assert.deepEqual([...back.index], [3, 40, 41, 499]);
  for (let k = 0; k < 12; k++) {
    assert.ok(Math.abs(back.dpos[k] - s.dpos[k]) < 2e-6, `move ${k}: ${back.dpos[k]} vs ${s.dpos[k]}`);
    assert.ok(Math.abs(back.dnrm[k] - s.dnrm[k]) < 2e-5, `normal ${k}`);
  }
});

await test('laid on a body of the file\'s points it gives the room\'s shape; on another body nothing', () => {
  const b = bodies(300, [0, 150, 299]);
  const s = unpackShape(packShape(shapeOver(b.filePos, b.fileNrm, b.roomPos, b.roomNrm)));
  const pos = b.filePos.slice(), nrm = b.fileNrm.slice();
  layShape(s, pos, nrm);
  for (let i = 0; i < pos.length; i++) {
    assert.ok(Math.abs(pos[i] - b.roomPos[i]) < 2e-6, `point ${i}`);
    assert.ok(Math.abs(nrm[i] - b.roomNrm[i]) < 2e-5, `normal ${i}`);
  }
  const other = new Float32Array(301 * 3);
  layShape(s, other, null);
  assert.ok(other.every((v) => v === 0));
});

await test('gzipped and back; a shape not gzipped reads as it is; not a shape is refused', async () => {
  const b = bodies(2000, Array.from({ length: 400 }, (_, i) => i * 5));
  const bytes = packShape(shapeOver(b.filePos, b.fileNrm, b.roomPos, b.roomNrm));
  const zipped = await zipShape(bytes);
  const z = new Uint8Array(await zipped.arrayBuffer());
  assert.equal(zipped.type, 'application/gzip');
  assert.deepEqual([z[0], z[1]], [0x1f, 0x8b]);
  assert.ok(z.length < bytes.length, `${z.length} < ${bytes.length}`);
  assert.deepEqual(await unzipShape(z.buffer), bytes);
  assert.deepEqual(await unzipShape(bytes.slice().buffer), bytes);
  assert.throws(() => unpackShape(new Uint8Array(40)), /not a baked shape/);
  const cut = bytes.slice(0, 30);
  assert.throws(() => unpackShape(cut), /cut short/);
});

/** A project with one asset (bytes 1, 2, 3) and two baked characters wearing the same hair, from a local builder site. */
function bakedProject(): Project {
  const look = (name: string): ModelLook => ({
    name, url: 'http://127.0.0.1:8777/Custom-Character-Builder-System/models/sarah-v2-body-slim.glb', assetId: 'body',
    elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [], human: true,
    baked: { book: {}, name, albedo: 'pic', shape: 'shape', hair: { style: 'ponytail', file: 'models/hair/ponytail.glb', colour: null, length: 1 }, pieces: [], notPieces: [], belly: 0, bakedAt: '2026-12-02' },
  } as ModelLook);
  return {
    objects: [{ name: 'Mary', sprite: { shape: 'model', model: look('Mary') } }, { name: 'Ann', sprite: { shape: 'model', model: look('Ann') } }],
    assets: [{ id: 'pic', name: 'Mary · baked skin', mime: 'image/webp', dataUrl: 'data:image/webp;base64,AQID' },
      { id: 'body', name: 'body.glb', mime: 'model/gltf-binary', dataUrl: 'data:model/gltf-binary;base64,BAU=' }],
  } as unknown as Project;
}

await test('a baked piece is read from the project; a missing one says so', async () => {
  const p = bakedProject(), look = p.objects[0].sprite.model!;
  assert.deepEqual([...new Uint8Array(await modelBytes(p, look, 'pic'))], [1, 2, 3]);
  await assert.rejects(() => modelBytes(p, look, 'shape'), /missing from the project/);
});

await test('an exported game carries her hair inside, once, from her body\'s builder site', async () => {
  assert.equal(builderSiteOf({ url: 'http://127.0.0.1:8777/Custom-Character-Builder-System/models/sarah-v2-body-slim.glb' } as ModelLook), 'http://127.0.0.1:8777/Custom-Character-Builder-System/');
  assert.equal(builderSiteOf({} as ModelLook), 'https://capflyingfun.github.io/Custom-Character-Builder-System/');
  const asked: string[] = [];
  const was = globalThis.fetch;
  globalThis.fetch = (async (url: string) => { asked.push(String(url)); return new Response(new Uint8Array([9, 8, 7])); }) as typeof fetch;
  try {
    const p = bakedProject();
    const out = await withModelsInside(p, 'all');
    assert.deepEqual(asked, ['http://127.0.0.1:8777/Custom-Character-Builder-System/models/hair/ponytail.glb']);
    const a = out.objects[0].sprite.model!.baked!.hair!.asset!, b = out.objects[1].sprite.model!.baked!.hair!.asset!;
    assert.ok(a && a === b);
    const hair = out.assets.find((x) => x.id === a)!;
    assert.equal(hair.mime, 'model/gltf-binary');
    assert.deepEqual([...new Uint8Array(await modelBytes(out, out.objects[0].sprite.model!, a))], [9, 8, 7]);
    // (the editor's project is not changed; a saved .zip carries no hair: it's on the builder's site)
    assert.equal(p.objects[0].sprite.model!.baked!.hair!.asset, undefined);
    asked.length = 0;
    await withModelsInside(p, 'portable');
    assert.deepEqual(asked, []);
  } finally { globalThis.fetch = was; }
});

console.log(failures.join('\n'));
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
