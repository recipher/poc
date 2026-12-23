// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  offCycleEvent,
  offCycleRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  payrollProviderEvent,
  payrollProviderRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// Finding Pay runs: each Pay run's effective Operations team and Payroll
// provider, worked out from Track's Copies as it's read, and the Pay runs
// list's filters, alone and combined, read back through Track's data.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** The Pay run received from `schedule`: its id. */
async function payRunOf(schedule: ReturnType<typeof scheduleRecord>) {
  await receive(db, scheduleEvent(schedule));
  for (const view of ["active", "historical"] as const) {
    for (const { id } of await track.listPayRuns({ view })) {
      if ((await track.readPayRun(id))?.scheduleId === schedule.id) return id;
    }
  }
  throw new Error("Not received");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a Pay run's effective Operations team and Payroll provider", () => {
  it("are its Legal Entity's team, and its Pay group's provider or else its Legal Entity's, following reassignments straight away", async () => {
    const team = operationsTeamRecord({ name: "UK Payroll" });
    const otherTeam = operationsTeamRecord({ name: "DACH Payroll" });
    const provider = payrollProviderRecord({ name: "PayCo" });
    const groupProvider = payrollProviderRecord({ name: "BetaPay" });
    for (const each of [team, otherTeam]) {
      await receive(db, operationsTeamEvent("Operations team added", each));
    }
    for (const each of [provider, groupProvider]) {
      await receive(db, payrollProviderEvent("Payroll provider added", each));
    }
    const legalEntity = legalEntityRecord({
      operationsTeamId: team.id,
      payrollProviderId: provider.id,
    });
    const payGroup = payGroupRecord({ legalEntityId: legalEntity.id });
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, payGroupEvent("Pay group added", payGroup));
    const id = await payRunOf(scheduleRecord({ payGroupId: payGroup.id }));
    const listed = async () =>
      (await track.listPayRuns()).find((payRun) => payRun.id === id);

    expect(await listed()).toMatchObject({
      operationsTeam: { id: team.id, name: "UK Payroll" },
      payrollProvider: { id: provider.id, name: "PayCo" },
    });

    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        ...legalEntity,
        operationsTeamId: otherTeam.id,
        version: 2,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group changed", {
        ...payGroup,
        payrollProviderId: groupProvider.id,
        version: 2,
      }),
    );

    expect(await listed()).toMatchObject({
      operationsTeam: { id: otherTeam.id, name: "DACH Payroll" },
      payrollProvider: { id: groupProvider.id, name: "BetaPay" },
    });
    expect(await track.readPayRun(id)).toMatchObject({
      operationsTeam: { name: "DACH Payroll" },
      payrollProvider: { name: "BetaPay" },
    });
  });

  it("are none while its Legal Entity has none, and named by id while their Copies lag", async () => {
    const teamId = testId("T");
    const legalEntity = legalEntityRecord({ operationsTeamId: teamId });
    const payGroup = payGroupRecord({ legalEntityId: legalEntity.id });
    const bare = await payRunOf(scheduleRecord({ payGroupId: testId("P") }));
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, payGroupEvent("Pay group added", payGroup));
    const lagging = await payRunOf(scheduleRecord({ payGroupId: payGroup.id }));

    const listings = await track.listPayRuns();
    expect(listings.find(({ id }) => id === bare)).toMatchObject({
      operationsTeam: null,
      payrollProvider: null,
    });
    expect(listings.find(({ id }) => id === lagging)).toMatchObject({
      operationsTeam: { id: teamId, name: teamId },
      payrollProvider: null,
    });
  });
});

/** The test file's Milestones, planned on `dates` instead. */
const plannedOn = (dates: [string, string, string]) =>
  scheduleRecord({ payGroupId: "" }).milestones.map((milestone, index) => ({
    ...milestone,
    plannedDate: dates[index]!,
  }));

// Two Accounts' Pay runs, one of each Cycle kind and status, with Copies
// naming them all, received once for every filter's test.
const acme = accountRecord({ name: "Acme Construction" });
const bolt = accountRecord({ name: "Bolt Logistics" });
const ukTeam = operationsTeamRecord({ name: "UK Payroll" });
const dachTeam = operationsTeamRecord({ name: "DACH Payroll" });
const payCo = payrollProviderRecord({ name: "PayCo" });
const betaPay = payrollProviderRecord({ name: "BetaPay" });
const acmeEntity = legalEntityRecord({
  legalName: "Zephyr Payroll Ltd",
  accountId: acme.id,
  operationsTeamId: ukTeam.id,
  payrollProviderId: payCo.id,
});
const boltEntity = legalEntityRecord({
  legalName: "Bolt GmbH",
  country: "DE",
  region: null,
  accountId: bolt.id,
  operationsTeamId: dachTeam.id,
});
const monthly = payGroupRecord({
  legalEntityId: acmeEntity.id,
  name: "Zephyr monthly",
});
const weekly = payGroupRecord({
  legalEntityId: acmeEntity.id,
  name: "Zephyr weekly",
  payrollProviderId: betaPay.id,
});
const boltGroup = payGroupRecord({
  legalEntityId: boltEntity.id,
  name: "Bolt staff",
});
await receive(db, accountEvent("Account added", acme));
await receive(db, accountEvent("Account added", bolt));
for (const each of [ukTeam, dachTeam]) {
  await receive(db, operationsTeamEvent("Operations team added", each));
}
for (const each of [payCo, betaPay]) {
  await receive(db, payrollProviderEvent("Payroll provider added", each));
}
await receive(db, legalEntityEvent("Legal Entity added", acmeEntity));
await receive(db, legalEntityEvent("Legal Entity added", boltEntity));
for (const each of [monthly, weekly, boltGroup]) {
  await receive(db, payGroupEvent("Pay group added", each));
}

/** Acme's Regular cycle for January: Not started, and Overdue. */
const acmeRegular = await payRunOf(scheduleRecord({ payGroupId: monthly.id }));
/** Acme's Supplementary cycle for February: In progress. */
const acmeSupplementary = await payRunOf(
  scheduleRecord({
    payGroupId: weekly.id,
    supplementaryCycleId: testId("SC"),
    periodFirstDay: "2027-02-01",
    periodLastDay: "2027-02-28",
    payDate: "2027-02-26",
    milestones: plannedOn(["2027-02-15", "2027-02-22", "2027-02-26"]),
  }),
);
/** Bolt's Off-cycle in March: Blocked. */
const boltOffCycle = await payRunOf(
  scheduleRecord({
    payGroupId: boltGroup.id,
    offCycleId: testId("OC"),
    periodFirstDay: null,
    periodLastDay: null,
    payDate: "2027-03-12",
    milestones: plannedOn(["2027-03-01", "2027-03-08", "2027-03-12"]),
  }),
);
/** Bolt's Regular cycle for December: Completed, so historical. */
const boltDecember = await payRunOf(
  scheduleRecord({
    payGroupId: boltGroup.id,
    periodFirstDay: "2026-12-01",
    periodLastDay: "2026-12-31",
    payDate: "2026-12-30",
    milestones: plannedOn(["2026-12-18", "2026-12-23", "2026-12-30"]),
  }),
);
/** Bolt's Off-cycle in April, Archived in Entities: Cancelled. */
const cancelledOffCycle = offCycleRecord({ payGroupId: boltGroup.id });
const boltCancelled = await payRunOf(
  scheduleRecord({
    payGroupId: boltGroup.id,
    offCycleId: cancelledOffCycle.id,
    periodFirstDay: null,
    periodLastDay: null,
    payDate: "2027-04-09",
    milestones: plannedOn(["2027-01-04", "2027-04-02", "2027-04-09"]),
  }),
);
await receive(
  db,
  offCycleEvent("Off-cycle archived", {
    ...cancelledOffCycle,
    archived: true,
  }),
);
{
  const supplementary = (await track.readPayRun(acmeSupplementary))!;
  await track.moveMilestone(
    acmeSupplementary,
    supplementary.milestones[0]!.id,
    { state: "completed" },
  );
  const offCycle = (await track.readPayRun(boltOffCycle))!;
  await track.moveMilestone(boltOffCycle, offCycle.milestones[1]!.id, {
    state: "blocked",
    reason: "Waiting on bank details",
  });
  const december = (await track.readPayRun(boltDecember))!;
  for (const milestone of december.milestones) {
    await track.moveMilestone(boltDecember, milestone.id, {
      state: "completed",
    });
  }
}

const received = [
  acmeRegular,
  acmeSupplementary,
  boltOffCycle,
  boltDecember,
  boltCancelled,
];

/** The ids `listPayRuns(options)` lists of those received just above. */
async function listed(options: Parameters<typeof track.listPayRuns>[0]) {
  return (await track.listPayRuns(options))
    .map(({ id }) => id)
    .filter((id) => received.includes(id));
}

describe("filtering the Pay runs list", () => {
  it("searches Pay group and Legal Entity names, ignoring case", async () => {
    expect(await listed({ search: "zephyr gmbh" })).toEqual([]);
    expect(await listed({ search: "zephyr" })).toEqual([
      acmeRegular,
      acmeSupplementary,
    ]);
    expect(await listed({ search: "weekly" })).toEqual([acmeSupplementary]);
    expect(await listed({ search: "gmbh" })).toEqual([boltOffCycle]);
    expect(await listed({ search: "  " })).toEqual([
      acmeRegular,
      acmeSupplementary,
      boltOffCycle,
    ]);
  });

  it("narrows to an Account, a Legal Entity or a Pay group, by Entities' ids", async () => {
    expect(await listed({ accountId: bolt.id })).toEqual([boltOffCycle]);
    expect(await listed({ legalEntityId: acmeEntity.id })).toEqual([
      acmeRegular,
      acmeSupplementary,
    ]);
    expect(await listed({ payGroupId: weekly.id })).toEqual([
      acmeSupplementary,
    ]);
  });

  it("narrows to an effective Operations team or Payroll provider", async () => {
    expect(await listed({ operationsTeamId: ukTeam.id })).toEqual([
      acmeRegular,
      acmeSupplementary,
    ]);
    // The Pay group's own provider, over its Legal Entity's.
    expect(await listed({ payrollProviderId: payCo.id })).toEqual([
      acmeRegular,
    ]);
    expect(await listed({ payrollProviderId: betaPay.id })).toEqual([
      acmeSupplementary,
    ]);
  });

  it("narrows to a Cycle kind", async () => {
    expect(await listed({ cycleKind: "regular" })).toEqual([acmeRegular]);
    expect(await listed({ cycleKind: "supplementary" })).toEqual([
      acmeSupplementary,
    ]);
    expect(await listed({ cycleKind: "off-cycle" })).toEqual([boltOffCycle]);
  });

  it("narrows to a Pay run status, in either view", async () => {
    expect(await listed({ status: "not-started" })).toEqual([acmeRegular]);
    expect(await listed({ status: "in-progress" })).toEqual([
      acmeSupplementary,
    ]);
    expect(await listed({ status: "blocked" })).toEqual([boltOffCycle]);
    expect(await listed({ status: "completed" })).toEqual([]);
    expect(await listed({ view: "historical", status: "completed" })).toEqual([
      boltDecember,
    ]);
    expect(await listed({ view: "historical", status: "cancelled" })).toEqual([
      boltCancelled,
    ]);
    expect(await listed({ view: "historical", overdue: true })).toEqual([]);
  });

  it("narrows to the Overdue, by today's UTC date", async () => {
    expect(await listed({ overdue: true })).toEqual([acmeRegular]);

    vi.setSystemTime(new Date("2027-03-02T09:00:00.000Z"));
    expect(await listed({ overdue: true })).toEqual([
      acmeRegular,
      acmeSupplementary,
      boltOffCycle,
    ]);
  });

  it("narrows to Pay dates from and to a day, both included", async () => {
    expect(await listed({ payDateFrom: "2027-02-26" })).toEqual([
      acmeSupplementary,
      boltOffCycle,
    ]);
    expect(await listed({ payDateTo: "2027-02-26" })).toEqual([
      acmeRegular,
      acmeSupplementary,
    ]);
    expect(
      await listed({ payDateFrom: "2027-02-01", payDateTo: "2027-02-28" }),
    ).toEqual([acmeSupplementary]);
    expect(
      await listed({
        view: "historical",
        payDateFrom: "2026-12-01",
        payDateTo: "2026-12-31",
      }),
    ).toEqual([boltDecember]);
  });

  it("combines filters, every one narrowing further", async () => {
    expect(await listed({ accountId: acme.id, status: "in-progress" })).toEqual(
      [acmeSupplementary],
    );
    expect(
      await listed({
        search: "zephyr",
        operationsTeamId: ukTeam.id,
        cycleKind: "regular",
        overdue: true,
        payDateTo: "2027-01-31",
      }),
    ).toEqual([acmeRegular]);
    expect(
      await listed({ accountId: bolt.id, operationsTeamId: ukTeam.id }),
    ).toEqual([]);
    expect(
      await listed({ search: "zephyr", overdue: true, status: "in-progress" }),
    ).toEqual([]);
  });

  it("lists none to anyone but an Administrator, however filtered", async () => {
    const owner = trackDataOf(db, {
      grants: { [`account:${acme.id}`]: ["owner"] },
    });

    expect(await owner.listPayRuns({ accountId: acme.id })).toEqual([]);
  });
});

describe("what the Pay runs list can be filtered by", () => {
  it("offers the Accounts, Legal Entities, Operations teams and Payroll providers of the Pay runs the User may see, by name", async () => {
    const options = await track.listPayRunFilterOptions();
    expect(options.held).toBe(true);

    const of = (named: { id: string; name: string }[], ids: string[]) =>
      named.filter(({ id }) => ids.includes(id)).map(({ name }) => name);
    expect(of(options.accounts, [acme.id, bolt.id])).toEqual([
      "Acme Construction",
      "Bolt Logistics",
    ]);
    expect(of(options.legalEntities, [acmeEntity.id, boltEntity.id])).toEqual([
      "Bolt GmbH",
      "Zephyr Payroll Ltd",
    ]);
    expect(of(options.operationsTeams, [ukTeam.id, dachTeam.id])).toEqual([
      "DACH Payroll",
      "UK Payroll",
    ]);
    expect(of(options.payrollProviders, [payCo.id, betaPay.id])).toEqual([
      "BetaPay",
      "PayCo",
    ]);
    // Each once, however many Pay runs name it.
    expect(options.accounts.filter(({ id }) => id === acme.id)).toHaveLength(1);
  });

  it("offers nothing to anyone who sees no Pay run", async () => {
    const owner = trackDataOf(db, {
      grants: { [`account:${acme.id}`]: ["owner"] },
    });

    expect(await owner.listPayRunFilterOptions()).toEqual({
      held: false,
      accounts: [],
      legalEntities: [],
      operationsTeams: [],
      payrollProviders: [],
    });
  });
});
