// tutorial/engine.ts
// ------------------------------------------------------------
// 🎓 THE TUTORIAL ENGINE: runs any tutorial written as data (types.ts) over the real editor.
//
//   ┌ 🎓 Asteroids · Lesson 2 of 6: Fly ········ ◀  ⇅  ▾  ⏸ ┐
//   │ Tap ＋ Add event and choose 🔁 Every frame.               │
//   │ (what it teaches, dimmed)                                  │
//   │ 💡 hint, when asked for                                    │
//   │ [💡 Hint] [🔎 Show me] [🪄 Do it for me]       [Skip ▶]   │
//   └─────────────────────────────────────────────── Step 3/5 ─┘
//
// - The COACH CARD sits at the top or the bottom, away from what it points at; ⇅ pins it to the other end, ▾ folds
//   it to one line, ⏸ pauses or leaves. It keeps clear of the notch and the home bar.
// - The RING pulses round the control to tap; the rest of the screen dims a little but stays usable. "Show me"
//   opens the right tab, selects the right object and scrolls the control into view.
// - Each step's CHECK is read four times a second against the project (and, in a ▶ Play step, the game being
//   played). Passed: a tick, and on to the next step. Done early: it is passed straight away.
// - 💡 HINTS one at a time; 🪄 DO IT FOR ME on every step, from the start -- it does the step and says what it
//   changed, and nothing is ever lost for using it. ◀ BACK revisits a step without redoing anything.
// - PROGRESS is kept at every step (academy.ts), apart from the project: a closed tab or a reload carries on.
// ------------------------------------------------------------
import { earn } from '../progress';
import { h, mount } from '../ui';
import { changed, setProject, state } from '../editor/state';
import type { Project } from '../types';
import { blankProject } from '../sample';
import type { Lesson, Step, Tutorial, TutCtx } from './types';
import { context, select } from './ops';
import { editorHooks, isUpright, playWatch } from './hooks';
import { getProject, keepVersion, putProject, records, updateRecords, type Run } from './academy';
import { homeBack } from '../home/homeLink';

/** Close the tutorial on screen without leaving the project (the maker opened another project over it). */
export function closeTutorial() {
  runner?.close();
  runner = null;
  updateRecords((r) => { r.active = null; });
}

/** Every tutorial there is (tutorials.ts fills it in). */
export const TUTORIALS: Tutorial[] = [];

interface Flat { kind: 'step'; step: Step; lesson: Lesson; li: number; si: number }
interface LessonEnd { kind: 'lessonEnd'; lesson: Lesson; li: number }
interface TheEnd { kind: 'end' }
type Stop = Flat | LessonEnd | TheEnd;

let runner: Runner | null = null;

/** The tutorial running now, if any. */
export const runningTutorial = () => runner?.tut ?? null;

// ============================================================
// Starting, carrying on, leaving
// ============================================================

/**
 * Start a tutorial from its beginning. The maker's own project is put aside (it comes back when they leave), and
 * the tutorial's starting project is opened.
 */
export async function startTutorial(tut: Tutorial, mode: 'guided' | 'practice' = 'guided') {
  // (⏱ in a two-minute lesson: what it put aside -- the maker's game, a tutorial they were in -- is given back first)
  const was = records().active;
  const short = !tut.short && was ? TUTORIALS.find((t) => t.id === was.tut)?.short : undefined;
  if (short) await short.leave({ resume: false });
  runner?.close();
  const r = records();
  // (starting over: what was made so far isn't lost -- it's kept as a version to come back to)
  if (r.active && r.active.tut === tut.id && r.active.step !== '__end' && state.project.tutorial?.id === tut.id && state.project.objects.length) {
    await keepVersion(tut.id, state.project, false).catch(() => {});
  }
  const stashed = await stashMine(r.active?.stashed ?? false);
  const p = tut.start();
  p.tutorial = { id: tut.id, version: tut.version };
  setProject(p);
  const run: Run = { tut: tut.id, version: tut.version, step: firstStep(tut), seen: {}, hints: 0, assisted: 0, startedAt: Date.now(), stashed, mode };
  updateRecords((rr) => { rr.active = run; });
  runner = new Runner(tut, run);
}

/** Carry on with the tutorial in progress (after a reload, or ⏸). */
export async function resumeTutorial() {
  const r = records();
  const run = r.active;
  const tut = run && TUTORIALS.find((t) => t.id === run.tut);
  if (!run || !tut) return false;
  if (state.project.tutorial?.id !== tut.id) {
    // (another project is open: it is put aside, and the tutorial's project brought back)
    run.stashed = await stashMine(run.stashed ?? false);
    const p = await getProject(`tut:${tut.id}`).catch(() => null);
    const proj = p ?? tut.start();
    proj.tutorial = { id: tut.id, version: tut.version };
    setProject(proj);
  }
  run.paused = false;
  updateRecords((rr) => { rr.active = run; });
  runner?.close();
  runner = new Runner(tut, run);
  return true;
}

/** On opening the editor: a tutorial in progress on this project carries on where it was. */
export function resumeOnLoad() {
  const run = records().active;
  const tut = run && TUTORIALS.find((t) => t.id === run.tut);
  if (!run || !tut) return;
  if (run.paused) { pausedPill(tut); return; }
  if (state.project.tutorial?.id !== run.tut) return;
  runner = new Runner(tut, run);
}

/** (the maker's own project, put aside while a tutorial runs; true once it's kept) */
async function stashMine(already: boolean): Promise<boolean> {
  if (already || state.project.tutorial) return already;
  const mine = state.project;
  if (!mine.objects.length && !(mine.rooms ?? []).some((r) => r.scene.length)) return false;
  try { await putProject('mine', mine); return true; } catch { return false; }
}

/** Leave the tutorial: its project is kept (to come back to), and the maker's own project comes back. */
export async function leaveTutorial(keepGame: boolean) {
  const run = records().active;
  runner?.close();
  runner = null;
  // (⏱ a two-minute lesson gives back what it put aside, its own way: lessons/run.ts)
  const short = run ? TUTORIALS.find((t) => t.id === run.tut)?.short : undefined;
  if (short) { await short.leave(); return; }
  if (run) await putProject(`tut:${run.tut}`, state.project).catch(() => {});
  if (keepGame) {
    // 🛠 keep building it as a game of their own: no longer the tutorial's
    delete state.project.tutorial;
    changed('all');
  } else if (!(await homeBack())) {
    // (🏠 the game that was open before it comes back from Your games, as it was last kept -- home/homeLink.ts; with
    // no library, the maker's own project back: they had none open -- an empty one -- so a fresh empty one)
    const mine = run?.stashed ? await getProject('mine').catch(() => null) : null;
    setProject(mine ?? blankProject());
  }
  updateRecords((rr) => { rr.active = null; });
}

function firstStep(tut: Tutorial) { return tut.lessons[0].steps[0].id; }

// ============================================================
// The runner: one tutorial on screen
// ============================================================
class Runner {
  readonly tut: Tutorial;
  run: Run;
  private stops: Stop[] = [];
  private i = 0;
  private card: HTMLElement;
  private ring: HTMLElement;
  private timer = 0;
  private raf = 0;
  private hintN = 0;
  /** 'doing' the step; 'passed' (a tick, then on); 'done-for' (🪄 did it: says what it changed, then Next) */
  private mode: 'doing' | 'passed' | 'done-for' | 'review' = 'doing';
  private doneFor = '';
  private target: Element | null = null;
  private shownFor: Element | null = null;
  private pinned: 'top' | 'bottom' | null = null;
  private folded = false;
  private advanceAt = 0;
  private lastSeen = '';
  /** ✍️ Practice: the ring shows only for a while after 🔎 Show me. */
  private showUntil = 0;
  private get practice() { return this.run.mode === 'practice'; }

  constructor(tut: Tutorial, run: Run) {
    this.tut = tut;
    this.run = run;
    tut.lessons.forEach((lesson, li) => {
      lesson.steps.forEach((step, si) => this.stops.push({ kind: 'step', step, lesson, li, si }));
      // (⏱ a two-minute lesson has one card at its end: what it taught, ↺ Again and ↩ Back)
      if (!tut.short) this.stops.push({ kind: 'lessonEnd', lesson, li });
    });
    this.stops.push({ kind: 'end' });
    // (a step id no longer in a newer version: the start of its lesson, or the beginning)
    const at = this.stops.findIndex((s) => s.kind === 'step' && s.step.id === run.step);
    this.i = run.step === '__end' ? this.stops.length - 1 : Math.max(0, at);
    this.card = h('div', { class: 'tut-card', role: 'dialog', 'aria-live': 'polite' });
    this.ring = h('div', { class: 'tut-ring' });
    document.body.append(this.ring, this.card);
    this.enter();
    this.timer = window.setInterval(() => this.tick(), 250);
    const frame = () => { this.place(); this.raf = requestAnimationFrame(frame); };
    this.raf = requestAnimationFrame(frame);
  }

  close() {
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.card.remove();
    this.ring.remove();
  }

  private get stop(): Stop { return this.stops[this.i]; }
  private get step(): Step | null { const s = this.stop; return s.kind === 'step' ? s.step : null; }
  private seen(step = this.step) {
    if (!step) return {};
    return (this.run.seen[step.id] ??= {});
  }
  private ctx(): TutCtx { return context(this.seen()); }
  private save() {
    const s = this.stop;
    if (s.kind === 'step') this.run.step = s.step.id;
    const run = this.run;
    updateRecords((r) => { r.active = run; });
  }

  // ---------- moving between steps ----------
  private enter(review = false) {
    // (a step that isn't wanted now -- its `when` is false -- is passed over, forward)
    while (this.stop.kind === 'step' && this.stop.step.when && !this.stop.step.when(this.ctx())) this.i++;
    const step = this.step;
    this.hintN = 0;
    this.doneFor = '';
    this.mode = review ? 'review' : 'doing';
    this.advanceAt = 0;
    this.shownFor = null;
    this.lastWhere = this.whereNow();
    if (step) {
      const seen = this.seen();
      if (seen.__plays === undefined) seen.__plays = playWatch.plays;
      // (✍️ practice: the maker finds it; 🔎 Show me is there)
      if (!this.practice) this.reveal(false);
    }
    this.save();
    this.render();
  }

  private next() {
    const s = this.stop;
    if (s.kind === 'lessonEnd') updateRecords((r) => { const l = (r.lessons[this.tut.id] ??= []); if (!l.includes(s.lesson.id)) l.push(s.lesson.id); });
    if (this.i < this.stops.length - 1) { this.i++; this.enter(); }
  }

  private back() {
    let j = this.i - 1;
    while (j > 0 && this.stops[j].kind !== 'step') j--;
    if (j < 0) return;
    this.i = j;
    this.enter(true);
  }

  // ---------- each moment ----------
  /** Where the step's control is now (a step can move on: from Assets to the inspector, into the block picker). */
  private whereNow() {
    const w = this.step?.where;
    try { return typeof w === 'function' ? w(this.ctx()) : w; } catch { return undefined; }
  }
  private lastWhere: string | undefined;

  private tick() {
    const step = this.step;
    if (!step) return;
    const c = this.ctx();
    // (its control moved somewhere else -- the object made, now its name: brought into view)
    const w = this.whereNow();
    if (w !== this.lastWhere) { const was = this.lastWhere; this.lastWhere = w; if (was !== undefined && this.mode === 'doing' && !this.practice) this.reveal(false); }
    // (a play check's notes are kept with the progress, as they change)
    const seenNow = JSON.stringify(this.run.seen[step.id] ?? {});
    if (seenNow !== this.lastSeen) { this.lastSeen = seenNow; this.save(); }
    if (this.mode === 'passed' && this.advanceAt && performance.now() >= this.advanceAt) { this.next(); return; }
    if (!step.check) return;
    let ok = false;
    try { ok = step.check(c); } catch { ok = false; }
    if (ok && this.mode === 'doing') {
      this.mode = 'passed';
      this.advanceAt = performance.now() + 900;
      this.render();
    } else if (!ok && (this.mode === 'passed' || this.mode === 'review')) {
      // (undone again -- the maker took it back: the step is theirs to do again)
      this.mode = 'doing';
      this.advanceAt = 0;
      this.render();
    }
  }

  /** Where the ring goes: the target as it is now (it can come and go as panels and sheets open and close). */
  private findTarget(): Element | null {
    const step = this.step;
    if (!step?.target) return null;
    let sel: string | null;
    try { sel = typeof step.target === 'function' ? step.target(this.ctx()) : step.target; } catch { sel = null; }
    if (!sel) return null;
    // ("A || B": the first of these that's on the screen)
    for (const one of sel.split(' || ')) {
      let all: Element[] = [];
      try { all = [...document.querySelectorAll(one)]; } catch { all = []; }
      const e = all.find((x) => visible(x));
      if (e) return e;
    }
    return null;
  }

  private place() {
    const t = this.findTarget();
    this.target = t;
    const r = t?.getBoundingClientRect();
    const show = !!r && (this.mode === 'doing' || this.mode === 'review') && !this.folded && (!this.practice || performance.now() < this.showUntil);
    this.ring.classList.toggle('on', show);
    if (show && r) {
      // (scrolled into view once, when it first shows)
      if (this.shownFor !== t) {
        this.shownFor = t;
        if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth || hidden(t!, r)) t!.scrollIntoView({ block: 'center', inline: 'center' });
      }
      const pad = 4;
      Object.assign(this.ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    }
    // the card: away from what it points at (or where the maker pinned it); while a game plays, at the top
    // (the joystick is at the bottom left) and clear of the game's buttons; held upright, over the bottom tabs
    const playing = !!playWatch.game;
    const at = this.pinned ?? (show && r ? (r.top + r.height / 2 > window.innerHeight * 0.5 ? 'top' : 'bottom') : playing ? 'top' : 'bottom');
    this.card.classList.toggle('top', at === 'top');
    this.card.classList.toggle('bottom', at === 'bottom');
    this.card.classList.toggle('in-play', playing);
    const tabs = !playing ? document.querySelector('.portrait-tabs') : null;
    const tabsH = tabs && visible(tabs) ? tabs.getBoundingClientRect().height : 0;
    this.card.style.bottom = at === 'bottom' && tabsH ? `${tabsH + 6}px` : '';
    // held sideways (a short, wide screen): half the width, on the side away from what it points at
    const wide = window.innerWidth > window.innerHeight && window.innerWidth >= 700;
    const side = wide ? (show && r ? (r.left + r.width / 2 > window.innerWidth / 2 ? 'left' : 'right') : 'left') : '';
    this.card.classList.toggle('side-left', side === 'left');
    this.card.classList.toggle('side-right', side === 'right');
  }

  /** 🔎 Bring the step's control into view: the right tab, the right object, the panels shown. */
  private reveal(scroll: boolean) {
    const step = this.step;
    if (!step) return;
    const c = this.ctx();
    if (step.obj) select(c.obj(step.obj));
    const where = this.whereNow();
    if (where === 'play' || where === 'sheet') return;
    if (isUpright()) {
      if (where === 'assets') editorHooks.showTab('objects');
      else if (where === 'inspector') editorHooks.showTab('events');
      else if (where === 'game') editorHooks.showTab('game');
      else if (where === 'room') { editorHooks.showTab('room'); editorHooks.setSheet('peek'); }
    } else {
      if (where === 'assets' && !state.showLeft) { state.showLeft = true; changed('selection'); }
      if ((where === 'inspector' || where === 'game') && !state.showRight) { state.showRight = true; changed('selection'); }
      if (where === 'game' && state.tab !== 'game') { state.tab = 'game'; changed('inspector'); }
      if (where === 'inspector' && state.tab !== 'object') { state.tab = 'object'; changed('inspector'); }
    }
    // (inside a folded card or a folded event: opened)
    requestAnimationFrame(() => this.unfold());
    if (scroll) {
      this.showUntil = performance.now() + 6000;
      this.shownFor = null;
      requestAnimationFrame(() => { const t = this.findTarget(); t?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); this.ring.classList.remove('pulse'); void this.ring.offsetWidth; this.ring.classList.add('pulse'); });
    }
  }

  /** The step's control inside a folded card or event: unfold it (as tapping its title would). */
  private unfold() {
    const step = this.step;
    if (!step?.target) return;
    let sel: string | null;
    try { sel = typeof step.target === 'function' ? step.target(this.ctx()) : step.target; } catch { sel = null; }
    for (const one of (sel ?? '').split(' || ').filter(Boolean)) {
      let el: Element | null = null;
      try { el = document.querySelector(one); } catch { el = null; }
      if (!el) continue;
      if (visible(el)) return;
      const card = el.closest('.card.folded');
      if (card) { (card.querySelector('.fold-title') as HTMLElement | null)?.click(); return; }
      const ev = el.closest('.event.folded');
      if (ev) { (ev.querySelector('.event-title') as HTMLElement | null)?.click(); return; }
    }
  }

  // ---------- the card ----------
  private render() {
    this.draw();
    const now = this.card.querySelector('.tut-goals .now') as HTMLElement | null;
    if (now) { const list = now.parentElement!; list.scrollTop = Math.max(0, now.offsetTop - list.offsetTop - 30); }
    if (this.menu) { this.card.append(this.menu); }
  }

  private draw() {
    const s = this.stop;
    const tut = this.tut;
    const lessons = tut.lessons.length;
    const head = (title: string, count = '') => h('div', { class: 'tut-head' },
      h('span', { class: 'tut-title' }, `${tut.short ? tut.icon : '🎓'} ${tut.title}`, h('span', { class: 'tut-sub' }, ` · ${title}`)),
      h('span', { class: 'tut-count' }, count),
      h('span', { class: 'tut-btns' },
        h('button', { class: 'tut-ib mode', 'aria-label': this.practice ? 'Practice mode: switch to Guided' : 'Guided mode: switch to Practice', title: this.practice ? '✍️ Practice: a list of what to do, pointing only when you ask. Tap for 🎯 Guided.' : '🎯 Guided: every control pointed at. Tap for ✍️ Practice.', onclick: () => { this.run.mode = this.practice ? 'guided' : 'practice'; this.save(); if (!this.practice) this.reveal(false); this.render(); } }, this.practice ? '✍️' : '🎯'),
        h('button', { class: 'tut-ib', 'aria-label': 'Back a step', title: 'Back a step', disabled: this.i === 0, onclick: () => this.back() }, '◀'),
        h('button', { class: 'tut-ib', 'aria-label': 'Move this card', title: 'Move this card to the other end', onclick: () => { this.pinned = this.card.classList.contains('top') ? 'bottom' : 'top'; } }, '⇅'),
        h('button', { class: 'tut-ib', 'aria-label': this.folded ? 'Open the card' : 'Fold the card', title: this.folded ? 'Open' : 'Fold to one line', onclick: () => { this.folded = !this.folded; this.render(); } }, this.folded ? '▴' : '▾'),
        h('button', { class: 'tut-ib', 'aria-label': 'Pause or leave', title: 'Pause or leave the tutorial', onclick: () => this.pauseMenu() }, '⏸')));
    this.card.classList.toggle('folded', this.folded);
    this.card.classList.toggle('passed', this.mode === 'passed');

    if (s.kind === 'lessonEnd') {
      mount(this.card, 
        head(`Lesson ${s.li + 1} of ${lessons}`),
        h('div', { class: 'tut-say' }, h('b', null, `⭐ Lesson done: ${s.lesson.title}`)),
        !this.folded && h('ul', { class: 'tut-learned' }, s.lesson.learned.map((l) => h('li', null, rich(l)))),
        h('div', { class: 'tut-foot' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => this.next() }, s.li + 1 < lessons ? 'Next lesson ▶' : 'Finish ▶')),
      );
      return;
    }
    if (s.kind === 'end') {
      this.finish();
      const short = tut.short;
      if (short) {
        // ⏱ a two-minute lesson: what it taught, and back to the game it put aside (or the lesson again, afresh) --
        // never "keep building it": that would leave the maker's own game put aside
        mount(this.card,
          head('Done!'),
          h('div', { class: 'tut-say' }, h('b', null, `⭐ ${tut.icon} ${tut.title}: done!`)),
          !this.folded && h('ul', { class: 'tut-learned' }, tut.lessons.flatMap((l) => l.learned).map((l) => h('li', null, rich(l)))),
          !this.folded && tut.recap.map((l) => h('p', { class: 'tut-tip' }, rich(l))),
          h('div', { class: 'tut-foot wrap' },
            h('button', { class: 'btn', onclick: () => void short.again() }, '↺ Again'),
            h('span', { class: 'spacer' }),
            h('button', { class: 'btn primary', onclick: () => void leaveTutorial(false) }, '↩ Back to my game')),
        );
        return;
      }
      mount(this.card, 
        head('Finished!'),
        h('div', { class: 'tut-say' }, h('b', null, `🏆 You made ${tut.title}!`)),
        !this.folded && h('ul', { class: 'tut-learned' }, tut.recap.map((l) => h('li', null, rich(l)))),
        !this.folded && h('p', { class: 'tut-tip' }, 'It stays yours: replay the tutorial any time from Help › 🎓 Academy, or keep building this game into your own.'),
        h('div', { class: 'tut-foot wrap' },
          h('button', { class: 'btn', onclick: () => editorHooks.play() }, '🎮 Play it'),
          h('button', { class: 'btn', onclick: () => void leaveTutorial(true) }, '🛠 Keep building it'),
          h('button', { class: 'btn primary', onclick: () => void leaveTutorial(false) }, '↩ Back to my project')),
      );
      return;
    }
    const step = s.step;
    const steps = s.lesson.steps.length;
    const c = this.ctx();
    const hints = step.hints ?? [];
    const sub = tut.short ? `⏱ ${tut.minutes}-minute lesson` : `Lesson ${s.li + 1} of ${lessons}: ${s.lesson.title}`;
    const count = `Step ${s.si + 1}/${steps}`;
    if (this.folded) {
      mount(this.card, head(sub, count), h('div', { class: 'tut-say one' }, this.mode === 'passed' ? '✓ ' : '', rich(step.say)));
      return;
    }
    const passedish = this.mode === 'passed' || this.mode === 'done-for' || this.mode === 'review';
    let ok = false;
    try { ok = !!step.check?.(c); } catch { ok = false; }
    // ✍️ practice: the lesson as a list of what to do, ticked as each is done
    const goals = this.practice && h('ul', { class: 'tut-goals' }, s.lesson.steps.filter((x) => x.check).map((x) => {
      let done = false;
      try { done = !!x.check!(context(this.seen(x))); } catch { done = false; }
      return h('li', { class: x === step ? 'now' : done ? 'done' : '' }, done ? '✓ ' : x === step ? '▸ ' : '◻ ', rich(x.say));
    }));
    mount(this.card, 
      head(sub, this.practice ? `✍️ ${count}` : count),
      goals || h('div', { class: 'tut-say' }, this.mode === 'passed' ? h('span', { class: 'tut-tick' }, '✓ ') : '', rich(step.say)),
      step.tip && !this.practice && h('p', { class: 'tut-tip' }, rich(step.tip)),
      this.hintN > 0 && h('div', { class: 'tut-hints' }, hints.slice(0, this.hintN).map((t) => h('div', { class: 'tut-hint' }, '💡 ', rich(t)))),
      this.doneFor && h('div', { class: 'tut-did' }, '🪄 ', rich(this.doneFor)),
      h('div', { class: 'tut-foot' },
        step.check && this.mode === 'doing' && hints.length > 0 && h('button', {
          class: 'btn small', disabled: this.hintN >= hints.length,
          onclick: () => { this.hintN++; this.run.hints++; this.save(); this.reveal(true); this.render(); },
        }, this.hintN >= hints.length ? '💡 That’s every hint' : `💡 Hint${hints.length > 1 ? ` ${this.hintN + 1}/${hints.length}` : ''}`),
        step.target && this.mode !== 'passed' && h('button', { class: 'btn small', onclick: () => this.reveal(true) }, '🔎 Show me'),
        step.doIt && step.check && this.mode === 'doing' && h('button', {
          class: 'btn small', title: 'Try it yourself first -- but it’s always here, and never costs anything',
          onclick: () => this.doItForMe(),
        }, '🪄 Do it for me'),
        h('span', { class: 'spacer' }),
        !step.check
          ? h('button', { class: 'btn primary', onclick: () => this.next() }, 'Next ▶')
          : passedish && ok && this.mode !== 'passed'
            ? h('button', { class: 'btn primary', onclick: () => this.next() }, 'Next ▶')
            : this.mode === 'doing' && h('button', { class: 'btn small ghost', title: step.optional ? 'This step is optional' : 'Skip this step (you can come back with ◀)', onclick: () => this.next() }, step.optional ? 'Skip (optional) ▶' : 'Skip ▶'),
      ),
    );
  }

  private doItForMe() {
    const step = this.step;
    if (!step?.doIt) return;
    let said = '';
    try { said = step.doIt(this.ctx()); } catch (e) { said = `I couldn't do it: ${(e as Error).message}`; }
    this.run.assisted++;
    this.doneFor = said || 'Done.';
    this.save();
    // (it is shown what was changed, and the maker goes on with Next when they've read it)
    let ok = false;
    try { ok = !!step.check?.(this.ctx()); } catch { ok = false; }
    this.mode = ok ? 'done-for' : 'doing';
    this.render();
  }

  private finish() {
    if (this.run.step === '__end') return;
    this.run.step = '__end';
    const run = this.run;
    updateRecords((r) => {
      const f = r.finished[this.tut.id] ?? { times: 0, first: Date.now(), last: 0, assisted: 0 };
      f.times++; f.last = Date.now(); f.assisted += run.assisted;
      r.finished[this.tut.id] = f;
      r.active = run;
    });
    // 🏅 (optional XP: progress/ -- counted once a lesson or tutorial, never a gate)
    earn(this.tut.short ? 'lesson.done' : 'tutorial.done', { id: this.tut.id });
    // (⏱ a two-minute lesson's tiny project isn't kept: 📂 is for the games made in the tutorials, 30 at most)
    if (this.tut.short) return;
    void putProject(`done:${this.tut.id}`, state.project).catch(() => {});
    void keepVersion(this.tut.id, state.project, true).catch(() => {});
  }

  private menu: HTMLElement | null = null;
  private pauseMenu() {
    if (this.menu) { this.menu.remove(); this.menu = null; return; }
    const close = () => { box.remove(); this.menu = null; };
    // (⏱ a two-minute lesson isn't paused -- its project would stay open over the maker's: it's left, or begun again)
    const short = this.tut.short;
    const box = short ? h('div', { class: 'tut-menu' },
      h('button', { class: 'btn', onclick: () => { close(); void short.again(); } }, '↺ Start the lesson again'),
      h('button', { class: 'btn', onclick: () => { close(); void leaveTutorial(false); } }, '↩ Leave the lesson (back to my game)'),
      h('button', { class: 'btn ghost', onclick: close }, 'Carry on')) : h('div', { class: 'tut-menu' },
      h('button', { class: 'btn', onclick: () => { close(); this.pause(); } }, '⏸ Pause (carry on later from Help › 🎓 Academy)'),
      h('button', { class: 'btn', onclick: () => { close(); this.restartLesson(); } }, '↺ Start this lesson again'),
      h('button', { class: 'btn', onclick: () => { close(); void leaveTutorial(false); } }, '↩ Leave the tutorial (back to my project)'),
      h('button', { class: 'btn ghost', onclick: close }, 'Carry on'));
    this.menu = box;
    this.card.append(box);
    box.scrollIntoView({ block: 'nearest' });
  }

  private pause() {
    this.run.paused = true;
    this.save();
    this.close();
    runner = null;
    pausedPill(this.tut);
  }

  private restartLesson() {
    const s = this.stop;
    const li = s.kind === 'step' || s.kind === 'lessonEnd' ? s.li : 0;
    const j = this.stops.findIndex((x) => x.kind === 'step' && x.li === li);
    if (j < 0) return;
    // (its steps' play notes start afresh; what was built stays: its steps pass at once where they're done)
    for (const x of this.stops) if (x.kind === 'step' && x.li === li) delete this.run.seen[x.step.id];
    this.i = j;
    this.enter(true);
  }
}

/** ⏸ A small 🎓 pill while a tutorial is paused: tap it to carry on. */
function pausedPill(tut: Tutorial) {
  document.querySelector('.tut-pill')?.remove();
  const pill = h('button', { class: 'tut-pill', title: `Carry on with ${tut.title}`, onclick: () => { pill.remove(); void resumeTutorial(); } }, `🎓 ${tut.title} ▶`);
  document.body.append(pill);
}

/** Covered by something else where it is (a sticky header, a bar over it)? */
export function hidden(e: Element, r: DOMRect) {
  const x = Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1), y = Math.min(Math.max(r.top + Math.min(r.height, 40) / 2, 1), window.innerHeight - 1);
  const at = document.elementFromPoint(x, y);
  return !!at && at !== e && !e.contains(at) && !at.closest('.tut-card');
}

/** Visible on the screen now (shown, with a size)? */
function visible(e: Element) {
  const r = e.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  const st = getComputedStyle(e);
  return st.visibility !== 'hidden' && st.display !== 'none';
}

/** A line of text with **bold** in it. */
function rich(text: string): Node[] {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => part.startsWith('**') ? h('b', null, part.slice(2, -2)) : document.createTextNode(part));
}

/** (for a project opened while a tutorial was paused: whether it's that tutorial's) */
export const isTutorialProject = (p: Project) => !!p.tutorial;
