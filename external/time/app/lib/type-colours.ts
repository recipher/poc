/**
 * Each Type's colour on the calendars and in the key. Types are made by
 * Administrators, so a colour is given by the Type's place among every
 * Type ever added, by id (ULIDs sort oldest first): Types are never
 * deleted, so a Type keeps its colour. Client-safe.
 */

/** A Type's colour: solid for settled Time off, pale for Requested. */
export interface TypeColour {
  /** Approved or Recorded Time off, and the Type's dot. */
  solid: string;
  /** Requested Time off: pale, with a dashed edge. */
  pale: string;
}

/** The colours, taken in turn and round again past the last. */
const palette: readonly TypeColour[] = [
  { solid: "bg-emerald-500", pale: "bg-emerald-500/25 border-emerald-600" },
  { solid: "bg-sky-500", pale: "bg-sky-500/25 border-sky-600" },
  { solid: "bg-violet-500", pale: "bg-violet-500/25 border-violet-600" },
  { solid: "bg-rose-500", pale: "bg-rose-500/25 border-rose-600" },
  { solid: "bg-orange-500", pale: "bg-orange-500/25 border-orange-600" },
  { solid: "bg-teal-500", pale: "bg-teal-500/25 border-teal-600" },
  { solid: "bg-fuchsia-500", pale: "bg-fuchsia-500/25 border-fuchsia-600" },
  { solid: "bg-lime-500", pale: "bg-lime-500/25 border-lime-600" },
];

/** Each Type's place in the palette, by its id, from every Type's id. */
export function colourIndexes(typeIds: readonly string[]) {
  return Object.fromEntries(
    [...typeIds].sort().map((id, index) => [id, index % palette.length]),
  );
}

/** The colour at `index`, as `colourIndexes` gives it. */
export const typeColour = (index: number | undefined): TypeColour =>
  palette[(index ?? 0) % palette.length]!;
