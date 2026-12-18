// behaviours/draggable.ts
// ------------------------------------------------------------
// ✋ DRAGGABLE: the player drags it with a finger.
//
// The events it makes (all of them Custom code, each one explained):
//   ✋ When a drag on this starts        picked up (or ✊ "When this is held for … seconds": hold-to-move)
//   ✋ While this is dragged             it follows the finger
//   ☝️ When this is let go              back to its own size; it's to be checked at the end of the frame
//   🌇 Every frame, last                can it stay where it landed? if not, back where it was picked up
//   ✖ When a touch on this is cancelled back where it was picked up
//
// Why the check waits for the end of the frame: anything else that moves it as it's let go (🧲 Grid snapping
// puts it on a cell) has done so by then, whatever order the events are in -- so behaviours never depend on
// which was added first, and turning one of them into events changes nothing.
//
// What it keeps about a copy: self.dragging (true while it's held -- the copy's own flag, for your blocks too)
// and self.vars._drag (where it was picked up, its own size and layer, where the finger holds it).
// It tells the copy what happens by 📨 messages: "picked up", "dropped", "can't go".
// ------------------------------------------------------------
import type { ObjectDef } from '../types';
import type { BehaviourDef, Settings } from './types';
import { block, bool, code, event, indent, lines, lit, messageEvent, num, q, text, flat } from './make';

/** How long it's held before it's picked up (✊ hold-to-move), in seconds. */
const holdOf = (s: Settings) => num(s.hold, 0.4, 0.1, 5);
/** It has somewhere it can't go: solid tiles, or nodes named. */
const hasRules = (s: Settings) => bool(s.solid) || !!text(s.notOn) || !!text(s.onlyOn);
/** "Rock, Tower" → "a Rock or a Tower". */
const anyOf = (names: string) => names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => `a ${n}`).join(' or ');

/**
 * The code of canGo(midX, midY): could its middle be there? Not if it would be on a solid tile, or touching one of
 * the nodes it can't be on (at the size it is when it's asked: lifted while it's held, its own once it's let go).
 */
function canGoCode(s: Settings): string {
  const solid = bool(s.solid), notOn = text(s.notOn), onlyOn = text(s.onlyOn);
  const what = [solid && 'on a solid tile', notOn && `touching ${anyOf(notOn)}`, onlyOn && `not on ${anyOf(onlyOn)}`].filter(Boolean).join(', or ');
  return lines(
    `// where it can't go: its middle at midX, midY is fine, unless it would be ${flat(what)}`,
    'const canGo = (midX, midY) => {',
    '  const left = midX - self.w / 2, top = midY - self.h / 2;',
    solid && indent(lines(
      '// a solid tile under it? (looked at every tile\'s width across it, and at its edges; 📌 one pinned to the screen isn\'t over the room\'s tiles)',
      'if (game.roomTiles && !game.onScreen(self)) {',
      '  const s = game.roomTiles.size || 40, nx = Math.ceil(self.w / s), ny = Math.ceil(self.h / s);',
      '  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++)',
      '    if (game.solidAt(left + 1 + (self.w - 2) * i / nx, top + 1 + (self.h - 2) * j / ny)) return false;',
      '}',
    )),
    notOn && indent(lines(
      `// touching ${flat(anyOf(notOn))} there? (GameMaker's place_meeting)`,
      `if (place_meeting(left, top, ${q(notOn)})) return false;`,
    )),
    onlyOn && indent(lines(
      `// it has to be on ${flat(anyOf(onlyOn))} (a trap goes on the road, a tower on a block)`,
      `if (!place_meeting(left, top, ${q(onlyOn)})) return false;`,
    )),
    '  return true;',
    '};',
  );
}

/** Back to its own size (about its middle) and layer, after it was lifted. */
const unliftCode = lines(
  '// back to its own size (about its middle) and its own layer',
  'self.x += (self.w - d.w) / 2;',
  'self.y += (self.h - d.h) / 2;',
  'self.w = d.w;',
  'self.h = d.h;',
  'self.layer = d.layer;',
);

/** ✋ Picked up: what it keeps while it's held; lifted. */
function pickupCode(s: Settings): string {
  return lines(
    s.start === 'hold' ? `// ✋ Draggable: picked up -- held still for ${lit(holdOf(s))} s (so a tap, or a scroll that starts on it, never moves it)` : '// ✋ Draggable: picked up -- the finger started moving on it',
    '// (a piece on a 🔲 board is dragged by its board instead)',
    'if (!self.onGrid && !self.dragging) {',
    '  // what it keeps while it\'s held: where it was (to put it back), its own size and layer,',
    '  // and where its middle is from the finger (so the finger keeps hold of the spot it touched)',
    '  self.vars._drag = {',
    '    x: self.x, y: self.y, w: self.w, h: self.h, layer: self.layer,',
    '    grabX: self.cx - game.drag.startX, grabY: self.cy - game.drag.startY,',
    '    dropped: false, taken: false,',
    '  };',
    '  self.dragging = true;',
    bool(s.lift) && indent(lines(
      '// lifted: a little bigger (about its middle), and drawn over everything while it\'s held',
      'self.x -= self.w * 0.05;',
      'self.y -= self.h * 0.05;',
      'self.w *= 1.1;',
      'self.h *= 1.1;',
      'self.layer += 1000;',
    )),
    '  game.send(\'picked up\', self);',
    '}',
  );
}

/** ✋ While dragged: it follows the finger. */
function moveCode(s: Settings): string {
  const blocked = s.bad === 'block' && hasRules(s);
  return lines(
    '// ✋ Draggable: it follows the finger (once it\'s picked up)',
    'if (self.dragging && self.vars._drag) {',
    '  const d = self.vars._drag;',
    '  // where the finger wants its middle',
    s.axis === 'y' ? '  let cx = self.cx; // (up and down only: across, it stays where it is)' : '  let cx = game.drag.x + d.grabX;',
    s.axis === 'x' ? '  let cy = self.cy; // (across only: it keeps its height)' : '  let cy = game.drag.y + d.grabY;',
    bool(s.inside) && indent(lines(
      '// kept inside the room (📌 pinned to the screen: on the screen)',
      '{',
      '  const pin = game.onScreen(self), W = pin ? game.screenW : game.width, H = pin ? game.screenH : game.height;',
      '  cx = Math.max(self.w / 2, Math.min(W - self.w / 2, cx));',
      '  cy = Math.max(self.h / 2, Math.min(H - self.h / 2, cy));',
      '}',
    )),
    blocked && indent(lines(
      canGoCode(s),
      '// it can\'t be dragged into a place it can\'t go: it goes toward the finger in small steps, sliding along',
      '// what\'s in the way, and stops where it can go no further (from a place it can\'t be, it moves freely, to get out)',
      'let x = self.cx, y = self.cy;',
      'if (canGo(x, y)) {',
      '  const steps = Math.max(1, Math.ceil(Math.hypot(cx - x, cy - y) / Math.max(2, Math.min(self.w, self.h) / 4)));',
      '  const sx = (cx - x) / steps, sy = (cy - y) / steps;',
      '  for (let i = 0; i < steps; i++) {',
      '    if (canGo(x + sx, y + sy)) { x += sx; y += sy; }',
      '    else if (sx && canGo(x + sx, y)) x += sx;',
      '    else if (sy && canGo(x, y + sy)) y += sy;',
      '    else break;',
      '  }',
      '  cx = x;',
      '  cy = y;',
      '}',
    )),
    '  self.x = cx - self.w / 2;',
    '  self.y = cy - self.h / 2;',
    '  // (its own speed is kept at 0 while it\'s held, so gravity doesn\'t build up)',
    '  self.hspeed = 0;',
    '  self.vspeed = 0;',
    '}',
  );
}

/** ☝️ Let go: back to its own size; marked, to be checked at the end of the frame. */
function letGoCode(s: Settings): string {
  return lines(
    '// ✋ Draggable: let go. Whether it can stay where it landed is checked at the end of the frame ("Every frame,',
    '// last"), once anything else that moves it as it\'s let go -- 🧲 Grid snapping -- has put it there',
    'if (self.dragging && self.vars._drag) {',
    '  const d = self.vars._drag;',
    '  self.dragging = false;',
    bool(s.lift) && indent(unliftCode),
    '  d.dropped = true;',
    '}',
  );
}

/** 🌇 The end of the frame it was let go in: can it stay? */
function settleCode(s: Settings): string {
  const rules = hasRules(s);
  const back = s.bad !== 'stay';
  return lines(
    '// ✋ Draggable: let go this frame -- can it stay where it landed?',
    'if (self.vars._drag && self.vars._drag.dropped) {',
    '  const d = self.vars._drag;',
    '  d.dropped = false;',
    rules && indent(canGoCode(s)),
    '  if (d.taken) {',
    '    // 🧲 Grid snapping found the cell it landed on taken: back where it was picked up',
    '    self.glideTo({ x: d.x, y: d.y }, 0.15, \'out\');',
    '    game.send("can\'t go", self);',
    rules && '  } else if (!canGo(self.cx, self.cy)) {',
    rules && (back
      ? lines('    // ↩ it can\'t go there: back where it was picked up', '    self.glideTo({ x: d.x, y: d.y }, 0.15, \'out\');')
      : '    // 📍 it can\'t go there, but it stays: your "When let go where it can\'t go" event decides what happens'),
    rules && '    game.send("can\'t go", self);',
    '  } else {',
    '    game.send(\'dropped\', self);',
    '  }',
    '}',
  );
}

/** ✖ Its touch cancelled: back where it was picked up. */
function cancelCode(s: Settings): string {
  return lines(
    '// ✋ Draggable: its finger was taken away (a call, the app switcher…): back where it was picked up',
    'if (self.dragging && self.vars._drag) {',
    '  const d = self.vars._drag;',
    '  self.dragging = false;',
    bool(s.lift) && indent(unliftCode),
    '  self.glideTo({ x: d.x, y: d.y }, 0.15, \'out\');',
    '}',
  );
}

export const draggable: BehaviourDef = {
  id: 'draggable',
  icon: '✋',
  name: 'Draggable',
  group: '👆 Touch & placing',
  what: 'The player drags it with a finger — at once, or only after holding it.',
  words: 'drag drop move finger touch hold pick up put down place carry slide mouse',
  help: [
    'The player drags it with a finger: as soon as the finger moves on it, or (✊ after a hold) only once it’s been held still a moment — then a tap, or a scroll that starts on it, never moves it.',
    'The finger keeps hold of the spot it touched. It can be kept to ↔ across or ↕ up and down, and inside the room. While it’s held it’s lifted (a little bigger, over everything) and its own speed stays 0.',
    'Where it can’t go: solid tiles, and the nodes you name. Let go there and it goes back where it was picked up — or it stays (your “When let go where it can’t go” event decides), or it’s never let in.',
    'self.dragging is true while it’s held. It sends this copy 📨 picked up, dropped and can’t go: add those events with one tap.',
    'Works with 🧲 Grid snapping on the same node. A piece on a 🔲 board is dragged by its board instead.',
  ],
  settings: [
    { key: 'start', label: 'Picked up', kind: 'choice', default: 'now', options: [['now', '👆 as soon as the finger moves on it'], ['hold', '✊ after it’s held still (hold-to-move)']] },
    { key: 'hold', label: 'Held for (s)', kind: 'number', default: 0.4, min: 0.1, max: 5, shown: (s) => s.start === 'hold', hint: 'Until then a tap or a scroll that starts on it doesn’t move it.' },
    { key: 'axis', label: 'Moves', kind: 'choice', default: 'both', options: [['both', '✥ any way'], ['x', '↔ across only'], ['y', '↕ up and down only']] },
    { key: 'inside', label: 'Kept inside the room', kind: 'bool', default: true },
    { key: 'lift', label: 'Lifted while held (a little bigger, drawn over everything)', kind: 'bool', default: true },
    { key: 'solid', label: 'Can’t be put on solid tiles', kind: 'bool', default: true },
    { key: 'notOn', label: 'Can’t be put on', kind: 'object', default: '', blank: 'nothing' },
    { key: 'onlyOn', label: 'Can only be put on', kind: 'object', default: '', blank: 'anywhere', hint: 'Name the nodes it has to touch when let go (a trap on the road, a tower on a block). Anywhere else it goes back.' },
    { key: 'bad', label: 'Let go where it can’t go', kind: 'choice', default: 'back', shown: hasRules, options: [['back', '↩ it goes back where it was picked up'], ['stay', '📍 it stays there (your “can’t go” event decides)'], ['block', '🧱 it’s never let in: it stops at what’s in the way']] },
  ],
  summary: (s) => [
    s.start === 'hold' ? `after a ${lit(holdOf(s))} s hold` : 'at once',
    s.axis === 'x' ? 'across only' : s.axis === 'y' ? 'up and down only' : '',
    hasRules(s) ? (s.bad === 'stay' ? 'stays where it can’t go' : s.bad === 'block' ? 'stops at what’s in the way' : 'goes back from where it can’t go') : '',
  ].filter(Boolean).join(' · '),
  warn: (_s, obj) =>
    obj.grid ? '🔲 It’s a board: dragging it moves the whole board, pieces and all.'
        : obj.events.some((e) => !e.off && e.type === 'dragging' && e.actions.some((a) => a.block === 'moveWithFinger' && !a.off))
          ? 'Its own “While this is dragged” event moves it with the finger too: switch that off, or it’s moved twice.'
          : null,
  events: (s) => [
    s.start === 'hold' ? event('holdSelf', [code(pickupCode(s))], lit(holdOf(s))) : event('dragStart', [code(pickupCode(s))]),
    event('dragging', [code(moveCode(s))]),
    event('releaseSelf', [code(letGoCode(s))]),
    event('stepEnd', [code(settleCode(s))]),
    event('touchCancel', [code(cancelCode(s))]),
  ],
  optional: [
    { key: 'picked', icon: '✋', label: 'When picked up', help: 'The moment it’s picked up: a sound, a wiggle, show where it can go.', make: () => messageEvent('picked up', '✋ Draggable sends "picked up" to this copy the moment it’s picked up.\nYour blocks go under this line.') },
    { key: 'dropped', icon: '🫳', label: 'When dropped', help: 'Let go where it can stay (on its cell, if it snaps to a grid): a sound, a score, check where it landed.', make: () => messageEvent('dropped', '✋ Draggable sends "dropped" to this copy when it’s let go where it can stay\n(after 🧲 Grid snapping has put it on its cell). Your blocks go under this line.') },
    { key: 'cantGo', icon: '↩️', label: 'When let go where it can’t go', help: 'Let go on a solid tile, on a node it can’t be on, or (🧲 one per cell) on a taken cell.', make: () => messageEvent('can\'t go', '✋ Draggable sends "can\'t go" to this copy when it’s let go where it can’t go\n(it goes back where it was picked up, unless it’s set to stay). Your blocks go under this line.') },
    {
      key: 'dragging', icon: '✋', label: 'While it’s dragged (every frame)', help: 'Every frame it’s held: a trail, a tilt, a sound.',
      make: (_s: Settings, _obj: ObjectDef) => event('dragging', [block('ifCode', { condition: 'self.dragging' }), code('// ✋ Draggable holds it (self.dragging is true while it’s held). Your blocks go under this line.')]),
      has: (obj) => obj.events.some((e) => e.type === 'dragging' && e.actions[0]?.block === 'ifCode' && String(e.actions[0].args.condition).trim() === 'self.dragging'),
    },
  ],
};
