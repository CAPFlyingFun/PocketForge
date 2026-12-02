// editor/readItBack.ts
// ------------------------------------------------------------
// 🗣 READ IT BACK (roadmap section 7): an event, a behaviour or a mechanic said as a sentence, built from the same word
// tables Say it reads (words/readBack.ts) -- "When this is tapped: add 1 to the score, then play pop." -- shown, and
// read aloud on the device's own voice when it has one. It teaches, and it proves each phrase works both ways.
// ------------------------------------------------------------
import type { EventDef } from '../types';
import type { BehaviourUse } from '../behaviours/types';
import { BUILT_IN_PACKS, sayBehaviour, sayEvent } from '../words';
import { h, sheet, toast } from '../ui';

/** 🔊 Say it aloud (the device's own voice: offline on iPhone), or nothing when there's none. */
export function speak(text: string): boolean {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[^\p{L}\p{N}\s.,:;!?'’"()%-]/gu, ' '));
  u.rate = 1;
  synth.speak(u);
  return true;
}

/** 🗣 The sentence in a sheet: big, 🔊 read aloud, 📋 copied. */
export function showSentence(title: string, sentence: string) {
  const canSpeak = typeof window !== 'undefined' && !!window.speechSynthesis;
  const body = h('div', { class: 'readback' },
    h('p', { class: 'readback-text', 'data-role': 'readback-text' }, sentence),
    h('p', { class: 'hint tiny' }, 'Said from the same words 💬 Say it reads: say it like this and it makes the same blocks.'),
    h('div', { class: 'row-btns' },
      canSpeak && h('button', { class: 'btn', type: 'button', 'data-role': 'readback-speak', onclick: () => { if (!speak(sentence)) toast('No voice on this device'); } }, '🔊 Read aloud'),
      h('button', { class: 'btn', type: 'button', onclick: () => { void navigator.clipboard?.writeText(sentence).then(() => toast('Copied')); } }, '📋 Copy')));
  sheet(`🗣 ${title}`, body, { onClose: () => { try { window.speechSynthesis?.cancel(); } catch { /* fine */ } } });
}

/** 🗣 An event read back. */
export function readEvent(ev: EventDef, nodeName: string) { showSentence(`${nodeName}’s event`, sayEvent(ev, BUILT_IN_PACKS)); }
/** 🗣 A behaviour read back. */
export function readBehaviour(use: BehaviourUse, nodeName: string) { showSentence(`${nodeName}’s behaviour`, sayBehaviour(use, BUILT_IN_PACKS)); }
