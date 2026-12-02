// assistant/brain.ts
// ------------------------------------------------------------
// 🧭 THE FORGE ASSISTANT'S BRAIN: a request in, what to do about it out -- decided (and why, `route`), then done
// (`respond`) through what the editor hands it (AssistantDeps). No page: the drawer (assistant.ts) shows what it says.
//
// A REQUEST IS, in this order:
//   • an ANSWER to the workflow question being asked (an option by its words, a number, a node by its name, "it",
//     yes / no), or ⏭ skip / ↩ back / ✕ stop -- or, while a 🎓 part is being taught, "done" / "do it" / "go on";
//   • ↶ UNDO ("undo that"), ↷ redo (not here: said so), 🔁 AGAIN ("do it again": the last change said again);
//   • 🎓 🤝 ⚡ THE WAY OF BUILDING ("teach me", "build it with me", "build it for me" -- and the rest of the request);
//   • HELLO / HELP / THANKS;
//   • 🩺 CHECK ("what's wrong?", "why doesn't it work?"): the checker's issues, errors first, each fix one tap;
//   • 🔎 WHERE / HOW ("where is…", "how do I…", "show me…"): the Feature Finder's best few, ▶ Show me each;
//   • ⏩ "faster", "twice as fast" alone: said about the node last talked about;
//   • then, read with what it names ("it", "that plant", "my player" -- context.ts): a WORKFLOW that fits well
//     (started, with what the request already says: "make the ANT collect food" answers its node question Ant), or
//     a CHANGE IN ONE SENTENCE that 💬 Say it reads surely (applied: Review changes when it's big), or the ones that
//     may fit, offered as choices; a node it can't tell is a question first;
//   • and anything else: "I didn't catch that", the words it didn't know, and things it does know. Never a guess
//     dressed up as understanding.
// A WORKFLOW is a conversation: each question a message with its options as choices (nodes with their pictures),
// ⏭ Skip (its default) and ↩ Back; 🤝 Build with me does each part as it's answered (one undo step each); ⚡ Build
// for me asks only what it must and does it all at the end (one undo step, Review changes); 🎓 Teach me shows where
// each part is done (▶ Show me), and does a part only on 🪄 "Do this part for me". At the end it checks, ✓ / ✗.
// ------------------------------------------------------------
import type { AssistantDeps, ChatMessage, FeatureRef, Session } from './types';
import type { AnswerResult, Asking, StepOption, WorkflowDef, WorkflowMode, WorkflowRun } from '../workflows/types';
import type { Here, SayAnswer, SayReading } from '../say/types';
import type { Issue } from '../checker/types';
import type { Op, OpsResult } from '../ops/types';
import type { Project } from '../types';
import { followup, nameWords, nodeById, nodeName, norm, readContext, tokens, variants, type Mention } from './context';

/** Who the changes are by (Review changes says it, and undo's list). */
export const BY = '🧭 Forge Assistant';

/** How sure is sure (GAME TUNING). Workflow scores are findWorkflows' (0..1), Say it's are SayReading.sure (0..1). */
export const TUNING = {
  /** A workflow this good a fit is started at once… */
  workflowSure: 0.6,
  /** …when the next best is this far behind it; these are offered as choices. */
  workflowAhead: 0.15,
  workflowMaybe: 0.3,
  /** A Say it reading this sure, and this far ahead of the next, is applied (Review changes if it's big). */
  saySure: 0.8,
  sayAhead: 0.15,
  /** The most options shown as buttons (the rest: type a name), issues listed, features offered. */
  mostChoices: 12,
  mostIssues: 6,
  mostFeatures: 3,
};

/** 🎓 Each part of a run that's ready and not done, on its own: its title and teach line in words, and its changes
 *  (workflows/index.ts `readyParts`). Optional: without it a part's changes are asked of remainingOps. */
export type ReadyParts = (run: WorkflowRun, def: WorkflowDef, p: Project) => { part: number; title: string; teach?: { feature?: string; how: string }; ops: Op[] }[];

/** What the brain uses: the editor's hands, without what only draws (assistant.ts uses those) -- and, if it's
 *  handed in, `readyParts`. */
export type BrainDeps = Omit<AssistantDeps, 'nodePicture' | 'upright'> & { readyParts?: ReadyParts };

/** A button under a message. */
export type Choice = NonNullable<ChatMessage['choices']>[number];

/** What the brain keeps beside a conversation (sessions.ts keeps it on the device with it). */
export interface Notes {
  /** The workflow under way: 🎓 parts ready and waiting to be taught (by their index in `makes`), parts passed over
   *  (⏭ Go on), the check before a part was shown, and the node the request named (for its first node question). */
  wf?: { teach: number[]; passed: number[]; before?: boolean[]; prefill?: string[] };
  /** The last workflow finished (🪄 Do the rest / Make what's missing, after it). */
  finished?: WorkflowRun;
  /** The last change, for "do it again": a sentence for Say it, or a workflow. */
  again?: { say?: string; workflow?: string };
  /** When "carry on?" was last offered. */
  offered?: number;
}

/** One conversation as the brain talks in it. */
export interface Talk {
  deps: BrainDeps;
  session: Session;
  notes: Notes;
  /** A message added to the conversation (kept, and drawn). */
  post(m: ChatMessage): void;
  /** The conversation changed without a message (a choice picked, a workflow moved on): keep it. */
  save?(): void;
  /** ▶ Show me is about to point at something in the editor: the assistant gets out of its way. */
  beforeShow?(): void;
  /** Words put in the typing line for the maker to finish ("Where is "). */
  type?(text: string): void;
  now?(): number;
  /** Why the last request went the way it did (set by `respond`). */
  why?: string;
  /** 🎓 Each ready part alone (also looked for on `deps` and on `deps.workflows`). */
  readyParts?: ReadyParts;
}

/** Something said: typed, or a button tapped under a message. */
export type Input = { kind: 'text'; text: string } | { kind: 'choice'; message: ChatMessage; id: string };

/** An answer to the workflow question being asked. */
interface Answer { value: unknown; label: string; node?: string }

/** What a request was taken as, and why. */
export type Route = { why: string; nodes?: string[] } & (
  | { kind: 'empty' }
  | { kind: 'answer'; answer: Answer }
  | { kind: 'control'; what: 'skip' | 'back' | 'stop' }
  | { kind: 'part'; what: 'do' | 'did' | 'show' | 'next'; part: number }
  | { kind: 'not-an-answer' }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'again' }
  | { kind: 'mode'; mode: WorkflowMode; rest: string }
  | { kind: 'hello' }
  | { kind: 'help' }
  | { kind: 'thanks' }
  | { kind: 'check' }
  | { kind: 'where'; rest: string }
  | { kind: 'genre'; genres: { id: string; icon: string; name: string }[] }
  | { kind: 'ask-node'; mention: Mention; picked: string[] }
  | { kind: 'workflow'; def: WorkflowDef; mentions: Mention[] }
  | { kind: 'workflows'; defs: WorkflowDef[]; answer: SayAnswer; text: string }
  | { kind: 'say'; reading: SayReading; text: string }
  | { kind: 'readings'; answer: Extract<SayAnswer, { kind: 'readings' }>; text: string }
  | { kind: 'say-ask'; answer: Extract<SayAnswer, { kind: 'ask' }>; text: string }
  | { kind: 'unknown'; missed: string[]; hint?: string; missing: string[] }
  | { kind: 'tap'; message: ChatMessage; id: string }
  | { kind: 'choice'; id: string }
);

// ============================================================
// Small helpers
// ============================================================

const now = (talk: Talk) => talk.now?.() ?? Date.now();
/** A whole new game asked for: "make (me) a (new) … game", "start a new … game". */
const NEW_GAME = /\b(?:make|build|create|start)\b(?:\s+me)?\s+(?:a|an|another)?\s*(?:new\s+)?[\w\s-]*\bgame\b/;
const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const quote = (s: string) => `“${s}”`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
function safe<T>(fn: () => T, fallback: T): T { try { return fn(); } catch { return fallback; } }

/** A button's id: its kind and what it needs, each part encoded (kept with the conversation, so a reload keeps it). */
export const cid = (...parts: (string | number)[]) => parts.map((x) => encodeURIComponent(String(x))).join('|');
const parseCid = (id: string) => id.split('|').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });

/** A message from the assistant (posted, and handed back). */
function forge(talk: Talk, text: string, extra: Partial<Omit<ChatMessage, 'from' | 'text' | 'at'>> = {}): ChatMessage {
  const m: ChatMessage = { from: 'forge', text, at: now(talk) };
  if (extra.choices?.length) m.choices = extra.choices;
  if (extra.changes?.length) m.changes = extra.changes;
  talk.post(m);
  return m;
}
const mine = (talk: Talk, text: string) => talk.post({ from: 'me', text, at: now(talk) });

function here(talk: Talk): Here {
  const h = safe(() => talk.deps.here(), { where: 'assistant' } as Here);
  return { ...h, where: 'assistant', lastNode: talk.session.lastNode };
}

/** A value, said: a node's id as its name, true as yes, a list with commas. */
function display(v: unknown, p: Project): string {
  if (Array.isArray(v)) return v.map((x) => display(x, p)).join(', ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string') return nodeById(p, v)?.name ?? v;
  if (v === undefined || v === null) return '';
  return String(v);
}

/** A workflow's words with its answers put in ("{player} walks" → "Ant walks"). */
function fill(text: string | undefined, run: WorkflowRun, p: Project): string {
  if (!text) return '';
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (key in run.answers ? display(run.answers[key], p) || '…' : all));
}

/** The words of a sentence that carry its meaning ("the", "a", "please"… left out). */
const FILLERS = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'its', 'this', 'that', 'these', 'those', 'is', 'are', 'was', 'be', 'do', 'does', 'did', 'i', 'me', 'you', 'we', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'some', 'any', 'please', 'there', 'here', 'thing', 'things', 'one', 'ones', 'find', 'can', 'could', 'would', 'should', 'how', 'where', 'what', 'which', 'show', 'get', 'it', 'and', 'or', 'so', 'just', 'now', 'again', 'want', 'like', 'need', 'put']);
const meaningWords = (text: string) => tokens(text).map((t) => t.w).filter((w) => !FILLERS.has(w));

// ============================================================
// The tables: patterns, not understanding
// ============================================================

const HELLO = /^(?:hi|hello|hey|hiya|howdy|yo|hey there|hi there|hello there|good (?:morning|afternoon|evening)|greetings)(?: forge)?$/;
const HELP = /^(?:help|help me|help please|what can you do|what do you do|what can i (?:say|ask|do)|what can i do here|how does this work|how do you work|what are you|who are you|options|commands|examples|\?+)$/;
const THANKS = /^(?:thanks|thank you|thankyou|thx|ty|cheers|great|awesome|cool|nice|perfect|brilliant|lovely|ok|okay|ok thanks|okay thanks|great thanks|got it|thanks forge|thank you forge)(?: (?:so much|a lot|very much))?$/;
const CHECK = [
  /^check(?: (?:my|the|this) (?:game|project))?(?: for (?:me|problems|bugs|errors|mistakes))?$/,
  /^(?:check (?:it|everything|my work)|any (?:problems|bugs|errors)|(?:find|show) (?:me )?(?:the )?(?:problems|bugs|errors|mistakes)|debug(?: (?:my|the|this) game)?|diagnose(?: (?:my|the) game)?|is (?:my game|it|everything) (?:ok|okay|alright|broken|working))$/,
  /\bwhat(?:'s| is| are) (?:wrong|broken|missing)\b/,
  /^why (?:does|doesn't|does not|isn't|is not|won't|will not|can't|cannot|don't|do not|aren't|are not|didn't|did not|wont|doesnt|isnt|cant|dont)\b/,
  /\b(?:doesn't|does not|don't|do not|isn't|is not|not|doesnt|dont|isnt) (?:work|working|works)\b/,
  /\b(?:nothing|it) (?:works|happens)\b/,
  /\b(?:my game|it|everything)(?: is|'s) broken\b/,
];
const WHERE = /^(?:where(?:'s| is| are|'re| do i find| can i find| do i| can i| would i find| does)?|how (?:do|can|would|should|could) (?:i|you|we)|how to|show me(?: where)?(?: (?:is|are|the|to))?|find(?: me)?|i (?:can't|cant|cannot) find|what(?:'s| is| are| does| do)|look(?:ing)? for|search(?: for)?)(?:\s+(.*))?$/;
const MODES: [RegExp, WorkflowMode][] = [
  [/^(?:teach me(?: how)?(?: to)?|show me how(?: to)?|i (?:want|'d like|would like) to learn(?: how)?(?: to)?|let me do it(?: myself)?|i'll do it(?: myself)?|i will do it myself|learn(?: how)?(?: to)?|teach)(?:\s+|$)/, 'teach'],
  [/^(?:build it with me|build with me|let'?s build it together|let'?s build together|let'?s do it together|together|with me|help me build it|do it with me|step by step|build it together)(?:\s+|$)/, 'with'],
  [/^(?:build it for me|build for me|do it for me|just do it|make it for me|you do it|do it all|do everything|for me|build it all|build everything)(?:\s+|$)/, 'for'],
];
const MODE_AFTER: [RegExp, WorkflowMode][] = [
  [/(?:,|\s)\s*(?:teach me|and teach me|show me how)$/, 'teach'],
  [/(?:,|\s)\s*(?:together|with me|step by step)$/, 'with'],
  [/(?:,|\s)\s*(?:for me|all at once)$/, 'for'],
];
const SKIP = /^(?:skip(?: (?:it|this|that|this one|this question|that one))?|next|pass|default|use the default|the default|whatever|i don't mind|don't mind|you choose|you pick|your choice|any|anything|dunno|i don't know|not sure|no idea)$/;
const BACK = /^(?:back|go back|previous|the one before|change (?:my )?(?:last )?answer|wait go back|back please|go back please)$/;
const STOP = /^(?:stop|cancel|quit|exit|never ?mind|forget (?:it|that)|stop (?:this|that|it)|leave it|abort|i'm done|im done|done for now|stop the workflow)$/;
const PART: [RegExp, 'do' | 'did' | 'show' | 'next'][] = [
  [/^(?:do it(?: for me)?|you do it|do this(?: part)?(?: for me)?|do that(?: for me)?|do this one|make it|please do it)$/, 'do'],
  [/^(?:done|i did it|did it|i've done it|i have done it|finished|i'm done|im done|all done|it's done|its done|ok done|yes done|i did|there)$/, 'did'],
  [/^(?:show me|where|where is it|show|how)$/, 'show'],
  [/^(?:next|go on|skip|carry on|continue|move on|later|skip it)$/, 'next'],
];
const YES = /^(?:yes|yeah|yep|yup|ya|yea|sure|ok|okay|please|on|true|y|correct|right|of course|definitely|absolutely|go ahead|do it|yes please)$/;
const NO = /^(?:no|nope|nah|not|off|false|n|don't|do not|never|no thanks|no thank you)$/;
/** A clear yes to an offer's one button ("ok" is a thank-you, not a yes to a change). */
const CONSENT = /^(?:yes|yeah|yep|yup|ya|yea|sure|please|go ahead|do it|yes please|of course|definitely|absolutely|go on|carry on)$/;

/** How each way of building is said. */
export const MODE_LINE: Record<WorkflowMode, string> = {
  teach: '🎓 Teach me: I’ll ask, then show you where each part is done — you do it (🪄 if you’d like me to).',
  with: '🤝 Build with me: I’ll ask, and build each part as you answer.',
  for: '⚡ Build for me: I’ll ask only what I must, then build it all at once.',
};
const LEVEL_ICON: Record<Issue['level'], string> = { error: '⛔', warning: '⚠️', tip: '💡' };

/** Chips of things it knows (an empty conversation's, and after "I didn't catch that"). */
export const EXAMPLES: { text: string; type?: boolean }[] = [
  { text: 'Make my player move' },
  { text: 'Add health' },
  { text: 'Coins to collect' },
  { text: 'Check my game' },
  { text: 'Where is ', type: true },
];
export const exampleChoices = (n = EXAMPLES.length): Choice[] => EXAMPLES.slice(0, n).map((e) => (e.type
  ? { id: cid('type', e.text), label: `${e.text.trim()}…?` }
  : { id: cid('send', e.text), label: e.text }));

// ============================================================
// Answers to a workflow's question
// ============================================================

const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** The first number said: 5, -2.5, "five", "twenty five", "a hundred", "half". Null: none. */
export function numberIn(text: string): number | null {
  const t = norm(text);
  const digits = /(?:^|[^\p{L}\p{N}.])(-?\d+(?:\.\d+)?)(?![\p{L}\p{N}])/u.exec(` ${t}`);
  if (digits) return parseFloat(digits[1]);
  const ws = t.split(' ');
  let total = 0, cur = 0, seen = false;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (w in UNITS) { cur += UNITS[w]; seen = true; }
    else if (w in TENS) { cur += TENS[w]; seen = true; }
    else if (w === 'hundred' && (seen || ws[i - 1] === 'a')) { cur = (cur || 1) * 100; seen = true; }
    else if (w === 'thousand' && (seen || ws[i - 1] === 'a')) { total += (cur || 1) * 1000; cur = 0; seen = true; }
    else if ((w === 'and' || w === 'a') && seen) continue;
    else if (w === 'a' && (ws[i + 1] === 'hundred' || ws[i + 1] === 'thousand')) continue;
    else if (seen) break;
  }
  if (seen) return total + cur;
  if (/\bhalf\b/.test(t)) return 0.5;
  if (/\b(?:a )?quarter\b/.test(t)) return 0.25;
  return null;
}

/** yes / no said. */
export function yesNo(text: string): boolean | null {
  const t = norm(text);
  if (YES.test(t)) return true;
  if (NO.test(t)) return false;
  return null;
}

/** Words that may come with an answer ("use the ant", "5 please", "Ant I think"). */
const WITH_AN_ANSWER = new Set(['use', 'pick', 'choose', 'take', 'one', 'ones', 'please', 'go', 'then', 'ok', 'okay', 'select', 'about', 'around', 'roughly', 'maybe', 'perhaps', 'think', 'guess', 'say', "let's", 'lets', 'at', 'be', 'should', 'will', 'yes', 'option', 'number', 'seconds', 'second', 'secs', 'px', 'pixels', 'points', 'times', 'percent', '%', 'hp']);
/** What's said besides an answer: the words that carry meaning, less those of the answer and of the question. An
 *  answer comes with one such word at the most ("make it 5"); "make it red" or "add 1 to the score" is a request. */
function besides(text: string, answerWords: string[], question: string): string[] {
  const ok = new Set([...answerWords.flatMap(variants), ...meaningWords(question).flatMap(variants)]);
  return meaningWords(text).filter((w) => !WITH_AN_ANSWER.has(w) && !variants(w).some((v) => ok.has(v)));
}

/** "the second one", "2", "last": an option by its place (from 1; -1 the last). */
function placeOf(t: string): number | null {
  const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1, '1st': 1, '2nd': 2, '3rd': 3 };
  const m = /^(?:the |number |option )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|1st|2nd|3rd|\d+)(?:th)?(?: one| option)?$/.exec(t);
  if (!m) return null;
  return ORD[m[1]] ?? (parseInt(m[1], 10) || null);
}

const stripIcon = (label: string) => label.replace(/^[^\p{L}\p{N}]+/u, '').trim();

/** An option by what was said: its words or value exactly, its place, or the one whose words it says most of (with
 *  nothing much else said -- `most` other words: "the arrow keys please" is the Arrow keys, "make the rock red"
 *  isn't the Rock). */
function optionBy(text: string, opts: { label: string; value?: unknown }[], question = '', most = 1): number {
  if (!opts.length) return -1;
  const t = norm(text);
  for (let i = 0; i < opts.length; i++) {
    const o = opts[i];
    if (norm(o.label) === t || norm(stripIcon(o.label)) === t || (o.value !== undefined && norm(String(o.value)) === t)) return i;
  }
  const place = placeOf(t);
  if (place !== null) { const i = place < 0 ? opts.length + place : place - 1; if (opts[i]) return i; }
  const said = tokens(text).map((x) => x.w);
  let best = -1, bestScore = 0, tie = false;
  opts.forEach((o, i) => {
    const words = [...new Set([...meaningWords(stripIcon(o.label)), ...(typeof o.value === 'string' && !/^[\w-]{12,}$/.test(o.value) ? nameWords(o.value) : [])])];
    if (!words.length) return;
    const hits = words.filter((w) => said.some((s) => s === w || variants(s).includes(w)));
    if (!hits.length || besides(text, words, question).length > most) return;
    const score = hits.length / words.length + hits.length * 0.01;
    if (score > bestScore + 1e-9) { best = i; bestScore = score; tie = false; } else if (Math.abs(score - bestScore) < 1e-9) tie = true;
  });
  return tie ? -1 : best;
}

/** A button under the assistant's last message, typed instead of tapped: "yes" (its one choice), "no" (its ✕),
 *  "the second one", or its words. Not a workflow question's: those are answers (answerIn). */
function typedChoice(talk: Talk, text: string): { message: ChatMessage; id: string; label: string } | null {
  const msgs = talk.session.messages;
  let m: ChatMessage | undefined;
  for (let i = msgs.length - 1; i >= 0 && !m; i--) if (msgs[i].from === 'forge') m = msgs[i];
  if (!m?.choices?.length || m.choices.some((c) => c.picked) || m.choices.some((c) => c.id.startsWith('wf.opt|') || c.id.startsWith('wf.skip|'))) return null;
  const cs = m.choices.filter((c) => !c.id.startsWith('type|'));
  const t = norm(text);
  const out = (c: Choice) => ({ message: m!, id: c.id, label: c.label });
  const real = cs.filter((c) => c.id !== 'none' && c.id !== 'wf.stop');
  if (CONSENT.test(t) && real.length === 1) return out(real[0]);
  if (NO.test(t)) { const n = cs.find((c) => c.id === 'none' || c.id === 'wf.stop'); return n ? out(n) : null; }
  // (typed, nothing but its words: "health" is ❤️ Health & damage; "make the rock fly" is a request of its own)
  const i = optionBy(text, cs.map((c) => ({ label: c.label })), m.text, 0);
  return i >= 0 ? out(cs[i]) : null;
}

/** A new node's name as said ("a new one called spider" → Spider). Null: it doesn't sound like a name. */
function newNameIn(text: string): string | null {
  let t = text.trim().replace(/^["'“‘]|["'”’]$/g, '');
  t = t.replace(/^(?:make |add |use |it's |its |it is )?(?:a |an |the )?(?:new )?(?:one |node |thing )?(?:called |named |name it |call it )?/i, '').trim();
  if (!t || t.length > 40 || t.split(/\s+/).length > 4 || !/^[\p{L}\p{N}_ -]+$/u.test(t)) return null;
  const n = norm(t);
  if (YES.test(n) || NO.test(n) || SKIP.test(n) || BACK.test(n) || STOP.test(n)) return null;
  return t === t.toLowerCase() ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

const COLOURS: Record<string, string> = { red: '#e53935', green: '#43a047', blue: '#1e88e5', yellow: '#fdd835', orange: '#fb8c00', purple: '#8e24aa', pink: '#ec407a', white: '#ffffff', black: '#000000', grey: '#9e9e9e', gray: '#9e9e9e', brown: '#795548', cyan: '#00acc1', gold: '#ffc107' };

/** What was said, as a free answer of its kind (words, an emoji, a key, a colour, a sound's name). */
function freeAnswer(text: string, kind: string): string | null {
  const t = text.trim().replace(/^["'“‘]|["'”’]$/g, '').trim();
  if (!t) return null;
  if (kind === 'color') { const n = norm(t); return COLOURS[n] ?? (/^#[0-9a-f]{3,8}$/i.test(t) ? t : null); }
  if (kind === 'key') {
    const n = norm(t).replace(/^the /, '').replace(/ key$/, '');
    const k = n.replace(/^(?:space ?bar)$/, 'space').replace(/^(?:arrow )?(left|right|up|down)(?: arrow)?$/, '$1').replace(/^return$/, 'enter');
    return k || null;
  }
  return t;
}

/**
 * The workflow question's answer in what was said, or null: an option (by its words, its value or its place), a
 * number for a number, a node by its name -- or "it", "my player" --, yes / no, a new node's name where one may be
 * made, and words for words.
 */
function answerIn(text: string, a: Asking, talk: Talk, picked: string[]): Answer | null {
  const kind = a.step.kind;
  const opts = a.options;
  const p = talk.deps.project();
  if (kind === 'number') {
    const n = numberIn(text);
    if (n !== null && besides(text, [], a.ask).filter((w) => !/^-?\d/.test(w) && !(w in UNITS) && !(w in TENS) && w !== 'hundred' && w !== 'thousand' && w !== 'half' && w !== 'quarter').length <= 1) {
      const o = opts.find((x) => Number(x.value) === n);
      return o ? { value: o.value, label: o.label } : { value: n, label: String(n) };
    }
  }
  if (kind === 'node' || kind === 'nodes') {
    const cx = readContext(text, p, { lastNode: talk.session.lastNode, selected: here(talk).node, picked });
    const named = cx.mentions.flatMap((m) => (m.node ? [m.node] : m.plural ? m.candidates ?? [] : []));
    const chosen = opts.filter((o) => o.node && named.includes(o.node));
    // (nothing much else said: "the ant", "it", "my player please" -- not "make it red")
    const saidWords = cx.mentions.flatMap((m) => tokens(m.words).map((x) => x.w));
    if (chosen.length && besides(text, saidWords, a.ask).length <= 1) {
      if (kind === 'nodes') return { value: chosen.map((o) => o.value), label: chosen.map((o) => o.label).join(', ') };
      if (chosen.length === 1) return { value: chosen[0].value, label: chosen[0].label, node: chosen[0].node };
      return null;
    }
  }
  const i = optionBy(text, opts, a.ask);
  if (i >= 0) { const o = opts[i]; return { value: kind === 'nodes' ? [o.value] : o.value, label: o.label, node: o.node }; }
  if (kind === 'bool') {
    const b = yesNo(text);
    if (b !== null) return { value: b, label: b ? 'Yes' : 'No' };
  }
  if (kind === 'node' && a.step.allowNew) {
    const name = newNameIn(text);
    if (name && !p.objects.some((x) => norm(x.name) === norm(name))) return { value: name, label: `＋ ${name}` };
  }
  if (kind === 'text' || kind === 'emoji' || kind === 'key' || kind === 'color' || (kind === 'sound' && !opts.length)) {
    const v = freeAnswer(text, kind);
    if (v !== null) return { value: v, label: v };
  }
  return null;
}

// ============================================================
// The workflow under way
// ============================================================

interface Under { def: WorkflowDef; run: WorkflowRun; asking: Asking | null; teaching?: number }

const defOf = (talk: Talk, id: string): WorkflowDef | undefined => safe(() => talk.deps.workflows.workflows().find((d) => d.id === id), undefined);

/** The workflow under way, the question it asks now, or the 🎓 part being taught. Null: none (or it's gone). */
function under(talk: Talk): Under | null {
  const run = talk.session.run;
  if (!run) return null;
  const def = defOf(talk, run.workflow);
  if (!def || def.version !== run.version) return null;
  const teaching = talk.notes.wf?.teach?.[0];
  if (teaching !== undefined) return { def, run, asking: null, teaching };
  const asking = safe(() => talk.deps.workflows.asking(run, def, talk.deps.project()), null);
  return { def, run, asking };
}

const wfNotes = (talk: Talk) => (talk.notes.wf ??= { teach: [], passed: [] });

/** The engine's `readyParts`, wherever it was handed in. */
function readyPartsOf(talk: Talk): ReadyParts | undefined {
  return talk.readyParts ?? talk.deps.readyParts ?? (talk.deps.workflows as { readyParts?: ReadyParts }).readyParts;
}

/** The parts ready and not done now, each alone (the engine's own words for its title and teach line, if it has
 *  `readyParts`). */
function partsReady(talk: Talk, u: Under): { part: number; title?: string; how?: string; ops?: Op[] }[] {
  const rp = readyPartsOf(talk);
  const p = talk.deps.project();
  if (rp) {
    const got = safe(() => rp(u.run, u.def, p), null);
    if (got) return got.map((x) => ({ part: x.part, title: x.title || undefined, how: x.teach?.how, ops: x.ops }));
  }
  return safe(() => talk.deps.workflows.remainingOps(u.run, u.def, p).parts, [] as number[]).map((part) => ({ part }));
}

/**
 * A part's own changes: the engine's `readyParts` -- or, without it, everything not done yet, asked of a copy of the
 * run with every other part counted done (none: it isn't ready, or the engine didn't say it alone).
 */
function partOps(talk: Talk, u: Under, k: number): Op[] {
  if (readyPartsOf(talk)) return partsReady(talk, u).find((x) => x.part === k)?.ops ?? [];
  const done = u.def.makes.map((_, i) => i).filter((i) => i !== k);
  const r = safe(() => talk.deps.workflows.remainingOps({ ...u.run, answers: { ...u.run.answers }, done }, u.def, talk.deps.project()), { ops: [] as Op[], parts: [] as number[] });
  return r.parts.length === 1 && r.parts[0] === k ? r.ops : [];
}

function partTitle(talk: Talk, u: Under, k: number): string {
  const own = readyPartsOf(talk) ? partsReady(talk, u).find((x) => x.part === k)?.title : undefined;
  return own || fill(u.def.makes[k]?.title, u.run, talk.deps.project()) || `${u.def.name}, part ${k + 1}`;
}

/** 🧾 Changes made the editor's way: null when refused or cancelled (nothing changed). */
async function runOps(talk: Talk, ops: Op[], opts: { intro?: string; review?: 'auto' | 'always' | 'never' }): Promise<Extract<OpsResult, { ok: true }> | null> {
  try {
    const res = await talk.deps.runOps(ops, { by: BY, ...opts });
    return res && res.ok ? res : null;
  } catch (e) {
    forge(talk, `✋ That didn’t work: ${errText(e)}`);
    return null;
  }
}

/** After a change: the node it made or named last is the one "it" means now. */
function afterChange(talk: Talk, res: Extract<OpsResult, { ok: true }>) {
  const n = [...res.made].reverse().find((m) => m.kind === 'node');
  if (n && n.kind === 'node') talk.session.lastNode = n.id;
}

function markDone(talk: Talk, u: Under, parts: number[]) {
  const fresh = parts.filter((k) => !u.run.done.includes(k));
  if (fresh.length) safe(() => { talk.deps.workflows.markDone(u.run, fresh); }, undefined);
  for (const k of fresh) if (!u.run.done.includes(k)) u.run.done.push(k);
}

/** 🤝 Each part applied as one undo step of its own (the part's title the intro), and said what it changed. */
async function applyParts(talk: Talk, u: Under, parts: number[], together: Op[]) {
  // (a part cancelled in Review changes isn't offered again with every answer after: 🪄 at the end does it)
  const wn = wfNotes(talk);
  const todo = parts.filter((k) => !u.run.done.includes(k) && !wn.passed.includes(k));
  if (!todo.length) return;
  if (todo.length < parts.filter((k) => !u.run.done.includes(k)).length) together = [];
  // (one part: the changes handed over are its own; several: each asked for alone)
  const each = todo.map((k) => ({ k, ops: todo.length === 1 && together.length ? together : partOps(talk, u, k) }));
  // (the engine gave them only together: done as one)
  if (each.every((x) => !x.ops.length) && together.length) {
    const title = todo.map((k) => partTitle(talk, u, k)).join(' · ');
    const res = await runOps(talk, together, { intro: title });
    if (!res) { for (const k of todo) if (!wn.passed.includes(k)) wn.passed.push(k); forge(talk, `✋ ${title}: nothing was changed. (🪄 I can do it at the end.)`); return; }
    markDone(talk, u, todo);
    afterChange(talk, res);
    forge(talk, `✓ ${title}`, { changes: res.lines });
    return;
  }
  for (const { k, ops } of each) {
    const title = partTitle(talk, u, k);
    if (!ops.length) { markDone(talk, u, [k]); continue; }
    const res = await runOps(talk, ops, { intro: title });
    if (!res) { if (!wn.passed.includes(k)) wn.passed.push(k); forge(talk, `✋ ${title}: nothing was changed. (🪄 I can do it at the end.)`); continue; }
    markDone(talk, u, [k]);
    afterChange(talk, res);
    forge(talk, res.lines.length ? `✓ ${title}` : `✓ ${title} — it was like that already.`, { changes: res.lines });
  }
}

/** ▶ Start a workflow: with what the request already says (its first node question: the node it named). */
export async function startWorkflow(talk: Talk, def: WorkflowDef, opts: { mode?: WorkflowMode; request?: string; mentions?: Mention[]; answers?: Record<string, unknown> } = {}) {
  const { deps, session } = talk;
  const p = deps.project();
  const was = session.run && session.run.workflow !== def.id ? defOf(talk, session.run.workflow) : undefined;
  if (opts.mode && opts.mode !== session.mode) session.mode = opts.mode;
  const mode = opts.mode ?? session.mode;
  let run: WorkflowRun;
  try { run = deps.workflows.startRun(def, mode, p, opts.answers); } catch (e) { forge(talk, `✋ I couldn’t start ${def.icon} ${def.name}: ${errText(e)}`); return; }
  session.run = run;
  const mentions = opts.mentions ?? (opts.request ? readContext(opts.request, p, { lastNode: session.lastNode, selected: here(talk).node }).mentions : []);
  // (not a node named like what the workflow is about -- "add health" with a node called Health -- nor a plural:
  // "coins to collect" names the kind of thing, not who does it)
  const topic = new Set(meaningWords(`${def.name} ${def.words}`).flatMap(variants));
  const named = mentions.filter((m) => m.node && !m.plural && (m.how !== 'name' || !meaningWords(m.words).every((w) => variants(w).some((v) => topic.has(v)))));
  talk.notes.wf = { teach: [], passed: [], prefill: named.length ? [named[0].node!] : [] };
  forge(talk, [`${def.icon} ${def.name} — ${def.what}`, MODE_LINE[mode], was ? `(${was.icon} ${was.name} is put down: what it made stays.)` : ''].filter(Boolean).join('\n'));
  await askNext(talk);
}

/** The question asked now -- or the 🎓 part to teach, or the end. */
async function askNext(talk: Talk): Promise<void> {
  const u = under(talk);
  if (!u) return;
  if (u.teaching !== undefined) { await teachNext(talk); return; }
  const a = u.asking;
  if (!a) { await finishWorkflow(talk, u); return; }
  const p = talk.deps.project();
  const wn = wfNotes(talk);
  // (the request named the node: its first node question answered with it, said so -- ↩ Back changes it)
  if (wn.prefill?.length && (a.step.kind === 'node' || a.step.kind === 'nodes')) {
    const id = wn.prefill[0];
    // (the node the player plays answers only a question about who plays: "add coins the hero collects" answered
    // What's collected? with Hero, and "the player reaches a node" Which node does the player reach? -- found
    // playtesting; it waits for a question that fits, or is let go)
    const playerOnly = !!a.step.notPlayer && !!p.objects.find((x) => x.id === id)?.playable;
    if (!playerOnly) wn.prefill = [];
    const o = playerOnly ? undefined : a.options.find((x) => x.node === id) ?? a.options.find((x) => x.value === id || norm(stripIcon(x.label)) === norm(nodeName(p, id)));
    if (o) {
      forge(talk, `${a.ask}\n→ ${stripIcon(o.label)}, from what you said (↩ Back to change it).`);
      await give(talk, { value: a.step.kind === 'nodes' ? [o.value] : o.value, label: o.label, node: o.node ?? id });
      return;
    }
  }
  const lines = [`${a.of > 1 ? `(${a.index} of ${a.of}) ` : ''}${a.ask}`];
  if (u.run.mode === 'teach' && a.teach?.how) lines.push(`🎓 ${fill(a.teach.how, u.run, p)}`);
  const step = a.step;
  if (step.kind === 'number' && (step.min !== undefined || step.max !== undefined)) lines.push(`(a number${step.min !== undefined ? ` from ${step.min}` : ''}${step.max !== undefined ? ` to ${step.max}` : ''})`);
  if (step.kind === 'node' && step.allowNew) lines.push('…or type a name for a new one.');
  if (step.kind === 'nodes') lines.push('(type several names to pick more than one)');
  const shown = a.options.slice(0, TUNING.mostChoices);
  if (a.options.length > shown.length) lines.push(`…and ${a.options.length - shown.length} more: type its name.`);
  const choices: Choice[] = shown.map((o) => ({ id: cid('wf.opt', step.id, JSON.stringify(o.value)), label: o.label, ...(o.icon ? { icon: o.icon } : {}), ...(o.node ? { node: o.node } : {}) }));
  if (step.kind === 'bool' && !a.options.length) choices.push({ id: cid('wf.opt', step.id, 'true'), label: 'Yes' }, { id: cid('wf.opt', step.id, 'false'), label: 'No' });
  if (u.run.mode === 'teach' && a.teach?.feature) choices.push({ id: cid('show', a.teach.feature), label: '▶ Show me' });
  if (!step.must || a.default !== undefined) {
    const d = a.default === undefined ? '' : a.options.find((o) => o.value === a.default)?.label ?? display(a.default, p);
    choices.push({ id: cid('wf.skip', step.id), label: `⏭ Skip${d ? ` (${stripIcon(d)})` : ''}` });
  }
  if (Object.keys(u.run.answers).length) choices.push({ id: cid('wf.back', step.id), label: '↩ Back' });
  choices.push({ id: 'wf.stop', label: '✕ Stop' });
  forge(talk, lines.join('\n'), { choices });
}

/** The question answered (checked by the workflow: a node that's there, a number in its range…). */
async function give(talk: Talk, ans: Answer) {
  const u = under(talk);
  if (!u?.asking) return;
  const p = talk.deps.project();
  let res: AnswerResult;
  try { res = talk.deps.workflows.answer(u.run, u.def, p, ans.value); } catch (e) { res = { ok: false, problem: errText(e) }; }
  if (res.ok) {
    const node = ans.node ?? (typeof ans.value === 'string' ? nodeById(p, ans.value)?.id ?? p.objects.find((o) => norm(o.name) === norm(String(ans.value)))?.id : undefined);
    if (node) talk.session.lastNode = node;
  }
  await afterAnswer(talk, u, res);
}

async function afterAnswer(talk: Talk, u: Under, res: AnswerResult) {
  talk.save?.();
  if (!res.ok) { forge(talk, `✋ ${res.problem}`); await askNext(talk); return; }
  if (u.run.mode === 'with' && res.parts.length) await applyParts(talk, u, res.parts, res.ops);
  else if (u.run.mode === 'teach') {
    // (🎓 the parts ready now -- the engine may say nothing back in 🎓: what's ready is asked of it)
    const wn = wfNotes(talk);
    const ready = [...new Set([...res.parts, ...partsReady(talk, u).map((x) => x.part)])].sort((a, b) => a - b);
    for (const k of ready) if (!u.run.done.includes(k) && !wn.teach.includes(k) && !wn.passed.includes(k)) wn.teach.push(k);
  }
  // (⚡ Build for me: nothing yet -- all of it at the end, as one)
  await askNext(talk);
}

/** 🎓 The next part ready to be taught: where it's done, ▶ Show me, 🪄 Do this part for me, I did it ✓, ⏭ Go on. */
async function teachNext(talk: Talk): Promise<void> {
  const wn = wfNotes(talk);
  const run = talk.session.run;
  const def = run && defOf(talk, run.workflow);
  const k = wn.teach[0];
  if (!run || !def) return;
  if (k === undefined) { await askNext(talk); return; }
  const u: Under = { def, run, asking: null, teaching: k };
  const make = def.makes[k];
  const p = talk.deps.project();
  wn.before = safe(() => talk.deps.workflows.checkRun(run, def, p), []).map((l) => l.ok);
  const how = (readyPartsOf(talk) ? partsReady(talk, u).find((x) => x.part === k)?.how : undefined) || fill(make?.teach?.how, run, p);
  const choices: Choice[] = [];
  if (make?.teach?.feature) choices.push({ id: cid('wf.part', 'show', k), label: '▶ Show me' });
  choices.push({ id: cid('wf.part', 'do', k), label: '🪄 Do this part for me' }, { id: cid('wf.part', 'did', k), label: 'I did it ✓' }, { id: cid('wf.part', 'next', k), label: '⏭ Go on' });
  forge(talk, `🎓 ${partTitle(talk, u, k)}\n${how || 'This part is made in the editor — 🪄 if you’d like me to.'}`, { choices });
}

/** 🎓 What was said about the part being taught. */
async function partDone(talk: Talk, what: 'do' | 'did' | 'show' | 'next', k: number) {
  const wn = wfNotes(talk);
  const run = talk.session.run;
  const def = run && defOf(talk, run.workflow);
  if (!run || !def || wn.teach[0] !== k) { forge(talk, 'That part’s been dealt with already.'); return; }
  const u: Under = { def, run, asking: null, teaching: k };
  const title = partTitle(talk, u, k);
  const p = talk.deps.project();
  if (what === 'show') {
    const f = def.makes[k]?.teach?.feature;
    if (!f) { forge(talk, 'I can’t point at this one — the line above says where it is.'); return; }
    talk.beforeShow?.();
    safe(() => { talk.deps.showFeature(f); }, undefined);
    talk.save?.();
    return;
  }
  if (what === 'do') {
    const ops = partOps(talk, u, k);
    if (ops.length) {
      const res = await runOps(talk, ops, { intro: title });
      if (!res) { forge(talk, `✋ ${title}: nothing was changed.`); return; }
      markDone(talk, u, [k]);
      afterChange(talk, res);
      forge(talk, `🪄 ${title}`, { changes: res.lines });
    } else {
      markDone(talk, u, [k]);
      forge(talk, `🪄 ${title} — there’s nothing to make for it now.`);
    }
  } else if (what === 'did') {
    markDone(talk, u, [k]);
    const before = wn.before ?? [];
    const lines = safe(() => talk.deps.workflows.checkRun(run, def, p), []);
    const newly = lines.filter((l, i) => l.ok && before[i] === false);
    forge(talk, newly.length ? `✓ I can see it: ${newly.map((l) => l.text).join(' · ')}` : '👍 OK! I’ll check all of it at the end.');
  } else {
    if (!wn.passed.includes(k)) wn.passed.push(k);
    forge(talk, '⏭ OK — on we go. (🪄 I can do it at the end.)');
  }
  wn.teach.shift();
  delete wn.before;
  await teachNext(talk);
}

/** The end: ⚡ all of it at once (one undo step, Review changes); 🤝 what's left part by part; 🎓 what's left taught;
 *  then the workflow's checks, ✓ / ✗, and ▶ Play to try it. */
async function finishWorkflow(talk: Talk, u: Under) {
  const { def, run } = u;
  const { deps } = talk;
  const rem = safe(() => deps.workflows.remainingOps(run, def, deps.project()), { ops: [] as Op[], parts: [] as number[] });
  const left = rem.parts.filter((k) => !run.done.includes(k));
  if (run.mode === 'for' && rem.ops.length) {
    const res = await runOps(talk, rem.ops, { intro: `${def.icon} ${def.name}: all of it at once`, review: 'always' });
    if (!res) {
      forge(talk, `Nothing was changed. ${def.icon} ${def.name} is ready whenever you are.`, { choices: [
        { id: 'wf.retry', label: '⚡ Build it now' },
        { id: cid('mode', 'with'), label: '🤝 Part by part instead' },
        { id: 'wf.stop', label: '✕ Stop' },
      ] });
      return;
    }
    markDone(talk, u, rem.parts);
    afterChange(talk, res);
    forge(talk, `✓ ${def.icon} ${def.name}: built`, { changes: res.lines });
  } else if (run.mode === 'with' && left.some((k) => !wfNotes(talk).passed.includes(k))) {
    await applyParts(talk, u, left, rem.ops);
  } else if (run.mode === 'teach') {
    const wn = wfNotes(talk);
    const fresh = left.filter((k) => !wn.passed.includes(k) && !wn.teach.includes(k));
    if (fresh.length) { wn.teach.push(...fresh); await teachNext(talk); return; }
  }
  const p = deps.project();
  const lines = safe(() => deps.workflows.checkRun(run, def, p), []);
  const missing = lines.filter((l) => !l.ok);
  const still = safe(() => deps.workflows.remainingOps(run, def, p), { ops: [] as Op[], parts: [] as number[] });
  const choices: Choice[] = [];
  if (still.ops.length) choices.push({ id: 'wf.rest', label: '🪄 Do the rest for me' });
  else if (missing.length) choices.push({ id: 'wf.all', label: '🪄 Make what’s missing' });
  talk.notes.finished = run;
  talk.notes.again = { workflow: def.id };
  if (!missing.length && !still.ops.length) safe(() => deps.moment?.('workflow.done', def.id), undefined);
  delete talk.notes.wf;
  talk.session.run = undefined;
  forge(talk, [
    missing.length || still.ops.length ? `🔎 ${def.icon} ${def.name}: nearly — not all of it is there yet.` : `✅ ${def.icon} ${def.name}: done!`,
    ...lines.map((l) => `${l.ok ? '✓' : '✗'} ${l.text}`),
    '▶ Play to try it.',
  ].join('\n'), { choices });
}

/** 🪄 After a workflow: what wasn't done (`rest`), or all of it again (`all`: what's missing; it's repeat-safe). */
async function doRest(talk: Talk, all: boolean) {
  const run = talk.notes.finished;
  const def = run && defOf(talk, run.workflow);
  if (!run || !def) { forge(talk, 'There’s nothing left to do for it.'); return; }
  const p = talk.deps.project();
  const use: WorkflowRun = all ? { ...run, answers: { ...run.answers }, done: [] } : run;
  const r = safe(() => talk.deps.workflows.remainingOps(use, def, p), { ops: [] as Op[], parts: [] as number[] });
  if (!r.ops.length) { forge(talk, 'There’s nothing left to do for it.'); return; }
  const res = await runOps(talk, r.ops, { intro: `${def.icon} ${def.name}: ${all ? 'what’s missing' : 'the rest'}` });
  if (!res) { forge(talk, 'Nothing was changed.'); return; }
  if (!all) safe(() => { talk.deps.workflows.markDone(run, r.parts); }, undefined);
  afterChange(talk, res);
  const lines = safe(() => talk.deps.workflows.checkRun(run, def, talk.deps.project()), []);
  forge(talk, [`✓ ${def.icon} ${def.name}: ${all ? 'made what was missing' : 'the rest is done'}`, ...lines.map((l) => `${l.ok ? '✓' : '✗'} ${l.text}`), '▶ Play to try it.'].join('\n'), { changes: res.lines });
}

/** "We were setting up … — carry on?" (on reopening, with a workflow under way). False: nothing under way. */
export function offerResume(talk: Talk, line: string): boolean {
  const run = talk.session.run;
  if (!run) return false;
  const def = defOf(talk, run.workflow);
  const choices: Choice[] = def && def.version === run.version
    ? [{ id: 'wf.resume', label: '▶ Carry on' }, { id: 'wf.stop', label: '✕ Drop it' }]
    : def ? [{ id: cid('wf.start', def.id), label: `▶ Start ${def.name} again` }, { id: 'wf.stop', label: '✕ Drop it' }]
      : [{ id: 'wf.stop', label: '✕ Drop it' }];
  talk.notes.offered = now(talk);
  forge(talk, line, { choices });
  return true;
}

// ============================================================
// Deciding
// ============================================================

/** "teach me to add health" → teach, "add health"; "add health for me" → for, "add health". */
function modeIn(t: string): { mode: WorkflowMode; rest: string } | null {
  for (const [re, mode] of MODES) { const m = re.exec(t); if (m) return { mode, rest: t.slice(m[0].length).trim() }; }
  for (const [re, mode] of MODE_AFTER) { const m = re.exec(t); if (m && m.index > 0) return { mode, rest: t.slice(0, m.index).replace(/[,\s]+$/, '').trim() }; }
  return null;
}

/** Say it's answer, and whether its best reading is sure (and whether it understood every word). */
function sayOf(talk: Talk, text: string) {
  const answer = safe<SayAnswer>(() => talk.deps.say(text, here(talk)), { kind: 'none', missed: [], hint: '' });
  const readings = answer.kind === 'readings' ? answer.readings : [];
  const best = readings[0];
  const ahead = !!best && (readings.length === 1 || best.sure - readings[1].sure >= TUNING.sayAhead);
  return {
    answer, readings, best,
    sure: !!best && ahead && best.sure >= TUNING.saySure,
    every: !!best && ahead && best.sure >= 0.999 && !best.missed.length,
  };
}

/** Its decision about a sentence for Say it alone ("do it again", "faster"). */
function sayRoute(talk: Talk, text: string, nodes: string[] = []): Route {
  const s = sayOf(talk, text);
  if (s.sure && s.best) return { kind: 'say', reading: s.best, text, nodes, why: `Say it is sure (${fmt(s.best.sure)}): ${s.best.said}` };
  if (s.answer.kind === 'ask') return { kind: 'say-ask', answer: s.answer, text, nodes, why: 'Say it can’t tell which: it asks' };
  if (s.answer.kind === 'readings' && s.readings.length) return { kind: 'readings', answer: s.answer, text, nodes, why: `Say it isn’t sure (${fmt(s.best!.sure)})` };
  return { kind: 'unknown', missed: s.answer.kind === 'none' ? s.answer.missed : [], hint: s.answer.kind === 'none' ? s.answer.hint : undefined, missing: [], nodes, why: 'Say it caught nothing' };
}

/**
 * 🧭 What a request is, and why -- nothing is changed (it asks Say it, the workflows and the Feature Finder what
 * they'd make of it). `picked`: the nodes chosen already for what it couldn't tell ("which ant?").
 */
export function route(text: string, talk: Talk, picked: string[] = []): Route {
  const t = norm(text);
  if (!t) return { kind: 'empty', why: 'nothing was said' };
  const { deps, session } = talk;
  const p = deps.project();
  const u = under(talk);

  // 1. the workflow under way: the 🎓 part being taught (done, do it, go on), ⏭ skip, ↩ back, ✕ stop
  if (u?.teaching !== undefined) {
    for (const [re, what] of PART) if (re.test(t)) return { kind: 'part', what, part: u.teaching, why: `${quote(t)} is about the part being taught` };
  }
  // (with nothing under way, only the plain words are taken so: "stop", "back", "skip" -- said so)
  const plain = !talk.session.run && /^(?:skip|next|back|go back|stop|cancel|quit|exit|abort|never ?mind)$/.test(t);
  if ((u || plain) && STOP.test(t)) return { kind: 'control', what: 'stop', why: `${quote(t)}: stop the workflow` };
  if ((u || plain) && BACK.test(t)) return { kind: 'control', what: 'back', why: `${quote(t)}: back to the question before` };
  if ((u?.asking || plain) && SKIP.test(t)) return { kind: 'control', what: 'skip', why: `${quote(t)}: skip the question` };
  if (!u && talk.session.run && STOP.test(t)) return { kind: 'control', what: 'stop', why: `${quote(t)}: drop the workflow that can't go on` };

  // 2. ↶ undo, ↷ redo, 🔁 again
  const f = followup(text);
  if (f?.kind === 'undo') return { kind: 'undo', why: `${quote(t)} is undo` };
  if (f?.kind === 'redo') return { kind: 'redo', why: `${quote(t)} is redo` };
  if (f?.kind === 'again') return { kind: 'again', why: `${quote(t)}: the last change again` };

  // 3. 🎓 🤝 ⚡ the way of building (and the rest of the request)
  const md = modeIn(t);
  if (md) return { kind: 'mode', mode: md.mode, rest: md.rest, why: `${quote(t)} picks ${md.mode === 'teach' ? '🎓 Teach me' : md.mode === 'with' ? '🤝 Build with me' : '⚡ Build for me'}` };

  // 4. hello, help; 🩺 check; 🔎 where / how
  if (HELLO.test(t)) return { kind: 'hello', why: 'a hello' };
  if (HELP.test(t)) return { kind: 'help', why: 'asked what it can do' };
  if (CHECK.some((re) => re.test(t))) return { kind: 'check', why: `${quote(t)} asks for the game to be checked` };
  const wh = WHERE.exec(t);
  if (wh) return { kind: 'where', rest: (wh[1] ?? '').trim(), why: `${quote(t)} asks where something is, or how` };
  // 4b. ⚡ a whole new game of a kind ("make me a platformer game", "build a new tower defense game"): Quick Create
  if (deps.newGames && NEW_GAME.test(t)) {
    const gs = safe(() => deps.newGames!.find(t), [] as { id: string; icon: string; name: string }[]);
    if (gs.length) return { kind: 'genre', genres: gs.slice(0, 3), why: `${quote(t)} asks for a new game: ${gs.map((g) => g.name).join(', ')}` };
  }

  // 5. the answer to the question being asked (an option by its words, a number, a node by its name, "it", yes / no)
  if (u?.asking) {
    const ans = answerIn(text, u.asking, talk, picked);
    if (ans) return { kind: 'answer', answer: ans, nodes: ans.node ? [ans.node] : [], why: `the answer to ${quote(u.asking.ask)}` };
  }
  // …or one of the buttons under the last thing it said, typed ("the second one", "yes", its words)
  const tap = typedChoice(talk, text);
  if (tap) return { kind: 'tap', message: tap.message, id: tap.id, why: `${quote(t)} is ${quote(tap.label)}, under the last message` };

  // 6. thanks
  if (THANKS.test(t)) return { kind: 'thanks', why: 'a thank-you' };

  // 7. ⏩ "faster", "twice as fast": about the node last talked about
  if (f?.kind === 'more') {
    const last = nodeById(p, session.lastNode)?.id ?? nodeById(p, here(talk).node)?.id ?? (p.objects.length === 1 ? p.objects[0].id : undefined) ?? (picked[0] && nodeById(p, picked[0])?.id);
    if (!last) {
      if (!p.objects.length) return { kind: 'unknown', missed: [], missing: [f.phrase], why: 'there are no nodes yet' };
      const mention: Mention = { how: 'it', words: f.phrase, start: 0, end: text.length, candidates: p.objects.map((o) => o.id), putIn: false };
      return { kind: 'ask-node', mention, picked, why: `${quote(f.phrase)}, but no node has been talked about yet` };
    }
    const r = sayRoute(talk, `make ${nodeName(p, last)} ${f.phrase}`, [last]);
    return { ...r, why: `${quote(f.phrase)} about ${nodeName(p, last)}, the node last talked about — ${r.why}` };
  }

  // 8. what it names; a workflow, or a change in a sentence
  const cx = readContext(text, p, { lastNode: session.lastNode, selected: here(talk).node, picked });
  const found = safe(() => deps.workflows.findWorkflows(text, 3), [] as { def: WorkflowDef; score: number }[]);
  const top = found[0], second = found[1];
  const wfSure = !!top && top.score >= TUNING.workflowSure && (!second || top.score - second.score >= TUNING.workflowAhead);
  const said = sayOf(talk, cx.sayText);
  const nodes = cx.nodes;
  if (cx.ask && !wfSure) {
    // (asked only when it matters: Say it reads the request with one of them put in, or a workflow may fit)
    const m = cx.ask;
    const probe = `${cx.sayText.slice(0, m.start)}${nodeName(p, m.candidates![0])}${cx.sayText.slice(m.end)}`;
    const tried = m.end <= cx.sayText.length && cx.sayText.slice(m.start, m.end) === m.words ? sayOf(talk, probe).answer : said.answer;
    if (said.answer.kind !== 'none' || tried.kind !== 'none' || found.some((w) => w.score >= TUNING.workflowMaybe)) {
      return { kind: 'ask-node', mention: m, picked, nodes, why: `${quote(m.words)} fits ${m.candidates?.length ?? 0} nodes` };
    }
  }
  if (said.every && said.best && !(wfSure && top.score >= 0.999)) return { kind: 'say', reading: said.best, text: cx.sayText, nodes, why: `Say it understood every word: ${said.best.said}` };
  if (wfSure) return { kind: 'workflow', def: top.def, mentions: cx.mentions, nodes, why: `${top.def.name} fits best (${fmt(top.score)}${second ? `; then ${second.def.name}, ${fmt(second.score)}` : ''})` };
  if (said.sure && said.best) return { kind: 'say', reading: said.best, text: cx.sayText, nodes, why: `Say it is sure (${fmt(said.best.sure)}): ${said.best.said}` };
  if (said.answer.kind === 'ask') return { kind: 'say-ask', answer: said.answer, text: cx.sayText, nodes, why: 'Say it can’t tell which: it asks' };
  const maybe = found.filter((w) => w.score >= TUNING.workflowMaybe).slice(0, 3);
  if (maybe.length) return { kind: 'workflows', defs: maybe.map((w) => w.def), answer: said.answer, text: cx.sayText, nodes, why: `not sure: ${maybe.map((w) => `${w.def.name} ${fmt(w.score)}`).join(', ')}` };
  if (said.answer.kind === 'readings' && said.readings.length) return { kind: 'readings', answer: said.answer, text: cx.sayText, nodes, why: `Say it isn’t sure (${fmt(said.best!.sure)})` };
  const unknown: Route = { kind: 'unknown', missed: said.answer.kind === 'none' ? said.answer.missed : [], hint: said.answer.kind === 'none' ? said.answer.hint || undefined : undefined, missing: cx.missing, nodes, why: 'nothing in the tables fits' };
  if (u?.asking) return { kind: 'not-an-answer', nodes, why: `not an answer to ${quote(u.asking.ask)}, and nothing else fits` };
  return unknown;
}

// ============================================================
// Doing
// ============================================================

/** The request a message answers: the maker's last words before it. */
function requestBefore(talk: Talk, m: ChatMessage): string | undefined {
  const msgs = talk.session.messages;
  const i = msgs.indexOf(m);
  for (let j = (i < 0 ? msgs.length : i) - 1; j >= 0; j--) if (msgs[j].from === 'me') return msgs[j].text;
  return undefined;
}

/** Say it's answer behind a message's choices (while the page is open; after a reload it's asked again). */
const sayBehind = new WeakMap<ChatMessage, { answer: SayAnswer; text: string }>();

/** 💬 A reading applied: Review changes when it's big (the editor decides), one undo step, said what changed. */
async function applyReading(talk: Talk, reading: SayReading, text: string) {
  let ops: Op[];
  try { ops = talk.deps.readingOps(reading); } catch (e) { forge(talk, `✋ I couldn’t make that: ${errText(e)}`); return; }
  const res = await runOps(talk, ops, { intro: `I understood: ${reading.said}` });
  const missed = reading.missed.length ? `\n(I didn’t use ${reading.missed.map(quote).join(', ')}.)` : '';
  if (!res) { forge(talk, `Nothing was changed. (I understood: ${reading.said})`); return; }
  afterChange(talk, res);
  const logic = reading.intents.find((i) => i.kind === 'logic');
  if (logic && logic.kind === 'logic' && !res.made.some((m) => m.kind === 'node')) talk.session.lastNode = logic.node;
  talk.notes.again = { say: text };
  forge(talk, `${res.lines.length ? `✓ ${reading.said}` : `✓ ${reading.said} — it was like that already.`}${missed}`, { changes: res.lines });
}

function offerReadings(talk: Talk, answer: Extract<SayAnswer, { kind: 'readings' }>, text: string) {
  const rs = answer.readings.slice(0, 3);
  const missed = [...new Set(rs.flatMap((r) => r.missed))];
  const m = forge(talk, `I’m not sure which you mean${missed.length ? ` (I didn’t know ${missed.map(quote).join(', ')})` : ''}:`, {
    choices: [...rs.map((r, i) => ({ id: cid('say', i), label: r.said })), { id: 'none', label: '✕ None of these' }],
  });
  sayBehind.set(m, { answer, text });
}

async function doCheck(talk: Talk) {
  const p = talk.deps.project();
  let issues: Issue[];
  try { issues = talk.deps.check(); } catch (e) { forge(talk, `✋ I couldn’t check the game: ${errText(e)}`); return; }
  if (!issues.length) { forge(talk, '🩺 I checked your game and found nothing wrong.\n▶ Play to try it.'); return; }
  const rank = { error: 0, warning: 1, tip: 2 } as const;
  issues = issues.map((i, n) => ({ i, n })).sort((a, b) => rank[a.i.level] - rank[b.i.level] || a.n - b.n).map((x) => x.i);
  const shown = issues.slice(0, TUNING.mostIssues);
  const choices: Choice[] = [];
  for (const i of shown) {
    if (i.fix) choices.push({ id: cid('fix', i.id), label: `${LEVEL_ICON[i.level]} ${i.fix.label}` });
    else if (i.where.node && nodeById(p, i.where.node)) choices.push({ id: cid('goto', i.where.node), label: `👀 ${nodeName(p, i.where.node)}`, node: i.where.node });
  }
  const errors = issues.filter((i) => i.level === 'error').length;
  forge(talk, [
    `🩺 I found ${issues.length} thing${issues.length === 1 ? '' : 's'} to look at${errors ? ` (${errors} will stop the game doing what it says)` : ''}:`,
    ...shown.map((i) => `${LEVEL_ICON[i.level]} ${i.text}`),
    issues.length > shown.length ? `…and ${issues.length - shown.length} more.` : '',
    choices.length ? 'Tap a fix to do it (↶ undo takes it back).' : '',
  ].filter(Boolean).join('\n'), { choices });
}

async function doFix(talk: Talk, id: string) {
  const issues = safe(() => talk.deps.check(), [] as Issue[]);
  const i = issues.find((x) => x.id === id);
  if (!i) { forge(talk, '✓ That one’s fixed already.'); return; }
  if (i.where.node) talk.session.lastNode = i.where.node;
  if (!i.fix) { forge(talk, `I don’t know a fix for that one: ${i.text}`); return; }
  if (i.fix.ops?.length) {
    const res = await runOps(talk, i.fix.ops, { intro: `🩺 ${i.fix.label}` });
    if (!res) { forge(talk, 'Nothing was changed.'); return; }
    afterChange(talk, res);
    const still = safe(() => talk.deps.check(), [] as Issue[]).some((x) => x.id === id);
    forge(talk, still ? `✓ ${i.fix.label} — but the checker still sees it: ${i.text}` : `✓ Fixed: ${i.fix.label}`, { changes: res.lines });
    return;
  }
  if (i.fix.workflow) {
    const def = defOf(talk, i.fix.workflow);
    if (!def) { forge(talk, `✋ Its fix is a workflow I don’t have (${i.fix.workflow}).`); return; }
    await startWorkflow(talk, def, { answers: i.fix.answers });
    return;
  }
  forge(talk, `I don’t know a fix for that one: ${i.text}`);
}

/** 🔎 The Feature Finder's best few for what's asked about (each word alone too, when all of them find nothing). */
function featuresFor(talk: Talk, rest: string): FeatureRef[] {
  const words = meaningWords(rest);
  if (!words.length) return [];
  const VERBS = new Set(['add', 'make', 'give', 'set', 'use', 'change', 'have', 'create', 'turn', 'let']);
  const tries = [words.join(' '), words.filter((w) => !VERBS.has(w)).join(' '), ...words.filter((w) => !VERBS.has(w))].filter((x, i, a) => x && a.indexOf(x) === i);
  const score = new Map<string, { f: FeatureRef; n: number; first: number }>();
  tries.forEach((q, ti) => {
    const found = safe(() => talk.deps.findFeatures(q), [] as FeatureRef[]);
    found.slice(0, 8).forEach((f, fi) => {
      const s = score.get(f.id) ?? { f, n: 0, first: ti * 100 + fi };
      s.n += ti < 2 ? 3 : 1;
      score.set(f.id, s);
    });
  });
  return [...score.values()].sort((a, b) => b.n - a.n || a.first - b.first).slice(0, TUNING.mostFeatures).map((s) => s.f);
}

/** 📍 What the last "where is…" found in the game: its choices' ways to go (a choice from an older answer: gone). */
let foundGo: (() => void)[] = [];

function doWhere(talk: Talk, rest: string) {
  const p = talk.deps.project();
  if (!meaningWords(rest).length) {
    forge(talk, 'What are you looking for? (the health bar, the joystick, saving…)', { choices: [
      { id: cid('type', 'Where is the '), label: 'Where is…?' },
      { id: cid('send', 'How do I add health'), label: 'How do I add health?' },
      { id: cid('send', 'Where is the joystick'), label: 'Where is the joystick?' },
    ] });
    return;
  }
  // 📍 THIS GAME's own things first ("find my Start button": the button in Room 2, not the editor's ▶ Play) --
  // the same search as 🔍; then the Feature Finder's how-tos
  const mine = safe(() => talk.deps.findInGame?.(rest) ?? [], [] as { label: string; detail?: string; go: () => void }[]).slice(0, TUNING.mostChoices > 4 ? 4 : TUNING.mostChoices);
  foundGo = mine.map((m) => m.go);
  const feats = featuresFor(talk, rest);
  const best = safe(() => talk.deps.workflows.findWorkflows(rest, 1), [] as { def: WorkflowDef; score: number }[])[0];
  const teach = best && best.score >= TUNING.workflowMaybe ? best.def : undefined;
  const cx = readContext(rest, p, { lastNode: talk.session.lastNode, selected: here(talk).node });
  const nodes = [...new Set(cx.mentions.filter((m) => m.how === 'name' && m.node).map((m) => m.node!))];
  const choices: Choice[] = [
    ...mine.map((m, i) => ({ id: cid('find', String(i)), label: `📍 ${m.label}${m.detail ? ` · ${m.detail}` : ''}` })),
    ...feats.map((f) => ({ id: cid('show', f.id), label: `▶ Show me: ${f.icon} ${f.title}` })),
    ...(teach ? [{ id: cid('wf.start', teach.id, 'teach'), label: `🎓 Teach me: ${teach.icon} ${teach.name}` }] : []),
    ...nodes.map((id) => ({ id: cid('goto', id), label: `👀 ${nodeName(p, id)}`, node: id })),
  ];
  if (nodes.length) talk.session.lastNode = nodes[nodes.length - 1];
  if (!mine.length && !feats.length && !teach && !nodes.length) {
    forge(talk, `I couldn’t find ${quote(rest)} in your game or the Feature Finder. Try another word — or one of these:`, { choices: exampleChoices(4) });
    return;
  }
  const lines = [
    ...(mine.length ? ['📍 In your game:', ...mine.map((m) => `${m.label}${m.detail ? ` — ${m.detail}` : ''}`)] : []),
    ...(feats.length ? [mine.length ? '🔎 And how-tos:' : '🔎 Here’s where:', ...feats.map((f) => `${f.icon} ${f.title} — ${f.where}`)] : []),
  ];
  forge(talk, lines.length ? lines.join('\n') : teach ? `I can teach you that, step by step:` : 'It’s a node in your game:', { choices });
}

function doUnknown(talk: Talk, r: Extract<Route, { kind: 'unknown' }>, text = '') {
  const lines = ['I didn’t catch that.'];
  if (r.missing.length) lines.push(`I don’t see ${r.missing.map(quote).join(' or ')} in this game.`);
  if (r.missed.length) lines.push(`Words I don’t know here: ${r.missed.slice(0, 6).map(quote).join(', ')}.`);
  if (r.hint) lines.push(`💬 ${r.hint}`);
  // 🤖 Forge AI (optional, your own key): offered when nothing offline understood it -- never used without a tap
  const ai = talk.deps.ai, ready = ai ? safe(() => ai.ready(), { ready: false }) : null;
  const aiChoices: Choice[] = !ai || !text ? [] : ready?.ready
    ? [{ id: cid('ai', 'build', text), label: '🤖 Ask Forge AI to build it' }, { id: cid('ai', 'ask', text), label: '🤖 Ask Forge AI how' }]
    : [{ id: cid('ai', 'setup'), label: '🤖 Forge AI (your own key)…' }];
  lines.push(aiChoices.length && ready?.ready ? 'Forge AI could try it, or these I do know:' : 'These I do know:');
  forge(talk, lines.join('\n'), { choices: [...aiChoices, ...exampleChoices(4)] });
}

/** 🤖 Forge AI asked (a tap): its answer said, what it changed made the editor's way (Review changes, one undo step). */
async function askAi(talk: Talk, mode: 'build' | 'ask', text: string) {
  const ai = talk.deps.ai;
  if (!ai) return;
  forge(talk, mode === 'build' ? '🤖 Asking Forge AI to build it… (it can take a little while)' : '🤖 Asking Forge AI…');
  const a = await ai.ask(text, mode).catch((e: unknown) => ({ say: '', problem: errText(e) } as { say: string; problem?: string; plan?: string; by?: string }));
  if (a.problem) { forge(talk, `✋ ${a.problem}`); return; }
  forge(talk, [a.say, a.plan].filter(Boolean).join('\n\n') + (a.by ? `\n— ${a.by}` : ''));
}

function setMode(talk: Talk, mode: WorkflowMode) {
  talk.session.mode = mode;
  const run = talk.session.run;
  if (run) run.mode = mode;
  talk.save?.();
}

/** The way of building changed: the workflow under way goes on in the new way (🎓 parts waiting: 🤝 does them now,
 *  ⚡ at the end). */
async function changeMode(talk: Talk, mode: WorkflowMode, rest: string) {
  const was = talk.session.run?.mode;
  setMode(talk, mode);
  const u = under(talk);
  const wn = talk.notes.wf;
  if (u && was === 'teach' && mode !== 'teach' && wn?.teach.length) {
    const waiting = wn.teach.splice(0);
    delete wn.before;
    forge(talk, MODE_LINE[mode]);
    if (mode === 'with') await applyParts(talk, { ...u, teaching: undefined }, waiting, []);
    if (!rest) { await askNext(talk); return; }
  } else if (rest) {
    forge(talk, MODE_LINE[mode]);
  } else if (u) {
    forge(talk, MODE_LINE[mode]);
    await askNext(talk);
    return;
  } else {
    forge(talk, `${MODE_LINE[mode]}\nWhat shall we build?`, { choices: exampleChoices(3) });
    return;
  }
  if (rest) await handleText(talk, rest, []);
}

/** A request typed (or a chip's words), decided and done. */
async function handleText(talk: Talk, text: string, picked: string[]): Promise<Route> {
  const r = route(text, talk, picked);
  talk.why = r.why;
  const { deps, session } = talk;
  const p = deps.project();
  if (r.nodes?.length) session.lastNode = r.nodes[r.nodes.length - 1];
  switch (r.kind) {
    case 'empty': break;
    case 'answer': await give(talk, r.answer); break;
    case 'control': await control(talk, r.what); break;
    case 'part': await partDone(talk, r.what, r.part); break;
    case 'not-an-answer': {
      forge(talk, 'I didn’t catch that as an answer. Pick one, type it another way, or ⏭ Skip / ↩ Back / ✕ Stop:');
      await askNext(talk);
      break;
    }
    case 'undo': {
      const ok = safe(() => deps.undo(), false);
      forge(talk, ok ? '↶ Undone.' : 'Nothing to undo.');
      break;
    }
    case 'redo': forge(talk, 'I can’t redo from here — the ↷ at the top does it.'); break;
    case 'again': await again(talk); break;
    case 'mode': await changeMode(talk, r.mode, r.rest); break;
    case 'hello': forge(talk, '👋 Hi! I’m the 🧭 Forge Assistant. I build with you from patterns I know — I don’t understand everything, and I’ll say when I don’t. Try one of these:', { choices: exampleChoices() }); break;
    case 'help': forge(talk, [
      'I’m the 🧭 Forge Assistant. I work offline, from patterns I know — so I don’t understand everything, and I’ll say when I don’t. I can:',
      '🧭 set something up step by step — “make my player move”, “add health”, “coins to collect”',
      '💬 make one change you say — “make the rock red”, “when tapped add 1 to the score”',
      '🩺 check your game — “what’s wrong?”',
      '🔎 find where something is — “where is the joystick?”',
      '↶ undo — “undo that”',
      '🎓 🤝 ⚡ teach you, build with you, or build it for you — the chips at the top',
    ].join('\n'), { choices: exampleChoices() }); break;
    case 'thanks': forge(talk, '🙂 You’re welcome!'); break;
    case 'check': await doCheck(talk); break;
    case 'where': doWhere(talk, r.rest); break;
    case 'ask-node': {
      const m = r.mention;
      const cands = m.candidates ?? [];
      const noPlayer = m.how === 'player' && !p.objects.some((o) => o.playable);
      const q = m.how === 'player' ? (noPlayer ? 'Which node is your player? (None is 🎮 playable yet.)' : 'Which of your players do you mean?') : m.start === 0 && m.end === text.length ? `${quote(m.words)} — for which node?` : `Which one do you mean by ${quote(m.words)}?`;
      const shown = cands.slice(0, TUNING.mostChoices);
      forge(talk, `${q}${cands.length > shown.length ? `\n…and ${cands.length - shown.length} more: type its name.` : ''}`, { choices: [
        ...shown.map((id) => ({ id: cid('ctx', JSON.stringify([...r.picked, id])), label: nodeName(p, id), node: id })),
        { id: 'none', label: '✕ Never mind' },
      ] });
      break;
    }
    case 'workflow': await startWorkflow(talk, r.def, { request: text, mentions: r.mentions }); break;
    case 'workflows': {
      const readings = r.answer.kind === 'readings' ? r.answer.readings.slice(0, 2) : [];
      const m = forge(talk, ['Did you mean one of these?', ...r.defs.map((d) => `${d.icon} ${d.name} — ${d.what}`)].join('\n'), { choices: [
        ...r.defs.map((d) => ({ id: cid('wf.start', d.id), label: `${d.icon} ${d.name}` })),
        ...readings.map((x, i) => ({ id: cid('say', i), label: `💬 ${x.said}` })),
        { id: 'none', label: '✕ None of these' },
      ] });
      sayBehind.set(m, { answer: r.answer, text: r.text });
      break;
    }
    case 'say': await applyReading(talk, r.reading, r.text); break;
    case 'readings': offerReadings(talk, r.answer, r.text); break;
    case 'say-ask': {
      const m = forge(talk, `💬 ${r.answer.question}`, { choices: [...r.answer.options.map((o, i) => ({ id: cid('sayask', i), label: o.label })), { id: 'none', label: '✕ Never mind' }] });
      sayBehind.set(m, { answer: r.answer, text: r.text });
      break;
    }
    case 'unknown': doUnknown(talk, r, text); break;
    case 'genre':
      forge(talk, '⚡ A whole new game? Quick Create makes one from a few questions — with a way to win and a way to lose — as a new game beside this one:', { choices: [
        ...r.genres.map((g) => ({ id: cid('genre', g.id), label: `⚡ ${g.icon} ${g.name}` })),
        { id: 'none', label: '✕ No — in this game' },
      ] });
      break;
    case 'tap': await handleChoice(talk, r.message, r.id, true); break;
    case 'choice': break;
  }
  // (something else asked in the middle of a workflow: back to its question, so it's the last thing said)
  if (['undo', 'redo', 'hello', 'help', 'thanks', 'say'].includes(r.kind)) {
    const u = under(talk);
    if (u && (u.asking || u.teaching !== undefined)) {
      forge(talk, '↩ Back to where we were:');
      await askNext(talk);
    }
  }
  return r;
}

async function control(talk: Talk, what: 'skip' | 'back' | 'stop') {
  const u = under(talk);
  const run = talk.session.run;
  if (what === 'stop') {
    if (!run) { forge(talk, 'There’s nothing under way to stop.'); return; }
    const def = defOf(talk, run.workflow);
    talk.session.run = undefined;
    delete talk.notes.wf;
    talk.save?.();
    forge(talk, def ? `✕ Stopped ${def.icon} ${def.name}. What it made stays (↶ undo takes it back).` : '✕ Stopped.');
    return;
  }
  if (!u) { forge(talk, 'There’s no workflow under way just now.'); return; }
  if (what === 'skip') {
    if (!u.asking) { forge(talk, 'There’s no question being asked just now.'); return; }
    let res: AnswerResult;
    try { res = talk.deps.workflows.skip(u.run, u.def, talk.deps.project()); } catch (e) { res = { ok: false, problem: errText(e) }; }
    await afterAnswer(talk, u, res);
    return;
  }
  // (↩ back: its answer forgotten. What was made stays made -- ↶ undo takes it back -- but a part made from the
  // answer forgotten is made again from the new one: it's no longer counted done. A part waiting to be taught comes
  // again with the question.)
  const p = talk.deps.project();
  if (!Object.keys(u.run.answers).length) { forge(talk, 'That’s the first question — there’s none before it.'); await askNext(talk); return; }
  safe(() => { talk.deps.workflows.back(u.run, u.def, p); }, undefined);
  const readyNow = safe(() => talk.deps.workflows.remainingOps({ ...u.run, answers: { ...u.run.answers }, done: [] }, u.def, p).parts, null as number[] | null);
  if (readyNow) u.run.done = u.run.done.filter((k) => readyNow.includes(k));
  const wn = wfNotes(talk);
  wn.teach = [];
  delete wn.before;
  talk.save?.();
  forge(talk, '↩ Back a question. (What was made stays made: ↶ undo takes it back.)');
  await askNext(talk);
}

/** 🔁 The last change again: a sentence said again (to the game as it is now), or a workflow offered again. */
async function again(talk: Talk) {
  const a = talk.notes.again;
  if (a?.say) {
    const r = sayRoute(talk, a.say);
    talk.why = `again: ${r.why}`;
    if (r.kind === 'say') await applyReading(talk, r.reading, r.text);
    else if (r.kind === 'readings') offerReadings(talk, r.answer, r.text);
    else forge(talk, `I can’t do ${quote(a.say)} again: Say it doesn’t read it now.`);
    return;
  }
  const def = a?.workflow ? defOf(talk, a.workflow) : undefined;
  if (def) { forge(talk, `Set up ${def.icon} ${def.name} again — for something else?`, { choices: [{ id: cid('wf.start', def.id), label: `▶ ${def.icon} ${def.name} again` }] }); return; }
  forge(talk, 'Do what again? I haven’t made a change in this conversation yet.');
}

/** What a button under a message does. Some say what was picked, as if typed (a question's answer); some just act
 *  (▶ Show me, 👀 a node). */
async function handleChoice(talk: Talk, message: ChatMessage, id: string, typed = false): Promise<Route> {
  const [kind, a1, a2] = parseCid(id);
  const choice = message.choices?.find((c) => c.id === id);
  // (tapped: what was picked is said, as if typed; typed: it was)
  const echo = () => { if (choice && !typed) mine(talk, choice.label); };
  const r: Route = { kind: 'choice', id, why: `${typed ? 'typed' : 'tapped'} ${choice?.label ?? id}` };
  if (!typed) talk.why = r.why;
  if (choice) choice.picked = true;
  talk.save?.();
  const { deps } = talk;
  const p = deps.project();
  switch (kind) {
    case 'send': if (!typed) mine(talk, a1); return handleText(talk, a1, []);
    case 'type': talk.type?.(a1); return r;
    case 'show': talk.beforeShow?.(); safe(() => { deps.showFeature(a1); }, undefined); return r;
    case 'find': { const go = foundGo[Number(a1)]; if (go) { talk.beforeShow?.(); safe(() => go(), undefined); } else forge(talk, 'That was an older answer: ask me again to find it.'); return r; }
    case 'goto': if (nodeById(p, a1)) { talk.session.lastNode = a1; safe(() => { deps.select(a1); }, undefined); talk.save?.(); } return r;
    case 'mode': echo(); await changeMode(talk, a1 as WorkflowMode, ''); return r;
    case 'undo': echo(); forge(talk, safe(() => deps.undo(), false) ? '↶ Undone.' : 'Nothing to undo.'); return r;
    case 'genre': echo(); safe(() => deps.newGames?.open(a1), undefined); return r;
    case 'ai':
      echo();
      if (a1 === 'setup') { safe(() => deps.ai?.open(), undefined); forge(talk, '🤖 Forge AI is optional: add your own OpenAI or Claude key (kept in memory only, never saved or shared), then ask again.'); return r; }
      await askAi(talk, a1 === 'build' ? 'build' : 'ask', a2 ?? '');
      return r;
    case 'none': echo(); forge(talk, 'OK. Say it another way, or try one of these:', { choices: exampleChoices(4) }); return r;
    case 'wf.start': {
      echo();
      const def = defOf(talk, a1);
      if (!def) { forge(talk, '✋ That workflow isn’t here any more.'); return r; }
      await startWorkflow(talk, def, { mode: a2 === 'teach' || a2 === 'with' || a2 === 'for' ? a2 : undefined, request: requestBefore(talk, message) });
      return r;
    }
    case 'wf.opt': {
      const u = under(talk);
      if (!u?.asking || u.asking.step.id !== a1) { forge(talk, 'That question’s been answered already (↩ Back goes to the one before).'); return r; }
      echo();
      let value: unknown;
      try { value = JSON.parse(a2); } catch { value = a2; }
      await give(talk, { value: u.asking.step.kind === 'nodes' && !Array.isArray(value) ? [value] : value, label: choice?.label ?? String(value), node: choice?.node });
      return r;
    }
    case 'wf.skip': case 'wf.back': {
      const u = under(talk);
      if (!u?.asking || u.asking.step.id !== a1) { forge(talk, 'That question’s been answered already.'); return r; }
      echo();
      await control(talk, kind === 'wf.skip' ? 'skip' : 'back');
      return r;
    }
    case 'wf.stop': echo(); await control(talk, 'stop'); return r;
    case 'wf.resume': {
      echo();
      if (!under(talk)) { forge(talk, 'There’s nothing to carry on with.'); return r; }
      await askNext(talk);
      return r;
    }
    case 'wf.part': {
      const what = a1 as 'do' | 'did' | 'show' | 'next';
      if (what !== 'show') echo();
      await partDone(talk, what, Number(a2));
      return r;
    }
    case 'wf.retry': {
      echo();
      const u = under(talk);
      if (!u) { forge(talk, 'There’s nothing to build now.'); return r; }
      await askNext(talk);
      return r;
    }
    case 'wf.rest': case 'wf.all': echo(); await doRest(talk, kind === 'wf.all'); return r;
    case 'say': case 'sayask': {
      echo();
      let behind = sayBehind.get(message);
      if (!behind) {
        // (after a reload: Say it is asked again, about the request this answered)
        const req = requestBefore(talk, message);
        if (req) {
          const cx = readContext(req, p, { lastNode: talk.session.lastNode, selected: here(talk).node });
          behind = { answer: safe<SayAnswer>(() => deps.say(cx.sayText, here(talk)), { kind: 'none', missed: [], hint: '' }), text: cx.sayText };
        }
      }
      const n = Number(a1);
      const reading = !behind ? undefined
        : kind === 'say' ? (behind.answer.kind === 'readings' ? behind.answer.readings[n] : undefined)
          : (behind.answer.kind === 'ask' ? behind.answer.options[n]?.reading : undefined);
      if (!reading || !behind) { forge(talk, 'That’s out of date now — say it again?'); return r; }
      await applyReading(talk, reading, behind.text);
      return r;
    }
    case 'fix': echo(); await doFix(talk, a1); return r;
    case 'ctx': {
      echo();
      let picked: string[] = [];
      try { picked = (JSON.parse(a1) as unknown[]).filter((x): x is string => typeof x === 'string'); } catch { picked = []; }
      const req = requestBefore(talk, message);
      const last = picked[picked.length - 1];
      if (last && nodeById(p, last)) talk.session.lastNode = last;
      if (!req) { forge(talk, 'I’ve lost what that was about — say it again?'); return r; }
      return handleText(talk, req, picked);
    }
    default:
      forge(talk, 'That button is from an older conversation — say it again?');
      return r;
  }
}

/** 🧭 Something said -- typed, or a button tapped -- decided and done. Resolves once the reply is posted (after any
 *  Review changes the editor showed). */
export async function respond(input: Input, talk: Talk): Promise<Route | null> {
  try {
    if (input.kind === 'text') {
      const text = input.text.trim();
      if (!text) return null;
      mine(talk, text);
      return await handleText(talk, text, []);
    }
    return await handleChoice(talk, input.message, input.id);
  } catch (e) {
    forge(talk, `✋ Something went wrong on my side: ${errText(e)}`);
    talk.why = `error: ${errText(e)}`;
    return null;
  }
}

/** 🎓 🤝 ⚡ A way of building picked (the drawer's head): said so, and a workflow under way goes on that way. */
export async function pickMode(talk: Talk, mode: WorkflowMode): Promise<void> {
  if (talk.session.mode === mode && (!talk.session.run || talk.session.run.mode === mode)) return;
  try { await changeMode(talk, mode, ''); } catch (e) { forge(talk, `✋ Something went wrong on my side: ${errText(e)}`); }
}
