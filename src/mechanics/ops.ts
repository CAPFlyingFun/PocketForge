// mechanics/ops.ts
// ------------------------------------------------------------
// 🧩 The operations layer's changes for mechanics (ops/types.ts: mechanic.use, .set, .remove, .update), each with its
// check, its words and how it's done, built from ops/core.ts as ops/index.ts's own are. (A STAND-IN until the
// mechanics module is written: each refuses.)
// ------------------------------------------------------------
import type { Defs } from '../ops/core';

type MechanicOps = Pick<Defs, 'mechanic.use' | 'mechanic.set' | 'mechanic.remove' | 'mechanic.update'>;
const notYet = { check: () => 'Mechanics aren’t built yet.', words: () => ({ icon: '🧩', text: 'a mechanic', size: 'big' as const }), apply: () => [] };
export const MECHANIC_OPS: MechanicOps = { 'mechanic.use': notYet, 'mechanic.set': notYet, 'mechanic.remove': notYet, 'mechanic.update': notYet };
