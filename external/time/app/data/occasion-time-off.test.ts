// @vitest-environment node
import { type TimeEvent, timeOffDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { migrations } from "../../db/migrations/index.ts";
import {
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { recount } from "./recount.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// Time off for an Occasion (ADR 0103): the Occasion made in the same write
// as its first, with its setting fixed, what its Time off counts, and that
// nothing of it leaves Time or its Worker's and their Approvers' pages.
// Each case takes its own Worker, in Tonga, with no Holidays held.

const team = await toolFixtures();
const { db, policies, approver, alice } = team;
/** A Monday. */
const today = "2026-06-15";
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
/** The Occasion's date, unlike any other date here, to search output for. */
const secret = "2026-04-23";

const perOccasion = (
  setting: Partial<OccasionSetting> = {},
  rest: Partial<TypeSettings> = {},
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  ...rest,
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
    ...setting,
  },
});
const annualSettings = {
  approval: true,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
} satisfies TypeSettings;

let bereavement: { id: string };
let caring: { id: string };
let marriage: { id: string };
let hourly: { id: string };
let injury: { id: string };
let injuryWeeks: { id: string };
let defaultPolicy: string;
let publisher = memoryPublisher<TimeEvent>();

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  bereavement = await team.offered(
    "Bereavement leave",
    "leave",
    perOccasion({ proRate: true }),
  );
  caring = await team.offered(
    "Caring leave",
    "leave",
    perOccasion({
      unit: "weeks",
      gives: { allowance: 26, deadline: null, mostBlocks: null },
    }),
  );
  marriage = await team.offered(
    "Marriage leave",
    "leave",
    perOccasion({
      unit: "calendarDays",
      gives: { allowance: 15, deadline: null, mostBlocks: null },
    }),
  );
  hourly = await team.offered(
    "Hourly leave",
    "leave",
    perOccasion({
      unit: "hours",
      gives: { allowance: 960, deadline: null, mostBlocks: null },
    }),
  );
  const absence = { approval: false };
  injury = await team.offered(
    "Injury",
    "absence",
    perOccasion(
      { gives: { allowance: null, deadline: null, mostBlocks: null } },
      absence,
    ),
  );
  injuryWeeks = await team.offered(
    "Long injury",
    "absence",
    perOccasion(
      {
        unit: "weeks",
        gives: { allowance: null, deadline: null, mostBlocks: null },
      },
      absence,
    ),
  );
});
beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

type Asked = Partial<NewTimeOff> & { typeId: string };

/** Asks for Time off as `worker`, on Tuesday and Wednesday unless given. */
const ask = (worker: Worker, input: Asked, how = {}) =>
  team.timeOffOf(worker, publisher).addTimeOff(
    {
      workerId: worker.id,
      firstDay: "2026-07-07",
      lastDay: "2026-07-08",
      startsAfternoon: false,
      endsMorning: false,
      ...input,
    },
    today,
    how,
  );

/** As `ask`, failing the case if refused. */
async function asked(worker: Worker, input: Asked, how = {}) {
  const result = await ask(worker, input, how);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

const occasionsOf = (worker: Worker, on = today) =>
  approver.occasions(worker.id, on);
const newOccasion = { date: secret };

/** Sets `typeId` in the Default Policy, failing the case if refused. */
async function set(typeId: string, settings: TypeSettings) {
  const done = await policies.setPolicyType(
    defaultPolicy,
    typeId,
    settings,
    setUpDay,
  );
  if (!done.ok) throw new Error(`Refused: ${JSON.stringify(done)}`);
}

describe("asking for leave for something new", () => {
  it("makes its Occasion in the same write, with its setting fixed and a History of its own", async () => {
    const worker = await team.aWorker();

    const added = await asked(worker, { typeId: bereavement.id, newOccasion });

    expect(added).toMatchObject({ occasionId: ulid, days: 2, unit: "days" });
    const setting = {
      unit: "days",
      proRate: true,
      gives: { allowance: 3, deadline: null, mostBlocks: null },
      fullTimeWeek: { days: 5, minutes: 2400 },
    };
    expect(await occasionsOf(worker)).toEqual([
      {
        id: added.occasionId,
        version: 1,
        approved: false,
        adjustments: [],
        typeId: bereavement.id,
        date: secret,
        setting,
        taken: 0,
        booked: 0,
        awaiting: 2,
        standing: [
          {
            firstDay: "2026-07-07",
            lastDay: "2026-07-08",
            startsAfternoon: false,
            endsMorning: false,
          },
        ],
        counted: [
          { date: "2026-07-07", amount: 1, minutes: 480 },
          { date: "2026-07-08", amount: 1, minutes: 480 },
        ],
      },
    ]);
    const history = await approver.occasionHistory(
      worker.id,
      added.occasionId!,
    );
    expect(history).toMatchObject([
      { kind: "added", by: { name: worker.name }, before: null },
    ]);
    expect(history![0]!.after).toMatchObject({ date: secret, setting });
    // The Time off's own History says nothing of it.
    const { changes } = await readHistory(db, {
      record: "time-off",
      id: added.id,
    });
    expect(changes).toHaveLength(1);
    expect(JSON.stringify(changes)).not.toContain(secret);
    expect(JSON.stringify(changes)).not.toContain(added.occasionId!);
  });

  it("is made by an Approver recording it too, dated in the future, and beside one of the same date", async () => {
    const worker = await team.aWorker();
    for (const [firstDay, date] of [
      ["2026-07-07", "2026-12-01"],
      ["2026-07-08", "2026-12-01"],
    ] as const) {
      const added = await approver.addTimeOff(
        {
          workerId: worker.id,
          typeId: bereavement.id,
          firstDay,
          lastDay: firstDay,
          startsAfternoon: false,
          endsMorning: false,
          newOccasion: { date },
        },
        today,
        { recording: true },
      );
      expect(added.ok).toBe(true);
    }
    expect(await occasionsOf(worker)).toMatchObject([
      { date: "2026-12-01", booked: 1 },
      { date: "2026-12-01", booked: 1 },
    ]);
  });

  it("makes none when the Time off is refused, or only tried", async () => {
    const worker = await team.aWorker();
    await asked(worker, {
      typeId: bereavement.id,
      newOccasion: { date: "2026-01-01" },
    });

    // Over the first, on a weekend, and a dry run.
    expect(
      await ask(worker, { typeId: bereavement.id, newOccasion }),
    ).toMatchObject({ failure: "overlaps" });
    expect(
      await ask(worker, {
        typeId: bereavement.id,
        newOccasion,
        firstDay: "2026-07-11",
        lastDay: "2026-07-12",
      }),
    ).toMatchObject({ failure: "noWorkingDays" });
    await ask(
      worker,
      {
        typeId: bereavement.id,
        newOccasion,
        firstDay: "2026-07-14",
        lastDay: "2026-07-14",
      },
      { asShown: () => Promise.resolve(false) },
    );

    expect(await occasionsOf(worker)).toHaveLength(1);
  });

  it("is refused without saying what it's for, for one not theirs or of another Type, and for a Type that counts another way", async () => {
    const [worker, other] = [await team.aWorker(), await team.aWorker()];
    const annual = await team.offered(
      "Ordinary leave",
      "leave",
      annualSettings,
    );
    const theirs = await asked(other, { typeId: bereavement.id, newOccasion });
    const ofCaring = await asked(worker, {
      typeId: caring.id,
      newOccasion,
      firstDay: "2026-08-03",
      lastDay: "2026-08-09",
    });

    for (const [input, failure] of [
      [{ typeId: bereavement.id }, "occasionNeeded"],
      [
        { typeId: bereavement.id, occasionId: theirs.occasionId! },
        "occasionNotFound",
      ],
      [
        { typeId: bereavement.id, occasionId: ofCaring.occasionId! },
        "occasionNotFound",
      ],
      [{ typeId: annual.id, newOccasion }, "notPerOccasion"],
    ] as const) {
      expect(await ask(worker, input)).toEqual({ ok: false, failure });
    }
    expect(await occasionsOf(worker)).toHaveLength(1);
  });
});

describe("an Occasion once made", () => {
  it("takes more Time off, and is still there when all of it is Cancelled or Declined", async () => {
    const worker = await team.aWorker();
    const first = await asked(worker, { typeId: bereavement.id, newOccasion });
    const occasionId = first.occasionId!;
    const second = await asked(worker, {
      typeId: bereavement.id,
      occasionId,
      firstDay: "2026-07-09",
      lastDay: "2026-07-09",
      endsMorning: true,
    });
    expect(second.occasionId).toBe(occasionId);
    await team.approved(worker, second.id, today);
    expect(await occasionsOf(worker)).toMatchObject([
      { awaiting: 2, booked: 0.5, taken: 0 },
    ]);
    // Once its days have passed they're taken.
    expect(await occasionsOf(worker, "2026-07-20")).toMatchObject([
      { awaiting: 2, booked: 0, taken: 0.5 },
    ]);

    await approver.decideTimeOff(
      {
        id: first.id,
        workerId: worker.id,
        decision: "declined",
        reason: "No",
      },
      today,
    );
    await approver.cancelTimeOff({ id: second.id, workerId: worker.id }, today);

    expect(await occasionsOf(worker)).toMatchObject([
      { id: occasionId, awaiting: 0, booked: 0, taken: 0, standing: [] },
    ]);
  });

  it("keeps its setting whatever the Policy says next, takes nothing new once its Type counts another way, and still has its requests approved", async () => {
    const type = await team.offered("Fixed leave", "leave", perOccasion());
    const worker = await team.aWorker();
    const first = await asked(worker, { typeId: type.id, newOccasion });
    const occasionId = first.occasionId!;
    const [made] = await occasionsOf(worker);

    // Still per Occasion, but in weeks: what's there counts in days.
    await set(
      type.id,
      perOccasion({
        unit: "weeks",
        gives: { allowance: 1, deadline: null, mostBlocks: null },
      }),
    );
    const second = await asked(worker, {
      typeId: type.id,
      occasionId,
      firstDay: "2026-07-10",
      lastDay: "2026-07-13",
    });
    expect(second).toMatchObject({ unit: "days", days: 2 });

    await set(type.id, annualSettings);
    expect(
      await ask(worker, {
        typeId: type.id,
        occasionId,
        firstDay: "2026-07-20",
        lastDay: "2026-07-20",
      }),
    ).toEqual({ ok: false, failure: "notPerOccasion" });
    await team.approved(worker, first.id, today);

    const [after] = await occasionsOf(worker);
    expect(after!.setting).toEqual(made!.setting);
    expect(after).toMatchObject({ booked: 2, awaiting: 2 });
    // And the Type's Balance, now it has one, holds none of it.
    expect(
      await approver.standingDays(worker.id, "2026-01-01", "2026-12-31", today),
    ).toEqual([]);
  });

  it("keeps the Deadline and most Blocks its Policy had when it was made, and one made before there were any has neither", async () => {
    const gives = {
      allowance: 2,
      deadline: { by: "finish", count: 56, unit: "weeks" },
      mostBlocks: 2,
    } as const;
    const type = await team.offered(
      "Parental bereavement leave",
      "leave",
      perOccasion({ unit: "weeks", gives }),
    );
    const worker = await team.aWorker();
    const first = await asked(worker, { typeId: type.id, newOccasion });
    await set(
      type.id,
      perOccasion({
        unit: "weeks",
        gives: { ...gives, deadline: null, mostBlocks: null },
      }),
    );
    const givenIn = async () => (await occasionsOf(worker))[0]!.setting.gives;

    expect(await givenIn()).toEqual(gives);

    // As one made before this has it: none of the columns written.
    await db
      .updateTable("occasions")
      .set({
        deadlineBy: null,
        deadlineCount: null,
        deadlineUnit: null,
        mostBlocks: null,
      })
      .where("id", "=", first.occasionId)
      .execute();
    expect(await givenIn()).toEqual({
      allowance: 2,
      deadline: null,
      mostBlocks: null,
    });
  });

  it("takes late leave and more Blocks than usual, announcing nothing of either", async () => {
    const type = await team.offered(
      "Strict leave",
      "leave",
      perOccasion({
        gives: {
          allowance: 5,
          deadline: { by: "start", count: 1, unit: "weeks" },
          mostBlocks: 1,
        },
      }),
    );
    const worker = await team.aWorker();
    const { occasionId } = await asked(worker, {
      typeId: type.id,
      newOccasion,
    });
    await asked(worker, {
      typeId: type.id,
      occasionId: occasionId!,
      firstDay: "2026-07-14",
      lastDay: "2026-07-14",
    });

    expect(await occasionsOf(worker)).toMatchObject([{ awaiting: 3 }]);
    expect(publisher.published).toHaveLength(2);
    expect(JSON.stringify(publisher.published)).not.toMatch(
      /deadline|blocks|late|lapse/i,
    );
  });

  it("counts hours in minutes", async () => {
    const worker = await team.aWorker();
    await asked(worker, {
      typeId: hourly.id,
      newOccasion,
      endsMorning: true,
    });
    expect(await occasionsOf(worker)).toMatchObject([
      {
        setting: {
          gives: { allowance: 960, deadline: null, mostBlocks: null },
        },
        awaiting: 720,
      },
    ]);
  });
});

describe("in weeks", () => {
  it("counts every calendar day, has no Half days, and no Recount touches it", async () => {
    const worker = await team.aWorker();
    const span = { firstDay: "2026-07-10", lastDay: "2026-07-16" };
    expect(
      await ask(worker, {
        typeId: caring.id,
        newOccasion,
        ...span,
        startsAfternoon: true,
      }),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    const added = await asked(worker, {
      typeId: caring.id,
      newOccasion,
      ...span,
    });
    expect(added).toMatchObject({ unit: "weeks", days: 7 });

    const moved = {
      ...span,
      id: added.id,
      workerId: worker.id,
      lastDay: "2026-07-19",
      startsAfternoon: false,
    };
    const own = team.timeOffOf(worker, publisher);
    expect(
      await own.changeOwnTimeOff({ ...moved, endsMorning: true }, today),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(
      await own.changeOwnTimeOff({ ...moved, endsMorning: false }, today),
    ).toMatchObject({ ok: true, value: { days: 10 } });

    await db
      .transaction()
      .execute((trx) => recount(trx, [worker.id], today, "Holiday changed"));
    expect(await occasionsOf(worker)).toMatchObject([{ awaiting: 10 }]);
  });
});

describe("in calendar days", () => {
  const recounted = (worker: Worker, cause: string) =>
    db
      .transaction()
      .execute((trx) => recount(trx, [worker.id], today, cause as never));

  it("counts every day, a weekend alone too, has no Half days, and no Recount touches it", async () => {
    const worker = await team.aWorker();
    // Friday 10 to Friday 24 July.
    const span = { firstDay: "2026-07-10", lastDay: "2026-07-24" };
    const forMarriage = { typeId: marriage.id, newOccasion };
    for (const half of [{ startsAfternoon: true }, { endsMorning: true }]) {
      expect(await ask(worker, { ...forMarriage, ...span, ...half })).toEqual({
        ok: false,
        failure: "noHalfDays",
      });
    }
    const added = await asked(worker, { ...forMarriage, ...span });
    expect(added).toMatchObject({ unit: "calendarDays", days: 15 });
    // Saturday 1 and Sunday 2 August.
    expect(
      await asked(worker, {
        ...forMarriage,
        firstDay: "2026-08-01",
        lastDay: "2026-08-02",
      }),
    ).toMatchObject({ unit: "calendarDays", days: 2 });

    const moved = {
      ...span,
      id: added.id,
      workerId: worker.id,
      startsAfternoon: false,
      endsMorning: false,
    };
    const own = team.timeOffOf(worker, publisher);
    expect(
      await own.changeOwnTimeOff({ ...moved, endsMorning: true }, today),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(
      await own.changeOwnTimeOff({ ...moved, lastDay: "2026-07-26" }, today),
    ).toMatchObject({ ok: true, value: { days: 17 } });

    await recounted(worker, "Holiday changed");
    expect(await occasionsOf(worker)).toMatchObject([
      {
        setting: {
          unit: "calendarDays",
          proRate: false,
          gives: { allowance: 15, deadline: null, mostBlocks: null },
        },
        awaiting: 17,
      },
      { awaiting: 2 },
    ]);
  });

  it("isn't counted again when a Working pattern is added over days gone", async () => {
    const worker = await team.aWorker();
    await asked(
      worker,
      {
        typeId: marriage.id,
        newOccasion,
        firstDay: "2026-06-01",
        lastDay: "2026-06-07",
      },
      { recording: true },
    );
    const patterns = createWorkingPatternsData(db, alice, publisher);
    const added = await patterns.addPattern(
      {
        workerId: worker.id,
        from: "2026-05-25",
        weeks: 1,
        minutes: [480, 480, 0, 0, 0, 0, 0],
      },
      today,
    );

    expect(added.ok).toBe(true);
    expect(await occasionsOf(worker)).toMatchObject([{ taken: 7 }]);
  });

  it("says so in its Events, their before included", async () => {
    const worker = await team.aWorker();
    const { id } = await asked(worker, {
      typeId: marriage.id,
      newOccasion,
      firstDay: "2026-07-10",
      lastDay: "2026-07-24",
    });
    await team.timeOffOf(worker, publisher).changeOwnTimeOff(
      {
        id,
        workerId: worker.id,
        firstDay: "2026-07-10",
        lastDay: "2026-07-23",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );

    expect(publisher.published).toMatchObject([
      { detail: { timeOff: { days: 15 }, unit: "calendarDays" } },
      {
        detail: {
          timeOff: { days: 14 },
          unit: "calendarDays",
          before: { days: 15 },
        },
      },
    ]);
    for (const { detailType, detail } of publisher.published) {
      expect(
        timeOffDetail.safeParse(detail).success,
        `${detailType} is taken`,
      ).toBe(true);
    }
  });

  it("counts Open Absence each day, whatever day it is", async () => {
    const type = await team.offered(
      "Calendar absence",
      "absence",
      perOccasion(
        {
          unit: "calendarDays",
          gives: { allowance: 15, deadline: null, mostBlocks: null },
        },
        { approval: false },
      ),
    );
    const worker = await team.aWorker();
    const own = team.timeOffOf(worker, publisher);
    const open = {
      workerId: worker.id,
      typeId: type.id,
      firstDay: "2026-06-11",
      newOccasion,
    };
    expect(
      await own.addOpenAbsence({ ...open, startsAfternoon: true }, today),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    const added = await own.addOpenAbsence(
      { ...open, startsAfternoon: false },
      today,
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);

    // Thursday 11 to Sunday 21 June, Working days or not.
    expect(await occasionsOf(worker, "2026-06-21")).toMatchObject([
      { taken: 10, booked: 1 },
    ]);
    const end = {
      id: added.value.id,
      workerId: worker.id,
      lastDay: "2026-06-21",
    };
    expect(
      await own.endOpenAbsence({ ...end, endsMorning: true }, "2026-06-22"),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(
      await own.endOpenAbsence({ ...end, endsMorning: false }, "2026-06-22"),
    ).toMatchObject({ ok: true, value: { days: 11, unit: "calendarDays" } });
  });
});

describe("Open Absence for an Occasion", () => {
  const open = (worker: Worker, typeId: string, more = {}) =>
    team.timeOffOf(worker, publisher).addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay: "2026-06-11",
        startsAfternoon: false,
        newOccasion,
        ...more,
      },
      today,
    );

  it("counts against it as its days pass, and never in a Leave year's Balance", async () => {
    const worker = await team.aWorker();
    const added = await open(worker, injury.id);
    expect(added).toMatchObject({ ok: true, value: { occasionId: ulid } });

    // Thursday 11 June to Monday 22 June, 8 Working days, today's still to
    // come until it's gone, as any Balance counts it.
    const later = "2026-06-22";
    expect(await occasionsOf(worker, later)).toMatchObject([
      { taken: 7, booked: 1 },
    ]);
    const days = await approver.occasionDays(
      worker.id,
      "2026-01-01",
      "2026-12-31",
      later,
    );
    expect(days).toHaveLength(8);
    expect(days.every(({ unit }) => unit === "days")).toBe(true);
    expect(
      await approver.standingDays(worker.id, "2026-01-01", "2026-12-31", later),
    ).toEqual([]);
  });

  it("in weeks counts every calendar day, ended or not, with no Half days", async () => {
    const worker = await team.aWorker();
    expect(
      await open(worker, injuryWeeks.id, { startsAfternoon: true }),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(await occasionsOf(worker)).toEqual([]);
    const added = await open(worker, injuryWeeks.id);
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);

    const later = "2026-06-22";
    expect(await occasionsOf(worker, later)).toMatchObject([
      { taken: 11, booked: 1 },
    ]);
    await db
      .transaction()
      .execute((trx) => recount(trx, [worker.id], later, "Holiday changed"));
    expect(await occasionsOf(worker, later)).toMatchObject([
      { taken: 11, booked: 1 },
    ]);

    const own = team.timeOffOf(worker, publisher);
    const end = { id: added.value.id, workerId: worker.id };
    expect(
      await own.endOpenAbsence(
        { ...end, lastDay: "2026-06-21", endsMorning: true },
        later,
      ),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(
      await own.endOpenAbsence(
        { ...end, lastDay: "2026-06-21", endsMorning: false },
        later,
      ),
    ).toMatchObject({ ok: true, value: { days: 11, unit: "weeks" } });
    expect(await occasionsOf(worker, later)).toMatchObject([{ taken: 11 }]);
  });

  it("corrected to start later, keeps its Occasion and unit", async () => {
    const worker = await team.aWorker();
    const added = await open(worker, injuryWeeks.id);
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
    const input = {
      id: added.value.id,
      workerId: worker.id,
      firstDay: "2026-06-13",
    };
    expect(
      await approver.correctOpenAbsence(
        { ...input, startsAfternoon: true },
        today,
      ),
    ).toEqual({ ok: false, failure: "noHalfDays" });
    expect(
      (
        await approver.correctOpenAbsence(
          { ...input, startsAfternoon: false },
          today,
        )
      ).ok,
    ).toBe(true);
    // Saturday 13 to Monday 15 June.
    expect(await occasionsOf(worker)).toMatchObject([{ taken: 2, booked: 1 }]);
  });
});

describe("what leaves Time", () => {
  it("is nothing of an Occasion: not in an Event or its before, a Team read, a clash, who's off or an export", async () => {
    const [account] = await db
      .selectFrom("accountCopies")
      .select("id")
      .limit(1)
      .execute();
    const [worker, colleague] = [await team.aWorker(), await team.aWorker()];
    await db
      .updateTable("workerCopies")
      .set({ accountId: account!.id })
      .where("id", "in", [worker.id, colleague.id])
      .execute();
    const own = team.timeOffOf(worker, publisher);

    const added = await asked(worker, { typeId: bereavement.id, newOccasion });
    const inWeeks = await asked(worker, {
      typeId: caring.id,
      newOccasion,
      firstDay: "2026-08-03",
      lastDay: "2026-08-09",
    });
    for (const { id } of [added, inWeeks]) {
      await own.changeOwnTimeOff(
        {
          id,
          workerId: worker.id,
          firstDay: id === added.id ? "2026-07-06" : "2026-08-02",
          lastDay: id === added.id ? "2026-07-08" : "2026-08-09",
          startsAfternoon: false,
          endsMorning: false,
        },
        today,
      );
    }
    const opened = await own.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: injury.id,
        firstDay: "2026-06-11",
        startsAfternoon: false,
        newOccasion,
      },
      today,
    );
    if (!opened.ok) throw new Error(`Refused: ${JSON.stringify(opened)}`);
    await own.endOpenAbsence(
      {
        id: opened.value.id,
        workerId: worker.id,
        lastDay: "2026-06-12",
        endsMorning: false,
      },
      today,
    );
    await team.approved(worker, added.id, today);
    await approver.cancelTimeOff({ id: added.id, workerId: worker.id }, today);
    const outbox = await db.selectFrom("outbox").selectAll().execute();

    const managed = [worker.id];
    const reads = {
      events: publisher.published,
      outbox,
      off: await approver.offAmong(managed, "2026-06-01", "2026-08-31", today),
      clashes: await approver.accountClashes(
        colleague.id,
        ["2026-08-05"],
        today,
      ),
      team: await approver.teamLeave(
        { managed, owned: [] },
        { toDecide: true },
        { page: 1, size: 20 },
      ),
      rows: await createTimesheetData(db, alice, memoryPublisher()).exportRows({
        workerId: worker.id,
        from: "2026-06-01",
        to: "2026-08-31",
      }),
    };

    // Each has the Time off in it, so what follows says something.
    expect(publisher.published.length).toBeGreaterThanOrEqual(6);
    expect(reads.off.length).toBeGreaterThan(0);
    expect(reads.clashes!.others).toHaveLength(1);
    expect(reads.team.leave).toHaveLength(1);
    const said = JSON.stringify(reads);
    expect(said).not.toContain(secret);
    expect(said).not.toMatch(/occasion/i);
    const occasions = await occasionsOf(worker);
    expect(occasions).toHaveLength(3);
    for (const { id } of occasions) expect(said).not.toContain(id);
  });

  it("gives its History for its own Worker alone", async () => {
    const [worker, other] = [await team.aWorker(), await team.aWorker()];
    const { occasionId } = await asked(worker, {
      typeId: bereavement.id,
      newOccasion,
    });
    expect(
      await approver.occasionHistory(other.id, occasionId!),
    ).toBeUndefined();
    expect(await occasionsOf(other)).toEqual([]);
  });
});

// Last, as it drops every case's Occasions.
describe("the migration", () => {
  it("is undone and made again, leaving Time off in place", async () => {
    // With the migrations that build on it, the latest undone first.
    const later =
      migrations["2026123410_add_occasion_deadlines_and_most_blocks"]!;
    const migration = migrations["2026123390_create_occasions"]!;
    const adjustments = migrations["2026123430_create_occasion_adjustments"]!;
    const count = () =>
      db
        .selectFrom("timeOff")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
    const before = await count();

    await adjustments.down!(team.owner);
    await later.down!(team.owner);
    await migration.down!(team.owner);
    expect(await count()).toEqual(before);
    await migration.up(team.owner);
    await later.up(team.owner);
    await adjustments.up(team.owner);

    expect(await count()).toEqual(before);
    expect(await db.selectFrom("occasions").select("id").execute()).toEqual([]);
  });
});
