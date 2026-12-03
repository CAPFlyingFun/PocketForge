// scripts/test-ai-vault.mts
// ------------------------------------------------------------
// 💾 Forge AI's keys SAVED ON THIS DEVICE (src/ai/keys.ts), without a browser:   npx tsx scripts/test-ai-vault.mts
// (Joshua, 2026-12-03: "It doesn’t end after a session… it’s saved locally on device… It shouldn’t clear it".)
//
// A working stand-in for the device's database (IndexedDB) keeps everything written to it; the page is "loaded
// again" by importing the module afresh. Every key here is FAKE, built from pieces.
//   1. A key saved is read back after the page is loaded again -- each provider's, the one saved first kept while
//      the second is pasted (the fault he found: the OpenAI key gone once he left to copy the Claude one).
//   2. What's saved is locked: no text of the key in it, its lock not extractable.
//   3. Forget (one) and Forget keys now take it off the device; only its own database is opened.
//   4. 🔐 THE KEYS SCREEN'S PIN (ai/keyPin.ts): made with its rules, kept as a salted hash, asked for as chosen
//      (Always / After 15 minutes / Never), wrong tries and their waits (kept through a reload), Forgot PIN.
// ------------------------------------------------------------
import assert from 'node:assert/strict';

const OPENAI_KEY = ['sk', 'proj', 'Ab12Cd34Ef56Gh78Ij90Kl12'].join('-');
const CLAUDE_KEY = ['sk', 'ant', 'api03', 'Zy98Xw76Vu54Ts32Rq10Po98'].join('-');

// ---------- a stand-in IndexedDB that keeps what's put in it ----------
const dbs = new Map<string, Map<string, Map<IDBValidKey, unknown>>>();
const opened: string[] = [];
type Req = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void; onblocked?: () => void };
const later = (fn: () => void) => setTimeout(fn, 0);
function request(run: () => unknown): Req {
  const r: Req = {};
  later(() => { try { r.result = run(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } });
  return r;
}
(globalThis as any).indexedDB = {
  open(name: string) {
    opened.push(name);
    const r: Req = {};
    later(() => {
      const fresh = !dbs.has(name);
      if (fresh) dbs.set(name, new Map());
      const stores = dbs.get(name)!;
      r.result = {
        createObjectStore: (n: string) => { stores.set(n, new Map()); },
        transaction: (n: string) => ({ objectStore: () => {
          const st = stores.get(n)!;
          return { get: (k: IDBValidKey) => request(() => st.get(k)), put: (v: unknown, k: IDBValidKey) => request(() => { st.set(k, v); return k; }), delete: (k: IDBValidKey) => request(() => { st.delete(k); }) };
        } }),
        close: () => {},
      };
      if (fresh) r.onupgradeneeded?.();
      r.onsuccess?.();
    });
    return r;
  },
};

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log(`✓ ${name}`); } catch (e) { failures.push(name); console.log(`✖ ${name}\n   ${String((e as Error)?.stack ?? e).split('\n').slice(0, 4).join('\n   ')}`); }
}
let loads = 0;
/** The page loaded again: the keys module afresh, and its saved keys read back. */
async function page() {
  const k = await import(`../src/ai/keys.ts?load=${++loads}`);
  await k.keysLoaded;
  return k as typeof import('../src/ai/keys.ts');
}
const vault = () => dbs.get('pocketforge-keys')?.get('vault');
const textOf = (v: unknown) => { try { return JSON.stringify(v, (_k, x) => (x instanceof ArrayBuffer || ArrayBuffer.isView(x) ? Buffer.from(x as ArrayBuffer).toString('latin1') : x)); } catch { return String(v); } };

await test('a key saved is there after the page is loaded again', async () => {
  const k1 = await page();
  assert.equal(k1.hasKey('openai'), false);
  const r = k1.holdKey('openai', OPENAI_KEY);
  assert.ok(r.ok);
  assert.equal(await (r as { saved: Promise<boolean> }).saved, true);
  assert.equal(k1.keySaved('openai'), true);
  const k2 = await page();
  assert.equal(k2.hasKey('openai'), true, 'read back');
  assert.equal(k2.keySaved('openai'), true);
  assert.equal(k2.keyHint('openai'), `sk-…${OPENAI_KEY.slice(-4)}`);
});

await test('the second key pasted after leaving the app: the first is still saved (the fault he found)', async () => {
  const k3 = await page();
  const r = k3.holdKey('claude', CLAUDE_KEY);
  assert.equal(await (r as { saved: Promise<boolean> }).saved, true);
  const k4 = await page();
  assert.deepEqual(k4.heldProviders(), ['openai', 'claude']);
  assert.equal(k4.keyHint('claude'), `sk-ant-…${CLAUDE_KEY.slice(-4)}`);
});

await test('what is saved is locked: no text of either key in it, its lock not extractable', async () => {
  const v = vault()!;
  const all = textOf([...v.entries()]);
  for (const key of [OPENAI_KEY, CLAUDE_KEY]) for (let i = 0; i + 12 <= key.length; i += 4) assert.ok(!all.includes(key.slice(i, i + 12)), 'no piece of a key');
  const lock = v.get('lock') as CryptoKey;
  assert.equal(lock.extractable, false);
  assert.equal((lock.algorithm as AesKeyAlgorithm).name, 'AES-GCM');
  await assert.rejects(crypto.subtle.exportKey('raw', lock));
});

await test('a key pasted again replaces the one saved', async () => {
  const k = await page();
  const other = OPENAI_KEY.slice(0, -4) + 'Zz99';
  assert.equal(await (k.holdKey('openai', other) as { saved: Promise<boolean> }).saved, true);
  const k2 = await page();
  assert.equal(k2.keyHint('openai'), 'sk-…Zz99');
});

await test('Forget takes one off the device; Forget keys now takes them all', async () => {
  const k = await page();
  await k.forgetKey('openai');
  const k2 = await page();
  assert.deepEqual(k2.heldProviders(), ['claude']);
  await k2.forgetKeys();
  const k3 = await page();
  assert.deepEqual(k3.heldProviders(), []);
  assert.deepEqual([...vault()!.keys()], ['lock'], 'only the lock is left');
});

await test('Forget pressed while it is still being saved: it does not come back', async () => {
  const k = await page();
  const r = k.holdKey('claude', CLAUDE_KEY);
  await k.forgetKey('claude');
  await (r as { saved: Promise<boolean> }).saved;
  const k2 = await page();
  assert.equal(k2.hasKey('claude'), false);
});

// ============================================================
// 🔐 THE KEYS SCREEN'S PIN (src/ai/keyPin.ts)
// ============================================================
let pinLoads = 0;
/** The PIN module afresh (the page loaded again), its record read back. */
async function pinPage() {
  const m = await import(`../src/ai/keyPin.ts?load=${++pinLoads}`);
  await m.pinLoaded;
  return m as typeof import('../src/ai/keyPin.ts');
}
const T0 = Date.UTC(2026, 11, 3, 23, 0, 0);

await test('🔐 no PIN yet: made the first time -- 3 to 12 digits, typed twice, a hint without it', async () => {
  const p = await pinPage();
  assert.equal(p.pinStatus(T0), 'make');
  assert.match((await p.makePin('12', '12', '', 'always') as { problem: string }).problem, /3 to 12 digits/);
  assert.match((await p.makePin('1234567890123', '1234567890123', '', 'always') as { problem: string }).problem, /3 to 12 digits/);
  assert.match((await p.makePin('12a4', '12a4', '', 'always') as { problem: string }).problem, /3 to 12 digits/);
  assert.match((await p.makePin('1234', '1235', '', 'always') as { problem: string }).problem, /don’t match/);
  assert.match((await p.makePin('07231923', '07231923', 'it is 07231923', 'always') as { problem: string }).problem, /can’t have the PIN/);
  assert.equal(p.pinStatus(T0), 'make', 'nothing kept by a refusal');
  assert.deepEqual(await p.makePin('07231923', '07231923', '  My favorite day ', 'always'), { ok: true });
  assert.equal(p.pinStatus(T0), 'ask');
  assert.equal(p.pinHint(), 'My favorite day');
});

await test('🔐 kept as a salted hash: its digits nowhere in what is saved', async () => {
  const pin = vault()!.get('pin') as { salt: Uint8Array; hash: ArrayBuffer; hint: string };
  assert.ok(pin && pin.salt.length === 16 && pin.hash.byteLength === 32);
  assert.ok(!textOf(pin).includes('07231923') && !textOf(pin).includes('0723'), 'no digits of it');
});

await test('🔐 the page loaded again: asked for; a wrong PIN says the tries left; the right one opens it', async () => {
  const p = await pinPage();
  assert.equal(p.pinStatus(T0), 'ask');
  assert.equal(p.pinHint(), 'My favorite day', '🫆 the hint read back');
  const w = await p.tryPin('0000', T0);
  assert.equal(w.ok, false);
  assert.match((w as { problem: string }).problem, /Wrong PIN · 4 tries left/);
  assert.deepEqual(await p.tryPin('07231923', T0), { ok: true });
  assert.equal(p.pinTriesLeft(), 5, 'the wrong tries start afresh');
});

await test('🔐 when it is asked: Always (on close) · After 15 minutes · Never', async () => {
  const p = await pinPage();
  assert.equal(p.pinAsk(), 'always');
  p.pinScreenClosed(T0);
  assert.equal(p.pinStatus(T0 + 1000), 'ask', 'always: asked again as soon as it is opened again');
  assert.equal(await p.setPinAsk('after15'), true);
  assert.equal(p.pinStatus(T0 + 14 * 60e3), 'open', 'within 15 minutes of closing');
  assert.equal(p.pinStatus(T0 + 16 * 60e3), 'ask', 'after 15 minutes');
  const fresh = await pinPage();
  assert.equal(fresh.pinAsk(), 'after15', 'kept');
  assert.equal(fresh.pinStatus(T0 + 60e3), 'ask', 'PocketForge opened afresh: asked');
  assert.equal(await fresh.setPinAsk('never'), true);
  assert.equal(fresh.pinStatus(T0), 'open');
  assert.equal((await pinPage()).pinStatus(T0), 'open', 'never: not asked after a reload either');
  assert.equal(await fresh.setPinAsk('always'), true);
});

await test('🔐 five wrong tries: a wait (kept through a reload), then the right PIN opens it', async () => {
  const p = await pinPage();
  for (let i = 0; i < 4; i++) assert.equal((await p.tryPin('1111', T0)).ok, false);
  const fifth = await p.tryPin('1111', T0) as { problem: string; wait?: number };
  assert.equal(fifth.wait, 30);
  assert.match(fifth.problem, /wait 30 s/);
  const again = await pinPage();
  assert.equal(again.pinWait(T0 + 1000), 29, 'kept through a reload');
  const early = await again.tryPin('07231923', T0 + 5000) as { problem: string };
  assert.match(early.problem, /Too many wrong tries: wait 25 s/, 'even the right one waits');
  const sixth = await again.tryPin('2222', T0 + 31_000) as { wait?: number };
  assert.equal(sixth.wait, 60, 'a longer wait each time');
  assert.deepEqual(await again.tryPin('07231923', T0 + 92_000), { ok: true });
  assert.equal(again.pinWait(T0 + 92_000), 0);
  assert.equal(again.waitWords(90), '1 min 30 s');
});

await test('🔐 Forgot PIN (after the warning): both saved keys and the PIN erased; a new PIN is made', async () => {
  const keys = await import('../src/ai/keys.ts');
  await keys.keysLoaded;
  assert.equal(await (keys.holdKey('openai', OPENAI_KEY) as { saved: Promise<boolean> }).saved, true);
  assert.equal(await (keys.holdKey('claude', CLAUDE_KEY) as { saved: Promise<boolean> }).saved, true);
  const p = await pinPage();
  await p.forgotPin();
  assert.deepEqual(keys.heldProviders(), []);
  assert.deepEqual([...vault()!.keys()], ['lock'], 'no key and no PIN left on the device');
  assert.equal(p.pinStatus(T0), 'make');
  assert.equal((await pinPage()).pinStatus(T0), 'make');
  assert.deepEqual((await page()).heldProviders(), []);
});

await test('only its own database is ever opened', () => {
  assert.ok(opened.length > 0 && opened.every((n) => n === 'pocketforge-keys'));
});

console.log(failures.length ? `\n💾 ai vault: ${passed} passed, ${failures.length} failed` : `\n💾 ai vault: all ${passed} tests passed`);
if (failures.length) process.exit(1);
