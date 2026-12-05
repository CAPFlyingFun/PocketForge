// 🎨 PocketForge's icon registry. One place that says which picture a button wears, so a whole look can be swapped
// later (per game or theme) without touching the buttons. Today: the "Workshop" set (steel, blue enamel, copper latch)
// for the four main tabs. Everything not listed here keeps its emoji until it's converted.
import create from './icons/workshop/workshop-create.svg?raw';
import select from './icons/workshop/workshop-select.svg?raw';
import edit from './icons/workshop/workshop-edit.svg?raw';
import logic from './icons/workshop/workshop-logic.svg?raw';

/** Icon names the app can ask for. */
export type IconName = 'create' | 'select' | 'edit' | 'logic';

const SET: Record<IconName, string> = { create, select, edit, logic };

/** An icon as a ready element (an inline SVG, sized by CSS: `.pf-icon { width/height }`). Unknown name → null. */
export function icon(name: string): HTMLElement | null {
  const svg = (SET as Record<string, string>)[name];
  if (!svg) return null;
  const el = document.createElement('span');
  el.className = 'pf-icon';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = svg;
  return el;
}
