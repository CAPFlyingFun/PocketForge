// scripts/test-screen-fit.mts
// ------------------------------------------------------------
// 📱 The page made the screen's whole height in an iPhone Home Screen app (autoHide.ts), with Safari's page zoom:
//   npx tsx scripts/test-screen-fit.mts
// Joshua's iPhone 15 Plus, 2026-12-03 (Help's 📱 line): "window 374×759 · page 759 · screen 430×932 · app" -- the page
// zoomed 115% and laid out a status bar short. Until 2.3.28 the window's width had to be the screen's, so nothing
// was stretched.
// ------------------------------------------------------------
import assert from 'node:assert/strict';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}

const g = globalThis as any;
function phone(o: { screen: [number, number]; window: [number, number]; page?: number; app?: boolean }) {
  g.screen = { width: o.screen[0], height: o.screen[1] };
  g.window = g;
  g.innerWidth = o.window[0]; g.innerHeight = o.window[1];
  Object.defineProperty(g, 'navigator', { value: { standalone: o.app !== false }, configurable: true, writable: true });
  g.matchMedia = () => ({ matches: false });
  g.document = { defaultView: g, documentElement: { clientHeight: o.page ?? o.window[1] } };
}
const { fullScreenHeight, zoomedScreen } = await import('../src/autoHide.ts');

test('his phone: zoomed 115% and a status bar short -- the screen in the page’s pixels', () => {
  phone({ screen: [430, 932], window: [374, 759] });
  assert.deepEqual(zoomedScreen(), { zoom: 1.15, across: 430, down: 932 });
  assert.equal(fullScreenHeight(), 811, '932 pt ÷ 1.15, rounded up: 811 css px is 932.6 pt');
});
test('no zoom, a status bar short: 932', () => {
  phone({ screen: [430, 932], window: [430, 873] });
  assert.equal(fullScreenHeight(), 932);
});
test('no zoom, the whole screen: 932 (as it is)', () => {
  phone({ screen: [430, 932], window: [430, 932] });
  assert.equal(fullScreenHeight(), 932);
});
test('held sideways, zoomed 115%: the screen’s short side in the page’s pixels', () => {
  phone({ screen: [430, 932], window: [810, 374] });
  assert.equal(zoomedScreen()?.zoom, 1.15);
  assert.equal(fullScreenHeight(), 374);
});
test('zoomed 85%, short: the screen in the page’s pixels', () => {
  phone({ screen: [430, 932], window: [506, 1027] });
  assert.equal(zoomedScreen()?.zoom, 0.85);
  assert.equal(fullScreenHeight(), Math.ceil(932 / 0.85));
});
test('an iPad’s split view (half the screen’s width) is not a zoom', () => {
  phone({ screen: [1024, 1366], window: [507, 1366] });
  assert.equal(zoomedScreen(), null);
  assert.equal(fullScreenHeight(), null);
});
test('a window a width no zoom gives (a slide-over) is left alone', () => {
  phone({ screen: [1024, 1366], window: [320, 1366] });
  assert.equal(fullScreenHeight(), null);
});
test('far shorter than a status bar (a keyboard up): left alone', () => {
  phone({ screen: [430, 932], window: [430, 560] });
  assert.equal(fullScreenHeight(), null);
});
test('in Safari, not from the Home Screen: left alone', () => {
  phone({ screen: [430, 932], window: [430, 873], app: false });
  assert.equal(fullScreenHeight(), null);
});

console.log(failures.join('\n\n'));
console.log(failures.length ? `${passed} passed, ${failures.length} failed` : `📱 screen fit: all ${passed} tests passed`);
if (failures.length) process.exit(1);
