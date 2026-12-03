// words/packs/native/events.ts
// ------------------------------------------------------------
// 📘 Native words for every event: the clause that says WHEN -- "when this is tapped", "every 2 seconds", "when it
// touches a Rock", "when the space key is pressed", "at the start", "every frame", "always"… A sentence that is only
// a clause makes the event, with no blocks; blocks said after it go in it ("when this is tapped play pop").
//
// An event's setting (blocks.ts EVENT_MAP: seconds, a node, a key, a way…) is filled by a slot whose `to` is 'param';
// a setting said by words of its own is the entry's own (target.param: "every second" is Every 1 seconds, "when
// swiped" with no way is any way). Each entry's `says` is the clause Read it back starts an event with
// (words/readBack.ts: "When this is tapped: …"), and one of its phrases reads it again.
// The node an event is on is "this" / "it": the clause never names it ("when this is tapped", not "when Ship is…").
// `tests` are clauses for the test project (its nodes, and an action Fire), each making its event and setting.
// ------------------------------------------------------------
import type { PackPart, Role, Slot, WordEntry } from '../../types';

/** A test: a clause, or a clause and the setting it gives (left out: the setting isn't said). */
type T = string | [say: string, param: string];

/** One entry of an event's words. `n` is its number for that event: kept, never reused (native/event/<type>/<n>). */
function event(type: string, n: number, e: { param?: string; phrases: string[]; slots?: Record<string, Slot>; says: string; tests: T[] }): WordEntry {
  return {
    id: `native/event/${type}/${n}`,
    target: e.param !== undefined ? { kind: 'event', type, param: e.param } : { kind: 'event', type },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map((t) => {
      const [say, param] = typeof t === 'string' ? [t, e.param] : t;
      return { say, make: param !== undefined ? { kind: 'event' as const, type, param } : { kind: 'event' as const, type } };
    }),
  };
}
/** The slot that fills an event's setting: its role, and what it is when it isn't said. */
const P = (role: Role, def?: string): Slot => (def === undefined ? { role, to: 'param' } : { role, to: 'param', default: def });

// ============================================================
// 🌱 Start & end
// ============================================================
const START: WordEntry[] = [
  event('create', 1, {
    phrases: ["when (it's|it is) (created|made|spawned)", 'when created', 'at the start', 'on create'],
    says: "when it's created",
    tests: ['when it is created', 'at the start'],
  }),
  event('destroyed', 1, {
    phrases: ["when (it's|it is) (destroyed|killed|deleted|removed)", 'when destroyed', 'when it dies'],
    says: "when it's destroyed",
    tests: ['when it is destroyed', 'when it dies'],
  }),
  event('roomStart', 1, {
    phrases: ['when [(a|the)] room starts', 'at the start of [(a|the|each|every)] room', 'when [(a|the)] level starts'],
    says: 'when a room starts',
    tests: ['when the room starts'],
  }),
  event('roomEnd', 1, {
    phrases: ['when [the] room ends', 'at the end of [the] room', 'before leaving [the] room', 'when [the] level ends'],
    says: 'when the room ends',
    tests: ['when the room ends'],
  }),
  event('gameStart', 1, {
    phrases: ['when [the] game starts', 'at the start of [the] game', 'on game start'],
    says: 'when the game starts',
    tests: ['when the game starts', 'at the start of the game'],
  }),
];

// ============================================================
// 🔁 Every frame & time
// ============================================================
const TIME: WordEntry[] = [
  event('step', 1, {
    phrases: ['every frame', '(always|constantly|all the time)', '(each|every) step'],
    says: 'every frame',
    tests: ['every frame', 'always'],
  }),
  event('stepBegin', 1, {
    phrases: ['at the start of (every|each) frame', 'every frame first', 'first thing every frame'],
    says: 'at the start of every frame',
    tests: ['at the start of every frame'],
  }),
  event('stepEnd', 1, {
    phrases: ['at the end of (every|each) frame', 'every frame last', 'last thing every frame'],
    says: 'at the end of every frame',
    tests: ['at the end of every frame'],
  }),
  event('timer', 1, {
    phrases: ['every {seconds} [seconds]', 'repeat every {seconds} [seconds]'],
    slots: { seconds: P('seconds') },
    says: 'every {seconds} seconds',
    tests: [['every 2 seconds', '2'], ['every 0.5 seconds', '0.5']],
  }),
  event('timer', 2, {
    param: '1',
    phrases: ['every second', 'once a second'],
    says: 'every second',
    tests: ['every second'],
  }),
  event('atTime', 1, {
    phrases: ["[once] {seconds} seconds after (it's|it is) (made|created)", 'after {seconds} seconds'],
    slots: { seconds: P('seconds') },
    says: "once {seconds} seconds after it's made",
    tests: [["once 2 seconds after it's made", '2'], ['after 3 seconds', '3']],
  }),
  event('alarm', 1, {
    phrases: ['when alarm {alarm} (rings|goes off)', 'when [the] alarm (rings|goes off)'],
    slots: { alarm: P('number', '0') },
    says: 'when alarm {alarm} rings',
    tests: [['when alarm 2 rings', '2'], 'when the alarm goes off'],
  }),
  event('timerDone', 1, {
    phrases: ['when [the] timer {timer} (runs out|ends|is done|finishes)', 'when [the] {timer} timer (runs out|ends|is done|finishes)'],
    slots: { timer: P('text') },
    says: 'when the timer {timer} runs out',
    tests: [['when the timer Cooldown runs out', 'Cooldown']],
  }),
  event('fpsBelow', 1, {
    phrases: ['when [the] (fps|frame rate) (drops|falls|goes) below {fps}', 'when [the] game slows down'],
    slots: { fps: P('number', '30') },
    says: 'when the FPS drops below {fps}',
    tests: [['when the fps drops below 30', '30'], 'when the game slows down'],
  }),
  event('fpsAbove', 1, {
    phrases: ['when [the] (fps|frame rate) is back above {fps}', 'when [the] (fps|frame rate) (goes|gets) back (above|over) {fps}', 'when [the] game speeds up again'],
    slots: { fps: P('number', '30') },
    says: 'when the FPS is back above {fps}',
    tests: [['when the frame rate is back above 50', '50']],
  }),
];

// ============================================================
// 👆 Touching it (finger / mouse)
// ============================================================
const TOUCH: WordEntry[] = [
  event('tapSelf', 1, {
    phrases: ['when (this|it) is tapped', 'when tapped', 'when [someone] taps (this|it|me)', "when (I am|I'm) tapped"],
    says: 'when this is tapped',
    tests: ['when this is tapped', 'when it is clicked'],
  }),
  event('pressSelf', 1, {
    phrases: ['when (this|it) is pressed [down]', 'when [a] finger (goes|touches) down on (this|it)'],
    says: 'when this is pressed',
    tests: ['when this is pressed'],
  }),
  event('holdSelf', 1, {
    // ("when held …" was read as When created -- a tower that sold itself as it was built: found playtesting)
    phrases: ['when (this|it) is held [for {seconds} [seconds]]', 'when held [for {seconds} [seconds]]', 'when [a] finger holds (this|it) [for {seconds} [seconds]]',
      'when (this|it) is (long pressed|pressed and held)', 'on [a] long press'],
    slots: { seconds: P('seconds', '0.5') },
    says: 'when this is held [for {seconds} seconds]',
    tests: ['when this is held', ['when held for 2 seconds', '2'], 'when it is long pressed'],
  }),
  event('releaseSelf', 1, {
    phrases: ['when (this|it) is (let go|released)', 'when [the] finger lets go of (this|it)'],
    says: 'when this is let go',
    tests: ['when this is let go', 'when it is released'],
  }),
  event('doubleTapSelf', 1, {
    phrases: ['when (this|it) is double [-] tapped', 'when [someone] double [-] taps (this|it)'],
    says: 'when this is double-tapped',
    tests: ['when this is double-tapped', 'when this is double tapped'],
  }),
  event('dragStart', 1, {
    phrases: ['when [a] drag on (this|it) starts', 'when (this|it) starts being dragged', 'when [someone] starts dragging (this|it)'],
    says: 'when a drag on this starts',
    tests: ['when a drag on this starts'],
  }),
  event('dragging', 1, {
    phrases: ['while (this|it) is [being] dragged', 'while dragging (this|it)'],
    says: 'while this is dragged',
    tests: ['while this is dragged'],
  }),
  event('dragEnd', 1, {
    phrases: ['when [a] drag on (this|it) ends', 'when [someone] stops dragging (this|it)', 'when [the] drag ends'],
    says: 'when a drag on this ends',
    tests: ['when a drag on this ends'],
  }),
  event('flickSelf', 1, {
    phrases: ['when (this|it) is (flicked|thrown|flung) [{dir}]', 'when [someone] flicks (this|it) [{dir}]'],
    slots: { dir: P('direction', 'any') },
    says: 'when this is flicked [{dir}]',
    tests: ['when this is flicked', ['when this is flicked up', 'up']],
  }),
  event('touchCancel', 1, {
    phrases: ['when [a] touch on (this|it) is (cancelled|canceled)', 'when [the] touch is (cancelled|canceled)'],
    says: 'when a touch on this is cancelled',
    tests: ['when a touch on this is cancelled'],
  }),
  event('fingerOn', 1, {
    phrases: ['when [the] (finger|mouse) (comes|moves|goes) (onto|over) (this|it)', 'when [someone] hovers over (this|it)'],
    says: 'when the finger comes onto this',
    tests: ['when the finger comes onto this', 'when the mouse moves over it'],
  }),
  event('fingerOff', 1, {
    phrases: ['when [the] (finger|mouse) (goes|moves) off (this|it)', 'when [the] (finger|mouse) leaves (this|it)'],
    says: 'when the finger goes off this',
    tests: ['when the finger goes off this'],
  }),
];

// ============================================================
// 📱 The screen
// ============================================================
const SCREEN: WordEntry[] = [
  event('tapScreen', 1, {
    phrases: ['when [the] screen is tapped', 'when [someone] taps (anywhere|the screen)', 'on [a] tap'],
    says: 'when the screen is tapped',
    tests: ['when the screen is tapped', 'when someone taps anywhere'],
  }),
  event('doubleTapScreen', 1, {
    phrases: ['when [the] screen is double [-] tapped', 'when [someone] double [-] taps [(anywhere|the screen)]'],
    says: 'when the screen is double-tapped',
    tests: ['when the screen is double-tapped'],
  }),
  event('holdScreen', 1, {
    phrases: ['when [the] screen is held [for {seconds} [seconds]]', 'when [someone] holds [down] (on|anywhere on) [the] screen [for {seconds} [seconds]]'],
    slots: { seconds: P('seconds', '0.6') },
    says: 'when the screen is held [for {seconds} seconds]',
    tests: ['when the screen is held', ['when the screen is held for 1 second', '1']],
  }),
  event('swipe', 1, {
    phrases: ['when [the screen is] swiped {dir}', 'when [someone] swipes {dir}', 'on [a] swipe {dir}'],
    slots: { dir: P('direction') },
    says: 'when swiped {dir}',
    tests: [['when swiped left', 'left'], ['when someone swipes up', 'up']],
  }),
  event('swipe', 2, {
    param: 'any',
    phrases: ['when [the screen is] swiped [any way]', 'when [someone] swipes [any way]', 'on [a] swipe'],
    says: 'when swiped any way',
    tests: ['when swiped'],
  }),
  event('twoFingers', 1, {
    phrases: ['while two fingers (pinch|turn|twist)', 'while pinching'],
    says: 'while two fingers pinch',
    tests: ['while two fingers pinch'],
  }),
  event('twoFingersEnd', 1, {
    phrases: ['when two fingers let go', 'when [the] (pinch|twist) ends'],
    says: 'when two fingers let go',
    tests: ['when two fingers let go'],
  }),
];

// ============================================================
// ⌨️ Keys & 🎮 actions
// ============================================================
const KEYS: WordEntry[] = [
  event('keyPress', 1, {
    phrases: ['when [the] {key} key is pressed', 'when [the] key {key} is pressed', 'when [someone] presses [the] {key} [key]', 'on [the] {key} key'],
    slots: { key: P('key') },
    says: 'when the {key} key is pressed',
    tests: [['when the space key is pressed', 'Space'], ['when someone presses W', 'W']],
  }),
  event('keyHold', 1, {
    phrases: ['while [the] {key} key is (held|down)', 'while [the] key {key} is (held|down)', 'while [someone] holds [down] [the] {key} [key]'],
    slots: { key: P('key') },
    says: 'while the {key} key is held',
    tests: [['while the left key is held', 'Left']],
  }),
  event('keyRelease', 1, {
    phrases: ['when [the] {key} key is (let go|released)', 'when [the] key {key} is (let go|released)', 'when [someone] lets go of [the] {key} [key]'],
    slots: { key: P('key') },
    says: 'when the {key} key is let go',
    tests: [['when the space key is released', 'Space']],
  }),
  event('actionPress', 1, {
    phrases: ['when [the] action {action} (starts|is pressed)', 'when {action} starts'],
    slots: { action: P('action') },
    says: 'when the action {action} starts',
    tests: [['when the action Fire starts', 'Fire']],
  }),
  event('actionHold', 1, {
    phrases: ['while [the] action {action} is (held|on|going)', 'while {action} is (held|on)'],
    slots: { action: P('action') },
    says: 'while the action {action} is held',
    tests: [['while the action Fire is held', 'Fire']],
  }),
  event('actionRelease', 1, {
    phrases: ['when [the] action {action} (stops|ends|is let go)', 'when {action} (stops|ends|is let go)'],
    slots: { action: P('action') },
    says: 'when the action {action} stops',
    tests: [['when the action Fire stops', 'Fire']],
  }),
];

// ============================================================
// 💥 Touching & places
// ============================================================
const PLACES: WordEntry[] = [
  event('collision', 1, {
    phrases: ['when (it|this) (touches|hits|collides with|bumps into) [(a|an|the)] {node}', 'when touching [(a|an|the)] {node}', 'on (collision|contact) with [(a|an|the)] {node}'],
    slots: { node: P('node') },
    says: 'when it touches a {node}',
    tests: [['when it touches a Rock', 'Rock'], ['when this hits the Coin', 'Coin']],
  }),
  event('touchStart', 1, {
    phrases: ['when (it|this) (starts touching|comes onto|goes into|passes through|first touches) [(a|an|the)] {node}', 'as soon as (it|this) touches [(a|an|the)] {node}'],
    slots: { node: P('node') },
    says: 'when it starts touching a {node}',
    tests: [['when it starts touching a Rock', 'Rock'], ['when this passes through the Coin', 'Coin']],
  }),
  event('touchEnd', 1, {
    phrases: ['when (it|this) (stops touching|comes off|gets off|is no longer touching) [(a|an|the)] {node}', 'once (it|this) is off [(a|an|the)] {node}'],
    slots: { node: P('node') },
    says: 'when it stops touching a {node}',
    tests: [['when it stops touching a Rock', 'Rock'], ['when this comes off the Coin', 'Coin']],
  }),
  event('bump', 1, {
    phrases: ['when (it|this) (bounces off|crashes into|knocks into|clacks against) [(a|an|the)] {node}', 'when (it|this) (bounces off|crashes into|knocks into) (anything|something)'],
    slots: { node: P('node', '') },
    says: 'when it (bounces off a {node}|bounces off anything)',
    tests: [['when it bounces off a Rock', 'Rock'], ['when this crashes into the Coin', 'Coin'], 'when it bounces off anything'],
  }),
  event('turnStart', 1, {
    phrases: ['when (its|my|this one\'s) turn (starts|comes|begins)', 'on (its|my) turn'],
    says: 'when its turn starts',
    tests: ['when its turn starts', 'on my turn'],
  }),
  event('battleWon', 1, {
    phrases: ['when the battle is won', 'when (we|you) win the battle'],
    says: 'when the battle is won',
    tests: ['when the battle is won', 'when we win the battle'],
  }),
  event('battleLost', 1, {
    phrases: ['when the battle is lost', 'when (we|you) lose the battle'],
    says: 'when the battle is lost',
    tests: ['when the battle is lost', 'when we lose the battle'],
  }),
  event('tileEnter', 1, {
    phrases: ['when it steps onto [(a|the)] tile', 'when it (steps|walks|goes) (on|onto) [the] tile {tile}', 'when it (steps|walks|goes) (on|onto) [(a|the)] {tile} tile'],
    slots: { tile: P('tile', '') },
    says: 'when it steps onto (the tile {tile}|a tile)',
    tests: ['when it steps onto a tile'],
  }),
  event('hitEdge', 1, {
    phrases: ["when it (touches|hits|reaches) the (room's|room) edge", 'when it (touches|hits|reaches) the edge [of the room]'],
    says: "when it touches the room's edge",
    tests: ["when it touches the room's edge", 'when it hits the edge'],
  }),
  event('offscreen', 1, {
    phrases: ['when it leaves the screen', 'when it goes off [the] screen', 'when it (leaves|goes out of) the room'],
    says: 'when it leaves the screen',
    tests: ['when it leaves the screen', 'when it goes off the screen'],
  }),
  event('leaveView', 1, {
    phrases: ["when it leaves the (camera's|camera) view", 'when it goes (out of view|off camera)'],
    says: "when it leaves the camera's view",
    tests: ["when it leaves the camera's view"],
  }),
  event('pathEnd', 1, {
    phrases: ['when [(a|the)] path ends', 'when [the] path {path} ends', 'when it (reaches|gets to) the end of [(its|the)] path'],
    slots: { path: P('path', '') },
    says: 'when (the path {path}|a path) ends',
    tests: ['when the path ends', 'when it reaches the end of its path'],
  }),
];

// ============================================================
// 🎞 Looks & states, 📨 messages
// ============================================================
const STATES: WordEntry[] = [
  event('animEnd', 1, {
    phrases: ['when [its] animation [{anim}] ends', 'when [the] animation {anim} (ends|finishes)'],
    slots: { anim: P('anim', '') },
    says: 'when its animation [{anim}] ends',
    tests: ['when its animation ends'],
  }),
  event('animMarker', 1, {
    phrases: ['when [its] animation reaches [the] marker [{marker}]', 'when [its] animation (reaches|hits|passes) [the] {marker} marker', 'on [the] {marker} marker'],
    slots: { marker: P('text', '') },
    says: 'when its animation reaches the marker [{marker}]',
    tests: ['when its animation reaches the marker', ['when its animation reaches the marker footstep', 'footstep']],
  }),
  event('stateEnter', 1, {
    phrases: ['when it (enters|goes into|changes to) [the] state {state}', 'when [the] state becomes {state}'],
    slots: { state: P('text') },
    says: 'when it enters the state {state}',
    tests: [['when it enters the state attack', 'attack']],
  }),
  event('stateStep', 1, {
    phrases: ['every frame in [the] state {state}', "while (it's|it is) in [the] state {state}"],
    slots: { state: P('text') },
    says: 'every frame in the state {state}',
    tests: [['every frame in the state idle', 'idle']],
  }),
  event('stateExit', 1, {
    phrases: ['when it (leaves|exits|goes out of) [the] state {state}', 'when [the] state {state} ends'],
    slots: { state: P('text') },
    says: 'when it leaves the state {state}',
    tests: [['when it leaves the state attack', 'attack']],
  }),
  event('babyKick', 1, {
    phrases: ['when [(her|the)] baby kicks', 'when [(her|the)] baby (moves|kicks her)', 'when [there is] a [baby] kick', 'when she feels [(the|a)] [baby] kick'],
    says: 'when her baby kicks',
    tests: ['when her baby kicks', 'when the baby kicks', 'when she feels a kick'],
  }),
  event('message', 1, {
    phrases: ['when it gets [the] message {message}', 'when [it] (receives|is sent) [the] message {message}', 'on [the] message {message}'],
    slots: { message: P('text') },
    says: 'when it gets the message {message}',
    tests: [['when it gets the message hit', 'hit']],
  }),
];

// ============================================================
// 🎮 Player & game
// ============================================================
const PLAYER: WordEntry[] = [
  event('gotControl', 1, {
    phrases: ['when the player takes control of (me|this|it)', "when (I'm|I am|it's|it is) controlled [by the player]", 'when [the] player switches to (me|this|it)'],
    says: 'when the player takes control of me',
    tests: ['when the player takes control of me'],
  }),
  event('lostControl', 1, {
    phrases: ['when the player stops controlling (me|this|it)', 'when [the] player switches away [from (me|this|it)]'],
    says: 'when the player stops controlling me',
    tests: ['when the player stops controlling me'],
  }),
  event('noHealth', 1, {
    phrases: ['when [the] health runs out', 'when [the] health (reaches|hits|gets to) (0|zero)', 'when [the] player runs out of health'],
    says: 'when the health runs out',
    tests: ['when the health runs out'],
  }),
  event('noLives', 1, {
    phrases: ['when [the] lives run out', 'when [there are] no [more] lives [left]', 'when [the] player runs out of lives'],
    says: 'when the lives run out',
    tests: ['when the lives run out', 'when there are no lives left'],
  }),
  event('won', 1, {
    phrases: ["when (it's|it is) won", 'when [the] (game|room|level) is won', 'when [the] player wins', 'on win'],
    says: "when it's won",
    tests: ["when it's won", 'when the level is won'],
  }),
  event('lost', 1, {
    phrases: ["when (it's|it is) lost", 'when [the] (game|room|level) is lost', 'when [the] player loses', "when (it's|it is) game over", 'on game over'],
    says: "when it's lost",
    tests: ["when it's lost", 'on game over'],
  }),
  event('storyEnd', 1, {
    phrases: ['when [(a|the)] story ends', 'when [the] story {story} (ends|finishes)'],
    slots: { story: P('story', '') },
    says: 'when (the story {story}|a story) ends',
    tests: ['when a story ends'],
  }),
];

// ============================================================
// 🖼 Draw
// ============================================================
const DRAWING: WordEntry[] = [
  event('draw', 1, {
    phrases: ['when drawing [in the room]', 'while drawing [in the room]', 'in [the] draw event'],
    says: 'when drawing in the room',
    tests: ['when drawing'],
  }),
  event('drawUnder', 1, {
    phrases: ['when drawing [in the room] under everything', 'in [the] draw under event'],
    says: 'when drawing under everything',
    tests: ['when drawing under everything'],
  }),
  event('drawGui', 1, {
    phrases: ['when drawing on the screen', 'when drawing [the] (hud|gui)', 'in [the] (draw gui|gui) event'],
    says: 'when drawing on the screen',
    tests: ['when drawing on the screen'],
  }),
];

// ============================================================
// 🧩 Grid pieces & UI
// ============================================================
const PIECES: WordEntry[] = [
  event('pickedUp', 1, {
    phrases: ["when (it's|it is) picked up", 'when picked up'],
    says: "when it's picked up",
    tests: ['when it is picked up'],
  }),
  event('dropped', 1, {
    phrases: ["when (it's|it is) dropped [in [a] new (place|spot|cell)]", 'when dropped [in [a] new (place|spot|cell)]'],
    says: "when it's dropped in a new place",
    tests: ["when it's dropped in a new place", 'when dropped'],
  }),
  event('droppedOnPiece', 1, {
    phrases: ["when (it's|it is) dropped on another piece", 'when dropped on another piece'],
    says: "when it's dropped on another piece",
    tests: ['when it is dropped on another piece'],
  }),
  event('dropFailed', 1, {
    phrases: ["when [a] drop (doesn't|does not) fit", 'when it (slides|goes) back', "when (it's|it is) dropped where it (doesn't|does not) fit"],
    says: "when a drop doesn't fit",
    tests: ["when a drop doesn't fit", 'when it slides back'],
  }),
  event('pieceDroppedOn', 1, {
    phrases: ['when [a] piece is dropped on (this|it|me)', 'when [someone] drops [a] piece on (this|it|me)'],
    says: 'when a piece is dropped on this',
    tests: ['when a piece is dropped on this'],
  }),
  event('piecePlaced', 1, {
    phrases: ['when [a] piece (lands|is placed) on (this|the) board', 'when [someone] (places|puts) [a] piece on (this|the) board'],
    says: 'when a piece lands on this board',
    tests: ['when a piece lands on this board'],
  }),
  event('cellTapped', 1, {
    phrases: ['when [a] cell [of (this|the) board] is tapped', 'when [someone] taps [a] cell'],
    says: 'when a cell of this board is tapped',
    tests: ['when a cell is tapped'],
  }),
  event('uiPress', 1, {
    phrases: ['when [the] (ui|button) {ui} is pressed', 'when [someone] presses [the] (ui|button) {ui}', 'when [the] {ui} button is pressed [down]', 'when [someone] presses [the] {ui} button'],
    slots: { ui: P('text') },
    says: 'when the UI {ui} is pressed',
    tests: [['when the button Play is pressed', 'Play']],
  }),
  event('uiRelease', 1, {
    phrases: ['when [the] (ui|button) {ui} is (tapped|let go|clicked)', 'when [someone] taps [the] (ui|button) {ui}',
      'when [the] {ui} button is (tapped|clicked|let go)', 'when [(someone|I)] (taps|tap|clicks|click) [on] [the] {ui} button'],
    slots: { ui: P('text') },
    says: 'when the UI {ui} is tapped',
    tests: [['when the button Play is tapped', 'Play'], ['when the Start button is tapped', 'Start'], ['when I tap the Shop button', 'Shop']],
  }),
  event('uiHold', 1, {
    phrases: ['while [the] (ui|button) {ui} is held [down]', 'while [someone] holds [the] (ui|button) {ui}', 'while [the] {ui} button is held [down]'],
    slots: { ui: P('text') },
    says: 'while the UI {ui} is held',
    tests: [['while the button Boost is held', 'Boost']],
  }),
  event('uiChange', 1, {
    phrases: ['when [the] (ui|slider|checkbox|dropdown) {ui} changes', 'when [someone] changes [the] (ui|slider|checkbox|dropdown) {ui}'],
    slots: { ui: P('text') },
    says: 'when the UI {ui} changes',
    tests: [['when the slider Volume changes', 'Volume']],
  }),
];

// ============================================================
// 🐚 The Game Shell's
// ============================================================
const SHELL: WordEntry[] = [
  event('upgraded', 1, {
    phrases: ['when the upgrade {upgrade} is (bought|upgraded)', 'when (an|the) upgrade is (bought|upgraded)'],
    slots: { upgrade: P('text', '') },
    says: 'when the upgrade {upgrade} is bought',
    tests: [['when the upgrade Fortify is bought', 'Fortify'], 'when an upgrade is bought'],
  }),
  event('levelUp', 1, {
    phrases: ['when the item {item} levels up', 'when (an|the) item levels up', 'when (a|the) card levels up'],
    slots: { item: P('text', '') },
    says: 'when the item {item} levels up',
    tests: [['when the item Blaster levels up', 'Blaster'], 'when an item levels up'],
  }),
  event('newDay', 1, {
    phrases: ['when [a] new day starts', 'when [the] day changes', 'at [the] start of [(a|each|every)] day', 'every day'],
    says: 'when a new day starts',
    tests: ['when a new day starts', 'every day'],
  }),
  event('refilled', 1, {
    phrases: ['when [the] {currency} comes back', 'when [the] {currency} refills', 'when [the] energy (comes back|refills)'],
    slots: { currency: P('text', '') },
    says: 'when the {currency} comes back',
    tests: [['when the stamina comes back', 'stamina']],
  }),
  event('cameBack', 1, {
    phrases: ['when the player comes back', 'when [the player] (returns|comes back) [after being away]', 'while you were away'],
    says: 'when the player comes back',
    tests: ['when the player comes back'],
  }),
];

export const EVENTS: PackPart = { entries: [...START, ...TIME, ...TOUCH, ...SCREEN, ...KEYS, ...PLACES, ...STATES, ...PLAYER, ...DRAWING, ...PIECES, ...SHELL] };
