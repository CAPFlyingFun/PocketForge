// words/packs/native/index.ts
// ------------------------------------------------------------
// 📘 NATIVE: PocketForge's own words for every block, event, behaviour and editor change, as the editor names them
// ("Add 1 to score", "When this is tapped", "Hangs by a joint") and the plain ways people say the same.
// Kept in parts, a file each (several hands write them): synonyms, blocks (two halves), events, behaviours, editor.
// ------------------------------------------------------------
import { packOf } from '../../pack';
import { SYNONYMS } from './synonyms';
import { BLOCKS_A } from './blocksA';
import { EVENTS } from './events';
import { BLOCKS_B } from './blocksB';
import { BEHAVIOURS } from './behaviours';
import { EDITOR } from './editor';

export const NATIVE = packOf(
  { id: 'native', name: 'Native', icon: '📘', version: 1, what: 'PocketForge’s own words for every block, event, behaviour and change.' },
  [SYNONYMS, EVENTS, BLOCKS_A, BLOCKS_B, BEHAVIOURS, EDITOR],
);
