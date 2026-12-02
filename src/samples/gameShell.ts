// samples/gameShell.ts
// ------------------------------------------------------------
// 🐚 THE GAME SHELL: a working menu game around a tiny placeholder level --
// a title screen, a hub of five tabs (🛒 Shop, ⬆️ Upgrades, ⚔️ Play, 🏰 Base,
// 🃏 Cards), a short wave level, a results screen and the popups (daily
// goals, the camp's idle rewards, an item's card, settings).
//
// It's made ONLY of PocketForge's own tools -- rooms, UI pieces, blocks and a
// little Custom code -- and the Game tab's 🐚 data (currencies with ⚡ energy,
// 📈 stats, a 🌳 upgrade tree, 🛡 equipment slots and gear, a 🎰 summon,
// 🗺 levels, 📋 daily goals, 🏕 idle rewards, the 🎨 Shell theme, a 💾
// profile save). Rename, restyle, delete or add to any of it: no piece needs
// another that isn't there (the Shop, Cards, goals and camp can each go).
//
// Held upright the tabs run along the bottom; held sideways (settings.hold
// 'either' turns the game) they become a rail down the left, and each page
// lays out in a row: its pieces' 📱 sideways places.
// ------------------------------------------------------------
import type { Action, EventDef, ItemType, LevelDef, ObjectDef, Project, Room, UiNode, UiPlace } from '../types';
import { blankProject, uid } from '../sample';

// ------------------------------------------------------------
// A little builder for UI pieces
// ------------------------------------------------------------
type N = Partial<UiNode> & { kind: UiNode['kind']; name: string };
/** Pieces for one room: each made with its parent (a piece) or pinned to the screen. */
function pieces() {
  const list: UiNode[] = [];
  const add = (n: N, parent?: UiNode): UiNode => {
    const node = { id: uid(), space: 'screen', x: 0, y: 0, w: 10, h: 10, ...n, ...(parent ? { parent: parent.id } : {}) } as UiNode;
    if (!parent && !node.pin) node.pin = 'tl';
    list.push(node);
    return node;
  };
  /** A text: its words (or code: `bind`), in a box. */
  const text = (name: string, parent: UiNode | undefined, x: number, y: number, w: number, h: number, words: string, o: Partial<UiNode> & { code?: string } = {}) => {
    const { code: c, ...rest } = o;
    return add({ kind: 'text', name, x, y, w, h, text: words, size: 16, colour: '$ink', font: 'theme', align: 'center', valign: 'middle', outlineW: 0, ...(c ? { bind: { text: c } } : {}), ...rest }, parent);
  };
  /** A small title in spaced capitals ($primary). */
  const eyebrow = (name: string, parent: UiNode | undefined, x: number, y: number, w: number, words: string, o: Partial<UiNode> & { code?: string } = {}) =>
    text(name, parent, x, y, w, 16, words, { size: 12, colour: '$primary', spaced: 0.28, ...o });
  const panel = (name: string, parent: UiNode | undefined, x: number, y: number, w: number, h: number, o: Partial<UiNode> = {}) =>
    add({ kind: 'panel', name, x, y, w, h, fill: '$panel', border: '$line', borderW: 1.5, round: 18, ...o }, parent);
  const group = (name: string, parent: UiNode | undefined, x: number, y: number, w: number, h: number, o: Partial<UiNode> = {}) =>
    add({ kind: 'group', name, x, y, w, h, layout: 'none', ...o }, parent);
  /** A button: its words, colour and a solid shadow (a chunky button). */
  const button = (name: string, parent: UiNode | undefined, x: number, y: number, w: number, h: number, words: string, o: Partial<UiNode> & { code?: string } = {}) => {
    const { code: c, ...rest } = o;
    return add({ kind: 'button', name, x, y, w, h, text: words, size: 18, fill: '$panel2', colour: '$ink', font: 'theme', round: 16, border: '$line', borderW: 1.5, drop: 4, outlineW: 0, ...(c ? { bind: { text: c } } : {}), ...rest }, parent);
  };
  const pic = (name: string, parent: UiNode | undefined, x: number, y: number, s: number, image: string, o: Partial<UiNode> & { code?: string } = {}) => {
    const { code: c, ...rest } = o;
    return add({ kind: 'image', name, x, y, w: s, h: s, image, ...(c ? { bind: { image: c } } : {}), ...rest }, parent);
  };
  return { list, add, text, eyebrow, panel, group, button, pic };
}
/** 📱 A piece's sideways place. */
const side = (n: UiNode, place: UiPlace) => { n.sideways = { ...(n.sideways ?? {}), ...place }; return n; };

// ------------------------------------------------------------
// Blocks
// ------------------------------------------------------------
const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text.trim() } });
const ev = (type: string, actions: Action[], param?: string, group?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}), ...(group ? { group } : {}) });
const tap = (piece: string, actions: Action[], group?: string) => ev('uiRelease', actions, piece, group);
const show = (name: string) => b('uiShow', { how: 'show', name });
const hide = (name: string) => b('uiShow', { how: 'hide', name });
const controller = (id: string, name: string, events: EventDef[]): ObjectDef => ({ id, name, sprite: { shape: 'none', color: '#ffffff', w: 32, h: 32 }, events });

// ------------------------------------------------------------
// The game's data (Game tab)
// ------------------------------------------------------------
const GEAR: ItemType[] = [
  { id: 'g-blaster', name: 'Blaster', icon: '🔫', rarity: 'common', slot: 'weapon', bonus: [{ stat: 'attack', add: 3 }] },
  { id: 'g-bow', name: 'Longbow', icon: '🏹', rarity: 'rare', slot: 'weapon', bonus: [{ stat: 'attack', add: 6 }] },
  { id: 'g-cannon', name: 'Plasma Cannon', icon: '💥', rarity: 'epic', slot: 'weapon', bonus: [{ stat: 'attack', add: 10 }, { stat: 'crit', add: 1 }] },
  { id: 'g-drone', name: 'Drone', icon: '🛸', rarity: 'common', slot: 'gadget', bonus: [{ stat: 'hp', pct: 3 }] },
  { id: 'g-radar', name: 'Radar', icon: '📡', rarity: 'rare', slot: 'gadget', bonus: [{ stat: 'crit', add: 2 }] },
  { id: 'g-pouch', name: 'Coin Pouch', icon: '👛', rarity: 'common', slot: 'bag', bonus: [{ stat: 'loot', pct: 5 }] },
  { id: 'g-chest', name: 'Treasure Chest', icon: '🧰', rarity: 'epic', slot: 'bag', bonus: [{ stat: 'loot', pct: 12 }] },
  { id: 'g-wall', name: 'Wooden Wall', icon: '🪵', rarity: 'common', slot: 'fortress', bonus: [{ stat: 'hp', add: 60 }] },
  { id: 'g-keep', name: 'Stone Keep', icon: '🏯', rarity: 'legendary', slot: 'fortress', bonus: [{ stat: 'hp', add: 150 }, { stat: 'hp', pct: 5 }] },
].map((g) => ({ ...g, upgrade: { currency: 'coins', base: 40, grow: 1.35, maxLevel: 20 }, collect: [10, 30, 80, 188], sell: { coins: 20 } } as ItemType));

/** 🐚 The shell's data: currencies (⚡ energy on, as Energy), stats, upgrades, slots, gear, a summon, levels, goals, idle. */
export function shellData(p: Project, o: { level?: string; energy?: boolean } = {}) {
  const levelRoom = o.level ?? 'Level';
  p.currencies = [
    { id: 'cur-coins', name: 'coins', icon: '🪙', start: 300 },
    { id: 'cur-gems', name: 'gems', icon: '💎', start: 25 },
    ...(o.energy === false ? [] : [{ id: 'cur-energy', name: 'energy', icon: '⚡', start: 30, max: 99, refill: { minutes: 5, upTo: 30 } }]),
  ];
  p.stats = [
    { id: 'st-attack', name: 'attack', icon: '⚔️', base: 100 },
    { id: 'st-hp', name: 'hp', icon: '❤️', base: 1000 },
    { id: 'st-crit', name: 'crit', icon: '🎯', base: 5, show: 'pct' },
    { id: 'st-loot', name: 'loot', icon: '💰', base: 100 },
  ];
  const cost = (base: number, grow = 1.5) => ({ currency: 'coins', base, grow });
  p.upgrades = [
    { id: 'up-fortify', name: 'Fortify', icon: '🛡️', tier: 1, col: 0, levels: 5, cost: cost(50), bonus: [{ stat: 'hp', add: 100 }], about: 'Thicker walls: more HP for your base.' },
    { id: 'up-sharpen', name: 'Sharpen', icon: '⚔️', tier: 1, col: 1, levels: 5, cost: cost(60), bonus: [{ stat: 'attack', add: 8 }], about: 'Every hit lands harder.' },
    { id: 'up-lucky', name: 'Lucky', icon: '🍀', tier: 1, col: 2, levels: 3, cost: cost(80, 1.7), bonus: [{ stat: 'crit', add: 1 }], about: 'A better chance of a critical hit.' },
    { id: 'up-bulk', name: 'Bulk', icon: '💪', tier: 2, col: 0, levels: 3, cost: cost(220, 1.8), needs: ['Fortify'], needLevel: 2, bonus: [{ stat: 'hp', pct: 10 }], about: 'HP up by a tenth.' },
    { id: 'up-rapid', name: 'Rapidfire', icon: '🔥', tier: 2, col: 1, levels: 3, cost: cost(260, 1.8), needs: ['Sharpen'], needLevel: 2, bonus: [{ stat: 'attack', pct: 10 }], about: 'Attack up by a tenth.' },
    { id: 'up-jackpot', name: 'Jackpot', icon: '💰', tier: 2, col: 2, levels: 3, cost: cost(240, 1.8), needs: ['Lucky'], bonus: [{ stat: 'loot', pct: 15 }], about: 'More coins from every foe.' },
    { id: 'up-blitz', name: 'Blitz', icon: '⚡', tier: 3, col: 1, levels: 1, cost: cost(1200), needs: ['Bulk', 'Rapidfire'], bonus: [{ stat: 'attack', pct: 25 }], about: 'A huge boost to attack.' },
  ];
  p.slots = [
    { id: 'sl-weapon', name: 'Weapon', icon: '🗡️', kind: 'weapon' },
    { id: 'sl-gadget', name: 'Gadget', icon: '🛠️', kind: 'gadget' },
    { id: 'sl-bag', name: 'Coin bag', icon: '💰', kind: 'bag' },
    { id: 'sl-fort', name: 'Fortress', icon: '🏰', kind: 'fortress' },
  ];
  p.items = [...(p.items ?? []).filter((i) => !GEAR.some((g) => g.name === i.name)), ...GEAR.map((g) => ({ ...g }))];
  const weight: Record<string, number> = { common: 60, rare: 28, epic: 10, legendary: 2 };
  p.tables = [...(p.tables ?? []).filter((t) => t.name !== 'Gear'), { id: 'tb-gear', name: 'Gear', rows: GEAR.map((g) => ({ value: g.name, weight: weight[g.rarity ?? 'common'] ?? 10 })) }];
  p.summons = [{ id: 'sm-gear', name: 'Gear', table: 'Gear', currency: 'gems', cost: 5, cost10: 45, freeHours: 2 }];
  const worlds: [string, string][] = [['Meadow', '🌿'], ['Dustoria', '🏜️'], ['Frostfell', '❄️'], ['Ember Peak', '🌋'], ['The Void', '🌌']];
  p.levels = worlds.map(([name, icon], i): LevelDef => ({
    id: `lv-${i}`, name, icon, room: levelRoom, waves: 5 + i,
    ...(o.energy === false ? {} : { cost: { currency: 'energy', amount: 5 } }),
    rewards: { coins: 60 + 40 * i, gems: 2 + i },
    chests: [{ wave: 2, rewards: { coins: 25 * (i + 1) } as Record<string, number> }, { wave: 4 + i, rewards: { gems: 3 + i } }],
  }));
  p.goals = [
    { id: 'go-defeat', name: 'Defeat 50 foes', icon: '⚔️', counter: 'defeat', target: 50, reward: { gems: 5 } },
    { id: 'go-win', name: 'Win 3 levels', icon: '🏆', counter: 'win', target: 3, reward: { coins: 250 } },
    { id: 'go-summon', name: 'Summon twice', icon: '🎰', counter: 'summon', target: 2, reward: { gems: 3 } },
  ];
  p.idle = { rates: [{ currency: 'coins', perMinute: 2 }, { currency: 'gems', perMinute: 0.05 }], maxHours: 4 };
  p.theme = { base: 'shell' };
  p.profile = { on: true, slots: 3 };
  p.globals = [
    ...(p.globals ?? []),
    { name: 'picked', value: '' },
    { name: 'cardGear', value: '' },
    { name: 'soundOn', value: true, saved: true },
    { name: 'musicOn', value: true, saved: true },
    { name: 'vibrateOn', value: true, saved: true },
    { name: 'campSeen', value: true },
    // (the placeholder level's: its waves, and your base's HP)
    { name: 'wave', value: 0 },
    { name: 'waves', value: 5 },
    { name: 'left', value: 0 },
    { name: 'gap', value: 0 },
    { name: 'over', value: false },
    { name: 'baseHp', value: 1000 },
    { name: 'baseMax', value: 1000 },
  ];
}

// ============================================================
// 🎬 THE TITLE
// ============================================================
function titleRoom(): { room: Room; node: ObjectDef } {
  const u = pieces();
  u.eyebrow('TitleKicker', undefined, 0, -150, 380, 'THE GAME SHELL', { pin: 'mc', size: 14 });
  u.text('Logo', undefined, 0, -100, 400, 70, 'MY GAME', { pin: 'mc', size: 60, colour: '$ink', shadow: true });
  u.text('Tagline', undefined, 0, -48, 380, 24, 'rename me, restyle me, make me yours', { pin: 'mc', size: 15, colour: '$dim', bold: false });
  u.text('TapToStart', undefined, 0, 150, 380, 40, 'TAP TO START', { pin: 'bc', size: 22, colour: '$primary', spaced: 0.24, bind: { alpha: '0.55 + 0.45 * Math.sin(game.time * 3)' } });
  u.text('SlotText', undefined, 0, 110, 380, 20, '', { pin: 'bc', size: 12, colour: '$dim', code: "'Save slot ' + game.profile.slot + ' of ' + game.profile.slots" });
  u.button('SettingsBtn', undefined, 16, 16, 52, 52, '⚙️', { pin: 'tl', size: 24 });
  // ⚙️ settings: sound, music, vibration; the save slot; reset; a save file out and in
  const pop = u.panel('SettingsPop', undefined, 0, 0, 2400, 3200, { pin: 'mc', fill: '#020510cc', border: undefined, borderW: 0, round: 0, hidden: true, modal: true, layer: 20 });
  const box = u.panel('SettingsBox', pop, 1200 - 170, 1600 - 230, 340, 460, { glow: '$primary@0.35' });
  u.eyebrow('SettingsTitle', box, 0, 22, 340, 'SETTINGS');
  u.button('SettingsClose', box, 284, 12, 44, 44, '✕', { size: 18, drop: 0 });
  const check = (name: string, y: number, v: string, words: string) => u.add({ kind: 'check', name, x: 30, y, w: 280, h: 40, varName: v, text: words, size: 18, colour: '$primary', font: 'theme' }, box);
  check('SoundCheck', 64, 'soundOn', '🔊 Sound');
  check('MusicCheck', 112, 'musicOn', '🎵 Music');
  check('VibrateCheck', 160, 'vibrateOn', '📳 Vibration');
  u.button('NextSlot', box, 30, 218, 280, 50, '', { code: "'💾 Save slot ' + game.profile.slot + '  ▸'", size: 17 });
  u.button('SaveFile', box, 30, 280, 135, 50, '⬇️ Save file', { size: 15 });
  u.button('LoadFile', box, 175, 280, 135, 50, '⬆️ Load file', { size: 15 });
  u.button('ResetSave', box, 30, 344, 280, 50, '🗑 Start over', { size: 17, fill: '$bad', colour: '#ffffff', border: undefined, borderW: 0 });
  u.text('ResetHint', box, 20, 400, 300, 40, 'Start over erases this slot’s progress.', { size: 12, colour: '$dim', bold: false, wrap: true });
  const node = controller('n-title', 'TitleScreen', [
    ev('tapScreen', [b('gotoRoom', { room: 'Hub', how: 'fade' })]),
    tap('SettingsBtn', [show('SettingsPop')]),
    tap('SettingsClose', [hide('SettingsPop')]),
    tap('NextSlot', [code('// the next save slot (the game starts again in it)\ngame.profile.useSlot(game.profile.slot % game.profile.slots + 1);')]),
    tap('SaveFile', [b('profileDo', { what: 'export' })]),
    tap('LoadFile', [b('profileDo', { what: 'import' })]),
    tap('ResetSave', [b('profileDo', { what: 'reset' }), b('message', { text: '🗑 A fresh start', seconds: 1.5 })]),
  ]);
  return { room: { id: 'room-title', name: 'Title', scene: [{ id: uid(), objectId: node.id, x: 4, y: 4 }], ui: u.list, background: '#0b1222', transition: { kind: 'fade', seconds: 0.35 } }, node };
}

// ============================================================
// 🏠 THE HUB: five tabs, a page each, and the popups
// ============================================================
function hubRoom(): { room: Room; node: ObjectDef } {
  const u = pieces();
  // ---- the top bar: who, and the currencies (⚡ energy with its clock) ----
  const head = side(u.group('Header', undefined, 0, 6, 414, 48, { pin: 'tc', layout: 'row', gap: 6, pad: 0 }), { pin: 'tl', x: 100, y: 2, w: 700, stretch: { right: 4 } });
  const av = u.panel('Avatar', head, 0, 0, 44, 44, { fill: '$primary', border: undefined, borderW: 0, round: 12 });
  u.text('AvatarText', av, 0, 0, 44, 44, 'P1', { size: 16, colour: '$onPrimary' });
  const who = u.group('Who', head, 0, 0, 74, 44);
  u.text('PlayerName', who, 0, 2, 74, 20, 'Player', { size: 15, align: 'left' });
  u.text('PlayerLevel', who, 0, 24, 74, 16, '', { size: 12, colour: '$dim', align: 'left', code: "'Level ' + (game.levels.filter((l) => game.levelState(l) === 'beaten').length + 1)" });
  const pill = (name: string, icon: string, codeText: string, w: number, sub?: string) => {
    const pn = u.panel(name, head, 0, 0, w, 40, { fill: '$panel2', border: '$line', borderW: 1, round: 20 });
    u.pic(`${name}Icon`, pn, 7, 9, 22, icon);
    if (sub) {
      u.text(`${name}Text`, pn, 34, 3, w - 38, 19, '', { size: 14, align: 'left', code: codeText });
      u.text(`${name}Clock`, pn, 34, 21, w - 38, 15, '', { size: 10.5, colour: '$dim', align: 'left', code: sub });
    } else u.text(`${name}Text`, pn, 34, 0, w - 38, 40, '', { size: 15, align: 'left', code: codeText });
    return pn;
  };
  pill('Coins', '🪙', 'game.short(coins)', 86);
  pill('Gems', '💎', 'game.short(gems)', 80);
  pill('Energy', '⚡', "energy + '/30'", 90, "game.refillText('energy') || 'full'");

  // ---- the tab bar: along the bottom upright, a rail down the left sideways ----
  u.add({ kind: 'tabs', name: 'Tabs', pin: 'bc', x: 0, y: 0, w: 430, h: 86, fill: '$bg', varName: 'page', big: 2, layer: 5, font: 'theme',
    tabs: [
      { name: 'Shop', icon: '🛒', page: 'shop' },
      { name: 'Upgrades', icon: '⬆️', page: 'upgrades', badge: 'game.anyUpgradeReady' },
      { name: 'Play', icon: '⚔️', page: 'play' },
      { name: 'Base', icon: '🏰', page: 'base', badge: "game.anyGearReady || game.freeIn('Gear') === 0" },
      { name: 'Cards', icon: '🃏', page: 'cards' },
    ],
    // (sideways: a rail down the left, the screen's height clear of the home bar)
    sideways: { pin: 'tl', x: 0, y: 0, w: 92, h: 400, stretch: { bottom: 0 } } });

  // ---- 🗂 a page: a 📜 scroll box from under the top bar to just over the tab bar (upright), or right of the tab
  //      rail (sideways) -- stretched to the phone's own size and notch, so what doesn't fit scrolls ----
  const page = (name: string, id: string, gap: number) =>
    side(u.add({ kind: 'scroll', name, pin: 'tc', x: 0, y: 56, w: 426, h: 690, stretch: { bottom: 92 }, layout: 'column', gap, pad: 8, page: id }),
      { pin: 'tl', x: 100, y: 52, w: 700, h: 340, stretch: { right: 4, bottom: 4 }, layout: 'row', align: 'center' });

  // ---- ⚔️ PLAY: the level picker, its rewards and chests, Start ----
  const PICK = 'game.levelPicked', INFO = 'game.levelInfo(game.levelPicked)';
  const play = page('PlayPage', 'play', 12);
  // (sideways: two columns, each 343 wide -- a phone held sideways has about 700 beside its tab rail)
  const card = side(u.panel('PlayCard', play, 0, 0, 410, 346), { w: 343, h: 330 });
  side(u.eyebrow('WorldNumber', card, 0, 16, 410, '', { code: "'WORLD ' + (game.levelAt + 1)" }), { w: 343 });
  side(u.text('WorldName', card, 0, 36, 410, 40, '', { size: 30, shadow: true, code: PICK }), { w: 343 });
  const art = side(u.panel('WorldArt', card, 55, 84, 300, 220, { fill: '$panel2', round: 16 }), { x: 21, y: 80, h: 206 });
  side(u.pic('WorldIcon', art, 80, 40, 140, '🗺️', { code: `${INFO}?.icon ?? '🗺️'` }), { y: 33 });
  const lock = side(u.panel('WorldLock', art, 0, 0, 300, 220, { fill: '#020510b3', border: undefined, borderW: 0, round: 16, showIf: `game.levelState(${PICK}) === 'locked'` }), { h: 206 });
  side(u.text('WorldLockText', lock, 0, 0, 300, 220, '🔒\nWin the world before', { size: 20, colour: '$dim', wrap: true }), { h: 206 });
  side(u.button('PrevLevel', card, 8, 162, 40, 64, '◀', { size: 20, drop: 0, showIf: 'game.levelAt > 0' }), { x: 2, y: 151 });
  side(u.button('NextLevel', card, 362, 162, 40, 64, '▶', { size: 20, drop: 0, showIf: 'game.levelAt < game.levels.length - 1' }), { x: 301, y: 151 });
  side(u.text('WorldState', card, 0, 312, 410, 20, '', { size: 12, colour: '$dim', spaced: 0.18, code: `game.levelState(${PICK}) === 'beaten' ? '✓ BEATEN · BEST WAVE ' + ${INFO}.best : game.levelState(${PICK}) === 'locked' ? 'LOCKED' : 'NEW · ' + (${INFO}?.waves ?? 0) + ' WAVES'` }), { y: 296, w: 343 });
  u.button('DailyBtn', card, 12, 12, 48, 48, '📋', { size: 22, drop: 0, badge: { when: 'game.anyGoalReady', kind: 'alert' } });
  side(u.button('CampBtn', card, 350, 12, 48, 48, '🏕️', { size: 22, drop: 0, badge: { when: 'game.idle.ready', kind: 'alert' } }), { x: 283 });
  const info = side(u.group('PlayInfo', play, 0, 0, 410, 300), { w: 343, h: 330 });
  side(u.eyebrow('RewardsTitle', info, 0, 0, 410, 'REWARDS'), { w: 343 });
  const rew = u.group('Rewards', info, 0, 24, 410, 44, { layout: 'row', align: 'center', gap: 10, pad: 0, sideways: { w: 343 }, repeat: `game.amounts(${INFO}?.rewards)`, cellW: 100, cellH: 42 });
  const rp = u.panel('RewardPill', rew, 0, 0, 100, 42, { fill: '$panel2', border: '$line', borderW: 1, round: 21 });
  u.pic('RewardIcon', rp, 10, 9, 24, '🪙', { code: 'item.icon' });
  u.text('RewardAmount', rp, 38, 0, 56, 42, '', { size: 16, align: 'left', code: "'+' + game.short(item.amount)" });
  side(u.eyebrow('ChestsTitle', info, 0, 84, 410, 'MILESTONE CHESTS'), { w: 343 });
  const chests = u.group('Chests', info, 0, 108, 410, 72, { layout: 'row', align: 'center', gap: 10, pad: 0, sideways: { w: 343 }, repeat: `${INFO}?.chests ?? []`, cellW: 76, cellH: 70 });
  const cp = u.panel('ChestCell', chests, 0, 0, 76, 70, { fill: '$panel2', border: '$line', borderW: 1, round: 14 });
  u.pic('ChestIcon', cp, 22, 6, 32, '🎁', { code: "item.got ? '✅' : '🎁'" });
  u.text('ChestWave', cp, 0, 42, 76, 22, '', { size: 12, colour: '$dim', code: "'Wave ' + item.wave" });
  side(u.button('StartBtn', info, 40, 200, 330, 66, '', { fill: '$primary', colour: '$onPrimary', border: undefined, borderW: 0, size: 24, drop: 6, round: 20, glow: '$primary@0.45',
    code: `game.levelState(${PICK}) === 'locked' ? '🔒 LOCKED' : 'START   ⚡ ' + (${INFO}?.cost?.amount ?? 0)` }), { x: 7, y: 196 });
  side(u.text('EnergyHint', info, 0, 276, 410, 20, '', { size: 12, colour: '$dim', code: `energy < (${INFO}?.cost?.amount ?? 0) ? '⚡ Not enough energy: one back in ' + game.refillText('energy') : ''` }), { y: 272, w: 343 });

  // ---- ⬆️ UPGRADES: the tree, and the one picked ----
  const ups = page('UpPage', 'upgrades', 10);
  // (sideways: the tree 380 wide, the one picked 306)
  const treeP = side(u.panel('TreePanel', ups, 0, 0, 410, 468), { w: 380, h: 330 });
  u.eyebrow('TreeTitle', treeP, 0, 12, 410, 'UPGRADE TREE', { sideways: { w: 380 } });
  side(u.add({ kind: 'tree', name: 'Tree', x: 5, y: 32, w: 400, h: 430, varName: 'picked', pad: 8 }, treeP), { w: 370, h: 294 });
  const upInfo = side(u.panel('UpInfo', ups, 0, 0, 410, 272), { w: 306, h: 330 });
  const ui2 = side(u.group('UpInfoInner', upInfo, 40, 0, 330, 272), { x: 8, y: 26, w: 290 });
  side(u.text('UpNone', ui2, 0, 0, 330, 272, 'Tap an upgrade in the tree', { size: 16, colour: '$dim', showIf: '!picked' }), { w: 290 });
  const UP = 'game.upgradeInfo(picked)';
  const got = side(u.group('UpPicked', ui2, 0, 0, 330, 272, { showIf: '!!picked' }), { w: 290 });
  u.pic('UpIcon', got, 0, 18, 60, '⬆️', { code: `${UP}?.icon ?? '⬆️'` });
  side(u.text('UpName', got, 72, 16, 258, 30, '', { size: 22, align: 'left', code: 'picked' }), { w: 218 });
  side(u.text('UpLevel', got, 72, 48, 258, 20, '', { size: 13, colour: '$dim', align: 'left', code: `'LEVEL ' + (${UP}?.level ?? 0) + ' / ' + (${UP}?.levels ?? 0)` }), { w: 218 });
  side(u.text('UpAbout', got, 0, 90, 330, 44, '', { size: 14, colour: '$ink', align: 'left', valign: 'top', wrap: true, bold: false, code: `${UP}?.about ?? ''` }), { w: 290 });
  side(u.text('UpGives', got, 0, 140, 330, 22, '', { size: 14, colour: '$primary', align: 'left', code: `'Each level: ' + (${UP}?.gives ?? '')` }), { w: 290 });
  side(u.button('BuyUp', got, 0, 184, 330, 62, '', { fill: '$spend', colour: '$onSpend', border: undefined, borderW: 0, size: 20, drop: 6, round: 18,
    code: `({ max: '✓ MAXED', locked: '🔒 NEEDS THE ONE ABOVE', short: '🪙 ' + game.short(${UP}?.cost ?? 0) + ' (not enough)', ready: '⬆️ UPGRADE  🪙 ' + game.short(${UP}?.cost ?? 0) })[${UP}?.state] ?? ''` }), { w: 290, size: 17 });

  // ---- 🏰 BASE: the slots, the totals, auto equip, summons; owned gear ----
  const base = page('BasePage', 'base', 10);
  // (sideways: the slots 404 wide, owned gear 282 -- three to a row)
  const slots = side(u.panel('SlotsPanel', base, 0, 0, 410, 290), { w: 404, h: 290 });
  u.eyebrow('SlotsTitle', slots, 0, 12, 410, 'EQUIPMENT', { sideways: { w: 400 } });
  const sl = u.group('Slots', slots, 13, 34, 384, 120, { layout: 'row', gap: 8, pad: 0, repeat: 'game.slotList', cellW: 90, cellH: 118 });
  const sc = u.panel('SlotCell', sl, 0, 0, 90, 118, { fill: '$panel2', border: '$line', borderW: 1, round: 14 });
  u.pic('SlotIcon', sc, 23, 12, 44, '🛡', { code: 'item.worn ? item.worn.icon : item.icon', bind: { image: 'item.worn ? item.worn.icon : item.icon', alpha: 'item.worn ? 1 : 0.35' } });
  u.text('SlotLevel', sc, 0, 60, 90, 18, '', { size: 12, code: "item.worn ? 'Lv ' + item.worn.level : 'empty'", colour: '$dim' });
  u.text('SlotName', sc, 0, 80, 90, 18, '', { size: 10, colour: '$dim', spaced: 0.1, code: 'item.slot.toUpperCase()' });
  u.panel('SlotRarity', sc, 10, 104, 70, 6, { fill: '#00000000', border: undefined, borderW: 0, round: 3, bind: { colour: "item.worn ? item.worn.colour : '#00000000'" } });
  u.text('TotalAttack', slots, 13, 164, 186, 30, '', { size: 19, code: "'⚔️ ' + game.totalText('attack')" });
  u.text('TotalHp', slots, 211, 164, 186, 30, '', { size: 19, code: "'❤️ ' + game.totalText('hp')" });
  u.button('AutoEquip', slots, 13, 204, 186, 50, '✨ Auto equip', { size: 16 });
  u.button('Summon1', slots, 211, 204, 90, 50, '', { fill: '$spend', colour: '$onSpend', border: undefined, borderW: 0, size: 15, code: "game.freeIn('Gear') === 0 ? 'FREE 🎰' : '🎰 💎5'" });
  u.button('Summon10', slots, 307, 204, 90, 50, '×10 💎45', { fill: '$pick', colour: '#ffffff', border: undefined, borderW: 0, size: 14 });
  u.text('FreeIn', slots, 211, 260, 186, 20, '', { size: 11, colour: '$dim', code: "game.freeIn('Gear') > 0 ? 'Free summon in ' + game.timeText(game.freeIn('Gear')) : 'A free summon is ready!'" });
  // (owned gear grows with the gear -- five to a row upright, three sideways -- and the page scrolls)
  const GEAR_ROWS = "Math.max(1, Math.ceil(game.gear.length / (game.upright ? 5 : 3)))";
  const gearP = side(u.panel('GearPanel', base, 0, 0, 410, 148, { bind: { h: `46 + ${GEAR_ROWS} * 94 + 8` } }), { w: 282 });
  u.eyebrow('GearTitle', gearP, 0, 12, 410, 'OWNED GEAR', { sideways: { w: 282 } });
  const gs = side(u.group('GearList', gearP, 8, 34, 394, 106, { layout: 'grid', gap: 8, pad: 6, repeat: 'game.gear', cellW: 70, cellH: 86, bind: { h: `${GEAR_ROWS} * 94 + 12` } }), { w: 266 });
  const gc = u.panel('GearCell', gs, 0, 0, 70, 86, { fill: '$panel2', border: undefined, borderW: 0, round: 12, bind: { colour: 'item.colour' } });
  const gi = u.panel('GearInner', gc, 3, 3, 64, 80, { fill: '$panel2', border: undefined, borderW: 0, round: 10 });
  u.pic('GearIcon', gi, 13, 8, 38, '❔', { code: 'item.icon' });
  u.text('GearLevel', gi, 0, 52, 64, 20, '', { size: 12, code: "'Lv ' + item.level" });
  u.text('GearWorn', gi, 44, 2, 18, 18, '✓', { size: 14, colour: '$primary', showIf: 'item.worn' });
  side(u.text('GearNone', gearP, 0, 60, 410, 60, 'No gear yet: summon some!', { size: 14, colour: '$dim', wrap: true, showIf: '!game.gear.length' }), { w: 282 });

  // ---- 🃏 CARDS: the collection, levelled by use ----
  // (a panel stretched like a page, its list scrolling inside it)
  const cards = side(u.panel('CardsPage', undefined, 0, 64, 410, 690, { pin: 'tc', page: 'cards', stretch: { bottom: 92 } }), { pin: 'tl', x: 100, y: 52, w: 700, h: 340, stretch: { right: 4, bottom: 4 } });
  u.eyebrow('CardsTitle', cards, 0, 14, 410, 'COLLECTION', { stretch: { right: 0 } });
  u.text('CardsHint', cards, 0, 32, 410, 18, 'Each card levels up with use: foes defeated with it.', { size: 12, colour: '$dim', bold: false, stretch: { right: 0 } });
  const cs = u.add({ kind: 'scroll', name: 'CardList', x: 8, y: 56, w: 394, h: 620, stretch: { right: 8, bottom: 8 }, layout: 'grid', gap: 10, pad: 6, repeat: 'game.collection', cellW: 118, cellH: 152 }, cards);
  const cc = u.panel('CardCell', cs, 0, 0, 118, 152, { fill: '$panel2', border: undefined, borderW: 0, round: 14, bind: { colour: 'item.colour' } });
  const ci = u.panel('CardInner', cc, 3, 3, 112, 146, { fill: '$panel2', border: undefined, borderW: 0, round: 12 });
  u.pic('CardIcon', ci, 28, 10, 56, '❔', { code: 'item.icon' });
  u.text('CardName', ci, 4, 70, 104, 20, '', { size: 13, code: 'item.item' });
  u.text('CardStars', ci, 0, 90, 112, 16, '', { size: 13, colour: '$spend', code: "'★'.repeat(item.stars) + '☆'.repeat(Math.max(0, 4 - item.stars))" });
  u.text('CardLevel', ci, 0, 106, 112, 14, '', { size: 11, colour: '$dim', code: "'Lv ' + item.level + (item.need ? '  ' + item.have + '/' + item.need : '  MAX')" });
  u.add({ kind: 'bar', name: 'CardBar', x: 12, y: 126, w: 88, h: 10, value: 'item.have', max: 'item.need || item.have || 1', bar: { kind: 'pill', colour: '$primary', back: '$bg', trail: false, label: 'none' } }, ci);

  // ---- 🛒 SHOP: coins for gems, gems for energy, a chest ----
  const shop = side(u.add({ kind: 'scroll', name: 'ShopPage', pin: 'tc', x: 0, y: 56, w: 426, h: 690, stretch: { bottom: 92 }, layout: 'none', pad: 8, page: 'shop' }),
    { pin: 'tl', x: 100, y: 52, w: 700, h: 340, stretch: { right: 4, bottom: 4 } });
  u.eyebrow('ShopTitle', shop, 0, 16, 426, 'SHOP', { stretch: { right: 0 } });
  u.text('ShopHint', shop, 0, 34, 426, 18, 'No real money here: everything is bought with what you earn.', { size: 12, colour: '$dim', bold: false, stretch: { right: 0 } });
  // (upright one under another; sideways two to a row where they fit, else one)
  const offers = side(u.group('Offers', shop, 8, 62, 410, 300, { layout: 'column', gap: 12, pad: 0 }), { w: 700, h: 300, stretch: { right: 0 }, layout: 'grid', gap: 12 });
  // (sideways each 340 wide, so two fit beside each other)
  const offer = (name: string, icon: string, title: string, sub: string, price: string, fill = '$spend') => {
    const o = side(u.panel(`${name}Offer`, offers, 0, 0, 400, 92, { fill: '$panel' }), { w: 340 });
    u.pic(`${name}Icon`, o, 16, 18, 56, icon);
    side(u.text(`${name}Title`, o, 84, 16, 180, 28, title, { size: 18, align: 'left' }), { w: 132 });
    side(u.text(`${name}Sub`, o, 84, 46, 180, 30, sub, { size: 12, colour: '$dim', align: 'left', bold: false, wrap: true }), { w: 132 });
    side(u.button(name, o, 272, 20, 114, 52, price, { fill, colour: fill === '$spend' ? '$onSpend' : '#ffffff', border: undefined, borderW: 0, size: 16, drop: 4 }), { x: 222, w: 106 });
  };
  offer('BuyGems', '💎', '10 gems', 'For summons and refills.', '🪙 500');
  offer('BuyEnergy', '⚡', 'Fill energy', '+30 energy, right now.', '💎 10', '$pick');
  offer('BuyChest', '🧰', 'Gear chest', 'One random piece of gear.', '🪙 800');

  // ---- popups: an item's card, the daily goals, the camp (idle) ----
  const popup = (name: string, w: number, h: number) => {
    const shade = u.panel(`${name}Pop`, undefined, 0, 0, 2400, 3200, { pin: 'mc', fill: '#020510cc', border: undefined, borderW: 0, round: 0, hidden: true, modal: true, layer: 20 });
    const box = u.panel(`${name}Box`, shade, 1200 - w / 2, 1600 - h / 2, w, h, { glow: '$primary@0.3' });
    u.button(`${name}Close`, box, w - 54, 10, 44, 44, '✕', { size: 18, drop: 0 });
    return box;
  };
  const G = 'game.gearInfo(cardGear)';
  const cardBox = popup('Card', 340, 420);
  u.panel('CardFrame', cardBox, 24, 10, 220, 6, { border: undefined, borderW: 0, round: 3, bind: { colour: `${G}?.colour ?? '#8fa3c8'` } });
  u.pic('CardBig', cardBox, 120, 30, 100, '❔', { code: `${G}?.icon ?? '❔'` });
  u.text('CardTitle', cardBox, 0, 136, 340, 30, '', { size: 24, code: `${G}?.item ?? ''` });
  u.text('CardRarity', cardBox, 0, 166, 340, 18, '', { size: 12, spaced: 0.24, code: `(${G}?.rarity ?? '').toUpperCase() + ' · LV ' + (${G}?.level ?? 1)`, bind: { text: `(${G}?.rarity ?? '').toUpperCase() + ' · LV ' + (${G}?.level ?? 1)`, colour: `${G}?.colour ?? '#8fa3c8'` } });
  u.text('CardGives', cardBox, 20, 194, 300, 50, '', { size: 16, colour: '$primary', wrap: true, code: `${G}?.gives ?? ''` });
  u.text('CardSlot', cardBox, 20, 246, 300, 20, '', { size: 12, colour: '$dim', code: `${G}?.slot ? 'Goes in: ' + ${G}.slot : ''` });
  u.button('CardWear', cardBox, 20, 300, 145, 58, '', { fill: '$primary', colour: '$onPrimary', border: undefined, borderW: 0, size: 18, code: `${G}?.worn ? 'Remove' : 'Wear'` });
  u.button('CardUp', cardBox, 175, 300, 145, 58, '', { fill: '$spend', colour: '$onSpend', border: undefined, borderW: 0, size: 16, code: `${G}?.cost ? '⬆️ 🪙 ' + game.short(${G}.cost) : '✓ MAX'` });
  u.button('CardSell', cardBox, 20, 366, 300, 44, '🗑 Sell for 🪙 20', { size: 14, drop: 0, showIf: `${G} && !${G}.worn` });

  const goalsBox = popup('Goals', 360, 430);
  u.eyebrow('GoalsTitle', goalsBox, 0, 24, 360, 'DAILY GOALS');
  u.text('GoalsReset', goalsBox, 0, 44, 360, 18, '', { size: 11, colour: '$dim', code: "'New goals in ' + game.timeText(game.dayLeft)" });
  const gl = u.add({ kind: 'scroll', name: 'GoalList', x: 12, y: 70, w: 336, h: 348, layout: 'column', gap: 8, pad: 4, repeat: 'game.goals', cellW: 326, cellH: 84 }, goalsBox);
  const GI = 'game.goalInfo(item)';
  const gr = u.panel('GoalRow', gl, 0, 0, 326, 80, { fill: '$panel2', round: 14 });
  u.pic('GoalIcon', gr, 10, 16, 44, '📋', { code: `${GI}?.icon ?? '📋'` });
  u.text('GoalName', gr, 64, 8, 170, 22, '', { size: 14, align: 'left', code: 'item' });
  u.add({ kind: 'bar', name: 'GoalBar', x: 64, y: 36, w: 166, h: 12, value: `${GI}?.have ?? 0`, max: `${GI}?.target ?? 1`, bar: { kind: 'pill', colour: '$primary', back: '$bg', trail: false, label: 'none' } }, gr);
  u.text('GoalCount', gr, 64, 52, 166, 18, '', { size: 11, colour: '$dim', align: 'left', code: `(${GI}?.have ?? 0) + ' / ' + (${GI}?.target ?? 0) + '   ' + (${GI}?.reward ?? []).map((r) => r.icon + r.amount).join(' ')` });
  u.button('GoalClaim', gr, 238, 18, 80, 44, 'Claim', { fill: '$spend', colour: '$onSpend', border: undefined, borderW: 0, size: 15, showIf: `${GI}?.done && !${GI}?.claimed` });
  u.text('GoalDone', gr, 238, 18, 80, 44, '✓', { size: 22, colour: '$primary', showIf: `${GI}?.claimed` });

  const campBox = popup('Camp', 340, 380);
  u.eyebrow('CampTitle', campBox, 0, 24, 340, 'CAMP', { code: "game.away >= 1 && !campSeen ? 'WHILE YOU WERE AWAY' : 'CAMP'" });
  u.pic('CampArt', campBox, 125, 50, 90, '🏕️');
  u.text('CampTime', campBox, 0, 148, 340, 22, '', { size: 14, colour: '$dim', code: "'Away ' + game.timeText(game.idle.minutes * 60) + (game.idle.full ? ' (full: 4 h)' : ' of 4 h')" });
  const cr = u.group('CampRewards', campBox, 0, 180, 340, 44, { layout: 'row', align: 'center', gap: 10, pad: 0, repeat: 'game.amounts(game.idle.amounts)', cellW: 120, cellH: 42 });
  const crp = u.panel('CampPill', cr, 0, 0, 120, 42, { fill: '$panel2', border: '$line', borderW: 1, round: 21 });
  u.pic('CampIcon', crp, 10, 9, 24, '🪙', { code: 'item.icon' });
  u.text('CampAmount', crp, 38, 0, 76, 42, '', { size: 16, align: 'left', code: "'+' + game.short(item.amount)" });
  u.button('CampClaim', campBox, 20, 246, 300, 56, 'Claim', { fill: '$primary', colour: '$onPrimary', border: undefined, borderW: 0, size: 20, drop: 5, showIf: 'game.idle.ready' });
  u.button('CampClaim2', campBox, 20, 310, 300, 50, 'Claim ×2 for 💎 5', { fill: '$pick', colour: '#ffffff', border: undefined, borderW: 0, size: 16, showIf: 'game.idle.ready' });
  u.text('CampWait', campBox, 20, 260, 300, 60, 'Nothing yet: rewards build up while you’re away.', { size: 14, colour: '$dim', wrap: true, bold: false, showIf: '!game.idle.ready' });

  // ---- what the taps do (one node holds the hub's events, each a few blocks) ----
  const node = controller('n-hub', 'Hub', [
    ev('roomStart', [code("// the level picker starts at the furthest world open\nif (typeof game.vars.levelAt !== 'number') game.levelAt = game.shell.furthestLevel();")], undefined, '🏠 Start'),
    ev('cameBack', [code('// back after a while: the camp shows what built up\nif (game.idle.ready) { game.vars.campSeen = false; game.ui(\'CampPop\').show(); }')], undefined, '🏠 Start'),
    tap('PrevLevel', [b('levelPick', { way: '-1' })], '⚔️ Play'),
    tap('NextLevel', [b('levelPick', { way: '1' })], '⚔️ Play'),
    tap('StartBtn', [b('startLevel', { name: '', how: 'fade' })], '⚔️ Play'),
    tap('DailyBtn', [show('GoalsPop')], '📋 Goals'),
    tap('GoalsClose', [hide('GoalsPop')], '📋 Goals'),
    tap('GoalClaim', [b('claimGoal', { name: 'game.uiItem' }), code("game.fly('💎', game.screenW / 2, game.screenH / 2, 'Gems', 6, true);"), b('vibrate', { ms: 25 })], '📋 Goals'),
    tap('CampBtn', [show('CampPop')], '🏕️ Camp'),
    tap('CampClose', [hide('CampPop'), code('game.vars.campSeen = true;')], '🏕️ Camp'),
    tap('CampClaim', [b('claimIdle', { times: 1 }), code("game.fly('🪙', game.screenW / 2, game.screenH / 2, 'Coins', 10, true);\ngame.vars.campSeen = true;"), hide('CampPop')], '🏕️ Camp'),
    tap('CampClaim2', [b('spend', { amount: 5, currency: 'gems', fail: 'stop' }), b('claimIdle', { times: 2 }), code("game.fly('🪙', game.screenW / 2, game.screenH / 2, 'Coins', 14, true);\ngame.vars.campSeen = true;"), hide('CampPop')], '🏕️ Camp'),
    tap('BuyUp', [b('buyUpgrade', { name: 'picked', fail: 'stop' }), b('beep', { pitch: 880, length: 0.08 }), b('vibrate', { ms: 25 })], '⬆️ Upgrades'),
    ev('upgraded', [code("game.pop('⬆️ ' + game.vars.picked + ' ' + game.upgradeLevel(game.vars.picked), game.screenW / 2, game.screenH * 0.45, '#5ee8c8', true);")], '', '⬆️ Upgrades'),
    tap('SlotCell', [code("// a worn piece: its card\nif (game.uiItem.worn) { game.vars.cardGear = game.uiItem.worn.id; game.ui('CardPop').show(); }")], '🏰 Base'),
    tap('GearCell', [code("game.vars.cardGear = game.uiItem.id;"), show('CardPop')], '🏰 Base'),
    tap('AutoEquip', [b('autoEquip', { stat: '' }), b('message', { text: '✨ Your best gear is on', seconds: 1.2 })], '🏰 Base'),
    tap('Summon1', [b('summon', { times: '1', name: 'Gear' }), b('goalAdd', { n: 1, counter: 'summon' }), code("game.message('🎰 ' + game.summoned.map((n) => game.itemIcon(n) + ' ' + n).join(', '), 2);")], '🏰 Base'),
    tap('Summon10', [b('summon', { times: '10', name: 'Gear' }), b('goalAdd', { n: 1, counter: 'summon' }), code("game.message('🎰 ' + game.summoned.map((n) => game.itemIcon(n)).join(' '), 2.5);")], '🏰 Base'),
    tap('CardClose', [hide('CardPop')], '🃏 Item card'),
    tap('CardWear', [code("const g = game.gearInfo(game.vars.cardGear);\nif (g) { if (g.worn) game.unequip(g.slot); else game.equip(g.id); }")], '🃏 Item card'),
    tap('CardUp', [b('upgradeGear', { id: 'game.vars.cardGear', fail: 'stop' }), b('beep', { pitch: 990, length: 0.08 })], '🃏 Item card'),
    tap('CardSell', [code("const g = game.gearInfo(game.vars.cardGear);\nif (g && !g.worn) { game.removeGear(g.id); game.earn('coins', 20); game.ui('CardPop').hide(); }")], '🃏 Item card'),
    tap('BuyGems', [b('spend', { amount: 500, currency: 'coins', fail: 'stop' }), b('earn', { amount: 10, currency: 'gems' }), code("game.fly('💎', game.screenW / 2, game.screenH / 2, 'Gems', 8, true);")], '🛒 Shop'),
    tap('BuyEnergy', [b('spend', { amount: 10, currency: 'gems', fail: 'stop' }), b('earn', { amount: 30, currency: 'energy' }), code("game.fly('⚡', game.screenW / 2, game.screenH / 2, 'Energy', 8, true);")], '🛒 Shop'),
    tap('BuyChest', [b('spend', { amount: 800, currency: 'coins', fail: 'stop' }), code("const got = game.shell.pick('Gear');\nif (got) { game.giveGear(got); game.message('🧰 ' + game.itemIcon(got) + ' ' + got, 2); }")], '🛒 Shop'),
  ]);
  return { room: { id: 'room-hub', name: 'Hub', scene: [{ id: uid(), objectId: node.id, x: 4, y: 4 }], ui: u.list, background: '#0b1222', transition: { kind: 'fade', seconds: 0.3 } }, node };
}

// ============================================================
// ⚔️ THE LEVEL: a tiny placeholder -- tap the 👾 before they reach your base
// ============================================================
function levelRoom(): { room: Room; nodes: ObjectDef[] } {
  const u = pieces();
  u.eyebrow('WaveText', undefined, 0, 14, 300, '', { pin: 'tc', size: 14, code: "'WAVE ' + wave + ' / ' + waves" });
  u.add({ kind: 'bar', name: 'BaseHp', pin: 'tc', x: 0, y: 38, w: 200, h: 18, value: 'baseHp', max: 'baseMax', bar: { kind: 'pill', colour: '$good', back: '$line', lowAt: 0.3, lowColour: '$bad', trail: true, label: 'value' } });
  u.button('Quit', undefined, 14, 12, 46, 46, '✕', { pin: 'tl', size: 18, drop: 0 });
  const coins = u.panel('Coins', undefined, 14, 12, 96, 40, { pin: 'tr', fill: '$panel2', border: '$line', borderW: 1, round: 20 });
  u.pic('CoinsIcon', coins, 6, 8, 24, '🪙');
  u.text('CoinsText', coins, 32, 0, 60, 40, '', { size: 15, align: 'left', code: 'game.short(coins)' });
  u.text('Hint', undefined, 0, 40, 400, 24, 'Tap the 👾 before they reach your base!', { pin: 'bc', size: 15, colour: '$dim', bold: false, showIf: 'wave <= 1' });
  const waves = controller('n-waves', 'Waves', [
    ev('create', [code(`
// the level's waves, your base's HP (📈 the hp stat), and the first wave
waves = game.levelInfo(game.levelNow)?.waves ?? 5;
baseMax = Math.round(game.total('hp'));
baseHp = baseMax;
wave = 0; left = 0; gap = 0; over = false;
`)]),
    ev('step', [code(`
// the next foe of the wave, every so often; the wave over: the next, or won
if (over) return;
gap -= dt;
if (left > 0 && gap <= 0) {
  left -= 1; gap = Math.max(0.35, 1.2 - wave * 0.08);
  game.spawn('Foe', game.width + 10, random(120, game.height - 160));
}
if (left === 0 && game.count('Foe') === 0) {
  if (wave >= waves) { over = true; game.finishLevel(true, wave); game.gotoRoom('Results', 'fade'); return; }
  wave += 1; left = 3 + wave * 2; gap = 1.2;
  if (wave > 1) game.message('Wave ' + wave, 1);
}
if (baseHp <= 0) { over = true; game.finishLevel(false, wave); game.gotoRoom('Results', 'fade'); }
`)]),
  ]);
  const foe: ObjectDef = {
    id: 'n-foe', name: 'Foe', sprite: { shape: 'emoji', emoji: '👾', color: '#ffffff', w: 46, h: 46 },
    vars: [{ name: 'hp', value: 2 }, { name: 'speed', value: 1 }],
    events: [
      ev('create', [code(`
// tougher each wave; walks to the base
hp = 2 + global.wave * 1.5; speed = 1.2 + global.wave * 0.12;
`)]),
      ev('step', [code(`
self.moveToward(70, game.height / 2, speed);
// reached the base: it hurts, and it's gone
if (self.x < 90) { global.baseHp -= 40 + global.wave * 10; game.camera.shake(5, 0.2); game.vibrate(40); self.destroy(); }
`)]),
      ev('tapSelf', [code(`
// a tap hits it: your attack (100 is ×1), sometimes a critical hit
const crit = Math.random() * 100 < game.total('crit');
const dmg = (crit ? 2 : 1) * game.total('attack') / 100;
hp -= dmg;
game.pop(crit ? 'CRIT!' : '-' + Math.round(dmg * 10) / 10, self.cx, self.y, crit ? '#ff5fa2' : '#ffffff');
self.flash(0.1);
if (hp <= 0) {
  const coins = Math.round(2 * game.total('loot') / 100);
  game.earn('coins', coins);
  game.fly('🪙', self.cx, self.cy, 'Coins', 2);
  game.goalAdd('defeat', 1);
  const worn = game.worn('Weapon');
  if (worn) game.addUse(worn.item, 1);
  self.destroy();
}
`)]),
    ],
  };
  const base: ObjectDef = { id: 'n-base', name: 'Base', sprite: { shape: 'emoji', emoji: '🏰', color: '#ffffff', w: 78, h: 78 }, events: [
    ev('roomStart', [code('// at the left, half-way down (held either way)\nself.x = 14; self.y = game.height / 2 - self.h / 2;')]),
  ] };
  const room: Room = {
    id: 'room-level', name: 'Level', background: '#0e1a30', transition: { kind: 'fade', seconds: 0.3 }, ui: u.list,
    scene: [{ id: uid(), objectId: waves.id, x: 4, y: 4 }, { id: uid(), objectId: base.id, x: 14, y: 427 }],
  };
  // (the quit button: counted as lost)
  waves.events.push(tap('Quit', [code("over = true;\ngame.finishLevel(false, wave);\ngame.gotoRoom('Results', 'fade');")]));
  return { room, nodes: [waves, foe, base] };
}

// ============================================================
// 🏆 RESULTS
// ============================================================
function resultsRoom(): { room: Room; node: ObjectDef } {
  const u = pieces();
  const R = 'game.lastResult';
  const coins = u.panel('Coins', undefined, 14, 14, 96, 40, { pin: 'tr', fill: '$panel2', border: '$line', borderW: 1, round: 20 });
  u.pic('CoinsIcon', coins, 6, 8, 24, '🪙');
  u.text('CoinsText', coins, 32, 0, 60, 40, '', { size: 15, align: 'left', code: 'game.short(coins)' });
  const gems = u.panel('Gems', undefined, 118, 14, 86, 40, { pin: 'tr', fill: '$panel2', border: '$line', borderW: 1, round: 20 });
  u.pic('GemsIcon', gems, 6, 8, 24, '💎');
  u.text('GemsText', gems, 32, 0, 50, 40, '', { size: 15, align: 'left', code: 'game.short(gems)' });
  const box = side(u.group('ResultBox', undefined, 0, -40, 400, 420, { pin: 'mc' }), { y: -10, w: 760, h: 300 });
  u.eyebrow('ResultLevel', box, 0, 0, 400, '', { code: `((${R}?.level ?? '') + ' · wave ' + (${R}?.wave ?? 0)).toUpperCase()`, sideways: { w: 760 } });
  u.text('ResultTitle', box, 0, 24, 400, 70, '', { size: 54, shadow: true, code: `${R}?.won ? 'VICTORY!' : 'DEFEAT'`, bind: { text: `${R}?.won ? 'VICTORY!' : 'DEFEAT'`, colour: `${R}?.won ? '$primary' : '$bad'` }, sideways: { w: 760 } });
  const rp = side(u.panel('RewardPanel', box, 20, 110, 360, 170), { x: 200, w: 360 });
  u.eyebrow('RewardTitle', rp, 0, 16, 360, 'REWARDS');
  const rl = u.group('RewardList', rp, 0, 44, 360, 80, { layout: 'row', align: 'center', gap: 10, pad: 0, repeat: `${R}?.lines ?? []`, cellW: 96, cellH: 80 });
  const rc = u.panel('RewardCell', rl, 0, 0, 96, 80, { fill: '$panel2', round: 14 });
  u.pic('RewardCellIcon', rc, 30, 8, 36, '🪙', { code: 'item.icon' });
  u.text('RewardCellAmount', rc, 0, 48, 96, 26, '', { size: 17, code: "'+' + game.short(item.amount)" });
  u.text('RewardNone', rp, 0, 60, 360, 40, 'No rewards this time.', { size: 14, colour: '$dim', showIf: `!(${R}?.lines ?? []).length` });
  u.text('ChestsOpened', rp, 0, 132, 360, 24, '', { size: 13, colour: '$spend', code: `(${R}?.chests ?? []).length ? '🎁 Chests opened at wave ' + ${R}.chests.join(', ') : ''` });
  const btns = side(u.group('ResultButtons', undefined, 0, 70, 330, 140, { pin: 'bc', layout: 'column', gap: 12, pad: 0 }), { y: 30, w: 560, h: 66, layout: 'row' });
  u.button('NextBtn', btns, 0, 0, 330, 64, '', { fill: '$primary', colour: '$onPrimary', border: undefined, borderW: 0, size: 22, drop: 6, glow: '$primary@0.4', sideways: { w: 290 },
    code: `${R}?.won ? (game.levelAt < game.levels.length - 1 ? 'NEXT WORLD  ▶' : 'PLAY AGAIN') : '↺  TRY AGAIN'` });
  u.button('HubBtn', btns, 0, 0, 330, 56, '🏠  Back to hub', { size: 18, sideways: { w: 250, h: 64 } });
  const node = controller('n-results', 'Results', [
    ev('roomStart', [code(`
// the rewards fly into their counters (and a win counts toward the daily goal)
const r = game.lastResult;
if (r?.won) game.goalAdd('win', 1);
if (r?.won && game.levels.indexOf(r.level) === game.levelAt) game.levelAt += 1;
if (r?.rewards?.coins) game.fly('🪙', game.screenW / 2, game.screenH / 2, 'Coins', 12, true);
if (r?.rewards?.gems) game.fly('💎', game.screenW / 2, game.screenH / 2, 'Gems', 6, true);
`)]),
    tap('NextBtn', [code("// won: the next world (the picker moved on); lost: the same again\nconst r = game.lastResult;\nif (!game.startLevel(r?.won ? game.levelPicked : r?.level ?? '', 'fade')) { game.goPage('play'); game.gotoRoom('Hub', 'fade'); }")]),
    tap('HubBtn', [b('goPage', { page: 'play' }), b('gotoRoom', { room: 'Hub', how: 'fade' })]),
  ]);
  return { room: { id: 'room-results', name: 'Results', scene: [{ id: uid(), objectId: node.id, x: 4, y: 4 }], ui: u.list, background: '#0b1222', transition: { kind: 'fade', seconds: 0.3 } }, node };
}

// ============================================================
// 🐚 THE GAME SHELL
// ============================================================
export function gameShell(name = 'Game Shell'): Project {
  const p = blankProject(name);
  Object.assign(p.settings, { width: 430, height: 932, background: '#0b1222', showScore: false, hold: 'either', fit: 'more', fpsCap: 60 });
  shellData(p);
  const title = titleRoom(), hub = hubRoom(), level = levelRoom(), results = resultsRoom();
  p.objects = [title.node, hub.node, ...level.nodes, results.node];
  p.rooms = [title.room, hub.room, level.room, results.room];
  delete p.scene;
  return p;
}
