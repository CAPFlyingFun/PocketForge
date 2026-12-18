// shell/blocks.ts
// ------------------------------------------------------------
// 🏆 THE PROGRESS BLOCKS: the Game Shell's tools as blocks -- upgrades, gear,
// summons, levels, daily goals, idle rewards, cooldowns, picks between waves,
// pages, the profile save, and juice (coins flying to their counter, number
// pops, a buzz). Each is one line of the game's own code (game.buyUpgrade…),
// so the Code tab shows exactly what it does and GML reads it back.
// ------------------------------------------------------------
import type { BlockDef, ParamDef } from '../blocks';
import type { BlockHelp } from '../blockHelp';

/** An expression as typed (a phone's curly quotes made straight). */
const ex = (v: string | undefined, fallback = '0') => (v === undefined || String(v).trim() === '' ? fallback : String(v).replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'"));
const str = (v: string | undefined) => JSON.stringify(v ?? '');
const HOW: ParamDef = { key: 'how', label: 'Transition', kind: 'choice', default: '', options: [['', 'the room’s own'], ['fade', 'Fade'], ['wipe', 'Wipe'], ['iris', 'Circle (iris)'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['crossfade', 'Crossfade'], ['cut', 'Cut (instant)']] };

export const SHELL_BLOCKS: BlockDef[] = [
  // ---------- 🌳 upgrades ----------
  {
    id: 'buyUpgrade', category: 'Progress', label: '🌳 Buy upgrade {name}',
    params: [
      { key: 'name', label: 'Upgrade (its name, or code: picked)', kind: 'expr', default: 'picked' },
      { key: 'fail', label: 'Can’t be bought', kind: 'choice', default: 'stop', options: [['stop', 'stop here'], ['go', 'go on']] },
    ],
    toCode: (a) => (a.fail === 'go' ? `game.buyUpgrade(${ex(a.name, "''")});` : `if (!game.buyUpgrade(${ex(a.name, "''")})) return; // stop here`),
  },
  {
    id: 'ifUpgrade', category: 'Progress', label: 'Only continue if upgrade {name} is at level {level} or more',
    params: [
      { key: 'name', label: 'Upgrade', kind: 'expr', default: '"Fortify"' },
      { key: 'level', label: 'Level at least', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `if (!(game.upgradeLevel(${ex(a.name, "''")}) >= ${ex(a.level, '1')})) return; // stop here`,
  },
  {
    id: 'setUpgradeLevel', category: 'Progress', label: '🌳 Set upgrade {name} to level {level}',
    params: [
      { key: 'name', label: 'Upgrade', kind: 'expr', default: '"Fortify"' },
      { key: 'level', label: 'Level (0: not bought)', kind: 'expr', default: 0 },
    ],
    toCode: (a) => `game.setUpgradeLevel(${ex(a.name, "''")}, ${ex(a.level)});`,
  },
  // ---------- 🛡 gear ----------
  {
    id: 'giveGear', category: 'Progress', label: '🛡 Give gear {item} at level {level}',
    params: [
      { key: 'item', label: 'Item (its name)', kind: 'expr', default: '"Blaster"' },
      { key: 'level', label: 'Level', kind: 'expr', default: 1 },
    ],
    toCode: (a) => `game.giveGear(${ex(a.item, "''")}, ${ex(a.level, '1')});`,
  },
  {
    id: 'buyGear', category: 'Progress', label: '🛒 Buy gear {item} (its price)',
    params: [
      { key: 'item', label: 'Item (its name)', kind: 'expr', default: '"Blaster"' },
    ],
    toCode: (a) => `game.buyGear(${ex(a.item, "''")});`,
  },
  {
    id: 'equip', category: 'Progress', label: '🛡 Wear {what}',
    params: [{ key: 'what', label: 'A gear id, or an item (its best piece)', kind: 'expr', default: 'game.uiItem.id' }],
    toCode: (a) => `game.equip(${ex(a.what, "''")});`,
  },
  {
    id: 'unequip', category: 'Progress', label: '🛡 Take off what’s in slot {slot}',
    params: [{ key: 'slot', label: 'Slot (its name)', kind: 'expr', default: '"Weapon"' }],
    toCode: (a) => `game.unequip(${ex(a.slot, "''")});`,
  },
  {
    id: 'autoEquip', category: 'Progress', label: '🛡 Auto equip (best by {stat})',
    params: [{ key: 'stat', label: 'Stat (blank: every bonus)', kind: 'text', default: '' }],
    toCode: (a) => `game.autoEquip(${str(a.stat)});`,
  },
  {
    id: 'upgradeGear', category: 'Progress', label: '🛡 Upgrade gear {id}',
    params: [
      { key: 'id', label: 'A gear id (or an item: its best piece)', kind: 'expr', default: 'game.uiItem.id' },
      { key: 'fail', label: 'Can’t be paid', kind: 'choice', default: 'stop', options: [['stop', 'stop here'], ['go', 'go on']] },
    ],
    toCode: (a) => (a.fail === 'go' ? `game.upgradeGear(${ex(a.id, "''")});` : `if (!game.upgradeGear(${ex(a.id, "''")})) return; // stop here`),
  },
  // ---------- 🎰 summons ----------
  {
    id: 'summon', category: 'Progress', label: '🎰 Summon {times} from {name}',
    params: [
      { key: 'times', label: 'How many', kind: 'choice', default: '1', options: [['1', '×1 (its free one if ready)'], ['10', '×10']] },
      { key: 'name', label: 'Summon (its name)', kind: 'text', default: 'Gear' },
    ],
    toCode: (a) => `if (!game.summon(${str(a.name || 'Gear')}, ${a.times === '10' ? 10 : 1}).length) return; // stop here`,
  },
  // ---------- 🃏 the collection ----------
  {
    id: 'addUse', category: 'Progress', label: '🃏 Count {n} uses of {item}',
    params: [
      { key: 'n', label: 'How many (a kill: 1)', kind: 'expr', default: 1 },
      { key: 'item', label: 'Item', kind: 'expr', default: 'self.vars.item' },
    ],
    toCode: (a) => `game.addUse(${ex(a.item, "''")}, ${ex(a.n, '1')});`,
  },
  // ---------- 🗺 levels ----------
  {
    id: 'startLevel', category: 'Progress', label: '🗺 Start level {name} ({how})',
    params: [
      { key: 'name', label: 'Level (blank: the picker’s)', kind: 'expr', default: '' },
      HOW,
    ],
    toCode: (a) => `if (!game.startLevel(${ex(a.name, "''")}${a.how ? `, ${str(a.how)}` : ''})) { game.message('Not yet!', 1); return; }`,
  },
  {
    id: 'finishLevel', category: 'Progress', label: '🗺 Level {how}, wave {wave}',
    params: [
      { key: 'how', label: 'It was', kind: 'choice', default: 'won', options: [['won', '🏆 won'], ['lost', '💀 lost']] },
      { key: 'wave', label: 'Wave reached', kind: 'expr', default: 'wave' },
    ],
    toCode: (a) => `game.finishLevel(${a.how !== 'lost'}, ${ex(a.wave, '0')});`,
  },
  {
    id: 'levelPick', category: 'Progress', label: '🗺 Level picker: {way}',
    params: [{ key: 'way', label: 'Show', kind: 'choice', default: '1', options: [['1', '▶ the next level'], ['-1', '◀ the one before'], ['0', '⏭ the furthest open']] }],
    toCode: (a) => (a.way === '0' ? 'game.levelAt = game.shell.furthestLevel();' : `game.levelAt += ${a.way === '-1' ? -1 : 1};`),
  },
  // ---------- 📋 goals, 🏕 idle ----------
  {
    id: 'goalAdd', category: 'Progress', label: '📋 Count {n} toward goals {counter}',
    params: [
      { key: 'n', label: 'How many', kind: 'expr', default: 1 },
      { key: 'counter', label: 'Counter (defeat, win, summon…)', kind: 'text', default: 'defeat' },
    ],
    toCode: (a) => `game.goalAdd(${str(a.counter || 'defeat')}, ${ex(a.n, '1')});`,
  },
  {
    id: 'claimGoal', category: 'Progress', label: '📋 Claim goal {name}',
    params: [{ key: 'name', label: 'Goal (its name, or code)', kind: 'expr', default: 'game.uiItem' }],
    toCode: (a) => `if (!game.claimGoal(${ex(a.name, "''")})) return; // stop here`,
  },
  {
    id: 'claimIdle', category: 'Progress', label: '🏕 Claim idle rewards ×{times}',
    params: [{ key: 'times', label: 'Times (2: double)', kind: 'expr', default: 1 }],
    toCode: (a) => `if (!Object.keys(game.claimIdle(${ex(a.times, '1')})).length) return; // stop here`,
  },
  // ---------- ⏳ cooldowns ----------
  {
    id: 'coolStart', category: 'Progress', label: '⏳ Start cooldown {name} for {hours} h',
    params: [
      { key: 'name', label: 'Cooldown (its name)', kind: 'text', default: 'Free chest' },
      { key: 'hours', label: 'Hours (0.5: half an hour)', kind: 'expr', default: 2 },
    ],
    toCode: (a) => `game.cooldown(${str(a.name || 'Free chest')}).start(${ex(a.hours, '1')} * 3600);`,
  },
  {
    id: 'ifCool', category: 'Progress', label: 'Only continue if cooldown {name} is {state}',
    params: [
      { key: 'name', label: 'Cooldown', kind: 'text', default: 'Free chest' },
      { key: 'state', label: 'It is', kind: 'choice', default: 'ready', options: [['ready', 'ready'], ['wait', 'still running']] },
    ],
    toCode: (a) => `if (${a.state === 'wait' ? '' : '!'}game.cooldown(${str(a.name || 'Free chest')}).ready) return; // stop here`,
  },
  // ---------- 🃏 picks between waves ----------
  {
    id: 'offerPicks', category: 'Progress', label: '🃏 Offer {n} picks from {table} → {into}',
    params: [
      { key: 'n', label: 'How many', kind: 'expr', default: 3 },
      { key: 'table', label: 'Random table', kind: 'table', default: '' },
      { key: 'into', label: 'Into (a game variable: a 🔁 list shows them)', kind: 'text', default: 'offer' },
    ],
    toCode: (a) => `game.vars[${str(a.into || 'offer')}] = game.offer(${str(a.table)}, ${ex(a.n, '3')});`,
  },
  {
    id: 'takePick', category: 'Progress', label: '🃏 Take pick {value}',
    params: [{ key: 'value', label: 'The pick (code: game.uiItem)', kind: 'expr', default: 'game.uiItem' }],
    toCode: (a) => `game.takePick(${ex(a.value, "''")});`,
  },
  // ---------- 🗂 pages ----------
  {
    id: 'goPage', category: 'Progress', label: '🗂 Open page {page}',
    params: [{ key: 'page', label: 'Page', kind: 'text', default: 'play' }],
    toCode: (a) => `game.goPage(${str(a.page || 'play')});`,
  },
  // ---------- 🔴 juice ----------
  {
    id: 'flyTo', category: 'Progress', label: '🪙 Fly {count} {icon} from me to UI {to}',
    params: [
      { key: 'count', label: 'How many', kind: 'expr', default: 6 },
      { key: 'icon', label: 'Emoji', kind: 'text', default: '🪙' },
      { key: 'to', label: 'To the UI piece (its name)', kind: 'text', default: 'Coins' },
    ],
    toCode: (a) => `game.fly(${str(a.icon || '🪙')}, self.cx, self.cy, ${str(a.to || 'Coins')}, ${ex(a.count, '6')});`,
  },
  {
    id: 'popText', category: 'Progress', label: '➕ Pop {text} over me ({colour})',
    params: [
      { key: 'text', label: 'Words or code (“+” + damage)', kind: 'expr', default: '"+1"' },
      { key: 'colour', label: 'Colour', kind: 'color', default: '#ffd34d' },
    ],
    toCode: (a) => `game.pop(${ex(a.text, '"+1"')}, self.cx, self.y, ${str(a.colour || '#ffffff')});`,
  },
  {
    id: 'vibrate', category: 'Progress', label: '📳 Buzz {ms} ms',
    params: [{ key: 'ms', label: 'Milliseconds', kind: 'expr', default: 30 }],
    toCode: (a) => `game.vibrate(${ex(a.ms, '30')});`,
  },
  // ---------- 💾 the profile ----------
  {
    id: 'profileDo', category: 'Progress', label: '💾 Profile: {what}',
    params: [{ key: 'what', label: 'Do', kind: 'choice', default: 'save', options: [['save', 'save now'], ['reset', 'reset (start fresh)'], ['export', 'save to a file'], ['import', 'load a save file']] }],
    toCode: (a) => `game.profile.${a.what === 'reset' ? 'reset' : a.what === 'export' ? 'exportFile' : a.what === 'import' ? 'importFile' : 'save'}();`,
  },
  {
    id: 'useSlot', category: 'Progress', label: '💾 Play save slot {n}',
    params: [{ key: 'n', label: 'Slot', kind: 'expr', default: 1 }],
    toCode: (a) => `game.profile.useSlot(${ex(a.n, '1')});`,
  },
];

export const SHELL_BLOCK_HELP: Record<string, BlockHelp> = {
  buyUpgrade: { help: 'Buys an upgrade’s next level (Game tab › 🌳 Upgrade tree): paid, levelled, its bonuses counted.', more: 'It stops (nothing paid) if the upgrade is at its top, needs another first, or can’t be paid. "When an upgrade is bought" rings. With a 🌳 tree piece, its variable (picked) is the upgrade tapped.', see: ['ifUpgrade', 'setUpgradeLevel'] },
  ifUpgrade: { help: 'Goes on only if an upgrade has been bought to at least that level.', see: ['buyUpgrade'] },
  setUpgradeLevel: { help: 'Sets an upgrade’s level outright (no cost): a reward, a cheat for testing.', see: ['buyUpgrade'] },
  giveGear: { help: 'Gives a piece of gear: an item (Game tab › 🎒) at a level, owned from now (game.gear).', more: 'Gear is kept by the 💾 profile save. Its slot comes from its item type’s "slot" (Game tab › 🛡 Equipment slots).', see: ['equip', 'autoEquip'] },
  equip: { help: 'Wears a piece of gear in its slot (what was there is taken off).', more: 'A gear id (game.uiItem.id in a 🔁 list of game.gear), or an item’s name: its best piece. Its bonus counts in game.total(stat).', see: ['unequip', 'autoEquip'] },
  unequip: { help: 'Takes off what’s worn in a slot.', see: ['equip'] },
  autoEquip: { help: 'Wears the best owned piece in every slot: by a stat’s bonus, or (blank) by every bonus, then rarity and level.', see: ['equip'] },
  buyGear: { help: 'Buys a piece of gear: the item’s price (Game tab › 🎒) is paid from the wallet, then it is owned. Nothing happens if you can’t afford it.', see: ['giveGear', 'equip'] },
  upgradeGear: { help: 'Upgrades a piece of gear a level: its item’s upgrade price paid (it grows each level), its bonus bigger.', see: ['giveGear'] },
  summon: { help: 'Summons 1 or 10 from a summon (Game tab › 🎰 Summons): its free one if it’s ready (×1), else paid. What came is gear.', more: 'game.summoned is what came (item names): show them in a 🔁 list. It stops if it can’t be paid.', see: ['giveGear'] },
  addUse: { help: 'Counts uses of an item (a kill with it) toward its next level in the collection (its "collect" counts).', more: 'game.useLevel(item) is its level; game.useNext(item) its { have, need } for a 📊 bar. Its level going up rings "When an item levels up".' },
  startLevel: { help: 'Starts a level (Game tab › 🗺 Levels): it has to be open, its cost (energy) is paid, its room is gone to.', more: 'Blank: the level the picker shows (game.levelAt). It stops (with "Not yet!") when it’s locked or can’t be paid. game.levelNow is the level being played.', see: ['finishLevel', 'levelPick'] },
  finishLevel: { help: 'The level being played is over: won or lost, the wave reached. Its rewards and every chest reached (the first time) are given.', more: 'game.lastResult has what was given ({ won, wave, rewards, lines }) for a results screen. Won, the next level opens.', see: ['startLevel'] },
  levelPick: { help: 'Moves the level picker to the next level, the one before, or the furthest open (game.levelAt).', see: ['startLevel'] },
  goalAdd: { help: 'Counts toward the daily goals with that counter (defeat 50, win 3).', see: ['claimGoal'] },
  claimGoal: { help: 'Claims a daily goal that’s done today: its reward is given (once a day).', see: ['goalAdd'] },
  claimIdle: { help: 'Claims the idle rewards (Game tab › 🏕 Idle): so much a minute while away, up to its hours. ×2 doubles them.', more: 'game.idle is what’s waiting: { minutes, amounts, ready, full }.' },
  coolStart: { help: 'Starts a cooldown by the clock (it runs while the game is closed): a free chest every 2 hours.', see: ['ifCool'] },
  ifCool: { help: 'Goes on only if a cooldown is ready (or still running).', more: 'game.cooldown(name).text is its time left as words (1:53:57).', see: ['coolStart'] },
  offerPicks: { help: 'Picks some different entries from a random table into a list: three upgrade cards to choose from between waves.', see: ['takePick'] },
  takePick: { help: 'Takes a pick into the run: an item’s bonus counts in the totals until the level is over.', see: ['offerPicks'] },
  goPage: { help: 'Opens a page (a 🗂 tab bar’s): pieces with “Only on page” show on theirs.' },
  flyTo: { help: 'Makes coins (any emoji) fly from this node to a piece of UI: rewards into their counter.', see: ['popText'] },
  popText: { help: 'Pops some words or a number up over this node and floats them away: +1, -58, CRIT!', see: ['flyTo'] },
  vibrate: { help: 'A short buzz on a phone that can -- unless the player turned vibration off (game variable vibrateOn false).' },
  profileDo: { help: 'The 💾 profile save: save now, reset (start fresh), or to and from a save file.', more: 'The profile is on in Game tab › 💾 Profile save: every 💾 variable, the currencies, upgrades, gear, levels and goals in one save, kept as they change.' },
  useSlot: { help: 'Plays another save slot (the game starts again in it).', see: ['profileDo'] },
};
