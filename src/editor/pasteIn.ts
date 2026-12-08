// pasteIn.ts
// ------------------------------------------------------------
// 📋 PASTE: read what is on the device's clipboard (only ever after a tap: iPhone Safari refuses otherwise) and ALWAYS ASK
// what it should become -- nothing is made on its own (Joshua, 2026-12-08). Today: a picture -> a sprite; a single emoji ->
// an emoji sprite. Text as a label or as code is asked of him next. iOS limits: an animated GIF arrives as one still, a PDF may
// arrive as a preview picture, and there is no text-reading (OCR) offline.
// ------------------------------------------------------------
import { h, sheet, toast } from '../ui';
import { state, changed, selectedObject } from './state';
import { addEmoji, addPicture } from './spriteAdd';
import { keepPasteTextPref, pasteTextPref, type PasteText } from './pastePrefs';

/** One emoji (with any joiners / modifiers), nothing else. */
const ONE_EMOJI = /^\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*$/u;

const choiceSheet = (title: string, note: string, preview: Node | null, options: [string, string, () => void][]) => {
  let close = () => { /* set below */ };
  const body = h('div', { class: 'paste-body', style: 'display:flex;flex-direction:column;gap:10px' },
    h('p', { class: 'hint' }, note), preview,
    ...options.map(([label, tip, act]) => h('button', { class: 'btn', title: tip, onclick: () => { close(); act(); } }, label)),
    h('button', { class: 'btn small', onclick: () => close() }, 'Cancel'));
  close = sheet(title, body);
};

/** 📋 Look at the clipboard and ask what to do with it. Call from a tap. */
export async function openPaste(after?: () => void): Promise<void> {
  if (!navigator.clipboard?.read) { toast('This browser can’t read the clipboard here. Use Sprite → Picture instead.', 3200); return; }
  let items: ClipboardItem[];
  try { items = await navigator.clipboard.read(); } catch { toast('Allow “Paste” to let PocketForge look at your clipboard.', 3200); return; }
  for (const it of items) {
    const img = it.types.find((t) => t.startsWith('image/'));
    if (img) {
      const blob = await it.getType(img);
      const url = URL.createObjectURL(blob);
      const ext = img.split('/')[1]?.replace('+xml', '') || 'png';
      const preview = h('img', { src: url, style: 'max-width:100%;max-height:180px;object-fit:contain;border-radius:8px;background:#0003;align-self:center' });
      choiceSheet('📋 You pasted a picture', 'What should it be?', preview, [
        ['🎨 A sprite (a new object)', 'Makes an object that looks like this picture', async () => {
          try { await addPicture(new File([blob], `Pasted.${ext}`, { type: img })); after?.(); } catch (err) { toast(`Could not add that: ${(err as Error).message}`, 4000); }
        }],
      ]);
      return;
    }
    if (it.types.includes('text/plain')) {
      const text = (await (await it.getType('text/plain')).text()).trim();
      if (!text) continue;
      if (ONE_EMOJI.test(text)) {
        choiceSheet('📋 You pasted an emoji', 'What should it be?', h('div', { style: 'font-size:48px;text-align:center' }, text), [
          ['😀 An emoji sprite (a new object)', 'Makes an object that looks like this emoji', () => { addEmoji(text); after?.(); }],
        ]);
        return;
      }
      pastedText(text, after);
      return;
    }
  }
  toast('Nothing on the clipboard I can use yet (pictures and emoji so far).', 3000);
}

/** 📝 A label on the screen (its few quick questions), or 💻 a Custom code block in the picked node's "When created" event. */
const asLabel = (text: string) => { void import('./uiQuick').then((m) => m.quickSetup('text', 'other', text)); };
function asCode(text: string, after?: () => void) {
  const obj = selectedObject();
  if (!obj) { toast('Pick an object first: the code goes in its “When created”.', 3200); return; }
  let ev = obj.events.find((e) => e.type === 'create');
  if (!ev) { ev = { type: 'create', actions: [] }; obj.events.push(ev); }
  ev.actions.push({ block: 'code', args: { code: text, lang: 'js' } });
  changed('all'); toast(`💻 Added to ${obj.name}'s “When created” as Custom code`, 2600); after?.();
}

/** Pasted text: ask every time unless "remember" was ticked (changed under 🧰 More › Pasted text). */
function pastedText(text: string, after?: () => void) {
  const go = (what: Exclude<PasteText, 'ask'>) => { if (what === 'label') asLabel(text); else asCode(text, after); };
  const pref = pasteTextPref();
  if (pref !== 'ask') { go(pref); return; }
  let remember = false;
  const tick = h('label', { class: 'check5', style: 'display:flex;gap:8px;align-items:center' },
    h('input', { type: 'checkbox', 'data-role': 'paste-remember', onchange: (e: Event) => { remember = (e.target as HTMLInputElement).checked; } }),
    'Remember my choice and don’t ask again (change it in 🧰 More › Pasted text)');
  const keep = (what: Exclude<PasteText, 'ask'>) => () => { if (remember) keepPasteTextPref(what); go(what); };
  choiceSheet('📋 You pasted text', 'What should it be?', h('div', { style: 'display:flex;flex-direction:column;gap:8px' },
    h('pre', { class: 'mono', style: 'max-height:140px;overflow:auto;white-space:pre-wrap;margin:0' }, text.slice(0, 600)), tick), [
    ['📝 A label on the screen', 'Words shown in the game', keep('label')],
    ['💻 Code (Custom code in the picked object)', 'Added to its “When created”', keep('code')],
  ]);
}
