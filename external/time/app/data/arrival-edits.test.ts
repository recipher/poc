// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { ArrivalFacts } from "../lib/arrivals.ts";
import type { ArrivalSetting, TypeSettings } from "../lib/policies.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom", email: "tom@example.com" };

const policies = createPoliciesData(db, alice, memoryPublisher());
let publisher = memoryPublisher<TimeEvent>();
const asWorker = (name: string) =>
  createTimeOffData(
    db,
    { id: `auth0|${name}`, name, email: `${name}@example.com` },
    publisher,
  );
const asApprover = () => createTimeOffData(db, tom, publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

const unused = seededWorkers.filter(
  ({ name, leavingDate, startDate }) =>
    !["Sanne Visser", "Kenji Watanabe"].includes(name) &&
    leavingDate === null &&
    startDate < "2026-01-01",
);
let next = 0;
const aWorker = () => unused[(next += 1) + 10]!;

const maternitySetting: ArrivalSetting = {
  unit: "weeks",
  allowance: 52,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
  mostBlocks: 1,
};
const perArrival = (setting: ArrivalSetting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "arrival", ...setting },
});

let maternity: { id: string };

beforeAll(async () => {
  const defaultPolicy = (await policies.defaultPolicy()).id;
  const added = await policies.addType({
    name: "Maternity leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("refused");
  maternity = added.value;
  await policies.setPolicyType(
    defaultPolicy,
    maternity.id,
    perArrival(maternitySetting),
    setUpDay,
  );
});

const today = "2027-03-17";
const due: ArrivalFacts = {
  kind: "birth",
  children: 1,
  expectedDate: "2027-03-10",
  actualDate: null,
};

const ask = (
  workerId: string,
  firstDay: string,
  lastDay: string,
  arrival: Pick<NewTimeOff, "arrivalId" | "newArrival" | "arrivalEdit">,
): NewTimeOff => ({
  workerId,
  typeId: maternity.id,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...arrival,
});

/** A Worker with an Arrival due 10 Mar 2027 and 2 weeks from 1 March. */
async function withArrival() {
  const worker = aWorker();
  const data = asWorker(worker.name);
  const result = await data.addTimeOff(
    ask(worker.id, "2027-03-01", "2027-03-14", {
      newArrival: { kind: "birth", children: 1, expectedDate: "2027-03-10" },
    }),
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return { worker, data, leave: result.value, id: result.value.arrivalId! };
}

const changesOf = async (id: string) =>
  (await readHistory(db, { record: "arrival", id })).changes;

describe("the Worker editing their Arrival", () => {
  it("moves its Window both ways, reworking its figures by the setting it fixed, as one Change", async () => {
    const { worker, data, id } = await withArrival();

    expect(
      await data.editArrival(
        { id, workerId: worker.id, ...due, expectedDate: "2027-05-05" },
        "worker",
        today,
      ),
    ).toMatchObject({ ok: true });
    const [arrival] = await data.arrivals(worker.id, today);
    expect(arrival).toMatchObject({
      expectedDate: "2027-05-05",
      version: 2,
      types: [{ setting: maternitySetting, counted: 14 }],
    });
    // Its Window now opens on 17 Feb 2027, so days before are refused.
    expect(
      await data.addTimeOff(
        ask(worker.id, "2027-02-01", "2027-02-07", { arrivalId: id }),
        today,
      ),
    ).toMatchObject({
      ok: false,
      failure: "outsideWindow",
      window: { first: "2027-02-17" },
    });
    await data.editArrival(
      { id, workerId: worker.id, ...due, expectedDate: "2027-03-31" },
      "worker",
      today,
    );
    expect(
      await data.addTimeOff(
        ask(worker.id, "2027-01-18", "2027-01-24", { arrivalId: id }),
        today,
      ),
    ).toMatchObject({ ok: true });

    const changes = await changesOf(id);
    expect(changes).toHaveLength(3);
    expect(changes[1]).toMatchObject({
      kind: "edited",
      by: { name: worker.name },
      before: { expectedDate: "2027-03-10" },
      after: { expectedDate: "2027-05-05" },
    });
  });

  it("keeps Time off a moved Window leaves outside, still counting", async () => {
    const { worker, data, id } = await withArrival();
    // Due 1 July, its Window opens 15 April, after all of it.
    await data.editArrival(
      { id, workerId: worker.id, ...due, expectedDate: "2027-07-01" },
      "worker",
      today,
    );
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      shown: true,
      types: [{ counted: 14, standing: [{ firstDay: "2027-03-01" }] }],
    });
  });

  it("puts the actual date in once, never in the future, and then may edit no more", async () => {
    const { worker, data, id } = await withArrival();

    expect(
      await data.editArrival(
        { id, workerId: worker.id, ...due, actualDate: "2027-03-18" },
        "worker",
        today,
      ),
    ).toEqual({ ok: false, failure: "actualInFuture" });
    expect(
      await data.editArrival(
        { id, workerId: worker.id, ...due, actualDate: "2027-03-08" },
        "worker",
        today,
      ),
    ).toMatchObject({ ok: true });
    expect(
      await data.editArrival(
        { id, workerId: worker.id, ...due, actualDate: "2027-03-09" },
        "worker",
        today,
      ),
    ).toEqual({ ok: false, failure: "notAllowed" });
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      actualDate: "2027-03-08",
    });
  });

  it("says when nothing changes, and adds no Change", async () => {
    const { worker, data, id } = await withArrival();
    expect(
      await data.editArrival(
        { id, workerId: worker.id, ...due },
        "worker",
        today,
      ),
    ).toEqual({ ok: false, failure: "unchanged" });
    expect(await changesOf(id)).toHaveLength(1);
  });

  it("finds no Arrival of another Worker's", async () => {
    const { id } = await withArrival();
    const other = aWorker();
    expect(
      await asWorker(other.name).editArrival(
        { id, workerId: other.id, ...due, children: 2 },
        "worker",
        today,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("an Approver editing an Arrival", () => {
  it("changes it after the actual date is in, and takes that date away, its Change keeping the old one", async () => {
    const { worker, data, id } = await withArrival();
    await data.editArrival(
      { id, workerId: worker.id, ...due, actualDate: "2027-03-08" },
      "worker",
      today,
    );
    const approver = asApprover();

    expect(
      await approver.editArrival(
        { id, workerId: worker.id, ...due, children: 2, actualDate: null },
        "approver",
        today,
      ),
    ).toMatchObject({ ok: true });
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      children: 2,
      actualDate: null,
    });
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      by: { name: "Tom" },
      before: { children: 1, actualDate: "2027-03-08" },
      after: { children: 2, actualDate: null },
    });
  });
});

describe("leave for a child who came 2 weeks late", () => {
  /** Due 10 Mar 2027 and born on the 24th: 11 weeks before is 23 Dec 2026. */
  async function bornLate() {
    const arrival = await withArrival();
    const born = await arrival.data.editArrival(
      {
        id: arrival.id,
        workerId: arrival.worker.id,
        ...due,
        actualDate: "2027-03-24",
      },
      "worker",
      "2027-03-24",
    );
    if (!born.ok) throw new Error(`Refused: ${JSON.stringify(born)}`);
    return arrival;
  }

  it("may be asked for from the first day it could start, and no sooner", async () => {
    const { worker, data, id } = await bornLate();

    expect(
      await data.addTimeOff(
        ask(worker.id, "2026-12-22", "2027-01-05", { arrivalId: id }),
        "2027-03-24",
      ),
    ).toMatchObject({
      ok: false,
      failure: "outsideWindow",
      window: { first: "2026-12-23", last: "2028-03-23" },
    });
    expect(
      await data.addTimeOff(
        ask(worker.id, "2026-12-23", "2027-01-05", { arrivalId: id }),
        "2027-03-24",
      ),
    ).toMatchObject({ ok: true, value: { firstDay: "2026-12-23" } });
  });

  it("is recorded from that day by an Approver", async () => {
    const { worker, id } = await bornLate();

    expect(
      await asApprover().addTimeOff(
        ask(worker.id, "2026-12-23", "2027-01-05", { arrivalId: id }),
        "2027-03-24",
        { recording: { roles: asWorkforceManager } },
      ),
    ).toMatchObject({
      ok: true,
      value: { firstDay: "2026-12-23", state: "approved" },
    });
  });

  it("is moved to that day by an Approver", async () => {
    const { worker, leave } = await bornLate();

    expect(
      await asApprover().correctTimeOff(
        {
          roles: asWorkforceManager,
          id: leave.id,
          workerId: worker.id,
          firstDay: "2026-12-23",
          lastDay: "2027-03-14",
          startsAfternoon: false,
          endsMorning: false,
        },
        "2027-03-24",
      ),
    ).toMatchObject({ ok: true, value: { firstDay: "2026-12-23" } });
  });
});

describe("an Archived Worker's Arrival", () => {
  it("is edited by nobody", async () => {
    const { worker, data, id } = await withArrival();
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", worker.id)
      .execute();

    for (const [who, role] of [
      [data, "worker"],
      [asApprover(), "approver"],
    ] as const) {
      expect(
        await who.editArrival(
          { id, workerId: worker.id, ...due, children: 2 },
          role,
          today,
        ),
      ).toEqual({ ok: false, failure: "workerArchived" });
    }
  });
});

describe("an edit announcing nothing", () => {
  it("sends no Event", async () => {
    const { worker, data, id } = await withArrival();
    publisher = memoryPublisher<TimeEvent>();
    await asWorker(worker.name).editArrival(
      { id, workerId: worker.id, ...due, actualDate: "2027-03-08" },
      "worker",
      today,
    );
    await data.editArrival(
      { id, workerId: worker.id, ...due, actualDate: "2027-03-09" },
      "worker",
      today,
    );
    expect(publisher.published).toEqual([]);
  });
});

describe("an Arrival's History", () => {
  it("is read while the Arrival is shown, and not once all its leave is cancelled", async () => {
    const { worker, data, id, leave } = await withArrival();
    await data.editArrival(
      { id, workerId: worker.id, ...due, children: 2 },
      "worker",
      today,
    );

    expect(await data.openedArrival(worker.id, id, today)).toMatchObject({
      arrival: { id, children: 2 },
      history: [{ kind: "edited", after: { children: 2 } }, { kind: "added" }],
    });
    await data.cancelOwnTimeOff({ id: leave.id, workerId: worker.id }, today);
    expect(await data.openedArrival(worker.id, id, today)).toBeUndefined();
    expect(
      await asWorker("other").openedArrival(aWorker().id, id, today),
    ).toBeUndefined();
  });
});

describe("an Arrival no longer shown, edited with a new request", () => {
  it("saves its details with the request, as one Change, by the dates edited", async () => {
    const { worker, data, id, leave } = await withArrival();
    await data.cancelOwnTimeOff({ id: leave.id, workerId: worker.id }, today);

    // Due 1 July now: its Window opens 15 April.
    const result = await data.addTimeOff(
      ask(worker.id, "2027-04-19", "2027-04-25", {
        arrivalId: id,
        arrivalEdit: { ...due, expectedDate: "2027-07-01", children: 2 },
      }),
      today,
    );
    expect(result).toMatchObject({ ok: true, value: { arrivalId: id } });
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      expectedDate: "2027-07-01",
      children: 2,
      shown: true,
    });
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      after: { expectedDate: "2027-07-01", children: 2 },
    });
  });

  it("refuses the request when the Worker may no longer edit it, saving nothing", async () => {
    const { worker, data, id, leave } = await withArrival();
    await data.editArrival(
      { id, workerId: worker.id, ...due, actualDate: "2027-03-08" },
      "worker",
      today,
    );
    await data.cancelOwnTimeOff({ id: leave.id, workerId: worker.id }, today);

    expect(
      await data.addTimeOff(
        ask(worker.id, "2027-04-19", "2027-04-25", {
          arrivalId: id,
          arrivalEdit: { ...due, actualDate: "2027-03-09" },
        }),
        today,
      ),
    ).toEqual({ ok: false, failure: "arrivalNotEditable" });
    // An Approver recording it may.
    expect(
      await asApprover().addTimeOff(
        ask(worker.id, "2027-04-19", "2027-04-25", {
          arrivalId: id,
          arrivalEdit: { ...due, actualDate: "2027-03-09" },
        }),
        today,
        { recording: { roles: asWorkforceManager } },
      ),
    ).toMatchObject({ ok: true });
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      actualDate: "2027-03-09",
    });
  });

  it("saves no details when the request is refused", async () => {
    const { worker, data, id, leave } = await withArrival();
    await data.cancelOwnTimeOff({ id: leave.id, workerId: worker.id }, today);

    expect(
      await data.addTimeOff(
        ask(worker.id, "2027-01-04", "2027-01-10", {
          arrivalId: id,
          arrivalEdit: { ...due, expectedDate: "2027-07-01" },
        }),
        today,
      ),
    ).toMatchObject({ ok: false, failure: "outsideWindow" });
    expect((await data.arrivals(worker.id, today))[0]).toMatchObject({
      expectedDate: "2027-03-10",
    });
    expect(await changesOf(id)).toHaveLength(1);
  });

  it("ignores details that change nothing", async () => {
    const { worker, data, id, leave } = await withArrival();
    await data.cancelOwnTimeOff({ id: leave.id, workerId: worker.id }, today);
    expect(
      await data.addTimeOff(
        ask(worker.id, "2027-03-01", "2027-03-07", {
          arrivalId: id,
          arrivalEdit: due,
        }),
        today,
      ),
    ).toMatchObject({ ok: true });
    expect(await changesOf(id)).toHaveLength(1);
  });
});
