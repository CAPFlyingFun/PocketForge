// (the editor's 🐞 Output lines, shared with the Output window: editor.ts fills it in, the window only reads and calls)
import type { LogWhere } from '../../runtime';
export type OutLine = { at: string; msg: string; kind: 'error' | 'info'; where?: LogWhere };
export const outputHook: { lines: OutLine[]; goTo?: (w: LogWhere) => void; clear?: () => void; changed?: () => void } = { lines: [] };
