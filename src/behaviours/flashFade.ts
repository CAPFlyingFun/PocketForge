// behaviours/flashFade.ts
// ------------------------------------------------------------
// ✨ FLASH & FADE: it fades in as it's made, fades out as it's destroyed, and
// blinks -- or flashes a colour -- for a moment when a 📨 message says so
// ("hurt": blinking while it can't be hurt again, a white flash as it's hit).
//
// It only changes how it LOOKS: what it changes is self.look (how see-through it
// is, a colour laid over it), which is drawn and nothing else (INTEGRATION.md:
// "a copy's look"); each ✨ look behaviour adds its part to it, so they stack in
// any order.
//
// FADING OUT AS IT'S DESTROYED, WITHOUT KEEPING IT ALIVE: it sets self.fadeOut
// (seconds), and once it's destroyed the game draws its picture fading out for
// that long -- but the copy itself is gone at once: no events, nothing touches
// it, it isn't counted (INTEGRATION.md: "fading out as it goes"). Holding the
// copy back until it had faded would leave it touching, hurting and being
// counted for those seconds -- and a "When its hp is 0" would fire every frame.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  see-through the frame it's made (it fades in)
//   🌇 Every frame, last             faded in yet? blinking? -- laid on its look; its fade-out set
//   📨 When it gets message "hurt"   (one for each message) the blink starts, again from the start
//
// What it keeps about a copy: self.vars._fade (when its blink started and until
// when it goes on, and whether it has faded in). It tells the copy 📨 "faded in"
// and "blinked" (its blink is over).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const fadeInOf = (s: Settings) => num(s.fadeIn, 0.3, 0, 10);
const fadeOutOf = (s: Settings) => num(s.fadeOut, 0.3, 0, 10);
const secondsOf = (s: Settings) => num(s.seconds, 1, 0.05, 30);
const rateOf = (s: Settings) => num(s.rate, 10, 1, 30);
/** Its colour (a blank or broken one: white). */
const colourOf = (s: Settings) => (/^#[0-9a-f]{3,8}$/i.test(text(s.colour)) ? text(s.colour) : '#ffffff');
/** The messages it blinks on ("hurt, hit": two), each once. */
const messagesOf = (s: Settings) => [...new Set(text(s.message).split(',').map((m) => m.trim()).filter(Boolean))];
const blinks = (s: Settings) => messagesOf(s).length > 0;
/** What its state starts as (it's made by whichever of its events runs first). */
const START = 'self.vars._fade || (self.vars._fade = { at: -1, until: -1, shown: false })';

/** Its blink, this frame, laid on its look (f its state; inside "it's blinking"). */
function blinkCode(s: Settings): string {
  const c = q(colourOf(s)), r = lit(rateOf(s));
  if (s.how === 'flash') return lines(
    `// a flash of ${colourOf(s)} laid over its picture, fading back to its own colours (fast at first)`,
    'const k = Math.pow(1 - (game.time - f.at) / (f.until - f.at), 2);',
    `if (k > self.look.tintK) { self.look.tint = ${c}; self.look.tintK = k; }`,
  );
  if (s.how === 'flicker') return lines(
    `// all in ${colourOf(s)} for every other ${lit(1 / (2 * rateOf(s)))} s (it flickers ${r} times a second)`,
    `if (Math.floor((game.time - f.at) * ${r} * 2) % 2 === 0) { self.look.tint = ${c}; self.look.tintK = 1; }`,
  );
  return lines(
    `// see-through for every other ${lit(1 / (2 * rateOf(s)))} s (it blinks ${r} times a second)`,
    `if (Math.floor((game.time - f.at) * ${r} * 2) % 2 === 0) self.look.alpha *= 0.15;`,
  );
}

const HOW_WORDS: Record<string, string> = { blink: 'it blinks', flash: 'it flashes', flicker: 'it flickers' };

function stepEndCode(s: Settings): string {
  const fin = fadeInOf(s), fout = fadeOutOf(s), msgs = messagesOf(s);
  const how = HOW_WORDS[String(s.how)] ?? HOW_WORDS.blink;
  return lines(
    '// ✨ Flash & fade: how it\'s drawn this frame -- drawn only (self.look): where it touches and collides is as it is',
    '{',
    (fin > 0 || msgs.length > 0) && indent(lines(
      `// what it keeps: ${[msgs.length && 'when its blink started and until when it goes on', fin > 0 && 'whether it has faded in'].filter(Boolean).join(', and ')}`,
      `const f = ${START};`,
    )),
    fin > 0 && indent(lines(
      `// it fades in over its first ${lit(fin)} s, then 📨 "faded in"`,
      `if (self.age < ${lit(fin)}) self.look.alpha *= Math.max(0, self.age / ${lit(fin)});`,
      'else if (!f.shown) { f.shown = true; game.send(\'faded in\', self); }',
    )),
    fout > 0 && indent(lines(
      `// once it's destroyed, its picture fades out over ${lit(fout)} s -- the copy is gone from the game at once`,
      `self.fadeOut = ${lit(fout)};`,
    )),
    msgs.length > 0 && indent(lines(
      `// ${msgs.map((m) => `"${m}"`).join(' or ')}: ${how} for ${lit(secondsOf(s))} s, then 📨 "blinked"`,
      'if (f.until >= 0) {',
      '  if (game.time < f.until) {',
      indent(blinkCode(s), '    '),
      '  } else {',
      '    f.until = -1;',
      '    game.send(\'blinked\', self);',
      '  }',
      '}',
    )),
    '}',
  );
}

function gotCode(s: Settings, message: string): string {
  const how = HOW_WORDS[String(s.how)] ?? HOW_WORDS.blink;
  return lines(
    `// ✨ Flash & fade: got "${message}" -- ${how} for ${lit(secondsOf(s))} s (each "${message}" starts it again)`,
    '{',
    `  const f = ${START};`,
    '  f.at = game.time;',
    `  f.until = game.time + ${lit(secondsOf(s))};`,
    '}',
  );
}

export const flashFade: BehaviourDef = {
  id: 'flashFade',
  icon: '✨',
  name: 'Flash & fade',
  group: '✨ Looks & effects',
  what: 'Fades in as it’s made, fades out as it’s destroyed, and blinks or flashes a colour when a 📨 message says so (“hurt”).',
  words: 'flash flashing blink blinking flicker fade fading fade in fade out appear disappear vanish see-through transparent alpha hurt hit damage invincible colour color white red tint juice game feel',
  help: [
    'It fades in as it’s made, and fades out as it’s destroyed — the copy is gone from the game at once (nothing touches it, it isn’t counted): only its picture fades away.',
    'When it gets a 📨 message (“hurt”, from your own Send message, or another behaviour), it blinks for a moment — on and off, a flash of colour that fades back, or on and off in a colour. Each message starts it again.',
    'It only changes how it LOOKS. Stack it with 🎈 Bob & sway, 💓 Pulse, 📳 Shake (it shakes on “hurt” too) and the other ✨ looks, in any order.',
    'It sends this copy 📨 faded in and blinked (the blink is over: the time to make it touchable again): add those events with one tap.',
  ],
  settings: [
    { key: 'fadeIn', label: 'Fades in as it’s made (s)', kind: 'number', default: 0.3, min: 0, max: 10, hint: '0: it’s there at once.' },
    { key: 'fadeOut', label: 'Fades out as it’s destroyed (s)', kind: 'number', default: 0.3, min: 0, max: 10, hint: 'It’s gone from the game at once: only its picture fades. 0: gone at once.' },
    { key: 'message', label: 'Blinks when it gets message', kind: 'text', default: 'hurt', blank: 'never', hint: 'Several: hurt, hit. Blank: never.' },
    { key: 'seconds', label: 'Blinks for (s)', kind: 'number', default: 1, min: 0.05, max: 30, shown: blinks },
    { key: 'how', label: 'Blinks', kind: 'choice', default: 'blink', shown: blinks, options: [['blink', '👻 on and off (see-through)'], ['flash', '🎨 a flash of colour, fading back'], ['flicker', '🚨 on and off in a colour']] },
    { key: 'colour', label: 'Colour', kind: 'color', default: '#ffffff', shown: (s) => blinks(s) && (s.how === 'flash' || s.how === 'flicker') },
    { key: 'rate', label: 'Times a second', kind: 'number', default: 10, min: 1, max: 30, shown: (s) => blinks(s) && s.how !== 'flash' },
  ],
  summary: (s) => [
    fadeInOf(s) ? `fades in ${lit(fadeInOf(s))} s` : '',
    fadeOutOf(s) ? `out ${lit(fadeOutOf(s))} s` : '',
    blinks(s) ? `${s.how === 'flash' ? 'flashes' : s.how === 'flicker' ? 'flickers' : 'blinks'} on ${messagesOf(s).join(', ')}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!fadeInOf(s) && !fadeOutOf(s) && !blinks(s) ? 'It does nothing: give it a fade in, a fade out, or a message to blink on.' : null),
  events: (s) => [
    ...(fadeInOf(s) > 0 ? [event('create', [code(lines(
      `// ✨ Flash & fade: just made -- see-through this frame (it fades in over ${lit(fadeInOf(s))} s)`,
      'self.look.alpha *= 0;',
    ))])] : []),
    event('stepEnd', [code(stepEndCode(s))]),
    ...messagesOf(s).map((m) => event('message', [code(gotCode(s, m))], m)),
  ],
  optional: [
    { key: 'fadedIn', icon: '✨', label: 'When it’s faded in', help: 'It has faded in: start it moving, make it touchable.', shown: (s) => fadeInOf(s) > 0, make: () => messageEvent('faded in', '✨ Flash & fade sends "faded in" to this copy once it has faded in.\nYour blocks go under this line.') },
    { key: 'blinked', icon: '👻', label: 'When it’s done blinking', help: 'Its blink is over: it can be hurt again, back to normal.', shown: blinks, make: () => messageEvent('blinked', '✨ Flash & fade sends "blinked" to this copy when its blink is over.\nYour blocks go under this line.') },
    {
      key: 'got', icon: '📨', label: 'When it gets its message', help: 'Your own blocks for the message it blinks on (“hurt”: lose a life, a sound).', shown: blinks,
      make: (s) => messageEvent(messagesOf(s)[0], `✨ Flash & fade blinks it when it gets "${messagesOf(s)[0]}" (your blocks run too).\nYour blocks go under this line.`),
    },
  ],
};
