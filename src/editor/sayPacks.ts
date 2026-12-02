// editor/sayPacks.ts
// ------------------------------------------------------------
// 🗂 SAY IT'S WORDS: which vocabulary packs 💬 Say it reads with -- 📘 Native (always: PocketForge's own words), 🌱
// Beginner English, 🎮 GML words, and any kept in My Library or a Forge Pack -- each switched on or off, kept on the
// device. And the custom commands that are on, with where to make one.
// ------------------------------------------------------------
import { h, sheet, toast } from '../ui';
import { allPacks, commandsOn, packsOff, setPackOn } from './sayHere';

export function openSayPacks() {
  const off = packsOff();
  const rows = allPacks().map((p) => {
    const always = p.id === 'native';
    const box = h('input', { type: 'checkbox', checked: always || !off.has(p.id), disabled: always, 'aria-label': p.name, onchange: (e: Event) => {
      const on = (e.target as HTMLInputElement).checked;
      setPackOn(p.id, on);
      toast(`${p.icon} ${p.name}: ${on ? 'on' : 'off'}`, 1200);
    } });
    return h('label', { class: 'say-pack' },
      box,
      h('span', { class: 'say-pack-ico' }, p.icon),
      h('span', { class: 'say-pack-text' }, h('b', null, `${p.name}${always ? ' (always on)' : ''}`), h('span', { class: 'hint tiny' }, `${p.what} · ${p.entries.length} phrases`)));
  });
  const cmds = commandsOn();
  sheet('🗂 Say it’s words', h('div', { class: 'say-packs' },
    h('p', { class: 'hint' }, 'The words 💬 Say it understands come in packs. Switch a pack off and its phrases aren’t read.'),
    ...rows,
    h('div', { class: 'section-title' }, '💬 Your own commands'),
    h('p', { class: 'hint tiny' }, cmds.length
      ? `${cmds.length} on: ${cmds.map((c) => `“${c.command?.phrases[0] ?? c.name}”`).slice(0, 4).join(', ')}${cmds.length > 4 ? '…' : ''}. Change them in File › 📚 My Library or a node’s 🧩 Mechanics card.`
      : 'None yet. Save a group of events as a mechanic (its ⋯ menu › 🧩 Save as mechanic) and give it a phrase to make it a command.')));
}
