// words/packs/native/synonyms.ts
// ------------------------------------------------------------
// 📘 Native words that mean the same. Each list's FIRST word is the one entries use: a sentence's "health" reads as
// "hp" wherever an entry says hp. (A variable's own name is always itself: "hp" finds a variable called hp, and
// "health" finds it too through this list.) Taken from Say it's first tables (sayIt.ts).
// A list is read BOTH WAYS -- a phrase's words and a sentence's alike -- so only words that mean the same in EVERY
// sentence go together ("add" is not "create": "add 10 to the score"; "touch" is not "tap": "when it touches a rock").
// ------------------------------------------------------------
import type { PackPart } from '../../types';

export const SYNONYMS: PackPart = {
  entries: [],
  synonyms: [
    ['hp', 'health', 'hitpoints'],
    ['lives', 'life'],
    ['ammo', 'bullets'],
    ['range', 'reach'],
    ['destroy', 'delete', 'remove', 'kill', 'erase'],
    ['spawn', 'create'],
    ['tapped', 'clicked'],
    ['tap', 'click'],
    ['fast', 'quick', 'speedy'],
    ['big', 'large', 'huge'],
    ['small', 'little', 'tiny'],
    ['jump', 'hop', 'leap'],
    ['rotate', 'spin'],
    ['show', 'display'],
  ],
};
