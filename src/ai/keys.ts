// ai/keys.ts
// ------------------------------------------------------------
// 🔑 FORGE AI'S KEYS: the maker's own OpenAI and Claude keys, SAVED ON THIS DEVICE until Forget, and the one way a
// request carrying one ever leaves the page. Games never need AI; this is the optional part, and it's built so a key
// can't leak (Joshua's rules, each one tested in scripts/test-ai.mts and scripts/test-ai-vault.mts):
//
//   • SAVED ON THIS DEVICE, LOCKED, UNTIL FORGET (Joshua, 2026-12-03: "It doesn’t end after a session… it’s saved
//     locally on device and says so… It shouldn’t clear it… never do that" -- a phone that drops a Home Screen app
//     while you copy the second key had taken the first with it, as keys were in memory only until then). Held in two
//     of this module's own variables -- a closure nothing outside can reach: never on window, never in an object
//     handed back (only hasKey() and a masked hint, "sk-…4f2a") -- and saved in the device's own database
//     (IndexedDB 'pocketforge-keys') ENCRYPTED, AES-GCM, with a key the browser made non-extractable: what's saved is
//     useless off this device, and nothing on it shows the key as text. Read back as this module loads (before any
//     game has run). Never in localStorage, sessionStorage, a cookie, the clipboard, the project, a snapshot, an
//     export or a Forge Pack. Forget (one) and "Forget keys now" take it off the device as well.
//     WHAT IT CAN'T STOP, SAID TO JOSHUA: a game's own code runs in this same page, and code written to do it could
//     open that database and use the lock on this device -- the 🤖 sheet's "a game has been played" warning stands.
//   • HANDED TO NOTHING A GAME COULD HAVE REPLACED. A game's code runs in this same page, and could replace a built-in
//     method (Map.prototype.get, String.prototype.slice, RegExp.prototype.exec…) to see what's handed to it. So a key
//     is never kept in a Map, and is only ever read with ===, [i], .length and + (keyText below): checking its shape,
//     its hint, finding it in a text and hiding it are written out by hand.
//   • ONLY TO ITS PROVIDER, STRAIGHT FROM THIS DEVICE. There's no PocketForge server in between (none is needed, none
//     exists). A key goes only to its own provider's address (api.openai.com / api.anthropic.com: anything else is
//     refused), with redirects refused (a redirect can't carry it elsewhere), no cookies and no referrer.
//   • THROUGH THE BROWSER'S OWN fetch, CAPTURED AS THIS MODULE LOADS -- before any game has run (the editor imports it
//     as the page opens, never later: a capture made after a game ran could be the game's). Game code (and an
//     imported project's Custom code) runs in this same page, so it could replace window.fetch to watch requests: the
//     captured one is the only one ever used, and if window.fetch has been replaced since, nothing is sent at all --
//     and the maker is told why. The request's options and headers are objects with no prototype, so a getter a game
//     put on Object.prototype can't read them on their way into fetch. The reply is read with the captured
//     Response.prototype.text.
//   • NEVER WHILE A GAME IS PLAYING. The editor tells this module how to know (whenPlaying); until it does, the play
//     overlay on the page is looked for. If the check itself fails, it counts as playing (nothing is sent). And once a
//     game HAS been played (whenPlayed), the 🤖 Forge AI sheet says so: what a game's code left running could watch a
//     key being typed into the page, so it suggests opening PocketForge afresh before pasting one. (Joshua's own rule
//     saw this coming: "session-only keys… until play-testing is properly isolated from editor storage"; since 2026-12-03
//     they're saved on the device, at his word.)
//   • NEVER SHOWN. Every error message, log line and AI reply goes through redact(): anything shaped like a key
//     (sk-…, sk-ant-…, a Bearer token, a header written out…) and the exact keys held become "[key hidden]" before
//     it's shown or kept.
// What the AI sends back is DATA (ai/answer.ts): nothing here or anywhere in ai/ ever runs it.
// ------------------------------------------------------------

/** The AI providers a maker can bring a key for. */
export type Provider = 'openai' | 'claude';

/** Every provider, in the order the 🤖 Forge AI sheet lists them. */
export const PROVIDERS: readonly Provider[] = ['openai', 'claude'];

/** A provider's name, as said to the maker. */
export const PROVIDER_NAME: Record<Provider, string> = { openai: 'OpenAI', claude: 'Claude' };

/** The only place each provider's key is ever sent: a request to anywhere else is refused before it's made. */
export const PROVIDER_ORIGIN: Record<Provider, string> = { openai: 'https://api.openai.com/v1/', claude: 'https://api.anthropic.com/v1/' };

/** What a provider's key looks like: its own prefix, then 16 or more letters, digits, - and _ (keyShaped). */
const KEY_SHAPE: Record<Provider, { starts: string; least: number }> = {
  openai: { starts: 'sk-', least: 16 },
  claude: { starts: 'sk-ant-', least: 16 },
};
/** No key is longer than this (a paste with more in it is refused, not trimmed and guessed at). */
const KEY_MOST = 300;

/** What a hidden key becomes in anything shown or kept. */
export const HIDDEN = '[key hidden]';

// ------------------------------------------------------------
// The browser's own pieces, captured as this module loads (before any game has run)
// ------------------------------------------------------------
type FetchFn = typeof fetch;
const host: { fetch?: FetchFn } | undefined = typeof window !== 'undefined' ? (window as unknown as { fetch?: FetchFn }) : undefined;
/** window.fetch as it was when this module loaded: what's checked against before every request. */
const nativeFetch: FetchFn | undefined = host && typeof host.fetch === 'function' ? host.fetch : undefined;
/** The one fetch ever used to send a key. */
const send: FetchFn | undefined = nativeFetch ? nativeFetch.bind(host) : undefined;
/** Reading a reply's text (Response.prototype.text as it was). */
const readText: ((this: Response) => Promise<string>) | undefined = typeof Response !== 'undefined' ? Response.prototype.text : undefined;
const Abort: typeof AbortController | undefined = typeof AbortController !== 'undefined' ? AbortController : undefined;
/** Calling a captured function (Reflect.apply as it was: a game's Function.prototype.call is never asked). */
const applyFn = Reflect.apply;
const later = globalThis.setTimeout.bind(globalThis);
const stopLater = globalThis.clearTimeout.bind(globalThis);

// ------------------------------------------------------------
// ✋ keyText: reading a key with nothing a game could have replaced -- only ===, <=, [i], .length and +
// (no String.prototype method, no RegExp, no Map, no iterator: each of those can be swapped by code in this page)
// ------------------------------------------------------------
/** A space, a tab, a line break (and the other blanks a paste can carry). */
function isSpace(c: string): boolean {
  return c <= ' ' || c === '\u00a0' || c === '\u1680' || (c >= '\u2000' && c <= '\u200b') || c === '\u2028' || c === '\u2029' || c === '\u202f' || c === '\u205f' || c === '\u3000' || c === '\ufeff';
}
/** s[from..to), by hand. */
function part(s: string, from: number, to: number): string { let out = ''; for (let i = from; i < to; i++) out += s[i]; return out; }
/** s without the blanks round it, by hand. */
function trimmed(s: string): string {
  let a = 0, b = s.length;
  while (a < b && isSpace(s[a])) a++;
  while (b > a && isSpace(s[b - 1])) b--;
  return part(s, a, b);
}
/** Does s start with pre? By hand. */
function startsWith(s: string, pre: string): boolean {
  if (s.length < pre.length) return false;
  for (let i = 0; i < pre.length; i++) if (s[i] !== pre[i]) return false;
  return true;
}
/** Is k its provider's prefix and then 16 or more of a-z A-Z 0-9 - _? By hand. */
function keyShaped(p: Provider, k: string): boolean {
  const { starts, least } = KEY_SHAPE[p];
  if (!startsWith(k, starts) || k.length - starts.length < least) return false;
  for (let i = starts.length; i < k.length; i++) {
    const c = k[i];
    if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '-' || c === '_')) return false;
  }
  return true;
}
/** Where k is in s (from `from`), or -1. By hand. */
function indexIn(s: string, k: string, from = 0): number {
  if (!k) return -1;
  for (let i = from; i + k.length <= s.length; i++) {
    let j = 0;
    while (j < k.length && s[i + j] === k[j]) j++;
    if (j === k.length) return i;
  }
  return -1;
}
/** s with every k in it hidden, by hand. */
function hideAll(s: string, k: string): string {
  let at = indexIn(s, k);
  if (at < 0) return s;
  let out = '', from = 0;
  while (at >= 0) { out += part(s, from, at) + HIDDEN; from = at + k.length; at = indexIn(s, k, from); }
  return out + part(s, from, s.length);
}

// ------------------------------------------------------------
// 🔐 The keys: in this closure, nowhere else
// ------------------------------------------------------------
// (two variables, not a Map: a Map's methods are Map.prototype's, which a game can replace)
let openaiKey = '';
let claudeKey = '';
/** A provider's key ('' : none). */
function keyOf(p: Provider): string { return p === 'openai' ? openaiKey : p === 'claude' ? claudeKey : ''; }
function setKey(p: Provider, k: string) { if (p === 'openai') openaiKey = k; else if (p === 'claude') claudeKey = k; }
const listeners = new Set<() => void>();
function tell() { for (const fn of listeners) { try { fn(); } catch { /* (one listener's trouble isn't the keys') */ } } }

/** What holding a key came to: its masked hint and whether this device saved it -- or, refused, why (the key itself is never said back). */
export type HoldResult = { ok: true; hint: string; saved: Promise<boolean> } | { ok: false; problem: string };

/**
 * 🔑 Hold a provider's key and save it on this device (locked: see the top) until Forget. It's checked for its
 * provider's own shape first -- a Claude key in the OpenAI box, a key with a space in it, or anything that isn't a key
 * is refused in words, and nothing is held. `saved` says, once it's done, whether the device kept it.
 */
export function holdKey(provider: Provider, typed: string): HoldResult {
  if (provider !== 'openai' && provider !== 'claude') return { ok: false, problem: 'There’s no such provider.' };
  let k = trimmed(typeof typed === 'string' ? typed : '');
  // (a paste with quotes round it: the key inside them)
  const q = k.length >= 2 ? k[0] : '';
  if ((q === '"' || q === "'" || q === '`') && k[k.length - 1] === q) k = trimmed(part(k, 1, k.length - 1));
  const name = PROVIDER_NAME[provider];
  if (!k) return { ok: false, problem: 'Paste a key first.' };
  if (k.length > KEY_MOST) return { ok: false, problem: 'That’s longer than any key: paste the key on its own.' };
  for (let i = 0; i < k.length; i++) if (isSpace(k[i])) return { ok: false, problem: 'That has a space or a line break in it: paste the key on its own.' };
  const ant = startsWith(k, 'sk-ant-');
  if (provider === 'openai' && ant) return { ok: false, problem: 'That’s a Claude key (it starts sk-ant-): put it in the Claude box.' };
  if (provider === 'claude' && startsWith(k, 'sk-') && !ant) return { ok: false, problem: 'That looks like an OpenAI key: put it in the OpenAI box. Claude keys start sk-ant-.' };
  if (!keyShaped(provider, k)) return { ok: false, problem: `That doesn’t look like ${name === 'OpenAI' ? 'an' : 'a'} ${name} key: ${name} keys start ${KEY_SHAPE[provider].starts}` };
  setKey(provider, k);
  setSaved(provider, false);
  tell();
  const saved = saveKey(provider, k).then((ok) => {
    if (ok && keyOf(provider) === k) { setSaved(provider, true); tell(); }
    // (Forget pressed while it was being saved: taken off the device again)
    else if (ok && !keyOf(provider)) return unsave([provider]).then(() => false);
    return ok;
  });
  return { ok: true, hint: hintOf(provider, k), saved };
}

/** Whether a held key is saved on this device (false: held until PocketForge closes, as the device wouldn't keep it). */
export function keySaved(provider: Provider): boolean { return provider === 'openai' ? savedOpenai : provider === 'claude' ? savedClaude : false; }
let savedOpenai = false;
let savedClaude = false;
function setSaved(p: Provider, on: boolean) { if (p === 'openai') savedOpenai = on; else if (p === 'claude') savedClaude = on; }

// (an input's value set with the browser's own setter, taken as this module loads: a game's code could replace it)
const inputValue = typeof HTMLInputElement !== 'undefined' ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value') : undefined;

/**
 * 👁 A saved key put into its own box on the 🤖 sheet -- a password box, so it shows as •••••••• until 👁 is pressed,
 * and then it can be selected and copied (Joshua, 2026-12-03: "Make it like Storm ⛈️ Tracker… a default ••••••••• look
 * and you can press 👁️ to see… you can always copy all by selecting all"). Set straight into the box: the key is
 * never handed back as text to whoever asks. False: no key is held (the box is left as it is).
 */
export function keyIntoBox(provider: Provider, box: HTMLInputElement): boolean {
  const k = keyOf(provider);
  if (!k) return false;
  if (inputValue?.set) applyFn(inputValue.set, box, [k]); else box.value = k;
  return true;
}

/** Whether a key is held for a provider. */
export function hasKey(provider: Provider): boolean { return keyOf(provider) !== ''; }

/** The providers a key is held for. */
export function heldProviders(): Provider[] { return PROVIDERS.filter((p) => keyOf(p) !== ''); }

/** A held key's masked hint -- its provider's prefix and its last four ("sk-…4f2a", "sk-ant-…9c1d") -- or null. */
export function keyHint(provider: Provider): string | null {
  const k = keyOf(provider);
  return k ? hintOf(provider, k) : null;
}
function hintOf(provider: Provider, k: string): string { return KEY_SHAPE[provider].starts + '…' + part(k, k.length > 4 ? k.length - 4 : 0, k.length); }

/** 🗑 Let go of one provider's key at once, and take it off this device (a request under way with it is stopped too). */
export function forgetKey(provider: Provider): Promise<void> {
  cancelRequests(provider);
  if (keyOf(provider)) { setKey(provider, ''); setSaved(provider, false); tell(); }
  return unsave([provider]);
}

/** 🗑 "Forget keys now": every key let go at once and taken off this device, and every request under way stopped. */
export function forgetKeys(): Promise<void> {
  cancelRequests();
  if (openaiKey || claudeKey) { openaiKey = ''; claudeKey = ''; savedOpenai = false; savedClaude = false; tell(); }
  return unsave(PROVIDERS);
}

// ------------------------------------------------------------
// 💾 Saved on this device: IndexedDB, encrypted with a lock the browser won't hand out
// ------------------------------------------------------------
// (the browser's own pieces taken as this module loads, as fetch is: the key's bytes go only through these)
const VAULT_DB = 'pocketforge-keys';
const VAULT_STORE = 'vault';
const LOCK_ID = 'lock';
const idb: IDBFactory | undefined = typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function' ? indexedDB : undefined;
const openDb = idb ? idb.open.bind(idb) : undefined;
const subtle: SubtleCrypto | undefined = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
const makeLock = subtle ? subtle.generateKey.bind(subtle) : undefined;
const lockUp = subtle ? subtle.encrypt.bind(subtle) : undefined;
const unlock = subtle ? subtle.decrypt.bind(subtle) : undefined;
const randomFill = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function' ? crypto.getRandomValues.bind(crypto) : undefined;
const Bytes = Uint8Array;
/** Every character a key can hold (keyShaped): a key becomes bytes, and bytes a key, by hand through this. */
const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
function keyBytes(k: string): Uint8Array {
  const out = new Bytes(k.length);
  for (let i = 0; i < k.length; i++) { let j = 0; while (j < KEY_CHARS.length && KEY_CHARS[j] !== k[i]) j++; out[i] = j; }
  return out;
}
function bytesKey(b: Uint8Array): string {
  let k = '';
  for (let i = 0; i < b.length; i++) { const c = KEY_CHARS[b[i]]; if (c === undefined) return ''; k += c; }
  return k;
}
/** One saved key: the bytes it was locked with, and what the lock made of it. */
interface Locked { iv: Uint8Array; data: ArrayBuffer }

/** The device's database (null: there's none here, or it wouldn't open). */
function vault(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    if (!openDb) { done(null); return; }
    try {
      const req = openDb(VAULT_DB, 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore(VAULT_STORE); } catch { /* (it's there) */ } };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
    } catch { done(null); }
  });
}
/** A request answered (null: it failed). */
function answer<T>(run: () => IDBRequest<T>): Promise<T | null> {
  return new Promise((done) => {
    try { const r = run(); r.onsuccess = () => done(r.result); r.onerror = () => done(null); } catch { done(null); }
  });
}
const store = (db: IDBDatabase, mode: IDBTransactionMode) => db.transaction(VAULT_STORE, mode).objectStore(VAULT_STORE);
/** The device's lock: made once, non-extractable (it can lock and unlock here, and can't be read or taken anywhere). */
async function lockOf(db: IDBDatabase, make: boolean): Promise<CryptoKey | null> {
  const had = await answer<CryptoKey>(() => store(db, 'readonly').get(LOCK_ID));
  if (had || !make || !makeLock) return had ?? null;
  try {
    const made = await makeLock({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey;
    const put = await answer(() => store(db, 'readwrite').put(made, LOCK_ID));
    return put === null ? null : made;
  } catch { return null; }
}

/** 💾 Save a key on this device, locked. False: this device wouldn't (no database, private browsing, full). */
async function saveKey(p: Provider, k: string): Promise<boolean> {
  if (!lockUp || !randomFill) return false;
  const db = await vault();
  if (!db) return false;
  try {
    const lock = await lockOf(db, true);
    if (!lock) return false;
    const iv = new Bytes(12);
    randomFill(iv);
    const plain = keyBytes(k);
    const data = await lockUp({ name: 'AES-GCM', iv }, lock, plain);
    for (let i = 0; i < plain.length; i++) plain[i] = 0;
    const rec: Locked = { iv, data };
    return (await answer(() => store(db, 'readwrite').put(rec, p))) !== null;
  } catch { return false; } finally { try { db.close(); } catch { /* fine */ } }
}

/** 🗑 Keys taken off this device. */
async function unsave(ps: readonly Provider[]): Promise<void> {
  const db = await vault();
  if (!db) return;
  try { for (const p of ps) await answer(() => store(db, 'readwrite').delete(p)); } finally { try { db.close(); } catch { /* fine */ } }
}

/** Whether this device keeps things in its database ('unknown' until the keys are read back as the page opens). */
export type VaultState = 'unknown' | 'none' | 'ok';
let vaultIs: VaultState = 'unknown';
export function vaultState(): VaultState { return vaultIs; }

/** 🔐 The keys screen's PIN, kept beside the keys (ai/keyPin.ts: a salted hash, never the digits). */
const PIN_ID = 'pin';
/** The PIN's record as it was saved (null: none, or no database here). */
export async function readPinRecord(): Promise<unknown> {
  const db = await vault();
  if (!db) return null;
  try { return (await answer(() => store(db, 'readonly').get(PIN_ID))) ?? null; } finally { try { db.close(); } catch { /* fine */ } }
}
/** The PIN's record saved (null: taken off the device). False: this device wouldn't. */
export async function writePinRecord(rec: unknown): Promise<boolean> {
  const db = await vault();
  if (!db) return false;
  try {
    if (rec === null) { await answer(() => store(db, 'readwrite').delete(PIN_ID)); return true; }
    return (await answer(() => store(db, 'readwrite').put(rec, PIN_ID))) !== null;
  } finally { try { db.close(); } catch { /* fine */ } }
}

/** 📂 The keys saved on this device, read back into this module as it loads (before any game has run). */
async function loadSaved(): Promise<void> {
  if (!unlock || !lockUp) { vaultIs = 'none'; return; }
  const db = await vault();
  vaultIs = db ? 'ok' : 'none';
  if (!db) return;
  try {
    const lock = await lockOf(db, false);
    if (!lock) return;
    let any = false;
    for (const p of PROVIDERS) {
      const rec = await answer<Locked>(() => store(db, 'readonly').get(p));
      if (!rec || !rec.iv || !rec.data) continue;
      try {
        const plain = new Bytes(await unlock({ name: 'AES-GCM', iv: rec.iv }, lock, rec.data));
        const k = bytesKey(plain);
        for (let i = 0; i < plain.length; i++) plain[i] = 0;
        // (a key typed since the page opened wins over the saved one)
        if (k && keyShaped(p, k) && !keyOf(p)) { setKey(p, k); setSaved(p, true); any = true; }
      } catch { /* (a saved key this device can't unlock now: left as it is, not held) */ }
    }
    if (any) tell();
  } finally { try { db.close(); } catch { /* fine */ } }
}

/** The saved keys read back (a promise: the 🤖 sheet and the tests wait on it; it never fails). */
export const keysLoaded: Promise<void> = loadSaved().catch(() => undefined);

/** Told when a key is held or let go (the sheet's dots, the assistant's "🤖 Ask Forge AI"). Returns a way to stop. */
export function onKeysChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

// ------------------------------------------------------------
// 🙈 Redaction: what's shown or kept never holds a key
// ------------------------------------------------------------
/** Text shaped like a credential (the well-known prefixes: ordinary words and code never match). */
const KEY_TEXT: [RegExp, string][] = [
  [/\bsk-ant-[A-Za-z0-9_*.-]{4,}/g, HIDDEN], // Anthropic (even cut short, or starred by the provider)
  [/\bsk-[A-Za-z0-9_*.-]{8,}/g, HIDDEN], // OpenAI (sk-proj-…, sk-svcacct-…, sk-…) and the like
  [/\b(x-api-key|authorization|api[_-]?key)(["']?\s*[:=]\s*["']?)(?!\[key hidden\]|Bearer\b)[^\s"',;}]{6,}/gi, `$1$2${HIDDEN}`], // a header or field written out
  [/\bBearer\s+(?!\[key hidden\])[A-Za-z0-9._~+/=*-]{8,}/gi, `Bearer ${HIDDEN}`],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, HIDDEN], // GitHub
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, HIDDEN],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, HIDDEN], // Google
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, HIDDEN], // Slack
];

/**
 * 🙈 Text made safe to show or keep: the exact keys held, and anything shaped like a key, become "[key hidden]".
 * Every error message, log line, prompt and AI reply in ai/ goes through it.
 */
export function redact(x: unknown): string {
  // (an error's words by its own field: `instanceof` would ask Error[Symbol.hasInstance], which a game can replace)
  const msg = x !== null && typeof x === 'object' ? (x as { message?: unknown }).message : undefined;
  let s = typeof x === 'string' ? x : typeof msg === 'string' ? msg : x === undefined || x === null ? '' : String(x);
  if (openaiKey) s = hideAll(s, openaiKey);
  if (claudeKey) s = hideAll(s, claudeKey);
  for (const [re, to] of KEY_TEXT) s = s.replace(re, to);
  return s;
}

/** Does this text hold anything shaped like a key, or a key that's held? (An AI's answer with one is refused.) */
export function looksLikeKey(text: string): boolean {
  if (typeof text !== 'string' || !text) return false;
  if ((openaiKey && indexIn(text, openaiKey) >= 0) || (claudeKey && indexIn(text, claudeKey) >= 0)) return true;
  return KEY_TEXT.some(([re]) => { re.lastIndex = 0; const hit = re.test(text); re.lastIndex = 0; return hit; });
}

// ------------------------------------------------------------
// 🎮 Never while a game plays
// ------------------------------------------------------------
let playingCheck: (() => boolean) | null = null;
let playedCheck: (() => boolean) | null = null;

/**
 * The editor's way of telling whether a game has been played since the page opened (editor: `() => playWatch.plays >
 * 0`). A game's code runs in this same page, and what it left running (a timer, a listener) could watch a key being
 * TYPED -- so the 🤖 Forge AI sheet says so, and suggests opening PocketForge afresh before pasting one.
 */
export function whenPlayed(check: (() => boolean) | null): void { playedCheck = check; }

/** Whether a game has been played since the page opened (the editor's hook; false when it hasn't said). */
export function playedBefore(): boolean {
  try { return !!playedCheck?.(); } catch { return true; }
}

/** The editor's way of telling whether a game is being played now (editor: `() => playWatch.game !== null`). */
export function whenPlaying(check: (() => boolean) | null): void { playingCheck = check; }

/** Whether a game is playing: the editor's hook, or the play overlay on the page. A check that fails counts as yes. */
export function isPlaying(): boolean {
  try {
    if (playingCheck?.()) return true;
    const d = typeof document !== 'undefined' ? (document as Partial<Document>) : undefined;
    return !!d?.querySelector?.('.play-overlay');
  } catch { return true; }
}

// ------------------------------------------------------------
// ❌ Errors, in plain words
// ------------------------------------------------------------
/** Why Forge AI didn't get an answer. */
export type AiErrorKind =
  | 'no-key' | 'playing' | 'fetch-replaced' | 'no-fetch' | 'not-allowed'
  | 'timeout' | 'offline' | 'network' | 'cancelled' | 'http' | 'empty';

/** A Forge AI problem: its kind, and a message in plain words -- redacted as it's made, so it's safe to show or log. */
export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly status?: number;
  constructor(kind: AiErrorKind, message: string, status?: number) {
    super(redact(message));
    this.name = 'AiError';
    this.kind = kind;
    if (status !== undefined) this.status = status;
  }
}

/** Why nothing can be sent right now (null: it can). Checked before every request. */
export function sendProblem(): { kind: AiErrorKind; problem: string } | null {
  if (isPlaying()) return { kind: 'playing', problem: 'A game is playing: Forge AI sends nothing while one plays. Stop the game (■) and ask again.' };
  if (!send || !host) return { kind: 'no-fetch', problem: 'This browser can’t send requests from here.' };
  if (host.fetch !== nativeFetch) return { kind: 'fetch-replaced', problem: 'Forge AI won’t send your key: something on this page has replaced the browser’s fetch since PocketForge opened (a game’s code can). Close PocketForge and open it again, then ask.' };
  if (!readText || !Abort) return { kind: 'no-fetch', problem: 'This browser can’t send requests from here.' };
  return null;
}

// ------------------------------------------------------------
// 📡 The one way a key leaves: to its provider, with the captured fetch
// ------------------------------------------------------------
/** A request to a provider (the key is added here, never by the caller). */
export interface KeyedRequest {
  method: 'GET' | 'POST';
  /** JSON text (POST). */
  body?: string;
  /** How long to wait, in ms, before giving up. */
  timeoutMs: number;
}
/** A provider's reply: its status and its text (nothing of the request -- never the key). */
export interface KeyedReply { ok: boolean; status: number; text: string }

/** The requests under way (so Forget can stop them). */
const inflight = new Map<AbortController, Provider>();
/** Those stopped by cancelRequests (their error says so). */
const cancelled = new WeakSet<AbortController>();

/** Stop every request under way (or a provider's): each one ends with "cancelled". */
export function cancelRequests(provider?: Provider): void {
  for (const [ctl, p] of inflight) if (!provider || p === provider) { cancelled.add(ctl); ctl.abort(); }
}

/**
 * 📡 Send a request to a provider with its key: refused unless a key is held, no game is playing, window.fetch is the
 * one this module captured, and `url` is on the provider's own address. Its headers are added here -- OpenAI's
 * Authorization: Bearer; Claude's x-api-key, anthropic-version 2023-06-01 and anthropic-dangerous-direct-browser-access
 * -- in objects with no prototype. Throws an AiError in plain words (redacted).
 */
export async function keyedFetch(provider: Provider, url: string, req: KeyedRequest): Promise<KeyedReply> {
  const name = PROVIDER_NAME[provider];
  if (!name) throw new AiError('not-allowed', 'There’s no such provider.');
  const why = sendProblem();
  if (why) throw new AiError(why.kind, why.problem);
  if (typeof url !== 'string' || !url.startsWith(PROVIDER_ORIGIN[provider])) throw new AiError('not-allowed', `Forge AI only ever sends ${name === 'OpenAI' ? 'an' : 'a'} ${name} key to ${PROVIDER_ORIGIN[provider]}.`);
  const key = keyOf(provider);
  if (!key) throw new AiError('no-key', `No ${name} key is saved: open 🤖 Forge AI and paste one (it’s saved on this device until you press Forget).`);

  // (no prototype: nothing a game put on Object.prototype is asked for while fetch reads them)
  const headers = Object.create(null) as Record<string, string>;
  if (provider === 'openai') headers['Authorization'] = 'Bearer ' + key;
  else {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  }
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  const ctl = new Abort!();
  let timedOut = false;
  const timer = later(() => { timedOut = true; ctl.abort(); }, Math.max(1, req.timeoutMs));
  inflight.set(ctl, provider);
  const init = Object.create(null) as RequestInit;
  init.method = req.method;
  init.headers = headers;
  if (req.body !== undefined) init.body = req.body;
  init.signal = ctl.signal;
  init.redirect = 'error';
  init.credentials = 'omit';
  init.referrerPolicy = 'no-referrer';
  init.cache = 'no-store';
  init.mode = 'cors';
  try {
    const res = await send!(url, init);
    const text = await (applyFn(readText!, res, []) as Promise<string>);
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    if (cancelled.has(ctl)) throw new AiError('cancelled', `The request to ${name} was stopped.`);
    if (timedOut) throw new AiError('timeout', `${name} took longer than ${Math.round(req.timeoutMs / 1000)} s to answer, so it was stopped. Nothing was changed: try again, or ask for something smaller.`);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AiError('offline', 'You’re offline: Forge AI needs the internet (everything else in PocketForge works offline).');
    if (err instanceof AiError) throw err;
    throw new AiError('network', `Couldn’t reach ${name} (the internet, or the browser stopped the request): ${redact(err)}`);
  } finally {
    stopLater(timer);
    inflight.delete(ctl);
  }
}
