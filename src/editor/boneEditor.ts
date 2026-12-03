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
import { setBoneEditorNow, type BoneEditorNow } from './boneEditorNow';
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
import type { BoneGroup, BoneKey, ObjectDef, RigBook } from '../types';
import type { HumanJoints } from '../vendor/ccbs/humanRig';
import {
  applyPose, clampTurns, fromThreeClip, mirrorTurns, restOf, sampleTurns, spreadChain, turnQuaternion, type Turn,
} from '../anim/boneClip';
import {
  addPoint, defaultHips, findPairs, movePoint, newGroupId, personGroups, removePoint, renamePoint, setLimit, toggleBone,
} from '../anim/rigParts';
import { mountAnimator, type AnimatorHooks } from './animatorPanel';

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
  let joints: HumanJoints | null = null;
  if (model.human) {
    try { joints = measureHuman(readBindJoints(copy)).joints; roles = rolesByBone(joints); } catch { /* not read as a person after all */ }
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
  // 🗂 Its tabs (Joshua, 2026-12-03: one editor for every rigged model, "a bone is a bone"): BONES (seen and named),
  // PARTS (groups, pairs, limits, points), ANIMATE (poses and clips), PEOPLE (the Character Builder's Pose Builder, for a
  // model that reads as a person).
  type Tab = 'bones' | 'parts' | 'animate' | 'people';
  let tab: Tab = 'bones';
  const bodies: Record<Tab, HTMLElement> = {
    bones: h('div', { class: 'be-tab-body' },
      pickedCard,
      h('input', { class: 'be-search', type: 'search', placeholder: 'Find a bone…', 'data-role': 'bone-search', oninput: (e: Event) => { search = (e.target as HTMLInputElement).value; fillList(); } }),
      list),
    parts: h('div', { class: 'be-tab-body' }),
    animate: h('div', { class: 'be-tab-body' }),
    people: h('div', { class: 'be-tab-body' }),
  };
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  const tabRow = h('div', { class: 'be-tabs' }, ...(([['bones', '🦴 Bones'], ['parts', '🧩 Parts'], ['animate', '🎬 Animate'], ['people', '🧍 People']] as [Tab, string][])
    .filter(([t]) => t !== 'people' || !!joints)
    .map(([t, label]) => { const b = h('button', { class: 'btn small be-chip', 'data-role': `bone-tab-${t}`, onclick: () => openTab(t) }, label); tabButtons.set(t, b); return b; })));
  const panel = h('div', { class: 'be-panel' },
    summary,
    h('div', { class: 'be-chips' },
      chip('🎨 Weights', () => showWeights, () => { showWeights = !showWeights; for (const s of shown) s.uShowW.value = showWeights ? 1 : 0; draw(); }),
      chip('👻 See-through', () => seeThrough, () => { seeThrough = !seeThrough; setSeeThrough(); draw(); }),
      h('button', { class: 'btn small be-chip', onclick: () => { yaw = 0.5; pitch = 0.12; dist = fitDist(); draw(); } }, '⟲ View'),
    ),
    tabRow,
    bodies.bones, bodies.parts, bodies.animate, bodies.people,
  );
  const close = (force = false) => {
    // (a clip being made, not saved: asked first)
    if (!force && animator?.unsaved() && !confirm('Leave this clip without saving it?')) return;
    animator?.dispose();
    people?.dispose();
    cancelAnimationFrame(raf);
    resize.disconnect();
    window.removeEventListener('keydown', onKey);
    root.remove();
    for (const s of shown) for (const m of s.mats) m.dispose();
    copy.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.dispose(); });
    if (openNow === close) openNow = null;
    setBoneEditorNow(null, me);
  };
  const root = h('div', { class: 'bone-editor', 'data-role': 'bone-editor' },
    h('div', { class: 'be-bar' },
      h('b', null, `🦴 Bones · ${look.name}`),
      h('span', { class: 'be-spacer' }),
      h('button', { class: 'btn small', 'data-role': 'bone-editor-close', onclick: () => close() }, 'Done ✕'),
    ),
    h('div', { class: 'be-body' }, view, panel),
  );
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) close(); };
  // (filled in once everything it reaches is made, below)
  let me: BoneEditorNow | null = null;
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
    // (🧩 a group being filled: a tap adds the bone, or takes it out; ↔ a pair being made: the second bone)
    if (i >= 0 && tab === 'parts' && filling) {
      const book = bookFor(), g = book.groups?.find((x) => x.id === filling);
      if (g) putBook({ ...book, groups: book.groups!.map((x) => (x.id === g.id ? toggleBone(g, layout[i].name, layout) : x)) });
    } else if (i >= 0 && tab === 'parts' && pairFrom >= 0 && pairFrom !== i) {
      const a = pairFrom, b = i, book = bookFor();
      const ax = bones[a].getWorldPosition(new THREE.Vector3()).x, bx = bones[b].getWorldPosition(new THREE.Vector3()).x;
      const pair: [string, string] = ax >= bx ? [layout[a].name, layout[b].name] : [layout[b].name, layout[a].name];
      const keep = (book.pairs ?? []).filter((q) => !q.includes(pair[0]) && !q.includes(pair[1]));
      pairFrom = -1;
      putBook({ ...book, pairs: [...keep, pair] });
      toast(`↔ ${label(a)} and ${label(b)} are a pair`);
    }
    if (tab === 'animate' && i >= 0) targetGroup = null;
    picked = i;
    for (const s of shown) {
      const sk = (s.mesh as THREE.SkinnedMesh).skeleton;
      s.uBone.value = i >= 0 && sk ? sk.bones.indexOf(bones[i]) : -1;
    }
    for (const [k, row] of rows) row.classList.toggle('on', k === i);
    // (picked on the model or by a parent or child: the panel goes back to the top, where the picked bone's card is)
    if (scroll) panel.scrollTo({ top: 0 });
    fillPicked();
    if (tab === 'parts') fillParts();
    if (tab === 'animate') { fillTargets(); animator?.refresh(); }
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
    drawPoints();
    if (tab === 'animate' && !animPlaying) drawRings();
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
    if (fingers.size === 1) { downAt = performance.now(); moved = 0; ringDrag = animPlaying ? null : ringAt(local(e)); }
    else ringDrag = null;
    if (fingers.size === 2) { pinchFrom = spread(); pinchDist = dist; moved = TAP_MOVE; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = local(e);
    fingers.set(e.pointerId, now);
    if (fingers.size === 1 && ringDrag) {
      moved += Math.abs(now.x - was.x) + Math.abs(now.y - was.y);
      dragRing(was, now);
    } else if (fingers.size === 1) {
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
    ringDrag = null;
    if (fingers.size < 2) pinchFrom = 0;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); pinchFrom = 0; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); dist = THREE.MathUtils.clamp(dist * Math.exp(e.deltaY * 0.0012), tall * 0.15, tall * 12); draw(); }, { passive: false });

  // ---------------------------------------------------------------- its book: kept in the project
  /** Its book, made when it has none yet. */
  const bookFor = (): RigBook => rigBookFor(state.project, sig, look.name, layout.length);
  /** Put a changed copy of its book in the project, and show it. */
  const putBook = (next: RigBook) => {
    const list = (state.project.rigs ??= []);
    const at = list.findIndex((r) => r.sig === sig);
    if (at >= 0) list[at] = next; else list.push(next);
    changed('inspector');
    fillSummary();
    if (tab === 'parts') fillParts();
    if (tab === 'animate') { fillTargets(); animator?.refresh(); }
    draw();
  };

  // ---------------------------------------------------------------- posing the copy
  const byName = new Map<string, THREE.Bone>();
  for (const b of bones) if (!byName.has(b.name)) byName.set(b.name, b);
  const rest = restOf(bones);
  /** The model root's own units a model height is (the hips' moves are in shares of it). */
  const rootHeight = () => model.height / Math.max(1e-9, copy.getWorldScale(new THREE.Vector3()).y);
  const hipsBone = () => bookNow()?.hips ?? defaultHips(layout, joints ?? undefined);
  let showing: { turns: Map<string, Turn>; hips?: [number, number, number] } = { turns: new Map() };
  /** Put a pose on the copy (and on show). */
  const showPose = (turns: ReadonlyMap<string, Turn>, hips?: [number, number, number]) => {
    showing = { turns: new Map(turns), hips };
    const q = new Map<string, THREE.Quaternion>();
    for (const [b, t] of turns) q.set(b, turnQuaternion(t));
    applyPose(byName, rest, q, hips ? { hips: { bone: hipsBone(), offset: hips, height: rootHeight(), model: copy } } : undefined);
    copy.updateMatrixWorld(true);
    draw();
  };

  // ---------------------------------------------------------------- 🧩 PARTS: groups, pairs, limits, points
  let filling: string | null = null, pairFrom = -1, pointSel: string | null = null, wiggling = 0;
  const section = (title: string, ...kids: (HTMLElement | null | false)[]) => h('div', { class: 'be-sec' }, h('div', { class: 'be-sec-title' }, title), ...kids.filter((k): k is HTMLElement => !!k));
  const fillParts = () => {
    const book = bookNow();
    const groups = book?.groups ?? [], pairs = book?.pairs ?? [], points = book?.points ?? [];
    const pickedName = picked >= 0 ? layout[picked].name : null;
    const limit = pickedName ? book?.limits?.[pickedName] : undefined;
    const sel = groups.find((g) => g.id === filling) ?? null;
    const groupRow = (g: BoneGroup) => h('button', { class: 'btn small be-chip' + (g.id === filling ? ' on' : ''), 'data-role': `bone-group-${g.id}`, onclick: () => { filling = filling === g.id ? null : g.id; pairFrom = -1; fillParts(); draw(); } }, `${g.chain ? '🪢 ' : ''}${g.name} · ${g.bones.length}`);
    const nameIn = h('input', { type: 'text', class: 'be-name', placeholder: 'New group name (Tail, Jaw, Leg 1…)', 'data-role': 'bone-group-name', maxLength: 40 }) as HTMLInputElement;
    const limitRow = (axis: 'x' | 'y' | 'z') => {
      const r = limit?.[axis];
      const lo = h('input', { type: 'number', class: 'be-num', value: r ? String(r[0]) : '', placeholder: '−', 'data-role': `bone-limit-${axis}-min`, onchange: () => setAxis() }) as HTMLInputElement;
      const hi = h('input', { type: 'number', class: 'be-num', value: r ? String(r[1]) : '', placeholder: '+', 'data-role': `bone-limit-${axis}-max`, onchange: () => setAxis() }) as HTMLInputElement;
      const setAxis = () => {
        if (!pickedName) return;
        const a = lo.value.trim(), b = hi.value.trim();
        putBook(setLimit(bookFor(), pickedName, axis, a === '' && b === '' ? null : [Number(a || -180), Number(b || 180)]));
      };
      return h('div', { class: 'be-row' }, h('span', { class: 'hint tiny be-axis' }, axis.toUpperCase()), lo, h('span', { class: 'hint tiny' }, 'to'), hi, h('span', { class: 'hint tiny' }, r ? '°' : 'free'));
    };
    const pt = points.find((x) => x.name === pointSel) ?? null;
    const ptBone = pt ? byName.get(pt.bone) : undefined;
    const unit = ptBone ? tall / Math.max(1e-9, ptBone.getWorldScale(new THREE.Vector3()).x) : 1;
    bodies.parts.replaceChildren(
      h('p', { class: 'hint tiny' }, picked >= 0 ? `Picked: ${label(picked)}` : 'Tap the model or a bone in the Bones list to pick one.'),
      section('🧩 Groups (posed as one)',
        h('div', { class: 'be-chips' }, ...groups.map(groupRow)),
        sel ? h('p', { class: 'hint tiny' }, `✋ Tap bones on the model to add them to ${sel.name}, or to take them out. ${sel.chain ? '🪢 A chain: a turn is shared along its bones, so it curls.' : 'Every bone in it takes the whole turn.'}`) : null,
        sel ? h('div', { class: 'be-chips' },
          h('button', { class: 'btn small be-chip' + (sel.chain ? ' on' : ''), 'data-role': 'bone-group-chain', onclick: () => putBook({ ...bookFor(), groups: groups.map((g) => (g.id === sel.id ? { ...g, chain: !g.chain || undefined } : g)) }) }, '🪢 Chain'),
          h('button', { class: 'btn small be-chip', 'data-role': 'bone-group-done', onclick: () => { filling = null; fillParts(); } }, '✓ Done'),
          h('button', { class: 'btn small be-chip danger', 'data-role': 'bone-group-remove', onclick: () => { filling = null; putBook({ ...bookFor(), groups: groups.filter((g) => g.id !== sel.id) }); } }, '✕ Remove'),
        ) : null,
        h('div', { class: 'be-row' }, nameIn, h('button', { class: 'btn small be-chip', 'data-role': 'bone-group-add', onclick: () => {
          const name = nameIn.value.trim().slice(0, 40);
          if (!name) { toast('Give the group a name first'); return; }
          const g: BoneGroup = { id: newGroupId(groups, name), name, bones: picked >= 0 ? [layout[picked].name] : [] };
          filling = g.id;
          putBook({ ...bookFor(), groups: [...groups, g] });
        } }, '+ Group')),
        joints ? h('button', { class: 'btn small be-chip', 'data-role': 'bone-groups-person', onclick: () => {
          const ready = personGroups(layout, joints!, bones.map((b) => b.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number]));
          const have = new Set(groups.map((g) => g.id));
          const added = ready.filter((g) => !have.has(g.id));
          putBook({ ...bookFor(), groups: [...groups, ...added] });
          toast(added.length ? `🧩 ${added.length} groups for a person added` : 'They’re all here already');
        } }, '🧍 Add a person’s groups') : null,
      ),
      section('↔ Left and right pairs',
        h('p', { class: 'hint tiny' }, `${pairs.length} pair${pairs.length === 1 ? '' : 's'} · used by ⇋ Mirror in Animate`),
        h('div', { class: 'be-chips' },
          h('button', { class: 'btn small be-chip', 'data-role': 'bone-pairs-find', onclick: () => {
            const found = findPairs(layout, bones.map((b) => b.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number]));
            putBook({ ...bookFor(), pairs: found });
            toast(`↔ ${found.length} pairs found`);
          } }, '🔎 Find pairs'),
          picked >= 0 ? h('button', { class: 'btn small be-chip' + (pairFrom >= 0 ? ' on' : ''), 'data-role': 'bone-pair-with', onclick: () => { pairFrom = pairFrom >= 0 ? -1 : picked; filling = null; fillParts(); } }, pairFrom >= 0 ? `Tap its other side… (${label(pairFrom)})` : `Pair ${label(picked)} with…`) : null,
        ),
        h('div', { class: 'be-pairs' }, ...pairs.slice(0, 60).map(([a, b]) => h('div', { class: 'be-row' },
          h('span', { class: 'hint tiny' }, `${boneLabel(book, a)} ↔ ${boneLabel(book, b)}`),
          h('button', { class: 'btn small be-chip', 'data-role': 'bone-pair-remove', onclick: () => putBook({ ...bookFor(), pairs: pairs.filter((q) => q[0] !== a || q[1] !== b) }) }, '✕')))),
      ),
      section('🚧 Limits (degrees from its rest)',
        pickedName ? h('div', null, limitRow('x'), limitRow('y'), limitRow('z'),
          h('button', { class: 'btn small be-chip', 'data-role': 'bone-limit-wiggle', onclick: () => wiggle(pickedName) }, '〰 Wiggle it through them')) : h('p', { class: 'hint tiny' }, 'Pick a bone to set how far it turns.'),
      ),
      section('📍 Points on bones',
        h('div', { class: 'be-chips' }, ...points.map((x) => h('button', { class: 'btn small be-chip' + (x.name === pointSel ? ' on' : ''), 'data-role': 'bone-point', onclick: () => { pointSel = pointSel === x.name ? null : x.name; fillParts(); draw(); } }, `📍 ${x.name}`))),
        pickedName ? h('button', { class: 'btn small be-chip', 'data-role': 'bone-point-add', onclick: () => {
          const next = addPoint(bookFor(), roles.get(picked)?.includes('hand') ? 'Hand' : 'Point', pickedName);
          pointSel = next.points?.at(-1)?.name ?? null;
          putBook(next);
        } }, `+ Point on ${label(picked)}`) : null,
        pt ? h('div', null,
          h('label', { class: 'be-row' }, h('span', { class: 'hint tiny' }, 'Name'), h('input', { type: 'text', class: 'be-name', value: pt.name, 'data-role': 'bone-point-name', maxLength: 30, onchange: (e: Event) => { const next = renamePoint(bookFor(), pt.name, (e.target as HTMLInputElement).value); pointSel = next.points?.find((x) => !points.some((o) => o.name === x.name))?.name ?? pointSel; putBook(next); } })),
          h('p', { class: 'hint tiny' }, `On ${boneLabel(book, pt.bone)}. Moved from where the bone starts, in its own directions, % of the model's height:`),
          ...([0, 1, 2] as const).map((k) => {
            const out = h('span', { class: 'hint tiny be-val' }, `${Math.round((pt.at[k] / unit) * 100)}%`);
            return h('label', { class: 'be-row' }, h('span', { class: 'hint tiny be-axis' }, 'XYZ'[k]),
              h('input', { type: 'range', min: -40, max: 40, step: 1, value: Math.round((pt.at[k] / unit) * 100), 'data-role': `bone-point-${'xyz'[k]}`,
                oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = `${v}%`; const at = [...pt.at] as [number, number, number]; at[k] = (v / 100) * unit; pt.at = at; draw(); },
                onchange: () => putBook(movePoint(bookFor(), pt.name, pt.at)) }), out);
          }),
          h('button', { class: 'btn small be-chip danger', 'data-role': 'bone-point-remove', onclick: () => { pointSel = null; putBook(removePoint(bookFor(), pt.name)); } }, '✕ Remove point'),
        ) : null,
      ),
    );
  };
  /** 〰 A bone turned through its limits, X then Y then Z, back to how it was (2.4 s). */
  const wiggle = (bone: string) => {
    const lim = bookNow()?.limits?.[bone] ?? {};
    const was = new Map(showing.turns), hips = showing.hips, start = performance.now(), mine = ++wiggling;
    const base = was.get(bone) ?? [0, 0, 0];
    const step = () => {
      if (mine !== wiggling || !root.isConnected) return;
      const f = (performance.now() - start) / 800, k = Math.floor(f), u = f - k;
      if (k > 2) { showPose(was, hips); return; }
      const r = lim[(['x', 'y', 'z'] as const)[k]] ?? [-30, 30];
      const t = [...base] as Turn;
      t[k] = u < 0.5 ? r[0] + (r[1] - r[0]) * (u * 2) : r[1] + (base[k] - r[1]) * ((u - 0.5) * 2);
      const turns = new Map(was); turns.set(bone, t);
      showPose(turns, hips);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  /** 📍 Its points, drawn where they ride (a diamond and the name). */
  const pv = new THREE.Vector3();
  const drawPoints = () => {
    const pts = bookNow()?.points;
    if (!pts?.length) return;
    g.font = '600 12px system-ui, sans-serif';
    for (const pt of pts) {
      const b = byName.get(pt.bone);
      if (!b) continue;
      pv.set(pt.at[0], pt.at[1], pt.at[2]);
      b.localToWorld(pv).project(camera);
      if (pv.z >= 1) continue;
      const x = (pv.x * 0.5 + 0.5) * (canvas.width / ratio()), y = (-pv.y * 0.5 + 0.5) * (canvas.height / ratio());
      const on = pt.name === pointSel;
      g.fillStyle = on ? '#ff6bd6' : '#c58bff';
      g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y); g.closePath(); g.fill();
      if (on || tab === 'parts') { g.fillStyle = 'rgba(10, 14, 20, 0.7)'; const w = g.measureText(pt.name).width; g.fillRect(x + 9, y - 9, w + 8, 18); g.fillStyle = '#f0d6ff'; g.fillText(pt.name, x + 13, y + 4); }
    }
  };

  // ---------------------------------------------------------------- 🎬 ANIMATE: what is turned, and the animator
  let targetGroup: string | null = null;
  const targetBar = h('div', { class: 'be-chips be-targets' });
  const animSlot = h('div', { class: 'be-anim-slot' });
  bodies.animate.append(targetBar, animSlot);
  const aim = () => {
    const g = bookNow()?.groups?.find((x) => x.id === targetGroup);
    if (g) return { kind: 'group' as const, label: g.name, bones: g.bones, chain: !!g.chain };
    if (picked >= 0) return { kind: 'bone' as const, label: label(picked), bones: [layout[picked].name], chain: false };
    return null;
  };
  const fillTargets = () => {
    const groups = bookNow()?.groups ?? [];
    targetBar.replaceChildren(
      h('span', { class: 'hint tiny' }, groups.length ? 'Turn:' : 'Tap a bone to turn it (or make groups in 🧩 Parts):'),
      ...(picked >= 0 ? [h('button', { class: 'btn small be-chip' + (!targetGroup ? ' on' : ''), 'data-role': 'anim-target-bone', onclick: () => { targetGroup = null; fillTargets(); animator?.refresh(); draw(); } }, `🦴 ${label(picked)}`)] : []),
      ...groups.map((g) => h('button', { class: 'btn small be-chip' + (g.id === targetGroup ? ' on' : ''), 'data-role': `anim-target-${g.id}`, onclick: () => { targetGroup = g.id; fillTargets(); animator?.refresh(); draw(); } }, `${g.chain ? '🪢' : '🧩'} ${g.name}`)),
    );
  };
  const sources = () => model.clips.map((c) => ({ name: c.name, length: c.duration, loop: !(c.userData as { once?: boolean })?.once, keys: (): BoneKey[] => fromThreeClip(c, rest) }));
  const hooks: AnimatorHooks = {
    target: aim,
    pose: () => ({ turns: new Map(showing.turns), hips: showing.hips }),
    show: (turns, hips) => showPose(turns, hips),
    sample: (clip, t) => sampleTurns(clip, t),
    mirror: (turns) => mirrorTurns(turns, bookNow()?.pairs ?? []),
    clamp: (turns) => clampTurns(turns, bookNow()?.limits),
    spread: (bs, total) => spreadChain(bs, total),
    sources,
    clips: () => bookNow()?.clips ?? [],
    saveClip: (c) => { const b = bookFor(); putBook({ ...b, clips: [...(b.clips ?? []).filter((x) => x.name !== c.name), c] }); listAnim(c.name); },
    removeClip: (name) => { const b = bookFor(); putBook({ ...b, clips: (b.clips ?? []).filter((x) => x.name !== name) }); },
    poses: () => bookNow()?.poses ?? [],
    savePose: (p) => { const b = bookFor(); putBook({ ...b, poses: [...(b.poses ?? []).filter((x) => x.name !== p.name), p] }); listAnim(p.name); },
    removePose: (name) => { const b = bookFor(); putBook({ ...b, poses: (b.poses ?? []).filter((x) => x.name !== name) }); },
    groups: () => bookNow()?.groups ?? [],
    // (while it plays it runs its own frames: the rings rest)
    playing: (on) => { animPlaying = on; ringDrag = null; draw(); },
  };
  let animator: ReturnType<typeof mountAnimator> | null = null;
  let animPlaying = false;
  /** 🎬 A clip or pose saved: every node with this model lists it in its animation menus (blocks, Say it). */
  const listAnim = (name: string) => {
    for (const o of state.project.objects) {
      const m = o.sprite.model;
      if (m && !m.ccbs && modelKey(m) === modelKey(look) && !m.anims.includes(name)) m.anims = [...m.anims, name];
    }
    studio.setRigs(state.project.rigs);
  };

  // ---------------------------------------------------------------- ⭕ RINGS: turn the picked bone about X, Y or Z on the model
  const RING_COLOURS = ['#ff5a5a', '#5aff7a', '#5aa8ff'];
  let ringDrag: { axis: number; at: THREE.Vector3 } | null = null;
  const ringScreen: { x: number; y: number }[][] = [[], [], []];
  const ringFrame = () => {
    const t = aim();
    const b = t ? byName.get(t.bones[0]) : undefined;
    if (!b) return null;
    const at = b.getWorldPosition(new THREE.Vector3());
    const q = b.getWorldQuaternion(new THREE.Quaternion());
    return { at, axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)].map((v) => v.applyQuaternion(q)) };
  };
  const drawRings = () => {
    const f = ringFrame();
    for (const r of ringScreen) r.length = 0;
    if (!f) return;
    const rad = tall * 0.09, cw = canvas.width / ratio(), ch = canvas.height / ratio();
    f.axes.forEach((axis, k) => {
      const u = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
      const v = new THREE.Vector3().crossVectors(axis, u);
      g.strokeStyle = RING_COLOURS[k];
      g.lineWidth = ringDrag?.axis === k ? 4 : 2.5;
      g.globalAlpha = 0.9;
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const p = f.at.clone().addScaledVector(u, Math.cos(a) * rad).addScaledVector(v, Math.sin(a) * rad).project(camera);
        const x = (p.x * 0.5 + 0.5) * cw, y = (-p.y * 0.5 + 0.5) * ch;
        ringScreen[k].push({ x, y });
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      g.globalAlpha = 1;
    });
  };
  const ringAt = (p: { x: number; y: number }) => {
    if (tab !== 'animate' || !aim()) return null;
    let best = -1, bestD = 14;
    ringScreen.forEach((ring, k) => { for (const q of ring) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bestD) { bestD = d; best = k; } } });
    const f = ringFrame();
    return best >= 0 && f ? { axis: best, at: f.at } : null;
  };
  /** A ring dragged: the turn about its axis follows the finger round the bone's middle on the screen. */
  const dragRing = (was: { x: number; y: number }, now: { x: number; y: number }) => {
    const t = aim(), f = ringFrame();
    if (!t || !ringDrag || !f) return;
    const c = f.at.clone().project(camera), cw = canvas.width / ratio(), ch = canvas.height / ratio();
    const cx = (c.x * 0.5 + 0.5) * cw, cy = (-c.y * 0.5 + 0.5) * ch;
    let d = Math.atan2(now.y - cy, now.x - cx) - Math.atan2(was.y - cy, was.x - cx);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    // (the ring's axis toward the camera turns one way on the screen, away the other)
    const toCam = camera.position.clone().sub(f.at).normalize();
    const sign = f.axes[ringDrag.axis].dot(toCam) >= 0 ? -1 : 1;
    const deg = THREE.MathUtils.radToDeg(d) * sign;
    const turns = new Map(showing.turns);
    const per = t.chain ? spreadChain(t.bones, ringDrag.axis === 0 ? [deg, 0, 0] : ringDrag.axis === 1 ? [0, deg, 0] : [0, 0, deg]) : null;
    for (const name of t.bones) {
      const cur = [...(turns.get(name) ?? [0, 0, 0])] as Turn;
      cur[ringDrag.axis] = THREE.MathUtils.euclideanModulo(cur[ringDrag.axis] + (per ? per.get(name)![ringDrag.axis] : deg) + 180, 360) - 180;
      turns.set(name, cur);
    }
    showPose(clampTurns(turns, bookNow()?.limits), showing.hips);
    animator?.refresh();
  };

  // ---------------------------------------------------------------- 🧍 PEOPLE: the Character Builder's Pose Builder
  let people: { dispose(): void } | null = null;
  const openPeople = async () => {
    if (people) return;
    bodies.people.replaceChildren(h('p', { class: 'hint tiny' }, 'Opening the Character Builder’s Pose Builder…'));
    try {
      const [m, { readPeoplePoses }] = await Promise.all([import('./peoplePoses'), import('../anim/peoplePlay')]);
      if (tab !== 'people' || !root.isConnected) return;
      bodies.people.replaceChildren();
      people = m.mountPeoplePoses(bodies.people, {
        root: copy, draw,
        project: {
          // (read as untrusted, as a pose file is: a project file's could be anything)
          get: () => readPeoplePoses(state.project.peoplePoses),
          set: (next) => { state.project.peoplePoses = next; changed('inspector'); },
        },
      });
    } catch (err) { bodies.people.replaceChildren(h('p', { class: 'hint tiny' }, `The Pose Builder didn’t open: ${(err as Error).message}`)); }
  };

  // ---------------------------------------------------------------- the tabs
  /** 🧩 Parts or Animate first opened on a model whose book has none: a person's groups, and its left/right pairs, ready. */
  const seedParts = () => {
    const book = bookNow();
    if (book?.groups !== undefined && book?.pairs !== undefined) return;
    const pos = bones.map((b) => b.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number]);
    const next = bookFor();
    putBook({
      ...next,
      groups: next.groups ?? (joints ? personGroups(layout, joints, pos) : []),
      pairs: next.pairs ?? findPairs(layout, pos),
    });
  };
  const openTab = (t: Tab) => {
    if (t === tab) return;
    if (tab === 'people' && people) { people.dispose(); people = null; showPose(showing.turns, showing.hips); }
    tab = t;
    filling = null; pairFrom = -1;
    for (const [k, b] of tabButtons) b.classList.toggle('on', k === t);
    for (const k of Object.keys(bodies) as Tab[]) bodies[k].hidden = k !== t;
    if (t === 'parts' || t === 'animate') seedParts();
    if (t === 'parts') fillParts();
    if (t === 'animate') { fillTargets(); animator ??= mountAnimator(animSlot, hooks); animator.refresh(); }
    if (t === 'people') void openPeople();
    draw();
  };
  for (const k of Object.keys(bodies) as Tab[]) bodies[k].hidden = k !== tab;
  tabButtons.get('bones')?.classList.add('on');

  me = {
    bones: layout.map((b) => b.name),
    picked: () => picked,
    pick: (i) => pick(i, true),
    tab: () => tab,
    openTab,
    pose: () => new Map(showing.turns),
    turn: (axis, deg) => {
      const t = aim();
      if (!t) return;
      const turns = new Map(showing.turns);
      for (const name of t.bones) { const cur = [...(turns.get(name) ?? [0, 0, 0])] as Turn; cur[axis] += deg; turns.set(name, cur); }
      showPose(clampTurns(turns, bookNow()?.limits), showing.hips);
      animator?.refresh();
    },
    savePose: (name) => hooks.savePose({ name, turns: Object.fromEntries(showing.turns), ...(showing.hips ? { hips: showing.hips } : {}) }),
    close: (force) => close(force),
  };
  setBoneEditorNow(me);

  fillSummary();
  fillPicked();
  fillList();
}
