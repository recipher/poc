// @vitest-environment node
import { writerPaused } from "@poc/auth/maintenance";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { detailSchemas, type TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { timesheetReminderJob } from "./timesheet-reminder-job.ts";
import type { DB } from "./types.ts";

// `TimeTimesheetReminderJob`'s handler (ADR 0079), as `time_app`: it sends
// the Timesheet reminders due by `remindTimesheets`, as `npm run
// timesheet-reminders` does, then drains the outbox; it skips its run
// under Maintenance (ADR 0048). Spain is Required from Monday 1 June 2026,
// and its runs are at 12:05 UTC on Saturday 6 June, when 1 to 5 June are
// Missing.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const inigo = seededWorkers.find(({ name }) => name === "Íñigo Fernández")!;

/** Five past noon UTC on Saturday 6 June 2026. */
const now = () => new Date("2026-06-06T12:05:00Z");

let connection: object;

/** The job's handler, publishing to `publisher`, paused by the switch at `value`. */
function job(publisher = memoryPublisher<TimeEvent>(), value: object = {}) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
  return timesheetReminderJob({
    connection: () => connection as never,
    publisher,
    paused: writerPaused("time"),
    now,
  });
}

const outbox = () => db.selectFrom("outbox").select("detailType").execute();

beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  connection = { ...appConnection("time", database), ssl: false };

  const policies = createPoliciesData(db, alice, memoryPublisher<TimeEvent>());
  const added = await policies.addPolicy({
    country: "ES",
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error("Spain's Policy was refused");
  const set = await policies.setTimesheet(added.value.id, {
    state: "required",
    from: "2026-06-01",
  });
  if (!set.ok) throw new Error("Spain's Timesheet was refused");
  await owner.deleteFrom("outbox").execute();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("TimeTimesheetReminderJob under Maintenance", () => {
  const since = "2026-06-06T09:00:00Z";

  it.each([
    ["Time's entry", { apps: { time: { since } } }],
    ["the suite's entry", { suite: { since } }],
  ])("skips its run under %s, reminding nobody", async (_, value) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await job(publisher, value)();

    expect(log).toHaveBeenCalledWith(
      "Skipped the Timesheet reminder job: Time is under Maintenance.",
    );
    expect(publisher.published).toEqual([]);
    expect(await outbox()).toEqual([]);
  });
});

describe("TimeTimesheetReminderJob", () => {
  it("sends each Required Worker's reminder of their Missing days, then drains the outbox", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await job(publisher)();

    expect(log).toHaveBeenCalledWith(
      "Reminded 1 Workers of Missing days on 2026-06-06.",
    );
    expect(publisher.published).toEqual([
      {
        source: "poc.time",
        detailType: "Timesheet missing",
        detail: {
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          by: { id: "system", name: "System", email: "" },
          workerId: inigo.id,
          dates: [
            "2026-06-01",
            "2026-06-02",
            "2026-06-03",
            "2026-06-04",
            "2026-06-05",
          ],
        },
      },
    ]);
    expect(
      detailSchemas["Timesheet missing"].schema.safeParse(
        publisher.published[0]!.detail,
      ).success,
    ).toBe(true);
    expect(await outbox()).toEqual([]);
  });

  it("sends nothing more on a second run", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await job(publisher)();

    expect(publisher.published).toEqual([]);
  });
});
