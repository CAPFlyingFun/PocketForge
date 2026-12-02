// scripts/test-words.mts
// ------------------------------------------------------------
// 💬 THE SENTENCE TEST BENCH (roadmap section 7): every phrase in every pack carries example sentences and what they
// must make; each is run through Say it 2 here, on every build, so vocabulary never breaks silently.
//      npx tsx scripts/test-words.mts            (VERBOSE=1: every failure in full; PACK=native: one pack)
//  • every built-in pack passes checkPack (well formed: its phrases read, its slots fill boxes there are);
//  • every entry's every test, said on the bench's project (below), makes what it says in the BEST reading;
//  • Read it back says each test's made block as a sentence with no {slot} left in it;
//  • how long a sentence takes to read (the packs as they are), measured.
// The bench's project: nodes Ship, Rock, Bullet, Coin, Player (Player playable); sounds pop, hit, music; rooms
// "Level 2", Menu; Ship's variables hp, ammo, speed; 🌐 globals gold and a list inventory; a random table Loot; an action
// Jump and Fire; a tile Grass; a story Intro; a path Track in the first room. Said in
// Ship's events with Every frame open: blocks with no event said go there; "it" is Ship.
// ------------------------------------------------------------
import type { Action, Project } from '../src/types.ts';
import type { Op } from '../src/ops/types.ts';
import type { SayReading } from '../src/say/types.ts';
import type { VocabPack, WordEntry, WordTest } from '../src/words/types.ts';
import { BUILT_IN_PACKS, checkPack } from '../src/words/index.ts';
import { say, readingOps } from '../src/say/index.ts';
import { checkOps } from '../src/ops/index.ts';
import { sayBlock } from '../src/words/readBack.ts';

const VERBOSE = !!process.env.VERBOSE;
const ONLY = process.env.PACK;

function bench(): Project {
  const node = (id: string, name: string, emoji: string, extra: Record<string, unknown> = {}) => ({ id, name, sprite: { shape: 'emoji', emoji, color: '#4da3ff', w: 40, h: 40 }, events: [], ...extra });
  return {
    format: 'pocketforge', version: 2, name: 'Bench',
    settings: { width: 800, height: 400, background: '#000', showScore: true, actions: [{ name: 'Jump', keys: ['Space'] }, { name: 'Fire', keys: ['F'] }] },
    objects: [
      node('ship', 'Ship', '🚀', { vars: [{ name: 'hp', value: 10 }, { name: 'ammo', value: 5 }, { name: 'speed', value: 4 }], events: [{ type: 'step', actions: [] }] }),
      node('rock', 'Rock', '🪨'), node('bullet', 'Bullet', '🟡'), node('coin', 'Coin', '🪙'), node('player', 'Player', '🙂', { playable: true }),
    ],
    rooms: [{ id: 'r1', name: 'Level 1', scene: [{ id: 'i1', objectId: 'ship', x: 100, y: 100 }], paths: [{ id: 'pa1', name: 'Track', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }] }, { id: 'r2', name: 'Level 2', scene: [] }, { id: 'r3', name: 'Menu', scene: [] }],
    tiles: [{ id: 'tl1', name: 'Grass', color: '#3a6' }],
    stories: [{ id: 'st1', name: 'Intro', lines: [] }],
    assets: [
      { id: 'a1', name: 'pop', mime: 'audio/wav', dataUrl: '' }, { id: 'a2', name: 'hit', mime: 'audio/wav', dataUrl: '' }, { id: 'a3', name: 'music', mime: 'audio/mpeg', dataUrl: '' },
    ],
    // (a list is a variable whose value is a list: 📋 inventory)
    globals: [{ name: 'gold', value: 0 }, { name: 'inventory', value: [] }],
    tables: [{ id: 't1', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] }],
  } as unknown as Project;
}

const same = (a: unknown, b: unknown) => String(a ?? '').replace(/\s+/g, '').toLowerCase() === String(b ?? '').replace(/\s+/g, '').toLowerCase();
/** Every block a reading's game logic holds. */
const blocksOf = (r: SayReading): Action[] => r.intents.flatMap((i) => (i.kind === 'logic' ? i.actions : []));
/** Every op a reading makes. */
const opsOf = (r: SayReading): Op[] => r.intents.flatMap((i) => (i.kind === 'edit' ? i.ops : []));
/** A field of an op by a dotted path. */
function at(o: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);
}
/** Whether `got` holds `want` (a NodeRef by its name; text compared loosely). */
function holds(got: unknown, want: unknown): boolean {
  if (want && typeof want === 'object' && !Array.isArray(want)) {
    if (got && typeof got === 'object' && 'name' in (want as object) && Object.keys(want as object).length === 1) return same((got as { name?: unknown }).name, (want as { name: unknown }).name);
    return Object.entries(want as Record<string, unknown>).every(([k, v]) => holds(at(got, k), v));
  }
  if (got && typeof got === 'object' && 'name' in (got as object) && typeof want === 'string') return same((got as { name?: unknown }).name, want);
  return same(got, want);
}

/** Whether a reading makes what a test says it must. */
function makes(r: SayReading, test: WordTest, p: Project): string | null {
  const m = test.make;
  if (m.kind === 'block') {
    const found = blocksOf(r).filter((a) => a.block === m.id);
    if (!found.length) return `no ${m.id} block (made: ${blocksOf(r).map((a) => a.block).join(', ') || 'none'}; ops: ${opsOf(r).map((o) => o.op).join(', ') || 'none'})`;
    const ok = found.some((a) => Object.entries(m.args ?? {}).every(([k, v]) => same(a.args[k], v)));
    return ok ? null : `${m.id} made with ${JSON.stringify(found[0].args)}, wanted ${JSON.stringify(m.args)}`;
  }
  if (m.kind === 'event') {
    const evs = r.intents.flatMap((i) => (i.kind === 'logic' ? [i.event] : []));
    const ok = evs.some((e) => e.type === m.type && (m.param === undefined || same(e.param, m.param)));
    return ok ? null : `no event ${m.type}${m.param ? ` (${m.param})` : ''} (made: ${evs.map((e) => `${e.type}${e.param ? `(${e.param})` : ''}`).join(', ') || 'none'})`;
  }
  if (m.kind === 'behaviour') {
    const ok = opsOf(r).some((o) => o.op === 'behaviour.ensure' && o.id === m.id && Object.entries(m.args ?? m.fields ?? {}).every(([k, v]) => same((o.settings ?? {})[k], v)));
    return ok ? null : `no behaviour ${m.id} (ops: ${JSON.stringify(opsOf(r)).slice(0, 160)})`;
  }
  if (m.kind === 'op') {
    const ok = opsOf(r).some((o) => (!m.id || o.op === m.id) && holds(o, m.fields ?? {}));
    return ok ? null : `no such change (ops: ${JSON.stringify(opsOf(r)).slice(0, 200)})`;
  }
  void p;
  return null;
}

let passed = 0, failed = 0, total = 0;
const failures: string[] = [];
const byPack: Record<string, { ok: number; bad: number }> = {};
const times: number[] = [];

const packs = BUILT_IN_PACKS;
for (const pack of packs) {
  const problems = checkPack(pack);
  if (problems.length) { failed++; failures.push(`✖ ${pack.id}: checkPack\n   ${problems.slice(0, 12).join('\n   ')}${problems.length > 12 ? `\n   … ${problems.length - 12} more` : ''}`); }
  else passed++;
}

const here = { where: 'events' as const, node: 'ship', event: { type: 'step' } };
for (const pack of packs) {
  if (ONLY && pack.id !== ONLY) continue;
  const tally = (byPack[pack.id] ??= { ok: 0, bad: 0 });
  for (const e of pack.entries as WordEntry[]) {
    for (const test of e.tests ?? []) {
      if (test.make.kind === 'command') continue;
      total++;
      const p = bench();
      // (a behaviour taken off the Rock has to be on it first: Say it rightly refuses to take off what isn't there)
      if (e.target.kind === 'op' && e.target.op === 'behaviour.remove') {
        const rock = p.objects.find((o) => o.name === 'Rock')!;
        (rock.behaviours ??= []).push({ id: String(e.target.fields?.id) } as never);
      }
      const t0 = performance.now();
      let why: string | null;
      try {
        // (a behaviour or an editor change is said over the room, where Say it leans to editor changes; blocks and events
        //  in a node's events, where it leans to game logic -- "tie it to the rock with a rope" is either)
        const where = test.make.kind === 'behaviour' || test.make.kind === 'op' ? { ...here, where: 'room' as const } : here;
        const answer = say(test.say, p, packs as VocabPack[], { here: where });
        times.push(performance.now() - t0);
        const best = answer.kind === 'readings' ? answer.readings[0] : answer.kind === 'ask' ? answer.options[0]?.reading : undefined;
        if (!best) why = answer.kind === 'none' ? `nothing caught (didn't catch: ${answer.missed.join(' ')})` : 'no reading';
        else {
          why = makes(best, test, p);
          if (!why) {
            const r = checkOps(p, readingOps(best), { room: 'r1' });
            if (!r.ok) why = `its changes are refused: ${r.problem}`;
          }
          if (!why && test.make.kind === 'block') {
            const a = blocksOf(best).find((x) => x.block === test.make.id)!;
            const s = sayBlock(a, packs as VocabPack[]);
            if (!s || /\{\w+\}/.test(s)) why = `read back as “${s}”`;
          }
        }
      } catch (err) { why = `threw: ${(err as Error).message}`; }
      if (why) { failed++; tally.bad++; failures.push(`✖ ${e.id}: “${test.say}” → ${why}`); }
      else { passed++; tally.ok++; }
    }
  }
}

times.sort((a, b) => a - b);
const q = (f: number) => (times.length ? times[Math.min(times.length - 1, Math.floor(f * times.length))].toFixed(2) : '-');
const entries = packs.reduce((n, p) => n + p.entries.length, 0);
console.log(`📏 ${entries} entries in ${packs.length} packs · a sentence read in ${q(0.5)} ms (median), ${q(0.95)} ms (95%), ${q(1)} ms (slowest) — MEASURED`);
for (const [id, t] of Object.entries(byPack)) console.log(`   ${id}: ${t.ok} of ${t.ok + t.bad} sentences make what they say`);
if (failures.length) {
  console.log((VERBOSE ? failures : failures.slice(0, 40)).join('\n'));
  if (!VERBOSE && failures.length > 40) console.log(`… ${failures.length - 40} more (VERBOSE=1 for all)`);
  console.log(`\n💬 words: ${failed} failed, ${passed} passed (${total} sentences)`);
  process.exit(1);
}
console.log(`💬 words: all ${passed} tests passed (${total} sentences)`);
process.exit(0);
