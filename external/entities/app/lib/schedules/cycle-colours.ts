/**
 * The Cycles' Category colours, in the order they're given out. Past the
 * last, they start again. The Parties have the same ones from the other end
 * (`partyColours`): a Cycle is a bar and a Party a ring, each with its name.
 */
export const cycleSwatches = [
  "bg-category-1",
  "bg-category-2",
  "bg-category-3",
  "bg-category-4",
  "bg-category-5",
  "bg-category-6",
] as const;

export interface SwatchedCycle {
  id: string;
  kind: "regular" | "supplementary" | "off-cycle";
  createdAt: string;
}

const kindOrder = { regular: 0, supplementary: 1, "off-cycle": 2 } as const;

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
