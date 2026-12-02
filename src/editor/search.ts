// editor/search.ts
// ------------------------------------------------------------
// 🔍 SEARCH EVERYTHING: one box that finds a setting, a block, a piece of code, a node or piece of UI, a room,
// or a how-to -- and takes you there. Words in any order, the start of a word counts most.
//   openSearch('camera')     opens the overlay (the lead binds a 🔍 button and the "/" key to it)
//   searchItems('zoom')      the hits, best first (pure-ish: reads the open project, touches nothing)
// Going somewhere is the editor's job, so the lead fills `searchHooks` in (the editor's own panels).
// ------------------------------------------------------------
import { h, toast } from '../ui';
import { state, editRoom, changed } from './state';
import { BLOCKS, EVENT_MAP, EVENT_TYPES, MONEY_WORDS } from '../blocks';
import { BUILT_IN } from './codeHelp';
import { roomsOf } from '../rooms';
import type { UiNode } from '../types';

export interface SearchHit {
  group: 'Settings' | 'Blocks' | 'Code' | 'Nodes & UI' | 'Rooms' | 'Help';
  title: string;
  detail?: string;
  where?: string;
  score: number;
  go: () => void;
}

/** What going somewhere does: the editor fills these in (until it does, a hit just closes). */
export const searchHooks: {
  /** Open the Game tab with the card whose title includes this text showing (unfolded, scrolled to). */
  toGameCard?: (cardTitleIncludes: string) => void;
  /** Open the Node tab for this object, at the card whose title includes the text (if any). */
  toNodeCard?: (objectId: string, cardTitleIncludes?: string) => void;
  /** Select a UI piece: owner 'room' (the room's own UI) or an object's id. */
  selectUi?: (owner: string, id: string) => void;
  /** Show this room in the scene. */
  openRoom?: (roomId: string) => void;
  /** Show a block's help. */
  openBlockHelp?: (blockId: string) => void;
} = {};

// ------------------------------------------------------------
// 1. The settings registry (hand written; `card` is text the card's title includes)
// ------------------------------------------------------------
interface SettingDef { title: string; keywords: string; where: string; card: string; node?: boolean }
const g = (title: string, keywords: string, where: string, card: string): SettingDef => ({ title, keywords, where, card });
const n = (title: string, keywords: string, where: string, card: string): SettingDef => ({ title, keywords, where, card, node: true });

const SETTINGS: SettingDef[] = [
  // ---- Game › Game & screen
  g('Game name', 'title rename project called', 'Game › Game & screen', 'Game & screen'),
  g('Screen shape', 'landscape portrait square sideways upright orientation turn rotate', 'Game › Game & screen', 'Game & screen'),
  g('By device', 'iphone ipad pc tv this device aspect ratio 16:9 phone tablet', 'Game › Game & screen', 'Game & screen'),
  g('Width', 'screen width pixels size wide', 'Game › Game & screen', 'Game & screen'),
  g('Height', 'screen height pixels size tall', 'Game › Game & screen', 'Game & screen'),
  g('Lock the shape', 'aspect ratio keep proportion width height together', 'Game › Game & screen', 'Game & screen'),
  g('On another shape of screen', 'fit bars letterbox crop fill scale stretch exact show more ui', 'Game › Game & screen', 'Game & screen'),
  g('Background colour', 'background color game screen', 'Game › Game & screen', 'Game & screen'),
  g('Show score', 'score display hud points', 'Game › Game & screen', 'Game & screen'),
  g('Keep a best score', 'high score best record trophy saved', 'Game › Game & screen', 'Game & screen'),
  g('Score is called', 'score label name rename points coins', 'Game › Game & screen', 'Game & screen'),
  g('Show collision masks while playing', 'debug red hitbox mask', 'Game › Game & screen', 'Game & screen'),
  g('Show FPS', 'frames per second fps counter speed performance lag debug', 'Game › Game & screen', 'Game & screen'),
  g('Play sound on iPhone Silent', 'silent switch mute ringer sound ios audio', 'Game › Game & screen', 'Game & screen'),
  g('Automatic quality', 'quality fps lighter particles 3d performance lag auto', 'Game › Game & screen', 'Game & screen'),
  g('Lives', 'lives hearts extra life game over', 'Game › Game & screen', 'Game & screen'),
  g('Health max', 'health hp maximum life bar', 'Game › Game & screen', 'Game & screen'),
  g('Show a health bar', 'health bar hp hud runs out', 'Game › Game & screen', 'Game & screen'),
  g('Minimap', 'mini map radar corner overview', 'Game › Game & screen', 'Game & screen'),
  g('Save the score on this device', 'saving save score remember storage local', 'Game › Game & screen', 'Game & screen'),
  g('Start again at the last room reached', 'saving save room checkpoint continue progress', 'Game › Game & screen', 'Game & screen'),
  g('Erase saved game', 'saving delete reset clear progress save data', 'Game › Game & screen', 'Game & screen'),
  g('3D view', 'side platformer three-quarter high angle top-down camera angle models', 'Game › Game & screen', 'Game & screen'),
  // ---- Game › This room
  g('Room background', 'room colour color background level', 'Game › This room', 'This room'),
  g('Room transition', 'fade wipe change room scene between level', 'Game › This room', 'This room'),
  g('Room music', 'music song soundtrack background audio loop', 'Game › This room', 'This room'),
  g('Room 3D', 'three d 3d view room perspective walls', 'Game › This room', 'This room'),
  g('Room width', 'room size bigger scroll level wide', 'Game › This room', 'This room'),
  g('Room height', 'room size bigger scroll level tall', 'Game › This room', 'This room'),
  g('Camera follows', 'camera follow track player target', 'Game › This room › Camera', 'This room'),
  g('Camera turns', 'camera rotate north up node up turn', 'Game › This room › Camera', 'This room'),
  g('Camera zoom', 'zoom closer farther scale view', 'Game › This room › Camera', 'This room'),
  g('Camera smoothness', 'smooth ease lag follow speed', 'Game › This room › Camera', 'This room'),
  g('Camera zoom range', 'zoom min max closest out in limit', 'Game › This room › Camera', 'This room'),
  g('Camera look-ahead', 'look ahead lead anticipate frames', 'Game › This room › Camera', 'This room'),
  g('Camera start position', 'camera starts x y fixed stays put', 'Game › This room › Camera', 'This room'),
  g('Camera kept inside the room edges', 'camera edges bounds limit clamp past', 'Game › This room › Camera', 'This room'),
  g('Pinch to zoom', 'pinch two fingers zoom touch player camera', 'Game › This room › Camera', 'This room'),
  g('Two fingers to look round', 'look drag pan camera touch player', 'Game › This room › Camera', 'This room'),
  // ---- Game › Controls
  g('Joysticks', 'joystick stick thumbstick move control touch', 'Game › Controls', 'Controls'),
  g('Buttons', 'button touch screen control fire jump camera zoom pause restart mute', 'Game › Controls', 'Controls'),
  g('Add a joystick', 'new stick control', 'Game › Controls', 'Controls'),
  g('Add a button', 'new button control touch', 'Game › Controls', 'Controls'),
  // ---- Game › the other cards
  g('Sounds & music', 'sound music audio import play effects sfx', 'Game › Sounds & music', 'Sounds'),
  g('Stories', 'story dialogue captions text speech talk cutscene', 'Game › Stories', 'Stories'),
  g('Random tables', 'random table loot weighted pick chance drop', 'Game › Random tables', 'Random tables'),
  g('Item types', 'items inventory item emoji stack', 'Game › Item types', 'Item types'),
  g('Recipes', 'crafting recipe merge combine items make', 'Game › Recipes', 'Recipes'),
  g('Currencies', 'money gold coins exp food currency start most', 'Game › Currencies', 'Currencies'),
  g('Shapes', 'shape tetris pattern cells blocks xx', 'Game › Shapes', 'Shapes'),
  // ---- Game › Progress (the 🐚 Game Shell's cards)
  g('Theme', 'theme look colours colors style ui dark galaxy neutral shell token', 'Game › Progress › Theme', 'Theme'),
  g('Profile save', 'profile save slots autosave progress keep device file export import', 'Game › Progress › Profile save', 'Profile save'),
  g('Stats', 'stats attack hp crit loot power numbers bonus total', 'Game › Progress › Stats', 'Stats'),
  g('Upgrade tree', 'upgrade tree skill talent research tiers needs cost level', 'Game › Progress › Upgrade tree', 'Upgrade tree'),
  g('Equipment slots', 'equipment gear slots weapon armour armor equip wear', 'Game › Progress › Equipment slots', 'Equipment slots'),
  g('Summons', 'summon gacha draw roll banner free pull chest', 'Game › Progress › Summons', 'Summons'),
  g('Levels and worlds', 'levels worlds stages map progress stars chests waves energy', 'Game › Progress › Levels', 'Levels'),
  g('Daily goals', 'daily goals quests missions tasks reset day rewards', 'Game › Progress › Daily goals', 'Daily goals'),
  g('Idle rewards', 'idle offline away afk camp rewards while gone', 'Game › Progress › Idle rewards', 'Idle rewards'),
  g('Actions', 'action input keys keyboard gamepad fire jump bind controls', 'Game › Actions', 'Actions'),
  g('Add Fire & Jump actions', 'fire jump space enter default actions', 'Game › Actions', 'Actions'),
  g('Player control (playable)', 'playable player controls who the player controls start control switch character', 'Game › Player control', 'Player control'),
  g('Global variables', 'global variable game vars shared start value list saved', 'Game › Global variables', 'Global variables'),
  // ---- Node tab
  n('Node name', 'rename object name', 'Node › Name & look', 'Name & look'),
  n('Node look: emoji', 'emoji picture sprite icon look', 'Node › Name & look', 'Name & look'),
  n('Node look: picture', 'image sprite sheet upload art look', 'Node › Name & look', 'Name & look'),
  n('Node size', 'width height scale size w h', 'Node › Name & look', 'Name & look'),
  n('Node colour', 'color shape rect circle fill', 'Node › Name & look', 'Name & look'),
  n('Node facing', 'facing direction art points rotate angle', 'Node › Name & look', 'Name & look'),
  n('Node layer', 'layer depth draw order front behind on top', 'Node › Name & look', 'Name & look'),
  n('Node: keeps going between rooms', 'persistent carry next room', 'Node › Name & look', 'Name & look'),
  n('Node variables', 'variables vars own self start value saved', 'Node › Variables', 'Variables'),
  n('Node events', 'events when create step collision key alarm timer blocks code', 'Node › Events', 'Events'),
  n('Player control (this node)', 'playable player control keys move speed jump', 'Node › Player control', 'Player control'),
  n('Collision mask', 'collision hitbox mask box touching solid overlap', 'Node › Collision mask', 'Collision mask'),
  n('Behaviours (draggable, grid snapping…)', 'behaviour behavior behaviours preset ready made drag draggable drop hold move pick up grid snap snapping cell one per cell', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Behaviour: Bob & sway', 'bob bobbing float hover sway rock wobble idle balloon ghost boat drift look effect juice', 'Node › 🧲 Behaviours › ✨ Looks & effects', 'Behaviours'),
  n('Behaviour: Pulse', 'pulse heartbeat heart beat breathe grow shrink scale throb pop squash stretch look effect juice', 'Node › 🧲 Behaviours › ✨ Looks & effects', 'Behaviours'),
  n('Behaviour: Flash & fade', 'flash blink flicker fade in out appear disappear vanish see-through alpha hurt invincible tint look effect juice', 'Node › 🧲 Behaviours › ✨ Looks & effects', 'Behaviours'),
  n('Behaviour: Shake', 'shake shudder jitter wobble tremble vibrate hit hurt impact camera screen shake look effect juice', 'Node › 🧲 Behaviours › ✨ Looks & effects', 'Behaviours'),
  n('Behaviour: Tween', 'tween animate ease easing slide pop in grow shrink spin turn fade squish bounce yoyo ping pong loop look effect juice', 'Node › 🧲 Behaviours › ✨ Looks & effects', 'Behaviours'),
  n('Platformer character (run, jump, gravity…)', 'platformer platform jump run gravity fall mario side scroller coyote buffer double jump hop ledge land behaviour', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Platform (solid, jump-through, moving)', 'platform jump through one way moving lift elevator cloud bridge floor ledge carry ride drop behaviour', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Thinking behaviours (wander, flock, pathfinding, follow & attack)', 'ai npc wander walk roam patrol flock boids swarm school herd leader pathfinding path find a way maze route tap to move chase follow attack enemy zombie guard sight lose', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Collectible behaviour (coins, gems, power-ups)', 'collect collectible coin coins gem pick up pickup power up powerup loot treasure score currency gold magnet respawn come back ding', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Inventory behaviour (a bag of items)', 'inventory bag backpack pouch items carry hold pick up drop use capacity full merge craft loot', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Drops loot behaviour (drops, chests)', 'loot drop drops treasure chest crate reward coin gem key random chance table enemy defeated destroyed open locked bush', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Joint: hang it by a rope, pin or spring', 'joint joints rope chain string pin hinge pendulum swing spring wobble bobblehead antenna tow towed trailer hang hanging wrecking ball crane hook lantern balloon tether attach join try', 'Node › 🪢 Joint', 'Joint'),
  g('Win & lose', 'win lose won lost rules goal game over level complete next level retry stars score time survive countdown lives health enemies left reach flag base end screen', 'Game › 🏁 Win & lose', 'Win & lose'),
  n('Health & damage (hp, hurt, respawn…)', 'health hp hit points damage hurt heal die death respawn invulnerable flash health bar game over behaviour', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Auto-shooter (turret, tower…)', 'shoot shooter auto fire gun turret tower cannon bullet aim target range ammo reload spread muzzle behaviour', 'Node › 🧲 Behaviours', 'Behaviours'),
  n('Top-down movement (behaviour)', 'top down topdown walk move player joystick arrow keys wasd 4 8 ways speed slide ice face turn mirror walk idle animation wall', 'Node › 🧲 Behaviours › 🏃 Top-down movement', 'Behaviours'),
  n('Vehicle steering (behaviour)', 'vehicle car drive steer race tank gas brake reverse drift grip skid joystick arrow keys wasd crash bump wall', 'Node › 🧲 Behaviours › 🚗 Vehicle steering', 'Behaviours'),
  n('Grid board', 'grid board cells chess tiles tetris rows columns', 'Node › Grid (a board)', 'Grid'),
  n('Node shapes', 'shape cells pieces', 'Node › Shapes', 'Shapes'),
  n('Copy ID', 'id name placed copy Ship1 identifier', 'Node › This copy’s ID', 'ID'),
  n('Player prefix', 'prefix player name controlled id', 'Node › This copy’s ID', 'ID'),
  n('Physics / solid tiles', 'physics solid tiles wall bounce gravity collide', 'Node › Events', 'Events'),
];

// ------------------------------------------------------------
// 2. Help (how-to answers, shown inside the overlay)
// ------------------------------------------------------------
interface HelpDef { q: string; keywords: string; a: string }
const HELP: HelpDef[] = [
  { q: 'How do I make a joystick?', keywords: 'joystick stick move touch thumb control', a: 'Open the 🖼 UI tool, tap ＋ and choose 🕹 Joystick (or Game › 🕹 Controls › ＋ 🕹 Joystick). Place it on the screen, then in its settings pick what it does (move the player, aim, or set a variable). A game whose blocks use a joystick also gets automatic ones on the left and right of the screen.' },
  { q: 'How do I make the camera follow the player?', keywords: 'camera follow player track scroll', a: 'Game tab › 🚪 This room › 🎥 Camera › Follows: choose “the one the player controls” (or any object). Make the room bigger than the screen (Room width / height) so there is somewhere to scroll. In code: game.camera.follow = …' },
  { q: 'How do I save the game?', keywords: 'save saving progress score room device storage', a: 'Game tab › 🎮 Game & screen: tick 💾 “Save the score on this device” and 💾 “Start again at the last room reached”. A variable marked 💾 (in 🌐 Global variables or a node’s 📦 Variables) is saved too. To start fresh, use the erase button in the same card.' },
  { q: 'How do I add a button on the screen?', keywords: 'button touch screen ui fire jump pause', a: 'UI tool › ＋ › 🔘 Button (or Game › 🕹 Controls › ＋ 🔘 Button). In its settings choose its job: hold an action, turn / zoom / re-centre the camera, next player, pause, restart or mute.' },
  { q: 'How do I make a player I can move?', keywords: 'player move keys controls playable arrow wasd', a: 'Select the object, then in its 🎮 Player control card tick Playable and pick how it moves. Or add blocks to a “Every frame” event, e.g. “Move with keys”.' },
  { q: 'How do I add a score?', keywords: 'score points add coins show', a: 'Use the “Change score” block in an event (e.g. When touching the coin). Game › 🎮 Game & screen › Show score turns the score display on, and “Score is called” renames it.' },
  { q: 'How do I change rooms?', keywords: 'room level next door switch go', a: 'Use the “Go to room” block (Game category). Add rooms with the 🚪 room picker above the scene. Game › 🚪 This room sets each room’s background, transition and music.' },
  { q: 'How do I play a sound or music?', keywords: 'sound music audio play import', a: 'Import it in Game › 🔊 Sounds & music, then use the “Play sound” block. A room’s own music is set in Game › 🚪 This room › 🎵 Music.' },
  { q: 'How do I add lives and health?', keywords: 'lives health hp hearts die game over', a: 'Game › 🎮 Game & screen: set ❤️ Lives and Health max, and tick 💚 “Show a health bar”. The event “When health runs out” rings at 0.' },
  { q: 'How do I show text or a health bar on screen?', keywords: 'ui text bar panel hud label', a: 'UI tool › ＋ and pick 🔤 Text, a bar, a panel, a picture… Pieces can be pinned to a screen corner, placed in the room, or follow an object (a bar over each enemy). Their value is code, e.g. hp / maxHp * 100.' },
  { q: 'How do I make the room bigger than the screen?', keywords: 'room size scroll big level width height', a: 'Game › 🚪 This room › Room width / height (or the 2× 3× 4× wide buttons). The camera then shows a part of it, following whatever you choose.' },
  { q: 'How do I use code instead of blocks?', keywords: 'code javascript write script typing', a: 'In an event, turn a block on its ✏️ code view, or add the “Run code” block. Inside, self is this node and game is the game: self.x += 2, game.score += 1. The Code tab lists everything you can type.' },
];

// ------------------------------------------------------------
// 3. Matching
// ------------------------------------------------------------
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9.:_]+/).filter(Boolean);
/** A name as words: TapToStart, Tap_To_Start and "Tap to start" are all tap to start (camelCase and _ parted). */
const spaced = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_+/g, ' ');
/** Words a search is said with that say nothing about what's looked for ("find MY start button", "where is THE shop"). */
const SEARCH_FILLER = new Set(['my', 'the', 'a', 'an', 'is', 'are', 'where', 'whats', 'what', 'find', 'show', 'me', 'of', 'in', 'on', 'to', 'for', 'please', 'our', 'your', 'this', 'that', 'its', 'it', 'i', 'can', 'do', 'how']);
/** A UI piece's words beyond its name: its name parted into words, and the words it shows (a button's label, a text's). */
const uiWords = (u: UiNode) => `${spaced(u.name)} ${(u.text ?? '').replace(/\{[^}]*\}/g, ' ')} ${u.bar?.label ?? ''}`;

/** How well a query's words match: 0 = no (every word must be found somewhere). Title beats keywords beats the rest. */
function rate(q: string[], title: string, keywords: string, extra: string): number {
  if (!q.length) return 1;
  const tw = words(title), kw = words(keywords), ew = words(extra);
  const t = title.toLowerCase(), k = keywords.toLowerCase(), e = extra.toLowerCase();
  let total = 0;
  for (const w of q) {
    let s = 0;
    if (tw.includes(w)) s = 100;
    else if (tw.some((x) => x.startsWith(w))) s = 85;
    else if (kw.includes(w)) s = 60;
    else if (kw.some((x) => x.startsWith(w))) s = 50;
    else if (t.includes(w)) s = 40;
    else if (ew.some((x) => x.startsWith(w))) s = 30;
    else if (k.includes(w) || e.includes(w)) s = 20;
    if (!s) return 0;
    total += s;
  }
  // a title that starts with the query's first word is a better answer than one with it in the middle
  if (tw[0] && tw[0].startsWith(q[0])) total += 15;
  return total / q.length + Math.max(0, 8 - title.length / 8);
}

const stripParams = (label: string) => label.replace(/\{[^}]*\}/g, '…');

function copyText(text: string) {
  try { navigator.clipboard?.writeText(text).catch(() => { /* not allowed: ignore */ }); } catch { /* ignore */ }
  toast('Copied');
}

const uiKind: Record<string, string> = { text: 'text', bar: 'bar', panel: 'panel', image: 'picture', group: 'group', slider: 'slider', check: 'checkbox', dropdown: 'dropdown', scroll: 'scroll box', use: 'template', stick: 'joystick', button: 'button' };
function flatUi(list: UiNode[] | undefined): UiNode[] { return list ?? []; }

/** Every hit for a query, best first. An empty query gives the how-to questions and the rooms. */
export function searchItems(q: string): SearchHit[] {
  const all = words(q), kept = all.filter((w) => !SEARCH_FILLER.has(w));
  const qw = kept.length ? kept : all;
  const hits: SearchHit[] = [];
  const add = (hit: Omit<SearchHit, 'score'>, score: number) => { if (score > 0) hits.push({ ...hit, score }); };
  const empty = !qw.length;
  const p = state.project;

  // Settings
  if (!empty) for (const s of SETTINGS) {
    add({
      group: 'Settings', title: s.title, where: s.where, detail: undefined,
      go: () => { if (s.node) searchHooks.toNodeCard?.(state.selectedObjectId ?? p.objects[0]?.id ?? '', s.card); else searchHooks.toGameCard?.(s.card); },
    }, rate(qw, s.title, s.keywords, s.where));
  }

  // Blocks
  if (!empty) for (const b of BLOCKS) {
    const title = stripParams(b.label);
    add({ group: 'Blocks', title, detail: b.params.length ? b.params.map((x) => x.label).join(', ') : undefined, where: `Blocks › ${b.category}`, go: () => searchHooks.openBlockHelp?.(b.id) },
      rate(qw, title, `${b.category} ${b.id}${b.params.some((x) => x.key === 'currency') ? ` ${MONEY_WORDS}` : ''}`, b.params.map((x) => x.label).join(' ')) * 0.95);
  }

  // ⚡ Events: their names and what they're for ("long press", "sell" find ✊ When this is held -- they found nothing:
  // found playtesting)
  if (!empty) for (const et of EVENT_TYPES) {
    const title = `${et.icon} ${stripParams(et.label)}`;
    const help = EVENT_MAP[et.type]?.help ?? '';
    add({ group: 'Blocks', title, detail: help || undefined, where: 'Events › ＋ Event',
      go: () => { state.tab = 'object'; state.eventsView = true; changed('all'); toast(`⚡ ${stripParams(et.label)}: tap ＋ Event and pick it`); } },
    rate(qw, title, `event when ${et.type} ${spaced(et.type)}`, help) * 0.95);
  }

  // Code
  if (!empty) for (const it of BUILT_IN) {
    add({ group: 'Code', title: it.label, detail: it.desc, where: `Code › ${it.kind}`, go: () => copyText(it.insert) },
      rate(qw, it.label, it.insert, it.desc + ' ' + (it.example ?? '')) * 0.9);
  }

  // Nodes & UI
  if (!empty) {
    for (const o of p.objects) {
      const em = o.sprite?.shape === 'emoji' ? o.sprite.emoji ?? '' : '';
      add({ group: 'Nodes & UI', title: `${em ? em + ' ' : ''}${o.name}`, detail: 'Node', where: 'Node', go: () => searchHooks.toNodeCard?.(o.id) }, rate(qw, o.name, `node object ${spaced(o.name)}`, ''));
      // 📦 its own variables ("range" -- found by its name, and opened on the node's 📦 Variables card)
      for (const v of o.vars ?? []) {
        add({ group: 'Nodes & UI', title: `📦 ${v.name}`, detail: `${o.name}’s variable · starts at ${Array.isArray(v.value) ? 'a list' : String(v.value)}`, where: `Node › ${o.name} › 📦 Variables`,
          go: () => searchHooks.toNodeCard?.(o.id, 'Variables') }, rate(qw, v.name, 'variable var', o.name));
      }
      for (const u of flatUi(o.ui)) {
        add({ group: 'Nodes & UI', title: u.name, detail: `${uiKind[u.kind] ?? u.kind} on ${o.name}`, where: `Node › ${o.name} › UI`,
          go: () => { searchHooks.toNodeCard?.(o.id); searchHooks.selectUi?.(o.id, u.id); } }, rate(qw, u.name, `${u.kind} ${uiKind[u.kind] ?? ''} ui ${uiWords(u)}`, o.name));
      }
    }
    // 🌐 the game's variables
    for (const v of p.globals ?? []) {
      add({ group: 'Nodes & UI', title: `🌐 ${v.name}`, detail: `game variable · starts at ${Array.isArray(v.value) ? 'a list' : String(v.value)}`, where: 'Game › 🌐 Global variables',
        go: () => searchHooks.toGameCard?.('Global variables') }, rate(qw, v.name, 'variable global var game', ''));
    }
    for (const r of roomsOf(p)) for (const u of flatUi(r.ui)) {
      add({ group: 'Nodes & UI', title: u.name, detail: `${uiKind[u.kind] ?? u.kind} in ${r.name}`, where: `Room › ${r.name} › UI`,
        go: () => { if (editRoom().id !== r.id) searchHooks.openRoom?.(r.id); searchHooks.selectUi?.('room', u.id); } }, rate(qw, u.name, `${u.kind} ${uiKind[u.kind] ?? ''} ui ${uiWords(u)}`, r.name));
    }
  }

  // Rooms
  for (const r of roomsOf(p)) add({ group: 'Rooms', title: `🚪 ${r.name}`, detail: `${r.scene.length} placed`, where: 'Rooms', go: () => searchHooks.openRoom?.(r.id) },
    empty ? 1 : rate(qw, r.name, 'room level', ''));

  // Help
  for (const hp of HELP) add({ group: 'Help', title: hp.q, where: 'Help', go: () => showHelp(hp.q, hp.a) }, empty ? 0.5 : rate(qw, hp.q, hp.keywords, hp.a) * 0.9);

  const order: SearchHit['group'][] = ['Settings', 'Blocks', 'Code', 'Nodes & UI', 'Rooms', 'Help'];
  return hits.sort((a, b) => b.score - a.score || order.indexOf(a.group) - order.indexOf(b.group) || a.title.localeCompare(b.title));
}

// ------------------------------------------------------------
// 4. The overlay
// ------------------------------------------------------------
const GROUPS: ('All' | SearchHit['group'])[] = ['All', 'Settings', 'Blocks', 'Code', 'Nodes & UI', 'Rooms', 'Help'];
const MAX_SHOWN = 40;
const C = { panel: '#1a1d24', border: '#262a34', text: '#e8eaf0', dim: '#9aa0ad', accent: '#3b82f6' };

let root: HTMLElement | null = null;
let helpBox: HTMLElement | null = null;
let stayOpen = false;

function showHelp(question: string, answer: string) {
  stayOpen = true;
  if (!helpBox) return;
  helpBox.replaceChildren(
    h('div', { style: { fontWeight: '700', marginBottom: '4px' } }, question),
    h('div', { style: { color: C.dim, lineHeight: '1.4' } }, answer),
    h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: () => { if (helpBox) helpBox.style.display = 'none'; } }, 'Close answer'));
  helpBox.style.display = 'block';
}

export function openSearch(initial = ''): void {
  if (root) { (root.querySelector('input') as HTMLInputElement | null)?.focus(); return; }
  let filter: (typeof GROUPS)[number] = 'All';
  let shown: SearchHit[] = [];
  let sel = 0;
  let timer = 0;

  const input = h('input', {
    type: 'search', value: initial, placeholder: 'Search settings, blocks, code, nodes, rooms…', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
    style: { width: '100%', boxSizing: 'border-box', fontSize: '16px', padding: '12px 14px', background: '#12141a', color: C.text, border: `1px solid ${C.border}`, borderRadius: '10px', outline: 'none' },
    oninput: () => { clearTimeout(timer); timer = window.setTimeout(refresh, 60); },
  });
  const count = h('div', { style: { color: C.dim, fontSize: '12px', margin: '8px 2px 4px' } });
  const chips = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '6px 0' } });
  helpBox = h('div', { style: { display: 'none', background: '#12141a', border: `1px solid ${C.accent}`, borderRadius: '10px', padding: '10px 12px', margin: '6px 0', fontSize: '14px' } });
  const list = h('div', { style: { overflowY: 'auto', flex: '1', minHeight: '0', WebkitOverflowScrolling: 'touch' } });

  const close = () => {
    clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    root?.remove(); root = null; helpBox = null;
  };
  const run = (hit: SearchHit) => {
    stayOpen = false;
    try { hit.go(); } catch (e) { console.error(e); }
    if (!stayOpen) close();
  };
  const paintChips = () => chips.replaceChildren(...GROUPS.map((gname) => h('button', {
    type: 'button',
    style: { fontSize: '12px', padding: '4px 10px', borderRadius: '999px', cursor: 'pointer', border: `1px solid ${filter === gname ? C.accent : C.border}`, background: filter === gname ? C.accent : 'transparent', color: filter === gname ? '#fff' : C.text },
    onclick: () => { filter = gname; paintChips(); refresh(); input.focus(); },
  }, gname)));
  const paintSel = () => {
    [...list.querySelectorAll<HTMLElement>('[data-row]')].forEach((el) => {
      const on = Number(el.dataset.row) === sel;
      el.style.background = on ? '#2a3550' : 'transparent';
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
  };
  function refresh() {
    const all = searchItems(input.value);
    const pool = filter === 'All' ? all : all.filter((x) => x.group === filter);
    // best 40 overall, then shown grouped (a group's best first)
    const top = pool.slice(0, MAX_SHOWN);
    const order = GROUPS.slice(1) as SearchHit['group'][];
    shown = filter === 'All' && input.value.trim() ? [...top].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)) : top;
    sel = 0;
    count.textContent = input.value.trim() ? `${pool.length} result${pool.length === 1 ? '' : 's'}${pool.length > MAX_SHOWN ? ` (showing ${MAX_SHOWN})` : ''}` : 'Type to search · ↑ ↓ to pick · Enter to go · Esc to close';
    const rows: HTMLElement[] = [];
    let last = '';
    shown.forEach((hit, i) => {
      if (hit.group !== last) { last = hit.group; rows.push(h('div', { style: { color: C.dim, fontSize: '11px', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '10px 6px 4px' } }, hit.group)); }
      rows.push(h('div', {
        'data-row': i, role: 'button',
        style: { display: 'flex', gap: '10px', alignItems: 'baseline', padding: '9px 8px', borderRadius: '8px', cursor: 'pointer', minHeight: '24px' },
        onclick: () => run(hit),
        onmouseenter: () => { sel = i; paintSel(); },
      },
      h('div', { style: { flex: '1', minWidth: '0' } },
        h('div', { style: { color: C.text, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, hit.title),
        hit.detail && h('div', { style: { color: C.dim, fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, hit.detail)),
      hit.where && h('div', { style: { color: C.dim, fontSize: '11px', textAlign: 'right', maxWidth: '45%', flexShrink: '0' } }, hit.where)));
    });
    if (!shown.length && input.value.trim()) rows.push(h('div', { style: { color: C.dim, padding: '16px 8px', fontSize: '14px' } }, 'Nothing found. Try fewer or different words.'));
    list.replaceChildren(...rows);
    paintSel();
  }
  function onKey(e: KeyboardEvent) {
    if (!root) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (shown.length) { sel = (sel + 1) % shown.length; paintSel(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) { sel = (sel - 1 + shown.length) % shown.length; paintSel(); } }
    else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); refresh(); if (shown[sel]) run(shown[sel]); }
  }

  root = h('div', {
    'data-role': 'search-overlay',
    style: { position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.55)', zIndex: '100000', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' },
    onclick: (e: Event) => { if (e.target === root) close(); },
  },
  h('div', { style: { width: '100%', maxWidth: '560px', maxHeight: '86vh', margin: 'max(8px, env(safe-area-inset-top)) 0 0', boxSizing: 'border-box', background: C.panel, color: C.text, border: `1px solid ${C.border}`, borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' } },
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('div', { style: { flex: '1' } }, input),
      h('button', { type: 'button', 'aria-label': 'Close search', style: { background: 'transparent', color: C.dim, border: 'none', fontSize: '22px', cursor: 'pointer', padding: '4px 8px' }, onclick: close }, '✕')),
    count, chips, helpBox, list));
  document.body.appendChild(root);
  document.addEventListener('keydown', onKey, true);
  paintChips();
  refresh();
  input.focus();
  input.select();
}
