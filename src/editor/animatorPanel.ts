// editor/animatorPanel.ts
// ------------------------------------------------------------
// 🎬 THE ANIMATOR'S PANEL (Phase 6: Beyond Extinction's Animation Editor brought to every rigged model -- "a bone is a
// bone"). It sits in the bone editor (editor/boneEditor.ts): under the model held upright (430×932), a right-hand
// column ~300 px wide held sideways (932×430). The lead's bone editor owns the model, the picking and the rings; this
// panel owns the CLIP being made:
//   • TURN: the picked bone or group turned about X, Y and Z -- a slider each (-180°..180°), − and + by 5°, its number;
//     Reset (it back to rest), Reset all. Every change goes on the model at once, held to the bones' limits.
//   • HIPS: the hips moved up, forward and to the side, in % of the model's height.
//   • TIMELINE: ▶ Play / ⏹ Stop, a scrubber with a ◆ for each key (tap: go to it; drag: move it) and a 🔔 for each
//     marker, ＋ Key (the pose on show at the playhead) / ✓ Update key, − Key, 📋 Copy and 📥 Paste a pose, ⇋ Mirror,
//     the key's ease into the next (Smooth / Straight / Hold), the length, 🔁 Loop or ➡ Once.
//   • MARKERS (Footstep, Hit) a game can act on; UPPER BODY ONLY (a clip kept to some groups plays over another: a
//     wave over a walk); START FROM the rest pose, the pose on show, or a clip the model already plays (its keys, as
//     Beyond Extinction's Load); CLIP (saved clips: load, ✕, ＋ New); POSES (kept, shown, ✕).
// The clip is the panel's own DRAFT until 💾 Save: the head says "not saved" once it has changed. Every edit of the
// clip is a clip-edit function (anim/clipEdit.ts: each hands back a new clip), so a saved clip is never changed by the
// draft. While playing, the panel runs its own frames (requestAnimationFrame), sampling the clip and showing each pose.
// ------------------------------------------------------------
import './animatorPanel.css';
import { h, toast } from '../ui';
import { isOpen, setOpen } from './folds';
import type { BoneClip, BoneEase, BoneGroup, BoneKey, BonePose } from '../types';
import {
  addMarker, advance, clipFromSource, clipNameKept, clipText, cloneClip, droppedBy, easeOf, hipsKept, keyAfter, keyBefore,
  keyIndexAt, lengthKept, markersPassed, mirrorHips, moveKey, moveMarker, newClip, removeKey, removeMarker, renameClip,
  restTarget, setEase, setKey, setLength, setLoop, setOnly, setTargetTurn, startFromPose, turnsMap, turnsOfTarget,
  turnsRecord, uniqueName, CLIP_NAME_MOST, LENGTH_LEAST, LENGTH_MOST, MARKER_DEFAULT, MARKER_NAME_MOST,
  type Hips, type Turn,
} from '../anim/clipEdit';

/** What is picked on the model: one bone, or a group (a chain spreads its turn along its bones). */
export interface AnimatorTarget { kind: 'bone' | 'group'; label: string; bones: string[]; chain: boolean }
/** A pose: each bone's turn from its rest (degrees, X Y Z; a bone left out is at rest) and the hips moved (shares of the height). */
export interface AnimatorPose { turns: Map<string, Turn>; hips?: Hips }
/** A clip the model already plays (its own, or one it was given), to start a clip from. */
export interface AnimatorSource { name: string; length: number; loop: boolean; keys(): BoneKey[] }

/** 🔌 What the bone editor gives the panel (the lead implements these in boneEditor.ts). */
export interface AnimatorHooks {
  /** What is picked now (null: nothing). */
  target(): AnimatorTarget | null;
  /** The pose on show now. */
  pose(): AnimatorPose;
  /** Put a pose on the model (the panel has already held it to the limits where it should be). */
  show(turns: ReadonlyMap<string, Turn>, hips?: Hips): void;
  /** The clip's pose at a time (boneClip's sampler: loop, ease and all). */
  sample(clip: BoneClip, t: number): AnimatorPose;
  /** A pose mirrored left for right (the book's pairs). */
  mirror(turns: ReadonlyMap<string, Turn>): Map<string, Turn>;
  /** A pose held to the bones' limits (the book's). */
  clamp(turns: ReadonlyMap<string, Turn>): Map<string, Turn>;
  /** A chain's turn shared among its bones (equal shares). */
  spread(bones: readonly string[], total: Turn): Map<string, Turn>;
  /** Clips the model already plays, to start from (BoneKey[] made by boneClip's fromThreeClip, made only when asked). */
  sources(): AnimatorSource[];
  /** The clips kept in this skeleton's book. */
  clips(): BoneClip[];
  /** Keep a clip in the book, in place of one of the very same name (the panel has asked first; it hands over its own copy). */
  saveClip(c: BoneClip): void;
  /** Take a clip out of the book, by name (the panel has asked first). */
  removeClip(name: string): void;
  /** The poses kept in this skeleton's book. */
  poses(): BonePose[];
  /** Keep a pose in the book, in place of one of the very same name (the panel has asked first). */
  savePose(p: BonePose): void;
  /** Take a pose out of the book, by name (the panel has asked first). */
  removePose(name: string): void;
  /** The book's groups, for UPPER BODY ONLY. */
  groups(): BoneGroup[];
  /** The panel started (true) or stopped (false) playing: it runs its own frames, the bone editor pauses its idle redraws. */
  playing(on: boolean): void;
}

/** The mounted panel. */
export interface AnimatorPanel {
  /** Stop playing and take the panel off the page. */
  dispose(): void;
  /** Read again what is picked and the pose on show (call it when the pick changes, or the rings turned a bone). */
  refresh(): void;
  /** Whether the clip being made has changes not saved (so closing the editor can ask first). */
  unsaved(): boolean;
}

/** Degrees a − or + press turns (Beyond Extinction's ±5°). GAME TUNING. */
export const TURN_STEP = 5;
/** The hips' sliders' reach either way, and a − or + press: shares of the model's height. GAME TUNING. */
export const HIPS_MOST = 0.5, HIPS_STEP = 0.01;
/** A turn slider's reach either way, degrees. */
const TURN_MOST = 180;
/** A key's ◆ or a marker's 🔔 this near the finger (CSS pixels) is the one touched. GAME TUNING. */
const TICK_REACH = 18;
/** A touch on a ◆ or 🔔 that moves less than this (CSS pixels) is a tap: go to it. GAME TUNING. */
const DRAG_MOVE = 6;
/** The markers' strip at the top of the timeline (CSS pixels): a touch there finds a 🔔 before a ◆. */
const FLAG_STRIP = 22;
/** How long a marker the clock passed shows by the time while playing (ms). GAME TUNING. */
const MARKER_SHOW_MS = 700;
/** The longest step the clock takes in one frame (s): a phone that stalled a moment doesn't jump the clip. GAME TUNING. */
const FRAME_MOST = 0.1;

/** 📋 A pose copied: kept while PocketForge is open, so it can be pasted on another model rigged the same way. */
let copied: { turns: Map<string, Turn>; hips?: Hips } | null = null;

const AXES = ['x', 'y', 'z'] as const;
const EASES: readonly [BoneEase, string][] = [['smooth', 'Smooth'], ['linear', 'Straight'], ['hold', 'Hold']];
/** The hips' sliders, in the order shown, with the place each moves in BoneKey.hips ([side, up, forward]). */
const HIPS_AXES = [{ i: 1, label: 'Up', role: 'up' }, { i: 2, label: 'Forward', role: 'forward' }, { i: 0, label: 'Side', role: 'side' }] as const;

const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A turn about one axis wrapped into -180..180 (360° round is the same turn); 180 stays 180. */
const wrapDeg = (v: number) => { const w = ((((v + 180) % 360) + 360) % 360) - 180; return w === -180 && v > 0 ? 180 : w; };
const fmtT = (t: number) => `${t.toFixed(2)} s`;
const fmtNum = (v: number) => { const r = Math.round(v * 10) / 10 || 0; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** 🎬 Mount the animator's panel in `slot` (the bone editor's), driven by the lead's hooks. */
export function mountAnimator(slot: HTMLElement, hooks: AnimatorHooks): AnimatorPanel {
  // ---------------------------------------------------------------- the draft
  let draft: BoneClip = newClip(uniqueName(hooks.clips().map((c) => c.name), 'Clip'));
  /** The saved clip this draft is (loaded, or saved as), by name; null: none. */
  let cameFrom: string | null = null;
  /** The draft as it was last started, loaded or saved (clipText); null: not saved as it is (started from a model's clip). */
  let baseline: string | null = clipText(draft);
  let playT = 0, playing = false, raf = 0, lastNow = 0, disposed = false;
  /** The pose on show is not the clip's at the playhead (turned, pasted, mirrored…): ＋ Key keeps it. */
  let unkept = false;
  /** The pose on show as last seen (sigOf), to tell when the rings turned a bone. */
  let lastSig = '';
  let flash = '', flashUntil = 0;
  let drag: { kind: 'key' | 'marker' | 'scrub'; index: number; x0: number; moved: boolean; t: number; id: number } | null = null;

  const dirty = () => baseline === null || clipText(draft) !== baseline;
  /** More in the draft than a new clip's one key at rest. */
  const hasWork = () => draft.keys.length > 1 || draft.keys.some((k) => Object.keys(k.turns ?? {}).length > 0 || !!k.hips);
  /** Changes worth asking about before they are left. */
  const unsaved = () => dirty() && (cameFrom !== null || hasWork());
  const sigOf = (p: AnimatorPose) => { const r = turnsRecord(p.turns); return JSON.stringify([Object.keys(r).sort().map((b) => [b, r[b]]), hipsKept(p.hips) ?? null]); };
  const noteShown = () => { lastSig = sigOf(hooks.pose()); };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---------------------------------------------------------------- small makers
  const btn = (label: string, role: string, act: () => void, cls = '') =>
    h('button', { class: `btn an-btn ${cls}`.trim(), type: 'button', 'data-role': role, onclick: act }, label) as HTMLButtonElement;
  const chip = (label: string, on: boolean, role: string, act: () => void, extra: Record<string, string> = {}) =>
    h('button', { class: 'btn an-btn an-chip' + (on ? ' on' : ''), type: 'button', 'data-role': role, ...extra, onclick: act }, label) as HTMLButtonElement;
  /** A chip with a ✕ beside it. */
  const pair = (main: HTMLElement, role: string, what: string, act: () => void, extra: Record<string, string> = {}) =>
    h('span', { class: 'an-pair' }, main, h('button', { class: 'btn an-btn an-x', type: 'button', 'data-role': role, 'aria-label': `Delete ${what}`, ...extra, onclick: act }, '✕'));
  const hint = (text = '', role?: string) => h('div', { class: 'an-hint', 'data-role': role }, text);
  /** A section that folds to its title (kept folded or open on this device, folds.ts). */
  const fold = (id: string, title: string, open: boolean, ...body: (Node | null)[]) => {
    const key = `animator:${id}`;
    const sum = h('span', { class: 'an-sum', 'data-role': `anim-sum-${id}` });
    const sec = h('section', { class: 'an-sec', 'data-sec': id });
    const apply = (o: boolean) => { sec.classList.toggle('open', o); bar.setAttribute('aria-expanded', String(o)); };
    const bar = h('button', {
      class: 'an-sec-head', type: 'button', 'data-role': `anim-fold-${id}`,
      onclick: () => { const o = !sec.classList.contains('open'); setOpen(key, o); apply(o); },
    }, h('span', { class: 'an-caret' }, '▸'), h('span', { class: 'an-title' }, title), sum);
    sec.append(bar, h('div', { class: 'an-sec-body' }, ...body));
    apply(isOpen(key, open));
    return { sec, sum };
  };
  const focused = (el: HTMLElement) => typeof document !== 'undefined' && document.activeElement === el;

  // ---------------------------------------------------------------- the head: the clip's name, saved or not, 💾
  const nameIn = h('input', {
    class: 'an-text an-name', type: 'text', maxLength: CLIP_NAME_MOST, value: draft.name, placeholder: 'Clip name', 'aria-label': 'Clip name', 'data-role': 'anim-clip-name',
    oninput: (e: Event) => { draft = renameClip(draft, (e.target as HTMLInputElement).value); fillHead(); fillClips(); },
    onchange: (e: Event) => { (e.target as HTMLInputElement).value = draft.name; },
  }) as HTMLInputElement;
  const stateEl = h('span', { class: 'an-state', 'data-role': 'anim-state' });
  const saveBtn = btn('💾 Save', 'anim-save', () => saveClip(), 'an-save');
  const head = h('div', { class: 'an-head' }, h('span', { class: 'an-clap', 'aria-hidden': 'true' }, '🎬'), nameIn, stateEl, saveBtn);

  // ---------------------------------------------------------------- TURN
  const targetLine = h('div', { class: 'an-target', 'data-role': 'anim-target' });
  const targetNote = hint();
  const axisRows = AXES.map((a, i) => {
    const A = a.toUpperCase();
    const range = h('input', {
      class: 'an-range', type: 'range', min: -TURN_MOST, max: TURN_MOST, step: 1, value: 0, 'aria-label': `Turn about ${A}`, 'data-role': `anim-turn-${a}`,
      oninput: (e: Event) => setAxis(i, Number((e.target as HTMLInputElement).value)),
    }) as HTMLInputElement;
    const num = h('input', {
      class: 'an-num', type: 'number', min: -TURN_MOST, max: TURN_MOST, step: 1, value: 0, 'aria-label': `Degrees about ${A}`, 'data-role': `anim-turn-${a}-num`,
      onchange: (e: Event) => { const s = String((e.target as HTMLInputElement).value).trim(), v = Number(s); if (s && Number.isFinite(v)) setAxis(i, v); else fillTurn(); },
    }) as HTMLInputElement;
    const minus = btn('−', `anim-turn-${a}-minus`, () => nudge(i, -TURN_STEP), 'an-step');
    const plus = btn('+', `anim-turn-${a}-plus`, () => nudge(i, TURN_STEP), 'an-step');
    minus.setAttribute('aria-label', `${A} −${TURN_STEP}°`);
    plus.setAttribute('aria-label', `${A} +${TURN_STEP}°`);
    return { range, num, minus, plus, row: h('div', { class: 'an-axis-row' }, h('span', { class: `an-axis an-ax-${a}` }, A), minus, range, plus, num) };
  });
  const resetBtn = btn('↺ Reset', 'anim-turn-reset', () => resetTarget());
  const resetAllBtn = btn('⟲ Reset all', 'anim-turn-reset-all', () => resetAll());
  const turnSec = fold('turn', 'TURN', true, targetLine, targetNote, ...axisRows.map((r) => r.row), h('div', { class: 'an-row' }, resetBtn, resetAllBtn));

  // ---------------------------------------------------------------- HIPS
  const hipRows = HIPS_AXES.map((ax) => {
    const range = h('input', {
      class: 'an-range', type: 'range', min: -HIPS_MOST * 100, max: HIPS_MOST * 100, step: 0.5, value: 0, 'aria-label': `Hips ${ax.label} (% of the height)`, 'data-role': `anim-hips-${ax.role}`,
      oninput: (e: Event) => setHip(ax.i, Number((e.target as HTMLInputElement).value) / 100),
    }) as HTMLInputElement;
    const num = h('input', {
      class: 'an-num', type: 'number', min: -HIPS_MOST * 100, max: HIPS_MOST * 100, step: 0.5, value: 0, 'aria-label': `Hips ${ax.label} %`, 'data-role': `anim-hips-${ax.role}-num`,
      onchange: (e: Event) => { const s = String((e.target as HTMLInputElement).value).trim(), v = Number(s); if (s && Number.isFinite(v)) setHip(ax.i, v / 100); else fillHips(); },
    }) as HTMLInputElement;
    const minus = btn('−', `anim-hips-${ax.role}-minus`, () => setHip(ax.i, hipsNow()[ax.i] - HIPS_STEP), 'an-step');
    const plus = btn('+', `anim-hips-${ax.role}-plus`, () => setHip(ax.i, hipsNow()[ax.i] + HIPS_STEP), 'an-step');
    return { ax, range, num, row: h('div', { class: 'an-axis-row an-hips-row' }, h('span', { class: 'an-axis' }, ax.label), minus, range, plus, num) };
  });
  const hipsSec = fold('hips', 'HIPS', false,
    hint('Moved in % of the model’s height, in its own frame.'),
    ...hipRows.map((r) => r.row),
    h('div', { class: 'an-row' }, btn('↺ Reset hips', 'anim-hips-reset', () => setHipsTo(undefined))));

  // ---------------------------------------------------------------- TIMELINE
  const playBtn = btn('▶ Play', 'anim-play', () => (playing ? stopPlay() : play()), 'an-play');
  const prevBtn = btn('⏮', 'anim-key-prev', () => { const i = keyBefore(draft, playT); goTo(i >= 0 ? draft.keys[i].t : 0); }, 'an-step');
  const nextBtn = btn('⏭', 'anim-key-next', () => { const i = keyAfter(draft, playT); goTo(i >= 0 ? draft.keys[i].t : draft.length); }, 'an-step');
  prevBtn.setAttribute('aria-label', 'The key before');
  nextBtn.setAttribute('aria-label', 'The key after');
  const timeLabel = h('span', { class: 'an-time', 'data-role': 'anim-time' });
  const lane = h('div', { class: 'an-lane' });
  const playhead = h('div', { class: 'an-playhead' });
  const track = h('div', { class: 'an-track', 'data-role': 'anim-track', 'aria-label': 'Timeline: tap or drag to move the playhead; drag a key or a marker to move it' }, lane);
  const keyAdd = btn('＋ Key', 'anim-key-add', () => addKeyHere());
  const keyDel = btn('− Key', 'anim-key-remove', () => removeKeyHere());
  const copyBtn = btn('📋 Copy pose', 'anim-pose-copy', () => copyPose());
  const pasteBtn = btn('📥 Paste pose', 'anim-pose-paste', () => pastePose());
  const mirrorBtn = btn('⇋ Mirror', 'anim-mirror', () => mirrorPose());
  const easeBtns = EASES.map(([e, label]) => chip(label, false, `anim-ease-${e}`, () => setEaseHere(e)));
  const lengthIn = h('input', {
    class: 'an-num an-len', type: 'number', min: LENGTH_LEAST, max: LENGTH_MOST, step: 0.1, inputmode: 'decimal', 'aria-label': 'Length in seconds', 'data-role': 'anim-length',
    onchange: (e: Event) => changeLength(String((e.target as HTMLInputElement).value)),
  }) as HTMLInputElement;
  const loopBtn = chip('🔁 Loop', false, 'anim-loop', () => setDraft(setLoop(draft, true)));
  const onceBtn = chip('➡ Once', false, 'anim-once', () => setDraft(setLoop(draft, false)));
  const keyNote = hint('', 'anim-key-note');
  const timeSec = fold('timeline', 'TIMELINE', true,
    h('div', { class: 'an-row an-transport' }, playBtn, prevBtn, timeLabel, nextBtn),
    track,
    h('div', { class: 'an-row' }, keyAdd, keyDel, mirrorBtn),
    h('div', { class: 'an-row' }, copyBtn, pasteBtn),
    h('div', { class: 'an-row an-ease' }, h('span', { class: 'an-label' }, 'Into the next key'), ...easeBtns),
    h('div', { class: 'an-row' }, h('label', { class: 'an-label' }, 'Length', lengthIn, 's'), loopBtn, onceBtn),
    keyNote);

  // ---------------------------------------------------------------- MARKERS
  const markerName = h('input', { class: 'an-text', type: 'text', value: MARKER_DEFAULT, maxLength: MARKER_NAME_MOST, placeholder: MARKER_DEFAULT, 'aria-label': 'Marker name', 'data-role': 'anim-marker-name' }) as HTMLInputElement;
  const markerList = h('div', { class: 'an-chips', 'data-role': 'anim-markers' });
  const markerSec = fold('markers', 'MARKERS', false,
    hint('A named moment a game can act on when the clip passes it (a footstep’s sound, a hit). Drag its 🔔 on the timeline to move it.'),
    h('div', { class: 'an-row' }, markerName, btn('🔔 ＋ Marker here', 'anim-marker-add', () => { stopPlay(); setDraft(addMarker(draft, playT, markerName.value)); })),
    markerList);

  // ---------------------------------------------------------------- UPPER BODY ONLY
  const onlyList = h('div', { class: 'an-chips', 'data-role': 'anim-only-list' });
  const onlySec = fold('only', 'UPPER BODY ONLY', false,
    hint('Kept to some groups, a clip plays over whatever else plays (a wave over a walk). None picked: the whole body.'),
    onlyList);

  // ---------------------------------------------------------------- START FROM
  const sourceList = h('div', { class: 'an-chips', 'data-role': 'anim-sources' });
  const startSec = fold('start', 'START FROM', false,
    hint('The rest pose or the pose on show: one key at the start. A clip the model plays: its keys, length and name -- saved, yours plays in its place.'),
    h('div', { class: 'an-row' }, btn('🧍 Rest pose', 'anim-start-rest', () => startFrom('rest')), btn('📸 Pose on show', 'anim-start-pose', () => startFrom('pose'))),
    sourceList);

  // ---------------------------------------------------------------- CLIP
  const clipList = h('div', { class: 'an-chips', 'data-role': 'anim-clips' });
  const clipSec = fold('clip', 'CLIP', false,
    hint('Clips are kept for every model rigged this way and played by name; one named like the model’s own plays in its place.'),
    clipList,
    h('div', { class: 'an-row' }, btn('＋ New clip', 'anim-clip-new', () => newDraft())));

  // ---------------------------------------------------------------- POSES
  const poseName = h('input', { class: 'an-text', type: 'text', maxLength: CLIP_NAME_MOST, placeholder: 'Pose name', 'aria-label': 'Pose name', 'data-role': 'anim-pose-name' }) as HTMLInputElement;
  const poseList = h('div', { class: 'an-chips', 'data-role': 'anim-poses' });
  const poseSec = fold('poses', 'POSES', false,
    hint('One moment kept for this skeleton: tap one to put it on the model (＋ Key keeps it in the clip).'),
    h('div', { class: 'an-row' }, poseName, btn('💾 Save pose', 'anim-pose-save', () => savePose())),
    poseList);

  const root = h('div', { class: 'anim-panel', 'data-role': 'animator' },
    head, turnSec.sec, hipsSec.sec, timeSec.sec, markerSec.sec, onlySec.sec, startSec.sec, clipSec.sec, poseSec.sec);

  // ---------------------------------------------------------------- filling
  const fillHead = () => {
    if (!focused(nameIn)) nameIn.value = draft.name;
    const d = dirty();
    stateEl.textContent = d ? '● not saved' : cameFrom !== null ? '✓ saved' : 'new';
    stateEl.classList.toggle('dirty', d);
    stateEl.classList.toggle('saved', !d && cameFrom !== null);
  };
  const fillTurn = () => {
    const tg = hooks.target();
    if (!tg) {
      targetLine.replaceChildren(h('span', { class: 'an-dim' }, 'Pick a bone on the model, or a group.'));
      targetNote.textContent = '';
    } else {
      targetLine.replaceChildren(h('b', null, `${tg.chain ? '🪢' : tg.kind === 'group' ? '🧩' : '🦴'} ${tg.label}`));
      const n = tg.bones.length;
      targetNote.textContent = tg.kind !== 'group' ? '' : tg.chain ? `A chain of ${n}: the turn is shared along it.` : `${plural(n, 'bone')}: each takes the turn.`;
    }
    const cur = tg ? turnsOfTarget(hooks.pose().turns, tg, hooks.spread) : [0, 0, 0];
    axisRows.forEach((r, i) => {
      r.range.value = String(Math.round(clampN(cur[i], -TURN_MOST, TURN_MOST)));
      if (!focused(r.num)) r.num.value = fmtNum(cur[i]);
      for (const el of [r.range, r.num, r.minus, r.plus]) el.disabled = !tg;
    });
    resetBtn.disabled = !tg;
    turnSec.sum.textContent = tg ? tg.label : 'nothing picked';
  };
  const hipsNow = (): Hips => { const hp = hooks.pose().hips; return [hp?.[0] ?? 0, hp?.[1] ?? 0, hp?.[2] ?? 0]; };
  const fillHips = () => {
    const hp = hipsNow();
    for (const r of hipRows) {
      r.range.value = String(clampN(Math.round(hp[r.ax.i] * 200) / 2, -HIPS_MOST * 100, HIPS_MOST * 100));
      if (!focused(r.num)) r.num.value = fmtNum(hp[r.ax.i] * 100);
    }
    hipsSec.sum.textContent = hp.some((v) => Math.abs(v) > 1e-6) ? 'moved' : 'at rest';
  };
  const pctOf = (t: number) => `${clampN(t / Math.max(1e-6, draft.length), 0, 1) * 100}%`;
  const placePlayhead = (at = now()) => {
    playhead.style.left = pctOf(playT);
    timeLabel.textContent = `${fmtT(playT)} / ${fmtT(draft.length)}${flash && at < flashUntil ? ` · 🔔 ${flash}` : ''}`;
  };
  const fillTrack = () => {
    const on = keyIndexAt(draft, playT);
    const moving = (kind: 'key' | 'marker', i: number) => !!drag && drag.kind === kind && drag.index === i && drag.moved;
    const flags = (draft.markers ?? []).map((m, i) => h('div', {
      class: 'an-flag' + (moving('marker', i) ? ' drag' : ''), style: { left: pctOf(moving('marker', i) ? drag!.t : m.t) }, title: `${m.name} · ${fmtT(m.t)}`, 'data-role': 'anim-marker-flag',
    }, '🔔'));
    const ticks = draft.keys.map((k, i) => h('div', {
      class: 'an-tick' + (i === on ? ' on' : '') + (moving('key', i) ? ' drag' : ''), style: { left: pctOf(moving('key', i) ? drag!.t : k.t) }, title: fmtT(k.t), 'data-role': 'anim-key-tick',
    }));
    lane.replaceChildren(h('div', { class: 'an-bar' }), ...flags, ...ticks, playhead);
    placePlayhead();
  };
  const fillKeyBits = () => {
    const i = keyIndexAt(draft, playT), n = draft.keys.length;
    keyAdd.textContent = i >= 0 ? '✓ Update key' : '＋ Key';
    keyAdd.classList.toggle('due', unkept);
    keyDel.disabled = i < 0;
    pasteBtn.disabled = !copied;
    easeBtns.forEach((b, k) => { b.disabled = i < 0; b.classList.toggle('on', i >= 0 && easeOf(draft.keys[i]) === EASES[k][0]); });
    keyNote.textContent = [
      plural(n, 'key'),
      i >= 0 ? `on key ${i + 1} (${fmtT(draft.keys[i].t)})` : 'between keys',
      unkept ? (i >= 0 ? 'the pose on show isn’t in this key yet: ✓ Update key keeps it' : 'the pose on show isn’t kept yet: ＋ Key keeps it') : '',
    ].filter(Boolean).join(' · ');
  };
  const fillTimeBits = () => {
    if (!focused(lengthIn)) lengthIn.value = String(draft.length);
    loopBtn.classList.toggle('on', !!draft.loop);
    onceBtn.classList.toggle('on', !draft.loop);
    timeSec.sum.textContent = `${plural(draft.keys.length, 'key')} · ${fmtT(draft.length)} · ${draft.loop ? 'loop' : 'once'}`;
  };
  const fillMarkers = () => {
    const list = draft.markers ?? [];
    markerList.replaceChildren(...(list.length
      ? list.map((m, i) => pair(chip(`🔔 ${m.name} · ${fmtT(m.t)}`, Math.abs(m.t - playT) < 0.005, 'anim-marker', () => goTo(m.t), { 'data-marker': String(i) }),
        'anim-marker-remove', `the marker ${m.name}`, () => setDraft(removeMarker(draft, i)), { 'data-marker': String(i) }))
      : [hint('No markers yet.')]));
    markerSec.sum.textContent = list.length ? String(list.length) : 'none';
  };
  const fillOnly = () => {
    const groups = hooks.groups(), only = draft.only ?? [];
    const toggle = (id: string) => setDraft(setOnly(draft, only.includes(id) ? only.filter((x) => x !== id) : [...only, id]));
    onlyList.replaceChildren(
      chip('Whole body', !only.length, 'anim-only-all', () => setDraft(setOnly(draft, undefined))),
      ...groups.map((g) => chip(`${g.chain ? '🪢' : '🧩'} ${g.name}`, only.includes(g.id), 'anim-only', () => toggle(g.id), { 'data-group': g.id })),
      // (kept to something that is not one of the groups: a bone's name, or a group since deleted -- shown, never dropped quietly)
      ...only.filter((id) => !groups.some((g) => g.id === id)).map((id) => chip(`${id} ✕`, true, 'anim-only-other', () => toggle(id), { 'data-group': id, title: 'Not one of this skeleton’s groups (a bone’s name, or a group since deleted): tap to take it out' })),
      ...(groups.length ? [] : [hint('No groups yet: groups are made in the bone editor.')]),
    );
    onlySec.sum.textContent = only.length ? `kept to ${only.length}` : 'whole body';
  };
  const fillSources = () => {
    const list = hooks.sources();
    sourceList.replaceChildren(...(list.length
      ? list.map((s) => chip(`▶ ${s.name} · ${fmtT(s.length)}`, false, 'anim-start-source', () => startFrom(s), { 'data-source': s.name }))
      : [hint('This model plays no clips of its own.')]));
  };
  const fillClips = () => {
    const list = hooks.clips();
    clipList.replaceChildren(...(list.length
      ? list.map((c) => pair(chip(`🎬 ${c.name} · ${fmtT(c.length)}`, c.name === cameFrom, 'anim-clip-load', () => loadClip(c), { 'data-clip': c.name }),
        'anim-clip-remove', `the clip ${c.name}`, () => deleteClip(c.name), { 'data-clip': c.name }))
      : [hint('No clips saved for this skeleton yet.')]));
    clipSec.sum.textContent = list.length ? `${list.length} saved` : 'none saved';
  };
  const fillPoses = () => {
    const list = hooks.poses();
    poseList.replaceChildren(...(list.length
      ? list.map((p) => pair(chip(`🧍 ${p.name}`, false, 'anim-pose', () => showPose(p), { 'data-pose': p.name }),
        'anim-pose-remove', `the pose ${p.name}`, () => deletePose(p.name), { 'data-pose': p.name }))
      : [hint('No poses kept yet.')]));
    if (!poseName.value.trim()) poseName.value = uniqueName(list.map((p) => p.name), 'Pose');
    poseSec.sum.textContent = list.length ? String(list.length) : 'none';
  };
  const fillAll = () => {
    fillHead(); fillTurn(); fillHips(); fillTrack(); fillKeyBits(); fillTimeBits(); fillMarkers(); fillOnly(); fillSources(); fillClips(); fillPoses();
  };
  /** The draft changed: everything that shows it filled again. */
  const setDraft = (next: BoneClip) => {
    draft = next;
    if (playT > draft.length) playT = draft.length;
    fillHead(); fillTrack(); fillKeyBits(); fillTimeBits(); fillMarkers(); fillOnly(); fillClips();
  };

  // ---------------------------------------------------------------- posing
  /** The pose on show was changed by the panel (not to the clip's own at the playhead). */
  const posed = () => { unkept = true; noteShown(); fillTurn(); fillHips(); fillKeyBits(); };
  const setAxis = (i: number, v: number) => {
    const tg = hooks.target();
    if (!tg || !Number.isFinite(v)) return;
    stopPlay();
    const pose = hooks.pose();
    const turn = turnsOfTarget(pose.turns, tg, hooks.spread);
    // (a chain's slider is its whole curl, held to ±180; one bone's turn goes round: 185° is -175°)
    turn[i] = tg.chain ? clampN(v, -TURN_MOST, TURN_MOST) : wrapDeg(v);
    hooks.show(hooks.clamp(setTargetTurn(pose.turns, tg, turn, hooks.spread)), pose.hips);
    posed();
  };
  const nudge = (i: number, by: number) => {
    const tg = hooks.target();
    if (tg) setAxis(i, turnsOfTarget(hooks.pose().turns, tg, hooks.spread)[i] + by);
  };
  const resetTarget = () => {
    const tg = hooks.target();
    if (!tg) return;
    stopPlay();
    const pose = hooks.pose();
    hooks.show(restTarget(pose.turns, tg), pose.hips);
    posed();
  };
  const resetAll = () => { stopPlay(); hooks.show(new Map(), undefined); posed(); };
  const setHipsTo = (hp: readonly number[] | undefined) => { stopPlay(); hooks.show(hooks.pose().turns, hipsKept(hp)); posed(); };
  const setHip = (i: number, share: number) => {
    if (!Number.isFinite(share)) return;
    const hp = hipsNow();
    hp[i] = clampN(share, -HIPS_MOST, HIPS_MOST);
    setHipsTo(hp);
  };
  const copyPose = () => {
    const p = hooks.pose();
    copied = { turns: turnsMap(p.turns), hips: hipsKept(p.hips) };
    fillKeyBits();
    toast('📋 Pose copied', 1200);
  };
  const pastePose = () => {
    if (!copied) return;
    stopPlay();
    hooks.show(hooks.clamp(turnsMap(copied.turns)), copied.hips ? [...copied.hips] : undefined);
    posed();
  };
  const mirrorPose = () => {
    stopPlay();
    const p = hooks.pose();
    hooks.show(hooks.clamp(hooks.mirror(p.turns)), mirrorHips(p.hips));
    posed();
  };
  const showPose = (p: BonePose) => {
    stopPlay();
    hooks.show(turnsMap(p.turns ?? {}), hipsKept(p.hips));
    posed();
  };

  // ---------------------------------------------------------------- the timeline
  /** The playhead to a time: the clip's pose there put on the model. */
  const goTo = (t: number) => {
    stopPlay();
    playT = clampN(Number.isFinite(t) ? t : 0, 0, draft.length);
    const s = hooks.sample(draft, playT);
    hooks.show(s.turns, s.hips);
    unkept = false;
    noteShown();
    fillTurn(); fillHips(); fillTrack(); fillKeyBits(); fillMarkers();
  };
  const addKeyHere = () => {
    stopPlay();
    const p = hooks.pose(), was = keyIndexAt(draft, playT);
    unkept = false;
    setDraft(setKey(draft, playT, p.turns, p.hips));
    const i = keyIndexAt(draft, playT);
    if (i >= 0) playT = draft.keys[i].t;
    noteShown();
    fillTrack(); fillKeyBits();
    toast(was >= 0 ? `🔑 Key at ${fmtT(playT)} updated` : `🔑 Key at ${fmtT(playT)}`, 1200);
  };
  const removeKeyHere = () => {
    const i = keyIndexAt(draft, playT);
    if (i < 0) return;
    if (draft.keys.length <= 1) { toast('A clip keeps one key at least: turn it to rest and ✓ Update key instead.', 2600); return; }
    setDraft(removeKey(draft, i));
    goTo(playT);
  };
  const setEaseHere = (e: BoneEase) => {
    const i = keyIndexAt(draft, playT);
    if (i >= 0) setDraft(setEase(draft, i, e));
  };
  const changeLength = (text: string) => {
    const v = Number(text.trim());
    if (!text.trim() || !Number.isFinite(v)) { fillTimeBits(); return; }
    const len = lengthKept(v), d = droppedBy(draft, v);
    if (d.keys || d.markers) {
      const what = [d.keys ? plural(d.keys, 'key') : '', d.markers ? plural(d.markers, 'marker') : ''].filter(Boolean).join(' and ');
      if (!confirm(`At ${fmtT(len)} long, ${what} after it ${d.keys + d.markers === 1 ? 'is' : 'are'} taken out. Go on?`)) { fillTimeBits(); return; }
    }
    stopPlay();
    setDraft(setLength(draft, v));
    if (len !== v) toast(`Length kept to ${fmtT(len)} (${fmtT(LENGTH_LEAST)} to ${fmtT(LENGTH_MOST)})`, 1800);
    goTo(playT);
  };

  // (one finger on the timeline: on a ◆ or 🔔 a tap goes to it and a drag moves it; anywhere else it scrubs)
  const timeAtX = (clientX: number) => { const b = lane.getBoundingClientRect(); return clampN(((clientX - b.left) / Math.max(1, b.width)) * draft.length, 0, draft.length); };
  track.addEventListener('pointerdown', (e: PointerEvent) => {
    stopPlay();
    const b = lane.getBoundingClientRect(), tb = track.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - tb.top;
    const nearest = (list: readonly { t: number }[]) => {
      let best = -1, bestD = TICK_REACH;
      list.forEach((m, i) => { const d = Math.abs((m.t / Math.max(1e-6, draft.length)) * b.width - x); if (d < bestD) { bestD = d; best = i; } });
      return best;
    };
    let kind: 'key' | 'marker' | 'scrub' = 'scrub', index = y < FLAG_STRIP ? nearest(draft.markers ?? []) : -1;
    if (index >= 0) kind = 'marker';
    else if ((index = nearest(draft.keys)) >= 0) kind = 'key';
    try { track.setPointerCapture(e.pointerId); } catch { /* (a pointer already gone) */ }
    const t = kind === 'key' ? draft.keys[index].t : kind === 'marker' ? draft.markers![index].t : timeAtX(e.clientX);
    drag = { kind, index, x0: e.clientX, moved: false, t, id: e.pointerId };
    if (kind === 'scrub') goTo(t);
    e.preventDefault?.();
  });
  track.addEventListener('pointermove', (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.kind === 'scrub') { goTo(timeAtX(e.clientX)); return; }
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < DRAG_MOVE) return;
    drag.moved = true;
    drag.t = Math.round(timeAtX(e.clientX) * 100) / 100;
    fillTrack();
    timeLabel.textContent = `${drag.kind === 'key' ? '◆ key' : '🔔 marker'} → ${fmtT(drag.t)}`;
  });
  track.addEventListener('pointerup', (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.kind === 'scrub') return;
    if (!d.moved) { goTo(d.t); return; }
    if (d.kind === 'key') {
      const lands = keyIndexAt(draft, d.t);
      if (lands >= 0 && lands !== d.index && !confirm(`Put this key in place of the key at ${fmtT(draft.keys[lands].t)}?`)) { fillTrack(); return; }
      setDraft(moveKey(draft, d.index, d.t));
    } else setDraft(moveMarker(draft, d.index, d.t));
    goTo(d.t);
  });
  track.addEventListener('pointercancel', (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    fillTrack();
  });

  // ---------------------------------------------------------------- playing
  const frame = (at: number) => {
    raf = 0;
    if (!playing || disposed) return;
    const dt = lastNow ? clampN((at - lastNow) / 1000, 0, FRAME_MOST) : 0;
    lastNow = at;
    const from = playT, step = advance(draft, playT, dt);
    playT = step.t;
    if (dt > 0) {
      const passed = markersPassed(draft, from, playT);
      if (passed.length) { flash = passed.join(' · '); flashUntil = at + MARKER_SHOW_MS; }
    }
    const s = hooks.sample(draft, playT);
    hooks.show(s.turns, s.hips);
    placePlayhead(at);
    if (step.ended) { stopPlay(); return; }
    raf = requestAnimationFrame(frame);
  };
  const play = () => {
    if (playing || disposed) return;
    if (draft.keys.length < 2) toast('One key holds one pose: add a second key to see it move.', 2400);
    if (!draft.loop && playT >= draft.length - 1e-6) playT = 0; // (played once and ended: again from the start)
    playing = true;
    lastNow = 0;
    hooks.playing(true);
    playBtn.textContent = '⏹ Stop';
    playBtn.classList.add('on');
    raf = requestAnimationFrame(frame);
  };
  function stopPlay() {
    if (!playing) return;
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastNow = 0;
    flash = '';
    hooks.playing(false);
    playBtn.textContent = '▶ Play';
    playBtn.classList.remove('on');
    unkept = false;
    noteShown();
    fillTurn(); fillHips(); fillTrack(); fillKeyBits();
  }

  // ---------------------------------------------------------------- start from, clips, poses
  const startFrom = (from: 'rest' | 'pose' | AnimatorSource) => {
    if (typeof from === 'object') {
      if (unsaved() && !confirm(`Leave the changes to “${draft.name}” unsaved and start from ${from.name}?`)) return;
      let next: BoneClip;
      try { next = clipFromSource(from); } catch (err) { toast(`${from.name} couldn’t be read: ${(err as Error).message}`, 3500); return; }
      stopPlay();
      draft = next;
      cameFrom = null;
      baseline = null; // (the model's own clip: not saved in the book until 💾)
      playT = 0;
      fillAll();
      goTo(0);
      toast(`🎬 Started from ${from.name}: ${plural(draft.keys.length, 'key')}`, 1800);
      return;
    }
    if (hasWork() && !confirm(`Start “${draft.name}” again from ${from === 'rest' ? 'the rest pose' : 'the pose on show'}? Its keys are replaced.`)) return;
    stopPlay();
    const p = from === 'pose' ? hooks.pose() : { turns: new Map<string, Turn>(), hips: undefined };
    setDraft(startFromPose(draft, p.turns, p.hips));
    goTo(0);
  };
  const saveClip = () => {
    stopPlay();
    const name = draft.name;
    if (hooks.clips().some((c) => c.name === name) && name !== cameFrom && !confirm(`A clip named “${name}” is kept already. Replace it with this one?`)) return;
    hooks.saveClip(cloneClip(draft));
    cameFrom = name;
    baseline = clipText(draft);
    fillHead(); fillClips();
    toast(hooks.sources().some((s) => s.name === name) ? `💾 “${name}” saved: it plays in place of the model’s own ${name}` : `💾 “${name}” saved`, 2400);
  };
  const loadClip = (c: BoneClip) => {
    if (c.name === cameFrom && !dirty()) { goTo(0); return; }
    if (unsaved() && !confirm(`Leave the changes to “${draft.name}” unsaved and open “${c.name}”?`)) return;
    stopPlay();
    draft = cloneClip(c);
    cameFrom = c.name;
    baseline = clipText(draft);
    playT = 0;
    fillAll();
    goTo(0);
  };
  const deleteClip = (name: string) => {
    if (!confirm(`Delete the clip “${name}”? Every model rigged this way loses it.`)) return;
    hooks.removeClip(name);
    if (cameFrom === name) { cameFrom = null; baseline = null; }
    fillHead(); fillClips();
  };
  const newDraft = () => {
    if (unsaved() && !confirm(`Leave the changes to “${draft.name}” unsaved and start a new clip?`)) return;
    stopPlay();
    draft = newClip(uniqueName(hooks.clips().map((c) => c.name), 'Clip'));
    cameFrom = null;
    baseline = clipText(draft);
    playT = 0;
    fillAll();
    goTo(0);
  };
  const savePose = () => {
    const names = hooks.poses().map((p) => p.name);
    const name = clipNameKept(poseName.value) || uniqueName(names, 'Pose');
    if (names.includes(name) && !confirm(`A pose named “${name}” is kept already. Replace it?`)) return;
    const p = hooks.pose();
    const pose: BonePose = { name, turns: turnsRecord(p.turns) };
    const hp = hipsKept(p.hips);
    if (hp) pose.hips = hp;
    hooks.savePose(pose);
    poseName.value = '';
    fillPoses();
    toast(`🧍 Pose “${name}” kept`, 1500);
  };
  const deletePose = (name: string) => {
    if (!confirm(`Delete the pose “${name}”?`)) return;
    hooks.removePose(name);
    fillPoses();
  };

  // ---------------------------------------------------------------- on the page
  // (the model may already wear a pose -- turned with the rings before the panel opened: ＋ Key is due for it)
  noteShown();
  unkept = lastSig !== sigOf(hooks.sample(draft, 0));
  fillAll();
  slot.append(root);

  return {
    dispose() {
      if (disposed) return;
      if (playing) { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; hooks.playing(false); }
      disposed = true;
      root.remove();
    },
    refresh() {
      if (disposed) return;
      const sig = sigOf(hooks.pose());
      if (!playing && sig !== lastSig) { unkept = true; lastSig = sig; }
      fillTurn(); fillHips(); fillOnly(); fillKeyBits();
    },
    unsaved,
  };
}
