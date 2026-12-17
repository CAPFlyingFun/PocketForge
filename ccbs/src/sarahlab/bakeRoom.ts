/**
 * THE BAKE ROOM (`?bakeroom`; Joshua, 2026-12-02: "Add a test bake room, you do your work and I open the ?=bakeroom… and
 * then can view it a lot faster, share issues, and speed up the process a lot faster. Could even comment issues in the
 * file I share back with you… maybe the export could take a snapshot, comment and place in a ZIP?"; "Yeah, go ahead and
 * set it up").
 *
 * The lead's room batches run on a build machine with no graphics card: a frame of her is 9 to 14 seconds there
 * (CLAUDE.md "Verification"), on his phone or laptop a fraction of one. So the same checks the lead runs through the
 * probe's hooks (`__sarahLabCloth`, which the room hands this page too) are run here, on his device, by a button each:
 *
 *   PERFORMANCE    how fast the room draws her on his device, standing and walking, and what each of the ways to draw
 *                  her lighter would buy there (perfCheck.ts: the screen at 1x, her shapes locked in, DETAIL at 50 and
 *                  25%, her hair off, her hidden) -- and the screen at 3x, what it would cost -- each switched on for a
 *                  few seconds and put back
 *   SKIRTS         a list of CASES (bakeCases.ts: an outfit, her belly, a pose, a hook or two, the pictures to take), run
 *                  one after another, each read as the lead's room batches read it (Joshua, 2026-12-03: "set up a
 *                  script in your DEV room that will automatically run each one after the other so I can view and
 *                  render myself"); RUN ALL runs every check here in turn, as a batch
 *
 * and, PARKED with the 9K and 20K game skins (Joshua, 2026-12-02: "I rather just one… Still sharing as it did work… but
 * will hold off"):
 *
 *   GAME FILES     the game skin worn, EXPORT DRESSED, every file read back against the room, the files drawn beside her
 *   WALK + SWING   her walk, the files following her live with their cloth swinging as a game's spring bones swing it
 *   POSES          each pose clip in the body's file played as a game plays it, against her in the same pose
 *   OPENING        her clothes taken off, exported again, her opening's shapes read back (put back on after)
 *
 * Each takes its own pictures; SNAPSHOT takes one of whatever he is looking at. He taps a picture to pin a note on it.
 * SAVE REPORT hands back one zip (bakeReport.ts): what was run on what device, what each check read and how long each
 * step took (the phone's own numbers, which the lead's notes have as NOT MEASURED), and each picture with his pins.
 *
 * Plain DOM over the room, nothing of the room's own code but its hooks; on the site at `?bakeroom`, and in the work
 * preview (the site's /work/, built from claude-work) at `work/?bakeroom`.
 */
import type { BuildInfo } from '../ui/buildInfo';
import { clock, dataUrlBytes, packBakeReport, type BakeCheck, type BakePin, type BakeShot, type BakeStep } from './bakeReport';
import { parseGlb } from './gameSkin/dressedFile';
import { SPACE_OUTFITS } from './spaceOutfits';
import { ACCENT_CASES, BREEZY_CASES, SKIRT_CASES, pointsOf, skirtThroughTee, type BakeCase } from './bakeCases';
import { checkForUpdate, pageEntry } from '../pwa/onDevice';
import { gainOf, perfVerdict, readFrames, screenCap, type FrameTimes, type PerfReading, type PerfTry } from './perfCheck';

type Hook = (...args: unknown[]) => unknown;
type GameSize = '8k' | '20k';

/** A picture as he has it: its JPEG as taken, his pins and note (kept as typed). */
/** A pin as he edits it (BakePin, writable). */
type Pin = { -readonly [K in keyof BakePin]: BakePin[K] };
interface Shot { label: string; at: string; url: string; width: number; height: number; pins: Pin[]; note: string; view: Record<string, unknown> }

/** What the last EXPORT DRESSED handed back (base64 files, as the hooks take them). */
interface Exported { name: string; said: string; files: Record<string, string> }

class Stopped extends Error { constructor() { super('stopped'); } }

/** GAME TUNING: as the bake room opens, a newer one is opened in its place at most once in this many ms (`checkUpdate`). */
export const BAKE_UPDATE = Object.freeze({ again: 60_000 });

/** GAME TUNING: where the camera stands for a check's pictures (the lead's own batches' views: yaw, pitch, cm, m). */
const VIEWS = Object.freeze({
  filesFront: [0.3, 0.05, 380, 0.45, -0.05],
  filesBack: [0.3 + Math.PI, 0.05, 380, 0.45, -0.05],
  walkSide: [1.2, 0.05, 300, 0.45, -0.25],
  walkBack: [2.7, 0.05, 300, 0.45, -0.25],
  pose: [0.35, 0.08, 380, 0.45, -0.05],
} as const);

/** The room's own poses, by the button that puts each on (the rest of the clips are the library's). */
const ROOM_POSES = new Set(['stand', 'tpose', 'sit', 'apart', 'squat', 'recline']);

/** A try of the PERFORMANCE check: offered here (true) or why not, switched on (what it said) and off again. */
interface PerfSwitch {
  readonly id: string;
  readonly label: string;
  offered(info: Record<string, unknown>): true | string;
  on(): Promise<string | undefined>;
  off(): Promise<void>;
}

export function mountBakeRoom(opts: {
  host: HTMLElement; build: BuildInfo; preview: boolean;
  /** The page's frame times (main.ts), and the screen's sharpness: what the PERFORMANCE check reads and turns. */
  frames?: FrameTimes | null;
  sharpness?: { get(): number; set(ratio: number): void };
}): void {
  const started = new Date().toISOString();
  const errors: string[] = [];
  const noteError = (s: string) => { if (errors.length < 60) errors.push(`${new Date().toISOString()} ${s}`.slice(0, 600)); };
  addEventListener('error', (e) => noteError(`error: ${(e as ErrorEvent).message}`));
  addEventListener('unhandledrejection', (e) => noteError(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

  // ---- the room's hooks ----------------------------------------------------------------------------------------
  const hooks = (): Record<string, Hook> | null => ((globalThis as unknown as Record<string, unknown>).__sarahLabCloth as Record<string, Hook> | undefined) ?? null;
  const call = async <T = unknown>(name: string, ...args: unknown[]): Promise<T> => {
    const h = hooks();
    if (!h || typeof h[name] !== 'function') throw new Error(`the room has no ${name} yet`);
    return (await h[name](...args)) as T;
  };
  const press = (action: string): boolean => { const e = document.querySelector<HTMLElement>(`[data-action="${action}"]`); if (!e) return false; e.click(); return true; };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const statusLine = () => document.querySelector<HTMLElement>('[data-field="sarahlab-status"]');
  const roomCanvas = () => document.querySelector<HTMLCanvasElement>('#app canvas');

  // ---- what he has ---------------------------------------------------------------------------------------------
  const shots: Shot[] = [];
  const checks: BakeCheck[] = [];
  let exported: Exported | null = null;
  let size: GameSize = '8k';
  let running: string | null = null;
  let stopAsked = false;
  let overall = '';
  let withFiles = false;
  /** The last PERFORMANCE check's verdict and tries, as shown in the panel. */
  let perfShown: { verdict: string[]; tries: PerfTry[] } | null = null;

  // ---- the panel -----------------------------------------------------------------------------------------------
  const css = document.createElement('style');
  css.textContent = `
    .bake-pill{position:fixed;left:8px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:2147483000;min-height:40px;padding:0 14px;border-radius:20px;border:1px solid #ffffff40;background:#c0392bE6;color:#fff;font:600 13px system-ui,sans-serif;letter-spacing:.04em}
    .bake-panel{position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 56px);max-height:58vh;overflow:auto;-webkit-overflow-scrolling:touch;z-index:2147483000;background:#14161aF0;color:#eee;font:13px/1.35 system-ui,sans-serif;border:1px solid #ffffff30;border-radius:12px;padding:10px;max-width:560px}
    .bake-panel h3{margin:10px 0 6px;font-size:12px;letter-spacing:.08em;color:#9fb3c8}
    .bake-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .bake-panel button{min-height:40px;padding:0 12px;border-radius:8px;border:1px solid #ffffff40;background:#2a2f37;color:#fff;font:600 12px system-ui,sans-serif}
    .bake-panel button.on{background:#2f6db5}
    .bake-panel button:disabled{opacity:.4}
    .bake-status{margin:6px 0;color:#ffd479;white-space:pre-wrap}
    .bake-shot{margin:10px 0;padding:8px;border:1px solid #ffffff20;border-radius:8px}
    .bake-pic{position:relative;touch-action:manipulation}
    .bake-pic img{width:100%;display:block;border-radius:4px}
    .bake-pin{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:13px;background:#e74c3c;border:2px solid #fff;color:#fff;font:700 12px/22px system-ui;text-align:center;pointer-events:none}
    .bake-panel input[type=text],.bake-panel textarea{width:100%;box-sizing:border-box;background:#0d0f12;color:#eee;border:1px solid #ffffff30;border-radius:6px;padding:8px;font:14px system-ui}
    .bake-pinrow{display:flex;gap:6px;align-items:center;margin-top:6px}
    .bake-pinrow b{min-width:22px;color:#e74c3c}
    .bake-small{color:#9aa;font-size:11px}
    .bake-snap{position:fixed;left:8px;top:calc(env(safe-area-inset-top,0px) + 56px);z-index:2147483000;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid #ffffff60;background:#14161aE6;color:#fff;font:600 14px system-ui,sans-serif}
    .bake-snap:disabled{opacity:.4}
    .bake-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
  `;
  document.head.appendChild(css);
  const pill = document.createElement('button');
  pill.className = 'bake-pill'; pill.textContent = 'BAKE ROOM ▾'; pill.dataset.action = 'bake:toggle';
  const panel = document.createElement('div');
  panel.className = 'bake-panel'; panel.dataset.role = 'bake-room';
  // MINIMIZED (Joshua, 2026-12-02: "the tab window wasn't minimize to adjust it… Would be nice to have a minimize option"):
  // the panel folds away so the room can be turned and zoomed, a SNAPSHOT button floats under the pill, and the pill
  // carries a running check's clock
  const snapFloat = document.createElement('button');
  snapFloat.className = 'bake-snap'; snapFloat.textContent = '📷 SNAPSHOT'; snapFloat.dataset.action = 'bake:snap-float'; snapFloat.style.display = 'none';
  opts.host.append(pill, panel, snapFloat);
  let minimized = false;
  let pillNote = '';
  const renderPill = () => { pill.textContent = minimized ? `BAKE ROOM ▸${pillNote ? ` · ${pillNote}` : ''}` : 'BAKE ROOM ▾'; };
  const setMinimized = (m: boolean) => {
    minimized = m;
    panel.style.display = m ? 'none' : '';
    snapFloat.style.display = m ? '' : 'none';
    if (!m && running === null) pillNote = '';
    renderPill();
  };
  pill.addEventListener('click', () => setMinimized(!minimized));

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    const { dataset, ...rest } = props;
    Object.assign(e, rest);
    if (dataset) Object.assign(e.dataset, dataset);
    e.append(...kids);
    return e;
  };
  const button = (label: string, action: string, onClick: () => void, on = false) => { const b = el('button', { textContent: label, dataset: { action: `bake:${action}` } }); if (on) b.classList.add('on'); b.addEventListener('click', onClick); return b; };

  const status = el('div', { className: 'bake-status', dataset: { field: 'bake-status' } }, 'Waiting for the room…');
  const say = (s: string) => { status.textContent = s; };
  const checkBox = el('div');
  const perfBox = el('div', { dataset: { field: 'bake-performance' } });
  const liveBox = el('div', { className: 'bake-row' });
  const shotBox = el('div');
  const saveBox = el('div');

  const header = el('div', { className: 'bake-head' },
    el('div', {}, el('b', { textContent: 'BAKE ROOM' }), el('span', { className: 'bake-small', textContent: ` · v${opts.build.version} · ${opts.build.commit}${opts.preview ? ' · WORK PREVIEW' : ''}` })),
    button('MINIMIZE ▴', 'minimize', () => setMinimized(true)));
  // CHECK FOR UPDATE (Joshua, 2026-12-03, of an hour-old bake room his browser kept: "It should update the PWA when there
  // is a change or can you add a check updates for the Bake Room?"): the server's page asked for afresh, past every copy
  // (a never-asked address, `no-store`), its bundle set beside this page's own (`pageEntry`); another is another build,
  // and this page is opened again at a never-asked address, so no kept copy can answer it. Asked by itself as the bake
  // room opens (`BAKE_UPDATE`), and by the button.
  const updateRow = el('div', { className: 'bake-row' });
  let lossSaid = false;
  const ownEntry = (() => { for (const sc of Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'))) { const e = pageEntry(sc.outerHTML); if (e) return e; } return null; })();
  async function checkUpdate(auto: boolean): Promise<void> {
    if (running) { if (!auto) say('a check is running: look for an update once it is done'); return; }
    if (!auto) say('asking for the newest bake room…');
    const fresh = () => `${location.pathname}?bakeroom&v=${Date.now().toString(36)}`;
    const answer = await checkForUpdate({ entry: ownEntry, online: navigator.onLine !== false, fetchPage: async () => {
      const r = await fetch(`${location.pathname}?bakeroom&check=${Date.now().toString(36)}`, { cache: 'no-store' });
      return r.ok ? r.text() : null;
    } });
    if (answer === 'newer') {
      if (auto && !mayReloadNow()) return;
      if (shots.length && !lossSaid) { lossSaid = true; say('A newer bake room is out. SAVE REPORT first if you want these pictures, then tap CHECK FOR UPDATE again.'); return; }
      say('A newer bake room is out: opening it…');
      location.replace(fresh());
      return;
    }
    if (!auto) say(answer === 'current' ? `This is the newest bake room (v${opts.build.version} · ${opts.build.commit}).` : answer === 'offline' ? 'Could not ask: no connection just now. Try again in a moment.' : 'Not a published page: there is nothing to check here.');
  }
  /** Opened again by itself at most once in `BAKE_UPDATE.again` ms (a server that answered two ways in a row must not keep it reloading). */
  function mayReloadNow(): boolean {
    try {
      const last = Number(sessionStorage.getItem('ccbs-bake-update') ?? 0), now = Date.now();
      if (now - last < BAKE_UPDATE.again) return false;
      sessionStorage.setItem('ccbs-bake-update', String(now));
    } catch { /* no storage: once, as far as this page knows */ }
    return true;
  }
  updateRow.append(button('CHECK FOR UPDATE', 'update', () => void checkUpdate(false).catch((e) => say(`could not check: ${String(e)}`))));
  snapFloat.addEventListener('click', () => {
    if (running !== null) return;
    snapFloat.disabled = true;
    void snap(`Snapshot ${shots.length + 1}`)
      .then(() => { snapFloat.textContent = `📷 TAKEN (${shots.length})`; })
      .catch((e) => { snapFloat.textContent = '📷 FAILED'; say(String(e)); })
      .finally(() => setTimeout(() => { snapFloat.textContent = '📷 SNAPSHOT'; snapFloat.disabled = running !== null; }, 1200));
  });
  panel.append(header, updateRow, status,
    el('h3', { textContent: 'CHECKS' }), checkBox, perfBox,
    el('h3', { textContent: 'VIEW' }), liveBox,
    el('h3', { textContent: 'PICTURES · tap one to pin a note' }), shotBox,
    el('h3', { textContent: 'REPORT' }), saveBox);

  // ---- checks --------------------------------------------------------------------------------------------------
  const checkpoint = () => { if (stopAsked) throw new Stopped(); };
  interface Run { step: <T>(what: string, fn: () => Promise<T> | T) => Promise<T>; readings: Record<string, unknown> }
  async function runCheck(name: string, body: (r: Run) => Promise<void>): Promise<void> {
    if (running) return;
    running = name; stopAsked = false; renderChecks(); snapFloat.disabled = true;
    const t0 = performance.now(), steps: BakeStep[] = [], readings: Record<string, unknown> = {}, at = new Date().toISOString();
    let error: string | undefined, stopped = false;
    // A CLOCK while it runs (Joshua, 2026-12-02: "Is there a timer when I start or just wait"): the check's time so far and
    // the step it is on, each second, in the panel and on the pill when the panel is minimized
    let stepNow = 'starting';
    const showRun = () => { const t = clock(performance.now() - t0); say(`${name} · ${t} · ${stepNow}…`); pillNote = `${name} ${t}`; renderPill(); };
    showRun();
    const tick = setInterval(showRun, 1000);
    const step = async <T,>(what: string, fn: () => Promise<T> | T): Promise<T> => {
      checkpoint(); stepNow = what; showRun();
      const t = performance.now(), out = await fn();
      steps.push({ what, ms: Math.round(performance.now() - t) });
      return out;
    };
    try { await body({ step, readings }); }
    catch (e) { if (e instanceof Stopped) stopped = true; else error = e instanceof Error ? e.message : String(e); }
    finally { clearInterval(tick); }
    const ms = Math.round(performance.now() - t0);
    checks.push({ name, started: at, ms, steps, readings, ...(error ? { error } : {}), ...(stopped ? { stopped } : {}) });
    say(`${name}: ${error ? `went wrong (${error})` : stopped ? 'stopped' : 'done'} in ${clock(ms)}`);
    pillNote = `${name} ${error ? '✗' : stopped ? 'stopped' : '✓'} ${clock(ms)}`;
    running = null; renderChecks(); renderLive(); renderPill(); snapFloat.disabled = false;
  }

  /** The view a picture is taken in: the lead's views, as far back as a tall screen needs to show as much across. */
  async function aim(view: readonly number[]): Promise<void> {
    const c = roomCanvas(), st = await stage(), aspect = c && c.height ? (c.width * st.w) / (c.height * st.h) : 1;
    const [yaw, pitch, cm, dx, dy] = view;
    await call('aim', yaw, pitch, cm / Math.min(1, aspect), dx, dy, 0);
    await call('frames', 3);
  }
  /** The part of the canvas the room's stage shows her in (shares of it): all of it from a room without the hook. */
  async function stage(): Promise<{ x: number; y: number; w: number; h: number }> {
    const h = hooks();
    const st = h && typeof h.stageShare === 'function' ? await call<{ x: number; y: number; w: number; h: number }>('stageShare') : null;
    return st && st.w > 0 && st.h > 0 ? st : { x: 0, y: 0, w: 1, h: 1 };
  }
  /**
   * A picture of what he sees of her: the room's STAGE, at most 1024 on its longer side. A square from the canvas's middle
   * was too low on a phone held upright, where the room draws her above its controls (Joshua, 2026-12-02: "the camera was
   * too low").
   */
  async function snap(label: string): Promise<void> {
    const c = roomCanvas(), st = await stage();
    const sw = (c?.width ?? 1024) * st.w, sh = (c?.height ?? 1024) * st.h, k = Math.min(1, 1024 / Math.max(1, sw, sh));
    const width = Math.max(1, Math.round(sw * k)), height = Math.max(1, Math.round(sh * k));
    const url = await call<string | null>('picture', width, undefined, 0.9, true);
    if (!url) { noteError(`no picture for ${label}`); return; }
    const sl = statusLine();
    shots.push({ label, at: new Date().toISOString(), url, width, height, pins: [], note: '', view: { status: sl?.textContent?.trim().slice(0, 200) ?? null, model: sl?.dataset.model ?? null, skin: sl?.dataset.skin ?? null, gameBody: sl?.dataset.gameBody ?? null, belly: await call('bump').catch(() => null) } });
    renderShots();
  }
  const fileOf = (ex: Exported, end: RegExp): string | null => { const k = Object.keys(ex.files).find((n) => end.test(n)); return k ? ex.files[k] : null; };
  const glbsOf = (ex: Exported) => Object.entries(ex.files).filter(([k]) => k.endsWith('.glb')).map(([, v]) => v);
  const kb = (ex: Exported) => Object.fromEntries(Object.entries(ex.files).map(([k, v]) => [k, Math.round((v.length * 0.75) / 1024)]));
  async function waitDressed(r: Run): Promise<void> {
    await r.step('what she wears drawn on the game skin', async () => {
      for (let k = 0; k < 900; k++) { checkpoint(); const d = await call<{ drawn: boolean }>('gameSkinDress'); if (d?.drawn) { r.readings.dress = d; return; } await wait(1000); }
      throw new Error('not drawn in 15 minutes');
    });
  }
  async function exportNow(r: Run, what: string): Promise<Exported> {
    await call('hold', true); await call('frames', 2);
    const ex = await r.step(what, () => call<Exported | null>('gameSkinExport'));
    if (!ex) throw new Error('EXPORT DRESSED handed back nothing (is a game skin worn?)');
    return ex;
  }
  async function showFiles(live: boolean): Promise<void> {
    if (!exported) return;
    await call('gameFilesShow', glbsOf(exported), 0.9, true, false);
    await call('gameFilesLive', live);
  }

  const gameFiles = () => runCheck(`Game files (${size === '8k' ? '9K' : '20K'})`, async (r) => {
    await call('gameFilesLive', false); await call('gameFilesShow', null);
    r.readings.wore = await r.step(`the ${size === '8k' ? '9K' : '20K'} game skin worn`, () => call('gameSkin', size));
    await waitDressed(r);
    try {
      const ex = await exportNow(r, 'EXPORT DRESSED');
      exported = ex; r.readings.said = ex.said; r.readings.fileKB = kb(ex);
      const skin = fileOf(ex, /-(8k|20k)\.glb$/);
      if (!skin) throw new Error('no game skin in the export');
      r.readings.cloth = await r.step('the files read back against the room', () => call('gameClothCheck', skin, true));
      r.readings.shoes = await r.step('her shoes read back', () => call('gameShoesCheck', skin));
      r.readings.shown = await r.step('the files drawn beside her', () => call('gameFilesShow', glbsOf(ex), 0.9, true, false));
      await aim(VIEWS.filesFront); await snap('Files beside her · front');
      await aim(VIEWS.filesBack); await snap('Files beside her · back');
    } finally { await call('hold', false); }
    await call('gameFilesLive', true);
  });

  const walkSwing = () => runCheck('Walk + swing', async (r) => {
    if (!exported) throw new Error('run GAME FILES first');
    await showFiles(true);
    await r.step('her walk', () => { press('sarahlab:walk'); return wait(1500); });
    r.readings.fps = await r.step('frames a second, walking with the files', () => framesPerSecond(3000));
    for (let k = 0; k < 3; k++) { checkpoint(); await wait(700); await aim(VIEWS.walkSide); await snap(`Walking ${k + 1} · side`); }
    for (let k = 0; k < 2; k++) { checkpoint(); await wait(700); await aim(VIEWS.walkBack); await snap(`Walking ${k + 1} · back`); }
    press('sarahlab:stand');
  });

  const poses = () => runCheck('Poses', async (r) => {
    if (!exported) throw new Error('run GAME FILES first');
    const skin = fileOf(exported, /-(8k|20k)\.glb$/)!;
    const clips = ((parseGlb(base64Bytes(skin)).json.animations ?? []) as { name?: string }[]).map((a) => a.name ?? '').filter((n) => n.startsWith('pose:') && !n.includes('@'));
    r.readings.clips = clips.length;
    await call('gameFilesLive', false); await call('gameFilesShow', null);
    const read: Record<string, unknown> = {};
    r.readings.poses = read;
    try {
      for (const clip of clips) {
        const id = clip.slice(5);
        await r.step(`${id} put on`, async () => { if (ROOM_POSES.has(id)) press(`sarahlab:${id}`); else await call('library', id); await wait(ROOM_POSES.has(id) && id !== 'stand' ? 2500 : 1500); });
        await call('hold', true); await call('frames', 2);
        const got = await r.step(`${id} played from the file`, () => call<Record<string, unknown> | null>('gamePoseCheck', skin, clip));
        read[clip] = got ? { offMm: got.offMm, over5: got.over5, of: got.of, liftedMm: got.liftedMm, worst: (got.worst as unknown[] | undefined)?.slice(0, 3) } : null;
        await call('gameFilesShow', glbsOf(exported), 0.9, false, false, clip);
        await aim(VIEWS.pose); await snap(`Pose · ${id}`);
        await call('gameFilesShow', null); await call('hold', false);
      }
    } finally {
      await call('hold', false);
      press('sarahlab:stand'); await wait(1200);
      await showFiles(true);
    }
  });

  const opening = () => runCheck('Opening (bare)', async (r) => {
    const was = await call<string>('wearOutfitNamed', '\u0000');
    r.readings.wasWearing = was;
    await call('gameFilesLive', false); await call('gameFilesShow', null);
    try {
      await r.step('her clothes off', async () => { await call('wearOutfitNamed', 'none'); await wait(4000); });
      await waitDressed(r);
      const ex = await exportNow(r, 'EXPORT DRESSED, bare');
      r.readings.said = ex.said;
      const op = fileOf(ex, /-opening\.glb$/);
      if (!op) { r.readings.opening = 'no opening file (the male body has none)'; return; }
      const keys: Record<string, unknown> = {};
      r.readings.opening = keys;
      for (const key of [12, 25, 50, 100]) keys[`${key}%`] = await r.step(`opening ${key}% read back`, () => call('gameOpeningCheck', op, key));
    } finally {
      await call('hold', false);
      if (was && was !== 'none') { await call('wearOutfitNamed', was); say(`putting ${was} back on…`); }
    }
  });

  // ---- CASES (bakeCases.ts) ---------------------------------------------------------------------------------------
  /** The outfit she has on now, by name (`wearOutfitNamed` of no outfit puts nothing on and says what she wears). */
  const wearing = () => call<string>('wearOutfitNamed', '\u0000');
  /** Her clothes put on and let hang, the clock running: her outfit's name worn, a cloth tee tailored, a skirt cut. */
  async function waitDressed2(name: string | null): Promise<void> {
    for (let k = 0; k < 600; k++) { checkpoint(); if (name === null || (await wearing()) === name) break; await wait(250); }
    for (let k = 0; k < 600; k++) {
      checkpoint();
      const g = await call<{ tailoring: boolean; tailorKey: string; committed: string } | null>('garmentWorn');
      if (!g || (!g.tailoring && g.tailorKey === g.committed)) break;
      await wait(250);
    }
    await settle(2500);
  }
  /** The room's ARMS slider set (degrees: 0 straight down, 90 straight out), as a hand moves it. */
  function armsTo(deg: number): void {
    const label = document.querySelector('[data-field="sarahlab-arms"]'), input = (label?.querySelector('input') ?? label?.nextElementSibling) as HTMLInputElement | null;
    if (!input) return;
    input.value = String(deg); input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** Her skin's folds repaired (`crease`), so a picture is of her as she is drawn at rest. */
  async function creaseLaid(): Promise<void> {
    for (let k = 0; k < 60; k++) { checkpoint(); const c = await call<{ pending: boolean }>('crease'); if (!c?.pending) break; await wait(250); }
    await wait(300);
  }
  async function readCase(c: BakeCase, into: Record<string, unknown>): Promise<void> {
    const want = c.read ?? [];
    if (want.includes('skirt')) {
      const s = await call<Record<string, any> | null>('skirt'), t = await call<Record<string, any> | null>('skirtTop');
      into.skirt = s ? { hemCm: s.hem, ringCm: s.ring, lineFound: s.lineFound, teeRides: s.teeRides, teeFloorsRaised: s.teeFloorsRaised, skirtHiddenUnderTee: s.skirtUnderTee, jumps: s.stats?.jumps, skinPut: s.stats?.skinPut, skinPutMostMm: s.stats ? +(s.stats.skinPutMost * 1000).toFixed(1) : null } : null;
      into.top = t ? { latched: t.latched, wave: t.wave, sideBendCm: t.sideBendCm, ringYcm: t.ringYcm } : null;
    }
    if (want.includes('teeOverSkirt')) {
      const sp = await call<{ columns: number; rows: number; data: string } | null>('skirtPoints'), tp = await call<{ count: number; liftM: number; data: string } | null>('teePoints');
      into.throughTee = sp && tp ? skirtThroughTee(pointsOf(sp.data), sp.columns, sp.rows, pointsOf(tp.data), tp.liftM) : 'no skirt or no cloth tee';
    }
  }
  async function shoot(c: BakeCase, also = ''): Promise<void> {
    await creaseLaid();
    for (const [label, view] of c.views) { checkpoint(); await aim(view); await snap(`${c.label}${also} · ${label}`); }
  }
  async function runCase(r: Run, c: BakeCase, read: Record<string, unknown>): Promise<void> {
    const got: Record<string, unknown> = {};
    read[c.id] = got;
    await call('hold', false);
    if (c.outfit) await r.step(`${c.id}: dressed`, async () => { if ((await wearing()) !== c.outfit) await call('wearOutfitNamed', c.outfit); await waitDressed2(c.outfit!); });
    if (c.belly !== undefined) await r.step(`${c.id}: belly ${c.belly}%`, async () => { if ((await call<number>('bump')) !== c.belly) { await call('bump', c.belly); await settle(1500); await waitDressed2(null); } });
    for (const [name, ...args] of c.set ?? []) got[`set ${name}`] = await call(name, ...args);
    const pose = c.pose ?? 'stand';
    await r.step(`${c.id}: posed, the clock held`, async () => {
      // (her cloth laid on her afresh, as any change of pose lays it, with what `set` turned: T-POSE, then STAND)
      await call('hold', true); press('sarahlab:tpose'); await call('animate', 1, 1 / 30);
      press('sarahlab:stand'); await call('animate', 1.5, 1 / 30);
      if (pose === 'sit') { press('sarahlab:sit'); await call('animate', 4, 1 / 30); }
      else if (pose === 'tpose') { press('sarahlab:tpose'); await call('animate', 2.5, 1 / 30); }
      else if (pose === 'armsDown') { armsTo(0); await call('animate', 2.5, 1 / 30); }
      else if (pose === 'stand') await call('animate', 2.5, 1 / 30);
    });
    if (typeof pose === 'object') {
      press('sarahlab:walk');
      let t = 0;
      for (const m of pose.walk) {
        await r.step(`${c.id}: ${m} s into her walk`, () => call('animate', m - t, 1 / 30)); t = m;
        const at: Record<string, unknown> = {}; got[`walk ${m}s`] = at;
        await readCase(c, at); await shoot(c, ` · ${m} s`);
      }
    } else { await readCase(c, got); await r.step(`${c.id}: pictures`, () => shoot(c)); }
    press('sarahlab:stand'); await call('animate', 1, 1 / 30); await call('hold', false);
  }
  /** A list of cases, one after another; her outfit, belly and the hooks they move put back after. */
  const casesCheck = (name: string, cases: readonly BakeCase[]) => runCheck(name, async (r) => {
    const was = { outfit: await wearing(), belly: await call<number>('bump') };
    r.readings.was = was;
    const read: Record<string, unknown> = {};
    r.readings.cases = read;
    try { for (const c of cases) await runCase(r, c, read); }
    finally {
      await call('hold', false);
      if (cases === SKIRT_CASES) for (const [name, ...args] of [['teeOverSkirt', true], ['skirtTop', true]] as const) { try { await call(name, ...args); } catch (e) { noteError(`${name}: ${String(e)}`); } }
      press('sarahlab:stand');
      if ((await call<number>('bump')) !== was.belly) await call('bump', was.belly);
      // (a case that painted her itself -- Breezy's -- is undone by her outfit put on afresh)
      if (was.outfit && ((await wearing()) !== was.outfit || cases.some((c) => c.set?.some(([n]) => n === 'paintWear')))) await call('wearOutfitNamed', was.outfit);
    }
  });
  const skirtsCheck = () => casesCheck('Skirts', SKIRT_CASES);
  const breezyCheck = () => casesCheck('Breezy', BREEZY_CASES);
  const accentsCheck = () => casesCheck('Accents', ACCENT_CASES);
  // One suit per report keeps the review small enough to share from a phone.
  async function wornSpaceCheck(): Promise<void> {
    const outfit = await wearing();
    if (!SPACE_OUTFITS.some(o => o.name === outfit)) { say('Put on a space outfit in the room first, then press CHECK WORN SPACE OUTFIT.'); return; }
    // GAME TUNING: requested belly checkpoints and full-body camera framing, metres for the offset, cm for distance.
    const cases: BakeCase[] = [0, 100, 200].flatMap(belly => (['stand', 'sit'] as const).map(pose => ({
      id: `${outfit}-${pose}-${belly}`, label: `${outfit} · ${pose} · ${belly}%`, pose, belly,
      views: [['front', [0, 0.04, 380, 0, 0]], ['side', [Math.PI / 2, 0.04, 380, 0, 0]]],
    })));
    await casesCheck(outfit, cases);
  }
  /** RUN ALL: every check here, one after another (the parked ones aside); STOP ends the batch. */
  async function runAll(): Promise<void> {
    for (const run of [skirtsCheck, perfCheck]) {
      await run();
      const last = checks[checks.length - 1];
      if (!last || last.stopped) break;
    }
  }

  // ---- PERFORMANCE (perfCheck.ts) --------------------------------------------------------------------------------
  /** Waits, hearing STOP every quarter second. */
  async function settle(ms: number): Promise<void> { const t0 = performance.now(); while (performance.now() - t0 < ms) { checkpoint(); await wait(250); } }
  /** The page's frames over `ms`, read. */
  async function framesFor(ms: number): Promise<PerfReading> {
    const f = opts.frames;
    if (!f) throw new Error('this page keeps no frame times');
    const mark = f.count;
    await settle(ms);
    return readFrames(f.since(mark));
  }
  const ratio = opts.sharpness?.get() ?? 1;
  const switches: readonly PerfSwitch[] = [
    { id: 'sharp', label: 'Screen at 1×',
      offered: () => (!opts.sharpness ? 'this page cannot turn it' : ratio <= 1.05 ? 'the screen is drawn at 1× already' : true),
      on: async () => { opts.sharpness!.set(1); return `from ${+ratio.toFixed(2)}×`; },
      off: async () => { opts.sharpness?.set(ratio); } },
    // (SETTINGS' UP TO 3×, Joshua, 2026-12-02: what it costs, on a screen that has it)
    { id: 'sharp3', label: 'Screen at 3×',
      offered: () => (!opts.sharpness ? 'this page cannot turn it' : Math.min(3, globalThis.devicePixelRatio || 1) <= ratio + 0.05 ? 'the screen is drawn as sharp as it goes already' : true),
      on: async () => { const to = Math.min(3, globalThis.devicePixelRatio || 1); opts.sharpness!.set(to); return `from ${+ratio.toFixed(2)}× to ${+to.toFixed(2)}×`; },
      off: async () => { opts.sharpness?.set(ratio); } },
    { id: 'shapes', label: 'Shapes locked in',
      offered: (i) => (Number(i.shapesOn) > Number(i.shapesLiveOn) ? true : 'no shape of hers is on'),
      on: async () => { const h = await call<{ held: number; shapes: number }>('perfShapes', true); return `${h.held} of ${h.shapes} shapes held off (she looks odd while it is on)`; },
      off: async () => { await call('perfShapes', false); } },
    ...[50, 25].map((pct): PerfSwitch => ({ id: `detail${pct}`, label: `Detail ${pct}%`,
      offered: () => true,
      on: async () => { const d = await call<{ triangles: number; of: number; ms: number } | null>('perfDetail', pct); if (!d) throw new Error('her triangles could not be lightened'); return `${d.triangles.toLocaleString('en-US')} of ${d.of.toLocaleString('en-US')} triangles, made in ${d.ms} ms`; },
      off: async () => { await call('perfDetail', null); } })),
    { id: 'hair', label: 'Hair off',
      offered: (i) => ((i.hair as { shown?: boolean } | undefined)?.shown ? true : 'her hair is off already'),
      on: async () => { await call('perfHide', { hair: true }); return undefined; },
      off: async () => { await call('perfHide', { hair: false }); } },
    { id: 'her', label: 'Her hidden',
      offered: () => true,
      on: async () => { await call('perfHide', { her: true }); return 'the room without her'; },
      off: async () => { await call('perfHide', { her: false }); } },
  ];

  const perfCheck = () => runCheck('Performance', async (r) => {
    const f = opts.frames;
    if (!f) throw new Error('this page keeps no frame times');
    const info = await call<Record<string, unknown>>('perfInfo');
    r.readings.setup = info;
    await snap('Performance · her as measured');
    const tries: PerfTry[] = [], read: Record<string, PerfReading> = {};
    r.readings.read = read;
    let draws = 1;
    try {
      await r.step('standing still', async () => { press('sarahlab:stand'); await settle(2500); });
      const standing = await r.step('standing, 5 s', () => framesFor(5000));
      await r.step('her walk', async () => { press('sarahlab:walk'); await settle(2500); });
      const walking = await r.step('walking, 5 s', () => framesFor(5000));
      read.standing = standing; read.walking = walking;
      const cap = screenCap([standing, walking]);
      // at the screen's top speed no saving shows: the room drawn 4 times a frame, then 8
      let base = walking;
      for (const n of [4, 8]) {
        if (cap === null || base.fps < 0.9 * cap) break;
        draws = n; f.extraDraws = n - 1;
        await settle(1500);
        base = await r.step(`walking, the room drawn ${n} times a frame, 4 s`, () => framesFor(4000));
      }
      read.base = base;
      for (const sw of switches) {
        const offered = sw.offered(info);
        if (offered !== true) { tries.push({ id: sw.id, label: sw.label, gain: null, note: offered }); continue; }
        let note: string | undefined, tried: PerfReading;
        try {
          note = await r.step(`${sw.label}: on`, () => sw.on());
          await settle(1500);
          tried = await r.step(`${sw.label}, 4 s`, () => framesFor(4000));
        } finally { await sw.off(); }
        read[sw.id] = tried;
        await settle(1500);
        const after = await r.step(`walking as she was, 4 s`, () => framesFor(4000));
        tries.push({ id: sw.id, label: sw.label, gain: gainOf(tried, base, after), ...(note ? { note } : {}) });
        base = after;
        perfShown = { verdict: ['…'], tries: [...tries] }; renderPerf();
      }
      const summary = { cap, standing, walking, drawsAFrame: draws, tries };
      r.readings.performance = summary;
      perfShown = { verdict: perfVerdict(summary), tries };
      r.readings.verdict = perfShown.verdict;
    } finally {
      f.extraDraws = 0;
      for (const sw of switches) { try { await sw.off(); } catch (e) { noteError(`${sw.label} off: ${String(e)}`); } }
      press('sarahlab:stand');
      renderPerf();
    }
  });

  function renderPerf(): void {
    if (!perfShown) { perfBox.replaceChildren(); return; }
    const rows = perfShown.tries.map((t) => el('div', { className: 'bake-small' },
      `${t.label}: ${t.gain ? `${t.gain.fps} fps (${t.gain.gainPct >= 0 ? '+' : ''}${t.gain.gainPct}%, against ${t.gain.baseFps})` : 'not run'}${t.note ? ` · ${t.note}` : ''}`));
    perfBox.replaceChildren(el('div', { className: 'bake-status' }, perfShown.verdict.join('\n')), ...rows);
  }

  function framesPerSecond(ms: number): Promise<number> {
    return new Promise((done) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); }; requestAnimationFrame(tick); });
  }

  function renderChecks(): void {
    const busy = running !== null;
    const perfRow = el('div', { className: 'bake-row' },
      button('RUN ALL', 'run-all', () => void runAll()),
      button(`SKIRTS (${SKIRT_CASES.length} cases)`, 'skirts', () => void skirtsCheck()),
      // (Breezy's armhole, straps and slant are drawn in the work preview alone: `paintTemplates.BREEZY_WIP`)
      ...(opts.preview ? [button(`BREEZY (${BREEZY_CASES.length} cases)`, 'breezy', () => void breezyCheck())] : []),
      button(`ACCENTS (${ACCENT_CASES.length} cases)`, 'accents', () => void accentsCheck()),
      button('CHECK WORN SPACE OUTFIT', 'space-outfit', () => void wornSpaceCheck()),
      button('PERFORMANCE', 'performance', () => void perfCheck()),
      button('STOP', 'stop', () => { stopAsked = true; say('stopping after this step…'); }));
    for (const b of perfRow.querySelectorAll('button')) b.disabled = b.dataset.action === 'bake:stop' ? !busy : busy || !hooks() || (b.dataset.action === 'bake:performance' && !opts.frames);
    const parked = el('div', { className: 'bake-small', textContent: 'PARKED · the 9K and 20K game skins' });
    const sizes = el('div', { className: 'bake-row' },
      el('span', { className: 'bake-small', textContent: 'GAME SKIN' }),
      button('9K', 'size-9k', () => { size = '8k'; renderChecks(); }, size === '8k'),
      button('20K', 'size-20k', () => { size = '20k'; renderChecks(); }, size === '20k'));
    const row = el('div', { className: 'bake-row' },
      button('GAME FILES', 'game-files', () => void gameFiles()),
      button('WALK + SWING', 'walk-swing', () => void walkSwing()),
      button('POSES', 'poses', () => void poses()),
      button('OPENING (bare)', 'opening', () => void opening()));
    for (const b of row.querySelectorAll('button')) b.disabled = busy || !hooks();
    for (const b of sizes.querySelectorAll('button')) b.disabled = busy;
    const done = el('div', { className: 'bake-small', textContent: checks.length ? checks.map((c) => `${c.name}: ${c.error ? 'went wrong' : c.stopped ? 'stopped' : 'done'}, ${(c.ms / 1000).toFixed(1)} s`).join(' · ') : 'Set her up as you like in the room first (outfit, belly, body, the view), then run a check.' });
    // (the parked checks read what EXPORT DRESSED puts in its files in the work preview alone: `GAME_PARKED_ON`)
    checkBox.replaceChildren(perfRow, done, ...(opts.preview ? [parked, sizes, row] : []));
  }

  function renderLive(): void {
    liveBox.replaceChildren(
      button('SNAPSHOT', 'snapshot', () => void snap(`Snapshot ${shots.length + 1}`).catch((e) => say(String(e)))),
      button('FILES LIVE', 'live', async () => { const l = await call<{ live: boolean; shown: boolean }>('gameFilesLive'); if (!l.shown) await showFiles(true); else await call('gameFilesLive', !l.live); renderLive(); }),
      button('HIDE FILES', 'hide-files', async () => { await call('gameFilesLive', false); await call('gameFilesShow', null); renderLive(); }),
    );
    for (const b of liveBox.querySelectorAll('button')) b.disabled = running !== null || !hooks();
    void (async () => { try { const l = await call<{ live: boolean; shown: boolean }>('gameFilesLive'); liveBox.querySelector('[data-action="bake:live"]')?.classList.toggle('on', l.live && l.shown); } catch { /* the room not in yet */ } })();
  }

  function renderShots(): void {
    shotBox.replaceChildren(...(shots.length ? [] : [el('div', { className: 'bake-small', textContent: 'No pictures yet: a check takes its own, SNAPSHOT takes what you see.' })]));
    shots.forEach((s, i) => {
      const img = el('img', { src: s.url, alt: s.label });
      const pic = el('div', { className: 'bake-pic' }, img);
      for (const p of s.pins) { const dot = el('div', { className: 'bake-pin', textContent: String(p.n) }); dot.style.left = `${p.x * 100}%`; dot.style.top = `${p.y * 100}%`; pic.append(dot); }
      img.addEventListener('click', (e) => {
        const box = img.getBoundingClientRect();
        s.pins.push({ n: s.pins.length + 1, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height, note: '' });
        renderShots();
        (shotBox.querySelectorAll<HTMLInputElement>(`[data-shot="${i}"] input[type=text]`)[s.pins.length - 1])?.focus();
      });
      const pins = s.pins.map((p, k) => {
        const input = el('input', { type: 'text', placeholder: `what is wrong at ${p.n}?`, value: p.note });
        input.addEventListener('input', () => { p.note = input.value; });
        return el('div', { className: 'bake-pinrow' }, el('b', { textContent: `${p.n}` }), input,
          button('×', 'unpin', () => { s.pins.splice(k, 1); s.pins.forEach((q, m) => { q.n = m + 1; }); renderShots(); }));
      });
      const note = el('textarea', { rows: 2, placeholder: 'a note on the whole picture', value: s.note });
      note.addEventListener('input', () => { s.note = note.value; });
      const head = el('div', { className: 'bake-row' }, el('b', { textContent: `${i + 1}. ${s.label}` }), el('span', { className: 'bake-small', textContent: new Date(s.at).toLocaleTimeString() }),
        button('DELETE', 'delete-shot', () => { shots.splice(i, 1); renderShots(); }));
      shotBox.append(el('div', { className: 'bake-shot', dataset: { shot: String(i) } }, head, pic, ...pins, note));
    });
  }

  function renderSave(): void {
    const note = el('textarea', { rows: 3, placeholder: 'anything else to tell Claude', value: overall });
    note.addEventListener('input', () => { overall = note.value; });
    const files = el('input', { type: 'checkbox', checked: withFiles });
    files.addEventListener('change', () => { withFiles = files.checked; });
    const share = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    saveBox.replaceChildren(note,
      el('label', { className: 'bake-row bake-small' }, files, ' put the exported game files in it too (several MB)'),
      el('div', { className: 'bake-row' },
        button('SAVE REPORT', 'save', () => void save(false)),
        ...(share ? [button('SHARE REPORT', 'share', () => void save(true))] : [])));
  }

  // ---- the report ----------------------------------------------------------------------------------------------
  async function pinned(s: Shot): Promise<Uint8Array> {
    if (!s.pins.length) return dataUrlBytes(s.url);
    const img = new Image(); img.src = s.url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); if (!g) return dataUrlBytes(s.url);
    g.drawImage(img, 0, 0);
    const r = Math.max(12, Math.round(c.width * 0.022));
    for (const p of s.pins) {
      const x = p.x * c.width, y = p.y * c.height;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#e74c3c'; g.fill(); g.lineWidth = Math.max(2, r / 6); g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = `700 ${Math.round(r * 1.1)}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(p.n), x, y + 1);
    }
    return dataUrlBytes(c.toDataURL('image/jpeg', 0.9));
  }
  function device(): Record<string, unknown> {
    let gpu: unknown = null;
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl');
      if (gl) { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = { vendor: gl.getParameter(x ? x.UNMASKED_VENDOR_WEBGL : gl.VENDOR), renderer: gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) }; gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    } catch { /* none to say */ }
    const nav = navigator as Navigator & { deviceMemory?: number };
    const sl = statusLine(), c = roomCanvas();
    return { userAgent: nav.userAgent, platform: nav.platform, cores: nav.hardwareConcurrency ?? null, memoryGB: nav.deviceMemory ?? null, screen: { width: screen.width, height: screen.height, ratio: devicePixelRatio }, canvas: c ? { width: c.width, height: c.height } : null, gpu, skin: sl?.dataset.skin ?? null, model: sl?.dataset.model ?? null };
  }
  async function save(viaShare: boolean): Promise<void> {
    if (running) { say('a check is running: save once it is done'); return; }
    say('putting the report together…');
    try {
      const packed = await Promise.all(shots.map(async (s) => ({ shot: { label: s.label, at: s.at, width: s.width, height: s.height, pins: s.pins, note: s.note, view: s.view } as BakeShot, jpeg: await pinned(s) })));
      const files: Record<string, Uint8Array> = {};
      if (withFiles && exported) for (const [k, v] of Object.entries(exported.files)) files[k] = base64Bytes(v);
      const z = packBakeReport({ builder: { ...opts.build, url: location.href, preview: opts.preview }, device: device(), started, saved: new Date().toISOString(), checks, note: overall, errors }, packed, files);
      const file = new File([z.data], z.name, { type: 'application/zip' });
      if (viaShare && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: z.name }); say(`shared ${z.name}`); return; }
      const url = URL.createObjectURL(file), a = document.createElement('a');
      a.href = url; a.download = z.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      say(`saved ${z.name} (${(z.data.length / 1024 / 1024).toFixed(1)} MB): send it to Claude`);
    } catch (e) { if ((e as Error)?.name !== 'AbortError') say(`could not save: ${e instanceof Error ? e.message : String(e)}`); }
  }

  renderChecks(); renderLive(); renderShots(); renderSave();
  // (as it opens: a newer bake room, if there is one, before anything is run here)
  void checkUpdate(true).catch(() => { /* no answer: this one stands */ });
  // the room's hooks are there once she is: look until they are
  const ready = setInterval(() => {
    if (!hooks() || !statusLine()?.dataset.model) return;
    clearInterval(ready);
    say('Ready. RUN ALL runs every check in turn (SKIRTS dresses her itself, then PERFORMANCE); keep the phone still and the screen on, then SAVE REPORT.');
    renderChecks(); renderLive();
  }, 500);
}

function base64Bytes(b64: string): Uint8Array {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
