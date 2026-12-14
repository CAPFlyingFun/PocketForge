// create/newProject.ts
// ------------------------------------------------------------
// ✨ NEW PROJECT: every way to start a game, a card each, with a line on what it's for:
//   💬 Build with Say it          say what game you want and it walks you through, a step at a time (create/sayBuild.ts)
//   🆕 Start from scratch         an empty game: you add everything
//   ⚡ Quick Create               a kind of game and a few questions: a playable game in seconds (create/quickCreate.ts)
//   🧭 With the assistant         it asks what you want and builds it with you, a part at a time
//   🧩 From a template            a small working game to change
//   🎓 Learn by making one        the Academy: a whole game, step by step
//   ⤒ Import a project            a .zip saved from PocketForge (this device or another)
//   🤖 With AI                    shown only when an AI is set up and ready (hooks.aiReady())
// A card closes the sheet and hands over to the editor's own way of doing it (NewProjectHooks): this file only
// offers them. Nothing here is ever locked, and nothing a made game plays needs any of them.
//
// Phone first: one card a row held upright (430 wide), two a row held sideways (932 × 430, the sheet scrolls); every
// card 60 px tall at least; the editor's own colours (style.css). Every control has a data-role.
// ------------------------------------------------------------
import './create.css';
import type { Project } from '../types';
import type { WorkflowApi } from '../workflows/types';
import { h, sheet } from '../ui';
import { emptyGame } from '../sample';
import { openQuickCreate } from './quickCreate';
import { openSayBuild } from './sayBuild';

/** What ✨ New project asks of the editor: each way to start, done its own way. */
export interface NewProjectHooks {
  /** 🎮 A game made here opened in the editor (as a new game of Your games): an empty one, or one ⚡ Quick Create
   *  made (`made`: what was made, a line a step). */
  open(project: Project, made?: string[]): void | Promise<void>;
  /** 🆕 An empty game, the editor's own way (a name of its own: "My Game 2"); left out, open(blankProject()). */
  scratch?(): void;
  /** 🧭 The assistant, to build a game with you. */
  assistant(): void;
  /** 🧩 The templates (🏠 Home's row of them, or File › New from template). */
  templates(): void;
  /** 🎓 The Academy. */
  academy(): void;
  /** ⤒ A .zip picked and opened. */
  importZip(): void;
  /** 🤖 Is an AI set up and ready? (Its card shows only then.) */
  aiReady(): boolean;
  /** 🤖 Start one with the AI. */
  ai(): void;
}

/** One way to start: its card. */
export interface StartWay {
  id: 'say' | 'scratch' | 'quick' | 'assistant' | 'template' | 'academy' | 'import' | 'ai';
  icon: string;
  title: string;
  /** What it's for, in a line. */
  line: string;
}

/** ✨ The ways to start, in the order they're offered (🤖 With AI last, and only when it's ready). */
export const START_WAYS: StartWay[] = [
  { id: 'say', icon: '💬', title: 'Build with Say it', line: 'Say what game you want; it walks you through it, a small step at a time. Skip or cancel any time.' },
  { id: 'scratch', icon: '🆕', title: 'Start from scratch', line: 'An empty game: you add every node, event and room yourself.' },
  { id: 'quick', icon: '⚡', title: 'Quick Create', line: 'Pick a kind of game and answer a few questions (or none): it’s made, ready to play.' },
  { id: 'assistant', icon: '🧭', title: 'With the assistant', line: 'Say what you want; it asks a little and builds it with you, a part at a time.' },
  { id: 'template', icon: '🧩', title: 'From a template', line: 'A small working game — a platformer, a racer, match-3… — to change into yours.' },
  { id: 'academy', icon: '🎓', title: 'Learn by making one', line: 'The Academy: a whole game made step by step, each step shown and explained.' },
  { id: 'import', icon: '⤒', title: 'Import a project', line: 'Open a .zip saved from PocketForge, on this device or another.' },
  { id: 'ai', icon: '🤖', title: 'With AI', line: 'Describe your game and the AI drafts it; you look at every change first.' },
];

/** The ways offered now: all of them, but 🤖 With AI only when it's ready. */
export function startWays(aiReady: boolean): StartWay[] {
  return START_WAYS.filter((w) => w.id !== 'ai' || aiReady);
}

/** ✨ Open the New project sheet. Returns close(). */
export function openNewProject(hooks: NewProjectHooks, opts: { api?: WorkflowApi } = {}): () => void {
  let ready = false;
  try { ready = !!hooks.aiReady(); } catch { /* (not ready) */ }
  const go: Record<StartWay['id'], () => void> = {
    say: () => { openSayBuild({ open: (p, made) => hooks.open(p, made), back: () => openNewProject(hooks, opts) }, { api: opts.api }); },
    scratch: () => (hooks.scratch ? hooks.scratch() : void hooks.open(emptyGame())),
    quick: () => { openQuickCreate({ open: (p, made) => hooks.open(p, made), back: () => openNewProject(hooks, opts) }, { api: opts.api }); },
    assistant: () => hooks.assistant(),
    template: () => hooks.templates(),
    academy: () => hooks.academy(),
    import: () => hooks.importZip(),
    ai: () => hooks.ai(),
  };
  const body = h('div', { class: 'np', 'data-role': 'new-project' },
    h('p', { class: 'np-lead' }, 'How would you like to start? Every way ends in a game that’s all yours.'),
    h('div', { class: 'np-ways', role: 'list' },
      startWays(ready).map((w) => h('button', {
        class: 'np-way' + (w.id === 'say' ? ' np-way-star' : ''), role: 'listitem', 'data-role': `new-${w.id}`, 'aria-label': `${w.title}: ${w.line}`,
        onclick: () => { close(); go[w.id](); },
      },
      h('span', { class: 'np-way-icon', 'aria-hidden': 'true' }, w.icon),
      h('span', { class: 'np-way-text' }, h('b', { class: 'np-way-title' }, w.title), h('span', { class: 'np-way-line' }, w.line))))),
  );
  const close = sheet('✨ New project', body, { wide: true });
  return close;
}
