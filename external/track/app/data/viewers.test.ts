// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { type Asker, FgaUnavailable, platform } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  workerEvent,
  workerRecord,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// What an Account's Owner and Payroll managers see of Track (ADRs 0035,
// 0062, 0064): their Accounts' Pay runs, and their EOR workers' Pay groups'
// on Internal Legal Entities, read-only and without what only an
// Administrator sees. One database for the file: each test's Accounts are
// its own, so a viewer's lists hold only that test's Pay runs.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** What such a User, or an Account team member, holds on `accountIds`. */
const viewerOf = (...accountIds: string[]): Grants =>
  Object.fromEntries(
    accountIds.map((id) => [`account:${id}`, ["can_view_legal_entities"]]),
  );

/** Track's data as a User FGA grants `grants`. */
const as = (grants: Grants) => trackDataOf(db, { grants });

/** A Pay run of a new Pay group of `legalEntityId`: its id and Pay group's. */
async function aPayRunOf(legalEntityId: string, name = "Monthly") {
  const payGroup = payGroupRecord({ legalEntityId, name });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  const schedule = scheduleRecord({ payGroupId: payGroup.id });
  await receive(db, scheduleEvent(schedule));
  const [payRun] = await administrator.listPayRuns({
    payGroupId: payGroup.id,
  });
  return { id: payRun!.id, payGroupId: payGroup.id, schedule };
}

/** A new Account with a Legal Entity of its own and a Pay run of that. */
async function anAccountWithAPayRun(name = "Acme Construction") {
  const account = accountRecord({ name });
  await receive(db, accountEvent("Account added", account));
  const legalEntity = legalEntityRecord({
    accountId: account.id,
    legalName: `${name} Ltd`,
  });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  return { account, legalEntity, ...(await aPayRunOf(legalEntity.id)) };
}

/** A new Internal Legal Entity with two Pay groups, each with a Pay run. */
async function anInternalLegalEntity() {
  const legalEntity = legalEntityRecord({
    accountId: null,
    legalName: "Recipher Employment Ltd",
  });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  return {
    legalEntity,
    paying: await aPayRunOf(legalEntity.id, "EOR Portugal"),
    other: await aPayRunOf(legalEntity.id, "EOR Spain"),
  };
}

/** Moves the Pay run's first Milestone Completed and its second Blocked. */
async function progressed(payRunId: string) {
  const [first, second] = (await administrator.readPayRun(payRunId))!
    .milestones;
  await administrator.moveMilestone(payRunId, first!.id, {
    state: "completed",
  });
  await administrator.moveMilestone(payRunId, second!.id, {
    state: "blocked",
    reason: "Waiting on the bank",
  });
}

describe("an Account's Owner, Payroll manager or Account team member", () => {
  it("sees their own Accounts' Pay runs, and no one else's", async () => {
    const own = await anAccountWithAPayRun();
    const theirs = await anAccountWithAPayRun("Cobalt Facilities");
    const viewer = as(viewerOf(own.account.id));

    expect((await viewer.listPayRuns()).map(({ id }) => id)).toEqual([own.id]);
    expect(await viewer.readPayRun(own.id)).toMatchObject({
      id: own.id,
      account: { id: own.account.id, name: "Acme Construction" },
      manages: false,
    });
    expect(await viewer.readPayRun(theirs.id)).toBeUndefined();
    expect(await viewer.listPayRunVersions(theirs.id)).toBeUndefined();
    expect(await viewer.findScheduledPayRun(own.schedule.id)).toBe(own.id);
    expect(
      await viewer.findScheduledPayRun(theirs.schedule.id),
    ).toBeUndefined();
  });

  it("sees every Account they view, and only those in the Account filter", async () => {
    const first = await anAccountWithAPayRun("Acme Construction");
    const second = await anAccountWithAPayRun("Brightwater Studios");
    await anAccountWithAPayRun("Cobalt Facilities");
    const viewer = as(viewerOf(first.account.id, second.account.id));

    expect((await viewer.listPayRuns()).map(({ id }) => id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    const options = await viewer.listPayRunFilterOptions();
    expect(options.held).toBe(true);
    expect(options.accounts.map(({ name }) => name)).toEqual([
      "Acme Construction",
      "Brightwater Studios",
    ]);
  });

  it("still sees a Pay run under an Archived parent", async () => {
    const own = await anAccountWithAPayRun();
    await receive(
      db,
      accountEvent("Account archived", {
        ...own.account,
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        ...own.legalEntity,
        archived: true,
        version: 2,
      }),
    );
    const viewer = as(viewerOf(own.account.id));

    expect(await viewer.listPayRuns()).toEqual([
      expect.objectContaining({ id: own.id, archived: true }),
    ]);
    expect(await viewer.readPayRun(own.id)).toMatchObject({ archived: true });
  });

  it("sees nothing at all, and no filter, with no Account", async () => {
    await anAccountWithAPayRun();
    const viewer = as({});

    expect(await viewer.listPayRuns()).toEqual([]);
    expect(await viewer.listPayRuns({ view: "historical" })).toEqual([]);
    expect(await viewer.listPayRunFilterOptions()).toEqual({
      held: false,
      accounts: [],
      legalEntities: [],
      operationsTeams: [],
      payrollProviders: [],
    });
    expect(await viewer.listPayGroups()).toEqual({
      held: false,
      payGroups: [],
      accounts: [],
      legalEntities: [],
    });
  });

  it("is refused a Pay run's page once FGA, asked live, no longer lets them view its Account", async () => {
    const own = await anAccountWithAPayRun();
    // A cached list still naming the Account, as for up to 5 minutes.
    const live = fakeAsker({});
    const cachedList: Asker = {
      ...live,
      listViewable: async () => [own.account.id],
    };
    const viewer = trackDataOf(db, { asker: cachedList });

    expect((await viewer.listPayRuns()).map(({ id }) => id)).toEqual([own.id]);
    expect(await viewer.readPayRun(own.id)).toBeUndefined();
    expect(await viewer.readPayGroup(own.payGroupId)).toBeUndefined();
    expect(await viewer.listPayRunVersions(own.id)).toBeUndefined();
  });

  it("lists through ListObjects for `can_view_legal_entities` on Accounts, and `can_manage_legal_entities` on Operations teams, cached in Track's database", async () => {
    const own = await anAccountWithAPayRun();
    const asked: unknown[] = [];
    const listing: Asker = {
      ...fakeAsker({}),
      async listViewable(type, cache, options) {
        asked.push({ type, ...options });
        const key = {
          email: "someone@example.com",
          relation: options?.relation ?? "can_view",
          type,
        };
        await cache.put(key, { ids: [own.account.id], fetchedAt: new Date() });
        return [own.account.id];
      },
    };

    await trackDataOf(db, { asker: listing }).listPayRuns();

    expect(asked).toEqual([
      { type: "account", relation: "can_view_legal_entities" },
      { type: "operations_team", relation: "can_manage_legal_entities" },
    ]);
    expect(
      await listCache(db).get({
        email: "someone@example.com",
        relation: "can_view_legal_entities",
        type: "account",
      }),
    ).toMatchObject({ ids: [own.account.id] });
  });
});

describe("an Employer of record's Accounts", () => {
  it("see the Pay runs of an Internal Legal Entity's Pay group one of their Workers, not Archived, is in", async () => {
    const { account } = await anAccountWithAPayRun();
    const { paying, other } = await anInternalLegalEntity();
    await receive(
      db,
      workerEvent(
        "Worker added",
        workerRecord({ accountId: account.id, payGroupId: paying.payGroupId }),
      ),
    );
    const viewer = as(viewerOf(account.id));

    const listed = (await viewer.listPayRuns()).map(({ id }) => id);
    expect(listed).toContain(paying.id);
    expect(listed).not.toContain(other.id);
    expect(await viewer.readPayRun(paying.id)).toMatchObject({
      legalEntity: { name: "Recipher Employment Ltd" },
      account: null,
      manages: false,
    });
    expect(await viewer.readPayRun(other.id)).toBeUndefined();
    expect(
      (await viewer.listPayGroups()).payGroups.map(({ name }) => name),
    ).toEqual(["EOR Portugal", "Monthly"]);
    expect(await viewer.readPayGroup(paying.payGroupId)).toMatchObject({
      name: "EOR Portugal",
      payRuns: [expect.objectContaining({ id: paying.id })],
    });
    expect(await viewer.readPayGroup(other.payGroupId)).toBeUndefined();
  });

  it("lose them at the next request once their last Worker there is Archived or moves", async () => {
    const { account } = await anAccountWithAPayRun();
    const { paying, other } = await anInternalLegalEntity();
    const worker = workerRecord({
      accountId: account.id,
      payGroupId: paying.payGroupId,
    });
    const archived = workerRecord({
      accountId: account.id,
      payGroupId: other.payGroupId,
      archived: true,
    });
    await receive(db, workerEvent("Worker added", worker));
    await receive(db, workerEvent("Worker added", archived));
    const viewer = () => as(viewerOf(account.id));
    expect(await viewer().readPayRun(paying.id)).toBeDefined();
    expect(await viewer().readPayRun(other.id)).toBeUndefined();

    await receive(
      db,
      workerEvent("Worker changed", {
        ...worker,
        payGroupId: other.payGroupId,
        version: 2,
      }),
    );
    expect(await viewer().readPayRun(paying.id)).toBeUndefined();
    expect(await viewer().readPayRun(other.id)).toBeDefined();

    await receive(
      db,
      workerEvent("Worker archived", {
        ...worker,
        payGroupId: other.payGroupId,
        archived: true,
        version: 3,
      }),
    );
    expect(await viewer().readPayRun(other.id)).toBeUndefined();
    expect((await viewer().listPayRuns()).map(({ id }) => id)).not.toContain(
      other.id,
    );
  });

  it("see nothing there through an Account FGA, asked live, no longer lets them view", async () => {
    const { account } = await anAccountWithAPayRun();
    const { paying } = await anInternalLegalEntity();
    await receive(
      db,
      workerEvent(
        "Worker added",
        workerRecord({ accountId: account.id, payGroupId: paying.payGroupId }),
      ),
    );
    const cachedList: Asker = {
      ...fakeAsker({}),
      listViewable: async () => [account.id],
    };

    expect(
      await trackDataOf(db, { asker: cachedList }).readPayRun(paying.id),
    ).toBeUndefined();
  });

  it("have them under their Account in either list's Account filter, which offers an Account with nothing else", async () => {
    const own = await anAccountWithAPayRun();
    // Its Workers are all EOR workers.
    const employed = accountRecord({ name: "Brightwater Studios" });
    await receive(db, accountEvent("Account added", employed));
    const { paying } = await anInternalLegalEntity();
    await receive(
      db,
      workerEvent(
        "Worker added",
        workerRecord({ accountId: employed.id, payGroupId: paying.payGroupId }),
      ),
    );

    for (const user of [
      as(viewerOf(own.account.id, employed.id)),
      administrator,
    ]) {
      const payRunsOf = async (accountId: string) =>
        (await user.listPayRuns({ accountId })).map(({ id }) => id);
      expect(await payRunsOf(employed.id)).toEqual([paying.id]);
      expect(await payRunsOf(own.account.id)).toEqual([own.id]);
      const payGroupsOf = async (accountId: string) =>
        (await user.listPayGroups({ accountId })).payGroups.map(({ id }) => id);
      expect(await payGroupsOf(employed.id)).toEqual([paying.payGroupId]);
      expect(await payGroupsOf(own.account.id)).toEqual([own.payGroupId]);

      const offered = { id: employed.id, name: "Brightwater Studios" };
      expect((await user.listPayRunFilterOptions()).accounts).toContainEqual(
        offered,
      );
      expect((await user.listPayGroups()).accounts).toContainEqual(offered);
    }
  });

  it("learn nothing, by the Account filter, of who else it employs for", async () => {
    const mine = await anAccountWithAPayRun();
    const theirs = await anAccountWithAPayRun("Cobalt Facilities");
    const { paying } = await anInternalLegalEntity();
    for (const { account } of [mine, theirs]) {
      await receive(
        db,
        workerEvent(
          "Worker added",
          workerRecord({
            accountId: account.id,
            payGroupId: paying.payGroupId,
          }),
        ),
      );
    }
    const viewer = as(viewerOf(mine.account.id));
    const accountId = theirs.account.id;

    expect(await viewer.listPayRuns({ accountId })).toEqual([]);
    expect((await viewer.listPayGroups({ accountId })).payGroups).toEqual([]);
    const offered = [{ id: mine.account.id, name: "Acme Construction" }];
    expect((await viewer.listPayRunFilterOptions()).accounts).toEqual(offered);
    expect((await viewer.listPayGroups()).accounts).toEqual(offered);
  });

  it("see nothing of another Account's EOR workers' Pay groups", async () => {
    const mine = await anAccountWithAPayRun();
    const theirs = await anAccountWithAPayRun("Cobalt Facilities");
    const { paying } = await anInternalLegalEntity();
    await receive(
      db,
      workerEvent(
        "Worker added",
        workerRecord({
          accountId: theirs.account.id,
          payGroupId: paying.payGroupId,
        }),
      ),
    );
    const viewer = as(viewerOf(mine.account.id));

    expect((await viewer.listPayRuns()).map(({ id }) => id)).toEqual([mine.id]);
    expect(await viewer.readPayRun(paying.id)).toBeUndefined();
  });
});

describe("what only an Administrator sees", () => {
  it("is kept from anyone else: reasons, Authors, Notes and History", async () => {
    const own = await anAccountWithAPayRun();
    await progressed(own.id);
    await administrator.addPayRunNote(own.id, { text: "Called the bank" });
    const viewer = as(viewerOf(own.account.id));

    const payRun = (await viewer.readPayRun(own.id))!;
    const [first, second] = payRun.milestones;
    expect(first).toMatchObject({
      state: "completed",
      completedAt: expect.any(String),
      completedBy: null,
      reason: null,
    });
    expect(second).toMatchObject({ state: "blocked", reason: null });
    expect(payRun.status).toBe("blocked");
    expect(await viewer.listPayRunNotes(own.id)).toBeUndefined();
    expect(await viewer.readPayRunHistory(own.id)).toBeUndefined();

    const held = (await administrator.readPayRun(own.id))!;
    expect(held.manages).toBe(true);
    expect(held.milestones[0]!.completedBy).toMatchObject({ name: "A User" });
    expect(held.milestones[1]!.reason).toBe("Waiting on the bank");
  });

  it("is kept from Superseded snapshots too", async () => {
    const own = await anAccountWithAPayRun();
    await progressed(own.id);
    await receive(
      db,
      scheduleEvent(
        scheduleRecord({
          payGroupId: own.payGroupId,
          number: 2,
          supersededScheduleId: own.schedule.id,
        }),
      ),
    );
    const viewer = as(viewerOf(own.account.id));

    expect(await viewer.listPayRunVersions(own.id)).toEqual([
      expect.objectContaining({ number: 1 }),
    ]);
    const version = (await viewer.readPayRunVersion(own.id, 1))!;
    expect(version.manages).toBe(false);
    expect(version.milestones[0]).toMatchObject({
      state: "completed",
      completedAt: expect.any(String),
      completedBy: null,
    });
    expect(version.milestones[1]).toMatchObject({
      state: "blocked",
      reason: null,
    });
    const held = (await administrator.readPayRunVersion(own.id, 1))!;
    expect(held.manages).toBe(true);
    expect(held.milestones[1]!.reason).toBe("Waiting on the bank");
  });
});

describe("an Account's Owner, Payroll manager or Account team member writing", () => {
  it("can't move a Milestone or add a Note on a Pay run they see", async () => {
    const own = await anAccountWithAPayRun();
    const viewer = as(viewerOf(own.account.id));
    const [milestone] = (await viewer.readPayRun(own.id))!.milestones;

    expect(
      await viewer.moveMilestone(own.id, milestone!.id, { state: "completed" }),
    ).toEqual({ ok: false, failure: "notPermitted" });
    expect(await viewer.addPayRunNote(own.id, { text: "Hello" })).toEqual({
      ok: false,
      failure: "notPermitted",
    });
    expect((await administrator.readPayRun(own.id))!.milestones[0]!.state).toBe(
      "pending",
    );
    expect((await administrator.listPayRunNotes(own.id))?.notes).toEqual([]);
  });
});

describe("when FGA doesn't answer", () => {
  it("fails closed: every read throws, never an empty or unfiltered answer", async () => {
    const own = await anAccountWithAPayRun();
    const viewer = trackDataOf(db, { unavailable: true });

    await expect(viewer.listPayRuns()).rejects.toThrow(FgaUnavailable);
    await expect(viewer.listPayRunFilterOptions()).rejects.toThrow(
      FgaUnavailable,
    );
    await expect(viewer.listPayGroups()).rejects.toThrow(FgaUnavailable);
    await expect(viewer.readPayRun(own.id)).rejects.toThrow(FgaUnavailable);
    await expect(viewer.readPayGroup(own.payGroupId)).rejects.toThrow(
      FgaUnavailable,
    );
    await expect(viewer.listPayRunVersions(own.id)).rejects.toThrow(
      FgaUnavailable,
    );
  });

  it("fails closed when a live Check doesn't answer, though a cached list does", async () => {
    const own = await anAccountWithAPayRun();
    const unanswered: Asker = {
      ...fakeAsker({}),
      listViewable: async () => [own.account.id],
      check: async (object) => {
        if (object === platform) return false;
        throw new FgaUnavailable("FGA is unavailable.");
      },
    };

    await expect(
      trackDataOf(db, { asker: unanswered }).readPayRun(own.id),
    ).rejects.toThrow(FgaUnavailable);
  });
});
