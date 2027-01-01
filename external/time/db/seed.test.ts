// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it, vi } from "vitest";

import { localSeed, seed } from "./seed.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import type { DB } from "./types.ts";

// One Country's template stands for them all: adopting every one is slow,
// and `seed-country-templates.test.ts` and `country-templates.test.ts` do.
vi.mock(
  import("../app/lib/country-templates/index.ts"),
  async (importOriginal) => {
    const original = await importOriginal();
    return { ...original, countryTemplates: [original.templateFor("NZ")!] };
  },
);

const owner = await testDb<DB>({ owner: true });

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

// eslint-disable-next-line poc/cite-the-adr -- #812 holds the parental leave seed's design, recorded nowhere else.
/**
 * The nine Workers on Cobalt Facilities that Time's parental leave is seen
 * with, as #812's Workers table lists them, each Active, with no Leaving date, and started before the
 * Leave year their leave begins in.
 */
const parentalLeaveWorkers = [
  [
    "01KXYD5200T9CS0AK6QT20N7G4",
    "Emily Carter",
    "Site supervisor",
    "Leeds",
    "GB",
    "GB-ENG",
    "emilycarter@recipher.co.uk",
    "2019-09-02",
  ],
  [
    "01KYR5480008MQMG7S7VEB2FQ5",
    "Daniel Okafor",
    "Electrician",
    "London",
    "GB",
    "GB-ENG",
    "danielokafor@recipher.co.uk",
    "2021-01-11",
  ],
  [
    "01KZHX3E00XEZ1B6V24PDXE4KM",
    "Priyanka Nair",
    "Surveyor",
    "Bristol",
    "GB",
    "GB-ENG",
    "priyankanair@recipher.co.uk",
    "2022-05-16",
  ],
  [
    "01M0BN2M0072S4QVJJT8WKRHAD",
    "Lena Hoffmann",
    "Carpenter",
    "Berlin",
    "DE",
    "DE-BE",
    "lenahoffmann@recipher.co.uk",
    "2020-02-03",
  ],
  [
    "01M15D1T00RE78Y286YMW861PQ",
    "Jonas Weber",
    "Electrician",
    "Munich",
    "DE",
    "DE-BY",
    "jonasweber@recipher.co.uk",
    "2018-08-01",
  ],
  [
    "01M1Z51000F41G34AYVTFAXKBN",
    "Erik Lindqvist",
    "Carpenter",
    "Stockholm",
    "SE",
    "SE-AB",
    "eriklindqvist@recipher.co.uk",
    "2021-09-06",
  ],
  [
    "01M2RX06001P29TTEPM78M5WCE",
    "Maja Nyström",
    "Surveyor",
    "Gothenburg",
    "SE",
    "SE-O",
    "majanystrom@recipher.co.uk",
    "2022-03-07",
  ],
  [
    "01M3JMZC0067A3XPZ2BB7X80RT",
    "Marcus Johnson",
    "Site supervisor",
    "Chicago",
    "US",
    "US-IL",
    "marcusjohnson@recipher.co.uk",
    "2020-06-15",
  ],
  [
    "01M4CCYJ00XC6TC5GDVZEJGCHW",
    "Ashley Nguyen",
    "Apprentice",
    "Austin",
    "US",
    "US-TX",
    "ashleynguyen@recipher.co.uk",
    "2023-04-03",
  ],
].map(([id, name, role, location, country, region, email, startDate]) => ({
  id,
  name,
  role,
  status: "Active",
  location,
  country,
  region,
  email,
  startDate,
  serviceDate: null,
  leavingDate: null,
  accountId: cobalt,
  payGroupId: null,
  archived: false,
  version: 1,
}));

/** The two Workers Steps are seen with, by their Start and Service dates. */
const steppedWorkers = [
  ["01M564XR00D781R8C5K2YGSVFP", "Kim Min-jun", "2023-05-08", null],
  ["01M5ZWWY000Z37ZN059GPKQTMT", "Park Seo-yeon", "2021-04-05", "2004-11-01"],
];

/** The four Region Policies are seen with, by their Region and Account. */
const regionWorkers = [
  ["Elena Vargas", "US-CA", "Dunmore Estates"],
  ["Tyler Brooks", "US-CA", "Fairway Lettings"],
  ["Naomi Clarke", "US-CA", "Granite & Co"],
  ["Wyatt Collins", null, "Dunmore Estates"],
];

/** The three Leave years by the Start date are seen with, the same. */
const ownLeaveYearWorkers = [
  ["01M6SMW40093PDDNWFM36NAH0D", "Yui Nakamura", "2026-06-01", null],
  ["01M7KCVA009S6233ZMFB22784T", "Lukas Gruber", "2026-02-02", "2001-10-15"],
  ["01M8D4TG0020AYCEJZK2BECW1H", "Lee Ji-woo", "2022-09-01", null],
];

const workers = () =>
  owner.selectFrom("workerCopies").selectAll().orderBy("id").execute();
const accounts = () =>
  owner.selectFrom("accountCopies").selectAll().orderBy("id").execute();
const legalEntities = () =>
  owner.selectFrom("legalEntityCopies").selectAll().orderBy("id").execute();
const payGroups = () =>
  owner.selectFrom("payGroupCopies").selectAll().orderBy("id").execute();
const workingWeeks = () =>
  owner
    .selectFrom("workingWeekCopies")
    .selectAll()
    .orderBy("country")
    .execute();
const countryYears = () =>
  owner
    .selectFrom("holidayCountryYears")
    .selectAll()
    .orderBy("country")
    .orderBy("year")
    .execute();

describe("Time's seed", () => {
  it("holds a Copy of the platform's 72 seeded Workers, 63 of them on its 8 seeded Accounts, at version 1, none Archived", async () => {
    const held = await workers();
    const accountIds = new Set((await accounts()).map(({ id }) => id));

    expect(held).toHaveLength(72);
    expect(
      held.filter(({ accountId }) => accountId && accountIds.has(accountId)),
    ).toHaveLength(63);
    expect(held.filter(({ accountId }) => accountId === null)).toHaveLength(9);
    for (const worker of held) {
      expect(worker).toMatchObject({ archived: false, version: 1 });
    }
  });

  it("copies each Worker's whole record, as Worker seeds it", async () => {
    const sanne = (await workers()).find(
      ({ id }) => id === "01KE5Q8600QHD3G5NVDNREMKPT",
    );

    expect(sanne).toEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      region: "NL-UT",
      email: "sannevisser@recipher.co.uk",
      startDate: "2021-03-15",
      serviceDate: null,
      leavingDate: null,
      accountId: acme,
      payGroupId: null,
      archived: false,
      version: 1,
    });
  });

  it("holds the nine Workers on Cobalt Facilities that parental leave is seen with, as Worker seeds them", async () => {
    const ids = new Set(parentalLeaveWorkers.map(({ id }) => id));

    expect((await workers()).filter(({ id }) => ids.has(id))).toEqual(
      parentalLeaveWorkers,
    );
  });

  it("holds the five Workers on Evergreen Maintenance that Steps and Leave years by the Start date are seen with, two with a Service date, as Worker seeds them", async () => {
    const seenWith = [...steppedWorkers, ...ownLeaveYearWorkers];
    const held = (await workers()).filter(({ id }) =>
      seenWith.some(([its]) => its === id),
    );

    expect(
      held.map(({ id, name, startDate, serviceDate }) => [
        id,
        name,
        startDate,
        serviceDate,
      ]),
    ).toEqual(seenWith);
  });

  it("holds the four Workers in the United States that Region Policies are seen with, one with no Region, as Worker seeds them", async () => {
    const names = regionWorkers.map(([name]) => name);
    const accountNames = new Map(
      (await accounts()).map(({ id, name }) => [id, name]),
    );

    expect(
      (await workers())
        .filter(({ name }) => names.includes(name))
        .map(({ name, region, accountId }) => [
          name,
          region,
          accountNames.get(accountId!),
        ]),
    ).toEqual(regionWorkers);
  });

  it("holds a Copy of the platform's 8 seeded Accounts, with their Owners, Regions and members, and no Closures or Worked Holidays", async () => {
    const held = await accounts();

    expect(held).toHaveLength(8);
    expect(held.find(({ id }) => id === acme)).toEqual({
      id: acme,
      name: "Acme Construction",
      country: "GB",
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: ["paulagrant@recipher.co.uk", "wendycole@recipher.co.uk"],
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
    });
    expect(held.find(({ name }) => name === "Granite & Co")?.region).toBeNull();
    for (const account of held) {
      expect(account.ownerEmail).toMatch(/@recipher\.co\.uk$/);
      expect(account).toMatchObject({ archived: false, version: 1 });
    }
    expect(
      held
        .filter(({ id }) => id !== acme)
        .map(({ memberEmails }) => memberEmails),
    ).toEqual(Array(7).fill([]));
  });

  it("holds a Copy of Worker's 12 seeded Legal Entities, Internal ones on no Account, at version 1, none Archived, with no Closures or Worked Holidays", async () => {
    const held = await legalEntities();
    const accountIds = new Set((await accounts()).map(({ id }) => id));

    expect(held).toHaveLength(12);
    expect(held.find(({ id }) => id === "01KJNQKN5K5CZ3Z8HHS8STQ9GN")).toEqual({
      id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
      legalName: "Acme Construction Ltd",
      country: "GB",
      accountId: acme,
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
    });
    expect(
      held
        .filter(({ accountId }) => accountId === null)
        .map(({ legalName }) => legalName),
    ).toEqual(["Recipher Ltd", "Recipher B.V."]);
    for (const legalEntity of held) {
      if (legalEntity.accountId) {
        expect(accountIds).toContain(legalEntity.accountId);
      }
      expect(legalEntity).toMatchObject({ archived: false, version: 1 });
    }
  });

  it("holds a Copy of Worker's 15 seeded Pay groups, each on a held Legal Entity, at version 1, none Archived", async () => {
    const held = await payGroups();
    const legalEntityIds = new Set((await legalEntities()).map(({ id }) => id));

    expect(held).toHaveLength(15);
    expect(held.find(({ id }) => id === "01KJ4M8Z2B3W5Q6R7T8V9PG005")).toEqual({
      id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
      name: "Fortnightly site staff",
      legalEntityId: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
      archived: false,
      version: 1,
    });
    for (const payGroup of held) {
      expect(legalEntityIds).toContain(payGroup.legalEntityId);
      expect(payGroup).toMatchObject({ archived: false, version: 1 });
    }
  });

  it("holds every one of Entities' seeded Country-years, for 11 Countries, at version 0, for any real snapshot to replace", async () => {
    const held = await countryYears();

    expect(held).toHaveLength(seededCountryYears.length);
    expect(new Set(held.map(({ country }) => country))).toEqual(
      new Set([
        "AU",
        "BR",
        "DE",
        "GB",
        "IE",
        "IN",
        "JP",
        "NL",
        "PT",
        "US",
        "ZA",
      ]),
    );
    expect(
      held.find(({ country, year }) => country === "GB" && year === 2026),
    ).toMatchObject({
      version: 0,
      holidays: expect.arrayContaining([
        { name: "Christmas Day", date: "2026-12-25", regions: [] },
      ]),
    });
    for (const countryYear of held) expect(countryYear.version).toBe(0);
  });

  it("holds Holidays' 13 seeded Working weeks, at version 0, for Holidays' own to outrank", async () => {
    const held = await workingWeeks();

    expect(held.map(({ country }) => country)).toEqual([
      "BD",
      "BH",
      "BN",
      "EG",
      "IL",
      "IR",
      "JO",
      "KW",
      "NP",
      "OM",
      "QA",
      "SA",
      "SY",
    ]);
    expect(held.find(({ country }) => country === "SA")).toMatchObject({
      days: [1, 2, 3, 4, 7],
      removed: false,
      version: 0,
    });
    expect(held.find(({ country }) => country === "IR")?.days).toEqual([
      1, 2, 3, 4, 6, 7,
    ]);
    for (const week of held) expect(week).toMatchObject({ version: 0 });
  });

  it("changes nothing when run again, and never rolls back what Events moved on", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ name: "Sanne de Vries", archived: true, version: 3 })
      .where("id", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    await owner
      .updateTable("payGroupCopies")
      .set({ name: "Biweekly site staff", archived: true, version: 2 })
      .where("id", "=", "01KJ4M8Z2B3W5Q6R7T8V9PG005")
      .execute();
    await owner
      .updateTable("holidayCountryYears")
      .set({ version: 1, holidays: JSON.stringify([]) })
      .where("country", "=", "GB")
      .where("year", "=", 2027)
      .execute();
    await owner
      .updateTable("workingWeekCopies")
      .set({ days: [1, 2, 3, 4, 5], removed: true, version: 2 })
      .where("country", "=", "SA")
      .execute();
    const copies = async () => ({
      workers: await workers(),
      accounts: await accounts(),
      legalEntities: await legalEntities(),
      payGroups: await payGroups(),
      countryYears: await countryYears(),
      workingWeeks: await workingWeeks(),
    });
    const before = await copies();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await localSeed(owner);

    expect(await copies()).toEqual(before);
    // Sanne's Worker, now Archived, takes no more Time off or
    // Adjustments, and her Timesheet is read-only. Ecuador's and Uruguay's
    // templates, which the last two's leave goes by, aren't among those here.
    expect(new Set(warn.mock.calls.map(([message]) => message))).toEqual(
      new Set([
        "Time's seed left out Annual leave for Sanne Visser: workerArchived",
        "Time's seed left out Sanne Visser's Timesheet: readOnly",
        "Time's seed left out an Adjustment for Sanne Visser: workerNotFound",
        "Time's seed left out leave in a Rolling period for Sanne Visser: workerArchived",
        "Time's seed left out Andrés Paredes's leave in calendar days: the Policy that would give it wasn't written",
        "Time's seed left out Valentina Rodríguez's leave in calendar days: the Policy that would give it wasn't written",
      ]),
    );
  });

  it.each([
    ["here", localSeed],
    ["on a deployed stage", seed],
  ])(
    "adopts the template of a Country with no Policy, and California's, %s",
    async (_where, seeding) => {
      const adopted = owner
        .selectFrom("policies")
        .where("templateCode", "is not", null);
      for (const table of ["policyTypeCountingSince", "policyTypes"] as const) {
        await owner
          .deleteFrom(table)
          .where("policyId", "in", adopted.select("id"))
          .execute();
      }
      await owner
        .deleteFrom("policies")
        .where("templateCode", "is not", null)
        .execute();
      vi.spyOn(console, "warn").mockImplementation(() => {});

      await seeding(owner);

      expect(
        await adopted
          .select(["country", "templateCode"])
          .orderBy("templateCode")
          .execute(),
      ).toEqual([
        { country: "NZ", templateCode: "NZ" },
        { country: "US", templateCode: "US-CA" },
      ]);
    },
  );

  it("leaves Legal Entities, Pay groups and Working weeks out of a deployed stage's seed, which Entities' and Holidays' announces fill instead", async () => {
    await owner.deleteFrom("payGroupCopies").execute();
    await owner.deleteFrom("legalEntityCopies").execute();
    await owner.deleteFrom("workingWeekCopies").execute();

    await seed(owner);

    expect(await legalEntities()).toEqual([]);
    expect(await payGroups()).toEqual([]);
    expect(await workingWeeks()).toEqual([]);
  });
});
