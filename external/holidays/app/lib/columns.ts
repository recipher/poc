import { useLocation } from "react-router";

export type Depth = 1 | 2 | 3;

export function depthOf(pathname: string): Depth {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return 1;
  return segments.length <= 3 ? 2 : 3;
}

export function useDepth() {
  return depthOf(useLocation().pathname);
}

type Breakpoint = "sm" | "md" | "lg";

function shownFrom(levels: number): Breakpoint {
  return levels <= 0 ? "sm" : levels === 1 ? "md" : "lg";
}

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

export function backClasses(column: Depth, depth: Depth) {
  return shownFrom(depth - column + 1) === "md" ? "md:hidden" : "lg:hidden";
}
