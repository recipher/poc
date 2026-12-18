import {
  SourceError,
  type Source,
  type SourceCountry,
  type SourceHoliday,
} from "./source.ts";

/**
 * The fake's Countries: the United Kingdom with its four Regions, the
 * United States with two of its states, France and Colombia with none, and
 * HolidayAPI's own `UN` and `XK`, which Sync ignores. Invented, never
 * recorded.
 */
export const fakeCountries: SourceCountry[] = [
  {
    country: "CO",
    regions: [],
  },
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
 * 2027. Invented, never recorded, but for Colombia's, which are its real
 * Holidays of both years, worked out from its law and never recorded
 * either: one its law moves to the following Monday has that Monday as its
 * Observed date.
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
    co("new-year", "New Year's Day", "2026-01-01"),
    co("epiphany", "Epiphany", "2026-01-06", { observed: "2026-01-12" }),
    co("saint-joseph", "Saint Joseph's Day", "2026-03-19", {
      observed: "2026-03-23",
    }),
    co("maundy-thursday", "Maundy Thursday", "2026-04-02"),
    co("good-friday", "Good Friday", "2026-04-03"),
    co("labour-day", "Labour Day", "2026-05-01"),
    co("ascension", "Ascension Day", "2026-05-14", { observed: "2026-05-18" }),
    co("corpus-christi", "Corpus Christi", "2026-06-04", {
      observed: "2026-06-08",
    }),
    co("sacred-heart", "Sacred Heart", "2026-06-12", {
      observed: "2026-06-15",
    }),
    co(
      "saint-peter-and-saint-paul",
      "Saint Peter and Saint Paul",
      "2026-06-29",
    ),
    co("independence-day", "Independence Day", "2026-07-20"),
    co("battle-of-boyaca", "Battle of Boyacá", "2026-08-07"),
    co("assumption", "Assumption of Mary", "2026-08-15", {
      observed: "2026-08-17",
    }),
    co("columbus-day", "Columbus Day", "2026-10-12"),
    co("all-saints", "All Saints' Day", "2026-11-01", {
      observed: "2026-11-02",
    }),
    co("independence-of-cartagena", "Independence of Cartagena", "2026-11-11", {
      observed: "2026-11-16",
    }),
    co("immaculate-conception", "Immaculate Conception", "2026-12-08"),
    co("christmas-day", "Christmas Day", "2026-12-25"),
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
    co("new-year", "New Year's Day", "2027-01-01"),
    co("epiphany", "Epiphany", "2027-01-06", { observed: "2027-01-11" }),
    co("saint-joseph", "Saint Joseph's Day", "2027-03-19", {
      observed: "2027-03-22",
    }),
    co("maundy-thursday", "Maundy Thursday", "2027-03-25"),
    co("good-friday", "Good Friday", "2027-03-26"),
    co("labour-day", "Labour Day", "2027-05-01"),
    co("ascension", "Ascension Day", "2027-05-06", { observed: "2027-05-10" }),
    co("corpus-christi", "Corpus Christi", "2027-05-27", {
      observed: "2027-05-31",
    }),
    co("sacred-heart", "Sacred Heart", "2027-06-04", {
      observed: "2027-06-07",
    }),
    co(
      "saint-peter-and-saint-paul",
      "Saint Peter and Saint Paul",
      "2027-06-29",
      {
        observed: "2027-07-05",
      },
    ),
    co("independence-day", "Independence Day", "2027-07-20"),
    co("battle-of-boyaca", "Battle of Boyacá", "2027-08-07"),
    co("assumption", "Assumption of Mary", "2027-08-15", {
      observed: "2027-08-16",
    }),
    co("columbus-day", "Columbus Day", "2027-10-12", {
      observed: "2027-10-18",
    }),
    co("all-saints", "All Saints' Day", "2027-11-01"),
    co("independence-of-cartagena", "Independence of Cartagena", "2027-11-11", {
      observed: "2027-11-15",
    }),
    co("immaculate-conception", "Immaculate Conception", "2027-12-08"),
    co("christmas-day", "Christmas Day", "2027-12-25"),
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

function co(...args: Tail<Parameters<typeof holiday>>) {
  return holiday("CO", ...args);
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
