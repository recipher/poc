import type { PayRunMilestone } from "@poc/events";
import { describe, expect, it } from "vitest";

import { seededOn } from "../test/seeded.ts";
import { createDashboardData } from "./dashboard.server.ts";

const today = "2027-03-10";

/** Home's Pay runs as seeded on `today`, which a test may add to. */
async function seeded() {
  const db = await seededOn(today);
  return { db, data: createDashboardData(db) };
}

/** Home's Copies of the seed's Pay groups, with no Pay runs but those given. */
async function holding(...runs: Partial<PayRun>[]) {
  const { db, data } = await seeded();
  // Rows are never deleted, so the seeded ones are over instead.
  await db.updateTable("payRunCopies").set({ status: "completed" }).execute();
  const payGroup = await db
    .selectFrom("payGroupCopies")
    .innerJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .select("payGroupCopies.id")
    .where("payGroupCopies.archived", "=", false)
    .where("legalEntityCopies.legalName", "=", "Acme Construction Ltd")
    .executeTakeFirstOrThrow();
  for (const [index, run] of runs.entries()) {
    const { milestones = [], ...row } = run;
    await db
      .insertInto("payRunCopies")
      .values({
        id: `run-${index + 1}`,
        payGroupId: payGroup.id,
        cycleKind: "regular",
        payDate: "2027-03-20",
        status: "in-progress",
        version: 1,
        ...row,
        milestones: JSON.stringify(milestones),
      })
      .execute();
  }
  return data.getAdministratorPulse(today);
}

interface PayRun {
  id: string;
  payGroupId: string;
  cycleKind: string;
  payDate: string;
  status: string;
  cycleArchived: boolean;
  milestones: PayRunMilestone[];
}

/** A Milestone at `position`, named for it. */
const milestone = (
  position: number,
  plannedDate: string,
  state = "pending",
): PayRunMilestone => ({
  id: `milestone-${position}`,
  name: `Step ${position}`,
  plannedDate,
  state,
  position,
});

describe("the Active Pay runs", () => {
  it("puts the seeded Overdue and Blocked first, each by soonest Pay date, five at most", async () => {
    const { data } = await seeded();

    const { activePayRuns } = await data.getAdministratorPulse(today);

    expect(
      activePayRuns.map(({ legalEntity, payDate, status, overdue }) => [
        legalEntity,
        payDate,
        status,
        overdue,
      ]),
    ).toEqual([
      ["Acme Construction Ireland Ltd", "2027-03-11", "blocked", true],
      ["Acme Construction Ltd", "2027-03-13", "in-progress", true],
      ["Harbour Property Group Ltda.", "2027-03-16", "not-started", true],
      ["Brightside Homes, Inc.", "2027-03-18", "blocked", false],
      ["Acme Construction (Wales) Ltd", "2027-03-12", "in-progress", false],
    ]);
  });

  it("names each one's Pay group, Legal Entity, Account, Cycle kind and next open Milestone", async () => {
    const { activePayRuns } = await holding({
      cycleKind: "off-cycle",
      milestones: [
        milestone(0, "2027-03-11", "completed"),
        milestone(1, "2027-03-12", "skipped"),
        milestone(2, "2027-03-15", "in-progress"),
        milestone(3, "2027-03-20"),
      ],
    });

    expect(activePayRuns).toEqual([
      {
        id: "run-1",
        payGroupName: "Monthly",
        legalEntity: "Acme Construction Ltd",
        belongsTo: { kind: "account", name: "Acme Construction" },
        cycleKind: "off-cycle",
        payDate: "2027-03-20",
        status: "in-progress",
        overdue: false,
        nextMilestone: { name: "Step 2", plannedDate: "2027-03-15" },
        archived: false,
      },
    ]);
  });

  it("takes the open Milestone planned first as the next, then the first in order", async () => {
    const { activePayRuns } = await holding(
      {
        payDate: "2027-03-20",
        milestones: [milestone(0, "2027-03-18"), milestone(1, "2027-03-16")],
      },
      {
        payDate: "2027-03-21",
        milestones: [milestone(10, "2027-03-18"), milestone(9, "2027-03-18")],
      },
    );

    expect(activePayRuns.map((run) => run.nextMilestone?.name)).toEqual([
      "Step 1",
      "Step 9",
    ]);
  });

  it("says one is Overdue from the day after an open Milestone was planned", async () => {
    const { activePayRuns, payRuns } = await holding(
      { id: "today", milestones: [milestone(0, today)] },
      { id: "yesterday", milestones: [milestone(0, "2027-03-09")] },
      {
        id: "done yesterday",
        milestones: [
          milestone(0, "2027-03-09", "completed"),
          milestone(1, "2027-03-12"),
        ],
      },
      {
        id: "cancelled",
        status: "cancelled",
        milestones: [milestone(0, "2027-03-09")],
      },
    );

    expect(
      activePayRuns.filter((run) => run.overdue).map((run) => run.id),
    ).toEqual(["yesterday"]);
    expect(payRuns).toEqual({ active: 3, overdue: 1, blocked: 0 });
  });

  it("leaves out only a Not started one with nothing due within 60 days, which the count keeps", async () => {
    // 60 days on is 9 May.
    const far = [milestone(0, "2027-05-10")];
    const { activePayRuns, payRuns } = await holding(
      { id: "in window", status: "not-started", payDate: "2027-05-09" },
      {
        id: "milestone in window",
        status: "not-started",
        payDate: "2027-05-20",
        milestones: [milestone(0, "2027-05-09")],
      },
      {
        id: "beyond",
        status: "not-started",
        payDate: "2027-05-10",
        milestones: far,
      },
      {
        id: "started",
        status: "in-progress",
        payDate: "2027-06-01",
        milestones: far,
      },
      {
        id: "blocked",
        status: "blocked",
        payDate: "2027-06-02",
        milestones: far,
      },
    );

    expect(activePayRuns.map((run) => run.id)).toEqual([
      "blocked",
      "in window",
      "milestone in window",
      "started",
    ]);
    expect(payRuns).toEqual({ active: 5, overdue: 0, blocked: 1 });
  });

  it("counts one both Overdue and Blocked as each", async () => {
    const { payRuns } = await holding({
      status: "blocked",
      milestones: [milestone(0, "2027-03-01", "blocked")],
    });

    expect(payRuns).toEqual({ active: 1, overdue: 1, blocked: 1 });
  });

  it("marks one Archived under an Archived Pay group, Legal Entity or Account", async () => {
    const { db, data } = await seeded();
    const marked = async () =>
      (await data.getAdministratorPulse(today)).activePayRuns
        .filter((run) => run.archived)
        .map((run) => run.legalEntity);
    expect(await marked()).toEqual(["Acme Construction (Wales) Ltd"]);

    await db
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("name", "=", "Brightside Homes")
      .execute();

    expect(await marked()).toEqual([
      "Brightside Homes, Inc.",
      "Acme Construction (Wales) Ltd",
    ]);
  });

  it("marks one Archived when Track says its Supplementary cycle or Off-cycle is", async () => {
    const { activePayRuns } = await holding(
      { cycleKind: "supplementary", cycleArchived: true },
      { cycleKind: "supplementary" },
      { cycleKind: "off-cycle", cycleArchived: true },
    );

    expect(activePayRuns.map((run) => [run.id, run.archived])).toEqual([
      ["run-1", true],
      ["run-2", false],
      ["run-3", true],
    ]);
  });

  it("says which are Internal, and nothing of what the Copies don't hold", async () => {
    const { db, data } = await seeded();
    const { id: recipher } = await db
      .selectFrom("payRunCopies")
      .innerJoin(
        "payGroupCopies",
        "payGroupCopies.id",
        "payRunCopies.payGroupId",
      )
      .innerJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "payGroupCopies.legalEntityId",
      )
      .select("payRunCopies.id")
      .where("legalName", "=", "Recipher Ltd")
      .where("payRunCopies.status", "=", "in-progress")
      .executeTakeFirstOrThrow();
    await db
      .updateTable("payRunCopies")
      .set({ status: "completed" })
      .where("id", "<>", recipher)
      .execute();
    await db
      .insertInto("payRunCopies")
      .values({
        id: "ahead of Entities",
        payGroupId: "not copied",
        cycleKind: "regular",
        payDate: "2027-03-20",
        status: "in-progress",
        milestones: "[]",
        version: 1,
      })
      .execute();

    const { activePayRuns } = await data.getAdministratorPulse(today);

    expect(activePayRuns).toMatchObject([
      { legalEntity: "Recipher Ltd", belongsTo: { kind: "internal" } },
      {
        payGroupName: "not copied",
        legalEntity: null,
        belongsTo: null,
        nextMilestone: null,
        archived: false,
      },
    ]);
  });
});
