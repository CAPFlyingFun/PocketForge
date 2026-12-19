// home/homeScreen.ts
// ------------------------------------------------------------
// 🏠 HOME: your games, and how to start or learn one -- full screen over the editor (File › 🏠 Home, or a tap on
// ⚒️ PocketForge). The editor still opens straight into the last game; Home is a step aside, ✕ goes back.
//
//   ┌ ⚒️ Home ─────────────────────────────────── 📸 Snapshots   ✕ Back to Bug Catcher ┐
//   │ Your games · 4                                                       📂 Open .zip │
//   │ [＋ New game] [🖼 Bug Catcher ● Open] [🖼 Ant Bag Battle] [🖼 Platformer] …    →   │
//   │ 🎓 Learn · two-minute lessons                                        🎓 Academy ▸ │
//   │ [🚀 Turn & thrust · 2 min] [🍎 Catch it · 2 min] …                             →   │
//   │ 🧩 Templates · a small working game to change                                     │
//   │ [🛡 Tank battle] [🏃 Platformer] [🏎 Racer] [🗼 Tower defense] … samples …     →   │
//   └───────────────────────────────────────────────────────────────────────────────────┘
// A game: its first room's picture, its name, "edited 2 h ago", ⋯ (Rename, Duplicate, Export .zip, Delete with ↶ Undo).
// Held sideways the rows scroll sideways; held upright your games are a grid, two across; on a big screen they wrap.
// Big targets (44 px and more), clear of the notch and the home bar. Nothing here is ever locked.
// ------------------------------------------------------------
import { progressChip } from '../progress/progressScreen';
import './home.css';
import type { Project } from '../types';
import antScoutData from '../templates-data/ant-scout.json';
import { h, menu, toast } from '../ui';
import { state } from '../editor/state';
import { bugCatcher } from '../sample';
import { TEMPLATES } from '../samples/templates';
import { tankBattle } from '../samples/tankBattle';
import { machineBattle } from '../samples/machineBattle';
import { antBag } from '../samples/antBag';
import { antTrail } from '../samples/antTrail';
import { antFarm } from '../samples/antFarm';
import { featureDemos } from '../samples/features';
import { TUTORIALS } from '../tutorial/engine';
import { agoText, sizeText, type GameCard } from './library';
import {
  currentGameId, deleteGame, duplicateGame, exportZip, finishDeletes, homeHooks, homeStatus, importZip, keepNote, keepNow,
  listGames, newBlank, newGame, onHomeChange, openGame, renameGame, storageUse, undoDelete, type LessonCard,
} from './homeLink';

/** How long ↶ Undo is offered after a delete (ms). GAME TUNING. */
export const UNDO_MS = 6000;

/** What a game can be started from: the templates (as File › New from template has them), then the samples. */
interface Starter { icon: string; name: string; about: string; make: () => Project; sample?: boolean }
const STARTERS: Starter[] = [
  { icon: '🤖', name: 'Machine battle', about: 'Build a battle machine from parts in the garage, pick a pilot card, then fight: saws dig the ground, ⚡ fires your power.', make: machineBattle },
  { icon: '🛡', name: 'Tank battle', about: 'Steer the tank with the left stick, aim its turret with the right; enemy tanks patrol and attack.', make: tankBattle },
  ...TEMPLATES,
  { icon: '🐜', name: 'Bug Catcher', about: 'A joystick ant catching bugs: spawning, touching, score and game over, all blocks.', make: bugCatcher, sample: true },
  { icon: '🐜', name: 'Ant Scout', about: 'Backyard, Park, House and Underground: forage, survive, find the gem.', make: () => structuredClone(antScoutData) as unknown as Project, sample: true },
  { icon: '🎒', name: 'Ant Bag Battle', about: 'Buy ants, drag one onto another to merge them; the commander throws them at waves of spiders.', make: antBag, sample: true },
  { icon: '🐜', name: 'Ant Trail', about: 'Ants wander, carry food home, flock and change states; a playable queen.', make: antTrail, sample: true },
  { icon: '🐜', name: 'Ant Farm', about: 'TRADDOMIUM’s 3D ants walked by Bug motion; the queen raises workers.', make: antFarm, sample: true },
  { icon: '🧪', name: 'Feature demos', about: 'Short rooms, one a feature: sounds, alarms, paths, tiles, a camera, 3D, stories.', make: featureDemos, sample: true },
];

let root: HTMLElement | null = null;
let cleanup: (() => void) | null = null;
/** (the last list read: drawn at once next time, then brought up to date) */
let lastCards: GameCard[] = [];
/** 📱 Held upright, your games show the newest few (3 rows, ＋ New game among them) and the rest on a tap, so 🎓 Learn
 *  and 🧩 Templates stay a short scroll away however many games there are. GAME TUNING. */
export const UPRIGHT_CELLS = 6;
/** (▾ Show all pressed: until Home is closed) */
let allGames = false;

export const homeIsOpen = () => !!root;

/** 🏠 Open Home (the open game kept first, so its card is as it is now). */
export function openHome() {
  if (root) return;
  allGames = false;
  const backLabel = h('span', { class: 'home-btn-label' });
  const back = h('button', { class: 'home-btn primary home-back', onclick: () => closeHome() }, '✕', backLabel) as HTMLButtonElement;
  const top = h('header', { class: 'home-top' },
    h('span', { class: 'home-logo', 'aria-hidden': 'true' }, '⚒️'),
    h('h1', { class: 'home-title' }, 'Home'),
    h('span', { class: 'spacer' }),
    progressChip(),
    h('button', { class: 'home-btn', 'aria-label': 'Packs', 'data-role': 'home-packs', title: '📦 Packs from PocketForge: starter mechanics, more words, kept up to date', onclick: () => homeHooks.openPacks() }, '📦', h('span', { class: 'home-btn-label' }, ' Packs')),
    h('button', { class: 'home-btn', 'aria-label': 'My Library', 'data-role': 'home-library', title: '📚 My Library: mechanics, Say it commands, workflows and packs kept on this device', onclick: () => homeHooks.openLibrary() }, '📚', h('span', { class: 'home-btn-label' }, ' Library')),
    h('button', { class: 'home-btn', 'aria-label': 'Snapshots', title: '📸 Snapshots: earlier versions kept on this device', onclick: () => homeHooks.openSnapshots() }, '📸', h('span', { class: 'home-btn-label' }, ' Snapshots')),
    back,
  );
  const body = h('div', { class: 'home-scroll' });
  const el = h('div', { class: 'home', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Home: your games' }, top, body);
  root = el;
  document.body.appendChild(el);

  let drawing = 0;
  const draw = async () => {
    const mine = ++drawing;
    paint(lastCards);
    const cards = await listGames();
    if (mine !== drawing || root !== el) return;
    lastCards = cards;
    paint(cards);
  };
  const paint = (cards: GameCard[]) => {
    const name = state.project.name || 'your game';
    back.setAttribute('aria-label', `Back to ${name}`);
    backLabel.textContent = ` Back to ${name}`;
    // (where it was scrolled to stays where it was)
    const keep = { y: body.scrollTop, rows: [...body.querySelectorAll<HTMLElement>('[data-row]')].map((r) => [r.dataset.row, r.scrollLeft] as const) };
    body.replaceChildren(gamesSection(cards), learnSection(), startersSection(), foot(cards));
    body.scrollTop = keep.y;
    for (const [k, x] of keep.rows) { const r = body.querySelector<HTMLElement>(`[data-row="${k}"]`); if (r) r.scrollLeft = x; }
  };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void draw(), 150); };
  const offChange = onHomeChange(later);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.querySelector('.sheet-backdrop, .menu-backdrop')) closeHome();
    // (the editor's own keys -- ↶ Ctrl/⌘+Z, 🔍 / -- listen on window, after this: not under Home)
    else if (e.ctrlKey || e.metaKey || e.key === '/') e.stopPropagation();
  };
  document.addEventListener('keydown', onKey);
  cleanup = () => { offChange(); clearTimeout(timer); document.removeEventListener('keydown', onKey); };
  void draw();
  void keepNow('home').then(later);
}

/** ✕ Back to the editor. */
export function closeHome() {
  cleanup?.();
  cleanup = null;
  root?.remove();
  root = null;
}

/** While something is being opened: the screen waits (no second tap starts a second one). */
async function busy<T>(work: () => Promise<T>): Promise<T> {
  root?.classList.add('busy');
  try { return await work(); } finally { root?.classList.remove('busy'); }
}

// ============================================================
// 🎮 Your games
// ============================================================

function gamesSection(cards: GameCard[]): HTMLElement {
  const st = homeStatus();
  const open = currentGameId();
  const tut = state.project.tutorial ? TUTORIALS.find((t) => t.id === state.project.tutorial!.id) : undefined;
  const list: HTMLElement[] = [newCard()];
  if (state.project.tutorial) list.push(tutorialCard(tut?.title ?? state.project.name, tut?.icon));
  if (st.available) list.push(...cards.map((c) => gameCard(c, c.id === open)));
  else if (!state.project.tutorial) list.push(looseCard());
  return h('section', { class: 'home-sec' },
    h('div', { class: 'home-sec-head' },
      h('h2', { class: 'home-sec-title' }, 'Your games'),
      st.available && h('span', { class: 'home-sec-note' }, `${cards.length}`),
      h('span', { class: 'spacer' }),
      h('button', { class: 'home-link', title: 'Open a game saved as a .zip (File › Save project, or another device)', onclick: () => {
        // (with no library, the .zip takes the open game's place: asked first, as File › Open project would)
        if (!homeStatus().available && !confirm(`Open a .zip in place of this game? ${keepNote()}`)) return;
        void busy(importZip).then((ok) => { if (ok) closeHome(); });
      } }, '📂 Open .zip')),
    st.ready && !st.available && h('div', { class: 'home-note warn' }, `⚠️ ${st.why.replace(/ \(.*\)$/, '')} Your game is still saved as you go, and 💾 File › Save project (.zip) keeps a copy you can open anywhere.`),
    st.full && h('div', { class: 'home-note warn' }, `📵 This device is full: “${state.project.name}”’s newest changes aren’t in Your games yet (it’s still saved as you go). Delete games you don’t need (⋯ › 🗑 Delete) to make room.`),
    h('div', { class: 'home-games' + (allGames ? '' : ' capped'), 'data-row': 'games' }, list),
    // (📱 upright only -- home.css: held sideways the row scrolls, on a big screen it wraps)
    list.length > UPRIGHT_CELLS && h('button', { class: 'home-link home-all-games', 'aria-expanded': String(allGames), onclick: (e: Event) => {
      allGames = !allGames;
      const b = e.currentTarget as HTMLButtonElement, grid = b.previousElementSibling as HTMLElement | null;
      grid?.classList.toggle('capped', !allGames);
      b.setAttribute('aria-expanded', String(allGames));
      b.textContent = allGames ? 'Show fewer ▴' : `Show all ${cards.length} games ▾`;
    } }, allGames ? 'Show fewer ▴' : `Show all ${cards.length} games ▾`),
  );
}

/** ＋ New game: the ways to start (empty, ⚡ Quick Create from a few questions, with the assistant, a template, the
 *  Academy, a .zip, 🤖 with AI when it's set up). */
function newCard(): HTMLElement {
  return h('button', { class: 'home-card home-new', 'data-role': 'home-new', onclick: () => openNewWays() },
    h('span', { class: 'home-new-plus', 'aria-hidden': 'true' }, '＋'),
    h('b', { class: 'home-name' }, 'New game'),
    h('span', { class: 'home-when' }, 'empty, ⚡ quick, a template…'));
}

function openNewWays() {
  void import('../create/newProject').then(({ openNewProject }) => openNewProject({
    open: async (p) => { await startNew(() => newGame(p), `${p.name}: tap ▶ Play`); },
    scratch: () => void startNew(() => newBlank()).then((ok) => { if (ok) homeHooks.gameBasics(); }),
    assistant: () => { void startNew(() => newBlank()).then(() => homeHooks.openAssistant()); },
    templates: () => { document.querySelector<HTMLElement>('[data-row="starters"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    academy: () => { closeHome(); homeHooks.openAcademy(); },
    importZip: () => {
      if (!homeStatus().available && !confirm(`Open a .zip in place of this game? ${keepNote()}`)) return;
      void busy(importZip).then((ok) => { if (ok) closeHome(); });
    },
    aiReady: () => homeHooks.aiReady(),
    ai: () => { void startNew(() => newBlank()).then(() => homeHooks.openAssistant('Make me a game')); },
  }));
}

/** A new game, from Home: with no library the one open is replaced, so it's asked first (as File › New asks). */
async function startNew(make: () => Promise<boolean>, said?: string): Promise<boolean> {
  if (!homeStatus().available && !confirm(`Start a new game? ${keepNote()}`)) return false;
  const ok = await busy(make);
  if (!ok) return false;
  closeHome();
  if (said) toast(said, 1800);
  return true;
}

/** One of your games. */
function gameCard(c: GameCard, isOpen: boolean): HTMLElement {
  const more = h('button', { class: 'home-more', 'aria-label': `More for ${c.name}`, title: 'Rename, duplicate, export, delete',
    onclick: (e: Event) => { e.stopPropagation(); cardMenu(more, c, isOpen); } }, '⋯') as HTMLButtonElement;
  return h('div', { class: 'home-card' + (isOpen ? ' open' : ''), 'data-game': c.id },
    h('button', { class: 'home-card-go', 'aria-label': isOpen ? `${c.name}, open now: back to it` : `Open ${c.name}`,
      onclick: () => void go(c, isOpen) },
      picture(c.picture, c.colour, c.icon, isOpen),
      h('span', { class: 'home-card-text' },
        h('b', { class: 'home-name' }, c.name),
        h('span', { class: 'home-when' }, `edited ${agoText(c.updated)}`))),
    more);
}

function picture(src: string | undefined, colour: string | undefined, icon: string | undefined, isOpen: boolean) {
  return h('span', { class: 'home-pic', style: { background: colour || '#2d3a2e' } },
    src ? h('img', { src, alt: '', decoding: 'async', draggable: false }) : h('span', { class: 'home-pic-icon', 'aria-hidden': 'true' }, icon || '🎮'),
    isOpen && h('span', { class: 'home-badge' }, '● Open'));
}

/** The game open in the editor when there's no library to list it. */
function looseCard(): HTMLElement {
  return h('div', { class: 'home-card open' },
    h('button', { class: 'home-card-go', 'aria-label': `${state.project.name}, open now: back to it`, onclick: () => closeHome() },
      picture(undefined, state.project.settings?.background, '🎮', true),
      h('span', { class: 'home-card-text' }, h('b', { class: 'home-name' }, state.project.name), h('span', { class: 'home-when' }, 'open now'))));
}

/** A tutorial in progress: its game is the Academy's, not one of yours. */
function tutorialCard(title: string, icon?: string): HTMLElement {
  return h('button', { class: 'home-card home-tut', 'aria-label': `${title} tutorial: back to it`, onclick: () => closeHome() },
    h('span', { class: 'home-pic home-pic-tut' }, h('span', { class: 'home-pic-icon', 'aria-hidden': 'true' }, icon ?? '🎓'), h('span', { class: 'home-badge' }, '🎓 Tutorial')),
    h('span', { class: 'home-card-text' }, h('b', { class: 'home-name' }, title), h('span', { class: 'home-when' }, 'in progress — back to it')));
}

async function go(c: GameCard, isOpen: boolean) {
  if (isOpen) { closeHome(); return; }
  const ok = await busy(() => openGame(c.id));
  if (!ok) return;
  closeHome();
  toast(`🎮 ${c.name}`, 1400);
}

function cardMenu(anchor: HTMLElement, c: GameCard, isOpen: boolean) {
  menu(anchor, [
    { label: `${sizeText(c.size)} · made ${new Date(c.created).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`, action: () => {}, disabled: true },
    { label: '✏️ Rename…', action: () => {
      const n = prompt('Name of this game:', c.name)?.trim();
      if (n && n !== c.name) void renameGame(c.id, n);
    } },
    { label: '⧉ Duplicate', action: () => void duplicateGame(c.id).then((copy) => { if (copy) toast(`⧉ Made “${copy.name}”`, 1800); }) },
    { label: '💾 Export .zip', action: () => void exportZip(c.id) },
    '-',
    { label: '🗑 Delete…', danger: true, action: () => void remove(c, isOpen) },
  ]);
}

async function remove(c: GameCard, isOpen: boolean) {
  if (!confirm(`Delete “${c.name}”?${isOpen ? ' It’s open now: another game opens in its place.' : ''} (You can undo it for a few seconds.)`)) return;
  const r = await busy(() => deleteGame(c.id));
  if (!r) return;
  if (r.undo) undoBar(c);
  else toast(`🗑 “${c.name}” deleted for good (no room was left to keep it for undo)`, 3500);
}

let undoEl: HTMLElement | null = null;
/** ↶ Undo, for a few seconds (over Home and the editor alike: it stays if Home is closed). */
function undoBar(c: GameCard) {
  undoEl?.remove();
  let timer = 0;
  const bar = h('div', { class: 'home-undo', role: 'status' },
    h('span', { class: 'home-undo-text' }, `🗑 “${c.name}” deleted`),
    h('button', { class: 'home-btn', onclick: async () => {
      clearTimeout(timer);
      bar.remove();
      if (await undoDelete(c.id)) toast(`↶ “${c.name}” is back`, 1600);
    } }, '↶ Undo'));
  undoEl = bar;
  document.body.appendChild(bar);
  timer = window.setTimeout(() => { bar.remove(); if (undoEl === bar) undoEl = null; void finishDeletes(UNDO_MS); }, UNDO_MS);
}

// ============================================================
// 🎓 Learn, and 🧩 Templates
// ============================================================

function learnSection(): HTMLElement {
  let lessons: LessonCard[] = [];
  try { lessons = homeHooks.lessons() ?? []; } catch { /* (none) */ }
  return h('section', { class: 'home-sec' },
    h('div', { class: 'home-sec-head' },
      h('h2', { class: 'home-sec-title' }, '🎓 Learn'),
      h('span', { class: 'home-sec-note' }, 'two-minute lessons'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'home-link', title: 'The Academy: whole games, step by step', onclick: () => { closeHome(); homeHooks.openAcademy(); } }, '🎓 Academy ▸')),
    h('div', { class: 'home-row', 'data-row': 'learn' },
      lessons.length
        ? lessons.map((l) => tile(l.icon, l.title, l.about, `⏱ ${l.minutes} min`, () => { closeHome(); homeHooks.openLesson(l.id); }))
        : [h('p', { class: 'home-empty' }, 'Two-minute lessons are on their way. The 🎓 Academy’s whole games are open now — every one, from the first day.')]),
  );
}

function startersSection(): HTMLElement {
  return h('section', { class: 'home-sec' },
    h('div', { class: 'home-sec-head' },
      h('h2', { class: 'home-sec-title' }, '🧩 Templates'),
      h('span', { class: 'home-sec-note' }, 'a small working game to change')),
    h('div', { class: 'home-row', 'data-row': 'starters' },
      STARTERS.map((s) => tile(s.icon, s.name, s.about, s.sample ? 'sample' : '', () => void startNew(() => newGame(s.make()), `${s.icon} ${s.name}: tap ▶ Play`)))),
  );
}

/** A lesson or a template: a tile in its row. */
function tile(icon: string, title: string, about: string, tag: string, onclick: () => void): HTMLElement {
  return h('button', { class: 'home-tile', onclick },
    h('span', { class: 'home-tile-head' },
      h('span', { class: 'home-tile-ico', 'aria-hidden': 'true' }, icon),
      h('b', { class: 'home-tile-name' }, title)),
    h('span', { class: 'home-tile-about' }, about),
    tag && h('span', { class: 'home-tag' }, tag));
}

function foot(cards: GameCard[]): HTMLElement {
  const line = h('p', { class: 'home-foot' });
  if (!homeStatus().available) return line;
  const total = cards.reduce((n, c) => n + c.size, 0);
  line.textContent = `Kept on this device · ${cards.length} game${cards.length === 1 ? '' : 's'} · ${sizeText(total)}`;
  void storageUse().then((u) => {
    if (u && u.quota > 0 && u.quota < 1e15) line.textContent += ` · about ${sizeText(Math.max(0, u.quota - u.usage))} free`;
  });
  return line;
}
