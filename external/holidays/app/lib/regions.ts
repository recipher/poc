/**
 * A Holiday's Regions by name, from `names` (a code it doesn't know stays a
 * code), in alphabetical order, or "Nationwide" for none.
 */
export function regionsText(
  regions: readonly string[],
  names: ReadonlyMap<string, string> = new Map(),
) {
  return regions.length === 0
    ? "Nationwide"
    : regions
        .map((code) => names.get(code) ?? code)
        .sort((a, b) => a.localeCompare(b, "en-GB"))
        .join(", ");
}

/** The most Regions a list's row names before it counts the rest. */
const maxAbbreviated = 3;

/**
 * A Holiday's Regions as a list's row shows them: each code without its
 * Country, in code order, such as "ENG, SCT", up to three, then how many more ("+2").
 * Nothing for a nationwide one.
 */
export function regionsAbbreviated(regions: readonly string[]) {
  const shown = [...regions]
    .sort()
    .slice(0, maxAbbreviated)
    .map((code) => code.slice(code.indexOf("-") + 1));
  const more = regions.length - shown.length;
  return [...shown, ...(more > 0 ? [`+${more}`] : [])].join(", ");
}
