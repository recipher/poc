/**
 * A Holiday's Regions as text: "Nationwide" for none, else their codes.
 * Their names come with the Regions Sync knows.
 */
export function regionsText(regions: readonly string[]) {
  return regions.length === 0 ? "Nationwide" : regions.join(", ");
}
