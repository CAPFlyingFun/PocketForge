// editor/liveModelPanel.ts
// ------------------------------------------------------------
// 🧍 Picking a LIVE 3D model for an object, and its settings.
//
// Where a model can come from:
//   📁 a .glb file (Meshy, Blender, the fire ants…)
//   ⬇️ the Character Builder's female / male bodies (downloaded from CCBS)
//   🌐 any web address
// …and where it's kept:
//   📦 ON THIS DEVICE ("My models"): saved once, used by every project,
//       works offline, nothing added to the project file. Best for big models.
//   📁 INSIDE THIS PROJECT: the project carries it (bigger project file).
//   🌐 FROM THE WEB EACH TIME (one-time): nothing saved; needs internet.
// An exported game always carries the models it uses inside it.
// ------------------------------------------------------------
import type { LitePaint, LitePiece, ModelLook, ObjectDef } from '../types';
import { LiveModels, DETAIL_LEVELS, LIVE_BODY_MOST } from '../live3d';
import { modelBytes } from '../modelBytes';
import { MODEL_PRESETS, download, findByUrl, forgetModel, keepModel, listModels, type KeptModel } from '../modelStore';
import { uid } from '../sample';
import { h, mount, pickFile, sheet, toast } from '../ui';
import { changed, editRoom, state } from './state';
import { roomView } from '../views';
import { viewPick } from './viewPick';
import { fillCcbsSection } from './ccbsPicker';
import { bodyControlsPanel } from './bodyControlsPanel';
import { BODY_CONTROL_LIST, PLAIN_CONTROLS, savedBodyControl } from '../ccbsControls';
import { codeName } from '../names';
import { idleFields, outfitNames } from './inspector';
import { outfitThumbPath } from '@ccbs/sarahlab/sarahLabTool';
import { assetUrl } from '@ccbs/assets/assets';
import { PIECE_LABEL, PIECE_ORDER, beardChoices, cutoutOf, eyeChoices, hairChoices, hairColourChoices, neckShapeOf, paintedStyles, pieceDials, takesNeckShape } from '../ccbsLive/liteChoices';
import { styleThumbPath } from '@ccbs/sarahlab/stylePictures';
import type { CcbsChange } from '../ccbsLive/ccbsActors';
import { PREVIEW_ID, setStudio } from './studioRef';
import { anatomyText } from '../bugMotion';
import { bakeCard, bakedCard } from './bakePanel';

/** One 3D drawer for the editor (pictures and model info). */
let studio: LiveModels | null = null;
function getStudio() {
  if (!studio) { studio = new LiveModels((look, asset) => modelBytes(state.project, look, asset), (msg) => toast(msg, 4000)); setStudio(studio); }
  return studio;
}

/**
 * 🧍 A node's own picture, made from its REAL model once it has loaded (Joshua, 2026-12-08: "why not show the real model
 * after it loads in?"). Models a sample or a lesson builds have no snapshot yet; the first time one is asked for, the
 * drawer loads the model, takes its picture and keeps it on the node (`thumb`), so the room, the Place button and the
 * node's card all show it. One try per node: a model that won't load keeps its stand-in.
 */
const pictured = new Set<string>();
export async function pictureOfNode(obj: ObjectDef): Promise<string | null> {
  const look = obj.sprite.model;
  if (!look || look.ccbs) return null;
  if (look.thumb) return look.thumb;
  if (pictured.has(obj.id)) return null;
  pictured.add(obj.id);
  try {
    look.thumb = await getStudio().picture(look, 96);
    changed('picture');
    return look.thumb;
  } catch { return null; }
}

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

// ============================================================
// The picker
// ============================================================

/** Choose a model for `obj` (or for a NEW object when obj is null). */
export async function openModelPicker(obj: ObjectDef | null) {
  const body = h('div', { class: 'model-picker' });
  const close = sheet(obj ? `🧍 Live 3D model for ${obj.name}` : '🧍 Live 3D models', body, { wide: true });
  const done = () => close();

  const refresh = async () => {
    const kept = await listModels();
    const inProject = state.project.assets.filter((a) => a.mime === 'model/gltf-binary');
    let estimate = '';
    try {
      const e = await navigator.storage?.estimate?.();
      if (e?.usage != null && e.quota) estimate = ` · this browser is using ${mb(e.usage)} of ${mb(e.quota)}`;
    } catch { /* fine */ }
    const keptUrls = new Set(kept.map((k) => k.url).filter(Boolean));

    mount(body,
      h('p', { class: 'hint' }, 'A live model is drawn fresh every frame: it turns to any direction and plays its animations smoothly. People (rigged humans like the Character Builder bodies) walk by themselves.'),

      h('div', { class: 'section-title' }, '🧍 Character Builder characters (live: clothes, belly, hair)'),
      (() => { const box = h('div'); fillCcbsSection(box, obj, done); return box; })(),

      h('div', { class: 'section-title' }, 'Add a model'),
      h('div', { class: 'grid-list' },
        h('button', {
          class: 'pick',
          onclick: async () => {
            const file = await pickFile(''); // (no filter: iPhone greys out .glb files otherwise)
            if (!file) return;
            const bytes = await file.arrayBuffer();
            if (new TextDecoder().decode(new Uint8Array(bytes, 0, 4)) !== 'glTF') { alert('That is not a .glb file.'); return; }
            const where = await askWhere(file.name, bytes.byteLength, false);
            if (!where) return;
            const look = await place(file.name.replace(/\.[^.]+$/, ''), new Blob([bytes]), where);
            await useLook(obj, look);
            done();
          },
        }, h('b', null, '📁 From a file (.glb)'), h('span', { class: 'hint tiny' }, 'Meshy, Blender, the fire ants…')),
        MODEL_PRESETS.map((p) => h('button', {
          class: 'pick',
          onclick: async () => {
            // (its own motion comes with it: 🐜 Bug motion, 🦖 built-in moves...)
            const own = (look: ModelLook): ModelLook => ({ ...look, ...structuredClone(p.look ?? {}) });
            const there = await findByUrl(p.url);
            if (there) { await useLook(obj, own(lookFrom(there.name, { keptId: there.id, url: there.url }))); done(); return; }
            const where = await askWhere(p.name, p.aboutMb * 1e6, true);
            if (!where) return;
            if (where === 'web') { await useLook(obj, own(lookFrom(p.name, { url: p.url }))); done(); return; }
            const blob = await downloading(p.name, p.url);
            if (!blob) return;
            await useLook(obj, own(await place(p.name, blob, where, p.url)));
            done();
          },
        }, h('b', null, `⬇️ ${p.name}${p.key.startsWith('ccbs') ? ' — plain model' : ''}`), h('span', { class: 'hint tiny' }, `${keptUrls.has(p.url) ? '✓ on this device · ' : `about ${p.aboutMb} MB · `}${p.note}${p.key.startsWith('ccbs') ? ' No clothes: for outfits, hair and belly use ＋ New female / male above.' : ''}`))),
        h('button', {
          class: 'pick',
          onclick: async () => {
            const url = prompt('Web address of a .glb file:')?.trim();
            if (!url) return;
            const name = decodeURIComponent(url.split('/').pop() || 'Model').replace(/\.[^.]+$/, '');
            const where = await askWhere(name, 0, true);
            if (!where) return;
            if (where === 'web') { await useLook(obj, lookFrom(name, { url })); done(); return; }
            const blob = await downloading(name, url);
            if (!blob) return;
            await useLook(obj, await place(name, blob, where, url));
            done();
          },
        }, h('b', null, '🌐 From a web address'), h('span', { class: 'hint tiny' }, 'Any .glb link (GitHub Pages, releases…)')),
      ),

      h('div', { class: 'section-title' }, `📦 On this device (My models)${estimate}`),
      kept.length
        ? h('div', { class: 'kept-list' }, kept.map((k) => keptRow(k, obj, done, refresh)))
        : h('p', { class: 'hint tiny' }, 'Nothing kept yet. Models kept here work in every project, even offline.'),

      inProject.length > 0 && h('div', { class: 'section-title' }, '📁 Inside this project'),
      inProject.length > 0 && h('div', { class: 'kept-list' }, inProject.map((a) => h('div', { class: 'kept-row' },
        h('span', null, a.name, h('span', { class: 'hint tiny' }, ` · ${mb((a.dataUrl.length * 3) / 4)}`)),
        h('button', { class: 'btn small', onclick: async () => { await useLook(obj, lookFrom(a.name.replace(/\.[^.]+$/, ''), { assetId: a.id })); done(); } }, 'Use'),
      ))),
    );
  };
  await refresh();
}

function keptRow(k: KeptModel, obj: ObjectDef | null, done: () => void, refresh: () => void) {
  const used = state.project.objects.filter((o) => o.sprite.model?.keptId === k.id).map((o) => o.name);
  return h('div', { class: 'kept-row' },
    h('span', null, k.name, h('span', { class: 'hint tiny' }, ` · ${mb(k.size)}${k.shared ? ' · 🧍 one copy, shared with the live character' : k.url ? ' · 🌐 can re-download' : ''}${used.length ? ` · used by ${used.join(', ')}` : ''}`)),
    h('button', { class: 'btn small', onclick: async () => { await useLook(obj, lookFrom(k.name, { keptId: k.id, url: k.url })); done(); } }, 'Use'),
    h('button', {
      class: 'btn small danger',
      onclick: async () => {
        if (!confirm(`Remove "${k.name}" from this device?${used.length ? `\n(${used.join(', ')} use it${k.url ? ' — it will download again when needed' : ' and will lose it'})` : ''}`)) return;
        await forgetModel(k.id);
        refresh();
      },
    }, '🗑'),
  );
}

type Where = 'device' | 'project' | 'web';

/** Ask where to keep a model. */
function askWhere(name: string, bytes: number, fromWeb: boolean): Promise<Where | null> {
  return new Promise((resolve) => {
    let picked: Where | null = null;
    const choose = (w: Where) => { picked = w; close(); };
    let close: () => void = () => {};
    const big = bytes > 8e6;
    close = sheet(`Where should "${name}" live?`, h('div', { class: 'grid-list' },
      h('button', { class: 'pick', onclick: () => choose('device') },
        h('b', null, '📦 Keep on this device' + (big || fromWeb ? ' (recommended)' : '')),
        h('span', { class: 'hint tiny' }, 'Saved once, works in every project and offline. The project only remembers which model it is.')),
      h('button', { class: 'pick', onclick: () => choose('project') },
        h('b', null, '📁 Inside this project'),
        h('span', { class: 'hint tiny' }, `The project carries the model${bytes ? ` (+${mb(bytes)})` : ''}.${big ? ' Big: the project may be too large to autosave.' : ''}`)),
      fromWeb && h('button', { class: 'pick', onclick: () => choose('web') },
        h('b', null, '🌐 From the web each time (one-time)'),
        h('span', { class: 'hint tiny' }, 'Nothing is saved. Downloads when the game starts; needs internet.')),
    ), { onClose: () => resolve(picked) });
  });
}

/** Download with a progress sheet. */
async function downloading(name: string, url: string): Promise<Blob | null> {
  const line = h('p', null, 'Starting…');
  const close = sheet(`⬇️ ${name}`, h('div', null, line));
  try {
    const blob = await download(url, (share, got) => { line.textContent = share >= 0 ? `${Math.round(share * 100)}% · ${got.toFixed(1)} MB` : `${got.toFixed(1)} MB`; });
    close();
    return blob;
  } catch (err) {
    close();
    alert(`Couldn't download ${name}:\n${(err as Error).message}`);
    return null;
  }
}

/** Save the model where it was asked to go; returns the look that points at it. */
async function place(name: string, blob: Blob, where: Where, url?: string): Promise<ModelLook> {
  if (where === 'device') {
    try {
      const k = await keepModel(name, blob, url);
      return lookFrom(name, { keptId: k.id, url });
    } catch (err) {
      toast(`This device wouldn't keep it (${(err as Error).message}) — putting it in the project instead.`, 4000);
    }
  }
  const dataUrl = await new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).replace(/^data:[^;]*;/, 'data:model/gltf-binary;'));
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
  const asset = { id: uid(), name: name + '.glb', mime: 'model/gltf-binary', dataUrl };
  state.project.assets.push(asset);
  return lookFrom(name, { assetId: asset.id, url });
}

function lookFrom(name: string, from: Pick<ModelLook, 'assetId' | 'keptId' | 'url'>): ModelLook {
  // (🎥 a new model follows its room's -- or the game's -- camera angle: views.ts)
  return { name, ...from, elevation: state.project.settings.view3d ?? 0, inheritView: true, yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [] };
}

/** Put the look on the object (or a new object), learn what's in the model, take its picture. */
async function useLook(obj: ObjectDef | null, look: ModelLook) {
  const p = state.project;
  if (!obj) {
    const base = look.name.replace(/[^\w]+/g, '') || 'Model';
    let name = base;
    for (let n = 2; p.objects.some((o) => o.name === name); n++) name = base + n;
    obj = { id: uid(), name, sprite: { shape: 'model', color: '#ffffff', w: 64, h: 128, mask: { kind: 'precise' } }, events: [] };
    p.objects.push(obj);
    state.tool = 'place';
  }
  const old = obj.sprite.model;
  // Keep the camera settings when only the model changes (not its turn: that's the model's own).
  if (old) Object.assign(look, { elevation: old.elevation, inheritView: old.inheritView, zoom: old.zoom, light: old.light, detail: old.detail });
  obj.sprite.model = look;
  obj.sprite.shape = 'model';
  state.selectedObjectId = obj.id;
  state.tab = 'object';
  const wait = h('p', null, `Loading ${look.name}… (the first time it also works out its lighter copies)`);
  const close = sheet('🧍 Loading model', wait);
  try {
    const info = await getStudio().info(look);
    look.human = info.human;
    look.anims = [...new Set([...info.clips, ...(info.human ? ['walk', 'run', 'stand'] : [])])];
    // A new box takes the model's shape as the camera sees it: its longer side 112 px (GAME TUNING).
    if (!old) { obj.sprite.w = obj.sprite.h = 112; await fitBox(obj); }
    look.thumb = await getStudio().picture(look);
    close();
    toast(`${obj.name}: ${info.triangles.toLocaleString()} triangles${info.clips.length ? ` · ${info.clips.length} animations` : ''}${info.human ? ' · walks like a person' : ''}${state.tool === 'place' ? ' — tap the scene to place it' : ''}`, 4500);
  } catch (err) {
    close();
    alert(`That model didn't load:\n${(err as Error).message}`);
  }
  changed('all');
}

// ============================================================
// The settings card (in the Object tab)
// ============================================================

export async function fillModelSettings(slot: HTMLElement, obj: ObjectDef) {
  const look = obj.sprite.model!;
  if (look.ccbs) { fillCharacterSettings(slot, obj); return; }
  const where = look.assetId ? '📁 inside this project' : look.keptId ? '📦 kept on this device' : '🌐 from the web each time';
  const info = h('div', { class: 'hint tiny' }, 'Reading the model…');
  const pic = h('img', { class: 'sheet-thumb model-thumb', src: look.thumb ?? '', alt: '' });
  let timer = 0;
  const repicture = () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      try { look.thumb = await getStudio().picture(look); pic.src = look.thumb; changed('picture'); } catch { /* shown by info */ }
    }, 250);
  };
  const set = (patch: Partial<ModelLook>, picture = true) => { Object.assign(look, patch); changed('scene'); if (picture) repicture(); };

  const hideBox = h('div', { class: 'hide-parts' });
  const shapeBox = h('div', { class: 'shape-box' });
  // (the Character Builder's body used as a plain model: no clothes -- offered as a live character instead)
  // (only the Character Builder's two bodies: any model of the catalogue was told so -- an ant, a dodo, a spider: found
  // playtesting)
  const builderBody = MODEL_PRESETS.find((pr) => pr.key.startsWith('ccbs-') && (pr.url === look.url || pr.name === look.name));
  mount(slot,
    // 🧊 a baked character: her layers, bake again, live again (editor/bakePanel.ts)
    look.baked ? bakedCard(obj, getStudio, async (bk) => { const m = await import('./ccbsPicker'); m.liveFrom(obj, bk); }) : builderBody && h('div', { class: 'card live-hint' },
      h('b', null, '👗 This is the Character Builder’s body as a plain 3D model'),
      h('p', { class: 'hint tiny' }, 'A plain model has no clothes, hair or face options — just its body shapes. Make it a live character to get CCBS Lite: outfits (and 🎨 your own painted ones), hair, eyes, belly, pregnant… Camera, zoom and idle motion are kept.'),
      h('button', { class: 'btn', onclick: async () => { const m = await import('./ccbsPicker'); m.makeLive(obj, builderBody.key === 'ccbs-male'); } }, `🧍 Make it a live ${builderBody.key === 'ccbs-male' ? 'male' : 'female'} character`),
    ),
    h('div', { class: 'sheet-info' },
      plainPreview(obj, pic),
      h('div', null,
        h('div', null, h('b', null, look.name), h('span', { class: 'hint tiny' }, ` · ${where}`)),
        h('div', { class: 'hint tiny' }, 'Live, as it will look: turn it with the slider under it (or tap it).'),
        info,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => openModelPicker(obj) }, '🔄 Change model…'),
          // 🦴 its bones, seen and named (Phase 6: editor/boneEditor.ts, loaded when first opened)
          h('button', { class: 'btn small', 'data-role': 'open-bone-editor', onclick: async () => { const m = await import('./boneEditor'); await m.openBoneEditor(obj, getStudio()); } }, '🦴 Bones…'),
        ),
      ),
    ),
    row('Camera', cameraPick(obj, look, (patch) => set(patch))),
    // (which way is its front, any angle: 0 as made -- a glTF faces you)
    (() => {
      const v = ((((look.yaw ?? 0) + 180) % 360) + 360) % 360 - 180;
      const out = h('span', { class: 'hint tiny' }, ` ${v}°`);
      return row('Model turn', h('span', { class: 'turn-cam' }, h('input', { type: 'range', min: -180, max: 180, step: 5, value: v, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = ` ${n}°`; set({ yaw: n }); } }), out));
    })(),
    (() => {
      const v = look.toCamera ?? 0;
      const out = h('span', { class: 'hint tiny' }, ` ${v}°`);
      return row('Turn to camera', h('span', { class: 'turn-cam' }, h('input', { type: 'range', min: -90, max: 90, step: 5, value: v, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = ` ${n}°`; set({ toCamera: n || undefined }); } }), out));
    })(),
    row('Zoom', h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: look.zoom, oninput: (e: Event) => set({ zoom: Number((e.target as HTMLInputElement).value) }) })),
    row('Light', h('input', { type: 'range', min: 0.3, max: 2, step: 0.05, value: look.light, oninput: (e: Event) => set({ light: Number((e.target as HTMLInputElement).value) }) })),
    row('Detail', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; set({ detail: v === 'auto' ? 'auto' : Number(v) }, false); } },
      h('option', { value: 'auto', selected: look.detail === 'auto' }, 'Auto (by size on screen)'),
      DETAIL_LEVELS.map((d) => h('option', { value: d, selected: look.detail === d }, `${d}% of its triangles`)))),
    shapeBox,
    hideBox,
    h('div', { class: 'card' }, h('div', { class: 'section-title' }, '🧍 Idle motion'), idleFields(look, 'object', {})),
    stepCard(obj, look, () => { changed('scene'); }),
    bugCard(look, () => { changed('scene'); }),
    movesCard(look, () => { changed('all'); }),
    h('p', { class: 'hint tiny' }, 'It faces the way it moves (or its angle once you set one). Animations: pick them in "Play animation" — blank = automatic (walk when moving, stand when still).'),
  );

  try {
    const m = await getStudio().info(look);
    info.textContent = `${m.triangles.toLocaleString()} triangles · ${m.clips.length ? `animations: ${m.clips.join(', ')}` : 'no animations'}${m.human ? ' · 🚶 a two-legged skeleton' : ''}`;
    if (m.human) {
      mount(hideBox,
        h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: look.human !== false, onchange: (e: Event) => set({ human: (e.target as HTMLInputElement).checked }) }),
          ' Walk it on two legs (the Character Builder\'s walk: a person, a bird…)'),
      );
    }
    // ITS SHAPES: the Character Builder body's belly and bust, and every shape key the model has
    if (m.shapes.length) {
      const slider = (label: string, value: number, min: number, max: number, step: number, unit: string, apply: (v: number) => void) => {
        const out = h('span', { class: 'hint tiny' }, `${value}${unit}`);
        return h('label', { class: 'field' }, h('span', null, label, ' ', out), h('input', {
          type: 'range', min, max, step, value,
          oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = `${v}${unit}`; apply(v); },
        }));
      };
      const builder = m.shapes.includes('belly') && m.shapes.includes('belly200');
      if (builder) {
        const code = codeName(obj.name);
        shapeBox.append(
          h('div', { class: 'hint tiny' }, 'Character Builder body (its file is 100% pregnant):'),
          slider('Belly', look.belly ?? 100, 0, 200, 1, '%', (v) => set({ belly: v })),
          slider('Bust size', look.bust ?? 0, -100, 100, 1, '', (v) => set({ bust: v })),
          // the builder's own controls its file has shapes for, by its own rules (src/ccbsBody.ts)
          bodyControlsPanel(PLAIN_CONTROLS.filter((c) => c.key !== 'breastSize'), {
            get: (c) => look.body?.[c.key] ?? c.fallback,
            set: (c, v) => {
              const next = { ...(look.body ?? {}) };
              if (v === c.fallback) delete next[c.key]; else next[c.key] = v;
              set({ body: Object.keys(next).length ? next : undefined });
            },
            codeName: (c) => `${code}.body.${c.key}`,
          }),
          h('p', { class: 'hint tiny' }, 'The builder’s own numbers and rules. The rest of its controls (height, milk, baby weight, firmness…) need a live character: 🧍 Make it a live character above.'),
          liveBodyCard(look, set),
        );
      }
      const shapes = look.shapes ?? {};
      // (the builder's own shapes are its belly, bust and controls above: only another model's are listed raw)
      const list = builder ? [] : m.shapes;
      if (list.length) {
        shapeBox.append(h('details', { class: 'shape-list' },
          h('summary', null, `Shape keys (${list.length})`),
          list.map((n) => slider(n, shapes[n] ?? 0, 0, 1, 0.01, '', (v) => {
            const next = { ...(look.shapes ?? {}) };
            if (v) next[n] = v; else delete next[n];
            set({ shapes: next });
          })),
        ));
      }
    }
    if (m.materials.length > 1) {
      const hidden = new Set(look.hide ?? []);
      hideBox.append(h('div', { class: 'hint tiny' }, 'Parts shown:'), h('div', { class: 'chips' }, m.materials.map((name) => h('label', { class: 'check chip' },
        h('input', {
          type: 'checkbox', checked: !hidden.has(name),
          onchange: (e: Event) => {
            if ((e.target as HTMLInputElement).checked) hidden.delete(name); else hidden.add(name);
            set({ hide: [...hidden] });
          },
        }), ' ' + name))));
    }
  } catch (err) {
    info.textContent = `⚠️ ${(err as Error).message}`;
  }
}

/** A Character Builder character's settings: camera and size; her look is the builder's. */
function fillCharacterSettings(slot: HTMLElement, obj: ObjectDef) {
  const look = obj.sprite.model!;
  const preview = livePreview(obj);
  // (camera, turn, zoom, light: her picture in the scene taken again at once)
  const set = (patch: Partial<ModelLook>) => { Object.assign(look, patch); changed('scene'); preview.again(); };
  mount(slot,
    h('div', { class: 'sheet-info' },
      preview.el,
      h('div', null,
        h('div', null, h('b', null, look.name), h('span', { class: 'hint tiny' }, ' · 🧍 Character Builder, live')),
        h('div', { class: 'hint tiny' }, 'Drawn live by the Character Builder, as she’ll look in the game. Change her below (turn her with the slider under her, or tap her).'),
        h('button', { class: 'btn small', onclick: () => openModelPicker(obj) }, '🔄 Change character…'),
      ),
    ),
    characterOptions(obj, preview.tell),
    // 🧊 baked onto her full body: light enough for many (editor/bakePanel.ts)
    bakeCard(obj, getStudio, async () => {
      const c = look.ccbs!, { lookBook } = await import('../ccbsLive/ccbsActors');
      return { book: lookBook(c), name: c.name, outfit: c.paint ? undefined : c.outfit, belly: c.belly, bust: c.bust };
    }),
    h('div', { class: 'card' }, h('div', { class: 'section-title' }, '🧍 Idle motion'), idleFields(look, 'object', { ccbs: true })),
    row('Camera', cameraPick(obj, look, (patch) => set(patch))),
    (() => {
      const v = look.toCamera ?? 0;
      const out = h('span', { class: 'hint tiny' }, ` ${v}°`);
      return row('Turn to camera', h('span', { class: 'turn-cam' }, h('input', { type: 'range', min: -90, max: 90, step: 5, value: v, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = ` ${n}°`; set({ toCamera: n || undefined }); } }), out));
    })(),
    row('Zoom', h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: look.zoom, oninput: (e: Event) => set({ zoom: Number((e.target as HTMLInputElement).value) }) })),
    row('Light', h('input', { type: 'range', min: 0.3, max: 2, step: 0.05, value: look.light, oninput: (e: Event) => set({ light: Number((e.target as HTMLInputElement).value) }) })),
    h('p', { class: 'hint tiny' }, 'She walks when she moves and stands when she stops (or "Play animation" walk / stand). Each copy of her in a game runs her whole room, like Galaxy Defenders’ heroine: best for main characters.'),
  );
}

/**
 * 🫀 LIVE BODY (the builder's body as a plain model): her insides run hidden, so her baby's kicks show on her belly
 * (ccbsLive/liveBody.ts). ONLY WHILE A GAME PLAYS: this setting is where each copy starts, and the preview here stays a
 * still body (Joshua, 2026-12-02: "live in game only, preview is not live even if you have it on as that's a settings,
 * and needs to be code-able" -- it opened as the box was ticked, and each one let go stayed in memory).
 */
function liveBodyCard(look: ModelLook, set: (patch: Partial<ModelLook>, picture?: boolean) => void): HTMLElement {
  const line = h('span', { class: 'hint tiny', 'data-role': 'live-body-state' }, '');
  const say = () => {
    line.textContent = look.liveBody ? 'On: it starts when the game plays (the preview here stays a still body).' : 'Off: a still body, the lightest.';
  };
  say();
  const box = h('div', { class: 'card live-body', 'data-role': 'live-body' },
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!look.liveBody, 'data-role': 'live-body-on', onchange: (e: Event) => { set({ liveBody: (e.target as HTMLInputElement).checked || undefined }, false); say(); preg.hidden = touch.hidden = !look.liveBody; } }),
      h('b', null, ' 🫀 Live body: her baby’s kicks show on her belly')),
    h('p', { class: 'hint tiny' }, 'Runs the Character Builder’s own room for her insides (her baby, womb and springs), hidden and never drawn — as Galaxy Defenders does. Only while the game plays: this is where she starts, and it’s let go the moment the game stops, she’s destroyed or it’s turned off. Kicks follow her week, which comes from her belly: they show from about 40%. Heavier than a still body: at most ' + LIVE_BODY_MOST + ' at once on this device (1 on a phone, 2 on a computer), so keep it for your main character. In code: self.liveBody = true / false turns it on or off, self.kicks is how many show now (0–3). Block: 🫀 Live body on / off.'),
    line);
  const preg = h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: look.pregnant !== false, onchange: (e: Event) => set({ pregnant: (e.target as HTMLInputElement).checked ? undefined : false }, false) }),
    ' Pregnant (no kicks while she isn’t; the Pregnant block changes it in the game)');
  // ✋ her hand to a kick, and how often (GDM's moods)
  const MOODS: [NonNullable<ModelLook['kickMood']>, string, string][] = [
    ['auto', 'Auto', 'By what she is doing: Relaxed standing still, Balanced walking, Busy running'],
    ['relaxed', 'Relaxed', 'Every kick: a hand, and a look down 3 times in 4'],
    ['balanced', 'Balanced', 'Half the kicks: a hand, and a look down half the time'],
    ['busy', 'Busy', '3 kicks in 10: a hand, and a look down half the time (never while she runs)'],
  ];
  const moodNow = () => look.kickMood ?? 'auto';
  const moodRow = h('div', { class: 'pts-seg kick-mood', role: 'group', 'aria-label': 'Her mood' },
    MOODS.map(([v, words, title]) => h('button', {
      type: 'button', title, class: v === moodNow() ? 'on' : '', 'data-mood': v,
      onclick: () => {
        set({ kickMood: v === 'auto' ? undefined : v }, false);
        for (const b of moodRow.querySelectorAll('button')) b.classList.toggle('on', b.getAttribute('data-mood') === moodNow());
      },
    }, words)));
  const touch = h('div', { class: 'kick-touch', 'data-role': 'kick-touch' },
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: look.kickTouch !== false, 'data-role': 'kick-touch-on', onchange: (e: Event) => { set({ kickTouch: (e.target as HTMLInputElement).checked ? undefined : false }, false); moodRow.hidden = look.kickTouch === false; } }),
      h('b', null, ' ✋ Hand to the kick')),
    h('p', { class: 'hint tiny' }, 'As in Galaxy Defenders: she notices, and 3–7 s later her hand goes to it (her other hand too, now and then, opposite it) and rests 3–7 s; sometimes she looks down at it, and lets go as she looks back up. Her mood says how often:'),
    moodRow,
    h('p', { class: 'hint tiny' }, 'In code: self.kickMood = "busy" (auto, relaxed, balanced, busy), self.kickTouch = false, self.handsOnBelly (0–2). Event: 🫀 When her baby kicks.'));
  moodRow.hidden = look.kickTouch === false;
  preg.hidden = touch.hidden = !look.liveBody;
  box.append(preg, touch);
  return box;
}

/** A plain model, live: its own camera, idle motion and animation, turned 45° a tap (its still picture until it's in). */
const PLAIN_PREVIEW_ID = -7002;
function plainPreview(obj: ObjectDef, still: HTMLElement): HTMLElement {
  const studio = getStudio();
  const W = 108, H = 180;
  const canvas = h('canvas', { class: 'ccbs-preview-canvas', width: W * 2, height: H * 2 }) as HTMLCanvasElement;
  let dir = 0, last = performance.now(), shown = false;
  // (turned by the slider under it, any angle; a tap turns it 45°)
  const out = h('span', { class: 'hint tiny' }, ' 0°');
  const turn = h('input', { type: 'range', min: 0, max: 359, step: 1, value: 0, oninput: (e: Event) => { dir = Number((e.target as HTMLInputElement).value); out.textContent = ` ${dir}°`; } }) as HTMLInputElement;
  const view = h('div', { class: 'ccbs-preview plain-preview', onclick: () => { dir = (dir + 45) % 360; turn.value = String(dir); out.textContent = ` ${dir}°`; } }, still, canvas);
  const el = h('div', { class: 'preview-turn' }, view, h('label', { class: 'preview-turn-row' }, h('span', { class: 'hint tiny' }, '↻'), turn, out));
  canvas.hidden = true;
  const g = canvas.getContext('2d')!;
  const tick = () => {
    if (!el.isConnected && shown) return;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // (while the game plays it has the 3D drawer)
    if (!document.querySelector('.play-overlay, .bone-editor') && obj.sprite.model && !obj.sprite.model.ccbs) {
      const look = obj.sprite.model;
      const cell = studio.frame([{ id: PLAIN_PREVIEW_ID, look, pxW: W * 2, pxH: H * 2, dir, pace: 0, anim: '', playing: true, rate: 1, idleW: 1 }], dt).get(PLAIN_PREVIEW_ID);
      if (cell) {
        g.clearRect(0, 0, canvas.width, canvas.height);
        g.drawImage(studio.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, canvas.width, canvas.height);
        if (!shown) { shown = true; canvas.hidden = false; still.hidden = true; }
      }
    }
    if (el.isConnected || !shown) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // (its tab redrawn before it's on screen: stop when it never shows up)
  setTimeout(() => { if (!el.isConnected) shown = true; }, 3000);
  return el;
}

// ============================================================
// THE LIVE PREVIEW: the character drawn by her own Character Builder room in
// the Object tab, so what's set here shows at once (as in CCBS). One at a
// time; let go when the tab shows something else or a game is playing (a game
// runs its own room). Her picture in the scene is taken from it.
// ============================================================
let previewRun = 0;
let previewKey = '';
/** Her CCBS Lite choices as the preview last had them (to tell her room what an undo changed). */
let previewLook = '';

/** What changed in her CCBS Lite choices since `before` (JSON), as the room is told it; null if nothing. */
function lookChange(before: string, now: ModelLook['ccbs'] | undefined): CcbsChange | null {
  if (!before || !now || JSON.stringify(now) === before) return null;
  const was = JSON.parse(before) as NonNullable<ModelLook['ccbs']>;
  const ch: CcbsChange = {};
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (!same(was.belly, now.belly) && now.belly !== undefined) ch.belly = now.belly;
  if (!same(was.bust, now.bust)) ch.bust = now.bust ?? 0;
  if (!same(was.pregnant, now.pregnant) && now.pregnant !== undefined) ch.pregnant = now.pregnant;
  if (!same(was.paint, now.paint)) ch.paint = now.paint ?? null;
  if (!same(was.outfit, now.outfit) && !now.paint) ch.outfit = now.outfit ?? 'her own';
  const wh = was.head ?? {}, nh = now.head ?? {};
  if (!same(wh.hair, nh.hair)) ch.hair = nh.hair ?? '';
  if (!same(wh.hairColour, nh.hairColour)) ch.hairColour = nh.hairColour ?? '';
  if (!same(wh.eyes, nh.eyes)) ch.eyes = nh.eyes ?? '';
  if (!same(wh.beard, nh.beard)) ch.beard = nh.beard ?? 'none';
  return Object.keys(ch).length ? ch : null;
}

function livePreview(obj: ObjectDef): { el: HTMLElement; tell: (ch: CcbsChange) => void; again: () => void } {
  const run = ++previewRun;
  const studio = getStudio();
  // (another object's character is let go; this one's, drawn again after the tab was redrawn, is kept as it is)
  const key = `${obj.id}:${obj.sprite.model?.ccbs?.name}`;
  // (another character: the last one's room, live or put aside, is let go at once -- one room at a time)
  if (previewKey !== key) { studio.ccbsDrop(PREVIEW_ID); studio.ccbsDropSpares(); previewKey = key; }
  // (the same character drawn again after ↶ undo / ↷ redo changed her: her room is told what changed)
  else { const ch = lookChange(previewLook, obj.sprite.model?.ccbs); if (ch) studio.ccbsChange(PREVIEW_ID, obj.sprite.model!, ch); }
  previewLook = JSON.stringify(obj.sprite.model?.ccbs ?? null);
  const W = 108, H = 180;
  const canvas = h('canvas', { class: 'ccbs-preview-canvas', width: W * 2, height: H * 2 }) as HTMLCanvasElement;
  const note = h('div', { class: 'ccbs-preview-note' }, 'Starting the Character Builder…');
  let dir = 300; // (her three-quarter front)
  // (turned by the slider under it, any angle; a tap turns her 45°)
  const out = h('span', { class: 'hint tiny' }, ` ${dir}°`);
  const turn = h('input', { type: 'range', min: 0, max: 359, step: 1, value: dir, oninput: (e: Event) => { dir = Number((e.target as HTMLInputElement).value); out.textContent = ` ${dir}°`; } }) as HTMLInputElement;
  const pane = h('div', { class: 'ccbs-preview', onclick: () => { dir = (dir + 45) % 360; turn.value = String(dir); out.textContent = ` ${dir}°`; } }, canvas, note);
  const el = h('div', { class: 'preview-turn' }, pane, h('label', { class: 'preview-turn-row' }, h('span', { class: 'hint tiny' }, '↻'), turn, out));
  const look = obj.sprite.model!;
  const view = (): ModelLook => ({ ...look, elevation: 0, yaw: 0, zoom: 1, light: look.light });
  const started = performance.now();
  let last = performance.now(), wasReady = false, paused = false;
  // (when to take her picture for the scene again: soon after a change, and again as clothes or hair finish loading)
  let snaps: number[] = [];
  const g = canvas.getContext('2d')!;
  const tick = () => {
    if (run !== previewRun) return;
    // Another object chosen: her room is put aside, not let go -- choosing her again shows her at once.
    if (!el.isConnected && performance.now() - started > 2000) { previewRun++; studio.ccbsLend(PREVIEW_ID); return; }
    // While the game plays it has her room (▶ Play hands it over; it comes back when the game stops).
    const playing = !!document.querySelector('.play-overlay');
    if (playing) {
      if (!paused) { paused = true; note.textContent = 'In the game ▶'; note.hidden = false; }
      requestAnimationFrame(tick);
      return;
    }
    paused = false;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const cells = studio.frame([{ id: PREVIEW_ID, look: view(), pxW: W * 2, pxH: H * 2, dir, pace: 0, anim: 'stand', playing: true, rate: 1 }], dt);
    const cell = cells.get(PREVIEW_ID);
    const status = studio.ccbsStatus(PREVIEW_ID);
    if (cell) {
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(studio.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, canvas.width, canvas.height);
      // (the builder's own word when it couldn't put her clothes on stays under her)
      const said = studio.ccbsNote(PREVIEW_ID);
      if (said.startsWith('⚠️')) { note.textContent = said; note.hidden = false; } else note.hidden = true;
      if (!wasReady) { wasReady = true; snaps = [now + 300, now + 2000, now + 5000]; }
      // Her picture in the scene and the object list: taken from the preview after a change, and again as it settles.
      if (snaps.length && now > snaps[0]) { snaps = snaps.filter((t) => t > now); snapThumb(); }
    } else if (status !== 'loading' && status !== 'ready') {
      note.textContent = `⚠️ ${status}`;
    } else {
      const said = studio.ccbsNote(PREVIEW_ID);
      note.textContent = said.startsWith('⚠️') ? said : `Loading her… ${Math.round((now - started) / 1000)} s${said && said !== 'ready' ? ` (${said})` : ''}`;
    }
    requestAnimationFrame(tick);
  };
  // Her picture in the scene: as the game will show her (from the side, her camera, facing right), once dressed.
  const snapThumb = () => {
    const s = obj.sprite, k = 160 / Math.max(s.w, s.h);
    const w = Math.max(8, Math.round(s.w * k)), h = Math.max(8, Math.round(s.h * k));
    const cell = studio.frame([{ id: PREVIEW_ID, look, pxW: w, pxH: h, dir: 0, pace: 0, anim: 'stand', playing: false, rate: 1 }], 0).get(PREVIEW_ID);
    if (!cell) return;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d')!.drawImage(studio.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, w, h);
    look.thumb = out.toDataURL('image/png');
    changed('picture');
  };
  // (a change: her picture at once, then as clothes, hair or a belly finish -- a few seconds on a phone)
  const again = () => { const t = performance.now(); snaps = [snaps[0] && snaps[0] < t + 250 ? snaps[0] : t + 250, t + 1200, t + 3000, t + 6000, t + 10000]; };
  requestAnimationFrame(tick);
  return {
    el,
    tell: (ch) => { studio.ccbsChange(PREVIEW_ID, view(), ch); previewLook = JSON.stringify(look.ccbs ?? null); again(); },
    again,
  };
}

/**
 * A live character's own options, laid over her save as the game starts: an outfit of the Character Builder's
 * (pictures from its site), her belly, bust and whether she's pregnant. Blocks change them while she plays.
 */
function characterOptions(obj: ObjectDef, tell: (ch: CcbsChange) => void = () => {}) {
  const c = obj.sprite.model!.ccbs!;
  const saved = (c.book as { characters?: { name: string; body?: { bump?: number; pregnancy?: { pregnant?: boolean } } }[] }).characters?.find((x) => x.name === c.name)?.body;
  const set = (patch: Partial<typeof c>) => { Object.assign(c, patch); changed('scene'); };
  const slider = (label: string, value: number, min: number, max: number, unit: string, apply: (v: number) => void) => {
    const out = h('span', { class: 'hint tiny' }, ` ${value}${unit}`);
    return h('label', { class: 'field' }, h('span', null, label, out), h('input', {
      type: 'range', min, max, step: 1, value,
      oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = ` ${v}${unit}`; apply(v); },
    }));
  };
  const outfitName = () => (c.paint && Object.keys(c.paint).length ? '🎨 Made here' : c.outfit ?? (c.male ? 'His own' : 'Her own'));
  const outfitLabel = h('b', null, outfitName());
  const head = () => (c.head ??= {});
  const choose = (label: string, choices: [string, string][], value: string | undefined, apply: (v: string) => void) =>
    h('label', { class: 'field' }, h('span', null, label), h('select', {
      onchange: (e: Event) => apply((e.target as HTMLSelectElement).value),
    }, choices.map(([v, name]) => h('option', { value: v, selected: (value ?? '') === v }, name))));
  const swatches = (label: string, choices: [string, string][], value: string | undefined, apply: (v: string) => void) => {
    const row = h('div', { class: 'swatch-row' });
    const draw = (now: string) => mount(row, choices.map(([v, name]) => h('button', {
      class: 'swatch' + (now === v ? ' on' : ''), title: name, 'aria-label': name,
      style: v ? `background:${v}` : '',
      onclick: () => { apply(v); draw(v); },
    }, v ? '' : '↺')));
    draw(value ?? '');
    return h('div', { class: 'field' }, h('span', null, label), row);
  };
  return h('div', { class: 'card ccbs-options' },
    h('div', { class: 'section-title' }, '👗 Character options'),
    h('div', { class: 'field' }, h('span', null, 'Outfit'), h('div', null, outfitLabel, ' ',
      h('button', { class: 'btn small', onclick: () => pickOutfit(!!c.male, c.outfit, !c.fresh, (name) => { set({ outfit: name || undefined, paint: undefined }); tell({ outfit: name ?? 'her own' }); outfitLabel.textContent = outfitName(); }, (paint) => { set({ paint, outfit: undefined }); tell({ paint }); outfitLabel.textContent = outfitName(); }) }, '👕 Change…'),
      ' ',
      h('button', { class: 'btn small', onclick: () => paintSheet(c, (paint) => { set({ paint: paint ?? undefined, ...(paint ? { outfit: undefined } : {}) }); tell({ paint }); outfitLabel.textContent = outfitName(); }) }, '🎨 Make my own…'))),
    h('div', { class: 'section-title small' }, '💇 Head'),
    choose('Hairstyle', hairChoices(!!c.male), c.head?.hair, (v) => { head().hair = v || undefined; changed('scene'); tell({ hair: v }); }),
    swatches('Hair colour', hairColourChoices(), c.head?.hairColour, (v) => { head().hairColour = v || undefined; changed('scene'); tell({ hairColour: v }); }),
    swatches('Eye colour', eyeChoices(), c.head?.eyes, (v) => { head().eyes = v || undefined; changed('scene'); tell({ eyes: v }); }),
    c.male && choose('Facial hair', beardChoices(), c.head?.beard ?? 'none', (v) => { head().beard = v; changed('scene'); tell({ beard: v }); }),
    !c.male && h('div', { class: 'section-title small' }, '🤰 Body'),
    !c.male && slider('Belly', c.belly ?? saved?.bump ?? 0, 0, 200, '%', (v) => { set({ belly: v }); tell({ belly: v }); }),
    !c.male && slider('Bust size', c.bust ?? 0, -100, 100, '', (v) => { set({ bust: v }); tell({ bust: v }); }),
    // every one of the builder's body controls (his: his build and walk), told to her room as its own sliders are
    bodyControlsPanel(BODY_CONTROL_LIST.filter((k) => k.key !== 'breastSize' && (!c.male || k.group === 'build' || k.group === 'walk')), {
      get: (k) => c.body?.[k.key] ?? savedBodyControl(c, k.key) ?? k.fallback,
      set: (k, v) => { c.body = { ...(c.body ?? {}), [k.key]: v }; changed('scene'); tell({ body: { [k.key]: v } }); },
      codeName: (k) => `${codeName(obj.name)}.body.${k.key}`,
    }),
    !c.male && h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: c.pregnant ?? !!saved?.pregnancy?.pregnant, onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; set({ pregnant: on }); tell({ pregnant: on }); } }),
      h('span', null, 'Pregnant (her babies, kicks and birth in the builder)')),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!c.remember, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) c.remember = true; else delete c.remember; changed('scene'); } }),
      h('span', null, '💾 Remember her changes between plays (belly, outfit, hair… saved on this device)')),
    h('p', { class: 'hint tiny' }, 'CCBS Lite: these start the character that way in the game (painted outfits only — no cloth to simulate). The Character blocks (wear outfit, set belly, grow belly, set hairstyle… — each can change this character or another node’s) change them while the game plays, as the builder does.'),
  );
}

/** The Character Builder's outfits, with their card pictures from its site. */
function pickOutfit(male: boolean, current: string | undefined, own: boolean, done: (name: string | undefined) => void, wearPiece?: (paint: LitePaint) => void) {
  const close = sheet('👕 Outfit', h('div', null,
    h('div', { class: 'grid-list outfit-grid' },
      own && h('button', { class: 'pick' + (!current ? ' on' : ''), onclick: () => { close(); done(undefined); } }, h('b', null, male ? 'His own (as saved)' : 'Her own (as saved)')),
      outfitNames(male).map((name) => h('button', { class: 'pick outfit-pick' + (current === name ? ' on' : ''), onclick: () => { close(); done(name); } },
        h('img', { src: assetUrl(outfitThumbPath(name)), alt: '', loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).style.visibility = 'hidden') }),
        h('span', null, name))),
    ),
    // 🩱 the builder's painted one-pieces (the catsuit…), each a whole outfit -- their options in 🎨 Make my own
    !male && wearPiece && h('div', null,
      h('div', { class: 'section-title' }, '🩱 Catsuits & one-pieces'),
      h('p', { class: 'hint tiny' }, 'Worn as they are; change the colour, neck shape, cutout and lengths in 🎨 Make my own…'),
      h('div', { class: 'grid-list outfit-grid' }, paintedStyles('onePiece').map(([id, name]) => h('button', { class: 'pick outfit-pick', onclick: () => { close(); wearPiece({ onePiece: { id, colour: ONE_PIECE_COLOUR[id] ?? '#2d2d36', fabric: 'athletic' } }); } },
        h('img', { src: assetUrl(styleThumbPath(id)), alt: '', loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).style.visibility = 'hidden') }),
        h('span', null, name)))),
    ),
  ), { wide: true });
}
/** A one-piece's colour as it's first worn (GAME TUNING: the catsuit his copper, as on his characters). */
const ONE_PIECE_COLOUR: Record<string, string> = { bodysuitFull: '#b4643c', catsuitCutout: '#b4643c' };

/**
 * Reshape a live model's box to what its camera sees (its longer side kept): tall for a side view, about square
 * from straight above. Its collision mask, if set, is scaled with it.
 */
export async function fitBox(obj: ObjectDef) {
  const look = obj.sprite.model;
  if (!look) return;
  let H: number, r: number;
  if (look.ccbs) { H = 1; r = 0.22; } // (a person: her radius about a fifth of her height)
  else {
    try { const m = await getStudio().info(look); H = m.height; r = m.sideRadius; } catch { return; }
  }
  const e = (look.elevation * Math.PI) / 180;
  const tall = H * Math.cos(e) + 2 * r * Math.sin(e), wide = 2 * r;
  const ratio = Math.max(1 / 4, Math.min(4, tall / Math.max(1e-6, wide)));
  const s = obj.sprite, L = Math.max(s.w, s.h);
  const w = Math.round(ratio >= 1 ? L / ratio : L), h = Math.round(ratio >= 1 ? L : L * ratio);
  if (s.mask && (s.mask.x !== undefined || s.mask.w !== undefined)) {
    const kx = w / s.w, ky = h / s.h, m = s.mask;
    s.mask = { kind: m.kind, ...(m.x !== undefined ? { x: Math.round(m.x * kx) } : {}), ...(m.y !== undefined ? { y: Math.round(m.y * ky) } : {}), ...(m.w !== undefined ? { w: Math.round(m.w * kx) } : {}), ...(m.h !== undefined ? { h: Math.round(m.h * ky) } : {}) };
  }
  s.w = w; s.h = h;
  if (!look.ccbs) { try { look.thumb = await getStudio().picture(look); } catch { /* fine */ } }
}

/**
 * 🎥 Game tab › 3D view: the game's camera angle (views.ts). Every model that FOLLOWS it (its own camera ↺ As the room /
 * game) is seen from it -- its box fitted again; a model with a camera angle of its own keeps it.
 */
export async function setAllViews(elevation: number) {
  let followed = 0, own = 0;
  for (const o of state.project.objects) {
    const m = o.sprite.model;
    if (o.sprite.shape !== 'model' || !m) continue;
    if (!m.inheritView) { own++; continue; }
    m.elevation = elevation;
    await fitBox(o);
    followed++;
  }
  changed('all');
  const seen = elevation >= 89 ? 'from straight above 🔝' : elevation ? 'from above at an angle' : 'from the side';
  toast(`${followed ? `${followed === 1 ? 'The 3D model that follows the game is' : `The ${followed} 3D models that follow the game are`} seen ${seen}` : `The game’s 3D models are seen ${seen}`}${own ? ` · ${own} with a camera of ${own === 1 ? 'its' : 'their'} own kept ${own === 1 ? 'it' : 'theirs'}` : ''}`, 3500);
}

/**
 * 🎥 A node's camera: ↺ as its room / the game (it follows: views.ts), or an angle of its own -- its box fitted again
 * for it. (Its box is fitted at the angle it's seen from in the room being edited.)
 */
function cameraPick(obj: ObjectDef, look: ModelLook, set: (patch: Partial<ModelLook>) => void): HTMLSelectElement {
  const p = state.project, room = editRoom();
  const before = roomView(p, room);
  return viewPick(look.inheritView ? undefined : look.elevation, { ...before, name: before.from === 'room' ? 'the room' : 'the game' }, async (v) => {
    if (v === undefined) set({ inheritView: true, elevation: before.angle });
    else { set({ elevation: v }); delete look.inheritView; }
    await fitBox(obj);
    changed('all');
  }, 'node-view');
}

function row(label: string, input: HTMLElement) {
  return h('label', { class: 'field' }, h('span', null, label), input);
}

/**
 * 🎨 A painted outfit made here: a piece of each kind -- any of the builder's painted styles (the catsuit and its
 * cutout, the swimsuit, every top and bottom, legwear) -- each in a colour and fabric.
 */
/** 🎚 A piece's own options, as the builder's editor has them: NECK SHAPE and CHEST CUTOUT (the catsuit, leotard, swimsuit), and its sliders. */
function pieceOptions(piece: LitePiece, redraw: () => void): HTMLElement {
  const chips = (label: string, list: [string, string][], now: string, pick: (v: string) => void) => h('div', { class: 'field' }, h('span', null, label),
    h('div', { class: 'chips' }, list.map(([v, l]) => h('button', { class: 'chip' + (v === now ? ' chip-on' : ''), onclick: () => { pick(v); redraw(); } }, l))));
  const shaped = takesNeckShape(piece);
  return h('div', { class: 'piece-options' },
    shaped && chips('Neck shape', [['crew', 'Crew'], ['u', 'U'], ['v', 'V'], ['scoop', 'Scoop'], ['square', 'Square'], ['turtle', 'Turtleneck']], neckShapeOf(piece),
      (v) => { piece.neck = v; if (piece.dials) delete piece.dials.neckline; }),
    shaped && chips('Chest cutout', [['none', 'None'], ['oval', 'Oval'], ['diamond', 'Diamond'], ['keyhole', 'Keyhole']], cutoutOf(piece),
      (v) => { piece.cutout = v as LitePiece['cutout']; }),
    pieceDials(piece).map((d) => {
      const fmt = (v: number) => (d.max - d.min > 5 ? v.toFixed(1) : `${Math.round(v * 100)}%`);
      const out = h('span', { class: 'hint tiny' }, ` ${fmt(d.value)}`);
      return h('label', { class: 'field' }, h('span', null, d.name.charAt(0) + d.name.slice(1).toLowerCase(), out),
        h('input', { type: 'range', min: d.min, max: d.max, step: (d.max - d.min) / 100, value: d.value,
          oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); (piece.dials ??= {})[d.id] = v; out.textContent = ` ${fmt(v)}`; } }));
    }),
  );
}

function paintSheet(c: NonNullable<ModelLook['ccbs']>, done: (paint: LitePaint | null) => void) {
  const paint: LitePaint = JSON.parse(JSON.stringify(c.paint ?? {}));
  const fabrics: [NonNullable<LitePiece['fabric']>, string][] = [['athletic', 'Athletic'], ['jersey', 'Jersey (tee)'], ['ribbed', 'Ribbed'], ['sweater', 'Sweater'], ['pantyhose', 'Sheer'], ['flat', 'Flat colour']];
  const box = h('div', null);
  const draw = () => mount(box,
    h('p', { class: 'hint tiny' }, 'Any of the Character Builder’s painted styles, a piece of each kind. The top is drawn over the others. Painted: no cloth to simulate.'),
    PIECE_ORDER.slice().reverse().map((kind) => {
      const piece = paint[kind];
      return h('div', { class: 'card' },
        h('div', { class: 'section-title small' }, PIECE_LABEL[kind]),
        h('label', { class: 'field' }, h('span', null, 'Style'), h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (!v) delete paint[kind]; else paint[kind] = { colour: piece?.colour ?? '#d24b7a', fabric: piece?.fabric, id: v }; draw(); } },
          h('option', { value: '' }, '(none)'),
          paintedStyles(kind).map(([id, name]) => h('option', { value: id, selected: piece?.id === id }, name)))),
        piece && h('div', { class: 'row2' },
          h('label', { class: 'field' }, h('span', null, 'Colour'), h('input', { type: 'color', value: piece.colour, oninput: (e: Event) => { piece.colour = (e.target as HTMLInputElement).value; } })),
          h('label', { class: 'field' }, h('span', null, 'Fabric'), h('select', { onchange: (e: Event) => { piece.fabric = (e.target as HTMLSelectElement).value as LitePiece['fabric']; } },
            fabrics.map(([v, l]) => h('option', { value: v, selected: (piece.fabric ?? 'athletic') === v }, l)))),
        ),
        piece && pieceOptions(piece, draw),
      );
    }),
    h('div', { class: 'row2' },
      h('button', { class: 'btn', onclick: () => { close(); done(Object.keys(paint).length ? paint : null); } }, '✅ Wear it'),
      c.paint && h('button', { class: 'btn small', onclick: () => { close(); done(null); } }, '↺ Back to her outfit'),
    ),
  );
  draw();
  const close = sheet('🎨 Make my own (painted)', box, { wide: true });
}

// ============================================================
// 🐜 Bug motion (bugMotion.ts)
// ============================================================

/** 🐜 An insect's or a spider's legs, antennae, jaws, head, gaster and wings, moved by its own skeleton: on/off, and a slider each. */
/** 🦖 Built-in moves: animations made in code for a rigged model that came with none (madeMoves.ts). */
function movesCard(look: ModelLook, saved: () => void): HTMLElement {
  const said = h('div', { class: 'hint tiny' }, '');
  const choices: [string, string][] = [
    ['', 'None (its own animations, if any)'],
    ['dilo', '🦖 Dilophosaurus: Idle, Walk, Run, Menace, Lunge'],
    ['swim', '🌊 Swim: a wave down its spine and tail (a fish, a sea reptile)'],
    ['wriggle', '🪱 Wriggle: the same wave, up and down (a worm)'],
  ];
  const tell = (picked: boolean) => {
    said.textContent = 'Reading its skeleton…';
    void getStudio().info(look).then((m) => {
      // (its animations for the block menus: its own and the new ones)
      const anims = [...new Set([...m.clips, ...(m.human ? ['walk', 'run', 'stand'] : [])])];
      const differ = anims.join('\n') !== (look.anims ?? []).join('\n');
      look.anims = anims;
      said.textContent = look.moves ? (m.clips.length ? `Its animations: ${m.clips.join(', ')}` : '⚠️ Its skeleton hasn’t the bones these need') : '';
      // (said as changed only when something did: shown again, the card read them again, said changed, was shown
      // again… for ever -- the page stopped as a model with built-in moves had its 🎨 Look open, 2026-12-03)
      if (picked || differ) saved();
    }).catch(() => { said.textContent = ''; });
  };
  if (look.moves) tell(false);
  return h('div', { class: 'card' }, h('div', { class: 'section-title' }, '🦖 Built-in moves'),
    h('label', { class: 'field' }, h('span', null, 'Moves'), h('select', {
      onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as ModelLook['moves'] | ''; if (v) look.moves = v; else delete look.moves; tell(true); },
    }, choices.map(([v, l]) => h('option', { value: v, selected: (look.moves ?? '') === v }, l)))),
    h('p', { class: 'hint tiny' }, 'For a rigged model with no animations (a Meshy auto-rig): moves made in code, played as its own -- walking and standing pick them, and "Play animation" can ask for any (a Dilo’s Menace and Lunge play once and hold). From Beyond Extinction.'),
    said);
}

function bugCard(look: ModelLook, saved: () => void): HTMLElement {
  const body = h('div');
  const found = h('div', { class: 'hint tiny' }, '');
  const draw = () => {
    const b = look.bug;
    const set = (patch: Partial<NonNullable<ModelLook['bug']>>) => { look.bug = { ...(look.bug ?? {}), ...patch }; saved(); };
    const amount = (label: string, key: 'stride' | 'lift' | 'cadence' | 'antennae' | 'antennaSpeed' | 'jaws' | 'head' | 'gaster' | 'fold' | 'wings' | 'wingSpeed', def: number, max = 3) => {
      const v = b?.[key] ?? def;
      const out = h('span', { class: 'hint tiny' }, ` ×${v}`);
      return h('label', { class: 'field' }, h('span', null, label, out), h('input', { type: 'range', min: 0, max, step: 0.05, value: v,
        oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = ` ×${n}`; const next = { ...(look.bug ?? {}) } as any; if (n === def) delete next[key]; else next[key] = n; look.bug = next; saved(); } }));
    };
    mount(body,
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!b?.on, onchange: (e: Event) => { set({ on: (e.target as HTMLInputElement).checked || undefined }); draw(); } }),
        h('span', null, 'Move it like a bug: its legs walk as it moves (6 an insect’s tripod, 8 a spider’s, 4 a croc’s diagonal pairs and its tail), its antennae sway, its jaws work')),
      b?.on ? [
        found,
        h('label', { class: 'field' }, h('span', null, 'Legs'), h('select', { onchange: (e: Event) => { const n = Number((e.target as HTMLSelectElement).value) as 0 | 4 | 6 | 8; set({ legs: n || undefined }); draw(); } },
          ([[0, 'Work it out'], [6, '6 (insect)'], [8, '8 (spider)'], [4, '4 (croc, lizard)']] as const).map(([v, l]) => h('option', { value: v, selected: (b.legs ?? 0) === v }, l)))),
        amount('Leg swing', 'stride', 1), amount('Foot lift', 'lift', 1),
        amount('Antennae', 'antennae', 1), amount('Antennae speed', 'antennaSpeed', 1),
        amount('Jaws', 'jaws', 1), amount('Head', 'head', 1), amount(b.legs === 4 ? 'Tail' : 'Gaster (abdomen)', 'gaster', 1),
        amount('Wings folded', 'fold', 1, 1), amount('Wings beat (spread)', 'wings', 0, 1.5), amount('Wing speed', 'wingSpeed', 1),
        h('p', { class: 'hint tiny' }, 'In its events: 🐜 Bug blocks — Bite, Hold jaws open, Feeding. In code: self.bite(), self.jaws = 1, self.feeding = true.'),
      ] : null,
    );
    if (b?.on) {
      // what its skeleton has (once the model is read)
      found.textContent = 'Reading its skeleton…';
      void getStudio().info(look).then(() => {
        const a = getStudio().bugAnatomy(look);
        found.textContent = a === undefined ? '' : a ? `Found: ${anatomyText(a)}` : '⚠️ No legs found in its skeleton (it needs bones: an auto-rigged bug from Meshy works)';
      }).catch(() => { found.textContent = ''; });
    }
  };
  draw();
  return h('div', { class: 'card' }, h('div', { class: 'section-title' }, '🐜 Bug motion'), body);
}

/** 👣 Walking by its own legs: its stride (its legs × its size × Stride) and its steps a second (its natural pace ×
 *  Animation speed) -- and the speed they make, which the "Walk…" blocks move it at. */
function stepCard(obj: ObjectDef, look: ModelLook, saved: () => void): HTMLElement {
  const numbers = h('div', { class: 'hint' }, 'Reading its legs…');
  const tell = () => {
    void getStudio().info(look).then(() => {
      const g = getStudio().gaitInfo(look, obj.sprite.w, obj.sprite.h);
      if (!g) { numbers.textContent = 'No legs to go by (no skeleton, or no walk) — the Walk blocks move it at 2 px a frame.'; return; }
      const kind = g.kind === 'bug' ? '🐜 its legs’ reach' : g.kind === 'clip' ? '🎞 its own walk, measured by its feet' : '🧍 its leg length';
      const line = (label: string, x: { stride: number; hz: number; speed: number }) => `${label}: stride ${Math.round(x.stride)} px · ${x.hz.toFixed(1)} steps/s → ${Math.round(x.speed)} px/s (${(x.speed / 60).toFixed(2)} a frame)`;
      numbers.textContent = '';
      numbers.append(h('div', null, `From ${kind}, at its box size (${Math.round(obj.sprite.w)}×${Math.round(obj.sprite.h)}):`), h('div', null, line('🚶 Walk', g.walk)), h('div', null, line('🏃 Run', g.run)));
    }).catch(() => { numbers.textContent = ''; });
  };
  const slider = (label: string, key: 'stepSpeed' | 'strideScale') => {
    const v = look[key] ?? 1;
    const out = h('b', null, `×${v}`);
    const range = h('input', { type: 'range', min: 0.25, max: 3, step: 0.05, value: v, oninput: (e: Event) => {
      const n = Number((e.target as HTMLInputElement).value);
      if (Math.abs(n - 1) < 0.001) delete look[key]; else look[key] = n;
      out.textContent = `×${n}`; saved(); tell();
    } }) as HTMLInputElement;
    return h('label', { class: 'field' }, h('span', null, label, ' ', out), range);
  };
  const card = h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '👣 Walking by its legs'),
    slider('Animation speed', 'stepSpeed'),
    slider('Stride', 'strideScale'),
    numbers,
    h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: () => { delete look.stepSpeed; delete look.strideScale; saved(); card.replaceWith(stepCard(obj, look, saved)); } }, '↺ Its own')),
    h('p', { class: 'hint tiny' }, 'Its legs set its stride — bigger models take bigger steps. The 👣 Walk blocks (Walk toward…, Walk …°, Walk with joystick, walk or run) move it at stride × steps a second, so Animation speed makes it step and move faster together and its feet never slide. Blocks with a speed number still work: its steps keep up with whatever speed they give.'),
  );
  tell();
  return card;
}
