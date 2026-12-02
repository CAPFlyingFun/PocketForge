// playtest/playtestSheet.ts
// ------------------------------------------------------------
// 🤖 THE PLAYTEST SHEET: the offline playtester (playtest/index.ts) for the maker. Which room (the one being made, or
// every room), how long each way of playing goes on, ▶ Run -- a line saying how far it is, ✕ Cancel -- and then what
// it found, problems first: each with 📍 Go there and its fix (changes, looked at first through the editor's Review
// changes; or a workflow to answer). Under them, what it did in each room (who it took as the player, how its controls
// work, how each way of playing went) and, always in sight, what it can't tell.
//
// It keeps nothing but the last report (until the page is closed), so the sheet opened again shows it. The project is
// only read: the playtest plays copies of it.
//
// Phone first: 430 × 932 held upright and 932 × 430 sideways; every control 36 px or more; text 13 px or more.
// ------------------------------------------------------------
import type { IssueWhere } from '../checker/types';
import type { Op } from '../ops/types';
import type { Project } from '../types';
import { h, mount, sheet } from '../ui';
import { LEVEL_WORDS, PLAY_SECONDS, PLAYTEST_LIMITS, STRATEGIES, playtest, type FindingLevel, type PlaytestFinding, type PlaytestReport } from './index';
import './playtest.css';

/** What the sheet needs from the editor. */
export interface PlaytestHooks {
  /** The project being made (only read: the playtest plays copies of it). */
  project(): Project;
  /** The room being edited (its id), offered as "This room"; left out or null: every room. */
  roomNow?(): string | null;
  /** 📍 Take the maker to where a finding is: where.room and where.node are ids, where.event an event's place in the node's list. */
  goTo(where: IssueWhere): void;
  /** 🔧 Apply a fix's changes the editor's way (Review changes when they're big, one undo step). True once applied. */
  fix(ops: Op[], label: string): Promise<boolean>;
  /** 🧭 Answer a workflow (fixes are workflows too: "pf.win-lose", "pf.player-controls"…). */
  workflow(id: string, answers?: Record<string, unknown>): void;
}

/** How long each way of playing goes on: the choices (game seconds). GAME TUNING. */
const LENGTHS = [10, PLAY_SECONDS, 60];

/** The last playtest, while the page is open: shown again when the sheet is. */
let last: { project: string; report: PlaytestReport; rooms: 'here' | 'all'; seconds: number; at: number } | null = null;

/** Where it was found, in words. */
const BY: Record<PlaytestFinding['by'], string> = {
  look: '🗺 on the map',
  probe: '🎮 trying the controls',
  still: '🧍 standing still',
  wander: '🎲 wandering',
  seek: '🧭 seeking',
};

/**
 * 🤖 Open the Playtest sheet. Returns its close().
 */
export function openPlaytest(hooks: PlaytestHooks): () => void {
  const p0 = hooks.project();
  const hereId = hooks.roomNow?.() ?? null;
  const rooms = p0.rooms?.length ? p0.rooms : [{ id: 'room-1', name: 'Room 1', scene: p0.scene ?? [] }];
  const here = hereId ? rooms.find((r) => r.id === hereId) ?? null : null;
  const kept = last && last.project === (p0.libraryId ?? p0.name) ? last : null;
  let pickRooms: 'here' | 'all' = kept?.rooms ?? (here ? 'here' : 'all');
  if (!here) pickRooms = 'all';
  let seconds = kept?.seconds ?? PLAY_SECONDS;
  let running: { aborted: boolean } | null = null;
  let report: PlaytestReport | null = kept?.report ?? null;

  const body = h('div', { class: 'ptest', 'data-role': 'playtest' });
  const close = sheet('🤖 Playtest', body, { wide: true, onClose: () => { if (running) running.aborted = true; } });

  // ---- the choices ----
  const chip = (on: boolean, role: string, label: string, onclick: () => void, title?: string) =>
    h('button', { type: 'button', class: 'ptest-chip' + (on ? ' on' : ''), 'data-role': role, 'aria-pressed': on ? 'true' : 'false', title, onclick }, label);
  const roomsRow = h('div', { class: 'ptest-chips' });
  const timeRow = h('div', { class: 'ptest-chips' });
  const drawChoices = () => {
    mount(roomsRow,
      here && chip(pickRooms === 'here', 'playtest-rooms-here', `🚪 This room · ${here.name}`, () => { pickRooms = 'here'; drawChoices(); }),
      chip(pickRooms === 'all', 'playtest-rooms-all', rooms.length === 1 ? `🚪 ${rooms[0].name}` : `🗺 Every room (${rooms.length})`, () => { pickRooms = 'all'; drawChoices(); }),
    );
    mount(timeRow, LENGTHS.map((s) => chip(seconds === s, `playtest-time-${s}`, `${s} s`, () => { seconds = s; drawChoices(); }, `Each way of playing goes on ${s} seconds of game time`)));
    for (const b of [...roomsRow.querySelectorAll('button'), ...timeRow.querySelectorAll('button')]) (b as HTMLButtonElement).disabled = !!running;
  };

  // ---- ▶ run, its progress, ✕ cancel ----
  const runBtn = h('button', { type: 'button', class: 'btn play ptest-run', 'data-role': 'playtest-run', onclick: () => void run() }, report ? '↻ Run again' : '▶ Run') as HTMLButtonElement;
  const cancelBtn = h('button', { type: 'button', class: 'btn ptest-cancel', 'data-role': 'playtest-cancel', hidden: true, onclick: () => { if (running) { running.aborted = true; cancelBtn.disabled = true; say.textContent = 'Stopping…'; } } }, '✕ Cancel') as HTMLButtonElement;
  const bar = h('i', { class: 'ptest-bar-fill' });
  const say = h('span', { class: 'ptest-progress-text', 'data-role': 'playtest-progress' }, '');
  const progress = h('div', { class: 'ptest-progress', hidden: true, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('div', { class: 'ptest-bar' }, bar), say);
  const results = h('div', { class: 'ptest-results', 'data-role': 'playtest-results' });

  mount(body,
    h('p', { class: 'ptest-intro' }, 'A bot plays your game with its own runtime — standing still, pressing keys at random, and going to each goal — and says what it finds. Your game isn’t changed.'),
    h('div', { class: 'ptest-row' }, h('span', { class: 'ptest-label' }, 'Play'), roomsRow),
    h('div', { class: 'ptest-row' }, h('span', { class: 'ptest-label' }, 'Each way'), timeRow),
    h('div', { class: 'ptest-go' }, runBtn, cancelBtn),
    progress,
    results,
  );
  drawChoices();
  draw();

  async function run() {
    if (running) return;
    const signal = { aborted: false };
    running = signal;
    runBtn.hidden = true;
    cancelBtn.hidden = false;
    cancelBtn.disabled = false;
    progress.hidden = false;
    bar.style.width = '0%';
    say.textContent = 'Starting…';
    drawChoices();
    mount(results);
    const p = hooks.project();
    try {
      report = await playtest(p, {
        rooms: pickRooms === 'here' && here ? [here.id] : undefined,
        seconds,
        signal,
        onProgress: (x) => {
          bar.style.width = `${Math.round(x.done * 100)}%`;
          progress.setAttribute('aria-valuenow', String(Math.round(x.done * 100)));
          if (!signal.aborted) say.textContent = x.text;
        },
      });
      last = { project: p.libraryId ?? p.name, report, rooms: pickRooms, seconds, at: Date.now() };
    } catch (err) {
      report = null;
      mount(results, h('p', { class: 'ptest-broke' }, `The playtest stopped: ${(err as Error)?.message ?? err}`));
    } finally {
      running = null;
      runBtn.hidden = false;
      runBtn.textContent = '↻ Run again';
      cancelBtn.hidden = true;
      progress.hidden = true;
      drawChoices();
    }
    if (report) draw();
  }

  // ---- what it found ----
  function draw() {
    if (!report) {
      mount(results, limits(null));
      return;
    }
    const r = report;
    const count = (lv: FindingLevel) => r.findings.filter((f) => f.level === lv).length;
    const parts = (['error', 'warning', 'tip'] as FindingLevel[]).map((lv) => ({ lv, n: count(lv) })).filter((x) => x.n);
    const summary = parts.length
      ? parts.map((x) => `${x.n} ${x.n === 1 ? LEVEL_WORDS[x.lv].one : LEVEL_WORDS[x.lv].many}`).join(' · ')
      : '✅ Nothing wrong found in what it played';
    mount(results,
      r.cancelled && h('p', { class: 'ptest-cancelled' }, '✕ Cancelled: here’s what it found until then.'),
      h('p', { class: 'ptest-summary' + (count('error') ? ' bad' : parts.length ? '' : ' ok'), 'data-role': 'playtest-summary' }, summary,
        h('span', { class: 'ptest-took' }, ` · took ${(r.ms / 1000).toFixed(1)} s`)),
      // (honest, in sight: what it did, and that it can't judge the fun)
      h('p', { class: 'ptest-honest' }, `${r.did} It can’t judge whether it’s fun.`),
      (['error', 'warning', 'tip'] as FindingLevel[]).map((lv) => {
        const list = r.findings.filter((f) => f.level === lv);
        if (!list.length) return null;
        return h('section', { class: 'ptest-group' },
          h('h3', { class: 'ptest-group-head' }, `${LEVEL_WORDS[lv].icon} ${list.length === 1 ? cap(LEVEL_WORDS[lv].one) : cap(LEVEL_WORDS[lv].many)} (${list.length})`),
          list.map((f) => card(f)));
      }),
      didDetails(r),
      limits(r),
    );
  }

  /** One finding: what, where it was found, 📍 Go there, its fix. */
  function card(f: PlaytestFinding): HTMLElement {
    const room = f.where.room ? rooms.find((x) => x.id === f.where.room)?.name : undefined;
    const acts = h('div', { class: 'ptest-acts' });
    const go = h('button', { type: 'button', class: 'btn small ptest-act', 'data-role': 'playtest-goto', onclick: () => { close(); hooks.goTo(f.where); } }, '📍 Go there');
    acts.append(go);
    const fx = f.fix;
    if (fx?.ops?.length) {
      const b = h('button', { type: 'button', class: 'btn small ptest-act ptest-fix', 'data-role': 'playtest-fix', onclick: async () => {
        b.disabled = true;
        let ok = false;
        try { ok = await hooks.fix(fx.ops!, fx.label); } catch { ok = false; }
        if (ok) { b.textContent = '✓ Done — ↻ run again to check'; el.classList.add('fixed'); } else b.disabled = false;
      } }, fx.label) as HTMLButtonElement;
      acts.append(b);
    } else if (fx?.workflow) {
      acts.append(h('button', { type: 'button', class: 'btn small ptest-act ptest-fix', 'data-role': 'playtest-workflow', onclick: () => { close(); hooks.workflow(fx.workflow!, fx.answers); } }, fx.label));
    }
    const el = h('div', { class: `ptest-card ${f.level}`, 'data-role': 'playtest-finding', 'data-id': f.id },
      h('div', { class: 'ptest-card-head' },
        h('span', { class: 'ptest-card-icon', 'aria-hidden': 'true' }, LEVEL_WORDS[f.level].icon),
        room && h('span', { class: 'ptest-tag' }, `🚪 ${room}`),
        h('span', { class: 'ptest-tag dim' }, `${BY[f.by]}${f.at !== undefined && f.by !== 'look' ? ` · ${f.at} s` : ''}`)),
      h('p', { class: 'ptest-card-text' }, f.text),
      acts);
    return el;
  }

  return close;
}

/** What it did in each room: the player, its controls, how each way went. */
function didDetails(r: PlaytestReport): HTMLElement {
  return h('details', { class: 'ptest-did', 'data-role': 'playtest-did', open: r.findings.length === 0 },
    h('summary', { class: 'ptest-sum' }, '▶ What it did'),
    h('p', { class: 'ptest-did-line' }, r.did),
    r.rooms.map((room) => h('div', { class: 'ptest-room' },
      h('div', { class: 'ptest-room-head' }, `🚪 ${room.name}`),
      h('div', { class: 'ptest-room-player' }, room.player ? `🎮 The player: ${room.player} — ${room.controls}` : `🎮 ${cap(room.controls)}`),
      h('ul', { class: 'ptest-runs' }, room.runs.map((run) => {
        const s = STRATEGIES.find((x) => x.id === run.strategy)!;
        return h('li', { class: `ptest-run-line ${run.outcome}` },
          h('b', null, `${s.icon} ${s.name}: `), run.words,
          run.frames > 0 && h('span', { class: 'ptest-ms' }, ` · ${run.msMean} ms a frame (${run.msMost} at most)`));
      })),
    )));
}

/** What it can't tell -- before a run, and with every report. */
function limits(r: PlaytestReport | null): HTMLElement {
  const lines = r?.limits ?? PLAYTEST_LIMITS;
  return h('details', { class: 'ptest-limits', 'data-role': 'playtest-limits', open: !r },
    h('summary', { class: 'ptest-sum' }, '▶ What it can’t tell'),
    h('ul', null, lines.map((l) => h('li', null, l))));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
