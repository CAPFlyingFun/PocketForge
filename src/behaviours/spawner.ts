// behaviours/spawner.ts
// ------------------------------------------------------------
// 🏭 SPAWNER: it makes copies of a node again and again -- every so many seconds (a range: a new random wait each
// time), where you say: along an edge of the screen at a random place (rocks falling from the top, enemies coming in
// from the right), round itself, at itself, or anywhere in the room. It can wait before it starts, stop after so many,
// never keep more than so many at once, and come faster each time. Put it on a hidden controller node (👻 Look:
// None) or on the player.
// (Found playtesting from a blank project: "every second, a rock at a random x at the top" took an Every … seconds
// event, a Create block and two edited values; and Say it dropped "at a random x at the top".)
//
// The event it makes:
//   🔁 Every frame      its own clock (game.dt), and when it rings: the copy made and put where it goes
// What it keeps about a copy of the spawner: self.vars._spawn (its clock, how many it has made, its wait now).
// "The screen" is the camera's view: in a room bigger than the screen, along the edge of what's seen.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, num, q, text } from './make';

const WHERE: Record<string, string> = {
  top: '⬆ along the top of the screen', bottom: '⬇ along the bottom', left: '⬅ along the left side', right: '➡ along the right side',
  edges: '🔲 along any edge', here: '📍 at itself', around: '⭕ round itself', anywhere: '🎲 anywhere in the room',
};
const whatOf = (s: Settings) => text(s.what);
const whereOf = (s: Settings) => (WHERE[text(s.where)] ? text(s.where) : 'top');
/** Its wait: a number of seconds, or a range ("1-3", "1 to 3"): [least, most], each at least a twentieth. */
function waitOf(s: Settings): [number, number] {
  const m = text(s.every).match(/^\s*([\d.]+)\s*(?:(?:-|–|to|\.\.)\s*([\d.]+))?\s*$/i);
  const a = Math.max(0.05, Number(m?.[1] ?? 1) || 1), b = Math.max(0.05, Number(m?.[2] ?? m?.[1] ?? 1) || a);
  return [Math.min(a, b), Math.max(a, b)];
}
const firstOf = (s: Settings) => num(s.first, 0, 0, 600);
const mostOf = (s: Settings) => Math.round(num(s.most, 0, 0, 1000));
const totalOf = (s: Settings) => Math.round(num(s.total, 0, 0, 100000));
const fasterOf = (s: Settings) => num(s.faster, 0, 0, 50);
const quickestOf = (s: Settings) => num(s.quickest, 0.3, 0.05, 60);
const radiusOf = (s: Settings) => num(s.radius, 120, 0, 5000);
const whileOf = (s: Settings) => text(s.when).replace(/;+\s*$/, '').trim();

/** Where the copy goes, in code (o: the copy just made; v: the screen's rectangle). */
function placeCode(where: string, radius: number): string {
  const side = (w: string) => ({
    top: 'o.x = v.x + Math.random() * Math.max(0, v.w - o.w);\no.y = v.y - o.h;',
    bottom: 'o.x = v.x + Math.random() * Math.max(0, v.w - o.w);\no.y = v.y + v.h;',
    left: 'o.x = v.x - o.w;\no.y = v.y + Math.random() * Math.max(0, v.h - o.h);',
    right: 'o.x = v.x + v.w;\no.y = v.y + Math.random() * Math.max(0, v.h - o.h);',
  } as Record<string, string>)[w];
  switch (where) {
    case 'top': case 'bottom': case 'left': case 'right':
      return lines('// just outside that edge, at a random place along it: it comes in (a 🚀 Moves by itself that goes that way)', side(where));
    case 'edges':
      return lines('// just outside one edge (picked at random), at a random place along it',
        `const e = ['top', 'bottom', 'left', 'right'][Math.floor(Math.random() * 4)];`,
        `if (e === 'top') { ${side('top').replace(/\n/g, ' ')} }`,
        `else if (e === 'bottom') { ${side('bottom').replace(/\n/g, ' ')} }`,
        `else if (e === 'left') { ${side('left').replace(/\n/g, ' ')} }`,
        `else { ${side('right').replace(/\n/g, ' ')} }`);
    case 'here': return lines('// its middle on the spawner’s middle', 'o.x = self.x + (self.w - o.w) / 2;', 'o.y = self.y + (self.h - o.h) / 2;');
    case 'around': return lines(`// somewhere within ${lit(radius)} px of the spawner’s middle`,
      'const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * ' + lit(radius) + ';',
      'o.x = self.x + self.w / 2 + Math.cos(a) * d - o.w / 2;', 'o.y = self.y + self.h / 2 + Math.sin(a) * d - o.h / 2;');
    default: return lines('// anywhere in the room', 'o.x = Math.random() * Math.max(0, game.width - o.w);', 'o.y = Math.random() * Math.max(0, game.height - o.h);');
  }
}

function stepCode(s: Settings): string {
  const what = whatOf(s), [lo, hi] = waitOf(s), first = firstOf(s), most = mostOf(s), total = totalOf(s);
  const faster = fasterOf(s), quickest = quickestOf(s), when = whileOf(s), where = whereOf(s);
  const wait = lo === hi ? `${lit(lo)}` : `${lit(lo)} + Math.random() * ${lit(hi - lo)}`;
  const checks = [total && `sp.made < ${total}`, most && `game.all(${q(what)}).length < ${most}`].filter(Boolean).join(' && ');
  return lines(
    `// 🏭 Spawner: a ${what} ${WHERE[where].replace(/^\S+ /, '')}, every ${lo === hi ? `${lit(lo)} s` : `${lit(lo)}–${lit(hi)} s`}${first ? `, starting after ${lit(first)} s` : ''}`,
    `// what it keeps: its clock, how many it has made, and its wait now${faster ? ` (${lit(faster)}% shorter each time, never under ${lit(quickest)} s)` : ''}`,
    `const sp = self.vars._spawn || (self.vars._spawn = { t: ${first ? lit(first) : wait}, made: 0, k: 1 });`,
    when ? `if (${when}) {` : '{',
    indent(lines(
      'sp.t -= game.dt;',
      `if (sp.t <= 0${checks ? ` && ${checks}` : ''}) {`,
      indent(lines(
        `// the screen as it's seen now`,
        'const v = { x: game.camera.x, y: game.camera.y, w: game.camera.width, h: game.camera.height };',
        `const o = game.spawn(${q(what)}, self.x, self.y);`,
        'if (o) {',
        indent(placeCode(where, radiusOf(s))),
        '}',
        'sp.made++;',
        faster ? `sp.k = Math.max(${lit(quickest)} / ${lit(lo)}, sp.k * ${lit(1 - faster / 100)});` : '',
        `sp.t += (${wait}) * sp.k;`,
        '// (a long stall, a paused game: never a burst of them at once)',
        'if (sp.t < 0) sp.t = 0;',
      )),
      '}',
    )),
    '}',
  );
}

export const spawner: BehaviourDef = {
  id: 'spawner',
  icon: '🏭',
  name: 'Spawner',
  group: '🏃 Moving',
  what: 'Makes copies of a node every so many seconds — along an edge of the screen at a random place, round itself or anywhere — waiting first, stopping after so many, or coming faster.',
  words: 'spawn spawner spawning spawns make makes create creates generator generate emitter emit wave waves rain falling drop drops every seconds random edge top asteroids enemies coins dodge shooter endless',
  help: [
    'Every so many seconds it makes a copy of the node you pick. Give a range (1-3) for a new random wait each time.',
    'Where: just outside an edge of the screen at a random place along it (rocks from the top, enemies from the right), at itself, round itself, or anywhere in the room. Give the node 🚀 Moves by itself going the right way and it comes in.',
    'It can wait before the first one, stop after so many, keep no more than so many at once, and come a little faster each time (never quicker than you say) — a dodger that gets harder.',
    'Put it on a node that’s in the room: a hidden controller (👻 Look: None), the player, a cannon. “Only while” is a check (score < 20, !game.vars.paused).',
  ],
  settings: [
    { key: 'what', label: 'Makes', kind: 'object', default: '', blank: '(pick a node)' },
    { key: 'every', label: 'Every (seconds; 1-3 for a random wait)', kind: 'text', default: '1' },
    { key: 'where', label: 'Where', kind: 'choice', default: 'top', options: Object.entries(WHERE) },
    { key: 'radius', label: 'Round itself, within (px)', kind: 'number', default: 120, min: 0, max: 5000, shown: (s) => whereOf(s) === 'around' },
    { key: 'first', label: 'Waits before the first (s)', kind: 'number', default: 0, min: 0, max: 600 },
    { key: 'faster', label: 'Comes faster each time by (%)', kind: 'number', default: 0, min: 0, max: 50, hint: '5: each wait 5% shorter than the one before — it gets harder. 0: always the same.' },
    { key: 'quickest', label: '…but never quicker than (s)', kind: 'number', default: 0.3, min: 0.05, max: 60, shown: (s) => fasterOf(s) > 0 },
    { key: 'most', label: 'No more than this many at once', kind: 'number', default: 0, min: 0, max: 1000, hint: '0: no limit.' },
    { key: 'total', label: 'Stops after making', kind: 'number', default: 0, min: 0, max: 100000, hint: '0: it never stops.' },
    { key: 'when', label: 'Only while', kind: 'expr', default: '', blank: 'always', hint: 'A check, e.g. score < 20. Blank: always.' },
  ],
  summary: (s) => {
    const [lo, hi] = waitOf(s);
    return [whatOf(s) || 'nothing yet', `every ${lo === hi ? lit(lo) : `${lit(lo)}–${lit(hi)}`} s`, WHERE[whereOf(s)],
      fasterOf(s) ? `${lit(fasterOf(s))}% faster each time` : '', totalOf(s) ? `${totalOf(s)} in all` : '', mostOf(s) ? `at most ${mostOf(s)} at once` : ''].filter(Boolean).join(' · ');
  },
  warn: (s, obj) => !whatOf(s) ? 'Pick the node it makes (Makes).' : whatOf(s) === obj.name && ['here', 'around'].includes(whereOf(s)) ? 'It makes copies of itself at itself: each new one makes more too. Put it on another node.' : null,
  events: (s) => [event('step', [code(whatOf(s) ? stepCode(s) : '// 🏭 Spawner: it makes nothing yet — pick the node it makes (Makes)')])],
};
