// checker/types.ts
// ------------------------------------------------------------
// 🩺 THE PROJECT CHECKER: reads a whole project -- its nodes, what names what, behaviours, mechanics, rules, rooms --
// and says what's wrong or missing, each with a GUIDED FIX: changes through the operations layer (one tap, Review
// changes first), or a workflow to answer (fixes are workflows too: "No node is playable" opens player controls).
// It reads blocks, behaviours, mechanics and rules; a Custom code block is read as code, its meaning never claimed.
// ------------------------------------------------------------
import type { Op } from '../ops/types';

/** Where an issue is, so the editor can take the maker there. */
export interface IssueWhere { node?: string; room?: string; event?: number; block?: number; behaviour?: string; rules?: 'game' | string }

export interface Issue {
  /** Stable: the rule's id and what it's about ("missing-node:Ship:Bullet") -- the same issue keeps its id. */
  id: string;
  /** The rule that found it. */
  rule: string;
  /** 'error': the game won't do what it says; 'warning': it probably won't; 'tip': it could be better. */
  level: 'error' | 'warning' | 'tip';
  /** What's wrong, in words for a person. */
  text: string;
  where: IssueWhere;
  /** How to fix it: changes (looked at first), or a workflow to answer. */
  fix?: { label: string; ops?: Op[]; workflow?: string; answers?: Record<string, unknown> };
}

/** One rule: what it checks, and the issues it finds in a project. */
export interface CheckRule {
  id: string;
  /** What it checks, in a line. */
  what: string;
  check: (p: import('../types').Project) => Issue[];
}

/** The checker's entry points (checker/index.ts). */
export interface CheckerApi {
  /** Every rule there is. */
  rules(): CheckRule[];
  /** 🩺 Check a whole project: errors first, then warnings, then tips (each rule's issues in the order found). */
  checkProject(p: import('../types').Project): Issue[];
}
