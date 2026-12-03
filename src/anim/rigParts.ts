// anim/rigParts.ts
// ------------------------------------------------------------
// 🧩 A SKELETON'S PARTS (Phase 6, the bone editor and animator): the groups, left/right pairs, turn limits and named
// points kept in a rig layout's book (rigs.ts; types.ts RigBook) -- found by themselves where they can be, and changed
// by his hand.
//
// A BONE IS A BONE (Joshua, 2026-12-03: "a bone is a bone… don't separate groups… you can create and save your own
// groups like bugs, etc"): a person's ready set is a group list like any he makes for a bug or a dino. Only
// personGroups knows what a person is, and only from the joints the Character Builder's reading of a skeleton found
// (measureHuman): every other helper here works on any skeleton.
//
// WHAT A GROUP MEANS (the animator's contract):
//   • A group's turn is given to EVERY bone in it -- Beyond Extinction's way: its fingers group, turned, curled every
//     finger joint by that turn, so one slider closes a hand into a fist.
//   • A group marked `chain` SPREADS its turn along its bones instead, each bone taking a share, so the chain as a whole
//     turns by the group's turn: a tail or a spine curls round rather than every bone taking the whole turn (which would
//     coil it up tight).
//
// LEFT AND RIGHT: a pair is [the bone at +x, its mirror] -- for a model facing +z (glTF's way, and Meshy's), its own
// left. A person's "L" and "R" groups are the person's own sides as the joints have them.
//
// Pure: no three, no page. Every change returns a NEW book: what it changes is new, the rest is shared with the old.
// ------------------------------------------------------------
import { boneTree, type RigBone } from '../rigs';
import type { HumanJoints } from '../vendor/ccbs/humanRig';
import type { BoneGroup, BoneLimit, BonePoint, RigBook } from '../types';

/** A bone's place, by its index in the layout: [x, y, z] in the model's frame (the bind pose's). */
export type BonePlace = readonly [number, number, number];

/** A person's ready groups, in the order personGroups gives them: id → name (Beyond Extinction's 18, and the shoulders). */
export const PERSON_GROUP_NAMES: Readonly<Record<string, string>> = {
  spine: 'Spine', head: 'Head',
  shoulder_l: 'L Shoulder', uparm_l: 'L Upper Arm', forearm_l: 'L Forearm', hand_l: 'L Hand', fingers_l: 'L Fingers', thumb_l: 'L Thumb',
  thigh_l: 'L Thigh', shin_l: 'L Shin', foot_l: 'L Foot',
  shoulder_r: 'R Shoulder', uparm_r: 'R Upper Arm', forearm_r: 'R Forearm', hand_r: 'R Hand', fingers_r: 'R Fingers', thumb_r: 'R Thumb',
  thigh_r: 'R Thigh', shin_r: 'R Shin', foot_r: 'R Foot',
};

/** The widest a turn limit reaches either way, degrees from rest. */
export const LIMIT_MOST = 180;

/** Longest point name kept (a name, not a note: as a bone's friendly name, rigs.ts BONE_NAME_MOST). */
export const POINT_NAME_MOST = 40;

/** Longest group id made (a slug of its name). */
export const GROUP_ID_MOST = 32;

// ---------------------------------------------------------------- the tree

/** Each bone's children by index, in the file's order (a parent outside the skeleton, or the bone itself: a root). */
function childrenOf(layout: readonly RigBone[]): number[][] {
  const kids: number[][] = layout.map(() => []);
  layout.forEach((b, i) => { if (b.parent >= 0 && b.parent < layout.length && b.parent !== i) kids[b.parent].push(i); });
  return kids;
}

/** A bone and every bone under it, by index (each once, even in a broken file's loop). */
function subtree(kids: readonly number[][], top: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const stack = [top];
  while (stack.length) {
    const i = stack.pop()!;
    if (seen.has(i)) continue;
    seen.add(i);
    out.push(i);
    for (let k = kids[i].length - 1; k >= 0; k--) stack.push(kids[i][k]);
  }
  return out;
}

/** The bones from `from` down to `to`, both in, root first; null when `from` is not `to` or above it. */
function lineage(layout: readonly RigBone[], from: number, to: number): number[] | null {
  const out: number[] = [];
  let at = to;
  for (let steps = 0; steps <= layout.length; steps++) {
    out.push(at);
    if (at === from) return out.reverse();
    const p = layout[at].parent;
    if (p < 0 || p >= layout.length || p === at) return null;
    at = p;
  }
  return null; // (a loop in a broken file)
}

/** Each bone name's place in the tree's order (boneTree: root first, children after their parent); a name twice: its first. */
function treeRanks(layout: readonly RigBone[]): Map<string, number> {
  const rank = new Map<string, number>();
  boneTree(layout).forEach((t, r) => { const name = layout[t.index].name; if (!rank.has(name)) rank.set(name, r); });
  return rank;
}

/** Names the ranks know, each once, sorted by them. */
function byRank(rank: ReadonlyMap<string, number>, bones: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const b of bones) if (rank.has(b) && !seen.has(b)) { seen.add(b); out.push(b); }
  return out.sort((a, b) => rank.get(a)! - rank.get(b)!);
}

/**
 * 🌳 Bone names sorted root first by the tree (rigs.ts boneTree's order: children after their parent, brothers in the
 * file's order). Each name once; a name the layout doesn't have is dropped.
 */
export function treeOrder(layout: readonly RigBone[], bones: Iterable<string>): string[] {
  return byRank(treeRanks(layout), bones);
}

/** A place read safely: three finite numbers, else none. */
function placeOf(pos: readonly BonePlace[], i: number): BonePlace | null {
  const p = pos[i];
  return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]) ? p : null;
}

// ---------------------------------------------------------------- a person's ready set

/**
 * 🧍 A person's ready groups (Beyond Extinction's 18 and the shoulders), from the joints the Character Builder's reading
 * of a skeleton found (measureHuman: role → bone index) and each bone's place (`pos`, by index). Ids and names as
 * PERSON_GROUP_NAMES, in its order; "L" and "R" are the person's own sides (the joints' L and R):
 *   • spine "Spine" (chain): the bones above the pelvis up to the chest -- joints.spine to joints.chest, and any bone
 *     between the pelvis and joints.spine as well: the whole back, as Beyond Extinction's Spine was (Bone_005 up to
 *     Bone_002, the chest, on a Meshy person, where measureHuman's spine joint is Bone_004: MEASURED on the Character
 *     Builder's Jack and Sarah). No pelvis above the chest: joints.spine to joints.chest.
 *   • head "Head" (chain): joints.neck up to joints.head.
 *   • shoulder_l "L Shoulder": the bones between the chest and the shoulder joint (a clavicle), when there are any.
 *   • uparm_l, forearm_l, hand_l: the shoulder's, the elbow's and the wrist's bone, one each.
 *   • fingers_l "L Fingers": every bone of the hand's finger chains but the thumb's. thumb_l "L Thumb": the chain
 *     whose first bone is NEAREST the wrist (by `pos`). The chains start where the hand BRANCHES: the wrist's own
 *     children, or, past a PALM (a run of only children below the wrist: Meshy's people have one bone between the wrist
 *     and five chains of four), the children of the first bone below the wrist with two or more. A palm's bones are in
 *     no group (a group's turn on them would add to the wrist's: he turns them as bones). One chain all the way down (a
 *     mitten) is all fingers and no thumb; a wrist with nothing under it has neither group.
 *   • thigh_l, shin_l: the hip's and the knee's bone. foot_l: the ankle's bone and every bone under it (its toes).
 *   • the same for _r.
 * A group whose bones it can't find (a joint that is not a bone of the layout) is left out.
 */
export function personGroups(layout: readonly RigBone[], joints: HumanJoints, pos: readonly BonePlace[]): BoneGroup[] {
  const ok = (i: number) => Number.isInteger(i) && i >= 0 && i < layout.length;
  const kids = childrenOf(layout);
  const rank = treeRanks(layout);
  const made = new Map<string, BoneGroup>();
  const put = (id: string, at: readonly number[] | null | undefined, chain = false) => {
    if (!at?.length) return;
    const bones = byRank(rank, at.map((i) => layout[i].name));
    if (!bones.length) return;
    made.set(id, chain ? { id, name: PERSON_GROUP_NAMES[id], bones, chain: true } : { id, name: PERSON_GROUP_NAMES[id], bones });
  };

  // the back: from just above the hips to the chest
  if (ok(joints.chest)) {
    const fromHips = ok(joints.pelvis) && joints.pelvis !== joints.chest ? lineage(layout, joints.pelvis, joints.chest) : null;
    put('spine', fromHips ? fromHips.slice(1) : ok(joints.spine) ? lineage(layout, joints.spine, joints.chest) : null, true);
  }
  if (ok(joints.neck) && ok(joints.head)) put('head', lineage(layout, joints.neck, joints.head), true);

  const sides = [
    { s: 'l', shoulder: joints.shoulderL, elbow: joints.elbowL, wrist: joints.wristL, hip: joints.hipL, knee: joints.kneeL, ankle: joints.ankleL },
    { s: 'r', shoulder: joints.shoulderR, elbow: joints.elbowR, wrist: joints.wristR, hip: joints.hipR, knee: joints.kneeR, ankle: joints.ankleR },
  ];
  for (const j of sides) {
    if (ok(joints.chest) && ok(j.shoulder) && j.shoulder !== joints.chest) put(`shoulder_${j.s}`, lineage(layout, joints.chest, j.shoulder)?.slice(1, -1));
    if (ok(j.shoulder)) put(`uparm_${j.s}`, [j.shoulder]);
    if (ok(j.elbow)) put(`forearm_${j.s}`, [j.elbow]);
    if (ok(j.wrist)) {
      put(`hand_${j.s}`, [j.wrist]);
      // the fingers start where the hand branches: at the wrist, or past a palm bone or two (Meshy's people: the wrist
      // → one bone → five chains of four, MEASURED on the Character Builder's Jack and Sarah)
      const palm: number[] = [];
      let branch = j.wrist;
      while (kids[branch].length === 1 && palm.length <= layout.length) { branch = kids[branch][0]; palm.push(branch); }
      const mitten = kids[branch].length === 0; // (one chain all the way down: no palm, no thumb, all fingers)
      const chains = mitten ? kids[j.wrist] : kids[branch];
      let thumb = -1;
      const w = placeOf(pos, j.wrist);
      if (chains.length >= 2 && w) {
        let best = Infinity;
        for (const k of chains) {
          const p = placeOf(pos, k);
          if (!p) continue;
          const d = Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]);
          if (d < best) { best = d; thumb = k; }
        }
      }
      put(`fingers_${j.s}`, chains.filter((k) => k !== thumb).flatMap((k) => subtree(kids, k)));
      if (thumb >= 0) put(`thumb_${j.s}`, subtree(kids, thumb));
    }
    if (ok(j.hip)) put(`thigh_${j.s}`, [j.hip]);
    if (ok(j.knee)) put(`shin_${j.s}`, [j.knee]);
    if (ok(j.ankle)) put(`foot_${j.s}`, subtree(kids, j.ankle));
  }
  return Object.keys(PERSON_GROUP_NAMES).map((id) => made.get(id)).filter((g): g is BoneGroup => !!g);
}

// ---------------------------------------------------------------- left and right

/** One reading of a name's side: the other side's name, and whether this name's own side is the left. */
interface SideSwap { other: string; left: boolean }

/** A side word turned to the other side, in the same case ("L" → "R", "left" → "right", "Left" → "Right"). */
function flipSide(t: string): string {
  const low = t.toLowerCase();
  const to = low === 'l' ? 'r' : low === 'r' ? 'l' : low === 'left' ? 'right' : 'left';
  if (t === t.toUpperCase()) return to.toUpperCase();
  if (t[0] === t[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
}

/**
 * Every way a bone's name reads as one side, each with the other side's name. A side word is L, R, Left or Right in
 * any case, set off by _ . - or a space (as a prefix, a suffix or between two: "Arm_L", "L_Arm", "arm.l",
 * "Bip01 L Hand"), or a capital Left / Right word against the next ("LeftArm", "ArmRight", "Character1_LeftHand");
 * and Daz's lowercase l / r against a capital at the very start ("lHand"). A namespace in front ("mixamorig:", up to
 * the last ':' or '|') is kept as it is.
 */
function sideSwaps(name: string): SideSwap[] {
  const cut = Math.max(name.lastIndexOf(':'), name.lastIndexOf('|')) + 1;
  const ns = name.slice(0, cut);
  const parts = name.slice(cut).split(/([_.\- ])/); // (the separators kept, at the odd places)
  const out: SideSwap[] = [];
  for (let k = 0; k < parts.length; k += 2) {
    const piece = parts[k];
    const swap = (from: number, to: number) => {
      const word = piece.slice(from, to);
      const next = parts.slice();
      next[k] = piece.slice(0, from) + flipSide(word) + piece.slice(to);
      out.push({ other: ns + next.join(''), left: /^l/i.test(word) });
    };
    const rest = parts.filter((p, i) => i % 2 === 0 && i !== k).join('');
    if (rest && /^(l|r|left|right)$/i.test(piece)) swap(0, piece.length);
    let m = /^(Left|Right)(?=[A-Z0-9])/.exec(piece);
    if (m) swap(0, m[1].length);
    m = /(?<=[a-z0-9])(Left|Right)$/.exec(piece);
    if (m) swap(piece.length - m[1].length, piece.length);
    if (k === 0 && /^[lr][A-Z]/.test(piece)) swap(0, 1);
  }
  return out;
}

/**
 * ↔ Left and right pairs, by the bones' names in the file. Each pair is [a, b] with `a` THE BONE AT +x (a model facing
 * +z, glTF's way: its own left) -- or, where their places can't tell, the one whose name says left.
 *   1. BY NAME: a name with a side word (sideSwaps: "Arm_L", "L_Arm", "arm.l", "LeftArm", "mixamorig:LeftHand",
 *      "Bip01 L Hand"; "LeftArm"-like only with a capital Left / Right) whose other side's name is a bone too.
 *   2. BY PLACE, for the bones still alone: the model's middle is the median x of every bone; a bone at least
 *      tol × the layout's size (its largest extent) off the middle pairs with the bone at the mirrored x and the same y
 *      and z, all within that reach, on the other side, at the same depth in the tree -- the nearest first. Meshy's
 *      rigs, whose bones are Bone_000…, pair this way.
 * Each bone is in one pair at most; a name two bones share is never paired (a pair names its bones). The pairs come in
 * the tree's order (by the higher bone of each).
 */
export function findPairs(layout: readonly RigBone[], pos: readonly BonePlace[], tol = 0.02): [string, string][] {
  const n = layout.length;
  const count = new Map<string, number>();
  for (const b of layout) count.set(b.name, (count.get(b.name) ?? 0) + 1);
  const unique = (i: number) => count.get(layout[i].name) === 1;
  const index = new Map<string, number>();
  layout.forEach((b, i) => { if (unique(i)) index.set(b.name, i); });
  const depth = new Array<number>(n).fill(0), rank = new Array<number>(n).fill(0);
  const order = boneTree(layout);
  order.forEach((t, r) => { depth[t.index] = t.depth; rank[t.index] = r; });
  const paired = new Uint8Array(n);
  const found: [number, number][] = [];

  // 1. by name
  for (const { index: i } of order) {
    if (paired[i] || !unique(i)) continue;
    for (const swap of sideSwaps(layout[i].name)) {
      const j = index.get(swap.other);
      if (j === undefined || j === i || paired[j]) continue;
      paired[i] = paired[j] = 1;
      const pi = placeOf(pos, i), pj = placeOf(pos, j);
      const iFirst = pi && pj && pi[0] !== pj[0] ? pi[0] > pj[0] : swap.left;
      found.push(iFirst ? [i, j] : [j, i]);
      break;
    }
  }

  // 2. by place
  const xs: number[] = [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const p = placeOf(pos, i);
    if (!p) continue;
    xs.push(p[0]);
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
  }
  if (xs.length >= 2) {
    xs.sort((a, b) => a - b);
    const h = xs.length >> 1;
    const mid = xs.length % 2 ? xs[h] : (xs[h - 1] + xs[h]) / 2;
    const reach = Math.max(0, tol) * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    if (reach > 0) {
      const plus: number[] = [], minus: number[] = [];
      for (let i = 0; i < n; i++) {
        const p = placeOf(pos, i);
        if (paired[i] || !p || !unique(i)) continue;
        if (p[0] - mid >= reach) plus.push(i);
        else if (mid - p[0] >= reach) minus.push(i);
      }
      const near: { a: number; b: number; d: number }[] = [];
      for (const a of plus) {
        const pa = placeOf(pos, a)!, mx = 2 * mid - pa[0];
        for (const b of minus) {
          if (depth[a] !== depth[b]) continue;
          const pb = placeOf(pos, b)!;
          const dx = Math.abs(pb[0] - mx), dy = Math.abs(pb[1] - pa[1]), dz = Math.abs(pb[2] - pa[2]);
          if (dx > reach || dy > reach || dz > reach) continue;
          near.push({ a, b, d: Math.hypot(dx, dy, dz) });
        }
      }
      near.sort((p, q) => p.d - q.d || rank[p.a] - rank[q.a] || rank[p.b] - rank[q.b]);
      for (const { a, b } of near) {
        if (paired[a] || paired[b]) continue;
        paired[a] = paired[b] = 1;
        found.push([a, b]);
      }
    }
  }

  found.sort((p, q) => Math.min(rank[p[0]], rank[p[1]]) - Math.min(rank[q[0]], rank[q[1]]));
  return found.map(([a, b]) => [layout[a].name, layout[b].name]);
}

// ---------------------------------------------------------------- the hips

/**
 * 🕺 The bone the hips' moves (BoneKey.hips) move, when the book says none: the pelvis role's bone when a person's
 * joints are given (and it is a bone of the layout), else the first bone in the tree's order that has children, else
 * the first bone ('' for a layout with no bones).
 */
export function defaultHips(layout: readonly RigBone[], joints?: HumanJoints): string {
  if (joints && Number.isInteger(joints.pelvis) && joints.pelvis >= 0 && joints.pelvis < layout.length) return layout[joints.pelvis].name;
  const kids = childrenOf(layout);
  const order = boneTree(layout);
  const first = order.find((t) => kids[t.index].length) ?? order[0];
  return first ? layout[first.index].name : '';
}

// ---------------------------------------------------------------- groups by hand

/**
 * 🆔 An id for a new group: a slug of its name (lowercase letters and digits, '-' between words, accents taken off,
 * at most GROUP_ID_MOST characters; "group" for a name with none), made unique among the book's groups: "tail",
 * "tail-2", "tail-3"…
 */
export function newGroupId(existing: readonly BoneGroup[], name: string): string {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, GROUP_ID_MOST).replace(/-+$/, '') || 'group';
  const taken = new Set(existing.map((g) => g.id));
  if (!taken.has(base)) return base;
  for (let k = 2; ; k++) if (!taken.has(`${base}-${k}`)) return `${base}-${k}`;
}

/**
 * ☑ A bone put into a group, or taken out when it is in already. Returns a NEW group (its id, name and chain kept):
 * an added bone takes its place in the tree's order (a chain's order, root first). A bone the layout doesn't have is
 * not added; bones already in the group that the layout doesn't have are kept, after the rest (cleanBook drops them).
 */
export function toggleBone(group: BoneGroup, bone: string, layout: readonly RigBone[]): BoneGroup {
  if (group.bones.includes(bone)) return { ...group, bones: group.bones.filter((b) => b !== bone) };
  const rank = treeRanks(layout);
  if (!rank.has(bone)) return { ...group, bones: [...group.bones] };
  return { ...group, bones: [...byRank(rank, [...group.bones, bone]), ...group.bones.filter((b) => !rank.has(b))] };
}

// ---------------------------------------------------------------- a book kept to its layout

/** A limit's axes copied, each a [least, most] of two numbers; null when none is left. */
function copyLimit(limit: BoneLimit | undefined): BoneLimit | null {
  if (!limit) return null;
  const out: BoneLimit = {};
  for (const axis of ['x', 'y', 'z'] as const) {
    const r = limit[axis];
    if (Array.isArray(r) && r.length === 2 && typeof r[0] === 'number' && typeof r[1] === 'number') out[axis] = [r[0], r[1]];
  }
  return Object.keys(out).length ? out : null;
}

/**
 * 🧹 A copy of a book kept to a layout: groups keep only the bones the layout has (each once; a group left empty is
 * dropped), pairs only when both bones are there (each pair once), limits and points only for bones it has (a limits
 * map or a points list left empty is taken out), and hips left out when it names a bone it hasn't (back to the
 * default). The groups and pairs lists stay, even emptied (an editor may read "none yet" from their absence). Names,
 * clips and poses are untouched (the same objects).
 */
export function cleanBook(book: RigBook, layout: readonly RigBone[]): RigBook {
  const known = new Set(layout.map((b) => b.name));
  const out: RigBook = { ...book };
  if (book.groups) {
    out.groups = book.groups
      .map((g) => ({ ...g, bones: [...new Set(g.bones.filter((b) => known.has(b)))] }))
      .filter((g) => g.bones.length);
  }
  if (book.pairs) {
    const seen = new Set<string>();
    out.pairs = [];
    for (const [a, b] of book.pairs) {
      if (a === b || !known.has(a) || !known.has(b)) continue;
      const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.pairs.push([a, b]);
    }
  }
  if (book.limits) {
    const limits: Record<string, BoneLimit> = {};
    for (const [bone, limit] of Object.entries(book.limits)) {
      const kept = known.has(bone) ? copyLimit(limit) : null;
      if (kept) limits[bone] = kept;
    }
    if (Object.keys(limits).length) out.limits = limits; else delete out.limits;
  }
  if (book.points) {
    const points = book.points.filter((p) => known.has(p.bone)).map((p) => ({ ...p, at: [p.at[0], p.at[1], p.at[2]] as [number, number, number] }));
    if (points.length) out.points = points; else delete out.points;
  }
  if (book.hips !== undefined && !known.has(book.hips)) delete out.hips;
  return out;
}

// ---------------------------------------------------------------- turn limits

/**
 * 🚧 A bone's turn limit about one axis set (degrees from its rest), in a copy of the book: the two ends held to
 * [-LIMIT_MOST, LIMIT_MOST] and put least first (swapped if not); `null` clears that axis. A bone with no axis left has
 * no limit, and a book with no limit left has no limits map. A range with an end that is not a number (NaN) changes
 * nothing.
 */
export function setLimit(book: RigBook, bone: string, axis: 'x' | 'y' | 'z', range: [number, number] | null): RigBook {
  const out: RigBook = { ...book };
  const now: BoneLimit = { ...book.limits?.[bone] };
  if (range === null) delete now[axis];
  else {
    if (Number.isNaN(range[0]) || Number.isNaN(range[1])) return out;
    const held = range.map((d) => Math.max(-LIMIT_MOST, Math.min(LIMIT_MOST, d)));
    now[axis] = held[0] <= held[1] ? [held[0], held[1]] : [held[1], held[0]];
  }
  const limits: Record<string, BoneLimit> = { ...book.limits };
  if (Object.keys(now).length) limits[bone] = now; else delete limits[bone];
  if (Object.keys(limits).length) out.limits = limits; else delete out.limits;
  return out;
}

// ---------------------------------------------------------------- named points

/** A point's place: three numbers (anything not a finite number read as 0). */
function cleanAt(at: readonly number[]): [number, number, number] {
  const n = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return [n(at[0]), n(at[1]), n(at[2])];
}

/**
 * 📍 The name a point would be given: the text with its spaces evened and trimmed, kept to POINT_NAME_MOST characters
 * ("Point" when blank), made unique among the book's points, any case ("Hand", "Hand 2", "Hand 3"…; a name ending in
 * a number counts on from its stem). `except`: a point's own name, not counted (a rename).
 */
export function pointName(book: RigBook, wanted: string, except?: string): string {
  const clean = wanted.replace(/\s+/g, ' ').trim().slice(0, POINT_NAME_MOST).trim() || 'Point';
  const taken = new Set((book.points ?? []).filter((p) => p.name !== except).map((p) => p.name.toLowerCase()));
  if (!taken.has(clean.toLowerCase())) return clean;
  const stem = /^(.*\S)\s+\d+$/.exec(clean)?.[1] ?? clean;
  for (let k = 2; ; k++) {
    const tail = ` ${k}`;
    const name = stem.slice(0, POINT_NAME_MOST - tail.length).trimEnd() + tail;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/**
 * 📍 A named point added on a bone, `at` its offset from where the bone starts in the bone's own frame and units
 * (types.ts BonePoint). Its name is made unique (pointName: "Hand", "Hand 2"). Returns a copy of the book; the new
 * point is its points' last.
 */
export function addPoint(book: RigBook, name: string, bone: string, at: readonly [number, number, number] = [0, 0, 0]): RigBook {
  const point: BonePoint = { name: pointName(book, name), bone, at: cleanAt(at) };
  return { ...book, points: [...(book.points ?? []), point] };
}

/** 📍 A point moved: a new offset, and a new bone to ride when one is given. Returns a copy (unchanged: no such point). */
export function movePoint(book: RigBook, name: string, at: readonly [number, number, number], bone?: string): RigBook {
  if (!book.points?.some((p) => p.name === name)) return { ...book };
  return { ...book, points: book.points.map((p) => (p.name === name ? { ...p, bone: bone ?? p.bone, at: cleanAt(at) } : p)) };
}

/**
 * 📍 A point renamed (pointName: evened, kept short, unique among the others). Returns a copy (unchanged: no such
 * point, or a blank new name).
 */
export function renamePoint(book: RigBook, name: string, to: string): RigBook {
  if (!book.points?.some((p) => p.name === name) || !to.trim()) return { ...book };
  const next = pointName(book, to, name);
  return { ...book, points: book.points.map((p) => (p.name === name ? { ...p, name: next } : p)) };
}

/** 📍 A point taken away. Returns a copy; the points list is taken out when none is left. */
export function removePoint(book: RigBook, name: string): RigBook {
  const out: RigBook = { ...book };
  if (!book.points) return out;
  const points = book.points.filter((p) => p.name !== name);
  if (points.length) out.points = points; else delete out.points;
  return out;
}
