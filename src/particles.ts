// particles.ts
// ------------------------------------------------------------
// ✨ PARTICLES: little bits thrown out of a point -- sparks, smoke, confetti,
// hearts, stars, an explosion -- that fly, fall, fade and go (GameMaker's
// particle systems, kept to ready-made looks). Each is drawn in the room
// (the camera moves them with everything), over the objects.
// game.burst('sparks', x, y, count?) or self.burst('confetti'); any emoji
// as its own look: game.burst('🍃', x, y).
// ------------------------------------------------------------

interface Bit {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  size: number; grow: number;
  color: string; emoji: string;
  gravity: number; drag: number;
  rot: number; vr: number;
  shape: 'dot' | 'square' | 'emoji' | 'ring';
  /** (where it started, down the room: in 3D, how far it has flown up) */
  y0?: number;
}

/** How a kind of particle looks and moves (speeds in pixels a second; GAME TUNING by eye). */
interface Look {
  count: number;
  speed: [number, number];
  /** Direction range in degrees (0 right, 90 up); [0, 360] all round. */
  dir: [number, number];
  life: [number, number];
  size: [number, number];
  grow: number;
  gravity: number;
  drag: number;
  colors?: string[];
  emojis?: string[];
  shape: Bit['shape'];
  spin?: number;
}

export const PARTICLE_LOOKS: Record<string, Look & { label: string }> = {
  sparks: { label: '✨ Sparks', count: 18, speed: [120, 320], dir: [0, 360], life: [0.25, 0.6], size: [2, 4], grow: -2, gravity: 300, drag: 1.5, colors: ['#fff7a8', '#ffd23f', '#ff9f1c'], shape: 'dot' },
  smoke: { label: '💨 Smoke', count: 10, speed: [15, 50], dir: [60, 120], life: [0.8, 1.6], size: [8, 14], grow: 18, gravity: -40, drag: 1, colors: ['#9aa0a6', '#c4c8cc', '#7d838a'], shape: 'dot' },
  confetti: { label: '🎊 Confetti', count: 30, speed: [150, 380], dir: [50, 130], life: [1.2, 2.2], size: [4, 7], grow: 0, gravity: 420, drag: 1.2, colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff70a6'], shape: 'square', spin: 12 },
  hearts: { label: '❤️ Hearts', count: 6, speed: [30, 80], dir: [70, 110], life: [1, 1.6], size: [14, 22], grow: 4, gravity: -60, drag: 0.8, emojis: ['❤️', '💖', '💕'], shape: 'emoji' },
  stars: { label: '⭐ Stars', count: 10, speed: [60, 180], dir: [0, 360], life: [0.5, 1], size: [10, 18], grow: -6, gravity: 0, drag: 2, emojis: ['⭐', '✨', '🌟'], shape: 'emoji', spin: 4 },
  explosion: { label: '💥 Explosion', count: 26, speed: [80, 300], dir: [0, 360], life: [0.35, 0.9], size: [5, 11], grow: 10, gravity: 40, drag: 2.5, colors: ['#fff3b0', '#ffb703', '#fb8500', '#e63946', '#6c757d'], shape: 'dot' },
  dust: { label: '🟤 Dust', count: 8, speed: [20, 70], dir: [20, 160], life: [0.4, 0.8], size: [4, 7], grow: 6, gravity: 30, drag: 3, colors: ['#c8b89a', '#a89474', '#e0d4bc'], shape: 'dot' },
  bubbles: { label: '🫧 Bubbles', count: 8, speed: [20, 60], dir: [70, 110], life: [1, 2], size: [4, 9], grow: 2, gravity: -50, drag: 0.6, colors: ['#bde0fe'], shape: 'ring' },
  splash: { label: '💧 Splash', count: 14, speed: [100, 240], dir: [40, 140], life: [0.4, 0.8], size: [3, 5], grow: -2, gravity: 600, drag: 0.5, colors: ['#4cc9f0', '#90e0ef', '#caf0f8'], shape: 'dot' },
  leaves: { label: '🍃 Leaves', count: 6, speed: [20, 60], dir: [200, 340], life: [1.5, 2.5], size: [12, 16], grow: 0, gravity: 40, drag: 1, emojis: ['🍃', '🍂'], shape: 'emoji', spin: 3 },
};
export const PARTICLE_CHOICES: [string, string][] = Object.entries(PARTICLE_LOOKS).map(([id, l]) => [id, l.label]);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
/** Most bits alive at once (a phone keeps its frame rate). */
const MOST = 1500;

export class Particles {
  /** ⏬ Lighter (the game's quality is low): fewer bits in a burst, and fewer at once. */
  light = false;
  private bits: Bit[] = [];

  /** Throw out a burst: a look's name, or any emoji (its own little burst of it). */
  burst(kind: string, x: number, y: number, count?: number, colour?: string) {
    const look = PARTICLE_LOOKS[kind] ?? (kind ? { ...PARTICLE_LOOKS.stars, emojis: [kind], count: 8 } : PARTICLE_LOOKS.sparks);
    const n = Math.max(0, Math.min(300, Math.round((count ?? look.count) * (this.light ? 0.4 : 1))));
    for (let i = 0; i < n && this.bits.length < (this.light ? MOST / 3 : MOST); i++) {
      const d = (rnd(look.dir[0], look.dir[1]) * Math.PI) / 180, v = rnd(look.speed[0], look.speed[1]);
      const life = rnd(look.life[0], look.life[1]);
      this.bits.push({
        x, y, y0: y, vx: Math.cos(d) * v, vy: -Math.sin(d) * v, life, max: life,
        size: rnd(look.size[0], look.size[1]), grow: look.grow,
        color: colour || (look.colors ? pick(look.colors) : '#fff'), emoji: look.emojis ? pick(look.emojis) : '',
        gravity: look.gravity, drag: look.drag, rot: Math.random() * 6.28, vr: (look.spin ?? 0) * (Math.random() * 2 - 1), shape: look.shape,
      });
    }
  }

  step(dt: number) {
    if (!this.bits.length) return;
    const keep: Bit[] = [];
    for (const b of this.bits) {
      b.life -= dt;
      if (b.life <= 0) continue;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k; b.vy = b.vy * k + b.gravity * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.size = Math.max(0.5, b.size + b.grow * dt);
      b.rot += b.vr * dt;
      keep.push(b);
    }
    this.bits = keep;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.bits.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const b of this.bits) {
      const t = b.life / b.max;
      ctx.globalAlpha = Math.min(1, t * 2.5);
      if (b.shape === 'emoji') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.font = `${b.size}px system-ui, "Apple Color Emoji", sans-serif`;
        ctx.fillText(b.emoji, 0, 0);
        ctx.restore();
      } else if (b.shape === 'square') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      } else if (b.shape === 'ring') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /** In a 3D room: each drawn where the camera sees it (its x, y on the floor; 24 room pixels up, rising as it flies up). */
  drawProjected(ctx: CanvasRenderingContext2D, at: (x: number, y: number, z: number) => { sx: number; sy: number; k: number } | null) {
    if (!this.bits.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const b of this.bits) {
      // (what flies up the screen in 2D goes up off the floor in 3D)
      const p = at(b.x, b.y0 ?? b.y, 24 + Math.max(0, (b.y0 ?? b.y) - b.y));
      if (!p) continue;
      const t = b.life / b.max, r = b.size * p.k;
      ctx.globalAlpha = Math.min(1, t * 2.5);
      if (b.shape === 'emoji') { ctx.font = `${b.size * p.k}px system-ui, "Apple Color Emoji", sans-serif`; ctx.fillText(b.emoji, p.sx, p.sy); }
      else if (b.shape === 'ring') { ctx.strokeStyle = b.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.stroke(); }
      else { ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(p.sx, p.sy, b.shape === 'square' ? r * 0.7 : r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  clear() { this.bits = []; }
  get count() { return this.bits.length; }
}
