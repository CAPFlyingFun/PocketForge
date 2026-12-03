// anim/clipEdit.ts
// ------------------------------------------------------------
// ✂️ A CLIP AS DATA, EDITED (Phase 6, the animator's panel): every change the panel makes to a clip -- a key set,
// moved or taken out, its length, its ease, loop or once, its markers, the groups it is kept to, its name -- and a
// picked bone's or group's turn read out of a pose and written into one.
//
// EVERY FUNCTION HANDS BACK A NEW CLIP (or map): what it was given is never changed, so the panel's draft, a clip kept
// in the project and a clip being played never share a change by accident.
//
// A GROUP'S TURN (the bone editor's groups, types.ts BoneGroup): one bone, or a plain group, gives the turn to EVERY
// bone in it (a fingers group turned curls every finger joint); a CHAIN spreads it along its bones instead -- by the
// `spread` the lead passes (equal shares) -- and is read back as the sum of its bones' turns.
//
// Times are kept to 0.01 s, turns to 0.01°, hips to 0.0001 of the model's height (a clip stays short in the project);
// a bone at rest is left out of a key (types.ts: "a bone left out is at rest").
//
// Pure: no three, no page. The panel (editor/animatorPanel.ts) calls these.
// ------------------------------------------------------------
import type { BoneClip, BoneEase, BoneKey } from '../types';

/** A bone's turn from its rest: degrees about its own X, Y and Z (Euler XYZ), as BoneKey.turns. */
export type Turn = [number, number, number];
/** The hips moved: [side, up, forward] in shares of the model's height, in the model's frame (BoneKey.hips). */
export type Hips = [number, number, number];
/** Turns by bone, as a Map (the panel's poses) or a key's record. */
export type TurnsIn = ReadonlyMap<string, Turn> | Readonly<Record<string, Turn>>;
/** What is turned: its bones (root first, as a group keeps them) and whether it bends along as a chain. */
export interface EditTarget { bones: readonly string[]; chain: boolean }
/** A chain's turn shared among its bones (the lead's: equal shares). Its shares add up to the total. */
export type Spread = (bones: readonly string[], total: Turn) => Map<string, Turn>;

/** Seconds: keys (and markers of one name) this near are one (Beyond Extinction's KEY_EPS). */
export const KEY_EPS = 0.02;
/** A new clip's length, seconds (Beyond Extinction's). GAME TUNING. */
export const NEW_LENGTH = 2;
/** The shortest and longest a clip may be, seconds. GAME TUNING. */
export const LENGTH_LEAST = 0.1, LENGTH_MOST = 120;
/** How a key with no ease of its own eases into the next (the panel shows it so). */
export const DEFAULT_EASE: BoneEase = 'smooth';
/** A marker's name when none is given. */
export const MARKER_DEFAULT = 'Footstep';
/** Longest names kept (a name, not a note). */
export const CLIP_NAME_MOST = 60, MARKER_NAME_MOST = 30;

// ---------------------------------------------------------------- small helpers
/** Kept to 0.01 s / 0.01° (×100), and 0.0001 of the height (×10000); never -0. */
const keep = (v: number, per: number) => Math.round(v * per) / per || 0;
const keepT = (t: number) => keep(t, 100);
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isMap = (turns: TurnsIn): turns is ReadonlyMap<string, Turn> => typeof (turns as ReadonlyMap<string, Turn>).get === 'function';
const entriesOf = (turns: TurnsIn): [string, Turn][] => (isMap(turns) ? [...turns.entries()] : Object.entries(turns));
const turnOf = (turns: TurnsIn, bone: string): Turn | undefined => (isMap(turns) ? turns.get(bone) : Object.prototype.hasOwnProperty.call(turns, bone) ? turns[bone] : undefined);
/** A turn (or hips) at rest: every number within a millionth of 0. */
export const isRest = (v: readonly number[] | undefined): boolean => !v || v.every((n) => !Number.isFinite(n) || Math.abs(n) < 1e-6);
const cleanText = (s: string, most: number) => s.replace(/\s+/g, ' ').trim().slice(0, most);
const byTime = <T extends { t: number }>(list: T[]) => list.sort((a, b) => a.t - b.t);
const lengthOf = (clip: BoneClip) => Math.max(LENGTH_LEAST, clip.length || 0);

/** A deep copy of a clip (plain data: what is kept in the project, or handed to it). */
export function cloneClip(clip: BoneClip): BoneClip {
  return JSON.parse(JSON.stringify(clip)) as BoneClip;
}

/** Turns as a key keeps them: each kept to 0.01°, a bone at rest left out. */
export function turnsRecord(turns: TurnsIn): Record<string, Turn> {
  const out: Record<string, Turn> = {};
  for (const [bone, t] of entriesOf(turns)) {
    if (!t || isRest(t)) continue;
    const kept: Turn = [keep(t[0], 100), keep(t[1], 100), keep(t[2], 100)];
    if (!isRest(kept)) out[bone] = kept;
  }
  return out;
}

/** A key's (or a pose's) turns as a Map, each turn a copy. */
export function turnsMap(turns: TurnsIn): Map<string, Turn> {
  return new Map(entriesOf(turns).map(([b, t]) => [b, [t[0], t[1], t[2]] as Turn]));
}

/** Hips as a key keeps them: each kept to 0.0001 of the height; none moved (or none given): undefined. */
export function hipsKept(hips: readonly number[] | undefined): Hips | undefined {
  if (!hips || isRest(hips)) return undefined;
  const kept: Hips = [keep(hips[0] ?? 0, 10000), keep(hips[1] ?? 0, 10000), keep(hips[2] ?? 0, 10000)];
  return isRest(kept) ? undefined : kept;
}

/** The hips mirrored left for right: the side move turned round (up and forward kept). */
export function mirrorHips(hips: readonly number[] | undefined): Hips | undefined {
  return hips && !isRest(hips) ? [-(hips[0] ?? 0) || 0, hips[1] ?? 0, hips[2] ?? 0] : undefined;
}

// ---------------------------------------------------------------- a clip
/** 🎬 A new clip: NEW_LENGTH seconds, looped, one key at 0 with every bone at rest. A blank name is "Clip". */
export function newClip(name: string): BoneClip {
  return { name: cleanText(name, CLIP_NAME_MOST) || 'Clip', length: NEW_LENGTH, loop: true, keys: [{ t: 0, turns: {} }] };
}

/** The key at this time (within KEY_EPS; the nearest of two), else -1. */
export function keyIndexAt(clip: BoneClip, t: number): number {
  let best = -1, bestD = KEY_EPS + 1e-9;
  clip.keys.forEach((k, i) => { const d = Math.abs(k.t - t); if (d < bestD) { best = i; bestD = d; } });
  return best;
}

/** The last key well before this time (more than KEY_EPS before), else -1: ◀ in the panel. */
export function keyBefore(clip: BoneClip, t: number): number {
  let out = -1;
  clip.keys.forEach((k, i) => { if (k.t < t - KEY_EPS) out = i; });
  return out;
}

/** The first key well after this time (more than KEY_EPS after), else -1: ▶ in the panel. */
export function keyAfter(clip: BoneClip, t: number): number {
  return clip.keys.findIndex((k) => k.t > t + KEY_EPS);
}

/** How a key eases into the next: its own, else DEFAULT_EASE. */
export function easeOf(key: BoneKey | undefined): BoneEase {
  return key?.ease ?? DEFAULT_EASE;
}

/**
 * 🔑 A key set at this time (held to [0, length]): it REPLACES the key within KEY_EPS -- which keeps its own time, and
 * its ease unless one is given -- or is added, the keys kept in time order. The turns are kept to 0.01° with bones at
 * rest left out; hips none moved are left out.
 */
export function setKey(clip: BoneClip, t: number, turns: TurnsIn, hips?: readonly number[], ease?: BoneEase): BoneClip {
  const want = clampN(Number.isFinite(t) ? t : 0, 0, lengthOf(clip));
  const i = keyIndexAt(clip, want);
  const was = i >= 0 ? clip.keys[i] : undefined;
  const at = was ? was.t : keepT(want), e = ease ?? was?.ease;
  const key: BoneKey = e ? { t: at, ease: e, turns: turnsRecord(turns) } : { t: at, turns: turnsRecord(turns) };
  const hp = hipsKept(hips);
  if (hp) key.hips = hp;
  const keys = was ? clip.keys.map((k, k2) => (k2 === i ? key : k)) : byTime([...clip.keys, key]);
  return { ...clip, keys };
}

/** A key taken out (an index that is not a key: the clip as it was, copied). */
export function removeKey(clip: BoneClip, index: number): BoneClip {
  return { ...clip, keys: clip.keys.filter((_, i) => i !== index) };
}

/**
 * ↔ A key moved to another time, held to [0, length]. Landing on another key (within KEY_EPS) it takes that key's
 * place: the one it lands on is replaced, as + Key replaces a key.
 */
export function moveKey(clip: BoneClip, index: number, t: number): BoneClip {
  const key = clip.keys[index];
  if (!key) return { ...clip, keys: [...clip.keys] };
  const to = keepT(clampN(Number.isFinite(t) ? t : key.t, 0, lengthOf(clip)));
  const others = clip.keys.filter((k, i) => i !== index && Math.abs(k.t - to) > KEY_EPS + 1e-9);
  return { ...clip, keys: byTime([...others, { ...key, t: to }]) };
}

/** A key's ease into the next (an index that is not a key: the clip as it was, copied). */
export function setEase(clip: BoneClip, index: number, ease: BoneEase): BoneClip {
  return { ...clip, keys: clip.keys.map((k, i) => (i === index ? { ...k, ease } : k)) };
}

/** A length as setLength keeps it: held to [LENGTH_LEAST, LENGTH_MOST], kept to 0.01 s (a length that is no number: NEW_LENGTH). */
export function lengthKept(s: number): number {
  return keepT(clampN(Number.isFinite(s) ? s : NEW_LENGTH, LENGTH_LEAST, LENGTH_MOST));
}

/** How many keys and markers a new length would drop (those after it), so the panel can ask first. */
export function droppedBy(clip: BoneClip, s: number): { keys: number; markers: number } {
  const len = lengthKept(s);
  return { keys: clip.keys.filter((k) => k.t > len + 1e-9).length, markers: (clip.markers ?? []).filter((m) => m.t > len + 1e-9).length };
}

/** ⏱ The clip's length (lengthKept), the keys and markers after it dropped. */
export function setLength(clip: BoneClip, s: number): BoneClip {
  const len = lengthKept(s);
  const out: BoneClip = { ...clip, length: len, keys: clip.keys.filter((k) => k.t <= len + 1e-9) };
  const markers = (clip.markers ?? []).filter((m) => m.t <= len + 1e-9);
  if (markers.length) out.markers = markers;
  else delete out.markers;
  return out;
}

/** 🔁 Looped (true), or played once to hold its last pose. */
export function setLoop(clip: BoneClip, loop: boolean): BoneClip {
  return { ...clip, loop };
}

/** A clip's name as renameClip keeps it: spaces run together, trimmed, at most CLIP_NAME_MOST characters. */
export function clipNameKept(name: string): string {
  return cleanText(name, CLIP_NAME_MOST);
}

/** 🏷 The clip renamed (a blank name: the name it had). */
export function renameClip(clip: BoneClip, name: string): BoneClip {
  return { ...clip, name: clipNameKept(name) || clip.name };
}

/**
 * A name not taken yet (any case): the one wanted when it is free, else with a number after it -- "Wave", "Wave 2",
 * "Wave 3" ("Wave 2" taken gives "Wave 3"). A blank one is "Clip".
 */
export function uniqueName(names: readonly string[], wanted: string): string {
  const first = cleanText(wanted, CLIP_NAME_MOST) || 'Clip';
  const taken = new Set(names.map((n) => n.replace(/\s+/g, ' ').trim().toLowerCase()));
  if (!taken.has(first.toLowerCase())) return first;
  const m = /^(.*\S)\s+(\d+)$/.exec(first);
  const base = m ? m[1] : first;
  let n = m ? Number(m[2]) + 1 : 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

// ---------------------------------------------------------------- markers
/** 🔔 A marker at this time (held to [0, length]); a blank name is MARKER_DEFAULT. One of the same name within KEY_EPS is replaced. */
export function addMarker(clip: BoneClip, t: number, name?: string): BoneClip {
  const nm = cleanText(name ?? '', MARKER_NAME_MOST) || MARKER_DEFAULT;
  const at = keepT(clampN(Number.isFinite(t) ? t : 0, 0, lengthOf(clip)));
  const others = (clip.markers ?? []).filter((m) => !(m.name === nm && Math.abs(m.t - at) <= KEY_EPS + 1e-9));
  return { ...clip, markers: byTime([...others, { t: at, name: nm }]) };
}

/** A marker taken out (none left: the clip keeps no markers list). */
export function removeMarker(clip: BoneClip, index: number): BoneClip {
  const markers = (clip.markers ?? []).filter((_, i) => i !== index);
  const out: BoneClip = { ...clip, markers };
  if (!markers.length) delete out.markers;
  return out;
}

/** A marker moved to another time, held to [0, length]; one of the same name it lands on (within KEY_EPS) is replaced. */
export function moveMarker(clip: BoneClip, index: number, t: number): BoneClip {
  const list = clip.markers ?? [];
  const m = list[index];
  if (!m) return { ...clip };
  const to = keepT(clampN(Number.isFinite(t) ? t : m.t, 0, lengthOf(clip)));
  const others = list.filter((o, i) => i !== index && !(o.name === m.name && Math.abs(o.t - to) <= KEY_EPS + 1e-9));
  return { ...clip, markers: byTime([...others, { ...m, t: to }]) };
}

// ---------------------------------------------------------------- kept to some groups
/** 💪 The clip kept to these groups (ids) or bones (names), each once; none (or undefined): the whole body. */
export function setOnly(clip: BoneClip, ids: readonly string[] | undefined): BoneClip {
  const list = [...new Set((ids ?? []).map((s) => s.trim()).filter(Boolean))];
  const out: BoneClip = { ...clip };
  if (list.length) out.only = list;
  else delete out.only;
  return out;
}

// ---------------------------------------------------------------- a picked bone's or group's turn
/**
 * The turn a picked bone or group shows on its sliders. One bone, or a plain group: its first bone that is turned
 * (they all take the same turn); a chain: the SUM of its bones' turns, which is the total for any spread whose shares
 * add up (the lead's equal shares do) -- `spread` is taken beside setTargetTurn's and not needed to read it back.
 */
export function turnsOfTarget(turns: TurnsIn, target: EditTarget, _spread?: Spread): Turn {
  if (target.chain) {
    const sum: Turn = [0, 0, 0];
    for (const b of target.bones) {
      const t = turnOf(turns, b);
      if (t) { sum[0] += t[0]; sum[1] += t[1]; sum[2] += t[2]; }
    }
    return [sum[0] || 0, sum[1] || 0, sum[2] || 0];
  }
  for (const b of target.bones) {
    const t = turnOf(turns, b);
    if (t && !isRest(t)) return [t[0], t[1], t[2]];
  }
  return [0, 0, 0];
}

/**
 * The pose with a picked bone's or group's turn set: one bone, or a plain group, gives `xyz` to every bone in it; a
 * chain gives each bone its share by `spread`. A new Map (other bones' turns copied as they were); a bone left at rest
 * is left out.
 */
export function setTargetTurn(turns: TurnsIn, target: EditTarget, xyz: readonly number[], spread: Spread): Map<string, Turn> {
  const out = turnsMap(turns);
  const total: Turn = [xyz[0] ?? 0, xyz[1] ?? 0, xyz[2] ?? 0];
  const shares = target.chain ? spread(target.bones, total) : null;
  for (const b of target.bones) {
    const t = shares ? shares.get(b) : total;
    if (!t || isRest(t)) out.delete(b);
    else out.set(b, [t[0], t[1], t[2]]);
  }
  return out;
}

/** The pose with a picked bone's or group's bones back at rest (taken out). */
export function restTarget(turns: TurnsIn, target: EditTarget): Map<string, Turn> {
  const out = turnsMap(turns);
  for (const b of target.bones) out.delete(b);
  return out;
}

// ---------------------------------------------------------------- starting a clip
/** The clip's keys started again from one pose: a single key at 0 holding it (rest: no turns). Name, length, loop, markers kept. */
export function startFromPose(clip: BoneClip, turns: TurnsIn, hips?: readonly number[]): BoneClip {
  return setKey({ ...clip, keys: [] }, 0, turns, hips);
}

/**
 * 🎬 A clip started from one the model already plays (Beyond Extinction's Load): its name, length and loop, and its
 * keys -- each held to the length, kept as setKey keeps one, keys within KEY_EPS made one (the later wins).
 */
export function clipFromSource(source: { name: string; length: number; loop: boolean; keys(): BoneKey[] }): BoneClip {
  let clip: BoneClip = { name: source.name.trim() || 'Clip', length: lengthKept(source.length), loop: !!source.loop, keys: [] };
  for (const k of byTime([...source.keys()])) clip = setKey(clip, Math.min(k.t, clip.length), k.turns ?? {}, k.hips, k.ease);
  if (!clip.keys.length) clip = { ...clip, keys: [{ t: 0, turns: {} }] };
  return clip;
}

// ---------------------------------------------------------------- the same clip?
/** A clip written the same way whatever order its turns and `only` were put in (for "not saved"). */
export function clipText(clip: BoneClip): string {
  const turns = (r: Record<string, Turn>) => Object.keys(r).sort().map((b) => [b, r[b]]);
  return JSON.stringify([
    clip.name, clip.length, !!clip.loop,
    clip.keys.map((k) => [k.t, k.ease ?? null, turns(k.turns ?? {}), k.hips ?? null]),
    [...(clip.only ?? [])].sort(),
    (clip.markers ?? []).map((m) => [m.t, m.name]),
  ]);
}

/** Two clips the same (name, length, loop, keys, markers and what they are kept to). */
export function sameClip(a: BoneClip, b: BoneClip): boolean {
  return clipText(a) === clipText(b);
}

// ---------------------------------------------------------------- playing
/**
 * ▶ The clip's clock moved on by dt seconds: a loop wraps into [0, length); a clip played once stops at its length
 * (`ended`, holding its last pose).
 */
export function advance(clip: BoneClip, t: number, dt: number): { t: number; ended: boolean } {
  const len = lengthOf(clip);
  const n = t + Math.max(0, dt);
  if (clip.loop) { const w = n % len; return { t: w < 0 ? w + len : w, ended: false }; }
  return n >= len ? { t: len, ended: true } : { t: n, ended: false };
}

/** The markers the clock passed going from `from` to `to` (after `from`, up to and with `to`; round the end of a loop when `to` is before `from`), in order. */
export function markersPassed(clip: BoneClip, from: number, to: number): string[] {
  const list = clip.markers ?? [];
  if (to >= from) return list.filter((m) => m.t > from && m.t <= to).map((m) => m.name);
  return [...list.filter((m) => m.t > from), ...list.filter((m) => m.t <= to)].map((m) => m.name);
}
