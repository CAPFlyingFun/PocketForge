// create/styles.ts
// ------------------------------------------------------------
// 🎨 STYLES OF GAME, AS DATA -- what a beginner might say ("an idle clicker", "a tower defense", "a card battler") and
// which GENRE (create/genres.ts) makes it today. The 💬 Build with Say it sheet (create/sayBuild.ts) reads this:
//   • `ready`  a genre makes it now (genre = its id): the sheet walks that genre's questions;
//   • `soon`   its mechanics aren't built yet (`needs` says which): the sheet says so in words and offers the nearest
//              genre that IS ready (`nearest`), never pretends.
// Words are plain, lower case. `matchStyles` scores a sentence against them -- deterministic, no AI, the way Say it 2
// reads. Pure: no page, no editor state. Add a style here when its mechanics land; flip `soon` to `ready`.
// ------------------------------------------------------------
import { GENRES } from './genres';

/** One style of game a beginner can ask for. */
export interface StyleDef {
  id: string;
  icon: string;
  name: string;
  /** What it is, in a line. */
  what: string;
  /** What a person might call it. */
  words: string;
  /** 'ready': a genre makes it now. 'soon': its mechanics aren't in yet. */
  status: 'ready' | 'soon';
  /** The genre that makes it (ready), or the nearest ready one to offer (soon). */
  genre: string;
  /** For a style not ready: the mechanics still to build, in plain words. */
  needs?: string[];
}

/** 🎨 Every style, ready ones first within their kind. The eight genres, then the ones waiting on mechanics. */
export const STYLES: StyleDef[] = [
  { id: 'platformer', icon: '🦘', name: 'Platformer', what: 'Run and jump up ledges to a flag.', words: 'platformer platform jump jumping run side scroller mario ledges', status: 'ready', genre: 'platformer' },
  { id: 'adventure', icon: '🗺️', name: 'Adventure / RPG explorer', what: 'Walk a map from above, find treasure, dodge ghosts.', words: 'adventure rpg explore exploring quest zelda dungeon top down map treasure', status: 'ready', genre: 'adventure' },
  { id: 'shooter', icon: '🚀', name: 'Shooter', what: 'Fly a ship and blast waves of aliens.', words: 'shooter shoot shooting space shmup ship aliens invaders blaster galaga asteroids', status: 'ready', genre: 'shooter' },
  { id: 'collect', icon: '🐿️', name: 'Collect & survive', what: 'Gather everything before the clock runs out.', words: 'collect collecting gather grab race clock timer coins apples treasure hunt survive', status: 'ready', genre: 'collect' },
  { id: 'tower', icon: '🏰', name: 'Tower defense', what: 'Stop waves of enemies before they reach your base.', words: 'tower defense defence td waves castle base protect defend turrets towers bloons kingdom', status: 'ready', genre: 'tower' },
  { id: 'ants', icon: '🐜', name: 'Colony sim', what: 'Send workers out for food and grow the nest.', words: 'ant ants colony anthill nest forage workers resource sim farm survival', status: 'ready', genre: 'ants' },
  { id: 'runner', icon: '🐦', name: 'Endless runner / flappy', what: 'Tap to fly or jump through gaps for a high score.', words: 'flappy flap endless runner tap one button fly dodge arcade high score', status: 'ready', genre: 'flappy' },
  { id: 'merge', icon: '🧩', name: 'Merge puzzle', what: 'Drag matching pieces together to grow them.', words: 'merge merging puzzle grid board combine 2048 tiles brain casual', status: 'ready', genre: 'merge' },
  // --- waiting on mechanics ---
  { id: 'idle', icon: '🪙', name: 'Idle / clicker', what: 'Tap to earn, buy helpers that earn for you, and prestige.', words: 'idle clicker incremental tap earn auto upgrades prestige cookie money generator', status: 'ready', genre: 'idle' },
  { id: 'stealth', icon: '🥷', name: 'Stealth', what: 'Sneak past guards, stay out of sight and reach the exit.', words: 'stealth sneak sneaking guard guards spy ninja metal gear hide vision cone thief heist infiltrate', status: 'ready', genre: 'stealth' },
  { id: 'sandbox', icon: '🧱', name: 'Sandbox / building', what: 'Gather blocks, build with them, and reach a building goal.', words: 'sandbox building build blocks craft crafting minecraft terraria place break tiles creative survival house', status: 'ready', genre: 'sandbox' },
  { id: 'fighting', icon: '🥊', name: 'Fighting', what: 'Face an opponent one on one: punch, kick, block and win the round.', words: 'fighting fighter fight versus street fighter mortal kombat boxing brawler duel combat rounds', status: 'ready', genre: 'fighting' },
  { id: 'rhythm', icon: '🎵', name: 'Rhythm / music', what: 'Tap the notes as they reach the line, in time with the beat.', words: 'rhythm music beat notes tap timing guitar hero tiles piano dance song', status: 'ready', genre: 'rhythm' },
  { id: 'board', icon: '🎲', name: 'Board / dice game', what: 'Roll the dice, move round the board, land on spaces and race to the finish.', words: 'board game dice roll monopoly ludo snakes ladders party path spaces turns pawns', status: 'ready', genre: 'board' },
  { id: 'pointclick', icon: '🔑', name: 'Escape room / point-and-click', what: 'Tap things to find items, use them on locked things, and escape the room.', words: 'escape room point click puzzle inventory key lock door item hidden object mystery adventure', status: 'ready', genre: 'pointclick' },
  { id: 'vnovel', icon: '📖', name: 'Visual novel / story', what: 'Read a story with characters and make choices that change how it ends.', words: 'visual novel story dialogue choices branching narrative interactive fiction text adventure dating sim', status: 'ready', genre: 'vnovel' },
  { id: 'quiz', icon: '🧠', name: 'Quiz / trivia', what: 'Answer questions: three big answers to tap, a streak, and lives.', words: 'quiz trivia questions answers knowledge test word spelling guess who wants to be a millionaire', status: 'ready', genre: 'quiz' },
  { id: 'match3', icon: '🍬', name: 'Match-3 puzzle', what: 'Swap tiles to line up three; they fall and refill.', words: 'match match3 match-3 candy crush swap tiles gems bejeweled combo jewel', status: 'ready', genre: 'match3' },
  { id: 'cards', icon: '🃏', name: 'Card battler', what: 'Build a deck, draw a hand, play cards to beat the enemy.', words: 'card cards deck hand draw battler hearthstone tcg collectible shuffle', status: 'ready', genre: 'cards' },
  { id: 'rts', icon: '⚔️', name: 'Strategy (RTS)', what: 'Gather, build, train units and command them.', words: 'rts strategy real time command units army base build train age empires starcraft', status: 'ready', genre: 'rts' },
  { id: 'tycoon', icon: '🏭', name: 'Tycoon / farm', what: 'Build producers, run timers, fill orders, grow your money.', words: 'tycoon farm factory business shop crops grow harvest production orders manage sim', status: 'ready', genre: 'tycoon' },
  { id: 'rpgbattle', icon: '🧙', name: 'RPG battler', what: 'Party, skills, items and turn-based fights with quests.', words: 'rpg battler turn based party skills magic level quest dialogue final fantasy pokemon', status: 'ready', genre: 'rpgbattle' },
  { id: 'racing', icon: '🏎️', name: 'Racing', what: 'Race laps around a track against the clock or rivals.', words: 'racing race racer car cars laps track checkpoints drive driving kart', status: 'ready', genre: 'racing' },
];

/** A style by id. */
export const styleOf = (id: string): StyleDef | undefined => STYLES.find((s) => s.id === id);

/** The words of a sentence, small letters, a few bits of filler left out. */
const FILLER = new Set(['a', 'an', 'the', 'i', 'want', 'to', 'make', 'build', 'create', 'game', 'games', 'like', 'with', 'and', 'of', 'my', 'me', 'please', 'some', 'for', 'about', 'kind', 'style', 'type', 'that', 'is', 'it', 'in', 'on', 'something']);
export function wordsOf(text: string): string[] {
  return String(text ?? '').toLowerCase().split(/[^a-z0-9-]+/).filter((w) => w && !FILLER.has(w));
}

/** How a style scored for a sentence: its words (and its name's) that the sentence has. */
export interface StyleMatch { style: StyleDef; score: number }

/**
 * 🔎 The styles a sentence points at, best first (none: nothing it says is a style's word). A whole word counts 2, the
 * start of a longer one (3 letters and up) counts 1; the style's own name counts double. Same sentence, same answer.
 */
export function matchStyles(text: string): StyleMatch[] {
  const said = wordsOf(text);
  if (!said.length) return [];
  const out: StyleMatch[] = [];
  for (const style of STYLES) {
    const theirs = new Set(wordsOf(style.words));
    const named = new Set(wordsOf(style.name));
    let score = 0;
    for (const w of said) {
      if (theirs.has(w)) score += 2; else if (w.length >= 3 && [...theirs].some((t) => t.startsWith(w) || w.startsWith(t) && t.length >= 4)) score += 1;
      if (named.has(w)) score += 2;
    }
    if (score > 0) out.push({ style, score });
  }
  return out.sort((a, b) => b.score - a.score || STYLES.indexOf(a.style) - STYLES.indexOf(b.style));
}

/** 🩺 What's wrong with the styles (none: fine): every `genre` is a real genre, ids unique, a `soon` style says what it needs. */
export function checkStyles(list: StyleDef[] = STYLES): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const s of list) {
    if (ids.has(s.id)) out.push(`Two styles are called “${s.id}”.`);
    ids.add(s.id);
    if (!GENRES.some((g) => g.id === s.genre)) out.push(`${s.name}: there is no genre “${s.genre}”.`);
    if (s.status === 'soon' && !(s.needs?.length)) out.push(`${s.name}: it isn’t ready, so it says what it needs.`);
    if (!s.what.trim() || !s.words.trim()) out.push(`${s.name}: it needs words and a line.`);
  }
  return out;
}
