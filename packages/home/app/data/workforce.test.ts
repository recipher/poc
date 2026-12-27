import type { Updateable } from "kysely";
import { describe, expect, it } from "vitest";

import type { WorkerCopies } from "../../db/types.ts";
import { seededOn } from "../test/seeded.ts";
import { createDashboardData } from "./dashboard.server.ts";

const today = "2027-06-10";

async function seeded() {
  const db = await seededOn(today);
  const data = createDashboardData(db);
  return {
    db,
    pulse: () => data.getAdministratorPulse(today),
    /** Changes the seeded Worker `name`'s row. */
    change: (name: string, fields: Updateable<WorkerCopies>) =>
      db
        .updateTable("workerCopies")
        .set(fields)
        .where("name", "=", name)
        .executeTakeFirstOrThrow(),
  };
}

describe("the Workforce changes", () => {
  it("lists the seeded starters and leavers of the next 30 days, soonest first, with their Accounts", async () => {
    const { pulse } = await seeded();

    const { starters, leavers } = await pulse();

    expect(starters.map(({ name, date }) => [name, date])).toEqual([
      ["José Alvarado", "2027-06-10"],
      ["Priyanka Nair", "2027-06-15"],
      ["Maja Nyström", "2027-06-22"],
      ["Hannah Price", "2027-06-30"],
    ]);
    expect(starters.at(-1)).toEqual({
      id: expect.any(String),
      name: "Hannah Price",
      date: "2027-06-30",
      accountName: null,
    });
    expect(
      leavers.map(({ name, date, accountName }) => [name, date, accountName]),
    ).toEqual([
      ["Sione Taufa", "2027-06-13", null],
      ["Nguyễn Thị Lan", "2027-06-19", "Acme Construction"],
      ["Jonas Weber", "2027-07-05", "Cobalt Facilities"],
    ]);
  });

  it("looks from today to 30 days on, both included", async () => {
    const { change, pulse } = await seeded();
    await change("José Alvarado", { startDate: "2027-06-09" });
    await change("Priyanka Nair", { startDate: "2027-07-10" });
    await change("Maja Nyström", { startDate: "2027-07-11" });
    await change("Sione Taufa", { leavingDate: "2027-06-09" });
    await change("Nguyễn Thị Lan", { leavingDate: "2027-07-10" });
    await change("Jonas Weber", { leavingDate: "2027-07-11" });

    const { starters, leavers } = await pulse();

    expect(starters.map(({ name }) => name)).toEqual([
      "Hannah Price",
      "Priyanka Nair",
    ]);
    expect(leavers.map(({ name }) => name)).toEqual(["Nguyễn Thị Lan"]);
  });

  it("leaves Archived Workers out, and lists five of each at most", async () => {
    const { change, pulse } = await seeded();
    await change("José Alvarado", { archived: true });
    for (const name of [
      "Emily Carter",
      "Oliver Bennett",
      "Aoife Byrne",
      "Callum Reid",
    ]) {
      await change(name, { startDate: "2027-06-11", leavingDate: today });
    }

    const { starters, leavers } = await pulse();

    expect(starters.map(({ name }) => name)).toEqual([
      "Aoife Byrne",
      "Callum Reid",
      "Emily Carter",
      "Oliver Bennett",
      "Priyanka Nair",
    ]);
    expect(leavers).toHaveLength(5);
  });
});

describe("the Misassigned Workers", () => {
  it("counts the seeded: one in another Country than their Legal Entity, one in no Account", async () => {
    const { pulse } = await seeded();

    expect((await pulse()).misassigned).toBe(2);
  });

  // Emily Carter is paid by Recipher Ltd, an Internal Legal Entity, and
  // Oliver Bennett by Acme Construction Ltd: neither is Misassigned.
  it.each([
    ["their Pay group is Archived", "payGroupCopies", "Recipher Ltd", 3],
    ["their Legal Entity is Archived", "legalEntityCopies", "Recipher Ltd", 3],
  ] as const)("counts a Worker once %s", async (_, table, legalName, count) => {
    const { db, pulse } = await seeded();
    const { id } = await db
      .selectFrom("legalEntityCopies")
      .select("id")
      .where("legalName", "=", legalName)
      .executeTakeFirstOrThrow();
    if (table === "payGroupCopies") {
      await db
        .updateTable("payGroupCopies")
        .set({ archived: true })
        .where("legalEntityId", "=", id)
        .execute();
    } else {
      await db
        .updateTable("legalEntityCopies")
        .set({ archived: true })
        .where("id", "=", id)
        .execute();
    }

    expect((await pulse()).misassigned).toBe(count);
  });

  it("counts a Worker moved to another Account than their Legal Entity's, but not one an Internal Legal Entity pays", async () => {
    const { db, change, pulse } = await seeded();
    const { id: accountId } = await db
      .selectFrom("accountCopies")
      .select("id")
      .where("name", "=", "Brightside Homes")
      .executeTakeFirstOrThrow();

    await change("Emily Carter", { accountId });
    expect((await pulse()).misassigned).toBe(2);
    await change("Oliver Bennett", { accountId });
    expect((await pulse()).misassigned).toBe(3);
  });

  it("leaves out an Archived Worker, and one whose Pay group the Copies don't hold", async () => {
    const { change, pulse } = await seeded();

    await change("Callum Reid", { archived: true });
    expect((await pulse()).misassigned).toBe(1);
    await change("Hannah Price", { payGroupId: "not copied" });
    expect((await pulse()).misassigned).toBe(0);
  });
});
