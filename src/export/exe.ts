// export/exe.ts
// ------------------------------------------------------------
// 🪟 A WINDOWS GAME, MADE ON THE PHONE. The Windows player (players/windows, built on GitHub) is a small program
// that shows a web page in Windows' own browser engine. PocketForge makes a game's .exe from it with no Windows and
// no tools:
//   1. its ICON and NAME and VERSION (what Windows shows in Explorer, the taskbar and Properties) set in its
//      resources, by resedit (a pure-JavaScript reader and writer of Windows programs);
//   2. the GAME added to its end, with a few "key=value" lines about it (its id, title, window size), and a footer
//      the player reads back on start (main.cpp `readGame`):
//        [program] [about lines] [game html] [u64 about length] [u64 game length] ["PFGAME01"]
// Pure but for resedit: runs in a browser and in Node (the tests; GitHub runs the result on Windows).
// ------------------------------------------------------------

const MAGIC = new TextEncoder().encode('PFGAME01');

/** What a game's .exe says about it. */
export interface ExeFor {
  /** A short id that names its folder on the PC (its saves are kept there): letters, digits, - _ . */
  id: string;
  title: string;
  /** "1.2" -- shown as 1.2.0.0 in Properties. */
  version: string;
  /** Its window's size in the game's own pixels (fitted to the screen), or the whole screen. */
  width: number;
  height: number;
  fullscreen: boolean;
  /** Its icon, an .ico file (icons.ts `icoFromPngs`); left out: the player's own. */
  ico?: Uint8Array;
}

/** The player as it was built, if a game was already fused on (a game's .exe made into another game's). */
export function withoutGame(exe: Uint8Array): Uint8Array {
  const n = exe.length;
  if (n < 24) return exe;
  for (let i = 0; i < 8; i++) if (exe[n - 8 + i] !== MAGIC[i]) return exe;
  const v = new DataView(exe.buffer, exe.byteOffset, exe.byteLength);
  const about = Number(v.getBigUint64(n - 24, true)), html = Number(v.getBigUint64(n - 16, true));
  return exe.subarray(0, n - 24 - html - about);
}

/** The game fused on the end of the player, as the player reads it back. */
export function fuseGame(exe: Uint8Array, html: string, about: Record<string, string>): Uint8Array {
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const aboutBytes = new TextEncoder().encode(Object.entries(about).map(([k, val]) => `${k}=${clean(val)}`).join('\n') + '\n');
  const htmlBytes = new TextEncoder().encode(html);
  const base = withoutGame(exe);
  const out = new Uint8Array(base.length + aboutBytes.length + htmlBytes.length + 24);
  out.set(base, 0);
  out.set(aboutBytes, base.length);
  out.set(htmlBytes, base.length + aboutBytes.length);
  const v = new DataView(out.buffer);
  v.setBigUint64(out.length - 24, BigInt(aboutBytes.length), true);
  v.setBigUint64(out.length - 16, BigInt(htmlBytes.length), true);
  out.set(MAGIC, out.length - 8);
  return out;
}

/** What the player reads back (for the tests). */
export function readFused(exe: Uint8Array): { about: Record<string, string>; html: string } | null {
  const base = withoutGame(exe);
  if (base === exe) return null;
  const v = new DataView(exe.buffer, exe.byteOffset, exe.byteLength);
  const n = exe.length;
  const aboutLen = Number(v.getBigUint64(n - 24, true));
  const dec = new TextDecoder();
  const about: Record<string, string> = {};
  for (const line of dec.decode(exe.subarray(base.length, base.length + aboutLen)).split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) about[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return { about, html: dec.decode(exe.subarray(base.length + aboutLen, n - 24)) };
}

/** "1.2" or "v2.0.3 beta" → [1, 2, 0, 0] / [2, 0, 3, 0]: Windows' four numbers. */
export function versionNumbers(v: string): [number, number, number, number] {
  const n = (v.match(/\d+/g) ?? []).slice(0, 4).map((x) => Math.min(65535, Number(x)));
  while (n.length < 4) n.push(0);
  return n as [number, number, number, number];
}

/** A folder-safe id (what main.cpp keeps, too). */
export function exeId(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'game';
}

/** A game's .exe: the player's resources made the game's, then the game fused on its end. */
export async function exeFor(player: Uint8Array, html: string, m: ExeFor): Promise<Uint8Array> {
  const ResEdit = await import('resedit');
  const base = withoutGame(player);
  const exe = ResEdit.NtExecutable.from(base, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const lang = 1033;
  const title = m.title.trim() || 'My game';
  const [a, b, c, d] = versionNumbers(m.version);
  const dotted = `${a}.${b}.${c}.${d}`;
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] ?? ResEdit.Resource.VersionInfo.createEmpty();
  vi.lang = lang;
  vi.setFileVersion(a, b, c, d, lang);
  vi.setProductVersion(a, b, c, d, lang);
  vi.setStringValues({ lang, codepage: 1200 }, {
    CompanyName: 'Made with PocketForge',
    FileDescription: title,
    ProductName: title,
    InternalName: exeId(m.id),
    OriginalFilename: `${exeId(title)}.exe`,
    FileVersion: m.version.trim() || dotted,
    ProductVersion: m.version.trim() || dotted,
  });
  vi.outputToResourceEntries(res.entries);
  if (m.ico) {
    const ico = ResEdit.Data.IconFile.from(m.ico);
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, lang, ico.icons.map((i) => i.data));
  }
  res.outputResource(exe);
  const branded = new Uint8Array(exe.generate());
  return fuseGame(branded, html, {
    id: exeId(m.id),
    title,
    version: m.version,
    width: String(Math.round(m.width) || 960),
    height: String(Math.round(m.height) || 540),
    fullscreen: m.fullscreen ? '1' : '0',
  });
}
