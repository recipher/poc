// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { atWorkers, waitingForLocks } from "../test/lock-waits.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// A change to a Worker's Working patterns beside another write that waits
// for the Worker's lock holding rows the change's Recount reads: neither
// deadlocks the other. Each case uses its own Country's Worker and Types.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());

/** A Tuesday. */
const today = "2026-12-15";

const inDays: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 20,
    carryOver: noCarryOver,
  },
};

const workerIn = (country: Country) =>
  seededWorkers.find((worker) => worker.country === country)!;

/** Adds a Type, failing the case if it's refused. */
async function addedType(name: string) {
  const result = await policies.addType({ name, family: "leave" });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value.id;
}

/** Writes Time off of the Type for the Worker, Open with no `lastDay`. */
async function timeOffOf(
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string | null,
) {
  const id = newId();
  await owner
    .insertInto("timeOff")
    .values({
      id,
      workerId,
      typeId,
      state: lastDay === null ? "recorded" : "approved",
      firstDay,
      lastDay,
      createdBy: alice,
      updatedBy: alice,
    })
    .execute();
  return id;
}

/** Adds a pattern of Monday, Wednesday and Friday to the Worker's. */
const addPattern = (workerId: string, from: string) =>
  patterns.addPattern(
    { workerId, from, weeks: 1, minutes: [480, 0, 480, 0, 480, 0, 0] },
    today,
  );

/**
 * What `first` and `second` come to, `second` begun while `first` waits for
 * the Worker's lock, and each holding what it locks before it.
 */
async function queued<A, B>(
  workerId: string,
  first: () => Promise<A>,
  second: () => Promise<B>,
) {
  const both = await atWorkers(owner, [workerId], async () => {
    const one = first();
    await waitingForLocks(owner, 1);
    const other = second();
    await waitingForLocks(owner, 2);
    return { one, other };
  });
  return Promise.all([both.one, both.other]);
}

describe("a Working pattern added beside a Policy's write", () => {
  it("is added, as is a Policy set up with a Type the Worker has Time off of", async () => {
    const { id: workerId } = workerIn("NL");
    const typeId = await addedType("Leave set up beside a pattern");
    const floatedInto = await addedType("Leave floated into beside it");
    await timeOffOf(workerId, typeId, "2027-02-01", "2027-02-02");

    const [pattern, policy] = await queued(
      workerId,
      () => addPattern(workerId, "2027-01-04"),
      () =>
        policies.addPolicyWith(
          "NL",
          null,
          {
            leaveYear: null,
            holidays: { kind: "floating", typeId: floatedInto },
            timesheet: null,
            entries: { [typeId]: inDays, [floatedInto]: inDays },
            inheritedUnits: {},
          },
          today,
        ),
    );

    expect(pattern).toMatchObject({ ok: true, value: { recounted: 1 } });
    expect(policy).toMatchObject({ ok: true });
  });

  it("is added, as Holidays are set floating into a Type the Worker has Time off of", async () => {
    const { id: workerId } = workerIn("HR");
    const typeId = await addedType("Leave floated into beside a pattern");
    const policy = await policies.addPolicy("HR", null);
    if (!policy.ok) throw new Error("The Policy was refused");
    await policies.setPolicyType(policy.value.id, typeId, inDays);
    await timeOffOf(workerId, typeId, "2027-02-01", "2027-02-02");

    const [pattern, holidays] = await queued(
      workerId,
      () => addPattern(workerId, "2027-01-04"),
      () =>
        policies.setHolidays(
          policy.value.id,
          { kind: "floating", typeId },
          today,
        ),
    );

    expect(pattern).toMatchObject({ ok: true, value: { recounted: 1 } });
    expect(holidays).toMatchObject({ ok: true });
  });
});

describe("a Working pattern added beside a Worker's Leaving date changing", () => {
  /** The Worker now leaving on Thursday 10 December, as Worker says it. */
  const leaves = (worker: (typeof seededWorkers)[number]) =>
    receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: {
          id: newId(),
          by: alice,
          worker: {
            id: worker.id,
            name: worker.name,
            role: worker.role,
            location: worker.location,
            status: worker.status,
            email: worker.email,
            country: worker.country,
            region: worker.region ?? null,
            startDate: worker.startDate,
            leavingDate: "2026-12-10",
            accountId: worker.accountId ?? null,
            payGroupId: null,
            archived: false,
            version: 2,
            updatedAt: "2026-12-15T10:00:00.000Z",
            updatedBy: alice,
          },
        },
      },
      today,
    );

  /** The days the Time off with `id` has counted. */
  const daysOf = async (id: string) =>
    (
      await db
        .selectFrom("timeOffDays")
        .select("date")
        .where("timeOffId", "=", id)
        .orderBy("date")
        .execute()
    ).map(({ date }) => date);

  const leavingDateOf = (id: string) =>
    db
      .selectFrom("workerCopies")
      .select("leavingDate")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  it("counts Open Absence to today when it's first, days the Event then keeps", async () => {
    const worker = workerIn("PT");
    const typeId = await addedType("Absence before leaving");
    const id = await timeOffOf(worker.id, typeId, "2026-12-07", null);

    const [pattern] = await queued(
      worker.id,
      () => addPattern(worker.id, "2026-12-07"),
      () => leaves(worker),
    );

    expect(pattern).toMatchObject({ ok: true });
    expect(await daysOf(id)).toEqual([
      "2026-12-07",
      "2026-12-09",
      "2026-12-11",
      "2026-12-14",
    ]);
    expect(await leavingDateOf(worker.id)).toEqual({
      leavingDate: "2026-12-10",
    });
  });

  it("counts Open Absence to the new Leaving date when the Event is first", async () => {
    const worker = workerIn("UY");
    const typeId = await addedType("Absence after leaving");
    const id = await timeOffOf(worker.id, typeId, "2026-12-07", null);

    const [, pattern] = await queued(
      worker.id,
      () => leaves(worker),
      () => addPattern(worker.id, "2026-12-07"),
    );

    expect(pattern).toMatchObject({ ok: true });
    expect(await daysOf(id)).toEqual(["2026-12-07", "2026-12-09"]);
  });
});
