// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { entitlementsPageData } from "./entitlements-page.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Entitlements and Adjustments: making an Adjustment, each
// refusal, the insert-only trigger, and what the Entitlements Section reads.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const kenji = worker("Kenji Watanabe");
const luka = worker("Luka Kovačević");
const catalina = worker("Catalina Muñoz");
const aoife = worker("Aoife Byrne");

const policies = createPoliciesData(db, alice, memoryPublisher());
const data = createEntitlementsData(db, alice, memoryPublisher());
const today = "2026-06-15";

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  const absence = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!added.ok || !absence.ok) throw new Error("A Type was refused");
  annual = added.value;
  sickness = absence.value;
  await policies.setPolicyType(
    id,
    annual.id,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    sickness.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    },
    setUpDay,
  );
  // Japan's Leave year starts on 1 April.
  const japan = await policies.addPolicy({
    country: "JP",
    region: null,
    accountId: null,
  });
  if (!japan.ok) throw new Error("Japan was refused");
  await policies.setLeaveYear(japan.value.id, { day: 1, month: 4 });
});

describe("Making an Adjustment", () => {
  it("anchors it to the start of this Leave year or the next, by the User", async () => {
    const made = await data.addAdjustment(
      {
        workerId: sanne.id,
        typeId: annual.id,
        days: 3,
        reason: "Carried over from last year",
        leaveYear: "this",
      },
      today,
    );
    const next = await data.addAdjustment(
      {
        workerId: kenji.id,
        typeId: annual.id,
        days: -1.5,
        reason: "Taken in advance",
        leaveYear: "next",
      },
      today,
    );

    expect(made).toEqual({
      ok: true,
      value: {
        id: ulid,
        workerId: sanne.id,
        typeId: annual.id,
        days: 3,
        reason: "Carried over from last year",
        leaveYearStart: "2026-01-01",
        madeAt: iso,
        madeBy: alice,
      },
    });
    // Kenji is in Japan, whose Leave year runs from 1 April.
    expect(next).toMatchObject({
      ok: true,
      value: { days: -1.5, leaveYearStart: "2027-04-01" },
    });
  });

  it("refuses 0, days that aren't halves, and a blank reason", async () => {
    const adjust = (days: number, reason = "Because") =>
      data.addAdjustment(
        {
          workerId: luka.id,
          typeId: annual.id,
          days,
          reason,
          leaveYear: "this",
        },
        today,
      );

    expect(await adjust(0)).toEqual({ ok: false, failure: "notHalves" });
    expect(await adjust(1.25)).toEqual({ ok: false, failure: "notHalves" });
    expect(await adjust(2, "  ")).toEqual({
      ok: false,
      failure: "noReason",
    });
    expect(await readAdjustments(db, [luka.id])).toEqual([]);
  });

  it("refuses a Type that doesn't count for the Worker, and a Worker Time doesn't hold", async () => {
    expect(
      await data.addAdjustment(
        {
          workerId: luka.id,
          typeId: sickness.id,
          days: 1,
          reason: "Because",
          leaveYear: "this",
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "typeNotCounted" });
    expect(
      await data.addAdjustment(
        {
          workerId: "01KH0000000000000000000000",
          typeId: annual.id,
          days: 1,
          reason: "Because",
          leaveYear: "this",
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "workerNotFound" });
  });
});

describe("An Adjustment", () => {
  it("is never changed or removed, whoever writes", async () => {
    const made = await data.addAdjustment(
      {
        workerId: catalina.id,
        typeId: annual.id,
        days: 1,
        reason: "Worked a Holiday",
        leaveYear: "this",
      },
      today,
    );
    if (!made.ok) throw new Error("refused");
    const { id } = made.value;

    await expect(
      sql`update adjustments set days = 2 where id = ${id}`.execute(owner),
    ).rejects.toThrow(/never changed or removed/);
    await expect(
      sql`delete from adjustments where id = ${id}`.execute(owner),
    ).rejects.toThrow(/never changed or removed/);
    expect(await readAdjustments(db, [catalina.id])).toMatchObject([
      { id, days: 1 },
    ]);
  });
});

describe("The Entitlements Section", () => {
  it("lists Workers in use by name, searched by name, Account or Country, and paged", async () => {
    const all = await data.searchWorkers("", { page: 1, size: 100 });
    const names = all.workers.map(({ name }) => name);
    expect(names.slice(0, 3)).toEqual([
      "Aigerim Seitkali",
      "Aminata Diop",
      "Andrés Paredes",
    ]);
    expect(all.workers.find(({ id }) => id === sanne.id)).toEqual({
      id: sanne.id,
      name: "Sanne Visser",
      country: "NL",
      accountId: seededAccount("Acme Construction"),
      accountName: "Acme Construction",
      startDate: "2021-03-15",
      leavingDate: null,
    });

    const byName = await data.searchWorkers("sanne", { page: 1 });
    expect(byName.workers.map(({ name }) => name)).toEqual(["Sanne Visser"]);
    const byAccount = await data.searchWorkers("acme", { page: 1, size: 100 });
    expect(byAccount.workers.map(({ name }) => name)).toContain(
      "Catalina Muñoz",
    );
    const byCountry = await data.searchWorkers("japan", { page: 1 });
    expect(byCountry.workers.map(({ name }) => name)).toContain(
      "Kenji Watanabe",
    );

    const second = await data.searchWorkers("", { page: 2, size: 5 });
    expect(second.page).toBe(2);
    expect(second.workers.map(({ name }) => name)).toEqual(names.slice(5, 10));
  });

  it("lists the Adjustments made, newest first, a Worker's alone or the newest among the Workers matched", async () => {
    for (const reason of ["First", "Second", "Third"]) {
      await data.addAdjustment(
        {
          workerId: luka.id,
          typeId: annual.id,
          days: 0.5,
          reason,
          leaveYear: "this",
        },
        today,
      );
    }

    const luka2 = await data.madeAdjustments({ workerId: luka.id, limit: 2 });
    expect(luka2.adjustments.map(({ reason }) => reason)).toEqual([
      "Third",
      "Second",
    ]);
    expect(luka2.more).toBe(true);
    expect(luka2.adjustments[0]).toMatchObject({
      workerId: luka.id,
      workerName: "Luka Kovačević",
      typeName: "Annual leave",
    });

    const matched = await data.madeAdjustments({ query: "acme", limit: 20 });
    expect(
      new Set(matched.adjustments.map(({ workerName }) => workerName)),
    ).toEqual(new Set(["Sanne Visser", "Catalina Muñoz"]));
    expect(matched.more).toBe(false);
  });

  it("cuts a Type on Accrual by the days a Type pausing it took, as the Worker's Balance does", async () => {
    const irish = await policies.addType({
      name: "Irish annual leave",
      family: "leave",
    });
    if (!irish.ok) throw new Error("Irish annual leave was refused");
    const ireland = await policies.addPolicy({
      country: "IE",
      region: null,
      accountId: null,
    });
    if (!ireland.ok) throw new Error("Ireland's Policy was refused");
    await policies.setPolicyType(
      ireland.value.id,
      irish.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 24,
          carryOver: noCarryOver,
          accrual: "monthly",
          pausedBy: [sickness.id],
        },
      },
      setUpDay,
    );
    // All of May off sick, weekends included: May's whole share of 2.
    const sick = await createTimeOffData(
      db,
      alice,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: aoife.id,
        typeId: sickness.id,
        firstDay: "2026-05-01",
        lastDay: "2026-05-31",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(sick.ok).toBe(true);

    const page = await entitlementsPageData(
      data,
      policies,
      { query: "Aoife", page: 1, adjustments: 20, view: "entitlements" },
      today,
      (workerId, years) =>
        createTimeData(db).workingCalendarInput(workerId, years),
    );
    const row = page.rows.find(({ id }) => id === aoife.id)!;
    const { current } = row.entitlements.find(
      ({ type }) => type.id === irish.value.id,
    )!;

    expect(current.days).toBeCloseTo(22, 9);
    expect(current.paused).toMatchObject({ days: 31 });
  });

  it("gives a Worker's Balances their Adjustments", async () => {
    const timeOff = createTimeOffData(db, alice, memoryPublisher());
    const figures = await timeOff.leaveYearFigures([sanne.id], { today });
    expect(figures.get(sanne.id)!.adjustments).toMatchObject([
      { typeId: annual.id, days: 3, leaveYearStart: "2026-01-01" },
    ]);
  });
});
