// @vitest-environment node
import { grantAppRole, newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("entities_app", () => {
  it("can read, insert into and update a table the owner creates later, but never delete from it", async () => {
    // A table as a later migration creates one, after the role step ran.
    await owner.schema
      .createTable("things")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .execute();

    await sql`insert into things (id, name) values ('1', 'Recipher Ltd')`.execute(
      app,
    );
    await sql`update things set name = 'Recipher B.V.' where id = '1'`.execute(
      app,
    );
    const { rows } = await sql<{
      name: string;
    }>`select name from things`.execute(app);
    expect(rows).toEqual([{ name: "Recipher B.V." }]);

    await expect(sql`delete from things`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can add to the outbox and delete from it, once published, after the role step runs again", async () => {
    await grantAppRole(owner, "entities", "entities_app");
    const id = "01KH00000000000000000000EA";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.entities",
        detailType: "Legal Entity added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can't delete Legal Entities, Payroll providers, Operations teams, either's members, Working weeks, its Copies of Accounts, Holidays, Working weeks and Workers or its History", async () => {
    await grantAppRole(owner, "entities", "entities_app");

    for (const table of [
      "legalEntities",
      "payrollProviders",
      "operationsTeams",
      "operationsTeamMembers",
      "payrollProviderMembers",
      "workingWeeks",
      "accountCopies",
      "holidayCountryYears",
      "workingWeekCopies",
      "workerCopies",
      "history",
    ] as const) {
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("can add Milestone set versions and their Milestones, but never update or delete them, after the role step runs again", async () => {
    await grantAppRole(owner, "entities", "entities_app");
    const set = await app
      .selectFrom("milestoneSets")
      .select("id")
      .where("name", "=", "Monthly (internal)")
      .executeTakeFirstOrThrow();
    const versionId = "01KH00000000000000000000EV";
    await app
      .insertInto("milestoneSetVersions")
      .values({
        id: versionId,
        milestoneSetId: set.id,
        // After the seed's version 2.
        number: 3,
        madeBy: { id: "auth0|alice", name: "Alice", email: "a@example.com" },
      })
      .execute();
    await app
      .insertInto("milestones")
      .values({
        versionId,
        position: 0,
        side: "pay-date",
        name: "Pay date",
        days: 0,
        role: null,
        legalEntity: true,
        account: false,
        payrollProvider: false,
      })
      .execute();

    await expect(
      app
        .updateTable("milestoneSetVersions")
        .set({ revertedFrom: 1 })
        .where("id", "=", versionId)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app
        .updateTable("milestones")
        .set({ name: "Paid" })
        .where("versionId", "=", versionId)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    for (const table of ["milestones", "milestoneSetVersions"] as const) {
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(app.deleteFrom("milestoneSets").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can't create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "entities", "entities_app");

    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("entities_app, on Generations and Schedules", () => {
  /** Recipher Ltd's seeded Monthly Pay group. */
  const payGroupId = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };
  let first = 0;

  /** Adds a Generation of the Pay group's, as `entities_app`. Its id. */
  async function addGeneration() {
    const id = newId();
    await app
      .insertInto("generations")
      .values({
        id,
        payGroupId,
        fromFirstDay: "2027-01-01",
        toFirstDay: "2027-01-01",
        madeBy: alice,
        outcomes: JSON.stringify([]),
      })
      .execute();
    return id;
  }

  /**
   * Adds a Schedule of the Pay group's, a Draft unless `state` says
   * otherwise, for a period of its own, with its Pay date, as
   * `entities_app`. Its id.
   */
  async function addSchedule(state: "draft" | "live" | "superseded" = "draft") {
    const id = newId();
    const day = `2030-01-${String(++first).padStart(2, "0")}`;
    const version = await app
      .selectFrom("milestoneSetVersions")
      .innerJoin(
        "milestoneSets",
        "milestoneSets.id",
        "milestoneSetVersions.milestoneSetId",
      )
      .select("milestoneSetVersions.id")
      .where("milestoneSets.name", "=", "Monthly (internal)")
      .executeTakeFirstOrThrow();
    await app
      .insertInto("schedules")
      .values({
        id,
        payGroupId,
        periodFirstDay: day,
        periodLastDay: day,
        state,
        ...(state !== "draft" && {
          number: 1,
          approvedAt: new Date(),
          approvedBy: alice,
        }),
        generationId: await addGeneration(),
        milestoneSetVersionId: version.id,
        structure: {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "last-day" },
        },
        parties: {},
        workingWeeks: JSON.stringify([]),
      })
      .execute();
    await app
      .insertInto("scheduleDates")
      .values({
        scheduleId: id,
        position: 0,
        side: "pay-date",
        gapAlone: day,
        landed: day,
      })
      .execute();
    return id;
  }

  const schedule = (id: string) =>
    app
      .selectFrom("schedules")
      .select(["state", "number", "generationId"])
      .where("id", "=", id)
      .executeTakeFirst();
  const datesOf = (id: string) =>
    app
      .selectFrom("scheduleDates")
      .select("position")
      .where("scheduleId", "=", id)
      .execute();

  it("never updates or deletes a Generation", async () => {
    const id = await addGeneration();

    await expect(
      app
        .updateTable("generations")
        .set({ toFirstDay: "2027-02-01" })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("generations").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("deletes a Draft, its dates going with it", async () => {
    const id = await addSchedule();

    await app.deleteFrom("schedules").where("id", "=", id).execute();

    expect(await schedule(id)).toBeUndefined();
    expect(await datesOf(id)).toEqual([]);
  });

  it("moves a Draft to another Generation, and approves it", async () => {
    const id = await addSchedule();
    const generationId = await addGeneration();

    await app
      .updateTable("schedules")
      .set({ generationId })
      .where("id", "=", id)
      .execute();
    await app
      .updateTable("schedules")
      .set({
        state: "live",
        number: 1,
        approvedAt: new Date(),
        approvedBy: alice,
      })
      .where("id", "=", id)
      .execute();

    expect(await schedule(id)).toEqual({
      state: "live",
      number: 1,
      generationId,
    });
  });

  it("changes nothing else of a Draft, and never makes one Superseded", async () => {
    const id = await addSchedule();

    for (const change of [
      { periodLastDay: "2030-02-01" },
      {
        parties: {
          legalEntity: { id: "x", country: "GB" as const, region: null },
        },
      },
      {
        state: "superseded" as const,
        number: 1,
        approvedAt: new Date(),
        approvedBy: alice,
      },
    ]) {
      await expect(
        app.updateTable("schedules").set(change).where("id", "=", id).execute(),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("changes a Live Schedule only to Superseded, and never deletes it", async () => {
    const id = await addSchedule("live");

    await expect(
      app
        .updateTable("schedules")
        .set({ state: "superseded", number: 2 })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("schedules").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
    await app
      .updateTable("schedules")
      .set({ state: "superseded" })
      .where("id", "=", id)
      .execute();

    expect(await schedule(id)).toEqual(
      expect.objectContaining({ state: "superseded", number: 1 }),
    );
  });

  it("never changes or deletes a Superseded Schedule", async () => {
    const id = await addSchedule("superseded");

    await expect(
      app
        .updateTable("schedules")
        .set({ state: "live" })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("schedules").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("never updates a Schedule's dates, nor deletes them but with their Draft", async () => {
    const id = await addSchedule();

    await expect(
      app
        .updateTable("scheduleDates")
        .set({ landed: "2029-12-31" })
        .where("scheduleId", "=", id)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.deleteFrom("scheduleDates").where("scheduleId", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
    expect(await datesOf(id)).toEqual([{ position: 0 }]);
  });
});
