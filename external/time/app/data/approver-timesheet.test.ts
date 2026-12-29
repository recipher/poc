// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// An Approver records and corrects a Worker's day from Team's Timesheet
// tab: the data saves it as the Approver, their name on its Change and
// its Event. Whether they may is the route's to ask (ADR 0071).

const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const kenji = seededWorkers.find((worker) => worker.country === "JP")!;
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
});

describe("an Approver's save of a Worker's day", () => {
  it("records a Missing day with no reason, by the Approver", async () => {
    const publisher = memoryPublisher<TimeEvent>();
    const asTom = createTimesheetData(db, tom, publisher);

    const saved = await asTom.saveDay(
      {
        workerId: kenji.id,
        date: "2026-06-02",
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        version: 0,
      },
      now,
    );

    expect(saved).toMatchObject({ ok: true, value: { version: 1 } });
    const [day] = await asTom.days(kenji.id, "2026-06-02", "2026-06-02");
    expect(day).toMatchObject({ changed: false, corrections: [] });
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes).toEqual([
      expect.objectContaining({ kind: "added", by: tom }),
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Timesheet day changed",
        detail: expect.objectContaining({ by: tom }),
      }),
    ]);
    expect(publisher.published[0]!.detail).not.toHaveProperty("reason");
    expect(publisher.published[0]!.detail).not.toHaveProperty("before");
  });

  it("corrects a day the Worker recorded, with a reason, by the Approver", async () => {
    const recorded = await createTimesheetData(
      db,
      kenjiUser,
      memoryPublisher(),
    ).saveDay(
      {
        workerId: kenji.id,
        date: "2026-06-03",
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        version: 0,
      },
      new Date("2026-06-03T18:00:00Z"),
    );
    if (!recorded.ok) throw new Error(`Refused: ${recorded.failure}`);
    const publisher = memoryPublisher<TimeEvent>();
    const asTom = createTimesheetData(db, tom, publisher);
    const correction = {
      workerId: kenji.id,
      date: "2026-06-03",
      stretches: [{ start: "08:00", end: "16:00" }],
      notWorked: false,
      version: 1,
    };

    expect(await asTom.saveDay(correction, now)).toEqual({
      ok: false,
      failure: "reasonNeeded",
    });
    expect(
      await asTom.saveDay(
        { ...correction, reason: "He started early that day" },
        now,
      ),
    ).toMatchObject({ ok: true, value: { version: 2 } });

    const [day] = await asTom.days(kenji.id, "2026-06-03", "2026-06-03");
    expect(day).toMatchObject({
      changed: true,
      corrections: [
        {
          by: tom,
          reason: "He started early that day",
          before: {
            stretches: [{ start: "09:00", end: "17:00" }],
            notWorked: false,
          },
        },
      ],
    });
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(
      changes.map(({ kind, by, reason }) => ({ kind, by, reason })),
    ).toEqual([
      { kind: "edited", by: tom, reason: "He started early that day" },
      { kind: "added", by: kenjiUser, reason: undefined },
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Timesheet day changed",
        detail: expect.objectContaining({
          by: tom,
          reason: "He started early that day",
          before: {
            stretches: [{ start: "09:00", end: "17:00" }],
            notWorked: false,
          },
        }),
      }),
    ]);
  });
});
