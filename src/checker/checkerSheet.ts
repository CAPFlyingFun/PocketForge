// checker/checkerSheet.ts
// ------------------------------------------------------------
// 🩺 CHECK MY GAME: the sheet that shows what the project checker found (checker/index.ts) --
//   • a summary line ("2 problems · 1 warning · 3 tips"), or ✅ nothing found -- and always what that means: only
//     what's written here is checked; code is read, not understood;
//   • the issues grouped by level (⛔ problems, ⚠️ warnings, 💡 tips), each in words, with 📍 Go there (the editor
//     takes the maker to it) and its fix: changes (the editor applies them its way -- Review changes first when
//     they're big, one undo step -- and the game is checked again), or a 🧭 workflow to answer (the assistant asks);
//   • ↻ Check again.
// Phone first: one column upright (430 wide), the same sheet wider held sideways; buttons 38 px tall, words 13 px+.
// It never changes the project itself: everything goes through the hooks the lead wires (CheckerHooks).
// ------------------------------------------------------------
import type { Project } from '../types';
import type { Op } from '../ops/types';
import type { Issue, IssueWhere } from './types';
import { h, mount, sheet, toast } from '../ui';
import { checkProject, summaryOf } from './index';
import './checker.css';

/** What the sheet needs from the editor (the lead wires them). */
export interface CheckerHooks {
  /** The project being edited (read; never changed here). */
  project(): Project;
  /** 📍 Take the maker to where an issue is: `node` and `room` are ids; `event` and `block` places in the node's own
   *  list (from 0); `behaviour` a behaviour's id on the node; `rules` 'game' or a room's id (its own rules). */
  goTo(where: IssueWhere): void;
  /** 🛠 Apply a fix's changes the editor's way (checked, Review changes when big, one undo step). True: applied. */
  fix(ops: Op[], label: string): Promise<boolean>;
  /** 🧭 Start a workflow in the assistant (some of its answers given already). */
  workflow(id: string, answers?: Record<string, unknown>): void;
}

/** The levels, in the order they're shown: their heading and icon. */
const LEVELS: { level: Issue['level']; icon: string; title: string }[] = [
  { level: 'error', icon: '⛔', title: 'Problems' },
  { level: 'warning', icon: '⚠️', title: 'Warnings' },
  { level: 'tip', icon: '💡', title: 'Tips' },
];
/** How many issues of a level are shown before "Show … more". GAME TUNING: a phone screen or two. */
const SHOWN_AT_FIRST = 25;
/** What every check says about itself. */
const LIMITS = 'Only what’s written here is checked: code is read, not understood.';

/** Whether an issue says where it is (📍 Go there is offered). */
const hasPlace = (w: IssueWhere) => Object.values(w ?? {}).some((v) => v !== undefined && v !== '');

/**
 * 🩺 Open Check my game: the project checked now, its issues and their fixes. Returns a function that closes it.
 */
export function openChecker(hooks: CheckerHooks): () => void {
  const body = h('div', { class: 'chk', 'data-role': 'checker' });
  let issues: Issue[] = [];
  /** Levels whose every issue is shown ("Show … more" pressed). */
  const opened = new Set<Issue['level']>();
  let busy = false;

  const close = sheet('🩺 Check my game', body, { wide: true });

  function check() {
    try { issues = checkProject(hooks.project()); } catch (err) {
      issues = [{ id: 'checker:failed', rule: 'checker', level: 'tip', where: {}, text: `🩺 The check couldn’t finish: ${(err as Error)?.message ?? err}` }];
    }
    render();
  }

  async function applyFix(it: Issue, btn: HTMLButtonElement) {
    const fix = it.fix;
    if (!fix || busy) return;
    if (fix.workflow) {
      close();
      hooks.workflow(fix.workflow, fix.answers);
      return;
    }
    if (!fix.ops?.length) return;
    busy = true;
    btn.disabled = true;
    let done = false;
    try { done = await hooks.fix(fix.ops, fix.label); } catch (err) { toast(`🩺 That fix didn’t work: ${(err as Error)?.message ?? err}`); }
    busy = false;
    if (done) { check(); toast('🩺 Fixed — checked again'); } else btn.disabled = false;
  }

  function issueCard(it: Issue, icon: string) {
    const fixBtn = it.fix ? h('button', {
      class: `btn chk-fix${it.fix.workflow ? ' chk-flow' : ''}`, type: 'button', 'data-role': 'checker-fix', 'data-id': it.id,
      title: it.fix.workflow ? 'Answer a few questions in the 🧭 assistant' : 'Look at the changes first (Review changes), then apply them',
      onclick: (e: Event) => void applyFix(it, e.currentTarget as HTMLButtonElement),
    }, it.fix.label) as HTMLButtonElement : null;
    const goBtn = hasPlace(it.where) ? h('button', {
      class: 'btn chk-go', type: 'button', 'data-role': 'checker-goto', 'data-id': it.id,
      onclick: () => { close(); hooks.goTo(it.where); },
    }, '📍 Go there') : null;
    return h('li', { class: `chk-issue ${it.level}`, 'data-role': 'checker-issue', 'data-id': it.id, 'data-rule': it.rule },
      h('div', { class: 'chk-line' }, h('span', { class: 'chk-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'chk-text' }, it.text)),
      (goBtn || fixBtn) && h('div', { class: 'chk-btns' }, goBtn, fixBtn));
  }

  function render() {
    const said = summaryOf(issues);
    const top = h('div', { class: 'chk-top' },
      h('div', { class: `chk-summary${issues.length ? '' : ' ok'}`, 'data-role': 'checker-summary' },
        issues.length ? said : `✅ Nothing wrong found — ${LIMITS.replace(/^Only/, 'only')}`),
      h('button', { class: 'btn chk-again', type: 'button', 'data-role': 'checker-again', onclick: () => { check(); toast('🩺 Checked again'); } }, '↻ Check again'));
    const groups = LEVELS.map(({ level, icon, title }) => {
      const list = issues.filter((i) => i.level === level);
      if (!list.length) return null;
      const all = opened.has(level);
      const shown = all ? list : list.slice(0, SHOWN_AT_FIRST);
      return h('section', { class: `chk-group ${level}`, 'data-role': 'checker-group', 'data-level': level },
        h('h3', { class: 'chk-head' }, `${icon} ${title} (${list.length})`),
        h('ul', { class: 'chk-list' }, shown.map((it) => issueCard(it, icon))),
        list.length > shown.length && h('button', {
          class: 'btn chk-more', type: 'button', 'data-role': 'checker-more', 'data-level': level,
          onclick: () => { opened.add(level); render(); },
        }, `Show ${list.length - shown.length} more`));
    });
    mount(body, top, issues.length ? h('p', { class: 'chk-note' }, `🔍 ${LIMITS}`) : null, groups);
  }

  check();
  return close;
}
