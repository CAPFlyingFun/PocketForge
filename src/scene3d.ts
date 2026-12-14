// scene3d.ts
// ------------------------------------------------------------
// 🎬 A ROOM IN 3D: the same room, its logic still on the floor (x across,
// y into the screen), drawn as a 3D place you can look round: a floor as big
// as the room, its solid tiles stood up as blocks (walls), its other tiles
// laid on the floor, and every object a standing card of its own picture
// (an emoji, an image, a live 3D model's picture as it moves) that turns to
// face the camera -- the "paper" look of Paper Mario and Octopath. The camera
// orbits round what it follows (yaw, pitch, distance).
// Used by the game (a room set to 🎬 Play in 3D) and by the editor's 🎬 3D view.
// Later stages: heights (self.z), ramps and stairs, terrain.
// ------------------------------------------------------------
import * as THREE from 'three';
import type { Room, TileDef } from './types';
import { TILE_SIZE, tileHeight } from './tiles';
import { GROUNDS, TERRAIN_CELL, heightOfPoint } from './terrain';

/** One thing standing in the room: its box on the floor, and how its picture is drawn. */
export interface Item3D {
  id: number | string;
  x: number; y: number; w: number; h: number;
  /** Height off the floor (pixels). */
  z?: number;
  /** Its picture: a key that changes when it does, and how to draw it into a canvas of w × h. */
  key: string;
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void;
  /** Mirrored left-right. */
  flip?: boolean;
  /** (a live model: its picture changes every frame) */
  live?: boolean;
  /** Lies flat on the floor (a puddle, a rug) instead of standing. */
  flat?: boolean;
}

/** A room's 3D settings (Room.view3d), with their defaults. */
export interface View3D {
  /** The camera's turn round the room, degrees (0 looks along the room's y, into it). */
  yaw: number;
  /** How far it looks down, degrees (10 low, 80 nearly straight down). */
  pitch: number;
  /** How far it is from what it looks at (room pixels). */
  distance: number;
  /** How tall a solid tile stands (in cells). */
  wall: number;
  /** Field of view (degrees). */
  fov: number;
  /**
   * 🧊 How its live 3D models are drawn: 'real' (the default since v2.5.2: each one stands in the room as itself, lit by
   * the room, seen from wherever the camera is -- Joshua, 2026-12-03, "real 3D models in 3D rooms instead of paper
   * cards") or 'cards' (as before: its picture on a standing card that faces the camera). A live Character Builder
   * character (its own hidden room draws it) is a card either way.
   */
  models?: 'real' | 'cards';
}
export const VIEW3D_DEFAULT: View3D = { yaw: 0, pitch: 40, distance: 520, wall: 1, fov: 45 };
export const view3dOf = (room: Room | undefined): View3D => ({ ...VIEW3D_DEFAULT, ...(room?.view3d ?? {}) });

/** How far a card leans back, as a share of how far the camera looks down (GAME TUNING). */
const CARD_LEAN = 0.5;

interface Card { mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string; seen: number }

export class Scene3D {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 1, 20000);
  private floor: THREE.Mesh | null = null;
  private tilesGroup = new THREE.Group();
  private tilesKey = '';
  private cards = new Map<number | string, Card>();
  /** 🧊 The room's real 3D models (live3d.ts `frame`'s world: each a posed model standing where it is). */
  readonly models = new THREE.Group();
  private frameNo = 0;
  private ray = new THREE.Raycaster();
  /** What the camera looks at (room pixels on the floor). */
  target = new THREE.Vector3();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6b5a, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(-0.6, 1, -0.4);
    this.scene.add(sun);
    this.scene.add(this.tilesGroup);
    this.scene.add(this.models);
  }

  /** The room's floor (its size and colour) and its tiles: built again only when they change. */
  setRoom(room: Room | undefined, w: number, h: number, colour: string, tiles: Map<string, TileDef>, images: Map<string, HTMLImageElement>, view: View3D) {
    const key = JSON.stringify([w, h, colour, room?.tiles, room?.terrain, view.wall, [...tiles.values()]]);
    this.scene.background = new THREE.Color(skyOf(colour));
    if (key === this.tilesKey) return;
    this.tilesKey = key;
    for (const c of [...this.tilesGroup.children]) { this.tilesGroup.remove(c); disposeDeep(c); }
    if (this.floor) { this.scene.remove(this.floor); this.floor.geometry.dispose(); (this.floor.material as THREE.Material).dispose(); }
    // the floor: the room's own colour, a soft grid on it
    const ft = gridTexture(colour);
    ft.repeat.set(w / 80, h / 80);
    const tr = room?.terrain;
    if (tr && (Object.keys(tr.h).length || Object.keys(tr.p).length)) {
      // ⛰ its terrain: a grid of points at their heights, each cell's ground its colour (on the soft grid)
      const s = tr.size || TERRAIN_CELL, nx = Math.ceil(w / s), ny = Math.ceil(h / s);
      const geo = new THREE.PlaneGeometry(nx * s, ny * s, nx, ny);
      geo.rotateX(-Math.PI / 2);
      geo.translate((nx * s) / 2, 0, (ny * s) / 2);
      const pos = geo.getAttribute('position'), cols = new Float32Array(pos.count * 3), c = new THREE.Color();
      const base = new THREE.Color(colour);
      for (let i = 0; i < pos.count; i++) {
        const gx = Math.round(pos.getX(i) / s), gy = Math.round(pos.getZ(i) / s);
        pos.setY(i, heightOfPoint(tr, gx, gy));
        // (a point's colour: the ground of the cells round it, mixed)
        let r = 0, g = 0, b = 0, n = 0;
        for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          const k = tr.p[`${gx + dx},${gy + dy}`];
          c.set(k ? GROUNDS[k]?.colour ?? colour : base.getStyle()); r += c.r; g += c.g; b += c.b; n++;
        }
        c.setRGB(r / n, g / n, b / n);
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.computeVertexNormals();
      ft.repeat.set((nx * s) / 80, (ny * s) / 80);
      const white = gridTexture('#ffffff');
      white.repeat.copy(ft.repeat);
      ft.dispose();
      // (the grid's uvs over the whole plane: repeated)
      this.floor = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: white, vertexColors: true }));
      this.scene.add(this.floor);
      // 💧 a water surface over water cells that dip under the floor (at the floor's level)
      const water = new THREE.MeshLambertMaterial({ color: GROUNDS.water.colour, transparent: true, opacity: 0.72 });
      const quad = new THREE.PlaneGeometry(s, s);
      for (const [k, g] of Object.entries(tr.p)) {
        if (g !== 'water') continue;
        const [cx, cy] = k.split(',').map(Number);
        const low = Math.min(heightOfPoint(tr, cx, cy), heightOfPoint(tr, cx + 1, cy), heightOfPoint(tr, cx, cy + 1), heightOfPoint(tr, cx + 1, cy + 1));
        if (low >= 0) continue;
        const m = new THREE.Mesh(quad, water);
        m.rotation.x = -Math.PI / 2;
        m.position.set(cx * s + s / 2, -1, cy * s + s / 2);
        this.tilesGroup.add(m);
      }
    } else {
      this.floor = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: ft }));
      this.floor.rotation.x = -Math.PI / 2;
      this.floor.position.set(w / 2, 0, h / 2);
      this.scene.add(this.floor);
    }
    // its tiles: solid ones stand up as blocks, the rest lie on the floor
    const layer = room?.tiles;
    if (!layer) return;
    const s = layer.size || TILE_SIZE;
    const mats = new Map<string, THREE.Material>();
    const matOf = (t: TileDef) => {
      let m = mats.get(t.id);
      if (!m) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 64;
        const g = cv.getContext('2d')!;
        // (a solid emoji tile with no colour: a pale block behind its emoji; a flat one: just the emoji)
        const back = t.color ?? (t.emoji ? (t.solid ? '#d8d2c4' : '') : '#888');
        if (back) { g.fillStyle = back; g.fillRect(0, 0, 64, 64); }
        g.fillStyle = '#000';
        const img = t.assetId ? images.get(t.assetId) : undefined;
        if (img && img.complete && img.naturalWidth) g.drawImage(img, 0, 0, 64, 64);
        else if (t.emoji) { g.font = '54px system-ui, "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.emoji, 32, 35); }
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        m = new THREE.MeshLambertMaterial({ map: tex, transparent: !t.color && !t.solid, alphaTest: 0.1 });
        mats.set(t.id, m);
      }
      return m;
    };
    const flat = new THREE.PlaneGeometry(s, s);
    // (a block of each height, and each ramp's wedge, made once)
    const geos = new Map<string, THREE.BufferGeometry>();
    const geoOf = (H: number, ramp?: string) => {
      const k = `${H}|${ramp ?? ''}`;
      let g = geos.get(k);
      if (!g) {
        g = new THREE.BoxGeometry(s, H, s);
        if (ramp) {
          // its top's low side brought down to the floor: a wedge rising toward `ramp`
          const pos = g.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) <= 0) continue;
            const x = pos.getX(i), z = pos.getZ(i);
            const low = ramp === 'right' ? x < 0 : ramp === 'left' ? x > 0 : ramp === 'down' ? z < 0 : z > 0;
            if (low) pos.setY(i, -H / 2 + 0.5);
          }
          g.computeVertexNormals();
        }
        geos.set(k, g);
      }
      return g;
    };
    for (const [k, id] of Object.entries(layer.cells)) {
      const t = tiles.get(id);
      if (!t) continue;
      const [cx, cy] = k.split(',').map(Number);
      const H = tileHeight(t, view.wall) * s;
      if (H > 0) {
        const m = new THREE.Mesh(geoOf(H, t.ramp), matOf(t));
        m.position.set(cx * s + s / 2, H / 2, cy * s + s / 2);
        this.tilesGroup.add(m);
      } else {
        const m = new THREE.Mesh(flat, matOf(t));
        m.rotation.x = -Math.PI / 2;
        m.position.set(cx * s + s / 2, 0.5, cy * s + s / 2);
        this.tilesGroup.add(m);
      }
    }
  }

  /** The camera round its target. */
  aim(view: View3D, shakeX = 0, shakeY = 0) {
    const yaw = (view.yaw * Math.PI) / 180, pitch = (Math.max(5, Math.min(89, view.pitch)) * Math.PI) / 180;
    const d = view.distance;
    this.camera.fov = view.fov;
    this.camera.position.set(
      this.target.x - Math.sin(yaw) * Math.cos(pitch) * d + shakeX,
      this.target.y + Math.sin(pitch) * d + shakeY,
      this.target.z + Math.cos(yaw) * Math.cos(pitch) * d,
    );
    this.camera.lookAt(this.target.x + shakeX, this.target.y + shakeY, this.target.z);
  }

  /**
   * 🎥 The camera put where a room's 3D camera has it (camera3d.ts cameraPose): at a place, looking at a point (its
   * target -- the standing cards turn to the camera by it), rolled and with its lens.
   */
  place(p: { px: number; py: number; pz: number; tx: number; ty: number; tz: number; roll: number; fov: number }, shakeX = 0, shakeY = 0) {
    this.camera.fov = p.fov;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(p.px + shakeX, p.py + shakeY, p.pz);
    // (straight up or down: the target nudged, so lookAt has a way round)
    const flat = Math.hypot(p.tx - p.px, p.tz - p.pz) < 0.01;
    this.target.set(p.tx + (flat ? 0.01 : 0), p.ty, p.tz);
    this.camera.lookAt(this.target.x + shakeX, this.target.y + shakeY, this.target.z);
    if (p.roll) this.camera.rotateZ((-p.roll * Math.PI) / 180);
  }

  /**
   * 🔍 Sharpest it draws: the screen's own pixels, up to this many a CSS pixel -- 3 on a phone that has them (an iPhone
   * does; Joshua, 2026-12-02: "iPhone (at least mine can do x3)… so we can have sharper visual games"; it was 2), 2 while
   * the game's automatic quality is low. GAME TUNING.
   */
  maxRatio = 3;

  /**
   * 📐 The drawing surface made the screen's new size NOW (a turn of the phone): the game does this first, before it poses
   * anything live, so a heavy model never keeps the screen's shape waiting.
   */
  fit(cssW: number, cssH: number) {
    const dpr = Math.min(this.maxRatio, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) this.renderer.setSize(cssW, cssH, false);
    this.renderer.setPixelRatio(dpr);
    this.camera.aspect = cssW / Math.max(1, cssH);
    this.camera.updateProjectionMatrix();
  }

  /** Draw the things standing in the room, in a viewport (CSS pixels of the canvas). */
  render(items: Item3D[], cssW: number, cssH: number, vp?: { x: number; y: number; w: number; h: number }) {
    this.frameNo++;
    const dpr = Math.min(this.maxRatio, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) this.renderer.setSize(cssW, cssH, false);
    this.renderer.setPixelRatio(dpr);
    const v = vp ?? { x: 0, y: 0, w: cssW, h: cssH };
    this.camera.aspect = v.w / Math.max(1, v.h);
    this.camera.updateProjectionMatrix();
    const yawToCam = Math.atan2(this.camera.position.x - this.target.x, this.camera.position.z - this.target.z);
    const dxz = Math.hypot(this.camera.position.x - this.target.x, this.camera.position.z - this.target.z);
    const tilt = Math.atan2(this.camera.position.y - this.target.y, dxz) * CARD_LEAN;
    for (const it of items) {
      let c = this.cards.get(it.id);
      const pw = Math.max(8, Math.min(256, Math.round(it.w * 1.5))), ph = Math.max(8, Math.min(256, Math.round(it.h * 1.5)));
      if (!c) {
        const canvas = document.createElement('canvas');
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
        c = { mesh, canvas, tex, key: '', seen: 0 };
        this.cards.set(it.id, c);
        this.scene.add(mesh);
      }
      c.seen = this.frameNo;
      if (it.live || c.key !== it.key || c.canvas.width !== pw || c.canvas.height !== ph) {
        if (c.canvas.width !== pw || c.canvas.height !== ph) { c.canvas.width = pw; c.canvas.height = ph; }
        const g = c.canvas.getContext('2d')!;
        g.clearRect(0, 0, pw, ph);
        it.draw(g, pw, ph);
        c.tex.needsUpdate = true;
        c.key = it.key;
      }
      const m = c.mesh;
      m.scale.set(it.w * (it.flip ? -1 : 1), it.h, 1);
      if (it.flat) {
        m.rotation.set(-Math.PI / 2, 0, 0);
        m.position.set(it.x + it.w / 2, (it.z ?? 0) + 0.8, it.y + it.h / 2);
      } else {
        // stands on its box's middle, turned to the camera round its upright, leaning back half as far as the camera
        // looks down (so from high up it isn't a sliver), its foot on the floor
        m.rotation.order = 'YXZ';
        m.rotation.set(-tilt, yawToCam, 0);
        const back = (it.h / 2) * Math.sin(tilt);
        m.position.set(it.x + it.w / 2 - Math.sin(yawToCam) * back, (it.z ?? 0) + (it.h / 2) * Math.cos(tilt), it.y + it.h / 2 - Math.cos(yawToCam) * back);
      }
    }
    // (gone ones let go)
    for (const [id, c] of this.cards) if (c.seen !== this.frameNo) { this.scene.remove(c.mesh); c.tex.dispose(); (c.mesh.material as THREE.Material).dispose(); c.mesh.geometry.dispose(); this.cards.delete(id); }
    const r = this.renderer;
    r.setScissorTest(true);
    r.setViewport(v.x, cssH - v.y - v.h, v.w, v.h);
    r.setScissor(v.x, cssH - v.y - v.h, v.w, v.h);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(this.scene, this.camera);
  }

  /** A room point (x, y on the floor, z up) on the screen: CSS pixels, and how big a room pixel is there; null behind the camera. */
  project(x: number, y: number, z: number, cw: number, ch: number): { sx: number; sy: number; k: number } | null {
    const v = new THREE.Vector3(x, z, y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const d = this.camera.position.distanceTo(new THREE.Vector3(x, z, y));
    const k = ch / (2 * d * Math.tan((this.camera.fov * Math.PI) / 360));
    return { sx: ((v.x + 1) / 2) * cw, sy: ((1 - v.y) / 2) * ch, k };
  }

  /** A point of the screen (CSS pixels in the viewport) on the floor: room x, y -- null when it misses the floor. */
  pick(sx: number, sy: number, vw: number, vh: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2((sx / vw) * 2 - 1, -(sy / vh) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p);
    return hit ? { x: p.x, y: p.z } : null;
  }

  dispose() {
    for (const c of this.cards.values()) { c.tex.dispose(); (c.mesh.material as THREE.Material).dispose(); c.mesh.geometry.dispose(); }
    this.cards.clear();
    for (const c of [...this.tilesGroup.children]) disposeDeep(c);
    this.renderer.dispose();
    // (its WebGL context given back now, not when memory is next swept: a phone keeps only so many, and one too many
    // takes the OLDEST away -- the live models' -- so after a few plays of a 3D room models stopped showing, 2026-12-03)
    this.renderer.forceContextLoss();
  }
}

/** A floor texture: its colour with a faint grid (one cell = 80 room pixels across a tile of it). */
function gridTexture(colour: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = colour; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.strokeRect(1, 1, 126, 126);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A sky to go with the floor: light, a little blue. */
function skyOf(_floor: string): string { return '#9fc8ec'; }

function disposeDeep(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (m.isMesh) { (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); }); }
  });
}
