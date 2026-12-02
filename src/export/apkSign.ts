// export/apkSign.ts
// ------------------------------------------------------------
// 🔑 AN APP SIGNED ON THE PHONE. Android installs only a signed .apk, and an update only over an app signed with
// the same key. Signing here uses the browser's own cryptography (WebCrypto) and nothing else:
//   - a KEY: RSA 2048, made once on the device (keyStore.ts keeps it, and a backup file of it);
//   - its CERTIFICATE: self-signed, made here with a small DER writer (Android doesn't check who signed it, only that
//     every update is signed by the same one);
//   - APK SIGNATURE SCHEME v2 (Android 7 and later, which is all PocketForge's apps ask for): the zip's three parts
//     hashed in 1 MB pieces and that signed, in a block put between the files and their directory.
// Pure: no DOM -- runs in a browser and in Node (the tests; GitHub checks the result with Android's apksigner).
// ------------------------------------------------------------
import type { ZipLaid } from './zip';

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('This browser has no WebCrypto (it needs a secure page: https or the app itself).');
  return s;
};
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

// ------------------------------------------------------------
// DER: just what a certificate needs
// ------------------------------------------------------------
function derLen(n: number): number[] {
  if (n < 0x80) return [n];
  const b: number[] = [];
  while (n > 0) { b.unshift(n & 0xff); n >>>= 8; }
  return [0x80 | b.length, ...b];
}
function der(tag: number, ...content: Uint8Array[]): Uint8Array {
  const len = content.reduce((s, c) => s + c.length, 0);
  const head = [tag, ...derLen(len)];
  const out = new Uint8Array(head.length + len);
  out.set(head, 0);
  let o = head.length;
  for (const c of content) { out.set(c, o); o += c.length; }
  return out;
}
const seq = (...c: Uint8Array[]) => der(0x30, ...c);
const set = (...c: Uint8Array[]) => der(0x31, ...c);
function oid(s: string): Uint8Array {
  const n = s.split('.').map(Number);
  const out = [40 * n[0] + n[1]];
  for (const v of n.slice(2)) {
    const b = [v & 0x7f];
    let x = Math.floor(v / 128);
    while (x > 0) { b.unshift((x & 0x7f) | 0x80); x = Math.floor(x / 128); }
    out.push(...b);
  }
  return der(0x06, new Uint8Array(out));
}
const NULL = new Uint8Array([0x05, 0x00]);
const utf8 = (s: string) => der(0x0c, new TextEncoder().encode(s));
function integer(bytes: Uint8Array): Uint8Array {
  let b = bytes;
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) { const p = new Uint8Array(b.length + 1); p.set(b, 1); b = p; }
  return der(0x02, b);
}
/** UTCTime before 2050, GeneralizedTime from it (as X.509 says). */
function time(d: Date): Uint8Array {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  const rest = `${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  const y = d.getUTCFullYear();
  return y < 2050 ? der(0x17, new TextEncoder().encode(p(y % 100) + rest)) : der(0x18, new TextEncoder().encode(p(y, 4) + rest));
}
const SHA256_RSA = seq(oid('1.2.840.113549.1.1.11'), NULL);

/** A signing key: its private half (PKCS#8), its certificate (DER), and when it was made. */
export interface SigningKey {
  pkcs8: Uint8Array;
  cert: Uint8Array;
  created: string;
}

/** The name in every PocketForge certificate: nothing about the person (it's in every app they share). */
export const CERT_NAME = 'PocketForge Game Maker';

/** A new key and its self-signed certificate, good for 50 years (the Play Store asks 25 and more). */
export async function makeSigningKey(now = new Date(), s: SubtleCrypto = subtle()): Promise<SigningKey> {
  const pair = await s.generateKey(
    { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify'],
  ) as CryptoKeyPair;
  const spki = new Uint8Array(await s.exportKey('spki', pair.publicKey));
  const serial = globalThis.crypto.getRandomValues(new Uint8Array(8));
  serial[0] = (serial[0] & 0x7f) | 0x01;
  const name = seq(set(seq(oid('2.5.4.3'), utf8(CERT_NAME))), set(seq(oid('2.5.4.10'), utf8('PocketForge'))));
  const until = new Date(now.getTime());
  until.setUTCFullYear(until.getUTCFullYear() + 50);
  // (version 1: no extensions, as Android's own debug keys once were; Android reads only its public key)
  const tbs = seq(integer(serial), SHA256_RSA, name, seq(time(now), time(until)), name, spki);
  const sig = new Uint8Array(await s.sign(RSA, pair.privateKey, tbs));
  const cert = seq(tbs, SHA256_RSA, der(0x03, new Uint8Array([0]), sig));
  const pkcs8 = new Uint8Array(await s.exportKey('pkcs8', pair.privateKey));
  return { pkcs8, cert, created: now.toISOString() };
}

/** The SubjectPublicKeyInfo inside a certificate made by makeSigningKey (or any X.509: walked, not assumed). */
export function certPublicKey(cert: Uint8Array): Uint8Array {
  // Certificate › tbsCertificate › its elements: [0]version?, serial, alg, issuer, validity, subject, spki
  const read = (b: Uint8Array, o: number) => {
    let len = b[o + 1], h = 2;
    if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + b[o + 2 + i]; h = 2 + n; }
    return { tag: b[o], start: o + h, end: o + h + len };
  };
  const c = read(cert, 0), tbs = read(cert, c.start);
  let o = tbs.start;
  let first = read(cert, o);
  if (first.tag === 0xa0) { o = first.end; first = read(cert, o); }
  for (let i = 0; i < 5; i++) o = read(cert, o).end; // serial, alg, issuer, validity, subject
  const spki = read(cert, o);
  return cert.slice(o, spki.end);
}

/** A short fingerprint to show (SHA-256 of the certificate, its first 8 bytes): the same key, the same letters. */
export async function fingerprint(cert: Uint8Array): Promise<string> {
  const h = new Uint8Array(await subtle().digest('SHA-256', cert));
  return Array.from(h.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join(':').toUpperCase();
}

// ------------------------------------------------------------
// APK Signature Scheme v2
// ------------------------------------------------------------
const ALGO_RSA_PKCS1_SHA256 = 0x0103;
const V2_BLOCK_ID = 0x7109871a;
const CHUNK = 1 << 20;

function u32(n: number): Uint8Array { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; }
function u64(n: number): Uint8Array { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; }
function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** Android's "length-prefixed": a u32 length, then the bytes. */
const lp = (...parts: Uint8Array[]) => { const b = cat(...parts); return cat(u32(b.length), b); };

/** The v2 content digest: the zip's files, its directory and its end record, hashed in 1 MB pieces. */
export async function contentDigest(zip: ZipLaid): Promise<Uint8Array> {
  const sections = [zip.bytes.subarray(0, zip.cdOffset), zip.bytes.subarray(zip.cdOffset, zip.eocdOffset), zip.bytes.subarray(zip.eocdOffset)];
  const digests: Uint8Array[] = [];
  for (const s of sections) {
    for (let o = 0; o < s.length; o += CHUNK) {
      const piece = s.subarray(o, Math.min(s.length, o + CHUNK));
      digests.push(new Uint8Array(await subtle().digest('SHA-256', cat(new Uint8Array([0xa5]), u32(piece.length), piece))));
    }
  }
  return new Uint8Array(await subtle().digest('SHA-256', cat(new Uint8Array([0x5a]), u32(digests.length), ...digests)));
}

/**
 * The zip signed: its v2 signing block put in front of its directory, and the end record pointing past it.
 * (The digest is taken of the zip as laid, whose end record already points where the block will start: as v2 asks.)
 */
export async function signApk(zip: ZipLaid, signer: Signer): Promise<Uint8Array> {
  const digest = await contentDigest(zip);
  const signedData = cat(
    lp(lp(u32(ALGO_RSA_PKCS1_SHA256), lp(digest))), // digests
    lp(lp(signer.cert)),                            // certificates
    lp(),                                           // additional attributes: none
  );
  const signature = await signer.sign(signedData);
  const one = cat(lp(signedData), lp(lp(u32(ALGO_RSA_PKCS1_SHA256), lp(signature))), lp(certPublicKey(signer.cert)));
  const value = lp(lp(one));
  const pair = cat(u64(4 + value.length), u32(V2_BLOCK_ID), value);
  const sizeField = pair.length + 8 + 16; // pairs, the second size, the magic
  const block = cat(u64(sizeField), pair, u64(sizeField), new TextEncoder().encode('APK Sig Block 42'));
  const out = cat(zip.bytes.subarray(0, zip.cdOffset), block, zip.bytes.subarray(zip.cdOffset));
  // the end record's "directory starts at": past the block now
  new DataView(out.buffer).setUint32(zip.eocdOffset + block.length + 16, zip.cdOffset + block.length, true);
  return out;
}

/**
 * Something that signs as a key: its certificate, and a way to sign with it. The key itself needn't be reachable
 * (keyHold.ts holds one the browser won't hand out); the tests and GitHub's check make one from a SigningKey.
 */
export interface Signer {
  cert: Uint8Array;
  sign(data: Uint8Array): Promise<Uint8Array>;
}

/** A Signer from a key's bytes (the tests; GitHub's check). */
export async function signerOf(key: SigningKey): Promise<Signer> {
  const priv = await subtle().importKey('pkcs8', key.pkcs8, RSA, false, ['sign']);
  return { cert: key.cert, sign: async (data) => new Uint8Array(await subtle().sign(RSA, priv, data)) };
}

// ------------------------------------------------------------
// The key file (a backup the person keeps: PocketForge-signing-key.pfkey)
// ------------------------------------------------------------
// Bytes, read and written by hand (no JSON, no base64): "PFKEY1" and a line break, then the private key, the
// certificate and when it was made, each a 4-byte length and its bytes.
const KEY_MAGIC = [0x50, 0x46, 0x4b, 0x45, 0x59, 0x31, 0x0a]; // "PFKEY1\n"

export function keyFileBytes(key: SigningKey): Uint8Array {
  const created = new Uint8Array(key.created.length);
  for (let i = 0; i < key.created.length; i++) created[i] = key.created.charCodeAt(i) & 0x7f;
  const out = new Uint8Array(KEY_MAGIC.length + 12 + key.pkcs8.length + key.cert.length + created.length);
  let o = 0;
  for (const b of KEY_MAGIC) out[o++] = b;
  for (const part of [key.pkcs8, key.cert, created]) {
    const n = part.length;
    out[o++] = n & 0xff; out[o++] = (n >>> 8) & 0xff; out[o++] = (n >>> 16) & 0xff; out[o++] = (n >>> 24) & 0xff;
    for (let i = 0; i < n; i++) out[o++] = part[i];
  }
  return out;
}

export function keyFromFileBytes(b: Uint8Array): SigningKey {
  const bad = () => new Error("That isn't a PocketForge signing key file (PocketForge-signing-key.pfkey).");
  if (b.length < KEY_MAGIC.length + 12) throw bad();
  for (let i = 0; i < KEY_MAGIC.length; i++) if (b[i] !== KEY_MAGIC[i]) throw bad();
  let o = KEY_MAGIC.length;
  const parts: Uint8Array[] = [];
  for (let k = 0; k < 3; k++) {
    if (o + 4 > b.length) throw bad();
    const n = (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
    o += 4;
    if (o + n > b.length || n > 1 << 16) throw bad();
    const part = new Uint8Array(n);
    for (let i = 0; i < n; i++) part[i] = b[o + i];
    parts.push(part);
    o += n;
  }
  let created = '';
  for (let i = 0; i < parts[2].length; i++) created += String.fromCharCode(parts[2][i]);
  return { pkcs8: parts[0], cert: parts[1], created };
}

/** That a key file's private half matches its certificate (a key restored from a file is checked before it's used). */
export async function keyWorks(key: SigningKey): Promise<boolean> {
  try {
    const priv = await subtle().importKey('pkcs8', key.pkcs8, RSA, false, ['sign']);
    const pub = await subtle().importKey('spki', certPublicKey(key.cert), RSA, false, ['verify']);
    const probe = new TextEncoder().encode('pocketforge');
    return await subtle().verify(RSA, pub, await subtle().sign(RSA, priv, probe), probe);
  } catch { return false; }
}
