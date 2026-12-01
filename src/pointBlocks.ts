// pointBlocks.ts
// ------------------------------------------------------------
// 📍🔗🪢 THE BLOCKS FOR POINTS, RIDING AND JOINTS (points.ts does the work; these blocks are its code).
//
//   📍 Make … at my point     a bullet from the Muzzle, flying the way I face (self.spawnAt)
//   🔗 Ride on … at its point  a turret on its hull's Turret point: turning with it, by its own aim, or following
//                              it; growing with it; drawn just above or below it (self.attachTo with options)
//   🔗 Let go                  get off what I ride on -- or everything riding on me gets off (or is destroyed)
//   Only continue if I'm riding on …
//   📍 Jump onto …'s point     put me (my pivot) on another node's point, once
//   🪢 Join me to … by a rope / pin / spring, and 🪢 Let go of my joint
//
// A turret on a tank hull that drives, aiming at the finger and firing from its muzzle, is these blocks and three
// that were already there: 🛡 Tank drive (the hull), 🎯 Face the finger and ⏳ Only continue if ready (the turret).
// See src/points/turretSample.ts.
// ------------------------------------------------------------
import type { BlockDef } from './blocks';
import type { BlockHelp } from './blockHelp';

// (the same two little helpers blocks.ts uses: what's typed made into safe code)
/** An expression as typed (a phone's curly quotes made straight); its fallback when the box is empty. */
const ex = (v: string | undefined, fallback = '0') => (v === undefined || String(v).trim() === '' ? fallback : String(v).replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'"));
/** Text as a "quoted string". */
const str = (v: string | undefined) => JSON.stringify(v ?? '');
/** A point's name as typed (spaces round it trimmed). */
const pt = (v: string | undefined) => str(String(v ?? '').trim());

export const POINT_BLOCKS: BlockDef[] = [
  {
    id: 'spawnAtPoint', category: 'Objects', label: '📍 Make {object} at my {point}, facing my way, speed {speed}',
    params: [
      { key: 'object', label: 'Node to make (a bullet, a spark, a shell…)', kind: 'object', default: '' },
      { key: 'point', label: 'At my point (its name; blank: my pivot)', kind: 'text', default: '', blank: 'pivot' },
      { key: 'speed', label: 'Speed (px a frame; 0: it stays where it’s made)', kind: 'expr', default: 8 },
      { key: 'turn', label: 'Turned from my way (degrees; + is to my left)', kind: 'expr', default: 0 },
      { key: 'spread', label: 'Spread (± degrees, random)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.spawnAt(${str(a.object)}, ${pt(a.point)}, ${ex(a.speed, '0')}, ${ex(a.turn, '0')}, ${ex(a.spread, '0')});`,
  },
  {
    id: 'attachAtPoint', category: 'Objects', label: '🔗 Ride on the nearest {object} at its {point}, turning {turn}',
    params: [
      { key: 'object', label: 'On (its nearest copy)', kind: 'object', default: '' },
      { key: 'point', label: 'At its point (its name; blank: its pivot)', kind: 'text', default: '', blank: 'pivot' },
      { key: 'turn', label: 'Turning', kind: 'choice', default: 'with', options: [
        ['with', 'with it (a hat, a sword in a hand: mirrored with it too)'],
        ['own', 'by my own aim (a turret that aims by itself)'],
        ['follow', 'with it until I’m aimed (back after a while)'],
      ] },
      { key: 'back', label: 'Turning back to it after (seconds since I was last aimed; 0: never)', kind: 'expr', default: 1.5 },
      { key: 'scale', label: 'My size', kind: 'choice', default: 'yes', options: [['yes', 'grows and shrinks with it'], ['no', 'stays my own']] },
      { key: 'draw', label: 'Drawn', kind: 'choice', default: 'above', options: [['above', 'just above it'], ['below', 'just below it'], ['layer', 'by my own layer']] },
      { key: 'dies', label: 'When it’s destroyed', kind: 'choice', default: 'yes', options: [['yes', 'I’m destroyed too'], ['no', 'I stay (let go)']] },
      { key: 'ahead', label: 'Moved ahead of the point (px; minus: behind)', kind: 'expr', default: 0 },
      { key: 'left', label: 'Moved to its left (px; minus: right)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `self.attachTo(${str(a.object)}, { point: ${pt(a.point)}, turn: ${str(a.turn || 'with')}, back: ${ex(a.back, '1.5')}, scale: ${a.scale !== 'no'}, draw: ${str(a.draw || 'above')}, dies: ${a.dies !== 'no'}, ahead: ${ex(a.ahead, '0')}, left: ${ex(a.left, '0')} });`,
  },
  {
    id: 'letGo', category: 'Objects', label: '🔗 Let go: {who}',
    params: [{ key: 'who', label: 'Who lets go', kind: 'choice', default: 'me', options: [
      ['me', 'I get off what I ride on (or hang from)'],
      ['riders', 'everything riding on me gets off'],
      ['destroy', 'everything riding on me is destroyed'],
    ] }],
    toCode: (a) => (a.who === 'riders' ? 'for (const c of self.children) c.detach();'
      : a.who === 'destroy' ? 'for (const c of self.children) c.destroy();'
        : 'self.detach();\nself.unjoin();'),
  },
  {
    id: 'ifRiding', category: 'Logic', label: 'Only continue if I {is} riding on {object}',
    params: [
      { key: 'is', label: 'I', kind: 'choice', default: 'is', options: [['is', 'am'], ['not', 'am not']] },
      { key: 'object', label: 'On (blank: anything)', kind: 'object', default: '', blank: 'anything' },
    ],
    toCode: (a) => `if (${a.is === 'not' ? '' : '!'}self.isRiding(${a.object ? str(a.object) : ''})) return; // stop here`,
  },
  {
    id: 'jumpToPoint', category: 'Move', label: '📍 Jump onto the nearest {object}’s {point}',
    params: [
      { key: 'object', label: 'Whose point (its nearest copy)', kind: 'object', default: '' },
      { key: 'point', label: 'Its point (its name; blank: its pivot)', kind: 'text', default: '', blank: 'pivot' },
    ],
    toCode: (a) => `self.jumpToPoint(${str(a.object)}, ${pt(a.point)});`,
  },
  {
    id: 'joinTo', category: 'Objects', label: '🪢 Join me to the nearest {object} at its {point} by a {kind}',
    params: [
      { key: 'object', label: 'To (its nearest copy)', kind: 'object', default: '' },
      { key: 'point', label: 'At its point (its name; blank: its pivot)', kind: 'text', default: '', blank: 'pivot' },
      { key: 'kind', label: 'Joined by', kind: 'choice', default: 'rope', options: [
        ['rope', 'rope (never further than its length: slack inside it)'],
        ['pin', 'pin (swings round the point, always at its length)'],
        ['spring', 'spring (pulled back to where I am now, settling there)'],
      ] },
      { key: 'length', label: 'Length (px; blank: how far I am now)', kind: 'expr', default: '' },
      { key: 'turn', label: 'Turning', kind: 'choice', default: 'no', options: [
        ['no', 'my own'],
        ['away', 'hanging from it (my art points away from the point)'],
        ['toward', 'towed (my art points at the point: a trailer)'],
        ['with', 'with it (a spring: a bobblehead, an antenna)'],
      ] },
      { key: 'friction', label: 'Rope or pin: slows by itself (0 keeps swinging; 0.1 a trailer on the ground)', kind: 'expr', default: 0 },
      { key: 'stiffness', label: 'Spring: how hard it pulls back (0..1: 0.1 soft, 0.5 firm)', kind: 'expr', default: 0.1 },
      { key: 'damping', label: 'Spring: how fast it settles (0..1)', kind: 'expr', default: 0.1 },
      { key: 'dies', label: 'When it’s destroyed', kind: 'choice', default: 'no', options: [['no', 'I’m let go (I fall)'], ['yes', 'I’m destroyed too']] },
    ],
    toCode: (a) => {
      const len = ex(a.length, '').trim();
      const turn = a.turn === 'away' || a.turn === 'toward' || a.turn === 'with' ? a.turn : '';
      return `self.joinTo(${str(a.object)}, { kind: ${str(a.kind || 'rope')}, point: ${pt(a.point)}${len ? `, length: ${len}` : ''}, turn: ${str(turn)}, friction: ${ex(a.friction, '0')}, stiffness: ${ex(a.stiffness, '0.1')}, damping: ${ex(a.damping, '0.1')}, dies: ${a.dies === 'yes'} });`;
    },
  },
  { id: 'unjoin', category: 'Objects', label: '🪢 Let go of my joint', params: [], toCode: () => 'self.unjoin();' },
];

/**
 * Whose points a block's `point` box names (for the editor's list of them): 'self' -- the node the block is in --
 * or 'object', the node in the block's own `object` box.
 */
export const POINT_OWNER: Record<string, 'self' | 'object'> = {
  spawnAtPoint: 'self',
  attachAtPoint: 'object',
  jumpToPoint: 'object',
  joinTo: 'object',
};

/** ℹ️ Their pages (blockHelp.ts). */
export const POINT_BLOCK_HELP: Record<string, BlockHelp> = {
  spawnAtPoint: {
    help: 'Makes a copy of a node at one of my 📍 points (a bullet at my Muzzle), facing the way my picture points, moving at a speed.',
    more: 'Give the node its points in 📍 Pivot & points (its Node tab): a Muzzle at the end of the barrel. The copy is made with ITS pivot on the point, so a bullet whose pivot is at its back starts at the barrel and points out of it. It faces where my art points as it’s drawn (turned and mirrored), plus "Turned" (90: out of my left side, a broadside); Spread adds a random ± angle. Speed 0 makes it stand there: a spark, a footprint. Give a shot "When it leaves the screen → Destroy this". Code: self.spawnAt(\'Bullet\', \'Muzzle\', 10).',
    see: ['attachAtPoint', 'shootForward', 'ifReady'],
  },
  attachAtPoint: {
    help: 'Rides on another node at one of its 📍 points (a turret on its hull’s Turret point): kept there as it moves, turns, mirrors and grows.',
    more: 'My PIVOT sits on its point: set both in 📍 Pivot & points (a turret’s pivot at its ring, so it turns round the ring). Turning WITH IT: a hat, a sword in a hand (mirrored with it too). BY MY OWN AIM: a turret that aims by itself while the hull drives (put 🎯 Face the finger in its Every frame). WITH IT UNTIL I’M AIMED: it turns back to the hull’s front the seconds you set after it was last aimed. 🔐 Lock my turn works on it too. Drawn just above or below it whatever its layer (or by its own layer). Code: self.attachTo(Hull, { point: \'Turret\', turn: false }); self.parentNode is what it rides on, self.children what rides on me.',
    see: ['spawnAtPoint', 'letGo', 'lockTurn', 'ifRiding'],
  },
  letGo: {
    help: 'Lets go: I get off what I ride on (or the joint I hang by), or everything riding on me gets off — or is destroyed.',
    more: 'What gets off stays where it is, turned as it was: a crate dropped off a truck. Code: self.detach(), self.unjoin(), for (const c of self.children) c.detach().',
    see: ['attachAtPoint', 'joinTo'],
  },
  ifRiding: {
    help: 'Continues only when I’m riding on something (that node, or anything) — or, with "am not", when I’m not.',
    more: 'A turret that only fires while it’s on a hull; a rider that climbs back on. Code: self.isRiding(\'Hull\'), self.parentNode.',
    see: ['attachAtPoint'],
  },
  jumpToPoint: {
    help: 'Puts me (my pivot) on another node’s 📍 point, once: a hat put on a head, a player at a door’s Spawn point.',
    more: 'Once, not every frame: for "kept there", use 🔗 Ride on … at its point. Code: self.jumpToPoint(Door, \'Spawn\'), or by hand: const p = Door.pointAt(\'Spawn\').',
    see: ['attachAtPoint'],
  },
  joinTo: {
    help: 'Joins me to another node’s 📍 point by a rope (never further than its length), a pin (swings round it at its length) or a spring (pulled back to my place).',
    more: 'Not riding: I keep my own speed and are only pulled. A wrecking ball: a pin or a rope from the crane’s Hook, with Set gravity on the ball. A trailer: a rope from the truck’s Hitch, towed, a little friction. A bobblehead: a spring, turning with it. Blank length: as far as I am now. What I hang from destroyed: I’m let go and fall (or destroyed too). One joint at a time (joining again changes it); riding on something lets go of it. Code: self.joinTo(Crane, { kind: \'rope\', point: \'Hook\', length: 120 }); self.joint.',
    see: ['unjoin', 'attachAtPoint'],
  },
  unjoin: { help: 'Lets go of my joint (a rope, a pin or a spring): I keep the speed I had.', see: ['joinTo'] },
};
