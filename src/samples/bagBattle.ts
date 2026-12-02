// samples/bagBattle.ts
// ------------------------------------------------------------
// ⚔️ A BAG BATTLE ROOM, ready to play, added to any project: ants against
// spiders. Below the lane, a BAG of pieces -- weapons (🌰 🌵 🌶️) and troops
// (🐜 🐞 🪲): a weapon touching a troop sends that troop down the lane with
// the weapon's attack. Two of the same at the same level merge a level up.
// Summon fills the tray, Summon Cell grows the bag, the 🗑 sells. Waves of
// 🕷️ come from the right, the 🦂 boss last; the 🏰 base has three abilities.
//
// Every part is a preset (⚔️ Lane battles & bags) on an ordinary node, so any
// of it can be opened (⇄ Turn into events), changed or taken out:
//   🌊 Wave director on the Battle Manager   🎲 Summon tray + 📊 Totals and card on the Bag
//   ⏳ Bag spawner + ✨ Merge levels on the weapons   ✨ Merge levels on the troops
//   🚶 Lane fighter on the soldiers and the foes      🗑 Trash   🏰 Base
//
// Held upright the lane is above the bag; sideways the bag is on the left and
// the lane on the right -- the Battle Manager lays the room out by the way the
// phone is held (game.upright), and every piece of its UI has a 📱 sideways
// place. The battle's own money is 🍞 crumbs (back to its start each battle);
// winning gives the level's rewards (game.finishLevel), then the results room.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, UiNode } from '../types';
import type { BehaviourUse, Settings } from '../behaviours/types';
import { uid } from '../sample';
import { roomsOf } from '../rooms';

const CELL = 52;
const BAG = { cols: 6, rows: 4, cells: 'LXXXXL/LXXXXL/LXXXXL/LLLLLL' };
const TRAY = { cols: 3, rows: 1 };

const code = (text: string): Action => ({ block: 'code', args: { code: text.replace(/^\n+/, '').replace(/\n*$/, '\n') } });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const use = (id: string, settings: Settings = {}): BehaviourUse => ({ id, settings });
// (Art faces left as 🧭 Auto: each emoji's own way on the device it's played on -- emojiFacing.ts)
const emojiNode = (name: string, emoji: string, size: number, extra: Partial<ObjectDef> = {}, color = '#ffffff'): ObjectDef =>
  ({ id: uid(), name, sprite: { shape: 'emoji', emoji, color, w: size, h: size }, events: [], ...extra });

/** The battle's own UI: each piece's place upright, and its 📱 sideways place. */
function battleUi(): UiNode[] {
  const ui: UiNode[] = [];
  // (a button's label has no outline: the Shell theme's flat look)
  const add = (n: Partial<UiNode> & Pick<UiNode, 'name' | 'kind'>) => { const node = { id: uid(), space: 'screen', x: 0, y: 0, w: 100, h: 30, ...(n.kind === 'button' ? { outlineW: 0, font: 'theme' } : {}), ...n } as UiNode; ui.push(node); return node; };
  const shown = (phase: string) => `phase == '${phase}'`;
  // ---- the top: the wave, the crumbs, ×1 / ×2, the base's HP ----
  add({ name: 'Wave', kind: 'text', pin: 'tl', x: 14, y: 10, w: 200, h: 30, size: 18, colour: '$primary', font: 'rounded', spaced: 0.2, valign: 'middle', outlineW: 0,
    bind: { text: "'WAVE ' + Math.min(waves, wave + (phase == 'prep' ? 1 : 0)) + ' / ' + waves" } });
  add({ name: 'Crumbs', kind: 'text', pin: 'tr', x: 14, y: 10, w: 130, h: 30, size: 20, text: '🍞 {crumbs}', colour: '$ink', font: 'rounded', align: 'right', valign: 'middle', outlineW: 0,
    sideways: { pin: 'tr', x: 86, y: 10 } });
  add({ name: 'Speed', kind: 'button', pin: 'tr', x: 14, y: 46, w: 58, h: 34, text: '×{speed}', size: 16, fill: '$panel', border: '$line', borderW: 1.5, round: 10, colour: '$ink',
    sideways: { pin: 'tr', x: 14, y: 8 } });
  add({ name: 'Base HP', kind: 'bar', pin: 'tc', x: -20, y: 54, w: 270, h: 14, value: 'baseHp', max: 'baseMax',
    bar: { kind: 'pill', colour: '$good', back: '$panel2', lowAt: 0.3, lowColour: '$bad', trail: true, label: 'of' },
    sideways: { pin: 'tr', x: 14, y: 54, w: 320 } });
  // ---- the base's abilities, while the battle is on ----
  const ability = (name: string, icon: string, dx: number, sx: number) => add({ name, kind: 'button', pin: 'bc', x: dx, y: 432, w: 90, h: 46, size: 17, fill: '$panel', border: '$primary', borderW: 2, round: 12, colour: '$ink', showIf: shown('battle'),
    bind: { text: `typeof abilityCd != 'undefined' && abilityCd['${name}'] > 0 ? abilityCd['${name}'] + 's' : '${icon} ${name}'` }, sideways: { pin: 'br', x: sx, y: 14 } });
  ability('Slow', '🐌', -100, 216);
  ability('Rocket', '🚀', 0, 116);
  ability('EMP', '⚡', 100, 16);
  // ---- the bag's totals, just over it ----
  add({ name: 'Totals', kind: 'text', pin: 'bc', x: 0, y: 400, w: 312, h: 24, size: 16, text: '⚔️ {bagAttack}    ❤️ {bagHp}', colour: '$dim', font: 'rounded', align: 'center', valign: 'middle', outlineW: 0,
    sideways: { pin: 'tl', x: 60, y: 34, w: 312 } });
  // ---- getting ready: Summon, Battle, Summon Cell ----
  add({ name: 'Summon', kind: 'button', pin: 'bc', x: -128, y: 24, w: 104, h: 58, text: '🎲 {summonCost}', size: 19, fill: '$spend', colour: '$onSpend', round: 14, drop: 4, showIf: shown('prep'),
    sideways: { pin: 'bl', x: 14, y: 10, h: 54 } });
  add({ name: 'Battle', kind: 'button', pin: 'bc', x: 0, y: 18, w: 132, h: 68, text: '⚔️ BATTLE', size: 21, fill: '$primary', colour: '$onPrimary', round: 16, drop: 5, glow: '$primary', showIf: shown('prep'),
    sideways: { pin: 'bl', x: 124, y: 6, w: 118, h: 62 } });
  add({ name: 'Summon Cell', kind: 'button', pin: 'bc', x: 128, y: 24, w: 104, h: 58, text: '➕ {cellCost}', size: 19, fill: '$panel', border: '$line', borderW: 2, colour: '$ink', round: 14, drop: 4, showIf: shown('prep'),
    sideways: { pin: 'bl', x: 248, y: 10, h: 54 } });
  // ---- a piece's card (📊 Totals and card shows it) ----
  const card = add({ name: 'Card', kind: 'panel', pin: 'bc', x: 0, y: 238, w: 300, h: 92, fill: '$panel', border: '$pick', borderW: 2, round: 14, hidden: true, layer: 5,
    sideways: { pin: 'tr', x: 60, y: 120 } });
  add({ name: 'Card name', kind: 'text', parent: card.id, x: 14, y: 10, w: 272, h: 28, size: 19, colour: '$ink', font: 'rounded', valign: 'middle', outlineW: 0,
    bind: { text: "card ? card.icon + ' ' + card.name + '   Lv ' + card.level : ''" } });
  add({ name: 'Card numbers', kind: 'text', parent: card.id, x: 14, y: 42, w: 272, h: 22, size: 15, colour: '$dim', font: 'rounded', valign: 'middle', outlineW: 0,
    bind: { text: "card ? (card.kind == 'Weapon' ? '⚔️ Attack ' + card.attack : card.kind == 'Troop' ? '❤️ HP ' + card.hp : '') : ''" } });
  add({ name: 'Card link', kind: 'text', parent: card.id, x: 14, y: 64, w: 272, h: 20, size: 13, colour: '$primary', font: 'rounded', valign: 'middle', outlineW: 0,
    bind: { text: "card ? (card.linked ? '🔗 Connected' : card.kind == 'Weapon' ? 'Put it beside a troop' : card.kind == 'Troop' ? 'Put it beside a weapon' : '') : ''" } });
  // ---- three picks between waves (🌊 Wave director's) ----
  const picks = add({ name: 'Picks', kind: 'panel', pin: 'mc', x: 0, y: 0, w: 384, h: 236, fill: '$bg@0.94', border: '$pick', borderW: 2, round: 18, glow: '$pick', modal: true, layer: 8, showIf: shown('pick') });
  add({ name: 'Picks title', kind: 'text', parent: picks.id, x: 0, y: 12, w: 384, h: 26, text: 'PICK ONE', size: 16, colour: '$pick', font: 'rounded', align: 'center', valign: 'middle', spaced: 0.28, outlineW: 0 });
  const row = add({ name: 'Pick list', kind: 'group', parent: picks.id, x: 6, y: 48, w: 372, h: 176, layout: 'row', gap: 8, pad: 6, repeat: 'offer', cellW: 114, cellH: 166 });
  const btn = add({ name: 'Pick', kind: 'button', parent: row.id, x: 0, y: 0, w: 114, h: 166, text: '', fill: '$panel', border: '$line', borderW: 2, round: 14 });
  add({ name: 'Pick icon', kind: 'image', parent: btn.id, x: 27, y: 18, w: 60, h: 60, bind: { image: 'game.itemIcon(item)' } });
  add({ name: 'Pick name', kind: 'text', parent: btn.id, x: 4, y: 88, w: 106, h: 24, text: '{item}', size: 14, colour: '$ink', font: 'rounded', align: 'center', valign: 'middle', outlineW: 0, wrap: true });
  add({ name: 'Pick gives', kind: 'text', parent: btn.id, x: 4, y: 118, w: 106, h: 40, size: 12, colour: '$primary', font: 'rounded', align: 'center', valign: 'middle', outlineW: 0, wrap: true,
    bind: { text: "(game.item(item) && game.item(item).bonus || []).map((b) => (b.add ? '+' + b.add + ' ' : '') + (b.pct ? '+' + b.pct + '% ' : '') + b.stat).join(', ')" } });
  return ui;
}

/** The Battle Manager's own code: the room laid out by the way the phone is held, the lane drawn, the starters. */
const LAYOUT = `// 📱 The battle laid out for the way the phone is held: upright, the lane at the top and the bag near the bottom;
// sideways, the bag on the left and the lane on the right. (Again whenever the phone turns.)
{
  const W = game.width, H = game.height, up = game.upright;
  // (clear of a phone's notch and home bar, as the buttons pinned to the screen are)
  const safe = game.safe, top = up ? 80 + safe.t : 0, bottom = H - safe.b;
  const bag = game.all('Bag')[0], tray = game.all('Tray')[0], base = game.all('Base')[0], trash = game.all('Trash')[0];
  const lay = self.vars._lay ?? {};
  const laneY = up ? Math.round(top + (bottom - 396 - top) * 0.5) : Math.round(H * 0.47);
  if (bag) {
    bag.x = up ? Math.round((W - bag.w) / 2) : Math.round(safe.l + 40);
    bag.y = up ? Math.round(bottom - 396) : 58;
  }
  if (tray && bag) { tray.x = bag.x; tray.y = bag.y + bag.h + 10; }
  if (trash && bag && tray) { trash.x = bag.x + bag.w - trash.w; trash.y = tray.y; }
  if (base) { base.x = up ? 6 : (bag ? bag.x + bag.w + 30 : 30); base.y = laneY - base.h / 2; }
  // (what's on the lane moves with it)
  if (lay.laneY !== undefined && lay.laneY !== laneY) for (const u of game.laneFighters) { u.y += laneY - lay.laneY; u.yprevious += laneY - lay.laneY; }
  if (lay.left !== undefined && base) for (const u of game.laneFighters) if (u.vars.side !== 'right') u.x += base.x - lay.left;
  self.vars._lay = { up, W, H, laneY, left: base ? base.x : 0, sb: safe.b, sl: safe.l, st: safe.t };
  game.vars.laneY = laneY;
}`;

/** ⚔️ Who's in a battle: the troop pieces in the bag (and the soldier each sends), the fighters on the lane, the waves. */
export interface BattleCast {
  /** A troop piece: its item and node (`piece`, `emoji`), how rare and dear, its HP, the soldier it sends, how often it's summoned. */
  troops: { piece: string; emoji: string; rarity: string; sell: number; hp: number; unit: string; weight: number }[];
  /** The lane's fighters, each a node: an emoji (or `node` making its own: a 3D model's), its size, its 🚶 Lane fighter settings. */
  fighters: { name: string; emoji?: string; size?: number; settings: Settings; node?: () => ObjectDef }[];
  /** The 🌊 Wave director's waves, as words. */
  waves: string;
}

/**
 * 🔫 THE BASE'S GUNS: the 🛡 Weapon worn in the hub rides on top of the base and shoots the nearest foe in range by
 * itself (🔫 Auto-shooter) -- its node is its gear's name and " Gun", so a weapon of your own gets a gun by making
 * that node. Each shoots its own way (GAME TUNING): its damage a shot grows with its gear's level (+25% a level) and
 * the ⚔️ attack stat; nothing worn, no gun.
 */
export const BASE_GUNS = [
  { item: 'Blaster', icon: '🔫', damage: 6, every: 0.45, range: 260, speed: 9, count: 1, spread: 0, shot: 'Bolt', about: 'quick single shots, low damage' },
  { item: 'Longbow', icon: '🏹', damage: 30, every: 1.7, range: 430, speed: 14, count: 1, spread: 0, shot: 'Arrow', about: 'one slow, heavy shot down the whole lane' },
  { item: 'Plasma Cannon', icon: '💥', damage: 3, every: 0.7, range: 190, speed: 8, count: 5, spread: 40, shot: 'Pellet', about: 'five pellets in a spread, close, quick' },
];
/** What each gun's shots look like (a shape, its size and colour). */
const SHOTS: Record<string, { shape: 'circle' | 'rect'; w: number; h: number; color: string }> = {
  Bolt: { shape: 'circle', w: 9, h: 9, color: '#ffd166' },
  Arrow: { shape: 'rect', w: 22, h: 4, color: '#e8d5b0' },
  Pellet: { shape: 'circle', w: 7, h: 7, color: '#7ef9ff' },
};

/** The battle as it began: ants, ladybugs and beetles against spiders and a scorpion, every one an emoji. */
export const EMOJI_CAST: BattleCast = {
  troops: [
    { piece: 'Ant', emoji: '🐜', rarity: 'common', sell: 1, hp: 40, unit: 'Ant Soldier', weight: 4 },
    { piece: 'Ladybug', emoji: '🐞', rarity: 'rare', sell: 2, hp: 75, unit: 'Ladybug Soldier', weight: 2 },
    { piece: 'Beetle', emoji: '🪲', rarity: 'epic', sell: 4, hp: 140, unit: 'Beetle Soldier', weight: 1 },
  ],
  fighters: [
    { name: 'Ant Soldier', emoji: '🐜', size: 34, settings: { side: 'left', range: 3, rate: 0.8, speed: 1.4 } },
    { name: 'Ladybug Soldier', emoji: '🐞', size: 36, settings: { side: 'left', range: 3, rate: 0.9, speed: 1.2 } },
    { name: 'Beetle Soldier', emoji: '🪲', size: 40, settings: { side: 'left', range: 3, rate: 1.1, speed: 0.9 } },
    { name: 'Spider', emoji: '🕷️', size: 38, settings: { side: 'right', hp: 30, attack: 6, rate: 1, speed: 0.9, range: 3, target: 'Base', coins: 2, currency: 'crumbs', counter: 'Crumbs' } },
    { name: 'Scorpion', emoji: '🦂', size: 64, settings: { side: 'right', hp: 380, attack: 22, rate: 1.3, speed: 0.55, range: 4, target: 'Base', coins: 20, currency: 'crumbs', counter: 'Crumbs' } },
  ],
  waves: 'Spider 3; Spider 5; Spider 6!; Spider 8; Spider 6, Scorpion 1',
};

/**
 * ⚔️ Add a ready Bag Battle room (default 'Battle') to a project, with its nodes, items, tables and stats -- anything
 * the project already has by that name is kept as it is. The battle goes to `results` (default 'Results') when it's
 * over. The project's own empty first room (a new project's) is taken over by it. Its `cast` (who's in it) is the emoji
 * one unless another is given (samples/antBag3d.ts: 3D models).
 */
export function addBagBattle(p: Project, opts: { room?: string; results?: string; cast?: BattleCast } = {}) {
  const cast = opts.cast ?? EMOJI_CAST;
  const roomName = opts.room || 'Battle', results = opts.results || 'Results';
  const has = (name: string) => p.objects.some((o) => o.name === name);
  const addNode = (o: ObjectDef) => { if (!has(o.name)) p.objects.push(o); return p.objects.find((x) => x.name === o.name)!; };

  // ---- 💰 the battle's crumbs, 📈 the stats, 🎒 items, 🎲 tables ----
  p.currencies ??= [];
  if (!p.currencies.some((c) => c.name === 'crumbs')) p.currencies.push({ id: uid(), name: 'crumbs', icon: '🍞', start: 12 });
  p.stats ??= [];
  if (!p.stats.some((s) => s.name === 'attack')) p.stats.push({ id: uid(), name: 'attack', icon: '⚔️', base: 100 });
  if (!p.stats.some((s) => s.name === 'hp')) p.stats.push({ id: uid(), name: 'hp', icon: '❤️', base: 1000 });
  p.items ??= [];
  const item = (name: string, icon: string, extra: Record<string, unknown> = {}) => { if (!p.items!.some((i) => i.name === name)) p.items!.push({ id: uid(), name, icon, ...extra }); };
  // (the pieces, by their nodes' names: what each sells for)
  item('Acorn', '🌰', { rarity: 'common', tags: ['weapon'], sell: { crumbs: 1 } });
  item('Thorn', '🌵', { rarity: 'rare', tags: ['weapon'], sell: { crumbs: 2 } });
  item('Pepper', '🌶️', { rarity: 'epic', tags: ['weapon'], sell: { crumbs: 4 } });
  for (const t of cast.troops) item(t.piece, t.emoji, { rarity: t.rarity, tags: ['troop'], sell: { crumbs: t.sell } });
  // (the picks between waves: each a bonus while the battle lasts)
  item('Sharp Jaws', '🦷', { tags: ['pick'], bonus: [{ stat: 'attack', add: 15 }] });
  item('Thick Shell', '🐚', { tags: ['pick'], bonus: [{ stat: 'hp', add: 300 }] });
  item('Swarm Song', '🎵', { tags: ['pick'], bonus: [{ stat: 'attack', pct: 10 }] });
  item('Honey Walls', '🍯', { tags: ['pick'], bonus: [{ stat: 'hp', pct: 25 }] });
  p.tables ??= [];
  // (a weapon, then a troop, and on: the troops' own weights)
  const weapons = [{ value: 'Acorn', weight: 4 }, { value: 'Thorn', weight: 2 }, { value: 'Pepper', weight: 1 }];
  const pieceRows = Array.from({ length: Math.max(weapons.length, cast.troops.length) }, (_, i) => [weapons[i], cast.troops[i] && { value: cast.troops[i].piece, weight: cast.troops[i].weight }]).flat().filter((r): r is { value: string; weight: number } => !!r);
  if (!p.tables.some((t) => t.name === 'Bag Pieces')) p.tables.push({ id: uid(), name: 'Bag Pieces', rows: pieceRows });
  if (!p.tables.some((t) => t.name === 'Battle Picks')) p.tables.push({ id: uid(), name: 'Battle Picks', rows: [
    { value: 'Sharp Jaws', weight: 1 }, { value: 'Thick Shell', weight: 1 }, { value: 'Swarm Song', weight: 1 }, { value: 'Honey Walls', weight: 1 },
  ] });

  // ---- 🔲 the bag and the tray ----
  const bag = addNode({ id: uid(), name: 'Bag', sprite: { shape: 'rect', color: '#00000000', w: BAG.cols * CELL, h: BAG.rows * CELL }, events: [], layer: 1,
    grid: { cols: BAG.cols, rows: BAG.rows, cell: CELL, gap: 4, cells: BAG.cells, open: 'rgba(38,56,90,0.9)', locked: 'rgba(16,26,46,0.55)' },
    behaviours: [use('summonTray', { table: 'Bag Pieces', tray: 'Tray', currency: 'crumbs', cost: 3, step: 1, cellCost: 8, cellStep: 4 }), use('bagTotals')] });
  const tray = addNode({ id: uid(), name: 'Tray', sprite: { shape: 'rect', color: '#00000000', w: TRAY.cols * CELL, h: CELL }, events: [], layer: 1,
    grid: { cols: TRAY.cols, rows: TRAY.rows, cell: CELL, gap: 4, open: 'rgba(255,181,71,0.18)' } });
  // ---- the pieces: weapons send, troops go ----
  // (a piece's cells are drawn in its colour: weapons a warm slate, troops a deep teal)
  const weapon = (name: string, emoji: string, attack: number, seconds: number) => addNode(emojiNode(name, emoji, CELL, { layer: 2,
    behaviours: [use('bagSpawner', { seconds, base: 'Base', board: 'Bag', attack }), use('mergeLevels', { stat: 'attack', base: attack, grow: 1.3, most: 8 })] }, '#3a3550'));
  const troop = (name: string, emoji: string, hp: number, unit: string) => addNode(emojiNode(name, emoji, CELL, { layer: 2, vars: [{ name: 'unit', value: unit }],
    behaviours: [use('mergeLevels', { stat: 'hp', base: hp, grow: 1.35, most: 8 })] }, '#1f4a4a'));
  weapon('Acorn', '🌰', 8, 3);
  weapon('Thorn', '🌵', 15, 4);
  weapon('Pepper', '🌶️', 32, 6);
  for (const t of cast.troops) troop(t.piece, t.emoji, t.hp, t.unit);
  // ---- the lane: the player's soldiers, the foes, the base ----
  // (🧭 each faces the way it walks, upright, by its emoji's own way on the device -- on an iPhone 🐜 ←, 🐞 🪲 🕷️ ↑
  //  (seen from above), 🦂 ↙, as Joshua measured on his, 2026-12-02; on Android the 🕷️ is ↓, and so on: emojiFacing.ts)
  // (close combat: each one's Reach is a few px from its art's edge to its foe's -- a Precise mask, the bug itself,
  // not its whole box -- so a bite lands with the two touching)
  for (const f of cast.fighters) {
    // (a 3D model makes its own node -- it faces where it goes by itself -- and gets its Lane fighter here)
    if (f.node) { const n = f.node(); n.behaviours = [use('laneFighter', f.settings), ...(n.behaviours ?? [])]; addNode(n); continue; }
    const n = emojiNode(f.name, f.emoji ?? '❓', f.size ?? 36, { layer: 3, faceMove: 'upright', behaviours: [use('laneFighter', f.settings)] });
    n.sprite.mask = { kind: 'preciseAll' };
    addNode(n);
  }
  // ---- 🔫 the base's guns: one for each weapon, and their shots ----
  const foes = cast.fighters.filter((f) => f.settings.side === 'right').map((f) => f.name).join(', ');
  for (const [name, look] of Object.entries(SHOTS)) addNode({ id: uid(), name, layer: 4, sprite: { shape: look.shape, color: look.color, w: look.w, h: look.h }, events: [
    ev('step', [code(`// 💥 It hits the first foe it touches (its gun's damage), then it's gone; off the room, gone
// (a foe: who it can hurt -- not its gun's own team, the player's, unless 🤝 friendly fire: game.canHurt)
const foe = game.laneFighters.find((o) => !o.vars._lane.out && game.canHurt(self, o) && self.touches(o));
if (foe) {
  const d = Math.max(1, Math.round(Number(game.vars.gunDamage) || 1));
  foe.vars.hp -= d;
  foe.flash(0.08);
  game.pop('-' + game.short(d), foe.cx, foe.y, '#ffd166');
  self.destroy();
} else if (self.x < -40 || self.x > game.width + 40 || self.y < -40 || self.y > game.height + 40) self.destroy();`)]),
  ] });
  for (const g of BASE_GUNS) addNode(emojiNode(`${g.item} Gun`, g.icon, 34, { layer: 4, vars: [{ name: 'team', value: 'left' }],
    behaviours: [use('autoShooter', { shot: g.shot, aim: 'target', target: foes, range: g.range, every: g.every, speed: g.speed, count: g.count, spread: g.spread, turn: 'self', turning: 12, point: '' })],
    events: [ev('step', [code(`// 🔫 ${g.item}: ${g.about} -- on the base's right tower, kept upright as it turns
const base = game.all('Base')[0];
if (base) { self.x = base.x + base.w - self.w * 0.45; self.y = base.y + base.h * 0.12 - self.h / 2; }
self.flipY = Math.cos((self.angle - self.artFacing) * Math.PI / 180) < -0.01;
// its damage a shot: ${g.damage}, +25% a level of its gear, × the ⚔️ attack stat
const power = (() => { const a = game.total('attack'); return a > 0 ? a / 100 : 1; })();
game.vars.gunDamage = Math.max(1, Math.round(${g.damage} * (1 + 0.25 * ((Number(self.vars.level) || 1) - 1)) * power));`)])] }));
  const base = addNode(emojiNode('Base', '🏰', 64, { layer: 2, behaviours: [use('laneBase', { hp: 500, abilities: 'Slow 20, Rocket 30, EMP 45', power: 40 })] }));
  const trash = addNode(emojiNode('Trash', '🗑️', CELL, { layer: 2, behaviours: [use('trashCan', { currency: 'crumbs', counter: 'Crumbs' })] }));
  // ---- 🌊 the Battle Manager: the waves, the layout, the starter pieces ----
  const manager = addNode({ id: uid(), name: 'Battle Manager', sprite: { shape: 'none', color: '#ffffff', w: 32, h: 32 },
    behaviours: [use('waveDirector', { waves: cast.waves, picks: 'Battle Picks', currency: 'crumbs', counter: 'Crumbs', coins: 6, results })],
    events: [
      ev('roomStart', [code(`// 🍞 Each battle starts with its own crumbs (summons and cells cost them; spiders drop them)
game.vars.crumbs = 12;
game.vars.bagAttack = 0;
game.vars.bagHp = 0;
game.vars.card = null;`), code(LAYOUT), code(`// 🔫 The base's gun: the Weapon worn in the hub (🛡 its equipment), on top of the base -- none worn, no gun
const worn = game.worn('Weapon');
if (worn && !game.all(worn.item + ' Gun').length) {
  const gun = game.spawn(worn.item + ' Gun', 0, 0);
  if (gun) gun.vars.level = worn.level;
}`), code(`// 🔲 The starter pieces: two weapons, each beside a troop
for (const [name, col, row] of [['Acorn', 1, 0], ['Ant', 2, 0], ['Acorn', 3, 1], ['Ant', 4, 1]]) game.spawnOnGrid(name, 'Bag', col, row);`)]),
      ev('step', [code(`// 📱 The phone turned (or the screen changed size): laid out again
const was = self.vars._lay, safe = game.safe;
if (!was || was.up !== game.upright || was.W !== game.width || was.H !== game.height || was.sb !== safe.b || was.sl !== safe.l || was.st !== safe.t) {
${LAYOUT.split('\n').map((l) => '  ' + l).join('\n')}
}`)]),
      ev('drawUnder', [code(`// 🛤 The lane: a soft strip across the room at the base's height
{
  // (sideways it starts at the base, right of the bag)
  const y = game.vars.laneY || 250, base = game.all('Base')[0];
  const x0 = game.upright || !base ? 0 : base.x - 16;
  draw.rect(x0, y - 64, game.width - x0, 128, 'rgba(94,232,200,0.06)');
  draw.line(x0, y + 40, game.width, y + 40, 'rgba(94,232,200,0.18)', 2);
}`)]),
    ] });

  // ---- the room ----
  const rooms = roomsOf(p);
  const at = (o: ObjectDef, x: number, y: number) => ({ id: uid(), objectId: o.id, x, y });
  const room = { id: uid(), name: roomName, background: '#0b1222', scene: [at(bag, 59, 538), at(tray, 59, 756), at(trash, 319, 756), at(base, 6, 218), at(manager, 4, 4)], ui: battleUi() };
  if (rooms.some((r) => r.name === roomName)) return room;
  // (a new project's empty first room: the battle takes its place)
  if (rooms.length === 1 && !rooms[0].scene.length && !rooms[0].ui?.length) rooms.splice(0, 1, room);
  else rooms.push(room);
  return room;
}
