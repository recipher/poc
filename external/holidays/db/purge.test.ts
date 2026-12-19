// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createHolidaysData } from "../app/data/holidays.server.ts";
import { fakeHolidays, fakeSource } from "../app/sync/fake-source.ts";
import { startSync, sync } from "../app/sync/sync.server.ts";
import { outbox, snapshotsOf } from "../app/test/outbox.ts";
import { purge } from "./purge.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

// Most tests run a whole Sync: one transaction per Country, about 250 of
// them, around a second alone and several times that while other suites
// share the machine and its Postgres.
vi.setConfig({ testTimeout: 20_000 });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createHolidaysData(db, alice);

beforeEach(async () => {
  // Each test starts with no Holidays, Regions, runs or Country-years, and
  // an empty outbox. Only the owner may delete.
  await sql`truncate holidays, history, regions, syncs, country_years, outbox`.execute(
    owner,
  );
});

/** Syncs `year` as Alice on the fake, or on `source`. */
const syncYear = (year = 2026, source = fakeSource()) =>
  sync(db, {
    year,
    by: alice,
    source,
    sleep: async () => {},
  });

/** `country`'s 2026 Holidays, Removed and Dropped ones included, by name. */
const listed = async (country: "GB" | "US" | "FR") =>
  (await data.listHolidays(country, 2026, { removed: true })).map(
    ({ name }) => name,
  );

const synced = async (country: "GB" | "US" | "FR", name: string) => {
  const holiday = (
    await data.listHolidays(country, 2026, { removed: true })
  ).find((holiday) => holiday.name === name);
  if (!holiday) throw new Error(`No ${name} in ${country}`);
  return holiday;
};

describe("the purge", () => {
  it("deletes every Synced Holiday with its History, and keeps Added ones with theirs", async () => {
    await syncYear();
    const christmas = await synced("GB", "Christmas Day");
    const added = await data.addHoliday("GB", 2026, {
      name: "Company Day",
      date: "2026-09-01",
      observed: null,
    });

    // The fake's 29 Holidays in Great Britain, the United States, France
    // and Colombia, each with one Change by System, their 6 Regions, and the
    // run; and 2026 announced again for each of `@poc/ui`'s 249 Countries.
    expect(await purge(owner)).toEqual({
      holidays: 29,
      changes: 29,
      regions: 6,
      syncs: 1,
      announced: 249,
    });

    expect(await listed("GB")).toEqual(["Company Day"]);
    expect(await listed("US")).toEqual([]);
    expect(await data.findHoliday(christmas.id)).toBeUndefined();
    expect((await data.listChanges(christmas.id)).changes).toEqual([]);
    expect((await data.listChanges(added.id)).changes).toHaveLength(1);
  });

  it("deletes Corrected, Removed and Dropped ones too, with their Administrators' Changes", async () => {
    await syncYear();
    const christmas = await synced("GB", "Christmas Day");
    await data.editHoliday(christmas.id, {
      name: "Christmas",
      date: "2026-12-25",
      observed: null,
    });
    const boxing = await synced("GB", "Boxing Day");
    await data.removeHoliday(boxing.id);
    await data.restoreHoliday(boxing.id);
    await data.removeHoliday(boxing.id);
    // HolidayAPI no longer lists the Royal Wedding, so the next Sync Drops it.
    const wedding = await synced("GB", "Royal Wedding");
    await syncYear(
      2026,
      fakeSource({
        holidays: {
          ...fakeHolidays,
          2026: fakeHolidays[2026].filter(
            ({ name }) => name !== "Royal Wedding",
          ),
        },
      }),
    );
    const before = await Promise.all(
      [christmas, boxing, wedding].map(({ id }) => data.findHoliday(id)),
    );
    expect(
      before.map(
        (holiday) =>
          holiday && [holiday.corrected, holiday.removed, holiday.dropped],
      ),
    ).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, true],
    ]);

    await purge(owner);

    for (const { id } of [christmas, boxing, wedding]) {
      expect(await data.findHoliday(id)).toBeUndefined();
      expect((await data.listChanges(id)).changes).toEqual([]);
    }
    expect(await listed("GB")).toEqual([]);
  });

  it("deletes the Regions no Added Holiday uses, and keeps those one does", async () => {
    await syncYear();
    await data.addHoliday("GB", 2026, {
      name: "St Andrew's Day",
      date: "2026-11-30",
      observed: null,
      regions: ["GB-SCT"],
    });

    await purge(owner);

    expect(await data.listRegions("GB")).toEqual([
      { code: "GB-SCT", name: "Scotland" },
    ]);
    expect(await data.listRegions("US")).toEqual([]);
  });

  it("deletes every Sync run but the latest HolidayAPI stopped, so the licence error still shows", async () => {
    await syncYear(2026);
    await syncYear(2027, fakeSource({ refuse: [{ status: 402 }] }));
    await syncYear(2026, fakeSource({ refuse: [{ status: 401 }] }));
    const stopped = await data.licenceError();
    expect(stopped).toMatchObject({ year: 2026, reason: "key-refused" });

    await purge(owner);

    expect(await data.licenceError()).toEqual(stopped);
    const { synced } = await data.syncPage();
    expect(
      synced.map(({ year, latest }) => [year, latest.outcome, latest.reason]),
    ).toEqual([[2026, "failed", "key-refused"]]);
  });

  it("deletes every Sync run when HolidayAPI never stopped one", async () => {
    await syncYear(2026);
    await syncYear(2027);

    await purge(owner);

    expect((await data.syncPage()).synced).toEqual([]);
    expect(await data.licenceError()).toBeUndefined();
  });

  it("announces each Country-year again, at its next version, holding only its Added Holidays", async () => {
    await syncYear();
    await data.addHoliday("GB", 2026, {
      name: "Company Day",
      date: "2026-09-01",
      observed: null,
    });
    const before = (await snapshotsOf(db, "GB", 2026)).at(-1)!;
    await sql`truncate outbox`.execute(owner);

    await purge(owner);

    expect(await snapshotsOf(db, "GB", 2026)).toEqual([
      {
        id: expect.any(String),
        country: "GB",
        year: 2026,
        version: before.version + 1,
        holidays: [{ name: "Company Day", date: "2026-09-01", regions: [] }],
      },
    ]);
  });

  it("announces a Country-year left with no Added Holidays as empty", async () => {
    await syncYear();
    const before = (await snapshotsOf(db, "US", 2026)).at(-1)!;
    expect(before.holidays).toHaveLength(4);
    await sql`truncate outbox`.execute(owner);

    await purge(owner);

    expect(await snapshotsOf(db, "US", 2026)).toEqual([
      expect.objectContaining({ version: before.version + 1, holidays: [] }),
    ]);
  });

  it("announces every Country-year it holds, once each, Country-years it never had Holidays in included", async () => {
    await syncYear(2026);
    await syncYear(2027);
    await sql`truncate outbox`.execute(owner);

    await purge(owner);

    // A year's first Sync holds every one of `@poc/ui`'s 249 Countries.
    const snapshots = (await outbox(db)).map(
      ({ detail }) => detail as { country: string; year: number },
    );
    expect(snapshots).toHaveLength(2 * 249);
    expect(
      new Set(snapshots.map(({ country, year }) => `${country} ${year}`)).size,
    ).toBe(2 * 249);
  });

  it("runs only as the database's owner, never as holidays_app", async () => {
    await syncYear();
    await sql`truncate outbox`.execute(owner);

    await expect(purge(db)).rejects.toThrow(
      "Run the purge as the database's owner, not holidays_app.",
    );

    expect(await listed("FR")).toEqual(["Bastille Day"]);
    expect(await outbox(db)).toEqual([]);
  });

  it("refuses while a Sync runs, which would put HolidayAPI's Holidays back", async () => {
    await syncYear();
    await startSync(db, { year: 2027, by: alice });
    await sql`truncate outbox`.execute(owner);

    await expect(purge(owner)).rejects.toThrow(
      "A Sync is running: wait for it to stop, then purge.",
    );

    expect(await listed("FR")).toEqual(["Bastille Day"]);
    expect(await outbox(db)).toEqual([]);
  });

  it("deletes a run that stopped responding", async () => {
    const id = await startSync(db, { year: 2027, by: alice });
    await sql`update syncs set started_at = now() - interval '16 minutes' where id = ${id}`.execute(
      owner,
    );

    await purge(owner);

    expect(await data.syncPage()).toMatchObject({
      running: undefined,
      synced: [],
    });
  });
});
