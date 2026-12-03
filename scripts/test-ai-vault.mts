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

await test('only its own database is ever opened', () => {
  assert.ok(opened.length > 0 && opened.every((n) => n === 'pocketforge-keys'));
});

console.log(failures.length ? `\n💾 ai vault: ${passed} passed, ${failures.length} failed` : `\n💾 ai vault: all ${passed} tests passed`);
if (failures.length) process.exit(1);
