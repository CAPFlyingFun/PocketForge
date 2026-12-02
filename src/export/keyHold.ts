// export/keyHold.ts
// ------------------------------------------------------------
// 🔑 THE ANDROID SIGNING KEY, HELD FOR THIS SESSION ONLY. An app's updates must be signed with the same key it was
// first signed with, so the key lasts for years -- and it's a credential: whoever has it can sign an "update" of the
// game. Joshua's rules for credentials hold here as for Forge AI's keys (ai/keys.ts):
//
//   • KEPT IN A FILE THE PERSON KEEPS, NOT IN THE BROWSER. Made once (✨ Make a key), it's saved straight away as
//     PocketForge-signing-key.pfkey (Files › Downloads on an iPhone), and each session it's picked from there
//     (⤒ Use my key file). Nothing of it is written to localStorage, sessionStorage, IndexedDB, a cookie, the project,
//     a snapshot, an export or a Forge Pack: a game's code runs in this same page and could read those.
//   • HELD IN THIS MODULE'S OWN VARIABLE, as a key the browser won't hand out. Once read, the private key is given to
//     the browser's cryptography as non-extractable and the file's bytes are wiped: what's held can sign and can't
//     be read, and nothing outside this module can reach it. It's gone when the page closes; Forget lets it go at once.
//   • NEVER TAKEN IN AFTER A GAME HAS PLAYED. What a game's code left running could watch a file being read or a key
//     being made. Once a game has played since PocketForge opened, making or reading a key asks for PocketForge to be
//     opened afresh first (a key already held stays held: it's out of reach).
//   • THE BROWSER'S OWN CRYPTOGRAPHY, TAKEN AS THIS MODULE LOADS (main.ts imports it first, before any game can run).
// Only its certificate (the public half) is ever shown, as a short fingerprint.
// ------------------------------------------------------------
import { playedBefore } from '../ai/keys';
import { fingerprint, keyFileBytes, keyFromFileBytes, keyWorks, makeSigningKey, type Signer, type SigningKey } from './apkSign';

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;
const S: SubtleCrypto | null = globalThis.crypto?.subtle ?? null;
const importKey = S ? S.importKey.bind(S) : null;
const signWith = S ? S.sign.bind(S) : null;
const readBlob = typeof Blob !== 'undefined' ? Function.prototype.call.bind(Blob.prototype.arrayBuffer) as (b: Blob) => Promise<ArrayBuffer> : null;

let held: { key: CryptoKey; cert: Uint8Array; created: string; print: string; madeHere: boolean } | null = null;
const listeners = new Set<() => void>();
const tell = () => { for (const f of listeners) try { f(); } catch { /* a panel gone */ } };

/** What's shown of the held key: when it was made, its fingerprint, and whether it was made in this session. */
export interface HeldKey { created: string; print: string; madeHere: boolean }
export function heldKey(): HeldKey | null { return held ? { created: held.created, print: held.print, madeHere: held.madeHere } : null; }
export function onKeyChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/** Why a key can't be taken in now (a game has played since PocketForge opened), or null. */
export function keyBlocked(): string | null {
  if (!S || !importKey || !signWith) return 'This browser has no WebCrypto, which signing needs.';
  if (playedBefore()) return 'A game has played since PocketForge opened, and its code could still be listening. Open PocketForge afresh, then use your key before playing.';
  return null;
}

function wipe(b: Uint8Array) { for (let i = 0; i < b.length; i++) b[i] = 0; }

async function hold(key: SigningKey, madeHere: boolean): Promise<void> {
  const priv = await importKey!('pkcs8', key.pkcs8, RSA, false, ['sign']);
  held = { key: priv, cert: key.cert, created: key.created, print: await fingerprint(key.cert), madeHere };
  wipe(key.pkcs8);
  tell();
}

/**
 * A new key: made, its file's bytes handed to `save` (the sheet downloads it: PocketForge-signing-key.pfkey), then
 * held. The bytes are wiped once `save` returns.
 */
export async function makeKey(save: (file: Uint8Array) => void): Promise<void> {
  const why = keyBlocked();
  if (why) throw new Error(why);
  const key = await makeSigningKey(new Date(), S!);
  const file = keyFileBytes(key);
  try { save(file); } finally { setTimeout(() => wipe(file), 15_000); }
  await hold(key, true);
}

/** A key from the person's key file, checked (its private half matches its certificate) and held. */
export async function useKeyFile(file: Blob): Promise<void> {
  const why = keyBlocked();
  if (why) throw new Error(why);
  if (file.size > 64 * 1024) throw new Error("That isn't a PocketForge signing key file (PocketForge-signing-key.pfkey).");
  const bytes = new Uint8Array(await readBlob!(file));
  try {
    const key = keyFromFileBytes(bytes);
    if (!(await keyWorks(key))) throw new Error("That key file's two halves don't match: it may be damaged.");
    await hold(key, false);
  } finally { wipe(bytes); }
}

/** The held key let go. */
export function forgetKey(): void { held = null; tell(); }

/** Something that signs as the held key (for apk.ts), or null with none held. */
export function heldSigner(): Signer | null {
  const h = held;
  if (!h) return null;
  return { cert: h.cert, sign: async (data) => new Uint8Array(await signWith!(RSA, h.key, data)) };
}
