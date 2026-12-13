import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import { applyCountryYear } from "./index.ts";

const db = await testDb<FixtureDatabase>();

const held = (country: string, year: number) =>
  db
    .selectFrom("holidayCountryYears")
    .selectAll()
    .where("country", "=", country)
    .where("year", "=", year)
    .executeTakeFirst();

const newYear = { name: "New Year's Day", date: "2027-01-01" };
const boxingDay = {
  name: "Boxing Day",
  date: "2027-12-26",
  observed: "2027-12-28",
  regions: ["GB-ENG"],
};

describe("applying a Country-year snapshot", () => {
  it("adds a Country-year the Copy hasn't seen", async () => {
    const changed = await applyCountryYear(db, "holidayCountryYears", {
      country: "GB",
      year: 2027,
      version: 1,
      holidays: [{ ...newYear, regions: [] }],
    });

    expect(changed).toBe(true);
    expect(await held("GB", 2027)).toEqual({
      country: "GB",
      year: 2027,
      version: 1,
      holidays: [{ ...newYear, regions: [] }],
    });
  });

  it("replaces a Country-year whole with a newer version", async () => {
    await applyCountryYear(db, "holidayCountryYears", {
      country: "FR",
      year: 2027,
      version: 1,
      holidays: [{ ...newYear, regions: [] }],
    });

    const changed = await applyCountryYear(db, "holidayCountryYears", {
      country: "FR",
      year: 2027,
      version: 2,
      holidays: [boxingDay],
    });

    expect(changed).toBe(true);
    expect(await held("FR", 2027)).toEqual({
      country: "FR",
      year: 2027,
      version: 2,
      holidays: [boxingDay],
    });
  });

  it("ignores an older version, and says it changed nothing", async () => {
    await applyCountryYear(db, "holidayCountryYears", {
      country: "DE",
      year: 2027,
      version: 3,
      holidays: [boxingDay],
    });

    const changed = await applyCountryYear(db, "holidayCountryYears", {
      country: "DE",
      year: 2027,
      version: 2,
      holidays: [],
    });

    expect(changed).toBe(false);
    expect(await held("DE", 2027)).toEqual({
      country: "DE",
      year: 2027,
      version: 3,
      holidays: [boxingDay],
    });
  });

  it("changes nothing on a repeat", async () => {
    const snapshot = {
      country: "ES",
      year: 2027,
      version: 2,
      holidays: [boxingDay],
    };
    await applyCountryYear(db, "holidayCountryYears", snapshot);

    const changed = await applyCountryYear(db, "holidayCountryYears", {
      ...snapshot,
      holidays: [],
    });

    expect(changed).toBe(false);
    expect(await held("ES", 2027)).toEqual(snapshot);
  });

  it("holds a Country-year with no Holidays", async () => {
    await applyCountryYear(db, "holidayCountryYears", {
      country: "IE",
      year: 2027,
      version: 1,
      holidays: [boxingDay],
    });

    await applyCountryYear(db, "holidayCountryYears", {
      country: "IE",
      year: 2027,
      version: 2,
      holidays: [],
    });

    expect(await held("IE", 2027)).toEqual({
      country: "IE",
      year: 2027,
      version: 2,
      holidays: [],
    });
  });

  it("never prunes another Country-year", async () => {
    await applyCountryYear(db, "holidayCountryYears", {
      country: "NL",
      year: 2026,
      version: 4,
      holidays: [boxingDay],
    });

    await applyCountryYear(db, "holidayCountryYears", {
      country: "NL",
      year: 2027,
      version: 1,
      holidays: [],
    });

    expect(await held("NL", 2026)).toEqual({
      country: "NL",
      year: 2026,
      version: 4,
      holidays: [boxingDay],
    });
  });

  it("replaces a seeded version 0 with any real snapshot", async () => {
    await applyCountryYear(db, "holidayCountryYears", {
      country: "PT",
      year: 2027,
      version: 0,
      holidays: [boxingDay],
    });

    const changed = await applyCountryYear(db, "holidayCountryYears", {
      country: "PT",
      year: 2027,
      version: 1,
      holidays: [],
    });

    expect(changed).toBe(true);
    expect((await held("PT", 2027))?.version).toBe(1);
  });
});
