// behaviours/joint.ts
// ------------------------------------------------------------
// 🪢 HANGS BY A JOINT: it hangs from another node's 📍 point (or its pivot) by a 🪢 rope, a 📌 pin or a 🌀 spring -- a
// wrecking ball on a crane, a lantern on its chain, a trailer behind a truck, a balloon on its string, a bobblehead on
// a dashboard. No physics engine: the very joints of the 🪢 Join block (pointBlocks.ts joinTo, points.ts joinOn and
// stepJoint), set up without a block.
//
// Set it by its settings here, or by eye in the 🪢 Joint editor (editor/jointEditor.ts: drawn, with ▶ Try it).
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created           what it keeps (self.vars._joint); joined "as it's made": the nearest one now (a copy made
//                             while playing hangs from what there is)
//   🚪 When a room starts     joined "as it's made": the nearest one again, now every copy of the room is placed (one
//                             placed after it in the room counts too)
//   📨 a message              joined "on a message": joined then (the nearest one); "let go on a message": let go
//   🔁 Every frame            joined "as it's made" with none there yet: joined as soon as there is one; and 📨 "let go"
//                             told once its joint is gone (let go, or what it hung from is gone)
//   🖌 Draw, under everything  its rope, chain or string: a line from the point to it, while it hangs
//
// Its WEIGHT (gravity) is set as it's joined: a wrecking ball hangs down and swings; less than 0 floats up (a balloon);
// blank leaves its own (a trailer, a bobblehead: none). Let go, it keeps it: it falls.
//
// What it keeps about a copy: self.vars._joint = { on (hanging now, as far as it knows), wait (to be joined as soon as
// there's one to hang from) }. It tells the copy 📨 "joined" and "let go".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

/** How it hangs: a rope (never further than its length), a pin (always at its length) or a spring (pulled back to its place). */
export const JOINT_KINDS = ['rope', 'pin', 'spring'] as const;
export type JointKind = (typeof JOINT_KINDS)[number];
/** Its turn: its own, hanging (its art pointing away from the point), towed (pointing at it), or with what it hangs from. */
export const JOINT_TURNS = ['own', 'away', 'toward', 'with'] as const;
export type JointTurn = (typeof JOINT_TURNS)[number];
export const KIND_ICON: Record<JointKind, string> = { rope: '🪢', pin: '📌', spring: '🌀' };

/** A joint's settings, read as the game uses them (what jointTry.ts tries, and the events below write). */
export interface JointSetup {
  to: string;
  point: string;
  kind: JointKind;
  /** px (null: how far it is as it's joined). */
  length: number | null;
  turn: JointTurn;
  friction: number;
  stiffness: number;
  damping: number;
  /** Its gravity as it's joined (null: its own, left as it is). */
  gravity: number | null;
  dies: boolean;
  when: 'made' | 'message';
  message: string;
  letGo: string;
  /** Drawn in the game: a line from the point to it (its rope, chain or string), or nothing (its art shows it). */
  show: 'line' | 'none';
  lineColour: string;
  lineWidth: number;
}
/** The biggest length and weight it takes. GAME TUNING: a joint longer than 5000 px is off any screen. */
export const JOINT_LIMITS = { length: 5000, gravity: 5 };

export function jointSetup(s: Settings): JointSetup {
  const kind = (JOINT_KINDS as readonly string[]).includes(String(s.kind)) ? (String(s.kind) as JointKind) : 'rope';
  const turn = (JOINT_TURNS as readonly string[]).includes(String(s.turn)) ? (String(s.turn) as JointTurn) : 'own';
  return {
    to: text(s.to),
    point: text(s.point),
    kind,
    length: blank(s.length) ? null : num(s.length, 0, 0, JOINT_LIMITS.length),
    turn,
    friction: num(s.friction, 0, 0, 1),
    stiffness: num(s.stiffness, 0.1, 0, 1),
    damping: num(s.damping, 0.1, 0, 1),
    gravity: blank(s.gravity) ? null : num(s.gravity, 0, -JOINT_LIMITS.gravity, JOINT_LIMITS.gravity),
    dies: bool(s.dies),
    when: s.when === 'message' ? 'message' : 'made',
    message: text(s.message) || 'join',
    letGo: text(s.letGo),
    show: s.show === 'none' ? 'none' : 'line',
    lineColour: /^#[0-9a-f]{3,8}$/i.test(text(s.lineColour)) ? text(s.lineColour) : LINE.colour,
    lineWidth: num(s.lineWidth, LINE.width, 0.5, 40),
  };
}
/** Its line as it starts: a light grey rope, 3 px. GAME TUNING (by eye on the room's green and the editor's dark). */
export const LINE = { colour: '#d9dde5', width: 3 };
/** A drawn rope's straight pieces (its sag a curve of them). */
export const ROPE_PIECES = 8;
/**
 * The line drawn for a joint, as the game draws it (the events below write the same sums): from the point `a` to its
 * pivot `b`, a rope with slack sagging by half of what it has spare (`length` its length), in ROPE_PIECES pieces.
 */
export function ropeLine(a: { x: number; y: number }, b: { x: number; y: number }, length: number, kind: JointKind): { x: number; y: number }[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const sag = kind === 'rope' && d < length ? Math.sqrt(length * length - d * d) / 2 : 0;
  const out = [{ x: a.x, y: a.y }];
  for (let i = 1; i <= ROPE_PIECES; i++) {
    const t = i / ROPE_PIECES;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + sag * 4 * t * (1 - t) });
  }
  return out;
}

/** Where it hangs from, in words ("Crane’s Hook", "Crane’s pivot"). */
export const fromWords = (j: JointSetup) => (j.to ? `${j.to}’s ${j.point || 'pivot'}` : '(nothing yet)');
/** Its weight, in words. */
export const weightWords = (g: number | null) => (g === null ? '' : g > 0 ? `⬇ ${lit(g)}` : g < 0 ? `⬆ ${lit(-g)}` : 'no weight');
const TURN_WORDS: Record<JointTurn, string> = { own: '', away: 'hangs from it', toward: 'towed', with: 'turns with it' };

/** The 🪢 Join block's code (pointBlocks.ts joinTo), as it's set: what it hangs from is returned (null: none there). */
export function joinCall(j: JointSetup): string {
  return `self.joinTo(${q(j.to)}, { kind: ${q(j.kind)}, point: ${q(j.point)}${j.length !== null ? `, length: ${lit(j.length)}` : ''}, turn: ${q(j.turn === 'own' ? '' : j.turn)}, friction: ${lit(j.friction)}, stiffness: ${lit(j.stiffness)}, damping: ${lit(j.damping)}, dies: ${j.dies} })`;
}

/** Joined now (the nearest one): its weight set, 📨 "joined" told the first time. `why` says when, in a comment. */
function joinCode(j: JointSetup, why: string): string {
  const how = j.kind === 'spring' ? 'by a spring (pulled back to where it is now)'
    : `by a ${j.kind}${j.length === null ? ' (as long as it is from it now)' : `, ${lit(j.length)} px long`}`;
  return lines(
    `// 🪢 ${flat(why)}: it hangs from the nearest ${flat(fromWords(j))} ${how}`,
    '{',
    '  const k = self.vars._joint || (self.vars._joint = { on: false, wait: false });',
    '  const was = k.on;',
    `  if (${joinCall(j)}) {`,
    '    k.on = true;',
    '    k.wait = false;',
    j.gravity !== null && `    // ${j.gravity > 0 ? '⬇ its weight: it hangs down (and swings)' : j.gravity < 0 ? '⬆ its weight: less than nothing, it floats up (a balloon)' : 'no weight: nothing pulls it down'}`,
    j.gravity !== null && `    self.gravity = ${lit(j.gravity)};`,
    '    // 📨 "joined": your event, if it has one (what it hangs from: self.joinedTo)',
    "    if (!was) game.send('joined', self);",
    '  }',
    '}',
  );
}

const CREATE = (j: JointSetup) => lines(
  '// 🪢 what it keeps: hanging now (on); to be joined as soon as there is one to hang from (wait)',
  `self.vars._joint = { on: false, wait: ${j.when === 'made'} };`,
  j.when === 'made' && joinCode(j, 'as it’s made (a copy made while playing: what there is now)'),
);

/** Joined as it's made and none there yet: as soon as there is one. Then "let go", told once. */
const STEP = (j: JointSetup) => lines(
  j.when === 'made' && lines(
    '// 🪢 none to hang from as it was made: joined as soon as there is one',
    '{',
    '  const k = self.vars._joint;',
    '  if (k && k.wait && !self.joint) {',
    `    if (${joinCall(j)}) {`,
    '      k.on = true;',
    '      k.wait = false;',
    j.gravity !== null && `      self.gravity = ${lit(j.gravity)};`,
    "      game.send('joined', self);",
    '    }',
    '  }',
    '}',
  ),
  '// 🪂 its joint gone (let go, or what it hung from is gone): 📨 "let go", once -- it keeps the speed it had',
  '{',
  '  const k = self.vars._joint;',
  '  if (k && k.on && !self.joint) {',
  '    k.on = false;',
  "    game.send('let go', self);",
  '  }',
  '}',
);

export const joint: BehaviourDef = {
  id: 'joint',
  icon: '🪢',
  name: 'Hangs by a joint',
  group: '🏃 Moving',
  what: 'It hangs from another node’s point by a rope, a pin or a spring — a wrecking ball, a lantern, a trailer, a balloon, a bobblehead.',
  words: 'joint joints rope chain string pin hinge pendulum swing spring wobble bobblehead antenna tow towed trailer hang hanging wrecking ball crane hook lantern balloon tether leash attach join',
  help: [
    'It hangs from the nearest copy of another node, at one of its 📍 points (a crane’s Hook, a truck’s Hitch) or its pivot: by a 🪢 ROPE (never further than its length: slack inside it), a 📌 PIN (always at its length, swinging round the point) or a 🌀 SPRING (pulled back to where it was as it was joined, settling there).',
    'Its WEIGHT is its gravity while it hangs: a wrecking ball hangs down and swings, less than 0 floats up (a balloon on its string). Leave it blank for a trailer or a bobblehead: nothing pulls them down.',
    'Its TURN: its own, hanging from the point (its art pointing away from it), towed (pointing at it: a trailer), or turning with what it hangs from (a bobblehead, an antenna).',
    'It’s joined as it’s made — to one placed after it in the room as well — or when it gets a message (a crane grabbing a crate). A message can let it go: it keeps the speed it had, and falls. What it hangs from destroyed: it’s let go, or destroyed with it.',
    'Set it up by eye in 🪢 Joint (its Node tab, or 🔗 on the room’s toolbar): drawn, with ▶ Try it — drag what it hangs from and see it swing, by the very sums the game uses.',
    'It sends this copy 📨 joined and let go: add those events with one tap. The 🪢 Join block (Objects) and self.joinTo(…) in code join the same way from your own events.',
  ],
  settings: [
    { key: 'to', label: 'Hangs from (its nearest copy)', kind: 'object', default: '', blank: 'pick a node' },
    { key: 'point', label: 'At its point (its name; blank: its pivot)', kind: 'text', default: '', blank: 'its pivot' },
    {
      key: 'kind', label: 'Joined by', kind: 'choice', default: 'rope',
      options: [
        ['rope', '🪢 a rope (never further than its length: slack inside it)'],
        ['pin', '📌 a pin (always at its length: it swings round the point)'],
        ['spring', '🌀 a spring (pulled back to where it is as it’s joined)'],
      ],
    },
    { key: 'length', label: 'Length (px)', kind: 'number', default: '', blank: 'how far it is as it’s joined', min: 0, max: JOINT_LIMITS.length, shown: (s) => jointSetup(s).kind !== 'spring', hint: 'Blank: as far as it is from the point when it’s joined (where you placed it).' },
    { key: 'gravity', label: 'Weight (its gravity while it hangs)', kind: 'number', default: '', blank: 'its own (none)', min: -JOINT_LIMITS.gravity, max: JOINT_LIMITS.gravity, hint: '0.4 hangs and swings (a wrecking ball); -0.2 floats up (a balloon); blank: its own — a trailer or a bobblehead has none.' },
    {
      key: 'turn', label: 'Its turn', kind: 'choice', default: 'own',
      options: [
        ['own', 'its own'],
        ['away', 'hanging from it (its art points away from the point)'],
        ['toward', 'towed (its art points at the point: a trailer)'],
        ['with', 'turning with it (a bobblehead, an antenna)'],
      ],
    },
    { key: 'friction', label: 'Slows by itself (0..1)', kind: 'number', default: 0, min: 0, max: 1, shown: (s) => jointSetup(s).kind !== 'spring', hint: '0 swings on and on; 0.02 a lantern settling; 0.12 a trailer on the ground.' },
    { key: 'stiffness', label: 'Spring: how hard it pulls back (0..1)', kind: 'number', default: 0.1, min: 0, max: 1, shown: (s) => jointSetup(s).kind === 'spring', hint: '0.1 soft and wobbly, 0.5 firm.' },
    { key: 'damping', label: 'Spring: how fast it settles (0..1)', kind: 'number', default: 0.1, min: 0, max: 1, shown: (s) => jointSetup(s).kind === 'spring' },
    { key: 'dies', label: 'Destroyed with what it hangs from (else it’s let go: it falls)', kind: 'bool', default: false },
    { key: 'when', label: 'Joined', kind: 'choice', default: 'made', options: [['made', '✨ as it’s made (and as each room starts)'], ['message', '📨 when it gets a message']] },
    { key: 'message', label: 'Message', kind: 'text', default: 'join', shown: (s) => s.when === 'message', hint: 'Sent with 📨 Send message (a crane grabbing: send “join” to the Crate).' },
    { key: 'letGo', label: 'Let go on the message', kind: 'text', default: '', blank: 'never', hint: 'It keeps the speed it had: a wrecking ball let go flies on, a crate falls.' },
    { key: 'show', label: 'Shown in the game', kind: 'choice', default: 'line', options: [['line', '〰 a line from the point to it (its rope, chain, string)'], ['none', 'nothing (its art shows it: a tow bar)']] },
    { key: 'lineColour', label: 'Its colour', kind: 'color', default: LINE.colour, shown: (s) => s.show !== 'none' },
    { key: 'lineWidth', label: 'Its width (px)', kind: 'number', default: LINE.width, min: 0.5, max: 40, shown: (s) => s.show !== 'none' },
  ],
  summary: (s) => {
    const j = jointSetup(s);
    return [
      `${KIND_ICON[j.kind]} ${j.kind} from ${fromWords(j)}`,
      j.kind !== 'spring' && (j.length === null ? 'as far as it is' : `${lit(j.length)} px`),
      weightWords(j.gravity),
      TURN_WORDS[j.turn],
      j.when === 'message' && `📨 ${j.message}`,
      j.letGo && `let go on 📨 ${j.letGo}`,
      j.dies && 'destroyed with it',
    ].filter(Boolean).join(' · ');
  },
  warn: (s) => {
    const j = jointSetup(s);
    if (!j.to) return 'Pick what it hangs from: until then it hangs from nothing.';
    if (j.when === 'message' && j.letGo && j.letGo === j.message) return `The same message (“${j.letGo}”) joins it and lets it go: use two.`;
    return null;
  },
  events: (s) => {
    const j = jointSetup(s);
    return [
      event('create', [code(CREATE(j))]),
      ...(j.when === 'made' ? [event('roomStart', [code(joinCode(j, 'every copy of the room is placed now (one placed after it counts too)'))])] : []),
      ...(j.when === 'message' ? [event('message', [code(joinCode(j, `📨 “${j.message}”`))], j.message)] : []),
      ...(j.letGo ? [event('message', [code(lines(
        `// 📨 “${flat(j.letGo)}”: it lets go of its joint -- it keeps the speed it had (it falls, or flies on)`,
        'self.unjoin();',
      ))], j.letGo)] : []),
      event('step', [code(STEP(j))]),
      ...(j.show === 'line' ? [event('drawUnder', [code(lines(
        '// 〰 its rope (or chain, or string): a line from the point it hangs from to it, under everything, while it hangs --',
        `// a rope with slack sags (by half of what it has spare, in ${ROPE_PIECES} straight pieces: as the 🪢 Joint editor draws it)`,
        'if (self.joint) {',
        `  const a = self.joinedTo.pointAt(${q(j.point)}), b = self.pointAt('');`,
        '  const d = Math.hypot(b.x - a.x, b.y - a.y), L = self.joint.length;',
        "  const sag = self.joint.kind === 'rope' && d < L ? Math.sqrt(L * L - d * d) / 2 : 0;",
        '  let px = a.x, py = a.y;',
        `  for (let i = 1; i <= ${ROPE_PIECES}; i++) {`,
        `    const t = i / ${ROPE_PIECES}, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t + sag * 4 * t * (1 - t);`,
        `    draw.line(px, py, x, y, ${q(j.lineColour)}, ${lit(j.lineWidth)});`,
        '    px = x;',
        '    py = y;',
        '  }',
        '}',
      ))])] : []),
    ];
  },
  optional: [
    {
      key: 'joined', icon: '🪢', label: 'When it’s joined',
      help: 'Just as it starts hanging: a clank, a sound. What it hangs from: self.joinedTo.',
      make: () => messageEvent('joined', '🪢 Hangs by a joint sends "joined" to this copy just as it starts hanging.\nWhat it hangs from: self.joinedTo. Your blocks go under this line.'),
    },
    {
      key: 'let go', icon: '🪂', label: 'When it’s let go',
      help: 'Its joint is gone: let go by its message, or what it hung from is gone. It keeps the speed it had.',
      make: () => messageEvent('let go', '🪢 Hangs by a joint sends "let go" to this copy once its joint is gone (let go, or what it hung from is gone).\nIt keeps the speed it had. Your blocks go under this line.'),
    },
  ],
};
