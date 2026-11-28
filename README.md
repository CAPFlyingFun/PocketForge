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
- **File › Import sprite sheet (.zip)**: a `.pfsprite.zip` (`sprite.json` + `sheet.png`) — e.g. from the Custom Character Builder's *Sprites for PocketForge* — becomes an object with its directions and animations.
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
  sample.ts          Bug Catcher sample + blank project
  ui.ts              tiny DOM helpers (h(), menus, sheets, toasts)
  editor/
    editor.ts        layout, top bar, menus, objects list, play mode
    sceneView.ts     the scene canvas (place / move things)
    inspector.ts     Object / Code / Game tabs, block editing
    state.ts         shared editor state + autosave
    modelImport.ts   3D model (.glb) -> sprite sheet renderer (Three.js)
public/
  sw.js              offline service worker
  manifest.webmanifest, icons
```
