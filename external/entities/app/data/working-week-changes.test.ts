// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Working weeks and their Changes, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/**
 * Gives `country` a Working week removed, with an Added, an Edited and a
 * Removed Change by Alice, one after another, as Add, Set day and Remove
 * would, Remove's recorded as an Edited one setting `removed`: returning
 * its id.
 */
async function addThenRemove(country: "GB" | "FR") {
  const id = newId();
  await owner
    .insertInto("workingWeeks")
    .values({
      id,
      country,
      days: [1, 2, 3, 4, 5, 6],
      removed: true,
      version: 3,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  await addChange(owner, {
    record: "working-week",
    kind: "added",
    by: alice,
    before: null,
    after: { id, version: 1, country, days: [1, 2, 3, 4, 5], removed: false },
  });
  await addChange(owner, {
    record: "working-week",
    kind: "edited",
    by: alice,
    before: { days: [1, 2, 3, 4, 5] },
    after: { id, version: 2, days: [1, 2, 3, 4, 5, 6] },
  });
  await addChange(owner, {
    record: "working-week",
    kind: "edited",
    by: alice,
    before: { removed: false },
    after: { id, version: 3, removed: true },
  });
  return id;
}

/** Leaves only the seeded Working weeks and their Changes. */
afterEach(async () => {
  const added = await owner
    .deleteFrom("workingWeeks")
    .where("country", "in", ["GB", "FR"])
    .returning("id")
    .execute();
  if (added.length === 0) return;
  await owner
    .deleteFrom("history")
    .where(
      "recordId",
      "in",
      added.map(({ id }) => id),
    )
    .execute();
});

describe("listWorkingWeekChanges", () => {
  it("gives the seeded Countries' Added Changes, by System, each with its Country", async () => {
    const { changes, page, pages } = await data.listWorkingWeekChanges({
      size: 20,
    });

    expect({ page, pages }).toEqual({ page: 1, pages: 1 });
    expect(changes).toHaveLength(13);
    expect(changes.every(({ kind }) => kind === "added")).toBe(true);
    expect(changes.every(({ by }) => by.name === "System")).toBe(true);
    expect(changes.find(({ country }) => country === "IR")).toMatchObject({
      before: null,
      after: { country: "IR", days: [1, 2, 3, 4, 6, 7], removed: false },
    });
    expect(changes.map(({ country }) => country).sort()).toEqual([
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
  });

  it("gives every Working week's Changes newest first, a removed Country's included, its Remove as Removed", async () => {
    await addThenRemove("GB");

    const { changes } = await data.listWorkingWeekChanges({ size: 20 });

    expect(changes).toHaveLength(16);
    expect(
      changes
        .slice(0, 3)
        .map(({ country, kind, by }) => [country, kind, by.name]),
    ).toEqual([
      ["GB", "removed", "Alice"],
      ["GB", "edited", "Alice"],
      ["GB", "added", "Alice"],
    ]);
    expect(changes[1]).toMatchObject({
      before: { days: [1, 2, 3, 4, 5] },
      after: { days: [1, 2, 3, 4, 5, 6] },
    });
  });

  it("gives a page of them, a page past the end the last", async () => {
    await addThenRemove("GB");
    await addThenRemove("FR");

    const first = await data.listWorkingWeekChanges({ size: 4 });
    expect({ page: first.page, pages: first.pages }).toEqual({
      page: 1,
      pages: 5,
    });
    expect(first.changes.map(({ country }) => country)).toEqual([
      "FR",
      "FR",
      "FR",
      "GB",
    ]);

    const past = await data.listWorkingWeekChanges({ page: 9, size: 4 });
    expect(past.page).toBe(5);
    expect(past.changes).toHaveLength(3);
  });
});
