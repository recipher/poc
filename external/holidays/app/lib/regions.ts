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

export function sameRegions(a: readonly string[], b: readonly string[]) {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((code) => set.has(code));
}

const maxAbbreviated = 3;

export function regionsAbbreviated(regions: readonly string[]) {
  const shown = [...regions]
    .sort()
    .slice(0, maxAbbreviated)
    .map((code) => code.slice(code.indexOf("-") + 1));
  const more = regions.length - shown.length;
  return [...shown, ...(more > 0 ? [`+${more}`] : [])].join(", ");
}

/** In place of a Region's code, for the Holidays the whole Country keeps. */
export const nationwide = "nationwide";
