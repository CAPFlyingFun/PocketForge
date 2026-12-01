// scripts/test-home.mts
// ------------------------------------------------------------
// 🏠 Tests for Your games (home/library.ts), without a browser:  npx tsx scripts/test-home.mts
//
// Everything the library does, against memoryStore() (the same rules as the browser's database: values copied in
// and out, a write all or nothing, a quota that fails as a full device does):
//   keeping (a card at once, nothing written when nothing changed, the picture drawn again only when the first room
//   changed), the list's order, a game opened back exactly as it was kept, pictures / sounds / models kept as bytes
//   once (a keep again, a copy, the same file twice), rename, duplicate, delete with ↶ undo and for good, the first
//   run, which game to show as the editor starts (the backup newer, the library newer, the game open last), a project
//   swapped in by something else (adopt), a full device (the game that's open stays open, nothing half written),
//   bytes tidied away under a keep, and the words on the cards.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Asset, Project } from '../src/types.ts';
import {
  BACKUP_CHARS, Library, LibraryError, agoText, blobKey, blobOf, copyName, fingerprint, joinProject, libraryIdOf, newGameName,
  sizeText, splitProject, stampProject, unstamped, urlOfBlob,
} from '../src/home/library.ts';
import { memoryStore, openIdbStore, type LibraryStore } from '../src/home/store.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 6).join('\n   ')}`); }
}

// ------------------------------------------------------------
// Helpers: projects, pictures, a clock
// ------------------------------------------------------------
let seed = 1;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** A data: URL of n random bytes. */
function dataUrl(n: number, mime = 'image/png'): string {
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = Math.floor(rand() * 256);
  let bin = '';
  for (let i = 0; i < n; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}
const asset = (id: string, url: string, mime = 'image/png'): Asset => ({ id, name: id, mime, dataUrl: url });

function game(name: string, opts: { assets?: Asset[]; thumb?: string; emoji?: string } = {}): Project {
  return {
    format: 'pocketforge', version: 1, name,
    settings: { width: 800, height: 400, background: '#2d3a2e', showScore: true },
    objects: [
      { id: 'ant', name: 'Ant', sprite: { shape: 'emoji', emoji: opts.emoji ?? '🐜', color: '#000', w: 40, h: 40 }, events: [{ type: 'step', actions: [{ block: 'joystick', args: { speed: 4 } }] }] },
      { id: 'pic', name: 'Pic', sprite: { shape: 'image', assetId: opts.assets?.[0]?.id, color: '#fff', w: 64, h: 64 }, events: [] },
      ...(opts.thumb ? [{ id: 'hero', name: 'Hero', sprite: { shape: 'model' as const, color: '#fff', w: 80, h: 80, model: { name: 'hero', elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto' as const, anims: [], thumb: opts.thumb } }, events: [] }] : []),
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'i1', objectId: 'ant', x: 100, y: 100 }, { id: 'i2', objectId: 'pic', x: 300, y: 100 }] }],
    assets: opts.assets ?? [],
  };
}
/** The same project as it comes back from JSON (the backup, a snapshot, undo): new objects, same content. */
const reread = (p: Project): Project => JSON.parse(JSON.stringify(p));

function setup(opts: { quota?: number } = {}) {
  let t = 1_700_000_000_000;
  const clock = { now: () => t, step: (ms: number) => { t += ms; } };
  const store = memoryStore(opts);
  let pictures = 0;
  let n = 0;
  const lib = new Library(store, {
    now: clock.now,
    newId: () => `g${++n}`,
    picture: async (p) => { pictures++; return `data:image/jpeg;base64,PIC${pictures}-${p.name}`; },
  });
  return { lib, store, clock, pictures: () => pictures };
}

// ------------------------------------------------------------
// 1. Keeping a game
// ------------------------------------------------------------
await test('keep: a game with no card is given one at once, before the keep is done', async () => {
  const { lib } = setup();
  const p = game('Bug Catcher');
  const kept = lib.keep(p, { open: true });
  assert.equal(libraryIdOf(p), 'g1', 'stamped before the promise settles (the editor backs it up with its id)');
  const r = await kept;
  assert.equal(r.id, 'g1'); assert.equal(r.changed, true);
  const list = await lib.list();
  assert.equal(list.length, 1);
  const c = list[0];
  assert.equal(c.name, 'Bug Catcher');
  assert.equal(c.icon, '🐜'); assert.equal(c.colour, '#2d3a2e');
  assert.ok(c.picture?.startsWith('data:image/jpeg'), 'a picture');
  assert.ok(c.size > 100, 'its size');
  assert.equal(c.created, c.updated);
  assert.equal(await lib.lastOpen(), 'g1', 'noted as the game open');
});

await test('keep: nothing changed, nothing written (and no picture drawn again)', async () => {
  const { lib, store, clock, pictures } = setup();
  const p = game('Bug Catcher');
  await lib.keep(p);
  const writes = store.writes, pics = pictures(), before = (await lib.list())[0];
  clock.step(60_000);
  const r = await lib.keep(p);
  assert.equal(r.changed, false);
  assert.equal(store.writes, writes, 'no write');
  assert.equal(pictures(), pics, 'no picture');
  assert.equal((await lib.list())[0].updated, before.updated, 'its "edited" time stays');
  // the same game as JSON gives back (the backup, undo): still nothing changed
  const again = reread(p);
  assert.equal((await lib.keep(again)).changed, false);
});

await test('keep: a change is written; the picture is drawn again only when the first room changed', async () => {
  const { lib, clock, pictures } = setup();
  const p = game('Bug Catcher');
  await lib.keep(p);
  const first = (await lib.list())[0];
  assert.equal(pictures(), 1);
  // a change the first room doesn't show (an event's number)
  clock.step(1000);
  p.objects[0].events[0].actions[0].args.speed = 6;
  assert.equal((await lib.keep(p)).changed, true);
  assert.equal(pictures(), 1, 'no new picture');
  const second = (await lib.list())[0];
  assert.ok(second.updated > first.updated, 'edited time moved');
  assert.equal(second.picture, first.picture);
  // a change it shows (a copy moved)
  clock.step(1000);
  p.rooms![0].scene[0].x = 400;
  await lib.keep(p);
  assert.equal(pictures(), 2, 'drawn again');
  assert.notEqual((await lib.list())[0].picture, first.picture);
});

await test('keep: a live model’s still picture taken again by itself is not a change', async () => {
  const { lib, store } = setup();
  const p = game('Hero', { thumb: dataUrl(300) });
  await lib.keep(p);
  const writes = store.writes;
  (p.objects[2].sprite.model as { thumb?: string }).thumb = dataUrl(300);
  assert.equal((await lib.keep(p)).changed, false, 'not a change');
  assert.equal(store.writes, writes);
});

await test('list: the game changed last first; deleted ones not listed', async () => {
  const { lib, clock } = setup();
  const a = game('A'), b = game('B'), c = game('C');
  await lib.keep(a); clock.step(1000);
  await lib.keep(b); clock.step(1000);
  await lib.keep(c); clock.step(1000);
  assert.deepEqual((await lib.list()).map((x) => x.name), ['C', 'B', 'A']);
  a.name = 'A2';
  await lib.keep(a);
  assert.deepEqual((await lib.list()).map((x) => x.name), ['A2', 'C', 'B']);
  await lib.remove(libraryIdOf(c)!);
  assert.deepEqual((await lib.list()).map((x) => x.name), ['A2', 'B']);
});

// ------------------------------------------------------------
// 2. Opened back exactly as kept; bytes kept once
// ------------------------------------------------------------
await test('open: exactly the project that was kept (pictures, sounds, a model, still pictures), with its id', async () => {
  const { lib } = setup();
  const img = dataUrl(5000), snd = dataUrl(8000, 'audio/mpeg'), glb = dataUrl(20000, 'model/gltf-binary');
  const p = game('Big', { assets: [asset('a1', img), asset('a2', snd, 'audio/mpeg'), asset('a3', glb, 'model/gltf-binary')], thumb: dataUrl(400) });
  p.stories = [{ id: 's', name: 'Intro', lines: [] } as never];
  const id = (await lib.keep(p)).id;
  const { project, missing } = await lib.open(id);
  assert.equal(missing, 0);
  assert.equal(libraryIdOf(project), id);
  assert.deepEqual(unstamped(project), unstamped(reread(p)));
  // kept again straight away: nothing changed
  assert.equal((await lib.keep(project)).changed, false, 'opened and kept again: the same');
});

await test('bytes: kept once -- the same file twice in a game, a game kept again, a copy of a game', async () => {
  const { lib, store } = setup();
  const big = dataUrl(200_000);
  const p = game('Twice', { assets: [asset('a1', big), asset('a2', big)] });
  const id = (await lib.keep(p)).id;
  const card = (await lib.list())[0];
  assert.equal(card.blobs.length, 1, 'one file kept for two assets');
  assert.ok(card.size < 220_000, `counted once (${card.size})`);
  const used = store.used();
  p.name = 'Twice again';
  await lib.keep(p);
  assert.ok(store.used() - used < 5_000, 'a keep again writes no bytes again');
  const used2 = store.used();
  const copy = await lib.duplicate(id);
  assert.ok(store.used() - used2 < 5_000, `a copy copies no bytes (${store.used() - used2})`);
  assert.deepEqual(copy.blobs, card.blobs);
  const back = await lib.open(copy.id);
  assert.equal(back.project.assets[0].dataUrl, big);
  assert.equal(back.project.name, 'Twice again copy');
});

await test('bytes: a file no game uses any more is let go (and one another game uses is kept)', async () => {
  const { lib, store } = setup();
  const shared = dataUrl(50_000), own = dataUrl(60_000);
  const a = game('A', { assets: [asset('x', shared), asset('y', own)] });
  const b = game('B', { assets: [asset('x', shared)] });
  await lib.keep(a); await lib.keep(b);
  const both = store.used();
  a.assets = a.assets.filter((x) => x.id !== 'y');
  await lib.keep(a);
  assert.ok(both - store.used() > 55_000, 'its own file let go');
  assert.ok((await store.has([blobKey(shared)])).has(blobKey(shared)), 'the shared one kept');
  await lib.remove(libraryIdOf(a)!);
  await lib.purge(0);
  assert.ok((await store.has([blobKey(shared)])).has(blobKey(shared)), 'still B’s');
  await lib.remove(libraryIdOf(b)!);
  await lib.purge(0);
  assert.equal((await store.has([blobKey(shared)])).size, 0, 'nobody’s: gone');
});

await test('bytes: base64 kept as bytes; an SVG’s text and odd base64 come back exactly', () => {
  const urls = [
    dataUrl(1000),
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"><text>🐜 ünïcödé</text></svg>',
    'data:image/png;base64,iVBORw0KGgo', // no padding: not as btoa writes it
    'data:image/png;base64,AB==',          // leftover bits not zero
    'data:,plain%20text',
    'data:image/png;base64,',              // empty
    'data:text/plain;base64,QUJD\nREVG',   // a line break inside
  ];
  for (const u of urls) {
    const b = blobOf(u, blobKey(u));
    assert.equal(urlOfBlob(structuredClone(b)), u, u.slice(0, 40));
  }
  const bin = blobOf(urls[0], 'k');
  assert.ok(!bin.text && bin.bytes.byteLength === 1000, 'bytes, not base64 text');
});

await test('join: a file that’s missing comes back empty and is counted (the rest opens)', () => {
  const p = game('Lost', { assets: [asset('a', dataUrl(100)), asset('b', dataUrl(120))] });
  const s = splitProject(p);
  const keep = s.keys[0];
  const { project, missing } = joinProject(s.body, (k) => (k === keep ? s.urls.get(k) : undefined));
  assert.equal(missing, 1);
  assert.equal(project.assets[0].dataUrl, p.assets[0].dataUrl);
  assert.equal(project.assets[1].dataUrl, '');
});

// ------------------------------------------------------------
// 3. Rename, duplicate, delete and undo
// ------------------------------------------------------------
await test('rename: on its card and in its project; its "edited" time stays', async () => {
  const { lib, clock } = setup();
  const p = game('Old name');
  const id = (await lib.keep(p)).id;
  const before = (await lib.list())[0];
  clock.step(5000);
  await lib.rename(id, '  New name ');
  const after = (await lib.list())[0];
  assert.equal(after.name, 'New name');
  assert.equal(after.updated, before.updated);
  const { project } = await lib.open(id);
  assert.equal(project.name, 'New name');
  assert.equal((await lib.keep(project)).changed, false, 'its fingerprint follows the new name');
  await lib.rename(id, '   ');
  assert.equal((await lib.list())[0].name, 'New name', 'a blank name changes nothing');
});

await test('duplicate: a card of its own, "… copy", the open game not changed', async () => {
  const { lib } = setup();
  const p = game('Bug Catcher');
  const id = (await lib.keep(p, { open: true })).id;
  const c1 = await lib.duplicate(id);
  const c2 = await lib.duplicate(id);
  assert.notEqual(c1.id, id);
  assert.deepEqual([c1.name, c2.name], ['Bug Catcher copy', 'Bug Catcher copy 2']);
  assert.equal(await lib.lastOpen(), id, 'still the open one');
  assert.equal((await lib.list()).length, 3);
  const { project } = await lib.open(c1.id);
  assert.equal(libraryIdOf(project), c1.id);
  assert.equal(project.objects.length, p.objects.length);
});

await test('delete: hidden at once, ↶ undo brings it back, and it goes for good after the wait', async () => {
  const { lib, store, clock } = setup();
  const p = game('Doomed', { assets: [asset('a', dataUrl(30_000))] });
  const id = (await lib.keep(p)).id;
  assert.deepEqual(await lib.remove(id), { undo: true });
  assert.equal((await lib.list()).length, 0);
  await assert.rejects(lib.open(id), (e: LibraryError) => e.kind === 'missing');
  await lib.restore(id);
  assert.equal((await lib.list()).length, 1, 'back');
  assert.equal((await lib.open(id)).project.name, 'Doomed');
  await lib.remove(id);
  clock.step(2000);
  assert.equal(await lib.purge(6000), 0, 'not yet: still in its 6 seconds');
  clock.step(5000);
  assert.equal(await lib.purge(6000), 1, 'gone for good');
  assert.equal(await store.card(id), undefined);
  assert.equal(await store.body(id), undefined);
  assert.equal(store.used(), 0, 'its bytes too');
  await assert.rejects(lib.restore(id), (e: LibraryError) => e.kind === 'missing');
});

// ------------------------------------------------------------
// 4. As the editor starts: the first run, and which copy is newer
// ------------------------------------------------------------
await test('first run: the game that was open (its backup) becomes the first of Your games, once', async () => {
  const { lib } = setup();
  const backup = game('My platformer');
  const plan = await lib.startup({ open: backup, fromBackup: true, backupAt: 1_600_000_000_000 });
  assert.equal(plan.first, true);
  assert.equal(plan.current, libraryIdOf(backup));
  const list = await lib.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].updated, 1_600_000_000_000, 'edited when it was backed up');
  // the next start: the same backup -- no second card
  const again = await lib.startup({ open: reread(backup), fromBackup: true, backupAt: 1_600_000_000_000 });
  assert.equal(again.first, undefined);
  assert.equal(again.current, libraryIdOf(backup));
  assert.equal(again.openInstead, undefined);
  assert.equal((await lib.list()).length, 1);
});

await test('first run: a tutorial’s game isn’t put in (the Academy keeps it), and the first run is still over', async () => {
  const { lib } = setup();
  const tut = { ...game('Asteroids'), tutorial: { id: 'asteroids', version: 1 } };
  const plan = await lib.startup({ open: tut, fromBackup: true, backupAt: 0 });
  assert.equal(plan.first, true);
  assert.equal(plan.current, undefined);
  assert.equal((await lib.list()).length, 0);
  assert.equal(libraryIdOf(tut), undefined);
  const again = await lib.startup({ open: tut, fromBackup: true, backupAt: 0 });
  assert.equal(again.first, undefined);
});

await test('start: the backup is newer than its card (changes after the last keep) -- kept, and shown', async () => {
  const { lib, clock } = setup();
  const p = game('A');
  await lib.startup({ open: p, fromBackup: true, backupAt: clock.now() });
  clock.step(10_000);
  const backup = reread(p);
  backup.objects[0].name = 'Queen';
  const plan = await lib.startup({ open: backup, fromBackup: true, backupAt: clock.now() });
  assert.deepEqual(plan, { current: libraryIdOf(p) });
  assert.equal((await lib.open(libraryIdOf(p)!)).project.objects[0].name, 'Queen');
});

await test('start: a game too big to back up -- the stale backup never overwrites the newer copy kept here', async () => {
  const { lib, clock } = setup();
  const p = game('Huge');
  await lib.startup({ open: p, fromBackup: true, backupAt: clock.now() });
  const stale = reread(p);
  const backupAt = clock.now();
  // edited for a while after the backup stopped landing (too big): the library kept it
  clock.step(60_000);
  p.objects[0].name = 'Newer';
  await lib.keep(p, { open: true });
  clock.step(60_000);
  const plan = await lib.startup({ open: stale, fromBackup: true, backupAt });
  assert.deepEqual(plan, { current: libraryIdOf(p), openInstead: libraryIdOf(p) });
  assert.equal((await lib.open(libraryIdOf(p)!)).project.objects[0].name, 'Newer', 'not overwritten');
});

await test('start: the game open last isn’t the backup’s (a switch whose backup never landed) -- that one opens', async () => {
  const { lib, clock } = setup();
  const a = game('A'), b = game('B');
  await lib.startup({ open: a, fromBackup: true, backupAt: clock.now() });
  const backupAt = clock.now();
  clock.step(1000);
  // switched to B (A kept first), and the app was closed before the backup of B was written
  await lib.switchGame(a, async () => { await lib.add(b, { open: true }); return b; }, () => {});
  clock.step(1000);
  const plan = await lib.startup({ open: reread(a), fromBackup: true, backupAt });
  assert.deepEqual(plan, { current: libraryIdOf(b), openInstead: libraryIdOf(b) });
});

await test('start: a backup the library has never seen (no id) is kept as a game of its own, and shown', async () => {
  const { lib, clock } = setup();
  const a = game('A');
  await lib.startup({ open: a, fromBackup: true, backupAt: clock.now() });
  clock.step(1000);
  const loose = game('Made elsewhere');
  const plan = await lib.startup({ open: loose, fromBackup: true, backupAt: clock.now() });
  assert.equal(plan.openInstead, undefined, 'not swapped for the game open last');
  assert.ok(plan.current && plan.current !== libraryIdOf(a));
  assert.equal(libraryIdOf(loose), plan.current);
  assert.deepEqual((await lib.list()).map((c) => c.name).sort(), ['A', 'Made elsewhere']);
});

await test('start: no backup at all (the starting sample) -- the game open last opens; with none, the sample is kept', async () => {
  const { lib, clock } = setup();
  const a = game('A');
  await lib.startup({ open: a, fromBackup: true, backupAt: clock.now() });
  const plan = await lib.startup({ open: game('Bug Catcher'), fromBackup: false, backupAt: 0 });
  assert.deepEqual(plan, { current: libraryIdOf(a), openInstead: libraryIdOf(a) });
  const empty = setup();
  await empty.lib.startup({ open: game('X'), fromBackup: true, backupAt: 0 });
  await empty.lib.remove((await empty.lib.list())[0].id);
  const sample = game('Bug Catcher');
  const p2 = await empty.lib.startup({ open: sample, fromBackup: false, backupAt: 0 });
  assert.equal(p2.openInstead, undefined);
  assert.equal(p2.current, libraryIdOf(sample));
  assert.deepEqual((await empty.lib.list()).map((c) => c.name), ['Bug Catcher']);
});

await test('start: the backup’s time not known -- a small game’s backup wins, a game too big for it doesn’t', async () => {
  const small = setup();
  const p = game('Small');
  await small.lib.startup({ open: p, fromBackup: true, backupAt: 0 });
  const edited = reread(p); edited.objects[0].name = 'Edited';
  assert.equal((await small.lib.startup({ open: edited, fromBackup: true, backupAt: 0 })).openInstead, undefined);
  assert.equal((await small.lib.open(libraryIdOf(p)!)).project.objects[0].name, 'Edited');
  const huge = setup();
  const q = game('Huge', { assets: [asset('m', dataUrl(Math.ceil(BACKUP_CHARS * 0.8)), 'model/gltf-binary')] });
  await huge.lib.startup({ open: q, fromBackup: true, backupAt: 0 });
  const stale = reread(q); stale.objects[0].name = 'Stale';
  assert.equal((await huge.lib.startup({ open: stale, fromBackup: true, backupAt: 0 })).openInstead, libraryIdOf(q));
  assert.notEqual((await huge.lib.open(libraryIdOf(q)!)).project.objects[0].name, 'Stale');
});

// ------------------------------------------------------------
// 5. A project swapped in by something else (adopt)
// ------------------------------------------------------------
await test('adopt: a new project (a template, a sample, a .zip) -- a card of its own, given at once', async () => {
  const { lib } = setup();
  await lib.startup({ open: game('Mine'), fromBackup: true, backupAt: 0 });
  const t = game('Platformer');
  const r = lib.adopt(t, 'g1');
  assert.equal(r.how, 'new');
  assert.equal(libraryIdOf(t), r.id, 'stamped before it returns');
  await r.done;
  assert.deepEqual((await lib.list()).map((c) => c.name).sort(), ['Mine', 'Platformer']);
  assert.equal(await lib.lastOpen(), r.id);
});

await test('adopt: 📸 back to an earlier version of the same game -- that game, its card changed', async () => {
  const { lib } = setup();
  const p = game('Mine');
  await lib.startup({ open: p, fromBackup: true, backupAt: 0 });
  const older = reread(p); older.objects[0].name = 'Older';
  const r = lib.adopt(older, libraryIdOf(p));
  assert.equal(r.how, 'same');
  await r.done;
  assert.equal((await lib.list()).length, 1);
  assert.equal((await lib.open(libraryIdOf(p)!)).project.objects[0].name, 'Older');
});

await test('adopt: another game’s id -- resumed only when it holds exactly what that card holds; else a card of its own', async () => {
  const { lib } = setup();
  const a = game('A'), b = game('B');
  await lib.startup({ open: a, fromBackup: true, backupAt: 0 });
  await lib.keep(b);
  // (a tutorial's stash of A coming back, unchanged)
  const sameA = reread(a);
  const r1 = lib.adopt(sameA, 'tutorial-had-none');
  assert.equal(r1.how, 'resumed'); await r1.done;
  assert.equal(libraryIdOf(sameA), libraryIdOf(a));
  assert.equal(await lib.lastOpen(), libraryIdOf(a));
  // (📸 an older snapshot of B opened while A is open: B is never overwritten by it)
  const oldB = reread(b); oldB.objects[0].name = 'Old B';
  const r2 = lib.adopt(oldB, libraryIdOf(a));
  assert.equal(r2.how, 'new'); await r2.done;
  assert.notEqual(libraryIdOf(oldB), libraryIdOf(b));
  assert.equal((await lib.open(libraryIdOf(b)!)).project.objects[0].name, 'Ant', 'B as it was');
  assert.equal((await lib.list()).length, 3);
  // a tutorial's game: not the library's
  const tut = { ...game('Snake'), tutorial: { id: 'snake', version: 1 } };
  assert.equal(lib.adopt(tut, libraryIdOf(a)).how, 'tutorial');
  assert.equal(libraryIdOf(tut), undefined);
});

// ------------------------------------------------------------
// 6. A full device: the open game stays open, nothing half written
// ------------------------------------------------------------
await test('full: a keep that doesn’t fit fails plainly, and what was kept before is as it was', async () => {
  const { lib, store } = setup({ quota: 120_000 });
  const p = game('Fits', { assets: [asset('a', dataUrl(40_000))] });
  const id = (await lib.keep(p, { open: true })).id;
  const before = (await lib.list())[0];
  const used = store.used();
  p.assets.push(asset('b', dataUrl(100_000)));
  p.objects[0].name = 'Changed';
  await assert.rejects(lib.keep(p), (e: LibraryError) => e instanceof LibraryError && e.kind === 'full' && /no room/i.test(e.message));
  assert.equal(store.used(), used, 'nothing half written');
  assert.deepEqual((await lib.list())[0], before);
  assert.equal((await lib.open(id)).project.objects[0].name, 'Ant', 'the kept copy as it was');
  assert.equal(p.objects[0].name, 'Changed', 'the open game untouched');
  assert.equal(p.assets.length, 2);
});

await test('full: leaving the open game for another is refused -- it stays open, the other isn’t put in', async () => {
  const { lib } = setup({ quota: 150_000 });
  const a = game('A', { assets: [asset('a', dataUrl(30_000))] });
  const b = game('B');
  await lib.keep(b);
  await lib.keep(a, { open: true });
  a.assets.push(asset('big', dataUrl(120_000)));
  let set: Project | null = null;
  const r = await lib.switchGame(a, async () => (await lib.open(libraryIdOf(b)!)).project, (p) => { set = p; });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.error.kind, 'full');
  assert.equal(set, null, 'nothing put in');
  assert.equal(await lib.lastOpen(), libraryIdOf(a), 'still the open one');
  // a new game that doesn't fit: refused the same way
  const big = game('New', { assets: [asset('n', dataUrl(140_000))] });
  const r2 = await lib.switchGame(null, async () => { await lib.add(big, { open: true }); return big; }, (p) => { set = p; });
  assert.equal(r2.ok, false);
  assert.equal(set, null);
});

await test('full: deleting still works (it’s how room is made) -- for good at once when even the bin can’t be written', async () => {
  const { lib, store } = setup({ quota: 60_000 });
  const p = game('Fat', { assets: [asset('a', dataUrl(40_000))] });
  const id = (await lib.keep(p)).id;
  store.quota = store.used(); // not a byte more
  const r = await lib.remove(id);
  assert.equal(r.undo, false);
  assert.equal((await lib.list()).length, 0);
  assert.equal(store.used(), 0, 'its room made');
});

await test('switch: the open game is kept first, then the other is put in and noted as open', async () => {
  const { lib } = setup();
  const a = game('A'), b = game('B');
  await lib.keep(a, { open: true });
  await lib.keep(b);
  a.objects[0].name = 'Edited A';
  let set: Project | null = null;
  const r = await lib.switchGame(a, async () => (await lib.open(libraryIdOf(b)!)).project, (p) => { set = p; });
  assert.equal(r.ok, true);
  assert.equal(set!.name, 'B');
  assert.equal(await lib.lastOpen(), libraryIdOf(b));
  assert.equal((await lib.open(libraryIdOf(a)!)).project.objects[0].name, 'Edited A', 'A kept on the way out');
});

// ------------------------------------------------------------
// 7. Odd moments
// ------------------------------------------------------------
await test('bytes tidied away between the look and the write (another tab): written again with them', async () => {
  const store = memoryStore();
  // (a store that says every file is kept, as if it was a moment ago)
  const liar: LibraryStore = { ...store, has: async (keys) => new Set(keys) };
  const lib = new Library(liar, { newId: () => 'x' });
  const p = game('Racy', { assets: [asset('a', dataUrl(2000))] });
  await lib.keep(p);
  const { project } = await lib.open('x');
  assert.equal(project.assets[0].dataUrl, p.assets[0].dataUrl);
});

await test('one thing at a time: keeps, a delete and an undo asked together happen in order', async () => {
  const { lib } = setup();
  const a = game('A'), b = game('B');
  const ka = lib.keep(a), kb = lib.keep(b);
  const id = libraryIdOf(a)!;
  const all = await Promise.all([ka, kb, lib.remove(id), lib.restore(id), lib.list()]);
  assert.deepEqual(all[4].map((c) => c.name).sort(), ['A', 'B']);
});

await test('no database here (private browsing, or Node): said plainly', async () => {
  await assert.rejects(openIdbStore(), (e: LibraryError) => e instanceof LibraryError && e.kind === 'unavailable' && /private browsing/.test(e.message));
});

await test('a big game: a 6 MB model kept, opened and kept again quickly', async () => {
  const { lib, store } = setup();
  const model = dataUrl(6_000_000, 'model/gltf-binary');
  const p = game('Ant Farm', { assets: [asset('m', model, 'model/gltf-binary')] });
  let t0 = performance.now();
  const id = (await lib.keep(p)).id;
  const first = performance.now() - t0;
  assert.ok(store.used() < 6_100_000, `kept as its bytes, not its base64 (${store.used()})`);
  t0 = performance.now();
  p.objects[0].name = 'Worker';
  await lib.keep(p);
  const again = performance.now() - t0;
  assert.ok(again < first / 3 || again < 30, `kept again without reading the model again (${first.toFixed(0)} ms, then ${again.toFixed(0)} ms)`);
  t0 = performance.now();
  const { project } = await lib.open(id);
  assert.equal(project.assets[0].dataUrl.length, model.length);
  assert.ok(project.assets[0].dataUrl === model);
  t0 = performance.now();
  assert.equal((await lib.keep(project)).changed, false);
  assert.ok(performance.now() - t0 < 50, 'opened, then kept: its key known (no re-reading)');
});

// ------------------------------------------------------------
// 8. The words on the cards
// ------------------------------------------------------------
await test('words: edited when, sizes, names', () => {
  const now = new Date(2026, 11, 1, 15, 0).getTime();
  assert.equal(agoText(now - 20_000, now), 'just now');
  assert.equal(agoText(now - 5 * 60_000, now), '5 min ago');
  assert.equal(agoText(now - 2 * 3600_000 - 60_000, now), '2 h ago');
  assert.equal(agoText(new Date(2026, 10, 30, 22, 0).getTime(), now), 'yesterday');
  assert.equal(agoText(new Date(2026, 10, 27, 9, 0).getTime(), now), '4 days ago');
  assert.match(agoText(new Date(2026, 10, 2).getTime(), now), /Nov/);
  assert.match(agoText(new Date(2025, 10, 2).getTime(), now), /2025/);
  assert.equal(agoText(now + 5000, now), 'just now', 'a clock a little ahead');
  assert.equal(sizeText(900), '1 KB');
  assert.equal(sizeText(48_000), '48 KB');
  assert.equal(sizeText(3_400_000), '3.4 MB');
  assert.equal(sizeText(48_000_000), '48 MB');
  assert.equal(copyName('Bug Catcher', []), 'Bug Catcher copy');
  assert.equal(copyName('Bug Catcher copy', ['Bug Catcher copy']), 'Bug Catcher copy 2');
  assert.equal(copyName('Bug Catcher', ['Bug Catcher copy', 'Bug Catcher copy 2']), 'Bug Catcher copy 3');
  assert.equal(newGameName(['My Game', 'My Game 2']), 'My Game 3');
  assert.equal(fingerprint('a'), fingerprint('a'));
  assert.notEqual(fingerprint('a'), fingerprint('b'));
});

await test('ids: the card id isn’t in what’s kept, and a .zip’s copy carries none', () => {
  const p = game('Stamped');
  stampProject(p, 'g9');
  assert.ok(!splitProject(p).body.text.includes('g9'));
  assert.equal(libraryIdOf(unstamped(p)), undefined);
  assert.equal(libraryIdOf(p), 'g9', 'the project itself keeps it');
});

// ------------------------------------------------------------
// 9. Joined to the editor (home/homeLink.ts) -- against editor/state.ts itself: the watch (undo and redo, a project
//    swapped in by anything, a tutorial), keeping, and what 🏠 Home does. One editor, so one story, in order.
// ------------------------------------------------------------
/** A page's bare minimum: timers on window, a localStorage, a document a toast can be put on. */
function fakePage() {
  const g = globalThis as Record<string, unknown>;
  g.window = globalThis;
  g.addEventListener ??= () => {};
  g.Node ??= class {};
  const mem = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } };
  const el = (): Record<string, unknown> => ({
    style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild(c: unknown) { return c; }, append() {}, remove() {},
    setAttribute() {}, addEventListener() {}, getContext: () => null, replaceChildren() {}, querySelector: () => null, querySelectorAll: () => [],
  });
  g.document = { createElement: el, createTextNode: (t: string) => ({ t }), body: el(), addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', querySelector: () => null };
  g.requestAnimationFrame = (fn: () => void) => setTimeout(fn, 0);
  return mem;
}
const page = fakePage();
const { state, setProject, changed, undoRedo, startPreview, endPreview } = await import('../src/editor/state.ts');
const link = await import('../src/home/homeLink.ts');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const store = memoryStore();
const bodyOf = async (id: string) => (await store.body(id))!.text;

// (as editor.ts startEditor does: its backup opened, then the library started)
const backed = game('Backed up');
state.project = backed;
await link.startHome({ fromBackup: true, every: 0, store });
const firstId = libraryIdOf(backed)!;

await test('editor: the first run puts the open game in, and its card id goes into the backup', async () => {
  assert.ok(firstId);
  assert.equal(link.currentGameId(), firstId);
  assert.deepEqual((await link.listGames()).map((c) => c.name), ['Backed up']);
  assert.equal(link.keepNote(), '(This one stays in 🏠 Your games.)');
  await wait(650); // (the editor's backup, half a second after)
  assert.match(page.get('pocketforge.autosave.v1') ?? '', new RegExp(`"libraryId":"${firstId}"`));
});

await test('editor: a change is kept by keepNow, the game’s own size kept while a device is previewed', async () => {
  state.project.objects[0].name = 'Queen';
  changed('objects');
  startPreview('📱 iPhone upright', 430, 932);
  assert.equal(await link.keepNow(), true);
  endPreview();
  const text = await bodyOf(firstId);
  assert.match(text, /"Queen"/);
  assert.match(text, /"width":800/, 'its own width, not the preview’s');
});

let templateId = '';
await test('editor: a project swapped in by something else (File › New, a template) -- the one left kept, the new one a card at once', async () => {
  state.project.objects[0].name = 'Queen II';
  changed('objects');
  const t = game('Platformer');
  setProject(t);
  templateId = libraryIdOf(t)!;
  assert.ok(templateId && templateId !== firstId, 'its own card id, given at once');
  const names = (await link.listGames()).map((c) => c.name).sort();
  assert.deepEqual(names, ['Backed up', 'Platformer']);
  assert.match(await bodyOf(firstId), /"Queen II"/, 'the one left was kept as it was left');
});

await test('editor: ↶ undo and ↷ redo -- the same game, no new card, nothing lost to redo', async () => {
  state.project.objects[0].name = 'Fox';
  changed('objects');
  await wait(650); // (the change is taken for undo half a second after)
  assert.equal(undoRedo(-1), true);
  assert.equal(state.project.objects[0].name, 'Ant');
  assert.equal(libraryIdOf(state.project), templateId, 'the undone project carries its card');
  await link.keepNow();
  await wait(650);
  assert.equal((await link.listGames()).length, 2);
  assert.equal(undoRedo(1), true, 'still something to redo');
  assert.equal(state.project.objects[0].name, 'Fox');
  assert.equal(libraryIdOf(state.project), templateId);
});

await test('editor: 🏠 open one of Your games -- the open one kept first, the other put in and noted', async () => {
  state.project.objects[0].name = 'Fox again';
  changed('objects');
  assert.equal(await link.openGame(firstId), true);
  assert.equal(state.project.name, 'Backed up');
  assert.equal(link.currentGameId(), firstId);
  assert.match(await bodyOf(templateId), /"Fox again"/, 'the platformer kept on the way out');
  assert.equal(await link.openGame(firstId), true, 'the open one: nothing to do');
});

let newId = '';
await test('editor: 🏠 a new game (a template, a sample, a .zip, ＋) -- a card of its own, open', async () => {
  assert.equal(await link.newGame(game('Racer')), true);
  newId = link.currentGameId()!;
  assert.ok(newId && newId !== firstId && newId !== templateId);
  assert.equal(state.project.name, 'Racer');
  assert.equal((await link.listGames()).length, 3);
  assert.equal(await link.newBlank(), true);
  assert.equal(state.project.name, 'My Game');
  assert.equal(await link.newBlank(), true);
  assert.equal(state.project.name, 'My Game 2', 'told apart by name');
});

await test('editor: 📸 a snapshot of ANOTHER game gone back to -- a card of its own; that game is never overwritten', async () => {
  const before = await bodyOf(firstId);
  const older = reread(backed);
  older.objects[0].name = 'An older ant';
  stampProject(older, firstId);
  setProject(older);
  assert.notEqual(libraryIdOf(older), firstId, 'given a card of its own at once');
  await link.listGames();
  assert.equal(await bodyOf(firstId), before, '“Backed up” as it was');
  assert.equal((await link.listGames()).length, 6);
});

await test('editor: a tutorial -- its game isn’t one of yours; leaving it goes back to the game open before', async () => {
  const mine = link.currentGameId();
  setProject({ ...game('Asteroids'), tutorial: { id: 'asteroids', version: 1 } });
  assert.equal(link.currentGameId(), null);
  assert.equal(libraryIdOf(state.project), undefined);
  assert.equal(await link.keepNow(), true);
  assert.equal((await link.listGames()).length, 6, 'not kept');
  assert.equal(await link.homeBack(), true);
  assert.equal(link.currentGameId(), mine);
});

await test('editor: a tutorial’s game kept as yours (its tag taken off) -- a card of its own, and undo keeps it', async () => {
  const before = (await link.listGames()).length;
  const back = link.currentGameId();
  setProject({ ...game('Snake'), tutorial: { id: 'snake', version: 1 } });
  delete state.project.tutorial; // (tutorial engine leaveTutorial(true))
  changed('all');
  await wait(650);
  assert.equal(await link.keepNow(), true);
  const id = link.currentGameId();
  assert.ok(id && id !== back);
  assert.equal((await link.listGames()).length, before + 1);
  state.project.objects[0].name = 'Python';
  changed('objects');
  await wait(650);
  assert.equal(undoRedo(-1), true);
  assert.equal(link.currentGameId(), id, 'a step from before it had its card: given it again');
  await link.keepNow();
  assert.equal((await link.listGames()).length, before + 1, 'no second card');
  assert.equal(await link.openGame(back!), true);
});

await test('editor: 🗑 delete the open game -- another opens first; ↶ undo; then for good', async () => {
  const open = link.currentGameId()!;
  const r = await link.deleteGame(open);
  assert.deepEqual(r, { undo: true });
  assert.notEqual(link.currentGameId(), open, 'another game open');
  assert.ok(!(await link.listGames()).some((c) => c.id === open));
  assert.equal(await link.undoDelete(open), true);
  assert.ok((await link.listGames()).some((c) => c.id === open), 'back');
  await link.deleteGame(open);
  await link.finishDeletes(0);
  assert.equal(await store.card(open), undefined, 'gone for good');
});

await test('editor: ✏️ rename the open game (in the editor too) and another; ⧉ duplicate', async () => {
  const open = link.currentGameId()!;
  await link.renameGame(open, 'Renamed open');
  assert.equal(state.project.name, 'Renamed open');
  assert.match(await bodyOf(open), /"name":"Renamed open"/);
  await link.renameGame(firstId, 'Renamed closed');
  assert.ok((await link.listGames()).some((c) => c.id === firstId && c.name === 'Renamed closed'));
  const copy = await link.duplicateGame(open);
  assert.equal(copy?.name, 'Renamed open copy');
});

await test('editor: a full device -- a new game that doesn’t fit isn’t made, and the open game stays open', async () => {
  const open = link.currentGameId();
  const name = state.project.name;
  store.quota = store.used() + 500;
  const ok = await link.newGame(game('Too big', { assets: [asset('x', dataUrl(20_000))] }));
  store.quota = Infinity;
  assert.equal(ok, false);
  assert.equal(link.currentGameId(), open);
  assert.equal(state.project.name, name);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🏠 home: all ${passed} tests passed`);
process.exit(0);
