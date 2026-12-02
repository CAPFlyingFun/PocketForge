// tutorial/steps.ts
// ------------------------------------------------------------
// 🎓 STEPS ANY TUTORIAL CAN REUSE: "make an object", "give it an event", "add a block", "set a block's box", "place
// it", "press ▶ Play", "come back". Each brings its own words, what to point at, its check, its hints and its
// "Do it for me", so a tutorial is mostly a list of these with its own wording where it wants it.
// ------------------------------------------------------------
import { BLOCK_MAP, EVENT_MAP, defaultArgs, eventTitle } from '../blocks';
import type { Step, TutCtx } from './types';
import { arg, ensureBlock, ensureEvent, ensureObject, ensurePlaced, same } from './ops';
import { editorHooks } from './hooks';
import { changed, state } from '../editor/state';

/** A block's one-line name, as the picker shows it. */
const blockName = (id: string) => BLOCK_MAP[id].label.replace(/\{(\w+)\}/g, '…');
/** An event's one-line name, as the picker shows it. */
const eventName = (type: string) => `${EVENT_MAP[type].icon} ${EVENT_MAP[type].label}`;
const q = (s: string) => s.replace(/"/g, '\\"');
/** (the event card of the selected object: by its kind, and its setting) */
const evSel = (type: string, param?: string) => `.event[data-ev="${type}"]${param !== undefined ? `[data-evparam="${q(param)}"]` : ''}`;
const pickerOpen = () => !!document.querySelector('.sheet .bp');
const eventPickerOpen = () => !!document.querySelector('[data-tut^="event-type:"]');

/** ＋ A new object, named. */
export function newObject(id: string, name: string, emoji: string, say?: string): Step {
  return {
    id, where: (c) => (c.p.objects.some((o) => /^Object\d+$/.test(o.name)) ? 'inspector' : 'assets'),
    say: say ?? `Make a new node: tap **＋** by Assets, then name it **${name}**.`,
    target: (c) => (c.p.objects.some((o) => /^Object\d+$/.test(o.name)) ? '[data-tut="obj-name"]' : '[data-tut="new-object"]'),
    hints: [
      'The **＋** is at the top of the Assets list (held upright: the 📦 Assets tab).',
      `It makes "Object1" and selects it. Then in **Name**, type ${name} and tap away (or Enter).`,
    ],
    check: (c) => !!c.obj(name),
    doIt: () => { ensureObject(name, emoji); return `I made a node called **${name}** and selected it.`; },
  };
}

/** 😀 Its emoji. */
export function setEmoji(id: string, name: string, emoji: string, say?: string): Step {
  return {
    id, where: 'inspector', obj: name,
    say: say ?? `Make ${name} look like ${emoji}: put **${emoji}** in its **Emoji** box.`,
    target: '[data-tut="obj-emoji"]',
    hints: ['The Emoji box is in **🧩 Name & look**, under Look.', `Clear the box and type or paste ${emoji} (on a phone: the 😀 key on the keyboard).`],
    check: (c) => (c.obj(name)?.sprite.emoji ?? '').includes(emoji),
    doIt: () => { ensureObject(name, emoji); return `I set ${name}'s emoji to ${emoji}.`; },
  };
}

/** ＋ Add event. */
export function addEvent(id: string, name: string, type: string, say?: string, param?: string): Step {
  return {
    id, where: 'inspector', obj: name,
    say: say ?? `With **${name}** selected, tap **＋ Add event** and choose **${eventName(type)}**.`,
    target: () => (eventPickerOpen() ? `[data-tut="event-type:${type}"]` : '[data-tut="add-event"]'),
    hints: [
      'Events say **when** blocks run. **＋ Add event** is at the bottom of the node’s settings.',
      `In the list, it’s **${eventName(type)}**.`,
    ],
    check: (c) => !!c.ev(name, type, param),
    doIt: () => { ensureEvent(name, type, param); return `I added **${eventName(type)}** to ${name}.`; },
  };
}

/** ＋ Add action (into an event). */
export function addBlock(id: string, name: string, type: string, blockId: string, opts: { say?: string; tip?: string; param?: string; args?: Record<string, string | number>; find?: string } = {}): Step {
  const find = opts.find ?? blockName(blockId).split(/[ (…]/).filter((w) => w.length > 3)[0] ?? '';
  return {
    id, where: 'inspector', obj: name,
    say: opts.say ?? `In ${name}'s **${eventName(type)}** event, tap **＋ Add action** and add **${blockName(blockId)}**.`,
    tip: opts.tip,
    target: () => {
      if (pickerOpen()) {
        const item = [...document.querySelectorAll(`.bp-item[data-id="${blockId}"]`)].find((e) => e.getBoundingClientRect().height > 0);
        return item ? `.bp-item[data-id="${blockId}"] .bp-row || .bp-item[data-id="${blockId}"] .bp-acts .primary` : '.bp-find';
      }
      return `${evSel(type, opts.param)} [data-tut="add-block"] || ${evSel(type, opts.param)} .event-title`;
    },
    hints: [
      `Each event has its own **＋ Add action** under its blocks (DO). (Folded? Tap the event’s name to open it.)`,
      `In the block list, search for **${find}** (🔍 at the top), tap the block, then tap it again (or ＋ Add).`,
    ],
    check: (c) => !!c.block(name, type, blockId, opts.param),
    doIt: () => { ensureBlock(name, type, blockId, opts.args ?? {}, opts.param); return `I added **${blockName(blockId)}** to ${name}'s ${eventName(type)} event.`; },
  };
}

/** A block's box set (the block opened first, then the box). */
export function setArg(id: string, name: string, type: string, blockId: string, key: string, ok: (v: string) => boolean, value: string | number, opts: { say: string; tip?: string; hints?: string[]; param?: string }): Step {
  return {
    id, where: 'inspector', obj: name,
    say: opts.say, tip: opts.tip,
    target: () => {
      const blk = `${evSel(type, opts.param)} .block[data-block="${blockId}"]`;
      return document.querySelector(`${blk}.open`) ? `${blk} [data-param="${key}"] input, ${blk} [data-param="${key}"] textarea, ${blk} [data-param="${key}"] select` : `${blk} .block-head`;
    },
    hints: opts.hints ?? ['Tap the block to open it: its boxes show under it.', `Then change the box, and tap away.`],
    check: (c) => ok(arg(c.block(name, type, blockId, opts.param), key)),
    doIt: () => { ensureBlock(name, type, blockId, { [key]: value }, opts.param); return `I set the block’s **${key}** box to **${value}**.`; },
  };
}

/** An event's own setting ("Every … seconds": the seconds; "When touching …": what). */
export function setEventParam(id: string, name: string, type: string, ok: (v: string) => boolean, value: string, say: string, hints?: string[]): Step {
  return {
    id, where: 'inspector', obj: name, say,
    target: `${evSel(type)} .ev-param`,
    hints: hints ?? ['The box is on the event’s own line, beside its name.'],
    check: (c) => c.obj(name)?.events.some((e) => e.type === type && ok(e.param ?? '')) ?? false,
    doIt: (c) => {
      const o = c.obj(name);
      const ev = o?.events.find((e) => e.type === type) ?? ensureEvent(name, type);
      ev.param = value;
      ensureEvent(name, type, value);
      return `I set **${eventTitle(ev)}**.`;
    },
  };
}

/** ➕ Place copies in the room. */
export function place(id: string, name: string, n: number, spots: [number, number][], say?: string): Step {
  return {
    id, where: 'room', obj: name,
    say: say ?? (n === 1 ? `Put ${name} in the room: tap **➕ Place ${name}**, then tap the room.` : `Put **${n}** ${name}s in the room: tap **➕ Place ${name}**, then tap ${n} spots.`),
    target: () => (state.tool === 'place' && state.project.objects.find((o) => o.id === state.selectedObjectId)?.name === name ? '[data-tut="scene"]' : '[data-tut="tool-place"]'),
    hints: [
      `**➕ Place** is in the bar over the room (held upright: the 🚪 Room tab). It places the selected node.`,
      `Make sure ${name} is selected, then tap where it should go. ✋ Move drags one that’s placed.`,
    ],
    check: (c) => c.placed(name) >= n,
    doIt: () => { ensurePlaced(name, n, spots); return `I placed ${n === 1 ? name : `${n} ${name}s`} in the room.`; },
  };
}

/** ▶ Play (and what to look for). */
export function pressPlay(id: string, say: string, tip?: string): Step {
  return {
    id, where: 'top', say, tip,
    target: '[data-tut="play"]',
    hints: ['**▶ Play** is the blue button at the top right.'],
    check: (c) => c.pressedPlay,
    doIt: () => { editorHooks.play(); return 'I pressed ▶ Play.'; },
  };
}

/** ■ Back to the editor. */
export function stopPlay(id: string, say = 'Tap **■** (top right) to stop and come back to the editor.'): Step {
  return {
    id, where: 'play', say,
    target: '[data-tut="stop"]',
    hints: ['The **■** is the last of the round buttons at the top right of the game.'],
    check: (c) => !c.game,
    when: (c) => !!c.game,
    doIt: () => { editorHooks.stop(); return 'I stopped the game.'; },
  };
}

/** A check made while playing: `test` reads the game each moment; once it's true it stays true. */
export function playCheck(id: string, say: string, test: (c: TutCtx) => boolean, doIt: (c: TutCtx) => string, hints: string[] = [], tip?: string): Step {
  return {
    id, where: 'play', say, tip, hints,
    check: (c) => {
      if (c.seen.ok) return true;
      if (c.game && test(c)) c.seen.ok = true;
      return !!c.seen.ok;
    },
    doIt: (c) => {
      if (!c.game) editorHooks.play();
      c.seen.ok = true;
      return doIt(c);
    },
  };
}

/**
 * A block added AND set up in one step ("Set dx to 20"): found by `match`'s boxes, so two of the same block in one
 * event (Set dx, Set dy) are two steps. Points at ＋ Add action until there's one to set up, then at its boxes.
 */
export function blockWith(id: string, name: string, type: string, blockId: string, args: Record<string, string | number>, opts: { say: string; tip?: string; param?: string; match?: string[]; hints?: string[]; find?: string; before?: string }): Step {
  const match = opts.match ?? Object.keys(args);
  const defaults = defaultArgs(BLOCK_MAP[blockId], '');
  const evOf = (c: TutCtx) => c.ev(name, type, opts.param);
  const mine = (c: TutCtx) => evOf(c)?.actions.find((a) => a.block === blockId && match.every((k) => same(a.args[k], args[k])))
    ?? evOf(c)?.actions.find((a) => a.block === blockId && !Object.keys(args).every((k) => same(a.args[k], args[k])) && match.every((k) => same(a.args[k], defaults[k]) || same(a.args[k], args[k])));
  const find = opts.find ?? blockName(blockId).split(/[ (…]/).filter((w) => w.length > 3)[0] ?? '';
  return {
    id, where: 'inspector', obj: name, say: opts.say, tip: opts.tip,
    target: (c) => {
      if (pickerOpen()) {
        const item = [...document.querySelectorAll(`.bp-item[data-id="${blockId}"]`)].find((e) => e.getBoundingClientRect().height > 0);
        return item ? `.bp-item[data-id="${blockId}"] .bp-row || .bp-item[data-id="${blockId}"] .bp-acts .primary` : '.bp-find';
      }
      const ev = evOf(c);
      const a = mine(c);
      if (!ev || !a) return `${evSel(type, opts.param)} [data-tut="add-block"] || ${evSel(type, opts.param)} .event-title`;
      // (its place in the event: the n-th block of its kind there)
      const nth = ev.actions.filter((x) => x.block === blockId).indexOf(a);
      const blocks = [...document.querySelectorAll(`${evSel(type, opts.param)} .block[data-block="${blockId}"]`)];
      const el = blocks[nth] as HTMLElement | undefined;
      if (!el) return `${evSel(type, opts.param)} .event-title`;
      el.dataset.tutMine = id;
      const wrong = Object.keys(args).find((k) => !same(a.args[k], args[k]));
      if (!el.classList.contains('open')) return `[data-tut-mine="${id}"] .block-head`;
      // (set up, but below the block it should come before: its ↑)
      if (!wrong && opts.before) {
        const b = ev.actions.findIndex((x) => x.block === opts.before);
        if (b >= 0 && ev.actions.indexOf(a) > b) return `[data-tut-mine="${id}"] [aria-label="Move up"]`;
      }
      return wrong ? `[data-tut-mine="${id}"] [data-param="${wrong}"] input, [data-tut-mine="${id}"] [data-param="${wrong}"] textarea, [data-tut-mine="${id}"] [data-param="${wrong}"] select` : `[data-tut-mine="${id}"] .block-head`;
    },
    hints: opts.hints ?? [
      `Add **${blockName(blockId)}** with **＋ Add action** in the event (🔍 search: ${find}).`,
      `Then tap the block to open it and set: ${Object.entries(args).map(([k, v]) => `**${(BLOCK_MAP[blockId].params.find((p) => p.key === k)?.label ?? k).split(' (')[0]}** ${v}`).join(', ')}.`,
    ],
    check: (c) => {
      const ev = evOf(c);
      const a = ev?.actions.find((x) => x.block === blockId && Object.keys(args).every((k) => same(x.args[k], args[k])));
      if (!a || !ev) return false;
      if (opts.before) { const b = ev.actions.findIndex((x) => x.block === opts.before); if (b >= 0 && ev.actions.indexOf(a) > b) return false; }
      return true;
    },
    doIt: () => {
      const a = ensureBlock(name, type, blockId, args, opts.param, match);
      if (opts.before) {
        const ev = ensureEvent(name, type, opts.param);
        const b = ev.actions.findIndex((x) => x.block === opts.before);
        const i = ev.actions.indexOf(a);
        if (b >= 0 && i > b) { ev.actions.splice(i, 1); ev.actions.splice(b, 0, a); }
      }
      return `I added **${blockName(blockId)}** set to ${Object.entries(args).map(([k, v]) => `${k} ${v}`).join(', ')}${opts.before ? `, above ${blockName(opts.before)}` : ''}.`;
    },
  };
}

/** ↔ An object's size (Width and Height): exactly `w` × `h`. */
export function sizeStep(id: string, name: string, w: number, h: number, say: string): Step {
  return {
    id, where: 'inspector', obj: name, say,
    target: (c) => (c.obj(name)?.sprite.w !== w ? '[data-tut="obj-w"]' : '[data-tut="obj-h"]'),
    hints: ['**Width** and **Height** are at the bottom of **🧩 Name & look**.', `Width ${w}, Height ${h}, then tap away.`],
    check: (c) => { const o = c.obj(name); return !!o && o.sprite.w === w && o.sprite.h === h; },
    doIt: () => { const o = ensureObject(name); o.sprite.w = w; o.sprite.h = h; changed('all'); return `I made ${name} ${w}×${h}.`; },
  };
}

/** ⚙️ A game setting on the Game tab (its control's data-tut). */
export function gameSetting(id: string, tut: string, say: string, check: (c: TutCtx) => boolean, doIt: () => string, tip?: string): Step {
  return {
    id, where: 'game', say, tip,
    target: `[data-tut="${tut}"]`,
    hints: ['Held upright: the **⚙️ Game** tab at the bottom. Sideways: **Game** at the top of the right panel.', 'It’s in the game’s settings card (tap its title if it’s folded).'],
    check,
    doIt: () => { const s = doIt(); changed('all'); return s; },
  };
}
