// sound.ts
// ------------------------------------------------------------
// 🔊 SOUNDS AND MUSIC in a game (GameMaker's audio_play_sound and friends).
// A sound is one of the project's assets whose type is audio (imported, or
// made by ✨ Make a sound effect below), found by its NAME (with or without
// its file ending, any case). Sounds play over one another; MUSIC is one
// track at a time that loops, and a new one crossfades in. A room can start
// its own music (Room.music). Everything goes through one master volume, and
// 🔇 mute is kept on the device.
// iOS lets a page make sound only after a tap: the game's audio is made as
// ▶ Play is pressed (or resumed on the first tap in an exported game).
// THE SILENT SWITCH: Safari mutes web audio when the phone is on silent; the
// game says it is MEDIA PLAYBACK (navigator.audioSession, iOS 17+; before
// that a looping silent <audio> does the same), so only the volume buttons
// change it, as in a video -- as Anthill Airways does (its core/audio.ts).
// ------------------------------------------------------------
import type { Asset } from './types';

const MUTE_KEY = 'pocketforge-muted';

interface Playing { name: string; src: AudioBufferSourceNode; gain: GainNode; loop: boolean }

export class GameSound {
  readonly ac: AudioContext | null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private playing: Playing[] = [];
  private music: { name: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private musicWanted = '';
  private _volume = 1;
  private _muted = false;

  /** `throughSilent`: 🔔 the game's sound plays with the iPhone on Silent (the game's setting; on unless turned off). */
  constructor(private assets: Asset[], private warn: (msg: string) => void = () => {}, private throughSilent = true) {
    if (throughSilent) playThroughSilentSwitch();
    let ac: AudioContext | null = null;
    try { ac = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch { /* no sound here */ }
    this.ac = ac;
    if (ac) { this.master = ac.createGain(); this.master.connect(ac.destination); }
    try { this._muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* fine */ }
    this.applyVolume();
    // (quiet while the app is in the background)
    document.addEventListener('visibilitychange', this.onHidden);
    // decode every sound now, so the first play isn't late
    for (const a of assets) if (a.mime.startsWith('audio/')) void this.buffer(a);
  }

  /** (a tap: iOS lets sound start now if it was made before one) */
  wake() {
    if (this.closed) return;
    if (this.throughSilent) playThroughSilentSwitch();
    if (this.ac?.state === 'suspended') void this.ac.resume().catch(() => {});
  }

  /** The project's sound by its name (any case, file ending or not). */
  find(name: string): Asset | undefined {
    const n = String(name ?? '').trim().toLowerCase();
    const plain = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '');
    return this.assets.find((a) => a.mime.startsWith('audio/') && (a.name.toLowerCase() === n || plain(a.name) === plain(n)));
  }

  private buffer(a: Asset): Promise<AudioBuffer | null> {
    const had = this.buffers.get(a.id);
    if (had) return Promise.resolve(had);
    let p = this.loading.get(a.id);
    if (!p) {
      p = (async () => {
        if (!this.ac) return null;
        try {
          const bytes = await (await fetch(a.dataUrl)).arrayBuffer();
          // (Safari's older decodeAudioData takes callbacks)
          const buf = await new Promise<AudioBuffer>((ok, bad) => { const r = this.ac!.decodeAudioData(bytes, ok, bad); if (r && typeof (r as any).then === 'function') (r as Promise<AudioBuffer>).then(ok, bad); });
          this.buffers.set(a.id, buf);
          return buf;
        } catch {
          this.warn(`The sound "${a.name}" couldn't be played here (its file type?). MP3, M4A and WAV play everywhere.`);
          return null;
        }
      })();
      this.loading.set(a.id, p);
    }
    return p;
  }

  private start(buf: AudioBuffer, volume: number, pitch: number, loop: boolean, out: AudioNode) {
    const ac = this.ac!;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.playbackRate.value = Math.max(0.1, Math.min(4, pitch || 1));
    const gain = ac.createGain();
    gain.gain.value = Math.max(0, volume);
    src.connect(gain).connect(out);
    src.start();
    return { src, gain };
  }

  /** Play a sound (volume 0..1, pitch 1 its own, 2 an octave up). */
  play(name: string, volume = 1, pitch = 1, loop = false) {
    this.wake();
    const a = this.find(name);
    if (!a) { this.warn(`No sound called "${name}" (Game tab › 🔊 Sounds).`); return; }
    if (!this.ac || !this.master) return;
    void this.buffer(a).then((buf) => {
      if (!buf || this.closed) return;
      const { src, gain } = this.start(buf, volume, pitch, loop, this.master!);
      const it: Playing = { name: a.name, src, gain, loop };
      this.playing.push(it);
      src.onended = () => { this.playing = this.playing.filter((p) => p !== it); };
    });
  }

  /** Stop a sound (every copy of it), or every sound when no name (not the music). */
  stop(name?: string) {
    const a = name ? this.find(name) : undefined;
    if (name && !a) return;
    for (const p of [...this.playing]) if (!a || p.name === a.name) { try { p.src.stop(); } catch { /* done */ } }
    this.playing = this.playing.filter((p) => a && p.name !== a.name);
  }

  /** Whether a sound (or the music) is playing now. */
  isPlaying(name: string) {
    const a = this.find(name);
    return !!a && (this.playing.some((p) => p.name === a.name) || this.music?.name === a.name);
  }

  /** 🎵 Music: one track, looping; a new one crossfades in over `fade` seconds (the same one goes on). */
  playMusic(name: string, fade = 1, volume = 1) {
    this.wake();
    const a = this.find(name);
    if (!a) { this.warn(`No sound called "${name}" for music (Game tab › 🔊 Sounds).`); return; }
    if (this.music?.name === a.name || this.musicWanted === a.name) return;
    this.musicWanted = a.name;
    if (!this.ac || !this.master) return;
    void this.buffer(a).then((buf) => {
      if (!buf || this.closed || this.musicWanted !== a.name) return;
      this.stopMusic(fade);
      const { src, gain } = this.start(buf, 0, 1, true, this.master!);
      const t = this.ac!.currentTime;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(Math.max(0, volume), t + Math.max(0.01, fade));
      this.music = { name: a.name, src, gain };
      this.musicWanted = a.name;
    });
  }

  /** Stop the music, fading out over `fade` seconds. */
  stopMusic(fade = 1) {
    const m = this.music;
    this.music = null;
    if (this.musicWanted && (!m || m.name === this.musicWanted)) this.musicWanted = '';
    if (!m || !this.ac) return;
    const t = this.ac.currentTime;
    m.gain.gain.cancelScheduledValues(t);
    m.gain.gain.setValueAtTime(m.gain.gain.value, t);
    m.gain.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.01, fade));
    try { m.src.stop(t + Math.max(0.01, fade) + 0.05); } catch { /* done */ }
  }

  /** The music playing now ('' none). */
  get musicName() { return this.music?.name ?? ''; }

  /** Everything's volume, 0..1. */
  get volume() { return this._volume; }
  set volume(v: number) { this._volume = Math.max(0, Math.min(1, Number(v) || 0)); this.applyVolume(); }

  /** 🔇 Muted (kept on this device). */
  get muted() { return this._muted; }
  set muted(on: boolean) {
    this._muted = !!on;
    try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* fine */ }
    this.applyVolume();
  }

  private applyVolume() { if (this.master) this.master.gain.value = this._muted ? 0 : this._volume; }

  /** Where the beep goes (through the volume and mute). */
  get out(): AudioNode | null { return this.master; }

  private onHidden = () => {
    if (!this.ac || this.closed) return;
    if (document.hidden) void this.ac.suspend().catch(() => {}); else void this.ac.resume().catch(() => {});
  };

  private closed = false;

  dispose() {
    if (this.closed) return;
    document.removeEventListener('visibilitychange', this.onHidden);
    this.stop();
    this.stopMusic(0);
    this.closed = true;
    void this.ac?.close().catch(() => {});
  }
}

/** 🔇 Sound even with the iPhone's silent switch on (media playback, not a ringer sound). Once a page; again after a tap if it was refused. */
let silentEl: HTMLAudioElement | null = null;
let throughSwitch = false;
function playThroughSilentSwitch() {
  if (throughSwitch) return;
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    try { nav.audioSession.type = 'playback'; throughSwitch = true; } catch { /* not allowed: fine */ }
    return;
  }
  // (older iPhones: a looping silent <audio> puts the page in media playback)
  if (!silentEl) {
    silentEl = document.createElement('audio');
    silentEl.src = silentWav();
    silentEl.loop = true;
    silentEl.setAttribute('playsinline', '');
    silentEl.setAttribute('x-webkit-airplay', 'deny');
  }
  void silentEl.play().then(() => { throughSwitch = true; }, () => { /* before a tap: tried again on the next */ });
}

/** Half a second of silence as a WAV. */
function silentWav(): string {
  const n = 11025, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true);
  v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:audio/wav;base64,' + btoa(bin);
}

// ============================================================
// ✨ MADE SOUNDS: little sound effects worked out in code (no file needed),
// as a WAV the project keeps like an imported one. Each a sweep of a tone
// or of noise, with its own volume shape (GAME TUNING, by ear).
// ============================================================
export interface SoundPreset { id: string; label: string; make: (rate: number) => Float32Array }

const RATE = 22050;
function sweep(seconds: number, f0: number, f1: number, wave: 'square' | 'sine' | 'saw' | 'noise' | 'triangle', shape: (t: number) => number, vibrato = 0) {
  return (rate: number) => {
    const n = Math.floor(seconds * rate), out = new Float32Array(n);
    let phase = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const f = f0 * Math.pow(f1 / f0, t) * (1 + vibrato * Math.sin(i / rate * 2 * Math.PI * 12));
      phase += f / rate;
      const p = phase % 1;
      let v = wave === 'square' ? (p < 0.5 ? 1 : -1) : wave === 'sine' ? Math.sin(p * 2 * Math.PI) : wave === 'saw' ? 2 * p - 1 : wave === 'triangle' ? 1 - 4 * Math.abs(p - 0.5) : 0;
      // (noise: a new random level every so often -- higher "pitch", more often)
      if (wave === 'noise') { if (i % Math.max(1, Math.round(rate / f)) === 0) last = Math.random() * 2 - 1; v = last; }
      out[i] = v * shape(t) * 0.5;
    }
    return out;
  };
}
/** Two parts one after the other. */
const then = (a: (r: number) => Float32Array, b: (r: number) => Float32Array) => (r: number) => { const x = a(r), y = b(r); const o = new Float32Array(x.length + y.length); o.set(x); o.set(y, x.length); return o; };
const fall = (t: number) => (1 - t) * (1 - t);
const hold = (t: number) => (t < 0.7 ? 1 : (1 - t) / 0.3);
const pluck = (t: number) => Math.min(1, t * 40) * (1 - t);

export const SOUND_PRESETS: SoundPreset[] = [
  { id: 'coin', label: '🪙 Coin', make: then(sweep(0.06, 990, 990, 'square', hold), sweep(0.22, 1320, 1320, 'square', fall)) },
  { id: 'jump', label: '🦘 Jump', make: sweep(0.25, 260, 760, 'square', fall) },
  { id: 'hit', label: '💥 Hit', make: sweep(0.18, 1600, 200, 'noise', fall) },
  { id: 'explosion', label: '💣 Explosion', make: sweep(0.8, 600, 60, 'noise', (t) => (1 - t) ** 1.5) },
  { id: 'powerup', label: '⭐ Power-up', make: sweep(0.5, 300, 1200, 'triangle', hold, 0.06) },
  { id: 'laser', label: '🔫 Laser', make: sweep(0.2, 1800, 300, 'saw', fall) },
  { id: 'blip', label: '🔹 Blip', make: sweep(0.07, 880, 880, 'square', hold) },
  { id: 'pop', label: '🫧 Pop', make: sweep(0.09, 400, 1400, 'sine', pluck) },
  { id: 'hurt', label: '😖 Hurt', make: sweep(0.3, 400, 120, 'saw', fall, 0.1) },
  { id: 'win', label: '🎉 Win', make: then(then(sweep(0.12, 523, 523, 'square', hold), sweep(0.12, 659, 659, 'square', hold)), sweep(0.4, 784, 784, 'square', fall)) },
  { id: 'lose', label: '💀 Lose', make: then(sweep(0.25, 392, 370, 'triangle', hold), sweep(0.6, 330, 220, 'triangle', fall)) },
  { id: 'click', label: '👆 Click', make: sweep(0.03, 2000, 1500, 'noise', fall) },
];

/** A made sound as a WAV data URL (16-bit, mono). */
export function presetWav(id: string): string {
  const p = SOUND_PRESETS.find((s) => s.id === id) ?? SOUND_PRESETS[0];
  const s = p.make(RATE);
  const buf = new ArrayBuffer(44 + s.length * 2), v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + s.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, s.length * 2, true);
  for (let i = 0; i < s.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s[i])) * 0x7fff, true);
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:audio/wav;base64,' + btoa(bin);
}
