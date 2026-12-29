// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { Timesheet } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// How many Missing days each Worker an Approver manages has, as Team's list
// counts them (ADR 0076): over a window, worked out when read, never the
// User's own, and only for Workers whose Timesheet is Required, Archived
// Workers included, so it agrees with their Timesheet tab.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const named = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const inigo = named("Íñigo Fernández");
const kenji = named("Kenji Watanabe");
const sanne = named("Sanne Visser");
/** A Worker in Senegal, Required, whom the test Archives. */
const archived = seededWorkers.find((worker) => worker.country === "SN")!;

// Noon UTC on Saturday 20 June 2026: Monday 8 to Friday 19 June are gone.
const now = new Date("2026-06-20T12:00:00Z");

const data = createTimesheetData(db, alice, memoryPublisher());

beforeAll(async () => {
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const set = async (country: Country, timesheet: Timesheet) => {
    const added = await policies.addPolicy({
      country,
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error(`${country}'s Policy was refused`);
    const done = await policies.setTimesheet(added.value.id, timesheet);
    if (!done.ok) throw new Error(`${country}'s Timesheet was refused`);
  };
  // Required from Monday 8 June: two weeks of Working days gone by.
  await set("ES", { state: "required", from: "2026-06-08" });
  await set("JP", { state: "required", from: "2026-06-08" });
  await set("SN", { state: "required", from: "2026-06-08" });
  await set("NL", { state: "optional" });
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
  // Íñigo records Monday 15 June.
  const saved = await data.saveDay(
    {
      workerId: inigo.id,
      date: "2026-06-15",
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    now,
  );
  if (!saved.ok) throw new Error(saved.failure);
});

describe("Missing counts for Team's list", () => {
  it("count each Required Worker's Missing days since a day, leaving out those with none", async () => {
    expect(
      await data.missingCounts([inigo.id, kenji.id, sanne.id], {
        since: "2026-06-15",
        now,
      }),
    ).toEqual({ [inigo.id]: 4, [kenji.id]: 5 });
  });

  it("match the Worker's Missing days over the same window", async () => {
    const missing = await data.missingDays(inigo.id, now, "2026-06-01");
    expect(missing).toHaveLength(9);
    expect(
      await data.missingCounts([inigo.id], { since: "2026-06-01", now }),
    ).toEqual({ [inigo.id]: missing.length });
  });

  it("never count the User's own Worker", async () => {
    expect(
      await data.missingCounts([inigo.id, kenji.id], {
        own: kenji.id,
        since: "2026-06-15",
        now,
      }),
    ).toEqual({ [inigo.id]: 4 });
  });

  it("count every Worker for an Administrator, Archived Workers too, as their Timesheet tab does", async () => {
    const counts = await data.missingCounts("all", {
      since: "2026-06-15",
      now,
    });
    expect(counts).toMatchObject({
      [inigo.id]: 4,
      [kenji.id]: 5,
      [archived.id]: 5,
    });
    expect(counts).not.toHaveProperty(sanne.id);
  });

  it("are none among no Workers", async () => {
    expect(await data.missingCounts([], { since: "2026-06-15", now })).toEqual(
      {},
    );
  });
});
