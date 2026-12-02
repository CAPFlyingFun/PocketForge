// workflows/defs/camera.ts
// ------------------------------------------------------------
// 🎥 CAMERA: what the camera follows, how close it is, whether it keeps inside the room's edges, and how hard the
// screen shakes when what it follows is hurt.
//
// It's set as each room starts (🚪 When a room starts, on what it follows: after the room's own camera settings, which
// a "When created" would come before): 🎥 Camera follows (itself) and 🔍 Camera zoom; the edges by a line of code that
// reads the node's own variable camEdges; and a ❤️ "hurt" message shakes the screen by its variable camShake (0: not
// at all) -- so run again, the blocks are set where they are and the variables change, nothing is added twice.
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';

/** (the edges, read from the node's own variable: the same line every time, so it's found again, never added twice) */
const EDGES = '// 🎥 The camera keeps inside the room’s edges — or may show past them — as this node’s camEdges says (true or false)\ngame.cam.edges = self.vars.camEdges !== false;';

export const camera: WorkflowDef = {
  id: 'pf.camera',
  name: 'Camera',
  icon: '🎥',
  version: 1,
  what: 'The camera follows a node, as close as you like, kept inside the room’s edges, shaking when it’s hurt.',
  words: 'camera cam follow follows following view zoom zoomed close closer scroll scrolling screen shake screenshake edges room bigger look around keep inside',
  steps: [
    {
      id: 'follow', ask: 'What should the camera follow?', kind: 'node', from: 'nodes', allowNew: true, must: true, default: 'Player',
      teach: { feature: 'events', how: 'The node it follows gets the camera blocks (Node tab › Events).' },
    },
    {
      id: 'zoom', ask: 'How close is the camera? (1: the whole screen; 2: twice as close)', kind: 'number', default: 1.5, min: 0.25, max: 4,
      teach: { how: 'A 🔍 Camera zoom block (Camera blocks) in {follow}’s 🚪 When a room starts event.' },
    },
    {
      id: 'edges', ask: 'Keep the camera inside the room’s edges?', kind: 'bool', default: true,
      teach: { feature: 'variables', how: 'Its variable camEdges (Node tab › 📦 Variables): true keeps it inside, false lets it show past them.' },
    },
    {
      id: 'shake', ask: 'How hard does the screen shake when {follow} is hurt? (px; 0: it doesn’t)', kind: 'number', default: 0, min: 0, max: 40,
      teach: { feature: 'behaviour-health', how: 'A 🎥 Shake the screen block in {follow}’s 📨 When it gets message “hurt” event — ❤️ Health & damage sends “hurt”.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{follow} is in the room',
      teach: { feature: 'place', how: 'Put one in the room with ➕ Place.' },
      ops: [
        { op: 'node.ensure', name: '{follow}', look: { emoji: '🙂' } },
        { op: 'copy.ensure', node: { name: '{follow}' }, count: 1, at: [[160, 200]] },
      ],
    },
    {
      kind: 'ops', title: 'The camera follows {follow}, {zoom}× as close',
      teach: { feature: 'events', how: 'Node tab › Events › ＋ Add event › 🚪 When a room starts; ＋ Add action › Camera › 🎥 Camera follows (blank: itself) and 🔍 Camera zoom.' },
      ops: [
        { op: 'block.add', node: { name: '{follow}' }, event: { type: 'roomStart' }, block: 'cameraFollow', args: { who: '', smooth: 0.85 }, ensure: {} },
        { op: 'block.add', node: { name: '{follow}' }, event: { type: 'roomStart' }, block: 'cameraZoom', args: { zoom: '{zoom}' }, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: 'Kept inside the room’s edges: {edges}',
      teach: { feature: 'variables', how: 'Node tab › 📦 Variables › camEdges; and in 🚪 When a room starts a Custom code line: game.cam.edges = self.vars.camEdges !== false;' },
      ops: [
        { op: 'var.set', node: { name: '{follow}' }, name: 'camEdges', value: '{edges}' },
        { op: 'block.add', node: { name: '{follow}' }, event: { type: 'roomStart' }, block: 'code', args: { code: EDGES }, ensure: { match: ['code'] } },
      ],
    },
    {
      kind: 'ops', title: 'How hard the screen shakes when {follow} is hurt: {shake} px',
      teach: { feature: 'variables', how: 'Node tab › 📦 Variables › camShake: how hard (0: not at all).' },
      ops: [{ op: 'var.set', node: { name: '{follow}' }, name: 'camShake', value: '{shake}' }],
    },
    {
      kind: 'ops', title: '📨 “hurt” shakes the screen', when: { step: 'shake', isNot: 0 },
      teach: { feature: 'behaviour-shake', how: 'Node tab › Events › ＋ Add event › 📨 When it gets message “hurt”; ＋ Add action › Camera › Shake the screen (strength: Number(self.vars.camShake) || 0).' },
      ops: [{ op: 'block.add', node: { name: '{follow}' }, event: { type: 'message', param: 'hurt' }, block: 'cameraShake', args: { strength: 'Number(self.vars.camShake) || 0', seconds: 0.3 }, ensure: {} }],
    },
  ],
  checks: [
    { kind: 'event', node: '{follow}', event: { type: 'roomStart' }, text: 'The camera follows {follow} as each room starts' },
    { kind: 'var', node: '{follow}', name: 'camEdges', text: '{follow} says whether the camera keeps inside the room (camEdges)' },
  ],
};
