// ai/keyPin.ts
// ------------------------------------------------------------
// 🔐 THE KEYS SCREEN'S PIN (Joshua, 2026-12-03: "a PocketForge AI Key 🔐 pin so when you press on AI 🤖 Keys, you either
// create your own custom pin for that device on first open, and once there is a pin saved, next time… will prompt for
// your pin (can make it 3-12 digits)… Almost 😅 like how we have the Pin 📌 set you for DEV in Beyond Extinction").
//
//   • MADE ON THIS DEVICE the first time 🤖 Forge AI opens: 3 to 12 digits, typed twice, an optional 🫆 HINT of his
//     own words ("My favorite day"), and WHEN IT'S ASKED, as an iPhone asks for a password: ALWAYS (each time the
//     sheet opens: it locks as it closes), AFTER 15 MINUTES (asked again 15 minutes after the sheet last closed; and
//     after PocketForge is opened afresh), or NEVER.
//   • KEPT AS A SALTED HASH, NEVER THE DIGITS: PBKDF2-SHA-256, a 16-byte salt of its own, PIN_ROUNDS rounds, in the
//     device's database beside the keys (ai/keys.ts readPinRecord / writePinRecord). Checked by hashing what's typed
//     the same way and comparing every byte.
//   • WRONG TRIES: PIN_TRIES of them, then a wait that grows (PIN_WAITS_S), kept with the record (a reload doesn't
//     start them afresh).
//   • 🫆 FORGOT PIN: the keys can't be shown without it, so it ERASES BOTH SAVED KEYS AND THE PIN, after a warning
//     answered Yes ("⚠️ Warning, this will erase all saved API keys… are you sure?" -- his words), and a new PIN is made.
//   • ASKING FORGE AI NEVER NEEDS IT: the keys are read back as PocketForge opens, and the PIN guards only the screen
//     where they're seen, changed and forgotten. It locks that screen; the keys' own lock is ai/keys.ts's.
// GAME TUNING: PIN_ROUNDS, PIN_TRIES, PIN_WAITS_S, PIN_AFTER_MS, PIN_HINT_MOST.
// ------------------------------------------------------------
import { forgetKeys, keysLoaded, readPinRecord, vaultState, writePinRecord } from './keys';

/** When the PIN is asked for. */
export type PinAsk = 'always' | 'after15' | 'never';
/** Each, as said on the sheet. */
export const PIN_ASK_LABEL: Record<PinAsk, string> = { always: 'Always (on close)', after15: 'After 15 minutes', never: 'Never' };
export const PIN_ASKS: readonly PinAsk[] = ['always', 'after15', 'never'];

/** A PIN's digits: this many at the least and the most. */
export const PIN_LEAST = 3;
export const PIN_MOST = 12;
/** A hint's letters at the most. */
export const PIN_HINT_MOST = 60;
/** PBKDF2's rounds (about a tenth of a second on a phone: GAME TUNING). */
export const PIN_ROUNDS = 150_000;
/** Wrong tries before a wait. */
export const PIN_TRIES = 5;
/** The waits after that, in seconds, one more for each wrong try (the last kept). */
export const PIN_WAITS_S: readonly number[] = [30, 60, 120, 300, 900];
/** "After 15 minutes". */
export const PIN_AFTER_MS = 15 * 60 * 1000;

/** The PIN as it's kept (never its digits). */
interface PinRecord {
  v: 1;
  salt: Uint8Array;
  hash: ArrayBuffer;
  hint: string;
  ask: PinAsk;
  /** Wrong tries since the last right one. */
  wrong: number;
  /** No try before this time (ms since 1970; 0: none). */
  waitUntil: number;
}

// (the browser's own pieces, taken as this module loads)
const subtle: SubtleCrypto | undefined = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
const importRaw = subtle ? subtle.importKey.bind(subtle) : undefined;
const derive = subtle ? subtle.deriveBits.bind(subtle) : undefined;
const randomFill = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function' ? crypto.getRandomValues.bind(crypto) : undefined;
const Bytes = Uint8Array;
const DIGITS = '0123456789';

let rec: PinRecord | null = null;
let loaded = false;
/** When the keys screen last closed, unlocked (for "After 15 minutes": in memory, so a fresh start asks again). */
let lastClosed = 0;

function isRecord(x: unknown): x is PinRecord {
  const r = x as PinRecord | null;
  return !!r && r.v === 1 && r.salt instanceof Bytes && (r.hash instanceof ArrayBuffer || ArrayBuffer.isView(r.hash)) && PIN_ASKS.includes(r.ask);
}

/** The PIN read back as PocketForge opens (after the keys). Never fails. */
export const pinLoaded: Promise<void> = keysLoaded
  .then(() => (vaultState() === 'ok' ? readPinRecord() : null))
  .then((x) => { rec = isRecord(x) ? x : null; })
  .catch(() => { rec = null; })
  .then(() => { loaded = true; });

/** What opening the keys screen does now. */
export type PinStatus = 'unknown' | 'no-device' | 'make' | 'ask' | 'open';
export function pinStatus(now = Date.now()): PinStatus {
  if (!loaded) return 'unknown';
  if (vaultState() !== 'ok') return 'no-device';
  if (!rec) return 'make';
  if (rec.ask === 'never') return 'open';
  if (rec.ask === 'after15' && lastClosed && now - lastClosed < PIN_AFTER_MS) return 'open';
  return 'ask';
}

/** The PIN's hint ('' : none), when it's asked for, the tries left before a wait, and the seconds to wait now. */
export function pinHint(): string { return rec?.hint ?? ''; }
export function pinAsk(): PinAsk | null { return rec?.ask ?? null; }
export function pinTriesLeft(): number { return rec ? Math.max(0, PIN_TRIES - rec.wrong) : PIN_TRIES; }
export function pinWait(now = Date.now()): number { return rec && rec.waitUntil > now ? Math.ceil((rec.waitUntil - now) / 1000) : 0; }

/** The keys screen closed while unlocked ("After 15 minutes" counts from here). */
export function pinScreenClosed(now = Date.now()): void { lastClosed = now; }

/** Is it 3 to 12 digits, and nothing else? (By hand.) */
function pinShaped(pin: string): boolean {
  if (typeof pin !== 'string' || pin.length < PIN_LEAST || pin.length > PIN_MOST) return false;
  for (let i = 0; i < pin.length; i++) if (!(pin[i] >= '0' && pin[i] <= '9')) return false;
  return true;
}
/** The PIN hashed with its salt. */
async function hashOf(pin: string, salt: Uint8Array): Promise<ArrayBuffer | null> {
  if (!importRaw || !derive) return null;
  const raw = new Bytes(pin.length);
  for (let i = 0; i < pin.length; i++) { let j = 0; while (j < DIGITS.length && DIGITS[j] !== pin[i]) j++; raw[i] = 48 + j; }
  try {
    const base = await importRaw('raw', raw, 'PBKDF2', false, ['deriveBits']);
    return await derive({ name: 'PBKDF2', salt, iterations: PIN_ROUNDS, hash: 'SHA-256' }, base, 256);
  } catch { return null; } finally { for (let i = 0; i < raw.length; i++) raw[i] = 0; }
}
/** Two hashes the same, every byte looked at. */
function same(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer): boolean {
  const x = ArrayBuffer.isView(a) ? new Bytes(a.buffer, a.byteOffset, a.byteLength) : new Bytes(a), y = new Bytes(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export type PinResult = { ok: true } | { ok: false; problem: string; wait?: number };

/**
 * 🔐 Make (or change) the PIN: 3 to 12 digits, typed twice, a hint of his own (optional, without the PIN in it), and when
 * it's asked. Kept as a salted hash. A change resets the wrong tries.
 */
export async function makePin(pin: string, again: string, hint: string, ask: PinAsk): Promise<PinResult> {
  if (!pinShaped(pin)) return { ok: false, problem: `A PIN is ${PIN_LEAST} to ${PIN_MOST} digits (0–9), nothing else.` };
  if (pin !== again) return { ok: false, problem: 'The two PINs don’t match: type it again in both boxes.' };
  const h = (typeof hint === 'string' ? hint : '').trim();
  if (h.length > PIN_HINT_MOST) return { ok: false, problem: `A hint is ${PIN_HINT_MOST} letters at the most.` };
  if (h && h.replace(/\D/g, '').includes(pin)) return { ok: false, problem: 'The hint can’t have the PIN in it: make it a question only you know the answer to.' };
  if (!PIN_ASKS.includes(ask)) return { ok: false, problem: 'Pick when it’s asked for.' };
  if (vaultState() !== 'ok' || !randomFill) return { ok: false, problem: 'This device won’t keep a PIN (private browsing, or no room).' };
  const salt = new Bytes(16);
  randomFill(salt);
  const hash = await hashOf(pin, salt);
  if (!hash) return { ok: false, problem: 'This browser can’t make a PIN here.' };
  const next: PinRecord = { v: 1, salt, hash, hint: h, ask, wrong: 0, waitUntil: 0 };
  if (!(await writePinRecord(next))) return { ok: false, problem: 'This device wouldn’t save the PIN (private browsing, or no room).' };
  rec = next;
  return { ok: true };
}

/** 🔐 A PIN typed: right (the screen opens), wrong (tries left, or a wait), or still waiting. */
export async function tryPin(pin: string, now = Date.now()): Promise<PinResult> {
  if (!rec) return { ok: false, problem: 'There’s no PIN on this device yet.' };
  const wait = pinWait(now);
  if (wait) return { ok: false, problem: `Too many wrong tries: wait ${waitWords(wait)}.`, wait };
  const right = pinShaped(pin) && await (async () => { const h = await hashOf(pin, rec!.salt); return !!h && same(rec!.hash, h); })();
  const kept = rec;
  if (right) {
    if (kept.wrong || kept.waitUntil) { kept.wrong = 0; kept.waitUntil = 0; await writePinRecord(kept); }
    return { ok: true };
  }
  kept.wrong++;
  if (kept.wrong >= PIN_TRIES) {
    const s = PIN_WAITS_S[Math.min(kept.wrong - PIN_TRIES, PIN_WAITS_S.length - 1)];
    kept.waitUntil = now + s * 1000;
    await writePinRecord(kept);
    return { ok: false, problem: `Wrong PIN. Too many wrong tries: wait ${waitWords(s)}.`, wait: s };
  }
  await writePinRecord(kept);
  const left = PIN_TRIES - kept.wrong;
  return { ok: false, problem: `Wrong PIN · ${left} ${left === 1 ? 'try' : 'tries'} left before a wait.` };
}

/** When it's asked for, changed (inside the unlocked screen). */
export async function setPinAsk(ask: PinAsk): Promise<boolean> {
  if (!rec || !PIN_ASKS.includes(ask)) return false;
  const next = { ...rec, ask };
  if (!(await writePinRecord(next))) return false;
  rec = next;
  return true;
}

/** 🫆 Forgot the PIN (after the warning, answered Yes): both saved keys and the PIN erased from this device. */
export async function forgotPin(): Promise<void> {
  await forgetKeys();
  await writePinRecord(null);
  rec = null;
  lastClosed = 0;
}

/** Seconds as words: "30 s", "2 min", "1 min 30 s". */
export function waitWords(s: number): string {
  const m = Math.floor(s / 60), r = s % 60;
  return m ? `${m} min${r ? ` ${r} s` : ''}` : `${s} s`;
}
