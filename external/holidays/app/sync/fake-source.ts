import {
  SourceError,
  type Source,
  type SourceCountry,
  type SourceHoliday,
} from "./source.ts";

/**
 * The fake's Countries: the United Kingdom with its four Regions, the
 * United States with two of its states, France with none, and HolidayAPI's
 * own `UN` and `XK`, which Sync ignores. Invented, never recorded.
 */
export const fakeCountries: SourceCountry[] = [
  {
    country: "FR",
    regions: [],
  },
  {
    country: "GB",
    regions: [
      { code: "GB-ENG", name: "England" },
      { code: "GB-NIR", name: "Northern Ireland" },
      { code: "GB-SCT", name: "Scotland" },
      { code: "GB-WLS", name: "Wales" },
    ],
  },
  { country: "UN", regions: [] },
  {
    country: "US",
    regions: [
      { code: "US-MA", name: "Massachusetts" },
      { code: "US-VA", name: "Virginia" },
    ],
  },
  { country: "XK", regions: [] },
];

/**
 * The fake's Holidays, by year: Easter Monday in England and Wales (a
 * grouping), two "Washington's Birthday"s, Observed dates (one the date
 * itself), a one-off Holiday in 2026, and France listed in 2026 and not
 * 2027. Invented, never recorded.
 */
export const fakeHolidays: Record<number, SourceHoliday[]> = {
  2026: [
    gb("new-year", "New Year's Day", "2026-01-01"),
    gb("easter-monday", "Easter Monday", "2026-04-06", {
      regions: ["GB-EAW", "GB-NIR"],
    }),
    gb("royal-wedding", "Royal Wedding", "2026-06-12"),
    gb("st-andrews-day", "St Andrew's Day", "2026-11-30", {
      regions: ["GB-SCT"],
    }),
    gb("christmas-day", "Christmas Day", "2026-12-25"),
    gb("boxing-day", "Boxing Day", "2026-12-26", { observed: "2026-12-28" }),
    us("new-year", "New Year's Day", "2026-01-01", { observed: "2026-01-01" }),
    us("washingtons-birthday", "Washington's Birthday", "2026-02-16"),
    us("washingtons-birthday-va", "Washington's Birthday", "2026-02-16", {
      regions: ["US-VA"],
    }),
    us("independence-day", "Independence Day", "2026-07-04", {
      observed: "2026-07-03",
    }),
    fr("bastille-day", "Bastille Day", "2026-07-14"),
    {
      uuid: "un-day",
      country: "UN",
      name: "United Nations Day",
      date: "2026-10-24",
      regions: [],
    },
  ],
  2027: [
    gb("new-year", "New Year's Day", "2027-01-01"),
    gb("easter-monday", "Easter Monday", "2027-03-29", {
      regions: ["GB-EAW", "GB-NIR"],
    }),
    gb("st-andrews-day", "St Andrew's Day", "2027-11-30", {
      regions: ["GB-SCT"],
    }),
    gb("christmas-day", "Christmas Day", "2027-12-25", {
      observed: "2027-12-27",
    }),
    gb("boxing-day", "Boxing Day", "2027-12-26", { observed: "2027-12-28" }),
    us("new-year", "New Year's Day", "2027-01-01"),
    us("washingtons-birthday", "Washington's Birthday", "2027-02-15"),
    us("washingtons-birthday-va", "Washington's Birthday", "2027-02-15", {
      regions: ["US-VA"],
    }),
    us("independence-day", "Independence Day", "2027-07-04", {
      observed: "2027-07-05",
    }),
  ],
};

function holiday(
  country: string,
  uuid: string,
  name: string,
  date: string,
  { observed, regions = [] }: { observed?: string; regions?: string[] } = {},
): SourceHoliday {
  return {
    uuid: `${country.toLowerCase()}-${uuid}`,
    country,
    name,
    date,
    observed,
    regions,
  };
}

function gb(...args: Tail<Parameters<typeof holiday>>) {
  return holiday("GB", ...args);
}

function us(...args: Tail<Parameters<typeof holiday>>) {
  return holiday("US", ...args);
}

function fr(...args: Tail<Parameters<typeof holiday>>) {
  return holiday("FR", ...args);
}

type Tail<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : [];

/**
 * An error the fake answers with: an HTTP status, or `network` for a
 * source it can't reach. It answers a call asking for any of `countries`
 * (every call, without them), the next `times` such calls (every one,
 * without it).
 */
export interface Refusal {
  status: number | "network";
  countries?: string[];
  times?: number;
}

export interface FakeSource extends Source {
  /** The Countries each `holidays` call asked for, in order. */
  readonly calls: string[][];
}

/**
 * An in-memory `Source` over invented fixtures, `fakeCountries` and
 * `fakeHolidays` unless given others, answering `refuse`'s errors, after
 * `delay` milliseconds per `holidays` call.
 */
export function fakeSource({
  countries = fakeCountries,
  holidays = fakeHolidays,
  refuse = [],
  delay = 0,
}: {
  countries?: SourceCountry[];
  holidays?: Record<number, SourceHoliday[]>;
  refuse?: Refusal[];
  delay?: number;
} = {}): FakeSource {
  const refusals = refuse.map((refusal) => ({ ...refusal }));
  const calls: string[][] = [];
  return {
    calls,
    async countries() {
      return structuredClone(countries);
    },
    async holidays(asked, year) {
      calls.push([...asked]);
      if (delay > 0) await new Promise((done) => setTimeout(done, delay));
      const refusal = refusals.find(
        ({ countries, times }) =>
          (times === undefined || times > 0) &&
          (!countries || asked.some((country) => countries.includes(country))),
      );
      if (refusal) {
        if (refusal.times !== undefined) refusal.times -= 1;
        if (refusal.status === "network") throw new TypeError("fetch failed");
        throw new SourceError(refusal.status);
      }
      return structuredClone(
        (holidays[year] ?? []).filter(({ country }) => asked.includes(country)),
      );
    },
  };
}
