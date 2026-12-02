// tutorial/lessons/command.ts
// ------------------------------------------------------------
// ⏱ LESSON: 💬 YOUR OWN SAY IT COMMAND. A frog whose 🗂 "Pop" group beeps, scores 10 and jumps when it's tapped, and a
// fly with no events. The group saved as a mechanic with 💬 Make it a Say it command too ticked; in the command editor
// that opens, its phrase made "pop for {amount}" and 💾 kept in 📚 My Library; then, the fly picked, "when tapped pop
// for 5" said in 💬 Say it puts the mechanic's blocks in the fly's events, 5 for its amount. ▶ Play and tap the fly.
//
// WHERE THE COMMAND EDITOR OPENS TODAY: from 🧩 Save as mechanic (its tick); the 🧩 Mechanics card has no way to it yet
// (the lead's: a 💬 button on a use there). Once one is there, a button in the frog's card whose words start with 💬 is
// pointed at by itself (found by its words, as menu items are): nothing here needs changing.
//
// CHECKS: the mechanic in the game (the project); Say it knowing the command -- what's kept in My Library is handed to
// Say it (editor/sayHere.ts commandsOn), not the project; the fly's event (the project). 🪄 Do it for me makes the same
// changes: the mechanic through the operations layer, the command handed to Say it at once and kept in My Library (as
// 💾 Save does), the fly's blocks the command's own, its {amount} 5.
// ------------------------------------------------------------
import type { MechanicDef } from '../../mechanics/types';
import { MECHANICS } from '../../mechanics';
import { changed, state } from '../../editor/state';
import { commandsOn, setCommands } from '../../editor/sayHere';
import { ensureBlock, ensureEvent } from '../ops';
import { SEL, assetSel, blk, evt, firstReachable, lesson, lessonProject, markSel, node, openEventsStep, playStep, reachable, selectedName, spotOn, traySel, viaDoor } from './kit';
import { APPLY_SEL, SAY_SEL, SHEET_CLOSE, sayFlow, typedIn } from './sayIt';
import { MECH_SEL, mechanicNamed, saveFlow, saveGroupAsMechanic } from './mechanic';

// ============================================================
// Selectors (each the editor's own: scripts/test-lessons2.mts checks them against its source)
// ============================================================
/** 💬 What the command lesson points at in the command editor. */
export const CMD_SEL = {
  /** The command editor's sheet, its first phrase, 💾 Save to My Library and Close. */
  editor: '.cmd-editor',
  phrase: '.cmd-editor [data-role="cmd-phrase"]',
  save: '[data-role="cmd-save"]',
  close: '[data-role="cmd-close"]',
} as const;

/** The mechanic, its phrase, and what's said. */
const GROUP = 'Pop';
const PHRASE = 'pop for {amount}';
/** What its {amount} is said as (the fly's Add … to score). */
const SAID_AMOUNT = 5;

/** The command editor open (its sheet in the page). */
const editorOpen = () => typeof document !== 'undefined' && !!document.querySelector(CMD_SEL.editor);
/** Its phrase typed as the step asks ("pop for {amount}", whatever its spaces). */
const phraseTyped = () => /^\s*pop\s+for\s+\{\s*amount\s*\}\s*$/i.test(typedIn(CMD_SEL.phrase));

/** Say it knows a command named Pop, switched on, with a phrase. */
export function commandKnown(): boolean {
  return commandsOn().some((d) => String(d.name ?? '').trim().toLowerCase() === 'pop' && d.command?.on !== false && (d.command?.phrases ?? []).some((x) => /\bpop\b/i.test(String(x))));
}

/** A 💬 button on the frog's 🧩 Mechanics card (the lead's, when there is one: found by its words), marked. */
function cardCommandButton(): string | null {
  if (typeof document === 'undefined') return null;
  const b = [...document.querySelectorAll<HTMLElement>(`${MECH_SEL.card} .mx-item button`)].find((x) => (x.textContent ?? '').trim().startsWith('💬') && reachable(x));
  if (!b) return null;
  b.dataset.lessonMark = 'command';
  return markSel('command');
}

/**
 * What the lesson does beyond the project: the editor's own screens and My Library, loaded when first wanted (as the
 * editor loads them -- and they bring stylesheets the lessons mustn't load as the editor starts). Nothing here is
 * needed for a step to pass; scripts/test-lessons2.mts stands in for them.
 */
export const COMMAND_UI = {
  /** 💬 The command editor on a mechanic (as 💾 Save mechanic with “Make it a Say it command too” opens it). */
  openEditor(def: MechanicDef): void {
    void Promise.all([import('../../editor/mechanicsUi/commandEditor'), import('../../editor/mechanicsHooks')])
      .then(([ed, hk]) => { ed.openCommandEditor(def, hk.mechanicsHooks()); })
      .catch(() => { /* (no page to open it on) */ });
  },
  /** 📚 A command kept in My Library (what's kept there is what Say it reads, in every game). */
  keep(def: MechanicDef): void {
    void import('../../editor/libraryLink')
      .then(async (m) => { await (await m.library()).put('mechanic', def, 'mine'); })
      .catch(() => { /* (the device keeps nothing: Say it has it for this visit) */ });
  },
  /** ✕ The command editor closed, if it's open (its own Close). */
  closeEditor(): void {
    if (typeof document === 'undefined') return;
    (document.querySelector(CMD_SEL.close) as HTMLElement | null)?.click();
  },
};

/** The command: the game's Pop mechanic with its phrase (null: there's no Pop yet). */
function popCommand(): MechanicDef | null {
  const def = mechanicNamed(state.project, GROUP);
  if (!def) return null;
  const d = JSON.parse(JSON.stringify(def)) as MechanicDef;
  d.command = { phrases: [PHRASE] };
  d.source = 'mine';
  return d;
}

/** ⏱ 🗣 Your own Say it command: a frog’s 🗂 Pop saved as a command, “pop for {amount}”, said for a fly, ▶ Play. */
export const COMMAND_LESSON = lesson({
  id: 'lesson-command', icon: '🗣', title: 'Your own Say it command', minutes: 2, level: 'Builder', topic: 'building',
  about: 'Give a mechanic a phrase — “pop for {amount}” — and it’s a 💬 Say it command of your own.',
  feature: 'mechanics', also: ['say-it'],
  start: () => lessonProject('Command', '#2a2440', [
    node('frog', 'Frog', { emoji: '🐸', w: 56, h: 56 }, [
      { ...evt('tapSelf', [blk('beep', { pitch: 660, length: 0.1 }), blk('addScore', { amount: 10 }), blk('jumpRandom')]), group: GROUP },
    ]),
    node('fly', 'Fly', { emoji: '🪰', w: 44, h: 44 }),
  ], [{ node: 'Frog', x: 220, y: 172 }, { node: 'Fly', x: 540, y: 176 }]),
  steps: [
    openEventsStep('lc-open', 'Frog', '🐸', {
      tip: 'Its 🗂 **Pop** group: tapped, it beeps, scores 10 and jumps somewhere else. A command of your own will put that in any node.',
    }),
    viaDoor({
      id: 'lc-save', where: 'inspector', obj: 'Frog',
      say: 'Save its 🗂 **Pop** group as a mechanic — its **⋯** → **🧩 Save as mechanic** — and tick **💬 Make it a Say it command too** before **💾 Save mechanic**.',
      tip: 'A Say it command is a mechanic with a phrase: when Say it hears the phrase, it does what the mechanic does.',
      target: () => saveFlow(true),
      hints: [
        'The group’s **⋯** is at the right of its 🗂 **Pop** line.',
        '**💬 Make it a Say it command too** is near the bottom of the sheet, over **💾 Save mechanic** (then **✓ Apply**).',
      ],
      check: (c) => !!mechanicNamed(c.p, GROUP),
      doIt: () => {
        // (its editor opened as the save opens it: once, when this saves it)
        const had = !!mechanicNamed(state.project, GROUP);
        const def = saveGroupAsMechanic('Frog', GROUP);
        if (def && !had && !editorOpen() && !commandKnown()) COMMAND_UI.openEditor(def);
        return 'I saved 🗂 **Pop** as a 🧩 mechanic, put back on the 🐸 (📋 copied), and opened its **💬 Say it command** editor.';
      },
    }, 'Frog', 'events'),
    viaDoor({
      id: 'lc-phrase', where: () => (editorOpen() ? 'sheet' : 'inspector'), obj: 'Frog',
      say: 'In the **💬 Say it command** sheet, make its phrase **pop for {amount}** — then **💾 Save to My Library**.',
      tip: '**{amount}** is one of its values: the number said there goes into its **Add … to score**. **🧪 Test** tries a sentence before you save.',
      target: () => {
        if (editorOpen()) return (phraseTyped() ? firstReachable(CMD_SEL.save) : firstReachable(CMD_SEL.phrase)) ?? CMD_SEL.phrase;
        return cardCommandButton() ?? saveFlow(true);
      },
      hints: [
        'Its phrase is the first box: it starts as **pop {amount}** — put **for** in the middle. **💾 Save to My Library** is at the bottom.',
        'Closed it? Save the 🗂 **Pop** group as a mechanic again with **💬 Make it a Say it command too** ticked: the editor opens on it.',
      ],
      check: () => commandKnown(),
      doIt: () => {
        const cmd = popCommand() ?? (saveGroupAsMechanic('Frog', GROUP), popCommand());
        if (!cmd) throw new Error('Lesson step: no Pop mechanic to give a phrase');
        if (!commandKnown()) {
          setCommands([...commandsOn().filter((d) => d.id !== cmd.id), cmd]);
          COMMAND_UI.keep(cmd);
        }
        COMMAND_UI.closeEditor();
        return 'I gave 🧩 **Pop** the phrase **pop for {amount}** and kept it in 📚 My Library: Say it reads it now, in any game (switch it off or remove it there).';
      },
    }, 'Frog', 'events'),
    {
      id: 'lc-say', where: () => (state.eventsView ? 'sheet' : 'room'), obj: 'Fly',
      say: 'Tap the 🪰, then **💬** at the bottom right of the room, and say **when tapped pop for 5**.',
      tip: 'Your phrase, read like any other: **🎯 When this is tapped** · **🧩 Pop** with 5 for its amount — the mechanic’s blocks go in the 🪰’s events.',
      target: () => {
        if (editorOpen()) return firstReachable(CMD_SEL.close) ?? CMD_SEL.close;
        if (state.eventsView && selectedName() === 'Fly') return sayFlow(SAY_SEL.events, /pop/i) ?? `${SAY_SEL.events} ${SAY_SEL.input}`;
        if (state.eventsView) return firstReachable(SEL.evBack, SHEET_CLOSE);
        if (selectedName() !== 'Fly') return spotOn('Fly') ?? firstReachable(traySel('Fly'), assetSel('Fly'));
        return sayFlow(SAY_SEL.room, /pop/i) ?? SAY_SEL.fab;
      },
      hints: [
        'Tap the 🪰 first: what’s said goes in the node that’s picked. Then **💬**, bottom right.',
        'It says back “Fly · 🎯 When this is tapped: 🧩 Pop (Amount 5).” — tap that, then **✓ Apply**.',
      ],
      check: (c) => { const ev = c.ev('Fly', 'tapSelf'); return !!ev && ev.actions.some((a) => a.block === 'addScore') && ev.actions.some((a) => a.block === 'jumpRandom'); },
      doIt: () => {
        // (the command's own blocks: its mechanic's first event, {amount} 5 -- what Say it puts where it's said)
        const def = mechanicNamed(state.project, GROUP);
        const made = def ? MECHANICS.mechanicMakes(def, { amount: SAID_AMOUNT }).events?.[0]?.actions : undefined;
        const blocks = made?.length ? made : [blk('beep', { pitch: 660, length: 0.1 }), blk('addScore', { amount: SAID_AMOUNT }), blk('jumpRandom')];
        ensureEvent('Fly', 'tapSelf');
        for (const a of blocks) ensureBlock('Fly', 'tapSelf', a.block, a.args as Record<string, string | number>);
        changed('inspector');
        return 'I put 🧩 Pop’s blocks in the 🪰’s **🎯 When this is tapped**, its amount 5 — what “when tapped pop for 5” makes.';
      },
    },
    playStep('lc-play', '▶ **Play** and tap the 🪰: it pops — a beep, 5 points, and off it jumps.',
      (g) => g.score > 0,
      (g) => { g.score += SAID_AMOUNT; },
      'I scored 5 for you — tap the 🪰 yourself.',
      { hints: ['Tap the 🪰 itself (the 🐸 pops too: 10 points).'] }),
  ],
  learned: [
    'A **💬 Say it command** is a 🧩 mechanic with a phrase: **pop for {amount}**.',
    '**{amount}** takes what’s said there: **pop for 5** gives 5.',
    'It’s kept in **📚 My Library**: Say it reads it in every game while it’s ON — switch it off or remove it there.',
  ],
  recap: ['Try next: the 🐸 picked, say **every 2 seconds pop for 1**.'],
});
