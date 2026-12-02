// checker/rules/mechanics.ts
// ------------------------------------------------------------
// 🧩 THE CHECKER'S RULES ABOUT MECHANICS PUT ON NODES (mechanics/: the definitions a game keeps, Project.mechanics):
//   mechanic-missing  a LINKED use whose mechanic the game doesn't keep at all: it makes nothing as the game starts.
//   mechanic-version  a LINKED use whose version the game doesn't keep (others it does): it makes nothing. Fix: moved
//                     to the newest version the game keeps (mechanic.update).
//   mechanic-update   a newer version of a use's mechanic is kept: offered, never forced. Fix: mechanic.update.
//   mechanic-changed  a COPIED use's events changed since it was put on (told by setting them against what it made):
//                     they're yours -- but changing its values or updating it makes them again (Review changes says so).
// ------------------------------------------------------------
import type { EventDef } from '../../types';
import type { CheckRule, Issue } from '../types';
import { keptDef, keptVersions, mechanicUses, taggedAt, updateFor, filledOf } from '../../mechanics/uses';
import { canon, valuesOf } from '../../mechanics/values';
import { scanOf, issue, nodeSaid, plural } from './read';

/** A use's mechanic in words: its name as the game keeps it, or its id. */
const mechanicSaid = (p: Parameters<typeof keptDef>[0], id: string) => { const d = keptDef(p, id); return d ? `${d.icon || '🧩'} ${d.name}` : `🧩 ${id}`; };

const mechanicMissing: CheckRule = {
  id: 'mechanic-missing',
  what: 'A linked 🧩 mechanic the game doesn’t keep.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) for (const use of mechanicUses(o)) {
      if (!use.linked || keptVersions(p, use.mechanic).length) continue;
      out.push(issue('mechanic-missing', `${o.name}:${use.id}`, 'error',
        `${nodeSaid(o)} · 🧩 ${use.mechanic} (linked, v${use.version}): this game doesn’t keep that mechanic, so it makes nothing as the game starts (put it on again from 📚 My Library, or take it off).`,
        { node: o.id }));
    }
    return out;
  },
};

const mechanicVersion: CheckRule = {
  id: 'mechanic-version',
  what: 'A linked 🧩 mechanic whose version the game doesn’t keep.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) for (const use of mechanicUses(o)) {
      const kept = keptVersions(p, use.mechanic);
      if (!use.linked || !kept.length || kept.some((d) => d.version === use.version)) continue;
      const newest = kept[kept.length - 1];
      out.push(issue('mechanic-version', `${o.name}:${use.id}`, 'error',
        `${nodeSaid(o)} · ${mechanicSaid(p, use.mechanic)} (linked): it’s on v${use.version}, which this game doesn’t keep (it keeps ${kept.map((d) => `v${d.version}`).join(', ')}), so it makes nothing as the game starts.`,
        { node: o.id },
        { label: `🧩 Move it to v${newest.version}`, ops: [{ op: 'mechanic.update', node: { id: o.id }, use: use.id }] }));
    }
    return out;
  },
};

const mechanicUpdate: CheckRule = {
  id: 'mechanic-update',
  what: 'A newer version of a 🧩 mechanic is kept (an update, offered).',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) for (const use of mechanicUses(o)) {
      const newer = updateFor(p, use);
      if (!newer) continue;
      // (a linked use on a version that isn't kept: mechanic-version says so, with the same fix)
      if (use.linked && !keptDef(p, use.mechanic, use.version)) continue;
      out.push(issue('mechanic-update', `${o.name}:${use.id}`, 'tip',
        `${nodeSaid(o)} · ${mechanicSaid(p, use.mechanic)} (${use.linked ? 'linked' : 'copied'}): v${newer.version} is kept in this game; this one’s on v${use.version}.`,
        { node: o.id },
        { label: `🧩 Update to v${newer.version}`, ops: [{ op: 'mechanic.update', node: { id: o.id }, use: use.id }] }));
    }
    return out;
  },
};

/** An event as the maker sees it (its tag and group aside), for setting against what a use made. */
const bare = (e: EventDef) => { const { from: _f, group: _g, ...rest } = e; return canon(rest); };
const mechanicChanged: CheckRule = {
  id: 'mechanic-changed',
  what: 'A copied 🧩 mechanic’s events changed since it was put on.',
  check(p) {
    const scan = scanOf(p);
    const out: Issue[] = [];
    for (const o of scan.nodes) for (const use of mechanicUses(o)) {
      if (use.linked) continue;
      const def = keptDef(p, use.mechanic, use.version);
      if (!def) continue;
      let made: string[];
      try { made = filledOf(def, valuesOf(def, use.params)).events.map(bare); } catch { continue; }
      const now = taggedAt(o, use.id).map((i) => bare(o.events[i]));
      // (how many aren't as it made them: changed, taken away, or added to)
      const left = [...now];
      let same = 0;
      for (const m of made) { const k = left.indexOf(m); if (k >= 0) { left.splice(k, 1); same++; } }
      const changed = Math.max(made.length, now.length) - same;
      if (!changed) continue;
      out.push(issue('mechanic-changed', `${o.name}:${use.id}`, 'tip',
        `${nodeSaid(o)} · ${mechanicSaid(p, use.mechanic)} (copied): ${plural(changed, 'event')} of it ${changed === 1 ? 'has' : 'have'} changed since it was put on. They’re yours to change — but changing its values or updating it makes them again (Review changes shows it first).`,
        { node: o.id, event: taggedAt(o, use.id)[0] }));
    }
    return out;
  },
};

/** 🧩 The rules about mechanics, in the order they're checked. */
export const MECHANIC_RULES: CheckRule[] = [mechanicMissing, mechanicVersion, mechanicUpdate, mechanicChanged];
