// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Working weeks, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(
  db,
  alice,
  memoryPublisher<LegalEntityEvent>(),
);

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
