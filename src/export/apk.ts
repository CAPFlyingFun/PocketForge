// export/apk.ts
// ------------------------------------------------------------
// 🤖 AN ANDROID GAME, MADE ON THE PHONE. The Android player (players/android, built on GitHub with Android's own
// tools) is a small app that shows a web page full screen. PocketForge makes a game's .apk from it:
//   1. its manifest given the game's app ID, name, version and which way it's held (axml.ts);
//   2. its launcher icon at each screen density replaced by the game's (PNGs made by icons.ts);
//   3. the game put in it as assets/game/index.html (the player serves it from https://appassets.androidplatform.net);
//   4. the old signature taken out, the files laid out as zipalign lays them (zip.ts), and signed (apkSign.ts).
// Pure: no DOM -- runs in a browser and in Node (the tests; GitHub checks the result with apksigner and aapt2).
// ------------------------------------------------------------
import { manifestFor, type ManifestFor } from './axml';
import { signApk, type SigningKey } from './apkSign';
import { entryBytes, makeEntry, readZip, writeZip, type ZipEntry } from './zip';

/** The launcher icon's size at each screen density (Android's own: 48 dp). */
export const ANDROID_ICON_SIZES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 } as const;
export type Density = keyof typeof ANDROID_ICON_SIZES;

/** Where the game goes in the app (MainActivity.java serves it). */
export const GAME_ASSET = 'assets/game/index.html';

export interface ApkFor extends ManifestFor {
  /** The game: one HTML file. */
  html: string;
  /** Its icon at each density (PNG); a density left out keeps the player's. */
  icons?: Partial<Record<Density, Uint8Array>>;
}

/** A launcher icon's density, from its place in the app (aapt2 adds "-v4": res/mipmap-hdpi-v4/ic_launcher.png). */
export function iconDensity(name: string): Density | null {
  const m = /^res\/mipmap-([a-z]+dpi)(?:-v\d+)?\/ic_launcher\.png$/.exec(name);
  return m && m[1] in ANDROID_ICON_SIZES ? (m[1] as Density) : null;
}

/** The game's app, signed. */
export async function apkFor(player: Uint8Array, m: ApkFor, key: SigningKey): Promise<Uint8Array> {
  const entries = readZip(player);
  const out: ZipEntry[] = [];
  let manifest = false, game = false;
  for (const e of entries) {
    if (e.name.startsWith('META-INF/')) continue; // (a signature of the player's, if any: its own is made below)
    if (e.name === 'AndroidManifest.xml') {
      out.push(makeEntry(e.name, manifestFor(entryBytes(e), m)));
      manifest = true;
      continue;
    }
    if (e.name === GAME_ASSET) {
      out.push(makeEntry(e.name, new TextEncoder().encode(m.html)));
      game = true;
      continue;
    }
    const d = iconDensity(e.name);
    if (d && m.icons?.[d]) { out.push(makeEntry(e.name, m.icons[d]!, true)); continue; }
    out.push(e);
  }
  if (!manifest) throw new Error("The Android player has no manifest: it's broken.");
  if (!game) out.push(makeEntry(GAME_ASSET, new TextEncoder().encode(m.html)));
  return signApk(writeZip(out, 4), key);
}

/** A new app ID for a game: com.pocketforge.<its name>.<4 random letters> (so two "Racer"s are two apps). */
export function newAppId(name: string, rand: () => number = Math.random): string {
  let part = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
  if (!/^[a-z]/.test(part)) part = 'game' + part;
  part = part.slice(0, 30);
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += (i === 0 ? letters : letters + '23456789')[Math.floor(rand() * (i === 0 ? letters.length : letters.length + 8))];
  return `com.pocketforge.${part}.${tail}`;
}

/**
 * The version code Android compares to tell an update: minutes since 2024 began, so each export is newer than the
 * last on any device (a phone and a PC making the same game never step back). Fits Android's int until 6,000 AD.
 */
export function versionCodeNow(now = Date.now()): number {
  return Math.max(1, Math.floor((now - Date.UTC(2024, 0, 1)) / 60000));
}
