// editor/bodyControlsPanel.ts
// ------------------------------------------------------------
// 🧍 A CHARACTER BUILDER BODY'S CONTROLS, AS SLIDERS: the builder's own Body tab (its groups, labels, units, ranges
// and steps: src/ccbsControls.ts), each folded group under its name, each slider with its number in its unit, a ↺
// back to the builder's default and its line of help. Used for the builder's body as a plain model (the controls its
// file has shapes for) and for a live character (every control).
// (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters")
// ------------------------------------------------------------
import { GROUP_NAMES, controlSaid, type BodyControlSpec } from '../ccbsControls';
import { h } from '../ui';

export interface BodyControlsHooks {
  /** A control's value now, in its unit. */
  get(c: BodyControlSpec): number;
  /** A control moved (in its unit; its default when ↺ was pressed). */
  set(c: BodyControlSpec, v: number): void;
  /** The code name each slider shows (e.g. "self.body.bellyWidth"), so it can be typed. */
  codeName?: (c: BodyControlSpec) => string;
}

/** The controls' sliders, a folded section per group (belly, bust, walk, build), in the builder's own order. */
export function bodyControlsPanel(controls: readonly BodyControlSpec[], hooks: BodyControlsHooks): HTMLElement {
  const groups = new Map<BodyControlSpec['group'], BodyControlSpec[]>();
  for (const c of controls) { const g = groups.get(c.group) ?? []; g.push(c); groups.set(c.group, g); }
  return h('div', { class: 'body-controls', 'data-role': 'body-controls' },
    [...groups].map(([group, list]) => h('details', { class: 'body-group', 'data-group': group },
      h('summary', null, `${GROUP_NAMES[group]} (${list.length})`),
      list.map((c) => controlSlider(c, hooks)))));
}

function controlSlider(c: BodyControlSpec, hooks: BodyControlsHooks): HTMLElement {
  const start = hooks.get(c);
  const out = h('span', { class: 'hint tiny body-value' }, controlSaid(c, start));
  const range = h('input', {
    type: 'range', min: c.min, max: c.max, step: c.step, value: start, 'data-control': c.key,
    oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = controlSaid(c, v); hooks.set(c, v); },
  }) as HTMLInputElement;
  const reset = h('button', {
    class: 'icon-btn body-reset', type: 'button', title: `Back to the builder’s ${controlSaid(c, c.fallback)}`, 'aria-label': `${c.label}: back to its default`,
    onclick: (e: Event) => { e.preventDefault(); range.value = String(c.fallback); out.textContent = controlSaid(c, c.fallback); hooks.set(c, c.fallback); },
  }, '↺');
  return h('div', { class: 'body-control', title: c.help },
    h('span', { class: 'body-label' }, c.label, ' ', out, hooks.codeName ? h('code', { class: 'body-code' }, hooks.codeName(c)) : null),
    h('div', { class: 'body-row' }, range, reset),
    h('span', { class: 'hint tiny' }, c.help));
}
