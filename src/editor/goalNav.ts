// editor/goalNav.ts — v2.5.27, "v3 Phase 1": the editor's bottom bar organised by what you want to DO.
//
//   🌍 Room · 📦 Objects · 🧠 Rules · 🖼️ Screens · 🧰 More
//
// It is a front door onto the editor that already exists: every tile calls a function the editor already had (the
// action sheets, the docks, the Events / Workspace views, the search). Nothing here owns project state, so switching
// tabs never loses a thing. Classic (the old ＋ Create · ⌖ Select · ✎ Edit · 🧩 Logic bar) stays one tile away in
// 🧰 More and is kept on this device.
import { h, toast } from '../ui';
import { tileSheet, type TileGroup } from './shell5';

export type GoalArea = 'room' | 'objects' | 'rules' | 'screens' | 'more';

/** Everything the five tabs ask of the editor (editor.ts hands these over: one place that knows how things open). */
export interface GoalHooks {
  /** The node picked, if any (its name is shown on the Rules and Objects sheets). */
  node(): { id: string; name: string } | null;
  find(query?: string): void;
  // 🌍 Room
  viewScene(): void; view3d(): void; rooms(): void; roomSettings(): void; tools(): void;
  addObject(): void; addSprite(): void; paste(): void; backToRoom(): boolean; manageRooms(): void; copyRoom(): void;
  snapToggle(): { on: boolean; flip(): void };
  // 📦 Objects
  inRoom(): void; wholeProject(): void; objectsList(): void; inObjects(): boolean; settings(): void; card(name: 'Behaviours' | 'Mechanics'): void;
  // 🧠 Rules
  blocks(): void; code(): void; hybrid(): void; say(): void; assistant(): void; checkGame(): void;
  // 🖼️ Screens
  addUi(): void; arrangeUi(): void; previewDevice(): void; play(): void;
  // 🧰 More
  sounds(): void; images(): void; packs(): void; library(): void; sayWords(): void; academy(): void;
  workspace(): void; allMenu(): void; output(): void; playtest(): void; whereIs(): void; help(): void;
  /** Classic = the older four-button bar (kept on this device). */
  classic(): boolean; setClassic(on: boolean): void;
}

export const GOAL_TABS: { id: GoalArea; icon: string; label: string; hint: string }[] = [
  { id: 'room', icon: '🌍', label: 'Room', hint: 'Build places and arrange things' },
  { id: 'objects', icon: '📦', label: 'Objects', hint: 'Things, looks, properties, behaviours' },
  { id: 'rules', icon: '🧠', label: 'Rules', hint: 'What happens, and when' },
  { id: 'screens', icon: '🖼️', label: 'Screens', hint: 'Menus, buttons, HUD' },
  { id: 'more', icon: '🧰', label: 'More', hint: 'Assets, audio, settings, help' },
];

import { keepPasteTextPref, nextPasteTextPref, pasteTextPref, PASTE_TEXT_NAMES } from './pastePrefs';
const NAV_KEY = 'pocketforge-classic-nav';
export const classicNavOn = (): boolean => { try { return localStorage.getItem(NAV_KEY) === '1'; } catch { return false; } };
export const keepClassicNav = (on: boolean) => { try { if (on) localStorage.setItem(NAV_KEY, '1'); else localStorage.removeItem(NAV_KEY); } catch { /* not kept */ } };

/** The 🔍 bar at the top of every sheet: type, and the existing search opens with it (reuses search.ts). */
function findBar(hk: GoalHooks, close: () => void): HTMLElement {
  const input = h('input', { class: 'goal-find-in', type: 'search', placeholder: 'Find anything… a setting, block, node, room', 'aria-label': 'Find anything', spellcheck: false, autocapitalize: 'off', autocorrect: 'off' }) as HTMLInputElement;
  const go = () => { const q = input.value.trim(); close(); hk.find(q || undefined); };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div', { class: 'goal-find', 'data-role': 'goal-find' }, h('span', { 'aria-hidden': 'true' }, '🔍'), input,
    h('button', { type: 'button', class: 'btn small', onclick: go }, 'Find'));
}

/** Open one tab's sheet: its tiles in plain groups, the search on top. */
let shown: { area: GoalArea; close: () => void } | null = null;
/** A tab is a switch: tap it to open its sheet, tap it again (or ✕) to close; another tab swaps the sheet. */
export function toggleGoal(area: GoalArea, hk: GoalHooks): void {
  const was = shown;
  // (🌍 Room tapped while somewhere else -- the inspector pulled up, Screens' arranging, the blocks: first it takes you back to the room itself)
  if (area === 'room' && !was && hk.backToRoom()) return;
  // (any sheet open, the ☰ menu too, closes by its own ✕ so it tidies up after itself)
  document.querySelectorAll<HTMLElement>('.sheet-backdrop .sheet-head .icon-btn').forEach((b) => b.click());
  shown = null;
  if (was?.area === area) return;
  // 📦 Objects: the first tap goes straight to the list of every object (GameMaker's resources, Godot's scene tree);
  // a second tap while you are there opens the sheet of buttons (behaviours, mechanics, new object…)
  if (area === 'objects' && !hk.inObjects()) { hk.objectsList(); return; }
  openGoal(area, hk);
}
export function openGoal(area: GoalArea, hk: GoalHooks): void {
  const node = hk.node();
  const tab = GOAL_TABS.find((t) => t.id === area)!;
  let close = () => {};
  const top = h('div', { class: 'goal-top' }, h('p', { class: 'goal-hint' }, tab.hint), findBar(hk, () => close()));
  const needNode = (sub: string) => (node ? sub : 'pick an object first');
  const groups: Record<GoalArea, TileGroup[]> = {
    room: [
      { title: 'Look at the room', tiles: [
        { icon: '🗺', label: 'Scene', sub: 'select and arrange', act: hk.viewScene },
        { icon: '🧊', label: '3D', sub: 'look round the room', act: hk.view3d },
        { icon: '🚪', label: 'Rooms', sub: 'go to, make, order', act: hk.rooms },
        { icon: '🔧', label: 'Room settings', sub: 'size, camera, 3D, music', act: hk.roomSettings },
      ] },
      { title: 'Put things in', tiles: [
        { icon: '🔷', label: 'Object', sub: 'make and place one', act: hk.addObject },
        { icon: '🎨', label: 'Sprite', sub: 'draw, picture, GIF, 3D model', act: hk.addSprite },
        { icon: '📋', label: 'Paste', sub: 'a picture or emoji from your clipboard', act: hk.paste },
        { icon: '🛠', label: 'Tools', sub: 'tiles, paths, terrain, cameras', act: hk.tools },
      ] },
      { title: 'Arrange', tiles: [
        { icon: '🧲', label: 'Snap to grid', sub: hk.snapToggle().on ? 'on' : 'off', on: hk.snapToggle().on, stay: true, act: () => hk.snapToggle().flip() },
        { icon: '⧉', label: 'Copy this room', sub: 'with all in it', act: hk.copyRoom },
        { icon: '🗂', label: 'All rooms', sub: 'side by side', act: hk.manageRooms },
      ] },
    ],
    objects: [
      { title: 'Find an object', tiles: [
        { icon: '🌳', label: 'In this room', sub: 'what’s placed here', act: hk.inRoom },
        { icon: '📁', label: 'Whole project', sub: 'every object, room, asset', act: hk.wholeProject },
        { icon: '🔷', label: 'New object', sub: 'make and place one', act: hk.addObject },
        { icon: '🎨', label: 'New sprite', sub: 'draw or add a picture', act: hk.addSprite },
      ] },
      { title: node ? `Edit ${node.name}` : 'Pick an object to edit it', tiles: [
        { icon: '🔧', label: 'Properties & looks', sub: needNode('its settings'), disabled: !node, act: hk.settings },
        { icon: '🧲', label: 'Behaviours', sub: needNode('ready-made actions'), disabled: !node, act: () => hk.card('Behaviours') },
        { icon: '🧩', label: 'Mechanics', sub: needNode('health, items, and more'), disabled: !node, act: () => hk.card('Mechanics') },
      ] },
    ],
    rules: [
      { title: node ? `Rules for ${node.name}` : 'Pick an object first', tiles: [
        { icon: '💬', label: 'Say it', sub: '“make the bug chase the ant”', act: hk.say },
        { icon: '🧩', label: 'Blocks', sub: needNode('when / do blocks'), disabled: !node, act: hk.blocks },
        { icon: '</>', label: 'Code', sub: needNode('its script'), disabled: !node, act: hk.code },
        { icon: '⚡', label: 'Hybrid', sub: needNode('blocks and code together'), disabled: !node, act: hk.hybrid },
      ] },
      { title: 'Help', tiles: [
        { icon: '🧭', label: 'Forge assistant', sub: 'build, find, fix', act: hk.assistant },
        { icon: '🩺', label: 'Check my game', sub: 'problems, with fixes', act: hk.checkGame },
        { icon: '🔎', label: 'Where is…?', sub: 'find a feature', act: hk.whereIs },
      ] },
    ],
    screens: [
      { title: 'What the player sees', tiles: [
        { icon: '➕', label: 'Add to the screen', sub: 'buttons, text, health bars', act: hk.addUi },
        { icon: '✋', label: 'Arrange', sub: 'move and edit screen pieces', act: hk.arrangeUi },
        { icon: '📱', label: 'Preview on a device', sub: 'phone, tablet, desktop', act: hk.previewDevice },
        { icon: '▶', label: 'Play', sub: 'try it now', act: hk.play },
      ] },
    ],
    more: [
      { title: 'Assets', tiles: [
        { icon: '🔊', label: 'Sounds', sub: 'add or pick audio', act: hk.sounds },
        { icon: '🖼', label: 'Images', sub: 'sprites, pictures', act: hk.images },
        { icon: '📦', label: 'Packs', sub: 'PocketForge library', act: hk.packs },
        { icon: '📚', label: 'My Library', sub: 'mechanics, commands', act: hk.library },
        { icon: '🗂', label: 'Say it’s words', sub: 'vocabulary packs', act: hk.sayWords },
      ] },
      { title: 'Your game', tiles: [
        { icon: '☰', label: 'Game menu', sub: 'save, export, snapshots, samples', act: hk.allMenu },
        { icon: '🤖', label: 'Playtest', sub: 'played for you', act: hk.playtest },
        { icon: '🐞', label: 'Output', sub: 'errors and logs', act: hk.output },
      ] },
      { title: 'Learn & advanced', tiles: [
        { icon: '🎓', label: 'Academy', sub: 'tutorials, lessons', act: hk.academy },
        { icon: '❓', label: 'How it works', act: hk.help },
        { icon: '🪟', label: 'Advanced Workspace', sub: 'the full board', act: hk.workspace },
        { icon: '📋', label: 'Pasted text', sub: PASTE_TEXT_NAMES[pasteTextPref()] + ' · tap to change', act: () => { keepPasteTextPref(nextPasteTextPref(pasteTextPref())); toast(`📋 Pasted text: ${PASTE_TEXT_NAMES[pasteTextPref()]}`, 1600); } },
        { icon: '🕹', label: 'Classic bar', sub: hk.classic() ? 'on · tap to go back' : 'the older ＋ ⌖ ✎ 🧩 bar', on: hk.classic(), act: () => hk.setClassic(!hk.classic()) },
      ] },
    ],
  };
  const me = { area, close: () => {} };
  close = tileSheet(`${tab.icon} ${tab.label}`, groups[area], top, null, () => { if (shown === me) shown = null; });
  me.close = close; shown = me;
}

/** The bar itself. `active()` says which tab is lit; call `refresh()` when what you're working on changes. */
export function buildGoalNav(open: (a: GoalArea) => void, active: () => GoalArea): { el: HTMLElement; refresh(): void } {
  const buttons = GOAL_TABS.map((t) => h('button', {
    type: 'button', class: 'goal-tab', 'data-goal': t.id, 'aria-label': `${t.label}: ${t.hint}`, title: t.hint, onclick: () => open(t.id),
  }, h('i', { 'aria-hidden': 'true' }, t.icon), h('span', null, t.label)));
  const el = h('nav', { class: 'goal-nav', 'aria-label': 'Room, Objects, Rules, Screens and More' }, ...buttons);
  const refresh = () => {
    const a = active();
    buttons.forEach((b) => { const on = b.dataset.goal === a; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  };
  refresh();
  // (the bar's height, for sheets to stop above it: 0 when Classic hides it)
  // (its whole box, safe area included: a ResizeObserver on the default content box never hears the iPhone's bottom
  //  safe-area padding arrive, so a sheet stopped 34 pt too low and its last row hid behind the bar -- Joshua, 2026-12-08)
  const tell = () => document.documentElement.style.setProperty('--goal-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(tell).observe(el, { box: 'border-box' });
  window.addEventListener('resize', tell);
  window.addEventListener('orientationchange', tell);
  window.visualViewport?.addEventListener('resize', tell);
  // (and each time a sheet opens or the page is shown again: a Home Screen app's insets can settle late)
  new MutationObserver(tell).observe(document.body, { childList: true });
  document.addEventListener('visibilitychange', tell);
  requestAnimationFrame(tell);
  return { el, refresh };
}
