// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, publisher);
const today = "2026-06-15";

let ids = 0;
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

/** Receives a Worker as Worker publishes them, or `was` again, changed. */
async function received(
  country: Country,
  overrides: Partial<WorkerRecord> = {},
  was?: WorkerRecord,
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
    startDate: "2019-03-04",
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
    today,
  );
  return worker;
}

/** 20 days a Leave year, with `of` of its other settings. */
const annual = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver, ...of },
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

const leaver = { leavingDate: "2026-06-30" };

describe("a Policy that gives leavers the whole last Leave year", () => {
  it("gives someone of some years leaving Sweden's on 30 June all 20 days, and a share once it's off", async () => {
    const typeId = await typeNamed("Swedish annual leave");
    const sweden = await policyAt("SE");
    await set(sweden, typeId, annual({ wholeLastYearFrom: "first" }));
    const { id } = await received("SE", leaver);

    expect(await entitled(id, typeId)).toMatchObject({
      days: 20,
      wholeTo: "2026-06-30",
    });

    await set(sweden, typeId, annual());
    // 1 January to 30 June is 181 days: 20 × 181/365 = 9.9.
    expect((await entitled(id, typeId))?.days).toBe(10);
  });

  it("gives a share to someone leaving before the Leave year it's given from", async () => {
    const typeId = await typeNamed("Portuguese annual leave");
    const portugal = await policyAt("PT");
    await set(portugal, typeId, annual({ wholeLastYearFrom: "second" }));
    const second = await received("PT", { ...leaver, startDate: "2025-11-03" });
    const first = await received("PT", {
      startDate: "2026-01-01",
      ...leaver,
      serviceDate: "2015-01-01",
    });

    expect((await entitled(second.id, typeId))?.days).toBe(20);
    expect((await entitled(first.id, typeId))?.days).toBe(10);
    await set(portugal, typeId, annual({ wholeLastYearFrom: "third" }));
    expect((await entitled(second.id, typeId))?.days).toBe(10);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeLastYearFrom: "third" }));
    const denmark = await policyAt("DK");
    const { id } = await received("DK", leaver);

    await set(denmark, typeId, annual({ allowance: 28 }));
    expect((await entitled(id, typeId))?.days).toBe(28);

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, wholeLastYearFrom: "off" }),
    );
    // 28 × 181/365 = 13.9.
    expect((await entitled(id, typeId))?.days).toBe(14);
  });

  it("is refused where it, or the layers above, earn it monthly, and means nothing once they do", async () => {
    const typeId = await typeNamed("Monthly annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const finland = await policyAt("FI");
    const given = annual({ wholeLastYearFrom: "first" });

    for (const settings of [
      given,
      annual({ wholeLastYearFrom: "first", accrual: "monthly" }),
    ]) {
      expect(
        await policies.setPolicyType(finland, typeId, settings, today),
      ).toEqual({ ok: false, failure: "wholeLastYearMonthly" });
    }
    await set(
      finland,
      typeId,
      annual({ wholeLastYearFrom: "off", accrual: "monthly" }),
    );

    await set(byDefault, typeId, annual());
    await set(finland, typeId, given);
    const { id } = await received("FI", leaver);
    expect((await entitled(id, typeId))?.days).toBe(20);
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const monthly = await entitled(id, typeId);
    expect(monthly?.days).toBe(10);
    expect(monthly?.wholeTo).toBeUndefined();
  });
});

describe("a Carry-over of a Leave year a Policy gave leavers whole", () => {
  it("keeps it, so a Leaving date entered late goes by the rule its closed year had", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const whole = await typeNamed("Whole-year leave");
    const shared = await typeNamed("Shared-year leave");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    const given = { ...carries, wholeLastYearFrom: "second" } as const;
    await set(iceland, whole, annual(given));
    await set(
      iceland,
      shared,
      annual({ ...carries, wholeLastYearFrom: "off" }),
    );
    const worker = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(worker.id, whole))!;
    expect(made).toMatchObject({ wholeLastYearFrom: "second", leftOver: 20 });
    expect(await closingOf(worker.id, shared)).not.toHaveProperty(
      "wholeLastYearFrom",
    );
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ wholeLastYearFrom: "second" });

    // Each the other way round, then the Leaving date is entered.
    await set(iceland, whole, annual(carries));
    await set(iceland, shared, annual(given));
    const left = await received("IS", leaver, worker);
    const later = "2027-01-10";
    expect(await entitled(worker.id, whole, 2026, later)).toMatchObject({
      days: 20,
      wholeTo: "2026-06-30",
    });
    expect((await entitled(worker.id, shared, 2026, later))?.days).toBe(10);
    // Nobody employed after the year carries anything.
    expect(await closingOf(worker.id, whole)).toMatchObject({
      leftOver: 20,
      days: 0,
    });
    expect(await closingOf(worker.id, shared)).toMatchObject({
      leftOver: 10,
      days: 0,
    });

    // Corrected to start in 2026, it's their first, cut at both ends:
    // 1 February to 30 June is 150 days, 20 × 150/365 = 8.2.
    await received("IS", { startDate: "2026-02-01" }, left);
    expect(await closingOf(worker.id, whole)).toMatchObject({ leftOver: 8.5 });
  });

  it("is fixed again when a corrected Start date, before the closed year, moves which Leave year it is", async () => {
    const typeId = await typeNamed("Third-year leave");
    await set(
      await policyAt("LV"),
      typeId,
      annual({ wholeLastYearFrom: "third" }),
    );
    const worker = await received("LV", { startDate: "2024-03-04" });
    await makeCarryOvers(db, "2027-01-01");
    const left = await received("LV", leaver, worker);
    expect(await closingOf(worker.id, typeId)).toMatchObject({ leftOver: 20 });

    // 2025 is then their first, and 2026 their second.
    await received("LV", { startDate: "2025-02-03" }, left);
    expect(await closingOf(worker.id, typeId)).toMatchObject({ leftOver: 10 });
  });
});

describe("whose Entitlements a change to it would change", () => {
  const at = <Of extends Country | null>(country: Of) => ({
    country,
    region: null,
    accountId: null,
  });
  const effect = (
    country: Country | null,
    typeId: string,
    entry: TypeSettings | "withdrawn" | undefined,
    on = today,
  ) => policies.leaversEffect(at(country), { typeId, entry }, on);
  const adjusted = async (workerId: string, typeId: string, on = today) => {
    const made = await entitlements.addAdjustment(
      { workerId, typeId, days: 10, reason: "Law", leaveYear: "this" },
      on,
    );
    if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
  };
  const gone = { leavingDate: "2026-03-31" };
  const toCome = { leavingDate: "2026-09-30" };

  it("counts those who have left apart from those still to, and who of each has an Adjustment in that Leave year, and saves nothing", async () => {
    const typeId = await typeNamed("Estonian annual leave");
    const other = await typeNamed("Estonian other leave");
    const estonia = await policyAt("EE");
    await set(estonia, typeId, annual());
    await set(estonia, other, annual());
    const [left, leftLastYear, leaving] = [
      await received("EE", gone),
      await received("EE", { leavingDate: "2025-06-30" }),
      await received("EE", toCome),
    ];
    // Still one who has left.
    await received("EE", { ...gone, archived: true });
    // Neither is cut at a Leaving date.
    await received("EE");
    await received("EE", { leavingDate: "2026-12-31" });
    // Today is still to come.
    await received("EE", { leavingDate: today });
    await adjusted(left.id, typeId);
    await adjusted(leaving.id, typeId);
    // In another Leave year, or to another Type.
    await adjusted(leftLastYear.id, typeId, "2024-06-15");
    await adjusted(leftLastYear.id, other, "2025-06-15");
    const before = await policies.policyAt(at("EE"));

    expect(
      await effect("EE", typeId, annual({ wholeLastYearFrom: "first" })),
    ).toEqual({
      typeId,
      left: { workers: 3, adjusted: 1 },
      toCome: { workers: 2, adjusted: 1 },
    });
    expect(await policies.policyAt(at("EE"))).toEqual(before);
  });

  it("covers turning it off, starting it from another Leave year and handing it back, and nothing that leaves it as it was", async () => {
    const typeId = await typeNamed("Maltese annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual());
    const malta = await policyAt("MT");
    await set(malta, typeId, annual({ wholeLastYearFrom: "second" }));
    // In their first, second and a later Leave year.
    await received("MT", { ...gone, startDate: "2026-01-01" });
    await received("MT", { ...gone, startDate: "2025-03-04" });
    await received("MT", toCome);
    const some = (left: number, toCome: number) => ({
      typeId,
      left: { workers: left, adjusted: 0 },
      toCome: { workers: toCome, adjusted: 0 },
    });

    expect(
      await effect("MT", typeId, annual({ wholeLastYearFrom: "off" })),
    ).toEqual(some(1, 1));
    expect(await effect("MT", typeId, undefined)).toEqual(some(1, 1));
    expect(
      await effect("MT", typeId, annual({ wholeLastYearFrom: "first" })),
    ).toEqual(some(1, 0));
    expect(
      await effect("MT", typeId, annual({ wholeLastYearFrom: "third" })),
    ).toEqual(some(1, 0));
    // Earned monthly, it's a share again.
    expect(await effect("MT", typeId, annual({ accrual: "monthly" }))).toEqual(
      some(1, 1),
    );

    // Its Allowance alone, and a Type nobody has any more, aren't this.
    expect(
      await effect(
        "MT",
        typeId,
        annual({ allowance: 30, wholeLastYearFrom: "second" }),
      ),
    ).toBeUndefined();
    expect(await effect("MT", typeId, "withdrawn")).toBeUndefined();
  });

  it("counts nobody a lower layer sets it for, but does one whose lower layer takes it from here", async () => {
    const typeId = await typeNamed("Layered leavers' leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual());
    await set(
      await policyAt("LU"),
      typeId,
      annual({ allowance: 26, wholeLastYearFrom: "off" }),
    );
    await set(await policyAt("LI"), typeId, annual({ allowance: 26 }));
    const inherits = await received("LI", gone);
    await received("LU", gone);
    const given = annual({ wholeLastYearFrom: "first" });
    const before = await effect(null, typeId, given);
    await received("LU", gone);
    expect(await effect(null, typeId, given)).toEqual(before);

    await set(byDefault, typeId, given);
    expect((await entitled(inherits.id, typeId))?.days).toBe(26);
    await set(byDefault, typeId, annual());
    await received("LI", gone);
    expect((await effect(null, typeId, given))?.left.workers).toBe(
      before!.left.workers + 1,
    );
  });

  it("counts nobody whose last Leave year a Carry-over closed", async () => {
    const typeId = await typeNamed("Closed leavers' leave");
    await set(await policyAt("CY"), typeId, annual());
    const worker = await received("CY");
    await makeCarryOvers(db, "2027-01-01");
    await received("CY", leaver, worker);
    expect(await closingOf(worker.id, typeId)).toBeDefined();
    const given = annual({ wholeLastYearFrom: "first" });
    const later = "2027-01-10";

    expect(await effect("CY", typeId, given, later)).toBeUndefined();
    await received("CY", { leavingDate: "2027-01-05" });
    expect(await effect("CY", typeId, given, later)).toMatchObject({
      left: { workers: 1 },
      toCome: { workers: 0 },
    });
  });

  it("says it of each Type of a whole Policy set up in one go, by the Leave year it sets, and adds nothing", async () => {
    const annualId = await typeNamed("Kenyan annual leave");
    const alike = await typeNamed("Kenyan study leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, annualId, annual());
    await set(byDefault, alike, annual());
    const left = await received("KE", gone);
    // By a Leave year from April, the last is one they had to the end.
    await received("KE", {
      leavingDate: "2026-03-31",
      startDate: "2025-04-01",
    });
    await received("KE", toCome);
    await adjusted(left.id, annualId);
    const added = { id: idOf("T"), name: "Kenyan new leave", family: "leave" };
    const given = annual({ wholeLastYearFrom: "first" });
    const setup = {
      leaveYear: null,
      holidays: null,
      timesheet: null,
      entries: {
        [annualId]: given,
        [alike]: annual({ allowance: 9 }),
        [added.id]: given,
      },
      inheritedUnits: {},
      newTypes: [added],
    } as PolicySetup;

    expect(await policies.setupLeaversEffects(at("KE"), setup, today)).toEqual([
      {
        typeId: annualId,
        left: { workers: 2, adjusted: 1 },
        toCome: { workers: 1, adjusted: 0 },
      },
      {
        typeId: added.id,
        left: { workers: 2, adjusted: 0 },
        toCome: { workers: 1, adjusted: 0 },
      },
    ]);
    expect(
      await policies.setupLeaversEffects(
        at("KE"),
        { ...setup, leaveYear: { day: 1, month: 4 } },
        today,
      ),
    ).toEqual([
      {
        typeId: annualId,
        left: { workers: 0, adjusted: 0 },
        toCome: { workers: 1, adjusted: 0 },
      },
      {
        typeId: added.id,
        left: { workers: 0, adjusted: 0 },
        toCome: { workers: 1, adjusted: 0 },
      },
    ]);
    expect(await policies.policyAt(at("KE"))).toBeUndefined();
    expect((await policies.listTypes()).map(({ name }) => name)).not.toContain(
      added.name,
    );
  });
});
