// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createHolidaysData } from "../app/data/holidays.server.ts";
import { fakeSource } from "../app/sync/fake-source.ts";
import { sync } from "../app/sync/sync.server.ts";
import { exportCountryYears } from "./export-country-years.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

// Each test runs a whole Sync, as the purge's do.
vi.setConfig({ testTimeout: 20_000 });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createHolidaysData(db, alice);

beforeEach(async () => {
  await sql`truncate holidays, history, regions, syncs, country_years, outbox`.execute(
    owner,
  );
  await sync(db, {
    year: 2026,
    by: alice,
    source: fakeSource(),
    sleep: async () => {},
  });
});

describe("exporting Country-years for the seeds", () => {
  it("gives each Country's year with the Holidays that count, and no id or version", async () => {
    const christmas = (await data.listHolidays("GB", 2026)).find(
      ({ name }) => name === "Christmas Day",
    )!;
    await data.removeHoliday(christmas.id);

    const exported = await exportCountryYears(db, {
      countries: ["GB", "US"],
      from: 2026,
      to: 2026,
    });

    expect(exported.map(({ country, year }) => [country, year])).toEqual([
      ["GB", 2026],
      ["US", 2026],
    ]);
    expect(Object.keys(exported[0]!).sort()).toEqual([
      "country",
      "holidays",
      "year",
    ]);
    const names = exported[0]!.holidays.map(({ name }) => name);
    expect(names).toContain("Boxing Day");
    expect(names).not.toContain("Christmas Day");
    expect(exported[1]!.holidays).toContainEqual({
      name: "Independence Day",
      date: "2026-07-04",
      observed: "2026-07-03",
      regions: [],
    });
  });

  it("refuses a year not Synced for every Country, and names each one missing", async () => {
    await data.addHoliday("GB", 2027, {
      name: "Company Day",
      date: "2027-09-01",
      observed: null,
    });

    await expect(
      exportCountryYears(db, { countries: ["GB", "US"], from: 2026, to: 2027 }),
    ).rejects.toThrow("Not Synced: GB 2027, US 2027.");
  });

  it("refuses a year whose Synced Holidays are all Dropped", async () => {
    await sync(db, {
      year: 2026,
      by: alice,
      source: fakeSource({ holidays: {} }),
      sleep: async () => {},
    });

    await expect(
      exportCountryYears(db, { countries: ["GB"], from: 2026, to: 2026 }),
    ).rejects.toThrow("Not Synced: GB 2026.");
  });
});
