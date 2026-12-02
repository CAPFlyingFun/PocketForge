// scripts/test-export.mts
// ------------------------------------------------------------
// 🎮 Tests for the Windows and Android exports (src/export), without a browser:
//   npx tsx scripts/test-export.mts
//
//  1. ZIP: read and written byte for byte; a stored file starts on 4 bytes (as zipalign leaves it); fflate reads it.
//  2. MANIFEST: the player's manifest given a game's app ID, name, version and hold; the rest as it was.
//  3. SIGNING: a key and its certificate made; an app signed, and the signature checked here by a second reading of
//     the v2 block (its digest taken again, its signature checked against the certificate's key); a key file saved
//     and read back; a key file with another key's certificate refused.
//  4. THE APP: the game, the manifest and the icons in it, the player's signature out.
//  5. THE WINDOWS GAME: its name, version and icon set in its resources; the game fused on and read back; made again
//     from a game's .exe, one game only.
// The player files themselves (public/players/) are checked on GitHub with Android's apksigner and aapt2 and on
// Windows (.github/workflows/players.yml); here a stand-in player is used when they aren't built yet.
// ------------------------------------------------------------
import { readFileSync, existsSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { crc32, entryBytes, makeEntry, readZip, writeZip } from '../src/export/zip';
import { manifestFor, readAxml, valueOf, validAppId, ORIENTATION } from '../src/export/axml';
import { certPublicKey, contentDigest, fingerprint, keyFileBytes, keyFromFileBytes, keyWorks, makeSigningKey, signApk, signerOf, CERT_NAME } from '../src/export/apkSign';
import { apkFor, GAME_ASSET, iconDensity, newAppId, versionCodeNow } from '../src/export/apk';
import { exeFor, exeId, fuseGame, readFused, versionNumbers, withoutGame } from '../src/export/exe';
import { icoFromPngs } from '../src/export/icons';

let passed = 0, failed = 0;
function ok(cond: unknown, what: string) {
  if (cond) passed++;
  else { failed++; console.log('  ✗ ' + what); }
}
async function section(name: string, fn: () => Promise<void> | void) {
  console.log('• ' + name);
  try { await fn(); } catch (e) { failed++; console.log('  ✗ threw: ' + ((e as Error).stack ?? e)); }
}
const enc = (s: string) => new TextEncoder().encode(s);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const u32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset).getUint32(o, true);

// a stand-in for the Android player: its manifest (made by a compiler of Android's binary XML), icons, a placeholder
const PLAYER_APK = 'public/players/pf-player-android.apk';
const realPlayer = existsSync(PLAYER_APK);
function standInPlayer(): Uint8Array {
  const png = (n: number) => { const b = new Uint8Array(40 + n); b.set([0x89, 0x50, 0x4e, 0x47], 0); return b; };
  return writeZip([
    makeEntry('AndroidManifest.xml', new Uint8Array(readFileSync('scripts/fixtures/player-manifest.axml'))),
    makeEntry('res/mipmap-mdpi-v4/ic_launcher.png', png(1), true),
    makeEntry('res/mipmap-xxxhdpi-v4/ic_launcher.png', png(2), true),
    makeEntry('resources.arsc', new Uint8Array(333).fill(7), true),
    makeEntry('classes.dex', new Uint8Array(1000).fill(3)),
    makeEntry(GAME_ASSET, enc('<p>placeholder</p>')),
    makeEntry('META-INF/OLD.SF', enc('an old signature')),
  ]).bytes;
}
const player = realPlayer ? new Uint8Array(readFileSync(PLAYER_APK)) : standInPlayer();
console.log(realPlayer ? `(the built Android player, ${player.length} bytes)` : '(a stand-in Android player: public/players/ not built yet)');

// ------------------------------------------------------------
// A second reading of a v2 signature, as Android's verifier reads it
// ------------------------------------------------------------
async function verifyV2(apk: Uint8Array): Promise<{ ok: boolean; cert?: Uint8Array; why?: string }> {
  const v = new DataView(apk.buffer, apk.byteOffset, apk.byteLength);
  let eocd = -1;
  for (let i = apk.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { ok: false, why: 'no end record' };
  const cd = v.getUint32(eocd + 16, true);
  const magic = new TextDecoder().decode(apk.subarray(cd - 16, cd));
  if (magic !== 'APK Sig Block 42') return { ok: false, why: 'no signing block' };
  const size = Number(v.getBigUint64(cd - 24, true));
  const blockStart = cd - size - 8;
  if (Number(v.getBigUint64(blockStart, true)) !== size) return { ok: false, why: 'block sizes differ' };
  // find the v2 pair
  let p = blockStart + 8, value: Uint8Array | null = null;
  while (p < cd - 24) {
    const len = Number(v.getBigUint64(p, true));
    const id = v.getUint32(p + 8, true);
    if (id === 0x7109871a) value = apk.subarray(p + 12, p + 8 + len);
    p += 8 + len;
  }
  if (!value) return { ok: false, why: 'no v2 block' };
  const lp = (b: Uint8Array, o: number) => { const n = u32(b, o); return { body: b.subarray(o + 4, o + 4 + n), next: o + 4 + n }; };
  const signers = lp(value, 0).body;
  const signer = lp(signers, 0).body;
  const sd = lp(signer, 0), sigs = lp(signer, sd.next), pub = lp(signer, sigs.next);
  const signedData = sd.body;
  const digests = lp(signedData, 0), certs = lp(signedData, digests.next);
  const firstDigest = lp(digests.body, 0).body;
  const algo = u32(firstDigest, 0);
  const digest = lp(firstDigest, 4).body;
  const cert = lp(certs.body, 0).body;
  const firstSig = lp(sigs.body, 0).body;
  const sig = lp(firstSig, 4).body;
  if (algo !== 0x0103 || u32(firstSig, 0) !== 0x0103) return { ok: false, why: 'not RSA PKCS#1 SHA-256' };
  if (!same(certPublicKey(cert), pub.body)) return { ok: false, why: "the public key isn't the certificate's" };
  const key = await crypto.subtle.importKey('spki', pub.body, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signedData))) return { ok: false, why: 'the signature is wrong' };
  // the content as it was before the block went in: the end record pointing at the block's start
  const before = new Uint8Array(blockStart + (apk.length - cd));
  before.set(apk.subarray(0, blockStart), 0);
  before.set(apk.subarray(cd), blockStart);
  const eocdBefore = eocd - (cd - blockStart);
  new DataView(before.buffer).setUint32(eocdBefore + 16, blockStart, true);
  const again = await contentDigest({ bytes: before, cdOffset: blockStart, cdSize: eocdBefore - blockStart, eocdOffset: eocdBefore });
  if (!same(again, digest)) return { ok: false, why: 'the content digest differs' };
  return { ok: true, cert };
}

await section('zip', () => {
  ok(crc32(enc('123456789')) === 0xcbf43926, 'crc32 of 123456789');
  const files = [makeEntry('a.txt', enc('hello '.repeat(200))), makeEntry('b.bin', new Uint8Array([1, 2, 3]), true), makeEntry('dir/c.png', new Uint8Array(77).fill(9), true)];
  const z = writeZip(files);
  const back = readZip(z.bytes);
  ok(back.length === 3 && back.map((e) => e.name).join() === 'a.txt,b.bin,dir/c.png', 'names in order');
  ok(back[0].method === 8 && back[1].method === 0, 'compressed and stored as asked');
  ok(new TextDecoder().decode(entryBytes(back[0])) === 'hello '.repeat(200), 'a compressed file reads back');
  const flat = unzipSync(z.bytes);
  ok(flat['dir/c.png']?.length === 77 && flat['a.txt']?.length === 1200, 'fflate reads it');
  // stored data on 4 bytes
  const v = new DataView(z.bytes.buffer);
  let p = z.cdOffset, aligned = true;
  for (let i = 0; i < 3; i++) {
    const method = v.getUint16(p + 10, true), local = v.getUint32(p + 42, true);
    const nlen = v.getUint16(p + 28, true);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (method === 0 && start % 4 !== 0) aligned = false;
    p += 46 + nlen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  ok(aligned, 'stored files start on 4 bytes');
  ok(same(writeZip(readZip(z.bytes)).bytes, z.bytes), 'read and written again: the same bytes');
});

await section('manifest', () => {
  const m = entryBytes(readZip(player).find((e) => e.name === 'AndroidManifest.xml')!);
  const before = readAxml(m);
  const out = readAxml(manifestFor(m, { appId: 'com.pocketforge.racer.k7f2', label: 'Racer 🏎', versionCode: 1234567, versionName: '1.2', hold: 'sideways' }));
  ok(valueOf(out, 'manifest', 'package') === 'com.pocketforge.racer.k7f2', 'its app ID');
  ok(valueOf(out, 'application', 'label') === 'Racer 🏎' && valueOf(out, 'activity', 'label') === 'Racer 🏎', 'its name, app and screen');
  ok(valueOf(out, 'manifest', 'versionCode') === 1234567 && valueOf(out, 'manifest', 'versionName') === '1.2', 'its version');
  ok(valueOf(out, 'activity', 'screenOrientation') === ORIENTATION.sideways, 'held sideways');
  ok(valueOf(out, 'activity', 'name') === 'com.pocketforge.player.MainActivity', 'its screen is still the player\'s');
  ok(out.strings.slice(0, before.strings.length).every((s, i) => s === before.strings[i]), 'every string before kept in its place');
  const up = readAxml(manifestFor(m, { appId: 'com.a.b', label: 'X', versionCode: 2, versionName: '', hold: 'upright' }));
  ok(valueOf(up, 'activity', 'screenOrientation') === 7 && valueOf(up, 'manifest', 'versionName') === '1.0', 'upright; no version: 1.0');
  ok(valueOf(readAxml(manifestFor(m, { appId: 'com.a.b', label: 'X', versionCode: 2, versionName: '1', hold: 'either' })), 'activity', 'screenOrientation') === -1, 'either way');
  ok(validAppId('com.pocketforge.racer.k7f2') && !validAppId('racer') && !validAppId('com.1racer') && !validAppId('com.race r') && !validAppId('com..x'), 'app IDs Android takes');
  let threw = false;
  try { manifestFor(m, { appId: 'nope', label: 'X', versionCode: 1, versionName: '1', hold: 'either' }); } catch { threw = true; }
  ok(threw, 'a bad app ID refused');
  const id = newAppId('Racer 2!', () => 0.5);
  ok(validAppId(id) && id.startsWith('com.pocketforge.racer2.'), 'a new app ID: ' + id);
  ok(validAppId(newAppId('😀 123')), 'a new app ID from a name with no letters');
  ok(versionCodeNow(Date.UTC(2026, 11, 1)) > versionCodeNow(Date.UTC(2026, 10, 30)) && versionCodeNow(Date.UTC(2100, 0, 1)) < 2 ** 31, 'version codes go up and fit');
});

const key = await makeSigningKey(new Date(Date.UTC(2026, 11, 1)));

await section('signing', async () => {
  ok(key.pkcs8.length > 1000 && key.cert[0] === 0x30, 'a key and a certificate');
  ok(new TextDecoder().decode(key.cert).includes(CERT_NAME), 'the certificate names PocketForge, nothing of the person');
  ok(certPublicKey(key.cert)[0] === 0x30, 'its public key found in it');
  ok(await keyWorks(key), 'the key and its certificate go together');
  const file = keyFileBytes(key);
  const back = keyFromFileBytes(file);
  ok(same(back.pkcs8, key.pkcs8) && same(back.cert, key.cert) && back.created === key.created, 'a key file read back');
  let cut = false;
  try { keyFromFileBytes(file.subarray(0, file.length - 3)); } catch { cut = true; }
  ok(cut, 'a key file cut short refused');
  const other = await makeSigningKey();
  ok(!(await keyWorks({ ...key, cert: other.cert })), "a key with another key's certificate refused");
  let threw = false;
  try { keyFromFileBytes(new TextEncoder().encode('{"format":"something"}')); } catch { threw = true; }
  ok(threw, "a file that isn't a key refused");
  ok((await fingerprint(key.cert)).split(':').length === 8, 'a fingerprint to show');
  const z = writeZip([makeEntry('AndroidManifest.xml', new Uint8Array(500).fill(1)), makeEntry('big.bin', new Uint8Array(2_500_000).map((_, i) => (i * 7) & 255), true)]);
  const signer = await signerOf(key);
  const signed = await signApk(z, signer);
  const r = await verifyV2(signed);
  ok(r.ok, 'signed, and the signature checks: ' + (r.why ?? ''));
  ok(r.cert && same(r.cert, key.cert), 'signed with this key');
  ok(unzipSync(signed)['big.bin']?.length === 2_500_000, 'still a zip anyone reads (a 2.5 MB file: three 1 MB pieces)');
  const broken = signed.slice();
  broken[100] ^= 1;
  ok(!(await verifyV2(broken)).ok, 'a byte changed: the signature fails');
});

await section('the app', async () => {
  const icons = { mdpi: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 48]), xxxhdpi: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 192]) };
  const html = '<!doctype html><title>Racer</title><p>vroom</p>';
  const apk = await apkFor(player, { appId: 'com.pocketforge.racer.k7f2', label: 'Racer', versionCode: 99, versionName: '1.0', hold: 'sideways', html, icons }, await signerOf(key));
  const r = await verifyV2(apk);
  ok(r.ok, 'signed: ' + (r.why ?? ''));
  const files = readZip(apk);
  ok(!files.some((e) => e.name.startsWith('META-INF/')), "the player's old signature out");
  ok(new TextDecoder().decode(entryBytes(files.find((e) => e.name === GAME_ASSET)!)) === html, 'the game in it');
  const m = readAxml(entryBytes(files.find((e) => e.name === 'AndroidManifest.xml')!));
  ok(valueOf(m, 'manifest', 'package') === 'com.pocketforge.racer.k7f2' && valueOf(m, 'manifest', 'versionCode') === 99, 'its manifest');
  const mdpi = files.find((e) => iconDensity(e.name) === 'mdpi')!;
  ok(mdpi && same(entryBytes(mdpi), icons.mdpi) && mdpi.method === 0, 'its icon, stored');
  const arsc = files.find((e) => e.name === 'resources.arsc');
  ok(!arsc || arsc.method === 0, 'resources.arsc stored (Android 11 asks)');
  ok(iconDensity('res/mipmap-hdpi-v4/ic_launcher.png') === 'hdpi' && iconDensity('res/mipmap-hdpi/ic_launcher.png') === 'hdpi' && iconDensity('res/drawable/x.png') === null, 'icon places read');
});

await section('the Windows game', async () => {
  const { NtExecutable, NtExecutableResource, Resource } = await import('resedit');
  const PLAYER_EXE = 'public/players/pf-player-windows.exe';
  const base = existsSync(PLAYER_EXE) ? new Uint8Array(readFileSync(PLAYER_EXE)) : new Uint8Array(NtExecutable.createEmpty(false, false).generate());
  const png = (n: number) => { const b = new Uint8Array(60); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); b[59] = n; return b; };
  const ico = icoFromPngs([{ size: 16, png: png(16) }, { size: 256, png: png(255) }]);
  ok(ico[4] === 2 && ico[6] === 16 && ico[22] === 0, 'an .ico: two pictures, 256 written as 0');
  const html = '<!doctype html><title>Racer</title>' + 'x'.repeat(5000);
  const exe = await exeFor(base, html, { id: 'com.pocketforge.racer.k7f2', title: 'Racer 🏎', version: '1.2', width: 800, height: 400, fullscreen: false, ico });
  const fused = readFused(exe);
  ok(fused?.html === html, 'the game read back');
  ok(fused?.about.title === 'Racer 🏎' && fused.about.width === '800' && fused.about.fullscreen === '0' && fused.about.id === 'com.pocketforge.racer.k7f2', 'about it read back');
  const prog = withoutGame(exe);
  const res = NtExecutableResource.from(NtExecutable.from(prog, { ignoreCert: true }));
  const vi = Resource.VersionInfo.fromEntries(res.entries)[0];
  const strings = vi.getStringValues({ lang: 1033, codepage: 1200 });
  ok(strings.ProductName === 'Racer 🏎' && strings.FileDescription === 'Racer 🏎' && strings.CompanyName === 'Made with PocketForge', 'its name in Properties');
  ok(vi.fixedInfo.fileVersionMS === ((1 << 16) | 2), 'its version 1.2.0.0');
  const group = Resource.IconGroupEntry.fromEntries(res.entries).find((g) => g.id === 1);
  ok(group?.icons.length === 2, 'its icon: two pictures');
  const twice = await exeFor(exe, '<p>two</p>', { id: 'b', title: 'B', version: '2', width: 100, height: 100, fullscreen: true });
  ok(readFused(twice)?.html === '<p>two</p>' && withoutGame(twice).length < exe.length - 5000, 'made again from a game: one game');
  ok(readFused(fuseGame(base, 'a', { k: 'line\nbreak' }))?.about.k === 'line break', 'no line breaks in about');
  ok(versionNumbers('v2.0.3 beta').join() === '2,0,3,0' && versionNumbers('').join() === '0,0,0,0', 'version numbers');
  ok(exeId('com.pocketforge.racer k7f2!') === 'com.pocketforge.racer-k7f2' && exeId('😀') === 'game', 'folder-safe ids');
  ok(readFused(base) === null, 'a player with no game: none');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
