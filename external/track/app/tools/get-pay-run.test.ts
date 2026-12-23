// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { resultLimitBytes } from "@poc/tools";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  milestones,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { trackTool, withTrack } from "../test/tools.ts";
import { withheldNote } from "./get-pay-run.ts";

// One Pay run's progress, as its Milestones tab shows it to the User: the
// same visibility and the same field split, and nothing of its History,
// Notes or Superseded snapshots. One database for the file: each test's
// Accounts and Pay runs are its own.

const db = await testDb<DB>();
const administrator = trackDataOf(db);
const { run, result } = trackTool<{
  note?: string;
  today: string;
  total: number;
  milestones: Record<string, unknown>[];
}>(db, "get_pay_run");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * A new Account's Pay run, its first Milestone Completed on 19 January
 * 2027 and its second Blocked with a reason: its id, and its Account's.
 */
async function aProgressedPayRun(schedule = {}) {
  const account = accountRecord({ name: "Acme Construction" });
  await receive(db, accountEvent("Account added", account));
  const legalEntity = legalEntityRecord({
    accountId: account.id,
    legalName: "Acme Construction Ltd",
  });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name: "Monthly staff",
  });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  const first = scheduleRecord({ payGroupId: payGroup.id, ...schedule });
  await receive(db, scheduleEvent(first));
  const [listed] = await administrator.listPayRuns({
    payGroupId: payGroup.id,
  });
  const id = listed!.id;
  const [inputs, approved] = (await administrator.readPayRun(id))!.milestones;
  vi.setSystemTime(new Date("2027-01-19T15:30:00.000Z"));
  await administrator.moveMilestone(id, inputs!.id, { state: "completed" });
  await administrator.moveMilestone(id, approved!.id, {
    state: "blocked",
    reason: "Waiting on the bank",
  });
  vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
  return { id, account, legalEntity, payGroup, first };
}

/** What an Account's Owner holds on `accountId`, with Track's Tools. */
const ownerOf = (accountId: string) => ({
  grants: withTrack({
    [`account:${accountId}`]: ["can_view_legal_entities"],
  }),
});

describe("get_pay_run", () => {
  it("gives an Administrator the Pay run with its ordered Milestones, their reasons and who Completed them, its Schedule version, today and its link", async () => {
    const { id, account, legalEntity, payGroup } = await aProgressedPayRun();

    expect(await result({ id })).toEqual({
      today: "2027-01-20",
      id,
      link: `/track/pay-runs/${id}`,
      cycleKind: "regular",
      payDate: "2027-01-29",
      periodFirstDay: "2027-01-01",
      periodLastDay: "2027-01-31",
      status: "blocked",
      overdue: false,
      nextMilestone: { name: "Payroll approved", plannedDate: "2027-01-25" },
      archived: false,
      payGroup: { id: payGroup.id, name: "Monthly staff" },
      legalEntity: { id: legalEntity.id, name: "Acme Construction Ltd" },
      account: { id: account.id, name: "Acme Construction" },
      operationsTeam: null,
      payrollProvider: null,
      scheduleVersion: 1,
      superseded: false,
      total: 3,
      milestones: [
        {
          name: "Inputs due",
          plannedDate: "2027-01-18",
          state: "completed",
          overdue: false,
          completedAt: "2027-01-19T15:30:00.000Z",
          completedBy: testUser.name,
        },
        {
          name: "Payroll approved",
          plannedDate: "2027-01-25",
          state: "blocked",
          overdue: false,
          reason: "Waiting on the bank",
        },
        {
          name: "Pay date",
          plannedDate: "2027-01-29",
          state: "pending",
          overdue: false,
        },
      ],
      bytes: expect.any(Number),
    });
  });

  it("says a Milestone is Overdue by today's UTC date", async () => {
    const { id } = await aProgressedPayRun();
    vi.setSystemTime(new Date("2027-01-26T00:30:00.000Z"));

    const found = await result({ id });
    expect(found.today).toBe("2027-01-26");
    expect(found).toMatchObject({ overdue: true });
    expect(found.milestones.map(({ overdue }) => overdue)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("withholds the reasons and who Completed each Milestone from an Account Owner, and says so in its note", async () => {
    const { id, account } = await aProgressedPayRun();

    const found = await result({ id }, ownerOf(account.id));
    expect(found.note).toBe(withheldNote);
    expect(found.milestones).toEqual([
      {
        name: "Inputs due",
        plannedDate: "2027-01-18",
        state: "completed",
        overdue: false,
        completedAt: "2027-01-19T15:30:00.000Z",
      },
      {
        name: "Payroll approved",
        plannedDate: "2027-01-25",
        state: "blocked",
        overdue: false,
      },
      {
        name: "Pay date",
        plannedDate: "2027-01-29",
        state: "pending",
        overdue: false,
      },
    ]);
    expect(JSON.stringify(found)).not.toContain("Waiting on the bank");
    expect(JSON.stringify(found)).not.toContain(testUser.email);
  });

  it("carries no note for an Administrator, who sees everything", async () => {
    const { id } = await aProgressedPayRun();
    expect(await result({ id })).not.toHaveProperty("note");
  });

  it("says whether an earlier Schedule version was Superseded, and holds the current one's number, with nothing of the snapshot", async () => {
    const { id, first } = await aProgressedPayRun();
    await receive(
      db,
      scheduleEvent(
        scheduleRecord({
          ...first,
          id: testId("S"),
          number: 2,
          supersededScheduleId: first.id,
          payDate: "2027-01-28",
          milestones: milestones.map((milestone) =>
            milestone.side === "pay-date"
              ? { ...milestone, plannedDate: "2027-01-28" }
              : milestone,
          ),
        }),
      ),
    );

    const found = await result({ id });
    expect(found).toMatchObject({
      payDate: "2027-01-28",
      scheduleVersion: 2,
      superseded: true,
    });
    expect(found).not.toHaveProperty("versions");
    expect(found).not.toHaveProperty("history");
  });

  it("answers not found for a Pay run of an Account the User doesn't view, in the words it uses for none at all", async () => {
    const { id } = await aProgressedPayRun();
    const other = accountRecord({ name: "Cobalt Facilities" });
    const notFound = {
      status: 200,
      refusal: {
        reason: "not_found",
        message: "No such Pay run among those the User can see.",
      },
    };

    expect(await run({ id }, ownerOf(other.id))).toEqual(notFound);
    expect(await run({ id: "01KH0000000000000000000PR9" })).toEqual(notFound);
  });

  it("answers 403 to a Worker, who may not use Track's Tools", async () => {
    const { id } = await aProgressedPayRun();
    expect(
      await run(
        { id },
        { grants: { "worker:01KH0000000000000000000WK1": ["owner"] } },
      ),
    ).toEqual({ status: 403 });
  });

  it("answers 503, and nothing, when FGA doesn't answer", async () => {
    const { id } = await aProgressedPayRun();
    expect(await run({ id }, { unavailable: true })).toEqual({ status: 503 });
  });

  it("gives the first 30 of a Pay run's 40 Milestones, Blocked with the longest names and reasons, in a result, saying there are more and where", async () => {
    const long = (what: string, characters: number) =>
      `${what} ${"é".repeat(characters)}`.slice(0, characters);
    const many = Array.from({ length: 40 }, (_, position) => ({
      ...milestones[0]!,
      position,
      name: long(`Milestone ${position}`, 100),
      role: null,
    }));
    const { id } = await aProgressedPayRun({ milestones: many });
    for (const milestone of (await administrator.readPayRun(id))!.milestones) {
      await administrator.moveMilestone(id, milestone.id, {
        state: "blocked",
        reason: long("Because", 200),
      });
    }

    const found = await result({ id });
    expect(found.total).toBe(40);
    expect(found.milestones).toHaveLength(30);
    expect(found.milestones[29]!.name).toMatch(/^Milestone 29 /);
    expect(found.note).toBe(
      "Only the first 30 of this Pay run's 40 Milestones are here: its page, at `link`, shows them all.",
    );
    expect(found.bytes).toBeLessThan(resultLimitBytes);
  });

  it("says, to anyone but an Administrator, both that reasons are withheld and that there are more Milestones", async () => {
    const many = Array.from({ length: 31 }, (_, position) => ({
      ...milestones[0]!,
      position,
      name: `Milestone ${position}`,
    }));
    const { id, account } = await aProgressedPayRun({ milestones: many });

    const found = await result({ id }, ownerOf(account.id));
    expect(found.milestones).toHaveLength(30);
    expect(found.note).toBe(
      `${withheldNote} Only the first 30 of this Pay run's 31 Milestones are here: its page, at \`link\`, shows them all.`,
    );
  });
});
