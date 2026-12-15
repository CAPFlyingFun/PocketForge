// behaviours/prop.ts
// ------------------------------------------------------------
// 🪨 PROP: a world object -- a tree, a rock, a crate, a spike trap, a burrow -- in one of four kinds:
//   🌳 harvest   gives N of a currency / variable after M hits (touches, taps or 📨 messages), then grows back after
//                T seconds, or is gone (or stays spent)
//   📦 push      a blocker: who it names can't walk into it -- or, pushable, they shove it along
//   🌵 hazard    hurts who touches it (📨 "damage" to a ❤️ Health node, its `damage` variable as the amount), again only
//                after a cooldown
//   🏠 shelter   whoever is inside its radius gets a variable (sheltered = 1) -- 0 again when they leave
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                      what it keeps (self.vars._prop)
//   🌇 Every frame, last                 (harvest by touch / push / hazard / shelter) who touches it, or is near it
//   🎯 When this is tapped               (harvest, tapped) a hit
//   📨 When it gets "hit"                (harvest, message) a hit
//   🔁 Every frame                       (harvest, grows back) its wait, then back as it was
//
// What it keeps about a copy: self.vars._prop = { left (hits before it gives), spent, wait (seconds until it grows back),
// look (its emoji before it was spent), next (when a touch counts as a hit again), cool ([{ c, until }] a hazard's
// cooldowns), inside (the shelter's occupants), by (who, while its events run) }.
// It tells the copy 📨 "harvested", "regrown", "hurt someone", "sheltered" and "left shelter".
// ------------------------------------------------------------
import { PARTICLE_CHOICES } from '../particles';
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';

const KINDS = ['harvest', 'push', 'hazard', 'shelter'] as const;
type Kind = (typeof KINDS)[number];
const kindOf = (s: Settings): Kind => (KINDS as readonly string[]).includes(String(s.kind)) ? (String(s.kind) as Kind) : 'harvest';
const HOWS = ['touched', 'tapped', 'message'] as const;
type How = (typeof HOWS)[number];
const howOf = (s: Settings): How => (HOWS as readonly string[]).includes(String(s.how)) ? (String(s.how) as How) : 'touched';
const AFTER = ['regrow', 'gone', 'stays'] as const;
type After = (typeof AFTER)[number];
const afterOf = (s: Settings): After => (AFTER as readonly string[]).includes(String(s.after)) ? (String(s.after) as After) : 'regrow';

const hitsOf = (s: Settings) => Math.round(num(s.hits, 3, 1, 1000));
const amountOf = (s: Settings) => num(s.amount, 1, -99999, 99999);
const regrowOf = (s: Settings) => num(s.regrow, 20, 0.1, 36000);
const damageOf = (s: Settings) => num(s.damage, 1, 0, 1000000);
const cooldownOf = (s: Settings) => num(s.cooldown, 1, 0, 600);
const radiusOf = (s: Settings) => num(s.radius, 0, 0, 5000);
const gapOf = (s: Settings) => num(s.gap, 0.4, 0, 10);
const messageOf = (s: Settings) => text(s.message) || 'hit';
const resourceOf = (s: Settings) => text(s.resource);
const sheltVarOf = (s: Settings) => text(s.shelterVar).replace(/[^\w$]/g, '_') || 'sheltered';
const namesIn = (v: Settings[string] | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const BURSTS = PARTICLE_CHOICES.map(([id]) => id);
const burstOf = (s: Settings) => (s.burst === 'none' || BURSTS.includes(String(s.burst)) ? String(s.burst) : 'sparks');
/** Its made thunk (game.beep: no sound file). GAME TUNING, by ear. */
const THUNK = { pitch: 330, length: 0.08 };
const isHarvest = (s: Settings) => kindOf(s) === 'harvest';
const byTouch = (s: Settings) => isHarvest(s) && howOf(s) === 'touched';
/** Does it run its touch check every frame (everything but a harvest that waits for a tap or a message). */
const touchy = (s: Settings) => !isHarvest(s) || byTouch(s);

/** Who it works on, as code: `who`, a list (it may hold a null: nobody controlled). */
function whoCode(s: Settings): string {
  const by = namesIn(s.by);
  return by.length
    ? lines(`// who it works on: any ${flat(by.join(' or '))}`, `const who = game.all(${q(by.join(', '))});`)
    : lines('// who it works on: the one the player controls (a node ticked 🎮 Playable)', 'const who = [game.controlled];');
}
/** "c is near / touching it" as code. */
const nearCode = (s: Settings, c = 'c') => radiusOf(s) > 0 ? `Math.hypot(${c}.cx - self.cx, ${c}.cy - self.cy) <= ${lit(radiusOf(s))}` : `self.touches(${c})`;

/** ✨ What it keeps. */
const createCode = (s: Settings) => lines(
  `// 🪨 Prop (${kindOf(s)}): what it keeps -- hits left, spent?, seconds until it grows back, its look before it was spent,`,
  '// when a touch counts as a hit again, a hazard\'s cooldowns, a shelter\'s occupants, and who (while its events run)',
  `self.vars._prop = { left: ${isHarvest(s) ? lit(hitsOf(s)) : 0}, spent: false, wait: 0, look: self.emoji, next: 0, cool: [], inside: [], by: null };`,
);

/** A hit on a harvest prop by `who` (code: a node or null). `k` is its _prop. */
function hitCode(s: Settings, who: string): string {
  const res = resourceOf(s), n = amountOf(s), after = afterOf(s), spent = text(s.spent), burst = burstOf(s);
  const give = res
    ? (s.to === 'them'
      ? lines(`// 🧍 ${lit(n)} to their own ${flat(res)}`, `if (${who}) ${who}.vars[${q(res)}] = (Number(${who}.vars[${q(res)}]) || 0) + ${lit(n)};`)
      : lines(`// 💰 ${lit(n)} ${flat(res)}: a currency is kept under its most; a game variable is made if there's none`, `game.earn(${q(res)}, ${lit(n)});`))
    : '// 💰 (no currency or variable named: it gives nothing)';
  return lines(
    'k.left -= 1;',
    s.sound === 'none' ? '' : `game.beep(${THUNK.pitch}, ${THUNK.length}); // 🎵 a thunk per hit (made: no sound file)`,
    'if (k.left <= 0) {',
    indent(lines(
      `// 🌳 enough hits: it gives (${lit(hitsOf(s))} of them)`,
      give,
      burst !== 'none' && `game.burst(${q(burst)}, self.cx, self.cy);`,
      'k.by = ' + who + ';',
      "game.send('harvested', self);",
      'k.by = null;',
      after === 'gone' ? lines('// 💨 gone', 'self.destroy();')
        : lines(
          '// spent: nothing touches or taps it now',
          'k.spent = true;',
          spent && lines(`// it shows ${flat(spent)} meanwhile`, 'k.look = self.emoji;', `self.emoji = ${q(spent)};`),
          after === 'regrow' ? lines(`// 🔁 it grows back in ${lit(regrowOf(s))} s`, `k.wait = ${lit(regrowOf(s))};`) : '// 📭 it stays spent',
        ),
    )),
    '}',
  );
}

/** 🌇 The end of every frame: who touches / is near it. */
function touchCode(s: Settings): string {
  const kind = kindOf(s);
  const head = lines(`// 🪨 Prop (${kind}): every frame, last`, 'if (self.vars._prop && self.visible) {', '  const k = self.vars._prop;', indent(whoCode(s)));
  if (kind === 'harvest') {
    return lines(
      head,
      '  if (!k.spent && game.time >= k.next) {',
      '    for (const c of who) {',
      `      if (!c || c === self || !c.alive || !(${nearCode(s)})) continue;`,
      `      // a touch counts as a hit, then ${lit(gapOf(s))} s before the next`,
      `      k.next = game.time + ${lit(gapOf(s))};`,
      indent(hitCode(s, 'c'), '      '),
      '      break;',
      '    }',
      '  }',
      '}',
    );
  }
  if (kind === 'push') {
    const pushable = s.pushable !== false;
    return lines(
      head,
      '  for (const c of who) {',
      '    if (!c || c === self || !c.alive) continue;',
      '    // how far their boxes overlap on each side: it is settled along the shorter way out',
      '    const ox = Math.min(c.x + c.w, self.x + self.w) - Math.max(c.x, self.x);',
      '    const oy = Math.min(c.y + c.h, self.y + self.h) - Math.max(c.y, self.y);',
      '    if (ox <= 0 || oy <= 0) continue;',
      pushable ? '    // 📦 pushable: it is shoved along, out of their way' : '    // 🧱 a blocker: they are put back outside it',
      '    if (ox < oy) {',
      '      const dir = self.cx >= c.cx ? 1 : -1;',
      pushable ? '      self.x += ox * dir;' : '      c.x -= ox * dir;',
      '    } else {',
      '      const dir = self.cy >= c.cy ? 1 : -1;',
      pushable ? '      self.y += oy * dir;' : '      c.y -= oy * dir;',
      '    }',
      '  }',
      '}',
    );
  }
  if (kind === 'hazard') {
    return lines(
      head,
      '  // forget cooldowns that ran out (or whose node is gone)',
      '  k.cool = k.cool.filter((e) => e.c.alive && e.until > game.time);',
      '  for (const c of who) {',
      `    if (!c || c === self || !c.alive || !(${nearCode(s)})) continue;`,
      '    if (k.cool.some((e) => e.c === c)) continue;',
      `    // 🌵 hurts it: 📨 "damage" with this node's own damage variable as the amount (a ❤️ Health node takes it), then ${lit(cooldownOf(s))} s before it can again`,
      `    self.vars.damage = ${lit(damageOf(s))};`,
      `    k.cool.push({ c, until: game.time + ${lit(cooldownOf(s))} });`,
      "    game.send('damage', c);",
      '    k.by = c;',
      "    game.send('hurt someone', self);",
      '    k.by = null;',
      '  }',
      '}',
    );
  }
  const v = sheltVarOf(s);
  return lines(
    head,
    `  // 🏠 inside its ${radiusOf(s) > 0 ? `${lit(radiusOf(s))} px` : 'box'}: ${v} = 1; out again: ${v} = 0`,
    '  const now = [];',
    '  for (const c of who) if (c && c !== self && c.alive && ' + nearCode(s) + ') now.push(c);',
    '  for (const c of now) {',
    `    c.vars[${q(v)}] = 1;`,
    '    if (!k.inside.includes(c)) {',
    '      k.by = c;',
    "      game.send('sheltered', self);",
    '      k.by = null;',
    '    }',
    '  }',
    '  for (const c of k.inside) {',
    '    if (now.includes(c)) continue;',
    `    if (c.alive) c.vars[${q(v)}] = 0;`,
    '    k.by = c;',
    "    game.send('left shelter', self);",
    '    k.by = null;',
    '  }',
    '  k.inside = now;',
    '}',
  );
}

/** A hit by a tap or a message. */
const hitEventCode = (s: Settings, what: string, who: string) => lines(
  `// 🪨 Prop (harvest): ${what}`,
  'if (self.vars._prop && !self.vars._prop.spent) {',
  '  const k = self.vars._prop;',
  indent(hitCode(s, who)),
  '}',
);

/** 🔁 Every frame (grows back): its wait, then back as it was. */
const regrowCode = lines(
  '// 🪨 Prop: spent, it waits -- then it is back as it was, ready to give again (📨 "regrown")',
  'if (self.vars._prop && self.vars._prop.spent && self.vars._prop.wait > 0) {',
  '  const k = self.vars._prop;',
  '  k.wait -= game.dt;',
  '  if (k.wait <= 0) {',
  '    k.wait = 0;',
  '    k.spent = false;',
  '    self.emoji = k.look;',
  "    game.send('regrown', self);",
  '  }',
  '}',
);

/** The "hits" count is put back when it is regrown: done where it is spent, so `left` resets with it. */
function resetLeft(s: Settings): string {
  return lines('  k.left = ' + lit(hitsOf(s)) + ';');
}

export const prop: BehaviourDef = {
  id: 'prop',
  icon: '🪨',
  name: 'World prop',
  group: '🎒 Items',
  what: 'A tree, a rock, a crate, a trap or a burrow: gives a resource after some hits, blocks or is pushed, hurts, or shelters.',
  words: 'prop world object tree rock bush ore harvest chop mine gather resource wood stone hits regrow respawn crate box push pushable blocker block wall hazard spike trap lava damage hurt shelter burrow hide hiding safe nest cover sheltered',
  help: [
    '🌳 Harvest: it gives an amount of a 💰 currency or game variable (or one of the toucher’s own) after some hits — hits are touches, taps or 📨 messages. Then it grows back after some seconds, or it’s gone, or it stays spent (with another emoji).',
    '📦 Push: a blocker. Who it names can’t walk into it; tick pushable and they shove it along instead.',
    '🌵 Hazard: whoever touches it gets 📨 “damage” (its damage is this node’s own `damage` variable): a ❤️ Health node takes it. Then it waits for its cooldown before it can hurt that one again.',
    '🏠 Shelter: whoever is inside its radius (or its box) gets a variable — sheltered = 1 — and 0 again when they leave. Read it from 🍖 Survival, a Health node, your own events.',
    'It works on the nodes you name, or (blank) the one the player controls (🎮 Playable). It tells this copy 📨 harvested, regrown, hurt someone, sheltered and left shelter (who: self.vars._prop.by): add those events with one tap.',
  ],
  settings: [
    {
      key: 'kind', label: 'Kind', kind: 'choice', default: 'harvest',
      options: [['harvest', '🌳 harvest: gives a resource'], ['push', '📦 push: a blocker you can shove'], ['hazard', '🌵 hazard: hurts on touch'], ['shelter', '🏠 shelter: safe inside']],
    },
    { key: 'by', label: 'Works on', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'how', label: 'A hit is', kind: 'choice', default: 'touched', shown: isHarvest, options: [['touched', '🤝 a touch'], ['tapped', '👆 a tap'], ['message', '📨 a message']] },
    { key: 'message', label: 'Message', kind: 'text', default: 'hit', shown: (s) => isHarvest(s) && howOf(s) === 'message', hint: 'Sent with 📨 Send message (who sent it gets the resource, if it goes to them).' },
    { key: 'hits', label: 'Hits to harvest', kind: 'number', default: 3, min: 1, max: 1000, shown: isHarvest },
    { key: 'gap', label: 'Between touch hits (seconds)', kind: 'number', default: 0.4, min: 0, max: 10, shown: byTouch, hint: 'Staying on it hits again after this long.' },
    { key: 'resource', label: 'Resource (currency or variable)', kind: 'text', default: '', blank: 'wood, stone…', shown: isHarvest },
    { key: 'amount', label: 'Amount it gives', kind: 'number', default: 1, min: -99999, max: 99999, shown: isHarvest },
    { key: 'to', label: 'It goes to', kind: 'choice', default: 'game', shown: isHarvest, options: [['game', '🌍 the game (a currency or variable)'], ['them', '🧍 a variable of who hit it']] },
    { key: 'after', label: 'Harvested, it', kind: 'choice', default: 'regrow', shown: isHarvest, options: [['regrow', '🔁 grows back after a while'], ['gone', '💨 is gone'], ['stays', '📭 stays spent']] },
    { key: 'regrow', label: 'Grows back after (seconds)', kind: 'number', default: 20, min: 0.1, max: 36000, shown: (s) => isHarvest(s) && afterOf(s) === 'regrow' },
    { key: 'spent', label: 'Spent, it shows (an emoji)', kind: 'text', default: '', blank: 'as it is', shown: (s) => isHarvest(s) && afterOf(s) !== 'gone', hint: '🪵, 🕳… It’s back as it was when it grows back.' },
    { key: 'sound', label: 'Sound', kind: 'choice', default: 'thunk', shown: isHarvest, options: [['thunk', '🎵 a thunk per hit (made)'], ['none', '🔇 none']] },
    { key: 'burst', label: 'Burst when harvested', kind: 'choice', default: 'sparks', shown: isHarvest, options: [...PARTICLE_CHOICES, ['none', '🙈 none']] },
    { key: 'pushable', label: 'They can shove it (not just a wall)', kind: 'bool', default: true, shown: (s) => kindOf(s) === 'push' },
    { key: 'damage', label: 'Damage', kind: 'number', default: 1, min: 0, max: 1000000, shown: (s) => kindOf(s) === 'hazard' },
    { key: 'cooldown', label: 'Cooldown, per one hurt (seconds)', kind: 'number', default: 1, min: 0, max: 600, shown: (s) => kindOf(s) === 'hazard' },
    { key: 'shelterVar', label: 'Variable they get', kind: 'text', default: 'sheltered', blank: 'sheltered', shown: (s) => kindOf(s) === 'shelter', hint: '1 inside, 0 outside (on who is inside).' },
    { key: 'radius', label: 'Radius (px)', kind: 'number', default: 0, min: 0, max: 5000, shown: touchy, hint: '0: touching its box. More: within that far of its middle.' },
  ],
  summary: (s) => {
    const k = kindOf(s);
    if (k === 'harvest') return [`🌳 ${resourceOf(s) ? `${lit(amountOf(s))} ${resourceOf(s)}` : 'no resource'}`, `${lit(hitsOf(s))} ${howOf(s) === 'touched' ? 'touch' : howOf(s) === 'tapped' ? 'tap' : 'message'} hits`, afterOf(s) === 'regrow' ? `back in ${lit(regrowOf(s))} s` : afterOf(s) === 'gone' ? 'then gone' : 'then spent'].join(' · ');
    if (k === 'push') return s.pushable === false ? '🧱 a blocker' : '📦 pushable';
    if (k === 'hazard') return `🌵 ${lit(damageOf(s))} damage every ${lit(cooldownOf(s))} s`;
    return `🏠 ${sheltVarOf(s)} = 1 inside${radiusOf(s) > 0 ? ` (${lit(radiusOf(s))} px)` : ''}`;
  },
  warn: (s, obj) => {
    if (isHarvest(s) && !resourceOf(s)) return 'It gives nothing: name the currency or variable it harvests (wood, stone…).';
    if (kindOf(s) === 'hazard' && damageOf(s) <= 0) return 'It hurts for 0: set its damage above 0.';
    if (touchy(s) && (obj as { gui?: boolean }).gui) return '📌 It stays on the screen: nothing in the room touches it there.';
    return null;
  },
  events: (s) => {
    const kind = kindOf(s);
    const out = [event('create', [code(createCode(s))])];
    if (kind === 'harvest' && howOf(s) === 'tapped') out.push(event('tapSelf', [code(hitEventCode(s, 'tapped, one hit (by the one the player controls)', 'game.controlled'))]));
    else if (kind === 'harvest' && howOf(s) === 'message') out.push(event('message', [code(hitEventCode(s, `📨 "${flat(messageOf(s))}": one hit (by who sent it)`, 'other'))], messageOf(s)));
    else out.push(event('stepEnd', [code(touchCode(s))]));
    if (kind === 'harvest' && afterOf(s) === 'regrow') {
      // (grown back: its hits are put back with it)
      out.push(event('step', [code(regrowCode.replace("    self.emoji = k.look;", `    self.emoji = k.look;\n  ${resetLeft(s).trim()}`))]));
    }
    return out;
  },
  optional: [
    {
      key: 'harvested', icon: '🌳', label: 'When it is harvested', shown: isHarvest,
      help: 'Just after it gives its resource: a message, a sound, a score. Who hit it: self.vars._prop.by.',
      make: () => messageEvent('harvested', '🪨 Prop sends "harvested" to this copy just after it gives its resource.\nWho hit it: self.vars._prop.by. Your blocks go under this line.'),
    },
    {
      key: 'regrown', icon: '🔁', label: 'When it grows back', shown: (s) => isHarvest(s) && afterOf(s) === 'regrow',
      help: 'Its wait is over: it’s back as it was, ready to give again.',
      make: () => messageEvent('regrown', '🪨 Prop sends "regrown" to this copy when its wait is over.\nYour blocks go under this line.'),
    },
    {
      key: 'hurt', icon: '🌵', label: 'When it hurts someone', shown: (s) => kindOf(s) === 'hazard',
      help: 'Just after it sends 📨 damage: a sound, a splash. Who: self.vars._prop.by.',
      make: () => messageEvent('hurt someone', '🪨 Prop sends "hurt someone" to this copy when it hurts one.\nWho: self.vars._prop.by. Your blocks go under this line.'),
    },
    {
      key: 'sheltered', icon: '🏠', label: 'When someone shelters', shown: (s) => kindOf(s) === 'shelter',
      help: 'Someone came inside. Who: self.vars._prop.by.',
      make: () => messageEvent('sheltered', '🪨 Prop sends "sheltered" to this copy when someone comes inside.\nWho: self.vars._prop.by. Your blocks go under this line.'),
    },
    {
      key: 'left', icon: '🚪', label: 'When someone leaves shelter', shown: (s) => kindOf(s) === 'shelter',
      help: 'Someone went out. Who: self.vars._prop.by.',
      make: () => messageEvent('left shelter', '🪨 Prop sends "left shelter" to this copy when someone leaves.\nWho: self.vars._prop.by. Your blocks go under this line.'),
    },
  ],
};
