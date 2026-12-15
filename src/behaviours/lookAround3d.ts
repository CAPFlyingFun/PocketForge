// behaviours/lookAround3d.ts
// ------------------------------------------------------------
// 🥽 LOOK AROUND (3D): a first- or third-person view for the node in a 3D room. Drag / swipe across the screen to look
// (yaw + pitch, with a sensitivity), optionally tip the phone to look (gyro), a little head bob while it moves, and the
// joystick moves it RELATIVE TO WHERE YOU LOOK (up the stick: ahead of the view).
//
// Built only on the runtime's existing 3D view (game.is3d, game.lookDrag, game.camera.follow / yaw / pitch / distance,
// game.viewBearing, game.stick). In a 2D room it does nothing at all (harmless no-op). If the room has a 🎥 3D camera in
// use (game.camera.camera3d), that camera owns the view: the behaviour then only moves the node.
// KNOWN LIMITS (no runtime API): the orbit view's tilt is 5..89 degrees and its distance at least 50 -- so "first person"
// here is the orbit pulled in close (no eye height, and it cannot look level or up); real eye-level needs a 👁 camera.
//
// Events: ✨ When created (follow it + start the view)   🔁 Every frame (look → move → bob).
// Keeps self.vars._look2 = { yaw, pitch, bob, gx, gy }.
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { bool, code, event, indent, lines, lit, num, q } from './make';
import { HELD } from './topDown';

const modeOf = (s: Settings) => (s.mode === 'first' ? 'first' : 'third');
const sensOf = (s: Settings) => num(s.sens, 0.15, 0.01, 2);
const distOf = (s: Settings) => num(s.distance, 320, 50, 3000);
const pitchOf = (s: Settings) => num(s.pitch, 35, 5, 89);
const speedOf = (s: Settings) => num(s.speed, 160, 0, 2000);
const bobOf = (s: Settings) => num(s.bob, 3, 0, 40);

function createCode(s: Settings): string {
  const first = modeOf(s) === 'first';
  return lines(
    `// 🥽 Look around (3D): ${first ? 'first' : 'third'} person -- the view follows this node and starts looking where it faces`,
    'if (game.is3d) {',
    '  const L = self.vars._look2 || (self.vars._look2 = { yaw: 0, pitch: 0, bob: 0, gx: 0, gy: 0 });',
    '  L.yaw = (game.camera.yaw || 0); L.pitch = ' + lit(first ? Math.max(5, Math.min(pitchOf(s), 30)) : pitchOf(s)) + ';',
    '  game.camera.follow(self, 0.7);',
    `  game.camera.distance = ${lit(first ? 50 : distOf(s))};`,
    '  game.camera.yaw = L.yaw;',
    '  game.camera.pitch = L.pitch;',
    '}',
  );
}

function stepCode(s: Settings): string {
  const first = modeOf(s) === 'first', sens = sensOf(s), bob = bobOf(s);
  const inv = bool(s.invert), gyro = bool(s.gyro), move = bool(s.move);
  return lines(
    '// 🥽 Look around (3D rooms only: in a 2D room this does nothing)',
    'if (game.is3d) {',
    indent(lines(
      'const L = self.vars._look2 || (self.vars._look2 = { yaw: game.camera.yaw || 0, pitch: ' + lit(pitchOf(s)) + ', bob: 0, gx: 0, gy: 0 });',
      '// 👆 a drag / swipe across the screen looks round (right looks right; down tips the view down)',
      'const d = game.lookDrag;',
      `L.yaw += d.x * ${lit(sens)};`,
      `L.pitch += d.y * ${lit(sens)}${inv ? ' * -1' : ''};`,
      gyro && lines(
        '// 📱 tilting the phone looks round too (the device\'s motion, if the phone gives it: the first touch asks leave)',
        'if (typeof window !== \'undefined\' && !L.gyroOn) {',
        '  L.gyroOn = true;',
        '  const ask = window.DeviceOrientationEvent && window.DeviceOrientationEvent.requestPermission;',
        '  const on = () => window.addEventListener(\'deviceorientation\', (e) => { if (e.gamma != null) { L.gx = e.gamma; L.gy = e.beta; } });',
        '  try { if (ask && (d.x || d.y)) ask().then((r) => { if (r === \'granted\') on(); }).catch(() => {}); else if (!ask) on(); else L.gyroOn = false; } catch (err) { /* no motion sensor */ }',
        '}',
        'if (L.gyroOn && L.gx !== undefined) {',
        '  // (the change since the last frame, so it turns with the phone and the drag still works)',
        '  if (L.lgx !== undefined) { L.yaw += (L.gx - L.lgx) * 0.8; L.pitch += (L.gy - L.lgy) * 0.5; }',
        '  L.lgx = L.gx; L.lgy = L.gy;',
        '}',
      ),
      'L.pitch = Math.max(5, Math.min(89, L.pitch));',
      '// (the view only takes it while no 🎥 3D camera is in use: that camera owns the view then)',
      'if (!game.camera.camera3d) {',
      '  game.camera.yaw = L.yaw;',
      `  game.camera.pitch = L.pitch + L.bob * ${first ? '1' : '0'};`,
      '}',
      move && lines(
        '// 🕹 the joystick moves it relative to where you look: up the stick is ahead of the view',
        'const stick = game.stick(\'left\');',
        'const push = Math.min(1, Math.hypot(stick.x, stick.y));',
        'const b = (game.viewBearing * Math.PI) / 180, ahead = -stick.y, side = stick.x;',
        'let wx = Math.sin(b) * ahead + Math.cos(b) * side, wy = -Math.cos(b) * ahead + Math.sin(b) * side;',
        'const wl = Math.hypot(wx, wy);',
        'if (wl > 0) { wx /= wl; wy /= wl; }',
        `const held = ${HELD};`,
        `const sp = held ? 0 : push * ${lit(speedOf(s))};`,
        '// (the game moves it by these once this copy\'s events have run)',
        'self.hspeed = wx * sp / 60;',
        'self.vspeed = wy * sp / 60;',
        '// it faces the way it goes (a model turns; anything else is left as it is)',
        'if (sp > 1 && self.isModel) self.angle = (Math.atan2(-wy, wx) * 180) / Math.PI;',
        'else if (self.isModel && ' + (first ? 'true' : 'false') + ') self.angle = 90 - game.viewBearing;',
        'const moving = sp > 1;',
      ),
      !move && 'const moving = Math.hypot(self.hspeed || 0, self.vspeed || 0) > 0.05;',
      bob > 0 && lines(
        '// 〰 head bob while it moves: a step every 0.4 s, easing out when it stops (drawn only: self.look)',
        'L.k = (L.k || 0) + ((moving ? 1 : 0) - (L.k || 0)) * Math.min(1, game.dt * 8);',
        'L.t = (L.t || 0) + (moving ? game.dt : 0);',
        `L.bob = Math.sin(L.t * Math.PI * 2 / 0.4) * ${lit(first ? Math.min(bob, 40) / 10 : 0)} * L.k;`,
        `self.look.y += Math.abs(Math.sin(L.t * Math.PI * 2 / 0.4)) * ${lit(bob)} * L.k * -1;`,
      ),
    )),
    '}',
  );
}

export const lookAround3d: BehaviourDef = {
  id: 'lookAround3d',
  icon: '🥽',
  name: 'Look around (3D)',
  group: '🏃 Moving',
  what: 'A first- or third-person view in a 3D room: drag to look, optional phone tilt, head bob, and the joystick moves it where you look. Nothing in a 2D room.',
  words: 'look around first person third person camera view drag swipe mouse look gyro tilt head bob 3d fps yaw pitch sensitivity joystick relative',
  help: [
    'In a 3D room the view follows this node. Drag (or swipe) across the screen to look: right looks right, down tips the view down. Sensitivity is how many degrees a pixel turns it. Invert flips up and down.',
    'The joystick moves it by where you look: up the stick is ahead of the view. Tick 📱 Tilt to look and the phone\'s motion turns the view too (a phone may ask leave the first time you touch the screen).',
    'First person pulls the view in close; third person keeps it behind at a distance and tilt. While it moves it bobs a little (drawn only). If the room uses a 🎥 3D camera, that camera owns the view and this only moves the node. In a 2D room it does nothing.',
  ],
  settings: [
    { key: 'mode', label: 'View', kind: 'choice', default: 'third', options: [['third', '🧍 Third person'], ['first', '👁 First person']] },
    { key: 'sens', label: 'Look sensitivity (° a pixel)', kind: 'number', default: 0.15, min: 0.01, max: 2 },
    { key: 'invert', label: 'Invert up / down', kind: 'bool', default: false },
    { key: 'gyro', label: '📱 Tilt the phone to look', kind: 'bool', default: false },
    { key: 'distance', label: 'View distance (third person)', kind: 'number', default: 320, min: 50, max: 3000 },
    { key: 'pitch', label: 'View tilt (° down)', kind: 'number', default: 35, min: 5, max: 89 },
    { key: 'move', label: 'The joystick moves it by where you look', kind: 'bool', default: true },
    { key: 'speed', label: 'Speed (px a second)', kind: 'number', default: 160, min: 0, max: 2000 },
    { key: 'bob', label: 'Head bob (px)', kind: 'number', default: 3, min: 0, max: 40 },
  ],
  summary: (s) => [modeOf(s) === 'first' ? 'first person' : 'third person', bool(s.gyro) ? 'gyro' : '', bool(s.move) ? `speed ${lit(speedOf(s))}` : 'no moving'].filter(Boolean).join(' · '),
  warn: (s, obj) => ((obj as BehaviourHost).behaviours?.some((u) => (u.id === 'humanControls' || u.id === 'topDown' || u.id === 'platformer' || u.id === 'vehicle') && !u.off) && bool(s.move)
    ? 'Another movement behaviour is on it too: both move it by the joystick. Untick “The joystick moves it”, or keep one.' : null),
  events: (s) => [event('create', [code(createCode(s))]), event('step', [code(stepCode(s))])],
};

void q;
