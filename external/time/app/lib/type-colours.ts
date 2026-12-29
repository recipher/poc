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

/**
 * The colours, taken in turn and round again past the last: only ever added
 * to at the end, so the Types already coloured keep theirs. None is so dark
 * that a date drawn over it can't be read.
 */
const palette: readonly TypeColour[] = [
  { solid: "bg-emerald-500", pale: "bg-emerald-500/25 border-emerald-600" },
  { solid: "bg-sky-500", pale: "bg-sky-500/25 border-sky-600" },
  { solid: "bg-violet-500", pale: "bg-violet-500/25 border-violet-600" },
  { solid: "bg-rose-500", pale: "bg-rose-500/25 border-rose-600" },
  { solid: "bg-orange-500", pale: "bg-orange-500/25 border-orange-600" },
  { solid: "bg-teal-500", pale: "bg-teal-500/25 border-teal-600" },
  { solid: "bg-fuchsia-500", pale: "bg-fuchsia-500/25 border-fuchsia-600" },
  { solid: "bg-lime-500", pale: "bg-lime-500/25 border-lime-600" },
  { solid: "bg-blue-600", pale: "bg-blue-600/25 border-blue-700" },
  { solid: "bg-amber-700", pale: "bg-amber-700/25 border-amber-800" },
  { solid: "bg-cyan-300", pale: "bg-cyan-300/25 border-cyan-400" },
  { solid: "bg-yellow-400", pale: "bg-yellow-400/25 border-yellow-500" },
  { solid: "bg-pink-300", pale: "bg-pink-300/25 border-pink-400" },
  { solid: "bg-stone-400", pale: "bg-stone-400/25 border-stone-500" },
  { solid: "bg-emerald-700", pale: "bg-emerald-700/25 border-emerald-800" },
  { solid: "bg-orange-300", pale: "bg-orange-300/25 border-orange-400" },
  { solid: "bg-violet-300", pale: "bg-violet-300/25 border-violet-400" },
  { solid: "bg-lime-700", pale: "bg-lime-700/25 border-lime-800" },
  { solid: "bg-green-300", pale: "bg-green-300/25 border-green-400" },
  { solid: "bg-fuchsia-700", pale: "bg-fuchsia-700/25 border-fuchsia-800" },
  { solid: "bg-red-700", pale: "bg-red-700/25 border-red-800" },
  { solid: "bg-indigo-300", pale: "bg-indigo-300/25 border-indigo-400" },
  { solid: "bg-cyan-700", pale: "bg-cyan-700/25 border-cyan-800" },
  { solid: "bg-yellow-700", pale: "bg-yellow-700/25 border-yellow-800" },
  { solid: "bg-slate-500", pale: "bg-slate-500/25 border-slate-600" },
  { solid: "bg-purple-600", pale: "bg-purple-600/25 border-purple-700" },
  { solid: "bg-rose-300", pale: "bg-rose-300/25 border-rose-400" },
  { solid: "bg-teal-300", pale: "bg-teal-300/25 border-teal-400" },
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
