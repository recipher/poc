// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountEvent,
  AccountRecord,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  type CarryOverRule,
  type TypeSettings,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { insertYearlyAddition } from "./yearly-additions.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const luka = worker("Luka Kovačević");
const sanne = worker("Sanne Visser");

const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

const perYear = (
  allowance: number,
  carryOver: CarryOverRule = fiveForThreeMonths,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver },
});

const notCounting: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: doesNotCount,
};

const perArrival: TypeSettings = {
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit: "weeks",
    allowance: 52,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
  },
};

const perOccasion: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 5, deadline: null, mostBlocks: null },
  },
};

const perRolling: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 10,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
  },
};

let nextType = 0;
async function addType(name: string) {
  const added = await policies.addType({
    name: `${name} ${(nextType += 1)}`,
    family: "leave",
  });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since,
      worker_type_counting_since, policy_types cascade
  `.execute(owner);
  await sql`delete from policies where country is not null`.execute(owner);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
});

describe("Policy edits that start a Type counting per Leave year", () => {
  it("makes no Carry-over out of a Leave year that ended before a Type began counting per Leave year", async () => {
    const annual = await addType("Annual leave");
    const study = await addType("Study leave");
    const parental = await addType("Parental leave");
    const bereavement = await addType("Bereavement leave");
    const carers = await addType("Carer's leave");
    const { id: defaultId } = await policies.defaultPolicy();

    // Annual counted per Leave year in 2026; Study didn't count; Parental
    // counted per Arrival; Bereavement per Occasion; Carer's per Rolling period.
    await policies.setPolicyType(
      defaultId,
      annual.id,
      perYear(25),
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      study.id,
      notCounting,
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      parental.id,
      perArrival,
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      bereavement.id,
      perOccasion,
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      carers.id,
      perRolling,
      "2026-01-01",
    );

    // In June 2027, all four other Types are changed to count per Leave year.
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(25),
      "2027-06-01",
    );
    await policies.setPolicyType(
      defaultId,
      parental.id,
      perYear(25),
      "2027-06-01",
    );
    await policies.setPolicyType(
      defaultId,
      bereavement.id,
      perYear(25),
      "2027-06-01",
    );
    await policies.setPolicyType(
      defaultId,
      carers.id,
      perYear(25),
      "2027-06-01",
    );

    // A missed run in June 2027 makes Annual's 2026 Carry-over, but none
    // for Study, Parental, Bereavement or Carer's (2026 ended before 2027-06-01).
    await makeCarryOvers(db, "2027-06-02");
    const in2027 = await readCarryOvers(db, [luka.id]);
    expect(in2027.map(({ typeId, anchor }) => ({ typeId, anchor }))).toEqual([
      { typeId: annual.id, anchor: "2027-01-01" },
    ]);

    // Once 2027 ends (2027-12-31 >= 2027-06-01), all five carry over into 2028.
    await makeCarryOvers(db, "2028-01-05");
    const in2028 = (await readCarryOvers(db, [luka.id])).filter(
      ({ anchor }) => anchor === "2028-01-01",
    );
    expect(in2028.map(({ typeId }) => typeId).sort()).toEqual(
      [annual.id, study.id, parental.id, bereavement.id, carers.id].sort(),
    );
  });

  it("stamps a Country Policy that clears a withdrawal or non-counting override, without affecting other Countries", async () => {
    const annual = await addType("Annual leave");
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const nl = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!nl.ok) throw new Error("NL was refused");

    // Default counts both in 2026; NL withdraws Study and already counts Annual.
    await policies.setPolicyType(
      defaultId,
      annual.id,
      perYear(25),
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2026-01-01",
    );
    await policies.withdrawPolicyType(nl.value.id, study.id, setUpDay);

    // In June 2027, NL clears its withdrawal of Study (so NL inherits Default's)
    // and edits Annual's Allowance (already counting, so should NOT reset).
    await policies.clearPolicyType(nl.value.id, study.id, "2027-06-01");
    await policies.setPolicyType(
      nl.value.id,
      annual.id,
      perYear(28),
      "2027-06-01",
    );

    await makeCarryOvers(db, "2027-06-02");
    const sanne2027 = await readCarryOvers(db, [sanne.id]);
    const luka2027 = await readCarryOvers(db, [luka.id]);

    // Sanne (NL) gets Annual, NOT Study; Luka (Default) gets both.
    expect(sanne2027.map(({ typeId }) => typeId)).toEqual([annual.id]);
    expect(luka2027.map(({ typeId }) => typeId).sort()).toEqual(
      [annual.id, study.id].sort(),
    );
  });

  it("does not reset a Country that already counted a Type when Default later starts counting it", async () => {
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const nl = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!nl.ok) throw new Error("NL was refused");

    // NL counted Study in 2026; Default didn't offer it until June 2027.
    await policies.setPolicyType(
      nl.value.id,
      study.id,
      perYear(10),
      "2026-01-01",
    );
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2027-06-01",
    );

    await makeCarryOvers(db, "2027-06-02");
    expect((await readCarryOvers(db, [sanne.id])).map((c) => c.typeId)).toEqual(
      [study.id],
    );
    expect(await readCarryOvers(db, [luka.id])).toEqual([]);
  });

  it("keeps an upper layer's counting-since date when a lower Policy adds a per-Leave-year override", async () => {
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const nl = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!nl.ok) throw new Error("NL was refused");

    // Default starts counting Study in June 2027; NL later overrides its Allowance.
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2027-06-01",
    );
    await policies.setPolicyType(
      nl.value.id,
      study.id,
      perYear(15),
      "2027-06-10",
    );

    // NL's Workers still did not have Study counting in 2026.
    await makeCarryOvers(db, "2027-06-11");
    expect(await readCarryOvers(db, [sanne.id])).toEqual([]);
  });

  it("makes no Carry-over out of a Leave year that ended before an Archived Type was restored", async () => {
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2026-01-01",
    );
    await policies.setTypeArchived(study.id, true, "2026-06-01");
    await policies.setTypeArchived(study.id, false, "2027-06-01");

    await makeCarryOvers(db, "2027-06-02");
    expect(await readCarryOvers(db, [luka.id])).toEqual([]);

    await makeCarryOvers(db, "2028-01-05");
    expect(
      (await readCarryOvers(db, [luka.id])).map(({ typeId, anchor }) => ({
        typeId,
        anchor,
      })),
    ).toEqual([{ typeId: study.id, anchor: "2028-01-01" }]);
  });
});

let eventSeq = 0;
function workerChanged(
  worker: WorkerRecord,
  detailType: WorkerEvent["detailType"] = "Worker changed",
): WorkerEvent {
  eventSeq += 1;
  return {
    source: "poc.worker",
    detailType,
    detail: {
      id: `01KH000000000000000000CS${String(eventSeq).padStart(2, "0")}`,
      by: alice,
      worker,
    },
  };
}

function accountChanged(
  account: AccountRecord,
  detailType: AccountEvent["detailType"],
): AccountEvent {
  eventSeq += 1;
  return {
    source: "poc.account",
    detailType,
    detail: {
      id: `01KH000000000000000000CA${String(eventSeq).padStart(2, "0")}`,
      by: alice,
      account,
    },
  };
}

describe("Worker moves and late-arriving Worker copies", () => {
  it("makes no Carry-over for a Type that only began counting per Leave year when the Worker moved Country, while keeping Types that already counted", async () => {
    const annual = await addType("Annual leave");
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const fr = await policies.addPolicy({
      country: "FR",
      region: null,
      accountId: null,
    });
    if (!fr.ok) throw new Error("FR was refused");

    // Default counts Annual only; FR counts both Annual and Study.
    await policies.setPolicyType(
      defaultId,
      annual.id,
      perYear(25),
      "2026-01-01",
    );
    await policies.setPolicyType(
      fr.value.id,
      study.id,
      perYear(10),
      "2026-01-01",
    );

    const ada: WorkerRecord = {
      id: "01KH0000000000000000000M01",
      name: "Ada Mover",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "ada-mover@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(db, workerChanged(ada, "Worker added"), "2026-01-01");
    // In June 2027, Ada moves from GB to FR.
    await receive(
      db,
      workerChanged({ ...ada, country: "FR", version: 2 }),
      "2027-06-01",
    );

    // Annual already counted in GB and FR -> gets 2026 Carry-over.
    // Study only began counting for Ada on 2027-06-01 -> no 2026 Carry-over.
    await makeCarryOvers(db, "2027-06-02");
    expect(
      (await readCarryOvers(db, [ada.id])).map(({ typeId, anchor }) => ({
        typeId,
        anchor,
      })),
    ).toEqual([{ typeId: annual.id, anchor: "2027-01-01" }]);

    // Once 2027 ends, both carry over into 2028.
    await makeCarryOvers(db, "2028-01-05");
    expect(
      (await readCarryOvers(db, [ada.id]))
        .filter(({ anchor }) => anchor === "2028-01-01")
        .map(({ typeId }) => typeId)
        .sort(),
    ).toEqual([annual.id, study.id].sort());
  });

  it("goes by the Policy the run found a Worker with, and what it counted then, when they move Country before their turn", async () => {
    const annual = await addType("Annual leave");
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const fr = await policies.addPolicy({
      country: "FR",
      region: null,
      accountId: null,
    });
    if (!fr.ok) throw new Error("FR was refused");
    await policies.setPolicyType(
      defaultId,
      annual.id,
      perYear(25),
      "2026-01-01",
    );
    await policies.setPolicyType(
      fr.value.id,
      annual.id,
      perYear(30),
      "2026-01-01",
    );
    await policies.setPolicyType(
      fr.value.id,
      study.id,
      perYear(10),
      "2026-01-01",
    );
    const before: WorkerRecord = {
      id: "01KH0000000000000000000M10",
      name: "Bo Before",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "bo-before@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    const ada: WorkerRecord = {
      ...before,
      id: "01KH0000000000000000000M11",
      name: "Ada Mover",
      email: "ada-mover@example.com",
    };
    for (const its of [before, ada]) {
      await receive(db, workerChanged(its, "Worker added"), "2026-01-01");
    }
    await db.transaction().execute(async (trx) => {
      for (const [country, days] of [
        ["GB", 5],
        ["FR", 2],
      ] as const) {
        await insertYearlyAddition(
          trx,
          {
            workerId: ada.id,
            typeId: annual.id,
            country,
            days,
            firstYearStart: "2026-01-01",
            lastYearStart: null,
            reason: "Extra days by law",
          },
          alice,
        );
      }
    });

    // The run waits at the Worker before Ada, having read them both.
    let run = Promise.resolve(0);
    await owner.transaction().execute(async (trx) => {
      await lockWorker(trx, before.id);
      run = makeCarryOvers(db, "2027-01-05");
      await expect
        .poll(async () => {
          const { rows } = await sql`
            select 1 from pg_locks
            where locktype = 'advisory' and not granted
              and database =
                (select oid from pg_database where datname = current_database())
          `.execute(trx);
          return rows.length;
        })
        .toBe(1);
      await receive(
        db,
        workerChanged({ ...ada, country: "FR", version: 2 }),
        "2027-01-05",
      );
    });
    await run;

    // Not France's 30 and 2 more, nor its Study leave, counted for Ada since
    // only today.
    const closed = await readCarryOvers(db, [ada.id]);
    expect(closed).toHaveLength(1);
    expect(closed).toMatchObject([
      {
        typeId: annual.id,
        allowance: 25,
        leftOver: 30,
        yearlyAdditions: [{ days: 5 }],
      },
    ]);
  });

  it("still makes a Carry-over for a late-arriving Worker copy whose Policy already counted the Type", async () => {
    const annual = await addType("Annual leave");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      annual.id,
      perYear(25),
      "2026-01-01",
    );

    const late: WorkerRecord = {
      id: "01KH0000000000000000000L01",
      name: "Late Copy",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "late-copy@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2027-06-01T00:00:00.000Z",
      updatedBy: alice,
    };
    // Worker copy arrives in Time for the first time in June 2027.
    await receive(db, workerChanged(late, "Worker added"), "2027-06-01");

    await makeCarryOvers(db, "2027-06-02");
    expect(
      (await readCarryOvers(db, [late.id])).map(({ typeId, anchor }) => ({
        typeId,
        anchor,
      })),
    ).toEqual([{ typeId: annual.id, anchor: "2027-01-01" }]);
  });

  it("makes no Carry-over for a Type that began counting when a Worker moved into an Account Policy", async () => {
    const study = await addType("Study leave");
    const acmeAccount: AccountRecord = {
      id: "01KH0000000000000000000A01",
      name: "Account Mover Ltd",
      ownerEmail: "owner@mover.test",
      country: "GB",
      region: null,
      plan: "Team",
      status: "Active",
      customerSince: "2021-01-01",
      seats: 5,
      members: [],
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(
      db,
      accountChanged(acmeAccount, "Account added"),
      "2026-01-01",
    );
    const acctPolicy = await policies.addPolicy({
      country: "GB",
      region: null,
      accountId: acmeAccount.id,
    });
    if (!acctPolicy.ok) throw new Error("Account Policy was refused");
    await policies.setPolicyType(
      acctPolicy.value.id,
      study.id,
      perYear(10),
      "2026-01-01",
    );

    const w: WorkerRecord = {
      id: "01KH0000000000000000000M02",
      name: "Account Mover",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "acct-mover@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(db, workerChanged(w, "Worker added"), "2026-01-01");
    await receive(
      db,
      workerChanged({ ...w, accountId: acmeAccount.id, version: 2 }),
      "2027-06-01",
    );

    await makeCarryOvers(db, "2027-06-02");
    expect(await readCarryOvers(db, [w.id])).toEqual([]);
  });

  it("makes no Carry-over when Archiving an Account lets the Country or Default Policy's Type start counting", async () => {
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2026-01-01",
    );

    const acct: AccountRecord = {
      id: "01KH0000000000000000000A02",
      name: "Archived Account Ltd",
      ownerEmail: "owner@archived.test",
      country: "GB",
      region: null,
      plan: "Team",
      status: "Active",
      customerSince: "2021-01-01",
      seats: 5,
      members: [],
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(db, accountChanged(acct, "Account added"), "2026-01-01");
    const acctPolicy = await policies.addPolicy({
      country: "GB",
      region: null,
      accountId: acct.id,
    });
    if (!acctPolicy.ok) throw new Error("Account Policy was refused");
    // Account Policy disabled Study leave in 2026.
    await policies.setPolicyType(
      acctPolicy.value.id,
      study.id,
      notCounting,
      "2026-01-01",
    );

    const w: WorkerRecord = {
      id: "01KH0000000000000000000M03",
      name: "Account Archived Worker",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "acct-archived@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: acct.id,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(db, workerChanged(w, "Worker added"), "2026-01-01");

    // In June 2027, the Account is archived, so Default's Study leave applies.
    await receive(
      db,
      accountChanged(
        { ...acct, archived: true, version: 2 },
        "Account archived",
      ),
      "2027-06-01",
    );

    await makeCarryOvers(db, "2027-06-02");
    expect(await readCarryOvers(db, [w.id])).toEqual([]);
  });

  it("keeps a Worker's counting-since date when they move from a recently-started Policy to a pre-existing counting Policy", async () => {
    const study = await addType("Study leave");
    const { id: defaultId } = await policies.defaultPolicy();
    const fr = await policies.addPolicy({
      country: "FR",
      region: null,
      accountId: null,
    });
    if (!fr.ok) throw new Error("FR was refused");

    // FR counted Study in 2026; Default only started counting it in June 2027.
    await policies.setPolicyType(
      fr.value.id,
      study.id,
      perYear(10),
      "2026-01-01",
    );

    const w: WorkerRecord = {
      id: "01KH0000000000000000000M04",
      name: "Carry Forward Mover",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "carry-forward@example.com",
      country: "GB",
      region: null,
      startDate: "2026-01-01",
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
      updatedBy: alice,
    };
    await receive(db, workerChanged(w, "Worker added"), "2026-01-01");

    // Default starts counting Study on 2027-06-01; then W moves GB -> FR on 2027-06-15.
    await policies.setPolicyType(
      defaultId,
      study.id,
      perYear(10),
      "2027-06-01",
    );
    await receive(
      db,
      workerChanged({ ...w, country: "FR", version: 2 }),
      "2027-06-15",
    );

    await makeCarryOvers(db, "2027-06-16");
    expect(await readCarryOvers(db, [w.id])).toEqual([]);
  });
});
