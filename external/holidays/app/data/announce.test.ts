// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { outbox } from "../test/outbox.ts";
import { announceHolidays, type AnnouncedEvent } from "./announce.server.ts";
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

/** Leaves no Working weeks, which every database starts with, to announce. */
async function withoutWorkingWeeks() {
  await sql`truncate working_weeks`.execute(owner);
}

/** The Working weeks' Events of those `publisher` put on the Bus. */
const workingWeeksOf = (publisher: { published: AnnouncedEvent[] }) =>
  publisher.published.flatMap((event) =>
    event.detailType === "Working week announced" ? [event] : [],
  );

const versions = () =>
  db
    .selectFrom("countryYears")
    .selectAll()
    .orderBy("country")
    .orderBy("year")
    .execute();

describe("npm run announce", () => {
  it("publishes one Working week announced per Working week, seeded and removed ones included, whole and at its version, by System, and writes nothing", async () => {
    const removed = await data.removeWorkingWeek("NP");
    if (!removed.ok) throw new Error("Couldn't remove");
    const versionsOf = () =>
      db
        .selectFrom("workingWeeks")
        .select(["id", "version"])
        .orderBy("id")
        .execute();
    const before = { weeks: await versionsOf(), outbox: await outbox(db) };
    const publisher = memoryPublisher<AnnouncedEvent>();

    expect(await announceHolidays(db, publisher)).toEqual({
      countryYears: 0,
      workingWeeks: 13,
    });

    const announced = workingWeeksOf(publisher);
    expect(
      announced.map(({ detail }) => detail.workingWeek.country).sort(),
    ).toEqual([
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
    const weekOf = (country: string) =>
      announced.find(({ detail }) => detail.workingWeek.country === country);
    expect(weekOf("IR")).toEqual({
      source: "poc.holidays",
      detailType: "Working week announced",
      detail: {
        id: ulid,
        by: SYSTEM,
        workingWeek: {
          id: ulid,
          country: "IR",
          days: [1, 2, 3, 4, 6, 7],
          removed: false,
          version: 1,
          updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
          updatedBy: SYSTEM,
        },
      },
    });
    expect(weekOf("NP")!.detail.workingWeek).toMatchObject({
      days: [1, 2, 3, 4, 5],
      removed: true,
      version: 2,
      updatedBy: { name: "Alice" },
    });
    expect(await versionsOf()).toEqual(before.weeks);
    expect(await outbox(db)).toEqual(before.outbox);
  });

  it("gives each Event a new id when run again", async () => {
    const publisher = memoryPublisher<AnnouncedEvent>();

    await announceHolidays(db, publisher);
    await announceHolidays(db, publisher);

    const ids = publisher.published.map(({ detail }) => detail.id);
    expect(ids).toHaveLength(26);
    expect(new Set(ids).size).toBe(26);
  });

  it("goes on to the Working weeks past a refused Country-year, then throws", async () => {
    await owner
      .insertInto("countryYears")
      .values({ country: "GB", year: 2026, version: 1 })
      .execute();
    const publisher = memoryPublisher<AnnouncedEvent>({
      refuses: ({ detail }) => "year" in detail,
    });

    await expect(announceHolidays(db, publisher)).rejects.toBeInstanceOf(
      PublishError,
    );

    expect(workingWeeksOf(publisher)).toHaveLength(13);
  });

  it("publishes one Holidays announced per Country-year, at its version, and writes nothing", async () => {
    await withoutWorkingWeeks();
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
    const publisher = memoryPublisher<AnnouncedEvent>();

    const announced = await announceHolidays(db, publisher);

    expect(announced).toEqual({ countryYears: 2, workingWeeks: 0 });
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
    await withoutWorkingWeeks();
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
    const publisher = memoryPublisher<AnnouncedEvent>();

    expect(await announceHolidays(db, publisher)).toEqual({
      countryYears: 1,
      workingWeeks: 0,
    });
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
    await withoutWorkingWeeks();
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
    const publisher = memoryPublisher<AnnouncedEvent>({
      refuses: ({ detail }) => "year" in detail && detail.year === 2021,
    });

    const announcing = announceHolidays(db, publisher);

    await expect(announcing).rejects.toBeInstanceOf(PublishError);
    expect(publisher.batches.map((batch) => batch.length)).toEqual([10, 2]);
    expect(publisher.published).toHaveLength(11);
  });
});
