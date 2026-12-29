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

// An Account's Timesheet export rows as the data reads them: each of its
// Workers the User manages with at least one row in the range, whatever
// their Timesheet is now, Archived Workers and leavers included, one after
// another by name. Brightside Homes' Kenji Watanabe (Japan, Required from
// 1 June, left on 5 June and Archived), Luka Kovačević (Croatia, Optional
// when he recorded 2 June, Off since) and Esther Maetala (nothing).

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const kenji = worker("Kenji Watanabe");
const luka = worker("Luka Kovačević");
const esther = worker("Esther Maetala");
const sanne = worker("Sanne Visser");
const brightside = kenji.accountId!;
const policies = createPoliciesData(db, alice, memoryPublisher());

// 10:00 UTC on Monday 15 June 2026.
const now = new Date("2026-06-15T10:00:00Z");

async function setTimesheet(country: Country, timesheet: Timesheet) {
  const existing = await policies.policyAt({
    country,
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country, region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error(`${country} was refused`);
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

async function record(of: (typeof seededWorkers)[number], date: string) {
  const user = { id: `auth0|${of.email}`, name: of.name, email: of.email };
  const saved = await createTimesheetData(db, user, memoryPublisher()).saveDay(
    {
      workerId: of.id,
      date,
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    now,
  );
  if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
}

beforeAll(async () => {
  await setTimesheet("JP", { state: "required", from: "2026-06-01" });
  await setTimesheet("HR", { state: "optional" });
  await setTimesheet("NL", { state: "optional" });
  await record(kenji, "2026-06-01");
  await record(luka, "2026-06-02");
  await record(sanne, "2026-06-02");
  await setTimesheet("HR", { state: "off" });
  await owner
    .updateTable("workerCopies")
    .set({ leavingDate: "2026-06-05", archived: true })
    .where("id", "=", kenji.id)
    .execute();
});

const exportOf = (managed: "all" | string[], accountId = brightside) =>
  createTimesheetData(db, tom, memoryPublisher()).accountExportRows(
    { accountId, managed, from: "2026-05-25", to: "2026-06-12" },
    now,
  );

describe("an Account's export rows", () => {
  it("are each of its Workers' with any rows, by name, whatever their Timesheet now", async () => {
    const exported = await exportOf("all");
    expect(exported?.name).toBe("Brightside Homes");
    expect(
      exported?.rows.map(({ workerName, date, status }) => [
        workerName,
        date,
        status,
      ]),
    ).toEqual([
      // Archived, and a leaver: up to his Leaving date.
      ["Kenji Watanabe", "2026-06-01", "Recorded"],
      ["Kenji Watanabe", "2026-06-02", "Missing"],
      ["Kenji Watanabe", "2026-06-03", "Missing"],
      ["Kenji Watanabe", "2026-06-04", "Missing"],
      ["Kenji Watanabe", "2026-06-05", "Missing"],
      // Off now, but he recorded a day.
      ["Luka Kovačević", "2026-06-02", "Recorded"],
    ]);
    // Esther has none, and Sanne is another Account's.
    expect(exported?.rows.map(({ workerName }) => workerName)).not.toContain(
      esther.name,
    );
  });

  it("are only the Workers the User manages", async () => {
    const exported = await exportOf([luka.id, esther.id, sanne.id]);
    expect(exported?.rows.map(({ workerName }) => workerName)).toEqual([
      "Luka Kovačević",
    ]);
    // Of Brightside's, he and Esther are the User's.
    expect(exported?.workers).toBe(2);
    expect((await exportOf([sanne.id]))?.workers).toBe(0);
  });

  it("are none for an Account Time doesn't hold", async () => {
    expect(await exportOf("all", "01JZ0000000000000000000000")).toBeUndefined();
    expect(await exportOf("all", "not an id")).toBeUndefined();
  });
});
