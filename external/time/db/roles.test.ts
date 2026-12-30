// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("time_app", () => {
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
    await grantAppRole(owner, "time", "time_app");
    const id = "01KH00000000000000000000TO";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.time",
        detailType: "Type added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can read, add to and change its Copies of Workers, Accounts, Legal Entities, Pay groups and Country-years and its cached lists, but never delete from them", async () => {
    await grantAppRole(owner, "time", "time_app");
    const id = "01KH00000000000000000000TA";

    await app
      .insertInto("workerCopies")
      .values({
        id,
        name: "Tess Tester",
        role: "Electrician",
        location: "Leeds",
        status: "Active",
        email: "tess@example.com",
        country: "GB",
        region: "GB-ENG",
        startDate: "2024-01-02",
        accountId: null,
        payGroupId: null,
        archived: false,
        version: 1,
      })
      .execute();
    await app
      .updateTable("workerCopies")
      .set({ name: "Tess Testing", version: 2 })
      .where("id", "=", id)
      .execute();
    await app
      .insertInto("accountCopies")
      .values({
        id,
        name: "Tested Ltd",
        country: "GB",
        region: null,
        ownerEmail: null,
        archived: false,
        version: 1,
      })
      .execute();
    await app
      .insertInto("legalEntityCopies")
      .values({
        id,
        legalName: "Tested Ltd",
        country: "GB",
        accountId: null,
        archived: false,
        version: 1,
      })
      .execute();
    await app
      .insertInto("payGroupCopies")
      .values({
        id,
        name: "Monthly",
        legalEntityId: id,
        archived: false,
        version: 1,
      })
      .execute();
    await app
      .insertInto("holidayCountryYears")
      .values({ country: "GB", year: 2041, version: 1, holidays: "[]" })
      .execute();
    await app
      .updateTable("holidayCountryYears")
      .set({ version: 2 })
      .where("country", "=", "GB")
      .where("year", "=", 2041)
      .execute();
    await app
      .insertInto("listCache")
      .values({
        email: "tess@example.com",
        relation: "can_view",
        type: "worker",
        ids: [id],
        fetchedAt: new Date(),
      })
      .execute();

    expect(
      await app
        .selectFrom("workerCopies")
        .select("name")
        .where("id", "=", id)
        .execute(),
    ).toEqual([{ name: "Tess Testing" }]);
    for (const table of [
      "workerCopies",
      "accountCopies",
      "legalEntityCopies",
      "payGroupCopies",
      "holidayCountryYears",
      "listCache",
    ] as const) {
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("can add to and change Types and Policies but never delete them, and delete only a Policy's say on a Type, its protecting Types, its Scheduling rules, its Cases and its Steps", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      table: string;
      deletes: boolean;
      updates: boolean;
    }>`
      select t as table,
        has_table_privilege('time_app', t, 'delete') as deletes,
        has_table_privilege('time_app', t, 'update') as updates
      from unnest(array['types', 'policies', 'policy_types', 'policy_type_protectors', 'policy_type_scheduling_rules', 'policy_type_cases', 'policy_type_steps', 'history']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      { table: "history", deletes: false, updates: false },
      { table: "policies", deletes: false, updates: true },
      { table: "policy_type_cases", deletes: true, updates: true },
      { table: "policy_type_protectors", deletes: true, updates: true },
      { table: "policy_types", deletes: true, updates: true },
      { table: "policy_type_scheduling_rules", deletes: true, updates: true },
      { table: "policy_type_steps", deletes: true, updates: true },
      { table: "types", deletes: false, updates: true },
    ]);
  });

  it("can add to and change Time off but never delete it, and delete only its counted days", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      table: string;
      deletes: boolean;
      updates: boolean;
    }>`
      select t as table,
        has_table_privilege('time_app', t, 'delete') as deletes,
        has_table_privilege('time_app', t, 'update') as updates
      from unnest(array['time_off', 'time_off_days']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      { table: "time_off", deletes: false, updates: true },
      { table: "time_off_days", deletes: true, updates: true },
    ]);
  });

  it("can add to and change Arrivals, and add the settings they fix, but never delete either or change a setting fixed, nor any Time off's Arrival", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      table: string;
      inserts: boolean;
      updates: boolean;
      deletes: boolean;
    }>`
      select t as table,
        has_table_privilege('time_app', t, 'insert') as inserts,
        has_table_privilege('time_app', t, 'update') as updates,
        has_table_privilege('time_app', t, 'delete') as deletes
      from unnest(array['arrival_types', 'arrivals']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      { table: "arrivals", inserts: true, updates: true, deletes: false },
      { table: "arrival_types", inserts: true, updates: true, deletes: false },
    ]);

    const by = JSON.stringify({ id: "system", name: "System", email: "" });
    const workerId = "01KH00000000000000000000AW";
    const arrivalId = "01KH00000000000000000000AR";
    const typeId = "01KH00000000000000000000AT";
    await sql`insert into types (id, name, family, created_by, updated_by) values (${typeId}, 'Arrival roles leave', 'leave', ${by}, ${by})`.execute(
      owner,
    );
    await app
      .insertInto("arrivals")
      .values({
        id: arrivalId,
        workerId,
        kind: "birth",
        children: 1,
        expectedDate: "2027-03-10",
        createdBy: { id: "system", name: "System", email: "" },
        updatedBy: { id: "system", name: "System", email: "" },
      })
      .execute();
    await app
      .insertInto("arrivalTypes")
      .values({
        arrivalId,
        typeId,
        unit: "weeks",
        allowance: "52",
        windowOpensWeeks: 11,
        windowCloses: 1,
        windowClosesUnit: "years",
      })
      .execute();
    // Written once: not even the owner changes it.
    await expect(
      owner
        .updateTable("arrivalTypes")
        .set({ allowance: "26" })
        .where("arrivalId", "=", arrivalId)
        .execute(),
    ).rejects.toThrow(/never changed/);
    const timeOffId = "01KH00000000000000000000A1";
    await app
      .insertInto("timeOff")
      .values({
        id: timeOffId,
        workerId,
        typeId,
        arrivalId,
        state: "requested",
        firstDay: "2027-03-01",
        lastDay: "2027-03-07",
        createdBy: { id: "system", name: "System", email: "" },
        updatedBy: { id: "system", name: "System", email: "" },
      })
      .execute();
    await expect(
      app
        .updateTable("timeOff")
        .set({ arrivalId: null })
        .where("id", "=", timeOffId)
        .execute(),
    ).rejects.toThrow(/never changes/);
    // Another Worker's Arrival is no Time off's.
    await expect(
      app
        .insertInto("timeOff")
        .values({
          id: "01KH00000000000000000000A2",
          workerId: "01KH00000000000000000000AX",
          typeId,
          arrivalId,
          state: "requested",
          firstDay: "2027-03-01",
          lastDay: "2027-03-07",
          createdBy: { id: "system", name: "System", email: "" },
          updatedBy: { id: "system", name: "System", email: "" },
        })
        .execute(),
    ).rejects.toThrow(/time_off_arrival_worker_fkey/);
  });

  it("can add to and change Occasions but never delete one, nor change whose or what Type one is, nor any Time off's Occasion", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<Record<string, boolean>>`
      select has_table_privilege('time_app', 'occasions', 'select') as selects,
        has_table_privilege('time_app', 'occasions', 'insert') as inserts,
        has_table_privilege('time_app', 'occasions', 'update') as updates,
        has_table_privilege('time_app', 'occasions', 'delete') as deletes,
        has_table_privilege('time_app', 'occasions', 'truncate') as truncates
    `.execute(owner);
    expect(rows).toEqual([
      {
        selects: true,
        inserts: true,
        updates: true,
        deletes: false,
        truncates: false,
      },
    ]);

    const by = { id: "system", name: "System", email: "" };
    const workerId = "01KH00000000000000000000CW";
    const occasionId = "01KH00000000000000000000CC";
    const [typeId, otherType] = [
      "01KH00000000000000000000CT",
      "01KH00000000000000000000CS",
    ];
    for (const id of [typeId, otherType]) {
      await sql`insert into types (id, name, family, created_by, updated_by) values (${id}, ${`Roles ${id}`}, 'leave', ${JSON.stringify(by)}, ${JSON.stringify(by)})`.execute(
        owner,
      );
    }
    await app
      .insertInto("occasions")
      .values({
        id: occasionId,
        workerId,
        typeId,
        date: "2027-02-10",
        unit: "days",
        allowance: "3",
        proRate: false,
        fullTimeWeekDays: 5,
        fullTimeWeekMinutes: 2400,
        createdBy: by,
        updatedBy: by,
      })
      .execute();
    for (const change of [
      { workerId: "01KH00000000000000000000CX" },
      { typeId: otherType },
    ]) {
      await expect(
        app
          .updateTable("occasions")
          .set(change)
          .where("id", "=", occasionId)
          .execute(),
      ).rejects.toThrow(/never change/);
    }

    const timeOff = {
      workerId,
      typeId,
      occasionId,
      state: "requested" as const,
      firstDay: "2027-03-01",
      lastDay: "2027-03-02",
      createdBy: by,
      updatedBy: by,
    };
    const id = "01KH00000000000000000000C1";
    await app
      .insertInto("timeOff")
      .values({ ...timeOff, id })
      .execute();
    await expect(
      app
        .updateTable("timeOff")
        .set({ occasionId: null })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/never changes/);
    // Another Worker's, or another Type's, is no Time off's.
    for (const other of [
      { workerId: "01KH00000000000000000000CX" },
      { typeId: otherType },
    ]) {
      await expect(
        app
          .insertInto("timeOff")
          .values({
            ...timeOff,
            id: "01KH00000000000000000000C2",
            firstDay: "2027-03-08",
            lastDay: "2027-03-09",
            ...other,
          })
          .execute(),
      ).rejects.toThrow(/time_off_occasion_fkey/);
    }
  });

  it("can add Adjustments to an Arrival's Type, never change or delete one, and only to a setting it fixed", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{ inserts: boolean; deletes: boolean }>`
      select has_table_privilege('time_app', 'arrival_adjustments', 'insert') as inserts,
        has_table_privilege('time_app', 'arrival_adjustments', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);

    const by = { id: "system", name: "System", email: "" };
    const workerId = "01KH00000000000000000000BW";
    const arrivalId = "01KH00000000000000000000BR";
    const typeId = "01KH00000000000000000000BT";
    await sql`insert into types (id, name, family, created_by, updated_by) values (${typeId}, 'Arrival adjustments leave', 'leave', ${JSON.stringify(by)}, ${JSON.stringify(by)})`.execute(
      owner,
    );
    await app
      .insertInto("arrivals")
      .values({
        id: arrivalId,
        workerId,
        kind: "birth",
        children: 1,
        expectedDate: "2027-03-10",
        createdBy: by,
        updatedBy: by,
      })
      .execute();
    // No setting fixed for the Type yet: nothing to adjust.
    const adjustment = {
      id: "01KH00000000000000000000B1",
      arrivalId,
      typeId,
      extensionDays: 42,
      reason: "Born at 30 weeks",
      madeBy: by,
    };
    await expect(
      app.insertInto("arrivalAdjustments").values(adjustment).execute(),
    ).rejects.toThrow(/arrival_adjustments_arrival_type_fkey/);
    await app
      .insertInto("arrivalTypes")
      .values({
        arrivalId,
        typeId,
        unit: "weeks",
        allowance: "52",
        windowOpensWeeks: 11,
        windowCloses: 1,
        windowClosesUnit: "years",
      })
      .execute();
    await app.insertInto("arrivalAdjustments").values(adjustment).execute();
    // Neither an amount nor an extension is no Adjustment.
    await expect(
      app
        .insertInto("arrivalAdjustments")
        .values({
          ...adjustment,
          id: "01KH00000000000000000000B2",
          extensionDays: null,
        })
        .execute(),
    ).rejects.toThrow(/arrival_adjustments_something_check/);
    // Insert-only: not even the owner changes one.
    await expect(
      owner
        .updateTable("arrivalAdjustments")
        .set({ reason: "Changed" })
        .where("id", "=", adjustment.id)
        .execute(),
    ).rejects.toThrow(/never changed/);
  });

  it("can add Adjustments to an Occasion, never change or delete one, and only in the unit it fixed", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{ inserts: boolean; deletes: boolean }>`
      select has_table_privilege('time_app', 'occasion_adjustments', 'insert') as inserts,
        has_table_privilege('time_app', 'occasion_adjustments', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);

    const by = { id: "system", name: "System", email: "" };
    const typeId = "01KH00000000000000000000DT";
    await sql`insert into types (id, name, family, created_by, updated_by) values (${typeId}, 'Occasion adjustments leave', 'leave', ${JSON.stringify(by)}, ${JSON.stringify(by)})`.execute(
      owner,
    );
    const occasions = {
      days: "01KH00000000000000000000D1",
      hours: "01KH00000000000000000000D2",
      weeks: "01KH00000000000000000000D3",
    };
    for (const unit of ["days", "hours", "weeks"] as const) {
      await app
        .insertInto("occasions")
        .values({
          id: occasions[unit],
          workerId: "01KH00000000000000000000DW",
          typeId,
          date: "2027-02-10",
          unit,
          proRate: false,
          fullTimeWeekDays: 5,
          fullTimeWeekMinutes: 2400,
          createdBy: by,
          updatedBy: by,
        })
        .execute();
    }
    const id = "01KH00000000000000000000DA";
    const add = (more: {
      id?: string;
      occasionId: string;
      unit: "days" | "hours" | "weeks";
      amount?: string;
      amountMinutes?: number;
      reason?: string;
    }) =>
      app
        .insertInto("occasionAdjustments")
        .values({ id, reason: "Long journey", madeBy: by, ...more })
        .execute();

    for (const wrong of [
      { occasionId: occasions.days, unit: "weeks", amount: "7" },
      { occasionId: occasions.hours, unit: "days", amount: "1" },
    ] as const) {
      await expect(add(wrong)).rejects.toThrow(/occasion_unit_fkey/);
    }
    for (const wrong of [
      { occasionId: occasions.hours, unit: "hours", amount: "1" },
      { occasionId: occasions.days, unit: "days", amountMinutes: 60 },
      { occasionId: occasions.weeks, unit: "weeks", amount: "1.5" },
      { occasionId: occasions.days, unit: "days" },
    ] as const) {
      await expect(add(wrong)).rejects.toThrow(/unit_amount_check/);
    }
    const days = { occasionId: occasions.days, unit: "days" } as const;
    await expect(add({ ...days, amount: "0" })).rejects.toThrow(/check/);
    await expect(add({ ...days, amount: "1", reason: " " })).rejects.toThrow(
      /check/,
    );

    await add({ ...days, amount: "-1.5" });
    // Insert-only: not even the owner changes one.
    await expect(
      owner
        .updateTable("occasionAdjustments")
        .set({ reason: "Changed" })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/never changed/);
  });

  it("can add to and change Yearly additions, and add what one was before and those a Carry-over closed with, but never delete any", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql`
      select t as table,
        has_table_privilege('time_app', t, 'select') as selects,
        has_table_privilege('time_app', t, 'insert') as inserts,
        has_table_privilege('time_app', t, 'update') as updates,
        has_table_privilege('time_app', t, 'delete') as deletes
      from unnest(array['yearly_additions', 'yearly_additions_before', 'carry_over_yearly_additions']) as t
      order by t
    `.execute(owner);
    const may = { selects: true, inserts: true, updates: true, deletes: false };
    expect(rows).toEqual([
      { table: "carry_over_yearly_additions", ...may },
      { table: "yearly_additions", ...may },
      { table: "yearly_additions_before", ...may },
    ]);
  });

  it("can add Adjustments to a Rolling period, never change or delete one, each in one unit", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{ inserts: boolean; deletes: boolean }>`
      select has_table_privilege('time_app', 'rolling_adjustments', 'insert') as inserts,
        has_table_privilege('time_app', 'rolling_adjustments', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);

    const by = { id: "system", name: "System", email: "" };
    const typeId = "01KH00000000000000000000RT";
    await sql`insert into types (id, name, family, created_by, updated_by) values (${typeId}, 'Rolling adjustments leave', 'leave', ${JSON.stringify(by)}, ${JSON.stringify(by)})`.execute(
      owner,
    );
    const id = "01KH00000000000000000000RA";
    const add = (more: {
      unit?: "days" | "hours";
      amount?: string;
      amountMinutes?: number;
      reason?: string;
    }) =>
      app
        .insertInto("rollingAdjustments")
        .values({
          id,
          workerId: "01KH00000000000000000000RW",
          typeId,
          date: "2027-03-01",
          unit: "days",
          reason: "Long journey",
          madeBy: by,
          ...more,
        })
        .execute();

    for (const wrong of [
      {},
      { amountMinutes: 60 },
      { unit: "hours", amount: "1" },
      { amount: "1", amountMinutes: 60 },
      { unit: "weeks" as "days", amount: "1" },
    ] as const) {
      await expect(add(wrong)).rejects.toThrow(/unit_amount_check/);
    }
    for (const wrong of [
      { amount: "0" },
      { amount: "0.3" },
      { amount: "1", reason: " " },
    ]) {
      await expect(add(wrong)).rejects.toThrow(/check/);
    }

    await add({ amount: "-1.5" });
    // Insert-only: not even the owner changes one.
    for (const as of [app, owner]) {
      await expect(
        as
          .updateTable("rollingAdjustments")
          .set({ reason: "Changed" })
          .where("id", "=", id)
          .execute(),
      ).rejects.toThrow(/never changed/);
    }
  });

  it("can add to and change Timesheet days but never delete them", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      inserts: boolean;
      updates: boolean;
      deletes: boolean;
    }>`
      select has_table_privilege('time_app', 'timesheet_days', 'insert') as inserts,
        has_table_privilege('time_app', 'timesheet_days', 'update') as updates,
        has_table_privilege('time_app', 'timesheet_days', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, updates: true, deletes: false }]);
  });

  it("can add to the Timesheet reminders sent but never delete them", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      inserts: boolean;
      deletes: boolean;
    }>`
      select has_table_privilege('time_app', 'timesheet_reminders', 'insert') as inserts,
        has_table_privilege('time_app', 'timesheet_reminders', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);
  });

  it("can add to the Requirement reminders sent but never delete them", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      inserts: boolean;
      deletes: boolean;
    }>`
      select has_table_privilege('time_app', 'requirement_reminders', 'insert') as inserts,
        has_table_privilege('time_app', 'requirement_reminders', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);
  });

  it("can add to the reminders of waiting requests sent but never delete them", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      inserts: boolean;
      deletes: boolean;
    }>`
      select has_table_privilege('time_app', 'approval_reminders', 'insert') as inserts,
        has_table_privilege('time_app', 'approval_reminders', 'delete') as deletes
    `.execute(owner);
    expect(rows).toEqual([{ inserts: true, deletes: false }]);
  });

  it("can add to and change Carry-overs and the go-live date, and delete a Carry-over alone, with what it holds", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<{
      table: string;
      inserts: boolean;
      updates: boolean;
      deletes: boolean;
    }>`
      select t as table,
        has_table_privilege('time_app', t, 'insert') as inserts,
        has_table_privilege('time_app', t, 'update') as updates,
        has_table_privilege('time_app', t, 'delete') as deletes
      from unnest(array['carry_over_extensions', 'carry_over_go_live', 'carry_over_protected_days', 'carry_over_tier_parts', 'carry_overs']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      {
        table: "carry_over_extensions",
        inserts: true,
        updates: true,
        deletes: false,
      },
      {
        table: "carry_over_go_live",
        inserts: true,
        updates: true,
        deletes: false,
      },
      {
        table: "carry_over_protected_days",
        inserts: true,
        updates: true,
        deletes: false,
      },
      // One whose Leave year is open again, once a Start date is corrected
      // (ADR 0104): what it holds goes by cascade.
      { table: "carry_overs", inserts: true, updates: true, deletes: true },
      {
        table: "carry_over_tier_parts",
        inserts: true,
        updates: true,
        deletes: false,
      },
    ]);
  });

  it("can add a key one of its Tools has acted for and read it back, but never change or delete it", async () => {
    await grantAppRole(owner, "time", "time_app");
    const key = "01KH00000000000000000000KY";

    await app
      .insertInto("toolKeys")
      .values({
        key,
        userSub: "auth0|tess",
        tool: "request_leave",
        recordId: "01KH00000000000000000000TF",
      })
      .execute();

    expect(
      await app
        .selectFrom("toolKeys")
        .select(["userSub", "tool", "recordId"])
        .where("key", "=", key)
        .execute(),
    ).toEqual([
      {
        userSub: "auth0|tess",
        tool: "request_leave",
        recordId: "01KH00000000000000000000TF",
      },
    ]);
    await expect(
      sql`update tool_keys set record_id = 'another' where key = ${key}`.execute(
        app,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(app.deleteFrom("toolKeys").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can't create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "time", "time_app");

    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can read a Carry-over's Steps and add them, but never delete them", async () => {
    await grantAppRole(owner, "time", "time_app");

    const { rows } = await sql<Record<string, boolean>>`
      select has_table_privilege('time_app', 'carry_over_steps', 'select') as selects,
        has_table_privilege('time_app', 'carry_over_steps', 'insert') as inserts,
        has_table_privilege('time_app', 'carry_over_steps', 'delete') as deletes,
        has_table_privilege('time_app', 'carry_over_steps', 'truncate') as truncates
    `.execute(owner);
    expect(rows).toEqual([
      { selects: true, inserts: true, deletes: false, truncates: false },
    ]);
  });
});
