// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { CountryYearSnapshotEvent, SnapshotHoliday } from "@poc/events";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "./receive.server.ts";

// Time's Copy of Holidays, one row per Country-year, each replaced whole by
// Holidays' snapshot of it (ADR 0055), for a later Leave effort to work out
// working days.

const db = await testDb<DB>();

const newYear: SnapshotHoliday = {
  name: "New Year's Day",
  date: "2031-01-01",
  regions: [],
};
const stAndrew: SnapshotHoliday = {
  name: "St Andrew's Day",
  date: "2031-11-30",
  observed: "2031-12-01",
  regions: ["GB-SCT"],
};

let events = 0;
/** A hand-made Country-year snapshot, as Holidays publishes it. */
function snapshot(
  country: string,
  year: number,
  version: number,
  holidays: SnapshotHoliday[],
  detailType: CountryYearSnapshotEvent["detailType"] = "Holidays changed",
): CountryYearSnapshotEvent {
  events += 1;
  return {
    source: "poc.holidays",
    detailType,
    detail: {
      id: `01KH0000000000000000000H${String(events).padStart(2, "0")}`,
      country,
      year,
      version,
      holidays,
    },
  };
}

const held = (country: string, year: number) =>
  db
    .selectFrom("holidayCountryYears")
    .selectAll()
    .where("country", "=", country)
    .where("year", "=", year)
    .executeTakeFirst();

describe("receiving Holidays' snapshots into Time's Copy of Country-years", () => {
  it("holds a Country-year it hasn't seen, with every Holiday in the snapshot", async () => {
    await receive(db, snapshot("GB", 2031, 1, [newYear, stAndrew]));

    expect(await held("GB", 2031)).toEqual({
      country: "GB",
      year: 2031,
      version: 1,
      holidays: [newYear, stAndrew],
    });
  });

  it("replaces the Country-year whole with a higher version, and ignores an older one or a repeat", async () => {
    await receive(db, snapshot("IE", 2031, 1, [newYear]));
    await receive(db, snapshot("IE", 2031, 3, [stAndrew]));

    await receive(db, snapshot("IE", 2031, 2, [newYear, stAndrew]));
    await receive(db, snapshot("IE", 2031, 3, []));

    expect(await held("IE", 2031)).toMatchObject({
      version: 3,
      holidays: [stAndrew],
    });
  });

  it("holds a Country-year with no Holidays, and keeps the others: none is pruned", async () => {
    await receive(db, snapshot("FR", 2031, 1, [newYear]));
    await receive(db, snapshot("FR", 2032, 1, [newYear]));

    await receive(db, snapshot("FR", 2031, 2, []));

    expect(await held("FR", 2031)).toMatchObject({ version: 2, holidays: [] });
    expect(await held("FR", 2032)).toMatchObject({ version: 1 });
  });

  it("fills the Copy from Holidays announced", async () => {
    await receive(db, snapshot("DE", 2031, 4, [newYear], "Holidays announced"));

    expect(await held("DE", 2031)).toMatchObject({ version: 4 });
  });

  it("clears no cached list", async () => {
    const cache = listCache(db);
    const key = {
      email: "priyashah@recipher.co.uk",
      relation: "can_view",
      type: "worker",
    };
    const fetched = new Date("2026-12-09T09:00:00Z");
    await cache.put(key, { ids: ["x"], fetchedAt: fetched });

    await receive(db, snapshot("NL", 2031, 1, [newYear]));

    expect((await cache.get(key))?.fetchedAt).toEqual(fetched);
  });
});
