// ============================================================================
// creaseFix.ts -- 🩹 HER CREASE, SMOOTHED AS THE BUILDER SMOOTHS IT
// (Joshua, 2026-12-03, of dark spots under her breasts in PocketForge that the
// Character Builder hasn't: "I changed it from 0-200% in CCBS and it showed for a
// split second and it automatically corrected the skin… not sure if we are
// missing a step").
//
// We were. Her big breast and belly shapes, summed, fold the skin under her
// breasts over itself, and a folded triangle draws dark. The builder's room
// repairs it a moment after her controls rest (its `bodyCrease.ts`: the fold
// untangled and its shading mended, worked out in a worker, `creaseWorker.ts`,
// from `creaseRelax.ts`). PocketForge bakes her shapes into her points
// (live3d.ts `shapeLevels`) and never did. Now each bake of her body file is
// handed to the builder's own crease worker -- its very arithmetic, on the same
// zone of her -- and its answer written into the baked points when it comes
// back (a moment later, as in the builder). Where a worker can't start (a game
// exported as one page), the same arithmetic runs on the page, after a breath.
//
// Her body is told by its shape keys: a part with the builder's breast and belly
// keys (`breast100`, `belly200`), the biggest of them -- her skin (her bikini is
// a part of its own and is left as it is).
// ============================================================================
import { prepareCrease, relaxCrease, type CreaseMesh, type CreaseResult } from '@ccbs/view/creaseRelax';
import { zoneTest, type CreaseReply, type CreaseRequest } from '@ccbs/view/creaseWorker';
import { SARAH_V2_CREASE_ZONE } from '@ccbs/sarahlab/bodyCrease';

/** How long after her last new shape her crease is worked out, ms (the builder's CREASE_SETTLE_MS). */
export const CREASE_FIX_SETTLE_MS = 120;

/** Her body's rest shape, once: the points and normals her shapes are summed over, and her triangles. */
export interface CreaseBody { base: Float32Array; baseNormal: Float32Array; index: Uint32Array }
/** One shape of her to repair: her summed points and normals (every vertex of her body), and where the answer goes. */
export interface CreaseJob { pos: Float32Array; nrm: Float32Array; apply(result: CreaseResult): void; stillWanted(): boolean }

interface Pending { body: CreaseBody; job: CreaseJob }

export class CreaseFix {
  private worker: Worker | null | undefined;
  /** The body the worker is prepared for (its rest points' array), and its local vertices once it says so. */
  private workerFor: Float32Array | null = null;
  private reps: Uint32Array | null = null;
  private bodyId = 0;
  private seq = 0;
  private inflight: { seq: number; job: CreaseJob; body: CreaseBody } | null = null;
  private waiting: Pending | null = null;
  private timer = 0;
  /** On the page: the prepared body (where no worker can start). */
  private local: { base: Float32Array; mesh: CreaseMesh } | null = null;
  /** What the last repair found and left (for a probe). */
  last: { folds: number; crossings: number; leftFolds: number; leftCrossings: number; ms: number; where: 'worker' | 'page' } | null = null;

  /** A new shape of her: worked out once her shape has rested a moment (only the newest is). */
  ask(body: CreaseBody, job: CreaseJob) {
    this.waiting = { body, job };
    if (typeof window === 'undefined') { this.run(); return; }
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.run(), CREASE_FIX_SETTLE_MS);
  }

  dispose() {
    if (typeof window !== 'undefined') window.clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.waiting = null;
    this.inflight = null;
  }

  private run() {
    const w = this.waiting;
    if (!w || this.inflight) return;
    if (!w.job.stillWanted()) { this.waiting = null; return; }
    if (this.worker === undefined) this.worker = startWorker((m) => this.received(m), () => this.lost());
    if (!this.worker) { this.waiting = null; this.solveHere(w); return; }
    if (this.workerFor !== w.body.base) {
      this.workerFor = w.body.base;
      this.reps = null;
      const id = ++this.bodyId;
      const request: CreaseRequest = { type: 'prepare', body: id, base: w.body.base.slice(), baseNormal: w.body.baseNormal.slice(), index: w.body.index.slice(), zone: SARAH_V2_CREASE_ZONE };
      this.worker.postMessage(request, [request.base.buffer, request.baseNormal.buffer, request.index.buffer]);
    }
    if (!this.reps) return;   // (posted once the worker says it is prepared)
    this.waiting = null;
    const { position, normal } = gather(w.job, this.reps);
    this.inflight = { seq: ++this.seq, job: w.job, body: w.body };
    const request: CreaseRequest = { type: 'solve', body: this.bodyId, seq: this.inflight.seq, position, normal };
    this.worker.postMessage(request, [position.buffer, normal.buffer]);
  }

  private received(m: CreaseReply) {
    if (m.type === 'prepared') { if (m.body === this.bodyId) { this.reps = m.reps; this.run(); } return; }
    const f = this.inflight;
    if (!f || m.seq !== f.seq) return;
    this.inflight = null;
    if (m.type === 'solved') {
      this.note(m.result, m.ms, 'worker');
      if (f.job.stillWanted()) f.job.apply(m.result);
    }
    this.run();
  }

  /** The worker failed to start or broke: the rest is done on the page. */
  private lost() {
    this.worker?.terminate();
    this.worker = null;
    const f = this.inflight;
    this.inflight = null;
    // (a shape it was working on, and none newer asked for: worked out here instead)
    if (f && !this.waiting) this.waiting = { body: f.body, job: f.job };
    this.run();
  }

  private solveHere(w: Pending) {
    const t0 = performance.now();
    if (!this.local || this.local.base !== w.body.base) {
      this.local = { base: w.body.base, mesh: prepareCrease(w.body.base, w.body.baseNormal, w.body.index, zoneTest(SARAH_V2_CREASE_ZONE)) };
    }
    const { position, normal } = gather(w.job, this.local.mesh.reps);
    const result = relaxCrease(this.local.mesh, position, normal);
    this.note(result, performance.now() - t0, 'page');
    if (w.job.stillWanted()) w.job.apply(result);
  }

  private note(r: CreaseResult, ms: number, where: 'worker' | 'page') {
    this.last = { folds: r.found.folds, crossings: r.found.crossings, leftFolds: r.left.folds, leftCrossings: r.left.crossings, ms, where };
    console.info(`🩹 her crease (${where}, ${Math.round(ms)} ms): ${r.found.folds} folds and ${r.found.crossings} crossings found, ${r.left.folds} and ${r.left.crossings} left`);
  }
}

/** Her summed points and normals at the worker's local vertices (one xyz each). */
function gather(job: CreaseJob, reps: Uint32Array): { position: Float32Array; normal: Float32Array } {
  const n = reps.length, position = new Float32Array(3 * n), normal = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const v = 3 * reps[i];
    position[3 * i] = job.pos[v]; position[3 * i + 1] = job.pos[v + 1]; position[3 * i + 2] = job.pos[v + 2];
    normal[3 * i] = job.nrm[v]; normal[3 * i + 1] = job.nrm[v + 1]; normal[3 * i + 2] = job.nrm[v + 2];
  }
  return { position, normal };
}

/**
 * The answer written into her summed points: each changed vertex moved by its offset, and given its mended normal where
 * it has one (NaN: its own stays). `pos` / `nrm` are her whole body's (every vertex, xyz).
 */
export function layCrease(result: CreaseResult, pos: Float32Array, nrm: Float32Array | null) {
  const { vertices, offset, normal } = result;
  for (let i = 0; i < vertices.length; i++) {
    const v = 3 * vertices[i];
    pos[v] += offset[3 * i]; pos[v + 1] += offset[3 * i + 1]; pos[v + 2] += offset[3 * i + 2];
    if (nrm && !Number.isNaN(normal[3 * i])) { nrm[v] = normal[3 * i]; nrm[v + 1] = normal[3 * i + 1]; nrm[v + 2] = normal[3 * i + 2]; }
  }
}

function startWorker(received: (m: CreaseReply) => void, lost: () => void): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    const w = new Worker(new URL('../../ccbs/src/view/creaseWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<CreaseReply>) => received(e.data);
    w.onerror = (e) => { e.preventDefault(); lost(); };
    return w;
  } catch {
    return null;
  }
}
