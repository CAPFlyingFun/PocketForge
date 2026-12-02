// progress/celebrate.ts
// ------------------------------------------------------------
// 🎉 A SMALL, QUICK CELEBRATION when something is earned: a pill just under the top of the screen --
//   ⚒️  +30 XP · +3 🪙
//       ⬆️ Level 3!
//       🏅 New badge: ⏱ First lesson                [See ›]
// -- in the worn celebration style (✨ sparkles, ⭐ rising stars, 🎊 confetti, 🐜 marching ants, or 🤫 quiet: no
// motion at all). It never blocks anything:
//   • it's gone by itself in a moment (SHORT_MS for XP alone, LONG_MS with a level or a badge, never more than
//     MOST_MS however much is earned meanwhile), and a tap on it puts it away at once;
//   • it covers only its own small strip, and never the editor's top bar (nor a tutorial's coach card along the top:
//     then it shows low, over the bottom tabs, clear of the toasts);
//   • NONE WHILE A GAME IS PLAYING: what's earned then waits, put together into one, until the game is stopped -- and
//     one showing when a game starts goes at once;
//   • progress off: nothing at all. The device asks for less motion: no motion (the pill alone).
// ------------------------------------------------------------
import './progress.css';
import { h } from '../ui';
import { playWatch } from '../tutorial/hooks';
import { COSMETIC_MAP, onEarned, progressOn, worn, type BadgeDef, type Earned } from './index';

/** XP alone shows this long (ms). GAME TUNING. */
export const SHORT_MS = 1600;
/** A level or a badge shows this long (ms). GAME TUNING. */
export const LONG_MS = 3000;
/** However much is earned while it shows, it's gone this long after it came (ms). GAME TUNING. */
export const MOST_MS = 5000;
/** While a game plays, what was earned is looked at again this often (ms). */
const WAIT_MS = 800;
/** How often a showing pill checks whether a game has started (ms). */
const TICK_MS = 250;

/** What the editor may set: where "See ›" goes (🏅 Your progress), and whether a game is being played now. */
export const celebrateHooks = {
  /** A tap on "See ›": 🏅 Your progress (fetched when first wanted; the editor may put its own way here). */
  openProgress: () => { void import('./progressScreen').then((m) => m.openProgress()); },
  /** True while a game is being played (▶ Play, or a tutorial's game): no celebration then. */
  playing: (): boolean => !!playWatch.game,
};

/** What one pill shows: everything earned since the last, put together. */
interface Summary { xp: number; coins: number; levelUp: number; level: number; badges: BadgeDef[]; style?: string; sample?: string }

let pending: Summary | null = null;
let waitTimer = 0;
let pill: HTMLElement | null = null;
let showing: Summary | null = null;
let shownAt = 0;
let hideAt = 0;
let tick = 0;

/** 🎉 Celebrate what was earned, from now on (the editor calls this once as it starts). Returns: stop. */
export function startCelebrations(): () => void {
  return onEarned((e) => celebrate(e));
}

/** 🎉 Celebrate one moment's earnings (nothing if progress is off, or nothing worth showing was earned). */
export function celebrate(e: Earned) {
  if (!progressOn() || !(e.xp || e.levelUp || e.badges.length)) return;
  const add: Summary = { xp: e.xp, coins: e.coins, levelUp: e.levelUp, level: e.level, badges: e.badges };
  // (showing already, and no game: the pill takes it in)
  if (pill && showing && !celebrateHooks.playing()) { show(merge(showing, add)); return; }
  pending = pending ? merge(pending, add) : add;
  flush();
}

/** ▶ Try a celebration style (the shop's "Try"): a sample pill in it. */
export function previewCelebration(styleId: string) {
  const c = COSMETIC_MAP[styleId];
  if (!c || c.kind !== 'celebration' || celebrateHooks.playing()) return;
  hide();
  show({ xp: 30, coins: 3, levelUp: 0, level: 0, badges: [], style: c.id, sample: `${c.show} ${c.name}` });
}

/** Put the pill away now (a tap on it does this). */
export function dismissCelebration() {
  hide();
}

function merge(a: Summary, b: Summary): Summary {
  return { xp: a.xp + b.xp, coins: a.coins + b.coins, levelUp: a.levelUp + b.levelUp, level: Math.max(a.level, b.level), badges: [...a.badges, ...b.badges] };
}

/** Show what's waiting -- unless a game is playing: then look again in a moment. */
function flush() {
  clearTimeout(waitTimer);
  if (!pending) return;
  if (typeof document === 'undefined') { pending = null; return; }
  if (celebrateHooks.playing()) { waitTimer = window.setTimeout(flush, WAIT_MS); return; }
  const s = pending;
  pending = null;
  show(s);
}

function show(s: Summary) {
  const now = Date.now();
  const fresh = !pill;
  if (fresh) shownAt = now;
  showing = s;
  const big = s.levelUp > 0 || s.badges.length > 0;
  hideAt = Math.min(shownAt + MOST_MS, Math.max(hideAt, now + (big ? LONG_MS : SHORT_MS)));
  const style = s.style ?? worn('celebration').id;
  const quiet = style === 'celebration.quiet';
  const lines: (HTMLElement | false)[] = [
    s.levelUp > 0 && h('span', { class: 'pg-cele-line' }, `⬆️ Level ${s.level}!`),
    ...s.badges.slice(0, 2).map((b) => h('span', { class: 'pg-cele-line' }, `🏅 New badge: ${b.icon} ${b.name}`)),
    s.badges.length > 2 && h('span', { class: 'pg-cele-line' }, `…and ${s.badges.length - 2} more badge${s.badges.length - 2 === 1 ? '' : 's'}`),
    !!s.sample && h('span', { class: 'pg-cele-line' }, s.sample),
  ];
  // (a tutorial's coach card along the top -- "⭐ Lesson done" -- is left in view: the pill goes low instead)
  const low = !!document.querySelector('.tut-card.top');
  const el = h('div', {
    class: `pg-cele pg-style-${style.replace('celebration.', '')}${low ? ' low' : ''}${fresh && !quiet ? ' enter' : ''}`,
    role: 'status', 'aria-live': 'polite', 'data-role': 'progress-celebration', title: 'Tap to close',
    onpointerdown: (e: Event) => { if (!(e.target as HTMLElement).closest('.pg-cele-see')) hide(); },
  },
    h('span', { class: 'pg-cele-icon', 'aria-hidden': 'true' }, worn('icon').show),
    h('span', { class: 'pg-cele-text' },
      h('span', { class: 'pg-cele-sum' }, h('b', null, s.xp ? `+${s.xp} XP` : 'Well done!'), s.coins ? ` · +${s.coins} 🪙` : ''),
      lines),
    big && !s.sample && h('button', {
      class: 'pg-cele-see', 'data-role': 'progress-celebration-see', 'aria-label': 'See your progress',
      onclick: () => { hide(); celebrateHooks.openProgress(); },
    }, 'See ›'),
    // (fresh only: merged in, the pill doesn't burst again)
    fresh && !quiet && effects(style),
  );
  if (pill) pill.replaceWith(el); else document.body.appendChild(el);
  pill = el;
  clearInterval(tick);
  tick = window.setInterval(() => { if (celebrateHooks.playing() || Date.now() >= hideAt) hide(); }, TICK_MS);
}

function hide() {
  clearInterval(tick);
  tick = 0;
  const el = pill;
  pill = null;
  showing = null;
  hideAt = 0;
  if (!el) return;
  el.classList.add('leave');
  window.setTimeout(() => el.remove(), 200);
  // (anything earned meanwhile, while a game played, waits its turn)
  if (pending) waitTimer = window.setTimeout(flush, 250);
}

/** The style's little burst: a few spans that animate once (CSS), never in the way of a tap. */
function effects(style: string): HTMLElement {
  const fx = h('span', { class: 'pg-fx', 'aria-hidden': 'true' });
  const put = (n: number, make: (i: number) => HTMLElement) => { for (let i = 0; i < n; i++) { const s = make(i); s.style.setProperty('--i', String(i)); fx.append(s); } };
  switch (style) {
    case 'celebration.stars': put(5, () => h('span', { class: 'pg-fx-star' }, '⭐')); break;
    case 'celebration.confetti': put(14, (i) => h('span', { class: 'pg-fx-bit', style: { background: CONFETTI[i % CONFETTI.length] } })); break;
    case 'celebration.bugs': put(3, () => h('span', { class: 'pg-fx-ant' }, '🐜')); break;
    default: put(6, () => h('span', { class: 'pg-fx-spark' }, '✨'));
  }
  return fx;
}
/** Confetti's colours. */
const CONFETTI = ['#ffd54a', '#3d8bff', '#3ccf7a', '#ff5a6a', '#a066ff', '#ff8a3d'];
