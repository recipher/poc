// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { Asker } from "@poc/fga";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import { memberOf, twoPayrollTeams, viewerOf } from "../test/payroll-teams.ts";

// What a Payroll team's member sees and does in Track (ADR 0127). Each test
// starts from the same two teams.

const db = await testDb<DB>();
const world = await twoPayrollTeams(db);
const { ours, theirs, employed, acme, internal, cobalt, solo } = world;
const as = (grants: Grants) => trackDataOf(db, { grants });
const member = as(memberOf(ours));

const ids = (listed: readonly { id: string }[]) =>
  listed.map(({ id }) => id).sort();
const names = (listed: readonly { name: string }[]) =>
  listed.map(({ name }) => name);

beforeEach(async () => {
  await acme.giveTo(ours);
});

describe("a Payroll team's member, in the lists", () => {
  it("sees the Pay runs and Pay groups of the Legal Entities their teams operate, Internal ones too, and no others", async () => {
    expect(ids(await member.listPayRuns({ view: "all" }))).toEqual(
      ids([acme, internal]),
    );
    expect(ids((await member.listPayGroups()).payGroups)).toEqual(
      [acme.payGroupId, internal.payGroupId].sort(),
    );
    expect(
      ids(
        await as(memberOf(ours, theirs)).listPayRuns({
          view: "all",
        }),
      ),
    ).toEqual(ids([acme, internal, cobalt]));
  });

  it("sees nothing with no team, and one no team operates is an Administrator's alone", async () => {
    expect(await as({}).listPayRuns({ view: "all" })).toEqual([]);
    const both = as(memberOf(ours, theirs));
    expect(ids(await both.listPayRuns())).not.toContain(solo.id);
    expect(await both.readPayRun(solo.id)).toBeUndefined();
  });

  it("is offered only their own to filter by, with whom an Internal one employs for", async () => {
    const options = await member.listPayRunFilterOptions();
    expect(names(options.accounts)).toEqual(["Acme", "Employed"]);
    expect(names(options.legalEntities)).toEqual(["Acme Ltd", "Internal Ltd"]);
    expect(names(options.operationsTeams)).toEqual(["Our team"]);
    const groups = await member.listPayGroups();
    expect(names(groups.accounts)).toEqual(["Acme", "Employed"]);
    expect(names(groups.legalEntities)).toEqual(["Acme Ltd", "Internal Ltd"]);
  });

  it("finds theirs, and nothing of another team's, by any filter", async () => {
    expect(
      ids(await member.listPayRuns({ accountId: acme.accountId! })),
    ).toEqual([acme.id]);
    expect(ids(await member.listPayRuns({ accountId: employed }))).toEqual([
      internal.id,
    ]);
    expect(
      ids((await member.listPayGroups({ accountId: employed })).payGroups),
    ).toEqual([internal.payGroupId]);
    for (const filter of [
      { search: "Cobalt" },
      { accountId: cobalt.accountId! },
      { legalEntityId: cobalt.legalEntityId },
      { payGroupId: cobalt.payGroupId },
      { operationsTeamId: theirs },
    ]) {
      expect(await member.listPayRuns({ view: "all", ...filter })).toEqual([]);
    }
    expect((await member.listPayGroups({ query: "Cobalt" })).payGroups).toEqual(
      [],
    );
  });

  it("takes their teams from the cached ListObjects answer, and a page asks live", async () => {
    const lagging: Asker = {
      ...fakeAsker({}),
      listViewable: async (type) => (type === "operations_team" ? [ours] : []),
    };
    const former = trackDataOf(db, { asker: lagging });

    expect(ids(await former.listPayRuns())).toEqual(ids([acme, internal]));
    expect(await former.readPayRun(acme.id)).toBeUndefined();
    expect(await former.readPayGroup(acme.payGroupId)).toBeUndefined();
  });
});

describe("a Payroll team's member, on a Pay run", () => {
  it("sees what's withheld from others: reasons, Authors, Notes and History", async () => {
    const payRun = (await member.readPayRun(acme.id))!;
    expect(payRun.manages).toBe(true);
    expect(payRun.milestones[0]!.completedBy).toMatchObject({
      name: testUser.name,
    });
    expect(payRun.milestones[1]!.reason).toBe("Acme waits on the bank");
    expect((await member.listPayRunNotes(acme.id))?.notes).toMatchObject([
      { text: "Acme was called" },
    ]);
    expect(
      (await member.readPayRunHistory(acme.id))!.changes.length,
    ).toBeGreaterThan(0);
  });

  it("sees them in earlier Schedule versions too", async () => {
    expect(await member.listPayRunVersions(acme.id)).toHaveLength(1);
    const version = (await member.readPayRunVersion(acme.id, 1))!;
    expect(version.manages).toBe(true);
    expect(version.milestones[1]!.reason).toBe("Acme waits on the bank");
  });

  it("reads nothing of another team's", async () => {
    expect(await member.readPayRun(cobalt.id)).toBeUndefined();
    expect(await member.readPayGroup(cobalt.payGroupId)).toBeUndefined();
    expect(await member.findScheduledPayRun(cobalt.scheduleId)).toBe(undefined);
    expect(await member.listPayRunVersions(cobalt.id)).toBeUndefined();
    expect(await member.readPayRunVersion(cobalt.id, 1)).toBeUndefined();
    expect(await member.listPayRunNotes(cobalt.id)).toBeUndefined();
    expect(await member.readPayRunHistory(cobalt.id)).toBeUndefined();
  });

  it("moves and reopens a Milestone, with a reason where one is needed, and adds a Note, as themself", async () => {
    const last = (await member.readPayRun(acme.id))!.milestones[2]!;
    expect(
      await member.moveMilestone(acme.id, last.id, { state: "skipped" }),
    ).toEqual({ ok: false, failure: "reasonRequired" });
    for (const move of [
      { state: "skipped", reason: "Paid by hand" },
      { state: "completed" },
      { state: "pending" },
    ] as const) {
      expect(await member.moveMilestone(acme.id, last.id, move)).toMatchObject({
        ok: true,
      });
    }
    expect(
      await member.addPayRunNote(acme.id, { text: "Picked this up" }),
    ).toMatchObject({ ok: true });

    const { changes } = (await member.readPayRunHistory(acme.id))!;
    expect(changes[0]).toMatchObject({ by: { email: testUser.email } });
    expect((await member.listPayRunNotes(acme.id))!.notes[0]).toMatchObject({
      text: "Picked this up",
      by: { name: testUser.name },
    });
  });

  it("changes nothing of another team's, or of one no team operates", async () => {
    for (const { id } of [cobalt, solo]) {
      const [milestone] = (await world.administrator.readPayRun(id))!
        .milestones;
      expect(
        await member.moveMilestone(id, milestone!.id, { state: "pending" }),
      ).toEqual({ ok: false, failure: "notPermitted" });
      expect(await member.addPayRunNote(id, { text: "Mine now" })).toEqual({
        ok: false,
        failure: "notPermitted",
      });
    }
  });

  it("can't move another team's Milestone through a Pay run of their own", async () => {
    const [milestone] = (await world.administrator.readPayRun(cobalt.id))!
      .milestones;
    expect(
      await member.moveMilestone(acme.id, milestone!.id, { state: "pending" }),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("is refused a write once they've left the team, while FGA's reads lag", async () => {
    const former = trackDataOf(db, { grants: {}, stale: memberOf(ours) });
    const payRun = (await former.readPayRun(acme.id))!;

    expect(
      await former.moveMilestone(acme.id, payRun.milestones[0]!.id, {
        state: "pending",
      }),
    ).toEqual({ ok: false, failure: "notPermitted" });
    expect(await former.addPayRunNote(acme.id, { text: "Still here" })).toEqual(
      { ok: false, failure: "notPermitted" },
    );
  });
});

describe("when a Legal Entity changes team", () => {
  it("its Pay runs, versions and Notes go to the new team's members and leave the old one's", async () => {
    const newcomer = as(memberOf(theirs));
    expect(await newcomer.readPayRun(acme.id)).toBeUndefined();

    await acme.giveTo(theirs);

    expect(ids(await newcomer.listPayRuns())).toEqual(ids([acme, cobalt]));
    expect((await newcomer.readPayRun(acme.id))!.manages).toBe(true);
    expect(await newcomer.listPayRunVersions(acme.id)).toHaveLength(1);
    expect(await newcomer.listPayRunNotes(acme.id)).toBeDefined();
    expect(ids(await member.listPayRuns())).toEqual([internal.id]);
    expect(await member.readPayRun(acme.id)).toBeUndefined();
    expect(await member.addPayRunNote(acme.id, { text: "Mine" })).toEqual({
      ok: false,
      failure: "notPermitted",
    });
  });
});

describe("a Payroll team's member who also views an Account", () => {
  const both = as({ ...memberOf(ours), ...viewerOf(cobalt.accountId!) });

  it("sees what either role allows, and what's withheld only on what their team operates", async () => {
    expect(ids(await both.listPayRuns())).toEqual(
      ids([acme, internal, cobalt]),
    );
    expect((await both.readPayRun(acme.id))!.milestones[1]!.reason).toBe(
      "Acme waits on the bank",
    );

    const viewed = (await both.readPayRun(cobalt.id))!;
    expect(viewed.manages).toBe(false);
    expect(viewed.milestones[1]!.reason).toBeNull();
    expect(viewed.milestones[0]!.completedBy).toBeNull();
    const version = (await both.readPayRunVersion(cobalt.id, 1))!;
    expect(version.milestones[1]!.reason).toBeNull();
    expect(await both.listPayRunNotes(cobalt.id)).toBeUndefined();
    expect(await both.readPayRunHistory(cobalt.id)).toBeUndefined();
  });

  it("changes nothing they only view", async () => {
    const [milestone] = (await both.readPayRun(cobalt.id))!.milestones;
    expect(
      await both.moveMilestone(cobalt.id, milestone!.id, { state: "pending" }),
    ).toEqual({ ok: false, failure: "notPermitted" });
    expect(await both.addPayRunNote(cobalt.id, { text: "Hello" })).toEqual({
      ok: false,
      failure: "notPermitted",
    });
  });
});
