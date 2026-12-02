// scripts/test-progress.mts
// ------------------------------------------------------------
// 🏅 Tests for Creator progress (src/progress), without a browser:  npx tsx scripts/test-progress.mts
//
//  1. EARNING: each moment's XP, its count, the badges it completes and their coins.
//  2. NO FARMING: the same thing twice is counted once (a repeat worth a small share, once a day, a few times in
//     all); each kind gives XP a few times a day, each a little less; a thousand tries a day earn a bounded amount.
//  3. LEVELS: the curve, gentle; a level up gives its coins.
//  4. BADGES: at least 24, all of them earnable, each earned once.
//  5. COINS ONLY BUY COSMETICS: anything else is refused; every look for sale is visual (and readable: MEASURED).
//  6. OFF MEANS NOTHING: nothing counted, changed, told or worn.
//  7. STORAGE: a round trip; a device that keeps nothing; a broken record starts fresh; a wrong one is put right.
//  8. NOTHING HERE ANSWERS "MAY I…": no export gates or checks permission for anything in the editor.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as progress from '../src/progress/index.ts';
import {
  AGAIN_MOST, BADGES, BADGE_MAP, COSMETICS, COSMETIC_KINDS, COSMETIC_VARS, DAY_DECAY, KEYS_KEPT, LEVEL_COINS, LEVEL_FIRST,
  LEVEL_STEP, MOMENTS, MOMENT_IDS, PROGRESS_KEY, XP_PER_COIN, applyCosmetics, badgeState, buy, configureProgress, earn,
  levelOf, onEarned, onProgressChange, progressOn, readProgress, readRecord, setProgressOn, startOver, wear, worn,
  xpToReach, type Earned, type MomentId, type ProgressStorage,
} from '../src/progress/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// Helpers: a storage of our own, a clock we move, a page root's stand-in
// ------------------------------------------------------------
/** A storage like localStorage, in memory. */
function memStore(): ProgressStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}
let now = 0;
/** Noon on day `d` of January 2026, on this machine's own clock. */
const day = (d: number) => new Date(2026, 0, d, 12).getTime();
/** A fresh start: an empty storage, day 1. */
function fresh(store: ProgressStorage | null = memStore()) {
  now = day(1);
  configureProgress({ storage: store, now: () => now });
  return store;
}
/** A page root: the CSS variables set on it. */
function fakeRoot() {
  const vars = new Map<string, string>();
  return { vars, style: { setProperty: (k: string, v: string) => { vars.set(k, v); }, removeProperty: (k: string) => { const had = vars.get(k) ?? ''; vars.delete(k); return had; } } };
}
/** Coins enough for anything: lessons and tutorials over many days. */
function getRich() {
  for (let d = 1; d <= 30; d++) {
    now = day(d);
    for (const m of MOMENT_IDS) for (let k = 0; k < MOMENTS[m].perDay; k++) earn(m, { id: `${m}-${d}-${k}` });
  }
}
const recordText = () => JSON.stringify(readProgress());

// ------------------------------------------------------------
// 1. EARNING
// ------------------------------------------------------------
test('on by default, nothing earned yet', () => {
  fresh();
  const p = readProgress();
  assert.equal(p.on, true);
  assert.equal(progressOn(), true);
  assert.equal(p.xp, 0);
  assert.equal(p.level.level, 1);
  assert.equal(p.coins, 0);
  assert.deepEqual(p.badges, {});
  assert.equal(p.wearing.accent.id, 'accent.blue');
});

test('a lesson finished: its XP, a count, its badge and their coins', () => {
  fresh();
  const e = earn('lesson.done', { id: 'events' });
  assert.equal(e.counted, true);
  assert.equal(e.xp, 30);
  assert.deepEqual(e.badges.map((b) => b.id), ['lesson-1']);
  assert.equal(e.coins, Math.floor(30 / XP_PER_COIN) + BADGE_MAP['lesson-1'].coins);
  const p = readProgress();
  assert.equal(p.xp, 30);
  assert.equal(p.coins, e.coins);
  assert.equal(p.counts['lesson.done'], 1);
  assert.ok(p.badges['lesson-1']);
});

test('a different lesson the same day is worth its full XP (lessons are finite: no less each)', () => {
  fresh();
  earn('lesson.done', { id: 'a' });
  assert.equal(earn('lesson.done', { id: 'b' }).xp, 30);
  assert.equal(earn('lesson.done', { id: 'c' }).xp, 30);
  assert.equal(readProgress().counts['lesson.done'], 3);
});

test('the same lesson again: a fifth, once a day, a few times in all -- and never a badge count', () => {
  fresh();
  earn('lesson.done', { id: 'grid' });
  const sameDay = earn('lesson.done', { id: 'grid' });
  assert.equal(sameDay.xp, 0);
  assert.match(sameDay.why, /today/);
  const got: number[] = [];
  for (let d = 2; d <= 2 + AGAIN_MOST + 2; d++) {
    now = day(d);
    got.push(earn('lesson.done', { id: 'grid' }).xp);
    assert.equal(earn('lesson.done', { id: 'grid' }).xp, 0, 'twice the same day: once');
  }
  assert.deepEqual(got, [...Array(AGAIN_MOST).fill(Math.round(30 * MOMENTS['lesson.done'].again!)), 0, 0, 0]);
  assert.equal(readProgress().counts['lesson.done'], 1);
});

test('a moment with no repeats: the same thing again is nothing', () => {
  fresh();
  earn('mechanic.saved', { id: 'Coin pickup' });
  now = day(5);
  const e = earn('mechanic.saved', { id: 'Coin pickup' });
  assert.equal(e.xp, 0);
  assert.equal(e.counted, false);
  assert.match(e.why, /counted once/);
});

test('an id given as a number is the same thing as its words', () => {
  fresh();
  earn('pack.installed', { id: 5 });
  assert.equal(earn('pack.installed', { id: '5' }).counted, false);
});

test('unknown moment: nothing counted, and it says so', () => {
  fresh();
  const e = earn('made.up' as MomentId, { id: 'x' });
  assert.equal(e.counted, false);
  assert.equal(e.xp, 0);
  assert.match(e.why, /isn’t a moment/);
  assert.equal(readProgress().xp, 0);
});

// ------------------------------------------------------------
// 2. NO FARMING
// ------------------------------------------------------------
test('each kind gives XP a few times a day, each a little less; the next day afresh', () => {
  fresh();
  const xs = Array.from({ length: 8 }, () => earn('room.made').xp);
  const want = [10, Math.round(10 * DAY_DECAY), Math.round(10 * DAY_DECAY ** 2), 0, 0, 0, 0, 0];
  assert.deepEqual(xs, want);
  assert.equal(readProgress().counts['room.made'], 3, 'past the day’s most (no id): not counted at all');
  now = day(2);
  assert.equal(earn('room.made').xp, 10);
});

test('something new past the day’s most still counts toward badges, without XP', () => {
  fresh();
  const per = MOMENTS['command.made'].perDay;
  const es: Earned[] = [];
  for (let i = 0; i < per + 2; i++) es.push(earn('command.made', { id: `cmd${i}` }));
  assert.ok(es.slice(0, per).every((e) => e.xp > 0));
  assert.ok(es.slice(per).every((e) => e.xp === 0 && e.counted && /badges/.test(e.why)));
  assert.equal(readProgress().counts['command.made'], per + 2);
});

test('a thousand tries in a day earn a bounded amount (the most a day, added up)', () => {
  fresh();
  const most = MOMENT_IDS.reduce((sum, m) => {
    const d = MOMENTS[m];
    let s = 0;
    for (let k = 0; k < d.perDay; k++) s += Math.max(1, Math.round(d.xp * (d.decay ?? DAY_DECAY) ** k));
    return sum + s;
  }, 0);
  let xp = 0;
  for (const m of MOMENT_IDS) {
    for (let i = 0; i < 400; i++) {
      xp += earn(m, { id: `new-${i}` }).xp;
      xp += earn(m).xp;
      xp += earn(m, { id: 'same' }).xp;
    }
  }
  assert.ok(xp <= most, `${xp} XP in a day; the most is ${most}`);
  assert.equal(readProgress().xp, xp);
  // (a second day: about as much again -- never more)
  now = day(2);
  let xp2 = 0;
  for (const m of MOMENT_IDS) for (let i = 0; i < 400; i++) xp2 += earn(m, { id: `day2-${i}` }).xp + earn(m).xp;
  assert.ok(xp2 <= most);
});

test('▶ Play: XP once a day; three days of it is a badge, three plays in a day isn’t', () => {
  fresh();
  const first = earn('game.played');
  assert.equal(first.xp, 10);
  assert.ok(first.badges.some((b) => b.id === 'play-1'));
  for (let i = 0; i < 5; i++) assert.equal(earn('game.played').xp, 0);
  assert.equal(badgeState(BADGE_MAP['days-3']).have, 1);
  now = day(2);
  assert.equal(earn('game.played').xp, 10);
  now = day(9);
  const third = earn('game.played');
  assert.ok(third.badges.some((b) => b.id === 'days-3'));
  assert.equal(badgeState(BADGE_MAP['days-7']).have, 3);
});

// ------------------------------------------------------------
// 3. LEVELS
// ------------------------------------------------------------
test('levels: 1 at 0 XP, 2 at LEVEL_FIRST, each step LEVEL_STEP more', () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(LEVEL_FIRST - 1).level, 1);
  assert.equal(levelOf(LEVEL_FIRST).level, 2);
  assert.equal(levelOf(LEVEL_FIRST * 2 + LEVEL_STEP - 1).level, 2);
  assert.equal(levelOf(LEVEL_FIRST * 2 + LEVEL_STEP).level, 3);
  for (let L = 2; L <= 300; L++) {
    assert.equal(levelOf(xpToReach(L)).level, L, `level ${L} at its XP`);
    assert.equal(levelOf(xpToReach(L) - 1).level, L - 1, `level ${L - 1} a point under`);
  }
  const lv = levelOf(100);
  assert.deepEqual([lv.level, lv.from, lv.to, lv.into, lv.need], [2, 80, 180, 20, 100]);
  assert.equal(levelOf(-5).level, 1);
  assert.equal(levelOf(NaN).level, 1);
});

test('the curve is gentle: each level needs at most a quarter more than the one before', () => {
  for (let L = 1; L < 100; L++) {
    const a = levelOf(xpToReach(L)).need, b = levelOf(xpToReach(L + 1)).need;
    assert.ok(b >= a && b <= a * 1.25, `level ${L}: ${a} then ${b}`);
  }
  assert.ok(xpToReach(10) <= 1500, `level 10 at ${xpToReach(10)} XP`);
});

test('a level up says so and gives its coins', () => {
  fresh();
  const e = earn('tutorial.done', { id: 'asteroids' });
  assert.equal(e.xp, 120);
  assert.equal(e.level, 2);
  assert.equal(e.levelUp, 1);
  assert.equal(e.coins, Math.floor(120 / XP_PER_COIN) + LEVEL_COINS + BADGE_MAP['tutorial-1'].coins);
});

// ------------------------------------------------------------
// 4. BADGES
// ------------------------------------------------------------
test('at least 24 badges, each with an id, an icon, a name, a line of how, known moments, a count and coins', () => {
  assert.ok(BADGES.length >= 24, `${BADGES.length} badges`);
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length, 'ids unique');
  for (const b of BADGES) {
    assert.ok(b.icon && b.name && b.how && !b.how.includes('\n'), b.id);
    assert.ok(Number.isInteger(b.count) && b.count >= 1, b.id);
    assert.ok(b.coins > 0, b.id);
    for (const m of b.moments) assert.ok(MOMENT_IDS.includes(m), `${b.id}: ${m}`);
    if (b.by === 'level') assert.equal(b.moments.length, 0, b.id);
    else assert.ok(b.moments.length > 0, b.id);
    if (b.by === 'kinds') assert.ok(b.count <= b.moments.length, b.id);
  }
});

test('every badge can be earned (60 days of everything)', () => {
  fresh();
  for (let d = 1; d <= 60; d++) {
    now = day(d);
    for (const m of MOMENT_IDS) for (let k = 0; k < MOMENTS[m].perDay; k++) earn(m, { id: `${m}-${d}-${k}` });
  }
  const p = readProgress();
  const missing = BADGES.filter((b) => !p.badges[b.id]).map((b) => b.id);
  assert.deepEqual(missing, []);
});

test('a badge is earned once, its coins once (coins are XP’s share, levels and badges, nothing more)', () => {
  fresh();
  let fromEarns = 0;
  const seen = new Set<string>();
  for (let d = 1; d <= 20; d++) {
    now = day(d);
    for (const m of MOMENT_IDS) {
      for (let k = 0; k < 3; k++) {
        const e = earn(m, { id: `${m}-${d % 4}-${k}` });
        fromEarns += e.coins;
        for (const b of e.badges) { assert.ok(!seen.has(b.id), `${b.id} twice`); seen.add(b.id); }
      }
    }
  }
  const p = readProgress();
  const badgeCoins = Object.keys(p.badges).reduce((n, id) => n + BADGE_MAP[id].coins, 0);
  assert.equal(p.coinsEver, fromEarns);
  assert.equal(p.coinsEver, Math.floor(p.xp / XP_PER_COIN) + (p.level.level - 1) * LEVEL_COINS + badgeCoins);
});

test('badgeState: how far, never past what it needs', () => {
  fresh();
  earn('lesson.done', { id: 'a' });
  earn('lesson.done', { id: 'b' });
  assert.deepEqual({ ...badgeState(BADGE_MAP['lesson-5']), earned: null }, { have: 2, need: 5, earned: null });
  assert.ok(badgeState(BADGE_MAP['lesson-1']).earned);
  for (const id of ['c', 'd', 'e', 'f', 'g', 'h', 'i']) earn('lesson.done', { id });
  assert.equal(badgeState(BADGE_MAP['lesson-5']).have, 5);
  assert.equal(badgeState(BADGE_MAP['level-5']).have, levelOf(readProgress().xp).level);
});

test('the all-rounder counts kinds of thing, not how many', () => {
  fresh();
  for (let d = 1; d <= 20; d++) { now = day(d); for (let i = 0; i < 6; i++) earn('say.done'); }
  assert.equal(readProgress().badges['kinds-6'], undefined);
  for (const m of ['lesson.done', 'game.made', 'game.played', 'room.made', 'asset.imported'] as MomentId[]) earn(m, { id: 'x' });
  assert.ok(readProgress().badges['kinds-6']);
});

// ------------------------------------------------------------
// 5. COINS ONLY BUY COSMETICS
// ------------------------------------------------------------
test('coins buy looks only: anything else is refused, and nothing changes', () => {
  fresh();
  getRich();
  const before = recordText();
  for (const id of ['export', 'tutorial.asteroids', 'template.platformer', 'feature.3d', 'saving', 'import', 'lesson.events', '']) {
    const r = buy(id);
    assert.equal(r.ok, false, id);
    assert.match(r.why, /looks only/);
  }
  assert.equal(recordText(), before);
});

test('every look for sale is visual: an accent, a theme, an icon or a celebration; its variables colours only', () => {
  const kinds = new Set(COSMETIC_KINDS.map((k) => k.kind));
  assert.deepEqual([...kinds].sort(), ['accent', 'celebration', 'icon', 'theme']);
  assert.equal(new Set(COSMETICS.map((c) => c.id)).size, COSMETICS.length, 'ids unique');
  for (const c of COSMETICS) {
    assert.ok(kinds.has(c.kind), c.id);
    assert.ok(c.id.startsWith(`${c.kind}.`), c.id);
    assert.ok(Number.isInteger(c.price) && c.price >= 0, c.id);
    for (const [k, v] of Object.entries(c.vars ?? {})) {
      assert.ok((COSMETIC_VARS as readonly string[]).includes(k), `${c.id}: ${k}`);
      assert.match(v!, /^#[0-9a-f]{6}$/i, `${c.id}: ${k}`);
    }
    if (c.kind === 'accent') assert.deepEqual(Object.keys(c.vars ?? {}), ['--accent'], c.id);
    if (c.kind === 'theme') assert.deepEqual(Object.keys(c.vars ?? {}).sort(), ['--bg', '--line', '--panel', '--panel-2'], c.id);
    if (c.kind === 'icon' || c.kind === 'celebration') assert.equal(c.vars, undefined, c.id);
  }
  for (const k of kinds) {
    const defaults = COSMETICS.filter((c) => c.kind === k && c.isDefault);
    assert.equal(defaults.length, 1, k);
    assert.equal(defaults[0].price, 0, k);
    assert.ok(COSMETICS.some((c) => c.kind === k && c.price > 0), `${k}: something to buy`);
  }
});

test('not enough coins: refused, nothing taken', () => {
  fresh();
  earn('lesson.done', { id: 'a' });
  const before = recordText();
  const r = buy('theme.coal');
  assert.equal(r.ok, false);
  assert.match(r.why, /more to go/);
  assert.equal(recordText(), before);
});

test('buying takes its price and it’s yours; buying it again, or a free one, is refused', () => {
  fresh();
  getRich();
  const coins = readProgress().coins;
  const r = buy('accent.teal');
  assert.equal(r.ok, true);
  assert.equal(readProgress().coins, coins - 30);
  assert.deepEqual(readProgress().owned, ['accent.teal']);
  assert.equal(buy('accent.teal').ok, false);
  assert.equal(buy('accent.blue').ok, false);
  assert.equal(readProgress().coins, coins - 30);
});

test('wearing: yours or free only; it shows as CSS variables; the editor’s own takes them away', () => {
  fresh();
  const root = fakeRoot();
  assert.equal(wear('accent.purple').ok, false, 'not bought');
  assert.equal(wear('icon.ant').ok, true, 'free');
  assert.equal(worn('icon').id, 'icon.ant');
  getRich();
  buy('accent.purple');
  buy('theme.forest');
  wear('accent.purple');
  wear('theme.forest');
  applyCosmetics(root);
  assert.equal(root.vars.get('--accent'), '#a066ff');
  assert.equal(root.vars.get('--panel'), '#1f2a23');
  wear('accent.blue');
  wear('theme.night');
  applyCosmetics(root);
  assert.equal(root.vars.size, 0, 'the stylesheet’s own colours again');
  assert.equal(readProgress().wearing.accent.id, 'accent.blue');
});

/** WCAG contrast (MEASURED the standard way). */
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('accent colours stay readable: 3:1 and more against white and every theme’s panels (MEASURED)', () => {
  const panels = COSMETICS.filter((c) => c.kind === 'theme').flatMap((t) => [t.vars!['--panel']!, t.vars!['--panel-2']!]);
  for (const a of COSMETICS.filter((c) => c.kind === 'accent')) {
    const v = a.vars!['--accent']!;
    assert.ok(contrast(v, '#ffffff') >= 3, `${a.id} on white: ${contrast(v, '#ffffff').toFixed(2)}`);
    for (const p of panels) assert.ok(contrast(v, p) >= 3, `${a.id} on ${p}: ${contrast(v, p).toFixed(2)}`);
  }
});

test('themes keep the editor’s words readable: dim words 4.5:1 and more, words 7:1 and more (MEASURED)', () => {
  for (const t of COSMETICS.filter((c) => c.kind === 'theme')) {
    for (const k of ['--bg', '--panel', '--panel-2'] as const) {
      assert.ok(contrast('#9aa0ad', t.vars![k]!) >= 4.5, `${t.id} ${k}: dim ${contrast('#9aa0ad', t.vars![k]!).toFixed(2)}`);
      assert.ok(contrast('#e6e8ee', t.vars![k]!) >= 7, `${t.id} ${k}: text`);
    }
  }
});

// ------------------------------------------------------------
// 6. OFF MEANS NOTHING
// ------------------------------------------------------------
test('off: nothing counted, nothing changed, nothing told', () => {
  fresh();
  earn('lesson.done', { id: 'a' });
  setProgressOn(false);
  assert.equal(progressOn(), false);
  const before = recordText();
  let told = 0;
  const stop1 = onEarned(() => { told++; });
  const stop2 = onProgressChange(() => { told++; });
  for (const m of MOMENT_IDS) {
    const e = earn(m, { id: 'new-thing' });
    assert.equal(e.counted, false, m);
    assert.equal(e.xp + e.coins + e.levelUp + e.badges.length, 0, m);
    assert.match(e.why, /off/);
  }
  now = day(3);
  earn('game.played');
  stop1(); stop2();
  assert.equal(told, 0);
  assert.equal(recordText(), before);
});

test('off: the editor wears its own look and the shop is shut; on again, as it was', () => {
  fresh();
  getRich();
  buy('accent.teal');
  wear('accent.teal');
  const xp = readProgress().xp;
  const root = fakeRoot();
  applyCosmetics(root);
  assert.equal(root.vars.get('--accent'), '#14a090');
  setProgressOn(false);
  applyCosmetics(root);
  assert.equal(root.vars.size, 0);
  assert.equal(worn('accent').id, 'accent.blue');
  assert.equal(buy('accent.pink').ok, false);
  assert.equal(wear('icon.ant').ok, false);
  setProgressOn(true);
  applyCosmetics(root);
  assert.equal(root.vars.get('--accent'), '#14a090');
  assert.equal(readProgress().xp, xp);
});

test('the switch is kept on the device', () => {
  const store = fresh();
  setProgressOn(false);
  configureProgress({ storage: store, now: () => now });
  assert.equal(progressOn(), false);
});

// ------------------------------------------------------------
// 7. STORAGE
// ------------------------------------------------------------
test('kept on the device under its key, and read back the same', () => {
  const store = fresh() as ReturnType<typeof memStore>;
  earn('lesson.done', { id: 'a' });
  earn('game.played');
  getRich();
  earn('pack.installed', { id: 'my pack' });
  buy('icon.fox');
  wear('icon.fox');
  assert.ok(store.data.has(PROGRESS_KEY));
  const before = readProgress();
  configureProgress({ storage: store, now: () => now });
  assert.deepEqual(readProgress(), before);
  // (and it carries on from there: the same pack is still the same pack)
  assert.equal(earn('pack.installed', { id: 'my pack' }).counted, false);
});

test('a device that keeps nothing: it lasts in memory, and says so', () => {
  fresh({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
  assert.equal(earn('lesson.done', { id: 'a' }).xp, 30);
  assert.equal(earn('lesson.done', { id: 'a' }).counted, false, 'remembered in memory');
  assert.equal(readProgress().xp, 30);
  assert.equal(readProgress().kept, false);
  fresh(null);
  assert.equal(earn('game.played').xp, 10);
  assert.equal(readProgress().kept, false);
  const throws: ProgressStorage = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };
  fresh(throws);
  assert.equal(readProgress().xp, 0);
  assert.equal(earn('game.played').xp, 10);
});

test('a broken record starts fresh', () => {
  for (const text of ['not json', '{', '[]', 'null', '"text"', '42', '{"v":2,"xp":500}', '{"xp":500}']) {
    const store = memStore();
    store.data.set(PROGRESS_KEY, text);
    fresh(store);
    const p = readProgress();
    assert.equal(p.xp, 0, text);
    assert.equal(p.on, true, text);
    assert.equal(earn('lesson.done', { id: 'a' }).xp, 30, text);
  }
});

test('a record with wrong pieces is put right', () => {
  const r = readRecord(JSON.stringify({
    v: 1, on: 'yes', xp: 500.7, coins: 9999, coinsEver: 100,
    counts: { 'lesson.done': 3, bogus: 5, 'say.done': -2, 'room.made': 'many' },
    keys: { 'lesson.done': { '#a': [1, '2026-01-01'], b: [0, '2026-01-01'], '#c': 'x' }, nope: {} },
    days: { 'game.played': ['2026-01-02', 'Tuesday', '2026-01-01', '2026-01-01'] },
    today: { d: 'soon', n: { 'room.made': 2 } },
    badges: { 'lesson-1': 1, nope: 2 },
    owned: ['accent.teal', 'accent.fake', 5, 'accent.blue', 'accent.teal'],
    wearing: { accent: 'accent.purple', theme: 'theme.sea', icon: 'accent.teal', celebration: 'celebration.quiet' },
  }), day(4));
  assert.equal(r.on, true);
  assert.equal(r.xp, 500);
  assert.equal(r.coins, 100, 'never more than was ever earned');
  assert.deepEqual(r.counts, { 'lesson.done': 3 });
  assert.deepEqual(Object.keys(r.keys['lesson.done']!), ['#a']);
  assert.equal(r.keys['nope' as MomentId], undefined);
  assert.deepEqual(r.days['game.played'], ['2026-01-01', '2026-01-02']);
  assert.equal(r.today.d, '2026-01-04');
  assert.deepEqual(Object.keys(r.badges), ['lesson-1']);
  assert.deepEqual(r.owned, ['accent.teal']);
  assert.deepEqual(r.wearing, { celebration: 'celebration.quiet' }, 'not bought, or not that kind: the editor’s own');
});

test('the record stays small: things and days remembered are capped', () => {
  const store = fresh() as ReturnType<typeof memStore>;
  for (let d = 1; d <= 400; d++) {
    now = day(d);
    for (let k = 0; k < 6; k++) earn('command.made', { id: `cmd-${d}-${k}` });
    earn('game.played');
  }
  const r = readRecord(store.data.get(PROGRESS_KEY)!);
  assert.ok(Object.keys(r.keys['command.made']!).length <= KEYS_KEPT);
  assert.ok(r.days['game.played']!.length <= 60);
  assert.ok(store.data.get(PROGRESS_KEY)!.length < 40_000, `${store.data.get(PROGRESS_KEY)!.length} characters`);
  assert.equal(readProgress().counts['command.made'], 2400, 'counts aren’t forgotten');
});

// ------------------------------------------------------------
// Start over, listening, reading
// ------------------------------------------------------------
test('start over: everything back to nothing, the switch as it was', () => {
  fresh();
  getRich();
  buy('accent.teal');
  wear('accent.teal');
  startOver();
  const p = readProgress();
  assert.deepEqual([p.xp, p.coins, p.coinsEver, Object.keys(p.badges).length, p.owned.length, p.wearing.accent.id], [0, 0, 0, 0, 0, 'accent.blue']);
  assert.equal(p.on, true);
  assert.equal(earn('lesson.done', { id: 'day1-x' }).xp, 30, 'what was done before is forgotten too');
  setProgressOn(false);
  startOver();
  assert.equal(progressOn(), false);
});

test('onEarned: told what was earned; a listener that throws breaks nothing; stop listening', () => {
  fresh();
  const got: Earned[] = [];
  const stopBad = onEarned(() => { throw new Error('oops'); });
  const stop = onEarned((e) => got.push(e));
  earn('lesson.done', { id: 'a' });
  earn('lesson.done', { id: 'a' });
  assert.equal(got.length, 1, 'a repeat worth nothing isn’t told');
  assert.equal(got[0].xp, 30);
  assert.equal(got[0].badges[0].id, 'lesson-1');
  stop(); stopBad();
  earn('lesson.done', { id: 'b' });
  assert.equal(got.length, 1);
});

test('readProgress is a copy: changing it changes nothing', () => {
  fresh();
  earn('lesson.done', { id: 'a' });
  const p = readProgress();
  p.counts['lesson.done'] = 99;
  p.badges['lesson-8'] = 1;
  p.owned.push('theme.coal');
  assert.equal(readProgress().counts['lesson.done'], 1);
  assert.equal(readProgress().badges['lesson-8'], undefined);
  assert.equal(buy('theme.coal').ok, false);
});

test('the moments: each has an icon, a name, when it’s called, XP and a most a day', () => {
  assert.ok(MOMENT_IDS.length >= 10);
  for (const id of MOMENT_IDS) {
    const m = MOMENTS[id];
    assert.equal(m.id, id);
    assert.ok(m.icon && m.name && m.when, id);
    assert.ok(m.xp > 0 && Number.isInteger(m.perDay) && m.perDay >= 1, id);
    assert.ok(m.again === undefined || (m.keyed && m.again > 0 && m.again < 1), `${id}: a repeat is a share, of a thing with an id`);
  }
  // (the brief's moments are all there)
  for (const id of ['lesson.done', 'tutorial.done', 'game.made', 'game.played', 'game.exported', 'mechanic.saved', 'command.made', 'workflow.done', 'check.clean', 'pack.installed']) assert.ok(MOMENT_IDS.includes(id as MomentId), id);
});

// ------------------------------------------------------------
// 8. NOTHING HERE ANSWERS "MAY I…"
// ------------------------------------------------------------
/** Names a gate would have. */
const GATE = /^(can|may|allow|permit|gate|guard|lock|unlock|require|restrict|block|deny|entitle|isLocked|isUnlocked|isAllowed|isAvailable|isEnabledFor|hasAccess|hasPermission|checkAccess|checkPermission|needs?Level|needs?Coins)/i;

test('nothing here answers “may I…”: no export gates or checks permission for anything', () => {
  for (const [name, value] of Object.entries(progress)) {
    if (typeof value === 'function') assert.ok(!GATE.test(name), `${name} looks like a gate`);
  }
  // (the screens, the celebrations and the badges too: read as text, as importing them needs a page)
  const dir = new URL('../src/progress/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  assert.deepEqual(files.sort(), ['badges.ts', 'celebrate.ts', 'index.ts', 'progressScreen.ts']);
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    // (code only: comments and words in quotes taken out)
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
    for (const m of code.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+(\w+)/g)) assert.ok(!GATE.test(m[1]), `${f}: ${m[1]} looks like a gate`);
    assert.doesNotMatch(code, /\b\w*(unlock|locked|permission|entitle|allowed)\w*\b/i, `${f}: no locks, permissions or entitlements in its code`);
    // (and it reaches into no part of the editor that does something: the screens use ui.ts, the celebration only
    // asks whether a game is playing)
    for (const m of src.matchAll(/from '([^']+)'/g)) assert.ok(['./index', './badges', './celebrate', './progress.css', '../ui', '../tutorial/hooks'].includes(m[1]), `${f} imports ${m[1]}`);
  }
});

test('what earn hands back answers no question: what was earned, and why, only', () => {
  fresh();
  const e = earn('lesson.done', { id: 'a' });
  assert.deepEqual(Object.keys(e).sort(), ['badges', 'coins', 'counted', 'level', 'levelUp', 'moment', 'why', 'xp']);
  const p = readProgress();
  assert.deepEqual(Object.keys(p).sort(), ['badges', 'coinsEver', 'coins', 'counts', 'days', 'kept', 'level', 'on', 'owned', 'started', 'wearing', 'xp'].sort());
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🏅 progress: all ${passed} tests passed`);
