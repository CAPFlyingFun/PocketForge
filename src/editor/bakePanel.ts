// editor/bakePanel.ts
// ------------------------------------------------------------
// 🧊 BAKING A CHARACTER BUILDER CHARACTER ONTO HER FULL BODY (ccbsLive/bakeLook.ts), in the Look tab.
//
// A live character's Look tab offers 🧊 Bake her: the builder's room opens once, out of sight, she is dressed, her skin
// (colour, face, painted clothes) and shine baked into two pictures kept in the project, and the room let go. Her
// object then draws the builder's full body as a plain 3D model wearing them, her hair on her bones: as fast as any
// model, with the body's belly, bust and Live body (kicks, her hand to them). Her save goes with her, so she can be
// baked again (after a big change of belly) or made live again.
//
// A baked body's Look tab shows where she came from and her LAYERS (Joshua, 2026-12-02: "leave clothes like layer
// checkboxes"): her baked skin, her hair, the body file's own pieces she wears (the bikini...), each on or off.
// ------------------------------------------------------------
import type { Asset, BakedLook, ModelLook, ObjectDef } from '../types';
import type { LiveModels } from '../live3d';
import type { FrozenPiece } from '../ccbsLive/bakeLook';
import { MODEL_PRESETS } from '../modelStore';
import { PLAIN_CONTROL_KEYS } from '../ccbsControls';
import { uid } from '../sample';
import { h, toast } from '../ui';
import { changed, state } from './state';
import { CLOTH_SETTLE_MOST, CLOTH_SETTLE_SECONDS } from '../ccbsLive/clothSettle';

/** A file's bytes as a data: address (a project keeps its pictures so). */
function dataUrl(b: Blob): Promise<string> {
  return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
}

/** Where the bake comes from: her save (as worn now), her name in it, the built-in outfit she wears, her belly and bust. */
export interface BakeFrom { book: unknown; name: string; outfit?: string; belly?: number; bust?: number; settle?: number }

/** A project picture (or shape) no look uses any more: taken out. */
export function dropUnused(ids: (string | undefined)[]) {
  const p = state.project;
  const used = new Set<string>();
  for (const o of p.objects) { const b = o.sprite.model?.baked; if (b) { used.add(b.albedo); if (b.surface) used.add(b.surface); if (b.shape) used.add(b.shape); for (const c of [...(b.cloth ?? []), ...(b.dressed ?? [])]) { used.add(c.mesh); used.add(c.albedo); used.add(c.surface); } } }
  p.assets = p.assets.filter((a) => !ids.includes(a.id) || used.has(a.id));
}

/**
 * 🧊 BAKE HER into `obj`: her pictures kept in the project, her object a plain builder body wearing them. Its camera,
 * turn, zoom, light, idle motion and Live body settings are kept. `say`: how it's going.
 */
export async function bakeInto(obj: ObjectDef, studio: LiveModels, from: BakeFrom, say: (line: string) => void): Promise<boolean> {
  const old = obj.sprite.model;
  if (!old) return false;
  const began = performance.now();
  let r;
  try {
    r = await studio.bakeCharacter({ ...from, onProgress: (s) => say(`${s}…`) });
  } catch (err) {
    say(`⚠️ She couldn't be baked: ${(err as Error)?.message ?? err}`);
    return false;
  }
  say('keeping her pictures…');
  const name = from.name;
  const albedo: Asset = { id: uid(), name: `${name} · baked skin`, mime: 'image/webp', dataUrl: await dataUrl(r.albedo) };
  const surface: Asset = { id: uid(), name: `${name} · baked shine`, mime: 'image/webp', dataUrl: await dataUrl(r.surface) };
  state.project.assets.push(albedo, surface);
  // her shape as the room had it (her pictures are drawn on it)
  const shape: Asset | null = r.shape ? { id: uid(), name: `${name} · baked shape`, mime: r.shape.type || 'application/octet-stream', dataUrl: await dataUrl(r.shape) } : null;
  if (shape) state.project.assets.push(shape);
  // her cloth, frozen where it hung: its mesh and its two pictures
  const keepFrozen = async (list: readonly FrozenPiece[]) => {
    const out: NonNullable<BakedLook['cloth']> = [];
    for (const c of list) {
      const parts: Asset[] = [
        { id: uid(), name: `${name} · frozen ${c.name}`, mime: c.mesh.type || 'application/octet-stream', dataUrl: await dataUrl(c.mesh) },
        { id: uid(), name: `${name} · frozen ${c.name} colour`, mime: 'image/webp', dataUrl: await dataUrl(c.albedo) },
        { id: uid(), name: `${name} · frozen ${c.name} shine`, mime: 'image/png', dataUrl: await dataUrl(c.surface) },
      ];
      state.project.assets.push(...parts);
      out.push({ name: c.name, mesh: parts[0].id, albedo: parts[1].id, surface: parts[2].id });
    }
    return out;
  };
  const cloth = await keepFrozen(r.cloth);
  // 👙 her worn pieces as the builder dresses her: a second look for them (the file's own stays the first)
  const dressed = await keepFrozen(r.dressed);
  const preset = MODEL_PRESETS.find((pr) => pr.key === (r.male ? 'ccbs-male' : 'ccbs-female'))!;
  const baked: BakedLook = {
    book: JSON.parse(JSON.stringify(from.book)), name, ...(from.outfit ? { outfit: from.outfit } : {}),
    albedo: albedo.id, surface: surface.id, ...(shape ? { shape: shape.id } : {}), hair: r.hair, pieces: r.pieces, notPieces: r.notPieces,
    belly: Math.round(r.belly), bakedAt: new Date().toISOString(), ...(r.left ? { left: r.left } : {}),
    ...(cloth.length ? { cloth, settle: from.settle ?? CLOTH_SETTLE_SECONDS } : {}),
    ...(dressed.length ? { dressed, ...(old.baked?.piecesAs === 'builder' ? { piecesAs: 'builder' as const } : {}) } : {}),
    ...(old.baked?.layers ? { layers: old.baked.layers } : {}),
  };
  const plain = new Set<string>(PLAIN_CONTROL_KEYS.filter((k) => k !== 'breastSize'));   // (her bust's size is `bust`)
  const body = Object.fromEntries(Object.entries(r.body).filter(([k]) => plain.has(k)));
  const was = old.baked;
  const look: ModelLook = {
    name,
    // (a body baked before keeps the address it had: the same file, kept or fetched as it was)
    ...(was ? { url: old.url, ...(old.keptId ? { keptId: old.keptId } : {}), ...(old.assetId ? { assetId: old.assetId } : {}) } : { url: preset.url }),
    elevation: old.elevation, inheritView: old.inheritView, yaw: old.yaw ?? 0, zoom: old.zoom, light: old.light, detail: 'auto',
    anims: ['walk', 'stand'], human: true,
    ...(old.idle ? { idle: old.idle } : {}), ...(old.toCamera ? { toCamera: old.toCamera } : {}),
    belly: Math.round(r.belly), bust: Math.round(r.bust), ...(Object.keys(body).length ? { body } : {}),
    ...(r.male ? {} : r.pregnant ? {} : { pregnant: false }),
    ...(old.liveBody ? { liveBody: true } : {}), ...(old.kickTouch === false ? { kickTouch: false } : {}), ...(old.kickMood ? { kickMood: old.kickMood } : {}),
    thumb: old.thumb,
    baked,
  };
  obj.sprite.model = look;
  obj.sprite.shape = 'model';
  if (was) dropUnused([was.albedo, was.surface, was.shape, ...[...(was.cloth ?? []), ...(was.dressed ?? [])].flatMap((c) => [c.mesh, c.albedo, c.surface])]);
  changed('all');
  const kb = Math.round(state.project.assets.filter((a) => [albedo.id, surface.id, shape?.id, ...[...cloth, ...dressed].flatMap((c) => [c.mesh, c.albedo, c.surface])].includes(a.id)).reduce((s, a) => s + a.dataUrl.length, 0) * 0.75 / 1024);
  say(`Baked in ${Math.round((performance.now() - began) / 1000)} s${cloth.length ? ` · ${cloth.length === 1 ? 'her cloth' : `${cloth.length} pieces of cloth`} frozen` : ''}${dressed.length ? ' · 👙 the builder’s look of her pieces kept too' : ''} · ${kb} KB in the project${r.message ? ` · ⚠️ ${r.message}` : ''}`);
  toast(`🧊 ${name} baked onto her full body${r.left ? ` (not in a bake yet: ${r.left})` : ''}`, 5000);
  return true;
}

/** 🧊 A live character's card: bake her. */
export function bakeCard(obj: ObjectDef, studio: () => LiveModels, from: () => Promise<BakeFrom>): HTMLElement {
  const line = h('span', { class: 'hint tiny', 'data-role': 'bake-state' }, '');
  const say = (s: string) => { line.textContent = s; };
  const settle = settleRow(CLOTH_SETTLE_SECONDS);
  const go = h('button', {
    class: 'btn', 'data-role': 'bake-go',
    onclick: async () => {
      (go as HTMLButtonElement).disabled = true;
      say('starting…');
      const ok = await bakeInto(obj, studio(), { ...(await from()), settle: settle.seconds() }, say);
      (go as HTMLButtonElement).disabled = false;
      if (ok) changed('all');
    },
  }, '🧊 Bake her (light)');
  return h('div', { class: 'card bake-card', 'data-role': 'bake' },
    h('b', null, '🧊 Bake her onto her full body (light, fast)'),
    h('p', { class: 'hint tiny' }, 'Her skin, face and painted clothes become one picture on the Character Builder’s full body, and her hair its own piece. Then she draws as a plain 3D model: many at once, and 🫀 Live body works (kicks, her hand to them). The builder’s room opens once, out of sight — give it a little while.'),
    h('p', { class: 'hint tiny' }, 'A bake keeps her painted edges where they are at this belly (bake her again after a big change); her shape is kept as the builder has it at this belly (her face’s sliders too); her build (height, limbs) isn’t in a bake.'),
    settle.row,
    go, line);
}

/**
 * 👙 Her worn pieces' look (Joshua, 2026-12-03: "keep it as a second bikini look"): AS THE FILE HAS THEM (the first,
 * as it always was: the body file's own modelled pieces, its own green) or AS THE BUILDER DRESSES HER (frozen in the
 * bake: their shape following hers and the builder's fabric on them). A bake from before has only the first.
 */
function piecesLook(bk: BakedLook): HTMLElement {
  const chip = (as: 'file' | 'builder', words: string) => h('button', {
    class: `btn small${(bk.piecesAs ?? 'file') === as ? ' on' : ''}`, 'data-role': `bake-pieces-${as}`, disabled: as === 'builder' && !bk.dressed?.length,
    onclick: () => {
      if (as === 'builder') bk.piecesAs = 'builder'; else delete bk.piecesAs;
      changed('inspector'); changed('scene');
    },
  }, words);
  return h('div', { class: 'bake-pieces-look', 'data-role': 'bake-pieces-look' },
    h('span', { class: 'hint tiny' }, '👙 Their look: '),
    chip('file', 'As the body file has them'), ' ',
    chip('builder', 'As the builder dresses her'),
    bk.dressed?.length ? null : h('div', { class: 'hint tiny' }, 'Bake her again to get the builder’s look for them.'));
}

/** The room's names for its cloth, in words. */
const CLOTH_WORDS: Record<string, string> = { 'sarah-procedural-garment': 'tee', 'sarah-procedural-garment-navel': 'tee at her navel', 'cloth-skirt': 'skirt' };

/** SETTLE: how long her cloth hangs in the builder's room before it is frozen (ccbsLive/bakeLook.ts CLOTH_SETTLE_SECONDS). */
function settleRow(start: number): { row: HTMLElement; seconds: () => number } {
  let seconds = start;
  const out = h('span', { class: 'hint tiny' }, ` ${seconds} s`);
  const row = h('label', { class: 'row bake-settle' },
    h('span', { class: 'hint tiny' }, 'Cloth settles'),
    h('input', {
      type: 'range', min: 0.5, max: CLOTH_SETTLE_MOST, step: 0.5, value: seconds, 'data-role': 'bake-settle',
      oninput: (e: Event) => { seconds = Number((e.target as HTMLInputElement).value); out.textContent = ` ${seconds} s`; },
    }), out,
    h('span', { class: 'hint tiny' }, ' then freezes (a cloth tee or skirt)'));
  return { row, seconds: () => seconds };
}

/** 🧊 A baked body's card: where she came from, her layers, bake her again, or make her live again. */
export function bakedCard(obj: ObjectDef, studio: () => LiveModels, makeLive: (from: BakedLook) => void): HTMLElement {
  const look = obj.sprite.model!, bk = look.baked!;
  const line = h('span', { class: 'hint tiny', 'data-role': 'bake-state' }, '');
  const say = (s: string) => { line.textContent = s; };
  const layer = (key: 'skin' | 'hair' | 'pieces' | 'cloth', words: string, there: boolean) => there ? h('label', { class: 'check' },
    h('input', {
      type: 'checkbox', checked: bk.layers?.[key] !== false, 'data-role': `bake-layer-${key}`,
      onchange: (e: Event) => {
        const on = (e.target as HTMLInputElement).checked;
        const layers = { ...(bk.layers ?? {}) };
        if (on) delete layers[key]; else layers[key] = false;
        bk.layers = Object.keys(layers).length ? layers : undefined;
        changed('scene');
      },
    }), ` ${words}`) : null;
  const when = (() => { try { return new Date(bk.bakedAt).toLocaleDateString(); } catch { return ''; } })();
  const settle = settleRow(bk.settle ?? CLOTH_SETTLE_SECONDS);
  const again = h('button', {
    class: 'btn small', 'data-role': 'bake-again',
    onclick: async () => {
      (again as HTMLButtonElement).disabled = true;
      await bakeInto(obj, studio(), { book: bk.book, name: bk.name, outfit: bk.outfit, belly: look.belly, bust: look.bust, settle: settle.seconds() }, say);
      (again as HTMLButtonElement).disabled = false;
    },
  }, '🧊 Bake again');
  return h('div', { class: 'card bake-card', 'data-role': 'baked' },
    h('b', null, `🧊 ${bk.name}, baked`), h('span', { class: 'hint tiny' }, ` · at belly ${bk.belly}%${when ? ` · ${when}` : ''}`),
    h('div', { class: 'hint tiny', style: { margin: '6px 0 2px' } }, 'Layers:'),
    layer('skin', 'Her skin: clothes, face and colour (off: the body’s own skin)', true),
    layer('hair', `Her hair${bk.hair ? '' : ' (none)'}`, !!bk.hair),
    layer('pieces', `The body’s own pieces she wears (${bk.pieces.join(', ')})`, bk.pieces.length > 0),
    bk.pieces.length > 0 ? piecesLook(bk) : null,
    layer('cloth', `Her cloth, frozen (${(bk.cloth ?? []).map((c) => CLOTH_WORDS[c.name] ?? c.name).join(', ')})`, (bk.cloth?.length ?? 0) > 0),
    bk.left ? h('p', { class: 'hint tiny' }, `Not in the bake: ${bk.left}.`) : null,
    h('p', { class: 'hint tiny' }, 'Her painted edges, her shape and her frozen cloth are as the builder had her at the belly she was baked at; bake her again after a big change.'),
    settle.row,
    h('div', { class: 'row-buttons' },
      again,
      h('button', { class: 'btn small', 'data-role': 'bake-live', onclick: () => makeLive(bk) }, '🧍 Make her live again')),
    line);
}
