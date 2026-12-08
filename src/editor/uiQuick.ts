// editor/uiQuick.ts
// ------------------------------------------------------------
// 🖼 ADD TO THE SCREEN, QUICKLY (v2.4; Joshua, 2026-12-03: "you go to UI, tap add "Text" for example… it shows a small
// room picture with like top left, top center, top right… asks if you want it fixed or can move with objects and if
// so, which one… what quick type (HP, Score, Lives, Other), and be like a quick mini tutorial setup each time").
// 🛠 Tools › UI opens a sheet of what can go on the screen: ⚡ ready-made (Score, Health bar, Lives, Coins, Timer) and
// the pieces. A text or a bar asks three quick things -- what it shows (its words, {score} and the like filled in as it
// plays), where (one of nine spots on a little room, or riding over a node), in every room or this one -- then it's
// placed and picked; everything about it can be changed after in 🔧 Inspector. The other pieces go in as before.
// ------------------------------------------------------------
import { h, sheet, toast } from '../ui';
import { changed, editRoom, state } from './state';
import { newUiNode } from '../uiNodes';
import { uid } from '../sample';
import { addUiPiece, placeTemplate } from './uiPanel';
import { openControlKits } from './controlKits';
import { roomsOf } from '../rooms';
import { tileSheet } from './shell5';
import type { ObjectDef, UiNode } from '../types';

type Pin = NonNullable<UiNode['pin']>;
type Kind = 'score' | 'hp' | 'lives' | 'coins' | 'timer' | 'other';
/** What a quick text or bar can show: its words ({name}s are filled in as the game plays), and a bar's value. */
const KINDS: Record<Kind, { icon: string; name: string; text: string; hint: string; value?: string; max?: string }> = {
  score: { icon: '🏆', name: 'Score', text: 'Score {score}', hint: '{score} is swapped for the score as it plays: “Score 12”.' },
  hp: { icon: '❤️', name: 'HP', text: 'HP {hp}', hint: '{hp} is the hp of the node it rides on (or the game’s variable hp).', value: 'hp', max: 'maxHp' },
  lives: { icon: '💖', name: 'Lives', text: '💖 × {lives}', hint: '{lives} is the lives left: “💖 × 3”.' },
  coins: { icon: '🪙', name: 'Coins', text: '🪙 {coins}', hint: 'A currency of yours, or the game variable coins (made for you if there isn’t one).' },
  timer: { icon: '⏱', name: 'Timer', text: '⏱ {time}', hint: '{time} is the time in this room, as 1:05.', value: 'game.roomTime', max: '60' },
  other: { icon: '✏️', name: 'Other', text: 'Wave {wave}', hint: 'Your own words; any variable in {braces} shows its value.', value: 'power', max: '100' },
};
/** The nine spots, as [pin, across %, down %] on the little room. */
const SPOTS: [Pin, number, number][] = [['tl', 14, 6], ['tc', 50, 6], ['tr', 86, 6], ['ml', 14, 50], ['mc', 50, 50], ['mr', 86, 50], ['bl', 14, 94], ['bc', 50, 94], ['br', 86, 94]];
const SAMPLE: Record<string, string> = { score: '12', hp: '7', lives: '3', coins: '40', time: '0:42', wave: '2' };
const shown = (text: string) => text.replace(/\{([\w$.]+)\}/g, (m, k: string) => SAMPLE[k] ?? m);

/** 🪙 The name coins are kept under: the first currency, or the game variable coins (made if missing). */
function coinsName(): string {
  const p = state.project;
  const cur = (p.currencies ?? [])[0];
  if (cur) return cur.name;
  if (!(p.globals ?? []).some((v) => v.name === 'coins')) (p.globals ??= []).push({ name: 'coins', value: 0 });
  return 'coins';
}

/** The nodes a piece can ride on: those in this room, the playable ones first. */
function ridable(): ObjectDef[] {
  const room = editRoom();
  const here = state.project.objects.filter((o) => room.scene.some((i) => i.objectId === o.id));
  return [...here.filter((o) => o.playable), ...here.filter((o) => !o.playable)];
}

/** 🖼 Add to the screen: the sheet (🛠 Tools › UI, the tree's "＋ Score, health…", the UI row's ＋ Add). */
export function openUiAdd(arrange: () => void) {
  const tpls = state.project.uiTemplates ?? [];
  tileSheet('🖼 Add to the screen', [
    { title: '⚡ Ready-made', tiles: [
      { icon: '🏆', label: 'Score', act: () => quickSetup('text', 'score') },
      { icon: '❤️', label: 'Health bar', act: () => quickSetup('bar', 'hp') },
      { icon: '💖', label: 'Lives', act: () => quickSetup('text', 'lives') },
      { icon: '🪙', label: 'Coins', act: () => quickSetup('text', 'coins') },
      { icon: '⏱', label: 'Timer', act: () => quickSetup('text', 'timer') },
      { icon: '🎮', label: 'Controls', sub: 'a kit for your game', act: () => openControlKits() },
    ] },
    { title: 'Pieces', tiles: [
      { icon: '🔤', label: 'Text', act: () => quickSetup('text', 'other') },
      { icon: '📊', label: 'Bar', act: () => quickSetup('bar', 'hp') },
      { icon: '🔘', label: 'Button', sub: 'Start, jump, pause…', act: () => add('button') },
      { icon: '🕹', label: 'Joystick', act: () => add('stick') },
      { icon: '🖼', label: 'Picture', act: () => add('image') },
      { icon: '▭', label: 'Panel', sub: 'holds pieces', act: () => add('panel') },
      { icon: '⬚', label: 'Group', sub: 'lays pieces out', act: () => add('group') },
      { icon: '📜', label: 'Scroll box', act: () => add('scroll') },
      { icon: '🎚', label: 'Slider', act: () => add('slider') },
      { icon: '☑️', label: 'Checkbox', act: () => add('check') },
      { icon: '▾', label: 'Dropdown', act: () => add('dropdown') },
      { icon: '🗂', label: 'Tab bar', sub: 'pages', act: () => add('tabs') },
      { icon: '🌳', label: 'Upgrade tree', act: () => add('tree') },
    ] },
    tpls.length ? { title: '⭐ Your templates', tiles: tpls.map((t) => ({ icon: '⭐', label: t.name, act: () => { placeTemplate(t); } })) } : null,
    { title: 'What’s there', tiles: [
      { icon: '✋', label: 'Arrange the UI', sub: 'move, size, pick', act: arrange },
    ] },
  ].filter(Boolean) as Parameters<typeof tileSheet>[1]);
}

/** A piece put in as it always was (placed, picked, its settings in 🔧 Inspector). */
function add(kind: UiNode['kind']) {
  state.viewPan = false; state.tool = 'ui'; state.tab = 'object';
  if (state.uiAddTo === 'follow') state.uiAddTo = 'screen';
  addUiPiece(kind, newUiNode);
}

/** 🔤 📊 A text or a bar's three quick questions, then it's placed. */
export function quickSetup(piece: 'text' | 'bar', first: Kind, startText?: string) {
  const nodes = ridable();
  const st = {
    kind: first as Kind,
    text: startText ?? (first === 'coins' ? `🪙 {${coinsName()}}` : KINDS[first].text),
    value: KINDS[first].value ?? 'hp', max: KINDS[first].max ?? 'maxHp',
    spot: (first === 'lives' || first === 'coins' ? 'tr' : 'tl') as Pin,
    // (a health bar rides on the player by itself, if there's one here)
    ride: piece === 'bar' && first === 'hp' && nodes.length ? nodes[0].id : '',
    every: roomsOf(state.project).length > 1 && piece === 'text' && first !== 'other',
  };
  const kinds = h('div', { class: 'chips5' });
  const words = h('input', { class: 'qs5-words', value: st.text, oninput: () => { st.text = words.value; draw(); } }) as HTMLInputElement;
  const valueBox = h('input', { class: 'qs5-words', value: st.value, placeholder: 'value: hp, power, game.roomTime…', oninput: () => { st.value = valueBox.value.trim(); } }) as HTMLInputElement;
  const hint = h('div', { class: 'hint5' });
  const mini = h('div', { class: 'mini5' });
  const modeBox = h('div', { class: 'seg5' });
  const rideBox = h('div', { class: 'chips5' });
  const whereHint = h('div', { class: 'hint5' });
  const every = h('label', { class: 'check5' }, h('input', { type: 'checkbox', checked: st.every, onchange: (e: Event) => { st.every = (e.target as HTMLInputElement).checked; } }), ' Show it in every room') as HTMLElement;
  const kindList: Kind[] = piece === 'bar' ? ['hp', 'timer', 'other'] : ['score', 'hp', 'lives', 'coins', 'timer', 'other'];
  function draw() {
    kinds.replaceChildren(...kindList.map((k) => h('button', { type: 'button', class: 'pick5' + (st.kind === k ? ' on' : ''), onclick: () => {
      st.kind = k; st.text = k === 'coins' ? `🪙 {${coinsName()}}` : KINDS[k].text; words.value = st.text;
      st.value = KINDS[k].value ?? 'hp'; st.max = KINDS[k].max ?? 'maxHp'; valueBox.value = st.value;
      if (k === 'hp' && !st.ride && nodes.length && piece === 'bar') st.ride = nodes[0].id;
      draw();
    } }, `${KINDS[k].icon} ${KINDS[k].name}`)));
    hint.textContent = piece === 'bar' ? (st.kind === 'hp' ? 'Fills by hp out of maxHp, of the node it rides on.' : st.kind === 'timer' ? 'Fills as the seconds in this room go by, to a minute.' : 'Fills by a variable out of its most (100): type its name.') : KINDS[st.kind].hint;
    words.hidden = piece === 'bar';
    valueBox.hidden = piece !== 'bar' || st.kind !== 'other';
    // where: nine spots on a little room, or riding over a node
    const ride = nodes.find((o) => o.id === st.ride);
    mini.replaceChildren(h('span', { class: 'mini5-who' }, ride?.sprite.emoji || nodes[0]?.sprite.emoji || '🙂'));
    for (const [pin, x, y] of SPOTS) mini.append(h('button', { type: 'button', class: 'dot5' + (st.spot === pin && !st.ride ? ' on' : ''), 'aria-label': `Put it ${pin}`, style: { left: `${x}%`, top: `${y}%`, display: st.ride ? 'none' : '' }, onclick: () => { st.spot = pin; draw(); } }));
    const pv = h('span', { class: 'prev5' }, piece === 'bar' ? '▰▰▰▰▱' : shown(st.text));
    if (st.ride) { pv.style.left = '28%'; pv.style.top = '60%'; pv.style.transform = 'translate(-30%, -100%)'; }
    else { const [, x, y] = SPOTS.find((s) => s[0] === st.spot)!; pv.style.left = `${x}%`; pv.style.top = `${y}%`; pv.style.transform = `translate(${x < 30 ? '-10%' : x > 70 ? '-90%' : '-50%'}, ${y < 30 ? '20%' : y > 70 ? '-120%' : '-50%'})`; }
    mini.append(pv);
    modeBox.replaceChildren(
      h('button', { type: 'button', class: !st.ride ? 'on' : '', onclick: () => { st.ride = ''; draw(); } }, '📌 Stays on the screen'),
      h('button', { type: 'button', class: st.ride ? 'on' : '', disabled: !nodes.length, onclick: () => { st.ride = nodes[0]?.id ?? ''; draw(); } }, nodes.length ? '🔗 Moves with a node' : '🔗 Moves with a node (none here yet)'));
    rideBox.replaceChildren(...(st.ride ? nodes.map((o) => h('button', { type: 'button', class: 'pick5' + (st.ride === o.id ? ' on' : ''), onclick: () => { st.ride = o.id; draw(); } }, `${o.sprite.shape === 'emoji' ? (o.sprite.emoji || '') + ' ' : ''}${o.name}`)) : []));
    rideBox.hidden = !st.ride;
    whereHint.textContent = st.ride ? `It rides over every ${ride?.name ?? 'copy'}, wherever it goes.` : 'Tap a spot (drag it in the room after, to fine-tune).';
    every.hidden = !!st.ride || roomsOf(state.project).length < 2;
  }
  draw();
  const title = piece === 'bar' ? '📊 A bar' : '🔤 A text';
  let close = () => {};
  const body = h('div', { class: 'qs5' },
    h('div', { class: 'step5' }, h('h4', null, h('span', null, '1'), 'What does it show?'), kinds, words, valueBox, hint),
    h('div', { class: 'step5' }, h('h4', null, h('span', null, '2'), 'Where?'),
      h('div', { class: 'where5' }, mini, h('div', { class: 'where5-r' }, modeBox, rideBox, whereHint, every))),
    h('p', { class: 'hint5' }, 'Change any of it later: tap it in the room, its settings are in 🔧 Inspector.'),
    h('div', { class: 'acts5' },
      h('button', { class: 'btn', onclick: () => close() }, 'Cancel'),
      h('button', { class: 'btn play', 'data-role': 'ui-quick-add', onclick: () => { close(); place(piece, st); } }, 'Add it')));
  close = sheet(title, body);
}

/** Put the piece in: on the screen at its spot (under any already there), or riding on every copy of a node. */
function place(piece: 'text' | 'bar', st: { kind: Kind; text: string; value: string; max: string; spot: Pin; ride: string; every: boolean }) {
  const p = state.project, room = editRoom();
  const rider = st.ride ? p.objects.find((o) => o.id === st.ride) : undefined;
  const space: NonNullable<UiNode['space']> = rider ? 'follow' : 'screen';
  const list = rider ? (rider.ui ??= []) : (room.ui ??= []);
  const base = piece === 'bar' ? (st.kind === 'hp' ? 'Health bar' : st.kind === 'timer' ? 'Timer bar' : 'Bar') : KINDS[st.kind].name;
  let name = base; for (let k = 2; list.some((x) => x.name === name); k++) name = `${base} ${k}`;
  const n = newUiNode(piece, space, uid(), name);
  if (piece === 'text') {
    n.text = st.text;
    if (rider) { n.size = 16; n.w = 90; n.h = 22; n.y = -18; }
  } else {
    n.value = st.kind === 'hp' ? 'hp' : st.kind === 'timer' ? 'game.roomTime' : (st.value || 'power');
    n.max = st.kind === 'hp' ? 'maxHp' : st.kind === 'timer' ? '60' : '100';
    if (rider) n.y = -10;
  }
  if (!rider) {
    n.pin = st.spot;
    n.x = st.spot[1] === 'c' ? 0 : 12;
    n.y = st.spot[0] === 'm' ? 0 : 12;
    // (a spot already used: under the one there -- over it, at the bottom)
    const there = list.filter((x) => x.space !== 'follow' && x.space !== 'room' && !x.parent && (x.pin ?? 'tl') === st.spot).length;
    if (there) n.y += there * (n.h + 6);
  }
  list.push(n);
  // (every room: a copy of it in each of the others, at the same spot)
  if (!rider && st.every) for (const r of roomsOf(p)) if (r !== room) (r.ui ??= []).push({ ...JSON.parse(JSON.stringify(n)), id: uid() });
  // (🏆 the built-in score box off: this shows the score now -- the same words twice was the question that started this)
  let said = '';
  if (piece === 'text' && st.kind === 'score' && p.settings.showScore) { p.settings.showScore = false; said = ' · the built-in score box is off now'; }
  state.viewPan = false; state.tool = 'ui'; state.tab = 'object';
  state.uiSel = { owner: rider ? rider.id : 'room', id: n.id };
  if (rider) state.selectedObjectId = rider.id;
  changed('all');
  toast(`Added “${name}”${rider ? ` over every ${rider.name}` : st.every ? ' to every room' : ''}${said} — it’s in 🌳 In this room; tap it to change anything`, 3800);
}

