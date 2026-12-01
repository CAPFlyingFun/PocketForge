// tutorial/lessons/kit.ts
// ------------------------------------------------------------
// ⏱ WHAT THE TWO-MINUTE LESSONS SHARE: where their controls are in v1.13's editor, the steps they're made of, and
// the small projects they start from.
//
// WHERE A CONTROL IS. v1.13 put a node's settings in a drawer that slides in over the room (the 🎮 Room layout: a
// phone held sideways), in a sheet pulled up over it (held upright), or in the panel at the right (⚖️ Even, a bigger
// screen) -- opened from the toolbar that floats by a picked copy. A control in a closed drawer is still in the page,
// only off the screen, and the engine would ring it there. So a step points at its control only while the maker can
// reach it, and otherwise at THE WAY TO IT (its "door"): ‹ out of the events shown big, its button on the toolbar by
// the picked copy (🧰 if the toolbar is folded), the copy itself in the room (a ring round it, `spotOn`), or the
// node's card in the tray (tap it twice) or in Assets. 🔎 Show me and the engine's own reveal (the right tab, upright)
// do the rest.
//
// Every selector a lesson points at is in SEL, or built here from the editor's own attributes (data-tut, data-ev,
// data-behaviour, data-setting…), and scripts/test-lessons.mts checks each one against the editor's source.
// ------------------------------------------------------------
import type { Action, EventDef, Instance, ObjectDef, Project, Sprite } from '../../types';
import type { Step, Tutorial, TutCtx, Where } from '../types';
import type { Game, GameInstance } from '../../runtime';
import { changed, editRoom, pickedIds, state } from '../../editor/state';
import { setOpen } from '../../editor/folds';
import { addBehaviour, setSetting, settingsOf, usesOf, type SettingValue } from '../../behaviours';
import { blankProject } from '../../sample';
import { editorHooks, playWatch } from '../hooks';
import { ensureObject, select } from '../ops';

// ============================================================
// Selectors
// ============================================================
/** What the lessons point at (each one is checked against the editor's source by scripts/test-lessons.mts). */
export const SEL = {
  /** The room's canvas. */
  scene: '[data-tut="scene"]',
  /** ▶ Play at the top; the events view's own ▶ Play (the top bar is under the events shown big). */
  play: '[data-tut="play"]',
  evPlay: '.evv-play',
  /** ‹ Out of the events shown big, back to the room. */
  evBack: '.evv-back',
  /** ⤢ Big over a node's events in its panel (a bigger screen: no toolbar floats there). */
  evBig: '.ev-big',
  /** ＋ Add event (the events shown big, or the node's panel). */
  addEvent: '[data-tut="add-event"]',
  /** 📋 Paste beside ＋ Add event (events on the clipboard). */
  pasteEvents: '.add-row .btn.paste-btn',
  /** 🔹 This copy / 🔷 Every … at the top of the node's panel (a copy picked). */
  thisCopy: '[data-tut="this-copy"]',
  everyCopy: '[data-tut="every-copy"]',
  /** A box or circle's Color (🔷 the node). */
  objColor: '[data-tut="obj-color"]',
  /** 🔹 This copy's own colour, and ↺ by a setting of its own. */
  ownColour: '.own-card .own-row input[type="color"]',
  ownReset: '.own-row.is-own .own-reset',
  /** 🧲 ＋ Add behaviour (the node's 🧲 Behaviours card), and the picker it opens. */
  bhAdd: '.bh-add',
  bhPicker: '.bh-picker',
  /** 📍 The node's Pivot & points card: its ✛ Pivot pick, and 📍 Edit pivot & points…; the editor it opens. */
  ptsPivot: '.pts-card select[aria-label="Pivot"]',
  ptsEdit: '.pts-card > .btn',
  ptsEditor: '.pts',
  ptsAdd: '.pts-handles .pts-chip:last-child',
  ptsDone: '.pts .pts-btns .btn.primary',
  /** The block picker (＋ Add action / ＋ Add condition) and its 🔍. */
  blockPicker: '.sheet .bp',
  blockFind: '.bp-find',
  /** A menu that's open (an event's ⋯). */
  menu: '.menu-backdrop',
  menuItem: '.menu .menu-item',
  /** The toolbar by a picked copy, folded to 🧰. */
  barOpen: '.stage-bar .bar-open',
  /** The ring over a copy in the room (spotOn). */
  spot: '.lesson-spot',
} as const;

/** The doors to a node's settings, on the toolbar that floats by its picked copy. */
export type Door = 'events' | 'look' | 'behaviours' | 'points';
export const BAR: Record<Door, string> = {
  events: '[data-tut="bar-events"]',
  look: '[data-tut="bar-look"]',
  behaviours: '.stage-bar .bar-btn[aria-label="Behaviours"]',
  points: '.stage-bar .bar-btn[aria-label="Points"]',
};

/** A text for an attribute selector's quotes. */
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
/** A node's event's card: by its kind (and its setting: "Fire" for "While action Fire is held"). */
export const evSel = (type: string, param?: string) => `.event[data-ev="${type}"]${param !== undefined ? `[data-evparam="${q(param)}"]` : ''}`;
/** A node's card in the tray, and its row in Assets. */
export const traySel = (name: string) => `.tray-card[data-node="${q(name)}"]`;
export const assetSel = (name: string) => `[data-tut="asset:${q(name)}"]`;
/** A behaviour's card in 🧲 Behaviours, and one of its settings' boxes in it. */
export const bhSel = (id: string) => `.bh-item[data-behaviour="${id}"]`;
export const settingSel = (id: string, key: string) => `${bhSel(id)} [data-setting="${key}"] input || ${bhSel(id)} [data-setting="${key}"] select || ${bhSel(id)} .bh-name`;
/** A block in the block picker (its row), or the picker's 🔍 when it isn't in sight. */
export const pickSel = (blockId: string) => `.bp-item[data-id="${blockId}"] .bp-row || .bp-item[data-id="${blockId}"] .bp-acts .primary || ${SEL.blockFind}`;
/** A behaviour in ＋ Add behaviour's list. */
export const bhPickSel = (id: string) => `.bh-pick[data-id="${id}"]`;
/** A menu item marked by `menuItem` (menus have no names of their own: it's found by its words). */
export const markSel = (key: string) => `[data-lesson-mark="${key}"]`;

// ============================================================
// What's on the screen
// ============================================================
const dom = () => typeof document !== 'undefined' && typeof window !== 'undefined';
/** Anything matching it in the page at all. */
export const has = (sel: string) => dom() && !!document.querySelector(sel);

/** On the screen: shown, with a size, and at least partly inside the window. */
function onScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  const st = getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden') return false;
  return r.right > 1 && r.bottom > 1 && r.left < window.innerWidth - 1 && r.top < window.innerHeight - 1;
}

/**
 * Can the maker reach it now? Its panel is on the screen -- not a drawer slid away, not a sheet pulled down -- and it
 * is shown there, or it's inside a folded card or event there (the engine opens those as it points).
 */
export function reachable(el: Element | null): boolean {
  if (!el || !dom()) return false;
  // (the events shown big, held sideways, are over everything but sheets, menus and the play screen)
  if (document.querySelector('.layout.events-full') && !el.closest('.insp-sheet, .sheet-backdrop, .menu-backdrop, .tut-card, .play-overlay')) return false;
  const panel = el.closest('.panel, .sheet-backdrop, .menu-backdrop, .stage, .topbar, .tut-card');
  if (panel && !onScreen(panel)) return false;
  if (el.closest('.card.folded, .event.folded, .ev-group.folded')) return !!panel;
  return onScreen(el);
}

/** Can any of these ("a || b", and CSS's "a, b") be reached now? */
export function anyReachable(sel: string): boolean {
  if (!dom()) return false;
  for (const one of sel.split(' || ')) {
    let all: Element[] = [];
    try { all = [...document.querySelectorAll(one)]; } catch { all = []; }
    if (all.some(reachable)) return true;
  }
  return false;
}

/** The first of these that can be reached now (null: none). */
export function firstReachable(...sels: string[]): string | null {
  return sels.find((s) => anyReachable(s)) ?? null;
}

/** Whether what it finds is in a sheet or a menu over everything (the picker, an event's ⋯): any node's. */
function inOverlay(sel: string): boolean {
  if (!dom()) return false;
  return sel.split(' || ').some((one) => { try { return [...document.querySelectorAll(one)].some((e) => reachable(e) && !!e.closest('.sheet-backdrop, .menu-backdrop')); } catch { return false; } });
}

// ============================================================
// The project and what's picked
// ============================================================
/** A node by its name (any case). */
export const nodeNamed = (name: string): ObjectDef | undefined => state.project.objects.find((o) => o.name.toLowerCase() === name.toLowerCase());
/** The node whose settings the panels show. */
export const selectedName = (): string | undefined => state.project.objects.find((o) => o.id === state.selectedObjectId)?.name;
/** A node's copies in the room being edited. */
export const copiesOf = (name: string): Instance[] => { const o = nodeNamed(name); return o ? editRoom().scene.filter((i) => i.objectId === o.id) : []; };
/** One copy of that node picked in the room (its toolbar floats by it). */
export function pickedIs(name: string): boolean {
  const ids = pickedIds();
  if (ids.length !== 1) return false;
  const inst = editRoom().scene.find((i) => i.id === ids[0]);
  return !!inst && inst.objectId === nodeNamed(name)?.id;
}
/** The copy picked in the room, if it's one of that node's. */
export function pickedCopy(name: string): Instance | undefined {
  const inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
  return inst && inst.objectId === nodeNamed(name)?.id ? inst : undefined;
}
/** Pick a copy of a node in the room (the first, or the one given), as a tap on it does. */
export function pickCopy(name: string, which = 0): Instance | undefined {
  const o = nodeNamed(name);
  const inst = copiesOf(name)[which] ?? copiesOf(name)[0];
  if (!o) return undefined;
  state.selectedObjectId = o.id;
  state.selectedInstanceId = inst?.id ?? null;
  state.selectedIds = inst ? [inst.id] : [];
  if (state.tool !== 'move' && state.tool !== 'scale') state.tool = 'move';
  changed('selection');
  return inst;
}
/** Its events, big (as ⚡ Events on its toolbar opens them). */
export function showEventsOf(name: string) {
  if (selectedName() !== name) pickCopy(name);
  state.eventsView = true;
  editorHooks.showEvents();
  changed('inspector');
}

// ============================================================
// 🎯 A ring round a copy in the room
// ============================================================
let spot: HTMLElement | null = null;
let spotAt = 0;
let spotTimer = 0;

/**
 * A ring round a copy in the room: a see-through marker laid over it (taps go through it to the room), at the box the
 * room's own toolbar finds it by (the editor's scene, `pfEditor.scene.screenBox`). Its selector, or null when the room
 * isn't on the screen or the copy isn't in it. It goes by itself once no step asks for it.
 */
export function spotOn(name: string, which = 0): string | null {
  if (!dom() || !document.body) return null;
  const inst = copiesOf(name)[which] ?? copiesOf(name)[0];
  const scene = (window as unknown as { pfEditor?: { scene?: { screenBox?: (id: string) => { x: number; y: number; w: number; h: number } | null } } }).pfEditor?.scene;
  const canvas = document.querySelector(SEL.scene);
  if (!inst || !canvas || !scene?.screenBox) return null;
  // (the room hidden -- another tab held upright, or the events shown big over it: no ring)
  if (!reachable(canvas) || (state.eventsView && !!document.querySelector('.events-full'))) return null;
  const box = scene.screenBox(inst.id);
  if (!box) return null;
  const cr = canvas.getBoundingClientRect();
  const x = cr.left + box.x, y = cr.top + box.y;
  // (off the part of the room that's shown: no ring)
  if (x + box.w < cr.left || x > cr.right || y + box.h < cr.top || y > cr.bottom) return null;
  if (!spot || !spot.isConnected) {
    spot = document.createElement('div');
    spot.className = 'lesson-spot';
    spot.setAttribute('aria-hidden', 'true');
    Object.assign(spot.style, { position: 'fixed', pointerEvents: 'none', zIndex: '1' });
    // (taps go through it, so the engine finds it "covered" by the room and would scroll it into view: it's on the
    // screen already, and a phone's page must never be scrolled)
    spot.scrollIntoView = () => {};
    document.body.append(spot);
  }
  const pad = 4;
  Object.assign(spot.style, { left: `${x - pad}px`, top: `${y - pad}px`, width: `${Math.max(10, box.w) + pad * 2}px`, height: `${Math.max(10, box.h) + pad * 2}px` });
  spotAt = performance.now();
  if (!spotTimer) {
    spotTimer = window.setInterval(() => {
      if (performance.now() - spotAt < 600) return;
      spot?.remove();
      spot = null;
      window.clearInterval(spotTimer);
      spotTimer = 0;
    }, 300);
  }
  return SEL.spot;
}

// ============================================================
// Doors: the way to a node's settings when they aren't on the screen
// ============================================================
/**
 * The way to a node's settings when they aren't on the screen: ‹ out of the events shown big, its button on the
 * toolbar by a picked copy of it (🧰 first, if the toolbar is folded), the copy itself in the room, or the node's card
 * in the tray (a tap picks it, a second opens its settings) or in Assets.
 */
export function doorTo(name: string, door: Door): string | null {
  if (state.eventsView && (door !== 'events' || selectedName() !== name)) {
    const back = firstReachable(SEL.evBack);
    if (back) return back;
  }
  if (pickedIs(name)) {
    const b = firstReachable(BAR[door], SEL.barOpen);
    if (b) return b;
  }
  return spotOn(name) ?? firstReachable(traySel(name), assetSel(name));
}

const whereOf = (w: Step['where'], c: TutCtx): Where | undefined => {
  try { return typeof w === 'function' ? w(c) : w; } catch { return undefined; }
};

/**
 * A step whose control is in a node's settings, pointed at only while it can be reached -- else at its door. A door to
 * the node's EVENTS keeps the events shown big while they are (where: 'sheet' -- the engine leaves the screen as it is
 * -- instead of 'inspector', which held upright would put the node's panel over them).
 */
export function viaDoor(step: Step, name: string, door: Door): Step {
  const inner = step.target;
  const where = step.where;
  return {
    ...step,
    where: door === 'events' ? (c) => (state.eventsView ? 'sheet' : whereOf(where, c) ?? 'inspector') : where ?? 'inspector',
    target: (c) => {
      let t: string | null = null;
      try { t = typeof inner === 'function' ? inner(c) : inner ?? null; } catch { t = null; }
      // (a sheet or a menu that's open: its own control first; in the node's settings: if they're its, and on the screen)
      if (t && anyReachable(t) && (selectedName() === name || inOverlay(t))) return t;
      return doorTo(name, door) ?? t;
    },
  };
}

/** A step that points first at this (a sheet left open over everything: its ✓ Done) while it can be reached. */
export function after(sel: string, step: Step): Step {
  const inner = step.target;
  return { ...step, target: (c) => firstReachable(sel) ?? (typeof inner === 'function' ? inner(c) : inner ?? null) };
}

// ============================================================
// Steps the lessons share
// ============================================================
/** ⚡ A node's events, big: a copy of it tapped in the room, then ⚡ Events on its toolbar (⤢ Big on a bigger screen). */
export function openEventsStep(id: string, name: string, emoji: string, opts: { say?: string; tip?: string } = {}): Step {
  return {
    id, where: 'room', obj: name,
    say: opts.say ?? `Tap the ${emoji} in the room, then **⚡ Events** on the bar that floats by it: its events, big.`,
    tip: opts.tip,
    target: () => (state.eventsView && selectedName() === name ? null : (selectedName() === name ? firstReachable(SEL.evBig) : null) ?? doorTo(name, 'events')),
    hints: [
      `Tap the ${emoji} once: a bar of buttons floats by it, and **⚡ Events** is on it.`,
      'On a bigger screen the node’s settings are at the right: **⤢ Big** over its events. Held upright, the **🧩 Events** tab is them too.',
    ],
    check: () => state.eventsView && selectedName() === name,
    doIt: () => { showEventsOf(name); return `I opened the ${emoji} ${name}’s events, big.`; },
  };
}

/** A behaviour put on a node: 🧲 Behaviours › ＋ Add behaviour › it. */
export function addBehaviourStep(id: string, name: string, behaviour: { id: string; icon: string; name: string }, say: string, opts: { tip?: string; hints?: string[] } = {}): Step {
  return viaDoor({
    id, where: 'inspector', obj: name, say, tip: opts.tip,
    target: () => (has(SEL.bhPicker) ? bhPickSel(behaviour.id) : SEL.bhAdd),
    hints: opts.hints ?? [
      `Tap the ${name} in the room, then **🧲 Behaviours** on its bar (or the **🧲 Behaviours** card in its settings).`,
      `**＋ Add behaviour**, then **${behaviour.icon} ${behaviour.name}**.`,
    ],
    check: (c) => { const o = c.obj(name); return !!o && usesOf(o).some((u) => u.id === behaviour.id); },
    doIt: (c) => {
      const o = c.obj(name) ?? ensureObject(name);
      if (!usesOf(o).some((u) => u.id === behaviour.id)) addBehaviour(o, behaviour.id);
      setOpen(`${o.id}:bh:${behaviour.id}`, true);
      select(o);
      changed('inspector');
      return `I put **${behaviour.icon} ${behaviour.name}** on the ${name}.`;
    },
  }, name, 'behaviours');
}

/** One of a behaviour's settings, set (the behaviour put on first, if it isn't there). */
export function behaviourSettingStep(id: string, name: string, behaviour: { id: string; icon: string; name: string }, key: string, want: SettingValue, say: string, done: string, opts: { tip?: string; hints?: string[] } = {}): Step {
  return viaDoor({
    id, where: 'inspector', obj: name, say, tip: opts.tip,
    target: () => settingSel(behaviour.id, key),
    hints: opts.hints ?? [`It’s in the **${behaviour.icon} ${behaviour.name}** card under 🧲 Behaviours (tap its name if it’s folded).`],
    check: (c) => { const o = c.obj(name); const u = o && usesOf(o).find((x) => x.id === behaviour.id); return !!u && settingsOf(u)[key] === want; },
    doIt: (c) => {
      const o = c.obj(name) ?? ensureObject(name);
      const u = usesOf(o).find((x) => x.id === behaviour.id) ?? addBehaviour(o, behaviour.id);
      if (u) setSetting(u, key, want);
      setOpen(`${o.id}:bh:${behaviour.id}`, true);
      select(o);
      changed('inspector');
      return done;
    },
  }, name, 'behaviours');
}

/**
 * ▶ Play, and something seen happen while it plays. `test` reads the game each moment (its notes in `seen`: where a
 * copy started); once it's true, the step stays passed. "Do it for me" presses ▶ Play if need be and makes it happen.
 */
export function playStep(id: string, say: string, test: (g: Game, c: TutCtx) => boolean, act: (g: Game) => void, said: string, opts: { tip?: string; hints?: string[] } = {}): Step {
  return {
    id, say, tip: opts.tip,
    where: (c) => (c.game ? 'play' : 'top'),
    target: (c) => (c.game ? null : state.eventsView ? `${SEL.evPlay} || ${SEL.play}` : SEL.play),
    hints: opts.hints ?? ['**▶ Play** is at the top right (and over the events, while they’re shown big).'],
    check: (c) => {
      if (c.seen.ok) return true;
      try { if (c.game && test(c.game, c)) c.seen.ok = true; } catch { /* not yet */ }
      return !!c.seen.ok;
    },
    doIt: (c) => {
      if (!playWatch.game) editorHooks.play();
      const g = playWatch.game;
      if (g) { try { act(g); } catch { /* it went on without it */ } }
      c.seen.ok = true;
      return said;
    },
  };
}

/** A copy that has moved this far from where it was first seen while playing (its start kept in the step's notes). */
export function movedFar(g: Game, c: TutCtx, name: string, far: number): boolean {
  const list = g.all(name);
  const starts = (c.seen.starts ??= {}) as Record<string, [number, number]>;
  let moved = false;
  list.forEach((i, k) => {
    const key = String(k);
    if (!starts[key]) starts[key] = [i.x, i.y];
    else if (Math.hypot(i.x - starts[key][0], i.y - starts[key][1]) >= far) moved = true;
  });
  return moved;
}

/** Move a copy by this much (a "Do it for me" while playing). */
export function nudge(i: GameInstance | undefined, dx: number, dy: number) {
  if (!i) return;
  i.x += dx;
  i.y += dy;
}

// ============================================================
// ⋯ menus
// ============================================================
/** A menu open now. */
export const menuOpen = () => has(SEL.menu);
/**
 * An item of the menu that's open, found by its words (menus have no names of their own), marked so it can be
 * pointed at. `exact`: its words are exactly these ("📋 Copy", not "📋 Copy the group").
 */
export function menuItem(key: string, label: string, exact = false): string | null {
  if (!dom()) return null;
  const it = [...document.querySelectorAll<HTMLElement>(SEL.menuItem)].find((b) => {
    const t = (b.textContent ?? '').trim();
    return exact ? t === label : t.startsWith(label);
  });
  if (!it) return null;
  it.dataset.lessonMark = key;
  return markSel(key);
}

/** A step done from an event's ⋯ menu: the ⋯ first, then the item in it. */
export function eventMenuStep(id: string, name: string, type: string, item: { key: string; label: string; exact?: boolean }, step: Pick<Step, 'say' | 'tip' | 'hints' | 'check' | 'doIt'>, param?: string): Step {
  return viaDoor({
    id, where: 'inspector', obj: name, ...step,
    target: () => (menuOpen() ? menuItem(item.key, item.label, item.exact) : null) ?? `${evSel(type, param)} .ev-more`,
  }, name, 'events');
}

// ============================================================
// Making a lesson's project
// ============================================================
/** A block. */
export const blk = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
/** An event (its setting, if it has one). */
export const evt = (type: string, actions: Action[] = [], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
/** A node: an emoji 48 × 48 unless its look says otherwise. */
export const node = (id: string, name: string, look: Partial<Sprite>, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', color: '#4da3ff', w: 48, h: 48, ...look }, events, ...extra });

/**
 * A lesson's project: its nodes (the one it opens on first) and their copies in one room ("Lesson"). Copies are by
 * their node's name, at x / y (their top left).
 */
export function lessonProject(name: string, background: string, objects: ObjectDef[], copies: { node: string; x: number; y: number; id?: string }[]): Project {
  const p = blankProject(name);
  p.settings.background = background;
  p.objects = objects;
  p.rooms = [{
    id: 'lesson', name: 'Lesson',
    scene: copies.map((c, k) => {
      const o = objects.find((x) => x.name === c.node);
      if (!o) throw new Error(`No node ${c.node} in the lesson ${name}`);
      return { id: c.id ?? `c${k + 1}`, objectId: o.id, x: c.x, y: c.y };
    }),
  }];
  delete p.scene;
  return p;
}

// ============================================================
// A lesson, as data
// ============================================================
/** What a lesson is listed as (the Home screen, Help › 🎓, the Feature Finder, the events' 🎓). */
export interface LessonEntry {
  id: string;
  icon: string;
  title: string;
  /** About how long it takes (1 to 3). */
  minutes: number;
  /** What it teaches, in a line. */
  about: string;
  /** The Feature Finder entry it teaches (finder.ts FEATURES' id): its "🎓 2-minute lesson" button. */
  feature?: string;
  /** Other Feature Finder entries it covers. */
  also?: string[];
  /** The kinds of event it's about (an event's ⋯ › 🎓 offers it first). */
  events?: string[];
  /** What it's under in a list of lessons: 'events', 'behaviours', 'points', 'copies'. */
  topic: string;
}

/** A lesson: how it's listed, and the tutorial of one lesson the engine runs. */
export interface LessonDef { entry: LessonEntry; tutorial: Tutorial }

/** Make a lesson from its parts (its listing and its tutorial say the same things). */
export function lesson(d: LessonEntry & { level: Tutorial['level']; start: () => Project; steps: Step[]; learned: string[]; recap: string[] }): LessonDef {
  const { level, start, steps, learned, recap, ...entry } = d;
  return {
    entry,
    tutorial: {
      id: entry.id, version: 1, title: entry.title, icon: entry.icon, blurb: entry.about, minutes: entry.minutes, level,
      start: () => { const p = start(); p.name = `${entry.icon} ${entry.title} (a lesson)`; return p; },
      lessons: [{ id: entry.id.replace(/^lesson-/, ''), title: entry.title, learned, steps }],
      recap,
    },
  };
}
