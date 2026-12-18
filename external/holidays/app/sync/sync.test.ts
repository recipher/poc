// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { HolidaysOutboxEvent } from "../data/country-years.server.ts";
import { createHolidaysData } from "../data/holidays.server.ts";
import { fakeCountries, fakeHolidays, fakeSource } from "./fake-source.ts";
import { holidayApiSource } from "./holiday-api.ts";
import type { Source, SourceHoliday } from "./source.ts";
import { runSync, startSync, sync } from "./sync.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

// Most tests run a whole Sync: one transaction per Country, about 250 of
// them, around a second alone and several times that while other suites
// share the machine and its Postgres.
vi.setConfig({ testTimeout: 20_000 });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

beforeEach(async () => {
  // Each test starts with no Holidays, Regions, runs, Country-years or
  // Events. Only the owner may delete.
  await sql`truncate holidays, history, regions, syncs, country_years, outbox`.execute(
    owner,
  );
});

/** The Events in the outbox, oldest first. */
const outbox = () =>
  db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();

/** The `Sync finished` Events in the outbox, oldest first. */
const announced = async () =>
  (await outbox()).filter(({ detailType }) => detailType === "Sync finished");

/** Syncs `year` as Alice, on `source` (the fake's fixtures by default). */
function syncYear(year = 2026, source: Source = fakeSource()) {
  return sync(db, { year, by: alice, source, sleep: async () => {} });
}

/** `country`'s Synced Holidays in `year`, by date then name. */
function holidaysOf(country: string, year = 2026) {
  return db
    .selectFrom("holidays")
    .selectAll()
    .where("country", "=", country as never)
    .where("year", "=", year)
    .orderBy("date")
    .orderBy("name")
    .orderBy("uuid")
    .execute();
}

const byUuid = async (uuid: string, year = 2026) =>
  db
    .selectFrom("holidays")
    .selectAll()
    .where("uuid", "=", uuid)
    .where("year", "=", year)
    .executeTakeFirstOrThrow();

const changesOf = async (id: string) =>
  (await readHistory(db, { record: "holiday", id, size: 100 })).changes;

/** Every Change, to every Holiday. */
const allChanges = () =>
  db.selectFrom("history").selectAll().orderBy("id").execute();

/** `country`'s Regions, by code. */
const regionsOf = (country: string) =>
  db
    .selectFrom("regions")
    .select(["code", "name"])
    .where("country", "=", country as never)
    .orderBy("code")
    .execute();

/** The Sync run with `id`. */
const runOf = (id: string) =>
  db.selectFrom("syncs").selectAll().where("id", "=", id).executeTakeFirst();

/**
 * The fake, with its 2026 Holidays put through `change`: one it returns
 * `undefined` for isn't listed.
 */
function sourceWith(
  change: (holiday: SourceHoliday) => SourceHoliday | undefined,
) {
  return fakeSource({
    holidays: {
      ...fakeHolidays,
      2026: fakeHolidays[2026].flatMap((holiday) => change(holiday) ?? []),
    },
  });
}

const system = { id: "system", name: "System", email: "" };

describe("Syncing a year for the first time", () => {
  it("adds every Holiday the source lists, each with one Change by System, and announces the run", async () => {
    const result = await syncYear();

    expect(
      (await holidaysOf("GB")).map(({ name, date, observed, regions }) => ({
        name,
        date,
        observed,
        regions,
      })),
    ).toEqual([
      {
        name: "New Year's Day",
        date: "2026-01-01",
        observed: null,
        regions: [],
      },
      {
        name: "Easter Monday",
        date: "2026-04-06",
        observed: null,
        regions: ["GB-ENG", "GB-NIR", "GB-WLS"],
      },
      {
        name: "Royal Wedding",
        date: "2026-06-12",
        observed: null,
        regions: [],
      },
      {
        name: "St Andrew's Day",
        date: "2026-11-30",
        observed: null,
        regions: ["GB-SCT"],
      },
      {
        name: "Christmas Day",
        date: "2026-12-25",
        observed: null,
        regions: [],
      },
      {
        name: "Boxing Day",
        date: "2026-12-26",
        observed: "2026-12-28",
        regions: [],
      },
    ]);

    const easter = await byUuid("gb-easter-monday");
    expect(easter).toMatchObject({
      corrected: false,
      removed: false,
      dropped: false,
      syncedName: "Easter Monday",
      syncedDate: "2026-04-06",
      syncedObserved: null,
      syncedRegions: ["GB-ENG", "GB-NIR", "GB-WLS"],
      syncedListed: true,
      createdBy: { id: "system", name: "System", email: "" },
    });
    // Regions by name.
    expect(await changesOf(easter.id)).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: { id: "system", name: "System", email: "" },
        before: null,
        after: {
          name: "Easter Monday",
          date: "2026-04-06",
          observed: null,
          regions: ["England", "Northern Ireland", "Wales"],
          removed: false,
          dropped: false,
          corrected: false,
        },
      }),
    ]);

    // GB's 6, the US's 4, France's 1 and Colombia's 18: never the UN's.
    const counts = { added: 29, updated: 0, dropped: 0, kept: 0 };
    expect(result).toMatchObject({ outcome: "finished", counts });
    expect(await announced()).toEqual([
      {
        source: "poc.holidays",
        detailType: "Sync finished",
        detail: {
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          by: alice,
          year: 2026,
          outcome: "finished",
          counts,
          countries: { done: 249, failed: 0, total: 249 },
        },
      },
    ]);
  });

  it("keeps both Washington's Birthdays apart, and an Observed date that's the date as none", async () => {
    await syncYear();

    expect(
      (await holidaysOf("US")).map(({ uuid, name, observed, regions }) => ({
        uuid,
        name,
        observed,
        regions,
      })),
    ).toEqual([
      {
        uuid: "us-new-year",
        name: "New Year's Day",
        observed: null,
        regions: [],
      },
      {
        uuid: "us-washingtons-birthday",
        name: "Washington's Birthday",
        observed: null,
        regions: [],
      },
      {
        uuid: "us-washingtons-birthday-va",
        name: "Washington's Birthday",
        observed: null,
        regions: ["US-VA"],
      },
      {
        uuid: "us-independence-day",
        name: "Independence Day",
        observed: "2026-07-03",
        regions: [],
      },
    ]);
  });

  it("keeps each Country's Regions and their names, never a grouping", async () => {
    await syncYear();

    expect(await regionsOf("GB")).toEqual([
      { code: "GB-ENG", name: "England" },
      { code: "GB-NIR", name: "Northern Ireland" },
      { code: "GB-SCT", name: "Scotland" },
      { code: "GB-WLS", name: "Wales" },
    ]);
  });
});

describe("Syncing a year again", () => {
  it("changes nothing when the source hasn't, and adds no Change", async () => {
    await syncYear();
    const before = await allChanges();

    const result = await syncYear();

    expect(result).toMatchObject({
      outcome: "finished",
      counts: { added: 0, updated: 0, dropped: 0, kept: 0 },
    });
    expect(await allChanges()).toEqual(before);
    expect(await announced()).toHaveLength(2);
  });

  it("updates a Holiday nobody has edited to follow the source, with one Change by System", async () => {
    await syncYear();
    const { id } = await byUuid("gb-boxing-day");

    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-boxing-day"
          ? { ...holiday, name: "St Stephen's Day", regions: ["GB-NIR"] }
          : holiday,
      ),
    );

    expect(result.counts).toEqual({
      added: 0,
      updated: 1,
      dropped: 0,
      kept: 0,
    });
    expect(await byUuid("gb-boxing-day")).toMatchObject({
      name: "St Stephen's Day",
      regions: ["GB-NIR"],
      syncedName: "St Stephen's Day",
      syncedRegions: ["GB-NIR"],
      version: 2,
      updatedBy: system,
    });
    const [change] = await changesOf(id);
    expect(change).toMatchObject({
      kind: "edited",
      version: 2,
      by: system,
      before: { name: "Boxing Day", regions: [] },
      after: { name: "St Stephen's Day", regions: ["Northern Ireland"] },
    });
    expect(await changesOf(id)).toHaveLength(2);
  });

  it("updates a Removed Holiday, but never lifts its Remove", async () => {
    await syncYear();
    await db
      .updateTable("holidays")
      .set({ removed: true })
      .where("uuid", "=", "gb-christmas-day")
      .execute();

    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-christmas-day"
          ? { ...holiday, observed: "2026-12-28" }
          : holiday,
      ),
    );

    expect(result.counts.updated).toBe(1);
    expect(await byUuid("gb-christmas-day")).toMatchObject({
      observed: "2026-12-28",
      removed: true,
    });
  });

  it("Drops a Holiday the source no longer lists, and brings it back when it lists it again", async () => {
    await syncYear();
    const { id } = await byUuid("gb-royal-wedding");

    const dropped = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-royal-wedding" ? undefined : holiday,
      ),
    );

    expect(dropped.counts).toEqual({
      added: 0,
      updated: 0,
      dropped: 1,
      kept: 0,
    });
    expect(await byUuid("gb-royal-wedding")).toMatchObject({
      dropped: true,
      syncedListed: false,
      // What the source last said stays.
      syncedName: "Royal Wedding",
    });
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      by: system,
      before: { dropped: false },
      after: { dropped: true },
    });

    // Still unlisted: it stays Dropped, with no Change.
    await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-royal-wedding" ? undefined : holiday,
      ),
    );
    expect(await changesOf(id)).toHaveLength(2);

    const back = await syncYear();

    expect(back.counts).toEqual({ added: 0, updated: 1, dropped: 0, kept: 0 });
    expect(await byUuid("gb-royal-wedding")).toMatchObject({
      dropped: false,
      syncedListed: true,
    });
    expect((await changesOf(id))[0]).toMatchObject({
      before: { dropped: true },
      after: { dropped: false },
    });
  });

  it("Drops a Country's Holidays when it's listed one year and not the next", async () => {
    await syncYear(2026);
    await syncYear(2027);

    // France's 2027 lists nothing, which touches none of its 2026.
    expect(await holidaysOf("FR", 2026)).toMatchObject([
      { name: "Bastille Day", dropped: false },
    ]);
    expect(await holidaysOf("FR", 2027)).toEqual([]);

    const result = await syncYear(
      2026,
      sourceWith((holiday) => (holiday.country === "FR" ? undefined : holiday)),
    );
    expect(result.counts.dropped).toBe(1);
    expect(await holidaysOf("FR", 2026)).toMatchObject([
      { name: "Bastille Day", dropped: true },
    ]);
  });

  it("never changes a Corrected Holiday, counting it kept, but refreshes what the source said", async () => {
    await syncYear();
    await db
      .updateTable("holidays")
      .set({ name: "Christmas", corrected: true })
      .where("uuid", "=", "gb-christmas-day")
      .execute();
    const { id } = await byUuid("gb-christmas-day");

    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-christmas-day"
          ? { ...holiday, observed: "2026-12-28" }
          : holiday,
      ),
    );

    expect(result.counts).toEqual({
      added: 0,
      updated: 0,
      dropped: 0,
      kept: 1,
    });
    expect(await byUuid("gb-christmas-day")).toMatchObject({
      name: "Christmas",
      observed: null,
      syncedName: "Christmas Day",
      syncedObserved: "2026-12-28",
      version: 1,
    });
    expect(await changesOf(id)).toHaveLength(1);
  });

  it("never Drops a Corrected Holiday, counting it kept, and notes the source no longer lists it", async () => {
    await syncYear();
    await db
      .updateTable("holidays")
      .set({ name: "Christmas", corrected: true })
      .where("uuid", "=", "gb-christmas-day")
      .execute();

    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-christmas-day" ? undefined : holiday,
      ),
    );

    expect(result.counts).toEqual({
      added: 0,
      updated: 0,
      dropped: 0,
      kept: 1,
    });
    expect(await byUuid("gb-christmas-day")).toMatchObject({
      dropped: false,
      syncedListed: false,
    });
  });

  it("doesn't count a Corrected Holiday kept when the source agrees with it", async () => {
    await syncYear();
    await db
      .updateTable("holidays")
      .set({ corrected: true })
      .where("uuid", "=", "gb-christmas-day")
      .execute();

    const result = await syncYear();

    expect(result.counts.kept).toBe(0);
  });

  it("never touches an Added Holiday, even one like the source's", async () => {
    const data = createHolidaysData(db, alice);
    const mine = await data.addHoliday("GB", 2026, {
      name: "Christmas Day",
      date: "2026-12-25",
      observed: null,
    });

    await syncYear();
    await syncYear(2026, fakeSource({ holidays: {} }));

    expect(await data.findHoliday(mine.id)).toEqual({ ...mine, synced: null });
    expect(await changesOf(mine.id)).toHaveLength(1);
  });
});

describe("Regions", () => {
  it.each([
    ["GB-EAW", ["GB-ENG", "GB-WLS"]],
    ["GB-GBN", ["GB-ENG", "GB-SCT", "GB-WLS"]],
    ["GB-UKM", ["GB-ENG", "GB-NIR", "GB-SCT", "GB-WLS"]],
  ])("expands the grouping %s into its Regions", async (grouping, regions) => {
    await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-new-year"
          ? { ...holiday, regions: [grouping] }
          : holiday,
      ),
    );

    expect((await byUuid("gb-new-year")).regions).toEqual(regions);
  });

  it("renames a Region the source renames, and never removes one", async () => {
    await syncYear();

    await syncYear(
      2026,
      fakeSource({
        countries: fakeCountries.map((listing) =>
          listing.country === "GB"
            ? {
                ...listing,
                regions: [
                  { code: "GB-ENG", name: "England" },
                  { code: "GB-NIR", name: "Northern Ireland" },
                  { code: "GB-SCT", name: "Alba" },
                  { code: "GB-WLS", name: "Cymru" },
                  { code: "GB-EAW", name: "England and Wales" },
                ],
              }
            : { ...listing, regions: [] },
        ),
        holidays: {
          2026: fakeHolidays[2026].filter(({ country }) => country === "GB"),
        },
      }),
    );

    expect(await regionsOf("GB")).toEqual([
      { code: "GB-ENG", name: "England" },
      { code: "GB-NIR", name: "Northern Ireland" },
      { code: "GB-SCT", name: "Alba" },
      { code: "GB-WLS", name: "Cymru" },
    ]);
    expect(await regionsOf("US")).toHaveLength(2);
  });

  it("fails a Country with a Holiday in an unknown Region, writing none of it, and carries on", async () => {
    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-st-andrews-day"
          ? { ...holiday, regions: ["GB-XYZ"] }
          : holiday,
      ),
    );

    expect(await holidaysOf("GB")).toEqual([]);
    expect(await regionsOf("GB")).toEqual([]);
    expect(await holidaysOf("US")).toHaveLength(4);
    expect(result).toMatchObject({
      outcome: "finished-with-failures",
      counts: { added: 23 },
      countries: { done: 249, failed: 1, total: 249 },
    });
    expect(await runOf(result.id)).toMatchObject({
      outcome: "finished-with-failures",
      reason: null,
      failures: [{ country: "GB", reason: "unknown-region", region: "GB-XYZ" }],
    });
  });
});

describe("one transaction per Country", () => {
  it("saves none of a Country whose Holidays can't be saved, failing only it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await syncYear(
      2026,
      sourceWith((holiday) =>
        // A date outside the year.
        holiday.uuid === "gb-boxing-day"
          ? { ...holiday, date: "2027-12-26" }
          : holiday,
      ),
    );

    expect(await holidaysOf("GB")).toEqual([]);
    expect(await allChanges()).toHaveLength(23);
    expect(await runOf(result.id)).toMatchObject({
      outcome: "finished-with-failures",
      countriesFailed: 1,
      failures: [{ country: "GB", reason: "save" }],
    });
    expect(error).toHaveBeenCalledWith(
      `Sync ${result.id} couldn't save GB`,
      expect.objectContaining({ constraint: "holidays_date_in_year" }),
    );
  });
});

describe("when the source errs", () => {
  it.each([
    ["a 400", 400],
    ["a 5xx", 503],
    ["a network error", "network"],
  ] as const)(
    "asks for each of a batch's Countries alone after %s, failing only those that still err",
    async (_, status) => {
      const source = fakeSource({ refuse: [{ status, countries: ["GB"] }] });

      const result = await syncYear(2026, source);

      const batch = source.calls.find((call) => call.includes("GB"))!;
      expect(batch.length).toBeGreaterThan(1);
      expect(source.calls).toEqual(
        expect.arrayContaining(batch.map((country) => [country])),
      );
      expect(await holidaysOf("GB")).toEqual([]);
      expect(await holidaysOf("FR")).toHaveLength(1);
      expect(result).toMatchObject({
        outcome: "finished-with-failures",
        countries: { done: 249, failed: 1, total: 249 },
      });
      expect((await runOf(result.id))?.failures).toEqual([
        { country: "GB", reason: "source" },
      ]);
    },
  );

  it("asks for at most 10 Countries at once, and only those the source lists", async () => {
    const source = fakeSource();

    await syncYear(2026, source);

    expect(source.calls.flat().sort()).toEqual(["CO", "FR", "GB", "US"]);
    expect(source.calls.every((call) => call.length <= 10)).toBe(true);
  });

  it("retries a 429 twice, after about 1 s and then 4 s", async () => {
    const waits: number[] = [];
    const result = await sync(db, {
      year: 2026,
      by: alice,
      source: fakeSource({ refuse: [{ status: 429, times: 2 }] }),
      sleep: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([1000, 4000]);
    expect(result).toMatchObject({ outcome: "finished" });
  });

  it("stops at a third 429, for the licence or quota", async () => {
    const source = fakeSource({ refuse: [{ status: 429, countries: ["US"] }] });

    const result = await syncYear(2026, source);

    // What was done before it stopped stays.
    expect(await holidaysOf("GB")).toHaveLength(6);
    expect(await holidaysOf("US")).toEqual([]);
    expect(result).toMatchObject({ outcome: "failed", reason: "licence" });
    expect(result.countries.done).toBeLessThan(249);
    expect(result.countries.done % 10).toBe(0);
    expect(await runOf(result.id)).toMatchObject({
      outcome: "failed",
      reason: "licence",
      countriesDone: result.countries.done,
    });
    expect(await announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          outcome: "failed",
          reason: "licence",
        }),
      }),
    ]);
  });

  it.each([
    [401, "key-refused"],
    [402, "licence"],
  ] as const)("stops at once at a %i", async (status, reason) => {
    const source = fakeSource({ refuse: [{ status }] });

    const result = await syncYear(2026, source);

    expect(source.calls).toHaveLength(1);
    expect(result).toMatchObject({
      outcome: "failed",
      reason,
      countries: { failed: 0, total: 249 },
    });
    // Only the Countries before the first the source lists are done.
    expect(result.countries.done).toBeLessThan(249);
    expect(await holidaysOf("FR")).toEqual([]);
  });

  it.each([
    [401, "key-refused"],
    [402, "licence"],
    [429, "licence"],
  ] as const)(
    "stops for HolidayAPI's own %i, as the licence error needs",
    async (status, reason) => {
      const fetch = async () =>
        Response.json({ status, requests: {}, error: "Refused." }, { status });
      const source = holidayApiSource({ key: "test-key", fetch });

      const result = await syncYear(2026, source);

      expect(await runOf(result.id)).toMatchObject({
        outcome: "failed",
        reason,
      });
    },
  );
});

describe("one Sync at a time", () => {
  it("refuses to start a Sync while another runs, of any year", async () => {
    const running = await startSync(db, { year: 2027, by: alice });

    expect(running).toBeDefined();
    expect(await startSync(db, { year: 2026, by: alice })).toBeUndefined();
    await expect(syncYear()).rejects.toThrow("A Sync is already running");
  });

  it("marks a run stuck past 15 minutes failed, as stopped responding, then starts", async () => {
    const stuck = await startSync(db, { year: 2027, by: alice });
    await sql`update syncs set started_at = now() - interval '16 minutes'`.execute(
      owner,
    );

    const result = await syncYear();

    expect(await runOf(stuck!)).toMatchObject({
      outcome: "failed",
      reason: "stopped-responding",
      finishedAt: expect.any(Date),
    });
    expect(result.outcome).toBe("finished");
  });

  it("records the run's progress, and lets the next start once it's finished", async () => {
    const id = await startSync(db, { year: 2026, by: alice });
    expect(await runOf(id!)).toMatchObject({
      year: 2026,
      startedBy: alice,
      outcome: null,
      countriesDone: 0,
      countriesTotal: 249,
    });

    await runSync(db, id!, {
      source: fakeSource(),
      sleep: async () => {},
    });

    expect(await runOf(id!)).toMatchObject({
      outcome: "finished",
      finishedAt: expect.any(Date),
      countriesDone: 249,
      added: 29,
    });
    expect(await startSync(db, { year: 2026, by: alice })).toBeDefined();
  });
});

describe("announcing each Country-year", () => {
  const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);

  /** The `Holidays changed` snapshots in the outbox, oldest first. */
  const snapshots = async () =>
    (await outbox()).filter(
      ({ detailType }) => detailType === "Holidays changed",
    );

  /** `country`'s snapshots in the outbox, oldest first. */
  const snapshotsOf = async (country: string) =>
    (await snapshots()).filter(
      ({ detail }) => (detail as { country: string }).country === country,
    );

  const versionOf = async (country: string, year = 2026) =>
    (
      await db
        .selectFrom("countryYears")
        .select("version")
        .where("country", "=", country as never)
        .where("year", "=", year)
        .executeTakeFirst()
    )?.version;

  /** GB's 2026 as the fake lists it, as a snapshot carries it. */
  const gb2026 = [
    { name: "New Year's Day", date: "2026-01-01", regions: [] },
    {
      name: "Easter Monday",
      date: "2026-04-06",
      regions: ["GB-ENG", "GB-NIR", "GB-WLS"],
    },
    { name: "Royal Wedding", date: "2026-06-12", regions: [] },
    { name: "St Andrew's Day", date: "2026-11-30", regions: ["GB-SCT"] },
    { name: "Christmas Day", date: "2026-12-25", regions: [] },
    {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
      regions: [],
    },
  ];

  it("announces every Country-year on its first merge, at version 1, even with no Holidays", async () => {
    await syncYear();

    expect(await snapshots()).toHaveLength(249);
    expect(await snapshotsOf("GB")).toEqual([
      {
        source: "poc.holidays",
        detailType: "Holidays changed",
        detail: {
          id: ulid,
          country: "GB",
          year: 2026,
          version: 1,
          holidays: gb2026,
        },
      },
    ]);
    // Andorra, which the source doesn't list.
    expect(await snapshotsOf("AD")).toEqual([
      expect.objectContaining({
        detail: {
          id: ulid,
          country: "AD",
          year: 2026,
          version: 1,
          holidays: [],
        },
      }),
    ]);
    expect(await versionOf("GB")).toBe(1);
    expect(await versionOf("AD")).toBe(1);
  });

  it("announces nothing for a repeat merge that changes nothing", async () => {
    await syncYear();

    await syncYear();

    expect(await snapshots()).toHaveLength(249);
    expect(await versionOf("GB")).toBe(1);
  });

  it("announces a Country-year whose merge changes it at its next version, and no other", async () => {
    await syncYear();

    await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-boxing-day"
          ? { ...holiday, name: "St Stephen's Day" }
          : holiday,
      ),
    );

    expect(await snapshots()).toHaveLength(250);
    expect((await snapshotsOf("GB"))[1]!.detail).toEqual({
      id: ulid,
      country: "GB",
      year: 2026,
      version: 2,
      holidays: gb2026.map((holiday) =>
        holiday.name === "Boxing Day"
          ? { ...holiday, name: "St Stephen's Day" }
          : holiday,
      ),
    });
    expect(await versionOf("GB")).toBe(2);
    expect(await versionOf("US")).toBe(1);
  });

  it("leaves Removed and Dropped Holidays out of the snapshot", async () => {
    await syncYear();
    await db
      .updateTable("holidays")
      .set({ removed: true })
      .where("uuid", "=", "gb-christmas-day")
      .execute();

    // The source no longer lists the Royal Wedding, so it's Dropped.
    await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-royal-wedding" ? undefined : holiday,
      ),
    );

    expect((await snapshotsOf("GB"))[1]!.detail).toMatchObject({
      version: 2,
      holidays: gb2026.filter(
        ({ name }) => name !== "Royal Wedding" && name !== "Christmas Day",
      ),
    });
  });

  it("announces nothing for a failed merge, and announces it on its first that succeeds", async () => {
    await syncYear(
      2026,
      sourceWith((holiday) =>
        holiday.uuid === "gb-st-andrews-day"
          ? { ...holiday, regions: ["GB-XYZ"] }
          : holiday,
      ),
    );

    expect(await snapshotsOf("GB")).toEqual([]);
    expect(await versionOf("GB")).toBeUndefined();
    expect(await snapshots()).toHaveLength(248);

    await syncYear();

    expect(await snapshotsOf("GB")).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({ version: 1, holidays: gb2026 }),
      }),
    ]);
  });

  it("maps Regions to @poc/ui's, leaving out a Holiday none of whose Regions map", async () => {
    const source = fakeSource({
      countries: [
        ...fakeCountries,
        {
          country: "SH",
          regions: [
            { code: "SH-HL", name: "Saint Helena" },
            { code: "SH-TA", name: "Tristan da Cunha" },
          ],
        },
        {
          country: "ZA",
          regions: [
            { code: "ZA-GT", name: "Gauteng" },
            { code: "ZA-WC", name: "Western Cape" },
          ],
        },
      ],
      holidays: {
        2026: [
          ...fakeHolidays[2026]!,
          inRegions("SH", "Ratting Day", "2026-06-01", ["SH-TA"]),
          inRegions("SH", "Both Islands Day", "2026-06-02", ["SH-HL", "SH-TA"]),
          inRegions("ZA", "Gauteng Day", "2026-06-03", ["ZA-GT"]),
        ],
      },
    });

    await syncYear(2026, source);

    // Holidays keeps them as Synced.
    expect(
      (await holidaysOf("SH")).map(({ name, regions }) => ({ name, regions })),
    ).toEqual([
      { name: "Ratting Day", regions: ["SH-TA"] },
      { name: "Both Islands Day", regions: ["SH-HL", "SH-TA"] },
    ]);
    expect((await snapshotsOf("SH"))[0]!.detail).toMatchObject({
      holidays: [
        { name: "Both Islands Day", date: "2026-06-02", regions: ["SH-HL"] },
      ],
    });
    expect((await snapshotsOf("ZA"))[0]!.detail).toMatchObject({
      holidays: [
        { name: "Gauteng Day", date: "2026-06-03", regions: ["ZA-GP"] },
      ],
    });
  });

  it("publishes the outbox once the run is done", async () => {
    const publisher = memoryPublisher<HolidaysOutboxEvent>();

    await sync(db, {
      year: 2026,
      by: alice,
      source: fakeSource(),
      publisher,
      sleep: async () => {},
    });

    expect(publisher.published).toHaveLength(250);
    expect(publisher.published).toContainEqual(
      expect.objectContaining({ detailType: "Sync finished" }),
    );
    expect(await outbox()).toEqual([]);
  });

  it("logs a publish that fails, still finishes, and leaves the Events in the outbox for the sweep", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await sync(db, {
      year: 2026,
      by: alice,
      source: fakeSource(),
      publisher: memoryPublisher<HolidaysOutboxEvent>({
        throws: new Error("the Bus is down"),
      }),
      sleep: async () => {},
    });

    expect(result.outcome).toBe("finished");
    expect(await runOf(result.id)).toMatchObject({ outcome: "finished" });
    expect(error).toHaveBeenCalled();
    expect(await outbox()).toHaveLength(250);
    error.mockRestore();
  });
});

/** A Holiday of `country` in `regions`, as the source lists one. */
function inRegions(
  country: string,
  name: string,
  date: string,
  regions: string[],
): SourceHoliday {
  const uuid = `${country}-${name}`.toLowerCase().replaceAll(" ", "-");
  return { uuid, country, name, date, regions };
}
