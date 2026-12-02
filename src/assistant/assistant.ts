// assistant/assistant.ts
// ------------------------------------------------------------
// 🧭 THE FORGE ASSISTANT ON SCREEN: a conversation that builds with you.
//
//   held sideways: a DRAWER at the right          upright: a SHEET from the bottom
//   ┌──────────────── room ─────────┬ 🧭 Forge 🎓🤝⚡ ↘ ⤢ ✕ ┐   ┌──────── room ────────┐
//   │                               │ (its messages, mine    │   │                      │
//   │   (the room stays usable:     │  at the right; choices │   ├──────── ═══ ─────────┤
//   │    no backdrop)               │  under its own)        │   │ 🧭 Forge 🎓🤝⚡ ↘ ⤢ ✕ │
//   │                               │ [Ask me…        ] [➤]  │   │ …the conversation…   │
//   └───────────────────────────────┴────────────────────────┘   │ [Ask me…      ] [➤]  │
//                                                                 └─ 🚪 🔷 🧩 ⚙️ (tabs) ─┘
// Sizes: 'min' (sideways a 🧭 pill at the right edge, upright a slim bar with the last line -- an unread dot on
// either), 'half' (the drawer / half the height), 'full' (all of it but the safe areas: sideways under the top bar,
// upright all but the top safe area). Upright, the handle drags between them (a mostly sideways drag isn't a size
// change). No backdrop at any size: the room and the panels round it stay tappable at every size but 'full'.
// The conversation is kept on the device (sessions.ts) and goes on while it's closed; it comes back where it was,
// and turns with the layout (refresh). What it says and does is the brain's (brain.ts).
// ------------------------------------------------------------
import './assistant.css';
import { h, menu, toast } from '../ui';
import type { AssistantDeps, AssistantSize, ChatMessage, Session } from './types';
import type { WorkflowMode } from '../workflows/types';
import { EXAMPLES, offerResume, pickMode, respond, startWorkflow, type ReadyParts, type Talk } from './brain';
import { MAX_SESSIONS, Sessions, gameKeys, resumeLine, type KeepStorage } from './sessions';

/** What the editor holds of the assistant. */
export interface AssistantHandle {
  /** Open it: at `size`, else as it was last open (half, the first time). */
  show(size?: AssistantSize): void;
  /** ↘ Down to the 🧭 pill (sideways) or the slim bar (upright). */
  minimise(): void;
  /** ✕ Off the screen (the conversation is kept, and goes on). */
  close(): void;
  /** Open ↔ closed (the pill or the bar counts as closed: it opens). */
  toggle(): void;
  /** On the screen at all (the pill or the bar too). */
  isOpen(): boolean;
  /** Its size now (null: closed). */
  size(): AssistantSize | null;
  /** Send a request as if it was typed (a 🩺 checker's fix, a lesson): opened to see it. Resolves once it's answered. */
  ask(text: string): Promise<void>;
  /** 🧭 Start a workflow (a 🩺 checker's fix), some of its answers given: opened to see it. */
  startWorkflow(id: string, answers?: Record<string, unknown>): Promise<void>;
  /** The layout turned, or the project changed (another game opened: its own conversation). */
  refresh(): void;
  /** Told whenever its size changes (null: closed) -- for the editor's own 🧭 button. */
  onSize: ((size: AssistantSize | null) => void) | null;
  /** The conversation now. */
  session(): Session;
  /** A new conversation for this game (the one before is kept with the last ten). */
  newChat(): void;
  /** Why the last request went the way it did (for a test bench). */
  why(): string;
  /** Taken off the page. */
  destroy(): void;
}

export interface AssistantOptions {
  /** Opened at once at this size (left out: as it was last open); false: set up, not shown. */
  show?: AssistantSize | false;
  /** Where conversations are kept (left out: the device's own). */
  storage?: KeepStorage | null;
  onSize?: (size: AssistantSize | null) => void;
  now?: () => number;
  /** 🎓 The workflow engine's `readyParts` (workflows/index.ts): each ready part alone, for "🪄 Do this part for me"
   *  and the words of each part (left out: looked for on deps and deps.workflows, else asked of remainingOps). */
  readyParts?: ReadyParts;
}

/** "carry on?" is offered again after a gap this long (ms) with a workflow under way. GAME TUNING. */
export const RESUME_AFTER_MS = 5 * 60_000;
/** The editor's own controls along the bottom of the room, kept clear of by the pill and the slim bar. */
const BOTTOM_CONTROLS = ['.stage-tray', '.stage-card.on'];
/** Upright, a drag ending under this share of the screen's height is 'min', over the next 'full'. GAME TUNING. */
const SNAP = { min: 0.22, full: 0.72 };

let open: Assistant | null = null;

/**
 * 🧭 The Forge Assistant: made once (the same one is given back after), and shown unless `show: false`.
 */
export function openAssistant(deps: AssistantDeps, opts: AssistantOptions = {}): AssistantHandle {
  if (!open) open = new Assistant(deps, opts);
  else open.useDeps(deps, opts.readyParts);
  if (opts.onSize) open.handle.onSize = opts.onSize;
  if (opts.show !== false) open.show(opts.show || undefined);
  return open.handle;
}

const MODES: { mode: WorkflowMode; icon: string; name: string; tip: string }[] = [
  { mode: 'teach', icon: '🎓', name: 'Teach', tip: '🎓 Teach me: I show you where each part is done, and you do it' },
  { mode: 'with', icon: '🤝', name: 'With me', tip: '🤝 Build with me: I build each part as you answer' },
  { mode: 'for', icon: '⚡', name: 'For me', tip: '⚡ Build for me: I ask only what I must, then build it all at once' },
];

function safe<T>(fn: () => T, fallback: T): T { try { return fn(); } catch { return fallback; } }

/** What a message looks like now (a different one is drawn again). */
const looks = (m: ChatMessage) => `${m.from}|${m.at}|${m.text}|${(m.choices ?? []).map((c) => (c.picked ? 1 : 0)).join('')}|${m.changes?.length ?? 0}`;

class Assistant {
  deps: AssistantDeps;
  readonly handle: AssistantHandle;
  private readonly sessions: Sessions;
  private readonly now: () => number;
  private readyParts: ReadyParts | undefined;
  private current: Session;
  private talk: Talk;
  private sizeNow: AssistantSize | null = null;
  private lastOpen: 'half' | 'full';
  private unread = 0;
  private busy = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private drawn: { m: ChatMessage; looks: string; el: HTMLElement }[] = [];
  /** (the conversation drawn: another one is drawn afresh) */
  private drawnFor = '';
  private offeredFor = '';
  private gone = false;
  private readonly off: (() => void)[] = [];

  private readonly root: HTMLElement;
  private readonly pill: HTMLButtonElement;
  private readonly bar: HTMLButtonElement;
  private readonly barText: HTMLElement;
  private readonly log: HTMLElement;
  private readonly typing: HTMLElement;
  private readonly quick: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly sizeBtn: HTMLButtonElement;
  private readonly modeBtns: HTMLButtonElement[];

  constructor(deps: AssistantDeps, opts: AssistantOptions) {
    this.deps = deps;
    this.now = opts.now ?? (() => Date.now());
    this.readyParts = opts.readyParts;
    this.sessions = new Sessions(opts.storage, this.now);
    const last = this.sessions.lastSize();
    this.lastOpen = last === 'full' ? 'full' : 'half';
    this.current = this.sessions.current(this.keys());
    this.talk = this.makeTalk();

    this.modeBtns = MODES.map((m) => h('button', {
      type: 'button', class: 'fa-mode', 'data-role': 'assistant-mode', 'data-mode': m.mode, title: m.tip, 'aria-label': m.tip,
      onclick: () => this.pickMode(m.mode),
    }, h('span', { class: 'fa-mode-icon', 'aria-hidden': 'true' }, m.icon), h('span', { class: 'fa-mode-name' }, m.name)) as HTMLButtonElement);
    const title = h('button', { type: 'button', class: 'fa-title', 'data-role': 'assistant-title', title: 'This conversation', 'aria-label': 'Forge Assistant: this conversation', onclick: () => this.titleMenu(title) }, h('span', { 'aria-hidden': 'true' }, '🧭'), h('span', { class: 'fa-title-name' }, ' Forge')) as HTMLButtonElement;
    this.sizeBtn = h('button', { type: 'button', class: 'fa-ib', 'data-role': 'assistant-size', onclick: () => this.show(this.sizeNow === 'full' ? 'half' : 'full') }, '⤢') as HTMLButtonElement;
    const head = h('div', { class: 'fa-head' },
      title,
      h('div', { class: 'fa-modes', role: 'group', 'aria-label': 'How it builds' }, this.modeBtns),
      h('span', { class: 'fa-spacer' }),
      h('button', { type: 'button', class: 'fa-ib', 'data-role': 'assistant-min', title: 'Minimise', 'aria-label': 'Minimise', onclick: () => this.minimise() }, '↘'),
      this.sizeBtn,
      h('button', { type: 'button', class: 'fa-ib', 'data-role': 'assistant-close', title: 'Close (the conversation is kept)', 'aria-label': 'Close', onclick: () => this.close() }, '✕'));

    this.log = h('div', { class: 'fa-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'The conversation', 'data-role': 'assistant-log' });
    this.typing = h('div', { class: 'fa-typing', 'data-role': 'assistant-typing', 'aria-hidden': 'true' }, '🧭 …');
    this.typing.hidden = true;
    this.quick = h('div', { class: 'fa-quick', 'data-role': 'assistant-quick' }, h('p', { class: 'fa-hint' }, 'Ask me to build something — I’ll ask what I need. Or try:'), EXAMPLES.map((e) => h('button', {
      type: 'button', class: 'fa-choice fa-chip', 'data-role': 'assistant-quick-chip',
      onclick: () => { if (e.type) this.typeIn(e.text); else void this.ask(e.text); },
    }, e.type ? `${e.text.trim()}…?` : e.text)));
    this.input = h('input', {
      class: 'fa-input', type: 'text', 'data-role': 'assistant-input', enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'sentences',
      spellcheck: true, placeholder: 'Ask me… (make my player move)', 'aria-label': 'Ask the Forge Assistant',
    }) as HTMLInputElement;
    const form = h('form', { class: 'fa-type', 'data-role': 'assistant-form', onsubmit: (e: Event) => { e.preventDefault(); this.sendTyped(); } },
      this.input,
      h('button', { type: 'button', class: 'fa-send', 'data-role': 'assistant-send', title: 'Send', 'aria-label': 'Send', onclick: () => this.sendTyped() }, '➤'));

    this.barText = h('span', { class: 'fa-bar-text' });
    this.bar = h('button', { type: 'button', class: 'fa-bar', 'data-role': 'assistant-bar', 'aria-label': 'Open the Forge Assistant' },
      h('span', { class: 'fa-bar-icon', 'aria-hidden': 'true' }, '🧭'), this.barText, h('span', { class: 'fa-dot', 'aria-hidden': 'true' }), h('span', { class: 'fa-bar-up', 'aria-hidden': 'true' }, '▴')) as HTMLButtonElement;
    const grip = h('div', { class: 'fa-grip', 'data-role': 'assistant-grip', title: 'Drag to make it bigger or smaller', 'aria-hidden': 'true' });
    this.root = h('section', { class: 'fa', 'data-role': 'assistant', 'data-size': 'closed', role: 'complementary', 'aria-label': 'Forge Assistant' },
      grip, this.bar, head, this.log, this.typing, this.quick, form);
    this.pill = h('button', { type: 'button', class: 'fa-pill', 'data-role': 'assistant-pill', title: 'Forge Assistant', 'aria-label': 'Open the Forge Assistant', onclick: () => this.show() },
      h('span', { 'aria-hidden': 'true' }, '🧭'), h('span', { class: 'fa-dot', 'aria-hidden': 'true' })) as HTMLButtonElement;
    this.pill.hidden = true;
    this.drag(grip, false);
    this.drag(this.bar, true);
    this.root.addEventListener('keydown', (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') this.minimise(); });
    document.body.append(this.root, this.pill);

    // (turned, or the keyboard up: laid out again)
    const later = (() => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(() => this.layout(), 120); }; })();
    window.addEventListener('resize', later);
    this.off.push(() => window.removeEventListener('resize', later));
    // (minimised: a tap anywhere may show or hide the room's tray -- another tab, a copy picked -- so it's measured again)
    const afterTap = () => { if (this.sizeNow === 'min') window.setTimeout(() => this.layout(), 80); };
    window.addEventListener('pointerup', afterTap);
    this.off.push(() => window.removeEventListener('pointerup', afterTap));
    const vv = (window as { visualViewport?: VisualViewport }).visualViewport;
    if (vv) {
      const kb = () => {
        const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        this.root.style.setProperty('--fa-kb', `${inset}px`);
      };
      vv.addEventListener('resize', kb);
      vv.addEventListener('scroll', kb);
      this.off.push(() => { vv.removeEventListener('resize', kb); vv.removeEventListener('scroll', kb); });
    }

    const self = this;
    this.handle = {
      show: (size) => self.show(size),
      minimise: () => self.minimise(),
      close: () => self.close(),
      toggle: () => self.toggle(),
      isOpen: () => self.sizeNow !== null,
      size: () => self.sizeNow,
      ask: (text) => self.ask(text),
      startWorkflow: (id, answers) => self.startWf(id, answers),
      refresh: () => self.refresh(),
      onSize: null,
      session: () => self.current,
      newChat: () => self.newChat(),
      why: () => self.talk.why ?? '',
      destroy: () => self.destroy(),
    };
    this.draw();
    this.layout();
  }

  // ------------------------------------------------------------
  // The conversation
  // ------------------------------------------------------------
  private keys(): string[] {
    const keys = safe(() => gameKeys(this.deps.project()), [] as string[]);
    return keys.length ? keys : ['game'];
  }

  private makeTalk(): Talk {
    const s = this.current;
    return {
      deps: this.deps,
      session: s,
      notes: this.sessions.notes(s),
      post: (m) => {
        this.sessions.add(s, m);
        if (s !== this.current) return;
        if (m.from === 'forge' && this.sizeNow !== 'half' && this.sizeNow !== 'full') this.unread++;
        this.draw();
      },
      save: () => { this.sessions.save(s); if (s === this.current) this.draw(); },
      beforeShow: () => this.minimise(),
      type: (text) => this.typeIn(text),
      now: this.now,
      readyParts: this.readyParts,
    };
  }

  useDeps(deps: AssistantDeps, readyParts?: ReadyParts) {
    this.deps = deps;
    this.talk.deps = deps;
    if (readyParts) { this.readyParts = readyParts; this.talk.readyParts = readyParts; }
    this.refresh();
  }

  /** One thing at a time: a request waits for the one before (a Review changes sheet may be open). */
  private work<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => { this.setBusy(1); return job(); }).finally(() => this.setBusy(-1));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private setBusy(d: number) {
    this.busy = Math.max(0, this.busy + d);
    this.typing.hidden = this.busy === 0;
    this.root.toggleAttribute?.('data-busy', this.busy > 0);
  }

  ask(text: string): Promise<void> {
    const t = text.trim();
    if (!t) return Promise.resolve();
    if (this.sizeNow !== 'half' && this.sizeNow !== 'full') this.show('half');
    return this.work(() => respond({ kind: 'text', text: t }, this.talk)).then(() => undefined);
  }

  startWf(id: string, answers?: Record<string, unknown>): Promise<void> {
    if (this.sizeNow !== 'half' && this.sizeNow !== 'full') this.show('half');
    const talk = this.talk;
    return this.work(async () => {
      const def = talk.deps.workflows.workflows().find((w) => w.id === id);
      if (!def) { talk.post({ from: 'forge', text: '✋ That workflow isn’t here.', at: this.now() }); return; }
      await startWorkflow(talk, def, { answers });
    });
  }

  private sendTyped() {
    const t = this.input.value.trim();
    if (!t) return;
    this.input.value = '';
    void this.ask(t);
  }

  private tap(m: ChatMessage, id: string) {
    const talk = this.talk;
    void this.work(() => respond({ kind: 'choice', message: m, id }, talk));
  }

  private pickMode(mode: WorkflowMode) {
    const talk = this.talk;
    void this.work(() => pickMode(talk, mode)).then(() => this.layout());
    this.layout();
  }

  /** Words put in the typing line to finish ("Where is "). */
  private typeIn(text: string) {
    if (this.sizeNow !== 'half' && this.sizeNow !== 'full') this.show('half');
    this.input.value = text;
    safe(() => this.input.focus(), undefined);
  }

  newChat() {
    this.current = this.sessions.fresh(this.keys(), this.current.mode);
    this.talk = this.makeTalk();
    this.draw();
  }

  private titleMenu(anchor: HTMLElement) {
    const n = this.sessions.all().length;
    menu(anchor, [
      { label: `${this.current.title || 'This conversation'} · ${this.current.messages.length} message${this.current.messages.length === 1 ? '' : 's'}`, action: () => {}, disabled: true },
      { label: '＋ New conversation', action: () => { this.newChat(); toast('🧭 A new conversation (the one before is kept)'); } },
      '-',
      { label: `Kept on this device · ${n} conversation${n === 1 ? '' : 's'} (the last ${MAX_SESSIONS})`, action: () => {}, disabled: true },
    ]);
  }

  /** "We were setting up … — carry on?": the first time it's shown with a workflow under way, or after a while. */
  private offerResume() {
    const s = this.current;
    const run = s.run;
    if (!run) return;
    const lastMsg = s.messages[s.messages.length - 1];
    if (lastMsg?.choices?.some((c) => c.id === 'wf.resume') && !lastMsg.choices.some((c) => c.picked)) return;
    const quiet = this.now() - (lastMsg?.at ?? 0);
    if (this.offeredFor === s.id && quiet < RESUME_AFTER_MS) return;
    if (this.busy) return;
    this.offeredFor = s.id;
    const def = safe(() => this.deps.workflows.workflows().find((d) => d.id === run.workflow), undefined);
    offerResume(this.talk, resumeLine(run, def, this.deps.project()));
  }

  // ------------------------------------------------------------
  // Sizes
  // ------------------------------------------------------------
  show(size?: AssistantSize) {
    const was = this.sizeNow;
    const s: AssistantSize = size ?? (was === 'half' || was === 'full' ? was : this.lastOpen);
    this.setSize(s);
    if (s !== 'min') this.unread = 0;
    if (was === null || was === 'min') this.offerResume();
    this.layout();
  }

  minimise() { this.setSize('min'); }
  close() { this.setSize(null); }
  toggle() { if (this.sizeNow === 'half' || this.sizeNow === 'full') this.close(); else this.show(); }

  private setSize(s: AssistantSize | null) {
    const was = this.sizeNow;
    if (was === s) { this.layout(); return; }
    const keepScroll = this.log.scrollTop;
    this.sizeNow = s;
    if (s === 'half' || s === 'full') { this.lastOpen = s; this.sessions.setLastSize(s); this.unread = 0; }
    this.layout();
    if (s === 'half' || s === 'full') this.log.scrollTop = was === 'half' || was === 'full' ? keepScroll : this.log.scrollHeight;
    safe(() => this.handle?.onSize?.(s), undefined);
  }

  /** Laid out for the screen as it is: a drawer or a sheet, its size, under the top bar / over the tabs. */
  private layout() {
    if (this.gone) return;
    const upright = safe(() => this.deps.upright(), false);
    const s = this.sizeNow;
    this.root.classList.toggle('fa-sheet', upright);
    this.root.classList.toggle('fa-drawer', !upright);
    this.root.setAttribute('data-size', s ?? 'closed');
    this.root.setAttribute('aria-hidden', String(s === null || (s === 'min' && !upright)));
    this.pill.hidden = !(s === 'min' && !upright);
    // (where the top bar ends, and how tall the tabs are, held upright)
    const top = safe(() => document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0, 0);
    if (top > 0) this.root.style.setProperty('--fa-top', `${Math.round(top)}px`); else this.root.style.removeProperty('--fa-top');
    const tabs = upright ? safe(() => document.querySelector('.portrait-tabs')?.getBoundingClientRect().height ?? 0, 0) : 0;
    this.root.style.setProperty('--fa-tabs', `${Math.round(tabs)}px`);
    // (minimised, it keeps clear of the room's tray of nodes and the picked copy's card along the bottom)
    const lift = s === 'min' ? this.bottomClear(tabs) : 0;
    this.root.style.setProperty('--fa-lift', `${lift}px`);
    this.pill.style.setProperty('--fa-lift', `${lift}px`);
    this.sizeBtn.textContent = s === 'full' ? '⤡' : '⤢';
    this.sizeBtn.setAttribute('aria-label', s === 'full' ? 'Half size' : 'Full screen');
    this.sizeBtn.title = s === 'full' ? 'Half size' : 'Full screen';
    const mode = this.current.mode;
    for (const b of this.modeBtns) b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode));
    const dot = this.unread > 0;
    for (const el of [this.pill, this.bar]) { if (dot) el.setAttribute('data-unread', String(this.unread)); else el.removeAttribute('data-unread'); }
    const lastForge = [...this.current.messages].reverse().find((m) => m.from === 'forge');
    this.barText.textContent = (lastForge?.text.split('\n')[0] ?? 'Ask me to build something…').slice(0, 120);
  }

  /** How far over the bottom of the screen (the tabs) the editor's own bottom controls reach: the stage's tray of
   *  nodes, the picked copy's card. */
  private bottomClear(tabs: number): number {
    const floor = window.innerHeight - tabs;
    let top = floor;
    for (const sel of BOTTOM_CONTROLS) {
      const r = safe(() => document.querySelector(sel)?.getBoundingClientRect() ?? null, null);
      if (r && r.height > 0 && r.bottom > floor - 140 && r.top < top) top = r.top;
    }
    return top < floor ? Math.round(floor - top + 6) : 0;
  }

  /** Upright: drag the handle (or the slim bar) between min, half and full; a tap on it opens or grows it. */
  private drag(el: HTMLElement, isBar: boolean) {
    el.addEventListener('pointerdown', (ev: Event) => {
      const e = ev as PointerEvent;
      if (!this.root.classList.contains('fa-sheet')) { if (isBar) this.show('half'); return; }
      const x0 = e.clientX, y0 = e.clientY;
      const h0 = this.root.getBoundingClientRect().height;
      let dragging = false, sideways = false;
      safe(() => el.setPointerCapture?.(e.pointerId), undefined);
      const move = (mv: Event) => {
        const m = mv as PointerEvent;
        const dx = m.clientX - x0, dy = m.clientY - y0;
        if (!dragging && !sideways) {
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) sideways = true;
          else if (Math.abs(dy) > 8) { dragging = true; this.root.classList.add('dragging'); if (this.sizeNow === 'min') this.setSize('half'); }
        }
        if (dragging) {
          const most = window.innerHeight;
          this.root.style.height = `${Math.max(48, Math.min(most, h0 - dy))}px`;
        }
      };
      const up = (u: Event) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        this.root.classList.remove('dragging');
        this.root.style.height = '';
        if (dragging) {
          const share = Math.max(0, h0 - ((u as PointerEvent).clientY - y0)) / Math.max(1, window.innerHeight);
          this.setSize(share < SNAP.min ? 'min' : share > SNAP.full ? 'full' : 'half');
          if (this.sizeNow !== 'min') this.unread = 0;
          this.layout();
        } else if (!sideways) {
          if (isBar || this.sizeNow === 'min') this.show('half');
          else this.show(this.sizeNow === 'full' ? 'half' : 'full');
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  refresh() {
    if (this.gone) return;
    const keys = this.keys();
    if (keys[0] !== this.current.game && !keys.includes(this.current.game)) {
      // (another game: its own conversation)
      this.current = this.sessions.current(keys, this.current.mode);
      this.talk = this.makeTalk();
      this.draw();
      if (this.sizeNow === 'half' || this.sizeNow === 'full') this.offerResume();
    } else if (keys[0] !== this.current.game) {
      // (the same game, kept in Your games for the first time: its conversation moves to its card)
      const s = this.sessions.current(keys, this.current.mode);
      if (s !== this.current) { this.current = s; this.talk = this.makeTalk(); this.draw(); }
    }
    this.layout();
  }

  destroy() {
    this.gone = true;
    for (const f of this.off.splice(0)) f();
    this.root.remove();
    this.pill.remove();
    if (open === this) open = null;
  }

  // ------------------------------------------------------------
  // Drawing the conversation
  // ------------------------------------------------------------
  /** New messages added, changed ones drawn again (a choice picked), the whole of it when it's another conversation. */
  private draw() {
    const msgs = this.current.messages;
    const atEnd = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40;
    const afresh = this.drawnFor !== this.current.id || this.drawn.length > msgs.length || this.drawn.some((d, i) => d.m !== msgs[i]);
    if (afresh) { this.log.replaceChildren(); this.drawn = []; this.drawnFor = this.current.id; }
    let added = false;
    msgs.forEach((m, i) => {
      const l = looks(m);
      const d = this.drawn[i];
      if (d && d.looks === l) return;
      const el = this.message(m);
      if (d) { d.el.replaceWith(el); this.drawn[i] = { m, looks: l, el }; }
      else { this.log.append(el); this.drawn.push({ m, looks: l, el }); added = true; }
    });
    this.quick.hidden = msgs.length > 0;
    if (added || afresh || atEnd) this.log.scrollTop = this.log.scrollHeight;
    this.layout();
  }

  private message(m: ChatMessage): HTMLElement {
    const picked = !!m.choices?.some((c) => c.picked);
    return h('div', { class: `fa-msg ${m.from}`, 'data-role': 'assistant-msg', 'data-from': m.from },
      h('div', { class: 'fa-bubble' }, m.text),
      m.changes?.length ? h('ul', { class: 'fa-changes', 'aria-label': 'What changed' }, m.changes.map((l) => h('li', { class: `fa-change${l.size === 'big' ? ' big' : ''}` },
        h('span', { class: 'fa-change-icon', 'aria-hidden': 'true' }, l.icon),
        h('span', { class: 'fa-change-text' }, l.text),
        l.size === 'big' && h('span', { class: 'fa-change-tag' }, 'new / removed')))) : null,
      m.choices?.length ? h('div', { class: `fa-choices${picked ? ' done' : ''}` }, m.choices.map((c) => {
        const pic = c.node ? safe(() => this.deps.nodePicture(c.node!), null) : null;
        return h('button', {
          type: 'button', class: `fa-choice${c.picked ? ' picked' : ''}`, 'data-role': 'assistant-choice', 'data-choice': c.id,
          'aria-pressed': c.picked ? 'true' : undefined, onclick: () => this.tap(m, c.id),
        },
        pic ? h('span', { class: 'fa-pic', 'aria-hidden': 'true' }, pic) : c.icon ? h('span', { class: 'fa-choice-icon', 'aria-hidden': 'true' }, c.icon) : null,
        h('span', { class: 'fa-choice-label' }, c.label),
        c.picked ? h('span', { class: 'fa-tick', 'aria-hidden': 'true' }, '✓') : null);
      })) : null);
  }
}
