// @vitest-environment node
import { type TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { OccasionCase } from "../lib/cases.ts";
import type { TypeSettings } from "../lib/policies.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

// Time off for an Occasion with a Case (ADR 0103): the Case picked and kept
// as it was, and that its name, the most private thing Time holds, leaves
// it for nobody but the Worker and their Approvers. Each case takes its own
// Worker, and those that change a list their own Type.

const team = await toolFixtures();
const { db, policies, approver, alice } = team;
/** A Monday. */
const today = "2026-06-15";
/** What it's for, unlike any other text here, to search output for. */
const secret = "Death of a parent-in-law";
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
const byCase = (
  cases: readonly OccasionCase[] = [
    aCase("Marriage", { allowance: 5 }),
    aCase(secret, {
      allowance: 3,
      deadline: { by: "start", count: 4, unit: "weeks" },
      mostBlocks: 1,
    }),
  ],
  approval = true,
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: { per: "occasion", unit: "days", proRate: false, gives: { cases } },
});
const oneAmount: TypeSettings = {
  ...byCase(),
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 8, deadline: null, mostBlocks: null },
  },
};

let family: { id: string };
let illness: { id: string };
let single: { id: string };
let publisher = memoryPublisher<TimeEvent>();

beforeAll(async () => {
  family = await team.offered("Family leave", "leave", byCase());
  illness = await team.offered("Illness", "absence", byCase(undefined, false));
  single = await team.offered("Bereavement leave", "leave", oneAmount);
});
beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

type Asked = Partial<NewTimeOff> & { typeId: string };

/** Asks for the Tuesday and Wednesday unless given. */
const ask = (worker: Worker, input: Asked) =>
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
  );
async function asked(worker: Worker, input: Asked) {
  const result = await ask(worker, input);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}
async function set(typeId: string, settings: TypeSettings) {
  const { id } = await policies.defaultPolicy();
  const done = await policies.setPolicyType(id, typeId, settings, setUpDay);
  if (!done.ok) throw new Error(`Refused: ${JSON.stringify(done)}`);
}
const occasionsOf = (worker: Worker) => approver.occasions(worker.id, today);
const newOccasion = { date, caseName: secret };
const fixed = {
  caseName: secret,
  gives: {
    allowance: 3,
    deadline: { by: "start", count: 4, unit: "weeks" },
    mostBlocks: 1,
  },
};

describe("a new Occasion of a Type with Cases", () => {
  it("fixes the Case picked, with its own settings", async () => {
    const worker = await team.aWorker();

    const { occasionId } = await asked(worker, {
      typeId: family.id,
      newOccasion,
    });

    expect(await occasionsOf(worker)).toMatchObject([
      { id: occasionId, date, setting: fixed, awaiting: 2 },
    ]);
    const history = await approver.occasionHistory(worker.id, occasionId!);
    expect(JSON.stringify(history)).toContain(secret);
  });

  it("is refused with none picked, one that isn't listed, or one where there's no list", async () => {
    const worker = await team.aWorker();
    const refused = async (input: Asked, failure: string) =>
      expect(await ask(worker, input)).toMatchObject({ ok: false, failure });

    await refused({ typeId: family.id, newOccasion: { date } }, "caseNeeded");
    await refused(
      { typeId: family.id, newOccasion: { date, caseName: "Moving home" } },
      "caseNotFound",
    );
    await refused({ typeId: single.id, newOccasion }, "caseNotFound");
    expect(await occasionsOf(worker)).toEqual([]);
  });

  it("is refused so for an Absence with no end yet too, and fixes the Case picked", async () => {
    const worker = await team.aWorker();
    const own = team.timeOffOf(worker, publisher);
    const input = {
      workerId: worker.id,
      typeId: illness.id,
      firstDay: "2026-06-11",
      startsAfternoon: false,
    };

    expect(
      await own.addOpenAbsence({ ...input, newOccasion: { date } }, today),
    ).toMatchObject({ ok: false, failure: "caseNeeded" });
    expect(
      (await own.addOpenAbsence({ ...input, newOccasion }, today)).ok,
    ).toBe(true);

    expect(await occasionsOf(worker)).toMatchObject([{ setting: fixed }]);
  });
});

describe("an Occasion already made", () => {
  it("keeps its Case's name and settings whatever becomes of the list, and takes more Time off", async () => {
    const type = await team.offered("Changing leave", "leave", byCase());
    const worker = await team.aWorker();
    const { occasionId } = await asked(worker, {
      typeId: type.id,
      newOccasion,
    });

    let day = 13;
    for (const settings of [
      byCase([aCase(secret, { allowance: 1 })]),
      byCase([aCase("Death of an in-law", { allowance: 10 })]),
      oneAmount,
    ]) {
      await set(type.id, settings);
      const firstDay = `2026-07-${day++}`;
      await asked(worker, {
        typeId: type.id,
        occasionId: occasionId!,
        firstDay,
        lastDay: firstDay,
      });
    }

    expect(await occasionsOf(worker)).toMatchObject([
      { setting: fixed, awaiting: 5 },
    ]);
  });
});

describe("a Case's name", () => {
  it("is in no Event, Notification, who's off, clash, Team read, export or Tool, but for the Worker's own Policy's list", async () => {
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

    const added = await asked(worker, { typeId: family.id, newOccasion });
    const waiting = await asked(worker, {
      typeId: family.id,
      newOccasion,
      firstDay: "2026-08-04",
      lastDay: "2026-08-05",
    });
    await own.changeOwnTimeOff(
      {
        id: added.id,
        workerId: worker.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-08",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    const opened = await own.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: illness.id,
        firstDay: "2026-06-11",
        startsAfternoon: false,
        newOccasion,
      },
      today,
    );
    if (!opened.ok) throw new Error(`Refused: ${JSON.stringify(opened)}`);
    await team.approved(worker, added.id, today);
    await approver.cancelTimeOff({ id: added.id, workerId: worker.id }, today);

    const managed = [worker.id];
    const tools = team.toolsFor([worker], today);
    const reads = {
      // What Notifications are written from.
      events: publisher.published,
      outbox: await db.selectFrom("outbox").selectAll().execute(),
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
      found: await resultOf(
        tools.run("find_team_leave", { from: "2026-08-03", to: "2026-08-14" }),
      ),
      requests: await resultOf(tools.run("find_leave_requests", {})),
      workers: await resultOf(
        tools.run("get_worker_leave", { worker: worker.id }),
      ),
      mine: await resultOf(
        team.toolsForOwner(worker, today).run("get_my_time_off", {}),
      ),
    };

    // Each has the Time off in it, so what follows says something.
    expect(publisher.published.length).toBeGreaterThanOrEqual(4);
    expect(reads.off.length).toBeGreaterThan(0);
    // The leave asked for, and the Illness with no end yet.
    expect(reads.clashes!.others).toHaveLength(2);
    expect(reads.team.leave).toHaveLength(1);
    expect(JSON.stringify([reads.found, reads.requests])).toContain(waiting.id);
    expect(JSON.stringify([reads.workers, reads.mine])).toContain(family.id);
    // What their Policy lists is their own to hear, on the Type alone: it
    // says nothing of what has happened to them.
    const { types, ...rest } = reads.mine;
    expect(JSON.stringify(types)).toContain(secret);
    const said = JSON.stringify({ ...reads, mine: rest });
    expect(said).not.toContain(secret);
    expect(said).not.toContain("in-law");
    expect(said).not.toMatch(/occasion|case_?name|\bcase\b/i);
  });

  it("is read for no other Worker", async () => {
    const [worker, other] = [await team.aWorker(), await team.aWorker()];
    const { occasionId } = await asked(worker, {
      typeId: family.id,
      newOccasion,
    });

    expect(await occasionsOf(other)).toEqual([]);
    expect(
      await approver.occasionHistory(other.id, occasionId!),
    ).toBeUndefined();
  });
});
