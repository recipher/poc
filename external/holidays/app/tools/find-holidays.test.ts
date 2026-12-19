// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { resultLimitBytes } from "@poc/tools";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server.ts";
import { fakeSource } from "../sync/fake-source.ts";
import { sync } from "../sync/sync.server.ts";
import { holidaysToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

/**
 * What every User holds on Holidays, by the model's one fixed tuple, and
 * all that a User who isn't an Administrator holds there.
 */
const everyUser = { grants: { "app:holidays": ["can_use_tools"] }, user: bob };

interface Found {
  note?: string;
  country: string;
  yearsHeld: number[];
  total: number;
  page: number;
  pages: number;
  holidays: {
    name: string;
    date: string;
    observed: string | null;
    nationwide: boolean;
    regions: string[];
    regionCount: number;
    link?: string;
    [field: string]: unknown;
  }[];
}

type As = Parameters<typeof holidaysToolsAs>[1];

const run = (input: Record<string, unknown>, as?: As) =>
  holidaysToolsAs(db, as).run("find_holidays", input);

/** `find_holidays`' result for `input`, as `as` (an Administrator, unless given). */
async function find(input: Record<string, unknown>, as?: As) {
  const ran = await run(input, as);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Found), bytes: ran.bytes };
}

/** What `find_holidays` refuses `input` with. */
async function refused(input: Record<string, unknown>, as?: As) {
  const ran = await run(input, as);
  if (!("refusal" in ran)) throw new Error(JSON.stringify(ran));
  return ran.refusal;
}

const taken = (found: Found) =>
  found.holidays.map(({ name, date, observed }) => [name, observed ?? date]);

const data = createHolidaysData(db, alice);

/** The id of `country`'s Holiday called `name` in `year`. */
async function idOf(country: string, year: number, name: string) {
  const { id } = await db
    .selectFrom("holidays")
    .select("id")
    .where("country", "=", country as never)
    .where("year", "=", year)
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return id;
}

beforeAll(async () => {
  await sql`truncate holidays, history, regions, syncs, country_years, outbox`.execute(
    owner,
  );
  // The fake source's 2026 and 2027: Colombia's real Holidays among them.
  for (const year of [2026, 2027]) {
    await sync(db, {
      year,
      by: alice,
      source: fakeSource(),
      sleep: async () => {},
    });
  }
}, 120_000);

describe("find_holidays", () => {
  it("declares that its results carry Holidays' data, which a lapsed licence has to purge", async () => {
    const listed = await holidaysToolsAs(db).list();
    expect(listed).toMatchObject({
      status: 200,
      tools: [{ name: "find_holidays", carriesHolidays: true }],
    });
  });

  it("answers when the next Holiday in Colombia is, for a User who can't view Holidays, with no link", async () => {
    const found = await find({ country: "CO", from: "2026-12-18" }, everyUser);
    expect(found.holidays[0]).toEqual({
      name: "Christmas Day",
      date: "2026-12-25",
      observed: null,
      nationwide: true,
      regions: [],
      regionCount: 0,
    });
    expect(found.country).toBe("CO");
    expect(found.yearsHeld).toEqual([2026, 2027]);
    // Christmas Day 2026 and all 18 of 2027.
    expect(found.total).toBe(19);
    expect(found.page).toBe(1);
    expect(found.pages).toBe(1);
    expect(found.note).toBeUndefined();
  });

  it("gives an Administrator a link to each Holiday's page in the Shell", async () => {
    const found = await find({
      country: "CO",
      from: "2026-12-18",
      to: "2026-12-31",
    });
    expect(found.holidays).toEqual([
      expect.objectContaining({
        name: "Christmas Day",
        link: `/holidays/countries/co/2026/holidays/${await idOf("CO", 2026, "Christmas Day")}`,
      }),
    ]);
  });

  it("orders Holidays by the day each is taken, its Observed date where it has one, and bounds them by it", async () => {
    // Saint Peter and Saint Paul, 29 June 2027, is taken on Monday 5 July.
    const found = await find({
      country: "CO",
      from: "2027-06-30",
      to: "2027-07-20",
    });
    expect(found.holidays).toEqual([
      expect.objectContaining({
        name: "Saint Peter and Saint Paul",
        date: "2027-06-29",
        observed: "2027-07-05",
      }),
      expect.objectContaining({
        name: "Independence Day",
        date: "2027-07-20",
        observed: null,
      }),
    ]);
    expect(found.total).toBe(2);

    // In the United Kingdom, Boxing Day 2026 is taken on Monday 28
    // December, after Christmas Day.
    expect(taken(await find({ country: "GB", from: "2026-12-01" }))).toEqual([
      ["Christmas Day", "2026-12-25"],
      ["Boxing Day", "2026-12-28"],
      ["New Year's Day", "2027-01-01"],
      ["Easter Monday", "2027-03-29"],
      ["St Andrew's Day", "2027-11-30"],
      ["Christmas Day", "2027-12-27"],
      ["Boxing Day", "2027-12-28"],
    ]);
  });

  it("says which Regions keep a Holiday that isn't nationwide, by name", async () => {
    const found = await find({
      country: "gb",
      from: "2026-04-01",
      to: "2026-11-30",
    });
    expect(found.country).toBe("GB");
    expect(found.holidays).toEqual([
      expect.objectContaining({
        name: "Easter Monday",
        nationwide: false,
        regions: ["England", "Northern Ireland", "Wales"],
        regionCount: 3,
      }),
      expect.objectContaining({
        name: "Royal Wedding",
        nationwide: true,
        regions: [],
        regionCount: 0,
      }),
      expect.objectContaining({
        name: "St Andrew's Day",
        nationwide: false,
        regions: ["Scotland"],
        regionCount: 1,
      }),
    ]);
  });

  it("gives only the nationwide Holidays and a Region's own, for a Region's code", async () => {
    const found = await find({
      country: "GB",
      region: "gb-sct",
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(taken(found)).toEqual([
      ["New Year's Day", "2026-01-01"],
      ["Royal Wedding", "2026-06-12"],
      ["St Andrew's Day", "2026-11-30"],
      ["Christmas Day", "2026-12-25"],
      ["Boxing Day", "2026-12-28"],
    ]);
    expect(found.total).toBe(5);
  });

  it("refuses a Region that isn't the Country's, listing the Country's Regions", async () => {
    expect(
      await refused({ country: "GB", region: "GB-LND", from: "2026-01-01" }),
    ).toEqual({
      reason: "refused",
      message:
        "GB-LND isn't a Region of United Kingdom that Holidays knows. Its Regions are: GB-ENG (England), GB-NIR (Northern Ireland), GB-SCT (Scotland), GB-WLS (Wales).",
    });
    expect(
      await refused({ country: "CO", region: "CO-ANT", from: "2026-01-01" }),
    ).toEqual({
      reason: "refused",
      message:
        "CO-ANT isn't a Region of Colombia that Holidays knows: it knows of no Regions there. Ask again without a Region.",
    });
  });

  it("says a year isn't held, never that it has no Holidays", async () => {
    const past = await find(
      { country: "CO", from: "2027-12-26", to: "2028-01-31" },
      everyUser,
    );
    expect(past.total).toBe(0);
    expect(past.yearsHeld).toEqual([2026, 2027]);
    expect(past.note).toBe(
      "Holidays holds only 2026 and 2027 for Colombia, so Holidays in any other year aren't listed here. That isn't the same as there being none: say they aren't held. The User can ask an Administrator to Sync a year.",
    );

    // With no end, a search that runs off the years held says so too.
    expect((await find({ country: "CO", from: "2027-12-26" })).note).toBe(
      "Holidays holds only 2026 and 2027 for Colombia, so Holidays in any other year aren't listed here. That isn't the same as there being none: say they aren't held. The User can open Holidays, and Sync a year there.",
    );
    expect((await find({ country: "FR", from: "2027-01-01" })).note).toBe(
      "Holidays holds only 2026 for France, so Holidays in any other year aren't listed here. That isn't the same as there being none: say they aren't held. The User can open Holidays, and Sync a year there.",
    );
    expect(
      (await find({ country: "DE", from: "2026-01-01" }, everyUser)).note,
    ).toBe(
      "Holidays holds no year for Germany, so none of its Holidays are listed here. That isn't the same as there being none: say they aren't held. The User can ask an Administrator to Sync a year.",
    );
  });

  it("never returns whether a Holiday was Added or Corrected, anything Removed or Dropped, what Sync said, or any id", async () => {
    await data.addHoliday("FR", 2026, {
      name: "Company Day",
      date: "2026-09-01",
      observed: null,
      regions: [],
    });
    await data.editHoliday(await idOf("FR", 2026, "Bastille Day"), {
      name: "Fête nationale",
      date: "2026-07-14",
      observed: null,
      regions: [],
    });
    await data.addHoliday("FR", 2026, {
      name: "Gone Day",
      date: "2026-10-01",
      observed: null,
      regions: [],
    });
    await data.removeHoliday(await idOf("FR", 2026, "Gone Day"));
    await data.addHoliday("FR", 2026, {
      name: "Listed No More",
      date: "2026-11-02",
      observed: null,
      regions: [],
    });
    // As Sync leaves a Holiday HolidayAPI no longer lists.
    await owner
      .updateTable("holidays")
      .set({ dropped: true })
      .where("id", "=", await idOf("FR", 2026, "Listed No More"))
      .execute();

    const found = await find(
      { country: "FR", from: "2026-01-01", to: "2026-12-31" },
      everyUser,
    );
    expect(found.holidays).toEqual([
      {
        name: "Fête nationale",
        date: "2026-07-14",
        observed: null,
        nationwide: true,
        regions: [],
        regionCount: 0,
      },
      {
        name: "Company Day",
        date: "2026-09-01",
        observed: null,
        nationwide: true,
        regions: [],
        regionCount: 0,
      },
    ]);
  });

  it("doesn't count a year as held when its Holidays are all Removed or Dropped", async () => {
    await data.addHoliday("JP", 2029, {
      name: "Lone Day",
      date: "2029-05-01",
      observed: null,
      regions: [],
    });
    await data.removeHoliday(await idOf("JP", 2029, "Lone Day"));
    await data.addHoliday("JP", 2030, {
      name: "Listed No More",
      date: "2030-05-01",
      observed: null,
      regions: [],
    });
    // As Sync leaves a Holiday HolidayAPI no longer lists.
    await owner
      .updateTable("holidays")
      .set({ dropped: true })
      .where("id", "=", await idOf("JP", 2030, "Listed No More"))
      .execute();

    const found = await find(
      { country: "JP", from: "2029-01-01", to: "2030-12-31" },
      everyUser,
    );
    expect(found.total).toBe(0);
    expect(found.yearsHeld).toEqual([]);
    expect(found.note).toBe(
      "Holidays holds no year for Japan, so none of its Holidays are listed here. That isn't the same as there being none: say they aren't held. The User can ask an Administrator to Sync a year.",
    );
  });

  it("refuses a Country that isn't a two-letter code, a date that isn't one, and an end before the start", async () => {
    for (const input of [
      { country: "Colombia", from: "2026-01-01" },
      { country: "CO", from: "next week" },
      { country: "CO" },
      { country: "CO", from: "2026-02-01", to: "2026-01-01" },
    ]) {
      expect(await refused(input)).toMatchObject({ reason: "invalid_input" });
    }
  });

  it("answers 403 to a User who may not use Holidays' Tools", async () => {
    expect(
      await run({ country: "CO", from: "2026-01-01" }, { grants: {} }),
    ).toEqual({ status: 403 });
  });

  describe("a full page", () => {
    const region = (i: number) => `DE-${String(i).padStart(2, "0")}`;

    beforeAll(async () => {
      await db
        .insertInto("regions")
        .values(
          Array.from({ length: 16 }, (_, i) => ({
            country: "DE" as const,
            code: region(i),
            name: `Region ${i} ${"n".repeat(40)}`.slice(0, 40),
          })),
        )
        .execute();
      for (let i = 0; i < 30; i++) {
        await data.addHoliday("DE", 2030, {
          name: `Holiday ${String(i).padStart(2, "0")} ${"n".repeat(100)}`.slice(
            0,
            100,
          ),
          date: `2030-03-${String(i + 1).padStart(2, "0")}`,
          observed: `2030-03-${String(i + 2).padStart(2, "0")}`,
          regions: Array.from({ length: 16 }, (_, r) => region(r)),
        });
      }
    }, 120_000);

    it("holds 25 Holidays with the exact total, each naming at most 5 of its Regions and counting them all, under 16 KB", async () => {
      const found = await find({ country: "DE", from: "2030-01-01" });
      expect(found.total).toBe(30);
      expect(found.pages).toBe(2);
      expect(found.holidays).toHaveLength(25);
      for (const holiday of found.holidays) {
        expect(holiday.regions).toHaveLength(5);
        expect(holiday.regionCount).toBe(16);
        expect(holiday.link).toMatch(
          /^\/holidays\/countries\/de\/2030\/holidays\/[0-9A-Z]{26}$/,
        );
      }
      expect(found.bytes).toBeGreaterThan(8 * 1024);
      expect(found.bytes).toBeLessThan(16 * 1024);

      const second = await find({
        country: "DE",
        from: "2030-01-01",
        page: 2,
      });
      expect(second.page).toBe(2);
      expect(second.holidays).toHaveLength(5);
    });

    it("can pass 16 KB when its names are in a script of several bytes a character, which the Shell refuses whole, and fits again once narrowed", async () => {
      await db
        .insertInto("regions")
        .values(
          Array.from({ length: 16 }, (_, i) => ({
            country: "KR" as const,
            code: `KR-${String(i).padStart(2, "0")}`,
            name: `${i}`.padEnd(40, "도"),
          })),
        )
        .execute();
      for (let i = 0; i < 25; i++) {
        await data.addHoliday("KR", 2030, {
          name: String(i).padStart(2, "0").padEnd(100, "휴"),
          date: `2030-03-${String(i + 1).padStart(2, "0")}`,
          observed: null,
          regions: Array.from(
            { length: 16 },
            (_, r) => `KR-${String(r).padStart(2, "0")}`,
          ),
        });
      }

      // Each name is 100 characters, as the form allows, and about 300
      // bytes. The Tool cuts nothing short: the Shell refuses a result over
      // the limit to the model as too much, to narrow down, and keeps none
      // of it (`@poc/assistant`'s bounds).
      const page = await find({ country: "KR", from: "2030-01-01" });
      expect(page.holidays).toHaveLength(25);
      expect(page.bytes).toBeGreaterThan(resultLimitBytes);

      const narrowed = await find({
        country: "KR",
        from: "2030-03-01",
        to: "2030-03-10",
      });
      expect(narrowed.total).toBe(10);
      expect(narrowed.bytes).toBeLessThan(resultLimitBytes);
    });
  });
});
