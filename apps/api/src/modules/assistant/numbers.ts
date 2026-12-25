import { amounts, plain } from './understand.js';

/** The plain numbers in a text, such as a year or a floor, that a reply may repeat. */
export const numbersIn = (s?: string | null) => {
  if (!s) return [];
  // An amount of money in free text is never a source, so only plain numbers are let through.
  const money = new Set(amounts(s).filter((m) => m.marked || m.value >= 10_000).map((m) => m.value));
  return (plain(s).match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => n < 10_000 && !money.has(n));
};
