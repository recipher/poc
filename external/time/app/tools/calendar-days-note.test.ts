// @vitest-environment node
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { addDays } from "../lib/days.ts";
import {
  type Counting,
  noCarryOver,
  type PerLeaveYear,
} from "../lib/policies.ts";
import {
  leaveOnly,
  resultOf,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import tools from "./tools.json";

// What a result's `note` says of leave in calendar days (ADR 0119): only
// where the result holds some, and never in a Tool's description, which the
// model reads whatever is asked. Each case has a Country to itself, whose
// Policy alone offers its Types.

const team = await toolFixtures();
const today = "2026-06-15";

const rule =
  "Say \"calendar days\", and which don't count (`daysNotCounted`): all others do, weekends too. Never convert them, add them to working days or write one number for both, even to say they can't be added.";

const inWorkingDays: PerLeaveYear = {
  per: "leaveYear",
  unit: "days",
  allowance: 30,
  carryOver: noCarryOver,
};
const inCalendarDays: PerLeaveYear = { ...inWorkingDays, unit: "calendarDays" };
const eachTime: Counting = {
  per: "occasion",
  unit: "calendarDays",
  proRate: false,
  gives: { allowance: 15, deadline: null, mostBlocks: null },
};

/** A Worker in `country`, whose Policy offers a Type for each of `counted`. */
async function offeredIn(country: Country, ...counted: Counting[]) {
  const policy = await team.policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!policy.ok) throw new Error(`${country}'s Policy was refused`);
  const typeIds: string[] = [];
  for (const [index, counting] of counted.entries()) {
    const type = await team.policies.addType({
      name: `${country} ${index}`,
      family: "leave",
    });
    if (!type.ok) throw new Error("The Type was refused");
    typeIds.push(type.value.id);
    await team.policies.setPolicyType(
      policy.value.id,
      type.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting,
      },
      setUpDay,
    );
  }
  const worker = await team.aWorker();
  await team.owner
    .updateTable("workerCopies")
    .set({ country })
    .where("id", "=", worker.id)
    .execute();
  return { worker, typeIds };
}

const week = { firstDay: "2026-07-06", lastDay: "2026-07-12" };

/** The note of each Tool that gives leave. */
async function notesOf(worker: Worker) {
  const as = team.toolsFor([worker], today);
  const noteOf = async (ran: Parameters<typeof resultOf>[0]) =>
    (await resultOf<{ note?: string }>(ran)).note;
  return {
    get_my_time_off: await noteOf(
      team.toolsForOwner(worker, today).run("get_my_time_off", {}),
    ),
    get_worker_leave: await noteOf(
      as.run("get_worker_leave", { worker: worker.id }),
    ),
    find_team_leave: await noteOf(
      as.run("find_team_leave", { from: week.firstDay, to: week.lastDay }),
    ),
    find_leave_requests: await noteOf(as.run("find_leave_requests", {})),
  };
}

describe("the note on leave in calendar days", () => {
  it("says never to add them to Working days, wherever a Tool gives some", async () => {
    const { worker, typeIds } = await offeredIn(
      "NL",
      inCalendarDays,
      inWorkingDays,
    );
    await team.added(worker, { typeId: typeIds[0]!, ...week }, today);

    expect(await notesOf(worker)).toEqual({
      get_my_time_off: rule,
      get_worker_leave: `${leaveOnly} ${rule}`,
      find_team_leave: `${leaveOnly} ${rule}`,
      find_leave_requests: `${leaveOnly} ${rule}`,
    });
  });

  it("is on no result with Working days alone", async () => {
    const { worker, typeIds } = await offeredIn("BE", inWorkingDays);
    await team.added(worker, { typeId: typeIds[0]!, ...week }, today);

    expect(await notesOf(worker)).toEqual({
      get_my_time_off: undefined,
      get_worker_leave: leaveOnly,
      find_team_leave: leaveOnly,
      find_leave_requests: leaveOnly,
    });
  });

  it("goes by what a list gives, not by what else its Workers may take", async () => {
    const { worker, typeIds } = await offeredIn(
      "FR",
      inCalendarDays,
      inWorkingDays,
    );
    await team.added(worker, { typeId: typeIds[1]!, ...week }, today);

    expect(await notesOf(worker)).toEqual({
      get_my_time_off: rule,
      get_worker_leave: `${leaveOnly} ${rule}`,
      find_team_leave: leaveOnly,
      find_leave_requests: leaveOnly,
    });
  });

  it("is there for a Type with no Balance", async () => {
    const { worker } = await offeredIn("DE", {
      per: "none",
      unit: "calendarDays",
    });

    expect(await notesOf(worker)).toMatchObject({
      get_my_time_off: rule,
      get_worker_leave: `${leaveOnly} ${rule}`,
    });
  });

  it("is there for what a Type gives each time, which only the User's own Time off says", async () => {
    const { worker } = await offeredIn("ES", eachTime);

    expect(await notesOf(worker)).toMatchObject({
      get_my_time_off: rule,
      get_worker_leave: leaveOnly,
    });
  });

  it("never tells an Approver of leave for an Arrival, which its Worker's own result has", async () => {
    const { worker, typeIds } = await offeredIn("IT", {
      per: "arrival",
      unit: "weeks",
      allowance: 2,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    });
    await team.added(
      worker,
      {
        typeId: typeIds[0]!,
        ...week,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-01" },
      },
      today,
    );

    expect(await notesOf(worker)).toEqual({
      get_my_time_off: rule,
      get_worker_leave: leaveOnly,
      find_team_leave: leaveOnly,
      find_leave_requests: leaveOnly,
    });
  });

  it("stays when Balances are cut for the result to fit", async () => {
    const { worker, typeIds } = await offeredIn("PT", eachTime);
    for (let day = 0; day < 90; day += 1) {
      const date = addDays("2026-01-02", day);
      await team.added(
        worker,
        {
          typeId: typeIds[0]!,
          firstDay: date,
          lastDay: date,
          newOccasion: { date },
        },
        today,
      );
    }

    const { note, balances } = await resultOf<{
      note?: string;
      balances: { total: number; items: unknown[] };
    }>(team.toolsForOwner(worker, today).run("get_my_time_off", {}));

    expect(balances.items.length).toBeLessThan(balances.total);
    expect(note).toContain(rule);
    expect(note).toContain(
      `Only ${balances.items.length} of the ${balances.total} Balances are listed`,
    );
  });

  it("is in no Tool's description", () => {
    for (const { name, description } of tools.tools) {
      expect(description, name).not.toContain("add them to working days");
    }
  });
});
