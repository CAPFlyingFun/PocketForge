// progress/progressScreen.ts
// ------------------------------------------------------------
// 🏅 YOUR PROGRESS: a sheet over the editor (or Home) --
//   ┌ 🏅 Your progress ───────────────────────────────── ✕ ┐
//   │ ⚒️  Level 4                                 🪙 85     │
//   │     ████████████░░░░░░░  120 / 140 XP to level 5     │
//   │ Creator progress ………………………………………………… [ ON ]       │
//   │ Just for fun, and only looks: everything is open.   │
//   │ 🏅 Badges · 7 of 30   (earned, then still to earn,   │
//   │                         each with how, and how far) │
//   │ 🪙 Shop  [🎨 Accent] [🌓 Theme] [🙂 Icon] [🎉 Party]  │
//   │   ● Teal 30 🪙 [Buy]   ● Purple ✓ [Wear] …           │
//   │ ✨ How XP is earned ▸                                │
//   │ ↺ Start over…                                       │
//   └──────────────────────────────────────────────────────┘
// Off: only the switch and the line saying everything is open -- nothing counted, nothing shown.
// Phone first: 430 × 932 upright (two badges across), 932 × 430 sideways (the sheet scrolls); targets 40 px and more.
// ------------------------------------------------------------
import './progress.css';
import { h, sheet, toast } from '../ui';
import { previewCelebration } from './celebrate';
import {
  BADGES, COSMETICS, COSMETIC_KINDS, MOMENTS, MOMENT_IDS, badgeState, buy, onProgressChange, readProgress, setProgressOn,
  startOver, wear, type BadgeDef, type Cosmetic, type CosmeticKind, type ProgressView,
} from './index';

/** The line that says rewards never lock anything (on the screen whether progress is on or off). */
export const OPEN_LINE = 'Just for fun, and only looks: every feature, lesson, tutorial, template, import, export and save is free and open — with progress on or off.';

/** The shop's kind shown last (kept while the page is open). */
let shopKind: CosmeticKind = 'accent';

/** 🏅 Open Your progress. Returns: close it. */
export function openProgress(): () => void {
  const body = h('div', { class: 'pg', 'data-role': 'progress-screen' });
  const draw = () => {
    const p = readProgress();
    body.replaceChildren(
      head(p),
      switchRow(p),
      h('p', { class: 'pg-open' }, OPEN_LINE),
      // (off: nothing shown but the switch, the line above and the foot)
      ...(p.on ? [badgesSection(), shopSection(p), howSection()] : []),
      foot(p),
    );
  };
  // (anything earned, bought or switched -- here or elsewhere -- is shown at once)
  const off = onProgressChange(draw);
  draw();
  return sheet('🏅 Your progress', body, { wide: true, onClose: off });
}

/**
 * 🏅 A small button for Home's own top bar (never the editor's): your icon and level; a tap opens Your progress.
 * Hidden while progress is off; it keeps itself up to date while it's on the page.
 */
export function progressChip(): HTMLButtonElement {
  const el = h('button', { class: 'pg-chip', 'data-role': 'progress-chip', onclick: () => openProgress() }) as HTMLButtonElement;
  const draw = () => {
    const p = readProgress();
    el.hidden = !p.on;
    el.setAttribute('aria-label', `Your progress: level ${p.level.level}`);
    el.title = `🏅 Your progress: level ${p.level.level}, ${p.coins} Forge Coins`;
    el.replaceChildren(h('span', { 'aria-hidden': 'true' }, p.wearing.icon.show), h('span', { class: 'pg-chip-lv' }, ` Lv ${p.level.level}`));
  };
  const off = onProgressChange(() => { if (!el.isConnected) { off(); return; } draw(); });
  draw();
  return el;
}

// ============================================================
// The parts
// ============================================================

function head(p: ProgressView): HTMLElement {
  if (!p.on) {
    return h('div', { class: 'pg-head off' },
      h('span', { class: 'pg-avatar', 'aria-hidden': 'true' }, '💤'),
      h('div', { class: 'pg-head-main' },
        h('b', { class: 'pg-level' }, 'Progress is off'),
        h('span', { class: 'pg-dim' }, 'Nothing is counted, shown or celebrated. What you earned before is kept for if you switch it back on.')));
  }
  const lv = p.level;
  return h('div', { class: 'pg-head' },
    h('span', { class: 'pg-avatar', 'aria-hidden': 'true' }, p.wearing.icon.show),
    h('div', { class: 'pg-head-main' },
      h('div', { class: 'pg-head-row' },
        h('b', { class: 'pg-level' }, `Level ${lv.level}`),
        h('span', { class: 'spacer' }),
        h('span', { class: 'pg-coins', 'data-role': 'progress-coins', title: 'Forge Coins: they buy looks in the shop below' }, `🪙 ${p.coins}`)),
      bar(lv.into, lv.need, `${lv.into} of ${lv.need} XP to level ${lv.level + 1}`),
      h('span', { class: 'pg-dim' }, `${lv.into} / ${lv.need} XP to level ${lv.level + 1} · ${p.xp} XP in all`)));
}

/** A bar for how far something is. */
function bar(have: number, need: number, label: string): HTMLElement {
  const share = need > 0 ? Math.max(0, Math.min(1, have / need)) : 1;
  return h('span', { class: 'pg-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(need), 'aria-valuenow': String(Math.min(have, need)), 'aria-label': label },
    h('span', { class: 'pg-bar-fill', style: { width: `${Math.round(share * 1000) / 10}%` } }));
}

/** 🔘 The ON / OFF switch. */
function switchRow(p: ProgressView): HTMLElement {
  return h('div', { class: 'pg-switch-row' },
    h('span', { class: 'pg-switch-text' },
      h('b', null, 'Creator progress'),
      h('span', { class: 'pg-dim' }, 'XP, badges, Forge Coins and celebrations')),
    h('button', {
      class: 'pg-switch' + (p.on ? ' on' : ''), role: 'switch', 'aria-checked': String(p.on), 'data-role': 'progress-switch',
      'aria-label': 'Creator progress', onclick: () => { setProgressOn(!p.on); toast(p.on ? '🏅 Progress off: nothing is counted or shown' : '🏅 Progress on', 1800); },
    }, h('span', { class: 'pg-switch-knob', 'aria-hidden': 'true' }), p.on ? 'ON' : 'OFF'));
}

// ------------------------------------------------------------
// 🏅 Badges
// ------------------------------------------------------------

function badgesSection(): HTMLElement {
  const states = BADGES.map((b) => ({ b, s: badgeState(b) }));
  const got = states.filter((x) => x.s.earned !== null).sort((a, z) => (z.s.earned ?? 0) - (a.s.earned ?? 0));
  const toEarn = states.filter((x) => x.s.earned === null).sort((a, z) => z.s.have / z.s.need - a.s.have / a.s.need);
  return h('section', { class: 'pg-sec', 'data-role': 'progress-badges' },
    h('h3', { class: 'pg-sec-title' }, `🏅 Badges · ${got.length} of ${BADGES.length}`),
    got.length
      ? h('div', { class: 'pg-grid' }, got.map(({ b, s }) => badgeTile(b, s.have, s.need, s.earned)))
      : h('p', { class: 'pg-dim' }, 'None yet: each one below says how to earn it.'),
    toEarn.length > 0 && h('h4', { class: 'pg-sub' }, `Still to earn · ${toEarn.length}`),
    toEarn.length > 0 && h('div', { class: 'pg-grid' }, toEarn.map(({ b, s }) => badgeTile(b, s.have, s.need, null))));
}

function badgeTile(b: BadgeDef, have: number, need: number, earned: number | null): HTMLElement {
  return h('div', { class: 'pg-badge' + (earned ? ' got' : ''), 'data-badge': b.id },
    h('span', { class: 'pg-badge-ico', 'aria-hidden': 'true' }, b.icon),
    h('span', { class: 'pg-badge-main' },
      h('b', { class: 'pg-badge-name' }, b.name),
      h('span', { class: 'pg-badge-how' }, b.how),
      earned
        ? h('span', { class: 'pg-badge-when' }, `✓ ${new Date(earned).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · +${b.coins} 🪙`)
        : [bar(have, need, `${b.name}: ${have} of ${need}`), h('span', { class: 'pg-badge-when dim' }, `${have} / ${need} · ${b.coins} 🪙`)]));
}

// ------------------------------------------------------------
// 🪙 The shop: looks only
// ------------------------------------------------------------

function shopSection(p: ProgressView): HTMLElement {
  const kind = COSMETIC_KINDS.find((k) => k.kind === shopKind) ?? COSMETIC_KINDS[0];
  const items = COSMETICS.filter((c) => c.kind === kind.kind);
  const list = h('div', { class: 'pg-shop', 'data-role': 'progress-shop' }, items.map((c) => shopItem(c, p)));
  return h('section', { class: 'pg-sec' },
    h('div', { class: 'pg-sec-head' },
      h('h3', { class: 'pg-sec-title' }, '🪙 Shop'),
      h('span', { class: 'pg-dim' }, `${p.coins} Forge Coins · looks only`)),
    h('div', { class: 'pg-kinds', role: 'tablist' }, COSMETIC_KINDS.map((k) => h('button', {
      class: 'pg-kind' + (k.kind === kind.kind ? ' on' : ''), role: 'tab', 'aria-selected': String(k.kind === kind.kind),
      'data-role': `progress-shop-kind:${k.kind}`, title: k.about,
      onclick: () => { shopKind = k.kind; const sec = list.closest('.pg-sec'); sec?.replaceWith(shopSection(readProgress())); },
    }, `${k.icon} ${k.name}`))),
    h('p', { class: 'pg-dim pg-kind-about' }, `${kind.icon} ${kind.about[0].toUpperCase()}${kind.about.slice(1)}.`),
    list);
}

function shopItem(c: Cosmetic, p: ProgressView): HTMLElement {
  const mine = c.price === 0 || p.owned.includes(c.id);
  const wearing = p.wearing[c.kind].id === c.id;
  const short = c.price - p.coins;
  const action = wearing
    ? h('button', { class: 'pg-act', disabled: true, 'data-role': `progress-wearing:${c.id}` }, '✓ Wearing')
    : mine
      ? h('button', { class: 'pg-act', 'data-role': `progress-wear:${c.id}`, onclick: () => { const r = wear(c.id); toast(r.ok ? `👕 ${r.why}` : r.why, 1800); } }, 'Wear')
      : h('button', {
        class: 'pg-act buy', 'data-role': `progress-buy:${c.id}`, disabled: short > 0,
        title: short > 0 ? `${short} more 🪙 to go` : `Buy ${c.name} for ${c.price} 🪙`,
        onclick: () => {
          const r = buy(c.id);
          if (!r.ok) { toast(r.why, 2400); return; }
          wear(c.id);
          toast(`🛍 ${c.name}: yours, and wearing it`, 2000);
        },
      }, short > 0 ? `${c.price} 🪙 · ${short} more` : `Buy · ${c.price} 🪙`);
  return h('div', { class: 'pg-item' + (wearing ? ' on' : ''), 'data-cosmetic': c.id },
    look(c),
    h('span', { class: 'pg-item-main' },
      h('b', { class: 'pg-item-name' }, c.name),
      h('span', { class: 'pg-dim' }, c.price === 0 ? 'free' : mine ? 'yours' : `${c.price} 🪙`)),
    h('span', { class: 'pg-item-acts' },
      c.kind === 'celebration' && h('button', { class: 'pg-act try', 'data-role': `progress-try:${c.id}`, 'aria-label': `Try ${c.name}`, onclick: () => previewCelebration(c.id) }, '▶ Try'),
      action));
}

/** What a look looks like: a colour, three shades of a theme, or an emoji. */
function look(c: Cosmetic): HTMLElement {
  if (c.kind === 'accent') return h('span', { class: 'pg-look dot', 'aria-hidden': 'true', style: { background: c.show } });
  if (c.kind === 'theme') {
    const v = c.vars ?? {};
    return h('span', { class: 'pg-look theme', 'aria-hidden': 'true', style: { background: `linear-gradient(90deg, ${v['--bg']} 0 33%, ${v['--panel']} 33% 66%, ${v['--panel-2']} 66%)`, borderColor: v['--line'] ?? '' } });
  }
  return h('span', { class: 'pg-look emoji', 'aria-hidden': 'true' }, c.show);
}

// ------------------------------------------------------------
// ✨ How XP is earned, and the foot
// ------------------------------------------------------------

/** ✨ How XP is earned: opened or not, it stays so while the page is open (the screen is drawn again as things change). */
let howOpen = false;

function howSection(): HTMLElement {
  return h('details', { class: 'pg-sec pg-how', 'data-role': 'progress-how', open: howOpen, ontoggle: (e: Event) => { howOpen = (e.currentTarget as HTMLDetailsElement).open; } },
    h('summary', { class: 'pg-sec-title' }, '✨ How XP is earned'),
    h('p', { class: 'pg-dim' }, 'The same thing twice counts once (a lesson done again is worth a little, now and then). Each kind gives XP a few times a day, each a little less than the one before. A coin comes with every 10 XP, more with each level and badge.'),
    h('ul', { class: 'pg-moments' }, MOMENT_IDS.map((id) => {
      const m = MOMENTS[id];
      return h('li', null, h('span', { class: 'pg-m-ico', 'aria-hidden': 'true' }, m.icon), h('span', { class: 'pg-m-name' }, m.name), h('span', { class: 'pg-m-xp' }, `${m.xp} XP`, h('span', { class: 'pg-dim' }, ` · ${m.perDay} a day`)));
    })));
}

function foot(p: ProgressView): HTMLElement {
  return h('div', { class: 'pg-foot' },
    !p.kept && h('p', { class: 'pg-dim' }, '⚠️ This device isn’t keeping it (private browsing?): it lasts until the page is closed.'),
    h('button', {
      class: 'pg-act danger', 'data-role': 'progress-start-over',
      onclick: () => {
        if (!confirm('Start your progress over? XP, levels, badges, Forge Coins and the looks you bought all go back to nothing. Your games aren’t touched.')) return;
        startOver();
        toast('↺ Progress started over', 1800);
      },
    }, '↺ Start over…'));
}
