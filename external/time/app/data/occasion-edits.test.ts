// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { OccasionCase } from "../lib/cases.ts";
import { deadlineOf, occasionFiguresOf } from "../lib/occasion-figures.ts";
import type { OccasionRole } from "../lib/occasions.ts";
import {
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { asWorkforceManager, decideAsShown } from "../../db/decide-as-shown.ts";

const team = await toolFixtures();
const owner = await testDb<DB>({ owner: true });
const { db, policies, approver } = team;
const today = "2026-06-15";
const date = "2026-04-23";

const aCase = (
  name: string,
  rest: Partial<OccasionCase> = {},
): OccasionCase => ({
  name,
  allowance: 3,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
const marriage = aCase("Marriage", { allowance: 5 });
const death = aCase("Death of a parent", {
  allowance: 1,
  deadline: { by: "start", count: 4, unit: "weeks" },
  mostBlocks: 1,
});
const perOccasion = (
  setting: Partial<OccasionSetting> = {},
  approval = true,
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { cases: [marriage, death] },
    ...setting,
  },
});
const oneAmount = perOccasion({
  gives: {
    allowance: 8,
    deadline: { by: "finish", count: 2, unit: "weeks" },
    mostBlocks: null,
  },
});
const perLeaveYear: TypeSettings = {
  approval: true,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};

let family: string;
let illness: string;
let single: string;
let publisher = memoryPublisher<TimeEvent>();

beforeAll(async () => {
  family = (await team.offered("Family leave", "leave", perOccasion())).id;
  illness = (await team.offered("Illness", "absence", perOccasion({}, false)))
    .id;
  single = (await team.offered("Bereavement leave", "leave", oneAmount)).id;
});
beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

async function set(typeId: string, settings: TypeSettings) {
  const { id } = await policies.defaultPolicy();
  const done = await policies.setPolicyType(id, typeId, settings, setUpDay);
  if (!done.ok) throw new Error(`Refused: ${JSON.stringify(done)}`);
}

/** A Worker with two days of `typeId`, for a new Occasion on `date`. */
async function withOccasion(
  typeId = family,
  caseName: string | null = "Marriage",
  rest: Partial<NewTimeOff> = {},
) {
  const worker = await team.aWorker();
  const leave = await team.added(
    worker,
    {
      typeId,
      firstDay: "2026-07-07",
      lastDay: "2026-07-08",
      newOccasion: { date, ...(caseName && { caseName }) },
      ...rest,
    },
    today,
  );
  return { worker, leave, id: leave.occasionId! };
}

const occasionOf = async (worker: Worker, id: string) =>
  (await approver.occasions(worker.id, today)).find((one) => one.id === id)!;
const historyOf = async (worker: Worker, id: string) =>
  (await approver.occasionHistory(worker.id, id))!;

const edit = (
  worker: Worker,
  id: string,
  next: { date?: string; caseName?: string },
  role: OccasionRole = "worker",
) =>
  team
    .timeOffOf(worker, publisher)
    .editOccasion({ id, workerId: worker.id, date, ...next }, role);
const refused = (failure: string) => ({ ok: false, failure });

describe("changing the date", () => {
  it("reworks the amount and Deadline by the setting it fixed, whatever the Policy says now, as one Change", async () => {
    const { id: typeId } = await team.offered("Dated", "leave", oneAmount);
    const { worker, id } = await withOccasion(typeId, null);
    const before = await occasionOf(worker, id);
    await set(typeId, perOccasion());

    expect(await edit(worker, id, { date: "2026-07-06" })).toMatchObject({
      ok: true,
      value: { id, version: 2, date: "2026-07-06" },
    });

    const after = await occasionOf(worker, id);
    expect(after).toMatchObject({ version: 2, date: "2026-07-06" });
    expect(after.setting).toEqual(before.setting);
    expect(deadlineOf(after, today)!.lastDay).toBe("2026-07-19");
    expect(await historyOf(worker, id)).toMatchObject([
      {
        kind: "edited",
        by: { name: worker.name },
        before: { date },
        after: { date: "2026-07-06" },
      },
      { kind: "added" },
    ]);
    expect((await historyOf(worker, id))[0]!.after).not.toHaveProperty(
      "setting",
    );
  });

  it("leaves its Time off as it is, late as it makes it", async () => {
    const { worker, leave, id } = await withOccasion(
      family,
      "Death of a parent",
    );
    const before = await approver.ownTimeOff(worker.id, leave.id, today);

    expect((await edit(worker, id, { date: "2026-01-05" })).ok).toBe(true);

    expect(await approver.ownTimeOff(worker.id, leave.id, today)).toEqual(
      before,
    );
    expect((await occasionOf(worker, id)).awaiting).toBe(2);
  });
});

describe("changing the Case", () => {
  it("fixes the setting afresh from today's Policy, its Change holding both, and keeps its Time off, over as it is", async () => {
    const { id: typeId } = await team.offered("Afresh", "leave", perOccasion());
    const { worker, id } = await withOccasion(typeId);
    await set(
      typeId,
      perOccasion({
        gives: { cases: [marriage, { ...death, allowance: 1.5 }] },
      }),
    );

    expect((await edit(worker, id, { caseName: "Death of a parent" })).ok).toBe(
      true,
    );

    const { name, ...rest } = death;
    const after = await occasionOf(worker, id);
    expect(after).toMatchObject({
      date,
      setting: { caseName: name, gives: { ...rest, allowance: 1.5 } },
      awaiting: 2,
    });
    expect(
      occasionFiguresOf(after, { startDate: "2020-01-06", patterns: [], today })
        .left,
    ).toBe(-0.5);
    const [change] = await historyOf(worker, id);
    expect(change).toMatchObject({
      before: { setting: { caseName: "Marriage", gives: { allowance: 5 } } },
      after: { setting: { caseName: name, gives: { allowance: 1.5 } } },
    });
    expect(change!.after).not.toHaveProperty("date");
  });

  it("changes the date with it, and picks up today's setting on changing it back", async () => {
    const { id: typeId } = await team.offered("Back", "leave", perOccasion());
    const { worker, id } = await withOccasion(typeId);
    await set(
      typeId,
      perOccasion({ gives: { cases: [{ ...marriage, allowance: 6 }, death] } }),
    );

    // The Case it has already, chosen again, isn't a change.
    expect(await edit(worker, id, { caseName: "Marriage" })).toEqual(
      refused("unchanged"),
    );
    await edit(worker, id, { date: "2026-05-01", caseName: death.name });
    await edit(worker, id, { date: "2026-05-01", caseName: "Marriage" });

    expect(await occasionOf(worker, id)).toMatchObject({
      version: 3,
      date: "2026-05-01",
      setting: { gives: { allowance: 6, deadline: null, mostBlocks: null } },
    });
  });

  it("gives one to an Occasion made without any", async () => {
    const { id: typeId } = await team.offered("Listed", "leave", oneAmount);
    const { worker, id } = await withOccasion(typeId, null);
    await set(typeId, perOccasion());

    expect((await edit(worker, id, { caseName: "Marriage" })).ok).toBe(true);

    expect((await occasionOf(worker, id)).setting).toMatchObject({
      caseName: "Marriage",
      gives: { allowance: 5, deadline: null },
    });
  });

  it("is only to one today's Policy lists", async () => {
    const { worker, id } = await withOccasion();
    expect(await edit(worker, id, { caseName: "Moving home" })).toEqual(
      refused("caseNotFound"),
    );
    const other = await withOccasion(single, null);
    expect(
      await edit(other.worker, other.id, { caseName: "Marriage" }),
    ).toEqual(refused("noCases"));
    expect(await occasionOf(worker, id)).toMatchObject({ version: 1 });
  });

  it("is refused to anyone while the Type's Unit differs, when its date still may change", async () => {
    const { id: typeId } = await team.offered("United", "leave", perOccasion());
    const { worker, id } = await withOccasion(typeId);
    await set(
      typeId,
      perOccasion({
        unit: "calendarDays",
        gives: { cases: [marriage, { ...death, allowance: 2 }] },
      }),
    );

    for (const role of ["worker", "approver"] as const) {
      expect(
        await edit(
          worker,
          id,
          { date: "2026-05-01", caseName: death.name },
          role,
        ),
      ).toEqual(refused("unitDiffers"));
    }
    expect(await occasionOf(worker, id)).toMatchObject({ version: 1, date });
    expect((await edit(worker, id, { date: "2026-05-01" })).ok).toBe(true);
    expect((await occasionOf(worker, id)).setting).toMatchObject({
      caseName: "Marriage",
      unit: "days",
    });
  });

  it("is refused once the Type counts another way, when its date still may change", async () => {
    const { id: typeId } = await team.offered("Annual", "leave", perOccasion());
    const { worker, id } = await withOccasion(typeId);
    await set(typeId, perLeaveYear);

    for (const role of ["worker", "approver"] as const) {
      expect(await edit(worker, id, { caseName: death.name }, role)).toEqual(
        refused("notPerOccasion"),
      );
    }
    expect((await edit(worker, id, { date: "2026-05-01" })).ok).toBe(true);
    expect(await occasionOf(worker, id)).toMatchObject({
      date: "2026-05-01",
      setting: { caseName: "Marriage", gives: { allowance: 5 } },
    });
  });
});

describe("who may change it", () => {
  it("is the Worker until any of its Time off is Approved, then an Approver alone, and the Worker again once all that is Cancelled", async () => {
    const { worker, leave, id } = await withOccasion();
    const second = await team.added(
      worker,
      {
        typeId: family,
        firstDay: "2026-07-14",
        lastDay: "2026-07-14",
        occasionId: id,
      },
      today,
    );
    expect((await edit(worker, id, { date: "2026-04-24" })).ok).toBe(true);
    expect(await occasionOf(worker, id)).toMatchObject({
      passedAStep: false,
    });

    // One Approved, the other still Requested.
    await team.approved(worker, leave.id, today);
    expect(await occasionOf(worker, id)).toMatchObject({
      passedAStep: true,
    });
    expect(await edit(worker, id, { date: "2026-04-25" })).toEqual(
      refused("notAllowed"),
    );
    expect(await edit(worker, id, { caseName: death.name })).toEqual(
      refused("notAllowed"),
    );
    expect(
      (await edit(worker, id, { date: "2026-04-25" }, "approver")).ok,
    ).toBe(true);

    await team.approved(worker, second.id, today);
    await approver.cancelTimeOff({ id: leave.id, workerId: worker.id }, today);
    expect(await edit(worker, id, { date: "2026-04-26" })).toEqual(
      refused("notAllowed"),
    );
    await approver.cancelTimeOff({ id: second.id, workerId: worker.id }, today);
    expect((await edit(worker, id, { date: "2026-04-26" })).ok).toBe(true);
  });

  it("is an Approver alone once any of it has passed a step, and the Worker again once it starts again", async () => {
    const { worker, leave, id } = await withOccasion();
    // As if their Account asked for two.
    await owner
      .updateTable("timeOff")
      .set({
        approvalSteps: JSON.stringify([
          { approvers: [{ kind: "workforce_manager" }] },
          { approvers: [{ kind: "hr_manager" }] },
        ]),
      })
      .where("id", "=", leave.id)
      .execute();
    await decideAsShown(
      approver,
      {
        id: leave.id,
        workerId: worker.id,
        decision: "approved",
        occasionVersion: 1,
      },
      today,
    );
    expect(await occasionOf(worker, id)).toMatchObject({
      passedAStep: true,
      awaiting: 2,
    });
    expect(await edit(worker, id, { date: "2026-04-24" })).toEqual(
      refused("notAllowed"),
    );
    const added = await team.timeOffOf(worker, publisher).changeOwnTimeOff(
      {
        id: leave.id,
        workerId: worker.id,
        firstDay: "2026-07-07",
        lastDay: "2026-07-09",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(added.ok).toBe(true);
    expect((await edit(worker, id, { date: "2026-04-24" })).ok).toBe(true);
  });

  it("is always the Worker, for a Type that needs no approval", async () => {
    const { worker, id } = await withOccasion(illness);
    expect((await edit(worker, id, { date: "2026-04-24" })).ok).toBe(true);

    // Approved while it needed approval, which it no longer does.
    const { id: typeId } = await team.offered("Eased", "leave", perOccasion());
    const eased = await withOccasion(typeId);
    await team.approved(eased.worker, eased.leave.id, today);
    expect(await edit(eased.worker, eased.id, { date: "2026-04-24" })).toEqual(
      refused("notAllowed"),
    );
    await set(typeId, perOccasion({}, false));
    expect(
      (await edit(eased.worker, eased.id, { date: "2026-04-24" })).ok,
    ).toBe(true);
  });

  it("is nobody while the Worker is Archived", async () => {
    const { worker, id } = await withOccasion(illness);
    await team.archived(worker);

    for (const role of ["worker", "approver"] as const) {
      expect(await edit(worker, id, { date: "2026-04-24" }, role)).toEqual(
        refused("workerArchived"),
      );
    }
    expect(await occasionOf(worker, id)).toMatchObject({ version: 1, date });
  });

  it("is nobody for another Worker's", async () => {
    const { id } = await withOccasion();
    const other = await team.aWorker();

    expect(await edit(other, id, { date: "2026-04-24" })).toEqual(
      refused("notFound"),
    );
    expect(await edit({ ...other, id: "nobody" }, id, {})).toEqual(
      refused("notFound"),
    );
  });
});

describe("a change", () => {
  it("adds no Change where nothing changes", async () => {
    const { worker, id } = await withOccasion();

    expect(await edit(worker, id, {})).toEqual(refused("unchanged"));

    expect(await historyOf(worker, id)).toHaveLength(1);
  });

  it("notifies nobody and sends no Event", async () => {
    const { worker, leave, id } = await withOccasion();
    const waiting = () =>
      db
        .selectFrom("outbox")
        .select((eb) => eb.fn.countAll().as("count"))
        .executeTakeFirstOrThrow();
    const before = await waiting();

    expect((await edit(worker, id, { date: "2026-04-24" })).ok).toBe(true);
    expect(
      (await edit(worker, id, { caseName: death.name }, "approver")).ok,
    ).toBe(true);

    expect(publisher.published).toEqual([]);
    expect(await waiting()).toEqual(before);
    // Nor does its Time off's History say any of it.
    const { history } = (await approver.ownTimeOff(
      worker.id,
      leave.id,
      today,
    ))!;
    expect(history).toHaveLength(1);
  });
});

describe("deciding Time off for an Occasion", () => {
  const decide = (
    worker: Worker,
    id: string,
    how:
      | { decision: "approved"; occasionVersion?: number }
      | { decision: "declined" },
  ) => decideAsShown(approver, { id, workerId: worker.id, ...how }, today);

  it("is stopped, approving it, where it changed since the Approver opened it, or they never saw it", async () => {
    const { worker, leave, id } = await withOccasion();
    const { version } = await occasionOf(worker, id);
    await edit(worker, id, { caseName: death.name });

    expect(
      await decide(worker, leave.id, {
        decision: "approved",
        occasionVersion: version,
      }),
    ).toEqual(refused("occasionChanged"));
    const [card] = await approver.requestsToDecide(worker.id);
    expect(
      await approver.decideTimeOffs(
        [
          {
            id: leave.id,
            workerId: worker.id,
            decision: "approved",
            shown: card!.shown,
            roles: asWorkforceManager,
          },
        ],
        today,
      ),
    ).toEqual([refused("occasionChanged")]);
    expect(await occasionOf(worker, id)).toMatchObject({
      passedAStep: false,
    });

    expect(
      await decide(worker, leave.id, {
        decision: "approved",
        occasionVersion: version + 1,
      }),
    ).toMatchObject({ ok: true });
  });

  it("isn't stopped, declining it", async () => {
    const { worker, leave, id } = await withOccasion();
    await edit(worker, id, { date: "2026-04-24" });

    expect(
      await decide(worker, leave.id, { decision: "declined" }),
    ).toMatchObject({ ok: true, value: { state: "declined" } });
  });
});
