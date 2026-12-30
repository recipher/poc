// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { timeOffAwaitingApprovalDetail, type TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { decideAsShown } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { ApprovalStep, ApproverRoles } from "../lib/approval-steps.ts";
import { addDays, isoWeekdayOf } from "../lib/days.ts";
import { doesNotCount } from "../lib/policies.ts";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { remindApprovers } from "./approval-reminders.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});
const priya = person("Priya");
const wes = person("Wes");

const manager: ApproverRoles = {
  own: false,
  kinds: ["workforce_manager"],
  overrides: false,
};
const managerThenHr: ApprovalStep[] = [
  { approvers: [{ kind: "workforce_manager" }] },
  { approvers: [{ kind: "hr_manager" }] },
];

/** On Brightside Homes, on the default but where a test says. */
const kenji = seededWorkers.find(({ name }) => name === "Kenji Watanabe")!;
const as = (author: typeof priya) =>
  createTimeOffData(db, author, memoryPublisher<TimeEvent>());

let annual: string;
let sick: string;
/** The day the database says it is, on which each request is made. */
let made: string;
const after = (days: number) => addDays(made, days);

beforeAll(async () => {
  await owner
    .updateTable("workerCopies")
    .set({ leavingDate: null })
    .where("id", "=", kenji.id)
    .execute();
  // The days asked for go by the real clock: none may fall on a Holiday.
  await owner
    .updateTable("holidayCountryYears")
    .set({ holidays: "[]" })
    .execute();
  await owner
    .updateTable("accountCopies")
    .set({ closures: "[]", workedHolidays: "[]" })
    .execute();
  const policies = createPoliciesData(db, priya, memoryPublisher());
  const { id } = await policies.defaultPolicy();
  const typeOf = async (name: string, family: "leave" | "absence") => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      id,
      added.value.id,
      { approval: true, backdating: "unlimited", counting: doesNotCount },
      setUpDay,
    );
    return added.value.id;
  };
  annual = await typeOf("Annual leave", "leave");
  sick = await typeOf("Sickness", "absence");
});

beforeEach(async () => {
  const { rows } = await sql<{ day: string }>`
    select to_char(now() at time zone 'UTC', 'YYYY-MM-DD') as day`.execute(db);
  made = rows[0]!.day;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await setApprovalWorkflow(owner, kenji.accountId!, null);
  await db.deleteFrom("outbox").execute();
  await owner.updateTable("timeOff").set({ state: "cancelled" }).execute();
});

/**
 * Asks for Time off, as the Worker, for the Monday to Tuesday from the
 * `days`th day from now, or the first Monday after.
 */
async function asked({ days = 100, typeId = annual } = {}) {
  let firstDay = after(days);
  while (isoWeekdayOf(firstDay) !== 1) firstDay = addDays(firstDay, 1);
  const added = await as(wes).addTimeOff(
    {
      workerId: kenji.id,
      typeId,
      firstDay,
      lastDay: addDays(firstDay, 1),
      startsAfternoon: false,
      endsMorning: false,
    },
    made,
  );
  if (!added.ok) throw new Error(added.failure);
  return { id: added.value.id, workerId: kenji.id, firstDay };
}
type Asked = Awaited<ReturnType<typeof asked>>;

const approve = async (request: Asked) => {
  const decided = await decideAsShown(
    as(priya),
    { ...pick(request), decision: "approved", roles: manager },
    made,
  );
  expect(decided).toMatchObject({ ok: true });
};
const pick = ({ id, workerId }: Asked) => ({ id, workerId });

/** Puts back when it reached its step, or, with none, when it was made. */
async function since({ id }: Asked, day: string, column = "atStepSince") {
  await owner
    .updateTable("timeOff")
    .set(
      column === "atStepSince"
        ? { atStepSince: new Date(`${day}T17:00:00Z`) }
        : { atStepSince: null, createdAt: new Date(`${day}T17:00:00Z`) },
    )
    .where("id", "=", id)
    .execute();
}

/** The reminders in the outbox, taking them out. */
async function takeReminders() {
  const rows = await db
    .deleteFrom("outbox")
    .where("detailType", "=", "Time off awaiting approval")
    .returning(["source", "detail"])
    .execute();
  return rows.map(({ source, detail }) => ({
    source,
    ...timeOffAwaitingApprovalDetail.parse(detail),
  }));
}
/** What each daily run from `from` to `to` sends, by its day. */
async function sentOver(from: string, to: string) {
  const sent: [string, string][] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    await remindApprovers(db, day);
    for (const { reminder } of await takeReminders())
      sent.push([day, reminder]);
  }
  return sent;
}

it("reminds of a request 3 days after it was made, then every 7", async () => {
  await asked();
  expect(await sentOver(made, after(25))).toEqual([
    [after(3), "usual"],
    [after(10), "usual"],
    [after(17), "usual"],
    [after(24), "usual"],
  ]);
});

it("sends one more 2 days before it starts, and the usual ones go on after", async () => {
  const request = await asked({ days: 20 });
  const start = request.firstDay;
  // The usual ones go 11 and 4 days before it, then 3 days after.
  await since(request, addDays(start, -14));
  expect(await sentOver(addDays(start, -14), addDays(start, 11))).toEqual([
    [addDays(start, -11), "usual"],
    [addDays(start, -4), "usual"],
    [addDays(start, -2), "before_start"],
    [addDays(start, 3), "usual"],
    [addDays(start, 10), "usual"],
  ]);
});

it("sends no more before it starts where one went the day before", async () => {
  const request = await asked({ days: 20 });
  const start = request.firstDay;
  await since(request, addDays(start, -6));
  expect(await sentOver(addDays(start, -6), addDays(start, 5))).toEqual([
    [addDays(start, -3), "usual"],
    [addDays(start, 4), "usual"],
  ]);
});

it("sends one, not two, where both are due the same day", async () => {
  const request = await asked({ days: 20 });
  const start = request.firstDay;
  await since(request, addDays(start, -5));
  expect(await sentOver(addDays(start, -5), addDays(start, 6))).toEqual([
    [addDays(start, -2), "before_start"],
    [addDays(start, 5), "usual"],
  ]);
});

it("sends it the day after where that day's run was missed", async () => {
  const request = await asked({ days: 20 });
  const start = request.firstDay;
  await since(request, addDays(start, -4));
  expect(await sentOver(addDays(start, -1), addDays(start, -1))).toEqual([
    [addDays(start, -1), "before_start"],
  ]);
});

it("sends none before it starts for one that only got to its step since", async () => {
  const request = await asked({ days: 20 });
  const start = request.firstDay;
  await since(request, addDays(start, -2));
  expect(await sentOver(addDays(start, -1), start)).toEqual([]);
});

it("sends only the usual ones for one that has started", async () => {
  const request = await asked({ days: 0 });
  await since(request, request.firstDay);
  expect(
    await sentOver(request.firstDay, addDays(request.firstDay, 10)),
  ).toEqual([
    [addDays(request.firstDay, 3), "usual"],
    [addDays(request.firstDay, 10), "usual"],
  ]);
});

it("sends one for a request from before this that's over 3 days old, not those missed", async () => {
  const request = await asked();
  await since(request, after(-30), "createdAt");
  expect(await sentOver(made, after(8))).toEqual([
    [made, "usual"],
    [after(7), "usual"],
  ]);
});

it("sends nothing the second time it runs in a day, even at once", async () => {
  await asked();
  const runs = await Promise.all([
    remindApprovers(db, after(3)),
    remindApprovers(db, after(3)),
  ]);
  expect(runs.sort()).toEqual([0, 1]);
  expect(await remindApprovers(db, after(3))).toBe(0);
  expect(await takeReminders()).toHaveLength(1);
});

it("counts again from when it reaches another step, and tells of that step", async () => {
  await setApprovalWorkflow(owner, kenji.accountId!, managerThenHr);
  const request = await asked();
  await since(request, after(-4));
  await remindApprovers(db, made);
  expect(await takeReminders()).toMatchObject([
    { approval: { waitsFor: ["workforce_manager"], passedBy: [] } },
  ]);

  await approve(request);
  await remindApprovers(db, after(2));
  expect(await takeReminders()).toEqual([]);
  await remindApprovers(db, after(3));
  expect(await takeReminders()).toMatchObject([
    { approval: { waitsFor: ["hr_manager"], passedBy: [priya] } },
  ]);
  expect(await sentOver(after(4), after(10))).toEqual([[after(10), "usual"]]);
});

it("counts again from when it starts again", async () => {
  const request = await asked();
  await since(request, after(-4));
  expect(await sentOver(made, made)).toEqual([[made, "usual"]]);

  const { id, workerId, firstDay } = request;
  const changed = await as(wes).changeOwnTimeOff(
    {
      id,
      workerId,
      firstDay,
      lastDay: addDays(firstDay, 3),
      startsAfternoon: false,
      endsMorning: false,
    },
    made,
  );
  expect(changed).toMatchObject({ ok: true });
  expect(await sentOver(after(1), after(10))).toEqual([
    [after(3), "usual"],
    [after(10), "usual"],
  ]);
});

it("sends none once it's decided", async () => {
  const request = await asked();
  await approve(request);
  expect(await sentOver(made, after(4))).toEqual([]);
});

it("announces the request as it stands, by System, for Absence as for Leave", async () => {
  const request = await asked({ typeId: sick });
  await remindApprovers(db, after(3));
  const [reminder, ...rest] = await takeReminders();
  expect(rest).toEqual([]);
  expect(reminder).toEqual({
    source: "poc.time",
    id: expect.any(String),
    by: { id: "system", name: "System", email: "" },
    timeOff: expect.objectContaining({
      id: request.id,
      workerId: kenji.id,
      typeId: sick,
      state: "requested",
      firstDay: request.firstDay,
      lastDay: addDays(request.firstDay, 1),
      days: 2,
      version: 1,
    }),
    approval: {
      waitsFor: ["workforce_manager", "hr_manager", "account_owner", "hr_team"],
      passedBy: [],
    },
    reminder: "usual",
    workerName: "Kenji Watanabe",
    typeName: "Sickness",
    unit: "days",
  });
});

it("leaves the request and its History as they were", async () => {
  const { id, workerId } = await asked();
  const read = () => as(wes).ownTimeOff(workerId, id, made);
  const before = await read();
  expect(await remindApprovers(db, after(3))).toBe(1);
  expect(await read()).toEqual(before);
});

it("carries on past one that fails, then says so, and the next run sends it", async () => {
  const failing = await asked();
  await asked({ days: 120 });
  const refuse = (what: string) => sql.raw(what).execute(owner);
  await refuse(`alter table approval_reminders add constraint refused
    check (time_off_id <> '${failing.id}')`);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(remindApprovers(db, after(3))).rejects.toThrow(
      "Couldn't remind Approvers of 1 request, after 1 reminders: the next run reminds them.",
    );
  } finally {
    await refuse("alter table approval_reminders drop constraint refused");
  }
  expect(logged).toHaveBeenCalledWith(
    `Couldn't remind Approvers of request ${failing.id}`,
    expect.anything(),
  );
  await takeReminders();
  await remindApprovers(db, after(4));
  expect((await takeReminders()).map(({ timeOff }) => timeOff.id)).toEqual([
    failing.id,
  ]);
});
