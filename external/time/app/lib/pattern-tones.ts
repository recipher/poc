import { categoryColour } from "./type-colours.ts";

/**
 * Each Working pattern's own Category colour, by its place in the Worker's
 * series, earliest first, round again past the last: the same on the Working
 * pattern tab and on a Balance card's Leave year strip. Client-safe.
 */
export interface PatternTone {
  /** A chip of it: pale, its text the page's own. */
  chip: string;
  /** Its dot, and its part of a strip. */
  dot: string;
}

const chips = [
  "bg-category-1/20",
  "bg-category-2/20",
  "bg-category-3/20",
  "bg-category-4/20",
  "bg-category-5/20",
  "bg-category-6/20",
];

/** The colour of the pattern at `index` in the series, earliest first. */
export const patternToneOf = (index: number): PatternTone => ({
  chip: chips[index % chips.length]!,
  dot: categoryColour(index).solid,
});
