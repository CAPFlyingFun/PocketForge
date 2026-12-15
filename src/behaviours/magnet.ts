// behaviours/magnet.ts
// ------------------------------------------------------------
// 🧲 MAGNET: pulls nearby nodes toward this one (usually the hero), or pushes them away. Every frame, each node that
// has the tag (default "coin") and is within the radius moves toward this node, faster the closer it gets (from "Pull"
// px a frame at the edge up to "Strongest pull" at the centre). While pulled it loses its own motion (hspeed and
// vspeed are set to 0). Close enough ("Collect within") it is COLLECTED: this node counts it (self.vars.magnetCount),
// tells itself 📨 "magnet collected", tells the node 📨 "collected", and (if ticked) destroys it.
// Mode "push" repels instead: nodes inside the radius are shoved away, never collected.
//
// The events it makes (Custom code):
//   ✨ When created       its count (self.vars.magnetCount) and whether it is on (self.vars._magnet)
//   🔁 Every frame        who is pulled / pushed, the collecting
//   📨 On / off words     (settings) switch it on and off, like a pressure plate's words
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const tagOf = (s: Settings) => text(s.tag) || 'coin';
const onlyOf = (s: Settings) => text(s.only).split(',').map((n) => n.trim()).filter(Boolean);
const radiusOf = (s: Settings) => num(s.radius, 90, 1, 5000);
const pullOf = (s: Settings) => num(s.pull, 3, 0, 200);
const maxPullOf = (s: Settings) => Math.max(pullOf(s), num(s.maxPull, 8, 0, 200));
const collectOf = (s: Settings) => num(s.collect, 10, 0, 500);
const pushOf = (s: Settings) => s.mode === 'push';
const onWord = (s: Settings) => text(s.onMessage);
const offWord = (s: Settings) => text(s.offMessage);

function stepCode(s: Settings): string {
  const only = onlyOf(s), push = pushOf(s);
  return lines(
    `// 🧲 Magnet: ${push ? 'pushes away' : 'pulls'} "${tagOf(s).replace(/[\r\n]+/g, ' ')}" within ${lit(radiusOf(s))} px, ${lit(pullOf(s))} to ${lit(maxPullOf(s))} px a frame${push ? '' : `, collects within ${lit(collectOf(s))} px`}`,
    '{',
    '  const k = self.vars._magnet;',
    '  if (k && k.on && self.alive) {',
    `    const R = ${lit(radiusOf(s))}, lo = ${lit(pullOf(s))}, hi = ${lit(maxPullOf(s))}, near = ${lit(collectOf(s))};`,
    `    const only = ${JSON.stringify(only)};`,
    `    for (const o of game.all(${q(tagOf(s))})) {`,
    '      if (o === self || !o.alive) continue;',
    '      if (only.length && !only.includes(o.name)) continue;',
    '      const dx = self.cx - o.cx, dy = self.cy - o.cy, d = Math.hypot(dx, dy);',
    '      if (d > R) continue;',
    '      // 🔧 stronger the closer it is: lo at the edge, hi at the centre',
    '      const sp = lo + (hi - lo) * (1 - d / R);',
    '      o.hspeed = 0; o.vspeed = 0;',
    push
      ? lines(
        '      // 💨 shoved straight away (a node right on top goes to the right)',
        '      if (d < 0.001) { o.x += sp; } else { o.x -= dx / d * sp; o.y -= dy / d * sp; }',
      )
      : lines(
        '      if (d <= near) {',
        '        // ✅ reached: counted and told once (a node left in place is not counted again until it leaves)',
        '        k.got = k.got || [];',
        '        if (k.got.includes(o)) continue;',
        '        k.got.push(o);',
        '        self.vars.magnetCount = (Number(self.vars.magnetCount) || 0) + 1;',
        "        game.send('magnet collected', self);",
        "        game.send('collected', o);",
        bool(s.destroy) ? '        o.destroy();' : '        // (not destroyed: it stays where it is)',
        '        continue;',
        '      }',
        '      if (k.got && k.got.length) k.got = k.got.filter((g) => g.alive && g !== o);',
        '      const m = Math.min(sp, d);',
        '      o.x += dx / d * m; o.y += dy / d * m;',
      ),
    '    }',
    '  }',
    '}',
  );
}

export const magnet: BehaviourDef = {
  id: 'magnet',
  icon: '🧲',
  name: 'Magnet',
  group: '🎒 Items',
  what: 'Pulls tagged nodes (coins…) within a radius toward it, faster as they get closer, and collects them when they arrive. Or pushes them away.',
  words: 'magnet attract pull push repel repulse coin coins collect pickup items radius tag draw toward suck vacuum',
  help: [
    'Every node with the tag (a name works too) within the radius is pulled toward this node: “Pull” px a frame at the edge, speeding up to “Strongest pull” right beside it. Their own speed is set to 0 while pulled.',
    '“Only” (optional) narrows it to the nodes with these names.',
    'Within “Collect within” px a node is collected: this node’s variable magnetCount goes up by one, this node hears 📨 “magnet collected”, the node hears 📨 “collected”, and it is destroyed if “Destroy when collected” is ticked.',
    'Mode push: nodes inside the radius are shoved away instead, and nothing is collected.',
    'Switch it with two words: it starts on, the “off” word turns it off, the “on” word back on (blank: none).',
  ],
  settings: [
    { key: 'tag', label: 'Pulls nodes tagged', kind: 'object', default: 'coin', blank: 'coin' },
    { key: 'only', label: 'Only these names (optional)', kind: 'object', default: '', blank: '(any with the tag)' },
    { key: 'radius', label: 'Radius (px)', kind: 'number', default: 90, min: 1, max: 5000 },
    { key: 'pull', label: 'Pull (px / frame)', kind: 'number', default: 3, min: 0, max: 200 },
    { key: 'maxPull', label: 'Strongest pull (px / frame)', kind: 'number', default: 8, min: 0, max: 200 },
    { key: 'mode', label: 'Mode', kind: 'choice', default: 'pull', options: [['pull', '🧲 pull toward it'], ['push', '💨 push away']] },
    { key: 'collect', label: 'Collect within (px)', kind: 'number', default: 10, min: 0, max: 500, shown: (s) => !pushOf(s) },
    { key: 'destroy', label: 'Destroy when collected', kind: 'bool', default: false, shown: (s) => !pushOf(s) },
    { key: 'onMessage', label: 'Message that turns it on', kind: 'text', default: 'magnet on', blank: 'none' },
    { key: 'offMessage', label: 'Message that turns it off', kind: 'text', default: 'magnet off', blank: 'none' },
  ],
  summary: (s) => [
    `🧲 ${pushOf(s) ? 'pushes' : 'pulls'} ${tagOf(s)}`,
    `${lit(radiusOf(s))} px`,
    !pushOf(s) && bool(s.destroy) && 'destroys',
  ].filter(Boolean).join(' · '),
  warn: (s) => (maxPullOf(s) <= 0 ? 'Its pull is 0: nothing will move.' : onWord(s) && onWord(s) === offWord(s) ? 'The on and off words are the same: the off word wins.' : null),
  events: (s) => {
    const out = [
      event('create', [code(lines(
        '// 🧲 Magnet: on or off, and how many it has collected',
        'self.vars._magnet = { on: true };',
        'if (self.vars.magnetCount === undefined) self.vars.magnetCount = 0;',
      ))]),
      event('step', [code(stepCode(s))]),
    ];
    if (onWord(s)) out.push(event('message', [code('// 🧲 turned on\nif (self.vars._magnet) self.vars._magnet.on = true;')], onWord(s)));
    if (offWord(s)) out.push(event('message', [code('// 🧲 turned off\nif (self.vars._magnet) self.vars._magnet.on = false;')], offWord(s)));
    return out;
  },
  optional: [
    { key: 'collected', icon: '🧲', label: 'When it collects one', help: 'A node reached it.', make: () => messageEvent('magnet collected', '🧲 Magnet sends "magnet collected" to this copy for each node it collects (self.vars.magnetCount counts them). Your blocks go under this line.') },
  ],
};
