// editor/rulesCard.ts
// ------------------------------------------------------------
// 🏁 WIN & LOSE (Game tab): how a room is won and lost, with no events -- the game's rules, or a room's own.
//
//   Won when   👾 none left of Alien · 🏁 the player reaches Flag · 🏆 the score reaches 500 · ⏱ survive 60 s ·
//              🔢 coins reaches 50                       (any one of them -- or all of them at once)
//   Lost when  🖤 lives run out · 💔 health runs out · 💀 none left of the player · 👾 Bug reaches Base ·
//              ⏳ time runs out after 90 s · 🔢 base falls to 0
//   🎯 the goal at the top while playing, ⭐ stars by time or score, the end screens' words.
//
// The game runs them (runtime.ts checkRules): checked at the end of every frame, lost first. A room with rules of its
// own (Room.rules) uses those instead -- a menu room with none of its own rules but empty ones is never won or lost.
// ------------------------------------------------------------
import { h, toast } from '../ui';
import type { GameRule, Room, WinLoseRules } from '../types';
import { changed, editRoom, state } from './state';
import { nodePicker } from './behavioursCard';

type Kind = GameRule['kind'];
/** The ways to win, and to lose, as the ＋ menus offer them. */
export const WIN_KINDS: [Kind, string][] = [
  ['clear', '👾 None left of a node (every enemy gone, every coin collected)'],
  ['reach', '🏁 Reaching a node (a flag, the exit)'],
  ['score', '🏆 The score reaches… (points made in the room)'],
  ['time', '⏱ Surviving for some seconds'],
  ['var', '🔢 A variable or 💰 currency reaches…'],
];
export const LOSE_KINDS: [Kind, string][] = [
  ['lives', '🖤 Lives run out'],
  ['health', '💔 Health runs out'],
  ['clear', '💀 None left of the player (or of a node)'],
  ['reach', '👾 A node reaches another (an enemy at your base)'],
  ['time', '⏳ Time runs out'],
  ['var', '🔢 A variable falls to…'],
];

/** (which rules the card shows: the game's, or the room being edited's -- kept while the editor is open) */
let editing: 'game' | 'room' = 'game';

/** A new rule of a kind, with a sensible start. */
export function newRule(kind: Kind, side: 'win' | 'lose'): GameRule {
  if (kind === 'score') return { kind, value: 100 };
  if (kind === 'time') return { kind, value: side === 'win' ? 60 : 90 };
  if (kind === 'var') return { kind, name: state.project.currencies?.[0]?.name ?? state.project.globals?.[0]?.name ?? '', value: side === 'win' ? 50 : 0, ...(side === 'lose' ? { below: true } : {}) };
  return { kind };
}

/** A rule in words, for a line ("👾 none left of Alien"). */
export function ruleWords(rule: GameRule, side: 'win' | 'lose'): string {
  const v = rule.value ?? '…';
  switch (rule.kind) {
    case 'score': return `🏆 the score reaches ${v}`;
    case 'time': return side === 'win' ? `⏱ survive ${v} s` : `⏳ time runs out after ${v} s`;
    case 'clear': return `${side === 'win' ? '👾' : '💀'} none left of ${rule.who?.trim() || (side === 'win' ? '…' : 'the player')}`;
    case 'reach': return `${side === 'win' ? '🏁' : '👾'} ${rule.who?.trim() || 'the player'} reaches ${rule.what?.trim() || '…'}`;
    case 'var': return `🔢 ${rule.name || '…'} ${rule.below ? 'falls to' : 'reaches'} ${v}`;
    case 'lives': return '🖤 lives run out';
    case 'health': return '💔 health runs out';
    default: return String(rule.kind);
  }
}

/** 🏁 The card. */
export function rulesCard(): HTMLElement {
  const p = state.project, room = editRoom();
  const scope = editing === 'room' ? 'room' : 'game';
  const own = room.rules;
  const head = h('div', { class: 'rule-scope shape-chips' },
    h('button', { class: 'btn small' + (scope === 'game' ? ' active' : ''), onclick: () => { editing = 'game'; changed('inspector'); } }, '🌐 The game’s rules'),
    h('button', { class: 'btn small' + (scope === 'room' ? ' active' : ''), onclick: () => { editing = 'room'; changed('inspector'); } }, `🚪 ${room.name}’s own`));
  let body: HTMLElement;
  if (scope === 'game') {
    body = rulesEditor(p.rules ?? { win: [], lose: [] }, (r) => { if (isEmpty(r)) delete p.rules; else p.rules = r; });
  } else if (!own) {
    body = h('div', null,
      h('p', { class: 'hint' }, `${room.name} uses the game’s rules${p.rules && !isEmpty(p.rules) ? `: ${summary(p.rules)}` : ' (none yet)'}.`),
      h('button', { class: 'btn small', onclick: () => { room.rules = p.rules ? JSON.parse(JSON.stringify(p.rules)) : { win: [], lose: [] }; changed('inspector'); } }, '＋ Give it rules of its own'));
  } else {
    body = h('div', null,
      rulesEditor(own, (r) => { room.rules = r; }, room),
      h('button', { class: 'btn small', onclick: () => { delete room.rules; changed('inspector'); } }, '↺ Use the game’s rules again'));
  }
  return h('div', { class: 'card rules-card', 'data-card': 'rules' },
    h('div', { class: 'section-title' }, '🏁 Win & lose'),
    h('p', { class: 'hint tiny' }, 'Won and lost with no events: the room ends on a 🏆 or 💀 screen with buttons — ▶ Next level, ↺ Try again, ↺ Play again. Events “When it’s won” and “When it’s lost” ring then too.'),
    head,
    body);
}

/** Nothing set: no rules, nothing else (the game's are left out of the project then). */
const isEmpty = (r: WinLoseRules) => !r.win.length && !r.lose.length && !r.stars && !r.winText && !r.loseText && r.showGoal === undefined && !r.winAll;
/** "👾 none left of Alien, or 🏁 … · lost: 🖤 lives run out". */
function summary(r: WinLoseRules): string {
  const win = r.win.filter((x) => !x.off).map((x) => ruleWords(x, 'win')).join(r.winAll ? ' and ' : ', or ');
  const lose = r.lose.filter((x) => !x.off).map((x) => ruleWords(x, 'lose')).join(', or ');
  return [win && `won: ${win}`, lose && `lost: ${lose}`].filter(Boolean).join(' · ');
}

/** The rules' editor: the ways to win, to lose, the goal, the stars, the words. `keep` stores them after a change. */
function rulesEditor(r: WinLoseRules, keep: (r: WinLoseRules) => void, room?: Room): HTMLElement {
  r.win ??= [];
  r.lose ??= [];
  const done = (redraw = true) => { keep(r); changed(redraw ? 'inspector' : 'scene'); };
  const p = state.project;
  const varNames = [...new Set([...(p.currencies ?? []).map((c) => c.name), ...(p.globals ?? []).map((g) => g.name)])];
  const add = (side: 'win' | 'lose') => h('select', {
    class: 'rule-add', 'aria-label': side === 'win' ? 'Add a way to win' : 'Add a way to lose',
    onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value as Kind;
      if (!v) return;
      (side === 'win' ? r.win : r.lose).push(newRule(v, side));
      // (a rule about lives or health with none to run out: some given at once -- found playtesting: Lives stayed
      // "none" and the rule could never happen)
      if (v === 'lives' && !(p.settings.lives ?? 0)) { p.settings.lives = 3; toast('❤️ The game starts with 3 lives (change it here, or in 🎮 Game & screen)', 3500); }
      if (v === 'health' && !p.settings.showHealth && p.settings.healthMax === undefined) { p.settings.showHealth = true; toast('💚 A health bar is shown (game.health; 🎮 Game & screen)', 3500); }
      done();
    },
  },
  h('option', { value: '' }, side === 'win' ? '＋ Add a way to win…' : '＋ Add a way to lose…'),
  (side === 'win' ? WIN_KINDS : LOSE_KINDS).map(([k, label]) => h('option', { value: k }, label)));
  const stars = r.stars;
  return h('div', { class: 'rules-edit' },
    h('datalist', { id: 'rules-vars' }, varNames.map((n) => h('option', { value: n }))),
    h('div', { class: 'rule-side' }, '🏆 Won when'),
    r.win.length > 1 && h('label', { class: 'field' }, h('span', null, 'Won when'),
      h('select', { onchange: (e: Event) => { if ((e.target as HTMLSelectElement).value === 'all') r.winAll = true; else delete r.winAll; done(false); } },
        h('option', { value: 'any', selected: !r.winAll }, 'any one of these happens'),
        h('option', { value: 'all', selected: !!r.winAll }, 'all of these are true at once'))),
    r.win.map((rule, i) => ruleRow(rule, 'win', r.win, i, done)),
    !r.win.length && h('p', { class: 'hint tiny' }, room ? 'No way to win: this room is never won by its rules (a menu, a story).' : 'No way to win yet.'),
    add('win'),
    h('div', { class: 'rule-side' }, '💀 Lost when'),
    r.lose.map((rule, i) => ruleRow(rule, 'lose', r.lose, i, done)),
    !r.lose.length && h('p', { class: 'hint tiny' }, 'No way to lose yet.'),
    add('lose'),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: r.showGoal !== false, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) delete r.showGoal; else r.showGoal = false; done(false); } }),
      h('span', null, '🎯 Show the goal at the top while playing (👾 3 left · ⏱ 0:42)')),
    h('label', { class: 'field' }, h('span', null, '⭐ Stars when it’s won'),
      h('select', {
        onchange: (e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          if (v === 'time') r.stars = { by: 'time', two: 60, three: 30 };
          else if (v === 'score') r.stars = { by: 'score', two: 100, three: 200 };
          else delete r.stars;
          done();
        },
      },
      h('option', { value: '', selected: !stars }, 'none'),
      h('option', { value: 'time', selected: stars?.by === 'time' }, '⏱ by time: quicker, more stars'),
      h('option', { value: 'score', selected: stars?.by === 'score' }, '🏆 by score: higher, more stars'))),
    stars && h('div', { class: 'rule-row' }, h('span', { class: 'rule-parts' },
      stars.by === 'time' ? '⭐⭐ in at most' : '⭐⭐ at a score of',
      numBox(stars.two, (n) => { stars.two = n; done(false); }),
      stars.by === 'time' ? 's · ⭐⭐⭐ in at most' : '· ⭐⭐⭐ at',
      numBox(stars.three, (n) => { stars.three = n; done(false); }),
      stars.by === 'time' ? 's' : '')),
    h('label', { class: 'field' }, h('span', null, 'Won, it says'),
      h('input', { value: r.winText ?? '', placeholder: 'Level complete! 🏆 (the last room: You win! 🎉)', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) r.winText = v; else delete r.winText; done(false); } })),
    h('label', { class: 'field' }, h('span', null, 'Lost, it says'),
      h('input', { value: r.loseText ?? '', placeholder: 'Game over', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) r.loseText = v; else delete r.loseText; done(false); } })),
  );

  function ruleRow(rule: GameRule, side: 'win' | 'lose', list: GameRule[], i: number, after: (redraw?: boolean) => void): HTMLElement {
    const set = <K extends keyof GameRule>(k: K, v: GameRule[K] | undefined | '') => { if (v === undefined || v === '') delete rule[k]; else rule[k] = v as GameRule[K]; after(); };
    const value = (placeholder: string) => numBox(rule.value, (n) => set('value', n), placeholder);
    let parts: (HTMLElement | string | false | null)[];
    switch (rule.kind) {
      case 'score': parts = ['🏆 The score reaches', value('100'), h('span', { class: 'hint tiny' }, 'points made in this room')]; break;
      case 'time': parts = [side === 'win' ? '⏱ Survive for' : '⏳ Time runs out after', value('60'), 'seconds']; break;
      case 'clear': parts = [side === 'win' ? '👾 None left of' : '💀 None left of', nodePicker(rule.who ?? '', (v) => set('who', v), side === 'win' ? '(pick a node)' : '🎮 the player')]; break;
      case 'reach': parts = [nodePicker(rule.who ?? '', (v) => set('who', v), '🎮 The player'), 'reaches', nodePicker(rule.what ?? '', (v) => set('what', v), '(pick a node)')]; break;
      case 'var': parts = [
        '🔢',
        h('input', { class: 'mono rule-name', value: rule.name ?? '', placeholder: 'coins', list: 'rules-vars', spellcheck: false, autocapitalize: 'off', onchange: (e: Event) => set('name', (e.target as HTMLInputElement).value.trim()) }),
        h('select', { onchange: (e: Event) => set('below', (e.target as HTMLSelectElement).value === 'below' ? true : undefined) },
          h('option', { value: 'reaches', selected: !rule.below }, 'reaches'),
          h('option', { value: 'below', selected: !!rule.below }, 'falls to')),
        value(side === 'win' ? '50' : '0')];
        break;
      case 'lives': parts = ['🖤 Lives run out · starts with',
        h('input', { class: 'rule-num', type: 'number', inputmode: 'numeric', min: 0, value: p.settings.lives ?? 0, 'aria-label': 'Lives at the start',
          onchange: (e: Event) => { const n = Math.max(0, Math.round(Number((e.target as HTMLInputElement).value) || 0)); if (n) p.settings.lives = n; else delete p.settings.lives; done(); } }),
        '❤️', !(p.settings.lives ?? 0) && h('span', { class: 'hint tiny' }, '(0: no lives, so it never happens)')]; break;
      case 'health': parts = ['💔 Health runs out', !p.settings.showHealth && p.settings.healthMax === undefined && h('span', { class: 'hint tiny' }, '(💚 tick Show a health bar in 🎮 Game & screen)')]; break;
      default: parts = [String(rule.kind)];
    }
    return h('div', { class: 'rule-row' + (rule.off ? ' off' : ''), 'data-rule': `${side}:${rule.kind}` },
      h('span', { class: 'rule-parts' }, parts),
      h('label', { class: 'rule-on', title: rule.off ? 'Off: kept, not checked' : 'On' },
        h('input', { type: 'checkbox', checked: !rule.off, 'aria-label': 'On', onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) delete rule.off; else rule.off = true; after(); } })),
      h('button', { class: 'icon-btn', 'aria-label': 'Remove this rule', title: 'Remove', onclick: () => { list.splice(i, 1); after(); } }, '🗑'));
  }
}

/** A number box: blank or not a number leaves it as it was. */
function numBox(v: number | undefined, set: (n: number) => void, placeholder = ''): HTMLInputElement {
  return h('input', {
    type: 'number', inputmode: 'decimal', class: 'rule-num', value: v ?? '', placeholder, step: 'any',
    onchange: (e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); const n = Number(t); if (t !== '' && Number.isFinite(n)) set(n); },
  });
}
