// editor/soundsPanel.ts
// ------------------------------------------------------------
// 🔊 The game's sounds in the editor: the Game tab's list (▶ hear it, rename,
// delete), 📁 import from Files (MP3, M4A, WAV, OGG), ✨ make a sound effect
// (no file needed), a room's 🎵 music, and the Sound box in blocks.
// A sound is one of the project's assets with an audio type: saved in the
// project .zip and in an exported game, as images are.
// ------------------------------------------------------------
import { earn } from '../progress';
import type { Asset } from '../types';
import { SOUND_PRESETS, presetWav } from '../sound';
import { uid } from '../sample';
import { h, sheet, toast } from '../ui';
import { changed, state } from './state';
import { roomsOf } from '../rooms';

/** The project's sounds. */
export const soundsOf = (): Asset[] => state.project.assets.filter((a) => a.mime.startsWith('audio/'));

// ---------- ▶ hearing one ----------
let hearing: HTMLAudioElement | null = null;
/** Play a sound in the editor (another one playing stops). */
export function hear(dataUrl: string) {
  hearing?.pause();
  hearing = new Audio(dataUrl);
  void hearing.play().catch(() => toast('This device couldn’t play that sound', 2000));
}
export function hearByName(name: string) {
  const a = soundsOf().find((s) => s.name === name);
  if (a) hear(a.dataUrl);
}

/** About how big (for the list: a phone's quick backup holds about 5 MB). */
const sizeOf = (a: Asset) => {
  const kb = Math.round((a.dataUrl.length * 3) / 4 / 1024);
  return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
};

/** A name no other sound has. */
function freeName(want: string) {
  const names = new Set(soundsOf().map((a) => a.name.toLowerCase()));
  if (!names.has(want.toLowerCase())) return want;
  let n = 2;
  while (names.has(`${want} ${n}`.toLowerCase())) n++;
  return `${want} ${n}`;
}

/** Sound files from Files, as assets (named by the file, its ending left off). */
async function importSounds() {
  const input = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg,.aac', multiple: true, style: { display: 'none' } }) as HTMLInputElement;
  document.body.append(input);
  const files = await new Promise<File[]>((ok) => { input.onchange = () => ok([...(input.files ?? [])]); input.click(); });
  input.remove();
  for (const f of files) {
    if (f.size > 8e6 && !confirm(`"${f.name}" is ${(f.size / 1e6).toFixed(1)} MB — big for a phone game (and too big for the quick backup; save the project .zip). Add it anyway?`)) continue;
    const dataUrl = await new Promise<string>((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => bad(fr.error); fr.readAsDataURL(f); });
    const mime = f.type || (/\.mp3$/i.test(f.name) ? 'audio/mpeg' : /\.m4a$/i.test(f.name) ? 'audio/mp4' : /\.ogg$/i.test(f.name) ? 'audio/ogg' : 'audio/wav');
    earn('asset.imported');
    state.project.assets.push({ id: uid(), name: freeName(f.name.replace(/\.[a-z0-9]{2,4}$/i, '')), mime, dataUrl: dataUrl.replace(/^data:[^;]*;/, `data:${mime};`) });
  }
  if (files.length) { changed('all'); toast(`Added ${files.length} sound${files.length === 1 ? '' : 's'} 🔊`); }
}

/** ✨ Pick a made sound effect (hear each first). */
function makeSound(done?: (name: string) => void) {
  const close = sheet('✨ Make a sound effect', h('div', null,
    h('p', { class: 'hint tiny' }, 'Little sounds worked out by PocketForge — no file needed. ▶ to hear, ＋ to add it to your game.'),
    h('div', { class: 'grid-list' }, SOUND_PRESETS.map((p) => h('div', { class: 'pick sfx-pick' },
      h('span', null, p.label),
      h('span', { class: 'sfx-acts' },
        h('button', { class: 'btn small', onclick: () => hear(presetWav(p.id)) }, '▶'),
        h('button', { class: 'btn small', onclick: () => {
          const name = freeName(p.label.replace(/^\S+\s/, ''));
          state.project.assets.push({ id: uid(), name, mime: 'audio/wav', dataUrl: presetWav(p.id) });
          changed('all'); toast(`Added "${name}" 🔊`, 1500); close(); done?.(name);
        } }, '＋ Add'),
      ),
    ))),
  ), { wide: true });
}

/** Rename a sound everywhere it's used (blocks, rooms' music, code that names it in quotes). */
function renameSound(a: Asset, to: string) {
  const from = a.name;
  if (!to || to === from) return;
  to = freeName(to);
  for (const o of state.project.objects) for (const ev of o.events) for (const act of ev.actions) {
    if (BLOCK_SOUND.has(act.block) && act.args.sound === from) act.args.sound = to;
    if (act.block === 'code' && typeof act.args.code === 'string') act.args.code = act.args.code.split(`'${from}'`).join(`'${to}'`).split(`"${from}"`).join(`"${to}"`);
  }
  for (const r of roomsOf(state.project)) if (r.music === from) r.music = to;
  a.name = to;
}
const BLOCK_SOUND = new Set(['playSound', 'stopSound', 'playMusic']);

/** The Game tab's 🔊 Sounds card. */
export function soundsCard(): HTMLElement {
  const list = soundsOf();
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🔊 Sounds & music'),
    h('p', { class: 'hint tiny' }, 'Play them with the Sound blocks (Play sound, Play music…) or code: game.playSound("Coin"). A room can start its own music (the room menu ⋯ › 🎵 Music). MP3 / M4A play on every phone.'),
    list.map((a) => h('div', { class: 'var-row sound-row' },
      h('button', { class: 'icon-btn', 'aria-label': 'Hear it', onclick: () => hear(a.dataUrl) }, '▶'),
      h('input', { value: a.name, onchange: (e: Event) => { renameSound(a, (e.target as HTMLInputElement).value.trim()); changed('inspector'); } }),
      h('span', { class: 'hint tiny' }, sizeOf(a)),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete', onclick: () => {
        if (!confirm(`Delete the sound "${a.name}"? (Blocks that play it will play nothing.)`)) return;
        state.project.assets = state.project.assets.filter((x) => x !== a);
        changed('all');
      } }, '🗑'),
    )),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => void importSounds() }, '📁 Import sound…'),
      h('button', { class: 'btn small', onclick: () => makeSound() }, '✨ Make a sound effect'),
    ),
  );
}

/** A block's Sound box: the game's sounds, ▶ to hear the one chosen, ✨ to make one there. */
export function soundPicker(val: string, set: (v: string) => void, blank = '(pick)'): HTMLElement {
  const sel = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
    h('option', { value: '' }, blank),
    soundsOf().map((a) => h('option', { value: a.name, selected: a.name === val }, a.name)),
    val && !soundsOf().some((a) => a.name === val) ? h('option', { value: val, selected: true }, `${val} (missing)`) : null,
  ) as HTMLSelectElement;
  return h('span', { class: 'sound-pick' },
    sel,
    h('button', { class: 'icon-btn', 'aria-label': 'Hear it', onclick: () => sel.value && hearByName(sel.value) }, '▶'),
    h('button', { class: 'icon-btn', 'aria-label': 'Make a sound', title: 'Make a sound effect', onclick: () => makeSound((name) => set(name)) }, '✨'),
  );
}

/** 🎵 A room's music. */
export function roomMusicSheet(roomId: string) {
  const room = roomsOf(state.project).find((r) => r.id === roomId);
  if (!room) return;
  const pick = (v: string | undefined) => { if (v === undefined) delete room.music; else room.music = v; changed('scene'); close(); toast(v === undefined ? 'Music: what was playing goes on' : v ? `🎵 ${v}` : 'Music: silence', 1500); };
  const close = sheet(`🎵 Music for ${room.name}`, h('div', { class: 'grid-list' },
    h('button', { class: 'pick' + (room.music === undefined ? ' on' : ''), onclick: () => pick(undefined) }, '⏩ Keep what’s playing'),
    h('button', { class: 'pick' + (room.music === '' ? ' on' : ''), onclick: () => pick('') }, '🔇 Silence (fade out)'),
    soundsOf().map((a) => h('button', { class: 'pick' + (room.music === a.name ? ' on' : ''), onclick: () => pick(a.name) }, `🎵 ${a.name}`)),
    !soundsOf().length && h('p', { class: 'hint' }, 'No sounds yet: add one in the Game tab › 🔊 Sounds & music.'),
  ));
}
