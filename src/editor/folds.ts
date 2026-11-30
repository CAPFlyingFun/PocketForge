// folds.ts
// ------------------------------------------------------------
// ▸ FOLDING in the inspector (like Unreal's Details panel): a card folds to
// its title, an event folds to one line ("Every frame · 4 blocks").
//
// What is folded is kept ON THIS DEVICE (localStorage), never in the
// project: a project opens the same anywhere, and old projects are untouched.
// ------------------------------------------------------------

const KEY = 'pocketforge-folds';
type Folds = Record<string, boolean>; // key -> open?

let cache: Folds | null = null;
function all(): Folds {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { cache = {}; }
  return cache!;
}
function save() {
  try {
    // keep it small: the last 600 things folded or opened
    const e = Object.entries(all());
    if (e.length > 600) cache = Object.fromEntries(e.slice(-600));
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch { /* private mode: not kept */ }
}

/** Is it open? (`dflt` when it has never been folded or opened on this device.) */
export function isOpen(key: string, dflt: boolean): boolean { const v = all()[key]; return v === undefined ? dflt : v; }
/** Keep whether it is open. */
export function setOpen(key: string, open: boolean) { const f = all(); delete f[key]; f[key] = open; save(); }

/**
 * Make every `.card` under `root` whose first child is a `.section-title` fold to its title.
 * `scope` keeps one object's folds apart from another's; `dflt(title)` says whether a card starts open.
 */
export function foldCards(root: HTMLElement, scope: string, dflt: (title: string) => boolean) {
  root.querySelectorAll<HTMLElement>(':scope > .card').forEach((card) => {
    const title = card.firstElementChild as HTMLElement | null;
    if (!title?.classList.contains('section-title')) return;
    const name = (title.textContent ?? '').trim();
    const key = `${scope}:card:${name}`;
    const apply = (open: boolean) => {
      card.classList.toggle('folded', !open);
      title.setAttribute('aria-expanded', String(open));
    };
    title.classList.add('fold-title');
    title.setAttribute('role', 'button');
    title.tabIndex = 0;
    const toggle = () => { const open = card.classList.contains('folded'); setOpen(key, open); apply(open); };
    title.addEventListener('click', toggle);
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    apply(isOpen(key, dflt(name)));
  });
}
