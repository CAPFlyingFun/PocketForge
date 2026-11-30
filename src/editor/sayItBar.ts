// editor/sayItBar.ts
// ------------------------------------------------------------
// 💬 SAY IT over a code box: type what you want in plain words, tap a guess, and its code goes in
// the box (sayIt.ts makes the guesses -- no AI). A condition box takes just the guess's condition.
// ------------------------------------------------------------
import { sayIt, type SayWorld } from '../sayIt';
import { allIds, codeName, knownVars } from '../names';
import { h } from '../ui';
import { state } from './state';

/** What the matcher knows: this game's nodes, IDs, variables, sounds, rooms and actions. */
export function sayWorld(): SayWorld {
  const p = state.project;
  return {
    nodes: p.objects.map((o) => codeName(o.name)),
    ids: [...allIds(p)],
    vars: knownVars(p).map((v) => ({ name: v.name, global: v.global })).filter((v, i, a) => a.findIndex((w) => w.name === v.name && w.global === v.global) === i),
    sounds: p.assets.filter((a) => a.mime.startsWith('audio/')).map((a) => a.name),
    rooms: (p.rooms ?? []).map((r) => r.name),
    actions: (p.settings.actions ?? []).map((a) => a.name),
  };
}

/** The condition inside a guess (`if (X) { … }` → X), for a condition box. */
const condOf = (code: string) => /^if \((.*)\) \{/s.exec(code)?.[1] ?? null;

/**
 * 💬 A "Say it" line for a code box. `put(code)` puts a guess in (the box's own way of setting its value);
 * `cond`: the box holds a condition only.
 */
export function sayItBar(box: HTMLTextAreaElement | HTMLInputElement, put: (v: string) => void, cond = false): HTMLElement {
  const results = h('div', { class: 'say-results' });
  const words = h('input', {
    class: 'say-input', type: 'text', enterkeyhint: 'done',
    placeholder: cond ? '💬 Say it: player ship hp below 1' : '💬 Say it: if hp below 1 destroy me',
    spellcheck: false, autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'Say it in plain words',
    oninput: () => draw(),
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); (results.querySelector('.say-guess') as HTMLElement | null)?.click(); } },
  }) as HTMLInputElement;
  const draw = () => {
    const text = words.value.trim();
    if (!text) { results.replaceChildren(); return; }
    // (a condition box: what's said is the condition -- "hp below 1" is read as "if hp below 1")
    const said = cond && !/^(if|when|while)\b/i.test(text) ? `if ${text} then score 0` : text;
    const guesses = sayIt(said, sayWorld()).map((g) => ({ ...g, code: cond ? condOf(g.code) ?? '' : g.code })).filter((g) => g.code);
    if (!guesses.length) { results.replaceChildren(h('p', { class: 'say-none' }, cond ? 'No condition caught yet: name a variable and a number ("hp below 1"), a key ("space pressed") or "near Rock".' : 'Nothing caught yet. Try: "if hp below 1 destroy me", "add 10 to range of Ship", "spawn a Rock at random".')); return; }
    results.replaceChildren(...guesses.map((g, i) => h('button', {
      class: 'say-guess', type: 'button',
      onclick: () => {
        if (cond) put(g.code);
        else {
          const v = box.value;
          const at = box.selectionStart ?? v.length;
          const before = v.slice(0, at), after = v.slice(at);
          const lead = before && !before.endsWith('\n') ? '\n' : '';
          put(before + lead + g.code + (after && !after.startsWith('\n') ? '\n' : '') + after);
        }
        words.value = '';
        results.replaceChildren(h('p', { class: 'say-none' }, '✅ Put in: change any part of it.'));
      },
    }, h('span', { class: 'say-n' }, i === 0 ? 'Best guess' : `Or`), h('code', null, g.code),
      g.missed.length ? h('span', { class: 'say-missed' }, `didn’t catch: ${g.missed.join(' ')}`) : null)));
  };
  return h('div', { class: 'say-bar' }, words, results);
}
