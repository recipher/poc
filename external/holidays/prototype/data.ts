// PROTOTYPE, throwaway: fake Countries, Regions, Holidays and Syncs, in memory.
import type { Country as Code } from "@poc/ui/lib/countries";

export interface Region {
  code: string;
  name: string;
}

export interface Country {
  code: Code;
  name: string;
  regions: Region[];
}

export interface Change {
  id: string;
  kind: string;
  by: { name: string };
  at: Date;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}

export interface Holiday {
  id: string;
  country: Code;
  year: number;
  name: string;
  /** ISO date. */
  date: string;
  observed?: string;
  /** Region codes; empty means nationwide. */
  regions: string[];
  removed: boolean;
  /** Synced, or added by hand. */
  source: "sync" | "hand";
  /** Edited by hand: Sync leaves it alone. */
  edited: boolean;
  changes: Change[];
}

const r = (code: string, name: string): Region => ({ code, name });

export const countries: Country[] = [
  {
    code: "AU",
    name: "Australia",
    regions: [
      r("AU-NSW", "New South Wales"),
      r("AU-QLD", "Queensland"),
      r("AU-VIC", "Victoria"),
      r("AU-WA", "Western Australia"),
    ],
  },
  { code: "AT", name: "Austria", regions: [] },
  { code: "BE", name: "Belgium", regions: [] },
  {
    code: "BR",
    name: "Brazil",
    regions: [r("BR-RJ", "Rio de Janeiro"), r("BR-SP", "São Paulo")],
  },
  {
    code: "CA",
    name: "Canada",
    regions: [
      r("CA-BC", "British Columbia"),
      r("CA-ON", "Ontario"),
      r("CA-QC", "Quebec"),
    ],
  },
  { code: "DK", name: "Denmark", regions: [] },
  { code: "FR", name: "France", regions: [] },
  {
    code: "DE",
    name: "Germany",
    regions: [
      r("DE-BW", "Baden-Württemberg"),
      r("DE-BY", "Bavaria"),
      r("DE-BE", "Berlin"),
      r("DE-HE", "Hesse"),
      r("DE-NW", "North Rhine-Westphalia"),
      r("DE-SN", "Saxony"),
    ],
  },
  {
    code: "IN",
    name: "India",
    regions: [r("IN-KA", "Karnataka"), r("IN-MH", "Maharashtra")],
  },
  { code: "IE", name: "Ireland", regions: [] },
  { code: "IT", name: "Italy", regions: [] },
  { code: "JP", name: "Japan", regions: [] },
  { code: "MX", name: "Mexico", regions: [] },
  { code: "NL", name: "Netherlands", regions: [] },
  {
    code: "NZ",
    name: "New Zealand",
    regions: [r("NZ-AUK", "Auckland"), r("NZ-WGN", "Wellington")],
  },
  { code: "PL", name: "Poland", regions: [] },
  { code: "PT", name: "Portugal", regions: [] },
  { code: "SG", name: "Singapore", regions: [] },
  {
    code: "ES",
    name: "Spain",
    regions: [r("ES-CT", "Catalonia"), r("ES-MD", "Madrid")],
  },
  { code: "SE", name: "Sweden", regions: [] },
  {
    code: "CH",
    name: "Switzerland",
    regions: [r("CH-GE", "Geneva"), r("CH-ZH", "Zürich")],
  },
  {
    code: "GB",
    name: "United Kingdom",
    regions: [
      r("GB-ENG", "England"),
      r("GB-NIR", "Northern Ireland"),
      r("GB-SCT", "Scotland"),
      r("GB-WLS", "Wales"),
    ],
  },
  {
    code: "US",
    name: "United States",
    regions: [
      r("US-CA", "California"),
      r("US-MA", "Massachusetts"),
      r("US-NY", "New York"),
      r("US-TX", "Texas"),
    ],
  },
];

/** The years Synced, and when; 2028 hasn't been. */
export const syncs: Record<number, { at: Date; by: string } | undefined> = {
  2025: { at: new Date("2025-11-02T10:14:00Z"), by: "Sam Patel" },
  2026: { at: new Date("2026-12-03T09:41:00Z"), by: "Alex Morgan" },
  2027: { at: new Date("2026-12-03T09:52:00Z"), by: "Alex Morgan" },
};
export const years = [2025, 2026, 2027, 2028];

type Seed = [
  name: string,
  monthDay: string,
  regions?: string[],
  observed?: string,
];

const seeds: Partial<Record<Code, Seed[]>> = {
  GB: [
    ["New Year's Day", "01-01"],
    ["2nd January", "01-02", ["GB-SCT"]],
    ["St Patrick's Day", "03-17", ["GB-NIR"]],
    ["Good Friday", "04-03"],
    ["Easter Monday", "04-06", ["GB-ENG", "GB-NIR", "GB-WLS"]],
    ["Early May Bank Holiday", "05-04"],
    ["Spring Bank Holiday", "05-25"],
    ["Battle of the Boyne", "07-12", ["GB-NIR"], "07-13"],
    ["Summer Bank Holiday", "08-03", ["GB-SCT"]],
    ["Summer Bank Holiday", "08-31", ["GB-ENG", "GB-NIR", "GB-WLS"]],
    ["St Andrew's Day", "11-30", ["GB-SCT"]],
    ["Christmas Day", "12-25"],
    ["Boxing Day", "12-26", [], "12-28"],
  ],
  US: [
    ["New Year's Day", "01-01"],
    ["Martin Luther King Jr. Day", "01-19"],
    ["Presidents' Day", "02-16"],
    ["César Chávez Day", "03-31", ["US-CA"]],
    ["Patriots' Day", "04-20", ["US-MA"]],
    ["Memorial Day", "05-25"],
    ["Juneteenth", "06-19"],
    ["Independence Day", "07-04", [], "07-03"],
    ["Labor Day", "09-07"],
    ["Columbus Day", "10-12"],
    ["Veterans Day", "11-11"],
    ["Thanksgiving Day", "11-26"],
    ["Christmas Day", "12-25"],
  ],
  DE: [
    ["New Year's Day", "01-01"],
    ["Epiphany", "01-06", ["DE-BW", "DE-BY"]],
    ["International Women's Day", "03-08", ["DE-BE"]],
    ["Good Friday", "04-03"],
    ["Easter Monday", "04-06"],
    ["Labour Day", "05-01"],
    ["Ascension Day", "05-14"],
    ["Whit Monday", "05-25"],
    ["Corpus Christi", "06-04", ["DE-BW", "DE-BY", "DE-HE", "DE-NW"]],
    ["Day of German Unity", "10-03"],
    ["Reformation Day", "10-31", ["DE-SN"]],
    ["All Saints' Day", "11-01", ["DE-BW", "DE-BY", "DE-NW"]],
    ["Christmas Day", "12-25"],
    ["St Stephen's Day", "12-26"],
  ],
};
const fallback: Seed[] = [
  ["New Year's Day", "01-01"],
  ["Good Friday", "04-03"],
  ["Easter Monday", "04-06"],
  ["Labour Day", "05-01"],
  ["Christmas Day", "12-25"],
  ["St Stephen's Day", "12-26"],
];

const system = { name: "System" };
const syncedAt = (year: number) => syncs[year]?.at ?? new Date();

function build(): Holiday[] {
  const out: Holiday[] = [];
  for (const country of countries) {
    for (const year of years) {
      if (!syncs[year]) continue;
      const list = seeds[country.code] ?? fallback;
      list.forEach(([name, md, regions = [], observed], i) => {
        const date = `${year}-${md}`;
        const id = `${country.code}-${year}-${i}`;
        out.push({
          id,
          country: country.code,
          year,
          name,
          date,
          observed: observed && `${year}-${observed}`,
          regions,
          removed: false,
          source: "sync",
          edited: false,
          changes: [
            {
              id: `${id}-c0`,
              kind: "added",
              by: system,
              at: syncedAt(year),
              before: null,
              after: {
                name,
                date,
                ...(observed ? { observed: `${year}-${observed}` } : {}),
                regions: regions.length ? regions.join(", ") : "Nationwide",
              },
            },
          ],
        });
      });
    }
  }
  // Hand-made states on GB 2026, to see how each shows.
  const gb = (i: number) => out.find((h) => h.id === `GB-2026-${i}`)!;
  const renamed = gb(5);
  renamed.changes.unshift({
    id: "gb-edit",
    kind: "edited",
    by: { name: "Alex Morgan" },
    at: new Date("2026-12-04T11:20:00Z"),
    before: { name: renamed.name },
    after: { name: "May Day" },
  });
  renamed.name = "May Day";
  renamed.edited = true;
  const removed = gb(2);
  removed.removed = true;
  removed.edited = true;
  removed.changes.unshift({
    id: "gb-remove",
    kind: "removed",
    by: { name: "Sam Patel" },
    at: new Date("2026-12-05T15:02:00Z"),
    before: null,
    after: {},
  });
  out.push({
    id: "GB-2026-hand",
    country: "GB",
    year: 2026,
    name: "Royal Jubilee Holiday",
    date: "2026-06-08",
    regions: [],
    removed: false,
    source: "hand",
    edited: true,
    changes: [
      {
        id: "gb-hand",
        kind: "added",
        by: { name: "Alex Morgan" },
        at: new Date("2026-12-06T08:30:00Z"),
        before: null,
        after: {
          name: "Royal Jubilee Holiday",
          date: "2026-06-08",
          regions: "Nationwide",
        },
      },
    ],
  });
  return out;
}

export const holidays = build();

export function holidaysOf(
  country: Code,
  year: number,
  region: string | null,
  showRemoved: boolean,
): Holiday[] {
  return holidays
    .filter(
      (h) =>
        h.country === country &&
        h.year === year &&
        (showRemoved || !h.removed) &&
        (!region || h.regions.length === 0 || h.regions.includes(region)),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export const countryOf = (code: Code) =>
  countries.find((c) => c.code === code)!;

export function regionNames(country: Country, codes: string[]): string {
  if (codes.length === 0) return "Nationwide";
  return codes
    .map((c) => country.regions.find((r) => r.code === c)?.name ?? c)
    .join(", ");
}

const day = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const long = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const shortDate = (iso: string) =>
  day.format(new Date(`${iso}T00:00:00Z`));
export const longDate = (iso: string) =>
  long.format(new Date(`${iso}T00:00:00Z`));
export const syncedLine = (year: number) => {
  const s = syncs[year];
  return s
    ? `Synced ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(s.at)}`
    : "Not Synced yet";
};
