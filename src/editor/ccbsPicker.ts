// editor/ccbsPicker.ts
// ------------------------------------------------------------
// 🧍 Character Builder characters, LIVE.
//
// Two ways in (and 🧍 the builder itself opened over PocketForge to make her: builderLink.ts):
//   📥 an export from the Character Builder (.json, or .zip with your own
//      pictures) — the same file its Library › EXPORT makes;
//   📚 the characters saved in the Character Builder ON THIS DEVICE — it's
//      the same website, so PocketForge can read its saved characters directly.
// The character is kept in the project as the builder's own saved-character
// data (her body, belly, head, clothes); the builder's room dresses and moves
// her live in the game (src/ccbsLive). The bodies themselves come from the
// builder's site and are kept on the device after the first time.
// ------------------------------------------------------------
import type { ModelLook, ObjectDef } from '../types';
import { CHARACTER_BOOK_KEY, CHARACTER_BOOK_VERSION, EMPTY_BOOK, importBook, sanitizeBook, type CharacterBook, type CharacterSave } from '@ccbs/sarahlab/characterSaves';
import { bookFor, unpackImport } from '@ccbs/sarahlab/characterExport';
import { keepPicture } from '@ccbs/sarahlab/pictureStore';
import { createStorageRoot } from '@ccbs/persistence/StorageRoot';
import { localStorageKeyValueStore } from '@ccbs/persistence/localStorageStore';
import { uid } from '../sample';
import { h, mount, pickFile, sheet, toast } from '../ui';
import { changed, state } from './state';
import { fitBox } from './liveModelPanel';
import { freshBook, freshOutfit } from '../ccbsLive/liteChoices';

/** The characters saved in the Character Builder on this device (same website: its own storage). */
export function buildersOwnBook(): CharacterBook {
  try {
    const store = createStorageRoot(localStorageKeyValueStore()).open<CharacterBook>({ key: CHARACTER_BOOK_KEY, version: CHARACTER_BOOK_VERSION, defaults: EMPTY_BOOK, sanitize: (raw: unknown) => sanitizeBook(raw) });
    return store.read();
  } catch {
    return EMPTY_BOOK;
  }
}

/** Fill a section of the model picker with the Character Builder's characters. */
export function fillCcbsSection(box: HTMLElement, obj: ObjectDef | null, done: () => void) {
  const own = buildersOwnBook();
  const use = (book: CharacterBook, c: CharacterSave) => { useCharacter(obj, bookFor(book, [c.name], false), c); done(); };
  const fresh = (male: boolean) => {
    const name = prompt(male ? 'Name your new male character:' : 'Name your new female character:', male ? 'Hero' : 'Heroine')?.trim();
    if (!name) return;
    const book = sanitizeBook(freshBook(name.slice(0, 40), male));
    const c = book.characters[0];
    if (!c) return;
    useCharacter(obj, book, c, freshOutfit(male));
    done();
  };
  mount(box,
    h('div', { class: 'grid-list' },
      // (the builder itself, over PocketForge: save her there, ✕, and she's in the list below -- builderLink.ts)
      h('button', {
        class: 'pick', 'data-role': 'open-builder',
        onclick: async () => { const m = await import('./builderLink'); m.openBuilder(() => { if (box.isConnected) fillCcbsSection(box, obj, done); }); },
      }, h('b', null, '🧍 Open the Character Builder'), h('span', { class: 'hint tiny' }, 'Opens over PocketForge: make her, save her in its Library (or EXPORT), then ✕')),
      h('button', { class: 'pick', onclick: () => fresh(false) }, h('b', null, '＋ New female'), h('span', { class: 'hint tiny' }, 'CCBS Lite: the builder’s base body — pick her hair, eyes, outfit and belly here')),
      h('button', { class: 'pick', onclick: () => fresh(true) }, h('b', null, '＋ New male'), h('span', { class: 'hint tiny' }, 'CCBS Lite: the male base body — hair, facial hair, eyes and outfit here')),
      h('button', {
        class: 'pick',
        onclick: async () => {
          const file = await pickFile('');
          if (!file) return;
          const got = unpackImport(new Uint8Array(await file.arrayBuffer()));
          const book = got ? importBook(got.text) : null;
          if (!got || !book || !book.characters.length) { alert(`${file.name} isn't a Character Builder export.`); return; }
          // (her own pictures, if any: kept where the builder keeps them, on this device)
          for (const p of got.pictures) { try { await keepPicture('imported', p.type, p.bytes); } catch { /* fine */ } }
          if (book.characters.length === 1) { use(book, book.characters[0]); return; }
          const close = sheet('Which character?', h('div', { class: 'grid-list' }, book.characters.map((c) => characterButton(c, () => { close(); use(book, c); }))));
        },
      }, h('b', null, '📥 Import a CCBS export'), h('span', { class: 'hint tiny' }, '.json or .zip from the Character Builder’s Library › EXPORT')),
    ),
    own.characters.length
      ? h('div', null,
        h('div', { class: 'hint tiny', style: { margin: '8px 0 4px' } }, `Saved in your Character Builder on this device (${own.characters.length}):`),
        h('div', { class: 'grid-list' }, own.characters.map((c) => characterButton(c, () => use(own, c)))))
      : h('p', { class: 'hint tiny' }, 'No characters saved in the Character Builder on this device yet — import an export instead.'),
  );
}

function characterButton(c: CharacterSave, onclick: () => void) {
  return h('button', { class: 'pick ccbs-pick', onclick },
    c.thumb ? h('img', { src: c.thumb, alt: '', class: 'ccbs-thumb' }) : null,
    h('b', null, c.name),
    h('span', { class: 'hint tiny' }, `${c.body?.model === 'male-base' ? 'male' : 'female'}${c.body ? ` · belly ${Math.round(c.body.bump)}%` : ''}`));
}

/**
 * A plain Character Builder body (its .glb used as an ordinary model: no clothes) made a LIVE character instead: CCBS
 * Lite's new character on that body, keeping the object's camera, zoom, light and idle motion.
 */
export function makeLive(obj: ObjectDef, male: boolean) {
  const old = obj.sprite.model;
  const book = sanitizeBook(freshBook(obj.name.slice(0, 40) || (male ? 'Hero' : 'Heroine'), male));
  const c = book.characters[0];
  if (!c) return;
  useCharacter(obj, book, c, freshOutfit(male));
  if (old?.idle && obj.sprite.model) obj.sprite.model.idle = old.idle;
}

/** 🧊 A baked character made LIVE again, from the save she was baked from (editor/bakePanel.ts). */
export function liveFrom(obj: ObjectDef, bk: NonNullable<ModelLook['baked']>) {
  const book = sanitizeBook(bk.book as CharacterBook), c = book.characters.find((x) => x.name === bk.name);
  if (!c) { toast(`${bk.name} isn't in her saved file any more`, 4000); return; }
  const old = obj.sprite.model;
  useCharacter(obj, book, c, bk.outfit);
  // (her camera, turn, zoom, light, idle motion and Live body settings kept, as a bake keeps them)
  if (old && obj.sprite.model) Object.assign(obj.sprite.model, {
    elevation: old.elevation, inheritView: old.inheritView, yaw: old.yaw ?? 0, zoom: old.zoom, light: old.light,
    ...(old.idle ? { idle: old.idle } : {}), ...(old.toCamera ? { toCamera: old.toCamera } : {}),
    ...(old.liveBody ? { liveBody: true } : {}), ...(old.kickTouch === false ? { kickTouch: false } : {}), ...(old.kickMood ? { kickMood: old.kickMood } : {}),
  });
  // (her baked pictures and shape, if no other look wears them: taken out of the project)
  void import('./bakePanel').then((m) => { m.dropUnused([bk.albedo, bk.surface, bk.shape]); changed('all'); });
}

/** Put the character on the object (or a new object). */
function useCharacter(obj: ObjectDef | null, book: CharacterBook, c: CharacterSave, outfit?: string) {
  const p = state.project;
  if (!obj) {
    const base = c.name.replace(/[^\w]+/g, '') || 'Character';
    let name = base;
    for (let n = 2; p.objects.some((o) => o.name === name); n++) name = base + n;
    // (a person's box: about 2.3 : 1, GAME TUNING)
    obj = { id: uid(), name, sprite: { shape: 'model', color: '#ffffff', w: 56, h: 128, mask: { kind: 'precise' } }, events: [] };
    p.objects.push(obj);
    state.tool = 'place';
  }
  const old = obj.sprite.model;
  const look: ModelLook = {
    name: c.name,
    ccbs: { book: JSON.parse(JSON.stringify(book)), name: c.name, male: c.body?.model === 'male-base', ...(outfit ? { outfit, fresh: true } : {}) },
    elevation: old?.elevation ?? state.project.settings.view3d ?? 0, inheritView: old ? old.inheritView : true, yaw: 0, zoom: old?.zoom ?? 1, light: old?.light ?? 1, detail: 'auto',
    anims: ['walk', 'stand'], human: true,
    thumb: c.thumb,
  };
  if (!old || old.ccbs === undefined) { obj.sprite.h = Math.max(obj.sprite.h, obj.sprite.w, 96); obj.sprite.w = obj.sprite.h; }
  obj.sprite.model = look;
  obj.sprite.shape = 'model';
  void fitBox(obj).then(() => changed('all'));
  state.selectedObjectId = obj.id;
  state.tab = 'object';
  changed('all');
  toast(`${obj.name}: the Character Builder dresses and moves her live in the game (her body downloads once, about 16 MB, then it's kept on this device)${state.tool === 'place' ? ' — tap the scene to place her' : ''}`, 5000);
}
