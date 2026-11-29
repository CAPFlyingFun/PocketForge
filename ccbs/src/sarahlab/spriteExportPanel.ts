/**
 * SPRITES FOR POCKETFORGE's controls (`spriteExport.ts` has why): in the Library tab under the characters. Plain DOM,
 * as the characters panel; it keeps its own choices and asks the room to photograph her (`hooks.run`).
 *
 *   NAME · DIRECTIONS 1 4 8 · CAMERA SIDE ¾ HIGH TOP · SIZE 64 .. 256 · SPEED (fps)
 *   WHAT: THIS POSE · WALK (frames) · library poses · his clips (frames)
 *   EXPORT SPRITES -> a .pfsprite.zip, a line saying what was made
 */
import {
  SPRITE_DIRECTIONS, SPRITE_SIZES, SPRITE_VIEWS, planSheet, spriteFileName,
  type SpriteOptions, type SpriteTake,
} from './spriteExport';

export const SPRITE_FIELD = Object.freeze({ status: 'sarahlab-sprite-status', size: 'sarahlab-sprite-size' });
export const SPRITE_ACTION = Object.freeze({
  directions: (n: number) => `sarahlab:sprite:directions:${n}`,
  view: (id: string) => `sarahlab:sprite:view:${id}`,
  size: (px: number) => `sarahlab:sprite:size:${px}`,
  still: 'sarahlab:sprite:still',
  walk: 'sarahlab:sprite:walk',
  pose: (id: string) => `sarahlab:sprite:pose:${id}`,
  clip: (id: string) => `sarahlab:sprite:clip:${id}`,
  go: 'sarahlab:sprite:go',
});

export interface SpriteExportHooks {
  /** The character's name now (the characters panel's), for the file. */
  defaultName(): string;
  /** The library's poses, and his clips with their length in seconds. */
  poses(): readonly { id: string; name: string }[];
  clips(): readonly { id: string; name: string; seconds: number }[];
  /** Photograph her: the file's bytes and name, or words for the screen. `progress` gets a line as it goes. */
  run(opts: SpriteOptions, progress: (line: string) => void): Promise<{ name: string; bytes: Uint8Array } | string>;
  download(name: string, type: string, data: Uint8Array): void;
}

export interface SpriteExportPanel {
  readonly element: HTMLElement;
  refresh(): void;
}

const CHIP = 'min-height:32px;padding:4px 10px;border:1px solid var(--sl-btn-line,#ffffff30);border-radius:8px;background:var(--sl-btn,#151b23);color:var(--sl-ink,#e8e2d8);font:600 11px system-ui;cursor:pointer';
const ON = 'var(--sl-on,#806020)';
const INPUT = 'width:56px;height:30px;padding:0 6px;border-radius:8px;border:1px solid var(--sl-btn-line,#ffffff30);background:var(--sl-field,#0d1117);color:var(--sl-ink,#e8e2d8);font:600 12px system-ui';

export function spriteExportPanel(hooks: SpriteExportHooks): SpriteExportPanel {
  // what is chosen (GAME TUNING: PocketForge's own defaults)
  let directions: 1 | 4 | 8 = 8, elevation = 30, frameSize = 128, fps = 10;
  let still = true, walk = true, walkFrames = 8;
  const poses = new Set<string>();
  const clips = new Map<string, number>(); // id -> frames
  let busy = false;

  const panel = document.createElement('details');
  panel.style.cssText = 'border-top:1px solid var(--sl-line,rgba(255,255,255,0.12));padding-top:6px';
  const summary = document.createElement('summary');
  summary.textContent = 'SPRITES FOR POCKETFORGE';
  summary.style.cssText = 'cursor:pointer;font:700 12px system-ui,sans-serif;letter-spacing:.08em;padding:4px 0';
  panel.appendChild(summary);
  const body = document.createElement('div');
  body.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:4px 0 8px';
  panel.appendChild(body);

  const note = (text: string) => { const p = document.createElement('div'); p.textContent = text; p.style.cssText = 'font:500 11px system-ui;opacity:.75;line-height:1.35'; return p; };
  const title = (text: string) => { const t = document.createElement('div'); t.textContent = text; t.style.cssText = 'font:700 11px system-ui;letter-spacing:.06em;opacity:.8'; return t; };
  const row = () => { const r = document.createElement('div'); r.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center'; return r; };
  const chip = (label: string, action: string, lit: () => boolean, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.dataset.action = action; b.style.cssText = CHIP;
    const paint = () => { b.style.background = lit() ? ON : 'var(--sl-btn,#151b23)'; };
    b.addEventListener('click', () => { if (busy) return; onClick(); refresh(); });
    paints.push(paint);
    return b;
  };
  const number = (value: () => number, set: (n: number) => void, min: number, max: number, label: string) => {
    const i = document.createElement('input');
    i.type = 'number'; i.inputMode = 'numeric'; i.min = String(min); i.max = String(max); i.style.cssText = INPUT;
    i.setAttribute('aria-label', label);
    i.addEventListener('change', () => { const n = Math.round(Number(i.value)); set(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : value()); refresh(); });
    inputs.push(() => { if (document.activeElement !== i) i.value = String(value()); });
    return i;
  };
  const paints: (() => void)[] = [];
  const inputs: (() => void)[] = [];

  body.appendChild(note('Photographs her as the room draws her (clothes, skin, face, hair) into one sprite sheet. In PocketForge: File › Import sprite sheet.'));

  // NAME
  const nameRow = row();
  const name = document.createElement('input');
  name.placeholder = 'name'; name.style.cssText = INPUT.replace('width:56px', 'flex:1;min-width:0');
  nameRow.append(title('NAME'), name);
  body.appendChild(nameRow);

  // DIRECTIONS, CAMERA, SIZE, SPEED
  const dirRow = row(); dirRow.appendChild(title('DIRECTIONS'));
  for (const n of SPRITE_DIRECTIONS) dirRow.appendChild(chip(String(n), SPRITE_ACTION.directions(n), () => directions === n, () => { directions = n; }));
  body.appendChild(dirRow);
  const viewRow = row(); viewRow.appendChild(title('CAMERA'));
  for (const v of SPRITE_VIEWS) viewRow.appendChild(chip(v.label, SPRITE_ACTION.view(v.id), () => elevation === v.elevation, () => { elevation = v.elevation; }));
  body.appendChild(viewRow);
  const sizeRow = row(); sizeRow.appendChild(title('SIZE'));
  for (const px of SPRITE_SIZES) sizeRow.appendChild(chip(`${px}`, SPRITE_ACTION.size(px), () => frameSize === px, () => { frameSize = px; }));
  body.appendChild(sizeRow);
  const fpsRow = row(); fpsRow.append(title('SPEED (FPS)'), number(() => fps, (n) => { fps = n; }, 1, 30, 'frames a second'));
  body.appendChild(fpsRow);

  // WHAT
  body.appendChild(title('WHAT TO PHOTOGRAPH'));
  const whatRow = row();
  whatRow.appendChild(chip('THIS POSE', SPRITE_ACTION.still, () => still, () => { still = !still; }));
  whatRow.appendChild(chip('WALK', SPRITE_ACTION.walk, () => walk, () => { walk = !walk; }));
  whatRow.append(note('frames'), number(() => walkFrames, (n) => { walkFrames = n; }, 2, 16, 'walk frames'));
  body.appendChild(whatRow);
  body.appendChild(note('Poses (one frame each):'));
  const poseRow = row(); body.appendChild(poseRow);
  const clipTitle = note('Your clips (frames each):'); body.appendChild(clipTitle);
  const clipRow = row(); body.appendChild(clipRow);

  const fillLists = () => {
    poseRow.replaceChildren(); clipRow.replaceChildren();
    paints.length = basePaints; inputs.length = baseInputs;
    for (const p of hooks.poses()) poseRow.appendChild(chip(p.name.toUpperCase(), SPRITE_ACTION.pose(p.id), () => poses.has(p.id), () => { if (poses.has(p.id)) poses.delete(p.id); else poses.add(p.id); }));
    const all = hooks.clips();
    clipTitle.style.display = all.length ? '' : 'none';
    for (const c of all) {
      clipRow.appendChild(chip(c.name.toUpperCase(), SPRITE_ACTION.clip(c.id), () => clips.has(c.id), () => { if (clips.has(c.id)) clips.delete(c.id); else clips.set(c.id, 8); }));
    }
  };

  // EXPORT
  const size = note(''); size.dataset.field = SPRITE_FIELD.size;
  const go = document.createElement('button');
  go.type = 'button'; go.textContent = 'EXPORT SPRITES'; go.dataset.action = SPRITE_ACTION.go;
  go.style.cssText = CHIP + ';font-weight:700;min-height:38px';
  const status = note(''); status.dataset.field = SPRITE_FIELD.status;
  body.append(size, go, status);
  const basePaints = paints.length, baseInputs = inputs.length;

  const options = (): SpriteOptions => {
    const takes: SpriteTake[] = [];
    if (still) takes.push({ name: 'still', kind: 'still', frames: 1 });
    if (walk) takes.push({ name: 'walk', kind: 'walk', frames: walkFrames });
    const known = new Map(hooks.poses().map((p) => [p.id, p.name]));
    for (const id of poses) if (known.has(id)) takes.push({ name: known.get(id)!, kind: 'pose', id, frames: 1 });
    const knownClips = new Map(hooks.clips().map((c) => [c.id, c.name]));
    for (const [id, frames] of clips) if (knownClips.has(id)) takes.push({ name: knownClips.get(id)!, kind: 'clip', id, frames });
    return { name: name.value.trim() || hooks.defaultName() || 'Character', directions, elevation, frameSize, fps, takes };
  };

  go.addEventListener('click', async () => {
    if (busy) return;
    const opts = options(), plan = planSheet(opts);
    if (plan.tooBig) { status.textContent = plan.tooBig; return; }
    busy = true; go.disabled = true; go.style.opacity = '.5';
    status.textContent = 'Photographing… keep the room open.';
    try {
      const made = await hooks.run(opts, (line) => { status.textContent = line; });
      if (typeof made === 'string') { status.textContent = made; return; }
      hooks.download(made.name, 'application/zip', made.bytes);
      status.textContent = `Saved ${made.name} (${(made.bytes.length / 1048576).toFixed(1)} MB): open it in PocketForge, File › Import sprite sheet.`;
    } catch (e) {
      status.textContent = `Could not make the sprites: ${e instanceof Error ? e.message : String(e)}`;
    } finally { busy = false; go.disabled = false; go.style.opacity = '1'; refresh(); }
  });

  function refresh(): void {
    if (!name.value && document.activeElement !== name) name.placeholder = hooks.defaultName() || 'name';
    for (const p of paints) p();
    for (const i of inputs) i();
    const plan = planSheet(options());
    size.textContent = plan.tooBig ?? `${plan.takes.length} animation${plan.takes.length === 1 ? '' : 's'} x ${directions} direction${directions === 1 ? '' : 's'} · sheet ${plan.width} x ${plan.height} px · ${spriteFileName(options().name)}`;
  }

  panel.addEventListener('toggle', () => { if ((panel as HTMLDetailsElement).open) { fillLists(); refresh(); } });
  fillLists(); refresh();
  return { element: panel, refresh: () => { fillLists(); refresh(); } };
}
