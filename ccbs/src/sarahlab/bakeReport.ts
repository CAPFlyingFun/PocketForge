/**
 * THE BAKE ROOM'S REPORT (pure but for the zip; Joshua, 2026-12-02: "Add a test bake room, you do your work and I open
 * the ?=bakeroom… and then can view it a lot faster, share issues… comment issues in the file I share back with you…
 * maybe the export could take a snapshot, comment and place in a ZIP?"). The room's checks are run on his own device
 * (bakeRoom.ts), where a frame is a fraction of a second, and what they read and the pictures he pins notes on are handed
 * back as one zip for the lead to read:
 *
 *   report.json              what was run, on what, what it read, his notes (format `ccbs-bake-report` v1)
 *   snapshots/NN-<label>.jpg each picture with his pins drawn on it (the pins also in report.json, as shares of it)
 *   files/<name>             the exported game files, when he asks for them
 */
import { zipSync } from 'fflate';

export const BAKE_REPORT_FORMAT = 'ccbs-bake-report';
export const BAKE_REPORT_VERSION = 1;

/** A note pinned on a picture: where (shares of its width and height, from its top left) and what he says of it. */
export interface BakePin { readonly n: number; readonly x: number; readonly y: number; readonly note: string }

export interface BakeShot {
  readonly label: string;
  /** ISO time it was taken */
  readonly at: string;
  readonly width: number;
  readonly height: number;
  readonly pins: readonly BakePin[];
  readonly note: string;
  /** what the room said it was showing when it was taken (her pose, belly, game body…) */
  readonly view?: Record<string, unknown>;
}

export interface BakeStep { readonly what: string; readonly ms: number; readonly said?: string }

export interface BakeCheck {
  readonly name: string;
  readonly started: string;
  readonly ms: number;
  readonly steps: readonly BakeStep[];
  readonly readings: Record<string, unknown>;
  readonly error?: string;
  readonly stopped?: boolean;
}

export interface BakeReport {
  readonly builder: { readonly version: string; readonly commit: string; readonly date: string; readonly url: string; readonly preview: boolean };
  readonly device: Record<string, unknown>;
  readonly started: string;
  readonly saved: string;
  readonly checks: readonly BakeCheck[];
  readonly note: string;
  readonly errors: readonly string[];
}

/** A label as a file name's part: lower case, letters and digits, dashes between, at most 40. */
export function slug(label: string): string {
  const s = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return s || 'picture';
}

/** A check's time as a clock: 0:07, 1:42, 1:02:05. */
export function clock(ms: number): string {
  const t = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/** The zip's name for the Nth picture (1 on). */
export function shotFile(index: number, label: string): string {
  return `snapshots/${String(index).padStart(2, '0')}-${slug(label)}.jpg`;
}

/** Pins kept to the picture (0..1) and numbered 1 on in the order given; empty notes kept (a pin alone points). */
export function cleanPins(pins: readonly BakePin[]): BakePin[] {
  return pins.map((p, i) => ({ n: i + 1, x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)), note: p.note.trim() }));
}

/**
 * The zip handed back: report.json (the report, and each picture's file name, pins and note), each picture's JPEG (as
 * given: drawn with its pins by the caller), and `files/` what else is given. Pictures and files are stored, not
 * compressed again (JPEG and glTF's own packing); the report is deflated.
 */
export function packBakeReport(report: BakeReport, shots: readonly { readonly shot: BakeShot; readonly jpeg: Uint8Array }[], files: Record<string, Uint8Array> = {}): { name: string; data: Uint8Array } {
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  const listed = shots.map(({ shot, jpeg }, i) => {
    const file = shotFile(i + 1, shot.label);
    entries[file] = [jpeg, { level: 0 }];
    return { file, ...shot, pins: cleanPins(shot.pins), note: shot.note.trim() };
  });
  const fileNames: string[] = [];
  for (const [name, bytes] of Object.entries(files)) {
    const safe = name.replace(/[\\/]+/g, '_');
    entries[`files/${safe}`] = [bytes, { level: 0 }];
    fileNames.push(`files/${safe}`);
  }
  const json = { format: BAKE_REPORT_FORMAT, version: BAKE_REPORT_VERSION, ...report, note: report.note.trim(), shots: listed, files: fileNames };
  entries['report.json'] = [new TextEncoder().encode(JSON.stringify(json, null, 1)), { level: 6 }];
  const stamp = report.saved.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');
  return { name: `bake-report-${stamp}.zip`, data: zipSync(entries) };
}

/** A data URL's bytes. */
export function dataUrlBytes(url: string): Uint8Array {
  const comma = url.indexOf(',');
  if (comma < 0 || !url.slice(0, comma).endsWith(';base64')) throw new Error('not a base64 data URL');
  const bin = atob(url.slice(comma + 1)), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
