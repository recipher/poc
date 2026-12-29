// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// A Worker's Timesheet export rows as the data reads them: their record as
// it stands, Missing days by the one rule, and nothing outside their
// employment, an Archived leaver's included.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const kenji = seededWorkers.find(({ name }) => name === "Kenji Watanabe")!;
const kenjiUser = {
  id: `auth0|${kenji.email}`,
  name: kenji.name,
  email: kenji.email,
};

// 10:00 UTC on Monday 15 June 2026.
const now = new Date("2026-06-15T10:00:00Z");

beforeAll(async () => {
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const added = await policies.addPolicy({
    country: "JP",
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error("Japan's Policy was refused");
  const set = await policies.setTimesheet(added.value.id, {
    state: "required",
    from: "2026-06-01",
  });
  if (!set.ok) throw new Error("Japan's Timesheet was refused");

  const asKenji = createTimesheetData(db, kenjiUser, memoryPublisher());
  const save = async (
    date: string,
    fields: {
      stretches?: { start: string; end: string }[];
      notWorked?: boolean;
    },
    at: Date,
    version = 0,
    reason?: string,
  ) => {
    const saved = await asKenji.saveDay(
      {
        workerId: kenji.id,
        date,
        stretches: fields.stretches ?? [],
        notWorked: fields.notWorked ?? false,
        version,
        ...(reason ? { reason } : {}),
      },
      at,
    );
    if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
  };
  // Sunday, not one of his Working days, worked all the same.
  await save(
    "2026-05-31",
    { stretches: [{ start: "10:00", end: "12:00" }] },
    now,
  );
  await save(
    "2026-06-01",
    {
      stretches: [
        { start: "09:00", end: "13:00" },
        { start: "13:45", end: "17:30" },
      ],
    },
    now,
  );
  await save("2026-06-02", { notWorked: true }, now);
  await save(
    "2026-06-03",
    { stretches: [{ start: "22:00", end: "06:00" }] },
    new Date("2026-06-03T18:00:00Z"),
  );
  await save(
    "2026-06-03",
    { stretches: [{ start: "21:00", end: "05:00" }] },
    now,
    1,
    "Started an hour early",
  );
  // He left on Friday 5 June, and is Archived.
  await owner
    .updateTable("workerCopies")
    .set({ leavingDate: "2026-06-05", archived: true })
    .where("id", "=", kenji.id)
    .execute();
});

describe("a Worker's export rows", () => {
  it("are their Stretches, days Not worked and Missing days, within their employment", async () => {
    const data = createTimesheetData(db, tom, memoryPublisher());
    const rows = await data.exportRows(
      { workerId: kenji.id, from: "2026-05-25", to: "2026-06-12" },
      now,
    );
    expect(
      rows.map(({ date, start, end, status, changed }) => ({
        date,
        start,
        end,
        status,
        changed,
      })),
    ).toEqual([
      {
        date: "2026-05-31",
        start: "10:00",
        end: "12:00",
        status: "Recorded",
        changed: false,
      },
      {
        date: "2026-06-01",
        start: "09:00",
        end: "13:00",
        status: "Recorded",
        changed: false,
      },
      {
        date: "2026-06-01",
        start: "13:45",
        end: "17:30",
        status: "Recorded",
        changed: false,
      },
      {
        date: "2026-06-02",
        start: null,
        end: null,
        status: "Not worked",
        changed: false,
      },
      {
        date: "2026-06-03",
        start: "21:00",
        end: "05:00",
        status: "Recorded",
        changed: true,
      },
      {
        date: "2026-06-04",
        start: null,
        end: null,
        status: "Missing",
        changed: false,
      },
      {
        date: "2026-06-05",
        start: null,
        end: null,
        status: "Missing",
        changed: false,
      },
    ]);
    expect(rows[1]).toMatchObject({
      workerName: "Kenji Watanabe",
      workerReference: kenji.id,
      account: "Brightside Homes",
    });
  });

  it("give each day's minutes worked and Expected on its last row", async () => {
    const data = createTimesheetData(db, tom, memoryPublisher());
    const rows = await data.exportRows(
      { workerId: kenji.id, from: "2026-05-25", to: "2026-06-12" },
      now,
    );
    expect(
      rows.map(({ date, dayMinutesWorked, expectedMinutes }) => [
        date,
        dayMinutesWorked,
        expectedMinutes,
      ]),
    ).toEqual([
      ["2026-05-31", 120, null],
      ["2026-06-01", null, null],
      ["2026-06-01", 465, 480],
      ["2026-06-02", 0, 480],
      ["2026-06-03", 480, 480],
      ["2026-06-04", null, 480],
      ["2026-06-05", null, 480],
    ]);
  });

  it("are none for a Worker Time doesn't hold", async () => {
    const data = createTimesheetData(db, tom, memoryPublisher());
    expect(
      await data.exportRows(
        {
          workerId: "01JZ0000000000000000000000",
          from: "2026-06-01",
          to: "2026-06-12",
        },
        now,
      ),
    ).toEqual([]);
  });
});
