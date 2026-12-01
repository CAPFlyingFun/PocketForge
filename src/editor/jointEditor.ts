// editor/jointEditor.ts
// ------------------------------------------------------------
// 🪢 THE JOINT EDITOR: a node hanging from another node's 📍 point, set up by eye, with no blocks --
//   • what it hangs from (its picture, a chip each) and at which of its points (tap a dot on it, or a chip);
//   • how: 🪢 a rope (never further than its length), 📌 a pin (always at its length), 🌀 a spring (pulled back);
//   • its length (drag it on the picture, or type it; or 📏 as placed in the room), its weight (⬇ hangs, ⬆ floats
//     up), its turn, how it slows or how its spring pulls and settles, destroyed with it, joined as it's made or on a
//     message, let go on a message; ⚡ quick starts (a wrecking ball, a lantern, a trailer, a balloon, a bobblehead);
//   • ▶ Try it: drag what it hangs from anywhere (or let it ↔ sway by itself) and watch it swing -- stepped by the very
//     sums the game uses (points/jointTry.ts), so what swings here is what plays.
// It's kept as the node's 🧲 Hangs by a joint behaviour (behaviours/joint.ts): the Behaviours card shows the same
// settings, and ⇄ Turn into events there hands over its events.
// jointCard: its card in the Node tab -- what it hangs from, what hangs from it, and the editor's button (🔗 on the
// room's toolbar opens it).
// Phone first: every chip and handle a finger hits is at least 36 px.
// ------------------------------------------------------------
import './points.css';
import { h, mount, sheet, toast } from '../ui';
import { eventTitle } from '../blocks';
import { state } from './state';
import type { ObjectDef } from '../types';
import { POINT_COLOURS, pointAt, pointsOf, type PointNode } from '../points';
import { addBehaviour, removeBehaviour, setOff, setSetting, settingsOf, summaryOf, usesOf, warnOf, type BehaviourUse, type SettingValue } from '../behaviours';
import { JOINT_LIMITS, KIND_ICON, LINE, jointSetup, ropeLine, type JointKind, type JointSetup, type JointTurn } from '../behaviours/joint';
import { JOINT_STARTS, shownLength, startTry, swayAt, type JointTry, type TryCopy } from '../points/jointTry';
import { openPointsEditor, paintArt, picturesFor } from './pointsEditor';
import { nodeIcon } from './roomStage';

/** The node's joint behaviour (null: none yet). */
const jointUse = (obj: ObjectDef): BehaviourUse | null => usesOf(obj).find((u) => u.id === 'joint') ?? null;
/** A node by its name (the first of several: "Rock, Tower"). */
const nodeNamed = (name: string) => {
  const first = name.split(',')[0]?.trim() ?? '';
  return first ? state.project.objects.find((o) => o.name === first) ?? null : null;
};
/** The nodes whose joint hangs from this one (by name). */
export function hangingFrom(obj: ObjectDef): ObjectDef[] {
  return state.project.objects.filter((o) => {
    if (o === obj) return false;
    const u = jointUse(o);
    return !!u && !u.off && jointSetup(settingsOf(u)).to.split(',').map((n) => n.trim()).includes(obj.name);
  });
}

const KIND_WORDS: Record<JointKind, [string, string]> = {
  rope: ['🪢 Rope', 'never further than its length: slack inside it'],
  pin: ['📌 Pin', 'always at its length: it swings round the point'],
  spring: ['🌀 Spring', 'pulled back to where it is as it’s joined, settling there'],
};
const TURN_CHIPS: [JointTurn, string][] = [['own', 'Its own'], ['away', 'Hangs from it'], ['toward', 'Towed'], ['with', 'Turns with it']];
/** Weights the chips set. GAME TUNING (by eye in the try-out): a ball hangs and swings; a balloon floats up gently. */
const HANG = 0.4, FLOAT = -0.15;
/** A finger's reach on the picture (px): a point's dot, its handle. */
const REACH = 24;

/**
 * 🪢 Open the Joint editor for a node. `changed` after each change (autosave, undo, the inspector). Returns a function
 * that closes it.
 */
export function openJointEditor(obj: ObjectDef, changed: () => void): () => void {
  let use = jointUse(obj);
  /** How it was as it opened (null: no joint), for ↶ Back to how it was. */
  const before = use ? JSON.stringify(use) : null;
  const setup = (): JointSetup => jointSetup(use ? settingsOf(use) : {});
  /** Set one of its settings (the behaviour put on first, the first time). */
  const set = (key: string, v: SettingValue) => {
    if (!use) use = addBehaviour(obj, 'joint') ?? jointUse(obj);
    if (!use) return;
    setSetting(use, key, v);
  };
  /** A change: kept (autosave, undo, the inspector), drawn again, and a try started afresh. */
  const commit = () => { changed(); restartTry(); renderTryBar(); renderControls(); paint(); };

  const canvas = h('canvas', { class: 'pts-canvas jnt-canvas', 'aria-label': 'It, hanging: drag it to set its length, tap a dot to hang it from that point' }) as HTMLCanvasElement;
  const tip = h('div', { class: 'pts-tip' });
  let images = new Map<string, HTMLImageElement>();
  let imagesFor = '';
  const loadImages = () => {
    const p = nodeNamed(setup().to);
    const key = `${obj.id}|${p?.id ?? ''}`;
    if (key === imagesFor) return;
    imagesFor = key;
    images = new Map([...picturesFor(obj, state.project.assets, () => paint()), ...(p ? picturesFor(p, state.project.assets, () => paint()) : [])]);
  };

  // ---------- the scene: it, hanging (still), or being tried ----------
  /** What it hangs from's box, still: its top left at the world's (0, 0). */
  let still: JointTry | null = null;
  let trying: { t: JointTry; time: number; acc: number; last: number; raf: number; base: { x: number; y: number }; at: { x: number; y: number }; drag: { id: number; dx: number; dy: number } | null } | null = null;
  let sway = true;
  /** The world shown on the canvas: canvas px = (world - (x0, y0)) × k. Kept while a length is dragged or a try runs. */
  let view = { k: 1, x0: 0, y0: 0 };
  let viewHeld = false;
  const parentNow = () => nodeNamed(setup().to);
  function makeStill() {
    const p = parentNow();
    still = p && p !== obj ? startTry(p, obj, setup(), 0, 0) : null;
    // (its turn as it's joined: a step of nothing)
    still?.step(0, 0, 0);
  }
  /** The world's box round what's shown: both boxes, and the circle it can swing on. */
  function boundsOf(t: JointTry | null, widen = 0) {
    const j = setup();
    if (!t) return { x: -obj.sprite.w, y: -obj.sprite.h, w: obj.sprite.w * 3, h: obj.sprite.h * 3 };
    const a = t.anchor(), L = j.kind === 'spring' ? 0 : shownLength(j, obj);
    const xs = [t.parent.x, t.parent.x + t.parent.w, t.child.x, t.child.x + t.child.w, a.x - L, a.x + L];
    const ys = [t.parent.y, t.parent.y + t.parent.h, t.child.y, t.child.y + t.child.h, a.y - L, a.y + L];
    const reach = Math.max(t.child.w, t.child.h) / 2;
    const x = Math.min(...xs) - reach - widen, y = Math.min(...ys) - reach;
    return { x, y, w: Math.max(...xs) + reach + widen - x, h: Math.max(...ys) + reach - y };
  }
  function fitView(b: { x: number; y: number; w: number; h: number }) {
    const cw = canvas.clientWidth || 300, ch = canvas.clientHeight || 220;
    const k = Math.max(0.05, Math.min((cw * 0.86) / Math.max(1, b.w), (ch * 0.82) / Math.max(1, b.h), 3));
    view = { k, x0: b.x + b.w / 2 - cw / (2 * k), y0: b.y + b.h / 2 - ch / (2 * k) };
  }
  const toCanvas = (x: number, y: number) => ({ x: (x - view.x0) * view.k, y: (y - view.y0) * view.k });
  const toWorld = (x: number, y: number) => ({ x: x / view.k + view.x0, y: y / view.k + view.y0 });
  /** A copy as drawn on the canvas (its box scaled: its pivot and points with it). */
  const onCanvas = (c: TryCopy): PointNode => { const q = toCanvas(c.x, c.y); return { ...c, x: q.x, y: q.y, w: c.w * view.k, h: c.h * view.k }; };

  // ---------- drawing ----------
  function paint() {
    if (!canvas.isConnected) return;
    loadImages();
    const dpr = window.devicePixelRatio || 1, cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const t = trying?.t ?? still;
    const j = setup();
    if (!t) {
      // nothing to hang from yet: it alone, in the middle
      if (!viewHeld) fitView(boundsOf(null));
      const me = toCanvas(0, 0);
      paintArt(g, obj, { x: me.x, y: me.y, w: obj.sprite.w * view.k, h: obj.sprite.h * view.k, angle: 0, angleUsed: false, flipX: false, flipY: false, anim: '', imageIndex: 0, modelDir: 0, obj }, images, false);
      tip.textContent = parentNow() === obj ? 'It can’t hang from itself: pick another node below.' : '🪢 Pick what it hangs from below.';
      return;
    }
    if (!viewHeld) fitView(boundsOf(t));
    const pn = onCanvas(t.parent), cn = onCanvas(t.child);
    const a = pointAt(pn, j.point), pv = pointAt(cn, '');
    // the circle it swings on (a rope or a pin, still)
    if (!trying && j.kind !== 'spring') {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.28)'; g.setLineDash([5, 5]); g.lineWidth = 1.5;
      g.beginPath(); g.arc(a.x, a.y, shownLength(j, obj) * view.k, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    // the joint, as the game draws it: under everything
    drawLink(g, j, a, pv, t.child.joint ? t.child.joint.length * view.k : shownLength(j, obj) * view.k);
    paintArt(g, t.parent.obj as ObjectDef, pn, images, false);
    // its points: a dot each, the one it hangs from ringed
    if (!trying) {
      const pts = pointsOf(t.parent.obj.sprite);
      pts.forEach((p, i) => {
        const at = pointAt(pn, p.name), on = p.name === j.point;
        g.save(); g.fillStyle = POINT_COLOURS[i % POINT_COLOURS.length]; g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.arc(at.x, at.y, on ? 7 : 5, 0, Math.PI * 2); g.fill(); g.stroke();
        if (on) { g.beginPath(); g.arc(at.x, at.y, 12, 0, Math.PI * 2); g.stroke(); }
        g.restore();
      });
      const c = pointAt(pn, '');
      g.save(); g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.beginPath(); g.moveTo(c.x - 6, c.y); g.lineTo(c.x + 6, c.y); g.moveTo(c.x, c.y - 6); g.lineTo(c.x, c.y + 6); g.stroke();
      if (!j.point) { g.beginPath(); g.arc(c.x, c.y, 12, 0, Math.PI * 2); g.stroke(); }
      g.restore();
    }
    paintArt(g, obj, cn, images, false);
    // its handle (still: drag it for its length)
    if (!trying) {
      g.save(); g.strokeStyle = '#fff'; g.fillStyle = 'rgba(77,163,255,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.arc(pv.x, pv.y, 7, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
    }
    tip.textContent = trying
      ? `▶ Drag anywhere: ${t.parent.obj === obj ? 'it' : (t.parent.obj as ObjectDef).name} moves with your finger${sway ? ' (let go: it sways)' : ''}. Only its weight and its joint here, not its events.`
      : !t.joined ? `It can’t hang from ${(t.parent.obj as ObjectDef).name}: that hangs from it already (a loop).`
        : j.kind === 'spring' ? 'A spring keeps it where it is as it’s joined (where you place it in the room). Tap a dot to hang it from that point.'
          : 'Drag it (the blue dot) for its length · tap a dot on what it hangs from for that point.';
  }
  /** The joint as the game draws it (joint.ts ropeLine: the same sums), or -- not drawn in the game -- faint and dashed. */
  function drawLink(g: CanvasRenderingContext2D, j: JointSetup, a: { x: number; y: number }, b: { x: number; y: number }, len: number) {
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (j.show === 'none') {
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([4, 4]); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    } else {
      const pts = ropeLine(a, b, len, j.kind);
      g.strokeStyle = j.lineColour; g.lineWidth = Math.max(1, j.lineWidth * view.k);
      g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
      g.stroke();
    }
    g.restore();
  }

  // ---------- ▶ trying it ----------
  /** What it hangs from kept on the picture (its box's top left): dragged or swaying, it never leaves it. */
  function inView(x: number, y: number) {
    const p = trying?.t.parent;
    if (!p) return { x, y };
    const cw = canvas.clientWidth || 300, ch = canvas.clientHeight || 220, m = 6 / view.k;
    const x0 = view.x0 + m, x1 = view.x0 + cw / view.k - p.w - m, y0 = view.y0 + m, y1 = view.y0 + ch / view.k - p.h - m;
    return { x: Math.max(x0, Math.min(Math.max(x0, x1), x)), y: Math.max(y0, Math.min(Math.max(y0, y1), y)) };
  }
  function startTrying() {
    const p = parentNow();
    if (!p || p === obj) return;
    const t = startTry(p, obj, setup(), 0, 0);
    // (the view: what's shown still, with room either side for it to sway and swing)
    fitView(boundsOf(t, Math.max(60, t.parent.w)));
    viewHeld = true;
    trying = { t, time: 0, acc: 0, last: performance.now(), raf: 0, base: { x: 0, y: 0 }, at: { x: 0, y: 0 }, drag: null };
    const frame = (now: number) => {
      const tr = trying;
      if (!tr || !canvas.isConnected) { stopTrying(false); return; }
      tr.acc += Math.min(0.1, Math.max(0, (now - tr.last) / 1000));
      tr.last = now;
      // (fixed steps of a sixtieth: the game's own step)
      while (tr.acc >= 1 / 60) {
        tr.acc -= 1 / 60;
        tr.time += 1 / 60;
        if (!tr.drag && sway) tr.at = inView(swayAt(tr.time, tr.base.x, Math.max(60, tr.t.parent.w)), tr.base.y);
        tr.t.step(1 / 60, tr.at.x, tr.at.y);
      }
      paint();
      tr.raf = requestAnimationFrame(frame);
    };
    trying.raf = requestAnimationFrame(frame);
    renderTryBar();
  }
  function stopTrying(redraw = true) {
    if (trying) cancelAnimationFrame(trying.raf);
    trying = null;
    viewHeld = false;
    makeStill();
    if (redraw) { renderTryBar(); paint(); }
  }
  function restartTry() {
    const was = !!trying;
    if (trying) cancelAnimationFrame(trying.raf);
    trying = null;
    viewHeld = false;
    makeStill();
    if (was) startTrying();
  }

  // ---------- the finger on the picture ----------
  /** Still: a point picked, or its length being dragged. Trying: what it hangs from moved. */
  let hold: { id: number; kind: 'length' | 'point' | 'none'; moved: boolean; sx: number; sy: number } | null = null;
  const fingerAt = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const q = fingerAt(e);
    canvas.setPointerCapture(e.pointerId);
    if (trying) {
      const w = toWorld(q.x, q.y);
      trying.drag = { id: e.pointerId, dx: trying.t.parent.x - w.x, dy: trying.t.parent.y - w.y };
      return;
    }
    if (!still) return;
    const j = setup(), pn = onCanvas(still.parent), cn = onCanvas(still.child);
    // a dot of what it hangs from (or its pivot), within a finger's reach: hang from it
    let best: string | null = null, bd = REACH;
    for (const name of ['', ...pointsOf(still.parent.obj.sprite).map((p) => p.name)]) {
      const at = pointAt(pn, name), d = Math.hypot(at.x - q.x, at.y - q.y);
      if (d < bd) { bd = d; best = name; }
    }
    const pv = pointAt(cn, '');
    const onChild = Math.hypot(pv.x - q.x, pv.y - q.y) < REACH + 6 || (q.x >= cn.x && q.x <= cn.x + cn.w && q.y >= cn.y && q.y <= cn.y + cn.h);
    if (best !== null && !(onChild && Math.hypot(pv.x - q.x, pv.y - q.y) < bd)) {
      hold = { id: e.pointerId, kind: 'point', moved: false, sx: q.x, sy: q.y };
      if (best !== j.point) { set('point', best); changed(); makeStill(); renderControls(); }
      paint();
      return;
    }
    viewHeld = true;
    hold = { id: e.pointerId, kind: onChild && j.kind !== 'spring' ? 'length' : 'none', moved: false, sx: q.x, sy: q.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const q = fingerAt(e);
    if (trying?.drag && trying.drag.id === e.pointerId) {
      const w = toWorld(q.x, q.y);
      trying.at = inView(w.x + trying.drag.dx, w.y + trying.drag.dy);
      return;
    }
    if (!hold || hold.id !== e.pointerId || hold.kind !== 'length' || !still) return;
    if (!hold.moved && Math.hypot(q.x - hold.sx, q.y - hold.sy) < 4) return;
    hold.moved = true;
    const a = still.anchor(), w = toWorld(q.x, q.y);
    set('length', Math.round(Math.min(JOINT_LIMITS.length, Math.hypot(w.x - a.x, w.y - a.y))));
    makeStill();
    syncLength();
    paint();
  });
  const up = (e: PointerEvent) => {
    if (trying?.drag && trying.drag.id === e.pointerId) {
      // (let go: it sways on from where it was put)
      trying.base = { ...trying.at };
      trying.time = 0;
      trying.drag = null;
      return;
    }
    if (!hold || hold.id !== e.pointerId) return;
    const was = hold;
    hold = null;
    viewHeld = false;
    if (was.kind === 'length' && was.moved) { changed(); renderControls(); }
    paint();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  // ---------- the controls ----------
  const tryBar = h('div', { class: 'pts-try jnt-try' });
  function renderTryBar() {
    mount(tryBar,
      h('button', { class: 'btn small' + (trying ? '' : ' primary'), disabled: !still?.joined, onclick: () => (trying ? stopTrying() : startTrying()) }, trying ? '■ Stop' : '▶ Try it'),
      still?.joined && h('label', { class: 'pts-check' }, h('input', { type: 'checkbox', checked: sway, onchange: (e: Event) => { sway = (e.target as HTMLInputElement).checked; if (trying) { trying.base = { ...trying.at }; trying.time = 0; } } }), '↔ It sways by itself'),
    );
  }
  const controls = h('div', { class: 'jnt-controls' });
  const lenRange = h('input', { type: 'range', min: 0, max: 400, step: 1, 'aria-label': 'Length (px)' }) as HTMLInputElement;
  const lenBox = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: JOINT_LIMITS.length, step: 1, 'aria-label': 'Length (px)' }) as HTMLInputElement;
  /** The length's slider and box, as it's set (the slider reaches past it). */
  function syncLength() {
    const j = setup(), L = shownLength(j, obj);
    lenRange.max = String(Math.max(400, Math.ceil((L * 1.5) / 50) * 50));
    if (document.activeElement !== lenRange) lenRange.value = String(L);
    if (document.activeElement !== lenBox) lenBox.value = j.length === null ? '' : String(L);
    lenBox.placeholder = `as placed (here ${L})`;
  }
  lenRange.addEventListener('input', () => { set('length', Number(lenRange.value) || 0); makeStill(); syncLength(); paint(); });
  lenRange.addEventListener('change', commit);
  lenBox.addEventListener('change', () => { set('length', lenBox.value.trim() === '' ? '' : Number(lenBox.value)); commit(); });

  /** A segmented row of chips: one of them on. */
  const seg = (label: string, chips: [string, string, string?][], now: string, pick: (v: string) => void) => h('div', { class: 'jnt-row' },
    h('span', { class: 'jnt-label' }, label),
    h('div', { class: 'pts-seg jnt-seg', role: 'group', 'aria-label': label },
      chips.map(([v, words, title]) => h('button', { class: v === now ? 'on' : '', title, onclick: () => { if (v !== now) pick(v); } }, words))));
  /** A slider 0..1 with its number beside it. */
  const slider = (label: string, key: string, value: number, hint: string) => {
    const out = h('span', { class: 'jnt-num' }, String(value));
    return h('div', { class: 'jnt-row' },
      h('span', { class: 'jnt-label' }, label),
      h('input', {
        type: 'range', min: 0, max: 1, step: 0.01, value, 'aria-label': label,
        oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = String(v); set(key, v); },
        onchange: commit,
      }),
      out,
      h('p', { class: 'pts-note jnt-hint' }, hint));
  };

  function renderControls() {
    const j = setup(), p = parentNow();
    const others = state.project.objects.filter((o) => o !== obj);
    const pts = p ? pointsOf(p.sprite) : [];
    syncLength();
    mount(controls,
      // what it hangs from
      h('div', { class: 'jnt-row' },
        h('span', { class: 'jnt-label' }, 'Hangs from'),
        others.length
          ? h('div', { class: 'jnt-chips jnt-nodes' }, others.map((o) => h('button', {
            class: 'pts-chip' + (p === o ? ' on' : ''), 'aria-pressed': String(p === o),
            onclick: () => { if (p === o) return; set('to', o.name); set('point', pointsOf(o.sprite)[0]?.name ?? ''); commit(); },
          }, nodeIcon(o), o.name)))
          : h('p', { class: 'pts-note' }, 'There’s no other node yet: make the one it hangs from (＋ New in the nodes).'),
        j.to.includes(',') && h('p', { class: 'pts-note' }, `It hangs from the nearest of ${j.to}: shown with ${p?.name ?? 'the first'}.`),
        p && hangingFrom(obj).includes(p) && h('p', { class: 'hint tiny bh-warn' }, `⚠️ ${p.name} hangs from ${obj.name} already: two can’t hang from each other (a loop) — the one joined second stays unjoined.`)),
      // at which point
      p && h('div', { class: 'jnt-row' },
        h('span', { class: 'jnt-label' }, `At ${p.name}’s`),
        h('div', { class: 'jnt-chips' },
          h('button', { class: 'pts-chip' + (!j.point ? ' on' : ''), style: { '--k': '#ffd34d' }, onclick: () => { set('point', ''); commit(); } }, h('span', { class: 'pts-cross' }, '✛'), 'pivot'),
          pts.map((pt, i) => h('button', {
            class: 'pts-chip' + (j.point === pt.name ? ' on' : ''), style: { '--k': POINT_COLOURS[i % POINT_COLOURS.length] },
            onclick: () => { set('point', pt.name); commit(); },
          }, h('span', { class: 'pts-dot' }), pt.name)),
          j.point && !pts.some((pt) => pt.name === j.point) && h('span', { class: 'pts-note' }, `(“${j.point}” isn’t one of its points: its pivot)`),
          h('button', { class: 'btn small', title: `${p.name}’s pivot and points`, onclick: () => openPointsEditor(p, () => { changed(); makeStill(); renderControls(); paint(); }) }, `📍 ${p.name}’s points…`))),
      // ⚡ quick starts
      p && h('div', { class: 'jnt-row' },
        h('span', { class: 'jnt-label' }, '⚡ Quick start'),
        h('div', { class: 'jnt-chips' }, JOINT_STARTS.map((q) => h('button', {
          class: 'pts-chip', title: q.what,
          onclick: () => { for (const [k, v] of Object.entries(q.settings)) set(k, v); commit(); toast(`${q.icon} ${q.name}: ${q.what}`); },
        }, `${q.icon} ${q.name}`)))),
      p && [
        seg('Joined by', (['rope', 'pin', 'spring'] as JointKind[]).map((k) => [k, KIND_WORDS[k][0], KIND_WORDS[k][1]]), j.kind, (v) => { set('kind', v); commit(); }),
        h('p', { class: 'pts-note jnt-hint' }, `${KIND_ICON[j.kind]} ${KIND_WORDS[j.kind][1]}.`),
        j.kind !== 'spring' && h('div', { class: 'jnt-row' },
          h('span', { class: 'jnt-label' }, 'Length (px)'),
          lenRange, lenBox,
          h('label', { class: 'pts-check' },
            h('input', { type: 'checkbox', checked: j.length === null, onchange: (e: Event) => { set('length', (e.target as HTMLInputElement).checked ? '' : shownLength(j, obj)); commit(); } }),
            '📏 As placed'),
          h('p', { class: 'pts-note jnt-hint' }, j.length === null ? 'As far as it is from the point when it’s joined (where you place it in the room).' : 'Or drag it on the picture.')),
        h('div', { class: 'jnt-row' },
          h('span', { class: 'jnt-label' }, 'Weight'),
          h('div', { class: 'pts-seg jnt-seg', role: 'group', 'aria-label': 'Weight' },
            h('button', { class: j.gravity !== null && j.gravity > 0 ? 'on' : '', onclick: () => { set('gravity', HANG); commit(); } }, '⬇ Hangs'),
            h('button', { class: j.gravity === null || j.gravity === 0 ? 'on' : '', onclick: () => { set('gravity', ''); commit(); } }, '— None'),
            h('button', { class: j.gravity !== null && j.gravity < 0 ? 'on' : '', onclick: () => { set('gravity', FLOAT); commit(); } }, '⬆ Floats')),
          h('input', {
            type: 'number', step: 0.05, min: -JOINT_LIMITS.gravity, max: JOINT_LIMITS.gravity, value: j.gravity === null ? '' : String(j.gravity), placeholder: 'its own', 'aria-label': 'Its gravity while it hangs', class: 'jnt-small',
            onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); set('gravity', v === '' ? '' : Number(v)); commit(); },
          }),
          h('p', { class: 'pts-note jnt-hint' }, j.gravity === null || j.gravity === 0 ? 'Nothing pulls it down: a trailer, a bobblehead (towed or sprung).' : j.gravity > 0 ? `Gravity ${j.gravity} while it hangs: it hangs down and swings.` : `Gravity ${j.gravity}: it floats up on its string.`)),
        seg('Its turn', TURN_CHIPS.map(([v, words]) => [v, words]), j.turn, (v) => { set('turn', v); commit(); }),
        j.kind === 'spring'
          ? [slider('Pull', 'stiffness', j.stiffness, '0.1 soft and wobbly, 0.5 firm.'), slider('Settles', 'damping', j.damping, 'How fast it stops wobbling.')]
          : slider('Slows by itself', 'friction', j.friction, '0 swings on and on; 0.02 settles; 0.12 a trailer on the ground.'),
        h('label', { class: 'pts-check jnt-row' },
          h('input', { type: 'checkbox', checked: j.dies, onchange: (e: Event) => { set('dies', (e.target as HTMLInputElement).checked); commit(); } }),
          `💥 Destroyed with ${p.name} (else it’s let go: it falls)`),
        seg('Joined', [['made', '✨ As it’s made'], ['message', '📨 On a message']], j.when, (v) => { set('when', v); commit(); }),
        j.when === 'message' && h('div', { class: 'jnt-row' },
          h('span', { class: 'jnt-label' }, 'Message'),
          h('input', { type: 'text', value: j.message, spellcheck: false, autocapitalize: 'off', autocorrect: 'off', onchange: (e: Event) => { set('message', (e.target as HTMLInputElement).value); commit(); } }),
          h('p', { class: 'pts-note jnt-hint' }, `📨 Send message “${j.message}” to it (a crane grabbing): it hangs from the nearest ${p.name} then.`)),
        h('div', { class: 'jnt-row' },
          h('span', { class: 'jnt-label' }, 'In the game'),
          h('div', { class: 'pts-seg jnt-seg', role: 'group', 'aria-label': 'Shown in the game' },
            h('button', { class: j.show === 'line' ? 'on' : '', onclick: () => { set('show', 'line'); commit(); } }, '〰 A line'),
            h('button', { class: j.show === 'none' ? 'on' : '', onclick: () => { set('show', 'none'); commit(); } }, 'Nothing')),
          j.show === 'line' && h('input', { type: 'color', value: j.lineColour, 'aria-label': 'Its colour', class: 'jnt-colour', oninput: (e: Event) => { set('lineColour', (e.target as HTMLInputElement).value); paint(); }, onchange: commit }),
          j.show === 'line' && h('input', { type: 'number', inputmode: 'decimal', min: 0.5, max: 40, step: 0.5, value: String(j.lineWidth), 'aria-label': 'Its width (px)', class: 'jnt-small', onchange: (e: Event) => { set('lineWidth', Number((e.target as HTMLInputElement).value) || LINE.width); commit(); } }),
          h('p', { class: 'pts-note jnt-hint' }, j.show === 'line' ? `Its rope, chain or string: a line from the point to it (${j.lineWidth} px)${j.kind === 'rope' ? ', sagging when it’s slack' : ''}.` : 'Nothing drawn: its art shows it (a tow bar). Here it’s dashed.')),
        h('div', { class: 'jnt-row' },
          h('span', { class: 'jnt-label' }, 'Let go on'),
          h('input', { type: 'text', value: j.letGo, placeholder: 'never', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', onchange: (e: Event) => { set('letGo', (e.target as HTMLInputElement).value); commit(); } }),
          h('p', { class: 'pts-note jnt-hint' }, j.letGo ? `📨 “${j.letGo}”: it lets go, keeping its speed.` : 'A message that lets it go (blank: never).')),
      ],
      use?.off && h('p', { class: 'hint tiny bh-warn' }, '⏸ It’s switched off (🧲 Behaviours): set, but not in the game. ', h('button', { class: 'btn small', onclick: () => { if (use) setOff(use, false); commit(); } }, 'Switch it on')),
      use && warnOf(use, obj) && h('p', { class: 'hint tiny bh-warn' }, `⚠️ ${warnOf(use, obj)}`),
      h('div', { class: 'pts-btns' },
        h('button', { class: 'btn small', onclick: putBack }, '↶ Back to how it was'),
        use && h('button', { class: 'btn small danger', onclick: () => { const i = usesOf(obj).indexOf(use!); if (i >= 0) removeBehaviour(obj, i); use = null; commit(); toast('No joint (↶ Undo brings it back)'); } }, '🗑 No joint'),
        h('button', { class: 'btn small primary', onclick: () => close() }, '✓ Done')),
      h('p', { class: 'hint tiny' }, `Kept as ${obj.name}’s 🧲 Hangs by a joint behaviour (⇄ Turn into events there hands you its events). Blocks: 🪢 Join me to … · code: self.joinTo('${p?.name ?? 'Crane'}', { kind: '${j.kind}', point: '${j.point}' }).`),
    );
    requestAnimationFrame(showPicked);
  }
  /** The node it hangs from, scrolled into view in its row of chips. */
  function showPicked() {
    const row = controls.querySelector<HTMLElement>('.jnt-nodes'), on = row?.querySelector<HTMLElement>('.pts-chip.on');
    if (row && on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  }
  /** ↶ As it was when the editor opened. */
  function putBack() {
    const i = usesOf(obj).findIndex((u) => u.id === 'joint');
    if (i >= 0) removeBehaviour(obj, i);
    use = null;
    if (before) {
      const was = JSON.parse(before) as BehaviourUse;
      use = addBehaviour(obj, 'joint');
      if (use) { use.settings = was.settings ?? {}; if (was.off) use.off = true; }
    }
    commit();
  }

  makeStill();
  renderTryBar();
  renderControls();
  const body = h('div', { class: 'pts jnt' },
    // (held sideways: the picture at the left, kept in view, the controls beside it)
    h('div', { class: 'jnt-left' }, h('div', { class: 'pts-stage' }, canvas, tip), tryBar),
    controls,
  );
  const resize = new ResizeObserver(() => paint());
  const close = sheet(`🪢 Joint · ${obj.name}`, body, { wide: true, onClose: () => { resize.disconnect(); if (trying) cancelAnimationFrame(trying.raf); trying = null; } });
  resize.observe(canvas);
  requestAnimationFrame(paint);
  return close;
}

/**
 * 🪢 The Node tab's card: what it hangs from (and how), what hangs from it, and the editor. `hooks.changed` after a
 * change.
 */
export function jointCard(obj: ObjectDef, hooks: { changed(): void }): HTMLElement {
  const use = jointUse(obj);
  const warn = use ? warnOf(use, obj) : null;
  const hangers = hangingFrom(obj);
  // (its own events may join it too: the 🪢 Join block, as the Turret on a hull's trailer does)
  const blocks = obj.events.filter((e) => !e.off).flatMap((e) => e.actions.filter((a) => a.block === 'joinTo' && !a.off).map((a) => ({ e, a })));
  return h('div', { class: 'card jnt-card' },
    h('div', { class: 'section-title' }, '🪢 Joint'),
    use
      ? h('p', { class: 'jnt-sum' }, use.off ? '⏸ (off) ' : '', summaryOf(use))
      : !blocks.length && h('p', { class: 'hint tiny' }, 'It hangs from nothing. Hang it from another node’s 📍 point by a 🪢 rope, a 📌 pin or a 🌀 spring: a wrecking ball, a lantern, a trailer, a balloon, a bobblehead.'),
    warn && h('p', { class: 'hint tiny bh-warn' }, `⚠️ ${warn}`),
    blocks.map(({ e, a }) => h('p', { class: 'hint tiny' }, `⚡ Its own events join it too: 🪢 Join me to ${String(a.args.object || '…')} at its ${String(a.args.point || 'pivot')} by a ${String(a.args.kind || 'rope')} (${eventTitle(e)}).`)),
    hangers.length > 0 && h('p', { class: 'hint tiny' }, `🪢 Hanging from it: ${hangers.map((o) => o.name).join(', ')}.`),
    h('div', { class: 'pts-btns' },
      h('button', { class: 'btn', onclick: () => openJointEditor(obj, hooks.changed) }, use ? '🪢 Edit joint…' : '🪢 Hang it from…'),
      use && h('button', {
        class: 'btn small danger',
        onclick: () => { const i = usesOf(obj).indexOf(use); if (i >= 0) removeBehaviour(obj, i); hooks.changed(); toast('No joint (↶ Undo brings it back)'); },
      }, '🗑 No joint')),
  );
}
