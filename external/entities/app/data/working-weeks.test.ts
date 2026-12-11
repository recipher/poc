// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Working weeks, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** The seeded Countries. */
const seeded = [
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
];

/** Adds `country`'s Working week as `days`, removed, by System. */
async function addRemoved(country: "GB" | "FR", days = [1, 2, 3]) {
  await owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days: days as never,
      removed: true,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
}

/** The seeded Working weeks' days, to put back after each case. */
const seededDays = await owner
  .selectFrom("workingWeeks")
  .select(["country", "days"])
  .execute();

/** Leaves only the seeded Working weeks, as seeded, with their Changes. */
afterEach(async () => {
  await owner
    .deleteFrom("history")
    .where("recordKind", "=", "working-week")
    .where((eb) =>
      eb.or([
        eb("kind", "!=", "added"),
        eb(
          "recordId",
          "in",
          eb
            .selectFrom("workingWeeks")
            .select("id")
            .where("country", "not in", seeded as never),
        ),
      ]),
    )
    .execute();
  await owner
    .deleteFrom("workingWeeks")
    .where("country", "not in", seeded as never)
    .execute();
  for (const { country, days } of seededDays) {
    await owner
      .updateTable("workingWeeks")
      .set({ days, removed: false, version: 1 })
      .where("country", "=", country)
      .execute();
  }
});

/**
 * Lists `country` as working `days`, by System, as an Administrator had
 * set it.
 */
async function list(country: "GB" | "FR", days: number[]) {
  await owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days: days as never,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
}

/** Waits until `count` of the database's sessions are waiting on a lock. */
async function waitingOnLocks(count: number) {
  await expect
    .poll(async () => {
      const { rows } = await sql<{ waiting: number }>`
        select count(distinct pid)::int as waiting from pg_locks
        where not granted and pid in (
          select pid from pg_stat_activity where datname = current_database()
        )`.execute(owner);
      return rows[0]!.waiting;
    })
    .toBe(count);
}

describe("listWorkingWeeks", () => {
  it("lists the seeded Countries by name, each with its working days", async () => {
    expect(await data.listWorkingWeeks()).toEqual([
      { country: "BH", days: [1, 2, 3, 4, 7] },
      { country: "BD", days: [1, 2, 3, 4, 7] },
      { country: "BN", days: [1, 2, 3, 4, 6] },
      { country: "EG", days: [1, 2, 3, 4, 7] },
      { country: "IR", days: [1, 2, 3, 4, 6, 7] },
      { country: "IL", days: [1, 2, 3, 4, 7] },
      { country: "JO", days: [1, 2, 3, 4, 7] },
      { country: "KW", days: [1, 2, 3, 4, 7] },
      { country: "NP", days: [1, 2, 3, 4, 5, 7] },
      { country: "OM", days: [1, 2, 3, 4, 7] },
      { country: "QA", days: [1, 2, 3, 4, 7] },
      { country: "SA", days: [1, 2, 3, 4, 7] },
      { country: "SY", days: [1, 2, 3, 4, 7] },
    ]);
  });

  it("leaves removed Countries out", async () => {
    await addRemoved("GB");

    expect(
      (await data.listWorkingWeeks()).map(({ country }) => country),
    ).not.toContain("GB");
  });
});

describe("workingWeekOf", () => {
  it("gives a listed Country's Working week", async () => {
    expect(await data.workingWeekOf("IR")).toEqual({
      country: "IR",
      days: [1, 2, 3, 4, 6, 7],
    });
  });

  it("gives Monday to Friday for a Country not listed", async () => {
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
  });

  it("gives Monday to Friday for a removed Country", async () => {
    await addRemoved("FR", [6, 7]);

    expect(await data.workingWeekOf("FR")).toEqual({
      country: "FR",
      days: [1, 2, 3, 4, 5],
    });
  });
});

/** The History of `country`'s Working week, newest first. */
async function changesOf(country: "GB" | "FR" | "SA") {
  const { id } = await owner
    .selectFrom("workingWeeks")
    .select("id")
    .where("country", "=", country)
    .executeTakeFirstOrThrow();
  const { changes } = await readHistory(db, { record: "working-week", id });
  return changes.map(({ kind, by, before, after, version }) => ({
    kind,
    by: by.name,
    before,
    after,
    version,
  }));
}

describe("addWorkingWeek", () => {
  it("lists a Country at Monday to Friday, with an Added Change by the User", async () => {
    expect(await data.addWorkingWeek("GB")).toEqual({
      ok: true,
      value: { country: "GB", days: [1, 2, 3, 4, 5] },
    });

    expect(await data.listWorkingWeeks()).toContainEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
    expect(await changesOf("GB")).toEqual([
      {
        kind: "added",
        by: "Alice",
        before: null,
        after: { country: "GB", days: [1, 2, 3, 4, 5], removed: false },
        version: 1,
      },
    ]);
  });

  it("refuses a Country already listed, adding no Change", async () => {
    expect(await data.addWorkingWeek("SA")).toEqual({
      ok: false,
      failure: "alreadyListed",
    });

    expect(await data.workingWeekOf("SA")).toEqual({
      country: "SA",
      days: [1, 2, 3, 4, 7],
    });
    expect(await changesOf("SA")).toHaveLength(1);
  });

  it("lets one of two Adds of a Country at once through, and refuses the other", async () => {
    const results = await Promise.all([
      data.addWorkingWeek("GB"),
      data.addWorkingWeek("GB"),
    ]);

    expect(results).toEqual(
      expect.arrayContaining([
        { ok: true, value: { country: "GB", days: [1, 2, 3, 4, 5] } },
        { ok: false, failure: "alreadyListed" },
      ]),
    );
    expect(await changesOf("GB")).toHaveLength(1);
  });

  it("brings a removed Country back at Monday to Friday, its History continuing", async () => {
    await data.addWorkingWeek("FR");
    await owner
      .updateTable("workingWeeks")
      .set({ days: [6, 7], removed: true, version: 2 })
      .where("country", "=", "FR")
      .execute();

    expect(await data.addWorkingWeek("FR")).toEqual({
      ok: true,
      value: { country: "FR", days: [1, 2, 3, 4, 5] },
    });

    expect(await data.listWorkingWeeks()).toContainEqual({
      country: "FR",
      days: [1, 2, 3, 4, 5],
    });
    const changes = await changesOf("FR");
    expect(changes).toHaveLength(2);
    expect(changes[0]).toEqual({
      kind: "added",
      by: "Alice",
      before: null,
      after: { country: "FR", days: [1, 2, 3, 4, 5], removed: false },
      version: 3,
    });
  });

  it("lets one of two Adds bringing a removed Country back through, and refuses the other", async () => {
    await addRemoved("GB");

    const results = await Promise.all([
      data.addWorkingWeek("GB"),
      data.addWorkingWeek("GB"),
    ]);

    expect(results).toEqual(
      expect.arrayContaining([
        { ok: true, value: { country: "GB", days: [1, 2, 3, 4, 5] } },
        { ok: false, failure: "alreadyListed" },
      ]),
    );
  });
});

describe("removeWorkingWeek", () => {
  it("takes a Country off the list, back to Monday to Friday, with a Removed Change by the User", async () => {
    await data.addWorkingWeek("GB");
    await owner
      .updateTable("workingWeeks")
      .set({ days: [1, 2, 3, 4, 7], version: 2 })
      .where("country", "=", "GB")
      .execute();

    expect(await data.removeWorkingWeek("GB")).toEqual({
      ok: true,
      value: { country: "GB", days: [1, 2, 3, 4, 5] },
    });

    expect(
      (await data.listWorkingWeeks()).map(({ country }) => country),
    ).not.toContain("GB");
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
    expect((await changesOf("GB"))[0]).toEqual({
      kind: "edited",
      by: "Alice",
      before: { days: [1, 2, 3, 4, 7], removed: false },
      after: { days: [1, 2, 3, 4, 5], removed: true },
      version: 3,
    });
  });

  it("records only `removed` for a Country at Monday to Friday", async () => {
    await data.addWorkingWeek("GB");

    await data.removeWorkingWeek("GB");

    expect((await changesOf("GB"))[0]).toEqual({
      kind: "edited",
      by: "Alice",
      before: { removed: false },
      after: { removed: true },
      version: 2,
    });
  });

  it("refuses a Country never listed", async () => {
    expect(await data.removeWorkingWeek("FR")).toEqual({
      ok: false,
      failure: "notListed",
    });
    expect(await data.workingWeekOf("FR")).toEqual({
      country: "FR",
      days: [1, 2, 3, 4, 5],
    });
  });

  it("refuses a removed Country, adding no Change", async () => {
    await data.addWorkingWeek("GB");
    await data.removeWorkingWeek("GB");

    expect(await data.removeWorkingWeek("GB")).toEqual({
      ok: false,
      failure: "notListed",
    });
    expect(await changesOf("GB")).toHaveLength(2);
  });

  it("lets Add bring a removed Country back at Monday to Friday, its History continuing", async () => {
    await data.addWorkingWeek("GB");
    await data.removeWorkingWeek("GB");

    await data.addWorkingWeek("GB");

    expect(await data.listWorkingWeeks()).toContainEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5],
    });
    expect(await changesOf("GB")).toEqual([
      expect.objectContaining({ kind: "added", version: 3 }),
      expect.objectContaining({ kind: "edited", version: 2 }),
      expect.objectContaining({ kind: "added", version: 1 }),
    ]);
  });
});

describe("setWorkingDay", () => {
  it("makes a day working, by the User, with an Edited Change of its days", async () => {
    await list("GB", [1, 2, 3, 4, 5]);

    const set = await data.setWorkingDay("GB", 6, true);

    expect(set).toEqual({
      ok: true,
      value: { country: "GB", days: [1, 2, 3, 4, 5, 6] },
    });
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5, 6],
    });
    const changes = await changesOf("GB");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "edited",
        version: 2,
        by: "Alice",
        before: { days: [1, 2, 3, 4, 5] },
        after: { days: [1, 2, 3, 4, 5, 6] },
      }),
    );
  });

  it("makes a seeded Country's day not working", async () => {
    expect(await data.setWorkingDay("SA", 7, false)).toEqual({
      ok: true,
      value: { country: "SA", days: [1, 2, 3, 4] },
    });

    expect((await changesOf("SA"))[0]).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: "Alice",
        before: { days: [1, 2, 3, 4, 7] },
        after: { days: [1, 2, 3, 4] },
      }),
    );
  });

  it("writes nothing for a day already as it says, either way", async () => {
    await list("GB", [1, 2, 3, 4, 5]);

    expect(await data.setWorkingDay("GB", 3, true)).toEqual({
      ok: true,
      value: { country: "GB", days: [1, 2, 3, 4, 5] },
    });
    expect(await data.setWorkingDay("GB", 6, false)).toEqual({
      ok: true,
      value: { country: "GB", days: [1, 2, 3, 4, 5] },
    });
    expect(await changesOf("GB")).toEqual([]);
  });

  it("refuses to untick a Country's last Working day", async () => {
    await list("GB", [3]);

    expect(await data.setWorkingDay("GB", 3, false)).toEqual({
      ok: false,
      failure: "noWorkingDays",
    });
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [3],
    });
    expect(await changesOf("GB")).toEqual([]);
  });

  it("refuses a Country not listed, a removed one included", async () => {
    await addRemoved("FR");

    expect(await data.setWorkingDay("GB", 6, true)).toEqual({
      ok: false,
      failure: "notListed",
    });
    expect(await data.setWorkingDay("FR", 6, true)).toEqual({
      ok: false,
      failure: "notListed",
    });
    expect(await changesOf("FR")).toEqual([]);
  });

  it("lands two days of one Country set at once", async () => {
    await list("GB", [1, 2, 3, 4, 5]);

    // The Working week's row held, so both sets are under way at once.
    let setting: Promise<unknown[]> | undefined;
    await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("workingWeeks")
        .select("id")
        .where("country", "=", "GB")
        .forUpdate()
        .execute();
      setting = Promise.all([
        data.setWorkingDay("GB", 6, true),
        data.setWorkingDay("GB", 1, false),
      ]);
      await waitingOnLocks(2);
    });

    expect(await setting).toEqual([
      expect.objectContaining({ ok: true }),
      expect.objectContaining({ ok: true }),
    ]);
    expect(await data.workingWeekOf("GB")).toEqual({
      country: "GB",
      days: [2, 3, 4, 5, 6],
    });
    expect(
      (await changesOf("GB")).map(({ version }) => version).sort(),
    ).toEqual([2, 3]);
  });
});
