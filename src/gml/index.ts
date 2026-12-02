// gml/index.ts
// ------------------------------------------------------------
// 🎮 GML LINES INTO BLOCKS (types.ts GmlApi): GameMaker-style script -- and PocketForge's own code, mixed in -- read
// statement by statement and turned into blocks wherever a block means exactly the same; everything else stays code,
// exactly as typed, with why (never converted wrongly, never dropped).
//
//   lex.ts        the script as tokens (GML's strings, numbers and signs; a phone's “quotes” and —)
//   parse.ts      the tokens as statements and sums, each with where it is
//   looks.ts      code or a sentence? (looksLikeCode)
//   match.ts      GameMaker's names for the game's nodes, sounds and rooms (obj_bullet → Bullet)
//   table.ts      what GML's names and functions are in PocketForge
//   expr.ts       a sum written for a block's box
//   templates.ts  PocketForge's own lines back into the blocks that write them (checked by writing them again)
//   convert.ts    statements into blocks; what stays code, and why
//
// THE SUBSET THAT BECOMES BLOCKS: assignments (= += -= *= /= ++ -- and the rest) to a copy's own values (x, y, speed,
// direction, hspeed, vspeed, gravity, image_angle, image_alpha, image_speed = 0…), its variables, 🌐 global ones, the
// thing touched's and a copy's (other.hp, Ship1.hp), every copy's (obj_rock.hp = 0), score / lives / health, alarm[n];
// calls of instance_destroy, instance_create_layer / _depth, audio_play_sound / stop, room_goto(_next) / room_restart,
// game_restart, show_message, motion_set, move_towards_point, alarm_set; `with (other) instance_destroy()`; if / else
// (else if); exit; and every block's own PocketForge code. Not planned (they stay code): with, for, while, do,
// repeat, switch, functions and scripts, structs, ds_ functions, accessors, arrays beyond reading.
// ------------------------------------------------------------
import type { GmlApi } from './types';
import { gmlToBlocks } from './convert';
import { looksLikeCode } from './looks';
import { templateBlocks } from './templates';

export type { GmlApi, GmlKept, GmlResult } from './types';
export { gmlToBlocks, looksLikeCode };

/** The blocks a PocketForge line can come back as (each has a template of its own code). */
export { templateBlocks };

/** 🎮 GML lines into blocks. */
export const GML: GmlApi = { looksLikeCode, gmlToBlocks };

// 🎮 fuller GML scripts: a Custom code block written in GML read into the runtime's JavaScript, and GameMaker's
// functions the runtime spreads into its own (runtime.ts)
export { gmlScriptToJs } from './script';
export { gmlFunctions, GML_FUNCTION_NAMES } from './functions';
