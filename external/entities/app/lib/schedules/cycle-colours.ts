// Each Cycle's and Off-cycle's swatch on the Schedules timeline. Pure.

/**
 * The swatches, in the order they're given out. None is a status colour
 * (green, amber, red), the moved-date blue, a Party's colour (violet,
 * teal, pink, fuchsia: `partyColours`) or a grey, which would read as a
 * non-working day. Past the last, they start again.
 */
export const cycleSwatches = [
  "bg-indigo-600",
  "bg-orange-500",
  "bg-lime-600",
  "bg-yellow-800",
  "bg-cyan-800",
] as const;

/** What a swatch is given by: the kind of Cycle, and when it was made. */
export interface SwatchedCycle {
  id: string;
  kind: "regular" | "supplementary" | "off-cycle";
  /** When it was made, ISO, ordering cycles of one kind. */
  createdAt: string;
}

const kindOrder = { regular: 0, supplementary: 1, "off-cycle": 2 } as const;

/**
 * Each cycle's swatch, by id, in a stable order: the Regular cycle first,
 * then the Supplementary cycles, then the Off-cycles, each by creation
 * (then id), however they're given.
 */
export function cycleSwatchesOf(
  cycles: readonly SwatchedCycle[],
): Map<string, string> {
  const ordered = [...cycles].sort(
    (a, b) =>
      kindOrder[a.kind] - kindOrder[b.kind] ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
  return new Map(
    ordered.map(({ id }, index) => [
      id,
      cycleSwatches[index % cycleSwatches.length]!,
    ]),
  );
}
