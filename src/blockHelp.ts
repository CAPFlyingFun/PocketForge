// blockHelp.ts
// ------------------------------------------------------------
// ℹ️ WHAT EACH BLOCK DOES -- PocketForge's manual, a page a block (like
// GameMaker's). `help` is the one line shown with the block (in the block
// picker and under an opened block); `more` is the longer explanation on its
// ℹ️ page: when to use it, and what to watch out for. The ℹ️ page also shows
// the code the block makes, so the blocks teach the code.
// ------------------------------------------------------------

export interface BlockHelp {
  /** One line: what it does. */
  help: string;
  /** When to use it, and what to know (a few sentences). */
  more?: string;
  /** Other blocks that go with it (their ids). */
  see?: string[];
}

const H: Record<string, BlockHelp> = {
  // ---- Move ----
  setSpeed: { help: 'Moves it every frame by these amounts: → right (− left), ↓ down (− up).', more: 'Its speed stays until something changes it, so one "When created" is enough for something that keeps moving (a bullet, a car). 0 and 0 stops it. Walls and solid tiles stop speed (unlike Move by).', see: ['setDirSpeed', 'moveBy'] },
  moveBy: { help: 'Moves it this many pixels once — every frame if it’s in an "Every frame" event.', more: 'A step, not a speed: it goes straight through walls. In "Every frame", Move by 2,0 is a steady glide to the right. For something that should be stopped by solid things, use Set speed.', see: ['setSpeed', 'jumpTo'] },
  jumpTo: { help: 'Puts it at a place at once (its top left corner).', more: 'Good for a start position, respawning, or teleporting. Positions are pixels: x across from the left, y down from the top.', see: ['jumpRandom', 'glideTo'] },
  jumpRandom: { help: 'Puts it somewhere random in the room.', more: 'Good for coins, food or enemies that should turn up anywhere.' },
  joystick: { help: 'Moves it with the on-screen joystick (or the arrow keys / WASD).', more: 'Moves it straight through walls. For a player that solid tiles should stop, use Walk with joystick.', see: ['joySpeed', 'walkJoystick'] },
  joySpeed: { help: 'Sets its speed from the joystick, so walls and solid tiles stop it.', more: '"Left & right only" is for a platformer (jumping with gravity); "all ways" for top-down and 3D.', see: ['jump2d', 'walkJoystick'] },
  jump2d: { help: 'Jumps (sets an upward speed) — only while it’s standing on a solid tile.', more: 'Needs gravity (Set gravity) and "Stops at solid tiles" on the object. Put it in "When screen is tapped" for tap to jump.', see: ['gravity', 'ifOnGround'] },
  followFinger: { help: 'Moves toward the finger (or mouse) while it’s down.', more: 'A quick way to drag a player around on a phone.' },
  moveTowardObject: { help: 'Steps toward the nearest copy of an object at this speed.', more: 'Chasing enemies, homing missiles, a pet that follows you. Put it in "Every frame". Speed is pixels a frame (at 60 frames a second).', see: ['walkToward', 'pointToObject'] },
  setDirSpeed: { help: 'Sets which way it moves (degrees: 0 right, 90 up, 180 left, 270 down) and how fast.', more: 'Like GameMaker’s direction and speed. Its picture doesn’t turn — add "Face moving direction" for that.', see: ['turnBy', 'angleFromDir'] },
  turnBy: { help: 'Turns the way it moves by some degrees (+ to the left).', more: 'In "Every frame", a steady turn makes it circle.' },
  pointToObject: { help: 'Turns the way it MOVES toward the nearest of an object (its picture stays).', more: 'For a homing shot: point at the target, then keep its speed. To turn the PICTURE (a turret), use 🎯 Face the nearest.', see: ['aimNearest'] },
  pointToFinger: { help: 'Turns the way it MOVES toward the finger, while a finger is down.', more: 'Changes direction, not the picture. To turn the picture toward the finger (a turret), use 🎯 Face the finger.', see: ['aimFinger'] },
  dirFromAngle: { help: 'Makes it move the way its picture points (and sets a speed if given).', more: 'GameMaker’s direction = image_angle: a car that drives where it faces.' },
  gravity: { help: 'Pulls it down every frame (0 turns gravity off).', more: 'For platformers and falling things. Around 0.4 feels natural. Solid tiles catch it if "Stops at solid tiles" is on.', see: ['jump2d'] },
  bounceEdges: { help: 'Bounces back when it reaches the edge of the room.', more: 'Its speed flips at the edge — a ball, a screensaver logo.' },
  wrapEdges: { help: 'Goes off one edge and comes back on the other side.', more: 'Like Asteroids or Pac-Man’s tunnel.' },
  keepInside: { help: 'Stops it going past the edges of the room.' },
  followPath: { help: 'Follows a path drawn in the room (🛤 Path tool), once, looping or back and forth.', more: '"When a path ends" rings at its end. Good for patrolling enemies, moving platforms, a bee on a flower loop.', see: ['stopPath'] },
  stopPath: { help: 'Stops following its path (it stays where it is).' },
  jump3d: { help: 'Jumps up off the floor, in a 3D room.' },
  setZ: { help: 'How high off the floor it floats, in a 3D room.' },
  aimFinger: { help: 'Turns its PICTURE toward the finger / mouse (the last tap), a few degrees a frame.', more: 'A turret, a tower, a bow: put it in "Every frame". Turn speed 0 snaps at once; 4–10 swings round like a heavy gun at a steady speed. SMOOTH is a lerp instead: each frame it closes that % of the gap, so it swings fast and slows as it lines up (15% feels soft; both together: a smooth swing that never goes faster than the turn speed). Its art should face right — or set the object’s "Art faces" to where it does (90 if it points up). Uses the last tap, so it keeps facing there after the finger lifts.', see: ['ifAimed', 'shootForward', 'aimNearest'] },
  aimNearest: { help: 'Turns its PICTURE toward the nearest of an object (within a range), a few degrees a frame.', more: 'A tower defence turret: "Every frame" → 🎯 Face the nearest Enemy, range 250. Then, in an "Every 0.5 seconds" event: 🎯 Only continue if aimed at Enemy → 🔫 Shoot Bullet. Range 0 aims at any distance.', see: ['ifAimed', 'shootForward'] },
  ifAimed: { help: 'Stops the rest of the event unless its picture points at the target (within some degrees).', more: 'So a turret only fires once it has swung round onto its target. Leave "At" blank for the finger.', see: ['aimNearest', 'shootForward'] },
  shootForward: { help: 'Makes a copy of an object at its middle, flying where its picture points.', more: 'The shot gets this speed and turns to match, so an arrow flies point first (its art facing right). Spread adds a random ± angle (a shotgun). "Ahead" starts it at the barrel’s end. Give the shot "When it leaves the screen → Destroy this" so they don’t pile up.', see: ['aimFinger', 'aimNearest'] },
  walkToward: { help: 'Walks (or runs) toward the nearest of an object at its own legs’ pace — its feet never slide.', more: 'For live 3D models: its stride comes from its legs and size, its speed from its steps a second (the 👣 card). Anything else walks at 2 px a frame.', see: ['walkDir', 'walkJoystick'] },
  walkDir: { help: 'Walks (or runs) a way (0 right, 90 up) at its own legs’ pace.' },
  walkJoystick: { help: 'Walks (or runs) with the joystick at its own legs’ pace; walls and solid tiles stop it.' },
  // ---- Looks ----
  angleFromDir: { help: 'Turns its picture to point the way it’s moving.', more: 'GameMaker’s image_angle = direction. For side-view art that would go upside down, use "Face moving direction (stay upright)".' },
  angleFromDirUpright: { help: 'Turns its picture the way it moves, mirrored instead of upside down when going left.' },
  flipToMove: { help: 'Mirrors its picture to face left or right as it moves (never rotates).', more: 'For side-view characters in a platformer.' },
  faceJoystick: { help: 'Turns its picture the way the joystick points.' },
  setAngle: { help: 'Turns its picture to an angle (0 right, 90 up).' },
  rotateBy: { help: 'Turns its picture a little more (in "Every frame": it spins).' },
  setColor: { help: 'Changes its colour (a shape’s fill, a grid piece’s tiles).' },
  setSize: { help: 'Changes its width and height (pixels).' },
  setEmoji: { help: 'Shows a different emoji.' },
  flash: { help: 'Blinks white for a moment — "I got hit!"' },
  setLayer: { help: 'Draws it on another layer: a higher layer is on top.' },
  burst: { help: 'A burst of particles: sparks, smoke, confetti, hearts, stars, an explosion…', more: 'At its middle unless you say where. Automatic quality makes bursts lighter when the game is slow.' },
  setAlpha: { help: 'How see-through it is: 100% solid, 0% gone.' },
  // ---- Objects ----
  spawn: { help: 'Makes a new copy of an object at a place.', more: 'Bullets, enemies, coins. In code it hands back the new copy: const b = game.spawn("Bullet", x, y).' },
  spawnRandom: { help: 'Makes a new copy of an object somewhere random in the room.' },
  destroySelf: { help: 'Removes this copy from the game.' },
  destroyOther: { help: 'Removes the other copy (the one touched, or dropped on).', more: 'Only inside events that have an "other": When touching, When dropped on another piece, When a piece is dropped on this, For each piece touching me.' },
  setTile: { help: 'Paints a tile at its place (or rubs one out).' },
  // ---- Score, lives, health ----
  addScore: { help: 'Adds to the score (a minus number takes away).' },
  setScore: { help: 'Sets the score to a number.' },
  addLives: { help: 'Adds lives (−1 loses one); at 0, "When lives run out" rings.' },
  setLives: { help: 'Sets the lives.' },
  addHealth: { help: 'Changes health (−10 hurts); at 0, "When health runs out" rings.' },
  setHealth: { help: 'Sets health (game.healthMax: full).' },
  // ---- Variables ----
  setVar: { help: 'Sets one of ITS OWN variables (each copy has its own).', more: 'Its variables are set in the object’s Variables card; this changes this copy’s.' },
  addVar: { help: 'Adds to one of its own variables (−1 takes one away).' },
  setVarRandom: { help: 'Sets one of its variables to a random number.' },
  setGlobal: { help: 'Sets a GAME variable (one for the whole game, shared by everything).' },
  addGlobal: { help: 'Adds to a game variable.' },
  clampVar: { help: 'Keeps one of its variables between a lowest and a highest number.' },
  setVarOf: { help: 'Sets a variable on every copy of an object.' },
  // ---- Logic ----
  ifCompare: { help: 'Stops the rest of the event unless the comparison is true.', more: 'Blocks below it run only when it’s true. To do something else when it’s false, use If … Else … End if.' },
  ifThen: { help: 'Runs the blocks under it (down to End if) only when the comparison is true.', more: 'If, then an optional Else, then End if — the blocks between are indented. "What" can be a variable’s name or code (other.name, self.x, game.count("Ant")).', see: ['elseThen', 'endIf'] },
  elseThen: { help: 'The blocks under it run when the If above was false.' },
  endIf: { help: 'Closes an If (and its Else).' },
  setAlarm: { help: 'Rings "When alarm N rings" after some seconds (once).', more: 'GameMaker’s alarms: 10 of them, each copy its own. Set it again in its own event to repeat.' },
  cancelAlarm: { help: 'Stops an alarm before it rings.' },
  ifChance: { help: 'Continues only some of the time (25% = one time in four).' },
  ifScore: { help: 'Continues only when the score is at least a number.' },
  ifVar: { help: 'Continues only when one of its variables is at most a number.' },
  ifCode: { help: 'Continues only when a bit of code is true (hp > 0, game.count("Ant") < 10).' },
  ifOnGround: { help: 'Continues only when it’s standing on something (or only when it’s in the air).' },
  ifFps: { help: 'Continues only when the frames a second are high enough (or low).', more: 'Put it in front of spawning: the game makes fewer things while it’s slow, so it catches up.', see: ['capCopies'] },
  capCopies: { help: 'Continues only while there are fewer than N of an object.', more: 'A cap: no more than 20 enemies, 6 coins on the ground.' },
  ifCount: { help: 'Continues only when the number of an object compares (under, exactly, at least…).' },
  ifSlot: { help: 'Continues only when a save slot has (or hasn’t) a save.' },
  // ---- Character ----
  ccbsOutfit: { help: 'A Character Builder character puts on an outfit.' },
  ccbsBelly: { help: 'Sets a Character Builder character’s belly (%).' },
  ccbsBellyAdd: { help: 'Grows (or shrinks) a Character Builder character’s belly.' },
  ccbsBust: { help: 'Sets a Character Builder character’s bust size.' },
  ccbsPregnant: { help: 'Turns a Character Builder character’s pregnancy on or off.' },
  ccbsHair: { help: 'Changes a Character Builder character’s hairstyle.' },
  ccbsHairColour: { help: 'Changes a Character Builder character’s hair colour.' },
  ccbsEyes: { help: 'Changes a Character Builder character’s eye colour.' },
  ccbsBeard: { help: 'Changes a Character Builder character’s facial hair.' },
  // ---- Animate ----
  playAnim: { help: 'Plays one of its animations (a sprite sheet’s, or a 3D model’s).' },
  animWhenMoving: { help: 'Plays one animation while it moves and another while it stands.' },
  setFrame: { help: 'Shows one frame of its sprite sheet and stops animating.' },
  animSpeed: { help: 'How fast its sprite sheet animates (frames a second).' },
  glideTo: { help: 'Moves smoothly to a place over some seconds, with an ease (bounce, overshoot…).', more: 'Great for menus that slide in, doors, a piece snapping into place. The game goes on while it glides.' },
  glideSize: { help: 'Grows or shrinks smoothly to a % of its own size.' },
  glideAlpha: { help: 'Fades smoothly to a % solid (0: gone).' },
  // ---- Sound ----
  beep: { help: 'A quick beep (no sound file needed).' },
  playSound: { help: 'Plays a sound from Game tab › 🔊 Sounds.' },
  stopSound: { help: 'Stops a sound that’s playing.' },
  playMusic: { help: 'Plays music, looping (one piece at a time).' },
  stopMusic: { help: 'Stops the music, fading out.' },
  setVolume: { help: 'Sets the game’s volume.' },
  // ---- Camera ----
  cameraFollow: { help: 'The camera follows something (in a room bigger than the screen).' },
  cameraTo: { help: 'Moves the camera to a place.' },
  cameraShake: { help: 'Shakes the screen — an explosion, a big hit.' },
  cameraZoom: { help: 'Zooms the camera in (2×) or out (0.5×).' },
  turnCamera3d: { help: 'Turns the 3D camera round the room.' },
  // ---- Game ----
  setHud: { help: 'The text at the top of the screen; {name} puts a variable in.' },
  message: { help: 'A message in the middle of the screen for a moment; {name} puts a variable in.' },
  gameOver: { help: 'Ends the game with a message (a tap restarts).' },
  youWin: { help: 'Wins the game with a message.' },
  gotoRoom: { help: 'Goes to another room, with a transition.' },
  nextRoom: { help: 'Goes to the next room.' },
  restartRoom: { help: 'Starts this room again.' },
  playStory: { help: 'Plays a story (Game tab › 💬 Stories): talking, choices.' },
  say: { help: 'A speech bubble over it.' },
  saveGame: { help: 'Remembers the room reached and the 💾 variables on this device.' },
  eraseSave: { help: 'Forgets the saved game.' },
  restart: { help: 'Starts the whole game again.' },
  setQuality: { help: 'Sets the quality by hand: low makes particles and 3D models lighter.' },
  askText: { help: 'Asks the player to type something (a name) and keeps the answer in a game variable.' },
  saveSlot: { help: 'Saves EVERYTHING as it is now (every copy, the score, variables, grids) in a slot.' },
  loadSlot: { help: 'Goes back to what a slot saved.' },
  // ---- Code ----
  code: { help: 'Your own JavaScript: anything the blocks can’t do.', more: 'self is this copy, game the game, other the thing touched. 🔍 in the code box finds every name, with examples.' },
  // ---- Lists ----
  listAdd: { help: 'Adds something to a 📋 list (at its end or its start).', more: 'A list is a variable with the 📋 button on. Text needs "quotes"; numbers and variables don’t.' },
  listRemove: { help: 'Takes something out of a list (the first match, or every one).' },
  listRemoveAt: { help: 'Takes out item number N (1 the first, −1 the last).' },
  listSetAt: { help: 'Changes item number N of a list.' },
  listPick: { help: 'Picks a random item of a list into a variable (keeping it in the list, or taking it out).', more: 'Take it out to deal cards from a deck: each one comes up once.' },
  listShuffle: { help: 'Mixes a list into a random order.' },
  listSort: { help: 'Puts a list in order (smallest or A first, or the other way).' },
  listClear: { help: 'Empties a list.' },
  ifInList: { help: 'Continues only when something is (or isn’t) in a list.' },
  forEach: { help: 'Runs the blocks under it (down to End for each) once for each item of a list.', more: 'Each time round, the item is in the variable you name. "Only continue" blocks inside stop the whole event; "Skip to the next item" moves on.', see: ['endForEach', 'nextItem'] },
  nextItem: { help: 'Inside For each: skips the rest for this item and goes on to the next.' },
  endForEach: { help: 'Closes a For each.' },
  tablePick: { help: 'Picks from a 🎲 random table by its weights, into a variable.', more: 'Make tables in Game tab › 🎲 Random tables. Weight 3 comes up three times as often as weight 1 — rarity is just a small weight.' },
  tablePickToList: { help: 'Picks from a 🎲 random table and adds it to a list.' },
  tableSpawn: { help: 'Makes a copy of the object a 🎲 table picks (a random enemy, a random drop).' },
  tableWeight: { help: 'Changes an entry’s weight while playing (0: it can’t come up).', more: 'A luck boost, or rarer things coming up more as the levels go on.' },
  // ---- Shapes ----
  shapeSet: { help: 'Puts a 🧩 shape (by name, or as text like XX/X.) in a variable.' },
  shapeRandom: { help: 'Picks a random shape from some names into a variable.' },
  shapeTurn: { help: 'Turns the shape in a variable a quarter.' },
  shapeFlip: { help: 'Mirrors the shape in a variable.' },
  ifShapeCells: { help: 'Continues only when a shape has fewer / exactly / at least N cells.' },
  // ---- Draw ----
  drawShape: { help: 'Draws a 🧩 shape’s cells (in a Draw event).' },
  drawBarOver: { help: 'Draws a bar over it — a health bar (in a Draw event).', more: 'Add a "Draw (in the room)" event, then this block, with its value a variable of its own (hp).' },
  drawBar: { help: 'Draws a bar anywhere (in a Draw event).' },
  drawText: { help: 'Draws text (in a Draw event); {name} puts a variable in.' },
  drawRect: { help: 'Draws a box (in a Draw event).' },
  drawCircle: { help: 'Draws a circle (in a Draw event) — a range ring round a tower.' },
  drawLine: { help: 'Draws a line (in a Draw event) — an aiming line.' },
  drawAlpha: { help: 'Makes what’s drawn after it see-through.' },
  // ---- Grids ----
  gridSpawn: { help: 'Makes a copy of an object as a piece on a 🔲 board (in a spot, or the first / a random free one).', more: 'A board is an object with its 🔲 Grid card on. The piece’s shape is the block’s, or the object’s own ("Its shape as a piece").' },
  gridSpawnFrom: { help: 'Makes what a 🎲 table picks as a piece on a board — a summon.' },
  ifGridRoom: { help: 'Continues only when a board has room for a shape.' },
  gridMoveMe: { help: 'Moves this piece to a cell (if it fits there).' },
  gridTurnMe: { help: 'Turns this piece a quarter on its grid (if it fits turned).' },
  gridShapeMe: { help: 'Gives this piece another shape (if it fits).' },
  gridTakeOff: { help: 'Takes this piece off its grid (an ordinary object again).' },
  gridSetCell: { help: 'Makes a board’s cell open, 🔒 locked or not there.', more: 'In a board’s "When a cell is tapped" event, game.cell.col and game.cell.row are the cell tapped: unlock it for coins.' },
  ifCellIs: { help: 'Continues only when a cell is open, locked, not there, empty or taken.' },
  gridAddArea: { help: 'Opens a shape’s cells on a board — new bag space in an L, a 1×2…' },
  forEachTouching: { help: 'Runs the blocks under it once for each piece touching this one ("other" is that piece).', more: 'Adjacency: a weapon touching an ant, a healer next to its friends. Close it with End for each.' },
  // ---- Bug ----
  bugBite: { help: 'A live 3D bug snaps its jaws once.' },
  bugJaws: { help: 'Holds a live 3D bug’s jaws open.' },
  bugFeed: { help: 'A live 3D bug works its jaws in small strokes (eating).' },
};

/** What a block does (null when it has no page yet). */
export function blockHelp(id: string): BlockHelp | null { return H[id] ?? null; }
