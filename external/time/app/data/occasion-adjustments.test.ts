// @vitest-environment node
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { occasionFiguresOf } from "../lib/occasion-figures.ts";
import {
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createEntitlementsData } from "./entitlements.server.ts";

// Adjustments to an Occasion (ADR 0103): an Administrator's amount in the
// unit it fixed, with a reason; insert-only, naming its Author, announced
// to nobody. Each case takes its own Worker.

const team = await toolFixtures();
const { db, owner, policies, approver, alice } = team;
const today = "2026-06-15";
const date = "2026-04-23";
const announced = memoryPublisher<TimeEvent>();
const entitlements = createEntitlementsData(db, alice, announced);

const perOccasion = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let bereavement: string;
let caring: string;
let hourly: string;
let unlimited: string;

beforeAll(async () => {
  const offered = async (name: string, setting?: Partial<OccasionSetting>) =>
    (await team.offered(name, "leave", perOccasion(setting))).id;
  bereavement = await offered("Bereavement leave");
  caring = await offered("Caring leave", {
    unit: "weeks",
    gives: { allowance: 1, deadline: null, mostBlocks: null },
  });
  hourly = await offered("Hourly leave", {
    unit: "hours",
    gives: { allowance: 960, deadline: null, mostBlocks: null },
  });
  unlimited = await offered("Emergency leave", {
    gives: { allowance: null, deadline: null, mostBlocks: null },
  });
});

/** A Worker with one day of leave of `typeId`, for a new Occasion. */
async function withOccasion(typeId: string) {
  const worker = await team.aWorker();
  const { occasionId } = await team.added(
    worker,
    {
      typeId,
      firstDay: "2026-07-07",
      lastDay: "2026-07-07",
      newOccasion: { date },
    },
    today,
  );
  return { worker, occasionId: occasionId! };
}

const adjust = (
  worker: Worker,
  occasionId: string,
  amount: number,
  reason = "A long journey",
) =>
  entitlements.addOccasionAdjustment({
    workerId: worker.id,
    occasionId,
    amount,
    reason,
  });

/** What's given and left for the Worker's only Occasion, as every page reads it. */
async function figuresOf(worker: Worker) {
  const [occasion] = await approver.occasions(worker.id, today);
  const { entitlement, left } = occasionFiguresOf(occasion!, {
    startDate: "2020-01-06",
    patterns: [],
    today,
  });
  return { entitlement, left };
}

describe("an Adjustment to an Occasion", () => {
  it("adds to its amount, by its Author, for the Worker to read, and announces nothing", async () => {
    const { worker, occasionId } = await withOccasion(bereavement);

    const made = await adjust(worker, occasionId, 1.5, "  A long journey ");

    expect(made).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        amount: 1.5,
        reason: "A long journey",
        madeAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
        madeBy: alice,
      },
    });
    expect(announced.published).toEqual([]);
    const [occasion] = await team.timeOffOf(worker).occasions(worker.id, today);
    expect(occasion!.adjustments).toEqual([made.ok && made.value]);
    expect(await figuresOf(worker)).toEqual({ entitlement: 4.5, left: 3.5 });
  });

  it("is countered by the opposite amount, both kept, oldest first", async () => {
    const { worker, occasionId } = await withOccasion(bereavement);
    await adjust(worker, occasionId, 2);
    await adjust(worker, occasionId, -2, "Added twice");

    const [occasion] = await approver.occasions(worker.id, today);
    expect(occasion!.adjustments).toMatchObject([
      { amount: 2, reason: "A long journey" },
      { amount: -2, reason: "Added twice" },
    ]);
    expect(await figuresOf(worker)).toEqual({ entitlement: 3, left: 2 });
  });

  it("is in the Occasion's own unit: whole days of weeks, whole minutes of hours", async () => {
    const weeks = await withOccasion(caring);
    const hours = await withOccasion(hourly);

    for (const { worker, occasionId } of [weeks, hours]) {
      expect(await adjust(worker, occasionId, 1.5)).toEqual({
        ok: false,
        failure: "notWhole",
      });
    }
    expect((await adjust(weeks.worker, weeks.occasionId, 9)).ok).toBe(true);
    expect((await adjust(hours.worker, hours.occasionId, -90)).ok).toBe(true);

    expect(await figuresOf(weeks.worker)).toEqual({
      entitlement: 16,
      left: 15,
    });
    expect((await figuresOf(hours.worker)).entitlement).toBe(870);
  });

  it("is refused of nothing, of days that aren't halves, and with no reason", async () => {
    const { worker, occasionId } = await withOccasion(bereavement);

    for (const amount of [0, 0.25, Number.NaN]) {
      expect(await adjust(worker, occasionId, amount)).toEqual({
        ok: false,
        failure: "notWhole",
      });
    }
    expect(await adjust(worker, occasionId, 1, " ")).toEqual({
      ok: false,
      failure: "noReason",
    });
  });

  it("is refused where there's no fixed amount", async () => {
    const { worker, occasionId } = await withOccasion(unlimited);

    expect(await adjust(worker, occasionId, 1)).toEqual({
      ok: false,
      failure: "noFixedAmount",
    });
  });

  it("is refused for another Worker's Occasion, and for an Archived Worker", async () => {
    const { worker, occasionId } = await withOccasion(bereavement);
    const other = await team.aWorker();

    expect(await adjust(other, occasionId, 1)).toEqual({
      ok: false,
      failure: "occasionNotFound",
    });
    expect(await adjust({ ...other, id: "nobody" }, occasionId, 1)).toEqual({
      ok: false,
      failure: "workerNotFound",
    });
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", worker.id)
      .execute();
    expect(await adjust(worker, occasionId, 1)).toEqual({
      ok: false,
      failure: "workerNotFound",
    });
  });

  it("stays, and still may be made, once the Occasion's date moves and its Type counts another way", async () => {
    const { id: typeId } = await team.offered(
      "Moving leave",
      "leave",
      perOccasion(),
    );
    const { worker, occasionId } = await withOccasion(typeId);
    await adjust(worker, occasionId, 1);

    await db
      .updateTable("occasions")
      .set({ date: "2026-05-05" })
      .where("id", "=", occasionId)
      .execute();
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      typeId,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 600,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );

    expect((await adjust(worker, occasionId, 1.5)).ok).toBe(true);
    expect(await figuresOf(worker)).toEqual({ entitlement: 5.5, left: 4.5 });
  });

  it("is listed among the Adjustments made, by the Occasion's date", async () => {
    const { worker, occasionId } = await withOccasion(caring);
    const other = await withOccasion(caring);
    await adjust(worker, occasionId, 7);
    await adjust(other.worker, other.occasionId, 14);

    expect(
      await entitlements.madeAdjustments({ workerId: worker.id, limit: 20 }),
    ).toMatchObject({
      adjustments: [
        {
          workerId: worker.id,
          workerName: worker.name,
          typeName: "Caring leave",
          occasion: { date },
          unit: "weeks",
          amount: 7,
          reason: "A long journey",
        },
      ],
      more: false,
    });
    const { adjustments } = await entitlements.madeAdjustments({
      query: other.worker.name,
      limit: 20,
    });
    expect(adjustments).toMatchObject([{ amount: 14 }]);
  });
});
