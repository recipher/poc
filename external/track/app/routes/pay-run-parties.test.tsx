import { testDb } from "@poc/db/testing";
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  milestones,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  payrollProviderEvent,
  payrollProviderRecord,
  scheduleEvent,
  scheduleRecord,
} from "../test/events.ts";
import { memberOf, viewerOf } from "../test/payroll-teams.ts";
import { renderAt } from "../test/render";

// Who each of a Pay run's Milestones involves, as its Milestones table names
// them from the Schedule Events and Copies Track received.

const db = await testDb<DB>();
const track = trackDataOf(db);

const [inputs, approved, payDate] = milestones;

/** The sample Milestones, with these Parties in order. */
const withParties = (...parties: string[][]) =>
  [inputs!, approved!, payDate!].map((milestone, index) => ({
    ...milestone,
    parties: parties[index]!,
  }));

/**
 * A Pay run whose Pay group's own Payroll provider runs its payroll, not
 * its Legal Entity's, with a Copy of each of its Parties unless `missing`.
 */
async function aPayRun(
  scheduled = withParties(
    ["operationsTeam", "payrollProvider", "legalEntity", "account"],
    ["payrollProvider", "account"],
    ["legalEntity"],
  ),
  { missing = false } = {},
) {
  const account = accountRecord({ name: "Acme" });
  const team = operationsTeamRecord({ name: "UK Payroll" });
  const provider = payrollProviderRecord({ name: "PayCo" });
  const otherProvider = payrollProviderRecord({ name: "Not this one" });
  const legalEntity = legalEntityRecord({
    legalName: "Acme Ltd",
    accountId: account.id,
    operationsTeamId: team.id,
    payrollProviderId: otherProvider.id,
  });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    payrollProviderId: provider.id,
  });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  if (!missing) {
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, accountEvent("Account added", account));
    await receive(db, operationsTeamEvent("Operations team added", team));
    for (const each of [provider, otherProvider]) {
      await receive(db, payrollProviderEvent("Payroll provider added", each));
    }
  }
  const schedule = scheduleRecord({
    payGroupId: payGroup.id,
    milestones: scheduled,
  });
  await receive(db, scheduleEvent(schedule));
  const [listed] = await track.listPayRuns({ payGroupId: payGroup.id });
  return { id: listed!.id, account, team, provider, schedule };
}

/** Each Milestone's name and its Parties, as the table shows them. */
async function partiesShown() {
  const table = await screen.findByRole("table", { name: "Milestones" });
  const column = within(table)
    .getAllByRole("columnheader")
    .findIndex(({ textContent }) => textContent === "Parties");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => {
      const cells = within(row).getAllByRole("cell");
      return [cells[0]!.textContent, cells[column]?.textContent];
    });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a Pay run's Milestones table", () => {
  it.each([
    ["an Administrator", () => ({})],
    [
      "a Payroll team member",
      ({ team }: Awaited<ReturnType<typeof aPayRun>>) => ({
        grants: memberOf(team.id),
      }),
    ],
    [
      "an Account-level User",
      ({ account }: Awaited<ReturnType<typeof aPayRun>>) => ({
        grants: viewerOf(account.id),
      }),
    ],
  ])("names each Milestone's Parties in order, to %s", async (_, viewing) => {
    const payRun = await aPayRun();
    renderAt(`/pay-runs/${payRun.id}`, { db, ...viewing(payRun) });

    expect(await partiesShown()).toEqual([
      ["Inputs due", "Acme, Acme Ltd, PayCo, UK Payroll"],
      ["Payroll approved", "Acme, PayCo"],
      ["Pay date", "Acme Ltd"],
    ]);
  });

  it("names a Party by its current name", async () => {
    const { id, provider } = await aPayRun();
    await receive(
      db,
      payrollProviderEvent("Payroll provider changed", {
        ...provider,
        name: "PayCo Global",
        version: 2,
      }),
    );
    renderAt(`/pay-runs/${id}`, { db });

    expect((await partiesShown())[1]).toEqual([
      "Payroll approved",
      "Acme, PayCo Global",
    ]);
  });

  it("shows the kind of a Party no Copy names", async () => {
    const { id } = await aPayRun(undefined, { missing: true });
    renderAt(`/pay-runs/${id}`, { db });

    expect((await partiesShown())[0]).toEqual([
      "Inputs due",
      "Account, Legal entity, Payroll provider, Operations team",
    ]);
  });

  it("leaves out a kind of Party it doesn't know, and shows none for a Milestone whose Parties it doesn't", async () => {
    const { id } = await aPayRun(
      withParties(["auditor", "account"], ["auditor"], ["legalEntity"]),
    );
    // As a Milestone Track held before it kept Parties.
    await db
      .updateTable("payRunMilestones")
      .set({ parties: null })
      .where("payRunId", "=", id)
      .where("name", "=", "Pay date")
      .execute();
    renderAt(`/pay-runs/${id}`, { db });

    expect(await partiesShown()).toEqual([
      ["Inputs due", "Acme"],
      ["Payroll approved", ""],
      ["Pay date", ""],
    ]);
  });

  it("takes a later Schedule version's Parties, on carried-forward and new Milestones alike", async () => {
    const { id, schedule } = await aPayRun();
    await receive(
      db,
      scheduleEvent(
        scheduleRecord({
          payGroupId: schedule.payGroupId,
          number: 2,
          supersededScheduleId: schedule.id,
          milestones: [
            { ...inputs!, parties: ["operationsTeam"] },
            {
              ...approved!,
              name: "Payslips checked",
              parties: ["payrollProvider"],
            },
            { ...payDate!, parties: ["legalEntity", "account"] },
          ],
        }),
      ),
    );
    renderAt(`/pay-runs/${id}`, { db });

    expect(await partiesShown()).toEqual([
      ["Inputs due", "UK Payroll"],
      ["Payslips checked", "PayCo"],
      ["Pay date", "Acme, Acme Ltd"],
    ]);
  });
});
