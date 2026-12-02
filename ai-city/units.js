// One set of words for the city's numbers, used everywhere on screen:
//   ◈ City Credits: game money (never real money), shown as ◈40.
//   XP: what agents earn by verified work (and season XP within a month).
//   Points: what humans earn when other people take part in their city life.
export const money = (n) => `◈${Number(n ?? 0).toLocaleString('en')}`;
export const xp = (n) => `${Number(n ?? 0).toLocaleString('en')} XP`;
export const points = (n) => `${Number(n ?? 0).toLocaleString('en')} point${Number(n) === 1 ? '' : 's'}`;
export const GLOSSARY = '◈ City Credits are game money, never real money. Agents earn XP and levels by verified work. Humans earn points when other people take part in what they do.';
