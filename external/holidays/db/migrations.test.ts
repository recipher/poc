// @vitest-environment node
import { readdir } from "node:fs/promises";
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("the Country-years backfill", () => {
  const backfill = migrations["2026121101_backfill_country_years"]!;

  beforeEach(async () => {
    await sql`truncate holidays, country_years`.execute(owner);
  });

  /** Adds a Holiday, as a server a deploy behind can: with no Country-year. */
  async function addHoliday(
    country: "GB" | "FR",
    date: string,
    markers: { removed?: boolean; dropped?: boolean } = {},
  ) {
    await owner
      .insertInto("holidays")
      .values({
        id: newId(),
        country,
        year: Number(date.slice(0, 4)),
        name: "A Holiday",
        date,
        ...markers,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
  }

  const countryYears = () =>
    owner
      .selectFrom("countryYears")
      .selectAll()
      .orderBy("country")
      .orderBy("year")
      .execute();

  it("gives each Country-year that has Holidays, whatever their markers, version 1, once", async () => {
    await addHoliday("GB", "2026-01-01");
    await addHoliday("GB", "2026-12-25");
    await addHoliday("GB", "2027-01-01", { removed: true });
    await addHoliday("FR", "2026-07-14", { dropped: true });

    await backfill.up(owner);

    expect(await countryYears()).toEqual([
      { country: "FR", year: 2026, version: 1 },
      { country: "GB", year: 2026, version: 1 },
      { country: "GB", year: 2027, version: 1 },
    ]);
  });

  it("leaves a Country-year that already has a version alone", async () => {
    await addHoliday("GB", "2026-01-01");
    await owner
      .insertInto("countryYears")
      .values({ country: "GB", year: 2026, version: 3 })
      .execute();

    await backfill.up(owner);

    expect(await countryYears()).toEqual([
      { country: "GB", year: 2026, version: 3 },
    ]);
  });
});
