// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { memberOf, twoPayrollTeams, viewerOf } from "../test/payroll-teams.ts";
import { trackTool, withTrack } from "../test/tools.ts";
import { withheldNote } from "./get-pay-run.ts";

// Track's Tools, asked by a Payroll team's member (ADR 0127): the pages'
// Pay runs, with the same withheld.

const db = await testDb<DB>();
const { ours, theirs, acme, internal, cobalt } = await twoPayrollTeams(db);
const member = { grants: withTrack(memberOf(ours)) };
const both = {
  grants: withTrack({ ...memberOf(ours), ...viewerOf(cobalt.accountId!) }),
};

const find = trackTool<{ total: number; payRuns: { id: string }[] }>(
  db,
  "find_pay_runs",
);
const get = trackTool<{ note?: string; milestones: object[] }>(
  db,
  "get_pay_run",
);

describe("a Payroll team's member, through the Assistant", () => {
  it("finds and counts their team's Pay runs alone", async () => {
    const found = await find.result({}, member);
    expect(found.total).toBe(2);
    expect(found.payRuns.map(({ id }) => id).sort()).toEqual(
      [acme.id, internal.id].sort(),
    );
    expect(await find.result({ operationsTeam: theirs }, member)).toMatchObject(
      { total: 0, payRuns: [] },
    );
  });

  it("is given the reasons and Authors of a Pay run they manage, with no note that they're withheld", async () => {
    const { note, milestones } = await get.result({ id: acme.id }, member);
    expect(note).toBeUndefined();
    expect(milestones[0]).toMatchObject({ completedBy: "A User" });
    expect(milestones[1]).toMatchObject({ reason: "Acme waits on the bank" });
  });

  it("is given one they only view with both withheld, and another team's not at all", async () => {
    const { note, milestones } = await get.result({ id: cobalt.id }, both);
    expect(note).toBe(withheldNote);
    expect(JSON.stringify(milestones)).not.toMatch(/bank|A User/);
    expect(await get.run({ id: cobalt.id }, member)).not.toHaveProperty(
      "result",
    );
  });
});
