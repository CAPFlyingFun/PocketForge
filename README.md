# ⚒️ PocketForge

A game maker you can use **on your phone** — drag-and-drop blocks *and* real code — that keeps working **with no signal**.

**Open it:** https://capflyingfun.github.io/PocketForge/

## Use it offline

- **Home Screen app:** open the link above once while online → Share → **Add to Home Screen**. After that it opens with no signal (a service worker keeps a copy on your phone and updates it whenever you're online).
- **Single file:** download **PocketForge.html** (File › *Download PocketForge.html*, or from the site at `/PocketForge.html`), keep it in Files, and open it in Edge or Safari any time.

## How it works

| Thing | What it is |
|---|---|
| **Objects** | The things in your game (Player, Bug, Wall) |
| **Events** | *When* something happens — every frame, every N seconds, tapped, touching another object… |
| **Blocks** | *What* happens — move, create, add score, beep, game over |
| **Code** | Every block is real JavaScript. See it in the **</> Code** tab, add a **Custom code** block, or turn a whole event into code |

- **File › Save project** → `MyGame.pocketforge.zip` (your real save — `project.json` + `assets/`)
- **File › Open project** ← a `.zip`
- **File › Export game** → one `.html` file anyone can play offline (great for demos in the repo)
- **File › Import 3D model (.glb) → sprites**: renders any glTF model (Meshy, CCBS, Blender…) into a sprite sheet — 1/4/8 directions × its animations — and makes an object that picks the right direction from its angle. Keeps the .glb for re-rendering (and 3D mode later). Supports meshopt-compressed models; not Draco/KTX2 yet.
- **File › Live 3D models**: any .glb (Meshy, the fire ants, Blender…) or the Character Builder's female / male bodies, drawn live every frame — any direction, its own animations, and rigged humans walk, run and stand by themselves (the Character Builder's walk). Lighter copies (50% to 1% of the triangles) are picked by size on screen; off-screen models aren't drawn. Keep a model **on this device** (My models: once, every project, offline), **inside the project**, or **from the web each time** (one-time). Saved .zips carry device-only models; exported games carry every model they use.
- **Character Builder characters, live** (File › Live 3D models): import a CCBS export (.json/.zip), or pick a character saved in the Character Builder on this device (same website). The builder's own Character Room runs her out of sight — clothes, cloth tee, skirts, belly, hair, face, breathing — exactly as Galaxy Defenders runs its heroine; she walks when she moves and stands when she stops. Her bodies and pictures come from the builder's site and the service worker keeps them on the device. Each copy runs a whole room: best for main characters.
- **CCBS Lite** (File › Live 3D models › ＋ New female / ＋ New male, or any imported character): customize a Character Builder character right in PocketForge — hairstyle, hair colour, eye colour, his facial hair, a painted outfit (with its card pictures), belly, bust and pregnant. Painted outfits only: no cloth to simulate. The Character blocks (Wear outfit, Set belly, Set bust size, Pregnant, Set hairstyle, Set hair colour, Set eye colour, Set facial hair) change them while the game plays.
- **Collision masks** (Object tab › 🎯 Collision mask), like GameMaker's: Box or Ellipse (shrink and move the rectangle), Precise (this frame: the art's real edges, a live 3D model's exact pose) or Precise (all frames: one steady shape). Masks turn and flip with the art. Game tab › Show collision masks draws them in red while playing.
- **Variables** (Object tab › 📦 Variables, Game tab › 🌍 Game variables), like GameMaker's Variable Definitions: starting values, or 🎲 a random number between a min and a max rolled for each copy. Other objects read them with `game.varOf("Player", "hp")` (its starting value if there's no Player yet) and set them with `game.setVarOf`. 🎲 on any number box makes it `irandom(min, max)` / `random(min, max)`. Blocks: random number, game variables, set on every copy, and *Only continue if X ≤ / < / = / ≠ / ≥ / > Y*.
- **Layers** (Object tab › Layer, or *Move to layer* / `self.layer`): higher numbers are drawn on top.
- **Game tab › 3D view**: side (platformer), ¾, high angle or top-down for every live 3D model at once; each box is reshaped to what the camera sees.
- **🚪 Rooms (levels)**: the room picker at the left of the scene toolbar, and ⋯ for a new room, copy, rename, background colour, order and delete. ▶ Play starts in the room you're looking at; an exported game starts in the first. Blocks: Go to room, Next room, Restart this room, You win (next room, or the win screen in the last), Save game, Erase saved game; event: When a room starts. Rooms change behind a short fade, so a character's changes happen out of sight.
- **🔁 Persistent and 💾 saved**: an object can keep going between rooms (place, variables, size, a character's belly and outfit); any variable can be 💾 saved on the device; a Character Builder character can remember her changes between plays; the score and the last room reached can be saved (Game tab, with Erase saved game).
- **🎬 Transitions** (Room ⋯ › Transition into this room, or per Go to room / Next room block): fade, wipe, circle (iris), slide, zoom, crossfade or cut; colour, time and hold.
- **💬 Stories** (Game tab): captions and dialogue in a box at the bottom — speaker, typed-out text, a picture or a live 3D character close up beside it; paused (tap to go on) or running. Blocks: Play story, Say; event: When a story ends.
- **🧍 Idle motion** (a live model's settings, or per story line): sway, bob, breathe, lean and look around, each with an amount, and a speed; eases out as it moves.
- **🎨 Make my own (CCBS Lite)**: a painted outfit from any of the builder's styles — top, bottom, one-piece (the catsuit and its chest cutout, swimsuit, leotard), legwear — each in a colour and fabric.
- **Samples**: File › Load sample › Ant Bag Battle — buy ants, drag one onto another to merge them (🐜 → 🐞 → 🪲 → 🦗 → 🦂), and the commander throws them at waves of spiders. All blocks and Custom code to change.
- **Feature demos**: File › 🧪 Load sample: Feature demos — seven short rooms, one for each newer feature: 🔊 sounds, ⏰ alarms + ✨ particles, 🛤 a path, 🧩 parents, 🧱 tiles + 🎥 a following camera, 🧊 a 3D room with ⛰ terrain, and 💬 a story. Tap ➡️ for the next room. Every part is made of blocks, so open any object to see how it works.
- **🐜 Ant Farm**: File › 🐜 Load sample: Ant Farm — TRADDOMIUM's 3D worker ants and winged queen, walked by Bug motion. The queen raises a worker when the colony has 3 food (at most 30, and not while the game is slow); workers fetch food, bite off a piece and carry it home. Tap to drop food.
- **🐜 Bug motion** (a live 3D model's panel): an insect's 6 legs (tripod gait) or a spider's 8 walk by the model's own skeleton, found by where its bones are (no names needed); antennae sway, jaws bite and feed, head scans, gaster bobs, wings fold or beat — a slider each. Blocks: Bite, Hold jaws open, Feeding (`self.bite()`, `self.jaws`, `self.feeding`). File › 3D model › presets: TRADDOMIUM's worker ant, winged queen and aphid.
- **📋 Lists**: a variable can hold a list (the 📋 button beside it). Lists blocks: add, remove, remove item #n, set item #n, pick a random item (keep it or take it out), shuffle, sort, empty, only continue if … is in the list, and **For each … End for each** (with Skip to the next item). Code: `game.listOf('bag', self)`, `pick(list)`, `shuffle(list)`, `game.takeFrom(list, 1)`. Text blocks show a list's items with `{bag}`.
- **🎲 Random tables** (Game tab): named entries with weights and their chances, and 🎲 Try it. Blocks: Pick from…, Pick and add to a list, Make what it picks, Set a weight while playing. Code: `pickFrom('Summon')`, `game.setWeight(…)`, `game.pickWeighted(list, weights)`. Demo: Feature demos, room 7.
- **🧩 Shapes**: footprints of cells (1×1, 1×2, L, T, any you draw in Game tab › 🧩 Shapes). A shape is text, `XX/X.`, so variables, lists and random tables hold them. Blocks: Set to shape, Pick a random shape, Turn, Flip, Only continue if it has N cells, Draw shape. Code: `game.shape('L')` (.cells, .w, .h, .count, .text), `game.turnShape`, `game.flipShape`, `draw.shape`. Demo: Feature demos, room 8.
- **🔲 Grids**: any object can be a board (its 🔲 Grid card: columns, rows, cell size; tap cells to make them open, 🔒 locked or missing). Any object can be a piece on one, with a 🧩 shape: it keeps its own events, variables and picture. Built in: drag with snapping and a green / gold / red outline, swap, slide home, a merge lands where it was dropped, tap to turn. Events: picked up, dropped, dropped on another piece, a drop that didn't fit, a piece dropped on this (a trash can), a piece lands on this board, a cell tapped. Grids blocks: make on a board (a spot, the first or a random free one, or what a 🎲 table picks), only continue if it has room, move / turn / reshape me, take me off, open / lock a cell, open an area shape, only continue if a cell is…, For each piece touching me. Code: `game.spawnOnGrid`, `self.neighbours`, `game.addArea`… Saved in save slots. Demo: Feature demos, room 9.
- **🖼 UI tool**: design the UI right on the room, no code and no coordinates: ＋ 🔤 Text, 📊 Bar, ▭ Panel, 🖼 Picture, each 📌 pinned to the screen (any corner or edge, clear of the notch: 📱 Notch shows where it is), 🗺 at a place in the room, or 🔗 on an object (on every copy of it: one health bar for every enemy, bound to its own hp and maxHp). Tap to select, drag to move, pull the corner to resize; a ▭ panel holds pieces put inside it (they move, show and hide with it); layers for what's drawn over what; hidden as the game starts, or shown only while some code is true; any setting worked out as it plays (colour, how solid, size, picture, text). 👁 Preview sliders and the variables' starting values show it while you design, and never change the game. It draws by itself as the game plays; blocks 🖼 Show / hide UI and Set UI's…, and code `game.ui('Pause').show()`, `game.ui('Health', self).set('colour', '#f00')`. Kept in the room (`room.ui`) and the object (`object.ui`); old projects have none. Demo: Feature demos, room 12.
- **🎒 Items, ⚗️ recipes, 💰 currencies** (Game tab): item types (emoji, rarity, tags, numbers like attack 3, what two of it merge into, its shape on a grid, its price and sell price); recipes (what items make together: merged from two pieces, or crafted from a list; a need can be "#tag" for any item with the tag); currencies (food, EXP…: each a game variable with a start and a most). An item is its name everywhere -- in lists, on copies. Blocks 🎒 Items (numbers, info, tags, merge, merge pieces on a grid, craft, earn, pay, buy, sell); code `game.item`, `game.stat`, `game.mergeOf`, `game.craft`, `game.earn`, `game.spend`, `game.buy`, `game.sell`. Demo: Feature demos, room 14.
- **⏲ Timers and 🔀 state machines**: a timer by its name -- a copy's own (a cooldown) or the game's (a wave, a daily reward) -- started, paused, resumed, reset, stopped; it can repeat, and a game timer can go on ⏳ while the game is closed (by the clock; it rings for each time it ran out, up to 100). Event "⏲ When timer … runs out"; blocks Start timer, Pause/Resume/Reset/Stop timer, Read a timer (how far along, seconds left, running), Only continue if timer is ready / running / paused / done. A copy's state: "🔀 Go to state", "Only continue if its state is … (for at least N s)", and events "When it enters state …", "Every frame in state …", "When it leaves state …". Code: `game.timer('Build').start(30, { repeat: true, offline: true })`, `.progress`, `.left`; `game.setState(self, 'attack')`, `self.state`, `self.stateTime`. Demo: Feature demos, room 15.
- **🖼 UI tool, stages 2–5**: 👆 a piece can take touches (before anything else in the game, the top layer first): events on any object -- 👇 When UI … is pressed, 👆 tapped, ✊ held, 🎚 changes (⚡ in the piece's settings adds one); a piece can take every tap on it (a menu) or ⏸ make the game wait while it shows (a pause menu, a shop). 🎚 Widgets: slider, ☑ checkbox, ▾ dropdown (opens upward near the bottom), each setting a variable; 📜 scroll boxes. ▦ Layout: a panel, ⬚ group or scroll box places what's inside it in a row, a column or a grid (gap, padding, columns). 🔁 Repeat: what's inside a container made once for each item of a list (`{item}`, `{index}`; `game.uiItem` in its events) -- a shop or an inventory with no coordinates. ⭐ Templates: ⭐ Make a template from any piece, with inputs (value, max), place it anywhere (on every copy of an object, each with its own hp and maxHp), ✏️ edit it once and every place changes. Demo: Feature demos, room 13 (a shop that pauses the game, settings, a template health bar).
- **📊 Bars, 🔤 text, ▭ panels, 🖼 pictures**: Draw blocks for a 📊 Bar in any style (bar, pill, ring with a gap, half ring, hearts / pieces, an emoji or picture that fills up, a 🧩 shape that fills up) with a low colour, a 📉 lag trail, a number on it, a border and a direction; 🔤 Text with a size, font, weight, alignment, outline, shadow, wrapping and turning; ▭ Panels (rounded, or a picture stretched 9-slice); 🖼 Pictures and emoji. Each goes over me, at a place, or 📌 pinned to a corner or edge of the screen, kept clear of the notch and home bar. Code: `draw.bar(x, y, w, h, hp, maxHp, { kind: 'ring', … })`, `draw.text(t, x, y, { size, font, align… })`, `draw.panel`, `draw.image`, `draw.icon`, `draw.anchor('tr', 12, 12, w, h)` (`uiDraw.ts`, shared with the coming UI designer). The old bar and text blocks draw as they did. Demo: Feature demos, room 11.
- **🎯 Aiming**: blocks to face the finger or the nearest of an object (a range, a steady turn speed, and a SMOOTH lerp % that slows as it lines up), only continue if aimed, and 🔫 shoot where it faces (speed, spread, from the barrel's end). Code: `self.aimAt`, `self.shoot`, `game.pointDirection`, `game.lerp`, `game.lerpAngle`, `game.angleDifference`. Demo: Feature demos, room 10.
- **ℹ️ Block help**: every block has a one-line explanation in the block picker and under it when opened, and an ℹ️ page: when to use it, its boxes, the blocks that go with it, and the code it makes (with a copy button).
- **＋ Block picker**: sections that fold (GAME, LOGIC, WORLD, SYSTEM; big ones split into small groups like Move › Aim & shoot), a coloured bar and a count each, ⭐ favorites (hold a block) and 🕘 recent at the top, 👋 Start here for a new maker, section chips across the top held upright and a rail down the side held sideways, one line a block (tap for its help, tap again to add), and 🔍 search through names and help. What's open is remembered on the device.
- **▸ Folding inspector**: every card (Name & look, Variables, Grid, Collision mask; on the Game tab Sounds, Stories, Tables, Shapes, Game variables) folds to its title, and every event folds to one line with its block count (Fold all / Open all). A card in use starts open; an object with many events starts folded. Remembered on the device, never in the project.
- **📱 Upright layout**: held upright, tabs at the bottom in thumb reach (🚪 Room, 📦 Objects, 🧩 Events, ⚙️ Game), one screen at a time. On 🚪 Room the inspector is a pane under the room you pull up or down (peek, half, full: drag its handle, or tap it), and the room shrinks to fit above it. Held sideways, the docks are as they were. Kept on the device.
- **📂 Asset tree and layouts**: the left panel is a folding asset tree (like GameMaker's asset browser) of every kind of asset: 📦 Objects, 🚪 Rooms, 🔊 Sounds, 🖼 Images, 🎲 Random tables, 🧩 Shapes, 💬 Stories (and 🌍 Game variables). One folder system for all of them (`assetTree.ts`; a new kind of asset only hands it its items): 📂 empty folders and sub-folders, ⋯ on a folder to add a sub-folder, rename, move or delete it (what's in it goes up a level, never deleted), HOLD an asset or folder for 📁 Move to folder…, or keep holding and DRAG it onto a folder (or onto its kind's title for the top), and 🔍 search by name or folder. Folders are kept in the project by each asset's stable ID (`project.tree`), and nothing in a game reads them, so moving or renaming a folder can't break a reference. Sideways or on a computer, the ⚖️ / 🔨 / 🧩 button (or View) picks Even, Build (big room) or Code (wide inspector).
- **👣 Walking by its legs** (a live 3D model's panel): its legs set its stride (a person's leg length, a bug's leg reach, a model's own walk measured by its feet) and its size scales it — bigger models take bigger steps. The 👣 Walk blocks (Walk toward…, Walk …°, Walk with joystick; walk or run) move it at stride × steps a second, so its feet never slide; sliders for Animation speed and Stride (`self.walkSpeed`, `self.walkToward('Food', 'run')`). Blocks with a speed number still work: the steps keep up with the ground covered.
- **⏱ FPS**: `game.fps`, `game.fpsAverage`, `game.fpsLow`; Game tab › Show FPS; events When FPS drops below N / is back above N; blocks Only continue if FPS is…, Only continue if there are fewer than N…; ⏬ Automatic quality (`game.quality`: lighter particles and 3D models while slow).
- **🖌 Draw** events (in the room / on the screen): bars, text, boxes, circles, lines (`draw.bar`, `draw.text`…) — a health bar over an enemy in one block.
- **❤️ Lives & health** (hearts and a bar at the top, events when they run out), **🎞 Glide** (move, grow, fade with an ease), **🗺 Minimap**, **⌨️ Ask** the player to type, **💾 Save slots** (the whole game, `game.saveSlot(1)` / `loadSlot(1)`).
- **📌 Stays on the screen**: an object's checkbox (GameMaker's Draw GUI) — placed where it is on the screen, over the room; the camera doesn't carry it away, in 2D or 3D. For buttons and panels.
- **New blocks**: Walk with joystick, Jump (if standing on a solid tile), Text at the top, Turn the 3D camera.
- **⤢ Scale** (scene toolbar): drag a placed copy to make it bigger or smaller — width and height linked 🔗 or separate — or type W / H in %; the selected copy's corner handle resizes it with ✋ Move too. Each copy keeps its own size in the game (like GameMaker's image_xscale / image_yscale in the room).
- **File › Import sprite sheet (.zip)**: a `.pfsprite.zip` (`sprite.json` + `sheet.png`) — e.g. from the Custom Character Builder's *Sprites for PocketForge* — becomes an object with its directions and animations.
- **🔍 Code help**: autocomplete in every code box (self./game. functions, your variables, objects, rooms, sounds, paths and tiles in quotes) and a search over every function, block, event and your own things (🔍, Ctrl/⌘+K); GameMaker names find their PocketForge versions. **↶ / ↷** undo and redo, 50 changes back.
- **🔊 Sounds & music** (Game tab): import MP3/M4A/WAV/OGG or ✨ make a sound effect; Play sound (volume, pitch, loop), Play music (crossfade), a room's own music, 🔇 mute; plays through the iPhone's silent switch.
- **🎥 Camera** (Room ⋯ › 📐 Size & camera): rooms bigger than the screen, a camera that follows, zooms and shakes; the scene zooms (pinch, wheel) and pans.
- **🧱 Tiles** (scene toolbar): paint floors and walls with emoji, colour or image tiles; an object that *Stops at solid tiles* slides along walls and lands on floors (`self.onGround`) — platformers.
- **🛤 Paths** (scene toolbar): draw a path, *Follow path* once, round again or back and forth; *When a path ends*.
- **⏰ Alarms** (Set alarm / When alarm N rings, ten each) and **⏳ Once, … seconds after it's made**.
- **✨ Particles**: *Burst of* sparks, smoke, confetti, hearts, stars, explosion, dust, bubbles, splash, leaves — or any emoji.
- **🧩 Parent objects** (Object tab › Parent): a child does its parent's events too and counts as it (touching, game.all).
- **🧊 3D rooms** (Room ⋯ › 🧊 3D…, and 🎬 3D in the scene toolbar to look round): the same room and rules seen in 3D — the room is the floor, solid tiles stand up as walls, other tiles lie on it, every object is a standing card of its picture (live 3D models move on theirs); the camera follows and orbits (`game.camera.yaw / pitch / distance`). Heights: tiles have a height (steps, platforms) or are ramps; an object set to *Stops at solid tiles* walks up steps and ramps, falls off edges and jumps (*Jump up*, `self.z`, `self.jump()`). ⛰ Terrain (scene toolbar): raise, lower, flatten and smooth the ground into hills and dips, and paint grounds (grass, meadow, dirt, path, sand, rock, snow, water, lava) — walked over in 3D, shaded in 2D; `game.groundKind(x, y)`.
- **🐞 Debug** while playing: FPS, every copy's box, the tapped copy's numbers, alarms and variables; ⏸ pause and ⏭ one frame.
- Starts with a sample, **Bug Catcher** 🐜

## Developing

```bash
npm install
npm run dev      # live editor at localhost:5173 (Export works only in the built version)
npm run build    # dist/index.html + dist/PocketForge.html (single files) + service worker
```

Pushing to `main` builds and deploys to GitHub Pages automatically (`.github/workflows/deploy.yml`).

### Code map

```
src/
  main.ts            start: editor, or play-only for exported games
  types.ts           project data shape
  blocks.ts          block library + event types (each block -> JavaScript)
  runtime.ts         the game engine that plays projects
  files.ts           save/open .zip, export .html
  collision.ts       collision masks: box, ellipse, precise per frame / all frames
  live3d.ts          live 3D models in the 2D game (load once, clone, detail levels, people walk)
  modelStore.ts      My models: .glb files kept on the device (IndexedDB)
  modelBytes.ts      where a model's bytes come from; carrying models in saves/exports
  ccbsLive/          a live Character Builder character: its hidden room (ccbsRoom) and drawing (ccbsActors)
  vendor/ccbs/       the Character Builder's walk (unchanged copy, CCBS commit 863d52e)
  sample.ts          Bug Catcher sample + blank project
  ui.ts              tiny DOM helpers (h(), menus, sheets, toasts)
  editor/
    editor.ts        layout, top bar, menus, objects list, play mode
    sceneView.ts     the scene canvas (place / move things)
    inspector.ts     Object / Code / Game tabs, block editing
    state.ts         shared editor state + autosave
    modelImport.ts   3D model (.glb) -> sprite sheet renderer (Three.js)
    liveModelPanel.ts  pick a live model + its settings
ccbs/                a copy of the Character Builder's code (never edited; ccbs/COPIED_FROM.md), alias @ccbs
public/
  sw.js              offline service worker
  manifest.webmanifest, icons
```
