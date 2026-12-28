// @vitest-environment node
import { writerPaused } from "@poc/auth/maintenance";
import { newId, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { detailSchemas, type EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createEntitiesData } from "../app/data/legal-entities.server.ts";
import { noOverseasBasis } from "../app/data/overseas-basis.server.ts";
import { dailyJob } from "./daily-job.ts";
import type { DB } from "./types.ts";

// `EntitiesDailyJob`'s run (ADR 0110), as `entities_app`, on given days.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const {
  rows: [{ database }],
} = await sql<{
  database: string;
}>`select current_database() as database`.execute(db);

const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const publisher = memoryPublisher<EntitiesEvent>();
const writer = fakeWriter();
let day: string;
const data = createEntitiesData(db, alice, publisher, {
  writer,
  ownDomains: ["ours.test"],
  today: () => day,
});

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await owner.deleteFrom("payrollProviderMembers").execute();
  await owner.updateTable("payrollProviders").set(noOverseasBasis).execute();
  await owner.deleteFrom("outbox").execute();
  publisher.published.length = 0;
  writer.failing = false;
  writer.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Runs the job at ten past midnight UTC on `on`. */
async function run(on: string, switchedTo: object = {}) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(switchedTo));
  await dailyJob({
    connection: () => ({
      ...appConnection("entities", database),
      ssl: false as const,
    }),
    publisher,
    writer,
    paused: writerPaused("entities"),
    now: () => new Date(`${on}T00:10:00Z`),
  })();
}

/** A new External provider with each of `members`, added on their day. */
async function providerOf(members: Record<string, string>) {
  day = "2027-01-01";
  const name = `Payroll ${newId()}`;
  const added = await data.addPayrollProvider({
    name,
    kind: "external",
    country: "IE",
    region: null,
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  await data.addPayrollProviderDomain(id, "paytech.test");
  for (const [email, addedOn] of Object.entries(members)) {
    day = addedOn;
    const result = await data.addPayrollProviderMember(id, email);
    if (!result.ok) throw new Error(result.failure);
  }
  publisher.published.length = 0;
  writer.clear();
  return { id, name };
}

const membersOf = async (id: string) =>
  (await data.findPayrollProviderMembership(id)).members.map(
    ({ email }) => email,
  );
/** The reminders published since the last look. */
const reminders = () =>
  publisher.published
    .splice(0)
    .filter(
      ({ detailType }) => detailType === "Payroll provider memberships ending",
    );

const greta = "greta@paytech.test";
const perry = "perry@paytech.test";

describe("EntitiesDailyJob ends memberships", () => {
  it("on their day and not before, as a Change by System, taking their tuples away", async () => {
    const { id } = await providerOf({
      [greta]: "2027-01-10",
      [perry]: "2027-01-11",
    });

    await run("2027-07-09");
    expect(await membersOf(id)).toEqual([greta, perry]);
    writer.clear();
    publisher.published.length = 0;

    await run("2027-07-10");

    expect(await membersOf(id)).toEqual([perry]);
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Not renewed",
      before: {
        members: [
          { email: greta, endsOn: "2027-07-10" },
          { email: perry, endsOn: "2027-07-11" },
        ],
      },
      after: { members: [{ email: perry, endsOn: "2027-07-11" }] },
    });
    const user = `user:${greta}`;
    expect(writer.deleted).toHaveLength(3);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        { user, relation: "member", object: `payroll_provider:${id}` },
        { user, relation: "payroll_provider_member", object: "app:files" },
        { user, relation: "payroll_provider_member", object: "app:entities" },
      ]),
    );
    expect(publisher.published).toMatchObject([
      {
        detailType: "Payroll provider changed",
        detail: {
          by: SYSTEM,
          payrollProvider: { id, members: [{ email: perry }] },
        },
      },
    ]);
  });

  it("whose day passed while it didn't run, and an Archived provider's", async () => {
    const { id } = await providerOf({ [greta]: "2027-01-10" });
    await data.archivePayrollProvider(id);

    await run("2027-08-01");

    expect(await membersOf(id)).toEqual([]);
  });

  it("leaves one that was renewed", async () => {
    const { id } = await providerOf({ [greta]: "2027-01-10" });
    day = "2027-07-01";
    await data.renewPayrollProviderMembers(id);

    await run("2027-07-10");

    expect(await membersOf(id)).toEqual([greta]);
  });

  it("fails while FGA doesn't answer, and the next run takes the tuples away", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await providerOf({ [greta]: "2027-01-10" });
    writer.failing = true;

    await expect(run("2027-07-10")).rejects.toThrow();
    expect(await membersOf(id)).toEqual([]);

    writer.failing = false;
    await run("2027-07-11");
    expect(writer.deleted).toContainEqual({
      user: `user:${greta}`,
      relation: "member",
      object: `payroll_provider:${id}`,
    });
  });
});

describe("EntitiesDailyJob announces memberships ending", () => {
  it("14 days ahead, once, with one Event a provider", async () => {
    const first = await providerOf({
      [greta]: "2027-01-10",
      [perry]: "2027-01-10",
      "zoe@paytech.test": "2027-01-11",
    });
    const second = await providerOf({ [greta]: "2027-01-10" });

    await run("2027-06-25");
    expect(reminders()).toEqual([]);

    await run("2027-06-26");

    const sent = reminders();
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        {
          source: "poc.entities",
          detailType: "Payroll provider memberships ending",
          detail: {
            id: expect.any(String),
            by: SYSTEM,
            payrollProviderId: first.id,
            payrollProviderName: first.name,
            members: [
              { email: greta, endsOn: "2027-07-10" },
              { email: perry, endsOn: "2027-07-10" },
            ],
          },
        },
        expect.objectContaining({
          detail: expect.objectContaining({ payrollProviderId: second.id }),
        }),
      ]),
    );
    for (const { detail } of sent) {
      detailSchemas["Payroll provider memberships ending"].schema.parse(detail);
    }

    // The next day, only whoever wasn't named.
    await run("2027-06-27");
    expect(reminders()).toMatchObject([
      { detail: { members: [{ email: "zoe@paytech.test" }] } },
    ]);
    await run("2027-06-28");
    expect(reminders()).toEqual([]);
  });

  it("again once one that was renewed comes round", async () => {
    const { id } = await providerOf({ [greta]: "2027-01-10" });
    await run("2027-06-26");
    day = "2027-06-27";
    await data.renewPayrollProviderMembers(id);
    reminders();

    await run("2027-06-28");
    expect(reminders()).toEqual([]);

    await run("2027-12-13");
    expect(reminders()).toHaveLength(1);
  });

  it("later, if it missed the day, and not for an Archived provider until it's restored", async () => {
    const { id } = await providerOf({ [greta]: "2027-01-10" });
    await data.archivePayrollProvider(id);
    await run("2027-07-01");
    expect(reminders()).toEqual([]);

    day = "2027-07-01";
    await data.restorePayrollProvider(id);
    await run("2027-07-02");

    expect(reminders()).toHaveLength(1);
  });
});

describe("EntitiesDailyJob announces Overseas bases due for review", () => {
  const reviewDate = "2027-12-01";
  const due = () =>
    publisher.published
      .splice(0)
      .filter(({ detailType }) => detailType === "Overseas basis review due");

  /** Records one on the provider with `id`, on `recordedOn`. */
  async function record(id: string, reviewDate: string, recordedOn: string) {
    day = recordedOn;
    const recorded = await data.recordOverseasBasis(id, {
      kind: "idta",
      reference: "SECRET-REFERENCE",
      note: "SECRET-NOTE",
      country: "IE",
      reviewDate,
    });
    if (!recorded.ok) throw new Error(recorded.failure);
    publisher.published.length = 0;
  }

  it("30 and 7 days before, each once, without its reference or note", async () => {
    const { id, name } = await providerOf({});
    await record(id, reviewDate, "2027-01-01");

    await run("2027-10-31");
    expect(due()).toEqual([]);

    await run("2027-11-01");
    const sent = due();
    expect(sent).toEqual([
      {
        source: "poc.entities",
        detailType: "Overseas basis review due",
        detail: {
          id: expect.any(String),
          by: SYSTEM,
          payrollProviderId: id,
          payrollProviderName: name,
          overseasBasis: { country: "IE", reviewDate },
        },
      },
    ]);
    detailSchemas["Overseas basis review due"].schema.parse(sent[0]!.detail);

    for (const quiet of ["2027-11-01", "2027-11-02", "2027-11-23"]) {
      await run(quiet);
      expect(due()).toEqual([]);
    }
    await run("2027-11-24");
    expect(due()).toHaveLength(1);
    await run("2027-11-25");
    await run(reviewDate);
    expect(due()).toEqual([]);
    // No Change: only the one that recorded it.
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]!.by).toMatchObject({ name: "Alice" });
  });

  it("late, if it missed the day, but only the last once within 7 days, and none once it's over", async () => {
    const { id } = await providerOf({});
    await record(id, reviewDate, "2027-01-01");

    await run("2027-11-28");
    expect(due()).toHaveLength(1);
    await run("2027-11-29");
    expect(due()).toEqual([]);

    const other = await providerOf({});
    await record(other.id, reviewDate, "2027-01-01");
    await run("2027-12-02");
    expect(due()).toEqual([]);
  });

  it("again for a new review date, but not for a corrected note", async () => {
    const { id } = await providerOf({});
    await record(id, reviewDate, "2027-01-01");
    await run("2027-11-01");
    expect(due()).toHaveLength(1);

    day = "2027-11-01";
    await data.recordOverseasBasis(id, {
      kind: "idta",
      reference: "SECRET-REFERENCE",
      note: "Corrected",
      country: "IE",
      reviewDate,
    });
    await run("2027-11-02");
    expect(due()).toEqual([]);

    await record(id, "2028-10-01", "2027-11-02");
    await run("2027-11-24");
    expect(due()).toEqual([]);
    await run("2028-09-01");
    expect(due()).toHaveLength(1);
  });

  it("not for an Archived provider until it's restored, nor one that was removed", async () => {
    const { id } = await providerOf({});
    await record(id, reviewDate, "2027-01-01");
    await data.archivePayrollProvider(id);
    await run("2027-11-01");
    expect(due()).toEqual([]);

    await data.restorePayrollProvider(id);
    await run("2027-11-02");
    expect(due()).toHaveLength(1);

    await data.removeOverseasBasis(id);
    await run("2027-11-24");
    expect(due()).toEqual([]);
  });
});

describe("EntitiesDailyJob under Maintenance", () => {
  const since = "2027-07-10T00:00:00Z";

  it.each([
    ["Entities' entry", { apps: { entities: { since } } }],
    ["the suite's entry", { suite: { since } }],
  ])("skips its run under %s", async (_, value) => {
    const { id } = await providerOf({ [greta]: "2027-01-10" });

    await run("2027-07-10", value);

    expect(await membersOf(id)).toEqual([greta]);
    expect(publisher.published).toEqual([]);
  });
});
