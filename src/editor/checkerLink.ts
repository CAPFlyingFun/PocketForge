// editor/checkerLink.ts
// ------------------------------------------------------------
// 🩺 CHECK MY GAME, wired in: the checker's sheet (checker/checkerSheet.ts) given the editor's own ways to take the
// maker to an issue (the node, its events, the room, the rules), to make a fix (the operations layer: checked, Review
// changes when big, one undo step) and to start a workflow (in the 🧭 Forge Assistant, its answers given).
// ------------------------------------------------------------
import type { IssueWhere } from '../checker/types';
import { openChecker } from '../checker/checkerSheet';
import { CHECKER } from '../checker';
import { earn } from '../progress';
import { currentGameId } from '../home/homeLink';
import { setOpen } from './folds';
import { editorHooks, isUpright } from '../tutorial/hooks';
import { changed, state } from './state';
import { runOps } from './opsRun';

/** 📍 Where an issue is, shown (the checker's and the playtester's). */
export function goTo(w: IssueWhere) {
  if (w.room && state.project.rooms?.some((r) => r.id === w.room)) state.roomId = w.room;
  if (w.rules) { state.tab = 'game'; if (isUpright()) editorHooks.showTab('game'); changed('all'); return; }
  if (w.node && state.project.objects.some((o) => o.id === w.node)) {
    state.selectedObjectId = w.node;
    state.selectedInstanceId = null;
    state.tab = 'object';
    if (w.event !== undefined) {
      const ev = state.project.objects.find((o) => o.id === w.node)?.events[w.event];
      if (ev?.group) setOpen(`${w.node}:grp:${ev.group}`, true);
      changed('all');
      editorHooks.showEvents();
      return;
    }
    if (isUpright()) editorHooks.showTab('objects');
  }
  changed('all');
}

/** 🩺 Open Check my game. */
export function openGameCheck() {
  // 🏅 (a game with something in it and no problem or warning: counted once a game -- progress/)
  try {
    const issues = CHECKER.checkProject(state.project);
    if (state.project.objects.length && !issues.some((i) => i.level !== 'tip')) earn('check.clean', { id: currentGameId() ?? state.project.name });
  } catch { /* the sheet says what's wrong */ }
  openChecker({
    project: () => state.project,
    goTo,
    fix: async (ops, label) => !!(await runOps(ops, { by: '🩺 Check my game', intro: label, review: 'auto', selectMade: true })),
    workflow: (id, answers) => { void import('./assistantLink').then((m) => m.startAssistantWorkflow(id, answers)); },
  });
}

/** 🤖 The offline playtester: each room played three ways (standing still, wandering, seeking its goals), what it
 *  found with its fixes, taken the same ways as the checker's. */
export function openGamePlaytest() {
  void import('../playtest/playtestSheet').then(({ openPlaytest }) => openPlaytest({
    project: () => state.project,
    roomNow: () => state.roomId,
    goTo,
    fix: async (ops, label) => !!(await runOps(ops, { by: '🤖 Playtest', intro: label, review: 'auto', selectMade: true })),
    workflow: (id, answers) => { void import('./assistantLink').then((m) => m.startAssistantWorkflow(id, answers)); },
  }));
}
