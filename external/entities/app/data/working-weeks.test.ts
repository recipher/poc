// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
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

/** Leaves only the seeded Working weeks. */
afterEach(async () => {
  await owner
    .deleteFrom("workingWeeks")
    .where("country", "not in", seeded as never)
    .execute();
});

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
