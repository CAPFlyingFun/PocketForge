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
import type { LitePaint, ModelLook } from '../types';
import { paintClothes } from './liteChoices';
import { PartMover, mainSkin, movesParts } from '../partMotion';
import { frustum } from '../liveFrame';
import { wearsLightSkin } from '@ccbs/sarahlab/skinChoice';
import { pregnancyOf } from '@ccbs/sarahlab/pregnancy';
import { SARAH_LAB_FIELD } from '@ccbs/sarahlab/sarahLabTool';
import { OUTFIT_ACTION } from '@ccbs/sarahlab/outfitPanel';
import { CHARACTER_ACTION } from '@ccbs/sarahlab/characterPanel';
import { headOf } from '@ccbs/sarahlab/characterSaves';
import { isMaleModel } from '@ccbs/sarahlab/sarahLabTool';

/** What a game can change on a live character while it plays (blocks: Set belly, Wear outfit...). */
export interface CcbsChange {
  belly?: number; bust?: number; pregnant?: boolean; outfit?: string;
  /** Her body controls (the builder's keys and units, src/ccbsControls.ts): each told to the room's own slider. */
  body?: Record<string, number>;
  /** CCBS LITE's head: a hairstyle id ('none': bald), a hair colour, an eye colour ('#rrggbb'; '' her own), his facial hair. */
  hair?: string; hairColour?: string; eyes?: string; beard?: string;
  /** 🎨 Her own painted outfit (null: none, back to her outfit). */
  paint?: LitePaint | null;
}
/** The head choices CCBS Lite lays over a character's own (kept on the look, `ModelLook.ccbs.head`). */
export type CcbsHead = NonNullable<NonNullable<ModelLook['ccbs']>['head']>;


/** Her save with the object's own choices laid over it (belly, bust, pregnant; a built-in outfit instead of hers). */
export function lookBook(c: NonNullable<ModelLook['ccbs']>): unknown {
  const book = JSON.parse(JSON.stringify(c.book)) as { characters: { name: string; body?: Record<string, any>; clothes?: unknown }[] };
  const ch = book.characters?.find((x) => x.name === c.name);
  if (ch?.body) {
    if (c.belly != null) ch.body.bump = c.belly;
    // (her bust size and her body controls laid over her saved shape: the builder's own record of them)
    const body = { ...(c.body ?? {}), ...(c.bust != null ? { breastSize: c.bust } : {}) };
    if (Object.keys(body).length) {
      let sh: { version: number; shape: Record<string, number> } = { version: 1, shape: {} };
      try { sh = JSON.parse(ch.body.shape || '{"version":1,"shape":{}}'); } catch { /* a fresh one */ }
      sh.shape = { ...(sh.shape ?? {}), ...body };
      ch.body.shape = JSON.stringify(sh);
    }
    if (c.pregnant != null) ch.body.pregnancy = { ...pregnancyOf(ch.body as never), pregnant: c.pregnant };
    const lite = c.head;
    if (lite && Object.values(lite).some((v) => v != null)) {
      const male = typeof ch.body.model === 'string' && isMaleModel(ch.body.model);
      const own = headOf(ch.body as never, male);
      const colour = (v: string | undefined, was: string | null) => (v == null ? was : v === '' ? null : v);
      ch.body.head = {
        ...own,
        hair: { ...own.hair, ...(lite.hair != null ? { style: lite.hair } : {}), colour: colour(lite.hairColour, own.hair.colour) },
        eyes: { ...own.eyes, colour: colour(lite.eyes, own.eyes.colour) },
        ...(male && lite.beard != null ? { beard: { style: lite.beard, colour: own.beard?.colour ?? null, amount: own.beard?.amount ?? 0.8 } } : {}),
      };
    }
  }
  if (ch && c.paint && Object.keys(c.paint).length) ch.clothes = paintClothes(c.paint);
  else if (c.outfit && ch) ch.clothes = null;
  return book;
}

/** Which looks can share a room: the same character with the same options. */
function lookKey(c: NonNullable<ModelLook['ccbs']>): string {
  return JSON.stringify([c.name, !!c.male, c.outfit ?? '', c.belly ?? null, c.bust ?? null, c.pregnant ?? null, c.head ?? null, c.paint ?? null, c.body ?? null, JSON.stringify(c.book).length]);
}
function lookBookPregnant(c: NonNullable<ModelLook['ccbs']>): boolean {
  const book = lookBook(c) as { characters: { name: string; body?: { pregnancy?: { pregnant?: boolean } } }[] };
  return !!book.characters.find((x) => x.name === c.name)?.body?.pregnancy?.pregnant;
}
/** The same saved character (whatever options are laid over her). */
function sameCharacter(a: NonNullable<ModelLook['ccbs']>, b: NonNullable<ModelLook['ccbs']>): boolean {
  return a.name === b.name && !!a.male === !!b.male && JSON.stringify(a.book).length === JSON.stringify(b.book).length;
}
/** Rooms put aside are let go after this many frames unclaimed (GAME TUNING: a few seconds). */
const SPARE_FRAMES = 150;

interface Actor {
  room: CcbsRoom | null;
  /** Changes asked for before she was in, done once she is. */
  queue: CcbsChange[];
  pregnant: boolean;
  error: string | null;
  stance: 'walk' | 'stand' | '';
  lights: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight };
  seen: number;
  hips: THREE.Vector3;
  /** What her room last said while loading ('body and outfit', or a ⚠️ from the builder). */
  note: string;
  /** Her look as she was started (the object's), and its key: a room put aside is taken back by a look with this key. */
  start: NonNullable<ModelLook['ccbs']>;
  key: string;
  /** 🧍 Her parts' idle motion on her skeleton (false: none to be had), and when her belly next bounces. */
  mover?: PartMover | false;
  nextBounce: number;
  /** Her look as it is now (the object's, with every change the game has made laid over it). */
  now: NonNullable<ModelLook['ccbs']>;
}

/** What the game asks of one character this frame. */
export interface CcbsDraw {
  id: number;
  look: ModelLook;
  dir: number;
  pace: number;
  anim: string;
  playing: boolean;
  of?: number;
  idleW?: number;
  time?: number;
  pxW?: number;
  pxH?: number;
  padB?: number;
}

export class CcbsActors {
  private actors = new Map<number, Actor>();
  /** Rooms put aside (the editor's preview while a game plays, a game's when it stops), to be taken back. */
  private spares: { actor: Actor; since: number }[] = [];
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

  /** What a character's room last said while loading (a ⚠️ when the builder couldn't put her clothes on). */
  note(id: number): string { return this.actors.get(id)?.note ?? ''; }

  /** Put a character's room aside (kept, not drawn) for a look like hers to take back. */
  lend(id: number) {
    const a = this.actors.get(id);
    if (!a) return;
    // (a game's copy gone -- a new room, a restart: put back as its object has her, for the next copy of her)
    if (id >= 0) this.putBack(a);
    this.actors.delete(id);
    this.spares.push({ actor: a, since: this.frameNo });
  }
  /** Her room put back to her look as she was started (her save and options again, as the builder loads a character). */
  private putBack(a: Actor) {
    if (a.room && JSON.stringify(a.now) !== JSON.stringify(a.start)) {
      a.now = { ...a.start };
      a.room.relook(lookBook(a.start) as never, a.start.name);
      if (a.start.outfit && !a.start.paint) a.room.press(OUTFIT_ACTION.builtin(a.start.outfit));
      a.pregnant = lookBookPregnant(a.start);
    }
    a.stance = '';
  }
  /**
   * Put every game character's room aside (the game stopped): each is put back as its object has her (her save and
   * options again, as the builder loads a character), for the editor's preview to take back.
   */
  lendAll() {
    for (const id of [...this.actors.keys()]) if (id >= 0) this.lend(id);
  }
  /**
   * A game frame begins with these characters on screen: a game character's room whose instance isn't among them
   * (destroyed, restarted, off screen) is put aside, so a new instance with her look takes it back at once
   * instead of loading her again.
   */
  beginFrame(ids: ReadonlySet<number>) {
    for (const id of [...this.actors.keys()]) if (id >= 0 && !ids.has(id)) this.lend(id);
  }

  /** Let every room put aside go. */
  dropSpares() {
    for (const s of this.spares.splice(0)) s.actor.room?.dispose();
  }

  /** Start a character's room (once per instance): a room put aside for a look like hers is taken back first. */
  private start(id: number, look: ModelLook): Actor {
    const c0 = look.ccbs!;
    const key = lookKey(c0);
    let spare = this.spares.findIndex((s) => s.actor.key === key && !s.actor.error);
    // (the same character with other options -- set in the editor, or 💾 remembered from last play: her room is
    // taken and given them, a moment's work, rather than a second room loaded beside it)
    let differs = false;
    if (spare < 0) { spare = this.spares.findIndex((s) => !s.actor.error && !!s.actor.room && sameCharacter(s.actor.start, c0)); differs = spare >= 0; }
    if (spare >= 0) {
      const a = this.spares.splice(spare, 1)[0].actor;
      a.seen = this.frameNo;
      if (differs && a.room) {
        a.start = { ...c0 }; a.now = { ...c0 }; a.key = key;
        a.room.relook(lookBook(c0) as never, c0.name);
        if (c0.outfit && !c0.paint) a.room.press(OUTFIT_ACTION.builtin(c0.outfit));
        a.pregnant = lookBookPregnant(c0);
      }
      this.actors.set(id, a);
      return a;
    }
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.4);
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    const c = look.ccbs!;
    const book = lookBook(c) as { characters: { name: string; body?: { pregnancy?: { pregnant?: boolean } } }[] };
    const actor: Actor = {
      room: null, error: null, stance: '', lights: { hemi, sun }, seen: this.frameNo, hips: new THREE.Vector3(), queue: [], now: { ...c }, start: { ...c }, key: lookKey(c), note: '', nextBounce: 0,
      pregnant: !!book.characters.find((x) => x.name === c.name)?.body?.pregnancy?.pregnant,
    };
    this.actors.set(id, actor);
    openCcbsRoom({
      renderer: this.renderer, book: book as never, name: c.name, outfit: c.paint ? undefined : c.outfit, lightSkin: this.light,
      prepareScene: (scene) => { scene.add(hemi, sun, sun.target); },
      onProgress: (stage) => {
        actor.note = stage;
        if (stage.startsWith('⚠️')) this.log(`Character "${c.name}": ${stage.slice(2).trim()}`);
      },
    }).then((room) => {
      // (still wanted: in use under any id -- a preview's handed to the game -- or put aside to be taken back)
      const wanted = [...this.actors.values()].includes(actor) || this.spares.some((x) => x.actor === actor);
      if (!wanted) { room.dispose(); return; }
      actor.room = room;
      for (const ch of actor.queue.splice(0)) this.apply(actor, c.name, ch);
    }).catch((err) => {
      actor.error = (err as Error).message || String(err);
      this.log(`Character "${c.name}" didn't load: ${actor.error}`);
    });
    return actor;
  }

  /** Step and draw one character into the renderer's current viewport (w × h pixels). */
  draw(item: CcbsDraw, dt: number, w: number, h: number): boolean {
    // (`of`: another instance's character drawn again with this camera -- a story's close-up; not stepped twice)
    const again = item.of !== undefined;
    let actor = this.actors.get(item.of ?? item.id);
    if (!actor) actor = this.start(item.of ?? item.id, item.look);
    actor.seen = this.frameNo;
    const room = actor.room;
    if (!room) return false;

    if (!again) {
      // Walk or stand, by the room's own buttons (pressed only when it changes).
      const want = item.anim.toLowerCase();
      const stance: 'walk' | 'stand' = /walk|run/.test(want) ? 'walk' : want === 'stand' || want === 'idle' ? 'stand' : item.pace > 0.02 ? 'walk' : 'stand';
      if (stance !== actor.stance) { room.press(stance === 'walk' ? SARAH_LAB_ACTION.walk : SARAH_LAB_ACTION.stand); actor.stance = stance; }
      if (actor.mover) actor.mover.undo();
      room.step(item.playing ? Math.min(dt, 1 / 20) : 0);
      // 🧍 her parts' idle motion over the room's own pose; her belly and breasts bounce now and then (her own springs)
      const idle = item.look.idle;
      const now = item.time ?? performance.now() / 1000;
      if (movesParts(idle)) {
        if (actor.mover === undefined) { const skin = mainSkin(room.model); try { actor.mover = skin ? new PartMover(skin) : false; } catch { actor.mover = false; } }
        const w = item.idleW ?? 1;
        if (actor.mover) actor.mover.apply(idle, now, w);
        const b = idle!.parts?.bounce;
        if (b?.amount && w > 0.5 && now >= actor.nextBounce) {
          room.press(SARAH_LAB_ACTION.bounce);
          // (more of it: more often; its speed: faster)
          actor.nextBounce = now + (4.5 - 3.5 * b.amount) / Math.max(0.2, (b.speed ?? 1) * (idle!.speed ?? 1));
        }
      }
    }

    // The camera: orthographic, round her hips (her walk carries her along the room's strip), turned for her direction.
    const look = item.look;
    const H = room.height, side = H * 0.22;
    const e = (look.elevation * Math.PI) / 180;
    const tall = H * Math.cos(e) + 2 * side * Math.sin(e);
    // (fitted to her BOX; the cell may have room round it -- live3d's padX / padB -- which she is drawn into, not cut at)
    const aspect = item.pxW && item.pxH ? item.pxW / item.pxH : w / h;
    const halfV = (Math.max(tall / 2, side / aspect) * 1.08) / Math.max(0.1, look.zoom);
    const cam = this.camera;
    Object.assign(cam, frustum(halfV, item, w, h));
    room.hips(actor.hips);
    const target = actor.hips.clone().setY(H * (look.focus ?? 0.5));
    // (at direction 0 her front, +Z, faces screen-right: the camera on her right side, -X... see live3d's notes)
    // (turned toward the camera, whichever way she faces: the camera swung toward her front)
    const turnCam = (look.toCamera ?? 0) * (Math.cos((item.dir * Math.PI) / 180) >= 0 ? 1 : -1);
    const a = ((-90 - item.dir - look.yaw + turnCam) * Math.PI) / 180;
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

  /** Change a live character while the game plays (done when she's in, if she isn't yet). */
  change(id: number, look: ModelLook, ch: CcbsChange) {
    const actor = this.actors.get(id) ?? this.start(id, look);
    if (actor.room) this.apply(actor, look.ccbs!.name, ch); else actor.queue.push(ch);
  }

  private apply(actor: Actor, name: string, ch: CcbsChange) {
    const room = actor.room!;
    const now = actor.now;
    if (ch.belly != null) now.belly = ch.belly;
    if (ch.bust != null) now.bust = ch.bust;
    if (ch.body) now.body = { ...(now.body ?? {}), ...ch.body };
    if (ch.pregnant != null) now.pregnant = ch.pregnant;
    if (ch.outfit != null) { now.outfit = ch.outfit === 'her own' ? '' : ch.outfit; now.paint = undefined; }
    // A head change: her save is given the new head and her card pressed again (as the builder loads a character:
    // a moment, her files are kept), then her outfit put back on.
    if (ch.paint !== undefined) { now.paint = ch.paint ?? undefined; if (ch.paint) now.outfit = undefined; }
    if (ch.hair != null || ch.hairColour != null || ch.eyes != null || ch.beard != null || ch.paint !== undefined) {
      const head = { ...(now.head ?? {}) };
      if (ch.hair != null) head.hair = ch.hair;
      if (ch.hairColour != null) head.hairColour = ch.hairColour;
      if (ch.eyes != null) head.eyes = ch.eyes;
      if (ch.beard != null) head.beard = ch.beard;
      now.head = head;
      room.relook(lookBook(now) as never, name);
      if (now.outfit && !now.paint) room.press(OUTFIT_ACTION.builtin(now.outfit));
      actor.pregnant = !!now.pregnant;
      return;
    }
    if (ch.belly != null) room.setSlider(SARAH_LAB_FIELD.bump, ch.belly);
    if (ch.bust != null) room.setSlider(`${SARAH_LAB_FIELD.body}breastSize`, ch.bust);
    // (each body control by the room's own slider, as one moved by hand: the builder does the rest)
    for (const [key, v] of Object.entries(ch.body ?? {})) room.setSlider(`${SARAH_LAB_FIELD.body}${key}`, v);
    if (ch.pregnant != null && ch.pregnant !== actor.pregnant) { room.press(SARAH_LAB_ACTION.pregnant); actor.pregnant = ch.pregnant; }
    // (her own clothes again: her save card; a built-in outfit: its card)
    if (ch.outfit != null) {
      if (ch.outfit === '' || ch.outfit === 'her own') room.relook(lookBook(now) as never, name);
      else if (!room.press(OUTFIT_ACTION.builtin(ch.outfit))) this.log(`No Character Builder outfit called "${ch.outfit}"`);
    }
  }

  /** Let one character's room go now (the editor's preview, when it is closed). */
  drop(id: number) {
    const a = this.actors.get(id);
    if (!a) return;
    a.room?.dispose();
    this.actors.delete(id);
  }

  /** End of a frame: rooms of instances that are gone are let go. */
  endFrame() {
    this.frameNo++;
    for (const s of [...this.spares]) if (this.frameNo - s.since > SPARE_FRAMES) { s.actor.room?.dispose(); this.spares.splice(this.spares.indexOf(s), 1); }
    for (const [id, a] of [...this.actors]) {
      if (a.seen < this.frameNo - 120) { a.room?.dispose(); this.actors.delete(id); }
    }
  }

  dispose() {
    this.dropSpares();
    for (const a of this.actors.values()) a.room?.dispose();
    this.actors.clear();
  }
}

export { ROOM_UNITS };
