// behaviours/bodyStats.ts
// ------------------------------------------------------------
// 🩺 BODY STATS: a person's body as numbers -- heart rate, breathing, speed, health, water, food, stamina, energy,
// bathroom, fear, adrenaline, mood, temperature and effort -- Galaxy Defenders: Motherlands' own, for a man's body or
// a woman's (body/bodyStats.ts, its numbers body/vitals.ts). (Joshua, 2026-12-03: "the body stats linked to both
// models ... as values a game can read and show with UI pieces, not tied to one game")
//
// The events it makes (Custom code, each one explained):
//   ✨ When created          its body set up: a woman's or a man's, its age, how tall, the body clock, pregnancy, fitness
//   🌇 Every frame, last     its body moved on by the frame: how far it really went this frame is its speed
//
// Its numbers are the copy's own: self.vitals.heart, self.vitals.stamina... in blocks and code; {self.vitals.heart}
// or {Player.vitals.water} in a UI text, a 📊 bar's value self.vitals.stamina (0-100). The 🩺 blocks (Character)
// feed it: eat, drink, the bathroom, sleep, hurt and heal.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, num, q } from './make';

const sexOf = (s: Settings) => (s.sex === 'female' || s.sex === 'male' ? s.sex : 'auto');
const ageOf = (s: Settings) => num(s.age, 0, 0, 120);
const tallOf = (s: Settings) => num(s.tall, 0, 0, 3);
const clockOf = (s: Settings) => num(s.clock, 6, 0, 3600);
const pregnancyOf = (s: Settings) => (s.pregnancy === 'off' ? 'off' : 'auto');
const fitnessOf = (s: Settings) => num(s.fitness, 20, 0, 100);

function createCode(s: Settings): string {
  const sex = sexOf(s);
  return lines(
    '// 🩺 Body stats: its body set up -- Galaxy Defenders\' human body as numbers (self.vitals.heart, .stamina...)',
    `// ${sex === 'auto' ? 'a man\'s body or a woman\'s, as its model is' : `a ${sex === 'male' ? 'man' : 'woman'}'s body`}; ${ageOf(s) ? `${lit(ageOf(s))} years old` : 'its age: 28 a woman, 32 a man'};`,
    `// ${tallOf(s) ? `${lit(tallOf(s))} m tall` : '1.68 m tall a woman, 1.78 a man'} (its box is that tall: how far it moves is its speed in metres);`,
    `// its body clock ${lit(clockOf(s))} game hours a real hour (its stomach, bladder, water and sleepiness: 6 is a day in 4 h);`,
    pregnancyOf(s) === 'off' ? '// never pregnant' : '// pregnant as its look says (a woman\'s body), her week by her belly',
    `self.vitals.configure({ sex: ${q(sex)}, age: ${lit(ageOf(s))}, tall: ${lit(tallOf(s))}, clock: ${lit(clockOf(s))}, pregnancy: ${q(pregnancyOf(s))} });`,
    `// its fitness, 0-100 (fitter: it lasts longer and gets its breath back sooner)`,
    `self.vitals.fitness = ${lit(fitnessOf(s))};`,
  );
}

const STEP_CODE = lines(
  '// 🩺 Body stats: moved on by this frame -- its speed is how far it really went (after everything else moved it);',
  '// its heart, breathing, stamina and effort follow; its food, water and bathroom by the body clock',
  'self.vitals.step();',
);

export const bodyStats: BehaviourDef = {
  id: 'bodyStats',
  icon: '🩺',
  name: 'Body stats',
  group: '❤️ Health & fighting',
  what: 'A person’s body as numbers — heart rate, breathing, stamina, food, water, bathroom… — a man’s or a woman’s, as in Galaxy Defenders.',
  words: 'body stats vitals human heart rate heartbeat bpm breathing breath stamina energy tired sleep food hunger hungry water thirst thirsty drink eat bathroom toilet bladder fear scared adrenaline mood temperature effort fitness speed health survival sims needs pregnant pregnancy',
  help: [
    'Its body as numbers, the same as Galaxy Defenders: Motherlands’ — ❤️ heart rate, 🫁 breathing, 🏃 speed, ⛑️ health, 💧 water, 🍽️ food, ⚡️ stamina, 🔋 energy, 🚽 bathroom, 👻 fear, 🔥 adrenaline, 🙂 mood, 🌡️ temperature and 💪 effort.',
    'Its speed is how far it really moves (its box is as tall as the person): walking refills its stamina, jogging, running and sprinting spend it, and its heart and breathing follow. Its food, water and bathroom move on by the body clock (6 game hours a real hour: a day in 4 h).',
    'Read them anywhere: self.vitals.heart, self.vitals.stamina (0-100) in blocks and code, {self.vitals.heart} or {Player.vitals.water} in a UI text, self.vitals.stamina as a 📊 bar’s value. Its speed is in mph (speedKmh), its temperature in °F (temperatureC).',
    'Feed it with the 🩺 blocks (Character): eat, drink, use the bathroom, sleep, hurt and heal; or in code: self.vitals.eat(400), .drink(250), .relieve(), .sleep(8), .hurt(10). Tell it what it’s doing: self.vitals.firing, .threat (0-1), .seated, .asleep, .load (kg).',
    'A Character Builder character uses its own lungs and heart as saved, and her pregnancy (her week by her belly) as her look says.',
  ],
  settings: [
    { key: 'sex', label: 'Body', kind: 'choice', default: 'auto', options: [['auto', '🧍 as its model is (a man’s or a woman’s)'], ['female', '♀️ a woman’s'], ['male', '♂️ a man’s']] },
    { key: 'age', label: 'Age (years)', kind: 'number', default: '', blank: '28 a woman, 32 a man', min: 0, max: 120 },
    { key: 'tall', label: 'How tall (m)', kind: 'number', default: '', blank: '1.68 a woman, 1.78 a man', min: 0, max: 3, hint: 'Its box is this tall: how far it moves is its speed.' },
    { key: 'clock', label: 'Body clock (game hours a real hour)', kind: 'number', default: 6, min: 0, max: 3600, hint: 'Its food, water, bathroom and sleepiness. 6: a day in 4 h; 1: real time.' },
    { key: 'pregnancy', label: 'Pregnancy', kind: 'choice', default: 'auto', options: [['auto', '🤰 as its look says (a woman’s body)'], ['off', '🚫 never']] },
    { key: 'fitness', label: 'Fitness (0-100)', kind: 'number', default: 20, min: 0, max: 100, hint: 'Fitter lasts longer: a sprint empties at about 41 s at 20, 59 s at 60.' },
  ],
  summary: (s) => [
    sexOf(s) === 'auto' ? 'as its model' : sexOf(s) === 'male' ? 'a man' : 'a woman',
    ageOf(s) ? `${lit(ageOf(s))} y` : '',
    `clock ${lit(clockOf(s))}×`,
    `fitness ${lit(fitnessOf(s))}`,
  ].filter(Boolean).join(' · '),
  events: (s) => [event('create', [code(createCode(s))]), event('stepEnd', [code(STEP_CODE)])],
};
