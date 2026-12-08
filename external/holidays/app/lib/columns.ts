import { useLocation } from "react-router";

/**
 * How deep a page's columns go: 1 for the Countries alone (`/`), 2 for a
 * Country's year beside them, 3 for a Holiday (or Add) beside both.
 */
export type Depth = 1 | 2 | 3;

/** The depth of the columns at `pathname`. */
export function depthOf(pathname: string): Depth {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return 1;
  return segments.length <= 3 ? 2 : 3;
}

/** The depth of the current page's columns. */
export function useDepth() {
  return depthOf(useLocation().pathname);
}

/**
 * The breakpoints a page shows its columns at: the deepest one below `md`,
 * the deepest two from `md`, and all three from `lg`.
 */
type Breakpoint = "sm" | "md" | "lg";

/**
 * The breakpoint a column `levels` above the deepest shows from: the
 * deepest (0) always, the one above it from `md`, the one above that from
 * `lg`.
 */
function shownFrom(levels: number): Breakpoint {
  return levels <= 0 ? "sm" : levels === 1 ? "md" : "lg";
}

/**
 * The classes that show a column, a flex column, at `depth` when it's the
 * `column`th (1 for the Countries) from the top.
 */
export function columnClasses(column: Depth, depth: Depth) {
  switch (shownFrom(depth - column)) {
    case "sm":
      return "flex";
    case "md":
      return "hidden md:flex";
    case "lg":
      return "hidden lg:flex";
  }
}

/**
 * The classes that show a column's ←, to the column above, only while that
 * column is hidden: below the breakpoint it shows from.
 */
export function backClasses(column: Depth, depth: Depth) {
  return shownFrom(depth - column + 1) === "md" ? "md:hidden" : "lg:hidden";
}
