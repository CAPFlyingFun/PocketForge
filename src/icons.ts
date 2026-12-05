// 🎨 PocketForge's icon registry. One place that says which picture a button wears, so a whole look can be swapped
// later (per game or theme) without touching the buttons. Today: the "Workshop" set (steel, blue enamel, copper latch)
// for the four main tabs. Everything not listed here keeps its emoji until it's converted.
import create from './icons/workshop/workshop-create.svg?raw';
import select from './icons/workshop/workshop-select.svg?raw';
import edit from './icons/workshop/workshop-edit.svg?raw';
import logic from './icons/workshop/workshop-logic.svg?raw';

/** Icon names the app can ask for. */
export type IconName = 'create' | 'select' | 'edit' | 'logic' | 'duplicate' | 'delete' | 'code' | 'copy';

// Outline icons for small controls (one weight, round ends, they take the button's text colour).
const line = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;
const duplicate = line('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>');
const del = line('<path d="M4 7h16M10 7V4.5h4V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>');
const code = line('<path d="M9 7l-5 5 5 5M15 7l5 5-5 5M13.5 5l-3 14"/>');
const copy = line('<rect x="6" y="5" width="12" height="16" rx="2.5"/><path d="M9.5 5V4h5v1M9.5 11h5M9.5 15h5"/>');

const SET: Record<IconName, string> = { create, select, edit, logic, duplicate, delete: del, code, copy };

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
