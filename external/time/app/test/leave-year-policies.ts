import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server.ts";
import { readCarryOvers } from "../data/held-carry-overs.server.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { receive } from "../data/receive.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "./render.tsx";

export const today = "2026-06-15";

/**
 * Policies, and what Workers have by them, for a test file, over a database of
 * its own: each Worker from `startDate`, each Type `allowance` days, unless a
 * test says otherwise.
 */
export async function leaveYearPolicies({
  startDate,
  allowance,
}: {
  startDate: string;
  allowance: number;
}) {
  const db = await testDb<DB>();
  const owner = await testDb<DB>({ owner: true });
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const publisher = memoryPublisher<TimeEvent>();
  const policies = createPoliciesData(db, alice, publisher);
  const timeOff = createTimeOffData(db, alice, publisher);
  const entitlements = createEntitlementsData(db, alice, publisher);

  let ids = 0;
  const idOf = (tag: string) =>
    `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

  /** Receives a Worker as Worker publishes them, or `was` again, changed, on `on`. */
  async function received(
    country: Country,
    overrides: Partial<WorkerRecord> = {},
    was?: WorkerRecord,
    on = today,
  ) {
    const worker: WorkerRecord = {
      id: idOf("W"),
      name: "Astrid Lind",
      role: "Engineer",
      location: "Somewhere",
      status: "Active",
      email: `astrid${ids}@example.com`,
      country,
      region: null,
      startDate,
      accountId: null,
      payGroupId: null,
      archived: false,
      updatedAt: "2026-06-05T10:00:00.000Z",
      updatedBy: alice,
      ...was,
      version: (ids += 1),
      ...overrides,
    };
    await receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: { id: idOf("E"), by: alice, worker },
      } as Parameters<typeof receive>[1],
      on,
    );
    return worker;
  }

  /** `allowance` days a Leave year, with `of` of its other settings. */
  const annual = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
    approval: false,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance, carryOver: noCarryOver, ...of },
  });

  const typeNamed = async (name: string) => {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value.id;
  };

  const policyAt = async (country: Country) => {
    const added = await policies.addPolicy({
      country,
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error(`${country} was refused`);
    return added.value.id;
  };

  async function set(policyId: string, typeId: string, settings: TypeSettings) {
    const result = await policies.setPolicyType(
      policyId,
      typeId,
      settings,
      today,
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  }

  /** What the Worker has of `typeId` in the Leave year `year`, as My time off reads it. */
  async function entitled(
    workerId: string,
    typeId: string,
    year = 2026,
    on = today,
  ) {
    const { view } = await workerYearOf(
      contextOf(createTimeData(db), { policies, timeOff, today: on }),
      new Request(`http://time.test/my-time-off/${year}`),
      { workerId, year: String(year), path: "/my-time-off" },
    );
    return view.balances.find(
      (balance) => balance.year === year && balance.type.id === typeId,
    )?.entitlement;
  }

  const closingOf = async (workerId: string, typeId: string) =>
    (await readCarryOvers(db, [workerId])).find(
      (carryOver) => carryOver.typeId === typeId,
    );

  return {
    db,
    owner,
    policies,
    entitlements,
    idOf,
    received,
    annual,
    typeNamed,
    policyAt,
    set,
    entitled,
    closingOf,
  };
}
