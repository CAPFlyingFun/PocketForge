// behaviours/screenFx.ts
// ------------------------------------------------------------
// 🎬 SCREEN EFFECTS: named effects for the whole screen, each one started by a 📨 message (or, for the vignette, by a
// variable running low): fade out / fade in to a colour, a flash, a wipe (a slide or an iris), a camera shake, letterbox
// bars for a cutscene, slow motion, and a red vignette that comes in as a variable (hp) runs low.
// Put it on any ONE node (a controller). Everything is drawn on the screen (Draw on the screen), over the game, so it
// stays put as the camera moves; it never changes a copy.
//
// The events it makes (all Custom code, each one explained):
//   📨 When it gets message "fade out" ...   (one for each effect's message) the effect starts, again from where it is
//   🌇 Every frame, last                     advances slow motion, sets the hint variables, tells when a cover is done
//   🖼 Draw on the screen                    vignette, flash, bars, then the fade or wipe cover on top
//
// What it keeps (self.vars._sfx, not for you to touch): the cover { k0, k1, at, dur, kind, colour, dir } (0 clear, 1 covered),
// the flash, the bars, the slow motion.
// What it tells the game: game.vars.timeScale (1 normal; slow motion's number while it runs -- a HINT: a game's own
// movement reads it, nothing is slowed for you), game.vars.letterbox (1 while the bars are in or sliding in).
// What it tells the copy (📨): "screen covered" (a fade out or wipe finished), "screen clear" (a fade in finished).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { block, code, event, lines, lit, messageEvent, num, q, text } from './make';

const colourOk = (c: string) => /^#[0-9a-f]{3,8}$/i.test(c) || /^[a-z]{3,20}$/i.test(c);
const colourOf = (v: unknown, fallback: string) => (colourOk(text(v as string)) ? text(v as string) : fallback);
/** The messages a setting lists ("fade out, black out": two), each once. */
export const messagesOf = (v: unknown): string[] => [...new Set(text(v as string).split(',').map((m) => m.trim()).filter(Boolean))];
const WIPES = ['left', 'right', 'up', 'down', 'iris'];
const wipeOf = (s: Settings) => (WIPES.includes(text(s.wipeHow)) ? text(s.wipeHow) : 'left');
/** The variable it watches (a name code can use; blank: none). */
export function varName(s: Settings): string {
  const n = text(s.vignetteVar).replace(/[^\w$]/g, '_');
  return !n ? '' : /^\d/.test(n) ? `_${n}` : n;
}
const START = 'const fx = self.vars._sfx || (self.vars._sfx = {});';
/** Where a cover (0 clear .. 1 covered) is now. */
const LERP = 'const lerp = (c) => (c ? c.k0 + (c.k1 - c.k0) * Math.max(0, Math.min(1, c.dur > 0 ? (game.time - c.at) / c.dur : 1)) : 0);';

/** One effect: its message setting, and what it does when the message comes. */
interface Effect { key: string; what: string; run: (s: Settings, m: string) => string }

/** A cover (fade or wipe) going to `to` (1 covered, 0 clear). `kind` null: the one already there (to reveal as it covered). */
function coverCode(s: Settings, kind: 'fade' | 'wipe' | null, to: 0 | 1, colour: string, seconds: number, word: string, m: string): string {
  return lines(
    `// 🎬 Screen effects: got "${m}" -- ${word} over ${lit(seconds)} s (each message goes on from where the screen is now)`,
    '{',
    `  ${START}`,
    `  ${LERP}`,
    '  const now = lerp(fx.cover);',
    `  const kind = ${kind ? q(kind) : `(fx.cover && now > 0.001 ? fx.cover.kind : ${q(s.__reveal === 'wipe' ? 'wipe' : 'fade')})`};`,
    `  const keep = ${kind ? 'false' : 'true'} && fx.cover && now > 0.001;`,
    `  fx.cover = { k0: now, k1: ${to}, at: game.time, dur: ${lit(seconds)} * Math.abs(${to} - now), kind, colour: keep ? fx.cover.colour : ${q(colour)}, dir: keep ? fx.cover.dir : ${q(wipeOf(s))}, done: false };`,
    '}',
  );
}

const EFFECTS: Effect[] = [
  {
    key: 'fadeOut', what: 'fades out',
    run: (s, m) => coverCode(s, 'fade', 1, colourOf(s.colour, '#000000'), num(s.fadeSeconds, 1, 0, 60), `the screen fades to ${colourOf(s.colour, '#000000')}`, m),
  },
  {
    key: 'fadeIn', what: 'fades in',
    run: (s, m) => coverCode({ ...s, __reveal: 'fade' }, null, 0, colourOf(s.colour, '#000000'), num(s.fadeSeconds, 1, 0, 60), 'the screen fades back in', m),
  },
  {
    key: 'wipe', what: 'wipes',
    run: (s, m) => coverCode(s, 'wipe', 1, colourOf(s.colour, '#000000'), num(s.wipeSeconds, 0.8, 0, 60), `a ${wipeOf(s)} wipe covers the screen`, m),
  },
  {
    key: 'unwipe', what: 'wipes back',
    run: (s, m) => coverCode({ ...s, __reveal: 'wipe' }, null, 0, colourOf(s.colour, '#000000'), num(s.wipeSeconds, 0.8, 0, 60), 'the wipe uncovers the screen', m),
  },
  {
    key: 'flash', what: 'flashes',
    run: (s, m) => lines(
      `// 🎬 Screen effects: got "${m}" -- a flash of ${colourOf(s.flashColour, '#ffffff')} over the screen, fading back in ${lit(num(s.flashSeconds, 0.3, 0.05, 10))} s`,
      '{',
      `  ${START}`,
      `  fx.flash = { at: game.time, dur: ${lit(num(s.flashSeconds, 0.3, 0.05, 10))}, colour: ${q(colourOf(s.flashColour, '#ffffff'))} };`,
      '}',
    ),
  },
  {
    key: 'letterboxOn', what: 'bars in',
    run: (s, m) => barsCode(s, 1, m),
  },
  {
    key: 'letterboxOff', what: 'bars out',
    run: (s, m) => barsCode(s, 0, m),
  },
  {
    key: 'slow', what: 'slow motion',
    run: (s, m) => lines(
      `// 🎬 Screen effects: got "${m}" -- slow motion: game.vars.timeScale ${lit(num(s.slowScale, 0.3, 0.01, 1))} for ${lit(num(s.slowSeconds, 1, 0.05, 60))} s (a hint: a movement that reads it slows down)`,
      '{',
      `  ${START}`,
      `  fx.slow = { until: game.time + ${lit(num(s.slowSeconds, 1, 0.05, 60))}, scale: ${lit(num(s.slowScale, 0.3, 0.01, 1))} };`,
      '}',
    ),
  },
  {
    key: 'normal', what: 'normal speed',
    run: (_s, m) => lines(
      `// 🎬 Screen effects: got "${m}" -- back to normal speed (timeScale 1)`,
      '{',
      `  ${START}`,
      '  if (fx.slow) fx.slow.until = -1;',
      '}',
    ),
  },
];

function barsCode(s: Settings, to: 0 | 1, m: string): string {
  const secs = num(s.barsSeconds, 0.6, 0, 60);
  return lines(
    `// 🎬 Screen effects: got "${m}" -- the letterbox bars slide ${to ? 'in' : 'out'} over ${lit(secs)} s`,
    '{',
    `  ${START}`,
    '  const now = fx.bars ? fx.bars.k0 + (fx.bars.k1 - fx.bars.k0) * Math.max(0, Math.min(1, fx.bars.dur > 0 ? (game.time - fx.bars.at) / fx.bars.dur : 1)) : 0;',
    `  fx.bars = { k0: now, k1: ${to}, at: game.time, dur: ${lit(secs)} * Math.abs(${to} - now) };`,
    '}',
  );
}

const messagesFor = (s: Settings, e: Effect) => messagesOf(s[`${e.key}Msg`]);
const vignettes = (s: Settings) => varName(s) !== '';
const barsPctOf = (s: Settings) => num(s.barsHeight, 12, 1, 45);
const usesBars = (s: Settings) => messagesOf(s.letterboxOnMsg).length > 0;

function stepEndCode(s: Settings): string {
  return lines(
    '// 🎬 Screen effects: advance slow motion, the hint variables, and tell when a cover is done',
    '{',
    `  ${START}`,
    `  ${LERP}`,
    '  // 🐌 slow motion: game.vars.timeScale (1 once it is over; only touched once slow motion has been used)',
    '  if (fx.slow) {',
    '    if (game.time < fx.slow.until) game.vars.timeScale = fx.slow.scale;',
    '    else { game.vars.timeScale = 1; fx.slow = null; }',
    '  }',
    '  // 🎞 letterbox: game.vars.letterbox is 1 while the bars are in (or sliding in), 0 otherwise',
    '  if (fx.bars) game.vars.letterbox = fx.bars.k1 > 0 ? 1 : (game.time - fx.bars.at >= fx.bars.dur ? 0 : 1);',
    '  // 🎬 a fade or wipe has finished: 📨 "screen covered" or "screen clear", once',
    '  if (fx.cover && !fx.cover.done && game.time - fx.cover.at >= fx.cover.dur) {',
    '    fx.cover.done = true;',
    "    game.send(fx.cover.k1 > 0 ? 'screen covered' : 'screen clear', self);",
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const v = varName(s), vc = colourOf(s.vignetteColour, '#cc0000');
  const below = num(s.vignetteBelow, 40, 1, 100) / 100;
  return lines(
    '// 🎬 Screen effects: drawn on the screen, over the game (and over each other, the fade or wipe last)',
    '{',
    `  ${START}`,
    `  ${LERP}`,
    '  const W = draw.screen.w, H = draw.screen.h;',
    v && lines(
      `  // 🩸 vignette: ${v} under ${lit(below * 100)}% of ${v}Max (or ${lit(num(s.vignetteMax, 100, 1, 1000000))}) -- the screen's edges go ${vc}, more the lower it is`,
      `  {`,
      `    const val = [game.vars, self.vars, game.controlled && game.controlled.vars].map((o) => o && o[${q(v)}]).find((x) => typeof x === 'number');`,
      `    const top = [game.vars, self.vars, game.controlled && game.controlled.vars].map((o) => o && o[${q(v + 'Max')}]).find((x) => typeof x === 'number' && x > 0) || ${lit(num(s.vignetteMax, 100, 1, 1000000))};`,
      '    if (val !== undefined) {',
      '      const ratio = Math.max(0, Math.min(1, val / top));',
      `      let k = Math.max(0, Math.min(1, 1 - ratio / ${lit(below)}));`,
      `      ${bool01(s.vignettePulse) ? 'k *= 0.75 + 0.25 * Math.sin(game.time * 6);' : '// (no pulse)'}`,
      '      if (k > 0.001) {',
      '        const g = draw.ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) / 2);',
      `        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, ${q(vc)});`,
      '        draw.alpha = k; draw.ctx.fillStyle = g; draw.ctx.fillRect(0, 0, W, H); draw.alpha = 1;',
      '      }',
      '    }',
      '  }',
    ),
    '  // ⚡ flash: the colour over everything, fading back (fast at first)',
    '  if (fx.flash) {',
    '    const t = (game.time - fx.flash.at) / fx.flash.dur;',
    '    if (t >= 1) fx.flash = null;',
    '    else { draw.alpha = Math.pow(1 - Math.max(0, t), 2); draw.rect(0, 0, W, H, fx.flash.colour, true); draw.alpha = 1; }',
    '  }',
    usesBars(s) && lines(
      `  // 🎞 letterbox: a bar of ${lit(barsPctOf(s))}% of the screen's height at the top and the bottom, sliding in`,
      '  if (fx.bars) {',
      '    const k = fx.bars.k0 + (fx.bars.k1 - fx.bars.k0) * Math.max(0, Math.min(1, fx.bars.dur > 0 ? (game.time - fx.bars.at) / fx.bars.dur : 1));',
      `    const bh = H * ${lit(barsPctOf(s) / 100)} * k;`,
      `    if (bh > 0.5) { draw.rect(0, 0, W, bh, ${q(colourOf(s.barsColour, '#000000'))}, true); draw.rect(0, H - bh, W, bh, ${q(colourOf(s.barsColour, '#000000'))}, true); }`,
      '  }',
    ),
    '  // 🌑 the fade or wipe cover, on top of all',
    '  if (fx.cover) {',
    '    const k = lerp(fx.cover);',
    '    if (k >= 0.999) draw.rect(0, 0, W, H, fx.cover.colour, true);',
    '    else if (k > 0.001) {',
    "      if (fx.cover.kind === 'fade') { draw.alpha = k; draw.rect(0, 0, W, H, fx.cover.colour, true); draw.alpha = 1; }",
    '      else {',
    '        const d = fx.cover.dir;',
    "        if (d === 'left') draw.rect(0, 0, W * k, H, fx.cover.colour, true);",
    "        else if (d === 'right') draw.rect(W * (1 - k), 0, W * k, H, fx.cover.colour, true);",
    "        else if (d === 'up') draw.rect(0, 0, W, H * k, fx.cover.colour, true);",
    "        else if (d === 'down') draw.rect(0, H * (1 - k), W, H * k, fx.cover.colour, true);",
    '        else {',
    '          // ⭕ iris: the screen closes in round a hole in the middle',
    '          const c = draw.ctx, r = (1 - k) * Math.hypot(W, H) / 2;',
    '          c.beginPath(); c.rect(0, 0, W, H); c.arc(W / 2, H / 2, r, 0, Math.PI * 2, true);',
    '          c.fillStyle = fx.cover.colour; c.fill(\'evenodd\');',
    '        }',
    '      }',
    '    }',
    '  }',
    '}',
  );
}
const bool01 = (v: unknown) => v === true || v === 1 || v === 'true';

const msgSetting = (key: string, label: string, def: string, hint?: string) =>
  ({ key: `${key}Msg`, label, kind: 'text' as const, default: def, blank: 'never', ...(hint ? { hint } : {}) });

export const screenFx: BehaviourDef = {
  id: 'screenFx',
  icon: '🎬',
  name: 'Screen effects',
  group: '✨ Looks & effects',
  what: 'Fades, flashes, wipes, letterbox bars, slow motion, a low-health vignette and a camera shake for the whole screen — each started by a 📨 message.',
  words: 'screen effects fade out fade in black flash wipe iris transition letterbox cutscene bars cinematic slow motion slowmo time scale vignette low health hp red edges camera shake juice game feel',
  help: [
    'Put it on any ONE node (a controller). Each effect starts when it gets its 📨 message (from your own Send message, or another behaviour): “fade out”, “fade in”, “screen flash”, “wipe”, “unwipe”, “bars in”, “bars out”, “slow motion”, “normal speed”, “screen shake”. A message left blank turns that effect off.',
    'FADE goes to a colour and back; a WIPE slides over the screen from a side, or closes in as an iris; a flash is a colour that fades back. A new message goes on from where the screen is now.',
    'LETTERBOX bars slide in at the top and bottom for a cutscene (game.vars.letterbox is 1 while they are in: hide your HUD with it). SLOW MOTION sets game.vars.timeScale — a hint: a movement that reads it slows down, nothing is slowed for you.',
    'VIGNETTE: name a variable (hp): as it falls under a share of its most (hpMax, or the Most box), the screen’s edges go red, with a pulse if you like.',
    'It sends this copy 📨 “screen covered” (a fade out or wipe has finished: change room now) and “screen clear” (a fade in has finished). All of it is drawn on the screen over the game; it changes no copy.',
  ],
  settings: [
    msgSetting('fadeOut', 'Fades out on message', 'fade out', 'Several: fade out, black out.'),
    msgSetting('fadeIn', 'Fades in on message', 'fade in'),
    { key: 'colour', label: 'Fade / wipe colour', kind: 'color', default: '#000000' },
    { key: 'fadeSeconds', label: 'Fade takes (s)', kind: 'number', default: 1, min: 0, max: 60 },
    msgSetting('wipe', 'Wipes (covers) on message', 'wipe'),
    msgSetting('unwipe', 'Wipes back on message', 'unwipe'),
    { key: 'wipeHow', label: 'Wipe', kind: 'choice', default: 'left', options: [['left', '➡ in from the left'], ['right', '⬅ in from the right'], ['up', '⬇ down from the top'], ['down', '⬆ up from the bottom'], ['iris', '⭕ an iris closing in']] },
    { key: 'wipeSeconds', label: 'Wipe takes (s)', kind: 'number', default: 0.8, min: 0, max: 60 },
    msgSetting('flash', 'Flashes on message', 'screen flash'),
    { key: 'flashColour', label: 'Flash colour', kind: 'color', default: '#ffffff' },
    { key: 'flashSeconds', label: 'Flash fades back in (s)', kind: 'number', default: 0.3, min: 0.05, max: 10 },
    msgSetting('letterboxOn', 'Bars slide in on message', 'bars in'),
    msgSetting('letterboxOff', 'Bars slide out on message', 'bars out'),
    { key: 'barsHeight', label: 'Bars (% of the screen’s height each)', kind: 'number', default: 12, min: 1, max: 45 },
    { key: 'barsColour', label: 'Bars colour', kind: 'color', default: '#000000' },
    { key: 'barsSeconds', label: 'Bars take (s)', kind: 'number', default: 0.6, min: 0, max: 60 },
    msgSetting('slow', 'Slow motion on message', 'slow motion'),
    msgSetting('normal', 'Normal speed on message', 'normal speed'),
    { key: 'slowScale', label: 'Slow motion speed', kind: 'number', default: 0.3, min: 0.01, max: 1, hint: 'timeScale while it runs (1 normal).' },
    { key: 'slowSeconds', label: 'Slow motion for (s)', kind: 'number', default: 1, min: 0.05, max: 60 },
    msgSetting('shake', 'Shakes the camera on message', 'screen shake'),
    { key: 'shakeStrength', label: 'Camera shake (px)', kind: 'number', default: 8, min: 0, max: 100 },
    { key: 'shakeSeconds', label: 'Camera shake for (s)', kind: 'number', default: 0.4, min: 0.05, max: 10 },
    { key: 'vignetteVar', label: 'Red edges when this variable runs low', kind: 'text', default: '', blank: 'no vignette', hint: 'e.g. hp (its most is hpMax, or the Most box).' },
    { key: 'vignetteBelow', label: 'Starts under (% of its most)', kind: 'number', default: 40, min: 1, max: 100, shown: vignettes },
    { key: 'vignetteMax', label: 'Most (if there is no name + Max)', kind: 'number', default: 100, min: 1, max: 1000000, shown: vignettes },
    { key: 'vignetteColour', label: 'Vignette colour', kind: 'color', default: '#cc0000', shown: vignettes },
    { key: 'vignettePulse', label: 'Pulses', kind: 'bool', default: true, shown: vignettes },
  ],
  summary: (s) => [
    ...EFFECTS.filter((e) => messagesFor(s, e).length).map((e) => `${e.what} on ${messagesFor(s, e)[0]}`),
    messagesOf(s.shakeMsg).length && num(s.shakeStrength, 8, 0, 100) > 0 ? `camera shake on ${messagesOf(s.shakeMsg)[0]}` : '',
    vignettes(s) ? `vignette on ${varName(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (EFFECTS.some((e) => messagesFor(s, e).length) || messagesOf(s.shakeMsg).length || vignettes(s)
    ? null : 'It does nothing: give an effect a message (fade out), or a variable for the vignette.'),
  events: (s) => {
    const out = EFFECTS.flatMap((e) => messagesFor(s, e).map((m) => event('message', [code(e.run(s, m))], m)));
    if (num(s.shakeStrength, 8, 0, 100) > 0) {
      for (const m of messagesOf(s.shakeMsg)) out.push(event('message', [block('cameraShake', { strength: lit(num(s.shakeStrength, 8, 0, 100)), seconds: lit(num(s.shakeSeconds, 0.4, 0.05, 10)) })], m));
    }
    out.push(event('stepEnd', [code(stepEndCode(s))]));
    out.push(event('drawGui', [code(drawCode(s))]));
    return out;
  },
  optional: [
    { key: 'covered', icon: '🌑', label: 'When the screen is covered', help: 'A fade out or wipe has finished: change room, move the player.', make: () => messageEvent('screen covered', '🎬 Screen effects sends "screen covered" to this copy when a fade out or wipe is finished.\nYour blocks go under this line.') },
    { key: 'clear', icon: '🌅', label: 'When the screen is clear', help: 'A fade in or wipe back has finished: give control back.', make: () => messageEvent('screen clear', '🎬 Screen effects sends "screen clear" to this copy when the screen is clear again.\nYour blocks go under this line.') },
  ],
};
