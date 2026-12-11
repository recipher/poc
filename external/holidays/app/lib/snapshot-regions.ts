import type { Country } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";

/**
 * HolidayAPI's Region codes that ISO 3166-2 has since renamed, to the codes
 * `@poc/ui` (CLDR) uses for the same Region, by hand (ADR 0055). Holidays'
 * own data keeps HolidayAPI's: only its snapshots use these.
 *
 * A code that is neither here nor one of `@poc/ui`'s has no equivalent:
 * `SH-TA` (Tristan da Cunha), the old LV, LT and MK municipalities, and
 * Regions since merged or split (`IN-DD`, `IN-DN`, `GH-BA`, the IQ and IR
 * provinces, `KZ-BAY`, among others). Add a pair when a new rename shows.
 */
export const renamedRegions: Readonly<Record<string, string>> = {
  // Estonia's counties.
  "EE-44": "EE-45",
  "EE-49": "EE-50",
  "EE-51": "EE-52",
  "EE-57": "EE-56",
  "EE-59": "EE-60",
  "EE-65": "EE-64",
  "EE-67": "EE-68",
  "EE-70": "EE-71",
  "EE-78": "EE-79",
  "EE-82": "EE-81",
  "EE-86": "EE-87",
  // France's overseas regions and Corsica.
  "FR-COR": "FR-20R",
  "FR-GUA": "FR-971",
  "FR-LRE": "FR-974",
  "FR-MAY": "FR-976",
  // Guatemala's departments.
  "GT-AV": "GT-16",
  "GT-BV": "GT-15",
  "GT-CM": "GT-04",
  "GT-CQ": "GT-20",
  "GT-ES": "GT-05",
  "GT-GU": "GT-01",
  "GT-HU": "GT-13",
  "GT-IZ": "GT-18",
  "GT-JA": "GT-21",
  "GT-JU": "GT-22",
  "GT-PE": "GT-17",
  "GT-PR": "GT-02",
  "GT-QC": "GT-14",
  "GT-QZ": "GT-09",
  "GT-RE": "GT-11",
  "GT-SA": "GT-03",
  "GT-SM": "GT-12",
  "GT-SO": "GT-07",
  "GT-SR": "GT-06",
  "GT-SU": "GT-10",
  "GT-TO": "GT-08",
  "GT-ZA": "GT-19",
  // India's states.
  "IN-CT": "IN-CG",
  "IN-OR": "IN-OD",
  "IN-TG": "IN-TS",
  "IN-UT": "IN-UK",
  // Kazakhstan's regions and cities.
  "KZ-AKM": "KZ-11",
  "KZ-AKT": "KZ-15",
  "KZ-ALA": "KZ-75",
  "KZ-ALM": "KZ-19",
  "KZ-AST": "KZ-71",
  "KZ-ATY": "KZ-23",
  "KZ-KAR": "KZ-35",
  "KZ-KUS": "KZ-39",
  "KZ-KZY": "KZ-43",
  "KZ-MAN": "KZ-47",
  "KZ-PAV": "KZ-55",
  "KZ-SEV": "KZ-59",
  "KZ-SHY": "KZ-79",
  "KZ-VOS": "KZ-63",
  "KZ-YUZ": "KZ-61",
  "KZ-ZAP": "KZ-27",
  "KZ-ZHA": "KZ-31",
  // South Africa's provinces.
  "ZA-GT": "ZA-GP",
  "ZA-NL": "ZA-KZN",
};

/**
 * A Holiday's Regions as its Country-year's snapshot carries them:
 * `@poc/ui`'s codes, each renamed one taken from `renamedRegions` and each
 * with no equivalent left out. None stays none, the whole Country. Undefined
 * when it has Regions and none of them map: the Holiday is then left out of
 * the snapshot, since no Regions would mean the whole Country.
 */
export function snapshotRegions(
  country: Country,
  regions: readonly string[],
): string[] | undefined {
  if (regions.length === 0) return [];
  const mapped = regions.flatMap((code) => {
    const renamed = renamedRegions[code] ?? code;
    return isRegionOf(country, renamed) ? [renamed] : [];
  });
  return mapped.length > 0 ? [...new Set(mapped)].sort() : undefined;
}
