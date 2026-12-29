// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { Timesheet } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// Quick entry on a Week sheet: Same as <day> and Copy last week, each an
// ordinary save of every empty day it fills, never of a recorded one, nor
// of one outside employment or still to come. Each case takes its own week.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const inigo = inCountry("ES");
const newcomer = inCountry("FR");
const kenji = inCountry("JP");
const archived = inCountry("SN");
const user = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

const policies = createPoliciesData(db, alice, memoryPublisher());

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

// 10:00 UTC on Monday 15 June 2026: already Tuesday in UTC+14.
const now = new Date("2026-06-15T10:00:00Z");

let publisher = memoryPublisher<TimeEvent>();
let data = createTimesheetData(db, user(inigo), publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  data = createTimesheetData(db, user(inigo), publisher);
});

beforeAll(async () => {
  await setTimesheet("ES", { state: "required", from: "2026-01-05" });
  await setTimesheet("FR", { state: "optional" });
  await setTimesheet("JP", { state: "required", from: "2026-01-05" });
  await setTimesheet("SN", { state: "required", from: "2026-01-05" });
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
});

const stretch = (start: string, end: string) => ({ start, end });

/**
 * Saves `day` of `workerId`'s at `version`, with the `reason` a Correction
 * needs, failing on a refusal.
 */
async function recorded(
  workerId: string,
  date: string,
  day: {
    stretches?: { start: string; end: string }[];
    notWorked?: boolean;
    reason?: string;
  },
  version = 0,
) {
  const saved = await data.saveDay(
    {
      workerId,
      date,
      stretches: day.stretches ?? [],
      notWorked: day.notWorked ?? false,
      version,
      reason: day.reason,
    },
    now,
  );
  if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
  return saved.value;
}

/** Each day from `from` to `to` as its Stretches and Not worked. */
const recordOf = async (workerId: string, from: string, to: string) =>
  (await data.days(workerId, from, to)).map(
    ({ date, stretches, notWorked }) => ({ date, stretches, notWorked }),
  );

describe("Same as <day>", () => {
  it("copies a day's Stretches onto an empty day, with its own Added Change and Event", async () => {
    await recorded(inigo.id, "2026-06-01", {
      stretches: [stretch("09:00", "13:00"), stretch("14:00", "18:00")],
    });
    publisher.published.length = 0;

    const copied = await data.sameAs(
      { workerId: inigo.id, from: "2026-06-01", to: "2026-06-02" },
      now,
    );

    expect(copied).toEqual({
      ok: true,
      value: {
        workerId: inigo.id,
        date: "2026-06-02",
        version: 1,
        stretches: [stretch("09:00", "13:00"), stretch("14:00", "18:00")],
        notWorked: false,
      },
    });
    const [day] = await data.days(inigo.id, "2026-06-02", "2026-06-02");
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes).toEqual([
      expect.objectContaining({ kind: "added", by: user(inigo) }),
    ]);
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Timesheet day changed",
        detail: expect.objectContaining({
          timesheetDay: expect.objectContaining({
            date: "2026-06-02",
            stretches: [stretch("09:00", "13:00"), stretch("14:00", "18:00")],
          }),
        }),
      }),
    ]);
  });

  it("copies Not worked, and onto a day once recorded and since emptied", async () => {
    await recorded(inigo.id, "2026-06-03", { notWorked: true });
    await recorded(inigo.id, "2026-06-04", {
      stretches: [stretch("09:00", "17:00")],
    });
    // Emptied after its Missing line, a Correction (ADR 0080).
    await recorded(inigo.id, "2026-06-04", { reason: "Was off sick" }, 1);

    const copied = await data.sameAs(
      { workerId: inigo.id, from: "2026-06-03", to: "2026-06-04" },
      now,
    );

    expect(copied).toMatchObject({
      ok: true,
      value: { date: "2026-06-04", version: 3, notWorked: true },
    });
  });

  it("never overwrites a recorded day", async () => {
    await recorded(inigo.id, "2026-06-08", {
      stretches: [stretch("09:00", "17:00")],
    });
    await recorded(inigo.id, "2026-06-09", { notWorked: true });
    publisher.published.length = 0;

    expect(
      await data.sameAs(
        { workerId: inigo.id, from: "2026-06-08", to: "2026-06-09" },
        now,
      ),
    ).toEqual({ ok: false, failure: "recorded" });
    expect(await recordOf(inigo.id, "2026-06-09", "2026-06-09")).toEqual([
      { date: "2026-06-09", stretches: [], notWorked: true },
    ]);
    expect(publisher.published).toEqual([]);
  });

  it("has nothing to copy from an empty day", async () => {
    expect(
      await data.sameAs(
        { workerId: inigo.id, from: "2026-06-10", to: "2026-06-11" },
        now,
      ),
    ).toEqual({ ok: false, failure: "nothingToCopy" });
  });

  it("never fills a day still to come, nor one outside employment", async () => {
    await recorded(inigo.id, "2026-06-12", {
      stretches: [stretch("09:00", "17:00")],
    });

    expect(
      await data.sameAs(
        { workerId: inigo.id, from: "2026-06-12", to: "2026-06-17" },
        now,
      ),
    ).toEqual({ ok: false, failure: "notYet" });
    const newcomerData = createTimesheetData(
      db,
      user(newcomer),
      memoryPublisher<TimeEvent>(),
    );
    await newcomerData.saveDay(
      {
        workerId: newcomer.id,
        date: "2025-03-03",
        stretches: [stretch("09:00", "17:00")],
        notWorked: false,
        version: 0,
      },
      now,
    );
    expect(
      await newcomerData.sameAs(
        { workerId: newcomer.id, from: "2025-03-03", to: "2025-03-02" },
        now,
      ),
    ).toMatchObject({ ok: false, failure: "beforeStartDate" });
  });

  it("is refused on an Archived Worker's Timesheet", async () => {
    expect(
      await data.sameAs(
        { workerId: archived.id, from: "2026-06-01", to: "2026-06-02" },
        now,
      ),
    ).toEqual({ ok: false, failure: "readOnly" });
  });
});

describe("Copy last week", () => {
  it("fills only the empty days of the week from the week before, each its own save", async () => {
    // The week before: Mon to Wed worked, Thu Not worked, Fri a night shift.
    await recorded(inigo.id, "2026-05-04", {
      stretches: [stretch("09:00", "17:00")],
    });
    await recorded(inigo.id, "2026-05-05", {
      stretches: [stretch("08:00", "12:00"), stretch("13:00", "16:00")],
    });
    await recorded(inigo.id, "2026-05-06", {
      stretches: [stretch("09:00", "17:00")],
    });
    await recorded(inigo.id, "2026-05-07", { notWorked: true });
    await recorded(inigo.id, "2026-05-08", {
      stretches: [stretch("22:00", "06:00")],
    });
    // This week: Tue already recorded.
    await recorded(inigo.id, "2026-05-12", {
      stretches: [stretch("10:00", "14:00")],
    });
    publisher.published.length = 0;

    const copied = await data.copyLastWeek(
      { workerId: inigo.id, monday: "2026-05-11", today: "2026-06-15" },
      now,
    );

    expect(copied).toEqual({
      ok: true,
      value: {
        filled: ["2026-05-11", "2026-05-13", "2026-05-14", "2026-05-15"],
      },
    });
    expect(await recordOf(inigo.id, "2026-05-11", "2026-05-17")).toEqual([
      {
        date: "2026-05-11",
        stretches: [stretch("09:00", "17:00")],
        notWorked: false,
      },
      {
        date: "2026-05-12",
        stretches: [stretch("10:00", "14:00")],
        notWorked: false,
      },
      {
        date: "2026-05-13",
        stretches: [stretch("09:00", "17:00")],
        notWorked: false,
      },
      { date: "2026-05-14", stretches: [], notWorked: true },
      {
        date: "2026-05-15",
        stretches: [stretch("22:00", "06:00")],
        notWorked: false,
      },
      { date: "2026-05-16", stretches: [], notWorked: false },
      { date: "2026-05-17", stretches: [], notWorked: false },
    ]);
    expect(
      publisher.published.map(
        (event) =>
          event.detailType === "Timesheet day changed" &&
          event.detail.timesheetDay.date,
      ),
    ).toEqual(["2026-05-11", "2026-05-13", "2026-05-14", "2026-05-15"]);
    const [thursday] = await data.days(inigo.id, "2026-05-14", "2026-05-14");
    expect(
      (await readHistory(db, { record: "timesheet-day", id: thursday!.id! }))
        .changes,
    ).toEqual([expect.objectContaining({ kind: "added" })]);
  });

  it("never fills a day after today", async () => {
    await recorded(inigo.id, "2026-04-20", {
      stretches: [stretch("09:00", "17:00")],
    });
    await recorded(inigo.id, "2026-04-22", {
      stretches: [stretch("09:00", "17:00")],
    });
    await recorded(inigo.id, "2026-04-23", {
      stretches: [stretch("09:00", "17:00")],
    });

    const copied = await data.copyLastWeek(
      { workerId: inigo.id, monday: "2026-04-27", today: "2026-04-29" },
      now,
    );

    expect(copied).toEqual({
      ok: true,
      value: { filled: ["2026-04-27", "2026-04-29"] },
    });
  });

  it("never fills a day after the Worker's Leaving date", async () => {
    // Kenji leaves on Wednesday 31 March 2027.
    const later = new Date("2027-04-10T10:00:00Z");
    const kenjiData = createTimesheetData(
      db,
      user(kenji),
      memoryPublisher<TimeEvent>(),
    );
    for (const date of [
      "2027-03-22",
      "2027-03-23",
      "2027-03-24",
      "2027-03-25",
      "2027-03-26",
    ]) {
      const saved = await kenjiData.saveDay(
        {
          workerId: kenji.id,
          date,
          stretches: [stretch("09:00", "17:00")],
          notWorked: false,
          version: 0,
        },
        later,
      );
      if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
    }

    expect(
      await kenjiData.copyLastWeek(
        { workerId: kenji.id, monday: "2027-03-29", today: "2027-04-10" },
        later,
      ),
    ).toEqual({
      ok: true,
      value: { filled: ["2027-03-29", "2027-03-30", "2027-03-31"] },
    });
  });

  it("is refused on an Archived Worker's Timesheet", async () => {
    expect(
      await data.copyLastWeek(
        { workerId: archived.id, monday: "2026-06-08", today: "2026-06-15" },
        now,
      ),
    ).toEqual({ ok: false, failure: "readOnly" });
  });
});
