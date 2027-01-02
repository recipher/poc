/**
 * Each Type's Category colour, on the calendars, the cards and in the key:
 * one of six, so Types share them, and its name or a key is always beside
 * it. Client-safe.
 */

/** A Category colour's classes. Its shade differs by theme: never name it. */
export interface CategoryColour {
  /** Approved or Recorded Time off, a dot and a bar. */
  solid: string;
  /** Requested Time off: pale, for a dashed edge. */
  pale: string;
}

const categoryColours: readonly CategoryColour[] = [
  { solid: "bg-category-1", pale: "bg-category-1/25 border-category-1" },
  { solid: "bg-category-2", pale: "bg-category-2/25 border-category-2" },
  { solid: "bg-category-3", pale: "bg-category-3/25 border-category-3" },
  { solid: "bg-category-4", pale: "bg-category-4/25 border-category-4" },
  { solid: "bg-category-5", pale: "bg-category-5/25 border-category-5" },
  { solid: "bg-category-6", pale: "bg-category-6/25 border-category-6" },
];

/** The Category colour at `index`, round again past the sixth. */
export const categoryColour = (index: number): CategoryColour =>
  categoryColours[index % categoryColours.length]!;

/** That a Policy of `country`, or the Default with `null`, offers a Type. */
export interface Offered {
  country: string | null;
  typeId: string;
  /** Whether it always shows there as a card, with a Balance of its own. */
  hasCard: boolean;
  /** Whether it counts per Arrival there, so that one may show it beside the others that do. */
  perArrival?: boolean;
}

/**
 * Each Type's Category colour, by its id, as `categoryColour` takes it. It's
 * the same for every Worker, and kept apart from the colours of the Types
 * it's offered with. Those often on show, the Default's and any with a card,
 * choose first, then those per Arrival, then the rest, each oldest first (ULIDs
 * sort so), taking the colour that clashes least with those already chosen. Two
 * Types clash once for each Country whose Workers may have both, doubled for each
 * of them that's often on show, and as two that are where one Arrival can offer
 * both, since it shows a card for each. So a Type added without a card, and not
 * per Arrival, moves no other, though another, or offering an older one in another
 * Country, may.
 */
export function typeColours(
  typeIds: readonly string[],
  offered: readonly Offered[],
): Record<string, number> {
  const ofDefault = new Set<string>();
  const oftenShown = new Set<string>();
  const byCountry = new Map<string, Set<string>>();
  const perArrivalIn = new Map<string | null, Set<string>>();
  for (const { country, typeId, hasCard, perArrival } of offered) {
    if (perArrival) {
      const types = perArrivalIn.get(country) ?? new Set();
      perArrivalIn.set(country, types.add(typeId));
    }
    if (country === null || hasCard) oftenShown.add(typeId);
    if (country === null) ofDefault.add(typeId);
    else {
      const types = byCountry.get(country) ?? new Set();
      byCountry.set(country, types.add(typeId));
    }
  }
  // What a Country's Workers may have: its Policies' Types and the Default's.
  const together = [null, ...byCountry.keys()].map((country) => ({
    types: new Set([
      ...(country === null ? [] : byCountry.get(country)!),
      ...ofDefault,
    ]),
    perArrival: perArrivalIn.get(country),
  }));
  const weight = (id: string) => (oftenShown.has(id) ? 2 : 1);
  const clash = (a: string, b: string) =>
    together
      .filter(({ types }) => types.has(a) && types.has(b))
      .reduce(
        (sum, { perArrival }) =>
          sum +
          (perArrival?.has(a) && perArrival.has(b) ? 4 : weight(a) * weight(b)),
        0,
      );

  const colours = new Map<string, number>();
  const ofArrivals = new Set(
    [...perArrivalIn.values()].flatMap((types) => [...types]),
  );
  const turn = (id: string) =>
    oftenShown.has(id) ? 0 : ofArrivals.has(id) ? 1 : 2;
  const inOrder = [...typeIds].sort().sort((a, b) => turn(a) - turn(b));
  for (const typeId of inOrder) {
    const uses = categoryColours.map((_, colour) => {
      const sharing = [...colours].filter(([, used]) => used === colour);
      return {
        colour,
        clashes: sharing.reduce((sum, [id]) => sum + clash(typeId, id), 0),
        types: sharing.length,
      };
    });
    // Of those that clash least, the one fewest Types have; but where each
    // clashes, the last, away from the oldest Types, as annual leave is.
    uses.sort(
      (a, b) =>
        a.clashes - b.clashes ||
        (a.clashes === 0 ? a.types - b.types : b.colour - a.colour),
    );
    colours.set(typeId, uses[0]!.colour);
  }
  return Object.fromEntries(colours);
}
