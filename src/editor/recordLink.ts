// editor/recordLink.ts
// ------------------------------------------------------------
// 🎬 SHOW ME WHAT YOU MEAN, wired in: a minute's recording of what's done in the editor (record/), offered as a
// mechanic, a Say it command or a workflow -- through the mechanics screens and My Library, like everything else.
// ------------------------------------------------------------
import { currentRecording, isRecording, recordHooks, startRecordBar } from '../record/recordBar';
import { mechanicsHooks } from './mechanicsHooks';
import { library } from './libraryLink';

/** 🎬 Start recording (or stop the one under way: its sheet opens). */
export function toggleRecording() {
  if (isRecording()) { currentRecording()?.stop(); return; }
  startRecordBar(recordHooks(mechanicsHooks(), async (def) => (await library()).put('workflow', def, 'mine')));
}
export { isRecording };
