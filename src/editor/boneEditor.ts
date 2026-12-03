// editor/boneEditor.ts
// ------------------------------------------------------------
// 🦴 THE BONE EDITOR, STAGE 1: A MODEL'S BONES, SEEN AND NAMED (Phase 6; Joshua, 2026-12-03: full screen, "anything
// rigged should run off the same editor as a bone is a bone").
//   • The model alone on a turntable: one finger turns it, two pinch to zoom (a wheel on a computer).
//   • Its bones drawn over it, always on top: a line from each bone to its children, a dot where each starts.
//   • A tap picks a bone: a dot near the finger, else the bone that moves most of the skin under it. The skin it moves
//     is shown in orange (🎨 Weights), the model can be made see-through (👻).
//   • Every bone in a list, as a tree, with a search; the picked one shows its parent and children to step to.
//   • A person's roles are found by themselves (the Character Builder's reading of a skeleton): Hips, Left forearm…
//   • 🏷 A friendly name for any bone (Meshy's Bone_017 → "Jaw"), kept in the project in the book of its rig layout
//     (rigs.ts): every model with the same bones shares it. The model's file is never changed.
// It draws with the editor's one 3D drawer (LiveModels.drawView): the model is not uploaded to the graphics twice.
// ------------------------------------------------------------
import './boneEditor.css';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { h, toast } from '../ui';
import { changed, state } from './state';
import { modelKey, type LiveModels } from '../live3d';
import { findSkinnedMesh, readBindJoints } from '../vendor/ccbs/HumanRigView';
import { measureHuman } from '../vendor/ccbs/humanSkeleton';
import {
  boneLabel, boneTree, bonesMatching, rigBookFor, rigBookOf, rigSignature, rolesByBone, setBoneName, BONE_NAME_MOST,
  type RigBone,
} from '../rigs';
import type { ObjectDef } from '../types';

/** The turntable's background (the editor's dark panel), and the bones' colours. */
const BG = 0x11161d;
const BONE_LINE = 'rgba(127, 209, 255, 0.85)';
const BONE_DOT = '#e8f4ff';
const PICKED = '#ffb020';
/** A tap this near a bone's dot picks that bone (CSS pixels). */
const DOT_REACH = 16;
/** ...then a bone's line this near (CSS pixels). */
const LINE_REACH = 12;
/** A press that moves less than this, and lets go within TAP_MS, is a tap (CSS pixels, ms). */
const TAP_MOVE = 8, TAP_MS = 500;
/** The sharpest it draws (the editor's look stays light: GAME TUNING). */
const MOST_RATIO = 2;

/** One mesh of the copy on show: its own materials (cloned, so the model's are never touched) and their switches. */
interface Shown {
  mesh: THREE.Mesh;
  mats: THREE.Material[];
  /** The opacity each material had. */
  opacity: number[];
  /** Its picked bone's index in ITS skeleton (-1: none), and the weights' strength, shared by its materials. */
  uBone: { value: number };
  uShowW: { value: number };
}

let openNow: (() => void) | null = null;

/** 🦴 Open the bone editor on a node's 3D model. */
export async function openBoneEditor(obj: ObjectDef, studio: LiveModels) {
  const look = obj.sprite.model;
  if (!look || look.ccbs) { toast('Only a 3D model file has bones to show here.'); return; }
  openNow?.();
  let model: Awaited<ReturnType<LiveModels['modelOf']>>;
  try { model = await studio.modelOf(look); } catch (err) { toast(`The model didn’t load: ${(err as Error).message}`, 4000); return; }

  // ---------------------------------------------------------------- the copy on show
  const copy = cloneSkinned(model.root);
  copy.position.copy(model.offset);
  const pivot = new THREE.Group();
  pivot.add(copy);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x30343c, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 4, 3);
  scene.add(sun, pivot);
  pivot.updateMatrixWorld(true);
  // (a skinned mesh's box and sphere are worked out through its bones: the copy's bone matrices are filled first, or
  // its box is a point -- the worker ant came up 5 times too close -- and a tap's ray misses it)
  copy.traverse((o) => {
    const s = o as THREE.SkinnedMesh;
    if (!s.isSkinnedMesh) return;
    s.skeleton.update();
    s.computeBoundingBox();
    s.computeBoundingSphere();
  });

  const main = findSkinnedMesh(copy);
  if (!main) {
    toast(`${look.name} has no skeleton: its bones are made in a 3D program such as Blender.`, 4500);
    return;
  }
  // Every bone of its skeletons, its main skeleton's first and in its order (the order its layout is read in).
  const bones: THREE.Bone[] = [...main.skeleton.bones];
  copy.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) for (const b of s.skeleton.bones) if (!bones.includes(b)) bones.push(b); });
  const layout: RigBone[] = bones.map((b) => ({ name: b.name || '(no name)', parent: b.parent ? bones.indexOf(b.parent as THREE.Bone) : -1 }));
  const sig = rigSignature(layout);
  let roles = new Map<number, string>();
  if (model.human) {
    try { roles = rolesByBone(measureHuman(readBindJoints(copy)).joints); } catch { /* not read as a person after all */ }
  }
  const bookNow = () => rigBookOf(state.project, sig);
  const sameModel = state.project.objects.filter((o) => o.sprite.model && !o.sprite.model.ccbs && modelKey(o.sprite.model) === modelKey(look)).length;

  // Its meshes, each with materials of its own: see-through, and the skin the picked bone moves in orange.
  const shown: Shown[] = [];
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    const uBone = { value: -1 }, uShowW = { value: 1 };
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
      const c = m.clone();
      c.onBeforeCompile = (shader) => {
        shader.uniforms.uBone = uBone;
        shader.uniforms.uShowW = uShowW;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uBone;\nvarying float vBoneW;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoneW = 0.0;\n#ifdef USE_SKINNING\nvBoneW = dot(vec4(equal(skinIndex, vec4(uBone))), skinWeight);\n#endif');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vBoneW;\nuniform float uShowW;')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.42, 0.08), clamp(vBoneW, 0.0, 1.0) * 0.85 * uShowW);');
      };
      c.customProgramCacheKey = () => 'pf-bone-weights';
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
    shown.push({ mesh, mats, opacity: mats.map((m) => m.opacity), uBone, uShowW });
  });

  // ---------------------------------------------------------------- the camera: a turntable round its middle
  const box = new THREE.Box3().setFromObject(pivot);
  const size = box.getSize(new THREE.Vector3());
  const tall = Math.max(1e-6, size.y, size.x, size.z);
  const target = box.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(35, 1, tall / 500, tall * 50);
  let yaw = 0.5, pitch = 0.12, dist = 0, aspect = 1;
  // (framed so each corner of its box is in view as it is turned now, with a little room: Mary upright and the long
  // worker ant sideways both fill it; the sphere round it left Mary small, or cut off once tightened)
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z));
  const fitDist = () => {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * aspect;
    const f = new THREE.Vector3(-Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
    const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, f);
    let d = 0;
    for (const c of corners) {
      const v = c.clone().sub(target), depth = v.dot(f);
      d = Math.max(d, Math.abs(v.dot(right)) / tanH - depth, Math.abs(v.dot(up)) / tanV - depth);
    }
    return d * 1.1;
  };
  const placeCamera = () => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.set(target.x + dist * Math.cos(pitch) * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(pitch) * Math.cos(yaw));
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  };

  // ---------------------------------------------------------------- the page
  let picked = -1, search = '', seeThrough = false, showWeights = true;
  const canvas = h('canvas', { class: 'be-canvas' }) as HTMLCanvasElement;
  const g = canvas.getContext('2d')!;
  const view = h('div', { class: 'be-view' }, canvas, h('div', { class: 'be-hint' }, 'Drag to turn · pinch to zoom · tap to pick a bone'));
  const summary = h('div', { class: 'hint tiny be-summary' });
  const pickedCard = h('div', { class: 'be-picked' });
  const list = h('div', { class: 'be-list', role: 'listbox' });
  const chip = (label: string, on: () => boolean, flip: () => void) => {
    const b = h('button', { class: 'btn small be-chip', onclick: () => { flip(); b.classList.toggle('on', on()); } }, label);
    b.classList.toggle('on', on());
    return b;
  };
  const panel = h('div', { class: 'be-panel' },
    summary,
    h('div', { class: 'be-chips' },
      chip('🎨 Weights', () => showWeights, () => { showWeights = !showWeights; for (const s of shown) s.uShowW.value = showWeights ? 1 : 0; draw(); }),
      chip('👻 See-through', () => seeThrough, () => { seeThrough = !seeThrough; setSeeThrough(); draw(); }),
      h('button', { class: 'btn small be-chip', onclick: () => { yaw = 0.5; pitch = 0.12; dist = fitDist(); draw(); } }, '⟲ View'),
    ),
    pickedCard,
    h('input', { class: 'be-search', type: 'search', placeholder: 'Find a bone…', 'data-role': 'bone-search', oninput: (e: Event) => { search = (e.target as HTMLInputElement).value; fillList(); } }),
    list,
  );
  const close = () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    window.removeEventListener('keydown', onKey);
    root.remove();
    for (const s of shown) for (const m of s.mats) m.dispose();
    copy.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.dispose(); });
    if (openNow === close) openNow = null;
  };
  const root = h('div', { class: 'bone-editor', 'data-role': 'bone-editor' },
    h('div', { class: 'be-bar' },
      h('b', null, `🦴 Bones · ${look.name}`),
      h('span', { class: 'be-spacer' }),
      h('button', { class: 'btn small', 'data-role': 'bone-editor-close', onclick: close }, 'Done ✕'),
    ),
    h('div', { class: 'be-body' }, view, panel),
  );
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) close(); };
  window.addEventListener('keydown', onKey);
  document.body.append(root);
  openNow = close;

  const setSeeThrough = () => {
    for (const s of shown) s.mats.forEach((m, i) => {
      const was = m.transparent;
      m.transparent = seeThrough || s.opacity[i] < 1;
      m.opacity = seeThrough ? Math.min(0.35, s.opacity[i]) : s.opacity[i];
      m.depthWrite = !seeThrough;
      if (was !== m.transparent) m.needsUpdate = true;
    });
  };

  // ---------------------------------------------------------------- the panel
  const label = (i: number) => boneLabel(bookNow(), layout[i].name);
  const kidsOf = (i: number) => layout.map((b, k) => (b.parent === i ? k : -1)).filter((k) => k >= 0);
  const step = (i: number) => h('button', { class: 'btn small be-chip', onclick: () => pick(i, true) }, label(i));
  const fillSummary = () => {
    const book = bookNow();
    const named = book?.names ? Object.keys(book.names).length : 0;
    summary.textContent = `${layout.length} bones${roles.size ? ' · reads as a person' : ''}${named ? ` · ${named} named` : ''} · its names are shared by every model rigged the same way${sameModel > 1 ? ` (${sameModel} nodes use this model)` : ''}`;
  };
  const fillPicked = () => {
    pickedCard.replaceChildren();
    if (picked < 0) { pickedCard.append(h('p', { class: 'hint tiny' }, 'Tap the model, or a bone in the list.')); return; }
    const b = layout[picked];
    const role = roles.get(picked);
    const name = h('input', {
      class: 'be-name', type: 'text', maxLength: BONE_NAME_MOST, placeholder: 'Friendly name (blank: its own)', value: bookNow()?.names?.[b.name] ?? '', 'data-role': 'bone-name',
      onchange: (e: Event) => {
        const book = rigBookFor(state.project, sig, look.name, layout.length);
        const shownAs = setBoneName(book, b.name, (e.target as HTMLInputElement).value);
        (e.target as HTMLInputElement).value = book.names?.[b.name] ?? '';
        changed('inspector');
        toast(`🏷 ${b.name} → ${shownAs}`);
        fillSummary(); fillPicked(); fillList(); draw();
      },
    });
    const kids = kidsOf(picked);
    pickedCard.append(...[
      h('div', { class: 'be-picked-head' }, h('b', null, label(picked)), role ? h('span', { class: 'be-role' }, role) : null),
      h('div', { class: 'hint tiny' }, `In the file: ${b.name}`),
      h('label', { class: 'be-row' }, h('span', { class: 'hint tiny' }, '🏷 Name'), name),
      h('div', { class: 'be-row' }, h('span', { class: 'hint tiny' }, 'Parent'), b.parent >= 0 ? step(b.parent) : h('span', { class: 'hint tiny' }, '— (the top)')),
      kids.length ? h('div', { class: 'be-row be-kids' }, h('span', { class: 'hint tiny' }, kids.length === 1 ? 'Child' : 'Children'), ...kids.map(step)) : null,
    ].filter((x): x is NonNullable<typeof x> => !!x));
  };
  const rows = new Map<number, HTMLElement>();
  const fillList = () => {
    const match = bonesMatching(layout, bookNow(), roles, search);
    rows.clear();
    list.replaceChildren(...boneTree(layout).filter((t) => match.has(t.index)).map((t) => {
      const i = t.index, own = layout[i].name, lab = label(i), role = roles.get(i);
      const row = h('button', { class: 'be-item' + (i === picked ? ' on' : ''), style: { paddingLeft: `${8 + Math.min(t.depth, 12) * 10}px` }, 'data-bone': own, onclick: () => pick(i, false) },
        h('span', null, lab), lab !== own ? h('span', { class: 'be-own' }, own) : null, role ? h('span', { class: 'be-role' }, role) : null);
      rows.set(i, row);
      return row;
    }));
    if (!list.childElementCount) list.append(h('p', { class: 'hint tiny' }, 'No bone has that name.'));
  };
  const pick = (i: number, scroll: boolean) => {
    picked = i;
    for (const s of shown) {
      const sk = (s.mesh as THREE.SkinnedMesh).skeleton;
      s.uBone.value = i >= 0 && sk ? sk.bones.indexOf(bones[i]) : -1;
    }
    for (const [k, row] of rows) row.classList.toggle('on', k === i);
    // (picked on the model or by a parent or child: the panel goes back to the top, where the picked bone's card is)
    if (scroll) panel.scrollTo({ top: 0 });
    fillPicked();
    draw();
  };

  // ---------------------------------------------------------------- drawing
  const ratio = () => Math.min(MOST_RATIO, window.devicePixelRatio || 1);
  const at = new THREE.Vector3();
  /** Each bone's place on the canvas (CSS pixels) this frame, and whether it is in front of the camera. */
  const screen: { x: number; y: number; front: boolean }[] = bones.map(() => ({ x: 0, y: 0, front: false }));
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  const render = () => {
    raf = 0;
    if (!root.isConnected) return;
    const r = ratio(), w = canvas.width, hgt = canvas.height;
    placeCamera();
    const out = studio.drawView(scene, camera, w, hgt, BG);
    g.clearRect(0, 0, w, hgt);
    g.drawImage(studio.canvas, 0, 0, out.w, out.h, 0, 0, w, hgt);
    // the bones, over it
    const cw = w / r, ch = hgt / r;
    bones.forEach((b, i) => {
      b.getWorldPosition(at).project(camera);
      screen[i].x = (at.x * 0.5 + 0.5) * cw;
      screen[i].y = (-at.y * 0.5 + 0.5) * ch;
      screen[i].front = at.z < 1;
    });
    g.save();
    g.scale(r, r);
    g.lineCap = 'round';
    g.lineWidth = 2;
    g.strokeStyle = BONE_LINE;
    g.beginPath();
    layout.forEach((b, i) => {
      if (b.parent < 0 || !screen[i].front || !screen[b.parent].front) return;
      g.moveTo(screen[b.parent].x, screen[b.parent].y);
      g.lineTo(screen[i].x, screen[i].y);
    });
    g.stroke();
    g.fillStyle = BONE_DOT;
    for (const s of screen) if (s.front) { g.beginPath(); g.arc(s.x, s.y, 2.6, 0, Math.PI * 2); g.fill(); }
    if (picked >= 0 && screen[picked].front) {
      const p = screen[picked];
      g.strokeStyle = PICKED;
      g.lineWidth = 3.5;
      g.beginPath();
      for (const k of kidsOf(picked)) if (screen[k].front) { g.moveTo(p.x, p.y); g.lineTo(screen[k].x, screen[k].y); }
      g.stroke();
      g.fillStyle = PICKED;
      g.beginPath(); g.arc(p.x, p.y, 6, 0, Math.PI * 2); g.fill();
      // its name beside it
      const text = label(picked);
      g.font = '600 13px system-ui, sans-serif';
      const tw = g.measureText(text).width;
      const lx = Math.min(cw - tw - 14, p.x + 12), ly = Math.max(18, p.y - 10);
      g.fillStyle = 'rgba(10, 14, 20, 0.78)';
      g.fillRect(lx - 5, ly - 14, tw + 10, 20);
      g.fillStyle = PICKED;
      g.fillText(text, lx, ly);
    }
    g.restore();
  };
  const resize = new ResizeObserver(() => {
    const r = ratio(), w = Math.max(1, view.clientWidth), hgt = Math.max(1, view.clientHeight);
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(hgt * r);
    const first = aspect === 1 && dist === 0;
    aspect = w / hgt;
    if (first) dist = fitDist();
    draw();
  });
  resize.observe(view);

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster();
  const weights = new Map<number, number>();
  const pickAt = (x: number, y: number) => {
    // a dot near the finger first (a bone inside the body is still picked), the nearest
    let best = -1, bestD = DOT_REACH;
    screen.forEach((s, i) => { if (!s.front) return; const d = Math.hypot(s.x - x, s.y - y); if (d < bestD) { bestD = d; best = i; } });
    if (best >= 0) { pick(best, true); return; }
    // then a line near it: a bone runs from where it starts to where its child starts (a thin leg is hard to hit)
    bestD = LINE_REACH;
    layout.forEach((bone, i) => {
      const p = bone.parent;
      if (p < 0 || !screen[i].front || !screen[p].front) return;
      const ax = screen[p].x, ay = screen[p].y, dx = screen[i].x - ax, dy = screen[i].y - ay;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy), 0, 1);
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < bestD) { bestD = d; best = p; }
    });
    if (best >= 0) { pick(best, true); return; }
    // else the bone that moves most of the skin under it
    ray.setFromCamera(new THREE.Vector2((x / view.clientWidth) * 2 - 1, -(y / view.clientHeight) * 2 + 1), camera);
    const hit = ray.intersectObjects(shown.map((s) => s.mesh), false).find((i) => (i.object as THREE.SkinnedMesh).isSkinnedMesh && i.face);
    if (!hit || !hit.face) { pick(-1, false); return; }
    const mesh = hit.object as THREE.SkinnedMesh;
    const si = mesh.geometry.getAttribute('skinIndex'), sw = mesh.geometry.getAttribute('skinWeight');
    if (!si || !sw) return;
    const bc = (hit as unknown as { barycoord?: THREE.Vector3 }).barycoord;
    const corner = [hit.face.a, hit.face.b, hit.face.c], share = bc ? [bc.x, bc.y, bc.z] : [1 / 3, 1 / 3, 1 / 3];
    weights.clear();
    corner.forEach((v, c) => { for (let k = 0; k < 4; k++) { const b = si.getComponent(v, k), wgt = sw.getComponent(v, k) * share[c]; if (wgt > 0) weights.set(b, (weights.get(b) ?? 0) + wgt); } });
    let top = -1, topW = 0;
    for (const [b, wgt] of weights) if (wgt > topW) { topW = wgt; top = b; }
    const bone = top >= 0 ? mesh.skeleton.bones[top] : undefined;
    pick(bone ? bones.indexOf(bone) : -1, true);
  };

  // ---------------------------------------------------------------- turning and zooming
  const fingers = new Map<number, { x: number; y: number }>();
  let downAt = 0, moved = 0, pinchFrom = 0, pinchDist = 0;
  const local = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, local(e));
    if (fingers.size === 1) { downAt = performance.now(); moved = 0; }
    if (fingers.size === 2) { pinchFrom = spread(); pinchDist = dist; moved = TAP_MOVE; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = local(e);
    fingers.set(e.pointerId, now);
    if (fingers.size === 1) {
      const dx = now.x - was.x, dy = now.y - was.y;
      moved += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * 0.009;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.007, -1.35, 1.35);
      draw();
    } else if (fingers.size === 2 && pinchFrom > 0) {
      dist = THREE.MathUtils.clamp(pinchDist * (pinchFrom / Math.max(1, spread())), tall * 0.15, tall * 12);
      draw();
    }
  });
  const lift = (e: PointerEvent) => {
    const was = fingers.get(e.pointerId);
    if (was && fingers.size === 1 && moved < TAP_MOVE && performance.now() - downAt < TAP_MS) pickAt(was.x, was.y);
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinchFrom = 0;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); pinchFrom = 0; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); dist = THREE.MathUtils.clamp(dist * Math.exp(e.deltaY * 0.0012), tall * 0.15, tall * 12); draw(); }, { passive: false });

  fillSummary();
  fillPicked();
  fillList();
}
