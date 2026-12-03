// rigs.ts
// ------------------------------------------------------------
// 🦴 A SKELETON'S OWN BOOK (Phase 6, the bone editor): what he has told PocketForge about a model's bones -- a friendly
// name for each to start with -- kept in the project, never in the model's file.
//
// ONE BOOK A RIG LAYOUT (Joshua, 2026-12-03, of whose a clip is: "A… (only same type model or same rigging layout)"):
// a book is found by the skeleton's LAYOUT -- every bone's name and its parent's, in order -- so the same model file,
// and any other model rigged the same way (Meshy's auto-rig gives its humans one layout), share one book. A model
// rigged differently has a book of its own.
//
// Pure: no three, no page. The bone editor (editor/boneEditor.ts) reads the skeleton and calls these.
// ------------------------------------------------------------
import type { HumanJointName } from './vendor/ccbs/humanRig';
import type { Project, RigBook } from './types';

/** A bone as the layout reads it: its name in the file and its parent's index (-1: none of the skeleton's). */
export interface RigBone { name: string; parent: number }

/**
 * 🦴 The layout's signature: a short text that is the same for the same bones in the same tree, and differs when a
 * bone is added, removed, renamed or hung from another. FNV-1a over every bone's name and its parent's name, twice
 * (two seeds), written in base 36, with the bone count in front so two layouts can be told apart at a glance.
 */
export function rigSignature(bones: readonly RigBone[]): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  const feed = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    }
    a = Math.imul(a ^ 0x7c, 0x01000193) >>> 0; // (a separator: "ab"+"c" is not "a"+"bc")
    b = Math.imul(b ^ 0x7c, 0x5bd1e995) >>> 0;
  };
  for (const bone of bones) { feed(bone.name); feed(bone.parent >= 0 ? bones[bone.parent]?.name ?? '?' : ''); }
  return `${bones.length}-${a.toString(36)}${b.toString(36)}`;
}

/** The book of this layout, if the project has one. */
export function rigBookOf(p: Project, sig: string): RigBook | undefined {
  return p.rigs?.find((r) => r.sig === sig);
}

/** The book of this layout, made (empty, named after the model it was first opened on) when it has none yet. */
export function rigBookFor(p: Project, sig: string, name: string, bones: number): RigBook {
  let book = rigBookOf(p, sig);
  if (!book) {
    book = { sig, name, bones };
    (p.rigs ??= []).push(book);
  }
  return book;
}

/** Longest friendly name kept (a name, not a note). */
export const BONE_NAME_MOST = 40;

/**
 * 🏷 Give a bone a friendly name (blank: back to its name in the file). The text is trimmed and kept to
 * BONE_NAME_MOST characters; a name the same as the file's own is not kept. Returns the name now shown.
 */
export function setBoneName(book: RigBook, bone: string, text: string): string {
  const name = text.replace(/\s+/g, ' ').trim().slice(0, BONE_NAME_MOST);
  if (!name || name === bone) {
    if (book.names) {
      delete book.names[bone];
      if (!Object.keys(book.names).length) delete book.names;
    }
    return bone;
  }
  (book.names ??= {})[bone] = name;
  return name;
}

/** The name a bone is shown by: its friendly name, else its name in the file. */
export function boneLabel(book: RigBook | undefined, bone: string): string {
  return book?.names?.[bone] ?? bone;
}

/**
 * 🧍 A person's roles in words, by the joint the role's bone starts at (the Character Builder's reading of a
 * skeleton, measureHuman): the bone that starts at the shoulder is the upper arm, at the elbow the forearm, and so on.
 * Left and right are the model's own.
 */
export const ROLE_WORDS: Readonly<Record<HumanJointName, string>> = {
  pelvis: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head',
  shoulderL: 'Left upper arm', elbowL: 'Left forearm', wristL: 'Left hand',
  shoulderR: 'Right upper arm', elbowR: 'Right forearm', wristR: 'Right hand',
  hipL: 'Left thigh', kneeL: 'Left shin', ankleL: 'Left foot',
  hipR: 'Right thigh', kneeR: 'Right shin', ankleR: 'Right foot',
};

/** Each bone's role in words, by its index, from a person's joints (role → bone index); bones with none are left out. */
export function rolesByBone(joints: Readonly<Record<HumanJointName, number>>): Map<number, string> {
  const out = new Map<number, string>();
  for (const role of Object.keys(ROLE_WORDS) as HumanJointName[]) {
    const i = joints[role];
    if (Number.isInteger(i) && i >= 0 && !out.has(i)) out.set(i, ROLE_WORDS[role]);
  }
  return out;
}

/**
 * The bones as a tree, for the list: each bone with its depth, children after their parent, in the file's order
 * among brothers. A bone whose parent is not a bone of the skeleton is a root.
 */
export function boneTree(bones: readonly RigBone[]): { index: number; depth: number }[] {
  const kids = new Map<number, number[]>();
  const roots: number[] = [];
  bones.forEach((b, i) => {
    if (b.parent >= 0 && b.parent < bones.length && b.parent !== i) (kids.get(b.parent) ?? kids.set(b.parent, []).get(b.parent)!).push(i);
    else roots.push(i);
  });
  const out: { index: number; depth: number }[] = [];
  const seen = new Set<number>();
  const walk = (i: number, depth: number) => {
    if (seen.has(i)) return; // (a loop in a broken file: each bone once)
    seen.add(i);
    out.push({ index: i, depth });
    for (const k of kids.get(i) ?? []) walk(k, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  bones.forEach((_, i) => walk(i, 0)); // (any bone a loop kept out of the tree)
  return out;
}

/** Bones whose name or friendly name holds the search (any case); all of them for a blank search. */
export function bonesMatching(bones: readonly RigBone[], book: RigBook | undefined, roles: ReadonlyMap<number, string>, search: string): Set<number> {
  const q = search.trim().toLowerCase();
  const out = new Set<number>();
  bones.forEach((b, i) => {
    if (!q || b.name.toLowerCase().includes(q) || boneLabel(book, b.name).toLowerCase().includes(q) || (roles.get(i) ?? '').toLowerCase().includes(q)) out.add(i);
  });
  return out;
}
