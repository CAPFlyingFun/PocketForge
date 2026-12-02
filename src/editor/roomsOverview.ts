// editor/roomsOverview.ts
// ------------------------------------------------------------
// 🚪 All the rooms at a glance: a grid of cards with a little picture of
// each room, and buttons to open, move, copy, rename or delete one.
// ------------------------------------------------------------
import { earn } from '../progress';
import { h, sheet } from '../ui';
import { state, changed } from './state';
import { roomsOf, newRoomName } from '../rooms';
import { uid } from '../sample';
import type { Project, Room } from '../types';

const THUMB_W = 200; // 🖼 thumbnail width in pixels

/** A room renamed: the Go to room blocks that name it follow (same as the room menu). */
function renameRoomReferences(oldName: string, newName: string) {
  for (const o of state.project.objects) for (const ev of o.events) for (const a of ev.actions) {
    if (a.block === 'gotoRoom' && a.args.room === oldName) a.args.room = newName;
  }
}

const sizeOf = (p: Project, r: Room) => ({ w: r.width ?? p.settings.width, h: r.height ?? p.settings.height });

/** 🖼 Draw a small picture of a room: background, tiles, then every placed copy. */
function drawThumb(p: Project, room: Room): HTMLCanvasElement {
  const { w, h: rh } = sizeOf(p, room);
  const k = THUMB_W / Math.max(1, w);
  const c = h('canvas', { width: THUMB_W, height: Math.max(20, Math.round(rh * k)), style: { width: '100%', display: 'block', borderRadius: '6px', background: '#000' } }) as HTMLCanvasElement;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const images = new Map<string, HTMLImageElement>();
  const imageOf = (assetId: string): HTMLImageElement | null => {
    let im = images.get(assetId);
    if (!im) {
      const a = p.assets.find((x) => x.id === assetId);
      if (!a || !a.mime.startsWith('image')) return null;
      im = new Image();
      im.onload = () => paint(); // 🔁 draw again once the picture is in
      im.src = a.dataUrl;
      images.set(assetId, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  };
  const paint = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = room.background ?? p.settings.background ?? '#14161c';
    ctx.fillRect(0, 0, c.width, c.height);
    // 🧱 tiles
    if (room.tiles) {
      const cs = room.tiles.size * k;
      ctx.font = `${Math.max(4, cs * 0.8)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [key, id] of Object.entries(room.tiles.cells)) {
        const t = (p.tiles ?? []).find((x) => x.id === id);
        if (!t) continue;
        const [cx, cy] = key.split(',').map(Number);
        const x = cx * cs, y = cy * cs;
        if (t.assetId) {
          const im = imageOf(t.assetId);
          if (im) { ctx.drawImage(im, x, y, cs, cs); continue; }
        }
        if (t.color) { ctx.fillStyle = t.color; ctx.fillRect(x, y, cs + 0.5, cs + 0.5); }
        if (t.emoji) { ctx.fillStyle = '#fff'; ctx.fillText(t.emoji, x + cs / 2, y + cs / 2); }
      }
    }
    // 🎯 placed copies
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const inst of room.scene) {
      const o = p.objects.find((x) => x.id === inst.objectId);
      if (!o) continue;
      const s = o.sprite;
      const iw = s.w * (inst.sx ?? 1) * k, ih = s.h * (inst.sy ?? 1) * k;
      const x = inst.x * k, y = inst.y * k;
      if (s.shape === 'emoji' && s.emoji) {
        ctx.font = `${Math.max(5, Math.min(iw, ih) * 0.9)}px sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.fillText(s.emoji, x + iw / 2, y + ih / 2);
      } else if (s.shape === 'image' && s.assetId && imageOf(s.assetId)) {
        ctx.drawImage(imageOf(s.assetId)!, x, y, iw, ih);
      } else if (s.shape === 'none') {
        ctx.strokeStyle = '#9aa0ad'; ctx.setLineDash([2, 2]); ctx.strokeRect(x, y, iw, ih); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = s.color || '#3b82f6';
        if (s.shape === 'circle') { ctx.beginPath(); ctx.ellipse(x + iw / 2, y + ih / 2, iw / 2, ih / 2, 0, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(x, y, Math.max(1, iw), Math.max(1, ih));
      }
    }
  };
  paint();
  return c;
}

/** 🚪 Open the rooms overview. */
export function openRoomsOverview(): void {
  const body = h('div');
  let close: () => void = () => {};

  const btn = (label: string, title: string, onclick: () => void, disabled = false) =>
    h('button', { class: 'tool', title, disabled, onclick: (e: Event) => { e.stopPropagation(); onclick(); },
      style: { minWidth: '40px', minHeight: '40px', padding: '0 6px', flex: '1' } }, label);

  const render = () => {
    const p = state.project;
    const rooms = roomsOf(p);
    const cards: HTMLElement[] = rooms.map((room, i) => {
      const { w, h: rh } = sizeOf(p, room);
      const notes = [
        `${room.scene.length} placed`,
        i === 0 ? '▶ starts here' : '',
        room.view3d?.on ? '3D' : '',
        room.music ? `🎵 ${room.music}` : '',
      ].filter(Boolean).join(' · ');
      const move = (by: number) => {
        const to = i + by;
        if (to < 0 || to >= rooms.length) return;
        rooms.splice(i, 1); rooms.splice(to, 0, room);
        changed('all'); render();
      };
      return h('div', {
        style: { background: '#1a1d24', border: `1px solid ${room.id === state.roomId ? '#3b82f6' : '#262a34'}`, borderRadius: '10px', padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px', color: '#e8eaf0', cursor: 'pointer' },
        onclick: () => { state.roomId = room.id; state.selectedInstanceId = null; changed('all'); close(); },
      },
        drawThumb(p, room),
        h('div', { style: { fontWeight: '700', fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `${i + 1}. ${room.name}`),
        h('div', { style: { color: '#9aa0ad', fontSize: '12px' } }, `${w}×${rh}`),
        h('div', { style: { color: '#9aa0ad', fontSize: '12px', minHeight: '15px' } }, notes),
        h('div', { style: { display: 'flex', gap: '4px' } },
          btn('◀', 'Move earlier', () => move(-1), i === 0),
          btn('▶', 'Move later', () => move(1), i === rooms.length - 1),
          btn('⧉', 'Copy this room', () => {
            const r: Room = { ...JSON.parse(JSON.stringify(room)), id: uid(), name: newRoomName(p, room.name.replace(/\s*\d+$/, '') || 'Room') };
            for (const inst of r.scene) inst.id = uid();
            rooms.splice(i + 1, 0, r);
            changed('all'); render();
          }),
          btn('✏️', 'Rename', () => {
            const n = prompt('Room name:', room.name)?.trim();
            if (n && n !== room.name) { renameRoomReferences(room.name, n); room.name = n; changed('all'); render(); }
          }),
          btn('🗑', 'Delete', () => {
            if (rooms.length <= 1) { alert('A game needs at least one room.'); return; }
            if (!confirm(`Delete "${room.name}" and everything placed in it?`)) return;
            rooms.splice(i, 1);
            if (state.roomId === room.id) { state.roomId = rooms[0].id; state.selectedInstanceId = null; }
            changed('all'); render();
          }, rooms.length <= 1),
        ),
      );
    });
    // ＋ new room card
    cards.push(h('button', {
      style: { background: 'transparent', border: '2px dashed #262a34', borderRadius: '10px', color: '#9aa0ad', minHeight: '120px', fontSize: '15px', cursor: 'pointer' },
      onclick: () => {
        rooms.push({ id: uid(), name: newRoomName(p), scene: [] });
        earn('room.made');
        changed('all'); render();
      },
    }, '＋ New room'));
    body.replaceChildren(h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '10px' } }, cards));
  };

  render();
  close = sheet('🚪 Rooms', body, { wide: true });
}
