// whereUsed/whereUsedSheet.ts
// ------------------------------------------------------------
// 🔎 WHERE USED: the sheet that shows every place a game uses one thing (whereUsed/index.ts usesOf) --
//   • a summary line ("Used in 5 places · 1 more maybe, in some code"), or 🗑 "Not used anywhere": nothing names it,
//     so it can go without breaking anything this reads;
//   • the places for sure, grouped by where they are (a node, a room, the game), each in words with 📍 Go there
//     (the editor takes the maker to it);
//   • 💻 the places in some code that MAYBE use it (its name written there): code is read as words, never understood;
//   • ↻ Look again (after a change made elsewhere).
// Phone first: one column upright (430 wide), the same sheet wider held sideways; buttons 38 px tall, words 13 px+.
// It never changes the project: 📍 Go there goes through the hook the lead wires (WhereUsedHooks).
// ------------------------------------------------------------
import type { Project } from '../types';
import { type UsedRef, type UsePlace, refName, usesOf } from './index';
import { h, mount, sheet, toast } from '../ui';
import './whereUsed.css';

/** What the sheet needs from the editor (the lead wires them). */
export interface WhereUsedHooks {
  /** The project being edited (read; never changed here). */
  project(): Project;
  /** 📍 Take the maker to a place (UsePlace says what it is: `spot`, and its node, event, block, behaviour, room…). */
  goTo(place: UsePlace): void;
  /** The thing's name in words, the editor's way (left out: whereUsed/index.ts refName). */
  name?(ref: UsedRef): string;
}

/** How many places of a group are shown before "Show … more". GAME TUNING: a phone screen or two. */
const SHOWN_AT_FIRST = 30;
/** What every look says about itself. */
const LIMITS = 'Read: blocks, events, behaviours, mechanics, rooms, rules, UI, items, recipes, tables, stories and settings. Code is read as words only: its name there is a maybe.';

/** A count in words ("1 place", "3 places"). */
const placesSaid = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

/**
 * 🔎 Open Where used for one thing: every place the game uses it now. Returns a function that closes it.
 */
export function openWhereUsed(ref: UsedRef, hooks: WhereUsedHooks): () => void {
  const body = h('div', { class: 'wu', 'data-role': 'where-used', 'data-kind': ref.kind });
  let places: UsePlace[] = [];
  let failed = '';
  /** Groups whose every place is shown ("Show … more" pressed). */
  const opened = new Set<string>();
  const name = (() => { try { return hooks.name?.(ref) || refName(hooks.project(), ref); } catch { return ref.id; } })();

  const close = sheet(`🔎 Where ${name} is used`, body, { wide: true });

  function look() {
    failed = '';
    try { places = usesOf(hooks.project(), ref); } catch (err) { places = []; failed = (err as Error)?.message ?? String(err); }
    render();
  }

  /** One place: its words (its group's left out: the group's heading says them) and 📍 Go there. */
  function placeRow(pl: UsePlace, k: number, whole: boolean) {
    const words = whole ? pl.said.slice(0, pl.maybe ? -1 : undefined) : pl.said.slice(1);
    return h('li', { class: `wu-place${pl.off ? ' off' : ''}${pl.maybe ? ' maybe' : ''}`, 'data-role': 'where-used-place', 'data-spot': pl.spot, 'data-index': k },
      h('span', { class: 'wu-text' }, words.join(' › ') || pl.said[0] || ''),
      pl.maybe ? h('span', { class: 'wu-badge', 'data-role': 'where-used-maybe-badge' }, 'maybe') : null,
      h('button', {
        class: 'btn wu-go', type: 'button', 'data-role': 'where-used-goto', 'data-index': k,
        onclick: () => { close(); hooks.goTo(pl); },
      }, '📍 Go there'));
  }

  /** A list of places, with "Show … more" past the first few. */
  function listOf(key: string, list: { pl: UsePlace; k: number }[], whole: boolean) {
    const all = opened.has(key);
    const shown = all ? list : list.slice(0, SHOWN_AT_FIRST);
    return [
      h('ul', { class: 'wu-list' }, shown.map(({ pl, k }) => placeRow(pl, k, whole))),
      list.length > shown.length && h('button', {
        class: 'btn wu-more', type: 'button', 'data-role': 'where-used-more', 'data-group': key,
        onclick: () => { opened.add(key); render(); },
      }, `Show ${list.length - shown.length} more`),
    ];
  }

  function render() {
    const sure = places.map((pl, k) => ({ pl, k })).filter((x) => !x.pl.maybe);
    const maybe = places.map((pl, k) => ({ pl, k })).filter((x) => x.pl.maybe);
    const summary = failed ? `🔎 This look couldn’t finish: ${failed}`
      : sure.length ? `Used in ${placesSaid(sure.length)}${maybe.length ? ` · ${maybe.length} more maybe, in some code` : ''}`
        : maybe.length ? 'Not used anywhere for sure' : 'Not used anywhere';
    const top = h('div', { class: 'wu-top' },
      h('div', { class: `wu-summary${!failed && !sure.length ? ' none' : ''}`, 'data-role': 'where-used-summary' }, summary),
      h('button', { class: 'btn wu-again', type: 'button', 'data-role': 'where-used-again', onclick: () => { look(); toast('🔎 Looked again'); } }, '↻ Look again'));
    const none = !failed && !sure.length
      ? h('p', { class: 'wu-none', 'data-role': 'where-used-none' }, maybe.length
        ? `💻 Its name is written in some code (${placesSaid(maybe.length)}, below): look at them before you delete it — code is read as words, not understood.`
        : `🗑 Nothing in the game names it: it can be deleted without breaking anything here. (${LIMITS.split('. ').slice(1).join('. ')})`)
      : null;
    // (the places for sure, grouped by where they are, in the order the game is read)
    const groups = new Map<string, { pl: UsePlace; k: number }[]>();
    for (const x of sure) { const g = groups.get(x.pl.group); if (g) g.push(x); else groups.set(x.pl.group, [x]); }
    const sections = [...groups].map(([key, list]) =>
      h('section', { class: 'wu-group', 'data-role': 'where-used-group', 'data-group': key },
        h('h3', { class: 'wu-head' }, `${list[0].pl.said[0]} (${list.length})`),
        listOf(key, list, false)));
    const maybes = maybe.length ? h('section', { class: 'wu-group wu-maybes', 'data-role': 'where-used-maybe', 'data-group': 'maybe' },
      h('h3', { class: 'wu-head' }, `💻 Maybe, in some code (${maybe.length})`),
      h('p', { class: 'wu-note' }, 'Its name is written there: the code may use it, or may mean something else by the word. Code is read as words, never understood.'),
      listOf('maybe', maybe, true)) : null;
    mount(body, top, none, sections, maybes, (sure.length || maybe.length) ? h('p', { class: 'wu-note', 'data-role': 'where-used-limits' }, `🔍 ${LIMITS}`) : null);
  }

  look();
  return close;
}
