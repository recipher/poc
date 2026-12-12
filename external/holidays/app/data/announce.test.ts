// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { CountryYearSnapshotEvent } from "@poc/events";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { outbox } from "../test/outbox.ts";
import { announceCountryYears } from "./announce.server.ts";
import { createHolidaysData } from "./holidays.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const data = createHolidaysData(db, {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
});

const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);

beforeEach(async () => {
  await sql`truncate holidays, history, country_years, outbox`.execute(owner);
});

const versions = () =>
  db
    .selectFrom("countryYears")
    .selectAll()
    .orderBy("country")
    .orderBy("year")
    .execute();

describe("npm run announce", () => {
  it("publishes one Holidays announced per Country-year, at its version, and writes nothing", async () => {
    const christmas = await data.addHoliday("GB", 2026, {
      name: "Christmas Day",
      date: "2026-12-25",
      observed: null,
    });
    await data.addHoliday("GB", 2026, {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
    });
    const removed = await data.addHoliday("GB", 2026, {
      name: "Royal Wedding",
      date: "2026-06-12",
      observed: null,
    });
    await data.removeHoliday(removed.id);
    // A Country-year a Sync merged with no Holidays in it.
    await owner
      .insertInto("countryYears")
      .values({ country: "IE", year: 2027, version: 1 })
      .execute();
    const before = { versions: await versions(), outbox: await outbox(db) };
    const publisher = memoryPublisher<CountryYearSnapshotEvent>();

    const announced = await announceCountryYears(db, publisher);

    expect(announced).toBe(2);
    expect(publisher.published).toEqual([
      {
        source: "poc.holidays",
        detailType: "Holidays announced",
        detail: {
          id: ulid,
          country: "GB",
          year: 2026,
          version: 4,
          holidays: [
            { name: christmas.name, date: "2026-12-25", regions: [] },
            {
              name: "Boxing Day",
              date: "2026-12-26",
              observed: "2026-12-28",
              regions: [],
            },
          ],
        },
      },
      {
        source: "poc.holidays",
        detailType: "Holidays announced",
        detail: {
          id: ulid,
          country: "IE",
          year: 2027,
          version: 1,
          holidays: [],
        },
      },
    ]);
    expect(await versions()).toEqual(before.versions);
    expect(await outbox(db)).toEqual(before.outbox);
  });

  it("first gives a Country-year with Holidays and no version, as the deploy before wrote it, version 1, and announces it", async () => {
    // As the deploy before `country_years` wrote it, after its backfill.
    await owner
      .insertInto("holidays")
      .values({
        id: newId(),
        country: "FR",
        year: 2027,
        name: "Jour de l’An",
        date: "2027-01-01",
        observed: null,
        createdBy: { id: "system", name: "System", email: "" },
        updatedBy: { id: "system", name: "System", email: "" },
      })
      .execute();
    const publisher = memoryPublisher<CountryYearSnapshotEvent>();

    expect(await announceCountryYears(db, publisher)).toBe(1);
    expect(publisher.published).toEqual([
      {
        source: "poc.holidays",
        detailType: "Holidays announced",
        detail: {
          id: ulid,
          country: "FR",
          year: 2027,
          version: 1,
          holidays: [{ name: "Jour de l’An", date: "2027-01-01", regions: [] }],
        },
      },
    ]);
    // So its next write is version 2, which Entities applies over this.
    expect(await versions()).toEqual([
      { country: "FR", year: 2027, version: 1 },
    ]);
  });

  it("publishes 10 at a time, trying every batch, then names the refused ones", async () => {
    await owner
      .insertInto("countryYears")
      .values(
        Array.from({ length: 12 }, (_, index) => ({
          country: "GB" as const,
          year: 2020 + index,
          version: 1,
        })),
      )
      .execute();
    const publisher = memoryPublisher<CountryYearSnapshotEvent>({
      refuses: (event) => event.detail.year === 2021,
    });

    const announcing = announceCountryYears(db, publisher);

    await expect(announcing).rejects.toBeInstanceOf(PublishError);
    expect(publisher.batches.map((batch) => batch.length)).toEqual([10, 2]);
    expect(publisher.published).toHaveLength(11);
  });
});
