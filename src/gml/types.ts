// gml/types.ts
// ------------------------------------------------------------
// 🎮 GML LINES INTO BLOCKS: GameMaker-style script -- and PocketForge's own code, mixed in -- read line by line and
// turned into typed blocks where a block fits: assignments (hp -= 1, score += 10, x = 100), calls of the functions
// PocketForge knows (instance_destroy(), instance_create_layer(x, y, "Instances", obj_bullet),
// audio_play_sound(snd_hit, 1, false), room_goto_next()...), expressions, comparisons and if / else. ANYTHING ELSE
// STAYS CODE: a Custom code block with exactly its lines, never converted wrongly and never dropped.
// ------------------------------------------------------------
import type { Action, Project } from '../types';

export interface GmlKept {
  /** The first line (from 1) of what was kept as code. */
  line: number;
  /** Its text. */
  text: string;
  /** Why it wasn't turned into a block, in words ("with blocks aren't turned into blocks"). */
  why: string;
}

export interface GmlResult {
  /** The blocks, in order: a part no block fits is a Custom code block ('code') holding exactly its lines. */
  actions: Action[];
  /** What was kept as code, and why. */
  kept: GmlKept[];
  /** It couldn't be read at all (a ( with no ), a string never closed…): `actions` is then ONE code block, all of it. */
  problems: string[];
}

export interface GmlApi {
  /** Whether what's typed looks like code rather than a sentence ("hp -= 1", "instance_destroy();", "if (x > 3) {"). */
  looksLikeCode(text: string): boolean;
  /**
   * Turn script into blocks for a node (`node`: its id -- names like obj_bullet / snd_hit / rm_level2 are matched to the
   * project's own nodes, sounds and rooms: "obj_bullet" is the node Bullet, "snd_hit" the sound hit).
   */
  gmlToBlocks(code: string, p: Project, node?: string): GmlResult;
}
