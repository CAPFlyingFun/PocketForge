// ccbsLive/ccbsActors.ts
// ------------------------------------------------------------
// Every live Character Builder character in a running game: one hidden
// Character Room each (ccbsRoom.ts), stepped every frame while it's on
// screen, and drawn into its cell of PocketForge's 3D canvas (live3d.ts)
// with a camera turned to the way the instance faces — her objects never
// leave the room's own space, as in Galaxy Defenders.
// ------------------------------------------------------------
import * as THREE from 'three';
import { openCcbsRoom, ROOM_UNITS, SARAH_LAB_ACTION, type CcbsRoom } from './ccbsRoom';
import type { ModelLook } from '../types';
import { wearsLightSkin } from '@ccbs/sarahlab/skinChoice';

interface Actor {
  room: CcbsRoom | null;
  error: string | null;
  stance: 'walk' | 'stand' | '';
  lights: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight };
  seen: number;
  hips: THREE.Vector3;
}

/** What the game asks of one character this frame. */
export interface CcbsDraw {
  id: number;
  look: ModelLook;
  dir: number;
  pace: number;
  anim: string;
  playing: boolean;
}

export class CcbsActors {
  private actors = new Map<number, Actor>();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private frameNo = 0;
  /** Her light skin on a phone, as the builder itself chooses. */
  private light: boolean;

  constructor(private renderer: THREE.WebGLRenderer, private log: (msg: string) => void) {
    const media = (q: string) => { try { return matchMedia(q).matches; } catch { return false; } };
    this.light = wearsLightSkin({
      asked: null, measuring: false, coarse: media('(pointer: coarse)'), fine: media('(any-pointer: fine)'),
      width: screen.width, height: screen.height, ratio: window.devicePixelRatio || 1,
    });
  }

  /** 'ready', 'loading' or the error, for one instance. */
  status(id: number): string {
    const a = this.actors.get(id);
    return !a ? 'loading' : a.error ?? (a.room ? 'ready' : 'loading');
  }

  /** Start a character's room (once per instance). */
  private start(id: number, look: ModelLook): Actor {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.4);
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    const actor: Actor = { room: null, error: null, stance: '', lights: { hemi, sun }, seen: this.frameNo, hips: new THREE.Vector3() };
    this.actors.set(id, actor);
    const c = look.ccbs!;
    openCcbsRoom({
      renderer: this.renderer, book: c.book as never, name: c.name, lightSkin: this.light,
      prepareScene: (scene) => { scene.add(hemi, sun, sun.target); },
    }).then((room) => {
      if (!this.actors.has(id)) { room.dispose(); return; }
      actor.room = room;
    }).catch((err) => {
      actor.error = (err as Error).message || String(err);
      this.log(`Character "${c.name}" didn't load: ${actor.error}`);
    });
    return actor;
  }

  /** Step and draw one character into the renderer's current viewport (w × h pixels). */
  draw(item: CcbsDraw, dt: number, w: number, h: number): boolean {
    let actor = this.actors.get(item.id);
    if (!actor) actor = this.start(item.id, item.look);
    actor.seen = this.frameNo;
    const room = actor.room;
    if (!room) return false;

    // Walk or stand, by the room's own buttons (pressed only when it changes).
    const want = item.anim.toLowerCase();
    const stance: 'walk' | 'stand' = /walk|run/.test(want) ? 'walk' : want === 'stand' || want === 'idle' ? 'stand' : item.pace > 0.02 ? 'walk' : 'stand';
    if (stance !== actor.stance) { room.press(stance === 'walk' ? SARAH_LAB_ACTION.walk : SARAH_LAB_ACTION.stand); actor.stance = stance; }
    room.step(item.playing ? Math.min(dt, 1 / 20) : 0);

    // The camera: orthographic, round her hips (her walk carries her along the room's strip), turned for her direction.
    const look = item.look;
    const H = room.height, side = H * 0.22;
    const e = (look.elevation * Math.PI) / 180;
    const tall = H * Math.cos(e) + 2 * side * Math.sin(e);
    const aspect = w / h;
    const halfV = (Math.max(tall / 2, side / aspect) * 1.08) / Math.max(0.1, look.zoom);
    const halfH = halfV * aspect;
    const cam = this.camera;
    Object.assign(cam, { left: -halfH, right: halfH, top: halfV, bottom: -halfV });
    room.hips(actor.hips);
    const target = actor.hips.clone().setY(H / 2);
    // (at direction 0 her front, +Z, faces screen-right: the camera on her right side, -X... see live3d's notes)
    const a = ((-90 - item.dir - look.yaw) * Math.PI) / 180;
    const d = H * 10;
    cam.position.set(target.x + Math.sin(a) * Math.cos(e) * d, target.y + Math.sin(e) * d, target.z + Math.cos(a) * Math.cos(e) * d);
    if (look.elevation >= 89) cam.up.set(-Math.sin(a), 0, -Math.cos(a)); else cam.up.set(0, 1, 0);
    cam.lookAt(target);
    cam.near = 1;
    cam.far = d * 3;
    cam.updateProjectionMatrix();
    // Light from the upper-left-front of the camera, like the other live models.
    const { hemi, sun } = actor.lights;
    hemi.intensity = 1.4 * (look.light ?? 1);
    sun.intensity = 1.8 * (look.light ?? 1);
    const right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
    const toCam = cam.position.clone().sub(target).normalize();
    sun.position.copy(target).addScaledVector(right, -2 * H).addScaledVector(toCam, 3 * H).add(new THREE.Vector3(0, 4 * H, 0));
    sun.target.position.copy(target);
    sun.target.updateMatrixWorld();

    // The room's own studio colour is its scene's background: not drawn here.
    const scene = room.scene;
    const bg = scene.background, fog = scene.fog;
    scene.background = null; scene.fog = null;
    try { this.renderer.render(scene, cam); } finally { scene.background = bg; scene.fog = fog; }
    return true;
  }

  /** End of a frame: rooms of instances that are gone are let go. */
  endFrame() {
    this.frameNo++;
    for (const [id, a] of [...this.actors]) {
      if (a.seen < this.frameNo - 120) { a.room?.dispose(); this.actors.delete(id); }
    }
  }

  dispose() {
    for (const a of this.actors.values()) a.room?.dispose();
    this.actors.clear();
  }
}

export { ROOM_UNITS };
