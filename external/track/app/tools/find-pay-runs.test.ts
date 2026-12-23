// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { ScheduleMilestone } from "@poc/events";
import { resultLimitBytes } from "@poc/tools";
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
import { trackTool, withTrack } from "../test/tools.ts";

// Finding Pay runs, as the Pay runs list finds them: the same data, the
// same visibility and the same order, a page at a time. One database for
// the file: each test's Accounts are its own, and filters by them keep a
// test to its own Pay runs.

const db = await testDb<DB>();
const administrator = trackDataOf(db);
const { run, result } = trackTool<{
  today: string;
  total: number;
  page: number;
  pages: number;
  payRuns: Record<string, unknown>[];
}>(db, "find_pay_runs");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

/** A new Account with a Legal Entity of its own, its team and provider. */
async function anAccount(name = "Acme Construction") {
  const account = accountRecord({ name });
  await receive(db, accountEvent("Account added", account));
  const operationsTeam = operationsTeamRecord({ name: "UK Payroll" });
  await receive(
    db,
    operationsTeamEvent("Operations team added", operationsTeam),
  );
  const payrollProvider = payrollProviderRecord({ name: "PayCo" });
  await receive(
    db,
    payrollProviderEvent("Payroll provider added", payrollProvider),
  );
  const legalEntity = legalEntityRecord({
    accountId: account.id,
    legalName: `${name} Ltd`,
    operationsTeamId: operationsTeam.id,
    payrollProviderId: payrollProvider.id,
  });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  return { account, legalEntity, operationsTeam, payrollProvider };
}

/** A Pay run of a new Pay group of `legalEntityId`, paid on `payDate`. */
async function aPayRun(
  legalEntityId: string,
  {
    name = "Monthly staff",
    payDate = "2027-01-29",
    milestones,
  }: { name?: string; payDate?: string; milestones?: ScheduleMilestone[] } = {},
) {
  const payGroup = payGroupRecord({ legalEntityId, name });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(
    db,
    scheduleEvent(
      scheduleRecord({
        payGroupId: payGroup.id,
        payDate,
        ...(milestones && { milestones }),
      }),
    ),
  );
  const [payRun] = await administrator.listPayRuns({
    payGroupId: payGroup.id,
  });
  return { id: payRun!.id, payGroup };
}

describe("find_pay_runs", () => {
  it("finds the active Pay runs by default, soonest Pay date first, each with the names behind its ids, its effective team and provider, and its link", async () => {
    const { account, legalEntity, operationsTeam, payrollProvider } =
      await anAccount();
    const later = await aPayRun(legalEntity.id, {
      name: "Weekly staff",
      payDate: "2027-02-26",
    });
    const sooner = await aPayRun(legalEntity.id);

    expect(await result({ account: account.id })).toEqual({
      today: "2027-01-20",
      total: 2,
      page: 1,
      pages: 1,
      payRuns: [
        {
          id: sooner.id,
          link: `/track/pay-runs/${sooner.id}`,
          cycleKind: "regular",
          payDate: "2027-01-29",
          status: "not-started",
          overdue: true,
          nextMilestone: { name: "Inputs due", plannedDate: "2027-01-18" },
          archived: false,
          payGroup: { id: sooner.payGroup.id, name: "Monthly staff" },
          legalEntity: { id: legalEntity.id, name: "Acme Construction Ltd" },
          account: { id: account.id, name: "Acme Construction" },
          operationsTeam: { id: operationsTeam.id, name: "UK Payroll" },
          payrollProvider: { id: payrollProvider.id, name: "PayCo" },
        },
        expect.objectContaining({
          id: later.id,
          link: `/track/pay-runs/${later.id}`,
          payDate: "2027-02-26",
        }),
      ],
      bytes: expect.any(Number),
    });
  });

  it("pages, at most 10 a page with its exact total, the last page for one past the end, and a full page of the longest names and ids fits in a result", async () => {
    const long = (what: string, characters: number) =>
      `${what} ${"é".repeat(characters)}`.slice(0, characters);
    const { account, legalEntity, operationsTeam, payrollProvider } =
      await anAccount(long("Account", 100));
    await receive(
      db,
      operationsTeamEvent("Operations team changed", {
        ...operationsTeam,
        name: long("Team", 100),
        version: 2,
      }),
    );
    await receive(
      db,
      payrollProviderEvent("Payroll provider changed", {
        ...payrollProvider,
        name: long("Provider", 100),
        version: 2,
      }),
    );
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        ...legalEntity,
        legalName: long("Legal", 200),
        version: 2,
      }),
    );
    for (let day = 1; day <= 11; day += 1) {
      await aPayRun(legalEntity.id, {
        name: long(`Pay group ${day}`, 100),
        payDate: `2027-03-${String(day).padStart(2, "0")}`,
        milestones: milestones.map((milestone) => ({
          ...milestone,
          name: long(milestone.name, 100),
        })),
      });
    }

    const first = await result({ account: account.id });
    expect(first).toMatchObject({ total: 11, page: 1, pages: 2 });
    expect(first.payRuns).toHaveLength(10);
    expect(first.payRuns[0]).toMatchObject({ payDate: "2027-03-01" });
    expect(first.bytes).toBeLessThan(resultLimitBytes);
    expect((first.payRuns[0]!.legalEntity as { name: string }).name).toMatch(
      /^Legal é+…$/,
    );

    const second = await result({ account: account.id, page: 2 });
    expect(second).toMatchObject({ total: 11, page: 2, pages: 2 });
    expect(second.payRuns.map(({ payDate }) => payDate)).toEqual([
      "2027-03-11",
    ]);
    expect(await result({ account: account.id, page: 9 })).toMatchObject({
      page: 2,
      payRuns: [expect.objectContaining({ payDate: "2027-03-11" })],
    });
  });

  it("finds the historical Pay runs, Completed and Cancelled, latest Pay date first", async () => {
    const { account, legalEntity } = await anAccount();
    const earlier = await aPayRun(legalEntity.id, { payDate: "2027-01-08" });
    const later = await aPayRun(legalEntity.id, { payDate: "2027-01-22" });
    await aPayRun(legalEntity.id, { payDate: "2027-01-15" });
    for (const { id } of [earlier, later]) await completed(id);

    const found = await result({ account: account.id, view: "historical" });
    expect(found.payRuns.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: later.id, status: "completed" },
      { id: earlier.id, status: "completed" },
    ]);
    expect(
      (await result({ account: account.id })).payRuns.map(
        ({ payDate }) => payDate,
      ),
    ).toEqual(["2027-01-15"]);
  });

  it("narrows by each id it takes: Account, Legal Entity, Pay group, Operations team and Payroll provider", async () => {
    const first = await anAccount("Acme Construction");
    const second = await anAccount("Brightwater Studios");
    const firsts = await aPayRun(first.legalEntity.id);
    const seconds = await aPayRun(second.legalEntity.id);
    const ids = async (input: Record<string, unknown>) =>
      (await result(input)).payRuns.map(({ id }) => id);

    expect(await ids({ account: first.account.id })).toEqual([firsts.id]);
    expect(await ids({ legalEntity: second.legalEntity.id })).toEqual([
      seconds.id,
    ]);
    expect(await ids({ payGroup: firsts.payGroup.id })).toEqual([firsts.id]);
    expect(await ids({ operationsTeam: second.operationsTeam.id })).toEqual([
      seconds.id,
    ]);
    expect(await ids({ payrollProvider: first.payrollProvider.id })).toEqual([
      firsts.id,
    ]);
  });

  it("narrows by Cycle kind, status, Overdue and Pay date range, each and together", async () => {
    const { account, legalEntity } = await anAccount();
    const overdue = await aPayRun(legalEntity.id, { payDate: "2027-01-29" });
    const coming = await aPayRun(legalEntity.id, {
      payDate: "2027-03-31",
      milestones: milestones.map((milestone) => ({
        ...milestone,
        plannedDate: "2027-03-25",
      })),
    });
    const blocked = await aPayRun(legalEntity.id, {
      payDate: "2027-04-30",
      milestones: milestones.map((milestone) => ({
        ...milestone,
        plannedDate: "2027-04-25",
      })),
    });
    const [first] = (await administrator.readPayRun(blocked.id))!.milestones;
    await administrator.moveMilestone(blocked.id, first!.id, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    const ids = async (input: Record<string, unknown>) =>
      (await result({ account: account.id, ...input })).payRuns.map(
        ({ id }) => id,
      );

    expect(await ids({ cycle: "regular" })).toEqual([
      overdue.id,
      coming.id,
      blocked.id,
    ]);
    expect(await ids({ cycle: "off-cycle" })).toEqual([]);
    expect(await ids({ status: "blocked" })).toEqual([blocked.id]);
    expect(await ids({ overdue: true })).toEqual([overdue.id]);
    expect(
      await ids({ payDateFrom: "2027-03-31", payDateTo: "2027-04-30" }),
    ).toEqual([coming.id, blocked.id]);
    expect(
      await ids({ payDateFrom: "2027-03-31", status: "not-started" }),
    ).toEqual([coming.id]);
  });

  it("includes the Pay runs under an Archived parent, saying so", async () => {
    const { account, legalEntity } = await anAccount();
    const payRun = await aPayRun(legalEntity.id);
    await receive(
      db,
      accountEvent("Account archived", {
        ...account,
        archived: true,
        version: account.version + 1,
      }),
    );

    expect((await result({ account: account.id })).payRuns).toEqual([
      expect.objectContaining({ id: payRun.id, archived: true }),
    ]);
  });

  it("finds an Account Owner's own Accounts' Pay runs and nobody else's", async () => {
    const own = await anAccount("Acme Construction");
    const theirs = await anAccount("Cobalt Facilities");
    const owned = await aPayRun(own.legalEntity.id);
    await aPayRun(theirs.legalEntity.id);
    const owner = {
      grants: withTrack({
        [`account:${own.account.id}`]: ["can_view_legal_entities"],
      }),
    };

    const found = await result({}, owner);
    expect(found.payRuns.map(({ id }) => id)).toEqual([owned.id]);
    expect(found).not.toHaveProperty("note");
    expect((await result({ account: theirs.account.id }, owner)).total).toBe(0);
  });

  it("answers 403 to a Worker, who may not use Track's Tools", async () => {
    expect(
      await run(
        {},
        { grants: { "worker:01KH0000000000000000000WK1": ["owner"] } },
      ),
    ).toEqual({ status: 403 });
  });

  it("answers 503, and nothing, when FGA doesn't answer", async () => {
    expect(await run({}, { unavailable: true })).toEqual({ status: 503 });
  });

  it("refuses a name where an id belongs, as invalid input", async () => {
    expect(await run({ account: "Acme Construction" })).toMatchObject({
      status: 200,
      refusal: { reason: "invalid_input" },
    });
  });
});

/** Completes every Milestone of the Pay run `id`, as an Administrator. */
async function completed(id: string) {
  for (const milestone of (await administrator.readPayRun(id))!.milestones) {
    await administrator.moveMilestone(id, milestone.id, { state: "completed" });
  }
}
