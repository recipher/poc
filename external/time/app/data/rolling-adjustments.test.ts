// @vitest-environment node
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import type { TypeSettings } from "../lib/policies.ts";
import { noCarryOver } from "../lib/policies.ts";
import type { RollingSetting } from "../lib/rolling-setting.ts";
import { requestsToDecideOf } from "../lib/requests-to-decide.server.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import type { NewRollingAdjustment } from "./rolling-adjustments.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Adjustments to a Rolling period (ADR 0103): an Administrator's amount on a
// date, with a reason; insert-only, naming its Author, announced to nobody.
// Each case takes its own Worker.

const team = await toolFixtures();
const { db, owner, policies, approver, alice, time } = team;
const today = "2026-06-15";
const announced = memoryPublisher<TimeEvent>();
const entitlements = createEntitlementsData(db, alice, announced);

const settings = (setting: Partial<RollingSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
    ...setting,
  },
});
const setTo = async (typeId: string, to: TypeSettings) => {
  const { id } = await policies.defaultPolicy();
  const set = await policies.setPolicyType(id, typeId, to, setUpDay);
  if (!set.ok) throw new Error(JSON.stringify(set));
};

let carers: string;
let hourly: string;

beforeAll(async () => {
  carers = (await team.offered("Carer’s leave", "leave", settings())).id;
  hourly = (
    await team.offered(
      "Hourly leave",
      "leave",
      settings({ unit: "hours", allowance: 2400 }),
    )
  ).id;
});

const adjust = (worker: Worker, given: Partial<NewRollingAdjustment> = {}) =>
  entitlements.addRollingAdjustment({
    workerId: worker.id,
    typeId: carers,
    date: today,
    unit: "days",
    amount: 1,
    reason: "Long journeys",
    ...given,
  });
const refused = (failure: string) => ({ ok: false, failure });

/** The Worker's page in Team, as an Approver's loader reads it. */
async function yearOf(worker: Worker) {
  const context = contextOf(time, {
    policies,
    timeOff: approver,
    today,
  });
  const read = await workerYearOf(
    context,
    new Request("http://time.test/team/x/time-off"),
    { workerId: worker.id, year: undefined, path: "/team/x/time-off" },
  );
  return { read, context };
}
/** The Type's card for the Worker. */
const cardOf = async (worker: Worker, typeId = carers) =>
  (await yearOf(worker)).read.view.rollingCards.find(
    (card) => card.typeId === typeId,
  )!;

describe("an Adjustment to a Rolling period", () => {
  it("adds to what a period holding its date gives, by its Author, announcing nothing", async () => {
    const worker = await team.aWorker();

    const made = await adjust(worker, { amount: 1.5, reason: "  Far off " });

    expect(made).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        workerId: worker.id,
        typeId: carers,
        date: today,
        unit: "days",
        amount: 1.5,
        reason: "Far off",
        madeAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
        madeBy: alice,
      },
    });
    expect(announced.published).toEqual([]);
    expect(await cardOf(worker)).toMatchObject({
      entitlement: 6.5,
      left: 6.5,
      adjusted: ["Added 1.5 days on 15 Jun 2026: “Far off”."],
      changes: [{ on: "2027-06-15", left: 5, by: -1.5, because: "adjustment" }],
    });
    // A Leave year's Adjustments know nothing of it, nor it of them.
    expect(await readAdjustments(db, [worker.id])).toEqual([]);
  });

  it("is countered on the same date, both kept", async () => {
    const worker = await team.aWorker();
    await adjust(worker, { date: "2026-03-02", amount: 2 });
    await adjust(worker, { date: "2026-03-02", amount: -2, reason: "Twice" });

    expect(await cardOf(worker)).toMatchObject({
      left: 5,
      changes: [],
      adjusted: [
        "Added 2 days on 2 Mar 2026: “Long journeys”.",
        "Took away 2 days on 2 Mar 2026: “Twice”.",
      ],
    });
  });

  it("is read no more on the card once it can't count again", async () => {
    const worker = await team.aWorker();
    await adjust(worker, { date: "2025-06-15" });
    await adjust(worker, { date: "2027-01-04", reason: "To come" });

    expect(await cardOf(worker)).toMatchObject({
      left: 5,
      adjusted: ["Added 1 day on 4 Jan 2027: “To come”."],
    });
  });

  it("is in the Type's unit: halves of days, or whole minutes", async () => {
    const worker = await team.aWorker();
    const inHours = { typeId: hourly, unit: "hours" } as const;

    for (const amount of [0, 0.25, Number.NaN]) {
      expect(await adjust(worker, { amount })).toEqual(refused("notWhole"));
    }
    expect(await adjust(worker, { ...inHours, amount: 1.5 })).toEqual(
      refused("notWhole"),
    );
    expect(await adjust(worker, { typeId: hourly })).toEqual(
      refused("wrongUnit"),
    );
    expect((await adjust(worker, { ...inHours, amount: -90 })).ok).toBe(true);
    expect((await cardOf(worker, hourly)).left).toBe(2310);
  });

  it("is dated from the Start date to the Leaving date, whatever Leave year is closed", async () => {
    const worker = await team.aWorker();
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2027-03-31" })
      .where("id", "=", worker.id)
      .execute();

    expect(await adjust(worker, { date: "2020-01-05" })).toEqual(
      refused("beforeStartDate"),
    );
    expect(await adjust(worker, { date: "2027-04-01" })).toEqual(
      refused("afterLeavingDate"),
    );
    expect(await adjust(worker, { date: "2026-02-30" })).toEqual(
      refused("notADate"),
    );
    for (const date of ["2020-01-06", "2025-12-31", "2027-03-31"]) {
      expect((await adjust(worker, { date })).ok).toBe(true);
    }
  });

  it("is refused with no reason, for an Archived Worker, and for a Type that counts another way", async () => {
    const worker = await team.aWorker();
    const { id: yearly } = await team.offered("Yearly leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
    });

    expect(await adjust(worker, { reason: " " })).toEqual(refused("noReason"));
    expect(await adjust(worker, { typeId: yearly })).toEqual(
      refused("typeNotCounted"),
    );
    expect(await adjust(worker, { workerId: "nobody" })).toEqual(
      refused("workerNotFound"),
    );
    await team.archived(worker);
    expect(await adjust(worker)).toEqual(refused("workerNotFound"));
  });

  it("is converted when the Unit changes, at the average Working day on its date", async () => {
    const { id: typeId } = await team.offered(
      "Changing leave",
      "leave",
      settings(),
    );
    const worker = await team.aWorker();
    // 8 hours a day, then 6 from May.
    const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
    for (const [from, minutes] of [
      ["2020-01-06", 480],
      ["2026-05-04", 360],
    ] as const) {
      const set = await patterns.addPattern(
        {
          workerId: worker.id,
          from,
          weeks: 1,
          minutes: [minutes, minutes, minutes, minutes, minutes, 0, 0],
        },
        today,
      );
      if (!set.ok) throw new Error(JSON.stringify(set));
    }
    await adjust(worker, { typeId, date: "2026-04-06", amount: 1 });
    await adjust(worker, { typeId, date: "2026-05-04", amount: 1 });

    await setTo(typeId, settings({ unit: "hours", allowance: 2400 }));

    expect(await cardOf(worker, typeId)).toMatchObject({
      entitlement: 2400 + 480 + 360,
      adjusted: [
        "Added 8h on 6 Apr 2026: “Long journeys”.",
        "Added 6h on 4 May 2026: “Long journeys”.",
      ],
    });
    // Kept as it was made.
    expect(await approver.rollingAdjustments(worker.id)).toMatchObject([
      { unit: "days", amount: 1 },
      { unit: "days", amount: 1 },
    ]);
  });

  it("is taken in by the form's figures and by a request's card", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: carers, firstDay: "2026-07-06", lastDay: "2026-07-13" },
      today,
    );
    const approving = async () => {
      const { read, context } = await yearOf(worker);
      const [request] = await requestsToDecideOf(context, read);
      return {
        offered: read.view.offered.find(({ id }) => id === carers)!.rolling!
          .adjustments,
        agrees: request!.approving.agrees,
        left: request!.approving.left,
      };
    };

    // 6 days asked for, of 5.
    expect((await approving()).agrees).toEqual([
      {
        line: "1 day over the 5 days given in any 12 months: 13 Jul 2026.",
      },
    ]);
    await adjust(worker, { amount: 1 });
    expect(await approving()).toEqual({
      offered: [{ date: today, amount: 1 }],
      agrees: [],
      left: ["Left on 6 Jul 2026: 6 days → 0 days"],
    });
  });

  it("is listed among those made, saying whether it counts now", async () => {
    const { id: typeId } = await team.offered(
      "Listed leave",
      "leave",
      settings(),
    );
    const worker = await team.aWorker();
    await adjust(worker, { typeId });
    const made = async () =>
      (await entitlements.madeAdjustments({ workerId: worker.id, limit: 20 }))
        .adjustments;

    expect(await made()).toMatchObject([
      {
        workerName: worker.name,
        typeName: "Listed leave",
        date: today,
        amount: 1,
        counts: true,
      },
    ]);
    await setTo(typeId, {
      ...settings(),
      counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
    });
    expect(await made()).toMatchObject([{ counts: false }]);
  });
});
