// @vitest-environment node
import { readdir } from "node:fs/promises";
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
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

describe("the seeded Working weeks", () => {
  const workingWeeks = () =>
    owner.selectFrom("workingWeeks").selectAll().orderBy("country").execute();

  it("are the 13 Countries timeanddate.com lists with other weeks, by System, at version 1", async () => {
    const rows = await workingWeeks();

    expect(rows.map(({ country, days }) => [country, days])).toEqual([
      ["BD", [1, 2, 3, 4, 7]],
      ["BH", [1, 2, 3, 4, 7]],
      ["BN", [1, 2, 3, 4, 6]],
      ["EG", [1, 2, 3, 4, 7]],
      ["IL", [1, 2, 3, 4, 7]],
      ["IR", [1, 2, 3, 4, 6, 7]],
      ["JO", [1, 2, 3, 4, 7]],
      ["KW", [1, 2, 3, 4, 7]],
      ["NP", [1, 2, 3, 4, 5, 7]],
      ["OM", [1, 2, 3, 4, 7]],
      ["QA", [1, 2, 3, 4, 7]],
      ["SA", [1, 2, 3, 4, 7]],
      ["SY", [1, 2, 3, 4, 7]],
    ]);
    for (const row of rows) {
      expect(row).toEqual(
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          removed: false,
          version: 1,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      );
    }
  });

  it("each have one Added Change by System, record kind working-week", async () => {
    for (const { id, country, days } of await workingWeeks()) {
      const { changes } = await readHistory(owner, {
        record: "working-week",
        id,
      });
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "added",
          version: 1,
          by: SYSTEM,
          before: null,
          after: { country, days, removed: false },
        }),
      ]);
    }
  });

  it("announce nothing themselves, as `npm run announce` does", async () => {
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });
});

/** Inserts `country`'s Working week, Monday to Friday unless `days` says. */
const insertWorkingWeek = (
  country: string,
  days: (number | null)[] = [1, 2, 3, 4, 5],
) =>
  owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    } as never)
    .execute();

describe("working_weeks", () => {
  it("hold one row per Country, removed ones included", async () => {
    await insertWorkingWeek("GB");
    await owner
      .updateTable("workingWeeks")
      .set({ removed: true })
      .where("country", "=", "GB")
      .execute();

    await expect(insertWorkingWeek("GB", [1, 2, 3, 4])).rejects.toThrow(
      /working_weeks_country_key/,
    );
  });

  it("need at least one working day", async () => {
    await expect(insertWorkingWeek("FR", [])).rejects.toThrow(
      /working_weeks_days_check/,
    );
  });

  it.each([[[0, 1]], [[1, 8]], [[1, null]]])(
    "take only ISO weekdays, 1 to 7, not %j",
    async (days) => {
      await expect(insertWorkingWeek("FR", days)).rejects.toThrow(
        /working_weeks_days_check/,
      );
    },
  );

  it("take any of the seven days", async () => {
    await expect(
      insertWorkingWeek("FR", [1, 2, 3, 4, 5, 6, 7]),
    ).resolves.toBeDefined();
  });
});
