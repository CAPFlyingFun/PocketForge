// editor/peoplePoses.ts
// ------------------------------------------------------------
// 🧍 THE CHARACTER BUILDER'S OWN POSE BUILDER, INSIDE POCKETFORGE'S BONE EDITOR (Phase 6's people's extras: Joshua,
// 2026-12-03, "anything rigged should run off the same editor as a bone is a bone" -- and a person gets the builder's
// poses on top). For any model that reads as a person (anim/peoplePlay.ts `personRig`).
//
// THE PANEL IS THE BUILDER'S OWN (ccbs/src/sarahlab/poseBuilderPanel.ts, Beyond Extinction's Animation Editor brought
// into the builder): pick a part, move its joints in a clinician's degrees, START FROM the pose it's in, COPY TO OTHER
// SIDE, SWAP SIDES, SAVE POSE, keys on a timeline, PLAY, LOOP, SAVE CLIP, EXPORT ALL (ccbs-poses.json) and IMPORT. It
// talks to its room only through `hooks`; here the hooks are POCKETFORGE'S, as Galaxy Defenders' pose lab does it:
//   • START FROM: the bone editor's copy as it is posed now, read back as the builder's angles;
//   • showing a draft, PLAY, scrubbing: the copy posed through peoplePlay (the builder's poses on THIS skeleton, set on
//     what holds it) and drawn on demand (`draw`); PLAY runs on the page's frames until it stops or this is let go;
//   • SAVE POSE / SAVE CLIP: kept in the PROJECT (so the game plays them, and they travel with it) AND in this device's
//     store, the builder's own under its own key (poseStore.ts POSE_STORE_KEY) -- so a pose made in the Character
//     Builder's room on the same site shows up here, and one made here shows up there; a clip's keys that name a pose
//     only this device has bring that pose into the project with it;
//   • MY POSES / MY CLIPS: the project's, then this device's, a name once; × takes one out of both;
//   • EXPORT ALL: the builder's own file, ccbs-poses.json, of those; IMPORT: into both.
// It adds only what sits it in PocketForge's dark panel: a wrapper (peoplePoses.css) with its own scroll.
// ------------------------------------------------------------
import './peoplePoses.css';
import * as THREE from 'three';
import { resolveReach, type BodyAngles } from '@ccbs/actor/bodyAngles';
import { clipLength, type PoseClip } from '@ccbs/actor/poseClip';
import type { PoseSpec } from '@ccbs/actor/poseLibrary';
import { PoseBuilderPanel, type BuilderDraft, type PoseBuilderHooks } from '@ccbs/sarahlab/poseBuilderPanel';
import { createPoseStore, POSE_FILE_FORMAT, POSE_FILE_VERSION, type PoseStore } from '@ccbs/sarahlab/poseStore';
import { h } from '../ui';
import { HumanRig } from '../vendor/ccbs/HumanRigView';
import type { MutableJointTurn } from '../vendor/ccbs/humanRig';
import {
  anglesNow, clipPoseAt, clipsWith, keepIn, libraryWith, personRig, poseTurns, posesWith, restShift, rootBindLocal,
} from '../anim/peoplePlay';

/** The project's own people's poses and clips (Project.peoplePoses): read and written through these. */
export interface PeopleProject {
  get(): { poses: PoseSpec[]; clips: PoseClip[] };
  set(next: { poses: PoseSpec[]; clips: PoseClip[] }): void;
}

export interface PeoplePosesOptions {
  /** The bone editor's copy of the model (its own root: the clone of its file's scene), posed in place. */
  root: THREE.Object3D;
  /** Draw the copy again (on demand). */
  draw: () => void;
  project: PeopleProject;
  /** The device's store (left out: the builder's own on this device, `createPoseStore()`). */
  device?: PoseStore;
}

/** The draft being built is shown under this id (as the builder's room does). */
const DRAFT_ID = '__draft';
/** GAME TUNING: the longest step a playing clip takes in one frame, seconds (a stalled page doesn't jump). */
const MOST_STEP = 0.1;
/** GAME TUNING: while a clip plays, the panel's scrubber and ▶/■ follow it this often, ms (as the room's ten a second). */
const REFRESH_MS = 100;

/** A pose's angles rounded as the builder's room rounds them: a tenth of a degree, fingers to a hundredth. */
export function tidyAngles(a: BodyAngles): BodyAngles {
  const one = <T extends object | undefined>(x: T): T => (x
    ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? (k === 'fingers' ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10 || 0) : v])) as T)
    : x);
  return { back: one(a.back), neck: one(a.neck), armL: one(a.armL), armR: one(a.armR), legL: one(a.legL), legR: one(a.legR) };
}

/** The builder's draft as a pose (as its room's). */
const draftSpec = (d: BuilderDraft): PoseSpec => ({
  id: DRAFT_ID, name: d.name, sheet: 'mine', ref: 'the pose builder', tags: [], support: d.support,
  ...(d.support === 'seat' ? { seat: d.seat } : {}), body: { ...d.body }, angles: d.angles, contacts: [],
});

/**
 * 🧍 Mount the builder's Pose Builder in `slot`, posing `opts.root`. A model that doesn't read as a person gets a line
 * saying so. `dispose()` takes it all off (the panel's own listeners on the page among it), stops a clip playing, and
 * puts the copy back in its rest pose where it stood.
 */
export function mountPeoplePoses(slot: HTMLElement, opts: PeoplePosesOptions): { dispose(): void } {
  const wrap = h('div', { class: 'pf-people', 'data-role': 'people-poses' });
  slot.append(wrap);
  const rig = personRig(opts.root);
  let humanRig: HumanRig | null = null;
  if (rig?.bones) {
    // (made with its root bone at its bind -- the copy may come posed -- then the bone put back as it was)
    const rootBone = rig.bones[rig.rootJoint], was = rootBone.quaternion.clone(), atBind = rootBindLocal(rig);
    if (atBind) rootBone.quaternion.copy(atBind);
    try { humanRig = new HumanRig(opts.root); } catch { humanRig = null; }
    rootBone.quaternion.copy(was);
  }
  if (!rig || !humanRig) {
    wrap.append(h('p', { class: 'pf-people-none', 'data-role': 'people-poses-none' },
      '🧍 This model doesn’t read as a person (two arms, two legs, a spine and a head, found by the Character Builder’s own reading of a skeleton), so the Pose Builder can’t pose it. Its bones can still be posed one by one.'));
    return { dispose: () => wrap.remove() };
  }
  const person = rig, body = humanRig;
  const device = opts.device ?? createPoseStore();
  const base = opts.root.position.clone();
  const out: MutableJointTurn[] = [];
  const shift: [number, number, number] = [0, 0, 0];
  const moved = new THREE.Vector3();
  let shown: PoseSpec | null = null;
  let draftName = 'my pose';
  let gone = false;

  // ---------------------------------------------------------------- posing the copy
  const library = () => libraryWith(opts.project.get().poses, device.poses());
  /** The copy in `spec`, set on what holds it, drawn. */
  const showPose = (spec: PoseSpec) => {
    shown = spec;
    const turns = poseTurns(person, spec, out);
    body.apply(turns);
    // (moved in the bind frame, which is the copy's own up to its scale: into the frame it stands in)
    restShift(person, turns, spec, shift);
    moved.set(shift[0], shift[1], shift[2]).divideScalar(person.perUnit).multiply(opts.root.scale).applyQuaternion(opts.root.quaternion);
    opts.root.position.copy(base).add(moved);
    opts.draw();
  };
  const showClip = (clip: PoseClip, t: number) => {
    const spec = clipPoseAt(clip, t, library());
    if (spec) showPose(spec);
  };

  // ---------------------------------------------------------------- playing (the page's frames)
  let playing: { clip: PoseClip; t: number; last: number } | null = null;
  let raf = 0, refreshedAt = 0;
  const stopPlaying = () => { playing = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  const tick = (now: number) => {
    raf = 0;
    const p = playing;
    if (!p || gone) return;
    // (its slot taken off the page without letting go: nothing to show it on)
    if (!wrap.isConnected) { playing = null; return; }
    p.t += Math.min(MOST_STEP, Math.max(0, (now - p.last) / 1000));
    p.last = now;
    const length = clipLength(p.clip), ended = !p.clip.loop && p.t >= length;
    if (ended) p.t = length;
    showClip(p.clip, p.t);
    if (ended) playing = null;
    if (ended || now - refreshedAt > REFRESH_MS) { refreshedAt = now; panel.refresh(); }
    if (playing) raf = requestAnimationFrame(tick);
  };

  // ---------------------------------------------------------------- kept: the project and the device
  const project = opts.project;
  /** `poses` with every pose `clips` name by id that is only on this device (so a clip keeps its keys in the game). */
  const withTheirPoses = (poses: PoseSpec[], clips: readonly PoseClip[]): PoseSpec[] => {
    for (const c of clips) for (const k of c.keys) {
      if (typeof k.pose !== 'string' || poses.some((p) => p.id === k.pose)) continue;
      const own = device.poses().find((p) => p.id === k.pose);
      if (own) poses = keepIn(poses, own);
    }
    return poses;
  };
  const store: PoseStore = {
    poses: () => posesWith(project.get().poses, device.poses()),
    clips: () => clipsWith(project.get().clips, device.clips()),
    savePose(p) {
      const saved = device.savePose(p), now = project.get();
      project.set({ poses: keepIn(now.poses, saved), clips: now.clips });
      return saved;
    },
    removePose(id) {
      device.removePose(id);
      const now = project.get();
      if (now.poses.some((p) => p.id === id)) project.set({ poses: now.poses.filter((p) => p.id !== id), clips: now.clips });
    },
    saveClip(c) {
      const saved = device.saveClip(c), now = project.get();
      project.set({ poses: withTheirPoses(now.poses, [saved]), clips: keepIn(now.clips, saved) });
      return saved;
    },
    removeClip(id) {
      device.removeClip(id);
      const now = project.get();
      if (now.clips.some((c) => c.id === id)) project.set({ poses: now.poses, clips: now.clips.filter((c) => c.id !== id) });
    },
    exportJson: () => JSON.stringify({ format: POSE_FILE_FORMAT, version: POSE_FILE_VERSION, poses: store.poses(), clips: store.clips() }, null, 2),
    importJson(text) {
      // (read by the builder's own reader into this device's store; what it took in goes into the project too)
      const hadPoses = new Set(device.poses()), hadClips = new Set(device.clips());
      const result = device.importJson(text);
      const poses = device.poses().filter((p) => !hadPoses.has(p)), clips = device.clips().filter((c) => !hadClips.has(c));
      if (poses.length || clips.length) {
        const now = project.get();
        project.set({ poses: withTheirPoses(poses.reduce((list, p) => keepIn(list, p), now.poses), clips), clips: clips.reduce((list, c) => keepIn(list, c), now.clips) });
      }
      return result;
    },
  };

  // ---------------------------------------------------------------- the builder's panel, on PocketForge's hooks
  const hooks: PoseBuilderHooks = {
    startFrom: () => ({
      name: shown && shown.id !== DRAFT_ID && !shown.id.endsWith('@') ? shown.name : draftName,
      support: shown?.support ?? 'feet', seat: shown?.seat ?? 0.45,
      body: { yaw: shown?.body?.yaw ?? 0, pitch: shown?.body?.pitch ?? 0, roll: shown?.body?.roll ?? 0 },
      angles: tidyAngles(anglesNow(person)),
    }),
    show: (d) => { if (gone) return; draftName = d.name; stopPlaying(); showPose(draftSpec(d)); },
    play: (clip, t) => {
      if (gone) return;
      if (!clip) { stopPlaying(); return; }
      stopPlaying();
      playing = { clip, t, last: performance.now() };
      showClip(clip, t);
      raf = requestAnimationFrame(tick);
    },
    playing: () => (playing ? { t: playing.t } : null),
    scrub: (clip, t) => { if (gone) return; stopPlaying(); showClip(clip, t); },
    store,
    library,
    plain: (angles) => tidyAngles(resolveReach(person.measure, person.bind, angles, { unitsPerMetre: person.unitsPerMetre })),
    download: (fileName, text) => {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = h('a', { href: url, download: fileName, style: { display: 'none' }, 'data-role': 'people-poses-download' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
  };
  const panel = new PoseBuilderPanel(hooks);
  wrap.append(
    h('div', { class: 'pf-people-head', 'data-role': 'people-poses-head' }, '🧍 The Character Builder’s Pose Builder · kept in this game and on this device'),
    panel.root,
  );
  panel.refresh();

  return {
    dispose() {
      if (gone) return;
      gone = true;
      stopPlaying();
      panel.dispose();
      wrap.remove();
      body.rest();
      body.dispose();
      opts.root.position.copy(base);
      opts.draw();
    },
  };
}
