// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { HolidaysOutboxEvent } from "./country-years.server.ts";
import { listedWeek } from "../test/working-weeks.ts";
import { createHolidaysData } from "./holidays.server.ts";

// The cases add, change, remove and revive Working weeks, so announcing
// them gets its own database. Each case uses a Country of its own.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

let publisher = memoryPublisher<HolidaysOutboxEvent>();
let data = createHolidaysData(db, alice, { publisher });

beforeEach(() => {
  publisher = memoryPublisher<HolidaysOutboxEvent>();
  data = createHolidaysData(db, alice, { publisher });
});

/** What's left in the outbox. */
async function outbox() {
  return db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();
}

/** The id of `country`'s Working week. */
async function idOf(country: string) {
  const { id } = await db
    .selectFrom("workingWeeks")
    .select("id")
    .where("country", "=", country as never)
    .executeTakeFirstOrThrow();
  return id;
}

/** Throws unless `result` is ok. */
function ok(result: { ok: boolean }) {
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

describe("announcing Working weeks", () => {
  it("announces an added Working week at version 1, Monday to Friday", async () => {
    ok(await data.addWorkingWeek("GB"));

    expect(publisher.published).toEqual([
      {
        source: "poc.holidays",
        detailType: "Working week added",
        detail: {
          id: ulid,
          by: alice,
          workingWeek: {
            id: await idOf("GB"),
            country: "GB",
            days: [1, 2, 3, 4, 5],
            removed: false,
            version: 1,
            updatedAt: iso,
            updatedBy: alice,
          },
        },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces a day set as changed, with the days before", async () => {
    ok(await data.addWorkingWeek("FR"));

    ok(await data.setWorkingDay("FR", 6, true));

    expect(publisher.published.at(-1)).toEqual({
      source: "poc.holidays",
      detailType: "Working week changed",
      detail: {
        id: ulid,
        by: alice,
        workingWeek: {
          id: await idOf("FR"),
          country: "FR",
          days: [1, 2, 3, 4, 5, 6],
          removed: false,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { days: [1, 2, 3, 4, 5] },
      },
    });
  });

  it("announces a removal as changed with removed true, its days back to Monday to Friday", async () => {
    ok(await data.addWorkingWeek("DE"));
    ok(await data.setWorkingDay("DE", 5, false));

    ok(await data.removeWorkingWeek("DE"));

    expect(publisher.published.at(-1)).toEqual({
      source: "poc.holidays",
      detailType: "Working week changed",
      detail: {
        id: ulid,
        by: alice,
        workingWeek: {
          id: await idOf("DE"),
          country: "DE",
          days: [1, 2, 3, 4, 5],
          removed: true,
          version: 3,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { days: [1, 2, 3, 4], removed: false },
      },
    });
  });

  it("announces a seeded Working week's removal by an Administrator", async () => {
    ok(await data.removeWorkingWeek("SA"));

    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Working week changed",
        detail: expect.objectContaining({
          workingWeek: expect.objectContaining({
            country: "SA",
            days: [1, 2, 3, 4, 5],
            removed: true,
            version: 2,
          }),
          before: { days: [1, 2, 3, 4, 7], removed: false },
        }),
      }),
    ]);
  });

  it("announces a removed Working week added back as added, the same record a version on", async () => {
    ok(await data.addWorkingWeek("ES"));
    ok(await data.removeWorkingWeek("ES"));

    ok(await data.addWorkingWeek("ES"));

    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Working week added",
      "Working week changed",
      "Working week added",
    ]);
    expect(publisher.published.at(-1)!.detail).toEqual({
      id: ulid,
      by: alice,
      workingWeek: {
        id: await idOf("ES"),
        country: "ES",
        days: [1, 2, 3, 4, 5],
        removed: false,
        version: 3,
        updatedAt: iso,
        updatedBy: alice,
      },
    });
  });

  it("announces nothing for a write that's refused or changes nothing", async () => {
    ok(await data.addWorkingWeek("IT"));
    ok(await data.setWorkingDay("IT", 2, false));
    ok(await data.setWorkingDay("IT", 3, false));
    ok(await data.setWorkingDay("IT", 4, false));
    ok(await data.setWorkingDay("IT", 5, false));
    const announced = publisher.published.length;

    expect((await data.addWorkingWeek("IT")).ok).toBe(false);
    expect((await data.setWorkingDay("IT", 1, false)).ok).toBe(false);
    ok(await data.setWorkingDay("IT", 1, true));
    expect((await data.removeWorkingWeek("PT")).ok).toBe(false);
    expect((await data.setWorkingDay("PT", 6, true)).ok).toBe(false);

    expect(publisher.published).toHaveLength(announced);
    expect(await outbox()).toEqual([]);
  });

  it("leaves an Event the Bus refuses in the outbox, the write still made", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = memoryPublisher<HolidaysOutboxEvent>({
      refuses: () => true,
    });
    const refused = createHolidaysData(db, alice, {
      publisher: refusing,
    });

    expect((await refused.addWorkingWeek("NL")).ok).toBe(true);

    expect(await listedWeek(refused, "NL")).toEqual({
      country: "NL",
      days: [1, 2, 3, 4, 5],
    });
    expect(await outbox()).toEqual([
      {
        source: "poc.holidays",
        detailType: "Working week added",
        detail: expect.objectContaining({
          workingWeek: expect.objectContaining({ country: "NL", version: 1 }),
        }),
      },
    ]);
    await db.deleteFrom("outbox").execute();
    expect(error).toHaveBeenCalledWith(
      "Couldn't publish the outbox after a write; the sweep will.",
      expect.objectContaining({ name: "PublishError" }),
    );
  });
});
