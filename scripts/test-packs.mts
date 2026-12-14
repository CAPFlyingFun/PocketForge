// scripts/test-packs.mts
// ------------------------------------------------------------
// 📦 Tests for the official packs and the pack manager (src/packs/), without a browser:
//   npx tsx scripts/test-packs.mts
//   npx tsx scripts/test-packs.mts --update-index    (after a pack file in public/packs changes: its size, hash, name,
//                                                     version… written into public/packs/index.json, then the tests)
//
//  1. THE OFFICIAL FILES (public/packs): the list reads with no problems, and says of each file exactly what the file
//     is (its size in bytes, its hash, its id, name, icon, version, what it is, who made it, what it needs); every
//     file is on the list; each pack passes every check an install makes (packProblems; nothing like a credential).
//  2. 🧰 STARTER MECHANICS: a dozen and more; each passes checkMechanic with the changes there are -- no problem and
//     no warning; made of ordinary blocks and events (never a Custom code block: a pack is data, never code); each
//     value has a default; filled with its defaults, each event compiles as the game compiles it; and each goes on a
//     node, copied and linked, through the operations layer.
//  3. 🗣️ MORE WORDS: needs nothing; one vocabulary pack of a few dozen entries passing checkPack; none of its ways of
//     saying a thing is a built-in pack's way of saying something (Native, Beginner, GML: their synonyms, plurals and
//     filler words taken into account); every test sentence fits one of its entry's phrases.
//  4. THE MANAGER, against a fake site (a fake fetch) and the memory library: checking (the plan: new / newer / same /
//     older; offline, no answer in time, the site's error, a list that isn't one -- said in words, never thrown);
//     install (the pack from 'official', its parts from 'pack:<id>'); update with the backup kept; the backup's
//     backup let go; rollback (held from automatic updates); uninstall; needs (refused, or installed first); a bad
//     hash, a wrong size, a credential-looking field, a broken part, a file that isn't JSON or isn't the pack listed
//     -- each refused with NOTHING changed; never a downgrade; the maker's own things never overwritten or removed;
//     a full device; one change at a time; automatic updates (on unless switched off, once a day, online, only
//     what's installed and newer, never a version rolled back from).
//  5. The screen's words.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { EventDef, Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { VocabPack, WordEntry } from '../src/words/types.ts';
import type { ForgePack, LibraryItem } from '../src/library/types.ts';
import { checkMechanic, mechanicMakes, defaultsOf } from '../src/mechanics/index.ts';
import { OP_KINDS, applyOps } from '../src/ops/index.ts';
import { eventToCode } from '../src/blocks.ts';
import { BUILT_IN_PACKS, checkPack } from '../src/words/index.ts';
import { parsePhrase, type PNode } from '../src/words/grammar.ts';
import { memoryLibrary, type ForgeLibrary } from '../src/library/index.ts';
import {
  AUTO_EVERY_MS, AUTO_KEY, PACKS_SITE, STATE_KEY, checkedWords, contentsWords, installedOf, memorySettings, needWords, needsOf,
  packCredentials, packFileHash, packManager, packProblems, packsBase, planOf, readPackIndex, statusWords, utf8Bytes,
  type FetchAnswer, type PackIndex, type PackIndexEntry, type PackManager,
} from '../src/packs/index.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 7).join('\n   ')}`); }
}

const DIR = fileURLToPath(new URL('../public/packs/', import.meta.url));
const INDEX_FILE = `${DIR}index.json`;
const read = (f: string) => readFileSync(`${DIR}${f}`, 'utf8');
const clone = <T>(x: T): T => structuredClone(x);

// ============================================================
// ✍️ --update-index: the list written from the files (then the tests)
// ============================================================
if (process.argv.includes('--update-index')) {
  const was = JSON.parse(readFileSync(INDEX_FILE, 'utf8')) as PackIndex;
  const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  const listed = was.packs.map((e) => e.file).filter((f) => files.includes(f));
  const order = [...listed, ...files.filter((f) => !listed.includes(f))];
  const packs: PackIndexEntry[] = order.map((file) => {
    const text = read(file);
    const p = JSON.parse(text) as ForgePack;
    return { id: p.id, name: p.name, icon: p.icon, version: p.version, what: p.what, by: p.by, file, bytes: utf8Bytes(text), hash: packFileHash(text), needs: p.needs ?? [] };
  });
  const same = JSON.stringify(packs) === JSON.stringify(was.packs);
  const index: PackIndex = { format: 'pocketforge-packs', version: 1, updated: same ? was.updated : new Date().toISOString().slice(0, 10), packs };
  writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2) + '\n');
  console.log(same ? '📃 index.json already says what the files are' : `📃 index.json written: ${packs.map((p) => `${p.id} v${p.version}`).join(', ')}`);
}

// ============================================================
// 1. THE OFFICIAL FILES
// ============================================================
const indexText = readFileSync(INDEX_FILE, 'utf8');
const OFFICIAL = readPackIndex(indexText);
const officialPack = (id: string) => JSON.parse(read(OFFICIAL.index!.packs.find((e) => e.id === id)!.file)) as ForgePack;

await test('the official list reads with no problems: its format, its version, the date it was changed', () => {
  assert.deepEqual(OFFICIAL.problems, []);
  const raw = JSON.parse(indexText);
  assert.equal(raw.format, 'pocketforge-packs');
  assert.equal(raw.version, 1);
  assert.match(raw.updated, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(OFFICIAL.index!.packs.length >= 2);
  assert.deepEqual(OFFICIAL.index!.packs.map((e) => e.id).slice(0, 2), ['pf.starter-mechanics', 'pf.more-words']);
});

await test('the list says of each file exactly what it is (run with --update-index after changing one)', () => {
  for (const e of OFFICIAL.index!.packs) {
    const text = read(e.file);
    assert.equal(e.bytes, Buffer.byteLength(text, 'utf8'), `${e.file}: its size`);
    assert.equal(e.bytes, utf8Bytes(text), `${e.file}: utf8Bytes agrees with Node`);
    assert.equal(e.hash, packFileHash(text), `${e.file}: its hash`);
    assert.ok(!text.startsWith('\uFEFF'), `${e.file}: no byte-order mark`);
    const p = JSON.parse(text) as ForgePack;
    assert.deepEqual([e.id, e.name, e.icon, e.version, e.what, e.by, e.needs], [p.id, p.name, p.icon, p.version, p.what, p.by, p.needs ?? []], `${e.file}: its head`);
    assert.equal(e.file, `${p.id}.json`, 'a pack’s file is named for its id');
  }
});

await test('every pack file in public/packs is on the list', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json');
  assert.deepEqual(files.sort(), OFFICIAL.index!.packs.map((e) => e.file).sort());
});

await test('each official pack passes every check an install makes, holds nothing like a key, and is PocketForge’s', () => {
  for (const e of OFFICIAL.index!.packs) {
    const p = officialPack(e.id);
    assert.deepEqual(packProblems(p), [], e.id);
    assert.deepEqual(packCredentials(p), [], e.id);
    assert.equal(p.by, 'PocketForge');
    assert.match(p.id, /^pf\./);
    assert.ok(p.what.length > 30, `${e.id}: a line on what it is`);
  }
});

// ============================================================
// 2. 🧰 STARTER MECHANICS
// ============================================================
const STARTER = officialPack('pf.starter-mechanics');
const MECHS = STARTER.mechanics ?? [];

await test('starter mechanics: a dozen and more, each its own, from the pack', () => {
  assert.ok(MECHS.length >= 12, `${MECHS.length}`);
  assert.equal(new Set(MECHS.map((m) => m.id)).size, MECHS.length, 'ids used once');
  assert.deepEqual(STARTER.needs, []);
  const want = ['pf.heal-over-time', 'pf.damage-on-touch', 'pf.collect-for-points', 'pf.timed-spawner', 'pf.patrol', 'pf.blink-when-hit', 'pf.respawn-after-wait', 'pf.countdown', 'pf.key', 'pf.locked-door', 'pf.shield'];
  for (const id of want) assert.ok(MECHS.some((m) => m.id === id), id);
  for (const m of MECHS) {
    assert.match(m.id, /^pf\.[a-z0-9-]+$/);
    assert.equal(m.source, 'pack:pf.starter-mechanics');
    assert.equal(m.version, 1);
    assert.ok(m.what.length > 20 && m.icon && m.name, m.id);
    assert.ok(typeof m.summary === 'string' && m.summary.length > 0, `${m.id}: a summary for its card`);
  }
});

await test('each passes checkMechanic with the changes there are: no problem, not even a warning', () => {
  for (const m of MECHS) assert.deepEqual(checkMechanic(m, { opKinds: OP_KINDS }), [], m.id);
});

await test('made of ordinary blocks and events with {param}s and defaults: never a Custom code block (data, never code)', () => {
  for (const m of MECHS) {
    const evs = m.makes.events ?? [];
    assert.ok(evs.length >= 1, `${m.id}: it makes events`);
    for (const ev of evs) for (const a of ev.actions) assert.notEqual(a.block, 'code', `${m.id}: a ${a.block} block`);
    assert.ok(m.params.length >= 1, `${m.id}: it has values to set`);
    for (const q of m.params) assert.ok(q.default !== undefined && q.label.trim(), `${m.id}.${q.key}`);
    assert.ok(JSON.stringify(m.makes).includes('{'), `${m.id}: its values are used in what it makes`);
  }
});

await test('filled with its defaults, every event compiles as the game compiles it', () => {
  for (const m of MECHS) {
    for (const ev of mechanicMakes(m, defaultsOf(m)).events ?? []) {
      const body = `const random = (a, b) => game.random(a, b);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(ev as EventDef)}\n}`;
      assert.doesNotThrow(() => new Function('self', 'game', 'other', body), `${m.id}: its ${ev.type} event`);
    }
  }
});

/** A game with the nodes the mechanics name by default. */
function game(): Project {
  const node = (id: string, name: string) => ({ id, name, sprite: { shape: 'emoji', emoji: '🙂', color: '#fff', w: 40, h: 40 }, events: [] });
  return {
    format: 'pocketforge', version: 1, name: 'packs test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [node('o-p', 'Player'), node('o-e', 'Enemy'), node('o-t', 'Thing')],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [] }],
  } as unknown as Project;
}

await test('each goes on a node through the operations layer, copied and linked', () => {
  for (const linked of [false, true]) {
    const p = game();
    for (const m of MECHS) {
      const r = applyOps(p, [{ op: 'mechanic.use', node: { name: 'Thing' }, mechanic: clone(m), linked }]);
      assert.ok(r.ok, `${m.id} (${linked ? 'linked' : 'copied'}): ${r.ok ? '' : r.problem}`);
    }
    assert.equal(p.objects[2].mechanics!.length, MECHS.length);
  }
});

// ============================================================
// 3. 🗣️ MORE WORDS
// ============================================================
const MORE = officialPack('pf.more-words');
const VOCAB = (MORE.words ?? [])[0] as VocabPack;

await test('more words: needs nothing; one vocabulary pack of a few dozen entries, passing checkPack', () => {
  assert.deepEqual(MORE.needs, []);
  assert.equal(MORE.words!.length, 1);
  assert.deepEqual(MORE.mechanics ?? [], []);
  assert.deepEqual(checkPack(VOCAB), []);
  assert.match(VOCAB.id, /^[a-z0-9-]+$/);
  assert.ok(!BUILT_IN_PACKS.some((b) => b.id === VOCAB.id), 'its own id, not a built-in pack’s');
  assert.ok(VOCAB.entries.length >= 30, `${VOCAB.entries.length} entries`);
  const phrases = VOCAB.entries.reduce((n, e) => n + e.phrases.length, 0);
  assert.ok(phrases >= 60, `${phrases} phrases`);
  for (const e of VOCAB.entries) assert.ok((e.tests ?? []).length >= 1, `${e.id}: a test`);
});

/** Filler words (they may come anywhere: words/types.ts). */
const FILLERS = new Set(['the', 'a', 'an', 'please', 'my', 'its', 'some', 'just']);
const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith("'s") ? w.slice(0, -1) : w);
/** The built-in packs' synonyms (each word → the first of its list). */
const SYN = new Map<string, string>();
for (const p of BUILT_IN_PACKS) for (const l of p.synonyms ?? []) for (const w of l.slice(1)) SYN.set(singular(w.toLowerCase()), singular(l[0].toLowerCase()));
const norm = (ws: string[]) => ws.filter((w) => !FILLERS.has(w)).map((w) => (w === '{}' ? w : SYN.get(singular(w)) ?? singular(w)));
/** Every way of saying a phrase, as words ({} for a slot). */
function sayings(seq: PNode[]): string[][] {
  let outs: string[][] = [[]];
  for (const n of seq) {
    const alts: string[][] = n.t === 'word' ? [[n.w]] : n.t === 'slot' ? [['{}']] : n.t === 'opt' ? [[], ...sayings(n.seq)] : n.options.flatMap((o) => sayings(o));
    outs = outs.flatMap((o) => alts.map((a) => [...o, ...a])).slice(0, 20000);
  }
  return outs;
}
const sayingsOf = (ph: string) => { const r = parsePhrase(ph); return r.ok ? sayings(r.seq).map(norm) : []; };

await test('none of its ways of saying a thing is a built-in pack’s (Native, Beginner, GML)', () => {
  const theirs = new Map<string, string>();
  for (const p of BUILT_IN_PACKS) for (const e of p.entries) for (const ph of e.phrases) for (const s of sayingsOf(ph)) theirs.set(s.join(' '), `${e.id} “${ph}”`);
  assert.ok(theirs.size > 1000, 'the built-in packs were read');
  const clash: string[] = [];
  for (const e of VOCAB.entries) for (const ph of e.phrases) for (const s of sayingsOf(ph)) {
    const k = s.join(' ');
    if (theirs.has(k)) clash.push(`${e.id} “${ph}” is ${theirs.get(k)}`);
  }
  assert.deepEqual(clash, []);
});

/** Does a sentence fit a phrase's saying ({} one or more words)? */
function fits(words: string[], pat: string[], i = 0, j = 0): boolean {
  if (j === pat.length) return i === words.length;
  if (pat[j] === '{}') { for (let k = i + 1; k <= words.length; k++) if (fits(words, pat, k, j + 1)) return true; return false; }
  return i < words.length && words[i] === pat[j] && fits(words, pat, i + 1, j + 1);
}
const sentenceWords = (say: string) => norm(say.toLowerCase().replace(/[’‘]/g, "'").replace(/["“”]/g, ' ').split(/\s+/).filter(Boolean).map((w) => w.replace(/[,.!?]+$/, '')));

await test('every test sentence fits one of its entry’s phrases', () => {
  const bad: string[] = [];
  for (const e of VOCAB.entries as WordEntry[]) {
    const pats = e.phrases.flatMap(sayingsOf);
    for (const t of e.tests ?? []) if (!pats.some((p) => fits(sentenceWords(t.say), p))) bad.push(`${e.id}: “${t.say}”`);
  }
  assert.deepEqual(bad, []);
});

// ============================================================
// 4. THE MANAGER, against a fake site
// ============================================================
const BASE = 'https://example.test/PocketForge/';
const mech = (id: string, version: number, pack: string, amount = 1): MechanicDef => ({
  id, name: `Mech ${id.split('.')[1]}`, icon: '🧩', version, what: `${id} v${version}`, source: `pack:${pack}`,
  params: [{ key: 'amount', label: 'Amount', kind: 'number', default: amount }],
  makes: { events: [{ type: 'step', actions: [{ block: 'addScore', args: { amount: '{amount}' } }] }] },
});
const pk = (id: string, version: number, mechanics: MechanicDef[], more: Partial<ForgePack> = {}): ForgePack =>
  ({ id, name: `Pack ${id.split('.')[1]}`, icon: '📦', version, what: `${id} v${version}`, by: 'PocketForge', needs: [], mechanics, ...more });

/** A fake PocketForge site: files by address; what was asked for; switches for trouble. */
function fakeSite() {
  const files = new Map<string, string>();
  const entries = new Map<string, PackIndexEntry>();
  const asked: { url: string; cache?: string }[] = [];
  const site = {
    files, asked,
    /** 'ok' | 'down' (fetch fails) | 'slow' (never answers) | a status number */
    mode: 'ok' as 'ok' | 'down' | 'slow' | number,
    /** The list's text (left out: made from what's put). */
    indexText: null as string | null,
    put(pack: ForgePack, opts: { text?: string; entry?: Partial<PackIndexEntry> } = {}) {
      const text = opts.text ?? JSON.stringify(pack, null, 2);
      const file = `${pack.id}.json`;
      files.set(`${BASE}packs/${file}`, text);
      entries.set(pack.id, { id: pack.id, name: pack.name, icon: pack.icon, version: pack.version, what: pack.what, by: pack.by, file, bytes: utf8Bytes(text), hash: packFileHash(text), needs: pack.needs ?? [], ...opts.entry });
    },
    drop(id: string) { entries.delete(id); },
    index(): string { return site.indexText ?? JSON.stringify({ format: 'pocketforge-packs', version: 1, updated: '2026-12-01', packs: [...entries.values()] }); },
    fetch: async (url: string, init?: { cache?: string }): Promise<FetchAnswer> => {
      asked.push({ url, cache: init?.cache });
      if (site.mode === 'down') throw new TypeError('Failed to fetch');
      if (site.mode === 'slow') return new Promise<FetchAnswer>(() => { /* never */ });
      if (typeof site.mode === 'number') return { ok: false, status: site.mode, text: async () => '' };
      const text = url === `${BASE}packs/index.json` ? site.index() : files.get(url);
      if (text === undefined) return { ok: false, status: 404, text: async () => 'Not found' };
      return { ok: true, status: 200, text: async () => text };
    },
  };
  return site;
}

/** A manager over a fake site and a memory library, with its own clock and settings. */
function setup(opts: { online?: boolean; quota?: number } = {}) {
  const site = fakeSite();
  const clock = { t: Date.UTC(2026, 11, 1, 12) };
  const lib = memoryLibrary({ now: () => clock.t, quota: opts.quota });
  const settings = memorySettings();
  const net = { online: opts.online ?? true };
  const m = packManager({ library: lib, fetch: site.fetch, now: () => clock.t, base: BASE, settings, online: () => net.online, waitMs: 40 });
  return { site, clock, lib, settings, net, m };
}
const keys = (items: LibraryItem[]) => items.map((i) => `${i.kind}:${i.id}@${i.version}:${i.source}`).sort();

const A1 = pk('pf.a', 1, [mech('pf.one', 1, 'pf.a'), mech('pf.two', 1, 'pf.a')]);
const A2 = pk('pf.a', 2, [mech('pf.one', 2, 'pf.a', 2), mech('pf.two', 1, 'pf.a'), mech('pf.three', 1, 'pf.a')]);
const A3 = pk('pf.a', 3, [mech('pf.one', 3, 'pf.a', 3), mech('pf.three', 1, 'pf.a'), mech('pf.four', 1, 'pf.a')]);
const B1 = pk('pf.b', 1, [mech('pf.bee', 1, 'pf.b')], { needs: [{ id: 'pf.a', version: 2 }] });

await test('check: the list asked of the network (never a kept copy) at <site>packs/index.json, and the plan', async () => {
  const { site, m } = setup();
  site.put(A1); site.put(B1);
  const c = await m.checkForUpdates();
  assert.equal(c.ok, true);
  assert.equal(c.offline, false);
  assert.deepEqual(site.asked, [{ url: `${BASE}packs/index.json`, cache: 'no-store' }]);
  assert.deepEqual(c.plan.map((p) => `${p.entry.id}:${p.status}:${p.installed}:${p.needsMet}`), ['pf.a:new:null:true', 'pf.b:new:null:false']);
  assert.deepEqual(c.plan[1].needs, [{ id: 'pf.a', version: 2, name: 'Pack a', has: null, met: false, onSite: false }], 'the site has pf.a, but only v1');
  assert.match(c.words, /2 packs on the site · 2 new/);
  assert.equal(c.checkedAt, Date.UTC(2026, 11, 1, 12));
  assert.equal(m.lastChecked(), c.checkedAt);
});

await test('the plan: new, newer, same, older -- and what a pack needs, against what’s kept', () => {
  const idx: PackIndex = { format: 'pocketforge-packs', version: 1, updated: '', packs: [
    { id: 'p.new', name: 'N', icon: '📦', version: 1, what: '', by: 'x', file: 'n.json', bytes: 1, hash: '1.a', needs: [] },
    { id: 'p.up', name: 'U', icon: '📦', version: 3, what: '', by: 'x', file: 'u.json', bytes: 1, hash: '1.a', needs: [{ id: 'p.same', version: 1 }] },
    { id: 'p.same', name: 'S', icon: '📦', version: 2, what: '', by: 'x', file: 's.json', bytes: 1, hash: '1.a', needs: [{ id: 'p.gone', version: 1 }] },
    { id: 'p.old', name: 'O', icon: '📦', version: 1, what: '', by: 'x', file: 'o.json', bytes: 1, hash: '1.a', needs: [] },
  ] };
  const kept = [['p.up', 1], ['p.up', 2], ['p.same', 2], ['p.old', 4]].map(([id, v]) => ({ kind: 'pack', id, version: v, name: String(id), source: 'official', data: { id, version: v } }) as unknown as LibraryItem);
  const plan = planOf(idx, kept, { 'p.up': 3 });
  assert.deepEqual(plan.map((p) => `${p.entry.id}:${p.status}:${p.installed}:${p.needsMet}`), ['p.new:new:null:true', 'p.up:newer:2:true', 'p.same:same:2:false', 'p.old:older:4:true']);
  assert.equal(plan[1].held, 3);
  assert.equal(needWords(plan[2].needs), 'Needs 📦 p.gone v1 — not on the site.');
  assert.equal(needWords(plan[1].needs), null);
});

await test('offline: said in words, never thrown, nothing asked -- and the list read last time is still there', async () => {
  const { site, m, net } = setup();
  site.put(A1);
  await m.checkForUpdates();
  net.online = false;
  site.asked.length = 0;
  const c = await m.checkForUpdates();
  assert.equal(c.ok, false);
  assert.equal(c.offline, true);
  assert.match(c.words, /offline: the packs you have keep working/);
  assert.equal(site.asked.length, 0, 'not asked: the device says it’s offline');
  assert.deepEqual(c.index?.packs.map((e) => e.id), ['pf.a'], 'the list read last time');
  assert.equal(c.plan.length, 1);
});

await test('no network, no answer in time, the site’s error, a list that isn’t one: each in words, none thrown', async () => {
  const { site, m } = setup();
  site.put(A1);
  site.mode = 'down';
  let c = await m.checkForUpdates();
  assert.deepEqual([c.ok, c.offline], [false, true]);
  assert.match(c.words, /couldn’t be reached/);
  site.mode = 'slow';
  c = await m.checkForUpdates();
  assert.deepEqual([c.ok, c.offline], [false, true]);
  assert.match(c.words, /didn’t answer in 0 s/);
  site.mode = 404;
  c = await m.checkForUpdates();
  assert.deepEqual([c.ok, c.offline], [false, false]);
  assert.match(c.words, /answered 404/);
  site.mode = 'ok';
  site.indexText = '<html>not json</html>';
  c = await m.checkForUpdates();
  assert.match(c.words, /couldn’t be read: The list of packs isn’t JSON text/);
  site.indexText = JSON.stringify({ format: 'something-else', packs: [] });
  c = await m.checkForUpdates();
  assert.match(c.words, /isn’t a list of PocketForge packs/);
  assert.equal(m.lastChecked(), null, 'never read');
  assert.equal(m.lastIndex(), null);
});

await test('the list: a broken entry is left out and said, the rest comes in; a newer list version is said', () => {
  const good = { id: 'pf.ok', name: 'Ok', icon: '✅', version: 1, what: '', by: 'PocketForge', file: 'pf.ok.json', bytes: 10, hash: '1.abc', needs: [] };
  const r = readPackIndex(JSON.stringify({ format: 'pocketforge-packs', version: 2, updated: '2026-12-01', packs: [
    good, { ...good, id: 'pf.path', file: '../secret.json' }, { ...good, id: 'pf.dir', file: 'x/y.json' }, { ...good, id: 'pf.nohash', hash: '' },
    { ...good, id: 'pf.v0', version: 0 }, { ...good, id: 'pf.needs', needs: [{ id: 'x' }] }, good, 'junk',
  ] }));
  assert.deepEqual(r.index!.packs.map((e) => e.id), ['pf.ok']);
  assert.equal(r.problems.length, 8, r.problems.join('\n'));
  assert.match(r.problems[0], /newer PocketForge/);
  assert.match(r.problems[1], /“pf.path”.*isn’t a \.json in packs/);
  assert.match(r.problems[6], /“pf.ok”.*on the list twice/);
  assert.match(r.problems[7], /pack 8 was left out: it isn’t a pack/);
});

await test('install: the pack kept from ‘official’ and its parts from ‘pack:<id>’, all at once; the plan says so', async () => {
  const { site, lib, m } = setup();
  site.put(A1);
  await m.checkForUpdates();
  const r = await m.install('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.equal(r.changed, true);
  assert.deepEqual([r.version, r.from], [1, null]);
  assert.equal(r.words, '📦 📦 Pack a v1 installed: 2 mechanics in 📚 My Library.');
  assert.deepEqual(keys(await lib.list()), ['mechanic:pf.one@1:pack:pf.a', 'mechanic:pf.two@1:pack:pf.a', 'pack:pf.a@1:official']);
  assert.deepEqual(site.asked.map((a) => [a.url, a.cache]), [[`${BASE}packs/index.json`, 'no-store'], [`${BASE}packs/pf.a.json`, 'no-store']]);
  const again = await m.install('pf.a');
  assert.deepEqual([again.ok, again.changed], [true, false]);
  assert.match(again.words, /up to date \(v1\)/);
  const v = await m.view();
  assert.deepEqual(v.plan.map((p) => p.status), ['same']);
  assert.deepEqual(v.installed.map((p) => `${p.id}@${p.version}:${p.backup}:${p.status}`), ['pf.a@1:null:same']);
});

await test('install asks for the list first when it hasn’t been read in this visit', async () => {
  const { site, lib, m } = setup();
  site.put(A1);
  const r = await m.install('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.equal((await lib.list('pack')).length, 1);
  assert.equal((await m.install('pf.nope')).words, '📦 “pf.nope” isn’t on the PocketForge site’s list.');
});

await test('update: the newer version kept, the one it replaces kept as the BACKUP (its parts with it)', async () => {
  const { site, lib, m } = setup();
  site.put(A1);
  await m.install('pf.a');
  site.put(A2);
  const c = await m.checkForUpdates();
  assert.deepEqual(c.plan.map((p) => `${p.status}:${p.installed}`), ['newer:1']);
  assert.match(c.words, /1 update/);
  const r = await m.update('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.deepEqual([r.version, r.from], [2, 1]);
  assert.match(r.words, /updated: v1 → v2\. v1 is kept as a backup \(↺ Roll back\)/);
  assert.deepEqual(keys(await lib.list()), [
    'mechanic:pf.one@1:pack:pf.a', 'mechanic:pf.one@2:pack:pf.a', 'mechanic:pf.three@1:pack:pf.a', 'mechanic:pf.two@1:pack:pf.a',
    'pack:pf.a@1:official', 'pack:pf.a@2:official',
  ]);
  const v = await m.view();
  assert.deepEqual(v.installed.map((p) => `${p.version}:${p.backup}:${p.status}`), ['2:1:same']);
  assert.match((await m.update('pf.a')).words, /up to date \(v2\)/);
});

await test('one backup a pack: the backup’s backup -- and what only it had -- is let go when a newer version comes', async () => {
  const { site, lib, m } = setup();
  site.put(A1); await m.install('pf.a');
  site.put(A2); await m.checkForUpdates(); await m.update('pf.a');
  site.put(A3); await m.checkForUpdates();
  const r = await m.update('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.match(r.words, /v2 → v3\. v2 is kept as a backup/);
  assert.match(r.words, /1 thing only an older version had was let go/);
  // v1 gone, and pf.one v1 (only v1 had it); pf.two v1 stays (v2, the backup, has it)
  assert.deepEqual(keys(await lib.list()), [
    'mechanic:pf.four@1:pack:pf.a', 'mechanic:pf.one@2:pack:pf.a', 'mechanic:pf.one@3:pack:pf.a', 'mechanic:pf.three@1:pack:pf.a', 'mechanic:pf.two@1:pack:pf.a',
    'pack:pf.a@2:official', 'pack:pf.a@3:official',
  ]);
});

await test('rollback: back to the backup -- the newer version and what only it brought let go; then automatic updates skip it', async () => {
  const { site, lib, m, clock } = setup();
  site.put(A1); await m.install('pf.a');
  site.put(A2); await m.checkForUpdates(); await m.update('pf.a');
  // (a part of the backup gone by hand: brought back)
  await lib.remove('mechanic', 'pf.two', 1);
  const r = await m.rollback('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.deepEqual([r.version, r.from], [1, 2]);
  assert.match(r.words, /back to v1; v2 was let go\. Automatic updates skip v2/);
  assert.deepEqual(keys(await lib.list()), ['mechanic:pf.one@1:pack:pf.a', 'mechanic:pf.two@1:pack:pf.a', 'pack:pf.a@1:official']);
  assert.deepEqual(m.held(), { 'pf.a': 2 });
  const v = await m.view();
  assert.deepEqual(v.installed.map((p) => `${p.version}:${p.backup}:${p.status}:${p.held}`), ['1:null:newer:2']);
  assert.match(statusWords(v.plan[0]), /v2 is on the site \(you have v1\) — rolled back from v2: automatic updates skip it/);
  assert.match((await m.rollback('pf.a')).words, /no backup to go back to/);
  // automatic: v2 skipped …
  clock.t += AUTO_EVERY_MS + 1;
  let a = await m.autoUpdate();
  assert.equal(a.ran, true);
  assert.deepEqual(a.updated, []);
  assert.equal((await lib.get('pack', 'pf.a'))!.version, 1);
  // … a newer one than that is taken
  site.put(A3);
  clock.t += AUTO_EVERY_MS + 1;
  a = await m.autoUpdate();
  assert.deepEqual(a.updated.map((u) => [u.id, u.version, u.from]), [['pf.a', 3, 1]]);
  assert.match(a.words, /Updated: 📦 Pack a v3/);
  assert.deepEqual(m.held(), { 'pf.a': 2 }, 'an automatic update leaves the hold (only a newer version passes it)');
  // a manual update clears it
  site.put(pk('pf.a', 4, [mech('pf.one', 4, 'pf.a')]));
  await m.checkForUpdates();
  await m.update('pf.a');
  assert.deepEqual(m.held(), {});
});

await test('uninstall: every version and what only it brought; refused while another pack needs it', async () => {
  const { site, lib, m } = setup();
  site.put(A1); site.put(B1);
  await m.install('pf.a');
  site.put(A2); await m.checkForUpdates(); await m.update('pf.a');
  assert.equal((await m.install('pf.b')).ok, true);
  const no = await m.uninstall('pf.a');
  assert.equal(no.ok, false);
  assert.equal(no.words, '📦 Pack a is needed by 📦 Pack b: uninstall that first.');
  assert.equal((await lib.list('pack')).length, 3, 'nothing changed');
  const b = await m.uninstall('pf.b');
  assert.equal(b.ok, true, b.words);
  assert.match(b.words, /uninstalled: 1 thing it brought left 📚 My Library\. Your games keep working/);
  const a = await m.uninstall('pf.a');
  assert.equal(a.ok, true, a.words);
  assert.deepEqual([a.version, a.from], [null, 2]);
  assert.match(a.words, /4 things it brought left/);
  assert.deepEqual(keys(await lib.list()), []);
  assert.match((await m.uninstall('pf.a')).words, /isn’t installed/);
});

await test('needs: refused in words while they aren’t here -- or installed first, from the site, when asked', async () => {
  const { site, lib, m } = setup();
  site.put(A1); site.put(B1);
  let r = await m.install('pf.b');
  assert.equal(r.ok, false);
  assert.equal(r.words, '📦 Pack b needs 📦 Pack a v2 or newer (it isn’t installed), and the site doesn’t have it. Nothing was changed.');
  site.put(A2);
  await m.checkForUpdates();
  r = await m.install('pf.b');
  assert.equal(r.words, '📦 Pack b needs 📦 Pack a v2 or newer (it isn’t installed): install it first. Nothing was changed.');
  assert.deepEqual(await lib.list(), []);
  r = await m.install('pf.b', { withNeeds: true });
  assert.equal(r.ok, true, r.words);
  assert.deepEqual(r.installedFirst, ['pf.a']);
  assert.match(r.words, /\(What it needed was installed first\.\)/);
  assert.deepEqual(keys(await lib.list('pack')), ['pack:pf.a@2:official', 'pack:pf.b@1:official']);
});

await test('needs: what was installed first stays, and is said, when the pack itself is then refused', async () => {
  const { site, lib, m } = setup();
  site.put(A2); site.put(B1, { entry: { hash: packFileHash('not it') } });
  const r = await m.install('pf.b', { withNeeds: true });
  assert.deepEqual([r.ok, r.changed], [false, true]);
  assert.deepEqual(r.installedFirst, ['pf.a']);
  assert.match(r.words, /its hash doesn’t match\): refused\. Only what it needed was installed \(pf\.a\)\./);
  assert.deepEqual(keys(await lib.list('pack')), ['pack:pf.a@2:official']);
});

await test('needs: an installed one too old is updated first when asked, and a need in the FILE is checked too', async () => {
  const { site, lib, m } = setup();
  site.put(A1); await m.install('pf.a');
  site.put(A2); site.put(B1); await m.checkForUpdates();
  const r = await m.install('pf.b', { withNeeds: true });
  assert.equal(r.ok, true, r.words);
  assert.equal((await lib.get('pack', 'pf.a'))!.version, 2);
  // the list says it needs nothing, its file says otherwise
  const { site: s2, lib: l2, m: m2 } = setup();
  s2.put(pk('pf.c', 1, [mech('pf.cee', 1, 'pf.c')], { needs: [{ id: 'pf.zzz', version: 1 }] }), { entry: { needs: [] } });
  const c = await m2.install('pf.c');
  assert.equal(c.ok, false);
  assert.match(c.words, /needs 📦 pf\.zzz v1 or newer/);
  assert.deepEqual(await l2.list(), []);
});

await test('a bad hash, a wrong size, the wrong pack, not JSON, not a pack: refused, and nothing changed', async () => {
  const cases: [string, (s: ReturnType<typeof fakeSite>) => void, RegExp][] = [
    ['a hash that doesn’t match', (s) => s.put(A1, { entry: { hash: packFileHash('something else') } }), /isn’t what the list says it is \(its hash doesn’t match\): refused\. Nothing was changed\. ↻ Check for updates and try again\./],
    ['a file changed since the list (same size, other text)', (s) => { s.put(A1); s.files.set(`${BASE}packs/pf.a.json`, JSON.stringify(A1, null, 2).replace('Pack a', 'Pack z')); }, /its hash doesn’t match/],
    ['a file cut short', (s) => { s.put(A1); s.files.set(`${BASE}packs/pf.a.json`, JSON.stringify(A1).slice(0, 50)); }, /arrived as \d+ bytes, but the list says \d+: it didn’t arrive whole, or it changed since the list was read\. Refused\. Nothing was changed/],
    ['another pack than the list says', (s) => s.put(A2, { entry: { version: 1 } }), /file is “pf.a” v2, not what the list says \(pf\.a v1\)/],
    ['not JSON', (s) => s.put(A1, { text: 'not json at all' }), /isn’t JSON text/],
    ['not a pack', (s) => s.put(A1, { text: JSON.stringify({ hello: 1 }) }), /isn’t a Forge Pack/],
    ['missing on the site', (s) => { s.put(A1); s.files.delete(`${BASE}packs/pf.a.json`); }, /couldn’t be fetched: the site answered 404/],
  ];
  for (const [name, make, words] of cases) {
    const { site, lib, m } = setup();
    make(site);
    const r = await m.install('pf.a');
    assert.equal(r.ok, false, name);
    assert.match(r.words, words, name);
    assert.deepEqual(await lib.list(), [], `${name}: nothing kept`);
  }
});

await test('a pack holding anything like a credential is refused whole (keys never travel in packs)', async () => {
  const sneaky = [
    pk('pf.a', 1, [mech('pf.one', 1, 'pf.a')], { apiKey: 'abc' } as Partial<ForgePack>),
    pk('pf.a', 1, [{ ...mech('pf.one', 1, 'pf.a'), what: 'sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAA' }]),
    pk('pf.a', 1, [{ ...mech('pf.one', 1, 'pf.a'), makes: { events: [{ type: 'step', actions: [{ block: 'message', args: { text: 'hi', seconds: 1, openaiKey: 'x' } as never }] }] } }]),
  ];
  for (const p of sneaky) {
    const { site, lib, m } = setup();
    site.put(p);
    const r = await m.install('pf.a');
    assert.equal(r.ok, false);
    assert.match(r.words, /^🔑 📦 Pack a holds a field that looks like a key or a password \(\w+\): refused — keys never travel in packs\. Nothing was changed\.$/);
    assert.equal(r.problems.length, 1);
    assert.deepEqual(await lib.list(), []);
  }
});

await test('a pack with a part that fails its checks is refused whole (nothing half installed)', async () => {
  const broken = { ...mech('pf.bad', 1, 'pf.a'), makes: { events: [{ type: 'step', actions: [{ block: 'flyToTheMoon', args: {} }] }] } };
  const wordsBad = { id: 'Bad Words', name: 'W', icon: '📘', version: 1, what: '', entries: [] } as VocabPack;
  for (const p of [pk('pf.a', 1, [mech('pf.one', 1, 'pf.a'), broken]), pk('pf.a', 1, [mech('pf.one', 1, 'pf.a')], { words: [wordsBad] }), pk('pf.a', 1, [mech('pf.one', 1, 'pf.a'), mech('pf.one', 1, 'pf.a')])]) {
    const { site, lib, m } = setup();
    site.put(p);
    const r = await m.install('pf.a');
    assert.equal(r.ok, false);
    assert.match(r.words, /wasn’t installed: (a part of it doesn’t|\d+ things in it don’t) pass PocketForge’s checks\. Nothing was changed\./);
    assert.ok(r.problems.length >= 1);
    assert.deepEqual(await lib.list(), []);
  }
});

await test('never a downgrade: a newer version here than the site’s is kept, by hand and automatically', async () => {
  const { site, lib, m, clock } = setup();
  await lib.importText(JSON.stringify(A3));
  site.put(A2);
  const c = await m.checkForUpdates();
  assert.deepEqual(c.plan.map((p) => `${p.status}:${p.installed}`), ['older:3']);
  assert.match(statusWords(c.plan[0]), /You have v3, newer than the site’s v2: kept \(never a downgrade\)/);
  for (const r of [await m.update('pf.a'), await m.install('pf.a')]) {
    assert.equal(r.ok, false);
    assert.match(r.words, /never a downgrade/);
  }
  clock.t += AUTO_EVERY_MS + 1;
  const a = await m.autoUpdate();
  assert.deepEqual(a.updated, []);
  assert.deepEqual(keys(await lib.list('pack')), ['pack:pf.a@3:pack:pf.a']);
});

await test('the maker’s own things are never overwritten or removed -- through install, update, rollback and uninstall', async () => {
  const { site, lib, m } = setup();
  const mine1 = { ...mech('pf.one', 1, 'pf.a', 99), source: 'mine', what: 'my own one' };
  const mine2 = { ...mech('mine.x', 1, 'mine'), source: 'mine' };
  await lib.put('mechanic', mine1, 'mine');
  await lib.put('mechanic', mine2, 'mine');
  const before = JSON.stringify((await lib.list()).filter((i) => i.source === 'mine'));
  site.put(A1);
  const r = await m.install('pf.a');
  assert.equal(r.ok, true, r.words);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /a different v1 is kept here already — kept as it was/);
  site.put(A2); await m.checkForUpdates(); await m.update('pf.a');
  await m.rollback('pf.a');
  site.put(A3); await m.checkForUpdates(); await m.update('pf.a');
  const u = await m.uninstall('pf.a');
  assert.equal(u.ok, true, u.words);
  assert.match(u.words, /1 thing of yours stayed/);
  assert.equal(JSON.stringify((await lib.list()).filter((i) => i.source === 'mine')), before);
  assert.deepEqual(keys(await lib.list()), ['mechanic:mine.x@1:mine', 'mechanic:pf.one@1:mine']);
});

await test('a pack kept as the maker’s own isn’t rolled back or uninstalled here, and a part another pack has stays', async () => {
  const { site, lib, m } = setup();
  await lib.put('pack', pk('pf.a', 1, [mech('pf.one', 1, 'pf.a')]), 'mine');
  await lib.put('pack', pk('pf.a', 2, [mech('pf.one', 1, 'pf.a')]), 'mine');
  assert.match((await m.rollback('pf.a')).words, /v2 is kept as yours: it isn’t rolled back/);
  assert.match((await m.uninstall('pf.a')).words, /kept as yours: it isn’t uninstalled here/);
  // two packs with the same part: one uninstalled, the part stays for the other
  const shared = mech('pf.shared', 1, 'pf.x');
  site.put(pk('pf.x', 1, [shared])); site.put(pk('pf.y', 1, [shared]));
  await m.install('pf.x'); await m.install('pf.y');
  await m.uninstall('pf.x');
  assert.ok(await lib.get('mechanic', 'pf.shared', 1), 'pf.y still has it');
  assert.equal((await lib.get('mechanic', 'pf.shared', 1))!.source, 'pack:pf.x', '(kept as it came: never rewritten)');
});

await test('a full device: nothing kept, said in words', async () => {
  const { site, lib, m } = setup({ quota: 300 });
  site.put(A1);
  const r = await m.install('pf.a');
  assert.equal(r.ok, false);
  assert.match(r.words, /couldn’t be kept: This device has no room left.*Nothing was changed\./);
  assert.deepEqual(await lib.list(), []);
});

await test('offline install: said in words, nothing changed', async () => {
  const { site, lib, m, net } = setup();
  site.put(A1);
  await m.checkForUpdates();
  net.online = false;
  const r = await m.install('pf.a');
  assert.equal(r.ok, false);
  assert.equal(r.offline, true);
  assert.equal(r.words, '📴 You’re offline: the packs you have keep working. ↻ Check again when you have signal.');
  assert.deepEqual(await lib.list(), []);
  net.online = true;
  site.mode = 'slow';
  const s = await m.install('pf.a');
  assert.equal(s.offline, true);
  assert.match(s.words, /didn’t answer/);
});

await test('one change at a time: two installs at once are one after the other', async () => {
  const { site, lib, m } = setup();
  site.put(A1);
  const [a, b] = await Promise.all([m.install('pf.a'), m.install('pf.a')]);
  assert.deepEqual([a.changed, b.changed], [true, false]);
  assert.equal((await lib.list()).length, 3);
});

await test('automatic updates: on unless switched off; once a day; online; only installed packs, only newer', async () => {
  const { site, lib, m, clock, settings, net } = setup();
  assert.equal(m.autoOn(), true, 'on by default');
  assert.equal(settings.getItem(AUTO_KEY), null);
  site.put(A1); site.put(pk('pf.n', 1, [mech('pf.en', 1, 'pf.n')]));
  // nothing of the site's installed: the site isn't even asked
  let a = await m.autoUpdate();
  assert.deepEqual([a.ran, site.asked.length], [false, 0]);
  await m.install('pf.a');
  site.put(A2);
  site.asked.length = 0;
  a = await m.autoUpdate();
  assert.equal(a.ran, true);
  assert.deepEqual(a.updated.map((u) => `${u.id}@${u.version}`), ['pf.a@2']);
  assert.equal(await lib.get('pack', 'pf.n'), null, 'never a new pack');
  assert.deepEqual(site.asked.map((x) => x.url.split('/').pop()), ['index.json', 'pf.a.json'], 'only what’s newer is fetched');
  // once a day
  site.put(A3);
  site.asked.length = 0;
  a = await m.autoUpdate();
  assert.deepEqual([a.ran, a.why, site.asked.length], [false, 'today', 0]);
  assert.match(a.words, /ran just now: next in a day/);
  a = await m.autoUpdate({ force: true });
  assert.deepEqual(a.updated.map((u) => `${u.id}@${u.version}`), ['pf.a@3']);
  // offline: not stamped, tried again next time
  clock.t += AUTO_EVERY_MS + 1;
  net.online = false;
  a = await m.autoUpdate();
  assert.deepEqual([a.ran, a.why], [false, 'offline']);
  net.online = true;
  site.mode = 'down';
  a = await m.autoUpdate();
  assert.deepEqual([a.ran, a.why], [true, 'offline']);
  site.mode = 'ok';
  a = await m.autoUpdate();
  assert.equal(a.ran, true);
  assert.equal(a.words, '✅ Packs are up to date.');
  // the site's error: tried again tomorrow, not at every opening
  clock.t += AUTO_EVERY_MS + 1;
  site.mode = 500;
  a = await m.autoUpdate();
  assert.deepEqual([a.ran, a.why], [true, 'site']);
  a = await m.autoUpdate();
  assert.equal(a.why, 'today');
  // switched off
  m.setAuto(false);
  assert.equal(settings.getItem(AUTO_KEY), '0');
  clock.t += AUTO_EVERY_MS + 1;
  site.asked.length = 0;
  a = await m.autoUpdate();
  assert.deepEqual([a.ran, a.why, site.asked.length], [false, 'off', 0]);
  m.setAuto(true);
  assert.equal(m.autoOn(), true);
});

await test('automatic updates take what a pack needs first, when both are installed and both are newer', async () => {
  const { site, lib, m, clock } = setup();
  site.put(A1); site.put(pk('pf.b', 1, [mech('pf.bee', 1, 'pf.b')], { needs: [{ id: 'pf.a', version: 1 }] }));
  await m.install('pf.a'); await m.install('pf.b');
  // (the list puts the pack that needs first)
  const site2 = fakeSite();
  site2.put(pk('pf.b', 2, [mech('pf.bee', 2, 'pf.b')], { needs: [{ id: 'pf.a', version: 2 }] }));
  site2.put(A2);
  for (const [k, v] of site2.files) site.files.set(k, v);
  site.indexText = site2.index();
  clock.t += AUTO_EVERY_MS + 1;
  const a = await m.autoUpdate();
  assert.deepEqual(a.updated.map((u) => `${u.id}@${u.version}:${u.ok}`), ['pf.a@2:true', 'pf.b@2:true']);
  assert.deepEqual(keys(await lib.list('pack')).filter((k) => /@2/.test(k)), ['pack:pf.a@2:official', 'pack:pf.b@2:official']);
});

await test('what’s kept between visits: the list read last and when, the holds -- a new manager reads them', async () => {
  const { site, lib, m, settings, clock } = setup();
  site.put(A1);
  await m.checkForUpdates();
  await m.install('pf.a');
  const m2 = packManager({ library: lib, fetch: async () => { throw new Error('never asked'); }, now: () => clock.t, base: BASE, settings, online: () => false });
  const v = await m2.view();
  assert.deepEqual(v.index?.packs.map((e) => e.id), ['pf.a']);
  assert.equal(v.checkedAt, clock.t);
  assert.deepEqual(v.installed.map((p) => p.id), ['pf.a']);
  assert.equal(v.auto, true);
  const kept = JSON.parse(settings.getItem(STATE_KEY)!);
  assert.equal(kept.index.packs[0].id, 'pf.a');
  // a kept state that's junk is nothing
  settings.setItem(STATE_KEY, '{nope');
  assert.equal(m2.lastIndex(), null);
  assert.deepEqual(m2.held(), {});
});

await test('installed: the site’s packs only (on its list, or kept from ‘official’), by name', () => {
  const item = (id: string, version: number, source: string, name = id) => ({ kind: 'pack', id, version, name, source, data: { id, version } }) as unknown as LibraryItem;
  const idx = { format: 'pocketforge-packs', version: 1, updated: '', packs: [{ id: 'pf.listed', name: 'L', icon: '📦', version: 2, what: '', by: '', file: 'l.json', bytes: 1, hash: '1.a', needs: [] }] } as PackIndex;
  const got = installedOf([item('pf.listed', 1, 'pack:pf.listed', 'Zed'), item('pf.gone', 1, 'official', 'Alpha'), item('mine.p', 1, 'mine', 'Mine')], idx);
  assert.deepEqual(got.map((p) => `${p.id}:${p.status}`), ['pf.gone:null', 'pf.listed:newer']);
  assert.match(statusWords(got[0]), /Not on the PocketForge site’s list any more/);
});

await test('the official packs install from the real files, through a fake site serving them as they are', async () => {
  const { site, lib, m } = setup();
  site.indexText = indexText;
  for (const e of OFFICIAL.index!.packs) site.files.set(`${BASE}packs/${e.file}`, read(e.file));
  const c = await m.checkForUpdates();
  assert.equal(c.ok, true, c.words);
  for (const e of OFFICIAL.index!.packs) {
    const r = await m.install(e.id);
    assert.equal(r.ok, true, r.words);
    assert.deepEqual(r.problems, []);
  }
  const all = await lib.list();
  // The starter pack's mechanics, and the idle pack's five (public/packs/pf.idle-mechanics.json)
  assert.equal(all.filter((i) => i.kind === 'mechanic').length, MECHS.length + 5);
  assert.equal(all.filter((i) => i.kind === 'words').length, 1);
  assert.ok(all.filter((i) => i.kind === 'mechanic').every((i) => i.source === 'pack:pf.starter-mechanics' || i.source === 'pack:pf.idle-mechanics'));
  for (const e of OFFICIAL.index!.packs) assert.equal((await m.uninstall(e.id)).ok, true);
  assert.deepEqual(await lib.list(), []);
});

// ============================================================
// 5. The screen's words, and where the site is
// ============================================================
await test('where the packs are: the site the app was opened from, or (from a file) the PocketForge site', () => {
  assert.equal(packsBase({ protocol: 'https:', href: 'https://capflyingfun.github.io/PocketForge/index.html#x' }), 'https://capflyingfun.github.io/PocketForge/');
  assert.equal(packsBase({ protocol: 'http:', href: 'http://localhost:5173/' }), 'http://localhost:5173/');
  assert.equal(packsBase({ protocol: 'file:', href: 'file:///private/var/PocketForge.html' }), PACKS_SITE);
  assert.equal(packsBase(undefined), PACKS_SITE);
  const m = packManager({ library: memoryLibrary(), base: 'https://x.test/PF', settings: memorySettings() });
  assert.equal(m.url('index.json'), 'https://x.test/PF/packs/index.json');
});

await test('the screen’s words: what’s in a pack, when it was checked, what it needs, its state', () => {
  assert.equal(contentsWords(STARTER), `${MECHS.length} mechanics: Heal over time, Damage on touch, Out at zero, Collect for points, …`);
  assert.equal(contentsWords(MORE), '1 vocabulary pack: More words');
  assert.equal(contentsWords({ id: 'x', name: 'x', icon: '', version: 1, what: '', by: '' }), 'nothing in it yet');
  const now = Date.UTC(2026, 11, 1, 12);
  assert.equal(checkedWords(null, now), 'Not checked yet.');
  assert.equal(checkedWords(now - 5 * 60000, now), 'Checked 5 min ago.');
  const e = OFFICIAL.index!.packs[0];
  assert.match(statusWords({ status: 'new', installed: null, entry: e }), /^On the site: v1, \d+ KB\.$/);
  assert.equal(statusWords({ status: 'same', installed: 1, entry: e }), 'Up to date (v1).');
  const needs = needsOf([{ id: 'pf.more-words', version: 2 }], [{ kind: 'pack', id: 'pf.more-words', version: 1, name: 'More words' } as LibraryItem], OFFICIAL.index);
  assert.equal(needWords(needs), 'Needs 📦 More words v2 (you have v1) — not on the site.');
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`📦 packs: all ${passed} tests passed`);
process.exit(0);
