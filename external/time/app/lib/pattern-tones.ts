/**
 * Each Working pattern's own colour, by its place in the Worker's series,
 * earliest first, round again past the last: the same on the Working
 * pattern tab and on a Balance card's Leave year strip. Client-safe.
 */
export interface PatternTone {
  /** A chip of it: pale, with dark text. */
  chip: string;
  /** Its dot, and its part of a strip. */
  dot: string;
}

const patternTones: readonly PatternTone[] = [
  { chip: "bg-sky-100 text-sky-900", dot: "bg-sky-500" },
  { chip: "bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  { chip: "bg-emerald-100 text-emerald-900", dot: "bg-emerald-500" },
  { chip: "bg-violet-100 text-violet-900", dot: "bg-violet-500" },
  { chip: "bg-rose-100 text-rose-900", dot: "bg-rose-500" },
];

/** The colour of the pattern at `index` in the series, earliest first. */
export const patternToneOf = (index: number): PatternTone =>
  patternTones[index % patternTones.length]!;
