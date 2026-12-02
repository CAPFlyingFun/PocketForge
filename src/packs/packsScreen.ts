// packs/packsScreen.ts
// ------------------------------------------------------------
// 📦 PACKS: a sheet over the editor, of PocketForge's official packs -- the ones installed here, and the ones on the
// PocketForge site -- with updates, a backup to roll back to, and the automatic switch.
//
//   ┌ 📦 Packs ────────────────────────────────────────────────────────────── ✕ ┐
//   │ [↻ Check for updates]  Checked 5 min ago.                                   │
//   │ ✅ Checked: 2 packs on the site · 1 update.                              ✕   │
//   │ [■] 🔁 Update automatically — once a day, online: only newer versions…     │
//   │ INSTALLED                                                                    │
//   │ ┌ 🧰 Starter mechanics          v1 · PocketForge ┐ ┌ …                      ┐ │
//   │ │ Fourteen pieces most games need…               │ │                        │ │
//   │ │ 14 mechanics: Heal over time, …                │ │                        │ │
//   │ │ v2 is on the site (you have v1).               │ │                        │ │
//   │ │ [⤓ Update to v2] [↺ Roll back to v0] [🗑]       │ │                        │ │
//   │ └────────────────────────────────────────────────┘ └────────────────────────┘ │
//   │ ON THE POCKETFORGE SITE                                                      │
//   │ ┌ 🗣️ More words                   v1 · 29 KB ┐                               │
//   │ │ [⤓ Install]                                 │                               │
//   │ └─────────────────────────────────────────────┘                               │
//   │ Packs go into 📚 My Library. Your games never change when a pack does…        │
//   └──────────────────────────────────────────────────────────────────────────────┘
// Upright (430 px) the cards are one column, sideways (932 × 430) two. It opens on what's kept (the library and the
// list read last), so it works offline for what's installed; then, online, it asks the site again unless it did a few
// minutes ago. Offline, installing and updating are dimmed with the reason under them; rolling back and uninstalling
// still work (they're the library's). Uninstall and roll back ask first, in the card. Everything said is in words;
// the manager (index.ts) does the work. Controls carry data-role="packs-…" for tests and screenshots.
// ------------------------------------------------------------
import './packs.css';
import { h, sheet, toast } from '../ui';
import { sizeText } from '../home/library';
import {
  checkedWords, contentsWords, needWords, packManager, statusWords,
  type InstalledPack, type PackCheck, type PackDone, type PackManager, type PackManagerOptions, type PackPlanEntry, type PacksView,
} from './index';

/** What the screen needs from the editor: the app's pack manager (so automatic updates and the screen share one, one
 *  change at a time) -- or what to make one from (the library, fetch, the clock…). */
export type PacksHooks = (PackManagerOptions | { manager: PackManager }) & {
  /** Told after a pack changed 📚 My Library (Say it's packs, the pickers read it again). */
  changed?(): void;
  /** 📚 Open My Library (a button under the lists), when given. */
  openLibrary?(): void;
};

/** The site isn't asked again on opening when it was asked this recently (ms). GAME TUNING */
export const RECHECK_AFTER_MS = 5 * 60 * 1000;

/** 📦 Open the Packs screen. Gives back a function that closes it. */
export function openPacksScreen(hooks: PacksHooks): () => void {
  const m: PackManager = 'manager' in hooks ? hooks.manager : packManager(hooks);
  let view: PacksView | null = null;
  let open = true;
  let working = false;
  let offline = !m.isOnline();
  let checkedNow = false;

  // ---------- the head: check, when, what happened, the switch ----------
  const checkBtn = h('button', { class: 'pk-btn primary', type: 'button', 'data-role': 'packs-check', onclick: () => void check() }, '↻ Check for updates') as HTMLButtonElement;
  const when = h('span', { class: 'pk-when', 'data-role': 'packs-checked' }, '…');
  const status = h('div', { class: 'pk-status', role: 'status', 'data-role': 'packs-status', hidden: true });
  const autoBox = h('input', {
    type: 'checkbox', role: 'switch', class: 'pk-switch', 'data-role': 'packs-auto', checked: m.autoOn(),
    'aria-label': 'Update packs automatically',
    onchange: () => {
      m.setAuto(autoBox.checked);
      toast(autoBox.checked ? '🔁 Packs update automatically: once a day, online' : '🔁 Automatic updates off: ↻ Check for updates yourself', 2600);
    },
  }) as HTMLInputElement;
  const auto = h('label', { class: 'pk-auto' }, autoBox,
    h('span', { class: 'pk-auto-text' },
      h('b', null, '🔁 Update automatically'),
      h('span', { class: 'pk-dim' }, 'Once a day, when online: only newer versions of the packs you have. Never a new pack, never an older version.')));

  // ---------- the lists ----------
  const installedList = h('div', { class: 'pk-list', 'data-role': 'packs-installed' });
  const availableList = h('div', { class: 'pk-list', 'data-role': 'packs-available' });
  const foot = h('div', { class: 'pk-foot' },
    h('p', null, 'Packs go into 📚 My Library. Your games never change when a pack does: each game carries the mechanics it uses. Things of your own are never replaced or removed.'),
    hooks.openLibrary && h('button', { class: 'pk-btn', type: 'button', 'data-role': 'packs-library', onclick: () => { close(); hooks.openLibrary!(); } }, '📚 Open My Library'));
  const root = h('div', { class: 'pk', 'data-role': 'packs' },
    h('div', { class: 'pk-head' }, h('div', { class: 'pk-bar' }, checkBtn, when), status, auto),
    h('h3', { class: 'pk-title' }, 'Installed'), installedList,
    h('h3', { class: 'pk-title' }, 'On the PocketForge site'), availableList,
    foot);

  const onNet = () => {
    if (!open) return;
    offline = !m.isOnline();
    draw();
    if (!offline && !checkedNow) void check();
  };
  window.addEventListener('online', onNet);
  window.addEventListener('offline', onNet);
  const close = sheet('📦 Packs', root, {
    wide: true,
    onClose: () => { open = false; window.removeEventListener('online', onNet); window.removeEventListener('offline', onNet); },
  });

  // ---------- reading what's kept (no network) ----------
  async function refresh() {
    try { view = await m.view(); } catch (e) { say(`⚠️ My Library couldn’t be read: ${(e as Error)?.message || e}`, 'warn'); }
    if (open) draw();
  }
  installedList.replaceChildren(h('p', { class: 'pk-empty' }, 'Opening…'));
  void refresh().then(() => {
    if (!open) return;
    const last = view?.checkedAt ?? null;
    if (!offline && (!last || Date.now() - last > RECHECK_AFTER_MS)) void check();
    else if (offline) say('📴 You’re offline: the packs you have keep working. ↻ Check for updates when you have signal.', 'info');
  });

  // ---------- what happened ----------
  function say(words: string, kind: 'ok' | 'warn' | 'info', more: string[] = []) {
    status.hidden = false;
    status.className = `pk-status ${kind}`;
    status.replaceChildren(
      h('div', { class: 'pk-status-head' },
        h('span', { class: 'pk-status-text' }, words),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close the message', 'data-role': 'packs-status-close', onclick: () => { status.hidden = true; } }, '✕')),
      ...(more.length ? [h('ul', null, more.slice(0, 8).map((l) => h('li', null, l)), more.length > 8 && h('li', null, `… and ${more.length - 8} more`))] : []));
  }

  // ---------- ↻ checking ----------
  async function check() {
    if (working || !open) return;
    working = true;
    root.classList.add('busy');
    checkBtn.textContent = '↻ Checking…';
    let c: PackCheck;
    try { c = await m.checkForUpdates(); }
    catch (e) { c = { ok: false, offline: false, words: `⚠️ ${(e as Error)?.message || e}`, problems: [], index: null, plan: [], checkedAt: null }; }
    finally { working = false; root.classList.remove('busy'); checkBtn.textContent = '↻ Check for updates'; }
    if (!open) return;
    if (c.ok) checkedNow = true;
    offline = c.offline || !m.isOnline();
    say(c.words, c.ok ? 'ok' : c.offline ? 'info' : 'warn', c.problems);
    await refresh();
  }

  // ---------- ⤓ ↺ 🗑 the changes ----------
  async function act(doing: string, job: () => Promise<PackDone>) {
    if (working || !open) return;
    working = true;
    root.classList.add('busy');
    say(`⏳ ${doing}…`, 'info');
    let r: PackDone;
    try { r = await job(); }
    catch (e) { r = { ok: false, changed: false, id: '', words: `⚠️ ${(e as Error)?.message || e}`, problems: [] }; }
    finally { working = false; root.classList.remove('busy'); }
    if (!open) return;
    if (r.offline) offline = true;
    say(r.words, r.ok ? (r.problems.length ? 'warn' : 'ok') : r.offline ? 'info' : 'warn', r.problems);
    if (r.changed) hooks.changed?.();
    await refresh();
    status.scrollIntoView?.({ block: 'nearest' });
  }

  /** The plan's entry for a pack (from the list read last). */
  const planFor = (id: string): PackPlanEntry | undefined => view?.plan.find((p) => p.entry.id === id);

  /** Why something that needs the site can't be done now (null: it can). */
  const siteWhy = (p: PackPlanEntry | undefined): string | null => {
    if (offline) return '📴 Needs signal: you’re offline.';
    if (!p) return null;
    const missing = p.needs.filter((n) => !n.met);
    if (missing.some((n) => !n.onSite)) return needWords(p.needs);
    return null;
  };
  /** "⤓ Install" / "⤓ Install (+1 it needs)". */
  const withNeeds = (p: PackPlanEntry | undefined) => (p ? p.needs.filter((n) => !n.met && n.onSite).length : 0);

  // ---------- drawing ----------
  function draw() {
    if (!view) return;
    when.textContent = `${checkedWords(view.checkedAt)}${offline ? ' 📴 Offline.' : ''}`;
    checkBtn.disabled = offline;
    autoBox.checked = view.auto;

    // installed
    installedList.replaceChildren(...(view.installed.length
      ? view.installed.map(installedCard)
      : [h('p', { class: 'pk-empty', 'data-role': 'packs-none-installed' }, 'Nothing from the PocketForge site installed yet. A pack is a set of mechanics and words, ready to use in any game: install one below.')]));

    // on the site, not installed
    const fresh = view.plan.filter((p) => p.status === 'new');
    let empty: string;
    if (!view.index) empty = offline ? '📴 You’re offline, and the site’s list hasn’t been read on this device yet. ↻ Check for updates when you have signal.' : '↻ Check for updates to see the packs on the PocketForge site.';
    else if (!view.index.packs.length) empty = 'The site has no packs yet.';
    else empty = 'You have every pack on the site. ✅';
    availableList.replaceChildren(...(fresh.length ? fresh.map(availableCard) : [h('p', { class: 'pk-empty', 'data-role': 'packs-none-available' }, empty)]));
    if (fresh.length && offline) availableList.prepend(h('p', { class: 'pk-note' }, `📃 The site’s list as last read: ${checkedWords(view.checkedAt)} Installing needs signal.`));
  }

  function head(icon: string, name: string, meta: string) {
    return h('div', { class: 'pk-card-top' },
      h('span', { class: 'pk-ico', 'aria-hidden': 'true' }, icon),
      h('div', { class: 'pk-card-title' }, h('b', { class: 'pk-name' }, name), h('span', { class: 'pk-meta' }, meta)));
  }

  function installedCard(p: InstalledPack): HTMLElement {
    const plan = planFor(p.id);
    const askSlot = h('div', { class: 'pk-ask-slot' });
    const name = `${p.item.icon} ${p.item.name}`;
    const newer = p.status === 'newer' && p.site;
    const why = newer ? siteWhy(plan) : null;
    const plus = newer ? withNeeds(plan) : 0;
    const by = (p.pack.by || '').trim();
    return h('div', { class: 'pk-card', 'data-role': 'packs-card', 'data-id': p.id, 'data-version': String(p.version), 'data-installed': '' },
      head(p.item.icon, p.item.name, `v${p.version}${by ? ` · ${by}` : ''}`),
      p.item.what && h('p', { class: 'pk-what' }, p.item.what),
      h('p', { class: 'pk-dim' }, contentsWords(p.pack)),
      h('p', { class: 'pk-state' + (newer ? ' newer' : ''), 'data-role': 'packs-state' }, statusWords(p)),
      h('div', { class: 'pk-actions' },
        newer && h('button', {
          class: 'pk-btn primary', type: 'button', 'data-role': 'packs-update', disabled: !!why, 'aria-label': `Update ${p.item.name} to v${p.site!.version}`,
          onclick: () => void act(`Updating ${name}`, () => (plus ? m.install(p.id, { withNeeds: true }) : m.update(p.id))),
        }, `⤓ Update to v${p.site!.version}${plus ? ` (+${plus} it needs)` : ''}`),
        p.backup !== null && h('button', {
          class: 'pk-btn', type: 'button', 'data-role': 'packs-rollback', 'aria-label': `Roll ${p.item.name} back to v${p.backup}`,
          onclick: () => ask(askSlot, `Go back to v${p.backup} of ${name}? v${p.version} and what only it brought leave 📚 My Library (⤓ Update brings it back); automatic updates skip v${p.version}. Your games don’t change.`,
            `↺ Roll back to v${p.backup}`, false, () => act(`Rolling ${name} back`, () => m.rollback(p.id))),
        }, `↺ Roll back to v${p.backup}`),
        h('button', {
          class: 'pk-btn danger', type: 'button', 'data-role': 'packs-uninstall', 'aria-label': `Uninstall ${p.item.name}`,
          onclick: () => ask(askSlot, `Uninstall ${name}? What it brought leaves 📚 My Library${p.backup !== null ? ' (its backup too)' : ''}. Your games keep working — each carries the mechanics it uses — and things of your own stay.`,
            '🗑 Uninstall', true, () => act(`Uninstalling ${name}`, () => m.uninstall(p.id))),
        }, '🗑 Uninstall')),
      why && h('p', { class: 'pk-why', 'data-role': 'packs-why' }, why),
      askSlot);
  }

  function availableCard(p: PackPlanEntry): HTMLElement {
    const e = p.entry;
    const name = `${e.icon} ${e.name}`;
    const why = siteWhy(p);
    const plus = withNeeds(p);
    const needs = needWords(p.needs);
    return h('div', { class: 'pk-card', 'data-role': 'packs-card', 'data-id': e.id, 'data-version': String(e.version) },
      head(e.icon, e.name, `v${e.version} · ${sizeText(e.bytes)}${e.by ? ` · ${e.by}` : ''}`),
      e.what && h('p', { class: 'pk-what' }, e.what),
      needs && !why && h('p', { class: 'pk-dim', 'data-role': 'packs-needs' }, `${needs} ${plus === 1 ? 'It’s' : 'They’re'} installed first.`),
      h('div', { class: 'pk-actions' },
        h('button', {
          class: 'pk-btn primary', type: 'button', 'data-role': 'packs-install', disabled: !!why, 'aria-label': `Install ${e.name}`,
          onclick: () => void act(`Installing ${name}`, () => m.install(e.id, { withNeeds: plus > 0 })),
        }, `⤓ Install${plus ? ` (+${plus} it needs)` : ''}`)),
      why && h('p', { class: 'pk-why', 'data-role': 'packs-why' }, why));
  }

  /** A question in the card, answered there (Safari's confirm() is a popup the maker can't see the screen past). */
  function ask(slot: HTMLElement, question: string, yes: string, danger: boolean, then: () => Promise<void>) {
    const panel = h('div', { class: 'pk-ask', role: 'alertdialog', 'data-role': 'packs-ask' },
      h('span', null, question),
      h('div', { class: 'pk-actions' },
        h('button', { class: 'pk-btn' + (danger ? ' danger' : ' primary'), type: 'button', 'data-role': 'packs-yes', onclick: () => { slot.replaceChildren(); void then(); } }, yes),
        h('button', { class: 'pk-btn', type: 'button', 'data-role': 'packs-no', onclick: () => slot.replaceChildren() }, 'Keep it')));
    slot.replaceChildren(panel);
    panel.scrollIntoView?.({ block: 'nearest' });
  }

  return close;
}
