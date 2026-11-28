// editor/studioRef.ts
// ------------------------------------------------------------
// The editor's one 3D drawer (LiveModels), once it exists, for whoever needs
// it without loading the 3D code: ▶ Play hands it to the game, so a game and
// the editor's live preview share ONE WebGL canvas and the preview's Character
// Builder room is handed to the game (and back) instead of loading a second
// copy of her — on a phone, two copies ran it out of memory.
// ------------------------------------------------------------
import type { LiveModels } from '../live3d';

/** The live preview's character, in the drawer (one at a time). */
export const PREVIEW_ID = -7001;

let studio: LiveModels | null = null;
export const setStudio = (s: LiveModels) => { studio = s; };
export const existingStudio = (): LiveModels | null => studio;
