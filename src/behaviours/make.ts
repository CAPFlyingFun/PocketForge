// behaviours/make.ts
// ------------------------------------------------------------
// 🧲 Small helpers a behaviour uses to write its events: a block, a Custom
// code block, an event, a setting read as a number or as on / off, and a
// number or words written into code.
//
// THE RULES FOR A BEHAVIOUR'S CODE (it runs inside `with (self.vars)` and the
// game's names, like every block -- runtime.ts compile()):
//   - never `var`: inside `with`, `var x = 1` can set self.x. Use const / let,
//     and keep them inside { } (an if's, or a block's of their own), so two
//     Custom code blocks in one event never clash;
//   - no `return` at the top of a block: once it's turned into events, blocks
//     put under it must still run. Use if (…) { … } instead;
//   - what it keeps about a copy goes in self.vars._name (one object, its
//     name starting with _ : not one of yours), so it's saved and carried to
//     the next room with the rest of the copy's variables.
// ------------------------------------------------------------
import type { Action, EventDef } from '../types';
import type { SettingValue } from './types';

/** A block by its id (blocks.ts), with what's typed in its boxes. */
export const block = (id: string, args: Record<string, string | number | boolean> = {}): Action => ({ block: id, args });
/** A Custom code block. */
export const code = (text: string): Action => ({ block: 'code', args: { code: text.replace(/^\n+/, '').replace(/\n*$/, '\n') } });
/** An event: its type (blocks.ts EVENT_TYPES), its blocks, and its setting (seconds, a message's name…). */
export const event = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });

/** A setting as a number: its fallback when it's blank or not a number, kept between min and max. */
export function num(v: SettingValue | undefined, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
/** A live number setting that is not a plain number: an expression (`{Power} * 2`, `{Boss.w}`), worked out as the game runs. */
export const isLive = (v: SettingValue | undefined) => typeof v === 'string' && v.trim() !== '' && !Number.isFinite(Number(v));
/** (code) A live number setting: its number as it is, or its expression -- `{x}` is x, as in a formula -- read each time, kept
 *  between min and max, and its fallback when it isn't a number. */
export function liveCode(v: SettingValue | undefined, fallback: number, min = -Infinity, max = Infinity): string {
  if (!isLive(v)) return lit(num(v, fallback, min, max));
  const expr = String(v).replace(/\{\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\}/g, '($1)');
  const lo = Number.isFinite(min) ? lit(min) : '-Infinity', hi = Number.isFinite(max) ? lit(max) : 'Infinity';
  return `(() => { try { const v = Number(eval(${JSON.stringify(expr)})); return Number.isFinite(v) ? Math.max(${lo}, Math.min(${hi}, v)) : ${lit(fallback)}; } catch (e) { return ${lit(fallback)}; } })()`;
}
/** A setting left blank (an empty box: "the room's tile size"). */
export const blank = (v: SettingValue | undefined) => v === undefined || (typeof v === 'string' && v.trim() === '');
/** A setting as on / off ("false", "0" and "" are off). */
export const bool = (v: SettingValue | undefined) => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && !['', 'false', '0', 'no', 'off'].includes(v.trim().toLowerCase()));
/** A setting as words (trimmed). */
export const text = (v: SettingValue | undefined) => (v === undefined || v === null ? '' : String(v).trim());
/** Words put in a `//` comment on one line: a line break in a name (pasted, or an imported project's) would end it. */
export const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');

/** A number written into code: 12, 0.4, -3 (never 0.30000000000000004). */
export const lit = (n: number) => String(Math.round(n * 1000) / 1000);
/** Words written into code, in quotes ("Rock, Tower"; "can't go"). */
export const q = (s: string) => JSON.stringify(s);
/** Every line of some code moved in by `pad` (empty lines stay empty). */
export const indent = (code: string, pad = '  ') => code.split('\n').map((l) => (l.trim() ? pad + l : l)).join('\n');
/** Lines of code, the ones left out (false, null, '') dropped: lines('a', on && 'b'). */
export const lines = (...ls: (string | false | null | undefined)[]) => ls.filter((l): l is string => typeof l === 'string' && l !== '').join('\n');

/**
 * 📨 A "When it gets message …" event a behaviour offers: it rings when the behaviour sends that message to this
 * copy (game.send('picked up', self)). Its first block is a comment saying who sends it; your blocks go under it.
 */
export function messageEvent(message: string, comment: string): EventDef {
  return event('message', [code(comment.split('\n').map((l) => `// ${l}`).join('\n'))], message);
}
