import { testDb } from "@poc/db/testing";
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";

import type { DB } from "../../db/types.ts";
import { readCarryOvers } from "../data/held-carry-overs.server.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { receive } from "../data/receive.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import type { CarryOverRule, PerLeaveYear } from "../lib/policies.ts";

/** Before any Leave year a case looks at: Types count from it. */
const longAgo = "2020-01-01";
/** Before any day a case asks for: Workers are announced, and ask, on it. */
const before = "2025-01-02";

/** Up to `cap` days, for `expiryMonths`. */
export const upTo = (
  cap: number,
  expiryMonths: number | null,
): CarryOverRule => ({
  tiers: [{ cap, expiryMonths }],
  deficitCarries: false,
  protectedBy: [],
});

/**
 * What a test of Leave years and their Carry-overs stands on, in its file's
 * own test database: Types the Default Policy counts, Workers as Worker
 * announces them, and what closing their Leave years left.
 */
export async function leaveYearFixtures() {
  const db = await testDb<DB>();
  const owner = await testDb<DB>({ owner: true });
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const time = createTimeData(db);

  /**
   * Has the Default Policy count `typeId` from `on`: 25 days a Leave year,
   * 5 of them carried for 3 months, but for what `counting` sets.
   */
  async function counts(
    typeId: string,
    counting: Partial<PerLeaveYear>,
    on: string,
    approval = true,
  ) {
    const { id } = await policies.defaultPolicy();
    const set = await policies.setPolicyType(
      id,
      typeId,
      {
        approval,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: upTo(5, 3),
          ...counting,
        },
      },
      on,
    );
    if (!set.ok) throw new Error("The settings were refused");
  }

  let types = 0;
  /** The id of a new Type the Default Policy `counts`, since long ago. */
  async function counted(
    counting: Partial<PerLeaveYear> = {},
    approval?: boolean,
  ) {
    types += 1;
    const added = await policies.addType({
      name: `Leave ${types}`,
      family: "leave",
    });
    if (!added.ok) throw new Error("The Type was refused");
    await counts(added.value.id, counting, longAgo, approval);
    return added.value.id;
  }

  /** Starts the Default Policy's Leave year on `leaveYear`. */
  async function movesTo(leaveYear: LeaveYear) {
    const { id } = await policies.defaultPolicy();
    const moved = await policies.setLeaveYear(id, leaveYear);
    if (!moved.ok) throw new Error("The Leave year was refused");
  }

  let events = 0;
  /** Worker announces `worker` as it is now. */
  function announced(worker: WorkerRecord, on: string) {
    events += 1;
    return receive(
      db,
      {
        source: "poc.worker",
        detailType: worker.version === 1 ? "Worker added" : "Worker changed",
        detail: {
          id: `01KH000000000000000EV${String(events).padStart(5, "0")}`,
          by: alice,
          worker,
        },
      },
      on,
    );
  }

  let workers = 0;
  /** A new Worker started on `startDate`, in Great Britain unless `more` says. */
  async function hired(
    startDate: string,
    more: Partial<WorkerRecord> = {},
  ): Promise<WorkerRecord> {
    workers += 1;
    const number = String(workers).padStart(3, "0");
    const worker: WorkerRecord = {
      id: `01KH00000000000000000HR${number}`,
      name: `Worker ${number}`,
      role: "Engineer",
      location: "Capital",
      status: "Active",
      email: `worker-${number}@example.com`,
      country: "GB",
      region: null,
      startDate,
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2025-01-01T00:00:00.000Z",
      updatedBy: alice,
      ...more,
    };
    await announced(worker, before);
    return worker;
  }

  /** Time off as `worker` writes their own. */
  const timeOffOf = ({ id, name, email }: WorkerRecord) =>
    createTimeOffData(db, { id, name, email }, memoryPublisher());

  /** Asks for Leave of the Type `typeId`, giving what came of it. */
  const asking = (
    worker: WorkerRecord,
    typeId: string,
    firstDay: string,
    lastDay: string,
  ) =>
    timeOffOf(worker).addTimeOff(
      {
        workerId: worker.id,
        typeId,
        firstDay,
        lastDay,
        startsAfternoon: false,
        endsMorning: false,
      },
      before,
    );

  /** The Worker's Carry-overs of `typeId`, oldest first. */
  const carryOversOf = async ({ id }: { id: string }, typeId: string) =>
    (await readCarryOvers(db, [id])).filter(
      (carryOver) => carryOver.typeId === typeId,
    );

  return {
    db,
    owner,
    alice,
    policies,
    time,
    counts,
    counted,
    movesTo,
    announced,
    hired,
    timeOffOf,
    asking,
    carryOversOf,

    /** The same, failing the case if it's refused. */
    async asks(...of: Parameters<typeof asking>) {
      const added = await asking(...of);
      if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
    },

    /** Each Leave year of theirs closed for `typeId`, with what was left and carried. */
    closedOf: async (worker: { id: string }, typeId: string) =>
      (await carryOversOf(worker, typeId)).map(
        ({ yearFirstDay, yearLastDay, leftOver, days }) => ({
          year: `${yearFirstDay} ${yearLastDay}`,
          leftOver,
          days,
        }),
      ),
  };
}
