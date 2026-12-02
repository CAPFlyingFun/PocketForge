// editor/assistantLink.ts
// ------------------------------------------------------------
// 🧭 THE FORGE ASSISTANT, WIRED IN: everything it may use (assistant/types.ts AssistantDeps) is given here, from the
// editor's own parts -- the project, where the maker is, Say it (sayHere.ts), the operations layer (opsRun.ts), undo,
// the workflows, the project checker, the one index of what PocketForge knows (knowledge.ts) and the Feature Finder's
// ▶ Show me. Made the first time 🧭 is tapped (it isn't loaded before), the same one after.
// ------------------------------------------------------------
import type { AssistantDeps, FeatureRef } from '../assistant/types';
import type { AssistantHandle } from '../assistant/assistant';
import type { Issue } from '../checker/types';
import { openAssistant } from '../assistant/assistant';
import { CHECKER } from '../checker';
import { earn } from '../progress';
import { GENRES } from '../create/genres';
import { homeStatus, keepNote, newGame } from '../home/homeLink';
import { toast } from '../ui';
import { aiAsk, aiReady, openForgeAi, type AiHooks } from '../ai/aiPanel';
import { autoSnapshot } from './snapshots';
import { library } from './libraryLink';
import { BUILT_IN_PACKS, sayEvent } from '../words';
import { WORKFLOW_API, readyParts } from '../workflows';
import { findKnowledge, knowFeatures } from '../knowledge';
import { FEATURES, showMe } from '../tutorial/finder';
import { isUpright } from '../tutorial/hooks';
import { changed, state, undoRedo } from './state';
import { checkHere, runOps } from './opsRun';
import { searchItems } from './search';
import { hereNow, readingOps, sayNow } from './sayHere';
import { nodeIcon } from './roomStage';

/** 🩺 The checker (checker/index.ts: never the sheet, so it needs no page). */
const checkFn = (): Issue[] => CHECKER.checkProject(state.project);

/** What a known thing is shown by: a feature itself, else the feature its kind lives in. */
function featureFor(kind: string, id: string): string {
  if (kind === 'feature') return id;
  if (kind === 'block') return 'blocks';
  if (kind === 'event') return 'events';
  if (kind === 'behaviour') return FEATURES.some((f) => f.id === `behaviour-${id}`) ? `behaviour-${id}` : FEATURES.some((f) => f.id === `bh-${id}`) ? `bh-${id}` : 'behaviours';
  return 'code';
}

let handle: AssistantHandle | null = null;
/** 📍 How well a thing in the game must match "find my …" for Forge to offer it (search.ts rate: 50 is every word in
 *  its kind or its words, 85 in its name): GAME TUNING. */
const FIND_IN_GAME_SCORE = 50;

function deps(): AssistantDeps {
  knowFeatures(FEATURES.map((f) => ({ kind: 'feature' as const, id: f.id, icon: f.icon, title: f.title, what: f.what, where: f.where, words: f.words })));
  return {
    project: () => state.project,
    here: () => hereNow('assistant'),
    say: (text, here) => sayNow(text, here),
    readingOps,
    runOps: (ops, opts) => runOps(ops, { ...opts, selectMade: true, quiet: true }),
    checkOps: (ops) => checkHere(ops),
    undo: () => undoRedo(-1),
    workflows: WORKFLOW_API,
    check: () => checkFn(),
    findInGame: (text) => searchItems(text)
      .filter((x) => (x.group === 'Nodes & UI' || x.group === 'Rooms') && x.score >= FIND_IN_GAME_SCORE)
      .slice(0, 4).map((x) => ({ label: x.title, detail: x.detail, go: x.go })),
    findFeatures: (text): FeatureRef[] => findKnowledge(text, 6).map(({ item }) => ({
      id: `${item.kind}:${item.id}`, icon: item.icon, title: item.title, what: item.what, where: item.where ?? '',
    })),
    showFeature: (ref) => {
      const [kind, ...rest] = ref.split(':');
      const id = rest.length ? featureFor(kind, rest.join(':')) : ref;
      const f = FEATURES.find((x) => x.id === id) ?? FEATURES.find((x) => x.id === 'blocks');
      if (f) showMe(f);
    },
    select: (id) => { state.selectedObjectId = id; state.selectedInstanceId = null; changed('selection'); },
    nodePicture: (id) => { const o = state.project.objects.find((x) => x.id === id); return o ? nodeIcon(o) : null; },
    upright: isUpright,
    moment: (name, id) => earn(name, { id }),
    newGames: {
      find: (text) => {
        const words = new Set(text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !['make', 'build', 'create', 'start', 'game', 'new', 'another', 'with', 'where', 'that', 'the', 'and'].includes(w)));
        return GENRES.map((g) => ({ g, n: g.words.split(/\s+/).filter((w) => words.has(w)).length + (words.has(g.id) ? 2 : 0) }))
          .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map(({ g }) => ({ id: g.id, icon: g.icon, name: g.name }));
      },
      open: (id) => { void import('../create/quickCreate').then((m) => m.openQuickCreate({ open: (p) => { if (!homeStatus().available && !confirm(`Make “${p.name}” in place of this game? ${keepNote()}`)) return; void newGame(p).then((ok) => { if (ok) toast(`${p.name}: tap ▶ Play`, 1800); }); } }, { start: id })); },
    },
    ai: {
      ready: () => aiReady(),
      ask: async (text, mode) => {
        const a = await aiAsk(text, mode, aiHooks());
        return { say: a.say + (a.applied ? '\n✓ Made (↶ undoes it).' : ''), problem: a.problem, plan: a.plan?.map((x, i) => `${i + 1}. ${x}`).join('\n'), by: a.by };
      },
      open: () => { openForgeAi(); },
    },
  };
}

/** 🤖 What Forge AI may use: the same parts as everything else (it changes nothing itself). */
export function aiHooks(): AiHooks {
  return {
    project: () => state.project,
    runOps: (ops, o) => runOps(ops, { ...o, selectMade: true }),
    snapshot: (r) => autoSnapshot(r),
    keep: async (def) => (await library()).put('mechanic', def, 'mine'),
    here: () => hereNow('assistant'),
    issues: () => checkFn(),
    readBack: (ev) => sayEvent(ev, BUILT_IN_PACKS),
    places: () => FEATURES.map((f) => ({ title: f.title, where: f.where })),
  };
}

function make(): AssistantHandle {
  const made = openAssistant(deps(), { readyParts });
  window.addEventListener('pocketforge:project', () => made.refresh());
  return made;
}

/** 🧭 Open or close the assistant (made the first time). */
export function toggleAssistant() {
  if (!handle) { handle = make(); return; }
  handle.toggle();
}
/** 🧭 Ask it something from elsewhere (a 🩺 button, a lesson): it opens and answers. */
export function askAssistant(text: string) {
  if (!handle) handle = make();
  else handle.show();
  void handle.ask(text);
}
/** Another project opened, or the layout changed. */
export function refreshAssistant() { handle?.refresh(); }
/** 🧭 Start a workflow in the assistant, some of its answers given (a 🩺 checker's fix). */
export function startAssistantWorkflow(id: string, answers?: Record<string, unknown>) {
  if (!handle) handle = make();
  void handle.startWorkflow(id, answers);
}
