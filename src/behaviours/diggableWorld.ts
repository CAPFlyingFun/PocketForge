// behaviours/diggableWorld.ts
// ------------------------------------------------------------
// 🪏 DIGGABLE WORLD: a node with this becomes a procedurally generated, diggable grid world -- an ant farm / Terraria-lite.
// Sky on top, grass, dirt, stone and veins of ore below, caves. The node's top-left corner is the world's; its size
// is set to the world's. It draws every cell itself (square or round, outlined, ore sparkling).
//
// SETTINGS you may change: the grid (cell px, columns, rows, square / round), the seed (0 = a new one each time), how
// much of it is sky, the procedural parameters (caves, how smooth they are, ore, rock, layers) and the colours.
// DIGGING: who digs (the hero, a tag, everything), the key (hold it: digs the cell in front, ⬇ / ⬆ held digs down / up),
// a tap / click on the world (the hero, inside its reach), seconds a cell takes (dirt 1x, stone 3x, ore 2x), the brush
// (1 = one cell, 2 = 3x3 ...), reach, and whether stone can be dug at all. Bedrock (the bottom row) never can.
// FALLING DIRT: dirt and grass over a hole drops one cell at a time ("cave in").
//
// FROM OTHER NODES:  game.send('dig', world)  digs at game.vars.digX / digY (else at the sender's middle), at once.
//                    world.vars.dig(x, y)          dig the cell at that room place now (returns what was dug)
//                    world.vars.digFor(x, y, secs) dig it for that many seconds (it breaks when its time is up)
//                    game.send('reset', world)     makes the world again (a new one if the seed is 0)
// 📨 It tells this copy:  "dug" (lastDug = the material: grass / dirt / stone / ore), "ore found", "cave in".
// Variables on this copy: lastDug, digCount, oreCount (self.vars), also lastDugX / lastDugY (the cell's middle).
//
// COLLISION (how it is solid): two ways, both kept up to date as cells are dug or fall.
//   1. game.solidAt(x, y) is wrapped (once per game) to ask every world too, so anything that asks the engine "is this
//      solid?" (wander, topDown, builder, line of sight, pathing) sees an undug cell as solid, at any cell size.
//   2. 🦘 Platformer characters look at 🧱 platform NODES, not at solidAt in the cell size of the world (their tile probe
//      steps by the room's tile size). So name a node in "Solid node for 🦘 platformers" (a plain box, tick hidden or
//      leave its picture empty): the world makes copies of it as solid platforms -- the cells merged into as few
//      rectangles as it can (rows of cells joined, equal runs stacked) -- and re-merges after every dig or fall. The
//      copies are reused (a pool), so digging never creates a pile of nodes.
// GAP: the engine has no per-cell tile hook; a character that is not a platformer and does not ask game.solidAt
// (a plain "solid tiles" node moving by speed) does not feel a world. Collision is square even when cells are drawn round.
//
// The events it makes (Custom code):
//   ✨ When created        the world, the collision hook, the direct calls (self.vars.dig / digFor)
//   🔁 Every frame         digging (key / tap), falling dirt, the solid platform copies
//   🖌 Draw                every cell, its outline, ore sparkles, the crack on the cell being dug
//   📨 When it gets message  dig, reset
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';
import { DIG_LIB } from './diggableGen';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const tagsOf = (s: Settings) => text(s.tag).split(',').map((n) => n.trim()).filter(Boolean);
const gridOf = (s: Settings) => Math.round(num(s.gridSize, 24, 8, 64));
const colsOf = (s: Settings) => Math.round(num(s.cols, 30, 4, 200));
const rowsOf = (s: Settings) => Math.round(num(s.rows, 20, 4, 200));
const shapeOf = (s: Settings) => (s.cellShape === 'round' ? 'round' : 'square');
const seedOf = (s: Settings) => Math.max(0, Math.floor(num(s.seed, 0, 0, 2147483646)));
const skyOf = (s: Settings) => num(s.surfaceHeight, 0.2, 0, 0.9);
const unit = (v: Settings[string], d: number) => num(v, d, 0, 1);
const speedOf = (s: Settings) => num(s.digSpeed, 0.4, 0.01, 60);
const radiusOf = (s: Settings) => Math.round(num(s.digRadius, 1, 1, 6));
const reachOf = (s: Settings) => num(s.digReach, 96, 0, 5000);
const stoneOn = (s: Settings) => (s.canDigStone === undefined ? true : bool(s.canDigStone));
const fallingOn = (s: Settings) => bool(s.fallingDirt);
const keyOf = (s: Settings) => (s.digKey === undefined ? 'E' : text(s.digKey));
const tapOn = (s: Settings) => (s.digByTap === undefined ? true : bool(s.digByTap));
const colour = (v: Settings[string], d: string) => (/^#[0-9a-f]{3,8}$/i.test(text(v)) ? text(v) : d);
const platNode = (s: Settings) => text(s.platformNode);

function optionsCode(s: Settings): string {
  return JSON.stringify({
    cols: colsOf(s), rows: rowsOf(s), size: gridOf(s), shape: shapeOf(s), seed: seedOf(s), surfaceHeight: skyOf(s),
    caveAmount: unit(s.caveAmount, 0.35), caveSize: Math.round(num(s.caveSize, 3, 0, 6)), oreAmount: unit(s.oreAmount, 0.4),
    rockAmount: unit(s.rockAmount, 0.3), layers: s.layers === undefined ? true : bool(s.layers),
    digSpeed: speedOf(s), digRadius: radiusOf(s), canDigStone: stoneOn(s), fallingDirt: fallingOn(s),
  });
}

function createCode(s: Settings): string {
  const pn = platNode(s);
  return lines(
    `// 🪏 Diggable world: ${colsOf(s)} x ${rowsOf(s)} cells of ${gridOf(s)} px, ${shapeOf(s)}, seed ${seedOf(s) || 'random'}`,
    '{',
    `  const DW = (function () {${DIG_LIB}\n return { createWorld: dwCreateWorld }; })();`,
    `  const w = DW.createWorld(${optionsCode(s)});`,
    '  w.ox = self.x; w.oy = self.y;',
    '  self.w = w.cols * w.size; self.h = w.rows * w.size;',
    '  self.vars._dw = w;',
    '  self.vars.lastDug = ""; self.vars.digCount = 0; self.vars.oreCount = 0;',
    '  const NAMES = ["air", "grass", "dirt", "stone", "ore", "bedrock"];',
    '  const rt = self.vars._dwRt = { pool: [], fallAt: 0, lastVer: -1, lastOx: NaN, lastOy: NaN, target: null, progress: 0, caveIns: 0 };',
    '  // 📨 what a dig tells: lastDug, counts, and the messages',
    '  rt.report = (dug) => {',
    '    if (!dug || !dug.length) return dug;',
    '    const first = dug[0], ore = dug.some((d) => d.m === 4);',
    '    self.vars.lastDug = NAMES[ore ? 4 : first.m];',
    '    self.vars.lastDugX = w.ox + (first.c + 0.5) * w.size; self.vars.lastDugY = w.oy + (first.r + 0.5) * w.size;',
    '    self.vars.digCount = w.digCount; self.vars.oreCount = w.oreCount;',
    "    game.send('dug', self);",
    "    if (ore) game.send('ore found', self);",
    '    return dug;',
    '  };',
    '  // dig the cell at a room place now (what game.send("dig") and world.vars.dig do)',
    '  self.vars.dig = (x, y) => { w.ox = self.x; w.oy = self.y; const c = w.cellOf(x, y); return c ? rt.report(w.dig(c.c, c.r)) : []; };',
    '  // dig it for some seconds: it breaks when its own time (harder cells take longer) is up',
    '  self.vars.digFor = (x, y, secs) => { w.ox = self.x; w.oy = self.y; const c = w.cellOf(x, y); if (!c) return []; const r = w.work(c.c, c.r, Number(secs) || 0); return rt.report(r.dug); };',
    '  // 🧱 solid for the engine: game.solidAt asks every world as well (wrapped once per game)',
    '  if (!game._dwWorlds) {',
    '    game._dwWorlds = [];',
    '    const orig = game.solidAt;',
    '    game.solidAt = function (x, y) { if (orig.call(game, x, y)) return true; for (const o of game._dwWorlds) if (o.alive && o.vars._dw && o.vars._dw.solidAt(x, y)) return true; return false; };',
    '  }',
    '  game._dwWorlds = game._dwWorlds.filter((o) => o.alive);',
    '  game._dwWorlds.push(self);',
    pn && lines(
      '  // 🦘 platformers: the solid cells as platform copies of the node ' + flatName(pn),
      '  if (!Array.isArray(game.vars._platforms)) game.vars._platforms = [];',
      `  if (!game.vars._platforms.includes(${q(pn)})) game.vars._platforms.push(${q(pn)});`,
    ),
    '}',
  );
}

const flatName = (n: string) => n.replace(/[\r\n\u2028\u2029]+/g, ' ');

function stepCode(s: Settings): string {
  const who = whoOf(s), tags = tagsOf(s), key = keyOf(s), pn = platNode(s);
  return lines(
    `// 🪏 Diggable world (${who}${who === 'tag' ? ': ' + flatName(tags.join(', ')) : ''}): digging, falling dirt, the solid copies`,
    '{',
    '  const w = self.vars._dw, rt = self.vars._dwRt;',
    '  if (w && rt) {',
    '    w.ox = self.x; w.oy = self.y;',
    who === 'hero' ? '    const crowd = [game.controlled];'
      : who === 'tag' ? (tags.length ? `    const crowd = game.all(${q(tags.join(', '))});` : '    const crowd = [];')
        : '    const crowd = game.instances;',
    '    let working = null;',
    '    for (const o of crowd) {',
    '      if (!o || o === self || !o.alive || o.visible === false) continue;',
    '      let x = null, y = null, ex = null, ey = 0;',
    // a tap / click on the world (only the hero), inside its reach
    who === 'hero' && tapOn(s) && lines(
      '      if (game.pointer && game.pointer.down) {',
      '        const px = game.pointer.x, py = game.pointer.y;',
      `        if (w.cellOf(px, py) && Math.hypot(px - o.cx, py - o.cy) <= ${lit(reachOf(s))} + o.w / 2) { x = px; y = py; }`,
      '      }'),
    key && lines(
      `      if (x === null && game.keyHeld(${q(key)})) {`,
      '        // the cell in front (its facing, snapped to four ways); down / up held digs down / up',
      "        let d = Math.round((((o.facingAngle !== undefined ? o.facingAngle : o.facing) || 0) % 360) / 90) % 4; if (d < 0) d += 4;",
      "        if (game.keyHeld('ArrowDown') || game.keyHeld('S')) d = 3; else if (game.keyHeld('ArrowUp') || game.keyHeld('W')) d = 1;",
      '        const dx = [1, 0, -1, 0][d], dy = [0, -1, 0, 1][d];',
      '        x = o.cx + dx * (o.w / 2 + w.size * 0.5); y = o.cy + dy * (o.h / 2 + w.size * 0.5);',
      // down / up: a hero straddling two columns digs both (the edge cells under its width), so it can drop through
      '        if (dx === 0 && o.w > 2) { ex = [o.cx - o.w / 2 + 1, o.cx + o.w / 2 - 1]; ey = y; }',
      '      }'),
    '      if (x !== null) { working = { x, y, ex, ey }; break; }',
    '    }',
    '    if (working) {',
    '      const c = w.cellOf(working.x, working.y);',
    '      if (c) {',
    '        const r = w.work(c.c, c.r, game.dt);',
    '        rt.target = r.blocked ? null : c; rt.progress = r.progress;',
    '        if (r.dug.length) rt.report(r.dug);',
      '        if (working.ex) for (const xx of working.ex) {',
      '          const c2 = w.cellOf(xx, working.ey);',
      '          if (c2 && c2.c !== c.c) { const r2 = w.work(c2.c, c2.r, game.dt); if (r2.dug.length) rt.report(r2.dug); }',
      '        }',
    '      }',
    '    } else { rt.target = null; rt.progress = 0; }',
    fallingOn(s) && lines(
      '    // 🪨 falling dirt: one cell down every 0.12 s',
      '    if (game.time >= rt.fallAt) {',
      '      rt.fallAt = game.time + 0.12;',
      '      const n = w.fall();',
      "      if (n > 0) { self.vars.caveIns = (self.vars.caveIns || 0) + 1; self.vars.fallenCells = n; game.send('cave in', self); }",
      '    }'),
    pn && lines(
      `    // 🦘 keep the solid platform copies of ${q(pn)} matching the cells`,
      '    if (rt.lastVer !== w.version || rt.lastOx !== w.ox || rt.lastOy !== w.oy) {',
      '      rt.lastVer = w.version; rt.lastOx = w.ox; rt.lastOy = w.oy;',
      '      const rects = w.rects();',
      '      for (let i = 0; i < rects.length; i++) {',
      '        let o = rt.pool[i];',
      '        if (!o || !o.alive) {',
      `          o = game.spawn(${q(pn)}, 0, 0);`,
      '          if (!o) break;',
      '          o.visible = false; o.gravity = 0; o.hspeed = 0; o.vspeed = 0;',
      "          o.vars._platform = { kind: 'solid', drop: false, homeX: null, homeY: null, t: 0 };",
      '          rt.pool[i] = o;',
      '        }',
      '        const r = rects[i];',
      '        o.x = o.xprevious = w.ox + r.c * w.size; o.y = o.yprevious = w.oy + r.r * w.size; o.w = r.w * w.size; o.h = r.h * w.size;',
      '      }',
      '      // spare copies wait far away, tiny',
      '      for (let i = rects.length; i < rt.pool.length; i++) { const o = rt.pool[i]; if (o && o.alive) { o.x = o.xprevious = -99999; o.y = o.yprevious = -99999; o.w = 1; o.h = 1; } }',
      '    }'),
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const dirt = colour(s.dirtColour, '#8b5a2b'), stone = colour(s.stoneColour, '#7d8590'), ore = colour(s.oreColour, '#ffd23f'), grass = colour(s.grassColour, '#4caf50');
  return lines(
    '// 🪏 Diggable world: every cell (square or round) with its outline, ore sparkles, the crack on the cell being dug',
    '{',
    '  const w = self.vars._dw, rt = self.vars._dwRt;',
    '  if (w && rt) {',
    '    const sz = w.size, round = w.shape === "round";',
    `    const SWAY = ${s.swayGrass === undefined ? 'true' : bool(s.swayGrass) ? 'true' : 'false'}, GRASS_TIP = ${q(grass)};`,
    `    const COL = ["", ${q(grass)}, ${q(dirt)}, ${q(stone)}, ${q(ore)}, "#2b2b33"];`,
    '    const EDGE = ["", "#2e7d32", "#5d3a1a", "#4a5058", "#b8860b", "#111118"];',
    '    for (let r = 0; r < w.rows; r++) {',
    '      for (let c = 0; c < w.cols; c++) {',
    '        const m = w.cells[r * w.cols + c], x = w.ox + c * sz, y = w.oy + r * sz;',
    '        if (m === 0) {',
    '          // a dug-out cell under the hills: the dark back wall of the tunnel',
    '          if (r > w.heights[c]) { draw.alpha = 0.4; draw.rect(x, y, sz, sz, "#1b1208", true); draw.alpha = 1; }',
    '          continue;',
    '        }',
    '        if (round) { draw.circle(x + sz / 2, y + sz / 2, sz / 2 - 0.5, COL[m], true); draw.alpha = 0.6; draw.circle(x + sz / 2, y + sz / 2, sz / 2 - 0.5, EDGE[m], false); draw.alpha = 1; }',
    '        else { draw.rect(x, y, sz, sz, COL[m], true); draw.alpha = 0.6; draw.rect(x, y, sz, sz, EDGE[m], false); draw.alpha = 1; }',
    '        if (m === 1 && SWAY && r > 0 && w.cells[(r - 1) * w.cols + c] === 0) {',
    '          // 🌱 blades of grass on top of the ground, swaying (gone with the cell when it is dug)',
    '          for (let k = 0; k < 3; k++) {',
    '            const bx = x + sz * (0.2 + 0.3 * k), hh = sz * (0.38 + 0.12 * ((c * 3 + k) % 3));',
    '            const sw = Math.sin(game.time * 2.2 + c * 0.6 + k * 1.3) * sz * 0.16;',
    '            draw.line(bx, y + 1, bx + sw, y - hh, GRASS_TIP, Math.max(1.5, sz * 0.09));',
    '          }',
    '        }',
    '        if (m === 4) {',
    '          // ✨ sparkles: three twinkling dots, each its own phase',
    '          for (let k = 0; k < 3; k++) {',
    '            const ph = game.time * 3 + (c * 7 + r * 13 + k * 5), a = Math.sin(ph) * 0.5 + 0.5;',
    '            draw.alpha = a * 0.9;',
    '            draw.circle(x + sz * (0.25 + 0.25 * k), y + sz * (0.3 + 0.2 * ((c + r + k) % 3)), Math.max(1, sz * 0.07), "#ffffff", true);',
    '          }',
    '          draw.alpha = 1;',
    '        }',
    '      }',
    '    }',
    '    // the crack on the cell being dug: it darkens as it goes',
    '    if (rt.target && rt.progress > 0) {',
    '      const x = w.ox + rt.target.c * sz, y = w.oy + rt.target.r * sz;',
    '      draw.alpha = 0.6 * rt.progress; draw.rect(x, y, sz, sz, "#000000", true); draw.alpha = 1;',
    '    }',
    '  }',
    '}',
  );
}

function digMessageCode(): string {
  return lines(
    '// 🪏 Diggable world: dig the cell at game.vars.digX / digY, else at the sender\'s middle, at once',
    '{',
    '  const f = self.vars.dig;',
    '  if (f) {',
    '    let x = game.vars.digX, y = game.vars.digY;',
    "    if (typeof x !== 'number' || typeof y !== 'number') { x = other ? other.cx : null; y = other ? other.cy : null; }",
    '    if (typeof x === "number" && typeof y === "number") f(x, y);',
    '    delete game.vars.digX; delete game.vars.digY;',
    '  }',
    '}',
  );
}

function resetCode(s: Settings): string {
  return lines(
    '// 🪏 Diggable world: make it again (a new world when the seed is 0)',
    '{',
    '  const w = self.vars._dw, rt = self.vars._dwRt;',
    '  if (w && rt) {',
    '    w.reset(w.opts.seed);',
    '    self.vars.lastDug = ""; self.vars.digCount = 0; self.vars.oreCount = 0;',
    '    rt.target = null; rt.progress = 0; rt.lastVer = -1;',
    '  }',
    '}',
  );
}

export const diggableWorld: BehaviourDef = {
  id: 'diggableWorld',
  icon: '🪏',
  name: 'Diggable world',
  group: '🏃 Moving',
  what: 'Becomes a procedurally generated grid world (sky, grass, dirt, stone, ore, caves) you can dig into, square or round cells, with falling dirt.',
  words: 'diggable dig digging digger shovel mine mining terraria ant farm underground cave caves ore dirt stone grid world procedural generated terrain tunnel sandbox seed falling dirt cave in excavate',
  help: [
    'The node’s top-left corner is the world’s. Give it a plain / empty picture: the world draws all its cells itself.',
    '🌍 Grid: cell size (px), columns and rows, square or round cells. Seed 0 gives a new world each time; a seed number gives the same world every time.',
    '🏔 Make-up: Sky is how much of the height is empty air. Caves (how many), Cave smoothing (0 = speckles, 6 = big smooth rooms), Ore, Rock (stone boulders in the dirt) and Layers (grass → dirt → stone with depth).',
    '⛏ Digging: hold the dig key (E) to dig the cell in front (hold ⬇ / ⬆ with it to dig down / up), or tap the world; harder cells take longer (dirt 1x, ore 2x, stone 3x of “Seconds per cell”). Brush 2 digs 3x3. Bedrock (the bottom row) never breaks; stone only if “Can dig stone” is ticked.',
    '🪨 Falling dirt: dirt and grass above a hole drop a cell at a time.',
    '🧱 Solid: game.solidAt sees undug cells as solid. For 🦘 Platformer characters, name a plain node in “Solid node for platformers”: the world makes solid platform copies of it, merged into as few rectangles as it can, and updates them as you dig.',
    'From other nodes: send the message “dig” to it (at game.vars.digX / digY, else the sender’s middle), call world.vars.dig(x, y), or world.vars.digFor(x, y, seconds). The message “reset” makes it again.',
    'It tells this copy 📨 dug (lastDug is the material), 📨 ore found and 📨 cave in. Variables on it: lastDug, digCount, oreCount.',
  ],
  settings: [
    { key: 'gridSize', label: 'Cell size (px)', kind: 'number', default: 24, min: 8, max: 64 },
    { key: 'cols', label: 'Columns', kind: 'number', default: 30, min: 4, max: 200 },
    { key: 'rows', label: 'Rows', kind: 'number', default: 20, min: 4, max: 200 },
    { key: 'cellShape', label: 'Cell shape', kind: 'choice', default: 'square', options: [['square', '⬛ square'], ['round', '⚫ round']] },
    { key: 'seed', label: 'Seed (0 = a new world each time)', kind: 'number', default: 0, min: 0, max: 2147483646 },
    { key: 'surfaceHeight', label: 'Sky (share of the height, 0 – 0.9)', kind: 'number', default: 0.2, min: 0, max: 0.9 },
    { key: 'caveAmount', label: 'Caves (0 – 1)', kind: 'number', default: 0.35, min: 0, max: 1 },
    { key: 'caveSize', label: 'Cave smoothing (0 – 6 passes)', kind: 'number', default: 3, min: 0, max: 6 },
    { key: 'oreAmount', label: 'Ore (0 – 1)', kind: 'number', default: 0.4, min: 0, max: 1 },
    { key: 'rockAmount', label: 'Rock (0 – 1)', kind: 'number', default: 0.3, min: 0, max: 1 },
    { key: 'layers', label: 'Layers (grass → dirt → stone)', kind: 'bool', default: true },
    { key: 'dirtColour', label: 'Dirt colour', kind: 'color', default: '#8b5a2b' },
    { key: 'stoneColour', label: 'Stone colour', kind: 'color', default: '#7d8590' },
    { key: 'oreColour', label: 'Ore colour', kind: 'color', default: '#ffd23f' },
    { key: 'swayGrass', label: 'Swaying grass blades on top', kind: 'bool', default: true },
    { key: 'grassColour', label: 'Grass colour', kind: 'color', default: '#4caf50' },
    { key: 'who', label: 'Who digs', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'digKey', label: 'Dig key (hold)', kind: 'text', default: 'E', hint: 'Blank turns the key off (tap or messages only).' },
    { key: 'digByTap', label: 'The hero digs where it taps / clicks', kind: 'bool', default: true, hint: 'On a phone the left 40% of the screen is the move stick, so taps there move the hero. Tap the right side, or use the dig key.', shown: (s) => whoOf(s) === 'hero' },
    { key: 'digSpeed', label: 'Seconds per cell (dirt)', kind: 'number', default: 0.4, min: 0.01, max: 60 },
    { key: 'digRadius', label: 'Brush (1 = one cell, 2 = 3x3)', kind: 'number', default: 1, min: 1, max: 6 },
    { key: 'digReach', label: 'Tap reach (px)', kind: 'number', default: 96, min: 0, max: 5000, shown: (s) => whoOf(s) === 'hero' && tapOn(s) },
    { key: 'canDigStone', label: 'Can dig stone', kind: 'bool', default: true },
    { key: 'fallingDirt', label: 'Falling dirt', kind: 'bool', default: false },
    { key: 'platformNode', label: 'Solid node for 🦘 platformers', kind: 'text', default: '', blank: 'none (game.solidAt only)', hint: 'A plain node (e.g. DirtBlock): the world makes solid platform copies of it.' },
  ],
  summary: (s) => [
    `🪏 ${colsOf(s)}x${rowsOf(s)} · ${gridOf(s)}px ${shapeOf(s)}`,
    seedOf(s) ? `seed ${seedOf(s)}` : 'random seed',
    `⛏ ${whoOf(s)} ${lit(speedOf(s))}s`,
    !stoneOn(s) && 'no stone',
    fallingOn(s) && '🪨 falling dirt',
  ].filter(Boolean).join(' · '),
  warn: (s) => (whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag that digs.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('message', [code(digMessageCode())], 'dig'),
    event('message', [code(resetCode(s))], 'reset'),
  ],
  optional: [
    { key: 'dug', icon: '🪏', label: 'When a cell is dug', help: 'A cell broke: a sound, dust. lastDug says what it was.', make: () => messageEvent('dug', '🪏 Diggable world sends "dug" to this copy when cells are dug.\nWhat: lastDug (grass, dirt, stone, ore), digCount. Your blocks go under this line.') },
    { key: 'oreFound', icon: '💎', label: 'When ore is found', help: 'A dug cell was ore: a coin, a sparkle. oreCount is how many so far.', make: () => messageEvent('ore found', '🪏 Diggable world sends "ore found" to this copy when ore is dug.\nWhat: oreCount. Your blocks go under this line.') },
    { key: 'caveIn', icon: '🪨', label: 'When dirt falls (cave in)', help: 'Dirt dropped into a hole (needs Falling dirt).', shown: (s) => fallingOn(s), make: () => messageEvent('cave in', '🪏 Diggable world sends "cave in" to this copy when loose dirt falls.\nWhat: fallenCells (this tick). Your blocks go under this line.') },
  ],
};
